/* 저녁달. 달 하나가 아이콘이자 화면이다. 톡 치면 말하고, 굴리면 지난 밤과 앞날이 나오고, 빛을 밀면 약속이 옮겨지고, 다시 톡 치면 불이 꺼진다.
   createMoon 하나로 열고 닫는다. 아는 바깥은 창구(port, host.mjs) 하나뿐이다. 시안과 까닭: docs/디자인/말씀_원문.md 「들어와 쓰는 앱」 2026-12-25 */
import { P, DAY, TODAY, NIB, AMP, WIDE, DOTS, fresh, start, carve, cut, syllables, at, xy, pick, moonlight, theta } from './globe.mjs';
import * as E from './read.mjs';
import { createNight } from './night.mjs';
import { snd } from './sound.mjs';

const TAU = Math.PI * 2, PAGE = 21, FAR = 13, EDGE = TODAY + FAR, BEAT = 180, HUSH = 4000, LONG = 118_000;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, io = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), outq = t => 1 - Math.pow(1 - t, 4);
const lonOf = m => clamp((m / 60 - 14.5) / 8.5 * .85, -.95, .95), minOf = l => clamp(Math.round((l / .85 * 8.5 + 14.5) * 2) * 30, 360, 1380);
const spring = (x, k, z = 1) => ({ x, to: x, v: 0, k, c: 2 * Math.sqrt(k) * z }), step = (s, dt) => { s.v += (s.k * (s.to - s.x) - s.c * s.v) * dt; s.x += s.v * dt; };
const el = (tag, cls, more = {}) => Object.assign(document.createElement(tag), { className: cls, ...more });
const WRITING = [['받아 적고 있어요.']];
/* 말을 넘기고 기다리는 동안의 글. 받아쓰기 파일을 다 받은 뒤에는 받아 적는 중이라고 바꿔 알린다(99%에 멈춘 듯 보이지 않게). 바꿀 것이 없으면 null이다 */
export function waiting({ state, percent }, was) {
  if (state === 'getting') return { act: `${percent}%`, ...(was === 'getting' ? {} : { words: ['처음 한 번만 ', ['받아쓰기를 준비하고 있어요.']] }) };
  return state === 'writing' && was === 'getting' ? { act: '', words: WRITING } : null;
}
const FAILS = { MIC_OFF: ['마이크가 꺼져 있어요. ', ['글로 치시면 그대로 새겨져요.']], MIC_NONE: ['마이크를 찾지 못했어요. ', ['글로 치시면 그대로 새겨져요.']], VOICE_EMPTY: ['잘 듣지 못했어요. ', ['달을 톡 건드리고 한 번 더 말씀해 주세요.']],
  VOICE_OFFLINE: ['받아쓰기를 준비하다가 인터넷이 끊겼어요. ', ['달을 톡 건드리면 이어서 해요.']], VOICE_SPACE: ['이 PC에 빈자리가 모자라 받아 적지 못했어요. ', ['글로 치시면 새겨져요.']], VOICE_SETUP: ['이 PC에서는 아직 받아 적지 못해요. ', ['글로 치시면 그대로 새겨져요.']] };
/* 적어 두지 못한 까닭. 앞의 둘은 말을 고쳐야 적힌다 */
const LOST = { VALUE: ['비밀번호처럼 보이는 말은 적어 두지 않아요. ', ['달을 톡 건드려 고쳐 주세요.']], LONG: ['오늘은 달이 꽉 찼어요. ', ['달을 톡 건드려 조금 줄여 주세요.']], FAIL: ['적어 두지 못했어요. ', ['달을 톡 건드려 주세요.']] };
const MISS = { PAST: '이미 지난 시각이에요.', CONFLICT: '그 시각에 다른 일정이 있어요.', LOST: '어느 약속을 옮길지 찾지 못했어요.' };

