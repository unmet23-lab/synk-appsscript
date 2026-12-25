// 7일 AI 숙제 화면(장 261214-ACADEMY-seven-day-ai-homework).
// 계산과 저장은 core.mjs, 화면 글은 data.mjs(카본 작성), 행동 보내기는 core-action.mjs가 맡는다.
// 손님이 적은 일 이름, 시간, 돈, 고른 길은 이 기기에만 둔다. 서버로는 방문과 행동 이름 일곱만 나간다.
import * as C from './core.mjs?v=0';
import { makeOnce } from './core-action.mjs?v=0';
import { COPY } from './data.mjs?v=0';

const doc = document;
const main = doc.getElementById('main');
const where = doc.getElementById('where');
const store = C.makeStore(() => window.localStorage);
const once = makeOnce();
const entry = C.taskFromSearch(location.search);
let state = store.load();
let shownKey = C.dateKey();
let shownPage = null;
let entryFirst = Boolean(entry); // 「내 일 하나」에서 일을 들고 온 첫 그림만
let entryNote = false;
let restartedFromCal = false; // 달력을 넣었던 과정을 비우고 새로 여는 첫 그림만

// 쓰는 도중에 저장 공간이 차면 그 자리에서 바닥의 「이 기기에 남지 않아요」 안내를 드러낸다
const save = () => {
  store.save(state);
  if (!store.ok) for (const note of doc.querySelectorAll('.storage-note')) note.hidden = false;
};
const fill = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

function h(tag, attrs, ...kids) {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
  return el;
}
const arrow = () => h('i', { 'aria-hidden': 'true' }, '→');

/* ── 주소와 넘기기 ─────────────────────────────────────── */
function urlFor(start, d = null) {
  const q = new URLSearchParams({ s: start });
  if (d) q.set('d', String(d));
  return `${location.pathname}?${q}`;
}

