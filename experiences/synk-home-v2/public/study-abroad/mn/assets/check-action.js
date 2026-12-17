// 몽골어 유학 쪽 일곱(/study-abroad/mn/, 과정 쪽 다섯, /study-abroad/mn/this-week/)의 「60초 확인」 단추를 누르면
// 허용 행동 path_mn_to_check 한 번을 그 쪽 주소로 보낸다(장 261214-MARKETING-path-mn-search-pages,
// 허용 목록은 tools/사이트방문/핵심행동목록.json). 유학 안내 홈(assets/v13/study-home.js)과 같은 길로 사본 없이 직접 보낸다.
// 단추는 그냥 링크라 이 모듈이 없어도 60초 확인으로 간다. 보내기가 실패해도 이동을 막지 않는다. 누른 주소와 개인정보는 보내지 않는다.
export const ACTION = 'path_mn_to_check';
export const PAGE = /^\/study-abroad\/mn\/(?:[a-z0-9-]+\/)?$/;
/** 쪽 head의 방문 셈 태그와 같은 주소(태그가 있으면 그 주소를 쓴다: 같은 모듈이라 다시 받지 않는다) */
export const VISIT_COUNT = '/assets/v10/visit-count.js?v=37cff7e301e4';

export function payloadFor(page) {
  return typeof page === 'string' && PAGE.test(page) ? { 판: 'action-v1', 쪽: page, 행동: ACTION } : null;
}

/** 눌린 요소가 이 쪽의 60초 확인 단추인지 */
export const isCheckLink = (target) => Boolean(target?.closest?.('a[data-mn-check]'));

function visitCountUrl(doc) {
  const s = doc?.querySelector?.('script[src^="/assets/v10/visit-count.js"]');
  return s?.getAttribute('src') || VISIT_COUNT;
}

/** 행동 한 번을 보낸다(브라우저 값은 시험에서 바꿔 넣을 수 있다). 보냈으면 true */
export async function sendCheck({
  win = globalThis.window, doc = globalThis.document,
  load = () => import(visitCountUrl(doc)),
  send = (url, init) => fetch(url, init),
} = {}) {
  try {
    if (doc.prerendering) return false;
    const { FORM, counting, pageOf } = await load();
    const payload = payloadFor(pageOf(win.location.href));
    if (!payload || !counting(win, doc)) return false;
    await send(FORM.action, {
      method: 'POST', mode: 'no-cors', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
      body: new URLSearchParams({ [FORM.record]: JSON.stringify(payload) }),
    });
    return true;
  } catch {
    return false;
  }
}

/** 단추 누름(왼쪽 누름과 가운데 누름)에 보내기를 붙인다. 이동은 막지 않는다 */
export function attach({ win = globalThis.window, doc = globalThis.document, send = sendCheck } = {}) {
  const on = (e) => {
    if (e.type === 'auxclick' && e.button !== 1) return;
    if (!isCheckLink(e.target)) return;
    send({ win, doc });
  };
  doc.addEventListener('click', on, true);
  doc.addEventListener('auxclick', on, true);
  return on;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && !globalThis.__SYNK_MN_CHECK_TEST__) attach();
