// 2화를 진짜 앱 안에서 처음부터 끝까지 눌러 본다(장 261215-LIFE-seoul-drama-ep2-play 완료 조건).
//   node 처음부터끝까지.mjs <캡처 폴더> [판 이름 …]
//   SYNK_WORLD_PUBLIC_PAYLOAD=<빌드한 world 폴더>면 공개판을, 없으면 개발 서버를 본다. SYNK_TALK_NEW=<새 말하기 서버 사본>이 있으면 말하기도 그 서버 코드로 판정한다.
// 재생기 안은 재생기 갈래의 손과 눈(story/qa/stage.mjs)을 쓴다. 이 대본은 앱, 내 길, 객석, 학교와 계정 기록까지 이어서 본다.
import fs from 'node:fs';
import path from 'node:path';
import { A, B, LIFE_KEY, ep1Student, lifeRecord, openLab } from './점검판.mjs';
import { openSpeaking } from './말하기서버.mjs';
import { flaws, hands, walk } from '../../../pilot/story/qa/stage.mjs';

const out = path.resolve(process.argv[2] || '.tmp/ep2-lab'), only = process.argv.slice(3);
const talkRoot = process.env.SYNK_TALK_NEW || null;
const lab = await openLab({ out });
const results = [];
let running = '';
const check = (name, ok, more = '') => { results.push({ 판: running, name, ok: !!ok, more: String(more) }); console.log(`${ok ? '  맞음' : '✗ 어긋남'}  ${name}${more !== '' ? `  (${String(more).slice(0, 400)})` : ''}`); };
const same = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got) === JSON.stringify(want) ? '' : `온 값 ${JSON.stringify(got)} 바란 값 ${JSON.stringify(want)}`);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (test, ms = 15e3, step = 80) => { for (const end = Date.now() + ms; Date.now() < end; await pause(step)) { const v = await test(); if (v) return v; } return null; };

/* ── 앱에서 누르는 손 ── */
// 내 길로 들어가는 길은 셋이다. 로그인하고 돌아오는 주소(OPEN)는 내 길을 바로 열고, 우리 동네(TOWN)에서는 「내 길」 문을, 학교에서는 「내 길 · 내 객석」을 누른다.
const OPEN = '?seoul=road&ep2=1', TOWN = '?opening=off&ep2=1';
async function openRoad(page, from = 'link') {
  if (from === 'town') await page.locator('#my-road-button:visible').first().click();
  if (from === 'school') { const school = await schoolAt(page); await school.locator('#road').click(); }
  return roadAt(page, 60e3);
}
async function schoolAt(page, ms = 60e3) {
  const school = await lab.frameAt(page, '/school/', ms);
  await school.waitForSelector('#road', { state: 'visible', timeout: ms });
  await school.waitForFunction(() => !document.querySelector('#campus.hold, #gate.on'), null, { timeout: ms }).catch(() => {});
  return school;
}
// 기록을 고르거나 「저장된 내 길에서 이어 보기」를 누르면 앞 틀이 닫히고 새 틀이 열린다. 닫히는 틀을 붙잡았으면 새 틀을 다시 찾는다.
async function roadAt(page, ms = 25e3, not = null) {
  for (const end = Date.now() + ms; ;) {
    const left = end - Date.now(); if (left <= 0) throw Error('내 길이 열리지 않았다');
    const frame = await lab.frameAt(page, '/seoul-arrival/', left);
    if (frame === not) { await pause(100); continue; }
    try { await frame.waitForSelector('#s-path.on #road .steps', { timeout: Math.max(1, end - Date.now()) }); await noMom(frame); return frame; }
    catch (error) { if (!/detached|destroyed/iu.test(String(error))) throw error; await pause(100); }
  }
}
// 아직 답하지 않은 학생에게는 내 길에 엄마 쪽지가 뜬다(1화의 것). 학생처럼 「그냥 닫기」를 누른다.
async function noMom(frame) {
  if (!(await until(() => frame.evaluate(() => !document.querySelector('#mom').hidden), 1500))) return false;
  await frame.locator('#momLater').click({ timeout: 15e3 });
  await frame.waitForFunction(() => document.querySelector('#mom').hidden && !document.querySelector('#s-path').inert, null, { timeout: 10e3 });
  return true;
}
// 2화 칸과 맨 아래 단추가 지금 하는 말
const cellOf = (frame) => frame.evaluate(() => {
  const clean = (el) => el?.innerText.trim().replace(/\s+/gu, ' ') || null, at = document.querySelector('#road .ep2');
  return at && { now: at.classList.contains('now'), locked: at.classList.contains('locked'), go: clean(at.querySelector('#ep2Go')), note: [...at.querySelectorAll('.town')].map(clean), done: clean(at.querySelector('.done-tag')),
    start: clean(document.querySelector('#startEp2')), home: clean(document.querySelector('#goHome')), again: clean(document.querySelector('#startEp')) };
});
async function play(page, frame) {
  await frame.locator('#startEp2:visible, #ep2Go:visible').first().click();
  return dramaAt(page);
}
async function dramaAt(page) {
  const frame = await lab.frameAt(page, '/drama/', 40e3), stage = hands(frame);
  await stage.waitFor((now) => now.gos.length > 0, { limit: 40e3, what: '2화의 첫 단추' });
  return stage;
}
// 한 판을 걸으며 새 화면마다 흠을 보고 한 장씩 찍는다.
function watcher(page, stage, name, found) {
  const seen = new Set(); let n = 0;
  return async (now) => {
    for (const flaw of await flaws(stage).catch(() => [])) found.add(flaw);
    const key = [now.tag, now.view ?? '', now.apply?.state ?? '', now.title, now.dialog].join('|');
    if (seen.has(key)) return undefined;
    seen.add(key); n += 1;
    await pause(260);
    await lab.shot(page, `${name}-${String(n).padStart(2, '0')}`);
    return undefined;
  };
}
// 기록의 시즌 1 칸. 글로 남은 꼴 그대로 읽는다.
const season = (account) => account.life()?.season1 ?? null;
// 부르는 말이 팀을 정한다: 누나면 녹틴(형), 언니면 리벳(언니), 선배면 학생이 고른다(팀정하기).
const SHEETS = { 누나: { call: '누나', team: 'noctin', addr: '형' }, 언니: { call: '언니', team: 'rivet', addr: '언니' }, 선배: { call: '선배', team: 'rivet', addr: '선배' } };
// 아직 내지 않은 지원서에서 멈춘다(조각의 상태는 닫힘, 잠김, 열림이고 내면 낸이다).
const blank = (now) => !!now.apply && now.apply.state !== '낸';
async function fill(stage, sheet) { await stage.act('부르는말', sheet.call); if (sheet.call === '선배') await stage.act('팀', sheet.team); }
// 낸 지원서: 팀과 부르는 말은 시즌 1 칸에, 부스에서 고른 부르는 말은 서울행 칸에 있다. 내지 않았으면 null이다.
const sheetOf = (account) => { const s = season(account); return s?.team ? { call: account.life()?.arrival?.call ?? null, team: s.team, addr: s.addr ?? null } : null; };
// 대사는 네 배로 튼다(SYNK_LAB_RATE로 바꾼다). 기다리는 때만 줄고 차례와 끝은 같다.
const RATE = Number(process.env.SYNK_LAB_RATE || 4), newDevice = (over) => lab.newDevice({ rate: RATE, ...over });
async function student(over = {}, id = A, more = null) {
  const raw = await lifeRecord(id, async (progress) => { await ep1Student(over)(progress); if (more) await more(progress); });
  const account = await lab.openAccount(id, { records: { [LIFE_KEY]: raw } });
  if (talkRoot) account.speaking = openSpeaking({ talkRoot, accountId: id });
  return account;
}
const quiet = (device, name) => { same(`${name}: 콘솔과 쪽의 오류가 없다`, device.problems, []); same(`${name}: 바깥으로 나간 요청이 없다`, device.external, []); };
const noFlaw = (name, found) => same(`${name}: 화면의 흠이 없다`, [...found], []);

