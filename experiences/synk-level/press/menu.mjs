// 차림: 가끔 바꾸는 것들을 한 장에 모은다. 시험과 시간, 10분 확인, 다른 기기로 옮기기, 화면 언어, 소식 받기, 지우기.
// 기록은 이 기기에만 있다. 옮길 때는 이어 하기 주소(lib/carry.mjs)를 젤리로 찍어 복사하고, 받은 기기는 한 번 묻고 이어 준다.
import { chromeIntentOf, inAppOf, isAndroid } from '../../mongle-app/lib/inapp.mjs';
import { dayOf, LANG_NAMES } from '../copy.mjs';
import { h } from '../dom.mjs';
import { linkOf, MARK, merge, readHash } from '../lib/carry.mjs';
import { COURSE } from '../lib/plan.mjs';
import { splitAfter } from '../lib/text.mjs';
import { inkBlock, middle } from './paper.mjs';
import { placesOf, visit } from './places.mjs';

const UA = navigator.userAgent, OFFER = 'synk.level.offer', AGAIN = 12;
/** 사파리는 7일 동안 열지 않은 쪽의 기록을 지운다. 아이폰과 아이패드의 모든 브라우저와 맥의 사파리가 그렇다. 아이패드의 사파리는 제 이름을 맥이라고 적는다 */
const FORGETS = /iP(hone|ad|od)/.test(UA) || /Macintosh.*Version\/.*Safari\//.test(UA);
/** 지울 때 남기는 것: 화면 언어와 소리 */
const STAYS = new Set(['synk.level.sound', 'synk.level.lang']);

