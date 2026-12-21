// 4화와 5화 재생의 셈과 꼴(장 261219-LIFE-seoul-drama-ep4-5-play, 일꾼 계약 experiences/drama/qa/4화5화재생-20261219/계약.md 2절과 3절).
// 2화와 3화에서 함께 쓰는 셈은 flow.test.mjs와 flow-ep03.test.mjs가 보고, 여기서는 4화와 5화에서 새로 생긴 꼴과 통로의 문 넷을 본다.
// 진짜 강의가 아직 없으면 시험용 작은 강의(qa/sample-lessons.mjs)로 보고, 진짜 강의가 생기면 그것으로도 본다. 화면은 story-ep04-05.browser.test.mjs가 눌러 본다.
//   node --test experiences/drama/pilot/story/flow-ep04-05.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { BRIDGES, cellKey, fillMeaning, fillText, itemFor, offBranch, sentenceWith, roomModel, sceneLines, spokenLines, promptOf, OWN_LINES } from './flow.mjs';
import { CELLS, EPISODES, SEATS, checkStoryLesson, roomMessage, sceneCount, studentForms } from './lesson-shape.mjs';
import { WORDS, wordsOf } from './words.mjs';
import { createFakeHost, OWN_LINES as FAKE_LINES } from './fake-host.mjs';
import { sampleLesson } from './qa/sample-lessons.mjs';
import { dramaLines, readEpisodes } from '../../../../tools/build-world-speaking-talk.mjs';

const bank = new Map(dramaLines(await readEpisodes()).map((line) => [line.id, line]));
const base = JSON.parse(readFileSync(new URL('../world-lesson-s1e03.json', import.meta.url), 'utf8'));
const sample = { s1e04: sampleLesson('s1e04', { base, bank }), s1e05: sampleLesson('s1e05', { base, bank }) };
const real = Object.fromEntries(['s1e04', 's1e05'].map((ep) => { const at = new URL(`../world-lesson-${ep}.json`, import.meta.url); return [ep, existsSync(at) ? JSON.parse(readFileSync(at, 'utf8')) : null]; }));
const sara = { name: '사라', nameEn: 'SARA', from: '몽골' };
const app = (team, addr) => ({ call: addr, team, addr });
const where = (dream, team = 'rivet', more = {}) => ({ dream, team, student: sara, picked: {}, bridge: undefined, cell: cellKey({ dream, application: app(team, team === 'rivet' ? '언니' : '형') }), ...more });
const copy = (ep) => structuredClone(sample[ep]);
const find = (lesson, id) => lesson.scenes.flatMap((s) => s.items ?? []).find((x) => x.id === id);

test('장면 수는 화마다 EPISODES 표가 정한다: 2화와 3화 다섯, 4화 여섯, 5화와 6화 여덟', () => {
  assert.deepEqual(['s1e02', 's1e03', 's1e04', 's1e05', 's1e06'].map(sceneCount), [5, 5, 6, 8, 8]);
  assert.deepEqual(Object.values(EPISODES.s1e05.scenes), ['story', 'story', 'story', 'story', 'story', 'story', 'story', 'review']);
  assert.equal(EPISODES.s1e04.scenes[6], 'review');
  for (const odd of ['s1e09', 'constructor', undefined]) assert.equal(sceneCount(odd), 0, String(odd));
  const short = copy('s1e05');
  short.lesson.scenes.pop();
  assert.throws(() => checkStoryLesson(short), /장면이 8개가 아니다: 7/u);
});

test('시험용 강의가 4화와 5화의 꼴 검사를 통과하고, 말하는 줄은 모두 은행의 진짜 줄이다', () => {
  for (const ep of ['s1e04', 's1e05']) {
    checkStoryLesson(sample[ep]);
    const students = sample[ep].lesson.scenes.flatMap((s) => s.items ?? []).filter((x) => x.type === 'student');
    for (const form of students.flatMap(studentForms)) assert.equal(form.text, bank.get(form.id)?.line, form.id);
  }
});

