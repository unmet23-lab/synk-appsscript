// 「나의 서울 드라마」 6화 강의(2026-12-20, 장 docs/오리진/판/261220-LIFE-seoul-drama-ep6-8-play.md).
// 대본(experiences/drama/s1/ep06.mjs) → 강의(experiences/drama/pilot/world-lesson-s1e06.json)의 길을 본다.
// 6화에서 처음 나오는 꼴(부분 카드, 장면을 여는 한 줄, 초대 없는 방, 고친 대사 다시 부르기, 카드 없는 빈 줄, 고른 말투의 갈래, 한 번 더, 모니터)을 강의가 대본대로 싣는지가 중심이다.
// 화면의 움직임은 재생기 시험(pilot/story/story-ep06.browser.test.mjs)이, 대본의 품질은 tests/drama-s1-ep02-08.test.mjs가 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ep06 from '../experiences/drama/s1/ep06.mjs';
import ep05 from '../experiences/drama/s1/ep05.mjs';
import { EP06_MN } from '../experiences/drama/pilot/content-ep06-mn.mjs';
import { storySounds, storySource } from '../experiences/drama/pilot/_src/content-ep06.mjs';
import { CELLS, checkStoryLesson, roomMessage, storyItems } from '../experiences/drama/pilot/story/lesson-shape.mjs';
import { itemFor, OWN_LINES, screensOf, sentences, sentenceWith, spokenLines, weightOf } from '../experiences/drama/pilot/story/flow.mjs';
import { RECORDING_COUNT, recordings } from '../experiences/drama/pilot/_src/recordings-ep06.mjs';
import { 고친대사들 } from '../experiences/drama/s1/진도기록.mjs';
import releasedBank from '../experiences/drama/pilot/releases/drama-judge-8/world-drama-lines.cjs';
import { buildStoryLesson, storyBank, STORY_DESTINATION_EP06 } from '../tools/build-drama-world.mjs';
import { lessonMedia } from '../tools/build-world-app-public.mjs';
import { findIn, HIT } from '../tools/lib/드라마판정.mjs';

const FILE = fs.existsSync(STORY_DESTINATION_EP06) ? JSON.parse(fs.readFileSync(STORY_DESTINATION_EP06, 'utf8')) : null;
const bank = await storyBank(releasedBank, 's1e06');
const lines = new Map(bank.lines.map((line) => [line.id, line]));
const allItems = (file) => storyItems(file.lesson).map(({ item }) => item);
const byId = (id) => allItems(FILE).find((item) => item.id === id);
const studentsOf = (file) => allItems(file).filter((item) => item.type === 'student');
const changed = (edit) => { const script = structuredClone(ep06); edit(script); return script; };
const buildFrom = (script, more = {}) => buildStoryLesson({ ep: 's1e06', bank, source: storySource({ script }), sounds: storySounds(script), media: [], ...more });
const ids = (items) => items.map((x) => x.id);
const YO = ['', '-yo'];
function texts(value, at = '', out = []) {
  if (typeof value === 'string') out.push([at, value]);
  else if (value && typeof value === 'object') for (const [key, v] of Object.entries(value)) texts(v, at ? `${at}.${key}` : key, out);
  return out;
}

// ── 강의 ──
test('커밋된 6화 강의는 대본에서 다시 낸 것과 같고 약속한 꼴이다', async () => {
  assert.ok(FILE, '강의가 없다. node tools/build-drama-world.mjs --ep06');
  const built = await buildStoryLesson({ ep: 's1e06', bank });
  const same = bank.frozen ? FILE : { ...FILE, linesVersion: built.linesVersion };
  assert.deepEqual(same, built, '낡았다. node tools/build-drama-world.mjs --ep06');
  const count = checkStoryLesson(FILE);
  assert.deepEqual([count.scenes, count.students, count.actors], [8, 20, 43]);
  assert.deepEqual(count.soundsMissing, [], '빠진 소리');
  assert.deepEqual(FILE.lesson.scenes.map((s) => s.title.ko), ['첫 연습', '답장은 「ㅇㅇ」', '바다, 그리고 카페 문', '그날 밤의 방', '촬영 전', '옥상, 첫 빈 줄', '옥상, 진짜 이유', '한 번 더']);
  assert.deepEqual([FILE.ep, FILE.lesson.id, FILE.lesson.tag, FILE.lesson.kicker, FILE.lesson.title.ko], ['s1e06', 's1e06', 'EP.06', 'Episode 06', '여름 MT']);
});

