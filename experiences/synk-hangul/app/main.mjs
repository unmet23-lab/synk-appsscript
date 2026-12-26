// 말이 되는 골목: 시계 하나로 손, 무대, 이야기, 소리를 함께 굴린다.
import { createGl } from './gl.mjs';
import { createArt } from './art.mjs';
import { createStage } from './stage.mjs';
import { createLetters } from './letters.mjs';
import { createSound } from './sound.mjs';
import { createClock } from './clock.mjs';
import { createFirst } from './story.mjs';
import { createPlay } from './play.mjs';
import { createParticle, createTail } from './grammar.mjs';
import { createCaptions } from './captions.mjs';
import { createMenu } from './menu.mjs';
import { createYard } from './yard.mjs';
import { createArcade } from './arcade.mjs';
import { drawTable } from './table.mjs';
import { layout, fit, wordSeat, toWorld, toScreen, closer, glView } from './layout.mjs';
import { join, KEYS } from './hangul.mjs';
import { known } from './words.mjs';
import { spring, clamp, mix } from './motion.mjs';

const $ = (s) => document.querySelector(s), root = document.documentElement, canvas = $('canvas'), at = new URL(location.href).searchParams;
/** 저장이 막힌 창에서는 그 창이 열려 있는 동안만 기억한다 */
const kept = new Map(), keep = { get: (k) => { if (kept.has(k)) return kept.get(k); try { return localStorage.getItem(`synk.alley.${k}`); } catch { return null; } }, put: (k, v) => { try { localStorage.setItem(`synk.alley.${k}`, v); kept.delete(k); } catch { kept.set(k, v); } } };
const nap = (ms) => new Promise((done) => { setTimeout(done, ms); });
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** 낱자를 놓을 때마다 자라는 소리: ㅂ 브 → 부 → 불 */
export function grown({ a, v, b }, last) {
  if (a && v) return join(a, v, b ?? ''); if (v) return join('ㅇ', v, b ?? ''); if (a && b) return last === 'b' ? join('ㅇ', 'ㅡ', b) : join(a, 'ㅡ'); if (a) return join(a, 'ㅡ'); return b ? join('ㅇ', 'ㅡ', b) : null;
}

