// 그림도 소리도 없이 골목을 연다. app/main.mjs와 같은 배선이라 글자를 놓으면 진짜로 벌어진다. 그림은 목록(art.json)의 네모만 보고, 시계는 부르는 쪽이 돌린다.
import fs from 'node:fs';
import { createClock } from '../app/clock.mjs';
import { createStage } from '../app/stage.mjs';
import { createLetters } from '../app/letters.mjs';
import { createYard } from '../app/yard.mjs';
import { createPlay } from '../app/play.mjs';
import { createParticle, createTail } from '../app/grammar.mjs';
import { fit, layout } from '../app/layout.mjs';
import { known } from '../app/words.mjs';
import { look, odd } from './rest.mjs';
import { split } from '../app/hangul.mjs';
import { dice } from '../app/motion.mjs';

const map = JSON.parse(fs.readFileSync(new URL('../art/art.json', import.meta.url), 'utf8')), sets = {}, of = {};
for (const [name, s] of Object.entries(map.sheets)) for (const [k, q] of Object.entries(s.sets)) { of[k] = name; sets[k] = { ...q, n: q.f.length }; }
/** 밀린 약속을 다 풀어 준다 */
const breathe = () => new Promise(setImmediate);

export async function alley({ w = 390, h = 844, saved = {}, all = true, arcade = null } = {}) {
  const keep = { get: (k) => saved[k] ?? null, put: (k, q) => { saved[k] = q; } }, art = { map, sets, plates: {}, shades: {}, want() {}, sheet: async () => ({}), warm: async () => ({}), where: (s) => of[s] ?? null };
  const sound = { play() {}, tone() {}, loop() {}, hush() {}, say: (w) => { voice.push({ t: clock.t, word: w }); return 0.3; }, speak: (t) => { voice.push({ t: clock.t, say: t }); return 0; }, ready: (t) => { voice.push({ t: clock.t, ready: t }); }, packs: {} }, voice = [], captions = { line() {}, talk() {}, hide() {}, mean() {} };
  const seen = [], tell = (what) => (...a) => { seen.push([what, ...a]); }, show = { near: tell('near'), far: tell('far'), tempo: tell('tempo'), shoot: tell('shoot'), rest: tell('rest'), wake: async () => { seen.push(['wake']); } };
  const clock = createClock(), stage = createStage(art), menu = { here: 'play', open: null }; let size = [w, h], play;
  const view = () => layout(...fit(...size), 2), on = { pick: (l) => play.foresee(l.ch), seat: (l) => play.said(l.ch, 0.3), home: (l, how) => { if (!['hung', 'pushed', 'back'].includes(how)) play.homed(); }, change: (word, parts, how) => play.change(word, parts, how), turn: (a) => play.roll(a), tap: () => play.tap(), flip: () => play.flipped() };
  const letters = createLetters({ view: view(), on, known }), yard = createYard({ clock, stage, sound, art, letters }); play = createPlay({ clock, stage, letters, sound, captions, art, yard, keep, arcade: arcade?.(keep) ?? null, show });
  const deck = { clock, stage, sound, captions, art, acts: play.acts }, g = { clock, stage, letters, play, yard, art, menu, view, voice, keep, saved, seen, particle: createParticle(deck), tail: createTail(deck) };
  /** s초를 흘린다. until이 참이 되면 거기서 멈추고 참을 돌려준다 */
  g.run = async (s, until = null, dt = 1 / 30) => { const scene = menu.here === 'play' ? play : g[menu.here]; for (let left = s; left > 0; left -= dt) { letters.step(dt); clock.step(dt); scene.step(dt); stage.step(dt); yard.step(dt); await breathe(); if (until?.()) return true; } return false; };
  /** 낱자 하나를 자판처럼 놓는다. slot을 주면 그 자리에 */
  g.put = async (ch, slot) => { const at = () => letters.list.find((l) => l.ch === ch && l.state === 'line'); if (!at()) await g.run(3, at); const l = at(); if (!l) return false; if (slot) { l.x.jump(l.at[0]); l.y.jump(l.at[1]); letters.seat(l, slot); } else letters.send(ch); return true; };
  /** 앉은 글자를 톡 떼어 돌려보낸다 */
  g.take = (slot) => { letters.goHome(letters.slots[slot], 'tap'); on.change(letters.word(), letters.parts(), 'lifted'); };
  /** 말 하나를 만든다. 이미 맞는 글자는 그대로 둔다 */
  g.make = async (word, gap = 0.3) => { const [a, v, b] = split(word); for (const [slot, ch] of [['v', v], ['a', a], ['b', b]]) { if (ch && letters.parts()[slot] !== ch) { await g.put(ch, slot); await g.run(gap); } else if (!ch && letters.slots[slot]) { g.take(slot); await g.run(gap); } } };
  /** 손을 떼고 기다렸다가, 두 번 보아 두 번 다 이상한 것만 돌려준다. 막 걸어오는 손님은 이상한 것이 아니다 */
  g.faults = async () => { await g.run(16, () => !play.going); await g.run(4); const bad = odd(look(g)); if (!bad.length) return bad; await g.run(7); const again = odd(look(g)); return bad.filter((b) => again.some((q) => q.slice(0, 9) === b.slice(0, 9))); };
  g.size = (W, H) => { size = [W, H]; play.hang(view(), true); letters.relayout(view()); play.place(view()); };
  play.on.shop = () => {}; play.begin(view(), { fresh: true, bare: true }); await g.run(0.6); if (all) { for (const ch of 'ㅅㄷ') play.have.add(ch); play.hang(view(), true); await g.run(0.3); }
  return g;
}
export { dice };
