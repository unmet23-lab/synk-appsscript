// 휴대폰 안의 앱들. 앱은 제 칸(cells)만 보고 그린다. 어느 앱에서 온 값인지, 다른 앱에서 무슨 일이 있었는지 모른다.
// live가 false면 작은 흑백 휴대폰이다. 큰 쪽에서 하신 손짓(ctx.tell)을 그대로 받아(ctx.hear) 따라 하되, 제 안에서 있었던 일만 안다.

import { GlassView } from './잔/glass-gl.js';
import { APPS, ASKS, EXAMS, FIRST, FORMS, LANGS, MINE, MORE, NEXT, ORDERS, PLACES, RIGHT, ROADS, START } from './글.mjs';
import { values } from './값.mjs';

export const calmMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.22,1,.36,1)', DAY = 86400000;

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'style') el.style.cssText = v; else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}
export const wait = (ms, signal) => new Promise((ok) => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => clearTimeout(t), { once: true }); });
export const move = (el, frames, opt) => el.animate(frames, { easing: EASE, fill: 'backwards', ...opt, duration: calmMotion ? 1 : opt.duration, delay: calmMotion ? 0 : opt.delay ?? 0 });
const rise = (el, delay = 0) => { move(el, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay }); return el; };
export const photo = (name) => `그림/${encodeURIComponent(name)}.webp`;
const img = (name, at) => h('img', { src: photo(name), alt: '', draggable: 'false', style: at ? `object-position:${at}` : null });
const lines = (text) => text.split('\n').flatMap((t, i) => (i ? [h('br'), t] : [t]));
const title = (bold, light) => h('header', { class: 'title' }, h('h2', {}, lines(bold)), light ? h('p', {}, lines(light)) : null);
const button = (text, act, kind = 'main') => h('button', { type: 'button', class: kind, onclick: act }, text);
const foot = (...kids) => h('div', { class: 'foot' }, kids);
const dim = () => h('div', { class: 'dim' });
const bar = (ctx, name) => h('nav', { class: 'bar' }, h('button', { type: 'button', class: 'back', 'aria-label': '홈으로', onclick: () => ctx.go('home') }, h('i', { 'aria-hidden': 'true' }), name));
const buzz = (ctx, ms) => ctx.live && navigator.vibrate?.(ms);

/* ── 이름 카드 ── */

