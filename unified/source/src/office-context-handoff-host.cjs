'use strict';
// 사무실 세션의 「책상 정리」(문맥 80% 이어받기) 본체 자리. office-context-handoff.cjs의 상태 기계를 회원마다 하나씩 둔다.
// - 회원은 officeCall이 넘긴 로그인 묶음({synk_user_id, sessionGeneration})뿐이다. 화면이 보낸 계정은 받지 않는다.
// - 장부는 userData/OfficeHandoff/m-<회원 지문>/ 아래에 둔다. 화면에 주는 것은 세션마다 사용률 · 상태 · 다음 세션 번호 · 고친 시각뿐이다.
// - spawnNext({account, sessionId, parentSessionId, provider, packet, packetHash, operationId, signal, isCurrent})는 main이 주입한다.
//   예약된 다음 세션 번호(sessionId)를 그대로 {sessionId}로 돌려줘야 완료다(office-context-handoff.cjs run 계약). account는 그 기계의 회원 로그인 묶음이다.
// - 계정 전환 경합(P0-4): 기다림마다(ensure · get · run 앞뒤) 지금 로그인 묶음을 다시 보고, 바뀌었으면 AUTH_CHANGED로 멈추고 메모리 상태를 고치지 않는다.
// - 다음 세션을 띄우는 어댑터(spawnNext)가 없으면 꾸러미까지 검증한 뒤 failed_fallback(NO_SPAWN_ADAPTER)로 멈춘다. 손님이 직접 이어 간다.
const path = require('node:path');
const {createHash} = require('node:crypto');
const {AsyncLocalStorage} = require('node:async_hooks');
const {createHandoffMachine, usageRatio} = require('./office-context-handoff.cjs');

const SESSION = /^[a-zA-Z0-9_-]{1,128}$/;
const MEMBER = /^[A-Za-z0-9_-]{8,80}$/;
const PROVIDERS = ['claude', 'codex'];
const MAX_SESSIONS = 200;
const fail = code => ({ok: false, code});
const line = (v, max = 2000) => typeof v === 'string' && v.trim() && v.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const memberOf = a => typeof a?.synk_user_id === 'string' && MEMBER.test(a.synk_user_id) ? a.synk_user_id : null;

