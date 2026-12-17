'use strict';
// 수명주기 버스(솔리오 통합 합류 설계 5-2절). 계정이 바뀔 때 할 일을 번호 차례대로 한 번씩 돈다.
//  1 전환 잠금과 세대 펜스  2 우편함과 작업 표 비우기  3 곁창 닫기  4 등록부 RAM 소거  5 손 배선 본문  6 등록부 서비스 전환  7 렌더러 알림과 잠금 풀기
// - 계정 열쇠는 auth의 세대와 그 세대에서 정착한 회원이다. 세대나 정착한 회원이 바뀌면 1~7, 같은 세대에서 정착하면 잠금과 5~7, 그대로면 5와 7만 돈다.
// - 상태는 합치지 않고 받은 차례대로 하나씩 돈다. 1~5는 기다림 없이 한 자리에서 돌고, 등록부에 켜진 제품이 없으면 7까지도 그 자리에서 끝난다.
// - 버스가 도는 동안 온 손 배선 알림은 모아 두었다가 7번 알림 뒤에 보낸다. 시작한 열쇠를 단 알림이 지금 열쇠와 다르면 버린다.

const sameKey = (a, b) => !!a && !!b && a.generation === b.generation && (a.member ?? null) === (b.member ?? null);

function createLifecycle({readAuth, readRenewing = null, handWired = () => {}, deliver, registry = null, workTable = null, relay = null, companions = null,
  log = (...args) => console.warn('[lifecycle]', ...args)} = {}) {
  let settled = null; // 마지막으로 정착한 {generation, member}
  let applied = null, announced = null, last = null, windowKey = null, fence = new AbortController();
  let broken = false; // 계정이 바뀔 때의 5번이 오류로 끝나 손 배선 서비스가 다 바뀌었는지 모른다. 5번이 다시 끝까지 돌 때까지 손 배선 호출을 닫아 둔다
  let running = false, switching = false, queue = [], held = [], waiting = [];
  const listeners = new Set(), ackers = new Set();

  /* 정착한 회원: 로그인돼 있으면 그 회원이고, 같은 세대 안에서 잠시 확인 중이면 그 세대에서 정착했고 auth도 이어 주는 회원이다(renewingAccount).
     Suite 기록이 로그인을 가린 동안은 이어 주는 회원이 없으므로 회원이 빠진 열쇠가 된다 */
  function keyOf(state) {
    const generation = state?.sessionGeneration ?? null;
    const id = state?.signedIn === true ? state.account?.synk_user_id : null;
    if (typeof id === 'string' && id) return {generation, member: id};
    // 아직 정착하지 않은 회원(켜자마자 확인 중)의 번호는 싣지 않는다. 이 열쇠는 화면으로도 간다
    let member = settled && settled.generation === generation ? settled.member : null;
    if (member && typeof readRenewing === 'function') { try { if (readRenewing() !== member) member = null; } catch { member = null; } }
    return {generation, member};
  }
  function note(state) { const key = keyOf(state); if (key.member) settled = key; return key; }
  const live = () => { let state = null; try { state = readAuth(); } catch { state = null; } return keyOf(state); };
  const attempt = (name, work, failed = undefined) => { try { return work(); } catch (error) { log(name, error?.code || error?.message || 'failed'); return failed; } };
  const busy = () => running || queue.length > 0;

  function publish(state) {
    queue.push({state, key: note(state)});
    if (!running) pump();
  }
  function pump() {
    running = true;
    while (queue.length) {
      const job = queue.shift(), later = begin(job);
      if (later) { void later.then(() => { finish(job); pump(); }); return; }
      finish(job);
    }
    running = false;
    const done = waiting; waiting = [];
    for (const resolve of done) resolve();
  }
  /* 1~6번. 기다릴 것이 있으면 그 약속을, 없으면 null을 돌려준다 */
  function begin({state, key}) {
    const previous = applied;
    // 같은 세대에서 정착한 회원이 빠질 때(Suite 기록이 로그인을 가림)도 앞 회원의 것을 비운다
    const full = !previous || previous.generation !== key.generation || (!!previous.member && previous.member !== key.member);
    const changed = full || !sameKey(previous, key);
    if (changed) switching = true;
    if (full) {
      attempt('fence', () => fence.abort()); fence = new AbortController();
      attempt('relay', () => relay?.clear()); attempt('work-table', () => workTable?.clear());
      attempt('companions', () => companions?.closeStale(key));
      attempt('wipe-volatile', () => registry?.wipeVolatile(null));
    }
    // 같은 열쇠 안에서 계정이 빈 상태(확인 중, 다시 시도할 오류)는 계정 자료를 여닫는 함수에 넘기지 않는다
    const account = state?.signedIn === true && !!state.account;
    const turned = attempt('hand-wired', () => { handWired(state, {accountData: changed || account || broken, changed, key}); return true; }, false);
    if (turned) broken = false; else if (changed) broken = true;
    applied = key;
    if (!changed || !registry) return null;
    let turn;
    try { turn = registry.accountChanged(state, key); } catch (error) { log('registry', error?.message || 'failed'); return null; }
    return turn && typeof turn.then === 'function' ? turn.catch(error => log('registry', error?.message || 'failed')) : null;
  }
  const announce = state => attempt('announce', () => deliver('synk:auth-changed', {...state, authKey: announced, disabledProducts: registry?.disabled() ?? []}));
  function finish({state, key}) {
    announced = key;
    announce(last = state);
    switching = false;
    const later = held; held = [];
    for (const item of later) emit(item);
    for (const listener of [...listeners]) attempt('listener', () => listener(key));
  }
  function emit({channel, value, key}) {
    if (key && !sameKey(key, announced)) return;
    attempt(channel, () => deliver(channel, value));
  }
  /* 메인 창으로 가는 알림. key는 그 일을 시작할 때의 계정 열쇠이고, 계정에 묶이지 않은 알림은 비운다 */
  function send(channel, value, key = null) {
    const item = {channel, value, key};
    if (busy()) held.push(item); else emit(item);
  }

  /* 알림을 내보내는 자리와 겹치지 않게 다음 차례에 부른다 */
  function acked() { if (ackers.size) queueMicrotask(() => { if (!busy() && sameKey(windowKey, live())) for (const listener of [...ackers]) attempt('acked', listener); }); }
  return {
    publish, send, live, sameKey,
    /* 지금까지 들어온 상태의 7번이 모두 나간 뒤 */
    settled: () => (busy() ? new Promise(resolve => waiting.push(resolve)) : Promise.resolve()),
    announced: () => announced,
    applied: () => applied,
    switching: () => switching,
    signal: () => fence.signal,
    onAnnounced(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    /* 메인 창이 지금 열쇠의 화면을 보이고 있는가 */
    windowSettled: () => !busy() && sameKey(windowKey, live()),
    /* 메인 창이 지금 열쇠를 확인한 뒤. 화면이 아직 앞 회원을 보일 때 다음 회원의 것을 띄우지 않으려는 자리가 쓴다 */
    onAcked(listener) { ackers.add(listener); return () => ackers.delete(listener); },
    /* 새로 뜬 메인 창의 첫 열쇠. 받은 것이 확인을 겸한다 */
    firstKey() {
      windowKey = announced ?? live();
      acked();
      return {authKey: windowKey, disabledProducts: registry?.disabled() ?? []};
    },
    /* 창이 다 뜬 뒤에 본다. 창이 확인한 열쇠가 마지막에 알린 열쇠와 다르면 그 알림을 한 번 더 보낸다 */
    greet() {
      if (busy() || !announced || sameKey(windowKey, announced)) return false;
      announce(last);
      return true;
    },
    ack(key) {
      if (!key || typeof key !== 'object') return {ok: false, code: 'VALUE'};
      windowKey = {generation: key.generation ?? null, member: typeof key.member === 'string' && key.member ? key.member : null};
      acked();
      return {ok: true};
    },
    /* 손 배선 감싸개의 열쇠 대조. fromWindow가 거짓이면(본체 안의 부름) 창이 확인한 열쇠는 보지 않는다 */
    handRefusal({fromWindow = true} = {}) {
      if (busy()) return 'AUTH_CHANGED';
      if (broken) return 'NOT_AVAILABLE';
      const now = live();
      if (!applied) return fromWindow && windowKey && !sameKey(windowKey, now) ? 'AUTH_CHANGED' : null;
      if (!sameKey(now, applied)) return 'AUTH_CHANGED';
      return fromWindow && !sameKey(windowKey, now) ? 'AUTH_CHANGED' : null;
    },
  };
}

module.exports = {createLifecycle, sameKey};
