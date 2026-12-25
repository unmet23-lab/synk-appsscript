// 오늘: 하루의 칸(15분 공부 몇 번)이 종이에 파여 있고, 공부를 마칠 때마다 제 손으로 도장을 찍는다. 다 찍으면 오늘 찍은 말로 포스터가 나온다.
import { dayLong } from '../copy.mjs';
import { h } from '../dom.mjs';
import { waysOf } from '../lib/game.mjs';
import { COURSE, localDay } from '../lib/plan.mjs';
import { leftOf, placeOf, todayOf } from '../lib/unit.mjs';
import { fileAt } from './files.mjs';
import { inkWord, middle, printIn, slotOf } from './paper.mjs';
import { plateOf } from './plate.mjs';
import { litOf } from './soak.mjs';
import { offers, piecesOf, planOf, plainOf, print, runsOf, save } from './poster.mjs';
import { linesOf } from './study.mjs';
import { widthOf } from './stage.mjs';
import { mark } from './marks.mjs';
import { placesOf, visit } from './places.mjs';
import { hang, hung } from './wall.mjs';
import { rectOf, view } from './view.mjs';
import { filmOf, seat } from './way.mjs';

/** 하루의 칸을 다 찍으면 선생님 도장의 말이 된다. 칸의 수에 맞춰 토막 낸다 */
const PRAISE = [[], ['참 잘했어요'], ['참 잘', '했어요'], ['참', '잘', '했어요'], ['참', '잘', '했어', '요'], ['참', '잘', '했', '어', '요'], ['정', '말', '잘', '했', '어', '요'], ['정', '말', '참', '잘', '했', '어', '요']];
export const praise = (n) => PRAISE[n] ?? [...PRAISE[7], ...Array(Math.max(0, n - 7)).fill('꾹')];
/** 다 찍으면 읽히는 말. 한 칸뿐이면 그 칸이 곧 온전한 말이다 */
export const phrase = (n) => (n > 6 ? '정말 참 잘했어요' : n > 5 ? '정말 잘했어요' : '참 잘했어요');
const DAYS = 'synk.level.days';
/** 열린 과정을 다 끝낸 날의 사진: 시험을 보는 달의 교정에서 친구들이 손을 흔든다 */
const YARD = { 4: 'april', 5: 'may', 7: 'july', 10: 'october' }, MOST = 7; // 하루의 칸은 일곱까지만 보인다. 더 하면 앞의 것부터 자리를 내준다
/** 내일의 띠에 앉힐 그림. 그림의 이 점(가로, 세로 0~1)을 띠의 이 점에 놓고, 띠의 높이에 그림 높이의 이만큼을 담는다. 왼쪽은 글이 앉도록 종이로 비워진다. 노래는 노란 천이 글의 바탕이라 고르는 화면처럼 앉힌다 */
const STRIP = { road: [.5, .652, .77, .55, .26], kitchen: [.5, .595, .78, .56, .40], paper: [.5, .5, .80, .52, .62] };
export function createToday(k) {
  const { T, L, ui, store, units, deck, hand, paper, sound } = k;
  const sortOf = (id) => { const { unit, day, part } = placeOf(id), d = units.find((u) => u.unit === unit)?.days[day - 1]; return part === 'learn' && d?.listen ? 'listen' : part === 'take' ? (d?.take?.kind === 'read' || d?.read ? 'read' : 'listen') : part === 'make' ? (d?.make?.kind === 'speak' ? 'speak' : 'write') : part; };
  /** 공부한 날의 수. 오늘 아직 하지 않았으면 오늘이 그다음 날이다. did가 참이면 오늘을 센다 */
  let days = null; k.forget = () => { days = null; };
  function dayCount(did) {
    const now = localDay(); if (!days) { try { days = JSON.parse(k.keep.get(DAYS)); } catch { days = null; } if (!Number.isInteger(days?.n)) { const s = store.get(); days = { n: Math.ceil(s.done.length / (s.plan?.blocks ?? 2)), last: did && s.done.length > 1 ? now : '' }; } } // 전에 쓰던 사람은 끝낸 공부의 수로 짐작한다
    if (did && days.last !== now) { days = { n: days.n + 1, last: now }; } k.keep.set(DAYS, JSON.stringify(days)); return days.n + (days.last === now ? 0 : 1);
  }
  /** 「1일째」의 숫자와 앞뒤 말 */
  const around = (n) => { const [before, after] = T('k_day_n', { n: '\u0001' }).split('\u0001'); return [before.trim(), String(n), after.trim()]; };
  const leftDays = () => { const plan = store.get().plan, r = k.calendar.rounds.find((x) => x.round === plan?.round); return r ? Math.round((Date.parse(r.exam) - Date.parse(localDay())) / 864e5) : null; };

  /** 오늘 이야기: 벌어지는 곳의 사진, 단원의 이름, 어디서 언제. 되살리기 앞에서는 뒤이어 만날 장면을 미리 보인다 */
  const taleOf = (id) => {
    if (!id) return null; const { unit, day, part } = placeOf(id), u = units.find((x) => x.unit === unit), d = u?.days[day - 1]; if (!d) return null;
    const first = d.scenes?.[0], at = part === 'take' ? d.take : part === 'make' ? d.make : first ?? d.take, place = (at ?? d.make)?.place; if (!place) return null;
    return { place, title: L(u.title), where: at && at === first ? [ui.lang, L(first.where)] : at && at === d.take && at.title ? ['ko', at.title] : null };
  };

  /** 하루를 마친 종이의 맨 아래에 비치는 내일. 놀이면 그 놀이의 움직이는 그림이, 장면과 듣기와 읽기면 그곳의 먹빛 사진이 함께 선다. 누르면 지금 바로 이어 한다. 답: el과 lay(자리가 정해진 뒤 그림을 앉힌다), show(펼친다) */
  function morrow(id, done) {
    const { list, best } = waysOf(id, units, done), { unit, day, part } = placeOf(id), d = units.find((x) => x.unit === unit)?.days[day - 1], sort = sortOf(id), at = part === 'learn' ? d?.scenes?.[0] : part === 'take' ? d?.take : part === 'make' ? d?.make : null;
    const line = list.length ? T(`k_next_${best}`) : at?.where ? T('k_next_scene', { where: L(at.where).split(',')[0] }) : at?.place ? T(`k_next_${sort}`) : d?.read && part !== 'recall' ? T('k_next_exam') : T('k_next_paper'), title = at?.title ?? null;
    const name = list.length ? best : at?.place ? 'room' : 'paper', film = name === 'room' ? null : filmOf(name), plate = film ? null : plateOf(fileAt(`/img/room-${at.place}-1200.webp`), { focus: [.5, .74], calm: k.calm() }), say = h('span', { class: 'when' }, title ? h('small', { lang: ui.lang }, line) : null, h('b', { lang: title ? 'ko' : ui.lang }, title ?? line));
    const pane = h('i', { class: 'pane' }, film?.pic ?? plate.el), el = h('button', { type: 'button', class: 'morrow', 'data-way': name, onclick: () => { sound.play('key', { gain: .8 }); k.jump(list.length ? 'way' : 'study', { id }); } }, pane, say);
    return {
      el, lay() { if (plate) { plate.lay(); return; } const w = el.clientWidth, H = el.clientHeight, [px, py, tx, ty, part] = STRIP[name] ?? [], scale = Math.max(H / (760 * part), (tx - .2) * w / (1280 * px)), [x, y, s] = STRIP[name] ? [w * tx - 1280 * px * scale, Math.min(0, Math.max(H - 760 * scale, H * ty - 760 * py * scale)), scale] : seat(name, { x: 0, y: 0, w, h: H }, 'tall', false, say.offsetTop + say.offsetHeight + 5); film.pic.style.transform = `translate(${x}px, ${y}px) scale(${s})`; },
      show() { if (k.calm()) return; film?.roll(); el.animate([{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 560, delay: 260, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }); },
    };
  }

  async function today({ just = null, asked = 0, right = 0, menu = false } = {}) {
    if (!just && !menu && k.offer()) return ['carry', { save: true }];
    k.where = ['today']; k.back = null; k.bar({ tools: [hung(k.keep).length ? h('button', { type: 'button', class: 'tool', 'aria-label': T('k_wall'), onclick: () => { k.jump('wall'); } }, mark('wall')) : null, h('button', { type: 'button', class: 'tool', 'aria-label': T('menu'), onclick: () => k.menu() }, mark('menu'))].filter(Boolean) });
    const s = store.get(), names = units.map((u) => u.unit), t = todayOf({ units: names, done: s.done, blocks: s.plan?.blocks ?? 2, day: s.day, now: localDay() }); store.set({ day: t.day });
    const did = t.did ? s.done.slice(-t.did) : []; if (just && !did.includes(just)) did.push(just);
    const cells = [...did, ...leftOf(names, s.done).slice(0, Math.max(0, t.cells - did.length))].slice(0, Math.max(t.cells, did.length, 1)).slice(-MOST), n = dayCount(Boolean(just)), [before, big, after] = around(n), left = leftDays();
    const slots = new Map(cells.map((id) => [id, slotOf(1)])), said = praise(cells.length), wides = said.map((w) => widthOf(w) + .44), GAP = 7, W = k.wide() ? 440 : view.w - 52, fs = Math.min(k.wide() ? 66 : 56, (W - GAP * (cells.length - 1)) / wides.reduce((a, b) => a + b, 0)), num = h('span', { class: 'num' }, slotOf(widthOf(big) + .02)), wide = k.wide();
    const task = T('k_card', { word: phrase(cells.length) });
    const ended = !just && !t.next, wants = ended && (s.going || s.sent.includes('level_keep_going')); // 열린 공부를 다 끝냈다. 다음 과정을 이어 하고 싶은지 먼저 묻고, 답한 뒤에 소식 받는 길을 연다
    const tell = just ? (asked ? T('k_result', { n: asked, right }) : T('k_result0')) : ended ? T(wants ? 'end_thanks' : 'end_ask') : t.rest && !did.length ? T('today_rest_h') : t.over ? T('k_done') : null, next = t.over && !just && t.next ? morrow(t.next, s.done) : null;
    const list = h('ol', { class: 'cells', vars: { 'grid-template-columns': wides.map((w) => `${w * fs}px`).join(' '), 'column-gap': `${GAP}px`, '--fs': `${fs}px` } }, cells.map((id) => h('li', { 'data-now': id === (just ?? t.next) || null }, slots.get(id), h('span', { lang: ui.lang, 'data-still': true }, T(`k_part_${sortOf(id)}`), cells.length < 5 ? h('small', {}, T('k_min', { n: COURSE.minutes })) : null))));
    const month = Number(k.calendar.rounds.find((r) => r.round === s.plan?.round)?.exam.slice(5, 7)), tale = ended ? { src: YARD[month] ?? 'winter', title: T('end_h') } : taleOf(just ?? (t.over ? did.at(-1) : t.next) ?? did.at(-1)), done = Math.min(did.length, cells.length), plate = tale ? plateOf(fileAt(`/img/${tale.src ?? `room-${tale.place}`}-1200.webp`), { lit: litOf(done - (just ? 1 : 0), cells.length), dir: wide ? [1, .8] : [.18, 1], seed: (tale.src ?? tale.place).length, calm: k.calm() }) : null, day = h('h1', { class: 'day', 'aria-label': T('k_day_n', { n }) }, before ? h('small', {}, before) : null, num, after ? h('small', {}, after) : null), pic = h('div', { class: 'pic' }, plate?.el ?? null, day);
    const sheet = k.sheet('today', null, [h('div', { class: 'dated', lang: ui.lang }, h('b', {}, dayLong(localDay(), ui.lang, view.w < 420)), h('span', {}, left > 0 ? T('k_left', { n: left }) : '')), wide ? null : pic, h('div', { class: 'tale', lang: ui.lang }, tale ? h('b', {}, tale.title) : null, tell ? h('span', {}, tell) : tale?.where ? h('span', { lang: tale.where[0] }, tale.where[1]) : null), cells.length ? list : null, just ? h('p', { class: 'top low', lang: ui.lang }, task.split(/「([^」]*)」/).map((x, i) => (i % 2 ? h('b', { lang: 'ko' }, x) : x))) : null, next?.el ?? null]); if (just) sheet.dataset.just = '1'; if (next) sheet.dataset.over = '1';
    if (wide) sheet.append(pic);
    // 큰 숫자는 사진 속 빈 벽의 크기에 맞춘다
    const trim = () => { plate?.lay(); next?.lay(); const small = [...day.querySelectorAll('small')].reduce((sum, el) => sum + el.offsetWidth + 10, 0); num.style.fontSize = `${Math.min(pic.offsetHeight * (wide ? .5 : .52), (pic.offsetWidth - day.offsetLeft * 2 - small) / widthOf(big))}px`; };
    next?.show(); await k.lay(sheet, next ? 'duo' : 'big', { trim }); printIn(num.firstChild, big, { wet: false }); cells.forEach((id, i) => { const slot = slots.get(id); if (did.includes(id) && id !== just) { printIn(slot, said[i], { wet: false }); return; } const faint = inkWord(said[i], parseFloat(getComputedStyle(slot).fontSize), { wet: false }); faint.classList.add('soon'); slot.append(faint); }); // 아직 찍지 않은 칸에도 그 칸에 들 글자가 옅게 비친다
    if (just) {
      let poured = null; const word = said[cells.indexOf(just)], slot = slots.get(just), px = parseFloat(getComputedStyle(slot).fontSize), [p] = deck.lay([{ word, say: task.replace(/[「」]/g, '') }], { big: true, like: { w: slot.offsetWidth, h: slot.offsetHeight, px } }), ink = inkWord(word, px), size = px / p.px, end = litOf(done, cells.length); // 젤리는 찍힐 칸과 같은 꼴이다
      await k.until(deck.press({ to: [{ el: slot, at: () => middle(slot), reach: 90 }] })); deck.done(p);
      await k.until(hand.stamp(p, middle(slot), { heavy: 1.6, hold: 140, size, fit: { w: slot.offsetWidth, h: slot.offsetHeight }, onTouch() { paper.jolt(1.7); printIn(slot, word, { ink }); sound.play('seal', { gain: .9 }); poured = plate?.pour(end, t.over ? 1900 : 900); for (const [n_, at, gain] of t.over ? [[0, .16, 1.3], [2, .34, 1.35], [3, .52, 1.4], [4, .72, 1.45], [5, .94, 1.6], [7, 1.22, 1.9]] : [[3, .14, 1.3], [5, .26, 1.5]]) sound.note(n_, at, gain); } })); hand.peel(p); sheet.querySelector('.low')?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }); // 안내 줄의 자리는 남겨 둔다. 빼면 종이가 내려앉아 도장이 어긋나 보인다
      if (t.over && !k.calm()) { await k.wait(560); k.acts.play(list, [['cheer', null, 0]], { soft: .5 }); await k.until(deck.pause(Promise.all([poured, hand.wait(1700)]))); } else await k.wait(800); // 하루를 다 마치면 색이 온 사진에 번지는 동안 찍은 말이 차례로 뛰어오른다. 잉크를 누르면 바로 넘어간다
      if (t.over) return ['poster', { n }];
      return ['today'];
    }
    if (menu) k.menu(); if (ended) { if (await k.go(T(wants ? 'k_mail' : 'end_yes'), { aside: T('w_games'), big: true })) return ['way']; if (wants) { visit(placesOf(ui.lang).news); await k.wait(1200); } else store.set({ going: true }); return ['today']; }
    const pick = Boolean(t.next) && s.now?.id !== t.next && waysOf(t.next, units, s.done).list.length > 0; // 곧 놀이를 고르는 되살리기라면 딴 길을 따로 세우지 않는다
    if (await k.go(t.over ? T('k_more') : s.now?.id === t.next ? T('k_resume') : T(`k_part_${sortOf(t.next)}`), { aside: pick && !t.over ? null : T('w_games'), even: Boolean(next), big: true })) return ['way']; // 놀기는 언제든 한 판 하러 가는 길이다
    return [pick ? 'way' : 'study', { id: t.next }]; // 하던 공부는 바로 잇고, 새 되살리기는 무엇으로 할지 고른다
  }

  /** 포스터에서 고른 말이 찍힐 빈자리 */
  const roomOf = (r) => h('span', { class: 'slot room', vars: { left: `${r.x - r.px * .04}px`, top: `${r.y}px`, width: `${r.w + r.px * .08}px`, height: `${r.tall}px` } });
  /** 오늘의 한 문장을 고른다. 오늘 찍은 문장 셋이 작은 포스터로 짜여 있다. 답: 고른 문장과 그 낱말마다의 지금 자리 */
  async function choose(three) {
    const made = three.map((x) => ({ ...x, el: h('button', { type: 'button', class: 'band', lang: 'ko', 'aria-label': plainOf(x.ko) }, h('span', { class: 'poster' })) })), hit = new Promise((r) => { for (const m of made) m.el.addEventListener('click', () => r(m)); });
    const trim = () => made.forEach((m) => { const box = m.el.firstChild; m.pieces = piecesOf(planOf(m.ko, box.clientWidth, box.clientHeight)); box.append(...m.pieces.map((r) => m[r.hot ? 'word' : 'rest'] = print(r))); });
    deck.clear(); await k.lay(k.sheet('offer', T('k_offer'), h('div', { class: 'bands', vars: { '--n': made.length } }, made.map((m) => m.el))), 'tall', { trim }); deck.rows = () => made.map((m) => m.el);
    let done = false; (async () => { for (const ms of [1500, 5200]) { await k.wait(ms); if (done || k.calm()) return; made.forEach((m, i) => m.word.animate([{ transform: 'none' }, { transform: 'translateY(-9px) rotate(-1.6deg)', offset: .4 }, { transform: 'none' }], { duration: 430, delay: i * 170, easing: 'cubic-bezier(.3,0,.2,1)' })); } })().catch(() => {}); // 가만히 있으면 굵은 말들이 차례로 손을 든다
    const m = await k.until(hit), at = rectOf(m.el.firstChild); done = true; deck.rows = null; sound.play('key', { gain: .8 }); return { ...m, from: m.pieces.map((r) => ({ x: at.left + r.x, y: at.top + r.y, w: r.w, tall: r.tall, px: r.px })) };
  }
  /** 고른 문장이 그 자리에서 포스터로 자란다. 내가 찍었던 말은 젤리로 부풀어 잉크로 뛰어내리고, 그 빈자리와 나머지 낱말은 저마다 큰 판의 제자리로 옮겨 가며 커진다 */
  async function grow({ from, el, hot }, over, { box, plan, slot, look }) {
    const at = rectOf(box), pieces = piecesOf(plan), was = from[pieces.findIndex((r) => r.hot)], all = pieces.map((r) => (r.hot ? slot : print(r))); all.forEach((x, i) => { const r = pieces[i], pad = r.hot ? [r.px * .04, 0] : [r.px * .10, r.px * .10]; x.style.transformOrigin = `${pad[0]}px ${pad[1]}px`; });
    box.append(...all); const moves = all.map((x, i) => { const r = pieces[i], a = from[i]; return x.animate([{ transform: `translate(${a.x - at.left - r.x}px, ${a.y - at.top - r.y}px) scale(${a.px / r.px})` }, { transform: 'none' }], { duration: 620, delay: 110 + i * 26, easing: 'cubic-bezier(.55, 0, .12, 1)', fill: 'backwards' }).finished; });
    for (const x of box.closest('.in').querySelectorAll('.top, .imprint')) x.animate([{ opacity: 0 }, { opacity: 0, offset: .45 }, { opacity: 1 }], { duration: 760 });
    el.style.visibility = 'hidden'; over.leave(); const [p] = deck.lay([{ word: hot, from: (pad) => ({ at: { x: was.x + was.w / 2, y: was.y + was.tall / 2 }, size: was.px / pad.px, fit: { w: was.w + was.px * .08, h: was.tall } }) }], look);
    setTimeout(() => sound.play('slide', { gain: .55, rate: .9 }), 110); await k.until(Promise.all(moves)); sound.play('land', { gain: .5, rate: .8 }); paper.jolt(.9); return p;
  }
  k.poster = async ({ n }) => {
    k.where = ['today']; k.bar(); const day = localDay(), three = offers(linesOf(k), k.acts.of, { seed: n }); if (!three.length) return ['today'];
    const mine = three.length > 1 ? await choose(three) : three[0], { id = null, ko, hot } = mine, over = mine.from && !k.calm() ? {} : null, sheet = k.sheet('poster', T('k_poster'), h('div', { class: 'poster' })), box = sheet.querySelector('.poster'), tip = h('div', { class: 'imprint', lang: ui.lang }, T('k_last')); sheet.querySelector('.in').append(tip);
    await k.lay(sheet, 'big', { over }); const plan = planOf(ko, box.clientWidth, box.clientHeight), runs = plan.rows.flatMap(runsOf), end = runs.find((r) => r.hot), slot = roomOf(end), look = { big: true, px: Math.max(34, Math.min(66, end.px / 2.3)), fine: 2.6 }; let p;
    // 고를 것이 하나뿐이면 가는 말이 위에서부터 다다닥 찍히고, 내가 고른 말의 자리만 비어 있다
    if (over) p = await grow(mine, over, { box, plan, slot, look }); else { for (const r of runs) { if (r.hot) { box.append(slot); continue; } box.append(print(r)); if (!k.calm()) { sound.play('stamp', { gain: .4 + .4 * Math.min(1, r.px / 100), rate: 1.3 - Math.min(.45, r.px / 260) }); paper.jolt(.3 + r.px / 150); await k.wait(118); } } [p] = deck.lay([{ word: hot }], look); }
    await k.until(deck.press({ to: [{ el: slot, at: () => middle(slot), reach: 130 }], coax: 5000 })); const el = print(end, { wet: true }); deck.done(p);
    await k.until(hand.stamp(p, middle(slot), { heavy: 2, hold: 170, size: end.px / p.px, fit: { w: end.w + end.px * .08, h: end.tall }, onTouch() { paper.jolt(2.4); slot.replaceWith(el); setTimeout(() => el.querySelector('.wet')?.remove(), 1500); sound.play('seal'); sound.note(3, .14, 1.4); sound.note(5, .25, 1.6); sound.note(7, .38, 1.8); } })); hand.peel(p);
    hang(k.keep, { n, on: day, id, ko }); tip.replaceChildren(h('b', {}, dayLong(day, ui.lang, view.w < 420)), h('span', {}, T('k_day_n', { n }))); if (!k.calm()) tip.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
    await k.wait(420); const move = () => k.acts.play(box, k.acts.of({ id, ko })); move(); box.addEventListener('click', move); await k.wait(500); k.where = ['today']; // 다 찍히면 그 말이 제 뜻대로 움직인다. 누르면 다시 움직인다
    const [keep, shut] = deck.lay([{ word: T('k_save'), lang: ui.lang }, { word: T('close'), lang: ui.lang }]);
    for (let pad; pad !== shut;) { ({ pad } = await k.until(deck.press())); if (pad === keep) { save(ko, { day: dayLong(day, ui.lang), n: T('k_day_n', { n }), title: T('k_poster') }); await k.until(hand.push(keep)); keep.held.to = 0; k.stage.wake(); } }
    await k.until(hand.push(shut)); return ['today'];
  };
  return today;
}
