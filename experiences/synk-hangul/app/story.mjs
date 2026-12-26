// 첫 1분: 꺼진 밤 골목에서 불을 만들고, 불이 물이 되고, 물이 문이 되고, 문을 돌려 곰을 만난다. 글로 설명하지 않는다.
// 다음에 할 일은 늘 골목에서 먼저 벌어진다(가방에 불이 옮겨붙는다, 벽에 문이 그려져만 있다, 틀이 저 혼자 까딱인다).
import { STAGE } from './layout.mjs';
import { HOME } from './stage.mjs';
import { join, split } from './hangul.mjs';

/** 뒤집어도 같은 것이 그 자리에서 도는 물건 */
export const CENTER = { door: [0.2, 0.55] };
/** 몽글이 문을 넘기려고 서는 자리와, 할 때마다 문이 넘어가는 각(라디안). 반 바퀴에는 못 미친다 */
const PUSH = STAGE - 0.42, HEAVE = [-1.25, -1.95, -2.50];

const WOOL = [0.05, 0.20, 0.55];
/** 뒤집힌 문이 뛰어내려 납작 눌리고, 파란 양털이 터진 사이에 곰이 솟는다. 장마다 나는 소리와 흩날리는 부스러기 */
export const doorBear = (stage, sound, T) => (i) => {
  const [x, y] = [T.x.x, T.y.x], k = T.size.x; if (i === 2) sound.play('plop', { rate: 0.85 }); if (i === 3) sound.play('thud'); if (i === 4) sound.play('stretch', { rate: 1.7, gain: 0.45 });
  if (i === 6) { sound.play('stretch', { rate: 0.8 }); sound.play('pop', { rate: 0.72 }); stage.tufts(x, y + 0.42 * k, 12, WOOL, false, 2.8, 0.34); stage.M.q.kick(-7); stage.bag.q.kick(5); }
  if (i === 7) sound.play('pop', { rate: 1.15, gain: 0.7 }); if (i === 10) { sound.play('thud', { rate: 1.25, gain: 0.8 }); stage.tufts(x, y + 0.05, 5, WOOL, false, 1.4, 0.24); } if (i === 12) sound.play('brush', { rate: 1.25 }); if (i === 13) { sound.play('pop', { rate: 1.45, gain: 0.5 }); stage.tufts(x + 0.10, y + 1.0 * k, 4, WOOL, false, 1.2, 0.08); }
};

