// SYNK LEVEL(옛 나의 서울 드라마) 4화 강의(2026-12-19, 장 docs/오리진/판/261219-LIFE-seoul-drama-ep4-5-play.md).
// 대본(experiences/drama/s1/ep04.mjs) → 강의(experiences/drama/pilot/world-lesson-s1e04.json) → 공개판에 싣는 파일까지의 길을 본다.
// 여러 화가 함께 쓰는 공개판 싣기와 재생 사본 합치기는 drama-world-ep02.test.mjs가 보고, 여기서는 4화의 것만 본다(3화 시험과 같은 나눔).
// 화면의 움직임은 재생기 시험이, 대본의 품질은 tests/drama-s1-ep02-08.test.mjs가 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { 큰견줌 } from './lib/큰견줌.cjs';
import { 열린화 } from '../experiences/synk-world-app/season1-store.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ep04 from '../experiences/drama/s1/ep04.mjs';
import { 자리사람, 팀값 } from '../experiences/drama/s1/인물표.mjs';
import { EP04_MN } from '../experiences/drama/pilot/content-ep04-mn.mjs';
import { BACKDROP, REUSED_SOUNDS, STILLS, stillFile, storySounds, storySource } from '../experiences/drama/pilot/_src/content-ep04.mjs';
import { checkStoryLesson, storyItems } from '../experiences/drama/pilot/story/lesson-shape.mjs';
import { screensOf, sentences, stillAt } from '../experiences/drama/pilot/story/flow.mjs';
import { RECORDING_COUNT, recordings } from '../experiences/drama/pilot/story/recordings-ep04.mjs';
import releasedBank from '../experiences/drama/pilot/releases/drama-judge-8/world-drama-lines.cjs';
import { buildStoryLesson, storyBank, STORY_DESTINATION_EP04 } from '../tools/build-drama-world.mjs';
import { linesHash } from '../tools/build-world-speaking-talk.mjs';
import { isEp02Media, isEp03Media, isEp04Media, isEp05Media, mergeRows } from '../tools/build-drama-pilot-assets.mjs';
import { createStoryStage, lessonMedia } from '../tools/build-world-app-public.mjs';
import { findIn, HIT, judgeLine } from '../tools/lib/드라마판정.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');
const FILE = JSON.parse(fs.readFileSync(STORY_DESTINATION_EP04, 'utf8'));
const MEDIA = JSON.parse(read('experiences/drama/pilot/media-list.json'));
const bank = await storyBank(releasedBank, 's1e04');

const scene = (script, n) => script.촬영일.find((d) => d.n === n);
/** 화면에 보이는 대본 줄: 보통 촬영일은 줄 목록, 꿈 장면은 두 문이 같은 판(판.공통)의 줄이다(story/recordings-ep04.mjs의 shownLines). */
const rowsOf = (script) => script.촬영일.flatMap((d) => (d.꿈 ? d.꿈.판.공통.줄 : (d.줄 ?? [])));
const studentRow = (script, id) => rowsOf(script).find((row) => row.id === id);
/** 대본을 조금 바꾼 사본. 대본 파일은 고치지 않는다. */
const changed = (edit) => { const script = structuredClone(ep04); edit(script); return script; };
const build = (more = {}) => buildStoryLesson({ ep: 's1e04', bank, ...more });
const buildFrom = (script, more = {}) => build({ source: storySource({ script }), sounds: storySounds(script), media: [], ...more });
const itemsOf = (file) => storyItems(file.lesson).map(({ item }) => item);
const studentsOf = (file) => itemsOf(file).filter((item) => item.type === 'student');
const byId = (file, id) => itemsOf(file).find((item) => item.id === id);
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
test('커밋된 4화 강의는 대본에서 다시 낸 것과 같고 약속한 꼴이다', async () => {
  const built = await build();
  // 은행의 번호는 여덟 화 대본 전체로 셈한다. 은행을 얼리기 전에는 다른 화의 대본이 바뀌어도 달라지므로 번호는 빼고 견준다.
  const same = bank.frozen ? FILE : { ...FILE, linesVersion: built.linesVersion };
  assert.deepEqual(same, built, '낡았다. node tools/build-drama-world.mjs --ep04');
  const count = checkStoryLesson(FILE);
  assert.deepEqual([count.scenes, count.students, count.actors], [6, 9, 32]);
  assert.deepEqual(FILE.lesson.scenes.map((s) => s.title.ko), ['열', '병원', '2차 오디션', '밤 연습실과 3시 14분', '만두와 명단', '한 번 더']);
  assert.deepEqual(FILE.lesson.scenes.map((s) => s.kind), ['story', 'story', 'story', 'story', 'story', 'review']);
  assert.deepEqual([FILE.ep, FILE.lesson.id, FILE.lesson.tag, FILE.lesson.kicker, FILE.lesson.title.ko], ['s1e04', 's1e04', 'EP.04', 'Episode 04', '아픈 날']);
  // 팀마다 갈리는 넷(리더, 비주얼, 막내, 상대역)은 인물표의 그 자리 사람이다
  for (const team of 팀값) for (const [head, seat] of [['leader', '리더'], ['visual', '비주얼'], ['maknae', '막내'], ['partner', '상대역']]) {
    const { name, label } = FILE.lesson.speakers[`${head}-${team}`], person = 자리사람(team, seat);
    assert.ok(name.ko.endsWith(` ${person.이름}`), name.ko);
    assert.equal(label, person.영어);
  }
});

