// 7일 AI 숙제의 계산과 기기 저장(장 261214-ACADEMY-seven-day-ai-homework).
// 날 수, 줄어든 시간, 달력 링크와 .ics를 만든다. 화면 밖(시험)에서도 돌도록 DOM을 쓰지 않는다.
// 손님이 적은 시간과 고른 길은 이 기기에만 둔다. 서버로 보내는 것은 core-action.mjs의 행동 이름뿐이다.

export const PAGE = '/shift/ai-homework/';
export const DAYS = 7;
export const STORE_KEY = 'synk-ai-homework-v1';

// 「내 일 하나」(experiences/ai-one-task/data.mjs)의 일 이름. 완료 화면이 ?role=&task=로 넘긴다.
// tests/ai-homework-core.test.mjs가 원본과 같은지 대조한다.
export const ROLE_IDS = Object.freeze(['office', 'shop', 'student', 'teacher']);
export const TASK_TITLES = Object.freeze({
  report: '보고서 첫 초안',
  minutes: '회의 메모를 회의록으로',
  email: '보낼 메일 다듬기',
  table: '흩어진 메모를 표로',
  reply: '자주 오는 문의 답장',
  promo: '가게 홍보 글',
  adCopy: '받은 광고 영상의 업로드 문구',
  notice: '가정통신문',
  script: '내 메모로 발표 대본',
});

/* ── 날짜와 날 수 ─────────────────────────────────────────── */
const pad = (n) => String(n).padStart(2, '0');
const KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 이 기기 시계로 본 오늘(YYYY-MM-DD) */
export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 시작일 값이 실제 날짜 꼴이면 그대로, 아니면 null */
export function parseStart(v) {
  if (typeof v !== 'string') return null;
  const m = KEY.exec(v);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 2000 || y > 2999) return null;
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return v;
}

const dayIndex = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
};

/** 시작일부터 센 날(시작일이 1). 시작 전이면 0 이하, 8일째부터는 8 이상 */
export function rawDay(start, today) {
  return dayIndex(today) - dayIndex(start) + 1;
}

/** 오늘 열 날. 시작일이 아직 오지 않았으면 1, 8일째부터는 언제 열어도 7 */
export function dayOf(start, today) {
  return Math.min(DAYS, Math.max(1, rawDay(start, today)));
}

/** 주소에 s가 있으면 그 값만 본다(날짜 꼴이 아니면 시작 쪽). s가 없을 때만 이 기기에 적어 둔 시작일을 쓰고, 그것도 없으면 null(시작 쪽) */
export function resolveStart(param, stored) {
  const fromUrl = parseStart(param);
  if (fromUrl) return { start: fromUrl, from: 'url' };
  if (param !== null && param !== undefined) return { start: null, from: null };
  const fromStore = parseStart(stored);
  if (fromStore) return { start: fromStore, from: 'store' };
  return { start: null, from: null };
}

/** 지난 숙제 링크로 열 수 있는 날. 오늘 날보다 앞 날만 */
export function pastDays(current) {
  return Array.from({ length: Math.max(0, current - 1) }, (_, i) => i + 1);
}

/**
 * 어느 쪽을 그릴지 정한다.
 * search: location.search, stored: 이 기기의 시작일, today: 오늘 날짜 열쇠.
 * 돌려줌: { name: 'start' } 또는 { name: 'day', start, current, view, from }.
 * view는 「지난 숙제」로 고른 앞 날(d)이고, 오늘 날보다 뒤 날이나 꼴이 틀린 d는 오늘 날로 연다.
 */
