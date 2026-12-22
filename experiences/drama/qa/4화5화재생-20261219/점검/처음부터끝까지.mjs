// 4화와 5화를 진짜 앱 안에서 3화 끝부터 5화 끝까지 눌러 본다(장 261219-LIFE-seoul-drama-ep4-5-play 완료 조건).
//   node 처음부터끝까지.mjs <캡처 폴더> [판 이름 …]        판마다 따로 띄우면 나란히 돌릴 수 있다
// 앱, 가짜 계정 서버, 기기와 창은 2화의 점검판(../../2화재생-20261215/점검/점검판.mjs)을 그대로 쓴다. 운영 계정과 운영 서버는 부르지 않는다.
//   SYNK_WORLD_PUBLIC_PAYLOAD=<빌드한 world 폴더>면 공개판을, SYNK_WORLD_LIVE=https://synk.im이면 지금 공개된 파일을 본다. 둘 다 없으면 개발 서버다.
//   SYNK_TALK_NEW=<말하기 서버 사본>이 있으면 말하기도 그 서버 코드로 판정한다. 없으면 말하기 통로가 쉬는 판이다.
//   SYNK-talk origin/master의 lib와 config를 git archive로 꺼낸 폴더를 준다(현장 노트 시험_화면확인).
// 재생기 안은 재생기의 손과 눈(pilot/story/qa/stage.mjs)을 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { A, LIFE_KEY, ep1Student, lifeRecord, openLab } from '../../2화재생-20261215/점검/점검판.mjs';
import { openSpeaking } from '../../2화재생-20261215/점검/말하기서버.mjs';
import { flaws, hands, lessonFile, walk } from '../../../pilot/story/qa/stage.mjs';
import { 진도칸읽기 } from '../../../s1/진도기록.mjs';
import { mergeArrival } from '../../../../synk-world-app/season1-store.mjs';

const out = path.resolve(process.argv[2] || '.tmp/ep45-lab'), only = process.argv.slice(3);
const talkRoot = process.env.SYNK_TALK_NEW || null;
const lab = await openLab({ out });
const results = [];
let running = '';
const check = (name, ok, more = '') => { results.push({ 판: running, name, ok: !!ok, more: String(more) }); console.log(`${ok ? '  맞음' : '✗ 어긋남'}  ${name}${more !== '' ? `  (${String(more).slice(0, 400)})` : ''}`); };
const same = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got) === JSON.stringify(want) ? '' : `온 값 ${JSON.stringify(got)} 바란 값 ${JSON.stringify(want)}`);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (test, ms = 15e3, step = 80) => { for (const end = Date.now() + ms; Date.now() < end; await pause(step)) { const v = await test(); if (v) return v; } return null; };

/* ── 내 길 ── */
// 4화와 5화를 여는 스위치(season1-store.mjs의 열린화)를 학생과 똑같이 본다. 이 PC에서만 듣는 ?ep4=1, ?ep5=1은 주지 않는다.
const OPEN = '?seoul=road', TOWN = '?opening=off';
const LESSONS = { 4: lessonFile('s1e04').lesson, 5: lessonFile('s1e05').lesson };
const NAMES = Object.fromEntries(Object.entries(LESSONS).map(([n, lesson]) => [n, lesson.scenes.map((scene) => scene.title)]));
// 고를 것: 4화와 5화 강의의 갈래, 5화의 고친 대사와 멤버 색. 「정하기」는 색을 고르기 전에는 꺼져 있다.
const PICKS = ['color-ok', 'pick-2', 'color-coral', 'pick-thanks', 'pick-own', 'pick-rule', 'pick-who'];

