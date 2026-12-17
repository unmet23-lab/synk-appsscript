// 3화를 진짜 앱 안에서 2화 끝부터 3화 끝까지 눌러 본다(장 261217-LIFE-seoul-drama-ep3-play 완료 조건).
//   node 처음부터끝까지.mjs <캡처 폴더> [판 이름 …]
// 앱, 가짜 계정 서버, 기기와 창은 2화의 점검판(../../2화재생-20261215/점검/점검판.mjs)을 그대로 쓴다. 운영 계정과 운영 서버는 부르지 않는다.
//   SYNK_WORLD_PUBLIC_PAYLOAD=<빌드한 world 폴더>면 공개판을, SYNK_WORLD_LIVE=https://synk.im이면 지금 공개된 파일을 본다. 둘 다 없으면 개발 서버다.
//   SYNK_TALK_NEW=<말하기 서버 사본>이 있으면 말하기도 그 서버 코드로 판정한다. 없으면 말하기 통로가 쉬는 판이다.
//   공용 Documents/SYNK-talk는 옛 판이라 말하기 런타임이 없다. SYNK-talk origin/master의 lib와 config를 git archive로 꺼낸 폴더를 준다(현장 노트 시험_화면확인).
// 재생기 안은 재생기의 손과 눈(pilot/story/qa/stage.mjs)을 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { A, LIFE_KEY, ep1Student, lifeRecord, openLab } from '../../2화재생-20261215/점검/점검판.mjs';
import { openSpeaking } from '../../2화재생-20261215/점검/말하기서버.mjs';
import { flaws, hands, lessonFile, walk } from '../../../pilot/story/qa/stage.mjs';

const out = path.resolve(process.argv[2] || '.tmp/ep3-lab'), only = process.argv.slice(3);
const talkRoot = process.env.SYNK_TALK_NEW || null;
const lab = await openLab({ out });
const results = [];
let running = '';
const check = (name, ok, more = '') => { results.push({ 판: running, name, ok: !!ok, more: String(more) }); console.log(`${ok ? '  맞음' : '✗ 어긋남'}  ${name}${more !== '' ? `  (${String(more).slice(0, 400)})` : ''}`); };
const same = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got) === JSON.stringify(want) ? '' : `온 값 ${JSON.stringify(got)} 바란 값 ${JSON.stringify(want)}`);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (test, ms = 15e3, step = 80) => { for (const end = Date.now() + ms; Date.now() < end; await pause(step)) { const v = await test(); if (v) return v; } return null; };

/* ── 내 길 ── */
// 3화를 여는 스위치(season1-store.mjs의 열린화)를 학생과 똑같이 본다. 이 PC에서만 듣는 ?ep3=1은 주지 않는다.
const OPEN = '?seoul=road', TOWN = '?opening=off';
const { lesson } = lessonFile('s1e03');
const NAMES = lesson.scenes.map((scene) => scene.title);
const CHOICES = lesson.scenes.flatMap((scene) => scene.items ?? []).flatMap((item) => item.options ?? []).map((option) => `pick-${option.id}`);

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
// 2화, 3화, 4화 칸과 맨 아래 단추 묶음이 지금 하는 말. 4화 칸은 길에서 3화 칸 바로 앞(화면에서는 위)에 있다.
const steps = (frame) => frame.evaluate(() => {
  const clean = (el) => el?.innerText.trim().replace(/\s+/gu, ' ') || null;
  const read = (el, go) => el && { now: el.classList.contains('now'), locked: el.classList.contains('locked'), done: clean(el.querySelector('.done-tag')), note: [...el.querySelectorAll('.town')].map(clean), go: clean(el.querySelector(go)) };
  const three = document.querySelector('#road .ep3');
  return { two: read(document.querySelector('#road .ep2'), '#ep2Go'), three: read(three, '#ep3Go'), four: read(three?.previousElementSibling, 'button'),
    start2: clean(document.querySelector('#startEp2')), start3: clean(document.querySelector('#startEp3')), home: clean(document.querySelector('#goHome')), again: clean(document.querySelector('#startEp')) };
});
async function dramaAt(page, what) {
  const frame = await lab.frameAt(page, '/drama/', 60e3), stage = hands(frame);
  await stage.waitFor((now) => now.gos.length > 0, { limit: 60e3, what });
  return stage;
}
async function play(page, road, ep = 3) {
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
  await road.waitForSelector('#s-path.on #road .ep3', { timeout: 15e3 });
  await noMom(road); await pause(500); await lab.shot(page, `${name}-내길`);
  return { road, fans };
}

