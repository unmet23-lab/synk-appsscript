// 미리 서울 — 문항 은행: 화면이 낼 수 있는 모든 문항 (2026-12-17)
//
// 설계: docs/디자인/몽글앱_1년설계_20261207/기록약속_개정안_20261209.md 5-5 「미리 서울의 문항 은행」, 5-4 「판의 경계」(maxAsks)
//
//   - 엔진 지도(packages/atlas/tools/map-sources.mjs의 mongle-app 틀 은행)가 allItems()로 계열 줄을 짓는다. 문항은 화면과 같은 함수로 짓는다.
//     한 주의 걸음(week.mjs ask, week-steps.mjs)은 itemOf와 자모 단위(atlasUnits), 거리 날의 걸음(street-steps.mjs ask)은 itemFor(낱말, 생활 말,
//     문형 단위와 긴 글 줄이기, 뜻 표시)다.
//   - 걸음 자료에 적힌 문항뿐 아니라 화면이 그때그때 짓는 문항도 모두 든다: 아침 길과 밤 정리의 후보(낼 수 있는 꼴마다), 「이미 읽어요」의 다섯 낱말,
//     돌아온 날(쉰 날 수만큼 늦은 Day의 아침 길), 값의 말, 말 차례에서 판에 남은 말을 앞세운 고르기, 그날을 닫은 뒤 골라서 하는 더 하기(자료의 more).
//   - 옛 화면(app.mjs, old.html)은 엔진을 열지 않아 넣지 않는다.
//   - DOM 없이 Node에서 읽힌다(지도 도구와 시험이 부른다).
import { itemOf } from './record.mjs';
import { BUILT, PICS, WEEK, atlasUnits, meaningOf, moreOf, recallPool, recallWords, signOf, stepsOf } from '../week-days.mjs';
import { endingSay, priceLine, sayPrice, sino, totalsOf } from '../street-days.mjs';
import { itemFor, letters, meanIn, recallMean, recallSense } from '../street-steps.mjs';

export class BankError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BankError';
  }
}

export const LANGS = Object.freeze(['mn', 'en']);
// 「이미 읽어요」 확인의 간판 다섯(week.mjs PROOF). 걸음 밖에서 낸다. week.mjs는 화면이라 Node에서 읽히지 않아 여기에 옮겨 두고, 시험이 원문과 맞댄다
export const PROOF_WORDS = Object.freeze(['한국어', '편의점', '떡볶이', '화장실', '예약']);
// 내 이름을 넣어 짓는 말은 이름 대신 이것으로 적는다(street-steps.mjs MINE)
const MINE = '저는 ○○이에요';
const COMEBACK_LAST = BUILT + 1; // 다 걸은 뒤 돌아온 날의 아침 길은 그다음 Day의 것이다(week.mjs comeback의 day + 1)
const L2 = (pair, L) => (pair == null ? '' : typeof pair === 'string' ? pair : pair[L === 'mn' ? 0 : 1]);
const secretOf = (turn) => (turn.mine ? MINE : turn.hidden ?? null);

// 쓰임 하나: 화면이 그 문항을 내는 한 자리. calc는 단위를 지은 셈(hangul: atlasUnits, street: itemFor)이고, gloss는 그 자리에서 문항의 뜻으로 보이는 글이다
function collector(where, lang) {
  const out = [];
  return {
    out, where, lang,
    hangul: (kind, text, format, gloss = null) => out.push({ item: itemOf({ kind, text, units: atlasUnits(text), format }), kind, text, sense: null, format, calc: 'hangul', lang, where, gloss }),
    street: (kind, text, format, { sense = null, gloss = null } = {}) => out.push({ item: itemFor(kind, text, format, sense), kind, text, sense, format, calc: 'street', lang, where, gloss }),
  };
}

