// 글쓰기와 고치기. 젤리 자판으로 종이에 바로 쓰고, 띄어 쓸 때마다 낱말이 하나씩 종이에 박힌다.
// 꼭 들어갈 말을 쓰면 종이의 그 자리에 저절로 표시가 찍힌다. 기계가 확실히 아는 것만 말하고 맞고 틀림은 매기지 않는다.
import { glue } from '../copy.mjs';
import { h } from '../dom.mjs';
import { cut } from '../lib/text.mjs';
import { plain } from '../lib/unit.mjs';
import { look, spotsOf } from '../lib/write.mjs';
import { createTyper, jamoOf } from './hangul.mjs';
import { inkCheck, middle } from './paper.mjs';
import { view } from './view.mjs';

const numbers = (text) => (String(text).match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
export function createPen(k, s, voice) {
  const { T, L, raw, ui, deck, hand, paper, sound } = k;
  const never = () => k.until(new Promise(() => {}));
  /** 표시 하나를 찍는다 */
  const tick = (slot) => { const ink = inkCheck(26); slot.replaceChildren(ink); setTimeout(() => ink.querySelector('.wet')?.remove(), 1500); };

  // ── 과제: 할 일, 표, 메모, 꼭 들어갈 말 ──
  function given(task) {
    const cells = [], must = task.must.map(({ say, any }) => { const slot = h('span', { class: 'tickbox' }); return { any, slot, on: null, el: h('li', {}, slot, h('span', {}, L(say))) }; });
    const cell = (c, i) => { if (!i) return h('th', { scope: 'row' }, String(c)); const el = h('td', {}, String(c)); cells.push([el, numbers(c)]); return el; }, { table } = task;
    const el = h('div', { class: 'given' }, h('h2', { lang: ui.lang }, L(task.ask)),
      table ? h('table', { lang: 'ko' }, h('caption', {}, table.title, table.unit ? h('span', {}, ` (${table.unit})`) : null), h('thead', {}, h('tr', {}, table.columns.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, table.rows.map((r) => h('tr', {}, r.map(cell))))) : null,
      task.facts?.length ? h('ul', { class: 'facts', lang: 'ko' }, task.facts.map((f) => h('li', {}, glue('ko', f)))) : null,
      ), need = h('div', { class: 'need' }, h('p', { class: 'fine', lang: ui.lang }, T('k_must')), h('ul', { class: 'musts', lang: ui.lang }, must.map((m) => m.el)));
    /** 글에서 찾은 것을 표와 목록에 찍는다. 답: 새로 찾은 것이 있는지 */
    function see(text) {
      const found = look(text, task).must, used = new Set(numbers(text)); let news = 0;
      must.forEach((m, i) => { const was = m.on; m.on = found[i]; if (found[i]) m.any.flatMap(numbers).forEach((v) => used.add(v)); if (was === found[i]) return; if (found[i]) { tick(m.slot); m.el.dataset.done = '1'; if (was === false) news += 1; } else { m.slot.replaceChildren(); delete m.el.dataset.done; } });
      for (const [td, nums] of cells) td.toggleAttribute('data-used', nums.length > 0 && nums.every((v) => used.has(v)));
      return news;
    }
    return { el, need, see };
  }

  // ── 종이에 쓰는 손 ──
  /** 글자리 하나. 기기의 자판을 띄우지 않고 젤리 자판과 컴퓨터 자판을 같은 길로 받는다 */
  function editor(text, task, onchange) {
    const typer = createTyper({ max: 400 }), caret = h('i', { class: 'caret', 'aria-hidden': 'true' }), page = h('div', { class: 'page', lang: 'ko', role: 'textbox', 'aria-multiline': 'true', 'aria-label': T('write_mine'), tabindex: '0' }); let head = text, tail = '', up = false, had = null;
    const all = () => head + typer.text + tail, commit = () => { head += typer.text; typer.clear(); };
    /** 글을 다시 그린다. 띄어 쓴 낱말은 종이에 박히고, 꼭 들어갈 말은 쓰는 순간 굵은 잉크가 된다 */
    function draw(stamp = false) {
      const text = all(), at = text.length - tail.length, [, word, gap] = /(\S*)(\s*)$/u.exec(text.slice(0, at)), to = at - gap.length, from = to - word.length;
      const found = task.must.map((_, i) => spotsOf(text, [i], task)[0] ?? null), fresh = found.map((f, i) => Boolean(f && had && !had[i])); had = found.map(Boolean);
      const ink = (a, b) => { const cuts = [...new Set([a, b, ...found.flatMap((f) => f ?? []).filter((x) => x > a && x < b)])].sort((x, y) => x - y); return cuts.slice(1).map((end, i) => { const n = found.findIndex((f) => f && f[0] <= cuts[i] && end <= f[1]), bit = text.slice(cuts[i], end); return n < 0 ? bit : h('b', { class: fresh[n] ? 'new' : null }, bit); }); };
      page.replaceChildren(...(text ? [...ink(0, from), word ? h('span', { class: stamp ? 'bit new' : 'bit' }, ink(from, to)) : null, gap, caret, ...ink(at, text.length)] : [caret, h('span', { class: 'tip', lang: ui.lang }, T('write_tip'))]).filter(Boolean)); caret.scrollIntoView({ block: 'nearest' });
    }
    const changed = (stamp) => { draw(stamp); onchange(all()); };
    const put = (ch) => { commit(); head += ch; changed(true); }, space = () => { commit(); if (head && !/\s$/.test(head)) { head += ' '; changed(true); } }, back = () => { if (typer.text) typer.back(); else head = [...head].slice(0, -1).join(''); changed(); };
    const place = (i) => { commit(); const t = head + tail; head = t.slice(0, i); tail = t.slice(i); draw(); };
    /** 종이에서 누른 자리가 몇 번째 글자인지 */
    function spotAt(x, y) {
      const p = document.caretPositionFromPoint?.(x, y), r = p ? null : document.caretRangeFromPoint?.(x, y), node = p?.offsetNode ?? r?.startContainer, off = p?.offset ?? r?.startOffset ?? 0; if (!node || !page.contains(node) || node.parentElement.closest('.tip')) return null;
      const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT); let n = 0; while (walk.nextNode()) { if (walk.currentNode === node) return n + off; n += walk.currentNode.length; } return null;
    }
    page.addEventListener('click', (e) => { const i = spotAt(e.clientX, e.clientY); place(i ?? all().length); });
    const rows = (dir) => { const r = caret.getBoundingClientRect(), i = spotAt(r.left + 1, r.top + r.height / 2 + dir * view.k * parseFloat(getComputedStyle(page).lineHeight)); place(i ?? (dir < 0 ? 0 : all().length)); };
    return {
      page, get text() { return all(); }, set(t) { typer.clear(); head = t; tail = ''; changed(); }, draw,
      /** 젤리 자판에서 온 것 */
      strike(v, more = null) {
        if (v === 'shift') { up = !up; deck.shift(up); return; }
        if (v === 'back') back(); else if (v === 'space') { sound.play('key', { gain: .5, rate: .8 }); space(); } else if (v === 'text') put(more); else { typer.type(jamoOf(v, more ?? up)); if (up) { up = false; deck.shift(false); } changed(); }
      },
      /** 컴퓨터 자판의 나머지: 숫자와 부호, 화살표 */
      key(e) {
        const at = head.length + typer.text.length, to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: all().length }[e.key];
        if (to !== undefined) { place(Math.max(0, Math.min(all().length, to))); return true; }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { rows(e.key === 'ArrowUp' ? -1 : 1); return true; }
        if (e.key === 'Delete') { commit(); tail = [...tail].slice(1).join(''); changed(); return true; }
        if (e.key.length !== 1 || /[a-zа-яөүё]/iu.test(e.key)) return false; put(e.key); return true;
      },
    };
  }

  // ── 긴 글 쓰기 ──
  async function write({ task }) {
    const run = s.run(), box = given(task), n = h('b', {}), fill = h('i', { class: 'fill' }), left = h('span', { class: 'clock', role: 'timer' }), meter = h('div', { class: 'meter', lang: ui.lang }, fill, n, h('small', {}, T('write_range', { least: task.least, most: task.most })), task.minutes ? left : null), enough = Math.min(20, task.least); let done = null, later = 0;
    const seen = (text) => { const { length } = look(text, task); n.textContent = T('write_now', { n: length.n }); fill.style.width = `${Math.min(1, length.n / task.least) * 100}%`; meter.toggleAttribute('data-ok', length.ok); meter.toggleAttribute('data-over', length.n > task.most); if (done) deck.offer(done, length.n >= enough); return box.see(text); };
    const save = () => { clearTimeout(later); s.keepRun(); }, ed = editor(run.words.w ?? '', task, (text) => { run.words.w = text; clearTimeout(later); later = setTimeout(save, 500); if (seen(text)) { sound.note(3, .04); paper.jolt(.8); } });
    // 기기의 자판이 편한 사람과 낭독기를 쓰는 사람은 여느 글 칸에 쓴다
    const own = h('button', { type: 'button', class: 'word', onclick: () => { const area = h('textarea', { class: 'area', lang: 'ko', spellcheck: 'false', 'aria-label': T('write_mine'), placeholder: T('write_tip') }); area.value = ed.text; k.open(T('write_mine'), [], [area], () => { ed.set(area.value.trim()); }); area.focus(); } }, T('k_own_keys'));
    const sheet = k.sheet('essay', null, [box.el, box.need, ed.page]); sheet.append(meter); s.bar([own]); await k.lay(sheet, 'desk');
    done = deck.board({ onKey: ed.strike, space: true, marks: true, done: { word: T('write_done'), lang: ui.lang } }); deck.typing = ed.key; ed.draw(); seen(ed.text); if (!ed.text) sheet.querySelector('.in').scrollTo({ top: 0 });
    const tell = () => { left.textContent = run.left > 0 ? `${Math.floor(run.left / 60)}:${String(run.left % 60).padStart(2, '0')}` : T('write_over', { n: task.minutes }); }; let clock = 0;
    if (task.minutes) { run.left ??= task.minutes * 60; tell(); clock = setInterval(() => { if (document.hidden || run.left <= 0) return; run.left -= 1; tell(); }, 1000); }
    try { await k.until(deck.press()); } finally { clearInterval(clock); save(); }
    deck.done(done); await k.until(hand.push(done)); hand.sink(done); deck.melt();
  }

  // ── 하나씩 확인하고 고치기 ──
  /** 내가 쓴 말과 다르게 쓴 본보기만 곁에 둔다 */
  const pairs = (task) => h('div', { class: 'pairs' }, task.gaps.map((gap, i) => { const mine = s.run().words[`g${i + 1}`] ?? '', others = gap.models.filter((m) => plain(m) !== plain(mine)); return h('div', { class: 'pair' }, h('p', { class: 'mine', lang: 'ko' }, mine), others.length ? h('p', { class: 'fine', lang: ui.lang }, T('k_model')) : null, others.map((m) => h('p', { class: 'model', lang: 'ko' }, glue('ko', m)))); }));
  const answers = (task) => h('ol', { class: 'answers' }, task.turns.map((q, n) => { const clip = s.run().clips?.[n], tape = clip ? voice.tapeOf(clip.clip, { from: clip.from, to: clip.till, w: 200, tall: 26 }) : null; tape?.to(1); return h('li', {}, h('p', { lang: 'ko' }, glue('ko', q.ko)), tape ? h('button', { type: 'button', 'aria-label': `${T('talk_mine')} ${n + 1}`, onclick: () => voice.roll(tape) }, tape.el) : null); }));
  /** 내 글. 지금 물음이 보라는 곳만 굵게 남는다 */
  function ownText(task) {
    const text = (s.run().words.w ?? '').trim(), el = h('div', { class: 'own', lang: 'ko', tabindex: '0' }), r = look(text, task), gone = task.must.filter((_, i) => !r.must[i]).map((m) => T('found_no', { what: L(m.say) }));
    if (!r.length.ok) gone.push(T(r.length.n < task.least ? 'found_short' : 'found_long', { n: r.length.n, least: task.least, most: task.most })); if (!r.ending.ok) gone.push(T('found_odd', { line: r.ending.odd[0] }));
    return { el: [el, h('ul', { class: 'seen', lang: ui.lang }, (gone.length ? gone : [T('found_all', { n: task.must.length })]).map((x) => h('li', { 'data-ok': !gone.length }, x)))], look(i) { const spots = spotsOf(text, task.see?.[i], task); el.toggleAttribute('data-lit', spots.length > 0); el.replaceChildren(...cut(text, spots).map(([x, on]) => (on ? h('b', {}, x) : x))); el.querySelector('b')?.scrollIntoView({ block: 'nearest' }); } };
  }
  async function fix({ task }) {
    const run = s.run(), free = Boolean(task.must), own = free ? ownText(task) : null, body = own?.el ?? (task.kind === 'speak' ? answers(task) : pairs(task));
    const checks = task.check.map((c) => { const slot = h('span', { class: 'tickbox' }), el = h('li', { lang: ui.lang }, slot, h('span', {}, s.terms(raw(c)))); return { el, slot }; });
    own?.look(0); s.bar(); await k.lay(k.sheet('fix', T('k_fix'), [body, h('ul', { class: 'checks' }, checks.map((c) => c.el))].flat()), 'one');
    const pads = deck.lay([task.kind === 'speak' ? null : { word: T('fix_edit'), lang: ui.lang }, { word: T('k_sure'), lang: ui.lang }].filter(Boolean)), p = pads.at(-1);
    for (const [i, c] of checks.entries()) {
      own?.look(i); c.el.dataset.now = '1'; c.el.scrollIntoView({ block: 'nearest', behavior: k.calm() ? 'auto' : 'smooth' });
      const { pad } = await k.until(deck.press({ to: [{ el: c.slot, at: () => middle(c.slot), reach: 90 }] })); if (pad !== p) { hand.push(pad); k.jump('study', { id: run.id, from: run.at - 1 }); await never(); }
      const ink = inkCheck(30); await k.until(hand.stamp(p, middle(c.slot), { heavy: .8, hold: 45, size: .66, fit: { w: 74, h: 38 }, onTouch() { paper.jolt(.8); c.slot.append(ink); setTimeout(() => ink.querySelector('.wet')?.remove(), 1500); sound.note(i, .03); } }));
      delete c.el.dataset.now; c.el.dataset.done = '1'; if (i < checks.length - 1) await k.until(hand.back(p)); else { deck.done(p); hand.peel(p); deck.melt(); }
    }
    if (!free) { await k.go(T('fix_done')); return; } await k.wait(320);
    s.bar([h('button', { type: 'button', class: 'word', onclick: () => k.open(T('write_mine'), [h('p', { class: 'para' }, run.words.w ?? '')]) }, T('fix_mine'))]);
    await k.lay(k.sheet('models', T('fix_models'), task.models.map((m, i) => h('section', {}, h('h2', { lang: ui.lang }, T(`fix_model${i + 1}`)), h('p', { lang: 'ko' }, glue('ko', m))))), 'one'); await k.go(T('fix_done'));
  }
  return { write, fix };
}
