// 숨을 이끄는 셈(lib/breath.mjs)에 여러 손을 흉내 내어 물려 본다. 화면 없이 node에서 돈다: node --test 숨.test.mjs
//   손이 먼저 가고 물이 따라오나, 한 번에 10분의 1보다 많이 늘리지 않나, 손과 거꾸로 가지 않나, 날숨에서 끝나나
import test from 'node:test';
import assert from 'node:assert/strict';
import { Breath, GOAL, STEP } from '../../시안/lib/breath.mjs';

const DT = 1 / 60, TILT = 0.17;                             // 손이 오가는 폭(라디안). 10도쯤이다
/** 손 하나를 끝까지 돌린다. hand(t, 숨, 상태)는 지금 가려는 쪽(1 몸 쪽, -1 바깥)과 가는 데 걸리는 초를 준다. 두 쪽 사이는 사람의 팔처럼 부드럽게 오간다 */
function play({ hand, side = false, tremor = 0.0024, most = 200, seed = 3 }) {
  const b = new Breath(), s = { from: 0, to: 0, at: 0, took: 1, dir: 0, p: 0 }, log = [], lag = []; let t = 0, against = 0, moved = 0, r = seed;
  const noise = () => { r = (r * 16807) % 2147483647; return r / 2147483647 - 0.5; }; let wob = 0, wob2 = 0;
  while (t < most && b.step !== 'over') {
    t += DT; const [dir, took] = hand(t, b, s);
    if (dir && dir !== s.dir) Object.assign(s, { from: s.p, to: dir > 0 ? TILT : 0, at: t, took, dir });
    const k = Math.min(1, (t - s.at) / s.took); s.p = s.from + (s.to - s.from) * (0.5 - 0.5 * Math.cos(Math.PI * k));
    wob += (noise() * tremor * 9 - wob) * 0.12; wob2 += (noise() * tremor * 9 - wob2) * 0.12;
    const going = k < 1 && s.dir, news = side ? b.read(s.p + wob, wob2, DT) : b.read(wob2, -s.p + wob, DT);
    if (news) { log.push({ t, ...news }); if (news.by === 'hand' && s.dir) lag.push(t - s.at); }
    if (going && b.step === 'lead' && k > 0.15) { moved += DT; if ((s.dir > 0) !== b.rising) against += DT; }
  }
  return { b, t, log, lag: lag.sort((a, b) => a - b)[lag.length >> 1] ?? 0, against: moved ? against / moved : 0, whole: b.list.map((h) => h.inn + h.out) };
}
/** 처음에는 제 숨으로 두 번 기울이고, 그다음에는 물이 돌아서는 소리를 듣고 조금 뒤에 따라 돌아선다 */
const follower = ({ inn = 2.1, out = 2.6, wait = 0.45, ahead = 0 } = {}) => {
  let turn = 1.2, dir = 0, heard = null, seen = -1;
  return (t, b, s) => {
    if (b.step !== 'lead') { if (t > turn) { dir = dir > 0 ? -1 : 1; turn = t + (dir > 0 ? inn : out); } return [dir, dir > 0 ? inn * 0.92 : out * 0.92]; }
    const key = b.list.length * 2 + (b.rising ? 0 : 1);
    if (key !== seen) { seen = key; heard = t + wait; }
    if (ahead && b.u > b.len * (1 - ahead)) dir = b.rising ? -1 : 1;
    else if (heard !== null && t > heard) { dir = b.rising ? 1 : -1; heard = null; }
    return [dir, Math.max(1.2, b.len * 0.75)];
  };
};
/** 물을 듣지 않고 제 빠르기로만 오가는 손 */
const alone = (inn, out, rest = 1.2) => (t) => { const u = (t - rest) % (inn + out); return t < rest ? [0, 1] : u < inn ? [1, inn * 0.95] : [-1, out * 0.95]; };
const steps = (whole) => whole.slice(1).map((v, i) => v / whole[i]);

