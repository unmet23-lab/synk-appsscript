// 「나의 서울 드라마」 8화 강의(2026-12-20, 장 docs/오리진/판/261220-LIFE-seoul-drama-ep6-8-play.md).
// 대본(experiences/drama/s1/ep08.mjs) → 강의(experiences/drama/pilot/world-lesson-s1e08.json)의 길을 본다.
// 8화에서 처음 나오는 꼴(가족 이야기 넘어가기, 엄마에게 하는 말, 들은 말로 갈리는 인터뷰, 뜻이 없는 무대 인사, 이어져 있던 통화, 내 객석, 문마다의 보상, 되감기, 쿠키)을 강의가 대본대로 싣는지가 중심이다.
// 화면의 움직임은 재생기 시험(pilot/story/story-ep08.browser.test.mjs)이, 대본의 품질은 tests/drama-s1-ep02-08.test.mjs가 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ep08 from '../experiences/drama/s1/ep08.mjs';
import { EP08_MN } from '../experiences/drama/pilot/content-ep08-mn.mjs';
import { storySounds, storySource } from '../experiences/drama/pilot/_src/content-ep08.mjs';
import { checkStoryLesson, storyItems } from '../experiences/drama/pilot/story/lesson-shape.mjs';
import { branchOf, familyOff, itemFor, myLines, offBranch, OWN_LINES, screensOf, sentences, spokenLines } from '../experiences/drama/pilot/story/flow.mjs';
import { recordings } from '../experiences/drama/pilot/_src/recordings-ep08.mjs';
import releasedBank from '../experiences/drama/pilot/releases/drama-judge-8/world-drama-lines.cjs';
import { buildStoryLesson, storyBank, STORY_DESTINATION_EP08 } from '../tools/build-drama-world.mjs';
import { lessonMedia } from '../tools/build-world-app-public.mjs';
import { findIn, HIT } from '../tools/lib/드라마판정.mjs';

const FILE = fs.existsSync(STORY_DESTINATION_EP08) ? JSON.parse(fs.readFileSync(STORY_DESTINATION_EP08, 'utf8')) : null;
const bank = await storyBank(releasedBank, 's1e08');
const lines = new Map(bank.lines.map((line) => [line.id, line]));
const allItems = (file) => storyItems(file.lesson).map(({ item }) => item);
const byId = (id) => allItems(FILE).find((item) => item.id === id);
const studentsOf = (file) => allItems(file).filter((item) => item.type === 'student');
const changed = (edit) => { const script = structuredClone(ep08); edit(script); return script; };
const buildFrom = (script, more = {}) => buildStoryLesson({ ep: 's1e08', bank, source: storySource({ script }), sounds: storySounds(script), media: [], ...more });
const ids = (items) => items.map((x) => x.id);
function texts(value, at = '', out = []) {
  if (typeof value === 'string') out.push([at, value]);
  else if (value && typeof value === 'object') for (const [key, v] of Object.entries(value)) texts(v, at ? `${at}.${key}` : key, out);
  return out;
}

// ── 강의 ──
test('커밋된 8화 강의는 대본에서 다시 낸 것과 같고 약속한 꼴이다', async () => {
  assert.ok(FILE, '강의가 없다. node tools/build-drama-world.mjs --ep08');
  const built = await buildStoryLesson({ ep: 's1e08', bank });
  const same = bank.frozen ? FILE : { ...FILE, linesVersion: built.linesVersion };
  assert.deepEqual(same, built, '낡았다. node tools/build-drama-world.mjs --ep08');
  const count = checkStoryLesson(FILE);
  assert.deepEqual([count.scenes, count.students, count.actors], [9, 23, 67]);
  assert.deepEqual(count.soundsMissing, [], '빠진 소리');
  assert.deepEqual(FILE.lesson.scenes.map((s) => s.title.ko), ['국제처', '철거 유예', '발표', '출연자 입구와 인터뷰', '한 번에', '맨 앞 가운데 자리', '무대 인사, 통역 없이', '같이 먹자', '한 번 더']);
  assert.deepEqual([FILE.ep, FILE.lesson.id, FILE.lesson.tag, FILE.lesson.kicker, FILE.lesson.title.ko, FILE.lesson.next], ['s1e08', 's1e08', 'EP.08', 'Episode 08', '몇 시?', null]);
});

