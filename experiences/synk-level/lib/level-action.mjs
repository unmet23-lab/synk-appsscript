// SYNK LEVEL 새 과정(/level/)의 익명 핵심 행동 보내기. HANGUL 365의 lib/core-action.mjs와 같은 꼴이다.
//   - 쪽, 행동 이름, 판 이름만 나간다. 이름, 점수, 답, 이어 하기 글자열은 싣지 않는다.
//   - 받는 곳, 세는 조건, 쪽 이름은 공개 방문 셈 자산이 정한다. 허락하지 않은 브라우저와 synk.im 밖에서는 보내지 않는다.
//   - 행동마다 한 브라우저에서 한 번만 보낸다. 보낸 이름은 기기 기록의 sent에 남고 이어 하기 주소로 함께 간다.
//   - 연결이 없어 못 보낸 것은 다음에 쪽을 열 때 기록에서 다시 셈해 보낸다(dueOf).
// 쪽과 이름은 tools/사이트방문/의 핵심행동목록.json, 행동송신.mjs와 같아야 한다(시험이 대조한다).
export { ACTIONS } from './carry.mjs';
import { ACTIONS } from './carry.mjs';
export const PAGE = '/level/';
export const VISIT_ASSET = '/assets/v10/visit-count.js?v=37cff7e301e4';

/** 기록을 보고 보냈어야 할 행동 가운데 아직 안 보낸 것 */
export function dueOf(data) {
  const due = [];
  if (data.seat || data.plan) due.push('level_seat');
  if (data.done.length) due.push('level_first_block');
  if (data.done.some((id) => id.startsWith('u14-'))) due.push('level_second_unit');
  if (data.going) due.push('level_keep_going');
  return due.filter((name) => !data.sent.includes(name));
}

const onSite = (href) => { try { return /(^|\.)synk\.im$/.test(new URL(href).hostname); } catch { return false; } };

/** 'sent' 보냄, 'skip' 세지 않는 자리, 'retry' 연결이 없어 못 보냄 */
export async function send(name, { load = () => import(VISIT_ASSET), fetch: post = globalThis.fetch, win = globalThis.window, doc = globalThis.document, href = globalThis.location?.href } = {}) {
  if (!ACTIONS.includes(name) || !onSite(href)) return 'skip';
  let visit;
  try { if (doc?.prerendering) return 'skip'; visit = await load(); } catch { return 'retry'; }
  try { if (visit.pageOf(href) !== PAGE || !visit.counting(win, doc)) return 'skip'; } catch { return 'skip'; }
  try {
    await post(visit.FORM.action, {
      method: 'POST', mode: 'no-cors', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
      body: new URLSearchParams({ [visit.FORM.record]: JSON.stringify({ 판: 'action-v1', 쪽: PAGE, 행동: name }) }),
    });
    return 'sent';
  } catch { return 'retry'; }
}

/** 기록이 바뀔 때마다 부른다. 같은 이름을 겹쳐 보내지 않게 보내는 동안 막아 둔다 */
export function createReporter(store, opts) {
  const going = new Set();
  return async function report() {
    for (const name of dueOf(store.get())) {
      if (going.has(name) || store.get().sent.includes(name)) continue;
      going.add(name);
      try { if (await send(name, opts) === 'sent') store.set({ sent: [...store.get().sent, name] }); } finally { going.delete(name); }
    }
  };
}
