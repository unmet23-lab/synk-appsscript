// 미리 서울 문항 은행(lib/bank.mjs) 전수 대조 (2026-12-17, 기록 약속 개정안 5-5)
//
// 은행이 낸 열쇠를 은행 밖의 길로 따로 뽑은 열쇠와 맞댄다. 따로 뽑는 길은 화면 원문이 묻는 자리(ask)마다 그 자리가 읽는 자료와
// 화면의 열쇠 함수(한 주는 itemOf와 atlasUnits, 거리는 itemFor)다. 은행의 걸음 표나 은행이 낸 열쇠로 기대값을 만들지 않는다.
//   · 화면 원문의 묻는 자리가 이 시험의 자리표와 같다. 새 자리가 생기면 은행과 이 시험에 함께 더한다
//   · 따로 뽑은 열쇠(바르게 걷는 길에 틀린 뒤에만 판에 남는 「네?」 고르기까지) = 은행 열쇠이고 단위도 같다
//   · 뜻 표시: 첫 주의 뜻과 거리의 뜻이 갈리는 낱말을 자료로 따로 구하고, 그 낱말을 첫 주의 뜻으로 묻는 아침 길 열쇠에만 표시가 붙는다.
//     한 열쇠에는 한 말(몽골어, 영어)의 뜻풀이가 하나다
//   · 개_1과 개는 다른 열쇠, 다른 단위다. 읽기(read)는 소리 필수가 아니다
//   · 「이미 읽어요」의 다섯 낱말은 week.mjs 원문과 같다
//   · 그날을 닫은 뒤의 더 하기(자료의 more)도 하루의 걸음과 같은 길로 뽑는다
//   · maxAsks: 지은 모든 Day의 모든 걸음에서 0 이상의 정수이고, 자료로 셀 수 있는 걸음은 손으로 센 값과 같다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BankError, LANGS, PROOF_WORDS, allItems, maxAsks, maxMore, settle } from '../experiences/mongle-app/lib/bank.mjs';
import { itemOf, parseKey } from '../experiences/mongle-app/lib/record.mjs';
import { FIRST_SENSE, itemFor, letters } from '../experiences/mongle-app/street-steps.mjs';
import { BUILT, PICS, WEEK, WORDS, atlasUnits, meaningOf, moreOf, recallPool, recallWords, signOf, stepsOf } from '../experiences/mongle-app/week-days.mjs';
import { meanOf, priceLine, sayPrice, sino, totalsOf } from '../experiences/mongle-app/street-days.mjs';

const APP = new URL('../experiences/mongle-app/', import.meta.url);
const src = (f) => fs.readFileSync(new URL(f, APP), 'utf8');
const bank = allItems();
const bankOf = new Map(bank.map((it) => [it.itemKey, it]));