test('이야기가 장의 차례대로 흐른다', () => {
  assert.deepEqual(FILE.lesson.scenes.slice(0, 5).map((s) => s.items.map((x) => x.id)), [
    ['fever', 'call', 'ep04-mom-01', 's1e04-ate', 'door', 'note-board', 'reply', 'chat-1', 'chat-2', 'dm-senior'],
    ['ep04-doctor-01', 's1e04-1', 'ep04-doctor-02', 's1e04-2', 'ep04-senior-01', 's1e04-3', 'ep04-senior-02', 'pharmacy', 'ep04-pharmacist-01', 'inner-medicine', 's1e04-4', 'ep04-pharmacist-02', 'pen'],
    ['reading-room', 'ep04-jung-01', 'interpreter', 'ep04-jung-04', 'ep04-jung-05', 'far-end', 'ep04-partner-01', 'ep04-jung-06', 'harin-in', 'ep04-harin-01', 's1e04-a1', 'ep04-harin-02', 's1e04-a2', 's1e04-wait', 'ep04-harin-03', 'margin-315'],
    ['night', 'glass', 'ep04-visual-01', 'ep04-maknae-01', 'ep04-leader-01', 'door-peek', 'ep04-maknae-02', 'gone', 'harin-sits', 'ep04-harin-04', 'scribble', 's1e04-5', 'ep04-harin-05', 'script-open', 'script-page', 'next-day', 'ep04-harin-06', 'in-role', 'ep04-harin-07', 's1e04-a3', 'ep04-harin-08'],
    ['library', 'ep04-chair-01', 'ep04-chair-02', 's1e04-okay', 'ep04-chair-03', 'no-dumplings', 'next-time', 'ep04-chair-04', 's1e04-6', 'ep04-chair-05', 'two-plates', 'list-walk', 'list', 'ep04-jung-07', 'chin'],
  ]);
  // 옆방 쪽지의 답과 통역 고르기는 갈래마다 한 줄로 끝나 같은 자리로 모인다
  assert.deepEqual(byId(FILE, 'reply').options.map((o) => o.items.map((x) => x.id)), [['reply-thanks'], ['reply-yogurt']]);
  assert.deepEqual(byId(FILE, 'interpreter').options.map((o) => [o.id, o.items.map((x) => x.id)]), [['own', ['ep04-jung-02']], ['call', ['ep04-jung-03']]]);
});

