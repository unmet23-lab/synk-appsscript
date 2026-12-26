// PATH 새 겉(시안 C: 사진 전면과 떠 있는 흰 판)의 틀과 앞 화면. HTML 글만 내는 순수 함수다(창, DOM, 저장소를 쓰지 않는다).
// 공개 보안 정책(style-src 'self')이라 style= 속성을 쓰지 않는다. 진행 막대는 <progress>, 사진 자리 맞춤은 class다.
// 글은 view-text.mjs의 열쇠(V.t)로만 낸다. 깊은 화면은 모듈이 낸 HTML을 판에 그대로 담는다.
import { PHOTOS, scenePhoto, road, stepText, studyToday, levelChoices, startRows, stayToday, jobRows, practiceScenes, newsRows, programRows, programDetail, compareData, levelSay, fitSay, uniPhoto, andWords, docItem, companyName } from './view-data.mjs';
import { matchProgram } from './match.mjs';
import { applyRoundsOf, splitProgramName } from './home-feed.mjs';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 아이콘은 16칸 격자, 선 1.6, 둥근 끝 한 벌(시안 손.mjs).
const PATHS = {
  road: 'M3 13.5V3.2c0-.4.3-.7.7-.7h7.1l-1.6 3 1.6 3H3.7',
  univ: 'M2 6.2 8 3l6 3.2M3.5 7v5.5M6.5 7v5.5M9.5 7v5.5M12.5 7v5.5M2 13.5h12',
  docs: 'M4 1.8h5.2L12.5 5v9.2H4zM9 1.8V5h3.5M6.2 8.2h4M6.2 10.8h4',
  practice: 'M8 2a2.2 2.2 0 0 1 2.2 2.2v3.4a2.2 2.2 0 0 1-4.4 0V4.2A2.2 2.2 0 0 1 8 2zM4 7.4a4 4 0 0 0 8 0M8 11.4v2.6',
  jobs: 'M2.2 5.2h11.6v8.3H2.2zM5.8 5.2V3.4h4.4v1.8M2.2 8.8h11.6',
  news: 'M3 2.5h10v11H3zM5.4 5.4h5.2M5.4 8h5.2M5.4 10.6h3',
  settle: 'M2.5 7.4 8 2.8l5.5 4.6M4 6.4v7.1h8V6.4M6.6 13.5V10h2.8v3.5',
  ask: 'M2.5 3h11v7.6H8.2L5 13.2v-2.6H2.5z',
  search: 'M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM10.4 10.4l3.1 3.1',
  back: 'M10 3 5 8l5 5', fwd: 'M6 3l5 5-5 5', chev: 'M4 6l4 4 4-4',
  cal: 'M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3',
  ext: 'M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v4h-9v-9h4',
  check: 'M3 8.4 6.4 11.6 13 4.6',
  more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
  copy: 'M5.5 5.5h8v8h-8zM10.5 5.5V2.5h-8v8h3',
  plus: 'M8 3v10M3 8h10', undo: 'M5.5 3.5 2.5 6.5l3 3M2.5 6.5h7a4 4 0 0 1 0 8H7',
  compare: 'M2.5 3h4.5v10H2.5zM9 3h4.5v10H9z', pen: 'M10.5 2.8l2.7 2.7L6 12.7H3.3V10z',
  globe: 'M8 2a6 6 0 1 1 0 12A6 6 0 0 1 8 2zM2 8h12M8 2c1.8 2 2.6 4 2.6 6S9.8 12 8 14M8 2C6.2 4 5.4 6 5.4 8S6.2 12 8 14',
  me: 'M8 2.5a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6zM2.8 13.8c.9-2.6 2.9-3.9 5.2-3.9s4.3 1.3 5.2 3.9',
  phone: 'M4.2 2.5h2l1 2.6-1.3 1a7.5 7.5 0 0 0 3.9 3.9l1-1.3 2.6 1v2a1.4 1.4 0 0 1-1.5 1.4A11 11 0 0 1 2.8 4a1.4 1.4 0 0 1 1.4-1.5z',
  close: 'M3.5 3.5l9 9M12.5 3.5l-9 9',
};
export const ico = (name) => `<svg class="i" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${PATHS[name] || ''}"/></svg>`;
const newTab = (V) => `<span class="sr-only"> (${esc(V.t('bar.newTab'))})</span>`;
const extLink = (V, url, label, cls = 'lk') => (url ? `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${ico('ext')}<span>${esc(label)}</span>${newTab(V)}</a>` : '');

/** 넓은 화면 메뉴 일곱. 쪽 이름은 공개 앱의 것 그대로다(딥링크, 시험, 로그인 뒤 돌아오기가 이 이름을 쓴다). */
export const NAV = Object.freeze([['today', 'nav.today', 'road'], ['univ', 'nav.univ', 'univ'], ['path', 'nav.path', 'docs'], ['practice', 'nav.practice', 'practice'], ['arrival', 'nav.arrival', 'settle'], ['explore', 'nav.explore', 'jobs'], ['ask', 'nav.ask', 'ask']]);
/** 깊은 화면이 어느 메뉴 아래에 있는지(설계 4절 쪽 짝). */
export const NAV_OF = Object.freeze({
  onboard: 'today', today: 'today', prepare: 'today', channels: 'today', post: 'today', care: 'today',
  univ: 'univ', univDetail: 'univ', cond: 'univ', univCompare: 'univ',
  path: 'path', translate: 'path', doccheck: 'path', practice: 'practice',
  arrival: 'arrival', settle: 'arrival', explore: 'explore', detail: 'explore', editor: 'explore', ladder: 'explore',
  ask: 'ask', askBrief: 'ask', profile: 'profile', help: 'profile', studyConsent: 'profile',
});

/**
 * 틀(설계 3절 뼈대). sc: { photo, cap: { over, title, thin, sub, go }, segs, strip, pane, dock, wide, label }
 * F: { t, L, lang, page, cur(켤 메뉴, 없으면 쪽의 짝), nav: [[쪽, 열쇠, 그림]], home, signedIn, more, sheet, notices, cmp }
 */
