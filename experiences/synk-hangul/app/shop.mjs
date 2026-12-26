// 국밥집: 간판의 「국」과 「밥」이 둘 다 켜지면 국과 밥이 만나 국밥이 되고, 벽의 점선이 진짜 문이 되어 열린다. 몽글은 문 앞에서 그 국밥을 배부르게 먹는다.
// 말이 안 통하는 사람도 간판의 두 글자를 보고 따라 만들면 된다. 한번 연 가게는 닫히지 않고, 문을 누르면 또 먹으러 간다. 다 먹기 전에 다음 글자를 놓았으면 아직 안 먹은 것(fed)이라, 다음 말 뒤에 들어가서 먹는다.
import { STAGE } from './layout.mjs';
import { mix } from './motion.mjs';

export function createShop({ clock, stage, sound, captions, art, says, P, keep }) {
  const { M, bag } = stage, S = { open: false, fed: false, door: null, inside: false, full: 0 }, snd = (n, o) => sound.play(n, o), fed = (yes = true) => { S.fed = yes; keep.put('fed', yes ? '1' : '0'); };
  const smell = (n = 1) => stage.steam(STAGE, 0.62, n, { size: 0.30, spread: 0.13, rise: 0.40, life: 1.8, tint: [1, 0.93, 0.82], deep: 2.9 });      // 가게 앞에 선 것들의 뒤로 오른다
  /** 벽에 문을 세운다. 가운데 물건과 친구들보다 늘 뒤에 선다 */
  const build = () => { const D = stage.createThing(STAGE, 0); D.z = 3; D.home = [STAGE, 0, 1]; D.shop = true; D.show('door', 0); stage.things.push(D); S.door = D; return D; };
  const swing = (to) => { const D = S.door; if (!D) return Promise.resolve(false); snd(to ? 'open' : 'shut', { gain: 0.9 }); return D.play('door_open', to ? {} : { from: 6, to: 0 }); };
  /** 두 글자가 차례로 번쩍이며 저를 읽는다. 그사이 다른 것을 만지면 물러선다 */
  const read = (live) => { captions?.line([['국밥', 'гүгбаб: шөлтэй будаа', 'gukbap: rice in hot soup']], { key: '국밥' }); for (const [i, w] of ['국', '밥'].entries()) live(clock.wait(i * 0.46)).then(() => { stage.signs[w].kick(11); sound.say(w); }); };
  const warm = () => { says('m-warm', { late: 0.1 }); captions?.talk('아, 따뜻해!', 'Аа, дулаахан!', 'Ah, so warm!', { key: 'm-warm', stay: 2.2 }); };
  /** 가게가 열리고, 막 만들어진 국밥(soup)을 몽글이 그 자리에서 먹는다. 「국밥이 됐어요」가 다 들리고 읽힌 다음에 간판이 저를 읽는다 */
  S.opening = async (live, soup = null) => {
    if (S.open || !P.view) return; S.open = true; keep.put('shop', '1'); fed(false); await art.sheet(art.where('door_open')).catch(() => {}); if (P.off || S.door) return; const D = build(); D.grow.jump(0.04); D.grow.hz = 1.8; D.grow.to = 1; D.grow.kick(3); const after = 0.42; live(clock.wait(after)).then(() => read(live)); snd('surge', { gain: 0.6 }); snd('plank', { late: 0.12 }); stage.sparks(STAGE, 0.12, 18, { up: 1.7, wide: 0.6, life: 0.9, col: [6, 4.2, 1.4], r: 0.008 }); M.feel('wow'); M.jump(0.12, 1, 0.36); bag.q.kick(30);
    clock.wait(after + 0.70).then(() => { if (S.door !== D || D.open) return; D.open = true; swing(true); snd('shimmer', { late: 0.1 }); }); await live(clock.wait(after + 0.98)); smell(5); if (soup?.word) { if (await live(P.prank(soup, M, fed))) fed(); } else { M.feel('joy'); M.jump(0.10, 2); await live(clock.wait(0.45)); } warm(); await live(clock.wait(0.5));
  };
  /** 몽글이 들어가서 먹고, 배가 불러 나온다 */
  S.eat = async (live) => {
    const D = S.door; if (!S.open || !D || S.inside || P.asks.on) return; if (!D.open) { D.open = true; await live(swing(true)); } S.inside = true; M.feel('joy'); says('m-tasty'); const C = P.thing, clear = C.word && !C.on; if (clear) { C.toss(P.acts.K.inX(C, C.home[0] + 0.66), C.home[1] - 0.05, { h: 0.14, s: 0.34 }); snd('step'); }
    const y0 = M.y0, s = M.walk(STAGE, 0.07); M.z = 2.5; await live(clock.wait(s + 0.05)); snd('step'); const from = M.size; for (let i = 1; i <= 6; i += 1) { M.size = mix(from, from * 0.80, i / 6); M.y = M.y0 = mix(y0, 0.09, i / 6); await live(clock.wait(0.035)); } M.hidden = true; S.door.open = false; swing(false); await live(clock.wait(0.42));
    for (let i = 0; i < 6; i += 1) { D.kick(i % 2 ? 3 : -4); D.shake = 0.10; if (i % 3 === 2) snd('gulp', { rate: 0.95 }); else snd('crunch', { rate: 0.95 + i * 0.06, gain: 0.9 }); if (i % 2) { stage.props(STAGE, 0.95, [i === 1 ? 'i_bowl' : i === 3 ? 'i_mu' : 'i_al'], { size: 0.16, up: 0.9, wide: 0.9, floor: -0.16 }); } smell(1); await live(clock.wait(0.21)); }
    fed(); await live(clock.wait(0.25)); D.open = true; await live(swing(true)); smell(4); M.hidden = false; M.fat.to = 1.42; M.fat.kick(6); snd('stretch', { rate: 0.7 }); warm(); M.feel('joy'); for (let i = 1; i <= 6; i += 1) { M.size = mix(from * 0.80, from, i / 6); M.y = M.y0 = mix(0.09, y0, i / 6); await live(clock.wait(0.03)); } M.z = null; const back = M.walk(-0.615, 0.05); for (let i = 0; i < 3; i += 1) snd('thud', { late: i * 0.26, gain: 0.5, rate: 0.9 }); await live(clock.wait(back + 0.05)); S.inside = false; if (clear && C.word) P.settle(C); M.q.kick(-8); snd('bubble', { rate: 0.6, gain: 0.7 }); M.feel('look'); S.full = 5;
  };
  /** 하던 말이 바뀌면 안에서 먹던 몽글을 꺼내 제자리에 세운다 */
  S.halt = () => { if (!S.inside) return; S.inside = false; M.hidden = false; M.z = null; M.size = 1; M.y0 = 0.012; M.stand(-0.615); M.fat.to = 1; S.full = 0; if (S.door) { S.door.open = true; S.door.shake = 0; S.door.show('door_open', 6); } };
  /** 다시 왔을 때: 열어 둔 가게는 열린 채로 있다 */
  S.restore = () => { S.door = null; S.inside = false; S.open = Boolean(keep.get('shop')); S.fed = S.open && keep.get('fed') !== '0'; if (!S.open) return; const D = build(); D.open = true; D.show('door_open', 6); };
  S.leave = () => { S.halt(); if (S.door) { stage.things = stage.things.filter((o) => o !== S.door); S.door = null; } };
  let puff = 0;
  /** 열린 문에서 김이 새어 나온다. 가운데 말이 「문」이면 그 문이 이 자리에 서므로 가게 문은 비켜 준다 */
  S.step = (dt) => { if (S.full > 0 && !P.gags.busy) { S.full -= dt; if (S.full <= 0) M.fat.to = 1; } const D = S.door; if (!D) return; const away = P.thing.word === '문' && !S.inside; if (away !== Boolean(D.away)) { D.away = away; D.hidden = away; } if (away || !D.open) return; puff += dt; if (puff > 1.5) { puff = 0; smell(1); } };
  /** 문을 눌렀는가 */
  S.hit = (x, y) => { const b = S.open && S.door && !S.door.hidden && S.door.box(); return Boolean(b && x > b[0] && x < b[1] && y > 0.10 && y < b[3]); };
  return S;
}