test('학생 칸: 문과 부르는 말과 팀으로 판정기의 여덟 칸 가운데 하나를 고르고, 모르는 값은 첫 칸이다', () => {
  assert.equal(CELLS.length, 8);
  assert.equal(CELLS[0], 'idol.eonni.rivet');
  const seen = new Set();
  for (const dream of ['idol', 'actor']) for (const [team, addr] of [['rivet', '언니'], ['noctin', '형'], ['rivet', '선배'], ['noctin', '선배']]) {
    const key = cellKey({ dream, application: app(team, addr) });
    assert.equal(key, `${dream}.${{ 언니: 'eonni', 형: 'hyeong', 선배: 'seonbae' }[addr]}.${team}`);
    seen.add(key);
  }
  assert.equal(seen.size, 8, '여덟 칸이 모두 닿는다');
  // 지원서에 부르는 말이 없으면 팀의 손위 호칭, 칸에 없는 짝(리벳의 형)이나 모르는 값이면 첫 칸
  assert.equal(cellKey({ dream: 'actor', application: { team: 'noctin' } }), 'actor.hyeong.noctin');
  assert.equal(cellKey({ dream: 'idol', application: null }), 'idol.eonni.rivet');
  for (const odd of [{ team: 'rivet', addr: '형' }, { team: 'constructor', addr: '__proto__' }, { team: 'noctin', addr: '언니' }]) assert.equal(cellKey({ dream: 'idol', application: odd }), CELLS[0], JSON.stringify(odd));
  assert.equal(cellKey({ dream: 'singer', application: app('noctin', '형') }), 'idol.hyeong.noctin', '모르는 꿈은 아이돌이다');
});

test('방의 답: 칸의 대사로 말하고 판정은 칸 id로 보내며, 학습 기록에는 줄 id가 그대로 남는다', () => {
  const lesson = sample.s1e05.lesson;
  const leader = find(lesson, 's1e05-8');
  for (const dream of ['idol', 'actor']) for (const [team, addr] of [['rivet', '언니'], ['noctin', '형'], ['noctin', '선배']]) {
    const w = where(dream, team, { cell: cellKey({ dream, application: app(team, addr) }) });
    const got = itemFor(leader, w);
    assert.equal(got.id, 's1e05-8');
    assert.equal(got.judgeId, `s1e05-8:${w.cell}`);
    assert.equal(got.text, bank.get(got.judgeId).line);
    assert.equal(got.reaskBy, 'leader');
    assert.ok(!('byCell' in got) || got.byCell === leader.byCell, '칸 목록은 고치지 않는다');
  }
  assert.match(itemFor(leader, where('actor', 'noctin')).text, /^선배님, /u, '배우 문의 리더에게는 「선배님」');
  assert.match(itemFor(leader, where('idol', 'noctin')).text, /^형, /u);
  // 방의 첫 대화로 넘기는 모범 대사는 학생 칸으로 펼친 글이고 받아 적은 답이 아니다
  const model = roomModel(lesson, where('idol', 'noctin'));
  assert.deepEqual(Object.keys(model), ['s1e05-8', 's1e05-9', 's1e05-10', 's1e05-11']);
  for (const [id, text] of Object.entries(model)) assert.equal(text, bank.get(`${id}:idol.hyeong.noctin`).line, id);
  // 말한 줄 목록(녹음 보내기와 노트 고르기가 찾는 곳)에는 줄 id로 들어간다
  const ids = spokenLines(lesson, where('idol')).filter((x) => x.type === 'student').map((x) => x.id);
  assert.ok(['s1e05-8', 's1e05-9', 's1e05-10', 's1e05-11'].every((id) => ids.includes(id)));
  assert.ok(!ids.some((id) => id.includes(':')));
});

