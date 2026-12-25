// PATH 정착 동행 「입국 첫 90일」 화면과 조정자. 그리기는 순수 함수이고, 조정자는 넘겨받은 것만 쓴다(창 전역을 쓰지 않는다).
// 결은 「내 날짜」(.sd)를 그대로 잇는다. 인라인 스타일을 쓰지 않는다(막대는 <progress>).
import { GUEST_OWNER, ARRIVAL_ORIGIN, seoulDay, addDays } from './settle-shape.mjs';
import { ARRIVAL_CHECKED, ARRIVAL_PAST_DAYS, ARRIVAL_FUTURE_DAYS, ARRIVAL_GROUPS, FIRST72_IDS, first72Summary, subCalendarMonths, createArrivalPlan, createArrivalChecklistStore, createArrival, isEmptyArrival, setArrivalDate, toggleArrival, arrivalTaskState } from './settle-90d.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (p) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
const GO = svg('<path d="M4 10h11.5M11 5.5 15.5 10 11 14.5"/>');
const BACK = svg('<path d="M12.5 4.5 7 10l5.5 5.5"/>');
const PLANE = svg('<path d="M3.5 11.5 16.5 4l-3 12-3.8-4z"/><path d="m9.7 12 6.8-8"/>');
const QUICK = Object.freeze([{ id: 'today', day: (t) => t, ko: '오늘 입국', en: 'Today' }, { id: 'weeks2', day: (t) => addDays(t, -14), ko: '2주 전', en: '2 weeks ago' }, { id: 'month1', day: (t) => subCalendarMonths(t, 1), ko: '한 달 전', en: 'A month ago' }]);
const KIND = { legal: { ko: '법정 기한', en: 'Legal deadline' }, advice: { ko: '권장', en: 'Suggested' }, check: { ko: '확인', en: 'Check' }, event: { ko: '이사했을 때', en: 'If you move' } };
export const ARRIVAL_NOTICE = Object.freeze({ ko: '법정 기한과 예외는 출입국·기관 공고에 따라 달라질 수 있으니 실제 신청 전 하이코리아와 학교 국제처에서 확인하세요.', en: 'Deadlines and exceptions can change with official notices. Before you apply, check HiKorea and your school’s international office.' });

const ctx = (view) => {
  const en = view.lang === 'en', today = seoulDay(view.now), ui = view.ui || {};
  return { en, today, ui, L: (ko, e) => (en ? e : ko), P: (o) => (en ? o.en : o.ko), plan: createArrivalPlan({ arrivalDate: view.arrival.arrivalDate, completedIds: view.arrival.done, today }), tasks: view.tasks || [] };
};
const dateText = (d) => d.replaceAll('-', '.');
function leftText(T, n) {
  if (!T.en) return n > 0 ? `${n}일 남음` : n === 0 ? '오늘' : `${-n}일 지남`;
  return n === 0 ? 'Today' : `${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'} ${n > 0 ? 'left' : 'past'}`;
}

