// 일감, 처음 안내, 알림함과 오늘 한 목록의 동작.
// 조립: ../orb-face.mjs
import { SOLIO_SEAT } from '../solio-places.mjs';
import { safeKey, doneForQueue } from '../solio-today-list.mjs';
import { COPY_SAY } from '../solio-copy-turn.mjs';
import { collectTodoItems, collectSourceSay, COLLECT_TEXT } from '../solio-collect-model.mjs';
import { solioQueue, solioQueueMemoPrune, solioTodoItems, solioTodoAiSay, solioTodoMoved } from '../solio-queue.mjs';
import { bizplanTodoItems } from '../office-bizplan-model.mjs';
import { INBOX_KEY, inboxMemoRead, inboxFacts, inboxStep, inboxRead, inboxRows, inboxScene } from '../solio-inbox.mjs';
import {
  FIRSTRUN_KEY, FIRSTRUN_PLAN_WAIT, firstrunMemoRead, firstrunMemoAfter, firstrunScene, FIRSTRUN_SAVE_FAILED, firstrunTodoItems,
  firstrunSettingsRow,
} from '../solio-firstrun.mjs';
import { exportSettingsRow } from '../solio-export-model.mjs';
import { motifSettingsRow } from '../solio-motif-model.mjs';
import { CONTESTS_FEATURE } from '../office-contests-model.mjs';
import { BIZPLAN_NONE, SOLIO_TODO_KEY, readStorage, writeStorage } from './constants.mjs';

