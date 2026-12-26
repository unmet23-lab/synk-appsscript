'use strict';
// 밤새 온 문의 메일의 답장을 「오늘」에서 바로 보내는 실제 Chromium 흐름(2026-12-24). orb-face-browser-qa.cjs가 부른다(ORB_QA_ONLY=reply).
// 화면도 본체도 앱이 쓰는 것 그대로다. 견적 비서, 메일 금고, 가게 장부, 답장 책상은 실제 모듈을 임시 폴더에 두고 잇고(tests/fixtures/reply-pc.cjs), 메일 서버와 가게와 손님만 지어낸 것이다. 메일은 나가지 않는다.
// 누른 답장은 앱과 똑같이 12초 붙잡혔다가 나간다. ORB_QA_REPLY_PART=morning,edit,states,sizes,watch,price,copy 처럼 주면 그 흐름만 돈다.
// watch와 price는 견적 비서 창까지 진짜로 띄운다. watch는 「오늘」에서 켜고 메일함을 이어 답장 카드가 설 때까지, price는 견적 비서에서 셈한 견적이 「오늘」에서 나갈 때까지다.
// copy는 카톡에서 손님 글을 복사하고 솔리오를 앞으로 꺼내는 흐름이다. 복사해 둔 글도 복사된 답장도 지어낸 클립보드에만 있다. 이 PC의 클립보드는 읽지도 쓰지도 않는다.
const { settle } = require('./solio-today-browser-check.cjs').kit;
const fs = require('node:fs'), path = require('node:path');
const { pc, body, NINE, SEOYEON, MINJUN, JIWOO } = require('../tests/fixtures/reply-pc.cjs'), { ADDRESS, PASSWORD } = require('../tests/fixtures/fake-mail.cjs');

const HOST = '#portal-entry [data-room="solio-oneclick"]', TL = `${HOST} [data-tl]`, AREA = `${TL} textarea`;
const BIG = `${TL} .dk-bar .btn.big`, OK = `${TL} .d-consent .btn.go`, BTN = `${TL} .d-btns .btn`;
const H = 3600000;

