// 「나의 서울 드라마」 5화 강의(2026-12-19, 장 docs/오리진/판/261219-LIFE-seoul-drama-ep4-5-play.md).
// 대본(experiences/drama/s1/ep05.mjs) → 강의(experiences/drama/pilot/world-lesson-s1e05.json)의 길을 본다.
// 5화에서 처음 나오는 꼴(고친 대사 고르기, 합격 전화와 다리 줄, 꿈마다 갈리는 소개와 시즌 목표, 팀 방과 그 칸)을 강의가 대본대로 싣는지가 중심이다.
// 공개판 싣기와 재생 사본 합치기는 앞 화 시험과 빌드 일꾼의 시험이, 화면의 움직임은 재생기 시험이, 대본의 품질은 tests/drama-s1-ep02-08.test.mjs가 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ep05 from '../experiences/drama/s1/ep05.mjs';
import ep02 from '../experiences/drama/s1/ep02.mjs';
import { 자리사람, 팀값 } from '../experiences/drama/s1/인물표.mjs';
import { EP05_MN } from '../experiences/drama/pilot/content-ep05-mn.mjs';
import { storySounds, storySource } from '../experiences/drama/pilot/_src/content-ep05.mjs';
import { CELLS, checkStoryLesson, roomMessage, storyItems } from '../experiences/drama/pilot/story/lesson-shape.mjs';
import { screensOf, sentences } from '../experiences/drama/pilot/story/flow.mjs';
import { RECORDING_COUNT, recordings, roomCells } from '../experiences/drama/pilot/_src/recordings-ep05.mjs';
import releasedBank from '../experiences/drama/pilot/releases/drama-judge-8/world-drama-lines.cjs';
import { buildStoryLesson, storyBank, STORY_DESTINATION_EP05 } from '../tools/build-drama-world.mjs';
import { lessonMedia } from '../tools/build-world-app-public.mjs';
import { findIn, HIT } from '../tools/lib/드라마판정.mjs';

const FILE = fs.existsSync(STORY_DESTINATION_EP05) ? JSON.parse(fs.readFileSync(STORY_DESTINATION_EP05, 'utf8')) : null;
const bank = await storyBank(releasedBank, 's1e05');

const roomDay = ep05.촬영일.find((d) => d.n === 8);
const rowsOf = (script) => script.촬영일.flatMap((d) => (d.꿈 ? d.꿈.판.공통.줄 : (d.줄 ?? [])));
const studentRow = (script, id) => rowsOf(script).find((row) => row.id === id);
/** 대본을 조금 바꾼 사본. 대본 파일은 고치지 않는다. */
const changed = (edit) => { const script = structuredClone(ep05); edit(script); return script; };
const build = (more = {}) => buildStoryLesson({ ep: 's1e05', bank, ...more });
const buildFrom = (script, more = {}) => build({ source: storySource({ script }), sounds: storySounds(script), media: [], ...more });
const itemsOf = (file) => storyItems(file.lesson).map(({ item }) => item);
const studentsOf = (file) => itemsOf(file).filter((item) => item.type === 'student');
const byId = (file, id) => itemsOf(file).find((item) => item.id === id);
const ROOM_STUDENTS = ['s1e05-8', 's1e05-9', 's1e05-10', 's1e05-11'];
/** 강의에 든 글을 모두 [자리, 글]로. */
function texts(value, at = '', out = []) {
  if (typeof value === 'string') out.push([at, value]);
  else if (value && typeof value === 'object') for (const [key, v] of Object.entries(value)) texts(v, at ? `${at}.${key}` : key, out);
  return out;
}

