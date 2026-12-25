// 시험용. 앱의 무대를 그대로 불러 지금 모습을 읽기만 한다. 앱이 하는 일은 바꾸지 않는다
import { S, city, app, form } from '/try/travel/day/r1/stage.mjs';
const V = document.querySelector('#table canvas'), t0 = performance.now(), box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
let paints = 0, slow = 0, busy = 0, opened = 0;
const paint = city.paint;
city.paint = function (...a) { const t = performance.now(), r = paint.apply(this, a), d = performance.now() - t; paints += 1; busy += d; slow = Math.max(slow, d); return r; };
const wait = setInterval(() => { if (S.open && (city.all || city.plain)) { opened = Math.round(performance.now()); clearInterval(wait); } }, 50);
const seen = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && +c.opacity > .3 && !e.closest('[hidden]') && r.right > 0 && r.left < innerWidth && r.top < innerHeight && r.bottom > 0; };
window.__see = () => {
  const gl = city.gpu?.gl, i = gl?.getExtension('WEBGL_debug_renderer_info'), sheet = document.querySelector('dialog.sheet:not(.away)'), v = window.visualViewport;
  return {
    ready: Boolean(S.open && (city.gpu ? city.all : city.plain)), opened, from: Math.round(t0), scene: S.scene, q: S.q, step: S.step, m: Math.round(S.m), goal: Math.round(S.goal), minute: Math.round(city.minute), play: Boolean(S.play),
    gpu: Boolean(city.gpu), plain: Boolean(city.plain), why: String(city.why || ''), grade: city.grade, on: Boolean(city.on), sets: [...(city.sets || [])], near: Object.values(city.near || {}).filter(n => n.set).length, rested: Boolean(city.rested),
    gl: gl ? String(gl.getParameter(i ? i.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '', lost: gl ? gl.isContextLost() : null, canvas: [V.width, V.height], win: [innerWidth, innerHeight, devicePixelRatio], vv: v ? [Math.round(v.width), Math.round(v.height), +v.scale.toFixed(2)] : null,
    form: form(), calm: document.documentElement.dataset.calm, paints, busy: Math.round(busy), slow: Math.round(slow), stops: S.stops.length, sel: S.sel, sheet: sheet ? sheet.className : '', does: [...document.querySelectorAll('#do button')].filter(seen).map(b => b.textContent.trim()),
    night: +(city.night || 0).toFixed(2), title: (document.querySelector('#bold')?.textContent || '') + ' ' + (document.querySelector('#light')?.textContent || ''), towns: document.querySelectorAll('.town').length, panes: [...document.querySelectorAll('.pane:not(.gone)')].filter(seen).length,
    at: Object.fromEntries(Object.entries({ do0: '#do button', do1: '#do button:nth-child(2)', town: '.town.show', pane: '.pane:not(.gone)', mini: '#mini', shut: 'dialog.sheet:not(.away) .shut' }).map(([k, q]) => { const e = document.querySelector(q), r = e && seen(e) && e.getBoundingClientRect(), high = r && r.top < 50 && /^(do|town|pane)/.test(k); return [k, r && !high ? [Math.round(r.left + Math.min(r.width, 90) / 2), Math.round(r.top + r.height / 2)] : null]; })),
    table: box(document.querySelector('#table')), ruler: box(document.querySelector('#ruler')),
  };
};
/** 보이는 단추와 글이 화면 밖으로 나갔거나, 잘렸거나, 덮였거나, 손가락에 작은지 */
window.__layout = () => {
  const bad = [], W = innerWidth, H = innerHeight, open = document.querySelector('dialog.sheet:not(.away)'), top = open || app;
  for (const e of top.querySelectorAll('button,a,[role=slider],h1,h2,p')) {
    if (!seen(e) || e.closest('.gone') || (!open && e.closest('dialog')) || (e.matches('.town') && S.q !== 'area')) continue;
    const r = e.getBoundingClientRect(), name = `${e.id || e.className || e.tagName} ${(e.textContent || '').trim().slice(0, 14)}`;
    if (!open && (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1)) bad.push(`화면 밖 ${name} ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
    /* 사진 칸의 보기는 칸이 좁으면 일부러 가려 둔다 */
    if (!e.matches('.pane') && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible') bad.push(`글이 잘림 ${name}`);
    if (/^(BUTTON|A)$/.test(e.tagName) && r.top >= 0 && r.bottom <= H && r.left >= 0 && r.right <= W) {
      const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (x && !e.contains(x) && !x.contains(e) && !(open && x.closest('.foot'))) bad.push(`덮임 ${name} ← ${x.id || x.className || x.tagName}`);
    }
  }
  const root = document.documentElement;
  return { 흠: bad.slice(0, 12), 넘침: root.scrollWidth - root.clientWidth, 세로넘침: root.scrollHeight - root.clientHeight, 창: [W, H] };
};
window.__lose = () => { window.__x = city.gpu?.gl.getExtension('WEBGL_lose_context'); window.__x?.loseContext(); return Boolean(window.__x); };
window.__back = () => { window.__x?.restoreContext(); return true; };
