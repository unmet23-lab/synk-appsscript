/* 솔리오 오늘 한 목록의 조정기(docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3-4, 3-5, 3-6).
   계정 하나의 목록 상태(고른 줄, 펼침, 메뉴, 알림, 하는 중, 결과 한 줄), 목록 장부, 내 가게 정보 폼, 점검 판정 기억을 쥐고,
   뷰의 메시지를 지금 장면의 단추 열쇠로 풀어 원천별 처리기에 나눈다. 처리기(일감, 가게 업무, 모은 자료, 정본, 점검 줄)는 본체가 run으로 준다.
   이 모듈은 화면과 저장소를 모른다. 모든 비동기 답은 누를 때 본 계정을 들고 가서 답이 올 때 다시 견주고, 다르면 버린다(3-5).
   새 기능은 이 조정기에 단추나 글을 더하지 않고 목록 모듈(solio-today-list.mjs)의 원천에서 줄을 낸다(6-1) */
import { BOT_FIELD_MAX } from './solio-bots-model.mjs';
import { buildTodayModel, ledgerOf, ledgerPrune, ledgerMark, ledgerDrop, rememberCheck, keptVerdicts, nextAfter, busyKey, textKey, cutTitle, CANON_FIELDS, canonValueAt, COPY_GUARD_MS } from './solio-today-list.mjs';

export const LIST_LEDGER_KEY = 'synk.solio.today.list.';
export const LIST_SEEN_KEY = 'synk.solio.today.seen.';   // 앱을 다시 켜도 남길 점검 판정(KEPT_ROWS의 줄만)
export const LIST_TOAST_MS = 6000;
export const LIST_STORE_MS = 12000;
export const LIST_TEXT = Object.freeze({
  store: '끝낸 표시를 이 PC에 남기지 못했습니다. 앱을 다시 열면 다시 보일 수 있습니다.',
  done: '끝낸 일로 적었습니다.',
  sent: '보낸 것으로 적었습니다.',
  answered: '「{who}」에 답했습니다.',
  seen: '확인한 것으로 적었습니다.',
  skipped: '나중에 할 일로 넘겼습니다.',
  saved: '내 가게 정보를 저장했습니다.',
  conflict: '다른 곳에서 고쳐 다시 불러왔습니다. 확인하고 다시 저장해 주세요.',
  saveFail: '저장하지 못했습니다. 잠시 뒤 다시 저장해 주세요.',
  authChanged: '로그인한 계정이 바뀌어 저장하지 않았습니다.',
  webKept: '가게 정보가 이미 채워져 있어 바꾸지 않고 그대로 두었습니다.',
  cant: '여기서 끝내지 못했습니다. 그 방에서 확인해 주세요.',
  moved: '매일 점검을 밤 11시로 옮겼습니다.',
  kept: '매일 점검 시각을 그대로 둡니다.',
});

const WHO_MAX = 28;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
/* 보이는 줄의 차례 */
const idsOf = sc => { const b = sc?.bands || {}; return [...(b.setup?.rows || []), ...(b.now?.rows || []), ...(b.week?.rows || [])].map(r => r.id); };
/* 누른 단추가 실제로 한 일. 한 장씩 보기의 친구는 이것으로만 「보냈다」, 「건넸다」라고 말한다(solio-today-deck.mjs의 how).
   모르는 단추는 비워 두고, 그때는 두루 쓰는 말로 기뻐한다. 고르기(choose)는 본체가 준 이름으로만 안다: 「직접 연락했어요」는 보낸 것이고 「이 연락은 처리했어요」는 무엇을 했는지 모른다 */
const DID_OP = Object.freeze({ sent: 'sent', deliver: 'hand', deposit: 'paid', payment: 'paid', eve: 'eve' });
export function howOf(a) {
  const r = isObj(a?.run) ? a.run : {}, o = isObj(r.ops) ? r.ops : {}, w = isObj(o.work?.input) ? o.work.input : null, label = str(a?.label);
  if (isObj(r.queue)) return r.queue.kind !== 'mark' ? '' : str(r.queue.key).startsWith('quote:') ? 'sent' : /봤|확인했/.test(label) ? 'seen' : '';
  if (w) return w.op === 'follow' ? (w.result === 'done' ? 'again' : 'left') : DID_OP[w.op] || '';
  if (o.mark) return o.mark === 'sent' || o.mark === 'seen' ? o.mark : '';
  if (isObj(r.agenda)) return a.id === 'sent' ? 'sent' : '';
  // 「보내기」는 이제 보내기 시작한 것이고(send), 「갔어요」는 보낸 것이다
  if (isObj(o.reply)) return o.reply.op === 'send' ? 'send' : o.reply.op === 'sent' ? 'sent' : '';
  if (o.choose) return /보냈|연락했|답했/.test(label) ? 'sent' : '';
  return isObj(o.money) && /받았/.test(label) ? 'paid' : '';
}
const freshForm = () => ({ typing: false, web: null, from: '', values: {}, orig: {}, other: {}, base: null, stamp: '', busy: false, msg: '', fail: false });
const freshUi = narrow => ({ sel: null, week: false, open: false, narrow: narrow === true, menu: null, ask: null, toast: null, busy: {}, notes: {}, copied: {}, wrote: {}, next: {}, storeNote: '' });

