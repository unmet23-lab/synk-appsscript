// PATH 「일터 체험 기록」의 조정자. 설계: experiences/path-vr/workday/docs/계정기록_설계.md 3절, 화면: 시안 가 「하루의 줄」.
// 일터 체험 쪽이 이 탭에 둔 쪽지(record-shape.mjs HANDOFF_KEY, 60분)가 있으면 앱이 켜질 때 남기기 쪽을 연다.
// 로그인하기 전, 앱을 처음 켠 사람, PATH 자료가 없는 계정에서도 열린다. 남기기는 사람이 누를 때만 보낸다.
// 받은 기록은 메모리에만 둔다. 계정이 바뀌거나 로그아웃하면 비우고, 늦게 온 답은 차례 번호와 주인으로 버린다.
import { HANDOFF_KEY, HANDOFF_MS, WORKDAY_CONSENT_VERSION, SHARE_CODE, SHARE_DAYS, readHandoff, readWorkdayDocument } from '../path-vr/workday/engine/record-shape.mjs';
import { recordFile, saveFile } from '../path-vr/workday/engine/record-file.mjs';
import { CHECK_URL, WORKDAY_TRACKS, renderKeep, renderRecords, renderWorkdayEntry, renderWorkdaySettings } from './workday-ui.mjs';

/** 서버의 거절이 뜻하는 것. 여기에 없으면 다시 하면 되는 실패다. */
const KINDS = Object.freeze({
  PATH_WORKDAY_UNAVAILABLE: 'closed', PATH_UNAVAILABLE: 'closed', WORKDAY_UNSUPPORTED: 'closed',
  PATH_DOCUMENT_UPDATE_REQUIRED: 'update', WORKDAY_DOCUMENT_INVALID: 'update',
  INVALID_WORKDAY_RECORD: 'stale', PAYLOAD_TOO_LARGE: 'stale',
  WORKDAY_CONSENT_REQUIRED: 'consent', WORKDAY_RECORD_EXISTS: 'twin', WORKDAY_RECORDS_FULL: 'full', WORKDAY_RECORD_NOT_FOUND: 'gone',
});
const kindOf = (error) => KINDS[error?.code] || 'retry';
/** 이 탭의 쪽지를 들고 있는 계정. 「쪽지를 만든 때 계정」 한 줄이다. */
export const CLAIM_KEY = 'synk-path-workday-for-v1';
/**
 * 「로그아웃하고 계정 바꾸기」로 놓아준 계정. SYNK ID는 이 브라우저에 로그인이 남아 있으면 PATH 로그인을 다시 묻지 않고
 * 그 계정으로 돌려보낸다. 같은 계정이 곧바로 돌아오면 그렇다고 알리고 SYNK ID에서 로그아웃하는 길을 준다.
 */
export const LEFT_KEY = 'synk-path-workday-left-v1';

/** 계정 엔진이 저장된 로그인을 지우는 오류. 다시 확인해도 그 계정으로 돌아오지 않는다. */
const LOGIN_GONE = new Set(['AUTH_REQUIRED', 'AUTH_SESSION_MISSING', 'SESSION_REVOKED', 'ACCOUNT_CHANGED']);
/**
 * 계정이 떠났는가(app.mjs가 조정자에 주는 signedOut). 로그아웃, 계정 없음, 그리고 저장된 로그인을 지운 오류다.
 * 계정 엔진(synk-account product-account.mjs의 start)은 잠깐 끊긴 오류(retryable이고 인증 오류가 아님)일 때만 로그인을 남겨 두고,
 * 서버가 로그인을 취소한 것 같은 나머지 오류는 로그인을 지운 채 error를 낸다. 그때 이름이 든 쪽지를 화면에 두지 않는다.
 * @param status session.status()의 { accountStatus, accountError }
 */
export function accountGone(status) {
  const state = status?.accountStatus;
  if (state === 'signed-out' || state === 'unconfigured') return true;
  if (state !== 'error') return false;
  const error = status.accountError;
  return !(error?.retryable === true && !LOGIN_GONE.has(error.code));
}

/**
 * @param d { root, session, storage, render(focus), go(page), say(text), page(), lang(), confirm(text), now(), signedOut(), signOut(), copy(text), openLadder(trackId), file?, save? }
 *   session.workday(body) · session.workdayStatus() · session.status(): { signedIn, accountId }
 */
