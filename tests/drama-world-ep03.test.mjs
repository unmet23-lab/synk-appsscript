// 「나의 서울 드라마」 3화 강의(2026-12-17, 장 docs/오리진/판/261217-LIFE-seoul-drama-ep3-play.md).
// 대본(experiences/drama/s1/ep03.mjs) → 강의(experiences/drama/pilot/world-lesson-s1e03.json) → 공개판에 싣는 파일까지의 길을 본다.
// 2화와 함께 쓰는 공개판 싣기와 재생 사본 합치기는 drama-world-ep02.test.mjs가 보고, 여기서는 3화의 것만 본다.
// 화면의 움직임은 재생기 시험(story/story-ep03.browser.test.mjs)이, 대본의 품질은 tests/drama-s1-ep02-08.test.mjs가 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { 큰견줌 } from './lib/큰견줌.cjs';
import { 열린화 } from '../experiences/synk-world-app/season1-store.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ep03 from '../experiences/drama/s1/ep03.mjs';
import { 자리사람, 팀값 } from '../experiences/drama/s1/인물표.mjs';
import { EP03_MN } from '../experiences/drama/pilot/content-ep03-mn.mjs';
import { BACKDROP, REUSED_SOUNDS, STILLS, stillFile, storySounds, storySource } from '../experiences/drama/pilot/_src/content-ep03.mjs';
import { checkStoryLesson, storyItems } from '../experiences/drama/pilot/story/lesson-shape.mjs';
import { screensOf, sentences, stillAt } from '../experiences/drama/pilot/story/flow.mjs';
import { RECORDING_COUNT, recordings } from '../experiences/drama/pilot/story/recordings-ep03.mjs';
import releasedBank from '../experiences/drama/pilot/releases/drama-judge-8/world-drama-lines.cjs';
import { buildStoryLesson, storyBank, STORY_DESTINATION_EP03 } from '../tools/build-drama-world.mjs';
import { linesHash } from '../tools/build-world-speaking-talk.mjs';
import { isEp02Media, isEp03Media, mergeRows } from '../tools/build-drama-pilot-assets.mjs';
import { createStoryStage, lessonMedia } from '../tools/build-world-app-public.mjs';
import { findIn, HIT, judgeLine } from '../tools/lib/드라마판정.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');
const FILE = JSON.parse(fs.readFileSync(STORY_DESTINATION_EP03, 'utf8'));
const MEDIA = JSON.parse(read('experiences/drama/pilot/media-list.json'));
const bank = await storyBank(releasedBank, 's1e03');

const scene = (script, n) => script.촬영일.find((d) => d.n === n);
const studentRow = (script, id) => script.촬영일.flatMap((d) => d.줄 ?? []).find((row) => row.id === id);
/** 대본을 조금 바꾼 사본. 대본 파일은 고치지 않는다. */
const changed = (edit) => { const script = structuredClone(ep03); edit(script); return script; };
const build = (more = {}) => buildStoryLesson({ ep: 's1e03', bank, ...more });
const buildFrom = (script, more = {}) => build({ source: storySource({ script }), sounds: storySounds(script), media: [], ...more });
const itemsOf = (file) => storyItems(file.lesson).map(({ item }) => item);
const studentsOf = (file) => itemsOf(file).filter((item) => item.type === 'student');
/** 강의에 든 글을 모두 [자리, 글]로. */
function texts(value, at = '', out = []) {
  if (typeof value === 'string') out.push([at, value]);
  else if (value && typeof value === 'object') for (const [key, v] of Object.entries(value)) texts(v, at ? `${at}.${key}` : key, out);
  return out;
}
function tempDir(t, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), name));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// ── 강의 ──
test('커밋된 3화 강의는 대본에서 다시 낸 것과 같고 약속한 꼴이다', async () => {
  const built = await build();
  // 은행의 번호는 여덟 화 대본 전체로 셈한다. 은행을 얼리기 전에는 다른 화의 대본이 바뀌어도 달라지므로 번호는 빼고 견준다.
  const same = bank.frozen ? FILE : { ...FILE, linesVersion: built.linesVersion };
  assert.deepEqual(same, built, '낡았다. node tools/build-drama-world.mjs --ep03');
  const count = checkStoryLesson(FILE);
  assert.deepEqual([count.scenes, count.students, count.actors], [5, 8, 17]);
  assert.deepEqual(FILE.lesson.scenes.map((s) => s.title.ko), ['첫 당번', '사장님 나오셨습니다', '냉장고 포스트잇', '빈 연습실', '한 번 더']);
  assert.deepEqual([FILE.ep, FILE.lesson.id, FILE.lesson.tag, FILE.lesson.kicker, FILE.lesson.title.ko], ['s1e03', 's1e03', 'EP.03', 'Episode 03', '첫 당번']);
  for (const team of 팀값) {
    const { name, label } = FILE.lesson.speakers[`leader-${team}`], leader = 자리사람(team, '리더');
    assert.ok(name.ko.endsWith(` ${leader.이름}`), name.ko);
    assert.equal(label, leader.영어);
  }
});

