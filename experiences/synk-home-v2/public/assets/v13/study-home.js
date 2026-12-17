/* 한국 유학 안내 홈(/study-abroad/, /en/study-abroad/) 본문의 동작. 머리줄 메뉴는 site.js가 맡는다.
   1) 과정 표와 첫 화면의 접수 줄. 쪽에는 구울 때의 값이 글로 들어 있다(남은 날 수와 「곧」 같은 말 없이, 해까지 적은 날짜만).
      줄마다 접수 날짜와 확인일을 값으로 달아 두었으므로, 먼저 그 값으로 지난 접수와 확인한 지 90일이 지난 줄을 고친다.
      그다음 /path/app/home-feed.json을 받아 판 번호가 맞으면 지금 값으로 다시 그린다. 못 받으면 구워 둔 글이 남는다.
   2) 연습 장면. 손을 올리거나 초점이 가면 큰 사진과 글이 그 장면으로 바뀌고, 누르면 새 창에서 연습이 열린다.
   3) 앱 열기 핵심 행동. 앱으로 가는 링크를 누르면 판, 쪽, 행동 세 칸만 익명으로 한 번 보낸다.
   날짜 셈은 PATH 앱(experiences/path-app/study-data.mjs)의 applyWindow, daysUntil, staleItems와 같은 답을 낸다.
   study-home.test.mjs가 날짜를 옮겨 가며 견준다. 화면 글은 확정문구표_공개정본.md 10절, 확정문구표_영문정본.md 8절과 같다. */

/** 홈 자료의 판. 앱의 home-feed.mjs FEED_VERSION과 같아야 다시 그린다 */
export const FEED_VERSION = 1;
/** 확인한 지 이 날 수를 넘으면 날짜를 보이지 않는다(앱 staleItems의 기본값과 같다) */
export const STALE_DAYS = 90;
export const FEED_URL = '/path/app/home-feed.json';

// ── 날짜 셈: 한국 날짜 기준 ──
export const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'))
  && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const msOf = (now) => (now instanceof Date ? now.getTime() : new Date(now).getTime());
const kstDay = (now) => Math.floor((msOf(now) + 9 * 3600000) / 86400000);

/** 그날까지 남은 날(오늘이면 0). 지났거나 날짜가 아니면 null */
export function daysUntil(day, now = new Date()) {
  if (!isDay(day)) return null;
  const d = Date.parse(day + 'T00:00:00Z') / 86400000 - kstDay(now);
  return d >= 0 ? d : null;
}

/** 접수 차수 [[여는 날, 닫는 날]]의 지금 상태. before(시작 전), open(접수 중), closed(모두 지남), unknown(날짜 모름) */
export function windowOf(rounds, now = new Date()) {
  const list = Array.isArray(rounds) ? rounds : [];
  const at = (w, i) => (list.length > 1 ? { ...w, round: i + 1, nextOpens: isDay(list[i + 1]?.[0]) ? list[i + 1][0] : null } : w);
  let sawClose = false;
  for (const [i, pair] of list.entries()) {
    const [opens, closes] = Array.isArray(pair) ? pair : [];
    const toOpen = daysUntil(opens, now);
    if (toOpen !== null && toOpen > 0) return at({ state: 'before', days: toOpen }, i);
    const toClose = daysUntil(closes, now);
    if (toClose !== null) return at({ state: 'open', days: toClose }, i);
    if (toOpen === 0) return at({ state: 'open', days: null }, i);
    if (isDay(closes)) sawClose = true;
  }
  return { state: sawClose ? 'closed' : 'unknown', days: null };
}

/** 확인한 지 days일이 지났는가. 날짜 꼴이 아니면 앱처럼 지나지 않은 것으로 본다 */
export function isStale(checkedAt, now = new Date(), days = STALE_DAYS) {
  if (typeof checkedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(checkedAt)) return false;
  return kstDay(now) - Date.parse(checkedAt + 'T00:00:00Z') / 86400000 > days;
}

