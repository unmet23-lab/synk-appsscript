// 기억의 소풍(EXPERIENCE 3호) 엔진, 서버, WebSocket, 익명 설문, 규제 문구 시험
// 실행: node --test tests/exp-rest-trip.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import vm from 'node:vm';
import { setTimeout as sleep } from 'node:timers/promises';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../experiences/exp-rest-trip/src/rest-engine.mjs';
import { createRestTripServer, createRestSurveyStore, BGM_PATH, PLACE_ASSET_MAP, SIWOO_PATH } from '../experiences/exp-rest-trip/server.mjs';
import { connectWsClient } from '../experiences/exp-rest-trip/src/ws-minimal.mjs';
import { generateSelfSignedPure } from '../experiences/exp-orbit04/verify-tls.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXP = path.join(ROOT, 'experiences', 'exp-rest-trip');
const q = (o) => E.calculateSeniorTripQuote(o);

// ═════ 1. 손익, 인력, 수락 경계
test('가견적: 설계서 5절 표(보수 원가)와 1원 단위 일치', () => {
  const cases = [
    [{ mode: 'single', headcount: 12 }, { supply: 850_000, totalCost: 777_000, profit: 73_000, marginPct: 8.6, prepRatioPct: 29.4, directCost: 327_000, variableCost: 42_000, runLaborCost: 200_000, groups: [4, 4, 4], sessionMinutes: 90 }],
    [{ mode: 'single', headcount: 16 }, { supply: 1_030_000, totalCost: 791_000, profit: 239_000, marginPct: 23.2, prepRatioPct: 24.3, directCost: 341_000, variableCost: 56_000, runLaborCost: 200_000, groups: [4, 4, 4, 4], sessionMinutes: 108 }],
    [{ mode: 'single', headcount: 20 }, { supply: 1_210_000, totalCost: 855_000, profit: 355_000, marginPct: 29.3, prepRatioPct: 20.7, directCost: 355_000, variableCost: 70_000, runLaborCost: 250_000, groups: [4, 4, 4, 4, 4], sessionMinutes: 126, runHours: 2.5 }],
    [{ mode: 'double_same_day', headcount: 24 }, { supply: 1_300_000, totalCost: 1_069_000, profit: 231_000, marginPct: 17.8, prepRatioPct: 23.1, directCost: 369_000, variableCost: 84_000, runLaborCost: 400_000, prepLaborCost: 300_000, runHours: 4 }],
  ];
  for (const [input, want] of cases) {
    const r = q(input);
    for (const [k, v] of Object.entries(want)) assert.deepEqual(r[k], v, `${JSON.stringify(input)} ${k}`);
    assert.equal(r.rentalCost, 205_000);
    assert.equal(r.travelReserve, 80_000);
    assert.equal(r.operatedDevices, 4);
    assert.equal(r.rentedDevices, 5);
    assert.equal(r.prepCapPassed, true);
    if (input.mode === 'single') assert.equal(r.prepLaborCost, 250_000);
  }
  // 17명: 5회전, 본 진행 2.5h, 원가 844,500원, 이익 +230,500원(21.4%)
  const r17 = q({ mode: 'single', headcount: 17 });
  assert.deepEqual([r17.supply, r17.totalCost, r17.profit, r17.marginPct, r17.rotations], [1_075_000, 844_500, 230_500, 21.4, 5]);
});

test('가견적: 포인트렌탈 실측(actual) 대여가 반영', () => {
  const want = [[{ mode: 'single', headcount: 12 }, 192_500, 85_500, 10.1], [{ mode: 'single', headcount: 16 }, 192_500, 251_500, 24.4],
    [{ mode: 'single', headcount: 20 }, 192_500, 367_500, 30.4], [{ mode: 'double_same_day' }, 192_500, 243_500, 18.7]];
  for (const [input, rental, profit, margin] of want) {
    const r = q({ ...input, pricingBasis: 'actual' });
    assert.deepEqual([r.rentalCost, r.profit, r.marginPct], [rental, profit, margin], JSON.stringify(input));
  }
});

test('조 편성: 12~20명 전 인원에서 모든 조가 4명 이하, 회전 수는 ceil(n/4), 보조 1:2 고정', () => {
  for (let n = 12; n <= 20; n++) {
    const r = q({ mode: 'single', headcount: n });
    assert.equal(r.groups.reduce((a, b) => a + b, 0), n);
    assert.ok(r.groups.every((g) => g >= 1 && g <= E.MAX_SEATS), `${n}명 ${r.groups}`);
    assert.equal(r.rotations, Math.ceil(n / 4));
    assert.equal(r.maxGroupSize <= 4, true);
    assert.equal(r.staff.assist, 2);
    assert.equal(r.staff.assistRatio, '1:2');
    assert.equal(r.runLaborCost, r.rotations <= 4 ? 200_000 : 250_000);
    assert.equal(r.sessionMinutes, 15 + 18 * r.rotations + 21);
  }
  assert.deepEqual(q({ mode: 'single', headcount: 13 }).groups, [4, 4, 4, 1]);
  assert.deepEqual(q({ mode: 'double_same_day' }).groups, [[4, 4, 4], [4, 4, 4]]);
});

test('40% 상한: 역할별 시급 분리(같은 10인시라도 주 진행 비중에 따라 갈림)', () => {
  const pass = E.evaluateSeniorPrepCap({ leadPrepHours: 3, assistPrepHoursTotal: 7, confirmedSupply: 850_000 });
  assert.equal(pass.prepLaborCost, 325_000);
  assert.equal(pass.prepRatioPct, 38.2);
  assert.equal(pass.prepCapPassed, true);
  const fail = E.evaluateSeniorPrepCap({ leadPrepHours: 4, assistPrepHoursTotal: 6, confirmedSupply: 850_000 });
  assert.equal(fail.prepLaborCost, 350_000);
  assert.equal(fail.prepRatioPct, 41.2);
  assert.equal(fail.prepCapPassed, false);
  // 상한 판정은 환불액을 분모에서 빼지 않는다. 딱 40%는 통과한다
  assert.equal(E.evaluateSeniorPrepCap({ leadPrepHours: 3, assistPrepHoursTotal: 7, confirmedSupply: 850_000, incidentRefundAmount: 850_000 }).prepRatioPct, 38.2);
  assert.equal(E.evaluateSeniorPrepCap({ leadPrepHours: 4, assistPrepHoursTotal: 0, confirmedSupply: 500_000 }).prepCapPassed, true);
  assert.throws(() => E.evaluateSeniorPrepCap({ leadPrepHours: 3 }), { code: 'bad_value' });
});

test('동적 최소 공급가: 확정 순매출이 그 견적의 최소 공급가보다 1원이라도 낮으면 거절한다', () => {
  for (const input of [{ mode: 'single', headcount: 12 }, { mode: 'single', headcount: 20 }, { mode: 'single', headcount: 12, costMultiplier: 1.25 },
    { mode: 'single', headcount: 12, leadPrepHours: 4, assistPrepHoursTotal: 6 }, { mode: 'double_same_day', costMultiplier: 1.2 }]) {
    const { supply } = q(input);
    assert.equal(q({ ...input, confirmedSupply: supply }).confirmedSupply, supply);
    assert.throws(() => q({ ...input, confirmedSupply: supply - 1 }), (e) => e.code === 'below_minimum_fee' && e.minimumSupply === supply, JSON.stringify(input));
  }
});

test('원가 표: 어떤 배수와 준비 시간에서도 항목 합계가 총원가와 1원까지 같다', () => {
  for (const costMultiplier of [1, 1.001, 1.1, 1.125, 1.2, 1.25, 1.333]) {
    for (const input of [{ mode: 'single', headcount: 13 }, { mode: 'single', headcount: 17, pricingBasis: 'actual' }, { mode: 'single', headcount: 12, assistPrepHoursTotal: 6.5 }, { mode: 'double_same_day' }]) {
      const r = q({ ...input, costMultiplier });
      const sum = r.rentalCost + r.variableCost + r.travelReserve + r.prepLaborCost + r.runLaborCost;
      assert.equal(sum, r.totalCost, `${JSON.stringify(input)} x${costMultiplier}`);
      assert.equal(r.confirmedSupply - sum, r.profit);
      assert.ok(Number.isInteger(r.totalCost));
    }
  }
});

test('40% 상한: 중단 환불액은 분모에서 빼지 않고 incidentLoss로 따로 적는다', () => {
  const base = q({ mode: 'single', headcount: 12 });
  const r = q({ mode: 'single', headcount: 12, incidentRefundAmount: 850_000 });
  assert.equal(r.confirmedSupply, 850_000);
  assert.equal(r.prepRatioPct, base.prepRatioPct);
  assert.equal(r.prepCapPassed, base.prepCapPassed);
  assert.equal(r.incidentLoss, 850_000);
  assert.equal(r.profitAfterIncident, 73_000 - 850_000);
  assert.throws(() => q({ mode: 'single', headcount: 12, incidentRefundAmount: 900_000 }), { code: 'out_of_range' });
});

test('동적 최소 진행비: 원가 +10/+20/+25%에서도 전 구간 흑자, 순매출 마진 8.0% 이상', () => {
  const spot = [
    [{ mode: 'single', headcount: 12, costMultiplier: 1.1 }, 930_000, 75_300, 8.1],
    [{ mode: 'single', headcount: 12, costMultiplier: 1.2 }, 1_020_000, 87_600, 8.6],
    [{ mode: 'single', headcount: 12, costMultiplier: 1.25 }, 1_060_000, 88_750, 8.4],
    [{ mode: 'double_same_day', costMultiplier: 1.1 }, 1_300_000, 124_100, 9.5],
    [{ mode: 'double_same_day', costMultiplier: 1.2 }, 1_400_000, 117_200, 8.4],
    [{ mode: 'double_same_day', costMultiplier: 1.25 }, 1_460_000, 123_750, 8.5],
  ];
  for (const [input, supply, profit, margin] of spot) {
    const r = q(input);
    assert.deepEqual([r.supply, r.profit, r.marginPct], [supply, profit, margin], JSON.stringify(input));
  }
  assert.equal(q({ mode: 'single', headcount: 12, costMultiplier: 1.25 }).totalCost, 971_250);
  const d25 = q({ mode: 'double_same_day', costMultiplier: 1.25 });
  assert.deepEqual([d25.totalCost, d25.prepLaborCost, d25.prepRatioPct, d25.prepCapPassed], [1_336_250, 375_000, 25.7, true]);
  for (const m of [1, 1.1, 1.2, 1.25]) {
    for (const input of [...Array.from({ length: 9 }, (_, i) => ({ mode: 'single', headcount: 12 + i })), { mode: 'double_same_day' }]) {
      const r = q({ ...input, costMultiplier: m });
      assert.ok(r.profit > 0, `${JSON.stringify(input)} x${m} 흑자`);
      assert.ok(r.profit / r.supply >= 0.08, `${JSON.stringify(input)} x${m} 마진 ${r.profit / r.supply}`);
      assert.ok(r.prepCapPassed);
      assert.equal(r.supply % 5_000, 0);
    }
  }
});

test('가견적 거절: 모르는 모드, 인원 범위 밖, 85만 원 미만 수락, 모르는 키, 이상한 객체', () => {
  const bad = [
    [{ mode: 'weekly', headcount: 12 }, 'bad_mode'],
    [{ mode: 'single', headcount: 11 }, 'out_of_range'],
    [{ mode: 'single', headcount: 21 }, 'out_of_range'],
    [{ mode: 'single', headcount: 12.5 }, 'bad_value'],
    [{ mode: 'single', headcount: '12' }, 'bad_value'],
    [{ mode: 'single' }, 'bad_value'],
    [{ mode: 'double_same_day', headcount: 20 }, 'out_of_range'],
    [{ mode: 'single', headcount: 12, confirmedSupply: 840_000 }, 'below_minimum_fee'],
    [{ mode: 'single', headcount: 12, confirmedSupply: 650_000 }, 'below_minimum_fee'],
    [{ mode: 'double_same_day', confirmedSupply: 1_290_000 }, 'below_minimum_fee'],
    [{ mode: 'single', headcount: 12, discount: 1 }, 'forbidden_field'],
    [{ mode: 'single', headcount: 12, toString: null }, 'forbidden_field'],
    [{ mode: 'single', headcount: { toString: null } }, 'bad_value'],
    [{ mode: 'single', headcount: 12, pricingBasis: 'cheap' }, 'bad_value'],
    [{ mode: 'single', headcount: 12, costMultiplier: Number.NaN }, 'bad_value'],
  ];
  for (const [input, code] of bad) assert.throws(() => q(input), (e) => e instanceof E.QuoteError && e.status === 400 && e.code === code, JSON.stringify(input));
  assert.throws(() => q(JSON.parse('{"mode":"single","headcount":12,"__proto__":{"x":1}}')), { code: 'forbidden_field' });
  assert.throws(() => q(null), { code: 'bad_body' });
});

// ═════ 2. 480초 하드 상한, 중간 안부 게이트, 즉시 중단
// 진행자 화면이 보내는 것과 같은 안부 확인: 지금 연결된 좌석의 번호와 접속 순번
const confirmNow = (room) => ({ type: 'confirm_mid_check', seats: room.seatRoster.map(({ seat, joinSeq }) => ({ seat, joinSeq })) });
function playingRoom(t0 = 1_000_000) {
  const room = new E.RestTripRoom({ id: 'RSTEST', nowMs: t0 });
  assert.equal(room.apply('host', { type: 'start_trip' }, t0).ok, true);
  const at = (ms) => { room.noteHostHeartbeat(t0 + ms); room.tick(t0 + ms, { hostConnected: true }); return room.phase; };
  return { room, at, t0 };
}

test('방 상태: 225초 휴식 막, 안부 확인 전에는 255초가 지나도 2부 금지, 480초 즉시 종료', () => {
  assert.equal(E.TOTAL_PLAYBACK_MS, E.SCENE1_MS + E.REST_BREAK_MS + E.SCENE2_MS);
  const { room, at, t0 } = playingRoom();
  assert.equal(room.maxSeats, 4);
  assert.deepEqual(room.seats, [1, 2, 3, 4]);
  assert.equal(at(224_999), 'scene1');
  assert.equal(at(225_000), 'mid_rest');
  assert.equal(at(255_000), 'mid_rest');
  assert.equal(at(400_000), 'mid_rest');
  assert.equal(at(479_999), 'mid_rest');
  assert.equal(at(480_000), 'completed');
  assert.equal(room.getView(t0 + 600_000).elapsedMs, 480_000);
  // 끝난 뒤 늦은 승인은 받지 않는다
  assert.equal(room.apply('host', confirmNow(room), t0 + 481_000).ok, false);
});

test('방 상태: 255초 전 승인은 255초에 2부, 255초 뒤 승인은 즉시 2부, 어느 쪽이든 480초 종료', () => {
  {
    const { room, at, t0 } = playingRoom();
    at(100_000);
    assert.equal(room.apply('host', confirmNow(room), t0 + 100_000).error, 'not_mid_rest');
    at(225_000);
    room.noteHostHeartbeat(t0 + 240_000);
    assert.equal(room.apply('host', confirmNow(room), t0 + 240_000).ok, true);
    assert.equal(room.phase, 'mid_rest');
    assert.equal(at(254_999), 'mid_rest');
    assert.equal(at(255_000), 'scene2');
    assert.equal(at(300_000), 'scene2');
    assert.equal(room.getView(t0 + 300_000).currentCourse, 'river_pavilion');
    assert.equal(at(479_999), 'scene2');
    assert.equal(at(480_000), 'completed');
  }
  {
    const { room, at, t0 } = playingRoom();
    at(300_000);
    room.noteHostHeartbeat(t0 + 300_000);
    room.apply('host', confirmNow(room), t0 + 300_000);
    assert.equal(room.phase, 'scene2');
    assert.equal(at(480_000), 'completed');
  }
  // 기기 쪽 판정 함수도 같은 시각표를 따른다
  assert.equal(E.phaseAt(224_999, true), 'scene1');
  assert.equal(E.phaseAt(254_999, true), 'mid_rest');
  assert.equal(E.phaseAt(300_000, false), 'mid_rest');
  assert.equal(E.phaseAt(255_000, true), 'scene2');
  assert.equal(E.phaseAt(480_000, true), 'completed');
  assert.equal(E.phaseAt(480_000, false), 'completed');
});

test('방 상태: 즉시 중단, 원인 확인 전 재개 차단, 진행자 5초 두절과 연결 0개 보호 막', () => {
  {
    const { room, at, t0 } = playingRoom();
    at(10_000);
    assert.equal(room.apply('host', { type: 'emergency_stop' }, t0 + 10_000).ok, true);
    const v = room.getView(t0 + 10_001);
    assert.deepEqual([v.phase, v.veilActive, v.audioOn], ['halted', true, false]);
    assert.equal(room.apply('host', { type: 'start_trip' }, t0 + 11_000).ok, false);
    assert.equal(room.apply('host', { type: 'resume_room' }, t0 + 11_000).error, 'cause_not_checked');
    // 사람이 멈춘 방은 원인 확인만으로 열리지 않는다. 안전 리허설 통과까지 둘 다 있어야 한다
    assert.equal(room.apply('host', { type: 'resume_room', causeChecked: true }, t0 + 12_000).error, 'rehearsal_not_passed');
    assert.equal(room.apply('host', { type: 'resume_room', rehearsalPassed: true }, t0 + 12_000).error, 'cause_not_checked');
    assert.equal(room.phase, 'halted');
    assert.equal(room.getView(t0 + 12_000, { role: 'host' }).needsRehearsal, true);
    assert.equal(room.apply('host', { type: 'resume_room', causeChecked: true, rehearsalPassed: true, lockSeq: room.safety.lock.lockSeq, haltSeq: room.haltSeq }, t0 + 12_500).ok, true);
    assert.equal(room.phase, 'waiting');
    assert.equal(room.safety.lock, null);
    assert.equal(room.apply('host', { type: 'start_trip' }, t0 + 13_000).ok, true);
  }
  {
    const { room, t0 } = playingRoom();
    room.noteHostHeartbeat(t0 + 1_000);
    room.tick(t0 + 5_999, { hostConnected: true });
    assert.equal(room.phase, 'scene1');
    room.tick(t0 + 6_000, { hostConnected: true });
    assert.equal(room.phase, 'halted');
    assert.equal(room.hostDisconnectedVeil, true);
    assert.equal(room.getView(t0 + 6_001).haltReason, 'host_lost');
    // 연결 두절만으로 멈춘 방은 안전 잠금이 없으므로 원인 확인으로 대기에 돌아간다
    assert.equal(room.apply('host', { type: 'resume_room' }, t0 + 7_000).error, 'cause_not_checked');
    assert.equal(room.apply('host', { type: 'resume_room', causeChecked: true }, t0 + 7_000).ok, true);
  }
  {
    const { room, t0 } = playingRoom();
    room.tick(t0 + 500, { hostConnected: false });
    assert.equal(room.phase, 'halted');
    assert.equal(room.hostDisconnectedVeil, true);
  }
});

test('방 상태: 외부 강제 시점 회전 동작이 없고, 진행자만 조작한다', () => {
  const { room, t0 } = playingRoom();
  for (const type of ['set_yaw', 'rotate_view', 'set_view', 'force_view', 'recenter']) {
    assert.equal(room.apply('host', { type, yaw: 90 }, t0 + 1_000).error, 'unknown_action', type);
  }
  assert.equal(room.apply('seat', { type: 'emergency_stop' }, t0 + 1_000).error, 'host_only');
  assert.equal(room.phase, 'scene1');
  assert.throws(() => new E.RestTripRoom({ id: 'X', courses: ['hanok_spring', 'hanok_spring'] }));
  assert.throws(() => new E.RestTripRoom({ id: 'X', courses: ['hanok_spring', 'moon'] }));
});

test('머리 이탈 시야 덮기: 25cm까지 0, 40cm 0.5, 55cm부터 1', () => {
  assert.deepEqual(E.COMFORT_RADIUS_CM, { start: 25, full: 55 });
  assert.equal(E.computeHeadVeilOpacity(0), 0);
  assert.equal(E.computeHeadVeilOpacity(25), 0);
  assert.equal(E.computeHeadVeilOpacity(40), 0.5);
  assert.equal(E.computeHeadVeilOpacity(55), 1);
  assert.equal(E.computeHeadVeilOpacity(90), 1);
  // 숫자가 아니거나 음수인 값은 머리 위치를 모른다는 뜻이므로 안전하게 덮는다
  for (const bad of [Number.NaN, Infinity, -Infinity, -1, null, undefined, '10', {}, true]) assert.equal(E.computeHeadVeilOpacity(bad), 1, String(bad));
});

