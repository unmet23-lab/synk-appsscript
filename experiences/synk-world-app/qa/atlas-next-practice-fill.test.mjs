// 채우기 차례(단계 4 계획 §23-14 · 설계 주인 11-20) — WORLD 짧은 연습(4-1)도 같은 choose를 쓴다. 빈 기억 손님이 같은 읽기 항목으로
// 같은 날 짧은 연습(5문항)을 여섯 판 한다(판마다 넷째 문항을 틀림). 앞 판과 겹치는 채우기 문항은 앞 판에서 만나지 않은 단위의 채우기 후보가
// 남아 있지 않을 때만 선다. 앞 판의 문항이 「다시」(놓친 단위)로 돌아오는 것은 채우기가 아니다.
// 같은 날 여러 판의 끝 까닭(5-3 전 고침 GH3)도 여기서 본다. 고치기 앞의 모듈 사본은 SYNK_PRACTICE_NEXT_MODULE로 넘겨 돌린다.
// 남은 처음 보는 문항 수가 코치가 오늘 낼 수 있는 문항만 세는지(i 검수 GN253), 판 끝 줄의 엔진 문장, 실제 은행의 두 속성(시험 거름 · 세트와 계열의 무리)도 본다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const atlas = await import('../../../packages/atlas/src/index.mjs');
const { createPracticeNextSession, endingLine, listeningOf } = await import(
  process.env.SYNK_PRACTICE_NEXT_MODULE ? pathToFileURL(process.env.SYNK_PRACTICE_NEXT_MODULE).href : '../world-practice-next.mjs'
);
const { bankItems } = await import('../world-topik-items.mjs');
const { allowedPlays, nextPlay } = await import('../world-exam-form.mjs');
const { worldPosition } = await import('../world-position-kit.mjs');
const { createPositionView } = await import('../world-position-ui.mjs');
const STRINGS = (await import('../../brand-opening/world-strings.mjs')).default;
const json = file => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));

// 앞 판의 문항을 채우기로 다시 낸 자리마다, 그때 남아 있던 「앞 판에서도 이번 판에서도 만나지 않은 단위」만 가진 이미 본 문항을 모은다.
function earlyRepeats(rounds) {
  const found = [];
  const seen = new Map();
  rounds.forEach((round, r) => {
    if (r > 0) {
      const before = rounds[r - 1];
      const keys = new Set(before.map(pick => pick.itemKey));
      const met = new Set(before.flatMap(pick => pick.units));
      const now = new Set();
      for (const pick of round) {
        if (pick.idle && keys.has(pick.itemKey)) {
          const left = [...seen].filter(([key, units]) => !keys.has(key) && !now.has(key) && units.every(unit => !met.has(unit)));
          if (left.length) found.push(`판 ${r + 1} ${pick.itemKey} — 남은 것 ${left.map(([key]) => key).join(' ')}`);
        }
        now.add(pick.itemKey);
        for (const unit of pick.units) met.add(unit);
      }
    }
    for (const pick of round) seen.set(pick.itemKey, pick.units);
  });
  return found;
}

test('WORLD 짧은 연습 같은 날 여섯 판 — 앞 판과 겹치는 채우기는 앞 판에서 만나지 않은 단위의 후보가 다 쓰인 뒤에만 선다', async () => {
  const bank = bankItems(json('../world-topik-items.json'));
  const pool = bank.filter(item => item.skillId === 'ko.reading.condition');
  assert.ok(pool.length >= 15, `읽기 항목 은행 ${pool.length}문항`);
  const mapData = { index: json('../../../packages/atlas/map/index.json'), units: json('../../../packages/atlas/map/units.json') };
  const time = { t: Date.UTC(2026, 10, 19, 1) };
  const port = atlas.memoryPort();
  const coach = atlas.createCoach({ gameId: 'world-practice', mapData, dayOffset: 540, host: { guest: true, port, key: 'synk-atlas:fill-test', now: () => time.t } });
  await coach.ready;
  const rounds = [];
  for (let r = 0; r < 6; r++) {
    const session = createPracticeNextSession({ plays: { allowedPlays, nextPlay }, coach, pool, length: 5 });
    let i = 0;
    while (session.next()) {
      const { item, heard } = session.current;
      if (!heard) session.delivery('completed');
      session.answer(i % 4 === 3 ? item.choices.find(choice => choice.id !== item.correctId).id : item.correctId);
      i++;
      time.t += 30_000;
    }
    await session.settled?.();
    await new Promise(resolve => setTimeout(resolve, 0));
    const presented = (await port.read()).map(row => row.value?.event).filter(event => event?.type === 'practice.presented');
    rounds.push(presented.slice(-i).map(event => ({ itemKey: event.itemKey, units: event.units, idle: event.reason?.code === 'idle' })));
    time.t += 60_000;
  }
  coach.dispose();
  assert.ok(rounds.slice(1).every(round => round.some(pick => pick.idle)), '둘째 판부터 채우기가 있다(장면이 채우기에 닿는다)');
  for (let r = 1; r < rounds.length; r++)
    assert.notDeepEqual(rounds[r].map(pick => pick.itemKey), rounds[r - 1].map(pick => pick.itemKey), `판 ${r + 1}이 앞 판과 같다`);
  assert.deepEqual(earlyRepeats(rounds), []);
});

