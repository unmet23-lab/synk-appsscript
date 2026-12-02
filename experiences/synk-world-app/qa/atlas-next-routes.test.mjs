// 4-6e-2 길 표(단계4_계획 §25-3 불변식 다 — world-home-games.mjs createRoutes · routeFrom)와 홈 숙제 줄의 길(world-today.mjs homeworkActivities)을
// 본다. 진짜 엔진 코치(손님 메모리 저장소) · 진짜 지도 조각 · 진짜 짧은 연습 풀로 돈다. 셸의 배선(계획 · 홈 · 내 위치가 같은 길 표 한 벌을 읽음)은
// qa/atlas-next-routes-shell.test.mjs가 본다. 변형 시험(qa/today-mutants.mjs)은 깬 사본을 SYNK_HOME_GAMES_MODULE · SYNK_TODAY_MODULE로 넘긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as atlas from '../../../packages/atlas/src/index.mjs';
import { sliceOf } from '../../../packages/atlas/tools/map-ship.mjs';
import { worldPosition } from '../world-position-kit.mjs';
import { homeBanksOf } from '../world-atlas-next.mjs';
import { createPracticeNextSession } from '../world-practice-next.mjs';
import { servableItems } from '../world-position-next.mjs';

const moduleOf = (name, fallback) => (process.env[name] ? pathToFileURL(process.env[name]).href : new URL(fallback, import.meta.url).href);
const HG = await import(moduleOf('SYNK_HOME_GAMES_MODULE', '../world-home-games.mjs'));
const { todayActivities, HOMEWORK_PREFIX } = await import(moduleOf('SYNK_TODAY_MODULE', '../world-today.mjs'));
const { createRoutes, routeFrom, homeGames } = HG;

const readJson = url => JSON.parse(fs.readFileSync(new URL(url, import.meta.url), 'utf8'));
const INDEX = readJson('../../../packages/atlas/map/index.json');
const UNITS = readJson('../../../packages/atlas/map/units.json');
const WORDS = readJson('../../../packages/atlas/map/words.json');
worldPosition.topik.use(readJson('../world-topik-items.json'));
const PRACTICE = worldPosition.practice.pool;
const DIAGNOSTIC = worldPosition.items;
const MOCK = worldPosition.mock.pool;
const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 10, 18, 1, 0, 0);
const listening = item => item.audioRequired ?? item.modality === 'listening';
const PLAYS = { allowedPlays: () => 2, nextPlay: () => 'first' };
const DETAIL = 'ko.listening.detail';
// 바람길 듣기 확인의 ko.listening.detail 네 문항은 단위가 모두 G211이다 — 이 단위가 든 짧은 연습 문항(읽기)을 놓치면 넷이 함께 돌아온다.
const G211_READING = 'blank-slice.e06.v2';
// 리듬 t0q0(ko.listening.detail 두 문항)의 단위 G302가 든 짧은 연습 문항(읽기).
const G302_READING = 'blank-slice.e07.v2';

let stores = 0;
async function homeCoach({ start = T0 } = {}) {
  stores += 1;
  let now = start;
  const banks = homeBanksOf(PRACTICE);
  const coach = atlas.createCoach({
    gameId: 'world-home',
    mapData: { index: banks.map(bank => sliceOf(INDEX, bank, WORDS)), units: UNITS, words: WORDS },
    dayOffset: 540,
    host: { guest: true, port: atlas.memoryPort(), key: `synk-atlas:routes-${process.pid}-${stores}`, now: () => now },
  });
  await coach.ready;
  return { coach, time: { advance: ms => (now += ms), get t() { return now; } } };
}
async function answer(coach, item, correct = true) {
  const pid = coach.present({ itemKey: item.itemKey });
  if (listening(item)) coach.delivery(pid, { audio: 'completed' });
  await coach.answer(pid, { correct, assessable: true }).stored;
}
// 띄우기만 하고 닫는다(답 없음) — 저장이 끝나야 묶음 만남에 비친다.
async function showOnly(coach, item) {
  coach.present({ itemKey: item.itemKey });
  await new Promise(resolve => setTimeout(resolve, 15));
}
const itemOf = key => PRACTICE.find(item => item.itemKey === key);
const gamesNow = (options = {}) => homeGames({ progress: {}, settings: { targetGrade: 2 }, storage: null, ...options });
const routesOf = (coach, options = {}) =>
  createRoutes({ coach, diagnostic: DIAGNOSTIC, practice: PRACTICE, mock: MOCK, games: gamesNow(), itemUnits: key => coach.itemUnits(key), ...options });
// 씨앗을 고정한 의사 난수(mulberry32).
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('안쪽 함수(routeFrom)는 그 능력 밖의 문항을 받으면 던진다 — 다른 능력의 짧은 연습 문항도, 게임 문항도(설계 주인 25-12의 10)', () => {
  const own = PRACTICE.find(item => item.skillId === DETAIL);
  const other = PRACTICE.find(item => item.skillId === 'ko.reading.detail');
  const [runner] = gamesNow();
  const foreignGame = runner.items.find(item => item.skillId !== DETAIL);
  const ownGame = runner.items.find(item => item.skillId === DETAIL);
  assert.equal(routeFrom(DETAIL, [{ kind: 'practice', item: own, fresh: true }]).route, 'practice');
  assert.throws(() => routeFrom(DETAIL, [{ kind: 'practice', item: own, fresh: true }, { kind: 'practice', item: other, fresh: true }]), TypeError, '다른 능력의 짧은 연습 문항');
  assert.throws(() => routeFrom(DETAIL, [{ kind: 'game', game: runner, item: foreignGame, fresh: true, returned: false }]), TypeError, '다른 능력의 게임 문항');
  assert.equal(routeFrom(DETAIL, [{ kind: 'game', game: runner, item: ownGame, fresh: true, returned: false }]).gameId, 'runner');
  // 짧은 연습이 먼저다 — 처음 보는 짧은 연습 문항이 하나라도 있으면 게임이 남아도 짧은 연습이다.
  const both = routeFrom(DETAIL, [
    { kind: 'game', game: runner, item: ownGame, fresh: true, returned: false },
    { kind: 'practice', item: own, fresh: true },
  ]);
  assert.equal(both.route, 'practice');
  assert.deepEqual(both.games.map(game => game.gameId), ['runner'], '게임 차례는 함께 낸다(계획의 듣기 근거)');
});