function summary(T) {
  const n = T.plan.nextLegal;
  const next = n ? `<p class="sd-hero-k">${T.L('입국일 기준 90일 기한 (장기 체류 입국 시)', '90-day deadline from arrival (long-term entry)')}</p><p class="sd-arr-next"><b>${esc(T.P(n.title))}</b><span>${leftText(T, n.daysLeft)} <time datetime="${n.dueDate}">${dateText(n.dueDate)}</time></span></p><p class="sd-fine">${T.L('입국 뒤 체류자격 변경·부여 허가로 90일을 넘겨 머문다면 허가를 받는 날 바로 등록해요.', 'If you change or obtain a long-term status after entry, register when permission is granted.')}</p>`
    : T.plan.items.find((i) => i.id === 'arc-apply').done ? `<p class="sd-arr-ok">${T.L('외국인등록 신청을 마쳤어요', 'Residence card application marked done')}</p><p class="sd-hero-k">${T.L('이사하면 체류지 변경은 따로 신고하세요.', 'If you move, report your new address separately.')}</p>`
      : `<p class="sd-hero-k">${T.L('입국일을 넣으면 날짜를 세어 드려요', 'Enter your arrival date to see each deadline')}</p>`;
  return `<div class="sd-hero sd-arr-sum" data-tone="${n && ['overdue', 'urgent'].includes(n.status) ? 'soon' : 'none'}">${next}
<p class="sd-arr-count"><span>${T.L('전체 할 일', 'All steps')}</span> ${T.L(`${T.plan.doneCount} / ${T.plan.totalCount} 완료`, `${T.plan.doneCount} of ${T.plan.totalCount} done`)}</p>
<progress class="sd-bar" max="${T.plan.totalCount}" value="${T.plan.doneCount}" aria-label="${T.L('완료한 절차', 'Steps done')}"></progress></div>`;
}
function item(T, m, workPost) {
  const when = m.dueDate ? `${m.done ? '' : `<b class="sd-arr-left">${leftText(T, m.daysLeft)}</b> `}<time datetime="${m.dueDate}">${dateText(m.dueDate)}</time>`
    : m.refDate ? `${T.L('참고일(입국 6개월 뒤)', 'Reference: 6 months after entry')} <time datetime="${m.refDate}">${dateText(m.refDate)}</time>`
    : m.when ? esc(T.P(m.when)) : m.offset === null ? T.L('날짜 정해지지 않음', 'No fixed date') : T.L('입국일을 넣어 주세요', 'Enter your arrival date');
  const task = arrivalTaskState(m, T.tasks), name = `<span class="sr-only"> · ${esc(T.P(m.title))}</span>`;
  const calc = m.id === 'part-time-permit' && workPost ? `<button type="button" class="sd-txt" id="sd-arr-work" data-action="postOpen" data-id="${esc(workPost)}">${T.L('내 아르바이트 가능 시간 보기', 'Check my part-time hours')}</button>` : '';
  return `<li class="sd-arr-item" data-status="${m.status}"${m.status === 'overdue' || m.status === 'urgent' ? ' data-tone="soon"' : ''}>
<p class="sd-arr-top"><span>${esc(T.P(KIND[m.kind]))}</span><span class="sd-arr-due">${when}</span></p><h3>${esc(T.P(m.title))}</h3>
<p class="sd-arr-prep"><b>${T.L('준비물', 'Bring')}</b> ${esc(T.P(m.prep))}</p><p class="sd-fine">${esc(T.P(m.note))}</p>
${task.clash ? `<p class="sd-fine sd-arr-clash">${task.task.day ? T.L('내 날짜에 다른 날짜 일정이 있어요', 'My dates has this on another date') : T.L('내 날짜에 날짜 없는 같은 일정이 있어요', 'My dates has this without a date')}</p>` : ''}
<div class="sd-ed-acts"><button type="button" class="sd-btn sd-arr-done" id="sd-arr-done-${m.id}" data-action="arrivalToggle" data-id="${m.id}" aria-pressed="${m.done}">${m.done ? T.L('완료함', 'Done') : T.L('완료로 표시', 'Mark as done')}${name}</button>
${task.act === 'in' ? `<button type="button" class="sd-txt sd-arr-in" id="sd-arr-add-${m.id}" data-action="arrivalAdd" data-id="${m.id}" aria-disabled="true">${T.L('내 날짜에 있음', 'In My dates')}${name}</button>` : `<button type="button" class="sd-txt" id="sd-arr-add-${m.id}" data-action="arrivalAdd" data-id="${m.id}"${m.offset !== null && (!m.dueDate || T.ui.error) ? ' disabled' : ''}>${task.act === 'update' ? T.L('내 날짜 기한 맞추기', 'Update date in My dates') : task.clash ? T.L('이 기한도 새로 넣기', 'Add this deadline too') : T.L('내 날짜 할 일에 넣기', 'Add to My dates tasks')}${name}</button>`}${calc}
<a class="sd-arr-src" href="${esc(m.source.url)}" target="_blank" rel="noopener noreferrer">${esc(T.P(m.source))}<span class="sr-only"> (${T.L('새 탭에서 열림', 'opens in new tab')})</span></a></div></li>`;
}

