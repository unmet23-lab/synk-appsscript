// 7일 AI 숙제의 익명 핵심 행동 보내기(장 261214-ACADEMY-seven-day-ai-homework 「세는 길」).
//
// experiences/mongle-app/lib/core-action.mjs와 같은 꼴이다.
//   - 쪽, 행동 이름과 판 이름만 나간다. 손님이 적은 시간, 돈, 가게 글, 고른 길은 싣지 않는다.
//   - 받는 곳, 세는 조건(사람 방문, 방문 집계 허락), 쪽 이름은 공개 방문 셈 자산이 정한다. 허락하지 않은 브라우저에서는 보내지 않는다.
//   - synk.im 밖(개발 서버, 걷기 시험)에서는 이 코드가 그 자산을 부르지도, 보내지도 않는다.
//   - 방문은 index.html의 표준 방문 셈 태그가 센다. 태그와 아래 import는 같은 주소라 자산은 한 번만 선다.
//   - 행동은 브라우저당 한 번만 나간다. 보낸 이름을 이 기기에 적어 두고 다시 보내지 않는다. 썼는지 답(applied, not_yet)과
//     절감 구간(saved_*)은 묶음마다 처음 고른 하나만 나간다(화면에서 바꿔도 다시 보내지 않는다). 저장이 막힌 브라우저에서는
//     쪽을 연 동안 한 번만 보낸다(다시 열면 한 번 더 나갈 수 있다. 장이 받아들인 한계다).
// 아래 셋은 tools/사이트방문/의 핵심행동목록.json, 행동송신.mjs와 같아야 한다(tests/ai-homework-core-action.test.mjs가 대조한다).
export const HOMEWORK_PAGE = '/shift/ai-homework/';
export const HOMEWORK_ACTIONS = Object.freeze([
  'ai_homework_calendar',
  'ai_homework_day7',
  'ai_homework_applied',
  'ai_homework_not_yet',
  'ai_homework_saved_none',
  'ai_homework_saved_under30',
  'ai_homework_saved_30plus',
]);
export const VISIT_ASSET = '/assets/v10/visit-count.js?v=37cff7e301e4';
export const SENT_KEY = 'synk-ai-homework-sent';

// 같은 묶음에서는 처음 고른 하나만 나간다
const GROUPS = Object.freeze([
  ['ai_homework_applied', 'ai_homework_not_yet'],
  ['ai_homework_saved_none', 'ai_homework_saved_under30', 'ai_homework_saved_30plus'],
]);
const groupOf = (action) => GROUPS.find((g) => g.includes(action)) || [action];

const onSite = (href) => { try { return /(^|\.)synk\.im$/.test(new URL(href).hostname); } catch { return false; } };

/** 행동 하나를 보내 본다. 'sent' 보냄, 'skip' 세지 않는 자리(모르는 행동, synk.im 밖, 다른 쪽, 허락 없음), 'prerender' 브라우저가 미리 그리는 중, 'retry' 연결이 없어 못 보냄 */
export async function tryHomeworkAction(action, { load = () => import(VISIT_ASSET), fetch: post = globalThis.fetch, win = globalThis.window, doc = globalThis.document, href = globalThis.location?.href } = {}) {
  if (!HOMEWORK_ACTIONS.includes(action) || !onSite(href)) return 'skip';
  let visit;
  try {
    if (doc?.prerendering) return 'prerender';
    visit = await load();
  } catch { return 'retry'; }
  let counted = false;
  try { counted = visit.pageOf(href) === HOMEWORK_PAGE && Boolean(visit.counting(win, doc)); } catch { counted = false; }
  if (!counted) return 'skip';
  try {
    await post(visit.FORM.action, {
      method: 'POST', mode: 'no-cors', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
      body: new URLSearchParams({ [visit.FORM.record]: JSON.stringify({ 판: 'action-v1', 쪽: HOMEWORK_PAGE, 행동: action }) }),
    });
    return 'sent';
  } catch { return 'retry'; }
}

// 연결이 없어 못 보낸 행동. 다음에 쪽을 열 때 그때의 허락을 보고 한 번 더 보낸다
export const LATER_KEY = 'synk-ai-homework-later';

// 저장이 막힌 브라우저에서도 던지지 않는다
const storeOf = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
function readList(store, key) {
  try {
    const list = JSON.parse(store?.getItem?.(key) || '[]');
    return Array.isArray(list) ? [...new Set(list.filter((a) => HOMEWORK_ACTIONS.includes(a)))] : [];
  } catch { return []; }
}
function writeList(store, key, list) {
  try {
    if (list.length) store?.setItem?.(key, JSON.stringify(list));
    else store?.removeItem?.(key);
  } catch { /* 적지 못하면 쪽을 연 동안만 기억한다 */ }
}

/**
 * 브라우저당 한 번 보내는 손잡이를 만든다. 쪽을 열 때 하나 만들어 쓴다.
 * once(action)은 이번에 보냈으면 true, 이미 보냈거나(같은 묶음 포함) 모르는 이름이면 false다. 보내다 실패해도 화면 쪽으로 던지지 않는다.
 * 브라우저가 미리 그리는 중('prerender')이면 보낸 것으로 치지 않는다. 손님이 정말 열었을 때 화면이 once를 다시 부른다.
 * 탭 둘이 한꺼번에 열려도 한 번만 나가도록, 보낸 표시는 탭 사이 잠금(Web Locks) 안에서 확인하고 적는다. 잠금이 없는 브라우저에서는 바로 확인하고 적는다.
 * 연결이 없어 못 보낸('retry') 행동은 적어 두었다가 once.later()가 다음에 쪽을 열 때 한 번 더 보낸다(그때도 끊기면 그대로 둔다).
 */
export function makeOnce({ send = tryHomeworkAction, store = storeOf(), locks = globalThis.navigator?.locks } = {}) {
  const seen = new Set(readList(store, SENT_KEY));
  const remember = (action) => writeList(store, LATER_KEY, [...new Set([...readList(store, LATER_KEY), action])]);
  const forget = (action) => {
    seen.delete(action);
    writeList(store, SENT_KEY, readList(store, SENT_KEY).filter((a) => a !== action));
  };
  const fire = (action, unopened) => {
    try {
      void Promise.resolve(send(action)).then((r) => { if (r === 'retry') remember(action); else if (r === 'prerender') unopened(action); }, () => remember(action));
    } catch { remember(action); }
  };
  function once(action) {
    if (!HOMEWORK_ACTIONS.includes(action)) return false;
    for (const a of readList(store, SENT_KEY)) seen.add(a);
    if (groupOf(action).some((a) => seen.has(a))) return false;
    seen.add(action);
    const claim = () => {
      const sent = readList(store, SENT_KEY);
      if (groupOf(action).some((a) => sent.includes(a))) return;
      writeList(store, SENT_KEY, [...sent, action]);
      fire(action, forget);
    };
    if (locks?.request) locks.request(SENT_KEY, claim).catch(claim);
    else claim();
    return true;
  }
  once.later = () => {
    const list = readList(store, LATER_KEY);
    if (!list.length) return false;
    writeList(store, LATER_KEY, []);
    for (const action of list) fire(action, remember);
    return true;
  };
  return once;
}