export function installTodo(core) {
  const { view, options, now, storage, subs, readApi } = core;

  /* ── 일감(한 목록 설계 3-4, 3-7) ──
     open: 일감 겹창이 서 있다. 겹창은 「처음 안내」의 그릇이다. 옛 일반 일감 카드와 머리 줄의 「다음 일」은 한 목록 판 2에서 걷었다.
     memo: 이 PC에 계정마다 적은 「나중에」, 끝냄, 끝낸 일(fin). pressed: 오늘 목록에서 누른 일감.
     누른 일감이 줄에서 빠지면 끝낸 것으로 센다(flash가 올라 구가 웃는다). 판을 못 읽었거나 맡던 부서가 없어져 빠진 것은 세지 않는다 */
  const todoCalls = new Set();
  /* 「메일에 넣어 열기」의 결과 한 줄. 일감 겹창과 오늘 목록이 같은 말을 쓴다 */
  const MAIL_NOTE = Object.freeze({
    headCopied: '본문이 길어 메일 창에는 받는 사람과 제목만 넣었습니다. 본문은 복사해 두었으니 붙여 넣어 주세요.',
    head: '본문이 길어 메일 창에는 받는 사람과 제목만 넣었습니다. AI 직원에서 초안을 열어 붙여 넣어 주세요.',
    copied: '메일 프로그램을 열지 못해 초안을 복사했습니다. 메일에서 붙여 넣어 보내 주세요.',
    fail: '메일 프로그램을 열지 못했습니다. AI 직원에서 초안을 열어 보내 주세요.',
  });
  const freshTodo = () => ({ account: null, open: false, flash: 0, memoAccount: null, memo: { later: {}, done: {}, fin: [] }, pressed: new Map() });
  function todoReset() { const flash = core.todo.flash; core.todo = freshTodo(); core.todo.flash = flash; }
  function todoMemo(accountKey) {
    if (core.todo.memoAccount !== accountKey) {
      let saved = null;
      try { saved = JSON.parse(readStorage(storage, SOLIO_TODO_KEY + accountKey) || 'null'); } catch { saved = null; }
      core.todo.memoAccount = accountKey;
      core.todo.memo = solioQueueMemoPrune(saved || {}, now());
    }
    return core.todo.memo;
  }
  function todoSave() {
    if (!core.todo.memoAccount) return false;
    core.todo.memo = solioQueueMemoPrune(core.todo.memo, now());
    return writeStorage(storage, SOLIO_TODO_KEY + core.todo.memoAccount, JSON.stringify(core.todo.memo));
  }
  /* 오늘 목록에서 본체에 부탁했거나(다시 시작) 그 방으로 가서 끝내려던 일감(pressed)이 줄에서 빠졌다. 「오늘 솔리오가 끝낸 일」에 적는다(이 PC에, 계정마다)
     같은 대상이 다른 상태로 남았으면 그 줄로 이어 보고, 판을 못 읽었거나 맡던 부서가 없어졌거나 그 방에서 취소해 빠진 것은 끝낸 것이 아니다(moved).
     써 둔 답장(quote)도 그렇다. 보냈다는 것은 사장님이 누른 「보냈어요」만 안다. 그 길은 pressed를 먼저 지우므로 여기 남아 있지 않다(listQueueDone) */
  function listSettle({ queue, load, moved }) {
    for (const [key, p] of [...core.todo.pressed]) {
      if (queue.some(i => i.key === key)) continue;
      core.todo.pressed.delete(key);
      const same = queue.find(i => i.obj === p.obj);
      if (same) { core.todo.pressed.set(same.key, listPressed(same)); continue; }
      if (load[p.src] !== 'ok' || core.featDeptGone(p.src, key) || key.startsWith('quote:') || !moved(p.obj)) continue;
      core.todo.flash += 1;
      if (!p.say) continue;
      core.todo.memo = { ...core.todo.memo, fin: [...(Array.isArray(core.todo.memo.fin) ? core.todo.memo.fin : []), { key, at: now(), where: p.where, say: p.say }] };
      todoSave();
      const item = 'queue:' + safeKey(key);
      // 그 방에 있는 동안 끝났으면 오늘로 돌아왔을 때 말한다
      if (core.prog !== 'oneclick' || core.aside || core.todo.open) core.deckCtl.settled(item);
      else if (core.listCtl.ended(item, p.say)) core.deckCtl.finished({ item });
    }
  }
  const listPressed = item => ({ src: item.src || '', obj: item.obj || item.key, where: item.where || '', say: item.done || '' });
  /* 답 없이 끝난 읽기를 한 번 더 해 보고도 받지 못했다(syncRead). 다음 알림이나 「다시 확인」 때까지 다시 읽지 않으니 확인 중이라고 하지 않는다 */
  const readLost = key => { const r = core.reads[key]; return !!r && !r.result && r.retried === true && !r.loading && r.timer === null; };
  /* 세 방의 지금 자료에서 줄을 세운다. 그 계정이 받은 답만 쓴다(readScene과 같은 관문) */
  function todoLive(state, scenes) {
    if (!core.memberShown(state) || !state.accountKey) return null;
    const mine = key => (readApi[key] && core.reads[key].account === state.accountKey ? core.reads[key].result : null);
    const t = now();
    const subsSnap = core.sol.account === state.accountKey ? core.sol.snapshot : null, offSnap = mine('office');
    // 사업계획서 원클릭에서 추천대로 바꾸지 않은 칸(사람이 정할 곳)도 같은 꼴의 할 일로 선다(office-bizplan-model.mjs bizplanTodoItems)
    const items = [...solioTodoItems({ subs: subsSnap, office: offSnap, backup: scenes.backup, backupRaw: mine('backup') }, t), ...bizplanTodoItems(mine('bizplan'), t),
      // 처음 안내에서 계획서를 넣지 않고 넘어갔으면 「사업계획서를 아직 넣지 않았습니다」가 선다(solio-firstrun.mjs). 본체가 받아야 빠진다
      ...firstrunTodoItems({ memo: frMemo(state.accountKey), plan: mine('bizplan') }),
      // 사무실 기능 줄(오픈소스 조사관)에서 사람 손이 남은 일. 그 계정의 사무실 판으로 읽은 기능 판만 쓴다
      // 솔리오 자리의 판은 「솔리오」 카드로 서고 모은 자료를 연다(메뉴 정리 2단계 3-8절)
      ...(core.feats.account === state.accountKey ? core.feats.list.flatMap(g => (g.id === SOLIO_SEAT ? collectTodoItems(g.f.feature, g.snap, t) : g.f.items(g.snap, t))) : [])];
    // 방마다 자료를 읽은 상태: ok(읽음) · checking(확인 중) · failed(못 불러옴) · none(이 계정에 없는 방). 워크스페이스 13절의 같은 말 규칙이다.
    // 못 읽어 줄에서 빠진 일은 끝낸 것으로 세지 않고(구가 웃지 않는다), 못 불러온 방이 있으면 「다 끝냈어요」라고 하지 않는다
    const readOf = key => {
      if (!readApi[key]) return 'none';
      const res = mine(key);
      // 「다시 불러오기」를 누른 뒤 읽는 동안은 앞 실패 대신 확인 중이다(PC 0.5.10 공개 후보 카본 E2)
      if (!res || (res.ok === false && core.reads[key].loading)) return readLost(key) ? 'failed' : 'checking';
      // 사업계획서 판은 available 없이 ok만 답한다. 다른 앱 판(LAUNCHER_ONLY)이나 다리가 없는 답은 이 계정에 없는 방이다
      if (key === 'bizplan') return res.ok === false ? (BIZPLAN_NONE.includes(res.code) ? 'none' : 'failed') : 'ok';
      if (res.ok === false) return res.code === 'NOT_ALLOWED' ? 'none' : 'failed';
      return res.available === true ? 'ok' : 'none';
    };
    const load = { office: readOf('office'), backup: readOf('backup'), bizplan: readOf('bizplan'), subs: !subs ? 'none' : Array.isArray(subsSnap?.rows) ? 'ok' : core.sol.account === state.accountKey && core.sol.error && !core.sol.checking ? 'failed' : 'checking' };
    // 기능 판의 읽은 상태: 다 읽었을 때만 ok다. 줄에서 빠진 기능 카드는 ok일 때만 끝낸 것으로 센다(못 읽어 빠진 것은 세지 않는다)
    // 사무실 판을 못 읽었거나 그 방이 없어졌으면 기능 판도 그 상태로 본다(카본 A1). 줄이 서는 부서가 없어졌으면 none이다 — 빠진 카드를 끝낸 일로 세지 않는다(Fable F4).
    // 한 번 다 읽은 뒤 다시 읽는 동안은 앞 판이 있으니 ok다(사무실 판의 readOf와 같다). 알림함이 주기마다 「확인하고 있습니다」를 띄우지 않게(Fable F2)
    // 못 읽은 기능 판은 손님이 「다시 불러오기」를 누른 뒤 다시 읽는 동안만 확인 중이다(readOf의 카본 E2와 같다, Fable r2 FA1).
    // 1분마다 도는 주기 읽기 동안은 못 읽음 그대로 둔다. 끝 카드의 단추가 떴다 사라지지 않게(Fable r3 FA1)
    for (const f of core.FEATURE_TODO) {
      load[f.feature] = load.office !== 'ok' ? load.office : core.feats.account !== state.accountKey || !core.feats.from ? 'checking'
        : !core.feats.wanted.has(f.feature) ? 'none' : !core.feats.done ? 'checking'
        : core.feats.failed.has(f.feature) ? (core.feats.retry && (core.feats.loading || core.reads.office.loading) ? 'checking' : 'failed') : 'ok';
    }
    // 오늘 목록에서 끝낸 일감은 카드가 그때와 달라졌을 때(새 초안 따위) 다시 선다(한 목록 설계 3-4)
    const memo = todoMemo(state.accountKey);
    return { ...solioQueue(items, t, { ...memo, done: doneForQueue(memo.done, core.listCtl.ledgerFor(state.accountKey), items) }), load, moved: obj => solioTodoMoved(obj, { subs: subsSnap, office: offSnap }) };
  }
  /* 마지막으로 센 줄의 열쇠와 자료를 읽은 상태. 알림함(inboxOf)이 카드가 서 있는 일을 가려내는 데 쓴다 */
  core.todoSeen = { keys: [], load: {} };
  // 알림함에 넘길 자료 이름. 못 읽은 자료 가운데 이름이 같은 것(사무실과 그 기능 판)은 하나만 남겨 「사무실, 사무실」로 말하지 않게 한다
  const inboxNames = load => Object.fromEntries(Object.entries(core.TODO_ROOM).filter(([k, n], i, all) => load[k] !== 'failed' || all.findIndex(([j, m]) => m === n && load[j] === 'failed') === i));
  /* 오늘 목록에서 그 일감의 단추를 누르고 끝을 기다리는 중인가(하는 중이거나, 연 화면에서 할 일을 적은 한 줄이 서 있다) */
  function listWaits(key) {
    const ui = core.listCtl.peek().ui, id = 'queue:' + safeKey(key);
    return Object.keys(ui.busy).some(k => k.startsWith(id + '#')) || (!!ui.notes[id] && ui.notes[id].fail !== true);
  }
  function todoScene(state, scenes) {
    const live = todoLive(state, scenes);
    if (!live) { core.todoSeen = { keys: [], load: {} }; if (core.todo.account) todoReset(); return null; }
    if (core.todo.account !== state.accountKey) { todoReset(); core.todo.account = state.accountKey; }
    const { queue, ai } = live;
    core.todoSeen = { keys: queue.map(i => i.key), load: live.load, live };
    listSettle(live);
    // 백업 일이 줄에 있거나 엔진이 돌면 백업 자료를 주기로 읽게 한다. 오늘 목록에서 그 줄의 단추를 누르고 끝을 기다리는 동안만 짧은 주기다
    const watchBackup = queue.some(i => i.src === 'backup') || ai.some(i => i.src === 'backup') ? (queue.some(i => i.src === 'backup' && listWaits(i.key)) ? 'busy' : 'idle') : null;
    // 일감 겹창은 「처음 안내」의 그릇이다(한 목록 설계 3-7). 남은 일은 오늘 목록에 서 있다
    const firstrun = core.todo.open ? firstrunOf(state, scenes, []) : null;
    return { count: queue.length, ai: solioTodoAiSay(ai), watchBackup, open: core.todo.open, flash: core.todo.flash, firstrun };
  }
  /* ── 「처음 안내」(docs/디자인/솔리오_12월_20261201/README.md 원클릭 기준 3, 장면은 solio-firstrun.mjs) ──
     memo: 이 PC에 계정마다 적은 값(마친 때 · 고른 것). 없으면 아직 마치지 않았고, 사무실 > 일감 확인 카드 더미 맨 앞에 서며, 마치기 전에는 원클릭 콕핏 링크와 사무실 탭 점으로 알린다.
     open: 설정 방의 「처음 안내 다시 열기」로 다시 세웠다. change: 「바꾸기」가 열렸다. choice: 바꾸기에서 고른 것(마치기 전까지 화면에만 있다).
     pc: 내 PC 진단 값(본체 pc-profile.cjs). 카드가 서야 할 때 읽고, 다시 열거나 「자세히」에서 돌아오면 다시 읽는다(pcStale, 검수 A3). pcAside: 「자세히」로 진단 판을 열었다.
     saving: 「이대로 시작」의 저장을 기다리는 표(계정이 바뀌면 지워 늦은 답을 버린다). error: 저장하지 못한 까닭.
     planWait: 계획서를 놓거나 고른 때. 본체가 답할 때까지 그 단계는 「읽고 있습니다」다 */
  const freshFirstrun = () => ({ account: null, memo: null, open: false, change: false, choice: { team: null, backup: null }, pc: null, pcLoading: false, pcSeq: 0, pcStale: false, pcAside: false, planWait: 0, saving: null, error: '' });
  const frPlanReading = () => core.fr.planWait > 0 && now() - core.fr.planWait < FIRSTRUN_PLAN_WAIT;
  function frMemo(accountKey) {
    if (core.fr.account !== accountKey) {
      const seq = core.fr.pcSeq;
      core.fr = freshFirstrun();
      core.fr.pcSeq = seq + 1;
      core.fr.account = accountKey;
      core.fr.memo = accountKey ? firstrunMemoRead(readStorage(storage, FIRSTRUN_KEY + accountKey)) : null;
    }
    return core.fr.memo;
  }
  /* 처음 안내가 아직 남은 회원인가(firstrunOf와 같은 셈, 다시 열기는 빼고). 원클릭 콕핏 링크와 사무실 탭 점이 이 값으로 안내를 알린다(Fable 최종 F1) */
  function firstrunDue(state) {
    return core.memberShown(state) && !!state.accountKey && (!frMemo(state.accountKey) || (!!core.tour.prefs() && !core.tour.prefs().tutorialCompletedAt && typeof core.prefsApi?.completeTutorial === 'function'));
  }
  /* 내 PC 진단 값을 읽는다. 본체는 10분 넘은 값이면 다시 재고 답한다(pc-profile.cjs refresh). 늦게 온 답은 그 계정일 때만 받는다.
     다시 읽는 동안에는 앞 값을 그대로 보인다(새 값이 오면 바꾼다) */
  function frPcRead(accountKey) {
    if (!core.pcBridge || (core.fr.pc && !core.fr.pcStale) || core.fr.pcLoading || core.fr.account !== accountKey) return;
    const my = ++core.fr.pcSeq;
    core.fr.pcLoading = true; core.fr.pcStale = false;
    void Promise.resolve().then(() => core.pcBridge.snapshot()).catch(() => null).then(res => {
      if (core.disposed || my !== core.fr.pcSeq || core.fr.account !== accountKey) return;
      core.fr.pcLoading = false;
      core.fr.pc = res && typeof res === 'object' ? res : { ok: false };
      core.render();
    });
  }
  /* 카드의 장면. 마쳤고 다시 열지 않았으면 null이다. AI 팀은 사무실 일 맡기기가 도는 판에서만(사무실 판에 tasking이 실려 옴, office-room.mjs와 같은 셈) */
  function firstrunOf(state, scenes, ahead) {
    if (!core.memberShown(state) || !state.accountKey) return null;
    const memo = frMemo(state.accountKey);
    // 회원 설정에 처음 안내를 마친 때가 없으면(새 회원, 또는 설정에서 안내를 다시 보기로 했을 때) 보고 스타일과 실행 권한을 고르도록 카드를 다시 세운다
    // 마친 때를 적는 길(completeTutorial)이 없는 본체에서는 이 PC에 적은 값만 본다. 안 그러면 마쳐도 카드가 끝없이 다시 선다
    const prefs = core.tour.prefs(), prefsDue = !!prefs && !prefs.tutorialCompletedAt && typeof core.prefsApi?.completeTutorial === 'function';
    if (memo && !core.fr.open && !prefsDue) return null;
    // 「자세히」(내 PC 진단 판)에서 다시 재고 돌아왔을 수 있다
    if (core.fr.pcAside && core.aside !== 'pc') { core.fr.pcAside = false; core.fr.pcStale = true; }
    frPcRead(state.accountKey);
    const res = key => (readApi[key] && core.reads[key].account === state.accountKey ? core.reads[key].result : null);
    const off = res('office');
    return firstrunScene({ reopen: !!memo && core.fr.open, prefs, prefsState: !core.tour.available || prefs ? null : core.tour.failed() ? 'error' : 'loading', saving: !!core.fr.saving, error: core.fr.error, plan: res('bizplan'), planReading: frPlanReading(), tasking: off?.available === true && Array.isArray(off?.tasking?.tasks), pc: core.fr.pc, pcReading: core.fr.pcLoading, pcOn: !!core.pcBridge,
      features: core.pcFeatures(state), backup: scenes.backup, backupRaw: res('backup'), choice: core.fr.choice, change: core.fr.change, memo, next: ahead });
  }
  /* 「이대로 시작」. 추천값과 바꾸기에서 고른 것을 이 PC에 적고, 켤 기능을 켠 뒤 줄의 앞 카드로 간다(놓은 계획서를 본체가 읽는 중이면 넣은 것으로 적는다).
     업무 폴더 보호는 「한 번에 처리」 카드의 「보호 시작」과 같은 길로 부른다. Windows 확인 한 번과 그 뒤의 화면은 원클릭 카드가 잇는다 */
  function firstrunStart() {
    const state = core.machine.read();
    if (core.disposed || !core.todo.open || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey) return false;
    if (core.fr.saving) return true;
    const sc = firstrunOf(state, core.readScenes(state), []);
    // 회원 설정을 읽는 중이거나 읽지 못했으면 마치지 않는다(늦게 온 설정이 카드를 한 번 더 세우지 않게)
    if (!sc || sc.main.off) return false;
    const { reportStyle, permissionMode } = sc.apply;
    if (!reportStyle || !permissionMode || (typeof core.prefsApi?.completeTutorial !== 'function' && typeof core.prefsApi?.update !== 'function')) return firstrunFinish(state.accountKey, sc);
    // 고른 보고 스타일과 실행 권한을 먼저 저장한다. 저장이 된 뒤에만 카드를 닫고, 안 되면 고른 값 그대로 까닭을 보인다
    const picked = { reportStyle, permissionMode }, account = state.accountKey, ticket = core.fr.saving = {}, given = frPlanReading();
    core.fr.error = '';
    core.fr.choice = { ...core.fr.choice, ...picked };
    core.render();
    void Promise.resolve().then(() => (typeof core.prefsApi.completeTutorial === 'function' ? core.prefsApi.completeTutorial(picked) : core.prefsApi.update(picked))).catch(() => null).then(res => {
      // 그사이 계정이 바뀌었으면 앞 회원의 답이다. 지금 화면에 쓰지 않는다
      if (core.disposed || core.fr.saving !== ticket || core.fr.account !== account || core.machine.read().accountKey !== account) return;
      core.fr.saving = null;
      if (!res || res.ok === false) { core.fr.error = FIRSTRUN_SAVE_FAILED; core.render(); return; }
      firstrunFinish(account, sc, { given, saved: res.preferences ? res : { ok: true, preferences: { ...(core.tour.prefs() || {}), ...picked, tutorialCompletedAt: now() } } });
    });
    return true;
  }
  function firstrunFinish(account, sc, { given = false, saved = null } = {}) {
    const memo = firstrunMemoAfter(sc.apply, core.fr.memo, now(), { given: given || frPlanReading() });
    core.fr.memo = memo; core.fr.open = false; core.fr.change = false; core.fr.choice = { team: null, backup: null }; core.fr.error = '';
    writeStorage(storage, FIRSTRUN_KEY + account, JSON.stringify(memo));
    if (saved) core.tour.accept(saved, account);
    if (sc.apply.backupArg) {
      const startAsk = core.backupStartAsk = { account, at: now(), seq: null };
      const call = core.backupAction('backup-start', sc.apply.backupArg, { anywhere: true });
      void Promise.resolve(call || { ok: false }).catch(() => ({ ok: false })).then(res => {
        if (core.disposed || startAsk !== core.backupStartAsk) return;
        if (!res || res.ok === false) core.backupStartAsk = null; else startAsk.seq = core.reads.backup.seq;
        core.render();
      });
    }
    // 끝낸 일로 알림에 한 줄 남기고, 구가 한 번 웃는다
    todoMemo(account);
    core.todo.memo = { ...core.todo.memo, fin: [...(Array.isArray(core.todo.memo.fin) ? core.todo.memo.fin : []), { key: 'firstrun:' + memo.at, at: memo.at, where: '처음 안내', say: '솔리오를 이 PC에 맞춰 두었습니다.' }] };
    todoSave();
    core.todo.flash += 1;
    // 처음 안내를 마치면 겹창을 닫고 오늘로 돌아온다. 다음 일감 카드로 넘어가지 않는다. 목록은 맨 위 일부터 보인다(한 목록 설계 3-7)
    firstrunLeave();
    core.listCtl.first();
    core.render();
    return true;
  }
  /* 처음 안내의 그릇(일감 겹창)을 닫고 오늘로 돌아온다. 초점은 오늘의 머리 글에 둔다 */
  function firstrunLeave() {
    if (!core.todo.open) return;
    core.todo.open = false;
    core.prog = 'oneclick';
    core.focus('oneclick');
  }
  /* 오늘의 「처음 안내 시작하기」(한 목록 설계 3-7) */
  function firstrunShow() {
    const state = core.machine.read();
    if (!firstrunDue(state) || !core.todoStart({ keepFocus: true })) return false;
    core.focus('firstrun');
    core.render();
    return true;
  }
  /* 계획서를 놓거나(files) 고르면(pick) 본체가 읽는 동안 그 단계에 「읽고 있습니다」를 두고, 받았거나 못 받은 까닭을 남겼으면 사업계획서 원클릭 방으로 잇는다(동의와 심사는 그 방이 한다).
     고르기 창을 닫았으면 카드에 그대로 남는다. 처음 안내는 마치지 않는다: 나머지 단계는 「이대로 시작」을 눌러야 적고 켠다(검수 A1, 방에서 돌아오면 카드가 다시 선다) */
  function firstrunPlan(files = null) {
    const api = options.solioBizplan;
    if (!api || (files ? typeof api.dropFiles !== 'function' || !files.length : typeof api.act !== 'function') || frPlanReading()) return false;
    // 화면이 받은 FileList는 앱의 다리를 건너면 빈 값이 된다. 배열로 펴서 건넨다(2026-12-26)
    const mine = core.fr, at = now(), given = files ? [...files] : null;
    core.fr.planWait = at;
    core.render();
    void Promise.resolve().then(() => (given ? api.dropFiles(given) : api.act('pick', {}))).catch(() => null).then(res => {
      // 그사이 계정이 바뀌었으면(fr을 새로 만든다) 그 계정의 카드와 줄을 건드리지 않는다
      if (core.disposed || mine !== core.fr || core.fr.planWait !== at) return;
      core.fr.planWait = 0;
      core.syncRead('bizplan', { again: true });
      // 그사이 다른 방이나 공간으로 갔으면 끌고 가지 않는다. 카드의 계획서 단계가 받은 상태를 보인다.
      // 읽는 사이 「이대로 시작」으로 마치고 오늘에 있으면 그대로 잇는다. 못 받은 까닭도 그 방이 말한다
      const here = core.todo.open || (core.prog === 'oneclick' && !core.inbox.open);
      const go = res && typeof res === 'object' && res.code !== 'CANCELLED' && here && !core.aside && !core.switchOpen && core.space === 'solio';
      if (!go || !core.openBizplan()) core.render();
    });
    return true;
  }
  function firstrunAct(id) {
    const state = core.machine.read();
    if (core.disposed || !core.todo.open || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || core.busyAction !== null) return false;
    const arg = typeof id === 'string' ? id : '';
    if (arg === 'start') return firstrunStart();
    if (arg === 'prefs-retry') { if (core.tour.loading()) return true; void core.tour.reload(); core.render(); return true; }
    // 저장을 기다리는 동안에는 고르거나 닫지 않는다(저장하는 값과 화면이 어긋나지 않게)
    if (core.fr.saving && !['plan-pick', 'plan-open', 'pc-more'].includes(arg)) return true;
    if (/^(?:style|perm):/.test(arg)) core.fr.error = '';
    if (arg === 'change') { core.fr.change = !core.fr.change; core.render(); return true; }
    if (arg === 'close') return firstrunClose();
    if (arg === 'plan-pick') return firstrunPlan();
    if (arg === 'plan-open') return core.openBizplan();
    // 「자세히」: 내 PC 진단 판. 「돌아가기」는 이 첫 화면으로 온다(openAside의 asideBack)
    if (arg === 'pc-more') { core.openAside('pc'); core.fr.pcAside = core.aside === 'pc'; return core.fr.pcAside; }
    const [what, value] = arg.split(':');
    if (what === 'team' && ['claude', 'gpt'].includes(value)) { core.fr.choice = { ...core.fr.choice, team: value }; core.render(); return true; }
    if (what === 'backup' && ['on', 'later'].includes(value)) { core.fr.choice = { ...core.fr.choice, backup: value }; core.render(); return true; }
    if (what === 'style' && ['detailed', 'brief', 'ultrabrief'].includes(value)) { core.fr.choice = { ...core.fr.choice, reportStyle: value }; core.render(); return true; }
    if (what === 'perm' && ['readonly', 'confirm', 'auto_scoped'].includes(value)) { core.fr.choice = { ...core.fr.choice, permissionMode: value }; core.render(); return true; }
    return false;
  }
  /* 설정 방의 「처음 안내 다시 열기」: 방을 닫고 오늘 위에 처음 안내를 다시 세운다. 고른 값은 앞서 적은 것에서 시작한다 */
  function firstrunReopen() {
    const state = core.machine.read();
    if (!core.memberShown(state) || !state.accountKey || core.space !== 'solio') return false;
    frMemo(state.accountKey);
    core.closeAside({ focusBack: false });
    if (!core.fr.saving) { core.fr.change = false; core.fr.choice = { team: null, backup: null }; core.fr.error = ''; }
    core.fr.open = true; core.fr.pcStale = true;
    if (!core.todoStart({ keepFocus: true })) { core.fr.open = false; return false; }
    core.focus('firstrun');
    core.render();
    return true;
  }
  /* 다시 연 처음 안내의 「닫기」(와 Esc): 적지도 켜지도 않고 내린다. 오늘로 돌아오고 초점은 머리 글에 둔다. 처음 들어온 회원의 안내에는 「닫기」가 없다 */
  function firstrunClose() {
    if (!core.fr.open || !core.fr.memo) return false;
    if (core.fr.saving) return true;
    core.fr.error = '';
    core.fr.open = false; core.fr.change = false; core.fr.choice = { team: null, backup: null };
    firstrunLeave();
    core.render();
    return true;
  }
  /* 설정 방에 「처음 안내」 줄을 「이 PC」 줄 다음에 끼운다(설정 방의 줄 짜임은 solio-rooms.mjs settingsRoom이 가진다) */
  function withFirstrunRow(scene, state) {
    const set = scene?.settings;
    if (!set || !Array.isArray(set.rows) || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey) return scene;
    const row = firstrunSettingsRow(frMemo(state.accountKey)), at = set.rows.findIndex(r => r && r.key === 'pc');
    const rows = at >= 0 ? [...set.rows.slice(0, at + 1), row, ...set.rows.slice(at + 1)] : [...set.rows, row];
    if (core.motifable(state)) rows.push(motifSettingsRow());
    if (core.exportable(state)) rows.push(exportSettingsRow());
    return { ...scene, settings: { ...set, rows } };
  }
  /* ── 「알림함」(docs/디자인/솔리오_알림함_20261202/README.md, 장면과 기록은 solio-inbox.mjs) ──
     지금 방 위에 겹쳐 서는 한 장이다. 뒤 방은 그대로 두고(todo.open · aside · prog를 건드리지 않는다) 화면이 보이지만 않게 가린다.
     memo: 이 PC에 계정마다 적은 기록. rows: 마지막으로 센 줄(누른 줄을 찾고, 닫을 때 읽은 것으로 적는다). at: 열 때 있던 방.
     resume: 알림함에서 설정을 열었다. 그 방을 닫으면 알림함으로 돌아온다. look: 그때 보일 설정 줄(화면이 그 줄까지 한 번 내린다) */
  const freshInbox = () => ({ account: null, memo: null, open: false, all: false, at: '', resume: false, look: null, rows: [] });
  let inboxLooks = 0;
  const inboxPlace = () => [core.prog, core.aside || '', core.todo.open ? 1 : 0].join('|');
  function inboxMemo(accountKey) {
    if (core.inbox.account !== accountKey) {
      // 계정이 바뀌어도 앞 계정에서 보고 있던 줄은 그 계정의 기록에 읽은 것으로 남긴다
      inboxShut();
      core.inbox = freshInbox();
      core.inbox.account = accountKey;
      const raw = readStorage(storage, INBOX_KEY + accountKey);
      core.inbox.memo = inboxMemoRead(raw, now());
      // 처음 켠 때(base)를 바로 적는다. 그래야 다음에 켰을 때 그사이 일어난 일이 새 알림이 된다
      if (!raw) writeStorage(storage, INBOX_KEY + accountKey, JSON.stringify(core.inbox.memo));
    }
    return core.inbox.memo;
  }
  function inboxSave(memo) {
    if (memo === core.inbox.memo || !core.inbox.account) return;
    core.inbox.memo = memo;
    writeStorage(storage, INBOX_KEY + core.inbox.account, JSON.stringify(memo));
  }
  /* 닫는다(그리지 않는다). 열려 있던 동안 선 줄을 읽은 것으로 적는다. 다른 방이나 공간, 계정으로 가는 길이 모두 부른다(설계 검토 1) */
  function inboxShut() {
    core.inbox.resume = false;
    if (!core.inbox.open) return false;
    core.inbox.open = false; core.inbox.all = false;
    inboxSave(inboxRead(core.inbox.memo, core.inbox.rows.map(r => r.key), now()));
    core.inbox.rows = core.inbox.rows.map(r => (r.fresh ? { ...r, fresh: false } : r));
    return true;
  }
  function inboxOpen() {
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey || core.busyAction !== null || core.talkAs || core.overlayAs) return false;
    if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; core.feedback.switch = ''; }
    core.todayNote = '';
    inboxMemo(state.accountKey);
    core.inbox.open = true; core.inbox.all = false; core.inbox.resume = false; core.inbox.at = inboxPlace();
    core.focus('inbox');
    core.render();
    return true;
  }
  /* 「돌아가기」 · Esc · 단추를 다시 누름. 뒤에 있던 방이 그대로 보이고 초점은 알림 단추로 간다 */
  function inboxBack() {
    if (!inboxShut()) return false;
    // 알림함은 더 보기의 줄에서 연다. 닫으면 초점은 그 줄로, 다른 자리에서 찾기로 열었으면 머리의 지금 탭으로 간다
    core.focus(core.prog === 'more' ? 'more-row:inbox' : 'place');
    core.render();
    return true;
  }
  /* 알림함의 장면. 닫혀 있어도 새 알림 수를 센다. 회원이 아니면 null이고 단추도 서지 않는다 */
  function inboxOf(state, scenes, programs, at, t, count = null) {
    if (!core.memberShown(state) || !state.accountKey) { if (core.inbox.account) { inboxShut(); core.inbox = freshInbox(); } return null; }
    const time = now(), res = key => (readApi[key] && core.reads[key].account === state.accountKey ? core.reads[key].result : null);
    let version = '';
    try { version = core.roomOptions.environment?.()?.version || ''; } catch { version = ''; }
    const facts = inboxFacts({ subs: core.sol.account === state.accountKey ? core.sol.snapshot : null, bizplan: res('bizplan'), backup: scenes.backup, backupRaw: res('backup'), office: res('office'), fin: todoMemo(state.accountKey).fin, version }, time);
    let memo = inboxStep(inboxMemo(state.accountKey), facts, time);
    // 사람이 모르는 길(원클릭 화면이 열려 그 방으로 데려감 따위)로 방이 바뀌었으면 알림함을 닫는다
    if (core.inbox.open && core.inbox.at !== inboxPlace()) { inboxSave(memo); inboxShut(); memo = core.inbox.memo; }
    const set = { queue: core.todoSeen.keys, cards: true, rooms: ['subs', 'bizplan', 'settings', ...programs.map(p => p.key), ...(typeof readApi.office?.collectSnapshot === 'function' ? ['collect'] : [])] };
    let rows = inboxRows({ memo, facts, ...set }, time);
    // 이미 눈앞에 있던 것은 새 알림이 아니다: 오늘의 줄로 서 있는 일, 찾은 것이 오늘에 줄로 서는 자료 모으기, 열려 있는 AI 심사와 AI 직원 방의 결과
    const front = core.clientMode() === 'app' && core.layerFor(state, 'app') === 'app' && !core.inbox.open && !core.aside && !core.switchOpen && !core.talkAs && !core.overlayAs && !core.isHidden(), seen = rows.filter(r => r.card).map(r => r.key);
    const look = front && !core.todo.open ? { oneclick: r => r.key.startsWith('task:') && r.act?.room === 'collect', office: r => r.key.startsWith('task:') && r.act?.room === 'office', bizplan: r => r.key.startsWith('biz:') || r.key.startsWith('bizfail:'), more: r => core.officeSeen(state.accountKey, r, time) }[at] : null;
    if (look) seen.push(...rows.filter(r => r.fresh && look(r)).map(r => r.key));
    const read = inboxRead(memo, seen, time);
    if (read !== memo) { memo = read; rows = inboxRows({ memo, facts, ...set }, time); }
    inboxSave(memo);
    core.inbox.rows = rows;
    return { ...(core.aside === 'settings' && core.inbox.look ? { look: core.inbox.look } : {}), ...inboxScene({ rows, open: core.inbox.open, all: core.inbox.all, todo: count ?? (t?.count || 0), load: core.todoSeen.load, names: inboxNames(core.todoSeen.load) }) };
  }
  /* 알림함의 「할 일 보기」: 오늘을 열고 그 줄을 고른다. 견적 문의면 문의 묶음에서 그 문의를 펼친다. 줄이 이미 빠졌으면 첫 줄이다(한 목록 설계 3-7) */
  function openTodoCard(key) {
    const id = 'queue:' + safeKey(key), reply = String(key).startsWith('quote:');
    core.listCtl.select(reply ? 'queue:replies' : id, reply ? id : null);
    core.deckCtl.pick(reply ? 'queue:replies' : id);
    return core.roomGo('oneclick');
  }
  /* openRow: 그 줄을 펼친 채 연다(콕핏 「최신 유지」에서 업데이트 줄, 2026-12-06) */
  function inboxSettings(key, { openRow = false } = {}) {
    core.openAside('settings', { back: { key, act: '' }, row: openRow ? key : null });
    if (core.aside !== 'settings') return false;
    core.inbox.look = { key, seq: ++inboxLooks };
    core.render();
    return true;
  }
  function inboxGo(row) {
    const a = row?.act;
    if (!a) return false;
    if (a.todo) return openTodoCard(a.todo);
    if (a.room === 'bizplan') return core.openBizplan();
    if (a.room === 'settings') return inboxSettings('update', { openRow: true });
    if (a.room === 'collect') return core.openCollect();
    if (!core.roomGo(a.room, { keepFocus: a.room === 'office' })) return false;
    // 맡긴 일이면 사무실이 그 일의 부서 대화를 고르고 그 말로 간다(카드의 「사무실에서 보기」와 같다)
    if (a.room === 'office') { core.focus('office-head'); if (a.task) void core.office.handle({ act: 'chat-task', arg: a.task }); core.render(); }
    return true;
  }
  function inboxAct(arg) {
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state)) return false;
    if (arg === 'toggle') return core.inbox.open ? inboxBack() : inboxOpen();
    if (!core.inbox.open) return false;
    if (arg === 'close') return inboxBack();
    if (arg === 'more') { core.inbox.all = true; core.render(); return true; }
    if (arg === 'reload') { todoReload(); return true; }
    // 「배너와 조용한 시간 설정」: 설정 방의 「알림」 줄을 펴서 연다. 닫으면 알림함으로 돌아온다
    if (arg === 'settings') { core.inbox.resume = inboxSettings('notice'); return core.inbox.resume; }
    return arg.startsWith('row:') ? inboxGo(core.inbox.rows.find(r => r.key === arg.slice(4))) : false;
  }
  function todoReload() { core.feats.retry = true; core.syncRead('office', { again: true }); core.featsSettle(); core.syncRead('backup', { again: true }); core.syncRead('bizplan', { again: true }); void core.reread(); core.render(); }
  /* ── 오늘 한 목록의 동작(한 목록 설계 3-5) ──
     일감: 줄의 열쇠 하나에 대해 그 방이 이미 가진 길을 부르고, 결과는 조정기가 그 줄에 남긴다. 끝냄(mark)은 조정기가 장부와 함께 적으므로 여기 오지 않는다.
     still은 누를 때의 계정이 그대로인지다. 다르면 답을 버린다 */
  function queueAct(key, actId, still) {
    const state = core.machine.read();
    const item = todoLive(state, core.readScenes(state))?.queue.find(i => i.key === key);
    const a = item?.acts.find(x => x.id === actId);
    if (!item || !a) return { stale: true };
    if (todoCalls.has(key)) return { ok: true };
    const run = a.run || {};
    if (a.kind === 'mail') {
      todoCalls.add(key);
      return Promise.resolve().then(() => (readApi.office?.taskAction && run.task ? readApi.office.taskAction(run.task.id, run.task.kind) : { ok: false })).catch(() => ({ ok: false })).then(async res => {
        todoCalls.delete(key);
        if (!still()) return { stale: true };
        const opened = !!res && res.ok !== false, whole = opened && res.body !== false;
        let copied = false;
        if (!whole && run.copy) { try { copied = (await view.copyText?.(run.copy)) === true; } catch { copied = false; } }
        if (whole) return { ok: true, copied: true, note: item.mailed || '' };
        if (opened) return { ok: true, copied: true, note: copied ? MAIL_NOTE.headCopied : MAIL_NOTE.head };
        return copied ? { ok: true, copied: true, note: MAIL_NOTE.copied } : { ok: false, note: MAIL_NOTE.fail };
      });
    }
    if (a.kind === 'copy') {
      return Promise.resolve(view.copyText?.(run.copy)).catch(() => false).then(ok => (ok ? { ok: true, copied: true, note: item.copied || '' } : { ok: false, note: '복사하지 못했습니다. AI 직원에서 답을 열어 복사해 주세요.' }));
    }
    if (a.kind === 'go') {
      const went = run.aside ? (core.openAside(run.aside), core.aside === run.aside) : run.prog ? core.showProgram(run.prog) : run.bizplan ? core.openBizplan({ line: run.bizplan.open }) : run.collect ? core.openCollect() : false;
      if (!went) return { ok: false, note: '그 방을 지금 열 수 없습니다. 잠시 뒤 다시 눌러 주세요.' };
      core.todo.pressed.set(key, listPressed(item));
      if (run.prog && run.officeTask) { core.focus('office-head'); void core.office.handle({ act: 'chat-task', arg: run.officeTask }); core.render(); }
      else if (run.prog && run.office) { void core.office.handle(run.office); core.render(); }
      else if (run.prog) { core.focus('office-head'); core.render(); }
      return { ok: true };
    }
    if (run.firstrun === 'plan-none') {
      const memo = frMemo(state.accountKey);
      if (memo) { core.fr.memo = { ...memo, plan: 'none' }; writeStorage(storage, FIRSTRUN_KEY + state.accountKey, JSON.stringify(core.fr.memo)); }
      core.todo.pressed.delete(key);
      return { ok: true, gone: true, pass: true, say: '계획서 없이 시작합니다. 나중에 내 가게의 AI 심사에서 넣을 수 있습니다.' };
    }
    let call = null, startAsk = null;
    if (run.task) call = Promise.resolve().then(() => (readApi.office?.taskAction ? readApi.office.taskAction(run.task.id, run.task.kind) : { ok: false }));
    else if (run.office) call = core.office.handle(run.office);
    else if (run.backup) {
      // 시작을 누른 표시를 든다. 본체가 방 안에 첫 화면을 열면 그 방으로 데려간다(followBackupStart)
      if (run.backup[0] === 'backup-start') startAsk = core.backupStartAsk = { account: state.accountKey, at: now(), seq: null };
      call = core.backupAction(run.backup[0], run.backup[1], { anywhere: true }) || Promise.resolve({ ok: false });
    }
    if (call === null) return { ok: false };
    todoCalls.add(key);
    core.todo.pressed.set(key, listPressed(item));
    return Promise.resolve(call).catch(() => ({ ok: false })).then(res => {
      todoCalls.delete(key);
      if (startAsk && startAsk === core.backupStartAsk) { if (!res || res.ok === false) core.backupStartAsk = null; else startAsk.seq = core.reads.backup.seq; }
      if (!still()) return { stale: true };
      if (run.office || run.task) core.syncRead('office', { again: true });
      if (res && res.ok === false) { core.todo.pressed.delete(key); return { ok: false, note: a.kind === 'open' ? '창을 열지 못했습니다. 그 방에서 확인해 주세요.' : '여기서 끝내지 못했습니다. 그 방에서 확인해 주세요.' }; }
      // 방 안 화면이 열렸을 때 백업 방으로 가는 일은 backupAction만 한다
      return { ok: true, note: a.kind === 'open' ? item.wait || '' : '' };
    });
  }
  /* 일감을 끝냈거나 되돌렸다. 조정기가 장부를 먼저 적고 부르므로 그 카드는 아직 줄에 있다(한 목록 설계 3-4). 끝낸 일 칸에도 한 줄을 남기거나 거둔다 */
  function listQueueDone(key, on) {
    const state = core.machine.read();
    if (!core.memberShown(state) || !state.accountKey) return { saved: false };
    const memo = todoMemo(state.accountKey), fin = Array.isArray(memo.fin) ? memo.fin : [];
    if (on) {
      core.todo.pressed.delete(key);
      const card = todoLive(state, core.readScenes(state))?.queue.find(i => i.key === key), at = now();
      core.todo.memo = { ...memo, done: { ...memo.done, [key]: at }, fin: card?.done ? [...fin, { key, at, where: card.where || '', say: card.done }] : fin };
    } else {
      const done = { ...memo.done }, i = fin.map(f => f?.key).lastIndexOf(key);
      delete done[key];
      core.todo.memo = { ...memo, done, fin: i < 0 ? fin : fin.filter((_, j) => j !== i) };
    }
    return { saved: todoSave() };
  }
  /* 가게 업무 줄의 동작. 답의 새 판으로 목록을 다시 짓는다. 고르기 창에서 취소했으면 아무 일도 없었던 것이다 */
  const OPS_NOTE = Object.freeze({
    fail: '적지 못했습니다. 가게 업무를 열어 확인해 주세요.',
    empty: '읽을 자료가 없는 폴더입니다. 「새 폴더 만들기」를 누르면 바로 적을 수 있는 양식을 만들어 드립니다.',
    stale: '그사이 자료가 바뀌어 다시 읽었습니다. 확인하고 다시 눌러 주세요.',
    open: '가게 업무를 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
    estimate: '견적 비서를 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
    copied: '초안을 복사했습니다. 붙여 넣어 보내 주세요.',
    copyFail: '복사하지 못했습니다. 가게 업무에서 초안을 열어 복사해 주세요.',
  });
  /* 오늘 목록의 돈 줄(solio-today-money.mjs). 적는 일은 본체의 매출 장부가 누를 때 본 값과 지금 장부를 다시 견준 뒤에만 한다.
     답에는 새로 읽은 요약이 들어 있어 그것으로 줄을 다시 세운다 */
  const MONEY_NOTE = Object.freeze({
    open: '매출 관리를 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
    fail: '매출 장부에 적지 못했습니다. 매출 관리에서 확인해 주세요.',
    packFail: '파일을 만들지 못했습니다. 저장 공간을 확인하고 다시 눌러 주세요.',
    copied: '글을 복사했습니다. 붙여 넣어 보내 주세요.',
    copyFail: '복사하지 못했습니다. 글을 직접 골라 복사해 주세요.',
    packed: '파일 둘을 만들고 폴더를 열었습니다. 메일에 붙여 보내 주세요.',
    packedShut: '파일 둘을 「{name}」 폴더에 만들었지만 폴더를 열지 못했습니다. 매출 관리의 「입력 폴더 열기」로 여는 폴더 옆, 「내보내기」 폴더 안에 있습니다.',
  });
  function moneyListAct(m, still) {
    if (m.open) return view.openRevenue?.() === true ? { ok: true } : { ok: false, note: MONEY_NOTE.open };
    if (m.copy) return Promise.resolve(view.copyText?.(m.copy)).catch(() => false).then(ok => (ok ? { ok: true, copied: true, note: MONEY_NOTE.copied } : { ok: false, note: MONEY_NOTE.copyFail }));
    const { row: _row, say, ...input } = m, account = core.extraAccount();
    if (!core.moneyApi || !account || !input.do) return { ok: false, note: MONEY_NOTE.fail };
    return Promise.resolve().then(() => core.moneyApi.snapshot(account, input)).catch(() => null).then(r => {
      if (!still()) return { stale: true };
      if (r?.ok !== true) { void core.extraRead('money'); return { ok: false, note: r?.code === 'INVALID' && typeof r.message === 'string' ? r.message : input.do === 'packVat' ? MONEY_NOTE.packFail : MONEY_NOTE.fail }; }
      // 먼저 시작한 읽기가 늦게 와도 이 답을 덮지 못하게 세대를 올린다
      const x = core.extra.money;
      // 적기는 했는데 다시 읽지 못했으면(again) 줄은 다시 읽은 뒤에 맞춘다
      if (r.again === true) void core.extraRead('money');
      else { x.seq += 1; x.account = account; x.snap = r; x.got = 'ok'; }
      if (input.do === 'packVat') return { ok: true, next: 'copy', note: r.opened ? MONEY_NOTE.packed : MONEY_NOTE.packedShut.replace('{name}', typeof r.packed === 'string' && r.packed ? r.packed : '부가세') };
      return { ok: true, say: say || '', undo: r.undo ? { money: r.undo } : null, gone: r.again !== true && (input.do === 'sort' ? r.receipts?.month !== input.month : input.do === 'taxKind' && !r.vat) };
    });
  }
  function opsListAct(o, still) {
    if (o.reply) return core.replyCtl.act(o, still);
    // 기다리는 사이 다시 고르셨으면(null) 뒤에 고르신 것이 말한다
    if (o.catch) return core.copyTurn.set(true).then(ok => (ok === null ? { stale: true } : ok ? { ok: true, gone: true, say: COPY_SAY.on } : { ok: false, note: OPS_NOTE.fail }));
    if (o.work) return core.workListAct(o, still);
    if (o.money) return moneyListAct(o.money, still);
    if (o.panel) return core.openWork(o.open || { tab: 'data', id: 'card:' + o.id }) ? { ok: true } : { ok: false, note: OPS_NOTE.open };
    if (o.estimate) {
      return Promise.resolve(core.estimateHere()).then(ok => (ok ? { ok: true } : { ok: false, note: OPS_NOTE.estimate }));
    }
    if (o.copy) {
      const draft = (Array.isArray(core.opsData?.cards) ? core.opsData.cards : []).find(c => c && c.id === o.id)?.draft;
      if (typeof draft !== 'string' || !draft) return { stale: true };
      return Promise.resolve(view.copyText?.(draft)).catch(() => false).then(ok => (ok ? { ok: true, copied: true, note: OPS_NOTE.copied } : { ok: false, note: OPS_NOTE.copyFail }));
    }
    const api = core.getOpsApi(), action = o.choose ? 'choose' : o.make ? 'export' : o.connect ? 'connect' : o.create ? 'setup' : '';
    if (!action || !api || typeof api.run !== 'function' || !core.opsAllowed() || typeof core.opsData?.revision !== 'string') return { ok: false, note: OPS_NOTE.fail };
    const input = revision => ({ action, revision, ...(o.choose ? { id: o.id, choice: o.choose } : o.make ? { id: o.id } : {}) });
    // 메일함을 읽는 동의와 폴더 연결은 보신 판 그대로일 때만 한다. 그사이 메일함이 달라졌을 수 있다
    const asked = (o.choose || o.make) && !/^(?:order|web)-/.test(o.id) ? core.opsAsk(o.id, input, still) : Promise.resolve().then(() => api.run(input(core.opsData.revision))).catch(() => null);
    return asked.then(res => {
      if (!still()) return { stale: true };
      if (res?.ok === true && res.data && typeof res.data === 'object') {
        // 먼저 시작한 읽기가 늦게 와도 이 답을 덮지 못하게 세대를 올린다
        core.opsGen += 1; core.opsData = res.data; core.opsStatus = 'ready';
        // 파일 저장은 줄을 끝내지 않는다. 본체가 말한 저장한 폴더 이름을 그 줄의 결과로 보인다
        if (o.make) return { ok: true, note: typeof res.data.message === 'string' && res.data.message ? res.data.message : '자료를 저장했습니다.' };
        // 메일 문의를 먼저 읽어 두는 일은 켜졌을 때만 끝난 것이다. 이은 메일함이 없으면 본체가 잇는 화면을 열고 그 말을 준다
        if (o.mail) { const say = typeof res.data.message === 'string' ? res.data.message : ''; return res.data.mail?.on === true ? { ok: true, gone: true, say } : { ok: true, note: say }; }
        // 새 폴더는 본체가 빈 양식을 만들고 다음 일(시트에 적고 저장한 뒤 다시 읽기)을 답에 싣는다. 그 글을 알림으로 쓴다(Fable 화면 검수 F3)
        if (o.create && typeof res.data.message === 'string' && res.data.message) return { ok: true, gone: true, say: res.data.message };
        return o.choose ? { ok: true, say: '가게 업무에 적었습니다.' } : { ok: true, gone: true, say: '업무 폴더를 연결했습니다.' };
      }
      if (res?.code === 'CANCELLED') return { stale: true };
      if (res?.code === 'STALE') { if (!res.reread) core.requestOpsSnapshot(true); return { ok: false, note: OPS_NOTE.stale }; }
      // 까닭은 본체가 안다. 가게 업무 방처럼 그 글을 그대로 보이고, 빈 폴더를 골랐을 때만 이 줄의 단추로 다음 일을 일러 준다
      const why = typeof res?.message === 'string' ? res.message.trim() : '';
      return { ok: false, note: o.connect && res?.code === 'EMPTY' ? OPS_NOTE.empty : why || OPS_NOTE.fail };
    });
  }
  /* 오늘 목록 공고 줄의 「원문 열기」(한 목록 설계 3-3 ④). 번호 둘만 보내고, 본체가 기록의 주소를 출처 목록의 도메인인지 본 뒤 기본 브라우저로 연다(notice-link.cjs).
     열었으면 그 공고 판에 본 표시를 보낸다(3-4). 공고가 바뀌어 찾지 못했으면 공고 판을 다시 읽는다 */
  function collectSourceAct(args, still) {
    const api = readApi.office;
    if (typeof api?.featureAction !== 'function') return { ok: false, note: COLLECT_TEXT.sourceFailed };
    return Promise.resolve().then(() => api.featureAction(CONTESTS_FEATURE, SOLIO_SEAT, 'open', args)).catch(() => null).then(res => {
      if (!still()) return { stale: true };
      if (res?.ok === true) {
        void Promise.resolve().then(() => api.featureAction(CONTESTS_FEATURE, SOLIO_SEAT, 'seen', { readId: args.readId })).catch(() => null);
        return { ok: true, note: COLLECT_TEXT.sourceOpened };
      }
      if (res?.code === 'NOT_FOUND') void core.deskRead({ again: true });
      return { ok: false, note: collectSourceSay(res) };
    });
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    todoMemo, todoSave, readLost, todoLive, todoScene, frMemo, firstrunDue, firstrunLeave, firstrunShow, firstrunPlan, firstrunAct,
    firstrunReopen, firstrunClose, withFirstrunRow, inboxShut, inboxOpen, inboxBack, inboxOf, inboxSettings, inboxAct, todoReload, queueAct,
    listQueueDone, opsListAct, collectSourceAct, OPS_NOTE,
  });

  // 다리를 잇고 하위 화면이나 조종기를 세우는 문장. 모든 조각의 이름이 실린 뒤 원래 차례로 돈다
  return function init() {
    core.todo = freshTodo();
    // 사무실 기능 판(오픈소스 조사관)은 사무실 이름으로 센다. 끝 카드와 알림함이 기능 판을 읽는 중이나 못 읽었을 때 「다 끝냈습니다」라고 하지 않게(Fable F1)
    core.TODO_ROOM = Object.freeze({ office: 'AI 직원', subs: '구독', backup: '업무 백업', bizplan: 'AI 심사', ...Object.fromEntries(core.FEATURE_TODO.map(f => [f.feature, 'AI 직원'])) });
    core.fr = freshFirstrun();
    core.inbox = freshInbox();
  };
}