function go(href, { replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState'](null, '', href);
  route({ focus: true });
  window.scrollTo(0, 0);
}

// 같은 쪽 안의 링크는 다시 받지 않고 그린다
function navLink({ replace = false, ...attrs }, ...kids) {
  return h('a', { ...attrs, onclick: (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(attrs.href, { replace });
  } }, ...kids);
}

function route({ focus = false } = {}) {
  shownKey = C.dateKey();
  const page = C.pageFor(location.search, state.s, shownKey);
  const first = entryFirst;
  entryFirst = false;
  entryNote = false;
  const oldCal = restartedFromCal;
  restartedFromCal = false;
  // 이 기기의 과정보다 앞선 시작일(다시 시작하기 전의 옛 알림)은 이 기기 과정을 연다. 기록은 그대로 둔다
  const older = Boolean(page.start && state.s && page.start < state.s);
  if (page.name === 'start') return renderStart(focus, older ? state.s : page.start || null, oldCal);
  if (page.from === 'store' && page.over) return renderStart(focus, null, Boolean(state.time));
  if (older) { history.replaceState(null, '', urlFor(state.s)); return route({ focus }); }
  // 이 기기 과정보다 늦은 시작일은 다른 곳에서 새로 시작한 과정이다. 지난 기록을 섞지 않는다
  if (state.s !== page.start) { state = state.s ? { ...C.fresh(), s: page.start } : { ...state, s: page.start }; save(); }
  // 과정 중에 「내 일 하나」에서 다른 일을 들고 오면 하던 숙제를 잇고, 새 일로 다시 시작할 길을 한 줄로 둔다
  if (first && page.from === 'store') {
    if (!state.task) { state = { ...state, task: entry.title }; save(); }
    else if (state.task !== entry.title) entryNote = true;
  }
  // 이 기기에만 시작일이 있으면 주소에도 붙여 둔다(즐겨찾기와 다른 기기에서도 같은 날이 열린다)
  if (page.from === 'store') history.replaceState(null, '', urlFor(page.start, page.view < page.current ? page.view : null));
  shownPage = page;
  renderDay(page, focus);
}

function paint(nodes, { focus = false, title } = {}) {
  main.replaceChildren(...nodes);
  if (title) doc.title = title;
  if (focus) main.querySelector('h1')?.focus({ preventScroll: true });
}

/* ── 공통 부품 ─────────────────────────────────────────── */
const section = (cls, head, ...body) => h('section', { class: cls },
  h('div', { class: 'wrap' }, h('div', { class: 'row' },
    head ? h('h2', { class: 'row-head' }, head) : h('div', { 'aria-hidden': 'true' }),
    h('div', { class: 'row-body' }, ...body))));

function setStatus(el, text, kind = '') {
  el.className = `status${kind ? ` ${kind}` : ''}`;
  el.textContent = text;
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* 아래 길로 한 번 더 */ }
  try {
    const ta = h('textarea', { readonly: true, 'aria-hidden': 'true', style: 'position:fixed;top:-1000px;left:0;opacity:0' });
    ta.value = text;
    doc.body.append(ta);
    ta.select();
    const ok = doc.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

function selectAll(el) {
  try { const r = doc.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } catch { /* 고르지 못하면 둔다 */ }
}

// 복사할 틀: 헤어라인 상자 하나와 복사 단추
function frameBlock(text, okText = COPY.common.copied) {
  const box = h('pre', { class: 'frame', tabindex: '0' }, text);
  const status = h('p', { class: 'status', role: 'status' });
  const btn = h('button', { type: 'button', class: 'btn ghost', onclick: async () => {
    if (await copyText(text)) setStatus(status, okText, 'ok');
    else { setStatus(status, COPY.common.copy_fail, 'warn'); selectAll(box); box.focus(); }
  } }, COPY.common.copy);
  return h('div', {}, box, h('div', { class: 'btns' }, btn, status));
}

// 예시 전문: 줄을 그대로 두고 [요청문] 같은 머리만 굵게
function paperBlock(text) {
  const out = h('div', { class: 'paper' });
  const lines = String(text).split('\n');
  const isLab = (l) => /^\[[^\]]+\]$/.test(l || '');
  lines.forEach((line, i) => {
    if (line === '' && isLab(lines[i + 1])) return;
    if (isLab(line)) out.append(h('span', { class: i ? 'lab' : 'lab first' }, line.slice(1, -1)));
    else out.append(line + (i < lines.length - 1 ? '\n' : ''));
  });
  return out;
}

// 숫자 칸 하나. 분은 0.5 단위까지 받으니 소수점이 있는 자판을 띄운다
function numField(id, label, unit, value, hint) {
  const input = h('input', { id, type: 'text', inputmode: unit === COPY.common.minutes_unit ? 'decimal' : 'numeric', autocomplete: 'off', enterkeyhint: 'done',
    value: value ?? '', 'aria-describedby': hint ? `${id}-hint` : null });
  const el = h('div', { class: 'field' },
    h('label', { for: id }, label),
    h('div', { class: 'unit' }, input, h('span', { 'aria-hidden': 'true' }, unit)),
    hint ? h('p', { class: 'hint', id: `${id}-hint` }, hint) : null);
  return { el, input };
}

// 칸을 읽는다. 빈 칸은 required일 때만 틀림, 적은 칸은 범위 안 정수여야 한다
function readFields(defs) {
  const out = {};
  let bad = null;
  for (const f of defs) {
    const raw = f.input.value.trim();
    let wrong = false;
    if (!raw) wrong = Boolean(f.required);
    else {
      const n = C.parseNumber(raw, f.lim);
      if (n === null) wrong = true;
      else out[f.key] = n;
    }
    if (wrong) { f.input.setAttribute('aria-invalid', 'true'); bad ??= f.input; } else f.input.removeAttribute('aria-invalid');
  }
  return { out, bad };
}

// 「다 했어요」 뒤 한 줄: 달력 알림 없이 시작한 사람에게는 알림 대신 이 주소를 다시 열라고 한다
const doneAfter = (n) => {
  if (shownPage && shownPage.view < shownPage.current) return COPY.common.done_past;
  if (n === 6) return COPY.common.done_after_last;
  return state.time ? COPY.common.done_after : COPY.common.done_after_nocal;
};

function doneRow(n, check) {
  const isDone = state.done.includes(n);
  const status = h('p', { class: 'status', role: 'status' });
  const btn = h('button', { type: 'button', class: 'btn', 'aria-pressed': isDone ? 'true' : 'false', onclick: () => {
    const wrote = check ? check(status) : null;
    if (check && !wrote) return;
    state = C.markDone(state, n);
    save();
    btn.setAttribute('aria-pressed', 'true');
    const after = doneAfter(n);
    setStatus(status, wrote === true && store.ok ? `${COPY.common.saved_line} ${after}` : after, 'ok');
  } }, COPY.common.done);
  if (isDone) setStatus(status, doneAfter(n), 'ok');
  return h('div', { class: 'done-row' }, btn, status);
}

function footer(page) {
  const list = page ? [...C.pastDays(page.current), page.current] : [];
  return h('footer', { class: 'foot' }, h('div', { class: 'wrap' },
    page ? h('p', { class: 'storage-note', hidden: store.ok }, COPY.common.storage_note) : null,
    page && page.current === 1 ? h('p', { class: 'cal-again' }, navLink({ class: 'text-btn', href: `${location.pathname}?${new URLSearchParams({ s: page.start, cal: '1' })}` }, COPY.start.calendar_head, arrow())) : null,
    list.length > 1 ? h('nav', { class: 'past', 'aria-label': COPY.common.past },
      h('b', {}, COPY.common.past),
      list.map((n) => navLink({ href: urlFor(page.start, n < page.current ? n : null), 'aria-current': n === page.view ? 'page' : null }, `${n}일`))) : null,
    h('p', { class: 'small' }, COPY.start.privacy)));
}

/* ── 시작 쪽 ─────────────────────────────────────────── */
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };

