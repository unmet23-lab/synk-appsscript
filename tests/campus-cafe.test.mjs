// 캠퍼스 카페 시험: 엔진 전이, 7일 전체 진행, 기억 이월, 저장과 복원, 가장자리.
// 실행: node --test tests/campus-cafe.test.mjs
// 목록의 근거: experiences/campus-cafe/설계.md 13절(특히 10번 시험 목록), 1절 4번(이어지는 것 여덟 곳 이상)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../experiences/campus-cafe/core/cafe-engine.mjs';
import { view, notebook } from '../experiences/campus-cafe/core/cafe-view.mjs';
import { createStore, memoryBackend, browserBackend, saveKeyFor, SAVE_PREFIX } from '../experiences/campus-cafe/core/cafe-store.mjs';
import { validateContent, allStrings, FORBIDDEN_MARKS } from '../experiences/campus-cafe/core/cafe-validate.mjs';
import { seedFrom, shuffled, nextRand } from '../experiences/campus-cafe/core/cafe-rng.mjs';
import { UI, tx, money, meaning, meanLang, LANGS } from '../experiences/campus-cafe/ui/cafe-i18n.mjs';
import { MN_COVERAGE } from '../experiences/campus-cafe/core/cafe-content.mjs';
import { MN_ROWS, attachMn } from '../experiences/campus-cafe/core/content/cafe-mn.mjs';
import { subsDuration } from '../experiences/campus-cafe/ui/cafe-render.mjs';
import { wrapHost, findHost } from '../experiences/campus-cafe/ui/cafe-host.mjs';
import { nextClick } from '../experiences/campus-cafe/qa/cafe-next-click.mjs';

const C = E.CONTENT;
const RIGHT = { answers: 'right' };

/* ------------------------------------------------------------------ 도구 */

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

/** 상태가 바뀌어야 하는 행동. 받은 상태를 얼려 두어 엔진이 받은 것을 고치면 바로 터진다. */
function act(s, a, content = C) {
  const n = E.reduce(deepFreeze(s), a, content);
  assert.notEqual(n, s, `바뀌지 않음: ${JSON.stringify(a)} (${s?.day}일째 ${s?.phase})`);
  return n;
}

/** 무시해야 하는 행동: 같은 상태를 그대로 돌려준다. */
function ignored(s, a, content = C) {
  assert.equal(E.reduce(deepFreeze(s), a, content), s, `무시해야 함: ${JSON.stringify(a)} (${s?.day}일째 ${s?.phase})`);
}

const isTalk = (s) => (s.phase === 'counter' || s.phase === 'afterhours') && !!s.current;
const stepNow = (s) => (isTalk(s) && !s.current.finished ? s.current.steps[s.current.i] : null);

function wrongChunks(def) {
  const stray = def.chunks.find((c) => !def.answers.some((a) => a.includes(c)));
  return stray ? [stray] : [...def.answers[0]].reverse();
}

function tastePick(p, id, n) {
  const t = p.taste;
  if (t && typeof t === 'object' && id in t) return t[id];
  return t === 'last' ? n - 1 : 0;
}

function cheapest(s) {
  const all = [];
  for (const [slot, def] of Object.entries(C.shop.slots)) {
    if (def.needs && !s.unlocked[def.needs]) continue;
    for (const o of def.options) if (!o.start && !(s.owned[slot] || []).includes(o.id) && s.funds >= o.price) all.push({ slot, option: o.id, price: o.price });
  }
  all.sort((a, b) => a.price - b.price);
  return all[0] ? { slot: all[0].slot, option: all[0].option } : null;
}

const pick = (v, s) => (typeof v === 'function' ? v(s) : v);

/** 걸어 둔 일이 모두 끝날 때까지 기다린다. 정해진 시간만 기다리면 PC가 바쁠 때 덜 끝난 채로 본다. */
async function until(done, what) {
  const end = Date.now() + 20000;
  while (!done()) {
    assert.ok(Date.now() < end, `끝나지 않음: ${what}`);
    await new Promise((r) => setTimeout(r, 2));
  }
}

/**
 * 엔진만으로 한 걸음 나아간다. p는 방침이다.
 * answers: right | wrongFirst | wrong, fit: false면 안 맞는 메뉴와 홍보, seat, mode(값이나 함수),
 * taste: 'last' 또는 { 차례 id: 보기 번호 }, wtaste: { 빈칸: 원래 보기 번호 }, skipSay, secondFirst, skipWriting,
 * buy: false | (s) => { slot, option } | 기본(가장 싼 것 하나), ctx: (다음 날) => 바깥 날 정보
 */
function stepOnce(s, p) {
  const d = E.dayOf(s);
  switch (s.phase) {
    case 'open': {
      const fit = p.fit !== false;
      const want = fit ? [d.fit.menu, d.offer.menu.find((m) => m !== d.fit.menu)] : d.offer.menu.filter((m) => m !== d.fit.menu).slice(0, 2);
      for (const m of s.choices.menu) if (!want.includes(m)) return act(s, { type: 'setChoice', group: 'menu', id: m });
      for (const m of want) if (!s.choices.menu.includes(m)) return act(s, { type: 'setChoice', group: 'menu', id: m });
      const promo = fit ? d.fit.promo : d.offer.promos.find((x) => x !== d.fit.promo);
      if (s.choices.promo !== promo) return act(s, { type: 'setChoice', group: 'promo', id: promo });
      const seat = pick(p.seat, s) || 'study';
      if (s.choices.seat !== seat) return act(s, { type: 'setChoice', group: 'seat', id: seat });
      const mode = pick(p.mode, s) || 'speak';
      if (s.choices.mode !== mode) return act(s, { type: 'setChoice', group: 'mode', id: mode });
      return act(s, { type: 'openShop' });
    }
    case 'hall':
      return act(s, { type: 'advanceHall' });
    case 'arrival':
      return act(s, { type: 'greet', conv: p.secondFirst ? s.arrival.convs.at(-1) : s.arrival.convs[0] });
    case 'counter':
    case 'afterhours': {
      const cur = s.current;
      if (cur.finished) return act(s, { type: 'leaveCounter' });
      if (cur.say) return act(s, { type: p.skipSay ? 'skipSay' : 'said' });
      const step = E.stepById(cur.steps[cur.i]);
      const answers = p.answers || 'right';
      const wrong = answers === 'wrong' || (answers === 'wrongFirst' && cur.attempt === 0);
      const a = { type: 'answer', step: step.id, attempt: cur.attempt, ms: p.ms ?? 4000 };
      if (step.type === 'taste') a.choice = tastePick(p, step.id, step.options.length);
      else if (step.type === 'pick') a.choice = step.options.findIndex((o) => (wrong ? !o.ok : o.ok));
      else a.chunks = wrong ? wrongChunks(step) : [...step.answers[0]];
      return act(s, a);
    }
    case 'reviews':
    case 'grant':
    case 'ledger':
      return act(s, { type: 'next' });
    case 'writing': {
      const w = s.today.writing;
      if (p.skipWriting && !w.skipped) return act(s, { type: 'skipWriting' });
      const defs = C.writing[w.task].blanks;
      const key = Object.keys(defs).find((k) => !w.blanks[k].done);
      if (!key) return act(s, { type: 'finishWriting' });
      const def = defs[key];
      if (def.taste) {
        const opts = E.blankOptions(def, s);
        const want = p.wtaste?.[key];
        const o = want != null ? opts.find((x) => x.i === want) : p.taste === 'last' ? opts.at(-1) : opts[0];
        assert.ok(o, `${w.task}.${key} 보기 ${want}가 지금 보이지 않음`);
        return act(s, { type: 'writeBlank', blank: key, attempt: 0, choice: o.i });
      }
      const st = w.blanks[key];
      const answers = p.answers || 'right';
      const wrong = answers === 'wrong' || (answers === 'wrongFirst' && st.attempt === 0);
      return act(s, { type: 'writeBlank', blank: key, attempt: st.attempt, chunks: wrong ? wrongChunks(def) : [...def.answers[0]] });
    }
    case 'shop': {
      if (p.buy !== false && !s.log.some((e) => e.day === s.day && e.t === 'buy')) {
        const target = typeof p.buy === 'function' ? p.buy(s) : cheapest(s);
        const slot = target && C.shop.slots[target.slot];
        const opt = slot?.options.find((o) => o.id === target.option);
        if (opt && !(s.owned[target.slot] || []).includes(opt.id) && s.funds >= opt.price) return act(s, { type: 'buy', ...target });
      }
      return act(s, { type: 'endDay', ctx: p.ctx ? p.ctx(s.day + 1) : null });
    }
    default:
      throw new Error(`알 수 없는 차례 ${s.phase}`);
  }
}

/** until(s)가 참이 될 때까지 나아간다. p.before(s)가 상태를 돌려주면 그 걸음은 그것으로 대신한다. */
function drive(s, p = {}, until = (x) => x.phase === 'week', limit = 4000) {
  for (let i = 0; i < limit; i++) {
    assert.ok(s.funds >= 0, '돈이 마이너스가 되면 안 됨');
    p.visit?.(s);
    if (until(s)) return s;
    const b = p.before?.(s);
    s = b || stepOnce(s, p);
  }
  return assert.fail(`${limit}걸음 안에 끝나지 않음: ${s.day}일째 ${s.phase}`);
}

const atStep = (conv, stepId) => (x) => isTalk(x) && x.current.conv === conv && stepNow(x) === stepId && x.current.attempt === 0 && !x.current.say;
const firstStep = (conv) => C.convs[conv].steps.find((st) => !st.if).id;
const stepWith = (conv, trailKey) => C.convs[conv].steps.find((st) => Array.isArray(st.line) && st.line.some((v) => v.if && trailKey in v.if)).id;
const fallbackLine = (stepId) => {
  const st = E.stepById(stepId);
  return Array.isArray(st.line) ? st.line.at(-1).ko : st.line.ko;
};
const lineAt = (p, conv, stepId, seed = 'carry') => view(drive(E.newGame({ seed }), p, atStep(conv, stepId))).counter.line.ko;
const eraseOn = (day, who) => (s) => (s.day === day && s.phase === 'open' && s.memory[who] ? act(s, { type: 'eraseMemory', who }) : null);

/* ------------------------------------------------------------------ 내용 */

test('내용: 엔진 약속(차례 꼴, 보기 셋, 정답 하나, 덩어리, 날마다 핵심 손님 수, 꾸미기 값)을 모두 지킨다', () => {
  assert.deepEqual(validateContent(), []);
});

test('내용: 내용과 화면 글 어디에도 가운뎃점과 줄표가 없다', () => {
  const ARGS = { dayN: [3], takeOut: [C.menu.yuja], bonusCame: [C.people.minjae], visits: [1] };
  const texts = [...allStrings(C), ...allStrings(UI, 'UI')];
  for (const [k, f] of Object.entries(UI)) {
    if (typeof f !== 'function') continue;
    assert.ok(ARGS[k], `UI.${k}의 시험 인자를 ARGS에 더해야 함`);
    texts.push(...allStrings(f(...ARGS[k]), `UI.${k}`));
  }
  assert.deepEqual(texts.filter(([, t]) => FORBIDDEN_MARKS.test(t)), []);
  for (const mark of ['·', '—', '–', 'ㆍ', '・', 'é']) assert.ok(FORBIDDEN_MARKS.test(`a${mark}b`), mark);
});

test('내용: 가게에 붙일 글은 제목을 첫 줄에 되풀이하지 않는다', () => {
  for (const [id, task] of Object.entries(C.writing)) {
    for (const l of task.lines) assert.notEqual(l.ko.filter((x) => typeof x === 'string').join(''), task.title.ko, id);
  }
});

test('내용: 화면 글과 손님 줄은 세 언어(한국어, 영어 뜻, 몽골어 뜻)가 모두 있어 대화 중에 언어를 바꿔도 비지 않는다', () => {
  const holes = [];
  const walk = (node, path) => {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((x, i) => walk(x, `${path}[${i}]`));
      return;
    }
    if (path === 'content.chip') {
      walk(node.label, `${path}.label`);
      walk(node.desc, `${path}.desc`);
      return;
    }
    if ('en' in node || 'ko' in node) {
      // 한국어 배열(신청서 줄처럼 글 조각과 빈칸)은 빈 조각이 없고, 글이나 빈칸이 하나는 있어야 한다
      const koOk = Array.isArray(node.ko)
        ? node.ko.length > 0 && node.ko.every((x) => (typeof x === 'string' ? x.length > 0 : !!x && typeof x === 'object'))
          && node.ko.some((x) => (typeof x === 'string' ? x.trim() !== '' : !!x?.blank))
        : typeof node.ko === 'string' && node.ko.trim() !== '';
      if (!koOk || typeof node.en !== 'string' || !node.en.trim()) holes.push(path);
      if (typeof node.mn !== 'string' || !node.mn.trim()) holes.push(`${path} (몽골어)`);
    }
    for (const [k, v] of Object.entries(node)) if (k !== 'en' && k !== 'ko' && k !== 'mn') walk(v, `${path}.${k}`);
  };
  walk(C, 'content');
  walk(UI, 'UI');
  // 함수로 만드는 화면 글은 UI의 모든 함수를 견본 인자로 불러 같은 잣대로 본다(qa/mn-batches.mjs의 견본을 품는다).
  // UI에 함수 글을 더하고 여기에 견본을 더하지 않으면 이 시험이 멈춘다.
  const SAMPLES = {
    dayN: [[1], [2], [4], [7]],
    takeOut: [[C.menu.latte], [C.menu.yuja]],
    bonusCame: [[C.people.lin]],
    visits: [[1], [2], [3], [7]],
  };
  const sampleCalls = (ui) => Object.entries(ui).filter(([, f]) => typeof f === 'function').flatMap(([k, f]) => {
    if (!SAMPLES[k]) throw new Error(`UI.${k}의 견본 인자가 없다(이 시험의 SAMPLES에 더한다)`);
    return SAMPLES[k].map((args) => [`UI.${k}(${args.map((a) => (typeof a === 'object' ? a.ko : a)).join(',')})`, f(...args)]);
  });
  for (const [at, value] of sampleCalls(UI)) walk(value, at);
  assert.deepEqual(holes, []);
  // 함수 글이 몽골어 칸을 빠뜨리면 잡히고, 견본 없는 함수를 더하면 멈추는지도 본다
  for (const [at, value] of sampleCalls({ dayN: (n) => ({ en: `Day ${n}`, ko: `${n}일째` }) })) walk(value, at);
  assert.deepEqual(holes, ['UI.dayN(1) (몽골어)', 'UI.dayN(2) (몽골어)', 'UI.dayN(4) (몽골어)', 'UI.dayN(7) (몽골어)']);
  assert.throws(() => sampleCalls({ leftOver: () => ({ en: 'x', ko: 'x', mn: 'x' }) }), /UI\.leftOver의 견본 인자가 없다/);
  assert.equal(UI.visits(2).ko, '대화 두 번');
  assert.equal(tx(UI.next, 'ko'), '다음');
  assert.equal(tx(null, 'ko'), '');
  assert.deepEqual(money(12000, 'ko'), { num: '12,000', unit: '원' });
  assert.deepEqual(money(12000, 'en'), { num: '12,000', unit: ' won' });
  assert.deepEqual(money(12000, 'mn'), { num: '12,000', unit: ' вон' });
});

test('몽골어: 표의 모든 줄이 지금 내용의 한국어와 영어 쌍에 붙고, 한국어나 영어를 고치면 그 줄이 빠진 것으로 잡힌다', () => {
  assert.deepEqual(MN_COVERAGE, { missing: [], unused: [] });
  assert.equal(new Set(MN_ROWS.map(([ko, en]) => `${ko}\u0000${en}`)).size, MN_ROWS.length, '같은 쌍이 두 번 있으면 안 됨');
  // 한 줄의 한국어를 바꾸면 그 마디는 몽골어 없이 남고, 표의 옛 줄은 쓰이지 않은 줄로 잡힌다
  const changed = { a: { ko: '안녕하세요?', en: 'Hello?' }, b: { ko: ['이름: ', { blank: 'name' }], en: 'Name: ___' } };
  const rows = [['안녕하세요.', 'Hello?', 'Сайн байна уу?'], ['이름: {name}', 'Name: ___', 'Нэр: ___']];
  assert.deepEqual(attachMn(changed, rows), { missing: ['content.a'], unused: ['안녕하세요. / Hello?'] });
  assert.equal(changed.b.mn, 'Нэр: ___');
});

