// 2화 재생의 셈과 글(장 261215-LIFE-seoul-drama-ep2-play). 3화에서만 다른 것은 flow-ep03.test.mjs가 본다. 화면은 story.browser.test.mjs가 실제 브라우저에서 눌러 본다.
//   node --test experiences/drama/pilot/story/flow.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREEN_UNITS, units, sentences, screensOf, breakLines, timeScreens, readMs, fillText, fillMeaning, fillLine, itemFor, sceneLines, spokenLines, promptOf, stillAt, stillBefore, innerLine, endsFormal, lineToRetry, pickNewLines, newLineItem } from './flow.mjs';
import { WORDS } from './words.mjs';
import { byWord } from './views.mjs';
import { createFakeHost } from './fake-host.mjs';
import { checkStoryLesson } from './lesson-shape.mjs';
import { acceptsLines, planRevisit } from '../takes.mjs';
import { createDrama, SET_LENGTH } from '../atlas-next-play.mjs';

const here = new URL('./', import.meta.url);
const file = JSON.parse(readFileSync(new URL('../world-lesson-s1e02.json', here), 'utf8'));
const lesson = file.lesson;
const sara = { name: '사라', nameEn: 'SARA', from: '몽골' };
const where = (dream, team, student = sara) => ({ dream, team, student });
const WAYS = ['idol', 'actor'].flatMap((dream) => ['rivet', 'noctin'].map((team) => where(dream, team)));
const students = (w) => spokenLines(lesson, w).filter((x) => x.type === 'student');

test('강의가 강의 꼴 검사를 통과하고, 두 꿈과 두 팀 모두 학생 줄은 1 · 7 · 3 · 2다', () => {
  checkStoryLesson(file);
  for (const w of WAYS) {
    const said = lesson.scenes.slice(0, 4).map((scene) => sceneLines(scene, w).filter((x) => x.type === 'student').length);
    assert.deepEqual(said, [1, 7, 3, 2], `${w.dream} ${w.team}`);
    assert.equal(students(w).length, 13);
  }
  assert.ok(students(WAYS[0]).some((x) => x.id === lesson.goalLine), '목표 줄은 어느 꿈에서나 지난다');
});

test('상대 대사는 두 줄(32칸) 안의 화면으로 나뉘고, 이어 붙이면 원문 그대로다', () => {
  let split = 0;
  for (const w of WAYS) for (const item of spokenLines(lesson, w).filter((x) => x.type === 'actor' && !x.garbled)) {
    const screens = screensOf(item);
    for (const part of screens) assert.ok(units(part.text) <= SCREEN_UNITS, `${item.id}: 「${part.text}」 ${units(part.text)}칸`);
    assert.equal(screens.map((x) => x.text).join(' ').replace(/\s+/gu, ' '), item.text.replace(/\s+/gu, ' '), item.id);
    for (const part of screens) assert.ok(part.meaning && part.meaningMn, `${item.id}에 뜻이 빈 화면이 있다`);
    if (screens.length > 1) split += 1;
  }
  assert.ok(split > 0, '두 줄을 넘는 대사가 있어야 이 시험이 뜻이 있다');
  // 문장 수가 다르면 남의 문장 뜻을 붙이지 않고 전체 뜻을 둔다.
  const odd = screensOf({ text: '오늘은 정말 바쁘니까 나중에 이야기해요. 그래도 저녁은 꼭 같이 먹어요, 알았죠?', meaning: 'One sentence only.', meaningMn: 'Ганц өгүүлбэр.' });
  assert.ok(odd.length > 1);
  assert.ok(odd.every((x) => x.meaning === 'One sentence only.'));
});

