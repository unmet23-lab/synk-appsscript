// 파일을 받는 한 길. 앱이 고르는 화면에서 미리 받아 둔 것이 있으면 그것을 쓰고, 없으면 그때 받는다.
const kept = new Map();
/** 미리 받아만 둔다. 화면에서 지금 쓰는 것보다 뒤에 받고, 못 받았으면 쓸 때 다시 받는다 */
export function keep(url) { const k = String(url); if (!kept.has(k)) kept.set(k, fetch(k, { priority: 'low' }).then((r) => (r.ok ? r.blob() : null)).catch(() => null)); return kept.get(k); }
/** fetch와 같다. 미리 받은 것은 한 번 쓰고 놓는다 */
export async function grab(url) { const k = String(url), early = kept.get(k); kept.delete(k); const got = await early; return got ? new Response(got) : fetch(k); }
