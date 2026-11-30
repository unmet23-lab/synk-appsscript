// PATH 정착 동행 1조각 「내 날짜」 화면. 상태를 받아 HTML 글을 내는 순수 함수만 둔다(창, DOM, 저장소를 쓰지 않는다).
// 결: 정착 동행 시안 B(검정 무대 · 큰 숫자 하나 · 젤리 조각). 규칙은 styles.css의 .sd 아래에만 있다.
// 공개 CSP(style-src 'self')라 인라인 스타일을 쓰지 않는다(막대는 <progress>). 다시 그려도 초점이 남게 누를 것마다 id를 단다.
// 사실만 적는다: 남은 날, 지난 날, 내가 넣은 시간보다 많음. 「괜찮다 · 안 된다」를 말하는 글과 색은 쓰지 않는다.
import {
  MAX_TASKS, MAX_TASK_TEXT, MAX_CAP, PAST_DAYS, FUTURE_DAYS, URGENT_DAYS, BAR_DAYS,
  seoulDay, addDays, normalizeSettle, settleRows, nearestKey, taskList, ddayText, hoursText, isEmptySettle
} from './settle-shape.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (p) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
const GO = svg('<path d="M4 10h11.5M11 5.5 15.5 10 11 14.5"/>');
const BACK = svg('<path d="M12.5 4.5 7 10l5.5 5.5"/>');
const X = svg('<path d="m5.5 5.5 9 9M14.5 5.5l-9 9"/>');
// 젤리 조각 위의 그림: 증서(TOPIK) · 달력(체류) · 시계 바늘(시간제).
const GLYPH = {
  topikEnd: svg('<path d="M5.5 3.5h9v9.5h-9z"/><path d="M8 7h4M8 9.5h4"/><path d="m8.5 13 1.5 3.5 1.5-3.5"/>'),
  stayEnd: svg('<path d="M4 5.5h12v10.5H4z"/><path d="M4 8.75h12M7.5 3.5v3M12.5 3.5v3"/>'),
  work: svg('<path d="M10 5v5l3.2 2.2"/><path d="M10 2.8v.9M17.2 10h-.9M10 17.2v-.9M2.8 10h.9"/>')
};

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = { ko: ['일', '월', '화', '수', '목', '금', '토'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] };
const p2 = (n) => String(n).padStart(2, '0');
const parts = (d) => d.split('-').map(Number);

/** 자주 넣는 일. 한 번 눌러 넣는다(넣을 때의 말로 글만 남는다). */
export const QUICK_TASKS = Object.freeze([
  { ko: '체류 기간 연장 서류 챙기기', en: 'Gather papers to extend my stay' },
  { ko: 'TOPIK 시험 접수하기', en: 'Register for the TOPIK test' },
  { ko: '건강보험료 확인하기', en: 'Check my health insurance payment' },
  { ko: '시간제 취업 허가 확인하기', en: 'Check my part-time work permit' }
]);

function ctx(view) {
  const en = view.lang === 'en', L = (ko, e) => (en ? e : ko);
  const today = seoulDay(view.now || new Date());
  const year = parts(today)[0];
  const full = (d) => { const [y, m, day] = parts(d); return en ? `${MON[m - 1]} ${day}, ${y}` : `${y}년 ${m}월 ${day}일`; };
  const short = (d) => { const [y, m, day] = parts(d); return `${y}.${p2(m)}.${p2(day)}`; };
  const when = (d) => {
    const [y, m, day] = parts(d), w = WD[en ? 'en' : 'ko'][new Date(d + 'T00:00:00Z').getUTCDay()];
    if (y !== year) return short(d);
    return en ? `${w} ${m}/${day}` : `${w} ${p2(m)}.${p2(day)}`;
  };
  const settle = normalizeSettle(view.settle);
  const ui = view.ui || {};
  const links = Array.isArray(view.links) ? view.links.filter((l) => l && typeof l.url === 'string' && l.url.startsWith('https://')) : [];
  return { en, L, today, full, short, when, settle, ui, links, waiting: view.waiting === true, persisted: view.persisted !== false, rows: settleRows(settle, today) };
}

