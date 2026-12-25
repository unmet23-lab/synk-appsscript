// 문: 목표와 지금만 내 손으로 찍으면 시험과 하루는 권하는 대로 찍혀 나온다. 첫 동작이 곧 이 앱의 놀이라서 따로 설명하지 않는다.
// 「지금」은 급수만 찍어도 되고, 성적표가 있으면 젤리 숫자판으로 세 영역의 점수를 넣어 4급까지 남은 점수를 본다.
// 표가 다 차면 「시작」이 서고, 바꾸고 싶은 줄은 눌러서 다시 찍는다. 이미 고른 사람이 다시 오면 다 찍힌 표부터 보인다.
import { weeks } from '../content/weeks.json';
import { dayOf } from '../copy.mjs';
import { h } from '../dom.mjs';
import { choicesOf, COURSE, localDay, today } from '../lib/plan.mjs';
import { PARTS, scoreOf } from '../lib/score.mjs';
import { courseOf } from '../lib/weeks.mjs';
import { HELD } from './check.mjs';
import { inkWord, landing, middle, printIn, slotOf } from './paper.mjs';
import { placesOf } from './places.mjs';
import { widthOf } from './stage.mjs';
import { rectOf } from './view.mjs';

const STEPS = ['goal', 'now', 'exam', 'day', 'go'], SEATS = { 3: 'lv3', 2: 'lv2', 0: 'lv0' };
export function createDoor(k) {
  const { T, ui, store, deck, hand, paper, sound } = k, bare = (text) => text.replace(/\u00a0/g, ' ');
  let mem = {};                                                         // 이번에 찍은 것. 말을 바꾸거나 앞줄로 돌아가도 남는다
  /** 말 하나를 자리에 찍고 젤리를 떼어 낸다 */
  async function put(pad, slot, word, { heavy = 1.15, lang = ui.lang, over = slot } = {}) {
    const px = parseFloat(getComputedStyle(slot).fontSize) || parseFloat(getComputedStyle(over.parentNode).fontSize), ink = inkWord(word, px), size = px / pad.px, r = rectOf(over), wide = (widthOf(word) + .06) * px, to = over === slot ? landing(slot, word) : { x: r.left + wide / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    deck.done(pad); await k.until(hand.stamp(pad, to, { heavy, hold: 120, size, fit: to, onTouch() { if (over !== slot) over.replaceWith(slot); printIn(slot, word, { ink }); slot.lang = lang; paper.jolt(1.3); } })); hand.peel(pad);
  }
  const langs = (at) => h('span', { class: 'langs', role: 'group', 'aria-label': T('menu_lang') }, k.LANGS.map((l) => h('button', { type: 'button', class: 'lang', lang: l, 'aria-pressed': String(l === ui.lang), onclick: () => { k.speak(l); k.jump('door', at()); } }, k.LANG_SHORT[l])));
  /** 전에 고른 것 */
  const recall = () => { const { scores, seat, plan } = store.get(), r = scores?.exam === 2 ? scoreOf(2, scores) : null, level = seat?.from === 'check' ? HELD[seat.at] : Object.keys(SEATS).find((n) => SEATS[n] === seat?.from); return { ...(r?.complete && !level ? { now: { total: r.total } } : level !== undefined ? { now: { level: Number(level) } } : {}), ...(plan ? { round: plan.round, blocks: plan.blocks } : {}) }; };
  const nowWord = (now) => bare(now.total !== undefined ? T('k_pts', { n: now.total }) : now.level > 2 ? T('lv', { n: now.level }) : now.level ? T('k_lv12') : T('k_none'));

  return async function door({ from = null, known = null } = {}) {
    const kept = Boolean(store.get().plan); if (!from || (kept && known !== null)) mem = kept ? recall() : {}; else if (from === 'go' && !mem.now) mem = { ...recall(), ...mem };
    let step = from ?? (kept ? (mem.now ? 'go' : 'now') : 'goal'); if (step === 'go' && !mem.now) step = 'now';
    k.where = ['door', { from: step }]; k.back = kept ? () => k.jump('today') : null; k.bar({ close: k.back, tools: [langs(() => ({ from: step }))] });
    const four = bare(T('lv', { n: 4 })), moveTo = (id) => { step = id; k.where = ['door', { from: id }]; }; // 자리에는 그 말의 「4급」을 그대로 찍는다
    if (step === 'goal') { // 첫 장: 토픽 [   ]
      const wide = widthOf(four) + .06, goal = slotOf(wide); await k.lay(k.sheet('goal', T('k_goal'), h('h1', { class: 'huge', vars: { '--n': wide } }, h('span', { class: 'thin' }, 'TOPIK'), h('br', {}), goal)), 'big');
      const [p] = deck.lay([{ word: four, lang: ui.lang }], { big: true, px: k.wide() ? 62 : 46, fine: 2 }), spot = { el: goal, at: () => middle(goal), reach: 90 }; let left = 3; const show = () => { if (goal.isConnected && !p.out && left) { left -= 1; hand.beckon(p, spot); setTimeout(show, 3800); } }; await k.until(deck.press({ to: [spot], coax: 1500, wink: show })); await put(p, goal, four, { heavy: 1.4 }); k.say(four); await k.wait(460); moveTo('now');
    }

    // 둘째 장: 표 한 장에 넷
    const course = courseOf(weeks, today()), now = localDay(), { start, list, pick } = choicesOf({ now, opens: course.open ? now : course.from, rounds: k.calendar.rounds, left: COURSE.blocks - store.get().done.length });
    const rows = {}, cells = {}, note = h('p', { class: 'note' }), asked = h('p', { class: 'asked' }), tell = h('div', { class: 'tell', lang: ui.lang, 'aria-live': 'polite' }, note, asked);
    const row = (id, label) => { rows[id] = slotOf(3.6); cells[id] = h('div', { class: 'cell', 'data-id': id, onclick: () => { if (id !== 'goal' && rows[id].dataset.full && id !== step) k.jump('door', { from: id }); } }, h('dt', { lang: ui.lang }, T(label)), h('dd', {}, rows[id])); return cells[id]; };
    const sheet = k.sheet('ticket', null, h('dl', { class: 'ticket' }, row('goal', 'k_goal_l'), row('now', 'k_now_l'), row('exam', 'k_exam_l'), row('day', 'k_day_l')), tell);
    const snug = () => { const box = sheet.querySelector('.in'); for (const n of ['1', '2']) if (box.scrollHeight > box.clientHeight + 1) sheet.dataset.tight = n; }; // 말이 길어지면 줄 사이를 좁힌다
    const ask = (id, question) => { if (id) moveTo(id); for (const [key, el] of Object.entries(cells)) el.toggleAttribute('data-now', key === id); asked.textContent = question ? T(question) : ''; asked.toggleAttribute('data-big', Boolean(question)); tell.prepend(question ? asked : note); snug(); }; // 물을 때는 물음이 먼저, 다 정한 뒤에는 알려 줄 말이 먼저
    const tellMore = (...kids) => { note.replaceChildren(...kids.flat().filter(Boolean)); snug(); if (note.textContent && !k.calm()) note.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' }); };
    /** 젤리 넷 가운데 하나를 그 줄에 찍는다 */
    const choose = async (id, question, items, best = null) => { ask(id, question); const pads = deck.lay(items.map((x) => ({ lang: ui.lang, ...x }))), slot = rows[id]; if (best > 0 || (best === 0 && pads.length > 1)) pads[best].held.to = .42; return (await k.until(deck.press({ to: [{ el: slot, at: () => middle(slot), reach: 80 }] }))).pad; };
    const stampIn = async (pad, id) => { deck.melt(pad); await put(pad, rows[id], pad.item.word); k.say(pad.item.word); return pad; };
    /** 권하는 값은 옅게 비친다. 「시작」을 누르면 그때 진짜로 찍힌다 */
    const hinted = [], faint = (id, word) => { printIn(rows[id], word, { wet: false }); rows[id].dataset.hint = '1'; cells[id].querySelector('dt').append(h('small', {}, T('k_tip'))); hinted.push(id); }, drop = async (id, word) => { await k.wait(190); faint(id, word); sound.play('key', { gain: .7, rate: .9 }); };
    const settle = async () => { for (const id of hinted) { delete rows[id].dataset.hint; sound.play('stamp', { gain: 1, rate: 1.08 }); paper.jolt(1.1); await k.wait(k.calm() ? 0 : 130); } if (hinted.length) { sound.note(3, .02, 1.2); sound.note(5, .13, 1.4); await k.wait(k.calm() ? 60 : 330); } };

    const exams = list.map((r) => ({ word: bare(dayOf(r.exam, ui.lang)), value: r.round })), best = () => list.find((r) => r.round === mem.round) ?? list.find((r) => r.round === pick) ?? list.at(-1), needOf = (r) => (r?.fits ? r.blocks : COURSE.most), minutes = (n) => bare(T('k_min', { n: n * COURSE.minutes }));
    const words = { goal: four, now: mem.now && nowWord(mem.now), exam: exams.find((x) => x.value === best()?.round)?.word, day: minutes(mem.blocks ?? needOf(best())) };
    const loose = (id) => !kept && ((id === 'exam' && !mem.round) || (id === 'day' && !mem.blocks)); // 처음 온 사람이 아직 제 손으로 정하지 않은 줄
    await k.lay(sheet, step === 'go' ? 'big' : 'four', { trim: () => STEPS.slice(0, STEPS.indexOf(step)).forEach((id) => { if (!words[id]) return; if (loose(id)) faint(id, words[id]); else printIn(rows[id], words[id], { wet: false }); }) });

    let pad = null, seen = null;                                        // 마지막에 말을 건넨 젤리, 점수를 넣고 본 자리
    if (step === 'now' && known !== null) { mem.now = { level: known }; const word = nowWord(mem.now); await k.wait(k.calm() ? 0 : 200); printIn(rows.now, word); sound.play('stamp', { gain: 1.1 }); sound.note(2, .04, 1.2); paper.jolt(1.2); k.say(word); await k.wait(k.calm() ? 0 : 340); } else if (step === 'now') {
      pad = await choose('now', 'k_now_q', [{ word: T('k_score'), value: 'score' }, ...[3, 2, 0].map((n) => ({ word: nowWord({ level: n }), value: n }))]);
      if (pad.value === 'score') { await k.until(hand.push(pad)); deck.done(pad); hand.sink(pad); const r = await points(rows.now, asked); pad = r.pad; mem.now = { total: r.total }; seen = result(r); } else { await stampIn(pad, 'now'); mem.now = { level: pad.value }; seen = pad.value < 3 ? [T('k_low')] : null; }
      store.set({ seat: { at: 4, from: mem.now.total !== undefined ? 'score2' : SEATS[mem.now.level], when: Date.now() } });
    } else if (step === 'exam') { pad = await stampIn(await choose('exam', 'k_exam_q', exams, exams.findIndex((x) => x.value === best()?.round)), 'exam'); mem.round = pad.value; mem.blocks = null; } else if (step === 'day') {
      const need = needOf(best()), sizes = [...new Set([need, 2, 3, 4, 6])].slice(0, 4).sort((x, y) => x - y); tellMore(best() ? T(best().fits ? 'k_need' : 'k_tight', { n: need * COURSE.minutes }) : '');
      pad = await stampIn(await choose('day', 'k_day_q', sizes.map((n) => ({ word: minutes(n), value: n })), sizes.indexOf(need)), 'day'); mem.blocks = pad.value;
    }
    // 권하는 시험과 시간은 스스로 찍히고, 그동안 「시작」이 솟는다
    const chosen = best(), blocks = mem.blocks ?? needOf(chosen), enough = chosen?.fits && blocks >= chosen.blocks, write = () => store.set({ plan: { round: chosen?.round ?? null, start, blocks, at: Date.now() }, ...(store.get().seat ? {} : { seat: { at: 4, from: 'pick', when: Date.now() } }) }); if (kept) write(); // 처음 온 사람은 「시작」을 눌러야 정한 것이다
    const unsure = !kept && known === null && [0, 2].includes(mem.now?.level) && store.get().seat?.from !== 'check', was = step, start_ = k.go.bind(k, T(store.get().done.length ? 'k_to_today' : 'k_start'), { big: true, aside: unsure ? T('k_check') : null }); moveTo('go'); ask(null, null); if (was !== 'go' && !k.wide()) k.rim('big'); const going = start_(); // 젤리가 하나만 남으니 종이가 그만큼 내려온다
    if (was === 'now' && chosen) await Promise.race([going, drop('exam', bare(dayOf(chosen.exam, ui.lang)))]); if (was === 'now' || was === 'exam') await Promise.race([going, drop('day', minutes(blocks))]);
    asked.textContent = T('k_change'); const facts = [T(enough ? 'k_fit' : chosen?.fits ? 'k_need' : 'k_tight', { n: (enough ? blocks : needOf(chosen)) * COURSE.minutes }), seen, T('k_open', { n: course.open })].filter(Boolean), inn = sheet.querySelector('.in');
    do tellMore(facts.flat().filter(Boolean).flatMap((x, i) => (i ? [' ', x] : [x]))); while (inn.scrollHeight > inn.clientHeight + 2 && facts.length > 1 && facts.pop()); // 자리가 모자라면 뒤의 말부터 던다
    if (await going) return ['check']; await settle(); write(); mem = {}; return ['today'];
  };

  /** 점수로 본 자리: 4급까지 남은 점수와 가장 낮은 영역 */
  function result(r) {
    if (r.level >= 4) return [T('k_r4', { level: r.level }), ' ', h('a', { href: placesOf(ui.lang).expiry }, T('r2_done_btn'))];
    if (r.level < 3) return T('k_r0'); const { scores } = store.get(), low = Math.min(...PARTS[2].map((p) => scores[p])), lows = PARTS[2].filter((p) => scores[p] === low);
    return [T('k_r3', { left: r.left }), lows.length === 1 ? ` ${T('k_weak', { part: T(`p_${lows[0]}`) })}` : null];
  }
  /** 세 영역의 점수를 숫자판으로 넣는다. 더 이을 수 없는 수가 되면 저절로 다음 칸으로 간다. 합은 위의 젤리에서 자라고, 그 젤리를 찍으면 끝난다 */
  async function points(slot, asked) {
    const parts = PARTS[2], was = store.get().scores, vals = parts.map((p) => (was?.exam === 2 && Number.isInteger(was[p]) ? String(was[p]) : '')), holes = parts.map(() => slotOf(1.6)); let at = Math.max(0, vals.indexOf('')), fresh = true;
    const box = h('div', { class: 'three' }, parts.map((p, i) => h('button', { type: 'button', lang: ui.lang, onclick: () => { at = i; fresh = true; sound.play('key', { gain: .4 }); draw(); } }, h('small', {}, T(`p_${p}`)), holes[i]))); asked.textContent = T('k_pts_q'); asked.removeAttribute('data-big'); slot.replaceWith(box);
    const paint = (i) => holes[i].replaceChildren(...(vals[i] ? [inkWord(vals[i], parseFloat(getComputedStyle(holes[i]).fontSize))] : [])), total = () => vals.reduce((a, v) => a + Number(v), 0);
    const draw = () => { holes.forEach((el, i) => el.toggleAttribute('data-now', i === at)); deck.grow(vals.some(Boolean) ? bare(T('k_pts', { n: total() })) : ''); if (deck.word) deck.word.held.to = vals.every(Boolean) ? .42 : 0; };
    const onward = () => { const next = vals.findIndex((v, i) => !v && i > at); at = next < 0 ? vals.indexOf('') : next; fresh = false; };
    const onKey = (v) => {
      if (v === 'next') { if (at >= 0 && vals[at]) onward(); }
      else if (v === 'back') { if (at < 0) at = parts.length - 1; else if (!vals[at] && at > 0) at -= 1; vals[at] = vals[at].slice(0, -1); fresh = false; paint(at); }
      else if (at >= 0) { const d = v.slice(-1); let had = fresh ? '' : vals[at]; fresh = false; if (had && (had === '0' || Number(had + d) > 100)) { onward(); had = ''; } if (at >= 0) { vals[at] = had + d; paint(at); if (Number(vals[at]) > 10) onward(); } }
      draw();
    };
    deck.digits({ onKey, next: T('next'), lang: ui.lang }); vals.forEach((_, i) => paint(i)); draw();
    for (;;) {
      const { pad } = await k.until(deck.press({ to: [{ el: box, at: () => middle(box), reach: 90 }] })), miss = vals.indexOf('');
      if (miss >= 0) { hand.home(pad); at = miss; draw(); holes[miss].animate([{ transform: 'none' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-4px)' }, { transform: 'none' }], { duration: 260 }); continue; }
      const scores = { exam: 2, ...Object.fromEntries(parts.map((p, i) => [p, Number(vals[i])])) }, word = bare(T('k_pts', { n: total() })); store.set({ scores }); deck.melt(pad); await put(pad, slot, word, { over: box }); k.say(word); return { ...scoreOf(2, scores), pad };
    }
  }
}
