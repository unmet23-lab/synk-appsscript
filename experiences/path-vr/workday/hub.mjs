/** 일터 고르기: 큰 무대와 고르는 줄(입체 시안, docs/디자인/PATH_일터체험_입체_20261205).
 * The catalogue (jobs/index.json) decides what is listed, what is open and in which order. The stage list
 * (stage/manifest.json, made by stage/build.py from the baked rooms) gives an open job its miniature room: a job that is
 * open and has a room stands in the picker under the big stage, and every other listed job is named in one line under
 * the first screen. Nothing moves when the page opens: the first job's room stands lit, its day lit beside it.
 * Picking a job slides the jelly plate to it and plays its room's clip once (the lights come on, the room does its one
 * job, 몽글 walks the five places); each scene of the day lights up as 몽글 reaches its place (the room's dots), with
 * one small sound per moment, and only after a press. With reduced motion the room and the day show lit at once.
 * The learner's language: picked here or on the play page, kept for this tab (sessionStorage), carried to the play page
 * in its address. The page words come from i18n/ui/<lang>.json, the day's scene and place names from the job's pack;
 * a gloss line appears only under Korean that has a current translation. Buttons and the picker's names stay Korean. */
import { applyPack, createWords, NATIVE_NAMES, PACK_LANGUAGES } from './engine/i18n.mjs';

const $ = (id) => document.getElementById(id);
const make = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STAGE_FILE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:webp|mp4)$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const STORE_KEY = 'synk.path.workday.v2';
const CHOICES = Object.freeze([...PACK_LANGUAGES, 'en']);
const KO_COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const hub = $('hub'), roster = $('jobs'), jelly = roster.querySelector('.hub-jelly'), side = $('pick');
const stageBox = $('hub-stage'), still = $('hub-still'), clip = $('hub-clip'), status = $('hub-status');
const select = $('hub-language'), languageBox = $('hub-language-box'), languageHome = languageBox.parentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)'), stacked = matchMedia('(max-width: 999px)'), barWide = matchMedia('(min-width: 761px)');
const tables = new Map(), jobPacks = new Map(), uiPacks = new Map(), warmed = new Set(), words = createWords();
let jobs = [], soon = [], rooms = {}, stage = null, current = '', failed = false, turn = 0, jellyAt = null;
// The day's rows light one by one while the clip plays; a row drawn after its moment comes in lit.
let lit = new Set(), litAll = false, dayRows = [], lightTimers = [];
const M = (key, ko, vars = {}) => ({ key, ko, vars });
const HUB_TITLE = M('hub.title', '가기 전에, 일터의 하루를 걸어 봐요');
const LOAD_FAILED = M('hub.loadFailed', '일터 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로 고쳐 주세요.');
const readStore = () => { try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || '{}') || {}; } catch { return {}; } };
// null: never picked in this tab (the play page then asks). '': Korean only.
let language = (() => { const saved = readStore()._lang; return saved === '' || CHOICES.includes(saved) ? saved : null; })();

/** Korean, and under it the gloss of the picked language when there is one. Drawn again only when either changes. */
function dual(node, korean, gloss = '', inline = false) {
  const key = JSON.stringify([korean, gloss, inline, words.lang]);
  if (node.dataset.dual === key) return;
  node.dataset.dual = key;
  if (!gloss || gloss === korean) { node.textContent = korean; return; }
  node.replaceChildren(document.createTextNode(korean), Object.assign(make('span', inline ? 'gloss inline' : 'gloss', gloss), { lang: words.lang }));
}
const show = (node, said) => dual(node, words.ko(said.ko, said.vars), words.ui(said.key, said.ko, said.vars));
const playUrl = (id) => `./play.html?job=${encodeURIComponent(id)}${language === null ? '' : `&lang=${encodeURIComponent(language || 'ko')}`}`;
// 「해외영업과 무역」, 「의료 코디네이터」와 「고객상담」: each name stands in corner brackets, since a name may hold 과 itself,
// and the last joint takes 와 or 과 by the final consonant of the name before it.
function joinKo(names) {
  const quoted = names.map((name) => `「${name}」`);
  if (names.length < 2) return quoted.join('');
  const last = names[names.length - 2], code = last.charCodeAt(last.length - 1) - 0xac00;
  const and = code >= 0 && code < 11172 && code % 28 ? '과' : '와';
  return `${quoted.slice(0, -2).map((name) => `${name}, `).join('')}${quoted[quoted.length - 2]}${and} ${quoted[quoted.length - 1]}`;
}
// The picker writes 「생활실 · 햇살방」 as 「생활실 햇살방」: no middle dot in screen words.
const plain = (text) => String(text || '').replace(/\s*·\s*/gu, ' ');