const LABEL = {
  // 줄에서 한 줄에 들어가게 짧게 쓴다(어느 서류의 어느 날인지는 칸의 이름표가 말한다).
  topikEnd: { ko: 'TOPIK 유효기간', en: 'TOPIK validity' },
  stayEnd: { ko: '체류 기간', en: 'Period of stay' },
  work: { ko: '시간제 취업', en: 'Part-time work' }
};
const INPUT_LABEL = {
  topikEnd: { ko: '성적증명서에 적힌 유효기간의 마지막 날', en: 'Last day of validity on your score report' },
  stayEnd: { ko: '외국인등록증에 적힌 체류 기간 만료일', en: 'Expiry date of your period of stay (on your residence card)' },
  work: { ko: '허가서에 적힌 주당 시간', en: 'Weekly hours on your permit' }
};
const WORK_CHECK = { ko: '주말 · 방학 · 일하는 곳의 조건은 허가서와 하이코리아에서 확인하세요.', en: 'Check your permit and HiKorea for weekend, vacation and workplace conditions.' };
const WAITING = { ko: '계정을 확인하는 중이에요. 넣어 둔 날짜는 확인이 끝나면 다시 보여요.', en: 'Checking your account. The dates you entered will show again once that is done.' };
const label = (T, key) => T.L(LABEL[key].ko, LABEL[key].en);
const hoursUnit = (T, h) => T.L(`${h}시간`, `${h} h`);

export const SETTLE_ERRORS = Object.freeze({
  needDay: { ko: '날짜를 골라 주세요.', en: 'Please pick a date.' },
  badDay: { ko: '날짜를 다시 확인해 주세요. 5년 전부터 10년 뒤까지 넣을 수 있어요.', en: 'Please check the date. You can enter from 5 years ago to 10 years ahead.' },
  needCap: { ko: '허가서의 주당 시간을 숫자로 넣어 주세요.', en: 'Please enter the weekly hours on your permit.' },
  badCap: { ko: `1부터 ${MAX_CAP}까지의 숫자로 넣어 주세요.`, en: `Enter a whole number from 1 to ${MAX_CAP}.` },
  needText: { ko: '할 일을 적어 주세요.', en: 'Please write the task.' },
  full: { ko: `할 일은 ${MAX_TASKS}개까지 넣을 수 있어요. 끝낸 일을 지우고 다시 넣어 주세요.`, en: `You can keep up to ${MAX_TASKS} tasks. Remove finished ones and try again.` }
});
const errText = (T, code) => (SETTLE_ERRORS[code] ? T.L(SETTLE_ERRORS[code].ko, SETTLE_ERRORS[code].en) : '');

/**
 * 남은 날의 글. 한국어는 D-41 꼴(화면 읽기에는 「41일 남음」), 영어는 D-day 꼴이 낯설어 「41 days left」로 쓴다.
 * big은 큰 글자, small은 그 뒤 작은 글자, say는 한 줄 글(줄의 값 · 화면 읽기).
 */