export function pageFor(search, stored, today) {
  const q = new URLSearchParams(search || '');
  const { start, from } = resolveStart(q.get('s'), stored);
  if (!start) return { name: 'start' };
  // 앱 안에서 복사해 온 주소(시작일 없는 cal=1)는 이 기기에 하던 과정이 있어도 새로 시작하는 쪽을 연다
  if (q.get('cal') === '1' && from === 'store') return { name: 'start', anew: true };
  // 1일째 쪽의 「달력에 7일 알림 넣기」는 시작일을 지닌 채 시작 쪽을 다시 연다
  if (q.get('cal') === '1') return { name: 'start', start };
  const current = dayOf(start, today);
  const asked = /^[1-7]$/.test(q.get('d') || '') ? Number(q.get('d')) : null;
  const view = asked && asked < current ? asked : current;
  // over: 7일째 다음 날부터. 주소 없이 이 기기 기록만으로 온 끝난 과정은 시작 쪽에서 새로 연다
  return { name: 'day', start, current, view, from, over: rawDay(start, today) > DAYS };
}

/* ── 숫자 받기와 줄어든 시간 ──────────────────────────────── */
export const LIMITS = Object.freeze({
  minutes: { min: 0.5, max: 600, half: true },
  perWeek: { min: 1, max: 70 },
  run: { min: 0, max: 600, half: true },
  fix: { min: 0, max: 600, half: true },
  hourly: { min: 1000, max: 1000000 },
});

/** 실제로 써 본 기록은 일곱 칸까지. 세 칸부터 평균을 믿어 볼 만하다(책 『내 가게에 맞춘 무료 AI』 10장과 같은 셈) */
export const RUNS = Object.freeze({ max: 7, enough: 3 });

/** 손님이 친 숫자를 수로. 쉼표, 띄어쓰기, 전각 숫자를 받아 준다. half면 0.5분 단위까지. 범위 밖이나 숫자가 아니면 null */
export function parseNumber(v, { min = 0, max = 600, half = false } = {}) {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[\s,]/g, '').replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  if (!(half ? /^\d+(\.[05])?$/ : /^\d+$/).test(s)) return null;
  const n = Number(s);
  if (!Number.isSafeInteger(n * 2) || n < min || n > max) return null;
  return n;
}

/** 써 본 기록의 평균. 한 칸도 없으면 null */
export function averageRuns(runs) {
  if (!Array.isArray(runs) || !runs.length) return null;
  const sum = (k) => runs.reduce((a, r) => a + r[k], 0);
  return { n: runs.length, run: sum('run') / runs.length, fix: sum('fix') / runs.length };
}

/** 일주일에 줄어든 분 = (전에 걸리던 시간 − (돌린 시간 + 고치고 확인한 시간)의 평균) × 일주일 횟수, 분 단위로 반올림. 하나라도 비면 null */
export function weeklySaved({ before, runs, perWeek } = {}) {
  if (!Number.isFinite(before) || !Number.isInteger(perWeek) || !Array.isArray(runs) || !runs.length) return null;
  // 0.5분 단위라 합까지는 정확하다. 마지막에 한 번만 나눈다
  const saved = runs.reduce((a, r) => a + before - r.run - r.fix, 0);
  return Math.round((saved * perWeek) / runs.length) + 0; // -0은 0으로
}

/** 절감 구간: 0 이하는 줄지 않음, 30분 미만, 30분 이상 */
export function bandOf(weekly) {
  if (!Number.isInteger(weekly)) return null;
  if (weekly <= 0) return 'none';
  return weekly < 30 ? 'under30' : '30plus';
}

/** 한 달을 네 주로 친 분(책 10장과 같은 셈). 줄지 않았으면 0 */
export function monthlyMinutes(weekly) {
  return Number.isInteger(weekly) && weekly > 0 ? weekly * 4 : 0;
}

/** 한 시간의 값을 적었을 때 한 달에 아낀 돈(100원 단위). 적지 않았거나 줄지 않았으면 null */
export function monthlyWon(weekly, hourly) {
  if (!(Number.isInteger(weekly) && weekly > 0) || !(Number.isInteger(hourly) && hourly > 0)) return null;
  return Math.round(((weekly * 4) / 60) * hourly / 100) * 100;
}

/** 7일 기록 카드에 들어갈 값 한 벌 */
export function summary(t) {
  const weekly = weeklySaved(t);
  if (weekly === null) return null;
  return {
    weekly,
    band: bandOf(weekly),
    monthly: monthlyMinutes(weekly),
    won: monthlyWon(weekly, t.hourly ?? null),
    average: averageRuns(t.runs),
  };
}

