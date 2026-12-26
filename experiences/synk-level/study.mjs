// 4급 과정의 오늘 화면(today)과 15분 공부(study). 문(app.mjs)이 넘긴 도구 k로 그린다.
// 공부는 lib/steps.mjs가 편 화면을 하나씩 보인다. 한 화면을 지날 때마다 어디까지 했는지 기기에 남긴다.
// 짜임은 문과 같다. 배울 말과 물음은 사진 속 하늘에 크게 서고, 고를 답과 풀이는 흰 판에 놓인다.
// 긴 글은 흰 바탕에 둔다. 휴대폰에서 읽을 때는 제목이 그 장소의 사진 위에 서고 흰 종이가 밀려 올라와 사진을 덮는다(rise). 쓸 때는 글자 수가 사진 위에 서고 판에는 내 글만 놓인다(number).
// 큰 화면에서는 왼쪽에 흰 지면이 서고(leaf) 오른쪽에 그 장소의 사진과 판이 남는다.
// 답한 뒤에는 지면을 거두고 근거가 된 문장만 사진 위에 크게 세운다. 글을 고칠 때도 확인할 물음은 사진 위에, 내 글은 판에 놓인다.
import STUDY from './content/study-copy.json' with { type: 'json' };
import { addCopy, around, dayOf, glue, untie } from './copy.mjs';
import { button, h, icon, quiet } from './dom.mjs';
import { COURSE, localDay } from './lib/plan.mjs';
import { learnedOn, mark, missOf, stepsOf } from './lib/steps.mjs';
import { bundled, citesOf, cut, isTerm, knotsIn, nearOf, openBlanks, quoted, reasonsOf, sentencesIn, splitAfter } from './lib/text.mjs';
import { accepts, leftOf, placeOf, recallOf, todayOf } from './lib/unit.mjs';
import { look, passageOf, spotsOf } from './lib/write.mjs';

addCopy(STUDY);
const DAY = 86_400_000;
const daysTo = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const pad = (n) => String(n).padStart(2, '0');
const READ = 6000; // 문형의 풀이는 두세 문장이다. 이보다 빨리 넘기셨으면 읽지 않으신 것으로 본다