function leftText(T, left) {
  const n = Math.abs(left), s = n === 1 ? '' : 's';
  if (left > 0) return T.en ? { big: String(n), small: ` day${s} left`, say: `${n} day${s} left` } : { big: ddayText(left), small: '', say: `${n}일 남음` };
  if (left === 0) return T.en ? { big: 'Today', small: '', say: 'Last day is today' } : { big: ddayText(0), small: '', say: '오늘이 마지막 날' };
  return T.en ? { big: String(n), small: ` day${s} past`, say: `${n} day${s} past` } : { big: ddayText(left), small: '', say: `${n}일 지남` };
}
/** 줄의 값: 화면 글과 화면 읽기 글. */
function rowValue(T, r) {
  // 줄의 값은 짧게 쓴다(영어의 오늘은 「Today」). 화면 읽기에는 풀어 쓴 글을 준다.
  if (r.kind === 'date') { const t = leftText(T, r.left); return { show: t.big + t.small, say: t.say }; }
  const h = hoursText(r.halves), show = r.cap === null ? hoursUnit(T, h) : T.L(`${h} / ${r.cap}시간`, `${h} / ${r.cap} h`);
  return { show, say: show };
}
/** 큰 숫자 아래 한 줄. */
function heroSub(T, r) {
  if (r.kind === 'work') {
    const head = r.over ? T.L(`내가 넣은 ${r.cap}시간보다 많아요.`, `This is more than the ${r.cap} hours you entered.`)
      : r.cap === null ? T.L('내가 적은 이번 주(월~일) 시간이에요. 허가서의 주당 시간을 넣으면 나란히 보여요.', 'Hours I logged this week (Mon–Sun). Enter the weekly hours on your permit to see them side by side.')
        : T.L('내가 적은 이번 주(월~일) 시간이에요.', 'Hours I logged this week (Mon–Sun).');
    return `${head} ${T.L(WORK_CHECK.ko, WORK_CHECK.en)}`;
  }
  const d = T.full(r.day);
  if (r.left > 0) return T.L(`${d}까지 ${r.left}일 남았어요.`, `${r.left} day${r.left === 1 ? '' : 's'} left until ${d}.`);
  if (r.left === 0) return T.L(`오늘이 마지막 날이에요(${d}).`, `Today is the last day (${d}).`);
  return T.L(`넣은 날짜가 ${-r.left}일 지났어요(${d}). 공식 안내를 확인하세요.`, `The date you entered passed ${-r.left} day${r.left === -1 ? '' : 's'} ago (${d}). Check the official guidance.`);
}

/** 큰 숫자로 보일 줄의 열쇠: 고른 줄이 값이 있으면 그 줄, 아니면 가장 가까운 날(지난 날이 먼저). */
export function heroKey(view) {
  const T = ctx(view), picked = T.rows.find((r) => r.key === T.ui.hero && r.set);
  return picked ? picked.key : nearestKey(T.settle, T.today);
}

