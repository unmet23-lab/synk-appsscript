// 학교 「오늘의 하루」 입체판(2026-12-05). 시안 가 입체판(docs/디자인/WORLD_입체화면_20261205)을 학교 안으로 옮겼다.
// 오늘의 문장이 저녁 서울 거리에 입체 간판 글자로 선다. 서하 얼굴을 누르면 먼저 듣고(흰빛이 글자를 지나가고,
// 소리가 바뀌는 글자는 산호빛 소리 글자로 돌아선다), 내 음성 구를 누르면 말해서 켠다(들린 글자부터 호박빛).
// 말은 브라우저 음성 인식으로 듣고(hearing.mjs), 못 쓰는 곳에서는 서하 목소리를 따라 켠다.
// 장면은 구운 팩(scene.mjs + packs/), 구는 Orbloom(orbloom.mjs, 드라마 말하기 시범판과 같은 파일의 사본)이다.
// 판의 위(소리 · 내 길), 머리(이번 주 · 제목), 쪽지(엄마 쪽지), 발(오늘 할 일 · 시작하기)은 school-app.mjs가 slot에 그린다.
// 인라인 스타일 속성은 쓰지 않는다(CSP). 움직이는 값은 CSSOM과 Web Animations로 준다.
import {makeScene} from './scene.mjs';
import {createOrb, createOrbTheme} from './orbloom.mjs';
import {createHearing, canHear} from './hearing.mjs';
import {T3, acceptOf, bestHeard, sayUpTo, changeOf, caption, packOf} from './core.mjs';

const BASE = new URL('./', import.meta.url).href;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wait = s => new Promise(r => setTimeout(r, s * 1000));

/* ── 구운 문장 목록 ── */
let loading = null;
export function loadToday() {
  return loading ||= (async () => {
    try {
      const [idx, times] = await Promise.all(['packs/index.json', 'say/times.json'].map(p => fetch(BASE + p).then(r => (r.ok ? r.json() : null))));
      return idx && times ? {idx, times} : null;
    } catch { return null; }
  })();
}
/** 오늘의 문장이 구워져 있고 목소리 시각도 맞으면 {id, text, syl, groups, at, len}. */
export function todayPack(loaded, sentence) {
  const p = packOf(loaded?.idx, sentence); if (!p) return null;
  const tm = loaded.times?.[p.id];
  const ok = tm && Array.isArray(tm.at) && tm.at.length === p.syl.length && tm.at.every((v, i) => Number.isFinite(v) && v >= 0 && (!i || v > tm.at[i - 1]));
  return ok ? {...p, at: tm.at.map(Number), len: Number.isFinite(tm.len) ? tm.len : tm.at.at(-1) + 0.3} : null;
}
let gl2 = null;
/** 이 기기가 입체 장면(WebGL2)을 그릴 수 있는가. 한 번만 본다. */
export function canDraw3d() {
  if (gl2 !== null) return gl2;
  try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); gl2 = !!g; g?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { gl2 = false; }
  return gl2;
}

const SPEAKER = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 9.2h3.3L12 5v14l-4.7-4.2H4z"/><path d="M15.4 8.6a4.6 4.6 0 0 1 0 6.8M17.9 6.2a8 8 0 0 1 0 11.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const MIC = '<svg class="t3-mic" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
// 내 음성 구: 호박빛(내 목소리의 색). 시안 가와 같은 결.
const ORB_THEME = {preset: 'nebula-orange-02', id: 'synk-world-today', seed: 1.7,
  colors: {base: '#24140a', interior: '#060302', accents: ['#ffad33', '#ff7a3d', '#fff1d6']},
  appearance: {intensity: 1.2, detail: 0.32, glass: 0.28, glow: 1.1}, motion: {speed: 0.8, drift: 0.6},
  audioResponse: {brightness: 1.25, motion: 0.65, pulse: 0.95}};

/**
 * desk 안에 입체판을 세운다. 돌려주는 것: {slot:{top, head, note, foot}, fill(model), wake(), pause(), destroy(), pack}
 * model = {lang, name:{ko,en,mn}, face, idle:{big, small, smallLang}}
 */
// 학교 틀(fe, 같은 출처 문서의 iframe)이 부모 문서에서 다른 창에 덮였는가. 틀 한가운데를 맞힌 요소가 든 <dialog>가 틀을 담은 창과 다르면 덮였다.
// 모달 창이 뜨면 그 밖은 hit test에서 빠지고 새 창의 ::backdrop을 맞히면 그 창이 돌아오므로 작은 안내 창도 잡힌다. 틀이 없으면(맨 위 문서, 다른 출처) 덮이지 않았다
export function frameCovered(fe) {
  const r = fe?.getBoundingClientRect?.(), el = r && fe.ownerDocument?.elementFromPoint?.(r.left + r.width / 2, r.top + r.height / 2), top = el?.closest?.('dialog');
  return !!el && el !== fe && !!top && top !== fe.closest?.('dialog');
}

