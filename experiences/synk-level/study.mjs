// 4급 과정의 오늘 화면(today)과 15분 공부(study). 문(app.mjs)이 넘긴 도구 k로 그린다.
// 공부는 lib/steps.mjs가 편 화면을 하나씩 보인다. 한 화면을 지날 때마다 어디까지 했는지 기기에 남긴다.
// 짜임은 문과 같다. 배울 말과 물음은 사진 속 하늘에 크게 서고, 고를 답과 풀이는 흰 판에 놓인다.
// 긴 글을 읽거나 쓸 때 휴대폰에서는 사진을 물리고 흰 바탕에 둔다(flat). 큰 화면에서는 왼쪽에 흰 지면이 서고(leaf) 오른쪽에 그 장소의 사진과 판이 남는다.
import STUDY from './content/study-copy.json' with { type: 'json' };
import { addCopy, around, dayOf, glue } from './copy.mjs';
import { button, h, icon, quiet } from './dom.mjs';
import { COURSE, today as dayKR } from './lib/plan.mjs';
import { learnedOn, mark, missOf, stepsOf } from './lib/steps.mjs';
import { citesOf, cut, isTerm, lit, quoted, reasonsOf, sentencesIn } from './lib/text.mjs';
import { accepts, placeOf, todayOf } from './lib/unit.mjs';
import { linesOf, look, spotsOf } from './lib/write.mjs';

addCopy(STUDY);
const DAY = 86_400_000;
const daysTo = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const pad = (n) => String(n).padStart(2, '0');

