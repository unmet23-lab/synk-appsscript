// WORLD 「오늘 한 장」 화면(2026-12-05): 듣기, 말해서 켜기, 다시 만날 날.
// 아래에는 판을 깔지 않는다. 서하 언니 얼굴을 누르면 듣고, 내 음성 구(Orbloom, 드라마 말하기와 같은 공개 패키지)를 누르면 말한다.
import { makeScene } from './장면.js';
import { createOrb, createOrbTheme } from '../../../experiences/drama/pilot/orbloom.mjs';

const $ = id => document.getElementById(id);
const app = $('app'), card = $('card'), track = $('track'), puckEl = $('puck'), stops = [...track.querySelectorAll('button')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SYL = [...'다음정류장에서내려요'], HOP = 3;
const wordSpans = [];                                  // 입체 화면을 못 여는 곳의 글로 쓴 문장도 글자마다 켜진다
{ const w = document.querySelector('.word'); if (w) { w.textContent = ''; for (const ch of '다음 정류장에서 내려요') { const sp = document.createElement('span'); sp.textContent = ch; w.append(sp); if (ch !== ' ') wordSpans.push(sp); } } }
const AT = [0.06, 0.25, 0.43, 0.58, 0.70, 0.86, 0.96, 1.05, 1.21, 1.39];   // 서하 언니 녹음에서 글자마다 소리가 나는 때(초)
const HARD = [0, 0.15, 0.3, 1, 0.45, 0.05, 0.25, 0.1, 0.55, 0];              // 먼저 흐려지는 글자
const KEEP = [1, 0.64, 0.40, 0.20];                                          // 다시 만나는 날까지 남는 빛
const DAYS = [
  { full: '12월 5일 토요일 저녁' },
  { full: '12월 6일 일요일 아침', t: '하루 만에 다시 만나요', s: '밤사이 빛이 조금 옅어졌어요' },
  { full: '12월 12일 토요일 밤', t: '일주일 만에 다시 만나요', s: '잊기 전에 한 번 더 말해요' },
  { full: '1월 4일 월요일 저녁', t: '한 달이 되는 날이에요', s: '이날도 켜지면 이제 내 말이에요' },
];
const ICON = {
  bell: '<path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.8H5zM10.3 21h3.4"/>',
  ok: '<path d="M5.5 12.5l4.4 4.4L18.8 8"/>',
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t), wait = s => new Promise(r => setTimeout(r, s * 1000));

// step: idle 쉼 · listen 먼저 듣기 · speak 마이크로 듣는 중 · finishing 마이크를 닫으며 마지막 말을 받는 중 · follow 마이크 없이 목소리를 따라 켜는 중
const S = { step: 'idle', lit: Array(10).fill(false), day: 0, p: 0, pv: 0, to: 0, drag: null, remind: {}, run: 0, shown: false, heard: false, seen: new Set(), before: 0, queue: 0, dayAt: 0, noVoice: false };
let scene = null, ctx = null, voice = null, rain = null, dict = null;
const voiceBytes = fetch('say.mp3').then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);   // 목소리는 화면을 열 때 미리 받아 둔다

/* ── 내 음성 구: 호박빛(내 목소리의 색). 말하는 동안 들린 만큼 부푼다 ── */
const ORB_THEME = { preset: 'nebula-orange-02', id: 'synk-world-today', seed: 1.7,
  colors: { base: '#24140a', interior: '#060302', accents: ['#ffad33', '#ff7a3d', '#fff1d6'] },
  appearance: { intensity: 1.2, detail: 0.32, glass: 0.28, glow: 1.1 }, motion: { speed: 0.8, drift: 0.6 },   // 별점과 무지갯빛 테는 드라마 구보다 덜어 내고, 가운데 마이크가 먼저 보이게 한다
  audioResponse: { brightness: 1.25, motion: 0.65, pulse: 0.95 } };
