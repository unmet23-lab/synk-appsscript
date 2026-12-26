// 말이 찍는 길(SYNK LEVEL의 옷): 문장을 모르면 이길 수 없는지, 단원의 문형으로만 한 바퀴가 되는지, 문장마다 녹음과 답의 낱말이 있는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

const HOME = new URL('../experiences/synk-rally/', import.meta.url), at = (f) => import(new URL(f, HOME)), json = (f) => JSON.parse(readFileSync(new URL(f, HOME), 'utf8'));
const noir = await at('level/skin.mjs'), felt = await at('skin.mjs'), { SAY, FORMS, EASY, lines } = await at('level/calls.mjs'), { run, robot } = await at('robots.mjs'), { start, step, share, HAND, TICK } = await at('sim.mjs'), { buildLap, BAR, HALF, SIGHT } = await at('road.mjs'), { press } = await at('rivals.mjs'), { layout } = await at('level/view/layout.mjs'), { LINE } = await at('level/traffic.mjs'), { cars } = await at('level/view/cars.mjs'), { litLine } = await at('view/light.mjs'), { chip, pretend } = await at('qa/blank.mjs');
const vm = json('level/assets/voice.json'), decks = ['level-u13', 'level-u14'].map((n) => json(`../synk-games/decks/${n}.json`)), D = { vm };
const drive = (lap, kind, seed) => { const take = noir.taker(vm); return run(lap, kind, { seed, hand: noir.HAND.normal, heard: (c, p, g) => noir.heard(D, take, c, p, g) }); };

for (const deck of decks) {
  test(`${deck.id}: 한 바퀴의 문장이 모두 그 단원의 문형이고, 같은 문장이 되풀이되지 않는다`, () => {
    const ids = new Set(deck.items.map((i) => i.id)); for (let seed = 1; seed <= 8; seed++) { const lap = noir.road(deck, { seed }), forms = lap.parts.flatMap((p) => p.ids); assert.equal(lap.calls.length, 8); assert.equal(new Set(lap.calls.map((c) => c.id)).size, 8, `씨앗 ${seed}`); for (const f of forms) assert.ok(ids.has(f), `씨앗 ${seed}: ${f}`); assert.ok(new Set(forms).size >= 3); for (const weak of [[], [deck.items[1].id]]) assert.ok(noir.road({ ...deck, weak }, { seed }).calls.some((c) => c.who === 'radio'), `씨앗 ${seed} ${weak}: 교통 방송이 없다`); }
  });
  test(`${deck.id}: 문장을 모르는 로봇은 아는 로봇의 절반도 못 찍는다`, () => {
    const mean = (kind) => { let v = 0; for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) { const r = drive(noir.road(deck, { seed }), kind, seed); assert.ok(r.done, `${kind} 로봇이 도착하지 못했다`); v += r.light / 8; } return v; }, know = mean('know');
    assert.ok(know > 0.9, `아는 로봇 ${know}`); for (const kind of ['see', 'guess', 'sweep', 'word']) { const v = mean(kind); assert.ok(v < know / 2, `${kind} ${v.toFixed(3)}, 아는 로봇 ${know.toFixed(3)}`); }
  });
}

