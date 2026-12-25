// 10분 확인: 여덟에서 열두 물음으로 시작할 급을 찾는다. 오르내리는 셈은 lib/check.mjs가 하고, 여기서는 손이 할 일을 정한다.
// 네 급이 계단으로 파여 있다. 첫 장에서 노란 불이 계단을 한 번 오르고, 다 풀면 지나온 급이 아래에서부터 까맣게 찍히고, 시작할 급은 제 손으로 찍는다.
// 답을 찍어도 맞았는지는 알리지 않는다. 하던 것은 물음마다 남아서 닫았다 열면 그 물음부터 잇는다.
import { h } from '../dom.mjs';
import { answer, begin, canResume, loseSound, readSet, where } from '../lib/check.mjs';
import { fileAt } from './files.mjs';
import { inkBlock, inkWord, printIn, slotOf } from './paper.mjs';
import { placesOf, visit } from './places.mjs';
import { rectOf } from './view.mjs';

const LEVELS = [1, 2, 3, 4];
/** 시작할 자리(1~5)마다 표의 「지금」에 적힐 급: 4급에서 시작하면 지금은 3급이다 */
export const HELD = { 5: 4, 4: 3, 3: 2, 2: 2, 1: 0, 0: 0 };

export function createCheck(k) {
  const { T, ui, store, deck, hand, paper, sound } = k, bare = (text) => text.replace(/\u00a0/g, ' '); let set = null;
  const lv = (n) => bare(T('lv', { n })), begun = () => { const s = store.get(); return Boolean(s.done.length || s.now || s.plan); }, home = () => (begun() ? ['today'] : ['door', { from: 'go' }]), leave = () => k.jump(...home());
  /** 문항표를 받는다 */
  const bring = async () => { set ??= await k.fetched(fileAt('/check.json'), readSet, leave); };

  /** 네 급의 계단. 1급이 맨 아래에 가장 길게 놓이고, 오를수록 오른쪽으로 들어간다 */
  function stairs() {
    const steps = LEVELS.map((n) => { const slot = slotOf(0); return { n, slot, el: h('li', { vars: { '--i': n - 1 } }, slot, h('span', { class: 'lv', lang: ui.lang }, lv(n))) }; });
    return { steps, el: h('ol', { class: 'stairs' }, [...steps].reverse().map((s) => s.el)) };
  }

  // ── 첫 장 ──
  async function intro() {
    const kept = store.get().check, again = canResume(set, kept), { steps, el } = stairs(), { step, of } = again ? where(set, kept) : {};
    k.bar({ at: step, of, close: leave }); await k.lay(k.sheet('steps', T('k_check'), [h('h1', { class: 'title', lang: ui.lang }, T('check_h')), el, h('p', { class: 'note', lang: ui.lang }, T('check_p'))]), 'big');
    const going = k.go(T(again ? 'k_resume' : 'check_start'), { big: true, aside: again ? T('check_restart') : null }); going.catch(() => {});
    if (!k.calm()) (async () => { await k.wait(260); for (const s of steps) { s.el.dataset.lit = '1'; sound.play('key', { gain: .34, rate: .84 + s.n * .1 }); await k.wait(190); delete s.el.dataset.lit; } })().catch(() => {}); // 노란 불이 계단을 한 번 오른다
    const anew = await going; if (again && !anew) return kept;
    const run = begin(set, await hears()); store.set({ check: run }); return run;
  }
  /** 소리가 들리는지 먼저 본다. 안 들리면 듣기 물음이 모두 읽기로 바뀐다 */
  async function hears() {
    k.bar({ close: leave });
    let p = null; const no = h('button', { type: 'button', class: 'dunno', lang: ui.lang, onclick: () => deck.choose({ out: false, no: true }, null) }, T('sound_no')), strip = k.voice.strip({ sound: { url: fileAt('/audio/hello.mp3') } }, k.voice.shaker(() => p), k.wide() ? 150 : k.view.h > 700 ? 118 : 84);
    strip.el.classList.add('loud'); await k.lay(k.sheet('steps', null, [h('h1', { class: 'title', lang: ui.lang }, T('sound_h')), strip.el, h('p', { class: 'note', lang: ui.lang }, T('k_strip')), no]), 'big');
    [p] = deck.lay([{ word: T('sound_yes'), lang: ui.lang }], { big: true }); strip.play();
    const { pad } = await k.until(deck.press()); sound.hush(); if (pad.no) { deck.melt(); return false; } deck.done(pad); await k.until(hand.push(pad)); hand.sink(pad); return true;
  }

  // ── 물음 ──
  /** 물음 하나. 답: 고른 줄, 모르면 null, 소리를 못 받았으면 'lost' */
  async function ask(at, swapped) {
    const item = set.items.get(at.id), [, step] = k.wayOf({ q: { ask: item.question, passage: item.passage, options: item.choices, sound: item.audio ? { url: `./${item.audio}` } : null } }), dunno = h('button', { type: 'button', class: 'dunno', lang: ui.lang, onclick: () => deck.choose({ out: false, dunno: true }, null) }, T('check_dunno'));
    let pad = null; const { sheet, rows, spots, word, heard, lay, miss } = k.leaf(step, () => pad, dunno); if (swapped) k.slip(T('sound_swap'));
    k.bar({ at: at.step, of: at.of, close: () => { if (canResume(set, store.get().check)) k.slip(T(store.kept ? 'check_quit' : 'not_saved')); leave(); } });
    await lay(); [pad] = deck.lay([{ word, say: word }]); deck.rows = () => [...rows, dunno];
    const lost = new Promise((r) => { heard?.play().then((how) => { if (how === 'failed') r('lost'); }); });
    for (;;) {
      const hit = await k.until(Promise.race([deck.press({ to: spots }), lost])); if (hit === 'lost') { deck.melt(); return 'lost'; }
      if (hit.pad.dunno) { sound.hush(); sound.play('key', { gain: .5 }); hand.sink(pad); deck.done(pad); return null; }
      if (!hit.spot) { hand.home(pad); miss(); continue; }
      const { value, el } = hit.spot, w = el.offsetWidth, tall = el.offsetHeight, ink = inkBlock(w, tall); sound.hush(); deck.rows = null; deck.done(pad);
      await k.until(hand.stamp(pad, hit.spot.at(), { heavy: 1.2, hold: 105, fit: { w: w - .16 * tall, h: tall }, onTouch() { paper.jolt(1.2); ink.classList.add('block'); el.prepend(ink); el.dataset.right = '1'; rows.forEach((r) => { r.disabled = true; if (r !== el) r.dataset.dim = '1'; }); dunno.remove(); } }));
      hand.peel(pad); k.say(sheet.querySelector('.row[data-right] span:last-child')?.textContent ?? ''); await k.wait(k.calm() ? 200 : 330); return value;
    }
  }
  /** 적힌 답에서 이어 끝까지 묻고, 다 풀면 시작할 자리로 간다 */
  async function walk(run) {
    k.where = ['check', { going: true }];
    for (let at = where(set, run), swapped = false; ; at = where(set, run)) {
      if (at.over) { store.set({ check: null, seat: { at: at.seat, from: 'check', when: Date.now(), unheard: at.unheard } }); return ['seat', { fresh: true }]; }
      const choice = await ask(at, swapped); swapped = choice === 'lost'; run = swapped ? loseSound(set, run) : answer(set, run, choice); store.set({ check: run });
    }
  }
  /** again은 이미 한 사람이 차림에서 다시 온 것, going은 창의 크기가 바뀌어 하던 물음에 다시 서는 것 */
  async function check({ again = false, going = false } = {}) {
    k.where = ['check', { again }]; k.back = leave; await bring(); const s = store.get(); if (going && s.check && !where(set, s.check).over) return walk(s.check);
    if (!again && !s.check && s.seat?.from === 'check' && !begun()) return ['seat'];
    return walk(await intro());
  }

  // ── 시작할 자리 ──
  /** 이어서 할 일. 큰 젤리와 작은 젤리가 갈 곳: 글이면 다른 쪽의 주소, 배열이면 이 앱의 화면 */
  function onward(at) {
    const to = placesOf(ui.lang), course = ['door', { from: 'now', known: HELD[at] }];
    return { 5: [['k_mock', to.mock], ['k_try4', course]], 4: [['go_plan', course]], 3: [['k_try4', course], ['k_mock', to.mock]], 2: [['k_mock', to.mock], ['k_try4', course]], 1: [['k_mail', to.hangul], ['k_try4', course]] }[at] ?? [['go_plan', course]];
  }
  k.seat = async ({ fresh = false } = {}) => {
    const { at = 4, unheard = 0 } = store.get().seat ?? {}, mine = Math.min(4, Math.max(1, at)), { steps, el } = stairs(), step = steps[mine - 1], [first, more = ''] = T(`seat_${at}`).split('\n'), to = placesOf(ui.lang);
    k.where = ['seat']; k.back = leave; k.bar({ close: leave });
    const link = at === 2 ? ['seat_notify', to.hangul] : at === 1 && ui.lang === 'mn' ? ['seat_card', to.name] : null;
    const tell = h('div', { class: 'tell', lang: ui.lang, 'aria-live': 'polite' }, h('p', { class: 'asked', 'data-big': true }, first), h('p', { class: 'note' }, more), unheard ? h('p', { class: 'note' }, T('seat_listen', { n: unheard })) : null, link ? h('p', { class: 'note' }, h('a', { href: link[1] }, T(link[0]))) : null);
    /** 지나온 급 하나를 까맣게 찍는다 */
    const pass = (s, wet = true) => { const ink = inkBlock(s.el.offsetWidth, s.el.offsetHeight, 10); ink.classList.add('block'); if (!wet) ink.dataset.still = '1'; s.el.prepend(ink); s.el.dataset.done = '1'; };
    /** 시작할 급을 찍는다. 4급 문항까지 다 풀었으면 그 칸도 까맣게 찍힌다 */
    const land = (ink = null) => { if (at > 4) { pass(step, Boolean(ink)); delete step.el.dataset.now; } else { printIn(step.slot, lv(mine), { ink, wet: Boolean(ink) }); step.el.dataset.full = '1'; } };
    if (fresh) tell.style.visibility = 'hidden'; const sheet = k.sheet('steps', at > 4 ? null : T('seat_h'), [el, tell]); await k.lay(sheet, 'big', { print: () => { if (!fresh) { steps.filter((s) => s.n < mine).forEach((s) => pass(s, false)); if (at < 5) step.el.dataset.now = '1'; land(); } } });
    if (fresh) {
      for (const s of steps.filter((x) => x.n < mine)) { await k.wait(k.calm() ? 0 : 230); pass(s); sound.play('stamp', { gain: 1, rate: 1.12 - s.n * .05 }); sound.note(s.n - 1, .03, 1.2); paper.jolt(.8 + s.n * .2); }
      await k.wait(k.calm() ? 0 : 260); step.el.dataset.now = '1'; sound.play('blop', { gain: .5 });
      const word = lv(mine), px = parseFloat(getComputedStyle(step.slot).fontSize), [p] = deck.lay([{ word, lang: ui.lang }], { big: true, px: k.wide() ? 58 : 44, fine: 2 }), box = () => rectOf(at > 4 ? step.el : step.el.querySelector('.lv')), mid = () => { const r = box(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, spot = { el: step.el, at: mid, reach: 110 };
      let left = 2; const show = () => { if (step.el.isConnected && !p.out && left) { left -= 1; hand.beckon(p, spot); setTimeout(show, 3800); } };
      await k.until(deck.press({ to: [spot], coax: 1500, wink: show })); const r = box(), ink = inkWord(word, px); deck.done(p); k.say(word);
      await k.until(hand.stamp(p, mid(), { heavy: 1.9, hold: 150, size: px / p.px, fit: at > 4 ? { w: r.width - .16 * r.height, h: r.height } : { w: r.width + px * .1, h: r.height }, onTouch() { paper.jolt(2); land(ink); sound.play('seal', { gain: .9 }); [[mine - 1, .06], [mine + 1, .18], [mine + 3, .32]].forEach(([n, late]) => sound.note(n, late, 1.5)); } })); hand.peel(p);
      await k.wait(k.calm() ? 60 : 520); tell.style.visibility = ''; if (!k.calm()) [...tell.children].forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 90, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
    }
    const [main, other] = onward(at);
    for (;;) { const goal = (await k.go(T(main[0]), { big: true, aside: other ? T(other[0]) : null }) ? other : main)[1]; if (Array.isArray(goal)) return goal; visit(goal); await k.wait(1200); } // 다른 쪽으로 옮겨 간다. 옮겨 가지 못했거나 돌아왔으면 젤리가 다시 솟는다
  };
  return check;
}
