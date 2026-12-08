import { ROLES, TASKS, PAIR, TRIED_ON } from './data.mjs?v=3';
import {
  localDateKey, roleById, tasksFor, examplesFor, fillPrompt, parseMinutes, compare, formatMinutes,
  addRun, totals, streak, lastRunOf, setDraft, minutesSince, makeStore, lectureLink, pickFromSearch, openTaskState,
} from './core.mjs?v=3';

const app = document.getElementById('app');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const CHATGPT = 'https://chatgpt.com/';

/** 작은 요소 만들기. 글은 늘 textContent로 넣는다 */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/** 눌러서 들어가는 항목의 오른쪽 꺾쇠 */
function chevron() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const line = document.createElementNS(ns, 'path');
  const attrs = { class: 'chevron', width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  line.setAttribute('d', 'M6 3l5 5-5 5');
  svg.append(line);
  return svg;
}

let store;
let state;
let view = { name: 'intro' };

const save = () => store.save(state);

function top(backTo) {
  return h('header', { class: 'top' },
    backTo ? h('button', { type: 'button', class: 'back', onclick: backTo.go }, h('span', { 'aria-hidden': 'true' }, '←'), backTo.label) : h('a', { class: 'brand', href: '/ai/' }, 'SYNK ACADEMY'),
    h('span', { class: 'meta' }, '로그인 없이 3분 체험'));
}

function show(...nodes) {
  app.replaceChildren(...nodes);
  window.scrollTo(0, 0);
}

/* ── 첫 화면: 한 문장과 전후 한 쌍 ───────────────────────────── */
function renderIntro() {
  const t = totals(state);
  const last = state.last && TASKS[state.last.task] ? state.last : null;
  const draft = state.draft;
  show(
    top(null),
    h('section', { class: 'intro' },
      h('h1', {}, '내 일 하나,', h('br'), '오늘 AI로 줄여 보기'),
      h('p', { class: 'lead' }, '메모 한 줄과 조건을 넣으면 AI의 답이 이렇게 달라집니다.'),
      h('div', { class: 'pair' },
        h('figure', { class: 'case bad' },
          h('figcaption', {}, '그냥 물으면'),
          h('p', { class: 'ask' }, PAIR.bad.ask),
          h('p', { class: 'got-label' }, 'AI의 답'),
          h('p', { class: 'got' }, PAIR.bad.got)),
        h('figure', { class: 'case good' },
          h('figcaption', {}, '메모와 조건을 넣으면'),
          h('p', { class: 'ask' }, PAIR.good.ask),
          h('p', { class: 'got-label' }, 'AI의 답'),
          h('p', { class: 'got' }, PAIR.good.got))),
      draft
        ? h('button', { type: 'button', class: 'primary', onclick: () => openTask(draft.role, draft.task, draft.values) }, `하던 「${TASKS[draft.task].title}」 이어서 하기`)
        : h('button', { type: 'button', class: 'primary', onclick: () => go({ name: 'pick' }) }, '내 일로 해 보기'),
      draft ? h('button', { type: 'button', class: 'quiet', onclick: () => go({ name: 'pick' }) }, '다른 일 고르기') : null,
      !draft && last ? h('button', { type: 'button', class: 'quiet', onclick: () => openTask(last.role, last.task) }, `지난번 「${TASKS[last.task].title}」 한 번 더`) : null,
      store.ok ? null : storageNote(),
      h('p', { class: 'tried' }, `${dateKo(TRIED_ON)}에 두 요청을 ChatGPT에 넣어 받은 실제 답입니다.`),
      t.count ? h('p', { class: 'sofar' }, sofarLine(t)) : null,
      store.ok ? h('p', { class: 'note' }, '적은 내용과 시간 기록은 이 사이트 서버로 보내지 않고 이 기기에만 남습니다.') : null),
  );
}