test('화면 나누기: 빈 글, 한 낱말, 빈칸 없는 긴 글, 이모지가 섞인 글에도 멈추지 않고 글을 잃지 않는다', () => {
  for (const text of ['', '네.', '가'.repeat(80), `${'가나다라 '.repeat(20)}끝`, '…어, 이 사진. 😀 정말? 아니… 그럴 리가!', 'a/b|c, d; e '.repeat(8).trim()]) {
    const out = screensOf({ text, meaning: 'm', meaningMn: 'м' });
    assert.ok(out.length >= 1);
    assert.equal(out.map((x) => x.text).join('').replace(/\s/gu, ''), text.replace(/\s/gu, ''), text.slice(0, 20));
  }
  assert.deepEqual(sentences('…어, 이 사진 뭐예요? 예뻐요!'), ['…어, 이 사진 뭐예요?', '예뻐요!']);
  assert.deepEqual(sentences('「가요!」  「네.」 그래요…  끝'), ['「가요!」', '「네.」', '그래요…', '끝'], '닫는 따옴표까지가 한 문장이다');
  assert.deepEqual([sentences(null), sentences('  '), sentences('$1 주세요. $& 요.')], [[], [], ['$1 주세요.', '$& 요.']]);
  assert.equal(units('가'.repeat(16)), 16);
  assert.equal(screensOf({ text: '가'.repeat(32) }).length, 1, '꼭 32칸은 한 화면이다');
  assert.equal(screensOf({ text: `${'가'.repeat(16)} ${'나'.repeat(16)}` }).length, 2, '32.5칸은 나눈다');
});

test('화면 시각: 소리 길이를 글 길이대로 나누고, 길이를 모르면 첫 화면에 머문다', () => {
  const parts = [{ text: '가'.repeat(10) }, { text: '가'.repeat(30) }];
  assert.deepEqual(timeScreens(parts, 8).map((x) => x.at), [0, 2]);
  for (const unknown of [NaN, 0, -1, Infinity, undefined]) assert.deepEqual(timeScreens(parts, unknown).map((x) => x.at), [0, Infinity]);
  assert.deepEqual(parts, [{ text: '가'.repeat(10) }, { text: '가'.repeat(30) }], '받은 화면을 고치지 않는다');
  assert.equal(readMs(''), 1800);
  assert.equal(readMs('가'.repeat(500)), 9000);
});

test('이름 자리: 이름이 있으면 채우고, 없으면 어색한 빈자리를 남기지 않는다', () => {
  const lines = [...WAYS.flatMap((w) => lesson.scenes.slice(0, 4).flatMap((scene) => sceneLines(scene, w))), ...['', null, undefined, '  '].flatMap((name) => lesson.scenes.slice(0, 4).flatMap((scene) => sceneLines(scene, where('idol', 'rivet', { name, nameEn: name, from: null }))))];
  assert.ok(!/\{이름\}|\{name\}/u.test(JSON.stringify(lines)), '채우지 않은 이름 자리가 남았다');
  assert.equal(fillText('네. 먹었어요. {이름} 씨는요?', '사라'), '네. 먹었어요. 사라 씨는요?');
  assert.equal(fillText('네. 먹었어요. {이름} 씨는요?', ''), '네. 먹었어요. 학생은요?');
  assert.equal(fillText('예비 3번: {이름}', null), '예비 3번: 나');
  assert.equal(fillMeaning('Have you eaten, {name}?', '', 'me'), 'Have you eaten?');
  assert.equal(fillLine({ text: '{이름}', meaning: '{name}', meaningMn: '{name}' }, { name: '$&|{이름}', nameEn: '' }).text, '$&|{이름}', '이름에 든 기호를 풀어 쓰지 않는다');
});

test('팀 갈래: 같은 줄이라도 낸 팀의 사람과 대사가 나온다', () => {
  for (const dream of ['idol', 'actor']) {
    const [rivet, noctin] = ['rivet', 'noctin'].map((team) => spokenLines(lesson, where(dream, team)).filter((x) => x.type === 'actor'));
    const differ = rivet.filter((x, i) => x.speaker !== noctin[i].speaker || x.text !== noctin[i].text);
    assert.ok(differ.length >= 1, `${dream}: 팀에 따라 갈리는 줄이 있어야 한다`);
    assert.ok([...rivet, ...noctin].every((x) => !('byTeam' in x) && x.speaker && x.text));
  }
});