export function frame(sc, F) {
  const { t } = F, cur = F.cur || NAV_OF[F.page] || F.page;
  const navBtn = ([p, key]) => {
    const page = p === 'today' ? F.home : p;
    return `<button type="button" data-action="${p === 'ask' ? 'askOpen' : 'nav'}" data-page="${page}"${cur === p ? ' aria-current="page"' : ''}>${esc(t(key))}</button>`;
  };
  const other = F.lang === 'en' ? 'ko' : 'en';
  const lang = `<button type="button" class="tool lang-btn" data-action="setLang" data-id="${other}" aria-pressed="false" lang="${other}" aria-label="${esc(t('bar.lang'))}, ${other === 'en' ? 'English' : '한국어'}">${ico('globe')}<span class="lbl">${other === 'en' ? 'English' : '한국어'}</span></button>`;
  // 내 정보(백업, 지금 있는 곳, 목표 바꾸기, 지우기)는 손님도 쓰므로 늘 두고, 손님에게는 로그인을 옆에 더 둔다.
  const me = `<button type="button" class="me" data-action="nav" data-page="profile"${cur === 'profile' ? ' aria-current="page"' : ''}>${esc(t('nav.me'))}</button>${F.signedIn ? '' : `<button type="button" class="me in" data-action="accountSignIn">${esc(t('bar.signIn'))}</button>`}`;
  const top = `<header class="top"><button type="button" class="brand" data-action="nav" data-page="${F.home}" aria-label="${esc(t('bar.home'))}"><span class="mark" aria-hidden="true"></span><span class="w" aria-hidden="true">SYNK</span><b aria-hidden="true">PATH</b></button>
<nav class="nav" aria-label="${esc(t('nav.label'))}">${F.nav.map(navBtn).join('')}</nav>
<div class="tools"><button type="button" class="tool find${F.page === 'onboard' ? ' not-first' : ''}" data-action="find" aria-keyshortcuts="Control+K" aria-label="${esc(t('bar.find'))}">${ico('search')}<span class="lbl">${esc(t('bar.find'))}</span><kbd>Ctrl K</kbd></button>${lang}<button type="button" class="tool ask-go" data-action="askOpen" data-page="ask" aria-label="${esc(t('nav.ask'))}">${ico('ask')}</button>${me}</div></header>`;
  const c = sc.cap || {};
  const cap = `<div class="cap" id="cap">${capHtml(c)}</div>`;
  const tabs = [['today', 'nav.today'], ['univ', 'nav.univ'], ['path', 'nav.path'], ['practice', 'nav.practice']].filter(([p]) => F.nav.some(([q]) => q === p));
  const tabbar = `<nav class="tabbar" aria-label="${esc(t('nav.label'))}">${tabs.map(([p, key]) => `<button type="button" data-action="nav" data-page="${p === 'today' ? F.home : p}"${cur === p ? ' aria-current="page"' : ''}><span>${esc(t(key))}</span></button>`).join('')}<button type="button" data-action="more" aria-expanded="${!!F.more}" aria-controls="more-sheet"${['arrival', 'explore', 'ask', 'profile'].includes(cur) ? ' aria-current="page"' : ''}><span>${esc(t('nav.more'))}</span></button></nav>`;
  const dock = sc.dock ? `<div class="dock">${sc.dock}</div>` : '';
  return `<div class="app-shell${F.cmp ? ' cmp' : ''}" data-page="${esc(F.page)}" data-view="${esc(cur)}" data-photo="${esc(sc.photo || '')}"><a class="skip" href="#pane">${esc(t('bar.skip'))}</a>${top}
<main class="view" id="main">${cap}${sc.segs || ''}${sc.strip ? `<div class="strip" id="strip">${sc.strip}</div>` : ''}
<section class="pane${sc.wide ? ' wide' : ''}" aria-label="${esc(sc.label || c.title || '')}"><div class="pane-body" id="pane">${F.notices || ''}${sc.pane}</div>${dock}</section></main>
${tabbar}${F.more ? F.sheet || '' : ''}</div>`;
}
/** 사진 위 글. 앞 화면은 판 제목이 h1이라 여기는 p다(한 화면에 h1 하나). */
export function capHtml(c) {
  if (!c) return '';
  const k = c.over ? `<p class="k">${c.mark ? `<i class="${c.mark}"></i>` : ''}<span>${c.over}</span></p>` : '';
  const title = c.title ? `<p class="cap-t">${esc(c.title)}${c.thin ? `<span class="thin">${esc(c.thin)}</span>` : ''}</p>` : '';
  return `${k}${title}${c.sub ? `<p class="cap-s">${c.sub}</p>` : ''}${c.go || ''}`;
}

// ── 공통 조각 ──
const head = (over, title, thin = '', n = null) => `${over ? `<div class="over">${over}</div>` : ''}<h1 class="title page-title" tabindex="-1">${esc(title)}${n != null ? `<span class="n num">${esc(n)}</span>` : ''}${thin ? `<span class="thin">${esc(thin)}</span>` : ''}</h1>`;
export const countBlock = (n, unit, what, sub = '', cls = '') => `<div class="count${cls ? ` ${cls}` : ''}"><p class="cn"><span class="n num">${esc(n)}${unit ? `<em>${esc(unit)}</em>` : ''}</span><b class="what">${esc(what)}</b></p>${sub ? `<p class="cs">${esc(sub)}</p>` : ''}</div>`;
const secH = (h, small = '', id = '') => `<div class="sec-h"><h2${id ? ` id="${id}"` : ''}>${esc(h)}</h2>${small ? `<small>${small}</small>` : ''}</div>`;
/** 걸음과 묶음의 띠. 진행은 <progress>로 그린다(글로 넣는 스타일 없음). */
const chapters = (list, label) => `<div class="chap" role="group" aria-label="${esc(label)}">${list.map((s, i) => `<button type="button" class="stop ${s.state || ''}" data-action="${s.action}" data-id="${esc(s.id ?? i)}"${s.page ? ` data-page="${s.page}"` : ''} aria-pressed="${/\bpeek\b/.test(s.state || '')}"${/\bnow\b/.test(s.state || '') ? ' aria-current="step"' : ''}><progress class="bar" max="100" value="${s.p ?? (s.state === 'done' || s.state === 'now' ? 100 : 0)}" aria-hidden="true"></progress><span class="no num">${esc(s.no)}</span><span class="nm">${esc(s.nm)}</span></button>`).join('')}</div>`;
const stats = (list) => `<div class="stats">${list.map((s) => `<div><b class="num">${s.v}</b><span>${esc(s.l)}</span></div>`).join('')}</div>`;
/** 자세히가 펼쳐지는 줄. 이름 단추가 펼치기이고, 표시 단추(ck)는 옆에 따로 있다(단추 안에 단추를 넣지 않는다). */
export function itemRow(key, { kind, ck = '', nm, sub = '', rt = '', more = '', cls = '', open = false, label = '' }) {
  const id = `more-${String(key).replace(/[^\w-]/g, '-')}`;
  return `<li class="item ${kind}${cls ? ` ${cls}` : ''}${open ? ' open' : ''}" data-row="${esc(key)}" data-kind="${kind}"><div class="item-h${ck ? '' : ' noc'}">${ck}<button type="button" class="item-t" data-action="rowOpen" data-id="${esc(key)}" aria-expanded="${open}" aria-controls="${id}"${label ? ` aria-label="${esc(label)}"` : ''}><span class="tx"><span class="nm">${nm}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</span>${rt ? `<span class="rt">${rt}</span>` : ''}</button></div>${more ? `<div class="item-more" id="${id}"${open ? '' : ' inert'}><div><div class="in">${more}</div></div></div>` : ''}</li>`;
}

// ── 첫 화면: 목표 세 줄. 누르면 고르기와 들어가기가 한 번에 된다(pickGoal) ──
const GOAL_ROWS = [['study', 'ob.study', 'ob.studySub', 'univ'], ['student', 'ob.student', 'ob.studentSub', 'settle'], ['job', 'ob.job', 'ob.jobSub', 'jobs']];
const goalRows = (V, action) => `<ul class="goals" role="list">${GOAL_ROWS.map(([id, k, sub, icon], i) => `<li><button type="button" class="goal-row goal-choice" data-action="${action}" data-id="${id}" data-i="${i}"${(V.goal ?? V.aim) === id ? ' aria-current="true"' : ''}>${ico(icon)}<span class="tx"><b>${esc(V.t(k))}</b><small>${esc(V.t(sub))}</small></span>${ico('fwd')}</button></li>`).join('')}</ul>`;
export function onboardScreen(V) {
  const { t } = V;
  const pane = `${head('', t('where.h'))}<p class="lead-s">${esc(t('ob.lead'))}</p>${V.why?.goal || ''}${goalRows(V, 'pickGoal')}
<div class="quiet-acts"><button type="button" class="lk" data-action="skip">${esc(t('ob.browse'))}${ico('fwd')}</button>${V.onboarded ? `<button type="button" class="lk" data-action="cancelOnboard">${esc(t('ob.cancel'))}</button>` : ''}${V.signedIn ? '' : `<button type="button" class="lk" data-action="accountSignIn">${esc(t('bar.signIn'))}</button>`}</div>`;
  return { photo: 'campus', label: t('ob.capTitle'), cap: { title: t('ob.capTitle'), sub: esc(t('ob.capSub')) }, pane };
}

