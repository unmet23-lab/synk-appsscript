// SYNK 비트. 한 글자가 한 박이다. 내가 친 만큼 노래가 불린다.
//   mount(el, { deck, skin, lang, calm, mute, best, onEnd, onLeave }) → { pause(), resume(), leave() }
// 앱은 말 묶음(deck)과 옷(skin)을 주고, 게임은 판이 끝나면 onEnd(result)를 한 번 부른다. 약속은 experiences/synk-games/README.md에 있다.
import { createAudio } from './audio.mjs';
import { chart as makeChart, AHEAD } from './chart.mjs';
import { createRun, result as makeResult } from './judge.mjs';
import { createStage, setType } from './stage.mjs';
import { ROAD } from './camera.mjs';
import { paintPoster } from './poster.mjs';
import { say } from './words.mjs';

const HERE = new URL('./', import.meta.url), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, ease = (t) => 1 - (1 - t) ** 3, smooth = (t) => t * t * (3 - 2 * t);
const KEYS = { 2: ['KeyF', 'KeyJ'], 4: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], 7: ['KeyS', 'KeyD', 'KeyF', 'Space', 'KeyJ', 'KeyK', 'KeyL'] }, NAMES = { Space: '␣' };
const store = { get(k, or) { try { return JSON.parse(localStorage.getItem(`synk-beat.${k}`)) ?? or; } catch { return or; } }, set(k, v) { try { localStorage.setItem(`synk-beat.${k}`, JSON.stringify(v)); } catch { /* 저장이 막힌 곳 */ } } };
const json = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(`${url} ${r.status}`); return r.json(); });
const NUMBERS = ['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟'];

/** 줄을 몇 층으로 나눌지. 종이를 가장 크게 채우는 쪽을 고른다 */
export function breakRows(words, W, H) {
  const len = (r) => r.reduce((a, w) => a + w.length * .905, 0) + (r.length - 1) * .30; let best = null;
  const cut = (n, from) => { if (n === 1) return [[words.slice(from)]]; const out = []; for (let i = from + 1; i <= words.length - n + 1; i += 1) for (const rest of cut(n - 1, i)) out.push([words.slice(from, i), ...rest]); return out; };
  for (let n = 1; n <= Math.min(4, words.length); n += 1) for (const rows of cut(n, 0)) { const l = rows.map(len), base = Math.min(...l.map((x) => W / x)), size = l.map((x) => Math.min(W / x, base * 1.75)), tall = size.reduce((a, s) => a + s, 0) * 1.0, k = Math.min(1, H / tall), ink = l.reduce((a, x, i) => a + x * (size[i] * k) ** 2, 0) * (rows.some((r) => r.length === 1 && r[0].length === 1 && words.length > 1) ? .8 : 1); if (!best || ink > best.ink) best = { ink, rows }; }
  return best.rows.map((r) => r.flat());
}