test('따라오는 손: 지금 숨에서 출발해 10분의 1씩 길어지고 날숨에서 끝난다', () => {
  const { b, t, whole, against } = play({ hand: follower() });
  assert.equal(b.step, 'over'); assert.ok(t > 95 && t < 135, `걸린 시간 ${t.toFixed(0)}초`);
  assert.ok(Math.abs(b.natural.inn + b.natural.out - 4.7) < 0.5, `읽은 숨 ${(b.natural.inn + b.natural.out).toFixed(2)}초`);
  assert.ok(Math.max(...steps(whole.slice(1))) < STEP + 0.03, `한 번에 늘어난 가장 큰 몫 ${Math.max(...steps(whole.slice(1))).toFixed(3)}`);
  assert.ok(Math.abs(whole.at(-1) - GOAL.inn - GOAL.out) < 0.4, `마지막 숨 ${whole.at(-1).toFixed(1)}초`);
  assert.ok(against < 0.12, `손과 거꾸로 간 몫 ${against.toFixed(2)}`); assert.ok(b.together, `함께 돌아선 몫 ${b.joined}/${b.turns}`);
});
test('옆으로 기울여도 똑같이 읽는다', () => {
  const { b, against } = play({ hand: follower(), side: true });
  assert.ok(Math.abs(b.natural.inn + b.natural.out - 4.7) < 0.5); assert.ok(b.together && against < 0.12, `${b.joined}/${b.turns} ${against.toFixed(2)}`); assert.ok(Math.abs(b.swing.ax) > 0.95);
});
test('먼저 돌아서는 손을 기다리게 하지 않는다', () => {
  const { b, against, whole } = play({ hand: follower({ ahead: 0.25 }) });
  assert.equal(b.step, 'over'); assert.ok(against < 0.12, `손과 거꾸로 간 몫 ${against.toFixed(2)}`); assert.ok(whole.at(-1) < GOAL.inn + GOAL.out - 1, `더 재촉하지 않고 머문 숨 ${whole.at(-1).toFixed(1)}초`);
});
test('제 빠르기로만 가는 손이면 물이 그 손에 맞춘다', () => {
  for (const [inn, out] of [[1.6, 2.0], [2.2, 2.8], [3, 4]]) {
    const { b, against } = play({ hand: alone(inn, out) });
    assert.equal(b.step, 'over'); assert.ok(against < 0.15, `${inn}/${out}: 거꾸로 간 몫 ${against.toFixed(2)}`); assert.ok(b.together);
  }
});
test('원래 숨이 느린 사람의 숨을 줄이지 않는다', () => {
  const { b, whole } = play({ hand: follower({ inn: 5, out: 7.5 }), most: 260 });
  assert.equal(b.step, 'over'); assert.ok(Math.min(...whole.slice(2)) > 11.2, whole.map((v) => v.toFixed(1)).join(' '));
});
test('가만히 듣기만 해도 물이 먼저 이끌고 끝난다. 읽은 숨이 없으니 늘었다고 말하지 않는다', () => {
  const { b, t, log } = play({ hand: () => [0, 1], tremor: 0.004 });
  assert.equal(b.step, 'over'); assert.ok(log[0].t > 8.5 && log[0].t < 9.5 && log[0].by === 'water'); assert.ok(t < 130); assert.equal(b.grew, null); assert.ok(!b.together); assert.ok(log.every((l) => l.over || l.by === 'water'));
});
test('장난치듯 빠르게 흔드는 손은 숨으로 읽지 않는다', () => {
  const { b } = play({ hand: (t) => (t < 14 ? [Math.floor(t / 0.45) % 2 ? 1 : -1, 0.4] : [0, 1]) });
  assert.equal(b.step, 'over'); assert.ok(!b.natural || b.natural.inn + b.natural.out > 1.8);
});
test('도중에 손을 멈춰도 물은 이어서 이끈다', () => {
  const f = follower(); const { b, t } = play({ hand: (t, b, s) => (t < 40 ? f(t, b, s) : [0, 1]) });
  assert.equal(b.step, 'over'); assert.ok(t < 140); assert.ok(b.n >= 11, `${b.n}번`);
});
test('느낌: 손마다 숨이 어떻게 흘러갔나', () => {
  for (const [name, hand] of [['따라옴', follower()], ['늦게 따라옴', follower({ wait: 1.3 })], ['먼저 돎', follower({ ahead: 0.25 })], ['제 빠르기', alone(2.2, 2.8)], ['느린 제 빠르기', alone(4.5, 6)], ['장난으로 두 번, 그다음 느리게', (t) => (t < 4.4 ? [Math.floor(t / 1.1) % 2 ? -1 : 1, 1] : alone(3.2, 4.4, 4.4)(t))]]) {
    const { t, whole, against, b, lag } = play({ hand }); console.log(`${name}: ${t.toFixed(0)}초, 숨 ${whole.map((v) => v.toFixed(1)).join(' ')}, 거꾸로 ${(against * 100).toFixed(0)}%, 함께 ${b.joined}/${b.turns}, 손이 돌고 물이 돌기까지 ${lag.toFixed(2)}초`);
  }
});
