// 말이 켜는 길: 말을 모르면 이길 수 없는지, 앱에 돌려주는 결과가 약속대로인지, 함께 달리는 친구들이 길을 막지 않는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const HOME = new URL('../experiences/synk-rally/', import.meta.url), at = (f) => import(new URL(f, HOME)), json = (f) => JSON.parse(readFileSync(new URL(f, HOME), 'utf8'));
const { buildLap, BAR, HALF, SIGHT } = await at('road.mjs'), { plan, RUNGS, forkTo } = await at('calls.mjs'), { run, robot } = await at('robots.mjs'), { start, step, share, HAND, TICK } = await at('sim.mjs');
const { rivals, press, CREW } = await at('rivals.mjs'), { lines, wordAt } = await at('say.mjs'), { WORDS, help, keysOf, learn } = await at('words.mjs'), { coach } = await at('coach.mjs'), { input } = await at('input.mjs'), felt = await at('skin.mjs');
const lap = (seed, rung) => buildLap(plan({ seed, rung })), voice = json('assets/voice.json'), NEED = [0, 0.95, 0.66, 0.36], one = (id, rung = 0) => buildLap([{ zone: 'namsan', call: RUNGS[rung].find((c) => c.id === id) }]);
/** 게임과 똑같은 목소리의 때로 판을 편다 */
const deal = (l, o = {}) => { const take = felt.taker(voice); return start(l, { heard: (c, p, g) => felt.heard({ vm: voice }, take, c, p, g), ...o }); };
/** 끝까지 손(move)을 움직이고 말의 기록을 돌려준다. each에는 한 걸음마다 화면에 보일 도움을 준다 */
const play = (g, C, move, each = () => {}) => { while (!g.done && g.t < 60) { step(g, move(g)); each(C.step(g, g.events)); } return C.log; };
/** 답할 수 있게 된 뒤 wait초에 움직이는 손 */
const after = (g, i, wait) => !!g.result[i].open && g.t > g.result[i].open + wait;

for (const rung of [0, 1, 2]) test(`${rung}단: 말을 모르는 로봇은 아는 로봇의 절반도 못 켠다`, () => {
  const mean = (kind) => [1, 2].reduce((sum, seed) => { const r = run(lap(seed, rung), kind, { seed }); assert.ok(r.done, `${kind} 로봇이 도착하지 못했다`); return sum + r.light / 2; }, 0);
  const know = mean('know'); assert.ok(know > 0.8, `아는 로봇이 켠 빛 ${know}`); for (const kind of ['see', 'guess', 'sweep']) { const v = mean(kind); assert.ok(v < know / 2, `${kind} ${v}, 아는 로봇 ${know}`); }
});

test('길잡이의 모든 말에 녹음이 있고, 낱말의 때가 녹음 안에 든다', () => {
  const vm = json('assets/voice.json'); for (const l of lines()) assert.ok(vm[l.id], `녹음이 없다: ${l.id} ${l.text}`);
  for (const call of RUNGS.flat()) { const c = buildLap([{ zone: 'namsan', call }]).calls[0], line = vm[`${call.id}.0.calm`]; for (const p of c.parts) { const t = wordAt(line, c, p); assert.ok(t > 0.05 && t <= line.d + 0.05, `${call.id} ${t} / ${line.d}`); } }
});

test('말은 앞길이 보이기 전에 나온다: 커브에 닿기 3초에서 8초 앞', () => {
  for (const [hand, seed, rung] of [['easy', 2, 2], ['normal', 3, 0], ['normal', 3, 1], ['fast', 1, 0]]) {
    const l = lap(seed, rung), g = deal(l, { hand }), bot = robot('know'), said = []; while (!g.done && g.t < 420) { step(g, bot(g)); for (const e of g.events) if (e.type === 'call') { const far = e.call.parts[0].s0 - g.s; assert.ok(far > SIGHT + 40, `${hand} ${e.call.id}: ${far.toFixed(0)}m 앞`); said.push({ call: e.call, at: g.t }); } for (const q of said) if (!q.sec && g.s >= q.call.parts[0].s0) q.sec = g.t - q.at; }
    assert.equal(said.length, l.calls.length); for (const q of said.slice(1)) assert.ok(q.sec > 2.9 && q.sec < 8.1, `${hand} ${q.call.id}: ${q.sec.toFixed(2)}초 앞`);
  }
  for (const y of [0.5, 0.8]) { const l = lap(1, 0), g = deal(l, { hand: 'fast' }), p = l.parts[0]; let said = 0; while (g.s < p.s0 && g.t < 20) { step(g, { x: after(g, 0, 0.3) ? p.dir * 0.9 : 0, y }); if (g.events.some((e) => e.type === 'call')) said = g.t; } assert.ok(said && g.t - said > 2.9, `「빠르게」로 밀며 떠나 첫 말에 튀어 나갔더니 ${(g.t - said).toFixed(2)}초 만에 첫 커브다`); }
});

test('같은 손놀림이면 늘 같은 판이 된다', () => { const a = run(lap(5, 1), 'guess', { seed: 4 }), b = run(lap(5, 1), 'guess', { seed: 4 }); assert.equal(a.seconds, b.seconds); assert.equal(a.light, b.light); });

test('함께 달리는 친구들은 길을 막지 않고, 도움은 10%를 넘지 않는다', () => {
  for (const kind of ['know', 'see', 'shake']) {          // shake: 속도를 올린 채 좌우로 계속 흔드는 손
    const l = lap(1, 0), g = start(l), bot = kind === 'shake' ? () => ({ x: Math.sin(g.t * 4), y: 0.6 }) : robot(kind), T = rivals(l, { mean: 31 }); let ours = 0, among = 0, last = T.cars.map((c) => c.s); const over = (a, b) => (press(a, b)?.deep ?? 0) > 0.15;
    while (!g.done && g.t < 400) { step(g, bot(g)); T.step(g, TICK, []); T.cars.forEach((c, i) => { assert.ok(Math.abs(c.x) < HALF, `${c.who} 길 밖 ${c.x}`); assert.ok(c.s >= last[i] - 1e-6, `${c.who} 뒤로 갔다`); last[i] = c.s; if (over(g, c)) ours += TICK; if (Math.abs(c.s - g.s) < 80 && T.cars.some((o, k) => k > i && over(c, o))) among += TICK; }); }
    assert.ok(ours < 0.5, `${kind}: 우리 차와 겹친 시간 ${ours.toFixed(2)}초`); assert.ok(among < 0.5, `${kind}: 친구끼리 겹친 시간 ${among.toFixed(2)}초`); const p = T.place(g); assert.ok(p >= 1 && p <= 4); if (kind === 'know') assert.equal(p, 1, '알아들으면 앞지른다'); else if (kind === 'see') assert.ok(p >= 3, '못 알아들으면 뒤에 있다');
  }
  assert.equal(new Set(CREW.map((c) => c.who)).size, 3);
});