test('4화의 새 꼴: 엄마의 우리말 통화, 선배의 문자, 속말, 하린의 대본 여백, 유리벽 너머 팀, 해 보는 30초', () => {
  const call = byId(FILE, 'call');
  assert.deepEqual([call.view, call.caller.ko, call.lines.length], ['call', '엄마', 3]);
  assert.ok(!/\.mp3|"audio"/.test(JSON.stringify(call)), '우리말 통화는 소리 없이 글로만 보인다');
  const mom = byId(FILE, 'ep04-mom-01');
  assert.deepEqual([mom.phone, mom.text], [true, '선생님, 밥 먹었어?']);
  const dm = byId(FILE, 'dm-senior');
  assert.deepEqual([dm.view, dm.kind, dm.room.ko, dm.messages.map((m) => m.from)], ['chat', 'dm', '태오 선배', ['senior']]);
  assert.deepEqual([byId(FILE, 'chat-1').kind, byId(FILE, 'chat-1').room.ko], ['friends', '국제학부 새내기 방']);
  const inner = byId(FILE, 'inner-medicine');
  assert.deepEqual([inner.type, inner.inner.text, 'audio' in inner.inner], ['stage', '약도 밥 먹었냐고 물어봐.', false]);
  // 방문의 쪽지 판은 문 글 없이 옆방 쪽지 하나, 고른 답은 내 쪽지 하나
  const board = byId(FILE, 'note-board');
  assert.deepEqual([board.view, 'door' in board, board.notes.map((n) => [n.id, n.from])], ['fridge', false, [['note-neighbor', 'neighbor']]]);
  for (const option of byId(FILE, 'reply').options) assert.deepEqual(option.items[0].notes.map((n) => [n.id, n.from, n.text]), [[`note-${option.id}`, 'me', option.label.ko]]);
  // 대본 한 쪽에는 내일 맞춰 볼 줄과 하린의 연필 글
  const page = byId(FILE, 'script-page');
  assert.deepEqual([page.view, page.lines.map((l) => [l.role, l.text]), page.margin.map((m) => [m.by, m.text])],
    ['script', [['line', studentRow(ep04, 's1e04-a3').말]], [['harin', '익쑤캐지겓쬬! 여기서 두 걸음 앞으로. 조명은 왼쪽.']]]);
  // 유리벽 너머의 팀 셋은 멀리서, 문간에서 고개를 들이민 막내의 둘째 말은 가까이에서 들린다
  const far = itemsOf(FILE).filter((item) => item.far).map((item) => item.id);
  assert.deepEqual(far, ['ep04-visual-01', 'ep04-maknae-01', 'ep04-leader-01']);
  for (const id of far) for (const team of 팀값) assert.match(byId(FILE, id).byTeam[team].speaker, new RegExp(`-${team}$`));
  assert.ok(!byId(FILE, 'ep04-maknae-02').far);
  assert.deepEqual(studentsOf(FILE).filter((s) => s.take).map((s) => s.id), ['s1e04-a3']);
});

test('학생 줄과 처음 보는 대사의 글, 듣는 사람, 녹음 상한, 검수 상태는 대사 은행의 것이다', async () => {
  const lines = new Map(bank.lines.map((line) => [line.id, line]));
  const unseen = FILE.lesson.scenes[5].candidates;
  assert.deepEqual(unseen.map((x) => x.id), ['s1e04-t1', 's1e04-t2', 's1e04-t3', 's1e04-t4', 's1e04-t5']);
  assert.deepEqual(studentsOf(FILE).map((s) => s.id), ['s1e04-1', 's1e04-2', 's1e04-3', 's1e04-4', 's1e04-a1', 's1e04-a2', 's1e04-5', 's1e04-a3', 's1e04-6']);
  for (const item of [...studentsOf(FILE), ...unseen]) {
    const line = lines.get(item.id);
    assert.equal(item.text ?? FILE.reveals[item.id].text, line.line, item.id);
    assert.deepEqual([item.to, item.answerSec, item.reviewed], [line.to, line.answerSec, line.review.status === 'passed'], item.id);
    assert.match(item.skill, /^ko\.speaking\.[a-z-]+$/, `${item.id} 능력 이름`);
  }
  assert.ok([...studentsOf(FILE), ...unseen].every((item) => item.reviewed), '검수가 끝난 줄만 학습 기록의 근거가 된다');
  const pending = bank.lines.map((line) => (line.id === 's1e04-2' ? { ...line, review: { ...line.review, status: 'pending' } } : line));
  assert.deepEqual(studentsOf(await build({ bank: { ...bank, lines: pending } })).filter((item) => !item.reviewed).map((item) => item.id), ['s1e04-2']);
  assert.deepEqual(unseen.map((c) => c.difficulty), [2, 2, 2, 2, 2]);
  // 짝과 시간을 다시 잡는 두 줄은 화면에 첫 벌(하린 「낮엔 아무 때나」)만 보인다. 은행의 다른 벌은 강의에 실리지 않는다.
  assert.ok(!JSON.stringify(FILE.lesson).includes('-b2'), '물음 벌 2~4가 강의에 실렸다');
});