test('몽골어: 화면 언어가 몽골어면 뜻도 몽골어로, 영어와 한국어 화면은 지금처럼 영어 뜻을 편다', () => {
  assert.deepEqual(LANGS, ['en', 'mn', 'ko']);
  const line = C.people.minjae.arrive;
  assert.deepEqual(meaning(line, 'mn'), { text: line.mn, lang: 'mn' });
  assert.deepEqual(meaning(line, 'en'), { text: line.en, lang: 'en' });
  assert.deepEqual(meaning(line, 'ko'), { text: line.en, lang: 'en' }, '한국어 화면의 「뜻 보기」는 영어 뜻이다');
  assert.deepEqual(meaning({ ko: '새 줄', en: 'New line' }, 'mn'), { text: 'New line', lang: 'en' }, '몽골어가 아직 없는 줄은 영어 뜻으로 비지 않는다');
  assert.deepEqual(['en', 'mn', 'ko'].map(meanLang), ['en', 'mn', 'en']);
  assert.equal(tx(UI.next, 'mn'), 'Дараах');
  assert.equal(tx({ ko: '가', en: 'A' }, 'mn'), 'A', '몽골어가 없는 화면 글은 영어로');
  // 서수: 1, 4, 9로 끝나는 수와 40, 90은 「дэх」, 나머지는 「дахь」
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map((n) => tx(UI.dayN(n), 'mn')), ['1 дэх өдөр', '2 дахь өдөр', '3 дахь өдөр', '4 дэх өдөр', '5 дахь өдөр', '6 дахь өдөр', '7 дахь өдөр']);
});

test('몽골어: 한 주를 지나는 동안 화면에 나오는 한국어 줄, 이름, 쓰기 줄은 모두 몽골어 뜻을 가진다', () => {
  const holes = new Set();
  const walk = (node, path) => {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((x, i) => walk(x, `${path}[${i}]`));
      return;
    }
    const meaningful = (typeof node.ko === 'string' || Array.isArray(node.segs)) && typeof node.en === 'string';
    if (meaningful && !(typeof node.mn === 'string' && node.mn.trim())) holes.add(`${path}: ${node.ko ?? node.en}`);
    for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
  };
  const look = (s) => {
    walk(view(s), `${s.day}일째 ${s.phase}`);
    walk(notebook(s), `${s.day}일째 수첩`);
  };
  for (const [p, seed] of [[RIGHT, 'mn1'], [{ answers: 'wrong', fit: false, mode: 'tap', secondFirst: true }, 'mn2'], [{ answers: 'wrongFirst', skipSay: true, skipWriting: true }, 'mn3']]) {
    look(drive(E.newGame({ seed }), { ...p, visit: look }));
  }
  assert.deepEqual([...holes], []);
});

test('내용: 드라마 인물 다섯(태오, 하린, 문 교수, 지호, 정 실장)과 두 번 이상 오는 단골 여섯 이상이 카운터에 오고, 서하는 가게 선배로 정보 카드와 한 주 정리에서 말한다', () => {
  const drama = ['taeo', 'harin', 'moon', 'seoha', 'jiho', 'jung'];
  for (const id of drama) assert.equal(C.people[id]?.drama, true, id);
  const days = {};
  const add = (conv, n) => (days[C.convs[conv].who] ||= new Set()).add(n);
  for (const d of C.days) {
    for (const v of d.visits) for (const conv of typeof v === 'string' ? [v] : v.pair) add(conv, d.n);
    if (d.afterHours) add(d.afterHours, d.n);
  }
  const regulars = Object.keys(C.people).filter((id) => !C.people[id].drama && days[id]);
  assert.ok(regulars.length >= 6, `단골 ${regulars.length}명`);
  for (const id of regulars) assert.ok(days[id].size >= 2, `${id}는 두 날 이상 와야 단골`);
  for (const id of drama.filter((x) => x !== 'seoha')) assert.ok(days[id]?.size >= 1, `${id}가 카운터에 오지 않음`);
  assert.ok(C.days.some((d) => d.info.some((c) => c.from === 'seoha')), '서하의 정보 카드');
  assert.ok(C.week.seoha?.ko, '한 주 정리의 서하 한 줄');
  assert.equal(C.days.length, E.LAST_DAY);
});

test('내용: 칩 설명, 두 손님 단서, 첫 코치 줄에 그 대화의 정답 덩어리가 없다(답은 두 번째 틀림의 모범에서만)', () => {
  const leaks = [];
  const texts = (t) => (t ? [t.ko, t.en].filter(Boolean) : []);
  const allKeys = [];
  const coachOf = (st) => [st.coachMiss, ...(st.options || []).map((o) => o.coach), ...(st.misses || []).map((m) => m.coach)];
  for (const [id, conv] of Object.entries(C.convs)) {
    const keys = conv.steps.flatMap((st) => st.key || []);
    allKeys.push(...keys);
    for (const t of [conv.pairHint, ...conv.steps.flatMap(coachOf)]) for (const x of texts(t)) for (const k of keys) if (x.includes(k)) leaks.push(`${id}: 「${k}」`);
  }
  for (const r of C.returnSteps) {
    const keys = [...r.step.key, ...C.convs[r.host].steps.flatMap((st) => st.key || [])];
    for (const t of coachOf(r.step)) for (const x of texts(t)) for (const k of keys) if (x.includes(k)) leaks.push(`${r.step.id}: 「${k}」`);
  }
  for (const k of allKeys) for (const x of texts(C.chip.desc)) if (x.includes(k)) leaks.push(`칩: 「${k}」`);
  assert.deepEqual(leaks, []);
});

test('내용: 과제 문장이 정답만 가진 꼴을 미리 보여 주지 않는다(「꽂아 드리겠다고」가 「꽂아 드릴게요」를 알려 주던 일)', () => {
  // 받침을 뺀 두 글자 묶음으로 견준다. 「드릴게요」와 「드리겠다고」가 같은 「드리」로 잡힌다.
  const bare = (ch) => {
    const c = ch.charCodeAt(0) - 0xac00;
    return String.fromCharCode(0xac00 + c - (c % 28));
  };
  const grams = (texts) => {
    const out = new Set();
    for (const text of texts) {
      for (const w of String(text).split(/[^가-힣]+/)) {
        for (let i = 0; i + 1 < w.length; i += 1) out.add(bare(w[i]) + bare(w[i + 1]));
      }
    }
    return out;
  };
  const steps = [...Object.values(C.convs).flatMap((c) => c.steps), ...C.returnSteps.map((r) => r.step)]
    .filter((st) => st.task && st.key && (st.type === 'pick' || st.type === 'build'));
  assert.ok(steps.length >= 30, `견준 차례 ${steps.length}`);
  const leaks = [];
  for (const st of steps) {
    const wrong = st.type === 'pick'
      ? st.options.filter((o) => !o.ok).map((o) => o.ko)
      : st.chunks.filter((c) => !st.answers.some((a) => a.includes(c)));
    const miss = grams(wrong);
    // 과제 문장도 「~해요」로 끝나므로 「요」로 끝나는 묶음은 뺀다
    const tells = [...grams(st.key)].filter((g) => !miss.has(g) && !g.endsWith('요'));
    const seen = grams([st.task.ko]);
    const hit = tells.filter((g) => seen.has(g) && !CHECKED_TELLS[`${st.id}:${g}`]);
    if (hit.length) leaks.push(`${st.id}: ${hit.join(', ')}`);
  }
  assert.deepEqual(leaks, []);
});

// 사람이 읽고 비침이 아니라고 본 묶음과 그 까닭
const CHECKED_TELLS = {
  'd5lin.when:느지': '「언제 오는지」의 묻는 꼴만 같고, 배울 점인 높임 「시」는 과제에 없다',
};

test('내용: 도착 줄은 「○○ 차례예요」 한 틀이라 높임 꼴이 먼저 보이지도, 높일 분을 안 높인 말로 부르지도 않는다', () => {
  for (const [id, p] of Object.entries(C.people)) {
    if (!p.arrive) {
      assert.equal(id, 'seoha', `${id}에게 도착 줄이 없음`);
      continue;
    }
    assert.equal(p.arrive.ko, `${p.ko} 차례예요`, id);
  }
  assert.equal(UI.pairTitle.ko, '두 손님 차례예요');
});

test('내용: 앱이 높일 분 이야기를 할 때 스스로 안 높인 말을 쓰지 않는다(오답으로 가르치는 꼴)', () => {
  const HONORED = ['moon', 'park', 'yoon', 'jung'];
  // 주어를 높일 분으로 두고 안 높인 꼴로 끝나는 말. 주어가 사물이거나(「음료는 유자차예요」) 나를 낮춘 말이면(「뵙고 있어요」) 괜찮다.
  const PLAIN = /((마셔|먹어|봐|받아|일해|기억해|좋아해|(?<!뵙고 )있어|없어|왔어|갔어|봤어|들렀어|마셨어|먹었어|받았어|두었어)(요|도)|(왔|봤|마셨|먹었|받았|두었)나요|마신 건| 와요)/;
  for (const old of ['학생지원팀에서 일해요.', '핫초코를 마셔요.', '열람실 공사 동안 자주 와요.', '문 교수님이 카운터에 왔어요', '학생들이 읽을 책을 카페에 가져다 두었어요.', '자리에 없어도 교수님은 높여요.', '박 주무관님이 마신 건 무엇이었을까요?', '박 주무관님도 들렀어요.']) assert.match(old, PLAIN);
  const bad = [];
  for (const [id, conv] of Object.entries(C.convs)) {
    if (!HONORED.includes(conv.who)) continue;
    for (const n of conv.remember || []) if (PLAIN.test(n.ko)) bad.push(`${id} 쪽지: ${n.ko}`);
  }
  // 과제, 힌트, 코치, 장면 줄: 높일 분이 주어인 문장만 본다
  const subject = /(교수님|주무관님|선생님|실장님)(이|은|도) /;
  const look = (where, ko) => {
    for (const sentence of String(ko || '').split(/(?<=[.?!])\s*/)) if (subject.test(sentence) && PLAIN.test(sentence)) bad.push(`${where}: ${sentence}`);
  };
  const steps = [...Object.values(C.convs).flatMap((c) => c.steps), ...C.returnSteps.map((r) => r.step)];
  for (const st of steps) {
    for (const k of ['task', 'hint', 'coachMiss']) look(`${st.id}.${k}`, st[k]?.ko);
    for (const o of [...(st.options || []), ...(st.misses || [])]) look(`${st.id}.coach`, o.coach?.ko);
    for (const ln of [].concat(st.line || [])) if (ln.narration) look(`${st.id}.line`, ln.ko);
  }
  // 화면 글 가운데 이름이 들어가는 것은 높일 분을 넣어 그려 본다(5일째 덤 손님이 박 주무관이다)
  assert.ok(C.days.some((d) => HONORED.includes(d.bonus?.who)));
  for (const [k, f] of Object.entries(UI)) {
    if (typeof f === 'function') for (const id of HONORED) look(`UI.${k}(${id})`, f(C.people[id]).ko);
  }
  assert.deepEqual(bad, []);
  // 손님께 하는 일을 앱이 낮춰 부르지 않는다(「손님에게 해 줄 때는 나를 낮추는 말을 써요」처럼 고쳐 줄 말투로 가르치는 꼴)
  assert.deepEqual([...allStrings(C), ...allStrings(UI, 'UI')].filter(([, t]) => /손님에게|해 줄 때/.test(t)), []);
});

test('내용: 과제와 힌트는 틀린 답에만 있는 낱말을 그대로 쓰지 않는다(힌트가 오답으로 이끄는 꼴)', () => {
  // 사람이 읽고 괜찮다고 본 낱말과 그 까닭
  const CHECKED = {
    'd2park.total:일곱': '더할 수를 알려 주는 말',
    'ret.level.taeo:편하게': '손님이 한 말을 옮긴 것',
  };
  const words = (list) => list.join(' ').match(/[가-힣0-9]{2,}/g) || [];
  // 「이름은」처럼 조사가 붙어도 같은 낱말로 본다
  const JOSA = /^(은|는|이|가|을|를|도|만|의|에|에서|와|과|로|으로)?$/;
  const same = (said, w) => said.startsWith(w) && JOSA.test(said.slice(w.length));
  const lures = [];
  for (const st of [...Object.values(C.convs).flatMap((c) => c.steps), ...C.returnSteps.map((r) => r.step)]) {
    if (st.type === 'taste') continue;
    const opts = st.options || [];
    const right = words([...opts.filter((o) => o.ok).map((o) => o.ko), ...(st.answers || []).flat()]);
    const wrong = [...new Set(words([...opts.filter((o) => !o.ok).map((o) => o.ko), ...(st.chunks || [])]))]
      .filter((w) => !right.some((r) => same(r, w) || same(w, r)));
    for (const k of ['task', 'hint', 'coachMiss']) {
      for (const said of words([st[k]?.ko || ''])) for (const w of wrong) if (same(said, w) && !CHECKED[`${st.id}:${w}`]) lures.push(`${st.id}.${k}: ${said}`);
    }
  }
  assert.deepEqual(lures, []);
});

/* ------------------------------------------------------------------ 전이 */

test('새 게임: 1일째 문 열기, 처음 물건만 달려 있고 돈은 3만 원, 저장 꼴 그대로 JSON이 된다', () => {
  const s = E.newGame({ seed: 't' });
  assert.equal(s.day, 1);
  assert.equal(s.phase, 'open');
  assert.equal(s.funds, E.START_FUNDS);
  for (const [slot, def] of Object.entries(C.shop.slots)) {
    const start = def.options.find((o) => o.start).id;
    assert.deepEqual(s.owned[slot], [start]);
    assert.equal(s.decor[slot], start);
  }
  assert.ok(E.isValidState(s));
  assert.ok(E.referencesOk(s));
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
});

test('문 열기: 메뉴는 둘까지, 셋째를 고르면 먼저 고른 것이 빠지고 다시 누르면 뺀다. 가게를 연 뒤에는 선택을 받지 않는다', () => {
  let s = E.newGame({ seed: 't' });
  const d = E.dayOf(s);
  const [a, b, c] = d.offer.menu;
  s = act(s, { type: 'setChoice', group: 'menu', id: a });
  s = act(s, { type: 'setChoice', group: 'menu', id: b });
  s = act(s, { type: 'setChoice', group: 'menu', id: c });
  assert.deepEqual(s.choices.menu, [b, c]);
  s = act(s, { type: 'setChoice', group: 'menu', id: b });
  assert.deepEqual(s.choices.menu, [c]);
  ignored(s, { type: 'setChoice', group: 'menu', id: Object.keys(C.menu).find((m) => !d.offer.menu.includes(m)) });
  ignored(s, { type: 'setChoice', group: 'promo', id: 'nope' });
  ignored(s, { type: 'setChoice', group: 'seat', id: 'roof' });
  ignored(s, { type: 'setChoice', group: 'mode', id: 'sing' });
  ignored(s, { type: 'setChoice', group: 'color', id: 'red' });
  ignored(s, { type: 'openShop' });
  s = act(s, { type: 'setChoice', group: 'menu', id: a });
  s = act(s, { type: 'setChoice', group: 'promo', id: d.offer.promos[0] });
  ignored(s, { type: 'setChoice', group: 'promo', id: d.offer.promos[0] });
  ignored(s, { type: 'openShop' });
  s = act(s, { type: 'setChoice', group: 'seat', id: 'study' });
  assert.equal(s.choices.mode, 'speak');
  ignored(s, { type: 'setChoice', group: 'mode', id: 'speak' });
  assert.equal(view(s).open.ready, true);
  s = act(s, { type: 'openShop' });
  assert.equal(s.phase, 'hall');
  ignored(s, { type: 'setChoice', group: 'menu', id: a });
  ignored(s, { type: 'setChoice', group: 'seat', id: 'group' });
  ignored(s, { type: 'openShop' });
});

