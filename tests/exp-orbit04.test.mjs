// 궤도 04 · 25분의 귀환 — 방 엔진, 서버, WebSocket, 출구 질문지, TLS 실측 시험
// 실행: node --test tests/exp-orbit04.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { 큰견줌 } from './lib/큰견줌.cjs';
import { loadWatch } from './_부하판정.cjs';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import net from 'node:net';
import os from 'node:os';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OrbitRoom, ROLE_SETS, YUNSEUL, BREAKER_LOCK_MS, COUNTDOWN_MS, MISSION_MS, AXIS_LABEL, formatSpreadSec } from '../experiences/exp-orbit04/src/orbit-room.mjs';
import { createOrbitServer, createSurveyStore, dayKey, BGM_FILE } from '../experiences/exp-orbit04/server.mjs';
import { connectWsClient, encodeFrame, decodeFrame, acceptKey, closeReasonBytes } from '../experiences/exp-orbit04/src/ws-minimal.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXP = path.join(ROOT, 'experiences', 'exp-orbit04');

function seeded(seed) {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

const T0 = 1_000_000;
const room = (teamSize, seed = 7) => new OrbitRoom({ id: 'TEST', teamSize, nowMs: T0, rng: seeded(seed) });
const powerOf = (r) => r.roles.find((x) => ['power', 'crew_a'].includes(x));
const oxygenOf = (r) => r.roles.find((x) => ['oxygen', 'crew_b'].includes(x));
const commsOf = (r) => r.roles.find((x) => ['comms', 'orbit_comms', 'crew_b'].includes(x));
const orbitOf = (r) => r.roles.find((x) => ['orbit', 'orbit_comms', 'crew_a'].includes(x));

// 손님들이 말로 맞추듯, 각자 화면에 뜬 단서만 모아서 푼다
function breakerAnswer(r, now) {
  const order = [];
  for (const role of r.roles) for (const c of r.getPlayerView(role, now).clues) order[c.order - 1] = c.symbol;
  const layout = r.getPlayerView(powerOf(r), now).stage1.breakers;
  return order.map((sym) => layout.find((b) => b.symbol === sym).slot);
}
function passcodeFromViews(r, now) {
  const digits = [];
  for (const role of r.roles) for (const f of r.getPlayerView(role, now).fragments) digits[f.slot - 1] = f.digit;
  return digits.join('');
}
function clearStage1(r, now) {
  assert.equal(r.submitBreakers(powerOf(r), breakerAnswer(r, now), now).ok, true);
  assert.equal(r.confirmOxygenValve(oxygenOf(r), now).ok, true);
}
function clearStage2(r, now) {
  const limits = {};
  for (const role of r.roles) Object.assign(limits, r.getPlayerView(role, now).stage2.thrustLimits || {});
  const thruster = { pitch: powerOf(r), yaw: powerOf(r), roll: oxygenOf(r) };
  for (const axis of ['pitch', 'yaw', 'roll']) {
    let guard = 0;
    for (;;) {
      const v = r.getPlayerView(orbitOf(r), now).stage2.axes[axis];
      if (Math.abs(v) <= 5) break;
      const step = Math.min(limits[axis], Math.abs(v)) * -Math.sign(v);
      assert.equal(r.adjustAxis(thruster[axis], axis, step, now).ok, true);
      assert.ok(++guard < 50);
    }
  }
  assert.equal(r.lockDocking(orbitOf(r), now).ok, true);
}
function armSwitch(r, now) {
  const res = r.submitPasscode(commsOf(r), passcodeFromViews(r, now), now);
  assert.equal(res.ok, true);
  return res;
}

// ───────────────────────── 방 엔진

test('2·3·4인 역할 배분과 암호 조각 자리', () => {
  assert.deepEqual(ROLE_SETS[4], ['power', 'oxygen', 'orbit', 'comms']);
  assert.deepEqual(ROLE_SETS[3], ['power', 'oxygen', 'orbit_comms']);
  assert.deepEqual(ROLE_SETS[2], ['crew_a', 'crew_b']);
  for (const bad of [1, 5, 0, '6', null]) assert.throws(() => new OrbitRoom({ teamSize: bad }));
  const slots = (r, role) => r.getPlayerView(role, T0).fragments.map((f) => f.slot);
  const r4 = room(4), r3 = room(3), r2 = room(2);
  assert.deepEqual(['power', 'oxygen', 'orbit', 'comms'].map((x) => slots(r4, x)), [[1], [2], [3], [4]]);
  assert.deepEqual(['power', 'oxygen', 'orbit_comms'].map((x) => slots(r3, x)), [[1], [2], [3, 4]]);
  assert.deepEqual(['crew_a', 'crew_b'].map((x) => slots(r2, x)), [[1, 3], [2, 4]]);
});

test('비대칭 격리: 남의 구역 경고·암호 조각·정답 전체는 내 화면에 없다', () => {
  for (const size of [2, 3, 4]) {
    for (let seed = 1; seed <= 25; seed++) {
      const r = room(size, seed);
      const views = Object.fromEntries(r.roles.map((role) => [role, r.getPlayerView(role, T0)]));
      const code = passcodeFromViews(r, T0);
      for (const [role, v] of Object.entries(views)) {
        const json = JSON.stringify(v);
        assert.ok(!/passcode"\s*:\s*"\d{4}"/.test(json), '정답 필드가 없다');
        assert.ok(v.fragments.length < 4, '혼자 4자리를 다 갖지 않는다');
        assert.ok(!json.includes(`"${code}"`), `${size}인 ${role} 화면에 4자리 정답 문자열이 없다`);
        for (const [other, ov] of Object.entries(views)) {
          if (other === role) continue;
          for (const c of ov.clues) if (!v.clues.some((m) => m.text === c.text)) assert.ok(!json.includes(c.text), `${role}에 ${other} 경고가 샌다`);
        }
        // 차단기 배치는 전력 담당에게만, 창밖 축 수치는 궤도 담당에게만
        assert.equal(Boolean(v.stage1.breakers), ['power', 'crew_a'].includes(role));
        assert.equal(Boolean(v.stage2.axes), ['orbit', 'orbit_comms', 'crew_a'].includes(role));
      }
      // 조각 자리는 겹치지 않고 #1~#4를 정확히 한 번씩 나눠 갖는다
      const allSlots = Object.values(views).flatMap((v) => v.fragments.map((f) => f.slot)).sort();
      assert.deepEqual(allSlots, [1, 2, 3, 4]);
      // 역할마다 받아도 되는 단서 순번을 직접 적어 대조한다: 첫째·둘째는 산소 쪽, 셋째는 통신 쪽에만
      const ALLOWED_ORDERS = { power: [], oxygen: [1, 2], orbit: [], comms: [3], orbit_comms: [3], crew_a: [], crew_b: [1, 2, 3] };
      for (const [role, v] of Object.entries(views)) {
        assert.deepEqual(v.clues.map((c) => c.order), ALLOWED_ORDERS[role], `${size}인 ${role} 단서 순번`);
        for (const c of v.clues) assert.deepEqual(Object.keys(c).sort(), ['kind', 'order', 'symbol', 'text'], '단서에 다른 필드가 붙지 않는다');
      }
      // 전력 담당 화면만으로는 올릴 순서를 알 수 없다
      assert.equal(views[powerOf(r)].clues.length, 0);
      const host = JSON.stringify(r.getHostView(T0));
      assert.ok(!host.includes(`"${code}"`) && !host.includes('"fragments"') && !host.includes('"clues"'));
    }
  }
});

test('1단계: 6P3 오답이면 30초 잠금과 배치·색 셔플, 잠금 중 제출 거부', () => {
  const r = room(4, 11);
  const power = 'power';
  const right = breakerAnswer(r, T0);
  const wrong = ['B1', 'B2', 'B3'].join() === right.join() ? ['B4', 'B5', 'B6'] : ['B1', 'B2', 'B3'];
  const before = JSON.stringify(r.getPlayerView(power, T0).stage1.breakers);
  const res = r.submitBreakers(power, wrong, T0);
  assert.equal(res.ok, false);
  assert.equal(res.error, 'wrong_sequence');
  assert.equal(r.lockUntilMs, T0 + BREAKER_LOCK_MS);
  assert.equal(BREAKER_LOCK_MS, 30_000);
  const after = JSON.stringify(r.getPlayerView(power, T0).stage1.breakers);
  assert.notEqual(after, before, '오답 뒤 배치·색이 바뀐다');
  assert.equal(r.submitBreakers(power, breakerAnswer(r, T0 + 1000), T0 + 1000).error, 'locked');
  assert.equal(r.submitBreakers(power, breakerAnswer(r, T0 + 29_999), T0 + 29_999).error, 'locked');
  assert.equal(r.submitBreakers(power, ['B1', 'B1', 'B2'], T0 + 30_000).error, 'bad_sequence');
  // 셔플 뒤에는 단서를 다시 맞춰야 한다
  const ok = r.submitBreakers(power, breakerAnswer(r, T0 + 30_000), T0 + 30_000);
  assert.equal(ok.ok, true);
  assert.equal(r.breakersCleared, true);
  assert.equal(r.stage, 1, '밸브 전에는 1단계에 머문다');
});

test('1단계: 전력 담당만 차단기, 산소 담당만 확인 밸브(혼자 풀기 불가)', () => {
  for (const size of [2, 3, 4]) {
    const r = room(size, 3);
    const notPower = r.roles.find((x) => x !== powerOf(r));
    assert.equal(r.submitBreakers(notPower, breakerAnswer(r, T0), T0).error, 'not_your_panel');
    assert.equal(r.confirmOxygenValve(oxygenOf(r), T0).error, 'breakers_not_cleared');
    assert.equal(r.submitBreakers(powerOf(r), breakerAnswer(r, T0), T0).ok, true);
    assert.equal(r.confirmOxygenValve(powerOf(r), T0).error, 'not_your_panel', '전력 담당은 밸브를 못 연다');
    assert.equal(r.stage, 1);
    assert.equal(r.confirmOxygenValve(oxygenOf(r), T0).ok, true);
    assert.equal(r.stage, 2);
  }
});

test('2단계: 3축 도킹, 추진력 한도 경고, 범위 밖·비궤도 담당 잠금 거부', () => {
  const r = room(4, 5);
  clearStage1(r, T0);
  const lim = r.getPlayerView('power', T0).stage2.thrustLimits;
  assert.deepEqual(Object.keys(lim), ['pitch', 'yaw']);
  assert.deepEqual(Object.keys(r.getPlayerView('oxygen', T0).stage2.thrustLimits), ['roll']);
  const over = r.adjustAxis('power', 'pitch', lim.pitch + 1, T0);
  assert.equal(over.error, 'thrust_limit');
  assert.equal(over.warning, true);
  assert.equal(r.getPlayerView('power', T0).stage2.thrustWarning.axis, 'pitch');
  assert.equal(r.adjustAxis('comms', 'roll', 1, T0).error, 'not_your_panel');
  assert.equal(r.adjustAxis('power', 'roll', 1, T0).error, 'not_your_panel');
  assert.equal(r.lockDocking('orbit', T0).error, 'axis_out_of_range');
  clearStage2Partial(r);
  assert.equal(r.lockDocking('power', T0).error, 'not_your_panel');
  assert.equal(r.lockDocking('orbit', T0).ok, true);
  assert.equal(r.stage, 3);
  for (const a of ['pitch', 'yaw', 'roll']) assert.ok(Math.abs(r.axes[a]) <= 5 && Math.abs(r.axes[a]) >= 0);
});
function clearStage2Partial(r) {
  const limits = { ...r.getPlayerView('power', T0).stage2.thrustLimits, ...r.getPlayerView('oxygen', T0).stage2.thrustLimits };
  for (const axis of ['pitch', 'yaw', 'roll']) {
    const who = axis === 'roll' ? 'oxygen' : 'power';
    while (Math.abs(r.axes[axis]) > 5) r.adjustAxis(who, axis, Math.min(limits[axis], Math.abs(r.axes[axis])) * -Math.sign(r.axes[axis]), T0);
  }
}

test('3단계: 통신 담당만 암호, 오답이면 스위치 비활성, 정답이면 서버 90초 타이머', () => {
  for (const size of [2, 3, 4]) {
    const r = room(size, 9);
    clearStage1(r, T0); clearStage2(r, T0);
    const code = passcodeFromViews(r, T0);
    const notComms = r.roles.find((x) => x !== commsOf(r));
    assert.equal(r.submitPasscode(notComms, code, T0).error, 'not_your_panel');
    const wrongCode = String((Number(code) + 1) % 10000).padStart(4, '0');
    const bad = r.submitPasscode(commsOf(r), wrongCode, T0);
    assert.equal(bad.error, 'wrong_code');
    assert.equal(r.switchArmed, false);
    assert.equal(r.pressSyncSwitch(r.roles[0], T0).error, 'switch_not_armed');
    const t = T0 + 5000;
    const ok = r.submitPasscode(commsOf(r), code, t);
    assert.equal(ok.ok, true);
    assert.equal(r.switchArmed, true);
    assert.equal(r.countdownDeadlineMs, t + COUNTDOWN_MS);
    assert.equal(COUNTDOWN_MS, 90_000);
    assert.equal(r.getPlayerView(r.roles[0], t).sync.countdownDeadlineMs, t + 90_000);
  }
});

test('3단계: 전원 2.0초 안 동시 스위치면 귀환 성공', () => {
  for (const size of [2, 3, 4]) {
    const r = room(size, 21);
    clearStage1(r, T0); clearStage2(r, T0);
    const t = T0 + 1000;
    armSwitch(r, t);
    r.roles.forEach((role, i) => {
      const res = r.pressSyncSwitch(role, t + 10_000 + i * (2000 / (r.roles.length - 1)));
      if (i < r.roles.length - 1) assert.equal(res.result, 'waiting');
      else { assert.equal(res.result, 'returned_success'); assert.equal(res.spreadMs, 2000); }
    });
    assert.equal(r.status, 'returned_success');
    assert.equal(r.log.at(-1).text, YUNSEUL.success);
  }
});

test('3단계: 2.0초를 넘기면 입력만 지우고 남은 90초 안에 다시 시도', () => {
  const r = room(4, 13);
  clearStage1(r, T0); clearStage2(r, T0);
  const t = T0;
  armSwitch(r, t);
  r.pressSyncSwitch('power', t + 1000);
  r.pressSyncSwitch('oxygen', t + 1500);
  r.pressSyncSwitch('orbit', t + 2000);
  const late = r.pressSyncSwitch('comms', t + 3001);
  assert.equal(late.result, 'retry');
  assert.equal(late.spreadMs, 2001);
  assert.match(r.log.at(-1).text, /2\.00초 초과 \(2\.01초\)/, '2001ms는 2.00초와 다른 숫자로 보인다');
  assert.equal(formatSpreadSec(2000), '2.00');
  assert.equal(formatSpreadSec(2001), '2.01');
  assert.equal(r.status, 'running');
  assert.equal(r.switchArmed, true);
  // 2초가 지난 power(1000) 입력만 지우고, 2초 안의 입력과 방금 누른 comms는 남긴다
  assert.deepEqual(r.syncPresses, { oxygen: t + 1500, orbit: t + 2000, comms: t + 3001 });
  assert.equal(r.countdownDeadlineMs, t + 90_000, '재시도해도 90초는 처음 기준 그대로');
  for (const [i, role] of r.roles.entries()) r.pressSyncSwitch(role, t + 60_000 + i * 300);
  assert.equal(r.status, 'returned_success');
});

test('3단계: 90초를 넘기면 실패(failed_timeout)', () => {
  const r = room(3, 17);
  clearStage1(r, T0); clearStage2(r, T0);
  armSwitch(r, T0);
  r.pressSyncSwitch('power', T0 + 89_000);
  const res = r.pressSyncSwitch('oxygen', T0 + 90_001);
  assert.equal(res.ok, false);
  assert.equal(r.status, 'failed_timeout');
  assert.equal(r.log.at(-1).text, YUNSEUL.timeout);
  // 아무도 누르지 않아도 시간이 지나면 판정된다
  const r2 = room(2, 17);
  clearStage1(r2, T0); clearStage2(r2, T0); armSwitch(r2, T0);
  assert.equal(r2.tick(T0 + 90_000), false);
  assert.equal(r2.tick(T0 + 90_001), true);
  assert.equal(r2.status, 'failed_timeout');
});

test('진행자: 전체 즉시 중단은 조작을 막고, 다시 열면 멈춘 시간만큼 마감을 늦춘다', () => {
  const r = room(4, 2);
  const deadline = r.missionDeadlineMs;
  assert.equal(r.apply('host', { type: 'emergency_stop' }, T0 + 1000).veilActive, true);
  assert.equal(r.getPlayerView('power', T0 + 1000).veilActive, true);
  assert.equal(r.submitBreakers('power', breakerAnswer(r, T0 + 2000), T0 + 2000).error, 'veil_active');
  const res = r.apply('host', { type: 'resume_room' }, T0 + 11_000);
  assert.equal(res.pausedMs, 10_000);
  assert.equal(r.veilActive, false);
  assert.equal(r.missionDeadlineMs, deadline + 10_000);
  assert.equal(r.submitBreakers('power', breakerAnswer(r, T0 + 12_000), T0 + 12_000).ok, true);
  for (const s of [1, 2, 3]) { r.apply('host', { type: 'send_hint', stage: s }, T0); assert.equal(r.log.at(-1).text, YUNSEUL.hints[s]); }
  assert.equal(r.apply('host', { type: 'enable_paper_fallback' }, T0).paperFallback, true);
  assert.equal(r.getPlayerView('comms', T0).paperFallback, true);
  // 손님 역할로는 진행자 동작을 못 한다
  assert.equal(r.apply('power', { type: 'emergency_stop' }, T0).error, 'unknown_action');
});

test('WebSocket 프레임: 7비트·16비트(126) 길이와 마스킹, 조각 버퍼', () => {
  for (const len of [0, 5, 125, 126, 300, 65535, 70000]) {
    const payload = Buffer.alloc(len, 0x61);
    const f = encodeFrame(0x1, payload, true);
    assert.equal(decodeFrame(f.subarray(0, f.length - 1)), null, '덜 온 프레임은 기다린다');
    const d = decodeFrame(f);
    assert.equal(d.masked, true);
    assert.equal(d.payload.length, len);
    assert.ok(d.payload.equals(payload));
    assert.equal(d.size, f.length);
  }
});

// ───────────────────────── 서버

// node:test의 t.after는 먼저 등록한 것부터(FIFO) 돈다. Windows에서는 열린 SQLite 파일이 있으면
// 임시 폴더 삭제가 EPERM으로 실패하므로, 테스트마다 나중에 등록한 정리부터(LIFO) 돌려
// 서버·DB 연결을 닫은 뒤에 폴더를 지운다. 하나가 실패해도 나머지 정리는 모두 돈다.
const afterStacks = new WeakMap();
function onAfter(t, fn) {
  let stack = afterStacks.get(t);
  if (!stack) {
    stack = [];
    afterStacks.set(t, stack);
    t.after(async () => {
      let firstErr = null;
      while (stack.length) {
        try { await stack.pop()(); } catch (e) { if (!firstErr) firstErr = e; }
      }
      if (firstErr) throw firstErr;
    });
  }
  stack.push(fn);
}

async function startServer(t, opts = {}) {
  // 시험은 저장소 안 .data에 아무것도 남기지 않게 기본을 메모리 모드로 둔다
  const app = createOrbitServer({ dataFile: null, ...opts });
  const info = await app.listen(0, '127.0.0.1');
  onAfter(t, () => app.close());
  return { app, ...info };
}
async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, json: await res.json() };
}