test('목표 줄은 의사에게 아픈 곳을 말하는 줄이고, 안내에 적은 바꿔 말하기도 판정이 받는다', () => {
  assert.deepEqual([FILE.lesson.goalLine, FILE.lesson.scenes[5].goal], ['s1e04-1', 's1e04-1']);
  assert.deepEqual(studentsOf(FILE).filter((s) => s.goal).map((s) => s.id), ['s1e04-1']);
  // words.mjs의 goalHint는 「열이 나고 목이 아파요」를 「열이 나요. 목도 아파요」로 바꿔 보라고 한다. 시킨 대로 한 말이 틀렸다는 노트를 받으면 안 된다.
  const { spec } = bank.lines.find((line) => line.id === 's1e04-1');
  const judge = (transcript) => judgeLine(spec, { transcript, seconds: 5, speechSeconds: 5, language: '' });
  const original = judge('어젯밤부터 열이 나고 목이 아파요.').verdict;
  assert.equal(judge('어젯밤부터 열이 나요. 목도 아파요.').verdict, original);
});

test('일부러 꾸민 내 말 셋은 은행에 없고, 판정이나 학습 기록에 닿는 칸이 강의에 없다', () => {
  const selves = itemsOf(FILE).filter((item) => item.type === 'self');
  assert.deepEqual(selves.map((s) => [s.id, s.text]), [['s1e04-ate', '응, 먹었어.'], ['s1e04-wait', '딱 3시 15분까지만 기다린다.'], ['s1e04-okay', '아, 괜찮아요!']]);
  for (const self of selves) {
    assert.deepEqual(Object.keys(self).filter((key) => key !== 'still').sort(), ['audio', 'how', 'id', 'meaning', 'meaningMn', 'text', 'type'], self.id);
    assert.ok(!bank.lines.some((line) => line.line === self.text || line.id === self.id), self.id);
    assert.ok(!(self.id in FILE.reveals), self.id);
  }
  // 대본에서 「판정하지 않는다」는 표시가 사라지면 멈춘다: 학생에게 판정 없는 말을 시키는 줄이 되기 때문이다
  assert.throws(() => storySource({ script: changed((s) => { rowsOf(s).find((row) => row.누가 === '나' && row.말 === '아, 괜찮아요!').판정 = true; }) }), /판정하지 않는 내 말.*: 아, 괜찮아요!/);
});

test('사진은 열여섯 자리가 모두 쓰이고, 다시 하는 목표 줄은 병원 장면의 자리다', () => {
  const { lesson } = storySource(), all = { lesson };
  const named = new Set(lessonMedia(all).filter((value) => value.endsWith('.webp')).map((value) => value.slice('media/'.length)));
  assert.deepEqual([...named].sort(), [...STILLS.map(stillFile), BACKDROP.file].sort());
  assert.equal(STILLS.length, 16);
  assert.deepEqual(lesson.scenes.map((s) => s.still), ['01', '05', '09', '11', '13', '05'].map((n) => `media/${stillFile(n)}`));
  for (const dream of ['idol', 'actor']) {
    const where = { dream, team: 'rivet', student: {} };
    assert.equal(stillAt(lesson, where, 's1e04-1'), `media/${stillFile('05')}`);
    assert.equal(stillAt(lesson, where, 's1e04-6'), `media/${stillFile('15')}`);   // 다음에 만난 날, 같은 식당
  }
});

test('이 장에서 빼기로 한 것이 없고, 지난 이야기에는 3화의 커피와 2차 전화가 있다', () => {
  const all = texts(FILE).map(([, v]) => v).join('\n');
  // 대본 리딩, 놀이(빈칸 베기), 엄마 쪽지(「목소리가 이상해. 아프지마.」), 감독의 말은 이 장에 없다(장 「대본 그대로 쓰지 않는 자리」)
  for (const word of ['대본 리딩', '빈칸 베기', '목소리가 이상해', '아프지', '감독', '컷!', '통역 횟수']) assert.ok(!all.includes(word), word);
  assert.match(FILE.lesson.recap.ko, /커피 나왔습니다/);
  assert.match(FILE.lesson.recap.ko, /내일 3시/);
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
  // 몽골어에 둔 한글 낱말은 «» 안에만 있다(1화 6판 규칙). 하린의 대본 여백처럼 한글 발음 그대로를 배우는 자리도 같다.
  for (const [at, v] of texts(FILE)) if (/(^|\.)(mn|meaningMn)$/.test(at)) assert.doesNotMatch(v.replace(/«[^»]*»/g, ''), /[가-힣]/, `${at}: 「${v}」`);
});

test('자막이 두 화면으로 나뉘는 대사는 뜻의 문장 수도 한국어와 같다: 화면마다 그 문장의 뜻만 나온다', () => {
  const split = itemsOf(FILE).filter((item) => typeof item.text === 'string' && screensOf(item).length > 1);
  assert.deepEqual(split.map((item) => item.id), ['ep04-jung-06', 's1e04-a1']);
  for (const item of split) for (const key of ['meaning', 'meaningMn']) assert.equal(sentences(item[key]).length, sentences(item.text).length, `${item.id} ${key}`);
});

