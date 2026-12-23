/* 「내 가게」 맡기기 구역의 누름과 상태(3단계 설계 10장). 서버 상태와 요청 번호는 앱 본체(solio-hand.cjs)가 쥐고,
   여기서는 지금 계정이 받은 상태와 화면의 펼침, 확인 기다림, 보내는 중, 마지막 실패 글만 쥔다.
   견적 받기, 맡기기, 확인, 거두기는 누르면 먼저 묻고(handAskText), 「확인」을 누르면 물을 때 쥔 값을 보낸다(handInput).
   묻는 사이 값(rev, 할인, 받을 날, 요청서)이 바뀌었거나 서버가 CHANGED로 받지 않았으면 보내지 않고 바뀐 값으로 다시 묻는다.
   api: 다리의 solioHand({snapshot, act, open, onChanged}), account(): 지금 계정 열쇠,
   canon(): 요청서를 옮길 내 가게 정보({state, doc}), render(): 다시 그리기,
   spent(): 맡기기가 지갑을 움직였다(요금제 구역의 크레딧도 새로 읽을 때) */
import { handSection, handTodayRows, handInput, handAskText, handFail, briefFrom, HAND_ASKED, HAND_TEXT } from './solio-hand-model.mjs';
import { hashText, cutTitle } from './solio-today-list.mjs';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const sameInput = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);
const SIGNED_OUT = new Set(['LOGIN', 'SIGN_IN_REQUIRED', 'AUTH_CHANGED']);
const ASKED = new Set(HAND_ASKED);
const WHY = new Set(['diff', 'open', 'fix']);
// 화면을 오래 켜 두어도 견적과 결과물이 오늘 목록에 서도록, 그릴 때 이만큼 지났으면 다시 읽는다.
// 본체(solio-hand.cjs)도 같은 동안은 서버에 다시 묻지 않고 들고 있는 상태를 준다
const REREAD = 10 * 60000;
// 읽지 못했으면 열 분을 기다리지 않고 이만큼 뒤에 서버에 다시 묻는다
const RETRY = 60000;
// 실패 글이 어느 상태를 보고 한 말인지 적어 두는 표식
const markOf = hand => JSON.stringify(hand ?? null);
// 지갑에 보이는 수: 쓸 수 있는 충전 크레딧과 크레딧을 맡아 둔 일들
const purseOf = hand => [hand.bought, ...(Array.isArray(hand.orders) ? hand.orders : []).filter(o => isObj(o) && o.hold && !o.end).map(o => o.id)].join();
const opOf = arg => (typeof arg === 'string' ? arg.split(':')[1] || '' : '');
const idOf = arg => (typeof arg === 'string' ? arg.split(':')[2] || '' : '');

/* 본체와 앱이 쓰는 실패 코드를 화면 글의 코드로. 로그인이 끊긴 것은 로그인 글, 본체가 서지 못한 것은 답을 못 받은 글,
   화면이 본 판이 낡았거나 보낼 꼴이 맞지 않은 것은 바뀌었다는 글이다 */
export function failCode(code) {
  const c = typeof code === 'string' ? code : '';
  if (SIGNED_OUT.has(c)) return 'LOGIN';
  if (c === 'NOT_AVAILABLE' || c === 'LAUNCHER_ONLY' || c === 'NONE' || !c) return 'NETWORK';
  if (c === 'STALE' || c === 'VALUE') return 'CHANGED';
  return c;
}

/* 오늘 목록의 맡기기 줄을 줄 계약(solio-today-list.mjs validateItem)의 꼴로. 원천은 요금제 돈 줄과 같은 가게 업무 자리(ops)다.
   노란 단추는 「내 가게에서 보기」 하나다 */