test('방의 글: 방 이름은 아이돌 문이면 팀, 배우 문이면 출연진이고, 글은 바탕 ← 팀 ← 꿈 차례로 덮는다', () => {
  const lesson = sample.s1e05.lesson;
  const first = find(lesson, 's1e05-r1'), notice = find(lesson, 's1e05-r2'), leader4 = find(lesson, 's1e05-r4');
  assert.equal(itemFor(first, where('idol', 'rivet')).roomName.ko, '리벳');
  assert.equal(itemFor(first, where('idol', 'noctin')).roomName.ko, '녹틴');
  assert.equal(itemFor(first, where('actor', 'noctin')).roomName.ko, '「안녕, 서울」 출연진');
  assert.equal(itemFor(first, where('idol', 'noctin')).message.text, '태혁 님이 사라 님을 초대했습니다.', '초대 알림에 내 이름이 든다');
  assert.equal(itemFor(first, where('idol', 'rivet', { student: { name: '', nameEn: '' } })).message.text, '카린 님이 나를 초대했습니다.');
  assert.match(itemFor(notice, where('idol')).message.text, /^연습실 약속/u);
  assert.match(itemFor(notice, where('actor')).message.text, /^촬영장 약속/u);
  assert.equal(itemFor(leader4, where('actor')).message.text, '좋아. 촬영장은 3층이야.');
  assert.equal(itemFor(leader4, where('idol')).message.text, '좋아. 연습실은 3층이야.');
  assert.deepEqual(roomMessage({ text: 'a', byTeam: { rivet: { text: 'b' } }, byDream: { actor: { text: 'c' } } }, 'rivet', 'actor').text, 'c');
  assert.deepEqual(roomMessage({ text: 'a', byTeam: { rivet: { text: 'b' } } }, 'noctin', 'idol').text, 'a');
  assert.ok('byTeam' in first.message, '받은 강의를 고치지 않는다');
});

test('고친 대사 고르기: 고르기 전에는 첫 후보이고, 고른 뒤에는 그 후보의 줄로 말하며 대본의 고친 줄도 그 글이 된다', () => {
  const lesson = sample.s1e05.lesson;
  const line = find(lesson, 's1e05-a3'), revised = find(lesson, 'script-2');
  const before = itemFor(line, where('idol'));
  assert.equal(before.id, 's1e05-a3');
  assert.ok(!before.pickOf);
  assert.equal(itemFor(revised, where('idol')).lines[1].text, bank.get('s1e05-a3').line, '고르기 전의 고친 줄은 첫 후보다');
  const picked = { 's1e05-a3': line.candidates[1] };
  const after = itemFor(line, where('idol', 'rivet', { picked }));
  assert.deepEqual([after.id, after.pickOf, after.text, after.take], ['s1e05-a3-c2', 's1e05-a3', bank.get('s1e05-a3-c2').line, true]);
  assert.equal(itemFor(revised, where('idol', 'rivet', { picked })).lines[1].text, bank.get('s1e05-a3-c2').line);
  assert.equal(itemFor(revised, where('idol', 'rivet', { picked })).lines[0].text, '서울 생활은 매우 만족스럽습니다.', '그은 줄은 그대로다');
  const ids = spokenLines(lesson, where('idol', 'rivet', { picked })).map((x) => x.id);
  assert.ok(ids.includes('s1e05-a3-c2') && !ids.includes('s1e05-a3'), '보내는 줄 목록에는 고른 후보만');
  assert.equal(promptOf(lesson, where('idol', 'rivet', { picked }), 's1e05-a3-c2').id, 'harin-2', '다시 하기의 들머리는 「서울, 어때요?」');
});

test('합격 뒤의 다리 줄은 방향이 있을 때만 보이고, 시즌 목표는 문의 글 하나다', () => {
  const lesson = sample.s1e05.lesson, bridge = find(lesson, 'harin-bridge'), goal = find(lesson, 'season-goal');
  assert.deepEqual(BRIDGES, { 아이돌로: 'toIdol', 배우로: 'toActor' });
  for (const none of [null, undefined, '', 'toIdol', 'constructor']) {
    const got = itemFor(bridge, where('idol', 'rivet', { bridge: none }));
    assert.ok(got.skip, String(none));
    assert.ok(!spokenLines(lesson, where('idol', 'rivet', { bridge: none })).some((x) => x.id === 'harin-bridge'), '말한 줄에도 들지 않는다');
  }
  assert.deepEqual([itemFor(bridge, where('idol', 'rivet', { bridge: '아이돌로' })).text, itemFor(bridge, where('idol', 'rivet', { bridge: '아이돌로' })).bridgeWay], ['결국 무대로 가는구나.', '아이돌로']);
  assert.equal(itemFor(bridge, where('actor', 'rivet', { bridge: '배우로' })).text, '결국 카메라 앞이구나.');
  assert.equal(itemFor(bridge, where('actor', 'rivet', { bridge: '배우로' })).speaker, 'harin');
  assert.deepEqual(itemFor(goal, where('actor')).goalText, goal.byDream.actor);
  assert.deepEqual(itemFor(goal, where('idol')).goalText, goal.byDream.idol);
  assert.deepEqual(itemFor(goal, where(undefined)).goalText, goal.byDream.idol);
  // 4화: 유리벽 너머의 말은 팀의 리더 목소리, 속말은 이름을 채운다
  const far = find(sample.s1e04.lesson, 'leader-far');
  assert.deepEqual([itemFor(far, where('idol', 'noctin')).speaker, itemFor(far, where('idol', 'noctin')).far], ['leader-noctin', true]);
});