test('이야기가 장의 차례대로 흐른다', () => {
  assert.deepEqual(FILE.lesson.scenes.slice(0, 4).map((s) => s.items.map((x) => x.id)), [
    ['chalkboard', 'ep03-seoha-01', 's1e03-1', 'ep03-seoha-02', 'ep03-customer-01', 's1e03-2', 'ep03-customer-02', 'menu', 's1e03-3', 'ep03-customer-03', 'queue', 's1e03-4', 'ep03-chair-01', 'cup', 'ep03-chair-02', 's1e03-5'],
    ['jung-in-line', 'ep03-jung-01', 's1e03-wrong', 'ep03-jung-02', 'ep03-seoha-03', 's1e03-6', 'nod', 'ep03-harin-01', 's1e03-7', 'ep03-harin-02', 's1e03-8', 'ep03-harin-03', 'later', 'chat-mirror', 'cat', 'ep03-chair-03', 'ep03-seoha-04'],
    ['fridge-night', 'fridge-notes', 'fridge-morning', 'fridge-answer', 'choice'],
    ['practice-room', 'ring', 'ep03-leader-01', 'ep03-jung-03'],
  ]);
  // 빨간 줄이 그어지는 순간과 새 쪽지는 같은 화면이고, 답장 두 갈래는 쪽지 하나와 한 줄로 끝나 같은 밤으로 모인다
  const choice = FILE.lesson.scenes[2].items.at(-1);
  assert.deepEqual(choice.options.map((o) => o.items.map((x) => x.id)), [['reply-who', 'after-who'], ['reply-thanks', 'after-thanks']]);
});

test('학생 줄과 처음 보는 대사의 글, 듣는 사람, 녹음 상한, 검수 상태는 대사 은행의 것이다', async () => {
  const byId = new Map(bank.lines.map((line) => [line.id, line]));
  const unseen = FILE.lesson.scenes[4].candidates;
  assert.deepEqual(unseen.map((x) => x.id), ['s1e03-t1', 's1e03-t2', 's1e03-t3', 's1e03-t4', 's1e03-t5']);
  for (const item of [...studentsOf(FILE), ...unseen]) {
    const line = byId.get(item.id);
    assert.equal(item.text ?? FILE.reveals[item.id].text, line.line, item.id);
    assert.deepEqual([item.to, item.answerSec, item.reviewed], [line.to, line.answerSec, line.review.status === 'passed'], item.id);
    assert.match(item.skill, /^ko\.speaking\.[a-z-]+$/, `${item.id} 능력 이름`);
  }
  assert.ok([...studentsOf(FILE), ...unseen].every((item) => item.reviewed), '검수가 끝난 줄만 학습 기록의 근거가 된다');
  const lines = bank.lines.map((line) => (line.id === 's1e03-2' ? { ...line, review: { ...line.review, status: 'pending' } } : line));
  assert.deepEqual(studentsOf(await build({ bank: { ...bank, lines } })).filter((item) => !item.reviewed).map((item) => item.id), ['s1e03-2']);
  assert.deepEqual(unseen.map((c) => c.difficulty), [2, 2, 2, 2, 2]);
});