/* ── 처음 온 학생의 손(서울행 첫 장면부터 학생증까지, 1화). 고르는 자리는 experiences/seoul-arrival/qa/흐름.mjs와 같다 ── */
const GUEST = { arrival: 'synk.world.arrival.v1:guest', season: 'synk.world.season1.v1:guest' };
const guestOf = (page) => page.evaluate((keys) => Object.fromEntries(Object.entries(keys).map(([name, key]) => [name, JSON.parse(localStorage.getItem(key) || 'null')])), GUEST);
const on = (frame, test, arg, ms = 30e3, what = '') => until(() => frame.evaluate(test, arg).catch(() => false), ms, 120).then((v) => { if (!v) throw Error(`기다린 것이 오지 않았다: ${what || test}`); return v; });
// 타이틀을 누르고 학생증을 받아 내 길까지 간다.
async function firstSteps(page, { dream = 'idol', call = '언니' } = {}) {
  await page.waitForFunction(() => window.__synkOpening?.stage?.() === 'title', null, { timeout: 60e3 });
  const frame = await lab.frameAt(page, '/seoul-arrival/', 60e3);
  await page.waitForFunction(() => document.querySelector('.seoul-frame')?.contentWindow?.__seoulFrame, null, { timeout: 60e3 });
  await pause(800);
  const size = page.viewportSize(); await page.mouse.click(size.width / 2, size.height * .55);
  const shown = (selector) => on(frame, (q) => { const el = document.querySelector(q); return !!el && !el.hidden && el.getClientRects().length > 0; }, selector, 60e3, selector);
  const lit = (selector, ms = 60e3) => on(frame, (q) => !!document.querySelector(q)?.classList.contains('on'), selector, ms, selector);
  const tell = async (selector) => { for (let i = 0; i < 200; i++) { if (await frame.evaluate((q) => !!document.querySelector(q), selector).catch(() => false)) return; await frame.evaluate(() => document.querySelector('#vn')?.click()); await pause(160); } throw Error(`말풍선을 넘겨도 오지 않았다: ${selector}`); };
  const skip = async () => { await shown('#skipBtn'); await frame.locator('#skipBtn').click(); await pause(600); if (await frame.evaluate(() => document.querySelector('#skipAsk')?.hidden === false)) await frame.locator('#skipGo').click(); };
  await lit('#roomStage'); await skip();
  await lit('#mirror'); await pause(400);
  await frame.locator(`.mr-pick[data-dream="${dream}"]`).click(); await lit('#mrSheet'); await pause(400); await frame.locator('#mrGo').click();
  await pause(900); await skip();
  await lit('#s-gate');
  await tell('#panel.on .sheetpad input'); await frame.locator('#panel .sheetpad input').fill('Bolor'); await frame.locator('#panel .sheetpad .ok').click();
  await tell('#panel.on .ko-cand'); await frame.locator('#panel [data-a="ok"]').click();
  await tell('#nameTrace.on'); await pause(400); await frame.locator('#ntSkip').click();
  await tell('#panel.on .learn'); await frame.locator('#panel [data-n]').first().click();
  await tell('#panel.on [data-i]'); await frame.locator('#panel [data-i="0"]').click();
  await tell('#panel.on [data-k]'); await frame.locator(`#panel [data-k="${call}"]`).click();
  await tell('#look.on'); await pause(500); await frame.locator('.lk-th[data-i="1"]').click(); await pause(500); await frame.locator('#lkShoot').click();
  // 움직임을 줄인 기기에서는 카드를 누르라는 안내 없이 학생증이 바로 나온다.
  await tell('#cardHint.on, #cardFoot.on'); await pause(300);
  if (await frame.evaluate(() => !!document.querySelector('#cardHint.on'))) { const card = await frame.locator('#cardRig').boundingBox(); await page.mouse.click(card.x + card.width / 2, card.y + card.height / 2); }
  await lit('#cardFoot'); await pause(500); await frame.locator('#toPath').click();
  await lit('#s-path'); await frame.waitForSelector('#road .steps', { timeout: 20e3 });
  return frame;
}
// 1화를 끝까지 하고 객석을 지나 내 길로 돌아온다. 손님은 받아쓰기 없이 스스로 확인하는 길이다.
async function firstEpisode(page, road, { limit = 420e3 } = {}) {
  await road.locator('#startEp').click();
  const drama = await lab.frameAt(page, '/drama/', 60e3);
  for (const end = Date.now() + limit; ;) {
    if (Date.now() > end) throw Error('1화가 끝나지 않았다');
    const at = await drama.evaluate(() => {
      const seen = (el) => !!el && el.getClientRects().length > 0 && !el.disabled;
      if (document.querySelector('.wrap .log')) return 'wrap';
      const dialog = document.querySelector('dialog[open]'); if (dialog) { const last = [...dialog.querySelectorAll('button')].filter(seen).pop(); if (last) { last.click(); return 'dialog'; } }
      const finish = [...document.querySelectorAll('button')].filter(seen).find((b) => /^(마치기|Finish|Дуусгах)/u.test(b.textContent.trim())); if (finish) { finish.click(); return 'finish'; }
      const orb = document.querySelector('#orbBtn'); if (seen(orb) && !document.querySelector('#mic')?.hidden) { orb.click(); return 'orb'; }
      // 받아쓰기가 쉬어 대사를 들고 있는 판이면 「나중에 다시」로 넘긴다(큰 단추보다 먼저 본다)
      const held = document.querySelector('.transfer .notice.quiet .fine'), later = held && [...document.querySelectorAll('.transfer button.ghost')].filter(seen)[0]; if (later) { later.click(); return 'held'; }
      const pill = [...document.querySelectorAll('button.pill,button.big')].filter(seen)[0]; if (pill) { pill.click(); return 'pill'; }
      return 'wait';
    }).catch(() => null);
    if (at === 'wrap') break;
    await pause(700);
  }
  await page.waitForSelector('#panel-content .seoul-cta button', { timeout: 20e3 });
  const band = (await page.locator('#panel-content .seoul-cta').innerText()).replace(/\s+/gu, ' ');
  await page.locator('#panel-content .seoul-cta button').click();
  await road.waitForSelector('#s-crowd.on #crowdFoot.on', { timeout: 40e3 });
  await road.locator('#backPath').click();
  await road.waitForSelector('#s-path.on #road .steps', { timeout: 20e3 });
  await until(() => road.evaluate(() => !document.querySelector('#mom').hidden), 6000);
  await noMom(road);
  return band;
}
// 앱의 큰 판(로그인, 저장 묻기, 고르기)이 지금 하는 말
const panelOf = (page) => page.evaluate(() => { const d = document.querySelector('#world-panel'); return d?.open ? d.innerText.replace(/\s+/gu, ' ').trim() : null; });
async function answerMove(page, choice) { const button = page.locator(`[data-world="seoul-move"][data-choice="${choice}"]`); await button.waitFor({ state: 'visible', timeout: 60e3 }); const told = await panelOf(page); await button.click(); return told; }