test('처음 보는 대사의 상황 카드(한국어, 영어, 몽골어)에 답 낱말이 없고, 답은 모범 보기에만 있다', () => {
  for (const card of FILE.lesson.scenes[5].candidates) {
    const row = ep04.처음보는대사.find((r) => r.id === card.id);
    assert.ok(row.명세.keys.length >= 1, card.id);
    for (const lang of ['ko', 'en', 'mn']) for (const key of row.명세.keys) for (const word of [key.word, ...(key.alts || [])])
      assert.ok(findIn(word, card.prompt[lang]) < HIT, `「${word}」가 카드에 있다: ${card.id} ${lang}`);
    assert.ok(!JSON.stringify(FILE.lesson).includes(row.말), `${card.id}의 모범 글이 강의에 실렸다`);
  }
});

test('끝 카드는 「괜찮아요」의 두 얼굴 세 줄이고, 다음 화는 5화 봄 축제다', () => {
  assert.equal(FILE.lesson.card.title.ko, '「괜찮아요」의 두 얼굴');
  assert.deepEqual(FILE.lesson.card.lines.map((l) => l.to.ko), ['사양으로 들릴 때', '원할 때', '아플 때']);
  for (const line of FILE.lesson.card.lines) assert.ok(line.text && line.meaning && line.meaningMn, line.text);
  assert.deepEqual([FILE.lesson.next.title.ko, FILE.lesson.next.title.en, FILE.lesson.next.image], ['5화, 봄 축제', 'Episode 5: Spring festival', null]);
  // 5화 제목의 몽골어는 이미 내 길에 보이는 글(서울행 strings.mjs의 「봄 축제」)과 같다
  assert.match(read('experiences/seoul-arrival/strings.mjs'), /'봄 축제':'Хаврын фестиваль'/);
  assert.equal(FILE.lesson.next.title.mn, '5-р анги: Хаврын фестиваль');
});

// ── 멈추는 자리 ──
test('능력 이름이 빠진 줄이 있으면 멈춘다', async () => {
  await assert.rejects(buildFrom(changed((s) => { delete studentRow(s, 's1e04-4').능력; })), /s1e04-4.*능력 이름\(skill\)이 없다/);
  await assert.rejects(buildFrom(changed((s) => { delete s.처음보는대사[2].능력; })), /s1e04-t3.*능력 이름\(skill\)이 없다/);
});

test('몽골어가 빠지거나, 한국어가 바뀌었거나, 짝이 남으면 멈춘다', () => {
  const without = (key) => Object.fromEntries(Object.entries(EP04_MN).filter(([k]) => k !== key));
  for (const key of ['s1e04-1', 'hero', 'call-2', 'note-neighbor', 'dm-senior', 'inner-medicine', 'script-margin', 'ep04-visual-01', 'speaker.partner-noctin', 'card.sick', 's1e04-t5.prompt']) assert.throws(() => storySource({ mn: without(key) }), new RegExp(`몽골어 짝이 없다: ${key.replaceAll('.', '\\.')}`));
  assert.throws(() => storySource({ mn: { ...EP04_MN, hero: [EP04_MN.hero[0], ' '] } }), /몽골어 짝이 없다: hero/);
  assert.throws(() => storySource({ script: changed((s) => { studentRow(s, 's1e04-2').말 = '기침은 안 해요.'; }) }), /몽골어도 다시 옮긴다/);
  assert.throws(() => storySource({ mn: { ...EP04_MN, 'ep04-imo-01': ['없는 줄', 'Байхгүй мөр'] } }), /쓰이지 않는 몽골어 짝이 남았다: ep04-imo-01/);
});

test('대사나 판정 명세가 은행과 다르면 멈춘다', async () => {
  const script = changed((s) => { studentRow(s, 's1e04-4').말 += ' 네?'; });
  const mn = { ...EP04_MN, 's1e04-4': [studentRow(script, 's1e04-4').말, EP04_MN['s1e04-4'][1]] };
  await assert.rejects(build({ source: storySource({ script, mn }), sounds: storySounds(script), media: [] }), /대사 글이 은행과 다르다: s1e04-4/);
  await assert.rejects(buildFrom(changed((s) => { studentRow(s, 's1e04-6').명세.minSyllables = 1; })), /판정 명세가 은행과 다르다: s1e04-6/);
  await assert.rejects(buildFrom(structuredClone(ep04), { bank: { ...bank, lines: bank.lines.filter((line) => line.id !== 's1e04-5') } }), /대사 은행에 없는 줄이다: s1e04-5/);
});