export function createMoon({ host, port, sound = () => true, calm = false, onClose = () => {} }) {
  const stage = el('div', 'sm-stage'), sky = el('canvas', 'sm-sky'), moon = el('button', 'sm-moon', { type: 'button' }), tag = el('div', 'sm-tag'), spark = el('i', 'sm-spark'), say = el('div', 'sm-say'), when = el('span', 'sm-when'), line = el('span', 'sm-line'), act = el('span', 'sm-act'), pen = el('textarea', 'sm-pen', { rows: 1, autocomplete: 'off', spellcheck: false, maxLength: 1800 });
  const fixB = el('button', '', { type: 'button', textContent: '한 말 고치기' }), skipB = el('button', '', { type: 'button', textContent: '보내지 않기' }), shutB = el('button', '', { type: 'button', textContent: '닫기' }), nav = el('nav', 'sm-nav');
  tag.append(el('b', ''), el('span', '')); say.append(when, line, act); nav.append(fixB, skipB, shutB); const dots = el('div', 'sm-dots'); stage.append(el('div', 'sm-bar'), sky, moon, dots, tag, spark, say, pen, nav);
  for (const x of [sky, dots, tag, spark]) x.setAttribute('aria-hidden', 'true'); line.setAttribute('aria-live', 'polite'); pen.setAttribute('aria-label', '오늘을 글로 적기'); nav.setAttribute('aria-label', '저녁달');
  const ends = new AbortController(), on = (t, k, f, o = {}) => t.addEventListener(k, f, { ...o, signal: ends.signal }), still = calm ? 0 : 1;
  const M = { focus: spring(TODAY - 5, 46), size: spring(.15, 90, .72), hold: spring(0, 260, .6), lx: spring(0, 40), ly: spring(0, 40), push: spring(0, 150, .8), yaw: spring(0, 34), guide: spring(0, 50), on: spring(0, 60) };
  const S = { mode: 'boot', run: 0, text: '', before: '', row: null, len: 0, prog: 0, src: '', look: null, hand: '', grab: null, events: [], diary: new Map(), pts: new Map(), tag: '', extra: '', did: [], queue: [], kept: [], said: '', page: 0, today: new Date(), mic: false, undo: null, pcm: null, wait: new Set(), whole: '', redo: null, lost: null, result: null, go: false, warned: '', leaving: false, blind: false, rolled: false, ready: false, sent: -1e9 };
  const N = createNight(S, port);
  let gpu = null, W = 1, H = 1, R0 = 1, big = 40, ear = null, gone = false, raf = 0, hintId = 0, backId = 0, wheelId = 0, down = null, near = '', keep = null, told = 0, last = 0, nth = 0, slow = 0, fine = 1, enter = false;
  const dateOf = r => E.next(S.today, r - TODAY - PAGE * S.page), spanOf = d => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - S.today) / 864e5), rowOf = e => Math.min(EDGE, TODAY + spanOf(new Date(e.start))) + PAGE * S.page;
  const lonE = e => lonOf(E.minuteOf(new Date(e.start))), clockE = e => E.clock(E.minuteOf(new Date(e.start))), short = e => { const d = new Date(e.start); return `${spanOf(d) > 27 ? `${d.getMonth() + 1}월 ` : ''}${d.getDate()}일 ${E.dowOf(d)} ${clockE(e)}`; };
  const top = () => (S.page ? TODAY - .6 : TODAY + 11), oldest = () => [...S.diary.keys()].sort()[0] ?? E.iso(S.today);

  /* ── 자리와 글 ── */
  function size() {
    W = stage.clientWidth || 1; H = stage.clientHeight || 1; const wide = W >= 760;
    R0 = wide ? Math.min(W * .3, H * .335) : Math.min(W * .405, H * .3); P.cx = W / 2; P.cy = H * (wide ? .42 : .39); big = wide ? clamp(W * .036, 34, 56) : clamp(W * .072, 26, 40);
    stage.style.setProperty('--edge', `${wide ? clamp(W * .04, 40, 64) : 28}px`); stage.style.setProperty('--foot', `${wide ? 48 : Math.max(30, H * .05)}px`);
    Object.assign(moon.style, { width: `${R0 * 2.06}px`, height: `${R0 * 2.06}px`, left: `${P.cx - R0 * 1.03}px`, top: `${P.cy - R0 * 1.03}px` }); gpu?.size(W, H); stage.style.setProperty('--room', `${Math.max(150, H - P.cy - R0 * 1.06 - (wide ? 112 : 130))}px`); fit();
  }
  const fit = () => { const n = line.textContent.length; line.style.setProperty('--big', `${Math.max(20, Math.round(big * (n < 36 ? 1 : n < 64 ? .76 : n < 110 ? .62 : n < 220 ? .5 : .4)))}px`); line.classList.toggle('long', n > 240); };
  /* S.warned는 지금 보이는 닫기 경고다. 다른 글이 그 자리를 덮으면 함께 비워, 다음에 닫으실 때 다시 여쭙는다 */
  /* 늘 한 문장이고, 앞은 가늘게 뒤는 굵게 */
  const put = (to, parts) => to.replaceChildren(...[parts].flat().map(p => (Array.isArray(p) ? el('b', '', { textContent: p[0].replaceAll(' 님', '\u00a0님') }) : p.replaceAll(' 님', '\u00a0님'))));
  const nap = ms => new Promise(r => setTimeout(r, calm ? ms * .5 : ms));
  async function tell({ when: w = '', words = [], act: a = '' }, quick) {
    const k = ++told; S.warned = ''; if (!quick) { say.classList.add('out'); await nap(200); if (k !== told || gone) return; }
    when.textContent = w; line.className = 'sm-line'; put(line, words); act.textContent = a; fit(); line.scrollTop = 0; say.classList.remove('out', 'in'); if (!quick) { void say.offsetWidth; say.classList.add('in'); }
  }
  /* 새겨지는 동안에는 글자가 하나씩 달궈졌다가 식는다. 달에 새겨지는 결과 같은 빛이다 */
  function live(text) {
    if (!line.classList.contains('live')) { ++told; S.warned = ''; say.classList.remove('out', 'in'); when.textContent = ''; act.textContent = S.src === 'pen' ? '엔터를 누르면 새겨 둘게요.' : ''; line.replaceChildren(); line.className = 'sm-line live'; }
    line.querySelector('.sm-caret')?.remove(); const had = [...line.children], ch = [...text]; let i = 0; while (i < had.length && i < ch.length && had[i].textContent === ch[i]) i++; had.slice(i).forEach(x => x.remove());
    const add = ch.slice(i).map(c => el('span', 'c hot', { textContent: c })); line.append(...add); if (S.src === 'pen') line.append(el('i', 'sm-caret')); requestAnimationFrame(() => requestAnimationFrame(() => add.forEach(x => x.classList.remove('hot')))); fit(); line.scrollTop = line.scrollHeight;
    S.text = text; etch(syllables([S.before, text].filter(Boolean).join(' ')));
  }
  const etch = sound_ => { const c = cut(sound_, NIB); S.row = c.row; S.len = c.len; gpu?.row(TODAY, c.row); };

  /* ── 움직임 ── */
  const tweens = new Set(), tween = (ms, f, ease = io) => new Promise(res => tweens.add({ t0: performance.now(), ms: calm ? ms * .4 : ms, f, ease, res })), ripple = v => { P.rip = [...v, 0]; };
  const mode = m => { S.mode = m; stage.dataset.mode = m; fixB.hidden = !(m === 'done' && S.said); skipB.hidden = m !== 'morn'; moon.setAttribute('aria-label', { idle: S.mic ? '오늘을 말하기' : '오늘을 적기', listen: '다 말했어요', done: '불 끄고 마치기', morn: '답장 복사하기', end: '닫기', retry: '다시 적어 두기' }[m] ?? '저녁달'); };

  /* ── 지난 밤을 달에 새긴다. 한 쪽은 스물하루이고, 끝까지 굴리면 한 바퀴 돌아 앞 쪽이 나온다 ── */
  function paint() {
    P.today = TODAY + PAGE * S.page; const blank = new Uint8Array(WIDE).fill(128);
    for (let r = 0; r <= TODAY; r++) {
      const text = S.diary.get(E.iso(dateOf(r))); if (r === TODAY) { S.before = S.page ? '' : text || ''; if (!S.page) { if (text) etch(syllables(text)); else gpu?.row(r, blank); P.prog = text ? 9 : -1; S.prog = S.len = text ? S.len : 0; } else gpu?.row(r, blank); continue; }
      if (!text) { gpu?.row(r, blank); continue; } const k = Math.min(2.2, 1 / Math.sin(theta(r))), n = carve(text, 0, k).len; gpu?.row(r, carve(text, -n / 2 + Math.sin(r * 2.4) * .3, k).row);
    }
  }
  function points(all) {
    if (all) S.pts.clear(); const ids = new Set(); for (const e of S.events.slice().sort((a, b) => a.start - b.start)) { if (S.wait.has(e.id) || (ids.size >= DOTS && !S.did.some(d => d.id === e.id))) continue; ids.add(e.id); if (!S.pts.has(e.id)) S.pts.set(e.id, { row: rowOf(e), lon: lonE(e), a: 1, s: 2.4, hot: 0 }); }
    for (const id of S.pts.keys()) if (!ids.has(id)) S.pts.delete(id);
  }
  async function turn(dir) {
    if (S.turning) return; S.turning = true; const y0 = M.yaw.x; let half = false; snd.day(true); M.focus.to = dir > 0 ? TODAY - 1 : 0;
    await tween(760, t => { M.yaw.x = M.yaw.to = y0 + TAU * t * dir; M.yaw.v = 0; if (t > .5 && !half) { half = true; S.page += dir; paint(); S.look = null; M.focus.x = lerp(M.focus.x, M.focus.to, .6); } }); M.yaw.x = M.yaw.to = 0; S.turning = false;
  }

  /* ── 차례 ── */
  function idle(quick) {
    mode('idle'); S.look = null; S.undo = null; if (S.page) { S.page = 0; paint(); } M.focus.to = TODAY - 5; M.size.to = 1; M.on.to = 0; M.guide.to = 0; S.tag = ''; P.heat = 0;
    const my = S.run, hints = [S.before ? ['더 하실 말이 있으면 ', ['달을 톡 건드리세요.']] : ['달을 톡 건드리고, ', [S.mic ? '오늘을 말해 보세요.' : '오늘을 적어 보세요.']], ...(S.mic ? [['글로 치셔도 ', ['그대로 새겨져요.']]] : []), ...(S.diary.size ? [['달을 굴리면 ', ['지난 밤이 나와요.']]] : [])]; let n = 0;
    if (!quick) tell({ words: hints[0] }); clearInterval(hintId); if (hints.length > 1) hintId = setInterval(() => { if (my === S.run && S.mode === 'idle' && S.look === null && !S.hand) tell({ words: hints[++n % hints.length] }); }, 6500);
  }
  /* 어긋났을 때 까닭을 말하고, 읽으실 동안 그대로 둔다 */
  function oops(code) { S.run++; ear?.cancel(); ear = null; snd.scratch(0); snd.no(); S.text = ''; paint(); idle(true); clearInterval(hintId); if (carry()) return; tell({ words: FAILS[code] ?? FAILS.VOICE_SETUP }); if (/OFF|NONE|SETUP|SPACE/.test(code)) pen.focus({ preventScroll: true }); }
  /* 새로 듣는다. 앞서 한 말과 맡긴 답장은 그대로 두고 잇는다. 고치는 중(redo)이면 그 말을 하기 전으로 돌아가 듣는다 */
  function listen(src) {
    const my = ++S.run; clearInterval(hintId); S.src = src; S.look = null; S.undo = null; if (S.page || S.rolled) { S.page = 0; S.rolled = false; paint(); points(true); } S.wait.clear(); points();
    if (S.redo) { S.before = S.redo.before; S.kept = S.redo.kept; } else { S.kept = N.letters(); S.before = S.diary.get(E.iso(S.today)) ?? ''; }
    Object.assign(S, { text: '', whole: '', did: [], result: null, lost: null, pcm: null, warned: '' }); etch(syllables(S.before)); S.prog = S.before ? S.len : 0; P.spin = 0; P.off = 0; P.prog = S.prog; P.heat = 1; P.fall = 1.25;
    mode('listen'); M.focus.to = TODAY; M.size.to = 1.08; M.on.to = 0; M.guide.to = 0; S.tag = ''; snd.begin(); if (src === 'mic') void hear(my);
  }
  /* 새기거나 받아 적는 동안 치신 글. 쥐고 있다가 자리가 나면 이어서 새긴다 */
  function carry() { if (S.leaving) return false; const v = pen.value.trim(), go = S.go; S.go = false; if (!v) { pen.value = ''; return false; } listen('pen'); live(v.replace(/\n/g, ' ')); if (go) void finish(); return true; }
  /* 그만두기. 고치던 말이면 고치기 전 그대로 둔다 */
  function cancel() { S.run++; ear?.cancel(); ear = null; port.hush(); snd.scratch(0); S.text = S.whole = pen.value = ''; const r = S.redo; S.redo = null; paint(); if (r) { Object.assign(S, r); done(); } else idle(); }
  const alive = (my, m = 'listen') => !gone && my === S.run && S.mode === m;
  async function hear(my) {
    act.textContent = ''; const r = await port.listen(); if (!alive(my)) { r.ear?.cancel(); return; } if (!r.ok) { oops(r.code); return; }
    ear = r.ear; tell({ words: [['듣고 있어요.']], act: '다 말씀하시면 달을 톡 건드리세요.' });
    const beats = [], base = syllables(S.before), t0 = performance.now(); let floor = .06, quiet = t0, heard = false, peak = 0, beat = t0;
    while (alive(my) && ear) {
      const now = performance.now(), v = ear.level(); S.level = v; floor = Math.min(.2, v < floor ? lerp(floor, v, .2) : floor + .0004); peak = Math.max(peak, v); if (v > floor + .1) { heard = true; quiet = now; }
      if (now - beat >= BEAT) { beat += BEAT; if (heard) { beats.push(clamp((peak - floor) * 1.5, 0, 1)); etch({ list: [...base.list, ...beats.map((e, i) => ({ s: base.len + i, e, f: 1 + i % 2 })).filter(b => b.e > .06)], len: base.len + beats.length }); } peak = 0; }
      if (heard ? now - quiet > HUSH || now - t0 > LONG : now - t0 > 12_000) { if (heard) finish(); else oops('VOICE_EMPTY'); return; }
      await new Promise(f => setTimeout(f, 45));
    }
  }
  /* 다 들었다. 받아 적는 동안 들은 결이 달에서 숨 쉰다. 처음 한 번은 받아쓰기를 준비하느라 오래 걸린다 */
  async function write(again) {
    const my = S.run, mine = ear; ear = null; S.pcm = null; mode('write'); snd.press(); snd.scratch(0); M.size.to = 1; tell({ words: WRITING }); let was = ''; const poll = setInterval(async () => {
      const s = await port.ear(); if (!alive(my, 'write')) return; const w = waiting(s, was); if (!w) return; was = s.state; const note = S.warned; if (w.words) { tell({ ...w, act: note || w.act }); S.warned = note; } else if (!note) act.textContent = w.act;
    }, 700);
    let r, pcm = again; try { pcm ??= await mine.stop(); r = await port.hear(pcm); } catch { r = { ok: false, code: 'VOICE_EMPTY' }; } clearInterval(poll); if (!alive(my, 'write')) return;
    if (r.code === 'VOICE_OFFLINE') { S.pcm = pcm; mode('retry'); P.heat = 0; snd.no(); tell({ words: FAILS.VOICE_OFFLINE, act: '한 말은 그대로 있어요.' }); return; } if (!r.ok) { oops(r.code); return; }
    mode('listen'); S.src = 'heard'; S.whole = r.text; S.prog = S.before ? cut(syllables(S.before), NIB).len : 0; const ch = [...r.text], pace = clamp(1500 / ch.length, 9, 34); for (let i = 1; i <= ch.length; i++) { live(ch.slice(0, i).join('')); await nap(pace); if (!alive(my)) return; } await nap(380); if (alive(my)) finish();
  }
  async function finish() {
    if (S.src === 'mic') { if (ear) void write(); else cancel(); return; }
    const said = (S.whole || S.text).trim(); if (!said) { cancel(); return; }
    const my = S.run, go = () => !gone && my === S.run, redo = S.redo; S.whole = ''; S.said = said; live(said); mode('place'); line.querySelector('.sm-caret')?.remove(); if (S.src === 'pen') pen.value = ''; snd.press(); act.textContent = '';
    const kept = settle(said, redo), from = S.prog, off = NIB + S.len / 2; M.size.to = 1;
    await tween(1700, t => { P.spin = lerp(from, TAU, t); P.off = off * t; P.prog = P.spin + P.off; S.prog = P.spin; P.fall = 1.25 * (1 - t); P.heat = 1 - .35 * t; }); if (!go()) return;
    P.spin = 0; P.prog = 9; snd.scratch(0); tween(500, t => { P.nib[3] = 1 - t; }); const h0 = P.heat; tween(2200, t => { if (S.mode !== 'listen') P.heat = h0 * (1 - t); }, t => t);
    const r = await kept; if (!go()) return; if (!r.ok && !r.late) { fail(r); return; }
    points(); own(r.pieces); const pace = Math.min(1, 4 / r.seats.length); for (const s of r.seats) { await place(s, go, pace); if (!go()) return; } if (r.ok) done(); else fail(r);
  }
  /* 적는 일. 고치던 말은 새 말이 적힌 뒤에야 놓는다 */
  async function settle(said, redo) { const r = await N.settle(said, redo); if (r.ok || r.late) { S.redo = null; S.result = r; S.wait = new Set(S.did.filter(d => d.made).map(d => d.id)); } S.lost = r.ok ? null : r; return r; }
  /* 적지 못했다. 말씀을 쥔 채 까닭을 말하고, 달을 건드리면 다시 적는다 */
  function fail(r) { S.run++; S.lost = r; mode('retry'); P.heat = 0; snd.scratch(0); snd.no(); tell({ words: LOST[r.code] ?? LOST.FAIL, act: LOST[r.code] ? '' : '한 말은 그대로 있어요.' }); }
  function retry() {
    if (S.pcm) { S.run++; P.heat = 1; void write(S.pcm); return; } const l = S.lost, my = S.run; if (!l) return; if (l.late) { mode('place'); void N.write().then(r => { if (gone || my !== S.run) return; if (r.ok) { S.lost = null; done(); } else fail({ ...l, ...r, late: true }); }); return; }
    S.redo = l.redo ?? null; if (LOST[l.code]) rewrite(l.said); else { listen('pen'); live(l.said); void finish(); }
  }
  function rewrite(text) { listen('pen'); pen.value = text; live(text); pen.focus({ preventScroll: true }); pen.setSelectionRange(text.length, text.length); }

  /* 글자마다 어느 조각인지 적어 두고, 그 조각이 앉을 때 그 글자만 밝힌다 */
  function own(pieces) { const ch = [...line.querySelectorAll('.c')]; let k = 0; for (const p of pieces) for (const c of p.say) { if (!/[가-힣a-z0-9]/i.test(c)) continue; while (k < ch.length && ch[k].textContent !== c) ch[k++].dataset.p = p.id; if (k < ch.length) ch[k++].dataset.p = p.id; } }
  function lift(p) { line.classList.add('pick'); let box = null; const s = stage.getBoundingClientRect(); for (const c of line.querySelectorAll('.c')) { const mine = c.dataset.p === p.id; c.classList.toggle('on', mine); if (mine && !box) box = c.getBoundingClientRect(); } return box ? [box.left - s.left + 16, box.top - s.top + box.height / 2] : [W / 2, H * .8]; }
  async function fly(a, get, ms = 760) {
    spark.style.opacity = 1; const bend = (a[0] < W / 2 ? -1 : 1) * Math.min(120, W * .16);
    await tween(ms, t => { const b = get(), m = [(a[0] + b[0]) / 2 + bend, (a[1] + b[1]) / 2], u = 1 - t; spark.style.transform = `translate(${u * u * a[0] + 2 * u * t * m[0] + t * t * b[0]}px,${u * u * a[1] + 2 * u * t * m[1] + t * t * b[1]}px) scale(${1 + Math.sin(t * Math.PI) * .7})`; }); spark.style.opacity = 0;
  }
  const refresh = () => { S.events = port.events(); points(); };
  /* 이미 적힌 것(night.mjs의 seat)을 달에 앉혀 보인다 */
  async function place({ p, event: e, day, want, code, twin }, go, pace) {
    const a = lift(p);
    if (p.kind === 'day' || (p.kind === 'note' && !e)) { M.focus.to = TODAY - 1; M.on.to = 0; S.tag = ''; ripple(at(TODAY, 0)); snd.land(2); const h = P.heat; tween(260, t => { P.heat = lerp(h, .9, t); }).then(() => go() && tween(1500, t => { P.heat = .9 * (1 - t); })); await nap(1250 * pace); return; }
    if (p.kind === 'note') {
      const q = S.pts.get(e.id), where = () => xy(q ? at(q.row, q.lon) : at(TODAY, 0)); await fly(a, where); if (!go()) return; snd.land(1); ripple(q ? at(q.row, q.lon) : at(TODAY, 0));
      if (q) { tween(420, t => { q.s = 4.2 + 1.3 * t; q.hot = 1; }, outq); S.tag = e.id; S.extra = p.say.replace(/[.!?]$/, ''); } await nap(1250 * pace); return;
    }
    if (code) { snd.no(); await nap(500); return; }
    const q0 = S.pts.get(e.id), aim = { start: twin ? e.start : E.atOf(day, want) }, from = q0 ? [q0.row, q0.lon] : [rowOf(aim), lonE(aim)], row = rowOf(e), lon = lonE(e);
    M.focus.to = clamp((from[0] + rowOf(aim)) / 2 - .5, TODAY, TODAY + 9); M.guide.to = 1; S.extra = ''; await nap(260); if (!go()) return; await fly(a, () => xy(at(...from))); if (!go()) return;
    let q = q0; if (!q) { q = { row: from[0], lon: from[1], a: 1, s: 0, hot: 1 }; S.pts.set(e.id, q); } S.wait.delete(e.id); points(); snd.land(0); ripple(at(q.row, q.lon)); const s0 = q.s; await tween(320, t => { q.s = lerp(s0, 4.2, t); q.hot = 1; }, outq); if (!go()) return; S.tag = e.id;
    if (from[0] !== row || from[1] !== lon) { let seen = from[0]; await tween(1150, t => { q.row = lerp(from[0], row, t); q.lon = lerp(from[1], lon, t); const n = Math.round(q.row); if (n !== seen) { seen = n; snd.day(false); } }); if (!go()) return; snd.land(1); ripple(at(row, lon)); }
    await nap(900 * pace);
  }
  const OFF = '달을 톡 건드리면 불이 꺼져요.';
  /* 무엇을 맡았고 무엇을 못 맡았는지 한 문장으로 말한다 */
  function done() {
    if (S.rolled) { S.rolled = false; paint(); points(true); } mode('done'); S.warned = ''; line.classList.remove('pick'); S.wait.clear(); refresh(); M.guide.to = 0; S.extra = '';
    const { missed = [], left = null } = S.result ?? {}, did = S.did.filter(d => !d.side && !d.off && S.events.some(e => e.id === d.id)), of = d => S.events.find(e => e.id === d.id), shift = did.find(d => d.hit), k = shift ?? did[0], e = k && of(k), n = did.length, weary = E.tired(S.said), m = missed[0]?.p, show = e ?? left;
    if (show) { S.tag = show.id; M.focus.to = clamp(rowOf(show) - 3, TODAY - 1, TODAY + 6); } else M.focus.to = TODAY - 1.5;
    const what = m && `${m.to ? `${E.day(m.to)} ` : ''}${m.title}${missed.length > 1 ? ` 외 ${missed.length - 1}개` : ''}`, slot = e && `${E.dowOf(new Date(e.start))}요일 ${E.clock(k.want)}엔`;
    const words = m && n ? [`${n > 1 ? `약속 ${n}개는` : E.josa(e.title, '은', '는')} 맡아 뒀고, `, [`${E.josa(what, '은', '는')} 못 잡았어요.`]] : m ? [`${E.josa(what, '은', '는')} 못 잡았고, `, ['한 말은 새겨 뒀어요.']]
      : !e ? [weary ? '많이 힘드셨죠. ' : '오늘을 ', [weary ? '여기까지만 해요.' : '새겨 뒀어요.']] : shift ? [`${n > 1 ? `약속 ${n}개를 맡았고, ` : ''}${slot} ${E.josa(k.hit.title, '이', '가')} 있어서 `, [`${E.josa(clockE(e), '으로', '로')} 잡았어요.`]]
      : n > 1 ? ['약속 ', [`${n}개를 맡아 둘게요.`]] : [`${E.day(new Date(e.start))} ${clockE(e)}, `, [k.twin ? '이미 맡아 두었어요.' : '맡아 둘게요.']];
    tell({ words, act: m ? `${MISS[missed[0].code] ?? '일정에 적지 못했어요.'} 한 말 고치기로 바꿀 수 있어요.` : left ? `${E.josa(left.title, '은', '는')} 아직 있어요. 빛을 달 밖으로 끌면 지워져요.` : n === 1 && k.anew ? `${E.day(k.anew)}에는 그 약속이 없어서 새로 잡았어요.` : did.some(d => d.guess) ? '시각은 말씀이 없어 골라 두었어요. 빛을 밀면 바뀌어요.' : OFF });
    if (pen.value.trim()) { const my = S.run; setTimeout(() => !gone && my === S.run && S.mode === 'done' && carry(), 1400); }
  }
  /* 한 말을 고친다. 새 말을 다 적기 전까지는 앞서 잡은 약속을 그대로 둔다 */
  function fix() { if (S.mode !== 'done') return; S.redo = { said: S.said, before: S.before, kept: S.kept, did: S.did, result: S.result }; rewrite(S.said); }
  async function sleep() {
    const my = ++S.run, go = () => !gone && my === S.run; mode('dark'); S.look = null; S.tag = ''; M.on.to = 0; M.focus.to = TODAY; snd.sleep(); tell({ words: E.tired(S.said) ? ['힘든 하루였네요. ', ['푹 주무세요.']] : ['오늘도 ', ['수고하셨어요.']] });
    await tween(1500, t => { P.lit = 1 - .95 * t; }); if (!go()) return; await nap(1300); if (!go()) return; say.classList.add('out'); await nap(300); if (go()) shut();
  }

  /* ── 아침. 어젯밤에 맡긴 답장이 달에 떠 있다 ── */
  async function morning() {
    const my = ++S.run, go = () => !gone && my === S.run; mode('dawn'); pen.value = ''; snd.dawn(); stage.classList.add('day'); M.size.to = 1; M.focus.to = TODAY + 2; await tween(1900, t => { P.day = t; P.lit = lerp(.05, 1, t); }); if (go()) next();
  }
  async function next() {
    const q = S.queue[0], e = q && S.events.find(x => x.id === q.id);
    if (q && !e) { S.queue.shift(); void N.queue(() => port.answered({ day: q.day, n: q.n })); return next(); }    // 밤사이 지웠거나 이미 지난 약속이다
    for (const p of S.pts.values()) p.hot = 0;
    if (q) { S.ready = false; q.text = E.letter({ ...q, title: e.title, start: e.start }); mode('morn'); const pt = S.pts.get(q.id); if (pt) pt.hot = 1; M.focus.to = clamp(rowOf(e) - 3, TODAY, TODAY + 6); tell({ when: `${E.call(q.who).replace(/ 님$/, ' 님')}께 보낼 답장`, words: q.text, act: '달을 톡 건드리면 글이 복사돼요. 대화방에 붙여 넣으세요.' }).then(() => { if (S.queue[0] === q) S.ready = true; }); return; }
    mode('end'); const list = S.events.filter(x => spanOf(new Date(x.start)) === 0).sort((a, b) => a.start - b.start); M.focus.to = TODAY; for (const x of list) { const pt = S.pts.get(x.id); if (pt) pt.hot = 1; }
    tell({ words: list.length ? [`오늘은 ${clockE(list[0])}에 `, [`${list.length > 1 ? `${list[0].title} 외 ${list.length - 1}개가` : E.josa(list[0].title, '이', '가')} 있어요.`]] : ['오늘은 ', ['잡힌 약속이 없어요.']], act: '달을 톡 건드리면 닫혀요.' });
  }
  /* 두 번 누르셔도 한 통만 넘어간다. 다음 답장은 눈앞에 뜬 뒤에야 복사하거나 넘길 수 있다 */
  async function send(skip) {
    const my = S.run, q = S.queue[0], t = performance.now(); if (!q || S.mode !== 'morn' || !S.ready || t - S.sent < 600) return; S.sent = t; mode('sent'); if (!skip) { const r = await port.copy(q.text); if (gone || my !== S.run) return; if (!r.ok) { mode('morn'); snd.no(); act.textContent = '복사하지 못했어요. 한 번 더 건드려 주세요.'; return; } }
    S.queue.shift(); void N.queue(() => port.answered({ day: q.day, n: q.n })); if (!skip) { const pt = S.pts.get(q.id), a = pt ? xy(at(pt.row, pt.lon)) : [P.cx, P.cy]; snd.send(); tell({ words: [['복사했어요.']] }); await fly(a, () => [W * .86, -40], 820); await nap(700); } if (!gone && my === S.run) next();
  }
  function tap(v) {
    if (gone || S.turning || S.leaving) return; snd.press(); ripple(v || [0, 0, 1]); if (S.look !== null) { back(); return; }
    ({ idle: () => listen(S.mic ? 'mic' : 'pen') ?? (S.mic || (live(''), pen.focus({ preventScroll: true }))), listen: finish, done: sleep, retry, morn: () => send(), end: shut })[S.mode]?.();
  }

  /* ── 굴리기. 하루가 앞에 올 때마다 그날의 말이 나온다 ── */
  const canRoll = () => /^(?:idle|done|morn|end)$/.test(S.mode);
  function look(r) {
    if (r === S.look) return; const d = dateOf(r), today = !S.page && r === TODAY, past = d < S.today, text = S.diary.get(E.iso(d)), ev = S.events.filter(e => E.same(new Date(e.start), d)).sort((a, b) => a.start - b.start); S.look = r; snd.day(d <= S.today);
    const list = ev.map(e => `${clockE(e)} ${e.title}`).join(', '); tell({ when: today ? '오늘' : `${d.getFullYear() === S.today.getFullYear() ? '' : `${d.getFullYear()}년 `}${E.day(d)}`, words: past || today ? (text || ['적어 둔 말이 ', ['없어요.']]) : ev.length ? [[list]] : ['아직 ', ['비어 있어요.']], act: today && ev.length ? list : '' }, true);
  }
  function roll(to) {
    if (S.turning) return; if (S.look === null) keep = { when: when.textContent, words: [...line.childNodes].map(n => (n.nodeName === 'B' ? [n.textContent] : n.textContent)), act: act.textContent, tag: S.tag, focus: M.focus.to };
    if (to < -.4 && oldest() < E.iso(dateOf(0))) { void turn(1); return; } if (S.page && to > top()) { void turn(-1); return; }
    S.tag = ''; M.on.to = 1; M.guide.to = 1; M.focus.to = clamp(to, 0, S.page ? TODAY - 1 : TODAY + 11); clearTimeout(backId); backId = setTimeout(() => S.look !== null && !S.hand && back(), 9000); look(Math.round(clamp(M.focus.x, 0, S.page ? TODAY - 1 : TODAY + 11)));
  }
  function back() { clearTimeout(backId); S.look = null; M.on.to = 0; M.guide.to = 0; if (S.page) { S.page = 0; paint(); points(true); } if (S.mode === 'idle') { idle(); return; } if (keep) { M.focus.to = keep.focus; S.tag = keep.tag; tell(keep); } }

  /* ── 손 ── */
  const spot = e => { const s = stage.getBoundingClientRect(); return [e.clientX - s.left, e.clientY - s.top]; };
  const nearest = (x, y, r) => { let id = '', best = r; if (!S.page) for (const [k, q] of S.pts) { const v = at(q.row, q.lon); if (v[2] < .15) continue; const p = xy(v), d = Math.hypot(p[0] - x, p[1] - y); if (d < best) { best = d; id = k; } } return id; };
  on(moon, 'pointerdown', e => {
    if (e.button || S.turning) return; e.preventDefault(); if (e.pointerType === 'mouse') pen.focus({ preventScroll: true }); moon.setPointerCapture(e.pointerId); const [x, y] = spot(e), k = pick(x, y);
    down = { x, y, f: M.focus.x, n: k.n, vy: 0, touch: e.pointerType !== 'mouse' }; M.hold.to = 1; M.push.to = 1; P.touch = [...k.n, P.touch[3]];
    const id = /^(?:idle|done)$/.test(S.mode) && S.look === null && nearest(x, y, down.touch ? 34 : 22); if (id) { const q = S.pts.get(id); S.grab = { id, t: performance.now(), n: k.n, tag: S.tag, s: q.s, hot: q.hot, home: rowOf(S.events.find(v => v.id === id)), was: { ...S.events.find(v => v.id === id) } }; S.hand = stage.dataset.hand = 'light'; S.extra = ''; S.tag = id; M.guide.to = 1; q.hot = 1; q.s = 5.4; clearInterval(hintId); snd.day(false); }
  });
  on(stage, 'pointermove', e => {
    const [x, y] = spot(e), k = pick(x, y); if (k.inside || down) P.touch = [...k.n, P.touch[3]]; M.push.to = down ? 1 : k.inside && e.pointerType === 'mouse' ? .5 : 0; M.lx.to = clamp((x - P.cx) / (R0 * 2.4), -1, 1); M.ly.to = clamp((y - P.cy) / (R0 * 2.4), -1, 1);
    if (!down) { near = /^(?:idle|done)$/.test(S.mode) && S.look === null && e.pointerType === 'mouse' ? nearest(x, y, 20) : ''; return; } const dx = x - down.x, dy = y - down.y; if (S.grab) { drag(x, y - (down.touch ? 30 : 0)); return; }
    if (!S.hand && Math.hypot(dx, dy) > 7 && canRoll()) { S.hand = stage.dataset.hand = 'roll'; clearInterval(hintId); }
    if (S.hand === 'roll' && !S.turning) { const raw = down.f - dy / (DAY * R0), f = clamp(raw, -.9, S.page ? TODAY - .1 : TODAY + 11.4); down.vy = lerp(down.vy, f - M.focus.x, .5); M.focus.x = Math.max(-.4, f); M.focus.v = 0; M.yaw.x = dx / R0 * .55; M.yaw.to = M.yaw.x; roll(f); if (S.turning) down.f = M.focus.to + dy / (DAY * R0); }
  });
  function up(e) {
    if (!down) return; const d = down; down = null; M.hold.to = 0; M.push.to = 0; const hand = S.hand, [x, y] = spot(e); S.hand = ''; delete stage.dataset.hand; if (S.grab) { void drop(Math.hypot(x - d.x, y - d.y) < 5); return; }
    if (hand === 'roll') { M.yaw.to = 0; if (!S.turning) roll(clamp(Math.round(M.focus.x + d.vy * 5), 0, S.page ? TODAY - 1 : TODAY + 11)); return; } if (e.type === 'pointerup') tap(d.n);
  }
  /* 달 밖을 눌러도 글은 이 화면에 남는다 */
  on(stage, 'pointerdown', e => { if (e.target.closest?.('button')) return; e.preventDefault(); pen.focus({ preventScroll: true }); });
  on(moon, 'pointerup', up); on(moon, 'pointercancel', up); on(moon, 'click', e => { if (e.detail === 0) tap(); });
  on(moon, 'wheel', e => { if (!canRoll()) return; e.preventDefault(); clearInterval(hintId); roll(M.focus.to + clamp(e.deltaY / 100, -1.5, 1.5)); clearTimeout(wheelId); wheelId = setTimeout(() => S.look !== null && !S.turning && roll(Math.round(M.focus.to)), 160); }, { passive: false });
  function drag(x, y) {
    const g = S.grab, k = pick(x, y), e = S.events.find(v => v.id === g.id); if (!e) return; g.off = Math.hypot(x - P.cx, y - P.cy) > P.R * 1.1; const row = clamp(Math.round(k.row), TODAY, EDGE), m = minOf(k.lon); if (g.off) { g.bad = '놓으면 지워져요'; return; }
    if (row === g.row && m === g.m && g.bad !== '놓으면 지워져요') return; if (row !== g.row || m !== g.m) snd.day(false); g.row = row; g.m = m; e.start = E.atOf(row === g.home ? new Date(g.was.start) : dateOf(row), m);    // 두 주보다 먼 약속은 모두 끝줄에 있다. 줄이 그대로면 날짜도 그대로다
    const end = e.start + e.minutes * 6e4, hit = S.events.find(v => v !== e && e.start < v.start + v.minutes * 6e4 && v.start < end); g.bad = e.start <= Date.now() ? '이미 지난 시각이에요' : hit ? `${E.josa(hit.title, '이', '가')} 있어요` : '';
  }
  /* 약속이 바뀌면 맡긴 답장도 새로 적는다 */
  function renew(id, v = {}) { const mine = [...S.did, ...S.kept].filter(d => d.id === id && d.who); for (const d of mine) Object.assign(d, v); if (mine.length) void N.write(); }
  async function drop(short_) {
    const g = S.grab, e = S.events.find(v => v.id === g.id), q = S.pts.get(g.id); S.grab = null; M.guide.to = 0; if (!e || !q) return; q.s = 4.2; const home = () => { e.start = g.was.start; }, my = S.run, after = () => { const k = told; setTimeout(() => !gone && k === told && my === S.run && S.mode === 'idle' && S.look === null && idle(), 5200); };
    if (short_ && performance.now() - g.t < 380) { home(); q.s = g.s; q.hot = g.hot; S.tag = g.tag; tap(g.n); return; }
    if (g.off) { home(); const r = await N.queue(() => port.drop(g.id)); if (gone) return; if (!r.ok) { snd.no(); return; } snd.no(); refresh(); S.tag = ''; renew(g.id); tell({ words: [`${g.was.title}, `, ['지웠어요.']], act: '이 글을 누르면 되돌려요.' }); S.undo = async () => { S.undo = null; const b = await N.queue(() => port.back(g.id)); if (gone) return; if (!b.ok) { snd.no(); return; } snd.land(1); refresh(); renew(g.id); tell({ words: [`${g.was.title}, `, ['되돌렸어요.']], act: S.mode === 'done' ? OFF : '' }); if (S.mode === 'idle') after(); }; if (S.mode === 'idle') after(); return; }
    if (g.bad || short_ || g.row === undefined) { home(); if (g.bad) snd.no(); if (S.mode === 'idle') { S.run++; idle(true); S.tag = g.id; } return; }
    const r = await N.queue(() => port.put({ id: g.id, start: e.start }, { exact: true })); if (gone) return; if (!r.ok) { home(); refresh(); snd.no(); tell({ words: [r.hit ? `그 시각에는 ${E.josa(r.hit.title, '이', '가')} 있어요. ` : '옮기지 못했어요. ', ['그대로 둘게요.']], act: S.mode === 'done' ? OFF : '' }); if (S.mode === 'idle') after(); return; }
    S.events = port.events(); const n = S.events.find(v => v.id === g.id); snd.land(1); if (n) ripple(at(rowOf(n), lonE(n))); renew(g.id, { asked: null, guess: true });    // 손님이 말한 때가 아니니 아침 답장에서 괜찮으신지 여쭙는다
    tell({ words: [`${g.was.title}, `, [`${E.josa(n ? short(n) : '', '으로', '로')} 옮겼어요.`]], act: S.mode === 'done' ? OFF : '' }); if (S.mode === 'idle') after();
  }

  /* ── 글로 적기. 칸이 따로 없고, 그냥 치면 달에 새겨진다 ── */
  on(pen, 'input', () => {
    if (/^(?:boot|place|write)$/.test(S.mode) || (S.mode === 'listen' && S.src === 'heard')) return; if (S.mode === 'listen' && S.src === 'pen') { live(pen.value.replace(/\n/g, ' ')); return; }
    if (!pen.value.trim() || !/^(?:idle|done|retry|listen)$/.test(S.mode)) { pen.value = ''; return; } if (S.mode === 'retry' && S.lost && !S.lost.late) { S.redo = S.lost.redo ?? null; pen.value = `${S.lost.said} ${pen.value}`; }    // 적지 못한 말에 이어 치신다
    ear?.cancel(); ear = null; port.hush(); listen('pen'); live(pen.value.replace(/\n/g, ' '));
  });
  on(pen, 'compositionend', () => { if (enter) { enter = false; setTimeout(() => S.mode === 'listen' && S.src === 'pen' && finish()); } });
  on(stage, 'keydown', e => {
    e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); if (e.isComposing) return; if (S.look !== null) back(); else if (/^(?:listen|write)$/.test(S.mode)) cancel(); else shut(); return; }
    if (e.isComposing || e.keyCode === 229) { if (e.code === 'Enter' || e.code === 'NumpadEnter') enter = true; return; } if (e.ctrlKey || e.metaKey || e.target.closest?.('.sm-nav')) return;
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && canRoll()) { e.preventDefault(); clearInterval(hintId); roll(Math.round((S.look ?? TODAY) + (e.key === 'ArrowUp' ? -1 : 1))); return; }
    if (e.key === 'Enter' || (e.key === ' ' && !pen.value)) { e.preventDefault(); if (e.repeat) return; const held = pen.value.trim() && (/^(?:boot|place|write|done)$/.test(S.mode) || (S.mode === 'listen' && S.src === 'heard')); if (held) S.go = true; if (held && S.mode === 'done') carry(); else tap(); return; } if (e.key.length === 1 && document.activeElement !== pen) pen.focus({ preventScroll: true });
  });
  on(line, 'click', () => S.undo?.()); on(act, 'click', () => S.undo?.()); on(fixB, 'click', fix); on(skipB, 'click', () => { void send(true); }); on(shutB, 'click', () => shut());

  /* ── 한 장씩 ── */
  /* PC가 바빠 한 장에 30ms를 넘기면 그림을 조금씩 성기게 그린다. 창이 가려져 멈춘 때는 세지 않는다 */
  function ease_(ms) { if (ms > 220) return; slow = lerp(slow, ms, .05); if (slow > 30 && fine > .5) { fine *= .82; slow = 12; gpu?.quality(fine); gpu?.size(W, H); } }
  const glow = [.7, .3, .1];
  function frame(now) {
    if (gone) return; raf = requestAnimationFrame(frame); const ms = last ? now - last : 16, dt = Math.min(.6, ms / 1000); last = now; ease_(ms); for (const w of tweens) { const t = clamp((now - w.t0) / w.ms, 0, 1); w.f(w.ease(t)); if (t >= 1) { tweens.delete(w); w.res(); } }
    for (let left = dt; left > 0; left -= .016) for (const k in M) step(M[k], Math.min(left, .016)); if (S.look !== null && !S.hand && !S.turning) look(Math.round(clamp(M.focus.x, 0, S.page ? TODAY - 1 : TODAY + 11)));
    const bob = Math.sin(now / 2100) * .006 * still; P.R = R0 * M.size.x * (1 - .045 * M.hold.x) * (1 + bob); P.pitch = clamp(Math.PI / 2 - theta(M.focus.x), -.62, .60) - M.ly.x * .07 * still; P.roll = .30 + M.lx.x * .09 * still + Math.sin(now / 5200) * .012 * still; P.touch[3] = M.push.x; P.rip[3] += dt; P.guide = clamp(M.guide.x, 0, 1); P.focus = M.focus.x; P.focusOn = clamp(M.on.x, 0, 1);
    if (S.mode === 'listen' || S.mode === 'write' || (S.mode === 'place' && P.prog < 8)) {
      if (S.mode !== 'place') { S.prog += (S.len - S.prog) * (1 - Math.exp(-dt * 7)); P.spin = P.prog = S.prog; if (S.mode === 'write') P.heat = .62 + .38 * Math.sin(now / 420); }
      const i = Math.floor((NIB + P.spin + P.off) / TAU * WIDE) % WIDE, v = S.row ? (S.row[i] - 128) / 127 : 0; let e = 0; if (S.row) for (let j = -9; j <= 9; j += 3) e = Math.max(e, Math.abs(S.row[(i + j + WIDE) % WIDE] - 128) / 127); if (S.src === 'mic' && S.mode === 'listen') e = Math.max(e * .4, S.level || 0);
      P.nib = [...at(TODAY + AMP * v, NIB), lerp(P.nib[3], .62 + .5 * e + .12 * Math.sin(now / 260), .3)]; snd.scratch(S.mode === 'listen' && S.src !== 'mic' && S.len - S.prog > .004 ? .18 + e * .82 : 0);
    } else if (S.mode !== 'place') { P.spin = M.yaw.x; /* 오늘이 새겨질 자리에 불씨 하나가 숨 쉰다. 여기를 건드리면 된다는 뜻이다 */ const lit = S.mode === 'idle' && S.look === null ? .86 + .14 * Math.sin(now / 900) * still + .2 * M.push.x : 0; P.nib = [...at(TODAY, NIB), lerp(P.nib[3], lit, .06)]; }
    const want = P.day > .02 ? [.42, .62, .66] : moonlight(dateOf(S.look ?? TODAY + PAGE * S.page)); for (let i = 0; i < 3; i++) glow[i] = lerp(glow[i], want[i], 1 - Math.exp(-dt * (P.day > .02 ? 2.2 : 7))); const g = [glow[0] - M.lx.x * .12, glow[1] - M.ly.x * .10, glow[2]], l = Math.hypot(...g); P.light = g.map(x => x / l);
    P.pts = []; if (!S.page) for (const [id, q] of S.pts) { const e = S.events.find(x => x.id === id); if (!e) continue; const off = S.grab?.id === id && S.grab.off; if (S.mode !== 'place') { const k = 1 - Math.exp(-dt * 18); q.row = lerp(q.row, rowOf(e), k); q.lon = lerp(q.lon, lonE(e), k); } P.pts.push({ ...q, s: q.s + (near === id ? 1.4 : 0), a: (off ? .3 : 1) * (q.hot > .5 || near === id || S.look !== null ? 1 : .5) * clamp((M.size.x - .55) * 3, 0, 1) * (P.day > .02 ? 1 : .35 + .65 * P.lit) }); } P.pts.sort((a, b) => b.hot - a.hot);
    label(now); if (!gpu) flat(); if (!document.hidden && (nth++ % 2 === 0 || down || tweens.size || S.mode === 'listen' || S.look !== null || Math.abs(M.size.v) > .01)) gpu?.draw();
  }
  /* 그림 가속이 없는 PC에서는 약속의 빛만 따로 찍는다. 보이지 않는 약속을 모르고 끌어 지우는 일이 없게 한다 */
  function flat() { while (dots.children.length < P.pts.length) dots.append(el('i', '')); [...dots.children].forEach((d, i) => { const q = P.pts[i], v = q && at(q.row, q.lon), p = v && xy(v), show = !!q && v[2] > .1; d.style.opacity = show ? Math.max(.7, q.a) : 0; if (show) d.style.transform = `translate(${p[0]}px,${p[1]}px) scale(${q.s / 3})`; }); }
  function label(now) {
    const id = S.grab?.id || (/^(?:idle|done)$/.test(S.mode) && near) || S.tag, q = S.pts.get(id), e = S.events.find(x => x.id === id), v = q && at(q.row, q.lon); if (!q || !e || v[2] < .1 || P.day > .02 || S.page) { tag.classList.remove('on'); return; }
    const p = xy(v), bad = S.grab?.id === id && S.grab.bad, b = short(e), s = bad || (S.mode === 'done' && !S.grab && id === S.tag && now % 5600 > 2800 ? '밀면 다른 때로 옮겨져요' : S.extra && id === S.tag ? S.extra : e.title);
    if (tag.firstChild.textContent !== b) tag.firstChild.textContent = b; if (tag.lastChild.textContent !== s) tag.lastChild.textContent = s; tag.classList.toggle('no', !!bad); tag.classList.add('on'); const w = tag.offsetWidth, flip = p[0] + 16 + w > W - 14; tag.style.transform = `translate(${flip ? p[0] - w - 16 : p[0] + 16}px,${p[1] + (q.row < TODAY + 2.5 ? 5 : -19)}px)`;    // 오늘 결과 겹치지 않게 내일과 모레의 이름표는 내려 앉힌다
  }

  /* ── 켜고 끄기 ── */
  async function open() {
    fresh(); host.append(stage); pen.focus({ preventScroll: true }); try { gpu = start(sky); } catch { gpu = null; } if (!gpu) stage.dataset.flat = ''; snd.open(sound); const room = new ResizeObserver(() => !gone && size()); room.observe(stage); on(ends.signal, 'abort', () => room.disconnect()); size(); P.prog = -1; mode('boot'); raf = requestAnimationFrame(frame);
    const [r] = await Promise.all([port.open(), document.fonts.ready, tween(700, t => { P.lit = t; })]); if (gone) return; if (!r.ok) { M.size.to = 1; mode('end'); tell({ words: ['달을 불러오지 못했어요. ', ['닫았다가 다시 열어 주세요.']] }); return; }
    S.today = E.from(r.today); S.diary = new Map(r.days); S.events = r.events; S.mic = r.mic; S.queue = r.letters.map(q => ({ ...q })); S.kept = r.tonight ?? []; S.blind = r.agenda === false; paint(); points(true); M.size.to = 1; pen.focus({ preventScroll: true });
    if (S.blind) { S.queue = []; await nap(420); if (gone || S.mode !== 'boot') return; idle(true); clearInterval(hintId); if (!carry()) tell({ words: ['약속을 불러오지 못했어요. ', ['닫았다가 다시 열어 주세요.']], act: '한 말은 그대로 새겨져요.' }); return; }
    if (S.queue.some(q => S.events.some(e => e.id === q.id))) { P.lit = .05; void morning(); return; }
    for (const q of S.queue) void N.queue(() => port.answered({ day: q.day, n: q.n })); S.queue = []; await nap(420); if (!gone && S.mode === 'boot') { idle(!!pen.value.trim()); carry(); }
  }
  /* 적던 것을 다 적은 뒤에 닫는다. 치다 만 글도 그날의 말로 담는다. 적지 못했으면 닫지 않고 한 번 알린다 */
  async function shut() {
    if (gone || S.leaving) return; S.leaving = true; stage.classList.add('bye'); const away = nap(calm ? 120 : 360), mine = S.mode === 'listen' && S.src === 'pen', more = mine ? '' : pen.value.trim(), go = S.go; let text = S.mode === 'listen' && !S.redo ? S.whole || (mine ? S.text.trim() : '') : '', why = '', r = { ok: true };
    if (/^(?:listen|place)$/.test(S.mode)) S.run++;    // 흐르던 차례를 멈춘다. 적는 일은 여기서 한 번만 한다
    if (S.mode === 'write' || (S.mode === 'retry' && S.pcm)) why = '한 말을 아직 받아 적지 못했어요.'; else if (S.mode === 'boot' && more) why = '치신 글을 아직 적지 못했어요.'; else if (S.mode === 'retry' && S.lost) r = await (S.lost.late ? N.write() : N.settle(S.lost.said, S.lost.redo)); else if (text) r = await (S.whole ? N.settle(text) : N.write(text));
    await N.rest(); if (gone) return; if (S.mode === 'place' && S.lost) r = S.lost;
    /* 앞말을 새기는 동안 치신 글도 이어서 적는다. 엔터까지 누르셨으면 약속도 잡는다 */
    if (more && r.ok && S.mode !== 'boot' && (!why || S.warned)) { S.kept = N.letters(); S.before = S.diary.get(E.iso(S.today)) ?? ''; S.did = []; S.lost = null; text = more; r = await (go ? N.settle(more) : N.write(more)); if (gone) return; if (r.ok || r.late) { pen.value = ''; S.go = false; } }
    if (!r.ok) why = '한 말을 적어 두지 못했어요.';
    if (why && !S.warned) { S.leaving = false; stage.classList.remove('bye'); if (!r.ok) fail({ said: text, ...S.lost, ...r }); const note = S.warned = act.textContent = `${why} 그래도 닫으시려면 한 번 더 닫아 주세요.`, k = told; setTimeout(() => !gone && k === told && (act.textContent = note), 260); return; }
    await away; if (gone) return; close(); onClose();
  }
  /* 바로 걷는다. 계정이 바뀌었거나 앱이 꺼질 때는 이것만 불린다 */
  function close() { if (gone) return; gone = true; S.run++; ear?.cancel(); ear = null; port.hush(); port.stop?.(); ends.abort(); cancelAnimationFrame(raf); clearInterval(hintId); clearTimeout(backId); clearTimeout(wheelId); tweens.clear(); snd.close(); gpu?.end(); stage.remove(); }
  return { el: stage, open, close, shut, state: S, act: { tap, roll, live, listen, look, M, P } };
}
