// 화면의 크기를 재는 한 곳. 큰 화면에서는 무대(#app)를 같은 짜임 그대로 통째로 키우고, 안에서는 모두 키우기 전의 크기로 셈한다.
const BASE = [1280, 760], WIDE = 900;                                  // 큰 화면의 바탕 크기. 이보다 넉넉한 만큼 키운다
/** k 키운 배율, w와 h 키우기 전의 크기(css px) */
export const view = { k: 1, w: innerWidth, h: innerHeight };
/** sure면 휴대폰에서도 지금의 높이로 다시 잰다(새 장을 놓을 때) */
export function look(sure = false) {
  const w = innerWidth, h = innerHeight, wide = w >= WIDE, root = document.documentElement; if (!sure && !wide && view.w === w && Math.abs(view.h - h) < 130 && root.style.getPropertyValue('--k')) return; // 휴대폰 주소창이 접히는 정도로는 바꾸지 않는다
  view.k = wide ? Math.round(Math.max(1, Math.min(2.4, w / BASE[0], h / BASE[1])) * 1000) / 1000 : 1; view.w = w / view.k; view.h = h / view.k;
  root.style.setProperty('--k', String(view.k)); root.style.setProperty('--vh', `${view.h / 100}px`); root.toggleAttribute('data-snug', wide && view.w < 1310); // 양옆이 좁으면 이름을 종이 위에 둔다
}
look(); addEventListener('resize', () => look());
/** 손끝의 자리 */
export const spot = (e) => ({ x: e.clientX / view.k, y: e.clientY / view.k });
export const rectOf = (el) => { const r = el.getBoundingClientRect(), { k } = view; return { left: r.left / k, top: r.top / k, right: r.right / k, bottom: r.bottom / k, width: r.width / k, height: r.height / k }; };
/** 1px을 몇 점으로 그릴지 */
export const dots = (most = 3) => Math.min((globalThis.devicePixelRatio || 1) * view.k, most);