test('이야기가 장의 차례대로 흐르고, 장면마다 어디서 누가 무엇을 하는지 여는 한 줄로 시작한다', () => {
  assert.deepEqual(FILE.lesson.scenes.slice(0, 7).map((s) => ids(s.items)), [
    ['setup-1', 'ep06-leader-01', 'late', 'ep06-visual-01', 'stopped', 's1e06-8', 'ep06-visual-03', 'ep06-leader-03', 'nod', 'ep06-leader-04', 's1e06-stay', 'ep06-leader-05', 'choice', 'ep06-maknae-03', 's1e06-9', 'ep06-maknae-04', 'third'],
    ['setup-2', 'mt', 'chat-oo', 'oo-asks', 'race-start', 'ep06-jiho-01', 'race', 'ep06-jiho-02', 'glove', 'ep06-chair-01', 's1e06-5', 'sink', 'ep06-harin-01', 's1e06-6', 'ep06-harin-02', 'oo-means', 's1e06-7', 'ep06-harin-03', 'water'],
    ['setup-3', 'buzz', 'text-mom', 'typo', 'ep06-senior-01', 'text-reply', 'leave-it', 'lost', 'cafe', 'cafe-notice', 'ep06-jiho-03', 'tape'],
    ['setup-4', 's1e06-r1', 's1e06-10', 's1e06-r2', 's1e06-11', 's1e06-r3', 's1e06-r4', 's1e06-r5'],
    ['setup-5', 'stiff', 'ep06-filmmaker-01', 'again', 'ep06-filmmaker-02', 'truck', 'ep06-leader-06', 's1e06-12', 'ep06-leader-07', 'ep06-visual-05', 'ep06-partner-01'],
    ['setup-6', 'ep06-filmmaker-03', 's1e06-a1', 'ep06-partner-02', 's1e06-a2', 'ep06-partner-03', 's1e06-a3', 'ep06-partner-04', 's1e06-a4'],
    ['setup-7', 'ep06-partner-07', 'register', 'ep06-filmmaker-05', 'laugh', 'ep06-jung-01', 'monitor-on', 'monitor', 'photo'],
  ]);
  for (const scene of FILE.lesson.scenes.slice(0, 7)) {
    assert.deepEqual([scene.items[0].type, scene.items[0].setup], ['stage', true], `장면 ${scene.n}`);
    assert.ok(!scene.items.slice(1).some((x) => x.setup), `장면 ${scene.n}: 여는 줄은 하나다`);
  }
  assert.deepEqual(byId('choice').options.map((o) => [o.id, ids(o.items)]), [['again', ['door-again', 'ep06-maknae-01']], ['breath', ['door-breath', 'ep06-maknae-02']]]);
});

test('학생 줄과 후보, 부르는 말 칸, 처음 보는 대사의 글과 듣는 사람과 녹음 상한과 검수 상태는 대사 은행의 것이다', () => {
  const unseen = FILE.lesson.scenes[7].candidates;
  assert.equal(unseen.length, 6);
  const judged = studentsOf(FILE).flatMap((item) => (item.byCell ? Object.values(item.byCell).map((cell) => ({ ...cell, to: cell.to ?? item.to })) : [item, ...(item.candidates || []).slice(1).map((c) => ({ to: item.to, ...c }))]));
  for (const item of [...judged, ...unseen]) {
    const line = lines.get(item.id);
    assert.ok(line, `은행에 없다: ${item.id}`);
    assert.equal(item.text ?? FILE.reveals[item.id].text, line.line, item.id);
    assert.deepEqual([item.to, item.answerSec, item.reviewed], [line.to, line.answerSec, true], item.id);
  }
  const cells = studentsOf(FILE).filter((x) => x.byCell);
  assert.deepEqual(ids(cells), ['s1e06-9', 's1e06-10', 's1e06-11', 's1e06-12']);
  for (const item of cells) assert.deepEqual(Object.entries(item.byCell).map(([key, cell]) => [key, cell.id]), CELLS.map((key) => [key, `${item.id}:${key}`]), item.id);
  const banked = bank.lines.filter((line) => line.episode === 's1e06' && line.id.includes(':')).map((line) => line.id);
  assert.deepEqual(cells.flatMap((x) => Object.values(x.byCell).map((c) => c.id)).sort(), banked.sort());
});