// ───────────────────────── 저장 시험 도우미

const GOOD_SURVEY = { ageOver14: 'yes', answeredBefore: 'no', immersion: '그렇다', value: '보통이다', recommend: '권하겠다' };
function storeDir(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'orbit04-store-'));
  onAfter(t, () => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 }));
  return { dir, dataFile: path.join(dir, 'runtime-store.sqlite') };
}
// 시험이 일부러 만든 저장소 경고(저장 잠금·503)를 출력에 섞지 않는다
function quiet(t) {
  const orig = console.error; console.error = () => {};
  onAfter(t, () => { console.error = orig; });
}
// 디스크에 커밋된 내용을 서버와 다른 연결로 직접 읽는다
function readDisk(dataFile) {
  const db = new DatabaseSync(dataFile, { readOnly: true });
  try {
    return {
      userVersion: db.prepare('PRAGMA user_version').get().user_version,
      responses: db.prepare('SELECT day, duplicate, immersion, value, recommend FROM responses ORDER BY id').all()
        .map((r) => ({ day: r.day, duplicate: r.duplicate === 1, immersion: r.immersion, value: r.value, recommend: r.recommend })),
      dailyVisits: Object.fromEntries(db.prepare('SELECT day, count FROM daily_visits ORDER BY day').all().map((r) => [r.day, r.count])),
    };
  } finally { db.close(); }
}
const SCHEMA_V1 = `
CREATE TABLE responses (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, duplicate INTEGER NOT NULL CHECK (duplicate IN (0, 1)),
  immersion TEXT NOT NULL, value TEXT NOT NULL, recommend TEXT NOT NULL);
CREATE TABLE daily_visits (day TEXT PRIMARY KEY, count INTEGER NOT NULL CHECK (count > 0));
PRAGMA user_version = 1;`;
// 범위 검사(CHECK)가 없는 같은 칸의 version 1 파일. 밖에서 손댄 깨진 행을 심을 때 쓴다.
const SCHEMA_V1_NO_CHECK = `
CREATE TABLE responses (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT, duplicate INTEGER, immersion TEXT, value TEXT, recommend TEXT);
CREATE TABLE daily_visits (day TEXT PRIMARY KEY, count INTEGER);
PRAGMA user_version = 1;`;
function makeDb(dataFile, sql, fill) {
  const db = new DatabaseSync(dataFile);
  try { db.exec(sql); fill?.(db); } finally { db.close(); }
}
const ONE_ROW = ['2026-12-15', 0, '그렇다', '보통이다', '권하겠다'];
const insertRow = (db, row) => db.prepare('INSERT INTO responses (day, duplicate, immersion, value, recommend) VALUES (?, ?, ?, ?, ?)').run(...row);
// 이벤트 루프가 얼마나 오래 멈췄는지 5ms 간격으로 잰다
function loopProbe(t) {
  let last = performance.now(); let worst = 0;
  const timer = setInterval(() => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; }, 5);
  onAfter(t, () => clearInterval(timer));
  return { stop() { clearInterval(timer); return worst; } };
}
// 시간 목표(방송 도달, 이벤트 루프 공백, 조회 시간)는 PC가 한가할 때만 판정한다(tests/_부하판정.cjs). 다른 시험과 나란히 도는 바쁜 PC에서는
// 이벤트 루프가 260ms까지 멈춰 고침과 상관없는 올리기를 막았다(12-21). 재기 직전에 부르고, 재기가 끝난 자리에서 check로 적은 뒤 판정은 다른 확인을
// 다 본 맨 끝의 judge가 한다. 먼저 건너뛰면 뒤에서 깨진 확인이 건너뜀으로 찍혀 가려진다. 목표가 있는 방송을 기다리는 한도(5초)는 영영 오지 않는
// 방송만 끊고, 늦은 방송은 목표가 가린다.
function speedWatch(what) {
  const watch = loadWatch();
  const late = [];
  return {
    check(ok, detail) { if (!ok) { late.push(detail); watch.missed(); } },
    judge(t) {
      const text = `${what}(${late.join(', ')})`;
      if (late.length && !watch.skipIfLoaded(t, text)) throw Object.assign(new assert.AssertionError({ message: `한가한 PC에서 못 채움: ${text}` }), { late: true });
    },
  };
}
/** 200ms 안팎의 목표를 둔 시험을 감싼다. 못 채우면 처음부터 두 번까지 다시 잰다. 빌려 쓰는 GitHub 서버는 한가해 보여도 가끔 한 번 150ms쯤 멈칫해
 *  고침과 상관없는 본선을 빨갛게 했다(12-26). 정말 느려졌으면 세 번 모두 늦고, 시간이 아닌 확인이 깨지면 다시 하지 않는다. */
const timed = (body) => async (t) => {
  for (let left = 2; ; left -= 1) {
    try { return await body(t); } catch (e) { if (!e?.late || !left) throw e; t.diagnostic(`다시 잰다: ${e.message}`); }
  }
};

test('서버: 4인 WS 실시간 동기화와 기기별 화면 격리', timed(async (t) => {
  const { url, wsUrl } = await startServer(t);
  const made = await post(`${url}/api/rooms`, { teamSize: 4 });
  assert.equal(made.status, 201);
  const { id, hostKey, links } = made.json;
  assert.deepEqual(Object.keys(links.roles), ['power', 'oxygen', 'orbit', 'comms']);
  assert.match(links.roles.power, new RegExp(`^/\\?room=${id}&role=power$`));
  const clients = {};
  for (const role of ['power', 'oxygen', 'orbit', 'comms']) {
    clients[role] = await connectWsClient(`${wsUrl}?room=${id}&role=${role}`);
    await clients[role].waitFor((m) => m.type === 'state' && m.view.role === role);
  }
  onAfter(t, () => Object.values(clients).forEach((c) => c.close()));
  const room = (await fetch(`${url}/api/rooms`).then((r) => r.json())).rooms.find((r) => r.id === id);
  assert.equal(room.teamSize, 4);
  assert.ok(!('hostKey' in room));

  // 단서는 각자의 화면 알림에서만 모은다
  const latest = async (role) => (await fetch(`${url}/api/rooms/${id}/player/${role}`).then((r) => r.json())).view;
  const views = Object.fromEntries(await Promise.all(Object.keys(clients).map(async (r) => [r, await latest(r)])));
  const order = [];
  for (const v of Object.values(views)) for (const c of v.clues) order[c.order - 1] = c.symbol;
  const seq = order.map((s) => views.power.stage1.breakers.find((b) => b.symbol === s).slot);
  const since = Object.fromEntries(Object.entries(clients).map(([r, c]) => [r, c.inbox.length]));
  const speed = speedWatch('네 기기 동기화 500ms 목표');
  const sent = performance.now();
  const res = await post(`${url}/api/rooms/${id}/action`, { actor: 'power', type: 'submit_breakers', sequence: seq });
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  const got = await Promise.all(Object.entries(clients).map(([r, c]) => c.waitFor((m) => m.type === 'state' && m.view.stage1.breakersCleared === true, { since: since[r] })));
  const slowest = Math.max(...got.map((g) => g.atMs - sent)); // 네 기기 모두 바로 받는다
  speed.check(slowest < 500, `가장 늦은 기기 ${slowest.toFixed(1)}ms`);
  for (const [role, g] of Object.entries(clients)) {
    const v = g.inbox.at(-1).msg.view;
    assert.equal(v.role, role, '기기마다 자기 화면만 받는다');
    assert.equal(Boolean(v.stage1.breakers), role === 'power');
  }
  // WS로 보낸 동작도 전 기기에 퍼진다
  const s2 = Object.fromEntries(Object.entries(clients).map(([r, c]) => [r, c.inbox.length]));
  clients.oxygen.json({ type: 'action', id: 1, action: { type: 'confirm_oxygen_valve' } });
  await clients.oxygen.waitFor((m) => m.type === 'result' && m.id === 1 && m.ok === true, { since: s2.oxygen });
  await Promise.all(Object.entries(clients).map(([r, c]) => c.waitFor((m) => m.type === 'state' && m.view.stage === 2, { since: s2[r] })));
  // 진행자 화면은 열쇠가 있어야 열린다
  assert.equal((await fetch(`${url}/api/rooms/${id}/host`)).status, 403);
  assert.equal((await fetch(`${url}/api/rooms/${id}/host?key=${hostKey}`)).status, 200);
  await assert.rejects(connectWsClient(`${wsUrl}?room=${id}&role=host&key=wrong`));
  await assert.rejects(connectWsClient(`${wsUrl}?room=${id}&role=crew_a`));
  assert.equal((await post(`${url}/api/rooms/${id}/action`, { actor: 'host', key: 'nope', type: 'emergency_stop' })).status, 403);
  speed.judge(t);
}));

test('서버: 진행자 전체 즉시 중단이 WS로 모든 손님 기기에 200ms 안에 닿는다', timed(async (t) => {
  const { url, wsUrl } = await startServer(t);
  const { id, hostKey } = (await post(`${url}/api/rooms`, { teamSize: 4 })).json;
  const players = await Promise.all(ROLE_SETS[4].map((role) => connectWsClient(`${wsUrl}?room=${id}&role=${role}`)));
  const host = await connectWsClient(`${wsUrl}?room=${id}&role=host&key=${encodeURIComponent(hostKey)}`);
  onAfter(t, () => [...players, host].forEach((c) => c.close()));
  await Promise.all(players.map((c) => c.waitFor((m) => m.type === 'state')));
  await host.waitFor((m) => m.type === 'state' && m.view.viewer === 'host');
  const speed = speedWatch('즉시 중단 방송 200ms 목표');
  const since = players.map((c) => c.inbox.length);
  const sent = performance.now();
  host.json({ type: 'action', id: 9, action: { type: 'emergency_stop' } });
  const arrivals = await Promise.all(players.map((c, i) => c.waitFor((m) => m.type === 'emergency_stop' && m.veilActive === true, { since: since[i], timeoutMs: 5000 })));
  const worst = Math.max(...arrivals.map((a) => a.atMs - sent));
  speed.check(worst <= 200, `가장 늦은 도달 ${worst.toFixed(1)}ms`);
  const blocked = await post(`${url}/api/rooms/${id}/action`, { actor: 'power', type: 'submit_breakers', sequence: ['B1', 'B2', 'B3'] });
  assert.equal(blocked.json.error, 'veil_active');
  host.json({ type: 'action', id: 10, action: { type: 'resume_room' } });
  await Promise.all(players.map((c, i) => c.waitFor((m) => m.type === 'resume_room', { since: since[i] })));
  speed.judge(t);
}));

test('출구 질문지: 만 14세 미만 차단·미저장, 식별자 400, 6주 중복 제외, 최소치', async (t) => {
  const { app, url } = await startServer(t);
  const good = { ageOver14: 'yes', answeredBefore: 'no', immersion: '매우 그렇다', value: '그렇다', recommend: '꼭 권하겠다' };
  const kid = await post(`${url}/api/survey/exit`, { ...good, ageOver14: 'no' });
  assert.equal(kid.status, 403);
  assert.equal(kid.json.blocked, true);
  assert.match(kid.json.reason, /만 14세 미만 참가자는 보호자\(법정대리인\) 동의 없이/);
  assert.equal(app.survey.responses.length, 0, '만 14세 미만 응답은 저장 0건');
  const kidWithName = await post(`${url}/api/survey/exit`, { ...good, ageOver14: 'no', name: '홍길동' });
  assert.equal(kidWithName.status, 403);
  assert.equal(app.survey.responses.length, 0);
  for (const k of ['name', 'email', 'phone', 'comment']) {
    const r = await post(`${url}/api/survey/exit`, { ...good, [k]: 'x' });
    assert.equal(r.status, 400, k);
    assert.equal(r.json.error, 'forbidden_identifier');
  }
  assert.equal((await post(`${url}/api/survey/exit`, { ...good, nickname: 'x' })).status, 400);
  assert.equal((await post(`${url}/api/survey/exit`, { ...good, immersion: '최고' })).status, 400);
  assert.equal(app.survey.responses.length, 0);
  for (let i = 0; i < 4; i++) assert.equal((await post(`${url}/api/survey/exit`, good)).status, 201);
  assert.equal((await post(`${url}/api/survey/exit`, { ...good, answeredBefore: 'yes' })).json.countedAsValid, false);
  let s = await fetch(`${url}/api/survey/exit/summary?guests=10`).then((r) => r.json());
  assert.equal(s.total, 5); assert.equal(s.valid, 4); assert.equal(s.duplicatesExcluded, 1);
  assert.equal(s.meetsMinimum, false, '유효 4명은 5명 미만');
  assert.equal(s.counts, undefined, '최소치 전에는 묶음 결과도 열지 않는다');
  await post(`${url}/api/survey/exit`, good);
  s = await fetch(`${url}/api/survey/exit/summary?guests=20`).then((r) => r.json());
  assert.equal(s.valid, 5); assert.equal(s.meetsMinimum, false, '5/20 = 25%는 30% 미만');
  s = await fetch(`${url}/api/survey/exit/summary?guests=16`).then((r) => r.json());
  assert.equal(s.meetsMinimum, true, '5/16 ≥ 30%');
  assert.equal(s.counts.immersion['매우 그렇다'], 5);
  s = await fetch(`${url}/api/survey/exit/summary`).then((r) => r.json());
  assert.equal(s.meetsMinimum, false, '손님 수 없이는 판정하지 않는다');
  assert.ok(app.survey.responses.every((r) => Object.keys(r).sort().join() === 'day,duplicate,immersion,recommend,value'));
});

