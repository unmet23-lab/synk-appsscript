// SYNK 비트. 한 글자가 한 박이다. 내가 친 만큼 노래가 불린다.
//   mount(el, { deck, skin, lang, calm, mute, best, onward, onEnd, onLeave }) → { pause(), resume(), leave() }
// 앱은 말 묶음(deck)과 옷(skin)을 주고, 게임은 한 판이 끝날 때마다 onEnd(result)를 한 번 부른다. 약속은 experiences/synk-games/README.md에 있다.
import { createAudio } from './audio.mjs';
import { chart as makeChart, glance, learnt, paging, solos, stack as pile, tellAt, AHEAD, ROLL } from './chart.mjs';
import { createRun, poured, refill, result as makeResult } from './judge.mjs';
import { createStage, pictures, setType } from './stage.mjs';
import { fit, ROAD } from './camera.mjs';
import { grab, keep } from './grab.mjs';
import { paintPoster } from './poster.mjs';
import { say } from './words.mjs';

const HERE = new URL('./', import.meta.url), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, ease = (t) => 1 - (1 - t) ** 3, smooth = (t) => t * t * (3 - 2 * t);
const KEYS = { 2: ['KeyF', 'KeyJ'], 4: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], 7: ['KeyS', 'KeyD', 'KeyF', 'Space', 'KeyJ', 'KeyK', 'KeyL'] }, NAMES = { Space: '␣' };
const store = { get(k, or) { try { return JSON.parse(localStorage.getItem(`synk-beat.${k}`)) ?? or; } catch { return or; } }, set(k, v) { try { localStorage.setItem(`synk-beat.${k}`, JSON.stringify(v)); } catch { /* 저장이 막힌 곳 */ } } };
/** need가 모두 있어야 읽은 것으로 친다. 로그인이 풀렸거나 점검 중인 서버는 오류를 담은 글을 멀쩡한 답(200)으로 보내기도 한다 */
const json = (url, ...need) => grab(url, async (r) => { const x = await r.json(); if (!need.every((k) => x?.[k])) throw new Error(`${url}의 꼴이 다르다`); return x; });
/** 겉의 옷(beat.css). 한 쪽에 한 번만 입힌다. link로 걸면 앱이 미리 받아 둔 것을 두고 또 받는다 */
const worn = () => document.querySelector('[data-beat]'), dress = async () => {
  if (worn()) return; const at = new URL('beat.css', HERE), textContent = await grab(at, async (r) => { const x = await r.text(); if (!x.includes('.b-last')) throw new Error('beat.css를 끝까지 받지 못했다'); return x; });
  if (worn()) return; const wear = (tag, own) => { const x = Object.assign(document.createElement(tag), own); x.dataset.beat = ''; document.head.append(x); return x; }, s = wear('style', { textContent }); if (s.sheet) return;
  s.remove(); await new Promise((ok, no) => { const x = wear('link', { rel: 'stylesheet', href: at.href, onload: ok, onerror: () => { x.remove(); no(new Error('beat.css를 걸지 못했다')); } }); });      // 쪽 안에 적은 옷을 막는 앱(style-src 'self')에서는 파일째 건다
};
const NUMBERS = ['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟'];
/** 허리가 잘록한 정도. 허리가 붙은 한 덩이는 그 가운데 하나만 친다는 약속이다 */
const NECK = 1.05;

/** 줄을 몇 층으로 나눌지. 종이를 가장 크게 채우되 너비가 비지 않고, 뜻마디(starts: 마디가 시작하는 낱말의 번호)를 가르지 않는 쪽을 고른다 */
export function breakRows(words, W, H, starts = null) {
  const len = (r) => r.reduce((a, w) => a + w.length * .905, 0) + (r.length - 1) * .30; let best = null;
  const cut = (n, from) => { if (n === 1) return [[words.slice(from)]]; const out = []; for (let i = from + 1; i <= words.length - n + 1; i += 1) for (const rest of cut(n - 1, i)) out.push([words.slice(from, i), ...rest]); return out; };
  for (let n = 1; n <= Math.min(4, words.length); n += 1) for (const rows of cut(n, 0)) { const l = rows.map(len), base = Math.min(...l.map((x) => W / x)), size = l.map((x) => Math.min(W / x, base * 1.75)), tall = size.reduce((a, s) => a + s, 0) * 1.0, k = Math.min(1, H / tall), ink = l.reduce((a, x, i) => a + x * (size[i] * k) ** 2, 0) * (rows.some((r) => r.length === 1 && r[0].length === 1 && words.length > 1) ? .8 : 1) * Math.min(1, k / .9) * .5 ** (starts ? rows.slice(1).filter((r) => !starts.includes(words.indexOf(r[0]))).length : 0); if (!best || ink > best.ink) best = { ink, rows }; }
  return best.rows.map((r) => r.flat());
}

/** 묶음을 받으면 그 묶음의 노래로 연다 */
const songFor = (list, deck, pick) => list.find((s) => s.id === pick) ?? list.find((s) => !deck || s.decks.includes(deck.id)) ?? list[0];
/** 첫 그림과 첫 소리에 드는 파일을 한꺼번에 받아 둔다. 답: 온 것들 */
const gather = (w, h) => Promise.all(['songs/index.json', 'art/stage.json', 'art/foley.json', 'art/foley.wav', ...(worn() ? [] : ['beat.css']), ...pictures(fit(w, h).tall).map((x) => `art/${x}`)].map((x) => keep(new URL(x, HERE))));
/** 앱이 고르는 화면에서 부른다. 첫 그림에 드는 것과 노래를 받아만 두고 화면, 그림판, 소리판은 건드리지 않는다. 고르지 않고 나갈 수도 있으니 모두 합쳐 5MB를 넘기지 않는다. 못 받아도 조용하다 */
export async function warm({ deck = null, song: pick = null } = {}) {
  const first = gather(innerWidth, innerHeight); try {
    const { id } = songFor(JSON.parse(await (await keep(new URL('songs/index.json', HERE))).text()), deck, pick), folder = new URL(`songs/${id}/`, HERE), got = (await Promise.all([keep(new URL('song.json', folder)), deck ? null : keep(new URL('deck.json', folder)), first])).flat();
    const { audio } = JSON.parse(await got[0].text()); let room = got.reduce((a, x) => a - (x?.size ?? 0), 5e6); for (const x of [audio.back, audio.vocal]) room -= (await keep(new URL(x, folder), room))?.size ?? 0;
  } catch { /* 목록이나 악보를 못 받았으면 앉힐 때 다시 받는다 */ } await first;
}

/** 연 것을 놓는 일들. 앉히면서 하나씩 쌓고, 나갈 때나 앉히다 넘어졌을 때 거꾸로 모두 놓는다. 화면에 남는 것(shown)은 따로 쌓아 맨 나중에 걷는다 */
const empty = (bin) => { while (bin.length) { try { bin.pop()(); } catch { /* 이미 놓았다 */ } } };
/** 나간다고 앱에 알린다. 앱이 약속을 돌려주면 마지막 그림을 그때까지(길어야 1.5초) 세워 두었다가 걷고, 아니면 바로 걷는다 */
const bow = (tell, clear) => { let till, late; const done = () => { clearTimeout(late); clear(); }; try { till = tell(); } finally { if (till?.then) Promise.race([till, new Promise((r) => { late = setTimeout(r, 1500); })]).then(done, done); else clear(); } };
export async function mount(el, options) { const bin = [], shown = []; try { return await seat(el, bin, shown, options); } catch (e) { empty(bin); empty(shown); throw e; } }