test('방은 초대 없이 다섯 명으로 시작하고, 쓴 사람과 차례가 대본과 같다', () => {
  const scene = FILE.lesson.scenes[3], day = ep06.촬영일.find((d) => d.방장면);
  assert.equal(scene.roomScene.id, 's1e06.room');
  assert.deepEqual(scene.roomScene.lines, [['s1e06-r1', '방'], ['s1e06-10', '학생'], ['s1e06-r2', '방'], ['s1e06-11', '학생'], ['s1e06-r3', '방'], ['s1e06-r4', '카드'], ['s1e06-r5', '방']].map(([id, kind]) => ({ id, kind })));
  const seat = { 리더: 'leader', 비주얼: 'visual', 막내: 'maknae', 상대역: 'partner' }, rooms = scene.items.filter((x) => x.view === 'room');
  for (const row of day.줄.filter((r) => ['방', '카드'].includes(r.글))) assert.equal(rooms.find((x) => x.id === row.id).message.from, seat[row.쓴사람], row.id);
  for (const { message, id } of rooms) for (const team of ['rivet', 'noctin']) for (const dream of ['idol', 'actor']) {
    const shown = roomMessage(message, team, dream);
    assert.ok(shown.text && shown.meaning && shown.meaningMn, `${id} ${team} ${dream}`);
  }
  assert.ok(!rooms.some((x) => x.message.kind === 'invite'));
});

test('부분 카드 「촬영하는 날」은 다섯째 장면 앞에 서고 글은 대본의 것이다', () => {
  const [part] = FILE.lesson.parts;
  assert.equal(FILE.lesson.parts.length, 1);
  assert.deepEqual([part.from, part.title.ko, part.last.ko, part.goal.ko], [5, ep06.부분.뒤.제목, ep06.부분.뒤.지난회, ep06.부분.뒤.목표]);
});

test('5화에서 고친 대사를 같은 차례로 다시 부르고, 빈 줄 둘은 카드 없이 한다', () => {
  const own = byId('s1e06-a2'), revised = ep05.촬영일.flatMap((d) => d.꿈?.판?.공통?.줄 ?? d.줄 ?? []).find((r) => r.id === 's1e05-a3');
  assert.equal(own.slot, 'ownLine');
  assert.deepEqual(own.candidates.map((c) => c.text), revised.후보.map((c) => c.말));
  assert.deepEqual(OWN_LINES, 고친대사들, '재생기와 진도 기록이 같은 차례를 본다');
  assert.ok(own.candidates.every((c) => !c.label), '이 줄은 글로 고른다');
  // 첫 빈 줄: 그림과 이름만 보인다. 이름에는 답이 되는 대사가 그대로 들어 있지 않다
  const blank = byId('s1e06-a3');
  assert.equal(blank.card, false);
  assert.deepEqual(blank.candidates.map((c) => [c.id, c.label.ko]), [['s1e06-a3', '지하철 길 찾기'], ['s1e06-a3-c2', '선배 앞의 높임말'], ['s1e06-a3-c3', '키오스크 주문']]);
  for (const c of blank.candidates) { assert.ok('art' in c, c.id); for (const lang of ['ko', 'en', 'mn']) assert.ok(c.label[lang]?.trim(), `${c.id} ${lang}`); }
  // 상대는 고른 이야기를 받아 말한다
  assert.deepEqual(Object.keys(byId('ep06-partner-04').byTeam.rivet.byPick.lines), blank.candidates.map((c) => c.id));
  for (const yo of YO) assert.equal(byId(`s1e06-a8${yo}`).card, false);
});