test('이야기가 장의 차례대로 흐르고, 장면마다 어디서 누가 무엇을 하는지 여는 한 줄로 시작한다', () => {
  assert.deepEqual(FILE.lesson.scenes.slice(0, 8).map((s) => ids(s.items)), [
    ['setup-1', 'ep08-office-01', 's1e08-1', 'ep08-office-02', 's1e08-2', 'ep08-office-03', 's1e08-3', 'ep08-office-04', 'ep08-office-05', 'nod', 'read-mark', 'mark', 'two-weeks', 'note-mom-1', 'ticket', 'seat-map'],
    ['setup-2', 'board', 's1e08-4', 'no-word', 'take-down', 'inside', 'ep08-chair-01', 'pour'],
    ['setup-3', 'mother', 'finish-talk', 'ep08-professor-02', 'laugh'],
    ['setup-4', 'ep08-junior-01', 'wristband', 'ep08-senior-01', 'wave', 'booth', 'ep08-host-01', 'ep08-host-03', 's1e08-i1', 'ep08-host-07', 's1e08-i2', 'ep08-host-08', 'sheet', 'red-off'],
    ['setup-5', 'ep08-jung-01', 's1e08-i3', 's1e08-a3', 's1e08-once', 'ep08-jung-02'],
    ['setup-6', 'note-mom-2', 'no-answer', 'ep08-harin-01', 'choice', 's1e08-7', 'video-call', 'ep08-harin-05', 'front-row', 'ep08-jiho-01', 's1e08-8', 'ep08-jiho-02', 'ep08-harin-06', 'cover', 'curtain', 'ep08-other-01', 'hand-over', 'ep08-leader-01', 'ep08-partner-01', 'hands', 'ep08-harin-07'],
    ['setup-7', 'music', 'four', 'song-ends', 'lineup-idol', 'ep08-leader-02', 's1e08-hello-team', 'cheer-team', 'ep08-leader-03', 'ep08-visual-01', 'ep08-partner-02', 'ep08-maknae-01', 'ep08-leader-04', 's1e08-i4', 'ask-seoul', 's1e08-i5', 'ep08-leader-05', 'ep08-leader-06', 's1e08-i6', 'ep08-maknae-02', 'ep08-leader-07', 's1e08-i7', 'ep08-audience-03', 'cheer-team-again', 'curtain-falls-idol', 'lineup-actor', 'greet-actor', 's1e08-hello-cast', 'ep08-leader-08', 'ep08-visual-02', 'ep08-partner-03', 'ep08-maknae-03', 'ep08-leader-09', 's1e08-a4', 'ask-seoul-actor', 's1e08-a7', 'ep08-leader-10', 'ep08-leader-11', 's1e08-a5', 'ep08-leader-12', 'ep08-audience-04', 's1e08-a6', 'curtain-falls-actor', 'ep08-stage-01', 'stairs', 'call', 'applause', 'ep08-mom-01'],
    ['setup-8', 's1e08-to-mom', 'ep08-mom-02', 'footsteps', 'ep08-maknae-04', 'ep08-visual-03', 'ep08-leader-13', 'ep08-leader-14', 'bow', 'cafeteria', 'ep08-imo-01', 'mom-asks', 's1e08-9', 'ep08-mom-03', 'table', 'ep08-imo-02', 'eat-together', 'ep08-imo-03', 'pass-on', 'ep08-mom-04', 'spoons', 'door-note', 'postit', 'drawer', 'group-photo', 'room-hands', 'room-shaking', 'room-meal', 's1e08-text-thanks', 'next-morning', 'room-lunch', 'note-mom-3'],
  ]);
  for (const scene of FILE.lesson.scenes.slice(0, 8)) {
    assert.deepEqual([scene.items[0].type, scene.items[0].setup], ['stage', true], `장면 ${scene.n}`);
    assert.ok(!scene.items.slice(1).some((x) => x.setup), `장면 ${scene.n}: 여는 줄은 하나다`);
  }
  assert.deepEqual(FILE.lesson.parts.map((part) => [part.from, part.title.ko]), [[8, '같이 먹자']]);
});