test('얼린 은행에 4화 줄이 있으면 그것을 쓰고, 번호가 줄과 다르면 멈춘다', async () => {
  const frozen = { LINES: bank.lines, LINES_HASH: linesHash(bank.lines) };
  큰견줌(await storyBank(frozen, 's1e04'), { lines: bank.lines, version: frozen.LINES_HASH, frozen: true });
  await assert.rejects(storyBank({ ...frozen, LINES_HASH: '0000000000000000' }, 's1e04'), /얼린 은행의 번호가 그 줄들에서 셈한 값과 다르다/);
  // 얼린 은행에 3화까지만 있고 4화가 없으면 4화는 지금 대본의 은행을 쓴다
  const upTo3 = bank.lines.filter((line) => line.episode !== 's1e04'), half = { LINES: upTo3, LINES_HASH: linesHash(upTo3) };
  assert.deepEqual([(await storyBank(half, 's1e03')).frozen, (await storyBank(half, 's1e04')).frozen], [true, false]);
});

test('소리는 녹음 기록의 글이 강의와 같을 때만 주소가 붙고, 다르거나 기록이 없으면 멈춘다', async (t) => {
  const dir = tempDir(t, 'ep04-sound-');
  const [file, { source, text }] = [...storySounds()].find(([name]) => name.startsWith('ep04-doctor-'));
  const record = (말) => fs.writeFileSync(path.join(dir, 'ep04-doctor.json'), JSON.stringify({ 줄: [{ 파일: source, 말 }] }));
  const make = () => build({ media: [file], soundDir: dir });
  await assert.rejects(make, /녹음 기록이 없는 소리다: ep04-doctor-/);
  record(`${text} 응?`);
  await assert.rejects(make, /소리의 글이 강의와 다르다.*응\?/);
  record(text);
  assert.deepEqual(lessonMedia(await make()), [`media/${file}`], '이름이 있는 소리만 주소가 있고 나머지는 null');
  // 팀마다 갈리는 역의 기록은 팀 이름까지가 머리다(3화 ep03-leader-rivet.json과 같다)
  const team = [...storySounds()].find(([name]) => name.startsWith('ep04-visual-noctin-'));
  fs.writeFileSync(path.join(dir, 'ep04-visual-noctin.json'), JSON.stringify({ 줄: [{ 파일: team[1].source, 말: team[1].text }] }));
  assert.deepEqual(lessonMedia(await build({ media: [team[0]], soundDir: dir })), [`media/${team[0]}`]);
});