// ── 강의 ──
test('커밋된 5화 강의는 대본에서 다시 낸 것과 같고 약속한 꼴이다', async () => {
  assert.ok(FILE, '강의가 없다. node tools/build-drama-world.mjs --ep05');
  const built = await build();
  // 은행의 번호는 여덟 화 대본 전체로 셈한다. 은행을 얼리기 전에는 다른 화의 대본이 바뀌어도 달라지므로 번호는 빼고 견준다.
  const same = bank.frozen ? FILE : { ...FILE, linesVersion: built.linesVersion };
  assert.deepEqual(same, built, '낡았다. node tools/build-drama-world.mjs --ep05');
  const count = checkStoryLesson(FILE);
  assert.deepEqual([count.scenes, count.students, count.actors], [8, 14, 37]);
  assert.deepEqual(FILE.lesson.scenes.map((s) => s.title.ko), ['노래방', '최종 심사', '두 「연기」', '고향 음식 부스', '공연장 입구', '국제처 전화', '그날 밤의 방', '한 번 더']);
  assert.deepEqual(FILE.lesson.scenes.map((s) => s.kind), [...Array(7).fill('story'), 'review']);
  assert.deepEqual([FILE.ep, FILE.lesson.id, FILE.lesson.tag, FILE.lesson.kicker, FILE.lesson.title.ko], ['s1e05', 's1e05', 'EP.05', 'Episode 05', '봄 축제']);
  // 방의 멤버 넷은 팀마다 인물표의 그 자리 사람이다
  for (const team of 팀값) for (const [seat, 자리] of [['leader', '리더'], ['visual', '비주얼'], ['maknae', '막내'], ['partner', '상대역']]) {
    const member = FILE.lesson.members[team][seat], person = 자리사람(team, 자리);
    assert.deepEqual([member.name.ko, member.name.en], [person.이름, person.영어], `${team} ${seat}`);
  }
});

test('이야기가 장의 차례대로 흐른다', () => {
  assert.deepEqual(FILE.lesson.scenes.slice(0, 7).map((s) => s.items.map((x) => x.id)), [
    ['karaoke', 'ep05-jiho-01', 'ep05-jiho-02', 's1e05-1', 'harin-sings', 'ep05-chair-01', 'ep05-harin-01'],
    ['final-read', 'ep05-jung-01', 's1e05-a1', 'ep05-harin-02', 's1e05-a2', 'ep05-jung-02', 'strike', 'script-struck', 'ep05-harin-03', 's1e05-a3', 'ep05-harin-04', 'script-revised', 'script-margin'],
    ['board-evening', 'board', 'inner-rain', 'lawn', 'ep05-jiho-03', 's1e05-2', 'ep05-jiho-04'],
    ['ep05-seoha-01', 'queue-cat', 'steam', 'ep05-customer-01', 's1e05-3', 'ep05-customer-02', 'bowl', 'ep05-chair-02', 'closing', 'ep05-seoha-02', 's1e05-4'],
    ['ep05-stage-01', 'ticket', 's1e05-5', 'ep05-audience-01', 'ep05-stage-02', 'ep05-stage-03', 'ep05-audience-02', 'choice', 'merge', 'elder-comes', 'ep05-elder-01', 's1e05-6', 'quiet', 'ring', 'ep05-jung-03', 's1e05-bridge', 'answer', 'season-goal', 'harin-phone', 'radio', 'ep05-stage-05', 'ep05-harin-05', 'ep05-stage-06', 'harin-back'],
    ['office-room', 'ep05-jung-06', 'speaker-on', 'ep05-office-01', 'ep05-jung-07', 'ep05-jung-intro', 'ep05-office-02', 'ep05-office-03', 'push', 'ep05-office-04', 's1e05-7', 'ep05-jung-10'],
    ['night', 's1e05-r1', 's1e05-r2', 's1e05-r3', 's1e05-8', 's1e05-r4', 's1e05-r5', 's1e05-9', 's1e05-r6', 's1e05-r7', 's1e05-r8', 's1e05-10', 's1e05-r9', 's1e05-r10', 's1e05-11', 's1e05-r11', 's1e05-color'],
  ]);
  // 입구에서 고르는 두 갈래는 내 말 하나와 반응 하나로 끝나 같은 자리로 모인다
  const choice = byId(FILE, 'choice');
  assert.deepEqual(choice.options.map((o) => [o.id, o.items.map((x) => x.id)]), [['rule', ['self-rule', 'ep05-audience-03']], ['ask', ['self-ask', 'ep05-stage-04']]]);
});