test('친구들은 서로도 우리와도 파고들지 않고, 닫힌 건널목 앞에서 함께 서고, 뒤처진 친구의 도움은 10%까지다. 선 차는 옆으로 미끄러지지 않는다', () => {
  const HANDS = { shake: (g) => ({ x: Math.sin(g.t * 4), y: 0.6 }), weave: (g) => ({ x: Math.sin(g.t * 1.3) }), push: () => ({ y: 0.7 }) };
  for (const [seed, rung, kind, pace, mean] of [[2, 0, 'shake', 'fast', 25], [2, 2, 'weave', 'fast', 0], [2, 1, 'know', 'fast', 25], [1, 1, 'push', 'easy', 21]]) {
    const l = felt.road(null, { seed, rung }), g = deal(l, { hand: felt.HAND[pace] }), T = felt.crew(l, g, mean ? { mean, pace } : {}), bot = HANDS[kind] ?? robot(kind, seed), name = `${seed} ${rung} ${kind} ${pace}`, own = (c) => Math.max(25, mean || 35.4) * c.pace * 1.03 * 1.05 * (c.who === 'moru' ? 1.045 : 1); let deep = 0, slid = 0, help = 0;          // own: 도움 없이 낼 수 있는 가장 빠른 빠르기
    const touch = () => T.cars.forEach((c, i) => { if (Math.abs(c.s - g.s) < 80) for (const o of [g, ...T.cars.slice(i + 1)]) deep = Math.max(deep, press(o, c)?.deep ?? 0); });
    while (!g.done && g.t < 420) {
      const was = T.cars.map((c) => c.s), x = g.x, still = g.v < 0.01; step(g, bot(g)); T.step(g, TICK, []); touch(); if (still && g.v < 0.01) slid += Math.abs(g.x - x); const p = l.parts.find((q) => q.kind === 'fast' && g.s > q.s0 + BAR - 44 && g.s < q.s0 + BAR + 3), bar = p?.s0 + BAR - 0.8, shut = p && g.stop > 0 && !(g.result[p.index].level > 0.3);
      for (const c of T.cars) { assert.ok(!shut || was[c.i] >= bar || c.s < bar, `${name}: ${c.who} 차가 내려온 봉을 지났다`); if (c.s < g.s && c.v > g.v && g.t - (c.hit ?? -9) > 1 && g.t - (c.tap ?? -9) > 1) help = Math.max(help, c.v / own(c)); }
    }
    for (let n = 0; n < 114; n++) { g.t += 1 / 60; g.v *= Math.exp(-1.1 / 60); g.s += g.v / 60; g.x *= Math.exp(-1.2 / 60); g.u = 0; T.step(g, 1 / 60); touch(); }          // 결승선을 넘고 지도가 덮을 때까지
    assert.ok(deep < 0.6, `${name}: ${deep.toFixed(2)}m 파고들었다`); assert.ok(help < 1.105, `${name}: 뒤차가 제 빠르기의 ${help.toFixed(2)}배`); assert.ok(slid < 0.5, `${name}: 서 있는 동안 옆으로 ${slid.toFixed(1)}m 미끄러졌다`);
  }
});
test('먼저 도착한 친구들은 늦게 오는 사람을 기다리는 동안 제자리에 서 있다', () => {
  const l = lap(3, 0), g = start(l, { hand: 'easy' }), T = rivals(l, { mean: 31 }), stood = {}; while (!g.done && g.t < 420) { step(g, { x: 0, y: 0 }); T.step(g, TICK, []); for (const c of T.cars) if (c.done && c.v < 0.01) { stood[c.who] ??= c.x; assert.ok(Math.abs(c.x - stood[c.who]) < 0.3 && Math.abs(c.x) < HALF, `${c.who} 선 채로 흘렀다`); } } assert.equal(Object.keys(stood).length, 3);
});
test('지난번의 나와는 같은 길에서만 겨룬다: 길의 이름은 부르는 말과 굽이가 모두 같아야 같다', () => {
  const deck = json('decks/rally-1.json'), weak = { ...deck, weak: [deck.items.find((i) => i.ko === '시장').id] }, road = (d, seed, rung) => felt.road(d, { seed, rung }), a = road(deck, 1, 0); assert.equal(road(deck, 1, 0).id, a.id); assert.equal(new Set([a, road(deck, 2, 0), road(deck, 1, 1), road(weak, 1, 0)].map((l) => l.id)).size, 4, '약한 말이 바뀌어 길이 달라졌는데 이름이 같다');
  const keep = { seed: 1, rung: 0, time: 150, mean: 30, ghost: Array.from({ length: 40 }, (_, i) => [70 + i * 15, 0]), at: a.id }; assert.ok(felt.crew(a, start(a), keep).self); assert.ok(!felt.crew(road(deck, 2, 0), start(a), keep).self); assert.ok(!felt.crew(road(weak, 1, 0), start(a), keep).self);
});

test('지난번의 나는 그때 달린 자리에 있다', () => {
  const l = lap(1, 0), g = start(l), bot = robot('know'), trail = []; while (!g.done && g.t < 400) { step(g, bot(g)); if (g.t * 2 >= trail.length) trail.push([g.s, g.x]); }
  const h = start(l), T = rivals(l, { ghost: trail }), again = robot('know'); let worst = 0; while (!h.done && h.t < 400) { step(h, again(h)); T.step(h, TICK, []); assert.ok(!T.self.over, `결승선 ${(l.finish - h.s).toFixed(0)}m 앞에서 사라졌다`); worst = Math.max(worst, Math.abs(T.self.s - h.s)); } assert.ok(worst < 2, `${worst.toFixed(1)}m 어긋났다`);
});

test('익은 말부터 도움이 걷히고, 놓치면 한 걸음 돌아온다', () => {
  const known = {}; assert.equal(help(known, 'L'), 2); learn(known, 'L', true); assert.equal(help(known, 'L'), 1); learn(known, 'L', true); learn(known, 'L', true); assert.equal(help(known, 'L'), 0); learn(known, 'L', false); assert.ok(help(known, 'L') > 0);
  for (const k of ['L', 'R', 'slow', 'fast', '1', '2', '3']) assert.ok(WORDS[k].ko && WORDS[k].mn && WORDS[k].en); for (const p of lap(2, 1).parts) for (const k of keysOf(p)) assert.ok(WORDS[k], k);
});