test('학생 줄과 후보, 처음 보는 대사의 글과 듣는 사람과 녹음 상한과 검수 상태는 대사 은행의 것이다', () => {
  const unseen = FILE.lesson.scenes[8].candidates;
  assert.equal(unseen.length, 6);
  const own = ['s1e08-i5', 's1e08-a7'].map(byId);
  for (const x of own) assert.deepEqual([x.slot, x.candidates.map((c) => c.id)], ['ownLine', [x.id, `${x.id}-c2`, `${x.id}-c3`]]);
  assert.equal(OWN_LINES.length, 3);
  for (const item of [...studentsOf(FILE), ...own.flatMap((x) => x.candidates.slice(1).map((c) => ({ to: x.to, ...c }))), ...unseen]) {
    const line = lines.get(item.id);
    assert.ok(line, `은행에 없다: ${item.id}`);
    assert.equal(item.text ?? FILE.reveals[item.id].text, line.line, item.id);
    assert.deepEqual([item.to, item.answerSec, item.reviewed], [line.to, line.answerSec, true], item.id);
  }
  assert.deepEqual([FILE.lesson.goalLine, FILE.lesson.scenes[8].goal], ['s1e08-1', 's1e08-1']);
});

// ── 8화에서 처음 나오는 꼴 ──
const sara = { name: '사라', nameEn: 'SARA', from: '몽골' };
const at = (more = {}) => ({ dream: 'idol', team: 'rivet', student: sara, picked: {}, chosen: {}, heard: {}, family: true, passed: new Set(), bridge: undefined, cell: 'rivet-unni', ...more });

test('가족 이야기를 넘어가면 가족 줄은 판정하는 줄에서 빠지고, 이야기에서는 사라지지 않는다', () => {
  assert.ok(FILE.lesson.family.notice.ko && FILE.lesson.family.notice.en && FILE.lesson.family.notice.mn);
  const said = (where) => spokenLines(FILE.lesson, where).filter((x) => x.type === 'student').map((x) => x.id);
  const see = said(at({ chosen: { mother: 'how' } })), pass = said(at({ chosen: { mother: 'how' }, family: false }));
  assert.deepEqual(see.filter((id) => !pass.includes(id)), ['s1e08-5', 's1e08-8', 's1e08-9']);
  // 판정만 빠진다. 줄은 그대로 있어 글로 서고 눌러 넘긴다
  for (const id of ['s1e08-8', 's1e08-9']) { const item = itemFor(byId(id), at({ family: false })); assert.ok(!item.skip && item.text, id); assert.ok(familyOff(item, at({ family: false })), id); }
  // 줄 하나만 말하지 않고 넘기면 그 줄만 빠진다
  assert.deepEqual(see.filter((id) => !said(at({ chosen: { mother: 'how' }, passed: new Set(['s1e08-9']) })).includes(id)), ['s1e08-9']);
  // 앞에서 이미 말한 줄은 뒤에서 넘어가기로 바꿔도 내 줄이다
  const mine = myLines(FILE.lesson, at({ chosen: { mother: 'how' }, family: false }), (id) => id === 's1e08-5').map((x) => x.id);
  assert.ok(mine.includes('s1e08-5') && !mine.includes('s1e08-9'));
  // 엄마의 목소리는 모두 가족 줄이고, 처음 보는 대사 하나도 가족을 말한다
  for (const item of allItems(FILE).filter((x) => x.speaker === 'mom')) assert.equal(item.family, true, item.id);
  assert.deepEqual(FILE.lesson.scenes[8].candidates.filter((c) => c.family).map((c) => c.id), ['s1e08-t3']);
});

test('엄마에게 하는 말은 소리 내어 하되 누구에게도 판정하지 않는다', () => {
  const line = byId('s1e08-to-mom');
  assert.deepEqual([line.type, line.aloud, line.family, line.text], ['self', true, true, '아니. 엄마는 밥 먹었어?']);
  assert.ok(!lines.has(line.id), '대사 은행에 없는 줄이다');
  assert.equal(byId('s1e08-9').reaskBy, 'mom');
  assert.ok(FILE.lesson.reasks.mom.every((r) => r.own.ko && r.own.en && r.own.mn && !r.audio), '엄마는 우리말로 되묻는다');
});