test('학생 줄, 고를 후보, 방 학생 줄의 칸, 처음 보는 대사의 글과 듣는 사람과 녹음 상한과 검수 상태는 대사 은행의 것이다', async () => {
  const lines = new Map(bank.lines.map((line) => [line.id, line]));
  const unseen = FILE.lesson.scenes[7].candidates;
  assert.deepEqual(unseen.map((x) => x.id), ['s1e05-t1', 's1e05-t2', 's1e05-t3', 's1e05-t4', 's1e05-t5']);
  assert.deepEqual(studentsOf(FILE).map((s) => s.id), ['s1e05-1', 's1e05-a1', 's1e05-a2', 's1e05-a3', 's1e05-2', 's1e05-3', 's1e05-4', 's1e05-5', 's1e05-6', 's1e05-7', ...ROOM_STUDENTS]);
  const judged = studentsOf(FILE).flatMap((item) => (item.room ? Object.values(item.byCell).map((cell) => ({ ...cell, to: cell.to ?? item.to })) : [item, ...(item.candidates || []).slice(1)]));   // 칸에 없으면 줄의 듣는 사람이다
  for (const item of [...judged, ...unseen]) {
    const line = lines.get(item.id);
    assert.ok(line, `은행에 없다: ${item.id}`);
    assert.equal(item.text ?? FILE.reveals[item.id].text, line.line, item.id);
    assert.deepEqual([item.to, item.answerSec, item.reviewed], [line.to, line.answerSec, line.review.status === 'passed'], item.id);
  }
  assert.ok([...judged, ...unseen].every((item) => item.reviewed), '검수가 끝난 줄만 학습 기록의 근거가 된다');
  for (const item of [...studentsOf(FILE), ...unseen]) assert.match(item.skill, /^ko\.speaking\.[a-z-]+$/, `${item.id} 능력 이름`);
  // 칸 하나의 검수가 풀리면 그 칸만 검수 전이 된다(방 줄 자체는 첫 칸을 따른다)
  const pending = bank.lines.map((line) => (line.id === 's1e05-9:actor.seonbae.noctin' ? { ...line, review: { ...line.review, status: 'pending' } } : line));
  const nine = byId(await build({ bank: { ...bank, lines: pending } }), 's1e05-9');
  assert.deepEqual(Object.entries(nine.byCell).filter(([, c]) => !c.reviewed).map(([key]) => key), ['actor.seonbae.noctin']);
  assert.equal(nine.reviewed, true);
  assert.deepEqual(unseen.map((c) => c.difficulty), [2, 2, 2, 2, 2]);
});

test('방 학생 줄의 칸은 은행의 칸 줄과 하나도 빠짐없이 같고, 줄마다 여덟 칸이다', () => {
  const cells = ROOM_STUDENTS.flatMap((id) => {
    const item = byId(FILE, id);
    assert.deepEqual(Object.keys(item.byCell), CELLS, id);
    for (const key of CELLS) assert.equal(item.byCell[key].id, `${id}:${key}`);
    // 방 줄 자체는 첫 칸과 같은 글이고, 받는 사람(from)이 되묻는다
    assert.deepEqual([item.text, item.meaning, item.meaningMn, item.answerSec, item.reviewed], ['text', 'meaning', 'meaningMn', 'answerSec', 'reviewed'].map((k) => item.byCell[CELLS[0]][k]), id);
    assert.equal(item.reaskBy, item.from, id);
    return Object.values(item.byCell).map((c) => c.id);
  });
  assert.equal(cells.length, 32);
  const banked = bank.lines.filter((line) => line.episode === 's1e05' && line.id.includes(':')).map((line) => line.id);
  assert.deepEqual([...cells].sort(), [...banked].sort());
  // 녹음 목록이 칸마다 고른 모범 낭독도 그 칸의 소리다
  const reading = new Map(recordings().flatMap((f) => (f.cells || []).map((key) => [`${f.id}:${key}`, `media/${f.file}`])));
  const { lesson } = storySource();
  for (const id of ROOM_STUDENTS) for (const [key, cell] of Object.entries(storyItems(lesson).find(({ item }) => item.id === id).item.byCell)) assert.equal(cell.modelAudio, reading.get(`${id}:${key}`), cell.id);
  assert.deepEqual([...roomCells().values()].flat().map((c) => c.id).sort(), [...banked].sort());
});