/** 말이 들린 뒤 wait초에 맞는 쪽으로 끄는 손으로, 처음 n자리를 지난다 */
function hand(wait, o = {}, n = 3) {
  const l = lap(1, 0), g = start(l), C = coach({ ...o.known }, o), seen = []; while (g.ask < n && g.t < 90) {
    const p = l.parts[g.ask], r = g.result[p.index], go = r.open && g.t > r.open + wait && r.level < 0.3; step(g, { x: go && (p.kind === 'turn' || p.kind === 'fork') ? p.dir * [0, 1, 0.65, 0.35][p.n ?? 1] : 0, y: go && p.kind === 'slow' ? -1 : go && p.kind === 'fast' ? 1 : 0 });
    const c = C.step(g, g.events); if (c) seen[c.part.index] = { how: c.how || !!seen[c.part.index]?.how, show: c.show || !!seen[c.part.index]?.show, mean: c.mean || !!seen[c.part.index]?.mean, wait: g.wait === c.part.index };
  } return { C, seen, log: C.log.filter((q) => q.part < n) };
}
test('배운 말은 먼저 들려주고, 도움을 본 뒤에 답한 말은 스스로 알아들은 것으로 적지 않는다', () => {
  const taught = () => true, all = (r, k, v) => r.log.every((q) => q[k] === v), quick = hand(0.4, { taught }), slow = hand(1.9, { taught }), edge = hand(1.1, { taught }), fresh = hand(0.4);
  assert.ok(quick.log.length >= 3 && all(quick, 'right', true) && all(quick, 'first', true)); assert.ok(quick.seen.every((s) => !s.show && !s.mean), '배운 말인데 글이나 뜻부터 보였다');
  assert.ok(slow.seen.every((s) => s.show), '머뭇거려도 글이 뜨지 않았다'); assert.ok(all(slow, 'right', true) && all(slow, 'first', false), '글을 보고 답했는데 스스로 알아들은 것으로 적혔다'); assert.ok(all(edge, 'first', true), '글이 뜨기 전에 움직인 손을 글을 본 것으로 적었다');
  const [met, again] = [fresh.log.filter((q) => q.part < 2), fresh.log.filter((q) => q.part === 2)];          // 왼쪽, 오른쪽, 다시 왼쪽
  assert.ok(fresh.seen.slice(0, 2).every((s) => s.mean) && met.length === 2 && met.every((q) => q.right && !q.first), '처음 보는 말은 뜻을 바로 보이고, 도움을 받은 것으로 적는다'); assert.ok(!fresh.seen[2].mean && again[0].first, '한 번 해 본 말은 다음부터 먼저 듣고 해 보게 한다');
});
test('처음 온 사람에게는 손놀림을 한 번씩만 보이고, 그것은 도움이 아니다', () => {
  const r = hand(0.4, { taught: () => true, fresh: true }, 6), kinds = lap(1, 0).parts.slice(0, 6).map((p) => (p.kind === 'slow' || p.kind === 'fast' ? p.kind : 'side')); r.seen.forEach((s, i) => { const first = kinds.indexOf(kinds[i]) === i; assert.equal(s.how, first, `${i} ${kinds[i]}`); if (first) assert.ok(s.wait, '처음 해 보는 손놀림이면 차가 기다린다'); }); assert.ok(r.log.every((q) => q.first === true));
});
test('소리를 끄면 말이 글로 나오고, 읽은 것으로 적는다', () => {
  const r = hand(0.5, { taught: () => true, quiet: () => true }); assert.ok(r.seen.every((s) => s.show && !s.mean)); assert.ok(r.log.every((q) => q.how === 'read' && q.first)); assert.ok(hand(0.5, { taught: () => true }).log.every((q) => q.how === 'hear'));
});