function hero(T, key) {
  const r = T.rows.find((x) => x.key === key);
  if (!r) {
    return `<div class="sd-hero" data-tone="none"><span class="sd-obj is-big" data-obj="stayEnd" aria-hidden="true">${GLYPH.stayEnd}</span>
<p class="sd-hero-k">${T.L('아직 넣은 날짜가 없어요', 'No dates yet')}</p><p class="sd-hero-e">${T.L('체류 기간과 TOPIK 유효기간을 넣어 보세요.', 'Add your period of stay and TOPIK validity.')}</p>
<p class="sd-hero-s">${T.L('넣은 날짜까지 남은 날을 세어 드려요.', 'We count the days left until the dates you enter.')}</p>
<div class="sd-hero-act"><button type="button" class="sd-go" id="sd-hero-go" data-action="settleEdit" data-id="stayEnd" data-open="1">${T.L('날짜 넣기', 'Add a date')} ${GO}</button></div></div>`;
  }
  const lt = r.kind === 'date' ? leftText(T, r.left) : null;
  const big = lt ? `<span aria-hidden="true">${esc(lt.big)}${lt.small ? `<small>${esc(lt.small)}</small>` : ''}</span><span class="sr-only">${esc(lt.say)}</span>`
    : `${esc(hoursText(r.halves))}<small>${r.cap === null ? T.L('시간', ' h') : T.L(` / ${r.cap}시간`, ` / ${r.cap} h`)}</small>`;
  // 지난 날은 달력에 넣지 않는다. 날짜를 고치는 길을 준다.
  const act = r.kind === 'work' ? `<button type="button" class="sd-go" id="sd-hero-go" data-action="settleWork" data-value="2">${T.L('+1시간', '+1 hour')}</button>`
    : r.left < 0 ? `<button type="button" class="sd-go" id="sd-hero-go" data-action="settleEdit" data-id="${r.key}" data-open="1">${T.L('날짜 고치기', 'Edit the date')} ${GO}</button>`
      : `<button type="button" class="sd-go" id="sd-hero-go" data-action="settleIcs" data-id="${r.key}">${T.L('달력에 넣기', 'Add to calendar')} ${GO}</button>`;
  const note = T.ui.icsNote === r.key ? `<p class="sd-hero-note" role="status">${T.L('달력 파일 내려받기를 시작했어요. 파일을 열어 달력에 넣고, 일정이 들어갔는지 확인하세요. 안 되면 날짜를 직접 적어 두세요.', 'The calendar file download has started. Open it to add the date, then check that it is in your calendar. If it does not work, write the date down yourself.')}</p>`
    : T.ui.icsNote === 'fail' ? `<p class="sd-hero-note" role="alert">${T.L('이 브라우저에서는 달력 파일을 내려받지 못했어요. 날짜를 직접 적어 두세요.', 'This browser could not download the calendar file. Please write the date down yourself.')}</p>` : '';
  return `<div class="sd-hero" data-tone="${r.tone}"${T.ui.pop ? ' data-pop' : ''}><span class="sd-obj is-big" data-obj="${r.key}" aria-hidden="true">${GLYPH[r.key]}</span>
<p class="sd-hero-k">${esc(label(T, r.key))}</p><p class="sd-hero-n">${big}</p><p class="sd-hero-s">${esc(heroSub(T, r))}</p>
<div class="sd-hero-act">${act}</div>${note}</div>`;
}

function editor(T, r) {
  const key = r.key, err = errText(T, T.ui.errors?.[key]);
  const errAttr = err ? ` aria-invalid="true" aria-describedby="sd-err-${key}"` : '';
  const errP = err ? `<p class="sd-err" id="sd-err-${key}" role="alert">${esc(err)}</p>` : '';
  const draft = T.ui.draft?.[key];
  const close = `<button type="button" class="sd-txt" id="sd-close-${key}" data-action="settleEdit" data-id="${key}">${T.L('닫기', 'Close')}</button>`;
  const unset = r.set ? `<button type="button" class="sd-txt" id="sd-unset-${key}" data-action="settleUnset" data-id="${key}">${T.L('지우기', 'Remove')}</button>` : '';
  const lab = `<label class="sd-lab" for="sd-in-${key}">${T.L(INPUT_LABEL[key].ko, INPUT_LABEL[key].en)}</label>`;
  if (r.kind === 'date') {
    const value = typeof draft === 'string' ? draft : r.day || '';
    return `<div class="sd-ed" id="sd-ed-${key}">${lab}
<input class="sd-in" type="date" id="sd-in-${key}" data-action="settleDraft" data-id="${key}" value="${esc(value)}" min="${addDays(T.today, -PAST_DAYS)}" max="${addDays(T.today, FUTURE_DAYS)}"${errAttr}>${errP}
<div class="sd-ed-acts"><button type="button" class="sd-btn" id="sd-save-${key}" data-action="settleSave" data-id="${key}">${T.L('저장', 'Save')}</button>${unset}${close}</div>
<p class="sd-fine">${T.L('이 탭에만 있어요. 저장한 뒤 「달력에 넣기」로 휴대폰 달력에 남길 수 있어요.', 'Kept in this tab only. After saving, use “Add to calendar” to keep it on your phone.')}</p></div>`;
  }
  const value = typeof draft === 'string' ? draft : r.cap === null ? '' : String(r.cap);
  const h = hoursText(r.halves);
  return `<div class="sd-ed" id="sd-ed-${key}">${lab}
<div class="sd-inrow"><input class="sd-in" type="number" inputmode="numeric" min="1" max="${MAX_CAP}" step="1" id="sd-in-${key}" data-action="settleDraft" data-id="${key}" value="${esc(value)}"${errAttr}><span class="sd-unit">${T.L('시간', 'hours')}</span><button type="button" class="sd-btn" id="sd-save-${key}" data-action="settleSave" data-id="${key}">${T.L('저장', 'Save')}</button></div>${errP}
<p class="sd-lab" id="sd-work-h">${T.L('내가 적은 이번 주(월~일) 시간', 'Hours I logged this week (Mon–Sun)')} <b>${esc(hoursUnit(T, h))}</b></p>
<div class="sd-steps" role="group" aria-labelledby="sd-work-h"><button type="button" class="sd-step" id="sd-work-m1" data-action="settleWork" data-value="-1"${r.halves === 0 ? ' disabled' : ''}>${T.L('-30분', '-30 min')}</button><button type="button" class="sd-step" id="sd-work-p1" data-action="settleWork" data-value="1">${T.L('+30분', '+30 min')}</button><button type="button" class="sd-step" id="sd-work-p2" data-action="settleWork" data-value="2">${T.L('+1시간', '+1 hour')}</button></div>
<p class="sd-fine">${T.L(`월요일이 되면 0부터 다시 세요. 이 칸은 내가 적는 메모이고 이 탭에만 있어요. ${WORK_CHECK.ko}`, `It starts again from 0 on Monday. This is my own note, kept in this tab only. ${WORK_CHECK.en}`)}</p>
<div class="sd-ed-acts">${unset}${close}</div></div>`;
}