test('WORLD 짧은 연습 같은 날 여러 판 — 판 길이를 다 낸 판의 「N문항 더 하기」는 다음 판이 첫 문항을 낼 때만 선다: 새 말 한도에 닿기 직전 판의 끝 까닭은 limited이고 끝 화면은 「새 말 더 배우기」다(5-3 전 고침 GH3)', async () => {
  worldPosition.topik.use(json('../world-topik-items.json'));
  const all = worldPosition.practice.pool;
  const pool = all.filter(item => item.skillId === 'ko.reading.vocabulary');
  const mapData = { index: json('../../../packages/atlas/map/index.json'), units: json('../../../packages/atlas/map/units.json') };
  const time = { t: Date.UTC(2026, 10, 19, 1) };
  const coach = atlas.createCoach({ gameId: 'world-practice', mapData, dayOffset: 540, host: { guest: true, port: atlas.memoryPort(), key: 'synk-atlas:limit-test', now: () => time.t } });
  await coach.ready;
  const rounds = [];
  for (let r = 0; r < 10; r++) {
    const session = createPracticeNextSession({ plays: { allowedPlays, nextPlay }, coach, pool, setPool: all, length: 3 });
    let served = 0;
    while (session.next()) {
      session.answer(session.current.item.correctId);
      served++;
      time.t += 30_000;
    }
    const results = await session.settled();
    rounds.push({ served, results, ending: session.ending, more: session.freshLeft() });
    time.t += 60_000;
    if (!served) break;
  }
  coach.dispose();
  const empty = rounds.findIndex(round => round.served === 0);
  assert.ok(empty > 0, '같은 날 이어 하면 새 말 한도에 닿아 첫 문항 없이 끝나는 판이 온다(장면이 한도에 닿는다)');
  rounds.slice(0, -1).forEach((round, i) => {
    if (round.ending.kind === 'done' && round.more > 0)
      assert.ok(rounds[i + 1].served > 0, `${i + 1}판 끝에 「최대 3문항 더 하기」(남은 처음 보는 문항 ${round.more})를 보였는데 다음 판이 0문항(${rounds[i + 1].ending.kind})`);
  });
  const before = rounds[empty - 1];
  assert.equal(before.served, 3, '한도 앞 판은 판 길이를 다 냈다');
  assert.equal(before.ending.kind, 'limited');
  const view = createPositionView({ t: (key, vars = {}) => String(STRINGS[key]?.ko ?? key).replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '') });
  const html = view.renderPracticeNextDone({ skill: { id: 'ko.reading.vocabulary', label: '낱말 뜻 읽기' }, results: before.results, ending: before.ending, more: before.more, count: 3 });
  assert.match(html, /data-practice-more/, '「새 말 더 배우기」');
  assert.doesNotMatch(html, /data-practice-again/, '「최대 3문항 더 하기」는 없다');
});

