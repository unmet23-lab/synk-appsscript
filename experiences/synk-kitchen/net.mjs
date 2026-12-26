/**
 * 파일을 받아 꼴(json, arrayBuffer, blob)대로 푼다. 머리말만 오고 몸통을 받다가 끊긴 것도 끊긴 것이다. 끊기면 조금씩 더 쉬었다가 다시 받는다.
 * 없는 파일(4xx)은 다시 묻지 않고, 서버가 받고도 못 주는 것(5xx)은 열두 번(반 분 남짓)까지만 묻는다. signal이 꺼지면(게임을 나가면) 받던 것까지 그만둔다.
 */
export async function grab(url, as = 'json', tries = 4, signal = undefined) {
  for (let i = 1, sick = 0; ; i++) {
    let r = null; try { r = await fetch(url, { signal }); if (r.ok) return await r[as](); } catch (e) { if (signal?.aborted || i >= tries) throw e; r = null; }
    if (r && (r.status < 500 || ++sick >= 12 || i >= tries)) throw Object.assign(new Error(`못 받았다(${r.status}): ${url}`), { status: r.status });
    await new Promise((ok) => setTimeout(ok, Math.min(4000, 300 * 2 ** i))); if (signal?.aborted) throw signal.reason;
  }
}
/** 있어야 놀 수 있는 것은 줄이 돌아올 때까지 받는다(여섯 분 남짓) */
export const ALWAYS = 99;

/** 미리 받아 둔 파일의 선반: 주소 → { job: 몸통의 약속. 못 받았으면 null, off, done } */
const shelf = new Map();
/** 파일을 미리 받아 선반에 둔다. 이미 있거나 오는 중이면 또 받지 않는다. 한 번만 청해 보고, 못 받았거나 파일 대신 쪽이 왔으면(와이파이에 로그인하라는 쪽 따위) 조용히 자리를 비운다 */
export function stock(url) {
  const have = shelf.get(url); if (have) return have.job; const s = { off: new AbortController() }; shelf.set(url, s);
  return s.job = fetch(url, { signal: s.off.signal, priority: 'low' }).then((r) => (r.ok && !/html/.test(r.headers.get('content-type')) ? r.blob() : null)).catch(() => null).then((b) => { s.done = true; if (b?.size) return b; if (shelf.get(url) === s) shelf.delete(url); return null; });
}
/** 게임을 나가면 미리 받던 것 가운데 아직 오는 중인 것을 그만 받는다. 다 온 것은 다시 들어올 때 쓰게 둔다 */
export function drop() { for (const [url, s] of shelf) if (!s.done) { shelf.delete(url); s.off.abort(); } }
/** 게임이 파일을 받는 길. 선반에 있으면 꺼내 쓰고(아직 오는 중이면 기다린다), 없거나 끝내 못 온 것은 지금 받는다 */
export async function take(url, as = 'json', tries = 4, signal = undefined) {
  const s = signal?.aborted ? null : shelf.get(url); if (!s) return grab(url, as, tries, signal); shelf.delete(url);
  const quit = () => s.off.abort(); signal?.addEventListener('abort', quit, { once: true }); const b = await s.job; signal?.removeEventListener('abort', quit); if (signal?.aborted) throw signal.reason;
  if (b) try { return as === 'blob' ? b : await new Response(b)[as](); } catch { /* 깨져서 온 것은 새로 받는다 */ } return grab(url, as, tries, signal);
}