function calendarLinks(time, keep = null) {
  const now = new Date();
  let plan = C.calendarPlan(now, time);
  // 1일째 바닥에서 다시 연 시작 쪽은 그사이 날이 바뀌어도 하던 과정의 시작일로 넣는다(기록을 비우지 않는다)
  if (keep) plan = { start: keep, passed: plan.passed || keep < plan.start };
  const url = C.courseUrl(location.origin, plan.start);
  const details = fill(COPY.start.event_details, { url });
  const google = C.googleCalendarUrl({ start: plan.start, time, title: COPY.start.event_title, details, tz: tz() });
  const ics = C.buildIcs({ start: plan.start, time, title: COPY.start.event_title, description: details, url, now });
  return { plan, google, ics: `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}` };
}

// 이 시작일로 열면 새 과정인가(이 기기에 과정이 없거나 다른 날 시작한 과정)
const isNewCourse = (start) => !state.s || state.s !== start;
// 이 시작일로 열면 숙제에 들어갈 일 이름. 하던 과정을 이으면 그 과정의 일(비워 둔 것도 그대로)이다
// 새 과정이면 주소로 방금 들고 온 일이 아직 시작하지 않은 옛 일보다 앞선다
const taskOnBegin = (start) => (isNewCourse(start) ? entry?.title || (state.s ? '' : state.task) || '' : state.task || '');

function beginWith(start, time) {
  const renew = Boolean(state.s && state.s !== start);
  const task = taskOnBegin(start);
  if (renew) state = C.fresh();
  state = { ...state, s: start, time: time === undefined ? (renew ? null : state.time) : time, task };
  save();
}

