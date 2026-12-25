// node experiences/synk-level/qa/teach.mjs [장면 이름 앞글자,…]
// 짧은 글을 AI 선생님에게 보여 주는 화면을 진짜 원고와 가짜 답으로 눌러 본다. 서버는 부르지 않는다.
// 설계(docs/한국어앱_AI선생님_설계_20261222.md)의 갈래마다 공부가 막히지 않고 끝나는지, 무엇을 몇 번 보냈는지를 본다. 캡처는 .tmp/synk-level-teach-qa/에 남긴다.
import assert from 'node:assert/strict';
import { stepsOf } from '../lib/steps.mjs';
import { buildBank } from '../tools/build-teacher-bank.mjs';
import { packUnit } from '../tools/pack-units.mjs';
import { again, run, shot, stored } from './kit.mjs';
import { at, btn, giveSound, walker } from './walk.mjs';

const units = giveSound(['u13', 'u14'].map((name) => packUnit(name).data)), walk = walker(units), { hash } = buildBank();
const GAP = 'u13-04', NOTE = 'u13-12', CHART = 'u13-16'; // 13과 1일, 3일, 4일의 쓰기
const MINE = { [GAP]: ['더 만들고자 해요', '내 주세요'], [NOTE]: ['다음 주 월요일부터 두 주 동안 아침 샌드위치를 더 많이 팔아요. 월요일에는 30개, 금요일에는 20개를 만들어요. 주문은 카운터에서 받고, 샌드위치는 창가에서 줘요.'], [CHART]: ['지난 학기에는 월요일과 금요일에 샌드위치를 10개씩 준비했다. 이번 학기에는 월요일에 30개를, 금요일에 20개를 준비한다. 두 요일이 모두 늘었는데 월요일이 더 많다.'] };
const COVERS = { [GAP]: ['b1.m1', 'b2.m1'], [NOTE]: ['m1', 'm2', 'm3', 'm4', 'm5'], [CHART]: ['m1', 'm2', 'm3', 'm4'] };
const good = (id, fixes = [], missing = []) => ({ accountId: 'qa', status: 'ok', resend: false, covers: COVERS[id].map((x) => ({ id: x, ok: !missing.includes(x) })), fixes });
const FIXES = { [GAP]: [{ at: 1, from: '해요', to: '합니다', rule_id: 'u13/g01' }, { at: 2, from: '주세요', to: '주십시오', rule_id: null }], [NOTE]: [{ at: 3, from: '줘요', to: '드려요', rule_id: null }], [CHART]: [{ at: 2, from: '30개를,', to: '30개,', rule_id: null }, { at: 3, from: '늘었는데', to: '늘었으며', rule_id: 'u13/g03' }, { at: 3, from: '더 많다', to: '더 많이 늘었다', rule_id: null }] };

