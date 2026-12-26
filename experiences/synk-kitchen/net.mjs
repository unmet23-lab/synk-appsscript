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