const SAMPLE = '사라';
export function fitText(el, most, room, unit = '--u') { // 이름이 길면 글자를 줄여 한 줄에 담는다
  const n = [...(el.value ?? el.textContent)].reduce((s, c) => s + (c.charCodeAt(0) > 0x2e80 ? 1 : 0.6), 0) || 2;
  el.style.fontSize = `calc(var(${unit}) * ${Math.min(most, room / (n * 0.94)).toFixed(1)})`; return el;
}
function name(root, ctx) {
  const input = h('input', { type: 'text', maxlength: 20, placeholder: '이름', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': '이름', value: ctx.name || null });
  const plate = h('label', { class: 'plate' }, input), give = button('', done);
  function done() { if (root.dataset.done) return; root.dataset.done = '1'; const v = input.value.trim() || SAMPLE; input.value = v; size(); input.blur(); ctx.note({ act: 'pick', what: 'name', pick: { ko: v }, by: 'said' }); ctx.named(v, plate); }
  function size() { fitText(input.value ? input : { value: '이름', style: input.style }, 128, 296); give.textContent = input.value.trim() ? '이 이름으로 할게요' : `‘${SAMPLE}’로 해 볼게요`; }
  root.append(title('이름을\n적어 주세요', '이 이름으로 불러 드려요'), plate, foot(give));
  input.addEventListener('input', () => { size(); ctx.sound.tick(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) done(); });
  size(); rise(plate, 80);
  if (ctx.live && matchMedia('(hover: hover) and (pointer: fine)').matches) setTimeout(() => ctx.signal.aborted || input.focus({ preventScroll: true }), 640); // 자판이 있는 기기에서는 바로 적으실 수 있게
}

/* ── LEVEL. 나갔다 오셔도 하시던 자리(ctx.at)에서 잇는다 ── */

function level(root, ctx) {
  const { cells: c, live, at: p } = ctx;
  let lang = c['화면 말'].used ? c['화면 말'].value : 'ko';
  const page = (step, ...kids) => { root.dataset.step = step; root.replaceChildren(bar(ctx, 'LEVEL'), ...kids.flat().filter(Boolean)); };
  const steps = {
    lang() {
      page('lang', title('설명은 어떤 말로\n볼까요?'), h('div', { class: 'rows' }, LANGS.map(([id, word], i) => rise(h('button', { type: 'button', lang: id, onclick: () => { lang = id; p.lang = true; ctx.note({ act: 'pick', what: 'lang', pick: id, by: 'said' }); ctx.sound.tick(); to('exam'); } }, word), 60 * i))));
    },
    exam() {
      const pick = (day) => { p.exam = true; if (day) ctx.note({ act: 'pick', what: 'exam', pick: day, by: 'said' }); ctx.note({ act: 'pick', what: 'course', pick: { grade: 4, deck: 'level-u13' }, by: 'said' }); ctx.sound.set(); to('quiz'); }; // 4급 과정을 배우신다는 뜻이지 4급을 가지셨다는 뜻이 아니다
      page('exam', title('TOPIK 시험은\n언제 보세요?'), h('div', { class: 'days' }, EXAMS.map(([day, nth], i) => { const [, m, d] = day.split('-').map(Number); return rise(h('button', { type: 'button', class: 'day', onclick: () => pick(day) }, h('span', {}, `${m}월`), h('b', {}, d), h('small', {}, `일요일 ${nth}`)), 70 * i); })), foot(button('아직 안 정했어요', () => pick(null), 'ghost')));
    },
    quiz() { const q = ASKS[p.done]; ctx.guide(p.missed.length ? 'rest' : 'quiz'); ask(q, [p.done, ASKS.length], { heard: (right) => { p.done += 1; if (!right) p.missed.push(q.thing); }, next: () => to(p.done < ASKS.length ? 'quiz' : 'end') }); },
    end() {
      const f = FORMS[p.missed[0]]; ctx.guide('end');
      page('end', h('div', { class: 'form' }, rise(h('b', {}, f ? f.ko : '다 맞음')), f ? rise(h('p', { lang, class: 'mean' }, f.mean[lang] ?? f.mean.ko), 60) : null, rise(h('p', {}, f ? '내일 맨 먼저 보여 드릴게요' : '세 문제 모두 맞히셨어요'), 120)), foot(button('부엌 열기', () => ctx.go('kitchen')), button('홈으로', () => ctx.go('home'), 'ghost')));
    },
    // 성적이 나오는 날. 받으신 급을 고르시면 급수를 묻던 다른 앱도 다시 묻지 않는다
    score() {
      const pick = (g) => { p.asked = true; if (g) ctx.note({ act: 'pick', what: 'grade', pick: g, by: 'said' }); ctx.sound.set(); if (g) to('graded', g); else ctx.go('home'); };
      ctx.guide('grade');
      page('score', title('몇 급을\n받으셨어요?'), h('div', { class: 'days grades' }, [3, 4, 5, 6].map((g, i) => rise(h('button', { type: 'button', class: 'day', 'aria-label': `${g}급`, onclick: () => pick(g) }, h('b', {}, g), h('small', {}, '급')), 60 * i))), foot(button('아직이에요', () => pick(null), 'ghost')));
    },
    graded(g) {
      ctx.guide('graded');
      page('end', h('div', { class: 'form' }, rise(h('b', {}, `${g}급`)), rise(h('p', { class: 'mean' }, g > 3 ? '축하드려요' : '애쓰셨어요'), 60), rise(h('p', {}, lines(`유학 과정을 찾을 때도 비용을 셈할 때도\n${g}급으로 봐 드릴게요`)), 120)), foot(button('홈으로', () => ctx.go('home'))));
    },
    // 다시 여셨을 때. 다른 앱에서 알아들으신 말이 있으면 그만큼 줄어든 모습을 보이고, 아니면 먼저 볼 말부터
    review() {
      const first = c['되살리기 맨 앞'], stuck = first.used ? first.value : ctx.own;
      if (live && ctx.eased && !stuck.includes(ctx.eased.thing)) return away(ctx.eased, stuck);
      if (!stuck.length) return to('more');
      ctx.guide('stuck'); ctx.shown('되살리기 맨 앞'); page('review', count(stuck[0]), four(stuck[0]), foot(button('문제로 풀기', () => to('solve', stuck))));
    },
    solve([thing, ...left]) { ctx.guide('solve'); ask([...ASKS, MORE].find((a) => a.thing === thing), null, { next: () => to(left.length ? 'solve' : 'over', left) }); }, // 아직 볼 말이 남았으면 이어서 푼다
    more() { if (p.more) return to('over'); ctx.guide('more'); ask(MORE, null, { heard: () => { p.more = true; }, next: () => to('over') }); },
    over() { ctx.guide('over'); page('over', h('div', { class: 'form' }, rise(h('b', {}, '여기까지')), rise(h('p', {}, '오늘 볼 것을 모두 보셨어요'), 80)), foot(button('홈으로', () => ctx.go('home')))); },
  };
  const to = (step, arg) => { if (step === 'lang' || step === 'exam') ctx.guide(step); steps[step](arg); ctx.turned(); };

  /* 다음에 볼 네 문제. 세 문제를 푸신 그날 다시 여시면 내일 것이다 */
  const count = (thing) => h('header', { class: 'title count' }, h('h2', {}, p.on === ctx.dayno ? '내일은' : '오늘은', h('br'), h('span', { class: 'n' }, '네'), ' 문제예요'), h('p', {}, `‘${FORMS[thing].ko}’부터 볼게요`));
  const four = (thing) => h('div', { class: 'four' }, [...new Set([thing, ...NEXT.fresh, 'ko.grammar.S416'])].slice(0, 4).map((t) => h('div', {}, img(NEXT.photo[t]), h('b', { lang: 'ko' }, FORMS[t].ko), h('span', { lang }, FORMS[t].mean[lang] ?? FORMS[t].mean.ko))));
  /* 부엌이나 자동차 경주에서 알아들으신 말은 안 푸셔도 된다. 그 칸에 그때 그 손님이 와 있고, 네 문제가 세 문제로 준다 */
  async function away({ thing, app }, stuck) {
    const f = FORMS[thing], set = four(thing), head = count(thing), n = head.querySelector('.n'), one = set.firstChild, guest = img(app === 'kitchen' ? `${ORDERS[thing].who}-첫인사` : '경주');
    ctx.guide('before'); page('review', head, set);
    await wait(2100, ctx.signal); if (ctx.signal.aborted) return; // 원래라면 네 문제였다는 것을 읽으실 만큼 둔다
    one.classList.add('lit'); one.firstChild.after(guest); move(guest, [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 560 }); one.lastChild.lang = 'ko'; one.lastChild.textContent = '알아들으셨어요'; rise(one.lastChild, 160);
    ctx.sound.set(); ctx.guide('review', APPS[app].name); ctx.shown('미룸', ['안 푸셔도 되는 말', f.ko, app]);
    head.lastChild.replaceWith(rise(h('p', {}, lines(`${app === 'kitchen' ? '부엌에서 손님 말을' : '자동차 경주에서 출발 신호를'}\n알아들으셨으니까요`)), 240));
    move(n, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-55%)', opacity: 0 }], { duration: 260, fill: 'both', easing: 'cubic-bezier(.5,0,.9,.5)' }).finished.then(() => { n.textContent = '세'; move(n, [{ transform: 'translateY(55%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 460, fill: 'both' }); }, () => {});
    root.append(rise(foot(button('홈으로', () => ctx.go('home')), button(`‘${f.ko}’ 지금 풀기`, () => { ctx.undo('되살리기 맨 앞'); to('solve', [thing, ...stuck]); }, 'ghost')), 500));
  }

  /* 고른 조각이 빈칸으로 날아가 앉는다. 틀리면 떨어지고 맞는 조각이 대신 앉는다 */
  function ask(q, at, { heard, next }) {
    const blank = h('span', { class: 'blank' }), text = h('p', { class: 'ask', lang: 'ko' }, q.text[0], blank, q.text[1]), born = performance.now();
    const picks = h('div', { class: 'picks' }), why = h('p', { class: 'why', lang });
    const bits = q.options.map((word, i) => rise(h('button', { type: 'button', onclick: () => choose(i) }, word), 90 + 50 * i)); picks.append(...bits);
    page('ask', h('div', { class: 'scene' }, img(q.photo)), at ? h('ol', { class: 'steps', 'aria-hidden': 'true' }, Array.from({ length: at[1] }, (_, k) => h('li', { class: k <= at[0] ? 'on' : null }))) : null, h('div', { class: 'sheetlike' }, rise(text), why, picks));
    async function fly(from, word) {
      const a = from.getBoundingClientRect(), b = blank.getBoundingClientRect(), z = root.getBoundingClientRect(), k = root.offsetWidth / z.width;
      const g = h('span', { class: 'bit', style: `left:${(a.left - z.left) * k}px;top:${(a.top - z.top) * k}px;width:${a.width * k}px;height:${a.height * k}px` }, word); root.append(g); from.style.visibility = 'hidden';
      await move(g, [{ transform: 'none' }, { transform: `translate(${(b.left + b.width / 2 - a.left - a.width / 2) * k}px, ${(b.top + b.height / 2 - a.top - a.height / 2) * k}px) scale(.96)` }], { duration: 420, fill: 'both' }).finished; return g;
    }
    async function choose(i) {
      if (picks.dataset.done) return; picks.dataset.done = '1'; p.on = ctx.dayno;
      const right = i === q.answer; ctx.note({ act: 'answer', thing: q.thing, result: right ? 'right' : 'wrong', help: 0, ms: performance.now() - born, expect: 14000 }); heard?.(right); // 고르신 순간에 적는다. 바로 나가셔도 하신 일이 남는다
      const g = await fly(bits[i], q.options[i]); if (ctx.signal.aborted) return;
      if (!right) {
        ctx.sound.miss(); ctx.guide(at ? 'why' : 'again', FORMS[q.thing].ko);
        move(g, [{ transform: getComputedStyle(g).transform, opacity: 1 }, { transform: `${getComputedStyle(g).transform} translateY(70px) rotate(5deg)`, opacity: 0 }], { duration: 480, fill: 'both', easing: 'cubic-bezier(.5,0,.9,.4)' }).finished.then(() => g.remove());
        await wait(340, ctx.signal); if (ctx.signal.aborted) return; (await fly(bits[q.answer], q.options[q.answer])).remove();
      } else g.remove();
      if (ctx.signal.aborted) return;
      blank.textContent = q.options[q.answer]; blank.classList.add('full'); if (right) ctx.sound.set();
      if (right) { await wait(850, ctx.signal); if (!ctx.signal.aborted) next(); return; }
      why.replaceChildren(h('b', {}, (RIGHT[lang] ?? RIGHT.ko)(q.options[q.answer])), q.why[lang] ?? q.why.ko); rise(why); picks.replaceChildren(rise(button('다음', next), 200)); picks.classList.add('one'); ctx.turned();
    }
  }
  to(!live ? 'review' : ctx.scoreday ? 'score' : !p.lang && !c['화면 말'].used ? 'lang' : !p.exam ? 'exam' : p.done < ASKS.length ? 'quiz' : 'review');
}

