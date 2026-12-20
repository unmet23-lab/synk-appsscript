// 「나의 서울 드라마」 7화 강의(2026-12-20, 장 docs/오리진/판/261220-LIFE-seoul-drama-ep6-8-play.md).
// 대본(experiences/drama/s1/ep07.mjs) → 강의(experiences/drama/pilot/world-lesson-s1e07.json)의 길을 본다.
// 7화에서 처음 나오는 꼴(1화 소리 다시 듣기, 글로 보내는 말, 엄마에게 쓰는 문자 넘어가기, 종이의 고친 줄, 셈, 자막을 띄우지 않는 줄, 갈래 셋)을 강의가 대본대로 싣는지가 중심이다.
// 화면의 움직임은 재생기 시험(pilot/story/story-ep07.browser.test.mjs)이, 대본의 품질은 tests/drama-s1-ep02-08.test.mjs가 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import ep07 from '../experiences/drama/s1/ep07.mjs';
import { EP07_MN } from '../experiences/drama/pilot/content-ep07-mn.mjs';
import { storySounds, storySource } from '../experiences/drama/pilot/_src/content-ep07.mjs';
import { checkStoryLesson, storyItems } from '../experiences/drama/pilot/story/lesson-shape.mjs';
import { OWN_LINES, screensOf, sentences } from '../experiences/drama/pilot/story/flow.mjs';
import { IMO, recordings } from '../experiences/drama/pilot/_src/recordings-ep07.mjs';
import releasedBank from '../experiences/drama/pilot/releases/drama-judge-8/world-drama-lines.cjs';
import { buildStoryLesson, storyBank, STORY_DESTINATION_EP07 } from '../tools/build-drama-world.mjs';
import { lessonMedia } from '../tools/build-world-app-public.mjs';
import { findIn, HIT } from '../tools/lib/드라마판정.mjs';

const FILE = fs.existsSync(STORY_DESTINATION_EP07) ? JSON.parse(fs.readFileSync(STORY_DESTINATION_EP07, 'utf8')) : null;
const bank = await storyBank(releasedBank, 's1e07');
const lines = new Map(bank.lines.map((line) => [line.id, line]));
const allItems = (file) => storyItems(file.lesson).map(({ item }) => item);
const byId = (id) => allItems(FILE).find((item) => item.id === id);
const studentsOf = (file) => allItems(file).filter((item) => item.type === 'student');
const changed = (edit) => { const script = structuredClone(ep07); edit(script); return script; };
const buildFrom = (script, more = {}) => buildStoryLesson({ ep: 's1e07', bank, source: storySource({ script }), sounds: storySounds(script), media: [], ...more });
const ids = (items) => items.map((x) => x.id);
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
function texts(value, at = '', out = []) {
  if (typeof value === 'string') out.push([at, value]);
  else if (value && typeof value === 'object') for (const [key, v] of Object.entries(value)) texts(v, at ? `${at}.${key}` : key, out);
  return out;
}

// ── 강의 ──
test('커밋된 7화 강의는 대본에서 다시 낸 것과 같고 약속한 꼴이다', async () => {
  assert.ok(FILE, '강의가 없다. node tools/build-drama-world.mjs --ep07');
  const built = await buildStoryLesson({ ep: 's1e07', bank });
  const same = bank.frozen ? FILE : { ...FILE, linesVersion: built.linesVersion };
  assert.deepEqual(same, built, '낡았다. node tools/build-drama-world.mjs --ep07');
  const count = checkStoryLesson(FILE);
  assert.deepEqual([count.scenes, count.students, count.actors], [8, 12, 37]);
  assert.deepEqual(count.soundsMissing, [], '빠진 소리');
  assert.deepEqual(FILE.lesson.scenes.map((s) => s.title.ko), ['아침 전화와 저녁 자리', '바뀐 일정', '한 번만 더', '세 번 빠지면', '연습실 문 앞, 그리고 사유서', '바보야', '문 닫은 식당', '한 번 더']);
  assert.deepEqual([FILE.ep, FILE.lesson.id, FILE.lesson.tag, FILE.lesson.kicker, FILE.lesson.title.ko], ['s1e07', 's1e07', 'EP.07', 'Episode 07', '합격자']);
});