/* ── 무대 ── */
const stageUrl = (name) => (STAGE_FILE.test(name || '') ? `./stage/${name}` : '');
// The 1600 files for a stage drawn wider than about 1250 device pixels (a large or dense screen), else the 1200 ones.
const sized = (set) => { const wide = (stageBox.clientWidth || innerWidth) * (devicePixelRatio || 1) > 1250; return (wide ? set?.['1600'] : set?.['1200']) || set?.['1200'] || set?.['1600'] || ''; };
// Stacked (narrow) pages keep only the band of the picture that holds the rooms: 3% over the room box, 3.5% under it
// for its shadow. The clip moves 2.5% toward the room, so nothing of the room is cut.
function heroView() {
  const rects = Object.values(rooms).map((room) => room.rect).filter((rect) => Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite));
  if (!rects.length) return [0, 1];
  const top = Math.max(0, Math.min(...rects.map((rect) => rect[1])) - 0.03), bottom = Math.min(1, Math.max(...rects.map((rect) => rect[1] + rect[3])) + 0.035);
  return [top, bottom - top];
}
function frameStage() {
  if (!stage) return;
  const w = Number(stage.w) || 1600, h = Number(stage.h) || 1200, [top, span] = stacked.matches ? heroView() : [0, 1];
  stageBox.style.aspectRatio = span < 1 ? `${w}/${+(h * span).toFixed(1)}` : '';
  stageBox.style.setProperty('--hero-k', (w / (h * span)).toFixed(4));
  for (const layer of [still, clip]) { layer.style.top = span < 1 ? `${(-top / span) * 100}%` : ''; layer.style.height = span < 1 ? `${100 / span}%` : ''; }
}

/* ── 소리: 처음 누르기 전에는 만들지도 않는다(입체 시안 README 「소리」) ── */
let audio = null, beatTimers = [];
function context() { if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; } } return audio; }
function envelope(ctx, gain, attack, decay) { const node = ctx.createGain(), t = ctx.currentTime; node.gain.setValueAtTime(0.0001, t); node.gain.exponentialRampToValueAtTime(gain, t + attack); node.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay); node.connect(ctx.destination); return node; }
function noise(ctx, seconds, freq, q, gain, sweepTo) {
  const source = ctx.createBufferSource(), length = Math.ceil(ctx.sampleRate * seconds), buffer = ctx.createBuffer(1, length, ctx.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  source.buffer = buffer; const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = q;
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, ctx.currentTime + seconds);
  source.connect(filter); filter.connect(envelope(ctx, gain, 0.005, seconds)); source.start(); source.stop(ctx.currentTime + seconds + 0.05);
}
function tone(ctx, freq, seconds, gain, type = 'sine', to) {
  const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq;
  if (to) osc.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + seconds);
  osc.connect(envelope(ctx, gain, 0.01, seconds)); osc.start(); osc.stop(ctx.currentTime + seconds + 0.05);
}
// The lights come on (switch, hum); each room adds the sound of its one job (manifest act): the bell, a container set
// down, a page.
const SOUNDS = {
  switch: (ctx) => { tone(ctx, 1400, 0.02, 0.05, 'square'); noise(ctx, 0.03, 2500, 5, 0.04); },
  hum: (ctx) => tone(ctx, 110, 1.2, 0.012, 'sine'),
  bell: (ctx) => { tone(ctx, 2093, 1.1, 0.028); tone(ctx, 3136, 0.6, 0.01); },
  thud: (ctx) => tone(ctx, 140, 0.18, 0.06, 'sine', 70),
  page: (ctx) => noise(ctx, 0.25, 2400, 0.9, 0.03, 4200),
};
const hush = () => { beatTimers.forEach(clearTimeout); beatTimers = []; };
/** Wakes the sound inside the press itself: a phone lets a page start its sound only from a press. */
function primeSound() {
  const ctx = context();
  if (ctx?.state === 'suspended') ctx.resume().catch(() => {});
}
/** The sounds of a room, timed from the moment its clip really starts (from: where the clip stood then), so a slow
 *  clip does not ring its bell before the room is seen. */
