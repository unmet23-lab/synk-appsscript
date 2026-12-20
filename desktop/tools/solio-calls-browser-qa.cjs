'use strict';
// 휴대폰 통화 읽기가 「내 가게」와 「오늘」에 서는 모습의 실제 Chromium 흐름(2026-12-19 3판과 4판). orb-face-browser-qa.cjs가 부른다(ORB_QA_ONLY=calls).
// 본체는 흉내가 아니라 실제 모듈(src/solio-phone-calls.cjs)을 임시 폴더에 두고 잇는다. 받아쓰기만 지어낸 답을 준다(받아쓰기 파일을 받지도 실행기를 띄우지도 않는다).
// 휴대폰 폴더와 녹음 파일, 번호는 모두 지어낸 것이다(공개 저장소). 넘침, 콘솔 오류, 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { C, look, settle } = require('./solio-today-browser-check.cjs').kit;
const { createPhoneCalls } = require('../src/solio-phone-calls.cjs');

const SHOP = '#portal-entry [data-room="solio-shop"]', SEC = SHOP + ' [data-sec="calls"]';
const pad = n => String(n).padStart(2, '0');
const stamp = d => `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

module.exports = async function checkSolioCalls({ open, boot, until, wait, capture, check, key, signedIn, subsReady, reachable, poll, consoleErrors, blockedRequests }) {
  const { ipcMain, BrowserWindow } = require('electron');
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length, ACCOUNT = signedIn('none').account.synk_user_id;
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-calls-qa-'));
  const userData = path.join(base, 'userData'), home = path.join(base, 'home');
  fs.mkdirSync(userData, { recursive: true }); fs.mkdirSync(home, { recursive: true });
  const folder = path.join(home, 'CrossDevice', 'Galaxy QA', '내장 메모리', 'Recordings', 'Call');
  const heard = [];
  let ready = async () => true; // 받아쓰기 파일이 있는가. 4절에서 바꾼다
  const stt = { ready: o => ready(o), transcribe: async file => { heard.push(path.basename(file)); return { state: 'done', topics: ['주차'], refused: false }; } };
  const tell = () => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('orb-qa-calls-changed'); };
  const auth = () => ({ signedIn: true, sessionGeneration: 1, account: { synk_user_id: ACCOUNT, sessionGeneration: 1 } });
  // 회차 사이 간격은 실제(1분)보다 짧게만 줄인다. 0이면 회차가 끝날 때마다 화면이 다시 읽고 다시 회차를 열어 쉬지 않고 돈다(GA11)
  const GAP = 1500, notes = { n: 0 };
  const calls = createPhoneCalls({ userData, getAuthState: auth, home, stt, onChanged: () => { notes.n++; tell(); }, gapMs: GAP });
  ipcMain.handle('orb-qa-calls', (_e, what, input) => (what === 'act' ? calls.act(input) : calls.view()));

  const press = async (w, sel, pause = 420) => {
    await settle(w);
    if (!(await reachable(w, sel))) return false;
    if (!(await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});return document.activeElement===b;})()`))) return false;
    await key(w, 'Return');
    await wait(pause);
    return true;
  };
  const theme = (w, t) => w.js(`(()=>{const t=${JSON.stringify(t)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);
  // 그 구역이 방의 위쪽에 오도록 방 하나만 굴린다(좁은 폭에는 차례가 없다)
  const bring = w => w.js(`(()=>{const s=document.querySelector(${JSON.stringify(SEC)});let p=s;while(p&&!(p.scrollHeight>p.clientHeight+2&&/auto|scroll/.test(getComputedStyle(p).overflowY)))p=p.parentElement;if(!s||!p)return false;p.scrollTop+=s.getBoundingClientRect().top-p.getBoundingClientRect().top-16;return true;})()`);
  async function shots(w, name, { row = '' } = {}) {
    const was = await w.js('document.documentElement.dataset.theme??null');
    for (const [W, H] of [[1440, 940], [390, 844]]) {
      w.win.setContentSize(W, H); await wait(450); await settle(w);
      if (row) { if (W === 390) { await capture(w, `calls-${name}-${W}-list`); await press(w, C('row:' + row)); await settle(w); } }
      else await bring(w);
      await capture(w, `calls-${name}-${W}`);
      await theme(w, 'day'); await wait(260); await settle(w); await capture(w, `calls-${name}-${W}-light`); await theme(w, was); await wait(200);
      if (row && W === 390) await press(w, C('back'));
    }
    w.win.setContentSize(1440, 940); await wait(400); await settle(w);
  }
  const idle = w => poll(() => look(w), v => v.today && v.rows.length > 0 && !/모으는 중|지금까지/.test(v.head[1]), { timeout: 15000, every: 120, hold: 500 });
  const config = { subs: subsReady, ops: { revision: '0'.repeat(23) + '1', asOf: new Date().toISOString().slice(0, 10), month: new Date().toISOString().slice(0, 7), source: '솔리오 사업 자료', cards: [], notices: [], recipes: [], suggestion: null, message: '' } };
  const wins = [];
  async function enter() {
    const w = await open({ width: 1440, height: 940, calls: true });
    wins.push(w);
    const later = new Date(Date.now() + 3 * 3600e3), t = Date.now();
    await w.win.loadURL('synk-desktop://platform/index.html').catch(() => null);
    await w.js(`(()=>{localStorage.setItem(${JSON.stringify('synk.solio.today.' + ACCOUNT)},${JSON.stringify(JSON.stringify({ v: 2, on: true, time: pad(later.getHours()) + ':00', since: t - 1728e5, picked: true, last: { startedAt: t - 72e5, finishedAt: t - 71e5 } }))});return true;})()`);
    await boot(w, config, { fold: true });
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    const a = await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 40000 });
    return { w, ok: a.ok };
  }
  const sec = w => w.js(`(()=>{const s=document.querySelector(${JSON.stringify(SEC)});if(!s)return null;const t=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim();return {say:t(s.querySelector('.sh-none')),rows:[...s.querySelectorAll(':scope>.sh-dl>div')].map(d=>t(d.querySelector('dt'))+': '+t(d.querySelector('dd'))),table:[...s.querySelectorAll('.sh-form .sh-dl dt')].map(t),btns:[...s.querySelectorAll('button[data-sh]')].map(b=>b.dataset.sh),said:t(s.querySelector('.sh-said'))};})()`);
  const toShop = async (w, timeout = 5000) => { await w.js(`document.querySelector('#portal-entry [data-places-nav] .place[data-orb-arg="setup"]').click()`); return poll(() => sec(w), v => !!v, { timeout }); };
  const toToday = async w => { await w.js(`document.querySelector('#portal-entry [data-places-nav] .place[data-orb-arg="oneclick"]').click()`); return idle(w); };
  const ledgerFiles = () => { const dir = path.join(userData, 'SolioCalls'); return fs.existsSync(dir) ? fs.readdirSync(dir) : []; };

  try {
    /* ── 1. 꺼져 있으면 한 줄과 「켜기」뿐이고, 휴대폰 폴더를 훑지 않는다 ── */
    const { w, ok } = await enter();
    await idle(w);
    const s0 = await toShop(w);
    check('calls the section stands off with one line and a turn-on button, and reads nothing yet', ok && !!s0 && /^꺼져 있습니다/.test(s0.say) && s0.btns.join() === 'calls:open' && heard.length === 0 && ledgerFiles().length === 0, { ok, s0, heard, files: ledgerFiles() });
    await shots(w, 'off');

    /* ── 2. 「켜기」는 그 자리에서 무엇을 읽고 어디서 받아쓰고 무엇을 남기는지 펼친다 ── */
    await press(w, SEC + ' [data-sh="calls:open"]');
    const s1 = await poll(() => sec(w), v => v.table.length === 5, { timeout: 4000 });
    check('calls turning on first unfolds what it reads, where it writes, what it downloads, what it keeps and what the phone needs', JSON.stringify(s1.table) === JSON.stringify(['읽는 것', '받아쓰는 곳', '내려받는 것', '남기는 것', '휴대폰 준비']) && s1.btns.includes('calls:on') && s1.btns.includes('calls:close'), s1);
    await shots(w, 'ask');

    /* ── 3. 휴대폰이 보이지 않는 채 켜면 구역이 그 자리에서 바뀌고 오늘 목록에 점검 봇 줄이 하나 선다 ── */
    await press(w, SEC + ' [data-sh="calls:on"]', 700);
    const s2 = await poll(() => sec(w), v => v.rows.some(r => r === '휴대폰: 파일 탐색기에 보이지 않습니다'), { timeout: 8000 });
    check('calls turning on changes the section in place and says the phone is not visible', !!s2 && s2.btns.join() === 'calls:open' && ledgerFiles().length >= 1, { s2, files: ledgerFiles() });
    await shots(w, 'nolink');
    const v3 = await toToday(w), line = v3.rows.find(r => r.id === 'setup:calls-no-link');
    check('calls the today list gets one check-bot row telling how to bring the phone back', !!line && /휴대폰이 PC에 보이지 않습니다/.test(line.title) && v3.rows.filter(r => /calls-/.test(r.id)).length === 1, v3.rows.map(r => [r.id, r.title]));
    await shots(w, 'row', { row: line?.id || '' });
    // 그 줄의 「내 가게에서 보기」는 내 가게를 열고 그 구역에 초점을 둔다
    await press(w, C('row:' + (line?.id || '')));
    const d3 = await look(w), look3 = d3.detail?.btns.find(b => b.text === '내 가게에서 보기');
    await press(w, C(look3?.id || ''), 900);
    const f3 = await w.js(`document.activeElement?.dataset?.sh||''`);
    check('calls 내 가게에서 보기 opens My Store at the phone section', !!look3 && f3 === 'calls:open', { look3, f3 });

    /* ── 4. 휴대폰이 보이고 녹음이 생기면 받아써서 수가 오르고, 점검 봇 줄은 내려간다 ── */
    const n0 = notes.n; // 녹음이 생긴 뒤의 알림은 화면이 먼저 부른 회차에서 올 수도 있어, 녹음을 두기 전부터 센다
    fs.mkdirSync(folder, { recursive: true });
    const when = new Date(Date.now() - 3600e3);
    const f = path.join(folder, `통화 녹음 010-0000-0001_${stamp(when)}.m4a`);
    fs.writeFileSync(f, 'qa-audio'); fs.utimesSync(f, when, when);
    fs.writeFileSync(path.join(folder, `통화 녹음 가족_${stamp(when)}.m4a`), 'qa-audio'); // 연락처 통화는 열지 않는다
    // 받아쓸 통화가 생기면 그때 받아쓰기 파일을 본다. 인터넷이 끊겨 받지 못하면 구역과 오늘 목록이 함께 말한다
    ready = async () => ({ why: 'offline' });
    await wait(GAP + 200);
    await calls.view(); await calls.settle();
    const s4a = await poll(() => sec(w), v => v?.rows.includes('받아쓰기: 받아쓰기 파일을 내려받지 못했습니다'), { timeout: 10000, every: 300 });
    check('calls a failed download of the transcriber is said in the section, the recording waits and is not read', !!s4a && s4a.rows.includes('휴대폰: 연결되어 있습니다') && s4a.rows.includes('기다리는 녹음: 1통') && heard.length === 0, { s4a, heard });
    await shots(w, 'offline');
    const v4a = await toToday(w), line4 = v4a.rows.find(r => r.id === 'setup:calls-stt-offline');
    check('calls the today list gets one check-bot row for the failed download', !!line4 && v4a.rows.filter(r => /calls-/.test(r.id)).length === 1, v4a.rows.map(r => [r.id, r.title]));
    await shots(w, 'offline-row', { row: line4?.id || '' });
    // 다시 받는 동안에는 얼마나 받았는지 보이고, 다 받으면 이어서 받아쓴다
    let go = null;
    ready = ({ onGet }) => { onGet(43); return new Promise(done => { go = done; }); };
    await toShop(w);
    await wait(GAP + 200);
    await calls.view();
    const s4b = await poll(() => sec(w), v => v?.rows.includes('받아쓰기: 받아쓰기 파일을 내려받는 중입니다 43%'), { timeout: 10000, every: 300 });
    check('calls while downloading the section shows how far it is', !!s4b && heard.length === 0, { s4b, heard });
    await shots(w, 'getting');
    const v4b = await toToday(w);
    check('calls downloading is not a problem row', !v4b.rows.some(r => /calls-/.test(r.id)), v4b.rows.map(r => r.id));
    await toShop(w);
    ready = async () => true;
    go?.(true);
    // 화면을 다시 열지 않고, 손으로 알리지도 않는다. 본체가 회차를 마치고 보낸 알림만으로 구역이 바뀌어야 한다
    await wait(GAP + 200);
    await calls.view(); await calls.settle();
    const s4 = await poll(() => sec(w), v => v?.rows.includes('최근 30일: 통화 1통을 받아썼습니다'), { timeout: 10000, every: 300 });
    check('calls once the phone shows up it transcribes only the unknown number and the count rises by the change notice alone', !!s4 && heard.length === 1 && /010-0000-0001/.test(heard[0]) && s4.rows.includes('휴대폰: 연결되어 있습니다') && notes.n > n0, { s4, heard, notes: notes.n - n0 });
    await shots(w, 'ready');
    const ledgerText = ledgerFiles().map(n => fs.readFileSync(path.join(userData, 'SolioCalls', n), 'utf8')).join('\n');
    check('calls the ledger keeps topic keys only, no number', /주차/.test(ledgerText) && !/0100000000|010-0000/.test(ledgerText), ledgerText.slice(0, 400));
    const v4 = await toToday(w);
    check('calls the check-bot row goes away once the phone is back', !v4.rows.some(r => /calls-/.test(r.id)), v4.rows.map(r => r.id));

    /* ── 5. 끄기는 지우는 것을 먼저 말하고, 끄면 장부와 주인 파일이 사라진다 ── */
    await toShop(w);
    await bring(w);
    await press(w, SEC + ' [data-sh="calls:open"]');
    const s5 = await poll(() => sec(w), v => v.btns.includes('calls:off'), { timeout: 4000 });
    check('calls turning off first says what it deletes', !!s5 && /^끄면 이 PC에 적어 둔 내용과 받아쓰기 파일도 함께 지웁니다/.test(s5.say), s5);
    await shots(w, 'stop');
    await press(w, SEC + ' [data-sh="calls:off"]', 700);
    const s6 = await poll(() => sec(w), v => /^꺼져 있습니다/.test(v.say), { timeout: 6000 });
    check('calls turning off leaves the section off and nothing on this PC', !!s6 && ledgerFiles().length === 0, { s6, files: ledgerFiles() });
    check('calls no console error and no outside request during the flow', consoleErrors.length === errs0 && blockedRequests.length === blocked0, { consoleErrors: consoleErrors.slice(errs0), blocked: blockedRequests.slice(blocked0) });
  } finally {
    for (const x of wins) { try { if (!x.win.isDestroyed()) x.win.destroy(); } catch { /* 이미 닫힌 창 */ } }
    ipcMain.removeHandler('orb-qa-calls');
    await calls.settle().catch(() => {});
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  }
};