export function createStudy(k) {
  const { ui, T, store, player, calm, wide, EASE } = k;
  const s = { run: null, bar: null, answer: null, last: null, loud: false, mean: false, deaf: false, leaf: null };
  const raw = (three) => glue(ui.lang, three[ui.lang] ?? three.en); // 원고의 「」가 그대로 있는 글. 문장으로 나누거나 굵게 세울 때만 쓴다
  const L = (three) => quoted(raw(three));
  const korean = () => ui.lang === 'ko';

  const unitOf = (id) => k.units.find((u) => u.unit === id.slice(0, 3)); // 과정의 첫 단원부터 열린 단원까지

  // ── 오늘 ──
  function today() {
    const { plan, done, day, now: kept } = store.get(), now = dayKR(), exam = k.examOf(plan?.round);
    k.season(exam ? k.seasonOf(exam) : 'winter');
    const t = todayOf({ units: k.units.map((u) => u.unit), done, blocks: plan?.blocks ?? 4, day, now });
    if (day?.on !== t.day.on || day.left !== t.day.left) k.save({ day: t.day });
    if (!t.next) return ended();
    const at = placeOf(t.next), week = k.weekOf(at.unit), resume = kept?.id === t.next;
    if (t.over) k.question(T('today_done_h'), T('today_done_p'));
    else k.number({ label: exam ? T('today_exam', { date: dayOf(exam, ui.lang), n: daysTo(now, exam) }) : T('today_h'), ...around(ui.lang, 'today_left', 'min', (t.cells - t.filled) * COURSE.minutes) });
    const { title, lang, text } = nameOf(t.next);
    const cells = h('div', { class: 'cells', 'aria-hidden': 'true' }, Array.from({ length: t.cells }, (_, i) => h('i', { class: i < t.filled ? 'done' : i === t.filled ? 'now' : null }, i < t.filled ? icon('check') : i === t.filled ? T('mark_now') : null)));
    return {
      body: [s.last?.asked ? h('p', { class: 'just', role: 'status' }, T(s.last.right === s.last.asked ? 'today_all' : comesBack(s.last.id) ? 'today_score' : 'today_score_only', { right: s.last.right, n: s.last.asked })) : null,
        cells, t.over ? null : h('p', { class: 'fine' }, T(t.filled ? 'today_cells' : 'today_cells_0', { n: t.filled, of: t.cells })),
        h('div', { class: 'next' }, h('p', { class: 'label' }, T('today_where', { week, day: at.day }), ' ', h('span', {}, T(partOf(t.next)))), h('h2', { lang }, title), h('p', {}, text), noMissed(t.next) ? h('p', {}, T('recall_moved')) : null)],
      dock: [(t.over ? quiet : button)(T(resume ? 'today_resume' : t.over ? 'today_one_more' : 'today_start'), () => begin(t.next))],
    };
  }
  /** 오늘 화면의 메뉴에 더하는 줄. 날마다 여는 화면에는 할 공부만 두고, 가끔 바꾸는 것은 메뉴에 둔다 */
  const menu = () => [[T('today_plan'), () => { k.shut(); k.goTo('plan'); }]];
  /** 6일의 되살리기는 이 단원에서 틀린 것부터 나온다. 옮겨 온 공부에는 틀린 기록이 없으니 시작하기 전에 알린다 */
  function noMissed(id) {
    const { unit, day, part } = placeOf(id), { moved, missed } = store.get();
    return moved === unit && day === 6 && part === 'recall' && !missed[unit]?.length;
  }
  /** 열린 단원을 다 끝냈다. 이어 하고 싶은지만 묻는다 */
  function ended() {
    const said = s.kept || store.get().sent.includes('level_keep_going');
    k.question(T('end_h'), T('end_p'));
    return { body: [h('p', { class: 'lead' }, T(said ? 'end_thanks' : 'end_ask'))], dock: [said ? k.notify() : button(T('end_yes'), () => { s.kept = true; k.report(['level_keep_going']); k.draw(); })] };
  }
  /** 공부의 갈래. 6일은 확인하는 날이라 이름이 다르고, 글과 과제는 그날 하는 것의 이름을 쓴다 */
  function partOf(id) {
    const { day, part } = placeOf(id), d = unitOf(id).days[day - 1];
    if (part === 'recall') return 'part_recall';
    if (day === 6) return { learn: 'part_learn6', take: 'part_take6', make: 'part_make6' }[part];
    if (part === 'learn') return day === 5 ? 'part_mix' : 'part_learn';
    if (part === 'take') return d.take.kind === 'read' ? 'p_reading' : 'p_listening';
    return d.make.kind === 'speak' ? 'part_speaking' : 'p_writing';
  }
  /** 틀린 것이 다음 되살리기에 다시 나오는 공부인지. 글과 소리의 물음, 6일의 확인 문제는 기록하지 않는다 */
  const comesBack = (id) => { const { day, part } = placeOf(id); return part === 'recall' || (part === 'learn' && day < 6); };
  function nameOf(id) {
    const { day, part } = placeOf(id), u = unitOf(id), d = u.days[day - 1];
    if (part === 'recall') return { title: T('name_recall'), text: T(day === 6 ? 'text_recall6' : 'text_recall') };
    if (part === 'learn') {
      if (d.listen) return { title: T('name_listen6'), text: T('text_six') };
      const forms = learnedOn(u, day).filter((x) => x.kind === 'form');
      if (!forms.length) return { title: T('name_mix'), text: u.items.filter((x) => x.kind === 'form').map((x) => x.show ?? x.ko).join(', ') };
      return { title: forms[0].show ?? forms[0].ko, lang: 'ko', text: L(forms[0].mean) };
    }
    if (part === 'take') return d.read ? { title: T('name_read6'), text: T('text_six') } : { title: d.take.title, lang: 'ko', text: T(`text_${d.take.kind}`) };
    return { title: T(`name_${d.make.kind}`), text: L(d.make.ask) };
  }

  // ── 공부 시작, 넘기기, 끝내기 ──
  function begin(id) {
    const { now, missed } = store.get(), kept = now?.id === id ? now : null;
    const steps = stepsOf(k.units, id, { ids: kept?.ids, missed: Object.values(missed).flat() });
    s.run = { id, steps, at: Math.min(kept?.at ?? 0, steps.length - 1), asked: kept?.asked ?? 0, right: kept?.right ?? 0, words: { ...kept?.words }, ids: steps[0].recall ? steps.map((x) => x.q.id) : [], left: kept?.left ?? null };
    s.last = null; s.deaf = false; s.bar = null; s.room = null; s.leaf = null;
    new Set(steps.map(roomOf).filter(Boolean)).forEach(k.fetchSeason);
    fresh();
    k.goTo('study');
  }
  const fresh = () => { s.answer = null; s.plays = 0; s.model = 0; s.check = 0; s.open = false; };
  const keep = () => { const { id, at, asked, right, ids, words, left } = s.run; k.save({ now: { id, at, asked, right, ids, words, ...(left === null ? {} : { left }) } }); };
  function next() {
    player.stop();
    const { run } = s;
    if (run.at + 1 >= run.steps.length) { finish(); return; }
    run.at += 1;
    if (!run.steps[run.at].sound) s.deaf = false;
    fresh(); keep();
    k.swap(k.draw, 1);
    if (s.loud) (k.body.querySelector('[data-auto]') ?? k.dock.querySelector('[data-auto]'))?.click(); // 한 번 들은 뒤로는 다음 소리가 저절로 난다
  }
  function finish() {
    const { id, asked, right } = s.run;
    clearInterval(s.clock); clearTimeout(s.later);
    s.last = { id, asked, right }; s.run = null;
    k.save({ done: [...store.get().done, id], now: null });
    k.goTo('today', { replace: true });
  }
  function leave() { clearTimeout(s.later); clearInterval(s.clock); keep(); k.say(T('check_quit')); k.goBack(); }

  // ── 공부 화면의 틀 ──
  /** 위 띠: 닫기, 막대, 몇 째인지. 막대와 숫자는 같은 셈이다(3 / 6이면 막대도 절반). 한 공부 동안 같은 띠를 고쳐 쓴다. 글을 고칠 때는 확인할 물음 하나가 한 걸음이다 */
  function bar(extra) {
    const { steps } = s.run, all = steps.length - 1 + (steps.at(-1).task?.check?.length ?? 1), at = s.run.at + s.check + 1;
    s.bar ??= h('div', { class: 'steps' }, h('button', { type: 'button', class: 'icon', 'aria-label': T('close'), onclick: leave }, icon('close')), h('div', { class: 'run', 'aria-hidden': 'true' }, h('i', { vars: { '--t': at / all } })), h('div', { class: 'extra' }));
    s.bar.querySelector('.run i').style.setProperty('--t', at / all);
    s.bar.lastChild.replaceChildren(extra ?? h('span', { class: 'of' }, `${at} / ${all}`));
    return s.bar;
  }
  /** 장면, 글과 소리, 쓰기와 말하기에는 그 장소의 사진이 있다. 그 뒤의 물음도 그 자리에서 푼다 */
  const roomOf = (step) => { const at = (step.scene ?? step.take ?? step.sound ?? step.text ?? step.task)?.place; return at ? `room-${at}` : null; };
  function study() {
    const step = s.run.steps[s.run.at];
    s.room = roomOf(step) ?? s.room;
    if (s.room) k.season(s.room);
    const made = STEPS[step.kind](step), flat = Boolean(made.flat);
    if (made.leaf) k.lay(made.leaf); else if (made.sky) k.speak(...made.sky); else k.question(nameOf(s.run.id).title);
    return {
      flat, top: bar(made.extra), fill: made.fill,
      body: [h('div', { class: `study${flat ? ' flat' : ''}`, 'data-kind': step.kind, lang: 'ko' }, (made.flat ?? made.body).filter(Boolean))],
      dock: made.dock,
    };
  }
  const label = (text) => h('p', { class: 'label', lang: ui.lang }, text);
  const mine = (text, cls = 'mean') => h('p', { class: cls, lang: ui.lang }, text);
  /** 풀이 속 「한국어」는 굵게 세운다. 한국어 화면에서는 뒤에 붙는 말과 갈라 읽히게 따옴표도 둔다. core를 주면 그 글자가 든 말만 굵다(문형 카드에서 배울 말과 견줄 말을 가른다) */
  const terms = (text, core = '') => text.split(/(「[^」]*」)/).filter(Boolean).flatMap((x) => {
    if (!x.startsWith('「')) return [x];
    const word = x.slice(1, -1), heavy = isTerm(word) && word.replaceAll('\u2060', '').replaceAll('\u00a0', ' ').includes(core);
    if (korean()) return heavy ? ['‘', h('b', {}, word), '’'] : [quoted(x)];
    return heavy ? [h('b', { lang: 'ko' }, word)] : [quoted(x)[0], h('span', { lang: 'ko' }, word), quoted(x).at(-1)];
  });
  /** 하늘의 글: 작은 이름표와 큰 글. 글이 길수록 작게 쓴다. kind는 line 문장, title 제목, word 낱말 하나 */
  function inSky(kind, small, big, { lang = 'ko', n = [...String(big)].length, id = null, more = null } = {}) {
    if (typeof big === 'string') big = glue(lang, big);
    const z = n <= 14 ? 1.12 : n <= 28 ? 1 : n <= 44 ? 0.86 : n <= 64 ? 0.74 : 0.64;
    return [`q s ${kind}`, small ? h('p', { class: 'lab', lang: ui.lang }, small) : null, h('h1', { tabindex: '-1', lang, id, vars: { '--n': Math.max(n, 2), '--z': z } }, typeof big === 'string' ? bySentence(big) : big), more];
  }
  /** 문장이 둘 이상이면 되도록 문장이 끝나는 곳에서 줄을 바꾼다 */
  function bySentence(text) {
    const all = text.split(/(?<=[.?!])\s+/);
    return all.length < 2 ? text : all.flatMap((x, i) => [i ? ' ' : '', h('span', { class: 'one' }, x)]);
  }
  /** 「[[안건]]」은 진하게, 「[[ ]]」은 시험지처럼 괄호로. fill이 있으면 괄호 자리에 그 말이 들어선다 */
  function sentence(text, fill) {
    return text.split(/(\[\[[^\]]*\]\])/).filter(Boolean).map((part) => {
      const held = /^\[\[\s*(.*?)\s*\]\]$/.exec(part);
      if (!held) return part;
      return held[1] ? h('b', {}, held[1]) : fill ?? h('span', { class: 'gap', role: 'img', 'aria-label': '빈칸' }, '(', h('span', {}), ')');
    });
  }
  const bare = (text) => text.replace(/\[\[\s*\]\]/g, '(    )').replace(/\[\[([^\]]+)\]\]/g, '$1');
  const nameOfWho = (who) => (who === 'me' ? T('me') : unitOf(s.run.id).cast[who] ? L(unitOf(s.run.id).cast[who].name) : who);

  // ── 소리 ──
  /** 듣기 단추. rows를 주면 지금 나는 줄만 또렷하게 하고, only를 주면 그 토막만 낸다. say는 「소리 듣기」 대신 적을 이름이다 */
  function listen(sound, { rows = [], only = null, say = null } = {}) {
    if (!sound) return null;
    const cues = sound.cues ?? [], cut = only === null ? {} : { from: cues[only][0], to: cues[only][1] }, name = h('span', {}, say ?? T('sound_play'));
    const btn = h('button', { type: 'button', class: 'btn quiet hear', 'data-play': true, 'aria-label': say ? `${say}, ${T('sound_play')}` : null, onclick: async () => {
      if (btn.dataset.on) { player.stop(); return; }
      s.loud = true;
      const how = await sing(btn, sound, rows, cut, (on) => btn.replaceChildren(icon(on ? 'stop' : 'play'), name));
      if (how === 'ended' && !say) name.textContent = T('sound_replay');
    } }, icon('play'), name);
    return btn;
  }
  const auto = (el) => { el?.setAttribute('data-auto', ''); return el; };
  /** 판에 놓는 소리 줄 */
  function soundRow(url, after, cut) {
    const row = auto(k.playRow(url, after, cut));
    row.addEventListener('click', () => { s.loud = true; });
    return h('div', { lang: ui.lang }, row);
  }
  async function sing(btn, sound, rows, cut, paint = () => {}) {
    const cues = sound.cues ?? [], box = rows[0]?.parentElement;
    let now = -1;
    const light = (t) => {
      const at = cues.findLastIndex(([from]) => t + 0.2 >= from);
      if (at === now || at < 0) return;
      now = at;
      rows.forEach((row, i) => row.toggleAttribute('data-now', i === at));
      rows[at]?.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
    };
    player.stop();
    btn.dataset.on = '1'; paint(true); box?.setAttribute('data-on', '');
    if (rows.length) light(cut.from ?? 0);
    const mark = s.singing = {};
    const how = await player.play(sound.url, (p, t) => { btn.style.setProperty('--t', p); if (rows.length) light(t); }, cut);
    delete btn.dataset.on; btn.style.setProperty('--t', 0); paint(false);
    if (s.singing === mark) { box?.removeAttribute('data-on'); rows.forEach((row) => row.removeAttribute('data-now')); } // 그 사이 다른 줄을 눌렀으면 그 줄이 불을 쥔다
    if (how === 'failed') k.say(T('study_silent'));
    return how;
  }
  /** 답한 뒤에 풀이 곁에 두는 작은 「다시 듣기」 */
  function replay(url) {
    const paint = (on) => btn.replaceChildren(icon(on ? 'stop' : 'play'), T('sound_replay'));
    const btn = h('button', { type: 'button', class: 'link', onclick: () => { if (btn.dataset.on) { player.stop(); return; } s.loud = true; sing(btn, { url }, [], {}, paint); } });
    paint(false);
    return btn;
  }
  /** 말한 줄들. 누르면 그 줄만 나고 뜻이 펴진다 */
  function script(lines, sound, { means = true } = {}) {
    const rows = lines.map((l, i) => {
      const row = h('button', { type: 'button', class: 'say', 'data-mean': s.mean ? true : null, onclick: () => {
        if (means && !korean()) row.toggleAttribute('data-mean');
        if (sound?.cues?.[i]) { s.loud = true; sing(row, sound, rows, { from: sound.cues[i][0], to: sound.cues[i][1] }); }
      } }, lines[i - 1]?.who === l.who ? null : h('span', { class: 'who', lang: ui.lang }, nameOfWho(l.who)), h('span', { class: 'ko' }, l.ko), means && !korean() && l[ui.lang] ? h('span', { class: 'mean', lang: ui.lang }, l[ui.lang]) : null);
      return row;
    });
    return { rows, el: h('div', { class: 'script' }, rows) };
  }
  /** 뜻 보기: 켜 두면 다음 화면에서도 켜져 있다 */
  const meanings = (onchange) => (korean() ? null : h('button', { type: 'button', class: 'link', 'aria-pressed': String(s.mean), onclick: (e) => { s.mean = !s.mean; e.currentTarget.setAttribute('aria-pressed', String(s.mean)); e.currentTarget.textContent = T(s.mean ? 'mean_hide' : 'mean_show'); k.grow(onchange); } }, T(s.mean ? 'mean_hide' : 'mean_show')));
  /** 들은 말을 글로. proof는 답의 근거가 된 줄의 번호들 */
  function openScript(lines, sound, proof = null) {
    const { rows, el } = script(lines, sound, { means: false });
    if (proof?.length) { el.toggleAttribute('data-lit', true); proof.forEach((i) => rows[i]?.toggleAttribute('data-proof', true)); }
    k.openDialog(T('script_h'), [h('div', { lang: 'ko' }, el), h('div', { class: 'acts' }, quiet(T('close'), k.shut))], { mid: true });
    if (proof?.length) rows[proof[0]]?.scrollIntoView({ block: 'center' });
  }

  // ── 화면 하나씩. sky 하늘의 글, leaf 큰 화면의 지면, body 판의 글, flat 휴대폰의 흰 바탕, extra 위 띠 오른쪽, fill 그린 뒤에 할 일 ──
  const STEPS = {
    scene({ scene }) {
      const { rows, el } = script(scene.lines, scene.sound);
      return { extra: meanings(() => rows.forEach((r) => r.toggleAttribute('data-mean', s.mean))), sky: inSky('title', null, L(scene.where), { lang: ui.lang }), body: [el], dock: [auto(listen(scene.sound, { rows })), button(T('next'), next)] };
    },

    card({ item }) {
      const form = item.kind === 'form';
      return {
        sky: inSky('word', T(form ? 'card_form' : 'card_word'), item.show ?? item.ko),
        body: [mine(L(item.mean)), h('div', { class: 'line' }, h('p', {}, sentence(item.line.ko)), korean() ? null : mine(item.line[ui.lang])), form ? h('div', { class: 'how use', lang: ui.lang }, sentencesIn(raw(item.how)).map((x) => h('p', {}, terms(x, (item.show ?? item.ko).replace(/^-/, ''))))) : null],
        dock: [auto(listen(item.sound)), button(T('next'), next)],
      };
    },

    ask,

    read({ text }) {
      const dock = [button(T('read_done'), next)];
      if (!wide.matches) return { flat: [...reading(text), words(text.words)], dock };
      const leaf = leafOf(text);
      leaf.full();
      return { leaf: leaf.el, fill: leaf.settle, body: [words(text.words)], dock };
    },

    hear({ take }) {
      const people = [...new Set(take.lines.map((l) => l.who))], names = people.map((id) => h('b', { 'data-who': id }, nameOfWho(id))), told = mine('', 'fine');
      const row = h('button', { type: 'button', class: 'play', 'data-play': true, 'data-auto': true, lang: ui.lang }), dock = h('div', { class: 'pair' }), cues = take.sound?.cues ?? [];
      const paint = (on = false) => {
        row.replaceChildren(icon(on ? 'stop' : 'play'), h('span', {}, T(s.plays ? 'sound_replay' : 'sound_play')));
        told.textContent = T(s.deaf ? 'hear_deaf' : `hear_${Math.min(s.plays, 2)}`);
        dock.replaceChildren((s.plays >= 2 || s.deaf ? button : quiet)(T('hear_done'), next, { disabled: !s.plays && !s.deaf }));
      };
      row.addEventListener('click', async () => {
        if (row.dataset.on) { player.stop(); return; }
        s.loud = true; row.dataset.on = '1'; paint(true);
        const how = await player.play(take.sound.url, (p, t) => { row.style.setProperty('--t', p); const at = cues.findLastIndex(([from]) => t + 0.2 >= from); names.forEach((el) => el.toggleAttribute('data-now', el.dataset.who === take.lines[at]?.who)); });
        delete row.dataset.on; row.style.setProperty('--t', 0); names.forEach((el) => el.removeAttribute('data-now'));
        if (how === 'ended') s.plays += 1;
        if (how === 'failed') { s.deaf = true; k.draw(); return; }
        paint();
      });
      s.deaf ||= !take.sound;
      paint();
      return { sky: inSky('title', T('hear_label'), take.title, { more: h('p', { class: 'people', lang: ui.lang }, names) }), body: [s.deaf ? null : row, told, s.deaf ? script(take.lines, null, { means: false }).el : null, words(take.words)], dock: [dock] };
    },

    echo({ take, line }) {
      const [from, to] = take.sound.cues[line];
      return { sky: inSky('line said', nameOfWho(take.lines[line].who), take.lines[line].ko), body: [soundRow(take.sound.url, (how) => { if (how === 'failed') k.say(T('study_silent')); }, { from, to }), mine(T('echo_label'), 'fine')], dock: [button(T('next'), next)] };
    },

    talk({ task, turn, n }) {
      const at = n * 3, mean = korean() ? null : mine(turn[ui.lang]), show = () => { if (mean) mean.hidden = !s.mean; };
      show();
      const models = () => h('div', { class: 'models' }, label(T('talk_models')), turn.models.map((ko, i) => { const say = T(i ? 'talk_long' : 'talk_short'); return h('div', { class: 'model' }, task.sound ? listen(task.sound, { only: at + 1 + i, say }) : label(say), h('p', {}, ko)); }));
      const own = (s.run.words[`t${n + 1}`] ?? '').trim();
      const main = s.open ? [mean, own ? h('div', { class: 'own' }, label(T('talk_mine')), h('p', {}, own)) : null, models()] : [n === 0 ? mine(L(task.ask), 'how') : null, mean, writer(`t${n + 1}`, { rows: 2, tip: T('talk_tip') })];
      const again = auto(listen(task.sound, { only: at }));
      return {
        extra: meanings(show), sky: inSky('line said', L(task.scene).replace('{who}', nameOfWho(turn.who)), turn.ko), body: main,
        dock: s.open ? [button(T('next'), next)] : [again, button(T('talk_show'), () => { player.stop(); s.open = true; k.grow(k.draw); k.body.querySelector('.models').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); })],
      };
    },

    brief: ({ task }) => ({ sky: inSky('title', T(`name_${task.kind}`), L(task.ask), { lang: ui.lang }), body: [...material(task), mine(T('brief_think'), 'fine')], dock: [button(T('brief_go'), next)] }),

    write({ task }) {
      const gap = task.kind === 'gap', enough = () => (gap ? task.gaps.every((_, i) => s.run.words[`g${i + 1}`]?.trim()) : (s.run.words.w ?? '').trim().length >= Math.min(20, task.least));
      const done = button(T('write_done'), next, { disabled: !enough() }), onchange = () => { done.disabled = !enough(); };
      const sheet = gap ? gaps(task, onchange) : writer('w', { rows: task.kind === 'essay' ? 11 : 6, tip: T('write_tip'), task, onchange });
      const extra = task.minutes ? clock(task.minutes) : null, given = [todo(gap ? T('write_gap') : L(task.ask)), ...(gap ? [] : material(task))];
      if (!wide.matches) return { extra, flat: [...given, sheet], dock: [done] };
      sheet.querySelector('textarea').setAttribute('data-type', '');
      return { extra, leaf: page([sheet]), body: given, dock: [done] };
    },

    fix({ task }) {
      clearInterval(s.clock);
      const gap = task.kind === 'gap', again = () => (wide.matches && gap ? null : h('button', { type: 'button', class: 'link', onclick: () => openTask(task) }, T(task.table ? 'table_again' : 'task_again'), icon('next')));
      let light = null;
      const probe = h('div', { class: 'probe', lang: ui.lang }), pair = h('div', { class: 'pair' }), dock = [pair], help = task.kind === 'essay' ? h('div', { class: 'help', lang: ui.lang }, k.writing(T('fix_more'))) : null;
      /** 스스로 확인할 물음을 하나씩 세운다. 내 글은 그 자리에 두고 물음만 바꾼다 */
      const turn = (moved) => {
        const last = s.check + 1 >= task.check.length, [q, ...more] = sentencesIn(raw(task.check[s.check])).map(quoted), head = h('h2', { class: 'todo', tabindex: '-1', 'data-head': true, 'data-long': [...q].length > 34 }, q);
        probe.replaceChildren(...[h('div', { class: 'over' }, label(T('fix_step')), again()), head, more.length ? h('p', {}, more.join(' ')) : null].filter(Boolean));
        pair.replaceChildren(button(T(last ? 'fix_done' : 'next'), last ? next : () => { s.check += 1; turn(true); }));
        if (help) help.hidden = !last;
        if (!moved) return;
        bar(); light?.();
        head.focus({ preventScroll: true });
        probe.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
        if (!calm.matches) probe.animate([{ opacity: 0, transform: 'translateX(18px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE });
      };
      turn(false);
      if (gap) return wide.matches ? { leaf: page([...material(task), gapsFixed(task)]), body: [probe], dock } : { flat: [probe, gapsFixed(task)], dock };
      const seen = h('div', { class: 'seen', lang: ui.lang }), redo = () => seen.replaceChildren(...found(task)), mineNow = draft(task, redo);
      redo();
      const at = wide.matches ? Math.max(1, s.model) : s.model, names = ['fix_mine', 'fix_model1', 'fix_model2'], first = wide.matches ? 1 : 0;
      const tabs = h('div', { class: 'pages', lang: ui.lang }, k.jelly(T('fix_models'), at - first, names.slice(first).map((id, i) => ({ kids: [T(id)], onclick: () => { s.model = i + first; k.slide(k.draw); } }))));
      const model = h('p', { class: 'sheet' });
      // 물음이 바뀌면 내 글에서도 모범 답에서도 그 물음이 보라는 곳만 진하게 남는다
      light = () => { mineNow.read(); if (at) inked(model, task.models[at - 1], task); };
      light();
      if (wide.matches) return { leaf: page([h('div', { class: 'both' }, h('div', {}, label(T('fix_mine')), mineNow.el, seen), h('div', {}, tabs, model))]), body: [probe, help], dock };
      return { flat: [probe, tabs, ...(at ? [model] : [mineNow.el, seen]), help], dock };
    },
  };
  /** 흰 바탕의 큰 글: 지금 할 일 한 줄 */
  const todo = (text) => h('h2', { class: 'todo', tabindex: '-1', 'data-head': true, lang: ui.lang }, text);
  const para = (p) => h('p', { class: `para${[...p].length < 40 && !/[.?!]$/.test(p) ? ' brief' : ''}` }, sentence(p));
  const reading = (text) => [label(text.shape), h('h2', { class: 'title', tabindex: '-1', 'data-head': true }, text.title), ...text.paras.map(para)];
  /** 글에서 답의 근거가 된 토막만 진하게 남기고 나머지는 물린다. 답: 근거가 처음 나오는 마디 */
  function show(paras, proof) {
    if (!proof?.length) return null;
    for (const p of paras) { p.replaceChildren(...lit(p.textContent, proof).map(([part, on]) => (on ? h('b', { 'data-proof': true }, part) : part))); p.toggleAttribute('data-lit', true); }
    return paras.flatMap((p) => [...p.querySelectorAll('[data-proof]')])[0] ?? null;
  }
  // ── 지면: 큰 화면에서 읽고 쓰는 글이 서는 왼쪽의 흰 종이. 길면 그 안에서 밀린다 ──
  const page = (kids, more = {}) => h('div', { class: 'page', lang: 'ko', ...more }, h('div', { class: 'text' }, kids));
  /** 읽는 글의 지면. 물음이 바뀌어도 그대로 서 있어 읽던 자리가 남는다. 답하면 근거가 된 문장만 크게 남고, 누르면 글 전체가 다시 펴진다 */
  function leafOf(text) {
    if (s.leaf?.text === text) return s.leaf;
    const el = page([], { tabindex: '0', role: 'region', 'aria-label': text.title }), inner = el.firstChild;
    const lay = (...kids) => inner.replaceChildren(...[label(text.shape), h('h1', { class: 'title', tabindex: '-1', 'data-head': true }, text.title), ...kids].filter(Boolean));
    let at = 0, whole = true; // at: 글 전체를 볼 때 밀어 둔 자리
    el.addEventListener('scroll', () => { if (whole) at = el.scrollTop; }, { passive: true });
    const settle = () => { el.scrollTop = whole ? at : 0; };
    function full({ glossary = null, proof = null } = {}) {
      const paras = text.paras.map(para), first = show(paras, proof);
      whole = true;
      lay(...paras, words(glossary));
      if (first) first.scrollIntoView({ block: 'center' }); else settle();
    }
    function cite(proof, now) {
      const list = text.paras.map((p) => citesOf(p.replace(/\[\[|\]\]/g, ''), proof)).filter(Boolean);
      if (!list.length) return;
      const was = now && !calm.matches ? show([...inner.querySelectorAll('.para')], proof)?.getBoundingClientRect().top : null, long = list.flat().filter((x) => x.on).reduce((n, x) => n + x.parts.reduce((m, [part]) => m + part.length, 0), 0) > 130;
      whole = false;
      lay(...list.map((runs) => h('div', { class: 'cite', 'data-long': long }, runs.map(({ on, parts }) => h('p', { class: on ? 'on' : 'by' }, parts.map(([part, held]) => (held ? h('b', { 'data-proof': true }, part) : part)))))),
        h('button', { type: 'button', class: 'link', lang: ui.lang, onclick: () => { full({ glossary: text.words, proof }); el.focus({ preventScroll: true }); } }, T('read_again'), icon('next')));
      settle();
      if (was === null || was === undefined) return;
      // 글 속에 있던 근거 문장이 그 자리에서 앞으로 나온다
      const on = inner.querySelector('.on'), by = Math.max(-140, Math.min(140, was - on.getBoundingClientRect().top)), move = { duration: 420, easing: EASE };
      on.animate([{ opacity: 0, transform: `translateY(${by}px)` }, { opacity: 1, transform: 'none' }], move);
      inner.querySelectorAll('.by,.link,.cite+.cite').forEach((x) => x.animate([{ opacity: 0 }, { opacity: 1 }], { ...move, delay: 120, fill: 'backwards' }));
    }
    s.leaf = { text, el, settle, full, cite };
    return s.leaf;
  }
  const words = (list) => (list?.length ? h('dl', { class: 'words' }, list.flatMap((w) => [h('dt', {}, w.ko), h('dd', { lang: ui.lang }, w.mean[ui.lang] ?? w.mean.en)])) : null);

  // ── 물음 ──
  function ask(step) {
    const { q, text, sound } = step, type = q.kind === 'type', options = Array.isArray(q.options) ? q.options : q.options?.[ui.lang], foreign = !type && !Array.isArray(q.options);
    const duo = !type && Boolean(q.no || q.ko); // 답한 뒤에 답과 내가 고른 것이 저마다 까닭과 함께 선다. 문항 창고의 풀이는 다른 보기 번호를 부르기도 해서 넷을 다 남긴다
    const right = type ? q.accept[0] : options[q.answer], tale = sound?.sound ?? q.sound, lines = q.script ?? sound?.lines;
    const dock = h('div', { class: 'pair' }), after = h('div', { class: 'after' });
    const say = q.ko ? T(q.kind === 'mean' ? (/\[\[\S/.test(q.ko) ? 'ask_mean' : 'ask_line') : type ? 'ask_type' : 'ask_pick') : null;
    const input = type ? h('input', { class: 'fill', type: 'text', lang: 'ko', 'data-type': true, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': L(q.hint), vars: { '--n': Math.max(...q.accept.map((a) => [...a].length)) }, oninput: () => { dock.lastElementChild.disabled = !input.value.trim(); }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); e.stopPropagation(); if (!s.answer && input.value.trim()) typedIn(); } } }) : null;
    const typedIn = () => settle({ ok: accepts(q, input.value), text: input.value.trim() });
    const list = type ? null : h('div', { class: 'choices', role: 'radiogroup', 'aria-labelledby': 'ask' }, options.map((t, i) => h('button', { type: 'button', class: 'choice', role: 'radio', 'aria-checked': 'false', 'data-choice': String(i), lang: foreign ? ui.lang : 'ko', onclick: () => settle({ ok: i === q.answer, pick: i }) }, h('i', {}, String(i + 1)), h('span', {}, t))));
    let title = null;

    function settle(a) {
      if (s.answer) return;
      s.answer = a;
      if (!s.deaf || !(sound || q.sound)) { // 소리가 안 나 글로 본 문항은 세지 않는다
        s.run.asked += 1; if (a.ok) s.run.right += 1;
        const { missed } = store.get(), marked = mark(missed, missOf(k.units, step), a.ok, step.recall);
        if (marked !== missed) k.save({ missed: marked });
      }
      const was = duo && !calm.matches ? [q.answer, a.pick].map((i) => list.children[i]?.getBoundingClientRect().top) : [];
      k.grow(() => told(true));
      // 맞는 답과 내가 고른 답이 있던 자리에서 제 까닭 곁으로 옮겨 온다
      if (was.length) after.querySelectorAll('.point').forEach((el, i) => { const by = was[i] - el.querySelector('.given').getBoundingClientRect().top; el.animate([{ opacity: 0, transform: `translateY(${by}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE }); });
      after.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
    }
    function told(now) {
      const a = s.answer;
      if (now && heard) { player.stop(); heard.remove(); } // 큰 소리 줄은 풀 때만 있다. 답한 뒤에는 풀이가 그 자리를 쓴다
      if (now && made.extra) bar(); // 「글 다시 보기」는 풀이 아래로 내려간다
      list?.querySelectorAll('.choice').forEach((el, i) => {
        el.setAttribute('aria-checked', String(i === a.pick)); el.setAttribute('aria-disabled', 'true');
        el.classList.add(i === q.answer ? 'right' : i === a.pick ? 'miss' : 'rest');
        if (i === a.pick && !a.ok) el.append(icon('close')); // 고른 번호는 그대로 두고 줄 끝에 표시한다
      });
      if (duo) list.hidden = true;
      asked.toggleAttribute('data-done', duo);
      made.sky?.[1]?.toggleAttribute('data-off', Boolean(q.ko)); // 「괄호에 들어갈 말을 고르세요」는 할 일을 마쳤으니 거둔다
      leaf?.cite(q.proof ?? [], now);
      const mine_ = duo && !a.ok && a.pick !== undefined, { first: reason, then, mine: miss } = reasonsOf(raw(q.why), q.no?.map((x) => (x && x !== 'why' ? raw(x) : x)), mine_ ? a.pick : null);
      const verdict = (mark, text) => h('p', { class: 'verdict' }, mark ? icon(mark) : null, h('b', {}, text)), given = (i) => (duo ? h('p', { class: 'given', lang: foreign ? ui.lang : 'ko' }, options[i]) : null);
      // 하늘의 빈칸에 맞는 말이 들어선다
      if (/\[\[\s*\]\]/.test(q.ko ?? '')) {
        const word = h('b', { class: 'in' }, right);
        title.replaceChildren(...sentence(glue('ko', q.ko), word));
        if (now && !calm.matches) word.animate([{ opacity: 0, transform: 'translateY(.35em)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
      }
      after.replaceChildren(h('div', { class: `why${duo ? ' pairs' : ''}`, lang: ui.lang, role: 'status' },
        h('div', { class: 'point' }, verdict(a.ok ? 'check' : null, a.ok ? T('ask_right') : type ? T('ask_wrong_type', { answer: right }) : T('ask_wrong', { n: q.answer + 1 })), given(q.answer),
          type && !a.ok && a.text ? h('p', { class: 'fine' }, T('ask_yours', { text: a.text })) : null, h('p', {}, terms(reason)), then.length ? h('p', { class: 'then' }, terms(then.join(' '))) : null),
        mine_ ? h('div', { class: 'point mine' }, verdict('close', T('ask_no', { n: a.pick + 1 })), given(a.pick), miss ? h('p', {}, terms(miss)) : null) : null,
        tale && !s.deaf ? replay(tale.url) : null, lines && !s.deaf ? h('button', { type: 'button', class: 'link', onclick: () => { player.stop(); openScript(lines, tale?.cues ? tale : null, q.proof); } }, T('script_h'), icon('next')) : null,
        text && !wide.matches ? h('button', { type: 'button', class: 'link', onclick: () => openText(text, q.proof) }, T('read_again'), icon('next')) : null));
      const go = button(T('next'), next, { id: 'next' });
      dock.replaceChildren(go);
      if (now) go.focus({ preventScroll: true });
    }

    const lost = (how) => { if (how === 'failed') { s.deaf = true; k.draw(); } };
    const heard = tale && !s.deaf ? soundRow(tale.url, lost) : null;
    const plain = s.deaf && lines ? [mine(T('hear_deaf'), 'fine'), h('div', { class: 'paper' }, lines.map((l) => h('p', {}, l.ko)))] : [];
    const paper = q.passage ? h('div', { class: 'paper' }, q.passage.split('\n').map(k.paperLine)) : null;
    const leaf = wide.matches && text ? leafOf(text) : null, asked = h('p', { class: 'ask', id: 'ask', tabindex: '-1', 'data-head': true }, q.ask), onPaper = () => [asked, list, after];
    const made = {};
    if (q.ko) {
      made.sky = inSky('line', say, sentence(glue('ko', q.ko), input ? h('span', { class: 'gap' }, '(', input, ')') : undefined), { n: [...bare(q.ko)].length, id: 'ask' });
      made.body = [type ? mine(L(q.hint), 'hint') : null, list, after];
      title = made.sky[2];
    } else if (leaf) { made.leaf = leaf.el; made.fill = leaf.settle; made.body = onPaper(); if (!s.answer) leaf.full({ glossary: text.words }); } else if (paper || plain.length) {
      if (wide.matches) { made.leaf = page([...plain, paper]); made.body = [s.answer ? null : heard, ...onPaper()]; } else made.flat = [...plain, s.answer ? null : heard, paper, ...onPaper()];
    } else { made.sky = inSky('line said', tale ? heardOf(sound?.lines) : null, q.ask, { id: 'ask' }); made.body = [s.answer ? null : heard, list, after]; }
    if (text && !wide.matches && !s.answer) made.extra = h('button', { type: 'button', class: 'link', onclick: () => openText(text) }, T('read_again'));
    if (s.answer) told(false);
    else dock.replaceChildren(...[quiet(T('check_dunno'), () => settle({ ok: false })), type ? button(T('answer_check'), typedIn, { disabled: true }) : null].filter(Boolean));
    return { ...made, dock: [dock] };
  }
  const heardOf = (lines) => (lines ? `${T('hear_label')}: ${[...new Set(lines.map((l) => l.who))].map(nameOfWho).join(', ')}` : T('hear_label'));
  function openText(text, proof = null) {
    const paras = text.paras.map(para), first = show(paras, proof);
    k.openDialog(text.title, [h('div', { lang: 'ko' }, paras, words(text.words)), h('div', { class: 'acts' }, quiet(T('close'), k.shut))], { mid: true });
    first?.scrollIntoView({ block: 'center' });
  }

  /** 글을 고치다가 과제와 표를 다시 본다 */
  function openTask(task) {
    k.openDialog(T(`name_${task.kind}`), [h('div', { class: 'task', lang: 'ko' }, h('p', { lang: ui.lang }, L(task.ask)), material(task)), h('div', { class: 'acts' }, quiet(T('close'), k.shut))], { mid: true });
  }

  // ── 쓰기 ──
  function material(task) {
    const out = [];
    if (task.table) {
      const { title, columns, rows, unit } = task.table;
      out.push(h('table', {}, h('caption', {}, title, unit ? h('span', {}, ` (${unit})`) : null), h('thead', {}, h('tr', {}, columns.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => h(i ? 'td' : 'th', i ? {} : { scope: 'row' }, String(c))))))), mine(T('made_up'), 'fine'));
    }
    if (task.facts?.length) out.push(h('ul', { class: 'facts' }, task.facts.map((f) => h('li', {}, f))));
    if (task.kind === 'gap') out.push(h('div', { class: 'paper' }, task.text.split('\n').map((p) => h('p', {}, p.split(/\[\[(\d)\]\]/).map((x, i) => (i % 2 ? h('b', {}, `( ${x} )`) : x))))));
    return out;
  }
  const typed = (key, value) => { s.run.words[key] = value; clearTimeout(s.later); s.later = setTimeout(() => { if (s.run) keep(); }, 500); };
  /** 글 칸. task가 있으면 글자 수를 센다 */
  function writer(key, { rows, tip = '', task = null, onchange }) {
    const n = h('p', { class: 'count', lang: ui.lang });
    const tell = (text) => { if (!task) return; const { length } = look(text, task); n.textContent = T('write_count', { n: length.n, least: task.least, most: task.most }); n.toggleAttribute('data-ok', length.ok); };
    const area = h('textarea', { rows, lang: 'ko', placeholder: tip, 'aria-label': tip || T('write_mine'), spellcheck: 'false', autocapitalize: 'off', oninput: () => { typed(key, area.value); fitTo(area); tell(area.value); onchange?.(); } });
    area.value = s.run.words[key] ?? '';
    tell(area.value);
    if (area.value) setTimeout(() => fitTo(area));
    return h('div', { class: 'writer' }, area, task ? n : null);
  }
  /** 지금 물음이 보라는 곳은 굵게, 그 말이 든 문장은 검게 두고 나머지는 물린다. 볼 곳이 없는 물음이면 글이 모두 검정이다 */
  function inked(page, text, task) {
    const spots = spotsOf(text, task.see?.[s.check], task), lines = linesOf(text), near = lines.filter(([a, b]) => spots.some(([from, to]) => from >= a && to <= b));
    const bold = (from, to) => cut(text.slice(from, to), spots.filter(([a, b]) => a >= from && b <= to).map(([a, b]) => [a - from, b - from])).map(([part, on]) => (on ? h('b', { 'data-proof': true }, part) : part));
    let at = 0;
    // 문장이 절반 넘게 걸리는 물음에서는 문장째 살려도 눈에 띄지 않으니 그 말만 남긴다
    page.replaceChildren(...cut(text, near.length * 2 > lines.length ? [] : near).flatMap(([part, on]) => { const kids = bold(at, at + part.length); at += part.length; return on ? [h('span', { class: 'near' }, kids)] : kids; }));
    page.toggleAttribute('data-lit', spots.length > 0);
  }
  /** 고칠 때의 내 글. 읽는 글로 서 있다가 누르면 누른 자리부터 고친다 */
  function draft(task, onchange) {
    const el = h('div', { class: 'draft' }), page = h('p', { class: 'sheet', lang: 'ko', onclick: (e) => change(spotAt(page, e)) });
    const read = () => {
      const text = s.run.words.w ?? '', { length } = look(text, task);
      inked(page, text, task);
      el.replaceChildren(page, h('div', { class: 'under', lang: ui.lang }, h('button', { type: 'button', class: 'edit', onclick: () => change(text.length) }, icon('edit'), T('fix_edit')), h('p', { class: 'count' }, T('write_count', { n: length.n, least: task.least, most: task.most }))));
    };
    const change = (at) => {
      const sheet = writer('w', { rows: 4, task, onchange }), area = sheet.firstChild;
      el.replaceChildren(sheet); fitTo(area); area.focus({ preventScroll: true }); area.setSelectionRange(at, at);
      area.addEventListener('blur', () => { if (el.contains(area)) read(); });
    };
    return { el, read };
  }
  /** 글에서 누른 자리가 몇 번째 글자인지 */
  function spotAt(page, e) {
    const p = document.caretPositionFromPoint?.(e.clientX, e.clientY), r = p ? null : document.caretRangeFromPoint?.(e.clientX, e.clientY), node = p?.offsetNode ?? r?.startContainer, tree = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    let n = p?.offset ?? r?.startOffset ?? 0;
    while (tree.nextNode()) { if (tree.currentNode === node) return n; n += tree.currentNode.length; }
    return page.textContent.length;
  }
  /** 글이 늘면 칸도 늘어난다 */
  function fitTo(area) { area.style.height = 'auto'; area.style.height = `${area.scrollHeight + 2}px`; }
  /** 빈칸 하나에 쓰는 한 줄 칸 */
  function oneLine(key, name, onchange) {
    const area = h('textarea', { rows: 1, lang: 'ko', spellcheck: 'false', 'aria-label': name, oninput: () => { typed(key, area.value.replace(/\n/g, ' ')); fitTo(area); onchange(); } });
    area.value = s.run.words[key] ?? '';
    if (area.value) setTimeout(() => fitTo(area));
    return area;
  }
  function gaps(task, onchange) {
    return h('div', { class: 'paper gaps' }, task.text.split('\n').map((p) => h('div', {}, p.split(/\[\[(\d)\]\]([.,?!]?)/).map((x, i, all) => {
      if (i % 3 !== 1) return i % 3 ? null : x; // 빈칸 뒤의 문장 부호는 빈칸 옆에 세운다
      const hint = L(task.gaps[x - 1].hint);
      return h('div', { class: 'slot' }, h('b', {}, `( ${x} )`), oneLine(`g${x}`, hint, onchange), h('span', {}, all[i + 1]), mine(hint, 'fine'));
    }))));
  }
  const line = (ok, text) => h('p', { class: ok ? 'ok' : 'no' }, icon(ok ? 'check' : 'next'), h('span', {}, text));
  /** 기계가 확실히 아는 것만 말한다: 꼭 들어갈 말, 글자 수, 말투. 빠진 것만 한 줄씩 적고 나머지는 한 줄로 끝낸다. 맞고 틀림은 매기지 않는다 */
  function found(task) {
    const r = look(s.run.words.w ?? '', task), n = task.must.length, gone = task.must.filter((m, i) => !r.must[i]).map((m) => T('found_no', { what: L(m.say) }));
    if (!r.length.ok) gone.push(T(r.length.n < task.least ? 'found_short' : 'found_long', { n: r.length.n, least: task.least, most: task.most }));
    if (!r.ending.ok) gone.push(T('found_odd', { line: r.ending.odd[0] }));
    return [...gone.map((x) => line(false, x)), r.length.n && gone.length < n + 2 ? line(true, gone.length ? T('found_rest') : T('found_all', { n })) : null].filter(Boolean);
  }
  /** 빈칸마다 내가 쓴 말을 그 자리에서 고치고, 바로 아래의 모범 답과 견준다 */
  function gapsFixed(task) {
    return h('div', { class: 'fixed' }, task.gaps.map((g, i) => {
      const key = `g${i + 1}`, seen = h('div', { class: 'seen', lang: ui.lang });
      const tell = () => { const { must } = look(s.run.words[key], g); seen.replaceChildren(...g.must.flatMap(({ say }, j) => (say ? [line(must[j], T(must[j] ? 'found_yes' : 'found_no', { what: L(say) }))] : []))); };
      tell();
      return h('div', { class: 'one' }, h('div', { class: 'slot' }, h('b', {}, `( ${i + 1} )`), oneLine(key, L(g.hint), tell)), seen, label(T('fix_models')), g.models.map((m) => h('p', { class: 'model' }, m)));
    }));
  }
  /** 53번 글은 남은 시간을 보여 준다. 다 되어도 멈추지 않는다 */
  function clock(minutes) {
    const el = h('span', { class: 'of', role: 'timer' }), { run } = s;
    run.left ??= minutes * 60;
    const tell = () => { el.textContent = run.left > 0 ? `${Math.floor(run.left / 60)}:${pad(run.left % 60)}` : T('write_over'); };
    clearInterval(s.clock);
    s.clock = setInterval(() => { if (document.hidden) return; if (run !== s.run || ui.view !== 'study') { clearInterval(s.clock); return; } run.left = Math.max(0, run.left - 1); if (run.left % 15 === 0) keep(); tell(); }, 1000);
    tell();
    return el;
  }

  /** 자판: 1~4 고르기, 띄어쓰기 소리, 엔터 다음. 답은 자판을 썼는지 */
  function key(e) {
    const n = Number(e.key), onButton = e.target instanceof HTMLButtonElement;
    if (n >= 1 && n <= 4) { const el = k.body.querySelectorAll('.study .choice')[n - 1]; if (el && !s.answer) { el.click(); return true; } }
    if (e.key === ' ' && !onButton) { const el = k.body.querySelector('[data-play]') ?? k.dock.querySelector('[data-play]'); if (el) { el.click(); return true; } }
    if (e.key === 'Enter' && !onButton) { const all = [...k.dock.querySelectorAll('.btn:not(.quiet):not(:disabled)')]; if (all.length) { all.at(-1).click(); return true; } }
    return false;
  }

  return { today, study, menu, key, running: () => s.run !== null };
}