export function createStudy(k) {
  const { ui, T, store, player, calm, wide, EASE } = k;
  const s = { run: null, bar: null, answer: null, last: null, loud: false, mean: false, deaf: false, peek: false, leaf: null, typing: '' }; // deaf: 소리가 안 나 글로 보는 중. peek: 그 글을 이미 봤다. typing: 빈칸에 쓰던 말
  const names = k.units.map((u) => u.unit);
  const raw = (three) => glue(ui.lang, three[ui.lang] ?? three.en); // 원고의 「」가 그대로 있는 글. 문장으로 나누거나 굵게 세울 때만 쓴다
  const L = (three) => quoted(raw(three));
  const korean = () => ui.lang === 'ko';

  const unitOf = (id) => k.units.find((u) => u.unit === id.slice(0, 3)); // 과정의 첫 단원부터 열린 단원까지

  // ── 오늘 ──
  /** 오늘의 칸. 하루는 사는 곳의 날짜로 센다 */
  const cellsNow = () => { const { plan, done, day } = store.get(); return todayOf({ units: names, done, blocks: plan?.blocks ?? 4, day, now: localDay() }); };
  function today() {
    if (seenLast()) close(); // 휴대폰의 뒤로 단추로 나왔다
    const { plan, day, now: kept } = store.get(), t = cellsNow(), picked = k.examOf(plan?.round), left = picked ? daysTo(t.day.on, picked) : -1, exam = left < 0 ? null : picked; // 지난 시험은 끝났다고만 말한다. 다음 시험은 메뉴에서 고른다
    k.season(picked ? k.seasonOf(picked) : 'winter');
    if (day && day.on !== t.day.on) s.last = null; // 어제의 결과를 오늘 화면에 두지 않는다
    if (day?.on !== t.day.on || day.left !== t.day.left) k.save({ day: t.day });
    if (!t.next) return ended();
    const at = placeOf(t.next), week = k.weekOf(at.unit), resume = kept?.id === t.next, until = exam ? T(left ? 'today_exam' : 'today_exam_day', { date: dayOf(exam, ui.lang), n: left }) : null, over = picked && !exam ? T('today_exam_over', { date: dayOf(picked, ui.lang) }) : null;
    if (t.rest && exam && !left) k.question(until); // 시험은 일요일에 있다. 쉬는 날이라는 말보다 시험 날이라는 말이 먼저다
    else if (t.rest) k.question(T('today_rest_h'), T('today_rest_p'));
    else if (t.over) k.question(T('today_done_h'), until);
    else k.number({ label: until ?? over ?? T('today_h'), ...around(ui.lang, 'today_left', 'min', (t.cells - t.filled) * COURSE.minutes) });
    const { title, lang, text } = nameOf(t.next), more = t.over && t.did > 0;
    const cells = t.cells ? h('div', { class: 'cells', 'aria-hidden': 'true' }, Array.from({ length: t.cells }, (_, i) => h('i', { class: i < t.filled ? 'done' : i === t.filled ? 'now' : null }, i < t.filled ? icon('check') : i === t.filled ? T('mark_now') : null))) : null;
    return {
      fill: k.offer,
      body: [s.last?.asked ? h('p', { class: 'just', role: 'status' }, T(s.last.right === s.last.asked ? 'today_all' : comesBack(s.last) ? 'today_score' : 'today_score_only', { right: s.last.right, n: s.last.asked })) : null,
        cells, t.over || s.last?.asked ? null : h('p', { class: 'fine' }, T(t.filled ? 'today_cells' : 'today_cells_0', { n: t.filled, of: t.cells })), // 방금 마친 결과가 위에 있으면 칸만으로 읽힌다
        h('div', { class: 'next' }, h('p', { class: 'label' }, T('today_where', { week, day: at.day }), ' ', h('span', {}, T(partOf(t.next)))), h('h2', { lang, vars: { '--z': lang !== 'ko' ? 1 : title.length <= 5 ? 1.6 : title.length <= 9 ? 1.2 : 1 } }, lang === 'ko' && !/^-/.test(title) ? bySentence(glue('ko', title)) : formOf(title)), h('p', {}, text))],
      dock: [(t.over ? quiet : button)(T(resume ? 'today_resume' : more ? 'today_one_more' : 'today_start'), () => begin(t.next))],
    };
  }
  /** 오늘 화면의 메뉴에 더하는 줄. 날마다 여는 화면에는 할 공부만 두고, 가끔 바꾸는 것은 메뉴에 둔다 */
  const menu = () => [[T('today_plan'), () => { k.shut(); k.goTo('plan'); }]];
  /** 6일의 되살리기는 이 단원에서 틀린 것부터 나온다. 옮겨 온 공부에는 틀린 기록이 없으니 그 말 대신 기록이 따라오지 않았다고 알린다 */
  function noMissed(id) {
    const { unit, day, part } = placeOf(id), { moved, missed } = store.get();
    return moved === unit && day === 6 && part === 'recall' && !missed[unit]?.length;
  }
  /** 열린 단원을 다 끝냈다. 먼저 이어 하고 싶은지만 묻고, 답한 뒤에 소식을 받는 길과 더 해 볼 모의시험을 보인다 */
  function ended() {
    const said = store.get().going || store.get().sent.includes('level_keep_going');
    k.question(T('end_h'), T('end_p'));
    return { fill: k.offer, body: [h('p', { class: 'lead', tabindex: '-1', 'data-head': said }, T(said ? 'end_thanks' : 'end_ask'))], dock: said ? [k.notify(), k.mock()] : [button(T('end_yes'), () => { k.save({ going: true }); k.draw(); })] };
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
  /** 방금 틀린 것이 모두 다음 되살리기에 먼저 나오는지. 글과 소리의 물음과 6일의 확인 문제는 적어 두지 않고, 뒤에 되살리기가 없으면 다시 나올 데가 없다. 하다가 닫고 이어 했으면 앞에서 무엇을 틀렸는지 몰라 말하지 않는다 */
  function comesBack({ lost, asked, right }) {
    const { done, missed } = store.get(), next = leftOf(names, done).find((id) => placeOf(id).part === 'recall');
    const list = next ? recallOf(k.units, next, Object.values(missed).flat()).map((q) => q.id) : [];
    return lost.length === asked - right && lost.every((id) => list.includes(id));
  }
  function nameOf(id) {
    const { day, part } = placeOf(id), u = unitOf(id), d = u.days[day - 1];
    const first = u === k.units[0] && day === 1; // 과정의 첫날에는 이 앱에서 배운 말이 아직 없다. 3급에서 배웠을 말을 묻는다
    if (part === 'recall') return { title: T(first ? 'name_recall1' : 'name_recall'), text: bySentence(T(first ? 'text_recall1' : noMissed(id) ? 'recall_moved' : day === 6 ? 'text_recall6' : 'text_recall')) };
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
    s.run = { id, steps, at: Math.min(kept?.at ?? 0, steps.length - 1), asked: kept?.asked ?? 0, right: kept?.right ?? 0, lost: [], words: { ...kept?.words }, ids: steps[0].recall ? steps.map((x) => x.q.id) : [], left: kept?.left ?? null };
    s.last = null; s.deaf = s.peek = false; s.bar = null; s.leaf = null;
    s.room = steps.slice(0, s.run.at + 1).map(roomOf).filter(Boolean).at(-1) ?? null; // 이어 하면 지나온 장면의 사진도 이어진다
    new Set(steps.map(roomOf).filter(Boolean)).forEach(k.fetchSeason);
    fresh();
    teach?.look();
    k.goTo('study');
  }
  const fresh = () => { s.since = Date.now(); s.answer = null; s.plays = 0; s.model = 0; s.check = 0; s.open = false; s.typing = ''; };
  /** 마지막 물음에 답하고 그 풀이를 보는 중인지. 이때 나가면 다 한 공부다 */
  const seenLast = () => Boolean(s.run && s.answer) && s.run.at + 1 >= s.run.steps.length;
  /** 하던 자리를 적는다. 답한 물음은 다음 걸음부터 잇는다. 다시 나오면 두 번 세고, 방금 본 답으로 틀린 기록이 지워진다 */
  const keep = () => { const { id, at, asked, right, ids, words, left } = s.run; s.unsaved = false; k.save({ now: { id, at: at + (s.answer ? 1 : 0), asked, right, ids, words, ...(left === null ? {} : { left }) } }); };
  function next() {
    player.stop();
    const { run } = s;
    if (!run) return; // 끝내고 오늘 화면으로 돌아가는 사이
    if (run.steps[run.at].item?.kind === 'form') k.did(Date.now() - s.since < READ ? 'skip' : 'read'); // 문형의 풀이를 읽으시는지, 바로 풀어 보시는지
    if (run.at + 1 >= run.steps.length) { finish(); return; }
    run.at += 1;
    if (!run.steps[run.at].sound) s.deaf = s.peek = false;
    fresh(); keep();
    turn();
  }
  /** 다음 화면으로 넘긴다. 한 번 들은 뒤로는 그 화면의 소리가 저절로 난다 */
  function turn() {
    k.swap(k.draw, 1);
    if (s.loud && !k.quiet()) (k.body.querySelector('[data-auto]') ?? k.dock.querySelector('[data-auto]'))?.click();
  }
  /** 다 한 공부로 적는다. 그날의 칸을 먼저 셈해 함께 적는다. 켜 둔 채 날이 바뀌었어도 방금 한 것이 오늘 칸에 든다 */
  function record() {
    clearInterval(s.clock); clearTimeout(s.later); s.unsaved = false;
    store.refresh();
    if (!store.get().done.includes(s.run.id)) k.did('done');
    k.save({ day: cellsNow().day, done: [...store.get().done, s.run.id], now: null });
  }
  function close() {
    record();
    const { asked, right, lost } = s.run;
    s.last = { asked, right, lost }; s.run = null;
  }
  /** 기록을 지웠다. 앞 공부의 결과와 하던 자리를 비운다 */
  function forget() { clearInterval(s.clock); clearTimeout(s.later); Object.assign(s, { run: null, last: null, answer: null, bar: null, leaf: null }); }
  /** 끝내면 닫을 때처럼 앞의 오늘 화면으로 돌아간다. 새로 쌓으면 휴대폰의 뒤로 단추를 공부한 수만큼 눌러야 나간다 */
  function finish() { close(); k.goBack(); }
  function leave() {
    if (seenLast()) { finish(); return; }
    clearTimeout(s.later); clearInterval(s.clock); keep(); k.did('quit'); k.say(T(store.kept ? 'check_quit' : 'not_saved')); k.goBack();
  }

  // ── 공부 화면의 틀 ──
  /** 위 띠: 닫기, 막대, 몇 째인지. 막대와 숫자는 같은 셈이다(3 / 6이면 막대도 절반). 한 공부 동안 같은 띠를 고쳐 쓴다. 글을 고칠 때는 확인할 물음 하나가 한 걸음이다 */
  function bar(extra) {
    const { steps } = s.run, last = steps.at(-1), all = steps.length - 1 + (last.kind === 'fix' ? turnsOf(last.task) : 1), at = s.run.at + s.check + 1;
    s.bar ??= h('div', { class: 'steps' }, h('button', { type: 'button', class: 'icon', 'aria-label': T('close'), onclick: leave }, icon('close')), h('div', { class: 'run', 'aria-hidden': 'true' }, h('i', { vars: { '--t': at / all } })), h('div', { class: 'extra' }));
    s.bar.querySelector('.run i').style.setProperty('--t', at / all);
    s.bar.lastChild.replaceChildren(extra ?? h('span', { class: 'of' }, `${at} / ${all}`));
    return s.bar;
  }
  /** 글을 고치는 걸음의 수: 스스로 확인할 물음마다 하나, 다 확인한 뒤에 모범 답과 견주는 걸음 하나 */
  const turnsOf = (task) => task.check.length + 1;
  /** 장면, 글과 소리, 쓰기와 말하기에는 그 장소의 사진이 있다. 그 뒤의 물음도 그 자리에서 푼다 */
  const roomOf = (step) => { const at = (step.scene ?? step.take ?? step.sound ?? step.text ?? step.task)?.place; return at ? `room-${at}` : null; };
  function study() {
    const step = s.run.steps[s.run.at];
    s.room = roomOf(step) ?? s.room;
    if (s.room) k.season(s.room);
    const made = STEPS[step.kind](step), flat = Boolean(made.flat);
    if (made.leaf) k.lay(made.leaf); else if (made.number) k.number(made.number); else if (made.sky) k.speak(...made.sky); else k.question(nameOf(s.run.id).title);
    return {
      flat, rise: made.rise, top: bar(made.extra), fill: made.fill,
      body: [h('div', { class: `study${flat ? ' flat' : ''}`, 'data-kind': step.kind, 'data-long': step.task?.most > 200, lang: 'ko' }, (made.flat ?? made.body).filter(Boolean))],
      dock: made.dock,
    };
  }
  const label = (text) => h('p', { class: 'label', lang: ui.lang }, text);
  const mine = (text, cls = 'mean') => h('p', { class: cls, lang: ui.lang }, text);
  /** 풀이 속 「한국어」는 굵게 세운다. 한국어 화면에서는 뒤에 붙는 말과 갈라 읽히게 따옴표도 둔다. cores를 주면 그 가운데 하나라도 든 말만 굵다(문형 카드에서 배울 말과 견줄 말을 가른다) */
  const terms = (text, cores = ['']) => text.split(/(「[^」]*」)/).filter(Boolean).flatMap((x) => {
    if (!x.startsWith('「')) return [x];
    // 문항 창고의 풀이에는 「'쑥쑥'」처럼 따옴표가 두 겹인 말이 있다. 한 겹만 둔다
    const word = x.slice(1, -1).replace(/^'(.+)'$/, '$1'), shown = quoted(`「${word}」`), heavy = isTerm(word) && cores.some((x) => word.replaceAll('\u2060', '').replaceAll('\u00a0', ' ').includes(x));
    if (korean()) return heavy ? ['‘', h('b', {}, word), '’'] : [shown];
    return heavy ? [h('b', { lang: 'ko' }, word)] : [shown[0], h('span', { lang: 'ko' }, word), shown.at(-1)];
  });
  /** 하늘의 글: 작은 이름표와 큰 글. 글이 길수록 작게 쓴다. kind는 line 문장, title 제목, word 낱말 하나. steps는 [글자 수까지, 크기] */
  const SIZES = [[14, 1.12], [28, 1], [44, 0.86], [64, 0.74], [Infinity, 0.64]];
  /** 답한 뒤에 사진 위에 서는 근거 문장의 크기. 큰 화면에서는 자리가 넓으니 더 크게 쓴다 */
  const CITED = { phone: [[34, 1], [64, 0.88], [100, 0.74], [Infinity, 0.64]], wide: [[24, 1.34], [44, 1.18], [64, 1], [100, 0.8], [Infinity, 0.66]] };
  function inSky(kind, small, big, { lang = 'ko', n = [...String(big)].length, id = null, more = null, from = ui.lang, steps = SIZES } = {}) {
    if (typeof big === 'string') big = glue(lang, big);
    const wideOf = lang === 'ko' ? n : n * 0.6, z = steps.find(([most]) => wideOf <= most)[1]; // 로마자와 키릴 글자는 한글보다 좁다
    return [`q s ${kind}`, small ? h('p', { class: 'lab', lang: from }, small) : null, h('h1', { tabindex: '-1', lang, id, vars: { '--n': Math.max(n, 2), '--z': z } }, typeof big !== 'string' ? big : kind === 'word' ? formOf(big) : bySentence(big)), more];
  }
  /** 문형 앞의 붙임표는 가늘게 쓴다. 먼저 보일 것은 글자다 */
  const formOf = (text) => (/^[-\u2011]/.test(text) ? [h('i', { class: 'tie' }, text[0]), text.slice(1)] : text);
  /** 문장이 둘 이상이면 되도록 문장이 끝나는 곳에서, 문장 부호가 없는 제목이면 쉼표 뒤에서 줄을 바꾼다 */
  function bySentence(text) {
    const all = splitAfter(text, /[.?!]/.test(text) ? /([.?!])\s+/g : /(,)\s+/g);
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
  /** 듣기 단추. rows를 주면 지금 나는 줄만 또렷하게 하고, only를 주면 그 토막만 낸다. heard는 이미 들은 소리라 처음부터 「다시 듣기」다 */
  function listen(sound, { rows = [], only = null, heard = false } = {}) {
    if (!sound) return null;
    const cues = sound.cues ?? [], cut = only === null ? {} : { from: cues[only][0], to: cues[only][1] };
    // 처음, 나는 동안, 들은 뒤. 셋이 한자리에 겹쳐 있어 이름이 바뀌어도 단추의 폭이 그대로다
    const faces = [['play', heard ? 'sound_replay' : 'sound_play'], ['stop', 'sound_stop'], ['play', 'sound_replay']].map(([mark, name]) => h('span', {}, icon(mark), T(name)));
    const turnTo = (i) => faces.forEach((el, n) => el.toggleAttribute('data-on', n === i));
    turnTo(0);
    const btn = h('button', { type: 'button', class: 'btn quiet hear', 'data-play': true, onclick: async () => {
      if (btn.dataset.on) { player.stop(); return; }
      s.loud = true;
      const how = await sing(btn, sound, rows, cut, (on) => turnTo(on ? 1 : 0));
      if (how === 'ended') turnTo(2);
    } }, h('span', { class: 'faces' }, faces));
    return btn;
  }
  const auto = (el) => { el?.setAttribute('data-auto', ''); return el; };
  /** 판에 놓는 소리 줄. again은 앞에서 두 번 들은 긴 소리다. 물음마다 처음부터 저절로 나면 물음을 읽을 수 없으니 다시 듣는 단추로만 둔다 */
  function soundRow(url, after, cut, again = false) {
    const row = k.playRow(url, after, cut, again);
    if (!again) auto(row);
    row.addEventListener('click', () => { s.loud = true; });
    return h('div', { lang: ui.lang }, row);
  }
  /** 소리를 못 받아 글로 보인다. 연결이 돌아오면 다시 받을 수 있다 */
  const deafen = () => { s.deaf = s.peek = true; k.draw(); };
  const retry = () => h('button', { type: 'button', class: 'link', lang: ui.lang, onclick: () => { s.deaf = false; k.draw(); k.body.querySelector('[data-play]')?.click(); } }, T('retry'), icon('next'));
  const deafNote = () => h('p', { class: 'fine', lang: ui.lang, tabindex: '-1', 'data-head': true }, T('hear_deaf'));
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
  /** 읽는 글의 갈래. 제목이 이미 말하고 있으면(「봄 학기 마지막 회의록」) 다시 적지 않는다 */
  const shapeOf = ({ shape, title }) => (shape.split(' ').every((w) => title.includes(w)) ? null : shape);
  /** 말한 줄들. 누르면 그 줄만 나고 뜻이 펴진다 */
  function script(lines, sound, { means = true } = {}) {
    const rows = lines.map((l, i) => {
      const row = h('button', { type: 'button', class: 'say', 'data-mean': s.mean ? true : null, onclick: () => {
        if (means && !korean()) row.toggleAttribute('data-mean');
        if (sound?.cues?.[i]) { s.loud = true; sing(row, sound, rows, { from: sound.cues[i][0], to: sound.cues[i][1] }); }
      } }, lines[i - 1]?.who === l.who ? null : h('span', { class: 'who', lang: ui.lang }, nameOfWho(l.who)), h('span', { class: 'ko' }, glue('ko', l.ko)), means && !korean() && l[ui.lang] ? h('span', { class: 'mean', lang: ui.lang }, L(l)) : null);
      return row;
    });
    return { rows, el: h('div', { class: 'script' }, rows) };
  }
  /** 뜻 보기: 켜 두면 다음 화면에서도 켜져 있다 */
  const meanings = (onchange) => (korean() ? null : h('button', { type: 'button', class: 'link', 'aria-pressed': String(s.mean), onclick: (e) => { s.mean = !s.mean; if (s.mean) k.did('help'); e.currentTarget.setAttribute('aria-pressed', String(s.mean)); e.currentTarget.textContent = T(s.mean ? 'mean_hide' : 'mean_show'); k.grow(onchange); } }, T(s.mean ? 'mean_hide' : 'mean_show')));
  /** 들은 말을 글로. proof는 답의 근거가 된 줄의 번호들 */
  function openScript(lines, sound, proof = null) {
    const { rows, el } = script(lines, sound, { means: false });
    if (proof?.length) { el.toggleAttribute('data-lit', true); proof.forEach((i) => rows[i]?.toggleAttribute('data-proof', true)); }
    k.openDialog(T('script_title'), [h('div', { lang: 'ko' }, el), h('div', { class: 'acts' }, quiet(T('close'), k.shut))], { mid: true });
    if (proof?.length) rows[proof[0]]?.scrollIntoView({ block: 'center' });
  }

  // ── 화면 하나씩. sky 하늘의 글, number 하늘의 큰 숫자, leaf 큰 화면의 지면, body 판의 글, flat 휴대폰의 흰 바탕, rise 그 바탕이 사진 아래에서 밀려 올라옴, extra 위 띠 오른쪽, fill 그린 뒤에 할 일 ──
  const STEPS = {
    scene({ scene }) {
      const { rows, el } = script(scene.lines, scene.sound);
      return { extra: meanings(() => rows.forEach((r) => r.toggleAttribute('data-mean', s.mean))), sky: inSky('title', null, L(scene.where), { lang: ui.lang }), body: [el], dock: [auto(listen(scene.sound, { rows })), button(T('next'), next)] };
    },

    card({ item }) {
      const form = item.kind === 'form';
      return {
        sky: inSky('word', T(form ? 'card_form' : 'card_word'), item.show ?? item.ko),
        body: [mine(L(item.mean)), h('div', { class: 'line' }, h('p', {}, sentence(glue('ko', item.line.ko))), korean() ? null : mine(L(item.line))), form ? h('div', { class: 'how use', lang: ui.lang }, sentencesIn(raw(item.how)).map((x) => h('p', {}, terms(x, item.core ?? [(item.show ?? item.ko).replace(/^-/, '')])))) : null],
        dock: [auto(listen(item.sound)), button(T('next'), next)],
      };
    },

    ask,

    read({ text }) {
      const dock = [button(T('read_done'), next)];
      // 휴대폰: 제목은 그 장소의 사진 위에 서고, 글이 놓인 흰 종이는 밀면 사진을 덮고 올라온다
      if (!wide.matches) return { rise: true, sky: inSky('title', shapeOf(text), text.title, { from: 'ko' }), flat: [text.words?.length ? mine(T('read_words'), 'fine') : null, ...text.paras.map(para), words(text.words)], dock };
      const leaf = leafOf(text);
      leaf.full();
      return { leaf: leaf.el, fill: leaf.settle, body: [words(text.words)], dock };
    },

    hear({ take }) {
      const people = [...new Set(take.lines.map((l) => l.who))], faces = people.map((id) => h('b', { 'data-who': id }, nameOfWho(id))), told = mine('', 'fine');
      const row = h('button', { type: 'button', class: 'play', 'data-play': true, 'data-auto': true, lang: ui.lang }), dock = h('div', { class: 'pair' }), cues = take.sound?.cues ?? [];
      const paint = (on = false) => {
        row.replaceChildren(icon(on ? 'stop' : 'play'), h('span', {}, T(on ? 'sound_stop' : s.plays ? 'sound_replay' : 'sound_play')));
        told.textContent = T(`hear_${Math.min(s.plays, 2)}`);
        dock.replaceChildren((s.plays >= 2 || s.deaf ? button : quiet)(T('hear_done'), next, { disabled: !s.plays && !s.deaf }));
      };
      row.addEventListener('click', async () => {
        if (row.dataset.on) { player.stop(); return; }
        s.loud = true; row.dataset.on = '1'; paint(true);
        const how = await player.play(take.sound.url, (p, t) => { row.style.setProperty('--t', p); const at = cues.findLastIndex(([from]) => t + 0.2 >= from); faces.forEach((el) => el.toggleAttribute('data-now', el.dataset.who === take.lines[at]?.who)); });
        delete row.dataset.on; row.style.setProperty('--t', 0); faces.forEach((el) => el.removeAttribute('data-now'));
        if (how === 'ended') s.plays += 1;
        if (how === 'failed') { deafen(); return; }
        paint();
      });
      s.deaf ||= !take.sound;
      paint();
      return { sky: inSky('title', T('hear_label'), take.title, { more: h('p', { class: 'people', lang: ui.lang }, faces) }), body: [...(s.deaf ? [deafNote(), take.sound ? retry() : null, script(take.lines, null, { means: false }).el] : [row, told]), words(take.words)], dock: [dock] };
    },

    echo({ take, line }) {
      const [from, to] = take.sound.cues[line];
      return { sky: inSky('line said', nameOfWho(take.lines[line].who), take.lines[line].ko), body: [soundRow(take.sound.url, (how) => { if (how === 'failed') k.say(T('study_silent')); }, { from, to }), mine(T('echo_label'), 'fine')], dock: [button(T('next'), next)] };
    },

    talk({ task, turn: said, n }) {
      const at = n * 3, mean = korean() ? null : mine(L(said)), show = () => { if (mean) mean.hidden = !s.mean; };
      const own = (s.run.words[`t${n + 1}`] ?? '').trim(), shown = (i) => () => { player.stop(); s.open = true; s.model = i; turn(); };
      // 짧은 모범 답, 긴 모범 답의 차례로 하나씩 듣고 따라 말한다. 사진 위에는 따라 말할 말만 서고 다른 자리에도 가져다 쓸 말(keep)이 굵다. 판에는 받은 물음과 내가 적은 답이 주고받은 차례로 남아 견줘 본다
      if (s.open) return {
        sky: boldIn(T(s.model ? 'talk_more' : 'talk_models'), said.models[s.model], said.keep[s.model]),
        body: [h('dl', { class: 'turns' }, [[nameOfWho(said.who), glue('ko', said.ko)], own ? [T('talk_mine'), own, 'own'] : null].filter(Boolean).flatMap(([who, ko, cls]) => [h('dt', { lang: ui.lang }, who), h('dd', { class: cls ?? '' }, ko)]))],
        dock: [auto(listen(task.sound, { only: at + 1 + s.model })), button(T('next'), s.model ? next : shown(1))],
      };
      show();
      return {
        extra: meanings(show), sky: inSky('line said', L(task.scene).replace('{who}', nameOfWho(said.who)), said.ko),
        body: [n === 0 ? mine(L(task.ask), 'how') : null, mean, writer(`t${n + 1}`, { rows: 2, tip: T('talk_tip') })],
        dock: [auto(listen(task.sound, { only: at })), button(T('talk_show'), shown(0))],
      };
    },

    brief: ({ task }) => ({ sky: inSky('title', T(`name_${task.kind}`), L(task.ask), { lang: ui.lang }), body: [...material(task), mine([T(task.kind === 'gap' ? 'brief_gap' : 'brief_think'), task.minutes ? T('brief_minutes', { n: task.minutes }) : null].filter(Boolean).join(' '), 'fine')], dock: [button(T('brief_go'), next)] }),

    write({ task }) {
      const gap = task.kind === 'gap', phone = !wide.matches, least = Math.min(20, task.least), enough = () => (gap ? task.gaps.every((_, i) => s.run.words[`g${i + 1}`]?.trim()) : (s.run.words.w ?? '').trim().length >= least);
      const count = () => ({ label: T('write_range', { least: task.least, most: task.most }), ...around(ui.lang, 'write_now', 'n', look(s.run.words.w ?? '', task).length.n) });
      const wait = gap ? null : mine(T('write_least', { n: least }), 'fine'), done = button(T('write_done'), next), tell = () => { done.disabled = !enough(); if (wait) wait.hidden = enough(); }, onchange = () => { tell(); if (phone && !gap) k.number(count()); }; // 단추가 흐린 동안에는 그 까닭이 글 칸 아래에 선다
      tell();
      const sheet = gap ? gaps(task, onchange) : writer('w', { rows: task.kind !== 'essay' ? 6 : phone ? 9 : 11, // 글이 길어지면 칸이 따라 큰다. 휴대폰에서는 글을 쓰는 손이 다 보이게 시작한다
        tip: T('write_tip'), task: phone ? null : task, onchange });
      const extra = task.minutes ? clock(task.minutes) : null, given = [todo(gap ? T('write_gap') : L(task.ask)), ...(gap ? [] : material(task))];
      // 휴대폰: 과제는 앞 화면에서 읽었고 단추로 다시 연다. 판에는 내 글만 서고, 몇 자까지 썼는지는 사진 위의 큰 숫자가 알린다. 단추를 눌러도 글 칸을 떠나지 않아, 과제를 보고 닫으면 쓰던 자리로 돌아온다
      if (phone && gap) return { sky: inSky('title', T(`name_${task.kind}`), T('write_gap'), { lang: ui.lang }), body: [sheet], dock: [done] };
      if (phone) return { extra, number: count(), body: [sheet, wait], dock: [taskTool(task), done] };
      sheet.querySelector('textarea').setAttribute('data-type', '');
      return { extra, leaf: page([sheet, wait].filter(Boolean)), body: given, dock: [done] };
    },

    fix({ task }) { clearInterval(s.clock); return teach?.view(task) ?? (s.check < task.check.length ? probe(task) : compare(task)); },
  };
  /** 흰 바탕의 큰 글: 지금 할 일 한 줄 */
  const todo = (text) => h('h2', { class: 'todo', tabindex: '-1', 'data-head': true, lang: ui.lang }, bySentence(text));
  /** 읽는 글의 한 문단. 「때: 6월 둘째 주 …」처럼 이름과 값으로 된 짧은 줄은 이름을 옅게, 값을 진하게 나란히 세워 서류의 머리로 보인다. 쌍점은 화면 읽기에만 남긴다. 「가. 카페 게시판에 붙은 안내문」은 글 둘을 가르는 이름표이고, 마지막 문장 뒤의 이름은 글쓴이라 제 줄에 선다 */
  function para(p) {
    const brief = [...p].length < 40 && !/[.?!]$/.test(p), part = brief && /^[가-하]\. /u.test(p), [, name, held] = (brief && /^([가-힣]{1,4}): (.+)$/u.exec(p)) || [], [, text, sign] = (!brief && /^(.*[.?!]) ([^.?!]{2,14})$/su.exec(p)) || [null, p];
    return h('p', { class: `para${part ? ' part' : brief ? ' brief' : ''}${name ? ' entry' : ''}` }, name ? [h('span', {}, name, h('span', { class: 'vh' }, ': ')), h('b', {}, sentence(glue('ko', held)))] : sentence(glue('ko', text)), sign ? [' ', h('span', { class: 'sign' }, sign)] : null);
  }
  const inBold = (parts) => parts.map(([part, on]) => (on ? h('b', { 'data-proof': true }, part) : part));
  /** 사진 위의 큰 글: 짚은 말은 거기 붙은 글자까지 한 덩어리다 */
  const inBig = (parts) => bundled(parts.map(([part, on]) => [glue('ko', part), on])).map((x) => (Array.isArray(x) ? h('span', { class: 'held' }, x[0] || null, h('b', { 'data-proof': true }, x[1]), x[2] || null) : x));
  /** 답을 정하는 말은 굵게, 그 말이 든 문장은 검게 남기고 나머지는 물린다. 답: 근거가 처음 나오는 마디 */
  function show(paras, proof) {
    if (!proof?.length) return null;
    for (const p of paras) { p.replaceChildren(...nearOf(untie(p.textContent), proof).map((x) => (Array.isArray(x) ? h('span', { class: 'near' }, inBold(x.map(([part, on]) => [glue('ko', part), on]))) : glue('ko', x)))); p.classList.remove('entry'); p.toggleAttribute('data-lit', true); }
    return paras.flatMap((p) => [...p.querySelectorAll('[data-proof]')])[0] ?? null;
  }
  // ── 지면: 큰 화면에서 읽고 쓰는 글이 서는 왼쪽의 흰 종이. 길면 그 안에서 밀린다 ──
  const page = (kids, more = {}) => h('div', { class: 'page', lang: 'ko', ...more }, h('div', { class: 'text' }, kids));
  /** 읽는 글의 지면. 물음이 바뀌어도 읽던 자리가 남는다. proof를 주면 그 문장만 진하고, 그 자리가 보이게 펴진다 */
  function leafOf(text) {
    if (s.leaf?.text === text) return s.leaf;
    const el = page([], { tabindex: '0', role: 'region', 'aria-label': text.title }), inner = el.firstChild;
    let at = 0, first = null; // at: 밀어 둔 자리, first: 근거가 처음 나오는 마디
    el.addEventListener('scroll', () => { if (el.isConnected) at = el.scrollTop; }, { passive: true });
    const settle = () => { if (first) { first.scrollIntoView({ block: 'center' }); at = el.scrollTop; } else el.scrollTop = at; }; // 근거가 보이는 자리도 적어 둔다. 다음 물음으로 넘어갈 때 글이 튀지 않는다
    function full({ glossary = null, proof = null } = {}) {
      const paras = text.paras.map(para);
      first = show(paras, proof);
      inner.replaceChildren(...[shapeOf(text) && label(text.shape), h('h1', { class: 'title', tabindex: '-1', 'data-head': true }, bySentence(text.title)), ...paras, words(glossary)].filter(Boolean));
    }
    s.leaf = { text, el, settle, full };
    return s.leaf;
  }
  /** 글을 읽고 답한 뒤의 하늘: 방금 푼 물음 아래에 글에서 근거가 든 문장만 크게 선다. 짚은 토막은 굵다 */
  function citedIn(text, proof = [], asked = '') {
    const all = text.paras.flatMap((p) => citesOf(p.replace(/\[\[|\]\]/g, ''), proof)), n = all.flat().reduce((sum, [part]) => sum + [...part].length, 0);
    return n ? inSky('line', asked, all.flatMap((parts, i) => [i ? ' ' : '', h('span', { class: 'bit' }, inBig(parts))]), { n, from: 'ko', steps: CITED[wide.matches ? 'wide' : 'phone'] }) : null;
  }
  /** 문장마다 한 덩이로 세우고 그 가운데 한 토막만 굵게 */
  const boldIn = (small, text, held) => inSky('line', small, sentencesIn(text).flatMap((x, i) => { const at = x.indexOf(held); return [i ? ' ' : '', h('span', { class: 'bit' }, inBig(cut(x, at < 0 ? [] : [[at, at + held.length]])))]; }), { n: [...text].length, steps: wide.matches ? CITED.wide : SIZES });
  const words = (list) => (list?.length ? h('dl', { class: 'words' }, list.flatMap((w) => [h('dt', {}, w.ko), h('dd', { lang: ui.lang }, L(w.mean))])) : null);

  // ── 물음 ──
  function ask(step) {
    const { q, text, sound } = step, type = q.kind === 'type', options = Array.isArray(q.options) ? q.options : q.options?.[ui.lang], foreign = !type && !Array.isArray(q.options);
    const duo = !type && Boolean(q.no || q.ko); // 답한 뒤에 답과 내가 고른 것이 저마다 까닭과 함께 선다. 문항 창고의 풀이는 다른 보기 번호를 부르기도 해서 넷을 다 남긴다
    const right = type ? q.accept[0] : options[q.answer], tale = sound?.sound ?? q.sound, lines = q.script ?? sound?.lines;
    const dock = h('div', { class: 'pair' }), after = h('div', { class: 'after', role: 'status' }); // 읽어 주는 자리는 처음부터 있어야 한다. 글과 함께 끼우면 「맞았어요」를 읽지 않는 화면 낭독기가 있다
    const say = q.ko ? T(q.kind === 'mean' ? (/\[\[\S/.test(q.ko) ? 'ask_mean' : 'ask_line') : type ? 'ask_type' : 'ask_pick') : null;
    const input = type ? h('input', { class: 'fill', type: 'text', lang: 'ko', 'data-type': true, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': L(q.hint), value: s.typing, vars: { '--n': Math.max(...q.accept.map((a) => [...a].length)) }, oninput: () => { s.typing = input.value; dock.lastElementChild.disabled = !input.value.trim(); }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); e.stopPropagation(); if (!s.answer && input.value.trim()) typedIn(); } } }) : null;
    const typedIn = () => settle({ ok: accepts(q, input.value), text: input.value.trim() });
    const list = type ? null : h('div', { class: 'choices', role: 'radiogroup', 'aria-labelledby': 'ask' }, options.map((t, i) => h('button', { type: 'button', class: 'choice', role: 'radio', 'aria-checked': 'false', 'data-choice': String(i), lang: foreign ? ui.lang : 'ko', onclick: () => settle({ ok: i === q.answer, pick: i }) }, h('i', {}, String(i + 1)), h('span', {}, glue(foreign ? ui.lang : 'ko', t)))));
    const clue = type ? mine(L(q.hint), 'hint') : null;
    let title = null;

    function settle(a) {
      if (s.answer) return;
      s.answer = a;
      if (!(s.deaf || s.peek) || !(sound || q.sound)) { // 소리가 안 나 글로 본 문항은 세지 않는다
        const { missed } = store.get(), key = missOf(k.units, step), marked = mark(missed, key, a.ok, step.recall);
        s.run.asked += 1; if (a.ok) s.run.right += 1; else s.run.lost.push(key);
        if (marked !== missed) k.save({ missed: marked });
        k.did('answer', { thing: k.things[`${q.id.slice(0, 3)}.${q.item}`], result: a.ok ? 'right' : 'wrong' });
      }
      if (seenLast()) record(); else keep(); // 풀이를 보다가 창을 닫아도 이 물음은 답한 것이고, 마지막 물음이었으면 다 한 공부다
      const was = duo && !calm.matches ? [q.answer, a.pick].map((i) => list.children[i]?.getBoundingClientRect().top) : [];
      const from = cited && leaf && !calm.matches ? show([...leaf.el.querySelectorAll('.para')], q.proof)?.getBoundingClientRect().top : undefined;
      const under = plain.length > 0 && !wide.matches; // 소리 대신 보이는 글이 물음 위에 길게 있다
      k.grow(() => { told(true); if (duo && !under) k.body.scrollTop = 0; }); // 풀이가 보기의 자리를 쓴다. 판을 밀어 고른 뒤에도 첫 줄부터 보인다
      // 맞는 답과 내가 고른 답이 있던 자리에서 제 까닭 곁으로 옮겨 온다
      if (was.length) after.querySelectorAll('.point').forEach((el, i) => { const at = el.querySelector('.given'); if (!at) return; const by = was[i] - at.getBoundingClientRect().top; el.animate([{ opacity: 0, transform: `translateY(${by}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE }); });
      // 글 속에 있던 근거 문장이 그 자리에서 사진 위로 나온다. 휴대폰에서는 물음이 물러난 자리에 떠오른다
      if (cited && !calm.matches) { const by = from === undefined ? 14 : Math.max(-140, Math.min(140, from - cited[2].getBoundingClientRect().top)); cited[2].animate([{ opacity: 0, transform: `translateY(${by}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE }); cited[1].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 160, fill: 'backwards' }); }
      if (!duo || under) inView();
    }
    /** 맞는 보기와 내가 고른 보기를 풀이와 함께 보인다. 보기가 물러난 물음이면 물음부터 보인다. 다 들어오지 않으면 보기가 먼저다. 무엇이 맞았는지 보여야 풀이를 읽는다. 겨우 들어올 때는 아래 여백을 줄여서라도 보기의 윗부분이 잘리지 않게 한다 */
    function inView() {
      const first = (duo ? asked : list?.querySelector('.right,.miss')) ?? after, port = k.body.getBoundingClientRect().top, top = first.getBoundingClientRect().top - port;
      const room = k.body.clientHeight - (after.getBoundingClientRect().bottom - port - top), by = top - (room < 0 ? 34 : Math.max(6, room - 22));
      if (by > 0 || top < 6) k.body.scrollBy({ top: by, behavior: calm.matches ? 'auto' : 'smooth' });
    }
    function told(now) {
      const a = s.answer;
      if (now && heard) { player.stop(); heard.remove(); } // 큰 소리 줄은 풀 때만 있다. 답한 뒤에는 풀이가 그 자리를 쓴다
      if (now) bar(toText()); // 「글 다시 보기」는 「다음」 곁으로 내려간다. 들은 말을 글로 보는 단추는 위 띠에 선다
      list?.querySelectorAll('.choice').forEach((el, i) => {
        el.setAttribute('aria-checked', String(i === a.pick)); el.setAttribute('aria-disabled', 'true');
        el.classList.add(i === q.answer ? 'right' : i === a.pick ? 'miss' : 'rest');
        if (i === a.pick && !a.ok) el.append(icon('close')); // 고른 번호는 그대로 두고 줄 끝에 표시한다
      });
      if (duo) list.hidden = true;
      if (clue) clue.hidden = true; // 「두 글자 말」 같은 귀띔은 풀기 전의 말이다
      asked.toggleAttribute('data-done', duo);
      asked.hidden = Boolean(cited) && !s.open;
      made.sky?.[1]?.toggleAttribute('data-off', Boolean(q.ko)); // 「괄호에 들어갈 말을 고르세요」는 할 일을 마쳤으니 거둔다
      if (now && cited) k.speak(...cited); // 물음과 지면은 물러나고 근거가 든 문장만 사진 위에 남는다
      // two: 다른 것을 골랐다. 맞는 답과 내가 고른 것이 체크와 가위표로 짝지어 서니 「답은 2번이에요」는 소리로만 읽는다
      const two = duo && !a.ok && a.pick !== undefined, { first: reason, then, mine: own } = reasonsOf(raw(q.why), q.no?.map((x) => (x && x !== 'why' ? raw(x) : x)), two ? a.pick : null);
      // 뜻을 고르는 물음의 틀린 보기에는 따로 쓴 까닭이 없다. 빈 자리로 두지 않고 그런 뜻이 아니라고 말한다
      const [, asks] = /\[\[([^\]]+)\]\]/.exec(q.ko ?? '') ?? [], miss = own ?? (q.kind === 'mean' ? T(asks ? 'ask_none' : 'ask_none_line', { word: asks }) : null);
      const sign = (mark, name) => [icon(mark), h('span', { class: 'vh', lang: ui.lang }, `${name}: `)], answered = T('ask_wrong', { n: q.answer + 1 });
      // 근거 문장이 사진 위에 크게 서 있다. 한국어 풀이의 첫 문장이 그 말뿐이면(same) 다시 적지 않는다
      const said = Boolean(cited && q.same && korean());
      const given = (i, ...lead) => (duo ? h('p', { class: 'given', lang: foreign ? ui.lang : 'ko' }, ...lead, glue(foreign ? ui.lang : 'ko', options[i])) : null);
      // 하늘의 빈칸에 맞는 말이 들어선다. 맞혔을 때는 그 말을 판에 또 적지 않는다
      const filled = /\[\[\s*\]\]/.test(q.ko ?? '');
      if (filled) {
        const word = h('b', { class: 'in' }, right);
        // 뒤에 붙은 조사와 마침표까지 한 덩어리다. 줄이 그 사이에서 갈리면 다음 줄이 마침표로 시작한다
        title.replaceChildren(...bundled(glue('ko', q.ko).split(/(\[\[\s*\]\])/).filter(Boolean).map((x) => (x.startsWith('[[') ? [word, true] : [x, false]))).map((x) => (Array.isArray(x) ? h('span', { class: 'held' }, x[0] || null, x[1], x[2] || null) : x)));
        if (now && !calm.matches) word.animate([{ opacity: 0, transform: 'translateY(.35em)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
      }
      after.replaceChildren(h('div', { class: `why${duo ? ' pairs' : type ? ' alone' : ''}`, lang: ui.lang },
        h('div', { class: `point${two ? ' mark' : ''}` }, two ? null : h('div', { class: `verdict${type && a.ok ? ' tiny' : ''}` }, a.ok ? icon('check') : null, h(a.ok || !duo ? 'b' : 'span', {}, a.ok ? T('ask_right') : type ? T('ask_wrong_type', { answer: right }) : answered)), filled && a.ok ? null : given(q.answer, ...(two ? sign('check', answered) : [])),
          type && !a.ok && a.text ? h('p', { class: 'fine' }, T('ask_yours', { text: a.text })) : null, said ? null : h('p', {}, terms(reason)), then.length ? h('p', { class: 'then' }, terms(then.join(' '))) : null),
        two ? h('div', { class: 'point mark mine' }, given(a.pick, ...sign('close', T('ask_no', { n: a.pick + 1 }))), miss ? h('p', {}, terms(miss)) : null) : null));
      const go = button(T('next'), next, { id: 'next' });
      // 다시 듣거나 다시 읽는 단추는 「다음」 곁에 선다
      dock.replaceChildren(...[tale && !s.deaf ? listen(tale, { heard: true }) : text && !s.open && (cited || !leaf) ? quiet(T('read_again'), again, { class: 'btn quiet tool' }) : null, go].filter(Boolean));
      if (now) go.focus({ preventScroll: true });
    }

    /** 들은 말을 글로 본다. 읽을 때의 「글 다시 보기」와 같은 자리, 위 띠의 끝에 선다 */
    const toText = () => (lines && !s.deaf ? h('button', { type: 'button', class: 'link', onclick: () => { player.stop(); openScript(lines, tale?.cues ? tale : null, q.proof); } }, T('script_h')) : null);
    /** 답한 뒤에 글을 다시 본다. 휴대폰에서는 창으로 열리고, 큰 화면에서는 지면이 근거 문장이 보이는 자리에서 다시 펴진다 */
    function again(e) {
      if (!leaf) { openText(text, q.proof); return; }
      s.open = true;
      k.grow(() => { asked.hidden = false; unfold(); k.lay(leaf.el); e.currentTarget.remove(); });
      leaf.settle(); leaf.el.focus({ preventScroll: true });
    }
    const unfold = () => leaf.full({ glossary: text.words, proof: s.answer ? q.proof : null });
    const lost = (how) => { if (how === 'failed') deafen(); };
    const heard = tale && !s.deaf ? soundRow(tale.url, lost, undefined, Boolean(sound)) : null;
    const plain = s.deaf && lines ? [deafNote(), tale && !s.answer ? retry() : null, script(lines, null, { means: false }).el] : []; // 말한 사람의 이름이 있어야 「수빈이 할 일」을 묻는 물음에 답할 수 있다
    const paper = q.passage ? h('div', { class: 'paper' }, q.passage.split('\n').map(k.paperLine)) : null;
    const leaf = wide.matches && text ? leafOf(text) : null, cited = text ? citedIn(text, q.proof, q.ask) : null, asked = h('p', { class: 'ask', id: 'ask', tabindex: '-1', 'data-head': true }, openBlanks(q.ask)), onPaper = () => [asked, list, after];
    const made = {};
    if (q.ko) {
      made.sky = inSky('line', say, sentence(glue('ko', q.ko), input ? h('span', { class: 'gap' }, '(', input, ')') : undefined), { n: [...bare(q.ko)].length, id: 'ask' });
      made.body = [clue, list, after];
      title = made.sky[2];
    } else if (leaf) {
      made.body = onPaper();
      if (s.answer && cited && !s.open) made.sky = cited; else { unfold(); made.leaf = leaf.el; made.fill = leaf.settle; }
    } else if (paper || plain.length) {
      if (wide.matches) { made.leaf = page([...plain, paper]); made.body = [s.answer ? null : heard, ...onPaper()]; } else made.flat = [...plain, s.answer ? null : heard, paper, ...onPaper()];
    } else { made.sky = s.answer && cited ? cited : inSky('line said', tale ? sound?.title ?? T('hear_label') : null, openBlanks(q.ask), { id: 'ask', from: sound ? 'ko' : ui.lang }); made.body = [s.answer ? null : heard, list, after]; } // 듣기의 물음 위에는 무엇을 들었는지가 선다
    if (text && !wide.matches && !s.answer) made.extra = h('button', { type: 'button', class: 'link', onclick: () => openText(text) }, T('read_again'));
    if (s.answer) told(false);
    else dock.replaceChildren(...[quiet(T('check_dunno'), () => settle({ ok: false })), type ? button(T('answer_check'), typedIn, { disabled: !s.typing.trim() }) : null].filter(Boolean));
    return { ...made, extra: s.answer ? toText() : made.extra, dock: [dock] };
  }
  function openText(text, proof = null) {
    const paras = text.paras.map(para), first = show(paras, proof);
    k.openDialog(text.title, [h('div', { lang: 'ko' }, paras, words(text.words)), h('div', { class: 'acts' }, quiet(T('close'), k.shut))], { mid: true });
    first?.scrollIntoView({ block: 'center' });
  }

  // ── 글 고치기: 스스로 확인할 물음이 사진 위에 하나씩 서고, 판에는 내 글에서 그 물음이 보라는 문장만 남는다 ──
  /** 지금 확인할 물음: [큰 글, 덧붙는 말] */
  const probeOf = (task) => { const [q, ...more] = sentencesIn(raw(task.check[s.check])).map(quoted); return [q, more.join(' ')]; };
  /** 표의 수를 보라는 물음인가. 그때는 표가 바로 곁에 서서 내 글의 수와 짝지어 볼 수 있다. 다른 물음에서는 눌러서 연다 */
  const counting = (task) => Boolean(task.table) && Array.isArray(task.see?.[s.check]) && task.see[s.check].some(Number.isInteger);
  /** 「다음」 곁에 서는 과제 단추. 눌러도 쓰던 칸을 떠나지 않는다 */
  const taskTool = (task) => quiet(T('task_again'), () => openTask(task), { class: 'btn quiet tool', onmousedown: (e) => e.preventDefault() });
  const taskLink = (task) => h('button', { type: 'button', class: 'link', onclick: () => openTask(task) }, T(task.table ? 'table_again' : 'task_again'));
  /** 표의 수를 보라는 물음에서, 내 글에 아직 없는 수는 표에서도 가늘다. 고쳐 쓰면 그 자리에서 굵어진다. 꼭 들어갈 말에 든 수는 그 말로 찾고(「서른 개」도 30이다), 나머지 수는 숫자로 찾는다 */
  function tally(task, cells) {
    const text = s.run.words.w ?? '', { must } = look(text, task), said = new Set((text.match(/\d+(\.\d+)?/g) ?? []).map(Number)), asked = new Map();
    for (const n of task.see[s.check].filter(Number.isInteger)) for (const v of task.must[n].any.map((w) => Number.parseInt(w, 10)).filter(Number.isFinite)) asked.set(v, must[n] && (asked.get(v) ?? true));
    for (const cell of cells) { const v = Number(cell.textContent); cell.toggleAttribute('data-yet', !(asked.get(v) ?? (Number.isNaN(v) || said.has(v)))); }
  }
  /** 내 글과 거기서 찾은 것, 그리고 「고치기」 단추. 단추는 고치는 동안 자리만 지킨다. before는 고치기 전에, onread는 글을 다시 읽을 때마다 할 일이다 */
  function myText(task, { before = () => {}, onread = () => {} } = {}) {
    const seen = h('div', { class: 'seen', lang: ui.lang }), redo = () => { seen.replaceChildren(...found(task)); onread(); };
    const edit = quiet([icon('edit'), T('fix_edit')], () => { before(); document.querySelector('.draft .sheet')?.click(); }, { class: 'btn quiet tool' });
    const own = draft(task, redo, (on) => { edit.disabled = on; });
    return { parts: [own.el, seen], edit, read: () => { own.read(); redo(); } };
  }

  /** 확인할 물음 하나. 물음이 바뀌어도 내 글은 그 자리에 있다 */
  function probe(task) {
    const gap = task.kind === 'gap', aid = h('div', { class: 'aid' }), pair = h('div', { class: 'pair' }), my = gap ? null : myText(task, { onread: () => { if (counting(task)) tally(task, aid.querySelectorAll('td')); } });
    const sky = () => inSky('line said', T('fix_step'), probeOf(task)[0], { lang: ui.lang }), extra = () => (gap || counting(task) ? null : taskLink(task));
    function fill() {
      const last = s.check + 1 >= turnsOf(task), [, more] = probeOf(task);
      aid.replaceChildren(...[more ? mine(more, 'how') : null, counting(task) ? tableOf(task.table) : null].filter(Boolean));
      pair.replaceChildren(button(T(last ? 'fix_done' : 'next'), last ? next : turn));
      my?.read();
    }
    function turn() {
      let q = null;
      s.check += 1;
      if (s.check >= task.check.length) { s.model = 0; k.swap(k.draw, 1); return; }
      k.grow(() => { q = k.speak(...sky()); fill(); bar(extra()); });
      k.body.scrollTop = 0;
      q.querySelector('h1').focus({ preventScroll: true });
      if (!calm.matches) q.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
    }
    fill();
    return { extra: extra(), sky: sky(), body: [aid, ...(gap ? [gapsFixed(task)] : my.parts)], dock: [gap ? taskTool(task) : my.edit, pair] };
  }

  /** 마지막 걸음: 먼저 스스로 확인한 뒤에 모범 답과 견준다. 휴대폰에서는 내 글과 번갈아 보고, 큰 화면에서는 흰 지면에 나란히 선다 */
  function compare(task) {
    if (task.kind === 'gap') return { sky: inSky('title', T('fix_step'), T('fix_models'), { lang: ui.lang }), body: [gapsFixed(task, true)], dock: [taskTool(task), button(T('fix_done'), next)] };
    const names = ['fix_model1', 'fix_model2', ...(wide.matches ? [] : ['fix_mine'])], pick = (i) => { s.model = i; k.slide(k.draw); };
    s.model = Math.min(s.model, names.length - 1);
    const tabs = h('div', { class: 'pages', lang: ui.lang }, k.jelly(T('fix_models'), s.model, names.map((id, i) => ({ kids: [T(id)], onclick: () => pick(i) })))), model = h('p', { class: 'sheet' });
    const my = myText(task, { before: () => { if (!wide.matches && s.model < 2) pick(2); } }), help = task.kind === 'essay' ? h('div', { class: 'help', lang: ui.lang }, k.writing(T('fix_more'))) : null;
    const made = { extra: taskLink(task), dock: [my.edit, button(T('fix_done'), next)] };
    if (s.model < 2) inked(model, task.models[s.model], task);
    my.read();
    if (wide.matches) return { ...made, leaf: page([h('div', { class: 'both' }, h('div', {}, label(T('fix_mine')), my.parts), h('div', {}, tabs, model))]), body: [label(T('fix_step')), todo(T('fix_models')), help] };
    return { ...made, sky: inSky('title', T('fix_step'), T('fix_models'), { lang: ui.lang }), body: [tabs, ...(s.model < 2 ? [model, h('div', { class: 'mine-found' }, label(T('fix_mine')), my.parts[1])] : my.parts), help] };
  }

  /** 글을 고치다가 과제와 표를 다시 본다 */
  function openTask(task) {
    k.openDialog(T(`name_${task.kind}`), [h('div', { class: 'task', lang: 'ko' }, h('p', { lang: ui.lang }, L(task.ask)), material(task)), h('div', { class: 'acts' }, quiet(T('close'), k.shut))], { mid: true });
  }

  // ── 쓰기 ──
  const tableOf = ({ title, columns, rows, unit }) => h('table', { lang: 'ko' }, h('caption', {}, title, unit ? h('span', {}, ` (${unit})`) : null), h('thead', {}, h('tr', {}, columns.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => h(i ? 'td' : 'th', i ? {} : { scope: 'row' }, String(c)))))));
  function material(task) {
    const out = [];
    if (task.table) out.push(tableOf(task.table), mine(T('made_up'), 'fine'));
    if (task.facts?.length) out.push(label(T('task_notes')), h('ul', { class: 'facts' }, task.facts.map((f) => h('li', {}, f))));
    if (task.kind === 'gap') out.push(h('div', { class: 'paper parted' }, task.text.split('\n').map((p) => h('p', {}, p.split(/\[\[(\d)\]\]([.,?!]?)/).map((x, i, all) => (i % 3 === 1 ? h('span', { class: 'tied' }, h('b', {}, `(\u00a0${x}\u00a0)`), all[i + 1] || null) : i % 3 ? null : x))))));
    return out;
  }
  const typed = (key, value) => { s.run.words[key] = value; s.unsaved = true; clearTimeout(s.later); s.later = setTimeout(save, 500); };
  /** 쓰던 글을 적는다. 창을 닫거나 다른 앱으로 갈 때는 0.5초를 기다리지 않고 바로 부른다(app.mjs) */
  const save = () => { if (s.run && s.unsaved) keep(); };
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
  /**
   * 지금 물음이 보라는 곳은 굵게 쓴다. 글의 한 대목만 보라는 물음이면 그 대목만 남기고(그 말이 없는 문장은 흐리다), 나머지는 「고치기」를 누르면 함께 나온다.
   * 문장이 절반 넘게 걸리는 물음에서는 글을 다 두고 그 말만 짚는다. 볼 곳이 없는 물음이면 글이 모두 검정이다. 답: 단추로 고치기 시작할 때 글자리가 설 곳
   */
  function inked(page, text, task) {
    const spots = spotsOf(text, task.see?.[s.check], task), part = passageOf(text, spots), { from, to, near } = part ?? { from: 0, to: text.length, near: [] };
    // 「50%로」는 줄 끝에서 갈라지지 않게 한 조각으로 둔다. 내 글은 누른 자리의 글자를 세어 고치니 보이지 않는 글자를 끼우지 않는다
    const bold = (a, b) => { let to = a; return cut(text.slice(a, b), knotsIn(text.slice(a, b))).flatMap(([x, knot]) => { const from = to, kids = inBold(cut(x, spots.map(([p, q]) => [Math.max(p, from) - from, Math.min(q, from + x.length) - from]).filter(([p, q]) => p < q))); to += x.length; return knot ? [h('span', { class: 'tied' }, kids)] : kids; }); }, away = (x) => (x ? h('span', { hidden: true }, x) : '');
    let at = from;
    page.replaceChildren(away(text.slice(0, from)), ...cut(text.slice(from, to), near.map(([a, b]) => [a - from, b - from])).flatMap(([x, on]) => { const kids = bold(at, at + x.length); at += x.length; return on ? [h('span', { class: 'near' }, kids)] : kids; }), away(text.slice(to)));
    page.toggleAttribute('data-lit', spots.length > 0); page.toggleAttribute('data-cut', Boolean(part) && to - from <= 90);
    return near[0]?.[1] ?? text.length;
  }
  /** 고칠 때의 내 글. 읽는 글로 서 있다가 누르면 누른 자리부터 고친다. 글자 수는 고치는 동안에만 보인다. onedit은 고치기 시작하고 마칠 때 부른다 */
  function draft(task, onchange, onedit) {
    const el = h('div', { class: 'draft' }), page = h('p', { class: 'sheet', lang: 'ko', onclick: (e) => change(spotAt(page, e) ?? end) });
    let end = 0;
    const read = () => {
      end = inked(page, s.run.words.w ?? '', task);
      el.replaceChildren(page); onedit(false);
    };
    const change = (at) => {
      const sheet = writer('w', { rows: 4, task, onchange }), area = sheet.firstChild;
      el.replaceChildren(sheet); onedit(true); fitTo(area); area.focus({ preventScroll: true }); area.setSelectionRange(at, at);
      area.addEventListener('blur', () => { if (el.contains(area)) read(); });
    };
    return { el, read };
  }
  /** 글에서 누른 자리가 몇 번째 글자인지. 숨은 문장의 글자도 센다. 글 밖을 눌렀으면 null */
  function spotAt(page, e) {
    const p = document.caretPositionFromPoint?.(e.clientX, e.clientY), r = p ? null : document.caretRangeFromPoint?.(e.clientX, e.clientY), node = p?.offsetNode ?? r?.startContainer, tree = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    let n = p?.offset ?? r?.startOffset ?? 0;
    while (tree.nextNode()) { if (tree.currentNode === node) return n; n += tree.currentNode.length; }
    return null;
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
  /** 기계가 확실히 아는 것만 말한다: 꼭 들어갈 말, 글자 수, 말투. 물음을 보는 동안에는 고칠 것만 적고, 다 맞으면 마지막에 모범 답과 견줄 때 한 줄로 알린다. 맞고 틀림은 매기지 않는다 */
  function found(task) {
    const r = look(s.run.words.w ?? '', task), must = teach?.must(r.must, task) ?? r.must, gone = task.must.filter((m, i) => must[i] === false).map((m) => T('found_no', { what: L(m.say) }));
    if (!r.length.ok) gone.push(T(r.length.n < task.least ? 'found_short' : 'found_long', { n: r.length.n, least: task.least, most: task.most }));
    if (!r.ending.ok) gone.push(T('found_odd', { line: r.ending.odd[0] }));
    return gone.length ? gone.map((x) => line(false, x)) : s.check >= task.check.length && must.every(Boolean) ? [line(true, T('found_all', { n: task.must.length }))] : [];
  }
  /** 빈칸마다 내가 쓴 말을 그 자리에서 고친다. 물음을 보는 동안에는 빠진 것만 적고, 마지막 걸음(last)에서 찾은 것과 모범 답이 칸 아래에 선다 */
  function gapsFixed(task, last = false) {
    return h('div', { class: 'fixed' }, task.gaps.map((g, i) => {
      const key = `g${i + 1}`, seen = h('div', { class: 'seen', lang: ui.lang });
      const tell = () => { const own = look(s.run.words[key], g).must, must = teach?.must(own, task, i) ?? own; seen.replaceChildren(...g.must.flatMap(({ say }, j) => (say && must[j] !== null && (last || !must[j]) ? [line(must[j], T(must[j] ? 'found_yes' : 'found_no', { what: L(say) }))] : []))); };
      tell();
      return h('div', { class: 'one' }, h('div', { class: 'slot' }, h('b', {}, `( ${i + 1} )`), oneLine(key, L(g.hint), tell)), seen, ...(last ? [label(T('fix_models')), ...g.models.map((m) => h('p', { class: 'model' }, m))] : []));
    }));
  }
  /** 53번 글은 남은 시간을 보여 준다. 다 되어도 글은 계속 쓸 수 있고, 시계만 선다 */
  function clock(minutes) {
    const el = h('span', { class: 'of', role: 'timer' }), { run } = s;
    run.left ??= minutes * 60;
    const tell = () => { el.textContent = run.left > 0 ? `${Math.floor(run.left / 60)}:${pad(run.left % 60)}` : T('write_over', { n: minutes }); };
    clearInterval(s.clock);
    if (run.left) s.clock = setInterval(() => {
      if (document.hidden) return;
      if (run !== s.run || ui.view !== 'study') { clearInterval(s.clock); return; }
      run.left -= 1;
      if (run.left % 15 === 0) keep();
      if (!run.left) clearInterval(s.clock);
      tell();
    }, 1000);
    tell();
    return el;
  }

  /** 자판: 1~4 고르기, 띄어쓰기 소리, 엔터 다음, 공부 중의 Esc는 닫기 단추와 같다. 답은 자판을 썼는지 */
  function key(e) {
    if (e.key === 'Escape') { if (ui.view === 'study') leave(); return ui.view === 'study'; }
    const n = Number(e.key), onButton = Boolean(e.target.closest?.('a, button')); // 링크와 단추는 제 일을 한다
    if (n >= 1 && n <= 4) { const el = k.body.querySelectorAll('.study .choice')[n - 1]; if (el && !s.answer) { el.click(); return true; } }
    if (e.key === ' ' && !onButton) { const el = k.body.querySelector('[data-play]') ?? k.dock.querySelector('[data-play]'); if (el) { el.click(); return true; } }
    if (e.key === 'Enter' && !onButton) { const all = [...k.dock.querySelectorAll('.btn:not(.quiet):not(:disabled):not([data-asked])')]; if (all.length) { all.at(-1).click(); return true; } }
    return false;
  }

  // AI 선생님은 켜고 지은 묶음에만 있다. 없으면 글은 늘 스스로 고친다
  const teach = k.teach?.({ k, s, keep, tools: { L, raw, terms, inSky, page, label, mine, line, todo, draft, gapsFixed, taskTool, unitOf } }) ?? null;
  return { today, study, menu, key, forget, save, running: () => s.run !== null };
}