/** 다음 접수(열려 있거나 열리기 전인 차수). 없으면 null. round는 차수가 둘 이상일 때만 */
export function nextDue(rounds, now = new Date()) {
  const w = windowOf(rounds, now);
  if (w.state !== 'open' && w.state !== 'before') return null;
  const i = (w.round || 1) - 1;
  const [opens, closes] = rounds[i];
  return {
    state: w.state, round: rounds.length > 1 ? i + 1 : null,
    opens: isDay(opens) ? opens : null, closes: isDay(closes) ? closes : null,
    toOpen: w.state === 'before' ? w.days : null, toClose: daysUntil(closes, now),
  };
}

/** 표의 마감 칸: stale(확인한 지 90일 지남), past(이번 접수 끝), unknown(닫는 날 모름), before, open */
export function cellOf(program, now = new Date()) {
  if (isStale(program.checkedAt, now)) return { kind: 'stale' };
  const due = nextDue(program.rounds, now);
  if (due && due.closes) return { kind: due.state, due };
  return { kind: !due && windowOf(program.rounds, now).state === 'closed' ? 'past' : 'unknown' };
}

/** 첫 화면의 접수 줄: 닫는 날이 오늘이거나 그 뒤이고 확인한 지 90일이 지나지 않은 접수를 닫는 날 차례로 셋까지 */
export function pickDues(programs, now = new Date(), max = 3) {
  return programs
    .map((p, order) => ({ p, order, due: isStale(p.checkedAt, now) ? null : nextDue(p.rounds, now) }))
    .filter((x) => x.due && x.due.toClose !== null)
    .sort((a, b) => a.due.toClose - b.due.toClose || a.order - b.order)
    .slice(0, max)
    .map(({ p, due }) => ({ ...p, due }));
}

/** 표의 차례: 닫는 날이 가까운 접수부터, 지났거나 다시 확인하는 과정은 맨 아래(같으면 자료 차례) */
export function sortRows(programs, now = new Date()) {
  const key = (p) => cellOf(p, now).due?.toClose ?? Infinity;
  return programs.map((p, order) => ({ p, order, k: key(p) }))
    .sort((a, b) => (a.k === b.k ? a.order - b.order : a.k - b.k))
    .map((x) => x.p);
}

// ── 화면 글: 확정문구표에 「」로 적은 스크립트가 채우는 글(구운 글에는 남은 날, 「곧」, 「다가오는」을 넣지 않는다) ──
export const TEXT = Object.freeze({
  ko: Object.freeze({
    h: '다가오는 접수', checked: '{date} 확인', close: '{date} 마감', closeN: '{n}차 {date} 마감', opens: '{date} 접수 시작',
    toClose: '마감까지', toOpen: '시작까지', days: '{n}일', today: '오늘', next: '다음 접수 마감', soon: '곧 열리는 접수',
    none: '지금 열린 접수가 없습니다. 지난 과정과 대학 원문은 아래 표에서 볼 수 있습니다.',
    level: 'TOPIK {n}급 이상', noLevel: '필요 없음', noLevelM: '급수 필요 없음', past: '이번 접수가 끝났습니다', stale: '다시 확인하고 있습니다',
    fail: '과정 목록을 불러오지 못했습니다. SYNK PATH 앱에서 확인해 주세요.',
    date: '대학 요강은 {date}에 공식 원문에서 확인했습니다.',
  }),
  en: Object.freeze({
    h: 'Upcoming applications', checked: 'Checked {date}', close: 'Closes {date}', closeN: 'Round {n} closes {date}', opens: 'Opens {date}',
    toClose: 'Closes in', toOpen: 'Opens in', days: '{n} {n|day|days}', today: 'Today', next: 'Next deadline', soon: 'Opening soon',
    none: 'No applications are open right now. See past programs and original guides in the table below.',
    level: 'TOPIK {n} or above', noLevel: 'Not required', noLevelM: 'No TOPIK level required', past: 'This intake has closed', stale: 'Checking again',
    fail: 'The program list did not load. Please check it in the SYNK PATH app.',
    date: 'Admissions guides were checked against the official originals on {date}.',
  }),
});
const langOf = (lang) => (lang === 'en' ? 'en' : 'ko');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const NB = ' ';

