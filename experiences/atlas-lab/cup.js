/* 「한 잔」: 누르고 있으면 우유가 차오르고, 선에서 뗀다. 여덟 잔을 따르는 동안 순간 맞춤 엔진이 잔과 빠르기와 선을 나에게 맞춘다 */
import { GlassView } from './glass-gl.js';
import { ALL, CUP as W, CUT, PACE, PEOPLE, SEVEN, KOREAN } from './words.js';
import { clamp, mix, calm, isWide, density, rise, button, keep, stay, lasting, parts, pause } from './parts.js';

const Flow = globalThis.SynkFlow;
const RATE = [98, 122, 152, 188, 234, 290];                      // 가운데 잔에서 우유 윗면이 오르는 빠르기(판의 점/초)
const TOL = 13;                                                 // 이만큼 안쪽이면 선에 맞은 것(판의 점, 2.4mm쯤)
const MM = 5.45, FALL = .16;                                    // 판의 점 / mm, 줄기가 떨어지는 시간
const AIM = [.62, .74, .50, .68, .80, .56, .72, .62];           // 잔마다 선의 높이
const START = { cup: 2, pace: 2, line: 1 }, KNOB = { content: 'cup', pace: 'pace', support: 'line' }, TOP = { cup: 4, pace: 5, line: 2 }, TURN = [2, 3, 1, 4];
export const SPEC = Flow.defineContent({ id: 'atlas-lab.pour', version: 1, target: .75, scale: .4, items: { levels: [1, 2, 3, 4, 5], weight: 1, start: START.cup }, knobs: [{ id: 'sweep', kind: 'pace', label: '떨어지는 빠르기', values: [1, 2, 3, 4, 5, 6], start: START.pace, weight: 1 }, { id: 'peak', kind: 'support', label: '선', values: ['always', 'half', 'off'], start: START.line, weight: 1 }] });