test('길 표는 묶음 만남 한 번에 진단 · 짧은 연습 · 시험 형식 · 게임 · 입장 검사를 이 차례로 묻고, 만남 줄을 갈래마다 그 풀의 길이로 낸다', async () => {
  const { coach } = await homeCoach();
  const asked = [];
  const sent = [];
  const counting = { ...coach, exposures: items => (asked.push(items.length), sent.push(items.map(item => item.itemKey)), coach.exposures(items)) };
  const games = gamesNow();
  const gameItems = games.flatMap(game => game.items);
  // 입장 검사 은행의 문항 가운데 다른 풀에 없는 것이고 하나는 이미 만났다 — 어느 풀의 앞 · 끝에서 자른 만남과도 다르다(사슬 -c GB4 · -d GA4).
  const used = new Set([...DIAGNOSTIC, ...PRACTICE, ...MOCK, ...gameItems].map(item => item.itemKey));
  const col = name => INDEX.fields.indexOf(name);
  const entry = INDEX.items
    .filter(row => row[col('bank')] === 'entry-check' && String(row[col('skillId')]).includes('.reading.') && !used.has(row[col('itemKey')]))
    .slice(0, 3)
    .map(row => ({ itemKey: row[col('itemKey')], skillId: row[col('skillId')], modality: 'reading' }));
  assert.equal(entry.length, 3);
  await answer(coach, entry[1]);
  // 진단 · 짧은 연습 · 시험 형식 풀의 첫 문항과 끝 문항도 답해 둔다 — 자르는 자리가 한 칸 어긋나면 그 몫의 줄이 달라진다(5-3 ② m 검수 Fable F5).
  for (const pool of [DIAGNOSTIC, PRACTICE, MOCK]) for (const item of [pool[0], pool.at(-1)]) await answer(coach, item);
  for (const [name, pool] of Object.entries({ DIAGNOSTIC, PRACTICE, MOCK, gameItems }))
    for (const part of [pool.slice(0, 3), pool.slice(-3)]) assert.notDeepEqual(coach.exposures(entry), coach.exposures(part), `${name} 묶음의 만남과 다르다`);
  const routes = createRoutes({ coach: counting, diagnostic: DIAGNOSTIC, practice: PRACTICE, mock: MOCK, entry, games, itemUnits: key => coach.itemUnits(key) });
  assert.deepEqual(asked, [DIAGNOSTIC.length + PRACTICE.length + MOCK.length + gameItems.length + entry.length], '묶음 만남은 한 번');
  // 차례 그대로 — 문항과 만남 줄이 갈래마다 짝이 맞는다(4-6e-2 검수 GPT GB4).
  assert.deepEqual(sent[0], [...DIAGNOSTIC, ...PRACTICE, ...MOCK, ...gameItems, ...entry].map(item => item.itemKey), '진단 · 짧은 연습 · 시험 형식 · 게임 · 입장 검사 차례');
  const metOf = items => coach.exposures(items);
  assert.deepEqual(routes.rows.entry, metOf(entry), '입장 검사 몫의 줄은 그 문항들의 만남이다');
  assert.deepEqual(routes.rows.games, metOf(gameItems), '게임 몫의 줄은 게임 문항들의 만남이다');
  assert.deepEqual(routes.rows.mock, metOf(MOCK), '시험 형식 몫의 줄은 그 풀의 만남이다');
  assert.deepEqual(routes.rows.diagnostic, metOf(DIAGNOSTIC), '진단 몫의 줄은 그 풀의 만남이다');
  assert.deepEqual(routes.rows.practice, metOf(PRACTICE), '짧은 연습 몫의 줄은 그 풀의 만남이다');
  assert.equal(routes.rows.mock.length, MOCK.length, '시험 형식 몫은 그 풀의 길이만큼 — 「나머지 전부」가 아니다');
  assert.equal(routes.rows.games.length, gameItems.length);
  assert.equal(routes.rows.entry.length, entry.length);
  routes.routeOf(DETAIL);
  routes.routeOf('ko.reading.detail');
  assert.equal(asked.length, 1, '길을 물어도 만남을 다시 묻지 않는다');
  // 「ko.listening.word」는 짧은 연습 풀에도 홈 게임에도 문항이 없다 — 길이 없다(모자람, 옛 길과 같다 — 25-12의 2).
  const word = routes.routeOf('ko.listening.word');
  assert.equal(word.route, null);
  assert.deepEqual([word.practice.length, word.games.length], [0, 0]);
  coach.dispose();
});

test('실제 세트 ti-l-e-s01 — ti-l-e-001을 만났고 ti-l-e-002의 능력에 다른 새 문항이 없으면, 그 능력의 짧은 연습 새 문항은 0이고 길은 게임이다(v6 검토)', async () => {
  const { coach } = await homeCoach();
  const first = itemOf('topik-items.ti-l-e-001.v1');
  const second = itemOf('topik-items.ti-l-e-002.v1');
  assert.equal(first.setId, 'ti-l-e-s01');
  assert.equal(second.setId, 'ti-l-e-s01');
  assert.notEqual(first.skillId, second.skillId, '같은 세트의 다른 능력');
  const skill = second.skillId;
  await answer(coach, first);
  for (const item of PRACTICE.filter(row => row.skillId === skill && row !== second)) await answer(coach, item);
  const routes = routesOf(coach);
  const route = routes.routeOf(skill);
  assert.equal(route.practice.length, 0, '같은 세트의 다른 능력 문항을 만났으니 ti-l-e-002는 처음 보는 문항이 아니다');
  assert.equal(route.route, 'game');
  assert.equal(route.gameId, 'rhythm', '리듬 곡 문항에 그 능력의 처음 보는 문항이 남았다');
  // 실제 짧은 연습도 같은 답이다(세트는 풀 전체에서 찾는다 — 셸의 runPracticeNext와 같은 setPool).
  const session = createPracticeNextSession({ coach, pool: PRACTICE.filter(item => item.skillId === skill), setPool: PRACTICE, length: 5, plays: PLAYS });
  assert.equal(session.freshLeft(), 0);
  coach.dispose();
});

test('소리를 끈 판 — 남은 처음 보는 문항 수에 듣기 문항을 세지 않는다. 엔진 고르기가 듣기를 내지 않으므로 「N문항 더 하기」가 0문항 판으로 이어지지 않게(5-3 ② 카본 D2)', async () => {
  const { coach } = await homeCoach();
  const reading = PRACTICE.find(item => !listening(item));
  const heard = PRACTICE.find(item => listening(item));
  assert.ok(reading && heard, '읽기 · 듣기 문항이 다 있다');
  const pool = [reading, heard];
  const open = audioAvailable => createPracticeNextSession({ coach, pool, setPool: PRACTICE, length: 5, audioAvailable, plays: PLAYS });
  const on = open(true);
  assert.equal(on.freshLeft(), 2, '소리를 켠 판은 둘 다 센다');
  on.stop();
  const off = open(false);
  assert.equal(off.freshLeft(), 1, '소리를 끈 판은 읽기 문항만 센다');
  off.stop();
  await answer(coach, reading);
  const after = open(false);
  assert.equal(after.freshLeft(), 0, '듣기 문항만 남으면 0이다');
  after.stop();
  coach.dispose();
});

test('소리를 끈 판의 끝 — 다음 판이 낼 것을 물을 때 듣기 문항을 겨눌 것으로 세지 않는다. 못 낼 듣기 문항의 단위로 limited가 done이 되어 0문항 「더 하기」가 서지 않게(5-3 ② 둘째 검수 D1)', () => {
  const reading = { id: 'r.1', itemKey: 'r.1', skillId: 'ko.reading.a', modality: 'reading', audioRequired: false };
  const heard = { id: 'l.1', itemKey: 'l.1', skillId: 'ko.listening.a', modality: 'listening', audioRequired: true };
  const asked = [];
  const coach = {
    recommend: () => ({ status: 'ready', selected: reading, tier: 2, why: null, facts: {} }),
    present: () => 'p1',
    answer: () => ({ verdict: 'skipped', evidence: Promise.resolve({ independent: false, stored: true }) }),
    help: () => {},
    delivery: () => {},
    exposure: () => ({ met: false, seen: false }),
    // 듣기 문항에는 돌아온 단위가 있고(층 1), 처음 보는 읽기 문항은 하루 새 말 한도에 막혔다(none).
    plan: entries => {
      asked.push(...entries.map(entry => [entry.id, entry.candidates.map(item => item.itemKey)]));
      return entries.map(entry =>
        entry.id === 'pool' && entry.candidates.includes(heard) ? { id: 'pool', none: false, idle: false, tier: 1 } : { id: entry.id, none: true },
      );
    },
  };
  for (const [audioAvailable, kind] of [[false, 'limited'], [true, 'done']]) {
    asked.length = 0;
    const session = createPracticeNextSession({ coach, pool: [reading, heard], setPool: [reading, heard], length: 1, audioAvailable, plays: PLAYS });
    assert.ok(session.next(), '첫 문항');
    session.skip();
    assert.equal(session.next(), null);
    assert.equal(session.ending.kind, kind, audioAvailable ? '소리를 켠 판은 듣기 문항의 단위를 낼 수 있어 다음 판이 선다' : '소리를 끈 판은 듣기를 못 내 새 말 한도에 걸린 판이다');
    assert.deepEqual(asked.find(([id]) => id === 'pool')[1], audioAvailable ? ['r.1', 'l.1'] : ['r.1']);
  }
});

test('띄우기만 하고 닫은 마지막 짧은 연습 문항은 아직 처음 보는 문항이다 — 길은 짧은 연습이고 실제 짧은 연습도 그 문항을 낸다(측정용 met, 화면용 seen이 아니다)', async () => {
  const { coach } = await homeCoach();
  const skill = 'ko2.reading.structure';
  const items = PRACTICE.filter(item => item.skillId === skill);
  const last = items.at(-1);
  for (const item of items.slice(0, -1)) await answer(coach, item);
  await showOnly(coach, last);
  const routes = routesOf(coach);
  assert.equal(routes.rows.practice[PRACTICE.indexOf(last)].seen, true, '화면용으로는 봤다');
  const route = routes.routeOf(skill);
  assert.deepEqual(route.practice, [last]);
  assert.equal(route.route, 'practice');
  const session = createPracticeNextSession({ coach, pool: items, setPool: PRACTICE, length: 5, plays: PLAYS });
  assert.equal(session.freshLeft(), 1);
  coach.dispose();
});