export function mountToday3d(desk, {pack, name, lang = 'ko', face = '', effects = () => false, reduced = false, visible = () => true, onFail = () => {}} = {}) {
  const n = pack.syl.length;
  const root = document.createElement('div'); root.className = 't3'; root.dataset.kind = 'phone';
  root.innerHTML = `<img class="t3-plate" alt="" draggable="false"><canvas class="t3-cv" role="img"></canvas><div class="t3-shade" aria-hidden="true"></div><p class="t3-wait" aria-hidden="true"></p>
<div class="t3-top"></div><div class="t3-head"></div>
<div class="t3-low"><section class="t3-dock"><div class="t3-line" aria-live="polite"><p class="t3-t" lang="ko"></p><p class="t3-s"></p></div>
<div class="t3-voices"><button type="button" class="t3-voice t3-ear"><span class="t3-face"><img alt="" draggable="false">${SPEAKER}</span><b><span class="t3-eq" aria-hidden="true"><i></i><i></i><i></i></span><span class="t3-earl"></span></b></button>
<button type="button" class="t3-voice t3-go"><span class="orb-motion" data-ambient-motion="true"><span class="orb-shell"><span class="orb-clip"><canvas class="orb-canvas" width="192" height="192"></canvas><span class="orb-fallback" aria-hidden="true"></span></span><span class="orb-chrome" aria-hidden="true"></span>${MIC}</span></span><b class="t3-gol"></b></button></div></section>
<div class="t3-foot"></div></div>`;
  desk.append(root);
  const q = s => root.querySelector(s);
  const cv = q('.t3-cv'), plate = q('.t3-plate'), waitEl = q('.t3-wait'), dock = q('.t3-dock'), low = q('.t3-low'), lineEl = q('.t3-line'), tEl = q('.t3-t'), sEl = q('.t3-s');
  const ear = q('.t3-ear'), go = q('.t3-go'), earl = q('.t3-earl'), gol = q('.t3-gol'), faceImg = q('.t3-face img');
  // 엄마 쪽지 자리(note)는 화면 꼴에 따라 옮겨 단다: 가로 화면은 머리 오른쪽, 휴대폰은 두 목소리 왼쪽(seat)
  const note = document.createElement('div'); note.className = 't3-note';
  const slot = {top: q('.t3-top'), head: q('.t3-head'), note, foot: q('.t3-foot')};
  function seat() {                                    // 읽는 차례도 보이는 차례와 같게: 휴대폰은 쪽지 · 서하 · 나, 가로 화면은 제목 다음
    const pc = root.dataset.kind === 'pc', want = pc ? slot.head : q('.t3-voices');
    if (pc ? note.parentNode !== want || note.nextSibling : want.firstElementChild !== note) pc ? want.append(note) : want.prepend(note);
  }
  const accept = acceptOf(pack.syl, pack.groups);
  const groupAt = new Map(); pack.groups.forEach((g, k) => { const first = Math.min(...g.cells.map(c => c.i)); groupAt.set(first, k); });
  const inGroup = new Set(pack.groups.flatMap(g => g.cells.map(c => c.i)));

  // step: idle 쉼 · listen 먼저 듣기 · speak 마이크로 듣는 중 · finishing 마이크를 닫으며 마지막 말을 받는 중 · follow 마이크 없이 목소리를 따라 켜는 중
  // noHear: 이 판에서 마이크를 못 쓰게 된 때(따라 켜기로 간다). judged: 종이 책상으로 내릴지 마지막으로 잰 책상 크기. peek: 앱 화면에 덮인 동안 다시 볼 타이머. orbRest: 쉬는 동안 구를 멈춰 둔 때
  let seenAt = -1e9, hid = false;                      // 덮였는지 마지막으로 잰 때와 그 판정(covered)
  const S = {step: 'idle', lit: Array(n).fill(false), run: 0, heard: false, seen: new Set(), before: 0, queue: 0, quiet: 0, src: null, shown: false, noVoice: false, idle: null, lang, name, alive: true, sleeping: true, note: null, small: false, noHear: false, judged: '', peek: 0, orbRest: false};
  let scene = null, ctx = null, voice = null, orb = null, orbNow = '', level = 0, held = -1, building = '', size = '', last = 0, raf = 0;
  const made = {};

  /* ── 소리 ── 목소리는 판을 세울 때 미리 받아 둔다 */
  const voiceBytes = fetch(`${BASE}say/${pack.id}.mp3`).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  function audio() {
    if (!ctx) {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
      try { ctx = new A(); } catch { return null; }
      const out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.destination); ctx.out = out;
      const len = ctx.sampleRate * 1.9, b = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
      const r = ctx.createConvolver(); r.buffer = b; const g = ctx.createGain(); g.gain.value = 0.22; r.connect(g).connect(out); ctx.room = r;
      voiceBytes.then(x => (x ? ctx.decodeAudioData(x.slice(0)) : null)).then(x => { if (x) voice = x; else S.noVoice = true; }).catch(() => { S.noVoice = true; });
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function tone(f, vol, len, parts, when = 0) {
    if (!ctx || !effects()) return; const t0 = ctx.currentTime + when;
    for (const [m, v, l] of parts) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol * v, t0 + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len * l); o.connect(g); g.connect(ctx.out); g.connect(ctx.room); o.start(t0); o.stop(t0 + len * l + 0.05); }
  }
  const SCALE = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3, 784.0, 880.0], BELL = [[1, 1, 1], [2.01, 0.30, 0.55], [4.1, 0.10, 0.25]];
  const ding = (i, vol = 0.13) => tone(SCALE[i % SCALE.length] * (i >= SCALE.length ? 2 : 1), vol, 1.1, BELL);
  const chord = () => [0, 2, 4, 5, 7].forEach((k, j) => tone(SCALE[k], 0.10, 2.6, BELL, j * 0.07));
  const thud = v => tone(62 + v * 3, clamp(v * 0.03, 0.04, 0.16), 0.24, [[1, 1, 1], [1.7, 0.35, 0.4]]);
  const pop = () => { if (!ctx || !effects()) return; const t0 = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(300, t0); o.frequency.exponentialRampToValueAtTime(760, t0 + 0.11); g.gain.setValueAtTime(0.10, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2); o.connect(g).connect(ctx.out); g.connect(ctx.room); o.start(t0); o.stop(t0 + 0.25); };
  async function ready(run) {                          // 목소리를 다 받을 때까지 기다린다(10초까지). 끝내 못 받으면(소리를 낼 수 없는 기기 포함) 그때마다 알리고 빛만 지나간다
    if (voice) return run === S.run;
    const was = S.note;
    if (ctx && !S.noVoice) {
      words(was?.big ?? '', T3.loading(S.name));
      for (let i = 0; i < 200 && !voice && !S.noVoice; i++) { await wait(0.05); if (run !== S.run) return false; }
      if (voice) { if (was) words(was.big, was.raw); return run === S.run; }
    }
    words(was?.big ?? '', T3.noVoice);
    return run === S.run;
  }
  function speakVoice(feed) {                          // 서하 녹음을 튼다. feed면 그 소리로 내 구가 부푼다(마이크 없이 따라 켤 때)
    if (!ctx || !voice) return pack.len + 0.2;
    const s = ctx.createBufferSource(); s.buffer = voice; s.connect(ctx.out);
    if (feed && orb) try { const an = ctx.createAnalyser(); an.fftSize = 1024; an.smoothingTimeConstant = 0; s.connect(an); const off = orb.attachAudioSource(an); s.onended = () => { try { off?.(); } catch {} try { an.disconnect(); } catch {} orbLevel(0); }; } catch {}
    s.start(); S.src = s; return voice.duration;
  }

  /* ── 내 음성 구 ── */
  try { orb = createOrb(q('.orb-canvas'), {theme: createOrbTheme(ORB_THEME), quality: 'balanced', state: 'idle'}); orbNow = 'idle'; } catch { q('.orb-motion').classList.add('orb-no-webgl'); }
  function orbState(s) { if (orbNow === s) return; orbNow = s; try { orb?.setState(s); } catch {} }
  function orbLevel(v) { level = v; try { orb?.setAudioLevel(v); } catch {} }

  /* ── 듣기 ── */
  const hearing = canHear() ? createHearing({onText: ({text, alternatives}) => heard([text, ...alternatives]), onEnd: why => settle(S.run, why)}) : null;

  /* ── 글 ── */
  const T = o => (o ? o[S.lang] || o.ko : '');
  function text(el, v, lang_) {
    if (lang_ && el.lang !== lang_) el.lang = lang_;
    if (el.textContent === v) return; el.textContent = v;
    if (!reduced && S.shown && v) el.animate([{opacity: 0, transform: 'translateY(7px)'}, {opacity: 1, transform: 'none'}], {duration: 280, easing: 'cubic-bezier(.2,.9,.25,1)'});
  }
  // big: 한국어 큰 줄, small: {ko,en,mn}(화면 언어로 보인다) 또는 이미 고른 {text, lang}.
  // 큰 줄은 두 줄까지 접고, 길면 글씨를 줄인다. fit을 주면 그 글의 길이로 크기를 정한다(말하는 동안 들린 데까지 늘어나도 크기가 튀지 않게).
  function words(big, small, fit) {
    const c = small && typeof small === 'object' && 'text' in small ? {big, small: small.text, smallLang: small.lang} : caption(big, small, S.lang);
    const len = [...String(fit ?? c.big)].length, k = len > 30 ? 'l' : len > 17 ? 'm' : '';
    if (k) tEl.dataset.len = k; else delete tEl.dataset.len;
    S.note = {big: c.big, raw: small}; text(tEl, c.big, 'ko'); text(sEl, c.small, c.smallLang);
  }
  const flag = (el, k, on) => (on ? el.setAttribute(k, 'true') : el.removeAttribute(k));
  const live = on => flag(lineEl, 'aria-busy', on);   // 말하는 동안 바뀌는 글은 화면 낭독기가 마지막에 한 번만 읽는다
  function idleWords() {
    const left = S.lit.filter(v => !v).length;
    if (!left) return words(T3.done.ko, T3.again);
    if (left < n) return words(T3.left(left).ko, S.lang === 'ko' ? T3.more : T3.left(left));
    if (S.heard) return words(T3.turn.ko, T3.like(S.name));
    const idle = S.idle, own = idle?.small ? {text: idle.small, lang: idle.smallLang || S.lang} : null;   // 학교가 준 작은 줄(다른 언어 화면이면 오늘 문장의 뜻)
    if (idle?.big) return words(idle.big, own || T3.hint);
    words(T3.today.ko, own || T3.hint);
  }
  function earName() {                                 // 화면 낭독기 이름도 보이는 이름을 따른다: 처음에만 누구 목소리인지 붙여 읽는다
    if (S.step === 'listen' || S.heard) ear.removeAttribute('aria-label'); else ear.setAttribute('aria-label', T(T3.earAria(S.name)));
  }
  function draw() {
    const left = S.lit.filter(v => !v).length, done = !left, busy = S.step === 'follow' || S.step === 'finishing';
    for (const b of [go, ear]) flag(b, 'aria-disabled', busy);
    flag(ear, 'data-on', S.step === 'listen');         // 서하가 말하는 동안 얼굴이 흰빛으로 빛나고 내 구는 물러선다
    flag(go, 'data-dim', S.step === 'listen'); flag(go, 'data-rest', done && S.step === 'idle');
    flag(go, 'data-live', S.step === 'speak' || S.step === 'follow' || S.step === 'finishing');
    flag(root, 'data-done', done && S.step === 'idle');
    go.setAttribute('aria-label', T(S.step === 'speak' ? T3.orbStop : done ? T3.orbAgain : T3.orb));
    earName();
    text(earl, T(S.step === 'listen' ? T3.earOn : S.heard ? T3.earAgain : T3.ear), S.lang);
    if (S.step === 'speak' || S.step === 'finishing') { orbState(S.step === 'speak' ? 'speaking' : 'thinking'); text(gol, T(S.step === 'speak' ? T3.orbOn : T3.orbEnd), S.lang); return; }
    if (S.step === 'follow') { orbState('speaking'); text(gol, T(T3.orbFollow), S.lang); return; }
    if (S.step === 'listen') { orbState('idle'); text(gol, T(done ? T3.orbAgain : T3.orb), S.lang); return; }   // 서하가 말하는 동안 내 구는 쉬는 이름으로 돌아간다
    orbState(done ? 'success' : 'idle'); text(gol, T(done ? T3.orbAgain : T3.orb), S.lang);
    idleWords();
  }

  /* ── 빛 ── */
  function lights() { if (!scene || S.step !== 'idle') return; for (let i = 0; i < n; i++) if (i !== held) scene.light(i, S.lit[i] ? 1 : 0, 'amber'); }
  function halt() {                                    // 하던 일을 모두 멈춘다: 마이크, 목소리, 줄 선 켜기, 듣기 빛. 새 차례 번호를 준다
    const run = ++S.run; S.step = 'idle'; clearTimeout(S.quiet); S.seen = new Set(); S.queue = 0; live(false); orbLevel(0);
    if (hearing?.active()) hearing.abort();       // 쉼으로 바꾼 뒤에 닫아야 닫힘 알림이 새 차례를 끝내지 않는다
    try { S.src?.stop(); } catch {} S.src = null;
    if (scene) { scene.flip(false); for (let i = 0; i < n; i++) scene.light(i, S.lit[i] ? 1 : 0, 'amber'); }
    return run;
  }
  function turnOn(i, quiet) { if (S.lit[i]) return; S.lit[i] = true; scene?.light(i, 1, 'amber'); if (scene && !reduced) scene.press(i, -2.6); if (!quiet) ding(i); try { navigator.vibrate?.(12); } catch {} }
  function mark(i) {                                   // 들린 글자: 꺼져 있으면 켜고, 이미 켜져 있으면 한 번 눌려 들렸다고 알린다
    if (!S.lit[i]) turnOn(i, true); else if (scene && !reduced) scene.press(i, -2.0);   // 마이크가 열려 있으니 소리는 내지 않는다
    // 다 켜지면 마이크를 닫고 마무리한다. 처음부터 다 켜져 있던 때(다시 말하기)는 모든 글자를 다 들어야 마무리한다
    if ((S.step === 'speak' || S.step === 'finishing') && S.lit.every(Boolean) && (S.before < n || S.seen.size === n)) { clearTimeout(S.quiet); hearing?.stop(); finish(S.run); }
  }
  async function finish(run) {
    S.step = 'idle'; live(false); orbLevel(0); draw(); chord();
    if (scene && !reduced) for (let i = 0; i < n; i++) { scene.press(i, -3.4); await wait(0.045); if (run !== S.run) return; }
    lights();
  }

  /* ── 먼저 듣기: 서하 목소리를 따라 흰빛이 한 글자씩 지나가고, 소리가 바뀌는 글자는 돌아서 산호빛 소리 글자로 앞에 선다 ── */
  async function listen() {
    const run = halt(); audio(); wake(); S.step = 'listen'; words(T3.listen.ko, T3.first(S.name)); draw();
    if (!await ready(run)) return;
    if (scene) for (let i = 0; i < n; i++) scene.light(i, 0.0);
    const t0 = performance.now(), len = speakVoice(false), till = async s => { const w = s - (performance.now() - t0) / 1000; if (w > 0) await wait(w); return run === S.run; };
    for (let i = 0; i < n; i++) {
      if (!await till(pack.at[i] - 0.03)) return; if (!reduced) scene?.press(i, -1.5);
      if (groupAt.has(i)) {                             // 소리가 바뀌는 묶음의 첫 글자에서 묶음 전체가 돌아선다
        const k = groupAt.get(i), g = pack.groups[k], ch = changeOf(pack.syl, g);
        for (const c of g.cells) scene?.light(c.i, 1.0, 'coral');
        scene?.flip(k, true); words(T3.changes(ch.from, ch.to), T3.soundsLike(g.written, g.sound)); continue;
      }
      if (inGroup.has(i)) continue;
      scene?.light(i, 0.62, 'white'); setTimeout(() => { if (run === S.run && S.step === 'listen') scene?.light(i, 0.10, 'white'); }, 320);   // 지나간 글자는 가라앉아 소리 글자만 환하게 남는다
    }
    if (!await till(Math.max(len, pack.len) + 0.15)) return;
    for (let i = 0; i < n; i++) if (!inGroup.has(i)) scene?.light(i, S.lit[i] ? 1 : 0, S.lit[i] ? 'amber' : 'white');
    if (!await till(Math.max(len, pack.len) + (pack.groups.length ? 2.0 : 0.4))) return;
    scene?.flip(false); if (!await till(Math.max(len, pack.len) + (pack.groups.length ? 2.5 : 0.6))) return;
    S.heard = true; S.step = 'idle'; lights(); draw();
  }

  /* ── 말해서 켜기: 들린 글자부터 차례로 켠다 ── */
  function heard(texts) {
    if (S.step !== 'speak' && S.step !== 'finishing') return;
    const got = bestHeard(accept, texts), run = S.run, seen = S.seen; let lastI = -1;
    for (const i of got) {
      lastI = i; if (seen.has(i)) continue; seen.add(i);   // 이번에 이미 들은 글자는 다시 줄 세우지 않는다
      S.queue = Math.max(S.queue, performance.now()) + 70; setTimeout(() => { if (run === S.run) mark(i); }, S.queue - performance.now());
    }
    if (lastI >= 0) { orbLevel(Math.min(1, level + 0.6)); words(sayUpTo(pack.text, lastI), T3.hearing, pack.text); }
    if (S.step === 'speak') { clearTimeout(S.quiet); S.quiet = setTimeout(() => run === S.run && stopSpeak(), 3200); }
  }
  function settle(run, reason) {                       // 마이크가 닫힌 뒤: 줄 선 글자까지 켜고 쉰다
    if (run !== S.run || (S.step !== 'speak' && S.step !== 'finishing')) return; clearTimeout(S.quiet);
    setTimeout(() => {
      if (run !== S.run || (S.step !== 'speak' && S.step !== 'finishing')) return;
      if (S.lit.every(Boolean) && (S.before < n || S.seen.size === n)) return finish(run);   // 다시 말하기는 이번에 다 들었을 때만 마무리한다(mark와 같은 잣대)
      // 마이크가 열린 뒤에 못 쓰게 됐다(음성 인식 서비스에 닿지 못함, 마이크 장치가 빠짐, 막음): 이 판에서는 다시 열지 않는다.
      // 이번에 들은 글자가 없으면 곧바로 서하 목소리를 따라 켜고, 들은 글자가 있으면 끊겼다고 알리며 다음에 누르면 목소리를 따라 켠다고 말한다
      const lost = reason === 'unavailable' || reason === 'not_granted';
      if (lost) S.noHear = true;
      if (lost && !S.seen.size) { live(false); return follow(run); }
      S.step = 'idle'; live(false); orbLevel(0); lights(); draw();
      if (lost) words(T3.cut.ko, T3.cutFollow); else if (reason === 'error') words(T3.cut.ko, T3.retry);
    }, Math.max(0, S.queue - performance.now()) + 80);
  }
  async function stopSpeak() {                         // 그만하기: 마지막 말까지 받은 뒤 멈춘다
    if (S.step !== 'speak') return; const run = S.run; clearTimeout(S.quiet); S.step = 'finishing'; draw();
    try { await hearing?.stop(); } catch {}
    settle(run, 'stopped');
  }
  function speak() {
    const run = halt(); wake(); S.before = S.lit.filter(Boolean).length;   // 듣던 목소리와 빛을 거두고 시작한다
    if (hearing && !hearing.blocked && !S.noHear) {    // 진짜 마이크. 누른 그 순간에 바로 불러야 열린다
      const opening = hearing.start(); audio(); S.step = 'speak'; live(true); words(T3.speak.ko, T3.opening); draw();
      opening.then(where => {
        if (run !== S.run || S.step !== 'speak') return;
        words(T3.speak.ko, where === 'local' ? T3.local : T3.cloud);   // 목소리가 어디로 가는지 마이크를 여는 그때 알린다
        clearTimeout(S.quiet); S.quiet = setTimeout(() => run === S.run && stopSpeak(), 8000);
      }).catch(e => {
        if (run !== S.run || S.step !== 'speak') return;   // 열리기 전에 학생이 멈췄으면(finishing) 마무리는 settle이 한다
        const c = e?.code; live(false);
        if (c === 'not_granted' || c === 'unavailable') { S.noHear = true; return follow(run); }   // 이 창에서는 마이크를 쓸 수 없다: 다시 묻지 않고 목소리를 따라 켠다
        S.step = 'idle'; draw(); words(T3.busy.ko, T3.later);
      });
    } else { audio(); follow(run); }
  }
  async function follow(run) {                         // 마이크를 쓸 수 없는 곳: 서하 목소리를 따라 켠다
    S.step = 'follow'; words(T3.follow(S.name).ko, T3.noMic); draw(); if (!await ready(run)) return;
    const t0 = performance.now(), len = speakVoice(true);
    for (let i = 0; i < n; i++) { const w = pack.at[i] - (performance.now() - t0) / 1000; if (w > 0) await wait(w); if (run !== S.run) return; mark(i); }
    await wait(Math.max(0, len - pack.at[n - 1]) * 0.6 + 0.2); if (run === S.run) finish(run);
  }

  go.addEventListener('click', () => {                 // 내 구: 말하기. 말하는 중에 누르면 멈춘다
    if (S.step === 'speak') return stopSpeak(); if (S.step === 'follow' || S.step === 'finishing') return;
    speak();
  });
  ear.addEventListener('click', () => { if (S.step === 'follow' || S.step === 'finishing') return; listen(); });
  for (const b of [go, ear]) {                         // 누르면 말랑하게 눌리는 얼굴과 구
    const el = b.firstElementChild, up = () => el.animate([{scale: 0.94}, {scale: 1.035, offset: 0.45}, {scale: 1}], {duration: 440, easing: 'cubic-bezier(.3,.8,.3,1)'});
    b.addEventListener('pointerdown', () => { el.style.scale = 0.94; });
    for (const k of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(k, () => { if (el.style.scale) { el.style.scale = ''; if (!reduced) up(); } });
  }

  /* ── 장면 만지기 ── */
  root.addEventListener('pointermove', e => { if (!scene || reduced || e.pointerType === 'touch') return; const r = root.getBoundingClientRect(); scene.look(((e.clientX - r.left) / r.width - 0.5) * 0.46, -((e.clientY - r.top) / r.height - 0.5) * 0.10); });
  root.addEventListener('pointerleave', () => scene?.look(0, 0));
  cv.addEventListener('pointerdown', e => {
    if (!scene) return; const r = cv.getBoundingClientRect(), i = scene.hit(e.clientX - r.left, e.clientY - r.top); if (i < 0 || i >= n) return;
    audio(); wake(); held = i; if (scene.L[i]?.sq) scene.L[i].sq.to = 0.84; ding(i, 0.07); if (S.step === 'idle' && !S.lit[i]) scene.light(i, 0.34, 'amber');
  });
  for (const k of ['pointerup', 'pointercancel', 'pointerleave']) cv.addEventListener(k, () => { if (held < 0) return; if (scene?.L[held]?.sq) scene.L[held].sq.to = 1; held = -1; lights(); });

  /* ── 화면 ── */
  const box = (a, el, kind, r, lv) => { const b = el.getBoundingClientRect(); return {x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height, r, kind, level: lv}; };
  function panels() {                                  // 이번 주 줄은 장면에 얕게 파인 자리(가로 화면만, 휴대폰은 위 줄의 작은 칸), 시작하기는 빛나는 유리
    if (!scene || !S.shown) return [];
    const r = cv.getBoundingClientRect(), out = [], cal = root.querySelector('#cal'), start = root.querySelector('#go');
    if (root.dataset.kind === 'pc' && cal?.offsetWidth) out.push(box(r, cal, 2, 22));
    if (start?.offsetWidth) out.push(box(r, start, 3, start.offsetHeight / 2, root.hasAttribute('data-done') ? 0.9 : 0.3));
    return out;
  }
  function tick(now) {
    raf = 0; if (!S.alive) return;
    // 다른 층이 오늘의 하루를 덮으면(엄마 쪽지, 이번 주, 시작하기, 내 길 등) 목소리와 마이크를 거두고 그림도 쉰다. 다시 맨 위가 되면 학교가 wake()로 깨운다
    if (!visible() || document.hidden) return rest(false);
    // 앱 화면이 학교 틀을 덮어도 같이 쉬고, 걷혔는지 0.5초마다 다시 본다(닫힐 때 학교에 알리지 않는 「준비 중」 안내 같은 창도 있다)
    if (covered(now)) return rest(true);
    if (S.orbRest) { S.orbRest = false; try { orb?.resume(); } catch {} }
    raf = requestAnimationFrame(tick); const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    if (S.step === 'speak' && level > 0.002) orbLevel(level * Math.exp(-dt * 2.6));   // 들린 말이 멎으면 구가 천천히 가라앉는다
    if (!scene) return;
    // 크기가 바뀌었거나, 듣거나 말하는 사이 바뀐 크기를 아직 재지 않았으면(쉬는 때가 되면) 글자 자리와 종이 책상으로 내릴지를 다시 본다
    const W = root.clientWidth, H = root.clientHeight, at = W + 'x' + H; if (size !== at || (S.step === 'idle' && S.judged !== at)) { size = at; place(); }
    if (S.small) return;
    if (!reduced && scene.S.move) scene.S.move[1] = Math.sin(Math.min(1, scene.S.time / 3.2) * Math.PI / 2) * 0.10 - 0.10;
    scene.S.panels = panels();
    scene.frame(dt);
  }
  // 쉰다: 하던 일을 거두고 그리기를 멈춘다. 말하기 단추의 구도 제 그리기를 따로 돌리므로 함께 쉬게 한다(다시 그릴 때 깨운다)
  function rest(peek) {
    if (S.step !== 'idle') { halt(); draw(); }
    S.sleeping = true; if (!S.orbRest) { S.orbRest = true; try { orb?.pause(); } catch {} }
    if (peek) S.peek = setTimeout(wake, 500);
  }
  // 쉬던 판을 깨울 때는 덮였는지를 새로 잰다. 안내 창이 닫힌 직후 학생이 누른 듣기나 말하기를 옛 판정(덮임)이 곧바로 거두지 않게
  function wake() { if (!S.alive || raf) return; clearTimeout(S.peek); if (S.sleeping) seenAt = -1e9; S.sleeping = false; last = performance.now(); raf = requestAnimationFrame(tick); }
  // 앱(같은 출처의 WORLD 문서)이 학교 틀 위에 제 화면을 모달 창으로 열어 이 틀 한가운데를 덮었는가. 학교 틀도 모달 창이라 덮을 수 있는 것은
  // 맨 위 층의 창뿐이다(앱 화면, 서울행, 「준비 중」 안내 등). 0.4초마다 한 번 잰다. 학교 틀이 아니면(맨 위 쪽, 다른 출처) 덮이지 않은 것으로 본다
  function covered(now) {
    if (now - seenAt < 400) return hid; seenAt = now;
    try { hid = frameCovered(window.frameElement); } catch { hid = false; }
    return hid;
  }
  function shift(off) { const v = `${off}px`; if (root.style.getPropertyValue('--t3-off') !== v) root.style.setProperty('--t3-off', v); }
  function place() {                                   // 글자가 설 자리: 휴대폰은 머리 아래와 아래 덩어리 위 사이, 가로 화면은 아래 오른쪽 덩어리를 비켜 왼쪽에서
    if (!scene) return;
    const W = root.clientWidth, H = root.clientHeight, r = root.getBoundingClientRect(), hb = slot.head.getBoundingClientRect(), lb = low.getBoundingClientRect();
    const top = hb.bottom - r.top + 6, b = lb.top - r.top;
    // 종이 책상으로 내릴지는 처음 설 때와 책상 크기가 바뀐 뒤에만 정한다. 자막이 두 줄이 되어 아래 덩어리가 자란 것만으로는 내리지 않고,
    // 듣거나 말하는 중에도 내리지 않는다(마이크와 목소리가 끊기지 않게). 그사이 크기가 바뀌었으면 쉬는 때 다시 잰다(자막이 바뀌면 다시 불린다).
    // 글자가 사진에 박혀 화면 높이를 따라 커지므로, 가장 긴 자막 자리를 미리 비워 두면 그 몇 배의 화면 높이에서 입체판을 잃는다
    const at = W + 'x' + H, judge = S.judged !== at && S.step === 'idle';
    const small = () => { S.small = true; queueMicrotask(() => S.alive && onFail('small', {w: W, h: H})); };
    const decide = bad => { if (!judge) return; S.judged = at; if (bad) small(); };
    if (root.dataset.kind === 'pc') {
      // 가로 화면: 글자는 머리 왼쪽 덩어리(이번 주 · 제목) 아래에 선다. 엄마 쪽지는 오른쪽 위라 글자가 그 자리만 비키면 된다
      const at = e => { const x = e.getBoundingClientRect(); return {x0: x.left - r.left, y0: x.top - r.top, x1: x.right - r.left, y1: x.bottom - r.top}; };
      const meet = (a, c, m = 4) => a.x0 < c.x1 - m && a.x1 > c.x0 + m && a.y0 < c.y1 - m && a.y1 > c.y0 + m;
      let hx0 = Infinity, hx1 = -Infinity, hy1 = 0;
      for (const el of slot.head.children) { if (el === note || el.offsetHeight < 2) continue; const a = at(el); hx0 = Math.min(hx0, a.x0); hx1 = Math.max(hx1, a.x1); hy1 = Math.max(hy1, a.y1); }
      const lo = at(low), nb = note.firstElementChild ? at(note.firstElementChild) : null, ht = (hy1 || hb.top - r.top) + 6;
      shift(0); scene.layout(W, H, {top: ht, bottom: H - 26, w: 0.62, clear: {x: lo.x0 - 18, y: lo.y0 - 10}, left: 28});
      // 낮은 가로 화면(눕힌 휴대폰 등): 글자가 머리 왼쪽 덩어리나 엄마 쪽지나 오른쪽 아래 덩어리에 닿거나 화면 밖으로 나가면,
      // 또는 엄마 쪽지가 그 덩어리에 닿으면 휴대폰과 같이 종이 책상으로 내린다
      const head = {x0: hx0, x1: hx1, y0: -1e4, y1: ht - 6};
      let bad = !!nb && meet(nb, lo, 0);
      for (let i = 0; i < n && !bad; i++) { const s = scene.spot(i); bad = s.y1 > H - 2 || (hy1 > 0 && meet(s, head, 6)) || meet(s, lo) || (!!nb && meet(s, nb)); }
      decide(bad);
      return;
    }
    // 사진이 화면을 덮는 동안 글자 자리는 사진에 박혀 있다. 머리(위 안전 영역 포함)가 글자 윗줄에 닿으면 장면을 그만큼 내리고 위는 저녁 하늘빛으로 잇는다
    const most = Math.round(H * 0.12); let off = 0, y0 = 0, y1 = 0;
    for (let k = 0; k < 4; k++) {
      shift(off); scene.layout(W, H - off, {top: top - off, bottom: b - 10 - off, w: 0.94});
      y0 = Infinity; y1 = -Infinity; for (let i = 0; i < n; i++) { const s = scene.spot(i); y0 = Math.min(y0, s.y0); y1 = Math.max(y1, s.y1); }
      const need = top - off - y0; if (need <= 0.5 || off >= most) break;
      off = Math.min(most, Math.ceil(off + need * 1.3));
    }
    // 글자가 머리와 아래 덩어리 사이에 다 들지 않는 낮은 화면(작은 휴대폰의 주소창 있는 브라우저 등): 학교의 종이 책상으로 내린다.
    // 학교는 이 크기를 기억해 두었다가 화면이 커지면(돌리기 등) 입체판을 다시 세운다
    decide(top - off - y0 > 6 || y1 + off > b + 6);
  }
  async function build() {                             // 세로 화면과 가로 화면은 거리 사진도 글자 쌓은 꼴도 다르다
    const W = root.clientWidth, H = root.clientHeight; if (!W || !H) return;
    const kind = W / H < 0.98 ? 'phone' : 'pc'; if (building === kind) return;
    building = kind; root.dataset.kind = kind; seat(); scene = null; size = '';
    plate.src = `${BASE}packs/${kind}/plate.webp`;
    let s = made[kind];
    if (!s) {
      root.classList.remove('on'); text(waitEl, T(T3.wait));
      try {
        s = await makeScene(cv, `${BASE}packs/${kind}/${pack.id}/`, {reduced, onProgress: v => { waitEl.textContent = `${T(T3.wait)} ${Math.round(v * 100)}%`; }});
      } catch (e) { console.error(e); s = null; }
      if (!S.alive) { try { s?.dispose?.(); } catch {} return; }
      if (s) { made[kind] = s; s.S.onLand = (i, v) => thud(v); s.S.onTurn = () => pop(); }
    }
    if (building !== kind) return;
    if (!s) { building = ''; onFail('scene'); return; }
    scene = s; size = ''; enter();
  }
  function show() {                                    // 자막과 두 목소리가 올라오고, 이번 주 줄과 시작하기 뒤에 장면이 그린 유리가 깔린다
    if (S.shown) return; S.shown = true; dock.classList.add('in'); root.classList.add('glass');
    if (!reduced) dock.animate([{opacity: 0, transform: 'translateY(30px)'}, {opacity: 1, transform: 'translateY(-4px)', offset: 0.62}, {opacity: 1, transform: 'none'}], {duration: 720, easing: 'cubic-bezier(.2,.8,.25,1)'});
  }
  async function enter() {                             // 글자가 아래 줄부터 하나씩 내려와 쌓인다
    const run = halt(); draw(); lights(); place(); if (S.small) return; root.classList.add('on'); wake();
    if (reduced) { scene.S.land.set(1); show(); return; }
    scene.S.time = 0; scene.S.land.set(0); scene.S.move?.[0]?.set?.(0.30); scene.look(0, 0); scene.drop();   // 아랫줄부터 하나씩
    setTimeout(() => { if (S.alive && scene) scene.S.land.to = 1; }, 420);   // 내려오는 사이 다른 층이 열려도(차례가 바뀌어도) 글자는 끝까지 내려앉는다
    await wait(S.shown ? 0.2 : 1.35); if (S.alive) show();
  }
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); if (S.alive) onFail('lost'); });   // 오래 비운 휴대폰이 그림판을 거둬 가면 종이 책상으로 내린다
  const ro = new ResizeObserver(() => requestAnimationFrame(() => { if (S.alive) { build(); size = ''; wake(); } }));
  ro.observe(root); ro.observe(low);                   // 아래 덩어리 키가 바뀌면(자막이 두 줄이 되는 등) 글자 자리를 다시 잡는다
  const onVis = () => { if (!document.hidden) wake(); else { halt(); draw(); } };   // 숨기면 마이크와 목소리를 닫고 단추도 쉬는 모습으로 돌린다
  document.addEventListener('visibilitychange', onVis);

  function fill({lang: l = S.lang, name: nm = S.name, face: f = face, idle = null} = {}) {
    S.lang = l; S.name = nm; S.idle = idle; seat();       // 학교가 머리를 새로 그리면 쪽지 자리가 빠지므로 다시 단다
    if (f && faceImg.getAttribute('src') !== f) faceImg.src = f;
    cv.setAttribute('aria-label', T(T3.scene(pack.text)));
    if (S.step === 'idle') draw(); else earName();
    size = ''; wake();
  }
  fill({lang, name, face});
  draw(); build();
  return {
    slot, root, pack,
    fill,
    wake: () => { size = ''; wake(); },
    /** 오늘의 하루를 떠날 때(앱이 위에 제 화면을 열 때 포함): 목소리와 마이크를 거둔다. 그림은 덮인 동안 스스로 쉬고(tick) 걷히면 다시 돈다. */
    pause() { halt(); draw(); },
    destroy() {
      S.alive = false; halt(); clearTimeout(S.peek); ro.disconnect(); document.removeEventListener('visibilitychange', onVis);
      cancelAnimationFrame(raf); raf = 0;
      for (const k in made) try { made[k].dispose?.(); } catch {}
      try { orb?.destroy?.(); } catch {}
      try { ctx?.close?.(); } catch {}
      root.remove();
    },
  };
}