// 첫 72시간 묶음 머리글 아래 일괄 추가 바. 입국일이 없으면 날짜를 셀 수 없어 단추를 막고 까닭을 한 줄로 알린다.
function batch(T) {
  const f = first72Summary(T.plan, T.tasks);
  if (!T.plan.valid) return `<div class="sd-arr-batch"><button type="button" class="sd-btn" id="sd-arr-add72" data-action="arrivalAdd72" disabled aria-describedby="sd-arr-add72-hint">${T.L('첫 72시간 4가지 한 번에 내 날짜에 넣기', 'Add all 4 first-72h steps to My dates')}</button>
<p class="sd-fine sd-arr-batch-hint" id="sd-arr-add72-hint">${T.L('위에서 입국일(또는 오늘 입국)을 고르면 첫 72시간 4가지를 날짜와 함께 한 번에 넣을 수 있어요.', 'Pick your arrival date (or Today) above to add all 4 first-72h steps with dates at once.')}</p></div>`;
  if (f.allSynced) return `<div class="sd-arr-batch" data-state="synced"><button type="button" class="sd-txt sd-arr-in" id="sd-arr-add72" data-action="arrivalAdd72" aria-disabled="true">${T.L('첫 72시간 4가지 모두 내 날짜에 있음', 'All 4 first-72h steps are in My dates')}</button></div>`;
  return `<div class="sd-arr-batch"><button type="button" class="sd-btn" id="sd-arr-add72" data-action="arrivalAdd72">${T.L('첫 72시간 4가지 한 번에 내 날짜에 넣기', 'Add all 4 first-72h steps to My dates')}</button></div>`;
}
// 일괄 추가 뒤 알림. 넣은 수와 멈춘 까닭(한도, 실패)을 그대로 말한다.
function batchNote(T, b) {
  const n = b.added + b.updated;
  if (b.stop === 'full') return n ? T.L(`할 일이 가득 차서 ${n}가지만 넣었어요. 내 날짜에서 끝낸 일을 지운 뒤 다시 눌러 주세요.`, `Your list is full, so only ${n} were added. Remove finished tasks in My dates, then try again.`)
    : T.L('할 일이 가득 찼어요. 내 날짜에서 끝낸 일을 지워 주세요.', 'Your list is full. Remove finished tasks in My dates.');
  if (b.stop === 'fail') return n ? T.L(`${n}가지를 넣은 뒤 멈췄어요. 잠시 뒤 다시 눌러 주세요.`, `Stopped after adding ${n}. Please try again shortly.`)
    : T.L('지금은 넣지 못했어요. 잠시 뒤 다시 해 주세요.', 'Could not add it right now. Please try again shortly.');
  if (!n) return T.L('이미 내 날짜 할 일에 있어요.', 'Already in My dates.');
  return b.updated ? T.L(`첫 72시간 할 일을 내 날짜에 맞췄어요. 새로 넣은 것 ${b.added}가지, 날짜를 맞춘 것 ${b.updated}가지예요.`, `First-72h steps are in My dates: ${b.added} added, ${b.updated} dates updated.`)
    : T.L(`첫 72시간 ${b.added}가지를 내 날짜 할 일에 넣었어요.`, `Added ${b.added} first-72h steps to My dates tasks.`);
}