let orb = null, orbNow = '', level = 0;
try { orb = createOrb($('orbCanvas'), { theme: createOrbTheme(ORB_THEME), quality: 'balanced', state: 'idle' }); orbNow = 'idle'; } catch { $('go').querySelector('.orb-motion')?.classList.add('orb-no-webgl'); }
function orbState(s) { if (orbNow === s) return; orbNow = s; try { orb?.setState(s); } catch {} }
function orbLevel(v) { level = v; try { orb?.setAudioLevel(v); } catch {} }

/* ── 소리 ── */
function audio() {
  if (!ctx) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A();
    const out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.destination); ctx.out = out;
    const n = ctx.sampleRate * 1.9, b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
    const r = ctx.createConvolver(); r.buffer = b; const g = ctx.createGain(); g.gain.value = 0.22; r.connect(g).connect(out); ctx.room = r;
    voiceBytes.then(x => (x ? ctx.decodeAudioData(x.slice(0)) : null)).then(x => { if (x) voice = x; else S.noVoice = true; }).catch(() => { S.noVoice = true; });
  }
  if (ctx.state === 'suspended') ctx.resume(); return ctx;
}
async function ready(run) {                           // 목소리를 다 받을 때까지 기다린다(10초까지). 끝내 못 받으면 빛만 지나간다
  if (!ctx || voice || S.noVoice) return run === S.run;
  const was = $('s').textContent; text($('s'), '서하 언니 목소리를 받는 중이에요');
  for (let i = 0; i < 200 && !voice && !S.noVoice; i++) { await wait(0.05); if (run !== S.run) return false; }
  text($('s'), voice ? was : '목소리를 받지 못해 빛으로만 보여 드려요'); return run === S.run;
}
function tone(f, vol, len, parts, when = 0) {
  if (!ctx) return; const t = ctx.currentTime + when;
  for (const [m, v, l] of parts) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len * l); o.connect(g); g.connect(ctx.out); g.connect(ctx.room); o.start(t); o.stop(t + len * l + 0.05); }
}
const SCALE = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3, 784.0, 880.0], BELL = [[1, 1, 1], [2.01, 0.30, 0.55], [4.1, 0.10, 0.25]];
const ding = (i, vol = 0.13, when = 0) => tone(SCALE[i], vol, 1.1, BELL, when);
const chord = () => [0, 2, 4, 5, 7].forEach((k, j) => tone(SCALE[k], 0.10, 2.6, BELL, j * 0.07));
const thud = v => tone(62 + v * 3, clamp(v * 0.03, 0.04, 0.16), 0.24, [[1, 1, 1], [1.7, 0.35, 0.4]]);
const pop = () => { if (!ctx) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(760, t + 0.11); g.gain.setValueAtTime(0.10, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2); o.connect(g).connect(ctx.out); g.connect(ctx.room); o.start(t); o.stop(t + 0.25); };
function weather(r) {                                 // 비 오는 밤에만 빗소리
  if (!ctx) return;
  if (!rain) { const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.35; rain = ctx.createGain(); rain.gain.value = 0; s.connect(f).connect(rain).connect(ctx.out); s.start(); }
  rain.gain.setTargetAtTime(r * 0.030, ctx.currentTime, 0.25);
}
function speakVoice(feed) {                           // 서하 언니 녹음을 튼다. feed면 그 소리로 내 구가 부푼다(마이크 없이 따라 켤 때)
  if (!ctx || !voice) return 1.7; const s = ctx.createBufferSource(); s.buffer = voice; s.connect(ctx.out);
  if (feed && orb) try { const an = ctx.createAnalyser(); an.fftSize = 1024; an.smoothingTimeConstant = 0; s.connect(an); const off = orb.attachAudioSource(an); s.onended = () => { try { off?.(); } catch {} try { an.disconnect(); } catch {} orbLevel(0); }; } catch {}
  s.start(); S.src = s; return voice.duration;
}