/** {n}, {date}, {n|하나일 때|여럿일 때}를 채운다 */
export function fill(tpl, v = {}) {
  return String(tpl).replace(/\{n\|([^|}]*)\|([^}]*)\}/g, (_, one, many) => (v.n === 1 ? one : many))
    .replace(/\{(n|date)\}/g, (_, k) => String(v[k] ?? ''));
}
/** 해까지 적은 날짜. 한국어 「2026년 12월 25일」, 영어 「Dec 25, 2026」(long이면 「December 25, 2026」). 날짜 안에서는 줄이 바뀌지 않는다 */
export function dayText(day, lang, long = false) {
  if (!isDay(day)) return '';
  const [y, m, d] = day.split('-').map(Number);
  return langOf(lang) === 'en' ? `${(long ? MONTH : MON)[m - 1]}${NB}${d},${NB}${y}` : `${y}년${NB}${m}월${NB}${d}일`;
}
/** 앱과 같은 금액 꼴: 「140만 원」, 「324만 8,000원」, 영어 「₩1,400,000」 */
export function feeText(won, lang) {
  if (!Number.isFinite(won) || won < 0) return '';
  if (langOf(lang) === 'en') return '₩' + won.toLocaleString('en-US');
  if (won < 10000) return won.toLocaleString('ko-KR') + '원';
  const man = Math.floor(won / 10000), rest = won % 10000;
  return rest ? `${man.toLocaleString('ko-KR')}만 ${rest.toLocaleString('ko-KR')}원` : `${man.toLocaleString('ko-KR')}만 원`;
}
export const levelText = (n, lang) => (Number.isInteger(n) && n > 0 ? fill(TEXT[langOf(lang)].level, { n }) : TEXT[langOf(lang)].noLevel);
export const daysText = (n, lang) => (n === 0 ? TEXT[langOf(lang)].today : fill(TEXT[langOf(lang)].days, { n }));
/** 접수 줄의 날짜 글: 열리기 전이면 여는 날, 아니면 닫는 날(차수가 여럿이면 차수와 함께) */
export function dueLine(due, lang) {
  const T = TEXT[langOf(lang)];
  if (due.state === 'before' && due.opens) return fill(T.opens, { date: dayText(due.opens, lang) });
  return due.round ? fill(T.closeN, { n: due.round, date: dayText(due.closes, lang) }) : fill(T.close, { date: dayText(due.closes, lang) });
}
/** 자료 글의 가운뎃점 나열은 쉼표로 읽힌다(앱의 tidy와 같다) */
const tidy = (s) => String(s ?? '').replace(/\s\u00b7\s/g, ', ');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  .replace(/ /g, '&nbsp;');
const safeUrl = (u) => typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u);

// ── 자료 한 장 읽기 ──
const pair = (o) => o && typeof o === 'object' && typeof o.ko === 'string' && typeof o.en === 'string';
/** home-feed.json을 확인한다. 판 번호가 다르거나 꼴이 어긋나면 null(구워 둔 글을 둔다) */
export function readFeed(json) {
  if (!json || json.version !== FEED_VERSION || !Array.isArray(json.programs) || !json.programs.length) return null;
  const ok = json.programs.every((p) => p && typeof p.id === 'string' && /^[a-z0-9-]{1,64}$/.test(p.id)
    && pair(p.uni) && pair(p.name) && (p.term === null || pair(p.term))
    && Number.isInteger(p.korean) && p.korean >= 0 && p.korean <= 6
    && (p.fee === null || (Number.isFinite(p.fee) && p.fee >= 0))
    && Array.isArray(p.rounds) && p.rounds.every((r) => Array.isArray(r) && r.length === 2 && r.every((d) => d === null || isDay(d)))
    && isDay(p.checkedAt) && p.source && safeUrl(p.source.url));
  return ok ? json : null;
}
/** 자료 한 줄을 이 쪽 언어의 줄로 */
export function resolve(row, lang) {
  const l = langOf(lang), pick = (o) => tidy(o[l]);
  return { id: row.id, uni: pick(row.uni), name: pick(row.name), term: row.term ? pick(row.term) : '', korean: row.korean, fee: row.fee,
    rounds: row.rounds, checkedAt: row.checkedAt, url: row.source.url };
}
/** 가장 먼저 확인한 날 */
export const oldestOf = (programs) => programs.map((p) => p.checkedAt).filter(isDay).sort()[0] || null;