/** 쪽에 심는 가짜 통로. answers는 고침을 부를 때마다 차례로 줄 답: { code, data } | 'throw' 끊김 | 'never' 답이 안 옴 | 'hold' 쪽에서 풀어 줄 때까지 기다림 */
function fake({ answers, open, left, hash: content_hash, login, slow }) {
  const note = (x) => sessionStorage.setItem('보낸것', JSON.stringify([...JSON.parse(sessionStorage.getItem('보낸것') ?? '[]'), x]));
  const real = window.setTimeout; window.setTimeout = (fn, ms, ...rest) => real(fn, ms === 95000 && answers.includes('never') ? 1200 : ms, ...rest);
  window.synkTeacherLink = {
    post: login === 'none' ? null : async (where, body) => {
      note({ where, body });
      if (body.action === 'status') { if (slow) await new Promise((r) => { window.tell = r; }); return where === 'world-teacher' ? { status: 200, data: { accountId: 'qa', open: { fix: open, talk: false }, content_hash, left: { fix: left, talk: 0 } } } : { status: 200, data: { accountId: 'qa', enabled: false } }; }
      const n = JSON.parse(sessionStorage.getItem('보낸것')).filter((x) => x.body.action === 'fix').length, a = answers[Math.min(n, answers.length) - 1];
      if (a === 'throw') throw new TypeError('끊김');
      if (a === 'never') return new Promise(() => {});
      if (a.hold) await new Promise((r) => { window.release = r; });
      return { status: a.code ?? 200, data: a.data };
    },
    login: () => note({ where: 'login', body: {} }),
  };
}
const begin = (id, { answers = [{ data: good(id, FIXES[id]) }], open = true, left = 2, login = null, slow = false, words, ...o } = {}) => walk.start({ done: Number(id.slice(4)) - 1, init: [fake, { answers, open, left, hash, login, slow }], ...o });
const sent = async (s, action = 'fix') => (await s.page.evaluate(() => JSON.parse(sessionStorage.getItem('보낸것') ?? '[]'))).filter((x) => (action === 'login' ? x.where === 'login' : x.body.action === action));
const title = (s) => s.page.evaluate(() => (document.querySelector('.todo') ?? document.querySelector('#sky h1')).textContent.replace(/\u00a0/g, ' ').replace(/\u2060/g, ''));
const quietBtn = (s) => s.page.locator('.dock .btn.quiet').first();
/** 오늘 화면에서 글을 다 쓰고 「다 썼어요」까지 */
async function write(s, id, mine = MINE[id]) {
  const { page } = s;
  await btn(page).click(); await page.waitForSelector('.study[data-kind=brief]'); await btn(page).click(); await page.waitForSelector('.study[data-kind=write]');
  if (id === GAP) for (const [n, text] of mine.entries()) await page.locator('.slot textarea').nth(n).fill(text); else await page.fill('.writer textarea', mine[0]);
  await btn(page).click(); await page.waitForSelector('.study[data-kind=fix]');
}
const asks = (s) => s.page.waitForSelector('.facts.terms');
/** 스스로 확인하는 물음부터 끝까지. 선생님이 고친 뒤(taught)면 모범 답만 남는다 */
async function finish(s, id, taught = false) {
  const { page } = s, { task } = stepsOf(units, id).at(-1);
  if (taught) await btn(page).click(); else for (let c = 0; c < task.check.length; c += 1) { assert.equal(await page.locator('.facts.terms, .edit').count(), 0); await btn(page).click(); }
  await btn(page).click(); await at(page, 'today');
  const kept = await stored(page);
  assert.deepEqual([kept.now, kept.done.includes(id)], [null, true], '공부가 끝나고 쓰던 글은 지워진다');
}

const scenes = {};
// 세 과제를 크기와 말마다: 묻기 → 기다림 → 고친 문장 → 모범 답 → 끝
const SIZES = { ko: [[320, 568], [390, 664], [390, 844], [768, 1024], [1024, 768], [1280, 640], [1440, 900]], en: [[360, 740], [390, 844], [1440, 900]], mn: [[320, 568], [390, 844], [1440, 900]] };
for (const [lang, sizes] of Object.entries(SIZES)) for (const size of sizes) for (const [name, id] of [['빈칸', GAP], ['공지', NOTE], ['표', CHART]]) scenes[`${name}-${lang}-${size.join('x')}`] = async () => {
  const s = await begin(id, { lang, size, answers: [{ hold: true, data: good(id, FIXES[id], { [GAP]: ['b1.m1'], [NOTE]: ['m1'] }[id]) }] }), { page } = s, bad = [], see = async (x) => bad.push(...await shot(s, `${name}-${x}`, lang));
  await write(s, id); await asks(s); await see('1묻기');
  assert.equal((await sent(s)).length, 0, '보내기를 누르기 전에는 글이 나가지 않는다');
  await btn(page).click(); await page.waitForSelector('[role=status].heed'); await see('2기다림');
  await page.evaluate(() => window.release()); await page.waitForSelector('.edit');
  assert.equal(await page.locator('.big strong').innerText(), String(FIXES[id].length));
  assert.equal(await page.locator('.edit .use').count(), new Set(FIXES[id].map((f) => f.rule_id).filter(Boolean)).size, '문형 풀이는 배운 것에만 붙는다');
  assert.equal(await page.locator('.seen .no').count(), id === CHART ? 0 : 1);
  await see('3고친문장');
  await page.locator('#pane .body').evaluate((el) => { el.scrollTop = 1e5; }); await see('4고친문장아래');
  const [{ body }] = await sent(s);
  assert.deepEqual([body.texts, body.task_id, body.consent, body.lang], [MINE[id], `u13-${{ [GAP]: 1, [NOTE]: 3, [CHART]: 4 }[id]}`, 'send-once', lang]);
  await btn(page).click(); await see('5모범답');
  await btn(page).click(); await at(page, 'today');
  assert.deepEqual([(await stored(page)).done.includes(id), (await stored(page)).now], [true, null]);
  return { s, bad };
};

