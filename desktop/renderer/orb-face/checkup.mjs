// 점검실 원클릭 「한 번에 점검」, 매일 정한 시각 점검, 점검 봇의 더하는 회차.
// 조립: ../orb-face.mjs
import { SHOP, SOLIO_SEAT } from '../solio-places.mjs';
import { TODAY_CHECKUP_STEPS, todayOfficeSteps } from '../solio-today-oneclick.mjs';
import {
  TODAY_SCHEDULE_KEY, TODAY_SCHEDULE_TIMING, normalizeSchedule, shouldAutoRun, noteAutoStart, noteRunDone, justSaid, clockWords,
  saveSettings, answerAsk, extraDue, noteExtraDone, scheduleLevel, EXTRA_TIMING,
} from '../solio-today-schedule.mjs';
import { oneClickReady } from '../solio-backup-model.mjs';
import { attachesOss } from '../office-oss-model.mjs';
import { attachesCompetitors, COMPETITORS_FEATURE } from '../office-competitors-model.mjs';
import { buildOneclickCockpit, cockpitAudit, cockpitHygiene, cockpitReclaim, cockpitRuntime, cockpitSubs } from '../solio-oneclick-hub.mjs';
import { attachesContests, CONTESTS_FEATURE } from '../office-contests-model.mjs';
import { attachesAutoReply, REPLY_FEATURE } from '../office-auto-reply-model.mjs';
import { SWEEP_TIMING, SIX_HOURS, readStorage, writeStorage } from './constants.mjs';