function row(T, r, on) {
  const open = T.ui.edit === r.key;
  const obj = `<span class="sd-obj" data-obj="${r.key}" aria-hidden="true">${GLYPH[r.key]}</span>`;
  const editBtn = (text, fill) => `<button type="button" class="sd-mini${fill ? ' is-fill' : ''}" id="sd-edit-${r.key}" data-action="settleEdit" data-id="${r.key}" aria-expanded="${open}"${open ? ` aria-controls="sd-ed-${r.key}"` : ''}>${text}<span class="sr-only"> · ${esc(label(T, r.key))}</span></button>`;
  if (!r.set) {
    return `<li class="sd-row is-empty"><div class="sd-pick is-static">${obj}<span class="sd-row-main"><span class="sd-row-k">${esc(label(T, r.key))}</span><span class="sd-row-d">${T.L('아직 안 넣었어요', 'Not entered yet')}</span></span></div>${editBtn(T.L('넣기', 'Add'), true)}${open ? editor(T, r) : ''}</li>`;
  }
  const sub = r.kind === 'date' ? T.short(r.day) : r.over ? T.L(`내가 넣은 ${r.cap}시간보다 많아요`, `More than the ${r.cap} h you entered`) : T.L('이번 주(월~일)', 'This week (Mon–Sun)');
  const max = r.kind === 'date' ? BAR_DAYS : Math.max(1, (r.cap ?? 0) * 2);
  const bar = r.kind === 'date' || r.cap !== null ? `<progress class="sd-bar" max="${max}" value="${r.bar}" aria-hidden="true"></progress>` : '';
  const v = rowValue(T, r);
  const value = v.show === v.say ? `<b class="sd-row-v">${esc(v.show)}</b>` : `<b class="sd-row-v"><span aria-hidden="true">${esc(v.show)}</span><span class="sr-only">${esc(v.say)}</span></b>`;
  return `<li class="sd-row" data-tone="${r.tone}"><button type="button" class="sd-pick" id="sd-pick-${r.key}" data-action="settlePick" data-id="${r.key}" aria-pressed="${on}">${obj}<span class="sd-row-top"><span class="sd-row-main"><span class="sd-row-k">${esc(label(T, r.key))}</span><span class="sd-row-d">${esc(sub)}</span></span>${value}</span>${bar}</button>${editBtn(T.L('고치기', 'Edit'), false)}${open ? editor(T, r) : ''}</li>`;
}