/** view: { lang, now, arrival, tasks, persisted, waiting, workPost, ui: { error, draft, note } } */
export function renderArrival(view) {
  const T = ctx(view);
  const top = `<button type="button" class="sd-back" id="sd-arr-back" data-action="nav" data-page="settle">${BACK}${T.L('내 날짜', 'My dates')}</button><h1 class="sd-title page-title" id="sd-arr-title" tabindex="-1">${T.L('입국 첫 90일', 'First 90 days in Korea')}</h1>`;
  const open = `<section class="sd sd-arr" data-lang="${T.en ? 'en' : 'ko'}" aria-labelledby="sd-arr-title">${top}`;
  if (view.waiting) return `${open}<div class="sd-hero" data-tone="none"><p class="sd-hero-e" role="status">${T.L('계정을 확인하는 중이에요.', 'Checking your account.')}</p></div></section>`;
  const value = typeof T.ui.draft === 'string' ? T.ui.draft : view.arrival.arrivalDate || '';
  return `${open}<div class="sd-arr-when"><label class="sd-lab" for="sd-arr-date">${T.L('한국에 들어온 날', 'Date you entered Korea')}</label>
<input class="sd-in" type="date" id="sd-arr-date" data-action="arrivalDate" value="${esc(value)}" min="${addDays(T.today, -ARRIVAL_PAST_DAYS)}" max="${addDays(T.today, ARRIVAL_FUTURE_DAYS)}"${T.ui.error ? ' aria-invalid="true" aria-describedby="s90-err"' : ''}></div>
<div id="sd-arr-body">${body(T, view)}</div></section>`;
}
// 넣을 수 없는 입국일의 까닭. 정착 화면과 내 길 날짜 칸이 같은 글을 쓴다.
const DATE_ERR = ['입국일을 다시 확인해 주세요. 2년 전부터 1년 뒤까지 넣을 수 있어요.', 'Please check the date. You can enter from 2 years ago to 1 year ahead.'];
// 날짜 칸 아래 전부. 날짜를 치는 동안 칸을 다시 만들지 않게 이 부분만 바꿔 그린다.
function body(T, view) {
  const err = T.ui.error ? `<p class="sd-err" id="s90-err" role="alert">${T.L(...DATE_ERR)}</p>` : '';
  const quick = QUICK.map((q, i) => `<button type="button" class="sd-quick-btn" id="sd-arr-q${i}" data-action="arrivalQuick" data-value="${q.id}" aria-pressed="${view.arrival.arrivalDate === q.day(T.today)}">${T.P(q)}</button>`).join('');
  const add = { added: ['내 날짜 할 일에 넣었어요.', 'Added to My dates tasks.'], dup: ['이미 내 날짜 할 일에 있어요.', 'Already in My dates.'], updated: ['내 날짜 할 일의 날짜를 맞췄어요.', 'Updated the date in My dates.'], full: ['할 일이 가득 찼어요. 내 날짜에서 끝낸 일을 지워 주세요.', 'Your list is full. Remove finished tasks in My dates.'], fail: ['지금은 넣지 못했어요. 잠시 뒤 다시 해 주세요.', 'Could not add it right now. Please try again shortly.'] }[T.ui.note];
  const note = T.ui.note === 'batch' && T.ui.batch ? batchNote(T, T.ui.batch) : add ? T.L(add[0], add[1]) : '';
  return `${err}<div class="sd-quick" role="group" aria-label="${T.L('빠른 설정', 'Quick set')}">${quick}</div>
${summary(T)}${note ? `<p class="sd-arr-note" role="status">${esc(note)}</p>` : ''}
<p class="sd-fine sd-arr-guide">${T.L('「내 날짜」는 체류 만료일과 할 일을 한곳에 모아 보는 화면이에요. 필요한 항목만 넣어 두세요.', '“My dates” keeps your stay expiry date and tasks in one place. Add only the items you need.')}</p>
${ARRIVAL_GROUPS.map((g) => `<section class="sd-arr-group" data-group="${g.id}" aria-labelledby="sd-arr-g-${g.id}"><h2 class="sd-arr-gh" id="sd-arr-g-${g.id}"${g.id === 'first72' ? ' tabindex="-1"' : ''}>${esc(T.P(g))}</h2>${g.id === 'first72' ? batch(T) : ''}<ol class="sd-arr-list">${g.ids.map((id) => item(T, T.plan.items.find((m) => m.id === id), view.workPost)).join('')}</ol></section>`).join('')}
<p class="sd-fine">${T.P(ARRIVAL_NOTICE)}</p><p class="sd-fine">${T.L('공식 안내 확인일', 'Official guidance checked')} ${dateText(ARRIVAL_CHECKED)}</p>
<p class="sd-fine"${view.persisted ? '' : ' role="status"'}>${view.persisted && view.shared ? T.L('입국일은 이 기기의 다른 SYNK 앱에서도 쓰여요. 완료 표시는 이 탭에만 있고, 탭을 닫거나 로그아웃하면 사라져요.', 'Your arrival date is also used by other SYNK apps on this device. Checks stay in this tab only and disappear when you close the tab or sign out.') : view.persisted ? T.L('넣은 값은 이 탭에만 있어요. 탭을 닫거나 로그아웃하면 사라져요.', 'Kept in this tab only. It disappears when you close the tab or sign out.') : T.L('이 브라우저에서는 저장할 수 없어 지금 화면에서만 기억해요.', 'This browser cannot store it, so it is kept on this screen only.')}</p>
${isEmptyArrival(view.arrival) ? '' : `<button type="button" class="sd-txt sd-clear" id="sd-arr-clear" data-action="arrivalClear">${T.L('입국일과 완료 표시 지우기', 'Remove date and checks')}</button>`}`;
}

