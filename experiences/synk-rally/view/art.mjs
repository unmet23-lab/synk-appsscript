// 첫 화면에 드는 것을 받아 온다: 겉모양, 글꼴, 구운 그림과 모형. 옷마다 제 폴더(base)를 준다.
// 이 파일은 나머지 코드보다 먼저 불려 온다(game.mjs의 SKIN). 그래서 다른 파일을 부르지 않는다.
const HERE = new URL('../assets/', import.meta.url), REST = [500, 2000], DEAF = 40000, PLAIN = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' };
/** 가다가 신호가 끊기면 숨을 고르고 두 번까지 다시 한다. run에는 몇 번째인지(0부터)를 준다 */
export async function again(run) {
  for (let i = 0; ; i++) try { return await run(i); } catch (e) { if (i >= REST.length) throw e; await new Promise((f) => setTimeout(f, REST[i])); }
}
/** 파일 하나를 끝까지 받는다. 이만큼(DEAF) 어느 파일의 어느 조각도 오지 않으면 끊긴 것으로 친다. 첫 조각만 주고 멎는 망도 있어 다 받을 때까지 지켜본다. 하나라도 오고 있으면 느린 길에서 차례를 기다리는 것이니 더 기다려 준다 */
let heard = 0; const news = (v) => { heard = performance.now(); return v; };
async function ask(url, o) {
  const c = new AbortController(), from = performance.now(); let t; const watch = () => { const left = Math.max(from, heard) + DEAF - performance.now(); if (left > 0) t = setTimeout(watch, left); else c.abort(new Error(`${url} 대답이 없다`)); }; watch();
  try {
    const r = news(await fetch(url, { ...o, signal: c.signal })), bits = []; if (!r.ok) throw new Error(`${url} ${r.status}`); if (!r.body) return await r.blob();
    const pipe = r.body.getReader(); for (let q; !(q = news(await pipe.read())).done;) bits.push(q.value); return new Blob(bits, { type: r.headers.get('content-type') ?? '' });
  } finally { clearTimeout(t); }
}
/** 고르는 화면에서 미리 받아 두는 선반. early인 동안 부른 파일은 풀지 않고 받은 그대로 얹어 두기만 하고, 다음에 같은 파일을 부르면 거기서 한 번 꺼내 쓴다 */
const shelf = new Map(), busy = new Set(); let early = false;          // busy: 앉히느라 지금 받고 있는 파일. 미리 받기가 뒤늦게 와도 또 부르지 않는다
const keep = (url, priority) => { if (!shelf.has(url) && !busy.has(url)) { const got = ask(url, { priority }); shelf.set(url, got); got.catch(() => shelf.delete(url)); } };
/** run이 부르는 파일을 선반에 얹는다. 부르는 데까지만 돌고 그 뒤는 가지 않는다. 다 받으면 끝나고, 못 받은 것은 비워 둔다 */
export const hoard = (run) => { early = true; try { run(); } finally { early = false; } return Promise.allSettled([...shelf.values()]); };
/** 파일 하나를 받아 read로 푼다. 풀다가 틀어져도 잘려서 온 것으로 보고, 갈무리해 둔 것 말고 새로 받는다. 그림과 소리는 코드와 글꼴에 망을 내준다. 그림이 다 와도 코드가 없으면 첫 장을 못 그린다 */
export const get = (name, read, base = HERE, priority = 'low') => {
  const url = new URL(name, base).href; if (early) { keep(url, 'low'); return new Promise(() => {}); }
  const had = shelf.get(url); shelf.delete(url); busy.add(url); return again(async (i) => read(new Response(await ((!i && had) || ask(url, { priority, ...(i ? { cache: 'reload' } : {}) }))))).finally(() => busy.delete(url));
};
/** 구운 것의 표. 칸마다 묶음이 하나씩 들어 있다. 멀쩡한 답(200)에 오류를 담아 보내는 서버도 있으니, 표가 아니면 잘못 받은 것으로 보고 다시 받는다 */
export const json = (name, base) => get(name, async (r) => { const q = await r.json(), all = Object.values(q ?? {}); if (!all.length || q.error || all.some((v) => typeof v !== 'object')) throw new Error(`${name}에 표가 없다`); return q; }, base);
export const picture = (name, base) => get(name, async (r) => createImageBitmap(await r.blob(), PLAIN), base);

/** 문서에 한 번만 얹는 것(글꼴, 겉모양). 끝내 못 받으면 잊어서 다음에 앉힐 때 새로 받는다 */
const worn = new Map(), once = (key, run) => { if (early) return run(); if (!worn.has(key)) { const got = run(); worn.set(key, got); got.catch(() => worn.delete(key)); } return worn.get(key); };
/** 글꼴 하나. 겉모양 글(css)이 부르게 두면 말소리와 망을 나눠 쓰느라 첫 그림이 1초 넘게 밀린다 */
export const type = (name, weight, file, base = HERE) => once(name, () => get(file, async (r) => new FontFace(name, await r.arrayBuffer(), { weight }).load(), base, 'high').then((f) => { document.fonts.add(f); }));
export const faces = () => Promise.all([type('SUIT Rally', '500 800', 'fonts/suit-rally.woff2'), type('Inter Rally', '400 700', 'fonts/inter-rally.woff2')]);