// 처음 보는 문항 목록을 짧은 연습이 낼 수 있는 수로 센다 — 지문 세트마다, 계열(familyKey — 없으면 문항 열쇠)마다 한 번(world-practice-next.mjs
// freshLeft와 같은 셈). 한 답이 그 세트 · 계열의 다른 문항을 처음 보는 문항에서 뺀다.
const slotsOf = items => {
  const sets = new Set();
  const families = new Set();
  let count = 0;
  for (const item of items) {
    const family = item.familyKey || item.itemKey;
    if (sets.has(item.setId) || families.has(family)) continue;
    if (item.setId) sets.add(item.setId);
    families.add(family);
    count += 1;
  }
  return count;
};

test('대조 시험 — 씨앗을 고정한 무작위 기억 상태 여럿에서, 길 표가 「짧은 연습」이라고 한 능력은 실제 짧은 연습의 freshLeft()가 1 이상이고 아니면 0이다(설계 주인 25-12의 12 · 14). 길 표는 그날의 새 말 한도를 보지 않아 한도에 걸리지 않는 판(more)의 셈과 견주고, 보통 판의 셈은 그보다 크지 않다(i 검수 GN253)', async () => {
  const skills = [...new Set(PRACTICE.map(item => item.skillId))].sort();
  const seen = { practice: 0, other: 0, limited: 0, shut: 0 };
  for (const seed of [11, 23, 37, 41, 53, 67]) {
    const random = seeded(seed);
    const { coach } = await homeCoach();
    // 능력 넷을 골라 문항마다 답 · 띄우기만 · 그대로를 무작위로 — 첫째는 세트가 있는 TOPIK I 듣기 능력이고 문항을 거의 다 쓴다(남는 것은 띄우기만 한
    // 문항뿐일 수 있다).
    const exhausted = skills.filter(id => /^ko\.listening\./.test(id))[Math.floor(random() * 7)];
    const picked = new Set([exhausted]);
    while (picked.size < 4) picked.add(skills[Math.floor(random() * skills.length)]);
    for (const item of PRACTICE.filter(row => picked.has(row.skillId))) {
      const roll = random();
      if (roll < (item.skillId === exhausted ? 0.9 : 0.6)) await answer(coach, item, random() < 0.8);
      else if (roll < (item.skillId === exhausted ? 0.97 : 0.75)) coach.present({ itemKey: item.itemKey });
    }
    await new Promise(resolve => setTimeout(resolve, 20));
    const routes = routesOf(coach);
    for (const skill of skills) {
      const route = routes.routeOf(skill);
      // 길 표는 그날의 새 말 한도를 보지 않는다 — 견주는 수는 그 한도에 걸리지 않는 「새 말 더 배우기」 판(more)의 freshLeft다. 보통 판의
      // freshLeft는 코치가 오늘 낼 수 있는 문항만 세어 그보다 크지 않다(i 검수 GN253). 이 장면은 한 시각에 답을 몰아 그날 한도에 닿는다.
      const open = more => createPracticeNextSession({ coach, pool: PRACTICE.filter(item => item.skillId === skill), setPool: PRACTICE, length: 5, more, plays: PLAYS });
      const left = open(true).freshLeft();
      const today = open(false).freshLeft();
      assert.equal(route.route === 'practice', left >= 1, `씨앗 ${seed} · ${skill} — 길 ${route.route} · freshLeft ${left}`);
      // 처음 보는가는 같은 판정(practiceFresh)이다. 짧은 연습은 지문 세트 · 계열마다 한 번만 센다(freshLeft — 5-3 ② 여덟째 검수 GH2).
      assert.equal(slotsOf(route.practice), left, `씨앗 ${seed} · ${skill} — 처음 보는 문항의 세트 · 계열 수가 같다`);
      assert.ok(today <= left, `씨앗 ${seed} · ${skill} — 오늘 낼 수 있는 수 ${today}는 처음 보는 수 ${left}를 넘지 않는다`);
      // 오늘 갈 길(todayRoute — 두뇌가 오늘 낼 수 있는가로 거른 답)은 보통 판의 freshLeft와 견준다. 「짧은 연습」이면 오늘 낼 처음 보는 문항이
      // 있고, 아니면 없다(j 검수 L-2 · 대체 설계 검토 C). 물음은 계획 · 내 위치가 묻는 것과 같다(servableItems).
      const way = HG.todayRoute(route, true, servableItems(coach, route.practice.map(item => item.itemKey)));
      assert.equal(way?.route === 'practice', today >= 1, `씨앗 ${seed} · ${skill} — 오늘 길 ${way?.route ?? '없음'} · 오늘 freshLeft ${today}`);
      seen[route.route === 'practice' ? 'practice' : 'other'] += 1;
      if (today < left) seen.limited += 1;
      if (route.route === 'practice' && way?.route !== 'practice') seen.shut += 1;
    }
    coach.dispose();
  }
  // 한도에 걸려 처음 보는 짧은 연습이 모두 막힌 능력(길은 짧은 연습인데 오늘 길은 아님)도 나와야 오늘 거름을 견준 것이다.
  assert.ok(seen.practice > 0 && seen.other > 0 && seen.limited > 0 && seen.shut > 0, `두 갈래가 모두 나오고 한도에 걸린 능력 · 모두 막힌 능력도 있다 — ${JSON.stringify(seen)}`);
});

test('게임 길 — 처음 보는 문항이 남은 게임의 차례. 앞 게임의 처음 보는 문항이 모두 돌아온 단위에 걸리면 뒤 게임이 앞으로 오고, 돌아온 단위는 물을 때마다 읽는다(v7 검토)', async () => {
  const { coach, time } = await homeCoach();
  // 짧은 연습 풀에서 이 능력을 빼 게임 길만 본다(셸 시험은 실제 풀로 같은 장면을 본다).
  const practice = PRACTICE.filter(item => item.skillId !== DETAIL);
  await answer(coach, itemOf(G211_READING), false);
  const routes = routesOf(coach, { practice });
  const before = routes.routeOf(DETAIL);
  assert.equal(before.route, 'game');
  assert.deepEqual(before.games.map(game => game.gameId), ['runner', 'rhythm'], '돌아온 단위가 없으면 목록 차례');
  assert.equal(before.gameId, 'runner');
  // 시각만 지난다(쓰기 · 받기 알림 없음) — 같은 길 표에 다시 묻는다.
  for (let hours = 0; hours < 48 && !coach.due().some(row => row.unit === 'ko.grammar.G211'); hours += 1) time.advance(HOUR);
  assert.ok(coach.due().some(row => row.unit === 'ko.grammar.G211'), 'G211이 돌아왔다');
  const after = routes.routeOf(DETAIL);
  assert.deepEqual(after.games.map(game => [game.gameId, game.left > 0]), [['rhythm', true], ['runner', false]], '바람길의 처음 보는 문항이 모두 돌아온 단위에 걸렸다');
  assert.equal(after.gameId, 'rhythm');
  assert.equal(after.games[1].items.length, 4, '돌아온 단위에 걸린 문항도 처음 보는 문항이다(그날 복습 칸이 맡는다)');
  coach.dispose();
});

// 단위 읽기가 한 번 던지면 그 빈 답을 길 표에 묵히지 않는다 — 다음 그리기(새 reader)에서 다시 읽는다. 묵히면 돌아온 단위가 든 처음 보는 문항이
// 숙제 후보에 남았다(5-3 ② m 검수 GPT GS1).
test('길 표 — 문항의 단위 읽기가 한 번 던져도 다음 그리기에서 다시 읽는다: 돌아온 단위가 든 처음 보는 문항을 그날 복습 몫으로 가른다(m 검수 GPT GS1)', async () => {
  const { coach, time } = await homeCoach();
  const practice = PRACTICE.filter(item => item.skillId !== DETAIL);
  await answer(coach, itemOf(G211_READING), false);
  for (let hours = 0; hours < 48 && !coach.due().some(row => row.unit === 'ko.grammar.G211'); hours += 1) time.advance(HOUR);
  assert.ok(coach.due().some(row => row.unit === 'ko.grammar.G211'), 'G211이 돌아왔다');
  const failed = new Set();
  const itemUnits = key => {
    if (!failed.has(key)) {
      failed.add(key);
      throw Error('units failed');
    }
    return coach.itemUnits(key);
  };
  const routes = routesOf(coach, { practice, itemUnits });
  assert.equal(routes.reader()(DETAIL).gameId, 'runner', '첫 그리기 — 단위를 읽지 못해 돌아온 단위를 모른다');
  const again = routes.reader()(DETAIL);
  assert.equal(again.gameId, 'rhythm', '다음 그리기 — 다시 읽어 바람길의 처음 보는 문항이 모두 돌아온 단위에 걸린다');
  assert.equal(again.games.find(game => game.gameId === 'runner').left, 0);
  coach.dispose();
});

