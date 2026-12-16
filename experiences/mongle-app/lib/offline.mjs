// 미리 서울: 연결이 끊겨도 다시 열기의 쪽 몫 (2026-12-16)
//
// 서비스 워커(sw.js)를 부르고, 넣어 둘 주소를 알린다. 넣어 두는 규칙은 sw.js 머리에 있다.
//   - synk.im(https)에서만 워커를 부른다. 개발 서버, 검수 서버와 걷기 시험은 주소에 ?sw를 붙였을 때만 부른다(가로채기를 쓰는 시험과 섞이지 않게).
//   - 처음 연 날에는 워커가 서기 전에 출발한 요청(모듈, 글꼴, 엔진)이 넣어지지 않는다. 그동안 받은 주소를 브라우저의 성능 기록에서 골라 알리고,
//     워커가 쪽을 맡은 뒤에야 끝난 요청(늦게 열린 엔진 파일, 대사 목록, 효과음)도 끝나는 대로 모아 알린다.
//   - 아침 길은 지난 Day의 문항을 다시 꺼낸다. 다음 Day까지 걸음이 쓰는 소리와 그림(week-days.mjs assetsUpTo)을 미리 알린다.
//     데이터 절약을 켠 브라우저에서는 미리 받지 않는다(걸은 것만 넣어 둔다).
//   - 엔진까지 다 열리면 readyOffline()으로 알린다. 워커는 그때 이번에 새로 받은 화면 코드와 엔진을 한꺼번에 지금 판으로 옮긴다.
// 서버로 아무것도 보내지 않는다. 같은 출처의 이 쪽과 엔진 파일만 받는다.
export const SW_FILE = 'sw.js';

const saving = (nav) => nav?.connection?.saveData === true;
const onSite = (loc) => loc?.protocol === 'https:' && /(^|\.)synk\.im$/.test(loc?.hostname ?? '');

export const offlineOn = (loc) => onSite(loc) || new URLSearchParams(loc?.search ?? '').has('sw');

/** 성능 기록에서 이 쪽(scope 아래)과 엔진(/atlas/)의 주소만 고른다. 워커 파일과 다른 출처, 범위 밖 주소는 뺀다 */
export function loadedUrls(entries, scope) {
  let base;
  try { base = new URL(scope); } catch { return []; }
  const out = new Set();
  for (const e of entries ?? []) {
    let u;
    try { u = new URL(e?.name ?? ''); } catch { continue; }
    if (u.origin !== base.origin) continue;
    u.hash = '';
    if (u.pathname.startsWith('/atlas/') || (u.pathname.startsWith(base.pathname) && u.pathname !== `${base.pathname}${SW_FILE}`)) out.add(u.href);
  }
  return [...out];
}

/** 처음 연 날 워커가 서기 전에 받은 주소를 놓치지 않게, 브라우저의 성능 기록 칸을 넉넉히 늘린다(기본 250칸). 화면을 그리기 전에 부른다 */
export function keepLoadLog(perf = globalThis.performance) {
  try { perf?.setResourceTimingBufferSize?.(3000); } catch { /* 못 늘리면 기본 칸만 쓴다 */ }
}

/**
 * 워커를 부르고, 쪽을 맡으면 그동안 받은 주소와 more()가 낸 주소를 넣어 두라고 알린다. 부르지 못하면 null(화면은 그대로 돈다).
 * 처음 연 날에는 맡기 전에 출발해 맡은 뒤에 끝난 요청을 Observer(PerformanceObserver)로 보고, 모아서 wait(flush) 뒤에 한 번씩 알린다.
 */
export async function startOffline({ nav = globalThis.navigator, perf = globalThis.performance, loc = globalThis.location, more = () => [], Observer = globalThis.PerformanceObserver, wait = (f) => setTimeout(f, 1000) } = {}) {
  if (!nav?.serviceWorker || !offlineOn(loc)) return null;
  try {
    const first = !nav.serviceWorker.controller;
    const reg = await nav.serviceWorker.register(SW_FILE, { scope: './', updateViaCache: 'none' });
    const post = (urls) => { if (urls.length) nav.serviceWorker.controller?.postMessage({ type: 'warm', urls }); };
    let since = Infinity, timer = null; // since: 워커가 쪽을 맡은 때(성능 기록의 시각). 그 뒤에 출발한 요청은 워커가 직접 넣어 둔다
    const late = new Set();
    const flush = () => { timer = null; const urls = [...late]; late.clear(); post(urls); };
    if (first && Observer) {
      try {
        new Observer((list) => {
          for (const u of loadedUrls(list.getEntries().filter((e) => e.startTime < since), reg.scope)) late.add(u);
          if (late.size && since !== Infinity && !timer) timer = wait(flush);
        }).observe({ type: 'resource' });
      } catch { /* 못 보면 맡는 순간의 기록만 알린다 */ }
    }
    const send = () => {
      since = perf?.now?.() ?? 0;
      let extra = [];
      try { extra = saving(nav) ? [] : more(); } catch { extra = []; }
      late.clear(); // 맡는 순간까지 끝난 것은 아래 성능 기록에 다 들었다
      post([...loadedUrls(perf?.getEntriesByType?.('resource'), reg.scope), ...extra]);
    };
    if (nav.serviceWorker.controller) send();
    else nav.serviceWorker.addEventListener('controllerchange', send, { once: true });
    return reg;
  } catch { return null; }
}

/** 워커가 쪽을 맡고 있으면 주소를 넣어 두라고 알린다(데이터 절약 중이면 그만둔다) */
export function warmUrls(urls, nav = globalThis.navigator) {
  try { if (!saving(nav)) nav?.serviceWorker?.controller?.postMessage({ type: 'warm', urls }); } catch { /* 워커가 없으면 그만이다 */ }
}

/** 엔진까지 다 열렸을 때 부른다. 워커가 이번에 새로 받은 화면 코드와 엔진을 한꺼번에 지금 판으로 옮긴다 */
export function readyOffline(nav = globalThis.navigator) {
  try { nav?.serviceWorker?.controller?.postMessage({ type: 'ready' }); } catch { /* 워커가 없으면 그만이다 */ }
}