// 아침 길(street-steps.mjs recall) 하루 치: 후보 줄은 거리에서 만난 말(차례대로)과 섞은 첫 주 낱말을 정한 수(week-days.mjs recallPool)까지 이은 것이고, 줄의 자리가 꼴을 정한다
// (짝수 자리 word, 홀수 자리 said). 그래서 거리에서 만난 말은 제자리의 꼴, 첫 주 낱말은 두 꼴 모두 된다. 놓친 것은 엔진이 고른 그 문항 그대로
// 같은 꼴로 다시 낸다(lib/picks.mjs walkPicks — 다시 만나기도 엔진이 놓친 것 가운데서 고른다).
// 거리에서 아직 다시 만나지 않은 첫 주 낱말은 첫 주의 뜻으로 묻는다(뜻 표시)
const kindAt = (i) => (i % 2 ? 'said' : 'word');
function recallUses(day, L, c) {
  const { met, known } = recallWords(day, L), metSet = new Set(met), kinds = new Map();
  const add = (ko, kind) => { if (!kinds.has(ko)) kinds.set(ko, new Set()); kinds.get(ko).add(kind); };
  met.forEach((ko, i) => add(ko, kindAt(i)));
  const free = Math.min(known.length, recallPool(met) - met.length); // 섞은 첫 주 낱말이 서는 자리 수
  if (free) for (const ko of known) { add(ko, kindAt(met.length)); if (free > 1) add(ko, kindAt(met.length + 1)); }
  for (const [ko, have] of kinds) {
    const sense = recallSense(ko, metSet), gloss = recallMean(ko, metSet, L);
    for (const kind of ['word', 'said']) if (have.has(kind)) c.street(kind, ko, 'single-choice', { sense, gloss });
  }
}

// 말 차례(street-steps.mjs talk). 고르기(choose)는 그때 판(벽)에 적힌 말이 있으면 그 말의 글자를 답 앞에 붙여 문항 글로 쓴다.
// 판의 글은 차례마다 바뀐다: 점원의 말(s), 남은 말(put의 line), 값(total), 가리킨 말(tap), 「네!」(yn, stay 주문), 비움(clear, 주문 끝).
// 상대가 못 알아들은 「네?」는 걷는 사람이 틀릴 때만 판에 남으므로(짓기, 빈 판에서 고르기) 판이 될 수 있는 글을 모두 들고 간다.
function talkUses(d, c) {
  let board = new Set(['']), who = d.who, last = null;
  for (const turn of d.turns) {
    if (turn.s) board = new Set([turn.s]);
    else if (turn.open) board = new Set(['']); // 사진이 바뀌며 판이 빈다
    else if (turn.put) { if (turn.line) board = new Set([turn.line]); }
    else if (turn.total) {
      // 점원이 내가 시킨 것의 값을 말한다. 값이 0이면 말하지 않는다. 마음대로 시킨 주문(free) 뒤의 값만 센다
      if (last?.fixed) throw new BankError(`말 차례의 값(total)이 정해진 주문 뒤에 있다 — 은행이 그 값을 세지 않는다(${c.where})`);
      const sums = last ? [...totalsOf(last.tiles)] : [];
      if (sums.some(Boolean)) board = new Set([...(sums.some((n) => !n) ? board : []), ...sums.filter(Boolean).map(priceLine)]);
    } else if (turn.clear) board = new Set(['']);
    else if (turn.hear) { c.street('said', turn.hear, 'single-choice'); board = new Set([turn.hear]); } // 듣고 뜻 고르기. 맞히면 그 말이 판에 남는다
    else if (turn.tell || turn.clock) { /* 판은 그대로다 */ }
    else if (turn.line) board = new Set([turn.line]); // 두드리는 소리와 친구의 글은 판에 남는다
    else if (turn.tap) board = new Set([turn.word ?? '이거']);
    else if (turn.yn) { c.street('turn', '이거요?', 'binary-choice'); board = new Set(['네!']); }
    else if (turn.order || turn.free) {
      if (typeof turn.order === 'string') c.street('line', turn.order, 'cup-compose');
      last = turn.free ? { tiles: turn.tiles } : { fixed: true };
      board = new Set([turn.stay ? '네!' : '']);
    } else if (turn.build) { c.street('line', secretOf(turn) ?? turn.build, 'cup-compose'); if (who) board.add('네?'); }
    else if (turn.pick) {
      if (turn.right) for (const heard of board) c.street('turn', heard ? `${letters(heard)}${letters(turn.right)}` : turn.right, 'single-choice');
      if (who && board.has('')) board.add('네?');
    } else if (turn.price) c.street('said', sayPrice(turn.price), 'single-choice');
    else if (turn.who) who = turn.who;
  }
}

