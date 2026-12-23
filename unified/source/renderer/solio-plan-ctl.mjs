/* 「내 가게」 요금제 구역의 누름과 상태(2단계 설계 10장). 서버 상태와 돈 일의 차례는 앱 본체(solio-plan.cjs)가 쥐고,
   여기서는 지금 계정이 받은 상태와 화면의 펼침, 확인 기다림, 보내는 중, 마지막 실패 글만 쥔다.
   돈이 오가는 단추는 누르면 먼저 확인을 묻는다(askOf). 「확인」을 누르면 서버가 보여 준 값을 그대로 돌려보낸다(planInput).
   묻는 사이 상태가 바뀌어 그 일을 할 수 없게 됐으면 보내지 않고 바뀌었다고 말한다.
   api: 다리의 solioPlan({snapshot, act, terms, onChanged}), account(): 지금 계정 열쇠, render(): 다시 그리기 */
import { planSection, planTodayRows, planInput, askOf, failWords } from './solio-plan-model.mjs';
import { hashText, cutTitle } from './solio-today-list.mjs';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const sameInput = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);
const SIGNED_OUT = new Set(['LOGIN', 'SIGN_IN_REQUIRED', 'AUTH_CHANGED']);
// 화면을 오래 켜 두어도 결제일의 일(결제 실패 따위)이 오늘 목록에 서도록, 그릴 때 이만큼 지났으면 다시 읽는다.
// 본체(solio-plan.cjs)도 같은 동안은 서버에 다시 묻지 않고 들고 있는 상태를 준다
const REREAD = 10 * 60000;
// 읽지 못했으면 열 분을 기다리지 않고 이만큼 뒤에 서버에 다시 묻는다
const RETRY = 60000;

/* 본체와 앱이 쓰는 실패 코드를 화면 글의 코드로. 로그인이 끊긴 것은 로그인 글, 본체가 서지 못한 것은 답을 못 받은 글,
   화면이 본 판이 낡았거나 보낼 꼴이 맞지 않은 것은 바뀌었다는 글이다 */
export function failCode(code) {
  const c = typeof code === 'string' ? code : '';
  if (SIGNED_OUT.has(c)) return 'LOGIN';
  if (c === 'NOT_AVAILABLE' || c === 'LAUNCHER_ONLY' || !c) return 'NETWORK';
  if (c === 'STALE' || c === 'VALUE') return 'CHANGED';
  return c;
}

/* 오늘 목록의 돈 줄을 줄 계약(solio-today-list.mjs validateItem)의 꼴로. 원천은 돈 줄이 서는 가게 업무 자리(ops)를 함께 쓴다.
   노란 단추는 「내 가게에서 보기」 하나다. 늦은 결제 줄은 넘기지 않는다(카드를 바꾸면 저절로 빠진다) */
const tidy = more => ({ go: false, consent: null, ends: false, undo: false, busy: false, disabled: false, ...more });
export function planTodayItems(rows) {
  return (Array.isArray(rows) ? rows : []).map(r => {
    const title = cutTitle(r.title);
    const acts = [tidy({ id: 'look', label: r.act.label, kind: 'open', go: true, run: { open: { kind: 'shop-plan' } } })];
    if (r.key !== 'plan-late') acts.push(tidy({ id: 'later', label: '나중에 하기', kind: 'skip', ends: true, undo: true, run: { ledger: 'skip' } }));
    return { id: 'ops:' + r.key, src: 'ops', band: r.band, rank: r.rank, title, line: r.line, meta: '', fp: hashText(r.fp.map(String).join('\u0001')), group: null, row: null,
      detail: { kind: 'card', head: title, lead: r.line, table: [], draft: null, note: '', acts } };
  });
}

const closed = () => ({ open: false, ask: null, askText: '', askInput: null, busy: false, fail: '', back: '' });