async function noMom(frame) {
  if (!(await until(() => frame.evaluate(() => !document.querySelector('#mom').hidden), 1500))) return false;
  await frame.locator('#momLater').click({ timeout: 15e3 });
  await frame.waitForFunction(() => document.querySelector('#mom').hidden && !document.querySelector('#s-path').inert, null, { timeout: 10e3 });
  return true;
}
async function roadAt(page, ms = 60e3) {
  for (const end = Date.now() + ms; ;) {
    const left = end - Date.now(); if (left <= 0) throw Error('내 길이 열리지 않았다');
    const frame = await lab.frameAt(page, '/seoul-arrival/', left);
    try { await frame.waitForSelector('#s-path.on #road .steps', { timeout: Math.max(1, end - Date.now()) }); await noMom(frame); return frame; } catch (error) { if (!/detached|destroyed/iu.test(String(error))) throw error; await pause(100); }
  }
}
async function schoolAt(page, ms = 60e3) {
  const school = await lab.frameAt(page, '/school/', ms);
  await school.waitForSelector('#road', { state: 'visible', timeout: ms });
  await school.waitForFunction(() => !document.querySelector('#campus.hold, #gate.on'), null, { timeout: ms }).catch(() => {});
  return school;
}
// 처음 온 기기(손님)는 우리 동네보다 첫 물음이 먼저 뜬다. 계정 시험(synk-world-app/qa/classroom-lessons-browser.test.mjs)과 같은 단추로 넘긴다.
async function firstRun(page) {
  const ready = () => document.querySelector('.world-shell')?.dataset.entry === 'ready';
  await page.waitForFunction(() => document.querySelector('dialog[open] [data-first-hangul]') || document.querySelector('dialog[open] .tutor-option') || document.querySelector('.world-shell')?.dataset.entry === 'ready', null, { timeout: 60e3 });
  if (await page.locator('dialog[open] [data-first-hangul="reads"]').count()) { await page.locator('dialog[open] [data-first-hangul="reads"]').click(); await page.waitForFunction(() => !document.querySelector('dialog[open] [data-first-hangul]'), null, { timeout: 30e3 }); }
  await page.waitForFunction(() => document.querySelector('dialog[open] .tutor-option') || document.querySelector('.world-shell')?.dataset.entry === 'ready', null, { timeout: 60e3 });
  if (await page.locator('dialog[open] .tutor-option[data-tutor-id="mongle"]').count()) { await page.locator('.tutor-option[data-tutor-id="mongle"]').click(); await page.locator('.tutor-primary').click(); await page.locator('.tutor-primary[data-tutor-action="finish"]').click(); }
  await page.waitForFunction(ready, null, { timeout: 60e3 });
}
async function openRoad(page, from = 'link') {
  if (from === 'town') await page.locator('#my-road-button:visible').first().click();
  if (from === 'school') await (await schoolAt(page)).locator('#road').click();
  return roadAt(page);
}
// 3화, 4화, 5화 칸과 6화 칸(길의 아홉째), 맨 아래 단추 묶음이 지금 하는 말.
const steps = (frame) => frame.evaluate(() => {
  const clean = (el) => el?.innerText.trim().replace(/\s+/gu, ' ') || null;
  const read = (el, go) => el && { now: el.classList.contains('now'), locked: el.classList.contains('locked'), done: clean(el.querySelector('.done-tag')), note: [...el.querySelectorAll('.town')].map(clean), go: clean(el.querySelector(go)) };
  const five = document.querySelector('#road .ep5');
  const start = (n) => clean(document.querySelector(`#startEp${n}`));
  return { three: read(document.querySelector('#road .ep3'), '#ep3Go'), four: read(document.querySelector('#road .ep4'), '#ep4Go'), five: read(five, '#ep5Go'), six: read(five?.previousElementSibling, 'button'),
    start3: start(3), start4: start(4), start5: start(5), home: clean(document.querySelector('#goHome')) };
});
async function dramaAt(page, what) {
  const frame = await lab.frameAt(page, '/drama/', 60e3), stage = hands(frame);
  await stage.waitFor((now) => now.gos.length > 0, { limit: 60e3, what });
  return stage;
}
async function play(page, road, ep) {
  await road.locator(`#startEp${ep}:visible, #ep${ep}Go:visible`).first().click();
  return dramaAt(page, `${ep}화의 첫 단추`);
}
// 한 판을 걸으며 새 화면마다 흠을 보고 한 장씩 찍는다.
function watcher(page, stage, name, found) {
  const seen = new Set(); let n = 0;
  return async (now) => {
    for (const flaw of await flaws(stage).catch(() => [])) found.add(`${now.tag} ${flaw}`);
    const key = [now.tag, now.view ?? '', now.title, now.dialog, now.subs].join('|');
    if (seen.has(key)) return undefined;
    seen.add(key); n += 1;
    await pause(260);
    await lab.shot(page, `${name}-${String(n).padStart(2, '0')}`);
    return undefined;
  };
}
// 객석을 지나 내 길로 돌아온다. 객석에 켜진 팬 수를 돌려준다.
async function throughCrowd(page, name) {
  const road = await lab.frameAt(page, '/seoul-arrival/');
  await road.waitForSelector('#s-crowd.on #crowdFoot.on', { timeout: 40e3 });
  await pause(700); await lab.shot(page, `${name}-객석`);
  const fans = Number((await road.locator('#crowdCount').innerText()).match(/\d+/u)?.[0]);
  await road.locator('#backPath').click();
  await road.waitForSelector('#s-path.on #road .ep4', { timeout: 15e3 });
  await noMom(road); await pause(500); await lab.shot(page, `${name}-내길`);
  return { road, fans };
}