test('모르는 줄 꼴과 정하지 않은 지문, 사람, 쪽지, 대본에서 달라진 글에서 멈춘다', () => {
  const put = (n, row) => changed((s) => { scene(s, n).줄.push(row); });
  const stops = (script, why, mn = EP04_MN) => assert.throws(() => storySource({ script, mn }), why);
  stops(put(3, { 글: '전광판', 말: '대기 번호 7', 뜻: 'Number 7' }), /모르는 대본 줄이다/);
  stops(put(3, { 지문: '갑자기 비가 내린다.' }), /화면에서 어떻게 보일지 정하지 않은 지문이다: 갑자기 비가 내린다/);
  stops(put(3, { 누가: '청소부', 말: '비켜요', 뜻: 'Excuse me', 지문: '' }), /청소부/);
  const row = (s, test) => rowsOf(s).find(test);
  stops(changed((s) => { row(s, (r) => r.글 === '포스트잇').쓴사람 = '관리인'; }), /방문에 쪽지를 붙인 모르는 사람이 있다: 관리인/);
  stops(changed((s) => { row(s, (r) => r.글 === '포스트잇').답하기.고르기.pop(); }), /옆방 쪽지의 답하기 고르기가 둘이 아니다/);
  stops(changed((s) => { row(s, (r) => r.글 === '단톡방').방 = '과대표 방'; }), /모르는 단톡방이다: 과대표 방/);
  stops(changed((s) => { row(s, (r) => r.글 === '문자').쓴사람 = '하린'; }), /문자를 보낸 모르는 사람이 있다: 하린/);
  stops(changed((s) => { row(s, (r) => r.글 === '내레이션').쓴사람 = '하린'; }), /속말을 하는 모르는 사람이 있다: 하린/);
  stops(changed((s) => { row(s, (r) => r.글 === '대본 여백').쓴사람 = '정 실장'; }), /대본 여백에 글을 적은 모르는 사람이 있다/);
  stops(changed((s) => { row(s, (r) => r.글 === '대본 여백').지문 = '대본을 덮는다.'; }), /자막으로 옮긴 지문이 대본과 다르다: 「하린이 나간 뒤 대본을 펴 본다」/);
  stops(changed((s) => { row(s, (r) => r.우리말 === true).지문 = '엄마 얼굴이 크게 보인다.'; }), /자막으로 옮긴 지문이 대본과 다르다: 「통화 화면은 이름」/);
  stops(changed((s) => { s.고르기.갈래.push(s.고르기.갈래[0]); }), /고르기의 갈래가 둘이 아니다/);
  stops(changed((s) => { studentRow(s, 's1e04-5').명세.keys = [{ word: '천천히' }]; }), /빈칸이 판정 명세의 핵심 말과 겹치지 않는다: s1e04-5/);
  // 자막으로 옮긴 지문의 앞머리가 바뀌면 조용히 어긋나지 않고 멈춘다
  stops(changed((s) => { row(s, (r) => r.누가 === '회장' && r.말 === '…그래.').지문 = '웃는다.'; }), /자막으로 옮긴 지문이 대본과 다르다/);
  const strange = structuredClone(FILE);
  strange.lesson.scenes[0].items.push({ type: 'dance', id: 'dance' });
  assert.throws(() => checkStoryLesson(strange), /모르는 줄 꼴: dance/);
  // 4화에도 지원서가 없다
  const applies = structuredClone(FILE);
  applies.lesson.scenes[1].items.push({ type: 'fragment', id: 'apply', fragment: 'apply' });
  assert.throws(() => checkStoryLesson(applies), /모르는 조각이거나 자리가 다르다: apply/);
  // 끝 카드는 세 줄이다
  const four = structuredClone(FILE);
  four.lesson.card.lines.push(four.lesson.card.lines[0]);
  assert.throws(() => checkStoryLesson(four));
});

test('구울 소리는 빠짐없이 강의가 부르고, 선배와 하린과 회장의 되묻기는 앞 화 녹음을 쓴다', () => {
  const { lesson, reveals } = storySource();
  const called = new Set(lessonMedia({ lesson, reveals }));
  assert.equal(recordings().length, RECORDING_COUNT);
  assert.equal(RECORDING_COUNT, 61);
  for (const { file } of recordings()) assert.ok(called.has(`media/${file}`), file);
  const reused = Object.keys(REUSED_SOUNDS);
  assert.deepEqual(reused.sort(), ['ep02-harin-07.mp3', 'ep02-harin-08.mp3', 'ep02-harin-09.mp3', 'ep02-senior-05.mp3', 'ep02-senior-06.mp3', 'ep02-senior-07.mp3', 'ep03-chair-04.mp3', 'ep03-chair-05.mp3']);
  for (const file of reused) assert.ok((isEp02Media(file) || isEp03Media(file)) && called.has(`media/${file}`), file);
  assert.deepEqual([...called].filter((value) => /^media\/ep0[23]-/.test(value)).sort(), reused.map((file) => `media/${file}`).sort(), '앞 화에서 빌려 오는 것은 되묻기뿐이다');
  // 회장의 셋째 되묻기는 3화와 글이 달라 이 화에서 새로 굽는다. 의사와 약사는 셋 다 새로 굽는다.
  assert.deepEqual(lesson.reasks.chair.map((r) => r.audio), ['media/ep03-chair-04.mp3', 'media/ep03-chair-05.mp3', 'media/ep04-chair-06.mp3']);
  for (const head of ['doctor', 'pharmacist']) assert.ok(lesson.reasks[head].every((r) => /^media\/ep04-/.test(r.audio)), head);
});

