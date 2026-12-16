// 미리 서울의 익명 핵심 행동 보내기(2026-12-16, 장 261207-ACADEMY-mongle-first-three-weeks 「재는 값」과 완료 조건 6)
//
// Day 1을 처음 닫을 때 mongle_day1_complete를 한 번 보낸다. WORLD의 experiences/synk-world-app/world-core-action.mjs와 같은 꼴이다.
//   - 쪽, 행동 이름과 판 이름만 나간다. 이름, 답, 기록, 계정은 싣지 않는다.
//   - 받는 곳, 세는 조건(사람 방문, 방문 집계 허락), 쪽 이름은 공개 방문 셈 자산이 정한다. 허락하지 않은 브라우저에서는 보내지 않는다.
//   - synk.im 밖(개발 서버, 걷기 시험)에서는 이 코드가 그 자산을 부르지도, 보내지도 않는다. 첫 화면의 표준 태그가 부르는 자산은
//     개발 서버(server.mjs)가 아무것도 세지 않는 대역으로 낸다.
//   - 첫 화면(index.html)은 사이트의 표준 방문 셈 태그로 방문을 센다. 장의 재는 값이 들어온 사람 가운데 Day 1을 끝낸 비율이어서다.
//     방문 셈 자산은 불러오는 순간 그 쪽의 방문을 세기 시작하므로, Day 1을 닫을 때 처음 부르면 끝낸 사람에게서만 방문이 잡힌다.
//     태그와 아래 import는 같은 주소라 자산은 한 번만 선다. old.html과 week.html은 세지 않는다(synk-visit-scope=excluded).
//   - 공개할 때 site-visit-scope.json의 measured에 /korean/mongle/을 올려야 방문과 이 한 줄이 수집기에서 세어진다.
//     올리지 않으면 공개 관문(tools/lib/사이트방문범위.js)이 이 쪽을 막는다(tests/mongle-core-action.test.mjs가 확인한다).
//   - 연결이 없어 못 보냈으면(끊긴 채 Day 1을 마친 날) 기기에 「나중에 보낼 것」 한 줄만 적어 두고, 다음에 쪽을 열 때
//     그때의 허락을 다시 보고 한 번 보낸다(sendLater). 보냈거나 세지 않는 자리로 판정되면 지운다.
// 아래 셋은 tools/사이트방문/의 핵심행동목록.json, 행동송신.mjs와 같아야 한다(tests/mongle-core-action.test.mjs가 대조한다).
export const MONGLE_PAGE = '/korean/mongle/';
export const MONGLE_ACTIONS = Object.freeze(['mongle_day1_complete']);
export const VISIT_ASSET = '/assets/v10/visit-count.js?v=37cff7e301e4';
export const LATER_KEY = 'miri-action-later';

const onSite = (href) => { try { return /(^|\.)synk\.im$/.test(new URL(href).hostname); } catch { return false; } };

/** 행동 하나를 보내 본다. 'sent' 보냄, 'skip' 세지 않는 자리(모르는 행동, synk.im 밖, 다른 쪽, 미리 그리기, 허락 없음), 'retry' 연결이 없어 못 보냄 */
export async function tryMongleAction(action, { load = () => import(VISIT_ASSET), fetch: post = globalThis.fetch, win = globalThis.window, doc = globalThis.document, href = globalThis.location?.href } = {}) {
  if (!MONGLE_ACTIONS.includes(action) || !onSite(href)) return 'skip';
  let visit;
  try {
    if (doc?.prerendering) return 'skip';
    visit = await load();
  } catch { return 'retry'; } // 끊겨서 방문 셈 자산을 부르지 못했다
  let counted = false;
  try { counted = visit.pageOf(href) === MONGLE_PAGE && Boolean(visit.counting(win, doc)); } catch { counted = false; }
  if (!counted) return 'skip';
  try {
    await post(visit.FORM.action, {
      method: 'POST', mode: 'no-cors', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
      body: new URLSearchParams({ [visit.FORM.record]: JSON.stringify({ 판: 'action-v1', 쪽: MONGLE_PAGE, 행동: action }) }),
    });
    return 'sent';
  } catch { return 'retry'; } // 끊겨서 보내지 못했다
}

/** 행동 하나를 보낸다. 보냈으면 true. 세지 않는 자리이거나 실패하면 false이고, 화면은 멈추지 않는다. */
export async function sendMongleAction(action, opts) {
  return (await tryMongleAction(action, opts)) === 'sent';
}

// 저장이 막힌 브라우저에서도 던지지 않는다
const storeOf = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const later = {
  has: (s) => { try { return s?.getItem?.(LATER_KEY) === 'mongle_day1_complete'; } catch { return false; } },
  set: (s) => { try { s?.setItem?.(LATER_KEY, 'mongle_day1_complete'); } catch { /* 적지 못하면 다음에 보내지 못할 뿐이다 */ } },
  clear: (s) => { try { s?.removeItem?.(LATER_KEY); } catch { /* 지우지 못하면 다음에 허락을 한 번 더 본다 */ } },
};
// 보내 보고, 연결이 없어 못 보냈을 때만 나중에 보낼 것으로 적어 둔다(보냈거나 세지 않는 자리면 지운다)
async function deliver(send, store) {
  let r;
  try { r = await send('mongle_day1_complete'); } catch { r = 'retry'; }
  if (r === 'retry') later.set(store); else later.clear(store);
  return r;
}

/** 하루를 닫을 때 부른다. Day 1을 처음 닫았을 때만 보낸다(다시 걸은 날, 다른 Day는 보내지 않는다). 보내다 실패해도 화면 쪽으로 던지지 않는다. */
export function sendFirstDayOne(day, first, { send = tryMongleAction, store = storeOf() } = {}) {
  if (day !== 1 || first !== true) return false;
  void deliver(send, store);
  return true;
}

/** 쪽을 열 때 부른다. 끊긴 채 마쳐 못 보낸 Day 1 완료가 적혀 있으면 지금의 허락을 보고 한 번 보낸다. 적힌 것이 없으면 아무것도 부르지 않는다 */
export function sendLater({ send = tryMongleAction, store = storeOf() } = {}) {
  if (!later.has(store)) return false;
  void deliver(send, store);
  return true;
}