test('말투를 고르면 그 갈래의 줄만 하고, 두 갈래의 줄 수가 같으며, 어긋나면 주원이 말투를 짚는다', () => {
  const register = byId('register'), [ban, jon] = register.options;
  assert.deepEqual(register.options.map((o) => o.id), ['ban', 'jon']);
  const students = (o) => ids(o.items.filter((x) => x.type === 'student'));
  assert.deepEqual(students(ban), ['s1e06-a5', 's1e06-a6', 's1e06-a7', 's1e06-a8']);
  assert.deepEqual(students(jon), students(ban).map((id) => `${id}-yo`));
  for (const [o, to] of [[ban, 'friend'], [jon, 'friend-polite']]) for (const x of o.items.filter((y) => y.type === 'student')) {
    assert.equal(x.to, to, x.id);
    assert.ok(x.mismatch?.rivet?.text && x.mismatch?.noctin?.text, `${x.id}: 말투를 짚는 말이 없다`);
  }
  assert.ok(weightOf(register) > ban.items.length - 1, '위 띠는 갈래의 줄 수만큼 나아간다');
  assert.equal(weightOf(byId('choice')), 1, '내 줄이 없는 고르기는 앞 화처럼 한 칸이다');
  // 이 창에서 하는 줄은 어느 갈래든 열여섯이다
  const where = (chosen) => ({ dream: 'idol', team: 'rivet', student: { name: '사라', nameEn: 'SARA', from: '몽골' }, picked: {}, chosen, heard: {}, bridge: undefined, cell: 'idol.eonni.rivet' });
  for (const id of ['ban', 'jon']) assert.equal(spokenLines(FILE.lesson, where({ register: id })).filter((x) => x.type === 'student').length, 16, id);
});

test('감독의 한 번 더는 진짜 이유 문장을 다시 부르고, 모니터는 찍은 두 장면을 흘린다', () => {
  for (const [yo, want] of [['', '엄마한테는 공부하러 왔다고 했어. 사실 사람들 앞에 서고 싶어서 왔어.'], ['-yo', '엄마한테는 공부하러 왔다고 했어요. 사실 사람들 앞에 서고 싶어서 왔어요.']]) {
    const { retake } = byId(`retake${yo}`);
    assert.equal(retake.of, `s1e06-a8${yo}`);
    // 앞 문장의 「공부하러 왔다고」가 아니라 까닭을 말한 뒤 문장이 나온다
    assert.equal(sentenceWith(want, retake.any), want.split(/(?<=\.)\s/u)[1]);
    assert.equal(sentenceWith('그냥 왔어.', retake.any), null, '까닭이 안 들렸으면 강의의 대사를 쓴다');
    for (const dream of ['idol', 'actor']) assert.ok(retake.line[dream].text && retake.line[dream].meaningMn && retake.line[dream].modelAudio, `${yo} ${dream}`);
    const item = itemFor(byId(`retake${yo}`), { dream: 'actor', team: 'rivet', student: {}, picked: {}, chosen: {}, heard: {}, cell: 'actor.eonni.rivet' });
    assert.equal(item.retake.line.text, retake.line.actor.text);
  }
  assert.deepEqual(byId('monitor').scenes, [6, 7]);
});

test('목표 줄은 4화에 넘겨 버린 대답을 있는 그대로 하는 줄이다', () => {
  assert.deepEqual([FILE.lesson.goalLine, FILE.lesson.scenes[7].goal], ['s1e06-12', 's1e06-12']);
  assert.deepEqual(studentsOf(FILE).filter((s) => s.goal).map((s) => s.id), ['s1e06-12']);
});

test('단톡방은 5월과 6월을 나눠 보이고, 공고에는 「철거」의 뜻이 있다', () => {
  assert.deepEqual(byId('chat-oo').messages.map((m) => [m.from, m.day?.ko ?? null]), [['harin', '5월'], ['me', '6월'], ['harin', null]]);
  const { lookup, lines: shown } = byId('cafe-notice');
  assert.ok(shown.some((l) => l.text.includes(lookup.text)));
  assert.ok(lookup.meaning && lookup.meaningMn);
});

