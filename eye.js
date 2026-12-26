// 휴대폰에서 연 경주의 맨 앞에 끼우는 눈(serve.mjs가 html 머리에 넣는다). 0.5초마다 제 모습을 적어 보내고, 주소의 ?off=로 그림 장치의 일을 하나씩 덜어 낸다.
//   off=aa(계단 지우기) a2c(투명도를 표본으로) srgb mip(그림 줄이기 모두) refl(비침만) aniso rest(미리 지어 보기) fence inst(여러 벌 그리기) draw(그리기 모두) dpr(곱기 1)
//   off=trace: 무거운 일을 하나 시킬 때마다 끝나기를 기다린다. 그림판을 잃으면 마지막으로 시킨 일이 남는다
(() => {
  const q = new URLSearchParams(location.search), off = new Set((q.get('off') ?? '').split(',').filter(Boolean)), tag = q.get('tag') ?? 'page', E = window.__eye = { frames: 0, lost: 0, back: 0, err: [], ring: [], calls: 0, born: Date.now(), card: '' };
  const post = (why = '') => { const r = window.rally, s = { tag, why, at: Date.now() - E.born, frames: E.frames, lost: E.lost, back: E.back, err: E.err.slice(-4), calls: E.calls, last: E.ring.slice(-6), phase: r?.phase ?? null, s: Math.round(r?.g?.s ?? 0), stat: r?.stat ?? null, sharp: r?.sharp ?? null, board: [...document.querySelectorAll('canvas')].slice(0, 2).map((c) => [c.width, c.height]), win: [innerWidth, innerHeight, devicePixelRatio], card: E.card }; return fetch('/state', { method: 'POST', body: JSON.stringify(s), keepalive: true }).catch(() => {}); };
  E.post = post; const bad = (m) => { E.err.push(String(m).slice(0, 300)); post('오류'); };
  addEventListener('error', (e) => bad(e.message ?? e.type)); addEventListener('unhandledrejection', (e) => bad(e.reason?.stack ?? e.reason)); setInterval(post, 500); post('쪽이 열림');
  const beat = () => { E.frames++; requestAnimationFrame(beat); }; requestAnimationFrame(beat);
  if (off.has('dpr')) Object.defineProperty(window, 'devicePixelRatio', { get: () => 1 });
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, o) {
    if (kind !== 'webgl2') return get.call(this, kind, o); if (off.has('aa')) o = { ...o, antialias: false };
    const gl = get.call(this, kind, o); if (!gl || gl.seen) return gl; gl.seen = true;
    this.addEventListener('webglcontextlost', () => { E.lost++; post('그림판을 잃음'); }, true); this.addEventListener('webglcontextrestored', () => { E.back++; post('그림판을 되찾음'); }, true);
    const info = gl.getExtension('WEBGL_debug_renderer_info'); E.card = `${gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)} / 표본 ${gl.getParameter(gl.SAMPLES)}`;
    const none = new WeakSet(), wrap = (k, f) => { const was = gl[k].bind(gl); gl[k] = (...a) => f(was, ...a); };
    if (off.has('a2c')) wrap('enable', (was, c) => { if (c !== gl.SAMPLE_ALPHA_TO_COVERAGE) was(c); });
    if (off.has('aniso')) wrap('getExtension', (was, n) => (/anisotropic/.test(n) ? null : was(n)));
    if (off.has('fence')) wrap('fenceSync', () => null);
    if (off.has('srgb')) wrap('texImage2D', (was, t, l, inner, ...a) => was(t, l, inner === gl.SRGB8_ALPHA8 ? gl.RGBA8 : inner, ...a));
    if (off.has('mip') || off.has('refl')) {
      let on = null; wrap('bindTexture', (was, t, x) => { on = x; was(t, x); }); wrap('texImage2D', (was, ...a) => { if (a.length === 9 && a[8] === null && on) none.add(on); was(...a); });
      const skip = () => off.has('mip') || (on && none.has(on)); wrap('generateMipmap', (was, t) => { if (!skip()) was(t); }); wrap('texParameteri', (was, t, p, v) => was(t, p, p === gl.TEXTURE_MIN_FILTER && v === gl.LINEAR_MIPMAP_LINEAR && skip() ? gl.LINEAR : v));
    }
    let vao = null, program = 0; const names = new WeakMap(); let n = 0; wrap('bindVertexArray', (was, v) => { vao = v; was(v); }); wrap('useProgram', (was, p) => { if (p && !names.has(p)) names.set(p, ++n); program = p ? names.get(p) : 0; was(p); });
    const draws = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'];
    for (const k of draws) wrap(k, (was, ...a) => { if (off.has('draw') || (off.has('rest') && !vao) || (off.has('inst') && /Instanced/.test(k))) return; was(...a); });
    if (off.has('trace')) {
      let dead = false; const say = (a) => a.map((v) => (v === null ? 'null' : typeof v === 'object' ? (v.width ? `${v.width}x${v.height}` : v.byteLength ? `${v.constructor.name}:${v.length}` : v.constructor.name) : v)).join(',').slice(0, 90);
      for (const k of [...draws, 'texImage2D', 'texSubImage2D', 'generateMipmap', 'linkProgram', 'bufferData', 'renderbufferStorage', 'clear', 'fenceSync', 'readPixels']) wrap(k, (was, ...a) => {
        const r = was(...a); if (dead) return r; E.calls++; E.ring.push(`${E.calls} ${k}(${say(a)}) 셰이더${program}${vao ? '' : ' 빈틀'}`); if (E.ring.length > 40) E.ring.shift(); gl.finish(); const e = gl.getError();
        if (gl.isContextLost()) { dead = true; E.err.push(`잃기 앞의 일: ${E.ring.slice(-3).join(' | ')}`); post('여기서 잃음'); } else if (e) { E.err.push(`${E.ring.at(-1)} 오류 ${e}`); } return r;
      });
    }
    return gl;
  };
})();