// ── 내 길 ──
const stepState = (s, now) => (s.state === 'now' ? 'now' : s.state === 'done' ? 'done' : s.n < (now || 0) ? 'prev' : '');
/** 걸음의 사진: 1걸음은 고른 대학의 사진, 나머지는 걸음 사진. */
const stepPhoto = (s, r) => (s.n === 1 && r.target ? uniPhoto(r.target.program.id) : s.photo);
function roadCap(V, r, i) {
  const { t } = V, s = r.steps[i], now = r.now, head = !now ? t('road.label') : s.n === now ? t('road.now') : s.n < now ? t('road.prev') : t('road.next');
  return { over: `${esc(head)}<b class="of only-ph num"><span class="sr-only">, </span>${s.n}/5</b>`, mark: s.n === now ? 'now' : s.state === 'done' ? 'done' : 'later', title: t(s.key), sub: esc(stepText(s.n, r, V.T)),
    go: ['univ', 'path'].includes(s.page) && !V.studyOn ? '' : `<button type="button" class="cap-go" data-action="nav" data-page="${s.page}">${esc(t(s.go))}${ico('fwd')}</button>` };
}
/** 사진 글과 띠만 바꾸는 미리 보기(J, K, 손 올리기)가 쓰는 걸음 글. */
export function roadPeek(V, i) {
  const r = road(V.view, V.T);
  const s = r.steps[i];
  return s ? { photo: stepPhoto(s, r), cap: capHtml(roadCap(V, r, i)) } : null;
}
function newsSec(V) {
  if (!V.channelOn) return '';
  const rows = newsRows(V.T, 3, V.T.profile.channelsOff || []);
  if (!rows.length) return '';
  const { t } = V;
  return `<section class="sec s-news" aria-labelledby="news-h">${secH(t('news.h'), esc(t('news.src')), 'news-h')}<ul class="items rows-plain">${rows.map((p) => `<li class="item news"><button type="button" class="item-t solo" data-action="postOpen" data-id="${esc(p.id)}"><span class="tx"><span class="nm">${p.fresh ? `<span class="new">${esc(t('news.new'))}</span>` : ''}${esc(p.title)}</span><span class="sub">${esc(p.channelName)}, ${esc(t('checked', { date: p.checked }))}</span></span><span class="rt">${ico('fwd')}</span></button></li>`).join('')}</ul>
<p class="more-row"><button type="button" class="lk" data-action="channelOpen" data-id="">${esc(t('news.all'))}${ico('fwd')}</button></p></section>`;
}
const extras = (V, keys) => keys.map((k) => V.x?.[k] || '').join('');