/* toastMs(): 되돌리기 알림을 더 오래 두어야 할 때의 ms(한 장씩 보기는 끝낸 순간이 지나는 동안에도 되돌릴 틈을 남긴다).
   원천이 되돌릴 수 있는 동안(hold)을 알려 주면 어느 보기에서나 그만큼 세운다(보낸 답장은 그 뒤에 나간다).
   run(본체가 주는 처리기). 모두 고를 수 있고, 없으면 그 동작은 받지 않는다.
   queue(key, actId, still) → { ok, note, copied, gone, pass } 또는 그 약속: 일감 카드의 메일 열기, 복사, 방 열기, 본체 일(끝냄은 빼고).
     pass는 하지 않기로 골라 줄이 빠진 것이다(「계획서가 없어요」). 끝낸 일로 치지 않는다
   queueDone(key, on) → { saved }: 일감 기록의 done을 적거나 지운다
   finished({ item, owner, how }): 사람이 줄 하나를 끝냈다(넘기기와 나중에 하기는 아니다). 본체가 끝냈을 때의 소리와 표정을 낸다. 문의 묶음이면 owner가 그 문의이고, how는 누른 단추가 실제로 한 일이다(howOf)
   passed(): 넘겼거나 나중으로 미뤘다. undone({ item, owner }): 방금 끝낸 것을 되돌렸다
   shown(id): 사람이 누르지 않았는데 그 줄을 골랐다(웹에서 넘어온 값을 적었다, 장부의 줄이 이어서 할 줄로 넘어갔다, 창에 파일을 놓았다). 한 장씩 보기도 그 카드를 내민다
   fix({ key, id, step }, tell) → 불리언: 점검 줄과 처음 설정의 그 자리 단추(todayFixAct). 잘 끝나면 화면을 다시 그린 뒤 tell(결과 한 줄)을 부른다. 참이면 알림으로 말한 것이다
   open(open) → 불리언: 줄의 여는 곳
   ops(run, still) → { ok, note, copied, say, gone, undo }: 가게 업무의 고르기, 초안 복사, 견적 비서와 가게 업무 열기, 폴더 고르기와 매출 장부의 돈 줄.
     undo는 되돌릴 때 ops에 다시 건넬 부탁이다
   collect({ readId, contestId }, still) → { ok, note }: 모은 공고의 원문 열기(본체가 출처 목록의 도메인일 때만 기본 브라우저로 연다)
   bot({ type, … }, still) → { ok, note, say }: 정해진 때에 스스로 하는 일의 켜기, 원문 열기, 넘기기와 그 되돌리기
   reply({ key, do, … }) → 불리언: 문의 카드 안에서 끝나는 일(글 칸으로 가기, 값 칸 펼치기, 첫 발송의 주소 확인을 펼치고 닫기). replyField(이름, 값): 그 카드의 글 칸과 값 칸(solio-today-reply.mjs)
   std({ do, id, what, seen, ask, step }, still) → { ok, note, say, gone, pass, undo }: 솔리오 표준의 기능에 시키신 일(solio-std-view.mjs의 stdReply). 넘기신 것은 본체가 기억하고, 되돌리기도 std로 다시 부탁한다
   tax(부탁, still) → { ok, note, say, gone, undo, copied, row }: 가게 장부의 줄(solio-tax-ctl.mjs). row는 이어서 펼칠 줄이고, 되돌리기도 tax로 다시 부탁한다
   field(key, value) → 불리언: 앞글자가 「tax:」인 칸. 값은 그 조정기가 쥔다
   drop(files) → 줄 열쇠, { say }, null: 창에 놓은 파일. 받았으면 그 줄을 펼치고, 지금 받지 못하면 그 까닭(say)을 알린다
   canonSave({ canon, expectedVersion, sessionStamp }, still) → 정본 다리의 답
   firstrun() → 불리언: 처음 안내 겹창 열기
   sweep(), reread(), time() → 불리언: 점검 단추, 다시 읽기, 시각 바꾸기
   ask(choice) → { ok }: 9시에서 옮길지 묻는 답 */