test('그날 밤의 방은 대본 촬영일 8의 차례 그대로이고, 첫 줄만 방 이름과 인원 4에서 5를 단다', () => {
  const scene = FILE.lesson.scenes[6];
  const kinds = { 방알림: '방알림', 공지: '공지', 카드: '카드', 방: '방' };
  const want = roomDay.줄.filter((row) => kinds[row.글] || (row.누가 === '학생' && row.방 === true)).map((row) => ({ id: row.id, kind: row.누가 === '학생' ? '학생' : kinds[row.글] }));
  assert.equal(want.length, 15);
  assert.deepEqual(scene.roomScene, { id: 's1e05.room', lines: want });
  assert.deepEqual(scene.items.filter((x) => x.view === 'room' || x.room === true).map((x) => x.id), want.map((x) => x.id));
  const rooms = scene.items.filter((x) => x.view === 'room');
  assert.deepEqual(rooms.map((x) => Boolean(x.names)), rooms.map((_, i) => i === 0));
  assert.deepEqual(rooms[0].members, { from: 4, to: 5 });
  assert.deepEqual([rooms[0].names.idol.rivet.ko, rooms[0].names.idol.noctin.ko, rooms[0].names.actor.ko], ['리벳', '녹틴', '「안녕, 서울」 출연진']);
  // 방에서 보낸 사람은 대본의 쓴사람 자리다. 초대 알림에는 보낸 사람이 없다
  const seat = { 리더: 'leader', 비주얼: 'visual', 막내: 'maknae', 상대역: 'partner' };
  for (const row of roomDay.줄.filter((r) => kinds[r.글])) {
    const { message } = rooms.find((x) => x.id === row.id);
    assert.equal(message.from, row.글 === '방알림' ? undefined : seat[row.쓴사람], row.id);
  }
  // 팀과 꿈의 네 짝 모두에 글이 있고, 공지와 카드에는 제목이 있다. 초대는 팀마다 리더가 보낸다
  for (const { message, id } of rooms) for (const team of ['rivet', 'noctin']) for (const dream of ['idol', 'actor']) {
    const shown = roomMessage(message, team, dream);
    assert.ok(shown.text && shown.meaning && shown.meaningMn, `${id} ${team} ${dream}`);
    if (message.kind === 'notice' || message.kind === 'card') assert.ok(shown.title?.ko, `${id} 제목`);
  }
  assert.deepEqual(['rivet', 'noctin'].map((team) => roomMessage(rooms[0].message, team, 'idol').text), ['카린 님이 {이름} 님을 초대했습니다', '태혁 님이 {이름} 님을 초대했습니다']);
  assert.deepEqual(['idol', 'actor'].map((dream) => roomMessage(rooms[1].message, 'rivet', dream).title.ko), ['연습실 약속', '촬영장 약속']);
  // 멤버색 조각은 방 뒤에 있고, 두 팀의 고를 색이 같다
  assert.deepEqual(scene.items.at(-1).colors.map((c) => [c.id, c.hex]), [['coral', '#FB7185'], ['lemon', '#FDE047'], ['lime', '#A3E635']]);
});

