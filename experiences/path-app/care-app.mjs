// PATH 정착 동행 3조각 「주간 안부」의 조정자. 1조각 「내 날짜」(settle-app.mjs)와 같은 꼴: app.mjs가 동작 이름 · 쪽 · 입구 카드를 받아 붙인다.
// 중앙 synk-classroom을 session.classroom()으로만 부른다. 저장소에는 아무것도 두지 않고, 고르던 칸만 메모리에 둔다.
// 계정이 바뀌거나 로그아웃하면 메모리를 비운다. 늦게 온 응답은 차례 번호와 주인으로 버린다(설계 검토 P2-11).
// 안부는 반마다 따로다(중앙 답 12-01): 처음 읽을 때는 안부가 열린 첫 반을 고르고, 반을 바꿔도 쪽은 닫지 않는다.
import { readClasses, readCare, knowsText, consentCurrent, consentBody, withdrawBody, checkinBody, checkinLanded, consentLanded, careErrorKind } from './care-shape.mjs';
import { renderCare, renderCareEntry } from './care-ui.mjs';
import { seoulDay, weekStart } from './settle-shape.mjs';

/** 반 하나만 닫힌 경우(그 반의 공유가 꺼짐). 스위치 꺼짐이나 수업 거절은 기능 전체를 숨긴다. */
const CLASS_CLOSED = new Set(['CARE_NOT_SHARED']);

/**
 * @param d { root, session, render(focus), go(page), say(text), lang(), confirm(text), now(), eligible() }
 *   session.status(): { signedIn, accountId } · session.classroom(method, route, { classId, body })
 *   eligible(): 주 카드가 「한국에서 유학 중」인가. 아니면 중앙을 부르지 않는다.
 */
