// 원클릭 회차의 공통 흐름과 사무실 「한 번에 최신화」.
// 조립: ../orb-face.mjs
import { buildOneclickCockpit, cockpitAudit, cockpitHygiene, cockpitRuntime, SWEEP_STEPS } from '../solio-oneclick-hub.mjs';
import { REPLY_FEATURE } from '../office-auto-reply-model.mjs';
import { SWEEP_TIMING, SIX_HOURS } from './constants.mjs';

export function installOfficeSweep(core) {
  const { now, subs, readApi } = core;

  function runOneclickSweep(kind, { steps: stepsGiven = null, auto = false } = {}) {
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey) return false;
    const k = kind === 'office' || kind === 'checkup' ? kind : core.prog === 'office-oneclick' ? 'office' : 'checkup';
    // 도는 중에 다시 누르거나 다른 콕핏이 도는 중이면 받지 않는다(단추도 흐려져 있다)
    if (Object.values(core.sweeps).some(s => s.phase === 'running' && s.account === state.accountKey)) return false;
    const account = state.accountKey;
    const was = core.sweeps[k];
    if (k === 'checkup') {
      // 누른 순간 화면이 약속한 일(백업 여부, 비우기 여부)을 회차에 담는다. 02는 새 판이 이 약속을 넘으면 부탁하지 않는다(Fable 설계 검토 P1-3)
      const backupOn = core.programsFor(state, core.readScenes(state)).some(p => p.key === 'backup');
      const actions = buildOneclickCockpit({ backupOn, backupRaw: core.reads.backup.account === account ? core.reads.backup.result : null, now: now() }).actions;
      // 저절로 도는 회차는 읽기만 약속한다(메뉴 정리 2단계 2절)
      const promised = auto ? { backupOn, allowBackup: false, allowFree: false, auto: true } : { backupOn, allowBackup: !!actions?.backup, allowFree: !!actions?.free };
      const steps = Array.isArray(stepsGiven) && stepsGiven.length ? [...stepsGiven] : [...SWEEP_STEPS];
      core.sweeps.checkup = { phase: 'running', step: 0, stepKey: steps[0], steps, results: {}, lastRunAt: was.account === account ? was.lastRunAt : null, account, promised };
    } else {
      const steps = core.officeCockpitOf(state)?.steps || [];
      if (!steps.length) return false;
      core.sweeps.office = { phase: 'running', step: 0, stepKey: steps[0], steps: [...steps], results: {}, lastRunAt: was.account === account ? was.lastRunAt : null, account };
    }
    const my = ++core.sweepSeqs[k];
    core.render();
    void sweepRun(k, my, account);
    return true;
  }
  /* 회차가 도중에 끝나면(같은 계정에서 회원 판정만 잠깐 꺼진 때 따위) 아직 이 회차가 「점검하는 중」을 쥐고 있으면 스스로 닫는다.
     다른 회차가 넘겨받았으면(my !== sweepSeqs[kind]) 그 회차의 일이라 건드리지 않는다(Fable 설계 검토 P1-1) */
  async function sweepRun(kind, my, account) {
    try { await sweepLoop(kind, my, account); } finally {
      if (!core.disposed && my === core.sweepSeqs[kind] && core.sweeps[kind].phase === 'running') { core.sweeps[kind] = core.freshSweep(); core.render(); }
      core.todayNext(kind, my, account);
      core.extraNext(kind, my, account);
    }
  }
  async function sweepLoop(kind, my, account) {
    const alive = () => core.sweepAlive(my, account, kind);
    // 숨은 창에서 도는 회차는 단계 사이에 쉬지 않는다(메뉴 정리 2단계 2절)
    const gapNow = () => (core.prefersReducedMotion() || core.isHidden() ? 0 : SWEEP_TIMING.gap);
    const sw = () => core.sweeps[kind];
    const steps = [...(sw().steps || [])];
    for (let i = 0; i < steps.length; i++) {
      if (!alive()) return;
      const key = steps[i];
      sw().step = i; sw().stepKey = key;
      core.render();
      const started = now();
      const ctx = { miss: false, why: '' };
      core.sweepCtx = ctx;
      let result;
      try { result = await (kind === 'office' ? officeSweepStep(key, account, my) : core.sweepStep(key, account, my)); } catch { result = 'warn'; } finally { if (core.sweepCtx === ctx) core.sweepCtx = null; }
      if (!alive()) return;
      // 이번에 읽지 못한 것이 있는 단계는 끝냄으로 두지 않는다. 오른쪽 점검표와 오늘 한 줄이 같은 말을 하게 한다(카본 화면 검수 B2)
      if (result === 'done' && ctx.miss) result = 'warn';
      if (result !== 'skip' && ctx.miss) { sw().misses = [...new Set([...(sw().misses || []), key])]; sw().missWhy = { ...(sw().missWhy || {}), [key]: ctx.why || 'none' }; }
      const left = gapNow() - (now() - started);
      if (left > 0) await core.sweepPause(left);
      if (!alive()) return;
      sw().results = { ...sw().results, [key]: result };
      sw().marks = { ...(sw().marks || {}), [key]: kind === 'office' ? officeSweepMark(key) : sweepMark(key) };
      core.render();
    }
    if (!alive()) return;
    Object.assign(sw(), { phase: 'done', step: -1, stepKey: null, lastRunAt: now() });
    core.render();
  }
  /* ── 사무실 원클릭 「한 번에 최신화」(2026-12-07 설계 2.2절, 0절 P1-10) ──
     01 일감과 고객 문의를 다시 읽고, 02 SNS 상태는 이 PC의 진단 도구로 새로 재고(볼 계정만), 03 내 사이트 생존을 확인하고,
     04 사업계획서와 조사관 판을 다시 읽고, 05 시스템 건강을 다시 잰다(볼 계정만). SNS와 시스템 건강이 끝 시간 안에 끝나지 않으면
     그 칸을 「최신화 중」으로 남기고, 실제로 끝나면 판을 다시 읽어 경고를 걷는다 */
  function officeRefreshSettle() {
    const running = core.extra.inspect.snap?.running;
    if (core.officeRefresh.sns && Array.isArray(running) && !running.includes('office:sns')) { core.officeRefresh.sns = null; void core.syncRead('health', { again: true }); core.render(); }
  }
  /* 끝 시간이 지나도 버리지 않고 끝을 기다리는 일. 끝나면 done을 부른다.
     always는 회차가 버려졌어도(계정 바뀜 · 로그아웃) 꼭 해야 하는 뒷정리다(시스템 건강의 「재는 중」 풀기 따위) */
  function keepWaiting(target, promise, account, done, always = null) {
    const token = {};
    core.officeRefresh[target] = token;
    void Promise.resolve(promise).catch(() => null).then(value => {
      try { always?.(value); } catch { /* 뒷정리 실패는 화면을 막지 않는다 */ }
      if (core.disposed || core.officeRefresh[target] !== token) { if (!core.disposed) core.render(); return; }
      core.officeRefresh[target] = null;
      if (core.machine.read().accountKey !== account) { core.render(); return; }
      done(value);
      core.render();
    });
  }
  /* 이 단계에서 읽지 못한 쪽을 적어 둔다. 그쪽이 새로 정상이 되어야 경고를 걷는다(점검실 01의 warnWhy와 같다).
     main은 그 칸의 주 판(사무실, 사업계획서, 사이트), desk는 부서 판, visits는 방문자 분석이다 */
  function warnWhy(key, why) { core.sweeps.office.warnWhy = { ...(core.sweeps.office.warnWhy || {}), [key]: why }; }
  async function officeSweepStep(key, account, my) {
    const alive = () => core.sweepAlive(my, account, 'office');
    const state = core.machine.read();
    if (key === 'todo') {
      if (!readApi.office && !subs && !readApi.backup) return 'skip';
      // 사업계획서는 04 줄이 다시 읽어 판정한다. 여기서는 곁 읽기라 답이 늦어도 이 줄을 읽지 못한 것으로 세지 않는다(카본 화면 검수 B2)
      const [o] = await Promise.all([
        readApi.office ? core.sweepWait(() => core.syncRead('office', { again: true, force: true }), SWEEP_TIMING.todo) : Promise.resolve(null),
        readApi.bizplan ? core.sweepWait(() => core.syncRead('bizplan', { again: true }), SWEEP_TIMING.todo, { quiet: true }) : Promise.resolve(null),
      ]);
      if (!alive()) return 'skip';
      const d = readApi.office && core.reads.office.account === account ? await core.sweepWait(() => core.deskRead({ again: true }), SWEEP_TIMING.todo) : null;
      if (!alive()) return 'skip';
      warnWhy('todo', { main: !!o && (o.timeout || o.error || !o.value), desk: !!d && (d.timeout || d.error || !d.value), deskRef: core.desk.lastGot });
      // 다시 읽기가 답 없이 끝났으면(syncRead가 null) 앞에 받은 판이 남아 있어도 이번에 확인한 것이 아니다
      if (o && (o.timeout || o.error || !o.value)) { core.sweepMiss('none'); return 'warn'; }
      // 부서 판(답장 초안 따위)을 다시 읽지 못했으면 이번에 확인한 것이 아니다(4회차 GPT GA2)
      if (d && (d.timeout || d.error)) return 'warn';
      const res = core.reads.office.account === account ? core.reads.office.result : null;
      // 사무실이 오류로 답했으면 읽지 못한 것이다(4회차 GPT GA1)
      if (res && res.ok === false && res.code !== 'NOT_ALLOWED') { core.sweepMiss('error'); return 'warn'; }
      // 답장 초안 판이 오류로 답했거나 오지 않았으면 이 줄이 읽지 못한 것이다. 사업 조사 줄은 답장 판을 보지 않는다(GPT 화면 검수 GB1)
      if (d) {
        const got = core.desk.account === account && Array.isArray(core.desk.lastGot) ? core.desk.lastGot : [];
        const unread = core.deskWants(res).filter(w => w.feature === REPLY_FEATURE).some(w => {
          const g = got.find(x => x.feature === w.feature && x.deptId === w.deptId);
          return !g || !g.snap || typeof g.snap !== 'object' || g.snap.ok === false;
        });
        if (unread) { core.sweepMiss('error'); return 'warn'; }
      }
      return 'done';
    }
    if (key === 'sns') {
      if (!readApi.health) return 'skip';
      // 이 PC의 진단 도구로 새로 잰다(본체가 볼 계정과 운영 사본을 다시 확인한다). 도구를 부를 수 없는 PC는 판만 다시 읽는다
      const api = core.inspectApi && typeof core.inspectApi.refreshOffice === 'function' ? core.inspectApi : null;
      core.officeRefreshFail.sns = null;
      if (api) {
        const job = Promise.resolve().then(() => api.refreshOffice({ target: 'sns' })).catch(() => null);
        const o = await core.sweepWait(() => job, SWEEP_TIMING.sns);
        if (!alive()) return 'skip';
        if (o.timeout) {
          // 기다린 최신화가 실패로 끝나면(답 없음, ok:false) 판을 다시 읽어도 경고를 걷지 않는다(GPT 검수 GA3).
          // 표는 always에서 남긴다. inspect 변경 알림이 먼저 기다림을 풀어 done이 불리지 않아도 실패가 남는다
          const failedOf = v => !v || (v.ok === false && v.code !== 'NOT_ALLOWED');
          keepWaiting('sns', job, account, () => { void core.syncRead('health', { again: true }); }, v => { if (failedOf(v)) core.officeRefreshFail.sns = account; });
          return 'warn';
        }
        await core.sweepWait(() => core.syncRead('health', { again: true }), SWEEP_TIMING.todo);
        if (!alive()) return 'skip';
        const v = o.value;
        if (!v || (v.ok === false && v.code !== 'NOT_ALLOWED')) { core.sweepMiss(v ? 'error' : 'none'); return 'warn'; }
      } else {
        // 판만 다시 읽는 PC도 답을 본다. 답이 없거나 오류로 답했으면 이번에 읽지 못한 것이다(카본 화면 검수 B2)
        const ro = await core.sweepWait(() => core.syncRead('health', { again: true, force: true }), SWEEP_TIMING.todo);
        if (!alive()) return 'skip';
        if (ro.timeout || ro.error) return 'warn';
        if (!ro.value || (ro.value.ok === false && ro.value.code !== 'NOT_ALLOWED')) { core.sweepMiss(ro.value ? 'error' : 'none'); return 'warn'; }
      }
      const h = core.readScene('health', core.machine.read());
      return !h.visible || h.problem || h.stale ? 'warn' : 'done';
    }
    if (key === 'site') {
      // 생존 점검(po)과 방문자 분석(vo)을 따로 받아 둘 다 본다(GPT 검수 GA5)
      const probeOn = !!core.siteProbeApi && typeof core.siteProbeApi.run === 'function';
      const visitsOn = !!readApi.visits && core.programsFor(state, core.readScenes(state)).some(p => p.key === 'visits');
      if (!probeOn && !visitsOn) return 'skip';
      const [po, vo] = await Promise.all([
        probeOn ? core.sweepWait(() => core.siteProbeApi.run(), SWEEP_TIMING.site) : Promise.resolve(null),
        visitsOn ? core.sweepWait(() => core.syncRead('visits', { again: true, force: true }), SWEEP_TIMING.site) : Promise.resolve(null),
      ]);
      if (!alive()) return 'skip';
      // 판 다시 읽기에도 끝 시간을 건다(GPT 검수 GA11)
      const so = await core.sweepWait(() => core.extraRead('site'), SWEEP_TIMING.site);
      if (!alive()) return 'skip';
      const bad = o => !!o && (o.timeout || o.error || o.value?.ok === false);
      // 방문자 분석이 답 없이 끝났으면 앞에 받은 정상 판이 남아 있어도 이번에 확인한 것이 아니다
      const visitsBad = visitsOn && (bad(vo) || !vo.value || (core.reads.visits.account === account && core.reads.visits.result?.ok === false));
      warnWhy('site', { main: (probeOn && bad(po)) || !!(so.timeout || so.error), visits: visitsBad, visitsRef: core.reads.visits.result });
      if (probeOn && bad(po)) { core.sweepMiss('error'); return 'warn'; }
      if (visitsBad) { core.sweepMiss(bad(vo) || vo.value ? 'error' : 'none'); return 'warn'; }
      return 'done';
    }
    if (key === 'biz') {
      // 사람이 누른 점검은 솔리오가 정본으로 모으는 일을 이번 몫에 한 번 더 열어 둔다(본체가 몫마다 한 번만 받는다, 메뉴 정리 2단계 3-5절).
      // 저절로 도는 회차는 부르지 않는다. 답을 기다리지 않고, 답이 없어도 이 줄을 읽지 못한 것으로 세지 않는다
      if (core.sweeps.office.auto !== true && typeof readApi.office?.collectAct === 'function') void core.sweepWait(() => readApi.office.collectAct('nudge', { accountKey: account }), SWEEP_TIMING.biz, { quiet: true });
      // 처음 설정 줄을 고를 정본과 수집기 판도 다시 읽는다(메뉴 정리 2단계 4-2절). 답이 없어도 이 줄을 읽지 못한 것으로 세지 않는다
      const side = Promise.all(['canon', 'collect', 'money', 'bots'].map(k => core.sweepWait(() => core.extraRead(k), SWEEP_TIMING.biz, { quiet: true })));
      const [bo, doRes] = await Promise.all([
        readApi.bizplan ? core.sweepWait(() => core.syncRead('bizplan', { again: true, force: true }), SWEEP_TIMING.biz) : Promise.resolve(null),
        readApi.office ? core.sweepWait(() => core.deskRead({ again: true }), SWEEP_TIMING.biz) : Promise.resolve(null),
      ]);
      await side;
      if (!alive()) return 'skip';
      warnWhy('biz', { main: !!bo && (bo.timeout || bo.error || !bo.value), desk: !!doRes && (doRes.timeout || doRes.error || !doRes.value), deskRef: core.desk.lastGot });
      // 사업계획서와 부서 조사관 판을 모두 본다(GPT 검수 GA5). 답 없이 끝난 다시 읽기도 확인하지 못한 것이다(아스트라 설계 검토)
      if (bo && (bo.timeout || bo.error || !bo.value)) { core.sweepMiss('none'); return 'warn'; }
      if (readApi.bizplan && core.reads.bizplan.account === account && core.reads.bizplan.result?.ok === false && core.reads.bizplan.result?.code !== 'NOT_ALLOWED') { core.sweepMiss('error'); return 'warn'; }
      if (readApi.office && typeof readApi.office.featureSnapshot === 'function') {
        if (!doRes || doRes.timeout || doRes.error) { core.sweepMiss('none'); return 'warn'; }
        // 조사관(경쟁사, 공모전, 오픈소스) 가운데 판이 깨졌거나 읽지 못한 곳이 있으면 확인 필요다. 읽기에 실패한 판은 deskRead가 앞 판으로 남기므로 이번 답을 직접 본다
        const res = core.reads.office.account === account ? core.reads.office.result : null;
        const wants = core.deskWants(res).filter(w => w.feature !== REPLY_FEATURE);
        const got = core.desk.account === account && Array.isArray(core.desk.lastGot) ? core.desk.lastGot : [];
        // 깨진 판을 만나도 뒤의 판까지 다 본다. 뒤에서 읽지 못한 판이 다시 보기 장부에 남아야 한다(GPT 화면 검수 GB2)
        let broken = false;
        for (const w of wants) {
          const g = got.find(x => x.feature === w.feature && x.deptId === w.deptId);
          if (!g || !g.snap || typeof g.snap !== 'object' || g.snap.ok === false) { core.sweepMiss('error'); return 'warn'; }
          if (g.snap.broken) broken = true;
        }
        if (broken) return 'warn';
      }
      return 'done';
    }
    if (key === 'rsi') {
      const api = readApi.rsi;
      if (!api) return 'skip';
      // 시스템 건강 방에서 이미 재는 중이면 그 끝을 기다리지 않고 판만 다시 읽는다(한 번에 한 동작)
      if (typeof api.refresh === 'function' && !core.rsi.busy) {
        // 요청마다 고유 표(rsiToken)를 건다. 뒤늦게 끝난 옛 요청이 새 요청의 「재는 중」을 풀지 못한다(GPT 검수 GA2)
        const rsiToken = {};
        core.rsi.busy = 'rsi-refresh'; core.rsi.target = ''; core.rsi.notice = null; core.rsi.token = rsiToken;
        core.render();
        const job = Promise.resolve().then(() => api.refresh()).catch(() => ({ ok: false }));
        // 「재는 중」은 이 회차가 버려져도 본체의 답이 오면 꼭 푼다. 판은 그 계정이 그대로일 때만 넣는다
        const unbusy = () => { if (core.rsi.busy === 'rsi-refresh' && core.rsi.token === rsiToken) { core.rsi.busy = ''; core.rsi.target = ''; core.rsi.token = null; } };
        const finish = (result, reread = true) => {
          unbusy();
          if (core.machine.read().accountKey !== account) return;
          const fresh = result?.snapshot;
          if (core.reads.rsi.account === account && fresh && typeof fresh === 'object' && fresh.ok === true && fresh.available === true) core.reads.rsi.result = fresh;
          if (reread) void core.syncRead('rsi', { again: true });
        };
        core.officeRefreshFail.rsi = null;
        const o = await core.sweepWait(() => job, SWEEP_TIMING.rsi);
        if (o.timeout) {
          if (alive()) { keepWaiting('rsi', job, account, finish, v => { unbusy(); if (!v || v.ok === false) core.officeRefreshFail.rsi = account; }); return 'warn'; }
          void job.then(result => { finish(result); if (!core.disposed) core.render(); }, () => {});
          return 'skip';
        }
        // 회차가 살아 있으면 다시 읽기는 아래에서 한 번만 하고 그 끝을 기다린다. finish가 먼저 시작하면 기다릴 것이 없이 옛 판으로 판정한다
        const live = alive();
        finish(o.value, !live);
        if (!live) return 'skip';
        const ro = await core.sweepWait(() => core.syncRead('rsi', { again: true, force: true }), SWEEP_TIMING.todo);
        if (!alive()) return 'skip';
        if (!o.value || o.value.ok === false) { core.sweepMiss(o.value ? 'error' : 'none'); return 'warn'; }
        if (ro.timeout || ro.error) return 'warn';
        // 다시 읽기가 답 없이 끝나도 재기가 새 판을 함께 돌려줬으면 그 판으로 본다
        if (ro.value ? ro.value.ok === false : o.value.snapshot?.ok !== true) { core.sweepMiss(ro.value ? 'error' : 'none'); return 'warn'; }
      } else {
        // 판만 다시 읽을 때도 답을 본다. 답이 없거나 오류로 답했으면 이번에 읽지 못한 것이다(카본 화면 검수 B2)
        const ro = await core.sweepWait(() => core.syncRead('rsi', { again: true, force: true }), SWEEP_TIMING.todo);
        if (!alive()) return 'skip';
        if (ro.timeout || ro.error) return 'warn';
        if (!ro.value || ro.value.ok === false) { core.sweepMiss(ro.value ? 'error' : 'none'); return 'warn'; }
      }
      const h = core.readScene('rsi', core.machine.read());
      return !h.visible || h.problem ? 'warn' : 'done';
    }
    return 'skip';
  }
  /* 사무실 단계가 끝난 때와 그때의 판. 점검 뒤에 그 칸의 판이 새로 왔는지 견준다 */
  function officeSweepMark(key) {
    const ref = key === 'sns' ? core.reads.health.result : key === 'rsi' ? core.reads.rsi.result : key === 'site' ? core.extra.site.snap : key === 'todo' ? core.reads.office.result : key === 'biz' ? core.reads.bizplan.result : null;
    const stamp = key === 'sns' ? healthStamp(core.reads.health.result) : key === 'rsi' ? rsiStamp(core.reads.rsi.result) : null;
    return { at: now(), ref, stamp, why: core.sweeps.office.warnWhy?.[key] || null };
  }
  /* 판이 실제로 새로 쓰인 시각. 실패한 뒤 같은 옛 요약을 다시 읽어 객체만 바뀐 판은 같은 시각이라 새 판으로 치지 않는다(GPT 검수 GA3) */
  function healthStamp(res) {
    const s = res?.summary;
    const at = s?.만든때 || s?.만든시각 || res?.checkedAt || null;
    if (!at) return null;
    // 게시 숫자를 읽은 때(숫자)도 함께 견준다. 요약은 그대로여도 숫자만 새로 읽은 판이 있다
    let nums = '';
    try { nums = s?.숫자 && typeof s.숫자 === 'object' ? JSON.stringify(s.숫자) : ''; } catch { nums = ''; }
    return `${at}|${nums}`;
  }
  function rsiStamp(res) {
    const s = res?.summary;
    return s?.generatedAt || s?.checkedAt || res?.checkedAt || s?.latest?.at || null;
  }
  /* 이번 stamp가 표시(mark)의 것과 달라야 새 판이다. 표시에 stamp가 없었으면 새 stamp가 있기만 하면 된다 */
  const stampMoved = (was, next) => next !== null && next !== undefined && next !== was;
  /* 부서 판이 지금 모두 정상인가. reply가 참이면 답장 초안, 거짓이면 조사관(경쟁사, 공모전, 오픈소스)을 본다. 부서 판을 읽는 다리가 없으면 볼 것이 없다.
     읽기에 실패한 판은 desk.list에 앞 판으로 남으므로 마지막 답(lastGot)을 직접 본다 */
  function deskHealed(reply, why, account) {
    if (typeof readApi.office?.featureSnapshot !== 'function') return true;
    const res = core.reads.office.account === account ? core.reads.office.result : null;
    if (!boardOk(res) || (why?.desk && core.desk.lastGot === why.deskRef)) return false;
    const got = core.desk.account === account && Array.isArray(core.desk.lastGot) ? core.desk.lastGot : [];
    return core.deskWants(res).filter(w => (w.feature === REPLY_FEATURE) === reply).every(w => {
      const s = got.find(x => x.feature === w.feature && x.deptId === w.deptId)?.snap;
      return !!s && typeof s === 'object' && s.ok !== false && (reply || !s.broken);
    });
  }
  /* 주 판이 정상인가. 볼 수 없는 계정(NOT_ALLOWED)은 단계의 판정과 같이 실패로 치지 않는다 */
  const boardOk = r => !!r && (r.ok !== false || r.code === 'NOT_ALLOWED');
  /* 사무실 최신화가 남긴 경고 가운데, 그 뒤 새로 온 판이 정상인 칸의 경고는 걷는다. 아직 최신화 중인 칸은 걷지 않는다 */
  function officeHealed(key, mark, account) {
    const state = core.machine.read();
    if (key === 'sns') {
      if (core.officeRefresh.sns || core.officeRefreshFail.sns === account || core.reads.health.account !== account || core.reads.health.result === mark.ref) return false;
      if (!stampMoved(mark.stamp, healthStamp(core.reads.health.result))) return false;
      const h = core.readScene('health', state); return h.visible && !h.problem && !h.stale;
    }
    if (key === 'rsi') {
      if (core.officeRefresh.rsi || core.officeRefreshFail.rsi === account || core.reads.rsi.account !== account || core.reads.rsi.result === mark.ref) return false;
      if (!stampMoved(mark.stamp, rsiStamp(core.reads.rsi.result))) return false;
      const h = core.readScene('rsi', state); return h.visible && !h.problem;
    }
    // 아래 세 칸은 주 판과 곁 판이 모두 정상이어야 걷는다. 읽지 못했던 쪽은 그 뒤에 새로 온 판이어야 한다
    const why = mark.why, mainFresh = !why || !!why.main;
    if (key === 'site') {
      const s = core.extraOf('site', state), probeOn = !!core.siteProbeApi && typeof core.siteProbeApi.run === 'function';
      if (mainFresh ? !(s && s !== mark.ref && s.ok !== false && Number.isFinite(s.checkedAt) && s.checkedAt > mark.at) : probeOn && s?.ok === false) return false;
      // 읽기에 실패한 방문자 분석은 방 목록에서 빠질 수 있으므로 까닭으로도 본다
      const visitsOn = !!readApi.visits && core.programsFor(state, core.readScenes(state)).some(p => p.key === 'visits');
      if (!why?.visits && !visitsOn) return true;
      const v = core.reads.visits.account === account ? core.reads.visits.result : null;
      return !!v && v.ok !== false && !(why?.visits && v === why.visitsRef);
    }
    if (key === 'todo') {
      const r = core.reads.office.account === account ? core.reads.office.result : null;
      return (!readApi.office || (boardOk(r) && !(mainFresh && r === mark.ref))) && deskHealed(true, why, account);
    }
    if (key === 'biz') {
      const r = core.reads.bizplan.account === account ? core.reads.bizplan.result : null;
      return (!readApi.bizplan || (boardOk(r) && !(mainFresh && r === mark.ref))) && deskHealed(false, why, account);
    }
    return false;
  }
  /* 단계가 끝난 때와 그때의 판. 점검 뒤에 그 칸의 자료가 새로 왔는지 견준다 */
  function sweepMark(key) {
    // ver: 업데이트를 본체가 실제로 확인한 횟수. pcProfile: 그때의 PC 사양 판. why: 01이 경고로 끝난 까닭(sweep.warnWhy.pc)
    return { at: now(), ref: key === 'pc' ? core.pcAuditState.snap : key === 'update' ? core.rooms.updateSnapshot?.() || null : null,
      ...(key === 'update' ? { ver: core.rooms.updateVerified?.() ?? 0 } : {}), ...(key === 'pc' ? { pcProfile: core.rooms.pcSnapshot?.() || null, why: core.sweeps.checkup.warnWhy?.pc || null, inspect: core.extra.inspect.snap } : {}),
      ...(key === 'runtime' ? { inspect: core.extra.inspect.snap } : {}) };
  }
  /* 점검이 남긴 경고 가운데, 그 뒤에 새로 온 자료로 정상이 된 칸의 경고는 걷는다(GPT 3차 검수 GB8).
     예: 원클릭의 업데이트 확인이 실패한 뒤 설정에서 다시 확인해 최신을 받았으면 04는 최신이다.
     새 자료가 오지 않았으면(끝 시간을 넘긴 요청 뒤 같은 옛 판, 실패한 확인 뒤 남은 옛 구독 판) 경고를 그대로 둔다 */
  function sweepHealed(key, mark, account) {
    if (key === 'pc') {
      // 실패했던 쪽이 새로 정상이 되어야 걷는다. 사양 읽기 실패는 새 사양으로, 진단 실패는 새 진단으로 본다(Fable 설계 검토 P2-3)
      const why = mark.why || { audit: true, profile: false };
      if (why.profile) {
        const prof = core.rooms.pcSnapshot?.() || null;
        if (!prof || prof === mark.pcProfile || prof.ok === false) return false;
      }
      if (why.audit) {
        const snap = core.pcAuditState.account === account ? core.pcAuditState.snap : null;
        if (!snap || snap === mark.ref || snap.ok === false) return false;
        const a = cockpitAudit(snap);
        if (!a || !a.complete || a.bad || a.caution || a.blind) return false;
      }
      // 비밀키 위생은 그 뒤 새로 잰 판이 위험 없이(양호 또는 점검할 폴더 없음) 왔을 때만 걷는다
      if (why.hygiene) {
        const snap = core.extra.inspect.account === account ? core.extra.inspect.snap : null;
        if (!snap || snap === mark.inspect || !(snap.checkedAt?.pcHygiene > mark.at)) return false;
        if (!['ok', 'none'].includes(cockpitHygiene(snap).status)) return false;
      }
      return !!(why.audit || why.profile || why.hygiene);
    }
    if (key === 'runtime') {
      const snap = core.extra.inspect.account === account ? core.extra.inspect.snap : null;
      if (!snap || snap === mark.inspect || !(snap.checkedAt?.aiRuntime > mark.at)) return false;
      return cockpitRuntime({ inspect: snap, workflowMap: core.wfMap.raw?.() || null, workflowBoard: core.reads.workflows.account === account ? core.reads.workflows.result : null }).tone !== 'warn';
    }
    // 설정 방을 열 때 읽은 본체의 옛 판(상태 조회)으로는 걷지 않는다. 점검 뒤에 본체가 실제로 확인을 마친 최신이어야 한다(Fable 설계 검토 P2-1)
    if (key === 'update') { const u = core.rooms.updateSnapshot?.() || null; return !!u && u.state === 'current' && (core.rooms.updateVerified?.() ?? 0) > (mark.ver ?? 0); }
    if (key === 'ai') {
      const at = core.sol.account === account ? core.sol.snapshot?.check?.at : null;
      return typeof at === 'number' && at > mark.at && now() - at <= SIX_HOURS && !core.sol.rereadFailed && !core.sol.error && core.sol.snapshot?.ok !== false;
    }
    if (key === 'backup') {
      const raw = core.reads.backup.account === account ? core.reads.backup.result : null;
      const last = Date.parse(raw?.status?.lastBackupAt || ''), oc = raw?.oneclick;
      const answered = oc && oc.result === 'done' && oc.free?.result !== 'failed' ? Date.parse(oc.answeredAt || '') : NaN;
      return raw?.status?.state === 'safe' && ((Number.isFinite(last) && last > mark.at) || (Number.isFinite(answered) && answered > mark.at));
    }
    return false;
  }
  function sweepShown(account, kind = 'checkup') {
    const sweep = core.sweeps[kind];
    if (sweep.account !== account) return null;
    const marks = sweep.marks || {};
    const healed = kind === 'office' ? officeHealed : sweepHealed;
    let results = sweep.results;
    for (const key of Object.keys(results || {})) {
      if (results[key] !== 'warn' || !marks[key] || !healed(key, marks[key], account)) continue;
      results = { ...results, [key]: 'done' };
    }
    return results === sweep.results ? sweep : { ...sweep, results };
  }
  function sweepStop() {
    core.resetOps(null);
    core.resetAgenda(null);
    for (const k of Object.keys(core.sweeps)) { core.sweepSeqs[k] += 1; core.sweeps[k] = core.freshSweep(); }
    // 앞 계정의 오늘 회차와 열린 시트를 버린다. 늦게 끝난 회차는 회차 번호가 달라 다음 단계를 잇지 못한다
    core.todayRun = null; core.todayNote = ''; core.extraRun = null;
    core.officeRefresh.sns = null; core.officeRefresh.rsi = null;
    core.officeRefreshFail.sns = null; core.officeRefreshFail.rsi = null;
    // 앞 계정의 「재는 중」이 새 계정에 남지 않게 한다. 뒤늦게 끝난 옛 요청은 표(token)가 달라 새 요청을 풀지 못한다
    core.rsi.busy = ''; core.rsi.target = ''; core.rsi.token = null;
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, { runOneclickSweep, sweepRun, officeRefreshSettle, sweepShown, sweepStop });
}