/** 소리판의 대역. 값을 돌리는 손(AudioParam)은 시험마다 준다 */
const board = (t, turn = () => {}) => {
  const was = globalThis.AudioParam; t.after(() => { globalThis.AudioParam = was; }); globalThis.AudioParam = class { setTargetAtTime(...a) { turn(a); } cancelScheduledValues() {} setValueAtTime() {} linearRampToValueAtTime() {} };
  const ctx = { sampleRate: 32000, destination: {}, state: 'running', createBuffer: (_, n) => ({ getChannelData: () => new Float32Array(n) }) }; for (const type of ['Gain', 'BufferSource', 'BiquadFilter', 'DynamicsCompressor', 'WaveShaper', 'Convolver', 'StereoPanner']) ctx[`create${type}`] = () => ({ context: ctx, connect: (n) => n, disconnect() {}, start() {}, stop() {}, ...Object.fromEntries(['gain', 'pan', 'frequency', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release', 'Q'].map((k) => [k, new AudioParam()])) }); return ctx;
};
test('소리가 나는 채로 나가면 뚝 끊지 않고 천천히 줄인다. 판을 다시 펼 때는 바로 거둔다', async (t) => {
  let turns = []; const ctx = board(t, (a) => turns.push(a)); for (const { sound } of [felt, await at('level/skin.mjs')]) for (const [tau, want] of [[0.2, 0.2], [undefined, 0.015]]) { const S = sound(ctx, { vm: voice, sm: json('assets/sfx.json') }, { now: () => 5 }); turns = []; S.end(tau); S.end(tau); assert.deepEqual(turns, [[0, 5, want]]); }
});
test('소리를 끈 판에서는 머뭇거려도 다시 불러 준 것이 되지 않는다. 소리가 나는 판에서는 다시 부른 뒤의 답이 도움을 받은 것이다', (t) => {
  const ctx = board(t);          // 소리판만 대역이고, 언제 무엇을 말할지는 게임이 정한다
  for (const id of ['L', 'fast']) for (const still of [true, false]) { const g = deal(one(id), { hand: 'easy' }), S = felt.sound(ctx, { vm: voice, sm: json('assets/sfx.json') }, { mute: still, now: () => g.t }), log = play(g, coach({ [id]: 3 }, { quiet: () => still }), () => (g.talk && g.t > g.talk.at + 2.4 ? (id === 'L' ? { x: -0.7 } : { x: 0, y: 1 }) : {}), () => { if (g.talk) g.talk.still = still; S.step(g, TICK, g.events); }); S.end(); assert.deepEqual([log[0].right, log[0].first, log[0].how], [true, still, still ? 'read' : 'hear'], `${id} ${still ? '소리를 끔' : '소리가 남'}`); }
});

test('「천천히」와 「빨리」도 답하지 않거나 거꾸로 답하면 놓친 말이고, 미리 잡고 있던 손은 곧은 길에서 답이 된다', () => {
  for (const id of ['slow', 'fast']) for (const [name, hand, ok] of [['무응답', () => 0, false], ['반대', (g) => (after(g, 0, 0.3) ? -1 : 0), false], ['정답', (g) => (after(g, 0, 0.3) ? 1 : 0), true], ['미리 잡은 손', () => 1, true]]) { const g = deal(one(id)), known = { [id]: 3 }, log = play(g, coach(known), () => ({ x: 0, y: hand(g) * (id === 'fast' ? 0.8 : -0.8) })); assert.deepEqual([log[0].right, share(g) > 0.3, known[id] >= 3], [ok, ok, ok], `${id} ${name}`); }
});

test('한 숨에 말한 두 커브를 다시 들으면 둘째 커브도 다시 들은 말이다', () => {
  const g = deal(one('L3-50-R1', 2)), C = coach({ L: 4, R: 4, 1: 4, 3: 4 }), bot = robot('know'); let asked = false; const log = play(g, C, () => { if (!asked && after(g, 0, 0.1)) asked = C.ask(); return after(g, 0, 0.6) ? bot(g) : {}; }); assert.ok(asked); assert.deepEqual(log.filter((q) => q.part === 1).map((q) => [q.key, q.right, q.first]), [['R', true, false], ['1', true, false], ['50', true, false]]);
});

test('앱에 돌려주는 말의 기록: 묶음에 있는 id와 참거짓', () => {
  const deck = json('decks/rally-1.json'), ids = new Set(deck.items.map((i) => i.id)), l = lap(1, 0), g = start(l), C = coach({}), bot = robot('know'); while (!g.done && g.t < 400) { step(g, bot(g)); C.step(g, g.events); }
  const by = new Map(deck.items.map((i) => [i.ko, i.id])); assert.ok(C.log.length >= l.parts.length); for (const q of C.log) { assert.equal(typeof q.right, 'boolean'); assert.equal(typeof q.first, 'boolean'); assert.ok(ids.has(by.get(WORDS[q.key].ko)), q.key); } assert.ok(share(g) > 0.8); assert.ok(HAND.easy.base < HAND.normal.base);
});

test('말의 기록은 손이 한 일 그대로다: 뜻을 물은 바로 뒤의 손, 숫자에 맞춰 바꾼 때, 말이 끝나도록 잡고 있던 손', () => {
  for (const [wait, first] of [[-0.1, true], [0.14, false]]) { const g = deal(one('L')), C = coach({ L: 2 }); let asked = 0; const log = play(g, C, () => { if (!asked && g.t > 1.7) { assert.ok(C.ask()); asked = g.t; } return { x: g.t > 1.7 + wait ? -0.75 : 0 }; }); assert.deepEqual([log[0].right, log[0].first], [true, first], `뜻을 묻고 ${wait}초 뒤에 움직인 손`); }
  for (const id of ['L1', 'R3']) { const g = deal(one(id, 1)), p = g.lap.parts[0], log = play(g, coach({ [id[0]]: 3, [id[1]]: 3 }), () => ({ x: p.dir * (after(g, 0, 0.59) ? NEED[p.n] : after(g, 0, 0.35) ? NEED[p.n === 3 ? 2 : 3] : 0) })); assert.ok(log.every((q) => q.right) && log[0].ms < 420 && log[1].ms > 560, `${id}: 쪽 ${log[0].ms}ms, 숫자 ${log[1].ms}ms`); }
  for (const [id, more, ok] of [['L1', 0.3, false], ['L1', 0.6, true], ['R3', 0.6, true], ['fast', -0.08, false], ['fast', 0.6, true]]) { const g = deal(one(id, id === 'fast' ? 0 : 1)), p = g.lap.parts[0], keep = () => !g.talk || g.t < g.talk.at + voice[g.talk.take].d + more, log = play(g, coach({ L: 3, R: 3, 1: 3, 3: 3, fast: 3 }), () => (!keep() ? {} : p.kind === 'fast' ? { x: 0, y: 1 } : { x: p.dir * NEED[p.n] })); assert.deepEqual([...new Set(log.map((q) => `${q.right} ${q.ms}`))], [`${ok} undefined`], `${id}: 말이 끝나고 ${more}초 더 잡고 있던 손. 말보다 먼저 움직인 손이라 반응한 때는 비운다`); }
  const bot = robot('know'), g = deal(one('L3-50-R1', 2)), C = coach({ L: 4, R: 4, 1: 4, 3: 4 }, { quiet: () => true }); let asked = false; const log = play(g, C, () => { if (!asked && after(g, 0, 0.1)) asked = C.ask(); return after(g, 0, 0.6) ? bot(g) : {}; }); assert.deepEqual(log.map((q) => [q.part, q.right, q.first]), [[0, true, false], [0, true, false], [1, true, true], [1, true, true], [1, true, true]], '소리가 나지 않는 판에서 첫 커브의 뜻을 물었더니 둘째 커브까지 도움을 받은 것이 됐다');
});

test('갈림길은 마지막에 고른 쪽으로 들고, 고르지 않으면 답이 아니다', () => {
  for (const dir of ['L', 'R']) {
    const way = dir === 'L' ? -1 : 1, end = (x) => { const g = deal(buildLap([{ zone: 'town', call: forkTo('시청', '시장', dir) }])), log = play(g, coach({ 시청: 3 }), () => ({ x: way * x(g.talk ? g.t - g.talk.at : 0, g), y: 0 })); assert.ok(g.done); return { on: g.result[0].side === way, right: log[0].right, first: log[0].first, light: share(g) }; };
    const none = end(() => 0); assert.deepEqual([none.right, none.first, none.light], [false, false, 0], '한 번도 끌지 않은 손이 답한 것으로 적혔다');
    assert.deepEqual(end((t) => (t < 0.8 ? 0 : t < 1.4 ? 0.85 : -0.85)), { on: false, right: false, first: false, light: 0 }, '맞게 밀었다가 틀린 길로 들었는데 불이 남았다');
    assert.deepEqual(end((t) => (t < 0.8 || t > 2.15 ? 0 : t < 1.25 || t > 1.7 ? 0.85 : -0.85)), { on: true, right: false, first: false, light: 0 }, '세 번째로 고른 쪽인데 첫 답의 불이 그대로 남았다');
    assert.deepEqual(end((t, g) => (after(g, 0, 0.4) && !after(g, 0, 0.9) ? 0.8 : 0)), { on: true, right: true, first: true, light: 1 }, '맞게 밀고 손을 놓았더니 다른 길로 들었다');
    assert.deepEqual(end((t, g) => (g.s > g.lap.parts[0].s0 + 6 - g.v * 0.13 ? -0.85 : after(g, 0, 0.4) && !after(g, 0, 0.9) ? 0.8 : 0)), { on: true, right: true, first: true, light: 1 }, '갈림길 앞에서 스친 손에 길이 뒤집혔다');
  }
});

test('숫자를 맞혀 불이 켜졌으면, 손을 늦추거나 더 끌어도 맞힌 말이다', () => {
  for (const [id, first, then] of [['L1', 0.95, 0.4], ['R2', 0.66, 0.9], ['L3', 0.36, 0.95]]) { const g = deal(one(id, 1)), p = g.lap.parts[0]; let lit = Infinity; const log = play(g, coach({ [id[0]]: 4, [id[1]]: 4 }), () => ({ x: after(g, 0, 0.3) && g.s < p.s1 ? p.dir * (g.t > lit + 0.1 ? then : first) : 0, y: 0 }), () => { if (g.result[0].level > 0.99) lit = Math.min(lit, g.t); }); assert.ok(lit < 60, id); assert.deepEqual(log.map((q) => [q.key, q.right, q.first]), [[id[0], true, true], [id[1], true, true]], id); }
  for (const ease of [2, 60]) { const g = deal(one('L1-100-L3', 2)), [p, q] = g.lap.parts, log = play(g, coach({ L: 4, 1: 4, 3: 4 }), () => ({ x: after(g, 0, 0.3) && g.s < q.s1 ? p.dir * (g.s < p.s1 + ease ? 0.95 : 0.36) : 0, y: 0 })); assert.ok(log.filter((e) => e.part === 1).every((e) => e.right), `같은 쪽으로 이어지는 커브에서 ${ease}m 뒤에 늦춘 손`); }
});

test('둘째 커브의 도움은 첫 커브를 다 돌고 머뭇거릴 때만 뜨고, 도움보다 먼저 움직인 손은 스스로 답한 것이다', () => {
  for (const id of ['L3-50-R1', 'R2-50-L3']) { const g = deal(one(id, 2)), [p, q] = g.lap.parts; let early = false, free = 0; const out = () => g.s > p.s1 - 4, log = play(g, coach({}, { taught: () => true }), () => { if (!out()) return { x: after(g, 0, 0.3) ? p.dir * NEED[p.n] : 0, y: 0 }; free ||= g.t; return { x: g.t > free + 0.15 ? q.dir * NEED[q.n] : 0, y: 0 }; }, (c) => { if (c?.part === q && !out()) early ||= c.show || c.mean || c.arrow; }); assert.ok(!early, `${id}: 첫 커브를 도는 중에 둘째 커브의 도움이 떴다`); assert.ok(log.filter((e) => e.part === 1 && WORDS[e.key]).every((e) => e.right && e.first), id); }
  for (const ahead of [0.27, 0.6]) { const g = deal(one('L1', 1)), log = play(g, coach({ L: 1 }), () => ({ x: after(g, 0, -ahead) && g.s < g.lap.parts[0].s1 ? -0.95 : 0, y: 0 })); assert.equal(log.find((q) => q.key === 'L').first, true, `숫자가 끝나기 ${ahead}초 앞에 움직인 손`); }
});

test('머뭇거리다 화살표를 보고 움직여도 늦지 않고, 도움을 받은 것으로 적는다', () => {
  for (const [seed, rung, hand] of [[2, 0, 'normal'], [2, 1, 'normal'], [5, 2, 'normal'], [2, 1, 'fast'], [5, 2, 'fast']]) {
    const l = lap(seed, rung), g = deal(l, { hand }), known = {}, C = coach(known, { taught: () => true }), saw = {}; let c = null;          // 익은 만큼을 「한 번 맞힌 말」에 붙잡아 두고, 화살표가 뜬 0.3초 뒤에 움직인다
    while (!g.done && g.t < 420) { const p = l.parts[g.ask], go = c && c.part === p && c.arrow && g.t > (saw[p.index] ??= g.t) + 0.3, k = l.k[Math.floor(g.s)]; step(g, go && p.kind === 'slow' ? { x: 0, y: -1 } : go && p.kind === 'fast' ? { x: 0, y: 1 } : { x: go ? p.dir * (p.sized ? NEED[p.n] : 0.7) : Math.abs(k) > 0.004 ? Math.sign(k) * 0.66 : 0, y: 0 }); for (const w in known) known[w] = 1; c = C.step(g, g.events); }
    const spots = l.parts.filter((p) => p.kind !== 'fork').map((p) => p.index), kept = spots.filter((i) => g.result[i].level > 0.3); assert.deepEqual(spots.filter((i) => !kept.includes(i)), [], `${rung}단 ${hand}: 늦었다고 받아 주지 않은 자리`); assert.ok(C.log.filter((q) => kept.includes(q.part) && WORDS[q.key]).every((q) => !q.first));
  }
});

test('답은 화면이 끊기는 정도와 상관없이 같다', () => {
  for (const [id, push] of [['L', { x: -0.7 }], ['fast', { y: 0.8 }], ['slow', { y: -0.8 }]]) { const light = [20, 60, 120].map((hz) => { const g = start(one(id)); for (let i = 0; i < hz * 25 && !g.done; i++) step(g, i >= hz * 1.5 && i < hz * 1.7 ? push : {}, 1 / hz); return share(g); }); assert.equal(new Set(light).size, 1, `${id} ${light}`); }
  for (const ticks of [1, 6]) { const g = start(one('L')), C = coach({}, { taught: () => true }); for (let i = 0; !C.log.length && i < 12000;) { const bag = []; for (let k = 0; k < ticks; k++, i++) { step(g, { x: i >= 321 ? -0.66 : 0 }); bag.push(...g.events); } C.step(g, bag); } assert.deepEqual([C.log[0].right, C.log[0].first], [true, false], `한 장에 ${ticks}걸음: 글을 보고 움직인 손`); }
  const right = [2, 12].map((ticks) => { const g = deal(one('L1', 1), { hand: 'fast' }), C = coach({}, { taught: () => true }); for (let i = 0; !C.log.length && i < 1800;) { const bag = [], n = i < 582 ? Math.min(ticks, 582 - i) : ticks; for (let k = 0; k < n; k++, i++) { step(g, { x: i >= 582 ? -0.95 : 0 }); bag.push(...g.events); } C.step(g, bag); } return C.log[0].right; }); assert.equal(right[0], right[1], '차가 기다려 주기 시작하는 때가 화면이 끊기는 정도에 따라 다르다');
});

test('고르는 화면에서 미리 받은 파일은 앉을 때 다시 받지 않고, 못 받은 것만 새로 받는다', async (t) => {
  const was = globalThis.fetch, asked = []; let cut = 'felt.webp'; t.after(() => { globalThis.fetch = was; }); globalThis.fetch = async (u) => { const f = String(u).split('/').pop(); asked.push(f); return f === cut ? new Response('', { status: 503 }) : new Response(f); };
  const [felts, level, { warm }] = [await at('view/art.mjs'), await at('level/view/art.mjs'), await at('game.mjs')], take = (f) => felts.get(f, (r) => r.text()); await felts.warm(); const n = asked.length; assert.ok(n > 12 && new Set(asked).size === n, `${asked}`);
  assert.equal(await take('hill.json'), 'hill.json'); assert.equal(asked.length, n, '받아 둔 것을 또 받았다'); await take('hill.json'); assert.equal(asked.length, n + 1, '한 번 꺼내 쓴 것은 다음에 새로 받는다'); cut = ''; assert.equal(await take('felt.webp'), 'felt.webp'); assert.equal(asked.length, n + 2);
  asked.length = 0; await level.warm(); assert.ok(asked.includes('suit-level.woff2') && !asked.includes('car.bin'), `${asked}`); globalThis.fetch = async () => { throw new Error('끊겼다'); }; for (const skin of ['hangul', 'level', '없는 옷']) await warm({ skin });
});

test('미리 받기와 앉히기가 어느 차례로 겹쳐도 파일마다 한 번만 부른다. 겉모양 글은 앉아 있는 동안에만 얹혀 있다', async (t) => {
  const was = [globalThis.fetch, globalThis.document, globalThis.CSSStyleSheet], asked = [], { get, look, warm, style } = await at('view/art.mjs'), css = new URL('rally.css', HOME).href, both = () => Promise.all([get('hill.json', (r) => r.text()), look(css)]); t.after(() => { [globalThis.fetch, globalThis.document, globalThis.CSSStyleSheet] = was; if (was[1] === undefined) delete globalThis.document; if (was[2] === undefined) delete globalThis.CSSStyleSheet; });
  globalThis.fetch = async (u) => { const f = String(u).split('/').pop(); asked.push(f); await new Promise((ok) => setTimeout(ok, 5)); return new Response(f.endsWith('.css') ? `${f} --whole` : f); }; await both();
  for (const [name, a, b] of [['미리 받는 중에 앉혔다', warm, both], ['앉히는 중에 미리 받기가 왔다', both, warm]]) { asked.length = 0; await Promise.all([a(), b()]); for (const f of ['hill.json', 'rally.css']) assert.equal(asked.filter((q) => q === f).length, 1, `${name}: ${f}`); }
  globalThis.CSSStyleSheet = class { replaceSync(v) { this.text = v; } }; const page = globalThis.document = { styleSheets: [], adoptedStyleSheets: [] }, seat = () => { const own = new Set(); return { classList: { contains: (k) => own.has(k), add: (k) => own.add(k), remove: (k) => own.delete(k), get length() { return own.size; } }, hasAttribute: () => true, removeAttribute() {} }; };
  asked.length = 0; const one = await style(seat()), two = await style(seat()); assert.deepEqual([asked, page.adoptedStyleSheets.map((s) => s.text)], [['rally.css'], ['rally.css --whole']]); one(); assert.equal(page.adoptedStyleSheets.length, 1); two(); assert.equal(page.adoptedStyleSheets.length, 0);
  const other = await at('level/view/art.mjs'), shared = ['hill.json', 'hill-base.webp', 'car.bin', 'felt.webp'], take = () => shared.map((f) => get(f, (r) => r.text())); await Promise.all(take()); asked.length = 0; const first = warm(), used = take(); await Promise.all([first, other.warm(), ...used]); for (const f of shared) assert.equal(asked.filter((q) => q === f).length, 1, `다른 옷까지 미리 받았다: ${f}`);
});
test('겉모양 글이나 구운 표 자리에 망의 안내 쪽, 오류를 담은 답, 잘린 글이 오면 다시 받는다', async (t) => {
  const was = [globalThis.fetch, globalThis.setTimeout], { look, json } = await at('view/art.mjs'), whole = '.rally { color: red; } .rally { --whole: 1; }', table = '{"size":[1,2],"modules":{}}', signIn = ['\n<!doctype html><html><body>점검 중입니다</body></html>', '', '{"error":"Sign in required"}', '{"error":{"code":401}}']; t.after(() => { [globalThis.fetch, globalThis.setTimeout] = was; }); globalThis.setTimeout = (f, ms) => was[1](f, ms > 9999 ? ms : 0);
  const tries = async (wrong, right, run) => { const how = []; globalThis.fetch = async (u, o) => { how.push(o.cache ?? ''); return new Response(how.length < 2 ? wrong : right); }; const got = await run(); assert.deepEqual(how, ['', 'reload'], wrong); return got; };
  for (const wrong of [...signIn, whole.slice(0, 24)]) assert.equal(await tries(wrong, whole, () => look('http://a/rally.css')), whole);
  for (const wrong of [...signIn, 'null', '{}', '[]']) assert.deepEqual(await tries(wrong, table, () => json('hill.json')), JSON.parse(table));
  for (const f of ['rally.css', 'level/level.css']) assert.match(readFileSync(new URL(f, HOME), 'utf8'), /\n\.(rally|press) \{ --whole: 1; \} [^{}]*$/, `${f}의 맨 끝에 표시가 없다`);
});
test('대답이 없거나 받다가 멎은 파일은 끊고 다시 부르다 실패로 끝내고, 느린 길에서 조각이라도 오고 있으면 기다려 준다', async (t) => {
  const keep = ['fetch', 'performance', 'setTimeout', 'clearTimeout'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]); t.after(() => { for (const [k, d] of keep) Object.defineProperty(globalThis, k, d); }); const put = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true }), rest = () => new Promise((f) => setImmediate(f));
  let now = performance.now(), bells = []; put('performance', { now: () => now }); put('setTimeout', (f, ms = 0) => { const b = { at: now + ms, f }; bells.push(b); return b; }); put('clearTimeout', (b) => { bells = bells.filter((q) => q !== b); }); const pass = async (ms) => { const end = now + ms; for (;;) { await rest(); const b = bells.filter((q) => q.at <= end).sort((a, c) => a.at - c.at)[0]; if (!b) break; now = b.at; bells = bells.filter((q) => q !== b); b.f(); } now = end; await rest(); };
  const { get } = await at('view/art.mjs'), open = [], text = (r) => r.text(); put('fetch', (u, { signal }) => new Promise((ok, no) => { open.push({ f: String(u).split('/').pop(), ok }); signal.addEventListener('abort', () => no(signal.reason)); })); const calls = (f) => open.filter((q) => q.f === f).length; let end = '기다림'; get('mute.json', text).then(() => { end = '받음'; }, () => { end = '실패'; });
  await pass(39000); assert.deepEqual([calls('mute.json'), end], [1, '기다림']); await pass(90000); assert.deepEqual([calls('mute.json'), end], [3, '실패']); let late = ''; get('last.json', text).then((v) => { late = v; });
  for (let i = 0; i < 4; i++) { get(`near${i}.json`, text); await pass(30000); open.at(-1).ok(new Response('')); await pass(0); } assert.equal(calls('last.json'), 1, '두 분을 기다린 것은 앞 파일들이 오고 있어서다'); open.find((q) => q.f === 'last.json').ok(new Response('왔다')); await pass(0); assert.equal(late, '왔다');
  const pipes = []; put('fetch', async (u, { signal }) => new Response(new ReadableStream({ start(c) { pipes.push(c); c.enqueue(new Uint8Array([65])); signal.addEventListener('abort', () => c.error(signal.reason)); } }))); let slow = '', stuck = ''; get('slow.bin', text).then((v) => { slow = v; }); await pass(0); for (let i = 0; i < 5; i++) { await pass(30000); pipes[0].enqueue(new Uint8Array([66])); } pipes[0].close(); for (let i = 0; i < 50 && !slow; i++) await rest(); assert.deepEqual([pipes.length, slow], [1, 'ABBBBB'], '느려도 조각이 오는 동안에는 끊지 않는다');
  pipes.length = 0; get('stuck.bin', text).then(() => { stuck = '받음'; }, () => { stuck = '실패'; }); await pass(130000); assert.deepEqual([pipes.length, stuck], [3, '실패'], '첫 조각만 주고 멎은 파일을 끝없이 기다린다');
});
test('소리표와 녹음을 함께 못 받아도, 받지 않은 실패가 앱으로 새지 않는다', async (t) => {
  const was = [globalThis.fetch, globalThis.setTimeout], leak = [], hear = (e) => leak.push(e.message); process.on('unhandledRejection', hear); t.after(() => { [globalThis.fetch, globalThis.setTimeout] = was; process.off('unhandledRejection', hear); }); globalThis.setTimeout = (f, ms) => was[1](f, ms > 9999 ? ms : 0); globalThis.fetch = async (u) => { throw new Error(`${u} 끊겼다`); };
  for (const f of ['sound.mjs', 'level/sound.mjs']) await assert.rejects((await at(f)).load({ music: false })); await new Promise((ok) => was[1](ok, 30)); assert.deepEqual(leak, []);
});
test('소리표에서 한 줄이 빠져도 이어 도는 소리는 소리 없이 돌고 판은 멈추지 않는다', async () => {
  const { loop } = await at('desk.mjs'), run = (sm) => { const s = { start: (...a) => { s.at = a; } }; loop({ createBufferSource: () => s }, () => ({}), { sm, sb: 'sb' }, 'engine', 3); return s; }; assert.deepEqual([run({}).at, run({}).buffer], [[3, 0], undefined]); const s = run({ engine: { t: 2, d: 5 } }); assert.deepEqual([s.at, s.buffer, s.loop, s.loopStart, s.loopEnd], [[3, 2], 'sb', true, 2, 7]);
});

test('녹음이 가운데서 끊겨 오면 앞부분만 풀리니, 소리표의 마지막 소리까지 들어 있을 때까지 다시 받는다', async (t) => {
  const { reel, last } = await at('desk.mjs'), was = [globalThis.fetch, globalThis.OfflineAudioContext, globalThis.setTimeout], got = []; t.after(() => { [globalThis.fetch, globalThis.OfflineAudioContext, globalThis.setTimeout] = was; }); globalThis.setTimeout = (f) => was[2](f, 0);
  globalThis.OfflineAudioContext = class { decodeAudioData(b, ok) { ok({ duration: b.byteLength }); } }; const send = [40, 119], till = last({ a: { t: 3, d: 1 }, b: { t: 110, d: 8.1 } }); globalThis.fetch = async (u, o) => { got.push(o.cache ?? ''); return new Response(new Uint8Array(send[got.length - 1])); };
  assert.equal((await reel('voice.mp3', 'http://a/', 32000, Promise.resolve(till))).duration, 119); assert.deepEqual(got, ['', 'reload'], '갈무리해 둔 것 말고 새로 받는다'); got.length = 0; send.splice(0, 2, 40, 40, 40); await assert.rejects(reel('voice.mp3', 'http://a/', 32000, till)); assert.equal(got.length, 3);
});

test('다음 판을 여는 사이에 앞 판이 나가도 새 판의 옷과 말은 남고, 마지막 판이 나가면 앱의 것으로 돌아간다', async () => {
  const { lend } = await at('view/art.mjs'), { speak } = await at('hud.mjs'), el = { a: new Map(), getAttribute(k) { return this.a.get(k) ?? null; }, setAttribute(k, v) { this.a.set(k, v); }, removeAttribute(k) { this.a.delete(k); }, set lang(v) { this.a.set('lang', v); } }, on = new Set(), wear = (n) => lend(el, n, () => { on.add(n); return () => on.delete(n); });
  const one = [speak(el, 'en'), wear('press')], two = [speak(el, 'mn'), wear('press')]; for (const off of one) { off(); off(); } assert.deepEqual([el.getAttribute('lang'), [...on]], ['mn', ['press']]); for (const off of two) off(); assert.deepEqual([el.getAttribute('lang'), [...on]], [null, []]);
  el.lang = 'ko'; const a = speak(el, 'en'), b = speak(el, 'mn'); b(); assert.equal(el.getAttribute('lang'), 'en'); a(); assert.equal(el.getAttribute('lang'), 'ko');
});

/** 창과 화면 대신 사건만 주고받는 빈 껍데기 */
const shell = (t) => { const was = globalThis.window, win = new EventTarget(); globalThis.window = win; t.after(() => { if (was === undefined) delete globalThis.window; else globalThis.window = was; }); return { win, el: Object.assign(new EventTarget(), { clientWidth: 390, clientHeight: 844 }) }; };
test('자판으로도 하나, 둘, 셋을 가려 답한다: 꾹, 조금 길게, 톡', (t) => {
  const { win, el } = shell(t), key = (type, code) => win.dispatchEvent(Object.assign(new Event(type), { code }));
  for (const [d, code] of [['L', 'ArrowLeft'], ['R', 'ArrowRight']]) for (const [n, hold] of [[1, 0.6], [2, 0.26], [3, 0.06]]) { const I = input(el), g = deal(one(d + n, 1)); let was = false; while (g.ask < 1 && g.t < 40) { const on = after(g, 0, 0.3) && !after(g, 0, 0.3 + hold); if (on !== was) key((was = on) ? 'keydown' : 'keyup', code); step(g, I.read(TICK)); } I.free(); assert.ok(g.result[0].level > 0.3, `${d}${n}: ${hold}초`); }
});
test('쉬는 동안 메뉴에서 누른 화살표나 민 손가락은 돌아온 길의 답이 되지 않는다', (t) => {
  const { win, el } = shell(t), I = input(el), key = (type, code, repeat = false) => win.dispatchEvent(Object.assign(new Event(type), { code, repeat })); key('keydown', 'ArrowLeft'); assert.ok(I.read(0.1).x < -0.2); I.rest(true); key('keydown', 'ArrowRight'); key('keyup', 'ArrowRight'); I.rest(false); assert.equal(I.read(0.1).x, 0); key('keydown', 'ArrowRight'); assert.ok(I.read(0.1).x > 0.2); key('keyup', 'ArrowRight');
  I.read(2); I.rest(true); key('keydown', 'KeyA'); I.rest(false); for (let i = 0; i < 9; i++) { key('keydown', 'KeyA', true); assert.ok(Math.abs(I.read(0.05).x) < 0.01, '메뉴에서부터 누르고 있던 글쇠의 되풀이가 답이 됐다'); } key('keyup', 'KeyA'); key('keydown', 'KeyA'); assert.ok(I.read(0.1).x < -0.2, '떼고 새로 누르면 답이다'); key('keydown', 'ArrowLeft'); key('keyup', 'KeyA'); I.read(1); assert.ok(I.read(0.1).x < -0.2, '같은 쪽 글쇠 둘에서 하나만 떼면 아직 누르고 있는 것이다'); key('keyup', 'ArrowLeft'); I.read(2); assert.ok(Math.abs(I.read(0.1).x) < 0.01);
  const put = (type, clientX) => el.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, button: 0, clientX, clientY: 400 })); I.rest(true); put('pointerdown', 100); put('pointermove', 240); I.rest(false); put('pointermove', 260); I.read(2); assert.deepEqual([I.read(0.1).x, I.out.down], [0, false]); put('pointerup', 260); put('pointerdown', 100); put('pointermove', 240); assert.ok(I.read(0.1).x > 0.5); I.free();
});
test('두 엄지는 나중 손이 이어받고, 떼면 남은 손이 다시 몬다. 휴대폰이 거둬 간 손가락은 톡이 아니다', (t) => {
  const { el } = shell(t); let taps = 0; const I = input(el, { onTap: () => taps++ }), put = (type, pointerId, clientX) => el.dispatchEvent(Object.assign(new Event(type), { pointerId, button: 0, clientX, clientY: 400 })), x = () => I.read(1).x;
  put('pointerdown', 1, 100); put('pointercancel', 1, 100); assert.equal(taps, 0); put('pointerdown', 1, 100); put('pointerup', 1, 100); assert.equal(taps, 1);
  put('pointerdown', 1, 100); put('pointermove', 1, 40); assert.ok(x() < -0.5); put('pointerdown', 2, 300); put('pointermove', 2, 360); assert.ok(x() > 0.5); put('pointerup', 2, 360); assert.ok(I.out.down && x() < -0.5); put('pointerup', 1, 40); assert.ok(!I.out.down); assert.equal(taps, 1);
  for (const [a, b] of [[1, 2], [2, 1]]) { put('pointerdown', 1, 100); put('pointerdown', 2, 240); put('pointermove', 2, 310); put('pointerup', a, a === 1 ? 100 : 310); put('pointerup', b, b === 1 ? 100 : 310); } assert.equal(taps, 1, '두 손을 함께 댔다 뗀 것이 톡으로 들렸다'); I.free();
});