test('고친 대사: 원래 줄에 줄을 긋고, 고른 줄이 그 아래 적히고, 정 실장이 여백에 적는다', () => {
  const original = ep02.촬영일.flatMap((d) => Object.values(d.꿈?.판 ?? {}).flatMap((p) => p.줄 ?? [])).find((r) => r.id === 's1e02-a3').말;
  const struck = byId(FILE, 'script-struck'), revised = byId(FILE, 'script-revised'), margin = byId(FILE, 'script-margin');
  assert.deepEqual(struck.lines.map((l) => [l.role, l.text]), [['line', '서울, 어때요?'], ['struck', original]]);
  assert.deepEqual(revised.lines.map((l) => [l.role, l.text, l.of]), [['line', '서울, 어때요?', undefined], ['struck', original, undefined], ['revised', '아직 잘 몰라요. 그래서 매일 재밌어요.', 's1e05-a3']]);
  assert.deepEqual(margin.margin.map((m) => [m.by, m.text]), [['jung', '이 줄로 갑니다.']]);
  const pick = byId(FILE, 's1e05-a3');
  assert.deepEqual(pick.candidates.map((c) => c.id), ['s1e05-a3', 's1e05-a3-c2', 's1e05-a3-c3']);
  assert.deepEqual([pick.take, pick.pick.ko], [true, '어느 줄로 고칠까요?']);
  const day = studentRow(ep05, 's1e05-a3');
  assert.deepEqual(pick.candidates.map((c) => c.text), day.후보.map((c) => c.말));
});

test('합격 전화: 합격 줄이 하나이고, 다리 줄과 꿈마다 갈리는 소개, 시즌 목표가 대본대로 놓인다', () => {
  const passes = itemsOf(FILE).filter((x) => x.event === 'pass');
  assert.deepEqual(passes.map((x) => [x.id, x.phone]), [['ep05-jung-03', true]]);
  const bridge = byId(FILE, 's1e05-bridge');
  assert.equal(bridge.phone, true);
  assert.deepEqual([bridge.bridge.toIdol.text, bridge.bridge.toActor.text], ['연기 보고 팀에서 먼저 물어 왔어요. 멤버로도 설래요?', '멤버 자리는 이번엔 비워 둘게요. 주연에만 집중해요.']);
  const intro = byId(FILE, 'ep05-jung-intro');
  assert.deepEqual([intro.byDream.idol.text, intro.byDream.actor.text], ['이 학생은 가을 축제까지 팀의 다섯 번째 멤버로 무대에 서요.', '이 학생이 주연이고, 가을 축제 때 1화 상영이 끝나면 무대 인사를 해요.']);
  const goal = byId(FILE, 'season-goal');
  assert.deepEqual([goal.goal, goal.byDream.idol.ko, goal.byDream.actor.ko], [true, '가을 무대 인사 3분, 통역 없이', '상영 끝나고 주연 인사 3분, 통역 없이']);
  const inner = byId(FILE, 'inner-rain');
  assert.equal(inner.inner.text, '비가 와도 연기를 한다! 무대에서 쓸 표정을 배울 수 있겠다.');
});

test('목표 줄은 「우천 시 연기」를 잘못 안 줄이다', () => {
  assert.deepEqual([FILE.lesson.goalLine, FILE.lesson.scenes[7].goal], ['s1e05-2', 's1e05-2']);
  assert.deepEqual(studentsOf(FILE).filter((s) => s.goal).map((s) => s.id), ['s1e05-2']);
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
      return;
    }
    if (typeof value.text === 'string' && 'meaning' in value) {
      assert.match(value.meaningMn, /[А-Яа-яӨөҮүЁё]/u, `${at}: 몽골어 뜻 「${value.meaningMn}」`);
      assert.ok(value.meaning.trim() && !/[А-Яа-яӨөҮүЁё]/u.test(value.meaning), `${at}: 영어 뜻`);
    }
    for (const [key, v] of Object.entries(value)) walk(v, `${at}.${key}`);
  };
  walk(FILE.lesson, 'lesson');
  // 팀 이름(RIVET, NOCTIN)만 몽골어에서도 영어 그대로다. 그 밖의 몽골어 화면 글은 키릴 문자다
  for (const [at, v] of texts(FILE.lesson)) if (/\.mn$/.test(at) && !/^names\.|\.names\.idol\./.test(at)) assert.match(v, /[А-Яа-яӨөҮүЁё]/u, `${at}: 「${v}」`);
  // 몽골어에 둔 한글 낱말은 «» 안에만 있다(1화 6판 규칙)
  for (const [at, v] of texts(FILE)) if (/(^|\.)(mn|meaningMn)$/.test(at)) assert.doesNotMatch(v.replace(/«[^»]*»/g, ''), /[가-힣]/, `${at}: 「${v}」`);
});

