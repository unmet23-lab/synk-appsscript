// 사무실 봇 여섯의 화면 상태, 기록과 동작.
// 조립: ../orb-face.mjs
import { TODAY_ROW_NAME } from '../solio-today-oneclick.mjs';
import { scheduleLevel, saveLevel, guardNextAt, guardSlotNextAt } from '../solio-today-schedule.mjs';
import {
  officeScene, officeLedgerRead, officeLedgerAdd, OFFICE_KEY, OFFICE_KEEP_MS, VIEW_KEY, viewOf, SAY_MS, BOT_ORDER, isBot, checkBot,
  collectBot, inboxBot, fullName, lvChangeText, levelOf,
} from '../solio-office-model.mjs';
import { stdSources } from '../solio-std-view.mjs';
import { readStorage, writeStorage } from './constants.mjs';

export function installOfficeBots(core) {
  const { setTimer, clearTimer, now, storage } = core;

  /* ── 사무실(봇 여섯, 2026-12-17 사무실 설계 4절, 6절) ──
     officeUi: 고른 봇, 좁은 판인가와 덮개, 막 바꾼 강도의 한마디(say), 되돌리기 알림(toast, undo), 오른쪽 클릭 메뉴, 출시판으로 보기, 막힌 칸(bump), 저장 중(busy),
     다른 자리에서 봇을 지정해 열었는가(pick: 사무실이 서며 오는 폭 알림이 좁은 판이면 그때 덮개를 연다).
     메모리에만 두고 계정이 바뀌면 버린다(좁은 판인가는 자리 폭이라 남긴다). officeShown은 마지막으로 지은 장면이다(고른 봇과 알림 읽음에 쓴다) */
  const freshOfficeUi = (account = null, narrow = false) => ({ account, sel: null, narrow, open: false, say: null, toast: null, menu: null, release: false, bump: null, undo: null, busy: false, pick: false,
    // 고른 보기(3D 사무실, 간략히)는 이 PC에 계정마다 남긴다
    view: viewOf(account ? readStorage(storage, VIEW_KEY + account) : null) });
  const officeDev = { asked: false, data: null };
  function officeUiFor(account) {
    if (core.officeUi.account !== account) { core.officeUi = freshOfficeUi(account, core.officeUi.narrow); core.officeShown = null; }
    return core.officeUi;
  }
  /* 사무실을 떠나면(다른 자리, 겹창, 다른 공간) 메뉴와 좁은 판 덮개를 내린다. 돌아오면 목록부터 선다(오늘 목록의 leave와 같다. Fable 검수 F4) */
  function officeLeave() { core.officeUi.menu = null; core.officeUi.open = false; core.officeUi.pick = false; }
  /* 사무실 일지 장부(4-4). 계정마다 이 PC에 7일, 120줄까지 둔다 */
  function officeLedgerOf(account) { return officeLedgerRead(readStorage(storage, OFFICE_KEY + account), now()); }
  function officeNote(account, rows) {
    if (!account) return;
    const cur = officeLedgerOf(account), before = JSON.stringify(cur);
    let led = cur;
    for (const row of Array.isArray(rows) ? rows : [rows]) led = officeLedgerAdd(led, row, now());
    const text = JSON.stringify(led);
    if (text !== before) writeStorage(storage, OFFICE_KEY + account, text);
  }
  /* 되돌린 강도 줄은 일지에서 지운다(없던 일로 한다) */
  function officeDrop(account, { b, k, at }) {
    const led = officeLedgerOf(account), rows = led.rows.filter(r => !(r.b === b && r.k === k && r.at === at));
    if (rows.length !== led.rows.length) writeStorage(storage, OFFICE_KEY + account, JSON.stringify({ ...led, rows }));
  }
  /* 끝까지 돈 매일 점검을 봇마다 한 줄씩 적는다. 그 봇의 줄을 하나라도 읽었으면 살핌(경고로 읽은 줄 수와 함께), 하나도 읽지 못했으면 다 확인하지 못함이다 */
  function officeNoteRun(run) {
    const per = {};
    for (const key of [...run.read, ...run.unread]) {
      const b = checkBot(key);
      if (!b) continue;
      const p = per[b] ??= { read: 0, warn: 0 };
      if (run.read.includes(key)) p.read += 1;
      if (Array.isArray(run.warn) && run.warn.includes(key)) p.warn += 1;
    }
    officeNote(run.account, Object.entries(per).map(([b, p]) => ({ b, at: run.doneAt, k: p.read ? 'check' : 'check-fail', n: p.warn })));
  }
  /* 지원사업 찾기와 자료 모으기의 끝을 본 때 일지에 적는다. 같은 원천의 같은 끝은 장부가 한 번만 받는다.
     지원사업 찾기가 도는 동안의 판은 앞 회차의 실패를 가려 두므로 적지 않는다 */
  function officeJournalSync(state) {
    const acct = state.accountKey;
    if (!acct) return;
    const g = core.extraOf('bots', state), c = core.extraOf('collect', state);
    const gAt = g && g.ok === true && g.on === true && g.running !== true ? Date.parse(String(g.lastAt || '')) : NaN;
    const cs = c && c.ok !== false && Array.isArray(c.engines) ? c.engines.filter(e => e && Number.isFinite(e.lastDoneAt) && e.lastDoneAt > 0 && collectBot(e.feature)) : [];
    const key = JSON.stringify([Number.isFinite(gAt) ? gAt : 0, g?.failed === true, cs.map(e => [e.feature, e.lastDoneAt])]);
    if (core.officeNoted.account === acct && core.officeNoted.key === key) return;
    core.officeNoted = { account: acct, key };
    const rows = [];
    // 수는 그 회차가 오늘 목록에 새로 올린 공고다. 판에 남아 있는 공고 전체를 세지 않는다. 본체가 그 수를 주지 않으면 수 문장을 빼고 적는다(Fable 검수 F3)
    const posted = Number.isSafeInteger(g?.posted) && g.posted >= 0 ? g.posted : 0;
    if (Number.isFinite(gAt)) rows.push({ b: 'grant', at: gAt, k: g.failed === true ? 'grant-fail' : 'grant', n: g.failed === true ? 0 : posted });
    for (const e of cs) rows.push({ b: collectBot(e.feature), at: e.lastDoneAt, k: 'collect', n: 0 });
    if (rows.length) officeNote(acct, rows);
  }
  /* 사무실에서 고른 봇의 일지에 선 알림 줄(4-4 알림 읽음). 일지와 같은 7일과 봇 가르기로 본다 */
  /* 사무실에서 지금 자세히에 서 있는 봇의 새 알림만 읽은 것이다(카본 검수 C1). 알림함은 사무실 장면보다 먼저 지어지므로 마지막 장면(officeShown)이 아니라
     지금 고른 봇(officeUi)을 먼저 본다. 고르지 않았으면 마지막 장면이 스스로 고른 봇이다. 좁은 판에서 자세히 덮개가 닫혀 있으면 일지를 보지 않은 것이다 */
  function officeSeen(account, r, time) {
    const u = core.officeUi.account === account ? core.officeUi : null;
    if (!u || (u.narrow && !u.open)) return false;
    const sel = isBot(u.sel) ? u.sel : core.officeShown && core.officeShown.account === account ? core.officeShown.sel : null;
    return !!sel && inboxBot(r.key) === sel && Number.isFinite(r.at) && time - r.at < OFFICE_KEEP_MS;
  }
  /* 장면이 읽는 두 봇의 판. 지원사업 찾기 다리가 없는 앱(손님 앱, 시험)이나 이 계정에 쓰지 않는 판은 열리지 않은 것으로 본다 */
  function officeInputs(state) {
    const acct = state.accountKey, t = now(), s = core.schedOf(acct);
    // next는 더하는 회차까지 본 점검 봇의 다음 때, slotNext는 정한 시각 회차의 다음 때다(다른 봇은 이것을 말한다. Fable 검수 F2)
    const firstrun = core.firstrunDue(state);
    const guard = { on: s.on, time: s.time, lv: scheduleLevel(s), slow: s.slow === true, next: guardNextAt(s, t, { firstrun }), slotNext: guardSlotNextAt(s, t, { firstrun }),
      last: s.last ? s.last.doneAt : null, extraLast: s.extra ? s.extra.doneAt : null };
    const x = core.extra.bots, g = core.extraOf('bots', state);
    const grant = !core.botsReadApi || (x.account === acct && x.got === 'none') ? { ok: true, known: true, open: false } : g || (x.account === acct && x.got === 'failed' ? { ok: false } : null);
    return { guard, grant, t };
  }
  /* 지금 도는 회차의 봇과 단계 이름. 더하는 회차는 점검 봇이 일하는 중이다 */
  function officeRunOf(acct) {
    const cur = core.extraLive(core.todayRun, acct) ? core.todayRun : core.extraLive(core.extraRun, acct) ? core.extraRun : null;
    if (!cur) return null;
    const sw = core.sweeps[cur.stage], key = sw && sw.account === acct && sw.phase === 'running' && typeof sw.stepKey === 'string' ? sw.stepKey : '';
    return { bot: key ? checkBot(key) || null : null, extra: cur === core.extraRun, label: key ? TODAY_ROW_NAME[key] || '' : '' };
  }
  /* 개발판에서만 본체가 넘기는 봇 기능 목록. 출시판 앱의 다리는 null을 준다. 한 번만 묻는다 */
  function officeDevOf() {
    if (!officeDev.asked && typeof core.botsReadApi?.devCaps === 'function') {
      officeDev.asked = true;
      void Promise.resolve().then(() => core.botsReadApi.devCaps()).catch(() => null).then(d => {
        if (core.disposed || !d || typeof d !== 'object' || !d.bots || typeof d.bots !== 'object') return;
        officeDev.data = d;
        core.render();
      });
    }
    return officeDev.data;
  }
  /* 봇 여섯의 지금 모습. 사무실과, 같은 방을 바탕에 두는 오늘의 한 장씩 보기가 함께 쓴다 */
  function officeRowsOf(state, ui, dev = null) {
    const acct = state.accountKey, { guard, grant, t } = officeInputs(state);
    // 자료 모으기 판을 읽지 못했으면 그렇다고 넘긴다. 그 판에 걸린 봇이 끝냈다고 말하지 않게 한다(카본 검수 D3)
    const collect = core.extraOf('collect', state) || (core.extra.collect.account === acct && core.extra.collect.got === 'failed' ? { ok: false } : null);
    return officeScene({ tally: core.listCtl.tally(acct), guard, grant, collect, std: b => stdSources(core.extraOf('std', state), b, t), run: officeRunOf(acct), ledger: readStorage(storage, OFFICE_KEY + acct),
      inbox: Array.isArray(core.inbox.rows) ? core.inbox.rows : [], dev, ui, now: t });
  }
  function officeSceneOf(state) {
    const acct = state.accountKey, u = officeUiFor(acct), t = now();
    // 시간이 다 된 한마디, 알림, 막힌 칸의 까닭은 걷는다
    if (u.say && t - u.say.at >= SAY_MS) u.say = null;
    if (u.toast && t - u.toast.at >= SAY_MS) { u.toast = null; u.undo = null; }
    if (u.bump && t - u.bump.at >= SAY_MS) u.bump = null;
    const sc = officeRowsOf(state, { ...u, bump: u.bump ? { b: u.bump.b, v: u.bump.v } : null }, officeDevOf());
    // 3D 보기의 벽 선반에는 오늘의 한 장씩 보기와 같은 물건이 선다
    if (u.view === 'room') sc.keeps = core.deckCtl.keepsNow(core.shopMarks()?.firsts || null);
    core.officeShown = { account: acct, sel: sc.sel };
    // 걷을 때가 오면 다시 그린다
    if (core.officeTimer !== null) { clearTimer(core.officeTimer); core.officeTimer = null; }
    const ends = [u.say, u.toast, u.bump].filter(Boolean).map(x => x.at + SAY_MS);
    if (ends.length && !core.disposed) core.officeTimer = setTimer(() => { core.officeTimer = null; core.render(); }, Math.max(50, Math.min(...ends) - t + 20));
    return sc;
  }
  /* 강도를 바꾼 뒤: 일지 한 줄, 그 강도의 한마디 6초, 되돌리기 알림 6초 */
  function officeLevelDone(acct, b, from, to) {
    const u = officeUiFor(acct), at = now();
    officeNote(acct, { b, at, k: 'lv', n: to, p: from });
    u.say = { b, v: to, at };
    u.toast = { text: `${fullName(b)}의 ${lvChangeText(from, to)}`, undo: true, at };
    u.undo = { b, from, to, at };
    u.bump = null;
    core.render();
  }
  function officeFail(acct, note) {
    const u = officeUiFor(acct);
    u.toast = { text: note || '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.', undo: false, at: now() };
    u.undo = null;
    core.render();
  }
  /* 업무 강도 칸을 골랐다. 막힌 칸이면 손잡이가 튕기고 까닭이 선다. 점검 봇은 이 PC의 일정에, 기획 봇은 본체의 회원 파일에 적는다 */
  function officeLevel(acct, b, v) {
    const u = officeUiFor(acct);
    if (!isBot(b) || ![0, 1, 2].includes(v) || u.busy) return false;
    // 메뉴에서 고르면 어느 길로 끝나든 메뉴를 닫고 다시 그린다. 지금 칸을 다시 골라도 메뉴가 화면에 남지 않는다(Fable 검수 F1)
    const hadMenu = u.menu !== null;
    u.menu = null;
    const shut = () => { if (!hadMenu) return false; core.render(); return true; };
    const { guard, grant } = officeInputs(core.machine.read()), L = levelOf(b, { guard, grant });
    if (v === L.cur && !L.locked) return shut();
    if (L.locked || !L.cells[v]?.can) { u.bump = { b, v, at: now() }; core.render(); return true; }
    if (b === 'guard') {
      const prev = core.schedOf(acct), next = saveLevel(prev, v);
      if (!next || next === prev) return shut();
      core.sched.s = next;
      core.schedSave();
      officeLevelDone(acct, b, scheduleLevel(prev), v);
      return true;
    }
    if (b === 'grant') {
      const from = Number.isInteger(grant?.want) && grant.want >= 1 && grant.want <= 3 ? grant.want - 1 : L.cur;
      u.busy = true;
      // 본체의 답을 기다리는 동안에도 메뉴는 바로 닫힌다
      if (hadMenu) core.render();
      void Promise.resolve(core.botAct({ type: 'level', level: v + 1 }, () => !core.disposed && core.extraAccount() === acct)).then(r => {
        if (core.officeUi.account === acct) core.officeUi.busy = false;
        if (r?.stale) return;
        if (r?.ok) officeLevelDone(acct, b, from, v); else officeFail(acct, r?.note);
      });
      return true;
    }
    return shut();
  }
  function officeUndo(acct) {
    const u = officeUiFor(acct), x = u.undo;
    if (!x || now() - x.at >= SAY_MS || u.busy) return false;
    u.undo = null; u.toast = null;
    // 일지의 강도 줄은 되돌린 강도가 실제로 적힌 뒤에만 지운다. 기획 봇의 저장이 실패하면 강도도 일지도 바꾼 그대로다(카본 검수 C3)
    if (x.b === 'guard') {
      const next = saveLevel(core.schedOf(acct), x.from);
      if (!next) { officeFail(acct); return true; }
      core.sched.s = next;
      core.schedSave();
      officeDrop(acct, { b: x.b, k: 'lv', at: x.at });
      u.say = { b: x.b, v: x.from, at: now() };
      core.render();
      return true;
    }
    u.busy = true;
    core.render();
    void Promise.resolve(core.botAct({ type: 'level', level: x.from + 1 }, () => !core.disposed && core.extraAccount() === acct)).then(r => {
      if (core.officeUi.account === acct) core.officeUi.busy = false;
      if (r?.stale) return;
      if (r?.ok) { officeDrop(acct, { b: x.b, k: 'lv', at: x.at }); officeUiFor(acct).say = { b: x.b, v: x.from, at: now() }; core.render(); } else officeFail(acct, r?.note);
    });
    return true;
  }
  /* 사무실 뷰의 누름과 키. c: 단추 열쇠, key: 키(up, down, esc, undo, menu), size: 자리 폭이 좁은가 */
  function officeHandle(msg) {
    const state = core.machine.read();
    if (core.disposed || !core.memberShown(state) || !state.accountKey || !msg || typeof msg !== 'object') return false;
    const acct = state.accountKey, u = officeUiFor(acct);
    if (msg.act === 'size') {
      // 봇을 지정해 열었는데 좁은 판인지 몰라 덮개를 열지 못했으면 첫 폭 알림이 좁은 판일 때 연다(Fable 검수 F5)
      const narrow = msg.narrow === true, pick = u.pick;
      u.pick = false;
      if (u.narrow === narrow) return false;
      u.narrow = narrow;
      if (!narrow) u.open = false; else if (pick) u.open = true;
      core.render();
      return true;
    }
    if (msg.act === 'key') {
      if (msg.key === 'esc') { if (u.menu) u.menu = null; else if (u.open) u.open = false; else return false; core.render(); return true; }
      if (msg.key === 'undo') return officeUndo(acct);
      if (msg.key === 'menu') { if (!isBot(msg.id)) return false; u.sel = msg.id; u.menu = msg.id; core.render(); return true; }
      if (msg.key === 'up' || msg.key === 'down') {
        const cur = core.officeShown && core.officeShown.account === acct ? core.officeShown.sel : BOT_ORDER[0], i = Math.max(0, BOT_ORDER.indexOf(cur));
        const next = BOT_ORDER[Math.max(0, Math.min(BOT_ORDER.length - 1, i + (msg.key === 'down' ? 1 : -1)))];
        if (next === cur) return false;
        u.sel = next; u.menu = null;
        core.render();
        return true;
      }
      return false;
    }
    if (msg.act !== 'c' || typeof msg.id !== 'string') return false;
    const [kind, a = '', b = ''] = msg.id.split(':');
    if (kind === 'bot') { if (!isBot(a)) return false; u.sel = a; u.menu = null; if (u.narrow) u.open = true; core.render(); return true; }
    if (kind === 'back') { if (!u.open) return false; u.open = false; core.render(); return true; }
    if (kind === 'release') { if (!officeDev.data) return false; u.release = !u.release; core.render(); return true; }
    if (kind === 'undo') return officeUndo(acct);
    if (kind === 'view') {
      if ((a !== 'room' && a !== 'brief') || u.view === a) return false;
      u.view = a; u.menu = null;
      writeStorage(storage, VIEW_KEY + acct, a);
      core.render();
      return true;
    }
    // 3D 사무실의 쟁반: 봇이 올린 일이 있는 오늘 목록으로 간다
    if (kind === 'today') { u.menu = null; return core.roomGo('oneclick') !== false; }
    if (kind === 'lv') return officeLevel(acct, a, Number(b));
    if (kind === 'lvgo') {
      const hadMenu = u.menu !== null;
      u.menu = null;
      // 꺼진 매일 점검은 설정의 그 줄을, 켜지 않은 지원사업 찾기는 내 가게의 그 구역을 펼쳐 연다
      if (a === 'settings') { core.openAside('settings', { row: 'today' }); core.render(); return true; }
      if (a === 'setup' && core.placeGo('setup')) { core.shopBot = core.freshShopBot(acct, true); core.render(); return true; }
      // 가지 못했어도 메뉴에서 눌렀으면 메뉴는 닫는다
      if (!hadMenu) return false;
      core.render();
      return true;
    }
    if (kind === 'torow') {
      const id = msg.id.slice(6);
      if (!id) return false;
      // 오른쪽 클릭 메뉴의 「오늘 목록에서 보기」로 왔으면 메뉴를 닫고 간다. 사무실로 돌아왔을 때 메뉴가 열린 채 남지 않는다
      u.menu = null;
      core.listCtl.select(id);
      core.deckCtl.pick(id);
      if (core.roomGo('oneclick')) return true;
      core.render();
      return false;
    }
    return false;
  }

  /* 찾기에서 고른 봇: 사무실을 열고 그 봇을 고른다. 좁은 판이면 자세히 덮개도 연다 */
  function officeOpenBot(b) {
    const state = core.machine.read();
    if (core.disposed || !isBot(b) || !core.memberShown(state) || !state.accountKey) return false;
    const u = officeUiFor(state.accountKey);
    // 사무실이 이미 서 있으면 폭을 안다. 다른 자리에서 열면 사무실이 서며 오는 폭 알림이 좁은 판일 때 덮개를 연다(Fable 검수 F5)
    const shown = core.prog === 'more' && !core.aside && !core.todo.open;
    u.sel = b; u.menu = null;
    if (u.narrow) u.open = true; else if (!shown) u.pick = true;
    if (!core.placeGo('more')) { u.pick = false; return false; }
    core.render();
    return true;
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    officeUiFor, officeLeave, officeNote, officeNoteRun, officeJournalSync, officeSeen, officeDevOf, officeRowsOf, officeSceneOf, officeHandle,
    officeOpenBot,
  });

  // 다리를 잇고 하위 화면이나 조종기를 세우는 문장. 모든 조각의 이름이 실린 뒤 원래 차례로 돈다
  return function init() {
    core.officeUi = freshOfficeUi(); core.officeShown = null; core.officeTimer = null; core.officeNoted = { account: null, key: '' };
  };
}
