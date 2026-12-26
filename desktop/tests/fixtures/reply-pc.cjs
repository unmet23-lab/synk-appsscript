'use strict';
// 앱 한 대의 본체. 견적 비서 창, 메일 금고, 업무 창구, 가게 장부, 답장 책상은 앱이 쓰는 것 그대로이고, 메일 서버(fake-mail.cjs)와 가게와 손님만 지어낸 것이다. 진짜 서버에 접속하지 않는다.
// 시험(solio-reply-desk.test.cjs)과 화면 확인(tools/solio-reply-face-qa.cjs)이 같은 본체를 쓴다.
const assert = require('node:assert/strict'), { EventEmitter } = require('node:events');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const naver = require('../../src/estimate-naver.cjs');
const { deliver } = require('../../src/estimate-smtp.cjs');
const { createEstimateService } = require('../../src/estimate-service.cjs');
const { createEstimateWindow } = require('../../src/estimate-window.cjs');
const { createOps } = require('../../src/solio-ops-host.cjs');
const { createCopyCatch } = require('../../src/solio-copy-catch.cjs');
const { ADDRESS, PASSWORD, fakeNaver } = require('./fake-mail.cjs');

const NINE = Date.UTC(2026, 11, 24, 0, 0), MINUTE = 60000; // 2026-12-24 09:00(한국)
const safe = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s, 'utf8').reverse(), decryptString: b => Buffer.from(b).reverse().toString('utf8') };
const SHOP = { identity: { brandName: '몽글 케이크', industry: '케이크 공방' }, essence: { products: '딸기 케이크, 초코 케이크', pricing: '딸기 케이크 1호 45,000원; 딸기 케이크 2호 55,000원; 초코 케이크 1호 42,000원' } };
const HOURS = { open: '10:00', close: '19:00', closed: [0], holidays: [], leadHours: 24, dayLimit: 20 };
const SEOYEON = { from: 'seoyeon@example.com', name: '김서연', subject: '케이크 문의', text: '안녕하세요. 12월 26일 오후 3시에 딸기 케이크 1호 하나 찾으러 가고 싶은데 가능할까요?', id: '<q1@example.com>' };
const MINJUN = { from: 'minjun@example.com', name: '이민준', subject: '일요일 주문', text: '일요일 오후 2시에 초코 케이크 1호 하나 주문하고 싶은데 가능할까요?', id: '<q2@example.com>' };
const JIWOO = { from: 'jiwoo@example.com', name: '박지우', subject: '가격 문의', text: '딸기 케이크 가격이 어떻게 되나요?', id: '<q3@example.com>' };
const { setTimeout: later } = globalThis; // 시험이 시계를 멈춰도 기다리는 일은 실제 시간으로 한다
const wait = ms => new Promise(r => later(r, ms));
// 다른 일로 바쁜 PC에서는 30초로도 모자란 때가 있었다(2026-12-26). 그칠 때는 멈춰 둔 시험 시계가 아니라 실제 시간으로 잰다
const until = async (ok, what) => { const end = performance.now() + 120e3; do { if (await ok()) return; await wait(5); } while (performance.now() < end); assert.fail(what); };

/* 시험의 시계. 흐르는 시계는 마지막으로 맞춘 때부터 실제 속도로 간다 */
function clockOf(live) {
  let at = NINE - 12 * 3600000, set = Date.now();
  return { get at() { return live ? at + Date.now() - set : at; }, set at(v) { at = v; set = Date.now(); } };
}
/* 앱 하나. launch()를 다시 부르면 같은 PC에서 앱을 다시 켠 것이다. agree()는 메일함을 이으며 「먼저 읽어 두기」를 켠 PC로 만든다.
   누른 답장을 붙잡아 두는 시간은 시험이 쥔다. idle()을 부르면 그 시간이 지난 것으로 치고 끝까지 간다.
   live면 시계가 흐르고 붙잡는 시간도 앱 그대로다. onChanged(말, 카드)는 본체가 화면에 보내는 신호를, onShown(카드)는 견적 비서의 「오늘에서 보내기」를 받는다.
   electron({ open, handle, session })을 주면 견적 비서 창도 진짜로 뜬다 */