export function renderArrivalEntry(view) {
  const T = ctx(view), n = T.plan.nextLegal;
  const title = view.waiting ? T.L('계정을 확인하는 중이에요', 'Checking your account') : !T.plan.valid ? T.L('입국일을 넣고 할 일을 확인하세요', 'Enter your arrival date to see what to do') : n ? `${T.P(n.title)} ${leftText(T, n.daysLeft)}` : T.L('할 일을 이어서 확인하세요', 'Continue your checklist');
  const sub = view.waiting ? '' : T.L(`${T.plan.doneCount} / ${T.plan.totalCount} 완료`, `${T.plan.doneCount} of ${T.plan.totalCount} done`);
  return `<section class="sd-entry sd-arr-entry" aria-label="${T.L('입국 첫 90일', 'First 90 days')}"><button type="button" class="sd-entry-btn" id="sd-arr-entry" data-action="arrivalOpen"${!view.waiting && n && n.status !== 'upcoming' ? ' data-tone="soon"' : ''}><span class="sd-obj" data-obj="arrival" aria-hidden="true">${PLANE}</span><span class="sd-entry-t"><small>${T.L('입국 첫 90일', 'First 90 days in Korea')}</small><b>${esc(title)}</b><span>${esc(sub)}</span></span><span class="sd-entry-go" aria-hidden="true">${GO}</span></button></section>`;
}