test('목표 줄은 정 실장에게 커피를 내는 줄이고, 안내에 적은 바꿔 말하기도 판정이 받는다', () => {
  assert.deepEqual([FILE.lesson.goalLine, FILE.lesson.scenes[4].goal], ['s1e03-6', 's1e03-6']);
  assert.deepEqual(studentsOf(FILE).filter((s) => s.goal).map((s) => s.id), ['s1e03-6']);
  // words.mjs의 goalHint는 「커피 나왔습니다」를 「커피 나왔어요」로 바꿔 보라고 한다. 시킨 대로 한 말이 틀렸다는 노트를 받으면 안 된다.
  const { spec } = bank.lines.find((line) => line.id === 's1e03-6');
  const judge = (transcript) => judgeLine(spec, { transcript, seconds: 5, speechSeconds: 5, language: '' });
  for (const said of ['주문하신 커피 나왔습니다. 맛있게 드세요.', '주문하신 커피 나왔어요. 맛있게 드세요.']) assert.equal(judge(said).verdict, judge('주문하신 커피 나왔습니다. 맛있게 드세요.').verdict, said);
});

test('일부러 틀리게 하는 내 말은 은행에 없고, 판정이나 학습 기록에 닿는 칸이 강의에 없다', () => {
  const [wrong, ...more] = itemsOf(FILE).filter((item) => item.type === 'self');
  assert.equal(more.length, 0);
  assert.deepEqual(Object.keys(wrong).filter((key) => key !== 'still').sort(), ['audio', 'how', 'id', 'meaning', 'meaningMn', 'text', 'type']);
  assert.equal(wrong.text, '커피 나오셨습니다!');
  assert.ok(!bank.lines.some((line) => line.line === wrong.text || line.id === wrong.id));
  assert.ok(!(wrong.id in FILE.reveals));
  // 대본에서 「판정하지 않는다」는 표시가 사라지면 멈춘다: 학생에게 틀린 말을 시키는 줄이 되기 때문이다
  assert.throws(() => storySource({ script: changed((s) => { s.촬영일.flatMap((d) => d.줄 ?? []).find((row) => row.누가 === '나').판정 = true; }) }), /판정하지 않는 내 말이 아니다/);
});

test('사진은 열여섯 자리가 모두 쓰이고, 다시 하는 목표 줄은 커피를 건네던 자리다', () => {
  const { lesson } = storySource(), all = { lesson };
  const named = new Set(lessonMedia(all).filter((value) => value.endsWith('.webp')).map((value) => value.slice('media/'.length)));
  assert.deepEqual([...named].sort(), [...STILLS.map(stillFile), BACKDROP.file].sort());
  for (const dream of ['idol', 'actor']) {
    const where = { dream, team: 'rivet', student: {} };
    assert.equal(stillAt(lesson, where, 's1e03-6'), 'media/ep03-still-08.webp');
    assert.equal(stillAt(lesson, where, 's1e03-4'), 'media/ep03-still-05.webp');
  }
  // 하린이 올린 연습실 사진은 단톡방 말풍선에만 있고, 무대 뒤에 깔리지 않는다
  const chat = itemsOf(all).find((item) => item.view === 'chat');
  assert.equal(chat.messages[0].photo, 'media/ep03-still-11.webp');
  assert.ok(!itemsOf(all).some((item) => item.still === 'media/ep03-still-11.webp'));
});

test('이 장에서 빼기로 한 것이 없고, 지난 이야기에는 2화의 결과와 잘못 보낸 톡이 있다', () => {
  const all = texts(FILE).map(([, v]) => v).join('\n');
  for (const word of ['주문 폭주', '해독', '대본 리딩', '고양이 사장', '엄마에게', '감독']) assert.ok(!all.includes(word), word);
  assert.match(FILE.lesson.recap.ko, /예비 3번/);
  assert.match(FILE.lesson.recap.ko, /톡/);
});

test('학생이 보는 글에 급 이름, 가운뎃점, 줄표, 채우지 않은 자리 키가 없다', () => {
  for (const [at, v] of texts(FILE)) {
    assert.doesNotMatch(v, /[·—–]/, at);
    assert.doesNotMatch(v, /[1-6]급|TOPIK/, at);
    assert.doesNotMatch(v, /\{[^}]*\}/, at);
  }
});

