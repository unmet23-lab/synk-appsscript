// 앱이 아닌 화면(SYNK ID 로그인)이 어느 앱에서든 고르신 말만 읽는다. me.js의 start()는 열 때마다 방문을 적고 시간을 재므로 로그인 화면에는 쓰지 않는다.
// 읽는 규칙은 engine.mjs의 read()가 「가장 나중 말씀 하나」를 고르는 것과 같고(me.test.mjs가 둘을 견준다), 상자에는 아무것도 적지 않는다.
const PLACE = 'synk.me.v1', SPOKEN = ['ko', 'en', 'mn'];

/** 고르신 말과 그때. 고르신 적이 없거나, 비우셨거나, 마지막에 고르신 말이 이 셋에 없으면 null */
export function saidLang(store) {
  try {
    const box = JSON.parse(store.getItem(PLACE)); if (box?.v !== 1) return null;
    const rows = Object.entries(box.rows ?? {}).filter(([k, r]) => k.startsWith('lang|') && r?.said).sort(([x], [y]) => (x < y ? -1 : 1)).map(([, r]) => r.said);
    const last = [box.fixed?.lang, ...rows].filter(Boolean).reduce((x, y) => (x && !(y.at > x.at) ? x : y), null);
    return last && SPOKEN.includes(last.v) ? { lang: last.v, at: last.at } : null;
  } catch { return null; }
}