test('차례마다 그 차례의 행동만 받고 나머지와 이상한 행동은 같은 상태를 돌려준다', () => {
  const snaps = new Map();
  drive(E.newGame({ seed: 'phases' }), { ...RIGHT, visit: (x) => { if (!snaps.has(x.phase)) snaps.set(x.phase, x); } });
  assert.deepEqual([...snaps.keys()].sort(), [...E.PHASES].sort());
  const always = ['eraseMemory', 'seen', 'restart'];
  const allowed = {
    open: ['setChoice', 'openShop', 'readHelp'],
    hall: ['advanceHall', 'readHelp'],
    arrival: ['greet', 'abandonArrival'],
    counter: ['answer', 'meaning', 'hint', 'idle', 'said', 'skipSay', 'leaveCounter'],
    afterhours: ['answer', 'meaning', 'hint', 'idle', 'said', 'skipSay', 'leaveCounter'],
    reviews: ['next', 'readHelp'],
    writing: ['writeBlank', 'skipWriting', 'finishWriting', 'readHelp'],
    grant: ['next'],
    ledger: ['next'],
    shop: ['buy', 'equip', 'endDay'],
    week: [],
  };
  for (const [phase, s] of snaps) {
    const d = E.dayOf(s);
    const firstConv = typeof d.visits[0] === 'string' ? d.visits[0] : d.visits[0].pair[0];
    const actions = [
      { type: 'setChoice', group: 'menu', id: d.offer.menu[0] }, { type: 'openShop' }, { type: 'readHelp', what: 'meaning' },
      { type: 'advanceHall' }, { type: 'greet', conv: firstConv }, { type: 'abandonArrival' },
      { type: 'answer', step: C.convs[firstConv].steps[0].id, attempt: 0, choice: 0 },
      { type: 'meaning' }, { type: 'hint' }, { type: 'idle' }, { type: 'said' }, { type: 'skipSay' }, { type: 'leaveCounter' },
      { type: 'next' }, { type: 'writeBlank', blank: 'a', attempt: 0, chunks: ['x'] }, { type: 'skipWriting' }, { type: 'finishWriting' },
      { type: 'buy', slot: 'sign', option: 'sign-wood' }, { type: 'equip', slot: 'sign', option: 'sign-chalk' }, { type: 'endDay' },
    ];
    for (const a of actions) if (!allowed[phase].includes(a.type) && !always.includes(a.type)) ignored(s, a);
    for (const odd of [null, undefined, {}, { type: 5 }, { type: 'fly' }]) assert.equal(E.reduce(s, odd), s, `${phase}: ${JSON.stringify(odd)}`);
  }
  // 자기 단계에서는 실제로 상태를 바꾸는 인자를 쓰고, 다른 단계에도 그 인자가 통할 바탕(돈, 가진 물건, 쓰던 글, 대화)을
  // 깔아 둔다. 그래야 다른 단계에서 막히는 까닭이 단계 하나뿐이다.
  const W = snaps.get('writing');
  const wv = view(W).writing;
  const wb = wv.blanks.find((x) => x.key === wv.active);
  const writeOk = wb.taste ? { type: 'writeBlank', blank: wb.key, attempt: wb.attempt, choice: 0 } : { type: 'writeBlank', blank: wb.key, attempt: wb.attempt, chunks: [wb.chunks[0]] };
  const K = snaps.get('counter');
  const kStep = E.stepById(K.current.steps[K.current.i]);
  const answerOk = { type: 'answer', step: kStep.id, attempt: K.current.attempt, ...(kStep.type === 'build' ? { chunks: [kStep.chunks[0]] } : { choice: 0 }) };
  const rich = (x0) => {
    const x = structuredClone(x0);
    x.funds = 1e6;
    x.owned.sign = ['sign-chalk', 'sign-brass'];
    x.decor.sign = 'sign-chalk';
    return x;
  };
  const strict = [
    [writeOk, (x) => { x.today.writing = structuredClone(W.today.writing); }],
    [answerOk, (x) => { x.current = structuredClone(K.current); }],
    [{ type: 'buy', slot: 'sign', option: 'sign-wood' }, () => {}],
    [{ type: 'equip', slot: 'sign', option: 'sign-brass' }, () => {}],
  ];
  for (const [a, setup] of strict) {
    const home = Object.keys(allowed).find((ph) => allowed[ph].includes(a.type));
    const base = rich(snaps.get(home));
    setup(base);
    assert.notEqual(E.reduce(base, a), base, `${home}에서는 ${a.type}이 상태를 바꿔야 함`);
    for (const [phase, x0] of snaps) {
      if (allowed[phase].includes(a.type)) continue;
      const x = rich(x0);
      setup(x);
      ignored(x, a);
    }
  }
  assert.equal(E.reduce(null, { type: 'openShop' }), null);
});

test('문 열기 선택이 붐빔과 수입을 정한다: 맞는 메뉴, 맞는 홍보, 둘 다면 덤 단골', () => {
  const d = C.days[0];
  const open = (menu, promo, content = C) => {
    let s = E.newGame({ seed: 'fit', content });
    for (const m of menu) s = act(s, { type: 'setChoice', group: 'menu', id: m }, content);
    s = act(s, { type: 'setChoice', group: 'promo', id: promo }, content);
    s = act(s, { type: 'setChoice', group: 'seat', id: 'study' }, content);
    return act(s, { type: 'openShop' }, content);
  };
  const others = d.offer.menu.filter((m) => m !== d.fit.menu);
  const otherPromo = d.offer.promos.find((p) => p !== d.fit.promo);
  const rows = [
    open([others[0], others[1]], otherPromo),
    open([d.fit.menu, others[0]], otherPromo),
    open([others[0], others[1]], d.fit.promo),
    open([d.fit.menu, others[0]], d.fit.promo),
  ].map((s) => s.today);
  assert.deepEqual(rows.map((t) => t.crowd), [1, 2, 2, 3]);
  assert.deepEqual(rows.map((t) => t.guests), [8, 14, 14, 20]);
  assert.deepEqual(rows.map((t) => t.bonus), [false, false, false, true]);
  assert.deepEqual(rows.map((t) => t.silhouettes.length), [3, 6, 6, 9]);
  assert.equal(new Set(rows[3].silhouettes).size, 9);
  assert.equal(rows[0].income, 8 * E.GUEST_PRICE);
  assert.equal(rows[3].income, 20 * E.GUEST_PRICE + E.FULL_FIT_BONUS);
  // 덤 단골은 둘 다 맞은 날 홀 첫 박자에 한 줄 남긴다
  const both = open([d.fit.menu, others[0]], d.fit.promo);
  assert.equal(view(both).hall.bonus.id, d.bonus.who);
  assert.equal(view(both).hall.lines.at(-1).who.id, d.bonus.who);
  assert.equal(view(open([others[0], others[1]], otherPromo)).hall.bonus, null);
  // 그날 못 만드는 음료는 맞는 메뉴로 치지 않는다
  const K = structuredClone(C);
  K.days[0].unavailable = [K.days[0].fit.menu];
  assert.equal(open([d.fit.menu, others[0]], d.fit.promo, K).today.menuFit, false);
});

test('홀: 고른 메뉴가 그날 들린 말을 바꾼다(5일째 딸기라테를 고르면 「오늘은 안 된대」, 안 고르면 그 말이 없다)', () => {
  const s5 = drive(E.newGame({ seed: 'straw' }), RIGHT, (x) => x.day === 5 && x.phase === 'open');
  const openWith = (menu) => {
    let s = s5;
    for (const id of menu) s = act(s, { type: 'setChoice', group: 'menu', id });
    s = act(s, { type: 'setChoice', group: 'promo', id: 'indoor' });
    return act(s, { type: 'openShop' });
  };
  const straw = '딸기라테는 오늘 안 된대.';
  const withStraw = openWith(['strawberry', 'ginger']);
  assert.equal(withStraw.today.menuFit, true);
  assert.equal(view(withStraw).hall.lines[0].line.ko, straw);
  const without = openWith(['ginger', 'icetea']);
  assert.equal(without.today.menuFit, true);
  assert.ok(view(without).hall.lines.length > 0);
  assert.ok(view(without).hall.lines.every((l) => l.line.ko !== straw), '딸기라테를 안 골랐는데 그 말이 들림');
  assert.equal(view(without).hall.lines[0].line.ko, '생강차 마시니까 목이 좀 낫네.');
});

/* ------------------------------------------------------------------ 카운터 */

test('틀림의 사다리: 되묻기와 코치, 두 번째에 모범, 세 번째는 손님이 넘어가고 그 표현은 다시 올 줄에 든다', () => {
  let s = drive(E.newGame({ seed: 'ladder' }), RIGHT, atStep('d1minjae', 'd1minjae.order'));
  const step = E.stepById('d1minjae.order');
  const wrong = step.options.findIndex((o) => !o.ok);
  const funds = s.funds;
  s = act(s, { type: 'answer', step: step.id, attempt: 0, choice: wrong, ms: 3000 });
  let c = view(s).counter;
  assert.equal(s.current.attempt, 1);
  assert.equal(c.react.ko, step.options[wrong].react.ko);
  assert.deepEqual(c.coach, step.options[wrong].coach);
  assert.equal(c.step.model, null);
  ignored(s, { type: 'answer', step: step.id, attempt: 0, choice: wrong }); // 늦게 온 같은 답
  ignored(s, { type: 'answer', step: 'd1moon.here', attempt: 1, choice: 0 }); // 다른 차례 id
  ignored(s, { type: 'answer', step: step.id, attempt: 1, choice: 9 }); // 없는 보기
  s = act(s, { type: 'answer', step: step.id, attempt: 1, choice: wrong }); // 같은 오답을 다시 눌러도 단이 오른다
  c = view(s).counter;
  assert.equal(s.current.model, true);
  assert.equal(c.step.model.index, step.options.findIndex((o) => o.ok));
  assert.equal(s.log.at(-1).what, 'model');
  s = act(s, { type: 'answer', step: step.id, attempt: 2, choice: wrong });
  assert.equal(s.current.i, 1);
  assert.deepEqual(s.current.results[0], { step: step.id, outcome: 'movedOn', helped: true, options: 3 });
  assert.deepEqual(s.returnQueue, [{ family: 'confirm', fromDay: 1, fromWho: 'minjae', why: 'movedOn', step: step.id }]);
  assert.equal(view(s).counter.lead.ko, step.moveOn.ko);
  assert.equal(s.practice.confirm.movedOn, 1);
  assert.equal(s.funds, funds, '틀려도 돈은 그대로');
  s = drive(s, RIGHT, (x) => x.current?.finished);
  assert.equal(s.current.chrome, false, '넘어간 차례가 있으면 크롬 칩은 없다');
});

test('맞힌 결과를 첫 시도 혼자, 되묻기 뒤, 모범 뒤로 나눠 적고 도움 받은 것도 적는다', () => {
  const at = drive(E.newGame({ seed: 'outcome' }), RIGHT, atStep('d1minjae', 'd1minjae.order'));
  const step = E.stepById('d1minjae.order');
  const ok = step.options.findIndex((o) => o.ok);
  const bad = step.options.findIndex((o) => !o.ok);
  const solve = (s, wrongs) => {
    for (let i = 0; i < wrongs; i++) s = act(s, { type: 'answer', step: step.id, attempt: i, choice: bad });
    return act(s, { type: 'answer', step: step.id, attempt: wrongs, choice: ok });
  };
  assert.equal(solve(at, 0).current.results[0].outcome, 'solo');
  assert.equal(solve(at, 1).current.results[0].outcome, 'reask');
  assert.equal(solve(at, 2).current.results[0].outcome, 'model');
  const helped = solve(act(at, { type: 'meaning' }), 0);
  assert.deepEqual(helped.current.results[0], { step: step.id, outcome: 'solo', helped: true, options: 3 });
  assert.equal(helped.practice.confirm.helped, 1);
  assert.equal(helped.practice.confirm.solo, 1);
  // 뜻과 힌트는 한 번씩만 연다
  const m = act(at, { type: 'meaning' });
  ignored(m, { type: 'meaning' });
  const h = act(m, { type: 'hint' });
  ignored(h, { type: 'hint' });
  assert.equal(view(h).counter.hint, step.hint);
});

test('덩어리 붙이기: 없는 덩어리, 겹친 덩어리, 빈 답은 받지 않고 오답 덩어리에 맞는 반응을 고른다', () => {
  let s = drive(E.newGame({ seed: 'build' }), { ...RIGHT, mode: 'tap' }, atStep('d1moon', 'd1moon.ready'));
  const step = E.stepById('d1moon.ready');
  ignored(s, { type: 'answer', step: step.id, attempt: 0, chunks: [] });
  ignored(s, { type: 'answer', step: step.id, attempt: 0, chunks: ['라테', '없는 덩어리'] });
  ignored(s, { type: 'answer', step: step.id, attempt: 0, chunks: ['라테', '라테'] });
  ignored(s, { type: 'answer', step: step.id, attempt: 0, choice: 0 });
  s = act(s, { type: 'answer', step: step.id, attempt: 0, chunks: ['주문하신', '라테', '나오셨습니다'] });
  assert.equal(view(s).counter.react.ko, step.misses.find((m) => m.has === '나오셨습니다').react.ko);
  s = act(s, { type: 'answer', step: step.id, attempt: 1, chunks: ['라테', '주문하신', '나왔습니다'] });
  assert.equal(view(s).counter.react.ko, (step.reask || C.defaultReask).ko, '오답 덩어리가 없으면 기본 되묻기');
  assert.deepEqual(view(s).counter.step.model.chunks, step.answers[0]);
  s = act(s, { type: 'answer', step: step.id, attempt: 2, chunks: ['라테', '나왔습니다'] });
  assert.equal(s.current.results.at(-1).outcome, 'model', '정답이 여럿이면 어느 것이든 맞다');
});

test('말하기: 소리 내는 날은 「말했어요」나 넘기기로 적고, 눌러서 만드는 날은 「못 함」으로 적는다', () => {
  const step = E.stepById('d1moon.ready');
  const right = { type: 'answer', step: step.id, attempt: 0, chunks: [...step.answers[0]] };
  let s = drive(E.newGame({ seed: 'say' }), RIGHT, atStep('d1moon', step.id));
  s = act(s, right);
  assert.equal(s.current.say, true);
  assert.equal(view(s).counter.say.line.ko, step.model.ko);
  for (const a of [right, { type: 'idle' }, { type: 'meaning' }, { type: 'hint' }, { type: 'leaveCounter' }]) ignored(s, a);
  const said = act(s, { type: 'said' });
  assert.deepEqual(said.log.find((e) => e.t === 'spoke'), { seq: said.log.find((e) => e.t === 'spoke').seq, day: 1, t: 'spoke', step: step.id, how: 'self' });
  assert.equal(said.current.finished, true);
  const skipped = act(s, { type: 'skipSay' });
  assert.equal(skipped.log.find((e) => e.t === 'spoke').how, 'skip');
  let t = drive(E.newGame({ seed: 'say' }), { ...RIGHT, mode: 'tap' }, atStep('d1moon', step.id));
  t = act(t, right);
  assert.equal(t.current.say, false);
  assert.equal(t.log.find((e) => e.t === 'spoke').how, 'unable');
  assert.equal(t.current.finished, true);
  ignored(t, { type: 'said' });
});

test('기다림: 「천천히 하세요」는 차례마다 한 번이고 도움 한 칸을 열며, 마감 뒤 친구에게는 「천천히 해.」', () => {
  const at = drive(E.newGame({ seed: 'idle' }), RIGHT, atStep('d1minjae', 'd1minjae.order'));
  let s = act(at, { type: 'idle' });
  assert.equal(view(s).counter.react.ko, '천천히 하세요.');
  assert.equal(s.current.meaning, true);
  ignored(s, { type: 'idle' });
  const withMeaning = act(act(at, { type: 'meaning' }), { type: 'idle' });
  assert.equal(withMeaning.current.hint, true);
  const step = E.stepById('d1minjae.order');
  const afterMiss = act(act(at, { type: 'answer', step: step.id, attempt: 0, choice: step.options.findIndex((o) => !o.ok) }), { type: 'idle' });
  assert.notEqual(view(afterMiss).counter.react.ko, '천천히 하세요.', '손님 반응을 덮지 않는다');
  s = drive(s, RIGHT, (x) => stepNow(x) === 'd1minjae.seat');
  assert.equal(s.current.idle, false);
  s = act(s, { type: 'idle' });
  assert.equal(s.current.idle, true);
  let a = drive(E.newGame({ seed: 'idle' }), RIGHT, (x) => x.phase === 'afterhours' && stepNow(x) && !x.current.say);
  a = act(a, { type: 'idle' });
  assert.equal(view(a).counter.react.ko, '천천히 해.');
  assert.equal(view(a).counter.setting, 'after');
});

test('평소 대답 시간: 최근 여덟 번 가운데값의 1.5배를 8~25초로, 60초 넘는 답은 빼고, 기록이 없으면 12초', () => {
  const w = (xs) => E.usualWaitMs({ answerMs: xs });
  assert.equal(w([]), 12000);
  assert.equal(w([2000]), 8000);
  assert.equal(w([10000, 10000, 10000]), 15000);
  assert.equal(w([6000, 8000]), 10500);
  assert.equal(w([30000]), 25000);
  assert.equal(w([70000, 10000]), 15000);
  const at = drive(E.newGame({ seed: 'ms' }), RIGHT, atStep('d1minjae', 'd1minjae.order'));
  const step = E.stepById('d1minjae.order');
  const bad = step.options.findIndex((o) => !o.ok);
  assert.deepEqual(act(at, { type: 'answer', step: step.id, attempt: 0, choice: bad, ms: 70000 }).answerMs, at.answerMs);
  assert.deepEqual(act(at, { type: 'answer', step: step.id, attempt: 0, choice: bad, ms: 5000 }).answerMs, [...at.answerMs, 5000]);
  const many = drive(E.newGame({ seed: 'ms' }), RIGHT, (x) => x.day === 3);
  assert.equal(many.answerMs.length, 8);
});

