'use strict';
// 솔리오가 정해진 때에 스스로 한 일이 「오늘」과 「내 가게」에 서는 모습의 실제 Chromium 흐름(2026-12-17). orb-face-browser-qa.cjs가 부른다(ORB_QA_ONLY=bots).
// 본체는 흉내가 아니라 실제 모듈(src/solio-bots.cjs)을 임시 폴더에 두고 잇는다. 회사 서버와 공고 사이트만 지어낸 답을 준다.
// 자료는 모두 지어낸 것이다(공개 저장소). 넘침, 콘솔 오류, 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { ROOT, C, look, settle } = require('./solio-today-browser-check.cjs').kit;
const { createSolioBots } = require('../src/solio-bots.cjs');

const SHOP = '#portal-entry [data-room="solio-shop"]', SEC = SHOP + ' [data-sec="bots"]';
const pad = n => String(n).padStart(2, '0');
const ymd = days => { const d = new Date(Date.now() + days * 864e5); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const kstSlot = t => new Date(t + 9 * 36e5).toISOString().slice(0, 13);
// 공고 다섯: 마감이 오늘, 엿새 뒤, 스무날 뒤, 마감을 모르는 것, 다른 지역의 것
const NOTICES = [
  { no: 'PBLN_000000000900001', title: '[경기] 2026년 작은 공방 온라인 판로 개척 지원사업 참여업체 추가 모집 공고', agency: '경기도', category: '내수', kind: 'range', start: ymd(-12), deadline: ymd(6) },
  { no: 'PBLN_000000000900002', title: '2027년 동네 브랜드 키우기 지원사업 참여자 모집 공고', agency: '중소벤처기업부', category: '창업', kind: 'range', start: ymd(-3), deadline: ymd(20) },
  { no: 'PBLN_000000000900003', title: '[경기] 공방 안전 설비 교체비 지원 공고', agency: '경기도', category: '경영', kind: 'range', start: ymd(-20), deadline: ymd(0) },
  { no: 'PBLN_000000000900004', title: '생활공예 전시회 공동관 참가업체 모집 공고', agency: '산업통상자원부', category: '내수', kind: 'unknown', start: '', deadline: '' },
  { no: 'PBLN_000000000900005', title: '[부산] 항만 물류 장비 교체 지원 공고', agency: '부산광역시', category: '경영', kind: 'range', start: ymd(-1), deadline: ymd(15) },
].map(r => ({ ...r, period: r.kind === 'range' ? `${r.start} ~ ${r.deadline}` : '모집이 끝날 때까지' }));
const READ = {
  '작은 공방 온라인 판로 개척': { verdict: 'fit', name: '온라인 판로 개척 지원사업', gain: '상세페이지를 만들고 제품 사진을 찍는 비용을 200만원까지 지원받습니다.', why: '직접 빚은 그릇을 온라인으로 파는 공방이라 지원 내용과 맞습니다.', check: '경기도에 사업장이 있고 직접 만든 제품을 팔아야 합니다.', ready: '사업자등록증과 제품 사진, 최근 매출 자료' },
  '동네 브랜드 키우기': { verdict: 'check', name: '동네 브랜드 키우기 지원사업', gain: '브랜드를 새로 다듬는 비용을 3,000만원까지 지원받습니다.', why: '작가가 고른 유약과 작은 수량처럼 이 가게만의 이야기가 있습니다.', check: '사업을 시작한 지 7년이 안 되어야 합니다.', ready: '사업계획서와 가게를 소개하는 자료' },
  '공방 안전 설비': { verdict: 'fit', name: '공방 안전 설비 교체비 지원', gain: '가마와 환기 설비를 바꾸는 비용의 절반을 지원받습니다.', why: '가마를 쓰는 도자기 공방이 대상에 들어갑니다.', check: '설비를 바꾸기 전에 신청해야 합니다.', ready: '설비 견적서와 작업장 사진' },
  '생활공예 전시회': { verdict: 'check', name: '생활공예 전시회 공동관', gain: '전시회 공동관에서 사흘 동안 제품을 보이고 팔 수 있습니다.', why: '계절 한정 세트를 직접 보여 줄 자리입니다.', check: '공동관 자리가 정해져 있어 먼저 낸 순서로 받습니다.', ready: '제품 목록과 사진' },
};

module.exports = async function checkSolioBots({ open, boot, until, wait, capture, check, key, signedIn, subsReady, reachable, poll, consoleErrors, blockedRequests }) {
  const { ipcMain, BrowserWindow } = require('electron');
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length, ACCOUNT = signedIn('none').account.synk_user_id;
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-bots-qa-'));
  const CANON = { v: 1, version: 3, identity: { brandName: '달빛 공방', oneLiner: '손으로 빚은 생활 도자기를 정기 구독으로 보냅니다', industry: '생활 도자기', stage: 'early' }, essence: { products: '머그, 접시, 계절 한정 세트', differentiators: '작가가 직접 고른 유약과 작은 수량' }, audience: { targetCustomers: '30대 1인 가구' } };
  // 회사 서버: 열림, 닫힘, 상한. 물은 것을 적는다
  const srv = { open: true, later: 0, fail: false, skew: 0, asked: [], slot: kstSlot(Date.now()) };
  const net = code => Object.assign(Error(code), { code });
  const server = {
    status: async () => (srv.open ? { open: true, plan: 'free', top: 1, level: 1, slot: srv.slot, next: new Date(Date.now() + srv.skew + 4 * 864e5).toISOString(), run: { per: 'week', limit: 45, used: 3 }, now: new Date(Date.now() + srv.skew).toISOString() } : { open: false }),
    ask: async q => {
      srv.asked.push({ job: q.job, rows: q.rows?.length || 0, store: q.store });
      if (srv.fail) throw net('NETWORK');
      if (srv.later) return { ok: false, later: new Date(srv.later).toISOString() };
      if (q.rows) return { ok: true, answer: { picks: q.rows.map((r, i) => ({ n: i + 1, sure: 'yes' })) } };
      const hit = Object.keys(READ).find(k => q.doc.includes(k));
      return { ok: true, answer: READ[hit] || { verdict: 'no', name: '', gain: '', why: '', check: '', ready: '' } };
    },
    done: async () => ({ ok: true }),
  };
  const board = { rows: NOTICES.slice(0, 1), opened: [] };
  const reader = {
    fresh: async ({ seen }) => ({ ok: true, rows: board.rows.filter(r => !seen.has(r.no)), more: false }),
    body: async () => ({ ok: true, text: '사업개요: 지어낸 공고의 원문입니다. 지원 내용과 신청 자격, 신청 방법이 차례로 적혀 있습니다.' }),
  };
  const tell = () => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('orb-qa-bots-changed'); };
  const auth = () => ({ signedIn: true, sessionGeneration: 1, account: { synk_user_id: ACCOUNT, sessionGeneration: 1 } });
  let clock = null;
  const make = () => createSolioBots({ userData, getAuthState: auth, server, reader, canon: async () => ({ ok: true, canon: CANON }), openSource: async no => { board.opened.push(no); return { ok: true }; }, changed: tell, available: () => true,
    makeClock: o => (clock = { poll: () => o.tick(o.account()), close() {} }) });
  let bots = make();
  ipcMain.handle('orb-qa-bots', (_e, what, input) => (what === 'act' ? bots.act(input) : bots.snapshot()));

  const press = async (w, sel, pause = 420) => {
    await settle(w);
    if (!(await reachable(w, sel))) return false;
    if (!(await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});return document.activeElement===b;})()`))) return false;
    await key(w, 'Return');
    await wait(pause);
    return true;
  };
  const btn = (v, text) => v.detail?.btns.find(b => b.text === text)?.id || '';
  const rowOf = (v, at) => v.rows.find(r => r.id.startsWith(at));
  const pick = (w, sel, value) => w.js(`(()=>{const s=document.querySelector(${JSON.stringify(sel)});if(!s)return false;s.focus();s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));return s.value===${JSON.stringify(value)};})()`);
  const type = async (w, sel, value) => { const ok = await w.js(`(()=>{const s=document.querySelector(${JSON.stringify(sel)});if(!s)return false;s.focus();s.select?.();return document.activeElement===s;})()`); await w.win.webContents.insertText(value); await wait(200); return ok; };
  const theme = (w, t) => w.js(`(()=>{const t=${JSON.stringify(t)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);
  async function shots(w, name, { row = '', sel = '' } = {}) {
    const was = await w.js('document.documentElement.dataset.theme??null');
    for (const [W, H] of [[1440, 940], [960, 800], [390, 844]]) {
      w.win.setContentSize(W, H); await wait(450); await settle(w);
      if (row && W === 390) { await capture(w, `bots-${name}-${W}-list`); await press(w, C('row:' + row)); await settle(w); }
      // 왼쪽 차례를 눌러 그 구역으로 간다. 좁은 폭에는 차례가 없어 그 방만 내린다(scrollIntoView는 바깥 창까지 민다)
      if (sel) { await w.js(`(()=>{const h=document.querySelector(${JSON.stringify(SHOP)}),s=document.querySelector(${JSON.stringify(sel)});let p=s;while(p&&!(p.scrollHeight>p.clientHeight+2&&/auto|scroll/.test(getComputedStyle(p).overflowY)))p=p.parentElement;if(p&&h)p.scrollTop+=s.getBoundingClientRect().top-p.getBoundingClientRect().top-24;return true;})()`); await wait(300); }
      await capture(w, `bots-${name}-${W}`);
      await theme(w, 'day'); await wait(260); await settle(w); await capture(w, `bots-${name}-${W}-light`); await theme(w, was); await wait(200);
    }
    if (row) await press(w, C('back'));
    w.win.setContentSize(1440, 940); await wait(400); await settle(w);
  }
  const idle = w => poll(() => look(w), v => v.today && v.rows.length > 0 && !/모으는 중|지금까지/.test(v.head[1]), { timeout: 15000, every: 120, hold: 500 });
  const config = { subs: subsReady, ops: { revision: '0'.repeat(23) + '1', asOf: ymd(0), month: ymd(0).slice(0, 7), source: '솔리오 사업 자료', cards: [], notices: [], recipes: [], suggestion: null, message: '' } };
  const wins = [];
  async function enter() {
    const w = await open({ width: 1440, height: 940, bots: true });
    wins.push(w);
    const later = new Date(Date.now() + 3 * 3600e3), t = Date.now();
    await w.win.loadURL('synk-desktop://platform/index.html').catch(() => null);
    await w.js(`(()=>{localStorage.setItem(${JSON.stringify('synk.solio.today.' + ACCOUNT)},${JSON.stringify(JSON.stringify({ v: 2, on: true, time: pad(later.getHours()) + ':00', since: t - 1728e5, picked: true, last: { startedAt: t - 72e5, finishedAt: t - 71e5 }, book: {} }))});return true;})()`);
    await boot(w, config, { fold: true });
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    // 첫 창은 화면 장치까지 처음 여는 때라 바쁜 PC에서 오래 걸린다
    const a = await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 40000 });
    return { w, ok: a.ok };
  }
  const sec = w => w.js(`(()=>{const s=document.querySelector(${JSON.stringify(SEC)});if(!s)return null;const t=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim();return {say:t(s.querySelector('.sh-none')),rows:[...s.querySelectorAll('.sh-dl>div')].map(d=>t(d.querySelector('dt'))+': '+t(d.querySelector('dd'))),btns:[...s.querySelectorAll('button')].map(b=>t(b)+(b.disabled||b.getAttribute('aria-disabled')==='true'?' 흐림':'')),focus:s.contains(document.activeElement)?(document.activeElement.dataset.sh||document.activeElement.dataset.shField||'칸'):'',fields:[...s.querySelectorAll('[data-sh-field]')].map(x=>x.dataset.shField+'='+x.value),said:t(s.querySelector('.sh-said')),fail:!!s.querySelector('.sh-said.fail')};})()`);
  const toShop = async (w, timeout = 5000) => { await w.js(`document.querySelector('#portal-entry [data-places-nav] .place[data-orb-arg="setup"]').click()`); return poll(() => sec(w), v => !!v, { timeout }); };
  const toToday = async w => { await w.js(`document.querySelector('#portal-entry [data-places-nav] .place[data-orb-arg="oneclick"]').click()`); return idle(w); };

  try {
    /* ── 0. 서버가 닫혀 있으면 어디에도 서지 않는다 ── */
    srv.open = false;
    await clock?.poll();
    const z = await enter(), z0 = await idle(z.w), zs = await toShop(z.w, 2500);
    check('bots nothing about it stands while the server keeps it closed', z.ok && !z0.rows.some(r => /bot-/.test(r.id)) && zs === null, { ok: z.ok, rows: z0.rows.map(r => r.id), shop: zs });
    z.w.win.destroy();

    /* ── 1. 켜기를 권하는 줄: 고르기 전에는 단추가 흐리고, 무엇을 어디에 보내는지가 먼저 보인다 ── */
    srv.open = true;
    bots.close?.(); bots = make(); await clock?.poll();
    const { w } = await enter(), v0 = await idle(w), plan = rowOf(v0, 'setup:bot-plan');
    check('bots the offer stands once as something to set up', !!plan && v0.rows.filter(r => /bot-/.test(r.id)).length === 1, v0.rows.map(r => [r.id, r.title, r.line]));
    await press(w, C('row:' + plan?.id));
    const d0 = await look(w);
    check('bots the offer says when it looks, what it sends, who reads it and how long it stays, and waits for a place', JSON.stringify(d0.detail?.table) === JSON.stringify(['찾는 때', '보내는 글', '받는 곳', '글의 보관']) && d0.detail?.btns?.[0]?.off === true, d0.detail);
    await shots(w, 'offer', { row: plan?.id || '' });
    await press(w, C('row:' + plan?.id));
    const FIELD = k => ROOT + ` [data-field="bot.${k}"]`;
    const p1 = await pick(w, FIELD('sido'), '경기'), p2 = await type(w, FIELD('sigungu'), '수원시');
    const d1 = await poll(() => look(w), v => v.detail?.btns[0]?.off === false, { timeout: 4000 });
    check('bots choosing a place opens the button and keeps what was typed', p1 && p2 && d1.detail?.btns[0]?.off === false && (await w.js(`document.querySelector(${JSON.stringify(FIELD('sigungu'))}).value`)) === '수원시', { p1, p2, btns: d1.detail?.btns });
    await capture(w, 'bots-offer-filled-1440');
    board.rows = NOTICES;
    const on = await press(w, C(btn(d1, '이대로 켜기')), 700);
    const v1 = await poll(() => look(w), v => !rowOf(v, 'setup:bot-plan'), { timeout: 8000 });
    check('bots turning it on ends the offer and says it is looking now', on && !rowOf(v1, 'setup:bot-plan') && /켰습니다/.test(v1.toast), { toast: v1.toast, rows: v1.rows.map(r => r.id) });
    await capture(w, 'bots-on-1440');

    /* ── 2. 찾은 공고: 셋까지, 마감이 가까운 것부터, 다른 지역은 읽지 않는다 ── */
    await poll(async () => (await bots.snapshot()).rows?.length || 0, n => n >= 4, { timeout: 15000, every: 200 });
    let v2 = await look(w);
    if (v2.week && !v2.week.open) { await press(w, C('week')); }
    v2 = await poll(() => look(w), v => v.rows.filter(r => /collect:bot-/.test(r.id)).length === 3, { timeout: 8000 });
    const found = v2.rows.filter(r => /collect:bot-/.test(r.id));
    check('bots three notices stand, the nearest deadline first', found.length === 3 && /안전 설비/.test(found[0].title) && found[0].meta === '오늘 마감' && /판로/.test(found[1].title) && found[1].meta === '6일 남음', found);
    check('bots only the six lines about the shop left this PC, and never its name', srv.asked.length > 0 && srv.asked.every(a => !/달빛 공방/.test(a.store)) && /경기/.test(srv.asked[0].store) && /도자기/.test(srv.asked[0].store), srv.asked[0]);
    await press(w, C('row:' + found[1]?.id));
    const d2 = await look(w);
    check('bots a notice shows what the shop gains, why, what to check first and what to prepare', /200만원/.test(d2.detail?.lead) && JSON.stringify(d2.detail.table) === JSON.stringify(['마감', '맞는 까닭', '먼저 확인할 것', '준비할 것']) && /직접 확인/.test(d2.detail.note) && d2.yellow.length === 1, d2.detail);
    await shots(w, 'notice', { row: found[1]?.id || '' });
    await press(w, C('row:' + found[1]?.id));
    const so = await press(w, C(btn(d2, '원문 열기')));
    check('bots 원문 열기 opens that notice only and says so', so && board.opened.join() === NOTICES[0].no && /원문을 열었습니다/.test((await poll(() => look(w), v => /원문/.test(v.detail?.note || ''), { timeout: 4000 })).detail?.note || ''), board.opened);
    const sk = await press(w, C(btn(d2, '이번 공고는 넘기기')));
    const v3 = await poll(() => look(w), v => !rowOf(v, found[1]?.id) && v.rows.filter(r => /collect:bot-/.test(r.id)).length === 3, { timeout: 6000 });
    check('bots passing a notice takes it away, the next one comes up and 되돌리기 stands', sk && !rowOf(v3, found[1]?.id) && /되돌리기/.test(v3.toast) && (await bots.snapshot()).rows.length === 3, { toast: v3.toast, rows: v3.rows.map(r => r.id) });
    const un = await press(w, C('undo'));
    const v4 = await poll(() => look(w), v => !!rowOf(v, found[1]?.id), { timeout: 6000 });
    check('bots 되돌리기 brings the same notice back in both books', un && !!rowOf(v4, found[1]?.id) && (await bots.snapshot()).rows.length === 4, v4.rows.map(r => r.id));

    /* ── 3. 「내 가게」의 그 구역: 보기, 그 자리에서 바꾸기, 잘못 적은 자리 ── */
    const s0 = await toShop(w);
    check('bots 내 가게 shows when it looks and where the shop is', !!s0 && s0.rows.some(r => /^찾는 때: 매주 월요일/.test(r)) && s0.rows.includes('가게가 있는 곳: 경기 수원시') && s0.btns.join() === '바꾸기,사무실에서 바꾸기', s0);
    await shots(w, 'shop', { sel: SEC });
    await press(w, SEC + ' [data-sh="bot:open"]');
    const s1 = await poll(() => sec(w), v => v.fields.length === 2, { timeout: 4000 });
    check('bots 바꾸기 opens in place with what is kept', s1.fields.join() === 'bot.sido=경기,bot.sigungu=수원시' && s1.btns.join() === '닫기,저장하기,끄기', s1);
    await shots(w, 'shop-edit', { sel: SEC });
    await type(w, SEC + ' [data-sh-field="bot.sigungu"]', 'suwon');
    await press(w, SEC + ' [data-sh="bot:place"]');
    const s2 = await poll(() => sec(w), v => v.fail, { timeout: 4000 });
    check('bots a place it cannot read is refused in place and the typing stays', s2.fail && /한글로/.test(s2.said) && s2.fields.includes('bot.sigungu=suwon'), s2);
    // 키보드로 누른 단추의 초점: 거절되면 그 단추에 남는다(1단계 화면 검수 F2)
    check('bots after a refused 저장하기 the focus stays on 저장하기', s2.focus === 'bot:place', s2);
    await capture(w, 'bots-shop-refused-1440');
    await pick(w, SEC + ' [data-sh-field="bot.sido"]', '서울'); await type(w, SEC + ' [data-sh-field="bot.sigungu"]', '마포구');
    await press(w, SEC + ' [data-sh="bot:place"]', 700);
    const s3 = await poll(() => sec(w), v => v.rows.includes('가게가 있는 곳: 서울 마포구'), { timeout: 6000 });
    check('bots a new place is kept and the section closes', s3.rows.includes('가게가 있는 곳: 서울 마포구') && s3.fields.length === 0, s3);
    check('bots after 저장하기 closes the section the focus goes to 바꾸기 there', s3.focus === 'bot:open', s3);

    /* ── 4. 끄면 줄이 사라지고 다시 권하지 않는다. 내 가게에서 다시 켠다 ── */
    await press(w, SEC + ' [data-sh="bot:open"]'); await poll(() => sec(w), v => v.fields.length === 2, { timeout: 4000 });
    await press(w, SEC + ' [data-sh="bot:off"]', 700);
    const s4 = await poll(() => sec(w), v => /꺼져 있습니다/.test(v.say), { timeout: 5000 });
    const v5 = await toToday(w);
    check('bots turned off, its rows leave and it is not offered again', /꺼져 있습니다/.test(s4.say) && s4.btns.join() === '켜기' && !v5.rows.some(r => /bot-/.test(r.id)), { s4, rows: v5.rows.map(r => r.id) });
    check('bots after 끄기 the focus goes to 켜기 in that section', s4.focus === 'bot:open', s4);
    await toShop(w); await shots(w, 'shop-off', { sel: SEC });
    // 내 가게에서 다시 켠다. 이대로 켜기를 누른 뒤 초점은 그 구역의 바꾸기로 간다
    await press(w, SEC + ' [data-sh="bot:open"]'); await poll(() => sec(w), v => v.fields.length === 2, { timeout: 4000 });
    await press(w, SEC + ' [data-sh="bot:on"]', 700);
    const s5 = await poll(() => sec(w), v => v.btns.join() === '바꾸기,사무실에서 바꾸기' && v.fields.length === 0, { timeout: 6000 });
    check('bots turned on again from 내 가게, the focus goes to 바꾸기 there', s5.btns.join() === '바꾸기,사무실에서 바꾸기' && s5.focus === 'bot:open', s5);
    const geo = await w.js(`(()=>{const l=document.querySelector(${JSON.stringify(SHOP)});return {shop:l.scrollWidth-l.clientWidth,doc:document.documentElement.scrollWidth-innerWidth};})()`);
    check('bots nothing runs sideways', geo.shop <= 0 && geo.doc <= 0, geo);
    w.win.destroy();

    /* ── 5. 이번 몫을 다 쓴 때: 오류가 아니라 이어서 하는 때를 말한다 ── */
    bots.close?.(); fs.rmSync(userData, { recursive: true, force: true }); fs.mkdirSync(userData);
    srv.later = Date.now() + 4 * 864e5; bots = make(); await clock?.poll();
    await bots.act({ type: 'on', sido: '경기', sigungu: '수원시', consent: 1, key: (await bots.snapshot()).key });
    await poll(async () => (await bots.snapshot()).later, v => !!v, { timeout: 8000, every: 200 });
    const q = await enter(); await idle(q.w);
    let q0 = await look(q.w); if (q0.week && !q0.week.open) { await press(q.w, C('week')); q0 = await look(q.w); }
    const lt = rowOf(q0, 'collect:bot-later');
    check('bots a used-up share is said as when it goes on, never as an error', !!lt && /이어서 합니다$/.test(lt.title) && !/오류|실패|상한/.test(JSON.stringify(q0.rows)), q0.rows);
    await press(q.w, C('row:' + (lt?.id || '')));
    const q1 = await look(q.w);
    check('bots the used-up row says when it goes on and that the notices stay, and can be put away', /이어서 봅니다\.$/.test(q1.detail?.lead || '') && q1.detail?.note === '앞서 올린 공고는 그대로 있습니다.' && !!btn(q1, '확인했어요'), q1.detail);
    await shots(q.w, 'later', { row: lt?.id || '' });
    let q2 = await look(q.w);
    if (!btn(q2, '확인했어요')) { await press(q.w, C('row:' + (lt?.id || ''))); q2 = await look(q.w); }
    const seen = await press(q.w, C(btn(q2, '확인했어요')), 600);
    const q3 = await poll(() => look(q.w), v => !rowOf(v, 'collect:bot-later'), { timeout: 6000 });
    check('bots 확인했어요 puts the used-up row away', seen && !rowOf(q3, 'collect:bot-later'), q3.rows.map(r => r.id));
    q.w.win.destroy();

    /* ── 6. 읽지 못한 날: 앞서 올린 공고는 그대로 두고, 다음 차례에 다시 한다고 한 줄로 말한다. 확인하면 내려가고 다시 서지 않는다 ── */
    bots.close?.(); fs.rmSync(userData, { recursive: true, force: true }); fs.mkdirSync(userData);
    srv.later = 0; srv.fail = false; srv.skew = 0; srv.slot = kstSlot(Date.now()); board.rows = NOTICES; bots = make(); await clock?.poll();
    await bots.act({ type: 'on', sido: '경기', sigungu: '수원시', consent: 1, key: (await bots.snapshot()).key });
    await poll(async () => (await bots.snapshot()).rows?.length || 0, n => n >= 4, { timeout: 15000, every: 200 });
    // 다음 차례에 새 공고가 하나 올라왔는데 회사 서버에 닿지 않는다(새 공고가 없으면 서버에 묻지 않고 조용히 끝난다).
    // 본체는 30분 뒤에 두 번 더 해 보고서야 읽지 못한 날로 적는다. 서버 상태(차례와 시각)는 길게는 여섯 시간에 한 번만 다시 물으므로,
    // 매번 새로 띄워 상태를 다시 묻게 하고 서버 시각을 밀어 그 기다림을 건넌다
    board.rows = [...NOTICES, { no: 'PBLN_000000000900006', title: '[경기] 공방 상세페이지 제작 지원 공고', agency: '경기도', category: '내수', kind: 'range', start: ymd(-1), deadline: ymd(10), period: `${ymd(-1)} ~ ${ymd(10)}` }];
    srv.fail = true; srv.slot = kstSlot(Date.now() + 4 * 864e5);
    for (let i = 0; i < 5 && (await bots.snapshot()).failed !== true; i++) {
      bots.close?.(); bots = make(); await clock?.poll();
      await poll(async () => (await bots.snapshot()).failed, v => v === true, { timeout: 2500, every: 150 });
      srv.skew += 31 * 60e3;
    }
    const failed = (await bots.snapshot()).failed === true;
    const f = await enter(); await idle(f.w);
    let f0 = await look(f.w); if (f0.week && !f0.week.open) { await press(f.w, C('week')); f0 = await look(f.w); }
    const fr = rowOf(f0, 'collect:bot-fail');
    check('bots a day it could not read is one quiet row and the notices found before stay', failed && !!fr && /읽지 못했습니다$/.test(fr.title) && f0.rows.filter(r => /^collect:bot-/.test(r.id) && !/bot-(fail|later)/.test(r.id)).length === 3, { failed, rows: f0.rows.map(r => [r.id, r.title]) });
    await press(f.w, C('row:' + (fr?.id || '')));
    const f1 = await look(f.w);
    check('bots the row says it tries again next time and can be put away', /^다음 차례에 다시 찾아봅니다/.test(f1.detail?.lead || '') && !!btn(f1, '확인했어요'), f1.detail);
    await capture(f.w, 'bots-fail-1440');
    const put = await press(f.w, C(btn(f1, '확인했어요')), 600);
    const f2 = await poll(() => look(f.w), v => !rowOf(v, 'collect:bot-fail'), { timeout: 6000 });
    // 서버 상태를 다시 물어 다음 때만 바뀌어도 다시 서지 않는다(카본 A1)
    const next0 = (await bots.snapshot()).next;
    srv.skew += 60e3; bots.close?.(); bots = make(); await clock?.poll();
    const next1 = await poll(async () => (await bots.snapshot()).next, v => !!v && v !== next0, { timeout: 4000, every: 150 });
    tell(); await wait(900); await settle(f.w);
    const f3 = await look(f.w);
    check('bots 확인했어요 puts the row away and it does not come back when the next look time moves', put && !rowOf(f2, 'collect:bot-fail') && !!next1 && next1 !== next0 && !rowOf(f3, 'collect:bot-fail'), { next0, next1, after: f2.rows.map(r => r.id), again: f3.rows.map(r => r.id) });
    f.w.win.destroy();
    check('bots no console error and no outside request during the flow', consoleErrors.length === errs0 && blockedRequests.length === blocked0, { consoleErrors: consoleErrors.slice(errs0), blocked: blockedRequests.slice(blocked0) });
  } finally {
    for (const x of wins) { try { if (!x.win.isDestroyed()) x.win.destroy(); } catch { /* 이미 닫힌 창 */ } }
    ipcMain.removeHandler('orb-qa-bots');
    bots.close?.();
    fs.rmSync(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  }
};
