if (new URLSearchParams(location.search).has('light')) { Object.defineProperty(window, 'devicePixelRatio', { get: () => .5 }); const was = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, o) { return was.call(this, kind, kind === 'webgl2' ? { ...o, antialias: false } : o); }; }
// 휴대폰 시험에서만 쪽 맨 앞에 끼우는 눈. 앱이 하는 일은 바꾸지 않고, 오류와 손길과 소리 장치와 방문 기록에 생긴 일을 적어 두었다가 물으면 답한다: __eye
(() => {
  if (window.__eye) return;
  const now = () => Math.round(performance.now()), log = [], err = [], r1 = (v) => Math.round(v * 10) / 10;
  const put = (kind, ...a) => { log.push([now(), kind, ...a]); if (log.length > 4000) log.splice(0, 1500); };
  const nameOf = (el) => { if (el === document || el === window || !el) return el === document ? 'document' : 'window'; const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''; return `${(el.tagName || '?').toLowerCase()}${el.id ? `#${el.id}` : ''}${c ? `.${c}` : ''}`; };

  // ── 오류 ──
  addEventListener('error', (e) => { const x = e.target && e.target !== window ? `못 받음 ${e.target.currentSrc || e.target.src || e.target.href || e.target.tagName}` : `${e.message} ${(e.filename || '').split('/').pop()}:${e.lineno}`; err.push(x); put('오류', x); }, true);
  addEventListener('unhandledrejection', (e) => { const x = `약속 ${e.reason?.stack || e.reason?.message || e.reason}`.slice(0, 400); err.push(x); put('오류', x); });
  for (const name of ['error', 'warn']) { const was = console[name]; console[name] = (...a) => { const x = `${name === 'warn' ? '주의 ' : ''}${a.map((v) => String(v?.stack ?? v)).join(' ').slice(0, 300)}`; if (name === 'error') err.push(x); put('콘솔', x); was.apply(console, a); }; }

  // ── 손길 ── 마지막으로 뗀 때(진짜 손길만)를 함께 적어 둔다
  let hand = -1e9, moves = 0, moved = null; const who = (e) => `${e.pointerType ?? '-'}#${e.pointerId ?? '-'}@${r1(e.timeStamp)}`, active = () => (navigator.userActivation ? (navigator.userActivation.isActive ? '누름 안' : '누름 밖') : '모름');
  // window.__lock(이 PC에서만, LOCK=1): 사파리처럼 톡 친 손길에만 소리판을 연다. 0.75초보다 길게 누르거나 끈 손길은 치지 않는다
  const grip = { down: 0, up: 0, x: 0, y: 0, far: false }, tapped = () => !window.__lock || (grip.up > 0 && grip.up - grip.down < 750 && !grip.far && performance.now() - grip.up < 1000);
  if (window.__lock) { addEventListener('pointerdown', (e) => Object.assign(grip, { down: performance.now(), up: 0, x: e.clientX, y: e.clientY, far: false }), true); addEventListener('pointermove', (e) => { if (!grip.up && Math.hypot(e.clientX - grip.x, e.clientY - grip.y) > 10) grip.far = true; }, true); addEventListener('pointerup', () => { grip.up = performance.now(); }, true); Object.defineProperty(Navigator.prototype, 'userActivation', { configurable: true, get: () => ({ isActive: tapped(), hasBeenActive: grip.up > 0 }) });
    if (window.Clipboard) for (const name of ['writeText', 'write']) { const own = Clipboard.prototype[name]; Clipboard.prototype[name] = function (...a) { put('주소 복사', tapped() ? '됨' : '막힘'); return tapped() ? own.apply(this, a) : Promise.reject(new DOMException('사파리의 규칙을 흉내 냄', 'NotAllowedError')); }; } const run = document.execCommand; Document.prototype.execCommand = function (what, ...a) { return what === 'copy' && !tapped() ? false : run.call(this, what, ...a); }; }
  // window.__old(이 PC에서만, OLD=1): 크로미움 146까지처럼, 앱이 pointerdown을 막은 손길의 click에 횟수(detail)를 0으로 준다(크로미움 427367148)
  // window.__hold(이 PC에서만, HOLD=1): 진짜 안드로이드의 크롬처럼, 0.5초보다 길게 누른 손길에는 click을 보내지 않고 contextmenu만 보낸다. PC의 크롬은 길게 눌러도 click을 보낸다
  if (window.__hold) { let from = 0, long = false; addEventListener('pointerdown', () => { from = performance.now(); long = false; }, true); addEventListener('pointerup', () => { long = performance.now() - from > 500; }, true); addEventListener('click', (e) => { if (e.isTrusted && long) { long = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true); }
  if (window.__old) { let down = null; addEventListener('pointerdown', (e) => { down = e; }, true); addEventListener('click', (e) => { if (e.isTrusted && down?.defaultPrevented) Object.defineProperty(e, 'detail', { value: 0 }); }, true); }
  for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'dblclick', 'contextmenu', 'touchcancel', 'gesturestart', 'gestureend']) {
    addEventListener(type, (e) => {
      if (type === 'pointerdown') { moves = 0; moved = null; } if (['pointerup', 'click', 'touchend'].includes(type) && e.isTrusted) hand = performance.now();
      const at = [r1(e.clientX ?? 0), r1(e.clientY ?? 0)]; put(type, ...at, nameOf(e.target), ...(type === 'pointerup' || type === 'pointercancel' ? [`옮김 ${moves}`, moved] : []), ...(type === 'click' ? [e.detail] : []), ...(/^pointer|click$/.test(type) ? [who(e)] : [])); if (type === 'contextmenu') setTimeout(() => put('메뉴 막음', e.defaultPrevented), 0);
    }, { capture: true, passive: true });
  }
  addEventListener('pointermove', (e) => { moves += 1; moved = [r1(e.clientX), r1(e.clientY)]; }, { capture: true, passive: true });
  document.addEventListener('selectionchange', () => { const s = String(getSelection() ?? ''); if (s) put('글이 골라짐', s.slice(0, 24), nameOf(getSelection().anchorNode?.parentElement)); });

  // ── 창과 쪽 ──
  const vv = () => { const v = window.visualViewport; return v ? [r1(v.width), r1(v.height), r1(v.offsetLeft), r1(v.offsetTop), Math.round(v.scale * 1000) / 1000] : null; };
  addEventListener('resize', () => put('창', innerWidth, innerHeight)); addEventListener('scroll', (e) => { if (e.target === document) put('쪽 밀림', r1(scrollX), r1(scrollY)); }, { capture: true, passive: true });
  window.visualViewport?.addEventListener('resize', () => put('보이는 창', ...vv())); window.visualViewport?.addEventListener('scroll', () => put('보이는 창 밀림', ...vv()));
  document.addEventListener('visibilitychange', () => put('보임', document.visibilityState), true); for (const n of ['pagehide', 'pageshow', 'freeze', 'resume']) (n === 'freeze' || n === 'resume' ? document : window).addEventListener(n, (e) => put(n, e.persisted ?? ''), true);

  // 화면이 바뀐 때와 다른 탭이 기록을 고친 때. 단계마다 새 탭이 열리고 앞 탭은 뒤에 남아 있어, 앱이 스스로 화면을 옮긴 까닭을 가릴 때 본다
  addEventListener('storage', (e) => { let v = null; try { v = JSON.parse(e.newValue ?? 'null'); } catch { /* 글로 적은 값 */ } put('다른 탭이 고침', e.key ?? '모두 지움', v?.now?.id ?? null, v?.day ? '날 있음' : '날 없음'); });
  let scene = ''; setInterval(() => { const w = window.press?.where, name = w ? `${w[0]} ${w[1]?.id ?? ''}`.trim() : ''; if (name !== scene) { scene = name; put('화면', name || '없음'); } }, 120);

  // ── 방문 기록 ──
  for (const name of ['pushState', 'replaceState', 'back', 'go']) { const was = history[name]; history[name] = function wrapped(...a) { put(name, JSON.stringify(a[0] ?? null), `손길 ${Math.round(performance.now() - hand)}ms 뒤`, active()); return was.apply(this, a); }; }
  addEventListener('popstate', (e) => { put('popstate', JSON.stringify(e.state), `손길 ${Math.round(performance.now() - hand)}ms 뒤`); window.__eye.pop?.(e); }, true); // pop: 앱보다 먼저 볼 것이 있을 때 단계가 채운다

  // ── 소리 ── 장치마다 상태가 바뀐 때, 멈춘 장치에 걸어 둔 소리, 스피커로 나간 크기
  const audio = { all: [], asleep: [], starts: 0, loud: [], films: [] }, Ctx = window.AudioContext, Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (Ctx) {
    window.AudioContext = class AudioContext extends Ctx {
      constructor(...a) { super(...a); if (window.__lock) super.suspend(); const n = audio.all.push(this) - 1; put('소리 장치 만듦', n, this.state, this.sampleRate); this.addEventListener('statechange', () => put('소리 장치', n, this.state)); }
      resume() { put('소리 깨우기', audio.all.indexOf(this), this.state, active(), log.filter((x) => /^(pointer|click|touch)/.test(x[1])).at(-1)?.[1] ?? ''); return tapped() ? super.resume() : new Promise(() => {}); }
      suspend() { put('소리 재우기', audio.all.indexOf(this), this.state); return super.suspend(); }
    };
    const S = window.AudioBufferSourceNode.prototype, begin = S.start, link = AudioNode.prototype.connect, taps = new Map();
    S.start = function start(...a) { const c = this.context; if (!(Off && c instanceof Off)) { audio.starts += 1; if (c.state !== 'running') audio.asleep.push([now(), audio.all.indexOf(c), r1(a[2] ?? this.buffer?.duration ?? 0)]); } return begin.apply(this, a); };
    AudioNode.prototype.connect = function connect(to, ...more) {
      const c = this.context; if (to instanceof AudioDestinationNode && !(Off && c instanceof Off)) { let tap = taps.get(c); if (!tap) { tap = c.createAnalyser(); tap.fftSize = 8192; taps.set(c, tap); } if (this !== tap) try { link.call(this, tap); } catch { /* 재는 귀를 못 붙이면 재지 않는다 */ } }
      return link.call(this, to, ...more);
    };
    const wave = new Float32Array(8192); setInterval(() => { for (const [c, tap] of taps) { if (c.state !== 'running') continue; tap.getFloatTimeDomainData(wave); let s = 0, top = 0; for (const v of wave) { s += v * v; if (Math.abs(v) > top) top = Math.abs(v); } audio.loud.push([now(), audio.all.indexOf(c), Math.sqrt(s / wave.length), top]); } if (audio.loud.length > 1500) audio.loud.splice(0, 500); }, 160);
  }
  const M = HTMLMediaElement.prototype, roll = M.play; M.play = function play() { const p = roll.apply(this), src = (this.currentSrc || this.src || '').split('/').pop().split('?')[0]; p?.catch?.((e) => put('영상 못 틂', src, String(e.name))); return p; };
  const seat = navigator.audioSession, kind = seat && Object.getOwnPropertyDescriptor(Object.getPrototypeOf(seat), 'type'), sits = () => { try { return seat ? `${seat.type}/${seat.state ?? ''}` : null; } catch { return null; } };
  if (kind?.set) try { Object.defineProperty(Object.getPrototypeOf(seat), 'type', { ...kind, set(v) { const old = kind.get.call(this); kind.set.call(this, v); if (old !== v) put('소리 자리', old, v); } }); seat.addEventListener?.('statechange', () => put('소리 자리 상태', sits())); } catch { /* 바꿀 수 없는 브라우저 */ }
  const Ears = window.MediaDevices?.prototype, ask = Ears?.getUserMedia, trackOf = (t) => [t.label, t.readyState, t.muted ? '소리 막힘' : '소리 남'];
  if (ask) Ears.getUserMedia = function getUserMedia(...a) {
    const t = now(); put('마이크 물음', active(), sits()); const p = ask.apply(this, a);
    p.then((s) => { put('마이크 열림', `${now() - t}ms`, sits(), ...s.getAudioTracks().map(trackOf)); for (const x of s.getAudioTracks()) for (const n of ['ended', 'mute', 'unmute']) x.addEventListener(n, () => put(`마이크 ${{ ended: '끊김', mute: '소리 막힘', unmute: '소리 남' }[n]}`, sits(), trackOf(x))); }, (e) => put('마이크 막힘', `${now() - t}ms`, e.name, e.message, sits()));
    return p;
  };
  const Track = window.MediaStreamTrack?.prototype, off = Track?.stop; if (off) Track.stop = function stop() { if (this.kind === 'audio') put('마이크 놓음', sits(), trackOf(this)); return off.apply(this); };
  const Rec = window.MediaRecorder?.prototype, turnOn = Rec?.start; if (turnOn) Rec.start = function start(...a) { put('담기 시작', this.mimeType, sits(), ...this.stream.getAudioTracks().map(trackOf)); this.addEventListener('dataavailable', (e) => put('담긴 토막', e.data.size, e.data.type)); this.addEventListener('stop', () => put('담기 끝', sits(), ...this.stream.getAudioTracks().map(trackOf))); this.addEventListener('error', (e) => put('담다가 난 오류', String(e.error ?? e.type))); return turnOn.apply(this, a); };
  if (window.__mute && window.BlobEvent) Object.defineProperty(BlobEvent.prototype, 'data', { configurable: true, get: () => new Blob([]) }); // MUTE=1: 마이크는 열리는데 담긴 것이 없는 기기(가상 아이폰 26과 27에서 본 모습)

  // ── 그림판 ──
  const boards = [], C = HTMLCanvasElement.prototype, look = C.getContext, panes = [], wells = [];
  /** 놀이가 그림 장치에 올린 그림을 적어 둔다. 화면이 까맣게 나왔을 때 어느 그림이 비었는지 읽어 본다(panes) */
  const watch = (g) => { for (const name of ['texImage2D', 'texImage3D']) { const raw = g[name], deep = name === 'texImage3D'; g[name] = function texImage(...a) { const r = raw.apply(this, a), src = a.at(-1); if (a[2] === 0x881A && !src) wells.push({ g: this, tex: this.getParameter(this.TEXTURE_BINDING_2D), w: a[3], h: a[4], t: now() }); if (src && typeof src === 'object' && a[1] === 0) panes.push({ g: this, deep, tex: this.getParameter(deep ? this.TEXTURE_BINDING_3D : this.TEXTURE_BINDING_2D), w: src.width ?? a[3], h: src.height ?? a[4], d: deep ? a[5] : 1, what: src.constructor?.name ?? '', t: now() }); return r; }; } };
  C.getContext = function getContext(kind, ...a) { const g = look.call(this, kind, ...a); if (/webgl/.test(kind) && !this.__seen) { this.__seen = 1; boards.push([this.id || nameOf(this), kind, Boolean(g)]); put('그림판', this.id, kind, g ? '됨' : '안 됨'); if (g && this.id !== 'ink') watch(g); this.addEventListener('webglcontextlost', () => put('그림판 잃음', this.id)); this.addEventListener('webglcontextrestored', () => put('그림판 돌아옴', this.id)); } return g; };

  // ── 물으면 답한다 ──
  const box = (el) => { const r = el.getBoundingClientRect(); return [r1(r.left), r1(r.top), r1(r.width), r1(r.height)]; };
  const safe = () => { const d = document.createElement('i'); d.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'; (document.body || document.documentElement).append(d); const s = getComputedStyle(d), v = ['Top', 'Right', 'Bottom', 'Left'].map((k) => parseFloat(s[`padding${k}`]) || 0); d.remove(); return v; };
  /** 보이는 창이 시작하는 자리[왼쪽, 위](쪽의 자리로)와 배율. 기기 자판이 쪽을 밀어 올렸을 때 크롬은 붙박이의 자리를 그대로 말하고 사파리는 밀린 만큼 옮겨 말한다. 그래서 맨 위에 점 하나를 붙박아 놓고 잰다 */
  const sight = () => { const v = window.visualViewport; if (!v) return [0, 0, 1]; const d = document.createElement('i'); d.style.cssText = 'position:fixed;visibility:hidden;left:0;top:0;width:0;height:0'; (document.body || document.documentElement).append(d); const b = d.getBoundingClientRect(); d.remove(); return [r1(b.left + v.offsetLeft), r1(b.top + v.offsetTop), Math.round(v.scale * 1000) / 1000]; };
  const eye = window.__eye = {
    log, err, audio, boards, put, box, nameOf, vv, now, sight,
    since: (t, kinds = null) => log.filter((x) => x[0] >= t && (!kinds || kinds.test(x[1]))).slice(-160),
    /** 그 뒤로 스피커에 나간 가장 큰 소리 [고른 크기, 꼭대기] */
    heard: (t) => audio.loud.filter((x) => x[0] >= t).reduce((m, x) => [Math.max(m[0], x[2]), Math.max(m[1], x[3])], [0, 0]).map((v) => Math.round(v * 1000) / 1000),
    pads: () => { const k = window.press; if (!k?.deck) return []; const z = k.view.k; return k.deck.pads.map((p, i) => ({ i, word: p.word, value: ['string', 'number'].includes(typeof p.value) ? p.value : null, x: r1(p.home.x * z), y: r1(p.home.y * z), w: r1(p.w * z), u: r1(p.u * z), now: [r1(p.x.x * z), r1((p.y.x - p.z.x) * z)], up: p.film.x > .95 && p.show.x > .9, off: Boolean(p.out || p.hit.hidden), hold: Boolean(p.item.hold), held: r1(p.held.to), role: p.role ?? null })); },
    keys: () => { const k = window.press, z = k.view.k; return k.deck.keys.map((p) => ({ word: p.item.word, up: p.item.up ?? null, value: p.value, x: r1(p.home.x * z), y: r1(p.home.y * z), w: r1(p.w * z), ok: p.film.x > .9 })); },
    /** 보이는 것 하나의 [가운데 x, y, 너비, 높이] */
    at: (sel, i = 0) => { const el = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length)[i]; if (!el) return null; const [x, y, w, h] = box(el); return [r1(x + w / 2), r1(y + h / 2), w, h]; },
    text: (sel, i = 0) => document.querySelectorAll(sel)[i]?.textContent?.trim() ?? null,
    hit: (x, y) => nameOf(document.elementFromPoint(x, y)),
    /** 그림판에 그려진 밝기(0~255)를 여덟 장 동안 재어 가장 밝은 것. 놀이가 막 그린 바로 그 장에서만 읽힌다 */
    shine: (sel) => new Promise((ok) => { const c = document.querySelector(sel), s = document.createElement('canvas'), x = s.getContext('2d', { willReadFrequently: true }); if (!c) { ok(null); return; } s.width = s.height = 16; let best = 0, n = 0; const step = () => { x.drawImage(c, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; let m = 0; for (let i = 0; i < d.length; i += 4) m += (d[i] + d[i + 1] + d[i + 2]) / 3; best = Math.max(best, m / 256); if ((n += 1) < 8) requestAnimationFrame(step); else ok(r1(best)); }; requestAnimationFrame(step); }),
    /** 올려 둔 그림마다 스무 자리를 읽은 [무엇, 너비x높이, 가장 밝은 값, 고른 값]. 가장 밝은 값이 0이면 빈 그림이다 */
    panes: () => panes.filter((p) => p.w * p.h >= 256 && !p.g.isContextLost() && p.g.isTexture(p.tex)).map((p) => { const { g } = p, was = g.getParameter(g.READ_FRAMEBUFFER_BINDING), f = g.createFramebuffer(), px = new Uint8Array(4 * 16); g.bindFramebuffer(g.READ_FRAMEBUFFER, f); if (p.deep) g.framebufferTextureLayer(g.READ_FRAMEBUFFER, g.COLOR_ATTACHMENT0, p.tex, 0, p.d - 1); else g.framebufferTexture2D(g.READ_FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, p.tex, 0); const whole = g.checkFramebufferStatus(g.READ_FRAMEBUFFER) === g.FRAMEBUFFER_COMPLETE; let top = 0, sum = 0, n = 0; if (whole) for (let k = 0; k < 20; k += 1) { g.readPixels(Math.floor((p.w - 4) * ((k % 5) + .5) / 5), Math.floor((p.h - 4) * (Math.floor(k / 5) + .5) / 4), 4, 4, g.RGBA, g.UNSIGNED_BYTE, px); for (let i = 0; i < px.length; i += 4) { const v = Math.max(px[i], px[i + 1], px[i + 2]); top = Math.max(top, v); sum += v; n += 1; } } g.bindFramebuffer(g.READ_FRAMEBUFFER, was); g.deleteFramebuffer(f); return [`${p.what}${p.deep ? ' 표' : ''}`, `${p.w}x${p.h}`, whole ? top : '못 읽음', n ? r1(sum / n) : null, p.t]; }),
    /** 빛을 담는 중간 판(RGBA16F)마다 [너비x높이, 읽은 점, 셈할 수 없는 값(NaN), 끝없는 값, 0인 점, 가장 큰 값, 고른 값]. NaN이 한 점이라도 있으면 번짐을 타고 온 화면이 까매진다 */
    wells: () => wells.filter((p) => !p.g.isContextLost() && p.g.isTexture(p.tex)).map((p) => {
      const { g } = p, was = g.getParameter(g.READ_FRAMEBUFFER_BINDING), f = g.createFramebuffer(), o = [`${p.w}x${p.h}`, 0, 0, 0, 0, 0, 0]; g.bindFramebuffer(g.READ_FRAMEBUFFER, f); g.framebufferTexture2D(g.READ_FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, p.tex, 0);
      if (g.checkFramebufferStatus(g.READ_FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) o.push('못 읽음'); else { const cut = p.w * p.h > 3e5 ? 6 : 1, w = Math.floor(p.w / cut), h = Math.floor(p.h / cut), px = new Float32Array(w * h * 4), spots = cut > 1 ? [[0, 0], [2, 1], [4, 1], [1, 2], [3, 3], [5, 4], [0, 5], [2, 5], [5, 5]] : [[0, 0]]; for (const [i, j] of spots) { g.readPixels(i * w, j * h, w, h, g.RGBA, g.FLOAT, px); for (let k = 0; k < px.length; k += 4) { const v = Math.max(px[k], px[k + 1], px[k + 2]); o[1] += 1; if (Number.isNaN(px[k] + px[k + 1] + px[k + 2])) o[2] += 1; else if (!Number.isFinite(v)) o[3] += 1; else { if (!v) o[4] += 1; o[5] = Math.max(o[5], v); o[6] += v; } } } o[6] = Math.round(o[6] / Math.max(1, o[1] - o[2] - o[3]) * 1000) / 1000; o[5] = Math.round(o[5] * 100) / 100; }
      g.bindFramebuffer(g.READ_FRAMEBUFFER, was); g.deleteFramebuffer(f); return o; }),
    /** 그림판마다 [잃었나, 잘못, 그리는 판의 크기, 쪽에 놓인 크기] */
    boardsNow: () => [...document.querySelectorAll('canvas')].map((c) => { const g = c.__seen && c.getContext('webgl2'); return [nameOf(c), g ? [g.isContextLost(), g.getError(), g.drawingBufferWidth, g.drawingBufferHeight] : null, ...box(c)]; }),
    films: () => [...document.querySelectorAll('video')].map((v) => ({ name: (v.currentSrc || v.src).split('/').pop().split('?')[0], t: Math.round(v.currentTime * 100) / 100, paused: v.paused, muted: v.muted, ready: v.readyState, on: v.dataset.on === '1', err: v.error?.code ?? null, box: box(v) })),
    state: () => {
      const k = window.press, o = { born: Math.round(performance.timeOrigin), t: now(), url: location.pathname + location.search, win: [innerWidth, innerHeight], vv: vv(), scroll: [r1(scrollX), r1(scrollY)], safe: safe(), dpr: devicePixelRatio, hidden: document.hidden, ready: document.body?.dataset.ready === '1', err: err.slice(0, 8), hist: [history.length, history.state], audio: audio.all.map((c) => [c.state, r1(c.currentTime)]), asleep: audio.asleep.length, seat: sits(), boards, calm: matchMedia('(prefers-reduced-motion: reduce)').matches };
      if (!k?.deck) return o; const leaf = document.getElementById('leaf'), turn = document.getElementById('turn'), run = k.run?.();
      return Object.assign(o, { where: k.where?.[0] ?? null, id: run?.id ?? k.where?.[1]?.id ?? null, at: k.at?.() ?? null, sheet: k.paper?.now?.className ?? null, pads: eye.pads(), keys: k.deck.keys.length, word: k.deck.word ? (k.deck.word.hit.hidden ? '' : k.deck.word.word) : null, leaf: leaf.open ? leaf.querySelector('h2')?.textContent ?? '열림' : null, turn: Boolean(turn && !turn.hidden), game: k.arcade?.on ? document.getElementById('arcade')?.dataset.game ?? '놀이' : null, gameOn: document.getElementById('arcade')?.dataset.on === '1', talking: k.sound.talking, soundOn: k.sound.on, mic: k.sound.mic.state, edge: r1(k.stage.st.goal), stage: [k.stage.st.w, k.stage.st.h, r1(k.stage.st.ratio)], view: [k.view.w, k.view.h], back: Boolean(k.back), lang: k.ui.lang });
    },
    /** 이 창에서 글과 젤리가 잘리거나 가렸는지. PC에서 쓰는 셈(qa/flaws.mjs)과 같은 잣대에 휴대폰의 보이는 창을 더했다 */
    faults: () => {
      const k = window.press, out = [], s = k?.paper?.now; if (!s || k.arcade?.on) return out; const z = k.view.k, edge = k.stage.st.goal * z, W = innerWidth, H = Math.min(innerHeight, vv()?.[1] ?? innerHeight), inn = s.querySelector('.in, .lines'), long = /s-(read|write|wall|essay|models|fix|scene|talk)/.test(s.className), barBottom = document.getElementById('bar').getBoundingClientRect().bottom;
      if (inn && !long && !s.querySelector('.after')?.childElementCount && inn.scrollHeight - inn.clientHeight > 3) out.push(`밀어야 보임 ${inn.scrollHeight - inn.clientHeight}px`);
      for (const el of s.querySelectorAll('h1,h2,p,li,dt,dd,button,.slot,figcaption,td,th')) { const r = el.getBoundingClientRect(), c = getComputedStyle(el); if (!r.width || !r.height || c.visibility === 'hidden' || Number(c.opacity) < .05 || el.closest('[data-off],.vh,.aside,.print,[data-gone],[data-past]')) continue; const say = `${nameOf(el)} 「${(el.textContent || '').trim().slice(0, 18)}」`; if (r.right > W + 1 || r.left < -1) out.push(`옆으로 나감 ${say} ${r1(r.left)}~${r1(r.right)}`); if (el.scrollWidth - el.clientWidth > 2 && c.display !== 'inline' && c.overflowX !== 'visible') out.push(`옆으로 넘침 ${say} ${el.scrollWidth - el.clientWidth}`); if (!long && r.bottom > edge + 1 && !(inn && inn.scrollHeight > inn.clientHeight + 2)) out.push(`잉크에 가림 ${say} ${r1(r.bottom)}>${r1(edge)}`); if (!long && r.top < barBottom - 14 && !el.closest('.s-way') && !(inn && inn.scrollTop > 0)) out.push(`위 띠에 겹침 ${say} ${r1(r.top)}<${r1(barBottom)}`); }
      for (const p of [...k.deck.pads, ...k.deck.keys]) { if (p.hit.hidden || p.out) continue; const x = p.home.x * z, y = p.home.y * z, w = p.w * z, u = p.u * z; if (x - w / 2 < -1 || x + w / 2 > W + 1) out.push(`젤리가 옆으로 잘림 「${p.word}」`); if (y + .8 * u > H + 1) out.push(`젤리가 아래로 잘림 「${p.word}」 ${r1(y + .8 * u)}>${r1(H)}`); if (y - .95 * u < edge - 1) out.push(`젤리가 종이에 걸침 「${p.word}」`); if (!p.item.key && p.px < 15) out.push(`젤리 글자가 작음 「${p.word}」 ${r1(p.px)}`); }
      return [...new Set(out)].slice(0, 14);
    },
  };
  put('쪽 열림', location.pathname + location.search);
})();