export function createCareController(d) {
  const q = (sel) => d.root.querySelector(sel);
  const focus = (...ids) => { for (const id of ids) { const el = id && q('#' + id); if (el && !el.disabled) { el.focus(); return; } } };
  const L = (ko, en) => (d.lang() === 'en' ? en : ko);
  const freshUi = () => ({ pick: {}, edit: false, sending: false, error: null, note: null, retry: false, age: null, guardian: false, agree: false, mind: false, mindStart: false, guardianNeeded: false });
  // phase: idle · loading · ready · closed(고른 반만 안 열림) · error(읽기 실패) · hidden(기능 전체를 숨김)
  let owner = null, phase = 'idle', classes = [], classId = null, care = null, seq = 0, ui = freshUi(), lastBody = null, hidden = false, opened = false;
  // readWeek: 마지막으로 잘 읽었을 때 기기가 센 서울 주. 다시 읽을지는 중앙의 week가 아니라 이것과 견준다(기기 시계가 어긋나도 한 번만 다시 읽는다, 검수 F1).
  // lastOpen: 마지막으로 열렸던 반과 그 안부. 안 열린 반을 본 뒤 오늘로 가도 입구를 남기고, 들어오면 그 반으로 돌아간다(검수 F2).
  // retryAt: 읽기 실패 뒤 다시 읽어도 되는 때(ms). 그 전에는 sync가 다시 부르지 않는다(검수 F3).
  // findSkip: 입구가 든 반이 닫혀 다른 열린 반을 찾다 일시 오류로 멈췄을 때 뺄 반. 정한 시간 뒤 sync가 다시 찾는다(검수 A1).
  let readWeek = null, lastOpen = null, retryAt = 0, findSkip = null;
  const RETRY_MS = 60000;

  const me = () => { const s = d.session.status(); return s.signedIn && s.accountId ? s.accountId : null; };
  const thisWeek = () => weekStart(seoulDay(new Date(d.now())));
  const reset = () => { seq++; phase = 'idle'; classes = []; classId = null; care = null; ui = freshUi(); lastBody = null; hidden = false; opened = false; readWeek = null; lastOpen = null; retryAt = 0; findSkip = null; };
  /** 쪽을 열어 둘 수 있는가: 한 번이라도 안부가 열린 반을 읽었고 숨기지 않았다. 반을 바꾸는 동안에도 열어 둔다. */
  const isOpen = () => opened && !hidden;
  const ready = () => phase === 'ready' && !!care;
  const view = () => ({ lang: d.lang(), phase, classes, classId, care, ui: { ...ui } });
  /** 이 요청을 시작한 주인과 차례가 지금도 같은가. 다르면 응답을 버린다. */
  const still = (ticket) => ticket.seq === seq && ticket.owner === me();
  const ticket = () => ({ seq: ++seq, owner: me() });
  const notOpenYet = () => L('이 반은 아직 안부가 열리지 않았어요. 담당 선생님과 반 공유를 켜면 열려요.', 'Check-ins are not open for this class yet. They open when class sharing is turned on with your teacher.');

  function hide() { phase = 'hidden'; hidden = true; opened = false; care = null; ui = freshUi(); lastOpen = null; }
  /**
   * 고른 반만 안 열렸다(반이 둘 이상일 때): 쪽은 열어 두고 알린다. 닫힌 반이 입구가 들고 있던 반이면 그 옛 안부를 버리고,
   * 다른 반 가운데 열린 반을 찾아 입구를 잇는다(검수 FA1). 없으면 입구가 사라지고 쪽의 반 고르기만 남는다.
   */
  function closeClass() {
    care = null; phase = 'closed'; ui = { ...freshUi(), note: notOpenYet() }; lastBody = null;
    if (lastOpen && lastOpen.classId === classId) { lastOpen = null; void findOpen(classId); }
  }
  /** 고른 반을 바꾸지 않고 입구가 들 반을 찾는다. 다른 요청이 시작됐으면 그만둔다. */
  async function findOpen(skip) {
    const t = { seq, owner: me() };
    findSkip = null;
    try {
      for (const c of classes) {
        if (c.id === skip) continue;
        const next = await readClass(t, c.id);
        // 다른 요청이 끼어들어 끊겼고 그사이 입구가 생기지 않았으면 다음에 다시 찾는다(검수 A1, -r2).
        if (next === 'stale') { if (!lastOpen) findSkip = skip; return; }
        if (next === 'closed') continue;
        lastOpen = { classId: c.id, care: next }; d.render(false); return;
      }
    } catch (err) {
      if (!still(t)) { if (!lastOpen) findSkip = skip; return; }
      if (careErrorKind(err) === 'hide') { hide(); d.render(false); return; }
      findSkip = skip; retryAt = d.now() + RETRY_MS;
    }
  }
  /**
   * 안 열린 반이나 읽기 실패에 머문 채 주가 바뀌었다: 고른 반은 그대로 두고 입구가 든 반만 다시 읽는다(검수 FA2).
   * 실패하면 정한 시간 뒤 sync가 다시 부르도록 readWeek를 되돌린다.
   */
  async function refreshLast() {
    const t = { seq, owner: me() }, id = lastOpen.classId, before = readWeek, was = lastOpen;
    readWeek = thisWeek();
    // 끊겼을 때 그사이 새로 읽은 안부(accept)가 없으면 readWeek를 되돌려 다음에 다시 읽게 한다(검수 A3).
    const undo = () => { if (lastOpen === was) readWeek = before; };
    try {
      const next = await readClass(t, id);
      if (next === 'stale') { undo(); return; }
      if (next === 'closed') { lastOpen = null; await findOpen(id); d.render(false); return; }
      lastOpen = { classId: id, care: next }; d.render(false);
    } catch (err) {
      if (!still(t)) { undo(); return; }
      if (careErrorKind(err) === 'hide') { hide(); d.render(false); return; }
      readWeek = before; retryAt = d.now() + RETRY_MS;
    }
  }
  const manyClasses = () => opened && classes.length > 1;
  /** 잘 읽은 안부를 적는다. 보내는 중이던 요청이 버려졌어도 단추가 「보내는 중」에 갇히지 않게 푼다(검수 F4). */
  function accept(next, id) { care = next; classId = id; phase = 'ready'; opened = true; readWeek = thisWeek(); lastOpen = { classId: id, care: next }; retryAt = 0; ui = { ...ui, sending: false }; }

  /** 한 반의 안부를 읽는다. 'stale'(버림) · 'closed'(그 반만 안 열림) · 안부 꼴. 글 판을 모르면 기능 전체를 숨기도록 던진다. */
  async function readClass(t, id) {
    let data;
    try { data = await d.session.classroom('GET', 'care', { classId: id }); }
    catch (err) { if (!still(t)) return 'stale'; if (CLASS_CLOSED.has(err?.code)) return 'closed'; throw err; }
    if (!still(t)) return 'stale';
    const next = readCare(data, id);
    if (!next || !knowsText(next)) throw Object.assign(new Error('text'), { code: 'CARE_UNAVAILABLE' });
    return next;
  }

  /**
   * 반 목록과 안부를 읽는다. 처음에는 안부가 열린 첫 반을 고른다. 열린 반이 하나도 없거나, 스위치가 꺼졌거나, 수업이 거절하면 숨기고
   * 그 계정의 탭 수명 동안 다시 부르지 않는다. 반을 바꾼 뒤(switching)에는 그 반만 읽고, 안 열렸으면 쪽을 닫지 않고 알린다.
   */
  async function load({ keepPick = false, switching = false } = {}) {
    const t = ticket();
    if (!t.owner || !d.eligible()) { phase = 'idle'; return; }
    if (!ready()) phase = 'loading';
    try {
      const list = readClasses(await d.session.classroom('GET', 'classes'));
      if (!still(t)) return;
      if (!list || !list.length) { hide(); d.render(false); return; }
      classes = list;
      const order = classes.some((c) => c.id === classId) && (switching || opened) ? [classId] : classes.map((c) => c.id);
      let next = 'closed';
      for (const id of order) {
        next = await readClass(t, id);
        if (next === 'stale') return;
        if (next !== 'closed') { classId = id; break; }
      }
      if (next === 'closed') {
        if (!opened) { hide(); d.render(false); return; }
        closeClass();
        d.render(false); if (switching) { focus('cr-class'); d.say(ui.note); }
        return;
      }
      accept(next, classId);
      if (!keepPick) ui.pick = {};
      d.render(false);
      if (switching) focus('cr-class');
    } catch (err) {
      if (!still(t)) return;
      if (careErrorKind(err) === 'hide') { hide(); d.render(false); return; }
      retryAt = d.now() + RETRY_MS;
      ui = { ...ui, sending: false };
      // 앞서 읽은 안부가 있으면 그대로 보이며 알린다(주가 바뀌어 다시 읽다 실패해도 입구와 쪽이 남는다).
      if (care) { phase = 'ready'; ui.error = L('지금은 안부를 다시 읽지 못했어요. 잠시 뒤 다시 해 주세요.', 'Could not refresh your check-in. Please try again shortly.'); }
      else phase = 'error';
      d.render(false);
      if (switching) focus('cr-class');
    }
  }

  /** 다시 읽어 저장된 상태로 바꾼다(409 · 주 바뀜 · 응답을 못 받은 뒤). 고르던 칸은 keepPick이면 남긴다. 'stale' · null(숨김) · 안부 꼴. */
  async function reread(t, keepPick) {
    let next;
    try { next = await readClass(t, classId); }
    catch (err) { if (careErrorKind(err) === 'hide') { hide(); return null; } throw err; }
    if (next === 'stale') return 'stale';
    if (next === 'closed') { if (manyClasses()) { closeClass(); return 'closed'; } hide(); return null; }
    accept(next, classId);
    if (!keepPick) ui.pick = {};
    return next;
  }

  async function post(body, { kind }) {
    if (ui.sending || !care) return;
    const t = ticket();
    ui = { ...ui, sending: true, error: null, note: null };
    d.render(false);
    try {
      const data = await d.session.classroom('POST', 'care', { classId, body });
      if (!still(t)) return;
      const next = readCare(data, classId);
      if (!next) throw Object.assign(new Error('response'), { code: 'INVALID_RESPONSE' });
      accept(next, classId); lastBody = null;
      done(kind);
    } catch (err) {
      if (!still(t)) return;
      await failed(err, body, kind, t);
    }
  }

  function done(kind) {
    ui = { ...freshUi(), note: kind === 'checkin' ? L('이번 주 안부를 보냈어요.', 'This week’s check-in is sent.') : kind === 'withdraw' ? L('그만했어요. 그 기록을 지웠어요.', 'Stopped. Those records are deleted.') : L('동의했어요.', 'Agreed.') };
    d.render(false); d.say(ui.note);
    focus(kind === 'checkin' ? 'cr-edit' : 'cr-week-h', 'cr-consent-h', 'cr-title');
  }

  const gone = () => { d.go('today'); d.say(L('지금은 안부를 보낼 수 없어요.', 'Check-ins are not available right now.')); };
  /** 한 반만 닫혔으면(반이 둘 이상) 쪽에 남아 알리고 반 고르기로 초점을 준다(검수 F7). */
  const showClosed = () => { d.render(false); d.say(ui.note); focus('cr-class', 'cr-title'); };

  async function failed(err, body, kind, t) {
    const k = careErrorKind(err);
    ui = { ...ui, sending: false };
    if (err?.code === 'CARE_NOT_SHARED' && manyClasses()) { closeClass(); showClosed(); return; }
    if (k === 'hide') { hide(); gone(); return; }
    try {
      if (k === 'stale') {
        // 다른 기기에서 바뀌었거나, 앞서 응답을 못 받은 쓰기가 이미 저장됐다: 다시 읽어 저장됐는지 본다.
        const fresh = await reread(t, true);
        if (fresh === 'stale') return;
        if (fresh === 'closed') { showClosed(); return; }
        if (!fresh) { gone(); return; }
        const landed = body.action === 'checkin' ? checkinLanded(body, fresh) : consentLanded(body, fresh);
        if (landed) { lastBody = null; done(kind); return; }
        if (!consentCurrent(fresh.consent.mind)) { const { mind: _m, ...rest } = ui.pick; ui.pick = rest; }
        // 안부였으면 고치기 상태를 남겨 고르던 칸과 이 알림이 함께 보이게 한다.
        if (body.action === 'checkin') ui = { ...ui, edit: true };
        ui.error = L('다른 기기에서 바뀌었어요. 확인하고 다시 보내 주세요.', 'It changed on another device. Please check and send again.');
      } else if (k === 'retry') {
        lastBody = body;
        ui = { ...ui, retry: body.action === 'checkin', error: L('보내지 못했어요. 연결을 확인하고 다시 보내 주세요.', 'Could not send. Check your connection and send again.') };
      } else if (k === 'week') {
        const fresh = await reread(t, false);
        if (fresh === 'stale') return;
        if (fresh === 'closed') { showClosed(); return; }
        if (!fresh) { gone(); return; }
        ui = { ...ui, edit: false, note: L('새 주가 시작됐어요. 이번 주 안부를 골라 주세요.', 'A new week has started. Please choose for this week.') };
      } else if (k === 'consent') {
        const fresh = await reread(t, false);
        if (fresh === 'stale') return;
        if (fresh === 'closed') { showClosed(); return; }
        if (!fresh) { gone(); return; }
        ui = { ...freshUi(), note: L('동의가 바뀌어 다시 동의가 필요해요.', 'Your consent changed, so please agree again.') };
      } else if (k === 'guardian') {
        ui = { ...ui, guardianNeeded: true, error: L('예전에 만 18세 미만으로 동의했어요. 보호자와 함께 다시 동의해 주세요.', 'You agreed as under 18 before. Please agree again with a guardian.') };
      } else {
        ui = { ...ui, error: L('보내지 못했어요. 앱을 새로 고친 뒤 다시 해 주세요.', 'Could not send. Please reload the app and try again.') };
      }
    } catch (again) {
      if (!still(t)) return;
      if (careErrorKind(again) === 'hide') { hide(); gone(); return; }
      lastBody = body;
      ui = { ...ui, retry: body.action === 'checkin', error: L('보내지 못했어요. 연결을 확인하고 다시 보내 주세요.', 'Could not send. Check your connection and send again.') };
    }
    d.render(false);
    if (ui.error) d.say(ui.error); else if (ui.note) d.say(ui.note);
    focus('cr-error', 'cr-send', 'cr-consent-go', 'cr-title');
  }

  const samePick = (body, pick) => !!body && body.study === pick.study && body.money === pick.money && (body.mind ?? null) === (pick.mind ?? null);

  /**
   * 응답을 못 받은 안부를 다시 보낸다: 먼저 읽어, 이미 저장됐고 그사이 고른 칸도 그대로면 보냈어요로 바꾼다.
   * 저장되지 않았거나 칸을 고쳤으면 읽은 판으로 새 몸을 만들어 보낸다(설계 검토 P2-10, 검수 A2).
   */
  async function resend() {
    if (ui.sending || !care || !lastBody) return;
    const t = ticket(), body = lastBody;
    ui = { ...ui, sending: true, error: null };
    d.render(false);
    try {
      const fresh = await reread(t, true);
      if (fresh === 'stale') return;
      if (fresh === 'closed') { showClosed(); return; }
      if (!fresh) { gone(); return; }
      ui = { ...ui, sending: false };
      if (checkinLanded(body, fresh) && samePick(body, ui.pick)) { lastBody = null; done('checkin'); return; }
      let next;
      try { next = checkinBody({ pick: ui.pick, care: fresh, lang: d.lang() }); } catch { lastBody = null; ui = { ...ui, retry: false }; d.render(false); return; }
      lastBody = null; ui = { ...ui, retry: false };
      await post(next, { kind: 'checkin' });
    } catch (err) {
      if (!still(t)) return;
      ui = { ...ui, sending: false };
      if (careErrorKind(err) === 'hide') { hide(); gone(); return; }
      ui = { ...ui, retry: true, error: L('보내지 못했어요. 연결을 확인하고 다시 보내 주세요.', 'Could not send. Check your connection and send again.') };
      d.render(false); d.say(ui.error); focus('cr-send');
    }
  }

  const actions = {
    careOpen() {
      if (!isOpen()) return;
      // 안 열린 반이나 읽기 실패에 머물러 있었으면 마지막으로 열렸던 반으로 돌아간다(검수 F2).
      if (!ready() && lastOpen) { classId = lastOpen.classId; care = lastOpen.care; phase = 'ready'; }
      if (!ready()) return;
      ui = { ...freshUi() }; d.go('care'); void load({ keepPick: true });
    },
    /** 읽기에 실패한 쪽에서 다시 읽는다(검수 F3). */
    careReload() { if (!isOpen() || phase === 'loading') return; phase = care ? 'ready' : 'loading'; ui = { ...ui, error: null }; retryAt = 0; d.render(false); void load({ keepPick: true, switching: true }); },
    careSend() {
      if (!ready()) return;
      if (ui.retry && lastBody) { void resend(); return; }
      let body;
      try { body = checkinBody({ pick: ui.pick, care, lang: d.lang() }); } catch { return; }
      lastBody = null; void post(body, { kind: 'checkin' });
    },
    careEdit() {
      if (!ready() || !care.answer) return;
      ui = { ...ui, edit: true, note: null, error: null, pick: { study: care.answer.study, money: care.answer.money, ...(care.answer.mind ? { mind: care.answer.mind } : {}) } };
      d.render(false); focus(`cr-study-${care.answer.study}`);
    },
    careEditCancel() { ui = { ...ui, edit: false, pick: {}, error: null, retry: false }; lastBody = null; d.render(false); focus('cr-edit'); },
    /** 몸과 마음 칸을 비운다(비워 보낼 수 있다). */
    careMindClear() { const { mind: _m, ...rest } = ui.pick; ui = { ...ui, pick: rest }; d.render(false); focus('cr-mind-good'); },
    careConsent() {
      if (!ready()) return;
      const startMind = consentCurrent(care.consent.checkin);
      let body;
      try {
        body = consentBody({ scopes: startMind ? ['mind'] : ['checkin', ...(ui.mind ? ['mind'] : [])], age: ui.age, guardian: ui.guardian, care });
        if (ui.guardianNeeded && !body.guardianAck) throw new RangeError('guardian');
      } catch { return; }
      void post(body, { kind: 'consent' });
    },
    careMindStart() { if (!ready()) return; ui = { ...freshUi(), mindStart: true }; d.render(false); focus('cr-consent-h'); },
    careMindCancel() { ui = { ...freshUi() }; d.render(false); focus('cr-mind-start', 'cr-title'); },
    careStop(el) {
      if (!ready()) return;
      const scope = el?.dataset?.scope === 'mind' ? 'mind' : 'checkin';
      const text = scope === 'mind' ? L('몸과 마음 안부를 그만할까요? 그 답을 바로 지워요.', 'Stop body and mind check-ins? Those answers are deleted right away.')
        : L('주간 안부를 그만할까요? 지금까지의 안부를 바로 지우고, 다시 하려면 처음부터 동의해요.', 'Stop weekly check-ins? All your check-ins are deleted right away, and you agree again to restart.');
      if (!d.confirm(text)) return;
      void post(withdrawBody({ scopes: [scope], care }), { kind: 'withdraw' });
    },
  };

  /** 라디오 · 체크 · 반 고르기. 처리했으면 true. */
  function change(el) {
    const a = el?.dataset?.action;
    if (!a || !a.startsWith('care')) return false;
    if (a === 'carePick' && ['study', 'money', 'mind'].includes(el.dataset.row) && ['good', 'mid', 'hard'].includes(el.value)) { ui.pick = { ...ui.pick, [el.dataset.row]: el.value }; ui.error = null; d.render(false); focus(el.id); return true; }
    if (a === 'careAge' && ['adult', 'teen', 'under14'].includes(el.value)) { ui.age = el.value; if (el.value !== 'teen' && !ui.guardianNeeded) ui.guardian = false; d.render(false); focus(el.id); return true; }
    if (a === 'careGuardian') { ui.guardian = el.checked === true; d.render(false); focus(el.id); return true; }
    if (a === 'careAgree') { ui.agree = el.checked === true; d.render(false); focus(el.id); return true; }
    if (a === 'careMindOn') { ui.mind = el.checked === true; d.render(false); focus(el.id); return true; }
    if (a === 'careClass' && classes.some((c) => c.id === el.value) && el.value !== classId) {
      classId = el.value; care = null; ui = freshUi(); lastBody = null; phase = 'loading';
      d.render(false); focus('cr-class'); void load({ switching: true }); return true;
    }
    return true;
  }

  /** 서울의 주가 바뀌어 다시 읽어야 하는가(탭으로 돌아왔을 때만 다시 그리려고 쓴다). */
  const weekChanged = () => (ready() || (isOpen() && !!lastOpen)) && readWeek !== null && readWeek !== thisWeek();

  /**
   * 그릴 때마다 부른다. 계정이 바뀌면 메모리를 비우고, 다룰 수 있게 되면 한 번 읽는다. 주가 바뀌었으면 다시 읽는다.
   */
  function sync() {
    const now = me();
    if (now !== owner) { owner = now; reset(); }
    if (!now || !d.eligible()) { if (phase !== 'idle') reset(); return; }
    if (hidden) return;
    if (phase === 'idle') { void load(); return; }
    // 실패 뒤에는 정한 시간이 지나야 다시 읽는다(그릴 때마다 두드리지 않는다).
    if (d.now() < retryAt || phase === 'loading') return;
    // 주가 바뀌었으면 먼저 입구를 새 주로 맞춘다. 읽기 실패 화면에 머물러 있어도 입구가 든 반을 읽는다(검수 A2).
    if (weekChanged()) { if (ready()) { readWeek = thisWeek(); void load(); } else void refreshLast(); return; }
    if (phase === 'error' && !care) { phase = 'loading'; void load(); return; }
    if (findSkip !== null && !lastOpen && isOpen()) void findOpen(findSkip);
  }

  return {
    actions, change, sync, weekChanged,
    open: isOpen,
    page: () => renderCare(view()),
    cardHtml: () => (ready() ? renderCareEntry(view()) : isOpen() && lastOpen ? renderCareEntry({ ...view(), phase: 'ready', classId: lastOpen.classId, care: lastOpen.care }) : ''),
    clear: reset,
  };
}