export function todayScreen(V) {
  const { t } = V, r = road(V.view, V.T);
  const chap = (cur) => chapters(r.steps.map((s, i) => ({ action: 'roadPeek', id: i, no: `0${s.n}`, nm: t(s.key), state: [stepState(s, r.now), i === cur ? 'peek' : ''].filter(Boolean).join(' '), p: s.state === 'now' ? V.progress ?? 100 : s.state === 'done' ? 100 : 0 })), t('road.label'));
  const segs = (cur) => `<div class="segs" aria-hidden="true">${r.steps.map((s, i) => `<progress class="${[stepState(s, r.now), i === cur ? 'peek' : ''].filter(Boolean).join(' ')}" max="100" value="${s.state === 'now' || s.state === 'done' ? 100 : 0}"></progress>`).join('')}</div>`;
  if (!r.now) {
    // 정하지 않음: 다섯 걸음을 모두 조용한 글로 두고 목표 세 줄을 판에 둔다.
    const pane = `${head('', t('where.h'))}<p class="lead-s">${esc(t('where.lead'))}</p>${V.why?.goal || ''}${goalRows(V, 'setGoal')}${extras(V, ['drafts', 'cases', 'upcoming'])}${newsSec(V)}`;
    return { photo: 'campus', label: t('nav.today'), cap: { over: esc(t('road.label')), title: t('nav.today'), sub: esc(t('where.cap')) }, strip: chap(-1), segs: segs(-1), pane };
  }
  const i = r.now - 1, s = r.steps[i];
  const base = { photo: stepPhoto(s, r), label: t('nav.today'), cap: roadCap(V, r, i), strip: chap(i), segs: segs(i) };
  if (r.goal === 'study') return { ...base, ...(r.target ? studyPane(V, r) : levelPane(V)) };
  if (r.goal === 'student') return { ...base, ...stayPane(V) };
  return { ...base, ...workPane(V) };
}
/** 1걸음: 급수 여덟 칸과 급수에 맞는 과정 줄. 줄을 누르면 그 과정으로 준비를 시작한다. */
function levelPane(V) {
  const { t } = V;
  // 공개할 과정이 없으면(예시만 있는 공개판) 급수와 내 조건 입구를 두지 않는다.
  if (!V.studyOn) return { pane: `${head('', t('step.1'))}<p class="lead-s">${esc(t('list.empty'))}</p>${extras(V, ['drafts', 'cases', 'upcoming'])}${newsSec(V)}`, dock: '' };
  const choices = levelChoices(V.T), rows = startRows(V.T), known = Number.isInteger(V.T.profile.topik);
  const seg = `<div class="seg" role="group" aria-label="${esc(t('level.group'))}">${choices.map((c) => `<button type="button" data-action="studySet" data-key="topik" data-id="${c.v === null ? '' : c.v}" aria-pressed="${c.on}">${esc(c.label)}</button>`).join('')}</div>`;
  const list = rows.length ? `<section class="sec" aria-labelledby="start-h">${secH(t(known ? 'level.list' : 'level.listAll'), esc(t('level.pick')), 'start-h')}<ul class="items">${rows.map((p) => `<li class="item prog pick"><button type="button" class="item-t solo" data-action="pathPick" data-id="${esc(p.id)}"><span class="tx"><span class="nm">${esc(p.uni)} <span class="lt">${esc(p.name)}</span></span><span class="sub">${esc(p.city)}${p.term ? `, ${esc(p.term)}` : ''}${p.note ? `<span class="rn">${esc(p.note)}</span>` : ''}</span></span><span class="rt"><span class="du${p.due.cls ? ` ${p.due.cls}` : ''}"><b>${esc(p.due.close || p.due.text)}</b>${p.due.close ? `<small>${esc(p.due.text)}</small>` : ''}</span></span></button></li>`).join('')}</ul></section>` : `<p class="empty">${esc(t('list.empty'))}</p>`;
  const pane = `${head('', t('level.h'))}<p class="lead-s">${esc(t('level.help'))}</p>${seg}${V.why?.topik || ''}${list}<p class="more-row"><button type="button" class="lk" data-action="nav" data-page="cond">${esc(t('level.cond'))}${ico('fwd')}</button></p>${extras(V, ['drafts', 'cases', 'upcoming'])}${newsSec(V)}`;
  return { pane, dock: '' };
}
/** 2, 3걸음: 남은 날(또는 접수가 끝났다는 사실), 원서와 함께 낼 서류, 원서를 낸 뒤의 날. */
function studyPane(V, r) {
  const { t } = V, m = studyToday(r, V.T), doc = (d, cls = '') => docRowHtml(V, d, r.target.program, cls);
  // 원서를 냈다고 표시한 차수면 머리에 그 사실을 둔다(준비 일정과 서류 화면과 같은 차수).
  const over = `<span>${esc(t('today.mine'))}</span><b>${esc(m.term)}</b>${m.applied ? `<b class="ok">${esc(t('today.applied'))}</b>` : ''}`;
  let top = head(over, m.uni, m.name);
  if (m.closed) {
    // 접수가 끝났으면 남은 날 대신 끝났다는 사실과 끝난 날, 지금 접수 중이거나 곧 여는 과정 줄(없으면 줄을 두지 않는다).
    const open = startRows(V.T).filter((p) => p.id !== m.id), end = r.target.plan.round?.end || applyRoundsOf(r.target.program).at(-1)?.[1];
    top += `<div class="closed" role="status"><p class="lead">${esc(t('road.closed'))}</p>${end ? `<p class="lead-s">${esc(t('closed.sub', { date: V.T.md(end) }))}</p>` : ''}</div>`;
    if (open.length) top += `<section class="sec" aria-labelledby="open-h">${secH(t('closed.open'), '', 'open-h')}<ul class="items">${open.map((p) => `<li class="item prog pick"><button type="button" class="item-t solo" data-action="pathPick" data-id="${esc(p.id)}"><span class="tx"><span class="nm">${esc(p.uni)} <span class="lt">${esc(p.name)}</span></span><span class="sub">${esc(p.city)}${p.term ? `, ${esc(p.term)}` : ''}</span></span><span class="rt"><span class="du${p.due.cls ? ` ${p.due.cls}` : ''}"><b>${esc(p.due.close || p.due.text)}</b>${p.due.close ? `<small>${esc(p.due.text)}</small>` : ''}</span></span></button></li>`).join('')}</ul></section>`;
  } else if (m.hero.today) top += `<div class="count"><p class="cn"><b class="what big">${esc(m.hero.title)}</b></p>${m.hero.text ? `<p class="cs">${esc(m.hero.text)}</p>` : ''}</div>`;
  else if (m.hero.days !== null) top += countBlock(m.hero.days, t('today.days', { n: m.hero.days }), m.hero.title, m.hero.text);
  else top += `<p class="lead">${esc(m.hero.title)}</p>${m.hero.text ? `<p class="lead-s">${esc(m.hero.text)}</p>` : ''}`;
  const target = r.target, done = new Set(target.set.all.filter((d) => d.selfMarkedAt).map((d) => d.id));
  const apply = target.set.mine.filter((d) => d.stage === 'apply');
  const rest = apply.filter((d) => !done.has(d.id)), got = apply.filter((d) => done.has(d.id));
  const left = m.left ? t('docs.left', { n: apply.length, m: m.left }) : t('docs.all');
  const tuck = V.open?.has('tuck:today') ?? false;
  const docs = apply.length ? `<section class="sec" aria-labelledby="today-docs-h">${secH(t('docs.apply'), esc(left), 'today-docs-h')}<progress class="bar-p" max="${apply.length}" value="${got.length}" aria-hidden="true"></progress>
<ul class="items${tuck ? ' show' : ''}">${rest.slice(0, 5).map((d) => doc(d)).join('')}${got.length ? `<li class="done-sum"><button type="button" data-action="rowOpen" data-id="tuck:today" aria-expanded="${tuck}">${ico('chev')}<span>${esc(t('docs.got', { n: got.length }))}</span></button></li>${got.map((d) => doc(d, 'tuck')).join('')}` : ''}</ul>
${rest.length > 5 || target.set.mine.length > apply.length ? `<p class="more-row"><button type="button" class="lk" data-action="nav" data-page="path">${esc(t('docs.see'))}${ico('fwd')}</button></p>` : ''}</section>` : '';
  const after = m.after.length ? `<section class="sec s-after" aria-labelledby="after-h">${secH(t('after.h'), esc(m.afterSrc), 'after-h')}<div class="after">${m.after.map((a) => `<div${a.past ? ' class="past"' : ''}><p class="d num">${esc(a.date)}</p><p class="l">${esc(a.label)}</p></div>`).join('')}</div><p class="more-row"><button type="button" class="lk" data-action="nav" data-page="prepare">${esc(t('go.prepare'))}${ico('fwd')}</button></p></section>` : `<p class="more-row"><button type="button" class="lk" data-action="nav" data-page="prepare">${esc(t('go.prepare'))}${ico('fwd')}</button></p>`;
  const pane = `${top}${docs}${after}${extras(V, ['drafts', 'cases', 'upcoming'])}${newsSec(V)}`;
  const dock = `${m.ics && !m.closed ? `<button type="button" class="btn main" data-action="dateIcs" data-id="${esc(m.ics)}">${ico('cal')}${esc(t('dock.ics'))}</button>` : ''}${m.source.url ? `<a class="btn line" href="${esc(m.source.url)}" target="_blank" rel="noopener noreferrer">${ico('ext')}${esc(t('dock.guide'))}${newTab(V)}</a>` : ''}`;
  return { pane, dock };
}
/** 4걸음: 도착 날짜가 있으면 가장 가까운 기한, 없으면 날짜 칸. 그 아래 TOPIK과 체류 만료일(내 날짜). */
function stayPane(V) {
  const { t } = V, s = stayToday(V.arrival, V.T);
  let top;
  if (s.ask) {
    const q = [['today', 'stay.q0'], ['weeks2', 'stay.q1'], ['month1', 'stay.q2']];
    top = `${head('', t('stay.askH'))}<p class="lead-s">${esc(t('stay.askLead'))}</p><div class="date-pick"><label class="lbl" for="today-arr-date">${esc(t('stay.date'))}</label><span class="dp">${ico('cal')}<input type="date" id="today-arr-date" data-action="arrivalDate" value=""></span></div>
<div class="quick" role="group" aria-label="${esc(t('stay.quick'))}">${q.map(([id, key], i) => `<button type="button" class="btn sm line" id="today-arr-q${i}" data-action="arrivalQuick" data-value="${id}">${esc(t(key))}</button>`).join('')}${V.trip ? `<button type="button" class="btn sm line" data-action="arrivalKnown" data-value="${esc(V.trip)}">${esc(V.T.md(V.trip))}</button>` : ''}</div>${V.why?.trip || ''}`;
  } else if (s.next) {
    // 기한이 지난 일은 0일로 감추지 않고 지난 날수를 빨강으로 보인다(빨강은 지남에만)
    const late = s.next.overdue || (s.next.days ?? 0) < 0, d = Math.abs(s.next.days ?? 0);
    const count = late ? countBlock(d, t('today.days', { n: d }), t('stay.over'), t('stay.was', { what: s.next.title, date: s.next.date }), 'late')
      : countBlock(d, t('today.days', { n: d }), t('stay.until', { what: s.next.title }), t('stay.by', { date: s.next.date }));
    top = `${head(`<span>${esc(t('stay.next'))}</span>`, t('nav.arrival'))}${count}<p class="note">${esc(t('a.left', { n: s.total, m: s.left }))}</p>`;
  }
  else top = `${head('', t('nav.arrival'))}<p class="lead">${esc(t('stay.clear'))}</p><p class="note">${esc(s.left ? t('a.left', { n: s.total, m: s.left }) : t('a.done'))}</p>`;
  const go = `<p class="more-row"><button type="button" class="lk" data-action="arrivalOpen">${esc(t('go.arrival'))}${ico('fwd')}</button></p>`;
  const settle = V.x?.settle ? `<section class="sec" aria-labelledby="stay-more-h">${secH(t('stay.more'), '', 'stay-more-h')}${V.x.settle}</section>` : '';
  return { pane: `${top}${go}${settle}${extras(V, ['care', 'ladder', 'drafts', 'cases', 'upcoming'])}${newsSec(V)}`, dock: '' };
}
/** 공고 세 줄. 받는 중이면 줄 세 개의 자리를 회색 줄로, 받지 못했거나 비었으면 같은 높이의 빈 자리에 까닭을 둔다(화면이 튀지 않게, 받는 중처럼 보이지 않게). */
export function workRows(V) {
  const { t } = V, f = V.feed || { status: 'idle' };
  if (f.status === 'disabled') return `<p class="note j-off">${esc(t('j.off'))}</p>`;
  const j = jobRows(f, V.T, 3);
  if (j.status === 'ready' && j.rows.length) return `<ul class="items" id="today-jobs">${j.rows.map((r) => `<li class="item job"><a class="item-t solo" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer"><span class="tx"><span class="co">${esc(r.co)}</span><span class="nm jt">${esc(r.title)}</span><span class="sub">${esc(r.place)}${r.updated ? `, ${esc(t('j.editedAt', { date: r.updated }))}` : ''}</span></span><span class="rt">${ico('ext')}</span>${newTab(V)}</a></li>`).join('')}</ul>`;
  const msg = f.status === 'error' ? `<p class="note">${esc(t('j.error'))} ${esc(t('j.errorSub'))} <button type="button" class="lk" data-action="refreshJobs">${esc(t('j.retry'))}</button></p>` : f.status === 'ready' ? `<p class="note">${esc(t('work.none'))}</p>` : `<p class="note" role="status">${esc(t('j.loading'))}</p>`;
  if (f.status === 'error' || f.status === 'ready') return `<div class="items-hold" id="today-jobs">${msg}</div>`;
  return `<ul class="items is-wait" id="today-jobs" aria-busy="true">${[0, 1, 2].map(() => '<li class="item job ghost" aria-hidden="true"><span></span></li>').join('')}</ul>${msg}`;
}
/** 5걸음: 새 공고 세 줄, 일터 연습, 사다리, 쓰던 글. */
function workPane(V) {
  const { t } = V, f = V.feed || {}, n = f.status === 'ready' ? f.jobs.length : 0;
  const top = `${head('', t('work.h'))}<p class="lead-s">${esc(t('work.lead'))} <b id="today-jobs-n" class="jn">${n ? esc(t('work.count', { n })) : ''}</b></p>`;
  const jobs = `<section class="sec" aria-label="${esc(t('work.h'))}"><div id="today-jobs-box">${workRows(V)}</div><p class="more-row"><button type="button" class="lk" data-action="nav" data-page="explore">${esc(t('work.all'))}${ico('fwd')}</button></p></section>`;
  const practice = `<section class="sec" aria-labelledby="work-p-h">${secH(t('work.practice'), '', 'work-p-h')}<p class="lead-s">${esc(t('work.practiceLead'))}</p><p class="more-row"><button type="button" class="lk" data-action="nav" data-page="practice">${esc(t('p.title'))}${ico('fwd')}</button></p></section>`;
  return { pane: `${top}${jobs}${practice}${extras(V, ['drafts', 'ladder', 'cases', 'upcoming'])}${newsSec(V)}`, dock: '' };
}