function renderStart(focus, keep = null, oldCal = false) {
  where.textContent = '';
  const s = COPY.start;
  const inApp = C.inAppBrowser(navigator.userAgent);
  const select = h('select', { id: 'time' }, C.timeOptions().map((t) => h('option', { value: t }, C.timeLabel(t))));
  select.value = C.parseTime(state.time) && C.timeOptions().includes(state.time) ? state.time : '09:00';

  const google = h('a', { class: 'btn', href: '#', target: '_blank', rel: 'noopener' }, s.google_button, arrow());
  const ics = inApp ? null : h('a', { class: 'btn ghost', href: '#', download: 'synk-ai-homework.ics',
    target: /Android|iPhone|iPad|iPod/.test(navigator.userAgent) ? '_self' : '_blank', rel: 'noopener' }, s.ics_button);
  const confirm = h('div', { class: 'confirm-area', 'aria-live': 'polite' });
  const refresh = () => { const l = calendarLinks(select.value, keep); google.href = l.google; if (ics) ics.href = l.ics; };
  refresh();
  select.addEventListener('change', refresh);

  // 달력 단추를 누르면 오늘을 1일로 정한다. 고른 시각이 오늘 지났으면 1일 숙제를 바로 연다
  const commit = () => {
    refresh();
    const time = select.value;
    const { plan } = calendarLinks(time, keep);
    beginWith(plan.start, time);
    once('ai_homework_calendar');
    history.replaceState(null, '', urlFor(plan.start));
    if (plan.passed) { setTimeout(() => { route({ focus: true }); window.scrollTo(0, 0); }, 0); return; }
    confirm.replaceChildren(
      h('p', { class: 'confirm' }, fill(s.added_later, { time: `오늘 ${C.timeLabel(time)}` })),
      h('div', { class: 'btns' }, navLink({ class: 'btn', href: urlFor(plan.start), replace: true }, s.open_day1, arrow())));
  };
  google.addEventListener('click', commit);
  ics?.addEventListener('click', commit);

  const copyStatus = h('p', { class: 'status', role: 'status' });
  const urlBox = h('p', { class: 'url-box', tabindex: '-1', hidden: true });
  const inAppBlock = inApp ? h('div', {},
    h('p', { class: 'note' }, s.inapp_note),
    h('div', { class: 'btns' },
      h('button', { type: 'button', class: 'btn ghost', onclick: async () => {
        const ok = await copyText(location.href);
        setStatus(copyStatus, ok ? s.copied : COPY.common.copy_fail, ok ? 'ok' : 'warn');
        if (!ok) { urlBox.textContent = location.href; urlBox.hidden = false; selectAll(urlBox); urlBox.focus(); }
      } }, s.copy_link), copyStatus), urlBox) : null;

  const today = h('button', { type: 'button', class: 'text-btn', onclick: () => {
    // 1일째 바닥에서 다시 연 시작 쪽이면 날이 바뀌었어도 하던 과정으로 돌아간다
    beginWith(keep || C.dateKey());
    go(urlFor(state.s), { replace: true });
  } }, s.today_start, arrow());

  paint([
    h('section', { class: 'hero' }, h('div', { class: 'wrap' },
      h('p', { class: 'num', 'aria-hidden': 'true' }, '7', h('small', {}, 'DAYS')),
      h('div', {},
        h('p', { class: 'kicker' }, s.kicker),
        h('h1', { tabindex: '-1' }, s.title.split('\n').flatMap((part, i) => (i ? [h('br'), part] : [part]))),
        h('p', { class: 'lead' }, s.lead),
        // 들고 온 일이 실제로 숙제에 들어갈 때만 알린다(하던 과정을 이으면 그 과정의 일이 그대로다)
        entry && taskOnBegin(keep || C.dateKey()) === entry.title ? h('p', { class: 'task-line' }, fill(s.task_line, { task: entry.title })) : null))),
    h('section', { class: 'dk cal' }, h('div', { class: 'wrap' }, h('div', { class: 'row' },
      h('h2', { class: 'row-head' }, s.calendar_head),
      h('div', { class: 'row-body' },
        h('p', {}, s.calendar_help),
        oldCal ? h('p', { class: 'note old-cal' }, s.old_calendar_note) : null,
        h('div', { class: 'cal-pick' }, h('label', { for: 'time' }, s.time_label), select),
        h('div', { class: 'btns' }, google, ics),
        h('p', { class: 'note' }, s.google_note),
        inAppBlock,
        confirm,
        h('div', { class: 'alt' }, today, h('p', {}, s.today_start_note)))))),
    section('sheet', s.gets_head,
      h('ol', { class: 'gets' }, s.gets.map((g, i) => h('li', {}, h('span', { class: 'no' }, String(i + 1).padStart(2, '0')), g)))),
    footer(null),
  ], { focus, title: COPY.meta.title });
}

/* ── 날 쪽 ─────────────────────────────────────────── */
function restartWithEntry() {
  restartedFromCal = Boolean(state.time);
  state = { ...C.fresh(), task: entry.title };
  save();
  history.replaceState(null, '', location.pathname);
  route({ focus: true });
  window.scrollTo(0, 0);
}

function hero(n, title, lead, page) {
  return h('section', { class: 'hero' }, h('div', { class: 'wrap' },
    h('p', { class: 'num' }, String(n), h('small', {}, '/ 7')),
    h('div', {},
      // 좁은 화면에서 「한 장」 같은 낱말 덩어리가 두 줄로 갈리지 않게 붙여 둔다
      h('h1', { tabindex: '-1' }, title.replace(/한 장/g, '한\u00a0장')),
      h('p', { class: 'lead' }, lead),
      entryNote ? h('p', { class: 'task-line entry-note' }, fill(COPY.common.entry_kept, { new: entry.title }), ' ',
        h('button', { type: 'button', class: 'text-btn', onclick: restartWithEntry }, fill(COPY.common.entry_restart, { new: entry.title }), arrow())) : null,
      page.view < page.current ? h('p', { class: 'task-line' }, fill(COPY.common.past_note, { n: page.view }), ' ',
        navLink({ class: 'text-btn', href: urlFor(page.start) }, COPY.common.today_link, arrow())) : null)));
}