// 못 받는 갈래: 까닭을 한 번 보이고 스스로 고치는 길로 끝난다. 다시 보내지 않는다
const no = (status, more = {}) => [{ data: { accountId: 'qa', status, ...more } }];
const LOST = { 꺼짐: no('off'), 횟수: no('limit'), 금액: no('budget'), 원고다름: no('stale'), 처리중: no('busy'), 이미답함: no('done_before'), 결과모름: no('unavailable', { resend: false }), 모르는답: no('새 갈래'), 서버오류: [{ code: 500, data: null }], 앞문막힘: [{ code: 429, data: { status: 'ok' } }], 끊김: ['throw'], 답없음: ['never'], 깨진답: [{ data: { accountId: 'qa', status: 'ok', covers: null, fixes: 'x' } }], 다른계정: [{ data: { ...good(NOTE), accountId: '다른 사람' } }], 빈답: [{ data: null }] };
for (const [name, answers] of Object.entries(LOST)) scenes[`못받음-${name}`] = async () => {
  const s = await begin(NOTE, { answers }), { page } = s;
  await write(s, NOTE); await asks(s); const asked = await title(s);
  await btn(page).click(); await page.waitForFunction(() => !document.querySelector('[role=status].heed') && document.querySelectorAll('.dock .btn').length === 1);
  assert.notEqual(await title(s), asked); assert.equal(await page.locator('.sheet').textContent(), MINE[NOTE][0], '쓴 글은 그대로다');
  const bad = await shot(s, `못받음-${name}`);
  await btn(page).click(); await finish(s, NOTE);
  assert.equal((await sent(s)).length, 1);
  return { s, bad };
};
scenes['로그인이풀림'] = async () => {
  const s = await begin(NOTE, { answers: [{ code: 401, data: null }, { data: good(NOTE, FIXES[NOTE]) }] }), { page } = s;
  await write(s, NOTE); await asks(s); await btn(page).click(); await page.waitForFunction(() => !document.querySelector('.heed[role]') && !document.querySelector('.terms'));
  assert.equal(await page.locator('.dock .btn').count(), 2);
  const bad = await shot(s, '로그인');
  await btn(page).click(); assert.equal((await sent(s, 'login')).length, 1);
  // 로그인하고 돌아왔다. 쓴 글이 그대로 있고 다시 보낼 수 있다
  await again(page); await btn(page).click(); await asks(s);
  assert.equal(await page.locator('.sheet').textContent(), MINE[NOTE][0]);
  await btn(page).click(); await page.waitForSelector('.edit'); await finish(s, NOTE, true);
  return { s, bad };
};
scenes['로그인하지않고잇는다'] = async () => {
  const s = await begin(NOTE, { answers: [{ code: 401, data: null }] });
  await write(s, NOTE); await asks(s); await btn(s.page).click(); await s.page.waitForFunction(() => document.querySelector('.study') && !document.querySelector('.heed[role], .terms'));
  await quietBtn(s).click(); await finish(s, NOTE);
  return { s, bad: [] };
};
const BUSY = { data: { accountId: 'qa', status: 'unavailable', resend: true } };
const blocked = (s) => s.page.waitForFunction(() => !document.querySelector('.heed[role], .terms'));
scenes['막힘-다시보내서받음'] = async () => {
  const s = await begin(NOTE, { answers: [BUSY, { data: good(NOTE, FIXES[NOTE]) }] }), { page } = s;
  await write(s, NOTE); await asks(s); await btn(page).click(); await blocked(s);
  assert.equal(await page.locator('.dock .btn').count(), 2);
  const bad = await shot(s, '막힘');
  await btn(page).click(); await page.waitForSelector('.edit');
  const [a, b] = await sent(s); assert.notEqual(a.body.request_id, b.body.request_id, '다시 보낼 때는 새 요청 번호다');
  await finish(s, NOTE, true);
  return { s, bad };
};
scenes['막힘-두번'] = async () => {
  const s = await begin(NOTE, { answers: [BUSY] }), { page } = s;
  await write(s, NOTE); await asks(s); await btn(page).click(); await blocked(s); await btn(page).click();
  await page.waitForFunction(() => !document.querySelector('.heed[role]') && document.querySelectorAll('.dock .btn').length === 1);
  const bad = await shot(s, '두번막힘');
  await btn(page).click(); await finish(s, NOTE); assert.equal((await sent(s)).length, 2);
  return { s, bad };
};
scenes['막힘-이어가기'] = async () => {
  const s = await begin(NOTE, { answers: [BUSY] });
  await write(s, NOTE); await asks(s); await btn(s.page).click(); await blocked(s); await quietBtn(s).click(); await finish(s, NOTE);
  assert.equal((await sent(s)).length, 1);
  return { s, bad: [] };
};
scenes['보내지않는다'] = async () => {
  const s = await begin(CHART);
  await write(s, CHART); await asks(s); await quietBtn(s).click(); await finish(s, CHART);
  assert.equal((await sent(s)).length, 0);
  return { s, bad: [] };
};
scenes['기다리지않는다'] = async () => {
  const s = await begin(NOTE, { answers: [{ hold: true, data: good(NOTE, FIXES[NOTE]) }] }), { page } = s;
  await write(s, NOTE); await asks(s); await btn(page).click(); await page.waitForSelector('.heed[role]'); await quietBtn(s).click();
  const now = await title(s); await page.evaluate(() => window.release()); await page.waitForTimeout(300);
  assert.equal(await title(s), now, '늦게 온 답이 고치던 화면을 바꾸지 않는다');
  await finish(s, NOTE);
  return { s, bad: [] };
};
scenes['기다리지않고다음공부에서보낸다'] = async () => {
  // 두 쓰기 공부 사이의 것은 다 끝낸 기록으로 연다
  const done = walk.doneTo(15).filter((id) => id !== NOTE), s = await begin(NOTE, { more: { done }, answers: [{ hold: true, data: good(NOTE, FIXES[NOTE]) }, { data: good(CHART, FIXES[CHART]) }] }), { page } = s;
  await write(s, NOTE); await asks(s); await btn(page).click(); await page.waitForSelector('.heed[role]'); await quietBtn(s).click(); await finish(s, NOTE);
  await write(s, CHART); await asks(s); await btn(page).click(); await page.waitForSelector('.edit', { timeout: 5000 });
  const now = await title(s); await page.evaluate(() => window.release()); await page.waitForTimeout(300);
  assert.equal(await title(s), now, '앞 공부의 늦은 답이 이 공부에 오지 않는다');
  assert.equal((await sent(s)).length, 2); await finish(s, CHART, true);
  return { s, bad: [] };
};
// 고침이 이상해도 엉뚱한 자리를 고치지 않는다
const ODD = { 없는자리: [{ at: 9, from: '줘요', to: '드려요', rule_id: null }], 두번나오는말: [{ at: 1, from: '두', to: '세', rule_id: null }, { at: 2, from: '요일에는', to: '요일엔', rule_id: 'u99/g01' }], 빼는말: [{ at: 1, from: '아침 ', to: '', rule_id: null }, { at: 9, from: '더', to: '', rule_id: null }], 겹치는고침: [{ at: 3, from: '창가에서 줘요', to: '창가에서 드려요', rule_id: null }, { at: 3, from: '줘요', to: '드려요', rule_id: null }] };
for (const [name, fixes] of Object.entries(ODD)) scenes[`이상한고침-${name}`] = async () => {
  const s = await begin(NOTE, { answers: [{ data: good(NOTE, fixes) }] });
  await write(s, NOTE); await asks(s); await btn(s.page).click(); await s.page.waitForSelector('.edit');
  assert.equal(await s.page.locator('.edit').count(), fixes.length);
  const bad = await shot(s, `이상한고침-${name}`);
  await finish(s, NOTE, true);
  return { s, bad };
};
for (const [lang, size] of [['ko', [390, 844]], ['mn', [320, 568]], ['en', [1440, 900]]]) scenes[`고침없음-${lang}`] = async () => {
  const s = await begin(CHART, { lang, size, answers: [{ data: good(CHART) }] });
  await write(s, CHART); await asks(s); await btn(s.page).click(); await blocked(s);
  const bad = await shot(s, '고침없음', lang);
  assert.doesNotMatch(await s.page.locator('#app').innerText(), /틀린 곳이 없|모두 맞아요|완벽/);
  await finish(s, CHART, true);
  return { s, bad };
};
// 기계가 못 찾은 말을 선생님이 찾았으면 모범 답과 견줄 때 「안 보여요」라고 하지 않는다. 그 뒤에 글을 고치면 있다고도 없다고도 하지 않는다
scenes['선생님이찾은말'] = async () => {
  const mine = [MINE[NOTE][0].replace('두 주 동안', '이 주 내내')], s = await begin(NOTE, { size: [1440, 900], answers: [{ data: good(NOTE, FIXES[NOTE]) }] }), { page } = s;
  await write(s, NOTE, mine); await asks(s); await btn(page).click(); await page.waitForSelector('.edit'); await btn(page).click(); await page.waitForSelector('.both');
  assert.deepEqual([await page.locator('.seen .no').count(), await page.locator('.seen .ok').count()], [0, 1]);
  await page.locator('.btn.tool').click(); await page.fill('.writer textarea', `${mine[0]} 고마워요.`);
  assert.equal(await page.locator('.seen p').count(), 0);
  await btn(page).click(); await at(page, 'today');
  return { s, bad: [] };
};
// 물어 봤더니 닫혀 있거나, 로그인하지 않았거나, 답이 늦으면 지금 화면과 똑같다
for (const [name, more] of Object.entries({ 닫힘: { open: false }, 횟수없음: { left: 0 }, 로그인안함: { login: 'none' }, 답이늦음: { slow: true } })) scenes[`묻지않는다-${name}`] = async () => {
  const s = await begin(NOTE, more); await write(s, NOTE); await finish(s, NOTE); assert.equal((await sent(s)).length, 0);
  return { s, bad: [] };
};
// 과제 묶음에 없는 쓰기(14과 3일)와 말하기와 53번 글에서는 열려 있는지도 묻지 않는다
scenes['다른과제에는없다'] = async () => {
  const s = await walk.start({ done: 23, init: [fake, { answers: [], open: true, left: 2, hash }] }), first = await walk.start({ done: 7, init: [fake, { answers: [], open: true, left: 2, hash }] });
  await walk.through(s.page, 'u13-24'); await walk.through(first.page, 'u13-08');
  const other = await walk.start({ done: 35, init: [fake, { answers: [], open: true, left: 2, hash }] }); await walk.through(other.page, 'u14-12');
  for (const x of [s, first, other]) assert.equal((await sent(x, 'status')).length, 0);
  return { s, bad: [] };
};
// 보낸 뒤 닫았다가 이어 한다. 받은 답은 다시 보내지 않고 그대로 보이고, 답을 못 본 채 창이 꺼졌으면 다시 보내지 않는다
scenes['닫았다가잇는다'] = async () => {
  const s = await begin(NOTE, { answers: [{ hold: true, data: good(NOTE, FIXES[NOTE]) }] }), { page } = s;
  await write(s, NOTE); await asks(s); await btn(page).click(); await page.waitForSelector('.heed[role]');
  await page.locator('.steps .icon').click(); await at(page, 'today'); await btn(page).click(); await page.waitForSelector('.heed[role]');
  await page.locator('.steps .icon').click(); await at(page, 'today'); await page.evaluate(() => window.release()); await page.waitForTimeout(200);
  await btn(page).click(); await page.waitForSelector('.edit'); await again(page); await btn(page).click(); await page.waitForSelector('.edit');
  assert.equal((await sent(s)).length, 1); await finish(s, NOTE, true);
  return { s, bad: [] };
};
scenes['기다리다가꺼졌다'] = async () => {
  const s = await begin(NOTE, { answers: [{ hold: true, data: good(NOTE, FIXES[NOTE]) }] }), { page } = s;
  await write(s, NOTE); await asks(s); await btn(page).click(); await page.waitForSelector('.heed[role]'); await again(page); await btn(page).click(); await page.waitForSelector('.study');
  assert.equal(await page.locator('.dock .btn').count(), 1); await btn(page).click(); await finish(s, NOTE); assert.equal((await sent(s)).length, 1);
  return { s, bad: [] };
};
// 보내기 전에 고친다. 300자가 넘거나 비면 보낼 수 없고 까닭이 보인다. 빈칸은 하나만 있어도 보낸다
scenes['보내기전에고친다'] = async () => {
  const s = await begin(NOTE), { page } = s;
  await write(s, NOTE); await asks(s); await page.locator('.draft .sheet').click();
  await page.fill('.draft textarea', '가'.repeat(301)); assert.deepEqual([await btn(page).isDisabled(), await page.locator('.own>.fine').isVisible()], [true, true]);
  const bad = await shot(s, '너무긴글');
  await page.fill('.draft textarea', ''); assert.equal(await btn(page).isDisabled(), true);
  await page.fill('.draft textarea', '주문은 카운터에서 받아요.'); await btn(page).click(); await page.waitForSelector('.edit');
  assert.deepEqual((await sent(s))[0].body.texts, ['주문은 카운터에서 받아요.']); await finish(s, NOTE, true);
  const g = await begin(GAP); await write(g, GAP); await asks(g); await g.page.locator('.slot textarea').nth(1).fill('');
  await btn(g.page).click(); await g.page.waitForSelector('.edit'); assert.deepEqual((await sent(g))[0].body.texts, [MINE[GAP][0], '']); await finish(g, GAP, true);
  return { s, bad };
};
// 같은 단추를 여러 번 눌러도 한 번만 간다. 자판만으로 끝까지 간다
scenes['두번눌러도한번'] = async () => {
  const s = await begin(NOTE, { answers: [{ hold: true, data: good(NOTE, FIXES[NOTE]) }] }), { page } = s;
  await write(s, NOTE); await asks(s);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.dock .btn')].at(-1); b.click(); b.click(); b.click(); });
  await page.waitForSelector('.heed[role]'); await page.evaluate(() => window.release()); await page.waitForSelector('.edit');
  assert.equal((await sent(s)).length, 1); await finish(s, NOTE, true);
  return { s, bad: [] };
};
scenes['자판으로'] = async () => {
  const s = await begin(CHART, { size: [1440, 900] }), { page } = s, focus = () => page.evaluate(() => { const el = document.activeElement; return el.matches('h1,h2') ? '제목' : el.textContent; });
  await write(s, CHART); await asks(s);
  assert.equal(await focus(), '제목', '새 화면의 제목부터 읽는다');
  await page.waitForTimeout(400); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  assert.deepEqual([(await sent(s)).length, await page.locator('.facts.terms').count()], [0, 1], '안내를 읽기 전에 친 엔터로 글이 나가지 않는다');
  await page.locator('.own .link').focus(); await page.keyboard.press('Enter'); assert.equal(await page.evaluate(() => document.activeElement.value), MINE[CHART][0], '자판으로도 보내기 전에 고친다');
  await page.keyboard.press('Tab'); assert.equal((await sent(s)).length, 0); await page.locator('.todo').focus();
  const seen = []; for (let i = 0; i < 5; i += 1) { await page.keyboard.press('Tab'); seen.push(await focus()); }
  const names = await page.locator('.dock .btn').allTextContents(); assert.ok(names.every((x) => seen.includes(x)), `${seen} / ${names}`);
  const bad = await shot(s, '자판초점');
  await page.locator('.dock .btn').last().focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.edit');
  assert.equal(await focus(), '제목');
  const { task } = stepsOf(units, CHART).at(-1); assert.ok(task.check.length); // 엔터는 「다음」이다
  await page.keyboard.press('Enter'); await page.waitForSelector('.both'); await page.keyboard.press('Enter'); await at(page, 'today');
  return { s, bad };
};
scenes['창이바뀐다'] = async () => {
  const s = await begin(NOTE), { page } = s, bad = [];
  await write(s, NOTE); await asks(s); await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForSelector('.leaf .own'); bad.push(...await shot(s, '넓어짐'));
  await btn(page).click(); await page.waitForSelector('.edit'); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200); assert.equal(await page.locator('.edit').count(), 1);
  await finish(s, NOTE, true);
  return { s, bad };
};
scenes['움직임'] = async () => {
  const s = await begin(NOTE, { calm: false, answers: [{ hold: true, data: good(NOTE, FIXES[NOTE]) }] }), { page } = s;
  await write(s, NOTE); await asks(s); await page.waitForTimeout(500); await btn(page).click(); await page.waitForSelector('.heed[role]'); await page.waitForTimeout(1200);
  const bad = await shot(s, '읽는중');
  await page.evaluate(() => window.release()); await page.waitForSelector('.edit'); await page.waitForTimeout(1000); await finish(s, NOTE, true);
  return { s, bad };
};

await run(scenes, { out: '.tmp/synk-level-teach-qa', make: { fake: units, fakeTeacher: true }, minutes: 20 });