// 걸음 꼴마다: 쓰임(uses)과 한 번 걸을 때 낼 수 있는 가장 많은 문항 수(most). 문항을 내지 않는 꼴은 QUIET에 있다
const QUIET = new Set(['decode', 'swap', 'read', 'name', 'close', 'rest', 'turn', 'puff', 'called', 'link', 'sign', 'say', 'meet', 'count', 'frame', 'voice', 'table', 'clock', 'memo', 'finish']);
const one = () => 1;
// 말 차례가 낼 수 있는 가장 많은 문항 수
const talkMost = (turns) => turns.reduce((s, t) => s + (t.hear ? 1 : t.s || t.open || t.line || t.put || t.total || t.clear || t.tell || t.tap ? 0 : t.yn ? 1 : t.order || t.free ? (typeof t.order === 'string' ? 1 : 0) : t.build ? 1 : t.pick ? (t.right ? 1 : 0) : t.price ? 1 : 0), 0);
// 아침 길(첫 주 morning, 거리 recall): 정해진 차례를 다 낸 뒤 놓친 것을 두 차례까지 더 낸다
const AGAIN = 2;
const MORNING_TURNS = { morning: 5, return: 6 }; // week-steps.mjs morning의 turns
const BY_KIND = {
  // ── 한 주(week.mjs, week-steps.mjs): 자모 단위 ──
  write: { uses: (d, c) => (d.words ?? [d.word]).forEach((w) => c.hangul('build', w, 'cup-compose')), most: one }, // words가 있으면 고른 낱말을 친다(pickReply)
  reply: { uses: (d, c) => (d.words ?? [d.word]).forEach((w) => c.hangul('build', w, 'cup-compose')), most: one },
  ladder: { uses: (d, c) => d.to.forEach((w) => c.hangul('build', w, 'single-choice')), most: (d) => d.to.length },
  stops: { uses: (d, c) => c.hangul('read', d.right, 'single-choice'), most: one },
  what: { uses: (d, c) => c.hangul('read', d.word, 'single-choice'), most: one },
  hear: { uses: (d, c) => c.hangul('hear', d.word, 'single-choice'), most: one },
  // 엔진이 고르는 길은 놓친 문항을 후보에 남겨 같은 문항을 거듭 낼 수 있으니, 후보가 차례 수보다 적어도 차례마다 하나씩 낸다(lib/picks.mjs).
  // 그래서 가장 많이 내는 수는 후보 수가 아니라 차례 수에 다시 만나는 두 차례를 더한 수다(후보가 없으면 0)
  morning: {
    uses: (d, c) => Object.keys({ ...d.fresh, ...d.again }).forEach((w) => c.hangul('read', w, 'single-choice')),
    most: (d) => (Object.keys(d.fresh ?? {}).length + Object.keys(d.again ?? {}).length ? MORNING_TURNS[d.order ?? 'morning'] + AGAIN : 0),
  },
  rows: { uses: (d, c) => d.asks.forEach(([, want]) => want.forEach((w) => c.hangul('read', w, 'single-choice'))), most: (d) => d.asks.reduce((s, [, want]) => s + want.length, 0) },
  street: { uses: (d, c) => { for (let day = 1; day <= WEEK; day += 1) { const w = signOf(day, c.lang); c.hangul('read', w, 'single-choice', meaningOf(w, c.lang)); } }, most: () => WEEK },
  // ── 거리 날(street-steps.mjs): 낱말, 생활 말, 문형 단위 ──
  recall: {
    uses: (d, c, ctx) => recallUses(ctx.day, c.lang, c),
    most: (d, ctx) => { const { met, known } = recallWords(ctx.day, ctx.lang); return met.length + known.length ? (d.n ?? 8) + AGAIN : 0; },
  },
  night: {
    uses: (d, c) => d.list.forEach((ko) => { const gloss = meanIn(ko, c.lang); for (const kind of ['word', 'said']) c.street(kind, ko, 'single-choice', { gloss }); }),
    most: (d) => Math.min(d.list.length, PICS.windows.panes.length), // 불 켜진 창 수만큼 낸다
  },
  talk: {
    uses: (d, c) => talkUses(d, c),
    most: (d) => talkMost(d.turns),
  },
  serve: { uses: (d, c) => d.rounds.forEach(([, said]) => c.street('said', said, 'action')), most: (d) => d.rounds.length },
  have: { uses: (d, c) => d.rounds.forEach(([, said]) => c.street('said', said, 'single-choice')), most: (d) => d.rounds.length },
  // 사진 속에서 찾기: 듣고 누르기와 읽고 누르기(새 낱말을 만나는 앞부분은 묻지 않는다). 살림 놓기: 놓은 자리를 짓는 문장. 어디에 놓을지는 손님이 정하므로 놓을 수 있는 자리마다 쓰임이 있다
  spot: { uses: (d, c) => (d.finds ?? []).forEach((f) => c.street(f.read ? 'page' : 'said', f.say, 'single-choice')), most: (d) => (d.finds ?? []).length },
  place: { uses: (d, c) => d.spots.forEach((p) => c.street('line', `${p}에 있어요`, 'cup-compose')), most: (d) => d.asks.length },
  // 친구의 글을 읽고 건네기, 키오스크의 화면 읽기(어디서 먹을지, 시킬 것마다 하나, 더 권하는 창마다 하나)
  share: { uses: (d, c) => d.rounds.forEach(([, said]) => c.street('page', said, 'single-choice')), most: (d) => d.rounds.length },
  kiosk: {
    uses: (d, c) => { c.street('page', d.here, 'binary-choice'); d.order.forEach(([w]) => c.street('page', w, 'single-choice')); (d.push ?? []).forEach((x) => c.street('page', x, 'binary-choice')); },
    most: (d) => 1 + d.order.length + (d.push ?? []).length,
  },
  digits: { uses: (d, c) => [...d.keys, ...(d.old ?? [])].forEach((k) => c.street('said', sino(k), 'single-choice')), most: (d) => d.rounds ?? 5 },
  cards: { uses: (d, c) => d.cards.forEach((n) => c.street('said', sayPrice(n), 'single-choice')), most: (d) => Math.min(d.cards.length, d.rounds ?? 4) },
  asks: {
    uses: (d, c) => { c.street('line', '이거 얼마예요?', 'cup-compose'); d.prices.forEach((n) => c.street('said', sayPrice(n), 'single-choice')); },
    most: (d) => 2 * Math.min(d.rounds ?? 3, d.shelf.length), // 물건마다 묻는 말 짓기 하나, 들은 값 고르기 하나
  },
  menu: { uses: (d, c) => (d.finds ?? []).forEach((f) => c.street('page', f.right, 'single-choice')), most: (d) => (d.finds ?? []).length },
  reading: { uses: (d, c) => c.street('page', d.id, 'single-choice'), most: one },
  listen: { uses: (d, c) => c.street('talk', d.id, 'single-choice'), most: one },
  chat: {
    uses: (d, c) => { (d.asks ?? []).forEach((a) => c.street('page', a.id, 'single-choice')); [d.reply].flat().filter(Boolean).forEach((r) => c.street('line', secretOf(r) ?? r.build, 'cup-compose')); },
    most: (d) => (d.asks ?? []).length + [d.reply].flat().filter(Boolean).length,
  },
  ending: { uses: (d, c) => d.items.forEach(([w, right, means, own, merged]) => c.street('line', endingSay(d, w, right, own, merged), 'binary-choice', { gloss: L2(means, c.lang) })), most: (d) => d.items.length },
  call: {
    uses: (d, c) => d.rounds.forEach(({ mine, calls }) => { const right = calls.find((x) => x.n === mine); if (!right) throw new BankError(`번호 부르기에 내 번호 ${mine}이 없다(${c.where})`); c.street('said', right.say, 'single-choice'); }),
    most: (d) => d.rounds.length,
  },
  tags: { uses: (d, c) => (d.rounds ?? []).forEach((r) => c.street('said', r.say, 'single-choice')), most: (d) => (d.rounds ?? []).length },
  // 노선도에서 역 찾기, 처음과 끝 긋기는 들은 말마다 하나. 열차는 정거장마다 하나(방송이 있으면 듣기, 없으면 이름판 읽기)와 문 쪽 하나다
  map: { uses: (d, c) => d.rounds.forEach((r) => c.street('said', r.say, 'single-choice')), most: (d) => d.rounds.length },
  span: { uses: (d, c) => d.rounds.forEach((r) => c.street('said', r.say, 'single-choice')), most: (d) => d.rounds.length },
  ride: { uses: (d, c) => { d.stops.forEach((s) => c.street(s.say ? 'said' : 'page', s.say ?? s.show, 'binary-choice')); if (d.door) c.street('said', d.door.say, 'binary-choice'); }, most: (d) => d.stops.length + (d.door ? 1 : 0) },
  // 시장: 수레는 싼 가게가 부른 말, 권하기는 들은 말, 김 서린 이름표는 친구의 글, 손의 빠르기는 배우는 둘을 뺀 들은 말마다 하나다
  cart: { uses: (d, c) => d.rounds.forEach((r) => c.street('said', r.say[r.cost[0] < r.cost[1] ? 0 : 1], 'binary-choice')), most: (d) => d.rounds.length },
  offer: { uses: (d, c) => d.rounds.forEach((r) => c.street('said', r.say, 'binary-choice')), most: (d) => d.rounds.length },
  wipe: { uses: (d, c) => d.rounds.forEach((r) => c.street('page', r.say, 'single-choice')), most: (d) => d.rounds.length },
  press: { uses: (d, c) => d.rounds.forEach((r) => c.street('said', r.say, 'binary-choice')), most: (d) => d.rounds.length },
  // 길 묻기는 묻는 말 하나와 갈림길마다 하나, 친구의 부탁은 읽기 하나와 그 가게의 말 차례다
  way: { uses: (d, c) => { talkUses({ who: d.who, turns: [d.ask] }, c); d.legs.forEach((l) => c.street('said', l.say, 'single-choice')); }, most: (d) => 1 + d.legs.length },
  errand: { uses: (d, c) => d.stops.forEach((s) => { c.street('page', s.line, 'single-choice'); talkUses(s, c); }), most: (d) => d.stops.reduce((n, s) => n + 1 + talkMost(s.turns), 0) },
  quiz: { uses: (d, c) => d.items.forEach((it) => c.street(it.talk ? 'talk' : 'page', it.id, 'single-choice')), most: (d) => d.items.length },
};
const stepOf = (kind, where) => {
  if (BY_KIND[kind]) return BY_KIND[kind];
  if (QUIET.has(kind)) return null;
  throw new BankError(`은행이 모르는 걸음 꼴: ${kind}(${where}) — lib/bank.mjs에 그 걸음이 내는 문항을 적는다`);
};