function day1Body() {
  const f = COPY.days[0].fields;
  const task = h('input', { id: 'f-task', type: 'text', autocomplete: 'off', maxlength: '80', placeholder: f.task_hint, value: state.task || '' });
  const per = numField('f-per', f.per_week, COPY.common.times_unit, state.d1.perWeek);
  const min = numField('f-min', f.minutes, COPY.common.minutes_unit, state.d1.minutes);
  const won = numField('f-won', f.hourly, COPY.common.won_unit, state.d1.hourly?.toLocaleString('ko-KR'), f.hourly_hint);
  const check = (status) => {
    const { out, bad } = readFields([
      { key: 'perWeek', input: per.input, lim: C.LIMITS.perWeek },
      { key: 'minutes', input: min.input, lim: C.LIMITS.minutes },
      { key: 'hourly', input: won.input, lim: C.LIMITS.hourly },
    ]);
    if (bad) { setStatus(status, bad === won.input ? COPY.common.won_error : COPY.common.number_error, 'warn'); bad.focus(); return false; }
    state = { ...state, task: task.value.trim().slice(0, 80), d1: out };
    return state.task || Object.keys(out).length ? true : 'empty';
  };
  return [
    h('div', { class: 'fields' },
      h('div', { class: 'field full' }, h('label', { for: 'f-task' }, f.task), task),
      per.el, min.el, h('div', { class: 'full' }, won.el)),
    doneRow(1, check),
  ];
}

// 「써 본 기록」: 4일부터 실제로 쓴 횟수만큼 한 칸씩 쌓는다. commit은 칸에 적어 둔 것을 한 칸으로 넣는다(빈 칸이면 'empty').
// onChange(알림, 초점)는 칸이 늘거나 줄 때 부른다. 화면을 다시 그리는 쪽이 say와 초점으로 알림과 자리를 이어 간다
function runsBlock({ onChange = () => {}, half = {} } = {}) {
  const c = COPY.runs;
  const f = COPY.days[3].fields;
  const status = h('p', { class: 'status', role: 'status' });
  const head = h('h3', { id: 'q-runs', tabindex: '-1' }, c.head);
  const list = h('ol', { class: 'runs', 'aria-label': c.head });
  const run = numField('f-run', f.run, COPY.common.minutes_unit, half.run);
  const fix = numField('f-fix', f.fix, COPY.common.minutes_unit, half.fix);
  const savedNote = () => fill(state.runs.length >= C.RUNS.max ? c.full : c.saved, { n: state.runs.length });
  const commit = (say = status) => {
    if (state.runs.length >= C.RUNS.max || (!run.input.value.trim() && !fix.input.value.trim())) return 'empty';
    const { out, bad } = readFields([
      { key: 'run', input: run.input, lim: C.LIMITS.run, required: true },
      { key: 'fix', input: fix.input, lim: C.LIMITS.fix, required: true },
    ]);
    if (bad) { setStatus(say, bad.value.trim() ? c.minutes_error : c.both, 'warn'); bad.focus(); return false; }
    state = C.addRun(state, out);
    save();
    run.input.value = '';
    fix.input.value = '';
    setStatus(status, ''); // 앞서 띄운 「두 칸을 모두 적어 주세요」가 남지 않게
    draw();
    return true;
  };
  const add = h('button', { type: 'button', class: 'btn ghost', id: 'run-add', onclick: () => {
    const wrote = commit();
    if (wrote === 'empty') { setStatus(status, c.both, 'warn'); run.input.focus(); return; }
    if (!wrote) return;
    const full = state.runs.length >= C.RUNS.max;
    const note = savedNote();
    setStatus(status, note, 'ok');
    if (full) head.focus(); // 일곱 칸이 차면 이 단추가 사라진다
    onChange(note, full ? '#q-runs' : '#run-add');
  } }, c.add);
  const entry = h('div', { class: 'runs-entry' }, h('div', { class: 'fields' }, run.el, fix.el), h('p', { class: 'hint' }, f.help), h('div', { class: 'btns' }, add));
  function draw() {
    list.hidden = !state.runs.length;
    list.replaceChildren(...state.runs.map((r, i) => h('li', {},
      h('span', {}, fill(c.row, { n: i + 1, run: C.formatShort(r.run), fix: C.formatShort(r.fix) })),
      h('button', { type: 'button', class: 'text-btn', 'aria-label': `${fill(c.row, { n: i + 1, run: C.formatShort(r.run), fix: C.formatShort(r.fix) })} ${c.remove}`, onclick: () => {
        state = C.dropRun(state, i);
        save();
        setStatus(status, '');
        draw();
        const next = Math.min(i, state.runs.length - 1);
        (list.querySelectorAll('button')[next] || run.input).focus();
        onChange('', next < 0 ? '#f-run' : `.runs li:nth-child(${next + 1}) button`);
      } }, c.remove))));
    entry.hidden = state.runs.length >= C.RUNS.max;
  }
  draw();
  const el = h('div', { class: 'runs-block' }, head, h('p', { class: 'q-sub' }, c.help), list, entry, status);
  return { el, commit, savedNote, say: (text) => setStatus(status, text, 'ok') };
}