export function createWorkdayController(d) {
  const L = (ko, en) => (d.lang() === 'en' ? en : ko);
  const focus = (...ids) => { for (const id of ids) { const el = d.root.querySelector('#' + id); if (el && !el.disabled) { el.focus(); return; } } d.root.querySelector('.page-title')?.focus(); };
  const freshUi = () => ({ age: null, guardian: false, error: '', note: '', twin: false, setup: false, days: 30, adult: false });
  const makeFile = d.file || recordFile, save = d.save || saveFile;
  // phase: idle(아직 안 물음) · wait · ready · error. stop: 남기기가 막힌 까닭(closed · stale · update · full)
  // busy: 남기기 · 지우기 · 주소 켜고 끄기의 답을 기다리는 중. 화면을 옮겨도 남아 같은 요청이 두 번 나가지 않는다.
  let owner = null, seq = 0, phase = 'idle', asked = false, open = null, doc = null, shares = [], picked = null, stop = '', ui = freshUi(), busy = false;

  const me = () => { const s = d.session.status(); return s.signedIn && s.accountId ? s.accountId : null; };
  // 「지웠어요」 쪽과 카드는 지운 그 사람에게만 알린다. 다음 계정이 들어오면 걷는다.
  const reset = () => { seq++; phase = 'idle'; asked = false; open = null; doc = null; shares = []; picked = null; stop = ''; ui = freshUi(); busy = false; back = false; dropped = ''; if (note?.state === 'dropped') note = null; };

  /* ── 탭의 쪽지 ── */
  const dropNote = () => { try { for (const key of [HANDOFF_KEY, CLAIM_KEY, LEFT_KEY]) d.storage?.removeItem(key); } catch { /* 저장이 막힌 탭에는 쪽지도 없다 */ } };
  /** 이 탭에 지금 있는 쪽지(readHandoff 꼴). 저장이 막혔으면 null이다. */
  const tabNote = () => { try { return readHandoff(d.storage?.getItem(HANDOFF_KEY) ?? null, d.now()); } catch { return null; } };
  function readNote() {
    const left = tabNote();
    if (left?.state !== 'ok') dropNote();
    return left;
  }
  // held: 남기지 않고 다른 쪽으로 간 쪽지. 오늘 화면의 카드로 다시 연다.
  // switching: 「로그아웃하고 계정 바꾸기」를 눌러 주인을 풀고 로그아웃하는 중. 그사이에는 주인을 다시 정하지 않는다.
  // back: 계정 바꾸기로 놓아준 계정이 그대로 다시 들어왔다. dropped: 다른 쪽에 가 있는 사이 로그인이 끝나 지운 쪽지의 일터(오늘 화면 카드가 알린다).
  let note = readNote(), held = false, alarm = 0, switching = false, back = false, dropped = '';
  /** 탭의 쪽지와 표식을 모두 걷는다(「로그인 전 임시 자료 초기화」). */
  const wipe = () => { dropNote(); note = null; held = false; };
  /**
   * 들고 있던 쪽지를 놓는다. 남기기 답을 기다리는 사이 이 탭에 더 새 쪽지가 넘어왔으면 그 쪽지와 그 쪽지의 표식(주인이 있으면 주인)은 두고,
   * 들고 있던 쪽지의 표식(주인, 놓아준 계정)만 걷는다. 표식은 늘 「at 계정」 꼴이라 at으로 가른다.
   */
  const forget = () => {
    const at = note?.at, stored = tabNote();
    if (stored?.state !== 'ok' || !Number.isFinite(at) || stored.at === at) { wipe(); return; }
    try { for (const key of [CLAIM_KEY, LEFT_KEY]) if (Number(String(d.storage?.getItem(key) ?? '').split(' ')[0]) === at) d.storage?.removeItem(key); } catch { /* 위와 같음 */ }
    note = null; held = false;
  };
  /**
   * 쪽지의 주인은 로그인한 채 처음 본 계정이다. 주인이 있는 쪽지는 주인이 로그인해 있을 때만 남는다:
   * 다른 계정이 들어오거나 로그아웃이 확인되면(now = null) 지운다. 주인을 푸는 길은 wdSwitch 하나다.
   * 로그아웃으로 지웠으면 이름 없이 알린다: 남기기 쪽을 보던 중이면 그 자리의 「지웠어요」 쪽(60분이 지난 쪽과 같은 꼴), 다른 쪽에 가 있었으면 오늘 화면 카드.
   * 주인 표식은 이 탭에 지금 있는 쪽지에만 쓴다. 들고 있는 쪽지가 탭의 쪽지와 다르면(남기기 답을 기다리는 동안) 쓰지 않는다.
   */
  function claim(now) {
    try {
      const [at, who] = String(d.storage?.getItem(CLAIM_KEY) ?? '').split(' ');
      // 계정 바꾸기로 놓아준 계정이 그대로 다시 들어왔는가. 표식은 쪽지를 놓거나 다시 바꿀 때까지 두어, 목록이 오기 전에 새로 고쳐도 알림이 남는다.
      const leftIs = (id) => { const [leftAt, left] = String(d.storage?.getItem(LEFT_KEY) ?? '').split(' '); return Number(leftAt) === note.at && left === id; };
      if (who && Number(at) === note.at) {
        if (who !== now) { const { job } = note, away = held; forget(); if (!now) { if (away) dropped = job; else note = { state: 'dropped', job }; } }
        else back = leftIs(now);
      } else if (now && !switching) {
        back = leftIs(now);
        if (tabNote()?.at === note.at) d.storage?.setItem(CLAIM_KEY, `${note.at} ${now}`);
      }
    } catch { /* 위와 같음 */ }
  }
  /**
   * 이 탭의 쪽지는 하나다. 같은 탭의 여러 쪽(뒤로 가기로 되살아난 쪽과 그 뒤에 연 쪽)이 저마다 쪽지를 들고 있을 수 있으니,
   * 그릴 때마다 들고 있는 쪽지를 탭의 쪽지에 맞춘다. 더 새 쪽지가 넘어왔으면 그 쪽지를 들고(주인 표식도 그 쪽지의 것이다),
   * 탭에서 치워졌거나 60분이 지났으면 들고 있던 것도 놓는다. 그래서 주인 표식은 늘 탭에 있는 쪽지를 가리키고,
   * 옛 쪽지를 든 쪽이 새 쪽지의 주인 표식을 덮어쓰거나, 로그아웃한 뒤 옛 쪽지의 이름을 보이는 일이 없다.
   * 남기기 답을 기다리는 동안은 보낸 쪽지를 그대로 든다. 답이 오면 forget이 보낸 쪽지의 표식만 걷고 새 쪽지는 탭에 둔다.
   */
  function follow() {
    if (busy || note?.state !== 'ok') return;
    const stored = tabNote();
    if (stored?.state === 'ok') {
      if (stored.at === note.at) return;
      // 옛 쪽지의 표식은 걷고, 새 쪽지의 표식(다른 쪽이 정한 주인, 놓아준 계정)은 그대로 둔다.
      try { for (const key of [CLAIM_KEY, LEFT_KEY]) { const mark = d.storage?.getItem(key); if (mark && Number(String(mark).split(' ')[0]) !== stored.at) d.storage?.removeItem(key); } } catch { /* 위와 같음 */ }
      note = stored;
      if (!held) ui = { ...freshUi(), error: L('이 탭에 더 새로 넘긴 기록이 있어 그 기록으로 바꿨어요.', 'A newer record came to this tab, so it is shown now.') };
      return;
    }
    const { job } = note, away = held;
    wipe();
    if (!away) note = { state: stored ? 'expired' : 'gone', job };
  }
  /** 60분이 지난 쪽지는 그릴 때 걷는다. 아무것도 누르지 않아도 그 시각에 한 번 본다. 남기기 쪽을 보고 있을 때만 다시 그린다. */
  function expire() {
    if (note?.state !== 'ok') return;
    const age = d.now() - note.at;
    if (!(age >= 0 && age <= HANDOFF_MS)) { const { job } = note, away = held; forget(); if (!away) note = { state: 'expired', job }; return; }
    if (alarm) return;
    alarm = setTimeout(() => { alarm = 0; const before = note, away = held; expire(); if (note !== before && !away) d.render(false); }, HANDOFF_MS - age + 1000);
    alarm.unref?.();
  }

  /* ── 서버 ── */
  const readShares = (raw) => (Array.isArray(raw) ? raw : []).filter((item) => SHARE_CODE.test(item?.code) && Number.isFinite(Date.parse(item.until)));
  /** 한 번 묻고 받은 기록을 적는다. 그사이 계정이 바뀌었거나 다른 물음이 먼저면 null이고, 실패는 던진다. */
  async function ask(body) {
    const ticket = ++seq, asker = me(), still = () => ticket === seq && asker !== null && asker === me();
    try {
      const reply = await d.session.workday(body);
      if (!still()) return null;
      const next = readWorkdayDocument(reply.state);
      doc = next; shares = readShares(reply.shares); phase = 'ready';
      return reply;
    } catch (error) { if (!still()) return null; throw error; }
  }
  async function load({ quiet = false } = {}) {
    if (busy) return; // 곧 올 답에 새 목록이 들어 있다. 여기서 또 물으면 그 답을 버리게 된다.
    if (!quiet || !doc) phase = 'wait';
    stop = '';
    try { if (!(await ask({ action: 'workday_list' }))) return; }
    catch (error) { const kind = kindOf(error); phase = 'error'; stop = ['closed', 'update'].includes(kind) ? kind : ''; }
    d.render(false);
  }
  // 확인 주소는 볼 때마다 기간을 다시 본다. 화면을 열어 둔 사이에 닫힐 수 있다.
  const records = () => (doc?.records || []).map((entry) => ({ ...entry, share: shares.find((item) => item.recordId === entry.id && Date.parse(item.until) > d.now()) || null }));
  const pickOf = (list) => list.find((entry) => entry.id === picked) || list.at(-1) || null;
  const view = () => { const list = records(); return { lang: d.lang(), now: d.now(), records: list, pick: pickOf(list), count: list.length, open: open !== false, note, held: held && note?.state === 'ok', same: back, dropped, ui: { ...ui, sending: busy } }; };

  /* ── 남기기 ── */
  function keepPhase() {
    if (note.state !== 'ok') return ['gone', 'dropped'].includes(note.state) ? note.state : 'expired';
    // relogin: 연결 오류로 저장된 로그인을 확인하지 못했다(로그인은 남아 있다). 로그인을 주어 그 자리에서 풀게 한다.
    // 서버가 로그인을 취소했으면 계정 엔진이 로그인을 지우므로 signedOut(accountGone)이고, 주인이 있는 쪽지는 claim이 걷는다.
    if (!me()) return d.signedOut() ? 'signin' : d.session.status().accountStatus === 'error' ? 'relogin' : 'wait';
    if (stop) return stop;
    return phase === 'ready' ? (doc ? 'again' : 'first') : phase === 'error' ? 'error' : 'wait';
  }
  async function keep(asNew = false) {
    if (busy || switching || !me()) return;
    const left = readNote();
    // 쪽을 열어 둔 사이에 60분이 지났거나(expired), 쪽지가 이 탭에서 이미 치워졌다(gone: 뒤로 가기로 되살아난 쪽).
    if (left?.state !== 'ok') { note = { state: left ? 'expired' : 'gone', job: note.job }; d.render(); return; }
    // 화면에 그린 것과 다른 쪽지다(뒤로 가기로 되살아난 쪽인데, 그사이 일터 체험이 이 탭에 새 기록을 넘겼다). 보이는 기록만 보낸다.
    const shown = left.at === note.at;
    note = left; claim(me());
    if (!note) { d.render(); return; }
    if (!shown) { ui = { ...ui, error: L('이 탭에 더 새로 넘긴 기록이 있어 그 기록으로 바꿨어요. 확인하고 다시 눌러 주세요.', 'A newer record came to this tab, so it is shown now. Check it and press again.') }; d.render(false); focus('wd-error'); return; }
    const { age, guardian } = ui;
    // 첫 동의는 화면의 나이와 보호자 칸 그대로다. 단추를 거치지 않고 불려도 맞지 않으면 보내지 않는다.
    if (!doc && !(age === 'adult' || (age === 'teen' && guardian))) return;
    busy = true; ui = { ...ui, error: '', twin: false };
    d.render(false);
    try {
      const reply = await ask({ action: 'workday_keep', record: note.record, ...(doc ? {} : { consent: { v: WORKDAY_CONSENT_VERSION, age, guardian: age === 'teen' && guardian === true, lang: d.lang() === 'en' ? 'en' : 'ko' } }), ...(asNew ? { as_new: true } : {}) });
      if (!reply) return;
      const here = d.page() === 'wdKeep', done = L('내 계정에 남겼어요.', 'Kept in your account.');
      busy = false; forget();
      picked = reply.kept?.id || null; open = true;
      ui = { ...freshUi(), note: done };
      if (here) d.go('workday'); else d.render(false);
      d.say(done);
    } catch (error) {
      const kind = kindOf(error);
      busy = false; ui = { ...ui };
      if (kind === 'twin') ui.twin = true;
      else if (kind === 'consent') { doc = null; ui.error = L('동의를 다시 받아야 해요. 나이를 고르고 다시 눌러 주세요.', 'Please agree again: choose your age and press the button.'); }
      else if (kind === 'retry') ui.error = L('남기지 못했어요. 연결을 확인하고 다시 눌러 주세요.', 'Could not keep it. Check your connection and press again.');
      else stop = kind;
      d.render(false);
      if (d.page() === 'wdKeep') focus(ui.twin ? 'wd-twin-new' : 'wd-error');
    }
  }

  /* ── 남긴 기록 한 장에 하는 일 ── */
  /** 지우기 · 주소 켜기 · 끄기. done은 성공한 뒤의 알림과 초점. 답을 기다리는 동안 다른 기록이나 다른 쪽으로 갔으면 그 자리를 흔들지 않는다. */
  async function act(body, done) {
    if (busy) return;
    const page = d.page(), card = picked, here = () => d.page() === page, still = () => here() && picked === card;
    busy = true; ui = { ...ui, error: '', note: '' };
    d.render(false);
    try {
      if (!(await ask(body))) return;
      const stay = still();
      busy = false; ui = { ...(stay ? freshUi() : ui), note: here() ? done.note || '' : '' };
      d.render(false); d.say(done.say || done.note);
      if (stay) focus(...done.focus);
    } catch (error) {
      const kind = kindOf(error);
      const text = kind === 'gone' ? L('다른 곳에서 바뀐 기록이에요. 목록을 새로 불러왔어요.', 'This record changed elsewhere. The list is refreshed.')
        : kind === 'closed' ? L('지금은 할 수 없어요. 잠시 뒤 다시 해 주세요.', 'Not available right now. Please try again later.')
          : kind === 'update' ? L('앱이 새로워졌어요. 이 화면을 새로 고친 뒤 다시 해 주세요.', 'The app was updated. Reload this page and try again.')
            : L('끝내지 못했어요. 연결을 확인하고 다시 눌러 주세요.', 'Could not finish. Check your connection and press again.');
      // 목록을 새로 부르는 사이에 계정이 바뀌었으면 새 계정의 화면을 건드리지 않는다.
      if (kind === 'gone') { let list = true; try { list = await ask({ action: 'workday_list' }); } catch { /* 앞서 받은 목록을 그대로 둔다 */ } if (!list) return; }
      const stay = still();
      busy = false; if (here()) ui = { ...(stay && kind === 'gone' ? freshUi() : ui), error: text };
      d.render(false);
      if (stay) focus('wd-error', 'wd-title'); else d.say(text);
    }
  }
  const current = () => pickOf(records());
  const mark = (entry) => ({ record_id: entry.id, ref: entry.ref });
  /** 다시 눌렀으면 앞의 실패 글부터 걷는다. */
  const clearError = () => { if (ui.error) { ui = { ...ui, error: '' }; d.render(false); } };

  const actions = {
    wdKeep: () => keep(), wdKeepNew: () => keep(true),
    wdTwinClose() { ui = { ...ui, twin: false }; d.render(false); focus('wd-keep'); },
    /** 물음 앞에서 먼저 남긴 기록을 본다. 남기던 것은 그대로 두고 그 쪽과 오늘 화면에서 다시 열 수 있다. */
    wdSee() { if (note?.state === 'ok' && doc?.records.some((entry) => entry.id === note.record.serial)) picked = note.record.serial; ui = freshUi(); stop = ''; d.go('workday'); },
    /** 지금 계정이 내 것이 아닐 때. 로그아웃하고, 이 기록을 다음에 로그인하는 계정으로 넘긴다. 로그아웃이 안 되면 그대로 지금 계정의 것이다. */
    async wdSwitch() {
      if (busy || switching) return;
      switching = true;
      const was = me();
      try { d.storage?.removeItem(CLAIM_KEY); if (was && note?.state === 'ok') d.storage?.setItem(LEFT_KEY, `${note.at} ${was}`); } catch { /* 위와 같음 */ }
      try { await d.signOut(); } finally { switching = false; }
      // 로그아웃을 그만뒀으면 놓아준 적이 없다.
      if (was && me() === was) { try { d.storage?.removeItem(LEFT_KEY); } catch { /* 위와 같음 */ } }
      d.render(false);
      if (!me()) focus('wd-signin', 'wd-title');
    },
    /** 계정 연결이 끊겼으면 계정부터, 이어져 있으면 목록을 다시 읽는다. */
    async wdRetry() { if (me()) void load(); else await d.session.retry(); d.render(false); },
    wdResume() {
      note = readNote(); held = false; ui = freshUi(); stop = '';
      if (phase === 'error') phase = 'idle';
      if (note) d.go('wdKeep'); else d.render(false);
    },
    wdOpen() { ui = freshUi(); d.go('workday'); void load({ quiet: true }); },
    wdPick(el) { picked = el.dataset.id; ui = freshUi(); d.render(false); focus(el.id); d.say(current()?.record.job.title || ''); },
    wdSetup() { ui = { ...freshUi(), setup: true }; d.render(false); focus('wd-share-h'); },
    wdSetupClose() { ui = freshUi(); d.render(false); focus('wd-setup'); },
    wdShareOn() {
      const entry = current();
      if (!entry || !ui.adult) return;
      return act({ action: 'workday_share_on', ...mark(entry), days: ui.days, adult: true }, { say: L('확인 주소를 만들었어요.', 'The verification link is ready.'), focus: ['wd-copy'] });
    },
    wdShareOff() {
      const entry = current();
      if (!entry || !d.confirm(L('확인 주소를 끌까요? 이미 보낸 주소는 바로 열리지 않아요.', 'Turn off the verification link? A link you already sent stops working right away.'))) return;
      return act({ action: 'workday_share_off', ...mark(entry) }, { say: L('확인 주소를 껐어요.', 'The verification link is off.'), focus: ['wd-setup', 'wd-title'] });
    },
    async wdCopy() {
      const code = current()?.share?.code;
      clearError();
      if (!code) { ui = { ...ui, error: L('열어 둔 기간이 끝나 주소가 닫혔어요. 필요하면 다시 켜 주세요.', 'The days you chose are over, so the link is closed. Turn it on again if you need it.') }; d.render(false); focus('wd-error'); return; }
      try { await d.copy(CHECK_URL + code); d.say(L('주소를 복사했어요.', 'Link copied.')); const button = d.root.querySelector('#wd-copy'); if (button) button.textContent = L('복사했어요', 'Copied'); }
      catch { ui = { ...ui, error: L('복사하지 못했어요. 아래 주소를 길게 눌러 복사해 주세요.', 'Could not copy. Press and hold the link below to copy it.') }; d.render(false); focus('wd-error'); }
    },
    async wdPdf() {
      const entry = current();
      clearError();
      const button = d.root.querySelector('#wd-pdf');
      if (!entry || button?.disabled) return;
      if (button) button.disabled = true;
      try { save(await makeFile(entry.record, { keptAt: entry.keptAt })); d.say(L('PDF를 내려받았어요.', 'PDF saved.')); if (button) button.disabled = false; }
      catch { ui = { ...ui, error: L('PDF를 만들지 못했어요. 다시 눌러 주세요.', 'Could not make the PDF. Please press again.') }; d.render(false); focus('wd-error'); }
    },
    wdRemove() {
      const entry = current();
      if (!entry || !d.confirm(L('이 기록을 계정에서 지울까요? 켜 둔 확인 주소도 함께 닫혀요.', 'Delete this record from your account? Its verification link closes too.'))) return;
      return act({ action: 'workday_remove', ...mark(entry) }, { note: L('기록을 지웠어요.', 'Record deleted.'), focus: ['wd-title'] });
    },
    wdClear() {
      if (!d.confirm(L('계정의 일터 체험 기록을 모두 지울까요? 켜 둔 확인 주소도 모두 닫혀요. 되돌릴 수 없어요.', 'Delete all workday records in your account? Every verification link closes too. This cannot be undone.'))) return;
      return act({ action: 'workday_remove_all' }, { say: L('일터 체험 기록을 모두 지웠어요.', 'All workday records are deleted.'), focus: ['wd-all-open'] });
    },
    wdLadder() { const entry = current(); d.openLadder(entry && Object.hasOwn(WORKDAY_TRACKS, entry.record.job.id) ? WORKDAY_TRACKS[entry.record.job.id] : null); },
  };

  /** 나이 · 보호자 · 기간 · 성인 확인 칸. 처리했으면 true. */
  function change(el) {
    const a = el?.dataset?.action;
    if (a === 'wdAge' && ['adult', 'teen', 'under14'].includes(el.value)) ui = { ...ui, age: el.value, guardian: false, error: '' };
    else if (a === 'wdGuardian') ui = { ...ui, guardian: el.checked === true };
    else if (a === 'wdDays' && SHARE_DAYS.includes(Number(el.value))) ui = { ...ui, days: Number(el.value) };
    else if (a === 'wdAdult') ui = { ...ui, adult: el.checked === true };
    else return false;
    d.render(false); focus(el.id);
    return true;
  }

  /**
   * 그릴 때마다 부른다. 계정이 바뀌면 메모리를 비운다. 남기던 기록이 있으면 바로 목록을 읽고(첫 동의인지 알아야 한다),
   * 없으면 스위치를 한 번 묻고 열려 있을 때만 읽는다. 닫혀 있어도 「나」에서는 읽어, 남긴 기록을 늘 지울 수 있다.
   */
  function sync() {
    const now = me();
    if (now !== owner) { owner = now; reset(); }
    follow();
    // 계정을 확인하는 중에는 쪽지를 그대로 둔다.
    if (note?.state === 'ok' && (now || d.signedOut())) claim(now);
    expire();
    if (!now || phase !== 'idle') return;
    if ((note && !held) || open || (open === false && d.page() === 'profile')) { void load(); return; }
    if (asked) return;
    asked = true;
    const ticket = seq;
    void d.session.workdayStatus().then((on) => { if (ticket !== seq || now !== me()) return; open = on; if (on || d.page() === 'profile') void load(); });
  }

  // 시험 환경의 가짜 화면에는 잡아 두는 듣기가 없을 수 있다.
  d.root.addEventListener?.('cancel', (event) => { if (event.target?.id === 'wd-twin') { event.preventDefault(); actions.wdTwinClose(); } }, true);
  d.root.addEventListener?.('error', (event) => { if (event.target?.closest?.('.wd-photo,.wd-entry-photo')) event.target.remove(); }, true);

  return {
    actions, change, sync,
    /** 지금 그릴 쪽: 남기던 기록이 있으면 남기기 쪽, 더는 볼 수 없는 쪽이면 null. */
    place: (page) => (note && !held ? 'wdKeep' : page === 'wdKeep' || (page === 'workday' && !me()) ? null : page),
    /** 다른 쪽으로 간다. 남기던 기록은 들고 있다가 오늘 화면의 카드로 다시 연다. */
    leave(page) {
      if (page === 'wdKeep' && note) { if (note.state === 'ok') held = true; else note = null; ui = freshUi(); }
      else if (page === 'workday' || page === 'profile') ui = freshUi();
    },
    /** 「로그인 전 임시 자료 초기화」: 남기던 기록도 지운다. */
    clearNote: wipe,
    /** 그린 뒤에 부른다. 다시 그려도 「이미 남긴 기록」 물음이 창으로 남는다. */
    drawn() {
      const box = ui.twin ? d.root.querySelector('#wd-twin') : null, at = box?.querySelector?.(':focus');
      try { box?.close?.(); box?.showModal?.(); at?.focus(); } catch { /* 열린 채로 보인다 */ }
    },
    keepPage: () => renderKeep({ ...view(), phase: keepPhase() }),
    recordsPage: () => renderRecords({ ...view(), phase: phase === 'idle' ? 'wait' : phase }),
    cardHtml: () => renderWorkdayEntry(view()),
    settingsHtml: () => renderWorkdaySettings(view()),
  };
}