function tasks(T) {
  const list = taskList(T.settle, T.today), left = list.filter((t) => !t.done).length;
  const count = list.length ? T.L(`${list.length}개 가운데 ${list.length - left}개 끝냄`, `${list.length - left} of ${list.length} done`) : '';
  const items = list.map((t) => {
    const when = t.overdue ? T.L(`지남 · ${T.when(t.day)}`, `Past · ${T.when(t.day)}`) : t.isToday ? T.L('오늘', 'Today') : t.day ? T.when(t.day) : T.L('날짜 없음', 'No date');
    return `<li class="sd-task${t.done ? ' is-done' : ''}${t.overdue ? ' is-overdue' : ''}"><label class="sd-chk"><input type="checkbox" id="sd-chk-${t.id}" data-action="settleTaskToggle" data-id="${t.id}"${t.done ? ' checked' : ''}><span class="sd-box" aria-hidden="true"></span><span class="sd-task-when">${esc(when)}</span><span class="sd-task-t">${esc(t.text)}</span></label><button type="button" class="sd-x" id="sd-x-${t.id}" data-action="settleTaskRemove" data-id="${t.id}" aria-label="${esc(T.L(`「${t.text}」 지우기`, `Remove “${t.text}”`))}">${X}</button></li>`;
  }).join('');
  const have = new Set(T.settle.tasks.map((t) => t.text));
  // 이미 넣은 일은 어느 말로 넣었든 다시 권하지 않는다(넣을 때의 말로 글만 남으므로 두 말을 다 견준다).
  const quick = QUICK_TASKS.map((q, i) => ({ text: T.L(q.ko, q.en), i, had: have.has(q.ko) || have.has(q.en) })).filter((q) => !q.had)
    .map((q) => `<button type="button" class="sd-quick-btn" id="sd-quick-${q.i}" data-action="settleQuick" data-value="${q.i}"><span aria-hidden="true">+</span> ${esc(q.text)}</button>`).join('');
  const err = errText(T, T.ui.taskError);
  // 오류 표시는 틀린 칸에만 단다: 빈 글은 글 칸, 날짜 범위는 날짜 칸. 스무 개 한도는 칸의 잘못이 아니라 알림 글만 낸다.
  const bad = ' aria-invalid="true" aria-describedby="sd-task-err"';
  const errAttr = T.ui.taskError === 'needText' ? bad : '', dayAttr = T.ui.taskError === 'badDay' ? bad : '';
  return `<section class="sd-sec" aria-labelledby="sd-tasks-h"><h2 class="sd-h" id="sd-tasks-h">${T.L('할 일', 'To do')}${count ? ` <small>${esc(count)}</small>` : ''}</h2>
${list.length ? `<ul class="sd-tasks">${items}</ul>` : `<p class="sd-empty">${T.L('이번 주에 할 일을 적어 두면 끝낸 것을 표시할 수 있어요.', 'Write what to do this week and tick it off when done.')}</p>`}
<div class="sd-add"><label class="sr-only" for="sd-task-text">${T.L('할 일', 'Task')}</label><input class="sd-in" type="text" id="sd-task-text" data-action="settleTaskText" maxlength="${MAX_TASK_TEXT}" autocomplete="off" enterkeyhint="done" placeholder="${T.L('할 일을 적어요', 'Write a task')}" value="${esc(T.ui.taskText || '')}"${errAttr}>
<label class="sd-lab sd-add-lab" for="sd-task-day">${T.L('날짜(안 넣어도 돼요)', 'Date (optional)')}</label><input class="sd-in sd-in-day" type="date" id="sd-task-day" data-action="settleTaskDay" value="${esc(T.ui.taskDay || '')}" min="${addDays(T.today, -PAST_DAYS)}" max="${addDays(T.today, FUTURE_DAYS)}"${dayAttr}>
<button type="button" class="sd-btn" id="sd-task-add" data-action="settleTaskAdd">${T.L('넣기', 'Add')}</button></div>${err ? `<p class="sd-err" id="sd-task-err" role="alert">${esc(err)}</p>` : ''}
${quick ? `<div class="sd-quick" role="group" aria-label="${T.L('자주 넣는 일', 'Common tasks')}">${quick}</div>` : ''}</section>`;
}