/* ── 기록 ── */
const season = (account) => account.life()?.season1 ?? null;
const DAY = 86400e3, LEADER = { noctin: '형', rivet: '언니' };
// 2화를 어디까지 한 학생인가. day를 주면 그 장면에서 이어 하는 중이고, done이면 2화를 마쳤다.
const after1 = ({ dream = 'idol', call = '누나', team = 'noctin', day = null, done = false, run3 = null } = {}) => async (progress) => {
  await ep1Student({ dream, call })(progress);
  const at = Date.now() - 2 * DAY;
  if (day === null && !done) return;
  progress.setSeason1({ season1: { ep1DoneAt: at - DAY, epOpen: { s1e02: at, ...(run3 ? { s1e03: at + 7200e3 } : {}) }, epDone: done ? { s1e02: at + 3600e3 } : {}, team, addr: LEADER[team], firstAudition: { dream, at: at + 1800e3 },
    run: run3 ? { ep: 's1e03', day: run3, dream, again: false, at: at + 7200e3 } : done ? null : { ep: 's1e02', day, dream, again: false, at }, runsOver: done ? [at] : [] } });
};
async function student(make, { id = A } = {}) {
  const account = await lab.openAccount(id, { records: { [LIFE_KEY]: await lifeRecord(id, make) } });
  if (talkRoot) account.speaking = openSpeaking({ talkRoot, accountId: id });
  return account;
}
const RATE = Number(process.env.SYNK_LAB_RATE || 4), newDevice = (over) => lab.newDevice({ rate: RATE, ...over });
const quiet = (device, name) => { same(`${name}: 콘솔과 쪽의 오류가 없다`, device.problems, []); same(`${name}: 바깥으로 나간 요청이 없다`, device.external, []); };
const noFlaw = (name, found) => same(`${name}: 화면의 흠이 없다`, [...found], []);
const ep3Visits = (device) => device.visits.filter((x) => /world_ep3_done/u.test(String(x)));
const secrets = /사라|SARA|rivet|noctin|누나|언니|선배/u;