test('차례를 외운 손은 문장을 듣지 않고는 절반도 못 맞힌다', () => {
  const way = (p) => (p.kind === 'slow' || p.kind === 'fast' ? p.kind : p.dir < 0 ? 'L' : 'R'), HANDS = { '둘째는 천천히, 넷째는 빨리, 나머지는 왼쪽': (n) => (n === 2 ? { y: -1 } : n === 4 ? { y: 1 } : { x: -0.8 }) };
  for (const deck of decks) for (const from of [1, 9]) {
    const seen = Array.from({ length: 8 }, () => ({})), laps = Array.from({ length: 8 }, (_, i) => noir.road(deck, { seed: from + i })); for (const lap of laps) for (const p of lap.parts) seen[p.index][way(p)] = (seen[p.index][way(p)] ?? 0) + 1;
    const best = seen.reduce((a, q) => a + Math.max(...Object.values(q)), 0) / 64; assert.ok(best <= 0.5, `${deck.id} 씨앗 ${from}부터: 자리마다 가장 자주 나온 답만 외워도 ${best.toFixed(2)}를 맞힌다`); for (const [i, q] of seen.entries()) assert.ok(Object.keys(q).length > 1, `${deck.id} 씨앗 ${from}부터: ${i + 1}째 자리의 답이 늘 같다`);
    for (const [name, hand] of Object.entries(HANDS)) { let sum = 0; for (const lap of laps) { const take = noir.taker(vm), g = start(lap, { hand: noir.HAND.normal, heard: (c, p, h) => noir.heard(D, take, c, p, h) }); let n = 0, at = -9; while (!g.done && g.t < 300) { if (g.talk && g.talk.at !== at) { at = g.talk.at; n++; } step(g, g.t - at > 0.45 && g.t - at < 1.35 ? hand(n) : {}); } sum += share(g) / 8; } assert.ok(sum < 0.5, `${deck.id} 씨앗 ${from}부터 ${name}: ${sum.toFixed(2)}`); }
  }
});
test('문장마다 느린 판과 급한 판이 있고, 답을 알 수 있는 낱말이 녹음에 있다', () => {
  for (const l of lines()) assert.ok(vm[l.id]?.d > 0.4, `녹음이 없다: ${l.id} ${l.text}`);
  for (const c of Object.values(SAY)) { assert.ok(FORMS[c.form], c.id); assert.ok(c.ko.includes(c.hit), `${c.id}: ${c.hit}`); assert.ok(c.sign && c.sign.length <= 9, `${c.id}: 표지판 글 ${c.sign}`); for (const k of ['calm', 'quick']) { const m = vm[`${c.id}.0.${k}`], w = m.w.find((q) => q[0].startsWith(c.hear)); assert.ok(w, `${c.id}.${k}: ${c.hear}`); assert.ok(w[2] <= m.d + 0.05); } assert.ok(vm[`${c.id}.0.quick`].d < vm[`${c.id}.0.calm`].d, `${c.id}: 급한 판이 더 짧다`); }
});

test('쉬운 말은 길의 답과 같은 쪽이고, 뜻은 세 언어로 있다', () => {
  for (const c of Object.values(SAY)) for (const p of c.pieces) { const q = { kind: p.turn ? 'turn' : p.do, dir: (p.turn ?? p.dir) === 'L' ? -1 : 1 }, k = noir.easyKey(q); assert.ok(EASY[k], `${c.id}: ${k}`); if (/L|R/.test(k)) assert.ok(EASY[k].includes(q.dir < 0 ? '왼쪽' : '오른쪽'), c.id); }
  for (const f of Object.values(FORMS)) for (const k of ['ko', 'easy', 'mn', 'en']) assert.ok(f[k]); for (const lang of ['ko', 'mn', 'en']) { const d = noir.dictionary(decks[0], lang); for (const id of Object.keys(FORMS)) assert.ok(d.mean(id), `${lang} ${id}`); }
});

test('문장은 답할 자리보다 넉넉히 앞에서 끝난다', () => {
  for (const deck of decks) for (const seed of [1, 2]) { const lap = noir.road(deck, { seed }), take = noir.taker(vm), g = start(lap, { hand: noir.HAND.normal, heard: (c, p, h) => noir.heard(D, take, c, p, h) }), bot = robot('know'); let n = 0; while (!g.done && g.t < 300) { step(g, bot(g)); for (const e of g.events) if (e.type === 'call') { n++; const p = e.call.parts[0], ends = vm[take(g, e.call)].d, left = ((p.kind === 'after' ? p.gate : p.s0) - g.s) / Math.max(g.v, 1); assert.ok(left > ends - 0.6 || p.kind === 'after', `${e.call.id}: 말 ${ends}초, 남은 때 ${left.toFixed(1)}초`); } } assert.equal(n, 8); }
});