// ── 그리기: 구울 때(live false)와 쪽이 열린 뒤(live true)가 같은 함수를 쓴다 ──
export const roundsAttr = (rounds) => rounds.map(([a, b]) => `${a || ''}~${b || ''}`).join(' ');
export const parseRounds = (s) => String(s || '').split(/\s+/).filter(Boolean).map((r) => {
  const [a, b] = r.split('~');
  return [isDay(a) ? a : null, isDay(b) ? b : null];
});
/** 표의 마감 칸. 구울 때는 남은 날과 가까운 마감 굵게를 넣지 않는다 */
export function cellHtml(program, lang, now, live = false) {
  const T = TEXT[langOf(lang)], c = cellOf(program, now);
  if (c.kind === 'past') return { cls: 'd gone', html: esc(T.past) };
  if (c.kind === 'stale' || c.kind === 'unknown') return { cls: 'd gone', html: esc(T.stale) };
  const d = c.due;
  const close = d.round ? fill(T.closeN, { n: d.round, date: dayText(d.closes, lang) }) : fill(T.close, { date: dayText(d.closes, lang) });
  let sub = '';
  if (d.state === 'before' && d.opens) sub = fill(T.opens, { date: dayText(d.opens, lang) });
  else if (live) sub = d.toClose === 0 ? T.today : `${T.toClose} ${daysText(d.toClose, lang)}`;
  return { cls: live && d.state === 'open' && d.toClose <= 14 ? 'd now' : 'd', html: `<b>${esc(close)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}` };
}
/** 표 한 줄. 과정 이름은 대학 원문으로 가는 링크다. 휴대폰은 급수 열을 접으므로 과정 이름 아래 작은 글(lv-m)에도 급수 조건을 적는다 */
export function rowHtml(p, lang, now, live = false) {
  const c = cellHtml(p, lang, now, live);
  const name = `<b class="sh-uni">${esc(p.uni)}</b>${p.name ? ` <span class="sh-prog">${esc(p.name)}</span>` : ''}`;
  return `<tr data-id="${esc(p.id)}" data-rounds="${esc(roundsAttr(p.rounds))}" data-checked="${esc(p.checkedAt)}">`
    + `<th scope="row">${safeUrl(p.url) ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${name}</a>` : name}${p.term ? `<small>${esc(p.term)}</small>` : ''}<small class="lv-m">${esc(Number.isInteger(p.korean) && p.korean > 0 ? levelText(p.korean, lang) : TEXT[langOf(lang)].noLevelM)}</small></th>`
    + `<td class="lv">${esc(levelText(p.korean, lang))}</td><td class="r">${esc(feeText(p.fee, lang))}</td>`
    + `<td class="${c.cls}">${c.html}</td></tr>`;
}
/** 접수 줄 오른쪽의 남은 날. 마감 당일은 앞말(마감까지) 없이 「오늘」만 쓴다 */
function countHtml(d, lang) {
  const T = TEXT[langOf(lang)], before = d.state === 'before', n = before ? d.toOpen : d.toClose;
  return `<span class="n">${n === 0 ? '' : `<small>${esc(before ? T.toOpen : T.toClose)}</small>`}${esc(daysText(n, lang))}</span>`;
}
/** 넓은 화면의 흰 판 줄 */
export function duesHtml(list, lang, href) {
  const T = TEXT[langOf(lang)];
  return list.map((p) => {
    const d = p.due, before = d.state === 'before';
    return `<li${before ? ' class="op"' : ''}><a href="${esc(href)}"><span class="u"><b>${esc(p.uni)}</b>${p.name ? ` ${esc(p.name)}` : ''}</span>`
      + `<span class="w">${esc(dueLine(d, lang))}</span>${countHtml(d, lang)}</a></li>`;
  }).join('');
}
/** 휴대폰 첫 화면의 한 줄(가장 가까운 하나) */
export function dueHtml(p, lang) {
  const T = TEXT[langOf(lang)], d = p.due, before = d.state === 'before';
  return `<span class="t"><small>${esc(before ? T.soon : T.next)}</small><b>${esc(p.uni)}${p.name ? ` ${esc(p.name)}` : ''}</b><span class="w">${esc(dueLine(d, lang))}</span></span>`
    + countHtml(d, lang);
}

// ── 앱 열기 핵심 행동(tools/사이트방문/핵심행동목록.json과 같은 쌍) ──
export const APP_ACTIONS = Object.freeze({ '/study-abroad/': 'path_app_open', '/en/study-abroad/': 'path_app_en_open' });
export const actionForPage = (page) => (typeof page === 'string' && Object.prototype.hasOwnProperty.call(APP_ACTIONS, page) ? APP_ACTIONS[page] : null);
export function buildAppOpenPayload(page) {
  const action = actionForPage(page);
  return action ? { 판: 'action-v1', 쪽: page, 행동: action } : null;
}
/** 눌린 요소가 PATH 앱(/path/app/)으로 가는 링크인지 */
export function isAppLink(target) {
  const a = target?.closest?.('a[href]');
  if (!a) return false;
  try {
    const u = new URL(a.getAttribute('href'), 'https://synk.im/');
    return u.hostname === 'synk.im' && u.pathname === '/path/app/';
  } catch {
    return false;
  }
}
/** 행동 한 번을 보낸다(브라우저 값은 시험에서 바꿔 넣을 수 있다). 보냈으면 true. 누른 주소와 개인정보는 보내지 않는다 */
export async function sendAppOpen({
  win = globalThis.window, doc = globalThis.document,
  load = () => import('/assets/v10/visit-count.js?v=37cff7e301e4'),
  send = (url, init) => fetch(url, init),
} = {}) {
  try {
    if (doc.prerendering) return false;
    const { FORM, counting, pageOf } = await load();
    const payload = buildAppOpenPayload(pageOf(win.location.href));
    if (!payload || !counting(win, doc)) return false;
    await send(FORM.action, {
      method: 'POST', mode: 'no-cors', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
      body: new URLSearchParams({ [FORM.record]: JSON.stringify(payload) }),
    });
    return true;
  } catch {
    return false;
  }
}

// ── 쪽에 붙이기 ──
function readRows(tbody) {
  return [...tbody.querySelectorAll('tr[data-id]')].map((tr) => ({
    tr, id: tr.dataset.id, rounds: parseRounds(tr.dataset.rounds), checkedAt: tr.dataset.checked || '',
    uni: tr.querySelector('.sh-uni')?.textContent || '', name: tr.querySelector('.sh-prog')?.textContent || '',
  }));
}

function paint(doc, lang, now, programs, fromFeed) {
  const tbody = doc.getElementById('sh-rows');
  if (tbody && fromFeed) tbody.innerHTML = sortRows(programs, now).map((p) => rowHtml(p, lang, now, true)).join('');
  else if (tbody) {
    for (const p of sortRows(programs, now)) {
      const td = p.tr.lastElementChild, c = cellHtml(p, lang, now, true);
      if (td) { td.className = c.cls; td.innerHTML = c.html; }
      tbody.appendChild(p.tr); // 구운 뒤에 지난 접수는 아래로 내려간다
    }
  }
  const T = TEXT[lang], oldest = oldestOf(programs);
  // 열 머리: 구운 글은 「원서 마감」이고, 지금 날짜로 다시 그린 뒤에는 「다음 접수 마감」이라 부른다
  const head = tbody?.closest?.('table')?.querySelector?.('thead th:last-child');
  if (head) head.textContent = T.next;
  const asof = doc.getElementById('sh-asof');
  if (asof && fromFeed && oldest) asof.textContent = fill(T.date, { date: dayText(oldest, lang, true) });
  const near = pickDues(programs, now);
  const box = doc.getElementById('sh-dues'), list = doc.getElementById('sh-due-list');
  if (box && list) {
    const href = box.querySelector('.more')?.getAttribute('href') || '/path/app/';
    list.innerHTML = near.length ? duesHtml(near, lang, href) : `<li><a class="none" href="#proof">${esc(T.none)}</a></li>`;
    const title = doc.getElementById('sh-dues-t'), ck = doc.getElementById('sh-checked');
    if (title) title.textContent = T.h;
    if (ck) ck.textContent = oldest ? fill(T.checked, { date: dayText(oldest, lang) }) : '';
    box.hidden = false;
  }
  const one = doc.getElementById('sh-due');
  if (one) {
    if (!one.dataset.app) one.dataset.app = one.getAttribute('href') || '/path/app/';
    one.innerHTML = near.length ? dueHtml(near[0], lang) : `<span class="t"><span class="w">${esc(T.none)}</span></span>`;
    one.setAttribute('href', near.length ? one.dataset.app : '#proof');
    one.hidden = false;
  }
}

async function loadFeed(fetchFn) {
  try {
    const res = await fetchFn(FEED_URL, { cache: 'no-cache', credentials: 'omit' });
    return res.ok ? readFeed(await res.json()) : null;
  } catch {
    return null;
  }
}

/** 과정 표와 접수 줄을 지금 날짜로 고치고, 자료를 받으면 지금 값으로 다시 그린다 */
export async function start({ doc = globalThis.document, win = globalThis.window, now = () => new Date(), fetchFn = (u, o) => fetch(u, o) } = {}) {
  const lang = langOf(doc.documentElement.lang);
  const tbody = doc.getElementById('sh-rows');
  const baked = tbody ? readRows(tbody) : [];
  // 마지막으로 그린 과정과 그때의 한국 날짜. 탭을 열어 둔 채 날이 바뀌면 돌아왔을 때와 1분마다 다시 그린다(지난 마감이 「오늘」로 남지 않게)
  let last = null, day = null;
  const draw = (programs, fromFeed) => { const at = now(); last = { programs, fromFeed }; day = kstDay(at); paint(doc, lang, at, programs, fromFeed); };
  const again = () => { if (last && kstDay(now()) !== day) draw(last.programs, last.fromFeed); };
  doc.addEventListener?.('visibilitychange', () => { if (doc.visibilityState !== 'hidden') again(); });
  win?.addEventListener?.('pageshow', again);
  win?.setInterval?.(again, 60000);
  if (baked.length) draw(baked, false);
  const feed = await loadFeed(fetchFn);
  if (feed) { draw(feed.programs.map((r) => resolve(r, lang)), true); return 'feed'; }
  if (!baked.length && tbody) {
    const fail = doc.getElementById('sh-fail');
    if (fail) { fail.textContent = TEXT[lang].fail; fail.hidden = false; }
  }
  return baked.length ? 'baked' : 'none';
}

/** 연습 장면: 손을 올리거나 초점이 가면 큰 사진과 글을 그 장면으로 바꾼다(누르면 링크대로 새 창에서 열린다) */
export function practice(doc = globalThis.document) {
  const root = doc.getElementById('practice');
  if (!root) return;
  const links = [...root.querySelectorAll('[data-sh-scene]')];
  const shots = [...root.querySelectorAll('.sh-stage img')];
  const panes = [...root.querySelectorAll('.sh-scene')];
  const stage = root.querySelector('.sh-stage');
  if (!links.length || links.length !== shots.length || links.length !== panes.length) return;
  let cur = 0;
  const show = (i) => {
    if (i === cur || !links[i]) return;
    cur = i;
    shots.forEach((im, j) => im.classList.toggle('on', j === i));
    panes.forEach((p, j) => { p.hidden = j !== i; });
    links.forEach((a, j) => a.classList.toggle('on', j === i));
    if (stage) stage.setAttribute('href', links[i].getAttribute('href'));
  };
  const pick = (e) => { const a = e.target.closest?.('[data-sh-scene]'); if (a) show(Number(a.dataset.shScene)); };
  root.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') pick(e); });
  root.addEventListener('focusin', pick);
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  start().catch(() => {});
  practice();
  document.addEventListener('click', (e) => { if (isAppLink(e.target)) sendAppOpen(); });
  // 가운데 버튼으로 새 탭을 열면 click이 아니라 auxclick이 온다(오른쪽 버튼은 세지 않는다)
  document.addEventListener('auxclick', (e) => { if (e.button === 1 && isAppLink(e.target)) sendAppOpen(); });
}