// ── 대학: 내 급수 한 문장, 과정 목록(줄을 누르면 그 자리에서 자세히) ──
function progMore(p, d, V) {
  const { t } = V, ok = d.fit.filter((x) => x.status === 'ok').length;
  const fit = `<div class="blk"><h3>${esc(t('more.fit'))}<small>${esc(t('more.fitN', { n: d.fit.length, k: ok }))}</small></h3><dl class="fit">${d.fit.map((x) => `<div class="${x.status === 'unknown' ? 'unk' : ''}"><dt>${esc(x.name)}</dt><dd><b>${esc(x.state)}${x.mine ? `<em><span class="sr-only">, </span>${esc(x.mine)}</em>` : ''}</b><span>${esc(x.need)}${x.mnt ? `, ${esc(x.mnt)}` : ''}</span></dd></div>`).join('')}</dl></div>`;
  const cost = `<div class="blk"><h3>${esc(t('more.cost'))}<small>${esc(t('more.costSub'))}</small></h3><dl class="kv">${d.cost.lines.map((l) => `<div><dt>${esc(l.label)}${l.sub ? ` <small>${esc(l.sub)}</small>` : ''}</dt><dd>${l.won === null ? esc(t('more.costNone')) : `${l.won < 0 ? '- ' : ''}${esc(V.T.won(Math.abs(l.won)))}`}</dd></div>`).join('')}<div class="sum"><dt>${esc(t('more.costSum'))}</dt><dd>${esc(d.cost.totalText)}${d.cost.mnt ? ` <small>${esc(d.cost.mnt)}</small>` : ''}</dd></div></dl>${d.cost.missing ? `<p class="note">${esc(d.cost.missing)}</p>` : ''}</div>`;
  const rounds = `<div class="blk"><h3>${esc(t('more.rounds'))}</h3><dl class="kv">${d.rounds.map((r) => `<div class="${r.state === 'past' ? 'past' : ''}"><dt>${esc(r.name)}</dt><dd>${esc(r.range)}${r.state === 'past' ? ` <small>${esc(t('more.roundEnd'))}</small>` : ''}</dd></div>`).join('')}</dl>${d.applyNote ? `<p class="note">${esc(d.applyNote)}</p>` : ''}</div>`;
  const sch = d.scholar.length ? `<div class="blk"><h3>${esc(t('more.sch'))}<small>${esc(t(Number.isInteger(V.T.profile.topik) ? (d.scholar.some((s) => s.mine) ? 'more.schMine' : 'more.schNone') : 'more.schUnset'))}</small></h3><dl class="kv">${d.scholar.map((s) => `<div class="${s.mine ? 'mine' : ''}"><dt>${esc(s.level)}</dt><dd>${esc(s.text)}</dd></div>`).join('')}</dl></div>` : '';
  const acc = d.acc ? `<div class="blk"><p class="note">${esc(d.acc.line)}</p>${d.acc.stale ? `<p class="note warn">${esc(t('u.accStale'))}</p>` : ''}</div>` : '';
  const src = d.source ? `<p class="src">${ico('ext')}<span><a href="${esc(d.source.url)}" target="_blank" rel="noopener noreferrer">${esc(d.source.title)}${newTab(V)}</a> ${esc(t('checked', { date: d.source.checked }))}</span></p>` : '';
  const acts = `<div class="acts"><button type="button" class="btn sm ${p.mine ? 'line' : 'main'}" data-action="pathPick" data-id="${esc(p.id)}">${esc(p.mine ? t('d.stop') : t('act.choose'))}</button><button type="button" class="btn sm line" data-action="studyCompare" data-id="${esc(p.id)}" aria-pressed="${p.picked}">${ico('compare')}${esc(t(p.picked ? 'act.uncompare' : 'act.compare'))}</button><button type="button" class="btn sm line" data-action="univOpen" data-id="${esc(p.id)}">${esc(t('more.full'))}</button></div>`;
  return `${fit}${cost}${rounds}${sch}${acc}${src}${acts}`;
}
function progRow(p, V) {
  const open = V.open?.has(`prog:${p.id}`) ?? false;
  const d = open ? programDetail(V.T.programs.find((x) => x.id === p.id), V.T) : null;
  const sub = `${esc(p.name)}${p.note ? `<span class="rn${p.lack ? '' : ' need'}">${esc(p.note)}</span>` : ''}${p.picked ? `<span class="pkd">${esc(V.t('row.picked'))}</span>` : ''}`;
  const rt = `<span class="fee num">${esc(p.feeText || '')}</span><span class="du${p.due.cls ? ` ${p.due.cls}` : ''}">${p.due.date ? `<b class="num">${esc(p.due.date)}</b><small>${esc(p.due.text)}</small>` : `<b>${esc(p.due.text)}</b>`}</span><span class="chev">${ico('chev')}</span>`;
  return itemRow(`prog:${p.id}`, { kind: 'prog', nm: esc(p.uni), sub, rt, more: d ? progMore(p, d, V) : '<p class="note">…</p>', cls: [p.mine ? 'mine' : '', p.lack ? 'lack' : ''].filter(Boolean).join(' '), open });
}
export function univScreen(V) {
  const { t } = V, rows = programRows(V.T), mine = rows.find((r) => r.mine), focus = rows.find((r) => r.id === V.peek) || mine || rows[0];
  // 급수를 아직 안 넣었으면 고르는 칸을 펼쳐 둔다(안내가 「아래에서 고르면」이라 말하는 자리에 칸이 있게). 펼쳐 둔 동안은 「바꾸기」가 없다.
  const choices = levelChoices(V.T), unset = !Number.isInteger(V.T.profile.topik), condOpen = unset || (V.open?.has('cond:level') ?? false);
  const say = `<div class="cond-say"><p class="cs-h"><span>${esc(t('level.group'))}</span>${unset ? '' : `<button type="button" class="lk" data-action="rowOpen" data-id="cond:level" aria-expanded="${condOpen}" aria-controls="cond-level">${esc(t('say.change'))}${ico('chev')}</button>`}</p><p>${esc(levelSay(V.T))}</p>${V.why?.topik || ''}
<div class="cond" id="cond-level"${condOpen ? '' : ' hidden'}><div class="seg" role="group" aria-label="${esc(t('level.group'))}">${choices.map((c) => `<button type="button" data-action="studySet" data-key="topik" data-id="${c.v === null ? '' : c.v}" aria-pressed="${c.on}">${esc(c.label)}</button>`).join('')}</div><p class="cond-n">${esc(t('level.help'))} <button type="button" class="lk" data-action="nav" data-page="cond">${esc(t('level.cond'))}${ico('fwd')}</button></p></div></div>`;
  const colh = (label, first) => `<li class="sub-h prog-h${first ? ' first' : ''}"><span>${esc(label)}</span><span class="ch">${esc(t('list.fee'))}</span><span class="ch">${esc(t('list.due'))}</span><span></span></li>`;
  const others = rows.filter((r) => !r.mine);
  const list = rows.length ? `<ul class="items progs">${mine ? colh(t('list.mine'), true) + progRow(mine, V) : ''}${others.length ? (mine ? `<li class="sub-h">${esc(t('list.rest'))} <span class="num">${others.length}</span></li>` : colh(t('list.all'), true)) + others.map((r) => progRow(r, V)).join('') : ''}</ul>` : `<p class="empty">${esc(t('list.empty'))}</p>`;
  const checked = V.T.programs.map((p) => p.checkedAt).sort()[0];
  const notes = `<ul class="notes"><li>${esc(t('u.note1', { date: checked ? V.T.md(checked) : '' }))}</li><li>${esc(t('u.note2'))}</li></ul>`;
  const n = (V.T.profile.compare || []).length;
  const cmp = n ? `<div class="cmp-bar"><span>${esc(n >= 2 ? t('cmp.ready', { n }) : t('cmp.more'))}</span><button type="button" class="lk" data-action="studyCompareClear">${esc(t('cmp.clear'))}</button>${n >= 2 ? `<button type="button" class="btn sm main" data-action="nav" data-page="univCompare">${ico('compare')}${esc(t('cmp.go'))}</button>` : ''}</div>` : '';
  const pane = `${head('', t('u.title'))}${say}${list}${notes}`;
  const p = focus ? V.T.programs.find((x) => x.id === focus.id) : null;
  return { photo: focus ? focus.photo : 'campus', label: t('u.title'), cap: p ? univCap(V, focus, p) : { title: t('u.title') }, strip: p ? univStats(V, focus) : '', pane, dock: cmp };
}
export function univCap(V, r, p) {
  const { t } = V, m = matchProgram(V.T.profile, p, V.T.rules);
  return { over: esc(r.mine ? t('u.mineCity', { city: r.city }) : t(r.level === 'language' ? 'u.kindLang' : 'u.kindUg', { city: r.city })), title: r.uni, thin: r.name, sub: `${esc(fitSay(m, p, V.T))}${r.term ? `<br>${esc(t('fit.term', { term: r.term }))}` : ''}` };
}
export function univStats(V, r) {
  const { t } = V, rd = r.round;
  const close = t('stat.until', { what: rd?.many ? t('stat.closeN', { n: rd.n }) : t('stat.close') });
  const first = !rd ? (r.unknown ? { v: '-', l: t('due.check') } : { v: esc(t('stat.end')), l: t('stat.endSub') })
    : rd.state === 'before' ? { v: `${rd.toOpen}<em>${esc(t('today.days', { n: rd.toOpen }))}</em>`, l: t('stat.until', { what: t('stat.open') }) }
    // 요강에 마감일이 없는 열린 차수: 「원서 마감까지」를 붙이지 않는다(검수 path-c-move-1216b E5)
    : rd.toClose === null ? { v: esc(t('due.open')), l: t('stat.noClose') }
    : { v: `${rd.toClose}<em>${esc(t('today.days', { n: rd.toClose }))}</em>`, l: close };
  return stats([first, { v: esc(r.feeText || '-'), l: t('stat.fee') }, { v: esc(r.korean ? t('stat.levelN', { n: r.korean }) : t('stat.levelNo')), l: t('stat.level') }]);
}
/** 비교: 판이 넓어지고 사진 글이 결론(가장 적게 드는 곳과 차이)을 말한다. 표는 study-ui의 비교 화면을 그대로 쓴다. */
export function compareCap(V) {
  const c = compareData(V.T), low = c.cols.find((x) => x.id === c.low);
  return { over: esc(V.t('cmp.n', { n: c.cols.length })), title: low ? low.uni : V.t('cmp.title'), thin: low ? low.name : '', sub: c.say ? `<b>${esc(V.t({ first: 'cmp.low', known: 'cmp.lowKnown', fee: 'cmp.lowFee' }[c.basis]))}</b><br>${esc(c.say)}` : '' };
}