test('같은 지문 세트의 두 문항은 남은 처음 보는 문항 수에 한 번만 센다 — 한 문항에 답하면 다른 문항은 처음 보는 문항이 아니라서, 둘로 세면 「2문항 더 하기」가 한 문항 판으로 끝난다(5-3 ② 일곱째 검수 GG2)', async () => {
  const bank = bankItems(json('../world-topik-items.json'));
  const pair = bank.filter(item => item.setId === 'ti-r-c-s10');
  assert.deepEqual(pair.map(item => item.itemKey).sort(), ['topik-items.ti-r-c-031.v1', 'topik-items.ti-r-c-032.v1'], '장면의 전제 — 한 지문 세트의 두 문항');
  const lone = bank.find(item => item.itemKey === 'topik-items.ti-r-c-033.v1');
  assert.ok(lone && !lone.setId, '장면의 전제 — 세트 밖 문항');
  const mapData = { index: json('../../../packages/atlas/map/index.json'), units: json('../../../packages/atlas/map/units.json') };
  const time = { t: Date.UTC(2026, 10, 27, 1) };
  const coach = atlas.createCoach({ gameId: 'world-practice', mapData, dayOffset: 540, host: { guest: true, port: atlas.memoryPort(), key: 'synk-atlas:fill-test-set', now: () => time.t } });
  await coach.ready;
  try {
    const open = pool => createPracticeNextSession({ plays: { allowedPlays, nextPlay }, coach, pool, setPool: bank, length: 5 });
    assert.equal(open(pair).freshLeft(), 1, '한 세트는 한 문항으로 센다');
    assert.equal(open([...pair, lone]).freshLeft(), 2, '세트 밖 문항은 따로 센다');
    // 세트의 한 문항에 답하면 다른 문항도 처음 보는 문항이 아니다 — 남은 수가 실제 다음 판과 같다
    const pid = coach.present({ itemKey: pair[0].itemKey });
    await coach.answer(pid, { correct: true, assessable: true }).stored;
    assert.equal(open(pair).freshLeft(), 0, '답한 세트는 남지 않는다');
    assert.equal(open([...pair, lone]).freshLeft(), 1);
  } finally {
    coach.dispose();
  }
});

test('같은 계열의 두 문항은 지문 세트가 달라도 남은 처음 보는 문항 수에 한 번만 센다 — 측정 만남은 계열로 적혀 한 답이 그 계열의 다른 문항도 처음 보는 문항에서 뺀다(5-3 ② 여덟째 검수 GH2)', () => {
  // 지금 TOPIK 은행은 문항마다 계열이 하나라 이 짝이 없다 — 꼴을 지은 문항과 가짜 코치(모두 처음 본다)로 센다
  const coach = {
    recommend: () => null,
    present: () => 'p',
    answer: () => ({ stored: Promise.resolve() }),
    help: () => true,
    delivery: () => true,
    exposure: () => ({ seen: false, met: false }),
  };
  const pool = [
    { itemKey: 'x.a', familyKey: 'fam.f', setId: 's1', skillId: 'topik1.reading.x' },
    { itemKey: 'x.b', familyKey: 'fam.f', setId: 's2', skillId: 'topik1.reading.x' },
    { itemKey: 'x.c', familyKey: 'fam.g', skillId: 'topik1.reading.x' },
    { itemKey: 'x.d', skillId: 'topik1.reading.x' },
  ];
  const session = createPracticeNextSession({ plays: { allowedPlays, nextPlay }, coach, pool, length: 5 });
  assert.equal(session.freshLeft(), 3, '계열 f는 한 번 · 계열 g · 계열이 없는 문항은 제 열쇠로 한 번');
});

// ── 남은 처음 보는 문항 수 · 판 끝 줄 · 은행의 두 속성(i 검수 묶음 j) ──