function pc(t, { server, shop = SHOP, hours = HOURS, live = false, onChanged = () => {}, onShown = () => {}, electron } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reply-desk-')), clock = clockOf(live), now = () => clock.at, mail = fakeNaver({ now, ...server }), apps = [];
  // 이 PC에 저장된 진짜 메일 연결 설정을 읽지 않는다
  const local = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = root;
  t.after(async () => {
    for (const app of apps) app.kill();
    if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local;
    await wait(20); fs.rmSync(root, { recursive: true, force: true });
  });
  function launch() {
    const before = mail.imap.connections, state = { owner: 'member-one-123', renewing: null, generation: 1, quitting: false, says: [], cards: [], notes: [], fresh: 0, opened: [], shown: [], folder: '', front: true, gate: null, clip: { text: '', marks: [], reads: 0 } }, handlers = new Map(), timers = new Set(), none = () => {};
    let panel = null;
    class BrowserWindow extends EventEmitter {
      webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler: none, getURL: () => '', send: none });
      async loadURL(url) { panel = this; this.webContents.mainFrame = { url }; }
      show() { this.hidden = false; } focus() {} hide() { this.hidden = true; } isVisible() { return !this.hidden; } isDestroyed() { return false; } destroy() { this.emit('closed'); } close() { this.destroy(); panel = null; }
    }
    const Shown = function (options) { return panel = electron.open(options); };
    const estimate = createEstimateWindow({ BrowserWindow: electron ? Shown : BrowserWindow, ipcMain: { handle: (name, run) => { handlers.set(name, run); electron?.handle(name, run); } },
      session: electron?.session || { fromPartition: () => ({ setPermissionRequestHandler: none, setPermissionCheckHandler: none, webRequest: { onBeforeRequest: none } }) },
      getParent: none, userData: root, safeStorage: safe, deviceEnabled: true,
      getBinding: () => (state.owner ? { owner: state.owner, generation: state.generation } : null), getRenewingBinding: () => ({ owner: state.renewing, generation: state.generation }), readPlan: async () => ({ ok: true, canon: shop }), readHours: async () => hours, notify: n => { state.notes.push(n.body); }, onToday: card => { state.shown.push(card); onShown(card); }, onOwnCopy: text => { void copies.own(text); }, onMail: () => { state.fresh++; onChanged(); },
      serviceFactory: o => createEstimateService({ ...o, now, readConfig: async () => ({}), smtp: x => deliver({ ...x, connect: mail.connectSmtp }),
        naver: { ...naver, verifyNaver: x => naver.verifyNaver({ ...x, connect: mail.imap.connect }), scanNaver: x => naver.scanNaver({ ...x, now, connect: mail.imap.connect }) } }) });
    // 복사해 두신 글은 지어낸 클립보드에서 읽는다. 이 PC의 클립보드는 보지 않는다
    const clip = state.clip, copies = createCopyCatch({ userData: () => root, focused: () => state.front, clipboard: { has: async f => clip.marks.some(m => f.includes(`"${m}"`)), readText: async () => { clip.reads++; return clip.text; } } });
    copies.member(state.owner);
    const ops = createOps({ copies, userData: root, getAuthState: () => ({ signedIn: !!state.owner, account: { synk_user_id: state.owner }, sessionGeneration: state.generation }), pick: async () => (state.folder ? { path: state.folder, online: false } : null), open: async () => '', now: () => new Date(clock.at),
      setWatch: estimate.setWatch, setupMail: install => (install ? estimate.install() : estimate.available()), readApp: async () => { await state.gate; return { plan: { ok: true, canon: shop }, estimate: await estimate.opsSnapshot(), hours }; },
      replies: { mail: estimate.reply, keep: estimate.keep, open: async url => { state.opened.push(url); }, changed: (say = '', id = '') => { state.says.push(say); if (say) state.cards.push(id); onChanged(say, id); }, quitting: () => state.quitting,
        ...(live ? {} : { later: (run, ms) => { const one = { run }; if (ms) timers.add(one); else setImmediate(run); return one; }, stop: one => timers.delete(one) }) } });
    const app = {
      state, estimate, ops,
      async today() { const r = await ops.snapshot(); assert.equal(r.ok, true, r.message); return r.data; },
      async replies() { return (await app.today()).cards.filter(c => c.reply); },
      async of(name) { const card = (await app.replies()).find(c => c.reply.to?.name === name); assert.ok(card, name + ' 님의 답장이 없다'); return card.reply; },
      press: (r, extra) => ops.run({ action: 'reply', op: 'send', mark: r.mark, text: r.text, first: true, ...extra }),
      tell: (op, more) => ops.run({ action: 'reply', op, ...more }),
      // 복사 받기를 켜고 끈다
      copying: (on = true) => ops.run({ action: 'copied', on }),
      // 솔리오를 앞으로 꺼냈다
      front() { copies.front(); },
      // 글을 복사하고 솔리오를 앞으로 꺼냈다
      copied: (text, seen = []) => { clip.text = text; app.front(); return ops.run({ action: 'copied', seen }); },
      // 메일함을 다 읽은 때와 겹치면 자료가 바뀐 것이다. 화면처럼 다시 읽고 다시 누른다
      async fresh(input) {
        let r;
        for (let i = 0; i < 4 && (!r || r.code === 'STALE'); i++) { const d = await app.today(); r = await ops.run({ ...input(d), revision: d.revision }); }
        return r;
      },
      // 가게 업무에서 적는 일
      async work(cmd, value) {
        const r = await app.fresh(d => ({ action: 'studio', payload: JSON.stringify({ cmd, value, shop: d.shop }) }));
        assert.equal(r.ok, true, r.message);
        return r;
      },
      // 업무 폴더를 새로 만든다
      async folder() {
        fs.mkdirSync(state.folder = path.join(root, '내 문서'), { recursive: true });
        const r = await app.fresh(() => ({ action: 'setup' }));
        assert.equal(r.ok, true, r.message);
      },
      async orders() { return (await app.work('open')).model.daily.ledger.rows; },
      // 붙잡아 둔 것의 때가 되었다
      due() { for (const one of [...timers]) { timers.delete(one); one.run(); } },
      idle: () => until(() => { app.due(); return !ops.replies.busy(); }, '답장이 끝나지 않는다'),
      held: () => timers.size,
      // 메일함에 새로 들어가 끝까지 읽고 연결을 닫을 때까지. 다 읽었다고 적은 뒤에도 닫는 사이에 온 훑기 부탁은 받지 않는다
      read: (from = before) => until(async () => { const d = mail.imap.connections > from && !mail.imap.open && (await estimate.opsSnapshot())?.data; return d && d.boxes?.length && d.boxes.every(b => b.phase === 'complete'); }, '훑기가 끝나지 않는다'),
      async morning() { await app.today(); await app.read(); },
      inWindow: (name, input) => handlers.get('synk:estimate-action')({ sender: panel.webContents, senderFrame: panel.webContents.mainFrame }, name, input),
      // 앞의 훑기가 막 끝나는 중이면 새로 시작하지 않으므로, 메일함에 새로 들어갈 때까지 다시 부른다
      scan: async () => { const from = mail.imap.connections; for (; mail.imap.connections === from; await wait(5)) await app.inWindow('scan', {}); await app.read(from); },
      closeWindow: () => { panel.destroy(); panel = null; },
      windowOpen: () => !!panel,
      panel: () => panel,
      connect: more => app.inWindow('connect', { provider: 'naver', address: ADDRESS, password: PASSWORD, ...more }),
      // 가게 업무의 카드에서 고르기 하나를 누른다
      choose: (id, choice) => app.fresh(() => ({ action: 'choose', id, choice })),
      login(owner) { state.owner = owner; state.generation++; copies.member(owner); ops.accountChanged(); estimate.sync(); },
      // 업무 자료를 살피는 일을 세워 둔다. 돌려준 것을 부르면 이어진다
      block() { let go; state.gate = new Promise(r => { go = r; }); return () => { state.gate = null; go(); }; },
      // 같은 계정의 토큰을 새로 받는 사이에는 회원이 잠깐 비어 보인다. 돌려준 것을 부르면 같은 회원이 돌아온다
      renew() { const { owner } = state; state.renewing = owner; state.owner = ''; return () => { state.owner = owner; state.renewing = null; ops.accountChanged(); estimate.sync(); }; },
      // 같은 계정의 토큰을 새로 받았다. seen이면 견적 비서가 그 틈의 로그아웃을 보았다
      refresh(seen = false) { if (seen) { const back = app.renew(); estimate.sync(); return back(); } ops.accountChanged(); estimate.sync(); },
      // 끄는 차례(main.cjs의 quitSteps): 붙잡고 있던 답장을 먼저 보내고 견적 비서를 닫는다
      async quit() { state.quitting = true; await ops.replies.flush(); app.kill(); },
      kill() { ops.close(); estimate.close(); },
    };
    apps.push(app);
    return app;
  }
  async function connected(mails = [], watch = false) {
    mails.forEach((m, i) => mail.arrive(m, clock.at - (mails.length - i) * MINUTE));
    const app = launch();
    assert.equal((await app.estimate.open()).ok, true);
    assert.equal((await app.connect({ watch })).ok, true);
    await app.read();
    return app;
  }
  async function agree({ folder = false } = {}) {
    const app = await connected([], true);
    if (folder) await app.folder();
    app.closeWindow(); app.kill();
  }
  return { root, clock, mail, launch, connected, agree };
}
const body = m => Buffer.from(m.data.split('\r\n\r\n').slice(1).join('\r\n\r\n'), 'base64').toString('utf8').replace(/\r\n/g, '\n');
const LINK = /\nhttps:\/\/synk\.im\/shift\/solio\/confirm\/#[\w-]+/;

module.exports = { pc, body, wait, until, NINE, MINUTE, SHOP, HOURS, SEOYEON, MINJUN, JIWOO, LINK };