// ── 연습: 입학 면접과 일터 일곱 ──
export function practiceScreen(V) {
  // 장면을 아직 안 골랐으면 유학 준비는 입학 면접부터, 유학 중과 취업 준비는 첫 일터(호텔 프런트)부터 보인다.
  const { t } = V, scenes = practiceScenes(V.T), sel = scenes.find((s) => s.id === V.scene) || (['job', 'student'].includes(V.view?.goal) ? scenes[1] : scenes[0]);
  const stamps = V.stamps || {}, work = scenes.filter((s) => s.stampId), doneN = work.filter((s) => stamps[s.stampId]?.doneAt).length;
  const grid = `<ul class="scenes s-first" role="list">${scenes.map((s) => `<li><button type="button" class="scene-row" data-action="scene" data-id="${s.id}" aria-pressed="${s.id === sel.id}"><span class="th"><img class="sc-${s.id}" src="${esc(s.img)}" alt="" width="${s.w}" height="${s.h}" loading="lazy" decoding="async"></span><b>${esc(s.name)}</b><small>${esc(s.place)}</small>${s.stampId && stamps[s.stampId]?.doneAt ? `<i title="${esc(t('p.done'))}">${ico('check')}<span class="sr-only">${esc(t('p.done'))}</span></i>` : ''}</button></li>`).join('')}</ul>`;
  const qs = sel.questions ? `<ul class="qs">${sel.questions.map((q) => `<li><small>${esc(q.name)}</small><span>${esc(q.q)}</span></li>`).join('')}</ul><p class="note">${esc(t('p.follow'))}</p>` : '';
  const go = sel.id === 'interview'
    ? (V.interviewId ? `<button type="button" class="btn main" data-action="interviewOpen" data-id="${esc(V.interviewId)}">${esc(sel.go)}${ico('fwd')}</button>` : `<a class="btn main" href="${esc(V.vrUrl(sel.url, sel.langParam))}">${esc(sel.go)}${ico('fwd')}</a>`)
    : `<a class="btn main" href="${esc(V.vrUrl(sel.url, sel.langParam))}" target="_blank" rel="noopener noreferrer">${esc(sel.go)}${ico('ext')}${newTab(V)}</a>`;
  const pick = `<section class="pick" aria-labelledby="pick-h"><p class="k">${esc(sel.place)}</p><h2 id="pick-h">${esc(sel.name)}</h2><p class="desc">${esc(sel.desc)}</p>${sel.tags.length ? `<p class="meta">${sel.tags.map((x) => `<span>${esc(x)}</span>`).join('')}</p>` : ''}${qs}</section>`;
  const pane = `${head('', t('p.title'))}<p class="lead-s">${esc(t('p.lead'))}</p>${grid}${pick}<p class="note">${esc(t('p.doneN', { n: work.length, m: doneN }))} ${esc(t('p.doneNote'))}</p>
<p class="more-row">${extLink(V, V.phraseUrl, t('p.phrase'))}${extLink(V, V.lobbyUrl, t('p.lobby'))}</p>`;
  return { photo: `scene-${sel.id}`, label: t('p.title'), cap: { over: esc(sel.place), title: sel.name, sub: esc(sel.desc) }, pane, dock: go };
}
export const practiceCap = (V, id) => { const s = practiceScenes(V.T).find((x) => x.id === id); return s ? { photo: `scene-${s.id}`, cap: capHtml({ over: esc(s.place), title: s.name, sub: esc(s.desc) }) } : null; };