/* ── 부엌: 손님의 말이 곧 할 일이다. 잔은 「한 잔」의 유리잔을 그대로 쓴다 ── */

const CUP = 2, RATE = 168, FALL = 0.16, SLIP = 0.16;
let glass = null;
export async function warmGlass() {
  if (glass) return glass;
  const base = '잔/';
  return (glass = (async () => { const spec = await (await fetch(`${base}잔.json`)).json(), canvas = document.createElement('canvas'), view = new GlassView(canvas, spec, { base }); await view.add(CUP); return { spec, canvas, view }; })());
}
const stillGlass = (i) => h('i', { class: 'still', 'aria-hidden': 'true', style: `background-image:url("잔/${encodeURIComponent(`잔${CUP}-${Math.floor(i / 7)}`)}.webp");background-position:0 ${((i % 7) / 6) * 100}%` });
const speech = (o, who) => h('p', { class: 'speech', lang: 'ko' }, who ? fitText(h('span', { class: 'call' }, `${who},`), 31, 330, '--k') : null, o.lines.map((t, i) => h('span', { class: i === o.key ? 'key' : null }, t)));
const remark = (ctx, app) => { const line = ctx.say(); return line && h('p', { class: 'note' }, line.text, button(line.undo, () => { ctx.undo(line.slot); ctx.go(app); }, 'text')); }; // 까닭 한 줄과 바꾸기 단추