test('두 옷은 게임이 쓰는 문을 똑같이 갖는다', () => { for (const k of Object.keys(felt)) assert.equal(typeof noir[k], typeof felt[k], k); for (const [k, h] of Object.entries(noir.HAND)) assert.ok(h.base < h.top && k in HAND); });

test('그림 받는 파일은 다른 코드를 부르지 않는다. 부르면 느린 휴대폰에서 첫 그림이 늦어진다', () => { for (const [f, ok] of [['view/art.mjs', []], ['level/view/art.mjs', ['../../view/art.mjs']]]) assert.deepEqual([...readFileSync(new URL(f, HOME), 'utf8').matchAll(/^(?:import|export)\b[^'\n]*?from '([^']+)'/gm)].map((m) => m[1]).filter((q) => !ok.includes(q)), [], f); });

test('「터널을 나오는 대로」는 굴을 나온 뒤에야 망설임을 세고, 앱에서 배운 문형은 뜻부터 보이지 않는다', () => {
  const deck = { ...decks[0], known: decks[0].items.map((i) => i.id) }, lap = noir.road(deck, { seed: 1 }), p = lap.parts.find((q) => q.kind === 'after'), take = noir.taker(vm); assert.ok(p, '나오는 대로가 든 길이 아니다');
  const g = start(lap, { hand: noir.HAND.normal, at: p.gate - 190, heard: (c, q, s) => noir.heard(D, take, c, q, s) }), C = noir.coach({}, { taught: noir.taught(deck), fresh: true }); let inside = 0, shown = null;
  while (g.s < p.gate + 60 && g.t < 40) { step(g, { x: 0, y: 0 }); const c = C.step(g, g.events); if (c?.part !== p) continue; if (g.s < p.gate - 7) { assert.ok(!c.show && !c.mean, '굴속인데 글이나 뜻이 떴다'); inside++; } else if (c.show && !shown) shown = { s: g.s, mean: c.mean }; }
  assert.ok(inside > 60, '굴속에서 말이 나오지 않았다'); assert.ok(shown && !shown.mean, '나온 뒤에도 못 움직이면 먼저 글이 떠야 한다');
});

test('굴속에서부터 누르고 나온 손은 답이 아니고, 나온 뒤에 새로 움직인 손이 답이다', () => {
  for (const id of ['tunL', 'tunR', 'clear', 'block', 'soon']) for (const early of [45, 12, 0]) { const lap = buildLap([{ zone: 'tunnel', call: SAY[id] }, { zone: 'bridge', call: SAY.time }]), p = lap.parts[0], g = start(lap, { hand: noir.HAND.normal }), C = noir.coach({}); while (!g.ask && g.t < 40) { step(g, { x: g.s >= p.gate - early ? p.dir * 0.85 : 0 }); C.step(g, g.events); } if (!early) assert.ok(g.result[0].ms < 600, `굴속에서 기다린 시간까지 ${g.result[0].ms}ms로 적혔다`); assert.deepEqual([C.log[0].right, g.result[0].level > 0.3], [!early, !early], `${id} ${early ? `나오기 ${early}m 앞부터` : '나온 뒤'}`); }
  for (const pace of ['easy', 'normal', 'fast']) for (const [from, to, ok] of [[-6, -1, false], [-3, 60, true], [0, 60, true], [4, 60, true]]) { const lap = buildLap([{ zone: 'tunnel', call: SAY.tunL }, { zone: 'bridge', call: SAY.time }]), p = lap.parts[0], g = start(lap, { hand: noir.HAND[pace] }), C = noir.coach({ 'u13.g01': 3 }, { taught: () => true }); let out = 0, moved = 0; while (!g.ask && g.t < 40) { if (g.s >= p.gate) out ||= g.t; const go = g.s >= p.gate + from && g.s < p.gate + to; if (go) moved ||= g.t; step(g, go ? { x: p.dir * 0.85 } : {}); C.step(g, g.events); } assert.equal(C.log[0].right, ok, `${pace}: 굴 밖 ${from}m에서 ${to}m까지 끈 손`); if (ok) assert.ok(Math.abs((C.log[0].ms ?? 0) - Math.max(0, moved - out) * 1000) < 18, `${pace}: 굴 밖 ${from}m에서 움직인 손이 ${C.log[0].ms}ms로 적혔다`); }
  const v = (y) => { const lap = buildLap([{ zone: 'tunnel', call: SAY.tunL }, { zone: 'bridge', call: SAY.time }]), g = start(lap, { hand: noir.HAND.normal }); while (g.s < lap.parts[0].gate + 34) step(g, { x: 0, y: g.s > lap.parts[0].gate ? y : 0 }); return g.v; }; assert.ok(v(-1) < v(0) * 0.85, '굴을 나온 뒤에 아래로 끌어도 차가 느려지지 않는다');
});

test('처음 만난 문형은 뜻을 말과 함께 보이니, 그 뒤에 맞힌 답은 도움을 받은 것이다', () => {
  for (const id of ['turnR', 'map', 'ice']) { const lap = buildLap([{ zone: 'namsan', call: SAY[id] }], { lead: 284, run: 182 }), p = lap.parts[0], take = noir.taker(vm), g = start(lap, { hand: noir.HAND.normal, heard: (c, q, h) => noir.heard(D, take, c, q, h) }), C = noir.coach({}); let seen = 0; while (!C.log.length && g.t < 30) { const go = seen && g.t > seen + 0.6; step(g, go ? { x: p.dir * 0.7, y: p.kind === 'slow' ? -1 : 0 } : {}); const c = C.step(g, g.events); if (c?.mean) seen ||= g.t; } assert.ok(seen && seen < g.result[0].open - 0.5, `${id}: 뜻이 말과 함께 뜨지 않았다`); assert.deepEqual([C.log[0].right, C.log[0].first], [true, false], id); }
});

test('느긋하게 달려도 말은 답할 자리의 8초 안에서 나오고, 앞지르는 차는 우리와 겹치지도 차도 밖으로 나가지도 않는다', () => {
  for (const deck of decks) {
    const lap = noir.road(deck, { seed: 1 }), take = noir.taker(vm), heard = (c, p, h) => noir.heard(D, take, c, p, h); { const g = start(lap, { hand: noir.HAND.easy, heard }), bot = robot('know'), at = new Map(); while (!g.done && g.t < 300) { step(g, bot(g)); for (const e of g.events) if (e.type === 'call') at.set(e.call.parts[0], g.t); for (const [p, t] of at) if (g.s >= p.s0) { at.delete(p); assert.ok(g.t - t < 8.1, `${lap.calls[p.call].id}: ${(g.t - t).toFixed(1)}초 앞`); } } }
    for (const pace of ['easy', 'normal', 'fast']) for (const who of ['바로 알아들은 손', '멈춘 손', '틀리게 밟은 손']) { const g = start(lap, { hand: noir.HAND[pace], heard }), C = noir.coach({}, { fresh: true }), bot = robot('know'), at = new Map(), press = () => ({ y: g.talk && g.t > g.talk.at + 0.6 && g.t < g.talk.at + 4.6 ? -1 : 0 }); while (!g.done && g.t < 300) { step(g, who === '멈춘 손' ? {} : who === '틀리게 밟은 손' ? press() : bot(g)); C.step(g, g.events); for (const e of g.events) if (e.type === 'call') at.set(e.call.parts[0], g.t); for (const [p, t] of at) if (g.s >= p.s0) { at.delete(p); assert.ok(g.t - t < 8.01, `${pace} ${lap.calls[p.call].id}: 처음 온 사람의 ${who}, ${(g.t - t).toFixed(2)}초 앞`); } } }
    for (const pace of ['easy', 'normal', 'fast']) { const g = start(lap, { hand: noir.HAND[pace], heard }), team = noir.crew(lap); let far = 0, deep = 0, met = 0; while (g.ask <= 3 && g.t < 120) { step(g, { x: Math.sin(g.t * 4), y: 0.6 }); team.step(g, 1 / 120, []); for (const c of team.cars) if (c.on) { met++; far = Math.max(far, Math.abs(c.x)); deep = Math.max(deep, press(g, c)?.deep ?? 0); } } assert.ok(met > 100 && far <= HALF && deep < 0.15, `${deck.id} ${pace}: 가운데에서 ${far.toFixed(2)}m, 겹침 ${deep.toFixed(2)}m`); }
  }
});
test('빨리: 답이 정해지기 전에는 다른 차가 보이지도 들리지도 않는다. 알아들으면 앞차 둘을 제치고, 놓치면 뒤차가 봉이 내려오기 전에 우리를 앞질러 건널목을 지난다', () => {
  const HANDS = { '멈춘 손': () => ({}), '왼쪽만 미는 손': () => ({ x: -0.8 }), '늦게 민 손': (g, p) => ({ y: g.s > p.s0 - 34 ? 0.8 : 0 }), '듣자마자 민 손': (g, p) => ({ y: g.talk?.call.index === p.call && g.t > g.talk.at + 0.4 ? 1 : 0 }) };
  for (const deck of decks) for (const pace of ['easy', 'normal', 'fast']) for (const who of ['아는 손', ...Object.keys(HANDS)]) {
    const lap = noir.road(deck, { seed: 1 }), take = noir.taker(vm), g = start(lap, { hand: noir.HAND[pace], heard: (c, p, h) => noir.heard(D, take, c, p, h) }), team = noir.crew(lap), know = robot('know'), p = lap.parts.find((q) => q.kind === 'fast'), bar = p.s0 + BAR, name = `${deck.id} ${pace} ${who}`, met = { pass: 0, passed: 0 }; let gone = 0;
    while (g.s < bar + 110 && g.t < 120) {
      step(g, HANDS[who]?.(g, p) ?? know(g)); const events = team.step(g, TICK, []), ok = g.result[p.index].level > 0.3, open = !ok && g.s < p.s0 - SIGHT - 6;
      for (const c of team.cars) if (c.part === p && c.on) { assert.ok(!open, `${name}: 답하기 전에 다른 차가 보였다`); if (c.gap < 0 && !gone && c.s > bar) gone = bar - g.s; } for (const e of events) if (e.who === 'car') { assert.ok(!open, `${name}: 답하기 전에 스치는 소리가 났다`); met[e.type]++; }
    }
    const knew = who === '아는 손' || who === '듣자마자 민 손'; assert.deepEqual(met, knew ? { pass: 2, passed: 0 } : { pass: 0, passed: 1 }, name); if (!knew) assert.ok(gone > 44, `${name}: 우리가 봉 ${gone.toFixed(0)}m 앞일 때 뒤차가 지났다. 44m면 봉이 다 내려와 있다`);
  }
});
test('앞지르다 우리에게 막힌 뒤차는 물러나 봉 앞에 선다. 우리를 파고들지도, 뒤로 달리지도, 닫힌 봉을 지나지도 않는다', () => {
  const HANDS = { '흔드는 손': (g, d) => ({ x: d > -90 ? Math.sin(g.t * 4) : 0, y: d > -35 ? 1 : 0 }), '밟으며 왼쪽으로 붙는 손': (g, d) => ({ x: d > -32 && d < -17 ? -1 : 0, y: d > -35 ? -1 : 0 }), '잠깐 왼쪽으로 붙는 손': (g, d) => ({ x: d > -16 && d < 14 ? -1 : 0 }) };
  for (const deck of decks) for (const pace of ['easy', 'normal', 'fast']) for (const [who, hand] of Object.entries(HANDS)) {
    const lap = noir.road(deck, { seed: 1 }), p = lap.parts.find((q) => q.kind === 'fast'), bar = p.s0 + BAR, take = noir.taker(vm), g = start(lap, { hand: noir.HAND[pace], heard: (c, q, h) => noir.heard(D, take, c, q, h) }), team = noir.crew(lap), c = team.cars.find((q) => q.part === p && q.gap < 0), name = `${deck.id} ${pace} ${who}`; let last = null, deep = 0;
    while (g.s < bar + 90 && g.t < 120) { step(g, hand(g, g.s - p.s0)); team.step(g, TICK, []); if (!c.on) { last = null; continue; } deep = Math.max(deep, press(g, c)?.deep ?? 0); if (last !== null) { assert.ok(c.s >= last - 1e-9, `${name}: 뒤로 달렸다`); assert.ok(!(last < bar - 0.8 && c.s >= bar - 0.8 && bar - g.s < 44 && !g.result[p.index].waited), `${name}: 우리가 봉 ${(bar - g.s).toFixed(0)}m 앞일 때 닫힌 봉을 지났다`); } last = c.s; } assert.ok(deep < 0.15, `${name}: ${deep.toFixed(2)}m 파고들었다`);
  }
});
test('같은 손놀림이면 화면을 초당 몇 장 그리든 같은 때에 도착한다', () => {
  for (const [K, deck, sound] of [[noir, decks[0], vm], [noir, decks[1], vm], [felt, json('../synk-games/decks/hangul-w8.json'), json('assets/voice.json')]]) { let trace = null; const got = []; for (const every of [2, 4, 8]) {          // 60장, 30장, 15장
    const lap = K.road(deck, { seed: 1, rung: 1 }), take = K.taker(sound), g = start(lap, { hand: K.HAND.easy, heard: (c, p, h) => K.heard({ vm: sound }, take, c, p, h) }), C = K.coach({}, { fresh: true }), bot = robot('see', 1), bag = [], first = !trace; if (first) trace = []; let i = 0;
    while (!g.done && g.t < 300) { if (first) trace.push({ ...bot(g) }); step(g, trace[i] ?? {}); bag.push(...g.events); i++; if (i % every === 0 || g.done) { C.step(g, bag); bag.length = 0; } } got.push(+g.t.toFixed(3)); } assert.deepEqual(got, [got[0], got[0], got[0]], deck.id); }
});

test('막힌 길에 줄 선 차들은 나와서 차선을 바꾼 우리와 겹치지 않고, 그 길로 들었으면 저만치 멀어진 뒤에야 사라진다', () => {
  for (const pace of ['easy', 'normal', 'fast']) for (const wrong of [false, true]) {
    const lap = buildLap([{ zone: 'river', call: SAY.jam }, { zone: 'town', call: SAY.here }], { gap: 205, lead: 284, run: 182 }), p = lap.parts[0], g = start(lap, { hand: noir.HAND[pace] }), team = noir.crew(lap), j = team.jams[0]; let deep = 0, last = 0, on = 0;
    while (g.s < p.s1 + 190 && g.t < 60) { step(g, { x: !g.talk ? 0 : g.s > p.s1 - 12 ? -p.dir * (wrong ? -1 : 1) : p.dir * (wrong ? -0.8 : 0.8) }); team.step(g, 1 / 120, []); if (!j.on) continue; on++; last = j.s - g.s; for (const ahead of LINE) deep = Math.max(deep, press(g, { s: j.s + ahead + 2, x: j.x, yaw: 0 })?.deep ?? 0); }
    assert.ok(on > 200 && !j.on && deep < 0.15, `${pace} ${wrong ? '막힌 길' : '뚫린 길'}: 겹침 ${deep.toFixed(2)}m`); if (wrong) assert.ok(last > 90, `${pace}: ${last.toFixed(0)}m 앞에서 사라졌다`);
  }
});

test('같은 길을 다시 달리면 지난번의 내가 보이고, 다시 시작한 판은 앞 판의 차들을 붙들지 않는다', async () => {
  const deck = decks[0], l = noir.road(deck, { seed: 1 }), keep = { time: 90, at: l.id, ghost: Array.from({ length: 200 }, (_, i) => [l.begin + i * 12, 1]) }, drawn = [], others = cars({ tris: 0, colorMask() {} }, { cost: { thin: 9, dot: 4, mote: 2 }, aim() {}, draw: (o) => drawn.push(o.ghost), glass() {} }, { cost: 1, draw() {} });
  assert.ok(!noir.crew(noir.road(deck, { seed: 2 }), null, keep).self, '다른 길인데 지난번의 내가 나왔다'); assert.ok(!noir.crew(l, null, {}).self); const g = start(l); g.t = 20; g.s = keep.ghost[40][0] - 8; let team = noir.crew(l, g, keep); team.step(g, TICK); others.gather(g, l, team, [], [], 0); others.fit(99); others.draw({}); assert.equal(drawn.length, 0); others.ghost({}); assert.ok(drawn.length && drawn.every((k) => k > 0.9), `지난번의 내가 안 보인다 ${drawn}`);
  Object.assign(team.cars[0], { on: true, s: g.s + 30 }); others.gather(g, l, team, [], [], 0); others.fit(99); assert.equal(others.count, 2); const old = team.cars.map((c) => new WeakRef(c)); team = null; others.gather(g, l, null); setFlagsFromString('--expose-gc'); const gc = runInNewContext('gc'); await new Promise((f) => setTimeout(f)); gc(); assert.equal(old.filter((r) => r.deref()).length, 0, '앞 판의 차가 기억에 남았다');
});
test('목소리가 없는 판에서 머뭇거리면 쉬운 말과 화살표가 글로 뜬다', () => {
  for (const known of [true, false]) { const deck = { ...decks[0], known: known ? decks[0].items.map((i) => i.id) : [] }, lap = noir.road(deck, { seed: 1 }), g = start(lap, { hand: noir.HAND.normal, heard: () => 2 }), C = noir.coach({}, { taught: noir.taught(deck), quiet: () => true }), dict = noir.dictionary(deck, 'mn'); let way = null; const cue = noir.prompter({ hud: { hear() {}, say() {}, guide() {}, hide() {}, easy(text, dir) { way = [text, dir]; } }, dict }); while (!g.ask && g.t < 30) { step(g, {}); const c = C.step(g, g.events); if (!g.ask) cue.step({ coach: C, now: c, g, T: g.t, sound: null }); } assert.deepEqual(way, lap.parts[0].dir < 0 ? [EASY.L, 'L'] : [EASY.R, 'R']); }
});

test('소리를 끄고 미리 움직여도 문장이 글로 뜨고, 읽은 것으로 적힌다', () => {
  for (const deck of decks) for (const seed of [1, 2]) { const lap = noir.road(deck, { seed }), take = noir.taker(vm), g = start(lap, { hand: noir.HAND.normal, heard: (c, p, q) => noir.heard(D, take, c, p, q) }), C = noir.coach({}, { taught: () => true, quiet: () => true }); let shown = false; while (!C.log.length && g.t < 30) { const age = g.talk ? g.t - g.talk.at : 0; step(g, { x: age > 0.35 && age < 0.75 ? lap.parts[0].dir * 0.8 : 0 }); const c = C.step(g, g.events); shown ||= !!c?.show && !c.done; } assert.deepEqual([shown, C.log[0].how], [true, 'read'], `${deck.id} 씨앗 ${seed}`); }
});

test('답을 알려 주는 표지와 노면 표시는 그 문장을 알아들어야 켜진다. 앞 문장의 불로는 켜지지도, 번져 온 빛에 물들지도 않는다', () => {
  let px = null; const gl = chip(), line = litLine(gl); gl.texSubImage2D = (...a) => { px = a.find((q) => q?.BYTES_PER_ELEMENT); }; const seen = (g, s) => { line.clear(); for (let i = 0; i < 180; i++) line.update(g.lit, s, 1 / 60); const a = Math.floor(s / 2), v = (k) => (px[k * 4] / 255) * 1.25; return v(a) + (v(a + 1) - v(a)) * (s / 2 - a); };          // 그래픽 칩이 읽는 그대로의 빛. 켜진 칸은 앞뒤로 번진다
  let n = 0; for (const deck of decks) for (const seed of [1, 2, 3, 4, 5]) {
    const lap = noir.road(deck, { seed }), out = layout(lap), lamps = (on) => { const lit = new Float32Array(Math.ceil(lap.length / 2) + 1); for (const p of lap.parts) if (on(p)) lit.fill(1, Math.ceil(p.from / 2), Math.floor(p.to / 2) + 1); return { lit }; };
    for (const q of [...out.signs.filter((s) => s.ok), ...out.marks.filter((m) => m.kind !== 4).map((m) => ({ ...m, part: lap.parts.find((p) => m.lit >= p.from && m.lit <= p.to) }))]) { n++; assert.ok(q.part, `씨앗 ${seed}: 맡은 문장이 없는 노면 표시`); const name = `${deck.id} 씨앗 ${seed} ${q.text ?? q.kind}`, before = seen(lamps((p) => p !== q.part), q.lit), after = seen(lamps((p) => p === q.part), q.lit); assert.equal(before, 0, `${name}: 앞 문장의 불이 ${before.toFixed(2)}만큼 스민다`); assert.ok(after > 0.95, `${name}: 알아들어도 ${after.toFixed(2)}만큼만 켜진다`); }
  } assert.ok(n > 100);
});

test('시내를 달리다가 가게 그림이 늦게 붙은 장에도 세모가 한도를 넘지 않는다', async (t) => {
  t.after(pretend()); const gl = chip(), view = await noir.stage({ getContext: () => gl, parentElement: null }, { art: await noir.art() }), lap = noir.road(decks[0], { seed: 1 }), g = start(lap, { hand: noir.HAND.normal }), team = noir.crew(lap), bot = robot('know'), go = () => { step(g, bot(g)); team.step(g, TICK, []); };
  view.resize(390, 844, 2); view.build(lap); while (g.s < 2250 && g.t < 200) go(); let late = await (await noir.art()).later(), most = 0; for (let n = 0; n < 40; n++) { for (let k = 0; k < 4; k++) go(); if (n > 3 && late && view.join(late)) late = null; most = Math.max(most, view.draw(g, 1 / 30, { events: [], friends: team }).tris); }
  assert.ok(!late && !g.done, `가게가 안 붙었다 ${g.s.toFixed(0)}m`); assert.ok(most <= 75000, `한 장에 세모 ${most}개`);
});

test('불을 다 켠 다음에는 늘 다른 길이 나온다. 문형이 셋뿐인 단원에서도 같은 길이 두 번 이어지지 않는다', async () => {
  const { onto } = await at('game.mjs'); for (const deck of [...decks, { ...decks[1], items: decks[1].items.filter((i) => i.id === 'u14.g01') }]) for (let seed = 1; seed <= 20; seed++) { const keep = { seed, rung: 0 }; keep.at = noir.road(deck, keep).id; onto(noir, deck, keep); assert.notEqual(noir.road(deck, keep).id, keep.at, `${deck.id} 씨앗 ${seed}`); assert.ok(keep.seed > seed && keep.seed < seed + 6); }
});

test('앱에 돌려주는 기록은 묶음에 있는 문형만 담는다', () => {
  const d = noir.dictionary(decks[0], 'mn'), log = [{ key: 'u13.g01', right: true, first: true, how: 'hear', ms: 900 }, { key: 'u14.g01', right: true, first: false, how: 'hear' }]; assert.deepEqual(noir.items(log, d), [{ id: 'u13.g01', right: true, first: true, how: 'hear', ms: 900 }]);
});