test('두 손님: 먼저 맞을 사람을 고르면 다른 사람은 기다리고, 그 사람 대화는 사과로 시작하며 둘 다 기억한다', () => {
  const base = drive(E.newGame({ seed: 'pair' }), RIGHT, (x) => x.day === 3 && x.phase === 'arrival');
  const v = view(base).arrival;
  assert.equal(v.pair, true);
  assert.deepEqual(v.guests.map((g) => g.conv), ['d3sua', 'd3lin']);
  for (const g of v.guests) assert.ok(g.hint.ko && g.hint.en);
  ignored(base, { type: 'greet', conv: 'd3jung' });
  for (const [first, second] of [['d3sua', 'd3lin'], ['d3lin', 'd3sua']]) {
    let s = act(base, { type: 'greet', conv: first });
    assert.ok(!s.current.steps.some((id) => id.endsWith('.sorry')), '먼저 맞은 손님은 사과 차례가 없다');
    assert.equal(s.log.at(-2).t, 'pairOrder');
    s = drive(s, RIGHT, (x) => x.phase === 'arrival');
    assert.deepEqual(s.arrival, { convs: [second], pair: false, waiting: true });
    assert.equal(view(s).arrival.guests[0].hint, null);
    s = act(s, { type: 'greet', conv: second });
    assert.equal(s.current.steps[0], `${second}.sorry`);
    s = drive(s, RIGHT, (x) => x.current?.finished);
    const a = C.convs[first].who;
    const b = C.convs[second].who;
    assert.ok(s.memory[a].notes.includes(`${a}.firstnote`));
    assert.ok(s.memory[b].notes.includes(`${b}.waitnote`));
  }
});

test('맞이하지 않음: 기다리던 손님은 시도 기록 없이 돌아가고 주문 값은 그날 들어오지 않으며 남은 손님은 그대로 온다', () => {
  let s = drive(E.newGame({ seed: 'abandon' }), RIGHT, (x) => x.phase === 'arrival');
  const income = s.today.income;
  s = act(s, { type: 'abandonArrival' });
  assert.equal(s.phase, 'hall');
  assert.deepEqual(s.today.abandoned, ['d1minjae']);
  assert.equal(s.today.income, income);
  assert.deepEqual(s.returnQueue, [{ family: 'confirm', fromDay: 1, fromWho: 'minjae', why: 'abandoned' }]);
  assert.equal(s.memory.minjae, undefined);
  assert.ok(!s.log.some((e) => e.t === 'answer'));
  ignored(s, { type: 'abandonArrival' });
  s = act(s, { type: 'advanceHall' });
  assert.deepEqual(s.arrival.convs, ['d1moon']);
  let p = drive(E.newGame({ seed: 'abandon' }), RIGHT, (x) => x.day === 3 && x.phase === 'arrival');
  p = act(p, { type: 'abandonArrival' });
  assert.deepEqual(p.today.abandoned, ['d3sua', 'd3lin']);
  assert.ok(!p.trail['sua.first'] && !p.trail['lin.first'], '돌아간 손님은 흔적을 남기지 않는다');
  // 그날 장부까지 가면 돌아간 손님의 주문 값만 빠진다
  const paidOn1 = (x) => x.log.find((e) => e.t === 'paid' && e.day === 1)?.amount;
  const normal = drive(E.newGame({ seed: 'abandon' }), RIGHT, (x) => x.day === 2);
  const skipped = drive(act(drive(E.newGame({ seed: 'abandon' }), RIGHT, (x) => x.phase === 'arrival'), { type: 'abandonArrival' }), RIGHT, (x) => x.day === 2);
  assert.ok(Number.isFinite(paidOn1(normal)) && Number.isFinite(paidOn1(skipped)));
  assert.equal(paidOn1(normal) - paidOn1(skipped), C.convs.d1minjae.order);
});

test('다시 올 말: 먼저 넘어간 것부터, 다른 날 다른 손님 대화의 마지막 차례 앞에 하나만 끼운다', () => {
  const d2 = drive(E.newGame({ seed: 'ret' }), { answers: 'wrong' }, (x) => x.day === 2 && x.phase === 'open');
  assert.deepEqual(d2.returnQueue.map((r) => [r.family, r.fromWho, r.fromDay]), [['confirm', 'minjae', 1], ['honorverb', 'moon', 1], ['serve', 'moon', 1]]);
  let s = drive(d2, RIGHT, (x) => isTalk(x) && x.current.conv === 'd2erden');
  assert.equal(s.current.inserted, 'ret.serve.erden2');
  assert.equal(s.current.steps.indexOf('ret.serve.erden2'), s.current.steps.length - 2);
  assert.deepEqual(s.returnQueue.map((r) => r.family), ['confirm', 'honorverb']);
  s = drive(s, RIGHT, (x) => isTalk(x) && x.current.conv === 'd2park');
  assert.equal(s.current.inserted, 'ret.honor.park');
  s = drive(s, RIGHT, (x) => isTalk(x) && x.current.conv === 'd2yoon');
  assert.equal(s.current.inserted, null, '이 대화에 맞는 다시 올 말이 없으면 끼우지 않는다');
  assert.deepEqual(s.usedReturns, ['ret.serve.erden2', 'ret.honor.park']);
  // 같은 사람에게서 넘어간 것, 같은 날 넘어간 것은 끼우지 않는다
  for (const r of [{ family: 'serve', fromDay: 1, fromWho: 'erden', why: 'movedOn' }, { family: 'serve', fromDay: 2, fromWho: 'moon', why: 'movedOn' }]) {
    const x = structuredClone(d2);
    x.returnQueue = [r];
    const t = drive(x, RIGHT, (y) => isTalk(y) && y.current.conv === 'd2erden');
    assert.equal(t.current.inserted, null, JSON.stringify(r));
    assert.deepEqual(t.returnQueue, [r]);
  }
});

/* ------------------------------------------------------------------ 7일 전체 */