function day4Body() {
  const runs = runsBlock({ half: state.half });
  return [frameBlock(COPY.days[3].template), runs.el, doneRow(4, (status) => runs.commit(status))];
}

function day5Body() {
  const runs = runsBlock();
  return [runs.el, doneRow(5, (status) => runs.commit(status))];
}

function pathButtons(labels, onPick) {
  return h('div', { class: 'btns' }, C.PATHS.map((p, i) => h('button', {
    type: 'button', class: 'btn ghost', 'aria-pressed': state.path === p ? 'true' : 'false', onclick: () => onPick(p),
  }, labels[i])));
}

function day6Body() {
  const d = COPY.days[5];
  const status = h('p', { class: 'status', role: 'status' });
  const wrap = h('div', { class: 'choice' });
  const draw = () => wrap.replaceChildren(
    h('h2', {}, d.choose_head),
    pathButtons([d.choose_scheduled, d.choose_calendar], (p) => {
      state = { ...state, path: p };
      save();
      draw();
      setStatus(status, d.chosen, 'ok');
      wrap.querySelector('[aria-pressed="true"]')?.focus();
    }),
    status);
  draw();
  const runs = runsBlock();
  return [
    h('dl', { class: 'paths' },
      h('dt', {}, d.choose_scheduled_head), h('dd', {}, d.scheduled_path, frameBlock(d.template)),
      h('dt', {}, d.choose_calendar_head), h('dd', {}, d.free_path)),
    wrap, runs.el, doneRow(6, (st) => runs.commit(st)),
  ];
}

function dayBody(n) {
  const d = COPY.days[n - 1];
  if (n === 1) return day1Body();
  if (n === 2) return [frameBlock(d.template), doneRow(2)];
  if (n === 3) {
    return [
      h('ul', { class: 'where-list' }, d.where.map((line) => {
        const i = line.indexOf(': ');
        return i > 0 ? h('li', {}, h('b', {}, line.slice(0, i)), h('span', {}, line.slice(i + 2))) : h('li', {}, line);
      })),
      doneRow(3),
    ];
  }
  if (n === 4) return day4Body();
  if (n === 5) return day5Body();
  if (n === 6) return day6Body();
  return [doneRow(n)];
}

function renderDay(page, focus) {
  where.textContent = fill(COPY.common.progress, { n: page.current });
  if (page.view === 7) return renderDay7(page, focus);
  const d = COPY.days[page.view - 1];
  paint([
    hero(page.view, d.title, d.homework, page),
    h('section', { class: 'dk' }, h('div', { class: 'wrap' }, h('div', { class: 'row' },
      h('h2', { class: 'row-head' }, fill(COPY.common.example_head, { shop: COPY.example_shop })),
      h('div', { class: 'row-body' }, paperBlock(d.example))))),
    section('sheet', COPY.common.mine_head, ...dayBody(page.view)),
    section('sheet company', COPY.common.company_head, h('p', {}, d.company)),
    footer(page),
  ], { focus, title: `${d.title} | ${COPY.meta.title}` });
}

