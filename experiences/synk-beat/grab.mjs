// 파일을 받는 한 길. 앱이 고르는 화면에서 미리 받아 둔 것이 있으면 그것을 쓰고, 없으면 그때 받는다.
const kept = new Map();
/** 미리 받아만 둔다. 화면에서 지금 쓰는 것보다 뒤에 받고, 못 받았으면 쓸 때 다시 받는다. room(바이트)보다 큰 파일은 받지 않는다. 답: 받은 것. 못 받았거나 지금 쓰려고 받는 중이면 null */
export function keep(url, room = Infinity) {
  const k = String(url); if (!kept.has(k)) kept.set(k, fetch(k, { priority: 'low' }).then((r) => { if (r.ok && !(r.headers.get('content-length') > room)) return r.blob(); r.body?.cancel().catch(() => {}); return null; }).catch(() => null)); return kept.get(k);
}
/** 받아서 read로 읽는다. 미리 받은 것은 한 번 쓰고 놓는다. 받다 끊겼거나 와이파이의 로그인 쪽이 대신 와 있어 읽히지 않으면 새로 받는다 */
export async function grab(url, read) {
  const k = String(url), early = kept.get(k); kept.set(k, null);      // 받는 동안 자리를 맡아 둔다. 미리 받는 쪽이 같은 것을 또 받지 않는다
  try {
    const got = await early; if (got) { try { return await read(new Response(got)); } catch { /* 아래에서 새로 받는다 */ } }
    const r = await fetch(k, early ? { cache: 'reload' } /* 실패한 답(503)도 브라우저가 잠깐 간직해 두니, 미리 받아 본 것은 간직한 것을 건너뛰고 받는다 */ : undefined); if (!r.ok) throw new Error(`${k} ${r.status}`); return await read(r);
  } finally { kept.delete(k); }
}