/* ── 판 ── */
const runs = {
  // 2화의 마지막 장면에 있던 학생이 2화를 마치고, 내 길에서 3화를 열어 끝까지 하고, 객석과 학교를 지난다. 그 뒤 다른 기기에서 다시 한다.
  async 한바퀴({ viewport = { width: 390, height: 844 }, lang = 'ko', dream = 'idol', call = '누나', team = 'noctin', name = `한바퀴-${viewport.width}-${lang}`, again = true, scale = 1 } = {}) {
    const account = await student(after1({ dream, call, team, day: 5 })), device = await newDevice({ account, viewport, lang, label: name, scale }), page = await device.window(OPEN), road = await openRoad(page);
    const before = await steps(road);
    await lab.shot(page, `${name}-내길-2화중`);
    check('2화를 하는 중에는 3화 칸이 잠겨 있고 누를 것이 없다', before.three?.locked && !before.three.go && !before.start3 && before.start2, JSON.stringify(before));
    if (lang === 'ko') check('잠긴 까닭은 「2화를 마치면 열려요」다', before.three?.note.join(' ') === '2화를 마치면 열려요', JSON.stringify(before.three));

    const two = await play(page, road, 2);
    await walk(two, { limit: 600e3 });
    await two.waitFor((now) => now.gos.includes('road'), { limit: 30e3, what: '2화 끝의 「내 길로」' });
    await pause(500); await lab.shot(page, `${name}-2화끝`);
    await two.click('road');
    const mid = await throughCrowd(page, `${name}-2화뒤`), open = await steps(mid.road);
    check('2화를 마치면 3화 칸이 「지금 여기」이고 큰 단추는 3화 시작이다', open.three?.now && !open.three.locked && open.three.go && open.start3 && !open.start2, JSON.stringify(open));
    if (lang === 'ko') same('3화 단추의 글', [open.three?.go, open.start3], ['3화 시작', '3화 시작']);
    check('2화 칸은 끝났다고 말하고 다시 할 수 있다', open.two?.done && open.two.go && !open.two.now, JSON.stringify(open.two));
    check('4화 칸은 아직 아무 말도 하지 않는다', !open.four?.note.length && !open.four?.go, JSON.stringify(open.four));

    const found = new Set(), stage = await play(page, mid.road);
    await until(() => season(account)?.epOpen?.s1e03, 10e3);
    check('3화를 처음 연 때가 계정에 남았다', Number.isFinite(season(account)?.epOpen?.s1e03), JSON.stringify(season(account)?.epOpen));
    await walk(stage, { limit: 900e3, picks: CHOICES, each: watcher(page, stage, name, found) });
    await stage.waitFor((now) => now.gos.includes('road'), { limit: 30e3, what: '3화 끝의 「내 길로」' });
    await pause(500); await lab.shot(page, `${name}-오늘기록`);
    const wrap = (await stage.frame.evaluate(() => document.querySelector('#panel').innerText)).replace(/\s+/gu, ' ');
    noFlaw('3화 안', found);
    await until(() => season(account)?.epDone?.s1e03);
    const kept = season(account);
    check('마친 때가 계정에 남았다', Number.isFinite(kept?.epDone?.s1e03) && kept.epDone.s1e03 >= kept.epOpen.s1e03, JSON.stringify([kept?.epOpen, kept?.epDone]));
    same('이어 하기 자리는 비었다', kept?.run ?? null, null);
    check('처음 마친 수를 한 번만 보냈고 이름과 팀이 없다', ep3Visits(device).length === 1 && !secrets.test(ep3Visits(device)[0]), JSON.stringify(device.visits));
    check('끝에 4화 예고가 보인다', wrap.includes(lesson.next.title[lang]) && wrap.includes(lesson.next.line[lang]), wrap.slice(-260));
    check('예고에서 저절로 넘어가지 않는다', (await pause(2500), (await stage.look()).gos.includes('road')));

    await stage.click('road');
    const end = await throughCrowd(page, `${name}-3화뒤`), done = await steps(end.road);
    check('객석의 팬이 2화 뒤보다 늘었다', end.fans > mid.fans, `${mid.fans} → ${end.fans}`);
    check('3화 칸은 끝났다고 말하고 다시 할 수 있으며, 큰 단추는 학교다', done.three?.done && done.three.go && !done.start3 && !done.start2 && done.home, JSON.stringify(done));
    check('4화 칸이 「곧 열려요」다', done.four?.note.length === 1 && !done.four.go && (lang !== 'ko' || done.four.note[0] === '곧 열려요'), JSON.stringify(done.four));
    await end.road.locator('#goHome').click();
    const school = await schoolAt(page).catch((error) => { console.log(`     ${error.message.slice(0, 200)}`); return null; });
    check('학교가 열린다', school);
    if (school) {
      await pause(800); await lab.shot(page, `${name}-학교`);
      same('학교에서 다시 연 내 길도 3화를 마친 것으로 보인다', await steps(await openRoad(page, 'school')), done);
    }
    quiet(device, '한바퀴');
    if (account.unknown.length) check('점검판에 없는 곳을 부르지 않았다', false, [...new Set(account.unknown)].join(' | '));
    if (!again) return;
    // 다른 기기: 같은 값이 보이고, 다시 해도 처음 연 때와 마친 때가 그대로이며 셈을 또 보내지 않는다.
    const other = await newDevice({ account, viewport, lang, label: `${name}-둘째` }), second = await other.window(TOWN), way = await openRoad(second, 'town');
    // 맨 아래 큰 단추의 글은 어디서 길을 열었는지에 따른다(3화 끝 객석을 지나면 「학교로 가기」, 우리 동네에서 열면 「우리 동네로」). 1화와 2화의 규칙 그대로라 견주지 않는다.
    const away = await steps(way);
    same('다른 기기의 내 길도 같다', { ...away, home: undefined }, { ...done, home: undefined });
    same('우리 동네에서 연 길의 큰 단추는 「우리 동네로」다', lang === 'ko' ? away.home : '우리 동네로', '우리 동네로');
    const was = JSON.parse(JSON.stringify(season(account))), replay = await play(second, way);
    await walk(replay, { limit: 900e3, picks: CHOICES });
    await until(() => JSON.stringify(season(account)) !== JSON.stringify(was), 6000);
    same('다시 해도 처음 연 때와 마친 때가 그대로다', [season(account).epOpen, season(account).epDone], [was.epOpen, was.epDone]);
    same('다시 한 판은 셈을 또 보내지 않는다', ep3Visits(other), []);
    quiet(other, '둘째 기기');
  },

  // 어느 장면에서 쪽을 닫아도 그 장면 처음부터 이어진다.
  async 이어하기() {
    const account = await student(after1({ done: true }));
    for (let n = 1; n <= NAMES.length; n++) {
      const device = await newDevice({ account, label: `이어하기-${n}` }), page = await device.window(OPEN), road = await openRoad(page), cell = await steps(road);
      if (n === 1) same('처음에는 「3화 시작」이다', [cell.three?.go, cell.start3], ['3화 시작', '3화 시작']);
      else check(`장면 ${n}에서 이어진다고 말한다`, /이어 하기/u.test(cell.start3 ?? '') && cell.three?.go?.includes(NAMES[n - 1].ko), JSON.stringify([cell.start3, cell.three?.go]));
      const stage = await play(page, road), last = n === NAMES.length;
      await walk(stage, { picks: CHOICES, limit: 400e3, until: (now) => (last ? now.wrap : now.tag === `EP.03 Scene ${n + 1}` || now.gos.includes('rest')) });
      if (last) await until(() => season(account)?.epDone?.s1e03, 8000); else await until(() => season(account)?.run?.day === n + 1, 8000);
      const kept = season(account);
      if (last) check('다섯째까지 이어서 마쳤다', kept?.epDone?.s1e03); else same(`장면 ${n}을 지나면 자리가 ${n + 1}로 남는다`, [kept?.run?.ep, kept?.run?.day], ['s1e03', n + 1]);
      quiet(device, `이어하기 ${n}`);
      await device.context.close();          // 말없이 닫는다
    }
  },

  // 열림 표의 앞 두 줄: 손님, 그리고 1화만 마친 계정. 어느 쪽에도 3화를 누를 것이 없다.
  async 잠김() {
    const when = Date.now() - DAY, guest = await newDevice({ opening: false, label: '손님' }), page = await guest.window(TOWN);
    const card = { version: 1, stage: 'card', dream: 'idol', name: '볼로르', nameEn: 'BOLOR', from: '몽골', call: '언니', look: 'mn_f', issuedAt: when, scenes: [{ id: 'booth', at: when }, { id: 's1e01.wrap', at: when + 60e3, lines: 5 }], best: {}, lights: 5, momAnswer: 'ok', momAt: when + 90e3, updatedAt: when + 90e3 };   // 2화 점검(돌아온 손님)이 쓴 학생증 꼴 그대로
    await page.evaluate(({ card, at }) => { localStorage.setItem('synk.world.arrival.v1:guest', JSON.stringify(card)); localStorage.setItem('synk.world.season1.v1:guest', JSON.stringify({ version: 1, ep1DoneAt: at })); }, { card, at: when + 60e3 });
    await page.goto(`${lab.url}/world/${TOWN}`, { waitUntil: 'domcontentloaded' });
    await firstRun(page);   // 손님은 로그인하고 돌아오는 주소(OPEN)가 아니라, 첫 물음을 지나 우리 동네의 「내 길」 문으로 간다
    const seen = await steps(await openRoad(page, 'town'));
    await pause(400); await lab.shot(page, '잠김-손님');
    check('손님의 3화 칸은 「곧 열려요」이고 누를 것이 없다', seen.three?.note[0] === '곧 열려요' && !seen.three.go && !seen.start3, JSON.stringify(seen));
    check('손님의 2화 칸은 로그인을 권한다', /로그인하면 2화가 이어져요/u.test(JSON.stringify(seen.two)), JSON.stringify(seen.two));
    quiet(guest, '손님');
    const account = await student(after1()), device = await newDevice({ account, label: '1화만' }), mine = await device.window(OPEN), cell = await steps(await openRoad(mine));
    await pause(400); await lab.shot(mine, '잠김-1화만');
    check('1화만 마친 계정의 3화 칸은 「2화를 마치면 열려요」이고 누를 것이 없다', cell.three?.note.join(' ') === '2화를 마치면 열려요' && !cell.three.go && cell.three.locked && cell.start2, JSON.stringify(cell));
    quiet(device, '1화만');
  },

  // 3화를 하던 중에 이미 마친 2화를 다시 열어도 이어 하기 자리는 3화의 것으로 남는다. 2화 다시 하기는 그 창에서만 이어지고, 닫으면 다음에 처음부터다.
  // 3화를 마친 기록은 생기지도 지워지지도 않는다.
  async 두화() {
    const account = await student(after1({ done: true, run3: 3 })), device = await newDevice({ account, label: '두화' }), page = await device.window(OPEN), road = await openRoad(page), cell = await steps(road);
    check('3화 3번 장면에서 이어진다고 말한다', /이어 하기/u.test(cell.start3 ?? '') && cell.three?.go?.includes(NAMES[2].ko), JSON.stringify(cell.three));
    const seat = season(account)?.run ?? null;
    const two = await (async () => { await road.locator('#ep2Go').click(); return dramaAt(page, '2화의 첫 단추'); })();
    await walk(two, { limit: 300e3, until: (now) => now.tag === 'EP.02 Scene 2' || now.gos.includes('rest') });
    await pause(2500);
    same('자리는 3화의 것으로 남는다', [season(account)?.run?.ep ?? null, season(account)?.run?.at ?? null], [seat?.ep ?? 's1e03', seat?.at ?? null]);
    quiet(device, '두화'); await device.context.close();
    const next = await newDevice({ account, label: '두화-다시' }), again = await next.window(OPEN), now = await steps(await openRoad(again));
    await pause(400); await lab.shot(again, '두화-뒤');
    same('3화는 3번 장면에서 이어지고 2화 다시 하기는 처음부터다', [/이어 하기/u.test(now.start3 ?? '') && !!now.three?.go?.includes(NAMES[2].ko), /이어 하기/u.test(now.two?.go ?? '')], [true, false]);
    check('2화를 마친 때는 그대로고 3화 마침은 생기지 않았다', Number.isFinite(season(account)?.epDone?.s1e02) && !season(account)?.epDone?.s1e03, JSON.stringify(season(account)?.epDone));
    quiet(next, '두화 다시');
  },

  // 말하기를 쓸 수 없어도 끝까지 가고 마침이 저장된다: 꺼진 서버, 하루 횟수가 찬 학생.
  async 말하기없이() {
    if (!talkRoot) throw Error('SYNK_TALK_NEW로 말하기 서버 사본을 가리켜야 한다');
    for (const [name, make] of [['꺼짐', (id) => openSpeaking({ talkRoot, accountId: id, enabled: false })], ['하루횟수', (id) => openSpeaking({ talkRoot, accountId: id, dramaLimit: 2 })]]) {
      const account = await student(after1({ done: true })); account.speaking = make(A);
      const device = await newDevice({ account, label: name }), page = await device.window(OPEN), stage = await play(page, await openRoad(page)), found = new Set();
      await walk(stage, { picks: CHOICES, limit: 900e3, each: async (now) => { for (const flaw of await flaws(stage).catch(() => [])) found.add(`${now.tag} ${flaw}`); } });
      await stage.waitFor((now) => now.gos.includes('road'), { limit: 30e3, what: '「내 길로」' });
      await until(() => season(account)?.epDone?.s1e03, 10e3);
      check(`${name}: 마친 때가 남았다`, Number.isFinite(season(account)?.epDone?.s1e03), JSON.stringify(season(account)?.epDone));
      noFlaw(name, found); await lab.shot(page, `말하기없이-${name}`);
      quiet(device, name);
      await device.context.close();
    }
  },

  // 3화 끝에서 연결이 끊겼다: 이 기기에 저장했다고 말하고, 이어지면 계정에 닿는다. 이 기기에 저장된 마침도 처음 마친 것이라 그때 한 번 세고, 계정에 닿은 뒤에 또 세지 않는다.
  async 끊김() {
    const account = await student(after1({ done: true, run3: 5 })), device = await newDevice({ account, label: '끊김' }), page = await device.window(OPEN), stage = await play(page, await openRoad(page));
    let cut = false;
    await walk(stage, { picks: CHOICES, limit: 600e3, each: async (now) => { if (!cut && /^(?:New situation|EP\.03 · New)/u.test(now.tag) || !cut && now.gos.includes('finish')) { cut = true; account.offline = true; } } });
    if (!cut) account.offline = true;
    await stage.waitFor((now) => now.gos.includes('road'), { limit: 60e3, what: '「내 길로」' });
    const told = (await stage.frame.evaluate(() => document.querySelector('#panel').innerText)).replace(/\s+/gu, ' ');
    await pause(400); await lab.shot(page, '끊김-끝');
    check('끊긴 동안에는 이 기기에 저장했다고 말한다', /이 기기에 저장했어요/u.test(told), told.slice(-200));
    account.offline = false;
    await stage.click('road');
    await throughCrowd(page, '끊김');
    await until(() => season(account)?.epDone?.s1e03, 40e3);
    check('이어지면 마친 때가 계정에 닿는다', Number.isFinite(season(account)?.epDone?.s1e03), JSON.stringify(season(account)?.epDone));
    check('셈은 모두 합쳐 한 번이다', ep3Visits(device).length === 1, JSON.stringify(device.visits));
    same('끊김: 쪽의 오류가 없다', device.problems.filter((x) => !/Failed to load resource|net::ERR/u.test(x)), []);
  },
};

/* ── 돌리기 ── */
const list = {
  한바퀴: () => runs.한바퀴(),
  넓은화면: () => runs.한바퀴({ viewport: { width: 1440, height: 900 }, dream: 'actor', call: '언니', team: 'rivet', again: false }),
  몽골어320: () => runs.한바퀴({ viewport: { width: 320, height: 640 }, lang: 'mn', call: '언니', team: 'rivet', again: false }),
  영어: () => runs.한바퀴({ lang: 'en', dream: 'actor', again: false }),
  이어하기: () => runs.이어하기(),
  잠김: () => runs.잠김(),
  두화: () => runs.두화(),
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
