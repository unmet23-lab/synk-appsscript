/* 솔리오 표준의 화면 쪽 다리(2026-12-24). 본체의 다리(synkDesktop.solioStd)는 계정 열쇠로 묶어야 여섯 문을 준다.
   화면 하나에 이 다리 하나를 두고, 계정 열쇠가 올 때마다 setKey로 다시 묶는다. 그래서 앞 계정의 열쇠로 누르는 일이 없다.
   여섯 문은 던지지 않고 늘 답을 준다. 다리가 없는 앱(손님 앱, 시험)이면 null이다 */
import { sameAuthKey } from './room-registry.mjs';

const VERBS = Object.freeze(['look', 'turn', 'press', 'undo', 'edit', 'answer']);
const WAIT = Object.freeze(['SIGN_IN_REQUIRED', 'AUTH_CHANGED', 'ACCOUNT_SWITCHING']); // 로그인을 다시 확인하는 동안의 거절. 끝나면 된다

export function createStdBridge(source) {
  if (typeof source?.bind !== 'function') return null;
  const hears = new Set();
  let key = null, doors = null, off = null, turned = false; // turned 로그인을 다시 확인하느라 거절된 적이 있다
  const tell = news => { for (const hear of [...hears]) hear(news); };
  /* 바뀌었다는 알림은 계정이 아니라 창에 온다(본체가 지금 회원의 것만 보낸다). 그래서 한 번만 건다 */
  function listen() {
    if (off || !doors || !hears.size) return;
    try { const stop = doors.onChanged(tell); off = typeof stop === 'function' ? stop : () => {}; } catch { off = null; }
  }
  const call = verb => async (...args) => {
    const at = key;
    if (!doors) return { ok: false, code: 'SIGN_IN_REQUIRED' };
    let r = null;
    try { r = await doors[verb](...args); } catch { /* 아래에서 하지 못했다고 답한다 */ }
    if (WAIT.includes(r?.code)) turned = true;
    // 읽는 사이 열쇠가 바뀌었으면 앞 열쇠의 판이다. 새 열쇠의 판은 setKey가 다시 읽게 한다
    return verb === 'look' && at !== key ? { ok: false, code: 'AUTH_CHANGED' } : r ?? { ok: false };
  };
  return Object.freeze({
    ...Object.fromEntries(VERBS.map(verb => [verb, call(verb)])),
    onChanged(hear) { hears.add(hear); listen(); return () => { hears.delete(hear); }; },
    /* 계정 열쇠({generation, member})가 왔다. 바뀌었으면 다시 묶고, 그사이 거절된 것까지 모두 다시 읽게 한다. 토큰을 새로 받은 뒤에는 같은 열쇠가 다시 온다. 그동안 거절된 것이 있으면 그때도 다시 읽게 한다.
       화면의 계정 상태가 바뀐 뒤에 읽도록 한 박자 늦춘다 */
    setKey(next) {
      const same = next ? sameAuthKey(next, key) : !key;
      if (same && !(doors && turned)) return;
      if (!same) {
        key = next; doors = null;
        if (next?.member) { try { doors = source.bind(next); } catch { doors = null; } }
        listen();
      }
      const at = key;
      turned = false;
      if (doors) void Promise.resolve().then(() => { if (key === at) tell({ ids: [] }); });
    },
    dispose() { hears.clear(); off?.(); off = null; doors = null; key = null; },
  });
}
