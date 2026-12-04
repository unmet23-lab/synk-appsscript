// PATH 정착 동행 1조각 「내 날짜」의 앱 쪽 조정자. app.mjs가 그리기 · 화면 옮기기 · 계정 세션을 넘겨 만든다(ask-app.mjs와 같은 자리).
// 이 파일은 창 전역(confirm · sessionStorage · Blob)을 직접 쓰지 않고 넘겨받은 것만 쓴다(app.test.mjs의 가짜 DOM에서도 같은 코드가 돈다).
// 넣은 값은 이 탭(sessionStorage)에만 두고 서버로 보내지 않는다. 다른 계정으로 바뀌거나 로그아웃한 것이 확실하면 지운다.
import {
  DATE_KEYS, ROW_KEYS, GUEST_OWNER, createSettle, createSettleStore, seoulDay, setDate, setCap, addWork, clearWork,
  addTask, toggleTask, removeTask, tidySettle, workNow, hoursText, settleIcs, isEmptySettle, inRange, ARRIVAL_ORIGIN
} from './settle-shape.mjs';
import { renderSettle, renderSettleEntry, QUICK_TASKS } from './settle-ui.mjs';

const freshUi = () => ({ hero: null, edit: null, draft: {}, errors: {}, taskText: '', taskDay: '', taskError: null, icsNote: null, inherited: false, pop: false });
const WORK_STEPS = [-1, 1, 2];

/**
 * @param d { root, session, storage, render(focus), go(page), say(text), lang(), confirm(text), now(), signedOut(), download(text, filename, type), links() }
 *   signedOut(): 로그아웃이 확실한지(계정 상태가 'signed-out' · 'unconfigured'). 시작 직후나 계정 확인이 실패한 동안은 false다.
 *   links(): 쪽 아래에 둘 공식 안내([{ title: { ko, en }, url }]). 확인한 날을 관리하는 content.mjs의 것을 넘겨받는다.
 */
