// 내 일 하나, AI로 줄여 보기: 화면 없이 시험할 수 있는 규칙만 모은 곳.
// 요청문 채우기, 손님이 잰 시간 셈, 이 기기에 쌓는 기록(막혀도 쓸 수 있게)을 맡는다.

import { ROLES, TASKS } from './data.mjs?v=4';

export const STORE_KEY = 'synk.aiOneTask.v1';
export const MAX_MINUTES = 600;
const MAX_RUNS = 300;
const MAX_FIELD = 4000;

const pad = (n) => String(n).padStart(2, '0');

/** 기기의 현지 날짜를 'YYYY-MM-DD'로 */
export function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
const dayNumber = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
};
export function addDays(key, n) {
  const t = new Date((dayNumber(key) + n) * 86400000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export const roleById = (id) => ROLES.find((r) => r.id === id) || null;
export const tasksFor = (roleId) => (roleById(roleId)?.tasks || []).map((id) => ({ id, ...TASKS[id] }));

const ownTask = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(TASKS, id);

/**
 * 주소로 바로 여는 일: ?role=shop&task=adCopy. 그 직업에 있는 일이면 { role, task }, 직업만 맞으면 { role, task: null },
 * 직업 없이 일만 적었으면 그 일을 시험한 직업으로 연다. 모르는 값(constructor 같은 이름 포함)은 버리고 null(첫 화면).
 */
export function pickFromSearch(search = '') {
  let p;
  try { p = new URLSearchParams(typeof search === 'string' ? search : ''); } catch { return null; }
  const role = roleById(p.get('role'));
  const task = ownTask(p.get('task')) ? p.get('task') : null;
  if (role && task && role.tasks.includes(task)) return { role: role.id, task };
  if (role) return { role: role.id, task: null };
  if (!p.get('role') && task && roleById(TASKS[task].triedRole)?.tasks.includes(task)) return { role: TASKS[task].triedRole, task };
  return null;
}

/** 그 직업에 맞는 예시 빈칸(입력칸의 흐린 안내 글로 쓴다) */
export function examplesFor(taskId, roleId) {
  const task = TASKS[taskId];
  const own = task.examples?.[roleId] || {};
  return Object.fromEntries(task.fields.map((f) => [f.key, own[f.key] ?? f.example]));
}

const clean = (v) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim().slice(0, MAX_FIELD);

/**
 * 요청문 채우기. parts는 미리 보기용 조각(빈칸 자리는 field 이름을 단다),
 * text는 복사할 글, missing은 아직 비어 있는 칸의 key.
 */
export function fillPrompt(taskId, values = {}) {
  const task = TASKS[taskId];
  if (!task) throw new Error(`없는 일: ${taskId}`);
  const labels = Object.fromEntries(task.fields.map((f) => [f.key, f.label]));
  const parts = [];
  const missing = [];
  const re = /\{(\w+)\}/g;
  let last = 0;
  let m;
  while ((m = re.exec(task.template))) {
    if (m.index > last) parts.push({ text: task.template.slice(last, m.index) });
    const key = m[1];
    const v = clean(values[key]);
    if (v) parts.push({ text: v, field: key });
    else {
      parts.push({ text: labels[key], field: key, empty: true });
      if (!missing.includes(key)) missing.push(key);
    }
    last = re.lastIndex;
  }
  if (last < task.template.length) parts.push({ text: task.template.slice(last) });
  return { parts, text: parts.map((p) => p.text).join(''), missing };
}

/** '35', '35분', ' 1 20 ' 같은 손 입력을 분으로. 쓸 수 없으면 null */
export function parseMinutes(input) {
  const s = String(input ?? '').replace(/분/g, '').trim();
  if (!/^\d{1,4}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= MAX_MINUTES ? n : null;
}

/** 평소 시간과 AI로 걸린 시간 → 줄었는지, 몇 분, 몇 퍼센트 */
export function compare(before, after) {
  const diff = before - after;
  const kind = diff > 0 ? 'saved' : diff === 0 ? 'same' : 'more';
  return { kind, diff: Math.abs(diff), pct: Math.round((Math.abs(diff) / before) * 100) };
}

/** 분을 읽기 좋게: 45 → '45분', 80 → '1시간 20분', 120 → '2시간' */
export function formatMinutes(n) {
  const a = Math.abs(Math.round(n));
  const h = Math.floor(a / 60);
  const m = a % 60;
  if (!h) return `${m}분`;
  return m ? `${h}시간 ${m}분` : `${h}시간`;
}

/* 사장님이 /ai/owners/sheet/에 적어 둔 「우리 가게 한 장」. 같은 기기에 있으면 가게 이야기를 다시 묻지 않는다(docs/가게한장.md).
 * 공개 사본은 이 폴더 밖의 파일을 싣지 못해, 저장된 글만 읽는다. 저장 이름과 꼴은 그 화면의 store.mjs가 정한다. */
const lines = (...rows) => rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');
/** 한 줄 칸에 줄을 나눠 적은 글을 그대로 넣으면 줄과 줄의 낱말이 붙는다. 쉼표로 잇고, 문장이 끝난 줄은 띄어 쓰기만 한다 */
const oneLine = (v) => clean(v).split('\n').map((x) => x.trim()).filter(Boolean).reduce((a, b) => (a ? `${a}${/[.,!?]$/.test(a) ? '' : ','} ${b}` : b), '');
const FROM_SHEET = {
  reply: { shop: (s) => [s.name, s.line || s.type].filter(Boolean).join(', '), facts: (s) => lines(['파는 것', s.goods], ['값', s.price], ['운영 조건', s.terms]) },
  promo: { voice: (s) => s.tone },
  adCopy: { avoid: (s) => s.avoid, voice: (s) => s.tone },
};
export function fromSheet(taskId, getStorage) {
  try {
    const raw = JSON.parse(getStorage().getItem('synk_shop_sheet_v1'));
    if (raw?.v !== 1 || !ownTask(taskId)) return {};
    const long = new Set(TASKS[taskId].fields.filter((f) => f.long).map((f) => f.key));
    return Object.fromEntries(Object.entries(FROM_SHEET[taskId] || {}).map(([k, pick]) => [k, (long.has(k) ? clean : oneLine)(pick(raw.sheet))]).filter(([, v]) => v));
  } catch { return {}; }
}
/** 이 실습에 적은 글만. 한 장에서 옮겨 와 손대지 않은 칸까지 저장하면, 한 장을 고치거나 지운 뒤에도 옛 글이 나온다 */
export const ownValues = (values, took = {}) => Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== took[k]));

export function emptyState() {
  return { v: 1, runs: [], kept: {}, last: null };
}

function cleanState(raw) {
  const s = emptyState();
  if (!raw || typeof raw !== 'object') return s;
  if (Array.isArray(raw.runs)) {
    s.runs = raw.runs.filter((r) => r && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && TASKS[r.task]
      && parseMinutes(r.before) === r.before && parseMinutes(r.after) === r.after).slice(-MAX_RUNS);
  }
  if (raw.kept && typeof raw.kept === 'object') {
    for (const [task, vals] of Object.entries(raw.kept)) {
      if (!TASKS[task] || !vals || typeof vals !== 'object') continue;
      const keepKeys = TASKS[task].fields.filter((f) => f.keep).map((f) => f.key);
      const kept = Object.fromEntries(keepKeys.filter((k) => typeof vals[k] === 'string' && vals[k].trim()).map((k) => [k, clean(vals[k])]));
      if (Object.keys(kept).length) s.kept[task] = kept;
    }
  }
  if (raw.last && roleById(raw.last.role) && TASKS[raw.last.task]) s.last = { role: raw.last.role, task: raw.last.task };
  const d = cleanDraft(raw.draft);
  if (d) s.draft = d;
  return s;
}

function cleanDraft(d) {
  if (!d || typeof d !== 'object' || !roleById(d.role) || !TASKS[d.task]) return null;
  const keys = TASKS[d.task].fields.map((f) => f.key);
  const values = {};
  for (const k of keys) if (typeof d.values?.[k] === 'string' && d.values[k]) values[k] = d.values[k].slice(0, MAX_FIELD);
  const out = { role: d.role, task: d.task, values };
  if (Number.isFinite(d.copiedAt) && d.copiedAt > 0) out.copiedAt = d.copiedAt;
  return out;
}

/**
 * 하던 일. 손님이 요청문을 복사해 ChatGPT 앱으로 갔다 돌아오면 휴대폰이 이 쪽을 새로 열 때가 많다.
 * 그때 고른 일과 채운 칸, 복사한 시각을 되살린다. 오늘 한 번을 적으면 지운다.
 */
export function setDraft(state, draft) {
  const s = cleanState(state);
  const d = cleanDraft(draft);
  if (d) s.draft = d; else delete s.draft;
  return s;
}

/**
 * 일을 연다. 같은 일을 이어 열면 복사한 시각을 살린다.
 * hold(주소로 바로 연 때)이고 저장된 초안이 다른 일이면, 손님이 이 일에서 실제로 적기 전까지 그 초안을 덮지 않는다.
 * 돌려주는 draft는 화면이 쓰는 이번 일의 칸이고, state는 저장할 기록이다(hold면 그대로).
 */
export function openTaskState(state, { role, task, values } = {}, { hold = false } = {}) {
  const s = cleanState(state);
  const same = Boolean(s.draft && s.draft.task === task && s.draft.role === role);
  const draft = cleanDraft({ role, task, values: { ...(s.kept[task] || {}), ...(values || {}) }, copiedAt: same ? s.draft.copiedAt : undefined });
  if (!draft) return { state: s, draft: null, held: false };
  if (hold && s.draft && !same) return { state: s, draft, held: true };
  return { state: setDraft(s, draft), draft, held: false };
}

/** 복사한 뒤 지난 분(돌아와서 「AI로는 몇 분」을 넣을 때 참고로 보인다). 0분이나 열 시간 넘으면 null */
export function minutesSince(copiedAt, now) {
  if (!Number.isFinite(copiedAt)) return null;
  const m = Math.floor((now - copiedAt) / 60000);
  return m >= 1 && m <= MAX_MINUTES ? m : null;
}

/**
 * 오늘 한 번을 적는다. 시간이 둘 다 쓸 수 있는 값이어야 적는다.
 * 다시 쓸 만한 칸(가게 사실, 말투 같은 keep 칸)만 남기고, 메모 같은 그날 글은 남기지 않는다.
 */
export function addRun(state, { date, role, task, before, after, values = {} }) {
  const s = cleanState(state);
  if (!TASKS[task] || parseMinutes(before) !== before || parseMinutes(after) !== after) return s;
  s.runs.push({ date, role, task, before, after });
  s.runs = s.runs.slice(-MAX_RUNS);
  s.last = roleById(role) ? { role, task } : s.last;
  const keepKeys = TASKS[task].fields.filter((f) => f.keep).map((f) => f.key);
  const kept = Object.fromEntries(keepKeys.map((k) => [k, clean(values[k])]).filter(([, v]) => v));
  if (Object.keys(kept).length) s.kept[task] = kept;
  delete s.draft;
  return s;
}

/** 지금까지: 해 본 횟수, 손님이 잰 값 그대로 더한 줄인 시간(늘어난 날도 빼서 더한다), 해 본 날 수 */
export function totals(state) {
  const runs = state.runs || [];
  return {
    count: runs.length,
    net: runs.reduce((a, r) => a + (r.before - r.after), 0),
    days: new Set(runs.map((r) => r.date)).size,
  };
}

/** 오늘(오늘 아직 안 했으면 어제)로 끝나는, 한 번이라도 해 본 날의 연속 수. 줄었는지는 묻지 않는다 */
export function streak(state, key) {
  const days = new Set((state.runs || []).map((r) => r.date));
  let d = days.has(key) ? key : addDays(key, -1);
  let n = 0;
  while (days.has(d)) { n += 1; d = addDays(d, -1); }
  return n;
}

/** 이 일을 전에 해 본 적이 있으면 가장 최근 기록 */
export const lastRunOf = (state, task) => [...(state.runs || [])].reverse().find((r) => r.task === task) || null;

/**
 * 기록 저장. localStorage가 막힌 브라우저(사생활 보호 모드, 앱 안 브라우저 등)에서는 메모리에만 두고 ok=false.
 */
export function makeStore(getStorage, key = STORE_KEY) {
  let storage = null;
  try { storage = typeof getStorage === 'function' ? getStorage() : getStorage; } catch { storage = null; }
  let memory = null;
  let ok = !!storage;
  if (storage) {
    try {
      const probe = `${key}.probe`;
      storage.setItem(probe, '1');
      storage.removeItem(probe);
    } catch { ok = false; }
  }
  return {
    get ok() { return ok; },
    load() {
      if (ok) {
        try { return cleanState(JSON.parse(storage.getItem(key) || 'null')); } catch { /* 깨진 기록은 새로 시작 */ }
      }
      return cleanState(memory);
    },
    save(state) {
      memory = JSON.parse(JSON.stringify(state));
      if (!ok) return false;
      try { storage.setItem(key, JSON.stringify(state)); return true; } catch { ok = false; return false; }
    },
    clear() {
      memory = null;
      if (!ok) return;
      try { storage.removeItem(key); } catch { /* 지우지 못해도 화면은 비운다 */ }
    },
  };
}

/* ── 다음 도움: 체험을 마친 사람을 AI 강의(synk.im/ai/) 커리큘럼 · 문의 쪽으로 잇는다 ─────── */
export const LECTURES_URL = 'https://synk.im/ai/';
const LECTURE_SOURCE = 'ai-one-task';
const SAFE_FROM = /^[a-zA-Z0-9_-]{1,40}$/;

/**
 * AI 강의 쪽 주소(커리큘럼 구역 #curriculum 으로 바로 연다). 지금 쪽의 ?from= 값이 안전한 글자로만 되어 있으면 출처에 이어 붙이고,
 * 아니면(공백 · 프로토콜 · 특수문자 · 너무 긺) 버리고 기본 출처만 쓴다. from 값은 60자 안으로 자른다.
 */
export function lectureLink(search = '') {
  let from = null;
  try { from = new URLSearchParams(typeof search === 'string' ? search : '').get('from'); } catch { from = null; }
  const source = from && SAFE_FROM.test(from) ? `${LECTURE_SOURCE}__${from}`.slice(0, 60) : LECTURE_SOURCE;
  return `${LECTURES_URL}?from=${source}#curriculum`;
}