/* ── 판 ── */
const runs = {
  // 1화를 마친 학생이 내 길에서 2화를 열고, 다섯 장면을 지나, 객석과 학교까지 간다. 그 뒤 다른 기기에서 다시 한다.
  async 한바퀴({ viewport = { width: 390, height: 844 }, lang = 'ko', dream = 'idol', call = '누나', name = `한바퀴-${viewport.width}-${lang}` } = {}) {
    const account = await student({ dream }), device = await newDevice({ account, viewport, lang, label: name }), page = await device.window(OPEN);
    const road = await openRoad(page), found = new Set();
    await lab.shot(page, `${name}-내길-시작`);
    const start = await cellOf(road);
    check('2화 칸이 「지금 여기」이고 큰 단추는 2화 시작, 아래에 학교와 1화 다시 하기가 있다', start?.now && !start.locked && start.start && start.home && start.again, JSON.stringify(start));
    const stage = await play(page, road);
    const sheet = SHEETS[call];
    await walk(stage, { call, team: sheet.team, limit: 600e3, each: watcher(page, stage, name, found) });
    await stage.waitFor((now) => now.gos.includes('road'), { limit: 20e3, what: '「내 길로」' });
    await pause(500); await lab.shot(page, `${name}-오늘기록`);
    const wrap = await stage.frame.evaluate(() => document.querySelector('#panel').innerText);
    noFlaw('2화 안', found);
    await until(() => season(account)?.epDone?.s1e02);
    const kept = season(account);
    check('마친 때가 계정에 남았다', Number.isFinite(kept?.epDone?.s1e02), JSON.stringify(kept?.epDone));
    same('낸 지원서 세 값이 함께 남았다', sheetOf(account), sheet);
    same('이어 하기 자리는 비었다', kept?.run ?? null, null);
    check('처음 낸 수를 한 번만 보냈고 이름과 팀이 없다', device.visits.length === 1 && /world_apply_submit/u.test(device.visits[0]) && !/사라|SARA|rivet|noctin|누나/u.test(device.visits[0]), JSON.stringify(device.visits));
    check('3화 예고가 보이고 저절로 넘어가지 않는다', (await pause(2500), (await stage.look()).gos.includes('road')) && wrap.length > 0, wrap.replace(/\s+/gu, ' ').slice(0, 260));
    await stage.click('road');
    const after = await lab.frameAt(page, '/seoul-arrival/');
    await after.waitForSelector('#s-crowd.on #crowdFoot.on', { timeout: 30e3 });
    await pause(700); await lab.shot(page, `${name}-객석`);
    check('객석의 팬이 1화의 여덟 명보다 늘었다', Number((await after.locator('#crowdCount').innerText()).match(/\d+/u)?.[0]) > 8, await after.locator('#crowdCount').innerText());
    await after.locator('#backPath').click();
    await after.waitForSelector('#s-path.on #road .ep2', { timeout: 15e3 });
    await noMom(after); await pause(400); await lab.shot(page, `${name}-내길-끝`);
    const done = await cellOf(after);
    check('2화 칸은 끝났다고 말하고 다시 할 수 있으며, 큰 단추는 학교다', done?.done && done.go && !done.start && done.home, JSON.stringify(done));
    await after.locator('#goHome').click();
    const school = await schoolAt(page).catch((error) => { console.log(`     ${error.message.slice(0, 200)}`); return null; });
    check('학교가 열린다', school);
    if (school) {
      await pause(800); await lab.shot(page, `${name}-학교`);
      const back = await openRoad(page, 'school');
      same('학교에서 다시 연 내 길도 2화를 마친 것으로 보인다', await cellOf(back), done);
    }
    quiet(device, '한바퀴');
    if (account.unknown.length) check('점검판에 없는 곳을 부르지 않았다', false, [...new Set(account.unknown)].join(' | '));
    // 다른 기기: 같은 값이 보이고, 다시 해도 처음 연 때와 마친 때와 지원서가 그대로다.
    const other = await newDevice({ account, viewport, lang, label: `${name}-둘째` }), second = await other.window(TOWN), way = await openRoad(second, 'town');
    const before = JSON.parse(JSON.stringify(season(account))), again = await play(second, way);
    let shown = null;
    await walk(again, { limit: 600e3, each: async (now) => { if (now.apply && !shown) shown = now.apply; } });
    await until(() => JSON.stringify(season(account)) !== JSON.stringify(before), 4000);
    const later = season(account);
    same('다른 기기에서 지원서는 이미 낸 것으로 보인다', shown?.state ?? null, '낸');
    same('다시 해도 처음 연 때, 마친 때, 지원서가 그대로다', [later.epOpen, later.epDone, later.team, later.addr], [before.epOpen, before.epDone, before.team, before.addr]);
    check('처음 연 때와 마친 때가 둘 다 있다', Number.isFinite(later.epOpen?.s1e02) && later.epDone?.s1e02 > later.epOpen.s1e02, JSON.stringify([later.epOpen, later.epDone]));
    same('다시 한 판은 셈을 또 보내지 않는다', other.visits, []);
    quiet(other, '둘째 기기');
    return { account, device };
  },

  // 어느 장면에서 쪽을 닫아도 그 장면 처음부터 이어진다.
  async 이어하기() {
    const account = await student(), names = ['', '동아리 박람회', '1차 오디션', '잘못 보낸 톡', '한 번 더'];
    for (let n = 1; n <= 5; n++) {
      const device = await newDevice({ account, label: `이어하기-${n}` }), page = await device.window(OPEN), road = await openRoad(page), cell = await cellOf(road);
      if (n === 1) check('처음에는 이어 하기가 아니다', !/이어/u.test(cell.start ?? ''), cell.start);
      else check(`장면 ${n}에서 이어진다고 말한다`, /이어 하기/u.test(cell.start ?? '') && cell.go?.includes(names[n - 1]), JSON.stringify([cell.start, cell.go]));
      const stage = await play(page, road);
      await walk(stage, { call: '누나', limit: 300e3, until: (now) => (n < 5 ? now.tag === `EP.02 Scene ${n + 1}` || now.gos.includes('rest') : now.wrap) });
      if (n < 5) await until(() => season(account)?.run?.day === n + 1, 6000);
      else await until(() => season(account)?.epDone?.s1e02, 6000);
      const kept = season(account);
      if (n < 5) same(`장면 ${n}을 지나면 자리가 ${n + 1}로 남는다`, kept?.run?.day ?? null, n + 1); else check('다섯째까지 이어서 마쳤다', kept?.epDone?.s1e02);
      quiet(device, `이어하기 ${n}`);
      await device.context.close();          // 말없이 닫는다
    }
  },

  // 두 창에서 지원서를 따로 내면 고르기 창이 뜨고, 고른 뒤 한 벌만 남는다.
  async 두창(pick = 'remote') {
    const account = await student(), one = await newDevice({ account, label: '첫 창' }), two = await newDevice({ account, label: '둘째 창' });
    const at = [];
    for (const device of [one, two]) {
      const page = await device.window(OPEN), road = await openRoad(page), stage = await play(page, road);
      await walk(stage, { limit: 300e3, until: blank });
      at.push({ page, road, stage, device });
    }
    for (const [i, call] of [[0, '누나'], [1, '언니']]) {
      const { stage, page } = at[i];
      await fill(stage, SHEETS[call]); await stage.act('내기');
      await pause(1500); await lab.shot(page, `두창-${i + 1}`);
    }
    const first = await at[0].stage.look().catch(() => null);
    same('첫 창은 냈다', first?.apply?.state ?? null, '낸');
    const shown = await until(() => at[1].page.evaluate(() => { const d = document.querySelector('#world-panel[open], dialog[open]'); return d ? d.innerText.replace(/\s+/gu, ' ').slice(0, 300) : null; }), 15e3);
    check('둘째 창에 고르기가 뜨고 냈다고 하지 않는다', shown && (await at[1].stage.look().catch(() => ({ apply: null }))).apply?.state !== '낸', shown);
    await lab.shot(at[1].page, '두창-고르기');
    same('고르기 전 계정에는 첫 창의 값만 있다', sheetOf(account), SHEETS.누나);
    // 고른 쪽의 세 값이 한 벌로 남는다. 고르면 저장된 내 길이 다시 열린다.
    const side = { remote: SHEETS.누나, local: SHEETS.언니 }[pick], page = at[1].page;
    await page.locator(`[data-world="life-resolve"][data-choice="${pick}"]`).click();
    const road = await roadAt(page, 60e3, at[1].road);
    await until(() => JSON.stringify(sheetOf(account)) === JSON.stringify(side), 15e3);
    same(`${pick === 'remote' ? '서버 기록' : '이 기기 기록'}을 고르면 그쪽 지원서 한 벌만 남는다`, sheetOf(account), side);
    check('고른 뒤 저장된 내 길이 바로 열린다', (await cellOf(road))?.now, JSON.stringify(await cellOf(road)));
    await pause(500); await lab.shot(page, `두창-고른뒤-${pick}`);
    // 첫 창도 닫고 다시 열면 같은 값이다.
    const fresh = await newDevice({ account, label: '새로 연 창' }), opened = await fresh.window(OPEN), again = await play(opened, await openRoad(opened));
    let shown2 = null;
    await walk(again, { limit: 300e3, each: async (now) => { if (now.apply && !shown2) shown2 = now.apply; }, until: (now) => !!now.apply || now.gos.includes('rest') });
    console.log(`     새로 연 창이 본 지원서: ${JSON.stringify(shown2)}`);
    same('새로 연 창의 계정 기록도 한 벌 그대로다', sheetOf(account), side);
  },

  // 처음 온 손님: 첫 장면, 학생증, 1화, 2화 칸의 로그인, 저장 물음, 2화의 지원서까지 한 사람이 이어서 간다.
  async 첫걸음({ viewport = { width: 390, height: 844 }, lang = 'ko' } = {}) {
    const account = await lab.openAccount(A, { records: {} }), device = await newDevice({ viewport, lang, opening: true, label: '첫걸음' });
    if (talkRoot) account.speaking = openSpeaking({ talkRoot, accountId: A });
    const page = await device.window('?ep2=1'), road = await firstSteps(page), before = await cellOf(road);
    await lab.shot(page, '첫걸음-1화전');
    check('1화 전의 손님: 2화 칸은 잠겨 있고 1화를 마치면 열린다고 한다', before?.locked && /1화를 마치면 열려요/u.test(before.note.join(' ')), JSON.stringify(before));
    const band = await firstEpisode(page, road);
    check('손님의 1화 끝 띠가 로그인하면 2화가 이어진다고 한다', /로그인하면 2화가 이어져요/u.test(band), band);
    const guest = await guestOf(page), cell = await cellOf(road);
    check('이 기기에 1화를 마친 사실이 남았다', Number.isFinite(guest.season?.ep1DoneAt), JSON.stringify(guest.season));
    check('1화를 마친 손님: 2화 칸이 로그인을 권한다', /로그인하면 2화가 이어져요/u.test(JSON.stringify(cell)), JSON.stringify(cell));
    await pause(400); await lab.shot(page, '첫걸음-로그인칸');
    await road.locator('#ep2Go').click();
    const login = await until(() => panelOf(page), 15e3);
    check('누르면 로그인 판이 내 길 위에 뜬다', /로그인하면 2화가 이어져요/u.test(login ?? ''), login);
    await pause(400); await lab.shot(page, '첫걸음-로그인판');
    // 로그인은 다른 쪽으로 갔다가 같은 탭으로 돌아온다. 돌아온 주소에는 내 길을 여는 쿼리가 없다(ep2=1은 이 PC에서만 쓰는 스위치다).
    await device.signIn(account);
    await page.goto(`${lab.url}/world/?ep2=1`, { waitUntil: 'domcontentloaded' });
    const asked = await answerMove(page, 'yes');
    check('돌아오면 이 기기의 학생증을 저장할지 한 번 묻는다', /이 기기에서 만든 학생증이 있어요/u.test(asked ?? ''), asked);
    const mine = await roadAt(page, 60e3), open = await cellOf(mine);
    check('답하면 첫 장면이 아니라 2화가 열린 내 길이다', open?.now && /2화 시작/u.test(open.start ?? ''), JSON.stringify(open));
    await pause(400); await lab.shot(page, '첫걸음-돌아온내길');
    await until(() => season(account)?.ep1DoneAt, 10e3);
    const kept = account.life();
    check('학생증과 1화를 마친 사실이 계정에 있다', kept?.arrival?.name === guest.arrival?.name && Number.isFinite(kept?.season1?.ep1DoneAt), JSON.stringify([kept?.arrival?.name, kept?.arrival?.stage, kept?.season1?.ep1DoneAt]));
    same('이 기기의 손님 기록은 지워졌다', await guestOf(page), { arrival: null, season: null });
    const stage = await play(page, mine);
    await walk(stage, { call: '언니', team: 'rivet', limit: 600e3, until: (now) => now.apply?.state === '낸' });
    await until(() => sheetOf(account), 10e3);
    same('그대로 2화의 지원서까지 냈다', sheetOf(account), SHEETS.언니);
    quiet(device, '첫걸음');
  },

  // 돌아온 손님에게 묻는 세 갈래: 학생증이 있는 계정, 저장하지 않겠다는 답, 물을 것이 없는 계정.
  async 물음() {
    const when = Date.now() - 86400e3;
    const guestCard = { version: 1, stage: 'card', dream: 'actor', name: '볼로르', nameEn: 'BOLOR', from: '몽골', call: '언니', look: 'mn_f', issuedAt: when, scenes: [{ id: 'booth', at: when }, { id: 's1e01.wrap', at: when + 60e3, lines: 5 }], best: {}, lights: 5, momAnswer: 'ok', momAt: when + 90e3, updatedAt: when + 90e3 };
    // 손님으로 1화를 하고 온 탭이다: 오프닝을 본 표시, 손님 기록, 2화 칸에서 로그인한 표시가 있다.
    const come = async (name, account, choice) => {
      const device = await newDevice({ opening: false, label: name }), page = await device.window('?opening=off&ep2=1');
      await page.evaluate(({ keys, card, at }) => { localStorage.setItem(keys.arrival, JSON.stringify(card)); localStorage.setItem(keys.season, JSON.stringify({ version: 1, ep1DoneAt: at })); sessionStorage.setItem('synk.brand-opening.v1.seen', '1'); sessionStorage.setItem('synk.world.ep2.pending', String(Date.now())); }, { keys: GUEST, card: guestCard, at: when + 60e3 });
      await device.signIn(account);
      await page.goto(`${lab.url}/world/?ep2=1`, { waitUntil: 'domcontentloaded' });
      const told = choice ? await answerMove(page, choice) : null;
      await pause(500); await lab.shot(page, `물음-${name}`);
      return { device, page, told };
    };
    // ① 계정에 학생증이 있고 1화 전이다: 1화를 마친 사실만 묻고 학생증은 계정의 것 그대로다.
    const raw = await lifeRecord(A, async (progress) => { await ep1Student({ scenes: [{ id: 'booth', at: when }], best: {}, lights: 0 })(progress); });
    const one = await lab.openAccount(A, { records: { [LIFE_KEY]: raw } }), first = await come('학생증있는계정', one, 'yes');
    check('학생증이 있는 계정에는 1화를 마친 것만 묻는다', /1화를 마쳤어요/u.test(first.told ?? '') && !/학생증이 있어요/u.test(first.told ?? ''), first.told);
    const road = await roadAt(first.page, 60e3), cell = await cellOf(road);
    check('답하면 2화가 열린 내 길이다', cell?.now && /2화 시작/u.test(cell.start ?? ''), JSON.stringify(cell));
    await until(() => season(one)?.ep1DoneAt, 10e3);
    same('학생증은 계정에 있던 것 그대로다', [one.life().arrival.name, one.life().arrival.dream, one.life().arrival.call], ['사라', 'idol', '선배']);
    check('1화를 마친 때가 계정에 있다', Number.isFinite(season(one)?.ep1DoneAt));
    quiet(first.device, '학생증 있는 계정');
    // ② 저장하지 않겠다고 했다: 계정에는 아무것도 들어가지 않고 이 기기의 손님 기록과 표시도 지워진다.
    const two = await lab.openAccount(B, { records: {} }), second = await come('저장안함', two, 'no');
    await pause(2500);
    check('저장하지 않겠다고 하면 계정에 학생증도 1화도 들어가지 않는다', !two.life()?.arrival?.name && !season(two)?.ep1DoneAt, JSON.stringify([two.life()?.arrival ?? null, season(two)]));
    same('이 기기의 손님 기록도 지워졌다', await guestOf(second.page), { arrival: null, season: null });
    same('돌아올 표시도 거뒀다', await second.page.evaluate(() => sessionStorage.getItem('synk.world.ep2.pending')), null);
    quiet(second.device, '저장 안 함');
    // ③ 계정이 이미 1화를 마쳤다: 묻지 않고 바로 저장된 내 길이다.
    const three = await student(), third = await come('물을것없음', three, null), straight = await cellOf(await roadAt(third.page, 60e3));
    check('1화를 마친 계정이면 묻지 않고 2화가 열린 내 길이다', straight?.now && /2화 시작/u.test(straight.start ?? ''), JSON.stringify(straight));
    same('계정의 학생증은 그대로다', three.life().arrival.name, '사라');
    quiet(third.device, '물을 것 없음');
  },

  // 1화를 마친 계정이 주소로 그냥 다시 왔다: 첫 장면부터 새 학생처럼 하지만 저장하지 않고, 내 길의 2화 칸은 저장된 내 길로 데려간다.
  async 링크로다시({ viewport = { width: 390, height: 844 } } = {}) {
    const account = await student({ stage: 'left' }), before = JSON.stringify(account.life()?.arrival), device = await newDevice({ account, viewport, opening: true, label: '링크로다시' });
    const page = await device.window('?ep2=1'), road = await firstSteps(page, { dream: 'actor' }), cell = await cellOf(road);
    check('저장하지 않는 판의 2화 칸은 저장된 내 길로 이어 본다고 한다', /저장된 내 길에서 이어 보기/u.test(JSON.stringify(cell)), JSON.stringify(cell));
    await pause(400); await lab.shot(page, '링크로다시-칸');
    same('계정의 학생증은 바뀌지 않았다', JSON.stringify(account.life()?.arrival), before);
    await road.locator('#ep2Go').click();
    const saved = await roadAt(page, 60e3, road), now = await cellOf(saved);
    check('누르면 저장된 내 길이 열리고 거기서 2화를 시작한다', now?.now && /2화 시작/u.test(now.start ?? ''), JSON.stringify(now));
    check('저장된 내 길의 이름은 계정의 학생이다', /사라/u.test(await saved.locator('#s-path').innerText()));
    await pause(400); await lab.shot(page, '링크로다시-저장된길');
    const stage = await play(page, saved); await stage.waitFor((now2) => now2.gos.includes('start'), { limit: 30e3, what: '2화의 시작' });
    check('거기서 2화가 열린다', true);
    quiet(device, '링크로 다시');
  },

  // 말하기를 쓸 수 없어도 지원서와 마침이 저장된다: 꺼진 서버, 하루 횟수가 찬 학생, 이 화의 대사를 모르는 앞 서버.
  async 말하기없이() {
    const live = process.env.SYNK_TALK_LIVE || null;
    const cases = [['꺼짐', (id) => openSpeaking({ talkRoot, accountId: id, enabled: false })], ['하루횟수', (id) => openSpeaking({ talkRoot, accountId: id, dramaLimit: 3 })], ...(live ? [['앞서버', (id) => openSpeaking({ talkRoot: live, accountId: id })]] : [])];
    if (!talkRoot) throw Error('SYNK_TALK_NEW로 말하기 서버 사본을 가리켜야 한다');
    for (const [name, make] of cases) {
      const account = await student(); account.speaking = make(A);
      const device = await newDevice({ account, label: name }), page = await device.window(OPEN), stage = await play(page, await openRoad(page)), found = new Set();
      await walk(stage, { call: '누나', team: 'noctin', limit: 900e3, each: async () => { for (const flaw of await flaws(stage).catch(() => [])) found.add(flaw); } });
      await stage.waitFor((now) => now.gos.includes('road'), { limit: 20e3, what: '「내 길로」' });
      await until(() => season(account)?.epDone?.s1e02, 10e3);
      same(`${name}: 지원서가 남았다`, sheetOf(account), SHEETS.누나);
      check(`${name}: 마친 때가 남았다`, Number.isFinite(season(account)?.epDone?.s1e02), JSON.stringify(season(account)?.epDone));
      noFlaw(name, found); await lab.shot(page, `말하기없이-${name}`);
      quiet(device, name);
      await device.context.close();
    }
  },

  // 지원서를 낼 때 저장이 막히는 네 갈래(장 「저장한 뒤」의 표). 화면의 말이 결과와 맞고, 막힌 것이 풀리면 낸 세 값이 계정에 닿는다.
  //   거절: 서버가 값을 받지 않는다(통로가 아는 이름)
  //   모르는답: 통로가 모르는 오류라 끊김처럼 다음에 다시 보낸다
  //   끊김: 연결이 없다
  //   기기막힘: 이 기기에 적지 못한다
  async 막힘() {
    const text = (stage) => stage.frame.evaluate(() => document.querySelector('.apply-sheet')?.innerText.replace(/\s+/gu, ' ') ?? '').catch(() => '');
    const full = (page, on) => page.evaluate((v) => { const own = window.__setItem ??= Storage.prototype.setItem; Storage.prototype.setItem = v ? function (key, value) { if (this === localStorage) throw new DOMException('full', 'QuotaExceededError'); return own.call(this, key, value); } : own; }, on);
    const cases = {
      거절: (a, on) => { a.refuse = on ? 'INVALID_PLAY_STATE' : null; },
      모르는답: (a, on) => { a.refuse = on ? 'SERVER_BUSY' : null; },
      끊김: (a, on) => { a.offline = on; },
      기기막힘: (a, on, page) => full(page, on),
    };
    for (const [kind, set] of Object.entries(cases)) {
      const account = await student(), device = await newDevice({ account, label: kind }), page = await device.window(OPEN), road = await openRoad(page), stage = await play(page, road);
      await walk(stage, { limit: 300e3, until: blank });
      await fill(stage, SHEETS.누나);
      await set(account, true, page);
      await stage.act('내기');
      // 8초 안에 결과 하나가 나온다
      const told = await until(async () => { const panel = await panelOf(page) ?? '', sheet = await text(stage); return /골라 주세요/u.test(panel) ? panel : /냈어요|저장하지 못했어요/u.test(sheet) ? sheet : null; }, 20e3);
      await pause(400); await lab.shot(page, `막힘-${kind}`);
      console.log(`     ${kind} 화면의 말: ${String(told).slice(0, 300)}`);
      check(`${kind}: 계정에 지원서가 없다`, !sheetOf(account), JSON.stringify(sheetOf(account)));
      if (kind === '거절') {
        check('거절: 냈다고 하지 않고 고르기 창을 보인다', /계정에 저장하지 못했어요/u.test(told ?? '') && !/냈어요/u.test(told ?? ''), told);
        await set(account, false, page);
        await page.locator('[data-world="life-resolve"][data-choice="local"]').click();
        const back = await roadAt(page, 60e3, road);
        await until(() => sheetOf(account), 15e3);
        same('거절: 이 기기의 기록으로 다시 저장하면 낸 세 값이 계정에 있다', sheetOf(account), SHEETS.누나);
        check('거절: 저장된 내 길이 다시 열리고 2화를 이어 한다', /이어 하기/u.test((await cellOf(back))?.start ?? ''), JSON.stringify(await cellOf(back)));
      } else if (kind === '기기막힘') {
        check('기기막힘: 아직 저장하지 못했다고 하고 그 자리에 머문다', /아직 저장하지 못했어요/u.test(told ?? '') && /다시 저장하기/u.test(told ?? '') && !/냈어요/u.test(told ?? ''), told);
        await set(account, false, page); await stage.act('내기');
        await until(async () => /냈어요/u.test(await text(stage)), 15e3); await until(() => sheetOf(account), 15e3);
        same('기기막힘: 다시 저장하기를 누르면 세 값이 계정에 있다', sheetOf(account), SHEETS.누나);
      } else {
        check(`${kind}: 이 기기에 저장했고 이어지면 계정에 저장된다고 한다`, /냈어요/u.test(told ?? '') && /이 기기에 저장했어요/u.test(told ?? ''), told);
        await set(account, false, page);
        await stage.act('다음'); await walk(stage, { limit: 600e3, until: (now) => now.gos.includes('rest') });   // 오디션이 끝난 쉬는 자리의 저장이 앞 것까지 보낸다
        await until(() => sheetOf(account), 20e3);
        same(`${kind}: 이어지면 낸 세 값이 계정에 닿는다`, sheetOf(account), SHEETS.누나);
      }
      await lab.shot(page, `막힘-${kind}-뒤`);
      same(`${kind}: 쪽의 오류가 없다`, device.problems.filter((x) => !/Failed to load resource|net::ERR|QuotaExceeded/u.test(x)), []);
      await device.context.close();
    }
  },
};

/* ── 돌리기 ── */
const list = {
  한바퀴: () => runs.한바퀴(),
  넓은화면: () => runs.한바퀴({ viewport: { width: 1440, height: 900 }, dream: 'actor', call: '선배' }),
  몽골어: () => runs.한바퀴({ lang: 'mn', call: '언니' }),
  영어320: () => runs.한바퀴({ viewport: { width: 320, height: 640 }, lang: 'en', dream: 'actor', call: '언니' }),
  이어하기: () => runs.이어하기(),
  두창: () => runs.두창('remote'),
  두창기기: () => runs.두창('local'),
  막힘: () => runs.막힘(),
  첫걸음: () => runs.첫걸음(),
  첫걸음넓게: () => runs.첫걸음({ viewport: { width: 1440, height: 900 } }),
  물음: () => runs.물음(),
  링크로다시: () => runs.링크로다시(),
  말하기없이: () => runs.말하기없이(),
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
