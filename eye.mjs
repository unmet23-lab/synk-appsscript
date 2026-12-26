// 시험용. 앱의 무대를 그대로 불러 지금 모습을 읽기만 한다. 앱이 하는 일은 바꾸지 않는다
while (!window.__stage) await new Promise(r => setTimeout(r, 20)); // 공개본은 한 묶음이라, 시험용 묶음의 main.mjs 끝에 무대를 내놓는 두 줄을 더한다(README)
const { S, city, app, form } = window.__stage;
const V = document.querySelector('#table canvas'), t0 = performance.now(), box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
let paints = 0, slow = 0, busy = 0, opened = 0;
const paint = city.paint;
city.paint = function (...a) { const t = performance.now(), r = paint.apply(this, a), d = performance.now() - t; paints += 1; busy += d; slow = Math.max(slow, d); return r; };
/* 그래픽을 잃은 때, 흐린 날 모형으로 바뀐 때, 그 그림이 다 온 때를 적는다 */
const diary = window.__diary = []; let was = '';
const note = t => diary.push(`${Math.round(performance.now())} ${t}`);
for (const t of ['webglcontextlost', 'webglcontextrestored']) document.addEventListener(t, () => note(t + ' ' + city.why), true);
setInterval(() => { const p = city.plain?.pics, now = `${city.gpu ? '해' : ''}${city.plain ? '흐림' : ''} 등급${city.grade} ${city.why || ''} ${p ? Object.entries(p).map(([k, v]) => k + (v.pic ? 'O' : 'X')).join(',') : ''}`; if (now !== was) note(was = now); }, 100);
/* 해를 비춘 판에 그림이 있는지 앱의 still로 직접 읽는다. 화면에 올리지 못한 것과 그리지 못한 것을 가린다 */
window.__still = async () => { const { canvas } = await city.still({ w: 160, h: 160, pts: [[city.at[0], city.at[1], 0]], max: 8 }); const d = canvas.getContext('2d').getImageData(0, 0, 160, 160).data; let n = 0; for (let i = 0; i < d.length - 8; i += 4) n += Math.abs(d[i] - d[i + 4]); return +(n / 25600).toFixed(2); };
const wait = setInterval(() => { if (S.open && (city.all || city.plain)) { opened = Math.round(performance.now()); clearInterval(wait); } }, 50);
const seen = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && +c.opacity > .3 && !e.closest('[hidden]') && r.right > 0 && r.left < innerWidth && r.top < innerHeight && r.bottom > 0; };
window.__see = () => {
  const gl = city.gpu?.gl, i = gl?.getExtension('WEBGL_debug_renderer_info'), sheet = document.querySelector('dialog.sheet:not(.away)'), v = window.visualViewport;
  return {
    ready: Boolean(S.open && !(city.gpu && city.plain)), opened, from: Math.round(t0), scene: S.scene, q: S.q, step: S.step, m: Math.round(S.m), goal: Math.round(S.goal), minute: Math.round(city.minute), play: Boolean(S.play),
    gpu: Boolean(city.gpu), plain: Boolean(city.plain), why: String(city.why || ''), grade: city.grade, on: Boolean(city.on), sets: [...(city.sets || [])], near: Object.values(city.near || {}).filter(n => n.set).length, rested: Boolean(city.rested), pics: Object.entries(city.plain?.pics || {}).filter(([, v]) => v.pic).map(([k]) => k),
    gl: gl ? String(gl.getParameter(i ? i.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '', lost: gl ? gl.isContextLost() : null, canvas: (c => [c.width, c.height])(city.gpu ? V : city.canvas), win: [innerWidth, innerHeight, devicePixelRatio], vv: v ? [Math.round(v.width), Math.round(v.height), +v.scale.toFixed(2)] : null,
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

/** 이름표나 단추가 없는 모형 위의 자리. 이름표 위에서 시작한 밀기는 앱이 아직 받지 않는다 */
window.__free = () => { const r = document.querySelector('#table').getBoundingClientRect(); for (let k = .1; k < .45; k += .02) for (let j = .06; j < .4; j += .03) { const p = [r.left + r.width * j, Math.min(r.bottom, innerHeight) * k], e = document.elementFromPoint(...p); if (e?.closest('#table') && !e.closest('button')) return p.map(Math.round); } return null; };
