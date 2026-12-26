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
/** 기운 각도(옆, 몸 쪽. 도)를 그대로 넣는다. turns는 [때, 누가, 들숨인가]다 */
const tilts = (pose, sec) => { const b = new Breath(), turns = []; for (let t = 0; t < sec && b.step !== 'over'; t += DT) { const [x, y] = pose(t).map((d) => d * Math.PI / 180), e = b.read(x, -y, DT); if (e) turns.push([+t.toFixed(1), e.by, e.rising]); } return { b, turns }; };
/** inn초 동안 갔다가 out초 동안 되돌아오기를 되풀이한다(0~1) */
const there = (t, inn, out) => { const u = t % (inn + out), e = (k) => 0.5 - 0.5 * Math.cos(Math.PI * k); return t < 0 ? 0 : u < inn ? e(u / inn) : 1 - e((u - inn) / out); };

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
test('장난치듯 빠르게 흔드는 손은 숨으로 읽지 않는다. 여러 번을 모아 긴 숨 하나로 치지도 않는다', () => {
  for (const half of [0.35, 0.45, 0.6]) {
    const { b, log } = play({ hand: (t) => (t < 40 ? [Math.floor(t / half) % 2 ? 1 : -1, half * 0.9] : [0, 1]) });
    assert.equal(b.step, 'over'); assert.equal(b.natural, null, `${half}초마다: ${JSON.stringify(b.natural)}`); assert.equal(b.grew, null); assert.ok(log.length < 40, `갈린 숨 ${log.length}번`);
  }
});
test('그릇의 물을 찰랑이며 노는 손에서는 글이 깜빡이지 않고, 숨을 쉬기 시작하면 바로 함께 간다', () => {
  for (const half of [0.5, 0.6, 0.65, 0.7, 0.75, 0.8]) for (const wide of [0.12, 0.25]) for (const [inn, out] of [[1.8, 2.3], [3, 4]]) {
    const b = new Breath(), end = Math.ceil(3 / half) * 2 * half, round = (k) => 0.5 - 0.5 * Math.cos(Math.PI * k); let news = 0, off = 0, all = 0;
    for (let t = 0; t < end + 20; t += DT) {
      const u = (t - end) % (inn + out), p = wide * (t < end ? round(t / half) : u < inn ? round(u / inn) : 1 - round((u - inn) / out)), e = b.read(0, -p, DT);
      if (t < end) news += e ? 1 : 0; else { all++; if (b.rising !== u < inn) off++; }
    }
    assert.ok(news <= 2, `한 획 ${half}초, 폭 ${wide}: 노는 ${end.toFixed(0)}초 동안 글이 ${news}번 바뀌었다`);
    assert.ok(off / all < 0.25, `한 획 ${half}초, 폭 ${wide}, ${inn}/${out}초 숨: 숨을 시작한 뒤 어긋난 몫 ${(off / all).toFixed(2)}`);
    assert.ok(b.natural && b.natural.inn + b.natural.out > (inn + out) * 0.6, `읽은 숨 ${JSON.stringify(b.natural)}`);
  }
});
test('가고 오는 빠르기가 다른 놀이도 놀이로 본다. 12초를 놀면 물이 먼저 이끈다', () => {
  for (const [inn, out] of [[0.4, 1.1], [0.55, 1.05], [0.8, 0.95], [1, 0.7], [1.1, 0.55]]) {
    const { b, turns } = tilts((t) => [0, 10 * there(t - 1, inn, out)], 16);
    assert.ok(b.step === 'lead' && turns.some(([, by]) => by === 'water') && turns.length <= 5, `${inn}/${out}초: ${b.step} ${turns.join(' | ')}`);
  }
});
test('옆으로만 조금 기울이는 손도 처음 기울인 쪽이 들숨이다', () => {
  for (const [deg, inn, out] of [[3.2, 2, 3], [3.5, 4, 6], [8, 4, 5]]) for (const side of [1, -1]) {
    const { b, turns } = tilts((t) => [side * deg * there(t, inn, out), 0], 2 * (inn + out) + 3), [at, by, rising] = turns[0] || [];
    assert.ok(by === 'hand' && rising && at < inn && b.natural, `옆으로 ${side * deg}도, ${inn}/${out}초: ${turns.join(' | ')}`);
  }
});
test('크게 쉬다가 멈춘 손이 작게 흔들리는 것은 숨이 아니다. 끝에 길어졌다고 말하지 않는다', () => {
  for (const [deg, sec] of [[1.5, 9], [2.3, 10.5], [2.3, 3]]) {
    const { b } = tilts((t) => [0, t < 16 ? 10 * there(t, 2, 2) : deg * there(t - 16, sec / 2, sec / 2)], 200), g = b.grew;
    assert.ok(b.step === 'over' && !(b.together && g && g.to > g.from * 1.15), `${deg}도, ${sec}초: ${b.joined}/${b.turns} ${JSON.stringify(g)}`);
  }
});
test('느리게 시작한 아주 느린 숨도 두 번까지는 손을 읽는다', () => {
  for (const [start, inn, out] of [[6, 6, 10], [4, 7, 11], [1, 6, 10]]) {
    const { b, turns } = tilts((t) => [0, 10 * there(t - start, inn, out)], start + 2 * (inn + out) + 3);
    assert.ok(b.n >= 2 && turns.slice(0, 4).every(([, by]) => by === 'hand'), `${start}초 뒤 ${inn}/${out}초: ${b.n}번 ${turns.join(' | ')}`);
  }
});
test('처음에 까딱이며 놀았어도, 길어졌다는 말은 제 숨으로 돌아온 뒤의 숨부터 센다', () => {
  for (const half of [0.9, 1.0, 1.2]) for (const n of [4, 6]) {
    const own = follower({ inn: 2.2, out: 2.8 }); let calm = null;
    const { b } = play({ hand: (t, now, s) => {
      if (t < 1 + n * half) return [t < 1 ? 0 : Math.floor((t - 1) / half) % 2 ? -1 : 1, half * 0.95];
      calm ??= t; if (t < calm + 15) { const u = (t - calm) % 5; return u < 2.2 ? [1, 2.1] : [-1, 2.7]; }
      return own(t, now, s);
    } });
    assert.ok(b.grew && b.grew.from > 4.4 && b.grew.from < 5.8, `한 획 ${half}초로 ${n}번 논 뒤: ${JSON.stringify(b.grew)}`);
  }
  const { b } = play({ hand: follower() }); assert.ok(Math.abs(b.grew.from - 4.7) < 0.3, `놀지 않고 따라온 손은 처음 읽은 숨부터 센다: ${JSON.stringify(b.grew)}`);
});
test('처음에 크게 기울이고 그 뒤로 작게 기울여도 숨을 읽어 끝까지 간다', () => {
  for (const [large, small] of [[0.32, 0.06], [0.40, 0.06], [0.50, 0.08]]) {
    const b = new Breath(); let t = 0;
    for (; t < 180 && b.step !== 'over'; t += DT) b.read(0, t < 4 ? large * (Math.cos(Math.PI * t / 2) - 1) / 2 : small * (Math.cos(Math.PI * (t - 4) / 3) - 1) / 2, DT);
    assert.equal(b.step, 'over', `${large} 뒤 ${small}`); assert.ok(b.natural && b.natural.inn + b.natural.out > 5 && b.natural.inn + b.natural.out < 13, JSON.stringify(b.natural)); assert.ok(b.together, `${b.joined}/${b.turns}`);
  }
});
test('조금 먼저 돌아선 손에게도 방금 쉰 숨의 10분의 1보다 많이 늘리지 않는다', () => {
  for (const early of [0.02, 0.05, 0.1, 0.12]) {
    const { b, whole } = play({ hand: follower({ ahead: early }) });
    assert.equal(b.step, 'over'); assert.ok(Math.max(...steps(whole.slice(1))) < STEP + 0.03, `${early}: ${Math.max(...steps(whole.slice(1))).toFixed(3)}`);
  }
});
test('바깥으로 먼저 민 손이라도 몸 쪽으로 당기는 것이 들숨이다', () => {
  const b = new Breath(), log = [];      // 바깥으로 살짝 밀었다가(1초) 권한 대로 몸 쪽으로 당기고 되돌린다
  for (let t = 0; t < 14; t += DT) { const u = t - 2, y = t < 1 ? 0 : t < 2 ? 0.05 * (1 - Math.cos(Math.PI * (t - 1))) / 2 : 0.05 * Math.max(0, 1 - u) - 0.15 * (0.5 - 0.5 * Math.cos(2 * Math.PI * u / 5)); const news = b.read(0, y, DT); if (news) log.push([+t.toFixed(1), news.rising]); }
  assert.ok(log[0][1] && log[0][0] > 1.9 && log[0][0] < 3.2, JSON.stringify(log)); assert.ok(!log[1][1] && log[1][0] > 4.2 && log[1][0] < 5.6, JSON.stringify(log));
});
test('소리 단추를 누르러 옆 위로 다녀온 마우스라도, 그다음에 몸 쪽으로 당기면 들숨이다', () => {
  const b = new Breath(), path = [[0, 0.03, 0], [0.9, 0.27, 0.13], [1.6, 0, 0], [2.0, 0.27, 0.13], [2.9, 0, 0.01], [3.6, 0, 0.01], [6.0, 0, -0.11], [8.7, 0, 0.01], [11.1, 0, -0.11], [13.8, 0, 0.01]], said = []; b.swing.across = false;      // [초, 옆, 앞뒤]. 마우스와 손끝은 앞뒤만 읽는다
  for (let t = 0; t < 13.8; t += DT) {
    const i = path.findIndex(([at]) => at > t), [t0, x0, y0] = path[i - 1], [t1, x1, y1] = path[i], k = 0.5 - 0.5 * Math.cos(Math.PI * (t - t0) / (t1 - t0));
    b.read(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, DT); if (i > 5 && (t - t0) / (t1 - t0) > 0.7 && said.length < i - 5) said.push(b.rising);
  }
  assert.deepEqual(said, [true, false, true, false]);
});
test('숨을 따라 기울이지 않고 들고만 있는 손의 흔들림을 숨이라고 말하지 않는다', () => {
  let told = 0, all = 0;                                     // 팔이 천천히 흔들리는 만큼(0.3도에서 1.6도)만 움직인다
  for (const drift of [0.3, 0.6, 1, 1.6]) for (const hz of [0.05, 0.12, 0.25]) for (let seed = 1; seed <= 12; seed++) {
    const b = new Breath(), a = 1 - Math.exp(-2 * Math.PI * hz * DT), g = (drift / 57.3) * Math.sqrt(12 * (2 - a) / a); let r = seed * 77, x = 0, y = 0;
    const noise = () => { r = (r * 16807) % 2147483647; return r / 2147483647 - 0.5; };
    for (let t = 0; t < 200 && b.step !== 'over'; t += DT) { x += (noise() * g - x) * a; y += (noise() * g - y) * a; b.read(x, y, DT); }
    assert.equal(b.step, 'over'); all++; told += b.together && b.grew && b.grew.to > b.grew.from * 1.15 ? 1 : 0;
  }
  assert.ok(told <= all * 0.02, `${told}/${all}`);
});
test('느린 숨으로 가는 동안 손이 조금 떨려도 한창인 숨을 끊지 않는다', () => {
  for (const [inn, out] of [[2.1, 2.6], [4, 5]]) for (const wobble of [0.004, 0.0085]) for (const hz of [0.25, 0.5, 0.9]) {
    const f = follower({ inn, out }); let clock = 0, least = 1;
    const b = new Breath(), s = { p: 0, from: 0, to: 0, at: 0, took: 1, dir: 0 };
    for (; clock < 260 && b.step !== 'over'; clock += DT) {
      const [dir, took] = f(clock, b, s); if (dir && dir !== s.dir) Object.assign(s, { from: s.p, to: dir > 0 ? TILT : 0, at: clock, took, dir });
      s.p = s.from + (s.to - s.from) * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, (clock - s.at) / s.took))); const w = wobble * Math.sin(2 * Math.PI * hz * clock) + 0.4 * wobble * Math.sin(2 * Math.PI * hz * 2.3 * clock);
      const { u, len, step } = b, news = b.read(w * 0.5, -s.p + w, DT); if (news && step === 'lead') least = Math.min(least, (u - (news.by === 'hand' ? b.u : 0)) / len);
    }
    assert.ok(b.together && least > 0.75, `${inn}/${out} 떨림 ${wobble} ${hz}: 가장 짧게 끊긴 숨이 어림의 ${least.toFixed(2)}, 함께 ${b.joined}/${b.turns}`);
  }
});
test('한 번만 당기거나 한 번만 다녀오고 멈춘 손에게도, 물은 짧은 숨에서 출발해 10분의 1씩 늘린다', () => {
  for (const hand of [(t) => 0.17 * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t - 1) / 2))), (t) => (t < 1 || t > 6 ? 0 : 0.17 * (0.5 - 0.5 * Math.cos(2 * Math.PI * (t - 1) / 5)))]) {
    const b = new Breath(), len = []; for (let t = 0; t < 200 && b.step !== 'over'; t += DT) { const news = b.read(0, -hand(t), DT); if (news && !news.over && b.step === 'lead') len.push(b.len); }
    assert.equal(b.step, 'over'); assert.ok(len[0] < 2.6 && len[1] < 2.6, len.map((v) => v.toFixed(1)).join(' ')); for (let i = 2; i < len.length; i++) assert.ok(len[i] <= len[i - 2] * STEP + 0.02, `${i}: ${len[i - 2].toFixed(2)} → ${len[i].toFixed(2)}`); assert.equal(b.grew, null);
  }
});
test('도중에 손을 멈춰도 물은 이어서 이끈다', () => {
  const f = follower(); const { b, t } = play({ hand: (t, b, s) => (t < 40 ? f(t, b, s) : [0, 1]) });
  assert.equal(b.step, 'over'); assert.ok(t < 140); assert.ok(b.n >= 11, `${b.n}번`); assert.equal(b.grew, null, '끝의 숨은 물이 혼자 쉰 것이다. 길어졌다고 말하지 않는다');
});
test('느낌: 손마다 숨이 어떻게 흘러갔나', () => {
  for (const [name, hand] of [['따라옴', follower()], ['늦게 따라옴', follower({ wait: 1.3 })], ['먼저 돎', follower({ ahead: 0.25 })], ['제 빠르기', alone(2.2, 2.8)], ['느린 제 빠르기', alone(4.5, 6)], ['장난으로 두 번, 그다음 느리게', (t) => (t < 4.4 ? [Math.floor(t / 1.1) % 2 ? -1 : 1, 1] : alone(3.2, 4.4, 4.4)(t))]]) {
    const { t, whole, against, b, lag } = play({ hand }); console.log(`${name}: ${t.toFixed(0)}초, 숨 ${whole.map((v) => v.toFixed(1)).join(' ')}, 거꾸로 ${(against * 100).toFixed(0)}%, 함께 ${b.joined}/${b.turns}, 손이 돌고 물이 돌기까지 ${lag.toFixed(2)}초`);
  }
});