test('현장 QR 경로: 브라우저별 하루 방문 건수만 세고 AR로 보낸다', async (t) => {
  const { url } = await startServer(t);
  const r1 = await fetch(`${url}/go/exp-orbit04/`, { redirect: 'manual' });
  assert.equal(r1.status, 302);
  assert.equal(r1.headers.get('location'), '/ar.html?from=qr');
  const cookie = r1.headers.get('set-cookie');
  assert.match(cookie, /^o4day=\d{4}-\d{2}-\d{2};/);
  const again = await fetch(`${url}/go/exp-orbit04/`, { redirect: 'manual', headers: { cookie: cookie.split(';')[0] } });
  assert.equal(again.status, 302);
  await fetch(`${url}/go/exp-orbit04`, { redirect: 'manual' });
  const sum = await fetch(`${url}/api/go/summary`).then((r) => r.json());
  assert.deepEqual(Object.values(sum.dailyVisits), [2]);
  assert.match(sum.note, /사람 수나 순인원/);
});

test('정적 파일과 로컬 글꼴, 경로 탈출 차단', async (t) => {
  const { url } = await startServer(t);
  for (const p of ['/', '/ar.html', '/styles.css', '/app.mjs', '/space-stage.mjs']) assert.equal((await fetch(url + p)).status, 200, p);
  const font = await fetch(`${url}/shared-fonts/SUIT.woff2`);
  assert.equal(font.status, 200);
  assert.equal(font.headers.get('content-type'), 'font/woff2');
  for (const p of ['/shared-fonts/..%2F..%2Fsrc%2Fpark.mjs', '/shared-fonts/%2e%2e%2fpark.css', '/..%2Fserver.mjs', '/%2e%2e/src/orbit-room.mjs', '/shared-fonts/']) {
    assert.equal((await fetch(url + p)).status, 404, p);
  }
});

const AR_LAST_LINE = '입장하시면 회전의자에 편히 앉아 앞 계기판만 눌러 주세요. 자, 이제 들어갈게요.';
const AR_BRIEFING = YUNSEUL.briefing.replace(/자, 들어갈게요\.$/, AR_LAST_LINE);