test('7일: 모두 맞히면 열한 차례를 다 지나 한 주를 마치고 테라스가 열린다', () => {
  const income = {};
  const views = [];
  const s = drive(E.newGame({ seed: 'week' }), {
    ...RIGHT,
    visit: (x) => {
      if (x.phase === 'ledger') income[x.day] = x.today.income;
      const v = view(x);
      views.push(v);
      assert.ok(v[{ arrival: 'arrival', afterhours: 'counter' }[x.phase] || x.phase], `${x.phase} 화면 값`);
    },
  });
  assert.equal(s.phase, 'week');
  assert.equal(s.day, 7);
  assert.equal(s.unlocked.terrace, true);
  assert.deepEqual(new Set(views.map((v) => v.phase)), new Set(E.PHASES));
  for (const v of views) JSON.stringify(v);
  // 카운터 화면 값은 두 언어를 함께 넘긴다(언어 고르기는 화면이 한다)
  for (const v of views.filter((x) => x.counter && !x.counter.finished)) {
    assert.ok(v.counter.line.ko && v.counter.line.en);
    assert.ok(v.counter.step.task.ko && v.counter.step.task.en);
    for (const o of v.counter.step.options || []) assert.ok(o.ko && o.en);
  }
  const greeted = s.log.filter((e) => e.t === 'greet').map((e) => e.conv);
  for (const d of C.days) {
    for (const v of d.visits) for (const c of typeof v === 'string' ? [v] : v.pair) assert.ok(greeted.includes(c), c);
    if (d.afterHours) assert.ok(greeted.includes(d.afterHours));
  }
  const paid = s.log.filter((e) => e.t === 'paid');
  assert.deepEqual(paid.map((e) => e.day), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(paid.map((e) => e.amount), [1, 2, 3, 4, 5, 6, 7].map((n) => income[n]));
  const spent = s.log.filter((e) => e.t === 'buy').reduce((a, e) => a + e.price, 0);
  assert.equal(s.funds, E.START_FUNDS + paid.reduce((a, e) => a + e.amount, 0) - spent);
  assert.deepEqual(s.log.filter((e) => e.t === 'writeDone').map((e) => e.task), ['menuboard', 'groupnotice', 'grant']);
  assert.ok(!s.log.some((e) => e.t === 'movedOn'));
  assert.deepEqual(s.returnQueue, []);
  assert.ok(s.log.filter((e) => e.t === 'convEnd').every((e) => !e.results.includes('movedOn')));
  const visits = Object.fromEntries(notebook(s).map((n) => [n.who.id, n.visits]));
  assert.deepEqual(visits, { minjae: 2, moon: 2, erden: 2, park: 2, sua: 2, lin: 2, yoon: 2, jung: 1, jiho: 2, harin: 2, taeo: 1 });
  const w = view(s).week;
  assert.ok(w.notes.length > 0 && w.notes.length <= 6);
  assert.equal(w.terrace, true);
  assert.ok(w.families.length >= 6);
  assert.equal(views.find((v) => v.phase === 'ledger').ledger.from.id, 'seoha');
  assert.ok(E.isValidState(s) && E.referencesOk(s));
  ignored(s, { type: 'endDay' });
});

test('7일: 끝까지 틀려도 벌점 없이 한 주를 마치고, 같은 문 열기 선택이면 번 돈이 맞힌 때와 같다', () => {
  const inserted = [];
  const incomes = (p) => {
    const out = {};
    let prev = null;
    const s = drive(E.newGame({ seed: 'same' }), {
      ...p,
      visit: (x) => {
        if (x.phase === 'ledger') out[x.day] = x.today.income;
        // 맞이하는 순간 줄에서 빠진 다시 올 말 하나가 이 대화에 끼워졌다
        if (prev && !isTalk(prev) && isTalk(x) && x.current.inserted) {
          const left = x.returnQueue.map((r) => JSON.stringify(r));
          const gone = prev.returnQueue.filter((r) => {
            const i = left.indexOf(JSON.stringify(r));
            if (i < 0) return true;
            left.splice(i, 1);
            return false;
          });
          inserted.push({ day: x.day, who: C.convs[x.current.conv].who, gone });
        }
        prev = x;
      },
    });
    return { s, out };
  };
  const right = incomes(RIGHT);
  const wrong = incomes({ answers: 'wrong' });
  assert.deepEqual(wrong.out, right.out);
  assert.equal(wrong.s.funds, right.s.funds);
  assert.deepEqual(wrong.s.owned, right.s.owned);
  assert.equal(wrong.s.phase, 'week');
  assert.equal(wrong.s.unlocked.terrace, true, '신청서를 도움으로 채워도 테라스는 열린다');
  assert.ok(wrong.s.usedReturns.length > 0, '넘어간 표현이 다른 날 돌아왔다');
  // 7일째 넘어간 것은 조용히 남을 뿐 한 주 마무리를 막지 않는다
  assert.ok(wrong.s.returnQueue.some((r) => r.fromDay === 7));
  assert.ok(view(wrong.s).week);
  for (const f of Object.values(wrong.s.practice)) assert.equal(f.solo || 0, 0);
  // 끼워진 다시 올 말은 늘 앞선 날, 다른 사람에게서 넘어간 것이다
  assert.ok(inserted.length >= 5);
  for (const e of inserted) {
    assert.equal(e.gone.length, 1, JSON.stringify(e));
    assert.ok(e.gone[0].fromDay < e.day && e.gone[0].fromWho !== e.who, JSON.stringify(e));
  }
});

test('7일: 한 번씩 틀리고, 눌러서 만들기, 두 번째 손님 먼저, 글쓰기 맡기기, 안 맞는 메뉴로도 끝까지 간다', () => {
  const crowds = [];
  const s = drive(E.newGame({ seed: 'mixed' }), {
    answers: 'wrongFirst', mode: 'tap', secondFirst: true, skipWriting: true, fit: false, seat: (x) => (x.day % 2 ? 'study' : 'group'),
    visit: (x) => { if (x.phase === 'ledger' && !crowds[x.day]) crowds[x.day] = x.today.crowd; },
  });
  assert.equal(s.phase, 'week');
  assert.equal(s.unlocked.terrace, true);
  assert.deepEqual(crowds.filter(Boolean), [1, 1, 1, 1, 1, 1, 1]);
  assert.ok(s.log.filter((e) => e.t === 'spoke').every((e) => e.how === 'unable'));
  assert.equal(s.log.filter((e) => e.t === 'writeSkip').length, 3);
  const outcomes = s.log.filter((e) => e.t === 'convEnd').flatMap((e) => e.results).filter((r) => r !== 'taste');
  assert.ok(outcomes.length > 20 && outcomes.every((r) => r === 'reask'));
  assert.ok(s.trail['lin.first'] && s.trail['sua.waited']);
  const t = drive(E.newGame({ seed: 'mixed2' }), { answers: 'right', skipSay: true, taste: 'last' });
  assert.equal(t.phase, 'week');
  assert.ok(t.log.filter((e) => e.t === 'spoke').every((e) => e.how === 'skip'));
});

test('같은 씨앗과 같은 행동이면 같은 결과, 다른 씨앗이면 홀 자리가 달라진다', () => {
  const sil = [];
  const p = { answers: 'wrongFirst', visit: (x) => { if (x.phase === 'hall' && !sil[x.day]) sil[x.day] = x.today.silhouettes.join(','); } };
  const a = drive(E.newGame({ seed: 'det' }), p);
  const first = sil.slice();
  sil.length = 0;
  const b = drive(E.newGame({ seed: 'det' }), p);
  assert.deepEqual(a, b);
  assert.deepEqual(sil, first);
  sil.length = 0;
  drive(E.newGame({ seed: 'other' }), p);
  assert.notDeepEqual(sil, first);
  assert.equal(seedFrom('x'), seedFrom('x'));
  assert.equal(seedFrom(0), 1);
  const [arr, next] = shuffled([1, 2, 3, 4], 7);
  assert.deepEqual([...arr].sort(), [1, 2, 3, 4]);
  assert.notEqual(next, 7);
  assert.ok(nextRand(5)[0] >= 0 && nextRand(5)[0] < 1);
});

/* ------------------------------------------------------------------ 기억 */

test('이어짐: 전날의 응대와 선택이 뒷날 손님 줄, 홀 대사, 신청서에 하나씩 보인다(열둘)', () => {
  const differ = (name, a, b, fallback, { both = true } = {}) => {
    assert.notEqual(a, b, `${name}: 두 선택의 줄이 같음`);
    if (fallback !== undefined) assert.notEqual(a, fallback, `${name}: 기억 판이 아닌 기본 줄이 나옴`);
    if (fallback !== undefined && both) assert.notEqual(b, fallback, `${name}: 두 번째 선택에서 기본 줄이 나옴`);
  };
  const cases = [
    ['1일째 메뉴판 추천 → 2일째 에르덴', { wtaste: { rec: 0 } }, { wtaste: { rec: 1 } }, 'd2erden', 'd2erden.rec'],
    ['1일째 민재 자리 → 6일째 민재', { taste: { 'd1minjae.seat': 0 } }, { taste: { 'd1minjae.seat': 1 } }, 'd6minjae', stepWith('d6minjae', 'minjae.seat')],
    ['2일째 추천한 차 → 4일째 에르덴', { taste: { 'd2erden.rec': 0 } }, { taste: { 'd2erden.rec': 1 } }, 'd4erden', 'd4erden.order'],
    ['2일째 책 자리 → 5일째 윤 선생님', { taste: { 'd2yoon.books': 0 } }, { taste: { 'd2yoon.books': 1 } }, 'd5yoon', 'd5yoon.books'],
    ['3일째 먼저 맞은 손님 → 4일째 수아', {}, { secondFirst: true }, 'd4sua', stepWith('d4sua', 'sua.first')],
    ['3일째 공지의 조용한 자리 → 5일째 린', { wtaste: { quiet: 0 } }, { wtaste: { quiet: 1 } }, 'd5lin', 'd5lin.when'],
    ['6일째 포스터 자리 → 7일째 지호', { taste: { 'd6taeo.poster': 0 } }, { taste: { 'd6taeo.poster': 2 } }, 'd7jiho', 'd7jiho.help'],
  ];
  for (const [name, pa, pb, conv, stepId] of cases) {
    differ(name, lineAt({ ...RIGHT, ...pa }, conv, stepId), lineAt({ ...RIGHT, ...pb }, conv, stepId), fallbackLine(stepId));
  }
  // 산 물건도 손님이 알아본다
  const shelf = { ...RIGHT, buy: (s) => (s.owned.wall.includes('wall-shelf') ? null : { slot: 'wall', option: 'wall-shelf' }) };
  differ('책 선반 → 5일째 윤 선생님', lineAt(shelf, 'd5yoon', 'd5yoon.books'), lineAt({ ...RIGHT, buy: false }, 'd5yoon', 'd5yoon.books'));
  assert.match(lineAt(shelf, 'd5yoon', 'd5yoon.books'), /책 선반/);
  // 기억을 지우면 기본 줄로 돌아간다
  for (const [name, who, day, conv, key] of [
    ['1일째 라떼 → 6일째 문 교수님', 'moon', 6, 'd6moon', 'moon.latte'],
    ['2일째 유자차 → 7일째 박 주무관님', 'park', 7, 'd7park', 'park.yuja'],
  ]) {
    const stepId = stepWith(conv, key);
    const kept = lineAt(RIGHT, conv, stepId);
    const erased = lineAt({ ...RIGHT, before: eraseOn(day, who) }, conv, stepId);
    differ(name, kept, erased, fallbackLine(stepId), { both: false }); // 지운 쪽은 기본 줄이 맞다
    assert.equal(erased, fallbackLine(stepId));
  }
  // 5일째 린 자리 맡기 → 6일째 홀 첫 박자
  const hall6 = (p) => view(drive(E.newGame({ seed: 'carry' }), p, (x) => x.day === 6 && x.phase === 'hall')).hall.lines[0].line.ko;
  differ('5일째 린 자리 → 6일째 홀', hall6({ ...RIGHT, taste: { 'd5lin.reserve': 0 } }), hall6({ ...RIGHT, taste: { 'd5lin.reserve': 1 } }));
  // 1일째 자리와 5일째 책 → 7일째 신청서 첫 줄 보기
  const didOptions = (p) => view(drive(E.newGame({ seed: 'carry' }), p, (x) => x.phase === 'writing' && x.today.writing.task === 'grant')).writing.blanks.find((b) => b.key === 'did').options.map((o) => o.ko);
  const study = didOptions({ ...RIGHT, seat: 'study' });
  const group = didOptions({ ...RIGHT, seat: 'group' });
  assert.ok(study.includes('시험 기간에 공부 자리를 열었습니다.') && !group.includes('시험 기간에 공부 자리를 열었습니다.'));
  assert.ok(study.includes('도서관과 함께 학생들이 읽을 책을 두었습니다.'));
  assert.ok(!didOptions({ ...RIGHT, before: eraseOn(7, 'yoon') }).includes('도서관과 함께 학생들이 읽을 책을 두었습니다.'));
});

test('이어짐: 같은 날 후기와 단골 수첩도 내 선택을 따른다', () => {
  const at = (p) => drive(E.newGame({ seed: 'carry' }), p, (x) => x.day === 1 && x.phase === 'reviews');
  const a = at({ ...RIGHT, taste: { 'd1minjae.seat': 0 } });
  const b = at({ ...RIGHT, taste: { 'd1minjae.seat': 1 } });
  assert.notDeepEqual(view(a).reviews.items.map((r) => r.line.ko), view(b).reviews.items.map((r) => r.line.ko));
  const notes = (s) => notebook(s).find((n) => n.who.id === 'minjae').notes.map((n) => n.ko);
  assert.notDeepEqual(notes(a), notes(b));
  assert.equal(view(a).reviews.items.length, 2);
});

test('기억 지우기: 그 사람의 쪽지, 방문 수, 흔적만 지우고 가게 설정과 다른 사람은 남긴다', () => {
  let s = drive(E.newGame({ seed: 'erase' }), { ...RIGHT, taste: { 'd1minjae.seat': 0 } }, (x) => x.day === 2 && x.phase === 'open');
  assert.deepEqual(s.memory.minjae, { visits: 1, notes: ['minjae.senior', 'minjae.window'], convs: ['d1minjae'] });
  assert.equal(s.trail['minjae.seat'], 'window');
  s = act(s, { type: 'eraseMemory', who: 'minjae' });
  assert.equal(s.memory.minjae, undefined);
  assert.ok(!Object.keys(s.trail).some((k) => k.startsWith('minjae.')));
  assert.equal(s.trail['seat.d1'], 'study');
  assert.ok(s.trail['cafe.rec']);
  assert.ok(s.trail['wrote.menuboard']);
  assert.ok(s.memory.moon);
  assert.equal(s.log.at(-1).t, 'erase');
  ignored(s, { type: 'eraseMemory', who: 'nobody' });
  ignored(s, { type: 'eraseMemory' });
  s = act(s, { type: 'eraseMemory', who: 'all' });
  assert.deepEqual(s.memory, {});
  const people = Object.keys(C.people);
  assert.ok(Object.keys(s.trail).every((k) => !people.some((p) => k.startsWith(`${p}.`))));
  assert.deepEqual(notebook(s), []);
});

test('기억 지우기: 그 사람과 대화하는 중에 지우면 대화는 그대로 끝나고 이번 흔적과 쪽지도 남지 않는다', () => {
  let s = drive(E.newGame({ seed: 'erase2' }), RIGHT, atStep('d1minjae', 'd1minjae.order'));
  const plain = drive(s, RIGHT, (x) => x.current?.finished);
  s = act(s, { type: 'eraseMemory', who: 'minjae' });
  assert.equal(s.current.erased, true);
  s = drive(s, RIGHT, (x) => x.current?.finished);
  assert.equal(s.memory.minjae, undefined);
  assert.equal(s.trail['minjae.seat'], undefined);
  assert.equal(s.today.income, plain.today.income, '주문 값은 그대로 들어온다');
  assert.equal(s.current.chrome, true);
});

test('단골 수첩: 처음 온 손님은 대화를 마친 뒤에 올라 「대화 0 번」이 보이지 않는다', () => {
  const s = drive(E.newGame({ seed: 'nb' }), RIGHT, atStep('d1minjae', 'd1minjae.order'));
  assert.deepEqual(s.memory.minjae, { visits: 0, notes: [] });
  assert.deepEqual(notebook(s), []);
  const done = drive(s, RIGHT, (x) => x.current?.finished);
  assert.deepEqual(notebook(done).map((n) => [n.who.id, n.visits]), [['minjae', 1]]);
});

/* ------------------------------------------------------------------ 꾸미기 */

test('꾸미기: 모자란 돈, 이미 산 것, 없는 물건, 안 산 것 달기, 잠긴 테라스는 받지 않고 바꿔 달기는 공짜', () => {
  const s = drive(E.newGame({ seed: 'shop' }), { ...RIGHT, buy: false }, (x) => x.phase === 'shop');
  const funds = s.funds;
  ignored(s, { type: 'buy', slot: 'sign', option: 'sign-chalk' });
  ignored(s, { type: 'buy', slot: 'sign', option: 'sign-gold' });
  ignored(s, { type: 'buy', slot: 'roof', option: 'roof-tile' });
  ignored(s, { type: 'buy', slot: 'terrace', option: 'terrace-parasol' });
  ignored(s, { type: 'equip', slot: 'sign', option: 'sign-wood' });
  ignored(s, { type: 'equip', slot: 'sign', option: 'sign-chalk' });
  ignored(s, { type: 'equip', slot: 'terrace', option: 'terrace-basic' });
  const poor = structuredClone(s);
  poor.funds = 39999;
  ignored(poor, { type: 'buy', slot: 'sign', option: 'sign-wood' });
  assert.equal(view(poor).shop.slots.find((x) => x.id === 'sign').options.find((o) => o.id === 'sign-wood').affordable, false);
  let t = act(s, { type: 'buy', slot: 'sign', option: 'sign-wood' });
  assert.equal(t.funds, funds - 40000);
  assert.equal(t.decor.sign, 'sign-wood');
  assert.deepEqual(t.owned.sign, ['sign-chalk', 'sign-wood']);
  ignored(t, { type: 'buy', slot: 'sign', option: 'sign-wood' });
  t = act(t, { type: 'equip', slot: 'sign', option: 'sign-chalk' });
  assert.equal(t.funds, funds - 40000);
  assert.equal(t.decor.sign, 'sign-chalk');
  assert.equal(view(t).shop.slots.find((x) => x.id === 'terrace').locked, true);
  const open = structuredClone(t);
  open.unlocked.terrace = true;
  const u = act(open, { type: 'buy', slot: 'terrace', option: 'terrace-planter' });
  assert.equal(u.decor.terrace, 'terrace-planter');
  assert.ok(E.referencesOk(u));
});

test('꾸미기: 하루 마치기는 다음 날 문 열기로, 7일째에는 한 주 마무리로 간다', () => {
  const s = drive(E.newGame({ seed: 'end' }), RIGHT, (x) => x.phase === 'shop');
  const n = act(s, { type: 'endDay' });
  assert.equal(n.day, 2);
  assert.equal(n.phase, 'open');
  assert.deepEqual(n.choices.menu, []);
  assert.equal(n.choices.seat, s.choices.seat, '자리와 말하기 방식은 이어서 둔다');
  assert.equal(n.today.paid, false);
  const last = drive(E.newGame({ seed: 'end' }), RIGHT, (x) => x.day === 7 && x.phase === 'shop');
  assert.equal(view(last).shop.last, true);
  assert.equal(act(last, { type: 'endDay' }).phase, 'week');
});

/* ------------------------------------------------------------------ 칩, 기록, 다시 하기 */

test('칩: 이야기 당일이나 C 창 미측정 날에는 아침에 정해 하루 내내 비운다', () => {
  assert.ok(view(E.newGame()).chip);
  assert.equal(view(E.newGame({ ctx: { storyDay: true } })).chip, null);
  assert.equal(view(E.newGame({ ctx: { cWindowUnmet: true } })).chip, null);
  let s = drive(E.newGame({ ctx: { storyDay: true } }), RIGHT, (x) => x.phase === 'counter');
  assert.equal(view(s).chip, null);
  const ctx = (day) => (day === 3 ? { cWindowUnmet: true } : null);
  s = drive(s, { ...RIGHT, ctx }, (x) => x.day === 2);
  assert.ok(view(s).chip);
  s = drive(s, { ...RIGHT, ctx }, (x) => x.day === 3 && x.phase === 'hall');
  assert.equal(view(s).chip, null);
  s = drive(s, { ...RIGHT, ctx }, (x) => x.day === 4);
  assert.ok(view(s).chip);
});

test('기록: 줄마다 seq가 하나씩 오르고, 500줄을 넘으면 앞이 잘려도 seq는 이어진다', () => {
  let s = E.newGame({ seed: 'log' });
  for (let i = 0; i < 600; i++) s = act(s, { type: 'readHelp', what: 'meaning', index: i });
  assert.equal(s.logSeq, 600);
  assert.equal(s.log.length, 500);
  assert.equal(s.log[0].seq, 101);
  assert.ok(s.log.every((e, i) => i === 0 || e.seq === s.log[i - 1].seq + 1));
  const week = drive(E.newGame({ seed: 'log' }), { answers: 'wrong' });
  assert.ok(week.log.every((e, i) => i === 0 || e.seq === week.log[i - 1].seq + 1));
  assert.equal(week.log.at(-1).seq, week.logSeq);
});

test('seen과 처음부터 다시: seen은 한 번만 적고, 다시 하기는 새 씨앗으로 1일째부터 바깥 날 정보와 함께 시작한다', () => {
  let s = E.newGame({ seed: 'rs' });
  s = act(s, { type: 'seen', key: 'coach' });
  ignored(s, { type: 'seen', key: 'coach' });
  ignored(s, { type: 'seen', key: 5 });
  assert.equal(view(s).seenCoach, true);
  const done = drive(s, RIGHT);
  const r = act(done, { type: 'restart', ctx: { storyDay: true } });
  assert.equal(r.day, 1);
  assert.equal(r.phase, 'open');
  assert.equal(r.seed, (done.seed + 1) >>> 0);
  assert.equal(r.chipShown, false);
  assert.deepEqual(r.memory, {});
  assert.equal(r.funds, E.START_FUNDS);
  assert.deepEqual(r.unlocked, {});
});

/* ------------------------------------------------------------------ 저장과 복원 */

test('저장과 복원: 차례 열한 곳 모두에서 저장하고 다시 읽으면 같은 상태에서 이어 한 주를 마친다', async () => {
  const snaps = new Map();
  drive(E.newGame({ seed: 'save' }), { ...RIGHT, visit: (x) => { if (!snaps.has(x.phase)) snaps.set(x.phase, x); } });
  assert.equal(snaps.size, 11);
  for (const [phase, s] of snaps) {
    const store = createStore({ backend: memoryBackend(), key: saveKeyFor('tester'), validate: E.isValidState });
    assert.equal(store.save(s, { savedAt: 1, contentVersion: E.CONTENT_VERSION }), true);
    const got = await store.load();
    assert.equal(got.source, 'main', phase);
    assert.equal(got.contentVersion, E.CONTENT_VERSION);
    assert.deepEqual(got.state, s, phase);
    const r = E.restoreState(got.state, { contentVersion: got.contentVersion });
    assert.equal(r.repaired, false, phase);
    assert.equal(drive(r.state, RIGHT).phase, 'week', phase);
  }
});

test('저장과 복원: 그날을 다시 해도 같은 만남을 두 번 세지 않고, 달라진 선택은 앞판의 쪽지를 대신한다', () => {
  const at = (seat) => ({ ...RIGHT, taste: { 'd1minjae.seat': seat } });
  const met = drive(E.newGame({ seed: 'twice' }), at(0), (x) => x.day === 1 && x.phase === 'hall' && x.today.done.includes('d1minjae'));
  assert.equal(met.memory.minjae.visits, 1);
  const back = E.restoreState(structuredClone(met), { contentVersion: 'old' });
  assert.equal(back.rewound, true);
  assert.equal(back.state.memory.minjae.visits, 1, '기억은 지킨다');
  const next = drive(back.state, at(1), (x) => x.day === 2);
  assert.equal(next.memory.minjae.visits, 1, '같은 만남을 두 번 셈');
  assert.deepEqual(next.memory.minjae.notes, ['minjae.senior', 'minjae.inside']);
  assert.equal(next.trail['minjae.window'], undefined);
  // 두 손님이 함께 온 날의 순서를 바꿔 다시 해도 흔적과 쪽지가 겹치지 않는다
  const pair = drive(E.newGame({ seed: 'twice' }), RIGHT, (x) => x.day === 3 && x.phase === 'reviews');
  const order = (x) => ['sua', 'lin'].map((who) => [!!x.trail[`${who}.first`], !!x.trail[`${who}.waited`]]);
  assert.deepEqual(order(pair), [[true, false], [false, true]]);
  const redo = drive(E.restoreState(structuredClone(pair), { contentVersion: 'old' }).state, { ...RIGHT, secondFirst: true }, (x) => x.day === 3 && x.phase === 'reviews');
  assert.deepEqual(order(redo), [[false, true], [true, false]]);
  assert.deepEqual([redo.memory.sua.notes.filter((n) => /first|wait/.test(n)), redo.memory.lin.notes.filter((n) => /first|wait/.test(n))], [['sua.waitnote'], ['lin.firstnote']]);
  assert.deepEqual([redo.memory.sua.visits, redo.memory.lin.visits], [1, 1]);
});

test('저장과 복원: 그날 쓰다 만 「다시 올 말」은 그날을 다시 할 때 다시 나온다', () => {
  const asked = (x) => isTalk(x) && !!x.current.inserted;
  const mid = drive(E.newGame({ seed: 'rewind' }), { answers: 'wrong' }, asked);
  assert.ok(mid.usedReturns.includes(mid.current.inserted));
  const morning = mid.today.returnsAtOpen;
  const back = E.restoreState(structuredClone(mid), { contentVersion: 'old' }).state;
  assert.deepEqual(back.returnQueue, morning.queue, '아침의 대기 줄로 돌아간다');
  assert.deepEqual(back.usedReturns, morning.used);
  const again = drive(back, { answers: 'wrong' }, asked);
  assert.equal(again.day, mid.day);
  assert.equal(again.current.conv, mid.current.conv);
  assert.equal(again.current.inserted, mid.current.inserted);
  // 하루를 다시 해도 같은 말이 대기 줄에 겹쳐 쌓이지 않는다
  const once = drive(mid, { answers: 'wrong' }, (x) => x.day === mid.day + 1);
  const twice = drive(back, { answers: 'wrong' }, (x) => x.day === mid.day + 1);
  const steps = (x) => x.returnQueue.map((r) => r.step || r.family).sort();
  assert.deepEqual(steps(twice), steps(once));
  // 아침 기록이 없는 저장도 읽힌다
  const old = structuredClone(mid);
  delete old.today.returnsAtOpen;
  for (const m of Object.values(old.memory)) delete m.convs;
  assert.equal(E.isValidState(old), true);
  assert.equal(drive(E.restoreState(old, { contentVersion: 'old' }).state, RIGHT).phase, 'week');
});

test('저장과 복원: 내용 판이 다르면 그날 문 열기로 되돌리되 날짜, 돈, 산 물건, 기억, 흔적, 학습 기록은 지킨다', () => {
  const s = drive(E.newGame({ seed: 'repair' }), { ...RIGHT, answers: 'wrongFirst' }, (x) => x.day === 3 && isTalk(x) && x.current.i === 1);
  const r = E.restoreState(structuredClone(s), { contentVersion: 'old' });
  assert.equal(r.repaired, true);
  const t = r.state;
  assert.equal(t.phase, 'open');
  assert.equal(t.day, 3);
  assert.equal(t.funds, s.funds);
  for (const k of ['owned', 'decor', 'memory', 'trail', 'practice', 'unlocked', 'seen']) assert.deepEqual(t[k], s[k], k);
  assert.equal(t.current, null);
  assert.equal(t.arrival, null);
  assert.deepEqual(t.choices.menu, []);
  assert.equal(t.log.at(-1).t, 'repaired');
  assert.equal(t.log.at(-1).from, 'old');
  assert.equal(drive(t, RIGHT).phase, 'week');
  // 돈이 이미 들어온 뒤라면 꾸미기 판으로 두어 같은 날 돈이 두 번 들어오지 않는다
  const ledger = drive(E.newGame({ seed: 'repair' }), RIGHT, (x) => x.day === 2 && x.phase === 'ledger');
  const l = E.restoreState(structuredClone(ledger), { contentVersion: 'old' }).state;
  assert.equal(l.phase, 'shop');
  assert.equal(l.funds, ledger.funds);
  const after = drive(l, RIGHT, (x) => x.day === 3);
  assert.equal(after.log.filter((e) => e.t === 'paid' && e.day === 2).length, 1);
  // 한 주 마무리는 그대로
  const week = drive(E.newGame({ seed: 'repair' }), RIGHT);
  assert.equal(E.restoreState(structuredClone(week), { contentVersion: 'old' }).state.phase, 'week');
  // 바깥 날 정보는 되돌린 날 칩에 쓴다
  assert.equal(E.restoreState(structuredClone(s), { contentVersion: 'old', ctx: { storyDay: true } }).state.chipShown, false);
});

test('저장과 복원: 지금 내용에 없는 물건과 쪽지는 걸러 내고 처음 물건을 다시 단다', () => {
  let s = drive(E.newGame({ seed: 'gone' }), { ...RIGHT, buy: (x) => ({ slot: 'sign', option: 'sign-wood' }) }, (x) => x.day === 2 && x.phase === 'open');
  assert.equal(s.decor.sign, 'sign-wood');
  const K = structuredClone(C);
  K.shop.slots.sign.options = K.shop.slots.sign.options.filter((o) => o.id !== 'sign-wood');
  K.convs.d1minjae.remember = K.convs.d1minjae.remember.filter((n) => n.id !== 'minjae.senior');
  assert.equal(E.referencesOk(s, K), false);
  const t = E.restoreState(structuredClone(s), { contentVersion: E.CONTENT_VERSION, content: K }).state;
  assert.deepEqual(t.owned.sign, ['sign-chalk']);
  assert.equal(t.decor.sign, 'sign-chalk');
  assert.ok(!t.memory.minjae.notes.includes('minjae.senior'));
  assert.ok(E.referencesOk(t, K));
  s = structuredClone(s);
  s.returnQueue = [{ family: 'gone', fromDay: 1, fromWho: 'minjae', why: 'movedOn' }];
  s.usedReturns = ['ret.gone'];
  const u = E.restoreState(s, { contentVersion: 'old' }).state;
  assert.deepEqual(u.returnQueue, []);
  assert.deepEqual(u.usedReturns, []);
});

test('저장과 복원: 꾸미기와 한 주 정리 저장에 남은 옛 메뉴와 옛 대화 id를 걸러 내고, 하루를 되감지 않았으면 그렇게 알린다', () => {
  // 내용 판이 바뀌어 메뉴 id나 대화 id가 사라진 경우를 저장 쪽에 옛 id를 넣어 흉내 낸다
  const stale = (x) => {
    const y = structuredClone(x);
    y.choices.menu = [...y.choices.menu.slice(0, 1), 'old-brew'];
    y.choices.promo = 'old-promo';
    y.choices.seat = 'old-seat';
    y.choices.mode = 'old-mode';
    y.today.done = [...(y.today.done || []), 'old-conv'];
    y.today.visits = [...(y.today.visits || []), { convs: ['old-conv'] }];
    return y;
  };
  const shop = drive(E.newGame({ seed: 'stale' }), RIGHT, (x) => x.day === 2 && x.phase === 'shop');
  const week = drive(E.newGame({ seed: 'stale' }), RIGHT);
  for (const [name, save, phase] of [['꾸미기', shop, 'shop'], ['한 주 정리', week, 'week']]) {
    for (const contentVersion of [E.CONTENT_VERSION, 'old']) {
      const tag = `${name} ${contentVersion}`;
      const x = stale(save);
      assert.equal(E.isValidState(x), true, tag);
      assert.equal(E.referencesOk(x), false, tag);
      const r = E.restoreState(x, { contentVersion });
      assert.equal(r.repaired, true, tag);
      assert.equal(r.rewound, false, tag);
      const t = r.state;
      assert.equal(t.phase, phase, tag);
      assert.equal(t.day, save.day, tag);
      assert.equal(t.funds, save.funds, tag);
      assert.deepEqual(t.choices.menu, save.choices.menu.slice(0, 1), tag);
      assert.equal(t.choices.promo, null, tag);
      assert.equal(t.choices.seat, null, tag);
      assert.equal(t.choices.mode, 'speak', tag);
      assert.ok(!t.today.done.includes('old-conv'), tag);
      assert.ok(t.today.visits.every((v) => !v.convs.includes('old-conv')), tag);
      assert.ok(E.referencesOk(t), tag);
      assert.doesNotThrow(() => view(t), tag);
      // 한 번 고친 저장은 다시 열어도 고치기를 되풀이하지 않는다
      assert.equal(E.restoreState(structuredClone(t), { contentVersion: E.CONTENT_VERSION }).repaired, false, tag);
    }
  }
  // 꾸미기에서 고친 저장으로 한 주를 끝까지 이어 갈 수 있고, 그날 돈은 한 번만 들어온다
  const fixed = E.restoreState(stale(shop), { contentVersion: 'old' }).state;
  const done = drive(fixed, RIGHT);
  assert.equal(done.phase, 'week');
  assert.equal(done.log.filter((e) => e.t === 'paid' && e.day === 2).length, 1);
  // 하루 가운데 저장은 그날 아침으로 되감고, 되감았다고 알린다
  const mid = drive(E.newGame({ seed: 'stale' }), RIGHT, (x) => x.day === 2 && isTalk(x));
  const m = E.restoreState(stale(mid), { contentVersion: 'old' });
  assert.equal(m.rewound, true);
  assert.equal(m.state.phase, 'open');
  assert.ok(E.referencesOk(m.state));
  assert.doesNotThrow(() => view(m.state));
});

test('저장과 복원: 꼴이 틀린 저장은 새로 시작하고, 참조가 어긋난 저장은 그날 문 열기로 고친다', () => {
  const good = drive(E.newGame({ seed: 'shape' }), RIGHT, (x) => x.day === 2 && isTalk(x));
  const bad = (f) => {
    const x = structuredClone(good);
    f(x);
    return x;
  };
  for (const [name, f] of [
    ['판', (x) => { x.v = 2; }], ['날 0', (x) => { x.day = 0; }], ['날 8', (x) => { x.day = 8; }], ['차례', (x) => { x.phase = 'party'; }],
    ['돈 음수', (x) => { x.funds = -1; }], ['돈 NaN', (x) => { x.funds = NaN; }], ['메뉴', (x) => { x.choices.menu = 'latte'; }],
    ['쪽지', (x) => { x.memory.moon.notes = 'x'; }], ['방문', (x) => { x.memory.moon.visits = 1.5; }], ['산 것', (x) => { x.owned.sign = 'sign-chalk'; }],
    ['오늘', (x) => { x.today = null; }], ['씨앗', (x) => { x.rng = 'r'; }],
    ['오늘 사람 그림자', (x) => { delete x.today.silhouettes; }], ['오늘 마친 대화', (x) => { x.today.done = 'd1minjae'; }], ['오늘 돈', (x) => { x.today.income = '3000'; }],
  ]) {
    assert.equal(E.isValidState(bad(f)), false, name);
    assert.equal(E.restoreState(bad(f), { contentVersion: E.CONTENT_VERSION }), null, name);
  }
  assert.equal(E.restoreState(null, {}), null);
  assert.equal(E.restoreState('text', {}), null);
  for (const [name, f] of [
    ['대화', (x) => { x.current.conv = 'nope'; }], ['차례 id', (x) => { x.current.steps = ['nope']; }], ['차례 번호', (x) => { x.current.i = 99; }],
    ['산 물건', (x) => { x.owned.sign = ['sign-chalk', 'sign-gold']; }], ['안 산 것을 닮', (x) => { x.decor.sign = 'sign-brass'; }],
    ['기억 사람', (x) => { x.memory.ghost = { visits: 1, notes: [] }; }], ['쪽지 id', (x) => { x.memory.moon.notes = ['moon.ghost']; }],
    ['다시 올 말', (x) => { x.returnQueue = [{ family: 'ghost', fromDay: 1, fromWho: 'moon' }]; }], ['대화 없이 카운터', (x) => { x.current = null; }],
    ['오늘 줄', (x) => { x.today.visits = [{ convs: ['ghost'] }]; }],
  ]) {
    const x = bad(f);
    assert.equal(E.isValidState(x), true, name);
    assert.equal(E.referencesOk(x), false, name);
    const r = E.restoreState(x, { contentVersion: E.CONTENT_VERSION });
    assert.equal(r.repaired, true, name);
    assert.ok(E.referencesOk(r.state), name);
    assert.equal(r.state.phase, 'open', name);
  }
});

test('저장 봉투: 본판이 깨지면 예비본에서 잇고, 둘 다 깨지면 새로 시작한다', async () => {
  const a = E.newGame({ seed: 'a' });
  const b = act(a, { type: 'setChoice', group: 'seat', id: 'group' });
  const backend = memoryBackend();
  const store = createStore({ backend, key: 'k', validate: E.isValidState });
  assert.deepEqual(await store.load(), { state: null, contentVersion: null, source: 'none', problem: undefined });
  store.save(a, { contentVersion: E.CONTENT_VERSION });
  store.save(b, { contentVersion: E.CONTENT_VERSION });
  assert.deepEqual(JSON.parse(backend.getItem('k.prev')).state, a);
  backend.setItem('k', '{not json');
  let got = await createStore({ backend, key: 'k', validate: E.isValidState }).load();
  assert.equal(got.source, 'backup');
  assert.equal(got.problem, 'not-json');
  assert.deepEqual(got.state, a);
  backend.setItem('k.prev', JSON.stringify({ v: 1, state: { nope: true } }));
  got = await createStore({ backend, key: 'k', validate: E.isValidState }).load();
  assert.equal(got.source, 'none');
  assert.equal(got.problem, 'not-json');
  for (const [raw, why] of [
    [JSON.stringify({ v: 1 }), 'no-envelope'], [JSON.stringify({ v: 99, state: a }), 'version'], [JSON.stringify({ v: 1, state: { day: 1 } }), 'invalid'], ['null', 'no-envelope'],
  ]) {
    const m = memoryBackend({ k: raw });
    assert.equal((await createStore({ backend: m, key: 'k', validate: E.isValidState }).load()).problem, why, raw);
  }
  // 옛 판 봉투는 옮겨 읽는다
  const migrated = await createStore({ backend: memoryBackend({ k: JSON.stringify({ v: 0, state: { legacy: a } }) }), key: 'k', validate: E.isValidState, migrate: (env) => ({ v: 1, state: env.state.legacy }) }).load();
  assert.equal(migrated.source, 'main');
  assert.deepEqual(migrated.state, a);
  const broken = await createStore({ backend: memoryBackend({ k: JSON.stringify({ v: 0, state: {} }) }), key: 'k', migrate: () => { throw new Error('x'); } }).load();
  assert.equal(broken.problem, 'migrate-failed');
});

test('저장 봉투: 지운 직후와 다시 하기 때는 예비본도 지금 판으로 덮어 지운 기억이 되살아나지 않는다', async () => {
  const withMemory = drive(E.newGame({ seed: 'erase-save' }), RIGHT, (x) => x.day === 2 && x.phase === 'open');
  assert.ok(withMemory.memory.minjae?.notes.length);
  const erased = act(withMemory, { type: 'eraseMemory', who: 'minjae' });
  const restarted = act(erased, { type: 'restart' });
  for (const [name, after] of [['지우기', erased], ['다시 하기', restarted]]) {
    const backend = memoryBackend();
    const store = createStore({ backend, key: 'k', validate: E.isValidState });
    store.save(withMemory);
    store.save(withMemory);
    store.save(after, { replaceBackup: true });
    assert.deepEqual(JSON.parse(backend.getItem('k.prev')).state, after, name);
    backend.setItem('k', 'broken');
    const got = await createStore({ backend, key: 'k', validate: E.isValidState }).load();
    assert.equal(got.source, 'backup', name);
    assert.equal(got.state.memory.minjae, after.memory.minjae, name);
    assert.ok(!got.state.memory.minjae?.notes?.length, `${name}: 지운 기억이 예비본에서 돌아옴`);
  }
  // 화면은 지우기와 다시 하기에 예비본 덮기를 붙여 저장한다
  const app = readFileSync(new URL('../experiences/campus-cafe/ui/cafe-app.mjs', import.meta.url), 'utf8');
  assert.match(app, /dispatch\(\{ type: 'eraseMemory', who \}, \{ replaceBackup: true \}\)/);
  assert.match(app, /dispatch\(\{ type: 'restart' \}, \{ replaceBackup: true \}\)/);
  // 읽은 뒤 처음 저장하면 읽은 판이 예비본이 된다
  const a = E.newGame({ seed: 'a' });
  const b = act(a, { type: 'seen', key: 'x' });
  const m = memoryBackend();
  const first = createStore({ backend: m, key: 'k', validate: E.isValidState });
  first.save(a);
  const second = createStore({ backend: m, key: 'k', validate: E.isValidState });
  await second.load();
  second.save(b);
  assert.deepEqual(JSON.parse(m.getItem('k.prev')).state, a);
  second.clear();
  assert.equal(m.getItem('k'), null);
  assert.equal(m.getItem('k.prev'), null);
});

test('저장 봉투: Promise로 답하는 저장소에서도 쓰기는 부른 차례대로 끝나, 먼저 부른 옛 저장이 지운 기억을 덮지 못한다', async () => {
  const inner = memoryBackend();
  // 먼저 부른 쓰기일수록 늦게 끝나는 저장소
  let delay = 60;
  let open = 0; // 아직 끝나지 않은 쓰기. 이어진 다음 쓰기는 앞 쓰기가 끝난 그 자리에서 시작하므로 0이면 모두 끝난 것이다
  const slowly = (fn, ms) => {
    open += 1;
    return new Promise((r) => setTimeout(() => { fn(); open -= 1; r(); }, ms));
  };
  const slowFirst = {
    getItem: async (k) => inner.getItem(k),
    setItem: (k, v) => {
      const ms = delay;
      delay = Math.max(1, delay - 25);
      return slowly(() => inner.setItem(k, v), ms);
    },
    removeItem: (k) => slowly(() => inner.removeItem(k), 1),
  };
  const withMemory = drive(E.newGame({ seed: 'order' }), RIGHT, (x) => x.day === 2 && x.phase === 'open');
  const erased = act(withMemory, { type: 'eraseMemory', who: 'minjae' });
  const store = createStore({ backend: slowFirst, key: 'k', validate: E.isValidState });
  store.save(withMemory);
  store.save(erased, { replaceBackup: true });
  await until(() => open === 0, '저장');
  const got = await createStore({ backend: slowFirst, key: 'k', validate: E.isValidState }).load();
  assert.equal(got.source, 'main');
  assert.deepEqual(got.state.memory, erased.memory);
  assert.deepEqual(JSON.parse(inner.getItem('k.prev')).state.memory, erased.memory);
  // 지우기도 앞 쓰기가 끝난 뒤에 한다
  store.save(withMemory);
  store.clear();
  await until(() => open === 0, '지우기');
  assert.equal(inner.getItem('k'), null);
  assert.equal(inner.getItem('k.prev'), null);
});

test('저장 봉투: 저장소가 없거나 던지거나 늦게 답해도 놀이는 멈추지 않는다', async () => {
  const s = E.newGame({ seed: 'x' });
  const none = createStore({ backend: null });
  assert.equal(none.save(s), false);
  assert.deepEqual(await none.load(), { state: null, contentVersion: null, source: 'none', problem: 'no-storage' });
  none.clear();
  const thrower = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); }, removeItem() { throw new Error('denied'); } };
  const t = createStore({ backend: thrower, key: 'k' });
  assert.equal(t.save(s), false);
  assert.equal((await t.load()).problem, 'read-failed');
  t.clear();
  const circular = {};
  circular.self = circular;
  assert.equal(createStore({ backend: memoryBackend() }).save(circular), false);
  // Promise로 답하는 바깥 앱 저장소
  const inner = memoryBackend();
  const later = (fn) => new Promise((r) => setTimeout(() => r(fn()), 5));
  const asyncBackend = { getItem: (k) => later(() => inner.getItem(k)), setItem: (k, v) => later(() => inner.setItem(k, v)), removeItem: (k) => later(() => inner.removeItem(k)) };
  const as = createStore({ backend: asyncBackend, key: 'k', validate: E.isValidState });
  assert.equal(as.save(s, { contentVersion: E.CONTENT_VERSION }), true);
  assert.equal(inner.getItem('k'), null, '쓰기는 뒤에서 끝난다');
  await until(() => inner.getItem('k') !== null, '뒤에서 하는 쓰기');
  const got = await createStore({ backend: asyncBackend, key: 'k', validate: E.isValidState }).load();
  assert.deepEqual(got.state, s);
  // 뒤에서 실패한 쓰기는 잡히지 않은 거절로 새지 않는다
  const leaks = [];
  const onLeak = (e) => leaks.push(e);
  process.on('unhandledRejection', onLeak);
  const rejecting = { getItem: async () => null, setItem: () => Promise.reject(new Error('quota')), removeItem: () => Promise.reject(new Error('x')) };
  const r = createStore({ backend: rejecting, key: 'k' });
  assert.equal(r.save(s), true);
  r.clear();
  await new Promise((res) => setTimeout(res, 20));
  process.off('unhandledRejection', onLeak);
  assert.deepEqual(leaks, []);
});