/** 앱의 것을 잠깐 빌려 쓴다. 같은 것을 몇 판이 쓰는지 세어, 다음 판을 여는 사이에 앞 판이 나가도 남은 판의 것은 그대로 두고 마지막 판이 나갈 때 본디대로 돌려놓는다. run은 빌릴 때 한 번 부르고, 되돌리는 손잡이를 돌려준다 */
const lent = new WeakMap();
export function lend(who, key, run) {
  const all = lent.get(who) ?? new Map(), it = all.get(key) ?? { n: 0, off: run() }; lent.set(who, all); all.set(key, it); it.n++; let mine = true;
  return () => { if (!mine) return; mine = false; if (!--it.n) { all.delete(key); it.off(); } };
}
/** 겉모양 글을 받는다. 미리 받아 둔 것을 쓰려고 글로 받아 짓는다. 글 안에서 다른 파일을 부르지 않는다(url이 없다). 온전히 온 글에는 맨 끝의 표시(--whole)까지 들어 있다. 망의 안내 쪽(로그인, 점검)이나 오류를 담은 답, 잘린 글이 대신 왔으면 다시 받는다 */
export const look = (href) => get(href, async (r) => { const css = await r.text(); if (!css.includes('--whole')) throw new Error(`${href}가 온전한 겉모양 글이 아니다`); return css; }, HERE, 'high');
/** 옷을 입히고, 벗기는 손잡이를 돌려준다. 앱이 본디 붙여 둔 이름이면 벗길 때 남긴다. 겉모양은 앉아 있는 동안에만 얹어 두어, 같은 이름을 쓰는 앱의 다른 자리를 건드리지 않는다. 앱이 스스로 붙여 둔 것이 있으면 그것을 켜 쓰고 본디대로 돌려준다 */
export async function wear(el, name, href) {
  const offs = [lend(el, 'class', () => { const bare = !el.hasAttribute('class'); return () => { if (bare && !el.classList.length) el.removeAttribute('class'); }; }), lend(el, `class ${name}`, () => { const had = el.classList.contains(name); el.classList.add(name); return () => { if (!had) el.classList.remove(name); }; })], off = () => { for (const f of offs.splice(0).reverse()) f(); };
  const on = (own) => own ? lend(own, 'on', () => { const was = own.disabled; own.disabled = false; return () => { own.disabled = was; }; }) : null, put = (made) => lend(made, 'on', () => { document.adoptedStyleSheets = [...document.adoptedStyleSheets, made]; return () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== made); }; });
  try { offs.push(on([...document.styleSheets].find((s) => s.href === href)) ?? put(await once(href, async () => { const s = new CSSStyleSheet(); s.replaceSync(await look(href)); return s; }))); } catch (e) { off(); throw e; } return off;
}
const SHEET = new URL('../rally.css', import.meta.url).href;
export const style = (el) => wear(el, 'rally', SHEET);

/** 굳혀 둔 모형: 자리(16비트), 방향(8비트), 재질과 그늘(8비트 넷), 세모. 앞 것과의 차이만 낱자리로 갈라 눌러 두었다(build/shape.py의 squeeze) */
export async function solid(name, base) {
  const b = new Uint8Array(await get(name, (r) => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), base)), n = new DataView(b.buffer).getUint32(0, true), { v, i, scale } = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))); let at = 4 + n;
  const lane = (T, per, far = 0) => { const a = new T(v * 4); for (let k = 0; k < per; k++, at += v) for (let j = 0, x = 0; j < v; j++) { const z = b[at + j] | (far && b[at + j + far] << 8); a[j * 4 + k] = x += far ? (z >> 1) ^ -(z & 1) : z; } at += far; return a; };
  const P = lane(Int16Array, 3, v * 3), N = lane(Int8Array, 4), M = lane(Uint8Array, 4), I = new Uint16Array(i); for (let j = 0, top = 0; j < i; j++) { const c = b[at + j] | (b[at + i + j] << 8); I[j] = top - c; if (!c) top++; }
  return { scale, P, N, M, I };
}
/** 기억이 적은 휴대폰에서는 큰 그림을 절반으로 줄여 받는다 */
const small = (globalThis.navigator?.deviceMemory ?? 8) <= 3;
export const shrink = async (im) => { if (!small || Math.max(im.width, im.height) <= 2048) return im; const o = await createImageBitmap(im, { resizeWidth: im.width >> 1, resizeHeight: im.height >> 1, resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); im.close(); return o; };
const sheet = async (n) => { const [atlas, base, light] = await Promise.all([json(`${n}.json`), picture(`${n}-base.webp`).then(shrink), picture(`${n}-light.webp`).then(shrink)]); return { atlas, base, light }; };

/** 첫 화면에 서는 것만 먼저 받는다. 강변과 시내의 가게는 later()로, 달리는 동안 받는다 */
export async function art() {
  const [hill, road, crew, car, carFar, carDot, felt, city] = await Promise.all([sheet('hill'), sheet('road'), sheet('cast'), solid('car.bin'), solid('car-far.bin'), solid('car-dot.bin'), picture('felt.webp'), picture('city.webp')]);
  return { hill, road, crew, car, carFar, carDot, felt, city, later: () => sheet('shops') };
}
/** 첫 그림에 드는 것을 받아만 둔다. 화면에는 아무것도 붙이지 않는다 */
export const warm = () => hoard(() => { art(); faces(); look(SHEET); });