function kitchen(root, ctx) {
  const { cells: c, live } = ctx, word = c['손님이 할 말'], thing = word.used ? word.value[0] : null, about = thing ?? (c['어느 말로 열까'].used ? ['ko.grammar.S416', ...Object.keys(ORDERS)].find((t) => !ctx.own.includes(t)) : null) ?? null, o = ORDERS[about] ?? FIRST; // 다른 말로 바꾸셨으면 놓치신 말은 비켜 간다
  const called = c['손님이 부르는 이름'], who = called.used ? `${called.value} 씨` : called.value, lang = c['화면 말'].used ? c['화면 말'].value : 'ko';
  const said = h('div', { class: 'said' }, speech(o, who)), hint = h('p', { class: 'hint', lang }), g = { fill: 0, bob: 0, kick: 0, still: 9, tint: 0, pouring: false, tail: -1e4, head: -1e4, time: 0 };
  root.classList.add('dark'); root.append(h('div', { class: 'face' }, img(`${o.who}-첫인사`)), dim(), bar(ctx, APPS.kitchen.name), said); said.append(hint);
  const cue = h('span', { class: 'cue' }, '꾹 눌러 라테 붓기'); root.append(cue);
  let cup = null, held = false, lost = 0, spilt = 0, topped = 0, over = false, born = performance.now();
  const size = () => { const w = root.offsetWidth, hh = root.offsetHeight, k = Math.min((w / 390 + hh / 844) / 2, (hh / 844) * 1.12); return { w, h: hh, x: w * 0.735, foot: hh - 92 * k, s: 0.43 * k }; }; // 잔이 설 자리와 크기

  /* 두 휴대폰이 함께 하는 일: 눌리고, 떼이고, 손님이 대답한다 */
  const pressed = () => { root.dataset.pour = root.dataset.aim = '1'; cue.remove(); };
  const lifted = () => { delete root.dataset.aim; if (g.fill > 0.06 && !over) { over = true; setTimeout(judge, 260); } };
  const call = (text) => { const el = said.querySelector('.call'); el.textContent = `${text},`; rise(fitText(el, 31, 330, '--k')); };
  function judge() {
    if (ctx.signal.aborted) return; const gap = g.fill - o.aim, log = (result) => about && ctx.note({ act: 'answer', thing: about, result, help: lost, ms: performance.now() - born, expect: 9000 });
    if (Math.abs(gap) <= o.tol) { log('right'); return thank(); }
    said.querySelector('.note')?.remove();
    if (gap < 0) { over = false; topped += 1; ctx.sound.tick(); return call('조금만 더요'); } // 모자라면 그 잔에 이어 붓는다. 틀린 것이 아니다
    spilt += 1; ctx.sound.miss(); buzz(ctx, 8); call('조금 많아요');
    if (gap > o.tol + SLIP) { log('wrong'); lost += 1; hint.textContent = o.hint[lang] ?? o.hint.ko; ctx.shown('화면 말'); rise(hint); } // 조금 넘친 것은 손이 미끄러진 것이라 적지 않는다
    const off = `translateX(${root.offsetWidth * 0.5}px)`;
    move(cup, [{ transform: 'none' }, { transform: off, opacity: 0 }], { duration: 480, delay: 900, easing: 'cubic-bezier(.6,0,.9,.4)' }).finished.then(() => { if (ctx.signal.aborted) return; Object.assign(g, { fill: 0, still: 9, tail: -1e4, head: -1e4 }); move(cup, [{ transform: off, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 560 }); ctx.sound.set(); call(who); born = performance.now(); over = false; }, () => {});
  }
  async function thank() {
    ctx.sound.ring(); buzz(ctx, 14); root.classList.add('served'); held = true; ctx.served(lost ? null : thing);
    if (about) ctx.note({ act: 'done', scene: spilt ? 'kitchen.again' : topped ? 'kitchen.little' : 'kitchen.exact' }); // 첫 주문은 얼마를 부어도 맞아서 적지 않는다
    hint.textContent = ''; const t = speech({ lines: [o.thanks, `${who}.`], key: 0 }); fitText(t.lastChild, 31, 205, '--k'); said.querySelector('.speech').replaceWith(t); rise(t, 260);
    const { w, h: hh, foot: y } = size(), at = 0.89 * hh; if (cup) move(cup, [{ transform: 'none' }, { transform: `translate(-2%, ${hh - (172 * w) / 390 - at - (y - at) * 0.56}px) scale(.56)` }], { duration: 950, delay: 220, fill: 'forwards', easing: 'cubic-bezier(.45,0,.15,1)' }); // 다 따른 잔이 손님 앞으로 건네진다
    await wait(1500, ctx.signal); if (ctx.signal.aborted) return;
    ctx.guide(!about ? 'plain' : !thing ? 'poured' : lost ? 'missed' : 'served', word); // 한 번 놓치셨으면 아직 헷갈리는 말이다
    root.append(rise(thing ? foot(button('다음 날 LEVEL 열기', ctx.tomorrow, 'main light'), button('홈으로', () => ctx.go('home'), 'ghost light')) : foot(button('홈으로', () => ctx.go('home'), 'main light')))); ctx.turned();
  }

  if (!live) { // 작은 쪽: 큰 쪽의 잔을 그대로 비추고, 손님만 제가 아는 대로 말한다
    cup = h('canvas', { class: 'milk', 'aria-hidden': 'true' }); root.append(stillGlass(0));
    ctx.hear('glass', (from) => { if (held) return; if (!cup.isConnected) { root.querySelector('.still')?.remove(); root.append(cup); } const k = Math.min(2, devicePixelRatio), w = Math.round(root.offsetWidth * k), t = Math.round(root.offsetHeight * k); if (cup.width !== w || cup.height !== t) Object.assign(cup, { width: w, height: t }); const x = cup.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(from, 0, 0, w, t); });
    ctx.hear('press', pressed); ctx.hear('lift', (fill) => { g.fill = fill; lifted(); }); return;
  }
  ctx.guide(thing ? 'kitchen' : 'pour', word); ctx.cup(g);
  const line = remark(ctx, 'kitchen'); if (line) said.append(rise(line, 500));
  let S = null, raf = 0, last = 0; const box = {};
  warmGlass().then((x) => { if (ctx.signal.aborted) return; S = x; cup = S.canvas; cup.className = 'milk'; cup.getAnimations().forEach((a) => a.cancel()); root.append(cup); layout(); raf = requestAnimationFrame((t) => { last = t; frame(t); }); }, () => { root.append(stillGlass(0)); hint.textContent = '이 기기에서는 잔이 보이지 않아요'; });
  function layout() { Object.assign(box, size()); S.view.size(box.w, box.h); }
  const topY = () => S.spec.foot - box.foot / box.s - 40, speed = () => (0.3 / Math.max(0.09, S.view.row(CUP, g.fill)[5])) ** 0.6, span = () => S.view.level(CUP, 0) - S.view.level(CUP, 1);
  function frame(ms) {
    if (ctx.signal.aborted || cup.parentNode !== root) return; raf = requestAnimationFrame(frame); const dt = Math.min(0.05, (ms - last) / 1000), v = S.view; last = ms; // 잔은 하나라 새로 연 부엌이 가져가면 여기서는 그만 그린다
    const y = v.level(CUP, g.fill), fall = ((y - topY()) / FALL) * dt; g.time += dt; g.tint = calmMotion ? Number(held) : g.tint + (Number(held) - g.tint) * Math.min(1, dt / 0.32); // 알아들으시면 라테에 색이 든다
    if (g.pouring) { if (g.head < y) g.head += fall; else { g.fill = Math.min(1, g.fill + (RATE * speed() * dt) / span()); ctx.sound.fill(g.fill); g.bob = calmMotion ? 0 : 0.9 * Math.sin(g.time * 31) + 0.6 * Math.sin(g.time * 47); if (g.fill >= 1) release(); } }
    else { if (g.tail > -1e4 && g.tail < y + 40) g.tail += fall; else if (g.tail > -1e4) g.tail = g.head = -1e4; g.still += dt; g.bob = calmMotion ? 0 : g.kick * Math.exp(-g.still / 0.2) * Math.cos(g.still * 21); }
    const on = g.pouring || g.tail > -1e4;
    v.clear(); v.draw(CUP, { x: box.x, foot: box.foot, s: box.s, fill: g.fill, bob: g.bob, seed: Math.floor(ms / 42), mirror: 70, tint: g.tint, pour: on ? { r: 9.6, tail: g.pouring ? -1e4 : g.tail, head: g.pouring ? g.head : 1e4, time: g.time } : null });
    ctx.tell('glass', cup);
  }
  function press(e) { if (!S || over || g.pouring || e.target.closest?.('button')) return; ctx.sound.wake(); g.pouring = true; g.head = topY(); g.tail = -1e4; g.time = 0; ctx.sound.pour(0.5); ctx.tell('press'); pressed(); }
  function release() { if (!g.pouring) return; g.pouring = false; g.tail = topY(); g.still = 0; g.kick = 3; ctx.sound.stop(); ctx.tell('lift', g.fill); lifted(); }
  const on = { signal: ctx.signal };
  root.addEventListener('pointerdown', press); addEventListener('pointerup', release, on); addEventListener('pointercancel', release, on); addEventListener('blur', release, on); addEventListener('resize', () => S && layout(), on);
  addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat && !e.target.closest?.('button, a, input')) { e.preventDefault(); press(e); } }, on); addEventListener('keyup', (e) => { if (e.code === 'Space') release(); }, on);
  ctx.signal.addEventListener('abort', () => { cancelAnimationFrame(raf); ctx.sound.stop(true); if (cup?.parentNode === root) { cup.remove(); cup.getAnimations().forEach((a) => a.cancel()); } });
}