// ── 그 밖의 앞 화면(서류, 정착, 일자리, 물어보기)은 모듈이 낸 판에 사진과 사진 글을 붙인다 ──
export function docsCap(V, groups, i) {
  const { t } = V, g = groups[i];
  if (!g) return { title: t('d.emptyCap'), sub: esc(t('d.emptyLead')) };
  const only = g.only.length ? t('d.only', { n: g.only.length }) : '';
  return { over: esc(t('d.group', { i: i + 1, n: groups.length })), title: g.when, sub: esc(only) };
}
export const docsStrip = (V, groups, cur) => chapters(groups.map((g, i) => ({ action: 'docGroup', id: i, no: `${g.n}/${g.total}`, nm: g.label, state: [g.total && g.n === g.total ? 'done' : '', i === cur ? 'peek now' : ''].filter(Boolean).join(' '), p: g.total ? Math.round((g.n / g.total) * 100) : 0 })), V.t('nav.path'));
export const jobsCap = (V, who) => ({ over: esc(V.t('j.over')), title: V.t('j.cap'), sub: who ? esc(V.t('j.capSub', { who })) : '' });
export const askCap = (V) => ({ over: esc(V.t('nav.ask')), title: V.t('q.cap'), sub: esc(V.t('q.capSub')) });
export const arrivalCap = (V) => {
  const s = stayToday(V.arrival, V.T);
  return { over: esc(V.t('a.over')), title: V.t('a.title'), sub: esc(s.ask ? V.t('a.off') : s.left ? V.t('a.left', { n: s.total, m: s.left }) : V.t('a.done')) };
};
/** 깊은 화면: 사진은 그 일이 속한 걸음의 사진, 사진 글은 화면 이름 한 줄이다. */
export const deepCap = (V, page) => ({ title: V.t(`deep.${page}`) === `deep.${page}` ? '' : V.t(`deep.${page}`) });
export const companies = (V) => andWords([...new Set((V.feed?.jobs || []).map((j) => companyName(j.snapshot?.company, V.T)).filter(Boolean))].slice(0, 2), V.T);

// ── 더 보기 시트(휴대폰): 정착, 일자리, 물어보기, 소식, 내 정보, 언어 ──
export function moreSheet(V) {
  const { t } = V, other = V.lang === 'en' ? 'ko' : 'en';
  const row = (p, key, icon, action = 'nav') => `<button type="button" data-action="${action}" data-page="${p}">${ico(icon)}<span>${esc(t(key))}</span>${ico('fwd')}</button>`;
  const topik = V.T.profile.topik;
  return `<button type="button" class="sheet-scrim" data-action="more" tabindex="-1" aria-label="${esc(t('close'))}"></button><div class="sheet on more-sheet" id="more-sheet" role="dialog" aria-label="${esc(t('nav.more'))}"><div class="grab"><button type="button" class="lk" data-action="more">${esc(t('close'))}</button></div>
<nav aria-label="${esc(t('nav.more'))}">${row('arrival', 'nav.arrival', 'settle')}${row('explore', 'nav.explore', 'jobs')}${row('ask', 'nav.ask', 'ask', 'askOpen')}${V.channelOn ? row('channels', 'nav.news', 'news') : ''}${row('profile', 'nav.me', 'me')}${V.signedIn ? '' : `<button type="button" data-action="accountSignIn">${ico('me')}<span>${esc(t('bar.signIn'))}</span>${ico('fwd')}</button>`}<button type="button" data-action="setLang" data-id="${other}" aria-pressed="false" lang="${other}">${ico('globe')}<span>${other === 'en' ? 'English' : '한국어'}</span>${ico('fwd')}</button></nav>
${V.studyOn ? `<dl class="kv"><div><dt>${esc(t('more.topik'))}</dt><dd>${esc(Number.isInteger(topik) ? (topik ? t('level.n', { n: topik }) : t('more.noTopik')) : t('more.unset'))}</dd></div></dl><button type="button" class="btn line" data-action="nav" data-page="cond">${esc(t('more.change'))}</button>` : ''}
${V.signedIn ? '' : `<p class="note">${esc(t('more.store'))}</p>`}</div>`;
}

