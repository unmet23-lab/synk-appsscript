'use strict';
// 솔리오 거래 장부를 실제 Electron 창에서 사람처럼 누르는 점검. orb-face-browser-qa.cjs의 하위 흐름이고 ORB_QA_ONLY=deal로만 돈다.
// 길: 내 가게 탭 → 「하는 일」의 적기(내 가게 정보 방) → 처음이면 결제 신청과 초기 사업 정보 → 유료 판의 거래 장부.
// 본체 쪽은 이 파일이 세운다. 임시 폴더에 실제 solio-canon.cjs와 solio-starter.cjs를 두고, 회사 서버 견본
// (docs/마케팅/온라인마케팅지도/engagement/company/solio-starter.test.mjs의 fixture를 첫 test 앞까지 잘라 os.tmpdir()에 둔 사본, 127.0.0.1)과 잇는다.
// 결제는 견본의 합성 PortOne 응답이 READY에서 PAID로 바뀌는 것으로 끝난다. 바깥 요청은 없고, 사업 정보와 문의 글은 모두 꾸민 것이다.
// 화면 다리는 --orb-qa-starter로 연 창의 orb-face-fixture.cjs가 이 본체로 보낸다. 본체는 실제 preload.cjs를 격리 문맥에 실어
// 그 solioStarter · solioCanon 거름을 거친 값만 서비스에 넘긴다(화면이 덧붙인 칸은 실제 앱처럼 떨어진다).
// PDF 저장과 열기 대화상자는 띄우지 않는다. 저장은 임시 폴더의 기본 이름으로 답하고(answerSave로 바꿀 수 있다), 연 적은 svc.dialogs에 남는다.
//   ORB_QA_ONLY=deal node desktop/tools/orb-face-browser-qa.cjs <결과 폴더>
// 결과: <결과 폴더>/orb-face-qa.json의 checks, 캡처 NN-main-deal-*.png, 기록 deal-record.json(보이는 data-journey 단추와 「새 건으로 돌아가기」가 손에 닿는지, 본체 호출)
// 이어 쓰기: makeDeal(h)가 돌려주는 enter · goDeal · fill · plan · save · look · record · shots로 새 점검을 이 파일의 dealFlow에 더한다
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm'), { pathToFileURL } = require('node:url');
const desktop = path.resolve(__dirname, '..'), repo = path.resolve(desktop, '..');
const PREFIX = 'synk-deal-qa-';
const ROOT = '#portal-entry [data-room=solio-design] #solio-starter';
const SHOP_WORK = '#portal-entry [data-room=solio-shop] [data-sec="work"] [data-sh^="field:"]';
const J = k => `${ROOT} [data-journey="${k}"]`;
const S = k => `${ROOT} [data-starter="${k}"]`;
const PAID = `${ROOT} [data-outcome="paid"]`;
// fill의 이름 → 칸. 유료 판의 견적 칸(단가는 data-job-unit, 단위는 paid-unit)과 거래 장부의 칸(input-*, fact-*)
const FIELDS = Object.freeze({
  product: `${PAID} [data-job-product]`, price: `${PAID} [data-job-unit]`, qty: `${PAID} [data-job-qty]`,
  unit: `${ROOT} [data-desk="paid-unit"]`, terms: `${ROOT} [data-desk="paid-terms"]`, inquiry: `${ROOT} [data-desk="paid-inquiry"]`,
  alias: J('input-alias'), code: J('input-code'), fee: J('input-fee'), discount: J('input-discount'), paid: J('input-paid'), due: J('input-due'),
});
// 꾸민 사업: 동네 가게에 홍보 영상을 만들어 주는 1인 영상 제작(편당 35만 원)
const BUSINESS = Object.freeze({ brand: '달빛 필름', industry: '영상 제작', product: '홍보 영상', price: '350000', target: '동네 가게 사장님' });
// 기회 판이 읽는 공고 목록 한 줄(꾸민 것). 공고 원본(notice source)은 읽지 못한 것으로 답한다
const NOTICE_ROW = '<tr><td>1</td><td>시장</td><td><a href= "/sii/siia/selectSIIA200Detail.do?cpage=1&amp;pblancId=PBLN_000000000000001">창업 모집</a></td><td>2026-12-01 ~ 2027-01-14</td><td>담당</td></tr>';
const CANON_METHODS = Object.freeze(['snapshot', 'noticeBoard', 'compareNotice', 'save', 'importBizplan', 'guideDraft', 'strengthen', 'revert', 'exportMarkdown', 'sendToBizplan']);
// main.cjs의 synk:solio-canon-act와 같은 거름(SOLIO_CANON_ACTIONS, SOLIO_CANON_MUTATING)
const CANON_ACTIONS = new Set(['noticeBoard', 'save', 'importBizplan', 'guideDraft', 'strengthen', 'revert', 'exportMarkdown', 'sendToBizplan', 'compareNotice']);
const CANON_MUTATING = new Set(['noticeBoard', 'save', 'importBizplan', 'guideDraft', 'strengthen', 'revert', 'sendToBizplan']);

/* 실제 preload.cjs를 격리 문맥에 싣고 그 다리를 돌려준다. 다리가 부르는 ipcRenderer.invoke는 routes로 간다.
   값은 JSON으로 문맥을 건넌다: 화면에서 온 값은 preload 문맥의 객체로, preload가 만든 값은 본체 문맥의 객체로(서비스의 꼴 검사가 본체의 Object.prototype을 본다) */
function preloadBridge(routes) {
  const file = path.join(desktop, 'src', 'preload.cjs'), exposed = {};
  const toMain = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const ipcRenderer = {
    invoke: async (channel, ...args) => { const r = routes[channel]; return r ? r(...args.map(toMain)) : { ok: false, code: 'QA_UNROUTED' }; },
    on() {}, removeListener() {}, send() {}, sendSync() { return null; },
  };
  const electron = { contextBridge: { exposeInMainWorld: (k, v) => { exposed[k] = v; } }, ipcRenderer, webUtils: { getPathForFile: () => '' } };
  const ctx = vm.createContext({
    require: n => { if (n === 'electron') return electron; throw new Error('QA_PRELOAD_REQUIRE ' + n); },
    process: { argv: [], platform: process.platform, env: {}, versions: { ...process.versions } },
    console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, URL, TextEncoder, TextDecoder, structuredClone, AbortController, AbortSignal,
  });
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  const parse = vm.runInContext('(s=>s===undefined?undefined:JSON.parse(s))', ctx);
  const bridge = exposed.synkDesktop;
  if (!bridge || typeof bridge.solioStarter?.run !== 'function' || typeof bridge.solioCanon?.snapshot !== 'function') throw new Error('QA_PRELOAD_BRIDGE');
  return { bridge, inside: v => parse(v === undefined ? undefined : JSON.stringify(v)) };
}

