// 6화부터 8화까지를 진짜 앱 안에서, 앞 화 끝부터 그 화 끝까지 눌러 본다(장 261220-LIFE-seoul-drama-ep6-8-play 완료 조건).
//   node 처음부터끝까지.mjs <6|7|8> <캡처 폴더> [판 이름 …]        판마다 따로 띄우면 나란히 돌릴 수 있다
// 앱, 가짜 계정 서버, 기기와 창은 2화의 점검판(../../2화재생-20261215/점검/점검판.mjs)을 그대로 쓴다. 운영 계정과 운영 서버는 부르지 않는다.
//   SYNK_WORLD_PUBLIC_PAYLOAD=<빌드한 world 폴더>면 공개판을, SYNK_WORLD_LIVE=https://synk.im이면 지금 공개된 파일을 본다. 둘 다 없으면 개발 서버다.
//   SYNK_TALK_NEW=<말하기 서버 사본>이 있으면 말하기도 그 서버 코드로 판정한다. 없으면 말하기 통로가 쉬는 판이다.
//   SYNK-talk origin/master의 lib와 config를 git archive로 꺼낸 폴더를 준다(현장 노트 시험_화면확인).
// 재생기 안은 재생기의 손과 눈(pilot/story/qa/stage.mjs)을 쓴다. 앞 화를 마친 학생의 기록은 진도 기록의 쓰기 함수로 짓는다(손으로 지은 꼴이 아니다).
import fs from 'node:fs';
import path from 'node:path';
import { A, LIFE_KEY, ep1Student, lifeRecord, openLab } from '../../2화재생-20261215/점검/점검판.mjs';
import { openSpeaking } from '../../2화재생-20261215/점검/말하기서버.mjs';
import { flaws, hands, lessonFile, walk } from '../../../pilot/story/qa/stage.mjs';
import { 적기, 화열기, 화마침, 합격, 방초대열기, 방장면마침, 멤버색고르기, 고친대사고르기, 방장면, 진도칸읽기 } from '../../../s1/진도기록.mjs';
import { createSeason1Store, mergeArrival } from '../../../../synk-world-app/season1-store.mjs';
import { ROOM5, ROOM6, roomModel } from '../../../../synk-world-app/season1-host.mjs';

const EP = Number(process.argv[2]), out = path.resolve(process.argv[3] || '.tmp/ep68-lab'), only = process.argv.slice(4);
if (![6, 7, 8].includes(EP)) throw Error('첫 인자는 6, 7, 8 가운데 하나다');
const talkRoot = process.env.SYNK_TALK_NEW || null;
const lab = await openLab({ out });
const results = [];
let running = '';
const check = (name, ok, more = '') => { results.push({ 판: running, name, ok: !!ok, more: String(more) }); console.log(`${ok ? '  맞음' : '✗ 어긋남'}  ${name}${more !== '' ? `  (${String(more).slice(0, 400)})` : ''}`); };
const same = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got) === JSON.stringify(want) ? '' : `온 값 ${JSON.stringify(got)} 바란 값 ${JSON.stringify(want)}`);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (test, ms = 15e3, step = 80) => { for (const end = Date.now() + ms; Date.now() < end; await pause(step)) { const v = await test(); if (v) return v; } return null; };