/* ── 기록 ── */
const season = (account) => account.life()?.season1 ?? null;
const facts = (account) => { const s = 진도칸읽기(mergeArrival(account.life()?.arrival ?? null, account.life()?.season1 ?? null)); return { first: s.auditionDoor, door: s.door, invited: Number.isFinite(s.roomInvite?.때 ?? s.roomInvite), room: !!s.roomScenes?.['s1e05.room'], color: s.memberColor?.id ?? s.memberColor?.색 ?? s.memberColor ?? null }; };
const DAY = 86400e3, LEADER = { noctin: '형', rivet: '언니' };
// 3화를 어디까지 한 학생인가. upTo는 마친 마지막 화, run은 [화, 장면]이다.
const after = ({ dream = 'idol', call = '누나', team = 'noctin', upTo = 3, run = null } = {}) => async (progress) => {
  await ep1Student({ dream, call })(progress);
  const at = Date.now() - 4 * DAY, ids = ['s1e02', 's1e03', 's1e04', 's1e05'], done = ids.filter((id) => Number(id.slice(-1)) <= upTo);
  const open = Object.fromEntries([...done, ...(run ? [run[0]] : [])].map((id, i) => [id, at + i * 7200e3]));
  progress.setSeason1({ season1: { ep1DoneAt: at - DAY, epOpen: open, epDone: Object.fromEntries(done.map((id) => [id, open[id] + 3600e3])), team, addr: LEADER[team], firstAudition: { dream, at: at + 1800e3 },
    run: run ? { ep: run[0], day: run[1], dream, again: false, at: open[run[0]] } : null, runsOver: [at] } });
};
async function student(make, { id = A } = {}) {
  const account = await lab.openAccount(id, { records: { [LIFE_KEY]: await lifeRecord(id, make) } });
  if (talkRoot) account.speaking = openSpeaking({ talkRoot, accountId: id });
  return account;
}
const RATE = Number(process.env.SYNK_LAB_RATE || 4), newDevice = (over) => lab.newDevice({ rate: RATE, ...over });
const quiet = (device, name) => { same(`${name}: 콘솔과 쪽의 오류가 없다`, device.problems, []); same(`${name}: 바깥으로 나간 요청이 없다`, device.external, []); };
const noFlaw = (name, found) => same(`${name}: 화면의 흠이 없다`, [...found], []);
const visits = (device, ep) => device.visits.filter((x) => new RegExp(`world_ep${ep}_done`, 'u').test(String(x)));
const secrets = /사라|SARA|rivet|noctin|누나|언니|선배|coral|lemon|lime/u;