test('게임 문항의 처음 보는가는 묶음 만남의 게임 몫(seen === false)이다 — 띄우기만 하고 닫은 게임 문항은 처음이 아니다(셋째 판 확인 N1)', async () => {
  const { coach } = await homeCoach();
  const practice = PRACTICE.filter(item => item.skillId !== DETAIL);
  const [runner] = gamesNow();
  const shown = runner.items.filter(item => item.skillId === DETAIL);
  // 바람길의 이 능력 문항을 모두 띄우기만 한다 — 바람길은 이 능력의 게임 길에서 빠진다.
  for (const item of shown) coach.present({ itemKey: item.itemKey });
  await new Promise(resolve => setTimeout(resolve, 20));
  const route = createRoutes({ coach, practice, games: gamesNow(), itemUnits: key => coach.itemUnits(key) }).routeOf(DETAIL);
  assert.deepEqual(route.games.map(game => game.gameId), ['rhythm']);
  assert.equal(route.gameId, 'rhythm');
  coach.dispose();
});

// 홈 숙제 줄(§25-3 「네 화면」 — homeworkActivities). 계획이 낸 숙제 줄을 그대로 넘긴다.
// servable: 두뇌가 오늘 낼 수 있는 문항(열쇠 → 참 · 거짓) — 홈이 짧은 연습 줄과 함께 한 번 묻는 표(j 설계 검토 B)를 숙제 줄도 읽는다.
const homeworkOf = (routes, coach, rows, settings = {}, dueUnits = null, servable = null) =>
  todayActivities({
    settings,
    engine: true,
    pool: PRACTICE,
    dueUnits: dueUnits ?? new Set(coach.due().map(row => row.unit)),
    itemUnits: key => coach.itemUnits(key),
    week: { examPlan: { homework: rows }, routes },
    labels: id => id,
    ...(servable ? { servable } : {}),
  }).filter(act => act.role === 'homework');

test('홈 숙제 줄은 그 능력의 길로 연다 — 게임 길이면 그 게임의 처음 보는 문항 가운데 돌아온 단위가 든 것을 뺀 것이 후보이고, 활동 id는 그대로다', async () => {
  const { coach, time } = await homeCoach();
  const practice = PRACTICE.filter(item => item.skillId !== DETAIL);
  await answer(coach, itemOf(G211_READING), false);
  await answer(coach, itemOf(G302_READING), false);
  for (let hours = 0; hours < 48 && !['ko.grammar.G211', 'ko.grammar.G302'].every(unit => coach.due().some(row => row.unit === unit)); hours += 1)
    time.advance(HOUR);
  const routes = routesOf(coach, { practice });
  const route = routes.routeOf(DETAIL);
  assert.equal(route.gameId, 'rhythm', '바람길은 모두 돌아온 단위에 걸렸다');
  const row = { skillId: DETAIL, domain: 'listening', status: 'missed', fresh: 0, activities: route.games.map(game => game.id) };
  const [act] = homeworkOf(routes, coach, [row]);
  assert.equal(act.plan.id, `${HOMEWORK_PREFIX}${DETAIL}`, '활동 id는 길과 상관없이 그대로');
  assert.equal(act.open.route, 'game');
  assert.equal(act.open.gameId, 'rhythm', '단추는 셸의 짧은 이름으로 연다');
  assert.equal(act.kind, 'new', '오늘 공부 칸');
  const keys = act.plan.candidates.map(candidate => candidate.itemKey);
  const rhythm = route.games[0].items.map(item => item.itemKey);
  assert.ok(keys.length > 0 && keys.length < rhythm.length);
  assert.ok(keys.every(key => rhythm.includes(key)), '그 게임의 처음 보는 문항');
  assert.ok(!keys.some(key => /t0q0/.test(key)), '돌아온 단위(G302)가 든 문항은 뺀다 — 그날 복습 칸이 맡는다');
  assert.deepEqual(act.plan.facts.goals, [{ kind: 'homework', skill: DETAIL, status: 'missed' }]);
  // 소리를 끈 날은 잠근다(풀어서 한 번 더 셈할 몫을 든다).
  const [locked] = homeworkOf(routes, coach, [row], { audio: 'off' });
  assert.equal(locked.blocked, 'audio.unavailable');
  assert.equal(locked.open.route, 'game');
  assert.equal(locked.unlocked.candidates.length, keys.length);
  // 모든 게임의 처음 보는 문항이 돌아온 단위에 걸린 날 — 후보가 없다(줄이 서지 않고 계획 판 단추만 남는다, 25-12의 9).
  // 돌아온 단위의 판정은 길 답이 싣는 것 하나다(설계 주인 11-30 22시 10분) — 그날을 홈 코치의 due로 흉내 내 길 표를 짓는다(앞에는 todayActivities의
  // dueUnits로만 흉내 냈다 — 이제 홈은 따로 다시 판정하지 않는다).
  const allDue = new Set([...route.games.flatMap(game => game.items.flatMap(item => coach.itemUnits(item.itemKey).map(unit => unit.unit)))]);
  const dryRoutes = routesOf({ ...coach, due: () => [...allDue].map(unit => ({ unit })) }, { practice });
  const [dry] = homeworkOf(dryRoutes, coach, [row], {}, allDue);
  assert.equal(dry.plan.candidates.length, 0);
  coach.dispose();
});

test('홈 숙제 줄 — 짧은 연습 길이면 그 능력의 처음 보는 짧은 연습 문항(실제 짧은 연습의 판정)이 후보다. 소리를 끈 날 처음 보는 짧은 연습이 남은 듣기 숙제는 짧은 연습 길로 잠긴다(계획의 fresh로 가르지 않는다)', async () => {
  const { coach } = await homeCoach();
  const routes = routesOf(coach);
  const route = routes.routeOf(DETAIL);
  assert.equal(route.route, 'practice');
  // 소리를 끈 날 계획은 듣기 짧은 연습을 세지 않아 숙제 줄의 fresh가 0이다 — 그래도 길은 짧은 연습이다.
  const row = { skillId: DETAIL, domain: 'listening', status: 'missed', fresh: 0, activities: route.games.map(game => game.id) };
  const [locked] = homeworkOf(routes, coach, [row], { audio: 'off' });
  assert.equal(locked.open.route, 'practice', '짧은 연습 길로 잠긴다');
  assert.equal(locked.blocked, 'audio.unavailable');
  const [open] = homeworkOf(routes, coach, [{ ...row, fresh: route.practice.length }]);
  assert.equal(open.open.route, 'practice');
  assert.deepEqual(open.plan.candidates.map(candidate => candidate.itemKey), route.practice.map(item => item.itemKey));
  // 띄우기만 한 문항(화면용 seen)도 후보다 — 실제 짧은 연습이 그 문항을 낸다.
  const shown = route.practice[0];
  await showOnly(coach, shown);
  const again = routesOf(coach);
  const [after] = homeworkOf(again, coach, [{ ...row, fresh: 1 }]);
  assert.ok(after.plan.candidates.some(candidate => candidate.itemKey === shown.itemKey));
  coach.dispose();
});