/** 저장이 막힌 브라우저(사생활 보호 모드 등)에서 새로 열면 무엇을 다시 하면 되는지 */
function storageNote() {
  return h('p', { class: 'storage-note', role: 'note' },
    '이 브라우저에서는 저장이 막혀 새로 열면 적은 내용과 기록이 남지 않습니다. 이미 답을 받으셨다면 일을 고른 뒤 「걸린 시간 바로 적기」로 바로 기록할 수 있습니다.');
}

function sofarLine(t) {
  if (t.net > 0) return `지금까지 ${t.count}번 진행해 ${formatMinutes(t.net)}을 줄였습니다.`;
  return `지금까지 ${t.count}번 체험하셨습니다.`;
}

const dateKo = (key) => `${Number(key.slice(5, 7))}월 ${Number(key.slice(8))}일`;

/* ── 고르기: 내 일 → 오래 걸리는 일 하나 ───────────────────────── */
function renderPick() {
  const roleId = view.role || null;
  const groove = h('div', { class: 'groove', role: 'radiogroup', 'aria-label': '내 일' },
    ROLES.map((r) => h('button', {
      type: 'button', role: 'radio', class: `pill${r.id === roleId ? ' on' : ''}`, 'aria-checked': r.id === roleId ? 'true' : 'false',
      onclick: () => { view = { name: 'pick', role: r.id }; renderPick(); focusTasks(); },
    }, r.label)));
  const list = roleId
    ? h('div', { class: 'tasks', id: 'tasks' },
      h('h2', {}, '가장 오래 걸리는 일 하나를 고르십시오'),
      h('ul', { class: 'task-list' }, tasksFor(roleId).map((t) => h('li', {},
        h('button', { type: 'button', class: 'task', onclick: () => openTask(roleId, t.id) },
          h('span', { class: 'task-title' }, t.title),
          h('span', { class: 'task-sub' }, t.sub),
          h('span', { class: 'task-end' },
            lastRunOf(state, t.id) ? h('span', { class: 'task-done' }, '해 본 일') : null,
            chevron()))))))
    : null;
  const keepY = window.scrollY;
  app.replaceChildren(
    top({ label: '처음으로', go: () => go({ name: 'intro' }) }),
    h('section', { class: 'pick' },
      h('h1', {}, '어떤 일을 하십니까?'),
      groove,
      list),
  );
  window.scrollTo(0, roleId ? keepY : 0);
}

function focusTasks() {
  const el = document.getElementById('tasks');
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (r.bottom > window.innerHeight) window.scrollTo({ top: window.scrollY + r.top - 16, behavior: still ? 'auto' : 'smooth' });
}

/* ── 빈칸 채우기 → 복사 → 붙여 넣기 → 시간 재기 ───────────────── */
/** 일 열기. hold(주소로 바로 연 때)면 저장된 다른 일의 초안은 손님이 이 일에서 적기 전까지 그대로 둔다 */
function openTask(roleId, taskId, values, { hold = false } = {}) {
  const opened = openTaskState(state, { role: roleId, task: taskId, values }, { hold });
  if (!opened.held) { state = opened.state; save(); }
  go({ name: 'fill', role: roleId, task: taskId, draft: opened.draft });
}