test('꼴 검사: 4화와 5화의 새 꼴에서 어긋나면 막는다', () => {
  const bad = (ep, change, pattern) => { const f = copy(ep); change(f.lesson, f); assert.throws(() => checkStoryLesson(f), pattern, pattern.source); };
  bad('s1e05', (l) => { find(l, 's1e05-a3').candidates.pop(); }, /고칠 대사 후보가 셋이 아니다/u);
  bad('s1e05', (l) => { find(l, 's1e05-a3').candidates[0].id = 's1e05-a3-c2'; }, /첫 후보의 id가 줄 id와 다르다/u);
  bad('s1e05', (l) => { find(l, 's1e05-a3').text = '다른 글'; }, /줄 자체의 text가 첫 판과 다르다/u);
  bad('s1e05', (l) => { delete find(l, 's1e05-8').byCell['actor.seonbae.noctin']; }, /actor\.seonbae\.noctin: 학생 칸이 없다/u);
  bad('s1e05', (l) => { find(l, 's1e05-8').reaskBy = 'harin'; }, /받는 자리가 되묻는다/u);
  bad('s1e05', (l) => { find(l, 's1e05-9').from = 'harin'; }, /받는 자리가/u);
  bad('s1e05', (l) => { delete l.scenes[6].roomScene; }, /방 줄이 roomScene이 있는 장면 밖에 있다/u);
  bad('s1e05', (l) => { l.scenes[6].roomScene.lines.reverse(); }, /방 줄이 대본 차례와 다르다/u);
  bad('s1e05', (l) => { delete l.members; }, /방 멤버\(lesson\.members\)가 없다/u);
  bad('s1e05', (l) => { delete l.members.noctin.partner; }, /members\.noctin\.partner: 없다/u);
  bad('s1e05', (l) => { delete find(l, 's1e05-r1').names; }, /방의 첫 줄에 방 이름\(names\)이 없다/u);
  bad('s1e05', (l) => { find(l, 's1e05-r1').members = { from: 5, to: 4 }; }, /인원 표시가/u);
  bad('s1e05', (l) => { find(l, 's1e05-r2').message.kind = 'sticker'; }, /방 글의 갈래가/u);
  bad('s1e05', (l) => { find(l, 's1e05-r1').message.from = 'leader'; }, /방 알림에 쓴 사람이 있다/u);
  bad('s1e05', (l) => { delete find(l, 's1e05-r7').message.title; }, /s1e05-r7 rivet idol 제목/u);
  bad('s1e05', (l) => { find(l, 's1e05-r3').message.title = { ko: '제목', en: 't', mn: 't' }; }, /제목은 공지와 카드에만 둔다/u);
  bad('s1e05', (l) => { find(l, 's1e05-r2').message.byDream.actor.photo = 'x'; }, /title, text, meaning, meaningMn만 덮는다/u);
  bad('s1e05', (l) => { l.reasks.leader[0].audio = null; }, /방 멤버의 되묻기에 소리 칸이 있다/u);
  bad('s1e05', (l) => { const items = l.scenes[6].items; items.splice(items.length - 1, 0, items.splice(items.length - 1, 1)[0]); items.push({ ...find(l, 's1e05-r11'), id: 's1e05-r12' }); }, /멤버 색 뒤에 방 줄이 있다/u);
  bad('s1e05', (l) => { l.scenes[6].items.at(-1).colors[1].hex = 'yellow'; }, /#RRGGBB/u);
  bad('s1e05', (l) => { l.scenes[6].items.at(-1).colors[1].id = 'coral'; }, /색 이름이 겹친다/u);
  bad('s1e05', (l) => { const color = l.scenes[6].items.pop(); l.scenes[0].items.push(color); }, /멤버 색이 방 줄 뒤에 있지 않다/u);
  bad('s1e05', (l) => { find(l, 'jung-pass').event = 'fail'; }, /모르는 일/u);
  bad('s1e05', (l) => { delete find(l, 'jung-pass').event; }, /다리 줄 앞에 합격 전화/u);
  bad('s1e05', (l) => { find(l, 'harin-bridge').text = '덤'; }, /다리 줄에 갈래 밖의 대사가 있다/u);
  bad('s1e05', (l) => { delete find(l, 'season-goal').byDream; }, /시즌 목표에 문마다의 글/u);
  bad('s1e05', (l) => { find(l, 'script-2').lines[1].of = 's1e05-1'; }, /of는 앞서 나온 고르기 학생 줄을/u);
  bad('s1e05', (l) => { find(l, 'script-2').lines[0].role = 'title'; }, /줄 구실이 line, struck, revised가 아니다/u);
  bad('s1e05', (l) => { find(l, 'script-2').margin[0].by = 'nobody'; }, /모르는 역/u);
  bad('s1e05', (l) => { l.scenes[7].goal = 's1e05-1'; }, /다시 할 줄이 goalLine과 다르다/u);
  bad('s1e05', (l) => { l.card.lines.pop(); }, /5줄이 아니다/u);
  bad('s1e04', (l) => { find(l, 's1e04-a3').take = 'yes'; }, /해 보는 30초 표시가 true가 아니다/u);
  bad('s1e04', (l) => { find(l, 'leader-far').far = 1; }, /유리벽 너머 표시가 true가 아니다/u);
  bad('s1e04', (l) => { delete find(l, 'mom-call').caller; }, /건 사람/u);
  bad('s1e04', (l) => { find(l, 'harin-dm').kind = 'sms'; }, /friends, class, dm이 아니다/u);
  bad('s1e04', (l) => { delete find(l, 'script-margin').lines; delete find(l, 'script-margin').margin; }, /대본 줄도 여백 글도 없다/u);
  bad('s1e04', (l) => { find(l, 'inner-1').inner = { text: '속말' }; }, /meaning가 없다/u);
  bad('s1e04', (l) => { l.card.lines.push(l.card.lines[0]); }, /3줄이 아니다/u);
  bad('s1e04', (l) => { find(l, 's1e04-1').room = true; }, /방의 학생 줄이 roomScene이 있는 장면 밖에 있다|받는 자리가/u);
});

test('가짜 통로(5화): 합격, 방 초대, 방 첫 대화, 멤버 색을 진도 기록의 차례대로 받고 같은 값은 다시 불러도 된다', async () => {
  const app0 = { call: '언니', team: 'rivet', addr: '언니' };
  const idol = createFakeHost({ ep: 's1e05', scene: 1, application: app0 });
  const { host } = idol;
  assert.deepEqual(Object.keys(host).filter((k) => typeof host[k] === 'function').sort(), ['finish', 'memberColor', 'open', 'ownLine', 'pass', 'road', 'roomDone', 'roomInvite', 'sceneEnd']);
  assert.equal((await host.open()).door, null);
  assert.deepEqual(await host.roomInvite(), { ok: false, reason: '합격없음' });
  assert.deepEqual(await host.memberColor('coral'), { ok: false, reason: '합격없음' });
  assert.deepEqual(await host.pass(), { ok: true, door: 'idol', bridge: null });
  assert.deepEqual(await host.pass(), { ok: true, door: 'idol', bridge: null }, '다시 불러도 같은 문');
  assert.deepEqual(await host.roomDone({ model: {} }), { ok: false, reason: '초대없음' });
  assert.deepEqual(await host.memberColor('coral'), { ok: false, reason: '첫대화없음' });
  assert.deepEqual((await host.finish()).reason, '초대없음');
  assert.deepEqual(await host.roomInvite(), { ok: true });
  assert.deepEqual(await host.roomInvite(), { ok: true });
  assert.deepEqual(await host.roomDone({ model: { 's1e05-8': '언니, 잘 부탁드려요! 내일 3시에 갈게요.' } }), { ok: true });
  assert.deepEqual((await host.finish()).reason, '멤버색없음');
  assert.deepEqual(await host.memberColor('violet'), { ok: false, reason: '모르는색' });
  assert.deepEqual(await host.memberColor('lime'), { ok: true });
  assert.deepEqual(await host.memberColor('lime'), { ok: true }, '같은 색은 그대로');
  assert.deepEqual(await host.memberColor('coral'), { ok: false, reason: '이미고름' });
  assert.equal(idol.state.memberColor, 'lime');
  assert.equal((await host.finish()).result, 'account');
  assert.deepEqual(idol.calls.filter((c) => c.name === 'roomDone').at(-1).model, { 's1e05-8': '언니, 잘 부탁드려요! 내일 3시에 갈게요.' });

  // 배우 문: 멤버 색이 없고 마칠 수 있다. 다리는 첫 오디션의 꿈과 문이 다를 때만
  const actor = createFakeHost({ ep: 's1e05', dream: 'actor', firstAudition: 'idol', application: app0 });
  await actor.host.open();
  assert.deepEqual(await actor.host.pass(), { ok: true, door: 'actor', bridge: '배우로' });
  await actor.host.roomInvite(); await actor.host.roomDone({ model: {} });
  assert.deepEqual(await actor.host.memberColor('coral'), { ok: false, reason: '배우문' });
  assert.equal((await actor.host.finish()).result, 'account');
  const back = createFakeHost({ ep: 's1e05', dream: 'idol', firstAudition: 'actor', application: app0 });
  await back.host.open();
  assert.equal((await back.host.pass()).bridge, '아이돌로');
  // 막힌 대답은 아무것도 적지 않는다. 이어 하기로 들어온 판의 open은 적힌 문을 준다
  const stuck = createFakeHost({ ep: 's1e05', application: app0, answers: { pass: ['저장못함', 'ok'] } });
  await stuck.host.open();
  assert.deepEqual(await stuck.host.pass(), { ok: false, reason: '저장못함' });
  assert.equal(stuck.state.door, null);
  assert.equal((await stuck.host.pass()).ok, true);
  const resumed = createFakeHost({ ep: 's1e05', scene: 7, door: 'actor', application: app0, joined: { roomInvite: true } });
  assert.equal((await resumed.host.open()).door, 'actor');
  // 4화 통로에는 문 넷이 없고, 장면은 여섯이다
  const fourth = createFakeHost({ ep: 's1e04', application: app0 });
  assert.ok(!('pass' in fourth.host) && !('memberColor' in fourth.host) && !('apply' in fourth.host));
  await fourth.host.open();
  assert.equal((await fourth.host.sceneEnd({ scene: 5, said: 1 })).ok, true);
  assert.equal((await fourth.host.sceneEnd({ scene: 6, said: 0 })).ok, false, '마지막 장면은 sceneEnd로 적지 않는다');
});

test('화면 글: 4화와 5화의 글도 세 언어의 열쇠가 같고 금지한 말이 없으며, 색 이름에 맞는 조사를 붙인다', () => {
  for (const ep of ['s1e04', 's1e05']) {
    const mine = wordsOf(ep);
    assert.notEqual(mine, WORDS);
    const shape = (v) => (typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);
    assert.deepEqual(shape(mine.en), shape(mine.ko));
    assert.deepEqual(shape(mine.mn), shape(mine.ko));
    const walk = (v, at, out = []) => { if (typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`, out); else out.push([at, typeof v === 'function' ? [0, 1, 2, 13].map((n) => v(n)).join(' ') : v]); return out; };
    for (const [at, text] of walk(mine, ep)) {
      assert.ok(text.trim(), at);
      assert.ok(!/[·—–]/u.test(text), `${at}: 가운뎃점이나 줄표가 있다 「${text}」`);
      assert.ok(!/\b[1-6]급|TOPIK|점수|합격|undefined|null|NaN|\bAI\b|서버|판정|테이크/u.test(text), `${at}: 화면에 쓰지 않는 말이 있다 「${text}」`);
    }
    assert.match(mine.ko.start, new RegExp(`^${ep.at(-1)}화`, 'u'));
    assert.match(mine.ko.stop.앞화안마침, new RegExp(`^${Number(ep.at(-1)) - 1}화를 마치면 ${ep.at(-1)}화가`, 'u'));
  }
  assert.deepEqual(['코랄', '레몬', '라임'].map(WORDS.ko.colorPick), ['코랄로 정하기', '레몬으로 정하기', '라임으로 정하기']);
  for (const key of ['pass', 'room', 'roomDone', 'color']) for (const lang of ['ko', 'en', 'mn']) assert.ok(WORDS[lang].doorFail[key], `${lang} ${key}`);
  assert.equal(SEATS.length, 4);
});

test('이름이 없는 학생증: 5화 방의 이름 자리는 부르지 않는 글로 바뀌고, 2화의 글은 그대로다', () => {
  const no = (ko, en, mn) => [fillText(ko, ''), fillMeaning(en, '', 'me'), fillMeaning(mn, '', 'би')];
  assert.deepEqual(no('카린 님이 {이름} 님을 초대했습니다', 'Karin invited {name}.', 'Карин чатад урилаа: {name}'), ['카린 님이 나를 초대했습니다', 'Karin invited me.', 'Карин чатад урилаа: би']);
  assert.deepEqual(no('{이름} 왔다! 내일 3시 연습실이야.', "{name}'s here! Practice room, 3 o'clock tomorrow.", '{name} ирлээ! Маргааш 3 цагт бэлтгэлийн өрөөнд.'), ['왔다! 내일 3시 연습실이야.', "You're here! Practice room, 3 o'clock tomorrow.", 'Ирлээ! Маргааш 3 цагт бэлтгэлийн өрөөнд.']);
  assert.deepEqual(no('{이름}! 나 연습실 문간에서 인사했던 사람.', "{name}! It's me, the one who said hi.", '{name}! Би бэлтгэлийн өрөөний үүдэнд мэндэлсэн хүн байна.'), ['나 연습실 문간에서 인사했던 사람.', "It's me, the one who said hi.", 'Би бэлтгэлийн өрөөний үүдэнд мэндэлсэн хүн байна.']);
  assert.deepEqual(no('주연 {이름}\n학교 방송국 6부작 웹드라마', 'Lead: {name}\nA six-episode web drama', 'Гол дүрд: {name}\nСургуулийн'), ['주연 나\n학교 방송국 6부작 웹드라마', 'Lead: me\nA six-episode web drama', 'Гол дүрд: би\nСургуулийн']);
  assert.equal(fillText('{이름} 왔다!', '사라'), '사라 왔다!');
  assert.equal(fillMeaning("{name}'s here!", 'Sara', 'me'), "Sara's here!");
  assert.equal(fillText('네. 먹었어요. {이름} 씨는요?', ''), '네. 먹었어요. 학생은요?');
  assert.equal(fillText('예비 3번: {이름}', null), '예비 3번: 나');
});

test('진짜 강의(있으면): 4화와 5화의 꼴 검사를 통과하고, 방의 학생 줄은 은행의 여덟 칸을 모두 갖는다', { skip: !real.s1e04 && !real.s1e05 && '진짜 강의가 아직 없다(빌드 전)' }, () => {
  for (const [ep, file] of Object.entries(real)) {
    if (!file) continue;
    checkStoryLesson(file);
    const students = file.lesson.scenes.flatMap((s) => s.items ?? []).filter((x) => x.type === 'student');
    for (const form of students.flatMap(studentForms)) assert.ok(bank.has(form.id), `${ep} ${form.id}`);
    // 재생기가 진도 띠에 미리 알리는 보임 수(screen.mjs PLAYS)는 이야기 장면의 내 줄 + 다시 하기 1 + 처음 보는 대사 2다
    const told = Number(readFileSync(new URL('./screen.mjs', import.meta.url), 'utf8').match(new RegExp(`${ep}: \\{ n: \\d, presentations: (\\d+)`, 'u'))?.[1]);
    assert.equal(told, students.length + 3, `${ep} 보임 수`);
    if (ep === 's1e05') {
      const rooms = students.filter((x) => x.room);
      assert.deepEqual(rooms.map((x) => x.id), ['s1e05-8', 's1e05-9', 's1e05-10', 's1e05-11']);
      for (const x of rooms) assert.deepEqual(Object.keys(x.byCell).sort(), [...CELLS].sort(), x.id);
      assert.equal(file.lesson.scenes.findIndex((s) => s.roomScene) + 1, 7, '방은 7번 장면');
      assert.ok(file.lesson.scenes[4].items.some((x) => x.event === 'pass'), '합격 전화는 5번 장면');
    }
  }
});

test('이어 하기로 말투를 잊은 창(6화): 고른 후보로 적힌 말도 견주어, 이번에 하지 않은 말투의 옛 줄을 가려낸다', () => {
  const { lesson } = JSON.parse(readFileSync(new URL('../world-lesson-s1e06.json', import.meta.url), 'utf8'));
  const where = { dream: 'idol', team: 'rivet', cell: 'idol.eonni.rivet', student: { name: '사라', nameEn: 'SARA', from: '몽골' }, chosen: {}, picked: {} };
  const at = (n) => [{ at: n }];
  // 앞 판은 반말(두 번째 후보), 이번 판은 존댓말
  const before = { 's1e06-a5-c2': at(1), 's1e06-a6-c2': at(2), 's1e06-a7': at(3), 's1e06-a8': at(4), 's1e06-a5-yo-c2': at(11), 's1e06-a6-yo-c2': at(12) };
  for (const id of ['s1e06-a5', 's1e06-a5-c2', 's1e06-a6-c2', 's1e06-a7', 's1e06-a8']) assert.equal(offBranch(lesson, where, before, id), true, id);
  for (const id of ['s1e06-a5-yo-c2', 's1e06-a6-yo-c2', 's1e06-a7-yo', 's1e06-8', 's1e06-a2-c2']) assert.equal(offBranch(lesson, where, before, id), false, id);
  // 이 창에서 말투를 골랐으면 줄 목록이 이미 그 갈래뿐이다
  assert.equal(offBranch(lesson, { ...where, chosen: { register: 'jon' } }, before, 's1e06-a7'), false);
});

test('시험용 가짜 통로가 아는 고친 대사의 이름은 재생기의 것과 같다', () => { assert.deepEqual(FAKE_LINES, OWN_LINES); });

test('한 번 더 카드에는 까닭을 말한 문장만 내 말로 띄운다(6화): 엄마에게 한 말을 옮긴 문장은 띄우지 않는다', () => {
  const { lesson } = JSON.parse(readFileSync(new URL('../world-lesson-s1e06.json', import.meta.url), 'utf8'));
  let again = null;
  JSON.stringify(lesson, (k, v) => { if (v?.retake?.of === 's1e06-a8') again = v; return v; });
  const words = again.retake.any;
  assert.equal(sentenceWith('엄마한테는 공부하러 왔다고 했어.', words), null);
  assert.equal(sentenceWith('엄마한테는 공부하려고 왔다고 말했어.', words), null);
  assert.equal(sentenceWith('엄마한테는 공부하러 왔다고 했어. 사실 연기하고 싶어서 왔어.', words), '사실 연기하고 싶어서 왔어.');
  assert.equal(sentenceWith('엄마한테는 공부하러 왔다고 했는데 사실 무대에 서고 싶어서 왔어', words), '엄마한테는 공부하러 왔다고 했는데 사실 무대에 서고 싶어서 왔어');
  assert.equal(sentenceWith('사실 노래하러 왔어', words), '사실 노래하러 왔어');
  // 옮긴 말의 동사가 달라도 옮긴 말이고, 까닭이 옮긴 말보다 앞에 있어도 까닭이다
  for (const told of ['엄마한테는 공부하러 왔다고 거짓말했어.', '엄마한테는 공부하러 왔다고 그냥 둘러댔어.', '엄마한테는 공부하고 싶어서 한국에 왔다고 했어', '엄마한테는 공부가 꿈이라고 했어']) assert.equal(sentenceWith(told, words), null, told);
  for (const own of ['사실 연기하고 싶어서 왔는데 엄마한테는 공부하러 왔다고 했어.', '연기하고 싶어서 왔다고 말 못 했어', '연기하고 싶어서 왔다고 엄마한테 말 못 했어.', '늘 연기하고 싶었다고 생각했어.', '그때부터 무대에 서고 싶었다고 나는 확신했어.', '사실 연기하러 왔고 엄마한테는 공부하러 왔다고 했어', '나는 연기하고 싶어서 왔다고 말하고 싶어.']) assert.equal(sentenceWith(own, words), own, own);
});