/* 본체 쪽: 회사 서버 견본, 실제 정본과 입문 서비스, 화면 다리(ipcMain 'orb-qa-starter'), PDF 대화상자 대역 */
async function startServices({ account, generation = 11 }) {
  const { ipcMain, BrowserWindow, dialog } = require('electron');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  const userData = path.join(tmp, 'user'), pdfDir = path.join(tmp, 'pdf');
  fs.mkdirSync(userData); fs.mkdirSync(pdfDir);
  const closers = [];
  const svc = { tmp, userData, pdfDir, opened: [], dialogs: [], log: [], errors: [], answerSave: null, dialogPatched: false };
  svc.stop = async () => {
    try { ipcMain.removeHandler('orb-qa-starter'); } catch { /* 없었다 */ }
    for (const c of closers.splice(0)) { try { await c(); } catch (e) { svc.errors.push('stop ' + String(e?.message || e).slice(0, 200)); } }
    if (path.dirname(path.resolve(tmp)) !== path.resolve(os.tmpdir()) || !path.basename(tmp).startsWith(PREFIX)) throw new Error('Unsafe temporary folder');
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  };
  try {
    // 회사 서버 견본: 시험 파일의 fixture 부분만 잘라 상대 가져오기를 절대 주소로 바꾼다(GPT 화면 시험과 같은 자르기)
    const bdir = path.join(repo, 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company');
    const src = fs.readFileSync(path.join(bdir, 'solio-starter.test.mjs'), 'utf8').replace(/\r/g, '');
    const cut = src.indexOf('\ntest(');
    if (cut < 0 || !src.slice(0, cut).includes('async function fixture(')) throw new Error('QA_COMPANY_FIXTURE_MOVED');
    const body = src.slice(0, cut).replace(/from '\.\/(.*?)'/g, (_, x) => "from '" + pathToFileURL(path.join(bdir, x)).href + "'") + '\nexport {fixture,environment};\n';
    const fxFile = path.join(tmp, 'company-fixture.mjs');
    fs.writeFileSync(fxFile, body);
    const { fixture, environment } = await import(pathToFileURL(fxFile).href);
    const f = await fixture({ after: cb => closers.push(cb) }, { ...environment, SOLIO_STARTER_TEST_ACCOUNT: account });
    svc.company = f;

    const auth = Object.freeze({ signedIn: true, account: Object.freeze({ synk_user_id: account }), sessionGeneration: generation });
    const getAuthState = () => auth;
    const C = require('../src/solio-design-common.cjs');
    const tell = channel => { for (const win of BrowserWindow.getAllWindows()) if (!win.isDestroyed()) win.webContents.send(channel); };
    const canon = require('../src/solio-canon.cjs').createSolioCanon({
      userData, getAuthState, onChanged: () => tell('orb-qa-canon-changed'),
      noticeSource: require('../src/solio-notice-source.cjs').createSource({ fetcher: { read: async url => ({ status: 'error', finalUrl: url, text: '' }) } }),
      openNotice: async url => { svc.opened.push(String(url)); }, notifyDeadline: () => {},
    });
    const starter = require('../src/solio-starter.cjs').createSolioStarter({
      userData, getAuthState,
      canon: { snapshot: () => canon.snapshot(), save: value => canon.save(value) },
      getAccessToken: async () => f.token(account),
      // 본체가 부르는 workspace.synk.im 주소를 견본 서버의 같은 경로로 돌린다. 다른 곳은 거절한다
      fetcher: (url, options) => {
        const u = new URL(url);
        if (u.origin !== 'https://workspace.synk.im') return Promise.reject(new Error('QA_OUTSIDE ' + u.origin));
        return fetch(f.endpoint() + u.pathname, options);
      },
      openExternal: async url => { svc.opened.push(String(url)); },
      reader: { read: async url => ({ status: 'ok', finalUrl: url, text: NOTICE_ROW }) },
      chooseFolder: async () => null, chooseFile: async () => null,
    });
    svc.canon = canon; svc.starter = starter;

    const routes = {
      'synk:solio-starter-run': value => starter.run(value),
      'synk:solio-canon-snapshot': () => canon.snapshot(),
      'synk:solio-canon-act': (action, input) => {
        const value = input === undefined || input === null ? {} : input && typeof input === 'object' && !Array.isArray(input) ? input : null;
        if (typeof action !== 'string' || !CANON_ACTIONS.has(action) || !value) return { ok: false, code: 'VALUE' };
        if (CANON_MUTATING.has(action)) { const cur = C.sessionStampOf(C.loginOf(getAuthState)); if (!cur || value.sessionStamp !== cur) return { ok: false, code: 'AUTH_CHANGED' }; }
        return canon[action](value);
      },
    };
    const { bridge, inside } = preloadBridge(routes);
    ipcMain.handle('orb-qa-starter', async (_e, kind, a, b) => {
      const t = Date.now(), entry = { kind, what: kind === 'run' ? String(a?.action || '') : String(a || '') };
      if (kind === 'run' && a?.action === 'desk') { try { entry.op = JSON.parse(a.payload).op; } catch { entry.op = '?'; } }
      try {
        let out;
        if (kind === 'run') out = await bridge.solioStarter.run(inside(a));
        else if (kind === 'canon' && CANON_METHODS.includes(a)) out = await bridge.solioCanon[a](inside(b));
        else out = { ok: false, code: 'VALUE' };
        out = out === undefined ? undefined : JSON.parse(JSON.stringify(out));
        Object.assign(entry, { ok: out?.ok !== false, code: out?.code || null, ms: Date.now() - t });
        // 정본 읽기는 화면 곳곳이 자주 부른다. 기록에는 남기지 않는다
        if (!(kind === 'canon' && a === 'snapshot')) svc.log.push(entry);
        return out;
      } catch (err) {
        svc.errors.push(String(err?.stack || err).slice(0, 600));
        Object.assign(entry, { ok: false, code: 'THROWN', ms: Date.now() - t });
        svc.log.push(entry);
        return { ok: false, code: 'FAILED' };
      }
    });

    // PDF 저장 · 표 열기 대화상자 대역: 화면에 창을 띄우지 않는다. 저장은 임시 폴더의 기본 이름(같은 이름이면 같은 자리)으로 답한다
    const kept = { save: dialog.showSaveDialog, open: dialog.showOpenDialog };
    try {
      dialog.showSaveDialog = async (...args) => {
        const o = args.find(x => x && typeof x === 'object' && ('defaultPath' in x || 'filters' in x)) || {};
        const d = { kind: 'save', defaultPath: String(o.defaultPath || '') };
        svc.dialogs.push(d);
        const p = typeof svc.answerSave === 'function' ? svc.answerSave(d) : path.join(pdfDir, path.basename(d.defaultPath || 'qa.pdf'));
        return p ? { canceled: false, filePath: p } : { canceled: true, filePath: '' };
      };
      dialog.showOpenDialog = async () => { svc.dialogs.push({ kind: 'open' }); return { canceled: true, filePaths: [] }; };
      svc.dialogPatched = dialog.showSaveDialog !== kept.save && dialog.showOpenDialog !== kept.open;
    } catch (e) { svc.errors.push('dialog ' + String(e?.message || e)); }
    closers.unshift(() => { try { dialog.showSaveDialog = kept.save; dialog.showOpenDialog = kept.open; } catch { /* 바꾸지 못했었다 */ } });
    return svc;
  } catch (err) {
    await svc.stop().catch(() => {});
    throw err;
  }
}

/* 화면 쪽 손: 창 열기, 내 가게 정보까지 가기, 결제와 첫 설정, 칸 채우기, 미리보기, 저장, 기록과 캡처 */
async function makeDeal(h) {
  const { open, boot, until, wait, capture, key, signedIn, subsReady, reachable, pressReachable, poll, out, ACCOUNT, PLACE_TAB } = h;
  const svc = await startServices({ account: ACCOUNT, generation: 11 });
  const records = [];

  const look = w => w.js(`(()=>{const q=s=>document.querySelector(s),vis=n=>!!n&&!n.hidden&&!n.closest('[hidden],[inert]')&&n.getClientRects().length>0;
    const root=q(${JSON.stringify(ROOT)}),J=k=>q(${JSON.stringify(ROOT)}+' [data-journey="'+k+'"]'),txt=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim();
    const val=s=>{const n=q(s);return n?n.value:null;};
    return {shown:vis(root),open:!!root?.open,badge:txt(root?.querySelector('.sst-badge')),
      starters:[...(root?.querySelectorAll('[data-starter]')||[])].filter(vis).map(n=>n.dataset.starter),
      paid:vis(q(${JSON.stringify(PAID)})),journey:vis(J('journey-root')),work:vis(J('workspace-panel')),lookup:vis(J('lookup-panel')),preview:vis(J('preview-panel')),save:vis(J('save-panel')),
      status:txt(J('journey-status')),summary:txt(J('journey-summary')),quote:J('preview-quote')?.value||'',reply:J('preview-reply')?.value||'',
      result:txt(q(${JSON.stringify(ROOT + ' [data-desk="paid-quote-result"]')})).slice(0,300),
      values:Object.fromEntries(Object.entries(${JSON.stringify(FIELDS)}).map(([k,s])=>[k,val(s)])),
      notes:[...(root?.querySelectorAll('.sdz-note[data-tone="err"],[role=alert]')||[])].filter(vis).map(txt).filter(Boolean).slice(0,6)};})()`);

  // 보이는 data-journey 단추와 칸, 그리고 「새 건으로 돌아가기」가 손 밑에 있는지(보이는 자리로 내린 뒤 가운데 점이 그 단추인지)
  async function record(w, name) {
    const controls = await w.js(`(()=>{const vis=n=>!!n&&!n.hidden&&!n.closest('[hidden],[inert]')&&n.getClientRects().length>0;
      return [...document.querySelectorAll(${JSON.stringify(ROOT + ' [data-journey]')})].filter(n=>vis(n)&&/^(BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(n.tagName))
        .map(n=>({key:n.dataset.journey,tag:n.tagName.toLowerCase(),text:(n.tagName==='BUTTON'||n.tagName==='SUMMARY'?n.textContent:(n.getAttribute('aria-label')||n.closest('label')?.textContent||'')).replace(/\\s+/g,' ').trim().slice(0,60),disabled:!!n.disabled}));})()`);
    const back = await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(J('back-to-new'))});if(!b)return {present:false};
      const hiddenBy=b.closest('[hidden]');return {present:true,text:b.textContent.trim(),hidden:!!hiddenBy,hiddenBy:hiddenBy?.dataset?.journey||hiddenBy?.className||null,disabled:!!b.disabled};})()`);
    back.reachable = back.present ? await reachable(w, J('back-to-new')) : false;
    const rec = { name, width: w.win.getContentSize()[0], controls, backToNew: back };
    records.push(rec);
    return rec;
  }

  // 사람이 방 안을 굴려 그 자리를 보이게 한 모습: 그 칸을 품은 가장 가까운 스크롤 칸만 움직인다(at: 'start'는 위 12px, 'center'는 가운데).
  // 스크롤하지 않는 바깥 틀(제목줄과 탭이 있는 틀)이 앞선 scrollIntoView나 초점 이동으로 밀려 있었으면 그 값을 frame에 적고 제자리로 돌린다
  const bring = (w, sel, at = 'start') => w.js(`(()=>{const n=document.querySelector(${JSON.stringify(sel)});if(!n)return null;
    const name=a=>(a.id?'#'+a.id:'')+(typeof a.className==='string'&&a.className?'.'+a.className.trim().split(/\\s+/).slice(0,2).join('.'):'')||a.tagName.toLowerCase();
    let pane=null;const frame=[];
    for(let a=n.parentElement;a;a=a.parentElement){const s=getComputedStyle(a),scrolls=/(auto|scroll)/.test(s.overflowY);
      if(!pane&&scrolls&&a.scrollHeight>a.clientHeight+1){pane=a;continue;}
      if(!scrolls&&(a.scrollTop||a.scrollLeft)){frame.push({el:name(a),top:a.scrollTop,left:a.scrollLeft});a.scrollTop=0;a.scrollLeft=0;}}
    const se=document.scrollingElement;if(se&&(se.scrollTop||se.scrollLeft)){frame.push({el:'document',top:se.scrollTop,left:se.scrollLeft});se.scrollTop=0;se.scrollLeft=0;}
    if(pane){const r=n.getBoundingClientRect(),p=pane.getBoundingClientRect();pane.scrollTop+=${JSON.stringify(at)}==='center'?r.top+r.height/2-(p.top+p.height/2):r.top-p.top-12;}
    return {pane:pane?name(pane):null,top:pane?Math.round(pane.scrollTop):0,frame};})()`);

  // 사람처럼 친다: 칸이 보이게 방을 굴리고, 초점을 두고 있던 글을 고른 뒤 글을 넣는다(빈 값이면 지운다). 다 치면 초점을 떼어 change가 난다
  async function typeInto(w, sel, value) {
    if (!(await bring(w, sel, 'center'))) return false;
    const ok = await w.js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e||e.disabled||e.readOnly||e.closest('[hidden],[inert]'))return false;
      e.focus({preventScroll:true});if(typeof e.select==='function')e.select();return document.activeElement===e;})()`);
    if (!ok) return false;
    if (value === '') { await key(w, 'Delete'); } else { w.win.webContents.insertText(String(value)); }
    await wait(80);
    const got = await w.js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const v=e?e.value:null;e?.blur();return v;})()`);
    await wait(60);
    return got === String(value);
  }
  // fill(w,{product,price,qty,unit,terms,inquiry}) 그리고 거래 장부의 alias · code · fee · discount · paid · due, 또는 data-journey 이름(fact-promised 같은 것)
  async function fill(w, values) {
    const failed = [];
    for (const [k, v] of Object.entries(values || {})) {
      const sel = FIELDS[k] || J(k);
      if (!(await typeInto(w, sel, v))) failed.push(k);
    }
    return { ok: failed.length === 0, failed, values: (await look(w)).values };
  }

  // 이 흐름이 연 창. 중간에 실패해 빠져나와도 stop()이 본체와 임시 폴더를 내리기 전에 모두 닫는다(12-17 재개 화면 검수 카본 B1)
  const windows = [];
  async function enter({ width = 1440, height = 940 } = {}) {
    const w = await open({ width, height, starter: true });
    windows.push(w);
    await boot(w, { subs: subsReady }, { fold: true, restore: signedIn('none') });
    const a = await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 15000 });
    await wait(800);
    return { w, ok: a.ok, state: a.state };
  }

  // 내 가게 탭 → 「하는 일」 적기(또는 고치기)로 내 가게 정보 방을 열고 입문 판이 설 때까지 기다린다
  async function goShop(w) {
    const tab = await pressReachable(w, PLACE_TAB('setup')); await wait(700);
    const room = await pressReachable(w, SHOP_WORK); await wait(900);
    const v = await poll(() => look(w), v => v.shown && !!v.badge && !/확인 중|연결 대기/.test(v.badge), { timeout: 20000, every: 150, hold: 300 });
    return { tab, room, v };
  }

  // 결제 신청 → (웹 결제창이 할 일을 견본에 직접) → 합성 PortOne이 PAID → 재조회로 결제 완료와 첫 설정 칸
  async function orderAndPay(w) {
    const at = svc.opened.length;
    if (!(await pressReachable(w, S('consent')))) return { ok: false, at: 'consent' };
    if (!(await pressReachable(w, S('order')))) return { ok: false, at: 'order' };
    const url = await poll(async () => svc.opened.slice(at).find(u => u.startsWith('https://synk.im/shift/solio/checkout/#')) || '', v => !!v, { timeout: 15000, every: 150, hold: 0 });
    if (!url) return { ok: false, at: 'checkout-url', opened: svc.opened.slice(at) };
    const ticket = await svc.company.ticket(url.slice(url.indexOf('#') + 1));
    if (ticket.status !== 200) return { ok: false, at: 'ticket', status: ticket.status };
    svc.company.gateway.status = 'PAID';
    let v = await look(w);
    for (let i = 0; i < 8 && !v.starters.includes('setup') && !v.paid; i++) {
      if (v.starters.includes('state')) await pressReachable(w, S('state'));
      v = await poll(() => look(w), x => x.starters.includes('setup') || x.paid, { timeout: 4000, every: 150, hold: 200 });
    }
    return { ok: v.starters.includes('setup') || v.paid, at: 'paid', badge: v.badge, starters: v.starters };
  }

  async function setupBusiness(w, b = BUSINESS) {
    for (const k of ['brand', 'industry', 'product', 'price', 'target']) if (!(await typeInto(w, `${ROOT} input[name="${k}"]`, b[k]))) return { ok: false, at: k };
    if (!(await pressReachable(w, S('setup')))) return { ok: false, at: 'setup' };
    const v = await poll(() => look(w), x => x.paid && x.journey, { timeout: 30000, every: 200, hold: 500 });
    return { ok: v.paid && v.journey, badge: v.badge, notes: v.notes };
  }

  // 앱에 들어온 창에서 거래 장부의 「금액 확인과 첫 업무」 판까지. 처음이면 결제와 첫 설정을 지나간다
  async function goDeal(w, { business = BUSINESS } = {}) {
    const trail = [];
    const s = await goShop(w); trail.push('shop:' + s.tab + ':' + s.room);
    let v = s.v;
    if (!v.paid && v.starters.includes('order')) { const o = await orderAndPay(w); trail.push('order:' + o.ok); if (!o.ok) return { ok: false, path: trail, step: o, state: await look(w) }; v = await look(w); }
    if (!v.paid && v.starters.includes('setup')) { const o = await setupBusiness(w, business); trail.push('setup:' + o.ok); if (!o.ok) return { ok: false, path: trail, step: o, state: await look(w) }; }
    v = await poll(() => look(w), x => x.paid && x.journey, { timeout: 15000, every: 200, hold: 300 });
    if (v.journey && !v.work) { trail.push('open-workspace:' + (await pressReachable(w, J('open-workspace')))); v = await poll(() => look(w), x => x.work, { timeout: 8000 }); }
    return { ok: v.paid && v.journey && v.work, path: trail, state: v };
  }

  // 「금액과 답장 미리보기」를 누르고 미리보기가 설 때까지
  async function plan(w) {
    const pressed = await pressReachable(w, J('plan-case'));
    const v = await poll(() => look(w), x => x.preview && !!x.quote, { timeout: 12000, every: 150, hold: 300 });
    return { ok: pressed && v.preview && !!v.quote, pressed, ...v };
  }
  // 저장 동의에 표시하고 「동의 후 거래와 내부 확인일 저장」
  async function save(w) {
    const before = svc.log.length;
    const consent = await w.js(`(()=>{const c=document.querySelector(${JSON.stringify(J('save-consent'))});return !!c&&c.checked;})()`) || await pressReachable(w, J('save-consent'));
    const pressed = await pressReachable(w, J('save-case'));
    const v = await poll(() => look(w), x => /저장했습니다/.test(x.status), { timeout: 15000, every: 150, hold: 300 });
    const calls = svc.log.slice(before);
    return { ok: consent && pressed && /저장했습니다/.test(v.status), consent, pressed, status: v.status, calls };
  }

  // 1440×940과 390×844에서 찍는다. 찍기 전에 그 크기에서 보일 자리(기본은 거래 장부 머리)를 방 안에서 위로 올린다.
  // 바깥 틀이 밀려 있었으면(frame) 기록에 남긴다. 사람이 굴릴 수 없는 틀이 밀린 것은 화면 결함일 수 있다
  async function shots(w, name, at = J('journey-root')) {
    const files = [];
    for (const [W, H] of [[1440, 940], [390, 844]]) {
      w.win.setContentSize(W, H); await wait(450);
      const b = await bring(w, at); await wait(250);
      const file = await capture(w, `deal-${name}-${W}`);
      files.push(file);
      records.push({ name: 'shot ' + name, width: W, file: path.basename(file), at, pane: b?.pane || null, frame: b?.frame || [] });
    }
    w.win.setContentSize(1440, 940); await wait(400);
    return files;
  }

  async function stop() {
    for (const w of windows.splice(0)) { try { if (!w.win.isDestroyed()) w.win.destroy(); } catch {} }
    try { fs.writeFileSync(path.join(out, 'deal-record.json'), JSON.stringify({ records, calls: svc.log, dialogs: svc.dialogs, opened: svc.opened.map(u => u.replace(/#.*/, '#…')), errors: svc.errors, dialogPatched: svc.dialogPatched }, null, 2) + '\n'); }
    finally { await svc.stop(); }
  }
  return { svc, records, look, record, bring, typeInto, fill, enter, goShop, orderAndPay, setupBusiness, goDeal, plan, save, shots, stop, J, S, ROOT, BUSINESS };
}

/* 기본 흐름(연기 시험): 들어가서 결제와 첫 설정을 지나 거래 장부에 닿고, 칸을 채워 미리보기와 저장까지 한 번 간다 */
async function dealFlow(h) {
  const { check, consoleErrors, blockedRequests } = h;
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length;
  const qa = await makeDeal(h);
  try {
    const e = await qa.enter();
    check('deal Solio opens with the real canon and starter behind the bridge', e.ok, e.state);
    const g = await qa.goDeal(e.w);
    check('deal 내 가게 → 내 가게 정보 reaches the paid desk and its 거래 장부 after a synthetic payment and the first business setup', g.ok, { path: g.path, step: g.step, badge: g.state?.badge, starters: g.state?.starters, notes: g.state?.notes });
    if (!g.ok) return;
    const r0 = await qa.record(e.w, 'desk');
    await qa.shots(e.w, 'desk');
    // 날짜를 「다음 달 10일」처럼 흐리게 쓰면 솔리오는 총액을 내지 않고 날짜부터 되묻는다(첫 실행에서 확인). 연기 시험은 날짜를 분명히 쓴다
    const fl = await qa.fill(e.w, { product: '홍보 영상', price: '350000', qty: '2', unit: '편', terms: '수정은 2회까지 포함합니다.', inquiry: '가게 홍보 영상 2편 견적 부탁드립니다. 2027년 1월 20일까지 받아 볼 수 있을까요?' });
    check('deal fill types the six desk fields like a person', fl.ok, fl);
    // 이 손님과 확정한 약속(납기, 포함 수정, 잔금일, 진행 단계). 다음 거래로 넘어갈 때 남지 않아야 한다(dealCarryFlow)
    const ff = await qa.fill(e.w, { 'fact-promised': '2027-01-20', 'fact-revisions': '2', 'fact-payBy': '2027-01-31' });
    const stage = await e.w.js(`(()=>{const s=document.querySelector(${JSON.stringify(qa.J('fact-stage'))});if(!s)return null;s.value='working';s.dispatchEvent(new Event('change',{bubbles:true}));return s.value;})()`);
    check('deal fill writes the promise agreed with this customer', ff.ok && stage === 'working', { failed: ff.failed, stage });
    // 고객 별칭과 거래 코드는 추천 단추로 채운다(실명 없이)
    if (await h.reachable(e.w, qa.J('suggest-codes'))) await h.pressReachable(e.w, qa.J('suggest-codes'));
    const pl = await qa.plan(e.w);
    check('deal 금액과 답장 미리보기 shows 700,000원 for two 350,000원 videos', pl.ok && /700,000원/.test(pl.quote), { pressed: pl.pressed, quote: pl.quote.slice(0, 400), status: pl.status, notes: pl.notes });
    const r1 = await qa.record(e.w, 'preview');
    await qa.shots(e.w, 'preview', qa.J('preview-panel'));
    const sv = await qa.save(e.w);
    check('deal 동의 후 저장 writes the deal through the real desk store', sv.ok && sv.calls.some(c => c.op === 'saveCase' && c.ok), sv);
    const r2 = await qa.record(e.w, 'saved');
    await qa.shots(e.w, 'saved');
    // 기록: 이 단계에서 보이는 거래 장부 단추와 「새 건으로 돌아가기」가 손에 닿는지(판정은 하지 않는다. deal-record.json에도 같은 값이 있다)
    check('deal (record) visible 거래 장부 controls and whether 「새 건으로 돌아가기」 is under the hand', true, { desk: r0.backToNew, preview: r1.backToNew, saved: r2.backToNew, controls: r2.controls.map(c => c.key) });
    await dealCarryFlow(h, qa, e.w);
    e.w.win.destroy();
    await dealMemoryFlow(h, qa);
  } finally {
    // 본체를 먼저 내린다(견본 서버와 임시 폴더 정리의 실패도 아래 판정에 든다)
    await qa.stop().catch(e => qa.svc.errors.push('stop ' + String(e?.message || e).slice(0, 200)));
    check('deal no console error, no outside request and no service error during the deal flow', consoleErrors.length === errs0 && blockedRequests.length === blocked0 && qa.svc.errors.length === 0,
      { consoleErrors: consoleErrors.slice(errs0), blocked: blockedRequests.slice(blocked0), errors: qa.svc.errors });
  }
}

/* 이어지는 거래에서 쓰는 손(값 읽기, 거래 고르기, 가격표, 사업 기준 기억). 값과 금액은 모두 꾸민 것이다 */
function dealHands(h, qa) {
  const { pressReachable, poll, wait } = h;
  const { J, ROOT } = qa;
  const D = k => `${ROOT} [data-desk="${k}"]`;
  const shown = (w, sel) => w.js(`(()=>{const n=document.querySelector(${JSON.stringify(sel)});return !!n&&!n.hidden&&!n.closest('[hidden],[inert]')&&n.getClientRects().length>0;})()`);
  const text = (w, sel) => w.js(`(()=>{const n=document.querySelector(${JSON.stringify(sel)});return n?n.textContent.replace(/\\s+/g,' ').trim():'';})()`);
  const form = async w => { const v = (await qa.look(w)).values; return { product: v.product, price: v.price, unit: v.unit, qty: v.qty, terms: v.terms, inquiry: v.inquiry }; };
  const facts = w => w.js(`(()=>{const v=k=>{const n=document.querySelector(${JSON.stringify(ROOT)}+' [data-journey="'+k+'"]');return n?n.value:null;};return {promised:v('fact-promised'),revisions:v('fact-revisions'),payBy:v('fact-payBy'),stage:v('fact-stage')};})()`);
  // 붙여넣기처럼 한 번에 넣는다(가격표 표는 탭과 줄바꿈이 든 글이다)
  const paste = (w, sel, value) => w.js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e||e.disabled||e.readOnly)return false;e.focus({preventScroll:true});e.value=${JSON.stringify(value)};
    e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));e.blur();return e.value===${JSON.stringify(value)};})()`);
  // 「거래 다시 찾기」를 펼쳐 별칭으로 저장한 거래를 고른다
  async function pickCase(w, alias) {
    // 별칭이 비었으면 목록 첫 거래를 조용히 고르지 않고 실패로 돌린다. 다른 별칭 안에 든 글자로도 맞추지 않는다(12-17 재개 화면 검수 카본 B2)
    const name = String(alias || '').trim();
    if (!name) return false;
    const pattern = '(?:^|[^A-Za-z0-9])' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:[^A-Za-z0-9]|$)';
    if (!(await shown(w, J('lookup-panel')))) await pressReachable(w, J('open-lookup'));
    await wait(300);
    const marked = await w.js(`(()=>{const it=[...document.querySelectorAll(${JSON.stringify(J('case-item'))})].find(n=>new RegExp(${JSON.stringify(pattern)}).test(n.textContent));
      const b=it&&it.querySelector('[data-journey="select-case"]');if(!b||b.disabled)return false;b.setAttribute('data-qa-pick','case');return true;})()`);
    const ok = marked && await pressReachable(w, `${ROOT} [data-qa-pick="case"]`);
    await w.js(`document.querySelectorAll('[data-qa-pick]').forEach(b=>b.removeAttribute('data-qa-pick'))`);
    await wait(350);
    return !!ok;
  }
  // 가격표에서 그 품목 줄의 「적용」을 누른다
  async function useRate(w, product) {
    if (!(await shown(w, J('rates-text')))) await pressReachable(w, J('rates-toggle'));
    await wait(250);
    const marked = await w.js(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(J('rate-use'))})].find(b=>b.textContent.trim()==='적용'&&(b.parentElement?.textContent||'').startsWith(${JSON.stringify(product + ' ')}));
      if(!b||b.disabled)return false;b.setAttribute('data-qa-pick','rate');return true;})()`);
    const ok = marked && await pressReachable(w, `${ROOT} [data-qa-pick="rate"]`);
    await w.js(`document.querySelectorAll('[data-qa-pick]').forEach(b=>b.removeAttribute('data-qa-pick'))`);
    await wait(400);
    return !!ok;
  }
  async function saveRates(w, sheet) {
    if (!(await shown(w, J('rates-text')))) await pressReachable(w, J('rates-toggle'));
    await wait(250);
    const pasted = await paste(w, J('rates-text'), sheet);
    const read = pasted && await pressReachable(w, J('rates-read'));
    const confirmShown = read && await poll(() => shown(w, J('rates-confirm')), v => v, { timeout: 8000, every: 150, hold: 150 });
    const confirm = confirmShown && await pressReachable(w, J('rates-confirm'));
    const save = confirm && await pressReachable(w, J('rates-save'));
    const rows = await poll(() => w.js(`(()=>[...document.querySelectorAll(${JSON.stringify(J('rate-use'))})].filter(b=>b.textContent.trim()==='적용').length)()`), n => n >= 2, { timeout: 12000, every: 200, hold: 200 });
    return { ok: !!(pasted && read && confirm && save) && rows >= 2, pasted, read, confirm, save, rows, summary: await text(w, `${ROOT} [data-journey="rates-text"] ~ .sdz-actions`) };
  }
  // 「현재 사업 기준 기억」: 동의에 표시하고 「이 사업 기준 기억하기」
  async function remember(w, values, expect) {
    const fl = await qa.fill(w, values);
    const consent = await w.js(`(()=>{const c=document.querySelector(${JSON.stringify(D('memory-consent'))});return !!c&&c.checked;})()`) || await pressReachable(w, D('memory-consent'));
    const learn = await pressReachable(w, D('memory-learn'));
    const state = await poll(() => text(w, D('memory-state')), t => t.includes(expect), { timeout: 12000, every: 200, hold: 200 });
    return { ok: fl.ok && !!consent && !!learn && state.includes(expect), failed: fl.failed, consent, learn, state, board: await text(w, D('board-status')) };
  }
  // 위쪽 「초안 만들기」를 누르고 결과 글이 설 때까지. 본체에 간 명령 이름도 돌려준다(가격표가 있으면 rateQuoteCase, 없으면 quote)
  async function draft(w) {
    const at = qa.svc.log.length;
    const pressed = await pressReachable(w, D('paid-quote-run'));
    const result = await poll(async () => (await shown(w, D('paid-quote-result'))) ? text(w, D('paid-quote-result')) : '', t => /원/.test(t), { timeout: 15000, every: 200, hold: 300 });
    return { ok: !!pressed && /원/.test(result), pressed, result, ops: qa.svc.log.slice(at).map(c => c.op).filter(Boolean) };
  }
  const draftShown = w => shown(w, D('paid-quote-result'));
  const draftHint = async w => ((await shown(w, D('paid-quote-hint'))) ? text(w, D('paid-quote-hint')) : '');
  return { D, shown, text, form, facts, paste, pickCase, useRate, saveRates, remember, draft, draftShown, draftHint };
}

const RETURNED = '위쪽 견적칸과 문의 본문은 조건 변경 견적을 열기 전 내용으로 되돌렸습니다.';

/* 저장한 거래에서 다음 손님으로: 「새 건으로 돌아가기」가 보이고 손이 닿는지, 누르면 앞 손님의 약속과 별칭이 남지 않는지,
   조건 변경 견적이 저장 전에 이전 총액과 차이를 보이는지, 변경 견적을 열었다 돌아오면 새 거래 칸이 돌아오는지(dealFlow의 저장 다음에 이어 간다) */
async function dealCarryFlow(h, qa, w) {
  const { check, reachable, pressReachable, wait } = h;
  const { J } = qa;
  const H = dealHands(h, qa);
  const savedAlias = (await qa.look(w)).values.alias;
  const reach = {};
  for (const [W, Ht] of [[390, 844], [1440, 940]]) {
    w.win.setContentSize(W, Ht); await wait(450);
    reach[W] = await reachable(w, J('back-to-new'));
  }
  check('deal after saving, 「새 건으로 돌아가기」 is visible and under the hand at 1440 and 390', reach[1440] && reach[390], { savedAlias, reach, note: await H.text(w, J('selection-note')) });
  await qa.shots(w, 'back-to-new', J('workspace-panel'));

  const pressed = await pressReachable(w, J('back-to-new'));
  await wait(450);
  const f = await H.facts(w);
  const ids = (await qa.look(w)).values;
  check('deal 「새 건으로 돌아가기」 opens a clean new deal: no promise, alias or code of the previous customer stays',
    pressed && !f.promised && !f.revisions && !f.payBy && f.stage === 'open' && !ids.alias && !ids.code && !(await H.shown(w, J('selection-bar'))),
    { pressed, facts: f, alias: ids.alias, code: ids.code, status: (await qa.look(w)).status });

  // 다음 손님 칸에 수량 하나를 적어 둔 채 앞 거래를 조건 변경 견적으로 연다
  await qa.fill(w, { qty: '5' });
  const draft = await H.form(w);
  const picked = await H.pickCase(w, savedAlias);
  const toEdit = picked && await pressReachable(w, J('mode-edit'));
  await wait(450);
  const inEdit = await H.form(w);
  const typed = await qa.fill(w, { qty: '3', inquiry: '지난번 홍보 영상을 3편으로 늘리고 싶어요. 2027년 1월 20일까지 가능할까요?' });
  const pl = await qa.plan(w);
  const compare = await H.text(w, J('preview-compare'));
  const diffShown = compare.includes('기존 금액: 총액 700,000원') && compare.includes('이번 계산 결과: 총액 1,050,000원 (차이 +350,000원)');
  check('deal 조건 변경 견적 shows the previous total and the difference before saving', picked && toEdit && pl.ok && diffShown,
    { picked, toEdit, inEdit, typed: typed.failed, compare: compare.slice(0, 500), quote: (pl.quote || '').slice(0, 200), status: pl.status });
  await qa.shots(w, 'change-quote', J('preview-compare'));

  const back = await pressReachable(w, J('back-to-new'));
  await wait(450);
  const after = await H.form(w);
  // 변경 견적에서 적은 앞 손님의 변경 요청 글도 남지 않는다(12-17 재개 화면 검수 Fable F2)
  const same = ['product', 'price', 'unit', 'qty', 'terms', 'inquiry'].every(k => after[k] === draft[k]);
  const backNote = (await qa.look(w)).status;
  check('deal leaving a change quote for a new deal brings back the new-deal fields and inquiry instead of the old deal (quantity 5, not 3)', back && inEdit.qty === '2' && same,
    { back, draft, inEdit, after, status: backNote });
  // 되돌린 것이 견적칸만이 아니라 문의 본문까지라는 말을 나가는 길마다 한다(12-19, front2 검수 Fable P2)
  check('deal leaving a change quote says that the inquiry text went back too, not only the quote fields', backNote === '새 거래 등록으로 돌아갔습니다. ' + RETURNED, { status: backNote });
  await qa.shots(w, 'change-quote-left', J('journey-status'));
  // 조건 변경 견적에서 「이전 거래 답장」 탭으로 옮겨도 빌려 쓴 위쪽 견적칸을 돌려준다(12-17 재개 화면 검수 A1)
  await qa.fill(w, { qty: '6' });
  const draft2 = await H.form(w);
  const picked2 = await H.pickCase(w, savedAlias);
  const toEdit2 = picked2 && await pressReachable(w, J('mode-edit'));
  await wait(450);
  const inEdit2 = await H.form(w);
  // 변경 견적에서 앞 손님의 변경 요청을 적은 채 탭으로 나가도 그 글이 새 거래에 남지 않는다(12-17 재개 화면 검수 Fable F2)
  const typed2 = toEdit2 && await qa.fill(w, { inquiry: '지난번 홍보 영상 2편을 1월 말까지 받을 수 있을까요?' });
  const toRead = toEdit2 && await pressReachable(w, J('mode-read'));
  await wait(450);
  const readNote = (await qa.look(w)).status;
  check('deal moving to 「이전 거래 답장」 also says that the inquiry text went back', readNote === RETURNED, { status: readNote });
  const afterRead = await H.form(w);
  const same2 = ['product', 'price', 'unit', 'qty', 'terms', 'inquiry'].every(k => afterRead[k] === draft2[k]);
  check('deal leaving a change quote through 「이전 거래 답장」 also brings back the new-deal fields and inquiry (quantity 6, not 2)', toRead && inEdit2.qty === '2' && same2 && Boolean(typed2) && !(typed2.failed || []).length,
    { picked2, toEdit2, toRead, typed2: typed2 && typed2.failed, draft2, inEdit2, afterRead, status: (await qa.look(w)).status });
  // 고른 거래 없이 다른 탭을 잠시 봐도 새 거래에 적던 약속이 남는다(12-17 재개 화면 검수 A2)
  const backAgain = await pressReachable(w, J('back-to-new'));
  await wait(300);
  const typedFacts = await qa.fill(w, { 'fact-promised': '2027-02-10', 'fact-revisions': '3' });
  const peek = await pressReachable(w, J('mode-read'));
  await wait(300);
  const home = await pressReachable(w, J('mode-new'));
  await wait(300);
  const kept = await w.js(`(()=>{const p=document.querySelector(${JSON.stringify(J('fact-promised'))});const r=document.querySelector(${JSON.stringify(J('fact-revisions'))});return {promised:p?p.value:null,revisions:r?r.value:null};})()`);
  check('deal glancing at another tab with no deal chosen keeps the promise typed for the new deal', backAgain && typedFacts.ok && peek && home && kept.promised === '2027-02-10' && kept.revisions === '3',
    { backAgain, typedFacts: typedFacts.failed, peek, home, kept });
  return { savedAlias };
}

/* (다) 기억한 사업 기준을 불러온 뒤 가격표의 다른 품목을 고르고 다음 거래로 넘어간다(보류 보고의 남은 결함 셋째).
   기준 상품 홍보 영상을 420,000원으로 기억하고(정본 단가 350,000원과 다르게), 가격표에 별도 상담 46,000원/회를 둔다.
   다시 열면 기준이 들어오고, 별도 상담을 고르면 품목과 단가, 단위가 함께 바뀌고, 저장 뒤 다음 거래에서도 별도 상담에 420,000원이나 편이 섞이지 않으며,
   다음 손님 칸을 적다가 앞 거래를 변경 견적으로 열었다 돌아와도 앞 거래의 값이 남지 않는다 */
async function dealMemoryFlow(h, qa) {
  const { check, reachable, pressReachable, poll, wait } = h;
  const { J } = qa;
  const H = dealHands(h, qa);
  const CONSULT = { product: '별도 상담', price: '46000', unit: '회' };
  const BASE = { product: '홍보 영상', price: '420000', unit: '편' };
  const isTriple = (v, t) => v.product === t.product && v.price === t.price && v.unit === t.unit;
  // 사업 기준으로 기억한 조건 문구. 조건 열이 없는 가격표 품목을 고르면 남지 않아야 한다(12-17 재개 화면 검수 카본 B3)
  const TERMS = '수정은 2회까지 포함합니다.';

  let e = await qa.enter();
  let w = e.w;
  let g = await qa.goDeal(w);
  check('deal(다) reaches the paid desk again in a new window', g.ok, { path: g.path });
  if (!g.ok) { w.win.destroy(); return; }
  const m = await H.remember(w, { product: BASE.product, price: BASE.price, unit: BASE.unit, terms: TERMS }, '단가 420,000원, 단위 편');
  check('deal(다) remembers 홍보 영상 420,000원 per 편 as the business baseline', m.ok, m);
  const r = await H.saveRates(w, '품목\t단가\t단위\n홍보 영상\t420000\t편\n별도 상담\t46000\t회');
  check('deal(다) saves a rate sheet with the baseline item and 별도 상담 46,000원 per 회', r.ok, r);
  w.win.destroy();

  e = await qa.enter();
  w = e.w;
  g = await qa.goDeal(w);
  const base = await poll(() => H.form(w), v => v.price === BASE.price, { timeout: 15000, every: 200, hold: 300 });
  check('deal(다) reopening fills the remembered 420,000원 for the baseline item', g.ok && isTriple(base, BASE), { path: g.path, base });

  const used = await H.useRate(w, CONSULT.product);
  const chosen = await H.form(w);
  const board = await H.text(w, H.D('board-status'));
  check('deal(다) choosing 별도 상담 from the rate sheet puts 별도 상담, 46,000원 and 회 in the fields together, without the remembered condition text', used && isTriple(chosen, CONSULT) && chosen.terms === '', { used, chosen, board, status: (await qa.look(w)).status });

  const fl = await qa.fill(w, { qty: '1', inquiry: '별도 상담 1회 부탁드립니다. 2027년 1월 20일에 가능할까요?' });
  if (await reachable(w, J('suggest-codes'))) await pressReachable(w, J('suggest-codes'));
  const alias = (await qa.look(w)).values.alias;
  const pl = await qa.plan(w);
  check('deal(다) the 별도 상담 deal is quoted at 46,000원, never at the remembered 420,000원', pl.ok && /46,000원/.test(pl.quote) && !/420,000원/.test(pl.quote), { fill: fl.failed, quote: (pl.quote || '').slice(0, 300), status: pl.status });
  const sv = await qa.save(w);
  check('deal(다) the 별도 상담 deal is saved', sv.ok, { status: sv.status });

  const back1 = await pressReachable(w, J('back-to-new'));
  await wait(450);
  const next = await H.form(w);
  check('deal(다) after saving, the next deal never mixes 별도 상담 with the remembered 420,000원, 편 or condition text', back1 && (isTriple(next, CONSULT) ? next.terms !== TERMS : isTriple(next, BASE)), { back1, next });

  // 다음 손님은 홍보 영상 2편이다. 칸을 적다가 앞 손님의 별도 상담 거래를 변경 견적으로 열어 보고 돌아온다
  const reBase = await H.useRate(w, BASE.product);
  await qa.fill(w, { qty: '2' });
  const draft = await H.form(w);
  const picked = await H.pickCase(w, alias);
  const toEdit = picked && await pressReachable(w, J('mode-edit'));
  await wait(450);
  const inEdit = await H.form(w);
  const back2 = await pressReachable(w, J('back-to-new'));
  await wait(450);
  const after = await H.form(w);
  const same = ['product', 'price', 'unit', 'qty', 'terms'].every(k => after[k] === draft[k]);
  check('deal(다) opening the old 별도 상담 deal for a change and coming back leaves the next deal on its own item, price, unit, quantity and condition text',
    reBase && picked && toEdit && back2 && isTriple(inEdit, CONSULT) && isTriple(draft, BASE) && same,
    { reBase, draft, inEdit, after, picked, toEdit, back2, status: (await qa.look(w)).status });
  await qa.shots(w, 'next-deal', J('workspace-panel'));
  await dealClearRatesFlow(h, qa, w, alias);
  w.win.destroy();
  await dealUnreadBookFlow(h, qa);
}

/* (라) 저장한 가격표를 비우고 되돌린다(12-19). 비우기 전에 한 번 더 묻고, 저장한 거래는 그대로이며, 비운 뒤에는 위쪽 견적칸의 단가로 계산한다 */
async function dealClearRatesFlow(h, qa, w, alias) {
  const { check, pressReachable, poll, wait } = h;
  const { J } = qa;
  const H = dealHands(h, qa);
  // 제목(「가격표 (2건)」)은 펼치기 단추 옆에 있다
  const head = () => w.js(`(()=>{const b=document.querySelector(${JSON.stringify(J('rates-toggle'))});return b?b.parentElement.textContent.replace(/\\s+/g,' ').trim():'';})()`);
  const focused = () => w.js(`document.activeElement?.dataset?.journey||document.activeElement?.tagName||''`);
  const deal = async () => { if (!(await H.shown(w, J('lookup-panel')))) await pressReachable(w, J('open-lookup')); await wait(200);
    return w.js(`(()=>{const it=[...document.querySelectorAll(${JSON.stringify(J('case-item'))})].find(n=>n.textContent.includes(${JSON.stringify(alias)}));return it?it.textContent.replace(/\\s+/g,' ').trim():'';})()`); };
  const dealBefore = await deal();
  await qa.fill(w, { qty: '2', inquiry: '홍보 영상 2편 부탁드립니다. 2027년 2월 20일까지 가능할까요?' });
  const withRates = await H.draft(w);
  if (!(await H.shown(w, J('rates-text')))) await pressReachable(w, J('rates-toggle'));
  await wait(250);
  const before = await head();

  // 묻고 취소하면 그대로다
  const asked = await pressReachable(w, J('rates-clear-open'));
  await wait(250);
  const question = await H.text(w, J('rates-clear-text'));
  const cancelled = await pressReachable(w, J('rates-clear-cancel'));
  await wait(250);
  const afterCancel = await head();
  check('deal(라) emptying the rate list asks first, and 「취소」 keeps it', withRates.ok && withRates.ops.includes('rateQuoteCase') && asked && /저장한 품목 2건을 모두 비웁니다/.test(question) && cancelled && afterCancel === before && before.includes('2건')
    && !(await H.shown(w, J('rates-clear-confirm'))) && await H.draftShown(w), { withRates, before, question, afterCancel });

  await pressReachable(w, J('rates-clear-open'));
  await wait(250);
  await qa.shots(w, 'rates-clear-ask', J('rates-clear-text'));
  const at = qa.svc.log.length;
  const confirmed = await pressReachable(w, J('rates-clear-confirm'));
  const emptied = await poll(head, t => t.includes('0건'), { timeout: 15000, every: 200, hold: 300 });
  const note = (await qa.look(w)).status;
  const focus = await focused();
  const hint = await H.draftHint(w);
  const wrote = qa.svc.log.slice(at).filter(c => c.op === 'catalogCase');
  check('deal(라) confirming empties the saved list in one write, hides the old draft and leaves the saved deal alone', confirmed && emptied.includes('0건') && /^가격표를 비웠습니다\./.test(note) && wrote.length === 1 && wrote[0].ok
    && !(await H.draftShown(w)) && /^가격표가 바뀌어 이전 초안을 숨겼습니다/.test(hint) && !!dealBefore && (await deal()) === dealBefore && focus === 'rates-clear-undo', { emptied, note, hint, wrote, focus, dealBefore });
  await qa.shots(w, 'rates-cleared', J('rates-undo-text'));
  const noRates = await H.draft(w);
  check('deal(라) after emptying, the draft uses the unit price typed above (840,000원 for two)', noRates.ok && noRates.ops.includes('quote') && !noRates.ops.includes('rateQuoteCase') && /840,000원/.test(noRates.result), noRates);

  // 다른 화면에 다녀오면 거래 화면이 새로 지어진다. 그래도 되돌리기는 그 자리에 있어야 한다(12-19 화면 최종 검수 P1)
  await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(J('rates-toggle'))});if(b)b.dataset.qaBefore='1';})()`);
  const left = await pressReachable(w, h.PLACE_TAB('oneclick'));
  const gone = await poll(() => H.shown(w, J('rates-toggle')), v => !v, { timeout: 10000, every: 150, hold: 300 });
  const home = await qa.goDeal(w);
  const rebuilt = await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(J('rates-toggle'))});return !!b&&!b.dataset.qaBefore;})()`);
  if (!(await H.shown(w, J('rates-text')))) await pressReachable(w, J('rates-toggle'));
  const still = await poll(() => H.shown(w, J('rates-clear-undo')), v => v, { timeout: 10000, every: 150, hold: 300 });
  const offer = await H.text(w, J('rates-undo-text'));
  check('deal(라) after visiting another tab, the emptied list can still be put back', left && gone === false && home.ok && rebuilt && still && /^방금 비운 가격표 2건은/.test(offer), { left, gone, home: home.path, rebuilt, still, offer });
  await qa.shots(w, 'rates-cleared-back', J('rates-undo-text'));

  const undone = await pressReachable(w, J('rates-clear-undo'));
  const restored = await poll(head, t => t.includes('2건'), { timeout: 15000, every: 200, hold: 300 });
  const undoNote = (await qa.look(w)).status;
  check('deal(라) 「비운 가격표 되돌리기」 brings the same two items back', undone && restored === before && undoNote === '비우기 전 가격표 2건을 되돌렸습니다.' && !(await H.shown(w, J('rates-clear-undo'))) && await H.shown(w, J('rates-clear-open')),
    { restored, undoNote, rows: await H.text(w, ROOT + ' [data-journey="offer-tools-host"]').then(t => t.slice(0, 500)) });
  await qa.shots(w, 'rates-restored', J('rates-toggle'));
}

/* (마) 장부를 읽지 못한 채 만든 초안(12-19). 장부가 돌아오면 저장한 가격표와 대조하지 않은 초안을 숨기되, 바뀌었다고 하지 않고 불러왔다고 말한다.
   임시 폴더의 장부 파일을 잠시 읽을 수 없는 글로 바꿔 두고 앱을 다시 연다 */
async function dealUnreadBookFlow(h, qa) {
  const { check, pressReachable, poll, wait } = h;
  const { J } = qa;
  const H = dealHands(h, qa);
  const folder = path.join(qa.svc.userData, 'SolioCanon');
  const rel = fs.readdirSync(folder, { recursive: true }).map(String).find(p => p.endsWith('practice-v1.json'));
  if (!rel) { check('deal(마) finds the saved book file', false, {}); return; }
  const file = path.join(folder, rel), bytes = fs.readFileSync(file);
  fs.writeFileSync(file, '{');
  try {
    const e = await qa.enter();
    const w = e.w;
    const s = await qa.goShop(w);
    const failed = await poll(() => H.text(w, H.D('task-badge')), t => t.includes('조회 실패'), { timeout: 20000, every: 200, hold: 300 });
    await qa.fill(w, { product: '홍보 영상', price: '420000', unit: '편', qty: '2', inquiry: '홍보 영상 2편 부탁드립니다. 2027년 2월 20일까지 가능할까요?' });
    const d = await H.draft(w);
    check('deal(마) a draft can still be made while the saved book cannot be read', s.v.paid && failed.includes('조회 실패') && d.ok && d.ops.includes('quote') && /840,000원/.test(d.result), { room: s.room, failed, d });
    await qa.shots(w, 'book-unread', H.D('paid-quote-result'));
    fs.writeFileSync(file, bytes);
    const reload = await pressReachable(w, J('reload-state'));
    const hint = await poll(() => H.draftHint(w), t => t.includes('숨겼습니다'), { timeout: 20000, every: 200, hold: 300 });
    check('deal(마) when the book comes back, the draft made without the rate list is hidden as loaded, never as changed', reload && /^저장한 가격표를 불러와 이전 초안을 숨겼습니다/.test(hint) && !(await H.draftShown(w)), { hint, status: (await qa.look(w)).status });
    await qa.shots(w, 'book-back', H.D('paid-quote-hint'));
    const again = await H.draft(w);
    check('deal(마) the next draft is checked against the saved rate list', again.ok && again.ops.includes('rateQuoteCase') && /840,000원/.test(again.result), again);
    w.win.destroy();
  } finally {
    fs.writeFileSync(file, bytes);
  }
  await wait(200);
}

module.exports = dealFlow;
module.exports.makeDeal = makeDeal;
module.exports.startServices = startServices;