test('화면 글과 뜻은 세 언어가 모두 있고, 몽골어 자리에 영어나 한국어가 그대로 들어 있지 않다', () => {
  const walk = (value, at) => {
    if (!value || typeof value !== 'object') return;
    const keys = Object.keys(value);
    if (keys.length === 3 && ['ko', 'en', 'mn'].every((key) => key in value)) {
      for (const key of keys) assert.ok(value[key].trim(), `${at}.${key}`);
      assert.match(value.mn, /[А-Яа-яӨөҮүЁё]/u, `${at}: 몽골어가 아니다 「${value.mn}」`);
      assert.doesNotMatch(value.en, /[А-Яа-яӨөҮүЁё]/u, at);
      return;
    }
    if (typeof value.text === 'string' && 'meaning' in value) {
      assert.match(value.meaningMn, /[А-Яа-яӨөҮүЁё]/u, `${at}: 몽골어 뜻 「${value.meaningMn}」`);
      assert.ok(value.meaning.trim() && !/[А-Яа-яӨөҮүЁё]/u.test(value.meaning), `${at}: 영어 뜻`);
    }
    for (const [key, v] of Object.entries(value)) walk(v, `${at}.${key}`);
  };
  walk(FILE.lesson, 'lesson');
});

test('자막이 두 화면으로 나뉘는 대사는 뜻의 문장 수도 한국어와 같다: 화면마다 그 문장의 뜻만 나온다', () => {
  const split = itemsOf(FILE).filter((item) => item.type === 'actor' && !item.byTeam && screensOf(item).length > 1);
  assert.deepEqual(split.map((item) => item.id), ['ep03-seoha-01', 'ep03-harin-03']);
  for (const item of split) for (const key of ['meaning', 'meaningMn']) assert.equal(sentences(item[key]).length, sentences(item.text).length, `${item.id} ${key}`);
});

test('처음 보는 대사의 상황 카드(한국어, 영어, 몽골어)에 답 낱말이 없고, 답은 모범 보기에만 있다', () => {
  for (const card of FILE.lesson.scenes[4].candidates) {
    const row = ep03.처음보는대사.find((r) => r.id === card.id);
    assert.ok(row.명세.keys.length >= 1, card.id);
    for (const lang of ['ko', 'en', 'mn']) for (const key of row.명세.keys) for (const word of [key.word, ...(key.alts || [])])
      assert.ok(findIn(word, card.prompt[lang]) < HIT, `「${word}」가 카드에 있다: ${card.id} ${lang}`);
    assert.ok(!JSON.stringify(FILE.lesson).includes(row.말), `${card.id}의 모범 글이 강의에 실렸다`);
  }
});

// ── 멈추는 자리 ──
test('능력 이름이 빠진 줄이 있으면 멈춘다', async () => {
  await assert.rejects(buildFrom(changed((s) => { delete studentRow(s, 's1e03-4').능력; })), /s1e03-4.*능력 이름\(skill\)이 없다/);
  await assert.rejects(buildFrom(changed((s) => { delete s.처음보는대사[2].능력; })), /s1e03-t3.*능력 이름\(skill\)이 없다/);
});

test('몽골어가 빠지거나, 한국어가 바뀌었거나, 짝이 남으면 멈춘다', () => {
  const without = (key) => Object.fromEntries(Object.entries(EP03_MN).filter(([k]) => k !== key));
  for (const key of ['s1e03-6', 'hero', 'chat-1', 'fridge-door', 'note-mine', 'practice-room.actor', 'card.line-4', 's1e03-t1.prompt']) assert.throws(() => storySource({ mn: without(key) }), new RegExp(`몽골어 짝이 없다: ${key.replaceAll('.', '\\.')}`));
  assert.throws(() => storySource({ mn: { ...EP03_MN, hero: [EP03_MN.hero[0], ' '] } }), /몽골어 짝이 없다: hero/);
  assert.throws(() => storySource({ script: changed((s) => { studentRow(s, 's1e03-2').말 = '아아는 메뉴에 없어요.'; }) }), /몽골어도 다시 옮긴다/);
  assert.throws(() => storySource({ mn: { ...EP03_MN, 'ep03-imo-01': ['없는 줄', 'Байхгүй мөр'] } }), /쓰이지 않는 몽골어 짝이 남았다: ep03-imo-01/);
});

