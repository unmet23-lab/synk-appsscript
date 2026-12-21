// 「나의 서울 드라마」 2화 강의(2026-12-15, 장 docs/오리진/판/261215-LIFE-seoul-drama-ep2-play.md).
// 대본(experiences/drama/s1/ep02.mjs) → 강의(experiences/drama/pilot/world-lesson-s1e02.json) → 공개판에 싣는 파일까지의 길을 본다.
// 강의가 대본에서 다시 낸 것과 같은지, 학생 줄이 대사 은행과 같은지, 빠지거나 어긋난 것에서 멈추는지, 공개판에 없는 주소가 남지 않는지.
// 화면의 움직임은 재생기 시험이, 대본의 품질은 tests/drama-s1-ep02-08.test.mjs가 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { 큰견줌 } from './lib/큰견줌.cjs';
import { 열린화 } from '../experiences/synk-world-app/season1-store.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ep02 from '../experiences/drama/s1/ep02.mjs';
import { 자리사람, 팀값 } from '../experiences/drama/s1/인물표.mjs';
import { EP02_MN } from '../experiences/drama/pilot/content-ep02-mn.mjs';
import { BACKDROP, INNER_COUNTRIES, STILLS, stillFile, storySounds, storySource } from '../experiences/drama/pilot/_src/content-ep02.mjs';
import { checkStoryLesson, storyItems } from '../experiences/drama/pilot/story/lesson-shape.mjs';
import { screensOf, sentences } from '../experiences/drama/pilot/story/flow.mjs';
import { RECORDING_COUNT, recordings } from '../experiences/drama/pilot/story/recordings-ep02.mjs';
import releasedBank from '../experiences/drama/pilot/releases/drama-judge-8/world-drama-lines.cjs';
import { buildStoryLesson, storyBank, storyState, serialize, STORY_DESTINATION } from '../tools/build-drama-world.mjs';
import { linesHash } from '../tools/build-world-speaking-talk.mjs';
import { changedSources, isEp02Media, mergeRows } from '../tools/build-drama-pilot-assets.mjs';
import { applyPictures, createStoryStage, lessonMedia } from '../tools/build-world-app-public.mjs';
import { findIn, HIT } from '../tools/lib/드라마판정.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');
const json = (rel) => JSON.parse(read(rel));
const FILE = JSON.parse(fs.readFileSync(STORY_DESTINATION, 'utf8'));
const MEDIA = json('experiences/drama/pilot/media-list.json');
const bank = await storyBank();

const rowsOf = (script) => script.촬영일.flatMap((d) => (d.꿈 ? Object.values(d.꿈.판).flatMap((p) => p.줄) : d.줄 ?? []));
const studentRow = (script, id) => rowsOf(script).find((row) => row.id === id);
/** 대본을 조금 바꾼 사본. 대본 파일은 고치지 않는다. */
const changed = (edit) => { const script = structuredClone(ep02); edit(script); return script; };
const buildFrom = (script, more = {}) => buildStoryLesson({ source: storySource({ script }), sounds: storySounds(script), bank, media: [], ...more });
const studentsOf = (file) => storyItems(file.lesson).map(({ item }) => item).filter((item) => item.type === 'student');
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
test('커밋된 2화 강의는 대본에서 다시 낸 것과 같고 약속한 꼴이다', async () => {
  const built = await buildStoryLesson({ bank });
  // 은행의 번호는 여덟 화 대본 전체로 셈한다. 말하기 서버에 올릴 은행을 얼리기 전에는 다른 화의 대본이 바뀌어도 달라지므로 번호는 빼고 견준다.
  const same = bank.frozen ? FILE : { ...FILE, linesVersion: built.linesVersion };
  assert.deepEqual(same, built, '낡았다. node tools/build-drama-world.mjs --ep02');
  const count = checkStoryLesson(FILE);
  assert.deepEqual([count.scenes, count.students, count.actors], [5, 16, 29]);
  assert.deepEqual(FILE.lesson.scenes.map((s) => s.title.ko), ['밥 먹었어요?', '동아리 박람회', '1차 오디션', '잘못 보낸 톡', '한 번 더']);
  // 결과를 붙이던 리더의 이름표는 인물표의 이름이다.
  for (const team of 팀값) {
    const { name, label } = FILE.lesson.speakers[`leader-${team}`], leader = 자리사람(team, '리더');
    assert.ok(name.ko.endsWith(` ${leader.이름}`), name.ko);
    assert.equal(label, leader.영어);
  }
});