/* ── 날짜를 옆으로 미는 자. 서울 하루와 홈이 함께 쓴다 ── */

export function ruler({ days, at = 0, marks = {}, stops = [], onday, sound, beckon = false }) {
  const near = Object.keys(marks).map(Number).sort((a, b) => a - b), lean = (d) => { const i = near.indexOf(d), l = d - near[i - 1] < 6, r = near[i + 1] - d < 6; return l && r ? null : l ? 'right' : r ? 'left' : null; }; // 며칠 사이인 두 날은 글이 서로 비켜 앉는다
  const track = h('div', { class: 'track' }, Array.from({ length: days }, (_, d) => h('i', { class: marks[d] ? 'mark' : d % 7 === 0 ? 'week' : null }, marks[d] ? h('b', { 'data-lean': lean(d) }, marks[d]) : null)));
  const far = h('span', { class: 'far', 'aria-hidden': 'true' }), el = h('div', { class: 'ruler', role: 'slider', tabindex: 0, 'aria-label': '날짜', 'aria-valuemin': 0, 'aria-valuemax': days - 1, 'aria-valuenow': at }, h('div', { class: 'rail' }, track), h('span', { class: 'pin', 'aria-hidden': 'true' }), far);
  const end = days - 1, fresh = new Set(stops.filter((s) => s !== at)); // 아직 서 보지 않으신 날. 한 번에 멀리 미셔도 그날에서 선다. 다시 미시면 넘어간다
  let x = at, v = 0, held = null, raf = 0, shown = at, rest = 0;
  const gap = () => track.offsetWidth / days, clamp = (n) => Math.min(end, Math.max(0, n)), bend = (n) => (n < 0 ? -1.8 * (1 - Math.exp(n / 5)) : n > end ? end + 1.8 * (1 - Math.exp((end - n) / 5)) : n); // 끝에서는 고무줄처럼 조금 늘어났다 돌아온다
  const edge = (d) => (d - x) * gap() - el.offsetWidth / 2; // 그 날이 오른쪽 끝에서 얼마나 떨어져 있나
  const later = () => { const d = near.find((n) => edge(n) > -6.6 * gap()); return near.some((n) => n < d && edge(n) > -12 * gap()) ? undefined : d; }; // 오른쪽 끝에서 흐려지거나 그 너머에 있는 가장 가까운 날. 그 글이 앉을 자리에 다른 날이 보이면 적지 않는다
  const cut = (n) => { const r = track.children[n].firstChild.getBoundingClientRect(), z = el.getBoundingClientRect(); return r.left < z.left + z.width * 0.1; }; // 왼쪽 끝에서 앞 글자가 흐려지면 통째로 감춘다. 「12월」이 「2월」로 읽히지 않게
  const paint = () => { track.style.transform = `translateX(${-x * gap()}px)`; const d = Math.round(clamp(x)), l = later(); far.textContent = l === undefined ? '' : `${marks[l]}까지 ${l - d}일`; near.forEach((n) => track.children[n].classList.toggle('off', n === l || cut(n))); if (d !== shown) { shown = d; el.setAttribute('aria-valuenow', d); sound?.tick(); navigator.vibrate?.(4); onday(d); } };
  const land = () => fresh.delete(x), nudge = (delay) => move(track, [{ translate: '0' }, { translate: '-9%' }, { translate: '0' }], { duration: 1300, delay, easing: 'cubic-bezier(.45,0,.25,1)' }); // 옆으로 밀린다는 것을 몸으로 보여 준다
  const close = (d) => stops.reduce((best, s) => (Math.abs(s - d) < Math.abs(best - d) && Math.abs(s - d) < 1.6 ? s : best), Math.round(d)); // 손끝이 닿은 날. 바로 옆에 볼 날이 있으면 그날
  const settle = () => { cancelAnimationFrame(raf); const run = () => {
    const was = x; v *= stops.some((s) => Math.abs(x - s) < 0.7) ? 0.6 : 0.9; x = clamp(x + v);
    const s = stops.find((n) => fresh.has(n) && n !== was && (n - was) * (n - x) <= 0); if (s !== undefined) { x = s; v = 0; }
    if (Math.abs(v) < 0.02) { const to = close(x); x += (to - x) * 0.24; if (Math.abs(to - x) < 0.004) { x = to; land(); paint(); return; } } paint(); raf = requestAnimationFrame(run); }; run(); };
  const glide = (to, then) => { cancelAnimationFrame(raf); const run = () => { x += calmMotion ? to - x : (to - x) * 0.13; if (Math.abs(to - x) < 0.01) { x = to; land(); paint(); then?.(); return; } paint(); raf = requestAnimationFrame(run); }; run(); };
  el.addEventListener('pointerdown', (e) => { cancelAnimationFrame(raf); track.getAnimations().forEach((a) => a.cancel()); el.setPointerCapture(e.pointerId); held = { px: e.clientX, x, last: e.timeStamp, far: e.target === far, most: 0 }; v = 0; for (const f of fresh) if (Math.abs(f - x) < 0.5) fresh.delete(f); });
  el.addEventListener('pointermove', (e) => {
    if (!held) return; const k = el.offsetWidth / el.getBoundingClientRect().width; let to = held.x - ((e.clientX - held.px) * k) / gap(); held.most = Math.max(held.most, Math.abs(e.clientX - held.px));
    const way = stops.filter((n) => fresh.has(n) && (n - held.x) * (n - to) < 0), s = to > held.x ? way[0] : way.at(-1);
    if (s !== undefined) to = s + Math.sign(to - s) * 0.45 * (1 - Math.exp(-Math.abs(to - s) / 5)); // 더 미셔도 고무줄처럼 조금만 끌려온다
    to = bend(to); v = (to - x) * 0.6 + v * 0.4; x = to; held.last = e.timeStamp; paint();
  });
  const drop = (e) => {
    if (!held) return; const was = held; held = null;
    if (x < 0 || x > end) { const first = x < 0; return glide(clamp(x), () => first && nudge(120)); } // 거꾸로 미셨으면 어느 쪽인지 다시 보여 준다
    if (was.most < 5 && e.type === 'pointerup') { const r = el.getBoundingClientRect(), l = later(); return glide(clamp(was.far && l !== undefined ? stops.find((s) => s >= l - 1) ?? l : close(x + ((e.clientX - r.left - r.width / 2) * (el.offsetWidth / r.width)) / gap()))); }
    v = e.timeStamp - was.last > 80 ? 0 : Math.max(-1.1, Math.min(1.1, v)); settle(); // 멈췄다 떼면 그 자리에 선다
  };
  el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop);
  el.addEventListener('wheel', (e) => { e.preventDefault(); if (e.timeStamp < rest) return; const to = clamp(x + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / 90), s = stops.find((n) => fresh.has(n) && n !== x && (n - x) * (n - to) < 0); if (s !== undefined) rest = e.timeStamp + 600; x = s ?? to; v = 0; paint(); clearTimeout(el.t); el.t = setTimeout(settle, 120); }, { passive: false });
  el.addEventListener('keydown', (e) => { const s = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: 7, ArrowDown: -7, PageUp: 30, PageDown: -30, Home: -days, End: days }[e.key]; if (s) { e.preventDefault(); x = clamp(Math.round(x) + s); land(); paint(); } });
  new ResizeObserver(paint).observe(el); // 화면 크기가 바뀌면 바늘 아래의 날도 다시 맞춘다
  if (beckon) nudge(1100);
  return el;
}