test('화면 문구: 네온 확정 문구가 원문 그대로 들어 있다', () => {
  const html = readFileSync(path.join(EXP, 'public', 'index.html'), 'utf8');
  const ar = readFileSync(path.join(EXP, 'public', 'ar.html'), 'utf8');
  const app = readFileSync(path.join(EXP, 'public', 'app.mjs'), 'utf8');
  const all = html + ar + app;
  for (const s of [
    '궤도 04 · 25분의 귀환', '좌석형 2~4인 VR 우주 정거장 협동 체험', '2인 방 만들기', '3인 방 만들기', '4인 방 만들기',
    '각 역할을 새 탭으로 열어 2~4인 동시 접속과 실시간 동기화를 바로 시험할 수 있습니다.', '지상 관제 · 윤슬',
    '1단계 · 비상 전력 복구', '차단기 3개 올리기', '산소실 확인 밸브 열기', '2단계 · 궤도 정렬과 에어록 개방', '3축 도킹 잠금 확정',
    '3단계 · 최종 귀환 승인', '4자리 암호 확인', '전원 동시 귀환 스위치 누르기',
    '왼쪽 30° 회전', '오른쪽 30° 회전', 'VR 헤드셋으로 들어가기',
    '진행자가 체험을 즉시 멈췄습니다', '어지럽거나 불편하시면 고개를 움직이지 말고 헤드셋을 천천히 벗어 주세요. 스태프가 바로 도와드립니다.',
    '진행자 제어판', '전체 즉시 중단 (검은 막)', '체험 다시 열기', '1단계 힌트 보내기', '2단계 힌트 보내기', '3단계 힌트 보내기', '종이 대체 카드 열기',
    '공유기나 서버가 멈추면 종이 단서 카드로 이어 가거나 100% 환불·재예약 중 손님이 직접 고릅니다.',
    '대기 줄 미리 보기 · 궤도 04', '2~4인 VR 우주 정거장 협동 팝업', '각자 화면에 다른 단서가 뜨니 옆 동료와 목소리로 맞춰 보세요.', '카메라 위에 띄우기', '3D 미니어처로 보기',
    '체험 직후 30초 익명 질문지', '동의하신 분만 참여하며 이름과 연락처를 받지 않습니다. 만 10세 미만은 헤드셋을 착용할 수 없고, 만 14세 미만은 보호자 동의가 필요합니다.',
    '만 14세 미만 참가자는 보호자(법정대리인) 동의 없이 설문에 참여할 수 없습니다. 응답은 저장되지 않았으며, 현장 스태프에게 보호자 동의 안내를 받아 주세요.',
    '1. 만 14세 이상이신가요?', '2. 최근 6주 안에 이 체험 직후 질문지에 이미 답하신 적이 있나요?', '3. 25분 동안 실제 우주 정거장에 와 있는 느낌에 빠져드셨나요?',
    '4. 내신 티켓 가격만큼의 값어치가 있었나요?', '5. 주변 친구나 가족에게 돈 내고 가 보라고 권하시겠어요?',
  ]) assert.ok(all.includes(s), s);
  // 대기 줄 원문은 방 안 브리핑의 마지막 한마디만 손님용 문장으로 바꾼 것
  assert.ok(ar.includes(AR_BRIEFING));
  // 외부 CDN·원격 글꼴 없음
  assert.ok(!/https?:\/\//.test(html.replace(/<!doctype html>/i, '')) && !/https?:\/\//.test(ar));
  assert.ok(!/from ['"]https?:/.test(app));
  // 만 14세 미만을 고르면 전송하지 않는다
  assert.match(app, /value === 'no'[\s\S]{0,120}survey-submit'\)\.disabled = true/);
});

// ───────────────────────── 1차 교차 검수 회귀

test('3단계: 먼저 눌렀던 사람이 다시 누르면 최신 시각으로 판정(1초 → 89초·89.5초 귀환 성공)', () => {
  const r = room(2, 31);
  clearStage1(r, T0); clearStage2(r, T0);
  armSwitch(r, T0);
  assert.equal(r.pressSyncSwitch('crew_a', T0 + 1000).result, 'waiting');
  const again = r.pressSyncSwitch('crew_a', T0 + 89_000);
  assert.equal(again.result, 'waiting');
  assert.equal(again.refreshed, true);
  assert.equal(r.syncPresses.crew_a, T0 + 89_000, '옛 1초 입력은 89초로 바뀐다');
  const res = r.pressSyncSwitch('crew_b', T0 + 89_500);
  assert.equal(res.result, 'returned_success');
  assert.equal(res.spreadMs, 500);
  assert.equal(r.status, 'returned_success');
});

test('진행자 즉시 중단은 눌러 둔 동시 스위치 입력을 지우고, 다시 열어도 옛 입력이 남지 않는다', () => {
  const r = room(2, 33);
  clearStage1(r, T0); clearStage2(r, T0);
  armSwitch(r, T0);
  r.pressSyncSwitch('crew_a', T0 + 10_000);
  assert.equal(r.getHostView(T0 + 10_000).sync.pressedCount, 1);
  r.apply('host', { type: 'emergency_stop' }, T0 + 11_000);
  assert.deepEqual(r.syncPresses, {});
  assert.equal(r.getPlayerView('crew_a', T0 + 11_000).stage3.pressedByMe, false);
  r.apply('host', { type: 'resume_room' }, T0 + 20_000);
  assert.deepEqual(r.syncPresses, {});
  // 다시 연 뒤 B만 누르면 아직 기다린다(A의 옛 10초 입력으로 retry나 성공이 나지 않는다)
  assert.equal(r.pressSyncSwitch('crew_b', T0 + 21_000).result, 'waiting');
  assert.equal(r.pressSyncSwitch('crew_a', T0 + 21_400).result, 'returned_success');
});

test('3축 경고와 표시는 한국어 축 이름을 쓴다', () => {
  const r = room(4, 5);
  clearStage1(r, T0);
  const lim = r.getPlayerView('power', T0).stage2.thrustLimits;
  r.adjustAxis('power', 'yaw', lim.yaw + 1, T0);
  assert.equal(r.log.at(-1).text, `${AXIS_LABEL.yaw} 추진력 한도를 넘었습니다. 조금씩 나눠 밀어 주세요.`);
  assert.deepEqual(AXIS_LABEL, { pitch: '상하(pitch)', yaw: '좌우(yaw)', roll: '기울기(roll)' });
  const app = readFileSync(path.join(EXP, 'public', 'app.mjs'), 'utf8');
  for (const l of Object.values(AXIS_LABEL)) assert.ok(app.includes(l), `화면에도 ${l}`);
});

test('dayKey는 한국 시각(Asia/Seoul) 날짜를 쓴다', () => {
  assert.equal(dayKey(Date.UTC(2026, 11, 15, 14, 59, 59)), '2026-12-15', 'KST 23:59:59');
  assert.equal(dayKey(Date.UTC(2026, 11, 15, 15, 0, 0)), '2026-12-16', 'KST 다음 날 00:00');
});

test('서버: 마감 직후 GET /api/rooms가 먼저 tick을 돌려도 WS 기기는 failed_timeout을 바로 받는다', timed(async (t) => {
  let clock = T0;
  // 주기 타이머가 끼어들지 못하게 아주 길게 둔다
  const { url, wsUrl } = await startServer(t, { now: () => clock, tickMs: 600_000 });
  const { id, hostKey } = (await post(`${url}/api/rooms`, { teamSize: 2 })).json;
  const a = await connectWsClient(`${wsUrl}?room=${id}&role=crew_a`);
  const host = await connectWsClient(`${wsUrl}?room=${id}&role=host&key=${encodeURIComponent(hostKey)}`);
  onAfter(t, () => { a.close(); host.close(); });
  await a.waitFor((m) => m.type === 'state' && m.view.role === 'crew_a');
  await host.waitFor((m) => m.type === 'state' && m.view.viewer === 'host');
  const speed = speedWatch('마감 방송 200ms 목표');
  const since = [a.inbox.length, host.inbox.length];
  clock = T0 + MISSION_MS + 1;
  // 도달 시간은 마감을 일으키는 GET /api/rooms 직전부터 잰다
  const sent = performance.now();
  const list = await fetch(`${url}/api/rooms`).then((r) => r.json());
  assert.equal(list.rooms.find((r) => r.id === id).status, 'failed_timeout');
  const got = await Promise.all([a, host].map((c, i) => c.waitFor((m) => m.type === 'state' && m.view.status === 'failed_timeout', { since: since[i], timeoutMs: 5000 })));
  for (const g of got) {
    const arrival = g.atMs - sent;
    assert.ok(arrival >= 0);
    speed.check(arrival <= 200, `도달 ${arrival.toFixed(1)}ms`);
  }
  // 같은 마감을 두 번 방송하지 않는다
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(a.inbox.slice(since[0]).filter((e) => e.msg.type === 'state' && e.msg.view.status === 'failed_timeout').length, 1);

  // 손님 화면 조회가 먼저 tick을 돌리는 경우도 같다
  clock = T0;
  const { id: id2 } = (await post(`${url}/api/rooms`, { teamSize: 2 })).json;
  const b = await connectWsClient(`${wsUrl}?room=${id2}&role=crew_b`);
  onAfter(t, () => b.close());
  await b.waitFor((m) => m.type === 'state' && m.view.role === 'crew_b');
  const s2 = b.inbox.length;
  clock = T0 + MISSION_MS + 1;
  assert.equal((await fetch(`${url}/api/rooms/${id2}/player/crew_a`).then((r) => r.json())).view.status, 'failed_timeout');
  await b.waitFor((m) => m.type === 'state' && m.view.status === 'failed_timeout', { since: s2, timeoutMs: 1000 });
  speed.judge(t);
}));

// ───────────────────────── r2 재검수 회귀

test('3단계: 2.0초 슬라이딩 만료 — 4인 방, 5초 늦은 통신 입력 뒤 나머지 셋이 50ms 안에 누르면 성공', () => {
  const r = room(4, 41);
  clearStage1(r, T0); clearStage2(r, T0);
  armSwitch(r, T0);
  const t = T0 + 10_000;
  for (const role of ['power', 'oxygen', 'orbit']) assert.equal(r.pressSyncSwitch(role, t).result, 'waiting');
  const late = r.pressSyncSwitch('comms', t + 5000);
  assert.equal(late.result, 'retry');
  assert.equal(late.spreadMs, 5000);
  assert.deepEqual(r.syncPresses, { comms: t + 5000 }, '10000의 옛 입력 셋만 지우고 comms는 남는다');
  assert.equal(r.pressSyncSwitch('power', t + 5050).result, 'waiting');
  assert.equal(r.pressSyncSwitch('oxygen', t + 5050).result, 'waiting');
  const ok = r.pressSyncSwitch('orbit', t + 5050);
  assert.equal(ok.result, 'returned_success');
  assert.equal(ok.spreadMs, 50);
  assert.equal(r.status, 'returned_success');
});

test('3단계: 2.0초 슬라이딩 만료 — 2인 방, 순서가 바뀌어도 89초·89.5초면 성공', () => {
  const r = room(2, 43);
  clearStage1(r, T0); clearStage2(r, T0);
  armSwitch(r, T0);
  assert.equal(r.pressSyncSwitch('crew_a', T0 + 10_000).result, 'waiting');
  const b = r.pressSyncSwitch('crew_b', T0 + 89_000);
  assert.equal(b.result, 'retry');
  assert.deepEqual(r.syncPresses, { crew_b: T0 + 89_000 }, 'crew_b는 남고 crew_a의 옛 입력만 만료');
  const a = r.pressSyncSwitch('crew_a', T0 + 89_500);
  assert.equal(a.result, 'returned_success');
  assert.equal(a.spreadMs, 500);
});

test('3단계: 2.001초 벌어지면 retry(2001)이고, 옛 입력만 지우고 늦게 누른 사람은 남는다', () => {
  const r = room(2, 45);
  clearStage1(r, T0); clearStage2(r, T0);
  armSwitch(r, T0);
  r.pressSyncSwitch('crew_a', T0 + 10_000);
  const res = r.pressSyncSwitch('crew_b', T0 + 12_001);
  assert.equal(res.result, 'retry');
  assert.equal(res.spreadMs, 2001);
  assert.match(r.log.at(-1).text, /2초 안에 다 같이 다시 눌러 주세요/);
  assert.deepEqual(r.syncPresses, { crew_b: T0 + 12_001 });
  assert.equal(r.status, 'running');
});

function rawHttp(port, text) {
  return new Promise((resolve) => {
    const sock = net.connect(port, '127.0.0.1');
    const chunks = [];
    const done = () => resolve(Buffer.concat(chunks).toString('utf8'));
    sock.on('data', (c) => chunks.push(c));
    sock.on('error', done);
    sock.on('close', done);
    sock.on('connect', () => sock.write(text));
    setTimeout(() => sock.destroy(), 2000).unref();
  });
}

test('서버: 16KiB 넘는 본문은 413 JSON을 먼저 받고, 객체가 아닌 JSON은 400 invalid_body', async (t) => {
  const { url, port } = await startServer(t);
  const big = JSON.stringify({ teamSize: 2, pad: 'x'.repeat(20 * 1024) });
  const res = await rawHttp(port, `POST /api/rooms HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(big)}\r\n\r\n${big}`);
  assert.match(res, /^HTTP\/1\.1 413 /);
  assert.match(res, /connection: close/i);
  assert.match(res, /"error":"body_too_large"/);
  for (const body of ['null', '[1,2]', '42', '"x"', 'true']) {
    for (const p of ['/api/rooms', '/api/survey/exit']) {
      const r = await fetch(url + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      assert.equal(r.status, 400, `${p} ${body}`);
      assert.equal((await r.json()).error, 'invalid_body');
    }
  }
  const bad = await fetch(`${url}/api/rooms`, { method: 'POST', body: '{nope' });
  assert.equal(bad.status, 400);
  // 서버는 계속 산다
  assert.equal((await post(`${url}/api/rooms`, { teamSize: 2 })).status, 201);
});

test('서버: 잘못된 요청 URL(GET //[::1)은 프로세스를 죽이지 않고 400', async (t) => {
  const { url, port } = await startServer(t);
  const res = await rawHttp(port, 'GET //[::1 HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
  assert.match(res, /^HTTP\/1\.1 400 /);
  assert.equal((await fetch(`${url}/api/rooms`)).status, 200);
});

test('WebSocket: 거절 응답 중 연결이 끊겨도 서버가 죽지 않는다', async (t) => {
  const { url, port } = await startServer(t);
  for (let i = 0; i < 5; i++) {
    await new Promise((resolve) => {
      const s = net.connect(port, '127.0.0.1', () => {
        s.write(`GET /ws?room=NONE&role=x HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
        if (s.resetAndDestroy) s.resetAndDestroy(); else s.destroy();
        resolve();
      });
      s.on('error', resolve);
    });
  }
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await fetch(`${url}/api/rooms`)).status, 200);
});

// 실제 TCP 소켓으로 핸드셰이크와 첫 프레임을 한 번에 보내고(head), 이어서 조각 프레임을 몇 바이트씩 쪼개 보낸다
test('WebSocket: head와 함께 온 프레임, 실제 소켓으로 쪼개 보낸 조각 프레임을 순서대로 받는다', async (t) => {
  const { url, port } = await startServer(t);
  const { id } = (await post(`${url}/api/rooms`, { teamSize: 2 })).json;
  const key = randomBytes(16).toString('base64');
  const sock = net.connect(port, '127.0.0.1');
  onAfter(t, () => sock.destroy());
  await new Promise((r) => sock.once('connect', r));
  let buf = Buffer.alloc(0);
  let handshake = null;
  const frames = [];
  const waiters = [];
  sock.on('data', (c) => {
    buf = Buffer.concat([buf, c]);
    if (!handshake) {
      const end = buf.indexOf('\r\n\r\n');
      if (end < 0) return;
      handshake = buf.subarray(0, end).toString();
      buf = buf.subarray(end + 4);
    }
    for (let f; (f = decodeFrame(buf)) && !f.error;) {
      buf = buf.subarray(f.size);
      if (f.opcode === 0x1) frames.push(JSON.parse(f.payload.toString('utf8')));
    }
    for (const w of [...waiters]) if (frames.some(w.pred)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(); }
  });
  const until = (pred) => new Promise((resolve, reject) => {
    if (frames.some(pred)) return resolve();
    waiters.push({ pred, resolve });
    setTimeout(() => reject(new Error('timeout: ' + JSON.stringify(frames.map((f) => f.type)))), 2000).unref();
  });
  const first = encodeFrame(0x1, JSON.stringify({ type: 'ping', t: 1 }), true);
  sock.write(Buffer.concat([Buffer.from(
    `GET /ws?room=${id}&role=crew_a HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`), first]));
  await until((m) => m.type === 'pong' && m.t === 1);
  assert.match(handshake, /^HTTP\/1\.1 101/);
  assert.ok(handshake.includes(acceptKey(key)));
  // 한 메시지를 두 조각(FIN 없는 첫 조각 + 이어 붙는 조각)으로 나누고, 각 바이트열을 3바이트씩 끊어 보낸다
  const text = JSON.stringify({ type: 'ping', t: 2, pad: 'ㄱ'.repeat(200) });
  const half = Math.floor(text.length / 2);
  const p1 = encodeFrame(0x1, text.slice(0, half), true); p1[0] &= 0x7f; // FIN 끔
  const p2 = encodeFrame(0x0, text.slice(half), true);
  const wire = Buffer.concat([p1, p2, encodeFrame(0x1, JSON.stringify({ type: 'ping', t: 3 }), true)]);
  for (let i = 0; i < wire.length; i += 3) {
    sock.write(wire.subarray(i, i + 3));
    await new Promise((r) => setImmediate(r));
  }
  await until((m) => m.type === 'pong' && m.t === 3);
  const pongs = frames.filter((m) => m.type === 'pong').map((m) => m.t);
  assert.deepEqual(pongs, [1, 2, 3], '쪼개 보낸 순서 그대로 답한다');
});

test('WebSocket: 1MB 넘는 길이를 알리는 프레임은 본문이 오기 전에 바로 끊는다', async (t) => {
  const { url, wsUrl } = await startServer(t);
  const { id } = (await post(`${url}/api/rooms`, { teamSize: 2 })).json;
  const c = await connectWsClient(`${wsUrl}?room=${id}&role=crew_a`);
  const head = Buffer.alloc(14);
  head[0] = 0x81; head[1] = 0x80 | 127; head.writeBigUInt64BE(BigInt(2 * 1024 * 1024), 2);
  const closed = new Promise((r) => c.once('close', r));
  c.socket.write(head);
  assert.equal(await closed, 1009);
});

test('화면: 진행자 제어판 갱신 키, 차단기 실패 초기화, 390px 방 만들기, 접근성 보정', () => {
  const app = readFileSync(path.join(EXP, 'public', 'app.mjs'), 'utf8');
  const html = readFileSync(path.join(EXP, 'public', 'index.html'), 'utf8');
  const css = readFileSync(path.join(EXP, 'public', 'styles.css'), 'utf8');
  const ar = readFileSync(path.join(EXP, 'public', 'ar.html'), 'utf8');
  assert.match(app, /v\.progress/);
  assert.match(app, /v\.sync\?\.pressedCount/);
  assert.match(app, /v\.hintsSent/);
  assert.match(app, /local\.seq = \[\];\s*local\.panelKey = ''/);
  assert.match(app, /data-make="2"[\s\S]*data-make="3"[\s\S]*data-make="4"/, '첫 화면 카드에도 방 만들기 버튼');
  assert.match(html, /id="toggle-side"/);
  assert.match(css, /@media \(max-width:820px\)[\s\S]*\.thr\{[^}]*grid-template-columns:1fr/);
  assert.match(css, /\.thr \.steps\{[^}]*flex-wrap:wrap/);
  assert.match(css, /max-width:calc\(100vw - 24px\)/);
  assert.match(css, /#3f4856/);
  assert.match(html, /id="palette-input"[^>]*aria-label=/);
  assert.match(app, /aria-activedescendant/);
  assert.match(app, /scrollIntoView/);
  assert.ok(!/<li aria-selected/.test(app), '열린 방 li에 aria-selected를 쓰지 않는다');
  assert.match(app, /inert/);
  assert.match(app, /classList\.remove\('low'\)/);
  assert.match(ar, /stopCam\(\);\s*try/);
});

// ───────────────────────── TLS

function runVerify(args = []) {
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(EXP, 'verify-tls.mjs'), ...args], { timeout: 60_000 }, (err, stdout) => {
      resolve({ code: err ? err.code ?? 1 : 0, out: JSON.parse(stdout) });
    });
  });
}

// 확인 도구는 즉시 중단 방송 200ms도 함께 판정해 늦으면 1로 끝난다. 그 한 칸만 늦었으면 늦음으로 적고, 나머지 칸은 그대로 본다.
function assertVerified({ code, out }, speed) {
  const stop = out.checks?.emergencyStop;
  const onlyLate = stop?.ok === false && stop.rawMaxMs > 200
    && Object.entries(out.checks).every(([name, check]) => name === 'emergencyStop' || check.ok);
  if (onlyLate) return speed.check(false, `TLS 도달 ${stop.rawMaxMs.toFixed(1)}ms`);
  assert.equal(code, 0, JSON.stringify(out));
  assert.equal(out.ok, true);
  assert.ok(stop.rawMaxMs <= 200, '판정은 반올림 전 값으로');
}

test('verify-tls.mjs: 로컬 HTTPS·WSS 통과(OpenSSL 경로)', timed(async (t) => {
  const speed = speedWatch('TLS 즉시 중단 방송 200ms 목표');
  const { code, out } = await runVerify();
  assertVerified({ code, out }, speed);
  assert.equal(out.checks.untrustedRejected.ok, true);
  // OpenSSL이 이 기기에 있으면 정말 OpenSSL로 만든 인증서여야 한다(몰래 pure-der로 넘어가면 실패)
  let hasOpenssl = true;
  try { execFileSync('openssl', ['version'], { stdio: 'ignore' }); } catch { hasOpenssl = false; }
  assert.equal(out.certSource, hasOpenssl ? 'openssl' : 'pure-der');
  assert.equal(Boolean(out.opensslVersion), hasOpenssl);
  assert.equal(out.checks.certSource.ok, true);
  speed.judge(t);
}));

test('verify-tls.mjs --pure: 외부 도구 없이 Node만으로 만든 인증서로도 통과', timed(async (t) => {
  const speed = speedWatch('TLS 즉시 중단 방송 200ms 목표');
  const { code, out } = await runVerify(['--pure']);
  assertVerified({ code, out }, speed);
  assert.equal(out.certSource, 'pure-der');
  assert.equal(out.checks.certSource.ok, true);
  assert.match(out.certSubjectAltName, /IP Address:127\.0\.0\.1/);
  speed.judge(t);
}));

// ───────────────────────── SQLite(WAL) 저장소: 재기동 복구 · 다중 서버 · 손상 격리 · Commit-First · BUSY

test('저장: 설문 5건과 QR 방문 집계가 SQLite 파일에 남고 재기동하면 그대로 돌아온다', async (t) => {
  const { dir } = storeDir(t);
  const dataFile = path.join(dir, 'nested', 'runtime-store.sqlite');
  const fixed = Date.UTC(2026, 11, 15, 3, 0, 0);
  const first = createOrbitServer({ dataFile, now: () => fixed });
  onAfter(t, () => first.close()); // 중간 단언이 실패해도 폴더 삭제보다 먼저 닫는다(close는 두 번 불러도 된다)
  const { url } = await first.listen(0, '127.0.0.1');
  for (let i = 0; i < 4; i++) assert.equal((await post(`${url}/api/survey/exit`, GOOD_SURVEY)).status, 201);
  assert.equal((await post(`${url}/api/survey/exit`, { ...GOOD_SURVEY, answeredBefore: 'yes' })).status, 201);
  assert.equal((await post(`${url}/api/survey/exit`, { ...GOOD_SURVEY, ageOver14: 'no' })).status, 403);
  await fetch(`${url}/go/exp-orbit04/`, { redirect: 'manual' });
  await fetch(`${url}/go/exp-orbit04`, { redirect: 'manual' });
  await first.close();
  assert.ok(existsSync(dataFile));
  assert.deepEqual(readdirSync(path.dirname(dataFile)), ['runtime-store.sqlite'], '닫으면 WAL을 합쳐 파일 하나만 남는다(락 파일 없음)');
  const saved = readDisk(dataFile);
  assert.equal(saved.userVersion, 1);
  assert.equal(saved.responses.length, 5);
  assert.ok(!JSON.stringify(saved).includes('ageOver14'), '나이 응답 원문은 남기지 않는다');

  const second = createOrbitServer({ dataFile, now: () => fixed });
  onAfter(t, () => second.close());
  const { url: url2 } = await second.listen(0, '127.0.0.1');
  const s = await fetch(`${url2}/api/survey/exit/summary?guests=10`).then((r) => r.json());
  assert.equal(s.total, 5); assert.equal(s.valid, 4); assert.equal(s.duplicatesExcluded, 1);
  assert.deepEqual(second.survey.responses, saved.responses);
  assert.deepEqual((await fetch(`${url2}/api/go/summary`).then((r) => r.json())).dailyVisits, { '2026-12-15': 2 });
  // 복구한 뒤에도 이어서 쌓인다
  assert.equal((await post(`${url2}/api/survey/exit`, GOOD_SURVEY)).status, 201);
  assert.equal(readDisk(dataFile).responses.length, 6);
});

test('저장: 같은 SQLite 파일로 서버 둘을 동시에 띄우면 둘 다 쓰고, 서로가 커밋한 응답·방문을 곧바로 조회한다', async (t) => {
  const { dataFile } = storeDir(t);
  const fixed = Date.UTC(2026, 11, 15, 3, 0, 0);
  const a = await startServer(t, { dataFile, now: () => fixed });
  const b = await startServer(t, { dataFile, now: () => fixed });
  for (let i = 0; i < 4; i++) assert.equal((await post(`${a.url}/api/survey/exit`, GOOD_SURVEY)).status, 201);
  assert.match((await fetch(`${a.url}/go/exp-orbit04/`, { redirect: 'manual' })).headers.get('set-cookie'), /^o4day=/);
  assert.equal((await post(`${b.url}/api/survey/exit`, GOOD_SURVEY)).status, 201);
  assert.match((await fetch(`${b.url}/go/exp-orbit04/`, { redirect: 'manual' })).headers.get('set-cookie'), /^o4day=/);
  for (const { url } of [a, b]) {
    const s = await fetch(`${url}/api/survey/exit/summary?guests=10`).then((r) => r.json());
    assert.equal(s.valid, 5, url);
    assert.equal(s.total, 5, url);
    assert.equal(s.meetsMinimum, true, url);
    assert.equal(s.counts.immersion['그렇다'], 5);
    assert.deepEqual((await fetch(`${url}/api/go/summary`).then((r) => r.json())).dailyVisits, { '2026-12-15': 2 }, url);
  }
  const disk = readDisk(dataFile);
  assert.equal(disk.responses.length, 5);
  assert.deepEqual(disk.dailyVisits, { '2026-12-15': 2 });
});

// 자식 프로세스: 같은 저장 파일로 서버를 띄워 출발 시각에 설문 10건을 한꺼번에 보내고 결과를 JSON 한 줄로 알린다
const CHILD_WRITER_SRC = `
import { createOrbitServer } from ${JSON.stringify(new URL('../experiences/exp-orbit04/server.mjs', import.meta.url).href)};
const [dataFile, goAt] = process.argv.slice(-2); // -e로 돌면 argv[1]부터가 인자다
console.error = () => {};
while (Date.now() < Number(goAt)) {}
let app;
try { app = createOrbitServer({ dataFile }); }
catch (e) { process.stdout.write(JSON.stringify({ ok: 0, code: e.code ?? String(e) })); process.exit(0); }
try {
  const { url } = await app.listen(0, '127.0.0.1');
  const statuses = await Promise.all(Array.from({ length: 10 }, () => fetch(url + '/api/survey/exit', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(${JSON.stringify(GOOD_SURVEY)}) }).then((r) => r.status)));
  process.stdout.write(JSON.stringify({ ok: statuses.filter((s) => s === 201).length, statuses }));
} finally { await app.close(); }
`;

test('저장: 실제 두 자식 프로세스가 같은 SQLite 파일에 10건씩 동시에 써도 둘 다 성공하고 20건이 빠짐없이 남는다', { timeout: 20_000 }, async (t) => {
  for (let round = 0; round < 2; round++) {
    const { dataFile } = storeDir(t);
    const goAt = Date.now() + 500; // 두 자식이 모듈을 다 읽은 뒤 같은 순간에 출발한다(빈 파일 초기화부터 겹친다)
    const children = [0, 1].map(() => spawn(process.execPath, ['--input-type=module', '-e', CHILD_WRITER_SRC, dataFile, String(goAt)], { stdio: ['ignore', 'pipe', 'pipe'] }));
    const killAll = () => { for (const c of children) if (c.exitCode === null && c.signalCode === null) c.kill('SIGKILL'); };
    onAfter(t, killAll);
    let timer;
    const results = await Promise.race([
      Promise.all(children.map((c) => new Promise((resolve, reject) => {
        let out = ''; let err = '';
        c.stdout.on('data', (b) => { out += b; });
        c.stderr.on('data', (b) => { err += b; });
        c.on('error', reject);
        c.on('close', (code) => {
          try { resolve(JSON.parse(out)); } catch { reject(new Error(`자식 출력 없음(종료 ${code}): ${err.slice(0, 500)}`)); }
        });
      }))),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('자식 프로세스가 8초 안에 끝나지 않았습니다')), 8000); }),
    ]).finally(() => { clearTimeout(timer); killAll(); });
    assert.deepEqual(results.map((r) => r.ok), [10, 10], `둘 다 10건씩 성공한다: ${JSON.stringify(results)}`);
    const disk = readDisk(dataFile);
    assert.equal(disk.userVersion, 1);
    assert.equal(disk.responses.length, 20, '유실 없이 20건이 디스크에 남는다');
  }
});

// 손상·미지원 파일은 옮기지도 지우지도 않고 저장을 잠근다(두 서버의 rename 경합으로 정상 DB를 치우는 일을 원천 차단).
// 원본 파일은 1바이트도 바뀌지 않고, 설문은 503, QR 방문은 세지 않고 쿠키도 주지 않는다.
async function assertBlockedIntact(t, { dir, dataFile, original, name }) {
  const { app, url } = await startServer(t, { dataFile });
  assert.ok(app.store.writeBlocked, `${name}: 저장을 잠근다`);
  assert.match(app.store.writeBlocked, /원본을 그대로 두고 저장을 잠갔습니다/, name);
  assert.equal(app.survey.responses.length, 0, name);
  assert.deepEqual(app.dailyVisits, {}, name);
  const r = await post(`${url}/api/survey/exit`, GOOD_SURVEY);
  assert.equal(r.status, 503, name);
  assert.equal(r.json.error, 'store_failed', name);
  const visit = await fetch(`${url}/go/exp-orbit04/`, { redirect: 'manual' });
  assert.equal(visit.status, 302, name);
  assert.equal(visit.headers.get('set-cookie'), null, `${name}: 못 센 방문에는 쿠키를 주지 않는다`);
  assert.deepEqual((await fetch(`${url}/api/go/summary`).then((x) => x.json())).dailyVisits, {}, name);
  const s = await fetch(`${url}/api/survey/exit/summary?guests=10`).then((x) => x.json());
  assert.equal(s.ok, true); assert.equal(s.total, 0); assert.equal(s.valid, 0); assert.equal(s.duplicatesExcluded, 0);
  await assert.rejects(app.store.appendResponse({ day: '2026-12-15', duplicate: false, immersion: '그렇다', value: '보통이다', recommend: '권하겠다' }), (e) => e.code === 'store_write_blocked');
  await assert.rejects(app.store.incrementDailyVisit('2026-12-15'), (e) => e.code === 'store_write_blocked');
  await app.close();
  큰견줌(readFileSync(dataFile), original, `${name}: 원본이 1바이트도 바뀌지 않는다`);
  assert.deepEqual(readdirSync(dir), ['runtime-store.sqlite'], `${name}: 원본을 옮기거나 새 파일(.broken·-wal·-shm)을 만들지 않는다`);
}

test('저장 파일: SQLite가 아닌 깨진 파일은 옮기지 않고 저장을 잠가(503·방문 미집계·쿠키 없음) 원본을 1바이트도 바꾸지 않는다', async (t) => {
  quiet(t);
  const { dir, dataFile } = storeDir(t);
  const bytes = Buffer.from('{"responses":[ 이건 SQLite가 아니다 '.repeat(20));
  writeFileSync(dataFile, bytes);
  await assertBlockedIntact(t, { dir, dataFile, original: bytes, name: '깨진 파일' });
});

test('저장 파일: user_version 2 미래 스키마는 version 1로 덮어쓰지도 옮기지도 않고 저장을 잠가 원본 그대로 둔다', async (t) => {
  quiet(t);
  const { dir, dataFile } = storeDir(t);
  makeDb(dataFile, `${SCHEMA_V1} CREATE TABLE extra_data (keep TEXT); PRAGMA user_version = 2;`, (db) => {
    insertRow(db, ONE_ROW);
    db.prepare('INSERT INTO extra_data (keep) VALUES (?)').run('미래 판 필드');
  });
  const original = readFileSync(dataFile);
  await assertBlockedIntact(t, { dir, dataFile, original, name: 'user_version 2' });
  const kept = new DatabaseSync(dataFile, { readOnly: true });
  onAfter(t, () => kept.close());
  assert.equal(kept.prepare('PRAGMA user_version').get().user_version, 2);
  assert.equal(kept.prepare('SELECT keep FROM extra_data').get().keep, '미래 판 필드');
});

test('저장 파일: user_version 1이어도 허용 범위 밖의 행이나 모자란 칸이 있으면 걸러 내거나 옮기지 않고 저장을 잠가 원본 그대로 둔다', async (t) => {
  quiet(t);
  const bad = {
    '보기 밖 응답': (db) => { insertRow(db, ONE_ROW); insertRow(db, ['2026-12-15', 0, '최고', '보통이다', '권하겠다']); },
    'duplicate 2': (db) => insertRow(db, ['2026-12-15', 2, '그렇다', '보통이다', '권하겠다']),
    '날짜 아님': (db) => insertRow(db, ['어제', 0, '그렇다', '보통이다', '권하겠다']),
    '방문 0건': (db) => db.prepare('INSERT INTO daily_visits (day, count) VALUES (?, ?)').run('2026-12-15', 0),
    '방문 날짜 아님': (db) => db.prepare('INSERT INTO daily_visits (day, count) VALUES (?, ?)').run('2026/12/15', 3),
  };
  for (const [name, fill] of Object.entries(bad)) {
    const { dir, dataFile } = storeDir(t);
    makeDb(dataFile, SCHEMA_V1_NO_CHECK, fill);
    await assertBlockedIntact(t, { dir, dataFile, original: readFileSync(dataFile), name });
  }
  // 칸이 모자란 version 1 파일도 손상으로 본다
  const { dir, dataFile } = storeDir(t);
  makeDb(dataFile, 'CREATE TABLE responses (id INTEGER PRIMARY KEY, day TEXT); CREATE TABLE daily_visits (day TEXT PRIMARY KEY, count INTEGER); PRAGMA user_version = 1;');
  await assertBlockedIntact(t, { dir, dataFile, original: readFileSync(dataFile), name: '칸 모자람' });
});

test('저장 파일: 손상 파일을 옮기는(rename) 코드 자체가 서버에 없다', () => {
  const src = readFileSync(path.join(EXP, 'server.mjs'), 'utf8');
  assert.ok(!/renameSync|\brename\(|\.broken/.test(src), '손상 파일 자동 rename·.broken 격리 경로가 남아 있지 않다');
  assert.match(src, /writeBlocked = `저장 파일\(\$\{file\}\)을 읽지 못해 원본을 그대로 두고 저장을 잠갔습니다/);
  assert.match(src, /확인하고 다른 곳에 백업한 뒤 치우고/);
});

test('저장: 응답 20만 건 SQLite 파일도 호출 스택 넘침 없이 SQL 집계로 바로 조회한다', { timeout: 30_000 }, async (t) => {
  const { dataFile } = storeDir(t);
  makeDb(dataFile, SCHEMA_V1, (db) => {
    const ins = db.prepare('INSERT INTO responses (day, duplicate, immersion, value, recommend) VALUES (?, ?, ?, ?, ?)');
    db.exec('BEGIN');
    for (let i = 0; i < 200_000; i++) ins.run(...ONE_ROW);
    db.exec('COMMIT');
  });
  const { url } = await startServer(t, { dataFile });
  const speed = speedWatch('20만 건 조회 2초 목표');
  const started = performance.now();
  const res = await fetch(`${url}/api/survey/exit/summary?guests=500000`);
  const took = performance.now() - started;
  assert.equal(res.status, 200);
  const s = await res.json();
  assert.equal(s.total, 200_000);
  assert.equal(s.valid, 200_000);
  assert.equal(s.meetsMinimum, true, '200000 ≥ 500000의 30%');
  assert.equal(s.counts.immersion['그렇다'], 200_000);
  assert.equal(s.counts.recommend['꼭 권하겠다'], 0, '고르지 않은 보기도 0으로 채운다');
  speed.check(took < 2000, `${took.toFixed(0)}ms`);
  speed.judge(t);
});

test('Commit-First: 쓰기가 250ms 걸리는 동안 미확정 응답·방문은 조회에 보이지 않고, 즉시 중단 방송은 200ms 안에 닿는다', timed(async (t) => {
  const { dataFile } = storeDir(t);
  const fixed = Date.UTC(2026, 11, 15, 3, 0, 0);
  let slow = false;
  const storeHooks = { beforeWrite: () => (slow ? sleep(250) : undefined) };
  const { app, url, wsUrl } = await startServer(t, { dataFile, now: () => fixed, storeHooks });
  const { id, hostKey } = (await post(`${url}/api/rooms`, { teamSize: 4 })).json;
  const players = await Promise.all(ROLE_SETS[4].map((role) => connectWsClient(`${wsUrl}?room=${id}&role=${role}`)));
  const host = await connectWsClient(`${wsUrl}?room=${id}&role=host&key=${encodeURIComponent(hostKey)}`);
  onAfter(t, () => [...players, host].forEach((c) => c.close()));
  await Promise.all(players.map((c) => c.waitFor((m) => m.type === 'state')));
  await host.waitFor((m) => m.type === 'state' && m.view.viewer === 'host');

  const speed = speedWatch('저장 대기 중 반응 시간 목표');
  slow = true;
  const heldAt = performance.now();
  const probe = loopProbe(t);
  const qr = fetch(`${url}/go/exp-orbit04/`, { redirect: 'manual' });
  const surveyRes = post(`${url}/api/survey/exit`, GOOD_SURVEY);
  await sleep(40); // 두 저장이 쓰기 직전에 기다리는 중
  assert.equal(app.survey.responses.length, 0, '확정 전 응답은 조회에 없다');
  assert.deepEqual(app.dailyVisits, {}, '확정 전 방문은 조회에 없다');
  assert.equal((await fetch(`${url}/api/survey/exit/summary?guests=10`).then((r) => r.json())).total, 0, '저장 대기 중 조회에 섞이지 않는다');
  assert.deepEqual((await fetch(`${url}/api/go/summary`).then((r) => r.json())).dailyVisits, {});
  assert.equal(readDisk(dataFile).responses.length, 0, '디스크에도 아직 없다');
  const since = players.map((c) => c.inbox.length);
  const sent = performance.now();
  host.json({ type: 'action', id: 21, action: { type: 'emergency_stop' } });
  const arrivals = await Promise.all(players.map((c, i) => c.waitFor((m) => m.type === 'emergency_stop' && m.veilActive === true, { since: since[i], timeoutMs: 5000 })));
  const worst = Math.max(...arrivals.map((a) => a.atMs - sent));

  const [q, s] = await Promise.all([qr, surveyRes]);
  const worstGap = probe.stop();
  assert.ok(performance.now() - heldAt >= 250);
  // 재기가 다 끝난 뒤에 적는다. 도중에 적으면 부하를 재느라 멈춘 1초가 이벤트 루프 공백으로 잡힌다
  speed.check(worst <= 200, `가장 늦은 도달 ${worst.toFixed(1)}ms`);
  speed.check(arrivals.every((a) => a.atMs < heldAt + 250), '저장이 끝난 뒤에 닿은 방송');
  speed.check(worstGap < 100, `이벤트 루프 최대 공백 ${worstGap.toFixed(1)}ms`);
  assert.equal(q.status, 302);
  assert.match(q.headers.get('set-cookie'), /^o4day=/);
  assert.equal(s.status, 201);
  const disk = readDisk(dataFile);
  assert.equal(disk.responses.length, 1);
  assert.deepEqual(disk.dailyVisits, { '2026-12-15': 1 });
  assert.equal(app.survey.responses.length, 1, '확정된 뒤에는 집계에 들어간다');
  assert.deepEqual(app.dailyVisits, { '2026-12-15': 1 });
  speed.judge(t);
}));

test('Commit-First: 한꺼번에 들어온 설문 20건과 방문이 줄 서서 하나도 빠지지 않고 저장된다', async (t) => {
  const { dataFile } = storeDir(t);
  const fixed = Date.UTC(2026, 11, 15, 3, 0, 0);
  const { app, url } = await startServer(t, { dataFile, now: () => fixed });
  const burst = await Promise.all([
    ...Array.from({ length: 20 }, () => post(`${url}/api/survey/exit`, GOOD_SURVEY)),
    fetch(`${url}/go/exp-orbit04/`, { redirect: 'manual' }),
    fetch(`${url}/go/exp-orbit04/`, { redirect: 'manual' }),
  ]);
  assert.ok(burst.slice(0, 20).every((r) => r.status === 201));
  const disk = readDisk(dataFile);
  assert.equal(disk.responses.length, 20);
  assert.deepEqual(disk.dailyVisits, { '2026-12-15': 2 });
  assert.equal(app.survey.responses.length, 20);
});

test('저장: 다른 연결이 BEGIN EXCLUSIVE로 잠그면 이벤트 루프를 막지 않고 설문 503·방문 미집계로 안전하게 실패하고, 풀리면 바로 저장한다', timed(async (t) => {
  quiet(t);
  const { dataFile } = storeDir(t);
  const fixed = Date.UTC(2026, 11, 15, 3, 0, 0);
  const { app, url } = await startServer(t, { dataFile, now: () => fixed, storeHooks: { busyRetryMs: 80 } });
  assert.equal((await post(`${url}/api/survey/exit`, GOOD_SURVEY)).status, 201);

  const speed = speedWatch('잠긴 저장소의 반응 시간 목표'); // 부하는 잠금을 쥐기 전에 잰다
  const locker = new DatabaseSync(dataFile);
  onAfter(t, () => { try { locker.close(); } catch {} });
  locker.exec('BEGIN EXCLUSIVE');
  locker.prepare('INSERT INTO daily_visits (day, count) VALUES (?, ?)').run('2026-12-01', 1); // 쓰기 잠금을 실제로 쥔다
  const probe = loopProbe(t);
  const startedAt = performance.now();
  const r = await post(`${url}/api/survey/exit`, GOOD_SURVEY);
  const tookMs = performance.now() - startedAt;
  assert.equal(r.status, 503);
  assert.equal(r.json.error, 'store_failed');
  assert.ok(tookMs >= 70, `busyRetryMs 동안 다시 시도했다(${tookMs.toFixed(0)}ms)`);
  const visit = await fetch(`${url}/go/exp-orbit04/`, { redirect: 'manual' });
  assert.equal(visit.status, 302);
  assert.equal(visit.headers.get('set-cookie'), null, '못 센 방문에는 쿠키를 주지 않는다');
  // WAL이라 잠긴 동안에도 조회는 커밋된 몫까지 그대로 읽는다
  assert.deepEqual((await fetch(`${url}/api/go/summary`).then((x) => x.json())).dailyVisits, {});
  assert.equal((await fetch(`${url}/api/survey/exit/summary?guests=10`).then((x) => x.json())).total, 1);
  const worstGap = probe.stop();
  speed.check(tookMs < 1000, `설문 503까지 ${tookMs.toFixed(0)}ms`); // 오래 붙잡지 않는다
  speed.check(worstGap < 50, `이벤트 루프 최대 공백 ${worstGap.toFixed(1)}ms`);

  locker.exec('ROLLBACK');
  locker.close();
  assert.equal((await post(`${url}/api/survey/exit`, GOOD_SURVEY)).status, 201, '잠금이 풀리면 바로 저장한다');
  assert.match((await fetch(`${url}/go/exp-orbit04/`, { redirect: 'manual' })).headers.get('set-cookie'), /^o4day=/);
  const disk = readDisk(dataFile);
  assert.equal(disk.responses.length, 2);
  assert.deepEqual(disk.dailyVisits, { '2026-12-15': 1 }, '잠근 쪽이 되돌린 행은 남지 않는다');
  assert.equal(app.survey.responses.length, 2);
  speed.judge(t);
}));

test('현장 QR 경로: 저장에 실패하면 방문 수를 세지 않고 쿠키를 주지 않는다, HEAD는 세지 않는다', async (t) => {
  quiet(t);
  const { dataFile } = storeDir(t);
  let fail = true;
  const storeHooks = { beforeWrite: async () => { if (fail) throw new Error('ENOSPC 흉내'); } };
  const { url } = await startServer(t, { dataFile, storeHooks });
  const r1 = await fetch(`${url}/go/exp-orbit04/`, { redirect: 'manual' });
  assert.equal(r1.status, 302);
  assert.equal(r1.headers.get('set-cookie'), null, '못 센 방문에는 쿠키를 주지 않는다');
  assert.deepEqual((await fetch(`${url}/api/go/summary`).then((r) => r.json())).dailyVisits, {});
  fail = false;
  const head = await fetch(`${url}/go/exp-orbit04/`, { method: 'HEAD', redirect: 'manual' });
  assert.equal(head.status, 302);
  assert.equal(head.headers.get('location'), '/ar.html?from=qr');
  assert.equal(head.headers.get('set-cookie'), null, 'HEAD에는 쿠키를 주지 않는다');
  assert.deepEqual((await fetch(`${url}/api/go/summary`).then((r) => r.json())).dailyVisits, {}, 'HEAD는 방문으로 세지 않는다');
  const r2 = await fetch(`${url}/go/exp-orbit04/`, { redirect: 'manual' });
  assert.match(r2.headers.get('set-cookie'), /^o4day=/);
  assert.deepEqual(Object.values((await fetch(`${url}/api/go/summary`).then((r) => r.json())).dailyVisits), [1]);
  assert.deepEqual(Object.values(readDisk(dataFile).dailyVisits), [1]);
});

test('저장: 단독 createSurveyStore()는 저장소 없이 메모리 배열로 그대로 동작한다', async () => {
  const s = createSurveyStore();
  for (let i = 0; i < 5; i++) assert.equal((await s.submit(GOOD_SURVEY)).status, 201);
  assert.equal(s.responses.length, 5);
  const sum = s.summary({ guests: 10 });
  assert.equal(sum.valid, 5); assert.equal(sum.meetsMinimum, true);
  assert.equal(sum.counts.value['보통이다'], 5);
  assert.equal(sum.counts.value['매우 그렇다'], 0);
});

test('출구 질문지: toString·constructor·__proto__ 같은 프로토타입 키는 unknown_field 400', async (t) => {
  const { app, url } = await startServer(t);
  for (const k of ['toString', 'constructor', 'hasOwnProperty', 'valueOf']) {
    const r = await post(`${url}/api/survey/exit`, { ...GOOD_SURVEY, [k]: 'x' });
    assert.equal(r.status, 400, k);
    assert.equal(r.json.error, 'unknown_field', k);
  }
  const raw = `{"ageOver14":"yes","answeredBefore":"no","immersion":"그렇다","value":"보통이다","recommend":"권하겠다","__proto__":{"x":1}}`;
  const res = await fetch(`${url}/api/survey/exit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'unknown_field');
  assert.equal(app.survey.responses.length, 0);
});

test('3단계: 2초 지난 동시 스위치 입력은 아무도 다시 누르지 않아도 조회·tick에서 지워진다(2인, 1초에 누르고 5초에 조회)', () => {
  const armAt = T0 + 1000;
  for (const look of ['player', 'host', 'tick']) {
    const changed = [];
    const r = new OrbitRoom({ id: 'TEST', teamSize: 2, nowMs: T0, rng: seeded(43), onRoomChanged: (id) => changed.push(id) });
    clearStage1(r, T0); clearStage2(r, T0);
    armSwitch(r, armAt - 1000);
    assert.equal(r.pressSyncSwitch('crew_a', armAt).result, 'waiting');
    assert.equal(r.getPlayerView('crew_a', armAt + 1500).stage3.pressedByMe, true, '2초 안에는 남아 있다');
    changed.length = 0;
    const at = armAt + 4000;
    if (look === 'tick') assert.equal(r.tick(at), true, '지운 입력이 있으면 tick은 true');
    // host 회차는 손님 화면을 부르기 전에 진행자 화면만 먼저 본다(진행자 단독 조회로도 지워져야 한다)
    let h;
    if (look === 'host') {
      h = r.getHostView(at);
      assert.deepEqual(h.progress.pressedRoles, [], '진행자 단독 조회로 지운다');
      assert.equal(h.sync.pressedCount, 0, '진행자 단독 조회로 지운다');
      assert.deepEqual(changed, ['TEST'], '진행자 단독 조회에서 방송을 부른다');
    }
    const a = r.getPlayerView('crew_a', at);
    h ??= r.getHostView(at);
    assert.equal(a.sync.pressedCount, 0, look);
    assert.equal(a.stage3.pressedByMe, false, look);
    assert.deepEqual(h.progress.pressedRoles, [], look);
    assert.equal(h.sync.pressedCount, 0, look);
    assert.deepEqual(changed, ['TEST'], '지웠으면 방송을 한 번 부른다');
    assert.equal(r.tick(at + 10), false, '더 지울 것이 없으면 false');
    assert.equal(r.status, 'running');
  }
});

test('서버: 2초 지난 동시 스위치 입력이 지워지면 주기 tick이 WS로 pressedCount 0을 바로 방송한다', async (t) => {
  let clock = T0;
  const { app, url, wsUrl } = await startServer(t, { now: () => clock, tickMs: 20, rng: seeded(43) });
  const { id } = (await post(`${url}/api/rooms`, { teamSize: 2 })).json;
  const r = app.rooms.get(id).room;
  clearStage1(r, clock); clearStage2(r, clock); armSwitch(r, clock);
  const c = await connectWsClient(`${wsUrl}?room=${id}&role=crew_b`);
  onAfter(t, () => c.close());
  await c.waitFor((m) => m.type === 'state');
  c.json({ type: 'action', id: 1, action: { type: 'press_sync_switch' } });
  // crew_b 화면에도 누른 사람 수 1이 먼저 간다
  await c.waitFor((m) => m.type === 'state' && m.view.sync.pressedCount === 1);
  const since = c.inbox.length;
  clock += 2_500;
  const got = await c.waitFor((m) => m.type === 'state' && m.view.sync.pressedCount === 0, { since, timeoutMs: 1000 });
  assert.equal(got.msg.view.stage3.pressedByMe, false);
});

// ───────── WebSocket 닫기·예약 opcode

function closeFrameOf(buf) {
  for (let f; (f = decodeFrame(buf)) && !f.error; buf = buf.subarray(f.size)) if (f.opcode === 0x8) return f;
  return null;
}

test('WebSocket: 닫는 사유는 UTF-8 123바이트 안에서 글자를 자르지 않고, 한글 42자 사유도 정상으로 주고받는다', async (t) => {
  assert.equal(closeReasonBytes('가'.repeat(41)).length, 123);
  assert.equal(closeReasonBytes('가'.repeat(42)).toString('utf8'), '가'.repeat(41));
  for (const s of ['a' + '가'.repeat(41), 'ab' + '가'.repeat(41), '😀'.repeat(40), 'x'.repeat(200)]) {
    const b = closeReasonBytes(s);
    assert.ok(b.length <= 123 && b.length >= 120, s.slice(0, 3));
    assert.ok(!b.toString('utf8').includes('�'), '글자 중간을 자르지 않는다');
    assert.ok(s.startsWith(b.toString('utf8')));
  }
  const { url, wsUrl, app } = await startServer(t);
  const { id } = (await post(`${url}/api/rooms`, { teamSize: 2 })).json;
  const c = await connectWsClient(`${wsUrl}?room=${id}&role=crew_a`);
  await c.waitFor((m) => m.type === 'state');
  const closed = new Promise((r) => c.once('close', r));
  const reason = '현장연결정리'.repeat(7); // 한글 42자 = 126바이트
  assert.equal([...reason].length, 42);
  for (const s of app.ws.clients) s.close(4000, reason);
  assert.equal(await closed, 4000, '프로토콜 오류(1002)가 아니라 보낸 코드 그대로 닫힌다');
  assert.equal(c.closeReason, [...reason].slice(0, 41).join(''));
  assert.ok(Buffer.byteLength(c.closeReason) <= 123);
});

test('WebSocket: 예약된 제어 opcode(0xB~0xF)와 데이터 opcode(0x3~0x7)는 1002로 닫는다', async (t) => {
  const { url, wsUrl } = await startServer(t);
  const { id } = (await post(`${url}/api/rooms`, { teamSize: 2 })).json;
  for (const op of [0xb, 0xf, 0x3]) {
    const c = await connectWsClient(`${wsUrl}?room=${id}&role=crew_a`);
    await c.waitFor((m) => m.type === 'state');
    const closed = new Promise((r) => c.once('close', r));
    c.socket.write(encodeFrame(op, '', true));
    assert.equal(await closed, 1002, `opcode 0x${op.toString(16)}`);
  }
});

test('WebSocket: 손님이 Close만 보내고 TCP를 닫지 않아도 1초 뒤 서버가 끊어 접속 목록에 남지 않는다', async (t) => {
  const { url, port, app } = await startServer(t);
  const { id } = (await post(`${url}/api/rooms`, { teamSize: 2 })).json;
  const key = randomBytes(16).toString('base64');
  // allowHalfOpen: 서버의 FIN을 받아도 이쪽은 닫지 않는 손님
  const sock = net.connect({ port, host: '127.0.0.1', allowHalfOpen: true });
  onAfter(t, () => sock.destroy());
  sock.on('error', () => {});
  await new Promise((r) => sock.once('connect', r));
  let buf = Buffer.alloc(0); let handshaken = false;
  const gotClose = new Promise((resolve) => {
    sock.on('data', (c) => {
      buf = Buffer.concat([buf, c]);
      if (!handshaken) { const end = buf.indexOf('\r\n\r\n'); if (end < 0) return; handshaken = true; buf = buf.subarray(end + 4); }
      const f = closeFrameOf(buf);
      if (f) resolve(f);
    });
  });
  sock.write(`GET /ws?room=${id}&role=crew_a HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
  const connectBy = performance.now() + 2000;
  while (app.ws.clients.size === 0) {
    assert.ok(performance.now() < connectBy, '2초 안에 서버 접속 목록에 들어와야 한다');
    await new Promise((r) => setTimeout(r, 5));
  }
  const speed = speedWatch('반쯤 닫힌 손님을 빼는 2초 목표');
  const p = Buffer.alloc(2); p.writeUInt16BE(1000, 0);
  const sentAt = performance.now();
  sock.write(encodeFrame(0x8, p, true));
  let closeTimer;
  const reply = await Promise.race([
    gotClose,
    new Promise((_, reject) => { closeTimer = setTimeout(() => reject(new Error('2초 안에 Close 답이 오지 않았습니다')), 2000); }),
  ]).finally(() => clearTimeout(closeTimer));
  assert.equal(reply.payload.readUInt16BE(0), 1000, 'Close에는 Close로 답한다');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(app.ws.clients.size, 1, '1초 동안은 상대의 FIN을 기다린다');
  while (app.ws.clients.size > 0 && performance.now() - sentAt < 3000) await new Promise((r) => setTimeout(r, 20));
  const dropped = performance.now() - sentAt;
  assert.equal(app.ws.clients.size, 0, 'FIN이 안 와도 접속 목록에서 빠진다');
  speed.check(dropped < 2000, `${dropped.toFixed(0)}ms`);
  speed.judge(t);
});

test('WebSocket: 조각 프레임 누적 길이가 1MB를 넘으면 1009로 닫는다', async (t) => {
  const { url, wsUrl } = await startServer(t);
  const { id } = (await post(`${url}/api/rooms`, { teamSize: 2 })).json;
  const c = await connectWsClient(`${wsUrl}?room=${id}&role=crew_a`);
  await c.waitFor((m) => m.type === 'state');
  const closed = new Promise((r) => c.once('close', r));
  const chunk = Buffer.alloc(300 * 1024, 0x61);
  const first = encodeFrame(0x1, chunk, true); first[0] &= 0x7f;
  const mids = Array.from({ length: 3 }, () => { const f = encodeFrame(0x0, chunk, true); f[0] &= 0x7f; return f; });
  c.socket.write(Buffer.concat([first, ...mids]));
  assert.equal(await closed, 1009);
});

// ───────────────────────── 시네마틱 비주얼 · 배경음 · 집계 스냅샷

test('정적 자산: 윤슬 포트레이트와 4구역 배경은 image/webp, 고정 배경음은 audio/mpeg, 배경음 경로 탈출은 404', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'orbit04-bgm-'));
  onAfter(t, () => rmSync(dir, { recursive: true, force: true }));
  const bgmFile = path.join(dir, 'ambient.mp3');
  const bytes = Buffer.concat([Buffer.from('ID3'), randomBytes(4096)]);
  writeFileSync(bgmFile, bytes);
  const { url } = await startServer(t, { bgmFile });
  for (const p of ['/assets/yunseul-control.webp', '/assets/zone-power.webp', '/assets/zone-oxygen.webp', '/assets/zone-orbit.webp', '/assets/zone-comms.webp']) {
    const r = await fetch(url + p);
    assert.equal(r.status, 200, p);
    assert.equal(r.headers.get('content-type'), 'image/webp', p);
    const b = Buffer.from(await r.arrayBuffer());
    assert.equal(b.toString('ascii', 0, 4), 'RIFF', p);
    assert.equal(b.toString('ascii', 8, 12), 'WEBP', p);
  }
  const bgm = await fetch(`${url}/shared-bgm/orbit-ambient.mp3`);
  assert.equal(bgm.status, 200);
  assert.equal(bgm.headers.get('content-type'), 'audio/mpeg');
  assert.equal(bgm.headers.get('accept-ranges'), 'bytes');
  assert.deepEqual(Buffer.from(await bgm.arrayBuffer()), bytes, '고정 파일 하나를 그대로 보낸다');
  const head = await fetch(`${url}/shared-bgm/orbit-ambient.mp3`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-type'), 'audio/mpeg');
  assert.equal(Number(head.headers.get('content-length')), bytes.length);
  // 휴대폰 사파리가 쓰는 구간 요청
  const part = await fetch(`${url}/shared-bgm/orbit-ambient.mp3`, { headers: { range: 'bytes=0-99' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 0-99/${bytes.length}`);
  assert.deepEqual(Buffer.from(await part.arrayBuffer()), bytes.subarray(0, 100));
  assert.equal((await fetch(`${url}/shared-bgm/orbit-ambient.mp3`, { headers: { range: `bytes=${bytes.length}-` } })).status, 416);
  for (const p of ['/shared-bgm/../server.mjs', '/shared-bgm/..%2F..%2Fserver.mjs', '/shared-bgm/%2e%2e%2f%2e%2e%2fserver.mjs', '/shared-bgm/..%2F..%2F..%2Fdocs%2F%ED%99%8D%EB%B3%B4%EB%AC%BC%2FBGM%2FREADME.md',
    '/shared-bgm/orbit-ambient.mp3%00', '/shared-bgm/orbit-ambient.mp3/..%2F..%2Fserver.mjs', '/shared-bgm/other.mp3', '/shared-bgm/', '/shared-bgm/ORBIT-AMBIENT.mp3']) {
    assert.equal((await fetch(url + p)).status, 404, p);
  }
  assert.equal((await fetch(`${url}/shared-bgm/orbit-ambient.mp3`, { method: 'POST' })).status, 405);
  // 파일이 없을 때만 404
  const { url: url2 } = await startServer(t, { bgmFile: path.join(dir, 'none.mp3') });
  assert.equal((await fetch(`${url2}/shared-bgm/orbit-ambient.mp3`)).status, 404);
  // 실제 배치 자리(docs/홍보물/BGM)의 곡: 있으면 200 + audio/mpeg로 내려온다
  const { url: url3 } = await startServer(t);
  const real = await fetch(`${url3}/shared-bgm/orbit-ambient.mp3`, { method: 'HEAD' });
  if (existsSync(BGM_FILE)) {
    assert.equal(real.status, 200);
    assert.equal(real.headers.get('content-type'), 'audio/mpeg');
  } else {
    t.diagnostic(`배경음 원본이 아직 없습니다: ${BGM_FILE}`);
    assert.equal(real.status, 404);
  }
  assert.ok(BGM_FILE.endsWith(path.join('docs', '홍보물', 'BGM', 'PULSE_NOCTIN_미드나잇신스_187s_e09de7ff.mp3')));
});

test('화면: 윤슬 실사 포트레이트, 4구역 배경 매핑, 실사·3D 전환, 배경음 토글과 즉시 중단 정지', () => {
  const app = readFileSync(path.join(EXP, 'public', 'app.mjs'), 'utf8');
  const html = readFileSync(path.join(EXP, 'public', 'index.html'), 'utf8');
  const ar = readFileSync(path.join(EXP, 'public', 'ar.html'), 'utf8');
  const css = readFileSync(path.join(EXP, 'public', 'styles.css'), 'utf8');
  // 윤슬 포트레이트: 손님·진행자 관제 카드(index), 끝 화면 카드(app), 대기 줄 AR 카드(ar)
  for (const [name, src] of [['index.html', html], ['ar.html', ar]]) {
    assert.match(src, /<img[^>]*src="\/assets\/yunseul-control\.webp"[^>]*alt="지상 관제 윤슬"/, name);
  }
  assert.match(ar, /<div class="ar-card">[\s\S]*yunseul-control\.webp[\s\S]*<strong>AI 가상 관제사 윤슬 \(RIVET\)<\/strong>[\s\S]*<\/div>/);
  // 대기 줄 화면만 본 손님도 윤슬이 AI 가상 인물임을 안다(실사형 AI 모델 고지)
  assert.ok(ar.includes('AI 가상 관제사 윤슬 (RIVET)'));
  assert.match(app, /YUNSEUL_PORTRAIT = '\/assets\/yunseul-control\.webp'/);
  assert.match(app, /src="\$\{YUNSEUL_PORTRAIT\}" alt="지상 관제 윤슬"/);
  assert.match(css, /\.y-photo\{[^}]*aspect-ratio:16\/9[^}]*object-fit:cover;object-position:center 20%;border:1px solid/);
  // 실사 관제창이 기본, 3D 도형으로 바꾸는 단추
  assert.match(html, /<main class="stage" id="stage-wrap" data-view="photo">/);
  assert.match(html, /<img id="zone-backdrop"[^>]*src="\/assets\/zone-comms\.webp"/);
  assert.match(html, /id="toggle-view"[^>]*>3D 도형 보기</);
  assert.match(app, /'3D 도형 보기' : '실사 관제창 보기'/);
  assert.match(css, /\.stage\[data-view=webgl\] \.zone-backdrop/);
  // 역할·단계별 배경 매핑
  for (const z of ['power', 'oxygen', 'orbit', 'comms']) assert.match(app, new RegExp(`${z}: '/assets/zone-${z}\\.webp'`));
  assert.match(app, /crew_a: \['power', 'orbit', 'orbit'\]/);
  assert.match(app, /crew_b: \['oxygen', 'oxygen', 'comms'\]/);
  assert.match(app, /orbit_comms: \['orbit', 'orbit', 'comms'\]/);
  assert.match(app, /v\.viewer === 'host'\) return 'comms'/, '진행자 제어판은 중앙 브리지');
  assert.match(app, /setBackdrop\('comms'\)/, '첫 화면은 중앙 브리지');
  assert.match(app, /setBackdrop\(backdropZone\(v\)\)/);
  // 실사 위에도 0.16초 깜박임과 중단 검은 막
  assert.match(app, /import \{[^}]*BLINK[^}]*\} from '\.\/space-stage\.mjs'/);
  assert.match(app, /veilOn \? 1 : now < blinkUntil \? \(\(blinkUntil - now\) \/ BLINK\) \* 0\.85 : 0/);
  assert.match(app, /stage\.snapTurn\(deg\); startBlink\(\);/);
  assert.match(css, /\.zone-blink\{background:var\(--ink\)/);
  // 배경음 토글
  assert.match(html, /<button id="btn-bgm" type="button" aria-pressed="false"[^>]*>배경음 켜기<\/button>/);
  assert.match(html, /<audio id="bgm" src="\/shared-bgm\/orbit-ambient\.mp3" loop preload="none"><\/audio>/);
  assert.match(app, /BGM_VOLUME = 0\.28/);
  assert.match(app, /on \? '배경음 끄기' : '배경음 켜기'/);
  assert.match(app, /setAttribute\('aria-pressed', String\(on\)\)/);
  assert.match(app, /Promise\.resolve\(bgm\.play\(\)\)\.catch\(fail\)/, '재생 실패는 조용히 되돌린다');
  // veilActive가 들어오면 즉시 멈추고, 풀리면 켜 둔 경우에만 다시 튼다
  assert.match(app, /function syncBgmToVeil\(veilActive\) \{\s*if \(veilActive === true\) pauseBgm\(\);\s*else if \(bgmWanted\) playBgm\(\);/);
  assert.match(app, /stage\.setVeil\(on\);\s*syncBgmToVeil\(on\);/);
  assert.match(app, /applyVeil\(v\.veilActive\)/);
  // 기존 접근성·390px 보정은 그대로
  assert.match(app, /aria-activedescendant/);
  assert.match(app, /inert/);
  assert.ok(!/backdrop-filter|text-shadow|drop-shadow|@keyframes/.test(css), '네온 글로우·유리 효과·흔들림 애니메이션 없음');
});

test('설문 집계: 총계와 세 문항 GROUP BY를 한 읽기 트랜잭션에서 읽어, 그사이 다른 서버가 6번째 응답을 커밋해도 섞이지 않는다', async (t) => {
  const { dataFile } = storeDir(t);
  let inject = false; let injected = 0;
  const storeHooks = {
    // 총계를 읽은 직후, 다른 프로세스가 커밋하듯 별도 연결로 6번째 응답을 넣는다
    afterSummaryTotals() {
      if (!inject) return;
      inject = false;
      const other = new DatabaseSync(dataFile);
      try { insertRow(other, ['2026-12-15', 0, '매우 그렇다', '매우 그렇다', '꼭 권하겠다']); } finally { other.close(); }
      injected++;
    },
  };
  const { app } = await startServer(t, { dataFile, storeHooks });
  for (let i = 0; i < 5; i++) await app.store.appendResponse({ day: '2026-12-15', duplicate: false, immersion: '그렇다', value: '보통이다', recommend: '권하겠다' });
  const total = (counts) => Object.values(counts).reduce((a, b) => a + b, 0);
  inject = true;
  const s = app.survey.summary({ guests: 10 });
  assert.equal(injected, 1, '집계 도중에 다른 연결이 커밋했다');
  assert.equal(s.total, 5);
  assert.equal(s.valid, 5);
  assert.equal(s.meetsMinimum, true);
  for (const col of ['immersion', 'value', 'recommend']) assert.equal(total(s.counts[col]), 5, `${col} 합계가 valid와 같은 스냅샷`);
  assert.equal(s.counts.value['매우 그렇다'], 0);
  // 트랜잭션은 닫혔으니 다음 조회에는 6건이 함께 보이고, 그 뒤 쓰기도 막히지 않는다
  const after = app.survey.summary({ guests: 10 });
  assert.equal(after.valid, 6);
  for (const col of ['immersion', 'value', 'recommend']) assert.equal(total(after.counts[col]), 6, col);
  await app.store.appendResponse({ day: '2026-12-15', duplicate: true, immersion: '그렇다', value: '보통이다', recommend: '권하겠다' });
  assert.equal(readDisk(dataFile).responses.length, 7);
  // 소스에서도 총계·GROUP BY가 BEGIN ~ COMMIT 안에 있고 오류 때 ROLLBACK한다
  const src = readFileSync(path.join(EXP, 'server.mjs'), 'utf8');
  const body = src.slice(src.indexOf('getSurveySummary({ guests } = {}) {'), src.indexOf('// 진행 중인 쓰기를 마친 뒤 닫는다'));
  assert.match(body, /d\.exec\('BEGIN'\);\s*try \{\s*const agg = [\s*\S]*GROUP BY[\s\S]*d\.exec\('COMMIT'\);\s*return summary;\s*\} catch \(e\) \{\s*try \{ d\.exec\('ROLLBACK'\); \} catch \{\}/);
});

// ───────────────────────── 체험 전후 온라인 입구(가상 공원 · 출구 QR · 20초 티저 · 대기 줄 3단계)

// fetch는 「/park/../server.mjs」를 미리 줄여 버리므로 경로 탈출은 받은 그대로 보낸다
async function rawGet(url, rawPath, method = 'GET', headers = {}) {
  const http = await import('node:http');
  const { port, hostname } = new URL(url);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: hostname, port, method, path: rawPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('온라인 가상 공원: /park는 /park/로 보내고, synk-park 정적 파일을 같은 서버에서 내보내며 경로 탈출은 404다', async (t) => {
  const { url } = await startServer(t);
  const r = await fetch(`${url}/park`, { redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/park/');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const index = await fetch(`${url}/park/`);
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /^text\/html/);
  assert.match(await index.text(), /SYNK PARK/);
  const looks = await fetch(`${url}/park/src/looks.mjs`);
  assert.equal(looks.status, 200);
  assert.match(looks.headers.get('content-type'), /^text\/javascript/);
  const depth = await fetch(`${url}/park/assets/looks/A/depth.bin`);
  assert.equal(depth.status, 200);
  assert.equal(depth.headers.get('content-type'), 'application/octet-stream');
  assert.equal((await fetch(`${url}/park/`, { method: 'HEAD' })).status, 200);
  for (const p of ['/park/../server.mjs', '/park/../exp-orbit04/server.mjs', '/park/..%2F..%2Fexp-orbit04%2Fserver.mjs', '/park/%2e%2e/exp-orbit04/server.mjs',
    '/park/%2e%2e/server.mjs', '/park/%2e%2e%2fserver.mjs', '/park/%2e%2e%2fexp-orbit04%2fserver.mjs',
    '/park/%00', '/park/index.html%00.js', '/park/no-such-file.html', '/park/src/']) {
    const res = await rawGet(url, p);
    assert.equal(res.status, 404, p);
    assert.ok(!res.body.toString('utf8').includes('createOrbitServer'), `${p}: 서버 원본이 새지 않는다`);
  }
  assert.equal((await fetch(`${url}/park/`, { method: 'POST' })).status, 405);
});

const OFFLINE_GUIDE = '현장 전용 와이파이에서는 인터넷 연결 없이 이 공간의 체험과 가상 공원 미리 보기만 열립니다. 다음 팝업 일정 안내는 퇴장 데스크의 현장 진행자에게 문의하거나 공식 유튜브 @rivet_synk 공지에서 확인해 주세요.';

test('출구 QR: /go/exp-orbit04/after/는 같은 하루 집계를 쓰고 후속 입구로 보내며, HEAD는 세지 않는다', async (t) => {
  const { url } = await startServer(t);
  const head = await fetch(`${url}/go/exp-orbit04/after/`, { method: 'HEAD', redirect: 'manual' });
  assert.equal(head.status, 302);
  assert.equal(head.headers.get('location'), '/after.html?from=qr');
  assert.equal(head.headers.get('set-cookie'), null, 'HEAD는 쿠키를 주지 않는다');
  let sum = await fetch(`${url}/api/go/summary`).then((x) => x.json());
  assert.deepEqual(sum.dailyVisits, {}, 'HEAD는 세지 않는다');
  const r1 = await fetch(`${url}/go/exp-orbit04/after/`, { redirect: 'manual' });
  assert.equal(r1.status, 302);
  assert.equal(r1.headers.get('location'), '/after.html?from=qr');
  assert.equal(r1.headers.get('cache-control'), 'no-store');
  const cookie = r1.headers.get('set-cookie');
  assert.match(cookie, /^o4day=\d{4}-\d{2}-\d{2}; Path=\/go\/exp-orbit04;/);
  // 같은 브라우저가 입장 QR과 출구 QR을 모두 찍어도 하루 한 번만 센다
  const again = await fetch(`${url}/go/exp-orbit04/after`, { redirect: 'manual', headers: { cookie: cookie.split(';')[0] } });
  assert.equal(again.status, 302);
  assert.equal(again.headers.get('location'), '/after.html?from=qr');
  await fetch(`${url}/go/exp-orbit04/`, { redirect: 'manual', headers: { cookie: cookie.split(';')[0] } });
  sum = await fetch(`${url}/api/go/summary`).then((x) => x.json());
  assert.deepEqual(Object.values(sum.dailyVisits), [1]);

  const page = await fetch(`${url}/after.html`);
  assert.equal(page.status, 200);
  const html = await page.text();
  for (const s of [
    '<title>궤도 04 체험 후속 입구 · SYNK EXPERIENCE</title>',
    '궤도 04 체험을 마친 팀을 위한 다음 입구',
    '방금 체험에서 만난 세계와 인물을 온라인 가상 공원과 공식 채널에서 가입 없이 이어 볼 수 있습니다.',
    '온라인 가상 공원 SYNK PARK',
    '남산 아래 서울의 가상 공원 광장을 360도 입체 화면으로 둘러보고, 다섯 캐릭터 친구들과 앞으로 열릴 공연 무대를 만나 보세요.',
    '가상 공원 바로 들어가기', '<h2 id="after-rivet-h">지상 관제사 윤슬 (AI 가상 걸그룹 RIVET)</h2>',
    '오늘 귀환을 안내한 윤슬은 SYNK 엔터테인먼트가 AI로 만든 가상 걸그룹 RIVET의 멤버입니다. 공식 유튜브와 인스타그램에서 무대와 새 소식을 만나 보세요.',
    '<p class="handle">공식 유튜브 <span id="rivet-handle">@rivet_synk</span> / 인스타그램 <span>@synkpulse</span></p>',
    '<button type="button" id="copy-rivet">유튜브 아이디 복사</button>',
    "'@rivet_synk 유튜브 아이디를 복사했습니다.'", "'@rivet_synk 유튜브 아이디를 선택했습니다. 길게 눌러 복사해 주세요.'",
    OFFLINE_GUIDE,
    '30초 익명 질문지와 다음 일정',
    '오늘 몰입감과 만족도를 30초 익명 질문지로 남겨 주세요. 만 14세 이상 동의하신 분만 참여하며 이름과 연락처는 받지 않습니다.',
    '30초 익명 질문지 열기', '다음 팝업 사전 알림 보기',
    '이 화면은 이름, 전화번호, 이메일, 기기 식별 쿠키를 수집하지 않으며 외부 광고 추적기를 불러오지 않습니다.',
  ]) assert.ok(html.includes(s), s);
  assert.match(html, /<a class="primary" id="after-go-park" href="\/park\/">가상 공원 바로 들어가기<\/a>/);
  assert.match(html, /href="\/\?survey=1">30초 익명 질문지 열기</);
  assert.match(html, /<img class="y-photo" src="\/assets\/yunseul-control\.webp" alt="지상 관제 윤슬"/);
  assert.equal((html.match(/<img class="y-photo"/g) || []).length, 3, '세 카드 모두 16:9 실사');
  // RIVET 채널은 공식 유튜브(@rivet_synk), PULSE 인스타그램은 @synkpulse, 윤슬은 AI 가상 걸그룹 멤버로 밝힌다
  for (const old of ['공식 인스타그램 · 스레드', '채널 아이디 복사', 'synk.im', '걸그룹 RIVET 멤버로 활동하고']) assert.equal(html.includes(old), false, old);
  assert.ok(html.includes('AI로 만든 가상 걸그룹 RIVET'));
  assert.equal((html.match(/@synkpulse/g) || []).length, 1);
  for (const src of ['/park/assets/brief/show-river.webp', '/assets/zone-orbit.webp', '/assets/yunseul-control.webp']) {
    assert.ok(html.includes(`<img class="y-photo" src="${src}"`), src);
    assert.equal((await fetch(url + src, { method: 'HEAD' })).status, 200, src);
  }
  assert.match(html, /import \{ waitlistTarget \} from '\/next-links\.mjs'/);
  assert.match(html, /const target = waitlistTarget\(location\.search, location\);\s*\$\('after-go-waitlist'\)\.href = target\.href;/, '후속 입구는 기본 안내(FIELD_WAITLIST)를 쓴다');
  // 개인정보 입력칸 · 식별 쿠키 · 외부 주소 · 저장소 0건
  assert.equal(/<input\b/i.test(html) || /<textarea\b/i.test(html) || /<form\b/i.test(html), false, '입력칸이 없다');
  assert.equal(/<input[^>]*type="(email|tel|text)"/i.test(html), false);
  assert.equal(/document\.cookie|localStorage|sessionStorage|navigator\.sendBeacon/.test(html), false);
  assert.equal(/https?:\/\//.test(html), false, '외부 주소를 부르지 않는다');
  // 끝 화면과 사이드바에서 후속 입구로 이어지고, ?survey=1이면 질문지가 바로 열린다
  const app = readFileSync(path.join(EXP, 'public', 'app.mjs'), 'utf8');
  const index = readFileSync(path.join(EXP, 'public', 'index.html'), 'utf8');
  assert.match(app, /data-do="open-survey">체험 직후 30초 익명 질문지<\/button>\s*<a class="act primary" href="\/after\.html">가상 공원 · 윤슬 채널 이어 보기<\/a>\s*<a class="act" href="\/park\/">온라인 가상 공원 바로 가기<\/a>/);
  assert.match(app, /params\.get\('survey'\) === '1'\) openSurvey\(\)/);
  assert.ok(index.includes('<a class="side-link" href="/after.html" target="_blank" rel="noopener">체험 종료 후 가상 공원 · 윤슬 연결</a>'));
});

test('20초 티저: 로컬 MP4가 있으면 상태 API가 알리고 Range로 내보내며, 없으면 404 · 그 밖 경로는 404 · POST는 405다', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'orbit04-teaser-'));
  onAfter(t, () => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'teaser.mp4');
  const bytes = randomBytes(1000);
  writeFileSync(file, bytes);
  const { url } = await startServer(t, { teaserFile: file });
  const st = await fetch(`${url}/api/teaser/status`).then((x) => x.json());
  assert.deepEqual(st, { ok: true, videoAvailable: true, mediaPath: '/shared-media/orbit04-teaser.mp4', durationSec: 20 });
  const full = await fetch(`${url}/shared-media/orbit04-teaser.mp4`);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-type'), 'video/mp4');
  assert.equal(full.headers.get('accept-ranges'), 'bytes');
  assert.ok(Buffer.from(await full.arrayBuffer()).equals(bytes));
  const part = await fetch(`${url}/shared-media/orbit04-teaser.mp4`, { headers: { range: 'bytes=10-109' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 10-109/1000');
  assert.ok(Buffer.from(await part.arrayBuffer()).equals(bytes.subarray(10, 110)));
  const tail = await fetch(`${url}/shared-media/orbit04-teaser.mp4`, { headers: { range: 'bytes=-100' } });
  assert.equal(tail.status, 206);
  assert.equal(tail.headers.get('content-range'), 'bytes 900-999/1000');
  assert.equal(Buffer.compare(Buffer.from(await tail.arrayBuffer()), bytes.subarray(-100)), 0, '마지막 100바이트 그대로');
  const bad = await fetch(`${url}/shared-media/orbit04-teaser.mp4`, { headers: { range: 'bytes=5000-' } });
  assert.equal(bad.status, 416);
  assert.equal(bad.headers.get('content-range'), 'bytes */1000');
  const head = await fetch(`${url}/shared-media/orbit04-teaser.mp4`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-length'), '1000');
  for (const p of ['/shared-media/other.mp4', '/shared-media/', '/shared-media/../server.mjs', '/shared-media/..%2Fserver.mjs',
    '/shared-media/%2e%2e/%2e%2e/exp-orbit04/server.mjs', '/shared-media/orbit04-teaser.mp4%00']) {
    const res = await rawGet(url, p);
    assert.equal(res.status, 404, p);
  }
  const post = await fetch(`${url}/shared-media/orbit04-teaser.mp4`, { method: 'POST' });
  assert.equal(post.status, 405);
  await post.text();

  // 파일이 없거나(null · 없는 경로) 폴더거나 0바이트면 4컷 미리 보기로 대신한다
  const empty = path.join(dir, 'empty.mp4');
  writeFileSync(empty, '');
  for (const teaserFile of [null, path.join(dir, 'missing.mp4'), dir, empty]) {
    const { url: u } = await startServer(t, { teaserFile });
    const s = await fetch(`${u}/api/teaser/status`).then((x) => x.json());
    assert.deepEqual(s, { ok: true, videoAvailable: false, mediaPath: null, durationSec: 20 }, String(teaserFile));
    assert.equal((await fetch(`${u}/shared-media/orbit04-teaser.mp4`)).status, 404);
  }
  const src = readFileSync(path.join(EXP, 'server.mjs'), 'utf8');
  assert.match(src, /export const DEFAULT_TEASER_FILE = process\.env\.ORBIT04_TEASER_FILE \|\| 'D:/);
  assert.match(src, /export const TEASER_PATH = '\/shared-media\/orbit04-teaser\.mp4';/);
});

test('대기 줄 AR: 3단계 탭, 윤슬 4구간 자막, 카메라 거부 폴백, 3D 끌어 돌리기, 4컷 티저 폴백, 사전 알림 주소 허용 목록', async () => {
  const ar = readFileSync(path.join(EXP, 'public', 'ar.html'), 'utf8');
  const stageSrc = readFileSync(path.join(EXP, 'public', 'space-stage.mjs'), 'utf8');
  // 탭 세 개와 패널
  assert.match(ar, /role="tablist" aria-label="대기 줄 안내 순서"/);
  for (const [id, label] of [['ar-tab-brief', '1. 관제 브리핑'], ['ar-tab-teaser', '2. 20초 티저'], ['ar-tab-next', '3. 다음 일정 · 공원']]) {
    assert.match(ar, new RegExp(`role="tab" id="${id}" aria-controls="ar-panel-${id.slice(7)}"[^>]*>${label.replace('.', '\\.')}</button>`), id);
    assert.match(ar, new RegExp(`id="ar-panel-${id.slice(7)}" role="tabpanel" aria-labelledby="${id}"`), id);
  }
  assert.match(ar, /id="ar-tab-brief"[^>]*aria-selected="true"/, '처음에는 관제 브리핑');
  // 기존 불변식
  for (const id of ['cam', 'mini', 'btn-cam', 'btn-3d', 'msg']) assert.match(ar, new RegExp(`id="${id}"`), id);
  // 윤슬 4구간 자막 + 전체 원문 + 자동 넘김
  for (const [time, text] of [
    ['00~07초', '안녕하세요, 지상 관제 윤슬이에요. 지금 궤도 04 주 전력이 떨어져서 25분 안에 복구하고 내려오셔야 해요.'],
    ['07~16초', '어려운 버튼은 없고요, 각자 화면에 다른 정보가 뜨니까 서로 말로 맞추는 게 제일 빨라요.'],
    ['16~24초', '혹시 어지러우면 말 안 하셔도 되니까 한 손만 바로 들어 주세요.'],
    ['24~30초', AR_LAST_LINE],
  ]) { assert.ok(ar.includes(`>${time}</button>`), time); assert.ok(ar.includes(`>${text}</p>`), text); }
  assert.ok(ar.includes(`<p class="sr-only" id="brief-full" hidden>${AR_BRIEFING}</p>`), '전체 원문을 읽기 프로그램이 읽는다');
  assert.match(ar, /aria-describedby="brief-full"/);
  assert.doesNotMatch(ar, /id="brief-now"[^>]*aria-hidden/, '지금 열린 구간을 화면 읽기 프로그램도 읽는다');
  assert.match(ar, /id="seg-auto" aria-pressed="true">자막 자동 넘김</);
  // 마지막 구간도 제 시간을 채운 뒤에 자동 넘김을 끄고, 다시 켜면 처음부터
  assert.match(ar, /if \(seg === segs\.length - 1\) \{ setSegAuto\(false\); return; \}/);
  assert.match(ar, /if \(on && seg >= segs\.length - 1\) showSeg\(0\);/);
  // 탭 줄이 패널보다 먼저 온다(키보드 순서), 카메라 단추는 카드 밖 위쪽에 있다
  assert.ok(ar.indexOf('class="ar-tabs"') < ar.indexOf('class="ar-panels"'));
  assert.ok(ar.indexOf('id="btn-cam"') < ar.indexOf('class="ar-brief"'));
  assert.ok(ar.includes('20초 티저 이어서 보기'));
  // 카메라 폴백 문구와 순서
  assert.ok(ar.includes('화면을 좌우로 끌면 우주 정거장 3D 미니어처를 돌려 볼 수 있습니다.'));
  assert.match(ar, /if \(!window\.isSecureContext \|\| !navigator\.mediaDevices\?\.getUserMedia\) \{\s*stopCam\(\);\s*showMiniature\(\);\s*msg\.textContent = '이 브라우저는 카메라를 열 수 없어 3D 미니어처로 보여 드립니다\.';\s*return;/);
  assert.match(ar, /\} catch \(err\) \{[^}]*stopCam\(\); showMiniature\(\);\s*msg\.textContent = err\?\.name === 'NotAllowedError' \|\| err\?\.name === 'SecurityError'\s*\? '카메라 권한이 꺼져 있어 3D 미니어처로 보여 드립니다\.'\s*: '카메라를 열지 못해 3D 미니어처로 보여 드립니다\.';/);
  assert.ok(ar.includes("msg.textContent = '카메라 영상은 이 휴대폰 안에서만 보이고 어디에도 보내지 않습니다.';"));
  // 3D 미니어처 끌어 돌리기: 캔버스를 바꿔 끼워도 다시 붙이고 각도를 이어 간다
  for (const ev of ['pointerdown', 'pointermove', 'pointerup']) assert.ok(ar.includes(`addEventListener('${ev}'`), ev);
  assert.match(ar, /stage\.setSpinOffset\?\.\(spin\);\s*bindDrag\(fresh\);/);
  assert.match(stageSrc, /setSpinOffset\(rad\)/);
  assert.match(stageSrc, /addYaw\(deg\)/);
  assert.match(stageSrc, /prefers-reduced-motion: reduce/);
  assert.match(stageSrc, /const auto = state\.reduceMotion \? 0 : t \* 0\.45;/, '동작 줄이기면 자동 회전 없이 끈 각도만');
  for (const m of ['dispose()', 'snapTurn(deg)', 'setVeil(on)', 'async enterVR()', 'async xrSupported()']) assert.ok(stageSrc.includes(m), m);
  // 20초 티저: 영상이 있으면 영상, 없거나 실패하면 4컷
  assert.ok(ar.includes('<video id="teaser-video" src="/shared-media/orbit04-teaser.mp4" playsinline controls preload="metadata"></video>'));
  assert.match(ar, /fetch\('\/api\/teaser\/status'/);
  assert.match(ar, /\.videoAvailable === true/);
  assert.match(ar, /node\.addEventListener\('error', useCuts/);
  for (const [from, to, img, text] of [
    [0, 3, 'zone-orbit', '옆 사람 화면은 안 보이는데, 25분 안에 우주 정거장에서 탈출해야 합니다.'],
    [3, 9, 'zone-power', '전력실에는 버튼만 있고, 어떤 버튼을 눌러야 하는지는 산소실 화면에만 뜹니다. 혼자서는 절대 못 깨고, 말로 맞춰야만 문이 열립니다.'],
    [9, 15, 'yunseul-control', '의자에 앉아서 하는 좌석형이라 멀미 부담은 낮추고, 창밖으로 푸른 지구와 궤도 일출이 펼쳐집니다.'],
    [15, 20, 'zone-comms', '서울 주말 팝업으로 준비 중인 궤도 04. 다음 일정 알림이나 온라인 가상 공원으로 이어 가 보세요.'],
  ]) {
    assert.ok(ar.includes(`data-from="${from}" data-to="${to}" data-img="/assets/${img}.webp"`), `${from}~${to}`);
    assert.ok(ar.includes(`<b>${from}~${to}초</b><span>${text}</span>`), text);
    assert.ok(existsSync(path.join(EXP, 'public', 'assets', `${img}.webp`)), img);
  }
  assert.match(ar, /id="cut-play">재생</);
  assert.equal(/cut-play[^\n]*aria-pressed/.test(ar), false, '재생 단추는 글자만 바꾼다');
  assert.match(ar, /id="cut-bar" role="slider" tabindex="0" aria-label="20초 미리 보기 시점" aria-valuemin="0" aria-valuemax="20" aria-valuenow="0"/);
  assert.match(ar, /\{ ArrowLeft: cutT - 2, ArrowRight: cutT \+ 2, Home: 0, End: TEASER_SEC \}/);
  assert.equal((ar.match(/<li data-from="\d+"[^>]*><button type="button" class="cap-btn"><b>/g) || []).length, 4);
  // 티저 영상이 카메라 배경 규칙(겹쳐 깔기)에 걸리지 않는다
  const css = readFileSync(path.join(EXP, 'public', 'styles.css'), 'utf8');
  assert.match(css, /\.ar-wrap > video,\.ar-wrap > canvas\{position:absolute/);
  assert.doesNotMatch(css, /\.ar-wrap video|\.ar-wrap canvas/);
  // 3단계 안내
  for (const s of ['<h2>입장 전후에 이어서 둘러보기</h2>',
    '이메일은 서버에 저장하지 않고 함께 올 인원만 익명으로 집계하는 사전 수요 확인(사전 검증판, 정식 알림 미개시)과, 서울 남산 아래 가상 공원 광장으로 이어집니다.',
    'id="ar-go-waitlist" href="/after.html#waitlist-guide">다음 팝업 사전 알림 보기</a>',
    'id="ar-go-park" href="/park/">온라인 가상 공원 미리 가기</a>',
    OFFLINE_GUIDE]) assert.ok(ar.includes(s), s);
  assert.match(ar, /import \{ waitlistTarget \} from '\/next-links\.mjs'/);
  assert.match(ar, /const target = waitlistTarget\(location\.search, location, \{ offlineHref: '#ar-offline' \}\);\s*\$\('ar-go-waitlist'\)\.href = target\.href;/);
  assert.match(ar, /if \(!target\.offline\) return;\s*e\.preventDefault\(\);\s*\$\('ar-offline'\)\.hidden = false;\s*\$\('ar-offline'\)\.focus\(\);/);
  assert.match(ar, /id="ar-offline" tabindex="-1" hidden/);
  assert.equal(/https?:\/\//.test(ar), false);
  for (const old of ['이름과 연락처를 받지 않고 함께 올 인원만', 'synk.im 공식 안내 페이지']) assert.equal(ar.includes(old), false, old);

  // ?booking= 허용 목록: 실제 함수를 돌려 본다
  const { safeBookingUrl, waitlistTarget } = await import('../experiences/exp-orbit04/public/next-links.mjs');
  const lan = { hostname: '192.168.0.20' };
  const local = { hostname: '127.0.0.1' };
  assert.deepEqual(waitlistTarget('?booking=https://evil.example', lan), { href: '/after.html#waitlist-guide', offline: true });
  assert.deepEqual(waitlistTarget('', lan, { offlineHref: '#ar-offline' }), { href: '#ar-offline', offline: true });
  assert.deepEqual(waitlistTarget('', local, { offlineHref: '#ar-offline' }), { href: 'http://127.0.0.1:4175/?view=waitlist', offline: false });
  assert.deepEqual(waitlistTarget('?booking=https://evil.example', local), { href: 'http://127.0.0.1:4175/?view=waitlist', offline: false });
  assert.deepEqual(waitlistTarget('', { hostname: 'localhost' }), { href: 'http://127.0.0.1:4175/?view=waitlist', offline: false });
  assert.deepEqual(waitlistTarget('?booking=https%3A%2F%2Fsynk.im%2Fexperience%2F%3Fview%3Dwaitlist', lan), { href: 'https://synk.im/experience/?view=waitlist', offline: false });
  for (const ok of ['http://127.0.0.1:4175', 'http://localhost:4175/?view=waitlist', 'https://synk.im/', 'https://synk.im#a']) assert.ok(safeBookingUrl(ok), ok);
  for (const bad of ['https://evil.example', 'https://synk.im.evil.example/', 'https://synk.im@evil.example/', 'http://synk.im/', 'https://synk.im:8443/',
    'http://127.0.0.1:41750/', 'http://127.0.0.1:4175@evil.example/', '//evil.example', '/after.html', 'javascript:alert(1)', 'data:text/html,x', '', null]) {
    assert.equal(safeBookingUrl(bad), null, String(bad));
  }
});

test('F5: exp-orbit04 서버 · 화면 어디에도 내부 조어 T2가 없다', () => {
  for (const rel of ['server.mjs', 'public/index.html', 'public/ar.html', 'public/after.html', 'public/app.mjs', 'public/styles.css',
    'public/next-links.mjs', 'public/space-stage.mjs']) {
    const text = readFileSync(path.join(EXP, rel), 'utf8');
    assert.equal(/T2/i.test(text), false, `${rel}: T2 문자열이 없어야 한다`);
  }
  const css = readFileSync(path.join(EXP, 'public', 'styles.css'), 'utf8');
  assert.ok(!/backdrop-filter|text-shadow|drop-shadow|@keyframes/.test(css));
  assert.ok(!/@import|url\(https?:/.test(css), '외부 글꼴 · 그림 없음');
});