test('다시 하기의 들머리는 같은 장면의 바로 앞 상대 대사이고, 못 알아들은 말은 쓰지 않는다', () => {
  for (const w of WAYS) for (const x of students(w)) {
    const prompt = promptOf(lesson, w, x.id);
    if (prompt) { assert.equal(prompt.type, 'actor'); assert.ok(!prompt.garbled, x.id); }
  }
  assert.ok(promptOf(lesson, WAYS[0], lesson.goalLine) === null || promptOf(lesson, WAYS[0], lesson.goalLine).type === 'actor');
  assert.equal(promptOf(lesson, WAYS[0], '없는줄'), null);
});

test('속말은 확인된 나라에만 보인다', () => {
  const inner = lesson.scenes[0].items.find((x) => x.view === 'inner');
  const item = { ...inner, countries: { yes: ['베트남'], no: ['몽골'] } };
  assert.equal(innerLine(item, '베트남'), item.byCountry.yes);
  assert.equal(innerLine(item, ' 몽골 '), item.byCountry.no);
  for (const from of ['', null, undefined, '프랑스', '몽', 'constructor']) assert.equal(innerLine(item, from), null, String(from));
  assert.equal(innerLine({ ...inner, countries: { yes: [], no: [] } }, '몽골'), null);
});

test('장면을 열 때 까는 사진: 그 장면의 사진, 없으면 앞에서 마지막으로 보인 사진', () => {
  const s = (still, items = []) => ({ still, kind: 'story', items });
  const L = { scenes: [s('a'), s(null, [{ type: 'stage', still: 'b' }, { type: 'stage', still: null }]), s(null), s('d')], assets: { poster: 'p' } };
  assert.equal(stillBefore(L, WAYS[0], 1), 'a');
  assert.equal(stillBefore(L, WAYS[0], 2), 'a');
  assert.equal(stillBefore(L, WAYS[0], 3), 'b');
  assert.equal(stillBefore(L, WAYS[0], 4), 'd');
  assert.equal(stillBefore({ scenes: [s(null)], assets: { poster: null } }, WAYS[0], 1), null);
  assert.equal(stillBefore({ scenes: [s(null)], assets: { poster: 'p' } }, WAYS[0], 1), 'p');
});

test('다시 하기는 그 말을 하던 자리의 사진 앞에서 한다', () => {
  const me = (id, still) => ({ type: 'student', id, ...(still === undefined ? {} : { still }) }), s = (still, items) => ({ still, kind: 'story', items });
  const L = { scenes: [s('a', [me('1'), { type: 'stage', still: 'b' }, me('2'), { type: 'actor', still: null }, me('3'), { type: 'actor', still: 'c' }]), s(null, [me('4'), me('5', 'd')])], assets: { poster: 'p' } };
  assert.deepEqual(['1', '2', '3', '4', '5', '없는줄'].map((id) => stillAt(L, WAYS[0], id)), ['a', 'b', 'b', 'c', 'd', null]);
  // 실제 강의: 목표 줄은 교수님 앞이고, 오디션 줄은 고른 꿈의 심사장이다
  const shown = (id, w = WAYS[0]) => stillAt(lesson, w, id);
  const corridor = lesson.scenes[3].items.find((x) => x.id === 'corridor').still;
  assert.equal(shown(lesson.scenes[4].goal), corridor);
  assert.notEqual(corridor, lesson.scenes[4].still);
  for (const w of WAYS) for (const x of students(w)) assert.ok(shown(x.id, w), x.id);
  for (const w of WAYS) assert.equal(shown({ idol: 's1e02-i1', actor: 's1e02-a1' }[w.dream], w), lesson.scenes[2].byDream[w.dream].find((x) => x.type === 'stage').still);
});

test('「-습니다」가 있는 모범은 교수님께 하는 두 줄뿐이다(그 줄에만 요와 습니다를 함께 안내한다)', () => {
  const ids = [...new Set(['idol', 'actor'].flatMap((dream) => students(where(dream, 'rivet')).filter((x) => endsFormal(x.text)).map((x) => x.id)))];
  assert.deepEqual(ids, ['s1e02-8', 's1e02-9']);
  for (const id of Object.keys(file.reveals)) assert.equal(endsFormal(file.reveals[id].text), false, id);
  assert.equal(endsFormal('어머니다 하고 불렀어요'), false);
  for (const none of ['', null, undefined]) assert.equal(endsFormal(none), false);
});