test('하루 새 단위 한도를 채운 날 — 남은 처음 보는 문항 수(freshLeft)는 코치가 오늘 낼 수 있는 문항만 센다. 판 길이를 다 낸 판(done)의 「N문항 더 하기」는 다음 판이 내는 만큼이고, 「새 말 더 배우기」 판(more)은 한도에 걸리지 않아 막힌 문항도 센다(i 검수 GN253)', async () => {
  worldPosition.topik.use(json('../world-topik-items.json'));
  const all = worldPosition.practice.pool;
  const byKey = itemKey => all.find(item => item.itemKey === itemKey);
  // C는 풀 밖에서 먼저 답해 단위를 연다. A는 C의 단위만 묻는다 — 오늘 이미 연 단위라 하루 한도에 걸리지 않는다. X · Y는 C에 없는 새 단위가 하나씩이다.
  const [opened, known, first, second] = ['blank-slice.p01.v1', 'blank-slice.p06.v1', 'blank-slice.p02.v1', 'blank-slice.p03.v1'].map(byKey);
  const pool = [known, first, second];
  const mapData = { index: json('../../../packages/atlas/map/index.json'), units: json('../../../packages/atlas/map/units.json') };
  const time = { t: Date.UTC(2026, 10, 30, 1) };
  const coach = atlas.createCoach({ gameId: 'world-practice', mapData, dayOffset: 540, host: { guest: true, port: atlas.memoryPort(), key: 'synk-atlas:fill-test-limit-left', now: () => time.t } });
  await coach.ready;
  try {
    const unitsOf = item => coach.itemUnits(item).map(row => row.unit);
    assert.deepEqual([opened, known, first, second].map(unitsOf), [['ko.grammar.G203'], ['ko.grammar.G203'], ['ko.grammar.G207'], ['ko.grammar.G201']], '장면의 전제 — 문항 넷의 단위');
    assert.ok([opened, ...pool].every(item => !item.setId && !listeningOf(item)), '장면의 전제 — 지문 세트가 없는 읽기 문항');
    assert.equal(new Set([opened, ...pool].map(item => item.familyKey || item.itemKey)).size, 4, '장면의 전제 — 계열이 모두 다르다');
    const answer = async item => {
      const pid = coach.present(item);
      await coach.answer(pid, { correct: true, assessable: true }).stored;
      time.t += 30_000;
    };
    // 오늘 새 단위를 한도 하나 앞까지 연다 — C와, 단위 하나짜리 다른 능력의 읽기 문항들(풀의 단위와 겹치지 않는다).
    await answer(opened);
    const taken = new Set([opened, ...pool].flatMap(unitsOf));
    const fillers = [];
    for (const item of all) {
      if (fillers.length === atlas.PARAMS.newPerDay - 2) break;
      const units = unitsOf(item);
      if (item.skillId === known.skillId || listeningOf(item) || units.length !== 1 || taken.has(units[0])) continue;
      taken.add(units[0]);
      fillers.push(item);
    }
    assert.equal(fillers.length, atlas.PARAMS.newPerDay - 2, '장면의 전제 — 한도 하나 앞까지 열 문항');
    for (const item of fillers) await answer(item);
    assert.equal(coach.exposure(known).met, false, '장면의 전제 — A는 단위를 열었어도 처음 보는 문항이다');
    const open = (length, more = false) => createPracticeNextSession({ plays: { allowedPlays, nextPlay }, coach, pool, setPool: all, length, more });
    const run = async session => {
      let served = 0;
      while (session.next()) {
        session.answer(session.current.item.correctId);
        served += 1;
        time.t += 30_000;
      }
      await session.settled();
      return served;
    };
    // 판 1(한 문항) — X나 Y를 내면 오늘 새 단위가 한도에 닿는다. 남은 처음 보는 문항은 A(낼 수 있다)와 X · Y 가운데 남은 하나(한도에 걸린다)다.
    const one = open(1);
    assert.equal(await run(one), 1);
    assert.equal(one.ending.kind, 'done', '처음 보는 문항 하나를 낼 수 있어 limited가 아니다');
    const left = one.freshLeft();
    // 판 2 — 「N문항 더 하기」로 연 판은 남은 수만큼 낸다.
    const two = open(5);
    const served = await run(two);
    assert.equal(served, 1, '다음 판은 A 하나를 내고 한도에 걸려 끝난다');
    assert.equal(left, served, `판 1의 남은 처음 보는 문항 수 ${left}는 다음 판이 낸 수와 같다`);
    assert.equal(two.ending.kind, 'limited');
    assert.equal(two.freshLeft(), 0, '한도에 걸린 문항만 남았다');
    // 판 3 — 「새 말 더 배우기」(more) 판은 한도에 걸리지 않는다. 남은 수에 그 문항을 세고 실제로 낸다.
    const more = open(5, true);
    assert.equal(more.freshLeft(), 1);
    assert.equal(await run(more), 1);
  } finally {
    coach.dispose();
  }
});

test('남은 처음 보는 문항 수는 문항마다 후보 하나인 활동으로 계획을 한 번 묻고, 낼 것이 없다(none)는 문항을 뺀다 — 막힌 문항은 지문 세트 · 계열 자리도 차지하지 않는다. 계획을 물을 수 없거나(plan이 없음 · 던짐) 「새 말 더 배우기」 판이면 거르지 않는다(i 검수 GN253)', () => {
  const blocked = new Set(['x.a', 'x.b', 'x.c']);
  const asked = [];
  const base = {
    recommend: () => null,
    present: () => 'p',
    answer: () => ({ stored: Promise.resolve() }),
    help: () => true,
    delivery: () => true,
    exposure: () => ({ seen: false, met: false }),
  };
  // 계획의 줄은 순위 차례라 넘긴 차례와 다르다 — 거꾸로 돌려준다.
  const planning = {
    ...base,
    plan: activities => {
      asked.push(activities);
      return activities.map(activity => ({ id: activity.id, none: activity.candidates.every(item => blocked.has(item.itemKey)) })).reverse();
    },
  };
  const pool = [
    { itemKey: 'x.a', setId: 's1', skillId: 'topik1.reading.x' },
    { itemKey: 'x.b', setId: 's1', skillId: 'topik1.reading.x' },
    { itemKey: 'x.c', familyKey: 'fam.g', skillId: 'topik1.reading.x' },
    { itemKey: 'x.d', familyKey: 'fam.g', skillId: 'topik1.reading.x' },
    { itemKey: 'x.e', skillId: 'topik1.reading.x' },
  ];
  const open = (coach, more = false) => createPracticeNextSession({ plays: { allowedPlays, nextPlay }, coach, pool, length: 5, more });
  assert.equal(open(planning).freshLeft(), 2, '세트 s1은 둘 다 막혀 0 · 계열 g는 막히지 않은 x.d · 그리고 x.e');
  assert.equal(asked.length, 1, '계획은 한 번 묻는다');
  assert.deepEqual(asked[0].map(activity => activity.candidates.map(item => item.itemKey)), [['x.a'], ['x.b'], ['x.c'], ['x.d'], ['x.e']], '문항마다 후보 하나');
  assert.equal(new Set(asked[0].map(activity => activity.id)).size, 5, '활동 id가 겹치지 않는다');
  // 물을 수 없으면 지금 수 그대로다.
  assert.equal(open(base).freshLeft(), 3, 'plan이 없다');
  assert.equal(open({ ...base, plan: () => { throw Error('plan failed'); } }).freshLeft(), 3, 'plan이 던진다');
  asked.length = 0;
  assert.equal(open(planning, true).freshLeft(), 3, '「새 말 더 배우기」 판은 새 말 한도에 걸리지 않는다');
  assert.equal(asked.length, 0, '그 판은 묻지 않는다');
});