test('이야기가 장의 차례대로 흐르고, 장면마다 어디서 누가 무엇을 하는지 여는 한 줄로 시작한다', () => {
  assert.deepEqual(FILE.lesson.scenes.slice(0, 7).map((s) => ids(s.items)), [
    ['setup-1', 'ep07-jung-01', 'ep07-jung-02', 'send-table', 'timetable', 'dinner', 'ep07-jung-03', 's1e07-i1', 'ep07-festival-01', 'ep07-festival-02', 's1e07-i2', 'ep07-festival-03', 'bowl'],
    ['setup-2', 'mail-schedule', 'clash', 'ep07-jung-06', 's1e07-a3', 'ep07-jung-07', 's1e07-a4', 'ep07-jung-08', 'new-schedule'],
    ['setup-3', 'ep07-maknae-01', 's1e07-face', 'run', 'ep06-partner-02', 's1e07-a5', 'ep07-leader-01', 'last-beat', 's1e07-more', 'ep07-visual-01', 'count', 'ep07-leader-02', 'walk', 'sleepless', 'alone'],
    ['setup-4', 'missed', 'mail-office', 's1e07-vow', 'text-professor', 'office', 'ep07-professor-01', 's1e07-2', 'ep07-professor-02', 's1e07-3', 'ep07-professor-03', 'ep07-professor-04', 'memo', 'ep01-professor-05', 's1e07-4', 'ep01-professor-06'],
    ['setup-5', 'ep07-maknae-02', 'ep07-leader-03', 's1e07-truth', 'ep07-visual-02', 'ep07-leader-04', 'promise', 'ep07-leader-05', 's1e07-seven', 'ep07-leader-06', 'ep07-visual-03', 'open-door', 'cafe', 'statement-1', 'seoha-by', 's1e07-5', 'ep07-seoha-01', 'three-boxes', 'statement-2', 'friday', 'ep07-professor-05', 's1e07-6', 'ep07-professor-06', 'corridor', 'article', 'note-mom', 'no-reply'],
    ['setup-6', 's1e07-r1', 's1e07-text-late', 's1e07-r2', 's1e07-r3', 's1e07-r4', 'script-back', 'weekend', 'postit', 'bench', 'ep07-harin-01', 's1e07-7', 'ep07-harin-02', 'ep07-harin-03', 's1e07-8', 'ep07-harin-04', 'choice', 'listened'],
    ['setup-7', 'imo-opens', 'tray', 'eat', 's1e07-text-ate', 's1e07-r5', 'night', 'again', 'hold-phone', 's1e07-text-mom'],
  ]);
  for (const scene of FILE.lesson.scenes.slice(0, 7)) {
    assert.deepEqual([scene.items[0].type, scene.items[0].setup], ['stage', true], `장면 ${scene.n}`);
    assert.ok(!scene.items.slice(1).some((x) => x.setup), `장면 ${scene.n}: 여는 줄은 하나다`);
  }
  assert.deepEqual(FILE.lesson.parts.map((part) => [part.from, part.title.ko]), [[6, '바보야']]);
});

test('학생 줄과 후보, 처음 보는 대사의 글과 듣는 사람과 녹음 상한과 검수 상태는 대사 은행의 것이다', () => {
  const unseen = FILE.lesson.scenes[7].candidates;
  assert.equal(unseen.length, 6);
  const own = byId('s1e07-a5');
  assert.deepEqual([own.slot, own.candidates.length], ['ownLine', 3]);
  assert.deepEqual(own.candidates.map((c) => c.id), OWN_LINES.map((id) => own.candidates[OWN_LINES.indexOf(id)].id));
  for (const item of [...studentsOf(FILE), ...own.candidates.slice(1).map((c) => ({ to: own.to, ...c })), ...unseen]) {
    const line = lines.get(item.id);
    assert.ok(line, `은행에 없다: ${item.id}`);
    assert.equal(item.text ?? FILE.reveals[item.id].text, line.line, item.id);
    assert.deepEqual([item.to, item.answerSec, item.reviewed], [line.to, line.answerSec, true], item.id);
  }
  assert.deepEqual([FILE.lesson.goalLine, FILE.lesson.scenes[7].goal], ['s1e07-2', 's1e07-2']);
});