test('대사나 판정 명세가 은행과 다르면 멈춘다', async () => {
  const script = changed((s) => { studentRow(s, 's1e03-4').말 += ' 네?'; });
  const mn = { ...EP03_MN, 's1e03-4': [studentRow(script, 's1e03-4').말, EP03_MN['s1e03-4'][1]] };
  await assert.rejects(build({ source: storySource({ script, mn }), sounds: storySounds(script), media: [] }), /대사 글이 은행과 다르다: s1e03-4/);
  await assert.rejects(buildFrom(changed((s) => { studentRow(s, 's1e03-6').명세.minSyllables = 1; })), /판정 명세가 은행과 다르다: s1e03-6/);
  await assert.rejects(buildFrom(structuredClone(ep03), { bank: { ...bank, lines: bank.lines.filter((line) => line.id !== 's1e03-8') } }), /대사 은행에 없는 줄이다: s1e03-8/);
});

test('얼린 은행에 3화 줄이 있으면 그것을 쓰고, 번호가 줄과 다르면 멈춘다', async () => {
  const frozen = { LINES: bank.lines, LINES_HASH: linesHash(bank.lines) };
  큰견줌(await storyBank(frozen, 's1e03'), { lines: bank.lines, version: frozen.LINES_HASH, frozen: true });
  await assert.rejects(storyBank({ ...frozen, LINES_HASH: '0000000000000000' }, 's1e03'), /얼린 은행의 번호가 그 줄들에서 셈한 값과 다르다/);
  // 얼린 은행에 2화만 있고 3화가 없으면 3화는 지금 대본의 은행을 쓴다
  const only2 = bank.lines.filter((line) => line.episode !== 's1e03'), half = { LINES: only2, LINES_HASH: linesHash(only2) };
  assert.deepEqual([(await storyBank(half, 's1e02')).frozen, (await storyBank(half, 's1e03')).frozen], [true, false]);
});

test('소리는 녹음 기록의 글이 강의와 같을 때만 주소가 붙고, 다르거나 기록이 없으면 멈춘다', async (t) => {
  const dir = tempDir(t, 'ep03-sound-');
  const [file, { source, text }] = [...storySounds()].find(([name]) => name.startsWith('ep03-jung-'));
  const record = (말) => fs.writeFileSync(path.join(dir, 'ep03-jung.json'), JSON.stringify({ 줄: [{ 파일: source, 말 }] }));
  const make = () => build({ media: [file], soundDir: dir });
  await assert.rejects(make, /녹음 기록이 없는 소리다: ep03-jung-/);
  record(`${text} 응?`);
  await assert.rejects(make, /소리의 글이 강의와 다르다.*응\?/);
  record(text);
  assert.deepEqual(lessonMedia(await make()), [`media/${file}`], '이름이 있는 소리만 주소가 있고 나머지는 null');
});