test('학생이 보는 글에 급 이름, 가운뎃점, 줄표가 없고, 남는 자리 키는 학생 이름 하나다', () => {
  for (const [at, v] of texts(FILE)) {
    assert.doesNotMatch(v, /[·—–]/, at);
    assert.doesNotMatch(v, /[1-6]급|TOPIK/, at);
    assert.doesNotMatch(v.replace(/\{이름\}|\{name\}/g, ''), /[{}]/, at);
  }
});

test('화면 글과 뜻은 세 언어가 모두 있고, 몽골어 자리에 영어나 한국어가 그대로 들어 있지 않다', () => {
  const walk = (value, at) => {
    if (!value || typeof value !== 'object') return;
    const keys = Object.keys(value);
    if (keys.length === 3 && ['ko', 'en', 'mn'].every((key) => key in value)) {
      for (const key of keys) assert.ok(value[key].trim(), `${at}.${key}`);
      assert.doesNotMatch(value.en, /[А-Яа-яӨөҮүЁё]/u, at);
      if (/[가-힣]/.test(value.ko.replace(/「[^」]*」/g, '')) && !['RIVET', 'NOCTIN'].includes(value.mn)) assert.match(value.mn.replace(/«[^»]*»/g, ''), /[А-Яа-яӨөҮүЁё]/u, `${at}: 몽골어 「${value.mn}」`);
      return;
    }
    if (typeof value.text === 'string' && 'meaning' in value) {
      assert.match(value.meaningMn, /[А-Яа-яӨөҮүЁё]/u, `${at}: 몽골어 뜻 「${value.meaningMn}」`);
      assert.ok(value.meaning.trim() && !/[А-Яа-яӨөҮүЁё]/u.test(value.meaning), `${at}: 영어 뜻`);
    }
    for (const [key, v] of Object.entries(value)) walk(v, `${at}.${key}`);
  };
  walk(FILE.lesson, 'lesson');
  walk(FILE.reveals, 'reveals');
  for (const [at, v] of texts(FILE)) if (/(^|\.)(mn|meaningMn)$/.test(at)) assert.doesNotMatch(v.replace(/«[^»]*»/g, ''), /[가-힣]/, `${at}: 「${v}」`);
});

test('자막이 여러 화면으로 나뉘는 대사는 뜻의 문장 수도 한국어와 같다', () => {
  const said = [];
  const walk = (value) => { if (!value || typeof value !== 'object') return; if (typeof value.text === 'string' && 'meaning' in value && 'audio' in value) said.push(value); for (const v of Object.values(value)) walk(v); };
  walk(FILE.lesson.scenes);
  const split = said.filter((item) => screensOf(item).length > 1);
  assert.ok(split.length >= 10);
  for (const item of split) for (const key of ['meaning', 'meaningMn']) assert.equal(sentences(item[key]).length, sentences(item.text).length, `${item.text} ${key}`);
});

test('처음 보는 대사의 상황 카드(한국어, 영어, 몽골어)에 답 낱말이 없고, 답은 모범 보기에만 있다', () => {
  for (const card of FILE.lesson.scenes[7].candidates) {
    const row = ep06.처음보는대사.find((r) => r.id === card.id);
    assert.ok(row.명세.keys.length >= 1, card.id);
    // 핵심 말은 비슷하게 들리는 말도 없어야 하고, 받아 주는 다른 말은 그대로 적혀 있지만 않으면 된다(「둘이」는 「우리」로 들릴 수 있어도 답이 아니다)
    for (const lang of ['ko', 'en', 'mn']) for (const key of row.명세.keys) {
      assert.ok(findIn(key.word, card.prompt[lang]) < HIT, `「${key.word}」가 카드에 있다: ${card.id} ${lang}`);
      for (const word of key.alts || []) assert.ok(!card.prompt[lang].includes(word), `「${word}」가 카드에 있다: ${card.id} ${lang}`);
    }
    assert.ok(!JSON.stringify(FILE.lesson).includes(row.말), `${card.id}의 모범 글이 강의에 실렸다`);
  }
});