function renderFill() {
  const { role: roleId, task: taskId } = view;
  const task = TASKS[taskId];
  const examples = examplesFor(taskId, roleId);
  // 이번 일의 칸. 저장된 초안이 다른 일이면(주소로 바로 연 때) 그 초안은 손님이 적기 전까지 건드리지 않는다
  const sameDraft = state.draft && state.draft.task === taskId && state.draft.role === roleId ? state.draft : null;
  const working = view.draft || sameDraft || { values: {} };
  const values = { ...(working.values || {}) };
  let copiedAt = working.copiedAt;

  const preview = h('div', { class: 'prompt', id: 'prompt', role: 'region', tabindex: '0', 'aria-label': '완성된 요청문' });
  const copyNote = h('p', { id: 'copy-note', class: 'copy-note', 'aria-live': 'polite' });
  const after = h('div', { class: 'after', id: 'after' });
  let invalidField = null;

  const paint = () => {
    const p = fillPrompt(taskId, values);
    preview.replaceChildren(...p.parts.map((part) => (part.field
      ? h('span', { class: part.empty ? 'hole' : 'filled' }, part.empty ? `「${part.text}」` : part.text)
      : part.text)));
    exampleBtn.textContent = hasInput() ? '입력 비우기' : '예시로 채워 보기';
    return p;
  };

  const updateDraft = () => {
    paint();
    invalidField?.removeAttribute('aria-describedby');
    invalidField = null;
    copyNote.textContent = '';
    copyNote.className = 'copy-note';
    copyBtn.textContent = '요청문 복사하기';
    state = setDraft(state, { role: roleId, task: taskId, values, copiedAt });
    save();
  };

  const inputs = {};
  const fields = task.fields.map((f) => {
    const id = `f-${f.key}`;
    const attrs = {
      id, name: f.key, value: values[f.key] || '', placeholder: `예: ${examples[f.key].replace(/\n/g, ' / ')}`,
      oninput: (e) => { values[f.key] = e.target.value; updateDraft(); },
      autocomplete: 'off', spellcheck: 'false',
    };
    const input = f.long ? h('textarea', { ...attrs, rows: '6' }) : h('input', { ...attrs, type: 'text', enterkeyhint: 'next' });
    inputs[f.key] = input;
    return h('div', { class: 'field' }, h('label', { for: id }, f.label, store.ok && f.keep ? h('span', { class: 'kept' }, ' 다음에도 기억합니다') : null), input);
  });

  // 칸이 모두 비어 있으면 예시를 넣고, 하나라도 적혀 있으면 비운다.
  const hasInput = () => task.fields.some((f) => (values[f.key] || '').trim());
  const toggleExample = () => {
    const clear = hasInput();
    for (const f of task.fields) { values[f.key] = clear ? '' : examples[f.key]; inputs[f.key].value = values[f.key]; }
    updateDraft();
  };
  const exampleBtn = h('button', { type: 'button', class: 'quiet left', onclick: toggleExample });

  const copyBtn = h('button', { type: 'button', class: 'primary', onclick: () => doCopy() }, '요청문 복사하기');

  async function doCopy() {
    const p = paint();
    if (p.missing.length) {
      const f = task.fields.find((x) => x.key === p.missing[0]);
      const input = inputs[f.key];
      invalidField = input;
      input.setAttribute('aria-describedby', copyNote.id);
      input.after(copyNote);
      copyNote.textContent = `「${f.label}」 칸을 먼저 채워 주십시오. 비워 두면 AI가 짐작으로 채웁니다.`;
      copyNote.className = 'copy-note warn';
      input.focus();
      return;
    }
    copyBtn.after(copyNote);
    const ok = await copyText(p.text);
    if (ok) {
      if (!copyBtn.isConnected) return;
      copyNote.textContent = '복사했습니다. 이제 ChatGPT를 열어 붙여 넣고, 답이 나오면 아래 「확인할 것」부터 확인해 주십시오.';
      copyNote.className = 'copy-note ok';
      copyBtn.textContent = '다시 복사하기';
      copiedAt = Date.now();
      state = setDraft(state, { role: roleId, task: taskId, values, copiedAt });
      save();
    } else {
      if (!copyBtn.isConnected) return;
      selectNode(preview);
      copyNote.textContent = '이 브라우저는 바로 복사가 막혀 있습니다. 요청문을 선택해 두었으니 길게 눌러 「복사」를 눌러 주십시오.';
      copyNote.className = 'copy-note warn';
      if (copyNote.getBoundingClientRect().bottom > window.innerHeight) copyNote.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
    }
    paintAfter(ok, !ok);
  }

  function openTimes() {
    after.replaceChildren(...afterBlock(task, roleId, taskId, values, copiedAt));
    document.getElementById('m-before').focus();
  }

  function paintAfter(scroll, manualCopy = false) {
    if (!copiedAt && !manualCopy) {
      // 답을 이미 받은 사람은 다시 복사하지 않고 시간부터 적는다(저장이 막혀 새로 연 때 포함).
      after.replaceChildren(h('button', { type: 'button', class: 'quiet left', onclick: openTimes },
        '이미 ChatGPT에서 답을 받으셨습니까? 걸린 시간 바로 적기'));
      return;
    }
    // 이미 열린 시간 칸은 다시 만들지 않아 적던 숫자를 지킨다.
    if (!document.getElementById('m-before')) after.replaceChildren(...afterBlock(task, roleId, taskId, values, copiedAt));
    else if (scroll) {
      // 다시 복사했으니 이전 복사 때부터 잰 시간은 지운다.
      document.getElementById('m-hint').textContent = TIME_HINT;
      document.getElementById('m-after').placeholder = AFTER_PLACEHOLDER;
    }
    if (scroll) {
      requestAnimationFrame(() => {
        // 복사 안내와 「ChatGPT 열기」, 「확인할 것」이 한눈에 들어오게 맞춘다.
        const note = copyNote.getBoundingClientRect();
        const el = document.getElementById('check');
        if (!el) return;
        const check = el.getBoundingClientRect();
        if (check.bottom > window.innerHeight || note.top < 0) window.scrollTo({ top: window.scrollY + note.top - 96, behavior: still ? 'auto' : 'smooth' });
      });
    }
  }

  show(
    top({ label: '다른 일 고르기', go: () => go({ name: 'pick', role: roleId }) }),
    h('section', { class: 'fill' },
      h('p', { class: 'step' }, '1  빈칸을 채웁니다'),
      h('h1', {}, task.title),
      h('p', { class: 'lead' }, '적은 내용은 이 사이트 서버에 저장하지 않습니다. 아래 요청문을 직접 ChatGPT에 붙여 넣을 때만 전달되니, 주민번호와 비밀번호 같은 민감한 정보는 빼고 적어 주십시오.'),
      store.ok ? null : storageNote(),
      fields,
      exampleBtn,
      h('p', { class: 'step' }, '2  요청문을 복사해 ChatGPT에 붙여 넣습니다'),
      preview,
      copyBtn,
      copyNote,
      h('div', { class: 'paste' },
        h('a', { class: 'secondary', href: CHATGPT, target: '_blank', rel: 'noopener' }, 'ChatGPT 열기', h('span', { 'aria-hidden': 'true' }, ' ↗')),
        h('p', { class: 'hint' }, '복사한 요청문을 ChatGPT 입력칸에 붙여 넣고 보내면 답이 나옵니다. 무료로 쓸 수 있습니다.')),
      h('div', { class: 'check', id: 'check' },
        h('p', { class: 'check-head' }, '확인할 것: 답이 나오면 이것부터 확인하십시오'),
        h('p', { class: 'check-text' }, task.check),
        h('p', { class: 'check-text' }, '「[확인 필요]」라고 적힌 곳은 직접 채워야 합니다.'),
        h('p', { class: 'src' }, 'AI가 어려워하는 과제에서는 AI를 쓴 집단의 정답률이 쓰지 않은 집단보다 19퍼센트포인트 낮았습니다. 하버드 경영대학원과 보스턴컨설팅그룹 연구, 2023')),
      task.tried ? h('details', { class: 'tried-box' },
        h('summary', {}, `직접 실행해 본 결과 (${TRIED_ON.replaceAll('-', '.')})`),
        h('p', { class: 'tried-lead' }, `${roleById(task.triedRole).label} 예시로 채웠을 때 ChatGPT가 준 답의 일부입니다.`),
        h('p', { class: 'tried-text' }, task.tried)) : null,
      after),
  );
  paint();
  paintAfter(false);
}

