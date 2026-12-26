// 손가락으로 경주를 한 바퀴 달린다. 손과 눈과 판정은 빌려 온 phone.mjs가 주고, 여기에는 무엇을 누르고 무엇을 볼지만 있다.
// 말을 알아들은 사람처럼, 길잡이가 말한 쪽으로 손가락을 끌어 놓고 있는다. 어느 쪽인지는 쪽의 길 자료에서 읽는다.
export function STEPS({ MODE, SLOW, IOS, hand, js, state, time, since, heard, until, sleep, log, check, unsure, note, shot, still, calm, tap, press, drag, at, toDevice, enter, turn, fits, calibrate, left }) {
  // 가상 안드로이드는 그림 장치가 없어 한 장에 0.2초에서 4초가 든다. 첫 화면과 첫 말은 제 곱기로 보고, 달려 보는 갈래는 그림만 작게 그려(light) 손길과 소리와 끝 장면까지 간다
  const LIGHT = MODE === 'android' ? '&light' : '', GO = 45000 * SLOW, Q = { hangul: 'lang=ko&deck=hangul-w8&seed=1', level: 'lang=mn&skin=level&deck=level-u13&seed=1' }, wait = (ms) => sleep(ms * Math.sqrt(SLOW)), HUD = ':is(.r-hud, .l-hud)';
  const look = () => js(`(() => { const r = window.rally; if (!r) return null; const g = r.g, p = g.lap.parts[g.ask], q = g.lap.parts.find((x) => x.kind === 'turn' && g.s > x.s0 && g.s < x.s1 - 6); return { phase: r.phase, s: Math.round(g.s), v: Math.round(g.v), t: Math.round(g.t * 10) / 10, end: Math.round(g.lap.length), ask: g.ask, n: g.lap.parts.length, call: g.talk ? g.talk.call.index : -1, still: Boolean(g.talk?.still), part: p ? { i: p.index, kind: p.kind, dir: p.dir, n: p.n, s0: Math.round(p.s0), gate: p.gate ?? 0, call: p.call } : null, turn: q ? { dir: q.dir, n: q.n } : null, lit: g.result.map((x) => Math.round(x.level * 10) / 10), menu: !r.hud.menu.hidden, sharp: Math.round(r.sharp * 100) / 100, wake: document.querySelector(':is(.r-wake, .l-wake)')?.hidden === false, sound: Boolean(r.sound), voice: Boolean(r.data), done: Boolean(document.querySelector('[data-done="1"]')) }; })()`);
  const running = (s) => s.audio.some(([a]) => a === 'running'), sees = (ok, ms = 8000 * SLOW, gap = 90) => until(async () => { const v = await look(); return v && await ok(v) ? v : null; }, ms, gap), mid = async (x = .5, y = .62) => { const { win: [w, h] } = await state(); return [w * x, h * y]; };
  /** 그리는 빠르기. 두 장 사이의 가운데값(ms)과 90ms를 넘긴 장의 수 */
  const pace = (ms = 2000) => js(`new Promise((ok) => { const g = []; let was = performance.now(); const from = was, go = (t) => { g.push(t - was); was = t; if (t - from < ${ms}) requestAnimationFrame(go); else { g.shift(); g.sort((a, b) => a - b); ok({ 장: g.length, 가운데: Math.round(g[g.length >> 1] * 10) / 10, 늦은장: g.filter((x) => x > 90).length }); } }; requestAnimationFrame(go); })`, { ms: ms + 12000 }).catch(() => null);
  const open = async (skin, more = '') => { const s = await enter(`?${Q[skin]}${more}`, { clear: true }); if (!s) return null; const v = await sees((x) => x.phase === 'ready', GO); if (!v) unsure('첫 화면이 안 섬', await look()); return v && s; };
  /** 첫 화면을 톡 눌러 떠난다 */
  const leave = async (skin, more = LIGHT) => { const s = await open(skin, more); if (!s) return null; await until(() => js('Boolean(window.rally.data)'), 30000 * SLOW, 200); await tap(await mid(), '출발'); const v = await sees((x) => x.phase === 'run', GO); if (!v) unsure('떠나지 않음', await look()); return v && s; };
  /** 말한 쪽으로 끄는 손길 하나. 커브 안에서는 그 커브만큼 */
  const NEED = [0, .95, .66, .36], way = (v) => { const p = v.part, q = v.turn; if (q) return [q.dir * (NEED[q.n] ?? .7), 0]; if (!p || v.call < p.call) return null; if (p.kind === 'slow') return [0, 1]; if (p.kind === 'fast') return [0, -1]; if (p.kind === 'after') return v.s > p.gate - 3 ? [p.dir * .8, 0] : null; if (p.kind === 'fork') return [p.dir * .8, 0]; return [p.dir * (NEED[p.n] ?? .7), 0]; };
  /** 결승까지 달린다. 답: 끝 장면의 모습. stop이 참이면 거기서 그친다 */
  const lap = async ({ limit = MODE === 'dry' ? 300000 : 1500000, stop = () => false, shots = [] } = {}) => {
    const from = Date.now(), { win: [w, h] } = await state(), R = Math.max(74, Math.min(150, Math.min(w, h) * .26)), todo = [...shots]; let last = '', drags = 0, stuck = 0, was = -1;
    while (Date.now() - from < limit && left() > 90000) {
      const v = await look().catch(() => null); if (!v) { await sleep(300); continue; } if (v.phase === 'end' || stop(v)) return { ...v, drags }; if (v.menu) { note('저절로 쉬고 있어 이어 달림', v); await tapOn(`${HUD} .main`); await sleep(500); continue; }
      stuck = v.s === was ? stuck + 1 : 0; was = v.s; if (stuck > 60) { unsure('차가 나아가지 않음', v); return null; } if (todo.length && v.s > todo[0][0]) await shot(todo.shift()[1]);
      const d = way(v), key = d ? `${v.part?.i} ${v.turn ? 'in' : ''}` : ''; if (!d || (!v.turn && key === last && v.lit[v.part?.i] > .3)) { await sleep(60); continue; }
      last = key; const a = [w * .5, h * (d[1] < 0 ? .8 : .66)], b = [a[0] + d[0] * R, a[1] + d[1] * R]; drags += 1; await drag(a, b, { ms: 160, stay: v.turn ? .5 : 1 });
    } unsure('시간 안에 못 들어옴', await look().catch(() => null)); return null;
  };
  const tapOn = async (sel, i = 0) => { const p = await until(() => at(sel, i), 6000 * SLOW, 120); if (!p) { unsure(`누를 것이 없음 ${sel}`); return null; } return tap([p[0], p[1]], sel); }, sayOf = async () => { const s = await state(); return { 장치: s.audio, 잠든채건소리: s.asleep }; };
  const PAUSE = ':is(.r-pause, .l-pause)', cars = (skin) => (skin === 'level' ? '흑백' : '펠트');

  const first = (skin) => async () => {
    if (!await open(skin)) return; await sleep(1200); await still(`${cars(skin)} 첫 화면`); note('첫 화면의 빠르기', await pace()); const born = (await state()).born, t = await time(); await until(() => js('Boolean(window.rally.data)'), 30000 * SLOW, 200);
    await tap(await mid(), '출발'); check(await until(async () => running(await state()), 3000 * SLOW), '톡 누르면 소리가 열린다', await sayOf()); const v = await sees((x) => x.phase === 'run', GO); check(v, '톡 누르면 떠난다', v ?? await look()); const h = await heard(t, 6000 * SLOW); check(h[1] > .01, '소리가 난다', h);
    await sees((x) => x.call >= 0, 12000 * SLOW); await sleep(900); await shot(`${cars(skin)} 첫 말`); check(!(await look()).wake, '소리가 열렸으면 「톡 치면 소리가 나요」가 없다'); note('달릴 때의 빠르기', { ...await pace(), 곱기: (await look()).sharp }); await calm(t, born, '첫 손길');
  };
  const locked = (skin, how) => async () => {
    if (!await open(skin, LIGHT)) return; await until(() => js('Boolean(window.rally.data)'), 30000 * SLOW, 200); if (how === '꾹 눌러') await press(await mid(), 1.3); else await drag(await mid(.3), await mid(.75), { ms: 420 }); const v = await sees((x) => x.phase === 'run', GO); check(v, `${how} 떠난다`, v ?? await look()); await wait(1600); const s = await state(), on = running(s), l = await look(); note(`${how} 떠난 뒤`, { 소리: on, 안내: l.wake }); check(on !== l.wake, '소리가 잠겼을 때만 「톡 치면 소리가 나요」가 뜬다', { 소리: on, 안내: l.wake }); await shot(`${cars(skin)} ${how} 떠남`);
    const t = await time(); await tap(await mid(.5, .7), '톡'); check(await until(async () => running(await state()), 3000 * SLOW), '톡 한 번에 소리가 열린다', await sayOf()); const h = await heard(t, 6000 * SLOW); check(h[1] > .01, '소리가 난다', h); check(await sees((x) => !x.wake, 3000 * SLOW), '안내가 사라진다'); await shot(`${cars(skin)} 톡 친 뒤`);
  };
  const whole = (skin) => async () => {
    const born = (await leave(skin))?.born; if (!born) return; const t = await time(), end = (await look()).end, v = await lap({ shots: [[end * .3, `${cars(skin)} 셋에 하나`], [end * .55, `${cars(skin)} 가운데`], [end * .8, `${cars(skin)} 다 와 감`]] }); if (!v) { await shot('못 들어옴'); return; }
    const lit = v.lit.filter((x) => x > .3).length; check(lit >= v.lit.length * .7, `손가락으로 끈 대로 길에 불이 켜진다`, { 켠말: `${lit}/${v.lit.length}`, 끈횟수: v.drags, 곱기: v.sharp }); await calm(t, born, '한 바퀴'); await sleep(900); await shot(`${cars(skin)} 들어옴`); const d = await sees((x) => x.done, 40000 * SLOW); check(d, '지도가 다 떠오른다', d ? '' : await look()); await still(`${cars(skin)} 지도`);
    const pins = await js(`[...document.querySelectorAll('.r-pin, .l-pin')].map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]; })`); if (pins.length) { const t1 = await time(), p = pins[Math.min(1, pins.length - 1)]; await tap(p, '등'); await sleep(900); const h = await heard(t1, 5000 * SLOW); check(h[1] > .01, '지도의 등을 누르면 그 말이 들린다', h); await still(`${cars(skin)} 등을 누름`); } else unsure('지도에 누를 등이 없음');
    const again = await at(':is(.r-again, .l-again)'); if (!again) { unsure('「한 번 더」가 없음'); return; } await press([again[0], again[1]], 1); check(await sees((x) => x.phase === 'go' || x.phase === 'run', 9000 * SLOW), '「한 번 더」를 꾹 눌러도 다시 떠난다', await look()); await sleep(1500); await shot(`${cars(skin)} 한 번 더`);
  };
  let gone = 0;          // 가상 기기의 바탕 화면은 처음 뜰 때 몇 초가 걸린다. 그 전에 돌아오면 앱이 가려진 적이 없는 것이 된다
  const rest = (skin) => async () => {
    if (!await leave(skin)) return; await sees((x) => x.call >= 0, 12000 * SLOW); const p = await at(PAUSE); if (!p) { unsure('쉬기 단추가 없음'); return; }
    await drag(await mid(.3), await mid(.7), { ms: 110 }); await tap([p[0], p[1]], '쉬기'); check(await sees((x) => x.menu, 3000 * SLOW), '쓸고 난 바로 뒤에 눌러도 쉰다', await look()); await sleep(500); await still(`${cars(skin)} 쉬기`); const s0 = (await look()).s; await sleep(1200); check((await look()).s === s0, '쉬는 동안 차가 서 있다');
    await tapOn(`${HUD} .main`); check(await sees((x) => !x.menu, 3000 * SLOW), '이어 달린다'); check(await until(async () => running(await state()), 3000 * SLOW), '이어 달리면 소리가 돌아온다', await sayOf());
    if (hand.away) { await hand.away(gone++ ? 2500 : 12000); const v = await sees((x) => x.menu, 15000 * SLOW); check(v, '다른 앱에 다녀오면 쉬고 있다', v ? '' : await look()); await shot(`${cars(skin)} 다녀온 뒤`); const t = await time(); await tapOn(`${HUD} .main`); const h = await heard(t, 6000 * SLOW); check(h[1] > .01, '다녀와서 이어 달리면 소리가 난다', { h, ...await sayOf() }); }
    if (hand.lock) { await hand.lock(2500); await sleep(1500); const v = await sees((x) => x.menu, 15000 * SLOW); check(v, '화면을 껐다 켜면 쉬고 있다', v ? '' : await look()); const t = await time(); await tapOn(`${HUD} .main`); const h = await heard(t, 6000 * SLOW); check(h[1] > .01, '껐다 켜고 이어 달리면 소리가 난다', { h, ...await sayOf() }); }
  };
  const wide = (skin) => async () => {
    if (!await leave(skin)) return; await sees((x) => x.call >= 0, 12000 * SLOW); await turn('wide'); await sleep(1500); const s = await state(), c = await js(`(() => { const c = document.querySelector('canvas'), b = c.getBoundingClientRect(); return { 자리: [b.x, b.y, b.width, b.height].map(Math.round), 그림: [c.width, c.height], 창: [innerWidth, innerHeight] }; })()`); check(Math.abs(c.자리[2] - s.win[0]) < 2 && Math.abs(c.자리[3] - s.win[1]) < 2, '눕히면 그림이 창을 채운다', c); await still(`${cars(skin)} 눕힘`);
    if (!fits.wide && MODE !== 'dry') await calibrate('wide', [[s.win[0] * .5 * (MODE === 'android' ? 2 : 1), s.win[1] * .7 * (MODE === 'android' ? 2 : 1)]]); const v = await lap({ limit: 60000 * SLOW, stop: (x) => x.lit.filter((l) => l > .3).length >= 2 }); check(v && v.lit.filter((l) => l > .3).length >= 2, '눕히고도 끌면 불이 켜진다', v && { 켠말: v.lit.filter((l) => l > .3).length, 자리: v.s }); await turn('tall'); await sleep(1200); await still(`${cars(skin)} 다시 세움`);
  };
  const rim = (skin) => async () => { // 왼쪽 끝에서 끌면 아이폰은 앞 쪽으로 돌아간다. 달리는 동안에는 손놀림이고, 첫 화면에서는 뒤로 간다
    if (!hand.edge) { note('이 기기에서는 끝에서 밀 수 없음'); return; } if (!await leave(skin)) return; await sees((x) => x.call >= 0, 12000 * SLOW); const { win } = await state(); for (let i = 0; i < 2; i += 1) { await hand.edge(win[1] * .6); await sleep(1500); } const s = await state(); if (MODE === 'dry') { note('흉내의 끝밀기는 늘 뒤로 간다', s.url); return; } check(s.url.startsWith('/synk-rally/'), '달리는 동안 왼쪽 끝에서 끌어도 쪽을 떠나지 않는다', { url: s.url, 손길: (await since(0, /^(pointer|touch)/)).slice(-6) }); await shot('왼쪽 끝에서 끈 뒤');
  };
  return [['흑백첫손', first('level')], ['펠트첫손', first('hangul')], ['흑백꾹', locked('level', '꾹 눌러')], ['펠트밀기', locked('hangul', '밀어서')], ['펠트쉬기', rest('hangul')], ['흑백쉬기', rest('level')], ['펠트눕히기', wide('hangul')], ['흑백눕히기', wide('level')], ['끝밀기', rim('hangul')], ['펠트완주', whole('hangul')], ['흑백완주', whole('level')]];
}