test('모르는 줄 꼴과 정하지 않은 지문, 사람, 쪽지, 대본에서 달라진 글에서 멈춘다', () => {
  const put = (n, row) => changed((s) => { scene(s, n).줄.push(row); });
  const stops = (script, why, mn = EP03_MN) => assert.throws(() => storySource({ script, mn }), why);
  stops(put(2, { 글: '전광판', 말: '오늘의 노래', 뜻: 'Song of the day' }), /모르는 대본 줄이다/);
  stops(put(3, { 지문: '갑자기 비가 내린다.' }), /화면에서 어떻게 보일지 정하지 않은 지문이다: 갑자기 비가 내린다/);
  stops(put(2, { 누가: '청소부', 말: '비켜요', 뜻: 'Excuse me', 지문: '' }), /청소부/);
  // 냉장고: 모르는 사람이 붙였거나, 고쳐 준 글자가 내 쪽지에 없거나, 문에 적힌 글이 대본에서 사라졌다
  const notes = (s) => scene(s, 4).줄.filter((row) => row.글 === '포스트잇');
  stops(changed((s) => { notes(s)[1].쓴사람 = '관리인'; }), /냉장고에 쪽지를 붙인 모르는 사람이 있다: 관리인/);
  const other = changed((s) => { notes(s)[1].말 = notes(s)[1].말.replace('「꺼」', '「께」'); });
  stops(other, /옆방이 고친 글자가 내 쪽지에 없다/, { ...EP03_MN, 'note-neighbor': [notes(other)[1].말, EP03_MN['note-neighbor'][1]] });
  stops(changed((s) => { scene(s, 4).배경글 = []; }), /대본의 배경글을 찾지 못했다: 촬영일 4 냉장고 문/);
  stops(changed((s) => { scene(s, 2).배경글.find((g) => g.자리 === '카운터 옆 칠판').글 = '오늘 사장님 기분: 맑음.'; }), /몽골어 짝의 한국어가 지금 글과 다르다: chalkboard/);
  stops(changed((s) => { s.고르기.갈래.push(s.고르기.갈래[0]); }), /고르기의 갈래가 둘이 아니다/);
  stops(changed((s) => { studentRow(s, 's1e03-5').명세.keys = [{ word: '천천히' }]; }), /빈칸이 판정 명세의 핵심 말과 겹치지 않는다: s1e03-5/);
  // 자막으로 옮긴 지문의 앞머리가 바뀌면 조용히 어긋나지 않고 멈춘다
  stops(changed((s) => { studentRow(s, 's1e03-4').지문 = '줄이 조금 줄었다.'; }), /자막으로 옮긴 지문이 대본과 다르다: 「줄이 문밖까지 늘어난다\.」/);
  // 답장 뒤 지문은 영어를 「You …」로 풀어 옮겼다. 대본의 영어가 바뀌면 그 옮김도 다시 본다
  stops(changed((s) => { s.고르기.갈래[1].반응.뜻 = '(Checks the phone.)'; }), /대본의 답장 뒤 지문 영어가 바뀌었다: after-thanks/);
  const strange = structuredClone(FILE);
  strange.lesson.scenes[0].items.push({ type: 'dance', id: 'dance' });
  assert.throws(() => checkStoryLesson(strange), /모르는 줄 꼴: dance/);
  // 3화에는 지원서도 오디션도 없다
  const applies = structuredClone(FILE);
  applies.lesson.scenes[1].items.push({ type: 'fragment', id: 'apply', fragment: 'apply' });
  assert.throws(() => checkStoryLesson(applies), /모르는 조각이거나 자리가 다르다: apply/);
  assert.throws(() => checkStoryLesson({ ...FILE, ep: 's1e09' }), /모르는 화의 강의다: "s1e09"/);
});

test('구울 소리는 빠짐없이 강의가 부르고, 서하와 하린과 정 실장의 되묻기는 2화 녹음을 그대로 쓴다', () => {
  const { lesson, reveals } = storySource();
  const called = new Set(lessonMedia({ lesson, reveals }));
  assert.equal(recordings().length, RECORDING_COUNT);
  for (const { file } of recordings()) assert.ok(called.has(`media/${file}`), file);
  const reused = Object.keys(REUSED_SOUNDS);
  assert.equal(reused.length, 9);
  for (const file of reused) assert.ok(isEp02Media(file) && called.has(`media/${file}`), file);
  assert.deepEqual([...called].filter((value) => /^media\/ep02-/.test(value)).sort(), reused.map((file) => `media/${file}`).sort(), '2화에서 빌려 오는 것은 되묻기뿐이다');
});

