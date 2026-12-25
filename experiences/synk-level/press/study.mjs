// 15분 공부 하나. 걸음의 차례와 맞고 틀림의 셈은 lib/이 하고, 여기서는 걸음마다 손이 할 일을 정한다.
//   빈칸 고르기  젤리 넷 가운데 하나를 빈자리에 찍는다        뜻 고르기, 글의 물음  젤리 하나를 네 줄 가운데 하나에 찍는다
//   붙여 넣기    어간 젤리에 어미 젤리를 갈아 끼우며 말을 만들고, 그 말을 빈자리에 찍는다(fits.json의 물음)
//   쓰기        자판 젤리로 말을 빚으면 말 젤리가 자라고, 그것을 찍는다    장면  이어지는 말을 들으며 줄마다 젤리 셋 가운데 하나를 고른다
//   카드        새 말을 내 손으로 크게 찍는다                글 읽기  굵은 낱말을 누르면 뜻이 나온다
//   듣기와 말하기는 voice.mjs에, 긴 글 쓰기와 고치기는 pen.mjs에 있다.
import { mark } from './marks.mjs';
import { glue, untie } from '../copy.mjs';
import { h } from '../dom.mjs';
import { mark as note, missOf, stepsOf } from '../lib/steps.mjs';
import { citesOf, isTerm, quoted, reasonsOf, sentencesIn } from '../lib/text.mjs';
import { accepts, placeOf, plain, todayOf } from '../lib/unit.mjs';
import { localDay } from '../lib/plan.mjs';
import { look } from '../lib/write.mjs';
import { attach } from './attach.mjs';
import { fileAt } from './files.mjs';
import FITS from './fits.json';
import { createTyper, jamoOf, ROWS, strokesOf } from './hangul.mjs';
import JOINS from './joins.json';
import TURNS from './turns.json';
import { inkBlock, inkWord, landing, middle, pin, printIn, sentence, slotOf, ticker } from './paper.mjs';
import { createPen } from './pen.mjs';
import { plateOf } from './plate.mjs';
import { hotOf } from './poster.mjs';
import { levelsOf } from './sound.mjs';
import { widthOf } from './stage.mjs';
import { mixed } from './rhythm.mjs';
import { createVoice } from './voice.mjs';
import { rectOf, view } from './view.mjs';