test('앱이 짚은 약한 말은 길 이름이어도 더 자주 나오고, 두 커브 사이의 거리도 결과에 적힌다', () => {
  const deck = json('decks/rally-1.json'), dict = felt.dictionary(deck, 'mn'), often = (ko, weak) => Array.from({ length: 12 }, (_, i) => felt.road({ ...deck, weak }, { seed: i + 1, rung: i % 3 }).parts.filter((p) => p.ids.includes(ko)).length).reduce((a, b) => a + b, 0);
  for (const ko of ['서울역', '시청', '시장', '박물관', '왼쪽', '천천히', '빨리']) assert.ok(often(ko, [dict.item(ko).id]) > often(ko, []), ko);
  for (const [id, ko] of [['L3-50-R1', '오십'], ['L1-100-L3', '백']]) { const g = deal(one(id, 2)), bot = robot('know'), out = felt.items(play(g, coach({}), () => bot(g)), dict); assert.ok(out.find((q) => q.id === dict.item(ko).id)?.right, ko); }
  const C = coach({ L: 0 }, { taught: () => true }), g = deal(one('L')); while (g.t < 1.6) { step(g, {}); C.step(g, g.events); } assert.ok(C.now && !C.now.mean, '지난번에 놓쳤어도 앱에서 배워 온 말이면 먼저 들려준다');
});