test('인터뷰는 들은 말로 갈리고, 「혼자 했어요」로 가면 이름을 묻는 줄이 건너뛰어진다', () => {
  const i1 = byId('s1e08-i1'), four = FILE.lesson.scenes[3].items;
  assert.equal(branchOf(i1, i1.text), 'sure');
  assert.equal(branchOf(i1, '네 혼자 했어요'), 'unsure');
  assert.equal(branchOf(i1, ''), 'sure', '글로 확인하지 못한 말은 대본대로 간다');
  assert.deepEqual(i1.branch.options.map((o) => [o.id, o.items.map((x) => x.type)]), [['friend', ['self']], ['alone', ['self', 'actor']]]);
  const left = (is) => four.map((x) => itemFor(x, at({ chosen: { 's1e08-i1': is } }))).filter((x) => !x.skip).map((x) => x.id);
  assert.deepEqual(left('friend').filter((id) => !left('alone').includes(id)), ['ep08-host-07', 's1e08-i2', 'ep08-host-08', 'sheet']);
});

test('무대 인사 장면에는 뜻이 없고, 막이 내린 뒤의 두 줄부터 뜻이 돌아온다', () => {
  assert.deepEqual(FILE.lesson.scenes.filter((s) => s.noMeaning).map((s) => s.n), [7]);
  const items = FILE.lesson.scenes[6].items;
  assert.deepEqual(items.filter((x) => x.gloss).map((x) => x.id), ['ep08-stage-01', 'ep08-mom-01']);
  for (const dream of ['idol', 'actor']) {
    const on = items.map((x) => itemFor(x, at({ dream }))).filter((x) => !x.skip), last = on.findLastIndex((x) => x.type === 'student');
    assert.ok(on.slice(0, last).every((x) => !x.gloss), `${dream}: 무대 위에서는 뜻이 없다`);
    const own = on.find((x) => x.slot === 'ownLine');
    assert.equal(own?.id, dream === 'idol' ? 's1e08-i5' : 's1e08-a7');
  }
  const call = byId('call');
  assert.deepEqual([call.view, call.from, call.lines, call.clock], ['call', 47, undefined, '19:41']);
});