// ── 명령과 재생 사본 ──
test('4화에 탈이 나도 앞 화의 빌드는 그대로 돈다: 4화 원천은 --ep04일 때만 부르고, 화를 섞은 인자는 받지 않는다', () => {
  const tool = read('tools/build-drama-world.mjs');
  assert.doesNotMatch(tool, /^import[^\n]*content-ep0[2-5]/m, '맨 위에서 부르면 한 화의 탈이 다른 화를 멈춘다');
  assert.match(tool, /load: \(\) => import\('\.\.\/experiences\/drama\/pilot\/_src\/content-ep04\.mjs'\)/);
  const run = (...args) => spawnSync(process.execPath, ['tools/build-drama-world.mjs', ...args], { cwd: REPO, encoding: 'utf8' });
  const fourth = run('--ep04', '--check');
  assert.equal(fourth.status, 0, fourth.stderr);
  assert.match(fourth.stdout, /verified .*world-lesson-s1e04\.json/);
  for (const odd of [['--ep04', '--candidate'], ['--ep03', '--ep04'], ['--ep04', '--ep05'], ['--ep09'], ['--ep04', '--check', '--check']]) assert.notEqual(run(...odd).status, 0, odd.join(' '));
  const assets = read('tools/build-drama-pilot-assets.mjs');
  assert.doesNotMatch(assets, /^import[^\n]*content-ep0[2-5]/m);
  assert.match(assets, /'--ep04'/);
});

test('재생 사본 목록: 4화의 이름은 앞 화의 줄을 지우지 않고, 4화가 쓰지 않는 이름은 목록에 없다', () => {
  const now = ['coach-wrap.mp3', 'ep02-jiho-01.mp3', 'ep03-jung-01.mp3', 'ep04-old.mp3', 'professor-ask-1.mp3'];
  assert.deepEqual(mergeRows(now, ['ep04-jung-01.mp3'], isEp04Media), ['coach-wrap.mp3', 'ep02-jiho-01.mp3', 'ep03-jung-01.mp3', 'ep04-jung-01.mp3', 'professor-ask-1.mp3']);
  const mine = new Set([...storySounds().keys(), ...STILLS.map(stillFile), BACKDROP.file].filter(isEp04Media));
  assert.equal(mine.size, RECORDING_COUNT + STILLS.length + 1, '새 소리 61개, 사진 16장, 바탕 1장');
  assert.ok([...mine].every((name) => !isEp02Media(name) && !isEp03Media(name) && !isEp05Media(name)), '화마다 이름이 겹치지 않는다');
  for (const name of MEDIA.filter(isEp04Media)) assert.ok(mine.has(name), `4화가 쓰지 않는 이름이 목록에 있다: ${name}`);
  for (const value of lessonMedia(FILE)) assert.ok(MEDIA.includes(value.slice('media/'.length)), `재생 사본 목록에 없는 주소다: ${value}`);
});

// ── 공개판 ──
test('공개 빌드와 개발 서버는 4화 강의를 내고, 강의 원천과 녹음 목록은 내지 않는다', () => {
  const tool = read('tools/build-world-app-public.mjs');
  assert.match(tool, /for\(const name of \['pilot\.css'[^\]]*\.\.\.열린화\.map\(ep=>`world-lesson-\$\{ep\}\.json`\)\]\)copyFile\(path\.join\(dramaRoot,name\),'drama\/'\+name\)/);
  assert.ok(열린화.includes('s1e04'));
  const server = read('experiences/synk-world-app/server.mjs');
  const allowed = new RegExp(/\/\^\\\/drama\\\/(.*?)\$\/\.test\(pathname\)/.exec(server)[0].slice(1, -'/.test(pathname)'.length));
  assert.ok(allowed.test('/drama/world-lesson-s1e04.json'));
  for (const name of ['_src/content-ep04.mjs', 'content-ep04-mn.mjs', 'story/recordings-ep04.mjs']) assert.ok(!allowed.test(`/drama/${name}`), name);
  // 실제 재생기에서 이야기 화면을 부르는 줄부터 따라가면 4화의 원천이 하나도 딸려 오지 않는다
  const SEASON = ['진도기록.mjs', '인물표.mjs', '팀정하기.mjs'];
  const published = new Map([['drama-lines.mjs', 'a'.repeat(12)], ...['strings.mjs', 'takes.mjs', 'orbloom.mjs', 'atlas-next-play.mjs', 'kit/atlas-next.mjs'].map((n) => [`drama/${n}`, 'b'.repeat(12)]), ...SEASON.map((n) => [`drama/s1/${n}`, 'c'.repeat(12)])]);
  const player = read('experiences/drama/pilot/pilot.mjs').split('\n').filter((line) => /['"`](?:\.\/story|\.\.\/s1)\//.test(line) && !/^\s*(?:\/\/|\*)/.test(line)).join('\n');
  const stage = createStoryStage({ rootDir: REPO, published });
  stage.place('experiences/drama/pilot/pilot.mjs', player);
  for (const name of stage.files().map((file) => file.path)) assert.doesNotMatch(name, /recordings|content|fake-host|\.test\.|ep0[2-5]/, name);
});