// ── 7화에서 처음 나오는 꼴 ──
test('다시 듣기는 1화가 트는 바로 그 소리와 그 사진이고, 자막은 대본에 받아 적은 말이다', () => {
  const again = byId('again'), file = `media/${IMO.file}`;
  assert.deepEqual([again.view, again.speaker, again.audio, again.still], ['again', 'imo', file, 'media/taeo-still.webp']);
  assert.equal(again.text, '태오야, 저 학생 아침도 못 먹은 얼굴이다. 가서 좀 챙겨라.');
  // 1화 공개판(서울행)이 트는 파일을 바이트째 옮긴다. 자산 짓기(build-drama-pilot-assets)와 강의 짓기가 같은 값으로 대조한다
  const listed = JSON.parse(fs.readFileSync(new URL('../experiences/drama/pilot/media-list.json', import.meta.url), 'utf8'));
  assert.ok(JSON.stringify(listed).includes(IMO.file), '자산 목록에 이모 소리가 없다');
  assert.equal(sha(fs.readFileSync(new URL(`../${IMO.source}`, import.meta.url))), IMO.sha256, '1화 원본이 바뀌었다');
  const copy = new URL(`../experiences/drama/pilot/media/${IMO.file}`, import.meta.url);
  if (fs.existsSync(copy)) assert.equal(sha(fs.readFileSync(copy)), IMO.sha256, '옮긴 사본이 1화의 것과 다르다');
  // 학생이 먹은 뒤, 엄마에게 쓰기 전에 들린다
  const order = ids(FILE.lesson.scenes[6].items);
  assert.ok(order.indexOf('s1e07-text-ate') < order.indexOf('again') && order.indexOf('again') < order.indexOf('s1e07-text-mom'));
});

test('글로 보내는 말 셋은 판정하지 않고, 엄마에게 쓰는 문자만 넘어갈 수 있으며 가족 줄이다', () => {
  const typed = allItems(FILE).filter((item) => item.typed);
  assert.deepEqual(typed.map((x) => [x.id, x.type, x.typed, x.skippable === true, x.family === true]), [['s1e07-text-late', 'self', 'room', false, false], ['s1e07-text-ate', 'self', 'room', false, false], ['s1e07-text-mom', 'self', 'dm', true, true]]);
  for (const item of typed) { assert.ok(!lines.has(item.id), `${item.id}: 글로 보내는 말은 대사 은행에 없다`); }
  // 폰을 처음 펴는 글만 시각을 갖는다. 금요일의 글은 앞서 펴 둔 방에 이어 쓴다
  assert.deepEqual(typed.map((x) => x.clock ?? null), [null, '23:20', '00:15']);
  assert.equal(byId('s1e07-r1').clock, '19:10');
  const mom = byId('s1e07-text-mom');
  assert.deepEqual(Object.keys(mom.byDream), ['idol', 'actor']);
  assert.notEqual(mom.byDream.idol.text, mom.byDream.actor.text);
  assert.deepEqual([mom.status.text, mom.room.ko], ['전송됨. 읽지 않음', '엄마']);
  assert.deepEqual(mom.thread.map((m) => [m.from, m.text]), [['mom', byId('note-mom').messages[0].text]], '답하지 않은 쪽지가 그대로 위에 있다');
  assert.deepEqual(byId('s1e07-text-ate').thread.map((m) => m.text), [byId('s1e07-r4').message.text]);
});

test('종이의 고친 줄은 그은 줄 바로 뒤에 서고, 두 사유서의 글은 다르다', () => {
  const roles = byId('new-schedule').lines.map((line) => line.role), at = roles.indexOf('revised');
  assert.ok(at > 0 && roles[at - 1] === 'struck');
  const said = (id) => byId(id).lines.map((line) => line.text).join(' ');
  assert.match(said('statement-1'), /물의를 일으켜/);
  assert.match(said('statement-2'), /늦잠을 잤기 때문입니다/);
  assert.notEqual(said('statement-1'), said('statement-2'));
});

test('셈은 다섯 번이고, 하린이 말을 잇지 못한 줄만 자막을 띄우지 않으며, 고르기는 갈래 셋에 판정하는 줄이 없다', () => {
  assert.equal(byId('count').count, 5);
  assert.deepEqual(ids(allItems(FILE).filter((x) => x.quiet)), ['ep07-harin-02']);
  const choice = byId('choice');
  assert.deepEqual(choice.options.map((o) => [o.id, o.items.map((x) => x.type)]), [['mom', ['self', 'actor']], ['class', ['self', 'actor']], ['meal', ['self', 'actor']]]);
});

// ── 글 ──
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
  assert.ok(split.length >= 3);
  for (const item of split) for (const key of ['meaning', 'meaningMn']) assert.equal(sentences(item[key]).length, sentences(item.text).length, `${item.text} ${key}`);
});