/* ── 글 ── */
function text(el, v) { if (el.textContent === v) return; el.textContent = v; if (!reduced && S.shown) el.animate([{ opacity: 0, transform: 'translateY(7px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.9,.25,1)' }); }
function bellIcon(k) { const s = $('belli'); if (s.dataset.k !== k) { s.dataset.k = k; s.innerHTML = ICON[k]; } }
function words(t, s) { text($('t'), t); text($('s'), s); }
const flag = (el, name, on) => (on ? el.setAttribute(name, 'true') : el.removeAttribute(name));
const COUNT = ['', '한', '두', '세', '네'];
function draw() {
  const d = S.day, go = $('go'), ear = $('ear'), bell = $('bell'), left = S.lit.filter(v => !v).length, done = !left;
  wordSpans.forEach((sp, i) => sp.classList.toggle('on', S.lit[i]));
  text($('full'), DAYS[d].full); stops.forEach((b, i) => { b.setAttribute('aria-checked', i === d); b.tabIndex = i === d ? 0 : -1; });
  bell.hidden = d === 0; $('capl').hidden = d > 0;   // 알림은 날짜에 붙는다: 다른 날을 볼 때만 그 날을 알려 달라고 할 수 있다
  if (d > 0) { bell.setAttribute('aria-pressed', !!S.remind[d]); bellIcon(S.remind[d] ? 'ok' : 'bell'); text($('belll'), S.remind[d] ? '알려 드릴게요' : '이날 알려 주기'); }
  const busy = S.step === 'follow' || S.step === 'finishing'; for (const b of [go, ear]) flag(b, 'aria-disabled', busy);   // 따라 켜는 동안과 마무리하는 동안은 누를 수 없다
  flag(ear, 'data-on', S.step === 'listen');          // 서하 언니가 말하는 동안 얼굴이 흰빛으로 빛나고 내 구는 물러선다
  flag(go, 'data-dim', S.step === 'listen'); flag(go, 'data-rest', done && d === 0 && S.step === 'idle');
  flag(go, 'data-live', S.step === 'speak' || S.step === 'follow' || S.step === 'finishing');   // 말하는 동안에는 마이크 표시를 거두고 구가 내 목소리를 보여 준다
  stops[1].classList.toggle('next', done && d === 0 && S.step === 'idle'); flag(track, 'data-done', done && d === 0 && S.step === 'idle');
  go.setAttribute('aria-label', S.step === 'speak' ? '그만 말하기' : done ? '다시 말해서 켜기' : '말해서 켜기');
  text($('earl'), S.step === 'listen' ? '듣는 중' : S.heard ? '다시 듣기' : '먼저 듣기');
  if (S.step === 'speak' || S.step === 'finishing') { orbState(S.step === 'speak' ? 'speaking' : 'thinking'); text($('gol'), S.step === 'speak' ? '듣고 있어요' : '마무리하는 중'); return; }
  if (S.step === 'follow') { orbState('speaking'); text($('gol'), '따라 말하는 중'); return; }
  if (S.step === 'listen') { orbState('idle'); return; }
  orbState(done && d === 0 ? 'success' : 'idle'); text($('gol'), done ? '다시 말하기' : '말해서 켜기');
  if (d > 0) return words(DAYS[d].t, S.lit.some(Boolean) ? DAYS[d].s : '오늘 먼저 말해서 켜 두세요');
  if (done) return words('한 문장을 끝까지 말했어요', '내일을 누르면 이 말이 내일 얼마나 기억날지 보여요');
  if (left < 10) words(`${COUNT[left] || left} 글자 남았어요`, '한 번 더 말하면 마저 켜져요');
  else if (S.heard) words('이제 내 차례예요', '서하 언니처럼 소리 내어 말해요');
  else words('아까 버스에서 놓친 말이에요', '소리 내어 말하면 한 글자씩 켜져요');
}

/* ── 빛 ── */
const keep = (k, i) => !S.lit[i] ? 0 : k === 0 ? 1 : KEEP[k] * (1 - 0.62 * HARD[i] * (0.55 + 0.15 * k));   // 오늘 켠 글자만 그날까지 빛이 남는다
function lights() {                                   // 날짜를 넘기면 글자마다 빛이 옅어진다. 쉬는 때에만 정한다
  if (!scene || S.step !== 'idle') return;
  const P = clamp(S.p, 0, 3), a = Math.min(2, Math.floor(P)), m = ease(clamp(P - a, 0, 1));   // 손잡이가 말랑하게 넘쳐도 날짜 밖으로 나가지 않게
  for (let i = 0; i < 10; i++) if (i !== held) scene.light(i, lerp(keep(a, i), keep(a + 1, i), m), 'amber');   // 누르고 있는 글자는 그대로 둔다
}
const live = on => flag($('live'), 'aria-busy', on);   // 말하는 동안 바뀌는 글은 화면 낭독기가 마지막에 한 번만 읽는다
function halt() {                                     // 하던 일을 모두 멈춘다: 마이크, 목소리, 줄 선 켜기, 듣기 빛. 새 차례 번호를 준다
  const run = ++S.run; clearTimeout(S.quiet); S.seen = new Set(); S.queue = 0; live(false); orbLevel(0);
  if (dict?.active?.()) dict.stop().catch(() => {});
  try { S.src?.stop(); } catch {} S.src = null; S.step = 'idle';
  if (scene) { scene.flip(false); for (let i = 0; i < 10; i++) scene.light(i, S.lit[i] ? 1 : 0, 'amber'); }
  return run;
}
function turnOn(i, quiet) { if (S.lit[i]) return; S.lit[i] = true; wordSpans[i]?.classList.add('on'); scene?.light(i, 1, 'amber'); if (scene && !reduced) scene.press(i, -2.6); if (!quiet) ding(i); navigator.vibrate?.(12); }
function mark(i) {                                    // 들린 글자: 꺼져 있으면 켜고, 이미 켜져 있으면 한 번 눌려 들렸다고 알린다
  if (!S.lit[i]) turnOn(i, true); else if (scene && !reduced) scene.press(i, -2.0);
  // 다 켜지면 마이크를 닫고 마무리한다. 처음부터 다 켜져 있던 때(다시 말하기)는 열 글자를 다 들어야 마무리한다
  if ((S.step === 'speak' || S.step === 'finishing') && S.lit.every(Boolean) && (S.before < 10 || S.seen.size === 10)) { clearTimeout(S.quiet); dict?.stop().catch(() => {}); finish(S.run); }
}
async function finish(run) {
  S.step = 'idle'; live(false); orbLevel(0); draw(); chord(); if (scene && !reduced) for (let i = 0; i < 10; i++) { scene.press(i, -3.4); await wait(0.045); } if (run !== S.run) return; lights();
}

/* ── 먼저 듣기: 서하 언니 목소리를 따라 흰빛이 한 글자씩 지나가고, 소리가 바뀌는 글자는 돌아서 산호빛 「뉴」로 앞에 선다 ── */
async function listen() {
  const run = halt(); audio(); S.step = 'listen'; words('잘 들어 보세요', '서하 언니가 먼저 말해요'); draw();
  if (!await ready(run)) return; if (scene) for (let i = 0; i < 10; i++) scene.light(i, 0.0);
  const t0 = performance.now(), len = speakVoice(false), till = async s => { const w = s - (performance.now() - t0) / 1000; if (w > 0) await wait(w); return run === S.run; };
  for (let i = 0; i < 10; i++) {
    if (!await till(AT[i] - 0.03)) return; if (!reduced) scene?.press(i, -1.5);
    if (i === HOP) { scene?.light(i, 1.0, 'coral'); scene?.flip(true); words('「류」가 「뉴」로 바뀌어요', '정류장은 정뉴장으로 소리 나요'); continue; }
    scene?.light(i, 0.62, 'white'); setTimeout(() => { if (run === S.run && S.step === 'listen') scene?.light(i, 0.10, 'white'); }, 320);   // 지나간 글자는 가라앉아 뉴만 환하게 남는다
  }
  if (!await till(len + 0.15)) return; for (let i = 0; i < 10; i++) if (i !== HOP) scene?.light(i, S.lit[i] ? 1 : 0, S.lit[i] ? 'amber' : 'white');
  if (!await till(len + 2.0)) return; scene?.flip(false); if (!await till(len + 2.5)) return;
  S.heard = true; S.step = 'idle'; lights(); draw();
}

/* ── 말해서 켜기: 들린 글자부터 차례로 켠다 ── */
function heard(txt) {
  const t = [...txt.replace(/[^가-힣]/g, '')], run = S.run, seen = S.seen; let j = 0, last = -1;
  for (let i = 0; i < 10; i++) {
    const k = t.findIndex((c, n) => n >= j && n - j <= 3 && (c === SYL[i] || (i === HOP && c === '뉴'))); if (k < 0) continue; j = k + 1; last = i;
    if (seen.has(i)) continue; seen.add(i);           // 이번에 이미 들은 글자는 다시 줄 세우지 않는다
    S.queue = Math.max(S.queue, performance.now()) + 70; setTimeout(() => { if (run === S.run) mark(i); }, S.queue - performance.now());
  }
  if (last >= 0) { orbLevel(Math.min(1, level + 0.6)); words(SYL.slice(0, 2).join('') + (last > 1 ? ' ' + SYL.slice(2, Math.min(7, last + 1)).join('') : '') + (last > 6 ? ' ' + SYL.slice(7, last + 1).join('') : ''), '들은 글자부터 켜고 있어요'); }
  if (S.step === 'speak') { clearTimeout(S.quiet); S.quiet = setTimeout(() => run === S.run && stopSpeak(), 3200); }
}
function settle(run, reason) {                        // 마이크가 닫힌 뒤: 줄 선 글자까지 켜고 쉰다
  if (run !== S.run || (S.step !== 'speak' && S.step !== 'finishing')) return; clearTimeout(S.quiet);
  setTimeout(() => {
    if (run !== S.run || (S.step !== 'speak' && S.step !== 'finishing')) return;
    if (S.lit.every(Boolean)) return finish(run);
    S.step = 'idle'; live(false); orbLevel(0); lights(); draw();
    if (reason === 'rate_limited' || reason === 'upstream_error') words('마이크가 잠시 끊겼어요', '다시 눌러 이어서 말해요');
  }, Math.max(0, S.queue - performance.now()) + 80);
}
async function stopSpeak() {                          // 그만하기: 마지막 말까지 받은 뒤 멈춘다
  if (S.step !== 'speak') return; const run = S.run; clearTimeout(S.quiet); S.step = 'finishing'; draw();
  try { await dict?.stop(); } catch {} settle(run);
}
function speak() {
  const run = halt(); S.before = S.lit.filter(Boolean).length;   // 듣던 목소리와 빛을 거두고 시작한다
  if (dict) {                                         // 진짜 마이크. 누른 그 순간에 바로 불러야 열린다
    const go = dict.start({ language: 'ko' }); audio(); S.step = 'speak'; live(true); words('이제 말해 보세요', '마이크를 여는 중이에요'); draw();
    go.then(() => { if (run === S.run && S.step === 'speak') { words('이제 말해 보세요', '다음 정류장에서 내려요'); clearTimeout(S.quiet); S.quiet = setTimeout(() => run === S.run && stopSpeak(), 8000); } })
      .catch(e => {
        if (run !== S.run) return; const c = e?.code; live(false);
        if (c === 'not_granted' || c === 'unavailable' || c === 'invalid_argument') { dict = null; return follow(run); }   // 이 화면에서는 마이크를 쓸 수 없다: 다시 묻지 않고 목소리를 따라 켠다
        S.step = 'idle'; draw();                      // 닫음(dismissed)이나 멈춤은 다음에 누르면 다시 묻는다
        if (c === 'rate_limited' || c === 'upstream_error' || c === 'no_gesture') words('마이크가 잠시 바빠요', '조금 뒤에 다시 눌러 주세요');
      });
  } else { audio(); follow(run); }
}
async function follow(run) {                          // 마이크를 쓸 수 없는 곳: 서하 언니 목소리를 따라 켠다
  S.step = 'follow'; words('서하 언니를 따라 말해요', '마이크를 쓸 수 없어 목소리에 맞춰 켜요'); draw(); if (!await ready(run)) return;
  const t0 = performance.now(), len = speakVoice(true);
  for (let i = 0; i < 10; i++) { const w = AT[i] - (performance.now() - t0) / 1000; if (w > 0) await wait(w); if (run !== S.run) return; mark(i); }
  await wait(Math.max(0, len - AT[9]) * 0.6 + 0.2); if (run === S.run) finish(run);
}

/* ── 다시 만날 날 ── */
function toDay(i) { if (S.step !== 'idle') halt(); S.day = i; S.to = i; S.dayAt = performance.now(); draw(); }
const settling = () => performance.now() - S.dayAt < 450;   // 날을 막 옮긴 뒤의 두 번 눌림은 받지 않는다
const posOf = e => { const r = track.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width * 4 - 0.5, 0, 3); };
track.addEventListener('pointerdown', e => { audio(); S.drag = { x: e.clientX, moved: false }; track.setPointerCapture?.(e.pointerId); });
track.addEventListener('pointermove', e => { if (!S.drag) return; if (Math.abs(e.clientX - S.drag.x) > 5) S.drag.moved = true; if (S.drag.moved) { S.to = posOf(e); const d = Math.round(S.to); if (d !== S.day) { S.day = d; if (S.step !== 'idle') toDay(d); else draw(); S.to = posOf(e); } } });
const drop = e => { if (!S.drag) return; const i = Math.round(posOf(e)); S.drag = null; toDay(i); };
track.addEventListener('pointerup', drop); track.addEventListener('pointercancel', () => { if (S.drag) { S.drag = null; toDay(S.day); } });
stops.forEach((b, i) => { b.addEventListener('click', e => { if (e.detail === 0) toDay(i); }); b.addEventListener('keydown', e => { const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1; if (n >= 0 && n < 4) { e.preventDefault(); toDay(n); stops[n].focus(); } }); });