export function createFirst({ clock, stage, letters, sound, yard }) {
  const { I, thing: T, M, bag } = stage, F = { at: 'fire', done: false }, popped = doorBear(stage, sound, T);
  /** 몽글의 말. 글자 소리가 끝날 즈음 얹는다 */
  const says = (line, late = 0.45, o = {}) => sound.say(`m-${line}`, { from: 'say', late, gain: 0.9, ...o });
  /** 자리를 떠나면 하던 일은 거기서 끝난다. 떠나느라 멎은 그림을 다 본 것으로 알고 다음 대목으로 넘어가지 않는다 */
  let trip = 0; const here = (p) => { const me = trip; return p.then((ok) => (me === trip ? ok : new Promise(() => {}))); }, play = (...a) => here(T.play(...a)), ember = (...a) => here(stage.ember(...a));
  let now = null, idle = 0, need = null;
  const want = (word) => { const s = split(word); letters.want = [{ slot: 'a', ch: s[0] }, { slot: 'v', ch: s[1] }, { slot: 'b', ch: s[2] }].filter((q) => q.ch); };
  /** 글자가 바뀔 때마다 부른다 */
  F.change = (word, parts, how) => { idle = 0; now = word; F.onChange?.(word, parts, how); };
  F.touch = () => { idle = 0; };
  /** 틀이나 앉은 글자를 톡 치면 놓인 데까지 다시 말하고, 골목의 그것이 제 이름에 들썩인다 */
  F.tap = () => { const { a, v, b } = letters.parts(); if (!a && !v) return; sound.say(join(a ?? 'ㅇ', v ?? 'ㅡ', b ?? ''), { late: 0.05 }); if (!T.hidden) T.kick(-7); };
  /** 골목에 선 것을 누르면 저마다 대답한다. 문을 두드리면 몽글이 와서 한 번 더 넘겨 본다 */
  let grip = null; const POKED = { fire: '불', water: '물', door: '문', door_open: '문', bear: '곰', ball: '공' };
  F.find = (x, y, pad) => yard.who(x, y, pad);
  F.down = (x, y, touch) => { const q = yard.who(x, y, touch ? 0.05 : 0.02); if (!q) return false; grip = q; yard.press(q); return true; }; F.move = () => {};
  F.up = () => { const q = grip; grip = null; yard.let(); if (!q) return; if (q.who === 'mongle') yard.mongle(); else if (q.who === 'bag') { yard.bag(); if (!bagged && F.at !== 'water') { bagged = true; says('bag', 0.12); } } else if (q.T && !q.T.hidden) { yard.thing(q.T, POKED[q.T.set] === now ? now : null); if (F.at === 'bear' && q.T.set === 'door') idle = 9; } }; let bagged = false;
  F.step = (dt) => { idle += dt; F.tick?.(dt); };
  const count = () => Object.values(letters.parts()).filter(Boolean).length;
  /** 이 말이 될 때까지 기다린다. 가만히 있으면 필요한 글자가 스스로 틀로 폴짝 다녀온다 */
  async function made(word, chars) {
    need = chars; idle = 0; let first = true;
    F.tick = () => { if (idle > (first ? 2.6 : 5.2) && !letters.held && !letters.hoop.hold) { idle = 0; first = false; const ch = need.find((c) => letters.list.some((l) => l.ch === c && l.state === 'line') && letters.want.some((q) => q.ch === c && letters.slots[q.slot]?.ch !== c)); if (ch) { letters.beckon(ch); sound.play('peg', { gain: 0.7 }); } } };
    await clock.until(() => now === word); F.tick = null; letters.loose = null;
  }
  /** 넓은 화면에서 어느 쪽 줄에 걸리는가(0 왼쪽, 1 오른쪽). 좁은 화면은 줄이 하나다 */
  const SIDE = { ㄹ: 1, ㄴ: 1, ㅇ: 1, ㄱ: 1 };
  const arrive = (ch, order) => { const l = letters.add(ch, { from: SIDE[ch] ? 'right' : 'left', order, line: SIDE[ch] ?? 0 }); sound.play('pulley'); return l; };

  /** 1. 불 */
  async function fire() {
    F.at = 'fire'; M.feel('cold'); want('불');
    F.onChange = (word, parts, how) => {                        // 하나 놓으면 불티, 둘이면 불씨
      const n = count(); if (word === '불') return;
      if (n === 0) { T.clear(); I.fire.to = 0; } else if (n === 1) { T.clear(); I.fire.to = 0; if (how !== 'lifted') { I.fire.kick(2.6); stage.sparks(STAGE, 0.02, 7, { up: 0.8, wide: 0.35, life: 0.6 }); sound.play('spark'); } } else { T.play('fire_in', { from: 0, to: 1, loop: true }); I.fire.to = 0.16; if (how !== 'lifted') { sound.play('ember'); stage.steam(STAGE - 0.05, 0.14, 1, { size: 0.12, spread: 0.02, rise: 0.42, tint: [0.36, 0.33, 0.33] }); clock.wait(0.35).then(() => { if (F.at === 'fire' && count() === 2) stage.steam(STAGE + 0.05, 0.16, 1, { size: 0.10, spread: 0.02, rise: 0.5, tint: [0.36, 0.33, 0.33] }); }); stage.sparks(STAGE, 0.02, 4, { up: 0.6, wide: 0.2 }); } }
    };
    const shiver = () => { if (F.at !== 'fire') return; if (M.mood === 'cold') { sound.play('shiver', { gain: 0.8 }); if (n0 % 3 === 0) says('cold', 0.25); n0 += 1; } clock.wait(3.4).then(shiver); }; let n0 = 0; clock.wait(1.2).then(shiver);
    await made('불', ['ㅂ', 'ㅜ', 'ㄹ']); F.onChange = null; F.at = 'fire-on';
    sound.play('ignite'); sound.loop('fire', 1, 1.2); I.fire.to = 1; I.fire.kick(9); stage.flash.kick(9); M.feel('wow'); stage.sparks(STAGE, 0.15, 26, { up: 1.7, wide: 0.6, life: 1.3 });
    for (const k of ['a', 'v', 'b']) if (letters.slots[k]) letters.slots[k].glow = 0.9;
    await play('fire_in', { from: 2 }); T.play('fire', { loop: true });
    says('wow', 0.10); await clock.wait(0.15); M.feel('joy'); M.jump(0.09, 2); I.hill1.to = 0.8; await clock.wait(0.10);
    stage.ember([STAGE - 0.05, 0.62], HOME.lamp, 0.8).then(() => { if (F.at === 'left') return; sound.play('lamp'); I.lamp.to = 1; stage.sparks(HOME.lamp[0], HOME.lamp[1] - 0.05, 8, { up: 0.3, wide: 0.4, life: 0.6 }); });
    await clock.wait(0.85); says('warm', 0.05); M.jump(0.05, 1); await clock.wait(0.95); M.feel('look');
  }
  /** 2. 불이 커져 가방에 옮겨붙는다 → 물 */
  async function water() {
    F.at = 'water'; T.grow.to = 1.36; I.fire.to = 1.22; I.fire.kick(3); sound.play('flare'); stage.sparks(STAGE - 0.1, 0.1, 20, { up: 1.2, wide: 0.9 });
    await clock.wait(0.30); await ember([STAGE - 0.2, 0.40], [HOME.bag[0] + 0.08, 0.19], 0.45); bag.burnt = 1; bag.q.kick(-7); sound.play('spark'); M.feel('wow'); says('bag', 0.12); M.walk(-0.70, 0.07);
    let smoke = true; (async () => { while (smoke) { stage.steam(HOME.bag[0] + 0.09, 0.20, 2, { size: 0.17, spread: 0.02, rise: 0.5, tint: [0.30, 0.29, 0.32], life: 1.5 }); if (M.mood !== 'wow' && !M.hop) { M.jump(0.03, 1, 0.3); } await clock.wait(0.55); } })();
    await clock.wait(0.35); arrive('ㅁ', -1); want('물'); letters.loose = 'a'; await clock.wait(0.35); M.feel('front');
    await made('물', ['ㅁ', 'ㄹ', 'ㅜ']); smoke = false; F.at = 'water-on';
    sound.play('sizzle'); sound.loop('fire', 0, 0.25); I.fire.zeta = 1; I.fire.to = 0; T.grow.to = 1; M.feel('wow');
    clock.wait(0.30).then(() => stage.steam(STAGE, 0.25, 16, { size: 0.52, spread: 0.26, rise: 0.75 })); clock.wait(0.62).then(() => { sound.play('splash'); stage.drops(STAGE, 0.18, 16); });
    await play('fire_water'); T.play('water', { loop: true }); sound.loop('water', 1, 0.6);
    stage.drops(HOME.bag[0] + 0.05, 0.25, 6, { up: 0.6, wide: 0.3 }); bag.q.kick(-5); stage.steam(HOME.bag[0] + 0.07, 0.22, 4, { size: 0.2, spread: 0.04 });
    await clock.wait(0.2); says('phew', 0.05); M.feel('joy'); M.walk(HOME.mongle[0], 0.07); await clock.wait(0.60);
  }
  /** 3. 벽에는 문이 그려져만 있다 → 문 */
  async function door() {
    F.at = 'door'; stage.stitch.to = 1; M.feel('look'); says('huh', 0.30); await clock.wait(0.30);
    M.walk(HOME.mongle[0] + 0.10, 0.06); await clock.wait(0.20); arrive('ㄴ', 9); want('문'); letters.loose = 'b'; await clock.wait(0.35); M.walk(HOME.mongle[0], 0.05);
    await made('문', ['ㄴ', 'ㅁ', 'ㅜ']); F.at = 'door-on'; M.feel('wow'); sound.loop('water', 0, 0.8); sound.play('surge'); stage.stitch.to = 0;
    await play('water_door', { onFrame: (i) => { if (i === 3) stage.drops(STAGE, 0.75, 7, { up: 1.0, wide: 1.15, size: 0.62 }); if (i === 9) { sound.play('plank'); T.kick(-4); } if (i === 11) sound.play('pop', { rate: 0.9 }); if (i === 12) sound.play('pop', { rate: 1.12 }); } });
    T.show('door'); await clock.wait(0.25); sound.play('open'); I.door.to = 1; await play('door_open'); I.win.to = 0.85; sound.play('window'); I.hill2.to = 0.55;
    says('door', 0.05); M.feel('joy'); M.jump(0.09, 1); await clock.wait(0.62);
  }
  /** 4. 닫힌 문을 몽글이 들어 넘기려다 놓친다. 틀도 함께 돌아간다 → 마저 돌리면 곰 */
  async function bear() {
    F.at = 'bear'; M.walk(HOME.mongle[0] + 0.24, 0.08); M.feel('look'); await clock.wait(0.50);
    I.door.to = 0; sound.play('open', { rate: 1.35, gain: 0.6 }); await play('door_open', { from: 6, to: 0 }); T.show('door'); sound.play('shut'); M.feel('wow'); M.walk(HOME.mongle[0], 0.09); says('gasp', 0.06);
    T.mid = CENTER.door; letters.hoop.free = true; let tries = 0; const mine = () => Boolean(letters.hoop.hold || letters.held || letters.hoop.flip) || F.at !== 'bear' || now !== '문';
    /** 문의 글자를 떼어 버렸으면 틀이 까딱이는 대신 그 글자가 길을 보인다 */
    const lost = () => { want('문'); return letters.want.find((q) => letters.slots[q.slot]?.ch !== q.ch && letters.list.some((l) => l.ch === q.ch && l.state === 'line')); };
    /** 몽글이 문을 밀어 넘긴다. 문도 틀도 함께 돌아가다가 힘이 모자라 도로 쿵 떨어지고 몽글이 튕겨 난다. 할 때마다 조금 더 넘어간다 */
    const heave = async () => {
      const a = HEAVE[Math.min(tries, HEAVE.length - 1)]; tries += 1; M.feel('look'); await clock.wait(M.walk(PUSH, 0.05)); if (mine()) return;
      M.feel('cowershut'); M.lean = -0.16; M.shake = 1.25; M.q.kick(-7); sound.play('stretch', { rate: 0.62 }); sound.play('turn', { gain: 0.9, rate: 0.9 }); letters.heave(a); clock.wait(0.6).then(() => { if (letters.hoop.show) sound.play('stretch', { rate: 0.85, gain: 0.8 }); }); await clock.until(() => !letters.hoop.show); M.lean = M.shake = 0; if (mine()) { M.feel('wow'); return; }
      sound.play('thud'); sound.play('shut', { gain: 0.6 }); T.kick(-9); bag.q.kick(9); stage.steam(STAGE, 0.03, 5, { size: 0.20, spread: 0.26, rise: 0.12, life: 0.7 }); M.feel('front'); M.walk(HOME.mongle[0], 0.15); says('phew', 0.30);
    };
    const wiggle = async () => { if (F.at !== 'bear') return; if (!letters.hoop.hold && !letters.held && idle > (tries ? 2.2 : 0.3)) { idle = 0; const q = now === '문' ? null : lost(); if (q) { letters.beckon(q.ch); sound.play('peg', { gain: 0.7 }); } else if (now === '문') { await here(heave()); idle = 0; } } await clock.wait(0.3); wiggle(); }; wiggle();
    await clock.until(() => now === '곰'); F.at = 'bear-on'; letters.want = []; letters.hoop.free = false; T.turn = 0; T.mid = [STAGE, 0];
    M.feel('cower'); M.jump(0.05, 1, 0.3, -0.03);
    await play('door_bear', { onFrame: (i) => popped(i) });
    T.show('bear'); says('bear', 0.1); await clock.wait(0.70); sound.play('bear'); T.hop(0.05, 0.3); await clock.wait(0.55); blink(); M.feel('look'); await clock.wait(0.35); T.hop(0.07, 0.34); sound.play('bear', { rate: 1.18, gain: 0.8 }); says('haha', 0.30); M.feel('joy'); M.walk(HOME.mongle[0], 0.07); await clock.wait(0.35);
  }
  const blink = async () => { if (T.set !== 'bear') return; T.i = 1; await clock.wait(0.13); if (T.set !== 'bear') return; T.i = 0; await clock.wait(1.5 + letters.rnd() * 2.4); blink(); };
  /** 5. 곰이 몸을 말아 공이 된다 */
  async function ball() {
    F.at = 'ball'; arrive('ㅇ', 9); want('공'); letters.loose = 'b'; await clock.wait(0.3);
    await made('공', ['ㅇ', 'ㄱ', 'ㅗ']); F.at = 'ball-on'; M.feel('wow'); sound.play('roll');
    await play('bear_ball'); T.show('ball'); await here(bounce(2)); says('ball', 0); M.feel('joy'); M.jump(0.12, 1, 0.42); T.hop(0.32, 0.60); await clock.wait(0.60); sound.play('bounce', { gain: 0.9 });
    says('again', 0.05); I.win.to = 1; I.hill2.to = 0.9; await clock.wait(0.30); F.at = 'end'; F.done = true; letters.want = []; letters.loose = null;
  }
  async function bounce(n) { for (let i = 0; i < n; i += 1) { const h = 0.30 * 0.5 ** i, s = 0.56 * 0.72 ** i; T.hop(h, s); await clock.wait(s); sound.play('bounce', { gain: 0.8 ** i, rate: 1 + i * 0.03 }); } }
  F.bounce = bounce;

  /** 자리를 떠난다: 기다리던 일을 모두 거두고 불과 물을 끈다 */
  F.leave = () => { trip += 1; clock.clear(); F.tick = F.onChange = null; now = null; F.at = 'left'; letters.want = []; letters.loose = null; M.lean = M.roll = M.shake = 0; M.z = null; T.clear(); T.hidden = true; T.grow.jump(1); T.mid = [STAGE, 0.42]; stage.things = [T]; stage.stitch.to = 0; I.fire.to = I.door.to = 0; I.lamp.to = 1; sound.loop('fire', 0, 0.3); sound.loop('water', 0, 0.3); };
  const STEPS = [['fire', fire], ['water', water], ['door', door], ['bear', bear], ['ball', ball]];
  /** 어느 대목부터든 시작한다. 앞에서 남은 것은 한꺼번에 놓아 둔다 */
  F.run = async (from = 'fire') => {
    const k = Math.max(0, STEPS.findIndex(([n]) => n === from)), put = (chars) => { for (const [ch, o] of chars) letters.add(ch, { order: o, line: SIDE[ch] ?? 0 }); }, seat = (chars) => { for (const [slot, ch] of chars) letters.put(ch, slot, { order: 5, line: SIDE[ch] ?? 0 }); now = letters.word(); };
    I.fire.zeta = 0.42; T.turn = 0; T.mid = [STAGE, 0]; T.grow.jump(1);
    if (k === 0) { put([['ㅂ', 1], ['ㅜ', 2], ['ㄹ', 3]]); }
    if (k >= 1) { I.lamp.jump(1); I.hill1.jump(0.8); M.feel('idle'); }
    if (k === 1) { seat([['a', 'ㅂ'], ['v', 'ㅜ'], ['b', 'ㄹ']]); I.fire.jump(1); T.play('fire', { loop: true }); sound.loop('fire', 1); }
    if (k === 2) { bag.burnt = 1; put([['ㅂ', 1]]); seat([['a', 'ㅁ'], ['v', 'ㅜ'], ['b', 'ㄹ']]); T.play('water', { loop: true }); sound.loop('water', 1); }
    if (k === 3) { bag.burnt = 1; I.door.jump(1); I.win.jump(0.85); I.hill2.jump(0.55); put([['ㅂ', 1], ['ㄹ', 3]]); seat([['a', 'ㅁ'], ['v', 'ㅜ'], ['b', 'ㄴ']]); T.show('door_open', 6); }
    if (k === 4) { bag.burnt = 1; I.win.jump(0.85); I.hill2.jump(0.55); put([['ㅂ', 1], ['ㄹ', 3]]); seat([['a', 'ㄱ'], ['v', 'ㅗ'], ['b', 'ㅁ']]); T.show('bear'); blink(); }
    for (const [, run] of STEPS.slice(k)) await here(run());
    return true;
  };
  return F;
}