test('번호만 다른 강의는 은행을 얼리기 전에만 낡지 않은 것으로 본다', async () => {
  const built = await buildStoryLesson({ bank }), now = serialize(built), other = { ...built, linesVersion: '0000000000000000' };
  assert.equal(storyState(now, built, false), 'same');
  assert.equal(storyState(now, other, false), 'number');
  assert.equal(storyState(now, other, true), 'stale', '서버에 오른 은행과 번호가 다르면 새로 낸다');
  assert.equal(storyState('', built, false), 'stale');
  assert.equal(storyState(now.slice(0, 5000), built, false), 'stale', '쓰다 끊긴 강의는 오류로 멈추지 않고 다시 낸다');
  assert.equal(storyState(now.replace('밥 먹었어요?', '밥 먹었어?'), built, false), 'stale');
});

test('학생 줄과 처음 보는 대사의 글, 듣는 사람, 녹음 상한, 검수 상태는 대사 은행의 것이다', async () => {
  const byId = new Map(bank.lines.map((line) => [line.id, line]));
  const unseen = FILE.lesson.scenes[4].candidates;
  for (const item of [...studentsOf(FILE), ...unseen]) {
    const line = byId.get(item.id);
    assert.equal(item.text ?? FILE.reveals[item.id].text, line.line, item.id);
    assert.deepEqual([item.to, item.answerSec, item.reviewed], [line.to, line.answerSec, line.review.status === 'passed'], item.id);
    assert.match(item.skill, /^ko\.speaking\.[a-z-]+$/, `${item.id} 능력 이름`);
  }
  assert.ok([...studentsOf(FILE), ...unseen].every((item) => item.reviewed), '검수가 끝난 줄만 학습 기록의 근거가 된다');
  // 검수가 끝나지 않은 줄은 참이라고 적지 않는다.
  const lines = bank.lines.map((line) => (line.id === 's1e02-2' ? { ...line, review: { ...line.review, status: 'pending' } } : line));
  const built = await buildStoryLesson({ bank: { ...bank, lines } });
  assert.deepEqual(studentsOf(built).filter((item) => !item.reviewed).map((item) => item.id), ['s1e02-2']);
  // 능력을 재는 새 상황은 난도 2, 큰 소리로 읽는 오디션 인사와 배우의 한 컷은 1이다(대본의 난도).
  assert.deepEqual(unseen.map((c) => c.difficulty), [2, 2, 2, 2, 2]);
  for (const id of ['s1e02-i3', 's1e02-a3']) assert.equal(studentsOf(FILE).find((s) => s.id === id).difficulty, 1, id);
});

test('목표 줄은 문 교수에게 사과하는 줄이고, 마지막 장면에서 다시 한다', () => {
  assert.equal(FILE.lesson.goalLine, 's1e02-8');
  assert.equal(FILE.lesson.scenes[4].goal, 's1e02-8');
  assert.equal(studentsOf(FILE).find((s) => s.id === 's1e02-8').goal, true);
});

test('이 장에서 빼기로 한 것이 없고, 지난회는 커피 약속만 말한다', () => {
  const all = texts(FILE).map(([, v]) => v).join('\n');
  for (const word of ['탁구', '목소리를 저장', '엄마에게', '대본 리딩']) assert.ok(!all.includes(word), word);
  assert.match(FILE.lesson.recap.ko, /커피/);
  assert.equal(FILE.lesson.recap.ko.match(/[.!?]/g).length, 1, '한 문장');
});