/** 「내 날짜」 쪽. view: { lang, settle, now, persisted, waiting, links, ui: { hero, edit, draft, errors, taskText, taskDay, taskError, icsNote, inherited, pop } } */
export function renderSettle(view) {
  const T = ctx(view), key = heroKey(view), empty = isEmptySettle(T.settle, T.today);
  const head = `<button type="button" class="sd-back" id="sd-back" data-action="nav" data-page="today">${BACK}${T.L('오늘', 'Today')}</button>
<h1 class="sd-title page-title" id="sd-title" tabindex="-1">${T.L('내 날짜', 'My dates')}</h1>`;
  // 계정 상태가 정해지기 전에 다른 주인의 값이 저장돼 있으면 가리고, 그 위에 쓰지 못하게 칸을 내지 않는다.
  if (T.waiting) return `<section class="sd" data-lang="${T.en ? 'en' : 'ko'}" aria-labelledby="sd-title">${head}<div class="sd-hero" data-tone="none"><p class="sd-hero-e" role="status">${T.L(WAITING.ko, WAITING.en)}</p></div></section>`;
  const store = T.persisted ? T.L('넣은 값은 이 탭에만 있어요. 탭을 닫거나 로그아웃하면 사라져요. 서버로 보내지 않아요.', 'What you enter stays in this tab only. It disappears when you close the tab or sign out. Nothing is sent to a server.')
    : T.L('이 브라우저에서는 저장할 수 없어 지금 화면에서만 기억해요. 새로 고치면 사라져요.', 'This browser cannot store it, so it is kept on this screen only. It disappears if you reload.');
  const carried = T.ui.inherited && !empty ? `<div class="sd-carry" role="status"><p>${T.L('로그인하기 전에 이 탭에서 넣은 날짜와 할 일을 이어받았어요. 내 것이 아니면 지워 주세요.', 'We carried over the dates and tasks entered in this tab before you signed in. Remove them if they are not yours.')}</p><div class="sd-ed-acts"><button type="button" class="sd-btn" id="sd-carry-ok" data-action="settleCarryOk">${T.L('내 것이에요', 'They are mine')}</button><button type="button" class="sd-txt" id="sd-carry-clear" data-action="settleClear">${T.L('모두 지우기', 'Remove all')}</button></div></div>` : '';
  const links = T.links.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(T.L(l.title?.ko, l.title?.en))}<span class="sr-only"> (${T.L('새 탭에서 열림', 'opens in new tab')})</span></a></li>`).join('');
  return `<section class="sd" data-lang="${T.en ? 'en' : 'ko'}" aria-labelledby="sd-title">${head}