test('판 끝 줄의 엔진 문장은 끝 까닭이 엔진 이유 표(ENGINE_ENDINGS)에 있을 때만이다 — 표 밖의 까닭은 엔진 이유에 code가 없어도(undefined === undefined) 엔진 문장을 쓰지 않는다', () => {
  const line = '오늘 돌아온 것은 다 만났어요. 가볍게 이어가요.';
  for (const kind of ['limited', 'none', 'idle', 'exhausted', 'done', 'toString', undefined])
    assert.equal(endingLine(kind, { line }), null, `${kind} — code 없는 이유`);
  assert.equal(endingLine('capped', { line }), null, '표 안의 까닭도 code가 맞아야 한다');
  assert.equal(endingLine('capped', { code: 'day.capped', line }), line);
  assert.equal(endingLine('stubborn', { code: 'pace.stubborn', line }), line);
  assert.equal(endingLine('stubborn', { code: 'day.capped', line }), null);
  // 판에서도 — 엔진이 낼 것이 없다(none)며 code 없는 문장을 실어도 끝 까닭 none의 끝 줄은 비운다.
  const coach = {
    recommend: () => ({ status: 'none', why: { line }, facts: {} }),
    present: () => 'p',
    answer: () => ({}),
    help: () => true,
    delivery: () => true,
    exposure: () => ({ seen: false, met: false }),
  };
  const session = createPracticeNextSession({ plays: { allowedPlays, nextPlay }, coach, pool: [{ itemKey: 'x.a', skillId: 'topik1.reading.x' }], length: 3 });
  assert.equal(session.next(), null);
  assert.deepEqual(session.ending, { kind: 'none', why: null });
});