export function createPlanCtl({ api = null, account = () => '', render = () => {}, now = Date.now } = {}) {
  const usable = !!api && typeof api.snapshot === 'function' && typeof api.act === 'function';
  /* read: 지금 상태를 확인했나('ok' 읽음, 'fail' 읽지 못함, '' 아직 모름), reading: 읽는 중 */
  const blank = acct => ({ account: acct, plan: null, key: '', seq: 0, readAt: 0, read: '', reading: false, ui: closed() });
  let st = blank(''), off = null, disposed = false;

  function mine() {
    const a = typeof account() === 'string' ? account() : '';
    if (st.account !== a) st = blank(a);
    return st;
  }
  /* 이 계정의 상태를 아직 읽지 않았거나 오래됐다(계정이 바뀐 직후도 여기 든다) */
  const due = s => { const t = now(); return !!s.account && (!s.readAt || t - s.readAt >= REREAD || t < s.readAt); };
  const draw = () => {
    if (disposed) return;
    try { render(); } catch { /* 그리기가 실패해도 상태는 그대로 둔다 */ }
  };

  /* fresh: 본체가 들고 있는 상태가 새것이어도 서버에 다시 묻는다(구역을 펼칠 때) */
  async function read({ fresh = false } = {}) {
    if (!usable || disposed) return;
    const s = mine();
    if (!s.account) return;
    const my = ++s.seq;
    s.readAt = now();
    s.reading = true;
    let r = null;
    try { r = await api.snapshot(fresh === true); } catch { r = null; }
    if (disposed || st !== s || my !== s.seq) return;
    s.reading = false;
    // 본체가 서버에 묻지 못해 앞서 받은 상태를 준 것(code가 붙음)도 읽지 못한 것이다
    if (r?.ok === true && isObj(r.plan) && typeof r.key === 'string' && r.key) { s.plan = r.plan; s.key = r.key; s.read = r.code ? 'fail' : 'ok'; }
    // 로그인이 끊겼으면 앞서 받은 상태도 거둔다
    else if (SIGNED_OUT.has(r?.code)) { s.plan = null; s.key = ''; s.read = ''; }
    // 이 창은 요금제를 다루지 않는다(런처 밖의 창)
    else if (r?.code === 'LAUNCHER_ONLY') s.read = '';
    // 잠깐 끊긴 것이면 앞의 상태는 그대로 두되 확인하지 못한 상태로 보인다(사는 단추를 세우지 않는다)
    else s.read = 'fail';
    if (s.read === 'fail') s.readAt = now() - REREAD + RETRY;
    // 다시 읽혔으면 앞서 세운 로그인 안내는 낡았다
    else if (s.read === 'ok' && s.ui.fail === failWords('LOGIN')) s.ui = { ...s.ui, fail: '' };
    stale(s);
    draw();
  }

  /* 확인을 묻는 사이 상태가 바뀌어 묻는 글(금액, 날, 카드)이나 보낼 값(카드의 표시, 기간의 결제 번호, 예약의 표식, 약관 판)이 달라졌으면 묻기를 거둔다.
     바뀐 글이나 바뀐 값으로 「확인」을 받지 않는다. 묻는 사이 상태를 읽지 못해도 거둔다(그 까닭은 구역이 말한다) */
  function stale(s) {
    if (!s.ui.ask || s.ui.busy) return false;
    if (s.read === 'ok' && askOf(s.ui.ask, s.plan, now()) === s.ui.askText && sameInput(planInput(s.ui.ask, s.plan), s.ui.askInput)) return false;
    s.ui = { ...s.ui, ask: null, askText: '', askInput: null, fail: s.read === 'ok' ? failWords('CHANGED') : '' };
    return true;
  }

  /* ready: 확인을 물을 때 쥔 보낼 값. 사람이 확인한 그 값을 보낸다 */
  async function send(s, arg, ready = null) {
    const input = ready || planInput(arg, s.plan);
    if (!input || !s.key || s.read !== 'ok') {
      s.ui = { ...s.ui, ask: null, askText: '', askInput: null, busy: false, fail: failWords('CHANGED') };
      draw();
      return false;
    }
    s.ui = { ...s.ui, busy: true, fail: '' };
    draw();
    let r = null;
    try { r = await api.act({ ...input, key: s.key }); } catch { r = null; }
    // 보내는 사이 계정이 바뀌었으면 앞 계정의 답을 새 계정 화면에 쓰지 않는다
    if (disposed || st !== s) return false;
    // 이 일보다 먼저 물은 상태가 뒤늦게 와서 이 답을 덮지 않게 한다
    // 답에 실린 상태는 이 일의 서버 답이라 지금 상태로 확인한 것이다
    if (isObj(r?.plan)) { s.plan = r.plan; s.seq++; s.read = 'ok'; s.reading = false; }
    const code = r?.ok === true ? '' : failCode(r?.code);
    if (code === 'LOGIN') { s.plan = null; s.key = ''; s.read = ''; }
    s.ui = { ...s.ui, ask: null, askText: '', askInput: null, busy: false, fail: code ? failWords(code, s.plan) : '' };
    draw();
    // 화면이 본 판이 낡았으면 새 상태를 읽어 다시 누르게 한다
    if (r?.code === 'STALE') void read({ fresh: true });
    return !code;
  }

  /* 「내 가게」 화면의 'plan:…' 단추. 받아 처리했으면 true */
  function act(arg) {
    if (!usable || disposed || typeof arg !== 'string' || !arg.startsWith('plan:')) return false;
    const s = mine();
    if (!s.account) return false;
    const op = arg.split(':')[1] || '';
    // 보내는 동안에는 접거나 취소하지 않는다. 답이 오면 그 자리에 결과가 보인다
    if (s.ui.busy) return true;
    if (op === 'open') {
      s.ui = { ...closed(), open: true };
      draw();
      void read({ fresh: true });
      return true;
    }
    if (op === 'fold') { s.ui = closed(); draw(); return true; }
    // 접힌 동안에는 카드의 단추가 없다. 늦게 온 누름은 받기만 하고 아무것도 하지 않는다
    if (!s.ui.open) return true;
    // 약관은 본체가 서버가 준 주소로 연다. 열지 못하면 그 자리에 까닭을 적는다
    if (op === 'terms') {
      void Promise.resolve().then(() => (typeof api.terms === 'function' ? api.terms() : { ok: false, code: 'NETWORK' })).catch(() => null).then(r => {
        if (disposed || st !== s || r?.ok === true) return;
        s.ui = { ...s.ui, fail: failWords(failCode(r?.code)) };
        draw();
      });
      return true;
    }
    if (op === 'cancel') { s.ui = { ...s.ui, ask: null, askText: '', askInput: null, fail: '' }; draw(); return true; }
    if (op === 'confirm') {
      if (!s.ui.ask) return true;
      if (stale(s)) { draw(); return true; }
      void send(s, s.ui.ask, s.ui.askInput);
      return true;
    }
    // 지금 상태를 확인하지 못한 동안에는 단추가 서지 않는다. 늦게 온 누름은 받기만 한다(까닭은 구역이 말하고 있다)
    if (s.read !== 'ok') return true;
    // 예약 취소는 돈이 오가지 않아 묻지 않고 보낸다
    if (op === 'keep') { s.ui = { ...s.ui, back: arg }; void send(s, arg); return true; }
    // 묻는 글과 함께 보낼 값을 쥔다. 「확인」은 사람이 본 그 값만 보낸다
    const ask = askOf(arg, s.plan, now()), input = ask ? planInput(arg, s.plan) : null;
    s.ui = ask && input ? { ...s.ui, ask: arg, askText: ask, askInput: input, back: arg, fail: '' } : { ...s.ui, ask: null, askText: '', askInput: null, fail: failWords('CHANGED') };
    draw();
    return true;
  }

  /* 「내 가게」 구역 하나(없으면 null). work: 솔리오 일 상태({open, plan, top, level, use}) */
  function scene(work) {
    const s = mine();
    if (!usable || !s.account) return null;
    // 앞 읽기가 실패했으면 본체가 들고 있는 상태 말고 서버에 다시 묻는다(본체가 바뀌었다고 알려 읽을 때는 들고 있는 것을 읽는다)
    if (due(s)) void read({ fresh: s.read === 'fail' });
    const sec = planSection(s.plan, work, { ...s.ui, read: s.read === 'ok' ? 'ok' : s.reading ? 'wait' : s.read }, now());
    if (sec?.card) sec.card.back = s.ui.back || '';
    return sec;
  }

  /* 오늘 목록의 돈 줄(셋뿐이다). 줄 계약의 꼴로 낸다 */
  function todayRows() {
    const s = mine();
    if (!usable || disposed || !s.account) return [];
    if (due(s)) void read({ fresh: s.read === 'fail' });
    return planTodayItems(planTodayRows(s.plan, now()));
  }

  /* 오늘 목록의 「내 가게에서 보기」: 구역을 펼친 채로 연다 */
  function openCard() {
    const s = mine();
    if (!usable || disposed || !s.account) return false;
    if (!s.ui.open) {
      s.ui = { ...closed(), open: true };
      void read({ fresh: true });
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