test('한 장에 부름 40번과 세모 7만 5천 개를 넘지 않고, 두 옷의 무대는 게임이 찾는 문을 모두 갖는다', async (t) => {
  const { pretend, set, lap: ride } = await at('qa/blank.mjs'), noir = await at('level/skin.mjs'); t.after(pretend()); const night = await set(felt), day = await set(noir);
  for (const v of [night, day]) for (const k of ['draw', 'resize', 'build', 'join', 'letter', 'say', 'drop', 'free', 'gl', 'word', 'plate']) assert.ok(k in v, k);
  for (const [K, view, o] of [[felt, night, { seed: 15, rung: 1, only: [[1, 1450, 1850]] }], [felt, night, { seed: 15, rung: 0, laps: 1, only: [[0, 5150, 5450]] }], [noir, day, { seed: 1, laps: 1, only: [[0, 0, 700]] }], [noir, day, { seed: 3, bot: 'guess', laps: 1, only: [[0, 930, 980], [0, 1350, 1520]] }]]) { const q = await ride(K, view, o); assert.ok(q.drawn > 100); assert.ok(q.calls <= 40, `부름 ${q.calls}번, ${q.callsAt}`); assert.ok(q.tris <= 75000, `세모 ${q.tris}개, ${q.trisAt}`); }
});

