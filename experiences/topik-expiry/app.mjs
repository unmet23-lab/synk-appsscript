// TOPIK 성적 만료일 확인 화면. 글은 모두 textContent로 넣는다.
// 적은 날짜는 이 파일 밖(주소 · 저장소 · 요청)으로 내보내지 않는다.
import { answer, hasMongolia, inAppWindow, pickLang } from './core.mjs';
import { kstToday, readTopikCalendar, TOPIK_HOME } from './engine.mjs';
import { LANGS, COPY, t, roundName, dayLabel, dateText, dateParts, checkedText } from './i18n.mjs';
import { icsFile } from './ics.mjs';

/** 다음 시험까지 하루 몇 분 공부할지 보는 쪽(experiences/synk-level) */
const levelUrl = lang => `/level/?lang=${lang}`;
const $ = id => document.getElementById(id);
const input = $('date');
const inApp = inAppWindow(navigator.userAgent);
// SYNK 앱들이 함께 쓰는 상자(play-common/me)와는 화면의 말만 주고받는다. 적은 날짜는 넘기지 않는다. 상자를 못 받았으면 기기 언어로 연다.
const me = globalThis.SynkMe?.start('expiry');
let lang = pickLang(location.hash, [me?.lang(), ...(navigator.languages ?? [navigator.language])]);
let site = 'kr';
let calendar;          // undefined = 읽는 중, null = 읽지 못함
let typing = false;    // 적는 중에는 덜 적은 날짜를 나무라지 않는다
let shown = '';

function h(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...kids.filter(kid => kid != null));
  return node;
}
const outLink = (href, text) => h('a', { class: 'out', href, target: '_blank', rel: 'noopener noreferrer' }, text, h('span', { 'aria-hidden': 'true' }, ' ↗'));
const read = () => answer({ value: input.value, partial: input.validity.badInput, today: kstToday(), calendar, site });

// 공개 사본이 이 세 함수의 첫 줄에 방문 셈 한 줄을 넣는다. 날짜는 넘기지 않는다.
function markResult() {
}
function markCalendar() {
}
function markLevel() {
}

function roundView(a) {
  const homeLink = outLink(a.home, t(lang, 'home'));
  if (a.loading) return [h('p', { class: 'say' }, t(lang, 'loading'))];
  if (!a.round) return [h('p', { class: 'say' }, t(lang, a.site === 'mn' && a.notice !== 'calendarMissing' ? `${a.notice}Mn` : a.notice)), h('p', {}, homeLink)];
  const row = (key, day) => h('div', {}, h('dt', {}, t(lang, key)), h('dd', {}, dateText(lang, day)));
  return [
    h('p', { class: 'lab' }, t(lang, 'roundLead')),
    h('h2', { class: 'round' }, roundName(lang, a.round.round)),
    h('dl', { class: 'rows' }, row('registerStart', a.round.registerStart), row('registerEnd', a.round.registerEnd), row('exam', a.round.exam)),
    h('p', { class: 'fine' }, t(lang, a.site === 'mn' ? 'siteMn' : 'siteKr'), a.notice === 'laterUnknown' ? ` ${t(lang, a.site === 'mn' ? 'laterUnknownMn' : 'laterUnknown')}` : null),
    a.site === 'mn' ? h('p', { class: 'fine' }, outLink(a.round.source, t(lang, 'sourceMn')), ` ${checkedText(lang, a.round.checkedAt)}`) : null,
  ];
}

function bigDate(day) {
  return h('p', { class: 'big', 'data-day': '' }, ...dateParts(lang, day).flatMap((part, i) => [i ? ' ' : null, h(part.main ? 'b' : 'span', {}, part.text)]));
}