async function open() {
  const draw = createGl(canvas); if (!draw) { root.dataset.state = 'no-gl'; return; }
  const small = matchMedia('(pointer: coarse)').matches || (navigator.deviceMemory ?? 8) <= 4, art = await createArt(draw, './art/', { room: small ? 170 : 320 }), clock = createClock(), sound = createSound('./sound/', { get: () => keep.get('sound'), put: (v) => keep.put('sound', v) });
  let W = 0, H = 0, v = null, view = null, plate = null, street = null, rows = 1, quality = 1, edge = 0; const shown = spring(0, 0.42, 1), near = spring(0, 1.15, 1), goal = { x: 0, y: 0, z: 1, dark: 1 }; let pace = 1, asleep = null, broken = false;      // near는 가게로 다가간 만큼, pace는 골목의 빠르기, asleep은 놀이가 화면을 맡은 동안의 기억이다
  const stage = createStage(art, { sound: (n, o) => sound.play(n === 'mongle-step' ? 'step' : n, o), calm: () => calm.matches });

  const size = () => {
    const box = canvas.parentElement.getBoundingClientRect(), [w, h] = fit(box.width, box.height); W = Math.round(w); H = Math.round(h); edge = W < box.width - 2 ? 0.09 : 0; canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    v = layout(W, H, rows); view = glView(v); const dpr = Math.min(devicePixelRatio || 1, 2) * quality; draw.size(Math.round(W * dpr), Math.round(H * dpr)); const name = `street-${v.plate}`, turned = Boolean(street) && street !== name; plate = art.plates[name] ?? null; street = name; if (turned && !plate) dress(name);
  };
  /** 안 쓰는 꼴의 골목은 내려놓는다 */
  const only = (name) => { for (const n of Object.keys(art.plates)) if (n !== name) art.unplate(n); plate = art.plates[name]; };
  /** 창의 꼴이 바뀌면 그 꼴의 골목을 받아 와 불을 켜듯 연다. 망이 끊겼으면 이어질 때까지 다시 받아 본다 */
  async function dress(name) { while (street === name && !plate) { try { await art.plate(name); if (street === name) { only(name); shown.jump(0); shown.to = 1; } return; } catch { await nap(1200); } } }
  size();
  // ── 자막: 배우는 사람의 말. 브라우저가 몽골어면 몽골어, 아니면 영어 ──
  const lang = at.get('lang') ?? ((navigator.languages ?? [navigator.language]).some((q) => /^mn/i.test(q ?? '')) ? 'mn' : 'en'), captions = createCaptions(canvas.parentElement, { lang, again: (key) => { sound.open(true); if (/^[a-z]-/.test(key)) sound.say(key, { from: 'say' }); else if (key.length === 1) sound.say(key); else if (key[0] === '*') sound.say(key.slice(1), { from: 'back' }); else sound.speak(key); } });
  let spoken = null; const seatWords = () => { const r = canvas.getBoundingClientRect(), box = canvas.parentElement.getBoundingClientRect(); spoken = { ...wordSeat(v, H, Boolean(story.now?.drawTable)), dx: r.left - box.left, dy: r.top - box.top }; root.style.setProperty('--ko', `${spoken.ko}px`); putWords(); };
  /** 눈이 다가가 있는 동안 자막은 물건들의 발치 아래, 돌바닥을 따라다닌다. 다 올려다보았을 때 바닥이 화면 밖이면 몽글의 얼굴을 덮지 않게 머리 위로 올라간다 */
  const putWords = () => {
    const { x, y, tall, dx, dy } = spoken, k = clamp(near.x); let low = y; if (k > 0.002 && goal.z > 1) { const foot = H - tall - 16, floor = (eye) => toScreen(eye, 0, -0.09)[1], eye = closer(v, goal, k), up = floor(closer(v, goal, 1)) > foot ? clamp((k - 0.2) / 0.45) : 0; low = mix(Math.min(foot, floor(eye)), Math.min(foot, toScreen(eye, 0, 0.66)[1] - tall), up * up * (3 - 2 * up)); }
    captions.place(dx + mix(x, goal.z > 1 ? W / 2 : x, k), dy + mix(y, low, Math.min(1, k * 4)), v.side ? Math.min(W * 0.5, 620) : W - 24);
  };
  // 글자가 틀에 앉을 때: 폭신한 낮은 소리는 휴대폰 스피커에서 거의 안 들린다. 올이 스치는 높은 소리와 나무 틀이 울리는 음을 옅게 얹고, 첫소리에서 받침으로 갈수록 음이 올라간다
  const RING = { a: 523.25, v: 659.25, b: 783.99 }, story = {}, on = {
    pick: (l, from) => { story.now?.foresee?.(l.ch); sound.play('pick'); sound.play('peg', { late: 0.02, gain: from === 'line' ? 1.5 : 0.8 }); stage.tufts(l.at[0], l.at[1], from === 'line' ? 4 : 6); },
    seat: (l, slot, parts) => { sound.play('seat', { rate: slot === 'a' ? 1.06 : slot === 'b' ? 0.92 : 1 }); sound.play('tick', { gain: 1.3, rate: 1.3 }); sound.tone(RING[slot], { gain: 0.05, long: 0.34 }); stage.tufts(l.at[0], l.at[1], 3); const w = grown(parts, slot); if (w) { const long = sound.say(w, { late: 0.045 }); if (story.now === play) play.said(w, long || sound.packs.syl?.marks[w]?.[1]); } },
    unseat: () => { sound.play('pop'); sound.play('tick', { gain: 1, rate: 1.7 }); }, home: (l, how) => { if (how === 'hung') sound.play('peg', { gain: 0.6 }); else if (how !== 'pushed' && how !== 'back') story.now?.homed?.(); }, change: (word, parts, how) => { story.now?.change(word, parts, how); if (word && how !== 'lifted') $('#live').textContent = word; },
    tick: () => sound.play('tick', { gain: clamp(Math.abs(letters.hoop.turn.v) * 0.12 + 0.55, 0.4, 1), rate: 0.98 }), turn: (a) => { if (story.now?.roll) story.now.roll(a); else stage.thing.turn = a; }, spun: () => sound.play('shut', { gain: 0.5 }), ripple: (l, i, k) => { if (k > 1) sound.play('peg', { gain: 0.16, rate: 1.1 + i * 0.07 }); }, tap: () => { sound.play('seat', { rate: 0.8 }); story.now?.tap?.(); },
    flip: (w) => { sound.play('latch'); sound.say(w, { late: 0.22 }); story.now?.flipped?.(); }, twang: () => sound.play('twang'),
  };
  const letters = createLetters({ view: v, on, known });
  const main = canvas.parentElement, arcade = createArcade({ lang, keep, calm: () => calm.matches, muted: () => sound.muted }), pages = (n) => new Promise((done) => { const step = () => { if ((n -= 1) < 0) done(); else requestAnimationFrame(step); }; step(); });
  let refit = null; const fits = () => { const b = main.getBoundingClientRect(), [w, h] = fit(b.width, b.height); return Math.round(w) === W && Math.round(h) === H; }, reopen = () => { location.reload(); return new Promise(() => {}); };
  /** 가게에 다녀오는 동안 화면이 하는 일. 놀이가 화면을 맡으면 골목은 돌아왔을 때의 제 모습을 한 장 떠 두고 판에 올린 것을 모두 내려놓는다. 놀이가 떠나면 그 한 장이 밝아지는 동안 다시 올린다. 까만 화면은 보이지 않는다 */
  const show = {
    /** dark가 1이면 들어가려고 다가가는 것이라 어두워지고, 0이면 바라보기만 한다 */
    near: ([x, y], z = 1.32, dark = 1) => { Object.assign(goal, { x, y, z: calm.matches ? 1 : z, dark }); near.to = 1; menu.hush(true); }, far: () => { near.to = 0; menu.hush(false); }, tempo: (k) => { pace = k; },
    /** 그린 바로 그 자리에서 옮겨야 한다. 한 장이 넘어가면 그림판은 비워진다 */
    shoot: (V) => { paint(); const c = V.snap, r = canvas.getBoundingClientRect(), s = Math.min(1, Math.sqrt(2.6e6 / (canvas.width * canvas.height))); c.width = Math.round(canvas.width * s); c.height = Math.round(canvas.height * s); Object.assign(c.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height); },
    /** 들어가는 길에 휴대폰을 돌려 그 꼴의 골목을 아직 받는 중이면, 그것이 온 다음에 떠 두고 쉰다 */
    rest: async (V) => { while (!plate && !V.gone) await Promise.race([V.over, nap(200)]); if (V.gone) return; shown.jump(1); near.jump(0); putWords(); menu.hush(false, true); show.shoot(V); asleep = art.rest(); draw.rest(); main.inert = true; },
    wake: async (V, [x, y]) => {
      sound.wake(); if (!asleep) return; const dead = () => broken || draw.lost(); if (dead()) await reopen();      // 쉬는 동안 기기가 그림판을 거둬 갔다. 돌아온 말은 적어 두었으니 다시 열어서 준다
      const at = toScreen(v, x, y), cover = () => Object.assign(V.snap.style, { left: 0, top: 0, width: '100%', height: '100%', objectFit: 'cover' }); let same = fits(); refit = () => { same = false; cover(); }; if (!same) cover();
      const rise = calm.matches ? pages(1) : V.snap.animate([{ transform: same ? 'scale(1.12)' : 'none', filter: 'brightness(.3)' }, { transform: 'none', filter: 'brightness(1)' }], { duration: 640, easing: 'cubic-bezier(.22,.7,.25,1)' }).finished.catch(() => {}); V.snap.style.transformOrigin = `${at[0]}px ${at[1]}px`;
      for (let up = false; ;) {      // 다시 올리는 사이에 또 돌렸으면 그 꼴로 한 번 더 맞춘다. 그림을 못 받으면 떠 둔 장을 보인 채 될 때까지 다시 받아 보고, 그사이 그림판을 잃었을 때만 다시 연다
        street = null; size(); try { await (up ? art.plate(street) : art.wake(asleep, street)); up = true; } catch { await nap(1000); if (dead()) await reopen(); continue; }
        await rise; if (dead()) await reopen(); if (fits()) break; refit();
      }
      only(street); if (!same) reseat(); asleep = refit = null; last = frames = slow = 0; paint(); main.inert = false; await pages(2); if (!same) await V.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260 }).finished.catch(() => {}); requestAnimationFrame(frame);
    },
  };
  const yard = createYard({ clock, stage, sound, art, letters }), first = createFirst({ clock, stage, letters, sound, yard }), play = createPlay({ clock, stage, letters, sound, captions, art, yard, keep, arcade, show }); play.off = true; story.now = first; seatWords();
  const deck = { clock, stage, sound, captions, art, acts: play.acts }, particle = createParticle(deck), tail = createTail(deck); let board = null; const desk = spring(0, 1.7, 0.86);      // desk 0이면 자수틀이, 1이면 문장판이 앞에 있다
  const menu = createMenu({ host: canvas.parentElement, canvas, stage, art, sound, lang, on: { open: () => { captions.hide(); sound.hush('say'); }, take: (w) => { if (story.now === play) play.take(w); }, go: (scene) => go(scene), warm: (name) => arcade.warm(name), turn: () => arcade.turn(), play: (name) => visit(name) } }); menu.made = play.made; menu.place(v);
  /** 줄 수가 바뀌면 화면을 다시 짠다 */
  const setRows = (n) => { if (rows === n) return; rows = n; size(); letters.relayout(v); seatWords(); menu.place(v); };

  // ── 손 ──
  let id = null, by = letters; const spot = (e) => { const r = canvas.getBoundingClientRect(); return toWorld(v, e.clientX - r.left, e.clientY - r.top); };
  canvas.addEventListener('pointerdown', (e) => { sound.open(); if (near.to > 0 || asleep) { play.shops.knock(); return; } story.now?.touch?.(); if (id !== null) return; const [x, y] = spot(e); if (menu.down(x, y)) return; const hung = Boolean(story.now?.drawTable), thing = (hung ? !yard.lap(x, y) : y > -0.30) && story.now?.down?.(x, y, e.pointerType !== 'mouse'); const pat = hung && !thing ? yard.hand(x, y) : null; if (thing || pat || (!hung && letters.down(x, y, e.pointerType !== 'mouse'))) { by = thing ? story.now : pat ?? letters; id = e.pointerId; try { canvas.setPointerCapture(id); } catch { /* 시험용 가짜 손 */ } } else { yard.tap(x, y, { sign: story.now?.sign, shop: story.now?.shopping }); story.now?.nudge?.(x, y); } });
  canvas.addEventListener('pointermove', (e) => { const [x, y] = spot(e); if (e.pointerId === id) by.move(x, y); else if (e.pointerType === 'mouse') { const hung = Boolean(story.now?.drawTable), h = hung ? null : letters.hit(x, y, false); canvas.style.cursor = h?.letter || h?.hoop || ((hung || y > -0.30) && story.now?.find?.(x, y, 0.03)) ? 'grab' : yard.over(x, y) ? 'pointer' : 'default'; } });
  const lift = (e) => { if (e.pointerId !== id) return; id = null; sound.open(true); by.up(); }; for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, lift);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // 놀이는 화면에 나오기 전부터 창에서 글쇠를 듣는다. 아직 안 보이는 놀이가 혼자 시작하지 않게 골목이 먼저 받아 거기서 멈춘다. 그동안 친 글자는 골목의 글자라, 앉으면 들어가던 일이 그친다
  addEventListener('keydown', (e) => { if (arcade.on && !arcade.now.on) e.stopImmediatePropagation(); if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || asleep || arcade.now?.on) return; if (arcade.on && e.code === 'Escape') { arcade.leave(); return; } if (menu.open) { if (e.code === 'Escape') menu.close(); return; } const ch = KEYS[e.code]; if (story.now?.drawTable) { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); sound.open(true); story.now.key?.(e.code); } } else if (ch) { sound.open(true); story.now?.touch?.(); letters.send(ch); } else if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); sound.open(true); if (letters.hoop.free) letters.spinNow(); } }, true);
  const reseat = () => { if (!play.off) play.hang(v, true); letters.relayout(v); if (!play.off) play.place(v); if (story.now?.drawTable) story.now.place(v); seatWords(); menu.place(v); }; addEventListener('resize', () => { if (asleep) { refit?.(); return; } size(); reseat(); });      // 쉬는 동안 바뀐 창은 돌아올 때 한꺼번에 맞춘다. 돌아오는 중에 바뀌었으면 떠 둔 장부터 화면을 채운다

  // ── 그림을 받는 대로 ──
  const has = (n) => art.map.sheets[n]; await Promise.all([art.plate(`street-${v.plate}`), ...Object.keys(art.map.shades ?? {}).map((n) => art.shade(n)), ...['hand', 'letters', 'mongle', 'bag', 'first-a', 'wisp'].filter(has).map((n) => art.sheet(n)), draw.ready]); size(); sound.book('talk').catch(() => {}); sound.load().then(() => sound.tape('night')).catch(() => {});      // 첫 그림이 온 다음에 소리를 받는다
  const from = at.get('from') ?? (keep.get('first') ? 'play' : 'fire'), soon = [...(/^(play|particle|tail)$/.test(from) ? ['first-e', 'lump', 't-bal'] : ['first-b', 'first-c', 'first-d', 'first-e', 'lump']), 'mouth', 'icons', 'shadow', 'ui', 'flower', 't-gam'].filter(has);
  (async () => { for (const n of soon) await art.sheet(n).catch(() => {}); for (const n of Object.keys(art.map.sheets).filter((k) => !soon.includes(k) && k !== (v.side ? 'cloth-t' : 'cloth-w')).sort((a, b) => /^g-/.test(b) - /^g-/.test(a))) { while (arcade.on) await new Promise((r) => { setTimeout(r, 500); }); await art.warm(n).catch(() => {}); } })();      // 곧 쓸 그림은 차례대로 올리고, 나머지는 파일만 받아 둔다. 이 화면의 꼴에 안 쓰는 천은 창을 돌려 열 때 받는다. 놀이를 받는 동안에는 길을 비켜 준다

  /** 손이 닿는 자리만 k만큼 아래로 내린다 */
  const down = (k) => (k < 0.002 ? view : [view[0], view[1], view[2], view[3] - k * 2.35 * view[1]]);
  shown.to = 1; let last = 0, t = 0, slow = 0, frames = 0;
  /** 배경음악은 첫 불이 켜지는 순간 함께 들어오고, 물을 만들면 물속처럼 먹먹해진다 */
  let heard = ''; const band = () => { const on = story.now !== first || !/^(fire|left)$/.test(first.at), deep = on && !story.now?.drawTable && letters.word() === '물', k = `${on} ${deep}`; if (k !== heard) { heard = k; sound.song(on ? 1 : 0, { deep, sec: on ? 1.8 : 0.8 }); } };
  /** 지금 모습을 한 장 그린다. 가게로 다가가면(near) 골목이 조금 커지며 어두워지고, 틀과 줄은 아래로 내려간다 */
  function paint() {
    if (!plate) return; const k = near.x, under = Math.max(clamp(menu.k.x), clamp(k * 1.15)), eye = k > 0.002 ? closer(v, goal, k) : v; stage.draw(draw, eye === v ? view : glView(eye), eye, plate);
    const a = Math.max(desk.x, under), b = Math.max(1 - desk.x, under); if (a < 0.985) drawTable(draw, down(a), v, art, letters, stage, t); if (board && b < 0.985) board.drawTable(draw, down(b)); menu.draw(draw, view); if (k < 0.5) stage.drawBits(draw, view, true);
    draw.finish({ glowing: 0.085, cut: 1.05, seed: Math.floor(t * 12) % 61, dim: 0.42, exposure: shown.x * 1.18 * (1 - 0.62 * clamp(k) * goal.dark), edge, vig: [0.5, v.side ? 0.55 : 0.6, 0.42, 1.2] });
  }
  function frame(now) {
    if (asleep) return; if (!last) last = now; const raw = (now - last) / 1000; last = now;
    frames += 1; if (arcade.on) slow = 0; else if (frames > 40 && raw < 0.2) { slow = raw > 0.024 ? slow + 1 : Math.max(0, slow - 2); if (slow > 50 && quality > 0.55) { quality *= 0.82; slow = 0; frames = 0; size(); } }      // 느린 기기에서는 촘촘함을 낮춘다. 크기를 바꾸면 그림판이 지워지니 그리기 전에 한다
    draw.tick(now / 1000); const dt = Math.min(raw, 0.05) * pace; t += dt; shown.step(dt); const was = near.x; near.step(dt); if (Math.abs(near.x - was) > 1e-4) putWords();
    if (menu.open) story.now?.touch?.(); letters.step(dt); clock.step(dt); story.now?.step(dt); stage.step(dt); yard.step(dt); menu.step(dt); band(); if (story.now?.drawTable) board = story.now; desk.to = story.now?.drawTable ? 1 : 0; desk.step(dt);
    paint(); requestAnimationFrame(frame);
  }
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); canvas.addEventListener('webglcontextrestored', () => { if (asleep) broken = true; else location.reload(); });      // 기기가 그림판을 거둬 갔다 돌려주면 하던 자리에서 다시 연다
  document.addEventListener('visibilitychange', () => { last = 0; sound.hide(document.hidden); });
  requestAnimationFrame((n) => { frame(n); requestAnimationFrame(() => { root.dataset.ready = '1'; }); });
  globalThis.hangul = { arcade, near, get asleep() { return asleep; }, draw, art, stage, letters, sound, clock, story, play, particle, tail, captions, menu, yard, go: (scene) => go(scene), view: () => v, get quality() { return quality; }, set quality(q) { quality = q; size(); }, freeze: (q) => { quality = q; slow = -1e9; size(); } };
  /** 장면: 첫 1분 → 마음대로 노는 자리 → 두 주 뒤 → 4급. 귀퉁이의 배지로 어디든 바로 간다 */
  const goPlay = async (cold, bare = false) => { menu.here = 'play'; menu.badges = true; story.now = play; setRows(2); seatWords(); await play.begin(v, { fresh: cold, bare }); };
  const goBoard = async (scene) => { menu.here = scene === tail ? 'tail' : 'particle'; menu.badges = true; menu.lit.add(menu.here); keep.put(menu.here, '1'); story.now?.leave?.(); setRows(2); letters.locked = true; story.now = scene; seatWords(); await scene.enter(v); };
  /** 첫날로 돌아갈 때는 어둠 속에서 새로 연다 */
  const again = () => { shown.hz = 1.6; shown.to = 0; sound.loop('fire', 0, 0.3); sound.loop('water', 0, 0.3); setTimeout(() => { const u = new URL(location.href); u.searchParams.set('from', 'fire'); for (const k of ['meet', 'ask']) u.searchParams.delete(k); location.replace(u); }, 420); };
  const go = async (scene) => { if (scene === 'first') { again(); return; } if (scene === menu.here) return; if (scene === 'play') { story.now?.leave?.(); await goPlay(true); return; } await goBoard(scene === 'tail' ? tail : particle); };
  /** 장면 판에서 놀이를 골랐다. 다른 장면에 있었으면 마음대로 노는 자리로 옮겨서 들어간다 */
  const visit = async (name) => { arcade.warm(name); if (story.now !== play) { story.now?.leave?.(); await goPlay(true, true); } play.visit(name); };
  play.on.shop = (name) => { arcade.warm(name); menu.call(name); }; if (keep.get('shop')) menu.lit.add('kitchen'); try { for (const n of JSON.parse(keep.get('shops')) ?? []) menu.lit.add(n); } catch { /* 아직 연 가게가 없다 */ }
  /** 다섯째 부탁에서 몽글이 자고 일어나면 두 주가 지나 있다 */
  play.on.bag = () => menu.show('bag');
  play.on.asked = async (ask, n) => { if (n >= 3) menu.call('particle'); if (n < 5 || keep.get('particle')) return; await clock.wait(4.2); if (story.now !== play || menu.open) return; stage.dark.to = 1; stage.stars.to = 1; sound.play('shimmer', { gain: 0.6 }); await clock.wait(1.4); if (story.now === play && !menu.open) await goBoard(particle); else stage.dark.to = stage.stars.to = 0; };
  particle.on.done = () => { if (particle.said.size >= 6) menu.call('tail'); };
  for (const k of ['particle', 'tail']) if (keep.get(k)) menu.lit.add(k);
  if (from === 'particle' || from === 'tail') { await goBoard(from === 'tail' ? tail : particle); return; } if (from === 'play') { await goPlay(true, Boolean(at.get('meet') || at.get('ask') || at.get('bare'))); const meet = at.get('meet'); if (meet) await play.try(...meet); if (at.get('ask')) await play.asks.enter(Number(at.get('ask'))); return; }
  if (keep.get('first')) menu.badges = true; await first.run(from); keep.put('first', '1'); await goPlay(false);
}
open().catch((e) => { console.error(e); root.dataset.state = 'broken'; });