test('저장 열쇠: 서로 다른 주인은 서로 다른 열쇠, 예비본 열쇠와도 겹치지 않고, 주인이 없거나 빈칸뿐이면 local', async () => {
  assert.equal(SAVE_PREFIX, 'synk.campusCafe.v1');
  for (const none of [undefined, '', '   ', 42, null]) assert.equal(saveKeyFor(none), `${SAVE_PREFIX}:local`);
  assert.equal(saveKeyFor('student-1'), `${SAVE_PREFIX}:u:student-1`);
  const owners = ['김민수', '박서준', 'oauth:1', 'oauth_1', 'a b/c', 'a_b_c', 'guest', 'guest.prev', 'local', ' bob', 'bob', 'x'.repeat(200), `${'x'.repeat(199)}y`];
  const keys = owners.map(saveKeyFor);
  assert.equal(new Set(keys).size, owners.length, '서로 다른 주인이 같은 열쇠를 씀');
  const all = new Set([...keys, saveKeyFor()]);
  for (const k of all) {
    assert.ok(!all.has(`${k}.prev`), `${k}의 예비본 열쇠가 다른 주인의 본판 열쇠와 겹침`);
    assert.ok(k.length <= SAVE_PREFIX.length + 3 + 96, `너무 긴 열쇠 ${k.length}`);
  }
  // 한 저장소에서 guest와 guest.prev가 서로의 판을 읽지 않는다
  const m = memoryBackend();
  const g1 = createStore({ backend: m, key: saveKeyFor('guest'), validate: E.isValidState });
  const g2 = createStore({ backend: m, key: saveKeyFor('guest.prev'), validate: E.isValidState });
  const a = E.newGame({ seed: 'g1' });
  const b = E.newGame({ seed: 'g2' });
  g1.save(a);
  g1.save(act(a, { type: 'seen', key: 'x' }));
  g2.save(b);
  assert.equal((await createStore({ backend: m, key: saveKeyFor('guest.prev'), validate: E.isValidState }).load()).state.seed, b.seed);
  assert.equal((await createStore({ backend: m, key: saveKeyFor('guest'), validate: E.isValidState }).load()).state.seed, a.seed);
});