const PRINTS = 'synk.level.press';
/** 물음의 문장에 답을 채운다 */
const filled = (q, word) => q.ko.replace(/\[\[\s*(.*?)\s*\]\]/, (_, x) => `[[${x || word}]]`);
const printsOf = (k) => { try { const had = JSON.parse(k.keep.get(PRINTS)); return Array.isArray(had?.lines) ? had : null; } catch { return null; } };
/** 오늘 찍은 문장들. 셋이 못 되면 마지막에 공부한 단원의 되살리기 문장으로 채운다 */
export function linesOf(k) {
  const had = printsOf(k), today = had?.on === localDay() ? had.lines : [], id = k.store.get().done.at(-1), unit = k.units.find((u) => id?.startsWith(u.unit)) ?? k.units[0]; if (today.length > 11) return today;
  return [...today, ...(unit?.recall ?? []).map((q) => ({ id: q.id, ko: filled(q, Array.isArray(q.options) ? q.options[q.answer] : q.accept?.[0] ?? '') }))];
}
const BLANK = /\([ \u00a0]+\)/;                                      // 시험 문제의 「(   )」
const KEYS = new Map(ROWS.flat().flatMap((x) => [[x.jamo, [x.code, false]], ...(x.up !== x.jamo ? [[x.up, [x.code, true]]] : [])]));
export function createStudy(k) {
  const { T, L, raw, ui, store, units, deck, hand, paper, stage, sound } = k;
  let run = null; k.turns = TURNS;
  const unitOf = (id) => units.find((u) => u.unit === placeOf(id).unit), korean = () => ui.lang === 'ko';
  const pxOf = (el) => parseFloat(getComputedStyle(el).fontSize), sizeOf = (pad, slot) => pxOf(slot) / pad.px, boxOf = (el) => ({ w: el.offsetWidth, h: el.offsetHeight }); // 닿을 때 젤리 속 글자가 찍힐 글자와 같은 크기가 되게 한다
  const nameOf = (who) => (who === 'me' ? T('me') : L(unitOf(run.id).cast[who]?.name) || who);

  /** 젤리에 담는 이름은 짧게: 「Mr. Park, the office assistant」는 「Mr. Park」만 */
  const short = (name) => name.split(/[,(]/)[0].trim(), nick = (who) => short(nameOf(who));

  // ── 기록 ──
  const keepRun = (at = run.at) => store.set({ now: { id: run.id, at, asked: run.asked, right: run.right, words: run.words, ids: placeOf(run.id).part === 'recall' ? run.steps.map((s) => s.q.id) : [] } });
  /** 첫 답만 센다. 틀리면 다음 되살리기에서 먼저 나온다 */
  function settle(step, ok) {
    const { missed } = store.get(), key = missOf(units, step), marked = note(missed, key, ok, step.recall), blind = run.deaf && Boolean(step.sound ?? step.q.sound); // 소리가 나지 않아 글로 본 듣기 문제는 세지 않는다
    if (!blind) run.asked += 1; if (ok) { if (!blind) run.right += 1; run.streak += 1; } else { run.lost.push(key); run.streak = 0; }
    if (marked !== missed) store.set({ missed: marked }); keepRun(run.at + 1);
  }
  /** 오늘 찍은 문장을 모아 둔다. 하루의 끝에 하나를 골라 포스터로 찍는다. ok가 거짓이면 한 번에 맞히지 못한 말이다 */
  const prints = () => { const had = printsOf(k); return had?.on === localDay() ? had.lines : []; };
  function collect(ko, { id = null, ok = true } = {}) { if (hotOf(ko)) k.keep.set(PRINTS, JSON.stringify({ on: localDay(), lines: [...prints().filter((x) => x.ko !== ko), { id, ko, ...(ok ? {} : { ok: 0 }) }].slice(-90) })); }
  /** 여러 문장 가운데 words의 말이 든 문장만 모은다 */
  function gather(text, words = []) { for (const line of text.match(/[^.?!]+[.?!]/g) ?? []) { const word = words.find((w) => line.includes(w)); if (word) collect(line.trim().replace(word, `[[${word}]]`)); } }

  // ── 글의 꼴 ──
  const SIZES = { phone: [[15, 38], [26, 33], [40, 28], [60, 25], [110, 22], [Infinity, 17.5]], wide: [[15, 60], [26, 52], [40, 46], [60, 38], [110, 32], [Infinity, 23]] };
  const line = (kids, text, cls = '', most = Infinity) => { const n = [...text.replace(/\[\[|\]\]/g, '')].length; return h('h1', { class: `line ${cls}`, lang: 'ko', vars: { '--fs': `${Math.min(most, SIZES[k.wide() ? 'wide' : 'phone'].find(([most_]) => n <= most_)[1])}px` } }, kids); };
  /** 풀이의 ①은 종이에 찍힌 줄 번호와 같은 말로 바꾼다. 동그라미 숫자는 기기마다 크기가 달라 튄다 */
  const JOSA = { 이: '이', 가: '이', 은: '은', 는: '은', 을: '을', 를: '을' };
  const nth = (text) => text.replace(/(^|[.] )?((?:choice|option) )?([①②③④])([이가은는을를](?![가-힣]))?/giu, (_, head = '', said = '', ch, josa) => { const n = '①②③④'.indexOf(ch) + 1; return head + (ui.lang === 'ko' ? `${n}번${josa ? JOSA[josa] : ''}` : ui.lang === 'en' ? `${said || (head || !_.length ? 'Choice ' : 'choice ')}${n}` : `${n}`); });
  /** 풀이 속 「한국어」는 굵게 */
  const terms = (text) => glue(ui.lang, nth(text)).split(/(「[^」]*」)/).filter(Boolean).map((x) => { if (!x.startsWith('「')) return x; const word = x.slice(1, -1).replace(/^'(.+)'$/, '$1'); return isTerm(word) ? h('b', { lang: 'ko' }, word) : h('span', { lang: 'ko' }, quoted(`「${word}」`)); });
  const after = () => h('div', { class: 'after', lang: ui.lang, 'aria-live': 'polite' });
  /** 처음 두 번만 할 일을 알려 준다 */
  const once = (id) => { run.seen[id] = (run.seen[id] ?? 0) + 1; return run.seen[id] <= 2 ? T(id) : null; };
  /** 풀이를 보인다. 한 화면에 다 들지 않으면 자리를 내고, 그래도 넘치면 민다 */
  function show(box, ...kids) { box.replaceChildren(...kids.flat().filter(Boolean)); const sheet = box.closest('.sheet'), more = k.yield(box.closest('.sheet'), !deck.keys.length && deck.pads.every((p) => p.out)); if (!k.calm()) [...box.children].forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(7px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: i * 70, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' })); if (more) k.reveal(sheet, box); }
  /** 카드에 실린 소리의 첫 토막: 낱말 하나의 발음. 문형은 말 하나로 들려줄 소리가 없다 */
  const soundOf = (q) => { const item = units.find((u) => q.id?.startsWith(`${u.unit}-`))?.items.find((x) => x.id === q.item), cue = item?.kind === 'word' ? item.sound?.cues?.[0] : null; return cue ? { url: item.sound.url, from: cue[0], to: cue[1] } : null; };
  const sleep = hand.wait;
  /** 맞힌 뒤. 찍힌 문장(said)이 제 뜻대로 한 번 움직인다. 한 번에 맞혔으면 찍은 낱말이 소리로 들리고 그대로 다음으로 이어진다. 까닭이 궁금하면 종이를 눌러 멈추거나 위 띠의 「앞 문제 풀이」를 연다. 잉크를 누르면 바로 넘어간다. 틀렸다가 맞혔거나 글이 길면 몸짓이 끝난 뒤에 풀이를 읽고 「다음」을 누른다. last는 뒤에 다시 볼 문장과 까닭이다 */
  async function onward(clean, box, { q = {}, said = null, why = () => {}, last = null } = {}) {
    const own = soundOf(q), list = said ? k.acts.of(q) : null; let left = false, act = null; const move = (late) => { act = said ? k.acts.play(said, list, { late, soft: own ? .55 : .9 }) : null; }, near = (part) => sleep(1000 * Math.max((act?.long ?? 0) * part, act?.back ? act.back + .16 : 0)), told = own ? sleep(120).then(() => (left ? null : sound.say(own.url, own))) : sleep(0);
    run.last = null;
    try {
      const t0 = performance.now(); move(.10);
      if (clean) { // 말이 끝나고 몸짓이 거의 끝나면 넘어간다. 남은 움직임은 올라가는 종이에 실려 간다
        if (await k.until(deck.pause(Promise.all([Promise.race([told, sleep(2400)]), sleep(own ? 620 : 760), near(.66)]))) === 'go') { run.last = last && { ...last, own }; return; }
        sound.play('key', { gain: .4 }); await k.until(Promise.race([act?.done, sleep(420)]));
      } else if (act?.long) await k.until(deck.pause(near(.88)));
      if (act && performance.now() - t0 < act.long * 860) act.end(); why(); // 몸짓이 거의 끝났으면 남은 움직임은 제풀에 끝나게 둔다
      if (said) { said.dataset.again = '1'; said.addEventListener('click', () => move(0)); } await k.go(T('next')); // 문장을 누르면 다시 움직인다
    } finally { left = true; act?.hush(); sound.hush(); }
  }
  /** 앞 문제의 문장과 까닭을 언제든 다시 본다. 한 번에 맞혀 풀이를 못 보고 지나온 문제에만 놓인다 */
  const lastTool = () => (run.last ? [h('button', { type: 'button', class: 'word', lang: ui.lang, onclick() { const { ko, mean, own, why } = run.last ?? {}; if (ko) k.open(T('k_prev'), [h('div', { class: 'past', lang: ui.lang }, h('p', { class: 'was', lang: 'ko' }, sentence(ko).kids), mean ? h('p', { class: 'mean' }, glue(ui.lang, mean)) : null, h('p', { class: 'why' }, terms(why)), own ? h('button', { type: 'button', class: 'hear', onclick: () => sound.say(own.url, own) }, mark('sound'), T('k_hear')) : null)]); } }, T('k_prev'))] : []);
  /** 멈출 수 있다는 것은 이 기기에서 처음 두 번만 알려 준다 */
  function stay() { const told = Number(k.keep.get('synk.level.stay')) || 0; if (told > 1) return null; k.keep.set('synk.level.stay', String(told + 1)); return h('p', { class: 'stay' }, T('k_stay')); }
  /** 잇달아 맞힌 만큼 더 무겁게 찍히고 소리가 한 음씩 오른다. 셋째부터는 잉크판까지 출렁인다(0~1) */
  const heat = () => Math.min(1, Math.max(0, run.streak - 1) / 6);
  const cheer = () => { sound.note(run.streak - 1, .05); if (run.streak > 2) stage.ripple(view.w / 2, (stage.st.goal + view.h) / 2, Math.min(2, .8 + run.streak * .12)); }, goalOf = (el) => ({ ...middle(el), ...boxOf(el) });

  // ── 빈칸 고르기 ──
  /** 다 된 말 넷 가운데 하나를 찍는다. own이 있으면 어간에 어미를 붙여 그 말을 내 손으로 만든다. 붙기는 다 붙고, 문장에 맞지 않는 말은 종이가 밀어낸다 */
  async function pick(step, own = null) {
    const { q } = step, box = after(), most = Math.max(...q.options.map((o) => widthOf(o))), { kids, slots: [slot] } = sentence(q.ko, { wide: most + .5 }), stack = most > deck.holds();
    sound.ready(soundOf(q)?.url); await k.lay(k.sheet('ask mid', T(own ? 'k_snap' : 'k_pick'), line(kids, q.ko, '', stack ? Math.floor((view.w - 52) / (most + .7)) : Infinity), box), own ? 'fit' : 'four', { brisk: true });
    const made = own ? deck.fit(own[0], own[1].map((end, i) => ({ end, ...attach(own[0], end), word: q.options[i] })), k.until) : null, spot = { el: slot, at: () => middle(slot), reach: 78 }; if (!made) deck.lay(q.options.map((word, i) => ({ word, value: i })), { stack });
    for (let tries = 1; ; tries += 1) {
      const { pad } = made ? await made.turn(spot) : await k.until(deck.press({ to: [spot] })), word = q.options[pad.value], ok = pad.value === q.answer; if (tries === 1) settle(step, ok);
      const ink = ok ? inkWord(word, pxOf(slot), { force: pad.force }) : null, why = reasonsOf(raw(q.why), q.no?.map((x) => (x && x !== 'why' ? raw(x) : x)), ok ? null : pad.value), to = ok ? landing(slot, word) : goalOf(slot); if (ok || !made) deck.done(pad);
      await k.until(hand.stamp(pad, to, { heavy: ok ? 1 + .4 * heat() : .8, hold: ok ? 90 + 30 * heat() : 50, size: sizeOf(pad, slot), fit: to, onTouch() { paper.jolt(ok ? 1 + .9 * heat() : .6); if (ok) { cheer(); printIn(slot, word, { ink }); } } }));
      if (ok) { hand.peel(pad); deck.melt(); collect(filled(q, word), { id: q.id, ok: tries === 1 }); k.say(`${T('ask_right')}. ${word}`); await onward(tries === 1, box, { q, said: slot.closest('.line'), last: { ko: filled(q, word), why: why.first }, why: () => show(box, h('p', { class: 'why' }, terms(why.first)), tries > 1 && why.then.length ? h('p', { class: 'why more' }, terms(why.then.join(' '))) : null) }); return; }
      await k.until(hand.reject(pad)); if (made) { await k.wait(k.calm() ? 0 : 150); made.shed(); } else hand.sink(pad, 240); show(box, h('p', { class: 'why no' }, h('b', { class: 'mine', lang: 'ko' }, word), ' ', terms(why.mine ?? why.first)));
    }
  }
  const fit = (step) => pick(step, FITS[step.q.id]);

  // ── 네 줄 가운데 하나에 찍기: 뜻 고르기, 글과 소리의 물음 ──
  /** 네 줄 물음의 종이 한 장. 공부와 10분 확인이 함께 쓴다. get()은 지금 놓인 젤리, foot은 종이 맨 아래에 둘 것 */
  function leaf({ q, text = null, sound: take = null }, get, foot = null) {
    const own = Array.isArray(q.options), lang = own ? 'ko' : ui.lang, options = own ? q.options : q.options[ui.lang] ?? q.options.ko, box = after(), page = q.passage ? passageOf(q.passage) : null, long = Boolean(text ?? take ?? page ?? q.sound);
    const asked = /\[\[([^\]]+)\]\]/.exec(q.ko ?? '')?.[1]?.trim() || null, word = asked ?? T('k_ans'), told = q.ko ? sentence(q.ko, { wide: 4.2 }) : null, gap = page?.slot ?? told?.slots[0] ?? null;
    const spots = [], rows = options.map((o, i) => h('button', { type: 'button', class: 'row', lang, onclick: () => { sound.play('key', { gain: .5 }); deck.choose(get(), spots[i]); } }, h('i', {}, String(i + 1)), h('span', {}, glue(lang, o))));
    rows.forEach((el, value) => spots.push({ el, value, reach: 34 + el.offsetHeight / 2, at: () => middle(el) }));
    const list = h('div', { class: 'rows' }, rows), head = q.ko ? line(told.kids, q.ko, 'asks', k.wide() ? 44 : 30) : page || q.sound ? h('h1', { class: 'line about', lang: 'ko', vars: { '--fs': k.wide() ? '22px' : '17.5px' } }, sentence(q.ask.replace(BLANK, '[[ ]]'), { wide: 1.9 }).kids) : line([glue('ko', q.ask)], q.ask, 'asks', k.wide() ? 34 : 24), heard = q.sound ? voice.strip(q, voice.shaker(get)) : null;
    const sheet = k.sheet('rows', T(asked ? 'k_mean' : 'k_ask'), [heard?.el, page && !k.wide() ? page.el : null, head, list, foot], box); if ((text || page) && k.wide()) { sheet.classList.add('two'); sheet.prepend(h('div', { class: 'aside', lang: 'ko' }, text ? [h('h2', {}, text.title), text.paras.map(para)].flat() : page.el)); }
    return { sheet, box, rows, spots, head, options, word, asked, gap, heard, long, lay: () => k.lay(sheet, 'one', { brisk: !long, trim: () => { const inn = sheet.querySelector('.in'); if (page && inn.scrollHeight > inn.clientHeight + 2) k.rim('tall'); } }), miss: () => rows.filter((r) => !r.disabled).forEach((r, i) => r.animate([{ transform: 'none' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 300, delay: i * 45, easing: 'ease-out' })) };
  }
  k.leaf = leaf;
  async function choose(step) {
    let pad = null; const { q, text, sound: take } = step, { sheet, box, rows, spots, head, options, word, asked, gap, heard, long, lay, miss } = leaf(step, () => pad); sound.ready(soundOf(q)?.url);
    if (text && !k.wide()) bar([h('button', { type: 'button', class: 'word', onclick: () => k.open(text.title, text.paras.map(para)) }, T('k_text'))]); if (take?.sound && !run.deaf) bar([h('button', { type: 'button', class: 'word', onclick: () => { sound.hush(); voice.again(take); } }, T('k_hear'))]);
    await lay(); [pad] = deck.lay([{ word, say: word }]); deck.rows = () => rows;
    heard?.play().then((how) => { if (how === 'failed') { run.deaf = true; heard.el.replaceWith(voice.script(q.script ?? [])); } });
    for (let tries = 1; ;) {
      const hit = await k.until(deck.press({ to: spots }));
      if (!hit.spot) { hand.home(pad); miss(); continue; }
      const { value, el } = hit.spot, ok = value === q.answer, w = el.offsetWidth, tall = el.offsetHeight; if (tries === 1) settle(step, ok); tries += 1;
      const ink = ok ? inkBlock(w, tall) : null; if (ok) deck.done(pad);
      await k.until(hand.stamp(pad, hit.spot.at(), { heavy: ok ? 1.1 + .4 * heat() : .8, hold: ok ? 105 + 30 * heat() : 55, fit: { w: w - .16 * tall, h: tall }, onTouch() { paper.jolt(ok ? 1.1 + .9 * heat() : .6); if (ok) { ink.classList.add('block'); el.prepend(ink); el.dataset.right = '1'; setTimeout(() => ink.querySelector('.wet')?.remove(), 1500); cheer(); } } }));
      const why = reasonsOf(raw(q.why), q.no?.map((x) => (x && x !== 'why' ? raw(x) : x)), ok ? null : value);
      if (ok) {
        const clean = tries === 2 && !long, others = rows.filter((r) => r !== el); hand.peel(pad); deck.rows = null; rows.forEach((r) => { r.disabled = true; }); if (!k.calm()) await k.wait(104); if (clean) others.forEach((r) => { r.dataset.dim = '1'; }); if (asked) collect(q.ko, { id: q.id, ok: tries === 2 }); k.say(`${T('ask_right')}. ${options[value]}`);
        const cites = text ? text.paras.flatMap((p) => citesOf(p.replace(/\[\[|\]\]/g, ''), q.proof ?? [])) : [], lines = take ? q.proof ?? [] : []; if (gap) { gap.closest('.held')?.classList.remove('held'); gap.replaceWith(h('b', {}, glue('ko', options[value]))); } // 긴 답은 줄을 바꿔 앉는다
        if (take?.sound && !run.deaf) (async () => { for (const i of lines) { const [from, to] = take.sound.cues[i]; if (await sound.say(take.sound.url, { from, to }) !== 'ended') return; } })(); // 답이 나온 줄을 다시 들려준다
        if (take || (text && !k.wide())) bar();
        await onward(clean, box, { q, said: q.ko && !long ? head : null, last: q.ko ? { ko: q.ko.replace(/\[\[\s*\]\]/, () => `[[${options[value]}]]`), mean: asked ? options[value] : null, why: why.first } : null, why() { others.forEach((r) => { r.dataset.off = '1'; }); show(box, cites.length ? h('p', { class: 'cite', lang: 'ko' }, cites.flatMap((parts, i) => [i ? ' ' : '', ...parts.map(([x, on]) => (on ? h('b', {}, x) : x))])) : null, lines.length ? voice.script(lines.map((i) => take.lines[i])) : null, h('p', { class: 'why' }, terms(why.first)), tries > 2 && why.then.length ? h('p', { class: 'why more' }, terms(why.then.join(' '))) : null, q.script && !run.deaf ? voice.script(q.script) : null); } }); return;
      }
      el.disabled = true; el.dataset.no = '1'; await k.until(hand.reject(pad)); show(box, h('p', { class: 'why no' }, terms(why.mine ?? (asked ? T('ask_none', { word: asked }) : long ? T('k_no') : T('ask_none_line')))));
    }
  }

  // ── 말 짓기 ──
  /** 자판과 말 젤리를 놓고 지은 말을 돌려준다 */
  function build({ max, space = false }) {
    const typer = createTyper({ max }); let up = false;
    const draw = () => deck.grow(typer.text);
    const onKey = (v, hard = null) => {
      if (v === 'shift') { up = !up; deck.shift(up); return; }
      if (v === 'back') typer.back(); else if (v === 'space') typer.space(); else { typer.type(jamoOf(v, hard ?? up)); if (up) { up = false; deck.shift(false); } }
      draw();
    };
    deck.board({ onKey, space }); return { typer, clear() { typer.clear(); draw(); }, set(text) { typer.set(text); draw(); } };
  }
  async function type(step) {
    const { q } = step, box = after(), best = q.accept[0], { kids, slots: [slot] } = sentence(q.ko, { wide: Math.max(...q.accept.map((o) => widthOf(o))) + .6 }), clue = h('p', { class: 'clue', lang: ui.lang }, terms(raw(q.hint)));
    const skip = h('button', { type: 'button', class: 'dunno', lang: ui.lang, onclick: () => deck.choose({ out: false, dunno: true }, null) }, T('check_dunno'));
    sound.ready(soundOf(q)?.url); await k.lay(k.sheet('ask', T('k_type'), line(kids, q.ko, '', k.wide() ? 46 : 30), [clue, box, skip]), 'board', { brisk: true });
    const made = build({ max: Math.max(...q.accept.map((o) => [...o].length)) + 3 }), spot = { el: slot, at: () => middle(slot), reach: 78 };
    for (let tries = 1; ; tries += 1) {
      const { pad } = await k.until(deck.press({ to: [spot] })), said = made.typer.text, ok = !pad.dunno && accepts(q, said); if (tries === 1) settle(step, ok); skip.remove(); clue.remove();
      const print = ok ? q.accept.find((a) => plain(a) === plain(said)) : null, ink = ok ? inkWord(print, pxOf(slot), { force: pad.force ?? 0 }) : null, [first, ...then] = sentencesIn(raw(q.why));
      if (!pad.dunno) {
        const to = ok ? landing(slot, print) : goalOf(slot); if (ok) deck.done(pad);
        await k.until(hand.stamp(pad, to, { heavy: ok ? 1 + .4 * heat() : .8, hold: ok ? 90 + 30 * heat() : 50, size: sizeOf(pad, slot), fit: to, onTouch() { paper.jolt(ok ? 1 + .9 * heat() : .6); if (ok) { delete slot.dataset.ghost; cheer(); printIn(slot, print, { ink }); } } }));
      }
      if (ok) { hand.peel(pad); deck.melt(); collect(filled(q, print), { id: q.id, ok: tries === 1 }); k.say(`${T('ask_right')}. ${print}`); if (tries > 1) { box.querySelector('.clue')?.remove(); k.yield(box.closest('.sheet'), true); } await onward(tries === 1, box, { q, said: slot.closest('.line'), last: { ko: filled(q, print), why: first }, why: tries > 1 ? undefined : () => show(box, h('p', { class: 'why' }, terms(first))) }); return; }
      // 틀리면 맞는 말이 옅게 찍힌다. 그 위에 따라 지어 찍는다
      if (!pad.dunno) await k.until(hand.reject(pad)); made.clear();
      if (!slot.dataset.ghost) { slot.dataset.ghost = '1'; const faint = inkWord(best, pxOf(slot), { wet: false }); faint.classList.add('ghost'); slot.append(faint); }
      show(box, h('p', { class: 'why no' }, pad.dunno || !said ? null : [h('b', { class: 'mine', lang: 'ko' }, said), ' '], terms(first)), then.length ? h('p', { class: 'why more' }, terms(then.join(' '))) : null, h('p', { class: 'clue' }, T('k_ghost')));
    }
  }

  /** 찍은 말 하나의 뜻과 소리. 낱말과 문형은 단원에 적힌 뜻, 장면에서 한 말은 그 줄의 번역과 목소리, 그 밖의 말은 뜻을 묻던 물음의 답이나 풀이의 첫 문장이다 */
  function glossOf(id) {
    const u = units.find((x) => id?.startsWith(`${x.unit}-`)); if (!u) return {}; const [head, n] = id.split('.'), all = (key) => u.days.flatMap((d) => d[key] ?? []), cut = (sound, i) => (sound?.cues?.[i] ? { url: sound.url, from: sound.cues[i][0], to: sound.cues[i][1] } : null);
    if (n) { const s = all('scenes').find((x) => x.id === head); return s ? { mean: korean() ? null : L(s.lines[n]), own: cut(s.sound, n) } : {}; }
    const q = [...u.recall ?? [], ...u.fill ?? [], ...all('drill')].find((x) => x.id === id), item = u.items.find((x) => `${u.unit}-${x.id}` === (q ? `${u.unit}-${q.item}` : id));
    if (item) return { mean: L(item.mean), form: item.kind === 'form' ? item.show ?? item.ko : null, own: item.kind === 'word' || !q ? cut(item.sound, 0) : null };
    return q ? { mean: q.kind === 'mean' ? glue(ui.lang, raw(q.options)[q.answer]) : terms(sentencesIn(raw(q.why))[0]) } : {};
  }
  /** 여덟 문제마다 숨을 고른다. 방금 찍은 여덟 말이 다다닥 찍혀 나온다. 누르면 그 칸에 노랑이 차오르고 말이 소리로 들리며 제 뜻대로 움직이고, 찍었던 문장과 뜻이 아래에 나온다. 한 번에 맞히지 못한 말은 옅게 찍힌다 */
  async function glance() { bar(); const last = prints().slice(-8); if (last.length > 3) await k.proofs(last); }
  /** 찍힌 말들을 한 장에 펼친다. 놀이를 마친 뒤에는 알아들은 말이 이렇게 놓인다(way.mjs). word가 있으면 칸에 그 말이 서고, 없으면 문장에서 찍었던 말이 선다 */
  k.proofs = async (last, { top = T('k_sofar'), tip = null, go = T('k_keep_on') } = {}) => {
    const cols = last.length < 4 ? 1 : k.wide() ? 4 : 2, faint = last.findIndex((x) => x.ok === 0), box = h('div', { class: 'opened', lang: ui.lang, 'aria-live': 'polite' }, h('p', { class: 'fine' }, tip ?? T(faint < 0 ? 'k_tap' : 'k_faint'))); let on = null;
    const open = (c, loud = true) => {
      if (on) delete on.el.dataset.on; on = c; c.el.dataset.on = '1'; if (loud) { if (c.own) sound.say(c.own.url, c.own); else sound.hush(); sound.play('squish', { gain: .4, rate: 1.12 }); }
      k.acts.play(c.at, c.acts, { late: .05, soft: !loud ? .3 : c.own ? .5 : .8 }); box.replaceChildren(h('p', { class: 'was', lang: 'ko' }, sentence(c.ko).kids), ...(c.mean ? [h('p', { class: 'mean' }, c.form ? [h('b', { lang: 'ko' }, c.form), ' '] : null, c.mean)] : [])); delete box.dataset.long; if (box.scrollHeight - box.clientHeight > 2) box.dataset.long = '1';
      if (!k.calm()) [...box.children].forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, delay: i * 50, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
    };
    const cells = last.map((x) => { const word = x.word ?? hotOf(x.ko), at = h('span', { class: 'big', lang: 'ko' }, slotOf(widthOf(word) + .06)), own = k.acts.of(x).filter(([, part]) => !part), c = { ...glossOf(x.id), ko: x.ko, word, at, acts: own.length ? own : k.acts.of({ ko: `[[${word}]]` }) }; c.el = h('li', { 'data-faint': x.ok === 0 || null }, h('button', { type: 'button', 'aria-label': word, onclick: () => open(c) }, at)); sound.ready(c.own?.url); return c; });
    if (cells.length % cols) cells.at(-1).el.style.gridColumn = `span ${cols - cells.length % cols + 1}`; // 끝줄에 남는 자리가 없게 마지막 말이 넓게 앉는다
    const grid = h('ul', { class: 'proofs', 'data-cols': cols }, cells.map((c) => c.el)); await k.lay(k.sheet('glance', top, grid, box), 'one', { brisk: 240 });
    const W = cells[0].el.clientWidth - (cols > 2 ? 32 : 20), H = cells[0].el.clientHeight, sizes = cells.map((c) => Math.min(k.wide() ? 58 : cols < 2 ? 52 : 40, H * .52, W / (widthOf(c.word) + .06))); cells.forEach((c, i) => { c.at.style.fontSize = `${sizes[i]}px`; });
    for (const [i, c] of cells.entries()) { const px = sizes[i]; printIn(c.at.firstChild, c.word, { ink: inkWord(c.word, px, { wet: false }) }); if (!k.calm()) { sound.play('stamp', { gain: .5, rate: 1.12 + i * .03 }); paper.jolt(.55); await k.wait(74); } }
    sound.note(3, .02); sound.note(5, .12); const show_ = setTimeout(() => { if (!on) open(cells[Math.max(0, faint)], false); }, faint < 0 ? 1300 : 2500); // 가만히 있으면 말 하나가 스스로 열려, 누르면 무엇이 나오는지 보여 준다. 틀렸던 말이 먼저다
    try { await k.go(go); } finally { clearTimeout(show_); sound.hush(); }
  };

  /** 젤리에 담긴 말을 바꾼다 */
  function rename(p, word) { stage.say(p, word, Math.min(31, (p.w - .86 * p.u) / widthOf(word))); p.hit.setAttribute('aria-label', word); stage.jolt(p, .7); }
  /** 줄마다 뜻을 함께 보일지 바꾸는 단추 */
  function meanTool(lines) {
    let mean = k.keep.get('synk.level.mean') === 'on'; lines.toggleAttribute('data-mean', mean); if (korean()) return [];
    return [h('button', { type: 'button', class: 'word', 'aria-pressed': String(mean), onclick: (e) => { mean = !mean; k.keep.set('synk.level.mean', mean ? 'on' : 'off'); lines.toggleAttribute('data-mean', mean); e.currentTarget.textContent = T(mean ? 'mean_hide' : 'mean_show'); e.currentTarget.setAttribute('aria-pressed', String(mean)); if (lines.settle) lines.settle(); else lines.scrollTo({ top: 1e5, behavior: 'smooth' }); } }, T(mean ? 'mean_hide' : 'mean_show'))];
  }

  /** 사진의 설명이 두 줄이면 그만큼 아래에서 말을 시작한다 */
  const caption = (sheet) => { const el = sheet.querySelector('figcaption'); if (el) sheet.style.setProperty('--cap', `${Math.max(34, el.offsetHeight + 6)}px`); };

  // ── 장면 ──
  /** 한 줄에서 고를 말. 맞는 말과 틀린 말 둘을 줄마다 다른 차례로 섞는다. 표에 없는 줄은 그냥 듣는다 */
  function turnsOf(s) {
    return s.lines.map((l, i) => {
      const own = TURNS[s.id]?.[i]; if (!own) return null; const seed = [...`${s.id}${i}`].reduce((sum, c) => (sum * 31 + c.codePointAt(0)) >>> 0, 7), order = [[0, 1, 2], [1, 0, 2], [1, 2, 0], [0, 2, 1], [2, 0, 1], [2, 1, 0]][seed % 6];
      return { bit: own[0], all: order.map((n) => own[n]) };
    });
  }
  /** 내 말 한 줄. 찍을 마디의 자리는 파여 있고 나머지는 옅게 읽힌다. 답: 자리, 찍힌 뒤의 글, 목소리를 따라 진해지는 손잡이 */
  function mineIn(ko, text, bit) {
    const at = text.indexOf(bit), a = text.lastIndexOf(' ', at) + 1, end = text.indexOf(' ', at + bit.length), b = end < 0 ? text.length : end, n = text.length, slot = slotOf(widthOf(bit) + .5), A = h('span'), B = h('span'), to = [ticker(A, text.slice(0, a)), ticker(B, text.slice(b))];
    const bits = [text.slice(a, at), text.slice(at + bit.length, b)].map((x) => (x ? h('span', { class: 'tick' }, x) : null)), word = h('span', { class: 'tick keep', 'data-on': true }, bit); ko.append(A, h('span', { class: 'held' }, bits[0], slot, bits[1]), B);
    return { slot, word, at: at / n, tick: (t) => { to[0](t * n / Math.max(1, a)); if (t * n >= a) bits.forEach((x) => { if (x) x.dataset.on = '1'; }); to[1]((t * n - b) / Math.max(1, n - b)); } };
  }

  /** 화면이 가려져 있거나 휴대폰이 눕혀 있으면 다시 보일 때까지 기다린다 */
  const shown = async () => { while (document.hidden || document.getElementById('turn')?.hidden === false) await k.wait(180); };

  /** 대화. 남의 말은 저절로 이어지고, 고를 줄에 이르면 그때 젤리 셋이 하나씩 솟는다. 내 차례에는 앞말에 어울리는 말을, 남의 말에서는 들리는 말을 찍는다. 듣기만 하는 동안에는 잉크가 목소리에 맞춰 일렁이고, 잉크를 톡 치면 하던 말을 얼른 마치고 다음 줄로 간다. 말을 하나 찍을 때마다 먹빛이던 장면에 색이 돌고, 다 찍으면 온 장면이 제 색을 찾는다 */
  async function scene({ scene: s }) {
    const chat = s.place === 'chat', plate = plateOf(fileAt(`/img/room-${s.place}-1200.webp`), { dir: k.wide() ? [.8, 1] : [.25, 1], focus: [.5, .74], seed: s.id.length + s.lines.length, calm: k.calm() }), lines = h('div', { class: 'lines' }), sheet = h('section', { class: `sheet s-scene${chat ? ' s-chat' : ''}`, tabindex: '-1' }, h('figure', { class: 'shot' }, plate.el, h('figcaption', { lang: ui.lang }, L(s.where))), lines);
    const url = s.sound?.url, cues = s.sound?.cues ?? [], cue = (i) => ({ from: cues[i]?.[0] ?? 0, to: cues[i]?.[1] ?? null }); let loud = null, pads = [], detour = null, hummed = 0; if (url) sound.clip(url).then((c) => { if (c) loud = cues.map(([a, b]) => levelsOf(c, { from: a, to: b, cols: Math.ceil((b - a) * 24) })); });
    const turns = turnsOf(s), many = turns.filter(Boolean).length; let said = 0; const shake = voice.shaker(() => pads[Math.floor(Math.random() * pads.length)]), GAP = 260;
    bar(meanTool(lines)); await k.lay(sheet, 'talk', { trim: () => { caption(sheet); plate.lay(); } });

    /** 고를 말 셋이 왼쪽부터 하나씩 솟는다 */
    const seat = (i) => { const { all } = turns[i]; pads = deck.lay(all.map((word) => ({ word, value: word })), { abreast: all.every((w) => [...w].length < (view.w < 380 ? 4 : 5)), stack: true, step: 130 }); };
    /** 마지막 줄이 다 보이게 민다. 위에 글줄이 반만 남지 않게 말 하나를 통째로 넘긴다 */
    const down = () => {
      const all = [...lines.children], last = all.at(-1), H = lines.clientHeight, end = last.offsetTop + last.offsetHeight, head = all[0].offsetTop, first = all.find((el) => end + 14 - (el.offsetTop - head) <= H) ?? last, top = Math.max(first.offsetTop - head, end + 14 - H);
      all.forEach((el, i) => el.toggleAttribute('data-past', i < all.indexOf(first))); lines.style.paddingBottom = `${Math.max(26, top + H - end)}px`; lines.goal = top; lines.scrollTo({ top, behavior: k.calm() ? 'auto' : 'smooth' });
    }; lines.settle = () => { if (lines.children.length) down(); };
    for (const by of ['wheel', 'touchmove']) lines.addEventListener(by, () => { for (const el of lines.querySelectorAll('[data-past]')) el.removeAttribute('data-past'); }, { passive: true });
    const tip = h('p', { class: 'top', lang: ui.lang }), guide = (text) => { tip.toggleAttribute('data-gone', !text); if (text) { tip.textContent = text; lines.append(tip); } }; // 걷을 때는 자리를 남겨 둔 채 옅어진다. 다음 줄이 놓일 때 치워서 찍는 순간 글이 튀지 않는다
    /** 한 줄을 종이에 놓는다 */
    const put = (l, i, ko, mine) => {
      lines.querySelectorAll('[data-now]').forEach((el) => el.removeAttribute('data-now'));
      const row = h('button', { type: 'button', class: `say${l.who === 'me' ? ' me' : ''}`, 'data-now': true, 'data-mine': mine ? '1' : null, onclick: () => {
        if (row.dataset.mine) { pads.forEach((p) => stage.jolt(p, .9, 30, 0)); return; }
        row.toggleAttribute('data-open'); if (row === [...lines.querySelectorAll('.say')].at(-1)) down(); const own = detour = sound.say(url, cue(i)).then(() => { if (detour === own) detour = null; }); // 누른 줄을 다시 들려준다. 하던 말은 그 뒤에 처음부터 다시 한다
      } }, s.lines[i - 1]?.who === l.who ? null : h('span', { class: 'who', lang: ui.lang }, nameOf(l.who)), ko, korean() ? null : h('span', { class: 'mean', lang: ui.lang }, L(l)));
      lines.append(row); if (tip.hasAttribute('data-gone')) tip.remove(); else if (tip.isConnected) lines.append(tip); down(); return row;
    };
    /** 목소리가 커질 때마다 젤리들이 번갈아 떨리고, 젤리가 없으면 잉크가 일렁인다 */
    const hum = (v) => { if (pads.length) { shake(v); return; } const now = performance.now(); if (k.calm() || v < .34 || now - hummed < 210) return; hummed = now; stage.ripple(view.w * (.5 + .3 * Math.sin(now / 540)), stage.st.goal + (view.h - stage.st.goal) * (.3 + .16 * Math.sin(now / 330)), .24 + .3 * v); };
    /** 한 줄을 말한다 */
    const speak = (i, tick) => {
      const pulse = (t) => { tick(t); hum((loud ? loud[i][Math.min(loud[i].length - 1, Math.floor(t * loud[i].length))] ?? 0 : .6) * (s.lines[i].who === 'me' ? 1 : .6)); };
      const slow = () => new Promise((done) => { const t0 = performance.now(), long = 60 * [...s.lines[i].ko].length; const go = () => { const t = (performance.now() - t0) / long; pulse(t); if (t < 1) requestAnimationFrame(go); else done('ended'); }; go(); }); // 소리를 못 받으면 글자가 말하는 빠르기로 찍힌다
      return sound.say(url, { ...cue(i), onTime: pulse }).then((how) => (how === 'failed' ? slow() : how));
    };
    /** 듣는 동안 잉크를 톡 치면 'hurry'로 풀린다 */
    const tapped = () => new Promise((r) => { deck.onInk = () => { deck.onInk = null; r('hurry'); }; });
    /** 한 줄을 끝까지 듣는다. 잉크를 치면 하던 말을 얼른 마친다 */
    const listen = async (i, tick) => {
      const skip = tapped();
      for (let n = 0; n < 5; n += 1) {
        await shown(); let how = await k.until(Promise.race([speak(i, tick).then((x) => (x === 'ended' ? sleep(GAP).then(() => x) : x)), skip]));
        if (how === 'stopped' && detour) { how = await k.until(Promise.race([detour, skip])); if (how !== 'hurry') continue; }
        if (how !== 'stopped') break;
      }
      deck.onInk = null; tick(1); sound.hush();
    };
    /** 고른 말을 파인 자리에 찍는다 */
    const print = async (i, ko, { slot, word }, row, pad) => {
      const { bit } = turns[i], mine = s.lines[i].who === 'me', bubble = chat && mine; let ink; guide(null); pin(ko);
      if (bubble) { slot.replaceWith(word); ink = inkBlock(ko.offsetWidth, ko.offsetHeight, 15); ink.classList.add('block'); word.replaceWith(slot); } else ink = inkWord(bit, pxOf(slot), { force: pad.force }); // 단체방에서는 찍는 순간 내 말풍선이 통째로 먹이 된다
      const to = landing(slot, bit); deck.done(pad); await k.until(hand.stamp(pad, to, { heavy: 1.2, hold: 105, size: sizeOf(pad, slot), fit: to, onTouch() { paper.jolt(1.2); delete row.dataset.mine; if (bubble) { slot.replaceWith(word); ko.prepend(ink); } else printIn(slot, bit, { ink }); said += 1; plate.pour(said / many, said < many ? 1000 : 1500); for (const [n, at] of said < many ? [[said % 5, .05]] : [[3, .05], [5, .17], [7, .31]]) sound.note(n, at); } }));
      collect(s.lines[i].ko.replace(bit, `[[${bit}]]`), { id: `${s.id}.${i}` }); hand.peel(pad); deck.melt(); pads = [];
    };
    /** 어울리지 않는 말은 종이가 밀어내고 잉크로 가라앉는다. 하려던 말의 뜻이 줄 밑에 나온다 */
    const refuse = async ({ slot }, row, pad) => {
      const to = goalOf(slot); deck.done(pad); guide(null); await k.until(hand.stamp(pad, to, { heavy: .8, hold: 50, size: sizeOf(pad, slot), fit: to, onTouch() { paper.jolt(.6); } }));
      if (!korean() && !row.hasAttribute('data-open')) { row.setAttribute('data-open', ''); down(); } pads = pads.filter((p) => p !== pad); await k.until(hand.reject(pad)); hand.sink(pad, 240);
    };

    guide(turns[0] && s.lines[0].who !== 'me' ? once('k_scene') : null); await k.wait(tip.isConnected ? 900 : 420); // 안내는 빈칸이 놓이는 줄에서만 나온다
    for (const [i, l] of s.lines.entries()) {
      const mine = l.who === 'me', turn = turns[i], ko = h('span', { class: 'ko', lang: 'ko' }), made = turn ? mineIn(ko, l.ko, turn.bit) : null, tick = made?.tick ?? ticker(ko, l.ko), row = put(l, i, ko, mine && made), spot = made && { el: made.slot, at: () => middle(made.slot), reach: 96 };
      if (!made) { if (i && !mine) await k.wait(110); await listen(i, tick); continue; }
      let told = null; const tell = () => { told = speak(i, tick).then(() => tick(1)); };
      if (mine) { const say = once('k_me'); guide(say); if (say) down(); } else { if (i) { const say = once('k_scene'); guide(say); if (say) down(); } await shown(); tell(); await k.wait(120); }
      seat(i);
      for (;;) {
        const { pad } = await k.until(deck.press({ to: [spot], coax: mine ? 5000 : 1000 * ((cues[i]?.[1] ?? 4) - (cues[i]?.[0] ?? 0)) + 2600 }));
        if (pad.value === turn.bit) { await print(i, ko, made, row, pad); break; }
        await refuse(made, row, pad); if (!mine) { sound.hush(); await told; tell(); } // 못 알아들었으면 그 줄을 다시 들려준다
      }
      if (mine) await listen(i, tick); else { const how = await k.until(Promise.race([told.then(() => sleep(GAP)), tapped()])); deck.onInk = null; if (how === 'hurry') { tick(1); sound.hush(); } }
    }
    await k.go(T('next')); sound.hush(); bar();
  }

  // ── 새 말 ──
  /** 새 문형: 어떤 말에 붙는지 손으로 대 보고, 붙은 말을 문장에 찍는다. 못 붙는 말(off)은 튕겨 나가며 까닭을 남긴다 */
  async function join({ item }, [base, made, off = []]) {
    const text = item.line.ko.replace(/\[\[|\]\]/g, ''), { kids, slots: [slot] } = sentence(text.replace(made, '[[ ]]'), { wide: widthOf(made) + .45 }), box = after(), form = item.show ?? item.ko;
    sound.ready(item.sound?.url); await k.lay(k.sheet('join', T('k_join'), [h('p', { class: 'form' }, h('b', { lang: 'ko' }, form), h('span', { lang: ui.lang }, L(item.mean))), line(kids, text, '', k.wide() ? 48 : 32)], box), 'fit');
    const turn = [...item.id].reduce((sum, c) => sum + c.codePointAt(0), 0) % 3, all = [base, ...off.map(([word]) => word)], p = await deck.join(form, all.map((_, i) => all[(i + turn) % all.length]), base, made, k.until, (word) => { const why = off.find(([w]) => w === word)?.[1]; if (why) show(box, h('p', { class: 'why no' }, terms(T(`k_off_${why}`, { word })))); }); box.replaceChildren(); await k.until(deck.press({ to: [{ el: slot, at: () => middle(slot), reach: 90 }], coax: 5000 }));
    const ink = inkWord(made, pxOf(slot), { force: p.force }), to = landing(slot, made); deck.done(p); await k.until(hand.stamp(p, to, { heavy: 1.35, hold: 115, size: sizeOf(p, slot), fit: to, onTouch() { paper.jolt(1.4); printIn(slot, made, { ink }); sound.note(2, .05); } })); hand.peel(p); collect(text.replace(made, `[[${made}]]`));
    k.edge('one'); show(box, korean() ? null : h('p', { class: 'fine' }, L(item.line)), h('div', { class: 'how' }, sentencesIn(raw(item.how)).map((x) => h('p', {}, terms(x))))); box.closest('.in').scrollTo({ top: 0 });
    const cues = item.sound?.cues ?? [], told = slot.closest('.line'), list = k.acts.of({ ko: item.line.ko }); let left = false; k.acts.play(told, list, { late: .4, soft: .6 }); told.addEventListener('click', () => k.acts.play(told, list, { soft: .8 })); (async () => { for (const [from, to] of cues.slice(0, 2)) { if (left || await sound.say(item.sound.url, { from, to }) !== 'ended') return; await sleep(300); } })();
    try { await k.go(T('next')); } finally { left = true; sound.hush(); }
  }
  async function card({ item }) {
    const made = joinOf(item); if (made && item.line.ko.replace(/\[\[|\]\]/g, '').includes(made[1])) { await join({ item }, made); return; }
    const form = item.kind === 'form', nameOf_ = (x) => x.show ?? x.ko, word = nameOf_(item), [a, b] = item.sound?.cues ?? [], words = run.steps.filter((x) => x.kind === 'card' && x.item.kind === 'word').map((x) => x.item), from = Math.max(0, Math.min(words.indexOf(item) - words.indexOf(item) % 4, words.length - 4)), left = form ? [item] : words.slice(from, from + 4), n = left.length;
    const wide = Math.max(...left.map((x) => widthOf(nameOf_(x)))), px = Math.min(k.wide() ? 168 : Math.min(142, view.h * (n > 2 ? .15 : .17)), (k.wide() ? 640 : view.w - 60) / (wide + .3)), slot = slotOf(widthOf(word) + .24), box = after(), at = h('div', { class: 'big', lang: 'ko', vars: { '--fs': `${px}px` } }, slot);
    sound.ready(item.sound?.url); await k.lay(k.sheet('card', T(form ? 'k_card_f' : 'k_card_w'), at, box), n > 2 ? 'four' : n > 1 ? 'one' : 'big');
    // 새 낱말은 귀로 먼저 만난다. 들리는 말을 오늘의 새 낱말 넷 가운데서 골라 찍는다. 이미 찍은 낱말도 함께 나와서 마지막 하나까지 고르게 된다. 소리를 못 듣는 자리에서는 옅은 글자가 비쳐 따라 찍을 수 있다
    const seed = [...item.id].reduce((sum, c) => sum * 31 + c.codePointAt(0) >>> 0, 7), order = left.map((x, i) => [(seed >>> (i * 3)) % 97 + i / 10, x]).sort((x, y) => x[0] - y[0]).map(([, x]) => x);
    deck.lay(order.map((x) => ({ word: nameOf_(x), value: x.id })), n > 1 ? { fine: 2.4 } : { big: true, px: Math.max(38, Math.min(70, px / 2.3)), fine: 2.3 });
    let over = false, tries = 0; const spot = { el: slot, at: () => middle(slot), reach: 110 };
    const ghost = () => { if (over || slot.firstChild) return; const faint = inkWord(word, px, { wet: false }); faint.classList.add('ghost'); faint.style.left = `${(widthOf(word) + .06) / 2}em`; slot.append(faint); };
    const ring = async () => { if (!a) return 'failed'; slot.dataset.ring = '1'; const how = await sound.say(item.sound.url, { from: a[0], to: a[1] }); delete slot.dataset.ring; return how; };
    if (!form) { at.closest('.in').addEventListener('click', () => { if (!over) ring(); }); (async () => { for (const ms of [240, 2600]) { await sleep(ms); if (over || await ring() === 'failed') break; } await sleep(over ? 0 : 2800); ghost(); })(); }
    for (let pad; ;) {
      ({ pad } = await k.until(deck.press({ to: [spot] }))); const right = pad.value === item.id, to = right ? landing(slot, word) : goalOf(slot), ink = right ? inkWord(word, px, { force: pad.force }) : null; tries += 1; if (right) { over = true; deck.done(pad); }
      await k.until(hand.stamp(pad, to, { heavy: right ? 1.7 : .8, hold: right ? 140 : 50, size: px / pad.px, fit: to, onTouch() { paper.jolt(right ? 1.9 : .6); if (right) printIn(slot, word, { ink }); } }));
      if (right) { hand.peel(pad); break; } await k.until(hand.reject(pad)); if (tries > 1) ghost(); ring();
    }
    deck.melt(); collect(item.line.ko, { id: `${placeOf(run.id).unit}-${item.id}` }); const big = [...k.acts.of({ ko: `[[${word}]]` })], small = k.acts.of({ ko: item.line.ko }); k.acts.play(at, big, { late: .16, soft: .6 }); await k.wait(n > 1 ? 130 : 0); k.edge('one'); const { kids } = sentence(item.line.ko), said = h('p', { class: 'ex', lang: 'ko' }, kids); let gone = false;
    show(box, h('p', { class: 'means' }, L(item.mean)), h('div', { class: 'exs' }, said, korean() ? null : h('p', { class: 'fine' }, L(item.line))), form ? h('div', { class: 'how' }, sentencesIn(raw(item.how)).map((x) => h('p', {}, terms(x)))) : null, form || !b ? null : stay()); box.closest('.in').scrollTo({ top: 0 });
    const line_ = async () => { said.dataset.now = '1'; k.acts.play(said, small, { late: .1, soft: .5 }); await sound.say(item.sound.url, { from: b[0], to: b[1] }); delete said.dataset.now; };
    (async () => { if (!a) return; if (await sound.say(item.sound.url, { from: a[0], to: a[1] }) !== 'ended' || gone) return; await sleep(320); if (!gone && b) line_(); })();
    said.addEventListener('click', () => b && line_()); at.addEventListener('click', () => { k.acts.play(at, big, { soft: .6 }); if (a) sound.say(item.sound.url, { from: a[0], to: a[1] }); });
    try { await k.go(T('next'), { within: form || !b ? 0 : 1000 * (a[1] - a[0] + b[1] - b[0]) + 1500 }); } finally { gone = true; sound.hush(); } // 보기 문장이 들리는 동안 「다음」이 차오르고, 다 들리면 저절로 넘어간다
  }

  // ── 글 읽기 ──
  /** 「때: 6월 둘째 주 …」처럼 이름과 값으로 된 짧은 줄은 서류의 머리로 세운다 */
  function para(p) { const brief = [...p].length < 40 && !/[.?!]$/.test(p), [, name, held] = (brief && /^([가-힣]{1,4}): (.+)$/u.exec(p)) || []; return name ? h('p', { class: 'entry' }, h('span', {}, name), h('b', {}, glue('ko', held))) : h('p', { class: 'para' }, glue('ko', p.replace(/\[\[|\]\]/g, ''))); }
  /** 시험 문제의 글. 빈칸은 파인 자리로 보인다. 안내문은 이름 아래 줄마다 금을 긋고, (가)와 (나)는 둘째 줄이 글에 맞게 앉힌다 */
  function passageOf(text) {
    const slots = [], paras = text.split(/\n+/).map((p) => {
      const name = /^[[〈](.+)[\]〉]$/.exec(p) ?? /^제목: (.+)$/.exec(p); if (name) return h('h2', { class: 'bill' }, glue('ko', name[1]));
      const [, sign, rest] = /^([·•-]|\([가-힣]\)) ?(.+)$/.exec(p) ?? [], [, key, held] = (sign && !sign.startsWith('(') && /^([가-힣 ]{1,10}): (.+)$/.exec(rest)) || [];
      if (sign) return h('p', { class: sign.startsWith('(') ? 'turn' : 'item' }, key || sign.startsWith('(') ? h('span', {}, key ?? sign) : null, h('span', {}, glue('ko', held ?? rest)));
      const one = sentence(p.replace(BLANK, '[[ ]]'), { wide: 4.2 }); slots.push(...one.slots); return h('p', { class: 'para' }, one.kids);
    });
    return { el: h('div', { class: `passage text${[...text].length <= 60 ? ' brief' : ''}`, lang: 'ko' }, paras), slot: slots[0] ?? null };
  }
  async function read({ text }) {
    const left = [...(text.words ?? [])], paras = text.paras.map((p) => {
      const el = para(p), hits = left.map((w) => [el.lastChild.nodeType === 3 ? el.lastChild.data.indexOf(w.ko) : -1, w]).filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0]); if (!hits.length) return el;
      let rest = el.lastChild.data, from = 0; const kids = [];
      for (const [at, w] of hits) { if (at < from) continue; left.splice(left.indexOf(w), 1); const gloss = h('span', { class: 'gloss', lang: ui.lang, hidden: true }, L(w.mean)); kids.push(rest.slice(from, at), h('button', { type: 'button', class: 'hard', 'aria-expanded': 'false', onclick: (e) => { gloss.hidden = !gloss.hidden; e.currentTarget.setAttribute('aria-expanded', String(!gloss.hidden)); sound.play('key', { gain: .4 }); } }, w.ko), gloss); from = at + w.ko.length; }
      rest = rest.slice(from); el.replaceChildren(...kids, rest); return el;
    });
    await k.lay(k.sheet('read', T('k_read'), [h('h1', { class: 'title', lang: 'ko' }, text.title), h('div', { class: 'text', lang: 'ko' }, paras)], left.length ? h('dl', { class: 'words' }, left.flatMap((w) => [h('dt', { lang: 'ko' }, w.ko), h('dd', { lang: ui.lang }, L(w.mean))])) : null), 'tall');
    await k.go(T('k_read_done'));
  }

  // ── 글 이어 쓰기 ──
  async function write({ task }) {
    if (task.kind !== 'gap') { await pen.write({ task }); return; }
    const paras = task.text.split('\n').map((p) => sentence(p, { wide: 6.4 })), slots = paras.flatMap((p) => p.slots), hint = h('p', { class: 'hint', lang: ui.lang }), sheet = k.sheet('write', L(task.ask), h('div', { class: 'text', lang: 'ko' }, paras.map(({ kids }) => h('p', { class: 'para' }, kids))));
    sheet.append(hint); await k.lay(sheet, 'words'); const guide = (text) => { hint.replaceChildren(...terms(text)); sheet.style.removeProperty('--hint'); sheet.style.setProperty('--hint', `${Math.max(72, hint.scrollHeight + 1)}px`); };
    /** 글은 처음부터 읽힌다. 빈칸이 가려 있을 때만 밀고, 글줄이 반만 남지 않게 줄 사이에서 멈춘다 */
    const toSlot = (slot) => {
      const inn = sheet.querySelector('.in'), base = rectOf(inn).top, bar = parseFloat(getComputedStyle(inn).paddingTop) - 6, from = (el) => rectOf(el).top - base + inn.scrollTop, tall = parseFloat(getComputedStyle(slot.closest('.para')).lineHeight), low = from(slot) + rectOf(slot).height + tall - inn.clientHeight, high = from(slot) - bar;
      if (inn.scrollTop >= low && inn.scrollTop <= high) return;
      const tops = [...sheet.querySelectorAll('.para')].flatMap((p) => Array.from({ length: Math.round(rectOf(p).height / tall) }, (_, i) => from(p) + i * tall - bar)), to = Math.min(high, tops.find((y) => y >= low) ?? low), text = sheet.querySelector('.text'), short = to - (inn.scrollHeight - inn.clientHeight - (parseFloat(text.style.paddingBottom) || 0));
      if (short > 0) text.style.paddingBottom = `${short}px`; inn.scrollTo({ top: to, behavior: k.calm() ? 'auto' : 'smooth' });
    };
    for (let g = 0; g < task.gaps.length; g += 1) {
      const gap = task.gaps[g], slot = slots[g], spot = { el: slot, at: () => middle(slot), reach: 90 }, made = build({ max: 22, space: true }); let old = run.words[`g${g + 1}`]; if (old) made.set(old);
      for (let first = true; ; first = false) {
        slot.dataset.now = '1'; if (first) guide(raw(gap.hint)); toSlot(slot);
        const { pad } = await k.until(deck.press({ to: [spot] })), said = made.typer.text.trim(), found = look(said, { must: gap.must }).must, ok = found.every(Boolean), ink = inkWord(said, pxOf(slot)), to = ok ? landing(slot, said) : goalOf(slot); if (ok) deck.done(pad);
        await k.until(hand.stamp(pad, to, { heavy: ok ? 1.1 : .8, hold: ok ? 100 : 50, size: sizeOf(pad, slot), fit: to, onTouch() { paper.jolt(ok ? 1.1 : .6); if (ok) { printIn(slot, said, { ink }); sound.note(g + 2, .05); } } }));
        if (ok || !first) { if (!ok) { printIn(slot, said, { ink }); deck.done(pad); } delete slot.dataset.now; hand.peel(pad); deck.melt(); run.words[`g${g + 1}`] = said; keepRun(); said.replace(/[.,?!]/g, '').split(/\s+/).forEach(collect); await k.wait(620); break; }
        await k.until(hand.reject(pad)); guide(T('found_no', { what: raw(gap.must[found.indexOf(false)].say) })); old = said;
      }
    }
    hint.replaceChildren(); await k.go(T('next'));
  }
  /** 물음의 꼴마다 손이 할 일을 고른다. 시험 문제도 빈칸이 짧은 말이면 젤리로 찍는다 */
  function wayOf(step) {
    const { q } = step; if (q.kind === 'type') return [type, step];
    if (q.passage && [...q.passage].length < 110 && BLANK.test(q.passage) && q.options.every((o) => widthOf(o) < 6.6)) return [pick, { ...step, q: { ...q, ko: q.passage.replace(BLANK, '[[ ]]') } }];
    if (q.passage && /^「 」/.test(q.ask)) return [choose, { ...step, q: { ...q, ko: q.passage.replace(/「([^」]+)」/, '[[$1]]'), passage: null } }];
    if (FITS[q.id]) return [fit, step];
    return [Array.isArray(q.options) && q.ko && /\[\[\s*\]\]/.test(q.ko) && q.options.every((o) => widthOf(o) < (k.wide() ? 10 : 11)) ? pick : choose, step];
  }
  const ask = (step) => { const [way, as] = wayOf(step); return way(as); };
  const bar = (tools = lastTool()) => k.bar({ at: Math.min(run.at + 1, run.steps.length), of: run.steps.length, close: () => k.jump('today'), tools });
  /** 새 문형을 붙여 보는 카드의 말들: [붙는 말, 붙은 꼴, 못 붙는 말들] */
  const joinOf = (item) => JOINS[`${unitOf(run.id).unit}/${item.id}`];
  const s = { run: () => run, bar, line, terms, nameOf, nick, short, rename, meanTool, gather, keepRun, caption }, voice = createVoice(k, s), pen = createPen(k, s, voice);
  const STEPS = { ask, scene, card, read, write, fix: pen.fix, hear: voice.hear, echo: voice.echo, talk: voice.talk };
  k.edge = (kind) => { k.rim(kind); }; k.voice = voice; k.wayOf = wayOf;
  // 점검에서 걸음과 자판을 부른다
  k.steps = () => (run?.steps ?? []).map((x) => ({ ...x, way: x.kind !== 'ask' ? x.kind : wayOf(x)[0] === fit ? 'fit' : wayOf(x)[0].name, join: x.kind === 'card' ? joinOf(x.item) : null })); k.at = () => run?.at ?? -1; k.run = () => run; k.glossOf = glossOf; k.strokes = strokesOf;
  k.type = (text) => { for (const j of strokesOf(text)) { if (j === ' ') { deck.strike('space'); continue; } const key = KEYS.get(j); if (key?.[1]) deck.strike('shift'); if (key) deck.strike(key[0]); else deck.onKey?.('text', j); } };

  return async function study({ id, from = null }) {
    const kept = store.get().now, same = kept?.id === id, plain_ = stepsOf(units, id, { ids: same ? kept.ids : null, missed: Object.values(store.get().missed).flat() }).filter((s) => s.kind !== 'brief'), steps = same || from !== null ? plain_ : mixed(plain_); // 쓰기의 물음은 쓰는 종이 위에 함께 찍는다
    if (steps.at(-1).kind === 'talk') steps.push({ kind: 'fix', task: steps.at(-1).task }); // 말하기도 끝에 스스로 확인한다
    run = { id, steps, at: from ?? (same ? Math.min(kept.at, steps.length) : 0), asked: same ? kept.asked : 0, right: same ? kept.right : 0, words: same ? { ...kept.words } : {}, lost: [], streak: 0, seen: {} };
    k.where = ['study', { id }]; k.back = () => k.jump('today');
    const speaks = (step) => step?.kind === 'echo' || step?.kind === 'talk';
    try { for (; run.at < steps.length; run.at += 1) { keepRun(); bar(); if (steps[run.at].kind !== 'ask') run.last = null; await STEPS[steps[run.at].kind](steps[run.at]); if (!speaks(steps[run.at + 1])) sound.mic.close(); if (steps[run.at].recall && run.at % 8 === 7 && run.at + 1 < steps.length) await glance(); } } finally { sound.mic.close(); }
    const s = store.get(), t = todayOf({ units: units.map((u) => u.unit), done: s.done, blocks: s.plan?.blocks ?? 2, day: s.day, now: localDay() });
    store.set({ day: t.day, done: [...s.done, id], now: null });
    return ['today', { just: id, asked: run.asked, right: run.right }];
  };
}
