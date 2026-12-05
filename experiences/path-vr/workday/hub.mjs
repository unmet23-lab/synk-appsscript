/** 일터 고르기 「하루의 줄」. The catalogue (jobs/index.json) decides what is listed and what is open.
 * Every job hangs on the line as a photograph card with its name. Pressing a card picks it: the card
 * straightens and grows once, and the panel below shows that job's day (its scenes hang on a second,
 * thinner line) with one decision button. A job that is still being made can be picked and read, but it
 * has no button to enter. A job without a usable photograph shows a plain panel behind its name.
 * Scene names and minutes are read from that job's own job.json: nothing about a day is written here.
 * The learner's language, picked here, goes on to the job (play.html?lang=…) and stays for this tab only
 * (sessionStorage, the same store the job page keeps its progress in). With a language picked, the page's
 * sentences, the picked job's name and summary, and its scene names (from that job's own pack) get a small grey
 * line in that language under the Korean. */
import { applyPack, createWords, NATIVE_NAMES, PACK_LANGUAGES } from './engine/i18n.mjs';

const $ = (id) => document.getElementById(id);
const list = $('jobs'), status = $('hub-status'), pick = $('pick'), select = $('hub-language');
const make = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PHOTO = /^[a-z0-9-]+\/places\/[a-z0-9-]+\.(?:jpg|webp)$/;
const STORE_KEY = 'synk.path.workday.v2';
const CHOICES = Object.freeze([...PACK_LANGUAGES, 'en']);
const shortName = (job) => String(job.title || job.role || '').replace(/의 하루$/, '');
const days = new Map(), jobPacks = new Map(), uiPacks = new Map(), words = createWords();
let jobs = [], current = '', dayFor = '', failed = false, turn = 0;

/* The page's sentences: each call of M writes out its key and its Korean, so i18n/build.mjs can read them. */
const M = (key, ko, vars = {}) => ({ key, ko, vars });
const HUB_TITLE = M('hub.title', '가기 전에, 일터의 하루를 걸어 봐요');
const LOAD_FAILED = M('hub.loadFailed', '일터 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로 고쳐 주세요.');
// The small flag on a card still being made stays Korean: the card is too narrow for a second line.
const MAKING = '만드는 중';

const readStore = () => { try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || '{}') || {}; } catch { return {}; } };
/** '' is Korean alone, chosen on purpose; null means no language was ever picked in this tab. */
let language = (() => { const saved = readStore()._lang; return saved === '' || CHOICES.includes(saved) ? saved : null; })();

/** Korean, with the chosen language in a small grey line under it. Korean alone without a translation. */
function dual(node, korean, gloss = '', inline = false) {
  const key = JSON.stringify([korean, gloss, inline, words.lang]);
  if (node.dataset.dual === key) return;
  node.dataset.dual = key;
  if (!gloss || gloss === korean) { node.textContent = korean; return; }
  node.replaceChildren(document.createTextNode(korean), Object.assign(make('span', inline ? 'gloss inline' : 'gloss', gloss), { lang: words.lang }));
}
const show = (node, said) => dual(node, words.ko(said.ko, said.vars), words.ui(said.key, said.ko, said.vars));
/** The job page address, carrying the language picked here (lang=ko: Korean alone on purpose). */
const playUrl = (id) => `./play.html?job=${encodeURIComponent(id)}${language === null ? '' : `&lang=${encodeURIComponent(language || 'ko')}`}`;

function card(job, position) {
  const open = job.status === 'open';
  const item = document.createElement('li');
  const box = make('button', `job ${open ? 'open' : 'making'}`); box.type = 'button'; box.dataset.id = job.id; box.setAttribute('aria-pressed', 'false');
  const visual = make('span', 'job-photo');
  if (typeof job.poster === 'string' && PHOTO.test(job.poster) && job.poster.startsWith(`${job.id}/`)) {
    const photo = Object.assign(document.createElement('img'), { src: new URL(`./jobs/${job.poster}`, import.meta.url).href, alt: job.posterAlt || '', decoding: 'async', loading: position < 6 ? 'eager' : 'lazy', width: 1920, height: 1080 });
    photo.addEventListener('error', () => { photo.remove(); box.classList.add('no-photo'); }, { once: true });
    visual.append(photo);
  } else box.classList.add('no-photo');
  if (!open) visual.append(make('span', 'job-flag', MAKING));
  box.append(visual, make('span', 'job-name', shortName(job)));
  box.addEventListener('click', () => choose(job.id, true));
  item.append(box);
  return item;
}

/** The scene table of one open job, read once. A job that cannot be read simply shows no day. */
function jobOf(id) {
  if (!days.has(id)) days.set(id, fetch(new URL(`./jobs/${id}/job.json`, import.meta.url))
    .then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.json(); })
    .catch(() => { days.delete(id); return null; }));
  return days.get(id);
}
/** That job's pack in one learner language (i18n/<id>/<code>.json), read once. Without it the scene names stay Korean. */
function packOf(id, code) {
  const key = `${id}/${code}`;
  if (!jobPacks.has(key)) jobPacks.set(key, fetch(new URL(`./i18n/${id}/${code}.json`, import.meta.url))
    .then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.json(); })
    .catch(() => { jobPacks.delete(key); return null; }));
  return jobPacks.get(key);
}
/** The scenes of one open job, and their names in the language picked now (checked against the Korean, as on the job page). */
async function dayOf(id, code) {
  const job = await jobOf(id);
  const scenes = (Array.isArray(job?.scenes) ? job.scenes : []).map((scene) => ({ title: String(scene?.title || ''), minutes: Number(scene?.minutes) || 0 })).filter((scene) => scene.title);
  const pack = scenes.length && PACK_LANGUAGES.includes(code) ? await packOf(id, code) : null;
  return { id, scenes, gloss: pack ? applyPack(structuredClone(job), pack).gloss : new Map() };
}

