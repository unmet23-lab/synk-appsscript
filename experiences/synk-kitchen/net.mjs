/** 받아 보니 못 쓸 것이었던 주소. 브라우저는 실패한 답이나 깨진 파일도 간직해 두었다가 다시 준다. 그래서 다음에 받을 때는 간직한 것을 건너뛰고 서버에 묻는다 */
const sour = new Set();
export const spoil = (url) => { sour.add(url); };
/** 그림(webp)과 글꼴(woff2)이 제 머리에 적어 둔 길이. 다른 파일이면 0. 글꼴은 머리가 글꼴이 아니면 끝없이 긴 것으로 쳐 못 쓰게 한다. 그림과 달리 풀다 실패해도 다시 받을 자리가 없다 */
const told = (v, url) => { const m = v.byteLength < 12 ? 0 : v.getUint32(0); return m === 0x774F4632 ? v.getUint32(8) : /\.woff2\b/.test(url) ? Infinity : m === 0x52494646 ? v.getUint32(4, true) + 8 : 0; };
/**
 * 몸통을 꼴대로 푼다. 답은 멀쩡한데 파일이 아니면 undefined다: 와이파이에 로그인하라는 쪽(html), 로그인이 풀린 서버가 적어 보낸 까닭({ error }), 빈 것,
 * 풀리지 않는 글, 제 머리에 적힌 길이보다 짧은 그림과 글꼴. 색 표 자리에 이런 것이 오면 화면 전체의 색이 뒤집힌다.
 */
async function open(r, as, url) {
  const type = r.headers?.get('content-type') ?? ''; if (/html/.test(type) || (/json/.test(type) && !/\.json/.test(url))) return undefined;
  if (as === 'json') { const v = await r.json().catch((e) => { if (e instanceof SyntaxError) return null; throw e; }); return v && typeof v === 'object' && !v.error ? v : undefined; }
  const v = await r[as](), n = v.size ?? v.byteLength, head = v.slice(0, 12); return n && n >= told(new DataView(as === 'blob' ? await head.arrayBuffer() : head), url) ? v : undefined;
}

/**
 * 파일을 받아 꼴(json, arrayBuffer, blob)대로 푼다. 머리말만 오고 몸통을 받다가 끊긴 것도 끊긴 것이다. 끊기면 조금씩 더 쉬었다가 다시 받는다.
 * 없는 파일(4xx)은 다시 묻지 않고, 서버가 받고도 못 주는 것(5xx, 너무 많이 묻는다는 429, 파일이 아닌 것)은 열두 번(반 분 남짓)까지만 묻는다. signal이 꺼지면(게임을 나가면) 받던 것까지 그만둔다.
 */
export async function grab(url, as = 'json', tries = 4, signal = undefined) {
  for (let i = 1, sick = 0; ; i++) {
    let r = null; const fresh = sour.delete(url) || i > 1; try { r = await fetch(url, { signal, ...(fresh && { cache: 'reload' }) }); const v = r.ok ? await open(r, as, url) : undefined; if (v !== undefined) return v; } catch (e) { if (signal?.aborted || i >= tries) throw e; r = null; }
    if (r && (/^4(?!08|25|29)/.test(r.status) || ++sick >= 12 || i >= tries)) throw Object.assign(new Error(`못 받았다(${r.status}): ${url}`), { status: r.status });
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
  return s.job = fetch(url, { signal: s.off.signal, priority: 'low' }).then((r) => (r.ok ? open(r, 'blob', url) : null)).catch(() => null).then((b) => { s.done = true; if (b) return b; spoil(url); if (shelf.get(url) === s) shelf.delete(url); return null; });
}
/** 게임을 나가면 미리 받던 것 가운데 아직 오는 중인 것을 그만 받는다. 다 온 것은 다시 들어올 때 쓰게 둔다 */
export function drop() { for (const [url, s] of shelf) if (!s.done) { shelf.delete(url); s.off.abort(); } }
/** 게임이 파일을 받는 길. 선반에 있으면 꺼내 쓰고(아직 오는 중이면 기다린다), 없거나 끝내 못 온 것은 지금 받는다 */
export async function take(url, as = 'json', tries = 4, signal = undefined) {
  const s = signal?.aborted ? null : shelf.get(url); if (!s) return grab(url, as, tries, signal); shelf.delete(url);
  const quit = () => s.off.abort(); signal?.addEventListener('abort', quit, { once: true }); const b = await s.job; signal?.removeEventListener('abort', quit); if (signal?.aborted) throw signal.reason;
  if (b && as === 'blob') return b; if (b) { const v = await open(new Response(b), as, url).catch(() => undefined); if (v !== undefined) return v; spoil(url); } return grab(url, as, tries, signal);          // 깨져서 온 것은 새로 받는다
}