export async function mount(el, { deck = null, skin = 'level', lang = 'en', calm = false, mute = false, best = null, onEnd = () => {}, onLeave = () => {}, song: pick = null, options = {} } = {}) {
  const T = say(lang), still = calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
  // ── 겉 ──
  const root = document.createElement('div'); root.className = `beat beat-${skin}`; root.dataset.state = 'load'; root.lang = lang;
  root.innerHTML = `<canvas class="b-stage"></canvas><i class="b-run"></i><button class="b-pause" type="button" aria-label="${T.pause}"><i></i></button><div class="b-keys" aria-hidden="true"></div><div class="b-front"></div><div class="b-back" hidden></div><div class="b-end" hidden></div><p class="b-live" aria-live="polite"></p>`;
  if (!document.querySelector('link[data-beat]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('beat.css', HERE); l.dataset.beat = ''; document.head.append(l); await new Promise((r) => { l.onload = r; l.onerror = r; }); }
  el.append(root); const $ = (s) => root.querySelector(s), canvas = $('.b-stage'), live = $('.b-live');
  const list = await json(new URL('songs/index.json', HERE)), chosen = list.find((s) => s.id === pick) ?? list.find((s) => s.decks.includes(deck?.id)) ?? list[0], folder = new URL(`songs/${chosen.id}/`, HERE), song = await json(new URL('song.json', folder)); deck ??= await json(new URL('deck.json', folder));
  const [info, marks] = await Promise.all([json(new URL('art/stage.json', HERE)), json(new URL('art/foley.json', HERE))]);
  const chars = song.notes.map((n) => n[0]), wordsOf = song.lines.map((_, li) => { const m = new Map(); song.notes.forEach((n, i) => { if (n[4] === li) { if (!m.has(n[5])) m.set(n[5], []); m.get(n[5]).push(i); } }); return [...m.values()]; }), wordIndex = song.notes.map((n) => n[5]);
  await Promise.all([document.fonts?.load?.('800 100px "SUIT"', '한글'), document.fonts?.load?.('700 100px "Inter Tight"', 'A1Ө')].map((p) => p?.catch?.(() => {})));
  const stage = await createStage(canvas, { art: new URL('art/', HERE), info, calm: still }), audio = createAudio({ song, base: folder, foley: { url: new URL('art/foley.wav', HERE), marks }, mute, latency: options.offset ?? store.get('offset', 0), log: options.log ?? null });
  if (!stage) { root.dataset.state = 'none'; $('.b-front').textContent = T.noStage; return { pause() {}, resume() {}, leave() { root.remove(); onLeave(); } }; }

  // ── 고른 것 ──
  const touch = matchMedia('(pointer: coarse)').matches, set = { lanes: options.lanes ?? store.get(touch ? 'lanes.touch' : 'lanes.key', touch ? 2 : 4), hand: options.hand ?? store.get('hand', 'normal'), word: options.word ?? store.get('word', 1), keep: store.get('keep', false), width: options.width ?? store.get('width', touch ? 'slow' : 'normal') };
  let chart, run, gateAt = new Map(), asked = new Map(), state = 'load', gone = false, raf = 0, t = -9, last = 0, W = 0, H = 0, began = 0, playedFrom = 0, tapped = [], counting = null, ended = false, pausedAt = 0;
  const flash = new Float32Array(7), lamp = [0, 0, 0, 0], hold = new Map(), light = { v: .5, s: .25, box: 0, call: 0, rest: 0, dim: 0, sky: 0, sway: 0, swing: 0, push: 0 }, pops = [], flies = [], hits = [], stamps = [], shots = [], hops = [], pointers = new Map(), idle = { press: 0, want: 0, v: 0, glow: 0 };
  const lineAt = song.lines.map((_, li) => { const own = song.notes.filter((n) => n[4] === li); return { from: own[0][1], to: own.at(-1)[1] + own.at(-1)[2], last: own.at(-1)[1] }; }), sectionOf = song.lines.map((l) => song.sections.find((s) => s.id === l.sec));
  const turnAt = lineAt.map((l, i) => (i ? clamp(lineAt[i - 1].last + .42, lineAt[i - 1].last + .16, Math.max(lineAt[i - 1].last + .17, l.from - .26)) : -9));
  const PICKS = { lanes: (touch ? [2, 4] : [2, 4, 7]).map((n) => [n, String(n)]), word: [[0, T.word0], [1, T.word1], [2, T.word2]], hand: [['slow', T.hand0], ['normal', T.hand1], ['fast', T.hand2]] };
  const laneX = (lane, span = 1) => ((lane + span / 2) / chart.lanes - .5) * ROAD, speed = () => (stage.far + .75) / AHEAD[set.hand];
  const build = () => {
    chart = makeChart(song, { lanes: set.lanes, hand: set.hand, word: set.word, weak: deck.weak ?? [] }); run = createRun(chart, { width: set.width }); gateAt = new Map(chart.notes.filter((n) => n.kind === 'gate').map((n) => [n.line, n.k])); asked = new Map(chart.notes.filter((n) => n.part === 'recall' || n.right).flatMap((n) => n.at.map((i) => [i, n])));
    stage.write(['꾹', '빨라', '늦어', ...NUMBERS, ...new Set([...NUMBERS.join(''), ...chart.notes.map((n) => n.text), ...chart.tiles.flatMap((x) => x.text), ...chart.notes.flatMap((n) => [...n.text, ...(n.jamo ? [n.jamo, n.said] : [])])])]);
    root.dataset.lanes = set.lanes; $('.b-keys').innerHTML = touch ? '' : KEYS[set.lanes].map((k) => `<b>${NAMES[k] ?? k.slice(3)}</b>`).join(''); layout();
  };

  // ── 종이 ──
  const pageOf = (li) => ({ key: `l${li}.${stage.frame.tall}`, rows: breakRows(wordsOf[li], ...room()), chars, words: wordIndex, small: lang === 'ko' ? '' : song.lines[li][lang] ?? song.lines[li].en, ...sheet() });
  /** 종이의 위는 화면 밖으로 나가 있다. 글은 보이는 데서 시작한다 */
  const topOf = () => stage.above(stage.frame.tall ? Math.max(38, H * .05) : 26), sheet = () => (stage.frame.tall ? { top: topOf(), type: { pad: .05, lead: .035 } } : { top: topOf(), type: { pad: .03, lead: .02 } }), room = () => { const [w, h] = stage.frame.tall ? [1152, 1104] : [2304, 676], pad = sheet().type.pad; return [w * (1 - pad * 2), h * (1 - (lang === 'ko' ? 0 : .115) - topOf()) * (1 - pad * 2.6)]; };
  const plain = (key, text, small = '') => { const list_ = [...text]; return { key, rows: [list_.map((_, i) => i)], chars: list_, words: list_.map(() => 0), small, ...sheet() }; };
  let page = -1, rolling = null;
  const slotOfLine = (li) => stage.slotOf(`l${li}.${stage.frame.tall}`);
  /** 고르거나 불러낼 글자는 자국도 보이지 않는다. 종이가 답을 미리 알려 주면 듣는 일이 없어진다 */
  const secret = (i) => { const n = asked.get(i); return !!n && !run.done[n.k]; };
  const repaint = (li) => { const slot = slotOfLine(li); if (slot < 0) return; for (const w of wordsOf[li]) for (const i of w) { const s = run.sung.get(i); if (!s) { stage.mark(slot, i, 0, 0, secret(i) ? 0 : run.done[asked.get(i)?.k] ? 1.5 : 1); continue; } if (s.wrong) stage.swap(slot, i, s.wrong); stage.mark(slot, i, s.ink, 1, s.ink ? .4 : 1.5, s.wrong ? 1 : 0); } };
  /** 종이를 다음 줄로 넘긴다. 인쇄기처럼 한 장이 위로 올라간다 */
  function turn(next, quick = false) {
    const slot = stage.setPage(next); if (quick || stage.roll.a === slot) { stage.roll.a = slot; stage.roll.b = slot === 0 ? 1 : 0; stage.roll.up = 0; rolling = null; return slot; }
    if (rolling) { stage.roll.a = rolling.b; } stage.roll.b = slot; stage.roll.up = 0; rolling = { b: slot, from: performance.now() }; return slot;
  }
  function toLine(li, quick) { if (li === page && !quick) return; page = li; turn(pageOf(li), quick); repaint(li); if (li + 1 < song.lines.length && !quick) later(() => { if (!gone && page === li && state === 'play') { stage.setPage(pageOf(li + 1)); repaint(li + 1); } }, 700); }
  const later = (f, ms) => { const id = setTimeout(f, ms); timers.add(id); return id; }, timers = new Set();

  // ── 치기 ──
  function strike(lane, stamp) {
    flash[lane] = Math.max(flash[lane], .30);
    if (state === 'title') { begin(); return; }
    if (state === 'count') { tap(stamp); return; }
    if (state === 'play') return press(lane, audio.when(Math.abs(stamp - performance.now()) > 1000 ? performance.now() : stamp));
  }
  /** 노래의 때 at에 줄을 눌렀다. 맞힌 노트의 번호를 돌려준다 */
  function press(lane, at) {
    const tile = chart.tileAt(at), letter = tile ? tile.text[tile.lanes.indexOf(lane)] : null;
    const e = run.press(lane, at, letter); if (e.type === 'empty') { audio.touch('key', { gain: .35 }); return; } const n = chart.notes[e.k];
    if (e.type === 'hit') land(n, e, lane); else spill(n, e, lane); return e.k;
  }
  /** 손가락을 떼지 않고 옆 줄로 밀면, 넘어간 받침이 때맞춰 불린다 */
  function glide() {
    for (let k = run.head; k < chart.notes.length && chart.notes[k].t <= t; k += 1) { const n = chart.notes[k]; if (run.done[k] || n.from === undefined || run.done[n.from]?.type !== 'hit') continue; for (const p of pointers.values()) if (p.hit === n.from && p.at === n.lane) { p.lane = n.lane; flash[n.lane] = .3; p.hit = press(n.lane, Math.max(n.t, p.since)); break; } }
  }
  function lift(lane, stamp) { hold.delete(lane); if (state !== 'play') return; const e = run.release(lane, audio.when(Math.abs(stamp - performance.now()) > 1000 ? performance.now() : stamp)); if (e?.type === 'dropped') audio.voice('half'); }
  /** 맞았다: 젤리가 눌리고, 빛이 서고, 글자가 종이로 날아가고, 목소리가 앞으로 온다 */
  function land(n, e, lane) {
    const now = performance.now(), strong = [1, .82, .6][e.grade], wide = n.span; for (let l = n.lane; l < n.lane + wide; l += 1) flash[l] = strong;
    const list_ = n.span === chart.lanes ? [0, 1, 2, 3] : [Math.min(3, Math.floor((n.lane + .5) / chart.lanes * 4))]; if (chart.lanes === 2 && n.span === 1) list_.push(n.lane ? 3 : 1); shots.push({ lane: n.lane, span: wide, lamps: list_, strong, from: now });
    light.v = Math.min(1, light.v + .34); if (n.part === 'recall') { const a = song.notes[n.at[0]], b = song.notes[n.at.at(-1)]; audio.sing(a[1], b[1] + b[2]); } else audio.voice('near');
    audio.touch('stamp', { gain: .9, rate: 1 + n.lane * .035 }); audio.touch('squish', { gain: .55 });
    hits.push({ n, lane: n.part === 'recall' ? lane : n.lane, span: n.part === 'recall' ? 1 : n.span, from: now, grade: e.grade, text: n.over ? n.said : n.text }); if (n.next !== undefined) hops.push({ a: n, b: chart.notes[n.next], from: now }); if (n.kind === 'gate') { light.gate = now; light.push = 1; } if (n.part === 'recall') light.call = Math.min(1, light.call + .15);
    if (n.kind === 'hold') hold.set(lane, n);
    send(n, INKS[e.grade], n.part === 'recall' ? lane : null, null, now); if (e.grade > 0 && Math.abs(e.late) > .03) pops.push({ text: e.late < 0 ? '빨라' : '늦어', x: laneX(n.lane, n.span), from: now });
    if (navigator.vibrate && touch) try { navigator.vibrate(e.grade ? 5 : 8); } catch { /* 떨림이 없는 기기 */ }
  }
  const INKS = [1, .8, .55];
  /** 틀린 글자를 골랐다: 그 글자가 성기게 찍혀 노랫말이 이상해진다. 목소리는 멀어진다 */
  function spill(n, e, lane) { const now = performance.now(); flash[lane] = .4; audio.voice('far'); audio.touch('blop', { gain: .8 }); hits.push({ n, lane, span: 1, from: now, grade: 3, text: e.text }); send(n, .38, lane, e.text, now); light.v *= .6; }
  /** 글자를 종이로 보낸다 */
  function send(n, ink, lane, wrong, now) {
    const [x, y, k] = stage.screen(lane === null ? laneX(n.lane, n.span) : laneX(lane), 0, .25); [...(wrong ?? n.text)].forEach((ch, j) => { const i = n.at[j]; if (i === undefined) return; flies.push({ ch, i, line: n.line, ink, wrong: !!wrong, x: x + (j - (n.text.length - 1) / 2) * k * .5, y, size: k * .56, from: now + 28 + j * 18, long: still ? 90 : 120, big: n.kind === 'gate' }); });
  }

  // ── 맞춤: 처음 한 번, 여덟 박을 듣고 친다. 치는 만큼 수가 찍힌다 ──
  function count() {
    state = root.dataset.state = 'count'; tapped = []; audio.wake(); const beat = 60 / song.bpm, ctx = audio.ctx, start = ctx.currentTime + .75; counting = { start, beat, n: 0 };
    turn({ ...plain('count', '하나둘셋넷다섯여섯일곱여덟', T.tap), rows: stage.frame.tall ? [[0, 1, 2], [3, 4, 5, 6], [7, 8, 9, 10], [11, 12]] : [[0, 1, 2, 3, 4], [5, 6, 7, 8, 9, 10, 11, 12]], words: [0, 0, 1, 2, 3, 4, 4, 5, 5, 6, 6, 7, 7] });
    const slot = stage.slotOf('count'); for (let i = 0; i < 13; i += 1) stage.mark(slot, i, 0, 0, 1); for (let i = 0; i < 8; i += 1) audio.touch('wood', { gain: i % 4 ? 2.1 : 2.8, rate: i % 4 ? 1 : 1.335, late: start - ctx.currentTime + i * beat, loose: 0 });
    later(() => { if (state === 'count') finishCount(); }, (8.6 * beat + .75) * 1000);
  }
  function tap(stamp) {
    const n = tapped.length; if (n >= 8) return; const heard = audio.ctx.currentTime - (performance.now() - (Math.abs(stamp - performance.now()) > 1000 ? performance.now() : stamp)) / 1000 - audio.lag; tapped.push(heard - counting.start); lamp[n % 4] = 1; idle.want = 1; idle.glow = 1; later(() => { idle.want = 0; }, 90); audio.touch('stamp', { gain: .8 });
    const at = [0, 0, 1, 2, 3, 4, 4, 5, 5, 6, 6, 7, 7], slot = stage.slotOf('count'), now = performance.now(), [x, y, k] = stage.screen(0, 0, .25); at.forEach((w, i) => { if (w === n) flies.push({ ch: '하나둘셋넷다섯여섯일곱여덟'[i], i, slot, ink: 1, x, y, size: k * .56, from: now, long: 130 }); }); if (n === 7) later(finishCount, 420);
  }
  function finishCount() {
    if (state !== 'count') return; const { beat } = counting, d = tapped.map((x) => { const k = Math.round((x - .05) / beat); return [k, x - k * beat]; }).filter(([k]) => k >= 1 && k <= 8).map((x) => x[1]).sort((a, b) => a - b);
    if (d.length >= 4) { const mid = d[Math.floor(d.length / 2)], spread = d[Math.floor(d.length * .8)] - d[Math.floor(d.length * .2)]; if (spread < .12) { const v = clamp(mid, -.08, .32); audio.offset = Math.round(v * 1000) / 1000; store.set('offset', audio.offset); } }
    store.set('counted', true); go(0);
  }

  // ── 판의 흐름 ──
  async function begin() {
    if (state !== 'title') return; state = root.dataset.state = 'wait'; idle.want = 1; idle.glow = 1; audio.wake(); audio.touch('squish', { gain: 1.4 }); audio.touch('stamp', { gain: 1.2 }); later(() => { idle.want = 0; }, 130); await audio.ready; if (gone) return; audio.wake(); $('.b-front').hidden = true;
    if (!options.skipCount && !store.get('counted', false)) later(count, 260); else later(() => go(options.from ?? 0), 200);
  }
  function go(from) {
    state = root.dataset.state = 'play'; ended = false; build(); for (const n of chart.notes) if (n.t < from) { run.done[n.k] = { type: 'gone' }; } audio.keep = set.keep; audio.unfade(); audio.play(Math.max(-.2, from - (from ? 2.2 : 1.1)), .10); t = from - 3; began = performance.now(); playedFrom = from; page = -1; const li = Math.max(0, lineAt.findIndex((l) => l.to > from)); toLine(li, stage.slotOf(`l${li}.${stage.frame.tall}`) < 0 && false);
  }
  function pause() { if (state !== 'play') return; state = root.dataset.state = 'pause'; pausedAt = t; audio.pause(); const b = $('.b-back'); b.hidden = false; b.innerHTML = `<div class="b-menu"><button type="button" class="b-jelly" data-do="resume">${T.resume}</button><button type="button" data-do="again">${T.again}</button><button type="button" data-do="keep" aria-pressed="${set.keep}">${T.keep}</button><button type="button" data-do="tune">${T.tune}</button><button type="button" data-do="leave">${T.leave}</button></div>`; b.tabIndex = -1; b.focus({ preventScroll: true }); }
  /** 멈춘 데서 두 박쯤 뒤로 가 다시 잇는다. 이미 지난 노트는 그대로 둔다 */
  async function resume() { if (state !== 'pause') return; $('.b-back').hidden = true; await audio.resume(); state = root.dataset.state = 'play'; audio.play(Math.max(-.2, pausedAt - 1.7), .06); audio.voice('half'); }
  function finish() {
    if (ended) return; ended = true; state = root.dataset.state = 'end'; audio.fade(3.2); const seconds = (performance.now() - began) / 1000, r = makeResult(run, song, chart, deck, seconds), s = run.score(); light.ending = performance.now();
    later(() => showEnd(r, s), still ? 200 : 900); onEnd(r);
  }
  async function showEnd(r, s) {
    if (gone) return; const box = $('.b-end'); box.hidden = false; box.innerHTML = `<div class="b-sheet"><canvas class="b-poster" width="1080" height="1920" role="img" aria-label="${song.title.ko}"></canvas><div class="b-side"><p class="b-sum">${T.sum(s.letters, s.all)}</p>${s.word === null ? '' : `<p class="b-sub">${T.knew(run.asked.filter((a) => a.right).length, run.asked.length)}</p>`}<div class="b-acts"><button type="button" class="b-jelly" data-do="again">${T.again}</button><button type="button" data-do="save">${T.save}</button><button type="button" data-do="leave">${T.done}</button></div></div></div>`;
    await paintPoster($('.b-poster'), { song, sung: run.sung, score: s, grain: new URL('art/grain.webp', HERE) }); box.dataset.on = ''; live.textContent = T.sum(s.letters, s.all);
  }
  function title() {
    state = root.dataset.state = 'title'; stage.reset(); turn(plain('title', song.title.ko, lang === 'ko' ? '' : song.title[lang]), true); const slot = stage.slotOf('title'); [...song.title.ko].forEach((_, i) => stage.mark(slot, i, 1, 1, .4));
    const f = $('.b-front'); f.hidden = false; f.innerHTML = Object.entries(PICKS).map(([k, items]) => `<button type="button" data-set="${k}"><small>${T[k]}</small><b>${(items.find(([v]) => v === set[k]) ?? items[0])[1]}</b></button>`).join('');
  }

  // ── 한 장 ──
  function frame(now) {
    if (gone) return; raf = requestAnimationFrame(frame); const dt = Math.min(.05, Math.max(.001, (now - last) / 1000)); last = now; if (!stage.frame) return;
    if (state === 'play') { audio.sync(now); t = audio.at(now); glide(); for (const e of run.advance(t)) if (e.type === 'held') { hold.delete(e.lane); if (e.full) { flash[e.lane] = 1; audio.touch('squish', { gain: .5, rate: 1.25 }); } } else if (e.type === 'miss') { const n = chart.notes[e.k]; if (n.part === 'recall') light.call *= .7; /* 떼창에서는 빈자리만 남는다 */ else audio.voice('far'); light.v *= .72; const slot = slotOfLine(n.line); for (const i of n.at) stage.mark(slot, i, 0, 0, 1.5); } if (t > (song.end ?? song.seconds - .5)) finish(); }
    draw(now, dt);
  }
  function draw(now, dt) {
    const k = (rate) => 1 - Math.exp(-dt * rate), playing = state === 'play' || state === 'pause', beatLong = 60 / song.bpm;
    light.swing += (-light.sway * 980 - light.swing * 12) * Math.min(dt, .02); light.sway = still ? 0 : clamp(light.sway + light.swing * Math.min(dt, .02), -1.3, 1.3); light.push *= Math.exp(-dt * 3.4); stage.push = still ? 0 : .022 * light.push;
    // 줄이 바뀔 때 종이를 넘긴다
    if (playing) { let li = page < 0 ? 0 : page; while (li + 1 < turnAt.length && t >= turnAt[li + 1]) li += 1; if (li !== page) toLine(li); }
    if (rolling) { const u = clamp((now - rolling.from) / (still ? 60 : 300)); stage.roll.up = u < .5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2; if (u >= 1) { stage.roll.a = rolling.b; stage.roll.b = [0, 1, 2].find((x) => x !== rolling.b); stage.roll.up = 0; rolling = null; } }
    // 박
    const clock = playing ? t : now / 1000, bi = playing ? beatIndex(t) : { k: Math.floor(clock / beatLong), f: (clock / beatLong) % 1 }, kick = Math.exp(-bi.f * 5.2) * (((bi.k % 4) + 4) % 4 === 0 ? 1 : .62);
    // 조명
    const sec = playing ? sectionOf[page] : null, chorus = sec && (sec.light ?? 0) >= 1, recall = playing && !!chart.tileAt(t) || (playing && chart.notes[run.head]?.part === 'recall' && chart.notes[run.head].t - t < 2);
    // 후렴의 첫 글자를 치기 전에는 불을 끈다. 치는 순간 종이와 빛기둥이 한꺼번에 켜진다
    const gate = chorus ? chart.notes[gateAt.get(page)] : null, armed = !!gate && !run.done[gate.k], burst = light.gate && now - light.gate < 700;
    const inSong = playing && t > lineAt[0].from - .3, S = armed ? .02 : playing ? (sec?.light ?? .3) : state === 'end' ? 1 : .32; light.s += (S - light.s) * k(burst ? 18 : armed ? 5 : 2.2);
    light.v += ((state === 'end' ? 1 : inSong ? light.v : .55) - light.v) * k(2); light.box += (((chorus && !armed) || state === 'end' ? .35 + .65 * light.v : 0) - light.box) * k(burst ? 24 : chorus && !armed ? 2.6 : 5); light.dim += ((state === 'end' && now - light.ending > (still ? 0 : 700) ? .10 : 1) - light.dim) * k(2.2); const calls = recall ? .42 + .58 * light.call : 1;
    for (let i = 0; i < 7; i += 1) flash[i] *= Math.exp(-dt * (still ? 5 : 8.5)); for (let i = 0; i < 4; i += 1) lamp[i] *= Math.exp(-dt * (still ? 3 : 4.6));
    const titleBeat = state === 'title' || state === 'wait' || state === 'load' ? [0, 1, 2, 3].map((i) => (((bi.k % 4) + 4) % 4 === i ? Math.exp(-bi.f * 2.4) * .42 : 0)) : [0, 0, 0, 0], base = light.s * light.v * .16, sky = chorus && !armed && !recall && !still ? .75 * light.box : 0; light.sky += (sky - light.sky) * k(4);
    const L = [(.32 + .12 * light.s) * (armed ? .55 : 1), (.10 + .56 * light.s - .10 * light.box) * (.42 + .58 * light.v) * calls, .62 + .55 * kick, ...lamp.map((v, i) => v * (1.05 - .35 * light.box) + base + titleBeat[i]), light.box * (.50 + .10 * kick) * calls, light.sky * (bi.k % 2 === 0 ? Math.exp(-bi.f * 1.9) : 0), light.sky * (bi.k % 2 ? Math.exp(-bi.f * 1.9) : 0)];
    // 친 빛이 젖은 바닥을 타고 종이까지 달려가 그 줄을 켠다
    const run_ = Array.from({ length: 7 }, () => [0, 0]); for (let i = shots.length - 1; i >= 0; i -= 1) { const s_ = shots[i], u = (now - s_.from) / 1000; if (!s_.there && u > (still ? 0 : .075)) { s_.there = true; for (const l of s_.lamps) lamp[l] = Math.max(lamp[l], s_.strong); } if (u > .42) { shots.splice(i, 1); continue; } if (still) continue; for (let l = s_.lane; l < s_.lane + s_.span; l += 1) if (!run_[l][1]) run_[l] = [u / .10 * stage.far, s_.strong * .9 * Math.min(1, Math.exp(-(u - .10) * 9))]; }
    for (const [l, n] of hold) { const i = Math.min(3, Math.floor((l + .5) / chart.lanes * 4)); lamp[i] = Math.max(lamp[i], .55 + .12 * Math.sin(now / 47)); flash[l] = Math.max(flash[l], .5); if (t > n.end) hold.delete(l); }
    // 젤리
    const pads = [], ribbons = [], v = speed(), lit = (y) => .42 * clamp(1 - Math.abs(y) / 3.4) ** 1.5, top = 1.05 + .62 * light.s + .15 * light.box, back = .62 + .62 * light.v * light.s + .60 * light.box, thin = chart?.lanes === 7 ? .64 : 1, wideOf = (span) => span * ROAD / chart.lanes - .09 * (chart.lanes === 7 ? .7 : 1);
    if (playing || state === 'end') {
      for (let i = Math.max(0, run.head - 6); i < chart.notes.length; i += 1) {
        const n = chart.notes[i], y = (n.t - t) * v; if (y > stage.far + 1.1) break; const d = run.done[i];
        if (n.next !== undefined && !run.done[n.next] && (!d || d.type === 'hit')) { const b = chart.notes[n.next], yb = (b.t - t) * v; if (yb > 0) ribbons.push({ x: laneX(n.lane), x1: laneX(b.lane), half: .17 * thin, from: y, to: yb, cut: d ? 0 : -99, white: d ? 0 : 1, burn: d ? .97 : 0 }); }
        if (d && d.type !== 'miss') continue; if (y < -2.6) continue;
        const miss = d?.type === 'miss', far = clamp(y / stage.far), fade = miss ? clamp(1 + (y + .7) / 1.4) * .5 : 1; pads.push({ x: laneX(n.lane, n.span), y, wide: wideOf(n.span), thin, press: 0, glow: 0, top: top * lerp(1, .62, far) * (miss ? .35 : 1), back: back * lerp(.95, 1.35, far) * (miss ? .3 : 1), text: n.kind === 'call' ? '' : n.over ? n.said : n.text, show: fade, lit: miss ? 0 : lit(y), ink: 1, big: n.kind === 'gate' ? 1.25 : 1, sy: n.kind === 'call' ? .62 : n.over ? 1 + .16 * Math.exp((n.over - now) / 60) : 1 }); if (n.kind === 'hold') ribbons.push({ x: laneX(n.lane), half: wideOf(1) * .5 * thin * .80, from: Math.max(-.4, y), to: Math.min(stage.far + .6, y + (n.end - n.t) * v), white: miss ? .3 * fade : 1, burn: 0 });
      }
      for (let i = hits.length - 1; i >= 0; i -= 1) { const h = hits[i], u = (now - h.from) / 1000; if (u > .24) { hits.splice(i, 1); continue; } const p = u < .045 ? ease(u / .045) : 1, out = clamp((u - .07) / .16); pads.push({ x: laneX(h.lane, h.span), y: 0, wide: wideOf(h.span) * (1 + .05 * p), thin, press: p, glow: (h.grade === 3 ? 0 : 3.4 - .7 * h.grade) * (1 - out) * Math.min(1, u / .012), top: top * (h.grade === 3 ? .7 : .30) * (1 - out), back: back * .2 * (1 - out), text: h.text, ink: h.grade === 3 ? 1 : 1 - clamp((u - .03) / .03), show: 1 - smooth(out), sy: 1 - .35 * out }); }
      for (const [l, n] of hold) if (n.end > t) { ribbons.unshift({ x: laneX(l), half: wideOf(1) * .5 * thin * .80, from: 0, to: Math.min(stage.far + .6, (n.end - t) * v), white: 0, burn: .97 + .03 * Math.sin(now / 53) }); pads.push({ x: laneX(l), y: 0, wide: wideOf(1) * 1.04, thin, press: .92 + .08 * Math.sin(now / 61), glow: 3.2, top: top * .30, back: back * .2, text: '', show: 1, ink: 0, sy: 1 }); }
      const tile = chart.tileAt(t); if (tile) tile.text.forEach((x, i) => { if (x && !hits.some((h) => h.lane === tile.lanes[i] && now - h.from < 200)) pads.push({ x: laneX(tile.lanes[i]), y: 0, wide: wideOf(1), thin, press: 0, glow: 0, top: top * 1.15, back: back * .5, lit: .42, text: x, show: clamp((t - tile.from) / .12), sy: 1 }); });
    }
    if (state === 'title' || state === 'wait' || state === 'count') { idle.v += ((idle.want - idle.press) * 620 - idle.v * 30) * dt; idle.press = clamp(idle.press + idle.v * dt, -.12, 1.05); idle.glow *= Math.exp(-dt * 7); pads.push({ x: 0, y: 0, wide: state === 'count' ? 1.9 : 1.55, press: clamp(idle.press), glow: idle.glow * 1.8 + idle.press * .8, top: lerp(1.75, .8, clamp(idle.press)), back: .95, lit: .42, text: state === 'count' ? NUMBERS[Math.min(7, tapped.length)] : '꾹', big: 1.12, show: 1, sy: 1 + Math.min(0, idle.press) * -.4 }); }
    light.rest += ((state === 'pause' ? 1 : 0) - light.rest) * k(14); if (light.rest > .01) for (const p of pads) p.show *= 1 - light.rest;
    pads.sort((a, b) => b.y - a.y);
    // 날아가는 글자
    const air = []; for (let i = flies.length - 1; i >= 0; i -= 1) {
      const f = flies[i], u = (now - f.from) / f.long; if (u < 0) continue; const slot = f.slot ?? slotOfLine(f.line), goal = slot >= 0 ? stage.spot(slot, f.i) : null; if (u >= 1 || !goal) { flies.splice(i, 1); if (goal) { if (f.wrong) stage.swap(slot, f.i, f.ch); stamps.push({ slot, i: f.i, ink: f.ink, wrong: f.wrong, from: now }); light.swing += (f.big ? 34 : 15) * (.5 + .5 * f.ink); } continue; }
      const e = ease(u) * .92 + u * .08, x = lerp(f.x, goal.x, e), y = lerp(f.y, goal.y, e), lip = stage.screen(0, stage.far, .52)[1], on = clamp((lip - y) / 24 + .5), white = 1 - on, s = lerp(f.size, goal.size * 1.06, e); air.push({ text: f.ch, x, y, size: s, tint: [white * .96 + .035, white * .96 + .035, white * .955 + .035, .55 + .45 * u], blur: still ? 0 : Math.sin(Math.PI * Math.min(1, u * 1.1)) * 1.5 });
    }
    // 넘어가는 받침: 누른 젤리에서 다음 젤리로 한 번 뛰고, 그 젤리의 글자가 불리는 소리로 바뀐다
    for (let i = hops.length - 1; i >= 0; i -= 1) {
      const h = hops[i], u = still ? 1 : (now - h.from) / Math.min(170, (h.b.t - h.a.t) * 600); if (u >= 1 || run.done[h.b.k]) { h.b.over = now; hops.splice(i, 1); continue; }
      const [x0, y0] = stage.screen(laneX(h.a.lane), 0, .2), [x1, y1, kk] = stage.screen(laneX(h.b.lane), Math.max(0, (h.b.t - t) * v), .2), dark = clamp((u - .74) / .16), c = lerp(1, .035, dark); air.push({ text: h.b.jamo, x: lerp(x0, x1, u), y: lerp(y0, y1, u) - Math.sin(Math.PI * u) * kk * .62, size: kk * .46, tint: [c, c, c, 1], blur: 0 });
    }
    for (let i = stamps.length - 1; i >= 0; i -= 1) { const s = stamps[i], u = clamp((now - s.from) / 130), hot = (1 - u) ** 2; stage.mark(s.slot, s.i, lerp(s.ink, 1.3, hot), .80 + .20 * u, .4 + 1.5 * hot, s.wrong ? 1 : 0); if (u >= 1) stamps.splice(i, 1); }
    for (let i = pops.length - 1; i >= 0; i -= 1) { const p = pops[i], u = (now - p.from) / 420; if (u >= 1) { pops.splice(i, 1); continue; } const [x, y, kk] = stage.screen(p.x, .95 + u * .25, .1); air.push({ text: p.text, x, y, size: kk * .24, tint: [.93, .93, .92, (1 - u) ** .7 * .9] }); }
    const bars = playing ? barsNear(t).map((b) => (b - t) * v) : [], streak = run?.streak ?? 0;
    stage.paint({ t: clock % 100, light: L, lanes: chart?.lanes ?? 4, flash: [...flash], line: playing ? 1 - light.rest : state === 'end' ? 0 : .55, combo: playing && light.rest < .5 && streak >= 8 ? [String(streak), .13 + .10 * Math.max(0, 1 - (now - (hits.at(-1)?.from ?? 0)) / 160)] : ['', 0], bars, dim: light.dim * (1 - .76 * light.rest), under: playing ? -1.6 : -.42, sway: light.sway, pads, flies: air, ribbons, shots: run_ });
    $('.b-run').style.transform = `scaleX(${playing ? clamp(t / (song.end ?? song.seconds)) : 0})`;
  }
  const beatIndex = (x) => { const b = song.beats; let lo = 0, hi = b.length - 1; if (x <= b[0]) { const d = b[1] - b[0], q = (x - b[0]) / d; return { k: Math.floor(q) - song.lead, f: q - Math.floor(q) }; } while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m] <= x) lo = m; else hi = m; } return { k: lo - song.lead, f: clamp((x - b[lo]) / (b[lo + 1] - b[lo] || .5)) }; };
  const barsNear = (x) => { const out = [], b = song.beats; for (let i = song.lead; i < b.length; i += 4) if (b[i] > x - .1 && b[i] < x + AHEAD[set.hand] + .2) out.push(b[i]); return out; };

  // ── 손 ──
  function layout() { if (!stage.frame || !chart) return; const keys = $('.b-keys'); [...keys.children].forEach((b, i) => { const [x, y, k] = stage.screen(laneX(i), -.92); b.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; b.style.fontSize = `${Math.max(12, k * .15)}px`; }); const [, y] = stage.screen(0, -1.0); root.style.setProperty('--under', `${y}px`); }
  const laneOf = (x) => { const [l] = stage.screen(-ROAD / 2, 0), [r] = stage.screen(ROAD / 2, 0), p = (x - l) / (r - l); return p < -.12 || p > 1.12 ? -1 : clamp(Math.floor(p * chart.lanes), 0, chart.lanes - 1); };
  const down = (e) => { if (e.target.closest('button')) return; e.preventDefault(); const b = canvas.getBoundingClientRect(), lane = state === 'title' ? 0 : laneOf(e.clientX - b.left); if (lane < 0) return; const p = { lane, at: lane, since: 0, hit: null }; pointers.set(e.pointerId, p); p.hit = strike(lane, e.timeStamp) ?? null; }, stampOf = (e) => audio.when(Math.abs(e.timeStamp - performance.now()) > 1000 ? performance.now() : e.timeStamp);
  const move = (e) => { const p = pointers.get(e.pointerId); if (!p || state !== 'play') return; const lane = laneOf(e.clientX - canvas.getBoundingClientRect().left); if (lane >= 0 && lane !== p.at) { p.at = lane; p.since = stampOf(e); } };
  const up = (e) => { audio.wake(); const p = pointers.get(e.pointerId); if (!p) return; pointers.delete(e.pointerId); const k = state === 'play' ? chart.notes[p.hit]?.next : undefined; if (k !== undefined && !run.done[k] && p.at === chart.notes[k].lane) { p.lane = p.at; press(p.at, stampOf(e)); } lift(p.lane, e.timeStamp); };
  const key = (e) => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Escape') { if (state === 'play') pause(); else if (state === 'pause') resume(); return; } if (state === 'title' && (e.code === 'Enter' || e.code === 'Space')) { if (e.target.closest?.('button')) return; e.preventDefault(); begin(); return; } if (!chart || e.target.closest?.('.b-menu,.b-acts')) return; const lane = KEYS[set.lanes].indexOf(e.code); if (lane >= 0) { e.preventDefault(); strike(lane, e.timeStamp); } else if (state === 'count') tap(e.timeStamp); }, keyUp = (e) => { const lane = chart ? KEYS[set.lanes].indexOf(e.code) : -1; if (lane >= 0) lift(lane, e.timeStamp); };
  const click = (e) => {
    const b = e.target.closest('button'); if (!b) return; if (b.classList.contains('b-pause')) { pause(); return; }
    if (b.dataset.set) { const k = b.dataset.set, items = PICKS[k], next = items[(items.findIndex(([v]) => v === set[k]) + 1) % items.length]; [set[k], b.lastElementChild.textContent] = next; store.set(k === 'lanes' ? (touch ? 'lanes.touch' : 'lanes.key') : k, set[k]); audio.wake(); audio.touch('key', { gain: 1 }); build(); return; }
    const d = b.dataset.do; if (d === 'resume') resume(); else if (d === 'again') { $('.b-back').hidden = true; $('.b-end').hidden = true; delete $('.b-end').dataset.on; flies.length = hits.length = stamps.length = pops.length = shots.length = hops.length = 0; hold.clear(); audio.resume(); stage.reset(); Object.assign(light, { box: 0, gate: 0, call: 0, sway: 0, swing: 0, push: 0 }); go(0); } else if (d === 'keep') { set.keep = !set.keep; store.set('keep', set.keep); b.setAttribute('aria-pressed', set.keep); } else if (d === 'tune') { $('.b-back').hidden = true; audio.resume(); audio.stop(); store.set('counted', false); stage.reset(); count(); } else if (d === 'save') save(); else if (d === 'leave') leave();
  };
  function save() { $('.b-poster').toBlob((blob) => { const f = new File([blob], `${song.title.ko}.png`, { type: 'image/png' }); if (navigator.canShare?.({ files: [f] }) && touch) navigator.share({ files: [f] }).catch(() => {}); else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); } }, 'image/png'); }
  const hide = () => { if (document.hidden && state === 'play') pause(); }, sized = async () => { const b = root.getBoundingClientRect(); if (!b.width || (Math.abs(b.width - W) < 1 && Math.abs(b.height - H) < 1)) return; const was = stage.frame?.tall; W = b.width; H = b.height; await stage.resize(W, H); root.dataset.tall = stage.frame.tall; layout(); if (was !== undefined && was !== stage.frame.tall) { rolling = null; stage.reset(); if (state === 'title') title(); else if (page >= 0) { const li = page; page = -1; toLine(li, true); } } };
  const box = new ResizeObserver(sized); root.addEventListener('pointerdown', down, { passive: false }); root.addEventListener('pointermove', move); root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up); root.addEventListener('click', click); root.addEventListener('contextmenu', (e) => e.preventDefault()); addEventListener('keydown', key); addEventListener('keyup', keyUp); document.addEventListener('visibilitychange', hide);
  function leave() { if (gone) return; gone = true; cancelAnimationFrame(raf); timers.forEach(clearTimeout); box.disconnect(); removeEventListener('keydown', key); removeEventListener('keyup', keyUp); document.removeEventListener('visibilitychange', hide); audio.close(); stage.close(); root.remove(); onLeave(); }

  await sized(); box.observe(root); build(); title(); last = performance.now(); raf = requestAnimationFrame(frame); audio.ready.catch(() => { $('.b-front').textContent = T.noSound; });
  return { pause, resume, leave, /** 시험과 로봇이 들여다보는 자리 */ inside: { get chart() { return chart; }, get run() { return run; }, get t() { return t; }, get state() { return state; }, audio, stage, song, set, strike, lift, finish, begin } };
}
