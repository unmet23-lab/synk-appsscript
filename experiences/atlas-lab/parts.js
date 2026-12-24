/* 두 놀이와 첫 화면이 함께 쓰는 작은 도구 */
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const EASE = 'cubic-bezier(.22,1,.36,1)';
export const pause = ms => new Promise(r => setTimeout(r, ms));

/* 넓은 화면인지. 눕힌 휴대폰과 가로로 펼친 접는 폰도 넓은 화면으로 본다 */
export const isWide = (w, h) => w / h > 1.05 && (w >= 760 || h < 560);
/* 그리는 점의 수. 큰 모니터에서 그래픽 카드가 버거워하지 않게 600만 점에서 멈춘다 */
export const density = (w, h) => Math.min(2, devicePixelRatio || 1, Math.sqrt(6e6 / Math.max(1, w * h)));

export function rise(node, delay = 0) { if (!calm) node.animate([{ opacity: 0, transform: 'translateY(.32em)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay, easing: EASE, fill: 'backwards' }); }
export function button([text, act, kind = '']) {
  const link = typeof act === 'string', b = document.createElement(link ? 'a' : 'button'); b.textContent = text; b.className = kind;
  if (link) b.href = act; else { b.type = 'button'; b.onclick = act; } return b;
}
/* 그림을 못 받았으면 조금씩 더 기다렸다가 다시 받는다. 그림을 그리지 못하는 기기라면 바로 알린다 */
export async function keep(load) { for (let ms = 400; ; ms *= 2) { try { return await load(); } catch (e) { if (ms > 7000 || /webgl|shader/i.test(e)) throw e; await new Promise(r => setTimeout(r, ms)); } } }
/* 놀이하는 사이에 연결이 끊겼으면 돌아올 때까지 계속 받아 본다. 놀이를 떠났으면(left) 그만둔다 */
export async function stay(load, left) { while (!left()) { try { return await load(); } catch (e) { if (/webgl|shader/i.test(e)) throw e; await pause(1500); } } }
/* 휴대폰은 다른 앱에 다녀오는 사이에 그림 판을 거둬 가기도 한다. 되찾으면 back이 그 자리에서 다시 그리게 하고, 끝내 못 찾으면 화면을 새로 연다 */
export function lasting(canvas, back) {
  let id = 0; const late = () => { if (document.hidden) id = setTimeout(late, 8000); else location.reload(); };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); clearTimeout(id); id = setTimeout(late, 8000); }); canvas.addEventListener('webglcontextrestored', () => { clearTimeout(id); back(); });
}
/* 놀이 하나의 뿌리 안에서 이름으로 찾는다 */
export const parts = (root, names) => Object.fromEntries(names.map(n => [n, root.querySelector(`.${n}`)]));
