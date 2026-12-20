// 3화 재생의 셈과 글(장 261217-LIFE-seoul-drama-ep3-play). 2화와 함께 쓰는 셈은 flow.test.mjs가 보고, 여기서는 3화에서 새로 생긴 것과 3화 강의로 다시 볼 것만 본다.
// 화면은 story-ep03.browser.test.mjs가 실제 브라우저에서 눌러 본다.
//   node --test experiences/drama/pilot/story/flow-ep03.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREEN_UNITS, units, sentences, screensOf, breakLines, itemFor, sceneLines, spokenLines, promptOf, endsFormal, lineToRetry, pickNewLines, newLineItem } from './flow.mjs';
import { WORDS, wordsOf } from './words.mjs';
import { createFakeHost } from './fake-host.mjs';
import { checkStoryLesson } from './lesson-shape.mjs';
import { planRevisit } from '../takes.mjs';

const file = JSON.parse(readFileSync(new URL('../world-lesson-s1e03.json', import.meta.url), 'utf8'));
const { lesson } = file;
const sara = { name: '사라', nameEn: 'SARA', from: '몽골' };
const where = (dream, team, student = sara) => ({ dream, team, student });
const WAYS = ['idol', 'actor'].flatMap((dream) => ['rivet', 'noctin'].map((team) => where(dream, team)));
const copy = () => structuredClone(file);

test('강의가 3화의 꼴 검사를 통과하고, 어느 길에서나 학생 줄은 5 · 3 · 0 · 0이다', () => {
  checkStoryLesson(file);
  assert.deepEqual(lesson.scenes.map((s) => s.kind), ['story', 'story', 'story', 'story', 'review']);
  for (const w of WAYS) {
    const said = lesson.scenes.slice(0, 4).map((scene) => sceneLines(scene, w).filter((x) => x.type === 'student').map((x) => x.id));
    assert.deepEqual(said, [['s1e03-1', 's1e03-2', 's1e03-3', 's1e03-4', 's1e03-5'], ['s1e03-6', 's1e03-7', 's1e03-8'], [], []], `${w.dream} ${w.team}`);
  }
  assert.deepEqual([lesson.goalLine, lesson.scenes[4].goal], ['s1e03-6', 's1e03-6']);
});

test('일부러 틀리게 하는 내 말은 말한 줄에도 다시 하기의 앞말에도 들어가지 않는다', () => {
  const wrong = lesson.scenes[1].items.find((x) => x.type === 'self');
  assert.equal(wrong.text, '커피 나오셨습니다!');
  for (const w of WAYS) {
    const lines = spokenLines(lesson, w);
    assert.ok(lines.every((x) => x.type === 'actor' || x.type === 'student'), '상대와 학생의 줄만 든다');
    assert.ok(!lines.some((x) => x.id === wrong.id));
    assert.equal(promptOf(lesson, w, 's1e03-6').id, 'ep03-seoha-03', '목표 줄의 앞말은 틀린 말이라고 알려 준 서하의 말이다');
  }
  // 판정이나 기록에 닿는 칸이 붙으면 강의 검사가 막는다: 화면이 이 줄에서 마이크를 켤 수 없다
  for (const [key, value] of Object.entries({ skill: 'ko.speaking.thank', to: 'polite', answerSec: 12, reviewed: true, blanks: [], goal: true })) {
    const bad = copy();
    bad.lesson.scenes[1].items.find((x) => x.type === 'self')[key] = value;
    assert.throws(() => checkStoryLesson(bad), new RegExp(`판정하지 않는 내 말에 ${key}가 있다`, 'u'));
  }
});

test('빈 연습실의 지문은 첫 오디션의 꿈대로 하나만 남고, 꿈을 모르면 아이돌의 것이다', () => {
  const item = lesson.scenes[3].items.find((x) => x.byDream);
  for (const dream of ['idol', 'actor']) {
    const got = itemFor(item, where(dream, 'rivet'));
    assert.deepEqual(got.caption, item.byDream[dream]);
    assert.ok(!('byDream' in got));
  }
  assert.notEqual(item.byDream.idol.ko, item.byDream.actor.ko);
  for (const none of [undefined, null, '', 'singer']) assert.deepEqual(itemFor(item, where(none, 'rivet')).caption, item.byDream.idol, String(none));
  assert.ok('byDream' in item, '받은 강의를 고치지 않는다');
});

test('전화를 먼저 받는 사람은 낸 팀의 리더이고, 전화로 들리는 말은 두 줄뿐이다', () => {
  const label = (team) => lesson.speakers[spokenLines(lesson, where('idol', team)).find((x) => x.id === 'ep03-leader-01').speaker].label;
  assert.deepEqual([label('rivet'), label('noctin')], ['Karin', 'Taehyuk']);
  for (const w of WAYS) assert.deepEqual(spokenLines(lesson, w).filter((x) => x.phone).map((x) => x.id), ['ep03-leader-01', 'ep03-jung-03']);
});