/** 한 번 걸린 시간처럼 손님이 0.5분까지 적는 값: 소수 한 자리까지 「1.5분」, 한 시간부터는 「1시간 0.5분」 */
export function formatShort(m) {
  const n = Math.round(m * 10);
  const h = Math.floor(n / 600);
  const r = (n % 600) / 10;
  if (!h) return `${r}분`;
  return r ? `${h}시간 ${r}분` : `${h}시간`;
}

export function formatMinutes(m) {
  const n = Math.abs(Math.round(m));
  if (n < 60) return `${n}분`;
  const h = Math.floor(n / 60);
  const r = n % 60;
  return r ? `${h}시간 ${r}분` : `${h}시간`;
}

export const formatWon = (n) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}원`;

/* ── 달력 알림 ───────────────────────────────────────────── */
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const parseTime = (v) => (typeof v === 'string' && TIME.test(v) ? v : null);

/** 고를 수 있는 알림 시각: 오전 6시부터 밤 10시까지 30분마다 */
export function timeOptions() {
  const out = [];
  for (let m = 6 * 60; m <= 22 * 60; m += 30) out.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  return out;
}

/** 「오전 9:00」 꼴 */
export function timeLabel(time) {
  const [h, m] = time.split(':').map(Number);
  const half = h < 12 ? '오전' : '오후';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${half} ${h12}:${pad(m)}`;
}

/** 알림을 넣는 날 정하기: 일정은 늘 오늘부터 넣고, 고른 시각이 오늘 이미 지났으면 1일 쪽을 바로 연다 */
export function calendarPlan(now, time) {
  const [h, m] = time.split(':').map(Number);
  return { start: dateKey(now), passed: now.getHours() * 60 + now.getMinutes() >= h * 60 + m };
}

/** 알림 속 주소: 과정 주소 하나와 시작일만 */
export function courseUrl(base, start) {
  const u = new URL(PAGE, base);
  u.search = '';
  u.hash = '';
  u.searchParams.set('s', start);
  return u.href;
}

// 「20261217T090000」 꼴의 그 지역 시각(시간대 없이 뜨는 시각)
function local(start, time, plus = 0) {
  const [y, mo, d] = start.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d, h, mi + plus));
  return `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00`;
}
const utc = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

export const RRULE = 'RRULE:FREQ=DAILY;COUNT=7';
export const EVENT_MINUTES = 15;

/** Google 캘린더 일정 추가 링크: 그 시각에 시작하는 15분 일정, 매일 반복 7회. 알림 시각은 그 사람의 기본 알림 설정을 따른다 */
export function googleCalendarUrl({ start, time, title, details, tz }) {
  const u = new URL('https://calendar.google.com/calendar/render');
  u.searchParams.set('action', 'TEMPLATE');
  u.searchParams.set('text', title);
  u.searchParams.set('dates', `${local(start, time)}/${local(start, time, EVENT_MINUTES)}`);
  u.searchParams.set('details', details);
  u.searchParams.set('recur', RRULE);
  if (typeof tz === 'string' && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$/.test(tz)) u.searchParams.set('ctz', tz);
  return u.href;
}

const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// 한 줄을 75바이트마다 접는다(RFC 5545 3.1). 이어지는 줄은 빈칸 하나로 시작한다.
function fold(line) {
  const enc = new TextEncoder();
  const parts = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > (parts.length ? 74 : 75)) { parts.push(cur); cur = ''; bytes = 0; }
    cur += ch;
    bytes += b;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