function beats(room, from = 0) {
  hush();
  const ctx = audio; if (!ctx) return;
  const act = room.act && SOUNDS[room.act.sound] && Number.isFinite(room.act.t) ? [[room.act.sound, room.act.t]] : [];
  for (const [name, at] of [['switch', 0.15], ['hum', 0.25], ...act]) {
    if (at < from) continue;
    beatTimers.push(setTimeout(() => { try { SOUNDS[name](ctx); } catch { /* a page without sound still works */ } }, (at - from) * 1000));
  }
}

/* ── 다섯 장면의 불 ── */
const light = (at) => { lit.add(at); dayRows[at]?.classList.add('lit'); };
const lightAll = () => { litAll = true; dayRows.forEach((row) => row.classList.add('lit')); };
function resetLights() { lightTimers.forEach(clearTimeout); lightTimers = []; lit = new Set(); litAll = false; dayRows.forEach((row) => row.classList.remove('lit')); }

/** The room of a job on the big stage. Without motion (the first view, reduced motion) it stands lit at once. */
function stageRoom(id, previous, animate) {
  const room = rooms[id], run = (clip._run = (clip._run || 0) + 1), end = stageUrl(sized(room.end));
  still.alt = room.alt || '';
  hush();
  const settle = () => {
    hush();
    still.src = end;
    (still.decode ? still.decode() : Promise.resolve()).catch(() => {}).then(() => { if (clip._run === run) clip.classList.remove('on'); });
    lightAll();
  };
  if (!animate || reduced.matches || !room.clip) { clip.classList.remove('on'); clip.pause?.(); settle(); return; }
  // A room picked while another's clip still runs: when the clip layer lifts, the room before shows lit.
  if (previous) still.src = stageUrl(sized(previous.end));
  let started = false;
  clip.classList.remove('on');
  clip.onplaying = () => {
    if (clip._run !== run) return;
    clip.classList.add('on');
    if (started) return;
    started = true;
    const from = clip.currentTime || 0;
    (Array.isArray(room.dots) ? room.dots : []).forEach((at, index) => { if (Number.isFinite(at)) lightTimers.push(setTimeout(() => { if (clip._run === run) light(index); }, Math.max(0, (at - from) * 1000))); });
    beats(room, from);
  };
  clip.onended = () => { if (clip._run === run) settle(); };
  clip.onerror = () => { if (clip._run === run) settle(); };
  primeSound();
  clip.src = stageUrl(sized(room.clip));
  const going = clip.play();
  if (going?.catch) going.catch(() => { if (clip._run === run) settle(); });
}