test('방 상태: 조회하는 순간의 시각으로 판정한다(225,010ms 휴식 막, 480,010ms 종료)', () => {
  const { room, t0 } = playingRoom();
  room.noteHostHeartbeat(t0 + 224_000);
  const rest = room.getView(t0 + 225_010);
  assert.deepEqual([rest.phase, rest.veilActive, rest.audioOn], ['mid_rest', true, false]);
  room.noteHostHeartbeat(t0 + 479_000);
  const end = room.getView(t0 + 480_010);
  assert.deepEqual([end.phase, end.veilActive, end.audioOn, end.remainingMs], ['completed', true, false, 0]);
});

test('방 상태: 휴식 중 새 좌석이 합류하면 앞선 안부 승인을 거두고, 2부에 실제로 들어가야 2부 이야기로 바꾼다', () => {
  const { room, at, t0 } = playingRoom();
  assert.equal(room.connectSeat(1, t0 + 1_000), false);
  at(230_000);
  assert.equal(room.apply('host', confirmNow(room), t0 + 230_000).ok, true);
  assert.equal(room.connectSeat(2, t0 + 231_000), true);
  assert.equal(room.getView(t0 + 231_000).midCheckConfirmed, false);
  assert.equal(at(260_000), 'mid_rest');
  assert.equal(E.talkCourseId(room.getView(t0 + 260_000)), 'hanok_spring');
  room.apply('host', confirmNow(room), t0 + 260_000);
  assert.equal(room.phase, 'scene2');
  // 2부에 들어간 뒤 새로 붙은 좌석은 승인을 거두지 않고, 그 좌석만 확인 전까지 휴식 막으로 기다린다
  assert.equal(room.connectSeat(3, t0 + 261_000), true);
  assert.equal(room.phase, 'scene2');
  assert.equal(room.getView(t0 + 261_000, { role: 'seat', seat: 1 }).phase, 'scene2');
  assert.equal(room.getView(t0 + 261_000, { role: 'seat', seat: 3 }).phase, 'mid_rest');
  assert.equal(room.apply('host', confirmNow(room), t0 + 262_000).ok, true);
  assert.equal(room.getView(t0 + 262_000, { role: 'seat', seat: 3 }).phase, 'scene2');
  // 확인할 좌석이 없는 2부에서는 다시 받지 않는다
  assert.equal(room.apply('host', confirmNow(room), t0 + 263_000).error, 'not_mid_rest');
  at(480_000);
  assert.equal(E.talkCourseId(room.getView(t0 + 480_000)), 'river_pavilion');
  // 2부에 못 들어가고 끝난 소풍은 1부 이야기를 그대로 둔다
  const other = playingRoom();
  other.at(480_000);
  assert.equal(E.talkCourseId(other.room.getView(other.t0 + 480_000)), 'hanok_spring');
});

test('안전 잠금: 새 방에도 걸리고, 두 가지 확인이 모두 있어야 풀리며, 저장소를 못 읽으면 잠긴 것으로 본다', () => {
  const safety = new E.SafetyGate();
  const a = new E.RestTripRoom({ id: 'A', nowMs: 0, safety });
  a.apply('host', { type: 'start_trip' }, 0);
  a.apply('host', { type: 'emergency_stop' }, 1_000);
  const b = new E.RestTripRoom({ id: 'B', nowMs: 2_000, safety });
  assert.equal(b.apply('host', { type: 'start_trip' }, 2_000).error, 'safety_rehearsal_required');
  assert.equal(b.apply('host', { type: 'clear_safety_alert' }, 2_000).error, 'cause_not_checked');
  assert.equal(b.apply('host', { type: 'clear_safety_alert', causeChecked: true }, 2_000).error, 'rehearsal_not_passed');
  // 참으로 보이는 다른 값은 확인으로 치지 않는다
  assert.equal(b.apply('host', { type: 'clear_safety_alert', causeChecked: 1, rehearsalPassed: 'true' }, 2_000).ok, false);
  assert.equal(b.apply('host', { type: 'clear_safety_alert', causeChecked: true, rehearsalPassed: true }, 2_000).error, 'bad_lock_seq');
  assert.equal(b.apply('host', { type: 'clear_safety_alert', causeChecked: true, rehearsalPassed: true, lockSeq: 1 }, 2_000).ok, true);
  assert.equal(b.apply('host', { type: 'start_trip' }, 2_000).ok, true);
  const broken = new E.SafetyGate({ load() { throw new Error('읽기 실패'); }, raise() {}, clear() {} });
  assert.equal(new E.RestTripRoom({ id: 'C', nowMs: 0, safety: broken }).apply('host', { type: 'start_trip' }, 0).error, 'safety_rehearsal_required');
});

// 기기 안전망: 실제 좌석과 TV가 쓰는 함수를 그대로 부른다
function localSafetyAt(phase = 'scene1', extra = {}) {
  const c = { now: 10_000, silent: 0 };
  const s = E.createLocalSafety({ silentMs: () => c.silent, now: () => c.now });
  const view = { phase, startedAtMs: 1_000_000, serverNowMs: 1_000_000, midCheckConfirmed: false, audioOn: true, hostDisconnectedVeil: false, ...extra };
  return { c, s, view };
}

test('기기 안전망: 480초 경과와 5초 두절 때 서버 없이도 보호막을 덮고 소리를 끈다', () => {
  {
    const { c, s, view } = localSafetyAt();
    assert.deepEqual(s.output(), { phase: 'lost', veilActive: true, audioOn: false }); // 첫 신호 전
    s.onView(view);
    assert.deepEqual(s.output(), { phase: 'scene1', veilActive: false, audioOn: true });
    c.now += 480_000;
    assert.deepEqual(s.output(), { phase: 'completed', veilActive: true, audioOn: false });
    assert.equal(s.remainingMs(), 0);
  }
  {
    const { c, s, view } = localSafetyAt();
    s.onView(view);
    c.silent = 4_999;
    assert.deepEqual(s.output(), { phase: 'scene1', veilActive: false, audioOn: true });
    c.silent = 5_000;
    assert.deepEqual(s.output(), { phase: 'lost', veilActive: true, audioOn: false });
  }
  {
    // 225초 휴식 막도 스스로 덮고, 진행자 확인 전에는 2부를 스스로 열지 않는다
    const { c, s, view } = localSafetyAt();
    s.onView(view);
    c.now += 225_000;
    assert.deepEqual(s.output(), { phase: 'mid_rest', veilActive: true, audioOn: false });
    c.now += 60_000;
    assert.equal(s.output().phase, 'mid_rest');
    s.onView({ ...view, phase: 'scene2', midCheckConfirmed: true, serverNowMs: 1_285_000 });
    assert.deepEqual(s.output(), { phase: 'scene2', veilActive: false, audioOn: true });
    // 2부가 열린 채 서버가 늦게 알려도 480초에는 닫힌다
    c.now += 195_000;
    assert.deepEqual(s.output(), { phase: 'completed', veilActive: true, audioOn: false });
  }
  {
    // 즉시 중단 신호는 다음 상태를 기다리지 않고 막고, 늦게 합류한 기기도 남은 시간을 그대로 잇는다
    const { c, s, view } = localSafetyAt();
    s.onView({ ...view, serverNowMs: 1_100_000 });
    assert.equal(s.remainingMs(), 380_000);
    s.forceStop();
    assert.deepEqual(s.output(), { phase: 'halted', veilActive: true, audioOn: false });
    s.forceStop('lost');
    assert.deepEqual(s.output(), { phase: 'lost', veilActive: true, audioOn: false });
    c.now += 1;
    s.onView({ ...view, phase: 'waiting', startedAtMs: null });
    assert.deepEqual(s.output(), { phase: 'waiting', veilActive: true, audioOn: false });
  }
});

test('착석 기준점: 서서 씌워 드려도 앉은 자리와 바라보는 방향이 원점이 된다', () => {
  const turned = (deg) => ({ x: 0, y: Math.sin(deg * Math.PI / 360), z: 0, w: Math.cos(deg * Math.PI / 360) });
  const base = E.seatedBaseFrom({ x: 1.2, y: 1.1, z: -0.4 }, turned(90));
  assert.ok(Math.abs(base.heading - Math.PI / 2) < 1e-9);
  assert.equal(E.offsetFromBaseCm(base, { x: 1.2, y: 1.1, z: -0.4 }), 0);
  assert.ok(Math.abs(E.offsetFromBaseCm(base, { x: 1.2, y: 1.1, z: 0 }) - 40) < 1e-9);
  // 똑바로 아래를 보는 순간에는 앞선 방향을 쓴다
  assert.equal(E.seatedBaseFrom({ x: 0, y: 1, z: 0 }, { x: -Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }, 0.7).heading, 0.7);
});

// ═════ 서버 도우미
async function startServer(opts = {}) {
  const app = createRestTripServer({ dataFile: null, tickMs: 25, ...opts });
  const info = await app.listen(0, '127.0.0.1');
  return { app, ...info };
}
async function api(base, method, p, body) {
  const r = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch {}
  return { status: r.status, body: json };
}