function showDay({ id = '', scenes = [], gloss = new Map() } = {}) {
  const day = $('pick-day'), line = $('pick-scenes');
  dayFor = id;
  day.hidden = !scenes.length;
  if (!scenes.length) { line.replaceChildren(); return; }
  show($('pick-day-title'), M('hub.day', '오늘 줄에 걸릴 장면 {count}개', { count: scenes.length }));
  line.style.setProperty('--n', String(scenes.length));
  line.replaceChildren(...scenes.map((scene, index) => {
    const tag = document.createElement('li'); tag.style.setProperty('--i', String(index + 1));
    if (scene.minutes) tag.append(make('em', '', `${scene.minutes}분`));
    tag.append(make('b', '', scene.title));
    const said = gloss.get(scene.title);
    if (said) tag.append(Object.assign(make('span', 'gloss', said), { lang: words.lang }));
    return tag;
  }));
}

function choose(id, byHand) {
  const job = jobs.find((entry) => entry.id === id); if (!job) return;
  current = id;
  for (const box of list.querySelectorAll('.job')) box.setAttribute('aria-pressed', String(box.dataset.id === id));
  const open = job.status === 'open';
  // The card's words in the chosen language come from the page words (card.<id>.title, card.<id>.summary).
  dual($('pick-title'), job.title, words.ui(`card.${id}.title`, job.title));
  dual($('pick-summary'), job.summary || '', job.summary ? words.ui(`card.${id}.summary`, job.summary) : '');
  const go = $('pick-go'); go.hidden = !open; $('pick-making').hidden = open; $('pick-note').hidden = !open;
  if (open) { go.href = playUrl(id); $('pick-go-minutes').textContent = job.minutes ? `${job.minutes}분쯤` : ''; } else go.removeAttribute('href');
  pick.hidden = false;
  // Another job empties the day at once; the same job keeps its day until the names in a new language arrive.
  if (dayFor !== id || !open) showDay();
  const code = words.lang;
  if (open) dayOf(id, code).then((day) => { if (current === id && words.lang === code) showDay(day); });
  if (byHand) try { history.replaceState(null, '', `#${id}`); } catch { /* the choice still shows */ }
}

/** The page words of one language (i18n/ui/<lang>.json), fetched once. English has hints in the jobs, not page words. */
async function wordsOf(code) {
  if (!PACK_LANGUAGES.includes(code)) return {};
  if (!uiPacks.has(code)) uiPacks.set(code, fetch(new URL(`./i18n/ui/${code}.json`, import.meta.url), { cache: 'no-store' }).then((response) => (response.ok ? response.json() : null)).catch(() => null));
  const ui = await uiPacks.get(code);
  if (!ui) uiPacks.delete(code);
  return { lang: code, ui, gloss: new Map() };
}
/** Only the latest choice writes the page words: a language picked earlier that arrives late is dropped. */
async function useWords(code) {
  const mine = ++turn, next = await wordsOf(code);
  if (mine !== turn) return false;
  words.set(next);
  return true;
}
function applyWords() {
  // data-ui: an element holding only words. Its Korean is read once, as the page was written.
  for (const node of document.querySelectorAll('[data-ui]')) {
    if (node.dataset.ko === undefined) node.dataset.ko = node.textContent.trim();
    dual(node, node.dataset.ko, words.ui(node.dataset.ui, node.dataset.ko), node.hasAttribute('data-ui-inline'));
  }
  const title = $('hub-title-gloss'), said = words.ui(HUB_TITLE.key, HUB_TITLE.ko);
  title.textContent = said; title.hidden = !said; if (said) title.lang = words.lang;
  if (failed) show(status, LOAD_FAILED);
  if (current) choose(current, false);
}
async function pickLanguage(code) {
  language = CHOICES.includes(code) ? code : '';
  try { const store = readStore(); store._lang = language; sessionStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* the choice still holds on this page */ }
  // The way into the job carries the new language at once, before its page words arrive.
  const go = $('pick-go'); if (current && go.hasAttribute('href')) go.href = playUrl(current);
  if (await useWords(language)) applyWords();
}

for (const code of CHOICES) select.append(Object.assign(document.createElement('option'), { value: code, textContent: NATIVE_NAMES[code], lang: code }));
select.value = language || '';
select.addEventListener('change', () => void pickLanguage(select.value));

const wordsReady = useWords(language || '');
try {
  const response = await fetch(new URL('./jobs/index.json', import.meta.url), { cache: 'no-store' });
  if (!response.ok) throw new Error(String(response.status));
  const index = await response.json();
  const listed = (index.jobs || []).filter((job) => ID.test(job.id || '') && typeof job.title === 'string');
  jobs = [...listed.filter((job) => job.status === 'open'), ...listed.filter((job) => job.status !== 'open')];
  if (!jobs.length) throw new Error('empty');
  list.replaceChildren(...jobs.map(card));
  let asked = ''; try { asked = decodeURIComponent(location.hash.slice(1)); } catch { /* a broken hash picks the first job */ }
  choose((jobs.find((job) => job.id === asked) || jobs[0]).id, false);
} catch {
  failed = true;
  status.hidden = false;
}
await wordsReady;
applyWords();