/* ------------------------------------------------------------------ 바깥 앱 */

function fakeWindow({ framed = false, storage = 'ok', host = null, crossOrigin = false } = {}) {
  const store = new Map();
  const win = {
    setTimeout: (f, ms) => setTimeout(f, ms),
    get localStorage() {
      if (storage === 'throw') throw new Error('SecurityError');
      return { setItem: (k, v) => store.set(k, v), getItem: (k) => store.get(k) ?? null, removeItem: (k) => store.delete(k) };
    },
  };
  if (!framed) win.parent = win;
  else if (crossOrigin) Object.defineProperty(win, 'parent', { get: () => ({ get SYNKCafeHost() { throw new Error('cross-origin'); } }) });
  else win.parent = { SYNKCafeHost: host };
  return win;
}

test('바깥 앱: 혼자 돌면 이 기기 저장소를 쓰고, 막히면 메모리로 돈다', async () => {
  const alone = await findHost(fakeWindow());
  assert.equal(alone.embedded, false);
  assert.equal(alone.owner, 'local');
  assert.equal(alone.persistent, true);
  assert.equal(alone.usesLocalStorage, true);
  const blocked = wrapHost(null, fakeWindow({ storage: 'throw' }));
  assert.equal(blocked.persistent, false);
  blocked.storage.setItem('a', '1');
  assert.equal(blocked.storage.getItem('a'), '1');
  assert.equal(browserBackend(fakeWindow({ storage: 'throw' })), null);
  assert.equal(alone.dramaContext(), null);
  alone.learningEvent({ t: 'x' });
  alone.ready({});
});

test('바깥 앱: 틀 안이면 1.5초까지 host를 기다리고, 오면 그 저장소와 주인과 날 정보를 쓴다', async () => {
  const events = [];
  const hostStore = memoryBackend();
  const host = { owner: 'stu', lang: 'ko', storage: hostStore, dramaContext: () => ({ storyDay: true }), onLearningEvent: (e) => events.push(e), ready: () => {} };
  const win = fakeWindow({ framed: true, host: null });
  let waited = 0;
  const found = await findHost(win, { sleep: async (ms) => { waited += ms; if (waited >= 300) win.parent.SYNKCafeHost = host; } });
  assert.equal(found.embedded, true);
  assert.equal(found.owner, 'stu');
  assert.equal(found.lang, 'ko');
  assert.equal(found.storage, hostStore);
  assert.deepEqual(found.dramaContext(), { storyDay: true });
  found.learningEvent({ t: 'answer' });
  assert.deepEqual(events, [{ t: 'answer' }]);
  assert.equal(waited, 300);
  let slept = 0;
  const lonely = await findHost(fakeWindow({ framed: true }), { sleep: async (ms) => { slept += ms; } });
  assert.equal(lonely.embedded, false);
  assert.equal(slept, 1500);
  const cross = await findHost(fakeWindow({ framed: true, crossOrigin: true }), { sleep: async () => {} });
  assert.equal(cross.embedded, false);
  const rude = wrapHost({ dramaContext() { throw new Error('x'); }, onLearningEvent() { throw new Error('x'); }, ready() { throw new Error('x'); }, lang: 'fr' }, fakeWindow());
  assert.equal(rude.dramaContext(), null);
  assert.equal(rude.lang, null);
  for (const lang of ['en', 'mn', 'ko']) assert.equal(wrapHost({ lang }, fakeWindow()).lang, lang, `바깥 앱이 준 ${lang}를 받는다`);
  rude.learningEvent({});
  rude.ready({});
});

/* ------------------------------------------------------------------ 화면 도우미 */

test('자막 시간: 화면 없이 센 값이 새로 나오는 줄의 낱말 수와 앞줄 쉼에 맞고, 읽던 질문은 다시 나오지 않는다', () => {
  const W = 110;
  const words = (l) => l.ko.split(' ').length;
  let s = drive(E.newGame({ seed: 'subs' }), RIGHT, atStep('d1minjae', 'd1minjae.order'));
  let v = view(s);
  assert.equal(subsDuration(v, W), words(v.counter.line) * W);
  const step = E.stepById('d1minjae.order');
  s = act(s, { type: 'answer', step: step.id, attempt: 0, choice: step.options.findIndex((o) => !o.ok) });
  v = view(s);
  assert.equal(subsDuration(v, W), words(v.counter.react) * W, '되묻는 줄만 새로 나온다');
  s = drive(s, RIGHT, (x) => stepNow(x) === 'd1minjae.seat');
  v = view(s);
  assert.equal(subsDuration(v, W), words(v.counter.lead) * W + 260 + words(v.counter.line) * W);
  assert.equal(subsDuration(view(E.newGame()), W), 0);
  const hall = drive(E.newGame({ seed: 'subs' }), RIGHT, (x) => x.phase === 'hall');
  const hv = view(hall);
  assert.equal(subsDuration(hv, W), hv.hall.lines.reduce((a, l) => a + words(l.line) * W, 0));
});

/* ------------------------------------------------------------------ 화면 확인용 자동 진행 */

// 화면의 단추(data-k)를 엔진 상태에서 흉내 낸다. 덩어리 붙이기는 화면 안 상태라 placed에 따로 둔다.
function fakeKeys(s, placed) {
  const v = view(s);
  const keys = [];
  const build = (key, chunks) => {
    const have = placed.get(key) || [];
    for (const c of chunks) if (!have.includes(c)) keys.push(`chunk:${key}:${c}`);
    for (const c of have) keys.push(`placed:${key}:${c}`);
    if (have.length) keys.push(`submit:${key}`, `clear:${key}`);
  };
  switch (s.phase) {
    case 'open':
      for (const m of v.open.menuSlots) if (m) keys.push(`slot:${m.id}`);
      for (const m of v.open.menu) keys.push(`drink:${m.id}`);
      for (const p of v.open.promos) keys.push(`promo:${p.id}`);
      for (const x of v.open.seats) keys.push(`seat:${x.id}`);
      for (const x of v.open.modes) keys.push(`mode:${x.id}`);
      if (v.open.ready) keys.push('openShop');
      break;
    case 'arrival':
      for (const g of v.arrival.guests) keys.push(`greet:${g.conv}`);
      break;
    case 'counter':
    case 'afterhours': {
      const c = v.counter;
      if (c.finished) keys.push(`leave:${c.conv}`);
      else if (c.say) keys.push('said', 'skipSay');
      else if (c.step.options) for (const o of c.step.options) keys.push(`opt:${c.step.id}:${o.i}`);
      else build(`${c.step.id}:${c.step.attempt}`, c.step.chunks);
      break;
    }
    case 'reviews': keys.push('next:reviews'); break;
    case 'writing': {
      const w = v.writing;
      if (w.allDone) {
        keys.push('finishWriting');
        break;
      }
      const b = w.blanks.find((x) => x.key === w.active);
      if (b.taste) for (const o of b.options) keys.push(`wopt:${b.key}:${o.i}`);
      else build(`w:${w.task}:${b.key}:${b.attempt}`, b.chunks);
      if (!w.skipped) keys.push('skipWriting');
      break;
    }
    case 'grant': keys.push('next:grant'); break;
    case 'ledger': keys.push('next:ledger'); break;
    case 'shop':
      for (const sl of v.shop.slots) {
        if (sl.locked) continue;
        for (const o of sl.options) {
          if (o.owned && !o.equipped) keys.push(`equip:${o.id}`);
          if (!o.owned && o.affordable) keys.push(`buy:${o.id}`);
        }
      }
      keys.push('endDay');
      break;
    default: break;
  }
  return keys;
}

function slotOf(option) {
  return Object.entries(C.shop.slots).find(([, d]) => d.options.some((o) => o.id === option))[0];
}

function press(s, k, placed) {
  const parts = k.split(':');
  const head = parts[0];
  const last = parts.at(-1);
  const mid = parts.slice(1, -1).join(':');
  switch (head) {
    case 'slot': case 'drink': return act(s, { type: 'setChoice', group: 'menu', id: last });
    case 'promo': case 'seat': case 'mode': return act(s, { type: 'setChoice', group: head, id: last });
    case 'openShop': return act(s, { type: 'openShop' });
    case 'greet': return act(s, { type: 'greet', conv: last });
    case 'leave': return act(s, { type: 'leaveCounter' });
    case 'said': case 'skipSay': return act(s, { type: head });
    case 'opt': return act(s, { type: 'answer', step: mid, attempt: s.current.attempt, choice: Number(last), ms: 3000 });
    case 'chunk': placed.set(mid, [...(placed.get(mid) || []), last]); return s;
    case 'placed': placed.set(mid, (placed.get(mid) || []).filter((c) => c !== last)); return s;
    case 'clear': placed.delete(parts.slice(1).join(':')); return s;
    case 'submit': {
      const key = parts.slice(1).join(':');
      const chunks = placed.get(key);
      placed.delete(key);
      if (key.startsWith('w:')) {
        const [, , blank, attempt] = key.split(':');
        return act(s, { type: 'writeBlank', blank, attempt: Number(attempt), chunks });
      }
      const [step, attempt] = key.split(':');
      return act(s, { type: 'answer', step, attempt: Number(attempt), chunks, ms: 3000 });
    }
    case 'wopt': return act(s, { type: 'writeBlank', blank: mid, attempt: 0, choice: Number(last) });
    case 'skipWriting': case 'finishWriting': return act(s, { type: head });
    case 'next': return act(s, { type: 'next' });
    case 'buy': return act(s, { type: 'buy', slot: slotOf(last), option: last });
    case 'equip': return act(s, { type: 'equip', slot: slotOf(last), option: last });
    case 'endDay': return act(s, { type: 'endDay' });
    default: throw new Error(`모르는 단추 ${k}`);
  }
}

function playByClicks(o, seed) {
  let s = E.newGame({ seed });
  const placed = new Map();
  const clicked = new Set();
  for (let i = 0; i < 8000; i++) {
    const keys = fakeKeys(s, placed);
    const r = nextClick(s, keys, o);
    if (r.done) {
      assert.equal(s.phase, 'week', `자동 진행이 한 주 마무리 전에 끝남: ${s.day}일째 ${s.phase}`);
      return { s, clicked };
    }
    if (r.wait) {
      assert.equal(s.phase, 'hall', `기다림은 홀에서만 나와야 함: ${s.phase} ${JSON.stringify(keys)}`);
      s = act(s, { type: 'advanceHall' });
      continue;
    }
    assert.ok(keys.includes(r.click), `화면에 없는 단추를 골랐음: ${r.click}`);
    clicked.add(r.click.split(':')[0]);
    s = press(s, r.click, placed);
  }
  return assert.fail(`자동 진행이 끝나지 않음: ${s.day}일째 ${s.phase}`);
}

test('화면 확인용 자동 진행(nextClick): 어떤 방침으로도 보이는 단추만 눌러 한 주를 마친다', () => {
  const plain = playByClicks({}, 'qa1');
  assert.equal(plain.s.unlocked.terrace, true);
  assert.ok(plain.s.log.some((e) => e.t === 'buy'));
  for (const k of ['drink', 'promo', 'openShop', 'greet', 'opt', 'chunk', 'submit', 'said', 'leave', 'wopt', 'finishWriting', 'next', 'buy', 'endDay']) assert.ok(plain.clicked.has(k), k);
  const hard = playByClicks({ answers: 'wrong', fit: false, seat: 'group', mode: 'tap', secondFirst: true, buy: false }, 'qa2');
  assert.equal(hard.s.phase, 'week');
  assert.ok(!hard.s.log.some((e) => e.t === 'buy'));
  assert.ok(hard.s.log.some((e) => e.t === 'movedOn'));
  const lazy = playByClicks({ answers: 'wrongFirst', skipSay: true, skipWriting: true }, 'qa3');
  assert.ok(lazy.clicked.has('clear') || lazy.clicked.has('submit'));
  assert.ok(lazy.clicked.has('skipSay') && lazy.clicked.has('skipWriting'));
  assert.equal(lazy.s.log.filter((e) => e.t === 'writeSkip').length, 3);
});

test('화면 확인용 자동 진행(nextClick): 놓은 덩어리 차례가 틀리면 다시 놓기부터 누른다', () => {
  const s = drive(E.newGame({ seed: 'qa4' }), { ...RIGHT, mode: 'tap' }, atStep('d1moon', 'd1moon.ready'));
  const key = 'd1moon.ready:0';
  const step = E.stepById('d1moon.ready');
  const placed = new Map([[key, [step.answers[0][1]]]]);
  assert.deepEqual(nextClick(s, fakeKeys(s, placed)), { click: `clear:${key}` });
  placed.set(key, [...step.answers[0]]);
  assert.deepEqual(nextClick(s, fakeKeys(s, placed)), { click: `submit:${key}` });
  placed.set(key, [step.answers[0][0]]);
  assert.deepEqual(nextClick(s, fakeKeys(s, placed)), { click: `chunk:${key}:${step.answers[0][1]}` });
  assert.deepEqual(nextClick(s, []), { wait: true });
});

/* ------------------------------------------------------------------ 교차 검수 뒤 더한 것 */