// 오늘 갈 길(todayRoute — 5-3 ② j 검수 L-2 · 대체 설계 검토 C): 계획 판 단추 · 「이 항목 연습하기」 · 홈 숙제 줄이 부르는 함수 하나다. 처음 보는
// 짧은 연습이 있어도 두뇌가 오늘 어느 것도 내지 않으면(시험 형식으로 그날 새 단위를 다 연 날) 짧은 연습이 아니다.
test('오늘 갈 길(todayRoute) — 소리 거름 뒤 처음 보는 짧은 연습 가운데 두뇌가 오늘 낼 수 있는 것이 있으면 짧은 연습, 없으면 소리를 켠 날 그 길의 첫 게임, 그것도 없으면 길이 없다. 낼 수 있는지 모르면 막지 않는다(j 검수 L-2)', () => {
  const { todayRoute } = HG;
  const heard = { itemKey: 'p.heard', skillId: DETAIL, modality: 'listening' };
  const read = { itemKey: 'p.read', skillId: DETAIL, modality: 'reading', audioRequired: false };
  const runner = { id: 'world.play.runner', gameId: 'runner', open: {} };
  const rhythm = { id: 'world.play.rhythm', gameId: 'rhythm', open: {} };
  const playing = [
    { kind: 'game', game: runner, item: { itemKey: 'g.1', skillId: DETAIL }, fresh: true, returned: false },
    { kind: 'game', game: rhythm, item: { itemKey: 'g.2', skillId: DETAIL }, fresh: true, returned: false },
  ];
  const route = routeFrom(DETAIL, [{ kind: 'practice', item: heard, fresh: true }, { kind: 'practice', item: read, fresh: true }, ...playing]);
  const served = (...shut) => new Map([heard, read].map(item => [item.itemKey, !shut.includes(item.itemKey)]));
  const short = way => (way ? [way.route, way.skillId, way.route === 'game' ? way.gameId : way.items.map(item => item.itemKey)] : null);
  assert.deepEqual(short(todayRoute(route, true, null)), ['practice', DETAIL, ['p.heard', 'p.read']], '낼 수 있는지 모르면 막지 않는다');
  assert.deepEqual(short(todayRoute(route, true, served())), ['practice', DETAIL, ['p.heard', 'p.read']]);
  assert.deepEqual(short(todayRoute(route, true, served('p.heard'))), ['practice', DETAIL, ['p.heard', 'p.read']], '하나라도 낼 수 있으면 짧은 연습 — 센 수는 처음 보는 수 그대로');
  assert.deepEqual(short(todayRoute(route, true, served('p.heard', 'p.read'))), ['game', DETAIL, 'runner'], '모두 막히면 그 길의 첫 게임(계획 판 단추와 같다)');
  assert.deepEqual(short(todayRoute(route, true, new Map())), ['practice', DETAIL, ['p.heard', 'p.read']], '답이 없는 문항은 막지 않는다');
  assert.deepEqual(short(todayRoute(route, false, served('p.heard'))), ['practice', DETAIL, ['p.read']], '소리를 끈 날은 소리 없이 낼 수 있는 문항만');
  assert.equal(todayRoute(route, false, served('p.read')), null, '소리를 끈 날에는 게임을 달지 않는다');
  const way = todayRoute(route, true, served('p.heard', 'p.read'));
  assert.equal(way.id, 'world.play.runner');
  assert.equal(way.game, route.games[0], '게임 길은 그 길의 첫 게임(후보 문항 포함)을 든다');
  const gamesOnly = routeFrom(DETAIL, playing);
  assert.deepEqual(short(todayRoute(gamesOnly, true, null)), ['game', DETAIL, 'runner'], '짧은 연습 새 문항이 없으면 첫 게임');
  assert.equal(todayRoute(gamesOnly, false, null), null);
  assert.equal(todayRoute(routeFrom(DETAIL, [{ kind: 'practice', item: heard, fresh: true }]), true, served('p.heard')), null, '게임이 없으면 길이 없다');
  assert.equal(todayRoute(routeFrom(DETAIL, []), true, null), null);
  assert.equal(todayRoute(null), null);
  assert.equal(todayRoute({ route: 'practice', practice: [read] }, true, null).route, 'practice', '앞 공개판 셸의 숙제 길(게임 없음)도 받는다');
  // 셸은 world-home-games.mjs를 부르지 않고 길 표로 받는다.
  assert.equal(createRoutes({ coach: { exposures: items => items.map(() => null) } }).today, todayRoute, '길 표가 todayRoute를 싣는다');
});

test('홈 숙제 줄도 오늘 갈 길로 연다 — 처음 보는 짧은 연습이 있어도 두뇌가 오늘 어느 것도 내지 않으면 계획 판 단추와 같은 그 길의 첫 게임이다. 낼 수 있는지 모르면 지금처럼 짧은 연습이다(j 검수 L-2)', async () => {
  const { coach } = await homeCoach();
  const routes = routesOf(coach);
  const route = routes.routeOf(DETAIL);
  assert.equal(route.route, 'practice', '장면의 전제 — 처음 보는 짧은 연습이 남았다');
  assert.ok(route.games.length > 0, '장면의 전제 — 그 길에 게임이 있다');
  const row = { skillId: DETAIL, domain: 'listening', status: 'missed', fresh: 0, activities: route.games.map(game => game.id) };
  const shut = new Set(route.practice.map(item => item.itemKey));
  const [blocked] = homeworkOf(routes, coach, [row], {}, null, keys => new Map(keys.map(key => [key, !shut.has(key)])));
  assert.equal(blocked.open.route, 'game', '오늘 낼 짧은 연습이 없으면 게임');
  assert.equal(blocked.open.gameId, route.games[0].gameId, '그 길의 첫 게임');
  assert.equal(blocked.plan.id, `${HOMEWORK_PREFIX}${DETAIL}`, '활동 id는 그대로');
  assert.ok(blocked.plan.candidates.length > 0 && blocked.plan.candidates.every(candidate => route.games[0].items.some(item => item.itemKey === candidate.itemKey)), '그 게임의 처음 보는 문항이 후보다');
  const [open] = homeworkOf(routes, coach, [row], {}, null, keys => new Map(keys.map(key => [key, true])));
  assert.equal(open.open.route, 'practice', '낼 수 있는 문항이 있으면 짧은 연습');
  const [unknown] = homeworkOf(routes, coach, [row]);
  assert.equal(unknown.open.route, 'practice', '낼 수 있는지 모르면 지금처럼 짧은 연습');
  // 소리를 끈 날 — 길은 오늘 거름으로 고르고 잠금은 활동이 한다(짧은 연습 길이면 짧은 연습으로 잠긴다)
  const [quiet] = homeworkOf(routes, coach, [row], { audio: 'off' }, null, keys => new Map(keys.map(key => [key, true])));
  assert.equal(quiet.open.route, 'practice');
  assert.equal(quiet.blocked, 'audio.unavailable');
  coach.dispose();
});

// 게임 문항의 오늘 거름(설계 주인 11-30 16시 40분 「C에 더할 것 하나」). 먼저 볼 것: 한도를 채우지 않은 날 홈 코치는 게임의 처음 보는 문항을
// 낼 수 있다고 답한다 — 답하지 못하면 게임 쪽 거름이 모든 게임을 막는다.
test('오늘 갈 길의 전제 — 한도를 채우지 않은 날 홈 코치는 게임의 처음 보는 문항을 모두 낼 수 있다고 답한다(설계 주인 11-30 16시 40분 「먼저 볼 것」)', async () => {
  const { coach } = await homeCoach();
  const routes = routesOf(coach);
  const skills = [...new Set(gamesNow().flatMap(game => game.items.map(item => item.skillId)))].sort();
  const keys = skills.flatMap(skill => routes.routeOf(skill).games.flatMap(game => game.items.map(item => item.itemKey)));
  assert.ok(keys.length >= 20, `장면의 전제 — 게임의 처음 보는 문항이 여럿이다(${keys.length})`);
  const served = servableItems(coach, keys);
  assert.ok(served instanceof Map, '두뇌가 답한다');
  assert.deepEqual(keys.filter(key => served.get(key) !== true), [], '모두 낼 수 있다');
  coach.dispose();
});