// 5화의 끝 단추는 돌아간 화면의 이름을 부른다(12-22). 4화를 마칠 때는 아직 합격 전이라 「내 길로」다.
const roadLabel = async (stage) => { const el = stage.frame.locator('[data-go="road"]').first(); check('끝 단추의 글이 잘리지 않는다', await el.evaluate((x) => x.scrollWidth <= x.clientWidth + 1 && x.getBoundingClientRect().right <= innerWidth)); return (await el.innerText()).trim(); };
/** 한 화를 열어 끝까지 하고, 오늘 기록과 객석을 지나 내 길로 돌아온다. */
async function episode(page, road, account, device, ep, name, { lang = 'ko', shoot = true } = {}) {
  const id = `s1e0${ep}`, lesson = LESSONS[ep], found = new Set(), stage = await play(page, road, ep);
  await until(() => season(account)?.epOpen?.[id], 10e3);
  check(`${ep}화를 처음 연 때가 계정에 남았다`, Number.isFinite(season(account)?.epOpen?.[id]), JSON.stringify(season(account)?.epOpen));
  await walk(stage, { limit: 900e3, picks: PICKS, each: async (now) => { return shoot ? watcherOf(page, stage, `${name}-${ep}화`, found)(now) : undefined; } });
  await stage.waitFor((now) => now.gos.includes('road'), { limit: 30e3, what: `${ep}화 끝의 「내 길로」` });
  await pause(500); await lab.shot(page, `${name}-${ep}화-오늘기록`);
  const wrap = (await stage.frame.evaluate(() => document.querySelector('#panel').innerText)).replace(/\s+/gu, ' ');
  noFlaw(`${ep}화 안`, found);
  await until(() => season(account)?.epDone?.[id]);
  const kept = season(account);
  check(`${ep}화를 마친 때가 계정에 남았다`, Number.isFinite(kept?.epDone?.[id]) && kept.epDone[id] >= kept.epOpen[id], JSON.stringify([kept?.epOpen, kept?.epDone]));
  same(`${ep}화 뒤 이어 하기 자리는 비었다`, kept?.run ?? null, null);
  check(`${ep}화를 처음 마친 수를 한 번만 보냈고 이름, 팀, 색이 없다`, visits(device, ep).length === 1 && !secrets.test(visits(device, ep)[0]), JSON.stringify(device.visits));
  check(`${ep}화 끝에 다음 화 예고가 보인다`, wrap.includes(lesson.next.title[lang]) && wrap.includes(lesson.next.line[lang]), wrap.slice(-260));
  const label = await roadLabel(stage);
  await stage.click('road');
  const back = await throughCrowd(page, `${name}-${ep}화뒤`);
  if (ep === 4) check('4화 끝 단추는 「내 길로」다', ['내 길로', 'To my road', 'Зам руугаа'].includes(label), label);
  else { const now = (await back.road.locator('#backPath').textContent()).trim(); check('5화 끝 단추가 돌아간 화면의 이름과 같고, 합격했으니 「내 길로」가 아니다', label === now && !['내 길로', 'To my road', 'Зам руугаа'].includes(label), `${label} / ${now} / ${await back.road.locator('#s-path').getAttribute('aria-label')}`); }
  return back;
}
const watchers = new Map();
function watcherOf(page, stage, name, found) { if (!watchers.has(name)) watchers.set(name, watcher(page, stage, name, found)); return watchers.get(name); }

