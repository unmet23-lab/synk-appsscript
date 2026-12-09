/* Artist, Contents 허브 네 쪽의 핵심 행동 측정: .hub-links 안의 링크를 누른 횟수만 익명으로 센다.
   보내는 칸은 판, 쪽, 행동 셋뿐이다. 누른 주소, 매개변수, 개인정보는 읽지도 보내지도 않는다.
   방문 측정(visit-count.js)이 세지 않는 조건이면 보내지 않고, 실패해도 링크 이동을 막지 않는다. */

/** 쪽 → 행동 이름(tools/사이트방문/핵심행동목록.json과 같은 쌍) */
export const HUB_ACTIONS = Object.freeze({
  '/entertainment/artist/': 'artist_hub_outbound',
  '/en/entertainment/artist/': 'artist_hub_en_outbound',
  '/entertainment/contents/': 'contents_hub_outbound',
  '/en/entertainment/contents/': 'contents_hub_en_outbound',
});

/** 허용한 쪽의 행동 이름. 그 밖의 값은 null */
export const actionForPage = (page) => (typeof page === 'string' && Object.prototype.hasOwnProperty.call(HUB_ACTIONS, page) ? HUB_ACTIONS[page] : null);

/** 보낼 세 칸. 허용한 쪽이 아니면 null */
export function buildHubActionPayload(page) {
  const action = actionForPage(page);
  return action ? { 판: 'action-v1', 쪽: page, 행동: action } : null;
}

/** 눌린 요소가 .hub-links 안의 링크인지 */
export const isHubLink = (target) => Boolean(target?.closest?.('a[href]')?.closest('.hub-links'));

/** 행동 한 번을 보낸다(브라우저 값은 시험에서 바꿔 넣을 수 있다). 보냈으면 true */
export async function sendHubAction({
  win = globalThis.window, doc = globalThis.document,
  load = () => import('/assets/v10/visit-count.js?v=37cff7e301e4'),
  send = (url, init) => fetch(url, init),
} = {}) {
  try {
    if (doc.prerendering) return false;
    const { FORM, counting, pageOf } = await load();
    const payload = buildHubActionPayload(pageOf(win.location.href));
    if (!payload || !counting(win, doc)) return false;
    await send(FORM.action, {
      method: 'POST',
      mode: 'no-cors',
      keepalive: true,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      body: new URLSearchParams({ [FORM.record]: JSON.stringify(payload) }),
    });
    return true;
  } catch {
    return false;
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => { if (isHubLink(e.target)) sendHubAction(); });
  // 가운데 버튼으로 새 탭을 열면 click이 아니라 auxclick이 온다(오른쪽 버튼은 세지 않는다)
  document.addEventListener('auxclick', (e) => { if (e.button === 1 && isHubLink(e.target)) sendHubAction(); });
}