test('다시 할 한 줄: 이번 판에서 막힌 줄, 기록에 남은 2화의 틀린 줄, 목표 줄의 차례다', () => {
  const ids = students(WAYS[0]).map((x) => x.id), goal = lesson.goalLine;
  const stuck = { item: { id: 's1e02-5' }, note: { kind: 'length' }, takeId: 'T' };
  const day = 86400000, plan = (history) => planRevisit({ history }, { now: 10 * day, rank: (id) => ids.indexOf(id) });
  const past = plan({ 's1e02-6': [{ at: 9 * day, choice: 'note-missing' }], 's1e02-3': [{ at: 9 * day, choice: 'note-ending' }], 's1e01-2': [{ at: 9 * day, choice: 'note-ending' }] });
  assert.deepEqual(lineToRetry({ stuck, plan: past, lineIds: ids, goal }), { lineId: 's1e02-5', mode: 'note', note: stuck.note, noteTakeId: 'T', kind: 'length', from: 'now' });
  assert.deepEqual(lineToRetry({ stuck: null, plan: past, lineIds: ids, goal }), { lineId: 's1e02-3', mode: 'note', note: null, noteTakeId: null, kind: 'ending', from: 'record' });
  for (const none of [null, plan({}), plan({ 's1e01-2': [{ at: 9 * day, choice: 'note-ending' }] })]) assert.equal(lineToRetry({ stuck: null, plan: none, lineIds: ids, goal }).lineId, goal);
  const fixed = plan({ 's1e02-3': [{ at: 9 * day, choice: 'note-ending' }, { at: 9 * day + 1, choice: 'pass' }], 's1e02-6': [{ at: 9 * day, choice: 'note-missing' }] });
  assert.equal(lineToRetry({ stuck: null, plan: fixed, lineIds: ids, goal }).lineId, 's1e02-6', '아직 고치지 않은 것이 먼저다');
});

test('네 번 이어서 마쳐도 늘 새 대사 둘이 나오고, 이름은 본 적에 맞는다', () => {
  const pool = lesson.scenes[4].candidates, seen = new Set(), runs = [];
  for (let run = 0; run < 4; run += 1) {
    const got = pickNewLines(pool, (id) => seen.has(id));
    assert.equal(got.lines.length, 2);
    assert.equal(new Set(got.lines.map((x) => x.candidate.id)).size, 2);
    assert.equal(got.fresh, got.lines.every((x) => !seen.has(x.candidate.id)));
    runs.push(got.fresh);
    for (const one of got.lines) {
      const item = newLineItem(one);
      assert.equal(item.reviewed, one.unseen && one.candidate.reviewed === true, '본 줄은 새 말을 해낸 기록으로 남기지 않는다');
      assert.ok(item.prompt && item.promptKo && item.promptMn && item.answerSec > 0);
      assert.ok(!('text' in item), '모범은 문항에 싣지 않는다');
      seen.add(one.candidate.id);
    }
  }
  assert.deepEqual(runs, [true, true, false, false], '다섯 줄이라 세 번째 판부터는 본 줄이 섞인다');
  // 본 적이 있는지 모르면 본 줄로 친다.
  for (const unknown of [null, undefined]) {
    const got = pickNewLines(pool, () => unknown);
    assert.equal(got.fresh, false);
    assert.deepEqual(got.lines.map((x) => x.candidate.id), pool.slice(0, 2).map((x) => x.id));
  }
  assert.deepEqual(pickNewLines(pool, (id) => id !== pool[4].id).lines.map((x) => x.candidate.id), [pool[4].id, pool[0].id], '안 본 줄이 먼저다');
});

test('대사 은행 판: 새 서버는 목록에서, 앞 서버는 하나에서 찾는다', () => {
  const mine = file.linesVersion;
  assert.equal(acceptsLines({ linesVersions: ['279c34ccdf821cb8', mine], linesVersion: '279c34ccdf821cb8' }, mine), true);
  assert.equal(acceptsLines({ linesVersion: '279c34ccdf821cb8' }, mine), false, '올리기 전의 라이브 서버는 2화 은행을 받지 않는다');
  assert.equal(acceptsLines({ linesVersion: mine }, mine), true);
  assert.equal(acceptsLines({ linesVersions: [], linesVersion: mine }, mine), false, '목록이 있으면 목록이 정본이다');
  for (const status of [null, undefined, {}, { linesVersions: 'x' }]) assert.equal(acceptsLines(status, mine), false);
  for (const version of ['', null, undefined, 7]) assert.equal(acceptsLines({ linesVersions: [version], linesVersion: version }, version), false);
});