test('냉장고: 빨간 줄은 먼저 붙인 내 쪽지의 「꺼」 한 글자이고, 이름을 채워도 쪽지 차례가 그대로다', () => {
  const fridge = lesson.scenes[2].items.filter((x) => x.view === 'fridge').map((x) => itemFor(x, where('idol', 'rivet')));
  assert.deepEqual(fridge.map((x) => [!!x.door, (x.notes ?? []).map((n) => `${n.id}:${n.from}`), x.strike?.text ?? null]),
    [[true, ['note-mine:me'], null], [false, ['note-neighbor:neighbor'], '꺼']]);
  const mine = fridge[0].notes[0];
  assert.equal([...mine.text].filter((ch) => ch === '꺼').length, 1, '그을 글자가 쪽지에 하나뿐이라야 다른 자리에 긋지 않는다');
  assert.equal(fridge[1].strike.note, mine.id);
  // 영어와 몽골어 뜻에서도 같은 자리가 틀려 있고, 옆방 학생의 쪽지가 그 말을 바로잡는다
  assert.ok(mine.meaning.startsWith('Its ') && fridge[1].notes[0].meaning.includes('"It\'s," not "Its."'));
  assert.ok(mine.meaningMn.startsWith('Манаих ') && /«Манаих» биш, «манайх»/u.test(fridge[1].notes[0].meaningMn));
  // 답장 두 갈래는 같은 사람(나)의 쪽지 하나씩이다
  const fork = lesson.scenes[2].items.find((x) => x.type === 'choice');
  assert.deepEqual(fork.options.map((o) => [o.id, o.items[0].view, o.items[0].notes.map((n) => n.from)]), [['who', 'fridge', ['me']], ['thanks', 'fridge', ['me']]]);
  for (const [why, spoil] of [['앞서 붙은 쪽지가 아니다', (x) => { x.strike.note = 'note-ghost'; }], ['한 글자가 아니다', (x) => { x.strike.text = '꺼예'; }], ['한 글자가 아니다', (x) => { x.strike.text = '거'; }], ['쪽지를 쓴 사람', (x) => { x.notes[0].from = 'harin'; }], ['쪽지 이름이 겹친다', (x) => { x.notes[0].id = 'note-mine'; }]]) {
    const bad = copy();
    spoil(bad.lesson.scenes[2].items.find((x) => x.strike));
    assert.throws(() => checkStoryLesson(bad), new RegExp(why, 'u'), why);
  }
});

test('상대 대사와 소리로 들려주는 말은 두 줄(32칸) 안의 화면으로 나뉘고, 문장마다 제 뜻이 붙는다', () => {
  let split = 0;
  for (const w of WAYS) for (const item of spokenLines(lesson, w).filter((x) => x.type === 'actor')) {
    const screens = screensOf(item);
    for (const part of screens) {
      assert.ok(units(part.text) <= SCREEN_UNITS, `${item.id}: 「${part.text}」 ${units(part.text)}칸`);
      assert.ok(part.meaning && part.meaningMn, `${item.id}에 뜻이 빈 화면이 있다`);
      assert.equal(breakLines(part.text).replace('\n', ' '), part.text, item.id);
    }
    assert.equal(screens.map((x) => x.text).join(' '), item.text, item.id);
    if (screens.length < 2) continue;
    split += 1;
    for (const key of ['meaning', 'meaningMn']) {
      assert.equal(sentences(item[key]).length, sentences(item.text).length, `${item.id} ${key}: 문장 수가 달라 화면마다 전체 뜻이 되풀이된다`);
      assert.equal(screens.map((x) => x[key]).join(' '), item[key], `${item.id} ${key}`);
    }
  }
  assert.ok(split > 0, '두 줄을 넘는 대사가 있어야 이 시험이 뜻이 있다');
});

test('새 대사 다섯은 두 판에 걸쳐 새것이 나오고, 다시 할 한 줄은 3화의 줄에서만 고른다', () => {
  const pool = lesson.scenes[4].candidates, seen = new Set(), runs = [];
  for (let n = 0; n < 3; n += 1) {
    const got = pickNewLines(pool, (id) => seen.has(id));
    runs.push([got.fresh, got.lines.map((x) => x.candidate.id)]);
    for (const one of got.lines) { seen.add(one.candidate.id); assert.ok(!('text' in newLineItem(one)), '모범은 문항에 싣지 않는다'); }
  }
  assert.deepEqual(runs, [[true, ['s1e03-t1', 's1e03-t2']], [true, ['s1e03-t3', 's1e03-t4']], [false, ['s1e03-t5', 's1e03-t1']]]);
  const ids = spokenLines(lesson, WAYS[0]).filter((x) => x.type === 'student').map((x) => x.id), day = 86400000;
  const plan = (history) => planRevisit({ history }, { now: 10 * day, rank: (id) => ids.indexOf(id) });
  const pick = (history) => lineToRetry({ stuck: null, plan: plan(history), lineIds: ids, goal: lesson.goalLine }).lineId;
  assert.equal(pick({ 's1e02-3': [{ at: 9 * day, choice: 'note-ending' }] }), 's1e03-6', '2화에서 틀린 줄은 3화 판에서 다시 하지 않는다');
  assert.equal(pick({ 's1e02-3': [{ at: 9 * day, choice: 'note-ending' }], 's1e03-4': [{ at: 9 * day, choice: 'note-ending' }] }), 's1e03-4');
});