module.exports = async function checkReplies({ open, boot, until, wait, capture, check, key, signedIn, subsReady, reachable, poll, consoleErrors, blockedRequests }) {
  const { BrowserWindow, ipcMain, session } = require('electron');
  const PART = String(process.env.ORB_QA_REPLY_PART || '').split(',').map(s => s.trim()).filter(Boolean), part = id => !PART.length || PART.includes(id);
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length, ACCOUNT = signedIn('none').account.synk_user_id, wins = [], after = [];
  let host = null;
  // 시계를 따로 받지 않는 자리(견적 비서의 준비시간 셈)도 지어낸 아침에 산다. 진짜 오늘을 쓰면 손님이 오시는 날이 지난 뒤로 이 확인이 저절로 걸린다
  const Real = Date, by = NINE - Real.now();
  globalThis.Date = class Date extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + by); } static now() { return Real.now() + by; } };
  after.push(() => { globalThis.Date = Real; });
  ipcMain.removeHandler('orb-qa-work');
  ipcMain.handle('orb-qa-work', (_e, what, input) => (what === 'run' ? host.app.ops.run(input) : what === 'estimate' ? host.app.estimate.open() : host.app.ops.snapshot()));
  // 견적 비서 창은 진짜로 띄우되 보이지 않게 둔다
  const electron = { session, handle: (name, run) => { ipcMain.removeHandler(name); ipcMain.handle(name, run); },
    open: options => { const win = new BrowserWindow(options); win.show = win.focus = () => {}; win.webContents.setBackgroundThrottling(false); return win; } };

  /* 화면의 시계를 본체의 시계에 맞춘다. 흐르는 속도는 그대로다 */
  async function clockTo(w, at) {
    await w.win.loadURL('about:blank');
    const d = w.win.webContents.debugger;
    d.attach('1.3');
    await d.sendCommand('Page.enable');
    // 화면이 복사한 글은 이 창의 목록(__copied)에만 남긴다
    await d.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{window.__copied=[];if(window.Clipboard)Object.defineProperty(Clipboard.prototype,'writeText',{configurable:true,writable:true,value:async t=>{window.__copied.push(String(t));}});})()` });
    await d.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const R=Date,by=${at}-R.now();globalThis.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+by);}static now(){return R.now()+by;}};})()` });
  }
  /* 메일함을 잇고 먼저 읽어 두기를 켠 PC에서, 밤새 메일이 오고, 아침에 앱을 켠다. ready로 그 PC에 무엇이 되어 있는지 바꾼다 */
  async function morning(mails, { server, at = NINE, size = [1440, 940], mail = false, shop, ready = s => s.agree({ folder: true }) } = {}) {
    const made = { w: null };
    const s = pc({ after: fn => after.push(fn) }, { server, shop, live: true, ...(mail ? { electron } : {}), onShown: card => made.w.js(`(()=>{window.__orbFixture.desktopAction(${JSON.stringify({ type: 'open-reply', card })});return true;})()`), onChanged: (say, id) => { if (made.w && !made.w.win.isDestroyed()) made.w.win.webContents.send('orb-qa-work-changed', say ? { say, id } : {}); } });
    await ready(s);
    for (const [m, ago] of mails) s.mail.arrive(m, at - ago * H);
    s.clock.at = at;
    host = Object.assign(made, s, { app: s.launch() });
    const w = made.w = await open({ width: size[0], height: size[1], work: true, deck: true, mail });
    wins.push(w);
    await clockTo(w, s.clock.at);
    await w.win.loadURL('synk-desktop://platform/index.html').catch(() => null);
    // 아침 점검은 이 흐름이 볼 것이 아니다. 어제 이미 돈 것으로 둔다
    await w.js(`(()=>{localStorage.setItem(${JSON.stringify('synk.solio.today.' + ACCOUNT)},${JSON.stringify(JSON.stringify({ v: 2, on: true, time: '12:00', since: at - 1728e5, picked: true, last: { startedAt: at - 72e5, finishedAt: at - 71e5, how: 'auto', result: 'done' } }))});return true;})()`).catch(() => null);
    // 메일 말고는 할 일이 없는 날이다
    const calm = subsReady.rows.filter(r => r.live?.weekly).map(r => ({ ...r, live: { ...r.live, readAt: at - 3e5, weekly: { ...r.live.weekly, usedPercent: 30, resetsAt: at + 4 * 864e5 } } }));
    await boot(w, { subs: { ...subsReady, rows: calm, check: { at: at - 3e5 } }, inspect: 'clean', site: 'ok' }, { fold: true });
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    const a = await until(w, x => x.mode === 'app' && x.ui === 'app', { timeout: 40000 });
    check('reply the app opens with the real mail and shop', a.ok, a.state);
    return w;
  }
  /* 지금 화면에 무엇이 서 있는가 */
  const see = w => w.js(`(()=>{
    const q=s=>document.querySelector(s),t=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim(),vis=n=>!!n&&!n.closest('[hidden],[inert]')&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden';
    const tl=q(${JSON.stringify(TL)}),d=tl?.querySelector('.tl-detail'),area=d?.querySelector('textarea'),a=document.activeElement,all=s=>[...(tl?.querySelectorAll(s)||[])].filter(vis),one=s=>t(all(s)[0]),bar=(all('.dk-bar')[0]||all('.d-end>*').at(-1))?.getBoundingClientRect(),f=vis(area)?area.getBoundingClientRect():null;
    return {on:vis(tl),deck:tl?.dataset.deck||'',look:tl?.dataset.look||'',l1:one('.td-l1'),l2:one('.td-l2'),says:[...document.querySelectorAll('#portal-entry .td-stage *, #portal-entry .td *')].filter(n=>vis(n)&&!n.children.length&&/문의|답장/.test(n.textContent)).map(t).slice(0,6),
      ready:vis(q('#portal-entry .td-go.ready')),title:one('.d-h'),who:one('.d-sec.plain .d-s b'),when:one('.d-sec.plain .d-s'),said:all('.r-said p').map(t),late:one('.r-late'),open:all('.r-open li').map(t),why:all('.r-why li').map(t),quote:one('.r-quote'),price:d?.querySelector('.r-price input')?.value??null,to:one('.r-to'),
      text:area?area.value:null,lock:!!area?.readOnly,big:one('.dk-bar .btn.big')||one('.d-btns .btn.go'),off:!!(all('.dk-bar .btn.big')[0]||all('.d-btns .btn.go')[0])?.disabled,btns:all('.d-btns .btn').map(t),consent:one('.d-consent'),note:one('.d-note'),fail:!!d?.querySelector('.d-note.fail'),toast:t([...document.querySelectorAll('#portal-entry .tl-toast')].find(vis)),
      asks:all('.d-qi').map(t),focus:a?.dataset?.field||a?.dataset?.c||a?.tagName||'',night:one('.td-end')||'',did:one('.td-did'),
      yellow:[...document.querySelectorAll('#portal-entry .orb-stage button')].filter(vis).filter(b=>getComputedStyle(b).backgroundColor==='rgb(254, 208, 39)').map(t),
      box:f?{top:Math.round(f.top),bottom:Math.round(f.bottom),h:Math.round(f.height),scroll:area.scrollHeight-area.clientHeight}:null,bar:bar?{top:Math.round(bar.top),bottom:Math.round(bar.bottom)}:null,H:innerHeight};
  })()`);
  const at = (w, ok, o) => poll(() => see(w), ok, { timeout: 12000, every: 80, hold: 60, ...o });
  /* 손 밑에 있을 때만, 초점을 주고 Enter로 누른다. 막 바뀐 단추와 막 나온 카드는 잠깐 받지 않는다 */
  async function press(w, sel, pause = 420, rest = 950) {
    await settle(w); await wait(rest);
    if (!(await reachable(w, sel))) return false;
    if (!(await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});return document.activeElement===b;})()`))) return false;
    await key(w, 'Return'); await wait(pause); return true;
  }
  /* 이름으로 단추를 찾아 누른다. 접혀 있으면 「더 하기」를 편다 */
  async function pressText(w, name, pause, box = TL) {
    const mark = () => w.js(`(()=>{document.querySelectorAll('[data-qa-hit]').forEach(n=>n.removeAttribute('data-qa-hit'));const b=[...document.querySelectorAll(${JSON.stringify(box + ' button')})].find(n=>n.textContent.replace(/\\s+/g,' ').trim()===${JSON.stringify(name)}&&n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden');if(!b)return false;b.setAttribute('data-qa-hit','');return true;})()`);
    if (!(await mark())) { if (await reachable(w, `${TL} .dk-more`)) { await press(w, `${TL} .dk-more`, 300, 0); } if (!(await mark())) return false; }
    return press(w, '[data-qa-hit]', pause);
  }
  /* 다른 손님의 문의로 간다. 접혀 있으면 「더 하기」를 펴고 그 손님의 줄을 누른다 */
  async function guest(w, name) {
    const now = await see(w);
    if (now.who.startsWith(name + '님')) return now;
    const mark = () => w.js(`(()=>{document.querySelectorAll('[data-qa-hit]').forEach(n=>n.removeAttribute('data-qa-hit'));const b=[...document.querySelectorAll(${JSON.stringify(TL + ' .d-qi')})].find(n=>n.textContent.includes(${JSON.stringify(name)})&&n.getClientRects().length);if(!b)return false;b.setAttribute('data-qa-hit','');return true;})()`);
    if (!(await mark())) { await press(w, `${TL} .dk-more`, 400, 0); if (!(await mark())) return see(w); }
    await press(w, '[data-qa-hit]', 500);
    return at(w, v => v.who.startsWith(name + '님'));
  }
  /* 글 칸에 사람처럼 적는다. 커서를 끝에 두고 글자를 넣는다. all이면 있던 글을 지우고 새로 적는다 */
  async function type(w, text, { all = false, field = 'text' } = {}) {
    const sel = field === 'text' ? AREA : `${TL} .r-price input`;
    if (!(await w.js(`(()=>{const a=document.querySelector(${JSON.stringify(sel)});if(!a)return false;a.focus();a.setSelectionRange(${all ? 0 : 'a.value.length'},a.value.length);return document.activeElement===a;})()`))) return false;
    if (all && !text) await key(w, 'Delete'); else w.win.webContents.insertText(text);
    await wait(120);
    return true;
  }
  const theme = (w, t) => w.js(`(()=>{const t=${JSON.stringify(t)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);
  async function shots(w, name, sizes = [[1440, 940], [390, 844]], light = false) {
    const was = await w.js('document.documentElement.dataset.theme??null');
    for (const [W, Hh] of sizes) {
      w.win.setContentSize(W, Hh); await wait(450); await settle(w);
      await capture(w, `reply-${name}-${W}`);
      if (light) { await theme(w, 'day'); await wait(260); await settle(w); await capture(w, `reply-${name}-${W}-light`); await theme(w, was); await wait(200); }
    }
    const [W0, H0] = sizes[0];
    w.win.setContentSize(W0, H0); await wait(400); await settle(w);
  }
  const mails = () => host.mail.smtp.mails, sentTo = () => mails().map(m => m.to[0]);
  const sent = n => poll(async () => mails().length, v => v >= n, { timeout: 45000, every: 150, hold: 300 });
  const hello = w => at(w, v => v.deck === 'hello' && v.ready, { timeout: 40000 });
  const start = async w => { await press(w, `${TL} .td-go`, 500, 0); return at(w, v => v.deck === 'card'); };
  /* 누른 일의 답이 올 때까지 기다린다. 그동안 큰 단추는 흐리다. 바쁜 컴퓨터에서는 답이 몇 초 뒤에 오기도 한다 */
  const idle = w => at(w, v => !v.off, { timeout: 30000 });
  /* 첫 발송이면 주소를 확인하는 한 걸음이 더 있다 */
  async function send(w) {
    const v = await see(w);
    was = v.who;
    if (!(await press(w, BIG))) return see(w);
    const c = await idle(w);
    if (c.consent && c.title === v.title && c.who === v.who) await press(w, OK);
    return idle(w);
  }
  /* 보낸 카드(was)에서 떠나 다음 카드나 저녁이 설 때까지 기다린다. 보내기를 누른 바로 뒤에는 아직 보낸 카드가 서 있다 */
  let was = '';
  const leave = async (w, sel) => { was = (await see(w)).who; return press(w, sel); };
  const next = w => at(w, v => v.deck !== 'cheer' && (v.deck !== 'card' || v.who !== was), { timeout: 45000, hold: 300 });

  try {
    /* ── 아침: 켜면 세 문의의 답장과 견적이 써 있고, 보내기만 누르면 나간다 ── */
    if (part('morning')) {
      const w = await morning([[SEOYEON, 10], [MINJUN, 7.5], [JIWOO, 3]]);
      const h0 = await hello(w);
      check('reply the morning says how many came and that the answers are ready', h0.l1 === '좋은 아침입니다.' && h0.says.some(t => t === '밤새 문의 3건! 답장이랑 견적 써 뒀어!'), h0);
      await shots(w, 'hello', [[1440, 940], [390, 844]], true);
      const c1 = await start(w);
      check('reply the first card is the guest who wrote first with the letter, the quote and the answer', c1.who.startsWith('김서연님') && c1.said[0] === '케이크 문의' && /딸기 케이크 1호/.test(c1.quote) && /45,000원/.test(c1.quote) && /45,000원입니다/.test(c1.text) && c1.big === '보내기' && !c1.off, c1);
      check('reply only one yellow button', c1.yellow.length === 1, c1.yellow);
      await shots(w, 'card', [[1440, 940], [640, 453], [390, 844]], true);
      for (const [W, Hh] of [[640, 453], [390, 844]]) {
        w.win.setContentSize(W, Hh); await poll(() => w.js('innerWidth+"x"+innerHeight'), v => v === W + 'x' + Hh, { timeout: 8000 }); await wait(300); await settle(w);
        const low = await see(w);
        check(`reply the first line of a quote shows above the button at ${W}`, !!low.box && !!low.bar && low.box.top + 36 <= low.bar.top, { box: low.box, bar: low.bar });
      }
      w.win.setContentSize(1440, 940); await poll(() => w.js('innerHeight'), v => v === 940, { timeout: 8000 }); await wait(300); await settle(w);
      await press(w, BIG);
      const ask = await see(w);
      check('reply the first letter from this mailbox asks about the address once', /seoyeon@example\.com/.test(ask.consent) && /보내는 주소/.test(ask.consent) && mails().length === 0, ask);
      await shots(w, 'first', [[1440, 940], [390, 844]]);
      await leave(w, OK);
      const cheer = await at(w, v => v.deck === 'cheer', { hold: 0 });
      check('reply says it is on its way and offers to undo, and nothing has left yet', cheer.deck === 'cheer' && /답장과 견적을 보냅니다/.test(cheer.toast) && /되돌리기/.test(cheer.toast) && mails().length === 0, { cheer, sent: sentTo() });
      await capture(w, 'reply-cheer-1440');
      const c2 = await next(w);
      check('reply the next guest comes up by itself', c2.deck === 'card' && c2.who.startsWith('이민준님') && c2.big === '보내기', c2);
      // 되돌리기: 눌렀다가 거두면 나가지 않는다
      const from = Date.now();
      await press(w, BIG, 200);
      const said = (await at(w, v => /되돌리기/.test(v.toast) && !/김서연/.test(v.toast))).toast, un = await pressText(w, '되돌리기', 500, '#portal-entry .tl-toast'), took = Date.now() - from;
      const back = await at(w, v => v.deck === 'card' && v.who.startsWith('이민준님'));
      check('reply undo brings the letter back', un && back.big === '보내기', { un, took, said, ...back });
      await sent(1); await wait(1500);
      check('reply the first letter really left and the undone one did not', sentTo().join() === 'seoyeon@example.com', sentTo());
      const first = body(mails()[0]);
      check('reply the letter that left is the one on the screen', first.startsWith(c1.text.split('\n')[0]) && /confirm\/#/.test(first), first.slice(0, 200));
      await capture(w, 'reply-second-1440');
      await leave(w, BIG);
      const c3 = await next(w);
      check('reply the third guest asked for prices', c3.who.startsWith('박지우님') && /55,000원/.test(c3.text), c3);
      await capture(w, 'reply-third-1440');
      await leave(w, BIG);
      const end = await at(w, v => v.deck === 'night', { timeout: 45000 });
      check('reply after the last one the day is done', end.deck === 'night' && ['김서연', '이민준', '박지우'].every(n => end.night.includes(n)), end);
      await sent(3); await wait(800);
      check('reply three letters left, each once', sentTo().slice().sort().join() === 'jiwoo@example.com,minjun@example.com,seoyeon@example.com' && host.mail.smtp.took.length === 3, sentTo());
      await shots(w, 'night', [[1440, 940], [390, 844]]);
      const still = await see(w);
      check('reply the day stays done after the letters left', still.deck === 'night' && still.fail === false, still);
    }

    /* ── 고쳐 적기: 적는 동안 칸이 바뀌지 않고, 조합하는 글도 지켜지고, 고친 글이 나간다 ── */
    if (part('edit')) {
      const w = await morning([[SEOYEON, 10], [{ ...JIWOO, text: '딸기 케이크 가격이 어떻게 되나요? 주차도 되나요?' }, 3]]);
      await hello(w); const c1 = await start(w);
      const same = () => w.js(`(()=>{const a=document.querySelector(${JSON.stringify(AREA)});if(!window.__area)window.__area=a;return window.__area===a&&document.activeElement===a;})()`);
      check('reply typing keeps the box', (await type(w, '\n초는 넣어 드릴게요.')) && (await same()), await see(w));
      // 한글을 조합하는 도중에 본체의 소식이 와도 조합이 끊기지 않는다
      const d = w.win.webContents.debugger;
      for (const t of ['ㅈ', '조', '좋']) { await d.sendCommand('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }); await wait(60); }
      w.win.webContents.send('orb-qa-work-changed', {}); await wait(500);
      const mid = await see(w), kept = await same();
      await d.sendCommand('Input.imeSetComposition', { text: '좋아', selectionStart: 2, selectionEnd: 2 }); await d.sendCommand('Input.insertText', { text: '좋아요' }); await wait(200);
      const done = await see(w);
      check('reply news from the shop does not break a syllable being typed', kept && (await same()) && mid.text.endsWith('초는 넣어 드릴게요.좋') && done.text.endsWith('초는 넣어 드릴게요.좋아요'), { mid: mid.text.slice(-30), done: done.text.slice(-30), kept });
      // 적는 줄은 아래의 큰 단추에 가리지 않는다
      for (const [W, Hh] of [[1440, 940], [960, 680], [640, 453], [390, 844]]) {
        w.win.setContentSize(W, Hh); await wait(400); await settle(w);
        await type(w, W === 1440 ? '\n\n궁금한 점이 있으시면 편하게 답장 주세요.\n감사합니다.' : ' ');
        await wait(150);
        const g = await see(w), seen = await w.js(`(()=>{const a=document.querySelector(${JSON.stringify(AREA)}),b=document.querySelector(${JSON.stringify(TL + ' .dk-bar')}),r=a.getBoundingClientRect(),cs=getComputedStyle(a),line=r.bottom-parseFloat(cs.paddingBottom)-parseFloat(cs.borderBottomWidth),t=b?.getBoundingClientRect().top??innerHeight;return {line:Math.round(line),bar:Math.round(t),inner:a.scrollHeight-a.clientHeight-a.scrollTop};})()`);
        check(`reply the line being typed is not under the button at ${W}`, g.box && seen.line <= seen.bar + 1 && seen.inner <= 2, { ...seen, box: g.box, bar: g.bar });
        await capture(w, `reply-typing-${W}`);
      }
      w.win.setContentSize(1440, 940); await wait(400);
      const before = await see(w);
      await wait(1200);
      const disk = (await host.app.replies()).find(c => c.reply.to?.name === '김서연').reply;
      check('reply the edited letter is kept by the shop too', disk.edited && disk.text === before.text, { disk: disk.text.slice(-40), screen: before.text.slice(-40) });
      // 다른 자리에 다녀와도 적던 글이 남는다
      await press(w, '#portal-entry .places [data-orb-arg="setup"]', 700, 0); await press(w, '#portal-entry .places [data-orb-arg="oneclick"]', 700, 0);
      const home = await at(w, v => v.on && v.text !== null);
      check('reply the edited letter is still there after a visit to my shop', home.text === before.text, { text: home.text?.slice(-40) });
      await send(w);
      const c2 = await next(w);
      check('reply a question the shop could not answer is asked first', c2.who.startsWith('박지우님') && c2.open.some(t => /주차/.test(t)) && c2.big === '답 더 적기', c2);
      await shots(w, 'open', [[1440, 940], [390, 844]]);
      await press(w, BIG);
      const wr = await see(w);
      check('reply it puts the cursor in the letter', wr.focus === 'reply:text:' + (wr.focus.split('reply:text:')[1] || '') && /^reply:text:/.test(wr.focus) && wr.big === '보내기', wr);
      await type(w, '\n주차는 가게 앞에 한 대 하실 수 있습니다.');
      await sent(1);
      check('reply the edited letter is what left', body(mails()[0]).includes('초는 넣어 드릴게요.좋아요') && body(mails()[0]).includes('궁금한 점이 있으시면 편하게 답장 주세요.'), body(mails()[0]).slice(0, 400));
      await send(w); await sent(2);
      check('reply the added answer left too', body(mails()[1]).includes('주차는 가게 앞에 한 대'), body(mails()[1] || { data: '\r\n\r\n' }).slice(0, 300));
    }

    /* ── 되지 않을 때: 인터넷이 끊김, 보냈는지 모름, 값을 모름, 금액이 어긋남, 새 글이 옴 ── */
    if (part('states')) {
      const on = {}, w = await morning([[{ ...SEOYEON, text: '당근 케이크 1개 12월 26일 오후 3시에 주문하고 싶어요. 가능할까요?' }, 10], [MINJUN, 6], [JIWOO, 3]], { server: { on, keepSent: false } });
      await hello(w); const c1 = await start(w);
      check('reply a cake that is not on the price list gets an honest answer, with a box for its price', c1.price === '' && c1.big === '보내기' && !c1.off && /당근 케이크/.test(c1.text) && /없습니다/.test(c1.text) && c1.yellow.length === 1, c1);
      await shots(w, 'price', [[1440, 940], [390, 844]], true);
      await type(w, '38000', { field: 'price' });
      const typed = await see(w);
      check('reply the price gets its comma and the quote becomes the one button', typed.price === '38,000' && typed.big === '견적 쓰기' && !typed.off && typed.yellow.length === 1, typed);
      await capture(w, 'reply-priced-1440');
      await press(w, BIG, 900);
      const filled = await at(w, v => v.big === '보내기' && !!v.quote);
      check('reply the quote is written from that price', /38,000원/.test(filled.quote) && /38,000원입니다/.test(filled.text) && filled.price === null, filled);
      // 글의 금액을 고치면 견적도 그 값으로 보낼지 한 번 묻는다. 큰 단추에 얼마인지 적혀 있다
      await type(w, filled.text.replace('38,000원', '35,000원'), { all: true });
      await send(w); await wait(600);
      const amt = await see(w);
      check('reply a changed amount is asked once, and the quote follows it', !amt.fail && amt.big === '35,000원으로 보내기' && /35,000원/.test(amt.quote) && /35,000원으로 견적도/.test(amt.note) && !amt.consent && mails().length === 0, amt);
      await shots(w, 'amount', [[1440, 940], [390, 844]]);
      // 때를 다르게 적으면 견적을 뺀 글이 먼저다
      await type(w, filled.text.replace('오후 3시', '오후 5시'), { all: true });
      await wait(700); await send(w); await wait(600);
      const day = await see(w);
      check('reply a changed time leaves the quote out', day.fail && day.big === '견적 없이 글만 보내기' && /날짜나 시각이 견적/.test(day.note) && mails().length === 0, day);
      await capture(w, 'reply-when-1440');
      check('reply the first letter can come back', await pressText(w, '처음 글로 되돌리기', 700), await see(w));
      const plain = await at(w, v => !v.off && v.text === filled.text, { timeout: 30000 });
      check('reply the first letter came back', plain.text === filled.text && plain.big === '보내기', plain);
      // 인터넷이 끊긴 채 보내면, 까닭과 함께 카드가 돌아온다
      on.greeting = 'drop';
      await send(w);
      const c2 = await next(w);
      check('reply the next guest while the first is on its way', c2.who.startsWith('이민준님'), c2);
      const lost = await at(w, v => /인터넷|닿지|연결|끊겨/.test(v.toast), { timeout: 90000, every: 200, hold: 0 });
      const all = (await host.app.replies()).map(c => [c.reply.to?.name, c.reply.state, c.reply.reason?.name]);
      check('reply a letter that could not leave is said out loud, and the card being read stays', all.some(([n, s]) => n === '김서연' && s === 'failed') && lost.who.startsWith('이민준님') && !lost.fail, { all, lost });
      await capture(w, 'reply-back-1440');
      const failed = await guest(w, '김서연');
      check('reply the card explains it and offers to send again', failed.who.startsWith('김서연님') && failed.fail && failed.big === '다시 보내기', failed);
      await shots(w, 'failed', [[1440, 940], [390, 844]], true);
      // 서버가 다 받고 끊었다: 보냈는지 모른다
      delete on.greeting; on.content = 'drop';
      await send(w);
      const unsure = await poll(async () => (await host.app.replies()).map(c => [c.reply.to?.name, c.reply.state]), v => v.some(([n, s]) => n === '김서연' && s === 'unknown'), { timeout: 60000, every: 300 });
      await next(w); await wait(800);
      const q = await guest(w, '김서연');
      check('reply when it cannot tell, it asks and never sends again by itself', unsure.some(([n, s]) => n === '김서연' && s === 'unknown') && q.big === '보낸메일함 열기' && q.fail && q.lock && !q.btns.includes('다시 보내기') && !q.btns.includes('보내기'), { unsure, q });
      await shots(w, 'unknown', [[1440, 940], [390, 844]]);
      const took = host.mail.smtp.took.length;
      check('reply the owner can say it left', await pressText(w, '갔어요', 900), await see(w));
      delete on.content;
      // 적는 사이 손님의 새 글이 온다
      const m = await at(w, v => v.who.startsWith('이민준님'), { timeout: 16000 });
      await type(w, '\n그날은 쉬는 날이라 월요일은 어떠세요?');
      host.mail.arrive({ ...MINJUN, subject: 'Re: 일요일 주문', text: '아, 월요일 오후 2시로 바꿀게요!', id: '<q2b@example.com>', refs: ['<q2@example.com>'] }, host.clock.at);
      await host.app.estimate.open(); await host.app.scan();
      const late = await at(w, v => !!v.late, { timeout: 20000 });
      check('reply a new letter that came while typing is said out loud and the typed words stay', /새 글/.test(late.late) && /월요일은 어떠세요/.test(late.text) && late.said.some(t => /바꿀게요/.test(t)) && late.big === '새 글 보고 고치기', { m: m.who, late });
      await shots(w, 'late', [[1440, 940], [390, 844]]);
      check('reply nothing was sent twice', host.mail.smtp.took.length === took, sentTo());
    }

    /* ── 먼저 읽어 두기: 「오늘」에서 켜고 견적 비서에서 메일함을 이으면, 창을 닫아도 답장 카드가 선다 ── */
    /* 견적 비서 창 */
      const pane = () => host.app.panel(), pj = code => pane().webContents.executeJavaScript(code);
      const face = () => pj(`(()=>{const t=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim(),vis=n=>n.getClientRects().length>0,box=document.querySelector('input[name=watch]');
        return {tab:t(document.querySelector('[role=tab][aria-selected=true],.tab.on')),title:[...document.querySelectorAll('h1,h2,.d-t,.t-h')].filter(vis).map(t),buttons:[...document.querySelectorAll('button')].filter(vis).map(t).filter(Boolean),
          fields:[...document.querySelectorAll('input:not([type=checkbox])')].filter(vis).map(n=>[n.type,n.name||n.id,n.type==='password'?n.value.length:n.value]),watch:box&&vis(box)?box.checked:null,text:(document.body.innerText||'').replace(/\\s+/g,' ').trim().slice(0,1600),over:document.documentElement.scrollWidth-innerWidth};})()`).catch(() => ({ title: [], buttons: [], fields: [], watch: null, text: '' }));
      const paneAt = (ok, o) => poll(face, ok, { timeout: 12000, every: 100, hold: 120, ...o });
      const tap = async name => { const hit = await pj(`(()=>{const b=[...document.querySelectorAll('button')].find(n=>n.getClientRects().length&&!n.disabled&&n.textContent.replace(/\\s+/g,' ').trim()===${JSON.stringify(name)});b?.click();return !!b;})()`); await wait(350); return hit; };
      // 칸이 잠겨 있거나 없으면 넣지 않는다. 초점 없는 창에 insertText를 부르면 답이 오지 않는다
      const write = async (sel, text) => {
        const ok = await poll(() => pj(`(()=>{const n=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.getClientRects().length&&!x.disabled);n?.focus();n?.select?.();return !!n&&document.activeElement===n;})()`), v => v === true, { timeout: 5000, every: 100, hold: 0 });
        if (ok) { await pane().webContents.insertText(text); await wait(120); } else check(`reply the field ${sel} can be typed into`, false, await face());
        return ok;
      };
      let shot = 60, dir = '';
      const shoot = async (name, sizes = [[1080, 800], [390, 844]]) => {
        for (const [W, Hh] of sizes) {
          pane().setContentSize(W, Hh); await wait(500);
          await pane().webContents.capturePage(undefined, { stayHidden: true, stayAwake: true }); await wait(200);
          // 떠오르는 움직임이 멎은 뒤에 찍는다. 이 PC가 바쁘면 흐린 채로 찍힌다
          await pj(`Promise.race([Promise.allSettled(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished)),new Promise(ok=>setTimeout(ok,3000))]).then(()=>true)`);
          fs.writeFileSync(path.join(dir, `${++shot}-estimate-${name}-${W}.png`), (await pane().webContents.capturePage(undefined, { stayHidden: true, stayAwake: true })).toPNG());
          const v = await face();
          check(`reply estimate ${name} fits at ${W}`, v.over <= 0, v);
        }
        pane().setContentSize(...sizes[0]); await wait(300);
      };
      const card = async (w, title) => { let v = await see(w); for (let i = 0; i < 9 && v.title !== title; i++) { await press(w, `${TL} [data-dk="next"]`, 300, 200); v = await see(w); } return v; };

    if (part('watch')) {
      const TITLE = '메일 문의 먼저 읽어 두기';
      // 1. 메일함을 아직 잇지 않은 가게
      let w = await morning([[SEOYEON, 10], [JIWOO, 3]], { mail: true, ready: async s => { const a = s.launch(); await a.folder(); a.kill(); } });
      await hello(w); dir = path.dirname(await capture(w, 'reply-watch-hello-1440')); await start(w);
      const c = await card(w, TITLE);
      check('reply a shop with no mailbox yet is offered to have its letters read first', c.title === TITLE && c.big === '켜 두기' && c.yellow.length === 1, c);
      await shots(w, 'watch-card', [[1440, 940], [390, 844]], true);
      await press(w, BIG);
      const told = await at(w, v => /견적 비서에서 메일함을 이으면/.test(v.note + v.fail + v.toast), { timeout: 6000 });
      check('reply with nothing to read yet it opens the place to link a mailbox and says so', /견적 비서에서 메일함을 이으면 바로 읽기 시작합니다/.test(told.note + told.toast) && told.title === TITLE && !!pane(), told);
      const p0 = await paneAt(v => v.buttons.length > 0);
      await shoot('first');
      if (p0.buttons.includes('메일함 연결하기')) await tap('메일함 연결하기');
      const p1 = await paneAt(v => v.buttons.length > 0 && v.text !== p0.text);
      await shoot('choose');
      const naver = p1.buttons.find(b => /네이버/.test(b));
      if (naver) await tap(naver);
      const p2 = await paneAt(v => v.fields.some(f => f[0] === 'password'));
      check('reply the link form carries the switch and it is on for the first mailbox', p2.watch === true && /먼저 읽/.test(p2.text), p2);
      await write('input[type=email],input[name=address],input[type=text]', ADDRESS); await write('input[type=password]', PASSWORD);
      await shoot('form');
      const linked = await tap('네이버 메일함 연결');
      const p3 = await paneAt(v => /연결했습니다|solio\.sample/.test(v.text) && !v.fields.some(f => f[0] === 'password' && f[2] > 0), { timeout: 15000 });
      check('reply linking from the form works', linked && /solio\.sample@naver\.com/.test(p3.text), p3);
      await wait(1500); await shoot('linked');
      // 읽은 문의를 고르고 「오늘에서 보내기」를 누르면 이 창이 닫히고 그 답장이 펼쳐진다
      const rows = await pj(`(()=>{const b=[...document.querySelectorAll('.t-row')].find(n=>n.getClientRects().length&&/케이크 문의/.test(n.textContent));b?.click();return !!b;})()`); await wait(400);
      const p4 = await face();
      check('reply the estimate window sends the owner to Today for the answer', rows && p4.buttons.includes('오늘에서 보내기') && /「오늘」에서 읽어 보고 보냅니다/.test(p4.text) && !/메일함에서 직접/.test(p4.text), p4);
      await tap('오늘에서 보내기');
      // 켜졌으므로 켜기 카드는 끝난 것이 되고, 읽은 문의의 답장이 선다
      const on = await at(w, v => v.deck === 'card' && v.who.startsWith('김서연님'), { timeout: 20000 });
      check('reply once linked the card is done and the letters come with their answers', on.title !== TITLE && on.who.startsWith('김서연님') && /45,000원/.test(on.quote), on);
      check('reply the estimate window is closed and the shop keeps reading', !host.app.panel() || host.app.panel().isDestroyed(), {});
      await capture(w, 'reply-watch-on-1440');
      w.win.destroy(); host.app.kill();

      // 2. 메일함은 이었지만 꺼 둔 가게. 창 없이 누른 자리에서 켜진다
      w = await morning([[SEOYEON, 10]], { mail: true, ready: async s => { const a = await s.connected([], false); await a.folder(); a.closeWindow(); a.kill(); } });
      await hello(w); await start(w); await card(w, TITLE);
      await press(w, BIG, 0);
      const cheer = await at(w, v => v.deck === 'cheer' || /켜 두었습니다/.test(v.toast), { hold: 0, timeout: 8000 });
      check('reply with a mailbox already linked one press turns it on', /켜 두었습니다/.test(cheer.toast) && !pane(), cheer);
      await capture(w, 'reply-watch-cheer-1440');
      const came = await at(w, v => v.deck === 'card' && v.who.startsWith('김서연님'), { timeout: 20000 });
      check('reply the letter that was waiting comes by itself', came.who.startsWith('김서연님') && came.big === '보내기', came);
      w.win.destroy(); host.app.kill();

      // 3. 밤사이 비밀번호가 바뀌어 두 번 거절된 메일함
      w = await morning([[SEOYEON, 10]], { mail: true, ready: async s => { await s.agree({ folder: true }); s.mail.model.password = 'changed-by-owner'; const a = s.launch(); await a.today(); for (let i = 0; i < 100 && (await a.estimate.opsSnapshot())?.data.boxes[0].phase !== 'partial'; i++) await wait(30); a.kill(); } });
      await hello(w); await start(w);
      const cut = await at(w, v => v.title === '메일함 다시 잇기', { timeout: 15000 });
      check('reply a mailbox that refuses its password asks to be linked again', cut.title === '메일함 다시 잇기' && cut.big === '다시 잇기' && cut.yellow.length === 1, cut);
      await shots(w, 'lost', [[1440, 940], [390, 844]], true);
      await press(w, BIG);
      const q0 = await paneAt(v => /연결 끊김/.test(v.text), { timeout: 15000 });
      check('reply the estimate window opens on that mailbox', /연결 끊김/.test(q0.text) && q0.buttons.includes('다시 잇기'), q0);
      await shoot('cut');
      await tap('다시 잇기');
      const q1 = await paneAt(v => v.fields.some(f => f[0] === 'password'));
      check('reply linking again keeps the address and asks only for the password', q1.fields.some(f => f[2] === ADDRESS) && q1.fields.some(f => f[0] === 'password' && f[2] === 0) && q1.watch === true, q1);
      await shoot('again');
      host.mail.model.password = PASSWORD;
      check('reply the form says it is linking the same mailbox again', /메일함을 다시 잇습니다/.test(q1.title.join()) && !q1.buttons.some(b => /Gmail/.test(b)) && q1.buttons.includes('다시 잇기'), q1);
      await write('input[type=password]', PASSWORD); await tap('다시 잇기');
      await paneAt(v => !/연결 끊김/.test(v.text) && !v.fields.some(f => f[0] === 'password' && f[2] > 0), { timeout: 15000 });
      host.app.closeWindow();
      const back = await at(w, v => v.deck === 'card' && v.who.startsWith('김서연님'), { timeout: 20000 });
      check('reply once linked again the letters come', back.who.startsWith('김서연님'), back);
      w.win.destroy(); host.app.kill();
    }

    /* ── 값을 그때그때 정하는 일: 견적 비서에서 셈한 견적이 그대로 「오늘」의 답장이 되어 나간다 ── */
    if (part('price')) {
      const HAN = { from: 'han@example.com', name: '한지민', subject: '메뉴판 디자인', text: '안녕하세요. 카페 메뉴판 디자인 1건 견적 부탁드립니다. 1월 8일까지 받고 싶어요.', id: '<d1@example.com>' };
      const w = await morning([[HAN, 8], [{ ...JIWOO, text: '안녕하세요. 명함 디자인도 하시나요?', subject: '명함' }, 2]], { mail: true, shop: { identity: { brandName: '노을 디자인', industry: '디자인' }, essence: { products: '', pricing: '' } } });
      await hello(w); await start(w);
      const v0 = await guest(w, '한지민');
      check('reply work priced by hand comes with a letter but no price', v0.who.startsWith('한지민님') && !/\d원/.test(v0.text || ''), v0);
      await capture(w, 'reply-price-before-1440');
      await host.app.estimate.open(); dir = path.dirname(await capture(w, 'reply-price-open-1440')); shot = 80;
      await paneAt(v => v.buttons.includes('오늘에서 보내기'), { timeout: 15000 });
      await pj(`(()=>{[...document.querySelectorAll('.t-row')].find(n=>n.getClientRects().length&&/메뉴판/.test(n.textContent))?.click();return true;})()`); await wait(400);
      await shoot('mail');
      await tap('견적 작성');
      for (const [name, value] of Object.entries({ title: '메뉴판', scope: '카페 메뉴판 디자인', quantity: '1', buildMinutes: '180', revisionMinutes: '60', hourlyRate: '40000', directCost: '0', subcontractCost: '0', allocation: '0', terms: '수정 2회 포함' })) await write(`[name="${name}"]:not([type=hidden])`, value);
      // 적기만 하고 메일로 돌아가 「오늘에서 보내기」를 누르면 견적부터 저장하게 한다
      await pj(`(()=>{[...document.querySelectorAll('button')].find(n=>/^답장할 메일/.test(n.textContent.trim())&&n.getClientRects().length)?.click();return true;})()`); await wait(300);
      await tap('오늘에서 보내기');
      const f1 = await paneAt(v => /먼저 저장해 주세요/.test(v.text));
      check('reply an estimate that was typed but not saved is saved first', /적으신 견적을 먼저 저장해 주세요/.test(f1.text) && f1.buttons.includes('견적 초안 저장') && !!pane(), f1);
      await shoot('unsaved');
      await tap('견적 초안 저장');
      const f2 = await paneAt(v => /「오늘」의 답장에도 넣어 두었습니다/.test(v.text) && v.buttons.includes('오늘에서 보내기'));
      check('reply a saved estimate says it is in the answer', /160,000원/.test(f2.text) && f2.buttons.includes('오늘에서 보내기'), f2);
      await shoot('saved');
      await tap('오늘에서 보내기');
      const v1 = await at(w, v => v.who.startsWith('한지민님') && /160,000원/.test(v.text || ''), { timeout: 15000 });
      check('reply the estimate is the answer in Today, as it was saved', /160,000원/.test(v1.text || '') && v1.big === '보내기' && (!pane() || pane().isDestroyed()), v1);
      await shots(w, 'price-after', [[1440, 940], [390, 844]], true);
      const n = host.mail.smtp.mails.length;
      await press(w, BIG, 0);
      if ((await at(w, v => v.big !== '보내기' || v.deck === 'cheer', { timeout: 3000, hold: 0 })).big === '이 주소로 보내기') { await wait(700); await press(w, OK, 0); }
      const went = await poll(async () => host.mail.smtp.mails.slice(n).map(m => [m.to[0], body(m)]), v => v.length > 0, { timeout: 25000, every: 200, hold: 0 });
      check('reply the estimate goes out as one letter with no link', went.length === 1 && went[0][0] === 'han@example.com' && /160,000원/.test(went[0][1]) && !/confirm/.test(went[0][1]), went);
    }

    /* ── 창의 크기마다: 한 장씩 보기와 목록 보기 ── */
    if (part('sizes')) {
      const long = '안녕하세요, 인스타그램에서 보고 연락드려요.\n어머니 환갑이라 가족들이 모이는데 케이크가 정말 예뻐서 꼭 주문하고 싶었어요.\n12월 26일 오후 3시에 딸기 케이크 1호 하나 찾으러 가려고 합니다.\n글씨로 「엄마 사랑해요」라고 적어 주실 수 있나요?\n초는 몇 개까지 주시는지도 궁금해요.\n가게 앞에 차를 잠깐 세워도 되는지도 알려 주세요.\n감사합니다!';
      const w = await morning([[{ ...SEOYEON, text: long }, 10], [MINJUN, 7.5], [JIWOO, 3]]);
      await hello(w); const c1 = await start(w);
      check('reply a letter with something left to answer asks for that first', c1.big === '답 더 적기' && c1.open.length > 0, c1);
      const SIZES = [[1440, 940], [960, 680], [911, 485], [768, 544], [640, 453], [390, 844]];
      await shots(w, 'deck', SIZES, true);
      // 답할 것이 없는 문의는 낮은 창에서도 답장의 첫 줄이 보내기 위로 보인다
      const plain = await guest(w, '이민준');
      check('reply the next guest can be opened from the card', plain.who.startsWith('이민준님') && plain.big === '보내기', plain);
      for (const [W, Hh] of SIZES) {
        w.win.setContentSize(W, Hh); await wait(450); await settle(w);
        await w.js(`(()=>{document.querySelector(${JSON.stringify(TL + ' .tl-detail')}).scrollTop=0;return true;})()`); await wait(120);
        const g = await see(w);
        check(`reply the first line of the answer shows above the button at ${W}`, !!g.box && !!g.bar && g.box.top + 36 <= g.bar.top, { box: g.box, bar: g.bar });
        await capture(w, `reply-plain-${W}`);
      }
      w.win.setContentSize(1440, 940); await wait(400); await guest(w, '김서연');
      await w.js(`(()=>{const b=[...document.querySelectorAll('#portal-entry .td-seg button')].find(n=>/목록/.test(n.textContent)&&n.getClientRects().length);b?.click();return !!b;})()`);
      const l = await at(w, v => v.look === 'list');
      check('reply the list look carries the same letter and its button is in sight', l.look === 'list' && l.who.startsWith('김서연님') && l.asks.length === 2 && l.text !== null && l.big === '답 더 적기' && l.bar?.bottom <= l.H - 40, l);
      await shots(w, 'list', SIZES, true);
      // 좁은 창의 목록에서는 줄을 눌러 자세히를 편다
      for (const [W, Hh] of SIZES.slice(3)) {
        w.win.setContentSize(W, Hh); await wait(450); await settle(w);
        await press(w, `${TL} [data-c="row:queue:replies"]`, 600);
        const g = await see(w);
        check(`reply the opened letter has its button in sight at ${W}`, g.text !== null && g.bar?.bottom <= g.H + 1, g);
        await capture(w, `reply-open-${W}`);
        await press(w, `${TL} .tl-back`, 400);
      }
    }
    /* ── 카톡의 손님 글: 한 번 붙여 넣어 보고, 켜 두고, 그 뒤로는 복사만 하면 답장이 써 있다 ── */
    if (part('copy')) {
      const TK = `${HOST} .tk`, GO = `${TK} .dk-bar .btn.big`, SIZES = [[1440, 940], [960, 680], [640, 453], [390, 844]];
      const TALK = '[김서연] [오전 8:12] 안녕하세요 사장님\n[김서연] [오전 8:12] 토요일 오후 3시에 딸기 케이크 1호 하나 될까요?', PRICE = '초코 케이크 얼마예요?';
      const LONG = '안녕하세요, 인스타그램에서 보고 연락드려요.\n어머니 환갑이라 가족들이 모이는데 케이크가 정말 예뻐서 꼭 주문하고 싶었어요.\n26일 오후 4시에 딸기 케이크 2호 하나 찾으러 가려고 합니다.\n글씨로 「엄마 사랑해요」라고 넣어 주실 수 있나요?\n초도 같이 챙겨 주시면 감사하겠습니다. 근처에 주차할 곳이 있나요?';
      const w = await morning([]);
      const card = () => w.js(`(()=>{
        const q=s=>document.querySelector(s),t=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim(),vis=n=>!!n&&!n.closest('[hidden],[inert]')&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden',tl=q(${JSON.stringify(TL)}),k=q(${JSON.stringify(TK)});
        const all=s=>[...(k?.querySelectorAll(s)||[])].filter(vis),one=s=>t(all(s)[0]),bar=all('.dk-bar')[0]?.getBoundingClientRect(),d=all('.d-draft')[0]?.getBoundingClientRect(),said=all('.d-quote')[0];
        return {on:vis(k),deck:tl?.dataset.deck||'',l1:t([...tl.querySelectorAll('.td-l1')].filter(vis)[0]),l2:t([...tl.querySelectorAll('.td-l2')].filter(vis)[0]),go:t([...tl.querySelectorAll('.td-go')].filter(vis)[0]),end:[...tl.querySelectorAll('.td-end button')].filter(vis).map(t),
          title:one('.d-h'),said:all('.d-quote p').map(t),cut:said?said.scrollWidth-said.clientWidth:0,quote:one('.r-quote'),open:all('.r-open li').map(t),why:all('.r-why li').map(t),draft:one('.d-draft'),wait:one('.tk-wait'),notes:all('.d-note').map(t),links:all('.tk-link').map(t),
          big:one('.dk-bar .btn.big'),off:all('.dk-bar .btn.big')[0]?.getAttribute('aria-disabled')==='true',rest:all('.tk-rest button').map(t),focus:document.activeElement?.dataset?.ask||document.activeElement?.dataset?.af||'',
          toast:t([...tl.querySelectorAll('.tl-toast')].filter(vis)[0]),card:t([...tl.querySelectorAll('.tl-detail:not(.tk) .d-h')].filter(vis)[0]),copied:window.__copied.length,last:window.__copied.at(-1)||'',mins:window.__orbFixture.calls().filter(c=>c==='window:minimize').length,
          bar:bar?{top:Math.round(bar.top),bottom:Math.round(bar.bottom)}:null,box:d?{top:Math.round(d.top),bottom:Math.round(d.bottom)}:null,H:innerHeight};
      })()`);
      const tk = (ok, o) => poll(card, ok, { timeout: 15000, every: 80, hold: 60, ...o });
      /* 글을 복사하고 솔리오를 앞으로 꺼낸다 */
      const bring = async text => { if (text !== undefined) host.app.state.clip.text = text; host.app.front(); await w.js('(()=>{const f=window.__orbFixture;f.windowState({focused:false});f.windowState({focused:true});return true;})()'); };
      const rest = async name => { const ok = await w.js(`(()=>{document.querySelectorAll('[data-qa-hit]').forEach(n=>n.removeAttribute('data-qa-hit'));const b=[...document.querySelectorAll(${JSON.stringify(TK + ' .tk-rest button, ' + TK + ' .tk-link')})].find(n=>n.textContent.trim()===${JSON.stringify(name)}&&n.getClientRects().length);b?.setAttribute('data-qa-hit','');return !!b;})()`); return ok && press(w, '[data-qa-hit]', 300); };
      const reads = () => host.app.state.clip.reads;

      // 처음에는 꺼져 있다. 앞으로 꺼내도 클립보드를 보지 않는다
      const h0 = await tk(v => v.deck === 'day' && v.end.length > 0, { timeout: 40000 });
      await bring(TALK); await wait(900);
      check('copy it is off at first and nothing is read', reads() === 0 && h0.end[0] === '받은 문의로 답장 만들기' && !(await card()).on, { h0, reads: reads() });
      // 첫 문의는 손으로 붙여 넣는다
      await pressText(w, '받은 문의로 답장 만들기', 500, `${TL} .td-end`);
      const p0 = await tk(v => v.on && /붙여 넣어/.test(v.title));
      check('copy the first letter is pasted by hand', p0.links.includes('복사한 글 알아서 넣기') && p0.off, p0);
      await shots(w, 'copy-paste', [[1440, 940], [390, 844]]);
      await w.js(`(()=>{const a=document.querySelector(${JSON.stringify(TK + ' textarea')});a.value=${JSON.stringify(PRICE)};a.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
      await press(w, GO, 200);
      const p1 = await tk(v => v.draft && /42,000원/.test(v.draft));
      check('copy a pasted letter comes back with the answer written', p1.title === '답장을 써 두었습니다' && p1.l2 === '답장을 써 두었습니다.' && p1.big === '복사하고 대화창으로' && p1.said.join() === PRICE, p1);
      await capture(w, 'reply-copy-typed-1440');
      await press(w, GO, 300);
      const p2 = await tk(v => v.copied === 1 && v.big === '보냈어요');
      check('copy one press copies the answer and puts the chat window in front', p2.copied === 1 && p2.mins === 1 && /42,000원/.test(p2.last), p2);
      await capture(w, 'reply-copy-left-1440');
      await press(w, GO, 300);
      const c0 = await tk(v => v.deck === 'cheer', { hold: 0 });
      check('copy saying it was sent counts as one done', c0.deck === 'cheer', c0);
      // 손으로 넣어 보신 뒤에 켜 두시라고 한 번 권한다
      const s0 = await tk(v => v.deck === 'card' && v.card === '복사한 글 알아서 넣기', { timeout: 20000 });
      check('copy after the first one it offers to do the pasting', s0.card === '복사한 글 알아서 넣기', s0);
      await shots(w, 'copy-offer', [[1440, 940], [390, 844]]);
      host.app.state.clip.text = '';
      await press(w, BIG, 300);
      const s1 = await tk(v => /켰습니다/.test(v.toast), { timeout: 8000, hold: 0 });
      check('copy it says it is on', /이제 손님 글을 복사하고/.test(s1.toast), s1);

      // 켠 뒤로는 복사하고 앞으로 꺼내기만 한다
      await tk(v => v.deck !== 'cheer', { timeout: 20000 });
      const n0 = reads();
      await bring('회의록 정리해서 금요일까지 보내 줘'); await wait(1200);
      check('copy something that is not a customer is dropped', reads() === n0 + 1 && !(await card()).on, await card());
      await bring(TALK);
      const a0 = await tk(v => v.on && /45,000원/.test(v.draft));
      check('copy the card is already filled in with the answer and the quote', a0.on && a0.title === '답장과 견적이 나왔습니다' && a0.said.join('|') === '안녕하세요 사장님|토요일 오후 3시에 딸기 케이크 1호 하나 될까요?' && /12월 26일 토요일 오후 3시/.test(a0.quote) && /45,000원/.test(a0.quote) && a0.big === '복사하고 대화창으로' && a0.rest.includes('비우기') && a0.focus === 'copy', a0);
      await shots(w, 'copy-caught', SIZES, true);
      const fit = async (W, Hh) => { w.win.setContentSize(W, Hh); await poll(() => w.js('innerWidth+"x"+innerHeight'), v => v === W + 'x' + Hh, { timeout: 8000 }); await wait(300); await settle(w); };
      for (const [W, Hh] of SIZES) {
        await fit(W, Hh);
        await w.js(`(()=>{document.querySelector(${JSON.stringify(TK)}).scrollTop=0;return true;})()`); await wait(120);
        const g = await card();
        check(`copy the first line of the answer shows above the button at ${W}`, !!g.box && !!g.bar && g.box.top + 36 <= g.bar.top && g.bar.bottom <= g.H + 1 && g.cut <= 0, { box: g.box, bar: g.bar, cut: g.cut, H: g.H });
      }
      await fit(1440, 940);
      // 마치기 전에 하나를 더 복사해 오면 쥐고 있다가 이어서 연다
      await bring(LONG);
      const a1 = await tk(v => /하나 더 있습니다/.test(v.wait));
      check('copy a second one waits its turn', /이것을 마치시면 이어서/.test(a1.wait) && /45,000원/.test(a1.draft), a1);
      await shots(w, 'copy-wait', [[1440, 940], [390, 844]]);
      await press(w, GO, 300);
      const a2 = await tk(v => v.big === '보냈어요' && v.copied === 2);
      check('copy the quote goes with the link and the window steps back', /confirm\/#/.test(a2.last) && a2.mins === 2 && a2.rest.join() === '다시 복사,나중에 보내기', a2);
      // 붙여 넣고 돌아왔다. 앱이 복사해 드린 글은 받은 문의가 아니다
      await bring(a2.last); await wait(900);
      check('copy our own answer does not come back as a letter', /하나 더/.test((await card()).wait), await card());
      await shots(w, 'copy-sent', [[1440, 940], [390, 844]]);
      await press(w, GO, 300);
      const a3 = await tk(v => v.on && /55,000원/.test(v.draft), { timeout: 25000 });
      check('copy the next one opens by itself', a3.said.length === 5 && a3.big === '복사하고 대화창으로' && a3.wait === '', a3);
      await shots(w, 'copy-long', SIZES, true);
      const rows = (await host.app.orders()).map(r => [r.item, r.step]);
      check('copy the shop book has the one that was sent', rows.length === 1 && rows[0][1] === 'wait', rows);
      await rest('비우기');
      const a4 = await tk(v => /비웠습니다/.test(v.toast), { timeout: 8000, hold: 0 });
      check('copy an unwanted one is emptied and says where to turn it off', !a4.on && /설정에서 끌 수 있습니다/.test(a4.toast), a4);

      // 사무실을 보고 계셔도 오늘로 모셔 와서 연다
      await press(w, '#portal-entry .places [data-orb-arg="more"]', 700, 0);
      await bring('초코 케이크 1호 두 개 26일 오후 5시에 되나요?');
      const a5 = await tk(v => v.on && /84,000원/.test(v.draft), { timeout: 20000 });
      check('copy it opens in Today even from the office', a5.on && /84,000원/.test(a5.quote), a5);
      await wait(700); await capture(w, 'reply-copy-office-1440');
      await rest('비우기');

      // 설정에서 끈다. 줄 하나에 켜짐과 꺼짐이 있다
      await tk(v => v.deck !== 'cheer' && !v.on, { timeout: 20000 });
      await press(w, '#portal-entry .places [data-orb-arg="more"]', 700, 0);
      const TOOLS = '#portal-entry [data-room="solio-more"] .of-tools';
      if (await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(TOOLS)});return !!b&&!b.closest('[hidden]')&&b.getClientRects().length>0&&b.getAttribute('aria-expanded')!=='true';})()`)) await press(w, TOOLS, 500, 0);
      await press(w, '#portal-entry [data-room="solio-more"] [data-orb-arg="settings"]', 700, 0);
      const ROW = '#portal-entry [data-room=settings] button.row[data-key="copy-ask"]';
      const r0 = await poll(() => w.js(`document.querySelector(${JSON.stringify(ROW)})?.textContent||''`), v => !!v, { timeout: 8000 });
      await press(w, ROW, 500, 0);
      check('copy the settings room has the switch', /복사한 글 알아서 넣기/.test(r0) && /켜짐/.test(r0), r0);
      for (const [W, Hh] of [[1440, 940], [390, 844]]) { await fit(W, Hh); await w.js(`(()=>{document.querySelector(${JSON.stringify(ROW)}).scrollIntoView({block:'center'});return true;})()`); await wait(250); await capture(w, `reply-copy-settings-${W}`); }
    }
    check('reply nothing failed in the console and nothing went outside', consoleErrors.length === errs0 && blockedRequests.length === blocked0, { errors: consoleErrors.slice(errs0, errs0 + 5), blocked: blockedRequests.slice(blocked0, blocked0 + 5) });
  } finally {
    ipcMain.removeHandler('orb-qa-work');
    for (const w of wins) if (!w.win.isDestroyed()) w.win.destroy();
    for (const fn of after) await fn();
  }
};