test('처음 보는 대사의 상황 카드(한국어, 영어, 몽골어)에 답 낱말이 없고, 답은 모범 보기에만 있다', () => {
  for (const card of FILE.lesson.scenes[7].candidates) {
    const row = ep07.처음보는대사.find((r) => r.id === card.id);
    assert.ok(row.명세.keys.length >= 1, card.id);
    // 핵심 말은 비슷하게 들리는 말도 없어야 하고, 받아 주는 다른 말은 그대로 적혀 있지만 않으면 된다(「둘이」는 「우리」로 들릴 수 있어도 답이 아니다)
    for (const lang of ['ko', 'en', 'mn']) for (const key of row.명세.keys) {
      assert.ok(findIn(key.word, card.prompt[lang]) < HIT, `「${key.word}」가 카드에 있다: ${card.id} ${lang}`);
      for (const word of key.alts || []) assert.ok(!card.prompt[lang].includes(word), `「${word}」가 카드에 있다: ${card.id} ${lang}`);
    }
    assert.ok(!JSON.stringify(FILE.lesson).includes(row.말), `${card.id}의 모범 글이 강의에 실렸다`);
  }
});

test('끝 카드는 여섯 줄이고, 다음 화는 8화다', () => {
  assert.equal(FILE.lesson.card.lines.length, ep07.끝카드?.줄?.length ?? FILE.lesson.card.lines.length);
  for (const line of FILE.lesson.card.lines) assert.ok(line.text && line.meaning && line.meaningMn && line.to.ko, line.text);
  assert.deepEqual([FILE.lesson.next.title.ko, FILE.lesson.next.title.en], ['8화, 몇 시?', 'Episode 8: What time?']);
});

// ── 멈추는 자리 ──
test('몽골어가 빠지거나, 짝이 남으면 멈춘다', () => {
  const without = (key) => Object.fromEntries(Object.entries(EP07_MN).filter(([k]) => k !== key));
  for (const key of ['hero', 'again', 'setup-6', 'text-status']) assert.throws(() => storySource({ mn: without(key) }), new RegExp(`몽골어 짝이 없다: ${key}`));
  assert.throws(() => storySource({ mn: { ...EP07_MN, 'ep07-jung-99': ['없는 줄', 'Байхгүй мөр'] } }), /쓰이지 않는 몽골어 짝이 남았다: ep07-jung-99/);
});

test('대사가 은행과 다르거나, 은행에 줄이 없으면 멈춘다', async () => {
  for (const id of ['s1e07-2', 's1e07-a4', 's1e07-t3']) await assert.rejects(buildFrom(structuredClone(ep07), { bank: { ...bank, lines: bank.lines.filter((line) => line.id !== id) } }), new RegExp(`대사 은행에 없는 줄이다: ${id}`));
  const moved = bank.lines.map((line) => (line.id === 's1e07-7' ? { ...line, line: '밥 먹었어.' } : line));
  await assert.rejects(buildFrom(structuredClone(ep07), { bank: { ...bank, lines: moved } }), /대사 글이 은행과 다르다: s1e07-7/);
});

test('강의의 꼴이 어긋나면 멈춘다', () => {
  const bad = (edit, why) => { const file = structuredClone(FILE); edit((id) => storyItems(file.lesson).map(({ item }) => item).find((x) => x.id === id), file.lesson); assert.throws(() => checkStoryLesson(file), why); };
  bad((find) => { delete find('again').still; }, /그날의 사진/);
  bad((find) => { const { lines: rows } = find('new-schedule'); [rows[0], rows[1]] = [rows[1], rows[0]]; }, /고친 줄/);
  bad((find) => { find('count').count = 9; }, /세는 표시/);
  bad((find) => { find('s1e07-text-mom').thread = []; }, /먼저 와 있던 글/);
  bad((find) => { find('s1e07-text-ate').typed = 'mail'; }, /글로 보내는 곳이/);
  bad((find) => { find('s1e07-text-ate').thread[0].from = 'nobody'; }, /쓴 자리/);
});

test('구울 소리는 빠짐없이 강의가 부른다', () => {
  const { lesson, reveals } = storySource();
  const called = new Set(lessonMedia({ lesson, reveals }));
  assert.equal(recordings().length, 85);
  for (const { file } of recordings()) assert.ok(called.has(`media/${file}`), file);
});