// ── 명령과 재생 사본 ──
test('3화에 탈이 나도 1화와 2화의 빌드는 그대로 돈다: 3화 원천은 --ep03일 때만 부르고, 화를 섞은 인자는 받지 않는다', () => {
  const tool = read('tools/build-drama-world.mjs');
  assert.doesNotMatch(tool, /^import[^\n]*content-ep0[23]/m, '맨 위에서 부르면 한 화의 탈이 다른 화를 멈춘다');
  assert.match(tool, /load: \(\) => import\('\.\.\/experiences\/drama\/pilot\/_src\/content-ep03\.mjs'\)/);
  const run = (...args) => spawnSync(process.execPath, ['tools/build-drama-world.mjs', ...args], { cwd: REPO, encoding: 'utf8' });
  const third = run('--ep03', '--check');
  assert.equal(third.status, 0, third.stderr);
  assert.match(third.stdout, /verified .*world-lesson-s1e03\.json/);
  for (const odd of [['--ep03', '--candidate'], ['--ep02', '--ep03'], ['--ep09'], ['--ep03', '--check', '--check']]) assert.notEqual(run(...odd).status, 0, odd.join(' '));
});

test('재생 사본 목록: 3화의 이름은 1화와 2화의 줄을 지우지 않고, 3화가 쓰지 않는 이름은 목록에 없다', () => {
  const now = ['coach-wrap.mp3', 'ep02-jiho-01.mp3', 'ep03-old.mp3', 'professor-ask-1.mp3', 'senior-01.mp3'];
  assert.deepEqual(mergeRows(now, ['ep03-jung-01.mp3'], isEp03Media), ['coach-wrap.mp3', 'ep02-jiho-01.mp3', 'ep03-jung-01.mp3', 'professor-ask-1.mp3', 'senior-01.mp3']);
  const mine = new Set([...storySounds().keys(), ...STILLS.map(stillFile), BACKDROP.file].filter(isEp03Media));
  assert.equal(mine.size, RECORDING_COUNT + STILLS.length + 1, '새 소리 38개, 사진 16장, 바탕 1장');
  assert.ok([...mine].every((name) => !isEp02Media(name)), '두 화의 이름이 겹치지 않는다');
  for (const name of MEDIA.filter(isEp03Media)) assert.ok(mine.has(name), `3화가 쓰지 않는 이름이 목록에 있다: ${name}`);
  for (const value of lessonMedia(FILE)) assert.ok(MEDIA.includes(value.slice('media/'.length)), `재생 사본 목록에 없는 주소다: ${value}`);
});

// ── 공개판 ──
test('공개 빌드는 3화 강의를 싣고, 강의 원천과 녹음 목록은 싣지 않는다', () => {
  const tool = read('tools/build-world-app-public.mjs');
  assert.match(tool, /for\(const name of \['pilot\.css'[^\]]*\.\.\.열린화\.map\(ep=>`world-lesson-\$\{ep\}\.json`\)\]\)copyFile\(path\.join\(dramaRoot,name\),'drama\/'\+name\)/);
  assert.ok(열린화.includes('s1e03'));
  // 실제 재생기에서 이야기 화면을 부르는 줄부터 따라가면 3화의 원천이 하나도 딸려 오지 않는다
  const SEASON = ['진도기록.mjs', '인물표.mjs', '팀정하기.mjs'];
  const published = new Map([['drama-lines.mjs', 'a'.repeat(12)], ...['strings.mjs', 'takes.mjs', 'orbloom.mjs', 'atlas-next-play.mjs', 'kit/atlas-next.mjs'].map((n) => [`drama/${n}`, 'b'.repeat(12)]), ...SEASON.map((n) => [`drama/s1/${n}`, 'c'.repeat(12)])]);
  const player = read('experiences/drama/pilot/pilot.mjs').split('\n').filter((line) => /['"`](?:\.\/story|\.\.\/s1)\//.test(line) && !/^\s*(?:\/\/|\*)/.test(line)).join('\n');
  const stage = createStoryStage({ rootDir: REPO, published });
  stage.place('experiences/drama/pilot/pilot.mjs', player);
  const names = stage.files().map((file) => file.path);
  for (const name of ['screen.mjs', 'views.mjs', 'flow.mjs', 'words.mjs', 'story.css']) assert.ok(names.includes(`drama/story/${name}`), name);
  for (const name of names) assert.doesNotMatch(name, /recordings|content|fake-host|\.test\.|ep0[23]/, name);
});
