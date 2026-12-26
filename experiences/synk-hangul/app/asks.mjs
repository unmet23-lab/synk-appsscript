// 찾아오는 친구들의 부탁. 답은 하나가 아니다: 추운 노야에게는 불도, 옷도, 곰도 답이다. 무엇을 주느냐에 따라 몸으로 하는 대답이 다르다.
import { ASKS, SAID } from './cast.mjs';
import { STAGE } from './layout.mjs';
import { mix, TAU } from './motion.mjs';

/** 부탁을 들어주었는가. 화면을 모르는 셈이라 로봇 시험이 그대로 부른다 */
export const fits = (ask, word) => ask.want.includes(word);
/** 다음 부탁이 손님의 몸을 쓰는가. 몽글의 부탁이면 떠나던 손님은 마저 떠난다 */
const taken = (Q) => Boolean(Q.on && Q.on.who !== 'mongle');

export function createAsks({ clock, stage, letters, sound, captions, art, P, K, says }) {
  const { M, guest: G, I } = stage, Q = { on: null, k: 0, done: [], fed: 0, tries: 0, free: true }; let since = 0, chill = 0, left = -0.95, right = 0.98, here = false, still = 0, loll = 0, side = 1, roam = 0, judged = null, lamp = false, won = null, thanked = false;
  /** 받은 것을 보는 중인가. 말이 바뀌어 흐름이 끊기면 저절로 풀린다 */
  Object.defineProperties(Q, { judging: { get: () => judged !== null && judged === P.turn }, here: { get: () => here } });
  /** 손님의 몸을 처음으로 돌린다: 구른 몸, 부른 배, 묻은 것 */
  const plain = () => { G.deco = []; G.size = 1; G.lean = G.roll = G.float = G.shake = 0; G.z = null; G.tint = G.paint = null; G.fat.jump(1); G.flat.jump(1); G.y = G.y0 = -0.10; loll = 0; };
  const line = (id) => { const [, ko, mn, en] = SAID[id]; captions?.talk(ko, mn, en, { key: id }); return says(id, { late: 0.05, gain: 1 }); }, who = () => (Q.on?.who === 'mongle' ? M : G);
  /** 말을 셋쯤 더 만들고 나면 하나씩 찾아온다. 벌어지는 일을 끝까지 보지 않고 바로 다음 말을 만드는 사람에게도 온다(late만큼 더 밀리면 하던 일을 끊고 온다).
   *  첫 손님만은 국밥집이 열린 다음에 온다. 밥, 발, 북까지 와서 국 하나를 남겨 두었을 때 끼어들면 첫 목표가 흐지부지된다. 다른 길로 새는 사람에게는 말 다섯에서 온다 */
  Q.made = () => { since += 1; if (Q.free && !Q.on && ASKS[Q.k]) art.want(ASKS[Q.k].who); };
  Q.due = (late = 0) => Q.free && !Q.on && Q.k < ASKS.length && since >= (Q.k || P.shop.open ? 3 : 5) + late;
  /** 새 가게가 막 열렸으면 말 둘을 더 만들 동안 손님이 늦게 온다. 방금 열린 문을 눌러 볼 틈을 준다 */
  Q.later = () => { since = Math.min(since, 1); };
  Q.wants = () => (Q.on ? [Q.on.hint, ...Q.on.want] : []);
  Q.place = (v) => { left = v.left; right = v.left + v.w; if (Q.on && Q.on.who !== 'mongle') G.stand(P.guestX); };
  Q.enter = async (k = Q.k) => {
    const ask = ASKS[k]; if (!ask || Q.on) return; Q.k = k; Q.on = ask; Q.tries = Q.fed = 0; since = 0; here = lamp = false; P.think(null); for (const T of [...P.side]) P.stash(T);
    if (ask.who !== 'mongle') { await art.sheet(art.where(ask.who)).catch(() => {}); if (Q.on !== ask) return; G.set = ask.who; G.mood = 'none'; G.feel('idle'); G.hidden = false; plain(); G.x = right + 0.35; G.face = 1; M.feel('look'); const s = G.walk(P.guestX, 0.05); await clock.wait(s + 0.15); if (Q.on !== ask) return; }
    if (ask.who === 'solio') { stage.dark.to = 1.25; } if (ask.who === 'mongle') { M.feel('cowershut'); } else G.feel(ask.mood); line(ask.ask); chill = still = roam = 0; here = true;
    if (P.thing.word) { await clock.wait(2.0); if (Q.on === ask && P.thing.word) { letters.want = []; } }
  };
  Q.repeat = () => { if (Q.on) { line(Q.on.ask); who().jump(0.05); } else { G.jump(0.08); } };
  /** 만든 것을 친구가 받아 본다 */
  Q.judge = async (T, live) => {
    const ask = Q.on, w = T.word; if (!ask || !w) return; if (!here) { await live(clock.until(() => here || Q.on !== ask)); await live(clock.wait(0.5)); if (Q.on !== ask || T.word !== w) return; } const A = who(), good = fits(ask, w); judged = P.turn; Q.tries += 1; P.log.push({ t: clock.t, ask: ask.who, word: w, ok: good });
    if (!good) { if (ask.who !== 'mongle') A.feel('front'); await live(clock.wait(0.30)); await wrong(ask, T, A, live); await live(clock.wait(1.3)); judged = null; if (Q.on === ask) { A.feel(ask.who === 'mongle' ? 'cowershut' : ask.mood); if (T !== P.thing) P.settle(T); } return; }
    if (ask.who === 'bito') Q.fed += 1; const last = ask.who !== 'bito' || Q.fed >= 3; if (last) { won = ask; thanked = false; }
    await (YES[ask.who])(T, w, live, A); if (!last) { await live(clock.wait(0.2)); line(Q.fed === 1 ? 'b-yes' : 'b-more'); await live(clock.wait(1.2)); A.feel('hungry'); judged = null; return; } if (ask.who === 'bito') await full(A, live);
    line(ask.yes); thanked = true; await live(clock.wait({ mongle: 2.6, bito: 1.3 }[ask.who] ?? 2.4)); leaveHappy(ask); judged = null;
  };
  /** 들어준 부탁은 없던 일이 되지 않는다. 인사를 다 듣기 전에 다음 글자를 놓으면 얼른 인사하고 떠난다 */
  const hurry = () => { const ask = won; if (!thanked) says(ask.yes, { late: 0.05, gain: 1 }); leaveHappy(ask, true); }; Q.rush = () => { if (won) hurry(); };
  /** 엉뚱한 것을 받으면: 그 물건이 제 뜻대로 친구에게 장난을 친다. 돌은 누르고, 물은 끼얹고, 발은 찬다. 당하고 나서야 이게 아니라고 한다 */
  async function wrong(ask, T, A, live) { A.lean = 0; await live(clock.wait(loll ? 0.22 : 0)); await live(P.prank(T, A)); A.feel('front'); A.q.kick(-5); sound.play('stretch', { gain: 0.6, rate: 0.8 }); line(ask.no); await live(clock.wait(0.3)); }
  /** 셋째를 먹으면 배가 공처럼 부르고 트림이 나온다 */
  async function full(A, live) {
    A.fat.to = 1.70; A.flat.to = 1.08; A.fat.kick(6); A.feel('front'); sound.play('thud', { gain: 0.7 }); stage.bag.q.kick(10); M.feel('wow'); M.jump(0.05); await live(clock.wait(0.75)); A.shake = 0.55; sound.play('bubble', { rate: 0.7, gain: 0.6 }); await live(clock.wait(0.50));
    sound.play('gulp', { rate: 0.55 }); sound.play('bear', { rate: 0.5, late: 0.10 }); sound.play('bubble', { rate: 0.4, gain: 0.7, late: 0.25 }); A.flat.kick(-8); A.feel('joy'); stage.steam(A.x - 0.10, A.y0 + 0.42, 7, { size: 0.26, spread: 0.05, rise: 0.4 }); M.feel('joy'); await live(clock.wait(0.30));
  }
  /** 배가 공이 되어 골목을 가로질러 데굴데굴 굴러 나간다. 몽글은 폴짝 뛰어 피한다 */
  function rollAway() {
    const x0 = G.x, x1 = left - 0.45, t0 = clock.t, long = 0.90 + (x0 - x1) * 0.34; let n = 0, over = false; G.stand(); G.feel('joy'); sound.play('roll', { gain: 0.9 }); sound.play('surge', { gain: 0.25, rate: 1.7, late: 0.2 });
    clock.until(() => {
      if (taken(Q) || G.hidden || P.off) return true; const k = Math.min(1, (clock.t - t0) / long), e = k * k * (1.6 - 0.6 * k), gone = x0 - G.x; G.x = mix(x0, x1, e); G.roll = (x0 - G.x) / 0.21; G.z = -0.40; G.y = G.y0 + 0.055 * Math.abs(Math.sin(gone * 7.5));
      if (Math.floor(gone / 0.28) > n) { n += 1; G.q.kick(n % 2 ? -9 : 6); G.fat.kick(n % 2 ? 2.4 : -1.6); sound.play('bounce', { gain: 0.45, rate: 0.72 }); stage.steam(G.x + 0.16, G.y0 + 0.03, 1, { size: 0.12, spread: 0.02, rise: 0.10, life: 0.6 }); } if (!over && G.x < M.x + 0.62) { over = true; if (!P.gags.busy && !Q.on) { M.feel('wow'); M.jump(0.46, 1, 0.72); } sound.play('stretch', { rate: 1.5, gain: 0.6 }); } return k >= 1;
    }).then(() => { if (taken(Q) || P.off) return; G.hidden = true; plain(); if (over && !Q.on) { if (!P.gags.busy) M.feel('joy'); says('m-haha', { late: 0.1 }); } });
  }
  async function leaveHappy(ask, rushed = false) {
    won = null; Q.done.push(ask.who); Q.k += 1; Q.on = null; since = 0; here = false; I.hill2.to = 0.9 + 0.12 * Q.done.length; stage.dark.to = 0; stage.stars.to = 0; P.on.asked?.(ask, Q.done.length); release(P.thing); clock.wait(0.7).then(() => { const T = P.thing; if (T.word && !Q.on && !P.off && !P.busy && !P.gags.busy && !P.shops.now) P.settle(T); });      // 앞에 놓아 주었던 것은 제자리로 돌아온다
    if (ask.who === 'mongle') { M.size = 1; M.z = null; M.y0 = 0.012; M.stand(-0.615); M.lean = 0; M.feel('joy'); M.jump(0.12, 2); if (rushed) says('m-morning', { late: 0.05 }); else line('m-morning'); return; }
    if (ask.who === 'bito') { rollAway(); return; } G.deco = G.deco.filter((d) => d.keep); G.z = null; G.size = 1; G.lean = 0; G.y0 = G.y = -0.10; G.feel('joy'); G.jump(0.10, 1); await clock.wait(0.5); if (taken(Q) || P.off) return; G.feel('idle'); const s = G.walk(right + 0.4, 0.06); await clock.wait(s); if (!taken(Q) && !P.off) { G.hidden = true; plain(); }
  }
  const near = (T, A, dy = -0.05) => T.toss(A.x - 0.30, A.y0 + dy, { h: 0.2, s: 0.42 });
  /** 친구에게 날아가 덮이거나 입혀진다 */
  const onto = async (T, A, live, d, at) => { const s = T.set, i = d.i ?? 0; await live(T.toss(A.x, A.y0 + at, { h: 0.35, s: 0.5, size: d.s, z: -0.3 })); K.gone(T); A.put({ kind: d.kind, keep: true, set: d.set ?? s, i, at: d.at, pivot: d.pivot, s: d.s }); A.q.kick(-6); sound.play('brush', { gain: 0.7 }); };
  /** 앞에 받쳐 든 것을 위에서부터 세 입에 먹는다. 친구들은 입이 없어 볼과 배가 볼록거린다. 빈 그릇은 내려놓는다 */
  const feed = async (T, A, live) => {
    if (T.word === '밥') stage.need('bowl'); A.feel('front'); await live(K.serve(T, [A.x - 0.04, A.y0 + 0.29], { size: K.base(T) * 0.60, z: -0.3 })); const y0 = T.y.x;
    for (let k = 0; k < 3; k += 1) { T.y.to = y0 + 0.05; await live(clock.wait(0.13)); K.bite(T, k); T.kick(-5); T.y.to = y0; A.q.kick(-7); A.fat.kick(2.2); await live(clock.wait(0.24)); }
    if (K.dish(T)) { await live(T.toss(A.x - 0.36, A.y0 - 0.03, { h: 0.18, s: 0.34, size: T.size.x, spin: -1, z: -0.3 })); sound.play('dish'); T.kick(-9); T.shake = 0.35; } else K.gone(T);
    sound.play('gulp', { rate: 0.85 }); A.fat.to = 1 + 0.20 * Q.fed; A.fat.kick(3); A.feel('joy'); A.jump(0.12, 2); await live(clock.wait(0.35)); if (T.word) { K.puff(K.mid(T), 3, { size: 0.16 }); sound.play('pop', { rate: 1.3, gain: 0.6 }); K.gone(T); }
  };
  /** 폴짝 뛰어 그 위에 올라앉는다 */
  const perch = async (T, A, live, y) => { A.stand(); const x = A.x, y0 = A.y0; sound.play('stretch', { rate: 1.3, gain: 0.6 }); for (let i = 1; i <= 7; i += 1) { const k = i / 7; A.x = mix(x, T.x.x, k); A.y0 = A.y = mix(y0, T.y.x + y, k) + 0.30 * Math.sin(k * Math.PI); A.z = T.depth() - 0.01; await live(clock.wait(0.055)); } A.y0 = A.y = T.y.x + y; T.kick(-11); A.q.kick(-7); sound.play('seat', { rate: 0.8 }); };
  /** 안으로 들어간다 */
  const enter = async (T, A, live, size, y) => { const n = A.walk(T.x.x + 0.02, 0.06); await live(clock.wait(n)); A.stand(); A.z = T.depth() - 0.01; const x = A.x; for (let i = 1; i <= 5; i += 1) { A.size = mix(1, size, i / 5); A.y0 = A.y = mix(A.y0, y, i / 5); A.x = mix(x, T.x.x, i / 5); await live(clock.wait(0.06)); } sound.play('step'); };
  /** 곰이 뒤로 다가와 두 팔로 폭 감싸고 품으로 당긴다. 몸은 뒤에, 팔은 앞에 그려서 친구가 그 사이에 들어간다 */
  const hug = async (T, A, live) => {
    const pack = art.where('bear_hug'); if (pack) await live(art.sheet(pack).catch(() => {})); T.z = 0.03; await live(T.move(K.inX(T, A.x - 0.07), -0.02, { h: 0.06, s: 0.24 }));
    sound.play('stretch', { rate: 0.95, gain: 0.7 }); K.arms(T, 1); await live(clock.wait(0.20)); K.arms(T, 2); await live(clock.wait(0.10)); K.arms(T, 3); A.feel('lean'); sound.play('purr'); A.fat.to = 0.86; A.flat.to = 1.07; A.q.kick(-5);
    const x = A.x; for (let i = 1; i <= 6; i += 1) { A.x = mix(x, T.x.x + 0.02, i / 6); await live(clock.wait(0.035)); } for (let i = 0; i < 2; i += 1) { await live(clock.wait(0.42)); T.kick(-5); A.q.kick(-4); A.fat.kick(-1.5); } A.fat.to = A.flat.to = 1;
  };
  /** 안았던 팔을 벌려 놓아준다 */
  const release = (T) => { if (!T.over) return; K.arms(T, 2); clock.wait(0.10).then(() => { if (T.over) K.arms(T, 1); }); clock.wait(0.26).then(() => { if (T.over && T.word && !P.off) P.settle(T); }); };
  const YES = {
    async noya(T, w, live, A) {
      if (w === '불') { A.walk(T.x.x + 0.44, 0.04); await live(clock.wait(0.6)); A.feel('curl'); }
      else if (w === '옷') { await onto(T, A, live, { kind: 'dress', set: 'ot', i: 1, at: [0.03, 0.235], pivot: [STAGE, 0.64], s: 0.60 }, 0.0); A.feel('front'); A.jump(0.08); }
      else if (w === '솜') { await live(perch(T, A, live, 0.20)); A.feel('curl'); }
      else if (w === '국') { await live(near(T, A)); T.hot = 7; A.feel('lean'); for (let i = 0; i < 3; i += 1) { stage.steam(A.x - 0.12, A.y0 + 0.36, 2, { size: 0.20, spread: 0.05 }); sound.play('gulp', { rate: 1.1, gain: 0.7 }); A.q.kick(-4); await live(clock.wait(0.35)); } }
      else if (w === '봄') { A.feel('front'); for (let i = 0; i < 3; i += 1) { K.petals([mix(T.x.x, A.x, i / 2), 0.5], 6); sound.play('pop', { rate: 1 + i * 0.1 }); if (stage.has('flower')) A.put({ kind: `fl${i}`, keep: true, set: 'flower', i, at: [[-0.035, 0.615], [0.085, 0.625], [0.02, 0.31]][i], pivot: [0, 0], s: 0.42 }); await live(clock.wait(0.25)); } }
      else if (w === '곰') await hug(T, A, live);
      else { await enter(T, A, live, w === '방' ? 0.52 : 0.46, w === '방' ? 0.09 : 0.03); A.feel('curl'); T.glow = 1.35; sound.play('window'); }
      sound.play('purr', { late: 0.4 }); M.feel('joy'); await live(clock.wait(0.5));
    },
    async bito(T, w, live, A) { M.feel('look'); await feed(T, A, live); await live(clock.wait(0.35)); },
    async yuzu(T, w, live, A) {
      A.feel('front'); await live(clock.wait(0.25));
      if (w === '말' || w === '소' || w === '곰') { const n = A.walk(T.x.x + 0.34, 0.06); await live(clock.wait(n)); sound.play({ 말: 'neigh', 소: 'moo', 곰: 'bear' }[w]); for (let i = 0; i < 4; i += 1) { A.feel(i % 2 ? 'joy' : 'clap'); A.jump(0.14, 1, 0.28); T.hop(0.14, 0.28); if (WORDS_LEFT.includes(w)) T.face *= -1; sound.play('step'); await live(clock.wait(0.32)); } T.face = 1; }
      else await live(P.prank(T, A));
      A.feel('joy'); A.jump(0.10, 2); M.feel('joy'); M.jump(0.08, 2); await live(clock.wait(0.3));
    },
    async solio(T, w, live, A) { lamp = true; sound.play('shimmer'); if (w === '달') { await live(T.toss(T.x.x + 0.06, 0.78, { h: 0.1, s: 1.0, size: 0.92, z: 0.2 })); stage.dark.to = 0.35; T.glow = 1.3; } else { stage.dark.to = 0.4; } A.feel('alert'); await live(clock.wait(0.35)); A.feel('joy'); A.jump(0.08, 2); stage.dark.to = 0.1; sound.play('lamp'); await live(clock.wait(0.3)); sound.play('window'); M.feel('joy'); await live(clock.wait(0.4)); },
    async mongle(T, w, live) {
      stage.dark.to = 1; stage.stars.to = 1; sound.play('shimmer', { gain: 0.7 });
      if (w === '방' || w === '굴') { await enter(T, M, live, w === '방' ? 0.50 : 0.46, w === '방' ? 0.09 : 0.03); M.feel('cowershut'); }
      else if (w === '솜') { const n = M.walk(T.x.x, 0.07); await live(clock.wait(n * 0.8)); M.z = T.depth() - 0.01; M.y0 = M.y = 0.24; sound.play('stretch'); T.kick(-9); M.feel('cowershut'); }
      else if (w === '달') { await live(T.toss(T.x.x + 0.10, 0.80, { h: 0.1, s: 1.1, size: 0.9, z: 0.2 })); T.glow = 1.25; M.feel('cowershut'); } else { M.feel('up'); await live(clock.wait(0.8)); M.feel('cowershut'); }
      sound.play('purr', { rate: 0.9 }); for (let i = 0; i < 2; i += 1) { M.q.kick(-2); stage.steam(M.x + 0.10, M.y + 0.42 * M.size, 1, { size: 0.12, spread: 0.01, rise: 0.3, life: 1.6 }); await live(clock.wait(0.5)); }
    },
  };
  /** 기다리는 동안의 몸짓. 추운 노야는 제 머리 위 눈구름 아래에서 떨다가 이따금 눈을 떠 이쪽을 보고, 심심한 유주는 바닥에 누워 뒹군다. 끊겼던 표정은 스스로 돌아온다 */
  Q.step = (dt) => {
    if (won && !Q.judging) hurry();
    const ask = Q.on, waits = Boolean(ask && here && !Q.judging), cold = waits && ask.who === 'noya', bored = waits && ask.who === 'yuzu' && G.mood === 'bored' && !G.hop, busy = P.gags?.busy; stage.flurry = cold ? G : null; if (here && ask?.who === 'solio' && !lamp) stage.dark.to = 1.25; if (cold) G.tint = [0.84, 0.92, 1.08]; else if (G.tint && !busy && ask?.who === 'noya') G.tint = null;
    if (waits && !busy) { still += dt; const A = who(), mood = ask.who === 'mongle' ? 'cowershut' : ask.mood; if (still > 1.8 && !A.hop && A.mood !== mood && !(cold && A.mood === 'front')) A.feel(mood); } else still = 0;
    if (bored) { roam += dt; if (roam > 2.5) { roam = 0; side *= -1; sound.play('step', { gain: 0.5, rate: 0.75 }); stage.steam(G.x - 0.12 * side, G.y0 + 0.24, 2, { size: 0.10, spread: 0.02, rise: 0.12, life: 1.1 }); } loll += (side * 1.32 - loll) * (1 - Math.exp(-dt * 3.4)); G.roll = loll; G.y = G.y0 - 0.085 * Math.abs(Math.sin(loll)); }
    else if (loll) { loll *= Math.exp(-dt * 16); if (Math.abs(loll) < 0.03) { loll = 0; G.y = G.hop ? G.y : G.y0; G.q.kick(-5); } if (!busy) G.roll = loll; }
    if (!cold || busy) return; chill -= dt; if (chill < 1.3 && G.mood === 'cold') { G.feel('front'); G.jump(0.02, 1, 0.2, 0); } if (chill < 0) { chill = 3.4; G.feel('cold'); G.shake = 1.5; sound.play('shiver', { gain: 0.6 }); for (let i = 0; i < 2; i += 1) clock.wait(0.35 + i * 0.7).then(() => { if (Q.on?.who === 'noya' && !Q.judging) stage.steam(G.x - 0.25, G.y0 + 0.40, 2, { size: 0.085, spread: 0.02, rise: 0.10, life: 1.1 }); }); }
  };
  Q.leave = () => { Q.on = won = null; here = false; stage.flurry = null; G.hidden = true; plain(); M.z = null; M.size = 1; M.y0 = M.y = 0.012; };
  return Q;
}
const WORDS_LEFT = ['말', '소'];