/* ── 판 ── */
const runs = {
  // 3화의 마지막 장면에 있던 학생이 3화를 마치고, 내 길에서 4화를 열어 끝까지 하고, 이어서 5화를 끝까지 한다. 객석과 학교를 지나고, again이면 다른 기기에서 5화를 다시 한다.
  async 한바퀴({ viewport = { width: 390, height: 844 }, lang = 'ko', dream = 'idol', call = '누나', team = 'noctin', name = `한바퀴-${viewport.width}-${lang}`, again = false, scale = 1 } = {}) {
    const account = await student(after({ dream, call, team, upTo: 2, run: ['s1e03', 5] })), device = await newDevice({ account, viewport, lang, label: name, scale }), page = await device.window(OPEN), road = await openRoad(page);
    const before = await steps(road);
    await lab.shot(page, `${name}-내길-3화중`);
    check('3화를 하는 중에는 4화 칸이 잠겨 있고 누를 것이 없다', before.four?.locked && !before.four.go && !before.start4 && before.start3, JSON.stringify(before));
    if (lang === 'ko') same('잠긴 까닭은 「3화를 마치면 열려요」다', before.four?.note, ['3화를 마치면 열려요']);
    const three = await play(page, road, 3);
    await walk(three, { limit: 600e3, picks: PICKS });
    await three.waitFor((now) => now.gos.includes('road'), { limit: 30e3, what: '3화 끝의 「내 길로」' });
    await three.click('road');
    const mid = await throughCrowd(page, `${name}-3화뒤`), open = await steps(mid.road);
    check('3화를 마치면 4화 칸이 「지금 여기」이고 큰 단추는 4화 시작이다', open.four?.now && !open.four.locked && open.four.go && open.start4 && !open.start3, JSON.stringify(open));
    if (lang === 'ko') same('4화 단추와 5화 칸의 글', [open.four?.go, open.start4, open.five?.note], ['4화 시작', '4화 시작', ['4화를 마치면 열려요']]);

    const four = await episode(page, mid.road, account, device, 4, name, { lang }), next = await steps(four.road);
    check('객석의 팬이 3화 뒤보다 늘었다', four.fans > mid.fans, `${mid.fans} → ${four.fans}`);
    check('4화 칸은 끝났다고 말하고 다시 할 수 있으며, 5화 칸이 「지금 여기」이고 큰 단추가 5화 시작이다', four && next.four?.done && next.four.go && next.five?.now && next.five.go && next.start5 && !next.start4, JSON.stringify(next));
    same('5화 전에는 합격도 방도 색도 없다', facts(account), { first: null, door: null, invited: false, room: false, color: null });

    const five = await episode(page, four.road, account, device, 5, name, { lang }), done = await steps(five.road);
    check('객석의 팬이 4화 뒤보다 늘었다', five.fans > four.fans, `${four.fans} → ${five.fans}`);
    check('5화 칸은 끝났다고 말하고 다시 할 수 있으며, 큰 단추는 5화가 아니다', done.five?.done && done.five.go && !done.start5 && !done.start4, JSON.stringify(done));
    check('6화 칸이 잠기지 않았다', done.six && !done.six.locked && !done.six.note.length, JSON.stringify(done.six));
    same('합격, 방 초대, 방 첫 대화, 멤버 색이 계정에 남았다', facts(account), { first: dream, door: dream, invited: true, room: true, color: dream === 'idol' ? 'coral' : null });
    await five.road.locator('#goHome').click();
    const school = await schoolAt(page).catch((error) => { console.log(`     ${error.message.slice(0, 200)}`); return null; });
    check('학교가 열린다', school);
    if (school) {
      await pause(800); await lab.shot(page, `${name}-학교`);
      same('학교에서 다시 연 내 길도 5화를 마친 것으로 보인다', await steps(await openRoad(page, 'school')), done);
    }
    quiet(device, name);
    if (account.unknown.length) check('점검판에 없는 곳을 부르지 않았다', false, [...new Set(account.unknown)].join(' | '));
    if (!again) return;
    // 다른 기기: 같은 값이 보이고, 5화를 다시 해도 처음 연 때, 마친 때, 합격과 방과 색이 그대로이며 셈을 또 보내지 않는다.
    const other = await newDevice({ account, viewport, lang, label: `${name}-둘째` }), second = await other.window(TOWN), way = await openRoad(second, 'town'), away = await steps(way);
    same('다른 기기의 내 길도 같다', { ...away, home: undefined }, { ...done, home: undefined });
    const was = JSON.parse(JSON.stringify(season(account))), had = facts(account), replay = await play(second, way, 5);
    await walk(replay, { limit: 900e3, picks: ['color-ok', 'color-lemon', ...PICKS] });
    await until(() => JSON.stringify(season(account)) !== JSON.stringify(was), 6000);
    same('다시 해도 처음 연 때와 마친 때가 그대로다', [season(account).epOpen, season(account).epDone], [was.epOpen, was.epDone]);
    same('다시 해도 합격, 방, 멤버 색이 그대로다', facts(account), had);
    same('다시 한 판은 셈을 또 보내지 않는다', visits(other, 5), []);
    quiet(other, '둘째 기기');
  },

  // 어느 장면에서 쪽을 닫아도 그 장면 처음부터 이어진다. 마지막 장면까지 이어서 마친다.
  async 이어하기(ep) {
    const id = `s1e0${ep}`, account = await student(after({ upTo: ep - 1 })), names = NAMES[ep];
    for (let n = 1; n <= names.length; n++) {
      const device = await newDevice({ account, label: `이어하기${ep}-${n}` }), page = await device.window(OPEN), road = await openRoad(page), all = await steps(road), cell = ep === 4 ? all.four : all.five, start = all[`start${ep}`];
      if (n === 1) same(`처음에는 「${ep}화 시작」이다`, [cell?.go, start], [`${ep}화 시작`, `${ep}화 시작`]);
      else check(`${ep}화 장면 ${n}에서 이어진다고 말한다`, /이어 하기/u.test(start ?? '') && cell?.go?.includes(names[n - 1].ko), JSON.stringify([start, cell?.go]));
      const stage = await play(page, road, ep), last = n === names.length;
      await walk(stage, { picks: PICKS, limit: 400e3, until: (now) => (last ? now.wrap : now.tag === `EP.0${ep} Scene ${n + 1}` || now.gos.includes('rest')) });
      if (last) await until(() => season(account)?.epDone?.[id], 8000); else await until(() => season(account)?.run?.day === n + 1, 8000);
      const kept = season(account);
      if (last) check(`${ep}화를 이어서 끝까지 마쳤다`, kept?.epDone?.[id]); else same(`${ep}화 장면 ${n}을 지나면 자리가 ${n + 1}로 남는다`, [kept?.run?.ep, kept?.run?.day], [id, n + 1]);
      quiet(device, `${ep}화 이어하기 ${n}`);
      await device.context.close();          // 말없이 닫는다
    }
    if (ep === 5) same('이어서 마친 5화도 합격, 방, 멤버 색이 다 남았다', facts(account), { first: 'idol', door: 'idol', invited: true, room: true, color: 'coral' });
  },

  // 2화까지만 마친 계정에는 4화와 5화를 누를 것이 없다.
  async 잠김() {
    const account = await student(after({ upTo: 2 })), device = await newDevice({ account, label: '2화까지' }), page = await device.window(OPEN), cell = await steps(await openRoad(page));
    await pause(400); await lab.shot(page, '잠김-2화까지');
    check('4화 칸은 「3화를 마치면 열려요」이고 누를 것이 없다', cell.four?.note.join(' ') === '3화를 마치면 열려요' && !cell.four.go && cell.four.locked && cell.start3, JSON.stringify(cell));
    check('5화 칸도 잠겨 있고 누를 것이 없다', cell.five?.locked && !cell.five.go && !cell.start5, JSON.stringify(cell.five));
    quiet(device, '2화까지');
  },

  // 말하기를 쓸 수 없어도 끝까지 가고 마침이 저장된다: 꺼진 서버, 하루 횟수가 찬 학생.
  async 말하기없이() {
    if (!talkRoot) throw Error('SYNK_TALK_NEW로 말하기 서버 사본을 가리켜야 한다');
    for (const [name, ep, make] of [['꺼짐', 4, (id) => openSpeaking({ talkRoot, accountId: id, enabled: false })], ['하루횟수', 5, (id) => openSpeaking({ talkRoot, accountId: id, dramaLimit: 2 })]]) {
      const account = await student(after({ upTo: ep - 1 })); account.speaking = make(A);
      const device = await newDevice({ account, label: name }), page = await device.window(OPEN), stage = await play(page, await openRoad(page), ep), found = new Set();
      await walk(stage, { picks: PICKS, limit: 900e3, each: async (now) => { for (const flaw of await flaws(stage).catch(() => [])) found.add(`${now.tag} ${flaw}`); } });
      await stage.waitFor((now) => now.gos.includes('road'), { limit: 30e3, what: '「내 길로」' });
      await until(() => season(account)?.epDone?.[`s1e0${ep}`], 10e3);
      check(`${name}: ${ep}화를 마친 때가 남았다`, Number.isFinite(season(account)?.epDone?.[`s1e0${ep}`]), JSON.stringify(season(account)?.epDone));
      noFlaw(name, found); await lab.shot(page, `말하기없이-${name}`);
      quiet(device, name);
      await device.context.close();
    }
  },

  // 5화 마지막 장면에서 연결이 끊겼다: 이 기기에 저장했다고 말하고, 이어지면 계정에 닿는다. 셈은 한 번이다.
  async 끊김() {
    const account = await student(after({ upTo: 4 })), device = await newDevice({ account, label: '끊김' }), page = await device.window(OPEN), stage = await play(page, await openRoad(page), 5);
    let cut = false;
    await walk(stage, { picks: PICKS, limit: 600e3, each: async (now) => { if (!cut && (now.tag === 'EP.05 Scene 8' || now.gos.includes('finish'))) { cut = true; await until(() => season(account)?.run?.day === 8, 10e3); account.offline = true; } } });
    await stage.waitFor((now) => now.gos.includes('road'), { limit: 60e3, what: '「내 길로」' });
    const told = (await stage.frame.evaluate(() => document.querySelector('#panel').innerText)).replace(/\s+/gu, ' ');
    await pause(400); await lab.shot(page, '끊김-끝');
    check('마지막 장면에서 끊었다', cut);
    check('끊긴 동안에는 이 기기에 저장했다고 말한다', /이 기기에 저장했어요/u.test(told), told.slice(-200));
    account.offline = false;
    await stage.click('road');
    await throughCrowd(page, '끊김');
    await until(() => season(account)?.epDone?.s1e05, 40e3);
    check('이어지면 마친 때가 계정에 닿는다', Number.isFinite(season(account)?.epDone?.s1e05), JSON.stringify(season(account)?.epDone));
    check('셈은 모두 합쳐 한 번이다', visits(device, 5).length === 1, JSON.stringify(device.visits));
    same('끊김: 쪽의 오류가 없다', device.problems.filter((x) => !/Failed to load resource|net::ERR/u.test(x)), []);
  },
};