test('나란히 앉은 몽글과 유주의 그림은 곧은 길에서도 깊이가 같아지지 않아 앞뒤가 깜빡이지 않는다', async (t) => {
  const { chip, pretend } = await at('qa/blank.mjs'), { place } = await at('road.mjs'); t.after(pretend()); const gl = chip(), sent = []; gl.bufferSubData = (_, from, data, skip, n) => { if (data.length === 48 && n === 8) sent.push([...data.subarray(0, 8)]); };          // 두 인형의 자리와 크기가 여덟 수로 온다
  const view = await felt.stage({ getContext: () => gl, parentElement: null }, { art: await felt.art() }), l = lap(1, 0), g = start(l), P = {}; view.resize(390, 844, 2); view.build(l); let seen = 0;
  while (g.s < l.parts[0].s0 - 40) { for (let k = 0; k < 4; k++) step(g, {}); sent.length = 0; view.draw(g, 1 / 30, { events: g.events }); const [a] = sent; if (!a) continue; place(l, g.s, g.x, P); const ahead = (a[4] - a[0]) * Math.sin(P.th) - (a[6] - a[2]) * Math.cos(P.th); assert.ok(ahead < -0.03, `${g.s.toFixed(0)}m에서 유주가 몽글보다 ${(-ahead).toFixed(3)}m 앞이다`); seen++; }
  assert.ok(seen > 30, `${seen}장`);
});