export function createSettleController(d) {
  const store = createSettleStore(d.storage);
  let ui = freshUi(), shownDay = null;
  const L = (ko, en) => (d.lang() === 'en' ? en : ko);
  const today = () => seoulDay(d.now());
  const ownerNow = () => d.session.status().accountId || GUEST_OWNER;
  const q = (sel) => d.root.querySelector(sel);
  const focus = (...ids) => { for (const id of ids) { const el = id && q('#' + id); if (el && !el.disabled) { el.focus(); return; } } };

  /**
   * 주인을 맞춘다. 지웠으면 true.
   * - 손님이 넣은 값은 로그인한 계정이 이어받는다(이어받았다고 한 번 알린다: 공용 기기에서 앞 사람의 값일 수 있다).
   * - 다른 계정으로 바뀌었거나 로그아웃이 확실하면 지우고, 열어 둔 칸과 치던 글도 비운다.
   * - 계정 주인의 값이 있는데 지금 손님으로 보이고 로그아웃이 확실하지 않으면(시작 직후, 계정 확인 실패) 지우지 않고 가린다.
   */
  function sync() {
    const now = ownerNow(), saved = store.owner();
    if (saved === now) return false;
    // 이어받았다는 알림은 화면에 보이는 값이 있을 때만 켠다(0으로 되돌린 시간, 지난 주 기록만 남은 탭은 이어받을 것이 없다).
    if (saved === GUEST_OWNER) { const had = shows(); store.setOwner(now); if (had) ui.inherited = true; return false; }
    if (now === GUEST_OWNER && !d.signedOut()) return false;
    const had = store.hasData();
    store.clear(); if (now !== GUEST_OWNER) store.setOwner(now);
    ui = freshUi();
    return had;
  }
  /** 저장된 값의 주인이 지금 사람이 아니라서 가리는 중인지. 가리는 동안에는 읽지도 쓰지도 않는다. */
  const mismatch = () => { const o = store.owner(); return o !== GUEST_OWNER && o !== ownerNow(); };
  /** 저장된 값 가운데 화면에 보이는 것이 있는지(주인과 상관없이). */
  const shows = () => !isEmptySettle(tidySettle(store.get(), today()), today());
  const waiting = () => mismatch() && shows();
  const mine = () => (mismatch() ? createSettle() : tidySettle(store.get(), today()));
  function write(next) {
    if (waiting()) return false;
    // 넣은 것이 없는 채 주인 표시만 남았으면(로그인했다가 아무것도 안 넣고 상태가 바뀐 탭) 지금 사람의 것으로 새로 시작한다.
    if (mismatch()) { const now = ownerNow(); store.clear(); if (now !== GUEST_OWNER) store.setOwner(now); }
    store.set(tidySettle(next, today()));
    return true;
  }
  const view = () => {
    shownDay = today();
    const settle = mine();
    // 이어받은 값을 다 지웠으면 알림도 끝난다(그 뒤 본인이 넣는 값에 다시 뜨지 않게).
    if (ui.inherited && isEmptySettle(settle, shownDay)) ui.inherited = false;
    return { lang: d.lang(), settle, now: d.now(), persisted: store.persisted(), waiting: waiting(), links: d.links ? d.links() : [], ui };
  };
  /** 브라우저가 못 읽은 값(숫자 칸의 「20-」, 날짜 칸의 없는 날)은 value가 빈 글로 온다. 빈칸으로 보지 않고 틀린 값으로 본다. */
  const badInput = (el) => !!(el && el.validity && el.validity.badInput);
  const savedSay = (text) => d.say(store.persisted() ? text : L('이 브라우저에서는 저장할 수 없어 지금 화면에서만 기억해요.', 'This browser cannot store it, so it is kept on this screen only.'));

  function saveDate(key) {
    const el = q('#sd-in-' + key), value = String((el ? el.value : ui.draft[key]) ?? '').trim();
    if (badInput(el)) { ui.errors = { ...ui.errors, [key]: 'badDay' }; d.render(false); focus('sd-in-' + key); return; }
    if (!value) { ui.errors = { ...ui.errors, [key]: 'needDay' }; d.render(false); focus('sd-in-' + key); return; }
    let next;
    try { next = setDate(mine(), key, value, today()); } catch { ui.errors = { ...ui.errors, [key]: 'badDay' }; ui.draft = { ...ui.draft, [key]: value }; d.render(false); focus('sd-in-' + key); return; }
    if (!write(next)) return;
    ui = { ...ui, edit: null, hero: key, draft: {}, errors: {}, icsNote: null, pop: true };
    d.render(false); focus('sd-edit-' + key);
    savedSay(L('날짜를 저장했어요.', 'Date saved.'));
  }
  function saveCap() {
    const el = q('#sd-in-work'), raw = String((el ? el.value : ui.draft.work) ?? '').trim();
    let next;
    try {
      // 넣은 적 없는 허가 시간을 빈칸으로 저장하면 지운 것이 없으니 오류로 보인다(날짜 줄의 빈 저장과 같다).
      if (raw === '' && !badInput(el) && mine().work.cap === null) { ui.errors = { ...ui.errors, work: 'needCap' }; ui.draft = { ...ui.draft, work: raw }; d.render(false); focus('sd-in-work'); return; }
      if (badInput(el) || (raw !== '' && !/^\d{1,3}$/.test(raw))) throw new RangeError('cap');
      next = setCap(mine(), raw === '' ? null : Number(raw));
    } catch { ui.errors = { ...ui.errors, work: 'badCap' }; ui.draft = { ...ui.draft, work: raw }; d.render(false); focus('sd-in-work'); return; }
    if (!write(next)) return;
    const { work: _w, ...draft } = ui.draft, { work: _e, ...errors } = ui.errors;
    ui = { ...ui, draft, errors, hero: 'work', icsNote: null, pop: true };
    d.render(false); focus('sd-save-work');
    savedSay(raw === '' ? L('허가 시간을 비웠어요.', 'Permit hours cleared.') : L(`허가 시간을 ${Number(raw)}시간으로 저장했어요.`, `Permit hours saved as ${Number(raw)}.`));
  }
  function addOne(text, day, backTo) {
    let r;
    try { r = addTask(mine(), { text, day: day || null }, today()); } catch (err) {
      ui.taskError = err?.message === 'day' ? 'badDay' : 'needText';
      d.render(false); focus(err?.message === 'day' ? 'sd-task-day' : 'sd-task-text'); return false;
    }
    if (r.full) { ui.taskError = 'full'; d.render(false); focus(backTo, 'sd-task-text'); return false; }
    if (!write(r.settle)) return false;
    ui.taskError = null;
    return true;
  }

  /** 할 일의 날짜 칸을 고치면 값을 담고, 날짜 오류가 떠 있었으면 다시 그리지 않고 그 표시만 걷는다. */
  function taskDayTyped(el) {
    ui.taskDay = el.value;
    if (ui.taskError === 'badDay') { ui.taskError = null; el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); q('#sd-task-err')?.remove(); }
  }

  const actions = {
    settleOpen() { ui = { ...freshUi(), inherited: ui.inherited }; d.go('settle'); },
    settlePick(el) {
      if (!ROW_KEYS.includes(el.dataset.id)) return;
      ui.pop = ui.hero !== el.dataset.id; ui.hero = el.dataset.id; ui.icsNote = null;
      d.render(false); focus('sd-pick-' + el.dataset.id);
    },
    settleEdit(el) {
      const key = el.dataset.id;
      if (!ROW_KEYS.includes(key) || waiting()) return;
      // 큰 판의 「날짜 넣기」 · 「날짜 고치기」(data-open)는 열기만 한다. 이미 열려 있으면 치던 값을 두고 칸으로 초점만 옮긴다.
      if (el.dataset.open === '1' && ui.edit === key) { focus('sd-in-' + key); return; }
      const open = ui.edit !== key;
      ui = { ...ui, edit: open ? key : null, draft: {}, errors: {} };
      d.render(false);
      if (open) focus('sd-in-' + key); else focus('sd-edit-' + key);
    },
    settleSave(el) {
      const key = el.dataset.id;
      if (DATE_KEYS.includes(key)) saveDate(key); else if (key === 'work') saveCap();
    },
    settleUnset(el) {
      const key = el.dataset.id;
      if (!ROW_KEYS.includes(key)) return;
      if (!write(key === 'work' ? clearWork(mine()) : setDate(mine(), key, null, today()))) return;
      ui = { ...ui, edit: null, draft: {}, errors: {}, hero: ui.hero === key ? null : ui.hero, icsNote: null };
      d.render(false); focus('sd-edit-' + key);
      savedSay(L('지웠어요.', 'Removed.'));
    },
    settleWork(el) {
      const delta = Number(el.dataset.value);
      if (!WORK_STEPS.includes(delta)) return;
      if (!write(addWork(mine(), delta, today()))) return;
      ui.pop = ui.hero !== 'work'; ui.hero = 'work'; ui.icsNote = null;
      const id = el.id;
      d.render(false); focus(id, 'sd-work-p1', 'sd-hero-go');
      const h = hoursText(workNow(mine(), today()).halves);
      savedSay(L(`이번 주에 적은 시간 ${h}시간`, `${h} hours logged this week`));
    },
    settleIcs(el) {
      const key = el.dataset.id, day = mine()[key];
      if (!DATE_KEYS.includes(key) || !day || day < today()) return;
      let ok = false;
      // 체류 기간에만 넘겨받은 하이코리아 주소를 붙인다. TOPIK의 공식 주소는 확인한 날 관리 목록에 없어 싣지 않는다.
      const url = key === 'stayEnd' ? ((d.links ? d.links() : [])[0]?.url ?? null) : null;
      try { d.download(settleIcs(key, day, d.lang(), d.now(), url), `path-${key === 'topikEnd' ? 'topik' : 'stay'}-${day}.ics`, 'text/calendar;charset=utf-8'); ok = true; } catch { ok = false; }
      ui.icsNote = ok ? key : 'fail';
      d.render(false); focus('sd-hero-go');
      d.say(ok ? L('달력 파일 내려받기를 시작했어요. 달력에 일정이 들어갔는지 확인하세요.', 'The calendar file download has started. Check that the date is in your calendar.') : L('이 브라우저에서는 달력 파일을 내려받지 못했어요.', 'This browser could not download the calendar file.'));
    },
    settleTaskAdd() {
      const dayEl = q('#sd-task-day');
      const text = String(q('#sd-task-text')?.value ?? ui.taskText ?? ''), day = String(dayEl?.value ?? ui.taskDay ?? '');
      ui.taskText = text; ui.taskDay = day;
      if (badInput(dayEl)) { ui.taskError = 'badDay'; d.render(false); focus('sd-task-day'); return; }
      if (!addOne(text, day, 'sd-task-add')) return;
      ui.taskText = ''; ui.taskDay = '';
      d.render(false); focus('sd-task-text');
      savedSay(L('할 일을 넣었어요.', 'Task added.'));
    },
    settleQuick(el) {
      const item = QUICK_TASKS[Number(el.dataset.value)];
      if (!item) return;
      if (!addOne(L(item.ko, item.en), null, el.id)) return;
      // 초점을 글 칸으로 보내지 않는다(휴대폰에서 누를 때마다 자판이 뜬다). 남은 빠른 일 단추, 없으면 「넣기」로 둔다.
      const at = Number(el.dataset.value), order = QUICK_TASKS.map((_, i) => 'sd-quick-' + ((at + 1 + i) % QUICK_TASKS.length));
      d.render(false); focus(...order, 'sd-task-add');
      savedSay(L('할 일을 넣었어요.', 'Task added.'));
    },
    settleTaskRemove(el) {
      const id = el.dataset.id, at = mine().tasks.findIndex((t) => t.id === id);
      if (at < 0) return;
      // 화면의 순서(지난 일이 먼저)에서 몇 번째였는지로 다음 초점을 정한다.
      const shown = [...d.root.querySelectorAll('.sd-x')].findIndex((b) => b.dataset?.id === id);
      if (!write(removeTask(mine(), id))) return;
      ui.taskError = null;
      d.render(false);
      const rest = [...d.root.querySelectorAll('.sd-x')];
      (rest[Math.min(Math.max(shown, 0), rest.length - 1)] || q('#sd-task-text'))?.focus();
      savedSay(L('할 일을 지웠어요.', 'Task removed.'));
    },
    settleCarryOk() { ui.inherited = false; d.render(false); focus('sd-hero-go'); },
    settleClear() {
      if (waiting() || isEmptySettle(mine(), today())) return;
      if (!d.confirm(L('이 탭에 넣은 내 날짜와 할 일을 모두 지울까요?', 'Remove all the dates and tasks you entered in this tab?'))) return;
      store.clear(); sync(); ui = freshUi();
      d.render(false); focus('sd-hero-go');
      d.say(L('모두 지웠어요.', 'All removed.'));
    }
  };

  return {
    actions,
    sync,
    page() { const html = renderSettle(view()); ui.pop = false; return html; },
    cardHtml: () => renderSettleEntry(view()),
    /** 「입국 첫 90일」이 쓴다: 지금 사람의 할 일, 할 일 하나 넣기('added' · 'full' · 'fail'). 화면은 부른 쪽이 그린다. */
    tasks: () => mine().tasks,
    addTask({ text, day, origin, itemId }) {
      sync();
      if (waiting()) return 'fail';
      let r;
      try { r = addTask(mine(), { text, day, origin, itemId }, today()); } catch { return 'fail'; }
      if (r.full) return 'full';
      return write(r.settle) ? 'added' : 'fail';
    },
    /** 「입국 첫 90일」이 넣은 할 일의 날짜만 바꾼다('updated' · 'fail'). 사용자가 직접 적은 할 일은 바꾸지 않는다. 글과 끝냄 표시는 그대로 둔다. */
    updateTaskDay({ id, day }) {
      sync();
      const s = mine();
      if (waiting() || !inRange(day, today()) || !s.tasks.some((t) => t.id === id && t.origin === ARRIVAL_ORIGIN)) return 'fail';
      return write({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, day } : t)) }) ? 'updated' : 'fail';
    },
    /** 「이 탭의 PATH 데이터 지우기」가 함께 부른다. */
    clear() { store.clear(); ui = freshUi(); },
    /** 「로그인 전 임시 자료 초기화」: 값의 주인이 손님일 때만 비운다(계정 확인 중에 손님으로 보여도 계정 기록은 남긴다). */
    clearGuest() { if (store.owner() === GUEST_OWNER) { store.clear(); ui = freshUi(); } },
    /** 보이던 화면의 서울 날짜가 지났는지(탭으로 돌아왔을 때 다시 그릴지 정한다). */
    dayChanged: () => shownDay !== null && shownDay !== today(),
    /** 글자를 넣는 동안에는 다시 그리지 않는다(한글 입력 중에 칸을 덮지 않게). 값은 여기 담아 두어 다른 일로 다시 그려도 남는다. 처리했으면 true. */
    input(el) {
      const a = el?.dataset?.action;
      if (a === 'settleTaskText') {
        ui.taskText = el.value;
        if (ui.taskError === 'needText' && String(el.value).trim()) { ui.taskError = null; el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); q('#sd-task-err')?.remove(); }
        return true;
      }
      if (a === 'settleDraft') { if (ROW_KEYS.includes(el.dataset.id)) ui.draft = { ...ui.draft, [el.dataset.id]: el.value }; return true; }
      if (a === 'settleTaskDay') { taskDayTyped(el); return true; }
      return false;
    },
    change(el) {
      const a = el?.dataset?.action;
      if (a === 'settleTaskToggle') {
        const id = el.dataset.id;
        if (!write(toggleTask(mine(), id, today()))) return true;
        d.render(false); focus('sd-chk-' + id);
        const t = mine().tasks.find((x) => x.id === id);
        savedSay(t?.done ? L('끝냄으로 표시했어요.', 'Marked as done.') : L('끝냄 표시를 풀었어요.', 'Marked as not done.'));
        return true;
      }
      if (a === 'settleDraft') { if (ROW_KEYS.includes(el.dataset.id)) ui.draft = { ...ui.draft, [el.dataset.id]: el.value }; return true; }
      if (a === 'settleTaskDay') { taskDayTyped(el); return true; }
      return false;
    },
    /** 칸에서 Enter를 누르면 그 칸의 저장 · 넣기를 한다. 한글을 고르는 Enter(isComposing)는 건너뛴다. 처리했으면 true. */
    key(e) {
      if (e.key !== 'Enter' || e.isComposing) return false;
      const el = e.target, a = el?.dataset?.action;
      if (a === 'settleTaskText' || a === 'settleTaskDay') { e.preventDefault(); actions.settleTaskAdd(); return true; }
      if (a === 'settleDraft' && ROW_KEYS.includes(el.dataset.id)) { e.preventDefault(); actions.settleSave(el); return true; }
      return false;
    }
  };
}