test('오늘 갈 길 — 게임 문항에도 같은 거름을 건다: 소리를 켠 날 처음 보는 문항 가운데 오늘 낼 수 있는 것이 있는 첫 게임이고, 그런 게임이 없으면 길이 없다. 낼 수 있는지 모르면 막지 않는다(설계 주인 11-30 16시 40분)', () => {
  const { todayRoute } = HG;
  const practice = { itemKey: 'p.heard', skillId: DETAIL, modality: 'listening' };
  const runner = { id: 'world.play.runner', gameId: 'runner', open: {} };
  const rhythm = { id: 'world.play.rhythm', gameId: 'rhythm', open: {} };
  const route = routeFrom(DETAIL, [
    { kind: 'practice', item: practice, fresh: true },
    { kind: 'game', game: runner, item: { itemKey: 'r.1', skillId: DETAIL }, fresh: true, returned: false },
    { kind: 'game', game: runner, item: { itemKey: 'r.2', skillId: DETAIL }, fresh: true, returned: false },
    { kind: 'game', game: rhythm, item: { itemKey: 'h.1', skillId: DETAIL }, fresh: true, returned: false },
  ]);
  const served = (...shut) => new Map(['p.heard', 'r.1', 'r.2', 'h.1'].map(key => [key, !shut.includes(key)]));
  const short = way => (way ? [way.route, way.route === 'game' ? way.gameId : way.items.length, way.games.map(game => game.gameId)] : null);
  assert.deepEqual(short(todayRoute(route, true, served())), ['practice', 1, ['runner', 'rhythm']], '길에는 오늘 낼 수 있는 게임 차례(games)도 든다');
  assert.deepEqual(short(todayRoute(route, true, served('p.heard'))), ['game', 'runner', ['runner', 'rhythm']]);
  assert.deepEqual(short(todayRoute(route, true, served('p.heard', 'r.1'))), ['game', 'runner', ['runner', 'rhythm']], '한 문항이라도 낼 수 있으면 그 게임이다');
  assert.deepEqual(short(todayRoute(route, true, served('p.heard', 'r.1', 'r.2'))), ['game', 'rhythm', ['rhythm']], '첫 게임의 새 문항이 모두 막히면 둘째 게임');
  assert.equal(todayRoute(route, true, served('p.heard', 'r.1', 'r.2', 'h.1')), null, '모든 게임이 막히면 길이 없다');
  assert.deepEqual(short(todayRoute(route, true, new Map([['p.heard', false]]))), ['game', 'runner', ['runner', 'rhythm']], '표에 없는 게임 문항은 막지 않는다');
  assert.deepEqual(short(todayRoute(route, true, served('r.1', 'r.2', 'h.1'))), ['practice', 1, []], '짧은 연습이 서면 그대로 짧은 연습이고, 게임 차례는 비었다');
  assert.equal(todayRoute(route, false, served('p.heard')), null, '소리를 끈 날에는 게임을 달지 않는다');
});

test('홈 숙제 줄의 게임 길도 오늘 거름을 탄다 — 짧은 연습과 첫 게임의 새 문항이 모두 막히면 둘째 게임을 열고, 모든 게임이 막히면 게임을 열지 않는다(설계 주인 11-30 16시 40분)', async () => {
  const { coach } = await homeCoach();
  const routes = routesOf(coach);
  const route = routes.routeOf(DETAIL);
  assert.deepEqual(route.games.map(game => game.gameId), ['runner', 'rhythm'], '장면의 전제 — 이 능력의 게임 길은 바람길 · 리듬 차례다');
  const row = { skillId: DETAIL, domain: 'listening', status: 'missed', fresh: 0, activities: route.games.map(game => game.id) };
  const shutOf = (...games) => new Set([...route.practice, ...route.games.filter(game => games.includes(game.gameId)).flatMap(game => game.items)].map(item => item.itemKey));
  const asked = [];
  const servable = shut => keys => (asked.push(keys), new Map(keys.map(key => [key, !shut.has(key)])));
  const [second] = homeworkOf(routes, coach, [row], {}, null, servable(shutOf('runner')));
  assert.ok(route.games[1].items.every(item => asked.at(-1).includes(item.itemKey)), '숙제 줄의 게임 문항도 홈의 표로 묻는다');
  assert.equal(second.open.route, 'game');
  assert.equal(second.open.gameId, 'rhythm', '첫 게임이 막히면 둘째 게임');
  assert.ok(second.plan.candidates.length > 0 && second.plan.candidates.every(candidate => route.games[1].items.some(item => item.itemKey === candidate.itemKey)));
  const [none] = homeworkOf(routes, coach, [row], {}, null, servable(shutOf('runner', 'rhythm')));
  assert.notEqual(none.open.route, 'game', '모든 게임이 막히면 게임을 열지 않는다');
  assert.equal(none.plan.candidates.length, 0, '길이 없으면 낼 후보도 없다 — 막힌 짧은 연습 문항을 후보로 넘기지 않아 줄이 서지 않는다');
  coach.dispose();
});

test('홈 숙제 줄 — 길 표 없이 fresh만 넘기는 앞 공개판 셸(③)과 짝지어도 숙제 줄이 선다: 그 셸의 규칙 그대로 그 능력의 처음 보는 짧은 연습 문항에서 돌아온 단위를 뺀 것이 후보다(새 사슬 GC2)', async () => {
  const { coach } = await homeCoach();
  const row = { skillId: DETAIL, domain: 'listening', status: 'missed', fresh: 3, activities: [] };
  const items = PRACTICE.filter(item => item.skillId === DETAIL);
  const met = coach.exposures(PRACTICE);
  const fresh = item => met[PRACTICE.indexOf(item)]?.seen === false;
  const homeworkWith = (week, settings = {}, dueUnits = new Set()) =>
    todayActivities({ settings, engine: true, pool: PRACTICE, dueUnits, itemUnits: key => coach.itemUnits(key), week: { examPlan: { homework: [row] }, ...week }, labels: id => id }).filter(act => act.role === 'homework');
  const keysOf = act => act.plan.candidates.map(candidate => candidate.itemKey);
  const [act] = homeworkWith({ fresh });
  assert.ok(act, '숙제 줄이 빠지지 않는다');
  assert.equal(act.plan.id, `${HOMEWORK_PREFIX}${DETAIL}`);
  assert.equal(act.open.route, 'practice', '앞 공개판 셸에는 게임 길이 없다');
  assert.deepEqual(keysOf(act), items.map(item => item.itemKey), '그 능력의 처음 보는 짧은 연습 문항');
  // 본 문항과 돌아온 단위가 든 문항은 뺀다(지금 판 ③과 같은 거름).
  const [seen] = homeworkWith({ fresh: item => item !== items[0] && fresh(item) });
  assert.deepEqual(keysOf(seen), items.slice(1).map(item => item.itemKey));
  const due = new Set(coach.itemUnits(items[0].itemKey).map(unit => unit.unit));
  const kept = items.filter(item => !coach.itemUnits(item.itemKey).some(unit => due.has(unit.unit)));
  const [returned] = homeworkWith({ fresh }, {}, due);
  assert.ok(kept.length < items.length);
  assert.deepEqual(keysOf(returned), kept.map(item => item.itemKey));
  // 소리를 끈 날은 잠근다.
  assert.equal(homeworkWith({ fresh }, { audio: 'off' })[0].blocked, 'audio.unavailable');
  // 길 표를 넘기면 fresh는 보지 않는다 · 둘 다 없으면 줄이 없다.
  const [both] = homeworkWith({ routes: routesOf(coach), fresh: () => false });
  assert.deepEqual(keysOf(both), routesOf(coach).routeOf(DETAIL).practice.map(item => item.itemKey));
  assert.deepEqual(homeworkWith({}), []);
  coach.dispose();
});