/** 글자 수로 줄을 셈하는 작은 화면. 폭 340에 한 줄이 스물두 자, 한 줄의 높이는 30이다 */
const paper = (t) => {
  const pen = new Proxy({}, { get: (o, k) => o[k] ?? (() => ({ addColorStop() {} })), set: (o, k, v) => Boolean((o[k] = v, 1)) }), names = ['document', 'ResizeObserver', 'getComputedStyle'], was = names.map((k) => globalThis[k]);
  class El extends EventTarget {
    constructor(tag) { super(); Object.assign(this, { tag, kids: [], style: {}, dataset: {}, className: '', own: '' }); } get children() { return this.kids; } get textContent() { return this.own + this.kids.map((q) => q.textContent).join(''); } set textContent(v) { this.kids = []; this.own = v; }
    set innerHTML(v) { const at = [this]; for (const [, shut, tag, more] of v.matchAll(/<(\/?)(\w+)([^>]*)>/g)) { if (shut) at.pop(); else { const q = new El(tag); q.className = /class="([^"]*)"/.exec(more)?.[1] ?? ''; at.at(-1).append(q); at.push(q); } } }
    append(...a) { for (const q of a) { q.up = this; this.kids.push(q); } } replaceChildren(...a) { this.kids = []; this.own = ''; this.append(...a); } remove() { this.up.kids = this.up.kids.filter((q) => q !== this); } setAttribute() {} focus() {} getContext() { return pen; }
    querySelector(k) { for (const q of this.kids) { const got = (k[0] === '.' ? q.className.split(' ').includes(k.slice(1)) : q.tag === k) ? q : q.querySelector(k); if (got) return got; } return null; }
    get tall() { return Math.max(1, Math.ceil(this.textContent.length / 22)) * 30; } getBoundingClientRect() { return { height: this.tall }; } get clientWidth() { return this.w ?? 340; } get clientHeight() { return this.h ?? this.tall; } get offsetHeight() { const line = this.querySelector('.r-line'); return 120 + Math.max(parseFloat(line.style.minHeight) || 36, line.tall); }
  }
  Object.assign(globalThis, { document: { createElement: (tag) => new El(tag) }, ResizeObserver: class { observe() {} disconnect() {} }, getComputedStyle: () => ({ paddingTop: '12px', paddingBottom: '14px', rowGap: '14px' }) }); t.after(() => names.forEach((k, i) => { if (was[i] === undefined) delete globalThis[k]; else globalThis[k] = was[i]; })); return Object.assign(new El('div'), { w: 360, h: 640 });
};
test('끝 화면의 글 칸은 이 판의 가장 긴 말과 뜻에 맞춰 미리 잡혀, 어느 등을 눌러도 단추가 움직이거나 덮이지 않고 지도와 글이 한 화면에 든다', async (t) => {
  const { pretend } = await at('qa/blank.mjs'); t.after(pretend()); const el = paper(t), { ending } = await at('end.mjs'), { dictionary } = await at('words.mjs'), l = lap(2, 1), g = run(l, 'guess', { seed: 1 }).g ?? start(l), end = ending(el, { lap: l, g, lang: 'mn', calm: true, dict: dictionary(null, 'mn'), sound: () => null, all: false, time: 100, before: 0, onAgain() {}, keyed: () => false });
  for (let k = 0; k < 40 && el.querySelector('.r-line').style.minHeight === undefined; k++) { await new Promise((f) => setTimeout(f, 5)); end.step(k / 8, 1 / 8); } const line = el.querySelector('.r-line'), foot = el.querySelector('.r-foot'), room = foot.offsetHeight, map = parseFloat(el.querySelector('canvas').style.height); let most = 0;
  assert.ok(map > 200 && map + room + 12 + 14 + 14 <= 640, `지도 ${map}과 글 ${room}이 640에 들지 않는다`); for (const i of end.rows.keys()) { end.ask(i); most = Math.max(most, line.tall); assert.equal(foot.offsetHeight, room, `「${line.textContent}」이 단추를 민다`); } assert.ok(most > 30, '두 줄이 되는 말이 있어야 재는 뜻이 있다'); end.close();
  const css = readFileSync(new URL('rally.css', HOME), 'utf8'), rule = (k) => css.slice(css.indexOf(`\n${k} {`)).split('}')[0]; assert.match(rule('.r-map'), /drop-shadow/); assert.match(rule('.r-foot'), /z-index: 1/, '지도의 그림자가 글을 덮는다');
});

test('앱이 건넨 기억: 다른 옷을 입고 달렸으면 배운 말과 고른 것만 이어받고, 모두 알아들은 길은 다음 길로 넘어간다', async () => {
  const { recall, cleared } = await at('game.mjs'), known = { L: 3 }, keep = { skin: 'level', known, pace: 'easy', mute: true, seed: 4, at: '900.x', time: 80, ghost: [[0, 0]], lit: [1, 1] };
  assert.equal(recall(keep, 'level'), keep); assert.deepEqual(recall(keep, 'hangul'), { known, pace: 'easy', mute: true }); assert.equal(recall(null, 'hangul'), null); assert.deepEqual([keep, { lit: [1, 0.31] }, { lit: [1, 0] }, { lit: [] }, null].map(cleared), [true, true, false, false, false]);
});