/* ── 서울 하루 ── */

const WEEK = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
export const dayOf = (t) => { const d = new Date(t), m = d.getMonth() + 1, n = d.getDate(), two = (x) => String(x).padStart(2, '0'); return { m, d: n, w: WEEK[d.getDay()], iso: `${d.getFullYear()}-${two(m)}-${two(n)}` }; }; // 보시는 분이 계신 곳의 달력으로

function travel(root, ctx) {
  const p = ctx.at; let kept = p.kept ?? [];
  const steps = {
    when() {
      let day = 28 + ((13 - new Date(ctx.today + 28 * DAY).getDay()) % 7); const big = h('div', { class: 'when' }), show = () => { const d = dayOf(ctx.today + day * DAY); big.replaceChildren(h('b', {}, `${d.m}월 ${d.d}일`), h('span', {}, d.w)); }; kept = [];
      show(); root.classList.remove('dark'); ctx.guide('travel');
      root.replaceChildren(bar(ctx, APPS.travel.name), title('서울에는\n언제 가세요?'), big, ruler({ days: 90, at: day, onday: (d) => { day = d; show(); }, sound: ctx.live ? ctx.sound : null }), foot(button('이날로 할게요', () => { ctx.note({ act: 'pick', what: 'trip', pick: dayOf(ctx.today + day * DAY).iso, by: 'said' }); ctx.sound.set(); to('place', 0); })));
    },
    place(i) {
      const [spot, sub] = PLACES[i], view = h('div', { class: 'spot' }, img(spot)), under = PLACES[i + 1] ? h('div', { class: 'spot under' }, img(PLACES[i + 1][0])) : null; ctx.guide('places');
      const pass = (yes) => { if (root.dataset.busy) return; root.dataset.busy = '1'; if (yes) { kept.push(spot); ctx.note({ act: 'save', spot, by: 'said' }); ctx.sound.set(); } else ctx.sound.flick(); view.classList.toggle('kept', yes); move(view, [{ transform: 'none' }, { transform: yes ? 'translateY(-102%)' : 'translateX(-104%)' }], { duration: 460, delay: yes ? 380 : 0, fill: 'both', easing: 'cubic-bezier(.6,0,.2,1)' }).finished.then(() => { delete root.dataset.busy; if (!ctx.signal.aborted) to(i + 1 < PLACES.length ? 'place' : 'plan', i + 1); }); };
      root.classList.add('dark'); root.replaceChildren(...[under, view, dim(), bar(ctx, APPS.travel.name), h('header', { class: 'where' }, rise(h('h2', {}, spot)), rise(h('p', {}, sub), 70)), h('div', { class: 'foot two' }, button('넘길게요', () => pass(false), 'ghost light'), button('담을게요', () => pass(true), 'main light'))].filter(Boolean));
    },
    plan() {
      const n = kept.length, first = p.kept !== kept; if (first) { ctx.note({ act: 'done', scene: `travel.${n === PLACES.length ? 'all' : n > 1 ? 'some' : n ? 'one' : 'none'}` }); ctx.note({ act: 'save', spot: kept }); p.kept = kept; ctx.did(); }
      const at = ['10시', '1시', '4시', '7시'], race = button('자동차 경주 열기', () => ctx.go('drive'), 'main light'), out = first ? button('홈으로', () => ctx.go('home'), 'ghost light') : button('다시 고를게요', () => to('when'), 'ghost light'); ctx.guide('todrive');
      const day = n ? h('div', { class: 'reel' }, kept.map((spot, i) => { const s = h('div', {}, img(spot), h('b', {}, spot), h('span', {}, at[i])); move(s, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 620, delay: 130 * i }); return s; })) : [h('div', { class: 'spot' }, img('한강')), dim(), h('header', { class: 'where none' }, rise(h('h2', {}, lines('담으신 곳이\n없어요'))), rise(h('p', {}, '자동차 경주는 남산과 한강을 달려요'), 70))];
      root.classList.add('dark'); root.replaceChildren(...[day, bar(ctx, APPS.travel.name), foot(race, out)].flat());
    },
  };
  const to = (step, arg) => { steps[step](arg); ctx.turned(); };
  to(p.kept ? 'plan' : 'when'); // 이미 짜 두셨으면 날과 곳을 다시 여쭙지 않는다
}