test('자막이 여러 화면으로 나뉘는 대사는 뜻의 문장 수도 한국어와 같다', () => {
  const all = itemsOf(FILE).flatMap((item) => [item, ...Object.values(item.byDream || {}), ...Object.values(item.bridge || {})]);
  const split = all.filter((item) => typeof item.text === 'string' && screensOf(item).length > 1);
  assert.ok(split.length >= 6);
  for (const item of split) for (const key of ['meaning', 'meaningMn']) assert.equal(sentences(item[key]).length, sentences(item.text).length, `${item.text.slice(0, 12)} ${key}`);
});

test('처음 보는 대사의 상황 카드(한국어, 영어, 몽골어)에 답 낱말이 없고, 답은 모범 보기에만 있다', () => {
  for (const card of FILE.lesson.scenes[7].candidates) {
    const row = ep05.처음보는대사.find((r) => r.id === card.id);
    assert.ok(row.명세.keys.length >= 1, card.id);
    for (const lang of ['ko', 'en', 'mn']) for (const key of row.명세.keys) for (const word of [key.word, ...(key.alts || [])])
      assert.ok(findIn(word, card.prompt[lang]) < HIT, `「${word}」가 카드에 있다: ${card.id} ${lang}`);
    assert.ok(!JSON.stringify(FILE.lesson).includes(row.말), `${card.id}의 모범 글이 강의에 실렸다`);
  }
});

test('끝 카드는 다섯 줄이고, 다음 화는 6화다', () => {
  assert.deepEqual(FILE.lesson.card.lines.map((l) => l.to.ko), ['두 「연기」', '잘못 안 것', '길 안내', '어른 모시기', '사람마다']);
  for (const line of FILE.lesson.card.lines) assert.ok(line.text && line.meaning && line.meaningMn, line.text);
  assert.deepEqual([FILE.lesson.next.title.ko, FILE.lesson.next.title.en, FILE.lesson.next.image], ['6화, 여름 MT', 'Episode 6: Summer retreat', null]);
});

// ── 멈추는 자리 ──
test('몽골어가 빠지거나, 한국어가 바뀌었거나, 짝이 남으면 멈춘다', () => {
  const without = (key) => Object.fromEntries(Object.entries(EP05_MN).filter(([k]) => k !== key));
  for (const key of ['hero', 's1e05-8', 'room-r2', 'room-r1.noctin', 'room-r4.actor', 'season-goal.actor', 'ep05-jung-05', 'member.noctin.partner', 'script.original', 'color.lime', 'card.room', 's1e05-t5.prompt'])
    assert.throws(() => storySource({ mn: without(key) }), new RegExp(`몽골어 짝이 없다: ${key.replaceAll('.', '\\.')}`));
  assert.throws(() => storySource({ mn: { ...EP05_MN, hero: [EP05_MN.hero[0], ' '] } }), /몽골어 짝이 없다: hero/);
  assert.throws(() => storySource({ script: changed((s) => { rowsOf(s).find((row) => row.누가 === '지호' && row.말 === '…적어 놓겠습니다.').말 = '…적어 두겠습니다.'; }) }), /몽골어도 다시 옮긴다/);
  assert.throws(() => storySource({ mn: { ...EP05_MN, 'ep05-jiho-05': ['없는 줄', 'Байхгүй мөр'] } }), /쓰이지 않는 몽골어 짝이 남았다: ep05-jiho-05/);
});