export function createTodayListCtl({ now = Date.now, store = null, setTimer = null, clearTimer = null, render = () => {}, account = () => null, toastMs = null, run = {} } = {}) {
  const fresh = (acct, narrow = false) => ({ account: acct, ui: freshUi(narrow), ledger: null, warned: false, form: freshForm(), fill: null, bot: {}, canon: null, memory: null, seen: '', undo: null, held: [], up: null, back: 0, later: '', toastTimer: null, timers: new Set(), last: null });
  let st = fresh(null), disposed = false;
  const h = (name, ...args) => (typeof run[name] === 'function' ? run[name](...args) : undefined);

  const drop = t => { try { clearTimer?.(t); } catch { /* 타이머가 없어도 된다 */ } };
  function stopToast(s = st) { if (s.toastTimer != null) { drop(s.toastTimer); s.timers.delete(s.toastTimer); s.toastTimer = null; } }
  function stopAll(s = st) { for (const t of s.timers) drop(t); s.timers.clear(); s.toastTimer = null; }
  /* 조금 뒤 이 계정의 화면을 한 번 고친다. 계정이 바뀌었거나 닫혔으면 아무것도 하지 않는다 */
  function after(ms, fn) {
    if (typeof setTimer !== 'function') return null;
    const mine = st;
    const t = setTimer(() => { mine.timers.delete(t); if (st !== mine || disposed) return; fn(mine); render(); }, ms);
    mine.timers.add(t);
    return t;
  }
  /* 계정이 바뀌면 목록 상태, 장부, 폼, 기억을 모두 새로 시작한다. 창 폭(narrow)만 그대로 둔다 */
  function sync() {
    const acct = account() || null;
    if (acct === st.account) return;
    stopAll();
    st = fresh(acct, st.ui.narrow);
  }

  /* ── 목록 장부(3-4) ── */
  function ledger() {
    if (!st.ledger) {
      let raw = null;
      try { raw = st.account ? JSON.parse(store?.get?.(LIST_LEDGER_KEY + st.account) || 'null') : null; } catch { raw = null; }
      st.ledger = ledgerPrune(ledgerOf(raw), now());
    }
    return st.ledger;
  }
  function warnStore() { if (st.warned) return; st.warned = true; st.ui.storeNote = LIST_TEXT.store; after(LIST_STORE_MS, s => { s.ui.storeNote = ''; }); }
  /* 메모리의 장부가 이번 실행의 정본이다. 저장소에 쓰지 못하면 이번 실행 동안만 빼 두고 상태줄에 한 번 말한다 */
  function ledgerWrite(next) {
    st.ledger = next;
    let ok = false;
    try { ok = !!st.account && store?.set?.(LIST_LEDGER_KEY + st.account, JSON.stringify(next)) === true; } catch { ok = false; }
    if (!ok) warnStore();
    return ok;
  }

  /* ── 점검 판정의 기억(3-3 ①) ──
     이번 실행의 판정은 메모리에 줄째로 쥐고, 본체가 다시 켜면 잊는 줄(KEPT_ROWS)만 판정과 글을 계정마다 저장한다. 쓰지 못해도 이번 실행에는 지장이 없다 */
  function remember(check) {
    if (!st.memory) {
      let raw = null;
      try { raw = st.account ? JSON.parse(store?.get?.(LIST_SEEN_KEY + st.account) || 'null') : null; } catch { raw = null; }
      st.memory = keptVerdicts(isObj(raw) && raw.v === 1 ? raw.rows : null);
      st.seen = JSON.stringify(st.memory);
    }
    st.memory = rememberCheck(st.memory, check.checkup, check.office);
    const seen = JSON.stringify(keptVerdicts(st.memory));
    if (seen === st.seen) return;
    st.seen = seen;
    try { store?.set?.(LIST_SEEN_KEY + st.account, JSON.stringify({ v: 1, rows: JSON.parse(seen) })); } catch { /* 저장하지 못하면 다시 켰을 때 다시 점검할 때까지 확인하지 못한 것으로 선다 */ }
  }

  /* ── 장면 ── */
  /* 고른 줄이 앞 장면에는 보였는데 새 장면에서 빠졌는가. to는 앞 장면의 차례에서 바로 뒤에 남은 줄, 없으면 바로 앞이다.
     이번 주 묶음을 접어 가려진 줄은 빠진 것이 아니다 */
  function slipOf(before, scene) {
    const id = before?.sel;
    if (!id || id === 'fine' || st.ui.sel !== id || scene.sel === id) return null;
    const was = idsOf(before), left = new Set(idsOf(scene)), i = was.indexOf(id);
    if (i < 0 || left.has(id) || (before.bands.week.open && !scene.bands.week.open && before.bands.week.rows.some(r => r.id === id))) return null;
    return { to: was.slice(i + 1).find(x => left.has(x)) || was.slice(0, i).reverse().find(x => left.has(x)) || null };
  }
  function formScene() {
    const f = st.form;
    return { typing: f.typing, web: f.web ? f.from || true : false, values: { ...f.values }, other: { ...f.other }, busy: f.busy, msg: f.msg, fail: f.fail };
  }
  function scene({ check = null, queue = null, ops = null, collect = null, setup = null, bots = null, calls = null, std = null, plan = null, reply = null, sched = null, note = '', now: t = now() } = {}) {
    sync();
    if (disposed || !st.account) { st.last = null; return null; }
    if (isObj(check)) remember(check);
    st.canon = isObj(setup?.canon) ? setup.canon : null;
    if (st.fill) fillForm();
    const build = () => buildTodayModel({ check: isObj(check) ? { ...check, memory: st.memory } : null, queue, ops, collect,
      setup: { ...(isObj(setup) ? setup : {}), form: formScene() }, bots: isObj(bots) ? { ...bots, values: { ...st.bot } } : null, calls: isObj(calls) ? calls : null, std: isObj(std) ? std : null, plan: Array.isArray(plan) ? plan : null, reply, ledger: ledger(), sched, ui: st.ui, now: t, note });
    let model = build();
    // 고른 줄이 저절로 빠졌으면(그 자리 단추가 끝났다, 다른 방에서 끝냈다) 맨 위로 뛰지 않고 끝낸 줄처럼 옆 줄을 고른다(3-4)
    // 고른 줄이 묶음에 들었거나 묶음이 풀렸으면 그 일을 따라간다(장면은 이미 그 줄을 고른 채로 왔다)
    if (model.moved) { st.ui.sel = model.moved.sel; st.ui.ask = model.moved.ask; }
    const slip = slipOf(st.last?.scene, model.scene);
    if (slip) { st.ui.sel = slip.to; if (!slip.to) st.ui.open = false; model = build(); }
    st.last = { scene: model.scene, resolve: model.resolve, tally: model.tally, inside: model.inside, rowOf: model.rowOf, fine: model.fine, mail: model.mail };
    // 다 읽은 뒤 처음 고른 줄은 붙잡는다. 보는 동안 더 급한 일이 들어와도 자세히와 노란 단추가 다른 일로 바뀌지 않는다.
    // 괜찮은 것 판은 붙잡지 않는다. 새 일이 생기면 그 일을 고른다(사람이 누른 괜찮은 것은 그대로 있다)
    // 되돌린 공고 줄과 일정 줄은 본체가 판에 다시 넣을 때까지 장면에 없다. 그동안에는 붙잡지 않고, 그 줄이 돌아오거나 사람이 다른 줄을 고르거나 15초가 지나면 기다림을 푼다(1단계 화면 검수 F1)
    const want = st.want && st.want.until > t && st.ui.sel === st.want.id ? st.want.id : null;
    if (!want || idsOf(model.scene).includes(want)) st.want = null;
    if (!st.want && st.ui.sel !== 'fine' && model.scene.sel && model.scene.sel !== 'fine' && ![check, queue, ops, collect, setup, std].some(x => x?.state === 'loading')) st.ui.sel = model.scene.sel;
    return model.scene;
  }

  /* ── 알림과 되돌리기 ── */
  /* undo는 되돌리기의 할 일이다. 원천이 붙잡아 둔 것(hold ms, 곧 나갈 답장)은 뒤의 알림이 덮어도 버리지 않는다. 쌓아 두었다가 뒤의 알림이 끝나거나 되돌려지면 남은 시간만큼 다시 세운다. 덮인 채로 버리면 잘못 보낸 답장을 되돌릴 길이 없다.
     되돌릴 것이 없는 말은 그 뒤에 한다. 방금 누르신 되돌리기의 답(answer)만 바로 말한다 */
  function toast(text, undo = null, hold = 0, answer = false) {
    if (!text) { settle(); return; }
    if (st.up && !undo && !answer) { st.later = text; return; }
    if (st.up) st.held.push(st.up);
    show(text, undo, Math.max(LIST_TOAST_MS, Number(toastMs?.()) || 0, hold), hold > 0);
  }
  function show(text, undo, ms, keep) {
    stopToast();
    st.ui.toast = { text, undo: !!undo }; st.undo = undo || null; st.up = undo && keep ? { text, undo, until: now() + ms } : null;
    st.toastTimer = after(ms, () => settle());
  }
  /* 알림이 끝난 자리: 아직 되돌릴 수 있는 앞의 것이 먼저이고, 그다음이 밀려 있던 말이다 */
  function settle() {
    stopToast();
    st.ui.toast = null; st.undo = st.up = null;
    const left = st.held.filter(x => x.until - now() >= COPY_GUARD_MS), back = left.pop();
    st.held = left;
    if (back) { st.back = now(); show(back.text, back.undo, back.until - now(), true); return; }
    const next = st.later;
    st.later = '';
    if (next) toast(next);
  }
  /* 문의 묶음의 지금 문의 목록(장면의 자세히가 그 묶음일 때) */
  const asksOf = item => { const d = st.last?.scene?.detail; return d && d.id === item && Array.isArray(d.asks) ? d.asks : null; };
  /* 줄 하나가 끝났다(3-4). 문의 묶음에 문의가 남으면 그 줄에 남아 다음 문의를 펼치고, 아니면 보이는 차례에서 바로 뒤(마지막이면 바로 앞)를 고른다 */
  function endRow(rec, say, undoRec = null, pass = rec.act?.kind === 'skip') {
    const ui = st.ui, sc = st.last?.scene;
    const { item, owner } = rec;
    const asks = asksOf(item), cur = ui.sel || sc?.sel;
    const keys = asks ? asks.map(a => a.key) : [];
    if (asks && keys.length > 1 && keys.includes(owner)) {
      const i = keys.indexOf(owner);
      // 답이 오기를 기다리는 사이 다른 문의를 고르셨으면 그 문의에 둔다
      const seen = st.last.scene.detail.cur;
      ui.sel = item; ui.ask = seen !== owner && keys.includes(seen) ? seen : keys[i + 1] || keys[i - 1] || null;
      // 같은 자리에 다음 손님의 「보내기」가 선다. 두 번 누른 손이 보지 않은 답장까지 보내지 않게 한다
      if (item === 'queue:replies') st.turned = { owner: ui.ask, at: now() };
    } else if (!cur || cur === item || cur !== 'fine' && !idsOf(sc).includes(cur)) {
      // 답이 오기를 기다리는 사이 다른 줄을 고르셨거나, 다른 줄을 보면서 메뉴로 넘기셨으면 그 줄에 둔다
      ui.sel = nextAfter(sc, item);
      if (ui.narrow && !ui.sel) ui.open = false;
    }
    ui.menu = null;
    if (pass) h('passed'); else h('finished', { item, owner, how: howOf(rec.act) });
    toast(say, undoRec ? { ask: asks ? owner : null, ...undoRec, item, owner } : null, undoRec?.hold);
    render();
  }
  /* 원천이 준 되돌리기(받았다고 적은 돈, 가른 영수증): 장부 표시가 아니라 원천에 다시 부탁한다. 되돌리지 못하면 까닭을 알림으로 말한다 */
  function undoCall(u) {
    const mine = st, acct = st.account;
    const still = () => !disposed && st === mine && account() === acct;
    toast('');
    void Promise.resolve().then(() => h(u.via || 'ops', u.call, still)).catch(() => null).then(r => {
      if (!still() || r?.stale === true) return;
      if (r?.ok === true) { if (u.mark) unmark(u.mark); st.ui.sel = u.item; st.want = { id: u.item, until: now() + 15e3 }; if (u.ask) st.ui.ask = u.ask; h('undone', { item: u.item, owner: u.owner || u.item }); } else toast(str(r?.note) || LIST_TEXT.cant, null, 0, true);
      render();
    });
    render();
    return true;
  }
  const unmark = ({ owner, prevRow }) => ledgerWrite(prevRow ? ledgerOf({ v: 1, rows: { ...ledger().rows, [owner]: prevRow } }) : ledgerDrop(ledger(), owner));
  function undo() {
    const u = st.undo;
    if (!u || !st.ui.toast?.undo || account() !== st.account) return false;
    // 되돌린 자리에 앞 답장의 되돌리기가 바로 다시 선다. 잇달아 누른 손이 그것까지 되돌리지 않게 한다
    if (now() - st.back >= 0 && now() - st.back < COPY_GUARD_MS) return true;
    if (u.call) return undoCall(u);
    unmark(u);
    if (u.queue) { const r = h('queueDone', u.queue, false); if (r?.saved === false) warnStore(); }
    if (u.bot) botTell({ ...u.bot, type: 'unskip' });
    st.ui.sel = u.item;
    st.want = u.bot ? { id: u.item, until: now() + 15e3 } : null;
    if (u.ask) st.ui.ask = u.ask;
    h('undone', { item: u.item, owner: u.owner || u.item });
    toast('');
    render();
    return true;
  }
  /* 원천이 끝냄을 모르는 줄과 일감의 끝냄: 장부에 지문을 적고 줄을 접는다. 일감이면 일감 기록의 done도 적는다(3-4) */
  function endWith(rec, how, say, queueKey = null) {
    const { owner, fp, act: a } = rec;
    if (account() !== st.account) return false;
    const ui = st.ui;
    // 복사한 지 0.6초 안의 끝냄은 받지 않는다(복사와 보냈어요를 잇달아 누른 것)
    const at = ui.copied[owner];
    if (a.kind === 'mark' && Number.isFinite(at) && now() - at >= 0 && now() - at < COPY_GUARD_MS) return true;
    const prevRow = ledger().rows[owner] || null;
    ledgerWrite(ledgerMark(ledger(), owner, fp, how, now()));
    if (queueKey) { const r = h('queueDone', queueKey, true); if (r?.saved === false) warnStore(); }
    // 본체의 기록에도 넘긴 것을 적는다. 목록 장부는 한 달이 지나면 잊는다
    const bot = how === 'skip' && isObj(a.run?.bot) ? { ...a.run.bot } : null;
    if (bot) botTell(bot);
    delete ui.notes[owner]; delete ui.copied[owner]; delete ui.wrote[owner]; delete ui.next[owner];
    endRow(rec, say, a.undo === true ? { owner, prevRow, queue: queueKey, bot } : null);
    return true;
  }
  /* 답을 기다리지 않고 알린다. 장부에는 이미 적었으므로 본체에 적지 못해도 이번 줄은 빠져 있다 */
  function botTell(p) {
    const mine = st, acct = st.account;
    void Promise.resolve().then(() => h('bot', p, () => !disposed && st === mine && account() === acct)).catch(() => null);
  }
  /* 끝냈을 때의 알림 글: 일감이 아는 말(「한가람님께 견적 답장을 보냈습니다.」)이 있으면 그것, 문의면 그 이름, 아니면 표시의 종류다 */
  function doneSay(rec, how) {
    if (str(rec.act?.said)) return rec.act.said;
    const asks = asksOf(rec.item), who = asks ? cutTitle(asks.find(x => x.key === rec.owner)?.who, WHO_MAX) : '';
    if (who && rec.item === 'queue:replies' && how !== 'seen') return LIST_TEXT.answered.replace('{who}', who);
    return how === 'seen' ? LIST_TEXT.seen : how === 'sent' ? LIST_TEXT.sent : LIST_TEXT.done;
  }

  /* ── 동작 ── */
  /* 비동기 처리기를 부른다. 그 임자의 그 동작만 하는 중이 되고, 답이 오면 결과 한 줄을 그 임자에 남긴다.
     다른 줄을 골라도 하는 중은 답이 오면 풀리고, 돌아오면 결과 한 줄이 그대로 있다(3-5) */
  /* quiet: 잇달아 고르는 단추(모르는 거래 정하기)는 하는 중으로 깜빡이지 않는다 */
  function call(rec, fn, { ends = false, quiet = false, via = 'ops' } = {}) {
    const { owner, act: a } = rec;
    const mine = st, acct = st.account, bk = busyKey(owner, a.id);
    const still = () => !disposed && st === mine && account() === acct;
    // 누를 때의 단추 표. 그때는 이 줄의 자세히가 서 있으니 답이 온 뒤 다음 단추를 여기서 찾는다. ask는 그때 펼쳐 있던 문의이고, 그사이 다른 것을 고르셨어도 되돌리면 이 문의로 돌아온다
    const pressed = mine.last?.resolve || null, ask = asksOf(rec.item)?.some(x => x.key === owner) ? owner : null;
    if (!quiet) mine.ui.busy[bk] = true;
    delete mine.ui.notes[owner];
    if (!quiet) render();
    let p;
    try { p = Promise.resolve(fn(still)); } catch { p = Promise.resolve({ ok: false }); }
    void p.catch(() => ({ ok: false })).then(res => {
      if (!still()) return;
      delete mine.ui.busy[bk];
      const r = isObj(res) ? res : { ok: res === true };
      if (isObj(a.run?.ops?.reply)) mine.turned = { owner, at: now() };
      if (r.stale === true) { render(); return; }
      // 복사한 지 0.6초 동안은 보냈어요가 흐리다. 그 사이가 지나면 저절로 풀린다
      // 복사한 글도 적어 둔다. 뒤에 글이 달라지면(돈을 적어 남은 금액이 바뀌면) 목록이 이 표시를 쓰지 않는다
      if (r.copied === true) { mine.ui.copied[owner] = now(); mine.ui.wrote[owner] = { id: a.id, text: textKey(a) }; after(COPY_GUARD_MS + 30, () => {}); }
      // 다음 단추는 그때의 지문과 그 단추가 하는 일(글 복사의 글)을 함께 적어 둔다. 과세 유형이나 영수증이 바뀌어 글이 달라지면 목록이 이 표시를 쓰지 않는다
      if (r.ok !== false && typeof r.next === 'string' && r.next) {
        const to = pressed?.(`act:${owner}:${r.next}`);
        mine.ui.next[owner] = { id: r.next, fp: JSON.stringify(rec.fp ?? null), run: JSON.stringify(to?.act?.run ?? null) };
      }
      if (r.ok === false) mine.ui.notes[owner] = { text: str(r.note) || LIST_TEXT.cant, fail: true };
      else if (str(r.note)) mine.ui.notes[owner] = { text: r.note, fail: false, copied: r.copied === true };
      const back = r.ok !== false && isObj(r.undo) ? { call: r.undo, via, ask, hold: Number(r.hold) || 0 } : null;
      // 이 줄의 원천이 끝냄을 모르는 일(가게 업무 카드의 받았어요)은 목록 장부에도 적는다. 되돌리면 그 표시도 함께 지운다
      if (r.ok !== false && ends && str(a.run?.done)) {
        const prevRow = ledger().rows[owner] || null;
        if (back) back.mark = { owner, prevRow };
        ledgerWrite(ledgerMark(ledger(), owner, a.run.done, 'done', now()));
      }
      // 이어서 할 줄을 알려 주면(파일을 읽은 뒤의 모르는 거래) 옆 줄이 아니라 그 줄을 펼친다
      // 그 줄을 나중으로 넘겨 두셨어도 지금 찾으시는 것이니 넘김을 지우고 세운다
      if (r.ok !== false && str(r.row)) { if (ledger().rows[r.row]) { ledgerWrite(ledgerDrop(ledger(), r.row)); toast(''); } mine.ui.sel = r.row; mine.ui.menu = null; if (mine.ui.narrow) mine.ui.open = true; if (str(r.say)) toast(r.say, back ? { ...back, item: rec.item } : null); h('shown', r.row); render(); return; }
      if (r.ok !== false && (ends || r.gone === true)) { endRow(rec, str(r.say), back, r.pass === true); return; }
      // 줄은 남고 다음 것이 나오는 일(영수증 가르기)도 방금 한 것을 되돌릴 수 있다
      // 같은 자리의 단추가 다음 것의 단추로 바뀌므로, 잇달아 누른 것이 아직 보지 못한 것을 가르지 않게 0.6초 동안 받지 않는다
      if (back && str(r.say)) { toast(r.say, { ...back, item: rec.item }); if (!quiet) mine.turned = { owner, at: now() }; }
      else if ((via === 'tax' || via === 'std') && r.ok !== false && str(r.say)) toast(r.say);
      render();
    });
    return true;
  }
  /* 그 자리 단추가 잘 끝난 뒤(3-4). 그 일로 줄이 목록에서 빠졌으면 결과 한 줄을 알림으로 말하고 참을 준다. 줄이 남았으면 그 글은 자세히에 서 있다 */
  function fixEnd(rec) {
    const mine = st, acct = st.account;
    return note => {
      if (disposed || st !== mine || account() !== acct || !str(note) || !st.last?.scene || idsOf(st.last.scene).includes(rec.item)) return false;
      h('finished', { item: rec.item, owner: rec.owner });
      toast(note);
      render();
      return true;
    };
  }
  function act(rec) {
    const { owner, act: a } = rec;
    const step = rec.step || 'press';
    if (!isObj(a) || !owner) return false;
    const ui = st.ui;
    if (ui.busy[busyKey(owner, a.id)] === true) return true;
    // 답장을 보내거나 견적을 새로 쓰는 동안에는 같은 문의의 다른 일(넘기기, 끝내기)도 받지 않는다
    if ((isObj(a.run?.ops?.reply) || st.last?.scene?.detail?.write?.key === owner) && Object.keys(ui.busy).some(k => ui.busy[k] === true && k.startsWith(busyKey(owner, '')))) return true;
    const passed = st.turned?.owner === owner && a.kind === 'do' ? now() - st.turned.at : -1;
    if (passed >= 0 && passed < COPY_GUARD_MS) return true;
    const r = isObj(a.run) ? a.run : {};
    // 장부에 적는 일이 도는 동안에는 같은 줄의 다른 적는 단추도 받지 않는다
    if ((isObj(r.std) || (isObj(r.ops?.money) || isObj(r.ops?.work) || isObj(r.tax) && a.quiet !== true) && a.kind === 'do') && Object.keys(ui.busy).some(k => ui.busy[k] === true && k.startsWith(busyKey(owner, '')))) return true;
    ui.menu = null;
    // 그 자리 단추(점검 줄, 자료 모으기 켜기)는 본체의 todayFixAct가 상태(하는 중, 동의 글, 결과 한 줄)를 쥔다
    if (isObj(r.fix)) return h('fix', { key: r.fix.key, id: r.fix.id, step: step === 'press' ? '' : step }, fixEnd(rec)) === true;
    // 솔리오 표준의 기능. 그 자리에서 여쭙는 것(새로 시작)의 대답도 step으로 함께 간다
    if (isObj(r.std)) return call(rec, still => h('std', { ...r.std, step: step === 'press' ? '' : step }, still), { ends: a.ends === true, via: 'std' });
    if (['skip', 'today', 'known'].includes(r.ledger)) return endWith(rec, r.ledger, str(a.said) || LIST_TEXT.skipped);
    if (isObj(r.open)) { delete ui.notes[owner]; const ok = h('open', r.open) === true; render(); return ok; }
    if (r.firstrun === true) return h('firstrun') === true;
    if (isObj(r.bot)) {
      const mine = st;
      return call(rec, async still => {
        const res = await h('bot', { ...r.bot }, still);
        // 켰으면 고른 값은 본체가 쥔다. 다시 여쭐 때 옛 값이 앞서지 않게 비운다
        if (res?.ok === true && r.bot.type === 'on' && st === mine) mine.bot = {};
        return res;
      }, { ends: a.ends === true });
    }
    // 문의 카드 안에서 끝나는 일과 첫 발송 확인의 닫기. 같은 자리의 단추가 곧바로 다른 일로 바뀌므로 잇달아 누른 것은 잠깐 받지 않는다
    if (isObj(r.reply) || (isObj(r.ops?.reply) && step === 'cancel')) {
      delete ui.notes[owner];
      st.turned = { owner, at: now() };
      return h('reply', { ...(step === 'cancel' ? { do: 'close' } : r.reply), key: owner }) === true;
    }
    if (r.canon === true) return canonSave(rec);
    if (isObj(r.queue)) {
      if (r.queue.kind === 'mark') return endWith(rec, 'done', doneSay(rec, 'done'), r.queue.key);
      return call(rec, still => h('queue', r.queue.key, r.queue.act, still));
    }
    if (isObj(r.ops)) {
      if (r.ops.mark === 'sent' || r.ops.mark === 'seen') return endWith(rec, r.ops.mark, doneSay(rec, r.ops.mark));
      return call(rec, still => h('ops', { ...r.ops }, still), { ends: a.ends === true });
    }
    // 가게 장부의 줄(solio-tax-ctl.mjs). 파일 고르기, 모르는 거래 정하기, 보냈어요가 모두 이 길이다
    if (isObj(r.tax)) return call(rec, still => h('tax', { ...r.tax }, still), { ends: a.ends === true, quiet: a.quiet === true, via: 'tax' });
    // 일정에 바로 적는 답(챙겼어요, 잘 마쳤어요, 보냈어요). 되돌리기도 일정에 다시 적는다
    if (isObj(r.agenda)) return call(rec, still => h('agenda', { ...r.agenda }, still), { ends: a.ends === true, via: 'agenda' });
    // 모은 공고의 원문: 줄은 남고 결과 한 줄(열었음, 열지 않은 까닭)이 그 줄에 선다
    if (isObj(r.collect)) return call(rec, still => h('collect', { ...r.collect }, still));
    return false;
  }

  /* ── 내 가게 정보 폼(3-3 ⑤) ──
     적기 시작한 때 읽은 정본의 판을 기대 판으로 삼고, 고친 칸만 세션 도장과 함께 보낸다.
     판이 어긋나면 고친 칸의 글은 지키고 다른 곳에서 바뀐 값을 칸 아래에 보이며 기대 판을 새 판으로 올린다. 보지 못한 변경을 덮지 않는다 */
  const fieldOf = k => CANON_FIELDS.find(x => x.key === k) || null;
  const valueNow = (c, f) => (f.key in st.form.values ? st.form.values[f.key] : str(canonValueAt(c?.canon, f.path)));
  /* 적기 시작한 때의 판과 세션 도장을 쥔다 */
  function openForm(c) {
    const form = st.form;
    if (form.typing) return;
    form.typing = true;
    form.base = Number.isSafeInteger(c.expectedVersion) ? c.expectedVersion : Number.isSafeInteger(c.canon?.version) ? c.canon.version : null;
    form.stamp = str(c.sessionStamp);
  }
  /* 웹에서 넣은 값(prefill)을 정본을 읽은 뒤 빈 칸에만 한 번 적는다. 적혀 있던 칸과 사람이 적던 칸은 그대로 둔다. 저장은 사람이 누른다.
     웹에서 다시 넘겨 오면 앞에 웹에서 와서 손대지 않은 칸은 새 값으로 바뀐다 */
  function fillForm() {
    const c = st.canon;
    if (!isObj(c) || c.ok !== true || st.form.busy) return;
    const fill = st.fill, quote = st.fillFrom === 'quote', free = f => { const v = valueNow(c, f); return !v.trim() || st.form.web?.[f.key] === v; };
    const open = CANON_FIELDS.filter(f => str(fill[f.key]).trim() && free(f));
    st.fill = null; st.fillFrom = '';
    // 방금 만든 견적에서 온 값은 네 칸이 모두 비어 있을 때만 적는다. 적어 둔 가게 정보가 있으면 아무 말 없이 그대로 둔다
    if (quote && (st.form.typing || CANON_FIELDS.some(f => valueNow(c, f).trim()))) return;
    if (!open.length) { if (!quote) toast(LIST_TEXT.webKept); return; }
    openForm(c);
    const form = st.form;
    form.web = { ...form.web }; form.from = quote ? 'quote' : '';
    for (const f of open) { form.orig[f.key] = str(canonValueAt(c.canon, f.path)); form.web[f.key] = form.values[f.key] = str(fill[f.key]).trim().slice(0, f.max); }
    form.msg = ''; form.fail = false;
    if (quote) return;
    // 전에 나중으로 넘긴 줄이어도 웹에서 일부러 넘겨 온 것이라 다시 세우고 고른다
    if (ledger().rows['setup:canon']) ledgerWrite(ledgerDrop(ledger(), 'setup:canon'));
    Object.assign(st.ui, { sel: 'setup:canon', menu: null }, st.ui.narrow ? { open: true } : {});
    // 한 장씩 보기도 첫인사나 보던 카드 대신 값이 적힌 이 카드를 바로 내민다. 웹의 단추를 누른 사람은 넣은 값부터 찾는다
    h('shown', 'setup:canon');
  }
  function field(k, value) {
    if (Object.hasOwn(BOT_FIELD_MAX, k)) {
      if (typeof value !== 'string') return false;
      st.bot[k] = value.slice(0, BOT_FIELD_MAX[k]);
      render();
      return true;
    }
    // 고쳐 적는 답장. 적는 동안 더 급한 문의가 들어와도 보던 문의가 바뀌지 않게 붙잡고, 앞에 누른 결과 한 줄은 거둔다
    if (k.startsWith('reply:')) {
      const key = k.split(':').slice(2).join(':'), d = st.last?.scene?.detail;
      if (d?.cur === key && !k.startsWith('reply:rest:')) { st.ui.sel = d.id; st.ui.ask = key; delete st.ui.notes[key]; }
      return h('replyField', k, value) === true;
    }
    if (k.startsWith('tax:')) return typeof value === 'string' && h('field', k, value) === true;
    const f = fieldOf(k), c = st.canon;
    if (!f || typeof value !== 'string' || !isObj(c) || c.ok !== true) return false;
    const form = st.form;
    if (form.busy) return true;
    openForm(c);
    if (!(k in form.orig)) form.orig[k] = str(canonValueAt(c.canon, f.path));
    form.values[k] = value.slice(0, f.max);
    form.msg = ''; form.fail = false;
    // 모든 칸을 비우면 적기를 마친 것이다. 서는 조건이 풀렸으면 줄도 빠진다.
    // 정본에 적혀 있던 칸을 비운 것은 고친 것이라 적던 상태를 지킨다. 다른 칸으로 옮겨도 지운 글이 되살아나지 않는다(카본 화면 검수 D3)
    if (CANON_FIELDS.every(x => !valueNow(c, x).trim() && !str(canonValueAt(c.canon, x.path)).trim())) st.form = freshForm();
    render();
    return true;
  }
  function canonSave(rec) {
    const form = st.form, c = st.canon;
    if (form.busy) return true;
    if (!isObj(c) || c.ok !== true) return false;
    // 빈 칸만 있으면 저장하지 않는다(단추도 흐리다). 고친 칸이 없으면 보낼 것이 없다
    const edited = Object.keys(form.values).filter(k => fieldOf(k));
    if (!CANON_FIELDS.some(f => valueNow(c, f).trim()) || !edited.length) return false;
    const patch = {};
    for (const k of edited) { const [sec, name] = fieldOf(k).path; patch[sec] = { ...(patch[sec] || {}), [name]: form.values[k] }; }
    const expectedVersion = form.typing && Number.isSafeInteger(form.base) ? form.base : c.expectedVersion;
    const sessionStamp = form.stamp || str(c.sessionStamp);
    const mine = st, acct = st.account;
    const still = () => !disposed && st === mine && account() === acct;
    form.busy = true; form.msg = ''; form.fail = false;
    render();
    void Promise.resolve().then(() => h('canonSave', { canon: patch, expectedVersion, sessionStamp }, still)).catch(() => null).then(res => {
      if (!still()) return;
      form.busy = false;
      if (res?.ok === true) { mine.form = freshForm(); endRow(rec, LIST_TEXT.saved); return; }
      if (res?.code === 'VERSION_CONFLICT' && isObj(res.canon)) {
        if (Number.isSafeInteger(res.canon.version)) form.base = res.canon.version;
        for (const k of Object.keys(form.values)) {
          const f = fieldOf(k), v = f ? str(canonValueAt(res.canon, f.path)) : '';
          if (!f || v === form.orig[k]) continue;
          form.orig[k] = v;
          // 웹에서 와서 손대지 않은 값은 빈 칸에만 적기로 한 것이다. 그 사이 다른 곳에서 적은 글이 있으면 그 글을 살린다
          if (v.trim() && form.web?.[k] === form.values[k]) { form.values[k] = v; delete form.web[k]; } else form.other[k] = v;
        }
        form.msg = LIST_TEXT.conflict; form.fail = true;
        render();
        return;
      }
      form.msg = res?.code === 'AUTH_CHANGED' ? LIST_TEXT.authChanged : LIST_TEXT.saveFail;
      form.fail = true;
      render();
    });
    return true;
  }

  /* ── 고르기와 키(3-6) ── */
  function order(withFine) {
    const sc = st.last?.scene, ids = idsOf(sc);
    if (withFine && sc?.fine?.on) ids.push('fine');
    return ids;
  }
  function step(d, withFine = false) {
    const ids = order(withFine), cur = st.last?.scene?.sel;
    if (!ids.length) return false;
    const i = ids.indexOf(cur);
    const j = i < 0 ? (d > 0 ? 0 : ids.length - 1) : Math.max(0, Math.min(ids.length - 1, i + d));
    st.ui.menu = null;
    if (ids[j] !== cur) { st.ui.sel = ids[j]; render(); }
    return true;
  }
  function fixed(id) {
    const ui = st.ui;
    ui.menu = null;
    switch (id) {
      case 'week': ui.week = !ui.week; render(); return true;
      case 'fine': ui.sel = 'fine'; if (ui.narrow) ui.open = true; render(); return true;
      case 'reread': return h('reread') !== false;
      case 'time': return h('time') === true;
      case 'ask-move': case 'ask-keep': {
        const r = h('ask', id === 'ask-move' ? 'move' : 'keep');
        if (r?.ok === true) toast(id === 'ask-move' ? LIST_TEXT.moved : LIST_TEXT.kept);
        render();
        return r?.ok === true;
      }
      case 'sweep': return h('sweep') === true;
      case 'undo': return undo();
      case 'back': ui.open = false; render(); return true;
      case 'prev': return step(-1);
      case 'next': return step(1);
      default: return false;
    }
  }
  function menu(rec) {
    const ui = st.ui;
    ui.menu = null;
    if (rec.menu === 'menu-open') { ui.sel = rec.item; if (ui.narrow) ui.open = true; render(); return true; }
    if (!isObj(rec.act)) { render(); return false; }
    // 메뉴의 원래 화면, 초안 복사는 그 줄의 같은 동작이다. 결과 한 줄이 보이게 그 줄을 고른다. 넘기면 줄이 빠지므로 보던 줄에 그대로 있는다
    if (rec.act.kind !== 'skip') ui.sel = rec.item;
    return act({ item: rec.item, owner: rec.owner, fp: rec.fp, act: rec.act, step: 'press' });
  }
  function press(id) {
    const rec = st.last?.resolve?.(id);
    // 흐린 단추(하는 중, 복사 직후, 빈 폼의 저장, 셀 것이 없는 점검)는 어느 길로 눌러도 받지 않는다
    if (!rec || (st.last.scene?.controls || []).some(x => x.id === id && x.off === true)) return false;
    const ui = st.ui;
    switch (rec.slot) {
      case 'row': ui.menu = null; ui.sel = rec.item; if (ui.narrow) ui.open = true; render(); return true;
      case 'open': ui.menu = null; return h('open', rec.open) === true;
      case 'fixed': return fixed(rec.fixed);
      case 'menu': return menu(rec);
      case 'act':
        if (rec.pick) { ui.ask = rec.pick; ui.menu = null; render(); return true; }
        return act(rec);
      default: return false;
    }
  }
  function key(k, id) {
    const ui = st.ui;
    if (k === 'down' || k === 'up') return ui.narrow ? false : step(k === 'down' ? 1 : -1, true);
    if (k === 'go') {
      const c = (st.last?.scene?.controls || []).find(x => x.slot === 'act' && x.go === true && x.off !== true);
      return c ? press(c.id) : false;
    }
    if (k === 'esc') {
      if (ui.menu) { ui.menu = null; render(); return true; }
      if (ui.open) { ui.open = false; render(); return true; }
      return false;
    }
    if (k === 'undo') return undo();
    if (k === 'menu') {
      const item = typeof id === 'string' && id.startsWith('row:') ? id.slice(4) : '';
      if (!item || !st.last?.resolve?.('row:' + item)) return false;
      ui.menu = item;
      render();
      return true;
    }
    return false;
  }

  return {
    scene,
    /* 뷰의 메시지 하나: { act: 'c', id } · { act: 'field', key, value } · { act: 'key', key, id } · { act: 'drop', files } · { act: 'size', narrow } */
    handle(msg) {
      sync();
      if (disposed || !isObj(msg)) return false;
      // 창 폭은 로그인하지 않은 동안에도 받는다. 보기는 같은 폭을 다시 보내지 않으므로, 여기서 놓치면 로그인 뒤 좁은 판이 어긋난다(카본 화면 검수 D4)
      if (msg.act === 'size') {
        const n = msg.narrow === true;
        if (st.ui.narrow === n) return true;
        st.ui.narrow = n;
        if (!n) st.ui.open = false;
        if (st.account) render();
        return true;
      }
      if (!st.account) return false;
      switch (msg.act) {
        case 'c': return typeof msg.id === 'string' ? press(msg.id) : false;
        case 'field': return typeof msg.key === 'string' ? field(msg.key, msg.value) : false;
        case 'key': return typeof msg.key === 'string' ? key(msg.key, msg.id) : false;
        case 'drop': {
          const row = Array.isArray(msg.files) && msg.files.length ? h('drop', msg.files) : null;
          if (str(row?.say)) { toast(row.say); render(); return true; }
          if (!str(row)) return false;
          // 나중으로 넘겨 두신 줄이라도 파일을 놓으셨으면 지금 보실 것이라 넘김을 지운다
          if (ledger().rows[row]) ledgerWrite(ledgerDrop(ledger(), row));
          st.ui.sel = row; st.ui.menu = null; if (st.ui.narrow) st.ui.open = true;
          h('shown', row);
          render();
          return true;
        }
        default: return false;
      }
    },
    /* 대기열을 세울 때 쓸 이 계정의 장부(doneForQueue). 다른 계정이면 null */
    ledgerFor(acct) { sync(); return acct && acct === st.account ? ledger() : null; },
    /* 다른 길(알림함, 찾기)에서 온 줄 고르기(3-7). 문의 묶음이면 ask로 펼칠 문의까지 고른다.
       접어 둔 이번 주의 줄이면 펼쳐 둔다. 그래도 보이는 줄이 아니면 다음 장면이 보이는 첫 줄을 고른다. 그리는 일은 부르는 쪽이 한다 */
    select(item, ask = null) {
      sync();
      if (!st.account || typeof item !== 'string' || !item) return false;
      st.ui.sel = item; st.ui.menu = null;
      if (typeof ask === 'string' && ask) st.ui.ask = ask;
      if (st.last?.scene?.bands.week.ids.includes(item)) st.ui.week = true;
      if (st.ui.narrow) st.ui.open = true;
      return true;
    },
    /* 웹에서 넣은 값(canonFillOf)을 첫 할 일에 미리 적을 채비를 한다. 정본을 읽은 다음 장면이 빈 칸에 적는다. 그리는 일은 부르는 쪽이 한다 */
    prefill(values, from = '') {
      sync();
      if (disposed || !st.account || !isObj(values)) return false;
      st.fill = values; st.fillFrom = from;
      return true;
    },
    /* 목록의 단추를 거치지 않고 끝낸 가게 일(첫 문의 카드의 「보냈어요」): 같은 알림과 되돌리기를 세운다. call은 원천에 다시 부탁할 되돌리기이고, ask는 되돌렸을 때 묶음에서 다시 펼칠 것이다. 그리는 일은 부르는 쪽이 한다 */
    did({ item = '', owner = '', ask = '', say = '', call = null } = {}) {
      sync();
      if (disposed || !st.account || !item) return;
      toast(str(say), call ? { call, item, owner, ask: ask || null } : null);
    },
    /* 누르지 않은 일의 알림 한 줄(보내기로 한 답장이 나가지 않았다). 되돌리기가 서 있으면 그 틈을 빼앗지 않고 뒤에 말한다. 그리는 일은 부르는 쪽이 한다 */
    say(text) { sync(); if (disposed || !st.account || !str(text)) return; if (st.ui.toast?.undo) st.later = text; else toast(text); },
    /* 첫인사가 읽는 문의의 셈(replyTally). 다른 계정이거나 아직 짓지 않았으면 null */
    mail(acct) { sync(); return acct && acct === st.account ? st.last?.mail || null : null; },
    /* 처음 안내를 마치고 돌아온다(3-7). 안내 줄이 빠진 옆자리가 아니라 새로 선 목록의 맨 위 일부터 본다. 그리는 일은 부르는 쪽이 한다 */
    first() {
      sync();
      Object.assign(st.ui, { sel: null, ask: null, menu: null, open: false });
    },
    /* 원천이 끝냄을 안 일감(본체에 부탁한 일, 다른 방에서 끝낸 일)이 목록에서 빠진다(3-4). 앞 장면에 서 있던 줄이면 알림 한 줄로 말한다. 그리기 바로 앞에 부르므로 여기서 다시 그리지 않는다 */
    ended(id, say) {
      sync();
      const was = idsOf(st.last?.scene);
      if (!st.account || !str(say) || !(was.includes(id) || was.includes(st.last?.inside?.get(id)) || (String(id).startsWith('queue:quote:') && was.includes('queue:replies')))) return false;
      toast(say);
      return true;
    },
    /* 사무실이 읽는 봇마다의 수(사무실 4-2). 마지막으로 지은 오늘 장면의 것이고, 다른 계정이거나 아직 짓지 않았으면 null */
    tally(acct) { sync(); return acct && acct === st.account && st.last?.tally ? st.last.tally : null; },
    /* 오늘을 떠날 때 메뉴와 좁은 판의 덮개를 내린다 */
    leave() { st.ui.menu = null; st.ui.open = false; },
    /* 시험과 본체가 읽는 지금 상태(고치지 않는다) */
    peek() { return { account: st.account, ui: st.ui, form: st.form, undo: st.undo, ledger: st.ledger, last: st.last }; },
    dispose() { disposed = true; stopAll(); },
  };
}