// ── 물어보기의 「공식 자료에서 찾기」(evidence.mjs의 결과를 그린다). 쓴 글은 이 탭 메모리에만 있고 밖으로 보내지 않는다 ──
/** ev: { asked: [findEvidence 결과], cur }. 맨 위 한 문장(서류를 물었으면 서류 목록)과 그 근거만 펼치고, 다른 근거는 접은 한 줄로 둔다. */
export function evidenceHtml(V, ev) {
  const { t } = V, r = ev?.asked?.[ev.cur ?? 0] || null;
  const form = `<form class="askbox" data-form="ev" role="search"><label class="sr-only" for="ev-q">${esc(t('q.label'))}</label><input type="search" id="ev-q" name="q" autocomplete="off" enterkeyhint="search" maxlength="300" placeholder="${esc(t('q.place'))}" value="${esc(r?.q || '')}"><button type="submit" class="go" aria-label="${esc(t('q.send'))}">${ico('search')}</button></form>`;
  const tp = V.T.programs.find((x) => x.id === V.T.profile.target), nm = tp ? splitProgramName(tp) : null;
  const ex = [nm ? t('q.ex1', { p: `${V.T.pick(nm.uni)} ${V.T.pick(nm.name)}`.trim() }) : '', t('q.ex2'), t('q.ex3'), t('q.ex4')].filter(Boolean);
  const samples = r ? '' : `<ul class="samples">${ex.map((q) => `<li><button type="button" data-action="evAsk" data-q="${esc(q)}">${esc(q)}</button></li>`).join('')}</ul>`;
  let answer = '';
  if (r) {
    const meta = (h, full) => {
      const app = full && h.go && (h.go.action !== 'postOpen' || V.channelOn) ? `<button type="button" class="lk" data-action="${h.go.action}"${h.go.id ? ` data-id="${esc(h.go.id)}"` : ''}${h.go.page ? ` data-page="${esc(h.go.page)}"` : ''}>${esc(t('q.inApp'))}${ico('fwd')}</button>` : '';
      const src = h.src ? `<a class="lk" href="${esc(h.src)}" target="_blank" rel="noopener noreferrer">${esc(t('q.official'))}${ico('ext')}${newTab(V)}</a>` : '';
      return `<p class="who">${esc(h.title)}${h.checked ? `, ${esc(t('checked', { date: V.T.md(h.checked) }))}` : ''}</p>${src || app ? `<p class="go">${src}${app}</p>` : ''}`;
    };
    const gloss = (s) => (/TOPIK/.test(s) ? `<p class="note gloss">${esc(t('q.topik'))}</p>` : '');
    const said = (h) => (h.papers ? `<dl class="dl">${h.papers.map((g) => `<div><dt class="ln">${esc(g.when)}</dt>${g.names.map((n) => `<dd>${esc(n)}</dd>`).join('')}</div>`).join('')}</dl>` : `<p class="ln">${esc(h.line)}</p>`);
    const [first, ...rest] = r.hits;
    const lead = first ? `<div class="lead-hit"><small>${esc(t(first.program ? 'q.inGuide' : 'q.inNotice'))}</small>${said(first)}${gloss(first.line)}${meta(first, true)}</div>` : `<p class="miss">${esc(t('q.none'))}</p>`;
    const more = rest.length ? `<details class="more-hits" data-fold="ev-more"><summary>${ico('chev')}<span>${esc(t('q.more', { n: rest.length }))}</span></summary><ol class="hits">${rest.map((h) => `<li><p class="ln">${esc(h.line)}</p>${meta(h, false)}</li>`).join('')}</ol></details>` : '';
    answer = `<article class="ans" aria-label="${esc(t('q.count', { n: r.hits.length }))}">${lead}${more}<p class="note">${esc(t('q.promise'))}</p><p class="note">${esc(t('q.ai'))}</p></article>`;
  }
  const asked = ev?.asked?.length > 1 ? `<div class="asked"><h3>${esc(t('q.asked'))}</h3><ul>${ev.asked.map((x, i) => `<li><button type="button" data-action="evPick" data-id="${i}"${i === (ev.cur ?? 0) ? ' aria-current="true"' : ''}><span>${esc(x.q)}</span><small>${esc(t('q.count', { n: x.hits.length }))}</small></button></li>`).join('')}</ul></div>` : '';
  return `<section class="sec ev" aria-labelledby="ev-h"><div class="sec-h"><h2 id="ev-h">${esc(t('q.h'))}</h2><small>${esc(t('q.lead'))}</small></div>${form}${samples}${answer}${asked}</section>`;
}

/** 사진 자리 맞춤: 사진마다 class 하나(글로 넣는 스타일 없음). 무대(#stage)는 hands.mjs가 만진다. */
export function photoOf(key) {
  if (!key) return null;
  if (Object.hasOwn(PHOTOS, key)) return PHOTOS[key];
  if (String(key).startsWith('scene-')) return scenePhoto(String(key).slice(6));
  return null;
}

/** 서류 한 줄: 표시 단추(ck)와 이름. 펼치면 내는 법, 구하는 곳, 내는 때, 알아 둘 것, 물어볼 것과 서류 점검, 번역 초안. */
export function docRowHtml(V, d, program, cls = '') {
  const { t } = V, x = docItem(d, V.T, program), key = `doc:${x.id}`, open = V.open?.has(key) ?? false;
  const ck = `<button type="button" class="ck" data-action="docToggle" data-id="${esc(x.id)}" aria-pressed="${x.done}" aria-label="${esc(t('d.markLabel', { doc: x.name }))}">${ico('check')}</button>`;
  // 내는 법에는 발급 조건(「최근 2년 안 발급」)을 함께 적고, 일부만 내는 서류는 누가 내는지 적는다.
  const dl = [['d.submit', [x.paper, x.due].filter(Boolean).join(', ')], ['d.onlyH', x.only], ['d.from', x.from], ['d.when', x.when], ['d.note', x.note], ['d.ask', x.ask]].filter(([, v]) => v);
  const acts = `${x.check ? `<button type="button" class="btn sm line" data-action="dcOpen" data-id="${esc(x.id)}">${esc(t('d.check'))}</button>` : ''}${x.translate ? `<button type="button" class="btn sm line" data-action="trOpen" data-id="${esc(x.id)}">${esc(t('d.translate'))}</button>` : ''}`;
  const more = `${x.recheck ? `<p class="note warn">${esc(t('d.recheck'))}</p>` : ''}${dl.length ? `<dl class="dl">${dl.map(([k, v]) => `<div><dt>${esc(t(k))}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}${acts ? `<div class="acts">${acts}</div>` : ''}`;
  const name = `${esc(x.name)}${V.T.en ? ` <small class="ko" lang="ko">${esc(x.nameKo)}</small>` : ''}`;
  return itemRow(key, { kind: 'doc', ck, nm: name, rt: x.tag ? `<span class="tag">${esc(x.tag)}</span>` : '', more, cls: [x.done ? 'done' : '', x.recheck ? 'recheck' : '', cls].filter(Boolean).join(' '), open });
}