export async function mountCup(root, shell) {
  const el = parts(root, ['view', 'gap', 'shelf', 'side', 'say', 'bold', 'light', 'sub', 'do', 'who', 'door']), { sound } = shell, spec = await keep(() => fetch('art/cups.json').then(r => r.json()));
  const app = { scene: 'door', i: 0, pours: [], TOL }, view = new GlassView(el.view, spec), loads = new Map(), need = n => { if (!loads.has(n)) loads.set(n, keep(() => view.add(n)).catch(e => { loads.delete(n); throw e; })); return loads.get(n); };
  let run, now = null, gone = null, hurry = null, row = null, want = false, turn = 0, ticket = 0, act = null, mine = null;
  lasting(el.view, async () => { const all = view.revive(), era = view.era; for (const n of all.sort((a, b) => (b === now?.n) - (a === now?.n))) { await stay(() => view.add(n), () => era !== view.era); app.drawn = 0; } });
  let play = {}, seat = {}, box = {}, was = -1;                  // 놀이할 때의 자리, 문 앞에 섰을 때의 자리, 지금 자리

  const scene = name => { app.scene = name; root.dataset.scene = name; }, past = () => app.scene === 'result' || app.scene === 'people';

  /* ── 글 ── */
  const lines = text => box.wide ? text : text.replaceAll('\n', ' ');   // 넓은 화면에서는 두 줄, 휴대폰에서는 한 줄
  function fit(node) { node.style.fontSize = ''; if (!box.wide && app.scene === 'result' && node === el.light) return; const room = box.text, wide = node.scrollWidth; if (wide > room) node.style.fontSize = `calc(var(--big) * ${Math.max(.62, room / wide * .995).toFixed(3)})`; }
  function bold(text, big, move = true) { app.bold = [text, big]; el.say.classList.remove('one'); el.bold.replaceChildren(); if (big) { const em = document.createElement('em'); em.textContent = big; el.bold.append(em, box.wide ? '\n' : ' '); } el.bold.append(lines(text)); fit(el.bold); if (move) { el.light.textContent = '\u00a0'; app.light = ''; rise(el.bold); } }
  function light(text, move = true) { app.light = text; el.light.textContent = lines(text); fit(el.light); if (move) rise(el.light); }
  /* 둘째 잔부터: 바뀐 점은 그대로 남고, 지금 할 일이 굵게 들어온다 */
  function next() { app.bold = [W.now, '']; el.say.classList.add('one'); el.bold.replaceChildren(lines(W.now)); fit(el.bold); if (!calm) el.bold.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay: 260, easing: 'ease-out', fill: 'backwards' }); }
  function again() { const one = el.say.classList.contains('one'); if (app.bold) bold(...app.bold, false); if (app.light) light(app.light, false); el.say.classList.toggle('one', one); }
  function below(sub, buttons = [], side = []) { el.sub.textContent = sub || ''; el.do.replaceChildren(...buttons.map(button)); el.side.replaceChildren(...side.map(button)); }

  /* ── 자리 ── */
  function layout() {
    const w = root.clientWidth, h = root.clientHeight, wide = isWide(w, h), pad = h <= 480 ? clamp(w * .064, 24, 64) : w < 900 ? 40 : 64; root.dataset.wide = wide ? '1' : '0';
    const big = wide ? clamp(Math.min(w * .0385, h * .072), 22, 66) : clamp(w * .0685, 21, 44); root.style.setProperty('--big', `${big}px`);
    if (wide) { const s = h * .000835; play = { w, h, wide, big, pad, x: w / 2, foot: h * .845, s, mirror: 170, text: w / 2 - 292 * s - pad - 22 }; }
    else { const top = Math.round(h - big * 2.36 - 116), foot = top - 60; play = { w, h, wide, big, x: w / 2, foot, top, s: Math.min((foot - 54) / 905, (w - 20) / 640), mirror: 58, text: w - 36 }; }
    /* 문 앞: 글 위에 잔이 선다. 눕힌 휴대폰에서는 글 오른쪽에 선다 */
    const low = wide && h < 560, text = low ? pad + el.door.firstElementChild.offsetWidth + 10 : 0, floor = low ? h - 14 : el.door.offsetTop - (wide ? 6 : 2), s = Math.max(.02, Math.min((floor - (low ? 26 : wide ? 84 : 60)) / (905 + 92), (w / 2 - text - (low ? 10 : wide ? 90 : 20)) / 620));
    seat = { at: low ? (text / (w / 2) + 1) / 2 : .5, foot: floor - 92 * s, s, mirror: 58 };
    view.size(w, h, density(w, h)); was = -1; app.drawn = 0; put(shell.edge()); place(); if (row) line_up();
  }
  /* 문이 열린 만큼 문 앞의 자리에서 놀이할 자리로 옮긴다. 자리가 바뀌었으면 참 */
  function put(edge) {
    if (edge === was) return false; was = edge; const k = clamp((edge - .5) * 2, 0, 1), top = box.top, text = box.text;
    box = { ...play, x: mix(play.w * edge * seat.at, play.x, k), foot: mix(seat.foot, play.foot, k), s: mix(seat.s, play.s, k), mirror: mix(seat.mirror, play.mirror, k), k }; if (past()) Object.assign(box, { top, text }); return true;
  }
  /* 글의 높이: 넓은 화면에서는 흰 선에 맞추고, 마지막 장면에서는 위로 올린다 */
  const lineY = (c, b = box) => b.foot - (spec.foot - view.level(c.n, c.aim)) * b.s;
  function place() {
    if (box.wide && past()) box.text = app.scene === 'result' ? box.w - box.pad * 2 - 600 * play.s - 56 : box.w / 2 - box.pad - 40;
    box.top = box.wide ? app.scene === 'result' ? clamp(box.h * .13, 58, 150) : past() ? clamp(box.h * .115, 58, 128) + box.big * 1.18 : now ? lineY(now, play) : box.h * .45 : play.top; el.say.style.transform = `translateY(${box.top}px)`;
  }

  /* ── 한 잔 ── */
  const speed = n => { const r = view.row(n, now.fill); return (.30 / Math.max(.09, r[5])) ** .6; };       // 좁은 자리는 빨리 찬다
  const span = n => view.level(n, 0) - view.level(n, 1), radius = pace => 6.2 + pace * 1.9, topY = () => spec.foot - box.foot / box.s - 40;
  const fresh = (at, aim) => ({ n: at.cup + 1, at: { ...at }, aim, fill: 0, base: 0, bob: 0, kick: 0, still: 9, pouring: false, tail: -1e4, head: -1e4, show: 1 });
  function open(quiet) { if (now.done || now.pouring) return; now.pouring = true; now.head = topY(); now.tail = -1e4; now.time = 0; if (!quiet) sound.pour(now.at.pace / 5); }
  function close() { if (!now.pouring) return; now.pouring = false; now.tail = topY(); now.still = 0; now.kick = 3; now.fill = Math.min(1, now.fill + RATE[now.at.pace] * speed(now.n) * .022 / span(now.n)); sound.stop(); }
  function flow(dt) {
    const y = view.level(now.n, now.fill), g = (y - topY()) / FALL * dt; now.time = (now.time || 0) + dt;
    if (now.pouring) { if (now.head < y) now.head += g; else { now.fill = Math.min(1, now.fill + RATE[now.at.pace] * speed(now.n) * dt / span(now.n)); sound.fill(now.fill); now.bob = calm ? 0 : .9 * Math.sin(now.time * 31) + .6 * Math.sin(now.time * 47); if (now.fill >= 1) return 'full'; } }
    else { if (now.tail > -1e4 && now.tail < y + 40) now.tail += g; else if (now.tail > -1e4) { now.tail = now.head = -1e4; } now.still += dt; now.bob = calm ? 0 : now.kick * Math.exp(-now.still / .2) * Math.cos(now.still * 21); }
    const part = now.fill / now.aim, hide = now.at.line === 0 ? 1 : now.at.line === 1 ? 1 - clamp((part - .42) / .16, 0, 1) : now.pouring || now.fill > 0 ? 1 - clamp(part / .1, 0, 1) : 1; now.show += ((now.judged ? 1 : hide) - now.show) * Math.min(1, dt * 14);
    return '';
  }
  function paint(c, dx, t) {
    const live = c.pouring || c.tail > -1e4, roof = !box.wide && box.k < 1 ? spec.foot - (box.foot - mix(46, -100, box.k)) / box.s : -1e4;       // 휴대폰의 문 앞에서는 줄기가 로고 아래 어둠에서 스며 나온다
    view.draw(c.n, { x: box.x + dx, foot: box.foot, s: box.s, fill: c.fill, bob: c.bob, seed: Math.floor(t * 24), line: { at: c.aim, alpha: c.show }, mirror: box.mirror, pour: live ? { r: radius(c.at.pace), tail: Math.max(roof, c.pouring ? -1e4 : c.tail), head: c.pouring ? c.head : 1e4, time: c.time, fade: roof > -1e4 ? 100 / box.s : 0 } : null });
  }
  /* 지난 잔은 왼쪽으로, 새 잔은 오른쪽에서 */
  function swap(fill) { gone = calm || !now ? null : { c: now, t: 0 }; now = fill; now.slide = gone ? 0 : 1; }

  /* ── 판정 ── */
  const wait = ms => new Promise(done => { const id = setTimeout(done, hurry?.on ? Math.min(ms, 40) : ms); if (hurry) hurry.go = () => { hurry.on = true; clearTimeout(id); done(); }; });
  function reaction(change, hit) { if (!change) return hit ? W.keepHit : W.keepMiss; const up = change.direction > 0; return change.kind === 'content' ? up ? W.narrower : W.wider : change.kind === 'pace' ? up ? W.faster : W.slower : up ? W.lineLess : W.lineMore; }
  async function judge() {
    if (now.done) return; now.done = true; scene('look'); const mark = ticket, left = () => mark !== ticket; hurry = { on: false, since: performance.now() }; await wait(170); if (left()) return;
    const gap = view.level(now.n, now.aim) - view.level(now.n, now.fill), hit = Math.abs(gap) <= TOL, over = gap > 0, at = run.settings(), twice = hit && app.pours.at(-1)?.hit; now.judged = true;   // 위로 넘치면 +
    app.pours.push({ n: now.n, at: { ...now.at }, aim: now.aim, fill: now.fill, hit, gap });
    const out = run.observe({ outcome: hit ? 'success' : (over || now.at.cup === 0) && now.at.pace > 0 ? 'timeout' : 'fail', pressure: .55, level: at.level, assisted: false, latencyMs: Math.round((now.time || 0) * 1000) });
    bold(hit ? twice ? W.hitAgain : W.hit : over ? W.over : W.under, hit ? '' : `${Math.max(1, Math.round(Math.abs(gap) / MM))}mm`); if (hit) sound.ring(); else bracket(); navigator.vibrate?.(hit ? 14 : 8);
    const li = el.shelf.children[app.i]; li.className = 'done'; li.innerHTML = icon(now.n, now.fill);
    await wait(620); if (left()) return; light(reaction(out.change, hit)); if (out.change) { const k = KNOB[out.change.kind]; app.at[k] = clamp(app.at[k] + out.change.direction, 0, TOP[k]); }
    await wait(1000); if (left()) return; if (app.i + 1 < AIM.length) await stay(() => need(app.at.cup + 1), left); if (left()) return;
    el.gap.style.opacity = 0; hurry = null; app.i += 1; if (app.i >= AIM.length) return results(); swap(fresh(app.at, AIM[app.i])); next(); place(); shelf(); scene('aim');
  }
  /* 흰 선과 멈춘 자리 사이를 재고, 컴퓨터에서는 숫자까지 잇는다 */
  function bracket() {
    const n = now.n, a = lineY(now), b = box.foot - (spec.foot - view.level(n, now.fill)) * box.s, right = box.x - (Math.max(view.row(n, now.fill)[4], view.row(n, now.aim)[4]) + 8) * box.s, left = box.wide ? Math.min(el.bold.querySelector('em').getBoundingClientRect().right + 30, right - 40) : right - 14;
    Object.assign(el.gap.style, { left: `${left}px`, top: `${Math.min(a, b) - .75}px`, width: `${right - left}px`, height: `${Math.abs(a - b) + 1.5}px`, opacity: 1 });
  }
  /* 위쪽의 작은 잔 여덟: 따른 잔은 따른 만큼 차 있고, 남은 잔은 빈 채로 흐리게 기다린다 */
  function shelf() { [...el.shelf.children].forEach((li, j) => { if (j < app.i) return; li.className = j === app.i ? 'now' : ''; li.innerHTML = icon(now.n, 0); }); }
  function icon(n, fill) {
    const k = .0312, cx = 11, at = (f, col) => [view.row(n, f)[col] * k, (view.level(n, f) - 97) * k], loop = side => { const all = [...side.map(([x, y]) => [cx - x, y]), ...[...side].reverse().map(([x, y]) => [cx + x, y])]; return `M${all.map(q => q.map(v => v.toFixed(2)).join(' ')).join('L')}`; };
    const steps = (from, col) => Array.from({ length: 9 }, (_, i) => at(from * (1 - i / 8), col)), glass = [...steps(1, 4), [at(0, 4)[0], 900 * k]];
    return `<svg viewBox="0 -1 22 30" aria-hidden="true"><path class="milk" d="${loop(steps(fill, 3))}Z"/><path class="glass" d="${loop(glass)}"/></svg>`;
  }

  /* ── 문 앞: 스스로 선까지 따라 보인다. 흰 선은 제자리에 있고 잔만 바뀐다 ── */
  function aimAt(n) { const y = view.level(START.cup + 1, AIM[0]); let a = 0, b = 1; for (let i = 0; i < 22; i += 1) { const m = (a + b) / 2; if (view.level(n, m) > y) a = m; else b = m; } return a; }
  const stand = cup => fresh({ cup, pace: mine ? mine.pace : START.pace, line: 0 }, aimAt(cup + 1));
  function show() {
    if (!now || calm) return Promise.resolve();
    if (now.fill > 0) { const to = TURN.map((_, i) => (turn + 1 + i) % TURN.length).find(i => view.cups.has(TURN[i] + 1)); turn = to ?? turn; swap(stand(mine ? mine.cup : to === undefined ? now.n - 1 : TURN[to])); }        // 그림 판을 되찾는 사이면 보이던 잔을 그대로 쓴다
    return new Promise(done => { act = { rest: now.slide < 1 ? .95 : .45, done }; });
  }
  function perform(dt) {
    if (!act) return; if (!act.on) { act.rest -= dt; if (act.rest <= 0) { act.on = true; open(true); } }
    else if (now.fill >= now.aim) { now.fill = now.aim; now.pouring = false; now.tail = topY(); now.still = 0; now.kick = 3; const { done } = act; act = null; done(); }
  }

  /* ── 나란히 놓기 ── */
  function results() { scene('result'); now = null; mine = { ...app.at }; shell.finish('cup'); kept(); el.who.replaceChildren(); layout(); report(); need(START.cup + 1); }
  /* 여덟 잔 가운데 마지막이 지금 내 잔이다 */
  function kept() { row = app.pours.map((p, j) => ({ n: p.n, fill: p.fill, aim: p.aim, mine: j === AIM.length - 1, in: calm ? 9 : j === AIM.length - 1 ? 0 : -.3 - j * .07 })); }
  function report() { bold(shell.both() ? ALL.bothBold : W.endBold); light(W.endLight); below('', [[ALL.korean, KOREAN, 'main'], [W.others, people, 'more']], [[W.again, () => begin()], [shell.both() ? CUT.again : W.other, () => shell.go('cut')]]); }
  function people() {
    scene('people'); const all = [{ name: W.me, at: app.at }, ...Object.entries(SEVEN).map(([id, [cup, pace, line]]) => ({ name: `${PEOPLE[id]} 사람`, at: { cup, pace, line } }))]; row = all.map((p, j) => ({ name: p.name, n: p.at.cup + 1, fill: 0, aim: .62, to: .62, pace: p.at.pace, in: calm ? 9 : -j * .05 }));
    layout(); bold(W.othersBold); light(W.othersLight); below(W.othersNote, [], [[W.mine, () => { kept(); el.who.replaceChildren(); scene('result'); layout(); report(); }]]);
    el.who.replaceChildren(...all.map((p, j) => { const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span'); b.textContent = p.name; s.textContent = PACE[p.at.pace]; li.append(b, s); rise(li, 300 + j * 40); return li; })); layout();
  }
  function line_up() {
    if (app.scene === 'result') {
      const { w, h, wide } = box, low = h < 480, left = wide ? box.pad : 20, my = row.at(-1), tall = spec.foot - spec.cups[my.n - 1].lip + 40, tiny = (w - 40) / 7 / 640, roof = box.top - 34 - 905 * tiny - 46, s = wide ? box.s : Math.min((roof - 62) / tall, (w - 56) / (2 * (Math.max(...spec.cups[my.n - 1].rows.map(r => r[4])) + 48))), x = wide ? w - left - 300 * s : w / 2, foot = wide ? box.foot : 60 + (roof - 60 + tall * s) / 2, end = wide ? x - 300 * s - clamp(w * .035, 20, 56) : w - left, cell = (end - left) / 7, small = wide ? Math.min(cell / 640, low ? .12 : 1) : tiny;
      row.forEach((c, j) => { if (c.mine) Object.assign(c, { x, s, foot, from: box.x, bright: 1, tick: 44, mirror: wide ? 170 : 58 }); else Object.assign(c, { x: left + cell * (j + .5), s: small, foot: wide ? foot : box.top - 34, bright: .86, tick: 0, mirror: 150 }); }); return;
    }
    const cols = box.wide ? 8 : 4, rows = 8 / cols, pad = box.wide ? clamp(box.w * .036, 14, 60) : 4, cell = (box.w - pad * 2) / cols, under = 96;
    const top = box.wide ? box.top + box.big * 1.18 + 16 : 54, end = box.wide ? box.h - clamp(box.h * .06, 6, 60) : box.top - 14, each = (end - top) / rows, low = box.h < 480, type = low ? clamp(cell * .134, 10.5, 17) : clamp(cell * .15, 12, 18), label = type * (low ? 2.75 : 4.1) + 8;
    const s = Math.min(cell / 640, (each - label) / (905 + under)), spare = box.wide ? 0 : (each - label - (905 + under) * s) / 2; el.who.style.fontSize = `${type}px`;
    row.forEach((c, j) => { const r = Math.floor(j / cols); c.x = pad + cell * (j % cols + .5); c.s = s; c.foot = top + each * (r + 1) - spare - label - under * s; c.sky = spec.foot - (c.foot - top - each * r - (r ? 6 : box.wide && box.h < 480 ? 28 : 0)) / s; });
    [...el.who.children].forEach((li, j) => { li.firstChild.textContent = low ? row[j].name.replace('\n', ' ').replace(' 사람', '') : row[j].name; li.style.left = `${row[j].x}px`; li.style.top = `${row[j].foot + under * s + 8}px`; });
  }
  function parade(dt, t) {
    for (const c of row) {
      c.in = (c.in ?? 9) + dt; const e = clamp(c.in / (c.mine ? .85 : .6), 0, 1), k = 1 - (1 - e) ** 3; if (e <= 0 && !c.mine) continue; if (c.to && c.in > .45) c.fill = Math.min(c.to, c.fill + RATE[c.pace] / 520 * dt);
      const pouring = c.to && c.in > .45 && c.fill < c.to; view.draw(c.n, { x: c.mine ? c.from + (c.x - c.from) * k : c.x + (1 - k) * box.w * .06, foot: c.foot, s: c.s, fill: c.fill, dim: (c.mine ? 1 : k) * (c.bright ?? 1), line: { at: c.aim, alpha: c.mine ? 1 : k, tick: c.tick ?? 16 }, seed: 0, mirror: c.mirror ?? 70, pour: pouring ? { r: radius(c.pace), tail: Math.max(c.sky, spec.foot - 1350), head: 1e4, time: t, fade: 260 } : null });
    }
  }

  /* ── 돌리기 ── */
  function frame(dt, t, edge) {
    const moved = put(edge); if (row && past()) { view.clear(); return parade(dt, t); } if (!now) return; if (!view.has(now.n)) return view.clear();      // 그림 판을 되찾는 동안에는 우유도 멈춘다
    if (app.scene === 'door' && !act && !moved && !gone && (now.slide ?? 1) >= 1 && now.still > 1.4 && app.drawn > 2) return; app.drawn += 1;      // 문 앞에서 쉬는 동안에는 그리지 않는다. 한 번만 그린 그림을 내보이지 않는 브라우저가 있어 세 번은 그린다
    view.clear(); if (app.scene === 'door') perform(dt); if (want && app.scene === 'aim' && (now.slide ?? 1) > .82) { want = false; open(); } if (flow(dt) === 'full') { close(); if (app.scene === 'aim') judge(); }
    const go = x => 1 - (1 - x) ** 3, D = Math.min(box.w - box.x, box.w * .5) + 330 * box.s;
    if (gone) { gone.t += dt / .62; if (gone.t >= 1) gone = null; else paint(gone.c, -go(gone.t) * (box.x + 330 * box.s) * 1.05, t); }
    if (now.slide < 1) { const before = now.slide; now.slide = Math.min(1, now.slide + dt / .62); if (before < .55 && now.slide >= .55 && app.scene !== 'door') sound.set(); } paint(now, (1 - go(now.slide ?? 1)) * D, t);
  }

  /* ── 시작과 누르기 ── */
  function begin(pour = false) {
    ticket += 1; act = null; hurry = null; const from = app.scene === 'door';
    run = Flow.start({ spec: SPEC, now: new Date().toISOString() }); app.run = run; app.at = { ...START }; app.i = 0; app.pours = []; row = null; el.who.replaceChildren(); el.gap.style.opacity = 0; el.shelf.replaceChildren(...AIM.map(() => document.createElement('li')));
    const first = fresh(app.at, AIM[0]), same = from && now?.n === first.n && (now.slide ?? 1) >= 1 && !gone; if (same && now.fill < AIM[0] * .5) { first.fill = first.base = now.fill; now = first; } else if (from) swap(first); else { gone = null; now = first; }
    shelf(); below(''); scene('aim'); layout(); bold(W.first, '', false); light(W.how, false); want = pour;
    if (from && !calm) el.say.animate([{ opacity: 0 }, { opacity: 0, offset: .45 }, { opacity: 1 }], { duration: 820, easing: 'ease-out' });
  }
  function press() { if (app.scene === 'aim') { if ((now.slide ?? 1) > .5) open(); else want = true; } else if (app.scene === 'look' && hurry && performance.now() - hurry.since > 600) hurry.go?.(); }
  /* 톡 건드리기만 했거나 문이 열리는 사이에 뗐으면 판정하지 않고 이어서 따르게 둔다. base는 내가 따르기 전부터 차 있던 만큼 */
  function release() { want = false; if (app.scene !== 'aim' || !now?.pouring) return; close(); if (box.k < 1) now.base = now.fill; else if (now.fill - now.base > now.aim * .12) judge(); }
  /* 첫 화면으로: 따르던 잔을 치우고, 다 해 봤으면 내 잔이 문 앞에 선다 */
  function leave() {
    ticket += 1; want = false; sound.stop(true); hurry = null; row = null; gone = null; act = null; el.who.replaceChildren(); el.gap.style.opacity = 0; below(''); scene('door'); now = stand(mine ? mine.cup : START.cup); now.fill = now.aim; layout(); need(now.n).then(() => { app.drawn = 0; }, () => {});
    if (!calm) el.view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
  }

  Object.assign(app, { view, now: () => now, box: () => box, mine: () => mine });
  await need(START.cup + 1); now = stand(START.cup); if (calm) now.fill = now.aim; layout(); root.classList.add('ready');
  return {
    app, layout() { layout(); again(); if (Number(el.gap.style.opacity)) bracket(); }, frame, show, press, release, leave,
    enter(pour) { begin(pour); (async () => { const mark = ticket, gone = () => mark !== ticket && app.scene === 'door'; await pause(950); for (const n of [2, 4, 1, 5]) { await stay(() => need(n), gone); if (gone()) return; } app.loaded = true; })(); },
    /* 문 앞에서 보여 줄 다른 잔을 한가할 때 올린다 */
    extra: () => need(4).then(() => need(2)),
    /* 다른 놀이가 화면을 채우면 문 앞의 잔만 남기고 내려놓는다. 따르던 시범은 다 따른 채로 멈춘다 */
    rest() { if (act) { act = null; gone = null; Object.assign(now, { fill: now.aim, pouring: false, tail: -1e4, head: -1e4, still: 9, slide: 1 }); app.drawn = 0; } for (const n of [...view.cups.keys()]) if (![now?.n, mine && mine.cup + 1, START.cup + 1].includes(n)) { view.drop(n); loads.delete(n); } },
  };
}