test('끝 카드는 여섯 줄이고, 다음 화는 7화다', () => {
  assert.deepEqual(FILE.lesson.card.lines.map((l) => l.to.ko), ['여럿 앞에서 사과하기', '같이 하자고 하기', '동갑에게 고맙다고 하기', '한 방에서 말투 바꾸기', '집합', '까닭 붙이기']);
  for (const line of FILE.lesson.card.lines) assert.ok(line.text && line.meaning && line.meaningMn, line.text);
  assert.deepEqual([FILE.lesson.next.title.ko, FILE.lesson.next.title.en], ['7화, 합격자', 'Episode 7: The one who passed']);
});

// ── 멈추는 자리 ──
test('몽골어가 빠지거나, 한국어가 바뀌었거나, 짝이 남으면 멈춘다', () => {
  const without = (key) => Object.fromEntries(Object.entries(EP06_MN).filter(([k]) => k !== key));
  for (const key of ['hero', 'part-2.goal', 'setup-6.rivet', 's1e06-a8']) assert.throws(() => storySource({ mn: without(key) }), new RegExp(`몽골어 짝이 없다: ${key.replaceAll('.', '\\.')}`));
  assert.throws(() => storySource({ mn: { ...EP06_MN, 'ep06-jiho-99': ['없는 줄', 'Байхгүй мөр'] } }), /쓰이지 않는 몽골어 짝이 남았다: ep06-jiho-99/);
  assert.throws(() => storySource({ script: changed((s) => { s.부분.뒤.목표 = '다른 목표예요.'; }) }), /몽골어 짝의 한국어가 지금 글과 다르다: part-2\.goal/);
});

test('대사나 판정 명세가 은행과 다르거나, 은행에 줄이 없으면 멈춘다', async () => {
  for (const id of ['s1e06-12:idol.eonni.rivet', 's1e06-a3-c3', 's1e06-a6-yo-c2']) await assert.rejects(buildFrom(structuredClone(ep06), { bank: { ...bank, lines: bank.lines.filter((line) => line.id !== id) } }), new RegExp(`대사 은행에 없는 줄이다: ${id.replaceAll('.', '\\.')}`));
  const moved = bank.lines.map((line) => (line.id === 's1e06-a4' ? { ...line, line: '저도요.' } : line));
  await assert.rejects(buildFrom(structuredClone(ep06), { bank: { ...bank, lines: moved } }), /대사 글이 은행과 다르다: s1e06-a4/);
});

test('강의의 꼴이 어긋나면 멈춘다', () => {
  const bad = (edit, why) => { const file = structuredClone(FILE); edit(file.lesson, (id) => storyItems(file.lesson).map(({ item }) => item).find((x) => x.id === id)); assert.throws(() => checkStoryLesson(file), why); };
  bad((l) => { l.scenes.pop(); }, /장면이 8개가 아니다/);
  bad((l) => { l.parts[0].from = 9; }, /부분 카드가 서는 장면/);
  bad((l, find) => { find('monitor').scenes = [6, 12]; }, /모니터에 틀 장면/);
  bad((l, find) => { find('retake').retake.of = 's1e06-a9'; }, /한 번 더 할 줄이 앞서 나온 학생 줄이 아니다/);
  bad((l, find) => { delete find('s1e06-12').byCell['actor.seonbae.noctin']; }, /학생 칸이 없다/);
  bad((l, find) => { find('monitor').clock = '19:10'; }, /휴대폰이 아닌 화면에 시각이 있다/);
  bad((l, find) => { find('ep06-leader-01').audio = 'media/ep06-leader-01.mp3'; }, /갈래 밖에 audio가 있다/);
  bad((l, find) => { delete find('s1e06-a8').byDream.actor.meaningMn; }, /문마다의 보기 actor에 meaningMn가 없다/);
});

test('구울 소리는 빠짐없이 강의가 부른다', () => {
  const { lesson, reveals } = storySource();
  const called = new Set(lessonMedia({ lesson, reveals }));
  assert.equal(recordings().length, RECORDING_COUNT);
  for (const { file } of recordings()) assert.ok(called.has(`media/${file}`), file);
});