// 화면이 문항을 내는 자리마다 하나씩: { item, kind, text, sense, format, calc, lang, where, gloss }. 같은 문항이 여러 번 나온다
export function allUses() {
  const uses = [];
  const add = (where, lang, fill) => { const c = collector(where, lang); fill(c); uses.push(...c.out); };
  for (const L of LANGS) {
    // 하루 걷기와 다시 걷기(같은 걸음이다), 그리고 그날을 닫은 뒤의 더 하기. 지은 모든 Day
    for (let day = 1; day <= BUILT; day += 1)
      for (const [list, name] of [[stepsOf(day, L), ''], [moreOf(day), 'more ']]) list.forEach(([kind, d], k) => {
        const where = `Day ${day} ${L} ${name}${k}:${kind}`, step = stepOf(kind, where);
        if (step) add(where, L, (c) => step.uses(d, c, { day, lang: L }));
      });
    // 이미 읽어요
    add(`proof ${L}`, L, (c) => PROOF_WORDS.forEach((w) => c.hangul('read', w, 'single-choice')));
    // 돌아온 날: 한 주 안이면 그때까지의 아침 낱말을 모은 아침 길, 그 뒤면 다음 Day의 거리 아침 길(지은 마지막 Day의 다음까지)
    add(`comeback ${L} morning`, L, (c) => {
      for (let day = 1; day <= WEEK; day += 1) for (const [kind, d] of stepsOf(day, L)) if (kind === 'morning') BY_KIND.morning.uses(d, c);
    });
    for (let day = WEEK + 2; day <= COMEBACK_LAST; day += 1) add(`comeback ${L} recall Day ${day}`, L, (c) => recallUses(day, L, c));
  }
  return uses;
}