/* ── 자동차 경주: 화면의 말이 곧 신호다. 그림은 모두 굽기/경주.py가 구웠다 ── */

const SCENE = { '남산과 한강': '한강' }, REST = { 북촌: 0.4, 현대미술관: 0.42, 경복궁: 0.62, 창경궁: 0.44, 한강: 0.52 }; // 그 길에 멈춰 설 때 화면에 담기는 자리

function drive(root, ctx) {
  const { cells: c, live } = ctx, word = c['길잡이가 할 말'], thing = word.used ? word.value[0] : null, o = ROADS[thing] ?? START, road = c['달릴 길'], stops = road.used ? road.value : ['남산과 한강'], lang = c['화면 말'].used ? c['화면 말'].value : 'ko';
  const ways = stops.map((s, i) => { const n = SCENE[s] ?? s; return h('div', { class: 'way', 'data-on': i === 0 }, img(`길-${n}`), img(`길-${n}-흐름`)); });
  const signal = h('div', { class: 'signal', 'data-on': 'red' }, img('등-빨강'), img('등-초록')), dash = h('i', { class: 'dash' });
  const full = h('div', { class: 'full' }, img('차-꿀'), thing ? h('b', {}, FORMS[thing].ko) : null), car = h('div', { class: 'car' }, img('차-흰'), full), place = h('header', { class: 'place' });
  const said = h('div', { class: 'said' }, speech(o)), hint = h('p', { class: 'hint', lang }); said.append(hint);
  const stand = (el, at) => { const r = el.offsetWidth / 11.5; return -Math.max(0, 11.5 * r - root.offsetWidth) * at; }; // 길 그림을 어디까지 밀어 둘까
  const lay = () => ways.forEach((w, i) => { w.style.transform = `translateX(${stand(w, i ? 0.04 : 0.4)}px)`; });
  const where = (i) => { const rest = stops.slice(i + 1).join(', '); place.replaceChildren(h('b', {}, stops[i]), ...(rest ? [h('span', {}, rest)] : [])); };
  root.classList.add('dark'); root.append(h('div', { class: 'ride', 'aria-hidden': 'true' }, ways, dim(), dash, signal, car), bar(ctx, APPS.drive.name), place, said); where(0); lay();
  let green = 0, tries = 0, over = false;

  /* 두 휴대폰이 함께 하는 일: 불이 바뀌고, 너무 일찍 나서고, 출발한다 */
  const turn = () => { signal.dataset.on = 'green'; };
  const early = () => { tries += 1; said.querySelector('.note')?.remove(); hint.textContent = o.hint[lang] ?? o.hint.ko; ctx.shown('화면 말'); rise(hint); ctx.sound.miss(); move(car, [{ transform: 'none' }, { transform: 'translateX(2.4%) rotate(.5deg)' }, { transform: 'none' }], { duration: 420 }); };
  async function start(took) {
    over = true; root.classList.add('served'); hint.textContent = ''; said.querySelector('.note')?.remove(); root.querySelector('.foot')?.remove(); ctx.sound.go();
    const t = speech({ lines: took < 3 ? [`${took.toFixed(2)}초 만에`, '출발했어요.'] : ['출발했어요.'], key: 0 }); // 한참 쉬었다 누르신 것은 재지 않는다
    said.querySelector('.speech').replaceWith(t); rise(t, 120);
    if (!tries) move(full, [{ clipPath: 'inset(47% 0 53% 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 760, fill: 'forwards', easing: 'cubic-bezier(.4,0,.2,1)' }); // 알아들으신 순간 차에 꿀이 차오른다. 젖은 길에 비친 모습도 함께
    move(place, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }); const again = () => { place.getAnimations().forEach((a) => a.cancel()); rise(place.firstChild); }; // 신호등이 지나가는 동안에는 곳 이름을 비켜 둔다
    const last = stops.length - 1, slide = (el, to, opt) => move(el, [{ transform: 'none' }, { transform: `translateX(${to}px)` }], { fill: 'forwards', ...opt });
    slide(signal, -root.offsetWidth * 1.6, { duration: 1000, easing: 'cubic-bezier(.6,0,.9,.7)' });
    move(car, [{ transform: 'none' }, { transform: 'translateX(5%) rotate(-1.1deg)', offset: 0.3 }, { transform: 'translateX(2%) rotate(-.3deg)', offset: 0.7 }, { transform: 'none' }], { duration: 1200 + 950 * last });
    slide(dash, -dash.offsetWidth * 0.75, { duration: 1500 + 1000 * last, easing: 'cubic-bezier(.45,0,.35,1)' });
    for (let i = 0; i <= last; i++) { // 담으신 곳이 한 곳씩 지나간다. 사이는 하드컷이다
      const w = ways[i], from = i ? 0.04 : 0.4, to = i === last ? (i ? REST[SCENE[stops[i]] ?? stops[i]] ?? 0.5 : 0.98) : 0.98, ms = i === last ? (i ? 1700 : 2100) : i ? 950 : 1200, easing = i === last ? (i ? 'cubic-bezier(.12,.5,.3,1)' : 'cubic-bezier(.6,0,.3,1)') : i ? 'linear' : 'cubic-bezier(.6,0,.9,.6)';
      if (i) { delete ways[i - 1].dataset.on; w.dataset.on = ''; where(i); again(); ctx.sound.flick(); } else if (!last) wait(1000, ctx.signal).then(() => ctx.signal.aborted || again());
      move(w, [{ transform: `translateX(${stand(w, from)}px)` }, { transform: `translateX(${stand(w, to)}px)` }], { duration: ms, easing, fill: 'forwards' });
      move(w.lastChild, i ? [{ opacity: 1 }, { opacity: 0.25, offset: 0.34 }, { opacity: i === last ? 0 : 0.25, offset: 0.8 }, { opacity: i === last ? 0 : 1 }] : [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 0.8, offset: 0.75 }, { opacity: i === last ? 0 : 1 }], { duration: ms, easing: 'linear', fill: 'forwards' });
      await wait(ms, ctx.signal); if (ctx.signal.aborted) return;
    }
    ctx.guide('arrived', { word: thing && word, road: road.used, tries }); root.append(rise(foot(button('홈으로', () => ctx.go('home'), 'main light')))); ctx.turned();
  }

  addEventListener('resize', () => over || lay(), { signal: ctx.signal }); root.append(foot(button('출발', press, 'main light')));
  if (!live) { ctx.hear('green', turn); ctx.hear('early', early); ctx.hear('go', start); return; }
  ctx.guide(thing ? 'drive' : road.used ? 'road' : 'start', word);
  const line = remark(ctx, 'drive'); if (line) said.append(rise(line, 500));
  function press() {
    if (over) return; ctx.sound.wake(); if (!green) { ctx.tell('early'); early(); return; }
    const took = (performance.now() - green) / 1000;
    if (thing) ctx.note({ act: 'answer', thing, result: 'right', help: tries, ms: took * 1000 + 2000, expect: 3500 }); ctx.served(tries ? null : thing);
    ctx.note({ act: 'done', scene: tries ? 'drive.early' : 'drive.wait' }); ctx.guide('going', road.used ? stops.length : 0); ctx.tell('go', took); start(took);
  }
  wait(2000 + Math.random() * 1500, ctx.signal).then(() => { if (ctx.signal.aborted || over) return; ctx.tell('green'); turn(); green = performance.now(); ctx.sound.set(); });
}

/* ── Calm ── */

function calm(root, ctx) {
  const eve = ctx.cells['첫 줄'].used; root.classList.add('dark');
  const breath = h('p', { class: 'breath' }, '들이쉬고');
  root.append(h('div', { class: 'moon' }, img('쉼')), dim(), bar(ctx, APPS.calm.name), title(eve ? '내일 시험이시죠' : '3분만', eve ? '3분만 쉬고 주무세요' : '쉬어 가요'), breath);
  ctx.guide('calm');
  let on = true; const t = setInterval(() => { on = !on; breath.textContent = on ? '들이쉬고' : '내쉬고'; rise(breath); }, 4000); ctx.signal.addEventListener('abort', () => clearInterval(t)); // 두 휴대폰이 같은 숨을 쉰다
}

/* ── 내 SYNK: 요즘 하신 일 하나와 닮은 친구. 함께 쓰기를 끄시면 친구가 자리를 비운다 ── */

function mine(root, ctx) {
  const seat = h('div', { class: 'seat' }, img('빈자리')), did = h('div', { class: 'did' }), flip = h('button', { type: 'button', role: 'switch', class: 'join', onclick: () => paint(ctx.join(!ctx.joined())) }, h('span', {}, MINE.join), h('i', { 'aria-hidden': 'true' }));
  root.append(seat, bar(ctx, APPS.me.name), did, flip);
  function paint(cells) {
    const on = ctx.joined(), c = cells['닮은 친구'], pal = c.used ? c.value : null, old = seat.querySelector('.pal'), text = pal ?? (on ? MINE.none : MINE.off);
    flip.setAttribute('aria-checked', String(on)); did.replaceChildren(rise(h('h2', {}, lines(text.did.join('\n'))), 60), rise(h('p', {}, lines(pal ? `SYNK 친구 ${text.like.replace(' ', '\n')}` : text.like)), 130));
    if (old) move(old, [{ opacity: 1 }, { opacity: 0 }], { duration: 420, fill: 'both' }).finished.then(() => old.remove(), () => {});
    if (pal) { const one = h('div', { class: 'pal' }, img(values.friend[pal.friend])); seat.append(one); move(one, [{ opacity: 0, transform: 'translateY(-3%)' }, { opacity: 1, transform: 'none' }], { duration: 640 }); }
    ctx.guide(pal ? 'me' : 'nobody');
  }
  paint(ctx.cells);
}

export const views = { name, level, kitchen, travel, drive, calm, me: mine };