/* ── 내 길 ── */
// 화를 여는 스위치(season1-store.mjs의 열린화)를 학생과 똑같이 본다. 이 PC에서만 듣는 ?ep6=1 같은 글은 주지 않는다.
const OPEN = '?seoul=road', TOWN = '?opening=off';
const LESSONS = { [EP - 1]: lessonFile(`s1e0${EP - 1}`).lesson, [EP]: lessonFile(`s1e0${EP}`).lesson };
const NAMES = Object.fromEntries(Object.entries(LESSONS).map(([n, lesson]) => [n, lesson.scenes.map((scene) => scene.title)]));
// 고를 것: 다섯 화 강의의 갈래, 고친 대사와 멤버 색. 8화의 가족 이야기는 판마다 앞에 얹는다.
const PICKS = ['color-ok', 'pick-ban', 'pick-again', 'pick-mom', 'pick-how', 'pick-first', 'take-ok', 'pick-2', 'color-coral', 'pick-thanks', 'pick-own', 'pick-rule', 'pick-who'];
const picksOf = (...first) => [...first, ...(EP === 8 && !first.some((x) => x.startsWith('family-')) ? ['family-see'] : []), ...PICKS];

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
// 앞 화 칸, 이 화 칸, 다음 화 칸(8화면 없음), 맨 아래 단추 묶음이 지금 하는 말.
const steps = (frame) => frame.evaluate((EP) => {
  const clean = (el) => el?.innerText.trim().replace(/\s+/gu, ' ') || null;
  const read = (el, go) => el && { now: el.classList.contains('now'), locked: el.classList.contains('locked'), done: clean(el.querySelector('.done-tag')), note: [...el.querySelectorAll('.town')].map(clean), go: clean(el.querySelector(go)) };
  const at = (n) => read(document.querySelector(`#road .ep${n}`), `#ep${n}Go`), start = (n) => clean(document.querySelector(`#startEp${n}`));
  return { before: at(EP - 1), here: at(EP), next: at(EP + 1), startBefore: start(EP - 1), startHere: start(EP), startNext: start(EP + 1), home: clean(document.querySelector('#goHome')) };
}, EP);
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
  await road.waitForSelector('#s-path.on #road .ep5', { timeout: 15e3 });
  await noMom(road); await pause(500); await lab.shot(page, `${name}-내길`);
  return { road, fans };
}
// 8화는 화 안에 객석과 보상이 있어, 마치면 1화의 객석을 다시 부르지 않고 바로 내 길로 돌아온다(app.mjs). 팬 수는 내 길 위의 「내 팬」에서 읽는다.
async function straightToRoad(page, name) {
  const road = await lab.frameAt(page, '/seoul-arrival/');
  await road.waitForSelector('#s-path.on #road .ep5', { timeout: 40e3 });
  check('8화를 마치면 객석을 다시 부르지 않고 내 길로 돌아온다', !(await road.locator('#s-crowd.on').count()));
  await noMom(road); await pause(700); await lab.shot(page, `${name}-내길`);
  const fans = Number((await road.locator('#fansBtn').innerText()).match(/\d+/u)?.[0]);
  return { road, fans };
}