// 은행: 열쇠 하나에 문항 하나(처음 나온 자리의 것). 은행 짓기의 멈춤 둘을 여기서 본다(나머지 하나, 지도에 없는 단위는 지도 도구가 본다):
//   같은 열쇠가 두 셈(atlasUnits와 itemFor) 또는 두 걸음에서 다른 단위로 나온다 · 같은 열쇠에 한 말(몽골어, 영어)의 뜻풀이가 둘 든다
export function settle(uses) {
  const byKey = new Map(), problems = [];
  for (const use of uses) {
    const key = use.item.itemKey, had = byKey.get(key);
    if (!had) { byKey.set(key, { use, glosses: new Map() }); }
    else if (JSON.stringify(had.use.item.units) !== JSON.stringify(use.item.units))
      problems.push(`${key}(${use.text}): ${had.use.where} ${had.use.calc} [${had.use.item.units}] · ${use.where} ${use.calc} [${use.item.units}] — 단위가 다르다`);
    if (!use.gloss) continue;
    const glosses = byKey.get(key).glosses, seen = glosses.get(use.lang);
    if (!seen) glosses.set(use.lang, { gloss: use.gloss, where: use.where });
    else if (seen.gloss !== use.gloss) problems.push(`${key}(${use.text}): ${use.lang} 뜻풀이가 둘이다 — ${seen.where} 「${seen.gloss}」 · ${use.where} 「${use.gloss}」`);
  }
  if (problems.length) throw new BankError(`미리 서울 문항 은행이 맞지 않는다:\n${[...new Set(problems)].slice(0, 20).join('\n')}${problems.length > 20 ? `\n… ${problems.length - 20}건 더` : ''}`);
  return [...byKey.values()].map(({ use }) => ({ ...use.item, units: [...use.item.units] }));
}