function showResult(a) {
  markResult();
  const ended = a.kind === 'ended';
  // 권할 회차가 없으면 시험을 정하라거나 준비하라고 하지 않는다. 달력을 읽는 동안에는 이날까지 쓸 수 있다는 말만 한다.
  const phase = a.phase !== 'usual' && !a.round ? 'near' : a.phase;
  $('answer').replaceChildren(
    h('p', { class: 'lab' }, t(lang, ended ? 'ended' : 'ends')),
    bigDate(a.expires),
    h('p', { class: 'say' }, ended ? t(lang, 'endedNote') : a.lastDay ? t(lang, 'lastDay') : a.loading ? t(lang, 'through') : `${t(lang, 'through')} ${t(lang, phase)}`),
    h('div', { class: 'next' }, ...(ended ? [h('p', {}, outLink(a.home, t(lang, 'home')))] : roundView(a)).filter(Boolean)));
  $('sites').hidden = ended || !hasMongolia(calendar);
  const days = a.days;
  $('keep').hidden = !days.length;
  $('save').hidden = inApp;
  $('in-app').hidden = !inApp;
  $('days').replaceChildren(...days.map(x => h('li', {}, h('b', {}, dateText(lang, x.day)), h('span', {}, dayLabel(lang, x)))));
  $('next').hidden = ended;
}

function showIdle() {
  $('answer').replaceChildren(h('p', { class: 'big idle' }, h('span', {}, t(lang, 'idle1')), ' ', h('b', {}, t(lang, 'idle2'))), h('p', { class: 'say' }, t(lang, 'idleNote')));
  for (const id of ['sites', 'keep', 'next']) $(id).hidden = true;
}

function render() {
  const today = kstToday(), a = read();
  const ok = a.kind === 'ok' || a.kind === 'ended';
  input.toggleAttribute('data-empty', a.kind === 'empty');
  const error = a.kind === 'future' ? 'errFuture' : !ok && a.kind !== 'empty' && !typing ? 'errPartial' : null;
  $('error').textContent = error ? t(lang, error) : '';
  input.setAttribute('aria-invalid', error ? 'true' : 'false');
  // 같은 값을 다시 적으면 크롬이 덜 적은 칸을 지운다. 날이 바뀔 때만 적는다.
  if (input.max !== today) input.max = today;
  // 같은 답이면 다시 그리지 않는다(화면 읽기 프로그램이 같은 말을 되풀이하지 않게).
  const key = JSON.stringify([a, lang, hasMongolia(calendar)]);
  if (key === shown) return;
  shown = key;
  $('saved').textContent = '';
  if (ok) showResult(a); else showIdle();
}

function applyLang() {
  document.documentElement.lang = lang;
  document.title = t(lang, 'title');
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = t(lang, node.dataset.t);
  for (const button of $('langs').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  $('langs').setAttribute('aria-label', COPY.language[lang]);
  $('level').setAttribute('href', levelUrl(lang));
  render();
}

// 누른 때의 오늘로 다시 센다(자정을 넘겨 열어 둔 화면). 넣을 날이 없으면 파일을 만들지 않는다.
function saveCalendar() {
  markCalendar();
  render();
  const text = icsFile(read().days ?? [], lang);
  if (!text) return;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const link = h('a', { href: url, download: 'topik.ics' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  $('saved').textContent = t(lang, 'saved');
}

function openLevel() {
  markLevel();
}

async function loadCalendar() {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
  try {
    const res = await fetch('./topik-calendar.json', { cache: 'no-cache', signal: stop.signal });
    calendar = res.ok ? readTopikCalendar(await res.json()) : null;
  } catch { calendar = null; }
  clearTimeout(timer);
  render();
}

input.addEventListener('input', () => { typing = document.activeElement === input; render(); });
input.addEventListener('blur', () => { typing = false; render(); });
for (const button of $('langs').querySelectorAll('button')) {
  button.addEventListener('click', () => {
    lang = LANGS.includes(button.dataset.lang) ? button.dataset.lang : lang;
    history.replaceState(null, '', `#${lang}`);
    me?.pick('lang', lang);
    applyLang();
  });
}
for (const radio of document.querySelectorAll('input[name="site"]')) radio.addEventListener('change', () => { if (radio.checked) { site = radio.value; render(); } });
$('save').addEventListener('click', saveCalendar);
$('level').addEventListener('click', openLevel);
window.addEventListener('hashchange', () => { lang = pickLang(location.hash, [lang]); applyLang(); });
window.addEventListener('pageshow', render);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
$('home').setAttribute('href', TOPIK_HOME);
applyLang();
loadCalendar();