const TIME_HINT = '확인하고 고친 시간까지 넣어 주십시오.';
const AFTER_PLACEHOLDER = '예: 15';

function afterBlock(task, roleId, taskId, values, copiedAt) {
  const since = minutesSince(copiedAt, Date.now());
  const before = h('input', { id: 'm-before', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', autocomplete: 'off', placeholder: '예: 40' });
  const aiTime = h('input', { id: 'm-after', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', autocomplete: 'off', placeholder: since ? `예: ${since}` : AFTER_PLACEHOLDER });
  const prev = lastRunOf(state, taskId);
  if (prev) before.value = String(prev.before);
  const err = h('p', { class: 'copy-note', 'aria-live': 'polite' });
  for (const field of [before, aiTime]) {
    field.addEventListener('input', () => {
      if (parseMinutes(before.value) && parseMinutes(aiTime.value)) {
        err.textContent = '';
        err.className = 'copy-note';
      }
    });
  }
  const submit = () => {
    const b = parseMinutes(before.value);
    const a = parseMinutes(aiTime.value);
    if (!b || !a) {
      err.textContent = '1분에서 600분 사이의 숫자로 두 칸을 모두 적어 주십시오.';
      err.className = 'copy-note warn';
      (b ? aiTime : before).focus();
      return;
    }
    const today = localDateKey();
    state = addRun(state, { date: today, role: roleId, task: taskId, before: b, after: a, values });
    save();
    go({ name: 'done', role: roleId, task: taskId, before: b, after: a });
  };
  return [
    h('p', { class: 'step' }, '3  걸린 시간을 직접 잽니다'),
    h('div', { class: 'times' },
      h('div', { class: 'field' }, h('label', { for: 'm-before' }, '평소에는 몇 분 걸렸습니까?'), h('div', { class: 'unit' }, before, h('span', {}, '분'))),
      h('div', { class: 'field' }, h('label', { for: 'm-after' }, 'AI로는 몇 분 걸렸습니까?'), h('div', { class: 'unit' }, aiTime, h('span', {}, '분')))),
    h('p', { class: 'hint', id: 'm-hint' }, since ? `${TIME_HINT} 복사한 지 ${formatMinutes(since)} 지났습니다.` : TIME_HINT),
    h('button', { type: 'button', class: 'primary', onclick: submit }, '줄인 시간 보기'),
    err,
    h('p', { class: 'src' }, '직장인 453명이 참여한 글쓰기 실험에서 ChatGPT를 쓴 집단은 쓰지 않은 집단보다 평균 40% 빨라졌습니다. 내 일은 직접 재 보아야 정확히 알 수 있습니다. 과학 학술지 「사이언스」, 2023'),
  ];
}

/* ── 끝: 오늘 줄인 시간과 「내일 같은 일에 한 번 더」 ────────────── */
function renderDone() {
  const { task: taskId, before, after } = view;
  const task = TASKS[taskId];
  const c = compare(before, after);
  const t = totals(state);
  const run = streak(state, localDateKey());
  const keepLabels = task.fields.filter((f) => f.keep && state.kept[taskId]?.[f.key]).map((f) => `「${f.label}」`);
  const head = c.kind === 'saved'
    ? [h('p', { class: 'kicker' }, '오늘 줄인 시간'), h('p', { class: 'big' }, formatMinutes(c.diff)), h('p', { class: 'lead' }, `평소 ${formatMinutes(before)}에서 AI로 ${formatMinutes(after)}, ${c.pct}% 줄었습니다.`)]
    : [h('p', { class: 'kicker' }, '오늘 잰 시간'), h('p', { class: 'big' }, c.kind === 'same' ? '그대로입니다' : `${formatMinutes(c.diff)} 더 걸렸습니다`),
      h('p', { class: 'lead' }, `평소 ${formatMinutes(before)}, AI로 ${formatMinutes(after)}. 처음에는 확인하느라 더 걸리기도 합니다.`)];
  show(
    top({ label: '처음으로', go: () => go({ name: 'intro' }) }),
    h('section', { class: 'done' },
      h('p', { class: 'step' }, task.title),
      ...head,
      c.kind === 'saved' ? null : h('div', { class: 'check' },
        h('p', { class: 'check-head' }, '다음에 바꿔 볼 빈칸 하나'),
        h('p', { class: 'check-text' }, task.next.tip),
        h('p', { class: 'check-text' }, task.check)),
      h('div', { class: 'card' },
        h('h2', {}, '이 기기에 쌓인 기록'),
        h('dl', { class: 'stats' },
          h('div', {}, h('dt', {}, '해 본 횟수'), h('dd', {}, `${t.count}번`)),
          h('div', {}, h('dt', {}, '줄인 시간'), h('dd', {}, t.net > 0 ? formatMinutes(t.net) : '아직 없습니다')),
          h('div', {}, h('dt', {}, '이어서 한 날'), h('dd', {}, `${run}일째`)))),
      h('p', { class: 'tomorrow' }, '내일 같은 일에 한 번 더 해 보십시오'),
      store.ok
        ? h('p', { class: 'note center' }, keepLabels.length
          ? `이 쪽을 다시 열면 ${keepLabels.join(', ')} 칸은 오늘 쓴 그대로 채워져 있습니다.`
          : '이 쪽을 다시 열면 오늘 고른 일로 바로 갈 수 있습니다.')
        : h('p', { class: 'note center' }, '이 브라우저는 기록을 저장하지 못합니다. 창을 닫으면 오늘 기록이 사라집니다.'),
      nextHelp(),
      h('button', { type: 'button', class: 'quiet', onclick: clearAll }, '이 기기의 기록 지우기')),
  );
}

/** 체험을 마친 뒤 팀 단위 도움(맞춤 강의 · 출강 문의)으로 가는 조용한 안내 하나 */
function nextHelp() {
  return h('div', { class: 'next-help' },
    h('p', { class: 'next-help-head' }, '우리 팀 업무에 맞춘 AI 실습과 자동화 교육이 필요하십니까?'),
    h('p', { class: 'next-help-text' }, 'SYNK 아카데미 대표 강사가 직접 진행하는 7개 실무 커리큘럼과 출강 안내를 확인할 수 있습니다.'),
    h('a', { class: 'secondary next-help-link', href: lectureLink(location.search) }, '맞춤 AI 교육과 출강 안내 보기'));
}

function clearAll() {
  if (!confirm('이 기기에 남은 기록과 기억해 둔 칸을 모두 지우시겠습니까?')) return;
  store.clear();
  state = store.load();
  go({ name: 'intro' });
}

/* ── 복사: 막히면 글을 골라 두고 길게 눌러 복사하라고 한다 ─────── */
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* 아래 옛 방식으로 */ }
  try {
    const ta = h('textarea', { class: 'offscreen', readonly: true, 'aria-hidden': 'true' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

function selectNode(node) {
  const range = document.createRange();
  range.selectNodeContents(node);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  node.focus({ preventScroll: false });
}

function go(next) {
  view = next;
  if (next.name === 'intro') renderIntro();
  else if (next.name === 'pick') renderPick();
  else if (next.name === 'fill') renderFill();
  else renderDone();
}

function start() {
  store = makeStore(() => window.localStorage);
  state = store.load();
  // ?role=shop&task=adCopy처럼 들어오면 그 일을 바로 연다. 같은 일을 하던 중이면(AI 대화창에 다녀와 새로 열린 때) 적던 칸을 되살리고,
  // 다른 일의 초안이 저장돼 있으면 이 일에서 실제로 적기 전까지 그 초안을 덮지 않는다(hold)
  const asked = pickFromSearch(location.search);
  if (asked?.task) {
    const same = state.draft && state.draft.role === asked.role && state.draft.task === asked.task;
    openTask(asked.role, asked.task, same ? state.draft.values : undefined, { hold: true });
    try {
      const nextUrl = new URL(location.href);
      nextUrl.searchParams.delete('role');
      nextUrl.searchParams.delete('task');
      history.replaceState(null, '', nextUrl.pathname + nextUrl.search + nextUrl.hash);
    } catch { /* 일부 브라우저/파일 경로는 무시 */ }
  } else if (asked) go({ name: 'pick', role: asked.role });
  else go({ name: 'intro' });
}

start();