test('대사나 판정 명세가 은행과 다르거나, 은행에 칸 하나가 없으면 멈춘다', async () => {
  await assert.rejects(buildFrom(changed((s) => { studentRow(s, 's1e05-6').명세.minSyllables = 1; })), /판정 명세가 은행과 다르다: s1e05-6/);
  await assert.rejects(buildFrom(structuredClone(ep05), { bank: { ...bank, lines: bank.lines.filter((line) => line.id !== 's1e05-10:actor.seonbae.noctin') } }), /대사 은행에 없는 줄이다: s1e05-10:actor\.seonbae\.noctin/);
  await assert.rejects(buildFrom(structuredClone(ep05), { bank: { ...bank, lines: bank.lines.filter((line) => line.id !== 's1e05-a3-c3') } }), /대사 은행에 없는 줄이다: s1e05-a3-c3/);
  const moved = bank.lines.map((line) => (line.id === 's1e05-9:idol.hyeong.noctin' ? { ...line, line: '좋아, 말 놓자!' } : line));
  await assert.rejects(buildFrom(structuredClone(ep05), { bank: { ...bank, lines: moved } }), /대사 글이 은행과 다르다: s1e05-9:idol\.hyeong\.noctin/);
});

test('방 장면과 고친 대사의 대본이 어긋나면 멈춘다', () => {
  const stops = (script, why) => assert.throws(() => storySource({ script }), why);
  stops(changed((s) => { s.촬영일.find((d) => d.방장면).방장면.id = 's1e05.chat'; }), /방장면\(s1e05\.room\)이 없다/);
  stops(changed((s) => { studentRow(s, 's1e05-a3').후보.pop(); }), /고친 대사 후보가 셋이 아니다: s1e05-a3/);
  stops(changed((s) => { s.촬영일.find((d) => d.n === 8).줄.find((r) => r.글 === '방').쓴사람 = '정실장'; }), /방에 모르는 사람이 있다/);
  // 방 줄의 차례를 대본에서 바꾸면 강의의 방 차례도 그대로 따라간다(강의가 차례를 따로 들고 있지 않다)
  const swapped = changed((s) => {
    const rows = s.촬영일.find((d) => d.n === 8).줄, a = rows.findIndex((r) => r.id === 's1e05-r9'), b = rows.findIndex((r) => r.id === 's1e05-r10');
    [rows[a], rows[b]] = [rows[b], rows[a]];
  });
  const scene = storySource({ script: swapped }).lesson.scenes[6];
  const order = scene.roomScene.lines.map((l) => l.id);
  assert.ok(order.indexOf('s1e05-r10') < order.indexOf('s1e05-r9'));
  const strange = structuredClone(FILE);
  delete strange.lesson.scenes[6].items[1].names;
  assert.throws(() => checkStoryLesson(strange));
});

test('구울 소리는 빠짐없이 강의가 부르고, 앞 화에서 빌리는 것은 되묻기뿐이다', () => {
  const { lesson, reveals } = storySource();
  const called = new Set(lessonMedia({ lesson, reveals }));
  assert.equal(recordings().length, RECORDING_COUNT);
  assert.equal(RECORDING_COUNT, 78);
  for (const { file } of recordings()) assert.ok(called.has(`media/${file}`), file);
  const borrowed = [...called].filter((value) => /^media\/ep0[1-4]-.*\.mp3$/.test(value));
  const reasked = new Set(Object.values(lesson.reasks).flat().map((r) => r.audio).filter(Boolean));
  for (const value of borrowed) assert.ok(reasked.has(value), `되묻기가 아닌데 앞 화 소리를 쓴다: ${value}`);
  // 멤버 넷의 되묻기는 글만 있고 소리가 없다(방에서는 글로 되묻는다)
  for (const seat of ['leader', 'visual', 'maknae', 'partner']) assert.ok(lesson.reasks[seat].every((r) => !('audio' in r)), seat);
});