test('끝 화면 뒤에는 내 객석, 문마다의 보상, 되감기, 엄마의 「도착.」이 차례로 온다', () => {
  const after = FILE.lesson.scenes[8].after;
  assert.deepEqual(after.map((x) => x.view), ['seats', 'reward', 'recap', 'chat']);
  const [seats, , recap, cookie] = after;
  for (const hall of Object.values(seats.halls)) assert.deepEqual([hall.seats.length, hall.reserved.length], [seats.total, 3]);
  assert.deepEqual(recap.frames.map((f) => f.ep), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(recap.frames.filter((f) => f.voice).map((f) => f.ep), [1, 3, 4, 5, 6, 7]);
  assert.ok(!JSON.stringify(recap).includes('"student"'), '학생의 녹음은 쓰지 않는다');
  assert.deepEqual([cookie.messages.map((m) => [m.from, m.text]), cookie.clock], [[['mom', '도착.']], '13:05']);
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
      // 팀 이름만 외치는 줄은 어느 언어에서나 로마자다
      if (/[가-힣]/.test(value.text.replace(/리벳|녹틴/gu, ''))) assert.match(value.meaningMn, /[А-Яа-яӨөҮүЁё]/u, `${at}: 몽골어 뜻 「${value.meaningMn}」`);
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
  for (const card of FILE.lesson.scenes[8].candidates) {
    const row = ep08.처음보는대사.find((r) => r.id === card.id);
    assert.ok(row.명세.keys.length >= 1, card.id);
    // 핵심 말은 비슷하게 들리는 말도 없어야 하고, 받아 주는 다른 말은 그대로 적혀 있지만 않으면 된다(「둘이」는 「우리」로 들릴 수 있어도 답이 아니다)
    for (const lang of ['ko', 'en', 'mn']) for (const key of row.명세.keys) {
      assert.ok(findIn(key.word, card.prompt[lang]) < HIT, `「${key.word}」가 카드에 있다: ${card.id} ${lang}`);
      for (const word of key.alts || []) assert.ok(!card.prompt[lang].includes(word), `「${word}」가 카드에 있다: ${card.id} ${lang}`);
    }
    assert.ok(!JSON.stringify(FILE.lesson).includes(row.말), `${card.id}의 모범 글이 강의에 실렸다`);
  }
});

test('끝 카드의 줄마다 뜻과 듣는 사람이 있고, 마지막 화라 다음 화가 없다', () => {
  assert.ok(FILE.lesson.card.lines.length >= 4);
  for (const line of FILE.lesson.card.lines) assert.ok(line.text && line.meaning && line.meaningMn && line.to.ko, line.text);
  assert.equal(FILE.lesson.next, null);
});

// ── 멈추는 자리 ──
test('몽골어가 빠지거나, 짝이 남으면 멈춘다', () => {
  const without = (key) => Object.fromEntries(Object.entries(EP08_MN).filter(([k]) => k !== key));
  for (const key of ['hero', 'setup-6', 'family.notice']) assert.throws(() => storySource({ mn: without(key) }), new RegExp(`몽골어 짝이 없다: ${key}`));
  assert.throws(() => storySource({ mn: { ...EP08_MN, 'ep08-jung-99': ['없는 줄', 'Байхгүй мөр'] } }), /쓰이지 않는 몽골어 짝이 남았다: ep08-jung-99/);
});

test('대사가 은행과 다르거나, 은행에 줄이 없으면 멈춘다', async () => {
  for (const id of ['s1e08-2', 's1e08-a4', 's1e08-t3']) await assert.rejects(buildFrom(structuredClone(ep08), { bank: { ...bank, lines: bank.lines.filter((line) => line.id !== id) } }), new RegExp(`대사 은행에 없는 줄이다: ${id}`));
  const moved = bank.lines.map((line) => (line.id === 's1e08-9' ? { ...line, line: '밥 먹었대.' } : line));
  await assert.rejects(buildFrom(structuredClone(ep08), { bank: { ...bank, lines: moved } }), /대사 글이 은행과 다르다: s1e08-9/);
});

test('강의의 꼴이 어긋나면 멈춘다', () => {
  const bad = (edit, why) => { const file = structuredClone(FILE); edit((id) => storyItems(file.lesson).map(({ item }) => item).find((x) => x.id === id), file.lesson); assert.throws(() => checkStoryLesson(file), why); };
  bad((find) => { find('call').from = 0; }, /이어지는 통화의 시작/);
  bad((find) => { find('call').clock = '7시'; }, /휴대폰의 시각/);
  bad((find) => { find('s1e08-i1').branch.any = []; }, /찾을 말/);
  bad((find) => { find('s1e08-i2').unless.of = 's1e08-none'; }, /unless|갈림|앞/);
  bad((_, lesson) => { delete lesson.family; }, /가족/);
  bad((_, lesson) => { lesson.scenes[8].after[0].halls.idol.seats.pop(); }, /자리|객석/);
  bad((_, lesson) => { lesson.scenes[8].after.reverse(); }, /after|차례|쿠키/);
});

test('이어 하기로 갈래를 잊은 창에서는 더 나중에 말한 갈래만 이번 것으로 본다', () => {
  const off = (history, id, more = {}) => offBranch(FILE.lesson, at(more), Object.fromEntries(Object.entries(history).map(([k, t]) => [k, [{ at: t, choice: 'note-missing' }]])), id);
  // 앞 판에서 「친구가 도와줬어요」로 2번을 말하고, 이번에는 「혼자 했어요」로 지나갔다(1번만 새로 말했다)
  assert.equal(off({ 's1e08-i1': 20, 's1e08-i2': 11 }, 's1e08-i2'), true);
  assert.equal(off({ 's1e08-i1': 20, 's1e08-i2': 21 }, 's1e08-i2'), false);
  assert.equal(off({ 's1e08-i1': 20, 's1e08-i2': 11 }, 's1e08-i2', { chosen: { 's1e08-i1': 'friend' } }), false);
  // 고르기의 두 갈래
  const [front, meal] = ['s1e08-6', 's1e08-6-bap'];
  assert.equal(off({ [front]: 30, [meal]: 5 }, meal), true);
  assert.equal(off({ [front]: 30, [meal]: 5 }, front), false);
  assert.equal(off({ [meal]: 5 }, meal), false);
  assert.equal(off({ [front]: 30, [meal]: 5 }, 's1e08-4'), false);
  // 어느 판을 말했는지가 물음의 답이 되는 네 줄은 학습 기록에 남기지 않는다
  assert.deepEqual(ids(studentsOf(FILE).filter((x) => x.unrecorded)), ['s1e08-5', 's1e08-6', 's1e08-5-bap', 's1e08-6-bap']);
});

test('구울 소리는 빠짐없이 강의가 부른다', () => {
  const { lesson, reveals } = storySource();
  const called = new Set(lessonMedia({ lesson, reveals }));
  for (const { file } of recordings()) assert.ok(called.has(`media/${file}`), file);
});
