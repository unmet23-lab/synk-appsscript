// 솔리오 첫 화면과 프로그램 자료 읽기, 계정 다시 확인, 1분 시계.
// 조립: ../orb-face.mjs
import { solioTodayNeedsReread } from '../solio-today.mjs';
import { SETUP_FIRST, SHOP, SOLIO_SEAT } from '../solio-places.mjs';
import { DESIGN_AXIS_PROGS } from '../solio-oneclick-hub.mjs';
import { READ_PROGRAMS, READ_KEYS, BACKUP_START_FOLLOW, ORB_TIMING, SIX_HOURS } from './constants.mjs';

export function installReads(core) {
  const { options, setTimer, clearTimer, setTick, clearTick, now, subs, readApi } = core;

  /* ── 솔리오 첫 화면의 자료(설계 8절) ── */
  function startSolio({ arriving = false } = {}) {
    const state = core.machine.read();
    // 누구의 자료인지는 회원 판정과 같은 기준이다(다시 검수). 읽는 때는 본체의 관문을 따른다(아래)
    const account = core.memberShown(state) ? state.accountKey : null;
    if (core.sol.account !== account) { stopSolio(); core.sol.account = account; }
    syncReads();
    // 구가 들어가는 동안 사무실 판 읽기가 먼저 끝나 시작한 부서 판 읽기(답장 초안, 조사관 소식)는 바로 위 stopSolio가 지운다.
    // 오늘은 첫 화면부터 그 판을 쓰므로, 이 계정의 사무실 판이 이미 있으면 곧바로 다시 읽는다(같은 판을 이미 읽었으면 deskRead가 그대로 둔다)
    if (account && core.space === 'solio' && (core.prog === 'oneclick' || core.todo.open) && core.reads.office.account === account && core.reads.office.result) void core.deskRead();
    // 원클릭 콕핏 01 · 04 줄이 처음부터 실제 상태를 보이게 PC 진단 · PC 사양 · 업데이트 판을 회원마다 한 번 가볍게 읽어 둔다
    if (account && core.pcAuditState.account !== account) { void core.readPcAudit(); core.rooms.warmCockpit?.(); }
    // 점검실 03 · 04 줄과 사무실 03 줄이 처음부터 실제 상태를 보이게 가벼운 판(메모리 판)을 회원마다 한 번 읽어 둔다. 무거운 점검은 누를 때만 돈다
    if (account && core.extra.inspect.account !== account) for (const k of ['inspect', 'std', 'card', 'billing', 'canon', 'collect', 'money', 'bots', 'calls']) void core.extraRead(k);
    if (!subs || !account) { core.render(); return; }
    if (!core.sol.unsubscribe && typeof subs.onChanged === 'function') {
      try {
        const off = subs.onChanged(snap => {
          if (core.disposed || core.sol.account !== core.machine.read().accountKey || !snap || snap.ok === false) return;
          acceptSnapshot(snap);
          // 옛 구독 판이나 뒤의 확인으로 새 값이 들어오면 앞의 실패 표시와 기다림을 지운다(검수 A7)
          core.sol.error = null;
          core.sol.authChecks = 0;
          if (core.sol.rereadFailed) {
            const at = core.sol.snapshot?.check?.at;
            if (at && now() - at <= SIX_HOURS) core.sol.rereadFailed = false;
          }
          core.render();
        });
        core.sol.unsubscribe = typeof off === 'function' ? off : null;
      } catch { core.sol.unsubscribe = null; }
    }
    // 토큰 갱신이나 오류 중에는 읽지 않고 기다린다. 읽으면 본체가 SIGN_IN_REQUIRED로 거절하고, 그 값이 손님 문장이 됐다(다시 검수 -c).
    // 솔리오에 새로 도착했으면 앞의 읽기 실패가 있어도 한 번 더 읽는다(전과 같다)
    // 갱신 중에 다시 도착해 읽기를 미루면 앞의 읽기 실패를 지운다. 남겨 두면 signed-in이 돌아와도 다시 읽지 않는다(다시 검수 -d)
    if (arriving && !core.solioReadable(state) && !core.sol.snapshot && core.sol.error && core.sol.error !== 'SIGN_IN_REQUIRED') core.sol.error = null;
    // 읽지 않을 때도 한 장 그린다. 기다림 문장과 조용한 다시 확인(syncAuthRecheck)이 그리기에서 정해진다
    if (!solioNeedsRead(state, { arriving })) { core.render(); return; }
    if (core.sol.error) core.sol.error = null;
    void loadSolio();
  }
  /* 솔리오 자료를 지금 읽어야 하는가. 들어와 있고, 솔리오에 있고, 회원으로 보이고, 본체가 읽어 줄 때(signed-in)이고, 그 계정의 자료를 맡았고,
   * 자료가 없고, 읽는 중도 예약된 다시 읽기도 없고, 남은 오류가 없거나 본체의 거절뿐일 때다. 깃발을 켜고 끄지 않고 이 물음 하나를
   * 인증 알림 끝과 솔리오 도착에서 계산한다(설계 검토 3차 권고 · P3-1) */
  function solioNeedsRead(state, { arriving = false } = {}) {
    if (state.phase !== 'entered' || core.space !== 'solio' || !core.memberShown(state) || !core.solioReadable(state)) return false;
    if (!subs || core.sol.account !== state.accountKey || core.sol.snapshot || core.sol.loading || core.sol.timer !== null) return false;
    return arriving || !core.sol.error || core.sol.error === 'SIGN_IN_REQUIRED';
  }
  function stopSolio() {
    // 계정이 바뀌거나 로그아웃하면 방의 상태(두 번 누르기, 열린 묶음, 남긴 글)도 모두 지운다
    core.rooms.reset();
    // 방이 열린 채 계정이 정해지면(솔리오에서 방을 연 뒤 계정 열쇠가 늦게 오는 때) 그 방을 새로 열어 다시 읽는다. 빈 방으로 남기지 않는다(검수)
    if (core.aside && !core.disposed) core.rooms.open(core.aside);
    // 원클릭 「한 번에 점검」과 PC 진단 판도 앞 계정의 것을 버린다
    core.sweepStop();
    core.officeLast = 'office-oneclick'; core.statusLast = '';
    // 내 AI 세팅의 직전 방도 앞 계정의 것이다. 그 안에서 계정이 바뀌면 새 계정은 사업계획서 정본에서 시작한다
    core.designLast = SETUP_FIRST; core.roomFrom = 'oneclick'; core.moreRow = ''; core.designFocus = null; core.shopReset();
    if (DESIGN_AXIS_PROGS.includes(core.prog)) core.prog = SETUP_FIRST;
    core.bizFrom = 'oneclick';
    // 점검실 · 사무실 원클릭이 더 읽은 판(AI 도구와 PC 위생, 솔리오 표준의 기능, 명세 대조, 결제 비서, 부서 기능)도 앞 계정의 것을 버린다
    core.extraReset();
    core.deskReset();
    core.pcAuditState.seq += 1; core.pcAuditState.snap = null; core.pcAuditState.account = undefined;
    core.sol.seq += 1;
    // 솔리오 회차. 읽기마다 오르는 seq와 달리 로그아웃 · 계정 바뀜으로 솔리오를 닫을 때만 오른다(0.4.95 원천 후보 검수 D3)
    core.sol.run += 1;
    // 앞 계정의 구독 다시 확인 약속도 버린다. 한 번에 점검의 03이 그 약속을 기다리고 새 계정을 확인하지 않는 일을 막는다(GPT 4차 검수 GA1)
    core.solCheckWait = null;
    if (core.sol.timer !== null) { clearTimer(core.sol.timer); core.sol.timer = null; }
    if (core.sol.authTimer !== null) { clearTimer(core.sol.authTimer); core.sol.authTimer = null; }
    try { core.sol.unsubscribe?.(); } catch { /* 무시 */ }
    Object.assign(core.sol, { account: undefined, snapshot: null, error: null, checking: false, rereadFailed: false, autoDone: false, busyRetried: false, authRetried: false, loading: false, rereadAfterAuth: false, authChecking: false, authChecks: 0, unsubscribe: null, diagMemo: null, briefCache: null });
    // 내 가게 판이 서 있으면 새 계정의 정보를 다시 읽는다. 앞 계정의 읽기 상태를 모두 지운 뒤라 새 읽기가 버려지지 않는다(카본 판 2 B1)
    if (core.prog === SHOP) core.shopRead();
  }
  /* ── 솔리오 「방문자 분석」과 「계정 건강」의 자료(사이트방문 설계 6절, 계정건강 PC앱_구현설계 10절) ── */
  // 「다시 불러오기」 표시는 사무실 판과 기능 판 읽기가 모두 멎으면 내린다. 어느 답으로 끝났든(답 없음 · 거절 · 새 판 아님) 같다(Fable r4 FA1)
  function featsSettle() { if (!core.feats.loading && !core.reads.office.loading) core.feats.retry = false; }
  function featsReset() { core.feats.seq += 1; Object.assign(core.feats, { account: undefined, from: null, loading: false, list: [], failed: new Set(), wanted: new Map(), retry: false, done: false }); }
  // 기능 카드의 부서가 지금 판에서 줄이 서지 않으면(부서가 없어지거나 이름이 바뀜) 그 카드가 빠진 것은 손님이 끝낸 일이 아니다(Fable FA2)
  function featDeptGone(src, key) {
    const ids = core.FEATURE_TODO.some(f => f.feature === src) ? core.feats.wanted.get(src) : null;
    return !!ids && ![...ids].some(id => String(key).startsWith(src + ':' + id + ':'));
  }
  /* 기능 줄이 서는 부서와 기능. 사무실 방의 부서 줄과 같은 조건이다: 이름이 붙는 부서(attaches)이거나 한 번 쓴 부서(tasking.used의 「기능/부서」) */
  function featureWants(res) {
    if (!res || res.ok === false || res.available !== true || !Array.isArray(res.tasking?.tasks)) return [];
    const used = new Set(Array.isArray(res.tasking.used) ? res.tasking.used.filter(x => typeof x === 'string') : []);
    const depts = (Array.isArray(res.departments) ? res.departments : []).filter(d => d && typeof d.id === 'string' && d.id !== SOLIO_SEAT);
    // 솔리오가 정본으로 모은 자리의 새 결과도 할 일 카드로 선다(collectTodoItems). 그 자리에 판이 생긴 뒤에만 실제 부서 뒤에 읽는다(메뉴 정리 2단계 3-8절)
    const seat = core.FEATURE_TODO.filter(f => used.has(f.feature + '/' + SOLIO_SEAT)).map(f => ({ f, id: SOLIO_SEAT }));
    return [...depts.flatMap(d => core.FEATURE_TODO.filter(f => f.attaches(d) || used.has(f.feature + '/' + d.id)).map(f => ({ f, id: d.id }))), ...seat];
  }
  /* 새 사무실 판이 오면 그 판의 기능 판을 다시 읽는다. 읽는 동안 판이 또 오면 끝난 뒤 한 번 더 읽고, 늦게 온 답은 그 계정의 그 회차일 때만 받는다 */
  function syncFeatures() {
    const r = core.reads.office, account = r.account, res = r.result;
    if (core.feats.account !== account) { featsReset(); core.feats.account = account; }
    if (!account || !res || core.feats.loading) return;
    // 「다시 불러오기」로 읽은 사무실 판이 새 판이 아니거나 못 읽었으면 다시 읽기가 끝난 것이다
    if (res === core.feats.from) { featsSettle(); return; }
    // 사무실 판 읽기가 실패했으면 앞에 읽은 기능 판을 그대로 둔다. 비우면 카드가 빠져 끝낸 일로 잘못 센다(카본 A1)
    if (res.ok === false) { featsSettle(); return; }
    const api = readApi.office, wants = typeof api?.featureSnapshot === 'function' ? featureWants(res) : [];
    core.feats.from = res;
    core.feats.wanted = new Map();
    for (const w of wants) core.feats.wanted.set(w.f.feature, (core.feats.wanted.get(w.f.feature) || new Set()).add(w.id));
    if (!wants.length) { core.feats.done = true; core.feats.retry = false; if (core.feats.list.length || core.feats.failed.size) { core.feats.list = []; core.feats.failed = new Set(); core.render(); } return; }
    const my = ++core.feats.seq;
    core.feats.loading = true;
    void Promise.all(wants.map(w => Promise.resolve().then(() => api.featureSnapshot(w.f.feature, w.id)).catch(() => null).then(snap => ({ ...w, snap }))))
      .then(got => {
        if (core.disposed || my !== core.feats.seq) return;
        core.feats.loading = false;
        const ok = g => !!g.snap && typeof g.snap === 'object' && g.snap.ok !== false;
        // 다시 읽다 실패한 기능 판은 앞에 읽은 판을 그대로 둔다(사무실 판 읽기와 같은 규칙). 카드가 떴다 사라지지 않게(Fable F1)
        const prev = core.feats.list;
        core.feats.list = got.map(g => (ok(g) ? g : prev.find(p => p.f === g.f && p.id === g.id))).filter(Boolean);
        core.feats.failed = new Set(got.filter(g => !ok(g)).map(g => g.f.feature));
        core.feats.done = true;
        const again = core.reads.office.account === account && core.reads.office.result !== core.feats.from;
        if (again) syncFeatures(); else featsSettle();
        core.render();
      });
  }
  function stopRead(key) {
    const r = core.reads[key];
    r.seq += 1;
    if (r.timer !== null) clearTimer(r.timer);
    Object.assign(r, { account: undefined, result: null, loading: false, forceFeed: false, done: false, retried: false, timer: null, again: false, againAnywhere: false });
    // 그 방이 이 계정에서 사라지면 솔리오의 첫 화면(원클릭 콕핏)으로 돌아간다(2026-12-06 2축)
    if (core.prog === key) core.prog = 'oneclick';
    if (key === 'backup') { core.settingsBackupInstall = null; core.settingsBackupFeedWait = null; }
    if (key === 'bizplan') core.bizFocus = null;
    // 사무실 방의 화면 상태(쓰던 이름, 열어 둔 묶음, 늦게 올 답)도 앞 계정의 것을 남기지 않는다
    if (key === 'office') { core.office.reset(); featsReset(); }
    // 시스템 건강의 확인 중인 되돌리기와 알림 줄도 앞 계정의 것을 남기지 않는다(도는 동작의 늦은 답은 계정을 보고 버린다)
    if (key === 'rsi') core.rsiResetUi();
  }
  function stopReads() { for (const key of READ_KEYS) stopRead(key); }
  function syncReads(opts) { for (const key of READ_KEYS) syncRead(key, opts); }
  /* 지금 회원의 요약을 읽는다. 솔리오를 열 때 한 번 읽고, again이면 그 프로그램을 열 때 다시 읽는다.
   * 본체는 로그인한 회원에게만 답하고, 볼 계정이 아니면 available:false로 답한다. 방문자 분석은 그때 이 계정을 대기 목록에 남기고(site-visits.cjs),
   * 계정 건강도 그 목록으로 볼 계정을 정한다. 그래서 솔리오를 열 때 방문자 분석을 묻는 호출은 계정 건강과 상관없이 그대로 둔다(계정건강 설계 7절의 전제) */
  /* anywhere: 솔리오 밖에서 연 「이 PC에 맞춘 것」 · 설정 방도 원클릭 · 사무실을 볼 계정인지 알게 한 번 읽는다(Fable 다시 검수 FA2) */
  function syncRead(key, { again = false, anywhere = false, force = false, forceFeed = false } = {}) {
    const r = core.reads[key], api = readApi[key];
    const state = core.machine.read();
    const account = core.memberShown(state) && state.accountKey ? state.accountKey : null;
    if (r.account !== account) { stopRead(key); r.account = account; }
    // 읽는 중에 다시 읽기 부탁이 오면 표시만 남기고, 그 읽기가 끝난 뒤 한 번 더 읽는다(백업 방에서 누른 직후의 다시 읽기가 주기 읽기에 묻히지 않게, Fable 최종 검수 F5)
    if (!force) { if (r.loading && again && anywhere) r.againAnywhere = true; if (r.loading && again) { r.again = true; return; } }
    if (!api || !account || state.phase !== 'entered' || (core.space !== 'solio' && !anywhere) || !core.solioReadable(state) || (r.loading && !force)) return Promise.resolve(null);
    if (r.done && !again && !force) return Promise.resolve(r.result);
    const wantForceFeed = key === 'backup' && (forceFeed === true || (r.loading && r.forceFeed === true));
    const my = ++r.seq;
    r.loading = true;
    r.forceFeed = wantForceFeed;
    r.again = false;
    r.againAnywhere = false;
    if (wantForceFeed) core.render();
    let pending;
    try { pending = Promise.resolve(wantForceFeed ? api.snapshot({ forceFeed: true }) : api.snapshot()); } catch { pending = Promise.resolve(null); }
    return pending.catch(() => null).then(res => {
      if (my === r.seq) { r.loading = false; r.forceFeed = false; if (r.again) { const any = Boolean(r.againAnywhere); r.again = false; r.againAnywhere = false; setTimer(() => { if (!core.disposed) syncRead(key, { again: true, anywhere: any }); }, 0); } }
      // 늦게 온 답은 그 계정이 지금도 같은 회차일 때만 받는다. 로그아웃 뒤 같은 계정으로 다시 들어와도 앞 회차의 답은 버린다
      if (core.disposed || my !== r.seq || r.account !== account || core.machine.read().accountKey !== account) return null;
      r.done = true;
      // 갱신 중이라 본체가 거절한 답은 「볼 수 없음」이 아니다. 앞에 받은 답을 그대로 두고, 받은 답이 없으면 읽을 수 있게 된 뒤 한 번 더 읽는다.
      // 기다리는 동안 이미 읽을 수 있게 되었으면(그때 온 알림은 읽는 중이라 막혔다) 1초쯤 뒤 한 번 더 읽는다(0.4.97 검수 A2).
      // 읽기가 예외로 끝났으면(답 없음) 앞에 받은 답을 지우지 않는다. 줄이 떴다 사라지지 않게 한다(0.4.97 검수 A1).
      // 받은 답이 없으면 읽은 것으로 치지 않는다. 다음 알림이나 솔리오에 다시 올 때 읽고, 1초쯤 뒤 한 번은 스스로 다시 읽는다(0.4.97 최종 검수 F3)
      if (!res || typeof res !== 'object' || (res.ok === false && res.code === 'SIGN_IN_REQUIRED')) {
        if (!r.result) {
          r.done = false;
          if (!r.retried && r.timer === null && core.solioReadable(core.machine.read())) { r.retried = true; r.timer = setTimer(() => { r.timer = null; syncRead(key, { anywhere }); }, ORB_TIMING.busyRetry); }
        }
        if (key === 'office') featsSettle();
        core.render();
        return null;
      }
      r.retried = false;
      r.result = res;
      // 카드에서 시작을 누른 뒤 본체가 방 안 화면을 열었으면 원클릭 방으로 간다(Fable workbackup-solio-one-ui-20261127 F1 · -r2 FA1).
      // 카드에서 누르지 않았으면 열린 화면으로 끌고 가지 않는다(창을 다시 열었을 때, 다른 방에서 글을 쓰는 중, -r2 FA3)
      if (key === 'backup') {
        core.rooms.observeBackup(res);
        if (['running', 'installing'].includes(res?.update?.phase)) core.settingsBackupInstall = { account, until: now() + core.SETTINGS_BACKUP_INSTALL_MS, afterSeq: 0 };
        else if (core.settingsBackupInstall && core.settingsBackupInstall.account === account) {
          if (res?.available === false || (res?.engine?.installed === true && !['running', 'installing'].includes(res?.update?.phase) && my > core.settingsBackupInstall.afterSeq)) core.settingsBackupInstall = null;
        }
        followBackupStart(res, my);
      }
      if (key === 'office') syncFeatures();
      // 앱을 켠 직후의 사무실 읽기에 합류해 사무실 원클릭이 빈 부서 목록으로 부서 판을 읽지 못했으면, 이 읽기가 끝난 지금 이어서 읽는다(GPT 검수 GA6)
      if (key === 'office' && core.space === 'solio' && (core.prog === 'oneclick' || core.todo.open)) void core.deskRead();
      core.render();
      return res;
    });
  }
  /* 오늘 목록이나 처음 안내에서 누른 시작의 표시가 있고 방 안 화면이 열려 있으면(이미 열려 있었어도) 그 방으로 데려간다. 설치가 실패했거나 30분이 지났으면 표시를 버린다.
     설치 실패는 시작이 받아들여진 뒤에 부탁한 읽기(my > ask.seq)의 것만 친다. 실패한 줄에서 「다시 받기」를 누른 직후의 읽기에는 앞 실패가 남아 있다(Fable -r3 FA1) */
  function followBackupStart(res, my) {
    const ask = core.backupStartAsk;
    if (!ask) return;
    const failed = res?.install?.phase === 'error' && ask.seq !== null && my > ask.seq;
    if (ask.account !== core.machine.read().accountKey || now() - ask.at > BACKUP_START_FOLLOW || failed) { core.backupStartAsk = null; return; }
    // 시작의 답이 오기 전에는 데려가지 않는다. 그사이 자리를 옮겼는지는 답이 올 때 backupAction이 보고 표시를 내린다
    if (ask.seq === null || res?.room?.open !== true) return;
    if (followBackupDoor()) core.backupStartAsk = null;
  }
  /* 그 방으로 데려간다. 처음 안내(일감 겹창)를 보던 중이면 접는다.
     다른 공간이나 펼침이 열려 있으면 데려가지 않고 false(표시는 남아 솔리오로 돌아온 뒤의 답에서 다시 본다) */
  function followBackupDoor() {
    if (core.disposed || core.space !== 'solio' || core.clientMode() !== 'app' || core.switchOpen) return false;
    core.todo.open = false;
    if (core.prog !== 'backup' || core.aside) showProgram('backup');
    return core.prog === 'backup' && !core.aside;
  }
  /* 오브제를 눌렀거나 그 위에 머물렀을 때. 솔리오의 첫 화면에서 회원에게 있는 프로그램만 연다 */
  function showProgram(name) {
    if (core.space !== 'solio' || core.clientMode() !== 'app' || core.switchOpen) return false;
    const state = core.machine.read();
    const programs = core.programsFor(state, core.readScenes(state));
    if (!programs.some(p => p.key === name)) return false;
    core.inboxShut();
    // 오브제를 누르면 열려 있던 방을 닫는다(시안 1343~1345행)
    const hadAside = core.aside !== null;
    if (hadAside) { core.aside = null; core.rooms.close(); }
    // 돌아가기 단추는 지금 이 자리를 가리킨다. 앞서 더 보기에서 연 방의 자리가 남아 있으면 엉뚱한 곳으로 돌아간다
    if (core.prog !== name) { core.roomFrom = core.fromHere(); core.shopRoom = ''; }
    if (core.prog !== name || hadAside) { core.prog = name; core.render(); }
    if (READ_PROGRAMS.includes(name)) syncRead(name, { again: true });
    if (name === 'workflows') core.wfMap.reloadIfFailed?.();
    return true;
  }

  function acceptSnapshot(snap) {
    if (core.sol.snapshot && typeof snap.seq === 'number' && typeof core.sol.snapshot.seq === 'number' && snap.seq < core.sol.snapshot.seq) return;
    core.sol.snapshot = snap;
    // 로그인 단계가 끝나면 계정 관리 방이 알린다(설계 4.5)
    core.rooms.observe(snap);
  }
  async function loadSolio() {
    if (!subs) return;
    const my = ++core.sol.seq;
    const account = core.sol.account;
    core.sol.loading = true;
    let res;
    try { res = await subs.snapshot(); } catch { res = { ok: false, code: 'READ_FAILED' }; }
    if (my === core.sol.seq) core.sol.loading = false;
    if (core.disposed || my !== core.sol.seq || account !== core.sol.account) return;
    // 본체가 읽기를 받아 주었으면(거절이 아닌 답) 다음 계정 오류 때 다시 네 번 확인할 수 있다
    if (res?.code !== 'SIGN_IN_REQUIRED') core.sol.authChecks = 0;
    if (res?.code === 'SIGN_IN_REQUIRED') {
      // 본체의 거절은 손님 판정이 아니다(손님 문장은 회원 판정만 정한다). 아직 못 읽은 것으로 남기고, 읽을 수 있게 되면 다시 읽는다(다시 검수 -c).
      // 화면은 signed-in인데 본체가 아직 아니면(알림이 엇갈린 때) 1초쯤 뒤 한 번 더 읽는다. 그래도 거절되면 기다림 문장을 보인다
      const st = core.machine.read();
      if (core.solioReadable(st) && core.memberShown(st) && !core.sol.authRetried) {
        core.sol.authRetried = true;
        core.sol.timer = setTimer(() => { core.sol.timer = null; void loadSolio(); }, ORB_TIMING.busyRetry);
        return;
      }
      core.sol.error = 'SIGN_IN_REQUIRED';
      core.render();
      return;
    }
    if (!res || res.ok === false) {
      // 판 파일을 잠깐 못 읽었으면 1초쯤 뒤에 한 번 스스로 다시 읽는다(설계 검토 2차 2)
      if (res?.code === 'BOARD_BUSY' && !core.sol.busyRetried) {
        core.sol.busyRetried = true;
        core.sol.timer = setTimer(() => { core.sol.timer = null; void loadSolio(); }, ORB_TIMING.busyRetry);
        return;
      }
      core.sol.error = res?.code || 'READ_FAILED';
      core.render();
      return;
    }
    core.sol.error = null;
    core.sol.authRetried = false;
    acceptSnapshot(res);
    if (!core.sol.autoDone && solioTodayNeedsReread(core.sol.snapshot, now())) {
      core.sol.autoDone = true;
      void reread();
      return;
    }
    core.render();
  }
  /* 진행 중인 구독 다시 확인의 약속. 한 번에 점검의 03 단계가 화면에서 먼저 시작한 확인의 끝을 기다린다(GPT 검수 GA5) */
  core.solCheckWait = null;
  function reread() {
    if (core.sol.checking) return core.solCheckWait || Promise.resolve();
    const p = rereadNow();
    // 다시 확인뿐 아니라 첫 조회 실패 뒤의 복구 조회(loading)도 기다릴 약속으로 남긴다(GPT 3차 검수 GA8)
    if (core.sol.checking || core.sol.loading) { core.solCheckWait = p; p.then(() => { if (core.solCheckWait === p) core.solCheckWait = null; }, () => { if (core.solCheckWait === p) core.solCheckWait = null; }); }
    return p;
  }
  async function rereadNow() {
    if (!subs || core.sol.checking) return;
    if (core.sol.error && core.sol.error !== 'SIGN_IN_REQUIRED' && !core.sol.snapshot) {
      // 첫 조회가 실패했으면 다시 읽는다. 한 번에 점검이 그 끝을 보고 판정하게 복구 조회(와 그 안에서 시작된 다시 확인)를 마저 기다려 성패를 돌려준다(GPT 3차 검수 GA8)
      const account = core.sol.account, my = core.sol.run;
      core.sol.error = null; core.sol.busyRetried = false; core.render();
      await loadSolio();
      if (core.sol.checking && core.solCheckWait) { try { await core.solCheckWait; } catch { /* 아래에서 판정 */ } }
      if (core.disposed || account !== core.sol.account || my !== core.sol.run) return { ok: false, code: 'STALE' };
      return core.sol.snapshot && !core.sol.error ? { ok: true } : { ok: false, code: core.sol.error || 'READ_FAILED' };
    }
    if (typeof subs.check !== 'function') return;
    const account = core.sol.account, my = core.sol.run;
    core.sol.checking = true;
    core.sol.rereadFailed = false;
    core.render();
    let res;
    try { res = await subs.check(); } catch { res = null; }
    // 로그아웃 뒤 같은 계정으로 다시 들어온 새 회차에는 앞 회차의 늦은 답을 넣지 않는다(0.4.95 원천 후보 검수 D3)
    if (core.disposed || account !== core.sol.account || my !== core.sol.run) return;
    core.sol.checking = false;
    if (res && res.ok !== false) {
      core.sol.error = null;
      acceptSnapshot(res);
      const at = core.sol.snapshot?.check?.at;
      core.sol.rereadFailed = !at || now() - at > SIX_HOURS;
    } else {
      core.sol.rereadFailed = true;
      // 갱신 중이라 본체가 확인을 거절했으면, 읽을 수 있게 된 뒤 한 번 더 확인한다(설계 검토 3차 시험 길 5)
      if (res?.code === 'SIGN_IN_REQUIRED') core.sol.rereadAfterAuth = true;
      if (!core.sol.snapshot) core.sol.error = res?.code || 'READ_FAILED';
    }
    core.render();
    // 한 번에 점검의 03 단계가 이 확인의 성패를 본다(GPT 2차 검수 GA2)
    return res && res.ok !== false ? { ok: true } : { ok: false, code: res?.code || 'READ_FAILED' };
  }

  /* 회원 판정은 참인데 계정 연결 오류로 아직 읽을 수 없을 때: 30초마다 네 번까지 조용히 다시 확인한다. 단계와 바쁨 표시는 바꾸지 않는다.
   * 「다시 확인」 단추도 같은 확인을 부른다. 호스트가 결과를 알림으로 보내면 인증 알림 끝에서 읽는다(설계 검토 3차 P2-1) */
  function authWaitingError(state) {
    if (state.phase !== 'entered' || core.space !== 'solio' || !core.memberShown(state) || core.sol.snapshot) return false;
    // 계정 연결 오류이거나, 화면은 signed-in인데 본체가 두 번 거절해 기다리는 때(다시 검수 -d P3)
    return state.authStatus === 'error' || (core.solioReadable(state) && core.sol.error === 'SIGN_IN_REQUIRED' && core.sol.timer === null && !core.sol.loading);
  }
  async function recheckAuth() {
    if (core.disposed || core.sol.authChecking || typeof options.onRetry !== 'function') return;
    const account = core.sol.account, my = core.sol.run;
    core.sol.authChecking = true;
    core.sol.authChecks += 1;
    core.render();
    try { await options.onRetry(); } catch { /* 결과는 호스트의 알림으로 온다 */ }
    if (core.disposed || account !== core.sol.account || my !== core.sol.run) return;
    core.sol.authChecking = false;
    core.render();
  }
  function syncAuthRecheck(scene) {
    const state = core.machine.read();
    const want = !core.disposed && scene.mode === 'app' && scene.layer === 'app' && authWaitingError(state) && !core.sol.authChecking
      && core.sol.authChecks < ORB_TIMING.authRecheckTimes && typeof options.onRetry === 'function' && !core.isHidden();
    if (want && core.sol.authTimer === null) core.sol.authTimer = setTimer(() => { core.sol.authTimer = null; if (authWaitingError(core.machine.read())) void recheckAuth(); }, ORB_TIMING.authRecheck);
    else if (!want && core.sol.authTimer !== null) { clearTimer(core.sol.authTimer); core.sol.authTimer = null; }
  }

  /* 시각 글은 1분마다 다시 쓴다. 창이 가려진 동안은 쓰지 않는다 */
  function syncClock(scene) {
    // 계정 관리 방의 「HH:MM에 읽음」도 고쳐 쓴다(설계 1.3절)
    const want = !core.disposed && scene.mode === 'app' && scene.layer === 'app' && (core.space === 'solio' || core.aside !== null) && !core.isHidden();
    if (want && core.clockTimer === null && typeof setTick === 'function') core.clockTimer = setTick(() => { if (!core.isHidden()) { if (core.agendaStatus !== 'auth' || core.solioReadable(core.machine.read())) core.refreshAgendaToday(); core.render(); } }, ORB_TIMING.clock);
    else if (!want && core.clockTimer !== null) { clearTick(core.clockTimer); core.clockTimer = null; }
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    startSolio, solioNeedsRead, stopSolio, featsSettle, featDeptGone, stopRead, stopReads, syncReads, syncRead, showProgram, acceptSnapshot,
    reread, recheckAuth, syncAuthRecheck, syncClock,
  });
}
