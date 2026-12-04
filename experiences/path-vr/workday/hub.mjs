/** 일터 고르기 「하루의 줄」. The catalogue (jobs/index.json) decides what is listed and what is open.
 * Every job hangs on the line as a photograph card with its name. Pressing a card picks it: the card
 * straightens and grows once, and the panel below shows that job's day (its scenes hang on a second,
 * thinner line) with one decision button. A job that is still being made can be picked and read, but it
 * has no button to enter. A job without a usable photograph shows a plain panel behind its name.
 * Scene names and minutes are read from that job's own job.json: nothing about a day is written here.
 * Below the jobs hangs a sample of the sheet the learner gets at the end, drawn by the same code as a real one. */
import { recordCells } from './engine/record-lines.mjs';
import { paperHtml } from './engine/record-paper.mjs';
import { keepOpen } from './engine/keep.mjs';
import { SAMPLE_RECORD } from './sample-record.mjs';

const $ = (id) => document.getElementById(id);
const list = $('jobs'), status = $('hub-status'), pick = $('pick');
const make = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PHOTO = /^[a-z0-9-]+\/places\/[a-z0-9-]+\.(?:jpg|webp)$/;
const shortName = (job) => String(job.title || job.role || '').replace(/의 하루$/, '');
const days = new Map();
let jobs = [], current = '';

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
  if (!open) visual.append(make('span', 'job-flag', '곧 열려요'));
  box.append(visual, make('span', 'job-name', shortName(job)));
  box.addEventListener('click', () => choose(job.id, true));
  item.append(box);
  return item;
}

/** The scenes of one open job, from its own scene table. A job that cannot be read simply shows no day. */
function dayOf(id) {
  if (!days.has(id)) days.set(id, fetch(new URL(`./jobs/${id}/job.json`, import.meta.url))
    .then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.json(); })
    .then((job) => (Array.isArray(job.scenes) ? job.scenes : []).map((scene) => ({ title: String(scene?.title || ''), minutes: Number(scene?.minutes) || 0 })).filter((scene) => scene.title))
    .catch(() => { days.delete(id); return []; }));
  return days.get(id);
}

function showDay(scenes) {
  const day = $('pick-day'), line = $('pick-scenes');
  day.hidden = !scenes.length;
  if (!scenes.length) { line.replaceChildren(); return; }
  $('pick-day-title').textContent = `오늘 줄에 걸릴 장면 ${scenes.length}개`;
  line.style.setProperty('--n', String(scenes.length));
  line.replaceChildren(...scenes.map((scene, index) => {
    const tag = document.createElement('li'); tag.style.setProperty('--i', String(index + 1));
    if (scene.minutes) tag.append(make('em', '', `${scene.minutes}분`));
    tag.append(make('b', '', scene.title));
    return tag;
  }));
}

function showSample() {
  const paper = $('sample-paper'), cells = recordCells(SAMPLE_RECORD);
  paper.innerHTML = paperHtml({ ...cells, sections: cells.sections.slice(0, 3), notice: [], serial: null }, { flag: '견본' });
  // The account sentences show only while records can be kept. Asked when the sample comes near, so a visit that ends at the jobs asks nothing.
  new IntersectionObserver((entries, watcher) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    watcher.disconnect();
    void keepOpen().then((open) => {
      if (!open) return;
      $('sample-lead').textContent = '점수나 등급 없이, 오늘 고른 것과 한국어로 한 일만 적혀요. PDF로 받거나 내 SYNK 계정에 남겨요.';
      $('sample-keep').hidden = false;
    });
  }, { rootMargin: '400px' }).observe(paper);
}

function choose(id, byHand) {
  const job = jobs.find((entry) => entry.id === id); if (!job) return;
  current = id;
  for (const box of list.querySelectorAll('.job')) box.setAttribute('aria-pressed', String(box.dataset.id === id));
  const open = job.status === 'open';
  $('pick-title').textContent = job.title; $('pick-summary').textContent = job.summary || '';
  const go = $('pick-go'); go.hidden = !open; $('pick-making').hidden = open; $('pick-note').hidden = !open;
  if (open) { go.href = `./play.html?job=${encodeURIComponent(id)}`; $('pick-go-minutes').textContent = job.minutes ? `${job.minutes}분쯤` : ''; } else go.removeAttribute('href');
  pick.hidden = false;
  showDay([]);
  if (open) dayOf(id).then((scenes) => { if (current === id) showDay(scenes); });
  if (byHand) try { history.replaceState(null, '', `#${id}`); } catch { /* the choice still shows */ }
}

showSample();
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
  status.hidden = false;
  status.textContent = '일터 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로 고쳐 주세요.';
}
