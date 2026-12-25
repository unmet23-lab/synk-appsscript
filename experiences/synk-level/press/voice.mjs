// 듣고 말하는 걸음. 목소리는 종이에 먹줄로 남는다. 들리는 만큼 진해지고, 젤리를 누르고 있는 동안에는 내 목소리가 파인 자리에 찍힌다.
//   hear  이야기를 두 번 듣기        echo  한 줄 듣고 따라 말하기        talk  묻는 말에 답하기
// 내 목소리는 이 기기 안에서만 들려준다. 어디에도 보내거나 저장하지 않고, 잘하고 못함도 매기지 않는다.
import { glue } from '../copy.mjs';
import { h } from '../dom.mjs';
import { inkRibbon, photo, ticker } from './paper.mjs';
import { levelsOf, voiced } from './sound.mjs';
import { dots, rectOf } from './view.mjs';

const frame = () => new Promise((r) => { requestAnimationFrame(() => r()); });
export function createVoice(k, s) {
  const { T, L, ui, deck, hand, paper, stage, sound } = k, korean = () => ui.lang === 'ko', race = (...ps) => k.until(Promise.race(ps));
  /** 젤리가 목소리의 크기만큼 떨린다 */
  const shaker = (get) => { let last = 0; return (v) => { const now = performance.now(), p = get(); if (now - last < 34 || !p || p.out || k.calm()) return; last = now; stage.jolt(p, v * .23, (Math.random() - .5) * 26 * v); }; };

  // ── 먹줄 ──
  const twin = (box) => { const copy = box.cloneNode(true), to = copy.querySelectorAll('canvas'); box.querySelectorAll('canvas').forEach((c, i) => to[i].getContext('2d').drawImage(c, 0, 0)); return copy; };
  /** 목소리 한 토막. 처음에는 옅고, 들리는 만큼 진해진다 */
  function tapeOf(clip, { from = 0, to = clip.duration, w, tall = 26 }) {
    const levels = levelsOf(clip, { from, to, cols: Math.max(10, Math.round(w / 2.8)) }), lit = inkRibbon(levels, w, tall), pale = twin(lit), el = h('span', { class: 'tape', vars: { width: `${w}px`, height: `${tall}px` } }, pale, lit);
    pale.classList.add('pale'); lit.classList.add('lit');
    return { el, clip, from, till: to, to: (t) => el.style.setProperty('--t', t), at: (t) => levels[Math.min(levels.length - 1, Math.floor(t * levels.length))] ?? 0 };
  }
  /** 먹줄 하나를 들려주며 진하게 한다. 답: 'ended' | 'stopped' | 'failed' */
  async function roll(tape, shake = () => {}) { tape.to(0); const how = await sound.say(tape.clip, { from: tape.from, to: tape.till, onTime: (t) => { tape.to(t); shake(tape.at(t)); } }); tape.to(1); return how; }
  /** 이야기 하나를 사람마다 한 줄씩 먹줄로 펼친다. 줄을 누르면 그 줄만 다시 들린다 */
  async function rolls(list, take, clip, { row, wide, free = () => true, lit = false }) {
    const cues = take.sound.cues, name = 58, per = (wide - name) / Math.max(...cues.map(([a, b]) => b - a)), out = [];
    for (const [i, l] of take.lines.entries()) {
      const [from, to] = cues[i], tape = tapeOf(clip, { from, to, w: Math.max(16, (to - from) * per), tall: Math.round(row * .74) }), who = s.nameOf(l.who); if (lit) tape.to(1);
      const el = h('li', {}, h('button', { type: 'button', 'aria-label': `${who} ${i + 1}`, onclick: () => { if (free()) roll(tape); } }, h('span', { class: 'who' }, take.lines[i - 1]?.who === l.who ? '' : who), tape.el)); list.append(el); out.push({ ...tape, li: el });
      if (!k.calm()) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 }); if (i % 2) await k.until(frame()); }
    }
    return out;
  }
  const glossary = (words) => h('dl', { class: 'words' }, words.flatMap((w) => [h('dt', { lang: 'ko' }, w.ko), h('dd', { lang: ui.lang }, L(w.mean))]));
  const wordTool = (take) => (take.words?.length ? [h('button', { type: 'button', class: 'word', onclick: () => k.open(take.title, [glossary(take.words)]) }, T('k_words'))] : []);
  const script = (lines) => h('div', { class: 'script', lang: 'ko' }, lines.map((l) => h('p', {}, h('b', { lang: ui.lang }, s.nameOf(l.who)), h('span', {}, glue('ko', l.ko)))));

  // ── 이야기를 두 번 듣기 ──
  async function hear({ take }) {
    const n = take.lines.length, cues = take.sound?.cues ?? [], coming = take.sound ? sound.clip(take.sound.url) : Promise.resolve(null), top = h('p', { class: 'top', lang: ui.lang }, T('hear_0')), list = h('ol', { class: 'tapes', lang: ui.lang }), gist = take.words?.length ? glossary(take.words) : null;
    const shot = take.place ? h('figure', { class: 'shot' }, photo(take.place)) : null, page = k.sheet('hear', null, [top, h('h1', { class: 'title', lang: 'ko' }, take.title), gist, list]), wide = k.wide(); if (shot) (wide ? page : page.querySelector('.in')).append(shot); page.classList.toggle('sided', Boolean(shot && wide));
    s.bar(); await k.lay(page, 'one', { trim: () => { if (!wide && shot && shot.offsetHeight < 96) shot.remove(); } });
    const alone = (word) => deck.lay([{ word, lang: ui.lang }])[0]; let p = alone(T('k_listen')); await k.until(deck.press()); hand.push(p);
    const clip = await k.until(coming);
    if (!clip) { s.run().deaf = true; top.textContent = T('hear_deaf'); gist?.remove(); list.replaceWith(script(take.lines)); await k.go(T('hear_done')); return; }
    gist?.remove(); if (!wide) shot?.remove(); s.bar(wordTool(take)); const space = stage.st.goal - rectOf(list).top - 30, row = Math.max(17, Math.min(k.wide() ? 38 : 35, space / n)); list.style.setProperty('--row', `${row}px`);
    let line = 0, busy = true; const rows = await rolls(list, take, clip, { row, wide: list.clientWidth, free: () => !busy }), shake = shaker(() => p);
    const mark = (i) => { list.querySelector('[data-now]')?.removeAttribute('data-now'); if (i === null) return; rows[i].li.dataset.now = '1'; s.rename(p, s.nick(take.lines[i].who)); };
    const follow = (_, t) => { let i = line; while (i < n - 1 && t >= cues[i + 1][0] - .05) i += 1; if (i !== line) { rows[line].to(1); line = i; mark(i); } const [a, b] = cues[i], q = Math.max(0, Math.min(1, (t - a) / (b - a))); rows[i].to(q); shake(t < b ? rows[i].at(q) : 0); };
    for (let plays = 0; ;) {
      busy = true; if (!line) rows.forEach((r) => r.to(0)); mark(line); p.held.to = 1;
      const how = await race(sound.say(clip, { from: cues[line][0], to: cues[n - 1][1], onTime: follow }), deck.press().then(() => 'press')); p.held.to = 0;
      if (how === 'press') { sound.hush(); mark(line); s.rename(p, T('k_go_on')); hand.push(p).then(() => { if (!p.out) { p.held.to = 0; stage.wake(); } }); await k.until(deck.press()); hand.push(p); continue; } // 듣다가 누르면 멈추고, 다시 누르면 그 줄부터 잇는다
      plays += 1; line = 0; busy = false; mark(null); rows.forEach((r) => r.to(1)); top.textContent = T(plays === 1 ? 'hear_1' : 'hear_2');
      const pads = deck.lay([plays === 1 ? { word: T('k_again'), lang: ui.lang } : null, { word: T('hear_done'), lang: ui.lang }].filter(Boolean)), { pad } = await k.until(deck.press()); sound.hush();
      if (pad === pads.at(-1)) { deck.done(pad); await k.until(hand.push(pad)); hand.sink(pad); return; }
      hand.push(pad); p = alone(s.nick(take.lines[0].who));
    }
  }
  /** 물음을 푸는 동안 이야기를 다시 듣는 종이. 줄을 누르면 그 줄이 들린다 */
  async function again(take) {
    const list = h('ol', { class: 'tapes', lang: ui.lang, vars: { '--row': '40px' } }); k.open(take.title, [h('p', { class: 'top', lang: ui.lang }, T('k_hear_tip')), list, take.words?.length ? glossary(take.words) : null]);
    const clip = await sound.clip(take.sound.url); if (clip) rolls(list, take, clip, { row: 34, wide: list.clientWidth, lit: true }).catch(() => {}); else list.replaceWith(script(take.lines));
  }
  /** 한 물음만의 짧은 이야기: 먹줄 하나. 누르면 다시 들린다 */
  function strip(q, shake, tall = 46) {
    const el = h('button', { type: 'button', class: 'strip-row', 'aria-label': T('k_hear') }); let tape = null;
    const ready = sound.clip(q.sound.url).then((clip) => { if (!clip) return false; tape = tapeOf(clip, { w: el.clientWidth || k.view.w - 52, tall }); el.append(tape.el); return true; }); // 이미 받아 둔 소리는 종이에 붙기 전에 올 수 있다
    el.addEventListener('click', () => { if (tape) roll(tape, shake); }); return { el, play: async () => (await ready ? roll(tape, shake) : 'failed') };
  }

  // ── 내 목소리 ──
  /** 내 목소리가 찍힐 파인 자리. per는 1초의 길이(px)라서 들은 말과 내 말의 빠르기가 먹줄의 길이로 견줘진다 */
  function groove(w, tall, per) {
    const el = h('span', { class: 'tape dent', vars: { width: `${w}px`, height: `${tall}px` } }), ratio = dots(2), c = h('canvas', { width: Math.round(w * ratio), height: Math.round(tall * ratio) }), x = c.getContext('2d'); let pts = [], t0 = 0;
    return {
      el, tape: null,
      start() { pts = []; t0 = performance.now(); x.clearRect(0, 0, c.width, c.height); delete el.dataset.full; el.replaceChildren(c); el.dataset.live = '1'; },
      add(v) { pts.push([(performance.now() - t0) / 1000, v]); const last = pts.at(-1)[0], sx = Math.min(per, w / Math.max(last, .01)) * ratio, mid = c.height / 2; x.clearRect(0, 0, c.width, c.height); x.fillStyle = '#0a0a0a'; x.beginPath(); x.moveTo(0, mid); for (const [t, a] of pts) x.lineTo(t * sx, mid - Math.max(.7 * ratio, a * (mid - 3))); for (const [t, a] of [...pts].reverse()) x.lineTo(t * sx, mid + Math.max(.7 * ratio, a * (mid - 3))); x.closePath(); x.fill(); },
      clear() { delete el.dataset.live; el.replaceChildren(); },
      print(clip) { const { from, to } = voiced(clip); this.tape = tapeOf(clip, { from, to, w: Math.max(26, Math.min(w, (to - from) * per)), tall }); this.tape.to(1); delete el.dataset.live; el.dataset.full = '1'; el.replaceChildren(this.tape.el); return this.tape; },
    };
  }
  /**
   * 젤리를 꾹 누르고 있는 동안 말한다. 떼면 말이 먹줄로 찍히고, 들은 말(them)과 내 말이 이어서 들린다.
   * 마이크가 없거나 허락하지 않으면 소리 내어 말한 뒤 다음으로 간다. 답: 담은 먹줄 또는 null
   */
  async function utter(slot, { sheet, tip, word, next, them = null }) {
    const { mic } = sound, p0 = { p: null }, shake = shaker(() => p0.p), skip = h('button', { type: 'button', class: 'dunno skip', lang: ui.lang, onclick: () => deck.choose({ out: false, skip: true }, null) }, T('k_skip'));
    for (;;) {
      if (mic.state === 'no') { tip.textContent = T('k_aloud'); skip.remove(); await k.go(next); return null; }
      let done, live = false; const got = new Promise((r) => { done = r; }); tip.textContent = T(mic.state === 'new' ? 'k_mic' : 'k_hold_tip'); sheet.append(skip);
      const hold = async (on) => {
        if (on) {
          if (mic.state === 'new') { if (await mic.open() === 'no') { done('no'); return; } if (!p0.p.since) { tip.textContent = T('k_hold_tip'); return; } }
          slot.start(); live = mic.start((v) => { slot.add(v); shake(v); });
        } else if (live) { live = false; const clip = await mic.stop(); if (clip) done(clip); else { slot.clear(); tip.textContent = T('k_hold_tip'); } }
      };
      [p0.p] = deck.lay([{ word, lang: ui.lang, hold }]);
      const r = await race(got, deck.press()); if (r === 'no') { deck.clear(); continue; } if (r.pad) { sound.hush(); mic.close(); skip.remove(); deck.clear(); return null; }
      const mine = slot.print(r); paper.jolt(1); sound.play('stamp', { gain: .9 }); skip.remove(); tip.textContent = them ? T('k_compare') : '';
      const pads = deck.lay([{ word: T('k_retry'), lang: ui.lang }, { word: next, lang: ui.lang }]), press = deck.press(); if (them) roll(them, shaker(() => pads[0])).then((how) => how === 'ended' && k.wait(240).then(() => roll(mine, shaker(() => pads[1]))).catch(() => {}));
      const { pad } = await k.until(press); sound.hush(); if (pad === pads[1]) { deck.done(pad); await k.until(hand.push(pad)); hand.sink(pad); return mine; } hand.push(pad); slot.clear(); delete slot.el.dataset.full;
    }
  }

  // ── 한 줄 듣고 따라 말하기 ──
  async function echo({ take, line: n }) {
    const l = take.lines[n], [from, to] = take.sound?.cues[n] ?? [0, 0], tip = h('p', { class: 'clue', lang: ui.lang }, T(sound.mic.state === 'new' ? 'k_mic' : 'k_hold_tip')), box = h('dl', { class: 'voices' }), sheet = k.sheet('echo', T('k_echo'), [s.line([glue('ko', l.ko)], l.ko, '', k.wide() ? 44 : 29), box, tip]);
    s.bar(); await k.lay(sheet, 'one'); const clip = await k.until(take.sound ? sound.clip(take.sound.url) : Promise.resolve(null)), room = () => stage.st.goal - 58 - tip.offsetHeight - 26 - rectOf(box).top, near = () => Boolean(sheet.dataset.tight), each = () => room() / 2 - (near() ? 8 : 40); for (let i = Number(sheet.dataset.tight ?? 0) + 1; i < 4 && each() < 38; i += 1) sheet.dataset.tight = String(i);
    const w = box.clientWidth - (near() ? 66 : 0), tall = Math.max(32, Math.min(k.wide() ? 84 : 74, each())), per = w * .8 / Math.max(.5, to - from), them = clip ? tapeOf(clip, { from, to, w: w * .8, tall }) : null, slot = groove(w, tall, per);
    box.append(...(them ? [h('dt', { lang: ui.lang }, s.nameOf(l.who)), h('dd', {}, h('button', { type: 'button', 'aria-label': T('k_hear'), onclick: () => roll(them) }, them.el))] : []), h('dt', { lang: ui.lang }, T('me')), h('dd', {}, h('button', { type: 'button', 'aria-label': T('me'), onclick: () => slot.tape && roll(slot.tape) }, slot.el)));
    if (them) roll(them); await utter(slot, { sheet, tip, word: T('k_hold'), next: T('next'), them });
  }

  // ── 묻는 말에 답하기: 다섯 번 주고받는 말이 한 장에 이어진다 ──
  async function talk({ task, turn: q, n }) {
    const run = s.run(), { url, cues = [] } = task.sound ?? {}, first = run.page?.task !== task || !run.page.sheet.isConnected; run.clips ??= [];
    if (first) {
      const lines = h('div', { class: 'lines' }), tip = h('p', { class: 'talktip', lang: ui.lang }), sheet = h('section', { class: 'sheet s-scene s-talk', tabindex: '-1' }, h('figure', { class: 'shot' }, photo(task.place), h('figcaption', { lang: ui.lang }, L(task.scene).replace('{who}', s.nameOf(q.who)))), lines, tip);
      run.page = { task, sheet, lines, tip }; s.bar(s.meanTool(lines)); sound.ready(url); sheet.dataset.brief = '1'; lines.append(h('p', { class: 'top', lang: ui.lang }, L(task.ask))); await k.lay(sheet, 'one', { trim: () => { s.caption(sheet); if (lines.scrollHeight - lines.clientHeight > 2) sheet.dataset.small = '1'; } });
    } else s.bar(s.meanTool(run.page.lines));
    const { sheet, lines, tip } = run.page, levels = url ? sound.clip(url).then((c) => (c ? (i) => { const [a, b] = cues[i], l = levelsOf(c, { from: a, to: b, cols: Math.ceil((b - a) * 24) }); return (t) => l[Math.min(l.length - 1, Math.floor(t * l.length))] ?? 0; } : null)) : Promise.resolve(null);
    const down = () => lines.scrollTo({ top: 1e6, behavior: k.calm() ? 'auto' : 'smooth' });
    /** 한 줄을 말하며 찍는다 */
    async function tell(who, text, i, { me = false, mean = null, keep = [], tag = null } = {}) {
      lines.querySelectorAll('[data-now]').forEach((el) => el.removeAttribute('data-now')); const ko = h('span', { class: 'ko', lang: 'ko' }), tick = ticker(ko, text, 'ko', keep), row = h('button', { type: 'button', class: `say${me ? ' me' : ''}`, 'data-now': true, onclick: () => { row.toggleAttribute('data-open'); sound.say(url, { from: cues[i]?.[0] ?? 0, to: cues[i]?.[1] ?? null }); } }, h('span', { class: 'who', lang: ui.lang }, who, tag ? h('small', {}, tag) : null), ko, mean && !korean() ? h('span', { class: 'mean', lang: ui.lang }, mean) : null);
      lines.append(row); down(); const loud = (await k.until(levels))?.(i), [p] = deck.lay([{ word: s.short(who), lang: ui.lang }]), shake = shaker(() => p); p.held.to = 1;
      const slow = () => new Promise((r) => { const t0 = performance.now(), long = 60 * [...text].length, go = () => { const t = (performance.now() - t0) / long; tick(t); if (t < 1) requestAnimationFrame(go); else r('ended'); }; go(); });
      const how = await race(sound.say(url, { from: cues[i]?.[0] ?? 0, to: cues[i]?.[1] ?? null, onTime: (t) => { tick(t); shake(loud?.(t) ?? 0); } }).then((x) => (x === 'failed' ? slow() : x)), deck.press().then(() => 'press')); if (how === 'press') sound.hush(); tick(1); p.held.to = 0;
    }
    tip.textContent = ''; if (first) { const [p] = deck.lay([{ word: s.nick(q.who), lang: ui.lang }]); await k.until(deck.press()); hand.push(p); } delete sheet.dataset.brief;
    if (n) sheet.dataset.small = '1'; await tell(s.nameOf(q.who), q.ko, n * 3, { mean: L(q) }); // 이야기가 이어지면 사진이 물러나 자리를 내준다
    const w = Math.min(lines.clientWidth - 2 * parseFloat(getComputedStyle(lines).paddingLeft), k.wide() ? 460 : 360), slot = groove(w, 40, w / 7), own = h('div', { class: 'say me mine' }, h('span', { class: 'who', lang: ui.lang }, T('me')), h('button', { type: 'button', 'aria-label': T('me'), onclick: () => slot.tape && roll(slot.tape) }, slot.el)); lines.append(own); down();
    const mine = await utter(slot, { sheet, tip, word: T('k_answer'), next: T('talk_show') }); run.clips[n] = mine; if (!mine) own.remove(); tip.textContent = '';
    await tell(T('k_say1'), q.models[0], n * 3 + 1, { me: true, keep: q.keep }); s.gather(q.models[0], q.keep);
    const pads = deck.lay([{ word: T('k_longer'), lang: ui.lang }, { word: T('next'), lang: ui.lang }]), { pad } = await k.until(deck.press()); sound.hush(); if (pad === pads[1]) { deck.done(pad); await k.until(hand.push(pad)); hand.sink(pad); return; }
    hand.push(pad); await tell(T('k_say2'), q.models[1], n * 3 + 2, { me: true, keep: q.keep }); await k.go(T('next'));
  }
  return { hear, again, strip, echo, talk, script, roll, tapeOf, shaker };
}