test('「-습니다」가 있는 모범은 커피를 내는 줄과 교수님께 차를 내는 새 대사뿐이다', () => {
  const formal = [...spokenLines(lesson, WAYS[0]).filter((x) => x.type === 'student'), ...Object.entries(file.reveals).map(([id, x]) => ({ id, ...x }))].filter((x) => endsFormal(x.text)).map((x) => x.id);
  assert.deepEqual(formal, ['s1e03-6', 's1e03-t4']);
});

test('화면 글: 3화의 글도 세 언어의 열쇠가 같고, 2화의 글은 그대로이며 화 번호가 섞이지 않는다', () => {
  assert.equal(wordsOf('s1e02'), WORDS, '2화는 쓰던 글 그대로다');
  for (const odd of ['s1e01', 's1e09', '', undefined, 'constructor', '__proto__']) assert.equal(wordsOf(odd), WORDS, String(odd));
  const mine = wordsOf('s1e03');
  const shape = (v) => (typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);
  assert.deepEqual(shape(mine.en), shape(mine.ko));
  assert.deepEqual(shape(mine.mn), shape(mine.ko));
  const walk = (v, at, out = []) => { if (typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`, out); else out.push([at, typeof v === 'function' ? [0, 1, 2, 13].map((n) => v(n)).join(' ') : v]); return out; };
  for (const [at, text] of walk(mine, '3화')) {
    assert.ok(text.trim(), at);
    assert.ok(!/[·—–]/u.test(text), `${at}: 가운뎃점이나 줄표가 있다 「${text}」`);
    assert.ok(!/\b[1-6]급|TOPIK|점수|합격|undefined|null|NaN|\bAI\b|서버|판정|테이크/u.test(text), `${at}: 화면에 쓰지 않는 말이 있다 「${text}」`);
  }
  for (const lang of ['ko', 'en', 'mn']) {
    assert.match(mine[lang].start, /3/u);
    assert.doesNotMatch([mine[lang].start, mine[lang].goalLead, mine[lang].stop.저장못함, mine[lang].stop.통로없음].join(' '), /2화|Episode 2|2-р анги/u, `${lang}: 2화라고 한다`);
    assert.match(mine[lang].stop.앞화안마침, /2/u, `${lang}: 어느 화를 마쳐야 하는지 말한다`);
    assert.notEqual(mine[lang].goalHint, WORDS[lang].goalHint, `${lang}: 2화 목표 줄의 예가 나온다`);
  }
});

test('모듈만 있고 브라우저가 없는 시험 서버에서는 3화 화면 시험도 깨지지 않고 모두 건너뛴다', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'no-browser-'));
  try {
    writeFileSync(path.join(dir, 'index.js'), "module.exports = { chromium: { launch: async () => { throw new Error('Executable does not exist'); } } };\n");
    const { NODE_TEST_CONTEXT, NODE_OPTIONS, ...env } = process.env;
    const out = spawnSync(process.execPath, ['--test', '--test-reporter=tap', fileURLToPath(new URL('story-ep03.browser.test.mjs', import.meta.url))], { env: { ...env, SYNK_PLAYWRIGHT: dir }, encoding: 'utf8' });
    const count = (name) => Number(new RegExp(`^# ${name} (\\d+)`, 'mu').exec(out.stdout)?.[1]);
    assert.equal(out.status, 0, out.stdout.slice(-2000));
    assert.ok(count('tests') >= 18, '시험이 사라졌다');
    assert.deepEqual([count('skipped'), count('pass'), count('fail')], [count('tests'), 0, 0]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('가짜 통로: 3화에는 지원서도 꿈도 없고, 앞 화를 안 마쳤으면 그 까닭을 낸다', async () => {
  const application = { call: '누나', team: 'noctin', addr: '형' };
  const fake = createFakeHost({ ep: 's1e03', dream: 'actor', application });
  assert.ok(!('apply' in fake.host), '진짜 통로에도 3화의 apply가 없다');
  const opened = await fake.host.open();
  assert.deepEqual([fake.host.ep, opened.run, opened.application], ['s1e03', { scene: 1, dream: 'actor', again: false }, application]);
  for (const n of [1, 2, 3, 4]) assert.deepEqual(await fake.host.sceneEnd({ scene: n, said: n }), { ok: true });
  assert.deepEqual([fake.state.scene, fake.state.firstAudition, fake.state.counted], [5, null, 0]);
  assert.deepEqual(await fake.host.finish({ t2: true, tr: true }), { result: 'account' });
  assert.deepEqual([fake.state.done, fake.state.again, fake.state.scene], [true, true, 1]);
  assert.deepEqual(await createFakeHost({ ep: 's1e03', answers: { open: '앞화안마침' } }).host.open(), { ok: false, reason: '앞화안마침' });
});