/* ── 7일째 ─────────────────────────────────────────── */
function renderDay7(page, focus, focusSel, runsNote) {
  const d = COPY.day7;
  if (page.current === 7) once('ai_homework_day7');
  const again = (sel, note) => { renderDay7(page, false, sel, note); };
  let runs = null;
  // 써 본 기록 칸에 적어 두고 「한 칸 적기」를 누르지 않았어도 다른 단추를 누를 때 함께 넣는다.
  // false면 잘못 적은 칸에서 멈춘 것이고, true면 한 칸이 늘어 평균이 바뀐 것이다
  const keepRun = () => (runs ? runs.commit() : 'empty');
  const step = C.day7Step(state);
  const body = [];

  // 6일에 고른 길(바꿀 수 있다)
  body.push(h('div', { class: 'block' },
    h('p', { class: 'q', id: 'q-path', tabindex: '-1' }, d.ask_path),
    pathButtons([d.path_scheduled, d.path_calendar], (p) => { if (keepRun() === false) return; state = { ...state, path: p }; save(); again(C.timesComplete(state) ? '#q-ask' : '#q-times'); })));

  // 1일의 시간과 횟수, 써 본 기록이 이 기기에 없으면 다시 묻는다
  if (state.path && step === 'times') {
    const l = d.times_labels;
    const t = C.timesOf(state);
    const fBefore = numField('t-before', l.before, COPY.common.minutes_unit, t.before);
    const fPer = numField('t-per', l.per_week, COPY.common.times_unit, t.perWeek);
    // 써 본 기록이 있으면 1일 값만 묻는다. 기록은 아래 「써 본 기록」에서 보태고 지운다
    const need = !state.runs.length;
    const fRun = numField('t-run', l.run, COPY.common.minutes_unit, state.half.run);
    const fFix = numField('t-fix', l.fix, COPY.common.minutes_unit, state.half.fix);
    const fWon = numField('t-won', l.hourly, COPY.common.won_unit, t.hourly?.toLocaleString('ko-KR'));
    const status = h('p', { class: 'status', role: 'status' });
    body.push(h('div', { class: 'choice' },
      h('p', { class: 'q-sub', id: 'q-times', tabindex: '-1' }, need ? d.ask_times : fill(d.ask_times_runs, { n: state.runs.length })),
      h('div', { class: 'fields', style: 'margin-top:18px' }, fBefore.el, fPer.el, need ? [fRun.el, fFix.el] : null, h('div', { class: 'full' }, fWon.el)),
      h('div', { class: 'done-row' }, h('button', { type: 'button', class: 'btn', onclick: () => {
        const { out, bad } = readFields([
          { key: 'minutes', input: fBefore.input, lim: C.LIMITS.minutes, required: true },
          { key: 'perWeek', input: fPer.input, lim: C.LIMITS.perWeek, required: true },
          ...(need ? [
            { key: 'run', input: fRun.input, lim: C.LIMITS.run, required: true },
            { key: 'fix', input: fFix.input, lim: C.LIMITS.fix, required: true },
          ] : []),
          { key: 'hourly', input: fWon.input, lim: C.LIMITS.hourly },
        ]);
        if (bad) { setStatus(status, bad === fWon.input ? COPY.common.won_error : COPY.common.number_error, 'warn'); bad.focus(); return; }
        const { minutes, perWeek, hourly, run, fix } = out;
        state = { ...state, d1: { minutes, perWeek, ...(hourly ? { hourly } : {}) } };
        if (need) state = C.addRun(state, { run, fix });
        save();
        again('#q-ask');
      } }, d.times_save), status)));
  }

  // 써 본 기록: 이번 주에 쓴 횟수만큼 더 적거나 지우고 나서 계산한다. 한 칸도 남지 않으면 시간을 다시 묻는 자리로 간다
  if (!['path', 'times'].includes(step)) {
    runs = runsBlock({ onChange: (note, sel) => {
      if (!state.runs.length) again('#q-times');
      else if (state.answer) again(sel, note);
    } });
    body.push(h('div', { class: 'choice' }, runs.el));
  }

  // 이번 주에 썼는지
  if (!['path', 'times'].includes(step)) {
    const sched = state.path === 'scheduled';
    body.push(h('div', { class: 'choice' },
      h('h2', { class: 'q', id: 'q-ask', tabindex: '-1' }, sched ? d.q_scheduled : d.q_calendar),
      h('p', { class: 'q-sub' }, sched ? d.q_scheduled_sub : d.q_calendar_sub),
      h('div', { class: 'btns' }, C.ANSWERS.map((a) => h('button', {
        type: 'button', class: 'btn ghost', 'aria-pressed': state.answer === a ? 'true' : 'false', onclick: () => {
          if (keepRun() === false) return;
          state = { ...state, answer: a };
          save();
          once(`ai_homework_${a}`);
          again(a === 'applied' ? '#q-band' : '#q-notyet');
        },
      }, a === 'applied' ? d.applied : d.not_yet)))));
  }

  if (state.answer === 'not_yet' && step === 'not_yet') {
    body.push(h('p', { class: 'task-line', id: 'q-notyet', tabindex: '-1' }, d.not_yet_line, ' ',
      navLink({ class: 'text-btn', href: urlFor(page.start, 4) }, d.not_yet_link, arrow())));
  }

  // 줄어든 시간 구간: 계산한 구간을 표시해 두고 손님이 고른다
  const sum = C.timesComplete(state) ? C.summary(C.timesOf(state)) : null;
  if (state.answer === 'applied' && sum) {
    const label = { none: d.band_none, under30: d.band_under30, '30plus': d.band_30plus };
    body.push(h('div', { class: 'choice' },
      h('p', { class: 'q-sub', id: 'q-band', tabindex: '-1' }, d.band_head),
      h('div', { class: 'bands' }, C.BANDS.map((b) => h('button', {
        type: 'button', class: `btn ghost${b === sum.band ? ' calc' : ''}`, 'aria-pressed': state.band === b ? 'true' : 'false',
        onclick: () => {
          const kept = keepRun();
          if (kept === false) return;
          // 방금 한 칸이 늘었으면 앞 평균을 보고 고른 구간이다. 새 표시를 보여 주고 다시 고르게 한다
          if (kept === true) { again('#q-band', runs.savedNote()); return; }
          state = { ...state, band: b };
          save();
          once(`ai_homework_saved_${b}`);
          again('#card');
        },
      }, label[b], b === sum.band ? h('small', {}, d.band_calc_mark) : null)))));
  }

  // 7일 기록 카드
  if (state.answer === 'applied' && state.band && sum) {
    const t = C.timesOf(state);
    const formula = fill(d.card_formula, {
      n: sum.average.n, before: C.formatShort(t.before), run: C.formatShort(sum.average.run), fix: C.formatShort(sum.average.fix), per_week: `${t.perWeek}${COPY.common.times_unit}`,
    });
    const rows = [];
    if (state.task) rows.push(h('div', { class: 'task' }, h('dt', {}, d.card_task), h('dd', {}, state.task)));
    if (sum.weekly > 0) {
      rows.push(h('div', { class: 'week' }, h('dt', {}, d.card_week), h('dd', {}, C.formatMinutes(sum.weekly))));
      rows.push(h('div', { class: 'month' }, h('dt', {}, d.card_month), h('dd', {}, C.formatMinutes(sum.monthly))));
      if (sum.won !== null) rows.push(h('div', { class: 'money' }, h('dt', {}, d.card_money), h('dd', {}, C.formatWon(sum.won))));
    }
    body.push(h('div', { class: 'card', id: 'card', tabindex: '-1' },
      h('h2', {}, d.card_head),
      rows.length ? h('dl', {}, rows) : null,
      sum.weekly > 0 ? null : h('div', { style: rows.length ? 'margin-top:22px' : null },
        h('p', { class: 'zero' }, d.card_zero),
        h('p', { class: 'formula' }, d.card_zero_line),
        navLink({ class: 'text-btn', href: urlFor(page.start, 5) }, d.card_zero_link, arrow())),
      h('p', { class: 'formula' }, formula, sum.weekly > 0 ? ` ${d.card_month_note}` : null),
      sum.average.n < C.RUNS.enough ? h('p', { class: 'formula few' }, fill(d.few, { n: sum.average.n })) : null));
  }

  const showNext = state.answer === 'applied' && state.band && sum;
  const sched = state.path === 'scheduled';
  paint([
    hero(7, d.title, d.intro, page),
    section('sheet', COPY.common.mine_head, ...body),
    showNext ? section('dk next-one', null,
      h('h2', {}, sched ? d.next_solio_head : d.next_lecture_head),
      h('p', {}, sched ? d.next_solio_text : d.next_lecture_text),
      h('div', { class: 'btns' }, h('a', { class: 'btn', href: sched ? '/shift/solio/' : '/ai/#ask' }, sched ? d.next_solio_button : d.next_lecture_button, arrow()),
        h('a', { class: 'text-btn', href: '/ai/owners/sheet/?from=homework' }, d.next_sheet_link, arrow()))) : null,
    section('sheet company', COPY.common.company_head, h('p', {}, d.company)),
    footer(page),
  ].filter(Boolean), { focus, title: `${d.title} | ${COPY.meta.title}` });
  if (focusSel) main.querySelector(focusSel)?.focus();
  if (runsNote) runs?.say(runsNote);
}

/* ── 시작 ─────────────────────────────────────────── */
window.addEventListener('popstate', () => { route({ focus: true }); });
// 쪽을 열어 둔 채 날이 바뀌면 그날 숙제로 다시 그린다
doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'visible' && C.dateKey() !== shownKey) route(); });
window.addEventListener('pageshow', (e) => { if (e.persisted && C.dateKey() !== shownKey) route(); });
route();
once.later();