/* ── 화면 원문의 묻는 자리 ── */
// 파일 → [그 자리를 감싼 걸음 함수, ask 호출 글]. 한 주 화면(week.mjs)은 맨 바깥 함수, 걸음 묶음(week-steps.mjs, street-steps.mjs)은 두 칸 들여 쓴 함수다
const SITES = {
  'week.mjs': [
    ['write', "ask('build', word, 'cup-compose')"], // write, reply
    ['ladder', "ask('build', to[k], 'single-choice')"],
    ['stops', "ask('read', right, 'single-choice')"],
    ['choose', "ask(kind === 'hear' ? 'hear' : 'read', word, 'single-choice')"], // what, hear
    ['proof', "ask('read', word, 'single-choice')"], // 이미 읽어요
  ],
  'week-steps.mjs': [
    ['morning', "ask('read', word, 'single-choice')"], // 아침 걸음, 한 주 안에 돌아온 날
    ['rows', "ask('read', w, 'single-choice')"],
    ['street', "ask('read', want.text, 'single-choice')"],
  ],
  'street-steps.mjs': [
    ['yesNo', "ask('turn', '이거요?', 'binary-choice')"], // talk의 yn
    ['order', "ask('line', say_, 'cup-compose')"], // talk의 order(정해진 말)
    ['sentence', "ask('line', secret ?? turn.build, 'cup-compose')"], // talk의 build, asks의 묻는 말
    ['choose', "ask('turn', heard ? `${letters(heard)}${letters(turn.right)}` : turn.right, 'single-choice')"], // talk의 pick
    ['serve', "ask('said', said, 'action')"],
    ['have', "ask('said', said, 'single-choice')"],
    ['share', "ask('page', said, 'single-choice')"], // 친구의 글을 읽고 건넨다
    ['kiosk', "ask('page', here, 'binary-choice')"], ['kiosk', "ask('page', w, 'single-choice')"], ['kiosk', "ask('page', line, 'binary-choice')"], // 어디서, 무엇을, 더 권하는 창
    ['howMuch', "ask('said', sayPrice(price), 'single-choice')"], // talk의 price
    ['cards', "ask('said', text, 'single-choice')"],
    ['digits', "ask('said', name(k), 'single-choice')"],
    ['asks', "ask('said', sayPrice(prices[at]), 'single-choice')"],
    ['menu', "ask('page', right, 'single-choice')"],
    ['reading', "ask('page', id, 'single-choice')"],
    ['listen', "ask('talk', id, 'single-choice')"],
    ['chat', "ask('page', id, 'single-choice')"],
    ['answer', "ask('line', secret ?? reply.build, 'cup-compose')"], // chat의 답
    ['ending', "ask('line', whole, 'binary-choice')"], // whole은 낱말, 꼬리, 그 줄의 뒷말이다
    ['call', "ask('said', right.say, 'single-choice')"],
    ['tags', "ask('said', said, 'single-choice')"],
    ['spot', "ask(f.read ? 'page' : 'said', f.say, 'single-choice')"], // 살림 놓기(place)의 짓기는 sentence가 묻는다
    ['topik', "ask(heard ? 'talk' : 'page', it.id, 'single-choice')"], // quiz
    ['hearPick', "ask('said', hear, 'single-choice')"], // talk의 hear
    ['span', "ask('said', r.say, 'single-choice')"], // 처음과 끝 긋기. 노선도(map)는 tags가 묻는다
    ['ride', "ask(s.say ? 'said' : 'page', s.say ?? s.show, 'binary-choice')"], ['ride', "ask('said', door.say, 'binary-choice')"], // 정거장마다, 열리는 문 쪽
    // 시장: 싼 가게, 권하는 것, 이름표, 손의 빠르기, 갈 가게. 길 묻기(way)는 sentence와 spot이 묻는다
    ['cart', "ask('said', r.say[low], 'binary-choice')"], ['offer', "ask('said', r.say, 'binary-choice')"], ['wipe', "ask('page', r.say, 'single-choice')"], ['press', "ask('said', r.say, 'binary-choice')"], ['errand', "ask('page', s.line, 'single-choice')"],
    ['quiz', "ask(kind, ko, 'single-choice', sense)"], // recall, night
  ],
};
const DECL = { 'week.mjs': /^(?:async )?function (\w+)\(/gm, 'week-steps.mjs': /^ {2}(?:async )?function (\w+)\(/gm, 'street-steps.mjs': /^ {2}(?:async )?function (\w+)\(/gm };
const ASK = /(?<![\w.])ask\(/g;
function sitesIn(file) {
  const text = src(file), decls = [...text.matchAll(DECL[file])], out = [];
  for (const m of text.matchAll(ASK)) {
    let depth = 0, i = m.index + 3;
    for (; i < text.length; i += 1) { if (text[i] === '(') depth += 1; else if (text[i] === ')' && --depth === 0) break; }
    out.push([decls.filter((x) => x.index < m.index).at(-1)?.[1] ?? null, text.slice(m.index, i + 1)]);
  }
  return out;
}
// 엔진에 문항을 내는 화면 파일은 이 셋뿐이다. 옛 화면(app.mjs, frames.mjs)은 엔진을 열지 않고, lib/record.mjs의 ask는 기록 길의 메서드다
const OLD = new Set(['app.mjs', 'frames.mjs', 'lib/record.mjs']);
function appFiles(dir = '', out = []) {
  for (const e of fs.readdirSync(new URL(dir || '.', APP), { withFileTypes: true })) {
    const rel = `${dir}${e.name}`;
    if (e.isDirectory()) { if (!['assets', 'build', 'node_modules'].includes(e.name)) appFiles(`${rel}/`, out); } else if (/\.m?js$/.test(e.name)) out.push(rel);
  }
  return out;
}

test('화면 원문의 묻는 자리는 이 시험의 자리표와 같다 — 새 자리는 은행(lib/bank.mjs)과 이 시험에 함께 더한다', () => {
  for (const [file, want] of Object.entries(SITES)) assert.deepEqual(sitesIn(file).map((x) => x.join(' | ')).sort(), want.map((x) => x.join(' | ')).sort(), file);
  const asking = appFiles().filter((f) => !OLD.has(f) && /(?<![\w.])ask\(/.test(src(f).replace(/^\s*\/\/.*$/gm, '')));
  assert.deepEqual(asking.sort(), Object.keys(SITES).sort());
});

/* ── 화면 쪽 길로 열쇠를 뽑는다 ── */
const MINE = '저는 ○○이에요'; // street-steps.mjs: 이름을 넣어 짓는 말은 이름 대신 이것으로 적는다
const L2 = (pair, L) => (pair == null ? '' : typeof pair === 'string' ? pair : pair[L === 'mn' ? 0 : 1]);
// 거리에서 보이는 뜻: 거리의 뜻표가 먼저, 없으면 첫 주의 뜻(마침표만 붙은 첫 주 낱말도)
const streetGloss = (ko, L) => meanOf(ko, L) ?? WORDS[ko]?.[L][1] ?? WORDS[ko.replace(/[.!?]$/, '')]?.[L][1] ?? '';
// 첫 주에 배운 뜻과 거리의 뜻이 갈리는 낱말(자료로 구한다)
const SPLIT = new Set(Object.keys(WORDS).filter((ko) => LANGS.some((L) => meanOf(ko, L) != null && meanOf(ko, L) !== WORDS[ko][L][1])));

// 문항 한 자리: [셈(hangul | street), 꼴, 글, 답하는 꼴, 뜻 표시, 보이는 뜻]
const H = (kind, text, format, gloss = null) => ['hangul', kind, text, format, null, gloss];
const S = (kind, text, format, sense = null, gloss = null) => ['street', kind, text, format, sense, gloss];
// 아침 길(recall): 후보 줄의 자리가 꼴을 정한다(짝수 word, 홀수 said). 만난 말은 앞에 차례대로, 첫 주 낱말은 섞여 뒤에 선다. 놓친 것은 같은 꼴로 다시 낸다
function recallAsks(day, L) {
  const { met, known } = recallWords(day, L), metSet = new Set(met), out = [], seen = new Set();
  const one = (ko, kind) => {
    if (seen.has(`${kind}|${ko}`)) return;
    seen.add(`${kind}|${ko}`);
    const first = !metSet.has(ko);
    out.push(S(kind, ko, 'single-choice', first && SPLIT.has(ko) ? '1' : null, first ? WORDS[ko]?.[L][1] ?? streetGloss(ko, L) : streetGloss(ko, L)));
  };
  // 만난 말은 모두 서고, 첫 주 낱말은 120까지의 빈자리나 서른여섯 자리에 선다
  const kindAt = (i) => (i % 2 ? 'said' : 'word'), slots = Math.min(known.length, Math.max(120 - met.length, 36));
  met.forEach((ko, i) => one(ko, kindAt(i)));
  for (const ko of known) for (let i = 0; i < Math.min(2, slots); i += 1) one(ko, kindAt(met.length + i));
  return out;
}
// 말 차례(talk): 화면이 판(벽)에 남긴 글을 차례대로 따라간다. 고르기는 그때 판의 글을 답 앞에 붙여 열쇠를 짓는다.
// slips가 참이면 짓기와 빈 판 고르기를 틀려 상대가 「네?」 하고 되물은 길까지 본다(상대가 있을 때만 되묻는다)
function talkAsks(d, slips) {
  const out = [];
  let board = new Set(['']), who = d.who, free = null, fixed = false;
  for (const t of d.turns) {
    if (t.s) board = new Set([t.s]);
    else if (t.open) board = new Set(['']); // 블라인드를 걷으면 사진이 바뀌고 판이 빈다
    else if (t.put) { if (t.line) board = new Set([t.line]); }
    else if (t.total) {
      assert.equal(fixed, false, '정해진 주문 뒤의 값은 이 시험이 세지 않는다');
      const sums = free ? [...totalsOf(free)] : [];
      if (sums.some(Boolean)) board = new Set([...(sums.includes(0) ? board : []), ...sums.filter(Boolean).map(priceLine)]);
    } else if (t.clear) board = new Set(['']);
    else if (t.hear) { out.push(S('said', t.hear, 'single-choice')); board = new Set([t.hear]); }
    else if (t.tell || t.clock) { /* 알림 판만 뜨거나 벽시계만 돈다 */ }
    else if (t.line) board = new Set([t.line]); // 두드리는 소리(똑똑)와 친구의 글
    else if (t.tap) board = new Set([t.word ?? '이거']);
    else if (t.yn) { out.push(S('turn', '이거요?', 'binary-choice')); board = new Set(['네!']); }
    else if (t.order || t.free) {
      if (typeof t.order === 'string') out.push(S('line', t.order, 'cup-compose'));
      [free, fixed] = t.free ? [t.tiles, false] : [null, true];
      board = new Set([t.stay ? '네!' : '']);
    } else if (t.build) { out.push(S('line', t.mine ? MINE : t.hidden ?? t.build, 'cup-compose')); if (slips && who) board.add('네?'); }
    else if (t.pick) {
      if (t.right) for (const heard of board) out.push(S('turn', heard ? `${letters(heard)}${letters(t.right)}` : t.right, 'single-choice'));
      if (slips && who && board.has('')) board.add('네?');
    } else if (t.price) out.push(S('said', sayPrice(t.price), 'single-choice'));
    else if (t.who) who = t.who;
  }
  return out;
}
const SCREEN = {
  write: (d) => (d.words ?? [d.word]).map((w) => H('build', w, 'cup-compose')),
  reply: (d) => (d.words ?? [d.word]).map((w) => H('build', w, 'cup-compose')),
  ladder: (d) => d.to.map((w) => H('build', w, 'single-choice')),
  stops: (d) => [H('read', d.right, 'single-choice')],
  what: (d) => [H('read', d.word, 'single-choice')],
  hear: (d) => [H('hear', d.word, 'single-choice')],
  morning: (d) => Object.keys({ ...d.fresh, ...d.again }).map((w) => H('read', w, 'single-choice')),
  rows: (d) => d.asks.flatMap(([, want]) => want.map((w) => H('read', w, 'single-choice'))),
  street: (d, { L }) => Array.from({ length: WEEK }, (_, i) => signOf(i + 1, L)).map((w) => H('read', w, 'single-choice', meaningOf(w, L))),
  recall: (d, { day, L }) => recallAsks(day, L),
  night: (d, { L }) => d.list.flatMap((ko) => ['word', 'said'].map((kind) => S(kind, ko, 'single-choice', null, streetGloss(ko, L)))),
  talk: (d, { slips }) => talkAsks(d, slips),
  spot: (d) => (d.finds ?? []).map((f) => S(f.read ? 'page' : 'said', f.say, 'single-choice')),
  place: (d) => d.spots.map((p) => S('line', `${p}에 있어요`, 'cup-compose')), // 어디에 놓을지는 걷는 사람이 정한다
  serve: (d) => d.rounds.map(([, said]) => S('said', said, 'action')),
  have: (d) => d.rounds.map(([, said]) => S('said', said, 'single-choice')),
  share: (d) => d.rounds.map(([, said]) => S('page', said, 'single-choice')),
  kiosk: (d) => [S('page', d.here, 'binary-choice'), ...d.order.map(([w]) => S('page', w, 'single-choice')), ...(d.push ?? []).map((x) => S('page', x, 'binary-choice'))],
  digits: (d) => [...d.keys, ...(d.old ?? [])].map((k) => S('said', sino(k), 'single-choice')),
  cards: (d) => d.cards.map((n) => S('said', sayPrice(n), 'single-choice')),
  asks: (d) => [S('line', '이거 얼마예요?', 'cup-compose'), ...d.shelf.map((_, at) => S('said', sayPrice(d.prices[at]), 'single-choice'))],
  menu: (d) => (d.finds ?? []).map((f) => S('page', f.right, 'single-choice')),
  reading: (d) => [S('page', d.id, 'single-choice')],
  listen: (d) => [S('talk', d.id, 'single-choice')],
  chat: (d) => [...(d.asks ?? []).map((a) => S('page', a.id, 'single-choice')), ...(d.reply ? [d.reply].flat() : []).map((r) => S('line', r.mine ? MINE : r.hidden ?? r.build, 'cup-compose'))],
  ending: (d, { L }) => d.items.map(([w, right, means, own, merged]) => S('line', (merged ?? w + right) + (own ?? d.after ?? ''), 'binary-choice', null, L2(means, L))), // merged: 만나서 줄어든 꼴(와요)
  call: (d) => d.rounds.map(({ mine, calls }) => S('said', calls.find((c) => c.n === mine).say, 'single-choice')),
  tags: (d) => (d.rounds ?? []).map((r) => S('said', r.say, 'single-choice')),
  map: (d) => d.rounds.map((r) => S('said', r.say, 'single-choice')),
  span: (d) => d.rounds.map((r) => S('said', r.say, 'single-choice')),
  ride: (d) => [...d.stops.map((x) => (x.say ? S('said', x.say, 'binary-choice') : S('page', x.show, 'binary-choice'))), ...(d.door ? [S('said', d.door.say, 'binary-choice')] : [])],
  cart: (d) => d.rounds.map((r) => S('said', r.say[r.cost.indexOf(Math.min(...r.cost))], 'binary-choice')),
  offer: (d) => d.rounds.map((r) => S('said', r.say, 'binary-choice')),
  wipe: (d) => d.rounds.map((r) => S('page', r.say, 'single-choice')),
  press: (d) => d.rounds.map((r) => S('said', r.say, 'binary-choice')), // 배우는 둘(learn)은 묻지 않는다
  way: (d, { slips }) => [...talkAsks({ who: d.who, turns: [d.ask] }, slips), ...d.legs.map((l) => S('said', l.say, 'single-choice'))],
  errand: (d, { slips }) => d.stops.flatMap((s) => [S('page', s.line, 'single-choice'), ...talkAsks(s, slips)]),
  quiz: (d) => d.items.map((it) => S(it.talk ? 'talk' : 'page', it.id, 'single-choice')),
};
// 문항을 내지 않는 걸음(화면 원문에 묻는 자리가 없다)
const QUIET = new Set(['decode', 'swap', 'read', 'name', 'close', 'rest', 'turn', 'puff', 'called', 'link', 'sign', 'say', 'meet', 'count', 'frame', 'voice', 'table', 'clock', 'memo', 'finish']);

// 화면이 낼 수 있는 문항 전부: 열쇠 → { it, glosses: 말 → Set }. 같은 열쇠를 두 자리가 다른 단위로 지으면 problems에 적는다
function fromScreen(slips) {
  const keys = new Map(), problems = [];
  const put = ([calc, kind, text, format, sense, gloss], L, where) => {
    const it = calc === 'hangul' ? itemOf({ kind, text, units: atlasUnits(text), format }) : itemFor(kind, text, format, sense);
    const had = keys.get(it.itemKey);
    if (!had) keys.set(it.itemKey, { it, where, glosses: new Map() });
    else if (JSON.stringify(had.it.units) !== JSON.stringify(it.units)) problems.push(`${it.itemKey}: ${had.where} · ${where}`);
    if (gloss) { const g = keys.get(it.itemKey).glosses; if (!g.has(L)) g.set(L, new Set()); g.get(L).add(gloss); }
  };
  for (const L of LANGS) {
    for (let day = 1; day <= BUILT; day += 1)
      [...stepsOf(day, L), ...moreOf(day)].forEach(([kind, d], k) => {
        if (QUIET.has(kind)) return;
        assert.ok(SCREEN[kind], `이 시험이 모르는 걸음 꼴 ${kind}(Day ${day} ${k})`);
        for (const one of SCREEN[kind](d, { day, L, slips })) put(one, L, `Day ${day} ${L} ${k}:${kind}`);
      });
    // 이미 읽어요(week.mjs PROOF 원문의 낱말)
    for (const w of proofWords()) put(H('read', w, 'single-choice'), L, 'proof');
    // 돌아온 날: 한 주 안이면 그때까지의 아침 낱말(Day 1~7 아침 걸음을 합친 것), 그 뒤면 다음 Day의 거리 아침 길(마친 날 8부터 지은 마지막 날까지의 다음 날)
    for (let day = 1; day <= WEEK; day += 1) for (const [kind, d] of stepsOf(day, L)) if (kind === 'morning') for (const one of SCREEN.morning(d)) put(one, L, 'comeback');
    for (let done = WEEK + 1; done <= BUILT; done += 1) for (const one of recallAsks(done + 1, L)) put(one, L, `comeback ${done + 1}`);
  }
  return { keys, problems };
}
const proofWords = () => [...(/^const PROOF = (\[.*\]);$/m.exec(src('week.mjs'))?.[1] ?? '').matchAll(/\['([^']+)', '[a-z]+'\]/g)].map((m) => m[1]);

const happy = fromScreen(false), all = fromScreen(true);

test('화면 쪽 길로 뽑은 열쇠 = 은행 열쇠 — 바르게 걷는 길의 열쇠는 모두 은행에 있고, 은행에는 틀린 뒤 「네?」가 남은 고르기까지만 더 있다', () => {
  assert.deepEqual(all.problems, [], '한 열쇠를 두 자리가 다른 단위로 짓는다');
  const bankKeys = new Set(bank.map((it) => it.itemKey));
  const missing = [...happy.keys.keys()].filter((k) => !bankKeys.has(k));
  assert.deepEqual(missing.map((k) => parseKey(k)), [], '화면이 내는데 은행에 없는 문항');
  assert.deepEqual([...bankKeys].filter((k) => !all.keys.has(k)).map((k) => parseKey(k)), [], '은행에만 있는 문항');
  assert.deepEqual([...all.keys.keys()].filter((k) => !bankKeys.has(k)).map((k) => parseKey(k)), [], '되묻는 길의 문항이 은행에 없다');
  // 되묻는 길에만 있는 문항은 「네?」를 앞세운 고르기다(지금 자료에서는 모두 「네!」를 앞세운 바른 길의 열쇠와 같은 글이라 0개다)
  for (const k of [...all.keys.keys()].filter((x) => !happy.keys.has(x))) {
    assert.equal(parseKey(k).kind, 'turn', k);
    assert.match(parseKey(k).text, /^네/, parseKey(k).text);
  }
  assert.equal(bank.length, all.keys.size);
});

test('은행 문항의 단위 · 능력 · 난도 · 소리 필수는 화면이 그 자리에서 짓는 문항과 같다', () => {
  for (const [key, { it }] of all.keys) {
    const got = bankOf.get(key);
    for (const f of ['familyKey', 'skillId', 'difficulty', 'audioRequired', 'units']) assert.deepEqual(got[f], it[f], `${key} ${f}`);
  }
  for (const it of bank) assert.equal(it.familyKey, it.itemKey);
});

test('소리 필수는 소리를 듣고 답하는 꼴(hear, said, turn, talk)뿐이다 — 간판 읽기(read)는 답을 받은 뒤에 소리를 낸다', () => {
  const heard = new Set(['hear', 'said', 'turn', 'talk']);
  for (const it of bank) assert.equal(it.audioRequired, heard.has(parseKey(it.itemKey).kind), it.itemKey);
  const reads = bank.filter((it) => parseKey(it.itemKey).kind === 'read');
  assert.ok(reads.length > 60 && reads.every((it) => it.audioRequired === false));
});

test('뜻 표시: 첫 주의 뜻과 거리의 뜻이 갈리는 낱말만 표시가 있고, 한 열쇠에 한 말의 뜻풀이는 하나다', () => {
  assert.deepEqual([...SPLIT].sort(), Object.keys(FIRST_SENSE).sort(), '자료로 구한 낱말 = 화면의 뜻 표시 표');
  for (const [key, { glosses }] of all.keys) for (const [L, set] of glosses) assert.equal(set.size, 1, `${parseKey(key).text}(${L}) 뜻풀이 ${[...set].join(' · ')}`);
  const marked = bank.filter((it) => parseKey(it.itemKey).sense).map((it) => parseKey(it.itemKey));
  assert.deepEqual(marked.map((p) => `${p.kind}:${p.text}_${p.sense}`).sort(), [...SPLIT].flatMap((ko) => [`said:${ko}_1`, `word:${ko}_1`]).sort());
  for (const p of marked) {
    const it = bankOf.get(itemFor(p.kind, p.text, 'single-choice', p.sense).itemKey);
    assert.ok(it, `${p.text}_${p.sense}`);
    assert.equal(it.itemKey, `${itemFor(p.kind, p.text, 'single-choice').itemKey}_1`, '표시는 열쇠 끝에만 붙는다');
    assert.equal(it.difficulty, itemFor(p.kind, p.text, 'single-choice').difficulty, '난도는 글로 잰다');
  }
});

test('개_1과 개는 다른 열쇠이고 다른 단위다 — 첫 주의 개는 거리의 세는 말 개 단위를 받지 않는다', () => {
  for (const kind of ['word', 'said']) {
    const first = itemFor(kind, '개', 'single-choice', '1'), counter = itemFor(kind, '개', 'single-choice');
    assert.notEqual(first.itemKey, counter.itemKey);
    assert.notDeepEqual(first.units, counter.units);
    assert.ok(bankOf.has(first.itemKey), first.itemKey);
    assert.deepEqual(parseKey(first.itemKey), { kind, text: '개', sense: '1' });
    assert.deepEqual(parseKey(counter.itemKey), { kind, text: '개' });
    for (const unit of counter.units) assert.ok(!first.units.includes(unit), unit);
  }
  // 세는 말 개는 거리의 말(두 개, 빵 두 개 주세요) 안에서 그 단위로 든다
  assert.ok(bank.some((it) => parseKey(it.itemKey).text.includes('두 개') && it.units.some((u) => itemFor('word', '개', 'single-choice').units.includes(u))));
});

test('이미 읽어요의 다섯 낱말은 week.mjs 원문과 같고 은행에 읽기 문항으로 있다', () => {
  assert.deepEqual([...PROOF_WORDS], proofWords());
  for (const w of PROOF_WORDS) assert.ok(bankOf.has(itemOf({ kind: 'read', text: w, units: atlasUnits(w), format: 'single-choice' }).itemKey), w);
});

test('은행 짓기의 멈춤 둘 — 같은 열쇠가 두 자리에서 다른 단위로, 같은 열쇠에 한 말의 뜻풀이가 둘', () => {
  const use = (units, extra = {}) => ({ item: itemOf({ kind: 'word', text: '개', units }), calc: 'street', lang: 'mn', where: 'x', gloss: null, ...extra });
  assert.throws(() => settle([use(['ko.word.w0041']), use([])]), BankError);
  assert.throws(() => settle([use([], { gloss: 'нохой' }), use([], { gloss: 'ширхэг' })]), BankError);
  assert.equal(settle([use([], { gloss: 'нохой' }), use([], { gloss: 'dog', lang: 'en' })]).length, 1);
});

/* ── 판의 경계: 한 걸음이 낼 수 있는 가장 많은 문항 수 ── */
test('아침 길의 후보 수는 화면과 은행이 같은 셈을 쓴다 — 만난 말은 모두 들고 첫 주 낱말이 서른여섯 자리는 받는다', () => {
  assert.match(src('street-steps.mjs'), /slice\(0, recallPool\(met\)\)/);
  for (let day = WEEK + 2; day <= BUILT + 1; day += 1) { const { met } = recallWords(day, 'mn'); assert.equal(recallPool(met), Math.max(120, met.length + 36), `Day ${day}`); }
});

test('maxAsks: 지은 모든 Day의 모든 걸음에서 0 이상의 정수다 — 묻지 않는 걸음은 0, 다시 걷기도 같다, 없는 걸음은 RangeError', () => {
  for (const L of LANGS)
    for (let day = 1; day <= BUILT; day += 1) {
      const steps = stepsOf(day, L);
      steps.forEach(([kind], k) => {
        const n = maxAsks(day, k, { lang: L });
        assert.ok(Number.isInteger(n) && n >= 0, `Day ${day} ${L} ${k}:${kind} ${n}`);
        assert.equal(maxAsks(day, k, { lang: L, again: true }), n);
        if (QUIET.has(kind)) assert.equal(n, 0, `Day ${day} ${k}:${kind}`);
      });
      assert.throws(() => maxAsks(day, steps.length, { lang: L }), RangeError);
      assert.throws(() => maxAsks(day, -1, { lang: L }), RangeError);
    }
});

test('maxAsks: 자료로 셀 수 있는 걸음은 손으로 센 값과 같다', () => {
  const at = (day, kind, nth = 0) => stepsOf(day, 'mn').map(([x], k) => [x, k]).filter(([x]) => x === kind)[nth][1];
  // [Day, 걸음 꼴, 그 꼴의 몇째, 손으로 센 값, 센 것]
  const COUNTED = [
    [1, 'ladder', 0, 3, '곰 공 강'],
    [2, 'morning', 0, 7, '처음 보는 낱말 넷과 어제 낱말 다섯에서 다섯 차례, 놓친 것 다시 둘'],
    [2, 'rows', 0, 2, '로마 하나, 시카고 하나'],
    [7, 'street', 0, 7, '간판 일곱'],
    [8, 'recall', 0, 10, '차례 8(n 없음) + 다시 만나기 2'],
    [9, 'recall', 0, 12, '차례 10 + 2'],
    [14, 'recall', 0, 14, '차례 12 + 2'],
    [8, 'night', 0, 8, '목록 여덟, 창 여덟'],
    [8, 'talk', 0, 1, '점원 말, 고르기 하나, 비우기, 가리키기'],
    [14, 'talk', 0, 6, '고르기 넷, 정해진 주문 하나, 값 듣기 하나'],
    [11, 'digits', 0, 5, 'rounds 5'],
    [11, 'cards', 0, 4, '값표 넷, rounds 4'],
    [11, 'asks', 0, 6, '물건 셋마다 묻는 말 짓기와 값 듣기'],
    [11, 'ending', 0, 4, '커피 물 주스 삼천 원'],
    [12, 'call', 0, 3, '27, 68, 94'],
    [15, 'tags', 0, 0, '이름표 읽기만(rounds 없음)'],
    [21, 'quiz', 0, 4, '듣기 둘, 읽기 둘'],
    [22, 'recall', 0, 7, '짧은 하루의 차례 5 + 다시 만나기 2'],
    [22, 'have', 0, 3, '손님 셋'],
    [22, 'talk', 1, 4, '묻는 말 짓기, 할인 카드 고르기, 값 듣기, 카드 고르기'],
    [26, 'ending', 0, 4, '수건 샴푸 커피 빵'],
    [28, 'talk', 0, 6, '주문 둘, 짓기 둘, 값 듣기, 카드 고르기'],
    [43, 'map', 0, 2, '듣고 찾는 역 둘(길 고르기는 묻는 것이 아니다)'],
    [45, 'clock', 0, 0, '시각 표 읽기'],
    [45, 'talk', 0, 1, '안내 창구에서 듣고 시각 고르기'],
    [45, 'talk', 1, 1, '광장에서 시각 짓기'],
    [46, 'talk', 1, 2, '묻는 말 짓기, 듣고 뜻 고르기'],
    [47, 'ride', 0, 4, '정거장 셋과 열리는 문'],
    [49, 'way', 0, 3, '묻는 말 짓기와 갈림길 둘'],
    [50, 'memo', 0, 0, '목록의 줄 펴기'],
    [50, 'cart', 0, 2, '과일 둘의 값'],
    [51, 'offer', 0, 2, '권하는 고추 둘'],
    [52, 'wipe', 0, 2, '친구 둘의 글'],
    [54, 'chat', 0, 2, '친구 넷의 문자에서 둘'],
    [55, 'press', 0, 2, '배우는 둘을 뺀 듣기 둘'],
    [56, 'errand', 0, 6, '부탁 글 둘과 말 짓기 넷'],
  ];
  for (const [day, kind, nth, want, why] of COUNTED) assert.equal(maxAsks(day, at(day, kind, nth), { lang: 'mn' }), want, `Day ${day} ${kind}: ${why}`);
  // 자료 길이로 정해지는 걸음은 모든 Day에서 그 길이다
  const LENGTH = { ladder: (d) => d.to.length, rows: (d) => d.asks.reduce((s, [, want]) => s + want.length, 0), serve: (d) => d.rounds.length, have: (d) => d.rounds.length, ending: (d) => d.items.length,
    call: (d) => d.rounds.length, map: (d) => d.rounds.length, span: (d) => d.rounds.length, ride: (d) => d.stops.length + (d.door ? 1 : 0), quiz: (d) => d.items.length, tags: (d) => (d.rounds ?? []).length, cart: (d) => d.rounds.length, offer: (d) => d.rounds.length, wipe: (d) => d.rounds.length, press: (d) => d.rounds.length, menu: (d) => (d.finds ?? []).length,
    night: (d) => Math.min(d.list.length, PICS.windows.panes.length), street: () => WEEK, stops: () => 1, what: () => 1, hear: () => 1, write: () => 1, reply: () => 1, reading: () => 1, listen: () => 1 };
  for (const L of LANGS)
    for (let day = 1; day <= BUILT; day += 1)
      stepsOf(day, L).forEach(([kind, d], k) => { if (LENGTH[kind]) assert.equal(maxAsks(day, k, { lang: L }), LENGTH[kind](d), `Day ${day} ${L} ${k}:${kind}`); });
  // 더 하기는 걸음 하나가 한 판이다
  for (const L of LANGS)
    for (let day = 1; day <= BUILT; day += 1) {
      moreOf(day).forEach(([kind, d], i) => {
        const n = maxMore(day, i, { lang: L });
        assert.ok(Number.isInteger(n) && n >= 0, `Day ${day} ${L} more ${i}:${kind} ${n}`);
        if (QUIET.has(kind)) assert.equal(n, 0, `Day ${day} more ${i}:${kind}`);
        if (LENGTH[kind]) assert.equal(n, LENGTH[kind](d), `Day ${day} more ${i}:${kind}`);
      });
      assert.throws(() => maxMore(day, moreOf(day).length, { lang: L }), RangeError);
    }
  // 엔진이 고르는 길(아침 길, 거리 복습)은 놓친 문항을 거듭 낼 수 있어 후보가 적어도 차례마다 낸다(tests/mongle-app-picks.test.mjs).
  // 그래서 판 길이는 후보 수와 상관없이 차례 수에 다시 만나기 두 차례를 더한 값이고, 후보가 없으면 0이다
  const TURNS = { morning: 5, return: 6 };
  for (const L of LANGS)
    for (let day = 1; day <= BUILT; day += 1)
      stepsOf(day, L).forEach(([kind, d], k) => {
        if (kind === 'morning') {
          const n = Object.keys(d.fresh ?? {}).length + Object.keys(d.again ?? {}).length;
          assert.equal(maxAsks(day, k, { lang: L }), n ? TURNS[d.order ?? 'morning'] + 2 : 0, `Day ${day} ${L} ${k}:morning`);
        }
        if (kind === 'recall') {
          const { met, known } = recallWords(day, L);
          assert.equal(maxAsks(day, k, { lang: L }), met.length + known.length ? (d.n ?? 8) + 2 : 0, `Day ${day} ${L} ${k}:recall`);
        }
      });
});