test('주문 값: 손님이 고른 음료 값대로 셈한다(2일째 에르덴이 유자차면 3,000원, 밀크티면 3,500원)', () => {
  const orderFor = (choice) => {
    const before = drive(E.newGame({ seed: 'tea' }), { ...RIGHT, taste: { 'd2erden.rec': choice } }, (x) => isTalk(x) && x.current.conv === 'd2erden');
    const after = drive(before, { ...RIGHT, taste: { 'd2erden.rec': choice } }, (x) => x.today.done.includes('d2erden'));
    return after.today.income - before.today.income;
  };
  const opts = C.convs.d2erden.steps.find((st) => st.id === 'd2erden.rec').options;
  for (const [i, o] of opts.entries()) assert.equal(orderFor(i), C.menu[o.set['erden.tea']].price, o.set['erden.tea']);
  // 내용 검사도 고른 음료 값과 다른 주문 값을 잡는다
  const K = structuredClone(C);
  delete K.convs.d2erden.steps.find((st) => st.id === 'd2erden.rec').options.find((o) => o.set['erden.tea'] === 'milktea').order;
  assert.ok(validateContent(K).some((e) => e.includes('milktea')));
});

test('내용 검사: 같은 덩어리를 두 번 쓰는 정답은 엔진이 받지 않으므로 내용 검사에서 막는다', () => {
  const K = structuredClone(C);
  const st = K.convs.d1moon.steps.find((x) => x.id === 'd1moon.ready');
  st.answers = [[...st.answers[0], st.answers[0][0]]];
  assert.ok(validateContent(K).some((e) => e.includes('d1moon.ready') && e.includes('같은 덩어리가 두 번')));
});

test('내용: 맞다고 고르는 보기와 모범은 사물을 높이지 않는다(맞으세요, 나오셨습니다 같은 꼴이 정답에 없다)', () => {
  const thingHonor = ['맞으세요', '맞으시죠', '맞으신가요', '나오셨습니다', '나오셨어요', '되시겠습니다', '품절이세요'];
  const bad = [];
  const look = (where, ko) => { for (const w of thingHonor) if (ko.includes(w)) bad.push(`${where}: ${ko}`); };
  const steps = [...Object.values(C.convs).flatMap((c) => c.steps), ...C.returnSteps.map((r) => r.step)];
  for (const st of steps) {
    for (const o of st.options || []) if (o.ok) look(st.id, o.ko);
    if (st.model) look(st.id, st.model.ko);
    for (const k of st.key || []) look(st.id, k);
  }
  assert.deepEqual(bad, []);
});

test('저장: 「다시 올 말」에 빈 칸이 섞인 저장도 여는 중에 멈추지 않고 빈 칸만 뺀다', () => {
  const s = structuredClone(E.newGame({ seed: 'nullq' }));
  s.returnQueue = [null, { family: 'notice', fromDay: 1, fromWho: 'minjae', why: 'movedOn' }];
  const { state } = E.restoreState(s, { contentVersion: E.CONTENT_VERSION });
  assert.deepEqual(state.returnQueue.map((r) => r.family), ['notice']);
});

test('대답과 글쓰기: 조각은 맞고 차례만 다르면 「다른 조각」이 아니라 차례를 짚어 준다', () => {
  const s = drive(E.newGame({ seed: 'order' }), RIGHT, atStep('d7park', 'd7park.where'));
  const step = E.stepById('d7park.where');
  const turned = act(s, { type: 'answer', step: step.id, attempt: 0, chunks: [...step.answers[0]].reverse() });
  assert.deepEqual(turned.current.coach, C.orderMiss);
  const other = act(s, { type: 'answer', step: step.id, attempt: 0, chunks: ['신청서는'] });
  assert.deepEqual(other.current.coach, step.coachMiss);
  const w = drive(E.newGame({ seed: 'order' }), RIGHT, (x) => x.phase === 'writing' && x.today.writing.blanks.rec.done);
  const def = C.writing.menuboard.blanks.a;
  const flipped = act(w, { type: 'writeBlank', blank: 'a', attempt: 0, chunks: [...def.answers[0]].reverse() });
  assert.deepEqual(flipped.today.writing.blanks.a.coach, C.orderMiss);
  const missing = act(w, { type: 'writeBlank', blank: 'a', attempt: 0, chunks: [def.answers[0][0]] });
  assert.deepEqual(missing.today.writing.blanks.a.coach, C.writingMiss);
});

test('대답: 앞말을 줄여 되물은 자연스러운 답도 맞은 답이다(7일째 신청서를 낼 곳)', () => {
  const s = drive(E.newGame({ seed: 'short' }), RIGHT, atStep('d7park', 'd7park.where'));
  const short = act(s, { type: 'answer', step: 'd7park.where', attempt: 0, chunks: ['어디로', '드리면 될까요'] });
  assert.deepEqual(short.current.results.at(-1), { step: 'd7park.where', outcome: 'solo', helped: false, options: 5 });
});

test('다시 만날 말: 이번 주 안에 받을 손님이 없던 표현은 한 주 정리에 모범 꼴로 남고, 처음부터 다시 하면 새 주의 다른 손님이 꺼낸다', () => {
  // 마감 뒤 반말(5일째 하린)은 근무 중 존댓말과 다른 묶음이라 6, 7일째 근무 중 대화가 가져가지 않는다
  assert.equal(E.stepById('d5after.done').family, 'casual');
  assert.equal(E.stepById('d5harin.sorry').family, 'level');
  assert.ok(C.returnSteps.every((r) => r.family !== 'casual'));
  let s = drive(E.newGame({ seed: 'again' }), RIGHT, (x) => x.day === 5 && x.phase === 'afterhours' && isTalk(x) && x.current.i === 0 && x.current.attempt === 0);
  const step = E.stepById(s.current.steps[0]);
  const wrong = step.options.findIndex((o) => !o.ok);
  for (let attempt = 0; attempt < 3; attempt++) s = act(s, { type: 'answer', step: step.id, attempt, choice: wrong });
  assert.deepEqual(s.returnQueue.map((r) => [r.family, r.step]), [['casual', 'd5after.done']]);
  const week = drive(s, RIGHT);
  assert.equal(week.phase, 'week');
  assert.deepEqual(week.returnQueue.map((r) => r.step), ['d5after.done'], '근무 중 대화가 마감 뒤 표현을 가져가면 안 됨');
  const w = view(week).week;
  assert.deepEqual(w.again.map((a) => a.line.ko), [step.options.find((o) => o.ok).ko]);
  // 7일째에 넘어간 표현도 남는다
  let d7 = drive(E.newGame({ seed: 'again7' }), RIGHT, (x) => x.day === 7 && isTalk(x) && x.current.conv === 'd7jiho' && x.current.attempt === 0 && E.stepById(x.current.steps[x.current.i]).type === 'pick' && !!E.stepById(x.current.steps[x.current.i]).family);
  const st7 = E.stepById(d7.current.steps[d7.current.i]);
  const wrong7 = st7.options.findIndex((o) => !o.ok);
  for (let attempt = 0; attempt < 3; attempt++) d7 = act(d7, { type: 'answer', step: st7.id, attempt, choice: wrong7 });
  const end7 = drive(d7, RIGHT);
  assert.ok(view(end7).week.again.some((a) => a.step === st7.id));
  // 처음부터 다시 하면 남은 표현이 새 주로 이어지고, 다른 손님의 대화에 끼어 다시 온다
  const fresh = act(end7, { type: 'restart' });
  assert.equal(fresh.day, 1);
  assert.ok(fresh.returnQueue.some((r) => r.step === st7.id && r.fromDay === 0));
  const later = drive(fresh, RIGHT, (x) => !x.returnQueue.some((r) => r.step === st7.id) || x.phase === 'week');
  assert.notEqual(later.phase, 'week', '새 주에서 다시 오지 않음');
  assert.notEqual(C.convs[later.current.conv].who, C.convs.d7jiho.who);
});

test('다시 만날 말: 꺼내 줄 다른 손님이 없는 마감 뒤 반말도 새 주에 같은 장면에서 다시 만나고, 스스로 맞히면 목록에서 빠진다', () => {
  // 안내는 모든 말에 참이어야 한다. 마감 뒤 반말은 「다른 손님」이 꺼내지 않는다.
  assert.doesNotMatch(UI.weekAgainNote.ko, /다른 손님/);
  assert.doesNotMatch(UI.weekAgainNote.en, /another guest/i);
  const atAfter = (x) => x.day === 5 && x.phase === 'afterhours' && isTalk(x) && x.current.i === 0 && x.current.attempt === 0;
  let s = drive(E.newGame({ seed: 'casual' }), RIGHT, atAfter);
  const step = E.stepById(s.current.steps[0]);
  const wrong = step.options.findIndex((o) => !o.ok);
  for (let attempt = 0; attempt < 3; attempt++) s = act(s, { type: 'answer', step: step.id, attempt, choice: wrong });
  const fresh = act(drive(s, RIGHT), { type: 'restart' });
  assert.deepEqual(fresh.returnQueue.map((r) => r.step), [step.id]);
  const again = drive(fresh, RIGHT, atAfter);
  assert.equal(again.current.steps[0], step.id, '새 주의 같은 장면에서 다시 만난다');
  const done = drive(again, RIGHT);
  assert.equal(done.phase, 'week');
  assert.deepEqual(done.returnQueue, []);
  assert.deepEqual(view(done).week.again, [], '스스로 맞힌 말이 다시 만날 말에 남음');
  // 모범을 보고 맞힌 것은 아직 스스로 한 것이 아니라 남긴다
  let model = again;
  for (let attempt = 0; attempt < 2; attempt++) model = act(model, { type: 'answer', step: step.id, attempt, choice: wrong });
  model = act(model, { type: 'answer', step: step.id, attempt: 2, choice: step.options.findIndex((o) => o.ok) });
  assert.deepEqual(model.returnQueue.map((r) => r.step), [step.id]);
});

test('한 주 정리: 첫날과 달라진 물건과 테라스를 글로도 알려 준다', () => {
  const plain = view(drive(E.newGame({ seed: 'same' }), { ...RIGHT, buy: false })).week;
  assert.deepEqual(plain.changed, []);
  const shelf = { ...RIGHT, buy: (s) => (s.owned.wall.includes('wall-shelf') ? null : { slot: 'wall', option: 'wall-shelf' }) };
  const done = drive(E.newGame({ seed: 'same' }), shelf);
  const w = view(done).week;
  assert.ok(w.changed.some((c) => c.slot === 'wall' && c.ko === C.shop.slots.wall.options.find((o) => o.id === 'wall-shelf').ko));
  assert.equal(w.terrace, !!done.unlocked.terrace);
});

/* ------------------------------------------------------------------ 잔여 보강(12-05): 영어 화면 굵기, 받은 판의 음료 칸 */

{
  const { cssString, keySelector, cellAfterPick } = await import('../experiences/campus-cafe/qa/cafe-next-click.mjs');
  const repo = new URL('../', import.meta.url);
  const read = (p) => readFileSync(new URL(p, repo), 'utf8');

  // CSS 문자열을 다시 풀어 원래 값으로 돌아오는지 본다(CSS Syntax 4.3.7의 이스케이프 풀기만 흉내 낸다).
  const unCss = (q) => {
    assert.match(q, /^"[\s\S]*"$/);
    return q.slice(1, -1).replace(/\\([0-9a-f]{1,6}) ?|\\([\s\S])/gi, (_, hex, ch) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : ch));
  };

  test('받은 판의 칸 찾기: 음료는 메뉴와 메뉴 칸 어느 쪽에 서도 음료 이름표(data-drink)로, 그 밖의 단추는 열쇠 그대로 찾는다(S266 Fable P3)', () => {
    assert.equal(cellAfterPick('drink:latte'), '[data-drink="latte"]');
    assert.equal(cellAfterPick('slot:latte'), '[data-drink="latte"]', '메뉴 칸에서 뺀 음료도 같은 이름표로 찾는다');
    assert.equal(cellAfterPick('drink:a:b'), '[data-drink="a:b"]', '이름 안의 쌍점은 이름이다');
    assert.equal(cellAfterPick('seat:study'), '[data-k="seat:study"]');
    assert.equal(cellAfterPick('promo:x'), keySelector('promo:x'));
    assert.equal(cellAfterPick('drinks:latte'), '[data-k="drinks:latte"]', '머리가 drink로 시작할 뿐인 열쇠는 음료가 아니다');
    assert.equal(cellAfterPick('drink:'), '[data-k="drink:"]', '이름 없는 음료 열쇠는 열쇠 그대로 찾는다');
    for (const v of ['평범', 'a"b', 'a\\b', 'line\nbreak', 'tab\tx', 'x]y', "q'q"]) {
      const q = cssString(v);
      assert.equal(unCss(q), v, `CSS 문자열이 원래 값으로 풀린다: ${JSON.stringify(v)}`);
      assert.doesNotMatch(q.slice(1, -1), /(?<!\\)"/, '따옴표가 문자열을 닫지 않는다');
      assert.doesNotMatch(q, /[\0-\x1f]/, '제어 글자는 그대로 들어가지 않는다');
    }
  });

  test('음료 단추 둘(메뉴 · 메뉴 칸)은 같은 음료 이름표를 달고, S266은 열쇠 머리를 바꿔 끼우지 않는다', () => {
    const src = read('experiences/campus-cafe/ui/cafe-render.mjs');
    const buttons = src.split('\n').map((l) => [l, /h\('button', \{.*'data-k': `(slot|drink):\$\{m\.id\}`/.exec(l)?.[1]]).filter(([, k]) => k).map(([l, k]) => [l, k]);
    assert.deepEqual(buttons.map((b) => b[1]).sort(), ['drink', 'slot']);
    for (const b of buttons) assert.match(b[0], /'data-drink': m\.id\b/, `${b[1]}: 단추에 data-drink가 있다`);
    const s266 = read('experiences/synk-world-app/qa/town-check-browser.test.mjs');
    assert.doesNotMatch(s266, /replace\(\/\^drink:\//, '받은 판의 칸을 drink: → slot: 바꿔 끼우기로 찾지 않는다');
    assert.doesNotMatch(s266, /'\[data-k='\+JSON\.stringify/, '열쇠 선택자를 JSON 문자열로 만들지 않는다');
    assert.match(s266, /cellAfterPick\(picked\)/);
  });

  test('영어 화면 라틴 글자: Inter Tight 세 굵기(Regular · SemiBold · Bold)가 100~1000을 빈틈없이 맡고, 굵은 꼴 한 파일로 전부 그리지 않는다', () => {
    const css = read('experiences/campus-cafe/ui/style.css');
    const faces = [...css.matchAll(/@font-face\{font-family:'Cafe Inter';src:url\(([^)]+)\)[^}]*font-weight:(\d+) (\d+)[^}]*\}/g)]
      .map(([, url, lo, hi]) => ({ url, lo: +lo, hi: +hi }));
    assert.equal(faces.length, 3, '굵기 셋');
    assert.ok(faces.every((f) => !/InterTight\.woff2$/.test(f.url)), '굵은 꼴 한 파일(InterTight.woff2)을 쓰지 않는다');
    faces.sort((a, b) => a.lo - b.lo);
    assert.equal(faces[0].lo, 100); assert.equal(faces.at(-1).hi, 1000);
    for (let i = 1; i < faces.length; i++) assert.equal(faces[i].lo, faces[i - 1].hi + 1, '굵기 구간이 이어진다');
    const pick = (w) => faces.find((f) => f.lo <= w && w <= f.hi).url.split('/').pop();
    assert.equal(pick(400), 'SYNKLatin-Regular.woff2'); assert.equal(pick(500), 'SYNKLatin-Regular.woff2');
    assert.equal(pick(600), 'SYNKLatin-SemiBold.woff2');
    for (const w of [650, 700, 800]) assert.equal(pick(w), 'SYNKLatin-Bold.woff2');
    // 파일이 있고(로컬 cafe-serve · WORLD 서버는 brand-opening을 통째로 내준다) 공개 묶음에도 실린다(world-ui.css가 같은 파일을 불러 build-world-app-public.mjs가 싣는다)
    const base = new URL('experiences/campus-cafe/ui/', repo), worldUi = read('experiences/brand-opening/world-ui.css');
    for (const f of faces) {
      const file = new URL(f.url, base);
      assert.ok(readFileSync(file).length > 1000, `${f.url} 파일이 있다`);
      assert.match(file.pathname, /\/experiences\/brand-opening\/assets\/SYNKLatin-[A-Za-z]+\.woff2$/);
      assert.ok(worldUi.includes(`url(assets/${f.url.split('/').pop()})`), `${f.url}: 공개 묶음이 싣는 world-ui.css도 같은 파일을 부른다`);
    }
    assert.match(read('experiences/brand-opening/assets/InterTight-OFL.txt'), /SIL OPEN FONT LICENSE Version 1\.1/i, '같은 폴더에 Inter Tight OFL이 있다');
  });
}