const tidy = more => ({ go: false, consent: null, ends: false, undo: false, busy: false, disabled: false, ...more });
export function handTodayItems(rows) {
  return (Array.isArray(rows) ? rows : []).map(r => {
    const title = cutTitle(r.title);
    const acts = [tidy({ id: 'look', label: HAND_TEXT.open, kind: 'open', go: true, run: { open: { kind: 'shop-hand' } } }),
      tidy({ id: 'later', label: HAND_TEXT.later, kind: 'skip', ends: true, undo: true, run: { ledger: 'skip' } })];
    return { id: 'ops:' + r.key, src: 'ops', band: r.band, rank: r.rank, title, line: r.line, meta: '', fp: hashText(r.fp.map(String).join('\u0001')), group: null, row: null,
      detail: { kind: 'card', head: title, lead: r.line, table: [], draft: null, note: '', acts } };
  });
}

const closed = () => ({ open: false, ask: null, askText: '', askInput: null, busy: false, fail: '', failOn: '', back: '' });
const unasked = { ask: null, askText: '', askInput: null };

export function createHandCtl({ api = null, account = () => '', canon = () => null, render = () => {}, spent = () => {}, now = Date.now } = {}) {
  const usable = !!api && typeof api.snapshot === 'function' && typeof api.act === 'function';
  /* read: 지금 상태를 확인했나('ok' 읽음, 'fail' 읽지 못함, '' 아직 모름이거나 서버에 이 길이 없음), reading: 읽는 중,
     checking: 구역을 펼치며 새로 묻는 중(답이 올 때까지 단추가 쉰다) */
  const blank = acct => ({ account: acct, hand: null, key: '', seq: 0, readAt: 0, read: '', reading: false, checking: false, ui: closed() });
  let st = blank(''), off = null, disposed = false;

  function mine() {
    const a = typeof account() === 'string' ? account() : '';
    if (st.account !== a) st = blank(a);
    return st;
  }
  /* 이 계정의 상태를 아직 읽지 않았거나 오래됐다(계정이 바뀐 직후도 여기 든다) */
  const due = s => { const t = now(); return !!s.account && (!s.readAt || t - s.readAt >= REREAD || t < s.readAt); };
  // 첫 읽기는 본체가 들고 있는 상태를 받고, 오래돼 다시 읽을 때는 서버에 새로 묻는다. 본체가 같은 상태를 몇 초 늦게 받아 두었으면
  // 본체의 열 분이 아직 안 지나, 들고 있던 것을 받고 또 열 분을 기다리게 된다
  const keepUp = s => { if (due(s)) void read({ fresh: s.readAt > 0 }); };
  // 실패 글과 그때 본 상태의 표식을 함께 쥔다
  const said = (s, code, short = 0) => (code ? { fail: handFail(code, short), failOn: markOf(s.hand) } : { fail: '', failOn: '' });
  /* 새 상태를 받는다. 쓸 수 있는 충전 크레딧이나 맡아 둔 일이 달라졌으면(맡기기, 거두기, 확인, SYNK의 취소) 요금제 구역도 새로 읽게 알린다 */
  function take(s, hand) {
    const was = s.hand;
    s.hand = hand;
    if (was && purseOf(was) !== purseOf(hand)) try { spent(); } catch { /* 요금제 구역은 제 차례에 다시 읽는다 */ }
  }
  const draw = () => {
    if (disposed) return;
    try { render(); } catch { /* 그리기가 실패해도 상태는 그대로 둔다 */ }
  };
  // 요청서를 옮길 내 가게 정보. 화면 조종기가 다 서기 전에 불려도 깨지지 않는다
  const brief = () => {
    try { return briefFrom(canon()); } catch { return briefFrom({ state: 'loading' }); }
  };

  /* fresh: 본체가 들고 있는 상태가 새것이어도 서버에 다시 묻는다(구역을 펼칠 때), check: 답이 올 때까지 단추가 쉰다(앞서 받은 내용으로 누르지 않게) */
  async function read({ fresh = false, check = false } = {}) {
    if (!usable || disposed) return;
    const s = mine();
    if (!s.account) return;
    const my = ++s.seq;
    s.readAt = now();
    s.reading = true;
    if (check) s.checking = true;
    let r = null;
    try { r = await api.snapshot(fresh === true); } catch { r = null; }
    if (disposed || st !== s || my !== s.seq) return;
    s.reading = s.checking = false;
    // 본체가 서버에 묻지 못해 앞서 받은 상태를 준 것(code가 붙음)도 읽지 못한 것이다
    if (r?.ok === true && isObj(r.hand) && typeof r.key === 'string' && r.key) { take(s, r.hand); s.key = r.key; s.read = r.code ? 'fail' : 'ok'; }
    // 로그인이 끊겼거나 서버에 맡기기 길이 아직 없으면(NONE) 앞서 받은 상태도 거두고 구역을 세우지 않는다. 길이 없으면 열 분 뒤에 다시 묻는다
    else if (SIGNED_OUT.has(r?.code) || r?.code === 'NONE') { s.hand = null; s.key = ''; s.read = ''; }
    // 이 창은 맡기기를 다루지 않는다(런처 밖의 창)
    else if (r?.code === 'LAUNCHER_ONLY') s.read = '';
    // 잠깐 끊긴 것이면 앞의 상태는 그대로 두되 확인하지 못한 상태로 보인다(단추를 세우지 않는다)
    else s.read = 'fail';
    if (s.read === 'fail') s.readAt = now() - REREAD + RETRY;
    // 실패 글은 그때 본 상태에 대한 말이다. 그 뒤 내용이 달라졌으면 낡았다(로그인 안내, 충전하기 전의 모자란 수). 묻는 자리의 「바뀌었다」는 글은 둔다
    else if (s.read === 'ok' && s.ui.fail && !s.ui.ask && s.ui.failOn !== markOf(s.hand)) s.ui = { ...s.ui, ...said(s, '') };
    restale(s);
    draw();
  }

  /* 묻는 사이 상태가 바뀌면 묻는 글과 보낼 값을 새 상태로 다시 짓고, 바뀌었다고 함께 말한다. 그 일을 더는 할 수 없으면 묻기를 거둔다.
     바뀐 글이나 바뀐 값으로 「확인」을 받지 않는다. 묻는 사이 상태를 읽지 못해도 거둔다(그 까닭은 구역이 말한다) */
  function restale(s) {
    if (!s.ui.ask || s.ui.busy) return false;
    const arg = s.ui.ask;
    if (s.read === 'ok') {
      const text = handAskText(arg, s.hand, now()), input = text ? handInput(arg, s.hand, brief(), now()) : null;
      if (text && text === s.ui.askText && sameInput(input, s.ui.askInput)) return false;
      if (text && input) { s.ui = { ...s.ui, askText: text, askInput: input, ...said(s, 'CHANGED') }; return true; }
    }
    s.ui = { ...s.ui, ...unasked, ...said(s, s.read === 'ok' ? 'CHANGED' : '') };
    return true;
  }

  /* 견적 받기를 묻는 사이 사장님이 내 가게 정보를 고치면 보낼 요청서도 지금 것으로 맞춘다. 묻는 글이 「내 가게 정보로 쓴 요청서」라 같은 말이다.
     가게 이름을 지워 보낼 수 없게 됐으면 묻기를 거둔다(왜 못 보내는지는 요청서 줄이 말한다) */
  function rebrief(s) {
    if (opOf(s.ui.ask) !== 'ask' || s.ui.busy || s.read !== 'ok') return;
    const b = brief();
    if (b.state === 'wait') return;
    const input = handInput(s.ui.ask, s.hand, b, now());
    if (!sameInput(input, s.ui.askInput)) s.ui = input ? { ...s.ui, askInput: input } : { ...s.ui, ...unasked, ...said(s, '') };
  }

  /* arg: 누른 단추, input: 보낼 값(묻는 일은 물을 때 쥔 값, 문제 알리기는 고른 까닭까지) */
  async function send(s, arg, input) {
    if (!input || !s.key || s.read !== 'ok') {
      s.ui = { ...s.ui, ...unasked, busy: false, ...said(s, 'CHANGED') };
      draw();
      return false;
    }
    s.ui = { ...s.ui, busy: true, ...said(s, '') };
    draw();
    let r = null;
    try { r = await api.act({ ...input, key: s.key }); } catch { r = null; }
    // 보내는 사이 계정이 바뀌었으면 앞 계정의 답을 새 계정 화면에 쓰지 않는다
    if (disposed || st !== s) return false;
    // 답에 실린 상태는 이 일의 서버 답이라 지금 상태로 확인한 것이다. 이 일보다 먼저 물은 상태가 뒤늦게 와서 덮지 않게 한다
    if (isObj(r?.hand)) { take(s, r.hand); s.seq++; s.read = 'ok'; s.reading = s.checking = false; }
    const code = r?.ok === true ? '' : failCode(r?.code);
    if (code === 'LOGIN') { s.hand = null; s.key = ''; s.read = ''; }
    // 서버가 그사이 바뀐 값(rev, 할인, 받을 날)으로 받지 않았으면 다시 보내지 않고, 같은 일을 새 값으로 다시 묻는다
    if (r?.code === 'CHANGED' && ASKED.has(opOf(arg)) && isObj(r.hand)) {
      const text = handAskText(arg, s.hand, now()), again = text ? handInput(arg, s.hand, brief(), now()) : null;
      if (text && again) {
        s.ui = { ...s.ui, ask: arg, askText: text, askInput: again, busy: false, ...said(s, 'CHANGED') };
        draw();
        return false;
      }
    }
    s.ui = { ...s.ui, ...unasked, busy: false, ...said(s, code, r?.short) };
    draw();
    // 화면이 본 판이 낡았으면 새 상태를 읽어 다시 누르게 한다
    if (r?.code === 'STALE') void read({ fresh: true });
    return !code;
  }

  /* 결과물 열기: 주소는 본체가 들고 있는 상태에서 꺼내 정해 둔 곳인지 다시 보고 연다. 열지 못하면 그 자리에 까닭을 적는다 */
  function openLink(s, id) {
    const key = s.key;
    if (typeof api.open !== 'function' || !key) { s.ui = { ...s.ui, ...said(s, 'LINK') }; draw(); return; }
    void Promise.resolve().then(() => api.open({ key, id })).catch(() => null).then(r => {
      if (disposed || st !== s || r?.ok === true) return;
      const code = r?.code === 'LINK' || r?.code === 'BROWSER' ? r.code : failCode(r?.code);
      if (code === 'LOGIN') { s.hand = null; s.key = ''; s.read = ''; }
      s.ui = { ...s.ui, ...said(s, code) };
      draw();
      if (r?.code === 'STALE') void read({ fresh: true });
    });
  }

  /* 「내 가게」 화면의 'hand:…' 단추. 받아 처리했으면 true. 내 가게 정보 고치기(hand:field:)와 충전(hand:charge)은 화면 조종기가 맡는다 */
  function act(arg) {
    if (!usable || disposed || typeof arg !== 'string' || !arg.startsWith('hand:')) return false;
    const op = opOf(arg), id = idOf(arg);
    if (op === 'field' || op === 'charge') return false;
    const s = mine();
    if (!s.account) return false;
    // 보내는 동안에는 접거나 취소하지 않는다. 답이 오면 그 자리에 결과가 보인다
    if (s.ui.busy) return true;
    if (op === 'open') {
      s.ui = { ...closed(), open: true };
      // 읽기를 먼저 시작해야 첫 그림부터 단추가 쉰다
      void read({ fresh: true, check: true });
      draw();
      return true;
    }
    if (op === 'fold') { s.ui = closed(); draw(); return true; }
    // 접힌 동안에는 카드의 단추가 없다. 늦게 온 누름은 받기만 하고 아무것도 하지 않는다
    if (!s.ui.open) return true;
    if (op === 'cancel') { s.ui = { ...s.ui, ...unasked, ...said(s, '') }; draw(); return true; }
    if (op === 'confirm') {
      if (!s.ui.ask || opOf(s.ui.ask) === 'trouble') return true;
      if (restale(s)) { draw(); return true; }
      void send(s, s.ui.ask, s.ui.askInput);
      return true;
    }
    // 문제 알리기에서 무엇이 문제인지 골랐다
    if (op === 'pick') {
      if (!s.ui.ask || opOf(s.ui.ask) !== 'trouble' || !WHY.has(id)) return true;
      if (restale(s)) { draw(); return true; }
      void send(s, s.ui.ask, { ...s.ui.askInput, why: id });
      return true;
    }
    // 지금 상태를 확인하지 못한 동안에는 단추가 서지 않고, 펼치며 새로 묻는 동안에는 단추가 쉰다. 늦게 온 누름은 받기만 한다(까닭은 구역이 말하고 있다)
    if (s.read !== 'ok' || s.checking) return true;
    if (op === 'link') { s.ui = { ...s.ui, back: arg, ...said(s, '') }; openLink(s, id); return true; }
    const input = handInput(arg, s.hand, brief(), now());
    if (!input) { s.ui = { ...s.ui, ...unasked, ...said(s, 'CHANGED') }; draw(); return true; }
    // 의뢰 거두기와 견적 거절은 크레딧이 움직이지 않아 묻지 않고 보낸다
    if (!ASKED.has(op)) { s.ui = { ...s.ui, back: arg }; void send(s, arg, input); return true; }
    // 묻는 글과 함께 보낼 값을 쥔다. 「확인」은 사람이 본 그 값만 보낸다
    const text = handAskText(arg, s.hand, now());
    s.ui = text ? { ...s.ui, ask: arg, askText: text, askInput: input, back: arg, ...said(s, '') } : { ...s.ui, ...unasked, ...said(s, 'CHANGED') };
    draw();
    return true;
  }

  /* 「내 가게」 구역 하나(없으면 null) */
  function scene() {
    const s = mine();
    if (!usable || !s.account) return null;
    keepUp(s);
    rebrief(s);
    // 끊긴 동안 저절로 다시 읽을 때는 읽지 못했다는 알림을 그대로 둔다. 걷었다가 또 세우면 새 알림으로 보여 1분마다 초점과 방이 끌려간다
    const read = s.read === 'ok' ? 'ok' : s.reading && (s.checking || s.read !== 'fail') ? 'wait' : s.read;
    const sec = handSection(s.hand, brief(), { ...s.ui, read, check: s.checking }, now());
    if (sec?.card) sec.card.back = s.ui.back || '';
    return sec;
  }

  /* 오늘 목록의 맡기기 줄. 줄 계약의 꼴로 낸다 */
  function todayRows() {
    const s = mine();
    if (!usable || disposed || !s.account) return [];
    keepUp(s);
    return handTodayItems(handTodayRows(s.hand, brief(), now()));
  }

  /* 오늘 목록의 「내 가게에서 보기」: 구역을 펼친 채로 연다 */
  function openCard() {
    const s = mine();
    if (!usable || disposed || !s.account) return false;
    if (!s.ui.open) {
      s.ui = { ...closed(), open: true };
      void read({ fresh: true, check: true });
    }
    return true;
  }

  function start() {
    if (!usable || disposed || off) return;
    try {
      const unsubscribe = typeof api.onChanged === 'function' ? api.onChanged(() => { void read(); }) : null;
      off = typeof unsubscribe === 'function' ? unsubscribe : null;
    } catch { off = null; }
    // 첫 읽기는 지금 돌던 일이 끝난 뒤에 한다. 화면 조종기가 아직 서는 중에 부르면 계정 열쇠를 읽을 수 없다
    void Promise.resolve().then(() => read());
  }

  function dispose() {
    disposed = true;
    try { off?.(); } catch { /* 이미 닫힌 다리다 */ }
    off = null;
  }

  return { start, read, act, scene, todayRows, openCard, dispose, get busy() { return mine().ui.busy; } };
}