test('학습 기록: 2화는 보임 16과 강의의 난도를 넘기고, 부르지 않으면 1화 그대로다', () => {
  const run = (use) => {
    const sets = [], shown = [];
    const coach = { startSet: (x) => sets.push(x.length), present: (x) => { shown.push(x); return `p${shown.length}`; }, summary: () => ({ storage: { available: true, base: true } }), help: () => true, exposure: () => ({ seen: false }) };
    use(createDrama(coach));
    return { sets, shown };
  };
  const two = run((d) => { d.expect(16); for (const x of students(WAYS[0])) assert.ok(d.open({ lineId: x.id, skillId: x.skill, phase: 'scene', difficulty: x.difficulty }), x.id); d.expect(99); });
  assert.deepEqual(two.sets, [16], '판은 한 번 열고, 연 뒤에는 길이가 바뀌지 않는다');
  assert.deepEqual(two.shown.map((x) => [x.familyKey, x.difficulty, x.skillId]), students(WAYS[0]).map((x) => [x.id, x.difficulty, x.skill]));
  const one = run((d) => { d.open({ lineId: 's1e01-1', phase: 'scene' }); d.open({ lineId: 's1e01-t6', phase: 'transfer' }); });
  assert.deepEqual([one.sets, one.shown.map((x) => x.difficulty)], [[SET_LENGTH], [1, 2]]);
  assert.equal(SET_LENGTH, 12);
  for (const bad of [0, -3, 2.5, '16', null, undefined]) assert.deepEqual(run((d) => { d.expect(bad); d.open({ lineId: 'x', phase: 'scene' }); }).sets, [12], String(bad));
  for (const odd of [0, 4, '2', null, NaN]) assert.equal(run((d) => d.open({ lineId: 'x', phase: 'scene', difficulty: odd })).shown[0].difficulty, 1, String(odd));
});