/* ── 돌리기 ── */
const list = {
  한바퀴: () => runs.한바퀴(),
  넓은화면: () => runs.한바퀴({ viewport: { width: 1440, height: 900 }, dream: 'actor', call: '언니', team: 'rivet' }),
  몽골어320: () => runs.한바퀴({ viewport: { width: 320, height: 568 }, lang: 'mn', call: '언니', team: 'rivet', again: true }),
  영어: () => runs.한바퀴({ lang: 'en', dream: 'actor' }),
  이어하기4: () => runs.이어하기(4),
  이어하기5: () => runs.이어하기(5),
  잠김: () => runs.잠김(),
  말하기없이: () => runs.말하기없이(),
  끊김: () => runs.끊김(),
};
try {
  for (const [name, run] of Object.entries(list)) {
    if (only.length && !only.includes(name)) continue;
    running = name; console.log(`\n■ ${name}`);
    try { await run(); } catch (error) {
      check(`${name}: 끝까지 갔다`, false, error.stack);
      for (const [i, page] of lab.browser.contexts().flatMap((c) => c.pages()).entries()) await page.screenshot({ path: path.join(out, `${name}-멈춘곳-${i + 1}.png`) }).catch(() => {});
    }
    for (const context of lab.browser.contexts()) await context.close().catch(() => {});
  }
} finally {
  await lab.close();
  fs.writeFileSync(path.join(out, `결과-${only.join('+') || '모두'}.json`), JSON.stringify(results, null, 1));
  const bad = results.filter((r) => !r.ok);
  console.log(`\n모두 ${results.length}가지, 어긋남 ${bad.length}가지`);
  for (const r of bad) console.log(`  ✗ [${r.판}] ${r.name}`);
  process.exitCode = bad.length ? 1 : 0;
}