test('길 표의 읽개 — 여러 능력을 한 번에 물어도 돌아온 단위를 한 번만 읽고, 처음 보는 문항(짧은 연습 · 게임)이 없는 능력에는 읽지 않는다. 새 읽개는 그때의 돌아온 단위를 읽는다(사슬 -c GC3 · 짧은 연습 문항의 걸림도 길 답에 싣는다 — 설계 주인 11-30 22시 10분)', async () => {
  const { coach, time } = await homeCoach();
  let asked = 0;
  const counting = { ...coach, due: () => ((asked += 1), coach.due()) };
  await answer(coach, itemOf(G211_READING), false);
  const practice = PRACTICE.filter(item => item.skillId !== DETAIL);
  const routes = routesOf(counting, { practice });
  const skills = [...new Set([...routes.pools.practice, ...routes.pools.games].map(item => item.skillId))];
  assert.equal(asked, 0, '표를 지을 때는 읽지 않는다');
  const read = routes.reader();
  const listed = skills.map(id => read(id));
  assert.equal(asked, 1, '능력이 여럿이어도 한 번');
  assert.deepEqual(listed, skills.map(id => routes.routeOf(id)), '읽개와 routeOf의 답이 같다');
  assert.ok(listed.some(route => route.games.length > 0));
  // 앞 기대: 처음 보는 게임 문항이 없는 능력과 게임이 없는 문서는 읽지 않았다. 짧은 연습 문항의 걸림도 길 답이 싣게 되어(홈 숙제 줄이 따로
  // 다시 판정하지 않는다) 처음 보는 짧은 연습 문항이 있으면 읽는다 — 읽개는 그래도 한 번이다.
  asked = 0;
  for (const id of skills.filter(id => !listed[skills.indexOf(id)].games.length && !listed[skills.indexOf(id)].practice.length)) routes.routeOf(id);
  assert.equal(asked, 0, '처음 보는 문항이 없는 능력에는 읽지 않는다');
  const practiced = skills.filter(id => !listed[skills.indexOf(id)].games.length && listed[skills.indexOf(id)].practice.length > 0);
  assert.ok(practiced.length > 0, '장면의 전제 — 처음 보는 짧은 연습 문항만 있는 능력이 있다');
  routes.routeOf(practiced[0]);
  assert.equal(asked, 1, '처음 보는 짧은 연습 문항만 있는 능력도 그 걸림을 판정하러 읽는다');
  asked = 0;
  const none = createRoutes({ coach: counting, practice, games: [], itemUnits: key => coach.itemUnits(key) }).reader();
  for (const id of skills) none(id);
  assert.equal(asked, 1, '게임이 없는 문서도 처음 보는 짧은 연습 문항이 있으면 읽개마다 한 번 읽는다');
  asked = 0;
  const empty = createRoutes({ coach: counting, practice: [], games: [], itemUnits: key => coach.itemUnits(key) }).reader();
  for (const id of skills) empty(id);
  assert.equal(asked, 0, '처음 보는 문항이 없는 문서는 읽지 않는다');
  // 시각만 지난다 — 앞서 받은 읽개는 그대로, 새로 받은 읽개와 routeOf는 그때의 돌아온 단위를 읽는다.
  const before = read(DETAIL).gameId;
  for (let hours = 0; hours < 48 && !coach.due().some(row => row.unit === 'ko.grammar.G211'); hours += 1) time.advance(HOUR);
  assert.notEqual(routes.reader()(DETAIL).gameId, before, '돌아온 단위에 걸린 게임이 뒤로 간다');
  assert.equal(routes.routeOf(DETAIL).gameId, routes.reader()(DETAIL).gameId);
  coach.dispose();
});

test('손님에게 닫힌 게임과 해금 전 환승은 길 표의 게임 길에 없다', async () => {
  const { coach } = await homeCoach();
  const practice = PRACTICE.filter(item => item.skillId !== DETAIL);
  const closed = createRoutes({ coach, practice, games: gamesNow({ openGames: ['hangul'] }), itemUnits: key => coach.itemUnits(key) });
  assert.equal(closed.routeOf(DETAIL).route, null, '손님에게 닫힌 게임은 길이 아니다');
  const locked = createRoutes({ coach, practice, games: gamesNow(), itemUnits: key => coach.itemUnits(key) });
  assert.ok(!locked.routeOf(DETAIL).games.some(game => game.gameId === 'subway'), '해금 전 환승');
  const opened = createRoutes({
    coach,
    practice,
    games: gamesNow({ progress: { lessons: { 'greetings-expressions': { completedAt: T0 - HOUR, startedAt: T0 - 2 * HOUR, answers: {} } } } }),
    itemUnits: key => coach.itemUnits(key),
  });
  assert.ok(opened.routeOf(DETAIL).games.some(game => game.gameId === 'subway'), '해금 뒤 환승이 든다');
  coach.dispose();
});

test('첫 등굣길 학생이 그 난도에서 낼 수 있는 환승 문항을 다 만났으면, 옛 후보 함수에만 있는 문항(종각 갈래 등)이 남아도 환승은 게임 길이 아니다(§25-1 · 25-3)', async () => {
  const { coach } = await homeCoach();
  const practice = PRACTICE.filter(item => item.skillId !== DETAIL);
  const opened = { lessons: { 'greetings-expressions': { completedAt: T0 - HOUR, startedAt: T0 - 2 * HOUR, answers: {} } } };
  const list = gamesNow({ progress: opened });
  const subway = list.find(game => game.gameId === 'subway');
  assert.equal(subway.items.length, 25, '목표 2급 — 첫 등굣길');
  for (const item of subway.items.filter(row => row.skillId === DETAIL)) await answer(coach, item);
  const route = createRoutes({ coach, practice, games: list, itemUnits: key => coach.itemUnits(key) }).routeOf(DETAIL);
  assert.ok(!route.games.some(game => game.gameId === 'subway'), '게임이 내는 결정을 다 만났다 — 옛 후보 함수의 종각 갈래 · 하차 문항은 목록에 없다');
  assert.ok(route.games.length > 0, '다른 게임은 남는다');
  coach.dispose();
});

// 홈 숙제 줄의 길(k 검수 J149 · J365 — 설계 주인 11-30 22시 10분). 묻는 열쇠는 길 표가 내고(routeKeys), 게임 차례와 홈 숙제 줄의 후보는 길 답이 실은
// 돌아온 단위의 판정(free) 하나를 쓴다.
test('홈의 표는 숙제 능력의 길이 볼 문항 열쇠(길 표의 routeKeys)를 모두 묻는다 — 급수로 거른 홈 풀 밖의 숙제 짧은 연습 문항이 모두 막힌 날 홈 숙제 줄은 계획 판 단추와 같은 그 길의 첫 게임이다(k 검수 J149 · 설계 주인 11-30 22시 10분)', async () => {
  const { coach } = await homeCoach();
  const routes = routesOf(coach);
  const route = routes.routeOf(DETAIL);
  assert.equal(route.route, 'practice', '장면의 전제 — 처음 보는 짧은 연습이 남았다');
  assert.ok(route.games.length > 0, '장면의 전제 — 그 길에 게임이 있다');
  const row = { skillId: DETAIL, domain: 'listening', status: 'missed', fresh: 0, activities: route.games.map(game => game.id) };
  const shut = new Set(route.practice.map(item => item.itemKey));
  const asked = new Set();
  const servable = keys => (keys.forEach(key => asked.add(key)), new Map(keys.map(key => [key, !shut.has(key)])));
  // 홈 풀은 셸이 급수로 거른 풀이다 — 이 능력의 짧은 연습 문항이 그 밖에 있다.
  const pool = PRACTICE.filter(item => item.skillId !== DETAIL);
  const [act] = todayActivities({ settings: {}, engine: true, pool, dueUnits: new Set(coach.due().map(unit => unit.unit)), itemUnits: key => coach.itemUnits(key), week: { examPlan: { homework: [row] }, routes }, labels: id => id, servable }).filter(entry => entry.role === 'homework');
  assert.deepEqual(HG.routeKeys(route).filter(key => !asked.has(key)), [], '숙제 능력의 길이 볼 열쇠를 모두 묻는다');
  assert.equal(act.open.route, 'game', '오늘 낼 짧은 연습이 없으면 게임 — 계획 판 단추와 같다');
  assert.equal(act.open.gameId, route.games[0].gameId, '그 길의 첫 게임');
  assert.ok(act.plan.candidates.length > 0 && act.plan.candidates.every(candidate => route.games[0].items.some(item => item.itemKey === candidate.itemKey)), '그 게임의 처음 보는 문항이 후보다');
  coach.dispose();
});