export function installCheckup(core) {
  const { options, setTimer, clearTimer, setTick, clearTick, now, storage, subs, readApi } = core;

  /* ── 점검실 원클릭 「한 번에 점검」(2026-12-06 유호님 최종 지시 3절, 2026-12-07 다섯 영역) ──
     다섯 단계(01 PC, 02 백업, 03 구독과 정산, 04 AI 도구, 05 최신 확인)를 차례로 돈다. 단계마다 끝 시간(SWEEP_TIMING)을 두어 본체가 답하지 않아도 멈추지 않고,
     움직임이 켜져 있으면 단계 사이를 550ms 넘게 두어 계기판이 튀지 않고 차오르게 한다. 한 번에 하나만 돈다.
     계정이 바뀌거나 로그아웃하면(stopSolio) 회차(sweepSeq)를 올려 남은 단계와 늦은 답을 버린다.
     백업은 엔진이 설치되어 지키는 중(oneClickReady)일 때만 「지금 백업」을 부탁한다. 설치 전 · 멈춤 · 꺼짐에는 관리자 확인 창을 띄우지 않고 확인 필요로 둔다 */
  function readPcAudit() {
    const state = core.machine.read();
    const account = core.memberShown(state) && state.accountKey ? state.accountKey : null;
    if (core.pcAuditState.account !== account) { core.pcAuditState.seq += 1; core.pcAuditState.snap = null; core.pcAuditState.account = account; }
    if (!core.pcAuditApi || !account || core.disposed) return Promise.resolve(null);
    if (!core.pcAuditState.off && typeof core.pcAuditApi.onChanged === 'function') {
      try { const off = core.pcAuditApi.onChanged(() => { if (!core.disposed) void readPcAudit(); }); core.pcAuditState.off = typeof off === 'function' ? off : () => {}; } catch { core.pcAuditState.off = () => {}; }
    }
    const my = ++core.pcAuditState.seq;
    return Promise.resolve().then(() => core.pcAuditApi.snapshot()).catch(() => null).then(r => {
      if (core.disposed || my !== core.pcAuditState.seq || core.pcAuditState.account !== account) return null;
      if (r && r.ok !== false && ('security' in r || 'startup' in r)) { core.pcAuditState.snap = r; core.render(); }
      return r;
    });
  }
  /* got: 이 계정의 판을 읽은 상태(ok 읽음, failed 못 읽음, none 이 판을 쓰지 않음, 빈 글 아직). 오늘 목록이 읽지 못한 원천을 센다(한 목록 설계 3-3) */
  const freshExtra = () => ({ account: undefined, snap: null, seq: 0, autoRuntime: false, got: '' });
  const EXTRA_NONE = Object.freeze(['LAUNCHER_ONLY', 'NOT_AVAILABLE', 'UNAVAILABLE']);
  const extraOffs = {};
  function extraAccount() { const s = core.machine.read(); return core.memberShown(s) && s.accountKey ? s.accountKey : null; }
  function extraRead(key) {
    const api = core.EXTRA_API[key], x = core.extra[key], account = extraAccount();
    if (x.account !== account) { x.seq += 1; x.snap = null; x.account = account; x.autoRuntime = false; x.got = ''; }
    if (!api || !account || core.disposed) return Promise.resolve(null);
    if (!extraOffs[key] && typeof api.onChanged === 'function') {
      try {
        const off = api.onChanged(() => { if (!core.disposed) void extraRead(key).then(() => { if (key === 'inspect') core.officeRefreshSettle(); }); });
        extraOffs[key] = typeof off === 'function' ? off : () => {};
      } catch { extraOffs[key] = () => {}; }
    }
    const my = ++x.seq;
    // 결제 비서와 명세 대조는 계정 열쇠(owner)로 묻는다. 본체가 지금 계정과 다르면 거절한다
    const call = key === 'card' ? () => api.status(account) : key === 'billing' || key === 'money' ? () => api.snapshot(account) : () => api.snapshot();
    return Promise.resolve().then(call).catch(() => null).then(r => {
      if (core.disposed || my !== x.seq || x.account !== account || extraAccount() !== account) return null;
      if (r && typeof r === 'object' && (r.ok !== false || ((key === 'bots' || key === 'calls') && r.code === 'STORAGE'))) { x.snap = r; x.got = 'ok'; if (key === 'std') void hoursSync(); if (key === 'calls') core.callsJournal(account, r); if (key === 'collect' && core.prog === SHOP) core.shopFeedRead(); core.render(); }
      // 솔리오 표준의 판은 같은 회원의 토큰을 새로 받는 동안 거절돼도 지킨다. 로그인이 돌아오면 다시 읽는다
      else if (r && ['SIGN_IN_REQUIRED', 'AUTH_CHANGED', 'NOT_ALLOWED', 'LOGIN'].includes(r.code)) { if (key !== 'std') x.snap = null; x.got = r.code === 'NOT_ALLOWED' ? 'none' : 'failed'; core.render(); }
      // 매출 장부는 여는 데 실패해도 UNAVAILABLE이고 까닭(message)이 함께 온다. 그때는 쓰지 않는 것이 아니라 읽지 못한 것이다
      else { const got = EXTRA_NONE.includes(r?.code) && !(key === 'money' && r.message) ? 'none' : x.snap ? 'ok' : 'failed'; if (x.got !== got) { x.got = got; core.render(); } }
      return r;
    });
  }
  const extraOf = (key, state) => (core.extra[key].account === state.accountKey && state.accountKey ? core.extra[key].snap : null);
  function extraReset() { for (const x of Object.values(core.extra)) { x.seq += 1; x.snap = null; x.account = undefined; x.autoRuntime = false; x.got = ''; } }
  /* 점검실 본체 점검 한 번(범위 ai-runtime · pc-hygiene · all). 본체가 답한 판을 바로 넣는다 */
  function inspectRun(scope) {
    if (!core.inspectApi || typeof core.inspectApi.run !== 'function') return Promise.resolve(null);
    const account = extraAccount();
    if (!account) return Promise.resolve(null);
    if (core.extra.inspect.account !== account) void extraRead('inspect');
    const my = core.extra.inspect.seq;
    return Promise.resolve().then(() => core.inspectApi.run({ scope })).catch(() => null).then(r => {
      if (core.disposed || core.extra.inspect.account !== account || extraAccount() !== account) return r;
      if (r && typeof r === 'object' && ('aiRuntime' in r || 'pcHygiene' in r)) {
        // 이번 실행의 답을 넣으며 세대를 올린다. 변경 알림으로 먼저 시작한 옛 조회가 늦게 와도 이 답을 덮지 못한다(GPT 검수 GA4)
        if (my === core.extra.inspect.seq && r.ok !== false) { core.extra.inspect.seq += 1; core.extra.inspect.snap = r; } else void extraRead('inspect');
        core.render();
      }
      return r;
    });
  }
  /* AI 도구 연결 상태 줄이 서는 방(구독과 정산, 협업 흐름)에 처음 들어오면 그 계정에서 한 번만 AI 도구를 확인한다(설계 0절 P1-11).
     이미 확인한 판이 있으면 다시 묻지 않는다. 사람이 「다시 확인」을 누르면 그때 다시 잰다 */
  function inspectRuntimeOnce() {
    const account = extraAccount();
    if (!core.inspectApi || !account) return;
    void extraRead('inspect').then(() => {
      const x = core.extra.inspect, s = x.snap;
      if (core.disposed || x.account !== account || x.autoRuntime || extraAccount() !== account) return;
      // 늦게 온 읽기의 답(r)이 아니라 그 계정이 지금 가진 판으로 본다. 이미 쟀거나 재는 중이면 다시 묻지 않는다
      if (Number.isFinite(s?.checkedAt?.aiRuntime) || (Array.isArray(s?.running) && s.running.includes('aiRuntime'))) return;
      x.autoRuntime = true;
      void inspectRun('ai-runtime');
    });
  }
  /* 사무실 원클릭이 읽는 부서 기능 판(자동 답장 비서, 경쟁사, 공모전 조사관, 오픈소스). 그 기능 줄이 서는 부서마다 한 번씩 읽는다.
     기능 줄은 일 맡기기가 켜진 판에서만 서므로 그 판이 아니면 읽지 않는다(featureWants와 같은 조건) */
  const OFFICE_DESK = Object.freeze([
    { feature: REPLY_FEATURE, attaches: attachesAutoReply }, { feature: COMPETITORS_FEATURE, attaches: attachesCompetitors },
    { feature: CONTESTS_FEATURE, attaches: attachesContests }, { feature: 'oss', attaches: attachesOss },
  ]);
  /* lastGot: 마지막 읽기에서 받은 그대로의 판(실패한 판도 그대로). 사무실 최신화 04가 이번에 읽지 못한 조사관을 찾는다(GPT 검수 GA5) */
  const desk = { account: undefined, from: null, list: [], seq: 0, loading: null, lastGot: [] };
  function deskWants(res) {
    if (!res || res.ok === false || res.available !== true || !Array.isArray(res.tasking?.tasks)) return [];
    const used = new Set(Array.isArray(res.tasking.used) ? res.tasking.used.filter(x => typeof x === 'string') : []);
    const depts = (Array.isArray(res.departments) ? res.departments : []).filter(d => d && typeof d.id === 'string' && d.id !== SOLIO_SEAT);
    // 솔리오가 정본으로 모은 자리(solio)는 그 자리에 판이 생긴 조사관만 실제 부서 뒤에 읽는다. 켠 적도 결과도 없는 계정은 지금과 같다(메뉴 정리 2단계 3-8절)
    const seat = OFFICE_DESK.filter(f => f.feature !== REPLY_FEATURE && used.has(f.feature + '/' + SOLIO_SEAT)).map(f => ({ feature: f.feature, deptId: SOLIO_SEAT }));
    return [...depts.flatMap(d => OFFICE_DESK.filter(f => f.attaches(d) || used.has(f.feature + '/' + d.id)).map(f => ({ feature: f.feature, deptId: d.id }))), ...seat];
  }
  function deskRead({ again = false } = {}) {
    const account = extraAccount(), api = readApi.office;
    if (desk.account !== account) { desk.seq += 1; Object.assign(desk, { account, from: null, list: [], loading: null, lastGot: [] }); }
    const res = account && core.reads.office.account === account ? core.reads.office.result : null;
    if (!account || !res || typeof api?.featureSnapshot !== 'function') return Promise.resolve(null);
    if (desk.loading) return desk.loading;
    if (res === desk.from && !again) return Promise.resolve(desk.list);
    const wants = deskWants(res);
    if (!wants.length) { desk.from = res; desk.list = []; desk.lastGot = []; return Promise.resolve(desk.list); }
    const my = ++desk.seq;
    desk.loading = Promise.all(wants.map(w => Promise.resolve().then(() => api.featureSnapshot(w.feature, w.deptId)).catch(() => null).then(snap => ({ ...w, snap }))))
      .then(got => {
        if (core.disposed || my !== desk.seq || desk.account !== account) return null;
        desk.loading = null;
        const ok = g => !!g.snap && typeof g.snap === 'object' && g.snap.ok !== false;
        // 다시 읽다 실패한 판은 앞에 읽은 판을 그대로 둔다
        desk.list = got.map(g => (ok(g) ? g : desk.list.find(p => p.feature === g.feature && p.deptId === g.deptId))).filter(Boolean);
        desk.lastGot = got;
        desk.from = res;
        core.render();
        return desk.list;
      });
    return desk.loading;
  }
  function deskReset() { desk.seq += 1; Object.assign(desk, { account: undefined, from: null, list: [], loading: null, lastGot: [] }); }
  /* 부른 일이 ms 안에 끝나지 않으면 기다리지 않는다. { value } · { error } · { timeout } 하나로 답한다 */
  /* 지금 도는 단계의 표. 그 단계의 기다림이 끝 시간을 넘기거나 오류로 끝나면 「읽지 못함」으로 적는다(설계 2절 읽지 못한 줄).
     회차는 한 번에 하나만 돌고 단계는 차례로 돌므로, 단계가 기다림을 부르는 동안 이 표는 그 단계의 것이다 */
  core.sweepCtx = null;
  function sweepMiss(why) { if (core.sweepCtx && !core.sweepCtx.miss) { core.sweepCtx.miss = true; core.sweepCtx.why = why; } }
  function sweepWait(fn, ms, { quiet = false } = {}) {
    const ctx = quiet ? null : core.sweepCtx;
    const miss = why => { if (ctx && !ctx.miss) { ctx.miss = true; ctx.why = why; } };
    return new Promise(resolve => {
      let settled = false;
      const timer = setTimer(() => { if (!settled) { settled = true; miss('timeout'); resolve({ timeout: true }); } }, ms);
      Promise.resolve().then(fn).then(value => { if (!settled) { settled = true; clearTimer(timer); resolve({ value }); } }, () => { if (!settled) { settled = true; clearTimer(timer); miss('error'); resolve({ error: true }); } });
    });
  }
  const sweepPause = ms => new Promise(resolve => { setTimer(resolve, ms); });
  /* 이 회차가 아직 살아 있는가: 새 회차 · 계정 바뀜 · 로그아웃 · 닫힘이면 거짓. 단계 안의 await마다 다시 본다(GPT 검수 GA1) */
  function sweepAlive(my, account, kind = 'checkup') {
    if (core.disposed || my !== core.sweepSeqs[kind]) return false;
    const st = core.machine.read();
    return st.accountKey === account && core.memberShown(st);
  }
  async function sweepStep(key, account, my) {
    if (key === 'pc') {
      if (!core.pcAuditApi && !core.pcBridge && !core.inspectApi) return 'skip';
      let auditJob = null, profileJob = null, hygieneJob = null;
      // 이번 진단의 답(ran). 진입 때 먼저 보낸 상태 조회가 늦게 와도 판과 판정을 덮지 않게 세대(seq)를 잡는다(GPT 3차 검수 GA3)
      let ran = null;
      if (core.pcAuditApi && typeof core.pcAuditApi.run === 'function') {
        const mine = ++core.pcAuditState.seq;
        auditJob = sweepWait(() => core.pcAuditApi.run({ scope: 'all' }), SWEEP_TIMING.pc).then(o => {
          const r = o.value;
          if (r && ('security' in r || 'startup' in r) && core.pcAuditState.account === account && sweepAlive(my, account)) {
            ran = r;
            if (mine === core.pcAuditState.seq) { core.pcAuditState.snap = r; core.render(); }
          }
          return o;
        });
      }
      // PC 사양 다시 읽기가 null이나 ok:false로 끝나면 사양을 확인하지 못한 것이다(GPT 검수 GA7)
      if (core.pcBridge) profileJob = sweepWait(() => core.rooms.refreshPc?.(), SWEEP_TIMING.pc).then(o => (o.timeout || o.error || (o.value && o.value.ok !== false) ? o : { error: true }));
      // 비밀키 유출 위생과 AI 캐시 실측(점검실 01, 2026-12-07). 읽기만 하고 아무것도 지우지 않는다
      if (core.inspectApi && typeof core.inspectApi.run === 'function') hygieneJob = sweepWait(() => inspectRun('pc-hygiene'), SWEEP_TIMING.pc);
      const [auditOut, profileOut, hygieneOut] = await Promise.all([auditJob, profileJob, hygieneJob]);
      if (!sweepAlive(my, account)) return 'skip';
      // 이번 진단이 돌려준 답이 먼저다. 답이 없을 때만(진단을 부를 수 없는 PC) 지금 판으로 본다
      const judged = ran || (core.pcAuditState.account === account ? core.pcAuditState.snap : null);
      const a = cockpitAudit(judged);
      const failed = o => !!o && (o.timeout || o.error || o.value?.ok === false);
      // 새 진단이 ok:false로 끝나면 앞 진단이 양호해도 이번 점검은 확인하지 못한 것이다(GPT 2차 검수 GA5)
      const audit = (!!core.pcAuditApi && !a) || failed(auditOut) || judged?.ok === false || (!!a && !!(a.bad || a.caution || a.blind));
      const profile = failed(profileOut);
      // 위생을 확인하지 못했거나(끝 시간 넘김 · 실패) 비밀키처럼 보이는 파일이 저장소에 있으면 확인 필요다
      // 이번 실행이 돌려준 답이 먼저다. 도는 중에 온 변경 알림이 세대를 올려 판에 넣지 못했어도 앞 판의 양호로 덮지 않는다(auditJob의 ran과 같다)
      const hr = hygieneOut?.value;
      const hyRan = hr && typeof hr === 'object' && hr.ok !== false && ('aiRuntime' in hr || 'pcHygiene' in hr) ? hr : null;
      const hy = hygieneOut ? cockpitHygiene(hyRan || extraOf('inspect', core.machine.read())) : null;
      const hygiene = !!hygieneOut && (failed(hygieneOut) || !hygieneOut.value || hy?.status === 'risk' || hy?.status === 'unknown' || hy?.status === 'unread');
      // 진단, 사양, 위생을 읽지 못한 것은 「읽지 못함」이다. 읽고 나서 나온 위험과 주의는 결과다(메뉴 정리 2단계 2절)
      if ((!!core.pcAuditApi && !a) || failed(auditOut) || judged?.ok === false || profile || (!!hygieneOut && (failed(hygieneOut) || !hygieneOut.value || hy?.status === 'unknown' || hy?.status === 'unread'))) sweepMiss('error');
      // 경고의 까닭을 남겨 두어, 실패한 쪽이 새로 정상이 되었을 때만 경고를 걷는다(Fable 설계 검토 P2-3)
      if (audit || profile || hygiene) { core.sweeps.checkup.warnWhy = { ...(core.sweeps.checkup.warnWhy || {}), pc: { audit, profile, hygiene } }; return 'warn'; }
      return 'done';
    }
    if (key === 'backup') {
      const api = readApi.backup;
      if (!api) return 'skip';
      // 백업 방이 열리지 않은 채 누른 회차(누를 때 「한 번에 점검하기」)에는 백업을 부탁하지 않는다(Fable 설계 검토 P1-3 나)
      const promised = core.sweeps.checkup.promised || { backupOn: false, allowBackup: false, allowFree: false };
      // 저절로 도는 회차와 백업 방이 빠진 채 누른 회차는 판을 새로 읽어 판정만 한다. 앞 읽기가 실패해 백업 방이 잠깐 빠졌을 수 있고,
      // 건너뛰면 장부에 남은 읽지 못한 줄을 읽지도 않고 지운다(메뉴 정리 2단계 2절 다시 보기, 카본 화면 검수 B1)
      const readOnly = promised.auto === true || !promised.backupOn;
      const first = await sweepWait(() => api.snapshot(), SWEEP_TIMING.backup);
      // 상태를 기다리는 사이 계정이 바뀌었으면 지금 백업을 부탁하지 않는다(GPT 검수 GA1)
      if (!sweepAlive(my, account)) return 'skip';
      const snap = first.value;
      if (!snap || snap.ok === false || snap.available === false) {
        core.syncRead('backup', { again: true });
        // 이 계정에 백업이 없거나(없음, 막힘) 저절로 회차가 볼 수 없는 계정이면 건너뛴다. 그 밖의 실패는 읽지 못한 것이다
        if (snap?.available === false || (readOnly && snap?.code === 'NOT_ALLOWED')) return 'skip';
        sweepMiss(snap ? 'error' : 'none');
        return 'warn';
      }
      // 읽기만 하는 회차는 지킴 중이면 끝냄, 아니면 확인 필요로 두고 백업과 비우기를 부탁하지 않는다(메뉴 정리 2단계 2절)
      if (readOnly) {
        if (core.reads.backup.account === account) { core.reads.backup.result = snap; core.reads.backup.done = true; core.rooms.observeBackup?.(snap); }
        core.render();
        return snap.status?.state === 'safe' || snap.status?.state === 'starting' ? 'done' : 'warn';
      }
      // 지키는 중일 때만 지금 백업을 부탁한다. 설치 전 · 멈춤 · 꺼짐 · 옮겨 감은 관리자 확인 없이 확인 필요로 남긴다
      if (!oneClickReady(snap) || typeof api.oneClick !== 'function') { core.syncRead('backup', { again: true }); return snap.status?.state === 'safe' || snap.status?.state === 'starting' ? 'done' : 'warn'; }
      // 누를 때 약속하지 않은 일(백업, 비우기)이 새 판에서 생겼으면 보내지 않는다. 새 판을 화면에 넣어 단추가 새 일을 말하게 하고, 사람이 보고 다시 누른다(Fable 설계 검토 P1-3 가)
      const nowWillFree = snap.status?.spaceFree === 'on' && (cockpitReclaim(snap, now()) > 0 || !(snap.space && typeof snap.space === 'object'));
      if (!promised.allowBackup || (!promised.allowFree && nowWillFree)) {
        if (snap.ok !== false && core.reads.backup.account === account) { core.reads.backup.result = snap; core.reads.backup.done = true; }
        core.render();
        return 'warn';
      }
      const res = await sweepWait(() => api.oneClick(), SWEEP_TIMING.backup, { quiet: true });
      if (!sweepAlive(my, account)) return 'skip';
      // 부탁한 직후의 판(기다리는 중 따위)을 콕핏이 바로 말하게 다시 읽는다(GPT 검수 GB7)
      core.syncRead('backup', { again: true });
      // 확인하지 못한 요청(끝 시간 넘김)은 완료로 치지 않는다(GPT 검수 GA6)
      return res.timeout || res.error || res.value?.ok === false ? 'warn' : 'done';
    }
    if (key === 'ai') {
      if (!subs) return 'skip';
      if (typeof subs.check === 'function') {
        // 구독 화면에서 이미 다시 확인하는 중이면 그 답을 기다린 뒤 판정한다(GPT 검수 GA5)
        // 첫 조회 실패 뒤의 복구 조회가 돌고 있어도 그 끝을 기다린다(GPT 3차 검수 GA8)
        // 계정을 바꾼 뒤에는 앞 계정의 진행 중 조회를 기다리지 않는다(GPT 4차 검수 GA1)
        const pending = core.sol.account === account ? core.solCheckWait : null;
        const o = pending ? await sweepWait(() => pending, SWEEP_TIMING.ai) : core.sol.checking ? (sweepMiss('timeout'), { timeout: true }) : await sweepWait(() => core.reread(), SWEEP_TIMING.ai);
        if (!sweepAlive(my, account)) return 'skip';
        if (o.timeout || o.error) return 'warn';
        // 예외 없이 실패를 답한 확인(갱신 중 SIGN_IN_REQUIRED 따위)도 앞 판으로 양호라 하지 않는다(GPT 2차 검수 GA2)
        if (o.value?.ok === false || core.sol.error || core.sol.snapshot?.ok === false) { sweepMiss('error'); return 'warn'; }
        // 성공으로 답해도 실제 확인 시각이 없거나 6시간을 넘으면 구독 화면은 다시 확인 실패로 적는다. 03도 같은 기준이다(GPT 3차 검수 GA5)
        const checkAt = core.sol.snapshot?.check?.at;
        if (core.sol.rereadFailed || typeof checkAt !== 'number' || !Number.isFinite(checkAt) || now() - checkAt > SIX_HOURS) { sweepMiss('none'); return 'warn'; }
      }
      const list = cockpitSubs(core.sol.account === account ? core.sol.snapshot : null, now());
      if (!list.length) { if (core.sol.snapshot) return 'done'; sweepMiss('none'); return 'warn'; }
      return list.some(x => x.relogin || x.error || x.low) ? 'warn' : 'done';
    }
    if (key === 'runtime') {
      // AI 도구 다섯의 설치와 판, 로그인(본체 점검) + 협업 흐름 지도와 예약 작업 계기판 다시 읽기
      const mapOn = core.wfMap.available, boardOn = !!readApi.workflows;
      if (!core.inspectApi && !mapOn && !boardOn) return 'skip';
      const [ro, mo, wo] = await Promise.all([
        core.inspectApi && typeof core.inspectApi.run === 'function' ? sweepWait(() => inspectRun('ai-runtime'), SWEEP_TIMING.runtime) : Promise.resolve(null),
        mapOn ? sweepWait(() => core.wfMap.reload(), SWEEP_TIMING.runtime) : Promise.resolve(null),
        boardOn ? sweepWait(() => core.syncRead('workflows', { again: true, force: true }), SWEEP_TIMING.runtime) : Promise.resolve(null),
      ]);
      if (!sweepAlive(my, account)) return 'skip';
      if (ro && (ro.timeout || ro.error || !ro.value || ro.value.ok === false)) { sweepMiss(ro.value ? 'error' : 'none'); return 'warn'; }
      // 협업 흐름 지도와 계기판 다시 읽기가 끝 시간을 넘기거나 실패해도 확인하지 못한 것이다(아스트라 설계 검토)
      if (mo && (mo.timeout || mo.error || mo.value?.ok === false)) { sweepMiss('error'); return 'warn'; }
      if (wo && (wo.timeout || wo.error || !wo.value)) { sweepMiss('none'); return 'warn'; }
      // 이번 실행이 돌려준 답이 먼저다. 늦게 온 옛 조회가 판을 덮었어도 이번 결과(확인 못함, 재로그인 따위)를 묻지 않는다(GPT 검수 GA4)
      const own = ro?.value && typeof ro.value === 'object' && ro.value.ok !== false && 'aiRuntime' in ro.value ? ro.value : null;
      if (own && core.extra.inspect.account === account && core.extra.inspect.snap !== own) {
        const cur = core.extra.inspect.snap?.checkedAt?.aiRuntime, mine = own.checkedAt?.aiRuntime;
        if (!Number.isFinite(cur) || !Number.isFinite(mine) || mine >= cur) { core.extra.inspect.seq += 1; core.extra.inspect.snap = own; core.render(); }
      }
      const rt = cockpitRuntime({ inspect: own || extraOf('inspect', core.machine.read()), workflowMap: core.wfMap.raw?.() || null, workflowBoard: core.reads.workflows.account === account ? core.reads.workflows.result : null });
      return rt.tone === 'warn' ? 'warn' : 'done';
    }
    if (key === 'update') {
      const [uo, bo] = await Promise.all([sweepWait(() => core.rooms.refreshUpdate?.(), SWEEP_TIMING.update), readApi.backup ? sweepWait(() => readApi.backup.snapshot(), SWEEP_TIMING.update, { quiet: true }) : Promise.resolve(null)]);
      if (!sweepAlive(my, account)) return 'skip';
      // 이번에 받은 백업 판을 버리지 않는다. 판에 먼저 넣고 04 판정에도 바로 쓴다(GPT 3차 검수 GA6)
      const fresh = bo?.value && typeof bo.value === 'object' && !(bo.value.ok === false && bo.value.code === 'SIGN_IN_REQUIRED') ? bo.value : null;
      if (fresh && fresh.ok !== false && core.reads.backup.account === account) { core.reads.backup.result = fresh; core.reads.backup.done = true; core.rooms.observeBackup(fresh); }
      if (readApi.backup) core.syncRead('backup', { again: true });
      const u = core.rooms.updateSnapshot?.() || null;
      // 확인 중인 채로 끝났거나(끝 시간 넘김) 확인이 실패했으면 최신이라 하지 않는다(GPT 검수 GA2 · GB6)
      if (uo.timeout || uo.error || u?.state === 'checking' || u?.state === 'error') { sweepMiss(u?.state === 'error' ? 'error' : 'timeout'); return 'warn'; }
      const state = core.machine.read();
      const backupRaw = fresh && fresh.ok !== false ? fresh : core.reads.backup.account === account ? core.reads.backup.result : null;
      const backupOn = core.programsFor(state, core.readScenes(state)).some(p => p.key === 'backup');
      // 자동 백업이 깔린 PC에서 이번 백업 판을 읽지 못했으면 그 새 판도 확인하지 못한 것이다
      const engineKnown = !!(backupRaw?.engine?.version || backupRaw?.status?.engine);
      if (bo && backupOn && engineKnown && (bo.timeout || bo.error || bo.value?.ok === false)) { sweepMiss(bo.timeout ? 'timeout' : 'error'); return 'warn'; }
      const c = buildOneclickCockpit({ update: u, backupOn, backupRaw, now: now() });
      const row = c.rows.find(r => r.key === 'update');
      return row?.tone === 'warn' ? 'warn' : 'done';
    }
    return 'skip';
  }
  /* 주 단추. kind는 누른 콕핏(checkup 점검실, office 사무실)이고, 없으면 지금 선 콕핏이다.
     두 회차는 사업계획서와 백업 판을 함께 읽으므로 한쪽이 도는 동안 다른 쪽 시작은 받지 않는다(설계 0절 P1-2).
     단계 목록(steps)은 누른 순간 화면에 보인 줄의 열쇠로 고정한다. 도중에 줄이 늘거나 줄어도 그 회차는 처음 약속한 줄만 돈다 */
  /* 오늘의 주 단추(설계 3-2절 「오늘 회차 한 장」). 점검실 회차를 묶음 차례(pc, backup, update, ai, runtime)로 돌리고,
     끝나면 같은 계정과 같은 회차일 때만 사무실 회차(rsi, todo, sns, site, biz 가운데 이 계정의 줄)를 잇는다.
     사무실 단계 목록은 누른 순간 고정한다. 두 회차는 겹치지 않고, 오늘 회차가 도는 동안 다시 누름은 받지 않는다 */
  function runTodaySweep({ auto = false } = {}) {
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey) return false;
    const account = state.accountKey;
    if (core.todayRun && core.todayRun.account === account && (core.todayRun.stage === 'checkup' || core.todayRun.stage === 'office')) return false;
    // 점검 봇의 더하는 회차가 돌고 있으면 멈추고 전체 점검을 돌린다(누른 단추가 먹지 않는 일이 없게)
    if (extraLive(core.extraRun, account)) extraAbort(account);
    if (Object.values(core.sweeps).some(s => s.phase === 'running' && s.account === account)) return false;
    core.todayNote = '';
    core.todayFix = { account, rows: {} };
    const officeSteps = todayOfficeSteps(core.officeCockpitOf(state)?.steps || []);
    const run = { id: ++core.todaySeq, account, stage: 'checkup', checkupSeq: 0, officeSeq: 0, officeSteps, officeStarted: false, startedAt: now(), doneAt: null, auto: auto === true, read: [], unread: [], why: {}, warn: [] };
    core.todayRun = run;
    core.refreshOps();
    core.refreshAgendaToday();
    if (!core.runOneclickSweep('checkup', { steps: TODAY_CHECKUP_STEPS, auto: auto === true })) { if (core.todayRun === run) core.todayRun = null; core.render(); return false; }
    run.checkupSeq = core.sweepSeqs.checkup;
    // 솔리오 표준의 기능은 본체의 시계가 저마다 제때에 본다. 사람이 누른 점검이면 때를 기다리지 않고 함께 본다
    if (!run.auto) void core.std?.turn('*');
    return true;
  }
  /* 한 회차가 끝나면(끝까지 돌았거나 버려졌거나) 오늘 회차의 다음 단계를 정한다 */
  function todayNext(kind, my, account) {
    const run = core.todayRun;
    if (core.disposed || !run || run.account !== account) return;
    if (kind === 'checkup' && run.stage === 'checkup' && run.checkupSeq === my) {
      const alive = core.sweeps.checkup.phase === 'done' && core.sweeps.checkup.account === account && core.machine.read().accountKey === account && core.memberShown(core.machine.read());
      if (!alive) { run.stage = 'aborted'; run.doneAt = now(); core.render(); return; }
      todayTake(run, core.sweeps.checkup);
      if (!run.officeSteps.length) { run.stage = 'done'; run.doneAt = now(); schedRunDone(run); core.render(); return; }
      const was = core.sweeps.office;
      core.sweeps.office = { phase: 'running', step: 0, stepKey: run.officeSteps[0], steps: [...run.officeSteps], results: {}, lastRunAt: was.account === account ? was.lastRunAt : null, account, auto: run.auto };
      run.stage = 'office'; run.officeStarted = true;
      run.officeSeq = ++core.sweepSeqs.office;
      core.render();
      void core.sweepRun('office', run.officeSeq, account);
      return;
    }
    if (kind === 'office' && run.stage === 'office' && run.officeSeq === my) {
      run.stage = core.sweeps.office.phase === 'done' && core.sweeps.office.account === account ? 'done' : 'aborted';
      run.doneAt = now();
      if (run.stage === 'done') { todayTake(run, core.sweeps.office); schedRunDone(run); }
      core.render();
    }
  }
  /* 끝까지 돈 회차 하나의 줄 결과를 오늘 회차에 모은다. 읽은 줄(끝냄, 경고)과 읽지 못한 줄을 가른다 */
  function todayTake(run, sw) {
    const res = sw?.results || {}, miss = new Set(Array.isArray(sw?.misses) ? sw.misses : []);
    for (const [key, r] of Object.entries(res)) {
      if (miss.has(key)) { if (!run.unread.includes(key)) run.unread.push(key); run.why[key] = sw.missWhy?.[key] || 'none'; }
      else if (r === 'done' || r === 'warn') { if (!run.read.includes(key)) run.read.push(key); if (r === 'warn' && Array.isArray(run.warn) && !run.warn.includes(key)) run.warn.push(key); }
    }
  }
  /* ── 매일 정한 시각 점검(메뉴 정리 2단계 2절) ── */
  function schedOf(account) {
    if (core.sched.account !== account) {
      const raw = readStorage(storage, TODAY_SCHEDULE_KEY + account);
      core.sched = { account, s: normalizeSchedule(raw, now()) };
      // 처음 본 날을 남긴다. 처음 안내가 남은 계정은 그날만 저절로 돌지 않는다
      if (raw == null) schedSave();
    }
    return core.sched.s;
  }
  function schedSave() { if (core.sched.account && core.sched.s) writeStorage(storage, TODAY_SCHEDULE_KEY + core.sched.account, JSON.stringify(core.sched.s)); void hoursSync(); }
  /* 점검 봇의 켬, 시각, 업무 강도를 본체의 시계에도 맞춘다(솔리오 표준의 숨은 카드 bot-hours). 창이 숨거나 다른 공간에 있어도 본체가 그때에 본다.
     원본은 화면의 일정이고, 다를 때만 고쳐 적는다. 하지 못했으면 1분 시계(schedCheck)와 다음 읽기에서 다시 한다.
     한 번 맞춘 계정에는 표시(HOURS_KEY)를 남긴다. 그런데 본체의 판이 처음(rev 0)이면 이 PC의 내 자료를 지우신 것이라 화면의 일정도 처음 값으로 돌린다 */
  const HOURS_KEY = 'synk.solio.std.hours.';
  const hours = { busy: false, done: '' };
  async function hoursSync() {
    const account = extraAccount();
    if (!core.std || !account || core.disposed) return;
    const want = () => { const s = schedOf(account); return { on: s.on, time: s.time, lv: scheduleLevel(s) }; };
    const stamp = () => account + JSON.stringify(want());
    if (hours.done === stamp() || hours.busy) return;
    hours.busy = true;
    try {
      // 적는 사이에 또 바꾸셨거나 본체의 판이 달라졌으면 한 번 더 본다
      for (let n = 0; n < 4 && hours.done !== stamp(); n++) {
        const f = await core.std.look('bot-hours');
        if (core.disposed || extraAccount() !== account || !f?.mine) return;
        const row = f.mine.bots?.guard || null;
        if (!row && f.rev === 0 && readStorage(storage, HOURS_KEY + account) === '1') { core.sched.s = normalizeSchedule(null, now()); schedSave(); }
        const mine = want(), mark = stamp();
        const ok = !!row && row.on === mine.on && row.time === mine.time && row.lv === mine.lv || (await core.std.edit('bot-hours', 'set', { bot: 'guard', ...mine }, f.rev))?.ok === true;
        if (core.disposed || extraAccount() !== account) return;
        if (ok) { hours.done = mark; writeStorage(storage, HOURS_KEY + account, '1'); }
      }
    } finally { hours.busy = false; }
  }
  /* 끝까지 돈 회차를 적는다. 저절로 끝났고 읽지 못한 줄이 없으면 「오늘 솔리오가 끝낸 일」에 그 몫 한 번만 남긴다(Fable 설계 검토 A-4) */
  function schedRunDone(run) {
    if (!run || run.stage !== 'done' || typeof run.doneAt !== 'number') return;
    const prev = schedOf(run.account);
    core.sched.s = noteRunDone(prev, { startedAt: run.startedAt, doneAt: run.doneAt, auto: run.auto === true, read: run.read, unread: run.unread, why: run.why });
    schedSave();
    core.officeNoteRun(run);
    if (!justSaid(prev, core.sched.s)) return;
    core.todoMemo(run.account);
    const fin = Array.isArray(core.todo.memo.fin) ? core.todo.memo.fin : [];
    const key = 'today:' + core.sched.s.book.slot;
    if (fin.some(f => f && f.key === key)) return;
    core.todo.memo = { ...core.todo.memo, fin: [...fin, { key, at: run.doneAt, where: '오늘 점검', say: '매일 점검을 마쳤습니다.' }] };
    core.todoSave();
  }
  /* 회원 판정이 선 뒤 첫 읽기(사무실, 백업, 구독)가 답했거나 2분이 지났다(설계 2절 조건 5) */
  function schedSettled(account, t) {
    if (t - core.schedSeen >= TODAY_SCHEDULE_TIMING.settle) return true;
    const answered = key => !readApi[key] || (core.reads[key].account === account && core.reads[key].done === true);
    return answered('office') && answered('backup') && (!subs || (core.sol.account === account && !!core.sol.snapshot));
  }
  /* 저절로 띄울지 본다. 1분 타이머(창이 숨어도 돈다), 창이 다시 보일 때, 첫 읽기가 답했을 때 부른다 */
  function schedCheck() {
    if (core.disposed) return false;
    const state = core.machine.read();
    if (core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey) return false;
    const account = state.accountKey, t = now(), s = schedOf(account), firstrun = core.firstrunDue(state);
    void hoursSync();
    if (!schedSettled(account, t)) return false;
    // 사람이 돌리는 회차나 더하는 회차가 있으면 끝난 뒤 다시 본다(조건 6)
    if (extraLive(core.todayRun, account) || extraLive(core.extraRun, account)) return false;
    if (Object.values(core.sweeps).some(x => x.phase === 'running' && x.account === account)) return false;
    // 앱을 켠 뒤 처음으로 일정을 살피는 때다. 점검 봇이 중이면 더하는 회차는 이때 한 번만 본다(사무실 설계 6-2).
    // 도는 회차 때문에 미룬 판정에서는 쓰지 않고, 실제로 판정하는 때에 쓴다(카본 검수 C4)
    const boot = !core.extraBooted.has(account);
    core.extraBooted.add(account);
    if (shouldAutoRun(s, t, { firstrun })) {
      if (!runTodaySweep({ auto: true })) return false;
      core.sched.s = noteAutoStart(core.sched.s, t);
      schedSave();
      return true;
    }
    return extraDue(s, t, { boot, firstrun }) && runExtraSweep(account);
  }
  function schedSoon() {
    if (core.disposed || core.schedSoonTimer !== null) return;
    core.schedSoonTimer = setTimer(() => { core.schedSoonTimer = null; schedCheck(); }, 0);
  }
  /* 솔리오 공간에 회원이 보이는 동안 시계를 둔다. 창이 다시 보이면 그 자리에서 한 번 본다. 나갔다 들어오면 첫 읽기 기다림을 처음부터 센다 */
  function syncSchedule() {
    const state = core.machine.read();
    const want = !core.disposed && core.clientMode() === 'app' && core.space === 'solio' && core.memberShown(state) && !!state.accountKey;
    if (want && core.schedTimer === null && typeof setTick === 'function') { core.schedSeen = now(); core.schedSettledSeen = false; core.schedTimer = setTick(() => { schedCheck(); }, TODAY_SCHEDULE_TIMING.tick); schedSoon(); }
    else if (!want && core.schedTimer !== null) { clearTick(core.schedTimer); core.schedTimer = null; }
    // 첫 읽기(사무실, 백업, 구독)가 답한 때도 한 번 본다(설계 2절 확인하는 때)
    if (want && core.schedTimer !== null && !core.schedSettledSeen && schedSettled(state.accountKey, now())) { core.schedSettledSeen = true; schedSoon(); }
    const hidden = core.isHidden();
    if (want && core.schedHidden && !hidden) schedSoon();
    core.schedHidden = hidden;
  }
  /* 설정 곁방의 「오늘 점검」 줄이 읽고 고치는 다리(solio-rooms.mjs todayRow) */
  const todaySchedule = {
    read() {
      const state = core.machine.read();
      if (!core.memberShown(state) || !state.accountKey) return null;
      const s = schedOf(state.accountKey);
      return { on: s.on, time: s.time, last: s.last ? '마지막 점검 ' + clockWords(s.last.doneAt, now()) : '' };
    },
    set(patch = {}) {
      const state = core.machine.read();
      if (!core.memberShown(state) || !state.accountKey) return { ok: false };
      // 시각이나 켬을 저장하면 사람이 고른 것이고, 바꾼 때부터의 몫만 센다(한 목록 설계 5-1)
      const next = saveSettings(schedOf(state.accountKey), patch, now());
      if (!next) return { ok: false };
      core.sched.s = next;
      schedSave();
      core.render();
      return { ok: true, on: next.on, time: next.time };
    },
    /* 오늘 상태줄의 「밤 11시로 옮기기」와 「9시 그대로」 */
    ask(choice) {
      const state = core.machine.read();
      if (!core.memberShown(state) || !state.accountKey) return { ok: false };
      const cur = schedOf(state.accountKey), next = answerAsk(cur, choice, now());
      if (!next || next === cur) return { ok: false };
      core.sched.s = next;
      schedSave();
      core.render();
      return { ok: true };
    },
  };
  /* ── 점검 봇의 더하는 회차(2026-12-17 사무실 설계 6-2) ──
     업무 강도가 중이나 상이면 점검 봇의 여섯 줄(첫 묶음 다섯과 시스템 건강)만 다시 읽는다. 솔리오 표준의 기능은 본체의 시계가 같은 강도로 따로 본다. 오늘 회차(todayRun)를 쓰지 않으므로
     오늘 머리의 「마지막 점검」과 매일 점검 상태줄이 이 회차를 전체 점검처럼 말하지 않는다. 일정에는 extra만 적고 몫 장부와 last는 건드리지 않는다.
     사무실 회차는 다시 읽는 한 줄만 돌고, 다른 줄(일감, SNS, 가게 업무)의 결과와 읽지 못함 표시는 앞 회차의 것을 그대로 둔다.
     회차 한 장: { id, account, stage: checkup · office · done · aborted, checkupSeq, officeSeq, officeSteps, startedAt, doneAt, read, unread, warn, prev } */
  const EXTRA_OFFICE_STEPS = Object.freeze(['rsi']);
  function extraLive(r, account) { return !!r && r.account === account && (r.stage === 'checkup' || r.stage === 'office'); }
  function runExtraSweep(account) {
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || state.accountKey !== account) return false;
    if (extraLive(core.todayRun, account) || extraLive(core.extraRun, account)) return false;
    if (Object.values(core.sweeps).some(x => x.phase === 'running' && x.account === account)) return false;
    const officeSteps = todayOfficeSteps(core.officeCockpitOf(state)?.steps || []).filter(k => EXTRA_OFFICE_STEPS.includes(k));
    const run = { id: ++core.extraSeq, account, stage: 'checkup', checkupSeq: 0, officeSeq: 0, officeSteps, startedAt: now(), doneAt: null, read: [], unread: [], warn: [], prev: null };
    core.extraRun = run;
    if (!core.runOneclickSweep('checkup', { steps: TODAY_CHECKUP_STEPS, auto: true })) { if (core.extraRun === run) core.extraRun = null; core.render(); return false; }
    run.checkupSeq = core.sweepSeqs.checkup;
    return true;
  }
  /* 끝까지 돈 회차 하나의 줄 결과를 더하는 회차에 모은다. only를 주면 그 줄만 본다(사무실 회차에는 앞 회차의 줄이 남아 있다) */
  function extraTake(run, sw, only = null) {
    const res = sw?.results || {}, miss = new Set(Array.isArray(sw?.misses) ? sw.misses : []);
    for (const [key, r] of Object.entries(res)) {
      if (only && !only.includes(key)) continue;
      if (miss.has(key)) { if (!run.unread.includes(key)) run.unread.push(key); }
      else if (r === 'done' || r === 'warn') {
        if (!run.read.includes(key)) run.read.push(key);
        if (r === 'warn' && !run.warn.includes(key)) run.warn.push(key);
      }
    }
  }
  function extraNext(kind, my, account) {
    const run = core.extraRun;
    if (core.disposed || !run || run.account !== account) return;
    if (kind === 'checkup' && run.stage === 'checkup' && run.checkupSeq === my) {
      const st = core.machine.read();
      if (!(core.sweeps.checkup.phase === 'done' && core.sweeps.checkup.account === account && st.accountKey === account && core.memberShown(st))) { run.stage = 'aborted'; run.doneAt = now(); core.render(); return; }
      extraTake(run, core.sweeps.checkup);
      if (!run.officeSteps.length) { extraDone(run); return; }
      const was = core.sweeps.office.account === account ? core.sweeps.office : null, steps = run.officeSteps;
      const drop = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => !steps.includes(k)));
      run.prev = was;
      core.sweeps.office = { phase: 'running', step: 0, stepKey: steps[0], steps: [...steps], results: drop(was?.results), marks: drop(was?.marks),
        misses: (Array.isArray(was?.misses) ? was.misses : []).filter(k => !steps.includes(k)), missWhy: drop(was?.missWhy), lastRunAt: was ? was.lastRunAt : null, account, auto: true, extra: true };
      run.stage = 'office';
      run.officeSeq = ++core.sweepSeqs.office;
      core.render();
      void core.sweepRun('office', run.officeSeq, account);
      return;
    }
    if (kind === 'office' && run.stage === 'office' && run.officeSeq === my) {
      if (core.sweeps.office.phase === 'done' && core.sweeps.office.account === account) { extraTake(run, core.sweeps.office, run.officeSteps); extraDone(run); return; }
      // 도중에 멈춘 사무실 회차는 앞 회차의 판을 되살린다(다른 줄의 결과를 잃지 않게). 계정이 바뀌었으면 이미 비웠다
      if (run.prev && core.machine.read().accountKey === account && core.sweeps.office.phase !== 'running') core.sweeps.office = run.prev;
      run.stage = 'aborted'; run.doneAt = now(); core.render();
    }
  }
  /* 끝까지 돈 더하는 회차를 일정과 사무실 일지에 적는다. 한 회차가 PC를 1분 넘게 붙잡았으면 무겁다 */
  function extraDone(run) {
    run.stage = 'done'; run.doneAt = now();
    // 사무실 칸의 「마지막 최신화」는 모든 줄을 돈 회차의 때로 둔다. 앱을 켠 뒤 모든 줄을 돈 적이 없으면(앞 회차가 없으면) 비워 둔다(카본 검수 C2)
    if (run.officeSteps.length && core.sweeps.office.account === run.account && core.sweeps.office.extra === true) core.sweeps.office.lastRunAt = run.prev?.lastRunAt ?? null;
    core.sched.s = noteExtraDone(schedOf(run.account), { startedAt: run.startedAt, doneAt: run.doneAt, heavy: run.doneAt - run.startedAt > EXTRA_TIMING.busy });
    schedSave();
    core.officeNote(run.account, { b: 'guard', at: run.doneAt, k: run.read.length ? 'extra' : 'extra-fail', n: run.warn.length });
    core.render();
  }
  /* 사람이 전체 점검을 누르면 도는 더하는 회차를 멈춘다. 사무실 회차였으면 앞 회차의 판을 되살린다 */
  function extraAbort(account) {
    const run = core.extraRun;
    if (!extraLive(run, account)) return;
    const k = run.stage;
    core.sweepSeqs[k] += 1;
    // 앞 회차가 없던 사무실 회차는 처음 판으로 둔다. 끝까지 돌지 않은 판을 끝난 것으로 남기지 않는다(카본 검수 C5)
    core.sweeps[k] = k === 'office' ? run.prev || core.freshSweep() : { ...core.sweeps[k], phase: 'done', step: -1, stepKey: null };
    run.stage = 'aborted'; run.doneAt = now();
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    readPcAudit, extraOffs, extraAccount, extraRead, extraOf, extraReset, inspectRun, inspectRuntimeOnce, desk, deskWants, deskRead,
    deskReset, sweepMiss, sweepWait, sweepPause, sweepAlive, sweepStep, runTodaySweep, todayNext, schedOf, schedSave, syncSchedule,
    todaySchedule, extraLive, extraNext,
  });

  // 다리를 잇고 하위 화면이나 조종기를 세우는 문장. 모든 조각의 이름이 실린 뒤 원래 차례로 돈다
  return function init() {
    /* 점검실 · 사무실 원클릭이 더 읽는 판(2026-12-07): inspect(AI 도구와 PC 위생), std(솔리오 표준의 기능 모두), card(명세와 영수증 대조), billing(결제 비서).
       계정마다 따로 두고, 계정이 바뀌거나 로그아웃하면 바로 비운다. 읽기에 실패하면 앞 판을 지우지 않고, 로그인 거절이면 비운다 */
    // 정본 판(처음 설정의 「정본 비어 있음」)과 수집기 판(자료 모으기 꺼짐, 나라 없음). 수집기 판은 AI 직원 바뀜 알림이 오면 다시 읽는다(메뉴 정리 2단계 4-2절)
    core.canonReadApi = options.solioCanon && typeof options.solioCanon.snapshot === 'function' ? options.solioCanon : null;
    core.collectReadApi = options.office && typeof options.office.collectSnapshot === 'function'
      ? { snapshot: () => options.office.collectSnapshot(), ...(typeof options.office.onChanged === 'function' ? { onChanged: cb => options.office.onChanged(cb) } : {}) } : null;
    // 오늘 목록의 돈 줄(2026-12-16). 매출 장부의 오늘 요약을 읽고, 같은 길로 받은 돈과 영수증을 적는다(본체 revenue-today.cjs)
    core.moneyApi = options.billingAssistant && typeof options.billingAssistant.revenue === 'function'
      ? { snapshot: (owner, input = {}) => options.billingAssistant.revenue('today', owner, input) } : null;
    // 정해진 때에 솔리오가 스스로 한 일의 판(2026-12-17). 회차가 끝나거나 다른 창에서 바꾸면 본체가 알린다(본체 solio-bots.cjs)
    core.botsReadApi = options.solioBots && typeof options.solioBots.snapshot === 'function' ? options.solioBots : null;
    // 휴대폰 통화 읽기의 판(12-19 3판, 개발판). 상태와 수만 온다. 뒤 회차가 끝나거나 켜고 끄면 본체가 알린다(본체 solio-phone-calls.cjs)
    core.callsReadApi = options.solioCalls && typeof options.solioCalls.snapshot === 'function' ? options.solioCalls : null;
    // 본체의 시각이 바뀌었다는 알림이 오면 이미 맞춘 뒤라도 다시 대 본다. 시각 파일이 깨져 본체가 비우고 새로 시작했을 때 쓰시던 값을 다시 적는 길이다
    core.stdReadApi = core.std ? { snapshot: () => core.std.look('*'), onChanged: hear => core.std.onChanged(news => { if (!news?.ids?.length || news.ids.includes('bot-hours')) hours.done = ''; hear(news); }) } : null;
    core.EXTRA_API = { inspect: core.inspectApi, std: core.stdReadApi, card: core.cardApi, billing: core.billingApi, canon: core.canonReadApi, collect: core.collectReadApi, money: core.moneyApi, bots: core.botsReadApi, calls: core.callsReadApi };
    core.extra = { inspect: freshExtra(), std: freshExtra(), card: freshExtra(), billing: freshExtra(), canon: freshExtra(), collect: freshExtra(), money: freshExtra(), bots: freshExtra(), calls: freshExtra() };
  };
}