/** @param d { root, session, storage, render, go, say, lang, confirm, now, signedOut, tasks(), addTask({ text, day, origin, itemId }), updateTaskDay({ id, day }), enabled(), workPost } */
export function createArrivalController(d) {
  const store = createArrivalChecklistStore(d.storage);
  let ui = {};
  const L = (ko, en) => (d.lang() === 'en' ? en : ko);
  const today = () => seoulDay(d.now());
  const ownerNow = () => d.session.status().accountId || GUEST_OWNER;
  // 이 화면을 쓰는 사람인지. 입구 카드와 열기가 같은 조건을 본다.
  const enabled = () => !d.enabled || d.enabled();
  const focus = (id) => d.root.querySelector('#' + id)?.focus();
  const mismatch = () => { const o = store.owner(); return o !== GUEST_OWNER && o !== ownerNow(); };
  const waiting = () => mismatch() && store.hasData();
  const mine = () => (mismatch() ? createArrival() : store.get());
  // 「내 날짜」와 같은 주인 규칙: 손님 값은 로그인한 계정이 이어받고, 다른 계정이나 확실한 로그아웃이면 지운다.
  function sync() {
    const now = ownerNow(), saved = store.owner();
    if (saved === now) return false;
    if (saved === GUEST_OWNER) { store.setOwner(now); return false; }
    if (now === GUEST_OWNER && !d.signedOut()) return false;
    const had = store.hasData();
    store.clear(); if (now !== GUEST_OWNER) store.setOwner(now);
    ui = {};
    return had;
  }
  function write(next) {
    if (waiting()) return false;
    if (mismatch()) { store.clear(); if (ownerNow() !== GUEST_OWNER) store.setOwner(ownerNow()); }
    const was = mine().arrivalDate;
    store.set(next); if (next.arrivalDate !== was) d.told?.(next.arrivalDate); // 완료 표시만 누르신 것으로는 날을 알리지 않는다
    return true;
  }
  const view = () => ({ lang: d.lang(), now: d.now(), arrival: mine(), tasks: d.tasks(), persisted: store.persisted(), shared: !!d.shared?.(), waiting: waiting(), workPost: d.workPost || null, ui });
  function sayDate(next) {
    const n = createArrivalPlan({ arrivalDate: next.arrivalDate, completedIds: next.done, today: today() }).nextLegal;
    d.say(n ? L(`입국일을 저장했어요. ${n.title.ko} ${n.dueDate}`, `Arrival date saved. ${n.title.en} ${n.dueDate}`) : L('입국일을 바꿨어요.', 'Arrival date updated.'));
  }
  function setDay(day, focusId) {
    let next;
    try { next = setArrivalDate(mine(), day, today()); } catch { ui = { error: true, draft: String(day ?? '') }; d.render(false); focus('sd-arr-date'); return; }
    if (!write(next)) return;
    ui = {}; d.render(false); focus(focusId);
    sayDate(next);
  }
  const actions = {
    arrivalOpen() { if (!enabled()) return; ui = {}; d.go('arrival'); },
    arrivalQuick(el) { const q = QUICK.find((x) => x.id === el.dataset.value); if (q) setDay(q.day(today()), el.id); },
    arrivalKnown(el) { setDay(el.dataset.value, 'today-arr-date'); }, // 다른 앱에서 정하신 날을 한 번에 넣는다
    arrivalToggle(el) {
      let next;
      try { next = toggleArrival(mine(), el.dataset.id); } catch { return; }
      if (!write(next)) return;
      ui = {}; d.render(false); focus(el.id);
      d.say(next.done.includes(el.dataset.id) ? L('완료로 표시했어요.', 'Marked as done.') : L('완료 표시를 풀었어요.', 'Marked as not done.'));
    },
    arrivalAdd(el) {
      const m = createArrivalPlan({ arrivalDate: mine().arrivalDate, completedIds: mine().done, today: today() }).items.find((i) => i.id === el.dataset.id);
      if (!m || waiting() || (m.offset !== null && !m.dueDate)) return;
      if (ui.error && m.dueDate) { focus('sd-arr-date'); return; }
      const s = arrivalTaskState(m, d.tasks());
      const r = s.act === 'update' ? d.updateTaskDay({ id: s.task.id, day: m.dueDate }) : s.act === 'in' ? 'dup' : d.addTask({ text: L(m.title.ko, m.title.en), day: m.dueDate, origin: ARRIVAL_ORIGIN, itemId: m.id });
      ui = { note: r }; d.render(false); focus(el.id);
      const note = d.root.querySelector('.sd-arr-note'); if (note) d.say(note.textContent);
    },
    // 첫 72시간 네 가지를 한 번에: 없으면 넣고, 이 화면이 넣은 것은 날짜를 맞춘다. 할 일이 가득 차거나 실패하면 거기서 멈추고 넣은 수를 그대로 알린다.
    arrivalAdd72() {
      const a = mine(), plan = createArrivalPlan({ arrivalDate: a.arrivalDate, completedIds: a.done, today: today() });
      if (waiting() || !plan.valid) return;
      if (ui.error) { focus('sd-arr-date'); return; }
      const b = { added: 0, updated: 0, stop: null };
      for (const id of FIRST72_IDS) {
        const m = plan.items.find((i) => i.id === id), s = arrivalTaskState(m, d.tasks());
        if (s.act === 'in') continue;
        const r = s.act === 'update' ? d.updateTaskDay({ id: s.task.id, day: m.dueDate }) : d.addTask({ text: L(m.title.ko, m.title.en), day: m.dueDate, origin: ARRIVAL_ORIGIN, itemId: m.id });
        if (r === 'added') b.added++; else if (r === 'updated') b.updated++; else { b.stop = r === 'full' ? 'full' : 'fail'; break; }
      }
      ui = { note: 'batch', batch: b }; d.render(false); focus('sd-arr-add72');
      d.say(batchNote({ L }, b));
    },
    arrivalClear() {
      if (waiting() || !d.confirm(L('입국일과 완료 표시를 지울까요?', 'Remove your arrival date and checks?'))) return;
      const was = mine().arrivalDate;
      store.clear(); sync(); ui = {}; if (was) d.told?.(null); d.render(false); focus('sd-arr-date'); d.say(L('지웠어요.', 'Removed.'));
    }
  };
  return {
    actions, sync,
    page: () => renderArrival(view()), cardHtml: () => (enabled() ? renderArrivalEntry(view()) : ''),
    /** 내 길 4걸음이 읽는 입국일과 완료 표시(읽기만 한다). */
    snapshot: () => mine(),
    /** 넣을 수 없는 날짜를 받은 동안의 까닭 글(없으면 빈 글). 내 길 날짜 칸이 판을 다시 그리지 않고 칸 아래에 붙인다. */
    dateError: () => (ui.error ? L(...DATE_ERR) : ''),
    clear() { store.clear(); ui = {}; },
    /** 「로그인 전 임시 자료 초기화」: 값의 주인이 손님일 때만 비운다(계정 확인 중에 손님으로 보여도 계정 기록은 남긴다). */
    clearGuest() { if (store.owner() === GUEST_OWNER) { store.clear(); ui = {}; } },
    /** commit: 내 길 날짜 칸이 칸을 떠나거나 Enter로 확정할 때. 그때는 덜 친 날짜와 1000년 앞 날짜도 넣을 수 없는 날로 알린다(검수 path-c-move-1216c FA4). */
    change(el, { commit = false } = {}) {
      if (el?.dataset?.action !== 'arrivalDate') return false;
      // 치는 도중의 값(브라우저가 못 읽은 칸, 0002년)은 받지 않는다. 칸을 비우면 입국일도 비운다.
      const day = String(el.value || '').trim(), partial = Boolean(el.validity?.badInput);
      if (!commit && (partial || (day && day < '1000'))) return true;
      // 빈 칸인데 저장된 날도 없으면 비울 것이 없다. 까닭 글만 걷고 「비웠어요」는 읽지 않는다.
      const nothing = !day && !partial && !mine().arrivalDate;
      let next = null;
      if (!partial && !nothing) { try { next = setArrivalDate(mine(), day || null, today()); } catch { /* 아래에서 알린다 */ } }
      if (next && !write(next)) return true;
      const ok = Boolean(next) || nothing;
      ui = ok ? {} : { error: true, draft: day };
      if (ok) { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); } else { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', 's90-err'); }
      const box = d.root.querySelector('#sd-arr-body');
      if (box) { const v = view(); box.innerHTML = body(ctx(v), v); }
      if (next) { if (day) sayDate(next); else d.say(L('입국일을 비웠어요.', 'Arrival date cleared.')); }
      return true;
    }
  };
}