async function seat(el, bin, shown, { deck = null, skin = 'level', lang = 'en', calm = false, mute = false, best = null, onward = null, onEnd = () => {}, onLeave = () => {}, song: pick = null, options = {} } = {}) {
  const T = say(lang), still = calm || matchMedia('(prefers-reduced-motion: reduce)').matches, at0 = el.getBoundingClientRect(), arrived = gather(at0.width || innerWidth, at0.height || innerHeight);
  // ── 겉 ──
  const root = document.createElement('div'); root.className = `beat beat-${skin}`; root.dataset.state = 'load'; root.lang = lang; if (!options.alone) root.dataset.app = '';
  root.innerHTML = `<canvas class="b-stage"></canvas><i class="b-run"></i><button class="b-pause" type="button" aria-label="${T.pause}"><i></i></button>${options.alone ? '' : `<button class="b-close" type="button" data-do="leave" aria-label="${T.leave}"><i></i></button>`}<div class="b-keys" aria-hidden="true"></div><p class="b-hint" hidden></p><p class="b-mean" aria-hidden="true"></p><div class="b-front"></div><div class="b-songs" role="group" aria-label="${T.songs}" hidden></div><div class="b-back" hidden></div><div class="b-end" hidden></div><p class="b-live" aria-live="polite"></p>`;
  const [list, info, marks] = await Promise.all([...[['songs/index.json', 0], ['art/stage.json', 'jelly', 'tall', 'wide'], ['art/foley.json', 'hit']].map(([x, ...need]) => json(new URL(x, HERE), ...need)), dress()]);
  el.append(root); shown.push(() => root.remove()); const $ = (s) => root.querySelector(s), live = $('.b-live'); let canvas = $('.b-stage');
  // 묶음을 받으면 그 묶음의 노래만 튼다. 받지 않으면(혼자 열 때) 제목 종이에서 노래를 고른다
  const given = deck, songs = given ? list.filter((s) => s.decks.includes(given.id)) : list, first = songFor(list, given, pick);
  let song, chars, wordsOf, wordIndex, lineAt, sectionOf, turnAt, peekAt = [], beside = [], again, knows = [], audio, raf = 0, busy = false, gone = false;
  const later = (f, ms) => { const id = setTimeout(f, ms); timers.add(id); return id; }, timers = new Set(); bin.push(() => audio?.close(), () => { gone = true; cancelAnimationFrame(raf); timers.forEach(clearTimeout); });
  function leave() { if (gone) return; empty(bin); root.inert = true; bow(onLeave, () => empty(shown)); }
  /** 노래 하나를 들인다. 노래에 매인 값은 모두 여기서만 바뀐다 */
  async function take(id, wait = null) {
    const folder = new URL(`songs/${id}/`, HERE), got = await Promise.all([json(new URL('song.json', folder), 'notes', 'lines', 'beats'), given ?? json(new URL('deck.json', folder), 'items')]); if (gone) return;
    [song, deck] = got; chars = song.notes.map((n) => n[0]); wordIndex = song.notes.map((n) => n[5]); sectionOf = song.lines.map((l) => song.sections.find((x) => x.id === l.sec));
    wordsOf = song.lines.map((_, li) => { const m = new Map(); song.notes.forEach((n, i) => { if (n[4] === li) { if (!m.has(n[5])) m.set(n[5], []); m.get(n[5]).push(i); } }); return [...m.values()]; });
    ({ lineAt, turnAt, again } = paging(song)); peekAt = []; beside = [];
    const old = audio, mine = audio = createAudio({ song, base: folder, foley: { url: new URL('art/foley.wav', HERE), marks }, mute, latency: options.offset ?? 0, log: options.log ?? null, ctx: old?.ctx ?? null, held: old?.held ?? null, wait }); if (old) { old.untaste(); later(() => old.part(), 400); }
    mine.ready.catch(() => {});      // 못 받은 것은 시작을 누를 때 다시 받는다
    if (wait) arrived.then(() => { if (!gone && root.dataset.state !== 'none') for (const x of [song.audio.back, song.audio.vocal]) keep(new URL(x, folder)); });      // 그림이 다 왔으면 무대를 짓는 사이에 노래를 받아 둔다. 그림과 함께 받으면 좁은 길에서 그림이 밀린다
  }
  let rise; const risen = new Promise((r) => { rise = r; }), taken = take(first.id, risen); taken.catch(() => {});        // 악보와 무대를 나란히 받는다. 노래는 첫 그림이 선 뒤에 푼다
  await Promise.all([document.fonts?.load?.('800 100px "SUIT"', '한글'), document.fonts?.load?.('700 100px "Inter Tight"', 'A1Ө')].map((p) => p?.catch?.(() => {})));
  const raise = () => createStage(canvas, { art: new URL('art/', HERE), info, calm: still }); let stage = null, lost = false; shown.push(() => { if (stage) stage.close(); else canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); }); stage = await raise();          // 무대를 짓다 넘어졌어도 연 그림판은 놓는다
  if (!stage) { root.dataset.state = 'none'; $('.b-front').textContent = T.noStage; root.addEventListener('click', (e) => { if (e.target.closest('[data-do=leave]')) leave(); }); return { pause() {}, resume() {}, leave }; }

  // ── 고른 것 ──
  const stack = (s) => (set.lanes === 2 ? s : pile(s));          // 두 줄의 젤리는 넓어서 긴 낱말도 한 줄로 앉는다
  const touch = matchMedia('(pointer: coarse)').matches, set = { lanes: options.lanes ?? store.get(touch ? 'lanes.touch' : 'lanes.key', touch ? 2 : 4), hand: options.hand ?? store.get('hand', 'normal'), word: options.word ?? store.get('word', 1), keep: store.get('keep', false), width: options.width ?? store.get('width', touch ? 'slow' : 'normal') };
  let chart, run, firstCall = -1 /* 떼창의 첫 빈 젤리. 말이 들어올 자리가 하나 패어 있다 */, gateAt = new Map(), asked = new Map(), called_ = new Set(), state = 'load', t = -9, last = 0, W = 0, H = 0, began = 0, playedFrom = 0, tapped = [], counting = null, ended = false, pausedAt = 0, charge = null, dropAt = new Map(), lates = [], verdict = null, flood = null, filled = 0, broke = null, throbbed = 0, gaps = [], alone = false /* 떼창이라 가수가 물러나 있다 */, restAt = 0, waking = false, waiting = null, sizing = null, snug = false /* 종이가 화면의 귀퉁이까지 닿는다. 아니면 멈춤과 닫기는 어둠 위에 놓인다 */, wing = 0 /* 옆이 빈 컴퓨터 창에 선 세로 무대에서, 판정과 이어친 수가 가운데에서 왼쪽으로 물러난 만큼. 길 아래에는 글쇠 글자가 있다 */, hung = [0, 1] /* 종이를 앉힐 때의 윗자리와 뜻의 크기. 화면이 낮아져 이것이 달라지면 다시 앉힌다 */, laid = [] /* 떼창의 젤리마다 적힌 말과 떠오른 때 */;
  const flash = new Float32Array(7), lamp = [0, 0, 0, 0], hold = new Map(), light = { v: .5, s: .25, box: 0, call: 0, rest: 0, hush: 0, dim: .8 /* 첫 장부터 무대가 서 있다 */, sky: 0, sway: 0, swing: 0, push: 0, full: 0, tint: 0, arm: 0 }, spot = { u: .5, v: .5, r: 2, on: 0 }, flies = [], hits = [], rests = [] /* 고르지 않은 쪽의 반쪽 */, stamps = [], shots = [], hops = [], plucks = [], quakes = [], pointers = new Map(), idle = { press: 0, want: 0, v: 0, glow: 0 };
  const PICKS = { lanes: (touch ? [2, 4] : [2, 4, 7]).map((n) => [n, T.lanes(n)]), word: [[0, T.word0], [1, T.word1], [2, T.word2]], hand: [['slow', T.hand0], ['normal', T.hand1], ['fast', T.hand2]] };
  const laneX = (lane, span = 1) => ((lane + span / 2) / chart.lanes - .5) * ROAD, speed = () => (stage.far + .75) / AHEAD[set.hand];
  const build = () => {
    chart = makeChart(song, { lanes: set.lanes, hand: set.hand, word: set.word, weak: deck.weak ?? [], seed: options.seed ?? 1 + Math.floor(Math.random() * 1e6) /* 답이 놓이는 쪽은 판마다 다르다 */ }); run = createRun(chart, { width: set.width, seen: (n) => lang !== 'ko' /* 한국어 화면에는 뜻이 없다 */ && (n.line === told.line ? told.v > .5 : n.line === look.line ? look.v > .5 : !shut(n.line)) }); opened.clear(); ({ turnAt } = paging(song, chart.notes)); ({ peekAt, beside } = glance(chart.notes, { turnAt }, set.hand)); gaps = solos(song, chart.notes); firstCall = chart.notes.findIndex((n) => n.part === 'recall'); gateAt = new Map(chart.notes.filter((n) => n.kind === 'gate').map((n) => [n.line, n.k])); asked = new Map(chart.notes.flatMap((n) => { const lead = n.follow === undefined ? n : chart.notes[n.follow]; return n.right || lead.part === 'recall' ? n.at.map((i) => [i, { own: n, lead }]) : []; })); called_ = new Set(chart.notes.filter((n) => n.part === 'recall').map((n) => n.line)); knows = learnt(song, chart.notes, deck.known);
    dropAt = new Map(chart.notes.filter((n) => n.kind === 'gate').map((n) => { const b = chart.bars.find((x) => x >= n.t - .02); return [n.k, b - n.t < .75 ? b : n.t]; }));
    letters();
    root.dataset.lanes = set.lanes; $('.b-keys').innerHTML = touch ? '' : KEYS[set.lanes].map((k) => `<b>${NAMES[k] ?? k.slice(3)}</b>`).join(''); layout();
  };
  /** 젤리에 앉을 글자를 글자판에 적는다 */
  const letters = () => stage.write(['꾹', '시작', '계속', '또', '▭', '팡', '딱', '빨라', '늦어', ...NUMBERS, ...new Set([...NUMBERS.join(''), ...chart.notes.map((n) => n.label ?? n.text), ...chart.tiles.flatMap((x) => x.text.map(stack)), ...chart.notes.flatMap((n) => [...n.text, ...(n.jamo ? [n.jamo, n.said] : [])])])]);

  // ── 종이 ──
  // 노래에서 다시 만난 줄과, 앱에서 이미 배운 말(deck.known)로 된 줄은 뜻을 먼저 떠올리게 한다. 고를 글자를 고르고 줄의 반이 지나면 드러난다(줄이 끝난 뒤에 드러내면 종이가 곧 넘어가 읽을 틈이 없다). 종이를 누르면 먼저 볼 수 있고, 놓치거나 틀리면 그때 바로 보인다
  const hides = (li) => (again[li] || knows[li]) && !called_.has(li), opened = new Set() /* 뜻을 연 줄. 종이를 누르거나 틀리거나 다 답하면 열리고, 종이가 넘어가거나 화면을 돌려도 열린 채다 */, shut = (li) => hides(li) && !opened.has(li), told = { line: -1, v: 0, at: 0 }, look = { line: -1, v: 0, from: 0 } /* 앞 종이의 아랫단이 걷혀 미리 보이는 다음 줄 */, fill = { line: -1, v: 0 };
  /** 후렴의 종이는 노랗다. 문이 있는 첫 줄은 문을 터뜨릴 때 물들고, 떼창은 불러낸 만큼 차오른다 */
  const toneOf = (li) => ((sectionOf[li].light ?? 0) < 1 || (song.lines[li].talk && !song.lines[li].talk.clap) ? 0 : called_.has(li) ? called(li) : gateAt.has(li) ? (run.done[gateAt.get(li)]?.type === 'hit' ? 1 : 0) : 1), called = (li) => { const ids = lineAt[li].ids; return ids.filter((i) => { const s = run.sung.get(i); return s?.ink && !s.wrong; }).length / ids.length; };
  const meanOf = (li) => (lang === 'ko' ? '' : song.lines[li][lang] ?? song.lines[li].en);
  /** 고를 말로 시작하는 줄은 빈칸이 든 문장(ask)을 아래에 함께 적어 두고, 앞 종이의 아랫단이 걷힐 때 그 문장과 뜻이 먼저 보이게 한다. 떼창에서는 다음 줄의 뜻(beside)을 앞 종이에 나란히 적는다 */
  const pageOf = (li) => {
    const p = { tone: toneOf(li), late: hides(li), key: keyOf(li), chars, words: wordIndex, small: meanOf(li), ask: peekAt[li] < Infinity ? wordsOf[li].map((w) => w.map((i) => (asked.has(i) ? null : chars[i]))) : null, beside: beside[li + 1] ? meanOf(li + 1) : '', spare: peekAt[li + 1] < Infinity ? (lang === 'ko' ? 1 : 2) : 0, ...sheet() };
    return { ...p, rows: breakRows(wordsOf[li], ...room(p), song.lines[li].cut) };
  };
  /** 종이의 위는 화면 밖으로 나가 있다. 글은 보이는 데서 시작한다 */
  const topOf = () => stage.above(stage.frame.tall ? Math.max(38, H * .05) : 26), sheet = () => (stage.frame.tall ? { top: topOf(), type: { pad: .05, lead: .035 } } : { top: Math.min(.5, topOf()) /* 아주 낮은 화면에서도 큰 글이 앉을 자리는 남긴다 */, type: { pad: .03, lead: .02 } }), room = (p) => { const [w, h] = stage.frame.tall ? [1152, 1104] : [2304, 676], { pad } = p.type; return [w * (1 - pad * 2), h * (1 - stage.low(p) - p.top) * (1 - pad * 2.6)]; };
  const plain = (key, text, small = '') => { const list_ = [...text]; return { key, rows: [list_.map((_, i) => i)], chars: list_, words: list_.map(() => 0), small, ...sheet() }; }, titleKey = () => `title.${song.id}`;
  let page = -1, rolling = null; const BLANK = { key: 'end', rows: [], chars: [], words: [] };
  const keyOf = (li) => `l${li}.${stage.frame.tall}`, slotOfLine = (li) => stage.slotOf(keyOf(li));
  /** 고르거나 불러낼 글자는 자국도 보이지 않는다. 종이가 답을 미리 알려 주면 듣는 일이 없어진다. 떼창에서는 이어 부를 글자까지 함께 감췄다가, 말을 맞히면 그 자국이 드러나고 틀리거나 놓치면 온 말이 테두리로 드러난다 */
  const secret = (i) => { const a = asked.get(i); return !!a && !run.done[a.lead.k]; }, missed = (i) => { const a = asked.get(i); return !!a && (!!run.done[a.own.k] || (!!run.done[a.lead.k] && run.done[a.lead.k].type !== 'hit')); }, dentOf = (li) => (toneOf(li) ? 1 : 1.6);
  /** 떼창에서 이 말에 딸려 이어 부르는 글자 */
  const tail = (n) => (n.part === 'recall' ? chart.notes.filter((x) => x.follow === n.k).flatMap((x) => x.at) : []);
  const repaint = (li) => { const slot = slotOfLine(li); if (slot < 0) return; for (const w of wordsOf[li]) for (const i of w) { const s = run.sung.get(i); if (!s) { if (missed(i)) hollow(slot, i); else stage.mark(slot, i, 0, 0, secret(i) ? 0 : dentOf(li)); continue; } if (s.wrong) stage.swap(slot, i, s.wrong); if (s.ink) set_(slot, i, s, .4); else hollow(slot, i); } };
  /** 불린 글자를 찍는다. 길게 부르는 글자는 누른 만큼만 차 있다 */
  const set_ = (slot, i, s, dent, ink = s.ink) => (s.held === undefined || s.held >= 1 ? stage.mark(slot, i, ink, 1, dent, s.wrong ? 1 : 0) : stage.pour(slot, i, .10 + .90 * s.held, dent));
  /** 놓친 글자는 속이 빈 테두리로 남는다. 아직 오지 않은 글자의 눌린 자국과 한눈에 갈린다 */
  const hollow = (slot, i) => stage.mark(slot, i, .7, 0, 0, 2);
  /** 종이를 다음 줄로 넘긴다. 인쇄기처럼 한 장이 위로 올라간다 */
  function turn(next, quick = false) {
    const slot = stage.setPage(next), { roll } = stage; if (quick || roll.a === slot) { roll.a = slot; roll.b = slot === 0 ? 1 : 0; roll.up = roll.peek = 0; rolling = null; return slot; }
    if (rolling) roll.a = rolling.b; if (rolling || roll.b !== slot) roll.peek = 0; roll.b = slot; roll.up = 0; rolling = { b: slot, from: performance.now(), met: roll.peek > 0 /* 아랫단이 이미 걷혀 있었다 */ }; return slot;
  }
  function toLine(li, quick) {
    if (li === page && !quick) return; page = li; const met = look.line === li; Object.assign(told, { line: li, v: met ? look.v : shut(li) ? 0 : 1, at: tellAt(chart.notes, { lineAt, turnAt, peekAt }, li) }); look.line = -1; const slot = turn(pageOf(li), quick); stage.tell(slot, told.v); if (!rolling?.met) stage.hint(slot, 0); repaint(li);
  }
  /** 노래의 때 x에 걸려 있을 줄 */
  const lineOf = (x) => { let li = 0; while (li + 1 < turnAt.length && x >= turnAt[li + 1]) li += 1; return li; };
  /** 때가 되면 앞 종이의 아랫단을 한 단 걷는다. 다음 종이가 아직 덜 짜였으면 다 짜이는 대로 걷는다 */
  function peek(now, k) {
    if (rolling) return; const li = page + 1, slot = t >= (peekAt[li] ?? Infinity) ? slotOfLine(li) : -1, { roll } = stage; if (slot < 0) { look.line = -1; roll.peek = 0; return; }
    if (look.line !== li) { Object.assign(look, { line: li, v: shut(li) ? 0 : 1, from: now }); roll.b = slot; stage.hint(slot, 1); stage.tell(slot, look.v); }
    if (opened.has(li) && look.v < 1) { look.v = clamp(look.v + (1 - look.v) * k(14)); if (look.v > .99) look.v = 1; stage.tell(slot, look.v); } roll.peek = stage.footing(slot).lift * ease(clamp((now - look.from) / (still ? 40 : 260)));
  }
  /** 이번 줄을 치는 동안 다음 종이를 한 장면에 조금씩 짜 둔다. 마지막 줄 다음은 포스터가 앉을 빈 종이다 */
  function ahead() { if (state !== 'play' || page < 0 || (rolling && !(peekAt[page + 1] < t + .8) /* 곧 미리 보일 종이는 넘어가는 동안에도 짠다 */)) return; const li = page + 1, more = li < song.lines.length; if (!stage.knows(more ? keyOf(li) : BLANK.key)) stage.prepare(more ? pageOf(li) : BLANK); if (stage.work(2.2) && more) repaint(li); }

  // ── 치기 ──
  /** 친 떨림이 길을 타고 종이까지 달려가며, 오고 있는 젤리를 하나씩 출렁이게 한다 */
  const jolt = (x, y, now) => { if (still) return 0; let s = 0; for (const q of quakes) { const u = (now - q.from) / 1000 - Math.max(0, y) / stage.far * .13; if (u > 0) s += q.k * Math.exp(-Math.abs(x - q.x) / 1.6 - u * 7.5) * Math.sin(u * 34); } return clamp(s, -.26, .30); };
  function strike(lane, stamp) {
    flash[lane] = Math.max(flash[lane], .30);
    if (state === 'title') { begin(); return; }
    if (state === 'count') { tap(stamp); return; }
    if (state === 'play') return press(lane, audio.when(Math.abs(stamp - performance.now()) > 1000 ? performance.now() : stamp));
  }
  /** 노래의 때 at에 줄을 눌렀다. 맞힌 노트의 번호를 돌려준다 */
  function press(lane, at) {
    const was = run.streak;
    const g = chart.notes.find((n) => n.charge !== undefined && !run.done[n.k] && at > n.charge - .32 && at < n.t - .16);
    if (g) { if (!charge) { charge = { n: g, lane, from: performance.now(), beat: beatIndex(at).k, bump: performance.now(), fill: 0 }; audio.touch('squish', { gain: 1.1, rate: .62 }); audio.touch('hit', { gain: .7, rate: .5 }); audio.lid({ to: 380, seconds: Math.max(.2, g.t - at - .12) }); } return; }
    const e = run.press(lane, at); if (e.type === 'empty') { if (!e.double) audio.touch('key', { gain: .22 }); return; } const n = chart.notes[e.k];
    if (e.type === 'hit') land(n, e, lane); else { spill(n, e, lane); snap(was); } return e.k;
  }
  /** 이어 치던 수가 끊기면 그 수가 바닥으로 툭 떨어진다 */
  const snap = (was) => { if (was >= 8) broke = { n: was, from: performance.now() }; };
  /** 후렴의 문을 연다: 온 길을 누르고 있던 손이 첫 글자에 터진다 */
  /** 문을 누르는 동안 종이가 차 있는 만큼. 떼창에서는 이미 불러낸 데서부터 차오른다 */
  const swell = () => lerp(called_.has(charge.n.line) ? called(charge.n.line) : 0, 1, charge.fill);
  function open(at) { const { n, lane } = charge; filled = swell(); charge = null; audio.lid(); press(lane, clamp(at, n.t - .04, n.t + .04)); }
  function drop() { if (!charge) return; flood = { line: charge.n.line, from: performance.now(), base: swell(), to: called_.has(charge.n.line) ? called(charge.n.line) : 0, long: 200 }; charge = null; audio.lid(); plucks.push({ x: 0, deep: .16, from: performance.now(), whole: 1 }); }
  /** 손가락을 떼지 않고 옆 줄로 밀면, 넘어간 받침이 때맞춰 불린다 */
  function glide() {
    for (let k = run.head; k < chart.notes.length && chart.notes[k].t <= t; k += 1) { const n = chart.notes[k]; if (run.done[k] || n.from === undefined || run.done[n.from]?.type !== 'hit') continue; for (const p of pointers.values()) if (p.hit === n.from && p.at === n.lane) { p.lane = n.lane; flash[n.lane] = .3; p.hit = press(n.lane, Math.max(n.t, p.since)); break; } }
  }
  function lift(lane, stamp) { hold.delete(lane); if (state !== 'play') return; const at = audio.when(Math.abs(stamp - performance.now()) > 1000 ? performance.now() : stamp); if (charge?.lane === lane) { if (at > charge.n.t - .24) open(at); else drop(); return; } const e = run.release(lane, at); if (!e) return; const n = chart.notes[e.k]; if (e.type === 'dropped') { if (n.follow !== undefined || n.part === 'recall') audio.hush(); else sings('half'); } seep(n, performance.now()); }
  /** 지금 소리의 길로 들어가고 있는 노래의 자리(초). 귀에 들리는 때(t)보다 소리 늦음만큼 앞서 있다. 목소리를 옮길 때는 이 자리로 센다 */
  const fed = () => t + audio.lag + audio.offset;
  /** 목소리를 앞이나 뒤로 옮긴다. 가수가 물러나 있는 떼창에서는 그대로 둔다 */
  const sings = (where) => { if (!alone) audio.voice(where); };
  /** 맞았다: 젤리가 눌리고, 빛이 서고, 글자가 종이로 날아가고, 목소리가 앞으로 온다 */
  function land(n, e, lane) {
    // 떼창의 말은 고른 젤리 자리에서, 이어지는 글자는 그 말이 떨어지는 자리에서 터진다
    const free = n.part === 'recall' || n.follow !== undefined, spot_ = n.follow !== undefined ? run.done[n.follow].lane : free ? lane : n.lane, wide = free ? 1 : n.span;
    const now = performance.now(), strong = [1, .82, .6][e.grade]; for (let l = spot_; l < spot_ + wide; l += 1) flash[l] = strong; if (n.part === 'recall') run.done[n.k].from = now;
    const list_ = wide === chart.lanes ? [0, 1, 2, 3] : [Math.min(3, Math.floor((spot_ + .5) / chart.lanes * 4))]; if (chart.lanes === 2 && wide === 1) list_.push(spot_ ? 3 : 1); shots.push({ lane: spot_, span: wide, lamps: list_, strong, from: now });
    light.v = Math.min(1, light.v + .34); if (free) { const a = song.notes[n.at[0]], b = song.notes[n.at.at(-1)]; audio.sing(a[1], b[1] + b[2]); for (const i of tail(n)) stage.mark(slotOfLine(n.line), i, 0, 0, dentOf(n.line)); } else { for (const s of gaps) if (s.from < n.t && fed() < s.to) { s.to = -9; alone = false; } /* 떼창 다음의 글자를 조금 일찍 쳐도 가수가 곧바로 돌아온다 */ sings('near'); }
    if (n.clap) { audio.duck(.78, .05); audio.touch('clap', { gain: [1.3, 1.2, 1.1][e.grade], loose: .05 }); } else knock(n.at[0], [1, .9, .78][e.grade]); plucks.push({ x: laneX(spot_, wide), deep: n.kind === 'gate' ? .36 : .08 + .09 * strong, from: now, whole: n.kind === 'gate' ? 1 : 0 }); quakes.push({ x: laneX(spot_, wide), k: n.kind === 'gate' ? .62 : n.big ? .40 : .14 + .16 * strong, from: now }); if (quakes.length > 6) quakes.shift(); if (n.kind === 'gate') audio.touch('seal', { gain: 1.15, loose: 0 });
    hits.push({ n, lane: spot_, span: wide, from: now, grade: e.grade, text: n.part === 'recall' ? stack(n.text) : n.over ? n.said : n.label ?? n.text }); part(n, lane); if (n.next !== undefined) { hops.push({ a: n, b: chart.notes[n.next], from: now }); audio.touch('slide', { gain: .26, rate: 1.25 }); } if (n.kind === 'gate' || n.finale) { light.gate = now; light.push = 1; const own = called_.has(n.line); flood = { line: n.line, from: now, base: Math.max(filled, own && fill.line === n.line ? fill.v : 0), to: own ? called(n.line) : 1, long: 190 }; filled = 0; } if (n.big) { audio.touch('seal', { gain: .50, rate: 1.14, loose: .01 }); light.push = Math.max(light.push, .34); light.swing += 12; } if (n.part === 'recall') light.call = Math.min(1, light.call + .15);
    if (n.kind === 'hold') { n.spot = spot_; hold.set(lane, n); } if (n.part === 'all' && n.kind === 'tap') settle(e.late);
    send(n, INKS[e.grade], free ? spot_ : null, null, now); verdict = n.kind === 'gate' ? { text: '팡', good: true, big: stage.frame.tall ? 1.28 : 1.6, from: now } : { text: e.grade ? (e.late < 0 ? '빨라' : '늦어') : '딱', good: !e.grade, from: now }; verdict.until = Math.max(now + 460, n.kind === 'gate' ? 0 : gloss(e.grade ? (e.late < 0 ? 1 : 2) : 0, now)); whole(n.line);
    if (navigator.vibrate && touch) try { navigator.vibrate(e.grade ? 5 : 8); } catch { /* 떨림이 없는 기기 */ }
  }
  /** 한 덩이로 오던 짝이 갈라진다. 고르지 않은 쪽은 제자리로 당겨지며 스민다. 틀리게 골랐으면 맞는 쪽이 남아 잠깐 더 보인다 */
  function part(n, lane) { if (n.part !== 'choose') return; const other = chart.groups[n.group].notes.map((k) => chart.notes[k]).find((x) => x.lane !== lane), next = chart.notes.find((x) => x.t > n.t && x.lane <= other.lane && other.lane < x.lane + x.span); rests.push({ n: other, dir: Math.sign(other.lane - lane), y: clamp((n.t - t) * speed(), -.5, 1.4), from: performance.now(), stay: other.right ? clamp((next?.t ?? 9e9) - t - .44, .06, .30) : 0 }); }
  const INKS = [1, .8, .55];
  /** 판정 글자가 놓이는 자리: 가운데 x, y, 한 단위의 크기 */
  const centred = () => stage.frame.tall && !wing, verdictAt = () => { const [, y, k] = centred() ? stage.screen(0, -.66) : stage.screen(0, .62), x = centred() ? stage.screen(0, 0)[0] : wing ? W / 2 - wing : stage.screen(-3.15, -.3)[0]; return [x, y, k]; };
  /** 딱, 빨라, 늦어, 꾹의 뜻은 판마다 처음 두 번만 옆에 붙는다. 그다음에는 한국어만 남는다 */
  let meant = [0, 0, 0, 0], meaning = { i: -1, until: 0 };
  /** 떠 있던 판정과 뜻을 거둔다. 노래가 되감기거나 새 판이 서면 지나간 말이다 */
  const unsay = () => { verdict = null; meaning = { i: -1, until: 0 }; delete $('.b-mean').dataset.on; };
  /** 뜻을 판정 곁에 앉힌다. 떠 있는 동안 창의 크기가 바뀌면 다시 앉힌다 */
  const seatMean = () => {
    const el = $('.b-mean'), [x, y, k] = verdictAt(), off = k * (meaning.i % 3 ? .50 : .30), long = centred() ? 0 : el.offsetWidth;
    el.style.transform = centred() ? `translate(${x + off}px,${y}px) translate(0,-50%)` : x - off - long >= 10 ? `translate(${x - off}px,${y}px) translate(-100%,-50%)` /* 길 옆에서는 길 쪽에 붙이면 젤리에 닿는다 */ : `translate(${Math.max(10, x - long / 2)}px,${y - k * .42}px) translate(0,-50%)` /* 왼쪽이 좁은 창에서는 판정 글자 위에 얹는다 */;
  };
  /** 뜻이 보이는 동안에는 판정 글자도 함께 머문다. 같은 판정이 이어지면 뜻은 그대로 있고, 다른 판정이 오면 그 뜻으로 바뀐다 */
  function gloss(i, now) {
    const el = $('.b-mean'); if (!T.mean) return 0; if (meaning.i === i && meaning.until > now) return meaning.until; if (meant[i] >= 2) { meaning.until = 0; delete el.dataset.on; return 0; }
    meant[i] += 1; const mine = meaning = { i, until: now + 1500 }; el.textContent = T.mean[i]; seatMean(); el.dataset.on = ''; later(() => { if (meaning === mine) delete el.dataset.on; }, 1300); return mine.until;
  }
  /** 길게 부르는 글자를 한 번 더 누른다. 아직 날아가는 중이면 앉을 때 눌린다 */
  function seep(n, now) { const i = n.at.at(-1), s = run.sung.get(i), slot = slotOfLine(n.line); if (s?.ink && slot >= 0 && !flies.some((f) => f.i === i && f.line === n.line)) stamps.push({ slot, i, ink: s.ink, from: now, deep: 1 }); }
  /** 긴 음을 누르고 있는 동안 반 박마다 젤리가 뛰고, 빛이 종이로 달리고, 차오르던 글자가 한 번씩 눌린다 */
  function throb(l, n, now, beat) {
    n.bump = throbbed = now; flash[l] = beat ? 1 : .75; plucks.push({ x: laneX(l), deep: .08, from: now, whole: 0 }); shots.push({ lane: l, span: 1, lamps: [Math.min(3, Math.floor((l + .5) / chart.lanes * 4))], strong: beat ? .9 : .6, from: now });
    const i = n.at.at(-1), s = run.sung.get(i), m = song.notes[i][3]; audio.touch('hit', { gain: beat ? .50 : .34, rate: 1, loose: .01 }); if (m) ring(m, beat ? .46 : .30); if (s?.ink) seep(n, now);
  }
  /** 한 줄을 하나도 놓치지 않고 부르면, 그 줄이 통째로 한 번 더 깊이 눌린다 */
  function whole(li) {
    if ((song.lines[li].talk && !song.lines[li].talk.clap) || chart.notes.some((n) => n.line === li && n.right !== false && run.done[n.k]?.type !== 'hit')) return; const last = chart.notes.findLast((n) => n.line === li && n.right !== false), wait = (song.notes[last.at.at(-1)][1] - last.t) * 1000 + 180;
    later(() => { if (gone || state !== 'play' || page !== li) return; const now = performance.now(), slot = slotOfLine(li); for (const i of lineAt[li].ids) { const s = run.sung.get(i); if (s?.ink && !s.wrong) stamps.push({ slot, i, ink: s.ink, from: now, deep: 1 }); } light.swing += 44; light.full = 1; audio.touch('seal', { gain: .85, rate: 1.06, loose: 0 }); }, wait);
  }
  /** 치는 소리. 조약돌이 박을 짚고, 나무 막대가 그 글자가 불리는 음을 한 옥타브 위에서 함께 낸다. 그래서 친 손이 노래의 한 악기로 들린다 */
  const knock = (i, gain = 1) => { const m = song.notes[i]?.[3]; const loud = (sectionOf[page]?.light ?? 0) >= 1; gain *= loud ? 1.34 : 1.12; if (loud) audio.duck(.80, .04); audio.touch('hit', { gain, rate: m ? 2 ** (((((m - 76 + 6) % 12) + 12) % 12 - 6) / 12) : 1, loose: .008 }); if (m) ring(m, .80 * gain); }, ring = (m, gain) => audio.touch('tone', { gain, rate: 2 ** ((m - 64) / 12), loose: 0 });
  /** 그 조에서 m보다 n칸 낮은 음 */
  const under = (m, n) => { let x = m; while (n > 0) { x -= 1; if (song.key.includes(((x % 12) + 12) % 12)) n -= 1; } return x; };
  /** 늘 같은 만큼 늦거나 빠르면 손이 아니라 소리가 늦은 것이다. 치는 동안 조금씩 따라가 맞춘다 */
  function settle(late) { lates.push(late); if (lates.length < 14) return; const s = [...lates].sort((a, b) => a - b), mid = (s[6] + s[7]) / 2; if (Math.abs(mid) > .018 && s[11] - s[2] < .11) { audio.offset = clamp(audio.offset + clamp(mid * .5, -.02, .02), -.1, .4); store.set(`offset.${path()}`, Math.round(audio.offset * 1000) / 1000); lates.length = 0; } else lates.splice(0, 5); }
  /** 틀린 글자를 골랐다: 그 글자가 성기게 찍혀 노랫말이 이상해진다. 목소리는 멀어진다. 떼창에서는 불리지 않은 말이 테두리만 남는다 */
  function spill(n, e, lane) { const now = performance.now(), call = n.part === 'recall'; help(n.line); flash[lane] = .4; if (!call) sings('far'); audio.touch('blop', { gain: .5 }); if (run.best >= 8) audio.lid({ to: 700, seconds: .03, back: .30 }); hits.push({ n, lane, span: 1, from: now, grade: 3, text: e.text }); part(n, lane); if (call) lose(n); else send(n, .38, lane, e.text, now); light.v *= .6; }
  /** 불리지 않은 글자는 속이 빈 테두리로 남는다. 떼창에서는 그 말에 딸린 글자도 함께다 */
  const lose = (n) => { const slot = slotOfLine(n.line); for (const i of [...n.at, ...tail(n)]) hollow(slot, i); if (n.part === 'recall') light.call *= .7; };
  /** 놓치거나 틀린 줄은 감춘 뜻을 바로 보인다 */
  function help(li) { opened.add(li); }
  /** 글자를 종이로 보낸다 */
  function send(n, ink, lane, wrong, now) {
    const [x, y, k] = stage.screen(lane === null ? laneX(n.lane, n.span) : laneX(lane), 0, .25); const list_ = wrong ? [...wrong] : n.at.map((i) => chars[i]) /* 띄어쓰기가 든 말(네 얼굴)도 그 박의 글자만 날아간다 */; list_.forEach((ch, j) => { const i = n.at[j]; if (i === undefined) return; const wait = Math.max(28 + j * 18, wrong ? 0 : (song.notes[i][1] - song.notes[n.at[0]][1]) * 1000 - 40); const late = (song.notes[i][1] + 15 / song.bpm - t) * 1000 - wait; /* 다음 16분 자리에 앉는다. 치는 소리와 앉는 소리가 한 가락이 된다 */ flies.push({ ch, i, line: n.line, ink, thin: n.kind === 'hold' && !wrong && i === n.at.at(-1), wrong: !!wrong, x: x + (j - (list_.length - 1) / 2) * k * .5, y, size: k * .56, from: now + wait, long: still ? 90 : clamp(late, 84, 190), big: n.kind === 'gate' }); if (wait > 60 && n.part !== 'talk') later(() => { if (state === 'play') { knock(i, .55); for (let l = n.lane; l < n.lane + n.span; l += 1) flash[l] = Math.max(flash[l], .55); plucks.push({ x: laneX(n.lane, n.span), deep: .07, from: performance.now(), whole: 0 }); } }, wait); });
  }

  // ── 맞춤: 처음 한 번, 여덟 박을 듣고 친다. 치는 만큼 수가 찍힌다 ──
  /** 소리가 나가는 길. 블루투스 이어폰은 한참 늦으므로 맞춤값을 따로 두고, 처음 보는 길이면 다시 센다 */
  const path = () => (audio.lag > .09 ? 'far' : 'near'), start = (from) => { if (document.hidden) { title(); return; } audio.wake(); audio.offset = options.offset ?? store.get(`offset.${path()}`, 0); if (options.skipCount || store.get(`counted.${path()}`, false)) go(from); else count(); };
  const COUNT = [0, 0, 1, 2, 3, 4, 4, 5, 5, 6, 6, 7, 7];      // 「하나둘셋…여덟」의 글자마다 몇째 박인지
  async function count() {
    state = root.dataset.state = 'count'; tapped = []; const beat = 60 / song.bpm, mine = counting = { start: null, beat, woods: [] }; countSheet();
    const ok = await audio.awake(); if (gone || counting !== mine) return; if (!ok) { title(); return; }      // 멈췄다 깨어나는 소리판은 조금 뒤에야 돈다. 기다리지 않으면 여덟 소리가 모두 버려진다
    const now = audio.ctx.currentTime; mine.start = now + .75; for (let i = 0; i < 8; i += 1) mine.woods.push(audio.touch('wood', { gain: i % 4 ? 1.2 : 1.6, rate: i % 4 ? 1 : 1.335, late: mine.start - now + i * beat, loose: 0 }));
    later(() => { if (counting === mine) finishCount(); }, (8.6 * beat + .75) * 1000);
  }
  /** 세던 박을 거둔다 */
  const uncount = () => { for (const s of counting?.woods ?? []) try { s?.stop(); } catch { /* 이미 났다 */ } counting = null; };
  const countSheet = (quick) => {
    turn({ ...plain('count', '하나둘셋넷다섯여섯일곱여덟', T.tap), rows: stage.frame.tall ? [[0, 1, 2, 3], [4, 5, 6, 7, 8], [9, 10, 11, 12]] : [[0, 1, 2, 3, 4], [5, 6, 7, 8, 9, 10, 11, 12]], words: COUNT }, quick);
    const slot = stage.slotOf('count'); COUNT.forEach((w, i) => (w < tapped.length ? stage.mark(slot, i, 1, 1, .4) : stage.mark(slot, i, 0, 0, 1)));
  };
  function tap(stamp) {
    const n = tapped.length, mine = counting; if (n >= 8 || !mine?.start) return; const heard = audio.ctx.currentTime - (performance.now() - (Math.abs(stamp - performance.now()) > 1000 ? performance.now() : stamp)) / 1000 - audio.lag; if (n && heard - mine.start - tapped[n - 1] < mine.beat * .6) return; /* 두 엄지로 함께 치거나 손이 튄 것은 한 박이다 */ tapped.push(heard - mine.start); lamp[n % 4] = 1; idle.want = 1; idle.glow = 1; later(() => { idle.want = 0; }, 90); audio.touch('hit', { gain: .8 });
    const slot = stage.slotOf('count'), now = performance.now(), [x, y, k] = stage.screen(0, 0, .25); COUNT.forEach((w, i) => { if (w === n) flies.push({ ch: '하나둘셋넷다섯여섯일곱여덟'[i], i, slot, ink: 1, x, y, size: k * .56, from: now, long: 130 }); }); if (n === 7) later(() => { if (counting === mine) finishCount(); }, 420);
  }
  function finishCount() {
    const { beat } = counting; counting = null; const d = tapped.map((x) => { const k = Math.round((x - .05) / beat); return [k, x - k * beat]; }).filter(([k]) => k >= 1 && k <= 8).map((x) => x[1]).sort((a, b) => a - b);
    if (d.length >= 4) { const mid = d[Math.floor(d.length / 2)], spread = d[Math.floor(d.length * .8)] - d[Math.floor(d.length * .2)]; if (spread < .12) { const v = clamp(mid, -.08, .32); audio.offset = Math.round(v * 1000) / 1000; store.set(`offset.${path()}`, audio.offset); } }
    store.set(`counted.${path()}`, true); go(0);
  }

  // ── 판의 흐름 ──
  const unheard = () => { root.dataset.trouble = ''; $('.b-hint').textContent = live.textContent = T.noSound; };
  async function begin() {
    if (state !== 'title' || busy) return; delete root.dataset.trouble; audio.untaste(); state = root.dataset.state = 'wait'; const mine = waiting = {}; idle.want = 1; idle.glow = 1; audio.wake(); audio.once(() => { if (waiting !== mine) return; audio.touch('squish', { gain: .8 }); audio.touch('hit', { gain: 1, rate: .8 }); }); /* 소리 파일이 아직 오는 중이면 오는 대로 난다. 그사이 거둔 누름은 소리 내지 않는다 */ const from = performance.now();
    try { await audio.ready; } catch { if (gone || waiting !== mine) return; state = root.dataset.state = 'title'; idle.want = 0; unheard(); return; }      // 소리가 덜 왔으면 젤리가 눌린 채 기다린다. 끝내 못 받았으면 다시 누를 때 다시 받는다
    if (gone || waiting !== mine) return;      // 기다리는 사이 앱이 멈췄거나 다른 앱으로 갔으면 이미 제목으로 돌아가 있다. 보지 않는 동안 노래가 흘러가지 않게 한다
    later(() => { idle.want = 0; }, Math.max(0, 130 - performance.now() + from)); audio.wake(); $('.b-front').hidden = $('.b-songs').hidden = $('.b-hint').hidden = true; later(() => { if (waiting === mine) start(options.from ?? 0); }, 240);
  }
  function go(from) {
    state = root.dataset.state = 'play'; ended = false; lates.length = 0; meant = [0, 0, 0, 0]; unsay(); alone = false; build(); for (const n of chart.notes) if (n.t < from) { run.done[n.k] = { type: 'gone' }; } audio.keep = set.keep; audio.unfade(); audio.play(Math.max(-.2, from - (from ? 2.2 : 1.1)), .10); t = from - 3; began = performance.now(); playedFrom = from; page = look.line = -1; toLine(lineOf(from ? from - 2.2 : -1)); if (lost || document.hidden) pause();
  }
  /** 앱이나 가려진 화면이 부른다. 제목의 맛보기와 끝의 이어지는 연주는 그 자리에서 그치고, 노래를 기다리거나 여덟 박을 세던 중이면 제목으로 돌아간다 */
  function pause() { if (gone) return; if (state === 'title') audio.untaste(); if (state === 'end') audio.stop(); if (state === 'wait' || state === 'count') { title(); return; } if (state !== 'play') return; drop(); for (const lane of [...run.held.keys()]) run.release(lane, t); hold.clear(); /* 누르던 긴 음은 멈춘 데까지만 불린 것이다 */ state = root.dataset.state = 'pause'; pausedAt = t; restAt = performance.now(); audio.pause(); const b = $('.b-back'); b.hidden = false; b.innerHTML = `<div class="b-menu"><button type="button" class="b-jelly" data-do="resume" data-word="계속">${T.resume}</button><button type="button" data-do="again">${T.again}</button><button type="button" data-do="keep" aria-pressed="${set.keep}">${T.keep}</button><button type="button" data-do="tune">${T.tune}</button><button type="button" data-do="leave">${T.leave}</button></div>`; b.tabIndex = -1; b.focus({ preventScroll: true }); }
  /** 멈춘 데서 두 박쯤 뒤로 가 다시 잇는다. 이미 지난 노트는 그대로 둔다 */
  async function resume() {
    if (gone || state !== 'pause' || lost || waking) return; waking = true; $('.b-back').hidden = true; await audio.resume(); waking = false; if (gone || state !== 'pause') return;
    if (document.hidden) { audio.pause(); $('.b-back').hidden = false; return; }
    state = root.dataset.state = 'play'; began += performance.now() - restAt; alone = false; laid = []; unsay(); const back = Math.max(-.2, pausedAt - 1.7), li = lineOf(back); for (const n of chart.notes) if (n.told !== undefined && n.charge > back && !run.done[n.k]) { meant[3] -= n.told; delete n.told; } /* 되감겨 다시 만날 「꾹」에는 뜻도 다시 붙고, 처음 두 번에서 빠진다. 이미 연 문은 다시 오지 않으니 그대로 센다 */ if (li !== page) { stage.roll.peek = 0; toLine(li, true); } audio.play(back, .06); audio.voice('half');
  }
  function finish() {
    if (ended) return; ended = true; state = root.dataset.state = 'end'; audio.rest(); const seconds = (performance.now() - began) / 1000, r = makeResult(run, song, chart, deck, seconds), s = run.score(), more = refill(best, r.keep); best = r.keep; light.ending = performance.now();
    showEnd(s, more); onEnd(r);
  }
  async function showEnd(s, more) {
    // 하루 공부에 앉은 판(onward)은 다음 공부로 가는 것이 먼저고, 놀러 온 판은 다시 하기가 먼저다
    if (gone) return; const small = (what, word, as = '') => `<button type="button" data-do="${what}"${as && ` aria-label="${as}"`}>${word}</button>`, acts = onward ? `<button type="button" class="b-jelly" data-do="leave" data-word="계속"></button>${small('save', T.save, T.saveAs)}${small('again', T.more)}` : `<button type="button" class="b-jelly" data-do="again" data-word="또">${T.more}</button>${small('save', T.save, T.saveAs)}${small('leave', T.done)}`;
    const box = $('.b-end'); box.hidden = false; box.innerHTML = `<div class="b-sheet"><canvas class="b-poster" width="1080" height="1920" role="img" aria-label="${song.title.ko}"></canvas><div class="b-side"><p class="b-sum">${T.sum(s.letters, s.all)}</p>${more?.now && more.was < s.all ? `<p class="b-sub">${T.refill(more.now, more.was)}</p>` : s.word === null || !run.asked.length ? '' : `<p class="b-sub">${T.knew(run.asked.filter((a) => a.right).length, run.asked.length)}</p>`}<div class="b-acts">${acts}</div></div></div>`;
    if (onward) $('.b-end .b-jelly').textContent = onward;
    await paintPoster($('.b-poster'), { song, sung: run.sung, score: s, grain: new URL('art/grain.webp', HERE), alive: () => !gone && state === 'end' }); if (gone || state !== 'end') return; const left = (still ? 200 : 550) - (performance.now() - light.ending); if (left > 0) await new Promise((done) => later(done, left)); if (gone || state !== 'end') return; turn(BLANK); box.dataset.on = ''; later(() => { box.dataset.ready = ''; }, 600); /* 마지막 글자를 치던 손이 그 자리에 떠오른 단추를 누르지 않게 한다 */ live.textContent = T.sum(s.letters, s.all);   // 마지막 줄의 종이는 넘어가고, 빈 종이 앞으로 포스터가 올라온다
  }
  const titleSheet = (roll = false) => { if (!roll) stage.reset(); const face = plain(titleKey(), song.title.ko, lang === 'ko' ? '' : song.title[lang]); if (stage.frame.tall && songs.length > 1) face.top = stage.above(78); const slot = turn(face, !roll); [...song.title.ko].forEach((_, i) => stage.mark(slot, i, 1, 1, .4)); };
  /** 화면을 돌리거나 그림판을 되찾으면, 보던 종이를 그 자리에 다시 건다. 판의 상태는 바꾸지 않는다 */
  function rehang() {
    rolling = null; stage.reset(); if (state === 'title' || state === 'wait') titleSheet(); else if (state === 'count') countSheet(true); else if (state === 'end') turn(BLANK, true);
    else if (page >= 0) { const li = page, { v } = told; page = -1; toLine(li, true); told.v = v; stage.tell(slotOfLine(li), v); }
  }
  /** 고름 하나의 돌림판. 지금 값, 누르면 올라올 값, 그다음 값 */
  const reel = (k) => { const items = PICKS[k], i = Math.max(0, items.findIndex(([v]) => v === set[k])); return `<span class="b-reel" aria-hidden="true">${[0, 1, 2].map((d) => `<span>${items[(i + d) % items.length][1]}</span>`).join('')}</span>`; }, nameOf = (k) => (PICKS[k].find(([v]) => v === set[k]) ?? PICKS[k][0])[1];
  function spin(b) {
    const k = b.dataset.set, items = PICKS[k]; b.innerHTML = reel(k); delete b.dataset.roll; void b.offsetWidth; set[k] = items[(items.findIndex(([v]) => v === set[k]) + 1) % items.length][0]; store.set(k === 'lanes' ? (touch ? 'lanes.touch' : 'lanes.key') : k, set[k]); b.setAttribute('aria-label', nameOf(k)); b.dataset.roll = '';
    const mine = b.rolled = {}; later(() => { if (b.rolled !== mine) return; b.innerHTML = reel(k); delete b.dataset.roll; if (state === 'title') build(); }, still ? 30 : 240);      // 악보는 다 구른 뒤에 다시 짓는다. 구르는 동안 지으면 멈칫한다
  }
  /** 제목. roll이면 앞 노래의 종이를 밀어 올리며 들어온다 */
  function title(roll = false) {
    uncount(); waiting = null; state = root.dataset.state = 'title'; delete root.dataset.trouble; light.tint = 0; idle.want = 0; titleSheet(roll);
    const f = $('.b-front'), hint = $('.b-hint'); hint.hidden = f.hidden = false; hint.textContent = T.start; f.innerHTML = Object.keys(PICKS).map((k) => `<button type="button" data-set="${k}" aria-label="${nameOf(k)}">${reel(k)}</button>`).join('');
    const names = $('.b-songs'); names.hidden = songs.length < 2; if (!names.firstChild) names.innerHTML = songs.map((x) => `<button type="button" data-song="${x.id}">${x.title.ko}</button>`).join(''); for (const b of names.children) b.setAttribute('aria-pressed', b.dataset.song === song.id);
  }
  /** 고름과 노래 이름을 누르는 소리. 소리 파일이 아직 오는 중이면 오는 대로 나되, 누른 지 반 초가 넘었으면 내지 않는다 */
  const click_ = () => { const mine = audio, at = performance.now(); mine.wake(); mine.once(() => { if (performance.now() - at < 500) mine.touch('key', { gain: 1 }); }); };
  /** 제목에서 다른 노래로 넘긴다 */
  async function change(id) {
    if (state !== 'title' || busy) return; click_(); if (id === song.id) { if (audio.tasting() === null) sample(); else audio.untaste(.08); return; } busy = true;
    try { await take(id); } catch { if (!gone) unheard(); return; } finally { busy = false; } if (gone) return; audio.wake(); stage.wipe(); build(); title(true); sample();
  }
  /** 고른 노래의 후렴이 여섯 마디 흘러나온다. 그동안 종이가 노래에 물들고 무대가 그 박을 탄다 */
  async function sample() {
    const mine = audio, g = chart.notes.find((n) => n.kind === 'gate'), here = () => !gone && audio === mine && state === 'title' && !document.hidden; try { await mine.ready; } catch { return; } if (!g || !here()) return;
    mine.wake(); if (mine.ctx.state !== 'running') await new Promise((done) => later(done, 260)); if (!here() || mine.ctx.state !== 'running') return; const a = Math.min(g.t, dropAt.get(g.k)) - .04; mine.taste(a, a + 60 / song.bpm * 24 + .5);
  }

  // ── 느린 기기 ──
  // 화면이 뜸하게 바뀌면, 한 장을 그리는 데 정말 오래 걸리는지 재 보고 그림의 촘촘함을 한 단 낮춘다. 저전력 모드가 화면을 1초에 서른 번으로 묶은 것은 느린 것이 아니니 그대로 둔다
  const pace = { wait: 600, sum: 0, gaps: [] };
  function keepPace(gap) {
    const least = Math.max(.42, .75 / Math.min(devicePixelRatio || 1, 2.25)); if (stage.quality <= least || document.hidden) return; if (pace.wait > 0) { pace.wait -= gap; return; }
    pace.gaps.push(gap); pace.sum += gap; if (pace.gaps.length < 40 && (pace.sum < 900 || pace.gaps.length < 5)) return; const mid = pace.gaps.sort((a, b) => a - b)[pace.gaps.length >> 1]; pace.gaps = []; pace.sum = 0;
    if (mid < 22) { pace.wait = 6000; return; } const cost = Math.min(stage.cost(), stage.cost(), stage.cost()); if (cost < 13) { pace.wait = 15000; return; }
    stage.quality = Math.max(least, stage.quality * clamp(Math.sqrt(12 / cost), .6, .85)); if (!sizing) stage.resize(W, H); /* 화면을 돌리는 중이면 그쪽이 새 촘촘함으로 맞춘다 */ pace.wait = 250;
  }

  // ── 그림판을 잃었을 때 ──
  // 휴대폰은 다른 앱에 다녀오는 사이 그림판(WebGL)을 거둬 가기도 한다. 판을 멈춰 두었다가, 돌려받으면 무대를 처음부터 다시 지어 그 자리로 돌아온다. 8초가 지나도 돌려주지 않으면 새 그림판을 연다
  let lostTimer = 0;
  const losing = (e) => { e.preventDefault(); if (gone) return; lost = true; root.dataset.lost = ''; if (state === 'play') pause(); clearTimeout(lostTimer); lostTimer = later(() => { const c = canvas.cloneNode(); canvas.replaceWith(c); canvas = c; watch(); revive(); }, 8000); };
  async function revive() {
    clearTimeout(lostTimer); if (gone) return; const { quality } = stage; let next = null, w = 0, h = 0; try { next = await raise(); if (next) { next.quality = quality; while (!gone && (w !== W || h !== H)) { [w, h] = [W, H]; await next.resize(w, h); } } } catch { next = null; /* 그림을 다시 받지 못했다 */ } if (gone) { next?.close(); return; } if (!next) { lostTimer = later(revive, 3000); return; }
    stage = next; letters(); layout(); rehang();
    lost = false; delete root.dataset.lost; Object.assign(pace, { wait: 600, sum: 0, gaps: [] });
  }
  const watch = () => { canvas.addEventListener('webglcontextlost', losing); canvas.addEventListener('webglcontextrestored', revive); };

  // ── 한 장 ──
  function frame(now) {
    if (gone) return; raf = requestAnimationFrame(frame); const gap = now - last, dt = Math.min(.05, Math.max(.001, gap / 1000)); last = now; if (!stage.frame || lost) return; keepPace(gap);
    if (state === 'play') {
      audio.sync(now); t = audio.at(now); { const x = fed(), s = gaps.find((g) => x >= g.from && x < g.to); if (!!s !== alone) { alone = !!s; audio.voice(s ? 'gone' : 'half', s ? s.ramp : null); } }      // 떼창에서는 가수가 물러난다. 맞힌 말만 불린다
      if (charge && t >= charge.n.t) open(charge.n.t); glide(); const was = run.streak; for (const e of run.advance(t)) if (e.type === 'held') { hold.delete(e.lane); if (e.full) { flash[e.lane] = 1; audio.touch('squish', { gain: .3, rate: 1.25 }); audio.touch('seal', { gain: .34, rate: 1.22, loose: .01 }); light.swing += 12; } seep(chart.notes[e.k], now); } else if (e.type === 'miss') { const n = chart.notes[e.k]; help(n.line); if (n.part !== 'recall') sings('far'); lose(n); light.v *= .72; if (was >= 8) audio.lid({ to: 700, seconds: .03, back: .30 }); snap(was); } const end_ = chart.notes.at(-1); if (t > Math.min(song.end ?? song.seconds - .5, Math.max(end_.t, end_.end) + 60 / song.bpm)) finish(); /* 마지막 글자를 부르고 한 박이면 판을 맺는다. 빈 길을 보며 기다리게 하지 않는다 */ }
    if (gone) return; /* 결과를 받은 앱이 그 자리에서 나갔다 */ draw(now, dt); ahead();
  }
  function draw(now, dt) {
    const k = (rate) => 1 - Math.exp(-dt * rate), playing = state === 'play' || state === 'pause', beatLong = 60 / song.bpm, heard = state === 'title' ? audio.tasting() : state === 'end' ? audio.encore(now) : null, party = heard !== null, bye = state === 'end' ? clamp(1 - (now - light.ending) / 320) : 1, call = playing ? run.calling(t) : null, set_of = call && chart.tiles[call.set], tile = set_of && (set_of.after || t >= set_of.from) ? set_of : null /* 지금 손 밑에 놓인 떼창의 말 */;      // party: 제목에서 후렴이 흘러나오거나, 끝에서 밴드가 이어 연주하는 동안. bye: 판이 끝나며 치는 선과 이어친 수가 물러난다
    light.swing += (-light.sway * 980 - light.swing * 12) * Math.min(dt, .02); light.sway = still ? 0 : clamp(light.sway + light.swing * Math.min(dt, .02), -1.3, 1.3); light.push *= Math.exp(-dt * 3.4); light.full *= Math.exp(-dt * 5.5); stage.push = still ? 0 : .022 * light.push;
    if (flood && charge) flood = null; if (flood) { const u = clamp((now - flood.from) / (still ? 1 : flood.long)); stage.dye(slotOfLine(flood.line), u < 1 ? Math.min(.985, lerp(flood.base, flood.to, 1 - (1 - u) ** 2.2)) : flood.to); if (u >= 1) { if (called_.has(flood.line)) Object.assign(fill, { line: flood.line, v: flood.to }); flood = null; } }
    if (playing && page >= 0 && called_.has(page) && !charge && !flood) { fill.line === page || Object.assign(fill, { line: page, v: called(page) }); fill.v += (called(page) - fill.v) * k(11); if (called(page) - fill.v < .004) fill.v = called(page); stage.dye(slotOfLine(page), fill.v); }
    // 줄이 바뀔 때 종이를 넘긴다
    if (playing) { let li = page < 0 ? 0 : page; while (li + 1 < turnAt.length && t >= turnAt[li + 1]) li += 1; if (li !== page) toLine(li); }
    if (rolling) { const u = clamp((now - rolling.from) / (still ? 60 : ROLL * 1000)); stage.roll.up = u < .5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2; if (rolling.met) stage.hint(rolling.b, u < .30 ? 1 : 0); if (u >= 1) { stage.roll.a = rolling.b; stage.roll.b = [0, 1, 2].find((x) => x !== rolling.b); stage.roll.up = stage.roll.peek = 0; rolling = null; } }
    if (playing) peek(now, k);
    if (playing && told.v < 1) { if (t > told.at && !chart.notes.some((n) => n.line === page && n.part === 'choose' && !run.done[n.k]) /* 늦게 치는 손이 아직 답하지 않았으면 기다린다 */) opened.add(page); if (opened.has(page)) { told.v = clamp(told.v + (1 - told.v) * k(14)); if (told.v > .99) told.v = 1; stage.tell(slotOfLine(page), told.v); } }
    // 말로 먼저 들려주는 줄: 말하는 때에 글자가 옅게 배었다가, 젤리가 오기 전에 마른다
    const told_ = playing && !song.lines[page]?.talk?.clap ? song.lines[page]?.talk : null, saying = told_ ? smooth(clamp((t - told_.at + .15) / .25)) * (1 - smooth(clamp((t - told_.end) / .45))) : 0; if (told_ && t < lineAt[page].first - .1) { const slot = slotOfLine(page); lineAt[page].ids.forEach((i, j) => { if (run.sung.has(i)) return; /* 멈췄다가 되감아 들을 때, 이미 친 글자는 그대로 둔다 */ const e = t - told_.heard[j], on = clamp(e / .06) * (1 - smooth(clamp((t - told_.end) / .45))); stage.mark(slot, i, .40 * on, on > 0 ? 1 : 0, 1, 0); }); }
    // 비슷한 글자를 가리는 순간에는 무대가 숨을 죽인다
    let quiet = 0; if (playing) for (let i = run.head; i < chart.notes.length && chart.notes[i].t < t + .85; i += 1) if (chart.notes[i].part === 'choose' && !run.done[i]) quiet = 1; light.hush += (quiet - light.hush) * k(9); const hush = 1 - light.hush;
    // 박
    const clock = playing ? t : now / 1000, bi = playing || party ? beatIndex(playing ? t : heard) : { k: Math.floor(clock / beatLong), f: (clock / beatLong) % 1 }, kick = Math.exp(-bi.f * 5.2) * (((bi.k % 4) + 4) % 4 === 0 ? 1 : .62);
    if (charge && state === 'play' && bi.k !== charge.beat && charge.n.t - t > .10) { charge.beat = bi.k; charge.bump = now; const left = Math.max(1, Math.round((charge.n.t - t) / beatLong)); ring(under(song.notes[charge.n.at[0]][3] ?? 65, left), 1); audio.touch('hit', { gain: 1, rate: .62 }); audio.touch('seal', { gain: .42, rate: 1.3, loose: .01 }); light.swing += 10; }
    if (charge) { const p = clamp((t - charge.n.charge) / (charge.n.t - charge.n.charge)); charge.fill += (.07 + .55 * p ** 1.15 + (still ? 0 : .05 * Math.exp(-(now - charge.bump) / 120)) - charge.fill) * k(24); stage.dye(slotOfLine(charge.n.line), swell()); }
    // 조명
    const last_ = chart?.notes.at(-1), blaze = playing && !!last_?.finale && run.done[last_.k]?.type === 'hit' /* 마지막 한 방에 무대가 통째로 켜진 채 끝난다 */, sec = playing ? sectionOf[page] : null, chorus = sec && ((sec.light ?? 0) >= 1 || blaze), recall = playing && (alone || !!tile || (chart.notes[run.head]?.part === 'recall' && chart.notes[run.head].t - t < 2));
    // 후렴의 첫 글자를 치기 전에는 불을 끈다. 치는 순간 종이와 빛기둥이 한꺼번에 켜진다
    const gate = chorus ? chart.notes[gateAt.get(page)] : null, armed = !!gate && !run.done[gate.k] && t > (gate.arm ?? -99), burst = light.gate && now - light.gate < 700;
    { const bar = playing && snug && !armed ? 'ink' : 'light'; if (root.dataset.bar !== bar) root.dataset.bar = bar; }      // 휴대폰에서는 멈춤 단추가 종이 위에 놓인다. 종이가 어두운 동안만 희다
    const inSong = playing && t > lineAt[0].from - .3, S = armed ? .02 : blaze ? 1 : playing ? (sec?.light ?? .3) : state === 'end' || party ? 1 : .32; light.s += (S - light.s) * k(burst ? 18 : armed ? 5 : 2.2); light.arm += ((armed ? 1 : 0) - light.arm) * k(5);
    light.v += ((state === 'end' || party ? 1 : inSong ? light.v : .55) - light.v) * k(party ? 8 : 2); light.box += (((chorus && !armed) || state === 'end' || party ? .35 + .65 * light.v : 0) - light.box) * k(burst || party ? 24 : chorus && !armed ? 2.6 : 5); if (state === 'title') { light.tint += ((party ? 1 : 0) - light.tint) * k(party ? 9 : 4); if (light.tint < .004) light.tint = 0; stage.dye(stage.slotOf(titleKey()), light.tint > .985 ? 1 : light.tint); if (party !== ('party' in root.dataset)) { if (party) root.dataset.party = ''; else delete root.dataset.party; } } light.dim += ((state === 'end' && now - light.ending > (still ? 0 : 700) ? .10 : 1) - light.dim) * k(2.2); const calls = recall ? .42 + .58 * light.call : 1;
    // 따라가는 조명: 1절과 다리에서는 둥근 빛 하나가 지금 부를 낱말을 비춘다. 후렴에서는 무대가 통째로 켜지니 물러난다
    { const slot = playing && page >= 0 ? slotOfLine(page) : stage.slotOf(state === 'count' ? 'count' : titleKey()), wideP = stage.frame.c.paper[0]; let goal = null;
      if (playing && slot >= 0) { const ids = lineAt[page].ids, q = told_ && t < told_.end ? told_.heard.findIndex((x) => x > t - .04) : ids.findIndex((i) => song.notes[i][1] > t - .03), i = ids[q < 0 ? ids.length - 1 : q], w = wordsOf[page].find((x) => x.includes(i)), a = stage.seat(slot, w[0]), b = stage.seat(slot, w.at(-1)), low = q < 0 && look.line === page + 1 && !rolling ? stage.footing(slotOfLine(look.line))?.seat : null; if (low) goal = [low.u, low.v, Math.max(1.3, low.half) + .45]; /* 이 줄을 다 불렀으면 빛이 다음 문장으로 내려간다 */ else if (a && b) goal = [(a.u + b.u) / 2, (a.v + b.v) / 2, Math.max(1.05, (b.u - a.u) / 2 * wideP + a.half) + .55]; }
      else if (slot >= 0) { const a = stage.seat(slot, 0), b = stage.seat(slot, state === 'count' ? 7 : [...song.title.ko].length - 1); if (a && b) goal = state === 'count' ? [.5, .56, 2.5] : stage.frame.tall ? [(a.u + b.u) / 2, a.v, Math.max(1.4, (b.u - a.u) / 2 * wideP + a.half) + .62] : [.5, a.v, 5.1]; }
      if (goal) { const f = spot.on < .02 ? 1 : k(playing ? 8.5 : 6); spot.u += (goal[0] - spot.u) * f; spot.v += (goal[1] - spot.v) * f; spot.r += (goal[2] - spot.r) * f; }
      const want = state === 'end' || chorus || party ? 0 : 1; spot.on += (want - spot.on) * k(burst ? 22 : 5); }
    for (let i = 0; i < 7; i += 1) flash[i] *= Math.exp(-dt * (still ? 5 : 8.5)); for (let i = 0; i < 4; i += 1) lamp[i] *= Math.exp(-dt * (still ? 3 : 4.6));
    const titleBeat = state === 'title' || state === 'wait' || state === 'load' ? [0, 1, 2, 3].map((i) => (((bi.k % 4) + 4) % 4 === i ? Math.exp(-bi.f * 2.4) * (party ? .85 : .42) : 0)) : [0, 0, 0, 0], base = light.s * light.v * .16, sky = party || (chorus && !armed && !recall && !(gate && t < dropAt.get(gate.k))) ? 1.5 * light.box : 0; light.sky += (sky * hush - light.sky) * k(sky > light.sky && gate ? 40 : 4 + 8 * light.hush);
    // 빛기둥 두 벌이 박마다 자리를 바꾸며 쿵 짝 쿵 짝 선다
    const side = ((bi.k % 2) + 2) % 2, beam = (s_) => (still ? .5 : s_ === side ? smooth(clamp(bi.f / .07)) * (1.12 - .62 * bi.f) : .50 * (1 - smooth(clamp(bi.f / .30))) + .10) * light.sky;
    const L = [(.32 + .12 * light.s) * (armed ? .55 : 1), (.10 + .56 * light.s - .10 * light.box) * (.42 + .58 * light.v) * calls * (1 - .30 * spot.on) * (1 + .30 * light.full), .62 + .55 * kick * (.3 + .7 * hush), ...lamp.map((v, i) => v * (1.05 - .35 * light.box) * (.55 + .45 * hush) + base + titleBeat[i]), light.box * (.70 + .12 * kick) * calls + .10 * saying, beam(0), beam(1), 0, 0]; const flow = still ? .5 : (now / 26000) % 1, part = 1 - Math.abs(1 - 2 * flow), mist = (.20 + .16 * light.s + .16 * light.box) * (armed ? .5 : 1) * (.55 + .45 * light.v); L[10] = mist * part; L[11] = mist * (1 - part); if (charge) { const p = clamp((t - charge.n.charge) / (charge.n.t - charge.n.charge)); for (let i = 0; i < 12; i += 1) L[i] *= 1 - .62 * p; }
    // 친 빛이 젖은 바닥을 타고 종이까지 달려가 그 줄을 켠다
    const run_ = Array.from({ length: 7 }, () => [0, 0]); for (let i = shots.length - 1; i >= 0; i -= 1) { const s_ = shots[i], u = (now - s_.from) / 1000; if (!s_.there && u > (still ? 0 : .075)) { s_.there = true; for (const l of s_.lamps) lamp[l] = Math.max(lamp[l], s_.strong); } if (u > .42) { shots.splice(i, 1); continue; } if (still) continue; for (let l = s_.lane; l < s_.lane + s_.span; l += 1) if (!run_[l][1]) run_[l] = [u / .10 * stage.far, s_.strong * .9 * Math.min(1, Math.exp(-(u - .10) * 9))]; }
    for (const [key, n] of hold) { const l = n.spot, i = Math.min(3, Math.floor((l + .5) / chart.lanes * 4)); lamp[i] = Math.max(lamp[i], .50); flash[l] = Math.max(flash[l], .42); const half = Math.floor((bi.k + bi.f) * 2); if (state === 'play' && n.tick !== undefined && half !== n.tick && t - n.t > .16 && n.end - t > .07) throb(l, n, now, half % 2 === 0); n.tick = half; { const i_ = n.at.at(-1), s = run.sung.get(i_), slot = slotOfLine(n.line); if (s?.ink && state === 'play') { s.held = Math.min(.995, poured(n, t)); if (slot >= 0 && !flies.some((f) => f.i === i_) && !stamps.some((x) => x.i === i_ && x.slot === slot)) set_(slot, i_, s, .4); } } if (t > n.end) hold.delete(key); }
    // 젤리
    const pads = [], ribbons = [], veils = [] /* 아직 고르지 않은 짝이 화면에서 차지한 자리: 가운데 x와 y, 반 너비, 반 높이 */, v = speed(), wob = (y) => { if (still || !playing) return [0, 0, 0]; const amp = .30 + .70 * clamp(y / stage.far), big = chorus && !armed ? 1 : .78, f = bi.f, side = ((bi.k % 2) + 2) % 2 ? 1 : -1; return [.20 * amp * big * Math.exp(-f * 5.5) * Math.cos(f * 10.5), .13 * amp * big * side * (1 - 2 * Math.exp(-f * 6.5) * Math.cos(f * 8)), f > .40 ? Math.sin(Math.PI * (f - .40) / .60) * big * clamp(y / stage.far * 1.5) : 0]; } /* 박에 내려앉아 퍼지고, 박과 박 사이에 뜬다. 치는 선 앞에서는 가라앉아 때를 흐리지 않는다 */, lit = (y) => .42 * clamp(1 - Math.abs(y) / 3.4) ** 1.5, top = 1.10 + .30 * light.s + .06 * light.box + .26 * light.arm, back = .62 + .42 * light.v * light.s + .44 * light.box + .46 * light.arm, thin = chart?.lanes === 7 ? .64 : 1, wideOf = (span) => span * ROAD / chart.lanes - .09 * (chart.lanes === 7 ? .7 : 1);
    if (playing || state === 'end') {
      for (const n of chart.notes) {                                                  // 후렴의 문: 온 길을 덮은 긴 젤리
        if (n.charge === undefined || run.done[n.k]) continue; const y0 = (n.charge - t) * v, y1 = (n.t - t) * v - 1.02, on = charge?.n === n, bump = on && !still ? Math.exp(-(now - charge.bump) / 110) : 0; if (y0 > stage.far + 1.1 || y1 < -.9) continue;
        if (n.told === undefined && t > n.charge - .75 && state === 'play') { const until = gloss(3, now); n.told = until ? 1 : 0; if (until) verdict = { text: '꾹', good: true, from: now, until }; }      // 「꾹」이 길게 누르라는 말인지는 처음 만난 사람이 모른다
        const p = clamp((t - n.charge) / (n.t - n.charge)), near = on ? 0 : y0, dead = !on && y0 < -.5 ? .45 : 1, room_ = Math.max(.2, y1 - near), fits = Math.min(1, room_ / 2.9); /* 젤리가 짧아지면 글자는 꼴을 지킨 채 작아지다 스민다. 세로로만 누르면 글자가 찌그러져 보인다 */ pads.push({ x: 0, y: near, to: Math.max(near, Math.min(stage.far + .6, y1)), wide: wideOf(chart.lanes) * (1 + .035 * bump), sx: on ? 1 + .035 * p : 1, thick: on && !still ? 1 + .95 * p * p + .16 * bump + .03 * p * Math.sin(now / 17) : 1, thin, press: on ? Math.min(.94, .5 + (now - charge.from) / 120) - .34 * bump : 0, glow: on ? 2.4 + 1.4 * p : 0, top: on ? top * .34 : top * .92 * dead, back: on ? back * .2 : back * dead, far: on ? [top * .22, back * .3, 2.2 + 1.2 * p] : [top * .5 * dead, back * 1.2 * dead, 0], text: '꾹', face: { at: Math.min(stage.frame.tall ? 1.75 : 1.6, room_ * .54), size: 2.1 * fits * (1 + (on ? .14 * p + .10 * bump : 0)), wide: 1, deep: stage.frame.tall ? 1.25 : 1.35, run: on ? ((t - beatAt(t)) / .36) * 9 : -9 }, lit: on ? 0 : lit(near) * dead, ink: smooth(clamp((room_ - .70) / .70)), show: 1 });
      }
      const oneOf = (body, a, b) => { const x = body / 4 + .02 * thin; /* 반쪽마다 허리 쪽을 .13, 바깥 쪽을 .09 비우고 그 한가운데에 낱말을 앉힌다 */ return { row: [{ x: -x, text: a }, { x, text: b }], neck: [NECK], room: body / 2 - .22 * thin, even: true }; };
      let near_ = 0; for (let i = Math.max(0, run.head - 6); i < chart.notes.length; i += 1) {
        const n = chart.notes[i], y = (n.t - t) * v; if (y > stage.far + 1.1) break; const d = run.done[i], mate = n.part === 'choose' ? chart.notes[chart.groups[n.group].notes.find((x) => x !== i)] : null; if (mate && !n.right) continue;      // 고르는 짝은 맞는 쪽을 그릴 때 한 덩이로 함께 그린다
        if (n.next !== undefined && !run.done[n.next] && (!d || d.type === 'hit')) { const b = chart.notes[n.next], yb = (b.t - t) * v; if (yb > 0) ribbons.push({ x: laneX(n.lane), x1: laneX(b.lane), half: .17 * thin, from: y, to: yb, cut: d ? 0 : -99, white: d ? 0 : 1, burn: d ? .97 : 0 }); }
        if (d && d.type !== 'miss') continue; if (y < -2.6) continue;
        // 떼창에서 이어지는 글자: 말을 고르기 전에는 가운데로 오는 작은 빈 젤리, 고르면 그 자리로 옮겨 오며 글자가 살아난다
        const lead = n.follow === undefined ? null : run.done[n.follow]; if (lead && lead.type !== 'hit') continue; const free = n.follow !== undefined, went = lead ? smooth(clamp((now - (lead.from ?? 0)) / 130)) : 0, x_ = mate ? 0 : free ? lerp(0, laneX(lead ? lead.lane : 0), went) : laneX(n.lane, n.span), span_ = mate ? 2 : free ? 1 : n.span, bare = n.kind === 'call' || (free && !lead), [one, two] = mate && mate.lane < n.lane ? [mate, n] : [n, mate], apart = mate ? laneX(two.lane) - laneX(one.lane) : 0, room_ = mate && chart.lanes > 2 ? .36 : 0 /* 줄이 좁을 때는 짝의 몸을 조금 넓혀 낱말을 키운다 */, spoke = (x) => (x.over ? x.said : x.label ?? x.text);
        const joined = charge?.n === n ? clamp((t - n.charge) / (n.t - n.charge)) + .001 : 0, miss = d?.type === 'miss', far = clamp(y / stage.far), [sq, lean, air_] = wob(y), jig = miss ? 0 : jolt(x_, y, now), low = smooth(clamp(-y / .72)), gulp = n.over ? Math.exp(-(now - n.over) / 75) * Math.cos((now - n.over) / 27) : 0; if (miss) n.lost ??= now; const out = miss ? clamp((now - n.lost) / 120) : 0, at = y < 0 ? -.62 * (1 - Math.exp(y * 1.7)) : y;   // 놓친 젤리는 선 바로 아래에서 멎으며 식는다. 그대로 흘러가면 아래의 이어친 수를 덮는다
        if (out >= 1) continue; if (mate && !miss) { const [X, Y, K] = stage.screen(0, at); veils.push([X, Y - .17 * K, (apart + wideOf(1) + room_) * .5 * K, .36 * K]); } if (n.kind === 'call' && !miss) near_ = Math.max(near_, 1 - Math.abs(y) / 1.1); pads.push({ x: x_, y: at, z: n.kind === 'call' ? at + .42 /* 때를 알리는 빈 젤리는 손 밑의 낱말 뒤로 들어간다. 앞에 그리면 고르는 순간에 낱말이 가린다 */ : charge?.n === n ? -.02 /* 문을 여는 글자는 「꾹」 젤리 위로 올라탄다. 뒤에 두면 치기 직전에 글자가 가린다 */ : undefined, wide: mate ? apart + wideOf(1) + room_ : wideOf(span_), ...(mate ? oneOf(apart + wideOf(1) + room_, spoke(one), spoke(two)) : {}), thin, press: joined ? .5 : 0, glow: joined ? 2.4 + 1.3 * joined : 0, top: top * lerp(1, .62, far) * (1 - .72 * low) * (1 - .8 * out) * (joined ? .34 : 1), back: back * lerp(.95, 1.35, far) * (1 - .80 * low) * (1 - .8 * out) * (joined ? .2 : 1), text: i === firstCall ? '▭' : bare ? '' : spoke(one), show: 1 - smooth(out), lit: miss ? 0 : lit(y) * (1 - low), ink: bare ? .30 : 1, big: n.kind === 'gate' ? 1.08 : n.big ? 1.04 : 1, sx: 1 + sq * .55 + .14 * gulp + jig * .55 - .06 * air_, lift: .15 * air_, lean: span_ > 1 ? lean * .3 : lean, sy: (bare ? .62 : 1) * (1 - sq) * (1 - jig) * (1 + .10 * air_) * (1 - .26 * gulp) * (1 - .42 * low) * (1 - .85 * smooth(out)), ...(n.kind === 'hold' ? { to: Math.min(stage.far + .6, y + (n.end - n.t) * v - .345), far: [top * lerp(1, .62, clamp((y + (n.end - n.t) * v) / stage.far)) * (miss ? .35 : 1), back * 1.2 * (miss ? .3 : 1), 0] } : {}) });
      }
      for (let i = hits.length - 1; i >= 0; i -= 1) {
        // 눌린 몸이 다시 부풀면 글자 없는 노란 덩어리가 남는다. 글자가 빠져나가면 곧바로 옆으로 퍼지며 선으로 스며든다. 넓은 젤리는 덜 퍼진다
        const h = hits[i], u = (now - h.from) / 1000, bad = h.grade === 3, open_ = h.n.kind === 'gate' && !still, wide = wideOf(h.span), slim = Math.min(1, 1.1 / wide), from_ = bad || still ? .07 : .052, long_ = bad || still ? .14 : .105; if (u > from_ + long_ && !open_) { hits.splice(i, 1); continue; }
        const p = u < .030 ? ease(u / .030) : 1, out = clamp((u - from_) / long_), melt = 1 - (1 - out) ** 2.2;
        if (open_ && u > .045) {      // 문은 두 쪽으로 갈라져, 무대 막이 걷히듯 양쪽 끝으로 모였다가 스민다
          const q = clamp((u - .045) / .27), go = 1 - (1 - Math.min(1, q * 1.35)) ** 2.6; if (q >= 1) { hits.splice(i, 1); continue; }
          for (const s of [-1, 1]) { const w = lerp(wide * .5, .72, go); pads.push({ x: s * (wide * .5 - w * .5 + .10 * go), y: 0, wide: w, thin, press: 1 - .7 * go, lean: s * -.22 * Math.sin(Math.PI * Math.min(1, q * 1.2)), glow: 3.6, top: top * .30, back: back * .2, text: '', ink: 0, show: 1 - clamp((q - .84) / .16), sy: (1.18 + .22 * Math.sin(Math.PI * Math.min(1, q * 1.25))) * (1 - .94 * smooth(clamp((q - .34) / .62))) }); } continue;
        }
        pads.push({ x: laneX(h.lane, h.span), y: 0, wide: wide * (1 + .04 * p * slim), thin, press: p, sx: 1 + (bad || still ? 0 : (.13 * p + .20 * melt) * slim), glow: (bad ? 0 : 3.5 - .7 * h.grade) * clamp(.65 + u / .03), top: top * (bad ? .7 * (1 - out) : lerp(.85, .30, clamp(u / .03))), back: back * .2 * (1 - out), text: h.text, ink: bad ? 1 : 1 - clamp((u - .026) / .026), show: bad ? 1 - smooth(out) : 1 - clamp((out - .82) / .18), sy: bad ? 1 - .35 * out : (1 - .10 * p) * (1 - .96 * melt) });
      }
      const pitch = ROAD / chart.lanes, room = pitch * .92 - .28 * thin, bigOf = (x) => (x.length < 2 ? .74 : stack(x).includes('\n') ? .90 : 1); /* 떼창의 낱말 하나에 내어 주는 너비와 크기. 두 층으로 앉은 말은 윗머리가 윤기에 닿지 않게 조금 작다 */
      const held_ = tile ?? (set_of && laid.length && set_of.from - t < .35 ? { ...set_of, text: set_of.text.map((x, i) => (x === laid[i]?.text ? x : '')) } : null);      // 답을 조금 일찍 치면 다음 줄의 말이 뜨기까지 잠깐 빈다. 그동안 남은 말은 그 자리에 그대로 있고, 새 말만 제때 떠오른다
      if (!held_) { for (const c of laid) if (c.text && t - c.at > .05 && !hits.some((h) => h.lane === c.lane && now - h.from < 120)) rests.push({ n: { lane: c.lane, text: stack(c.text) }, big: bigOf(c.text), room, y: 0, from: now, stay: 0, dir: 0 }); laid = []; }      // 떼창의 마지막 말을 고르면 남은 말은 짝에서처럼 가라앉으며 스민다
      for (let i = rests.length - 1; i >= 0; i -= 1) {
        const r = rests[i], u = (now - r.from) / 1000, out = clamp((u - r.stay) / .17), snap_ = still ? 0 : Math.exp(-u / .045) * .20 - .10 * ease(clamp(u / .10)); if (out >= 1) { rests.splice(i, 1); continue; }
        pads.push({ x: laneX(r.n.lane) - r.dir * snap_, y: r.y, z: r.y + .01, wide: wideOf(1), thin, press: 0, glow: 0, top: top * (r.stay ? 1.15 : .80) * (1 - .6 * out), back: back * .5, text: r.n.label ?? r.n.text, big: r.big, room: r.room, ink: 1 - clamp(out * 2.2), show: 1 - smooth(clamp((out - .45) / .55)), lit: r.stay ? .5 * (1 - out) : 0, sx: 1 + (still ? 0 : .10 * Math.exp(-u / .06) + .10 * smooth(out)), sy: 1 - .90 * smooth(out) });
      }
      for (const n of hold.values()) if (n.end > t) pads.push({ x: laneX(n.spot), y: 0, to: Math.max(0, Math.min(stage.far + .6, (n.end - t) * v - .345)), wide: wideOf(1) * 1.03, thin, press: .94 - (still ? 0 : .34) * Math.exp(-(now - (n.bump ?? -9e9)) / 100), glow: 3.2, run: still ? -9 : (now - (n.bump ?? now - 999)) / 1000 * 26, far: [top * .24, back * .3, 2.0], top: top * .30, back: back * .2, text: '', show: 1, ink: 0, sy: 1 });
      // 넘어가는 받침: 누른 젤리에서 떨어져 나온 작은 젤리가 다리를 건너 다음 젤리에 합쳐지고, 그 젤리의 글자가 불리는 소리로 바뀐다
      for (let i = hops.length - 1; i >= 0; i -= 1) { const h = hops[i], u = still ? 1 : (now - h.from) / Math.min(190, (h.b.t - h.a.t) * 640); if (u >= 1 || run.done[h.b.k]) { h.b.over = now; hops.splice(i, 1); continue; } const q = smooth(clamp(u)); pads.push({ x: lerp(laneX(h.a.lane), laneX(h.b.lane), smooth(q)), y: Math.max(.05, (h.b.t - t) * v) * q, z: Math.max(.05, (h.b.t - t) * v) + .02 /* 다음 젤리의 뒤로 들어간다. 앞에 그리면 두 글자가 겹쳐 뭉개진다 */, wide: .54 * thin, thin: .56 * thin, press: 0, glow: 3.2, top: top * .5, back: back * .3, lit: 0, text: h.b.jamo, big: 1.46, show: 1, lift: .55 * Math.sin(Math.PI * q), sy: 1 + .22 * Math.sin(Math.PI * q) }); }
      // 떼창의 젤리: 손 밑의 말들도 짝처럼 허리가 붙은 한 덩이다. 떨어뜨려 두면 둘 다 함께 누르라는 것으로 읽힌다(2026-12-26 처음 보는 눈에게 보이니 그랬다). 답이 나온 칸만 떨어져 나갔다가 새 말로 떠올라 다시 붙고 나머지는 그대로 있다. 고른 말의 남은 글자가 그 자리로 오는 동안에는 비켜섰다가 다시 떠오른다
      if (held_) { const busy = new Set([...hold.values()].map((n) => n.spot)); for (let i = run.head; i < chart.notes.length && chart.notes[i].t < t + AHEAD[set.hand]; i += 1) { const n = chart.notes[i], d = n.follow !== undefined && !run.done[i] ? run.done[n.follow] : null; if (d?.type === 'hit') busy.add(d.lane); } const body = { y: 0, thin, press: 0, glow: 0, top: top * (1.02 + .34 * near_), back: back * .5, lit: .22 + .60 * near_, room, pitch };
        let row = []; const lay = () => { if (!row.length) return; const mid = (row[0].x + row.at(-1).x) / 2; pads.push({ ...body, x: mid, wide: row.at(-1).x - row[0].x + wideOf(1), row: row.map((c) => ({ ...c, x: c.x - mid })), neck: row.slice(1).map((c, i) => { const u = t - Math.max(c.at, row[i].at) - .11; return NECK * (still ? 1 : 1 + 1.1 * Math.exp(-u / .05) * Math.cos(u / .045)); }) /* 막 떠오른 칸은 가는 목으로 닿아 출렁이며 붙는다 */, show: 1, sy: 1.12 }); row = []; };
        held_.text.forEach((x, i) => { const l = held_.lanes[i]; if (laid[i]?.text !== x) laid[i] = { text: x, at: t, lane: l }; if (!x || busy.has(l) || hits.some((h) => h.lane === l && now - h.from < 120)) { laid[i].at = t; lay(); return; } const u = still ? 1 : clamp((t - laid[i].at) / .11), cell = { x: laneX(l), text: stack(x), big: bigOf(x), at: laid[i].at }; if (u >= 1) { row.push(cell); return; } lay(); pads.push({ ...body, x: cell.x, wide: wideOf(1) * lerp(.86, 1, ease(u)), text: cell.text, big: cell.big, show: u, sy: lerp(.55, 1.12, ease(u)) }); }); lay(); }
    }
    // 누르는 젤리는 어디서나 하나다. 제목의 「시작」, 여덟 박의 숫자, 멈춤의 「계속」, 끝의 「또」. 「꾹」은 노래 속에서 길게 누르는 음에만 적는다(시작에도 적었더니 길게 눌러야 하는지 망설였다). 멈춤과 끝에서는 화면 글이 자리를 잡고 그림은 여기서 그린다
    const seat = state === 'pause' ? $('.b-back .b-jelly') : state === 'end' ? $('.b-end[data-on] .b-jelly') : null, idles = state === 'title' || state === 'wait' || state === 'count'; if (!seat) idle.since = 0; else idle.since ||= now + (state === 'end' && !still ? 620 : 40);
    const button = () => ({ x: 0, y: 0, press: clamp(idle.press), glow: 3.6 * smooth(clamp((idle.glow - .34) / .22)) /* 노랑과 흰빛 사이에 머물면 베이지로 흐려지니 스위치처럼 끈다 */, top: lerp(1.75, .8, clamp(idle.press)), back: .95, lit: .42, big: 1.04, show: 1, sy: 1 + Math.min(0, idle.press) * -.4 + (party && !still ? .07 * kick : 0) });
    if (state === 'wait' && idle.want) idle.glow = 1; if (seat || idles) { idle.v += ((idle.want - idle.press) * 620 - idle.v * 30) * dt; idle.press = clamp(idle.press + idle.v * dt, -.12, 1.05); idle.glow *= Math.exp(-dt * 7); } if (idles) pads.push({ ...button(), wide: state === 'count' ? 1.9 : 1.55, text: state === 'count' ? NUMBERS[Math.min(7, tapped.length)] : '시작' });
    light.rest += ((state === 'pause' ? 1 : 0) - light.rest) * k(14); if (light.rest > .01) { for (const p of pads) p.show *= 1 - light.rest; for (let i = ribbons.length - 1; i >= 0; i -= 1) { const r = ribbons[i]; r.half *= 1 - light.rest; r.white *= 1 - light.rest; if (r.half < .02) ribbons.splice(i, 1); /* 다 가늘어진 띠는 실로 남지 않게 뺀다 */ } }
    pads.sort((a, b) => (b.z ?? b.y) - (a.z ?? a.y));
    if (seat) { const r = seat.getBoundingClientRect(), o = canvas.getBoundingClientRect(), k_ = r.width / 1.72, u = clamp((now - idle.since) / 240); if (u > 0) pads.push({ ...button(), at: [r.left - o.left + r.width / 2, r.top - o.top + 4 + .52 * k_, k_], wide: 1.55, text: seat.dataset.word, show: smooth(u), sy: lerp(.7, 1, ease(u)) + Math.min(0, idle.press) * -.4 }); }
    // 날아가는 글자
    const air = []; for (let i = flies.length - 1; i >= 0; i -= 1) {
      const f = flies[i], u = (now - f.from) / f.long; if (u < 0) continue; const slot = f.slot ?? slotOfLine(f.line), goal = slot >= 0 ? stage.spot(slot, f.i) : null; if (u >= 1 || !goal) { flies.splice(i, 1); if (goal) { if (f.wrong) stage.swap(slot, f.i, f.ch); stamps.push({ slot, i: f.i, ink: f.ink, wrong: f.wrong, from: now }); light.swing += (f.big ? 34 : 15) * (.5 + .5 * f.ink); } continue; }
      const e = ease(u) * .92 + u * .08, hop = still ? 0 : Math.sin(Math.PI * u) * u, x = lerp(f.x, goal.x, e), y = lerp(f.y, goal.y, e) - hop * goal.size * .34, lip = stage.screen(0, stage.far, .52)[1], white = 1 - clamp((lip - y) / 24 + .5), s = lerp(f.size, goal.size * 1.02, e) * (1 + .46 * hop), clear = Math.min(1, ...veils.map(([X, Y, w, h]) => clamp(1 + (Math.max(Math.abs(x - X) - w, Math.abs(y - Y) - h) - s * .44) / (s * .26)))) /* 고를 말을 가리면 읽을 수가 없다 */; if (clear <= 0) continue; air.push({ text: f.ch, x, y, size: s, turn: still ? 0 : clamp((goal.x - f.x) / 260, -1, 1) * -.16 * (1 - u) * Math.min(1, u * 5), tint: f.wrong ? [.62, .62, .62, clear] : [1, .826, .165, clear], hollow: f.thin ? smooth(clamp(u * 1.3)) : 0, blur: still ? 0 : Math.sin(Math.PI * Math.min(1, u * 1.1)) * 1.5 * white });
    }
    for (let i = stamps.length - 1; i >= 0; i -= 1) { const s = stamps[i], u = clamp((now - s.from) / (s.deep ? 260 : 150)), hot = (1 - u) ** 2, li = song.notes[s.i]?.[4], own = playing && li !== undefined && s.slot === slotOfLine(li) ? run.sung.get(s.i) : null, dent = .4 + (s.deep ? 3.4 : 2.2) * hot; if (own?.held < 1) set_(s.slot, s.i, own, dent); else stage.mark(s.slot, s.i, lerp(s.ink, 1.3, hot), .78 + .22 * u, dent, s.wrong ? 1 : 0); if (u >= 1) stamps.splice(i, 1); }
    // 판정은 늘 같은 자리에: 이어친 수 바로 위
    if (verdict && playing) { const u = (now - verdict.from) / 460, seen = clamp((verdict.until - now) / 190); if (seen > 0) { const [x, y, kk] = verdictAt(), pop = 1 + .34 * Math.exp(-u * 16); air.push({ flat: true, text: verdict.text, x, y: y - kk * .37 * ((verdict.big ?? 1) - 1) * .5 /* 큰 글자는 위로 자란다. 아래로 자라면 이어친 수를 덮는다 */, size: kk * (verdict.good ? .37 : .31) * (verdict.big ?? 1) * pop, tint: verdict.good ? [1, 1, 1, seen] : [.72, .72, .72, seen] }); } }
    // 현: 누른 자리가 꺾였다가, 놓으면 떨며 제자리로 돌아온다
    const strings = []; for (let i = plucks.length - 1; i >= 0; i -= 1) { const p = plucks[i], u = (now - p.from) / 1000, held = .05; if (u > .62) { plucks.splice(i, 1); continue; } if (!still) strings.push([p.x, p.deep * (u < held ? ease(u / held) : Math.exp(-(u - held) / (p.whole ? .17 : .11))), u < held ? -1 : u - held, p.whole]); } strings.length = Math.min(strings.length, 3); if (charge) strings.unshift([0, .10 + .22 * clamp((t - charge.n.charge) / (charge.n.t - charge.n.charge)) + .012 * Math.sin(now / 21), -1, 1]); for (const n of hold.values()) if (n.end > t && strings.length < 4) strings.push([laneX(n.spot), .10 + .008 * Math.sin(now / 19), -1, 0]);
    const bars = playing ? barsNear(t).map((b) => (b - t) * v) : [], streak = run?.streak ?? 0, pop = Math.max(0, 1 - (now - Math.max(hits.at(-1)?.from ?? 0, throbbed)) / 170) ** 2, fell = broke && streak < 2 ? clamp((now - broke.from) / 300) : 1, sizeOf = (n) => .66 + .34 * smooth(clamp((n - 2) / 24)) + .18 * clamp((n - 60) / 140);
    stage.paint({ t: clock % 100, light: L, lanes: chart?.lanes ?? 4, flash: [...flash], line: playing ? 1 - light.rest : state === 'end' ? bye : .55, strings, combo: (playing || (state === 'end' && bye > 0)) && light.rest < .5 && streak >= 2 ? [String(streak), (.50 + .20 * clamp(streak / 40) + .30 * pop) * bye, pop, sizeOf(streak), 0] : playing && fell < 1 ? [String(broke.n), .62 * (1 - fell) ** 1.3, 0, sizeOf(broke.n) * (1 + (still ? 0 : .30 * fell)), still ? 0 : 1.25 * fell * fell] : ['', 0, 0, 1, 0], bars, wing, dim: light.dim * (1 - .76 * light.rest), under: playing && !stage.frame.tall ? -1.6 : -.42, sway: light.sway, pads, flies: air, ribbons, shots: run_, spot: [spot.u, spot.v, spot.r, 1.25 * spot.on * (.45 + .55 * light.v) * (1 + .30 * light.full)], drift: [(flow - .5) * .12, ((flow + .5) % 1 - .5) * .12] });
    $('.b-run').style.transform = `scaleX(${playing ? clamp(t / (song.end ?? song.seconds)) : 0})`;
  }
  const beatIndex = (x) => { const b = song.beats; let lo = 0, hi = b.length - 1; if (x <= b[0]) { const d = b[1] - b[0], q = (x - b[0]) / d; return { k: Math.floor(q) - song.lead, f: q - Math.floor(q) }; } while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m] <= x) lo = m; else hi = m; } return { k: lo - song.lead, f: clamp((x - b[lo]) / (b[lo + 1] - b[lo] || .5)) }; };
  const beatAt = (x) => { const q = beatIndex(x); return song.beats[clamp(q.k + song.lead, 0, song.beats.length - 1)]; };
  const barsNear = (x) => { const out = [], b = song.beats; for (let i = song.lead; i < b.length; i += 4) if (b[i] > x - .1 && b[i] < x + AHEAD[set.hand] + .2) out.push(b[i]); return out; };

  // ── 손 ──
  function layout() { if (!stage.frame || !chart) return; const [, y] = stage.screen(0, -1.0); root.style.setProperty('--under', `${y}px`); root.style.setProperty('--hint', `${stage.screen(0, -.60)[1]}px`); root.style.setProperty('--near', Math.max(1, stage.frame.s) /* 판정의 뜻은 큰 창에서 판정 글자와 함께 자란다 */); const f = stage.foot(); for (const k in f) root.style.setProperty(`--foot-${k}`, `${f[k]}px`); snug = stage.frame.tall && W / 2 + (f.right - W / 2) / .9 > W - 30; root.dataset.snug = snug; const edge = stage.screen(ROAD / 2, 0)[0], spare = W - edge; wing = stage.frame.tall && !touch && spare > 150 * Math.max(1, stage.frame.s) /* 가장 긴 뜻 「Удаан дараарай」가 길에 닿지 않는 폭 */ ? edge + spare / 2 - W / 2 : 0;
    [...$('.b-keys').children].forEach((b, i) => { const [x, y, k] = stage.screen(laneX(i), -.92), [x0, y0] = stage.screen(laneX(i), 0), size = Math.max(12, k * .15), low = centred() ? H - size : y /* 옆이 좁아 판정과 이어친 수가 길 아래에 서는 창에서는, 글쇠 글자가 그 밑 가장자리로 내려간다 */; b.style.transform = `translate(${x0 + (x - x0) * (low - y0) / (y - y0)}px,${low}px) translate(-50%,-50%)`; b.style.fontSize = `${size}px`; }); if (meaning.i >= 0) seatMean(); }
  const laneOf = (x) => { const [l] = stage.screen(-ROAD / 2, 0), [r] = stage.screen(ROAD / 2, 0), p = (x - l) / (r - l); return p < -.12 || p > 1.12 ? -1 : clamp(Math.floor(p * chart.lanes), 0, chart.lanes - 1); };
  const down = (e) => { const on = e.target.closest('button'); if (on?.classList.contains('b-jelly')) { idle.want = 1; idle.glow = 1; if (state === 'end') { audio.wake(); audio.touch('squish', { gain: .8 }); audio.touch('hit', { gain: 1, rate: .8 }); } } if (on) return; e.preventDefault(); const b = canvas.getBoundingClientRect(); const met = look.line === page + 1 ? look : told; /* 지금 아래에 보이는 뜻 */ if (state === 'play' && met.v < 1 && e.clientY - b.top < stage.screen(0, stage.far, .52)[1]) { opened.add(met.line); return; } const lane = state === 'title' ? 0 : laneOf(e.clientX - b.left); if (lane < 0) return; const p = { lane, at: lane, since: 0, hit: null }; pointers.set(e.pointerId, p); p.hit = strike(lane, e.timeStamp) ?? null; }, stampOf = (e) => audio.when(Math.abs(e.timeStamp - performance.now()) > 1000 ? performance.now() : e.timeStamp);
  const move = (e) => { const p = pointers.get(e.pointerId); if (!p || state !== 'play') return; const lane = laneOf(e.clientX - canvas.getBoundingClientRect().left); if (lane >= 0 && lane !== p.at) { p.at = lane; p.since = stampOf(e); } };
  const up = (e) => { audio.wake(); if (state === 'pause' || state === 'end') idle.want = 0; const p = pointers.get(e.pointerId); if (!p) return; pointers.delete(e.pointerId); const k = state === 'play' ? chart.notes[p.hit]?.next : undefined; if (k !== undefined && !run.done[k] && p.at === chart.notes[k].lane) { p.lane = p.at; press(p.at, stampOf(e)); } lift(p.lane, e.timeStamp); };
  const key = (e) => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Escape') { if (state === 'play') pause(); else if (state === 'pause') resume(); else if (state === 'title' && !options.alone) leave(); return; } if (state === 'title' && (e.code === 'Enter' || e.code === 'Space')) { if (e.target.closest?.('button')) return; e.preventDefault(); begin(); return; } if (state === 'title' && songs.length > 1 && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { e.preventDefault(); change(songs[(songs.findIndex((x) => x.id === song.id) + (e.code === 'ArrowRight' ? 1 : songs.length - 1)) % songs.length].id); return; } if (!chart || e.target.closest?.('.b-menu,.b-acts')) return; const lane = KEYS[set.lanes].indexOf(e.code); if (lane >= 0) { e.preventDefault(); strike(lane, e.timeStamp); } else if (state === 'count') tap(e.timeStamp); }, keyUp = (e) => { const lane = chart ? KEYS[set.lanes].indexOf(e.code) : -1; if (lane >= 0) lift(lane, e.timeStamp); };
  /** 지난 판의 자취를 모두 치운다 */
  const sweep = () => { verdict = null; flies.length = hits.length = rests.length = stamps.length = shots.length = hops.length = plucks.length = quakes.length = 0; charge = flood = broke = null; hold.clear(); stage.reset(); Object.assign(light, { box: 0, gate: 0, call: 0, sway: 0, swing: 0, push: 0 }); };
  const click = (e) => {
    const b = e.target.closest('button'); if (!b) return; if (b.classList.contains('b-pause')) { pause(); return; } if (b.dataset.song) { change(b.dataset.song); return; }
    if (b.dataset.set) { click_(); spin(b); return; }
    const d = b.dataset.do; if (d === 'resume') resume(); else if (d === 'again') { $('.b-back').hidden = true; $('.b-end').hidden = true; delete $('.b-end').dataset.on; delete $('.b-end').dataset.ready; sweep(); audio.resume(); start(0); } else if (d === 'keep') { audio.keep = set.keep = !set.keep; store.set('keep', set.keep); b.setAttribute('aria-pressed', set.keep); } else if (d === 'tune') { $('.b-back').hidden = true; sweep(); audio.resume(); audio.stop(); count(); } else if (d === 'save') save(); else if (d === 'leave') leave();
  };
  function save() { $('.b-poster').toBlob((blob) => { const f = new File([blob], `${song.title.ko}.png`, { type: 'image/png' }); if (navigator.canShare?.({ files: [f] }) && touch) navigator.share({ files: [f] }).catch(() => {}); else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); } }, 'image/png'); }
  const hide = () => { if (document.hidden) pause(); }, sized = async () => { let { width: w, height: h } = root.getBoundingClientRect(); if (!w && !W) [w, h] = [innerWidth, innerHeight]; /* 앱이 감춘 채 앉히면 창의 크기로 먼저 짓는다 */ if (!w || (Math.abs(w - W) < 1 && Math.abs(h - H) < 1)) return; const was = stage.frame?.tall, mine = sizing = {}; W = w; H = h;
    // 처음 돌리는 쪽의 그림은 이제 받는다. 오래 걸리면 치던 판을 멈춰 두고, 못 받으면 보던 화면을 둔 채 조금씩 늦춰 가며 다시 받는다
    const slow = later(() => { if (state === 'play') pause(); }, 160); for (let rest = 400; ; rest = Math.min(4000, rest * 2)) { try { await stage.resize(W, H); break; } catch (e) { if (was === undefined) throw e; await new Promise((done) => later(done, rest)); if (sizing !== mine) break; } } clearTimeout(slow); if (gone || sizing !== mine) return; sizing = null;
    root.dataset.tall = stage.frame.tall; layout(); const now = [topOf(), stage.meaning()]; if (was === undefined) { hung = now; return; } if (was !== stage.frame.tall || now.some((x, i) => Math.abs(x - hung[i]) > .012)) { hung = now; rehang(); }
    if (!lost) draw(last, 0); /* 크기를 바꾸면 그림판이 지워지는데, 크기가 바뀐 것은 이번 장을 그린 뒤에야 안다. 새 자리에 다 앉힌 다음 그 자리에서 다시 그려야 까만 장이 나가지 않는다 */ };
  const box = new ResizeObserver(sized), ears = [[root, 'pointerdown', down], [root, 'pointermove', move], [root, 'pointerup', up], [root, 'pointercancel', up], [root, 'click', click], [root, 'contextmenu', (e) => e.preventDefault()], [globalThis, 'keydown', key], [globalThis, 'keyup', keyUp], [document, 'visibilitychange', hide]]; for (const [who, type, f] of ears) who.addEventListener(type, f, { passive: false });
  bin.push(() => { box.disconnect(); stage.still(); for (const [who, type, f] of ears) who.removeEventListener(type, f); });      // 손을 댄 채 나갔으면 뒤늦게 떼는 손도 듣지 않는다

  const api = { pause, resume, leave, /** 시험과 로봇이 들여다보는 자리 */ inside: { get chart() { return chart; }, get run() { return run; }, get t() { return t; }, get state() { return state; }, get audio() { return audio; }, get song() { return song; }, get stage() { return stage; }, set, strike, lift, finish, begin, change } };
  await taken; await sized(); if (gone) return api; watch(); box.observe(root); build(); title(); last = performance.now(); raf = requestAnimationFrame(frame);
  // 첫 그림이 다 그려져 화면에 선 뒤에 돌려준다. 앱은 그때 게임을 보인다. 가려진 탭에서는 장이 넘어가지 않으니 오래 기다리지 않는다
  await new Promise((done) => { let shot = 0; const end = () => { clearTimeout(late); cancelAnimationFrame(shot); done(); }, late = setTimeout(end, 700); shot = requestAnimationFrame(() => { shot = requestAnimationFrame(end); }); bin.push(end); }); if (gone) return api; stage.cost(); rise();
  return api;
}