test('WebSocket: 진행자 + 좌석 4대 + TV 1대에 즉시 중단이 200ms 안에 모두 방송된다', async () => {
  const { app, url, wsUrl } = await startServer();
  const clients = [];
  try {
    const room = (await api(url, 'POST', '/api/rooms', {})).body;
    assert.equal(room.maxSeats, 4);
    const host = await connectWsClient(`${wsUrl}?room=${room.id}&role=host&key=${room.hostKey}`);
    clients.push(host);
    for (const n of [1, 2, 3, 4]) clients.push(await connectWsClient(`${wsUrl}?room=${room.id}&role=seat&seat=${n}`));
    clients.push(await connectWsClient(`${wsUrl}?room=${room.id}&role=tv`));
    // 5번째 좌석은 없다
    await assert.rejects(connectWsClient(`${wsUrl}?room=${room.id}&role=seat&seat=5`));
    await assert.rejects(connectWsClient(`${wsUrl}?room=${room.id}&role=host&key=wrong`));
    host.json({ type: 'action', id: 1, action: { type: 'start_trip' } });
    await Promise.all(clients.map((c) => c.waitFor((m) => m.type === 'state' && m.view.phase === 'scene1')));
    // 좌석이 보낸 조작은 거절된다
    clients[1].json({ type: 'action', id: 2, action: { type: 'emergency_stop' } });
    assert.equal((await clients[1].waitFor((m) => m.type === 'result' && m.id === 2)).msg.error, 'host_only');
    const sentAt = performance.now();
    host.json({ type: 'action', id: 3, action: { type: 'emergency_stop' } });
    const hits = await Promise.all(clients.map((c) => c.waitFor((m) => m.type === 'emergency_stop', { timeoutMs: 1000 })));
    for (const h of hits) assert.ok(h.atMs - sentAt <= 200, `방송 지연 ${(h.atMs - sentAt).toFixed(1)}ms`);
    const states = await Promise.all(clients.slice(1).map((c) => c.waitFor((m) => m.type === 'state' && m.view.phase === 'halted')));
    for (const s of states) assert.deepEqual([s.msg.view.veilActive, s.msg.view.audioOn], [true, false]);
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('WebSocket: 재생 중 진행자 제어판 연결이 모두 끊기면 모든 좌석에 보호 막(hostDisconnectedVeil)', async () => {
  const { app, url, wsUrl } = await startServer();
  const clients = [];
  try {
    const room = (await api(url, 'POST', '/api/rooms', { courses: ['autumn_walk', 'hanok_spring'] })).body;
    const host = await connectWsClient(`${wsUrl}?room=${room.id}&role=host&key=${room.hostKey}`);
    const seat = await connectWsClient(`${wsUrl}?room=${room.id}&role=seat&seat=2`);
    clients.push(host, seat);
    host.json({ type: 'ping', role: 'host', t: Date.now() });
    await host.waitFor((m) => m.type === 'pong');
    host.json({ type: 'action', id: 1, action: { type: 'start_trip' } });
    const started = await seat.waitFor((m) => m.type === 'state' && m.view.phase === 'scene1');
    assert.equal(started.msg.view.currentCourse, 'autumn_walk');
    host.terminate();
    const lost = await seat.waitFor((m) => m.type === 'host_lost', { timeoutMs: 1500 });
    assert.equal(lost.msg.hostDisconnectedVeil, true);
    const st = await seat.waitFor((m) => m.type === 'state' && m.view.hostDisconnectedVeil === true);
    assert.deepEqual([st.msg.view.phase, st.msg.view.audioOn], ['halted', false]);
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('서버 시계: 진행자 심장박동이 5초 끊기면 연결이 남아 있어도 보호 막', async () => {
  let fake = 5_000_000;
  const { app, url, wsUrl } = await startServer({ now: () => fake });
  const clients = [];
  try {
    const room = (await api(url, 'POST', '/api/rooms', {})).body;
    const host = await connectWsClient(`${wsUrl}?room=${room.id}&role=host&key=${room.hostKey}`);
    const seat = await connectWsClient(`${wsUrl}?room=${room.id}&role=seat&seat=1`);
    clients.push(host, seat);
    host.json({ type: 'action', id: 1, action: { type: 'start_trip' } });
    await seat.waitFor((m) => m.type === 'state' && m.view.phase === 'scene1');
    fake += 4_000;
    await sleep(120);
    assert.equal(app.rooms.get(room.id).room.phase, 'scene1');
    fake += 1_000;
    const st = await seat.waitFor((m) => m.type === 'state' && m.view.phase === 'halted', { timeoutMs: 1500 });
    assert.equal(st.msg.view.hostDisconnectedVeil, true);
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('클라이언트: 기기 자체 480초 하드 종료, 5초 두절 보호막, 원격 시점 회전 없음', () => {
  const app = readFileSync(path.join(EXP, 'public', 'app.mjs'), 'utf8');
  assert.match(app, /import \* as E from '\/engine\/rest-engine\.mjs'/);
  assert.match(app, /E\.TOTAL_PLAYBACK_MS/);
  assert.match(app, /E\.createLocalSafety\(/);
  assert.match(app, /setInterval\(render, 200\)/);
  assert.match(app, /stopAudio\(\)/);
  assert.match(app, /E\.computeHeadVeilOpacity\(cm\)/);
  assert.match(app, /requestSession\('immersive-vr'/);
  assert.match(app, /E\.HOST_HEARTBEAT_INTERVAL_MS/);
  assert.match(app, /e\.isComposing/);
  assert.match(app, /debugComfort/);
  for (const src of [app, readFileSync(path.join(EXP, 'server.mjs'), 'utf8'), readFileSync(path.join(EXP, 'src', 'rest-engine.mjs'), 'utf8')]) {
    assert.doesNotMatch(src, /set_yaw|rotate_view|set_view|force_view|setYaw|\byaw\b/i);
  }
  assert.equal(E.HEARTBEAT_TIMEOUT_MS, 5_000);
  assert.equal(E.HOST_HEARTBEAT_INTERVAL_MS, 2_000);
});

test('TLS: 로컬 자체 서명 인증서로 HTTPS와 WSS가 열린다', async () => {
  const tls = generateSelfSignedPure();
  const { app, url, wsUrl } = await startServer({ tls });
  const clients = [];
  try {
    assert.match(url, /^https:/);
    assert.match(wsUrl, /^wss:/);
    const get = (p, method = 'GET', body) => new Promise((resolve, reject) => {
      const req = https.request(url + p, { method, ca: tls.cert, headers: body ? { 'Content-Type': 'application/json' } : {} }, (res) => {
        const chunks = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('error', reject); req.end(body ? JSON.stringify(body) : undefined);
    });
    const page = await get('/');
    assert.equal(page.status, 200);
    assert.match(page.text, /기억의 소풍/);
    const room = JSON.parse((await get('/api/rooms', 'POST', {})).text);
    const host = await connectWsClient(`${wsUrl}?room=${room.id}&role=host&key=${room.hostKey}`, { ca: tls.cert });
    const seat = await connectWsClient(`${wsUrl}?room=${room.id}&role=seat&seat=3`, { ca: tls.cert });
    clients.push(host, seat);
    host.json({ type: 'action', id: 1, action: { type: 'start_trip' } });
    await seat.waitFor((m) => m.type === 'state' && m.view.phase === 'scene1');
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('CLI: --tls-key와 --tls-cert 중 하나만 주면 종료 코드 2', async () => {
  const code = await new Promise((resolve) => {
    execFile(process.execPath, [path.join(EXP, 'server.mjs'), '--port', '0', '--tls-key', 'only.pem'], { timeout: 15_000 }, (err) => resolve(err ? err.code : 0));
  });
  assert.equal(code, 2);
});

test('정본 자산: 고정 경로만 내보내고 경로 탈출은 404, 배경음은 Range 206', async () => {
  const { app, url } = await startServer();
  try {
    for (const p of ['/shared-park/looks/A/scene.webp', '/shared-park/looks/A/depth.bin', '/shared-park/brief/show-village.webp', '/shared-park/brief/show-river.webp', '/shared-park/brief/bye.webp', ...Object.keys(PLACE_ASSET_MAP), SIWOO_PATH, '/shared-fonts/SUIT.woff2', '/engine/rest-engine.mjs', '/', '/app.mjs', '/styles.css']) {
      const r = await fetch(url + p, { method: 'HEAD' });
      assert.equal(r.status, 200, p);
    }
    for (const c of Object.values(E.COURSES)) assert.equal((await fetch(url + c.background, { method: 'HEAD' })).status, 200, c.background);
    for (const p of Object.keys(PLACE_ASSET_MAP)) assert.equal((await fetch(url + p, { method: 'HEAD' })).headers.get('content-type'), 'image/jpeg', p);
    assert.deepEqual(Object.values(E.COURSES).map((c) => c.background), Object.keys(PLACE_ASSET_MAP));
    const bgm = await fetch(url + BGM_PATH, { headers: { Range: 'bytes=0-1023' } });
    assert.equal(bgm.status, 206);
    assert.equal(bgm.headers.get('content-type'), 'audio/wav');
    assert.match(bgm.headers.get('content-range'), /^bytes 0-1023\/\d+$/);
    assert.equal((await bgm.arrayBuffer()).byteLength, 1024);
    for (const p of ['/shared-places/other.jpg', '/shared-places/..%2fplaces-v2.mjs', '/shared-park/brief/map.webp', '/shared-park/../server.mjs', '/shared-park/brief/..%2f..%2fserver.mjs', '/shared-fonts/..%2f..%2f..%2fexp-rest-trip%2fserver.mjs', '/shared-fonts/SUIT-OFL.txt',
      '/shared-artist/other.webp', '/shared-bgm/other.wav', '/%2e%2e/server.mjs', '/..%2fserver.mjs', '/..%5cserver.mjs', '/src/rest-engine.mjs']) {
      const r = await fetch(url + p);
      assert.equal(r.status, 404, p);
    }
  } finally { await app.close(); }
});

// ═════ 3. 개인정보 0건, 설문 즉시 멈춤, 규제 문구
const okCard = { answeredBefore60d: 'no', comfortAfter: '조금 편안해졌다', discomfort: '전혀 없었다' };
// 화면이 붙이는 것과 같은 꼴의 제출 번호(영문 소문자만, 숫자열 없음)
const sid = () => 'sub_' + Array.from({ length: 20 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
const withId = (c) => ({ ...c, submissionId: sid() });
const session = (participants) => ({ participants, submissionId: sid() });

test('설문: 개인정보와 건강정보 키가 하나라도 있으면 400, 저장 0건', () => {
  const store = createRestSurveyStore({ dataFile: null });
  try {
    for (const k of ['name', 'email', 'phone', 'birth', 'age', 'disease', 'medical', 'device', 'seat', 'note', 'comment', 'Phone', 'patientName']) {
      const r = store.submit({ ...okCard, [k]: 'x' });
      assert.equal(r.status, 400, k);
      assert.equal(r.body.error, 'forbidden_field', k);
      assert.deepEqual(r.body.fields, [k]);
    }
    for (const raw of ['{"answeredBefore60d":"no","comfortAfter":"불편했다","discomfort":"전혀 없었다","__proto__":{"x":1}}',
      '{"answeredBefore60d":"no","comfortAfter":"불편했다","discomfort":"전혀 없었다","constructor":1}',
      '{"answeredBefore60d":"no","comfortAfter":"불편했다","discomfort":"전혀 없었다","toString":null}']) {
      const r = store.submit(JSON.parse(raw));
      assert.equal(r.status, 400);
      assert.equal(r.body.error, 'forbidden_field');
    }
    assert.equal(store.submit({ ...okCard, comfortAfter: '좋았다' }).status, 400);
    assert.equal(store.submit({ answeredBefore60d: 'no', comfortAfter: '불편했다' }).status, 400);
    assert.equal(store.submit([okCard]).status, 400);
    assert.equal(store.listResponses().length, 0);
    const s = store.summary();
    assert.equal(s.immediateStopTriggered, false);
    assert.equal(s.safetyLock, null);
    assert.equal(s.total, 0);
  } finally { store.close(); }
});

test('설문: 단일 회차 최소치 미달(12명 중 4명)이면 닫고, 누적(24명 중 8명 = 33.3%)이면 연다', () => {
  const store = createRestSurveyStore({ dataFile: null });
  try {
    assert.equal(store.addSession(session(12)).status, 201);
    for (let i = 0; i < 4; i++) assert.equal(store.submit(withId(okCard)).status, 201);
    // 중복 응답은 유효 응답에서 뺀다
    assert.equal(store.submit(withId({ ...okCard, answeredBefore60d: 'yes' })).status, 201);
    let s = store.summary();
    assert.deepEqual([s.valid, s.total, s.cumulativeParticipants, s.meetsMinimum], [4, 5, 12, false]);
    assert.equal(s.counts, undefined);
    assert.match(s.reason, /합산/);
    store.addSession(session(12));
    for (let i = 0; i < 4; i++) store.submit(withId({ ...okCard, comfortAfter: '매우 편안해졌다' }));
    s = store.summary();
    assert.deepEqual([s.valid, s.cumulativeParticipants, s.sharePct, s.meetsMinimum], [8, 24, 33.3, true]);
    assert.equal(s.counts.comfortAfter['조금 편안해졌다'], 4);
    assert.equal(s.counts.comfortAfter['매우 편안해졌다'], 4);
    assert.equal(s.immediateStopTriggered, false);
    assert.equal(store.addSession({ ...session(12), name: 'x' }).status, 400);
    assert.equal(store.addSession(session(0)).status, 400);
  } finally { store.close(); }
});

test('설문: 응답 1건뿐이어도 불편 응답이면 즉시 멈춤 경보(중복 응답이어도)', () => {
  for (const card of [{ ...okCard, comfortAfter: '불편했다' }, { ...okCard, discomfort: '조금 있었다' }, { ...okCard, discomfort: '불편해서 멈췄다' }, { ...okCard, answeredBefore60d: 'yes', discomfort: '조금 있었다' }]) {
    const store = createRestSurveyStore({ dataFile: null });
    try {
      const r = store.submit(withId(card));
      assert.equal(r.status, 201);
      assert.equal(r.body.immediateStopTriggered, true);
      const s = store.summary();
      assert.equal(s.safetyLock.source, 'survey');
      assert.equal(s.meetsMinimum, false);
      assert.equal(s.immediateStopTriggered, true);
      assert.equal(s.discomfortAlertCount, 1);
      assert.ok(s.immediateStopReasons.length >= 1);
    } finally { store.close(); }
  }
});

test('서버: 불편 응답이 들어오면 열린 방의 진행자에게 경보를 보내고 다음 시작을 막는다', async () => {
  const { app, url, wsUrl } = await startServer();
  const clients = [];
  try {
    const room = (await api(url, 'POST', '/api/rooms', {})).body;
    const host = await connectWsClient(`${wsUrl}?room=${room.id}&role=host&key=${room.hostKey}`);
    clients.push(host);
    const bad = await api(url, 'POST', '/api/survey/responses', { ...okCard, phone: '010' });
    assert.equal(bad.status, 400);
    assert.equal((await api(url, 'GET', '/api/survey/summary')).body.total, 0);
    const r = await api(url, 'POST', '/api/survey/responses', withId({ ...okCard, comfortAfter: '불편했다' }));
    assert.equal(r.status, 201);
    assert.equal(r.body.immediateStopTriggered, true);
    const alert = await host.waitFor((m) => m.type === 'survey_stop_alert');
    assert.ok(alert.msg.reasons.length);
    const st = await host.waitFor((m) => m.type === 'state' && m.view.surveyStopAlert);
    assert.ok(st.msg.view.surveyStopAlert);
    host.json({ type: 'action', id: 7, action: { type: 'start_trip' } });
    assert.equal((await host.waitFor((m) => m.type === 'result' && m.id === 7)).msg.error, 'safety_rehearsal_required');
    // 분모를 주소로 바꿔 넣을 수 없다
    const query = await api(url, 'GET', '/api/survey/summary?participants=12');
    assert.deepEqual([query.status, query.body.error], [400, 'unknown_query']);
    const sum = (await api(url, 'GET', '/api/survey/summary')).body;
    assert.equal(sum.immediateStopTriggered, true);
    assert.equal(sum.discomfortAlertCount, 1);
    // 가견적 API도 잘못된 입력을 400으로 돌려보낸다
    assert.equal((await api(url, 'POST', '/api/quote', { mode: 'single', headcount: 12, confirmedSupply: 800_000 })).status, 400);
    assert.equal((await api(url, 'POST', '/api/quote', { mode: 'single', headcount: 12 })).body.supply, 850_000);
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('서버: 재생 중 불편 응답이 들어오면 좌석, TV, 진행자가 모두 즉시 멈추고 새 방도 잠긴다', async () => {
  const { app, url, wsUrl } = await startServer();
  const clients = [];
  try {
    const room = (await api(url, 'POST', '/api/rooms', {})).body;
    const host = await connectWsClient(`${wsUrl}?room=${room.id}&role=host&key=${room.hostKey}`);
    const seat = await connectWsClient(`${wsUrl}?room=${room.id}&role=seat&seat=1`);
    const tv = await connectWsClient(`${wsUrl}?room=${room.id}&role=tv`);
    clients.push(host, seat, tv);
    host.json({ type: 'action', id: 1, action: { type: 'start_trip' } });
    await Promise.all(clients.map((c) => c.waitFor((m) => m.type === 'state' && m.view.phase === 'scene1')));
    const sentAt = performance.now();
    await api(url, 'POST', '/api/survey/responses', withId({ ...okCard, discomfort: '불편해서 멈췄다' }));
    for (const c of clients) {
      const hit = await c.waitFor((m) => m.type === 'emergency_stop', { timeoutMs: 1000 });
      assert.ok(hit.atMs - sentAt <= 200, `방송 지연 ${(hit.atMs - sentAt).toFixed(1)}ms`);
      await c.waitFor((m) => m.type === 'survey_stop_alert', { timeoutMs: 1000 });
      const st = await c.waitFor((m) => m.type === 'state' && m.view.phase === 'halted', { timeoutMs: 1000 });
      assert.deepEqual([st.msg.view.veilActive, st.msg.view.audioOn], [true, false]);
    }
    const next = (await api(url, 'POST', '/api/rooms', {})).body;
    const act = (action) => api(url, 'POST', `/api/rooms/${next.id}/action`, { actor: 'host', key: next.hostKey, action });
    assert.equal((await act({ type: 'start_trip' })).body.error, 'safety_rehearsal_required');
    assert.deepEqual((await api(url, 'POST', '/api/safety/clear', { causeChecked: true })).body, { ok: false, error: 'rehearsal_not_passed' });
    assert.equal((await api(url, 'POST', '/api/safety/clear', { causeChecked: true, rehearsalPassed: true, memo: 'x' })).status, 400);
    assert.equal((await api(url, 'POST', '/api/safety/clear', { causeChecked: true, rehearsalPassed: true, lockSeq: 1 })).status, 200);
    assert.equal((await act({ type: 'start_trip' })).status, 200);
    // 잠금이 풀려도 멈춘 방 자체는 두 확인을 거쳐야 대기로 돌아간다
    const first = await api(url, 'POST', `/api/rooms/${room.id}/action`, { actor: 'host', key: room.hostKey, action: { type: 'resume_room', causeChecked: true } });
    assert.equal(first.body.error, 'rehearsal_not_passed');
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('안전 잠금과 옛 자료 파일: 서버를 껐다 켜도 잠금이 남고, 앞선 판 파일에도 재전송 칸을 붙인다', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rest-trip-'));
  const dataFile = path.join(dir, 'survey.sqlite');
  try {
    const old = new DatabaseSync(dataFile);
    old.exec(`CREATE TABLE responses (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, answered_before_60d TEXT NOT NULL, comfort_after TEXT NOT NULL, discomfort TEXT NOT NULL);
      CREATE TABLE sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, participants INTEGER NOT NULL);
      INSERT INTO sessions (day, participants) VALUES ('${E.dayKey(Date.now())}', 12);`);
    old.close();
    let s = await startServer({ dataFile });
    try {
      assert.equal((await api(s.url, 'GET', '/api/survey/summary')).body.cumulativeParticipants, 12);
      await api(s.url, 'POST', '/api/survey/responses', { ...okCard, comfortAfter: '불편했다', submissionId: 'sub_cardmarkeraaaaaaaa' });
    } finally { await s.app.close(); }
    s = await startServer({ dataFile });
    try {
      const room = (await api(s.url, 'POST', '/api/rooms', {})).body;
      const start = () => api(s.url, 'POST', `/api/rooms/${room.id}/action`, { actor: 'host', key: room.hostKey, action: { type: 'start_trip' } });
      assert.equal((await start()).body.error, 'safety_rehearsal_required');
      assert.equal((await api(s.url, 'POST', '/api/safety/clear', { causeChecked: true, rehearsalPassed: true, lockSeq: 1 })).status, 200);
    } finally { await s.app.close(); }
    s = await startServer({ dataFile });
    try { assert.equal(s.app.safety.lock, null); } finally { await s.app.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('설문: 같은 카드를 다시 보내면 한 번만 세고, 같은 번호의 다른 내용은 409로 알린다', () => {
  const store = createRestSurveyStore({ dataFile: null });
  try {
    const card = { ...okCard, submissionId: 'sub_cardmarkeraaaaaaaa' };
    assert.equal(store.submit(card).status, 201);
    const again = store.submit(card);
    assert.deepEqual([again.status, again.body.deduplicated], [200, true]);
    const clash = store.submit({ ...card, comfortAfter: '불편했다' });
    assert.deepEqual([clash.status, clash.body.error], [409, 'submission_conflict']);
    assert.equal(store.listResponses().length, 1);
    for (const submissionId of ['short', '', 1, null, '가나다라마바사아']) assert.equal(store.submit({ ...okCard, submissionId }).status, 400, String(submissionId));
    assert.equal(store.addSession({ participants: 12, submissionId: 'sub_tripmarkeraaaaaaaa' }).status, 201);
    assert.deepEqual(store.addSession({ participants: 12, submissionId: 'sub_tripmarkeraaaaaaaa' }).body, { ok: true, deduplicated: true, cumulativeParticipants: 12 });
    assert.equal(store.addSession({ participants: 16, submissionId: 'sub_tripmarkeraaaaaaaa' }).status, 409);
    assert.equal(store.cumulativeParticipants(), 12);
  } finally { store.close(); }
});

test('설문: 최근 60일만 세고, 날짜는 한국 시간으로 넘어간다', () => {
  assert.equal(E.dayKey(Date.parse('2026-12-14T14:59:59Z')), '2026-12-14');
  assert.equal(E.dayKey(Date.parse('2026-12-14T15:00:00Z')), '2026-12-15');
  const store = createRestSurveyStore({ dataFile: null });
  try {
    const today = Date.parse('2026-12-15T03:00:00Z'), DAY = 86_400_000;
    for (const ago of [60, 59, 0]) { store.addSession(session(12), today - ago * DAY); store.submit(withId(okCard), today - ago * DAY); }
    const s = store.summary({ nowMs: today });
    assert.deepEqual([s.total, s.cumulativeParticipants], [2, 24]);
  } finally { store.close(); }
});

test('서버: 좌석 중복은 409, 점검용 debug 우회 연결은 400, 휴식 중 합류는 안부 승인을 거둔다', async () => {
  let fake = 5_000_000;
  const { app, url, wsUrl } = await startServer({ now: () => fake });
  const clients = [];
  const open = async (query) => { const c = await connectWsClient(`${wsUrl}?room=${room.id}&${query}`); clients.push(c); return c; };
  const room = (await api(url, 'POST', '/api/rooms', {})).body;
  try {
    const host = await open(`role=host&key=${room.hostKey}`);
    const seat = await open('role=seat&seat=1');
    assert.equal((await seat.waitFor((m) => m.type === 'state')).msg.view.seat, 1);
    await assert.rejects(open('role=seat&seat=1'), /409/);
    await assert.rejects(open('role=seat&seat=1&debug=1'), /400/);
    await assert.rejects(open('role=seat&seat=2&debug=1'), /400/);
    const hostView = async () => (await api(url, 'GET', `/api/rooms/${room.id}/view?role=host&key=${room.hostKey}`)).body.view;
    assert.deepEqual((await hostView()).presence.seats, { 1: 1, 2: 0, 3: 0, 4: 0 });
    for (const [query, error] of [['role=boss', 'invalid_role'], ['role=seat', 'invalid_seat'], ['role=seat&seat=5', 'invalid_seat'], ['role=seat&seat=1.0', 'invalid_seat']]) {
      const r = await api(url, 'GET', `/api/rooms/${room.id}/view?${query}`);
      assert.deepEqual([r.status, r.body.error], [400, error], query);
    }
    assert.equal((await api(url, 'GET', `/api/rooms/${room.id}/view?role=seat&seat=3`)).body.view.seat, 3);

    // 5초 넘게 조용한 연결은 끊긴 헤드셋으로 보고 제자리로 다시 들어오게 한다
    fake += 5_000;
    await open('role=seat&seat=1');

    const act = (action) => api(url, 'POST', `/api/rooms/${room.id}/action`, { actor: 'host', key: room.hostKey, action });
    assert.equal((await act({ type: 'start_trip' })).status, 200);
    const live = app.rooms.get(room.id).room;
    live.startedAtMs -= 230_000; // 휴식 구간으로 옮긴다
    assert.equal((await act(confirmNow(live))).status, 200);
    assert.equal((await hostView()).midCheckConfirmed, true);
    await open('role=seat&seat=2');
    const note = await host.waitFor((m) => m.type === 'mid_check_invalidated');
    assert.equal(note.msg.seat, 2);
    assert.equal((await hostView()).midCheckConfirmed, false);
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('서버 시계: 5초를 넘긴 늦은 심장박동이나 조작은 보호 중단을 덮지 못한다', async () => {
  let fake = 5_000_000;
  const { app, url, wsUrl } = await startServer({ now: () => fake, tickMs: 60_000 });
  const clients = [];
  try {
    const room = (await api(url, 'POST', '/api/rooms', {})).body;
    const host = await connectWsClient(`${wsUrl}?room=${room.id}&role=host&key=${room.hostKey}`);
    const seat = await connectWsClient(`${wsUrl}?room=${room.id}&role=seat&seat=1`);
    clients.push(host, seat);
    host.json({ type: 'action', id: 1, action: { type: 'start_trip' } });
    await seat.waitFor((m) => m.type === 'state' && m.view.phase === 'scene1');
    fake += 5_001;
    host.json({ type: 'ping', role: 'host', t: 1 });
    await seat.waitFor((m) => m.type === 'host_lost', { timeoutMs: 1500 });
    assert.equal(app.rooms.get(room.id).room.phase, 'halted');
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('서버 시계: 운영체제 시계를 되돌려도 방 시각은 뒤로 가지 않는다', async () => {
  const { app, url } = await startServer();
  const realNow = Date.now;
  try {
    const room = (await api(url, 'POST', '/api/rooms', {})).body;
    const read = async () => (await api(url, 'GET', `/api/rooms/${room.id}/view?role=tv`)).body.view.serverNowMs;
    const before = await read();
    Date.now = () => realNow() - 3_600_000;
    const after = await read();
    assert.ok(after >= before && after - before < 5_000, `${before} → ${after}`);
  } finally { Date.now = realNow; await app.close(); }
});

test('IPv6: [::1] 주소로 연 서버에도 WebSocket이 붙는다', async (t) => {
  const app = createRestTripServer({ dataFile: null });
  let info;
  try { info = await app.listen(0, '::1'); } catch (e) { await app.close().catch(() => {}); if (['EADDRNOTAVAIL', 'EAFNOSUPPORT'].includes(e.code)) return t.skip('이 컴퓨터에 IPv6가 없다'); throw e; }
  let tv;
  try {
    const room = (await api(info.url, 'POST', '/api/rooms', {})).body;
    tv = await connectWsClient(`${info.wsUrl}?room=${room.id}&role=tv`);
    assert.equal((await tv.waitFor((m) => m.type === 'state')).msg.view.phase, 'waiting');
  } finally { tv?.terminate(); await app.close(); }
});

// 폴더 안 모든 파일(런타임 자료 폴더 제외)
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === '.data') continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

test('규제 문구: 면책 고지문 포함, 고지문 밖 의학 금지어 0건, 내부 등급 낱말 0건', () => {
  const DISCLAIMER = '이 프로그램은 어르신의 여가와 정서적 쉼을 돕는 문화 체험이며, 치매 예방이나 인지 재활, 우울증 치료 등 의학적 진단이나 치료를 목적으로 하지 않습니다.';
  const TERMS = ['치매 예방', '치매 치료', '인지 기능 개선', '인지 재활', '경도인지장애', '우울증 치료', '뇌 건강 회복', '신경 자극 치료', '임상 효능'];
  assert.equal(E.REQUIRED_MEDICAL_DISCLAIMER, DISCLAIMER);
  assert.deepEqual([...E.FORBIDDEN_MEDICAL_TERMS], TERMS);
  const files = walk(EXP);
  assert.ok(files.length >= 7);
  const texts = Object.fromEntries(files.map((f) => [path.relative(EXP, f), readFileSync(f, 'utf8')]));
  assert.ok(texts[path.join('src', 'rest-engine.mjs')].includes(DISCLAIMER));
  assert.ok(texts[path.join('public', 'index.html')].includes(DISCLAIMER));
  assert.ok(texts[path.join('public', 'index.html')].includes('출시 전 보안 잠금 (유료 계약 미개시 사전 검증판)'));
  const gradeWord = new RegExp('t' + '2', 'i');
  for (const [rel, src] of Object.entries(texts)) {
    const rest = src.split(DISCLAIMER).join('');
    for (const t of TERMS) assert.equal(rest.includes(t), false, `${rel}: ${t}`);
    assert.equal(gradeWord.test(src), false, rel);
  }
});

test('규제 문구: 실행 중에 만들어지는 풍경, 안내, 질문지, 상태 문구에도 의학 금지어 0건', () => {
  const texts = [];
  const collect = (v) => { if (typeof v === 'string') texts.push(v); else if (v && typeof v === 'object') for (const x of Object.values(v)) collect(x); };
  collect([E.COURSES, E.COPY, E.SURVEY_LABELS, E.SURVEY_OPTIONS, E.summarizeSurvey([], 0), E.summarizeSurvey([], 12)]);
  const { room, at, t0 } = playingRoom();
  for (const ms of [0, 225_000, 300_000, 480_000]) { at(ms); for (const role of ['host', 'seat', 'tv']) collect(room.getView(t0 + ms, { role })); }
  const stopped = playingRoom();
  stopped.room.apply('host', { type: 'emergency_stop' }, stopped.t0 + 1_000);
  for (const role of ['host', 'seat', 'tv']) collect(stopped.room.getView(stopped.t0 + 1_000, { role }));
  assert.ok(texts.length > 60);
  for (const text of texts) {
    const rest = text.split(E.REQUIRED_MEDICAL_DISCLAIMER).join('');
    for (const term of E.FORBIDDEN_MEDICAL_TERMS) assert.equal(rest.includes(term), false, `${term}: ${text}`);
  }
});

test('디자인 바닥선: 금지 CSS 0건, 허용 색만, TV 큰 글씨 규격, 화면 문구에 가운뎃점과 줄표 없음', () => {
  const css = readFileSync(path.join(EXP, 'public', 'styles.css'), 'utf8');
  assert.doesNotMatch(css, /backdrop-filter|text-shadow|drop-shadow|@keyframes/);
  const hex = new Set((css.match(/#[0-9a-fA-F]{3,8}\b/g) || []).map((x) => x.toLowerCase()));
  for (const c of hex) assert.ok(['#0a0a0a', '#ffffff', '#dbeafe', '#e2e8f0', '#fed027', '#dc2626'].includes(c), c);
  for (const m of css.matchAll(/rgba\((\d+),(\d+),(\d+),/g)) assert.ok(['10,10,10', '255,255,255'].includes(`${m[1]},${m[2]},${m[3]}`), m[0]);
  assert.match(css, /\.tv-caption\{font-size:clamp\(36px, 3\.4vw, 52px\);line-height:1\.45/);
  assert.match(css, /\.tv-question\{font-size:clamp\(36px, 3\.0vw, 46px\)/);
  for (const m of css.matchAll(/\.tv-question\s*\{[^}]*font-size:([^;}]*)/g)) assert.match(m[1], /^clamp\((3[6-9]|[4-9]\d)px/);
  for (const m of css.matchAll(/\.tv-caption[^{]*\{[^}]*clamp\((\d+)px/g)) assert.ok(Number(m[1]) >= 36);
  assert.match(css, /\.companion-line\{[^}]*font-size:(2\d|3\d)px/);
  const app = readFileSync(path.join(EXP, 'public', 'app.mjs'), 'utf8');
  for (const hx of app.match(/#[0-9a-fA-F]{6}\b/g) || []) assert.ok(['#0a0a0a', '#ffffff', '#fed027'].includes(hx.toLowerCase()), hx);
  for (const f of walk(EXP)) {
    // 확정 문구인 대기 안내 한 줄만 가운뎃점을 글자 그대로 쓴다
    const src = readFileSync(f, 'utf8').split('기억의 소풍 · 편안히 앉아 기다려 주세요').join('');
    assert.equal(/[·—]/.test(src), false, path.relative(EXP, f));
  }
});

test('확정 문구: 설계서와 지시문 글자 그대로', () => {
  assert.equal(E.COPY.appTitle, '기억의 소풍, 시니어 기관 좌석 VR 쉼 여행');
  assert.equal(E.COPY.subtitle, '고정 좌석 무조작 8분 상한과 대형 TV 함께 보기 동시 운영');
  assert.equal(E.COPY.badge, '사전 검증판 (출시 전 보안 잠금, 유료 계약 미개시)');
  assert.equal(E.COPY.waitingLabel, '기억의 소풍 · 편안히 앉아 기다려 주세요');
  assert.equal(E.COPY.restTitle, '잠깐 눈을 쉬어 가는 시간입니다 (30초)');
  assert.equal(E.COPY.endTitle, '오늘의 여덟 분 소풍이 편안하게 끝났습니다');
  assert.equal(E.COPY.stopTitle, '진행자가 체험을 즉시 멈췄습니다');
  assert.equal(E.COPY.lostTitle, '연결을 확인하는 동안 화면을 잠시 쉬어 갑니다');
  assert.equal(E.COPY.shredNotice, '무기명 큰 글씨 질문 카드는 합산 입력 직후 당일 현장에서 즉시 파쇄하며 외부로 반출하지 않습니다.');
  assert.deepEqual(E.COURSE_IDS, ['hanok_spring', 'river_pavilion', 'autumn_walk']);
  // 실제 사진 세 장(북촌 한옥, 경복궁 경회루, 창경궁 봄꽃길)과 장소, 계절이 맞는 확정 문구
  assert.deepEqual(E.COURSES.hanok_spring, {
    id: 'hanok_spring', title: '볕 드는 북촌 한옥 골목', background: '/shared-places/hanok.jpg',
    line: '서두르지 말고 의자 등받이에 편하게 기대 보세요. 맑은 하늘 아래 한옥 기와와 돌담에 아침 햇살이 따뜻하게 내려앉았네요. 혹시 눈이 피로하시면 언제든 눈을 감거나 한 손만 살짝 들어 주세요.',
    question: '예전에 살던 동네 골목이나 햇살이 따뜻했던 아침 가운데 떠오르는 풍경이 있으신가요?',
    credit: '북촌 한옥마을 사진: Basile Morin (CC BY-SA 4.0)',
  });
  assert.deepEqual(E.COURSES.river_pavilion, {
    id: 'river_pavilion', title: '물결 잔잔한 경복궁 경회루 연못', background: '/shared-places/pavilion.jpg',
    line: '연못 물결 위로 가을빛 나무와 누각이 거울처럼 고요하게 비치네요. 예전에 고궁이나 큰 연못가로 나들이 가셨을 때 도시락 반찬으로 무엇을 제일 좋아하셨어요?',
    question: '고궁이나 연못가로 나들이 가셨을 때 도시락 반찬으로 무엇을 제일 좋아하셨어요?',
    credit: '경복궁 경회루 사진: Frank Schulenburg (CC BY-SA 4.0)',
  });
  assert.deepEqual(E.COURSES.autumn_walk, {
    id: 'autumn_walk', title: '봄꽃 핀 창경궁 돌담 산책길', background: '/shared-places/walk.jpg',
    line: '단청 처마 아래 노란 개나리와 분홍 진달래가 돌담을 따라 환하게 피었네요. 봄날 꽃길을 걸으실 때 들었던 반가운 새소리나 계절 향기를 천천히 떠올려 보세요.',
    question: '봄날 궁궐이나 동네 꽃길을 걸으실 때 반가웠던 소리나 꽃향기가 있으신가요?',
    credit: '창경궁 봄꽃길 사진: Matt Kieffer (CC BY-SA 2.0)',
  });
  assert.deepEqual(PLACE_ASSET_MAP, {
    '/shared-places/hanok.jpg': path.join(ROOT, 'experiences', 'path-travel', 'assets', 'places', 'bukchon-hanok.jpg'),
    '/shared-places/pavilion.jpg': path.join(ROOT, 'experiences', 'path-travel', 'assets', 'places', 'gyeongbokgung.jpg'),
    '/shared-places/walk.jpg': path.join(ROOT, 'experiences', 'path-travel', 'assets', 'places', 'changgyeonggung.jpg'),
  });
  // 어느 풍경을 1부에 두어도 도중에 헤드셋을 벗으라는 말이 나오지 않는다
  for (const c of Object.values(E.COURSES)) assert.doesNotMatch(c.line + c.question, /벗고|벗어|벗으/, c.id);
  // AI 가상 배우 고지와 사진 저작자, 라이선스 표시가 모든 화면 하단에 있다
  const CREDIT = '소풍 길동무 시우는 SYNK 엔터테인먼트가 AI로 만든 가상 배우입니다. 풍경 사진 출처: Basile Morin (CC BY-SA 4.0), Frank Schulenburg (CC BY-SA 4.0), Matt Kieffer (CC BY-SA 2.0), Wikimedia Commons.';
  assert.equal(E.CREDIT_LINE, CREDIT);
  const html = readFileSync(path.join(EXP, 'public', 'index.html'), 'utf8');
  assert.match(html, /<footer class="legal" id="legal">[\s\S]*<p class="legal-credit" id="legal-credit">소풍 길동무 시우는 SYNK 엔터테인먼트가 AI로 만든 가상 배우입니다\. 풍경 사진 출처: Basile Morin \(CC BY-SA 4\.0\), Frank Schulenburg \(CC BY-SA 4\.0\), Matt Kieffer \(CC BY-SA 2\.0\), Wikimedia Commons\.<\/p>[\s\S]*<\/footer>/);
  const css = readFileSync(path.join(EXP, 'public', 'styles.css'), 'utf8');
  assert.doesNotMatch(css, /\.legal-credit\{[^}]*display:none/);
  assert.deepEqual([...E.SURVEY_OPTIONS.comfortAfter], ['매우 편안해졌다', '조금 편안해졌다', '평소와 비슷하다', '별로 그렇지 않다', '불편했다']);
  assert.deepEqual([...E.SURVEY_OPTIONS.discomfort], ['전혀 없었다', '조금 있었다', '불편해서 멈췄다']);
  assert.equal(E.SURVEY_LABELS.answeredBefore60d.options.no, '없다 (최근 60일 안에 처음 답함)');
  assert.equal(E.SURVEY_LABELS.discomfort.question, '3. 화면을 보시는 동안 어지럽거나 눈이나 마음이 불편한 순간이 있으셨나요?');
});

// ═════ 4. r2 최종 검수 지적 회귀 시험(GA1~GA12, A1, A2, F1~F7)
const FLAGS = Object.freeze({ causeChecked: true, rehearsalPassed: true });
async function until(fn, { timeoutMs = 2000, stepMs = 10 } = {}) {
  const end = performance.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (performance.now() > end) throw new Error('until timeout');
    await sleep(stepMs);
  }
}

test('r2 GA1: 첫 상태가 늦게 닿아도 후속 상태로 시작 시각을 앞당겨, 서버 480초 직후 기기도 스스로 닫는다', () => {
  const { c, s, view } = localSafetyAt();
  // 서버가 시작 0초에 보낸 첫 상태가 기기에 3초 늦게 닿았다
  c.now = 13_000;
  s.onView(view);
  assert.equal(s.elapsedMs(), 0);
  // 같은 회차의 후속 상태는 실제 경과(서버 13초)를 알려 주므로 시작 시각을 10_000으로 앞당긴다
  c.now = 23_000;
  s.onView({ ...view, serverNowMs: view.startedAtMs + 13_000 });
  assert.equal(s.elapsedMs(), 13_000);
  // 더 늦게 닿은 상태는 시작 시각을 뒤로 미루지 못한다(더 긴 경과, 보수적 상한을 지킨다)
  c.now = 30_000;
  s.onView({ ...view, serverNowMs: view.startedAtMs + 15_000 });
  assert.equal(s.elapsedMs(), 20_000);
  c.now = 10_000 + 479_999;
  assert.notEqual(s.output().phase, 'completed');
  c.now = 10_000 + 480_000;
  assert.deepEqual(s.output(), { phase: 'completed', veilActive: true, audioOn: false });
  // 새 회차는 처음부터 다시 잰다
  s.onView({ ...view, startedAtMs: 2_000_000, serverNowMs: 2_000_000 });
  assert.equal(s.elapsedMs(), 0);
  s.onView({ ...view, phase: 'waiting', startedAtMs: null });
  assert.equal(s.elapsedMs(), null);
});

test('r2 A1 GA2 GA3: 즉시 중단 뒤 불편 설문이 출처에 합쳐져 진행자 경보가 켜지고, 새 사고마다 lockSeq가 올라 옛 번호의 해제는 409', async () => {
  const { app, url, wsUrl } = await startServer();
  const clients = [];
  try {
    const room = (await api(url, 'POST', '/api/rooms', {})).body;
    const host = await connectWsClient(`${wsUrl}?room=${room.id}&role=host&key=${room.hostKey}`);
    clients.push(host);
    const act = (action) => api(url, 'POST', `/api/rooms/${room.id}/action`, { actor: 'host', key: room.hostKey, action });
    const hostView = async () => (await api(url, 'GET', `/api/rooms/${room.id}/view?role=host&key=${room.hostKey}`)).body.view;
    assert.equal((await act({ type: 'start_trip' })).status, 200);
    assert.equal((await act({ type: 'emergency_stop' })).status, 200);
    let v = await hostView();
    assert.deepEqual([v.safetyLock.lockSeq, v.safetyLock.source, v.safetyLock.sources], [1, 'host_stop', ['host_stop']]);
    assert.equal(v.surveyStopAlert, null);
    // 현장 즉시 중단 직후 들어온 불편 설문도 진행자 경보와 사유에서 빠지지 않는다
    const since = host.inbox.length;
    assert.equal((await api(url, 'POST', '/api/survey/responses', withId({ ...okCard, discomfort: '조금 있었다' }))).status, 201);
    const st = await host.waitFor((m) => m.type === 'state' && m.view.surveyStopAlert, { since });
    assert.deepEqual(st.msg.view.surveyStopAlert.sources, ['host_stop', 'survey']);
    assert.deepEqual(st.msg.view.surveyStopAlert.reasons, ['emergency_stop', 'discomfort:조금 있었다']);
    assert.equal(st.msg.view.surveyStopAlert.lockSeq, 2);
    // 두 번째 불편 설문도 새 사고로 센다
    await api(url, 'POST', '/api/survey/responses', withId({ ...okCard, comfortAfter: '불편했다' }));
    v = await hostView();
    assert.equal(v.safetyLock.lockSeq, 3);
    assert.deepEqual(v.safetyLock.reasons, ['emergency_stop', 'discomfort:조금 있었다', 'comfortAfter:불편했다']);
    // 옛 화면에서 보낸 해제는 새 사고 잠금을 풀지 못한다
    const stale = await api(url, 'POST', '/api/safety/clear', { ...FLAGS, lockSeq: 1 });
    assert.deepEqual([stale.status, stale.body], [409, { ok: false, error: 'stale_lock_seq', currentLockSeq: 3 }]);
    assert.deepEqual([(await act({ type: 'clear_safety_alert', ...FLAGS, lockSeq: 2 })).status, (await act({ type: 'clear_safety_alert', ...FLAGS, lockSeq: 2 })).body.error], [409, 'stale_lock_seq']);
    for (const bad of ['3', 3.5, null, true, undefined, 0, -1]) assert.equal((await act({ type: 'clear_safety_alert', ...FLAGS, lockSeq: bad })).body.error, 'bad_lock_seq', String(bad));
    assert.equal((await api(url, 'POST', '/api/safety/clear', { ...FLAGS, lockSeq: '3' })).body.error, 'bad_lock_seq');
    assert.equal((await hostView()).safetyLock.lockSeq, 3);
    // 지금 번호면 풀린다
    assert.equal((await act({ type: 'clear_safety_alert', ...FLAGS, lockSeq: 3 })).status, 200);
    v = await hostView();
    assert.deepEqual([v.safetyLock, v.surveyStopAlert], [null, null]);
    // 첫 해제 요청이 그 뒤 새 사고 뒤에 재전송돼도 새 잠금은 그대로 남는다
    assert.equal((await act({ type: 'resume_room', ...FLAGS })).status, 200);
    assert.equal((await act({ type: 'start_trip' })).status, 200);
    assert.equal((await act({ type: 'emergency_stop' })).status, 200);
    assert.equal((await api(url, 'POST', '/api/safety/clear', { ...FLAGS, lockSeq: 3 })).status, 409);
    assert.deepEqual([(await hostView()).safetyLock.lockSeq, (await hostView()).safetyLock.sources], [4, ['host_stop']]);
    // 엔진 메모리 잠금도 같은 규칙을 쓴다
    const gate = new E.SafetyGate();
    assert.equal(gate.raise({ source: 'host_stop', reasons: ['emergency_stop'], atMs: 1 }).lockSeq, 1);
    assert.deepEqual(gate.raise({ source: 'survey', reasons: ['discomfort:조금 있었다'], atMs: 2 }), { lockSeq: 2, source: 'host_stop', sources: ['host_stop', 'survey'], reasons: ['emergency_stop', 'discomfort:조금 있었다'], atMs: 1 });
    assert.equal(gate.clear({ ...FLAGS, lockSeq: 1 }).error, 'stale_lock_seq');
    assert.equal(gate.clear({ ...FLAGS, lockSeq: 2 }).ok, true);
    assert.equal(gate.clear({ ...FLAGS, lockSeq: 2 }).error, 'not_locked');
    assert.equal(gate.raise({ source: 'survey', reasons: [], atMs: 3 }).lockSeq, 3);
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('r2 GA4: 방 A의 즉시 중단과 잠금 해제가 방 B의 진행자에게도 바로 방송된다', async () => {
  const { app, url, wsUrl } = await startServer();
  const clients = [];
  try {
    const a = (await api(url, 'POST', '/api/rooms', {})).body;
    const b = (await api(url, 'POST', '/api/rooms', {})).body;
    const hostA = await connectWsClient(`${wsUrl}?room=${a.id}&role=host&key=${a.hostKey}`);
    const hostB = await connectWsClient(`${wsUrl}?room=${b.id}&role=host&key=${b.hostKey}`);
    clients.push(hostA, hostB);
    await hostB.waitFor((m) => m.type === 'state');
    let since = hostB.inbox.length;
    hostA.json({ type: 'action', id: 1, action: { type: 'emergency_stop' } });
    const locked = await hostB.waitFor((m) => m.type === 'state' && m.view.safetyLock?.lockSeq === 1, { since, timeoutMs: 1000 });
    assert.deepEqual([locked.msg.view.phase, locked.msg.view.needsRehearsal], ['waiting', true]);
    since = hostB.inbox.length;
    hostA.json({ type: 'action', id: 2, action: { type: 'clear_safety_alert', ...FLAGS, lockSeq: 1 } });
    assert.equal((await hostA.waitFor((m) => m.type === 'result' && m.id === 2)).msg.ok, true);
    const cleared = await hostB.waitFor((m) => m.type === 'state' && m.view.safetyLock === null, { since, timeoutMs: 1000 });
    assert.equal(cleared.msg.view.needsRehearsal, false);
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('r2 GA8: 잠금 표가 없던 옛 파일은 남은 불편 카드로 잠금을 되살리고, 해제 뒤에는 경보를 내리며, 대기 복귀가 해제 시각을 덮지 않는다', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rest-trip-ga8-'));
  const dataFile = path.join(dir, 'survey.sqlite');
  const today = E.dayKey(Date.now());
  try {
    const old = new DatabaseSync(dataFile);
    old.exec(`CREATE TABLE responses (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, answered_before_60d TEXT NOT NULL, comfort_after TEXT NOT NULL, discomfort TEXT NOT NULL);
      CREATE TABLE sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, participants INTEGER NOT NULL);
      INSERT INTO responses (day, answered_before_60d, comfort_after, discomfort) VALUES ('${today}', 'no', '조금 편안해졌다', '조금 있었다'), ('${today}', 'no', '매우 편안해졌다', '전혀 없었다');`);
    old.close();
    let fake = Date.now();
    let clearedAt;
    const s = await startServer({ dataFile, now: () => fake });
    const clients = [];
    try {
      const summary = async () => (await api(s.url, 'GET', '/api/survey/summary')).body;
      let sum = await summary();
      assert.deepEqual([sum.immediateStopTriggered, sum.safetyLock?.source, sum.safetyLock?.sources, sum.safetyLock?.lockSeq, sum.safetyLock?.reasons], [true, 'survey', ['survey'], 1, ['discomfort:조금 있었다']]);
      const room = (await api(s.url, 'POST', '/api/rooms', {})).body;
      const host = await connectWsClient(`${s.wsUrl}?room=${room.id}&role=host&key=${room.hostKey}`);
      clients.push(host);
      const act = (action) => api(s.url, 'POST', `/api/rooms/${room.id}/action`, { actor: 'host', key: room.hostKey, action });
      assert.equal((await act({ type: 'start_trip' })).body.error, 'safety_rehearsal_required');
      assert.equal((await api(s.url, 'POST', '/api/safety/clear', { ...FLAGS, lockSeq: 1 })).status, 200);
      sum = await summary();
      // 누적 불편 응답 수는 그대로 두고, 리허설 통과로 풀린 뒤에는 즉시 멈춤 경보를 내린다
      assert.deepEqual([sum.immediateStopTriggered, sum.safetyLock, sum.discomfortAlertCount], [false, null, 1]);
      // 해제 뒤 새 불편 응답은 다시 경보를 켠다
      assert.equal((await act({ type: 'start_trip' })).status, 200);
      fake += 1_000;
      assert.equal((await api(s.url, 'POST', '/api/survey/responses', withId({ ...okCard, comfortAfter: '불편했다' }))).status, 201);
      assert.equal(s.app.rooms.get(room.id).room.haltReason, 'survey_stop');
      sum = await summary();
      assert.deepEqual([sum.immediateStopTriggered, sum.safetyLock?.lockSeq, sum.discomfortAlertCount], [true, 2, 2]);
      fake += 1_000;
      clearedAt = fake;
      assert.equal((await api(s.url, 'POST', '/api/safety/clear', { ...FLAGS, lockSeq: 2 })).status, 200);
      assert.equal((await summary()).immediateStopTriggered, false);
      // 이미 풀린 잠금은 대기 복귀나 거듭된 해제가 다시 건드리지 않는다
      fake += 1_000;
      assert.equal((await act({ type: 'resume_room', causeChecked: true })).body.error, 'rehearsal_not_passed');
      assert.equal((await act({ type: 'resume_room', ...FLAGS })).status, 200);
      fake += 1_000;
      const twice = await api(s.url, 'POST', '/api/safety/clear', { ...FLAGS, lockSeq: 2 });
      assert.deepEqual([twice.status, twice.body.error], [409, 'not_locked']);
    } finally {
      for (const c of clients) c.terminate();
      await s.app.close();
    }
    const db = new DatabaseSync(dataFile);
    const row = db.prepare('SELECT locked, cleared_at_ms AS clearedAt, lock_seq AS seq, cleared_response_id AS rid, sources FROM safety_state WHERE id = 1').get();
    db.close();
    assert.deepEqual([row.locked, row.clearedAt, row.seq, row.rid, JSON.parse(row.sources)], [0, clearedAt, 2, 3, ['survey']]);
    // 다시 켜도 풀린 상태가 그대로이고, 옛 불편 카드로 잠금을 또 되살리지 않는다
    const again = await startServer({ dataFile });
    try {
      const sum = (await api(again.url, 'GET', '/api/survey/summary')).body;
      assert.deepEqual([sum.safetyLock, sum.immediateStopTriggered], [null, false]);
    } finally { await again.app.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('r2 GA5 GA11: 제출 번호는 꼭 있어야 하고 전화번호 꼴은 400, 파일에는 원문 대신 SHA-256 해시만 남는다', async () => {
  for (const ok of [`sub_${'a'.repeat(16)}`, `sub_${'z'.repeat(64)}`, sid()]) assert.equal(E.isSubmissionId(ok), true, ok);
  for (const bad of ['card-0001', 'sub_abcdefghijkl', '3f2504e0-4f89-41d3-9a0c-0305e82c3301', 'tel_021234-5678', 'birth_1945-08-15', `sub_${'a'.repeat(15)}`, `sub_${'a'.repeat(65)}`,
    `sub_${'a'.repeat(16)}1`, `sub_${'a'.repeat(16)}-b`, `sub_${'a'.repeat(16)}_b`, `sub_A${'a'.repeat(16)}`, `sub_${'a'.repeat(16)}\n`, '010-0000-0000', '01000000000', '941101-1234567', '1945-08-15', '19450815', 'card-01012345678', 'id_010_1234_5678', 'x9411011234567', 'abc-1234567', 'ab_941101_1234567', 'short', 'a'.repeat(129), '가나다라마바사아', 12345678, null, undefined]) {
    assert.equal(E.isSubmissionId(bad), false, String(bad));
  }
  const dir = mkdtempSync(path.join(tmpdir(), 'rest-trip-ga5-'));
  const dataFile = path.join(dir, 'survey.sqlite');
  const cardId = 'sub_plaincardmarkerqq', sessionId = 'sub_plainsessionmarkerqq';
  try {
    const s = await startServer({ dataFile });
    try {
      const post = (p, body) => api(s.url, 'POST', p, body);
      for (const body of [okCard, { ...okCard, submissionId: null }, { ...okCard, submissionId: '010-0000-0000' }, { ...okCard, submissionId: '941101-1234567' }, { ...okCard, submissionId: '1945-08-15' }]) {
        const r = await post('/api/survey/responses', body);
        assert.deepEqual([r.status, r.body.error, r.body.fields], [400, 'bad_value', ['submissionId']], JSON.stringify(body));
      }
      for (const body of [{ participants: 12 }, { participants: 12, submissionId: '010-0000-0000' }]) {
        const r = await post('/api/survey/sessions', body);
        assert.deepEqual([r.status, r.body.error, r.body.fields], [400, 'bad_value', ['submissionId']], JSON.stringify(body));
      }
      assert.equal((await api(s.url, 'GET', '/api/survey/summary')).body.total, 0);
      assert.equal((await post('/api/survey/responses', { ...okCard, submissionId: cardId })).status, 201);
      assert.deepEqual([(await post('/api/survey/responses', { ...okCard, submissionId: cardId })).body.deduplicated], [true]);
      assert.equal((await post('/api/survey/sessions', { participants: 12, submissionId: sessionId })).status, 201);
      assert.equal((await post('/api/survey/sessions', { participants: 12, submissionId: sessionId })).status, 200);
    } finally { await s.app.close(); }
    for (const f of readdirSync(dir)) {
      const raw = readFileSync(path.join(dir, f));
      for (const plain of [cardId, sessionId]) assert.equal(raw.includes(plain), false, `${f}: ${plain}`);
    }
    const db = new DatabaseSync(dataFile);
    const sha = (v) => createHash('sha256').update(v).digest('hex');
    assert.deepEqual(db.prepare('SELECT submission_id AS id FROM responses').all().map((r) => r.id), [sha(cardId)]);
    assert.deepEqual(db.prepare('SELECT submission_id AS id FROM sessions').all().map((r) => r.id), [sha(sessionId)]);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('r2 GA6: 40% 상한 단독 판정도 원가 배수를 받아 가견적과 1원까지 같다', () => {
  for (const m of [1, 1.1, 1.2, 1.25, 1.333]) {
    for (const input of [{ mode: 'single', headcount: 12 }, { mode: 'single', headcount: 17, leadPrepHours: 3, assistPrepHoursTotal: 6.5 }, { mode: 'double_same_day' }]) {
      const r = q({ ...input, costMultiplier: m });
      const cap = E.evaluateSeniorPrepCap({ confirmedSupply: r.confirmedSupply, leadPrepHours: r.leadPrepHours, assistPrepHoursTotal: r.assistPrepHoursTotal, costMultiplier: m });
      assert.deepEqual([cap.prepLaborCost, cap.prepRatioPct, cap.prepCapPassed], [r.prepLaborCost, r.prepRatioPct, r.prepCapPassed], `${JSON.stringify(input)} x${m}`);
    }
  }
  const r = q({ mode: 'single', headcount: 12, costMultiplier: 1.25 });
  const cap = E.evaluateSeniorPrepCap({ confirmedSupply: r.confirmedSupply, leadPrepHours: 2, assistPrepHoursTotal: 6, costMultiplier: 1.25 });
  assert.deepEqual([r.prepLaborCost, cap.prepLaborCost, cap.costMultiplier, cap.prepRatioPct, cap.prepCapPassed], [312_500, 312_500, 1.25, r.prepRatioPct, r.prepCapPassed]);
  assert.throws(() => E.evaluateSeniorPrepCap({ confirmedSupply: 850_000, discount: 1 }), (e) => e.code === 'forbidden_field' && e.field === 'discount');
  assert.throws(() => E.evaluateSeniorPrepCap({ confirmedSupply: 850_000, costMultiplier: 5 }), { code: 'out_of_range' });
  assert.throws(() => E.evaluateSeniorPrepCap({ confirmedSupply: 850_000, costMultiplier: '1.2' }), { code: 'bad_value' });
});

test('r2 GA7: 운영체제 시계를 고치면 방 시각은 단조 증가를 지키고, 설문 날짜는 고친 한국 날짜를 따른다', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rest-trip-ga7-'));
  const dataFile = path.join(dir, 'survey.sqlite');
  const realNow = Date.now;
  const SHIFT = 3 * 86_400_000;
  let expectDay;
  try {
    const s = await startServer({ dataFile });
    try {
      const room = (await api(s.url, 'POST', '/api/rooms', {})).body;
      const read = async () => (await api(s.url, 'GET', `/api/rooms/${room.id}/view?role=tv`)).body.view.serverNowMs;
      const before = await read();
      Date.now = () => realNow() + SHIFT;
      const after = await read();
      assert.ok(after >= before && after - before < 5_000, `${before} → ${after}`);
      expectDay = E.dayKey(Date.now());
      assert.notEqual(expectDay, E.dayKey(realNow()));
      assert.equal((await api(s.url, 'POST', '/api/survey/responses', withId(okCard))).status, 201);
      assert.equal((await api(s.url, 'POST', '/api/survey/sessions', session(12))).status, 201);
      const sum = (await api(s.url, 'GET', '/api/survey/summary')).body;
      assert.deepEqual([sum.total, sum.cumulativeParticipants], [1, 12]);
    } finally { Date.now = realNow; await s.app.close(); }
    const db = new DatabaseSync(dataFile);
    assert.deepEqual(db.prepare('SELECT day FROM responses').all().map((r) => r.day), [expectDay]);
    assert.deepEqual(db.prepare('SELECT day FROM sessions').all().map((r) => r.day), [expectDay]);
    db.close();
  } finally { Date.now = realNow; rmSync(dir, { recursive: true, force: true }); }
});

test('r2 GA9 GA10 A2: 좌석은 1~4번 네 자리뿐이고, 2부 도중 새로 붙은 좌석은 안부 확인 전까지 휴식 막과 무음으로 기다린다', async () => {
  const fake = 5_000_000;
  const { app, url, wsUrl } = await startServer({ now: () => fake });
  const clients = [];
  const room = (await api(url, 'POST', '/api/rooms', {})).body;
  const open = async (query) => { const c = await connectWsClient(`${wsUrl}?room=${room.id}&${query}`); clients.push(c); return c; };
  const act = (action) => api(url, 'POST', `/api/rooms/${room.id}/action`, { actor: 'host', key: room.hostKey, action });
  const hostView = async () => (await api(url, 'GET', `/api/rooms/${room.id}/view?role=host&key=${room.hostKey}`)).body.view;
  const seatView = async (n) => (await api(url, 'GET', `/api/rooms/${room.id}/view?role=seat&seat=${n}`)).body.view;
  try {
    const host = await open(`role=host&key=${room.hostKey}`);
    const seats = [];
    for (const n of [1, 2, 3, 4]) seats.push(await open(`role=seat&seat=${n}`));
    // 다섯 번째 좌석 수신 연결은 어떤 우회로도 열리지 않는다
    for (const query of ['role=seat&seat=1&debug=1', 'role=seat&seat=4&debug=1', 'role=seat&seat=2&debug=0', 'role=seat&seat=5', 'role=seat&seat=2', 'role=tv&debug=1']) {
      await assert.rejects(open(query), query);
    }
    assert.deepEqual((await hostView()).presence.seats, { 1: 1, 2: 1, 3: 1, 4: 1 });
    // 좌석 2는 1부 시작 전에 빠진다
    seats[1].terminate();
    await until(async () => (await hostView()).presence.seats[2] === 0);
    assert.equal((await act({ type: 'start_trip' })).status, 200);
    const live = app.rooms.get(room.id).room;
    live.startedAtMs -= 230_000; // 휴식 구간
    assert.equal((await act(confirmNow(live))).status, 200);
    live.startedAtMs -= 30_000; // 260초, 2부
    let hv = await hostView();
    assert.deepEqual([hv.phase, hv.unconfirmedSeats, hv.midCheckConfirmed], ['scene2', [], true]);
    // 2부 도중 좌석 2에 새 어르신이 붙는다
    const since = host.inbox.length;
    const late = await open('role=seat&seat=2');
    const first = await late.waitFor((m) => m.type === 'state');
    const fv = first.msg.view;
    assert.deepEqual([fv.phase, fv.currentCourse, fv.veilActive, fv.audioOn, fv.midCheckConfirmed, fv.seat], ['mid_rest', null, true, false, false, 2]);
    assert.equal((await host.waitFor((m) => m.type === 'mid_check_invalidated', { since })).msg.seat, 2);
    // 기기 안전망도 서버가 내려 준 휴식 막을 그대로 건다
    const ls = E.createLocalSafety({ silentMs: () => 0, now: () => 0 });
    ls.onView(fv);
    assert.deepEqual(ls.output(), { phase: 'mid_rest', veilActive: true, audioOn: false });
    // 이미 확인한 좌석은 끊김 없이 2부를 본다. 연결 없는 HTTP 조회도 확인 전 좌석은 막는다
    assert.deepEqual([(await seatView(1)).phase, (await seatView(3)).phase, (await seatView(2)).phase], ['scene2', 'scene2', 'mid_rest']);
    hv = await hostView();
    assert.deepEqual([hv.phase, hv.unconfirmedSeats, hv.midCheckConfirmed], ['scene2', [2], false]);
    // 진행자가 다시 확인해야 그 좌석에도 2부가 열린다
    const since2 = late.inbox.length;
    assert.equal((await act(confirmNow(live))).status, 200);
    const opened = await late.waitFor((m) => m.type === 'state' && m.view.phase === 'scene2', { since: since2 });
    assert.deepEqual([opened.msg.view.currentCourse, opened.msg.view.veilActive, opened.msg.view.audioOn], ['river_pavilion', false, true]);
    hv = await hostView();
    assert.deepEqual([hv.unconfirmedSeats, hv.midCheckConfirmed], [[], true]);
    assert.equal((await act(confirmNow(live))).body.error, 'not_mid_rest');
    // 한 번 끊겼다가 다시 붙은 좌석도 다시 확인을 받는다
    late.terminate();
    await until(async () => (await hostView()).presence.seats[2] === 0);
    const back = await open('role=seat&seat=2');
    assert.equal((await back.waitFor((m) => m.type === 'state')).msg.view.phase, 'mid_rest');
    assert.deepEqual((await hostView()).unconfirmedSeats, [2]);
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('r2 GA12: 2부와 두 가지 중단, 집계가 열린 질문지와 불편 경보, 견적 자료 어디에도 의학 금지어 0건', () => {
  const texts = [];
  const collect = (v) => { if (typeof v === 'string') texts.push(v); else if (v && typeof v === 'object') for (const x of Object.values(v)) collect(x); };
  const views = (room, t) => { for (const role of ['host', 'seat', 'tv']) { collect(room.getView(t, { role })); collect(room.getView(t, { role, seat: 1 })); collect(room.getView(t, { role, seat: 2 })); } };
  views(new E.RestTripRoom({ id: 'RSIDLE', nowMs: 0 }), 0);
  const { room, at, t0 } = playingRoom();
  room.connectSeat(1, t0);
  for (const ms of [0, 225_000, 240_000]) { at(ms); views(room, t0 + ms); }
  assert.equal(room.apply('host', confirmNow(room), t0 + 240_000).ok, true);
  assert.equal(at(260_000), 'scene2');
  views(room, t0 + 260_000);
  room.connectSeat(2, t0 + 261_000);
  views(room, t0 + 261_000);
  assert.equal(at(480_000), 'completed');
  views(room, t0 + 480_000);
  const stopped = playingRoom();
  stopped.room.apply('host', { type: 'emergency_stop' }, stopped.t0 + 1_000);
  views(stopped.room, stopped.t0 + 1_000);
  const lost = playingRoom();
  lost.room.tick(lost.t0 + 6_000, { hostConnected: true });
  assert.equal(lost.room.haltReason, 'host_lost');
  views(lost.room, lost.t0 + 6_000);

  const store = createRestSurveyStore({ dataFile: null });
  try {
    store.addSession(session(24));
    for (let i = 0; i < 8; i++) assert.equal(store.submit(withId(okCard)).status, 201);
    const opened = store.summary();
    assert.equal(opened.meetsMinimum, true);
    assert.ok(opened.counts);
    collect(opened);
    store.submit(withId({ ...okCard, discomfort: '불편해서 멈췄다' }));
    const alert = store.summary();
    assert.equal(alert.immediateStopTriggered, true);
    collect(alert);
  } finally { store.close(); }
  for (const input of [{ mode: 'single', headcount: 12 }, { mode: 'single', headcount: 20, incidentRefundAmount: 100_000 }, { mode: 'double_same_day', costMultiplier: 1.25 }]) collect(q(input));
  collect(E.evaluateSeniorPrepCap({ confirmedSupply: 850_000, leadPrepHours: 4, assistPrepHoursTotal: 6, costMultiplier: 1.2 }));
  collect([E.COURSES, E.COPY, E.SURVEY_LABELS, E.SURVEY_OPTIONS, E.CREDIT_LINE]);

  // 화면이 실제로 그리는 글자는 아래 r4 DOM 하네스 시험이 세 역할을 모두 돌려 확인한다
  assert.ok(texts.length > 400, String(texts.length));
  for (const text of texts) {
    const rest = text.split(E.REQUIRED_MEDICAL_DISCLAIMER).join('');
    for (const term of E.FORBIDDEN_MEDICAL_TERMS) assert.equal(rest.includes(term), false, `${term}: ${text}`);
  }
});

test('r2 F1 F3 F5 F7 GA9: 화면 켜짐 유지와 안내, 페이지 안 확인창, 새 방과 다음 조의 점검 초기화, 좁은 화면 무대 먼저, debug 좌석 제거', () => {
  const app = readFileSync(path.join(EXP, 'public', 'app.mjs'), 'utf8');
  const css = readFileSync(path.join(EXP, 'public', 'styles.css'), 'utf8');
  // F1 화면 켜짐 유지
  assert.match(app, /navigator\.wakeLock\.request\('screen'\)/);
  assert.match(app, /addEventListener\('visibilitychange', \(\) => \{ if \(document\.visibilityState === 'visible'\) holdWake\(\); \}\)/);
  assert.ok(app.includes('이 브라우저에서는 화면 자동 꺼짐 방지가 제한됩니다. 소풍 시작 전 태블릿 설정에서 화면 자동 잠금을 꺼 주세요.'));
  assert.doesNotMatch(app, /여덟 항목/);
  // F3 브라우저 확인창 대신 심장박동을 멈추지 않는 페이지 안 대화상자
  assert.doesNotMatch(app, /(^|[^A-Za-z.])confirm\(|window\.confirm/m);
  assert.match(app, /role: 'dialog', 'aria-modal': 'true'/);
  assert.match(app, /e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); done\(false\); \}/);
  assert.equal((app.match(/await askConfirm\(/g) || []).length, 2);
  // 해제는 확인창을 연 그때의 잠금 번호로만 보낸다
  assert.ok(app.includes('...(Number.isInteger(haltSeq) && { haltSeq }), ...(Number.isInteger(lockSeq) && { lockSeq })'));
  assert.ok(app.includes('const flags = { causeChecked: true, rehearsalPassed: true, lockSeq };'));
  // F5 새 방과 다음 조 맞이하기에서 점검 초기화
  assert.match(app, /function resetChecklist\(\) \{\s*checklist = \{ day: todayKst\(\), items: \[\] \};\s*saveChecklist\(checklist\);/);
  assert.match(app, /resetChecklist\(\);\s*connect\(\);/);
  assert.match(app, /if \(r\?\.ok\) resetChecklist\(\);/);
  // 2부 도중 미확인 좌석이 있으면 확인 단추가 다시 열린다
  assert.ok(app.includes("confirm: live && (phase === 'mid_rest' || (phase === 'scene2' && v.unconfirmedSeats?.length > 0)) && !v.midCheckConfirmed,"));
  // GA9 debug 우회 연결 제거, 머리 이탈 점검은 실제 좌석 1 자리를 쓴다
  assert.doesNotMatch(app, /DEBUG_SEAT|debug: '1'|&debug=1/);
  assert.ok(app.includes('href: `${links.seats[1]}&debugComfort=1`'));
  // GA5 화면이 만드는 제출 번호는 언제나 서버 검사를 통과한다
  const gen = (0, eval)(/const newSubmissionId = (\(\) => [^\n]+);/.exec(app)[1]);
  for (let i = 0; i < 500; i++) { const id = gen(); assert.match(id, /^sub_[a-z]{24}$/); assert.equal(E.isSubmissionId(id), true, id); }
  // F7 860px 이하에서 제목줄 다음 무대(시계, 제어 단추, 전체 즉시 중단)
  const mq = css.slice(css.indexOf('@media (max-width:860px){'));
  assert.match(mq, /\.titlebar\{order:1\}\s*\.stage\{order:2\}\s*\.side\{order:3\}\s*\.ops\{order:4\}\s*\.statusbar\{order:5\}/);
});

// ═════ 5. r4 구조 불변식 회귀 시험
const sha256 = (v) => createHash('sha256').update(v).digest('hex');
const tempDir = (name) => mkdtempSync(path.join(tmpdir(), `rest-trip-${name}-`));

test('r4 1: 확인창을 여는 사이 새 잠금이 걸리면 대기 복귀를 409로 막고, 멈춘 차례가 다르면 거절한다', async () => {
  const { app, url } = await startServer();
  try {
    const room = (await api(url, 'POST', '/api/rooms', {})).body;
    const act = (action) => api(url, 'POST', `/api/rooms/${room.id}/action`, { actor: 'host', key: room.hostKey, action });
    const hostView = async () => (await api(url, 'GET', `/api/rooms/${room.id}/view?role=host&key=${room.hostKey}`)).body.view;
    await act({ type: 'emergency_stop' });
    let v = await hostView();
    assert.deepEqual([v.haltSeq, v.safetyLock.lockSeq], [1, 1]);
    // 다른 화면이 잠금을 먼저 푼다. 그 뒤 연 확인창에는 잠금 번호가 없다
    assert.equal((await api(url, 'POST', '/api/safety/clear', { ...FLAGS, lockSeq: 1 })).status, 200);
    const opened = { type: 'resume_room', ...FLAGS, haltSeq: 1 };
    // 확인창이 열려 있는 동안 불편 설문이 새 잠금을 건다
    assert.equal((await api(url, 'POST', '/api/survey/responses', withId({ ...okCard, comfortAfter: '불편했다' }))).status, 201);
    let res = await act(opened);
    assert.deepEqual([res.status, res.body.error], [409, 'bad_lock_seq']);
    res = await act({ ...opened, lockSeq: 1 });
    assert.deepEqual([res.status, res.body.error, res.body.currentLockSeq], [409, 'stale_lock_seq', 2]);
    v = await hostView();
    assert.deepEqual([v.phase, v.safetyLock.lockSeq], ['halted', 2]);
    for (const haltSeq of [0, 2, '1', null]) assert.equal((await act({ ...opened, lockSeq: 2, haltSeq })).body.error, 'stale_halt_seq', String(haltSeq));
    assert.equal((await act({ ...opened, lockSeq: 2 })).status, 200);
    // 앞선 중단의 확인은 다음 중단을 되돌리지 못한다
    await act({ type: 'emergency_stop' });
    assert.equal((await act({ ...opened, lockSeq: 3 })).body.error, 'stale_halt_seq');
    assert.equal((await hostView()).haltSeq, 2);
    // 잠금이 이미 풀렸으면 방만 대기로 돌린다
    assert.equal((await api(url, 'POST', '/api/safety/clear', { ...FLAGS, lockSeq: 3 })).status, 200);
    assert.equal((await act({ type: 'resume_room', ...FLAGS, haltSeq: 2, lockSeq: 3 })).status, 200);
  } finally { await app.close(); }
});

test('r4 1: 저장소 오류에도 해제 요청이 죽지 않고, 메모리로 지킨 잠금 번호는 저장소 번호를 이어 간다', () => {
  let row = { lockSeq: 7, source: 'host_stop', sources: ['host_stop'], reasons: ['emergency_stop'], atMs: 1 }, broken = false, floor = 0;
  const store = {
    load: () => row,
    raise: (x) => { if (broken) throw new Error('쓰기 실패'); row = E.nextSafetyLock(row, Math.max(row?.lockSeq ?? 7, floor), x); return row; },
    clear: (seq) => { if (broken) throw new Error('쓰기 실패'); if (row?.lockSeq !== seq) return false; row = null; return true; },
    noteSeq: (n) => { floor = Math.max(floor, n); },
  };
  const realError = console.error; console.error = () => {};
  try {
    const gate = new E.SafetyGate(store, { wallNow: () => 77 });
    assert.equal(gate.lock.lockSeq, 7);
    broken = true;
    assert.equal(gate.clear({ ...FLAGS, lockSeq: 7 }).error, 'store_error');
    // 저장에 실패한 새 사고도 번호가 올라, 앞선 번호로는 풀리지 않는다
    const mem = gate.raise({ source: 'survey', reasons: ['discomfort:조금 있었다'] });
    assert.deepEqual([mem.lockSeq, mem.atMs], [8, 77]);
    broken = false;
    assert.deepEqual([gate.lock.lockSeq, gate.lock.sources], [8, ['host_stop', 'survey']]);
    assert.equal(gate.clear({ ...FLAGS, lockSeq: 7 }).error, 'stale_lock_seq');
    assert.equal(gate.clear({ ...FLAGS, lockSeq: 8 }).ok, true);
    assert.deepEqual([gate.lock, row], [null, null]);
    // 저장소가 다시 살아난 뒤의 잠금도 메모리 번호를 다시 쓰지 않는다
    assert.equal(gate.raise({ source: 'host_stop' }).lockSeq, 9);
    // 저장소에 없는 메모리 잠금도 풀 수 있다
    assert.equal(gate.clear({ ...FLAGS, lockSeq: 9 }).ok, true);
    broken = true;
    assert.equal(gate.raise({ source: 'host_stop' }).lockSeq, 10);
    broken = false;
    assert.equal(gate.clear({ ...FLAGS, lockSeq: 10 }).ok, true);
    assert.equal(gate.lock, null);
    // 확인과 해제 사이에 다른 잠금이 끼어들어 저장소가 거절하면 풀지 않는다
    gate.raise({ source: 'host_stop' });
    const raced = new E.SafetyGate({ ...store, clear: () => false });
    assert.equal(raced.clear({ ...FLAGS, lockSeq: 11 }).error, 'stale_lock_seq');
    const unread = new E.SafetyGate({ load() { throw new Error('읽기 실패'); } });
    assert.equal(unread.clear({ ...FLAGS, lockSeq: 1 }).error, 'store_error');
  } finally { console.error = realError; }
});

test('r4 1: 저장소 해제는 번호가 같은 잠금만 한 문장으로 풀고, 잠금 시각은 방의 단조 시계가 아니라 벽시계로 남는다', async () => {
  const dir = tempDir('wall');
  const dataFile = path.join(dir, 'survey.sqlite');
  const mono = 5_000_000;
  let wall = Date.parse('2026-12-15T03:00:00Z');
  try {
    const s = await startServer({ dataFile, now: () => mono, wallNow: () => wall });
    const read = () => { const db = new DatabaseSync(dataFile); try { return { ...db.prepare('SELECT locked, at_ms AS atMs, cleared_at_ms AS clearedAt FROM safety_state').get() }; } finally { db.close(); } };
    try {
      const room = (await api(s.url, 'POST', '/api/rooms', {})).body;
      const act = (action) => api(s.url, 'POST', `/api/rooms/${room.id}/action`, { actor: 'host', key: room.hostKey, action });
      await act({ type: 'emergency_stop' });
      assert.deepEqual(read(), { locked: 1, atMs: wall, clearedAt: null });
      assert.equal(s.app.rooms.get(room.id).room.haltedAtMs, mono);
      assert.equal(s.app.survey.safetyStore.clear(2, wall), false);
      const atMs = wall;
      wall += 3 * 86_400_000;
      assert.equal((await act({ type: 'resume_room', ...FLAGS, lockSeq: 1, haltSeq: 1 })).status, 200);
      assert.deepEqual(read(), { locked: 0, atMs, clearedAt: wall });
      assert.equal(s.app.survey.safetyStore.clear(1, wall), false);
    } finally { await s.app.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('r4 2: 안부 확인은 본 명단과 지금 연결이 정확히 같을 때만 받고, 그사이 다시 붙은 좌석이 있으면 409', async () => {
  const { app, url, wsUrl } = await startServer({ now: () => 5_000_000 });
  const clients = [];
  try {
    const room = (await api(url, 'POST', '/api/rooms', {})).body;
    const open = async (query) => { const c = await connectWsClient(`${wsUrl}?room=${room.id}&${query}`); clients.push(c); return c; };
    const act = (action) => api(url, 'POST', `/api/rooms/${room.id}/action`, { actor: 'host', key: room.hostKey, action });
    const hostView = async () => (await api(url, 'GET', `/api/rooms/${room.id}/view?role=host&key=${room.hostKey}`)).body.view;
    await open(`role=host&key=${room.hostKey}`);
    await open('role=seat&seat=1');
    const second = await open('role=seat&seat=2');
    await act({ type: 'start_trip' });
    const live = app.rooms.get(room.id).room;
    live.startedAtMs -= 230_000;
    const seen = confirmNow(live);
    assert.deepEqual((await hostView()).seatRoster, [{ seat: 1, joinSeq: 1, confirmed: false }, { seat: 2, joinSeq: 2, confirmed: false }]);
    // 요청이 가는 동안 좌석 2가 끊겼다 다른 어르신으로 다시 붙는다
    second.terminate();
    await until(async () => (await hostView()).presence.seats[2] === 0);
    assert.equal((await act(seen)).body.error, 'seats_changed');
    await open('role=seat&seat=2');
    const res = await act(seen);
    assert.deepEqual([res.status, res.body.error, res.body.seatRoster], [409, 'seats_changed', [{ seat: 1, joinSeq: 1, confirmed: false }, { seat: 2, joinSeq: 3, confirmed: false }]]);
    assert.deepEqual((await hostView()).unconfirmedSeats, [1, 2]);
    const one = { seat: 1, joinSeq: 1 };
    for (const seats of [[], [one]]) assert.equal((await act({ type: 'confirm_mid_check', seats })).body.error, 'seats_changed', JSON.stringify(seats));
    for (const seats of [undefined, null, {}, [1, 2], [null], [one, one], [{ seat: 5, joinSeq: 1 }], [{ seat: '1', joinSeq: 1 }], [{ seat: 1, joinSeq: 0 }], [{ seat: 1 }]]) {
      assert.equal((await act({ type: 'confirm_mid_check', seats })).body.error, 'bad_seats', JSON.stringify(seats));
    }
    assert.equal(live.midCheckConfirmedAtMs, null);
    assert.equal((await act(confirmNow(live))).status, 200);
    assert.equal((await hostView()).midCheckConfirmed, true);
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('r4 2: 승인 뒤 붙은 새 좌석은 255초가 지나도 2부를 막고, 다른 좌석의 확인은 남으며, 2부를 보던 기기는 계속 본다', () => {
  const { room, at, t0 } = playingRoom();
  room.connectSeat(1, t0); room.connectSeat(2, t0);
  at(230_000);
  assert.equal(room.apply('host', confirmNow(room), t0 + 230_000).ok, true);
  at(234_000);
  room.disconnectSeat(2, t0 + 234_000);
  assert.equal(room.connectSeat(2, t0 + 235_000), true);
  assert.deepEqual([room.isSeatConfirmed(1), room.unconfirmedSeats], [true, [2]]);
  assert.equal(at(300_000), 'mid_rest');
  assert.equal(room.apply('host', confirmNow(room), t0 + 300_000).ok, true);
  assert.equal(room.phase, 'scene2');
  room.connectSeat(3, t0 + 301_000);
  // 좌석 3이 확인을 기다려도 좌석 1과 TV의 기기 안전망은 2부를 닫지 않는다
  for (const [opts, want] of [[{ role: 'seat', seat: 1 }, 'scene2'], [{ role: 'tv' }, 'scene2'], [{ role: 'seat', seat: 3 }, 'mid_rest']]) {
    const local = E.createLocalSafety({ silentMs: () => 0, now: () => 301_000 });
    const view = room.getView(t0 + 301_000, opts);
    assert.equal(view.midCheckConfirmed, false);
    local.onView(view);
    assert.equal(local.output().phase, want, JSON.stringify(opts));
  }
  // 확인을 기다리던 좌석이 떠나면 나머지는 그대로 확인된 상태다
  room.disconnectSeat(3);
  assert.equal(room.allActiveSeatsConfirmed, true);
});

// 앞선 판(r1~r3)이 만든 파일. 제출 번호 칸과 안전 잠금 표가 있고 user_version은 0이다
function oldStoreFile(dataFile, sql, { version = 0 } = {}) {
  const db = new DatabaseSync(dataFile);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`CREATE TABLE responses (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, answered_before_60d TEXT NOT NULL, comfort_after TEXT NOT NULL, discomfort TEXT NOT NULL, submission_id TEXT);
    CREATE TABLE sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, participants INTEGER NOT NULL, submission_id TEXT);
    CREATE UNIQUE INDEX responses_submission ON responses (submission_id);
    CREATE UNIQUE INDEX sessions_submission ON sessions (submission_id);
    CREATE TABLE safety_state (id INTEGER PRIMARY KEY CHECK (id = 1), locked INTEGER NOT NULL, source TEXT NOT NULL, reasons TEXT NOT NULL, at_ms INTEGER NOT NULL, cleared_at_ms INTEGER,
      lock_seq INTEGER NOT NULL DEFAULT 0, sources TEXT NOT NULL DEFAULT '[]', cleared_response_id INTEGER NOT NULL DEFAULT 0);
    PRAGMA user_version = ${version};`);
  db.exec(sql);
  db.close();
}
const fileHas = (dir, text) => readdirSync(dir).filter((f) => readFileSync(path.join(dir, f)).includes(text));

test('r4 3: 앞선 판 파일의 원문 제출 번호를 디스크에서 지우고, 규격 번호는 해시로 옮겨 재전송을 200으로 받는다', () => {
  const dir = tempDir('scrub');
  const dataFile = path.join(dir, 'survey.sqlite');
  const day = E.dayKey(Date.now());
  const PHONE = '010-0000-0000', RAW = 'sub_rawcardmarkerzzzz', TWIN = 'sub_twincardmarkerzz', CLASH = 'sub_clashcardmarkerz', TRIP = 'sub_rawtripmarkerzzzz';
  const row = (id, sub, comfort = '조금 편안해졌다') => `INSERT INTO responses VALUES (${id}, '${day}', 'no', '${comfort}', '전혀 없었다', ${sub === null ? 'NULL' : `'${sub}'`});`;
  try {
    oldStoreFile(dataFile, [row(1, null), row(2, PHONE), row(3, RAW), row(4, TWIN), row(5, sha256(TWIN)), row(6, CLASH), row(7, sha256(CLASH), '매우 편안해졌다'),
      `INSERT INTO sessions VALUES (1, '${day}', 12, '${TRIP}'), (2, '${day}', 8, '${PHONE}');`].join('\n'));
    assert.ok(fileHas(dir, PHONE).length > 0, '이관 전에는 원문이 파일에 있다');
    const store = createRestSurveyStore({ dataFile });
    try {
      // 서버가 켜져 있는 동안의 본체와 WAL 파일 모두에서 원문이 사라진다
      for (const plain of [PHONE, RAW, TWIN, CLASH, TRIP]) assert.deepEqual(fileHas(dir, plain), [], plain);
      for (const submissionId of [RAW, TWIN]) assert.deepEqual([store.submit({ ...okCard, submissionId }).status, store.submit({ ...okCard, submissionId }).body.deduplicated], [200, true]);
      assert.deepEqual([store.addSession({ participants: 12, submissionId: TRIP }).status, store.cumulativeParticipants()], [200, 20]);
      assert.equal(store.listResponses().length, 6);
    } finally { store.close(); }
    for (const plain of [PHONE, RAW, TWIN, CLASH, TRIP]) assert.deepEqual(fileHas(dir, plain), [], plain);
    const db = new DatabaseSync(dataFile);
    try {
      assert.deepEqual(db.prepare('SELECT id, submission_id AS s FROM responses ORDER BY id').all().map((r) => [r.id, r.s]), [[1, null], [2, sha256('scrubbed:responses:2')],
        [3, sha256(RAW)], [4, sha256(TWIN)], [6, sha256('conflict:responses:6')], [7, sha256(CLASH)]]);
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
    } finally { db.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('r4 3: 파일 청소 전에 꺼진 파일(user_version 1)은 다음에 켤 때 청소를 마친다', () => {
  const dir = tempDir('resume');
  const dataFile = path.join(dir, 'survey.sqlite');
  const MARK = '010-0000-0000'.repeat(8);
  try {
    // secure_delete 없이 지운 줄은 파일 빈 자리에 글자가 남는다
    oldStoreFile(dataFile, `PRAGMA secure_delete = OFF; INSERT INTO sessions VALUES (1, '2026-12-01', 12, '${MARK}'); DELETE FROM sessions;`, { version: 1 });
    assert.ok(fileHas(dir, MARK).length > 0);
    createRestSurveyStore({ dataFile }).close();
    assert.deepEqual(fileHas(dir, MARK), []);
    const db = new DatabaseSync(dataFile);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('r4 3: 앞선 판이 갑자기 꺼져 WAL 파일에 남은 원문도 켜자마자 지운다', () => {
  const dir = tempDir('wal'), crashed = tempDir('wal-crashed');
  const MARK = '010-0000-0000';
  try {
    const from = path.join(dir, 'survey.sqlite'), dataFile = path.join(crashed, 'survey.sqlite');
    oldStoreFile(from, '');
    const live = new DatabaseSync(from);
    live.exec(`INSERT INTO sessions VALUES (1, '2026-12-01', 12, '${MARK}')`);
    for (const ext of ['', '-wal']) copyFileSync(from + ext, dataFile + ext); // 닫기 전에 그대로 떠서 정전을 흉내 낸다
    live.close();
    assert.deepEqual(fileHas(crashed, MARK), ['survey.sqlite-wal']);
    const store = createRestSurveyStore({ dataFile });
    try { assert.deepEqual(fileHas(crashed, MARK), []); } finally { store.close(); }
  } finally { for (const d of [dir, crashed]) rmSync(d, { recursive: true, force: true }); }
});

test('r4 3: 앞선 판의 안전 잠금에서 설문 출처를 되살리고, 해제를 마친 파일은 경보를 다시 켜지 않는다', () => {
  const dir = tempDir('safety');
  const now = Date.now(), day = E.dayKey(now), next = E.dayKey(now + 86_400_000);
  const bad = (id, d = day) => `INSERT INTO responses VALUES (${id}, '${d}', 'no', '불편했다', '전혀 없었다', NULL);`;
  const good = (id, d = day) => `INSERT INTO responses VALUES (${id}, '${d}', 'no', '조금 편안해졌다', '전혀 없었다', NULL);`;
  const clearedId = (f) => { const db = new DatabaseSync(f); try { return db.prepare('SELECT cleared_response_id AS n FROM safety_state').get().n; } finally { db.close(); } };
  try {
    const mixed = path.join(dir, 'mixed.sqlite');
    oldStoreFile(mixed, `${bad(1)} INSERT INTO safety_state VALUES (1, 1, 'host_stop', '["emergency_stop","comfortAfter:불편했다"]', ${now}, NULL, 2, '["host_stop"]', 0);`);
    let store = createRestSurveyStore({ dataFile: mixed });
    try { assert.deepEqual(store.safetyStore.load().sources, ['host_stop', 'survey']); assert.equal(E.lockHasSurvey(store.summary().safetyLock), true); } finally { store.close(); }

    const cleared = path.join(dir, 'cleared.sqlite');
    oldStoreFile(cleared, `${bad(1)} ${good(2)} ${good(3, next)} INSERT INTO safety_state VALUES (1, 0, 'survey', '["comfortAfter:불편했다"]', ${now}, ${now}, 1, '["survey"]', 0);`);
    store = createRestSurveyStore({ dataFile: cleared });
    try { const s = store.summary(); assert.deepEqual([s.immediateStopTriggered, s.safetyLock, s.discomfortAlertCount], [false, null, 1]); } finally { store.close(); }
    assert.equal(clearedId(cleared), 2); // 해제한 다음 날 카드는 덮지 않는다

    // 지금 판에서 응답 0건일 때 푼 잠금의 0은 그대로 둔다
    const fresh = path.join(dir, 'fresh.sqlite');
    store = createRestSurveyStore({ dataFile: fresh });
    try {
      store.safetyStore.raise({ source: 'host_stop', reasons: ['emergency_stop'], atMs: now });
      assert.equal(store.safetyStore.clear(1, now), true);
      assert.equal(store.submit(withId(okCard)).status, 201);
    } finally { store.close(); }
    createRestSurveyStore({ dataFile: fresh }).close();
    assert.equal(clearedId(fresh), 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ───── 최소 DOM 하네스: public/app.mjs 원문을 그대로 실행해 화면에 실제로 그려진 글자를 모은다
class DomNode {
  constructor(doc, nodeType, nodeName) { this.ownerDocument = doc; this.nodeType = nodeType; this.nodeName = nodeName; this.parentNode = null; this.childNodes = []; this.handlers = []; }
  get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.replaceChildren(...(String(v) ? [String(v)] : [])); }
  insertBefore(node, ref) {
    const n = typeof node === 'object' ? node : this.ownerDocument.createTextNode(node);
    n.remove();
    this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, n);
    n.parentNode = this;
    return n;
  }
  append(...kids) { for (const k of kids) this.insertBefore(k, null); }
  replaceChildren(...kids) { for (const c of [...this.childNodes]) c.remove(); this.append(...kids); }
  remove() { const p = this.parentNode; if (p) { p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; } }
  * walk() { yield this; for (const c of this.childNodes) yield* c.walk(); }
  addEventListener(type, fn, capture = false) { this.handlers.push({ type, fn, capture }); }
  removeEventListener(type, fn, capture = false) { this.handlers = this.handlers.filter((x) => x.type !== type || x.fn !== fn || x.capture !== capture); }
  dispatchEvent(init, pending) {
    let stopped = false;
    const e = { target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { stopped = true; }, ...init };
    const up = []; for (let n = this; n; n = n.parentNode) up.push(n);
    const doc = this.ownerDocument;
    if (doc && up.at(-1) !== doc) up.push(doc);
    for (const [nodes, capture] of [[[...up].reverse(), true], [up, false]]) for (const n of nodes) {
      if (stopped) return e;
      for (const x of n.handlers.filter((y) => y.type === e.type && y.capture === capture)) {
        const result = x.fn(e);
        if (pending && typeof result?.then === 'function') pending.push(result);
      }
    }
    return e;
  }
}
class DomElement extends DomNode {
  constructor(doc, tag) {
    super(doc, 1, tag.toUpperCase());
    this.attrs = new Map(); this.style = {}; this.dataset = {}; this.paused = true;
    const words = () => this.className.split(/\s+/).filter(Boolean);
    this.classList = {
      add: (c) => this.classList.toggle(c, true),
      toggle: (c, on = !words().includes(c)) => { this.className = [...words().filter((x) => x !== c), ...(on ? [c] : [])].join(' '); },
    };
  }
  get attributes() { return [...this.attrs].map(([name, value]) => ({ name, value })); }
  hasAttribute(k) { return this.attrs.has(k); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  removeAttribute(k) { this.attrs.delete(k); }
  cloneNode(deep) { const n = new DomElement(this.ownerDocument, this.nodeName); n.attrs = new Map(this.attrs); if (deep) n.append(...this.childNodes.map((c) => (c.nodeType === 3 ? this.ownerDocument.createTextNode(c.data) : c.cloneNode(true)))); return n; }
  get value() { return this.typed ?? this.getAttribute('value') ?? (this.nodeName === 'SELECT' ? (this.childNodes.find((o) => o.hasAttribute('selected')) ?? this.childNodes[0])?.value : ''); }
  set value(v) { this.typed = String(v); }
  get checked() { return this.ticked ?? this.hasAttribute('checked'); }
  set checked(v) { this.ticked = v; }
  focus() { this.ownerDocument.activeElement = this; }
  click(pending) {
    if (this.disabled) return;
    if (this.getAttribute('type') === 'checkbox') this.checked = !this.checked;
    if (this.getAttribute('type') === 'radio') this.checked = true;
    this.dispatchEvent({ type: 'click' }, pending);
    if (['checkbox', 'radio'].includes(this.getAttribute('type'))) this.dispatchEvent({ type: 'change' });
  }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  getContext(kind) {
    const { painted } = this.ownerDocument;
    if (kind === '2d') return { fillRect() { painted.push([]); }, drawImage() {}, measureText: (t) => ({ width: t.length * 40 }), fillText: (t) => painted.at(-1).push(String(t)) };
    return new Proxy({}, { get: () => () => ({}) });
  }
}
for (const [prop, attr] of [['id', 'id'], ['className', 'class'], ['src', 'src']]) Object.defineProperty(DomElement.prototype, prop, { get() { return this.getAttribute(attr) ?? ''; }, set(v) { this.setAttribute(attr, v); } });
for (const k of ['hidden', 'disabled']) Object.defineProperty(DomElement.prototype, k, { get() { return this.hasAttribute(k); }, set(v) { if (v) this.setAttribute(k, ''); else this.removeAttribute(k); } });

function createDocument() {
  const doc = new DomNode(null, 9, '#document');
  Object.assign(doc, { painted: [], visibilityState: 'visible', createElement: (tag) => new DomElement(doc, tag), createTextNode: (t) => Object.assign(new DomNode(doc, 3, '#text'), { data: String(t) }) });
  doc.getElementById = (id) => { for (const n of doc.walk()) if (n.nodeType === 1 && n.id === id) return n; return null; };
  doc.body = doc.createElement('body');
  doc.childNodes.push(doc.body); doc.body.parentNode = doc;
  // index.html의 본문(뿌리, 바닥 고지, 알림 자리)을 그대로 옮긴다
  let cur = doc.body;
  const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(readFileSync(path.join(EXP, 'public', 'index.html'), 'utf8'))[1];
  for (const [, close, tag, attrs, text] of body.matchAll(/<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/g)) {
    if (text !== undefined) cur.append(text);
    else if (close) cur = cur.parentNode;
    else { const n = doc.createElement(tag); for (const [, k, v] of attrs.matchAll(/([a-z-]+)="([^"]*)"/g)) n.setAttribute(k, v); cur.append(n); cur = n; }
  }
  assert.ok(doc.getElementById('root') && doc.getElementById('toasts') && doc.getElementById('legal'));
  return doc;
}

// 화면 글자 전부: 이어 붙인 본문, 속성 문구, 캔버스에 찍은 줄과 한 장에 찍힌 줄을 이은 글
function screenTexts(doc) {
  const out = [doc.body.textContent];
  for (const n of doc.walk()) if (n.nodeType === 1) for (const k of ['aria-label', 'placeholder', 'title', 'alt']) if (n.hasAttribute(k)) out.push(n.getAttribute(k));
  for (const lines of doc.painted) out.push(...lines, lines.join(' '));
  return out;
}
function medicalHits(texts) {
  const hits = [], tight = (s) => s.replace(/\s+/g, '');
  for (const text of texts) {
    const rest = text.split(E.REQUIRED_MEDICAL_DISCLAIMER).join('');
    for (const term of E.FORBIDDEN_MEDICAL_TERMS) if (rest.includes(term) || tight(rest).includes(tight(term))) hits.push(term);
  }
  return hits;
}

/** 실제 서버에 붙는 화면 하나. 시간은 clock과 skew로만 흐르고, 타이머는 tick()으로만 돈다 */
function openPage(url, search, { clock, navigator = {} }) {
  const doc = createDocument();
  const page = { doc, skew: 0, texts: new Set(), sockets: new Set(), timers: new Map(), alive: true };
  let timerId = 0;
  const addTimer = (repeat) => (fn) => { page.timers.set(++timerId, { fn, repeat }); return timerId; };
  const store = new Map();
  const perf = () => clock.now + page.skew;
  class PageSocket extends WebSocket {
    constructor(u) { super(u); page.sockets.add(this); }
  }
  const env = {
    E, document: doc, navigator, location: { ...Object.fromEntries(['protocol', 'host'].map((k) => [k, new URL(url)[k]])), search }, history: { replaceState() {} },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, performance: { now: perf }, WebSocket: PageSocket,
    fetch: (p, o) => (page.alive ? fetch(url + p, o) : Promise.reject(new Error('닫힌 화면'))),
    setInterval: addTimer(true), clearInterval: (id) => page.timers.delete(id), setTimeout: addTimer(false),
    Image: class { complete = true; naturalWidth = 1600; naturalHeight = 900; }, XRWebGLLayer: class { framebuffer = null; getViewport() { return {}; } },
  };
  const src = readFileSync(path.join(EXP, 'public', 'app.mjs'), 'utf8');
  const code = src.replace("import * as E from '/engine/rest-engine.mjs';", '');
  assert.notEqual(code, src);
  vm.compileFunction(code, Object.keys(env), { filename: 'app.mjs' })(...Object.values(env));
  page.collect = () => { for (const t of screenTexts(doc)) page.texts.add(t); };
  // 반복 타이머만 한 번씩 돌린다(알림 지우기와 다시 잇기 같은 한 번짜리는 flush가 돌린다)
  page.tick = () => { for (const t of [...page.timers.values()]) if (t.repeat) t.fn(); page.collect(); };
  page.flush = () => { for (const [id, t] of [...page.timers]) if (!t.repeat) { page.timers.delete(id); t.fn(); } };
  page.see = (text) => until(() => { page.tick(); return doc.body.textContent.includes(text); }, { timeoutMs: 4000 }).catch(() => assert.fail(`화면에 없음: ${text}\n${doc.body.textContent.slice(0, 1500)}`));
  page.el = (id) => doc.getElementById(id) ?? assert.fail(`${id} 없음`);
  page.click = (id, pending) => { assert.equal(page.el(id).disabled, false, `${id} 잠김`); page.el(id).click(pending); page.collect(); };
  page.change = (id, value, type = 'change') => { const n = page.el(id); n.value = value; n.dispatchEvent({ type }); page.collect(); };
  page.key = (init) => { (doc.activeElement ?? doc.body).dispatchEvent({ type: 'keydown', ...init }); page.collect(); };
  page.close = () => { page.collect(); page.alive = false; page.timers.clear(); for (const s of page.sockets) { s.onopen = s.onmessage = s.onclose = null; s.close(); } };
  page.collect();
  return page;
}

test('r4 4 5: 실제 app.mjs로 그린 진행자, 좌석, TV, 몰입 보기의 모든 화면에 의학 금지어 0건이고 조작 흐름이 맞물린다', async () => {
  // 자체 검증: 나뉜 글자도 이어 붙여 잡아낸다
  {
    const doc = createDocument();
    assert.deepEqual(medicalHits(screenTexts(doc)), []);
    const span = (t) => { const n = doc.createElement('span'); n.textContent = t; return n; };
    doc.getElementById('root').append(span('치매'), span('예방'), '치' + '매 치' + '료');
    assert.deepEqual(medicalHits(screenTexts(doc)), ['치매 예방', '치매 치료']);
    const ctx = doc.createElement('canvas').getContext('2d');
    ctx.fillRect(); ctx.fillText('인지'); ctx.fillText('재활');
    assert.ok(medicalHits(screenTexts(doc)).includes('인지 재활'));
  }

  const clock = { now: 5_000_000 };
  const { app, url } = await startServer({ now: () => clock.now, wallNow: () => Date.now() });
  const pages = [];
  const open = (search, navigator) => { const p = openPage(url, search, { clock, navigator }); pages.push(p); return p; };
  try {
    // ── 방 만들기 전: 안내, 점검칸 세 개, 명령창
    const host = open('?role=host');
    await host.see('방을 만들면 좌석 네 대와');
    host.click('tab-quote');
    await host.see('산식 최소 공급가');
    host.change('q-mode', 'double_same_day');
    await host.see('12명씩 2회 (90분씩)');
    host.change('q-confirmedSupply', '1', 'input');
    await host.see('보다 낮습니다');
    host.change('q-leadPrepHours', '99', 'input');
    await host.see('입력값을 다시 확인해 주세요');
    host.key({ key: 'k', ctrlKey: true });
    await host.see('질문지 집계 칸 열기');
    host.key({ key: 'k', ctrlKey: true });

    // ── 새 방은 점검 칸을 열고 처음부터 확인받는다
    host.change('course-2', 'autumn_walk');
    host.click('side-create');
    await host.see('새 방(');
    await host.see('볕 드는 북촌 한옥 골목에서 봄꽃 핀 창경궁 돌담 산책길로 이어집니다');
    const roomId = [...app.rooms.keys()][0], { room: live, hostKey } = app.rooms.get(roomId);
    host.change('course-2', 'river_pavilion');
    await host.see('볕 드는 북촌 한옥 골목에서 물결 잔잔한 경복궁 경회루 연못으로 이어집니다');
    host.change('course-1', 'river_pavilion');
    await host.see('물결 잔잔한 경복궁 경회루 연못에서 볕 드는 북촌 한옥 골목으로 이어집니다');
    host.change('course-1', 'hanok_spring');
    await host.see('볕 드는 북촌 한옥 골목에서 물결');
    const checkAll = () => { for (let i = 0; i < 9; i++) if (!host.el(`ck-${i}`).checked) host.click(`ck-${i}`); };
    await host.see('모두 확인해야 소풍을 시작할 수 있습니다');
    assert.equal(host.el('act-start').disabled, true);
    checkAll();
    await host.see('아홉 항목을 모두 확인했습니다');

    // ── 좌석(점검 막대, 몰입 보기)과 TV
    let frame = null;
    const on = {};
    const pose = { transform: { position: { x: 0, y: 1, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }, views: [{ projectionMatrix: [], transform: { inverse: { matrix: Array(16).fill(0) } } }] };
    const session = { renderState: {}, updateRenderState(s) { this.renderState = s; }, requestReferenceSpace: async () => ({}), requestAnimationFrame: (f) => { frame = f; }, addEventListener: (k, f) => { on[k] = f; } };
    const xr = { isSessionSupported: async () => true, requestSession: async () => session };
    const draw = () => { seat.tick(); frame(0, { session, getViewerPose: () => pose }); seat.collect(); return seat.doc.painted.at(-1).join(' '); };
    const wantDrawn = (text) => until(() => draw().includes(text), { timeoutMs: 3000 });
    const seat = open(`?role=seat&room=${roomId}&seat=1&debugComfort=1`, { xr });
    await seat.see(E.COPY.waitingLine);
    await until(() => seat.doc.body.textContent.includes('헤드셋 몰입 보기 켜기'));
    const staff = [...seat.doc.walk()].find((n) => n.nodeType === 1 && n.textContent === '준비 요원 전용: 헤드셋 몰입 보기 켜기');
    await until(() => { seat.tick(); return !staff.hidden; });
    staff.click();
    await until(() => frame);
    await wantDrawn('편안히 앉아 기다려 주세요');
    const slider = [...seat.doc.walk()].find((n) => n.nodeType === 1 && n.getAttribute('type') === 'range');
    slider.value = '40'; slider.dispatchEvent({ type: 'input' });
    await seat.see('40cm 덮임 0.50');
    for (const search of ['?role=seat', '?role=tv']) open(search).tick();
    await pages.at(-1).see('방 번호가 있는 대형 TV 링크로 열어 주세요');
    const ghost = open('?role=tv&room=RSNONE');
    await ghost.see('방 번호가 있는 대형 TV 링크로 열어 주세요');
    const tv = open(`?role=tv&room=${roomId}`);
    assert.ok(tv.doc.body.textContent.includes('서버와 연결하는 중입니다'));
    await tv.see(E.COPY.waitingLine);
    const everyone = (text) => Promise.all([seat.see(text), tv.see(text)]);

    // ── 1부, 휴식, 2부, 종료
    host.click('act-start');
    await host.see('1부 풍경 관람 중');
    await everyone(E.COURSES.hanok_spring.line);
    await wantDrawn('한옥 기와와');
    live.startedAtMs -= 230_000;
    await host.see('눈 휴식과 안부 확인');
    await everyone(E.COPY.restTitle);
    await wantDrawn(E.COPY.restTitle);
    await until(() => host.el('act-confirm').disabled === false);
    host.click('act-confirm');
    await host.see('안부 확인을 마쳤습니다');
    live.startedAtMs -= 30_000;
    await host.see('2부 풍경 관람 중');
    await everyone(E.COURSES.river_pavilion.line);
    await wantDrawn('거울처럼 고요하게');
    // 2부 도중 좌석 3이 붙으면 그 좌석만 기다리고, 진행자 화면이 지금 명단으로 다시 확인한다
    const late = open(`?role=seat&room=${roomId}&seat=3`);
    await late.see(E.COPY.restTitle);
    await host.see('새로 연결된 좌석 3번은 안부 확인 전이라 휴식 막으로 기다립니다');
    await host.see('좌석 3번이 새로 연결됐습니다. 착용 어르신 안부를 다시 확인해 주세요');
    seat.tick(); tv.tick();
    const veil = [...seat.doc.walk()].find((n) => n.nodeType === 1 && n.className.startsWith('veil'));
    assert.equal(veil.hidden, true); // 이미 확인한 좌석 1은 2부를 끊김 없이 본다
    host.click('act-confirm');
    await until(() => live.unconfirmedSeats.length === 0);
    await late.see(E.COURSES.river_pavilion.line);
    // 조용해진 기기는 스스로 보호막을 덮는다
    for (const p of [seat, tv]) p.skew = 6_000;
    seat.tick(); tv.tick();
    assert.ok(tv.doc.body.textContent.includes(E.COPY.lostTitle) && seat.doc.body.textContent.includes(E.COPY.lostTitle));
    assert.ok(draw().includes(E.COPY.lostTitle));
    for (const p of [seat, tv]) p.skew = 0;
    live.startedAtMs -= 220_000;
    await host.see('8분 소풍 끝');
    await everyone(E.COPY.endTitle);
    await wantDrawn(E.COPY.endTitle);

    // ── 질문지 집계: 기준 미달, 기준 통과, 불편 경보
    host.click('tab-survey');
    await host.see('이번 회차 참가 인원');
    host.click('sv-add-session');
    await host.see('누적 참가 인원 12명');
    // 참가 인원 저장 알림 뒤에 집계가 갱신된다. 기준 미달 화면을 확인한 뒤 응답을 넣는다.
    await host.see('합산해 판정합니다');
    await host.see('0장 / 전체 0장');
    for (let i = 0; i < 5; i++) app.survey.submit(withId(okCard));
    host.click('sv-shred');
    host.click('sv-add');
    await host.see('세 문항 모두 골라 주세요');
    const answer = (k, i) => host.click(`sv-${k}-${i}`);
    answer('answeredBefore60d', 0); answer('comfortAfter', 1); answer('discomfort', 0);
    host.click('sv-add');
    await host.see('6장 / 전체 6장');
    assert.ok(!host.doc.body.textContent.includes('합산해 판정합니다'));
    host.click('act-reset');
    await host.see('다음 조를 맞을 준비가 됐습니다. 안전 사전 점검을 다시 확인해 주세요');
    // 점검을 되돌리면 점검 칸이 열리고 시작 단추도 그 자리에서 잠긴다
    await host.see('모두 확인해야 소풍을 시작할 수 있습니다');
    assert.equal(host.el('act-start').disabled, true);
    host.click('tab-survey');
    await host.see('이번 회차 참가 인원');
    answer('answeredBefore60d', 0); answer('comfortAfter', 4); answer('discomfort', 2);
    host.click('sv-add');
    await host.see('불편 응답 1건, 즉시 멈춤 경보');
    await host.see('질문지 불편 응답으로 안전 잠금이 켜졌습니다');

    // ── 확인창이 열린 동안 Ctrl K는 명령창을 겹쳐 열지 않고, 열려 있던 명령창은 닫힌다
    const count = (cls) => [...host.doc.walk()].filter((n) => n.nodeType === 1 && n.className === cls).length;
    host.key({ key: 'k', ctrlKey: true });
    assert.equal(count('palette'), 1);
    host.click('act-clear');
    assert.deepEqual([count('palette'), count('ask')], [0, 1]);
    host.key({ key: 'k', ctrlKey: true });
    assert.deepEqual([count('palette'), count('ask')], [0, 1]);
    // 그사이 다른 화면이 잠금을 풀면 실패가 아니라 이미 풀렸다고 알린다
    assert.equal(app.safety.clear({ ...FLAGS, lockSeq: app.safety.lock.lockSeq }).ok, true);
    host.click('ask-ok');
    await host.see('안전 잠금이 이미 풀려 있습니다');
    host.key({ key: 'k', ctrlKey: true });
    assert.equal(count('palette'), 1);
    host.key({ key: 'Escape' });

    // ── 즉시 중단과 대기 복귀: 확인창 사이 새 잠금이 걸리면 되돌리지 않는다
    host.click('tab-safety');
    checkAll();
    host.click('act-start');
    await host.see('1부 풍경 관람 중');
    host.click('act-stop');
    await host.see('전체 즉시 중단됨');
    await everyone(E.COPY.stopTitle);
    await wantDrawn(E.COPY.stopTitle);
    const resuming = [];
    host.click('act-resume', resuming);
    app.safety.raise({ source: 'survey', reasons: ['discomfort:조금 있었다'] });
    host.click('ask-ok');
    await host.see('그사이 새 안전 잠금이 걸렸습니다');
    assert.equal(live.phase, 'halted');
    // 문구가 먼저 바뀌고 설문 집계가 돌아와야 진행자의 중복 클릭 방지가 풀린다.
    assert.equal(resuming.length, 1);
    await Promise.race([
      resuming[0],
      sleep(2000, null, { ref: false }).then(() => assert.fail('대기 복귀 처리 시간 초과')),
    ]);
    await until(() => { host.tick(); return host.el('act-resume').disabled === false; });
    host.click('act-resume');
    host.click('ask-ok');
    await host.see('착석과 안경 확인 대기');

    // ── 진행자 두절: 서버가 좌석과 TV를 덮고, 다시 이은 진행자에게 까닭을 보인다
    await until(() => { host.tick(); return host.el('act-start').disabled === false; });
    host.click('act-start');
    await host.see('1부 풍경 관람 중');
    host.skew = 6_000;
    await host.see('서버 연결이 끊어졌습니다');
    host.skew = 0;
    for (const s of host.sockets) s.close();
    await everyone(E.COPY.lostTitle);
    await until(() => { if (![...host.sockets].at(-1) || [...host.sockets].at(-1).readyState === WebSocket.CLOSED) host.flush(); host.tick(); return host.doc.body.textContent.includes('진행자 제어판 연결이 끊겨 모든 좌석을'); }, { timeoutMs: 4000 });

    // ── 없는 방 주소
    await open('?role=host&room=RSNONE&key=x').see('이 주소로는 방을 열 수 없습니다');
    assert.ok(hostKey);

    const texts = new Set();
    for (const p of pages) { p.collect(); for (const t of p.texts) texts.add(t); }
    assert.ok(texts.size > 100, String(texts.size));
    const all = [...texts].join('\n');
    // 점검 항목과 고지가 실제로 그려졌고, 빈 값이 글자로 찍히지 않았다
    for (const s of ['진행자 태블릿의 화면 자동 잠금을 껐고 충전 잔량을 확인했습니다', E.CREDIT_LINE, E.REQUIRED_MEDICAL_DISCLAIMER, '명령 찾기', '할 일을 찾아 Enter']) assert.ok(all.includes(s), s);
    assert.doesNotMatch(all, /undefined|NaN|\[object/);
    assert.deepEqual(medicalHits(texts), []);
  } finally {
    for (const p of pages) p.close();
    await app.close();
  }
});

test('r5 GA1: 같은 기기를 연결한 채 다음 회차로 넘어가면 접속 순번이 새로 나와 앞 회차의 안부 승인 재전송은 409, 새 명단으로만 승인된다', async () => {
  const { app, url, wsUrl } = await startServer({ now: () => 7_000_000 });
  const clients = [];
  try {
    const room = (await api(url, 'POST', '/api/rooms', {})).body;
    const open = async (query) => { const c = await connectWsClient(`${wsUrl}?room=${room.id}&${query}`); clients.push(c); return c; };
    const act = (action) => api(url, 'POST', `/api/rooms/${room.id}/action`, { actor: 'host', key: room.hostKey, action });
    const hostView = async () => (await api(url, 'GET', `/api/rooms/${room.id}/view?role=host&key=${room.hostKey}`)).body.view;
    await open(`role=host&key=${room.hostKey}`);
    await open('role=seat&seat=1');
    await open('role=seat&seat=2');
    const live = app.rooms.get(room.id).room;
    const toRest = async () => { live.startedAtMs -= 230_000; await until(async () => (await hostView()).phase === 'mid_rest'); };
    const rosterOf = async () => (await hostView()).seatRoster.map(({ seat, joinSeq }) => ({ seat, joinSeq }));

    // 1회차: 처음 붙은 순번 그대로 승인한다
    assert.equal((await act({ type: 'start_trip' })).status, 200);
    await toRest();
    const first = { type: 'confirm_mid_check', seats: await rosterOf() };
    assert.deepEqual(first.seats, [{ seat: 1, joinSeq: 1 }, { seat: 2, joinSeq: 2 }]);
    assert.equal((await act(first)).status, 200);
    live.startedAtMs -= E.TOTAL_PLAYBACK_MS;
    await until(async () => (await hostView()).phase === 'completed');

    // 2회차(다음 조): 연결은 그대로인데 순번이 새로 나와 1회차 승인 요청은 통하지 않는다
    assert.equal((await act({ type: 'reset_room' })).status, 200);
    const revBefore = live.rev;
    assert.equal((await act({ type: 'start_trip' })).status, 200);
    assert.ok(live.rev > revBefore, '새 명단이 진행자에게 방송된다');
    assert.deepEqual(await rosterOf(), [{ seat: 1, joinSeq: 3 }, { seat: 2, joinSeq: 4 }]);
    await toRest();
    const replay = await act(first);
    assert.deepEqual([replay.status, replay.body.error], [409, 'seats_changed']);
    assert.deepEqual([(await hostView()).midCheckConfirmed, live.midCheckConfirmedAtMs], [false, null]);
    const second = { type: 'confirm_mid_check', seats: await rosterOf() };
    assert.equal((await act(second)).status, 200);
    assert.equal((await hostView()).midCheckConfirmed, true);

    // 3회차(즉시 중단 뒤 대기 복귀): 1회차와 2회차 요청 모두 거절된다
    assert.equal((await act({ type: 'emergency_stop' })).status, 200);
    const v = await hostView();
    assert.equal((await act({ type: 'resume_room', ...FLAGS, lockSeq: v.safetyLock.lockSeq, haltSeq: live.haltSeq })).status, 200);
    assert.equal((await act({ type: 'start_trip' })).status, 200);
    assert.deepEqual(await rosterOf(), [{ seat: 1, joinSeq: 5 }, { seat: 2, joinSeq: 6 }]);
    await toRest();
    for (const old of [first, second]) assert.deepEqual([(await act(old)).status, (await act(old)).body.error], [409, 'seats_changed']);
    assert.equal(live.midCheckConfirmedAtMs, null);
    assert.equal((await act({ type: 'confirm_mid_check', seats: await rosterOf() })).status, 200);
    assert.equal((await hostView()).midCheckConfirmed, true);
  } finally {
    for (const c of clients) c.terminate();
    await app.close();
  }
});

test('r5 GA2: 구판 원문과 그 해시 줄이 함께 남은 파일을 옮기면 같은 카드는 한 장으로 합치고, 원문과 비솔트 해시는 디스크에서 사라진다', () => {
  const dir = tempDir('twin');
  const dataFile = path.join(dir, 'survey.sqlite');
  const day = E.dayKey(Date.now());
  const CARD = 'card-0001', CLASH = 'card-0002', TRIP = 'trip-0001', PHONE = '010-1234-5678', VALID = 'sub_validcardmarkerzz';
  const resp = (id, sub, comfort = '조금 편안해졌다') => `(${id}, '${day}', 'no', '${comfort}', '전혀 없었다', '${sub}')`;
  try {
    // 고유 색인이 없던 판: 같은 원문 두 줄, 같은 해시 두 줄도 남을 수 있다
    oldStoreFile(dataFile, ['DROP INDEX responses_submission; DROP INDEX sessions_submission;',
      `INSERT INTO responses VALUES ${[resp(1, CARD), resp(2, PHONE), resp(3, CARD), resp(4, CLASH), resp(5, sha256(CARD)), resp(6, sha256(PHONE)),
        resp(7, sha256(CLASH), '매우 편안해졌다'), resp(8, VALID), resp(9, sha256(VALID)), resp(10, sha256(VALID))].join(', ')};`,
      `INSERT INTO sessions VALUES (1, '${day}', 12, '${TRIP}'), (2, '${day}', 12, '${sha256(TRIP)}'), (3, '${day}', 12, '${TRIP}'), (4, '${day}', 12, '${sha256(TRIP)}');`].join('\n'));
    const hashed = [CARD, CLASH, TRIP, PHONE].map(sha256);
    assert.ok(fileHas(dir, PHONE).length > 0 && fileHas(dir, hashed[0]).length > 0, '이관 전에는 원문과 해시가 파일에 있다');
    const store = createRestSurveyStore({ dataFile });
    try {
      for (const plain of [CARD, CLASH, TRIP, PHONE, VALID, ...hashed]) assert.deepEqual(fileHas(dir, plain), [], plain);
      // 카드 다섯 종류(card-0001, 전화번호 꼴, card-0002 두 내용, 규격 번호)만 남고 참가자는 한 회차 12명뿐이다
      assert.equal(store.listResponses().length, 5);
      assert.equal(store.cumulativeParticipants(), 12);
      assert.deepEqual([store.submit({ ...okCard, submissionId: VALID }).status, store.submit({ ...okCard, submissionId: VALID }).body.deduplicated], [200, true]);
    } finally { store.close(); }
    for (const plain of [CARD, CLASH, TRIP, PHONE, VALID, ...hashed]) assert.deepEqual(fileHas(dir, plain), [], plain);
    const db = new DatabaseSync(dataFile);
    try {
      assert.deepEqual(db.prepare('SELECT id, submission_id AS s FROM responses ORDER BY id').all().map((r) => [r.id, r.s]), [
        [1, sha256('scrubbed:responses:1')], [2, sha256('scrubbed:responses:2')], [4, sha256('conflict:responses:4')],
        [7, sha256('scrubbed:responses:7')], [8, sha256(VALID)]]);
      assert.deepEqual(db.prepare('SELECT id, submission_id AS s FROM sessions ORDER BY id').all().map((r) => [r.id, r.s]), [[1, sha256('scrubbed:sessions:1')]]);
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
    } finally { db.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('r5 GA3: 시계를 전날로 고친 뒤 해제한 구판 파일도 불편 카드를 해제 완료로 되살리고, 해제 기록 없이 풀린 파일은 잠금을 되살린다', () => {
  const dir = tempDir('clock');
  const KST = 9 * 3_600_000;
  const atKst = (date, hour, minute = 0) => Date.UTC(2026, 11, date, hour, minute) - KST;
  const lockedAt = atKst(16, 0, 10), clearedAt = atKst(15, 23), noon = atKst(16, 12);
  const bad = (id, d) => `INSERT INTO responses VALUES (${id}, '${d}', 'no', '불편했다', '전혀 없었다', NULL);`;
  const good = (id, d) => `INSERT INTO responses VALUES (${id}, '${d}', 'no', '조금 편안해졌다', '전혀 없었다', NULL);`;
  const state = (f) => { const db = new DatabaseSync(f); try { return db.prepare('SELECT locked, cleared_response_id AS cleared, lock_seq AS seq FROM safety_state').get(); } finally { db.close(); } };
  try {
    assert.deepEqual([E.dayKey(lockedAt), E.dayKey(clearedAt)], ['2026-12-16', '2026-12-15']);
    const back = path.join(dir, 'back.sqlite');
    oldStoreFile(back, `${good(1, '2026-12-15')} ${bad(2, '2026-12-16')}
      INSERT INTO safety_state VALUES (1, 0, 'survey', '["comfortAfter:불편했다"]', ${lockedAt}, ${clearedAt}, 1, '["survey"]', 0);`);
    let store = createRestSurveyStore({ dataFile: back });
    try {
      let s = store.summary({ nowMs: noon });
      assert.deepEqual([s.safetyLock, s.immediateStopTriggered, s.discomfortAlertCount], [null, false, 1]);
      // 그 뒤 새 불편 카드가 오면 곧바로 다시 잠긴다
      assert.equal(store.submit(withId({ ...okCard, comfortAfter: '불편했다' }), noon).status, 201);
      s = store.summary({ nowMs: noon });
      assert.equal(s.immediateStopTriggered, true);
      assert.equal(s.safetyLock.lockSeq, 2);
    } finally { store.close(); }
    assert.deepEqual({ ...state(back) }, { locked: 1, cleared: 2, seq: 2 });

    // 해제 기록 없이 풀린 채로 깨진 파일: 불편 카드가 남아 있으면 잠금을 되살린다
    const broken = path.join(dir, 'broken.sqlite');
    oldStoreFile(broken, `${bad(1, '2026-12-16')} INSERT INTO safety_state VALUES (1, 0, 'host_stop', '["emergency_stop"]', ${lockedAt}, NULL, 0, '["host_stop"]', 0);`);
    store = createRestSurveyStore({ dataFile: broken });
    try {
      const s = store.summary({ nowMs: noon });
      assert.equal(s.immediateStopTriggered, true);
      assert.deepEqual([s.safetyLock.lockSeq, s.safetyLock.sources, s.safetyLock.reasons], [1, ['survey'], ['comfortAfter:불편했다']]);
      assert.equal(E.lockHasSurvey(s.safetyLock), true);
    } finally { store.close(); }
    // 불편 카드가 없으면 깨진 파일이어도 잠그지 않는다
    const calm = path.join(dir, 'calm.sqlite');
    oldStoreFile(calm, `${good(1, '2026-12-16')} INSERT INTO safety_state VALUES (1, 0, 'host_stop', '["emergency_stop"]', ${lockedAt}, NULL, 1, '["host_stop"]', 0);`);
    store = createRestSurveyStore({ dataFile: calm });
    try { const s = store.summary({ nowMs: noon }); assert.deepEqual([s.safetyLock, s.immediateStopTriggered], [null, false]); } finally { store.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('r6 GA1: 원문과 해시가 어떤 순서로 섞여 있어도 같은 내용은 한 줄로 합치고, 참가자는 13명과 12명 두 회차 25명만 센다', () => {
  const dir = tempDir('class');
  const day = E.dayKey(Date.now());
  const CARD = 'card-0001', TRIP = 'trip-0001', VALID = 'sub_validcardmarkerzz';
  const A = '조금 편안해졌다', B = '매우 편안해졌다';
  // 구판 번호로 1번 원문 13명, 2번 해시 12명, 3번 원문 12명, 4번 해시 12명
  const trips = [[TRIP, 13], [sha256(TRIP), 12], [TRIP, 12], [sha256(TRIP), 12]];
  // 번호마다 내용 A 원문, 내용 B 해시, 내용 B 원문, 내용 A 해시
  const cards = [CARD, VALID].flatMap((s) => [[s, A], [sha256(s), B], [s, B], [sha256(s), A]]);
  const build = (file, order) => {
    const lay = (list) => order(list).map((v, i) => [i + 1, ...v]);
    oldStoreFile(file, ['DROP INDEX responses_submission; DROP INDEX sessions_submission;',
      `INSERT INTO responses VALUES ${lay(cards).map(([id, s, c]) => `(${id}, '${day}', 'no', '${c}', '전혀 없었다', '${s}')`).join(', ')};`,
      `INSERT INTO sessions VALUES ${lay(trips).map(([id, s, n]) => `(${id}, '${day}', ${n}, '${s}')`).join(', ')};`].join('\n'));
  };
  const gone = [CARD, TRIP, VALID, sha256(CARD), sha256(TRIP)];
  const cases = [
    ['forward', (l) => [...l], {
      responses: [[1, sha256('scrubbed:responses:1')], [2, sha256('conflict:responses:2')], [5, sha256(VALID)], [6, sha256('conflict:responses:6')]],
      sessions: [[1, sha256('conflict:sessions:1')], [2, sha256('scrubbed:sessions:2')]] }],
    ['reverse', (l) => [...l].reverse(), {
      responses: [[1, sha256(VALID)], [2, sha256('conflict:responses:2')], [5, sha256('scrubbed:responses:5')], [6, sha256('conflict:responses:6')]],
      sessions: [[1, sha256('scrubbed:sessions:1')], [4, sha256('conflict:sessions:4')]] }],
  ];
  try {
    for (const [name, order, want] of cases) {
      const sub = mkdtempSync(path.join(dir, `${name}-`)); // 판마다 폴더를 따로 둔다
      const dataFile = path.join(sub, 'survey.sqlite');
      build(dataFile, order);
      assert.ok(fileHas(sub, CARD).length > 0 && fileHas(sub, sha256(TRIP)).length > 0, `${name}: 이관 전에는 원문과 해시가 파일에 있다`);
      const store = createRestSurveyStore({ dataFile });
      try {
        for (const plain of gone) assert.deepEqual(fileHas(sub, plain), [], `${name}: ${plain}`);
        assert.equal(store.cumulativeParticipants(), 25, name);
        // 번호 둘마다 내용 A와 B 두 장씩, 고유 내용 네 장만 남는다
        assert.equal(store.listResponses().length, 4, name);
        // 규격 번호는 대표 해시를 지켜, 대표 내용(먼저 들어온 A) 재전송은 한 번만 세고 다른 내용은 409로 알린다
        const again = store.submit({ ...okCard, comfortAfter: A, submissionId: VALID });
        assert.deepEqual([again.status, again.body.deduplicated], [200, true], name);
        assert.equal(store.submit({ ...okCard, comfortAfter: B, submissionId: VALID }).status, 409, name);
        assert.equal(store.submit({ ...okCard, comfortAfter: '평소와 비슷하다', submissionId: VALID }).status, 409, name);
        assert.equal(store.listResponses().length, 4, name);
      } finally { store.close(); }
      for (const plain of gone) assert.deepEqual(fileHas(sub, plain), [], `${name}: ${plain}`);
      const db = new DatabaseSync(dataFile);
      try {
        for (const table of ['responses', 'sessions']) {
          assert.deepEqual(db.prepare(`SELECT id, submission_id AS s FROM ${table} ORDER BY id`).all().map((r) => [r.id, r.s]), want[table], `${name} ${table}`);
        }
      } finally { db.close(); }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ═════ 무인터넷 LAN HTTPS/WSS 5대 현장 리허설 도구(좌석 4 + 대형 TV 1 + 진행자 1)
test('LAN 리허설: 6개 WSS 연결로 225초 휴식, 승인 전 자동 개방 차단, 480초 종료, 200ms 즉시 중단, 5초 두절 보호막, 개인정보 400', async () => {
  const { runRestTripLanRehearsal, EMERGENCY_LIMIT_MS } = await import('../experiences/exp-rest-trip/lan-rehearsal.mjs');
  assert.equal(EMERGENCY_LIMIT_MS, 200);
  const r = await runRestTripLanRehearsal({ host: '127.0.0.1' });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.product, 'exp-rest-trip');
  assert.equal(r.simulationOk, true, JSON.stringify(Object.entries(r.checks).filter(([, c]) => !c.ok)));
  assert.equal(r.ok, true);
  assert.equal(r.hardwareGatePassed, false);
  assert.equal(r.deviceVerified, false);
  assert.equal(r.connections, 6);
  assert.equal(r.measurementScope, 'single_host_loopback');
  assert.ok(r.sanIps.includes('127.0.0.1'));
  assert.ok(typeof r.maxStopLatencyMs === 'number' && r.maxStopLatencyMs <= 200, String(r.maxStopLatencyMs));
  const c = r.checks;
  for (const k of ['certSan', 'httpsPage', 'connections', 'startTrip', 'midRestFrom225s', 'midRestHeldUntilHostCheck', 'hostCheckOpensScene2',
    'hardEndAt480s', 'emergencyStop', 'hostHeartbeatLostVeil', 'surveyPrivacyReject', 'untrustedRejected']) assert.equal(c[k]?.ok, true, k);
  assert.deepEqual([c.midRestFrom225s.atMs, c.midRestFrom225s.reached], [225_000, 5]);
  assert.equal(c.midRestHeldUntilHostCheck.atMs, 260_000);
  assert.ok(c.midRestHeldUntilHostCheck.screens.every((s) => s.phase === 'mid_rest'));
  assert.deepEqual(c.hostCheckOpensScene2.rosterSeats, [1, 2, 3, 4]);
  assert.deepEqual([c.hardEndAt480s.atMs, c.hardEndAt480s.reached], [480_000, 6]);
  assert.equal(c.emergencyStop.reached, 5);
  assert.ok(c.emergencyStop.arrivals.every((a) => a.eventMs <= 200 && a.haltedMs <= 200));
  assert.ok(c.hostHeartbeatLostVeil.silenceMs >= 5_000);
  assert.equal(c.hostHeartbeatLostVeil.reached, 5);
  assert.deepEqual([c.surveyPrivacyReject.status, c.surveyPrivacyReject.error], [400, 'forbidden_field']);
  assert.ok(c.surveyPrivacyReject.fields.includes('phone'));
  assert.deepEqual([c.untrustedRejected.https, c.untrustedRejected.wss], [true, true]);
});

test('LAN 리허설: 실기 관문을 요구하면 시뮬레이션이 통과해도 ok false, CLI는 종료 코드 1', async () => {
  const { runRestTripLanRehearsal } = await import('../experiences/exp-rest-trip/lan-rehearsal.mjs');
  const r = await runRestTripLanRehearsal({ requireHardware: true });
  assert.equal(r.simulationOk, true);
  assert.equal(r.requireHardware, true);
  assert.equal(r.hardwareGatePassed, false);
  assert.equal(r.ok, false);
  assert.equal(r.blockedReason, 'hardware_evidence_missing');
  assert.match(r.hardwareGateNote, /Quest 3 실기 5대/);
  const { code, stdout } = await new Promise((resolve) => {
    execFile(process.execPath, [path.join(EXP, 'lan-rehearsal.mjs'), '--require-hardware'], { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 },
      (err, out) => resolve({ code: err ? err.code : 0, stdout: out }));
  });
  assert.equal(code, 1);
  const card = JSON.parse(stdout);
  assert.deepEqual([card.product, card.ok, card.simulationOk, card.hardwareGatePassed, card.connections], ['exp-rest-trip', false, true, false, 6]);
  const bad = await new Promise((resolve) => {
    execFile(process.execPath, [path.join(EXP, 'lan-rehearsal.mjs'), '--json-out'], { timeout: 15_000 }, (err) => resolve(err ? err.code : 0));
  });
  assert.equal(bad, 2);
});

test('LAN 리허설 회귀: 원시값 200ms 상한 판정, 직접 실행 경로 판정, 빈 인자 종료 코드 2', async () => {
  const L = await import('../experiences/exp-rest-trip/lan-rehearsal.mjs');
  assert.equal(L.isWithinStopLimit(200.04), false);
  assert.equal(L.isWithinStopLimit(200), true);
  assert.equal(L.isWithinStopLimit(null), false);
  assert.equal(L.ceil1(200.04), 200.1);
  const file = path.join(EXP, 'lan-rehearsal.mjs');
  assert.equal(L.isSameModulePath(file, file), true);
  assert.equal(L.isSameModulePath(path.join(EXP, 'src', '..', 'lan-rehearsal.mjs'), file), true);
  assert.equal(L.isSameModulePath(path.join(EXP, 'server.mjs'), file), false);
  assert.equal(L.isSameModulePath(undefined, file), false);
  assert.equal(L.isSameModulePath('C:\\Work\\SYNK\\lan-rehearsal.mjs', 'c:\\work\\synk\\lan-rehearsal.mjs', 'win32'), true);
  assert.equal(L.isSameModulePath('/a/B.mjs', '/a/b.mjs', 'linux'), false);
  const { mkdtempSync, symlinkSync, rmSync } = await import('node:fs');
  const os = await import('node:os');
  const dir = mkdtempSync(path.join(os.tmpdir(), 'rtp-ln-'));
  try {
    const link = path.join(dir, 'rehearsal-link.mjs');
    let linked = true;
    try { symlinkSync(file, link); } catch { linked = false; }
    if (linked) assert.equal(L.isSameModulePath(link, file), true, '심볼릭 링크도 같은 모듈');
  } finally { rmSync(dir, { recursive: true, force: true }); }
  for (const argv of [['--host', ''], ['--json-out', ''], ['--json-out', '  '], ['--ips', '']]) {
    assert.throws(() => L.parseRehearsalArgs(argv), /비어 있습니다/, JSON.stringify(argv));
  }
  for (const args of [['--host', ''], ['--json-out', '']]) {
    const code = await new Promise((resolve) => {
      execFile(process.execPath, [file, ...args], { timeout: 15_000 }, (err) => resolve(err ? err.code : 0));
    });
    assert.equal(code, 2, JSON.stringify(args));
  }
});

test('LAN 리허설 회귀: 225초 휴식과 480초 종료 직전에는 전원 앞 단계를 유지하고 경계에서 넘어간다', async () => {
  const { runRestTripLanRehearsal, MID_REST_BEFORE_MS, HARD_END_BEFORE_MS } = await import('../experiences/exp-rest-trip/lan-rehearsal.mjs');
  assert.deepEqual([MID_REST_BEFORE_MS, HARD_END_BEFORE_MS], [224_000, 478_000]);
  const r = await runRestTripLanRehearsal({ host: '127.0.0.1' });
  assert.equal(r.error, undefined, r.error);
  const { midRestFrom225s: rest, hardEndAt480s: end } = r.checks;
  assert.equal(rest.beforeOk, true, JSON.stringify(rest.before));
  assert.equal(rest.beforeAtMs, 224_000);
  assert.equal(rest.before.length, 5);
  assert.ok(rest.before.every((s) => s.phase === 'scene1'));
  assert.equal(rest.ok, true);
  assert.equal(end.beforeOk, true, JSON.stringify(end.before));
  assert.equal(end.beforeAtMs, 478_000);
  assert.equal(end.before.length, 5);
  assert.ok(end.before.every((s) => s.phase === 'scene2'));
  assert.equal(end.ok, true);
});