/* ── 고르는 줄 ── */
// The jelly plate: within a row the leading edge arrives first and the trailing edge follows, squashing a little; to
// another row it fades where it was and rises softly in the new cell.
function placeJelly(move) {
  const pressed = roster.querySelector('.hub-token[aria-pressed=true]');
  if (!jelly || !pressed || !pressed.offsetWidth) return;
  const to = { x: pressed.offsetLeft, y: pressed.offsetTop, w: pressed.offsetWidth, h: pressed.offsetHeight }, at = jellyAt;
  const place = (box) => `translate(${box.x}px,${box.y}px)`;
  jelly.getAnimations?.().forEach((animation) => animation.cancel());
  if (move && at && !reduced.matches && jelly.animate && (at.x !== to.x || at.y !== to.y)) {
    if (Math.abs(at.y - to.y) < 2) {
      const right = to.x > at.x, mix = (a, b, t) => a + (b - a) * t;
      const left = right ? mix(at.x, to.x, 0.22) : mix(at.x, to.x, 0.78), edge = right ? mix(at.x + at.w, to.x + to.w, 0.78) : mix(at.x + at.w, to.x + to.w, 0.22);
      const squash = to.h * 0.06;
      jelly.animate([
        { transform: place(at), width: `${at.w}px`, height: `${at.h}px` },
        { transform: `translate(${left}px,${to.y + squash}px)`, width: `${edge - left}px`, height: `${to.h - squash * 2}px`, offset: 0.45 },
        { transform: `translate(${to.x}px,${to.y - to.h * 0.02}px)`, width: `${to.w}px`, height: `${to.h * 1.04}px`, offset: 0.78 },
        { transform: place(to), width: `${to.w}px`, height: `${to.h}px` },
      ], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
    } else {
      jelly.animate([
        { transform: place(at), width: `${at.w}px`, height: `${at.h}px`, opacity: 1 },
        { transform: `translate(${at.x + at.w * 0.04}px,${at.y + at.h * 0.04}px)`, width: `${at.w * 0.92}px`, height: `${at.h * 0.92}px`, opacity: 0, offset: 0.3 },
        { transform: `translate(${to.x + to.w * 0.05}px,${to.y + to.h * 0.05}px)`, width: `${to.w * 0.9}px`, height: `${to.h * 0.9}px`, opacity: 0, offset: 0.31 },
        { transform: `translate(${to.x - to.w * 0.01}px,${to.y - to.h * 0.01}px)`, width: `${to.w * 1.02}px`, height: `${to.h * 1.02}px`, opacity: 1, offset: 0.78 },
        { transform: place(to), width: `${to.w}px`, height: `${to.h}px`, opacity: 1 },
      ], { duration: 460, easing: 'cubic-bezier(.3,.7,.25,1)' });
    }
  }
  jelly.style.transform = place(to); jelly.style.width = `${to.w}px`; jelly.style.height = `${to.h}px`;
  jellyAt = to;
}
/** One cell of the picker: the job's own baked object (resting, and lit once picked) over its short name. */
function token(entry) {
  const room = rooms[entry.id], button = make('button', 'hub-token');
  button.type = 'button'; button.dataset.job = entry.id; button.setAttribute('aria-pressed', 'false');
  button.setAttribute('aria-label', `${entry.title}, ${entry.minutes}분`);
  const picture = make('span', 'hub-pic');
  for (const [className, name] of [['idle', room.pick], ['lit', room.lit || room.pick]]) {
    const image = Object.assign(new Image(), { className, alt: '', decoding: 'async', src: stageUrl(name) });
    picture.append(image);
  }
  button.append(picture, make('b', '', entry.name || entry.title));
  button.addEventListener('click', () => choose(entry.id, true));
  for (const intent of ['pointerenter', 'focus', 'touchstart']) button.addEventListener(intent, () => warm(entry.id), { passive: true, once: true });
  return button;
}
/** The pictures, the clip and the day of a job, fetched ahead so a pick answers at once. Not on a data-saving line. */
function warm(id) {
  if (warmed.has(id) || !rooms[id]) return;
  warmed.add(id);
  void tableOf(id);
  if (language && PACK_LANGUAGES.includes(language)) void packOf(id, language);
  const image = new Image(); image.decoding = 'async'; image.src = stageUrl(sized(rooms[id].end));
  if (!navigator.connection?.saveData) fetch(stageUrl(sized(rooms[id].clip)), { priority: 'low' }).catch(() => {});
}

/* ── 고른 일터의 하루 ── */
function tableOf(id) {
  if (!tables.has(id)) tables.set(id, fetch(`./jobs/${encodeURIComponent(id)}/job.json`, { cache: 'no-store' }).then((response) => (response.ok ? response.json() : null)).catch(() => null));
  return tables.get(id);
}
function packOf(id, code) {
  const key = `${id}/${code}`;
  if (!jobPacks.has(key)) jobPacks.set(key, fetch(`./i18n/${encodeURIComponent(id)}/${encodeURIComponent(code)}.json`, { cache: 'no-store' }).then((response) => (response.ok ? response.json() : null)).catch(() => null));
  return jobPacks.get(key);
}
/** The day of a job: its scenes in order with the place each one stands in, and the glosses of their names. */
async function dayOf(id, code) {
  const job = await tableOf(id);
  const scenes = (Array.isArray(job?.scenes) ? job.scenes : []).map((scene) => ({ title: String(scene?.title || ''), place: String(job.places?.[scene?.place]?.name || '') })).filter((scene) => scene.title);
  const pack = scenes.length && PACK_LANGUAGES.includes(code) ? await packOf(id, code) : null;
  return { id, role: String(job?.role || ''), scenes, gloss: pack ? applyPack(structuredClone(job), pack).gloss : new Map() };
}
function showDay(entry, day) {
  if (entry.id !== current || !day.scenes.length) return;
  const count = day.scenes.length;
  show($('pick-day-title'), M('hub.days', '오늘 걸을 {count} 장면', { count: { ko: KO_COUNT[count] || String(count), tr: String(count) } }));
  if (day.role === entry.role) showOccupation(entry, day.gloss.get(day.role) || '');
  const list = $('pick-scenes');
  dayRows = day.scenes.map((scene, at) => {
    const row = make('li'), text = make('span', 't'), name = make('span', 'hub-scene'), place = make('span', 'at');
    dual(name, scene.title, day.gloss.get(scene.title) || '');
    if (scene.place) dual(place, plain(scene.place), plain(day.gloss.get(scene.place)));
    text.append(name, ...(scene.place ? [place] : []));
    row.append(make('span', 'n', String(at + 1)), text);
    if (litAll || lit.has(at)) row.classList.add('lit');
    return row;
  });
  list.replaceChildren(...dayRows);
}
/** The small occupation line over the big name. When it would only say the name again (a job whose name is its
 *  occupation) it is not shown but keeps its lines, with or without the gloss, so the name stands where it stands for
 *  the other jobs. */
function showOccupation(entry, gloss = '') {
  const node = $('pick-occ');
  dual(node, entry.role || '', gloss);
  node.classList.toggle('same', entry.role === (entry.name || entry.title));
}
/** The words of the picked job beside the stage: its occupation, name, summary, the three facts, its day and the start. */
function showPick(entry) {
  const card = (field) => words.ui(`card.${entry.id}.${field}`, entry[field] || '');
  showOccupation(entry);
  dual($('pick-title'), entry.name || entry.title, card(entry.name ? 'name' : 'title'));
  dual($('pick-summary'), entry.summary || '', card('summary'));
  const facts = [
    [M('hub.meet', '만나는 사람'), entry.meet ? { ko: entry.meet, gloss: card('meet') } : null],
    [M('hub.help', '막히면'), M('hub.helpLine', '베트남어, 우즈베크어, 네팔어, 몽골어, 영어 힌트를 볼 수 있어요')],
    [M('hub.after', '끝나면'), M('hub.afterLine', '내 이름과 고른 것이 적힌 기록 한 장을 받아요')],
  ];
  $('pick-spec').replaceChildren(...facts.filter(([, value]) => value).map(([label, value]) => {
    const row = make('div'), term = make('dt'), detail = make('dd');
    show(term, label);
    if (value.key) show(detail, value); else dual(detail, value.ko, value.gloss);
    row.append(term, detail);
    return row;
  }));
  const go = $('pick-go');
  go.textContent = `${entry.title} 시작하기`;
  go.href = playUrl(entry.id);
  show($('pick-time'), M('hub.time', '{minutes}분 걸려요. 장면마다 쉬었다가 이어서 할 수 있어요.', { minutes: entry.minutes }));
  const code = words.lang;
  void dayOf(entry.id, code).then((day) => { if (words.lang === code) showDay(entry, day); });
}
function choose(id, byHand) {
  const entry = jobs.find((job) => job.id === id), room = rooms[id];
  if (!entry || !room || (byHand && id === current)) return;
  const previous = current && rooms[current];
  current = id;
  hub.style.setProperty('--job', COLOR.test(room.color || '') ? room.color : 'var(--ink)');
  for (const button of roster.querySelectorAll('.hub-token')) button.setAttribute('aria-pressed', String(button.dataset.job === id));
  placeJelly(byHand);
  resetLights();
  $('pick-scenes').replaceChildren(); dayRows = [];
  side.hidden = false;
  showPick(entry);
  stageRoom(id, previous, byHand);
  if (byHand) history.replaceState(null, '', `#${id}`);
}

/* ── 모국어 ── */
async function wordsOf(code) {
  if (!PACK_LANGUAGES.includes(code)) return { lang: '', ui: null, gloss: new Map() };
  if (!uiPacks.has(code)) uiPacks.set(code, fetch(`./i18n/ui/${encodeURIComponent(code)}.json`, { cache: 'no-store' }).then((response) => (response.ok ? response.json() : null)).catch(() => null));
  return { lang: code, ui: await uiPacks.get(code), gloss: new Map() };
}
async function useWords(code) {
  const mine = ++turn, next = await wordsOf(code);
  if (mine !== turn) return false;
  words.set(next);
  return true;
}
function applyWords() {
  for (const node of document.querySelectorAll('[data-ui]')) {
    if (!node.dataset.ko) node.dataset.ko = node.textContent.trim();
    dual(node, node.dataset.ko, words.ui(node.dataset.ui, node.dataset.ko), node.hasAttribute('data-ui-inline'));
  }
  const title = $('hub-title-gloss'), gloss = words.ui(HUB_TITLE.key, HUB_TITLE.ko);
  title.textContent = gloss; title.lang = words.lang; title.hidden = !gloss;
  if (failed) { show(status, LOAD_FAILED); status.hidden = false; }
  if (soon.length) show($('hub-soon'), M('hub.soon', '{names}도 곧 열려요.', { names: { ko: joinKo(soon.map((entry) => entry.name || entry.title)), tr: soon.map((entry) => words.ui(`card.${entry.id}.name`, entry.name || '') || entry.name || entry.title).join(', ') } }));
  const entry = jobs.find((job) => job.id === current);
  if (entry) showPick(entry);
}
async function pickLanguage(code) {
  language = CHOICES.includes(code) ? code : '';
  try { sessionStorage.setItem(STORE_KEY, JSON.stringify({ ...readStore(), _lang: language })); } catch { /* the address still carries it */ }
  if (current) $('pick-go').href = playUrl(current);
  if (await useWords(language)) applyWords();
}
// On a wide page the language sits in the top bar, beside the other experiences; on a phone it stays under the title.
function placeLanguage() {
  const bar = document.querySelector('.bar-in'), nav = bar?.querySelector('.bar-nav');
  if (barWide.matches && bar && nav) bar.insertBefore(languageBox, nav); else languageHome.append(languageBox);
}

for (const code of CHOICES) select.append(Object.assign(document.createElement('option'), { value: code, textContent: NATIVE_NAMES[code], lang: code }));
select.value = language || '';
select.addEventListener('change', () => void pickLanguage(select.value));
placeLanguage();
barWide.addEventListener('change', placeLanguage);
const wordsReady = useWords(language || '');

try {
  const [index, stageList] = await Promise.all([
    fetch('./jobs/index.json', { cache: 'no-store' }).then((response) => { if (!response.ok) throw new Error('index'); return response.json(); }),
    fetch('./stage/manifest.json', { cache: 'no-store' }).then((response) => { if (!response.ok) throw new Error('stage'); return response.json(); }),
  ]);
  stage = stageList;
  rooms = Object.fromEntries(Object.entries(stage?.rooms || {}).filter(([id, room]) => ID.test(id) && STAGE_FILE.test(room?.pick || '') && room?.end && room?.clip));
  const listed = (Array.isArray(index?.jobs) ? index.jobs : []).filter((entry) => ID.test(entry?.id || '') && typeof entry.title === 'string' && entry.title);
  jobs = listed.filter((entry) => entry.status === 'open' && rooms[entry.id]);
  soon = listed.filter((entry) => !jobs.includes(entry));
  if (!jobs.length) throw new Error('no open job');
  rooms = Object.fromEntries(jobs.map((entry) => [entry.id, rooms[entry.id]]));
  roster.style.setProperty('--n', String(jobs.length));
  roster.dataset.n = String(jobs.length);
  roster.append(...jobs.map(token));
  frameStage();
  stacked.addEventListener('change', frameStage);
  // The plate follows its cell when the row changes size (fonts arriving, a turned phone, a narrower window).
  if (window.ResizeObserver) new ResizeObserver(() => placeJelly(false)).observe(roster); else addEventListener('resize', () => placeJelly(false));
  let asked = ''; try { asked = decodeURIComponent(location.hash.slice(1)); } catch { /* a broken hash picks the first job */ }
  choose(jobs.some((entry) => entry.id === asked) ? asked : jobs[0].id, false);
  // On a line that is plainly not metered (a fast line that says it is not a phone's data), the other rooms are fetched
  // once the page has settled, so the first pick answers at once. Elsewhere only the room a finger or pointer reaches
  // for is fetched (token(): pointerenter, focus, touchstart), so a phone's data does not pay for rooms never picked.
  const line = navigator.connection;
  if (line && !line.saveData && line.effectiveType === '4g' && line.type !== 'cellular') addEventListener('load', () => setTimeout(() => jobs.forEach((entry) => warm(entry.id)), 1200), { once: true });
} catch {
  failed = true;
  status.hidden = false;
}
await wordsReady;
applyWords();
