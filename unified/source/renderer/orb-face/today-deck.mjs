// 오늘의 한 장씩 보기(solio-today-deck.mjs), 첫 문의 카드(solio-today-ask.mjs), 카드에서 바로 끝내는 가게 일(solio-today-work.mjs)을 잇는 조각(2026-12-23).
// 조립: ../orb-face.mjs
import { CANON_FIELDS, canonValueAt, quoteFillOf, safeKey } from '../solio-today-list.mjs';
import { createTodayAskCtl } from '../solio-today-ask.mjs';
import { createTodayDeckCtl } from '../solio-today-deck.mjs';
import { shopJobs } from '../solio-today-done.mjs';
import { runWork } from '../solio-today-work.mjs';
import { readStorage, writeStorage } from './constants.mjs';

export function installTodayDeck(core) {
  const { view, now, setTimer, clearTimer, storage } = core;
  const store = { get: key => readStorage(storage, key), set: (key, value) => writeStorage(storage, key, value) };
  const copy = t => Promise.resolve(view.copyText?.(t)).catch(() => false);
  const ASK_SENT = '보냈다고 적었습니다. 이틀 동안 답이 없으면 알려 드립니다.';
  /* 본체의 답에는 새로 읽은 가게 자료가 들어 있다. 먼저 시작한 읽기가 늦게 와도 이 답을 덮지 못하게 세대를 올린다 */
  const take = data => { core.opsGen += 1; core.opsData = data; core.opsStatus = 'ready'; };
  /* 누른 사람이 보던 가게의 표시(shop)를 함께 보낸다. 그사이 업무 폴더가 바뀌었으면 본체가 다른 가게에 적지 않는다 */
  const bodyOf = (cmd, value, shop) => JSON.stringify({ cmd, value, ...(shop ? { shop } : {}) });

  /* 오늘 카드에서 바로 끝내는 가게 일. 가게 업무 방과 같은 부탁 하나를 본체에 보내고, 본체가 지금 장부와 주문의 판 번호를 다시 본 뒤에 적는다.
     되돌리기는 본체가 준 표를 그대로 다시 보낸다 */
  function workListAct(o, still) {
    const api = core.getOpsApi(), { revision, shop } = core.opsData || {}, note = core.OPS_NOTE;
    if (!api || typeof api.run !== 'function' || !core.opsAllowed() || typeof revision !== 'string') return { ok: false, note: note.fail };
    const send = (cmd, value) => Promise.resolve().then(() => api.run({ action: 'studio', revision, payload: bodyOf(cmd, value, shop) })).catch(() => null);
    return runWork(o.work, { send, copy, text: note }).then(r => {
      if (!still()) return { stale: true };
      if (r.note) return { ok: r.ok, copied: r.copied === true, note: r.note };
      if (r.ok) {
        take(r.data);
        return { ok: true, say: [o.say, r.more].filter(Boolean).join(' '), undo: r.undo ? { id: o.id, work: r.undo } : null };
      }
      const code = r.res?.code, say = r.res?.message;
      if (code === 'STALE') { core.requestOpsSnapshot(true); return { ok: false, note: note.stale }; }
      return { ok: false, note: code === 'VALUE' && typeof say === 'string' && say ? say : note.fail };
    });
  }
  /* 첫 문의 카드의 부탁을 본체에 보낸다. 그 사이 다른 곳에서 가게 자료가 바뀌었으면 새로 읽고 한 번만 다시 보낸다 */
  async function askSend(cmd, value) {
    const api = core.getOpsApi(), acct = core.extraAccount(), shop = core.opsData?.shop, payload = bodyOf(cmd, value, shop);
    const mine = () => !core.disposed && core.opsAllowed() && core.extraAccount() === acct;
    for (let again = false; ; again = true) {
      const revision = core.opsData?.revision;
      if (!api || typeof api.run !== 'function' || !mine() || typeof revision !== 'string') return { ok: false };
      const r = await Promise.resolve().then(() => api.run({ action: 'studio', revision, payload })).catch(() => null);
      if (!mine()) return { ok: false };
      if (r?.ok === true) { if (r.data && typeof r.data === 'object') take(r.data); return r; }
      if (r?.code !== 'STALE' || again) return r || { ok: false };
      const fresh = await Promise.resolve().then(() => api.snapshot()).catch(() => null);
      if (!mine() || fresh?.ok !== true || !fresh.data || typeof fresh.data !== 'object') return r;
      take(fresh.data);
      if (fresh.data.shop !== shop) return r;
    }
  }
  /* 첫 문의의 답장을 보냈다: 오늘 끝낸 일로 적고, 목록의 「보냈어요」와 같은 알림과 되돌리기를 세운다 */
  function askSent({ id, title, token }) {
    const item = `ops:day-send-${String(core.opsData?.asOf || '').replaceAll('-', '')}`, owner = `${item}:${safeKey(id)}`;
    core.deckCtl.asked({ item, owner, title });
    core.listCtl.did({ item, owner, ask: owner, say: ASK_SENT, call: token ? { id: item.slice(4), work: { section: 'ledger', input: { op: 'undo', token }, back: true } } : null });
  }
  /* 가게 본체가 제 기록에서 센 날들: 이번 달 받은 돈과 처음 해낸 일(solio-daily-marks.cjs) */
  const shopMarks = () => (core.opsUsable() && core.opsData?.marks && typeof core.opsData.marks === 'object' ? core.opsData.marks : null);
  /* 지금 카드에 선 가게 일과 장부의 셈(solio-today-done.mjs의 판). 같은 자료면 같은 판을 준다: 앞 판과 견줄 것이 없다는 뜻이다 */
  let pageOf = null, page = null;
  function shopNow() {
    const data = core.opsData, marks = shopMarks();
    if (!marks) return null;
    if (pageOf !== data) { pageOf = data; page = { id: String(data.shop || data.source || ''), day: String(data.asOf || ''), jobs: shopJobs(data), did: marks.did && typeof marks.did === 'object' ? marks.did : {} }; }
    return page;
  }
  /* 가게 일이 아닌 줄이 할 일을 마쳐서 없어졌는지. 처음 할 일은 그것을 정말 마쳤을 때, 나머지는 그 줄을 세운 점검이 이제 괜찮다고 할 때다.
     써 둔 답장 초안(todo)은 지워도 괜찮다고 하므로 세지 않는다 */
  function cleared(src, id, row) {
    const { firstrunDue, opsNoFolder, canon } = src.setup || {};
    if (id === 'setup:firstrun') return firstrunDue !== true;
    if (id === 'setup:ops-folder') return !!core.opsData && opsNoFolder !== true;
    if (id === 'setup:canon') return canon?.ok === true && CANON_FIELDS.some(f => String(canonValueAt(canon.canon, f.path) || '').trim());
    return !!row && row !== 'todo' && core.listCtl.peek().last?.fine?.has(row) === true;
  }
  /* 오늘의 두 장면: 목록과, 그 줄을 한 장씩 내미는 카드. 고른 카드가 바뀌면 목록 조정기가 그 줄을 고른 장면을 다시 짓는다 */
  function todayDeckOf(state, src, today) {
    const { deckCtl, listCtl } = core, s = core.schedOf(state.accountKey), marks = shopMarks(), tally = listCtl.tally(state.accountKey);
    return deckCtl.scene(today, {
      office: deckCtl.look === 'deck' ? core.officeRowsOf(state, null) : null, put: tally?.bots || null, off: tally?.off || 0, got: marks?.got ?? null, firsts: marks?.firsts || null, checked: s.last ? s.last.doneAt : null,
      loading: [src.check, src.queue, src.ops, src.collect, src.setup, src.std].some(x => x?.state === 'loading'), halted: src.check?.run?.stage === 'aborted',
      askable: core.opsUsable() && typeof core.opsData?.revision === 'string', web: !!(listCtl.peek().fill || listCtl.peek().form.web),
      starting: new Set((src.plan || []).filter(r => r?.starting === true).map(r => r.id)),
      ranOnce: src.sched.ranOnce, next: src.sched.next, inside: id => listCtl.peek().last?.inside?.get(id) || null,
      shop: shopNow(), row: id => listCtl.peek().last?.rowOf?.get(id) || '', cleared: (id, row) => cleared(src, id, row),
    }, id => { listCtl.select(id); return listCtl.scene(src); });
  }
  /* 오늘 화면(solio-today-list-view.mjs, solio-today-deck-view.mjs, solio-today-ask-view.mjs)이 보내는 누름을 맡은 조정기로 나눈다 */
  function todayHandle(p) {
    if (p?.act === 'deck') return core.deckCtl.handle(p);
    if (p?.act === 'ask') return core.askCtl.handle(String(p.do || ''), p.value);
    // 카드의 단추를 눌렀다. 그 일을 하러 다른 방에 다녀와 그 카드가 없으면, 정말 끝낸 것인지 가게 장부와 점검으로 본다
    if ((p?.act === 'c' && /^(?:act|ok):/.test(p.id)) || (p?.act === 'key' && p.key === 'go')) core.deckCtl.pressed();
    return core.listCtl.handle(p);
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, { workListAct, shopMarks, todayDeckOf, todayHandle });

  // 조종기를 세우는 문장. 목록 조정기(state.mjs)가 선 다음에 돈다
  return function init() {
    /* 받은 문의 하나로 답장과 견적. 읽기, 견적, 손님이 답할 주소, 보냈다는 기록은 모두 가게 업무의 본체가 하고, 이 조정기는 그 차례만 쥔다 */
    core.askCtl = createTodayAskCtl({
      now, render: () => core.render(), account: () => core.extraAccount(), shop: () => core.opsData?.shop, send: (cmd, value) => askSend(cmd, value), copy, store,
      run: { made: o => { const fill = quoteFillOf(o); if (fill) core.listCtl.prefill(fill, 'quote'); }, sent: r => askSent(r), later: () => core.deckCtl.askLater() },
    });
    /* 목록과 같은 줄을 친구들이 카드로 한 장씩 내민다. 줄과 단추의 일은 모두 목록 조정기가 하고,
       이 조정기는 어느 카드를 지금 내밀지, 끝낸 순간, 오늘 끝낸 일과 선반의 물건만 쥔다 */
    core.deckCtl = createTodayDeckCtl({
      ask: core.askCtl,
      now, setTimer, clearTimer, render: () => core.render(), account: () => core.extraAccount(), reduced: () => core.prefersReducedMotion(), store,
      run: { list: () => core.listCtl.leave(), week: () => { if (!core.listCtl.peek().ui.week) core.listCtl.handle({ act: 'c', id: 'week' }); } },
    });
  };
}