export function createMenu(k) {
  const { T, ui, store, deck, hand, paper, sound } = k, inside = inAppOf(UA), home = () => k.jump(...k.home());
  const byLine = (text) => splitAfter(text, /([.?!])\s+/g).flatMap((x, i) => [i ? ' ' : null, h('span', { class: 'one' }, x)]);
  /** 이어 하기 주소 */
  const link = () => { const url = new URL(location.pathname, location.href); url.searchParams.set('lang', ui.lang); return linkOf(url.href, store.get()); };
  const dropHash = () => { if (location.hash) history.replaceState(history.state, '', location.pathname + location.search); };

  // ── 차림 ──
  const row = (label, act, held = null) => h('button', { type: 'button', class: 'line_', onclick: () => { sound.play('key', { gain: .5 }); act(); } }, h('span', {}, label), held ? h('b', {}, held) : null);
  const goTo = (name, arg) => () => { k.shut(); k.jump(name, arg); }, out = (href) => () => { k.shut(); visit(href); };
  k.menu = () => {
    const { plan, seat, done } = store.get(), exam = k.calendar.rounds.find((r) => r.round === plan?.round)?.exam, to = placesOf(ui.lang);
    k.open(T('menu'), [h('div', { class: 'lines_', lang: ui.lang },
      row(T('k_plan'), goTo('door'), [exam ? dayOf(exam, ui.lang) : null, plan ? T('k_min', { n: plan.blocks * COURSE.minutes }) : null].filter(Boolean).join(', ') || null),
      row(T('k_check'), goTo('check', { again: true }), seat?.from === 'check' ? (seat.at > 4 ? T('lv', { n: 4 }) : T('lv', { n: Math.max(1, seat.at) })) : null),
      row(T('menu_carry'), goTo('carry')),
      h('div', { class: 'line_' }, h('span', {}, T('menu_lang')), h('span', { class: 'langs', role: 'group', 'aria-label': T('menu_lang') }, k.LANGS.map((l) => h('button', { type: 'button', class: 'lang', lang: l, 'aria-pressed': String(l === ui.lang), onclick: () => { if (l === ui.lang) return; k.speak(l); k.shut(); k.jump('today', { menu: true }); } }, LANG_NAMES[l])))),
      row(T('plan_mock'), out(to.mock)), row(T('plan_notify'), out(to.news)),
      done.length || plan || seat ? row(T('menu_reset'), goTo('reset')) : null, row(T('menu_privacy'), out(to.privacy))),
    h('p', { class: 'fine', lang: ui.lang }, T(store.kept ? 'saved_here' : 'not_saved'), FORGETS && store.kept ? `. ${T('ios_week')}` : null)], null, null, false, ui.lang);
  };

  // ── 옮기기 ──
  /** 주소를 복사한다. 손가락을 뗀 바로 그 순간에 해야 사파리가 허락한다. 답: 되었는지 */
  function copy(href, box) {
    const old = () => { const field = h('textarea', { readonly: true, class: 'vh' }); field.value = href; document.body.append(field); field.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* 막혔다 */ } field.remove(); if (!ok) { const r = document.createRange(); r.selectNodeContents(box); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } return ok; };
    try { return navigator.clipboard.writeText(href).then(() => true, old); } catch { return Promise.resolve(old()); }
  }
  /** 이어 하기 주소가 파인 자리에 놓여 있고, 젤리로 찍으면 복사된다. save는 기록이 지워지기 쉬운 곳에서 먼저 권할 때다. how는 아이폰에서 사파리로 여는 법을 펼친 때다 */
  async function carry({ save = false, how = false } = {}) {
    k.where = ['carry', { save, how }]; k.back = home; k.bar({ close: home });
    const href = link(), chrome = inside && isAndroid(UA) ? chromeIntentOf(href) : null, move = inside && (save || how), shown = href.replace(/^https?:\/\//, '');
    const [title, text] = move ? [T('out_h'), T(how ? 'out_safari_p' : 'carry_out')] : save ? [T('carry_save_h'), `${T(store.kept ? 'ios_week' : 'not_saved')} ${T('carry_save_p')}`] : [T('carry_h'), T(inside ? 'carry_out' : 'carry_p')];
    if (how) history.replaceState(history.state, '', href); // 그 앱의 차림은 지금 주소를 그대로 연다. 여는 법을 보이는 동안에만 주소에 기록을 붙인다
    const box = h('p', { class: 'address dent', lang: 'en' }, h('span', {}, shown)), sheet = k.sheet(move ? 'steps bare' : 'steps', null, [h('h1', { class: 'title', lang: ui.lang }, title), h('p', { class: 'note', lang: ui.lang }, byLine(text)), move ? null : box]);
    try {
      await k.lay(sheet, 'big'); if (move) { const word = chrome ? 'out_chrome' : how ? 'close' : 'out_safari', other = how ? null : T('out_stay'); if (await k.go(T(word), { big: true, aside: other }) || word === 'close') return k.home(); if (chrome) { visit(chrome); await k.wait(1500); return ['carry', { save }]; } return ['carry', { save, how: true }]; }
      let copied = null; const items = () => [{ word: T('carry_copy'), lang: ui.lang, now: () => { copied = copy(href, box); } }, chrome ? { word: T('out_chrome'), lang: ui.lang } : null];
      for (let done = false; ;) {
        const [one, two] = items(), pads = done ? deck.lay([{ word: T('close'), lang: ui.lang }], { big: true }) : two ? deck.pair(one, two) : deck.lay([one], { big: true }), spot = { el: box, at: () => middle(box), reach: 100 };
        const { pad } = await k.until(deck.press({ to: done ? [] : [spot] })); if (done) { deck.done(pad); await k.until(hand.push(pad)); hand.sink(pad); return k.home(); }
        if (pad === pads[1]) { hand.push(pad); visit(chrome); await k.wait(1500); return ['carry', { save }]; }
        const w = box.offsetWidth, tall = box.offsetHeight, ink = inkBlock(w, tall, 12), ok = await k.until(copied ?? copy(href, box)); deck.melt(pad); deck.done(pad);
        await k.until(hand.stamp(pad, middle(box), { heavy: 1.5, hold: 120, fit: { w: w - .16 * tall, h: tall }, onTouch() { paper.jolt(1.6); if (ok) { ink.classList.add('block'); box.prepend(ink); box.dataset.done = '1'; box.lastElementChild.textContent = T('carry_copied'); box.lang = ui.lang; sound.note(3, .05, 1.3); sound.note(5, .16, 1.5); } } })); hand.peel(pad); k.say(ok ? T('carry_copied') : ''); done = true; await k.wait(k.calm() ? 100 : 420);
      }
    } finally { if (how) dropHash(); }
  }
  /** 기록이 지워지기 쉬운 곳에서 공부하면 첫 공부를 끝낸 뒤에 한 번, 그 뒤로는 공부 열두 개마다 한 번, 열린 공부를 다 끝냈을 때 한 번 더 권한다. 주소에는 그때까지 한 것만 들어 있어 한 번으로는 모자란다 */
  k.offer = () => {
    const { done } = store.get(), last = Number(k.keep.get(OFFER) ?? -AGAIN), all = k.units.length > 0 && done.length >= k.units.length * (COURSE.blocks / COURSE.weeks);
    if (!done.length || done.length < last + (all ? 1 : AGAIN) || !(inside || FORGETS || !store.kept)) return false; k.keep.set(OFFER, String(done.length)); return true;
  };
  /** 이어 하기 주소로 왔다. 언제나 한 번 묻고 주소에서 지운다. 답: 다음에 설 화면 */
  async function receive() {
    const theirs = readHash(location.hash), mine = store.get(); k.where = ['receive']; k.back = null; k.bar();
    if (!theirs) { await k.lay(k.sheet('steps bare', null, h('h1', { class: 'title', lang: ui.lang }, byLine(T('carry_bad')))), 'big'); await k.go(T('close'), { big: true }); dropHash(); return k.home(); } // 메신저에서 옮기다 뒤가 잘린 주소다. 말없이 첫 화면을 보이면 기록이 사라진 줄 안다
    const joined = merge(mine, theirs); if (!joined.news) { dropHash(); return k.home(); }
    const n = joined.data.done.length, came = joined.data.done.filter((x) => !mine.done.includes(x)).sort().at(-1), here = mine.done.length || mine.now || mine.plan || mine.seat;
    await k.lay(k.sheet('steps bare', null, [h('h1', { class: 'title', lang: ui.lang }, byLine(n ? T('carry_ask', { n }) : T('carry_ask0'))), mine.done.length ? h('p', { class: 'note', lang: ui.lang }, byLine(T('carry_sum'))) : null]), 'big');
    const no = await k.go(T('carry_yes'), { big: true, aside: T(here ? 'k_as_is' : 'carry_no') }); dropHash(); if (!no) store.set({ ...joined.data, check: null, ...(came ? { moved: came.slice(0, 3) } : {}) }); return k.home();
  }
  k.received = () => location.hash.startsWith(MARK); addEventListener('hashchange', () => { if (k.received()) { k.shut(); k.jump('receive'); } });

  // ── 지우기 ──
  async function reset() {
    k.where = ['reset']; k.back = home; k.bar({ close: home }); await k.lay(k.sheet('steps bare', null, [h('h1', { class: 'title', lang: ui.lang }, T('menu_reset')), h('p', { class: 'note', lang: ui.lang }, byLine(T('reset_ask')))]), 'big');
    if (!await k.go(T('reset_no'), { big: true, aside: T('reset_yes') })) return k.home();
    store.clear(); for (const key of k.keep.all()) if (key.startsWith('synk.level.') && !key.startsWith('synk.level.v1') && !STAYS.has(key)) k.keep.drop(key); k.forget?.(); return ['door'];
  }
  return { carry, receive, reset };
}