/** 아이폰과 그 밖의 달력용 .ics: 매일 7회, 일정 시작 때 울리는 알림 하나 */
export function buildIcs({ start, time, title, description, url, now = new Date() }) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SYNK//AI Homework 7 Days//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:ai-homework-${start}-${time.replace(':', '')}@synk.im`,
    `DTSTAMP:${utc(now)}`,
    `DTSTART:${local(start, time)}`,
    `DTEND:${local(start, time, EVENT_MINUTES)}`,
    RRULE,
    `SUMMARY:${icsText(title)}`,
    `DESCRIPTION:${icsText(description)}`,
    `URL:${url}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsText(title)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** 인스타그램, 카카오톡처럼 .ics를 받지 못하는 앱 안 브라우저인지. 브라우저 이름 문자열로만 가린다 */
export function inAppBrowser(ua = '') {
  return /Instagram|KAKAOTALK|FBAN|FBAV|FB_IAB|FBIOS|\bLine\/|NAVER\(inapp|DaumApps|Barcelona|BytedanceWebview|musical_ly/i.test(String(ua));
}

export const isIOS = (ua = '') => /iPhone|iPad|iPod/.test(String(ua));

/* ── 입구에서 넘어온 일 ───────────────────────────────────── */
/** ?role=&task=에서 아는 일이면 그 이름을, 없거나 모르는 값이면 null */
export function taskFromSearch(search) {
  const q = new URLSearchParams(search || '');
  const task = q.get('task');
  if (!task || !Object.hasOwn(TASK_TITLES, task)) return null;
  const role = q.get('role');
  return { task, role: ROLE_IDS.includes(role) ? role : null, title: TASK_TITLES[task] };
}

/** 일 이름이 「내 일 하나」의 일과 같으면 그 열쇠를 돌려준다. 손님이 직접 적은 이름은 null이라 주소에 실리지 않는다 */
export function entryOf(title) {
  const task = Object.keys(TASK_TITLES).find((k) => TASK_TITLES[k] === title);
  return task ? { task, role: null, title } : null;
}

/** 달력 단추가 있는 시작 쪽 주소. 앱 안에서 복사해 다른 브라우저로 옮길 때 쓴다. 하던 과정의 달력 넣기(keep)면 그 시작일을, 들고 온 일이 있으면 그 열쇠를 지닌다 */
export function startUrl(base, { keep = null, entry = null } = {}) {
  const u = new URL(PAGE, base);
  u.search = '';
  u.hash = '';
  if (keep) u.searchParams.set('s', keep);
  u.searchParams.set('cal', '1');
  if (entry?.role) u.searchParams.set('role', entry.role);
  if (entry) u.searchParams.set('task', entry.task);
  return u.href;
}

/** 4일의 홍보 글용 요청문을 쓸 일인가. 「홍보 글」, 「홍보 문구 쓰기」처럼 글을 쓰는 일로 끝날 때만이고 「홍보비 정산」은 아니다. 일 이름을 비워 둔 사람에게도 홍보 글용을 보인다 */
export const isPromoTask = (task) => !task || /홍보\s*(용\s*)?(글|문구|게시글|게시물|포스팅)\s*(쓰기|짓기|작성|작성하기|만들기|올리기|초안|초안 쓰기)?$/.test(task.trim());

/* ── 이 기기에 두는 것 ───────────────────────────────────── */
export const PATHS = Object.freeze(['scheduled', 'calendar']);
export const ANSWERS = Object.freeze(['applied', 'not_yet']);
export const BANDS = Object.freeze(['none', 'under30', '30plus']);

export function fresh() {
  return { v: 1, s: null, time: null, task: '', done: [], d1: {}, runs: [], half: {}, path: null, answer: null, band: null };
}

const num = (v, lim) => (Number.isInteger(lim.half ? v * 2 : v) && typeof v === 'number' && v >= lim.min && v <= lim.max ? v : undefined);
const pick = (o, fields) => {
  const out = {};
  for (const [k, lim] of fields) { const v = num(o?.[k], lim); if (v !== undefined) out[k] = v; }
  return out;
};

// 써 본 기록 한 칸은 돌린 시간과 고친 시간이 다 있어야 한다. 12-22 앞 판은 4일에 한 번 잰 값(d4)만 두었으니 첫 칸으로 옮긴다
function runsOf(raw) {
  const list = Array.isArray(raw.runs) ? raw.runs : [raw.d4];
  return list.map((r) => pick(r, [['run', LIMITS.run], ['fix', LIMITS.fix]])).filter((r) => 'run' in r && 'fix' in r).slice(0, RUNS.max);
}

// 앞 판은 4일에 한쪽만 적어도 받았다. 한 칸이 되지 못한 그 값은 4일과 7일의 빈 칸에 미리 채워 준다
function halfOf(raw, runs) {
  if (runs.length) return {};
  const half = pick(raw.half ?? raw.d4, [['run', LIMITS.run], ['fix', LIMITS.fix]]);
  return Object.keys(half).length === 1 ? half : {};
}

/** 저장된 값을 꼴대로 거른다. 틀린 칸은 버린다 */
export function normalize(raw) {
  const s = fresh();
  if (!raw || typeof raw !== 'object') return s;
  s.s = parseStart(raw.s);
  s.time = parseTime(raw.time);
  s.task = typeof raw.task === 'string' ? raw.task.slice(0, 80) : '';
  s.done = Array.isArray(raw.done) ? [...new Set(raw.done.filter((n) => Number.isInteger(n) && n >= 1 && n <= DAYS))].sort((a, b) => a - b) : [];
  s.d1 = pick(raw.d1, [['perWeek', LIMITS.perWeek], ['minutes', LIMITS.minutes], ['hourly', LIMITS.hourly]]);
  s.runs = runsOf(raw);
  s.half = halfOf(raw, s.runs);
  s.path = PATHS.includes(raw.path) ? raw.path : null;
  s.answer = ANSWERS.includes(raw.answer) ? raw.answer : null;
  s.band = BANDS.includes(raw.band) ? raw.band : null;
  return s;
}

/**
 * 저장이 막힌 브라우저(사생활 보호 창 등)에서도 던지지 않는다. ok가 false면 쪽을 연 동안만 기억한다.
 * key 한 칸에는 지금 과정을, `key:시작일` 칸에는 다른 시작일의 주소를 열어 잠시 비켜 둔 과정을 둔다.
 * 손님이 비우고 새로 시작한 과정은 기록을 남기지 않고 비웠다는 표시(gone)만 둔다. 옛 알림이나 열어 둔 옛 탭이 그 과정을 되살리지 않게 한다.
 * 달력 알림은 날마다 새 탭을 여니, 쓸 때는 늘 저장소의 최신 기록을 다시 읽어 그 위에 고친다(edit).
 */
export function makeStore(getStorage, key = STORE_KEY) {
  let ls = null;
  let ok = true;
  const mem = new Map();
  try {
    ls = getStorage();
    ls.setItem(`${key}:t`, '1');
    ls.removeItem(`${key}:t`);
  } catch { ok = false; ls = null; }
  const read = (k) => {
    try { return JSON.parse((!ok && mem.has(k) ? mem.get(k) : ls?.getItem(k)) ?? null); } catch { return null; }
  };
  const write = (k, state) => {
    mem.set(k, JSON.stringify(state));
    if (!ok) return;
    try { ls.setItem(k, mem.get(k)); } catch { ok = false; }
  };
  const drop = (k) => {
    mem.set(k, 'null');
    if (!ok) return; // 앞선 저장이 막혔으면 기기에 남은 사본이 마지막 기록이다. 지우지 않는다
    try { ls.removeItem(k); } catch { /* 지우지 못하면 둔다 */ }
  };
  const aside = (start) => `${key}:${start}`;
  const load = () => normalize(read(key));
  const save = (state) => write(key, state);
  /** 그 시작일의 기록. 지금 과정이거나 비켜 둔 과정이면 돌려주고, 이 기기에 없으면 null */
  const course = (start) => {
    if (!start) return null;
    const now = load();
    if (now.s === start) return now;
    const kept = normalize(read(aside(start)));
    return kept.s === start ? kept : null;
  };
  /** 손님이 비우고 새로 시작한 과정의 시작일인지 */
  const gone = (start) => load().s !== start && read(aside(start))?.gone === true;
  return {
    // 처음 시험 저장은 됐어도 본 저장이 다 차서 막히면 그때부터 쪽을 연 동안만 기억한다
    get ok() { return ok; },
    load,
    save,
    course,
    gone,
    /** 그 시작일의 과정만 비우고 아직 시작하지 않은 새 과정(일 이름만)을 둔다. 지금 과정이 다른 것이면 지우지 않고 비켜 둔다 */
    clear(start, task = '') {
      const now = load();
      if (now.s && now.s !== start) write(aside(now.s), now);
      write(aside(start), { gone: true });
      save({ ...fresh(), task });
    },
    /** 그 시작일의 과정을 지금 과정으로 연다. 하던 다른 과정은 지우지 않고 비켜 둔다 */
    open(start) {
      const now = load();
      if (now.s === start) return now;
      const next = course(start) || { ...(now.s ? fresh() : now), s: start };
      if (now.s) write(aside(now.s), now);
      save(next);
      drop(aside(start));
      return next;
    },
    /** state와 같은 과정의 최신 기록에 change를 얹어 저장하고 돌려준다. 다른 탭에서 적은 칸은 그대로 남는다 */
    edit(state, change) {
      if (gone(state.s)) return change(state); // 다른 탭에서 비운 과정은 되살리지 않는다
      const now = load();
      const next = change(course(state.s) || state);
      write(!now.s || now.s === state.s ? key : aside(state.s), next);
      return next;
    },
  };
}

/** 1일에 적은 것과 4일부터 써 본 기록 */
export function timesOf(state) {
  return { before: state.d1.minutes, perWeek: state.d1.perWeek, runs: state.runs, hourly: state.d1.hourly ?? null };
}

/**
 * 1일의 횟수와 시간, 한 시간의 값 가운데 바꾼 칸(put)만 고친다. 값이 undefined면 그 칸을 비운다.
 * 계산한 절감 구간이 달라지면 앞 계산을 보고 고른 구간은 비워 다시 고르게 한다
 */
export function setTimes(state, put) {
  const d1 = Object.fromEntries(Object.entries({ ...state.d1, ...put }).filter(([, v]) => v !== undefined));
  const next = { ...state, d1 };
  const calc = (s) => bandOf(weeklySaved(timesOf(s)));
  return calc(next) === calc(state) ? next : { ...next, band: null };
}

/** 써 본 기록 한 칸을 보태거나(add) 지운다(drop). 평균이 바뀌니 골라 둔 절감 구간은 다시 고르게 비운다 */
export const addRun = (state, { run, fix }) => (state.runs.length >= RUNS.max ? state : { ...state, runs: [...state.runs, { run, fix }], half: {}, band: null });
export const dropRun = (state, i) => ({ ...state, runs: state.runs.filter((_, k) => k !== i), band: null });
/** 화면에 보이던 목록(shown)에서 i번째를 지울 때 최신 기록(runs)의 자리. 다른 탭에서 이미 지워 같은 시간의 줄이 화면보다 적으면 -1(남은 줄을 지우지 않는다) */
export const findRun = (runs, shown, i) => {
  const same = (r) => r && r.run === shown[i].run && r.fix === shown[i].fix;
  if (runs.filter(same).length < shown.filter(same).length) return -1;
  return same(runs[i]) ? i : runs.findLastIndex(same);
};

export const timesComplete = (state) => weeklySaved(timesOf(state)) !== null;

export const markDone = (state, n) => ({ ...state, done: [...new Set([...state.done, n])].sort((a, b) => a - b) });

/**
 * 7일째 쪽에서 지금 물을 것.
 * path: 6일의 길이 없음 → times: 1일의 시간과 횟수나 써 본 기록이 없음 → ask: 썼는지 → not_yet: 아직이에요 → band: 구간 확인 → card.
 */
export function day7Step(state) {
  if (!state.path) return 'path';
  if (!timesComplete(state)) return 'times';
  if (!state.answer) return 'ask';
  if (state.answer === 'not_yet') return 'not_yet';
  return state.band ? 'card' : 'band';
}