test('화면 글: 세 언어의 열쇠가 같고, 빈 글과 금지한 부호와 내부 말이 없다', () => {
  const shape = (v) => (typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);
  assert.deepEqual(shape(WORDS.en), shape(WORDS.ko));
  assert.deepEqual(shape(WORDS.mn), shape(WORDS.ko));
  const walk = (v, at, out = []) => { if (typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`, out); else out.push([at, typeof v === 'function' ? [0, 1, 2, 13].map((n) => v(n)).join(' ') : v]); return out; };
  for (const [at, text] of walk(WORDS, 'WORDS')) {
    assert.ok(text.trim(), at);
    assert.ok(!/[·—–]/u.test(text), `${at}: 가운뎃점이나 줄표가 있다 「${text}」`);
    assert.ok(!/\b[1-6]급|TOPIK|점수|합격|undefined|null|NaN|\bAI\b|서버|판정|테이크/u.test(text), `${at}: 화면에 쓰지 않는 말이 있다 「${text}」`);
  }
  for (const key of Object.keys(WORDS.ko.stop)) if (!['통로없음', '계정바뀜', '지원서못받음'].includes(key)) assert.ok(['1화안마침', '불러오는중', '고를것있음', '읽지못함', '저장못함'].includes(key), key);
});

// 2화와 3화에서 학생이 받는 story/의 파일: screen.mjs에서 정적 import로 닿는 것 모두.
const source = (address) => readFileSync(new URL(address, here), 'utf8');
const shipped = [];
for (const queue = ['screen.mjs']; queue.length;) {
  const name = queue.shift();
  if (shipped.includes(name)) continue;
  shipped.push(name);
  queue.push(...[...source(name).matchAll(/from '\.\/([^']+)'/gu)].map((m) => m[1]));
}

test('문장이 둘인 두 줄 화면은 문장 사이에서 줄이 바뀐다', () => {
  assert.equal(breakLines('안녕하세요, 하린이에요. 저는 가운데요. 센터 하고 싶어요!'), '안녕하세요, 하린이에요.\n저는 가운데요. 센터 하고 싶어요!');
  // 말을 멈췄다 잇는 대사는 한 줄에 들어가도 멈춘 자리에서 바꾼다
  assert.equal(breakLines('고향이… …그 역, 왜 하고 싶어요?'), '고향이…\n…그 역, 왜 하고 싶어요?');
  // 한 줄이면 그대로, 어느 쪽이든 한 줄을 넘으면 화면에 맡긴다.
  for (const text of ['저는 춤이요.', '…좋아요.', '…', '… ', '신입생, 여기요! 안 잊었죠?', '어, 정문에서 만났죠? 여기는 창업 동아리 카페예요. 구경 왔어요?', '', '가'.repeat(40), '이미\n나눈 글. 두 문장.']) assert.equal(breakLines(text), text);
  for (const scene of lesson.scenes) for (const item of scene.items ?? Object.values(scene.byDream ?? {}).flat()) for (const one of item.byTeam ? Object.values(item.byTeam) : [item]) {
    if (item.type !== 'actor') continue;
    for (const x of screensOf(one)) {
      const rows = breakLines(x.text).split('\n');
      assert.equal(rows.join(' '), x.text, `${item.id}의 글이 바뀌었다`);
      if (rows.length > 1) for (const row of rows) assert.ok(units(row) <= 16, `${item.id} 「${row}」`);
    }
  }
});

test('지문을 낱말로 묶어도 글은 한 글자도 바뀌지 않는다', () => {
  const h = (tag, attrs, text) => { assert.deepEqual([tag, attrs], ['span', { class: 'w' }]); return text; };
  for (const text of ['', ' ', '방', '급히 「나에게서만 삭제」를 누르자 내 화면에서만 사라진다.', '  앞뒤와  사이에 빈칸 둘  ', 'Чатаа андуурсан байна 🙂', '가'.repeat(200)]) assert.equal(byWord(h, text).join(''), text);
});

test('학생이 받는 화면 파일은 다섯이고, 옛 사파리가 읽지 못하는 앞을 돌아보는 정규식이 없다', () => {
  // 4화부터 장면 수, 학생 칸, 방 글 펴기를 강의 꼴(lesson-shape.mjs) 한 곳에서 읽는다
  assert.deepEqual([...shipped].sort(), ['flow.mjs', 'lesson-shape.mjs', 'screen.mjs', 'views.mjs', 'words.mjs']);
  for (const address of [...readdirSync(here).filter((x) => x.endsWith('.mjs') && !x.endsWith('.test.mjs')), '../pilot.mjs', '../takes.mjs', '../atlas-next-play.mjs', '../strings.mjs', '../orbloom.mjs', '../../s1/화면조각/지원서.mjs', '../../s1/화면조각/공통.mjs']) {
    assert.ok(!/\(\?<[=!]/u.test(source(address)), address);
  }
});

test('주소: story/의 화면 파일은 정한 세 꼴로만 다른 파일을 부르고, 부른 파일이 모두 있다', () => {
  for (const name of shipped) {
    const code = source(name).replace(/^\s*\/\/.*$/gmu, '');
    const asked = [...code.matchAll(/(?:from\s+|import\(\s*|new URL\(\s*)(['"])([^'"]+)\1/gu)].map((m) => m[2]);
    for (const address of asked) {
      assert.match(address, /^\.{1,2}\//u, `${name}: ${address}`);
      assert.doesNotThrow(() => readFileSync(new URL(address, new URL(name, here))), `${name}이 부르는 ${address}이 없다`);
    }
    assert.ok(!/import\(\s*[^'"\s]/u.test(code), `${name}: 이어 붙인 주소로 import한다`);
    assert.ok(!/new URL\(\s*[^'"\s]/u.test(code), `${name}: 이어 붙인 주소를 쓴다`);
    for (const m of code.matchAll(/fetch\(\s*([^,)]+)/gu)) assert.match(m[1], /^'world-lesson-s1e0[2-8]\.json'$/u, `${name}: 강의 말고 다른 것을 받는다`);
    assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie|sendBeacon/u.test(code), `${name}: 이 창에 무언가를 저장하거나 보낸다`);
  }
});

test('모듈만 있고 브라우저가 없는 시험 서버에서는 화면 시험이 깨지지 않고 모두 건너뛴다', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'no-browser-'));
  try {
    writeFileSync(path.join(dir, 'index.js'), "module.exports = { chromium: { launch: async () => { throw new Error('Executable does not exist'); } } };\n");
    const { NODE_TEST_CONTEXT, NODE_OPTIONS, ...env } = process.env;
    const out = spawnSync(process.execPath, ['--test', '--test-reporter=tap', fileURLToPath(new URL('story.browser.test.mjs', here))], { env: { ...env, SYNK_PLAYWRIGHT: dir }, encoding: 'utf8' });
    const count = (name) => Number(new RegExp(`^# ${name} (\\d+)`, 'mu').exec(out.stdout)?.[1]);
    assert.equal(out.status, 0, out.stdout.slice(-2000));
    assert.ok(count('tests') >= 20, '시험이 사라졌다');
    assert.deepEqual([count('skipped'), count('pass'), count('fail')], [count('tests'), 0, 0]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('가짜 통로: 자리와 지원서가 실제 통로처럼 남고, 정한 대답과 던짐을 차례로 낸다', async () => {
  const fake = createFakeHost({ dream: 'actor', answers: { finish: ['failed', { reason: '저장충돌' }, 'device'], sceneEnd: [true, false, true] } });
  assert.deepEqual(await fake.host.sceneEnd({ scene: 1 }), { ok: false }, '열기 전에는 받지 않는다');
  assert.equal((await fake.host.open()).run.scene, 1);
  assert.deepEqual(await fake.host.sceneEnd({ scene: 1, said: 1 }), { ok: false });
  assert.equal(fake.state.scene, 1, '저장이 안 되면 자리가 남지 않는다');
  assert.deepEqual(await fake.host.apply({ call: '선배', picked: null }), { result: 'failed', reason: '낼수없음' });
  assert.deepEqual(await fake.host.apply({ call: '누나', picked: null }), { result: 'account', application: { call: '누나', team: 'noctin', addr: '형' } });
  assert.equal(fake.state.scene, 3, '낸 지원서는 다음 장면부터 이어진다');
  assert.deepEqual(await fake.host.sceneEnd({ scene: 3, dream: 'actor', said: 3 }), { ok: true });
  assert.deepEqual([fake.state.scene, fake.state.firstAudition, fake.state.counted], [4, 'actor', 1]);
  for (const out of [0, 5, 6, 1.5, '3', undefined]) assert.deepEqual(await fake.host.sceneEnd({ scene: out }), { ok: false }, String(out));
  assert.deepEqual(await fake.host.finish({ t2: true, tr: true }), { result: 'failed', reason: '저장못함' });
  assert.deepEqual(await fake.host.finish({ t2: true, tr: true }), { result: 'failed', reason: '저장충돌' });
  assert.equal(fake.state.done, false);
  assert.deepEqual(await fake.host.finish({ t2: true, tr: false }), { result: 'device' });
  assert.deepEqual([fake.state.done, fake.state.t2, fake.state.tr], [true, true, false]);
  await assert.rejects(createFakeHost({ answers: { open: 'changed' } }).host.open(), { code: 'ACCOUNT_CHANGED' });
  assert.deepEqual(await createFakeHost({ answers: { open: '1화안마침' } }).host.open(), { ok: false, reason: '1화안마침' });
});

test('끝 단추의 길 이름은 서울행 화면의 돌아가기 단추와 세 언어에서 같은 글이다', async () => {
  const arrival = readFileSync(new URL('../../../seoul-arrival/strings.mjs', import.meta.url), 'utf8');
  for (const [key, ko] of [['idol', '그룹 활동 일정으로'], ['actor', '촬영 일정으로'], ['mine', '내 일정으로']]) {
    assert.equal(WORDS.ko.toRoad[key], ko);
    for (const lang of ['en', 'mn']) assert.ok(arrival.includes(`'${ko}':'${WORDS[lang].toRoad[key]}'`), `${lang} ${key}`);
  }
});