$('go').addEventListener('click', () => {             // 내 구: 말하기. 듣는 중에 누르면 멈춘다. 다른 날을 보던 중이면 오늘로 돌아와 말한다
  if (settling()) return;
  if (S.step === 'speak') return stopSpeak(); if (S.step === 'follow' || S.step === 'finishing') return;
  if (S.day > 0) toDay(0);
  speak();
});
$('ear').addEventListener('click', () => {            // 서하 언니 얼굴: 먼저 듣기
  if (settling() || S.step === 'follow' || S.step === 'finishing') return;
  if (S.day > 0) toDay(0);
  listen();
});
$('bell').addEventListener('click', () => { if (S.day === 0) return; audio(); S.remind[S.day] = !S.remind[S.day]; if (S.remind[S.day]) ding(5, 0.08); draw(); });
document.querySelectorAll('.top button').forEach(b => b.addEventListener('click', () => { if (!b.hasAttribute('aria-current') && S.day === 0 && S.step === 'idle') { words(`${b.textContent}는 그대로예요`, '이 시안은 맞춤 화면만 그렸어요'); setTimeout(() => S.step === 'idle' && draw(), 2400); } }));

/* 누르면 말랑하게 눌리는 얼굴과 구 */
for (const b of [$('go'), $('ear')]) {
  const el = b.firstElementChild, up = () => el.animate([{ scale: 0.94 }, { scale: 1.035, offset: 0.45 }, { scale: 1 }], { duration: 440, easing: 'cubic-bezier(.3,.8,.3,1)' });
  b.addEventListener('pointerdown', () => { el.style.scale = 0.94; }); for (const k of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(k, () => { if (el.style.scale) { el.style.scale = ''; if (!reduced) up(); } });
}

/* ── 장면 만지기 ── */
const cv = $('cv'); let held = -1;
app.addEventListener('pointermove', e => { if (!scene || reduced || e.pointerType === 'touch') return; const r = app.getBoundingClientRect(); scene.look(((e.clientX - r.left) / r.width - 0.5) * 0.46, -((e.clientY - r.top) / r.height - 0.5) * 0.10); });
app.addEventListener('pointerleave', () => scene?.look(0, 0));
cv.addEventListener('pointerdown', e => { if (!scene) return; const r = cv.getBoundingClientRect(), i = scene.hit(e.clientX - r.left, e.clientY - r.top); if (i < 0) return; audio(); held = i; scene.L[i].sq.to = 0.84; ding(i, 0.07); if (S.day === 0 && S.step === 'idle' && !S.lit[i]) scene.light(i, 0.34, 'amber'); });
for (const k of ['pointerup', 'pointercancel', 'pointerleave']) cv.addEventListener(k, () => { if (held < 0) return; scene.L[held].sq.to = 1; held = -1; lights(); });

/* ── 화면 ── */
const box = (a, el, kind, r, level_) => { const b = el.getBoundingClientRect(); return { x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height, r, kind, level: level_ }; };
let last = 0, size = '';
function tick(now) {
  requestAnimationFrame(tick); const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  if (S.step === 'speak' && level > 0.002) orbLevel(level * Math.exp(-dt * 2.6));   // 들린 말이 멎으면 구가 천천히 가라앉는다
  if (!scene || document.hidden) return;
  const W = app.clientWidth, H = app.clientHeight; if (size !== W + 'x' + H) { size = W + 'x' + H; place(); }
  const k = S.drag?.moved ? 420 : 62, c = S.drag?.moved ? 34 : 14.5; for (let i = 0; i < 4; i++) { const h = dt / 4; S.pv += ((S.to - S.p) * k - S.pv * c) * h; S.p += S.pv * h; }
  if (Math.abs(S.to - S.p) < 0.0015 && Math.abs(S.pv) < 0.003) { S.p = S.to; S.pv = 0; }
  const P = clamp(S.p, 0, 3), a = Math.min(2, Math.floor(P)), m = ease(P - a); scene.time(a, a + 1, m); lights(); weather(a === 1 ? m : a === 2 ? 1 - m : 0);
  if (!reduced) scene.S.move[1] = Math.sin(Math.min(1, scene.S.time / 3.2) * Math.PI / 2) * 0.10 - 0.10;
  puckEl.style.transform = `translateX(${(S.p / 4 * track.clientWidth).toFixed(2)}px) scale(${(1 + Math.min(0.16, Math.abs(S.pv) * 0.035)).toFixed(3)}, ${(1 - Math.min(0.12, Math.abs(S.pv) * 0.028)).toFixed(3)})`;
  const glow = scene.L.slice(0, 10).reduce((s, l) => s + Math.max(0, l.gain.x), 0) / 10;
  const r = app.getBoundingClientRect(); scene.S.panels = S.shown ? [box(r, track, 2, 24), box(r, puckEl, 3, 20, go.hasAttribute('data-rest') ? -1 : glow)]   // 다 말한 뒤에는 「내일」만 빛나게 손잡이 속 빛을 거둔다
   : [];
  scene.frame(dt);
}
function place() {                                    // 글자가 설 자리. 세로 화면은 아래 덩어리 위쪽, 가로 화면은 오른쪽 아래 덩어리를 비켜 왼쪽에서 높이를 다 쓴다
  const W = app.clientWidth, H = app.clientHeight, wide = W >= 880, b = card.offsetTop;
  if (app.dataset.kind === 'pc') return scene.layout(W, H, { top: wide ? 78 : 56, bottom: H - (wide ? 170 : 90), w: 0.62, clear: { x: card.offsetLeft - 18, y: b - 14 }, left: wide ? 28 : 18 });
  scene.layout(W, H, wide ? { top: 78, bottom: b - 30, w: 0.62 } : { top: 66, bottom: b - 18, w: 0.925 });
}

const made = {}; let building = '';
async function build() {                              // 세로 화면과 가로 화면은 거리 사진도 글자 쌓은 꼴도 다르다
  const kind = app.clientWidth / app.clientHeight < 0.98 ? 'phone' : 'pc'; if (building === kind) return; building = kind; app.dataset.kind = kind; scene = null; let s = made[kind];
  if (!s) {
    app.classList.remove('on');
    try { s = await makeScene($('cv'), `${kind}/`, { reduced, onProgress: v => { $('wait').textContent = `서울 거리를 여는 중이에요 ${Math.round(v * 100)}%`; } }); } catch (e) { console.error(e); window.__err = String(e); }
    if (s) { made[kind] = s; s.S.onLand = (i, v) => thud(v); s.S.onTurn = () => pop(); }
  }
  if (building !== kind) return; if (!s) return flat(kind);
  app.classList.remove('flat'); app.style.backgroundImage = ''; scene = s; size = ''; enter();
}
function flat(kind) { halt(); scene = null; app.classList.add('flat', 'on'); app.style.backgroundImage = `url(${kind}/plate_dusk.webp)`; show(); draw(); }   // 입체 화면을 못 여는 곳: 사진과 보통 유리
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); const kind = building || 'phone'; for (const k in made) delete made[k]; building = ''; flat(kind); });   // 오래 비운 휴대폰이 그림판을 거둬 가면 사진 화면으로 내린다
cv.addEventListener('webglcontextrestored', () => build());
function show() { if (S.shown) return; S.shown = true; card.style.opacity = 1; card.style.transform = 'none'; if (!reduced) card.animate([{ opacity: 0, transform: 'translateY(30px)' }, { opacity: 1, transform: 'translateY(-4px)', offset: 0.62 }, { opacity: 1, transform: 'none' }], { duration: 720, easing: 'cubic-bezier(.2,.8,.25,1)' }); }
async function enter() {                              // 글자가 아래 줄부터 하나씩 내려와 쌓인다
  S.lit.fill(false); const run = halt(); S.heard = false; S.day = 0; S.to = S.p = 0; S.pv = 0; draw(); lights(); place(); app.classList.add('on');
  if (reduced) { scene.S.land.set(1); show(); return; }
  scene.S.time = 0; scene.S.land.set(0); scene.S.move[0].set(0.30); scene.look(0, 0); scene.drop([7, 8, 9, 2, 3, 4, 5, 6, 0, 1]); setTimeout(() => { if (run === S.run) scene.S.land.to = 1; }, 420); await wait(S.shown ? 0.2 : 1.35); show();
}
$('replay').addEventListener('click', () => { audio(); if (scene) enter(); });
$('tools').querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => { $('desk').dataset.v = b.dataset.v; $('tools').querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x === b)); requestAnimationFrame(() => build()); }));
addEventListener('resize', () => requestAnimationFrame(() => build()));

(async () => {                                         // 받아쓰기: 마지막 말(finishing 동안 오는 것)까지 받는다
  try {
    const d = await window.claude?.use?.('dictation'); if (!d) return; dict = d;
    d.onPartial(e => e.text && S.step === 'speak' && heard(e.text));
    d.onFinal(e => (S.step === 'speak' || S.step === 'finishing') && heard(e.text));
    d.onState(e => {                                  // 사람이 바깥 멈춤을 누르거나 화면을 떠나거나 마이크가 끊기면 받은 데까지 켜고 쉰다
      if (e.state !== 'idle' || !e.reason || e.reason === 'stopped') return;
      if (e.reason === 'not_granted' || e.reason === 'unavailable') dict = null;
      settle(S.run, e.reason);
    });
  } catch {}
})();
window.__app = { S, get scene() { return scene; }, get orb() { return orbNow; }, toDay, listen, speak, heard, turnOn, finish, enter };
draw(); build(); requestAnimationFrame(tick);
