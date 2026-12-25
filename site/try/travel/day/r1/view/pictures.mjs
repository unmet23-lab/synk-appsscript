/* 그림을 부르는 곳. 한 번 부른 것은 다시 부르지 않고, 못 부른 것은 간격을 두고 다시 부른다 */
import { PHOTO } from './photos.mjs';

const base = new URL('../../pic/', import.meta.url), kept = new Map(), WAIT = [1500, 5000, 15000, 45000];
/* 크기는 셋이다. 목록에 놓는 작은 네모(s), 늘 쓰는 것(m), 크고 촘촘한 화면의 것(l). l은 실제로 찍은 사진에만 있다 */
const sharp = () => innerHeight * devicePixelRatio > 1500 && innerWidth > 600;
export const small = name => new URL(`s/${name}.webp`, base).href;
export const src = name => new URL(`${PHOTO[name] && sharp() ? 'l/' : ''}${name}.webp`, base).href;

function call(pic, nth = 0) {
  const img = new Image();
  img.decoding = 'async';
  const again = () => {
    pic.failed = true;
    pic.settle();
    if (nth < WAIT.length) pic.wait = setTimeout(() => call(pic, nth + 1), WAIT[nth]);
  };
  img.onload = async () => {
    try { await img.decode?.(); } catch { /* 풀다 만 그림도 그리면 보인다 */ }
    if (!img.naturalWidth) return again();
    Object.assign(pic, { img, w: img.naturalWidth, h: img.naturalHeight, ready: true, failed: false });
    pic.settle();
    for (const f of pic.told) f(pic);
    pic.told.length = 0;
  };
  img.onerror = again;
  img.src = src(pic.name);
}
export function picture(name) {
  if (kept.has(name)) return kept.get(name);
  const [fx, fy] = PHOTO[name]?.focus || [.5, .5];
  const pic = { name, img: null, w: 0, h: 0, ready: false, failed: false, fx, fy, told: [] };
  /* done은 첫 시도가 끝나면 풀린다. 그 뒤에 불린 그림은 told에 적은 곳에 알린다 */
  pic.done = new Promise(ok => { pic.settle = () => ok(pic); });
  kept.set(name, pic);
  call(pic);
  return pic;
}
/* 그림이 준비되면 부른다. 이미 준비됐으면 바로 */
export function seen(pic, f) { if (pic.ready) f(pic); else pic.told.push(f); }
/* 끊겼던 연결이 돌아오면 못 부른 그림을 바로 다시 부른다 */
globalThis.addEventListener?.('online', () => {
  for (const pic of kept.values()) if (pic.failed && !pic.ready) { clearTimeout(pic.wait); call(pic); }
});