${carried}${hero(T, key)}
<ul class="sd-rows" aria-label="${T.L('내 날짜 줄', 'My date rows')}">${T.rows.map((r) => row(T, r, r.key === key)).join('')}</ul>
<p class="sd-fine sd-tone-note">${T.L(`${URGENT_DAYS}일 안으로 다가온 날과 지난 날은 색이 바뀌어요. 앱의 표시일 뿐 규칙이 아니에요. 색이 그대로라고 미뤄도 된다는 뜻이 아니에요.`, `Dates within ${URGENT_DAYS} days and past dates change color. This is only how the app shows them, not a rule. No color change does not mean you can wait.`)}</p>
${tasks(T)}
<section class="sd-sec sd-foot" aria-labelledby="sd-foot-h"><h2 class="sd-h" id="sd-foot-h">${T.L('알아 두세요', 'Good to know')}</h2>
<p class="sd-fine">${T.L('남은 날은 내가 넣은 날짜를 세는 것뿐이에요. 체류나 취업의 조건을 판정하지 않아요. 기한과 조건은 공식 안내에서 확인하세요.', 'The countdown only counts the dates you enter. It does not judge any condition of stay or work. Check deadlines and conditions in the official guidance.')}</p>
${links ? `<ul class="sd-links">${links}</ul>` : ''}
<p class="sd-fine sd-store"${T.persisted ? '' : ' role="status"'}>${store}</p>
${empty ? '' : `<button type="button" class="sd-txt sd-clear" id="sd-clear" data-action="settleClear">${T.L('내 날짜와 할 일 모두 지우기', 'Remove all my dates and tasks')}</button>`}</section></section>`;
}

/** 오늘 화면의 입구 카드. */
export function renderSettleEntry(view) {
  const T = ctx(view), key = nearestKey(T.settle, T.today), r = T.rows.find((x) => x.key === key);
  const left = T.settle.tasks.filter((t) => !t.done).length;
  // 영어의 남은 날 글(「Last day is today」)은 한 문장이라 이름 뒤에 쌍점을 두고 잇는다.
  const dateSay = (x) => T.en ? `${label(T, x.key)}: ${leftText(T, x.left).say.replace(/^L/, 'l')}` : `${label(T, x.key)} ${ddayText(x.left)}`;
  let title, sub;
  if (T.waiting) {
    title = T.L('계정을 확인하는 중이에요', 'Checking your account'); sub = T.L('넣어 둔 날짜는 확인이 끝나면 다시 보여요.', 'Your dates will show again once that is done.');
  } else if (!r) {
    title = left ? T.L(`할 일 ${left}개가 남았어요`, `${left} task${left === 1 ? '' : 's'} left`) : T.L('체류 기간과 TOPIK 유효기간을 넣어 보세요', 'Add your period of stay and TOPIK validity');
    sub = T.L('남은 날을 세어 드려요. 넣은 값은 이 탭에만 있어요.', 'We count the days left. What you enter stays in this tab.');
  } else {
    // 시간제 줄은 넣은 주당 시간이 있으면 「이번 주 0 / 20시간」처럼 나란히 보인다(줄과 큰 판과 같은 꼴).
    title = r.kind === 'date' ? dateSay(r) : r.cap === null ? T.L(`이번 주 ${hoursText(r.halves)}시간을 적었어요`, `${hoursText(r.halves)} h logged this week`)
      : T.L(`이번 주 시간제 ${hoursText(r.halves)} / ${r.cap}시간`, `Part-time this week: ${hoursText(r.halves)} / ${r.cap} h`);
    const others = T.rows.filter((x) => x.set && x.key !== r.key && x.kind === 'date').map(dateSay);
    if (left) others.push(T.L(`할 일 ${left}개`, `${left} task${left === 1 ? '' : 's'}`));
    sub = others.length ? others.join(' · ') : T.L('눌러서 고치거나 할 일을 넣어요.', 'Tap to edit or add tasks.');
  }
  const tone = !T.waiting && r && r.tone ? ` data-tone="${r.tone}"` : '';
  const obj = !T.waiting && r ? r.key : 'stayEnd';
  return `<section class="sd-entry" aria-label="${T.L('내 날짜', 'My dates')}"><button type="button" class="sd-entry-btn" id="sd-entry" data-action="settleOpen"${tone}><span class="sd-obj" data-obj="${obj}" aria-hidden="true">${GLYPH[obj]}</span><span class="sd-entry-t"><small>${T.L('내 날짜 · 내가 직접 넣은 날', 'My dates · entered by me')}</small><b>${esc(title)}</b><span>${esc(sub)}</span></span><span class="sd-entry-go" aria-hidden="true">${GO}</span></button></section>`;
}