export const allItems = () => settle(allUses());

// 판의 경계(설계 5-4): Day day의 걸음 표에서 k번째 걸음이 한 번 걸을 때 낼 수 있는 가장 많은 문항 수(화면의 ask 제시 횟수).
// 한 제시 안에서 다시 고르는 것은 세지 않는다. 문항을 내지 않는 걸음은 0이다. again(다시 걷기)은 지금 어느 걸음의 문항 수도 바꾸지 않는다.
export function maxAsks(day, k, { lang = 'mn', again = false } = {}) {
  void again;
  if (!LANGS.includes(lang)) throw new RangeError(`없는 말: ${String(lang)}`);
  const steps = stepsOf(day, lang);
  if (!Number.isInteger(k) || k < 0 || k >= steps.length) throw new RangeError(`Day ${day}(${lang})에 ${k}번째 걸음이 없다(걸음 ${steps.length})`);
  const [kind, d] = steps[k], step = stepOf(kind, `Day ${day} ${lang} ${k}:${kind}`);
  return step ? step.most(d, { day, lang }) : 0;
}
// 더 하기(week.mjs extras)의 i번째 걸음이 낼 수 있는 가장 많은 문항 수. 걸음 하나가 한 판이다
export function maxMore(day, i, { lang = 'mn' } = {}) {
  const list = moreOf(day);
  if (!Number.isInteger(i) || i < 0 || i >= list.length) throw new RangeError(`Day ${day}의 더 하기에 ${i}번째 걸음이 없다(걸음 ${list.length})`);
  const [kind, d] = list[i], step = stepOf(kind, `Day ${day} ${lang} more ${i}:${kind}`);
  return step ? step.most(d, { day, lang }) : 0;
}