test('정 실장이 고향을 읽는 줄은 나라 이름을 말하지 않고, 지원서의 고향 칸이 그 자리에 붙는다', async () => {
  const rows = storyItems(FILE.lesson).map(({ item }) => item).filter((item) => item.hometown);
  assert.deepEqual(rows.map((item) => [item.id, item.text, item.hometown.ko, item.hometown.en]), [['ep02-jung-07', '고향이… …그 역, 왜 하고 싶어요?', '고향', 'Hometown']]);
  assert.ok(FILE.lesson.scenes[2].byDream.actor.includes(rows[0]), '배우 판의 줄이다');
  assert.ok(!texts(FILE).some(([, v]) => /\{고향\}|\{hometown\}/.test(v)));
  // 대본에서 고향을 읽는 자리가 사라지면 칸 이름의 짝이 남아 멈추고, 칸이 붙지 않은 강의는 약속한 꼴이 아니다.
  const script = changed((s) => { const row = s.촬영일.find((d) => d.n === 4).꿈.판.배우.줄.find((r) => r.말.includes('{고향}')); row.말 = row.말.replace('{고향}. ', ''); row.뜻 = row.뜻.replace('{hometown}. ', ''); });
  assert.throws(() => storySource({ script }), /쓰이지 않는 몽골어 짝이 남았다: hometown/);
  const { hometown, ...rest } = EP02_MN;
  assert.ok(hometown);
  await assert.rejects(buildStoryLesson({ source: storySource({ script, mn: rest }), sounds: storySounds(script), bank, media: [] }), /고향을 보이는 줄\(hometown\)이 하나가 아니다/);
});

test('학생이 보는 글에 급 이름, 가운뎃점, 줄표, 채우지 않은 자리 키가 없다', () => {
  for (const [at, v] of texts(FILE)) {
    assert.doesNotMatch(v, /[·—–]/, at);
    assert.doesNotMatch(v, /[1-6]급|TOPIK/, at);
    assert.deepEqual((v.match(/\{[^}]*\}/g) || []).filter((key) => key !== '{이름}' && key !== '{name}'), [], at);
  }
});

test('자막이 두 화면으로 나뉘는 대사는 뜻의 문장 수도 한국어와 같다: 화면마다 그 문장의 뜻만 나온다', () => {
  const split = storyItems(FILE.lesson).map(({ item }) => item).filter((item) => item.type === 'actor' && screensOf(item).length > 1);
  assert.ok(split.some((item) => item.id === 'ep02-harin-02'));
  for (const item of split) for (const key of ['meaning', 'meaningMn']) assert.equal(sentences(item[key]).length, sentences(item.text).length, `${item.id} ${key}`);
});

test('처음 보는 대사의 상황 카드(한국어, 영어, 몽골어)에 답 낱말이 없고, 답은 모범 보기에만 있다', () => {
  for (const card of FILE.lesson.scenes[4].candidates) {
    const row = ep02.처음보는대사.find((r) => r.id === card.id);
    for (const lang of ['ko', 'en', 'mn']) for (const key of row.명세.keys) for (const word of [key.word, ...(key.alts || [])])
      assert.ok(findIn(word, card.prompt[lang]) < HIT, `「${word}」가 카드에 있다: ${card.id} ${lang}`);
    assert.ok(!JSON.stringify(FILE.lesson).includes(row.말), `${card.id}의 모범 글이 강의에 실렸다`);
  }
});