function createOfficeContextHandoffHost({userData, onChanged = () => {}, now = Date.now, spawnNext, threshold = 0.8, machineOptions = {}, isCurrent: liveLogin, getAuthState}) {
  if (typeof userData !== 'string' || !path.isAbsolute(userData)) throw new TypeError('Invalid handoff host options');
  // 본체가 지금 로그인을 알려 주는 길(isCurrent(account) 또는 getAuthState())이 주입되었거나 accountChanged가 한 번이라도 불렸으면
  // 「로그인 없음(current === null)」은 모두 거절이다. 로그아웃 뒤 이전 회원의 기계가 돌지 않게 한다(R2A-P0-1)
  let initialized = typeof liveLogin === 'function' || typeof getAuthState === 'function';
  const live = a => {
    if (typeof liveLogin === 'function') { try { if (liveLogin(a) !== true) return false; } catch { return false; } }
    if (typeof getAuthState === 'function') {
      let st; try { st = getAuthState(); } catch { return false; }
      if (st?.signedIn !== true || st.account?.synk_user_id !== a?.synk_user_id || st.sessionGeneration !== a?.sessionGeneration) return false;
    }
    return true;
  };
  const machines = new Map(); // member -> machine
  const accounts = new Map(); // member -> 마지막으로 허락한 로그인 묶음(부름이 겹쳤는지 볼 때만 쓴다. spawnNext에는 heldFlow의 고정 묶음을 넘긴다)
  const status = new Map(); // member -> Map(sessionId -> view)
  const heldFlow = new AsyncLocalStorage(); // 기계를 돌린 부름의 고정된 로그인 묶음
  let current = null; // {member, generation}
  function changed() { try { onChanged(); } catch {} }
  function machineOf(member) {
    if (!machines.has(member)) {
      // 어댑터는 그 회원의 로그인 묶음이 아직 지금일 때만 새 세션을 띄운다
      // held는 이 기계를 부른 책상 정리의 로그인 묶음(회원 + 로그인 회차)이다. 제출 직전과 어댑터의 매 확인에서 지금 로그인과 같은지 다시 본다
      // 3차 P1-4: 가변 accounts 맵에서 다시 꺼내지 않는다. 기계를 돌린 부름(triggerHandoff · observeUsage)이 시작할 때 고정한
      // held 묶음이 비동기 흐름(heldFlow)으로 그대로 따라온다. 흐름 밖의 부름이나 다른 회원의 묶음은 거절한다
      const spawn = typeof spawnNext === 'function' ? args => {
        const account = heldFlow.getStore();
        const held = () => !!account && memberOf(account) === member && allowed(account) === member;
        if (!held()) throw Object.assign(new Error('AUTH_CHANGED'), {code: 'AUTH_CHANGED'});
        const isCurrent = async () => {
          if (!held()) return false;
          if (typeof args.isCurrent === 'function' && !await args.isCurrent()) return false;
          return held();
        };
        return spawnNext({...args, account, isCurrent});
      } : null;
      machines.set(member, createHandoffMachine({directory: path.join(userData, 'OfficeHandoff', 'm-' + createHash('sha256').update(member).digest('hex')),
        threshold, now, ...(spawn ? {spawnNext: spawn} : {}), ...machineOptions}));
    }
    return machines.get(member);
  }
  function remember(member, sessionId, row, ratio) {
    let views = status.get(member);
    if (!views) status.set(member, views = new Map());
    const before = views.get(sessionId);
    views.delete(sessionId);
    views.set(sessionId, {ratio: Number.isFinite(ratio) ? Math.round(ratio * 1000) / 1000 : before?.ratio ?? null,
      state: typeof row?.state === 'string' ? row.state : before?.state ?? 'idle', nextSessionId: row?.nextSessionId ?? null,
      reason: typeof row?.reason === 'string' ? row.reason : null, updatedAt: now()});
    while (views.size > MAX_SESSIONS) views.delete(views.keys().next().value);
    changed();
    return views.get(sessionId);
  }
  // 지금 로그인 묶음과 다른 계정의 부름은 받지 않는다
  const same = (a, b) => !!a && !!b && memberOf(a) === memberOf(b) && a.sessionGeneration === b.sessionGeneration;
  const allowed = a => {
    const m = memberOf(a);
    if (!m) return null;
    if (!current) return initialized ? null : m;
    if (current.member !== m || current.generation !== a.sessionGeneration) return null;
    return live(a) ? m : null;
  };
  const authChanged = () => fail('AUTH_CHANGED');

  async function snapshot(account) {
    const member = allowed(account);
    if (!member) return fail('ACCOUNT');
    const views = status.get(member) || new Map();
    return {ok: true, threshold, sessions: Object.fromEntries([...views].map(([id, v]) => [id, {...v}]))};
  }

  async function ensure(machine, sessionId, provider) {
    try { await machine.register({sessionId, provider, launchedBy: 'solio'}); }
    catch (e) { if (e?.code !== 'SESSION_CONFLICT') throw e; }
  }

  /* 본체가 세션 기록에서 읽은 사용량을 넘긴다. source(꾸러미를 만드는 함수 · 값)가 있으면 80%에서 바로 책상 정리를 한다 */
  async function observeUsage(account, sessionId, usage, source) {
    const member = allowed(account);
    if (!member) return fail('ACCOUNT');
    const fixed = Object.freeze({...account});
    if (typeof sessionId !== 'string' || !SESSION.test(sessionId) || sessionId.startsWith('solio-next-')) return fail('VALUE');
    let ratio;
    try { ratio = usageRatio(usage); } catch { return fail('VALUE'); }
    const provider = PROVIDERS.includes(usage?.provider) ? usage.provider : 'claude';
    const counters = {input: usage.input, cacheRead: usage.cacheRead ?? 0, output: usage.output ?? 0, contextWindow: usage.contextWindow};
    const still = () => allowed(account) === member;
    try {
      accounts.set(member, account);
      const machine = machineOf(member);
      await ensure(machine, sessionId, provider);
      if (!still()) return authChanged();
      const row = source === undefined ? await machine.observe(sessionId, counters) : await heldFlow.run(fixed, () => machine.handleUsage(sessionId, counters, source));
      if (!still()) return authChanged();
      return {ok: true, sessionId, ...remember(member, sessionId, row, ratio)};
    } catch (e) { return fail(typeof e?.code === 'string' ? e.code : 'HANDOFF_STORAGE'); }
  }

  /* 화면의 「책상 정리」 단추. 문맥이 기준을 넘은 세션만 이어받기 꾸러미를 쓴다 */
  async function triggerHandoff(account, input) {
    const member = allowed(account);
    if (!member) return fail('ACCOUNT');
    const {sessionId, provider, summary, nextSteps = [], changedFiles = [], firstCheckCommand} = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    if (typeof sessionId !== 'string' || !SESSION.test(sessionId) || !PROVIDERS.includes(provider) || !line(summary) ||
        !Array.isArray(nextSteps) || nextSteps.length > 20 || !nextSteps.every(s => line(s, 400)) ||
        !Array.isArray(changedFiles) || changedFiles.length > 50 || !changedFiles.every(f => line(f, 260) && !/^(?:[A-Za-z]:[\\/]|[\\/])/.test(f)) ||
        (firstCheckCommand !== undefined && !line(firstCheckCommand, 200))) return fail('VALUE');
    // 이 부름의 로그인 묶음(held)을 시작할 때 고정한다. 지금 로그인과 같고, 기계에 맡긴 묶음도 그대로인지 매 기다림 뒤에 본다
    const fixed = Object.freeze({...account});
    const still = () => allowed(fixed) === member && same(fixed, accounts.get(member));
    try {
      accounts.set(member, account);
      const machine = machineOf(member);
      await ensure(machine, sessionId, provider);
      if (!still()) return authChanged();
      const row = await machine.get(sessionId);
      if (!still()) return authChanged();
      if (!row) return fail('UNKNOWN_SESSION');
      if (row.state !== 'threshold_reached') return {...fail('NOT_READY'), state: row.state};
      const packet = {version: 1, goal: summary.trim(), decisions: [], changedFiles: [...changedFiles], remainingTasks: nextSteps.map(s => s.trim()),
        firstCheckCommand: (firstCheckCommand || 'git status').trim(), cautions: ['비밀값과 개인정보를 꾸러미에 적지 않는다.']};
      // 기계를 돌리기 바로 앞(기다림 없이)과 돌아온 직후에 다시 본다. 바뀌었으면 메모리 상태를 고치지 않는다
      if (!still()) return authChanged();
      // 고정한 held를 다음 세션 어댑터까지 그대로 넘긴다(3차 P1-4)
      const done = await heldFlow.run(fixed, () => machine.run(sessionId, packet));
      if (!still()) return authChanged();
      return {ok: done?.state === 'completed', sessionId, ...remember(member, sessionId, done, undefined), ...(done?.state === 'completed' ? {} : {code: done?.reason || 'HANDOFF_FAILED'})};
    } catch (e) { return fail(typeof e?.code === 'string' ? e.code : 'HANDOFF_STORAGE'); }
  }

  /* 사무실 판에 실을 세션별 상태(officeWithTasks가 부른다) */
  function map(account) {
    const member = allowed(account);
    if (!member) return {};
    return Object.fromEntries([...(status.get(member) || new Map())].map(([id, v]) => [id, {...v}]));
  }

  function accountChanged(account) {
    initialized = true;
    const member = memberOf(account);
    current = member ? {member, generation: account.sessionGeneration} : null;
    for (const key of [...status.keys()]) if (key !== member) status.delete(key);
    for (const key of [...machines.keys()]) if (key !== member) machines.delete(key);
    for (const key of [...accounts.keys()]) if (key !== member || !same(accounts.get(key), account)) accounts.delete(key);
    changed();
  }

  return {snapshot, observeUsage, triggerHandoff, map, accountChanged};
}

module.exports = {createOfficeContextHandoffHost};
