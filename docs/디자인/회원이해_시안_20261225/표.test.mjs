// 표가 사실과 맞는지 본다: node --test 표.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { audit, book, carry, empty, fit, forget, may, merge, next, note, ours, read, say, seed, theirs } from './엔진.mjs';
import { ACTS, COMMIT, FLOOR, GROUPS, apps, axes, called, calls, dialects, kind, needs, results, scenes, tables, values } from './표.mjs';
import { WAYS, gradeOf, stores, weakOf } from './기록.mjs';

const root = new URL('../../../', import.meta.url), T = new Date(2026, 11, 25, 12).getTime(); // 어느 나라에서 돌려도 그곳의 낮 열두 시
const file = (at) => (at.startsWith('../') ? at.slice(3) : at.startsWith('[회사]') ? at.replace('[회사]', 'docs/마케팅/온라인마케팅지도/engagement/company') : /^(atlas|desktop)\//.test(at) ? at : `experiences/${at}`);

test('코드 자리는 적어 둔 커밋에 정말 있는 줄이다', () => {
  const list = [...needs.filter((n) => n.at !== '새 자리'), ...stores.filter((s) => s.at)].map((n) => { const [path, line] = file(n.at).split(/:(?=\d+$)/); return { n, path, line: Number(line) }; });
  const paths = [...new Set(list.map((x) => x.path))];
  const raw = execFileSync('git', ['cat-file', '--batch'], { cwd: root, input: paths.map((p) => `${COMMIT}:${p}\n`).join(''), maxBuffer: 1 << 28 });
  const lines = {}; let at = 0;
  for (const p of paths) {
    const end = raw.indexOf(10, at), head = raw.subarray(at, end).toString(); at = end + 1;
    if (head.endsWith('missing')) { lines[p] = null; continue; }
    const size = Number(head.split(' ')[2]); lines[p] = raw.subarray(at, at + size).toString().split('\n'); at += size + 1;
  }
  const bad = list.filter((x) => !lines[x.path]?.[x.line - 1]?.trim()).map((x) => `${x.n.app}.${x.n.slot ?? x.n.key} ${x.n.at}`);
  assert.deepEqual(bad, []);
  // 저장 칸은 그 줄에 칸 이름이 정말 있어야 한다. 이름을 이어 붙여 짓는 칸은 앞머리만 본다
  const head = { 'synk.topikMock.v1.topik-ii': 'synk.topikMock.v1', 'synk.topikMock.v1.lang': '${STORAGE_KEY}.lang', 'synk.world.tutor.v1:guest': 'synk.world.tutor.v1:' };
  assert.deepEqual(list.filter((x) => x.n.key && !lines[x.path][x.line - 1].includes(head[x.n.key] ?? x.n.key)).map((x) => `${x.n.key} ${x.n.at}`), []);
  assert.ok(list.length > 90, `${list.length}줄`);
});

test('안 읽는 기록, 모르는 축, 보내는 곳 없는 칸, 새는 칸, 말없이 달라지는 칸이 없다', () => {
  const a = audit(tables);
  for (const k of ['unread', 'unknown', 'unfed', 'leaks', 'silent', 'strangers']) assert.deepEqual(a[k], [], k);
});

test('설계서에 적은 수와 같다', () => {
  const a = audit(tables), doc = readFileSync(new URL('../../설계_회원이해_20261225.md', import.meta.url), 'utf8'), says = (...list) => { for (const t of list) assert.ok(doc.includes(t), `설계서에 없는 말: ${t}`); };
  assert.deepEqual([a.today, a.shown, a.seats, a.apps], [43, 30, 150, 34]);
  says(`지금 | 설계대로 되면 |`, `| ${a.today}곳 | ${a.seats}곳 |`, `| ${a.shown}곳 | |`, `| ${a.reachToday.lang}곳 | ${a.reach.lang}곳 |`, `| ${a.reachToday.grade}곳 | ${a.reach.grade}곳 |`, `이 한 줄이 ${a.seats}개`);
  // 무엇으로 채우나. 고르신 것과 말씀하신 것과 놓친 말이 대부분이고, 하는 방식에서 본 것은 나머지다
  const old = new Set(apps.filter((x) => x.into).map((x) => x.id)), axisOf = Object.fromEntries(axes.map((x) => [x.id, x])), live = needs.filter((n) => !old.has(n.app) && axisOf[n.axis].from.some((r) => [r.app].flat().some((f) => f !== n.app && may(axisOf[n.axis], f, n.app, { open: true, kind }))));
  const told = (x) => x.how === 'never' || x.cross === 'free' || x.from.every((r) => r.of === 'pick' || r.said), words = live.filter((n) => axisOf[n.axis].how === 'words').length, ways = live.filter((n) => axisOf[n.axis].how !== 'words' && !told(axisOf[n.axis])).length;
  assert.equal(live.length, a.seats); says(`${a.seats}곳 가운데 ${a.seats - ways}곳은`, `나머지 ${ways}곳만`, `${needs.filter((n) => n.now && (n.now === 'skill' || n.axis === 'skill')).length}곳(곧 새 게임으로 바뀔 옛 게임 여섯의 첫 문항과 싱크타운의 말 수준) | ${words + ways}곳 |`);
  for (const [risk, text] of [['soft', '행동이면 세 번쯤 본 뒤'], ['seen', '행동이면 다섯 번쯤 본 뒤'], ['skip', '본인이 말씀하신 것만'], ['ask', '누르셔야 바뀐다']]) says(`${text} | ${live.filter((n) => n.risk === risk).length}곳 |`);
  // 쌓인 기록이 갈 곳, 적을 일, 아는 것
  for (const [way, text] of Object.entries(WAYS)) says(`| ${text} | ${stores.filter((x) => x.way === way).length} |`);
  assert.deepEqual([Object.keys(ACTS).length, axes.length, axes.filter((x) => x.cross === 'stay').length], [15, 47, 6]); says('열다섯 가지', '마흔일곱 가지', '여섯은 건너가지 않는');
  // 앱 하나가 태어나면 첫날부터 채워지는 자리와, 그 앱이 값을 보내는 자리
  const gets = (id) => live.filter((n) => n.app === id).length, gives = (id) => live.filter((n) => n.app !== id && axisOf[n.axis].from.some((r) => [r.app].flat().includes(id)) && may(axisOf[n.axis], id, n.app, { open: true, kind })).length;
  assert.deepEqual([gets('kitchen'), gives('kitchen'), gives('level')], [12, 39, 60]); says('부엌 안의 열두 자리', '서른아홉 자리', '예순 자리');
  for (const s of Object.values(scenes)) says(`| ${s.did.join(' ')} | ${values.friend[s.friend]} | ${s.like} |`);
});

test('적는 일과 갈래와 문턱은 정해 둔 것만 쓴다', () => {
  for (const ax of axes) { assert.ok(GROUPS[ax.group], ax.id); for (const r of ax.from) if (r.act) assert.ok(ACTS[r.act], `${ax.id} ${r.act}`); }
  for (const n of needs) assert.ok(n.risk in FLOOR && n.to && n.plain !== undefined, `${n.app}.${n.slot}`);
  assert.equal(new Set(needs.map((n) => `${n.app}.${n.slot}`)).size, needs.length, '한 앱에 같은 칸이 둘');
  assert.equal(new Set(apps.map((a) => a.id)).size, apps.length);
});

test('급수와 돈과 날짜는 정하지 않고 권하기만 한다', () => {
  const quiet = ['어느 말로 열까', '문제의 급', '언어 단계', '안내문 켜기', '첫 급', '성적이 나오는 날', '첫 줄']; // 화면의 말 수준만 맞추거나 알려 드리기만 하는 칸
  for (const n of needs.filter((x) => ['grade', 'fund', 'budget', 'exam', 'trip'].includes(x.axis))) assert.ok(n.risk === 'ask' || quiet.includes(n.slot) || n.slot === '먼저 권할 앱', `${n.app}.${n.slot}`);
});

// 축마다 나올 법한 값을 넣어 모든 바꿈이 넘어지지 않고, 적어도 한 번은 원래 값과 달라지는지 본다
const words = book({ words: { 'ko.grammar.S447': { 'level|': { wrong: 2, miss: T - 1 } } } }, T);
const tries = { scene: Object.keys(scenes), lang: ['mn', 'en'], sound: [false], text: ['large'], motion: ['reduced'], name: [{ ko: '사라' }], span: [3, 6, 24], hour: ['7', '2'], gone: [1], pace: [1.3, 0.8], dive: ['brief', 0.9], finish: [0.2], again: [0.8, 0.2], hard: [0.9], together: [0.9], help: ['step', 0.8], friend: ['noya'], script: [true, false], grade: [4, 1], course: [{ grade: 4, deck: 'level-u13' }, { grade: 2, deck: 'hangul-w3' }], exam: ['2027-01-10'], weak: [['writing']], words: [words], snag: [['audio']], skill: ['어려움'], topics: [['music', 'photography'], ['games', 'reading-books'], ['travel-food', 'nature', 'cooking']], stars: [['하린']], never: [['민재']], food: [['dumplings', 'coffee']], taste: [['quiet', 'walk']], spots: [['성수']], trip: ['2027-01-20', '2027-01-05'], place: ['mn', 'kr'], aim: ['work', 'study', 'degree'], fund: [12000000], easy: [true], job: ['team', 'shop'], chore: [['ad', 'reply']], shop: [{ shop: '달무리 카페', industry: '카페' }], budget: ['short'], look: [['hook']] };
test('모든 바꿈이 값을 내고, 권하는 말이 모두 만들어진다', () => {
  const me = { gone: { at: T - 9 * 86400000 } };
  for (const n of needs) {
    const got = tries[n.axis].flatMap((v) => (n.use ? [T, new Date(2027, 0, 9, 12).getTime()].map((t) => n.use(v, me, t)) : [v])).filter((v) => v !== undefined);
    assert.ok(got.some((v) => JSON.stringify(v) !== JSON.stringify(n.plain)), `${n.app}.${n.slot}`);
    if (n.line) assert.ok(n.line({ value: got[0] }).length > 4, `${n.app}.${n.slot}`);
  }
  // 권하는 줄은 어느 하루에는 반드시 나와야 한다. 한 번도 나오지 않는 줄은 표에 둘 까닭이 없다
  const days = Array.from({ length: 45 }, (_, i) => [T + i * 86400000, T + i * 86400000 + 9 * 3600000]).flat(), who = [me, { ...me, spots: { value: ['북촌', '성수'] } }], many = book({ words: Object.fromEntries(['a', 'b', 'c'].map((id) => [id, { 'level|': { wrong: 1, miss: T - 1 } }])) }, T);
  for (const c of calls) {
    const hit = [...tries[c.axis], ...(c.axis === 'words' ? [many] : [])].flatMap((v) => who.flatMap((m) => days.map((t) => [v, c.when(v, m, t)]))).find(([, h]) => h);
    assert.ok(hit && c.line(...hit).length > 4, `${c.app} ${c.axis} ${c.why}`);
  }
});

test('며칠 남았는지는 달력으로 센다. 시험 날 아침에 「내일 시험」이라고 하지 않는다', () => {
  const box = { ...empty(), open: { v: true, at: T } }; note(box, tables, { at: T, app: 'level', act: 'pick', what: 'exam', pick: '2027-01-10', by: 'said' }); note(box, tables, { at: T, app: 'travel', act: 'pick', what: 'trip', pick: '2027-01-23', by: 'said' }); note(box, tables, { at: T, app: 'travel', act: 'save', spot: ['통인시장', '북촌'] });
  const top = (m, d, h) => next(tables, box, new Date(2027, m - 1, d, h).getTime())[0]?.why;
  for (const h of [0, 7, 12, 23]) { assert.match(top(1, 9, h), /내일 시험/, `전날 ${h}시`); assert.match(top(1, 10, h), /오늘 시험/, `그날 ${h}시`); assert.doesNotMatch(top(1, 11, h), /시험/, `이튿날 ${h}시`); }
  assert.match(top(1, 8, 12), /시험까지 2일/);
  assert.match(next(tables, box, new Date(2027, 0, 12, 9).getTime()).find((x) => x.app === 'travel').why, /2곳이에요. 가시는 날까지 11일/); // 이미 담아 두셨으면 짜 드리겠다고 다시 여쭙지 않는다
  assert.equal(top(1, 23, 8), '오늘은 통인시장부터 가 볼까요');
});

// 지금 이미 되는 것은 한 번 고르거나 한 번 하신 것만으로 새 엔진에서도 그대로 되어야 한다
test('지금 다른 앱의 값이 오는 자리는 새 엔진에서도 한 번이면 온다', () => {
  const kept = axes.filter((a) => a.kept).map((a) => a.id), bad = [];
  for (const n of needs.filter((x) => x.now && !kept.includes(x.axis))) {
    const ax = axes.find((a) => a.id === n.axis), hits = ax.from.flatMap((r) => [r.app].flat().filter((from) => from !== n.app).flatMap((from) => tries[n.axis].flatMap((v) => {
      const e = { at: T - 1000, app: from, act: r.act, ...(r.if ?? {}) };
      if (r.of === 'pick') Object.assign(e, { by: 'said', pick: theirs(tables, n.axis, from, v) }); else if (r.of) e[r.of] = theirs(tables, n.axis, from, [v].flat()[0]);
      return fit(n.app, tables, { ...note(empty(), tables, e), open: { v: true, at: T } }, T).filter((f) => f.slot === n.slot && f.used);
    })));
    if (!hits.length) bad.push(`${n.app}.${n.slot} ${n.axis}`);
  }
  assert.deepEqual(bad, []);
});

test('묻지 않고 건너뛰는 칸은 말씀으로 채워지는 축만 읽는다', () => {
  for (const n of needs.filter((x) => x.risk === 'skip')) { const ax = axes.find((a) => a.id === n.axis); assert.ok(ax.how === 'never' || ax.from.every((r) => r.of === 'pick'), `${n.app}.${n.slot}`); }
});

test('손님께 하는 말에 성격이나 나이를 단정하는 말이 없다', () => {
  const lines = needs.filter((n) => n.line).map((n) => n.line({ value: tries[n.axis][0] }));
  assert.deepEqual(lines.filter((l) => /성격|성향|타입|급하|느리|게으|나이|남성|여성|분석|파악/.test(l)), []);
});

/* ── 앱마다 다른 값 ── */

test('앱이 마칠 때 적는 장면은 모두 표에 있고, 표의 장면은 모두 어느 앱이 적는다', () => {
  const code = readFileSync(new URL('./앱.mjs', import.meta.url), 'utf8'), part = code.split('scene: `travel.${')[1].split('}`')[0]; // 서울 하루는 이름의 뒷부분을 골라 붙인다
  const wrote = [...new Set([...[...code.matchAll(/'((?:drive|kitchen)\.[a-z]+)'/g)].map((m) => m[1]), ...[...part.matchAll(/'([a-z]+)'/g)].map((m) => `travel.${m[1]}`)])];
  assert.deepEqual(wrote.sort(), Object.keys(scenes).sort());
  for (const [id, s] of Object.entries(scenes)) { assert.ok(s.friend in values.friend, id); assert.ok(s.like.startsWith(values.friend[s.friend]) && s.did.length === 2, id); }
});

test('닮은 친구는 한 번 하신 일로도 오고, 되풀이하신 일이 먼저고, 함께 쓰기를 끄시면 비어 있다', () => {
  const seen = (list, open = true) => { const box = empty(); box.open = { v: open, at: T }; for (const [scene, days] of list) note(box, tables, { at: T - days * 86400000, app: scene.split('.')[0], act: 'done', scene }); return fit('me', tables, box, T).find((f) => f.slot === '닮은 친구'); };
  assert.equal(seen([['drive.early', 0]]).value.friend, 'vito');
  assert.equal(seen([['kitchen.exact', 1], ['drive.early', 0]]).value.friend, 'vito', '한 번씩이면 나중에 하신 일');
  assert.equal(seen([['kitchen.little', 2], ['kitchen.little', 1], ['drive.early', 0]]).value.friend, 'moru', '되풀이하신 일이 먼저');
  assert.equal(seen([['kitchen.little', 40], ['kitchen.little', 41], ['drive.early', 0]]).value.friend, 'vito', '한 달 넘은 일은 물러난다');
  assert.deepEqual([seen([['drive.early', 0]], false).used, seen([]).used], [false, false]);
});

test('번역표는 있는 축과 앱과 칸에만 있고, 모두의 값은 한 벌에서만 고른다', () => {
  const ids = new Set(apps.map((a) => a.id));
  for (const [axis, by] of Object.entries(dialects)) {
    assert.ok(axes.some((a) => a.id === axis), axis);
    for (const [who, pairs] of Object.entries(by)) {
      const [app, slot] = who.split('.');
      assert.ok(ids.has(app) && (!slot || needs.some((n) => n.app === app && n.slot === slot && n.axis === axis)), `${axis} ${who}`);
      for (const [mine] of pairs) assert.ok(values[axis] ? mine in values[axis] : Number.isInteger(mine), `${axis} ${who} ${mine}`);
      for (const side of [0, 1]) { const list = pairs.filter((p) => p[2] !== (side ? '>' : '<')).map((p) => p[side]); assert.equal(new Set(list).size, list.length, `${axis} ${who}에서 ${side ? '들어오는' : '나가는'} 값이 둘로 갈린다`); }
    }
  }
});

const source = (path) => execFileSync('git', ['show', `${COMMIT}:experiences/${path}`], { cwd: root, maxBuffer: 1 << 26 }).toString();
const constant = (path, name) => Function(`return ${new RegExp(`const ${name} = (\\{[^;]*\\});`).exec(source(path))[1]}`)();

test('지금 앱 사이에 있는 번역표 셋과 똑같이 옮긴다', () => {
  const go = (axis, from, to, table) => { for (const [a, b] of Object.entries(table)) assert.equal(theirs(tables, axis, to, ours(tables, axis, from, a)), b, `${axis} ${from} ${a}`); };
  go('job', 'check', 'quote', constant('studio-fit/handoff.mjs', 'FIT_CAT'));
  assert.equal(ours(tables, 'budget', 'check', 'undecided'), undefined, '아직 정하지 않음은 예산이 아니다'); // 예산은 하시는 일까지 보아야 정해져 아래에서 따로 본다
  go('look', 'quote', 'pulse', constant('studio-fit/core.mjs', 'FIT_WIN_MAP'));
});

test('진단의 예산은 하시는 일까지 보고, 지금 견적에 나오는 상품과 똑같이 들어간다', () => {
  const all = constant('studio-fit/handoff.mjs', 'FIT_BUDGET'), by = constant('boss-diagnosis/data.mjs', 'FIT_BUDGET_BY_ROLE'), put = (to) => (app, job, budget) => {
    const box = { ...empty(), open: { v: true, at: T } }; for (const [what, pick] of [['job', job], ['budget', budget]]) note(box, tables, { at: T, app, act: 'pick', what, pick, by: 'said' });
    return fit(to, tables, box, T).find((f) => f.slot === '예산').value;
  }, quote = put('quote'), pulse = put('pulse');
  const pair = { b99: 'photo', b29: 's15', b59: 's30', b149: 's60', b250: 'corp' }; // 같은 값의 견적 칸과 의뢰서 상품
  for (const role of ['store', 'brand', 'solo', 'org']) for (const budget of ['zero', 'mid', 'high']) { const now = by[budget]?.[role] ?? all[budget]; assert.deepEqual([quote('check', role, budget), pulse('check', role, budget)], [now, pair[now]], `${role} ${budget}`); }
  for (const [a, b] of Object.entries(pair)) for (const job of ['food', 'place', 'app']) { assert.equal(quote('pulse', job, b), a, `의뢰서에서 고르신 상품은 그대로다 ${job} ${b}`); assert.equal(pulse('quote', 'brand', a), b, a); }
});

// 앱의 고르기에 없는 값이 들어가면 화면은 아무것도 고르지 않은 것처럼 보이거나 엉뚱한 기본값으로 열린다
test('고르기가 정해진 칸에는 그 고르기에 있는 값만 들어간다', () => {
  const keys = (path, from, to) => Object.keys(Function(`return ${source(path).split(from)[1].split(to)[0]}`)()), put = (axis, app, slot) => Object.keys(values[axis]).map((v) => theirs(tables, axis, app, v, slot)).filter((v) => v !== undefined);
  const only = (axis, app, slot, list) => { const got = put(axis, app, slot); assert.ok(got.length, `${app}.${slot}`); assert.deepEqual(got.filter((v) => !list.includes(v)), [], `${app}.${slot}`); };
  only('friend', 'town', '말을 거는 친구', keys('synk-town/day-ask.mjs', 'TUTORS = Object.freeze(', ');'));
  only('topics', 'travel', '하고 싶은 것', keys('path-travel/planner-chooser.mjs', 'CHOOSER_INTENTS = freeze(', ');\n'));
  only('place', 'path', '서류를 낼 나라', [...source('path-app/admission-plan-ui.mjs').split('const countries = ')[1].split('\n')[0].matchAll(/\['(\w+)'/g)].map((m) => m[1]));
});

// 같은 커밋의 제품 코드를 그대로 불러 답을 견준다
const product = (path) => import(`data:text/javascript,${encodeURIComponent(source(path))}`);
test('점수를 급과 아쉬운 영역으로 읽는 셈이 LEVEL과 같고, 시험 날과 발표일은 제품의 달력과 같다', async () => {
  const { scoreOf } = await product('synk-level/lib/score.mjs'), steps = Array.from({ length: 21 }, (_, i) => i * 5), bad = [];
  for (const exam of [1, 2]) for (const listening of steps) for (const reading of steps) for (const writing of exam === 2 ? steps : [null]) {
    const s = { exam, listening, writing, reading }, r = scoreOf(exam, s); if (gradeOf(s) !== r.level || weakOf(s) !== (r.weakest ?? undefined)) bad.push(JSON.stringify(s));
  }
  assert.deepEqual(bad.slice(0, 5), []); assert.deepEqual([gradeOf({ exam: 2, listening: 20, writing: 10, reading: 20 }), weakOf({ exam: 2, listening: 90, writing: null, reading: 90 })], [0, undefined]);
  assert.deepEqual(results, Object.fromEntries(JSON.parse(source('play-common/topik-calendar.json')).pbt.map((r) => [r.exam, r.announce])));
});

// 저 앱에서 이 값이 왔을 때 채워지는 칸
const arrive = (n, r, from, v) => {
  const e = { app: from, act: r.act, ...(r.act === 'answer' && { thing: 'a', result: 'wrong', why: 'audio' }), ...(r.if ?? {}) }, box = { ...empty(), open: { v: true, at: T } }, theirsOf = (x) => theirs(tables, n.axis, from, x);
  if (r.of === 'pick') Object.assign(e, { by: 'said', pick: theirsOf(v) }); else if (r.of === 'minutes') e.ms = v * 60000; else if (r.of === 'hour') e.hour = v * 3; else if (r.of === 'pace') Object.assign(e, { ms: v * 3000, expect: 3000 }); else if (r.of && r.of !== 'why') e[r.of] = theirsOf([v].flat()[0]);
  for (let i = 1; i <= (r.of === 'pick' || r.said ? 1 : 30); i += 1) note(box, tables, { ...e, at: T - i * 60000 });
  return fit(n.app, tables, box, T).find((f) => f.slot === n.slot);
};
test('까닭 줄은 모든 값에서 말이 되고, 하지 않으신 앱의 이름을 대지 않는다', () => {
  const wide = { ...tries, grade: [0, 1, 2, 3, 4, 5, 6], name: [{ ko: '사라', raw: 'Sara' }, { raw: 'Bolor' }] }, seen = new Set();
  for (const n of needs.filter((x) => x.line)) for (const r of axes.find((a) => a.id === n.axis).from) for (const from of [r.app].flat().filter((x) => x !== n.app)) for (const v of values[n.axis] ? Object.keys(values[n.axis]) : wide[n.axis]) {
    const f = arrive(n, r, from, v); if (!f.used || !f.changed) continue;
    const line = n.line(f), at = `${from} → ${n.app}.${n.slot} 「${line}」`, who = /^(.+)에서 /.exec(line)?.[1]; seen.add(n);
    assert.doesNotMatch(line, /undefined|null|NaN|object|0급/, at);
    if (who) assert.equal(who, called[from], at);
    if (/서울 하루에/.test(line)) assert.equal(from, 'travel', at);
    if (/힘들다고/.test(line)) assert.ok(['check', 'solio'].includes(from), at);
    if (/읽으시니/.test(line)) assert.equal(v, true, at);
  }
  assert.deepEqual(needs.filter((n) => n.line && !seen.has(n)).map((n) => `${n.app}.${n.slot}`), [], '다른 앱에서 온 값으로 한 번도 말해 보지 않은 줄');
});

const tell = (app, what, pick) => note(empty(), tables, { at: T, app, act: 'pick', what, pick, by: 'said' });
test('앱이 모르는 값은 적히지도 들어가지도 않는다', () => {
  const on = (box) => Object.assign(box, { open: { v: true, at: T } });
  assert.equal(slot(on(tell('path', 'aim', 'study')), 'cost', '어떤 과정').why, 'word', '유학이라고만 하셨으면 학부인지 어학연수인지 정하지 않는다');
  assert.equal(slot(on(tell('cost', 'aim', 'language')), 'path', '첫 목표').value, 'study');
  assert.equal(slot(on(tell('me', 'topics', ['music', 'cooking'])), 'desk6', '오늘의 일터').value, 'cafe', '일터와 짝이 없는 관심은 건너뛴다');
  assert.equal(slot(on(tell('me', 'friend', 'mongle')), 'h365', '함께할 친구').why, 'word', '그 앱에 없는 친구는 넣지 않는다');
  assert.equal(slot(on(tell('me', 'friend', 'noya')), 'h365', '함께할 친구').value, 'noya');
  assert.deepEqual(tell('path', 'aim', '모르는 값').rows, {});
  // 일터 체험에서는 여섯 말을 고를 수 있고 다른 앱은 셋이다. 유학 앱은 둘뿐이다
  const vi = tell('desk6', 'lang', 'vi'), mn = tell('level', 'lang', 'mn');
  for (const app of ['level', 'mock', 'h365', 'path', 'kitchen']) assert.equal(slot(vi, app, '화면 말').value === 'vi', app === 'kitchen', app);
  assert.deepEqual(['path', 'h365', 'desk6'].map((app) => slot(mn, app, needs.find((n) => n.app === app && n.axis === 'lang').slot).used), [false, true, true]);
});

test('오늘 하루치로 고르신 것은 되풀이되어야 건너가고, 늘 좋아하신다고 한 것은 바로 건너간다', () => {
  const box = { ...empty(), open: { v: true, at: T } }, day = 86400000, today = (ago, ...pick) => note(box, tables, { at: T - ago * day, app: 'travel', act: 'pick', what: 'food', pick }), menu = () => slot(box, 'kitchen', '첫 메뉴'), again = () => slot(box, 'travel', '먹고 싶은 것');
  today(9, 'noodles', 'bakery'); assert.deepEqual([menu().used, again().value], [false, ['bakery', 'noodles']], '한 번은 그날의 일이라 서울 하루 안에서만 다시 골라 둔다');
  today(5, 'noodles'); assert.deepEqual([menu().value, menu().need.line(menu()), again().value], ['국수', '서울 하루에서 고르신 음식이에요', ['noodles']], '두 번이면 부엌이 알아보고, 어쩌다 한 번 고르신 빵은 빠진다');
  note(box, tables, { at: T - day, app: 'kitchen', act: 'save', food: '만두' }); assert.deepEqual([again().value, again().need.line(again())], [['dumplings'], '좋아한다고 하신 음식이에요'], '부엌에서 마음에 든다고 하신 음식이 다음 서울 하루에 골라져 있다');
  note(box, tables, { at: T, app: 'travel', act: 'pick', what: 'food', pick: 'soup', by: 'said' }); assert.deepEqual([menu().value, menu().need.line(menu())], ['국밥', '좋아한다고 하신 음식이에요']);
});

test('지금 있는 곳과 고향과 시험 본 곳을 섞지 않는다', () => {
  const from = axes.find((a) => a.id === 'place').from.flatMap((r) => r.app);
  assert.ok(!from.includes('arrival') && !from.includes('expiry'));
});

/* ── 이미 쌓인 기록 ── */

test('쌓인 기록은 저마다 갈 곳이 있고, 건너가지 않는 것은 건너가지 않는 축으로만 간다', () => {
  const by = Object.fromEntries(axes.map((a) => [a.id, a])), ids = new Set(apps.map((a) => a.id));
  assert.equal(new Set(stores.map((s) => s.key)).size, stores.length);
  for (const s of stores) {
    assert.ok(s.way in WAYS && ids.has(s.app) && s.holds, s.key);
    for (const k of s.to) assert.ok(by[k], `${s.key} ${k}`);
    if (s.way === 'stay') assert.ok(s.to.length && s.to.every((k) => by[k].cross === 'stay'), s.key);
    if (['first', 'tab', 'sign'].includes(s.way)) assert.ok(s.to.some((k) => by[k].cross !== 'stay') && s.to.every((k) => by[k].from.some((r) => [r.app].flat().includes(s.app))), `${s.key}에서 온 값을 받는 축이 없다`);
  }
});

const old = (o) => (k) => (k in o ? (typeof o[k] === 'string' ? o[k] : JSON.stringify(o[k])) : null);
const ways = { id: (x) => ({ 'u13.g02': 'ko.grammar.S447' })[x], round: (n) => ({ 110: '2027-01-10' })[n] };
const start = (o) => seed(empty(), tables, stores, old(o), T, ways);
const slot = (box, app, name) => fit(app, tables, box, T).find((f) => f.slot === name);

test('첫날: LEVEL에서 고른 몽골어가 다른 앱을 처음 여는 순간부터 따라온다', () => {
  const box = start({ 'synk.level.lang': 'mn' });
  for (const app of ['mock', 'cost', 'board', 'world', 'kitchen']) assert.equal(slot(box, app, '화면 말').value, 'mn', app);
  assert.equal(slot(box, 'path', '화면 말').why, 'word', '유학 앱에는 아직 몽골어가 없어 지금처럼 열린다');
});

test('첫날: 옛 칸끼리 말이 다르면 비워 두고, 다음에 고르신 것이 어디로나 간다', () => {
  const box = start({ 'synk.level.lang': 'mn', 'synk.world.lang': 'ko' });
  assert.equal(slot(box, 'mock', '화면 말').used, false);
  note(box, tables, { at: T, app: 'mock', act: 'pick', what: 'lang', pick: 'mn', by: 'said' });
  assert.equal(slot(box, 'world', '화면 말').value, 'mn');
});

test('첫날: 앱마다 다르게 적은 같은 말은 같은 말로 치고, 더 자세한 쪽을 쓴다', () => {
  const shop = read(start({ 'synk.bossDiagnosis.v1': { pick: { role: 'store', bottleneck: 'ad', budget: 'mid' } }, 'synk.studioFit.v1': { pick: { cat: 'space', budget: 'b29', feel: 'hook' }, screen: 'pick' }, 'synk.aiOneTask.v1': { v: 1, runs: [{ date: '2026-12-20', role: 'shop', task: 'promo', before: 30, after: 10 }], kept: {}, last: { role: 'shop', task: 'promo' } } }), tables, T);
  assert.deepEqual([shop.job.value, shop.budget.value, ...shop.look.value], ['shop', 'short', 'hook']);
  assert.deepEqual(shop.chore.value, ['ad']);
  const study = { 'synk-path-guest-document-v1': { state: { primaryGoal: 'study', location: 'abroad' } } };
  assert.equal(read(start({ ...study, 'synk.studyCostCheck.v1': { track: 'undergraduate' } }), tables, T).aim.value, 'degree', '유학과 대학 입학은 어긋나지 않는다');
  assert.equal(read(start({ ...study, 'synk.studyCostCheck.v1': {} }), tables, T).aim.value, 'study');
  assert.equal(read(start({ 'synk.bossDiagnosis.v1': { pick: { role: 'store' } }, 'synk.aiOneTask.v1': { last: { role: 'teacher' } } }), tables, T).job, undefined, '정말 다르면 비워 둔다');
});

test('첫날: 옛 학교의 학습 목표는 켜 두신 것만, 고르신 날과 함께 읽는다', () => {
  const at = '2026-12-20T03:00:00.000Z', prov = (...ks) => Object.fromEntries(ks.map((k) => [k, { at }]));
  const life = (status) => ({ 'synk.life-korean.progress.v1:guest': { version: 1, owner: 'guest', display: { version: 1, language: 'mn' }, hangul: { version: 1, answer: 'reads', at: T - 864e5, via: 'question' }, learningProfile: { profile: { status, consent: true, values: { reasons: ['exam'], primaryReason: 'exam', examDate: '2027-04-11', textSize: 'large', explanation: 'brief' }, provenance: prov('reasons', 'primaryReason', 'examDate', 'textSize', 'explanation') } } } });
  const me = read(start(life('active')), tables, T), off = read(start(life('paused')), tables, T);
  assert.deepEqual([me.lang.value, me.script.value, me.aim.value, me.exam.value, me.text.value, me.dive.value], ['mn', true, 'exam', '2027-04-11', 'large', 'brief']);
  assert.equal(me.aim.at, Date.parse(at)); assert.equal(off.aim, undefined); assert.equal(off.lang.value, 'mn');
});

test('첫날: LEVEL의 점수와 틀린 문형, 고른 시험을 읽고, 진짜로 고르신 것이 오면 그쪽이 이긴다', () => {
  const box = start({ 'synk.level.v1': { v: 1, done: ['u13-01'], scores: { exam: 2, listening: 52, writing: 30, reading: 48 }, plan: { round: 110, start: '2026-12-20', blocks: 4, at: T - 864e5 }, missed: { u13: ['u13-g02-2', 'u13-g02-3', 'u13-w99-1'] } } });
  const me = read(box, tables, T);
  assert.equal(me.grade.value, 3); assert.equal(me.exam.value, '2027-01-10'); assert.equal(me.script.value, true);
  assert.deepEqual(me.words.value.map((w) => [w.thing, w.state]), [['ko.grammar.S447', 'stuck']]);
  note(box, tables, { at: T - 9e9, app: 'path', act: 'pick', what: 'grade', pick: 4, by: 'said' }); // 백 일 전이라도 날이 적힌 말씀이 옛 칸을 이긴다
  assert.equal(read(box, tables, T).grade.value, 4);
});

test('첫날: 때가 적힌 한글 답은 그때와 함께 읽어, 앞서 「한글부터」라고 하신 답에 지지 않는다', () => {
  const day = (d) => T - (24 - d) * 86400000, me = (o) => read(start(o), tables, T).script;
  const asked = { seat: { at: 0, when: day(1) } }, done = { graduated: { at: new Date(day(20)).toISOString() } };
  assert.deepEqual([me({ 'synk.level.v1': asked }).value, me({ 'synk.level.v1': asked, 'synk.hangul-stage.v1': done }).value, me({ 'synk.level.v1': { seat: { at: 3, when: day(22) } } }).at], [false, true, day(22)]);
});

test('첫날: 가진 급수와 배우는 자리를 섞지 않는다', () => {
  // 3급을 받고 4급 과정을 배우시는 분
  const level = start({ 'synk.level.v1': { v: 1, done: ['u13-01', 'u13-02'], scores: { exam: 2, listening: 52, writing: 30, reading: 48 }, plan: { round: 110, start: '2026-12-20', blocks: 4, at: T - 864e5 }, missed: {} } }); level.open = { v: true, at: T };
  assert.deepEqual([slot(level, 'path', '한국어 급수').value, slot(level, 'kitchen', '어느 말로 열까').value, slot(level, 'town', '언어 단계').value, slot(level, 'mock', '볼 시험').value, slot(level, 'mock', '먼저 볼 영역').value], [3, 'level-u13', 'L3', 'TOPIK II 전체', 'writing']);
  // 옛 학교에서 목표로 고르신 급은 가진 급수가 아니다
  const goal = { version: 1, owner: 'guest', learningProfile: { profile: { status: 'active', consent: true, values: { primaryReason: 'exam', targetGrade: 4 }, provenance: { targetGrade: { at: '2026-12-20T03:00:00.000Z' } } } } }, me = read(start({ 'synk.life-korean.progress.v1:guest': goal }), tables, T);
  assert.deepEqual([me.grade, me.course.value], [undefined, { grade: 4 }]);
  // 합격선에 못 미친 점수는 2급이 아니라 급수 없음이다
  const none = start({ 'synk.level.v1': { v: 1, done: [], scores: { exam: 2, listening: 30, writing: 10, reading: 30 }, missed: {} } }); none.open = { v: true, at: T };
  assert.deepEqual([read(none, tables, T).grade.value, slot(none, 'path', '한국어 급수').need.line({ value: 0 }), slot(none, 'level', '시작 자리').used], [0, '급수 없이 갈 수 있는 과정부터 찾아보았어요', false]);
});

test('첫날: 한글 이름을 미루신 분의 로마자 이름으로 부르지 않고, 이름 카드에만 적어 둔다', () => {
  const named = (o) => { const box = start({ 'synk.world.arrival.v1:guest': { version: 1, ...o } }); box.open = { v: true, at: T }; return ['kitchen.손님이 부르는 이름', 'name.이름 칸'].map((x) => slot(box, ...x.split('.')).value); };
  assert.deepEqual(named({ name: 'Bolor', nameEn: 'Bolor' }), ['사장님', 'Bolor']); assert.deepEqual(named({ name: '볼로르', nameEn: 'Bolor' }), ['볼로르', 'Bolor']); assert.deepEqual(named({ name: '사라' }), ['사라', '사라']);
  assert.deepEqual(read(start({ 'synk.miri-week.v1': { name: { ko: '바트', own: '' } } }), tables, T).name.value, { ko: '바트' }, 'HANGUL 365에서 지은 이름도 온다');
});

test('첫날: 깨진 칸이나 켜져 있는 소리는 아무것도 지어내지 않는다', () => {
  const box = start({ 'synk.level.v1': '{깨짐', 'synk.world.seoul.sound': 'on', 'synk.campusCafe.ui': 'null', 'synk-path-travel-planner-v4': { consent: false, query: { date: '2027-02-03' } }, 'synk.studyCostCheck.v1': [] });
  assert.deepEqual(box, empty());
  assert.equal(read(start({ 'synk.world.sound': 'true' }), tables, T).sound.value, true, '학교의 소리 칸은 손님이 누르실 때만 적히므로 켜신 것도 고르신 것이다');
  assert.equal(gradeOf({ exam: 2, listening: 90, writing: null, reading: 90 }), undefined);
});

test('첫날 읽을 수 있는 칸을 모두 채워 넣어도 넘어지지 않고, 적어 둔 곳으로만 간다', () => {
  const all = { 'synk.level.lang': 'mn', 'synk.world.seoul.sound': 'off', 'synk.world.maru.reduced': 'true', 'synk.miri-week.v1': { prefs: { language: 'mn', tutor: 'noya', reduceMotion: 'on' }, from: 7, name: { ko: '사라', own: 'Sara' } }, 'synk.hangul-stage.v1': { v: 1, skipped: true },
    'synk.idiomDaily.v1': { review: [{ id: 'i12', from: '2026-12-24', format: 'blank' }] }, 'synk.world.arrival.v1:guest': { version: 1, name: '사라', nameEn: 'Sara' }, 'synk-path-travel-planner-v4': { consent: true, updatedAt: '2026-12-24T00:00:00.000Z', query: { date: '2027-02-03' }, confirmedPreferences: [{ key: 'walk', value: true, status: 'confirmed', confirmedAt: '2026-12-24T00:00:00.000Z' }] },
    'synk.calm.v1': { history: [{ completedSec: 180, endedAt: '2026-12-24T14:00:00.000Z' }] }, 'synk.studyCostCheck.v1': { lang: 'mn', track: 'undergraduate', topik: 3, fundsManwon: 1200 }, 'synk.bossDiagnosis.v1': { pick: { role: 'store', bottleneck: 'ad', budget: 'undecided' } }, 'synk_owners_desk_v1': { profile: { shop: '달무리 카페', industry: '카페' } } };
  const me = read(start(all), tables, T), by = Object.fromEntries(stores.map((s) => [s.key, s]));
  for (const k of Object.keys(all)) assert.ok(by[k].read, k);
  const may = new Set(Object.keys(all).flatMap((k) => by[k].to));
  assert.deepEqual(Object.keys(me).filter((k) => !may.has(k)), []);
  assert.deepEqual([me.lang.value, me.sound.value, me.motion.value, me.friend.value, me.trip.value, me.span.value, me.shop.value.shop], ['mn', false, 'reduced', 'noya', '2027-02-03', 3, '달무리 카페']);
  assert.equal(me.budget, undefined, '아직 정하지 않음은 예산이 아니다');
});

test('첫날: 기기 언어와 같은 말은 고르신 것으로 치지 않는다', () => {
  const from = (device, cells) => read(seed(empty(), tables, stores, (k) => cells[k] ?? null, T, { device }), tables, T).lang?.value;
  assert.equal(from('ko', { 'synk.level.lang': 'ko' }), undefined); assert.equal(from('ko', { 'synk.level.lang': 'mn' }), 'mn');
  assert.equal(from('ko', { 'synk.level.lang': 'mn', 'synk.world.lang': 'ko' }), undefined, '칸끼리 다르면 비워 둔다');
});

test('첫날: 여럿이 쓰는 기기에서 주인이 다른 칸은 읽지 않는다', () => {
  const study = { v: 1, topik: 3, fundsWon: 12000000, owner: 'u_other' }, later = { arrivalDate: '2027-02-20', owner: 'guest' };
  for (const owner of [undefined, null, '', '!!']) assert.equal(read(start({ 'synk-path-study-v1': { ...study, owner } }), tables, T).grade, undefined, '주인 표시가 없거나 깨진 칸은 그 앱도 버린다');
  assert.equal(read(start({ 'synk-path-study-v1': study }), tables, T).grade, undefined);
  const me = read(start({ 'synk-path-study-v1': { ...study, owner: 'guest' }, 'synk-path-arrival-v1': later, 'synk-path-guest-document-v1': { state: { primaryGoal: 'job', location: 'unknown' } } }), tables, T);
  assert.deepEqual([me.grade.value, me.fund.value, me.trip.value, me.aim.value, me.place], [3, 12000000, '2027-02-20', 'work', undefined]);
});

test('첫날: 짜 둔 서울 하루의 동네가 경주의 달릴 길이 되고, 고른 튜터가 다른 앱에서도 나온다', () => {
  const like = (key, day) => ({ key, value: true, status: 'confirmed', confirmedAt: `2026-12-${day}T00:00:00.000Z` });
  const box = start({ 'synk-path-travel-planner-v4': { consent: true, updatedAt: '2026-12-24T00:00:00.000Z', confirmedPreferences: [like('noodles', 20), like('walk', 22)], query: { date: '2026-12-24' }, plan: { stops: [{ place: { area: '삼청·북촌' } }, { place: { area: '안국' } }, { place: { area: '북촌' } }] } }, 'synk.world.tutor.v1:guest': { version: 1, completed: true, tutor: 'marin' } });
  box.open = { v: true, at: T };
  assert.equal(read(box, tables, T).trip, undefined, '지난 날은 정한 날이 아니다');
  assert.deepEqual(read(box, tables, T).spots.value, ['북촌', '삼청', '안국']); assert.deepEqual(slot(box, 'drive', '달릴 길').value, ['북촌', '삼청', '안국']); assert.equal(slot(box, 'kitchen', '첫 손님').value, 'yuzu');
  assert.equal(slot(box, 'kitchen', '첫 메뉴').value, '국수', '확인하신 취향 가운데 음식만 부엌으로 간다'); assert.deepEqual(read(box, tables, T).taste.value, ['walk']);
});

// 진짜 표로 아무렇게나 섞은 한 달을 수백 벌 지어, 적는 차례와 합치는 방향에 답이 흔들리지 않는지 본다
test('적는 차례, 합치는 방향, 두 번 합치기, 지운 뒤 합치기 어느 쪽이든 답이 같다', () => {
  let s = 7; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647), one = (l) => l[Math.floor(rnd() * l.length)];
  const rules = axes.filter((a) => tries[a.id]).flatMap((a) => a.from.flatMap((r) => [r.app ?? apps.map((x) => x.id)].flat().map((app) => ({ a, r, app })))), ids = ['a', 'b', 'c'];
  const act = () => {
    const { a, r, app } = one(rules), v = one(tries[a.id]), e = { at: T - Math.floor(rnd() * 25 * 86400000), app, act: r.act, hour: one([1, 8, 13, 21]), ms: 1000 + rnd() * 9000, expect: 3000, help: one([0, 0, 1]), ...(r.if ?? {}) };
    if (r.act === 'answer') Object.assign(e, { thing: one(ids), result: r.if?.result ?? one(['right', 'wrong']), why: one(['audio', 'meaning', undefined]), skill: one(['쉬움', '어려움']) });
    if (a.how === 'never') Object.assign(e, { act: one(['hide', 'hide', 'show']), pick: one(ids) }); else if (r.act === 'pick') Object.assign(e, { by: 'said', pick: theirs(tables, a.id, app, v) }); else if (r.of && e[r.of] === undefined) e[r.of] = theirs(tables, a.id, app, [v].flat()[0]);
    return e;
  };
  const near = (v) => JSON.stringify(v, (_, x) => (typeof x === 'number' ? Number(x.toPrecision(7)) : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x));
  const see = (box) => near([read(box, tables, T), read(box, tables, T, (_, app) => app === 'kitchen')]), fill = (list, dev) => list.reduce((b, e) => note(b, tables, e), empty(dev)), mix = (l) => l.map((x) => [rnd(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  let filled = 0;
  for (let i = 0; i < 60; i += 1) { // 처음 지을 때는 300벌을 돌렸다
    const one1 = Array.from({ length: 60 }, act), two = Array.from({ length: 40 }, act), three = Array.from({ length: 20 }, act), a = fill(one1, '폰'), b = fill(two, '집'), c = fill(three, '학교');
    assert.equal(see(a), see(fill(mix(one1), '폰')), '적는 차례');
    assert.equal(see(merge(a, b)), see(merge(b, a)), '합치는 방향'); assert.equal(see(merge(merge(a, b), c)), see(merge(a, merge(c, b))), '합치는 차례');
    assert.equal(see(merge(a, a)), see(a), '제 사본과 합치기'); assert.equal(see(merge(merge(a, b), b)), see(merge(a, b)), '두 번 합치기');
    const app = one(['level', 'kitchen', 'travel', 'me']), gone = forget(structuredClone(a), app, T), left = merge(merge(a, b), gone);
    assert.equal(see(left), see(merge(gone, merge(b, a))), '지운 뒤 합치기'); assert.equal(Object.values(read(left, tables, T)).some((x) => app in x.by), false, `${app}에서 온 것이 되살아났다`);
    filled += Object.keys(read(a, tables, T)).length;
  }
  assert.ok(filled / 60 > 15, `${filled / 60}`); // 시험이 텅 빈 상자만 견주고 있지 않은지
});

test('한글 이름은 이 기기에만 두고 계정에는 올리지 않는다', () => {
  const box = start({ 'synk.world.arrival.v1:guest': { version: 1, name: '사라' }, 'synk.level.lang': 'mn' });
  assert.ok(read(box, tables, T).name); const up = carry(box, tables);
  assert.equal(read(up, tables, T).name, undefined); assert.equal(read(up, tables, T).lang.value, 'mn'); assert.ok(read(box, tables, T).name);
});

test('설계서 3절: 사라의 한 주가 적힌 그대로 일어난다', () => {
  const FORM = 'ko.grammar.S447', when = (d) => new Date(`${d}:00`).getTime(), box = empty('부산'); let now; // 사라가 있는 곳의 시계
  const did = (app, e) => note(box, tables, { at: (now += 60000), app, ...e }), said = (app, what, pick) => did(app, { act: 'pick', what, pick, by: 'said' }), cell = (app, slot) => fit(app, tables, box, now).find((c) => c.slot === slot), first = () => next(tables, box, now)[0];
  now = when('2027-01-04T21:00'); did('level', { act: 'open' }); said('level', 'lang', 'mn'); said('level', 'exam', '2027-01-10'); said('level', 'grade', 3);
  assert.deepEqual([cell('cost', '화면 말').value, cell('world', '화면 말').value], ['mn', 'mn']);
  said('name', 'name', { ko: '사라' });
  now = when('2027-01-05T15:00'); did('level', { act: 'open' }); said('level', 'course', { grade: 4, deck: 'level-u13' }); for (let i = 0; i < 2; i += 1) did('level', { act: 'answer', thing: FORM, result: 'wrong', help: 0 });
  // 켜시기 전에는 고르신 말만 따라간다
  assert.deepEqual([cell('kitchen', '화면 말').value, cell('kitchen', '손님이 할 말').value, cell('kitchen', '손님이 부르는 이름').value, cell('cost', '한국어 급수').why], ['mn', null, '사장님', 'closed']);
  now = when('2027-01-05T21:00'); box.open = { v: true, at: now }; assert.equal(first().app, 'kitchen');
  const kitchen = fit('kitchen', tables, box, now); did('kitchen', { act: 'open' });
  assert.deepEqual([cell('kitchen', '손님이 할 말').value, cell('kitchen', '손님이 부르는 이름').value, say(kitchen, box).slot], [[FORM], '사라', '손님이 할 말']); // 이름은 보면 알고, 까닭을 말씀드릴 것은 주문하는 말이다
  did('kitchen', { act: 'answer', thing: FORM, result: 'right', help: 0 }); assert.ok(!['level', 'kitchen'].includes(first()?.app), '방금 다녀온 앱은 또 권하지 않는다');
  now = when('2027-01-06T18:00'); assert.equal(cell('level', '되살리기 맨 앞').used, false); assert.deepEqual([book(box, now)[0].rest, book(box, now + 3 * 86400000)[0].rest], [true, false], '사흘만 물러난다');
  assert.deepEqual([cell('cost', '한국어 급수').value, cell('world', '시험일').value], [3, '2027-01-10']);
  now = when('2027-01-07T20:00'); did('travel', { act: 'open' }); said('travel', 'trip', '2027-02-03'); for (const spot of ['북촌', '성수', '한남']) did('travel', { act: 'save', spot }); did('travel', { act: 'save', spot: ['북촌', '성수', '한남'] }); said('travel', 'food', ['noodles']); // 하나씩 담고, 하루를 다 짜면 그 차례의 목록을 적는다
  assert.deepEqual([cell('drive', '달릴 길').value, cell('kitchen', '첫 메뉴').value], [['북촌', '성수', '한남'], '국수']);
  did('kitchen', { act: 'done', scene: 'kitchen.little' }); did('drive', { act: 'open' }); did('drive', { act: 'done', scene: 'drive.early' }); assert.equal(values.friend[cell('me', '닮은 친구').value.friend], '비토');
  now = when('2027-01-08T21:00'); said('hub', 'easy', true); assert.equal(cell('level', '오늘은 가볍게').value, true); assert.equal(cell('kitchen', '오늘은 가볍게').value, true);
  now = when('2027-01-09T21:00'); assert.equal(cell('level', '오늘은 가볍게').value, false, '어제의 가볍게는 빠진다'); assert.deepEqual([first().app, first().why], ['calm', '내일 시험이시죠. 3분만 쉬고 주무세요']);
  now = when('2027-01-10T08:00'); assert.equal(first().why, '오늘 시험이시죠. 신분증만 챙기세요');
  now = when('2027-01-11T08:00'); assert.equal(cell('world', '시험일').used, false); assert.equal(first().why, '담아 두신 곳이 3곳이에요. 가시는 날까지 23일 남았어요');
  now = when('2027-02-03T09:00'); assert.deepEqual([first().app, first().why], ['travel', '오늘은 북촌부터 가 볼까요']);
  now = when('2027-02-04T09:00'); assert.match(first().why, /^오늘 성적이 나와요/); did('level', { act: 'open' }); said('level', 'grade', 4); assert.deepEqual([cell('path', '한국어 급수').value, cell('cost', '한국어 급수').value], [4, 4], '급수를 고르시면 유학 앱과 비용 확인의 급수도 함께 바뀐다'); assert.doesNotMatch(String(first()?.why), /몇 급인지/, '이미 말씀하신 것은 다시 묻지 않는다');
});

test('시험 전날 저녁과 시험 날에는 다른 까닭이 아무리 모여도 공부와 놀이를 권하지 않는다', () => {
  const box = { ...empty(), open: { v: true, at: T } }, put = (app, e) => note(box, tables, { at: T, app, ...e }), said = (app, what, pick) => put(app, { act: 'pick', what, pick, by: 'said' }), at = (d) => next(tables, box, new Date(`${d}:00`).getTime());
  said('level', 'exam', '2027-01-10'); said('level', 'course', { grade: 4, deck: 'level-u13' }); said('me', 'topics', ['music', 'games', 'cooking']); for (const thing of 'abcde') put('level', { act: 'answer', thing, result: 'wrong' });
  for (let i = 0; i < 20; i += 1) { put('kitchen', { act: 'mode', pick: 'hard' }); put('beat', { act: 'again' }); put('town', { act: 'join', pick: 'with' }); }
  const study = (list) => list.filter((x) => ['study', 'play'].includes(kind[x.app])).map((x) => x.why), top = (d) => at(d)[0].why;
  assert.ok(study(at('2027-01-08T21:00')).length > 5); assert.match(top('2027-01-09T09:00'), /^내일 시험이시죠. 가볍게/);
  for (const h of ['18:00', '23:30']) { assert.equal(top(`2027-01-09T${h}`), '내일 시험이시죠. 3분만 쉬고 주무세요'); assert.deepEqual(study(at(`2027-01-09T${h}`)), []); }
  assert.deepEqual(study(at('2027-01-10T08:00')), ['오늘 시험이시죠. 신분증만 챙기세요']); assert.match(top('2027-01-10T20:00'), /애쓰셨어요/); assert.deepEqual(study(at('2027-01-10T20:00')), []);
  assert.ok(study(at('2027-01-11T08:00')).length > 5); assert.equal(fit('path', tables, box, new Date('2027-01-20T12:00:00').getTime()).find((f) => f.slot === '성적이 나오는 날').value, '2027-02-04');
  assert.match(top('2027-02-04T08:00'), /오늘 성적이 나와요/); assert.equal(read(box, tables, new Date('2027-02-05T08:00:00').getTime()).exam, undefined);
});