test('홈의 표 — 숙제 능력마다 물은 열쇠가 길 표의 routeKeys가 낸 열쇠를 모두 담는다(설계 주인 11-30 22시 10분 「시험」)', async () => {
  const { coach } = await homeCoach();
  const routes = routesOf(coach);
  const skills = [...new Set([...routes.pools.practice, ...routes.pools.games].map(item => item.skillId))].filter(id => /\.(listening|reading)\./.test(id)).sort();
  const rows = skills.map(skillId => ({ skillId, domain: skillId.includes('.listening.') ? 'listening' : 'reading', status: 'missed', fresh: 0, activities: [] }));
  const asked = new Set();
  todayActivities({ settings: {}, engine: true, pool: [], dueUnits: new Set(), itemUnits: key => coach.itemUnits(key), week: { examPlan: { homework: rows }, routes }, labels: id => id, servable: keys => (keys.forEach(key => asked.add(key)), new Map(keys.map(key => [key, true]))) });
  assert.ok(skills.length >= 4, `장면의 전제 — 숙제 능력이 여럿이다(${skills.length})`);
  for (const skillId of skills) assert.deepEqual(HG.routeKeys(routes.routeOf(skillId)).filter(key => !asked.has(key)), [], `${skillId} — 길이 볼 열쇠를 모두 묻는다`);
  assert.equal(routes.keysOf, HG.routeKeys, '길 표가 그 함수를 싣는다 — 셸의 계획 공급 · 「이 항목 연습하기」가 같은 함수로 묻는다');
  coach.dispose();
});

const runner = { id: 'world.play.runner', gameId: 'runner', open: { route: 'game', gameId: 'runner' } };
const rhythm = { id: 'world.play.rhythm', gameId: 'rhythm', open: { route: 'game', gameId: 'rhythm' } };
const itemAt = itemKey => ({ itemKey, skillId: DETAIL, modality: 'listening' });
// 가짜 길 표 — 길 답 하나를 늘 돌려준다. 돌아온 단위(U1)는 홈 코치의 due와 단위 읽개로도 같게 준다(앞 공개판 홈이 다시 판정할 때와 견주게).
const fixedRoutes = route => ({ reader: () => () => route, routeOf: () => route, today: HG.todayRoute, keysOf: HG.routeKeys });
const homeworkFixed = (route, returned, served) =>
  todayActivities({
    settings: {},
    engine: true,
    pool: [],
    dueUnits: new Set(['U1']),
    itemUnits: key => (returned.includes(key) ? [{ unit: 'U1' }] : []),
    week: { examPlan: { homework: [{ skillId: DETAIL, domain: 'listening', status: 'missed', fresh: 0, activities: [runner.id, rhythm.id] }] }, routes: fixedRoutes(route) },
    labels: id => id,
    servable: keys => new Map(keys.map(key => [key, served.get(key) ?? true])),
  }).filter(entry => entry.role === 'homework');

test('오늘 갈 길의 게임 차례 — 오늘 낼 수 있고 돌아온 단위에 걸리지 않은 처음 보는 문항이 있는 게임이 앞이다: 첫 게임의 낼 수 있는 새 문항이 모두 돌아온 단위에 걸리고 걸리지 않은 문항은 막힌 날, 길과 홈 숙제 줄 모두 둘째 게임이고 후보는 그 게임의 걸리지 않은 문항이다(k 검수 J365 · 설계 주인 11-30 22시 10분)', () => {
  const returned = ['r.1'];
  const route = routeFrom(DETAIL, [
    { kind: 'game', game: runner, item: itemAt('r.1'), fresh: true, returned: true }, // 낼 수 있다 · 돌아온 단위
    { kind: 'game', game: runner, item: itemAt('r.2'), fresh: true, returned: false }, // 막혔다
    { kind: 'game', game: rhythm, item: itemAt('h.1'), fresh: true, returned: false }, // 낼 수 있다
  ]);
  assert.deepEqual(route.games.map(game => [game.gameId, game.free.map(item => item.itemKey)]), [['runner', ['r.2']], ['rhythm', ['h.1']]], '길 답은 게임마다 걸리지 않은 문항을 싣는다');
  const served = new Map([['r.1', true], ['r.2', false], ['h.1', true]]);
  const way = HG.todayRoute(route, true, served);
  assert.deepEqual([way.gameId, way.games.map(game => game.gameId), way.free.map(item => item.itemKey)], ['rhythm', ['rhythm', 'runner'], ['h.1']]);
  assert.equal(HG.todayRoute(route, true, null).gameId, 'runner', '낼 수 있는지 모르면 길 답의 차례(left)와 같다');
  const [act] = homeworkFixed(route, returned, served);
  assert.equal(act.open.gameId, 'rhythm', '홈 숙제 줄도 둘째 게임');
  assert.deepEqual(act.plan.candidates.map(candidate => candidate.itemKey), ['h.1'], '후보는 길 답이 실은 걸리지 않은 문항');
});

test('짧은 연습이 먼저다 — 짧은 연습의 낼 수 있는 새 문항이 모두 돌아온 단위에 걸리고 게임에는 걸리지 않은 문항이 있는 날, 길은 짧은 연습이고 홈 숙제 줄의 후보는 걸리지 않은 짧은 연습 문항뿐이라 두뇌가 낼 것이 없다(25-12의 9 · 설계 주인 11-30 22시 10분)', () => {
  const returned = ['p.1'];
  const route = routeFrom(DETAIL, [
    { kind: 'practice', item: itemAt('p.1'), fresh: true, returned: true }, // 낼 수 있다 · 돌아온 단위
    { kind: 'practice', item: itemAt('p.2'), fresh: true, returned: false }, // 막혔다
    { kind: 'game', game: runner, item: itemAt('r.1'), fresh: true, returned: false }, // 낼 수 있다
  ]);
  const served = new Map([['p.1', true], ['p.2', false], ['r.1', true]]);
  const way = HG.todayRoute(route, true, served);
  // 후보는 오늘 낼 수 있고 돌아온 단위가 들지 않은 문항이다 — 막힌 p.2도 빠져 후보가 빈다(l 검수 GPT GR1 · 설계 주인 12-01 12시 40분 — 앞은
  // 막힌 p.2를 후보로 실었다).
  assert.deepEqual([way.route, way.free.map(item => item.itemKey)], ['practice', []], '짧은 연습이 먼저 — 두 번 훑어 게임으로 돌리지 않는다');
  const [act] = homeworkFixed(route, returned, served);
  assert.equal(act.open.route, 'practice');
  assert.deepEqual(act.plan.candidates.map(candidate => candidate.itemKey), [], '돌아온 단위가 든 문항과 오늘 낼 수 없는 문항을 뺀다 — 후보가 비어 줄이 서지 않는다');
  // 홈은 따로 다시 판정하지 않는다 — 홈이 받은 돌아온 단위(dueUnits · 단위 읽개)가 길 답과 어긋나도 길 답이 실은 판정을 쓴다.
  const [same] = homeworkFixed(route, [], served);
  assert.deepEqual(same.plan.candidates.map(candidate => candidate.itemKey), [], '길 답이 실은 판정 하나를 쓴다');
});

// 게임 갈래도 같다 — 고른 게임의 낼 수 있는 새 문항이 모두 돌아온 단위에 걸리고 걸리지 않은 문항은 하루 한도에 막힌 날, 후보는 비어 홈 숙제
// 줄이 서지 않는다. 앞은 게임 갈래가 길 답의 free를 그대로 실어 막힌 문항이 후보로 남았다(l 검수 GPT GR1 · GL2 · 설계 주인 12-01 12시 40분).
test('게임 갈래의 후보도 오늘 낼 수 있는 걸리지 않은 문항이다 — 고른 게임의 걸리지 않은 문항이 모두 막힌 날 후보가 빈다(l 검수 GPT GR1 · GL2)', () => {
  const returned = ['r.1'];
  const route = routeFrom(DETAIL, [
    { kind: 'game', game: runner, item: itemAt('r.1'), fresh: true, returned: true }, // 낼 수 있다 · 돌아온 단위
    { kind: 'game', game: runner, item: itemAt('r.2'), fresh: true, returned: false }, // 막혔다
  ]);
  const served = new Map([['r.1', true], ['r.2', false]]);
  const way = HG.todayRoute(route, true, served);
  assert.deepEqual([way.route, way.gameId, way.free.map(item => item.itemKey)], ['game', 'runner', []], '막힌 r.2는 후보가 아니다');
  assert.deepEqual(HG.todayRoute(route, true, null).free.map(item => item.itemKey), ['r.2'], '낼 수 있는지 모르면 막지 않는다');
  const [act] = homeworkFixed(route, returned, served);
  assert.deepEqual(act?.plan?.candidates?.map(candidate => candidate.itemKey) ?? [], [], '홈 숙제 줄의 후보가 빈다');
});