test('시험 거름은 능력마다 다 남기거나 다 뺀다 — 홈 계획은 셸 practiceFor로 거른 풀을, 짧은 연습 판은 그 능력의 전체 문항을 쓴다. 실제 은행에서 TOPIK I · TOPIK II 학생에게 남는 문항 수는 능력마다 0이거나 그 능력의 전부다. 셸의 거름을 그대로 옮겨 세고, 그 원문이 바뀌면 이 시험이 깨진다', () => {
  // 옮긴 셸 원문(world-learning-ui.mjs) — 바뀌면 아래 셈을 원문에 다시 맞추고 이 속성을 다시 본다.
  const shell = fs.readFileSync(new URL('../world-learning-ui.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const copied = [
    " const studentExam=values=>values?.examType==='topik2'?'topik2':'topik1';",
    " const skillExam=id=>/^ko2\\./.test(String(id||''))?'topik2':'topik1';",
    [
      ' function practiceFor(values){',
      '  const pool=position?.practice?.pool||[];',
      "  if(studentExam(values)!=='topik2')return pool.filter(item=>skillExam(item.skillId)==='topik1');",
      "  const two=new Set(pool.filter(item=>skillExam(item.skillId)==='topik2').map(item=>item.modality));",
      "  return pool.filter(item=>two.has(item.modality)?skillExam(item.skillId)==='topik2':skillExam(item.skillId)==='topik1');",
      ' }',
    ].join('\n'),
  ];
  for (const text of copied) assert.equal(shell.split(`\n${text}\n`).length - 1, 1, `셸 원문 그대로 — ${text.split('\n')[0].trim()}`);
  const studentExam = values => (values?.examType === 'topik2' ? 'topik2' : 'topik1');
  const skillExam = id => (/^ko2\./.test(String(id || '')) ? 'topik2' : 'topik1');
  worldPosition.topik.use(json('../world-topik-items.json'));
  const all = worldPosition.practice.pool;
  const practiceFor = values => {
    if (studentExam(values) !== 'topik2') return all.filter(item => skillExam(item.skillId) === 'topik1');
    const two = new Set(all.filter(item => skillExam(item.skillId) === 'topik2').map(item => item.modality));
    return all.filter(item => (two.has(item.modality) ? skillExam(item.skillId) === 'topik2' : skillExam(item.skillId) === 'topik1'));
  };
  const countBy = list => list.reduce((map, item) => map.set(item.skillId, (map.get(item.skillId) ?? 0) + 1), new Map());
  const full = countBy(all);
  for (const examType of ['topik1', 'topik2']) {
    const kept = countBy(practiceFor({ examType }));
    assert.ok(kept.size > 0, `${examType} — 남는 능력이 있다`);
    const split = [...full].filter(([skillId, n]) => ![0, n].includes(kept.get(skillId) ?? 0)).map(([skillId, n]) => `${skillId} ${kept.get(skillId)}/${n}`);
    assert.deepEqual(split, [], `${examType} — 능력의 문항 일부만 남긴 거름`);
  }
});

test('짧은 연습 은행의 세트 · 계열 무리 — 지문 세트나 계열을 함께 쓰는 문항끼리 이은 무리 안에서는 어느 두 문항이든 세트나 계열을 함께 쓴다. 그래서 남은 처음 보는 문항 수(freshLeft)는 풀의 차례와 상관없이 무리의 수다(i 검수 GG253)', () => {
  worldPosition.topik.use(json('../world-topik-items.json'));
  const pool = worldPosition.practice.pool;
  const family = item => item.familyKey || item.itemKey;
  const root = pool.map((_, i) => i);
  const find = i => (root[i] === i ? i : (root[i] = find(root[i])));
  const first = new Map();
  pool.forEach((item, i) => {
    for (const key of [item.setId ? `set:${item.setId}` : null, `family:${family(item)}`]) {
      if (key === null) continue;
      if (first.has(key)) root[find(i)] = find(first.get(key));
      else first.set(key, i);
    }
  });
  const groups = new Map();
  pool.forEach((item, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), item]));
  const shared = (a, b) => (Boolean(a.setId) && a.setId === b.setId) || family(a) === family(b);
  const broken = [];
  for (const members of groups.values())
    for (let a = 0; a < members.length; a += 1)
      for (let b = a + 1; b < members.length; b += 1)
        if (!shared(members[a], members[b])) broken.push(`${members[a].itemKey} · ${members[b].itemKey}`);
  assert.ok([...groups.values()].some(members => members.length > 1), '장면의 전제 — 세트나 계열을 함께 쓰는 문항이 있다');
  assert.deepEqual(broken, [], '이어졌지만 세트도 계열도 함께 쓰지 않는 두 문항');
  // 그래서 freshLeft는 차례와 상관없다 — 모두 처음 보는 가짜 코치(계획 없음)로 풀을 그대로 · 거꾸로 · 섞어 센다.
  const coach = {
    recommend: () => null,
    present: () => 'p',
    answer: () => ({}),
    help: () => true,
    delivery: () => true,
    exposure: () => ({ seen: false, met: false }),
  };
  const count = list => createPracticeNextSession({ plays: { allowedPlays, nextPlay }, coach, pool: list, length: 5 }).freshLeft();
  const mixed = pool.map((item, i) => [(i * 7919) % 9973, item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
  for (const [name, list] of [['그대로', pool], ['거꾸로', [...pool].reverse()], ['섞음', mixed]])
    assert.equal(count(list), groups.size, `${name} 차례`);
});

test('측정용 만남(metOf) — 칸이 있는 null은 모름이라 만난 것으로 치고, met 칸이 없는 옛 답만 seen을 쓴다(j 검수 GPT M65)', async () => {
  const { metOf } = await import(
    process.env.SYNK_PRACTICE_NEXT_MODULE ? pathToFileURL(process.env.SYNK_PRACTICE_NEXT_MODULE).href : '../world-practice-next.mjs'
  );
  assert.equal(metOf({ met: null, seen: false }), true, '모르면 만난 것 — 띄운 적 없는 모르는 문항을 처음 보는 문항으로 치지 않는다');
  assert.equal(metOf({ met: false, seen: true }), false, '띄우기만 한 문항은 아직 측정용으로 만나지 않았다');
  assert.equal(metOf({ met: true, seen: false }), true);
  assert.equal(metOf({ seen: false }), false, 'met 칸이 없는 옛 답은 seen이다');
  assert.equal(metOf({ seen: true }), true);
  assert.equal(metOf(null), true, '답이 없으면 만난 것');
});

// 읽기 문항 둘 — 소리가 없어 바로 답한다.
const plainItems = prefix =>
  ['a', 'b'].map(key => ({
    itemKey: `${prefix}.${key}`,
    id: `${prefix}.${key}`,
    skillId: `topik1.reading.${prefix}`,
    modality: 'reading',
    choices: [{ id: `${prefix}.${key}.1` }],
    correctId: `${prefix}.${key}.1`,
  }));

test('짧은 연습 settled — 부를 때까지 낸 답만 싣는다: 부른 뒤 낸 답을 저장 전 값으로 돌려주지 않는다(k 검수 GPT Q284)', async () => {
  let release;
  const later = new Promise(resolve => {
    release = resolve;
  });
  const evidences = [Promise.resolve({ stored: true, independent: true }), later];
  let n = 0;
  const coach = {
    recommend: pool => ({ status: 'ready', selected: pool[n], tier: 2, why: null }),
    present: () => `p${n}`,
    answer: () => ({ verdict: 'correct', eventId: `a${n}`, evidence: evidences[n++] }),
    help: () => true,
    delivery: () => true,
    exposure: () => ({ seen: false, met: false }),
  };
  const session = createPracticeNextSession({ plays: { allowedPlays, nextPlay }, coach, pool: plainItems('z'), length: 2 });
  session.next();
  session.answer('z.a.1');
  const settled = session.settled();
  session.next();
  session.answer('z.b.1');
  const rows = await settled;
  assert.deepEqual(
    rows.map(row => [row.itemKey, row.stored]),
    [['z.a', true]],
    '부를 때까지 낸 답 하나 — 그 저장을 기다린 값이다',
  );
  release({ stored: true, independent: true });
  const all = await session.settled();
  assert.deepEqual(all.map(row => [row.itemKey, row.stored]), [
    ['z.a', true],
    ['z.b', true],
  ]);
});

test('짧은 연습 next — 코치가 던지면(recommend · present) 자리와 지금 문항을 되돌린다: 다시 부르면 같은 자리부터 묻고 판의 첫 물음은 판을 여는 set을 싣는다(k 검수 GPT Q289)', () => {
  const asked = [];
  let fail = 'recommend';
  let n = 0;
  const coach = {
    recommend: (pool, options) => {
      asked.push(options);
      if (fail === 'recommend') {
        fail = null;
        throw Error('recommend failed');
      }
      return { status: 'ready', selected: pool[n], tier: 1, why: null };
    },
    present: () => {
      if (fail === 'present') {
        fail = null;
        throw Error('present failed');
      }
      return `p${n}`;
    },
    answer: () => ({ verdict: 'correct', eventId: `a${n++}`, evidence: Promise.resolve({ stored: true }) }),
    help: () => true,
    delivery: () => true,
    exposure: () => ({ seen: false, met: false }),
  };
  const session = createPracticeNextSession({ plays: { allowedPlays, nextPlay }, coach, pool: plainItems('w'), length: 2 });
  assert.throws(() => session.next(), /recommend failed/);
  assert.equal(session.current, null, '낸 문항이 없다');
  const first = session.next();
  assert.equal(first.index, 0, '같은 자리부터 다시 묻는다');
  assert.ok(asked[1]?.set, '판의 첫 물음은 판을 여는 set을 싣는다');
  session.answer('w.a.1');
  fail = 'present';
  assert.throws(() => session.next(), /present failed/);
  assert.equal(session.current?.index, 0, '내다 던지면 앞 문항(답한 것)이 그대로다');
  assert.equal(session.current?.answered, true);
  const second = session.next();
  assert.equal(second.index, 1, '둘째 자리를 다시 묻는다 — 판 길이를 건너뛰지 않는다');
  session.answer('w.b.1');
  assert.equal(session.next(), null, '판 길이를 다 냈다');
  assert.equal(session.ending?.kind, 'done');
});

// 판 끝 갈래(판 길이를 다 냄)에서 처음 보는가를 묻다 코치가 던져도 판은 done으로 끝나고 판을 닫는다 — 물을 수 없으면 거르지 않는다(l 검수 아르곤 U2 · GPT GU2).
test('짧은 연습 next — 판 끝에서 처음 보는가를 묻다 코치가 던져도 done으로 끝나고 판을 닫는다(l 검수 아르곤 U2 · GPT GU2)', () => {
  let n = 0;
  let broken = false;
  const finished = [];
  const coach = {
    recommend: pool => ({ status: 'ready', selected: pool[n], tier: 1, why: null }),
    present: () => `p${n}`,
    answer: () => ({ verdict: 'correct', eventId: `a${n++}`, evidence: Promise.resolve({ stored: true }) }),
    help: () => true,
    delivery: () => true,
    exposure: () => {
      if (broken) throw Error('exposure failed');
      return { seen: false, met: false };
    },
    plan: () => [],
    finishSet: options => (finished.push(options), {}),
  };
  const session = createPracticeNextSession({ plays: { allowedPlays, nextPlay }, coach, pool: plainItems('w'), length: 1 });
  const first = session.next();
  session.answer('w.a.1');
  broken = true; // 판 끝 갈래의 처음 보는가 묻기가 던진다
  assert.equal(session.next(), null, '판 길이를 다 냈다');
  assert.equal(session.ending?.kind, 'done', '물을 수 없으면 거르지 않는다 — done');
  assert.equal(finished.length, 1, '판을 닫았다');
  // 이어 판 끝이 남은 수를 세도 같은 조회의 예외로 던지지 않는다 — 확인하지 못했으니 0(「더 하기」 없음)이다(5-3 ② m 검수 카본 M1 · GPT GM2 · GV1)
  assert.equal(session.freshLeft(), 0, '만남 조회가 던지면 남은 수는 0이다');
});

// 재생 셈이 던지면 제시 앞에서 멈춘다 — 다시 부르면 같은 자리를 한 번만 낸다(l 검수 GPT GL3).
test('짧은 연습 next — 재생 셈이 던지면 제시 앞에서 멈춘다: 다시 부르면 같은 자리를 한 번만 낸다(l 검수 GPT GL3)', () => {
  const presented = [];
  let throwOnce = true;
  const plays = {
    allowedPlays: item => {
      if (throwOnce) {
        throwOnce = false;
        throw Error('plays failed');
      }
      return allowedPlays(item);
    },
    nextPlay,
  };
  const coach = {
    recommend: pool => ({ status: 'ready', selected: pool[0], tier: 1, why: null }),
    present: item => (presented.push(item.itemKey), `p${presented.length}`),
    answer: () => ({ verdict: 'correct', eventId: 'a', evidence: Promise.resolve({ stored: true }) }),
    help: () => true,
    delivery: () => true,
    exposure: () => ({ seen: false, met: false }),
  };
  const session = createPracticeNextSession({ plays, coach, pool: plainItems('w'), length: 1 });
  assert.throws(() => session.next(), /plays failed/);
  assert.deepEqual(presented, [], '재생 셈이 던지면 내지 않았다');
  assert.equal(session.next()?.index, 0);
  assert.equal(presented.length, 1, '같은 자리를 한 번만 냈다');
});

// 첫 화면의 다음 재생 값(nextPlay)도 제시 앞에 센다 — 제시 뒤에 그 셈이 던지면 자리만 되돌아가 같은 문항의 제시를 코치에 두 번 물었다(5-3 ② m 검수
// 카본 V1 · GPT GV2).
test('짧은 연습 next — 첫 화면의 다음 재생 셈이 던져도 제시 앞에서 멈춘다: 다시 부르면 같은 문항을 한 번만 낸다(m 검수 카본 V1 · GPT GV2)', () => {
  const presented = [];
  let throwOnce = true;
  const plays = {
    allowedPlays,
    nextPlay: (...args) => {
      if (throwOnce) {
        throwOnce = false;
        throw Error('next play failed');
      }
      return nextPlay(...args);
    },
  };
  const coach = {
    recommend: pool => ({ status: 'ready', selected: pool[0], tier: 1, why: null }),
    present: item => (presented.push(item.itemKey), `p${presented.length}`),
    answer: () => ({ verdict: 'correct', eventId: 'a', evidence: Promise.resolve({ stored: true }) }),
    help: () => true,
    delivery: () => true,
    exposure: () => ({ seen: false, met: false }),
  };
  const session = createPracticeNextSession({ plays, coach, pool: plainItems('w'), length: 1 });
  assert.throws(() => session.next(), /next play failed/);
  assert.deepEqual(presented, [], '다음 재생 셈이 던지면 내지 않았다');
  const shown = session.next();
  assert.equal(shown?.index, 0);
  assert.deepEqual(shown.next, nextPlay(shown.plays, { heard: shown.heard }), '첫 화면의 다음 재생 값은 지금 문항의 셈과 같다');
  assert.equal(presented.length, 1, '같은 문항을 한 번만 냈다');
});