test('속말 나라는 자료와 주소를 적어 둔 곳뿐이고, 두 갈래에 겹치지 않는다', () => {
  const inner = storyItems(FILE.lesson).map(({ item }) => item).find((item) => item.view === 'inner');
  assert.deepEqual(inner.countries, { yes: [...INNER_COUNTRIES.yes], no: [...INNER_COUNTRIES.no] });
  const [, yes, no] = read('experiences/drama/qa/2화재생-20261215/속말_나라.md').split(/\n## (?:있는|없는) 나라\n/);
  for (const [list, part] of [[INNER_COUNTRIES.yes, yes], [INNER_COUNTRIES.no, no.split('\n## ')[0]]]) {
    const rows = part.split('\n').filter((line) => /^\| (?!나라|---)/.test(line)).map((line) => line.split('|').map((cell) => cell.trim()));
    assert.deepEqual(rows.map((cells) => cells[1]), [...list], '기록의 표와 차례까지 같다');
    for (const cells of rows) assert.match(cells.join(' '), /https:\/\//, `${cells[1]}의 자료 주소`);
  }
});

// ── 멈추는 자리 ──
test('능력 이름이 빠진 줄이 있으면 멈춘다', async () => {
  await assert.rejects(buildFrom(changed((s) => { delete studentRow(s, 's1e02-4').능력; })), /s1e02-4.*능력 이름\(skill\)이 없다/);
  await assert.rejects(buildFrom(changed((s) => { delete s.처음보는대사[2].능력; })), /s1e02-t3.*능력 이름\(skill\)이 없다/);
});

test('몽골어가 빠지거나, 한국어가 바뀌었거나, 짝이 남으면 멈춘다', () => {
  const pairs = Object.entries(EP02_MN);
  const without = (key) => Object.fromEntries(pairs.filter(([k]) => k !== key));
  for (const key of ['s1e02-8', 'hero', 'chat-1', 'inner.yes', 's1e02-t1.prompt']) assert.throws(() => storySource({ mn: without(key) }), new RegExp(`몽골어 짝이 없다: ${key.replace('.', '\\.')}`));
  assert.throws(() => storySource({ mn: { ...EP02_MN, hero: [EP02_MN.hero[0], ' '] } }), /몽골어 짝이 없다: hero/);
  assert.throws(() => storySource({ script: changed((s) => { studentRow(s, 's1e02-1').말 = '네, 좋아요! 언제요, 선배?'; }) }), /몽골어도 다시 옮긴다/);
  assert.throws(() => storySource({ mn: { ...EP02_MN, 'ep02-imo-02': ['없는 줄', 'Байхгүй мөр'] } }), /쓰이지 않는 몽골어 짝이 남았다: ep02-imo-02/);
});

test('대사나 판정 명세가 은행과 다르면 멈춘다', async () => {
  // 은행은 그대로 두고 대본만 바뀐 것: 검수를 통과한 글이 아닌 대사가 강의에 실리려 한다.
  const script = changed((s) => { studentRow(s, 's1e02-4').말 += ' 네?'; });
  const mn = { ...EP02_MN, 's1e02-4': [studentRow(script, 's1e02-4').말, EP02_MN['s1e02-4'][1]] };
  await assert.rejects(buildStoryLesson({ source: storySource({ script, mn }), sounds: storySounds(script), bank, media: [] }), /대사 글이 은행과 다르다: s1e02-4/);
  await assert.rejects(buildFrom(changed((s) => { studentRow(s, 's1e02-8').명세.minSyllables = 1; })), /판정 명세가 은행과 다르다: s1e02-8/);
  await assert.rejects(buildFrom(structuredClone(ep02), { bank: { ...bank, lines: bank.lines.filter((line) => line.id !== 's1e02-i2') } }), /대사 은행에 없는 줄이다: s1e02-i2/);
});

test('소리는 녹음 기록의 글이 강의와 같을 때만 주소가 붙고, 다르거나 기록이 없으면 멈춘다', async (t) => {
  const dir = tempDir(t, 'ep02-sound-');
  const [file, { source, text }] = [...storySounds()].find(([name]) => name.startsWith('ep02-jiho-'));
  const record = (말) => fs.writeFileSync(path.join(dir, 'ep02-jiho.json'), JSON.stringify({ 줄: [{ 파일: source, 말 }] }));
  const make = () => buildStoryLesson({ bank, media: [file], soundDir: dir });
  await assert.rejects(make, /녹음 기록이 없는 소리다: ep02-jiho-/);
  record(`${text} 응?`);
  await assert.rejects(make, /소리의 글이 강의와 다르다.*응\?/);
  record(text);
  assert.deepEqual(lessonMedia(await make()), [`media/${file}`], '이름이 있는 소리만 주소가 있고 나머지는 null');
});

test('모르는 줄 꼴과 정하지 않은 지문, 사람, 조각, 대본에서 달라진 글에서 멈춘다', () => {
  const scene = (s, n) => s.촬영일.find((d) => d.n === n).줄;
  const put = (n, row) => changed((s) => { scene(s, n).push(row); });
  assert.throws(() => storySource({ script: put(2, { 글: '전광판', 말: '오늘의 노래', 뜻: 'Song of the day' }) }), /모르는 대본 줄이다/);
  assert.throws(() => storySource({ script: put(3, { 지문: '갑자기 비가 내린다.' }) }), /화면에서 어떻게 보일지 정하지 않은 지문이다: 갑자기 비가 내린다/);
  const chat = put(5, { 글: '단톡방', 방: '학생회 방', 쓴사람: '하린', 말: '안녕', 뜻: 'Hi' });
  assert.throws(() => storySource({ script: chat, mn: { ...EP02_MN, 'chat-9': ['안녕', 'Сайн уу'] } }), /모르는 단톡방이다: 학생회 방/);
  assert.throws(() => storySource({ script: put(5, { 조각: '일정' }) }), /모르는 조각이다: 일정/);
  assert.throws(() => storySource({ script: put(2, { 누가: '청소부', 말: '비켜요', 뜻: 'Excuse me', 지문: '' }) }), /파일 이름을 모르는 역: 청소부/);
  const notice = scene(ep02, 3).findLastIndex((row) => row.글 === '공고');
  assert.throws(() => storySource({ script: changed((s) => { scene(s, 3).splice(notice + 1, 0, { 글: '공고', 말: '덧붙인 줄', 뜻: 'One more' }); }) }), /공고의 줄이 정한 것보다 많다/);
  assert.throws(() => storySource({ script: changed((s) => { scene(s, 5).findLast((row) => row.글 === '공고').말 += ' 축하합니다.'; }) }), /결과 공고를 나눈 글이 대본과 다르다/);
  assert.throws(() => storySource({ script: changed((s) => { s.고르기.갈래.push(s.고르기.갈래[0]); }) }), /고르기의 갈래가 둘이 아니다/);
  assert.throws(() => storySource({ script: changed((s) => { studentRow(s, 's1e02-9').명세.keys = [{ word: '조심하겠습니다' }]; }) }), /빈칸이 판정 명세의 핵심 말과 겹치지 않는다: s1e02-9/);
  const strange = structuredClone(FILE);
  strange.lesson.scenes[0].items.push({ type: 'dance', id: 'dance' });
  assert.throws(() => checkStoryLesson(strange), /모르는 줄 꼴: dance/);
});

test('구운 소리는 빠짐없이 강의가 부른다', () => {
  const { lesson, reveals } = storySource();
  const called = new Set(lessonMedia({ lesson, reveals }));
  assert.equal(recordings().length, RECORDING_COUNT);
  for (const { file } of recordings()) assert.ok(called.has(`media/${file}`), file);
});

test('화면 글에 채워지지 않는 자리 키가 남으면 멈춘다', () => {
  const next = ep02.예고.한줄;
  assert.throws(() => storySource({ script: changed((s) => { s.예고.한줄 = `${next} {이름}`; }), mn: { ...EP02_MN, 'next.line': [`${next} {이름}`, EP02_MN['next.line'][1]] } }), /자리 키가 남았다: next\.line/);
});

// ── 은행과 1화 ──
test('얼린 은행에 2화 줄이 있으면 그것을 쓰고, 번호가 줄과 다르면 멈춘다', async () => {
  const frozen = { LINES: bank.lines, LINES_HASH: linesHash(bank.lines) };
  큰견줌(await storyBank(frozen), { lines: bank.lines, version: frozen.LINES_HASH, frozen: true });
  await assert.rejects(storyBank({ ...frozen, LINES_HASH: '0000000000000000' }), /얼린 은행의 번호가 그 줄들에서 셈한 값과 다르다/);
  // 지금 얼린 은행(1화 공개판)에 2화가 아직 없어도 멈추지 않는다.
  if (!releasedBank.LINES.some((line) => line.episode === 's1e02')) assert.equal(bank.frozen, false);
  // 얼린 은행이 지금 대본보다 낡았으면 그 은행에 없는 글이 공개판에 실리지 않는다.
  const old = bank.lines.map((line) => (line.id === 's1e02-9' ? { ...line, line: `${line.line} 네.` } : line));
  await assert.rejects(buildStoryLesson({ bank: { lines: old, version: linesHash(old), frozen: true } }), /대사 글이 은행과 다르다: s1e02-9/);
});

test('2화에 탈이 나도 1화의 빌드는 그대로 돈다: 2화 원천은 --ep02일 때만 부른다', () => {
  const tool = read('tools/build-drama-world.mjs');
  assert.doesNotMatch(tool, /^import[^\n]*content-ep02/m, '맨 위에서 부르면 2화 원천의 탈이 1화 명령을 멈춘다');
  assert.match(tool, /load: \(\) => import\('\.\.\/experiences\/drama\/pilot\/_src\/content-ep02\.mjs'\)/);
  const run = (...args) => spawnSync(process.execPath, ['tools/build-drama-world.mjs', ...args], { cwd: REPO, encoding: 'utf8' });
  const first = run('--check'), second = run('--ep02', '--check');
  assert.equal(first.status, 0, first.stderr);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /verified .*world-lesson-s1e02\.json/);
  assert.notEqual(run('--ep02', '--candidate').status, 0, '모르는 인자 짝');
});

// ── 재생 사본 ──
test('재생 사본 목록은 1화와 2화가 서로의 줄을 지우지 않고 함께 쓴다', () => {
  const now = ['coach-wrap.mp3', 'ep02-old.mp3', 'senior-01.mp3'];
  assert.deepEqual(mergeRows(now, ['ep02-jiho-01.mp3', 'professor-ask-1.mp3'], isEp02Media), ['coach-wrap.mp3', 'ep02-jiho-01.mp3', 'professor-ask-1.mp3', 'senior-01.mp3']);
  assert.deepEqual(mergeRows(now, ['senior-03.mp3'], (name) => !isEp02Media(name)), ['ep02-old.mp3', 'senior-03.mp3']);
  const row = (file, sourceSha256) => ({ file, sourceSha256 });
  assert.deepEqual(changedSources([row('ep02-jiho-01.mp3', 'b'), row('ep02-jiho-02.mp3', 'c'), row('ep02-jiho-03.mp3', 'd')], [row('ep02-jiho-01.mp3', 'a'), row('ep02-jiho-02.mp3', 'c')]),
    ['ep02-jiho-01.mp3'], '사본을 만든 뒤 다시 녹음한 소리만 알린다');
  const mine = new Set([...storySounds().keys(), ...STILLS.map(stillFile), BACKDROP.file].filter(isEp02Media));
  assert.equal(mine.size, RECORDING_COUNT + 3 + STILLS.length + 1, '새 소리 70개(태오 되묻기 셋 포함), 문 교수의 되묻기 셋, 사진, 바탕');
  for (const name of MEDIA.filter(isEp02Media)) assert.ok(mine.has(name), `2화가 쓰지 않는 이름이 목록에 있다: ${name}`);
  for (const value of lessonMedia(FILE)) assert.ok(MEDIA.includes(value.slice('media/'.length)), `재생 사본 목록에 없는 주소다: ${value}`);
});

// ── 공개판 ──
const SEASON = ['진도기록.mjs', '인물표.mjs', '팀정하기.mjs'];
const PILOT = 'experiences/drama/pilot/pilot.mjs';
/** 공개본 자리에 쓴 글에서 상대 주소를 모두 찾아 없는 것을 모은다. 빌드 도구의 정규식을 빌리지 않고 따로 본다. */
function missingIn(dir) {
  const missing = [];
  for (const name of fs.readdirSync(dir, { recursive: true }).map((n) => String(n).replaceAll('\\', '/')).filter((n) => /\.(?:mjs|css)$/.test(n))) {
    const body = fs.readFileSync(path.join(dir, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    // CSS는 공개 빌드(build-world-app-public.mjs place)와 같이 data:, http(s):, # 주소를 파일로 치지 않는다(3화 쪽지 종이 결이 data: 그림이다)
    const found = name.endsWith('.css') ? body.matchAll(/url\(\s*['"]?((?!data:|https?:|#)[^'")]+)/g) : body.matchAll(/['"`](\.{1,2}\/[^'"`\s]+)['"`]/g);
    for (const [, address] of found) {
      const clean = address.split('?')[0], cut = clean.indexOf('${');
      const at = path.join(dir, path.dirname(name), cut < 0 ? clean : clean.slice(0, clean.lastIndexOf('/', cut)));
      if (!fs.existsSync(at)) missing.push(`${name} → ${address}`);
    }
  }
  return missing;
}
/** 재생기 글과 이미 싣는 모듈로 2화 부분을 임시 폴더에 쓴다. */
function stageInto(dir, { rootDir = REPO, player }) {
  const published = new Map([['drama-lines.mjs', 'aaaaaaaaaaaa'], ...['strings.mjs', 'takes.mjs', 'orbloom.mjs', 'atlas-next-play.mjs', 'kit/atlas-next.mjs'].map((n) => [`drama/${n}`, 'bbbbbbbbbbbb']), ...SEASON.map((n) => [`drama/s1/${n}`, 'cccccccccccc'])]);
  const stage = createStoryStage({ rootDir, published });
  const text = stage.place(PILOT, player);
  const write = (name, bytes) => { const to = path.join(dir, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, bytes); };
  write('drama/player.mjs', text);
  for (const file of stage.files()) write(file.path, file.bytes);
  return { text, files: stage.files(), write };
}

test('공개판: 재생기와 지원서 조각이 부르는 파일만 실리고, 쓴 폴더에 없는 주소가 하나도 없다', async (t) => {
  const dir = tempDir(t, 'ep02-public-');
  // 실제 재생기에서 2화 파일을 부르는 줄만 본다(1화의 나머지 주소는 공개 빌드가 따로 바꾼다). 지원서 조각은 2화가 반드시 여는 것이라 늘 함께 본다.
  const player = read(PILOT).split('\n').filter((line) => /['"`](?:\.\/story|\.\.\/s1)\//.test(line) && !/^\s*(?:\/\/|\*)/.test(line));
  const { text, files, write } = stageInto(dir, { player: [...player, "export const apply = () => import('../s1/화면조각/지원서.mjs');"].join('\n') });
  for (const name of SEASON) write(`drama/s1/${name}`, fs.readFileSync(path.join(REPO, 'experiences/drama/s1', name)));
  for (const name of ['strings.mjs', 'takes.mjs', 'orbloom.mjs', 'atlas-next-play.mjs', 'kit/atlas-next.mjs']) write(`drama/${name}`, '');
  write('drama-lines.mjs', '');
  assert.deepEqual(missingIn(dir), []);
  assert.match(text, /import\('\.\/s1\/화면조각\/지원서\.mjs\?v=[0-9a-f]{12}'\)/, '형제 폴더의 주소를 공개본 자리로 바꾸고 꼬리표를 단다');
  const names = files.map((file) => file.path);
  for (const name of names) assert.doesNotMatch(name, /시험쪽|본보기기록|fake-host|recordings|content|\.test\./, '싣지 않기로 한 파일');
  for (const name of ['방.mjs', '통화.mjs', '멤버색.mjs', '조각.mjs']) assert.ok(!names.includes(`drama/s1/화면조각/${name}`), `재생기가 열지 않는 조각: ${name}`);   // 일정.mjs는 8화 끝의 보상이 연다
  // 지원서 조각이 실행 중에 고르는 얼굴과 틀이 실제로 실렸다.
  for (const address of applyPictures()) assert.ok(names.includes(path.posix.join('drama/s1/화면조각', address)), address);
  assert.equal(applyPictures().length, 10);
  // 쓴 파일을 그대로 불러 본다. 부르는 모듈 가운데 하나라도 주소가 틀리면 여기서 던진다.
  assert.equal(typeof await import(pathToFileURL(path.join(dir, 'drama/s1/화면조각/지원서.mjs')).href), 'object');
});

/** 작은 저장소 하나를 임시 폴더에 짓는다. */
function smallRepo(t, files) {
  const root = tempDir(t, 'ep02-repo-');
  for (const [name, body] of Object.entries(files)) { const to = path.join(root, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, body); }
  return root;
}
const STORY = 'experiences/drama/pilot/story/';
const player = "const story = await import('./story/screen.mjs');";

test('공개판: 안쪽 파일이 바뀌면 그것을 부르는 파일의 꼬리표까지 모두 달라진다', (t) => {
  const make = (color) => {
    const rootDir = smallRepo(t, {
      [`${STORY}screen.mjs`]: "// import './지운파일.mjs';\nimport { draw } from './views.mjs';\nimport { STR } from '../strings.mjs';\nimport { 적기 } from '../../s1/진도기록.mjs';\nexport const css = new URL('./story.css', import.meta.url).href;\n",
      [`${STORY}views.mjs`]: 'export const draw = 1;\n', [`${STORY}story.css`]: `.a{color:${color};background:url('./결.webp')}\n`, [`${STORY}결.webp`]: 'x',
      [`${STORY}fake-host.mjs`]: '', [`${STORY}views.test.mjs`]: '',
    });
    const dir = tempDir(t, 'ep02-out-');
    return stageInto(dir, { rootDir, player });
  };
  const one = make('red'), again = make('red'), two = make('blue');
  assert.equal(one.text, again.text, '같은 글이면 같은 꼬리표');
  assert.notEqual(one.text, two.text, '스타일만 바뀌어도 재생기가 부르는 주소가 달라진다');
  assert.deepEqual(one.files.map((f) => f.path).sort(), ['drama/story/screen.mjs', 'drama/story/story.css', 'drama/story/views.mjs', 'drama/story/결.webp'], '부르지 않은 시험과 가짜 통로는 실리지 않고, 주석은 부른 것이 아니다');
  assert.match(one.files.find((f) => f.path.endsWith('.css')).bytes.toString('utf8'), /url\('\.\/결\.webp\?v=[0-9a-f]{12}'\)/);
  const screen = one.files.find((f) => f.path.endsWith('screen.mjs')).bytes.toString('utf8');
  assert.match(screen, /from '\.\.\/strings\.mjs\?v=bbbbbbbbbbbb'/, '이미 싣는 모듈은 재생기와 같은 꼬리표로 불러 두 벌이 뜨지 않는다');
  assert.match(screen, /from '\.\.\/s1\/진도기록\.mjs\?v=cccccccccccc'/);
});

test('공개판: 틀 문서가 2화 스타일을 바로 부르면 그 파일도 싣고 주소에 꼬리표를 단다', (t) => {
  const stage = createStoryStage({ rootDir: smallRepo(t, { [`${STORY}story.css`]: '.a{}' }) });
  const page = stage.placePage('experiences/drama/pilot/index.html', '<link rel="stylesheet" href="pilot.css"><link rel="stylesheet" href="story/story.css">');
  assert.match(page, /href="pilot\.css"><link rel="stylesheet" href="\.\/story\/story\.css\?v=[0-9a-f]{12}">/);
  assert.deepEqual(stage.files().map((f) => f.path), ['drama/story/story.css']);
});

test('공개판: 없는 파일, 싣지 않을 파일, 알아볼 수 없는 꼴의 주소, 서로 부르는 고리에서 멈춘다', (t) => {
  const stop = (screen, why, more = {}) => {
    const rootDir = smallRepo(t, { [`${STORY}screen.mjs`]: screen, ...more });
    assert.throws(() => createStoryStage({ rootDir }).place(PILOT, player), why);
  };
  stop("import './views.mjs';", /file missing: experiences\/drama\/pilot\/story\/views\.mjs/);
  stop("import './fake-host.mjs';", /must not publish .*fake-host/, { [`${STORY}fake-host.mjs`]: '' });
  stop("import './recordings-ep02.mjs';", /must not publish .*recordings-ep02/, { [`${STORY}recordings-ep02.mjs`]: '' });
  stop("import script from '../../s1/ep02.mjs';", /must not publish .*s1\/ep02\.mjs/, { 'experiences/drama/s1/ep02.mjs': '' });
  stop("const css = './story.css';", /must be import, import\(\) or new URL/, { [`${STORY}story.css`]: '' });
  stop("import './views.mjs';", /call each other/, { [`${STORY}views.mjs`]: "import './screen.mjs';" });
  stop('export const face = (p) => new URL(`./얼굴/${p}.webp`, import.meta.url);', /file missing: .*얼굴/);
});

test('공개 빌드는 2화 강의와 시즌 저장 모듈을 싣고, 강의에 적힌 소리와 사진이 공개본에 있는지 본다', () => {
  const tool = read('tools/build-world-app-public.mjs');
  assert.match(tool, /for\(const name of \['pilot\.css'[^\]]*'world-lesson\.json',\.\.\.열린화\.map\(ep=>`world-lesson-\$\{ep\}\.json`\)\]\)copyFile/);
  assert.ok(열린화.includes('s1e02'));
  // life-progress.mjs가 season1-store.mjs를 정적으로 부른다. 빠지면 공개판에서 앱이 통째로 뜨지 않는다.
  assert.match(tool, /for\(const name of \['world-bootstrap\.js'[^\]]*'season1-store\.mjs','season1-host\.mjs'[^\]]*\]\)copyFile/);
  assert.match(tool, /for\(const value of lessonMedia\(JSON\.parse\([^\n]*checkReference\('drama\/index\.html',value\)/);
  assert.match(tool, /for\(const value of applyPictures\(\)\)checkReference\(applyPiece,value\)/);
});