/* ── 기록 ── */
const season = (account) => account.life()?.season1 ?? null;
const record = (account) => 진도칸읽기(mergeArrival(account.life()?.arrival ?? null, account.life()?.season1 ?? null));
const facts = (account) => { const s = record(account); return { first: s.auditionDoor, door: s.door, color: s.memberColor, own: s.ownLine, room5: !!s.roomScenes[방장면.오화], room6: !!s.roomScenes[방장면.육화] }; };
const DAY = 86400e3, LEADER = { noctin: '형', rivet: '언니' };
// 어디까지 한 학생인가. upTo는 마친 마지막 화(4부터 7), run은 [화, 장면]이다. 5화에 든 학생은 합류(합격, 초대, 방 첫 대화, 색, 고친 대사)를 지났다.
const after = ({ dream = 'idol', call = '누나', team = 'noctin', upTo = EP - 1, run = null } = {}) => async (progress) => {
  await ep1Student({ dream, call })(progress);
  const store = createSeason1Store({ progress }), base = Date.now() - 9 * DAY, when = (n) => base + n * DAY;
  progress.setSeason1({ season1: { ep1DoneAt: base - DAY, team, addr: LEADER[team], firstAudition: { dream, at: base + 1800e3 }, runsOver: [base] } });
  const put = (fn, ...args) => { const r = 적기(store, fn, ...args); if (!r.ok) throw Error(`${fn.name}: ${r.까닭} ${r.글 ?? ''}`); };
  const model = (line) => roomModel(line, 진도칸읽기(store.읽기()));
  const last = run ? Number(run[0].slice(-1)) : upTo;
  for (let n = 2; n <= last; n += 1) {
    const 화 = `s1e0${n}`, at = when(n - 2);
    put(화열기, 화, { 때: at });
    if (n === 5) {
      put(합격, { 첫판: dream }); put(방초대열기, { 때: at + 600e3 }); put(방장면마침, ROOM5, { 모범대사: model, 때: at + 900e3 });
      if (dream === 'idol') put(멤버색고르기, 'coral');
      put(고친대사고르기, 's1e05-a3-c2');
    }
    if (n === 6 && (n <= upTo || run[1] > 4)) put(방장면마침, ROOM6, { 모범대사: model, 때: at + 1800e3 });
    if (n <= upTo) put(화마침, 화, { 때: at + 3600e3 });
  }
  if (run) progress.setSeason1({ season1: { run: { ep: run[0], day: run[1], dream, again: false, at: when(last - 2) } } });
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

// 재생기 끝 단추는 돌아간 화면의 이름을 부른다(12-22 유호님 「여기서 맞춰 줘」)
const roadLabel = async (stage) => { const el = stage.frame.locator('[data-go="road"]').first(); const wide = await el.evaluate((x) => x.scrollWidth <= x.clientWidth + 1 && x.getBoundingClientRect().right <= innerWidth); check('끝 단추의 글이 잘리지 않는다', wide); return (await el.innerText()).trim(); };
const sameRoad = async (ep, label, road) => { same(`${ep}화 끝 단추가 돌아간 화면의 이름과 같다`, label, (await road.locator('#backPath').textContent()).trim()); check(`${ep}화 끝 단추가 합격한 뒤의 이름이다`, !['내 길로', 'To my road', 'Зам руугаа'].includes(label), label); };
/** 한 화를 열어 끝까지 하고, 오늘 기록과 객석을 지나 내 길로 돌아온다. */
async function episode(page, road, account, device, ep, name, { lang = 'ko', picks = picksOf() } = {}) {
  const id = `s1e0${ep}`, lesson = LESSONS[ep], found = new Set(), stage = await play(page, road, ep);
  await until(() => season(account)?.epOpen?.[id], 10e3);
  check(`${ep}화를 처음 연 때가 계정에 남았다`, Number.isFinite(season(account)?.epOpen?.[id]), JSON.stringify(season(account)?.epOpen));
  await walk(stage, { limit: 900e3, picks, until: (now) => now.gos.includes('road'), each: watcher(page, stage, `${name}-${ep}화`, found) });
  await pause(500); await lab.shot(page, `${name}-${ep}화-오늘기록`);
  const wrap = (await stage.frame.evaluate(() => document.querySelector('#panel').innerText)).replace(/\s+/gu, ' ');
  noFlaw(`${ep}화 안`, found);
  await until(() => season(account)?.epDone?.[id]);
  const kept = season(account);
  check(`${ep}화를 마친 때가 계정에 남았다`, Number.isFinite(kept?.epDone?.[id]) && kept.epDone[id] >= kept.epOpen[id], JSON.stringify([kept?.epOpen, kept?.epDone]));
  same(`${ep}화 뒤 이어 하기 자리는 비었다`, kept?.run ?? null, null);
  check(`${ep}화를 처음 마친 수를 한 번만 보냈고 이름, 팀, 색이 없다`, visits(device, ep).length === 1 && !secrets.test(visits(device, ep)[0]), JSON.stringify(device.visits));
  if (lesson.next) check(`${ep}화 끝에 다음 화 예고가 보인다`, wrap.includes(lesson.next.title[lang]) && wrap.includes(lesson.next.line[lang]), wrap.slice(-260));
  const label = await roadLabel(stage);
  await stage.click('road');
  const back = await (ep === 8 ? straightToRoad(page, `${name}-${ep}화뒤`) : throughCrowd(page, `${name}-${ep}화뒤`));
  await sameRoad(ep, label, back.road);
  return back;
}
// 가족 이야기의 답, 나라 물음의 답, 엄마에게 한 말은 계정 어디에도 적히지 않는다(한계 잣대). 이 판이 부른 이름으로 찾는다.
const FAMILY = /family|가족안내|나라물음|momSaid/u;

/* ── 판 ── */
const LAST = { 5: 8, 6: 8, 7: 8 };   // 앞 화의 마지막 장면
const runs = {
  // 앞 화의 마지막 장면에 있던 학생이 그 화를 마치고, 내 길에서 이 화를 열어 끝까지 한다. 객석과 학교를 지나고, again이면 다른 기기에서 다시 한다.
  async 한바퀴({ viewport = { width: 390, height: 844 }, lang = 'ko', dream = 'idol', call = '누나', team = 'noctin', name = `한바퀴-${viewport.width}-${lang}`, again = false, picks = picksOf() } = {}) {
    const P = EP - 1, account = await student(after({ dream, call, team, upTo: P - 1, run: [`s1e0${P}`, LAST[P]] })), had = facts(account);
    const device = await newDevice({ account, viewport, lang, label: name }), page = await device.window(OPEN), road = await openRoad(page), before = await steps(road);
    await lab.shot(page, `${name}-내길-${P}화중`);
    check(`${P}화를 하는 중에는 ${EP}화 칸이 잠겨 있고 누를 것이 없다`, before.here?.locked && !before.here.go && !before.startHere && before.startBefore, JSON.stringify(before));
    if (lang === 'ko') same(`잠긴 까닭은 「${P}화를 마치면 열려요」다`, before.here?.note, [`${P}화를 마치면 열려요`]);
    const prior = await play(page, road, P);
    await walk(prior, { limit: 600e3, picks, until: (now) => now.gos.includes('road') });
    const priorLabel = await roadLabel(prior);
    await prior.click('road');
    const mid = await throughCrowd(page, `${name}-${P}화뒤`), open = await steps(mid.road);
    await sameRoad(P, priorLabel, mid.road);
    check(`${P}화를 마치면 ${EP}화 칸이 「지금 여기」이고 큰 단추는 ${EP}화 시작이다`, open.here?.now && !open.here.locked && open.here.go && open.startHere && !open.startBefore, JSON.stringify(open));
    if (lang === 'ko') same(`${EP}화 단추의 글`, [open.here?.go, open.startHere], [`${EP}화 시작`, `${EP}화 시작`]);

    const here = await episode(page, mid.road, account, device, EP, name, { lang, picks }), done = await steps(here.road);
    check(`${EP === 8 ? '내 팬' : '객석의 팬'}이 ${P}화 뒤보다 늘었다`, here.fans > mid.fans, `${mid.fans} → ${here.fans}`);
    check(`${EP}화 칸은 끝났다고 말하고 다시 할 수 있으며, 큰 단추는 학교다`, done.here?.done && done.here.go && !done.startHere && done.home, JSON.stringify(done));
    if (EP < 8) check(`${EP + 1}화를 열지 않았으면 그 칸은 「곧 열려요」다`, done.next ? true : !done.startNext, JSON.stringify(done.next));
    same('합격, 방, 멤버 색, 고친 대사가 그대로다', { ...facts(account), room6: null }, { ...had, room6: null });
    if (EP === 6) check('6화 밤의 방이 계정에 남았다', facts(account).room6);
    if (EP === 8) { const name = await here.road.locator('#s-path').getAttribute('aria-label'); check('8화를 마치면 길의 이름(내 길 화면의 이름표)이 「내 일정」이다', lang !== 'ko' || name === '내 일정', name); }
    check('가족 이야기와 나라 물음의 답은 계정에 없다', !FAMILY.test(JSON.stringify(account.life())), '');
    await here.road.locator('#goHome').click();
    const school = await schoolAt(page).catch((error) => { console.log(`     ${error.message.slice(0, 200)}`); return null; });
    check('학교가 열린다', school);
    if (school) { await pause(800); await lab.shot(page, `${name}-학교`); same(`학교에서 다시 연 내 길도 ${EP}화를 마친 것으로 보인다`, await steps(await openRoad(page, 'school')), done); }
    quiet(device, name);
    if (account.unknown.length) check('점검판에 없는 곳을 부르지 않았다', false, [...new Set(account.unknown)].join(' | '));
    if (!again) return;
    const other = await newDevice({ account, viewport, lang, label: `${name}-둘째` }), second = await other.window(TOWN), way = await openRoad(second, 'town'), away = await steps(way);
    same('다른 기기의 내 길도 같다', { ...away, home: undefined }, { ...done, home: undefined });
    const was = JSON.parse(JSON.stringify(season(account))), keptFacts = facts(account), replay = await play(second, way, EP);
    await walk(replay, { limit: 900e3, picks, until: (now) => now.gos.includes('road') });
    await until(() => JSON.stringify(season(account)) !== JSON.stringify(was), 6000);
    same('다시 해도 처음 연 때와 마친 때가 그대로다', [season(account).epOpen, season(account).epDone], [was.epOpen, was.epDone]);
    same('다시 해도 합격, 방, 멤버 색이 그대로다', facts(account), keptFacts);
    same('다시 한 판은 셈을 또 보내지 않는다', visits(other, EP), []);
    quiet(other, '둘째 기기');
  },

  // 여덟 칸(문 둘, 부르는 말 둘, 팀 둘) 가운데 한 칸에서 이 화를 끝까지 간다.
  async 칸(dream, call, team) {
    const name = `${dream}-${call}-${team}`, account = await student(after({ dream, call, team })), device = await newDevice({ account, label: name }), page = await device.window(OPEN), stage = await play(page, await openRoad(page), EP), found = new Set();
    await walk(stage, { picks: picksOf(), limit: 900e3, until: (now) => now.gos.includes('road'), each: async (now) => { for (const flaw of await flaws(stage).catch(() => [])) found.add(`${now.tag} ${flaw}`); } });
    await until(() => season(account)?.epDone?.[`s1e0${EP}`], 10e3);
    check(`${name}: ${EP}화를 마친 때가 남았다`, Number.isFinite(season(account)?.epDone?.[`s1e0${EP}`]), JSON.stringify(season(account)?.epDone));
    noFlaw(name, found); quiet(device, name); await device.context.close();
  },

  // 어느 장면에서 쪽을 닫아도 그 장면 처음부터 이어진다. 마지막 장면까지 이어서 마친다.
  async 이어하기() {
    const id = `s1e0${EP}`, account = await student(after({})), names = NAMES[EP];
    for (let n = 1; n <= names.length; n++) {
      const device = await newDevice({ account, label: `이어하기${EP}-${n}` }), page = await device.window(OPEN), road = await openRoad(page), all = await steps(road), cell = all.here, start = all.startHere;
      if (n === 1) same(`처음에는 「${EP}화 시작」이다`, [cell?.go, start], [`${EP}화 시작`, `${EP}화 시작`]);
      else check(`${EP}화 장면 ${n}에서 이어진다고 말한다`, /이어 하기/u.test(start ?? '') && cell?.go?.includes(names[n - 1].ko), JSON.stringify([start, cell?.go]));
      const stage = await play(page, road, EP), last = n === names.length;
      await walk(stage, { picks: picksOf(), limit: 400e3, until: (now) => (last ? now.gos.includes('road') : now.tag.startsWith(`EP.0${EP} Scene ${n + 1}`) || now.gos.includes('rest') || now.gos.includes('road')) });
      if (last) await until(() => season(account)?.epDone?.[id], 8000); else await until(() => season(account)?.run?.day === n + 1 || season(account)?.epDone?.[id], 8000);
      const kept = season(account);
      if (last || kept?.epDone?.[id]) { check(`${EP}화를 이어서 끝까지 마쳤다(장면 ${n})`, kept?.epDone?.[id]); if (!last) check('마친 뒤의 한 번 더는 이어 하기 자리가 아니다', !kept.run, JSON.stringify(kept.run)); }
      else same(`${EP}화 장면 ${n}을 지나면 자리가 ${n + 1}로 남는다`, [kept?.run?.ep, kept?.run?.day], [id, n + 1]);
      quiet(device, `${EP}화 이어하기 ${n}`);
      await device.context.close();          // 말없이 닫는다
      if (kept?.epDone?.[id]) break;
    }
  },

  // 합격한 학생이 2화부터 4화를 다시 하면, 끝 단추가 객석과 내 길이 부르는 이름과 같다(12-22). 화면은 언어를 바꿔 가며 본다.
  async 앞화다시() {
    for (const [ep, dream, lang, viewport] of [[2, 'idol', 'ko', { width: 390, height: 844 }], [3, 'actor', 'en', { width: 390, height: 844 }], [4, 'idol', 'mn', { width: 320, height: 568 }]]) {
      const name = `앞화다시-${ep}화-${dream}-${lang}`, account = await student(after({ dream, upTo: 5 })), device = await newDevice({ account, viewport, lang, label: name }), page = await device.window(OPEN), had = facts(account), found = new Set();
      const stage = await play(page, await openRoad(page), ep);
      await walk(stage, { picks: ['pick-thanks', ...picksOf()], limit: 600e3, until: (now) => now.gos.includes('road'), each: async (now) => { for (const flaw of await flaws(stage).catch(() => [])) found.add(`${now.tag} ${flaw}`); } });
      await pause(400); await lab.shot(page, `${name}-오늘기록`);
      const label = await roadLabel(stage);
      await stage.click('road');
      const back = await throughCrowd(page, name);
      await sameRoad(ep, label, back.road);
      noFlaw(name, found); same(`${name}: 합격이 그대로다`, facts(account), had); quiet(device, name); await device.context.close();
    }
  },

  // 앞 화를 마치지 않은 계정에는 이 화를 누를 것이 없다.
  async 잠김() {
    const account = await student(after({ upTo: EP - 2 })), device = await newDevice({ account, label: `${EP - 2}화까지` }), page = await device.window(OPEN), cell = await steps(await openRoad(page));
    await pause(400); await lab.shot(page, `잠김-${EP - 2}화까지`);
    check(`${EP}화 칸은 「${EP - 1}화를 마치면 열려요」이고 누를 것이 없다`, cell.here?.note.join(' ') === `${EP - 1}화를 마치면 열려요` && !cell.here.go && cell.here.locked && cell.startBefore, JSON.stringify(cell));
    quiet(device, `${EP - 2}화까지`);
  },

  // 말하기를 쓸 수 없어도 끝까지 가고 마침이 저장된다: 꺼진 서버, 하루 횟수가 찬 학생. 8화에서는 가족 이야기를 넘기고 간다.
  async 말하기없이() {
    if (!talkRoot) throw Error('SYNK_TALK_NEW로 말하기 서버 사본을 가리켜야 한다');
    for (const [name, make] of [['꺼짐', (id) => openSpeaking({ talkRoot, accountId: id, enabled: false })], ['하루횟수', (id) => openSpeaking({ talkRoot, accountId: id, dramaLimit: 2 })]]) {
      const account = await student(after({})); account.speaking = make(A);
      const device = await newDevice({ account, label: name }), page = await device.window(OPEN), stage = await play(page, await openRoad(page), EP), found = new Set();
      await walk(stage, { picks: picksOf(...(EP === 8 ? ['family-pass'] : [])), limit: 900e3, until: (now) => now.gos.includes('road'), each: async (now) => { for (const flaw of await flaws(stage).catch(() => [])) found.add(`${now.tag} ${flaw}`); } });
      await until(() => season(account)?.epDone?.[`s1e0${EP}`], 10e3);
      check(`${name}: ${EP}화를 마친 때가 남았다`, Number.isFinite(season(account)?.epDone?.[`s1e0${EP}`]), JSON.stringify(season(account)?.epDone));
      noFlaw(name, found); await lab.shot(page, `말하기없이-${name}`);
      quiet(device, name);
      await device.context.close();
    }
  },

  // 마지막 장면에서 연결이 끊겼다: 이 기기에 저장했다고 말하고, 이어지면 계정에 닿는다. 셈은 한 번이다.
  async 끊김() {
    const id = `s1e0${EP}`, lastScene = NAMES[EP].length - 1, account = await student(after({})), device = await newDevice({ account, label: '끊김' }), page = await device.window(OPEN), stage = await play(page, await openRoad(page), EP);
    // 8화는 오늘 기록에서 저장을 알린 뒤 내 객석과 쿠키로 이어지고 내 길 단추는 쿠키에 있다. 그래서 끊은 뒤 지나간 판의 글을 모두 모아 본다
    let cut = false, seen = '';
    const panel = async () => (await stage.frame.evaluate(() => document.querySelector('#panel')?.innerText ?? '')).replace(/\s+/gu, ' ');
    await walk(stage, { picks: picksOf(), limit: 600e3, until: (now) => now.gos.includes('road'), each: async (now) => { if (!cut && (now.tag.startsWith(`EP.0${EP} Scene ${lastScene}`) || now.gos.includes('finish'))) { cut = true; await until(() => season(account)?.run?.day === lastScene, 10e3); account.offline = true; } else if (cut) seen += ` ${await panel()}`; } });
    const told = `${seen} ${await panel()}`;
    await pause(400); await lab.shot(page, '끊김-끝');
    check('마지막 이야기 장면에서 끊었다', cut);
    check('끊긴 동안에는 이 기기에 저장했다고 말한다', /이 기기에 저장했어요/u.test(told), told.slice(-200));
    account.offline = false;
    await stage.click('road');
    await (EP === 8 ? straightToRoad : throughCrowd)(page, '끊김');
    await until(() => season(account)?.epDone?.[id], 40e3);
    check('이어지면 마친 때가 계정에 닿는다', Number.isFinite(season(account)?.epDone?.[id]), JSON.stringify(season(account)?.epDone));
    check('셈은 모두 합쳐 한 번이다', visits(device, EP).length === 1, JSON.stringify(device.visits));
    same('끊김: 쪽의 오류가 없다', device.problems.filter((x) => !/Failed to load resource|net::ERR/u.test(x)), []);
  },
};

/* ── 돌리기 ── */
const list = {
  한바퀴: () => runs.한바퀴(),
  넓은화면: () => runs.한바퀴({ viewport: { width: 1440, height: 900 }, dream: 'actor', call: '언니', team: 'rivet' }),
  몽골어320: () => runs.한바퀴({ viewport: { width: 320, height: 568 }, lang: 'mn', call: '언니', team: 'rivet', again: true }),
  영어: () => runs.한바퀴({ lang: 'en', dream: 'actor', picks: picksOf('pick-jon', 'pick-breath', 'pick-meal', 'pick-sorry', ...(EP === 8 ? ['family-pass'] : [])) }),
  이어하기: () => runs.이어하기(),
  앞화다시: () => runs.앞화다시(),
  잠김: () => runs.잠김(),
  말하기없이: () => runs.말하기없이(),
  끊김: () => runs.끊김(),
};
for (const dream of ['idol', 'actor']) for (const call of ['누나', '언니']) for (const team of ['noctin', 'rivet']) list[`칸-${dream}-${call}-${team}`] = () => runs.칸(dream, call, team);
try {
  for (const [name, run] of Object.entries(list)) {
    if (only.length && !only.some((x) => name === x || (x === '칸' && name.startsWith('칸-')))) continue;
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
