'use strict';
// 솔리오 치프 방 실제 Electron Chromium 브라우저 QA(1440x900 · 390x844).
// 숨은 Electron 창에서 실제 solio-chief-view.mjs + solio-chief.css를 앱과 같은 대화 창(dialog) 방식으로 마운트하고
// ① 핵심 4상태(계획 · 긴 대상 확인 카드 · 결과 미확정 복구 · 최종 브리프)마다 가로 넘침 0 · 글자 잘림 0 · 금지어 0을 재고
// ② 키보드(기본 초점 「이번엔 건너뛰기」 · Tab · Escape)와 닫은 뒤 초점 복귀를 보고
// ④ 빠른 시작에서 맡을 부서가 여럿일 때 서는 고르는 줄(1440 · 390)을 같은 잣대로 재고, 초점 · Escape · 고른 부서로 계획을 본다(7회차 A4 · GA9)
// ③ 실제 데스크톱 호스트(createSolioChiefHost, 임시 userData)를 앱과 같은 solio-chief:* 9채널 + solio-chief:progress IPC와
//    실제 preload.cjs의 solioChief 다리(원문을 그대로 떼어 쓴다)로 이어 방 진입 → 계획 → 승인 → 완료 브리프 → 닫기를 한 번 왕복한다.
// 하위 부서 기능은 네트워크 없는 가짜 snapshot · act만 쓴다. 콘솔 오류 0건 · 막힌 외부 요청 0건도 함께 본다.
// 결과는 「SYNK_CHIEF_QA <json>」 한 줄로 내고 통과 0 · 실패 1로 끝난다.
//   node desktop/tools/solio-chief-browser-qa.cjs [결과 폴더]

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const root = path.resolve(__dirname, '..');
const PREFIX = 'synk-chief-qa-';
const TAG = 'SYNK_CHIEF_QA ';

// Electron을 Node로 돌린 경우(ELECTRON_RUN_AS_NODE=1 electron ...)도 자식 Electron 앱으로 다시 띄운다
if (!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE) {
  const { spawnSync } = require('node:child_process');
  const out = path.resolve(process.argv[2] || path.join(root, '..', '.tmp', 'solio-chief-qa'));
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  let parsed;
  try {
    let electron = null;
    try { electron = require('electron'); } catch (e) { parsed = { ok: false, error: 'ELECTRON_MISSING', detail: String(e?.message || e).slice(0, 300) }; }
    if (electron) {
      // Electron 안의 Node(ELECTRON_RUN_AS_NODE)에서 불러도 하위 Electron은 앱으로 뜨게 한다
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;
      const run = spawnSync(electron, [__filename, `--profile=${profile}`, `--out=${out}`], { cwd: root, env, encoding: 'utf8', windowsHide: true, timeout: 240000 });
      const line = run.stdout?.split(/\r?\n/).find(v => v.startsWith(TAG));
      parsed = line ? JSON.parse(line.slice(TAG.length))
        : { ok: false, error: run.error?.message || 'NO_RESULT', stderr: run.stderr?.slice(-2000), stdout: run.stdout?.slice(-1000) };
    }
    fs.writeFileSync(path.join(out, 'chief-qa.json'), JSON.stringify(parsed, null, 2) + '\n');
  } finally {
    if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith(PREFIX)) {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }
  process.stdout.write(TAG + JSON.stringify(parsed) + '\n');
  process.exitCode = parsed.ok ? 0 : 1;
} else {
  const { app, BrowserWindow, protocol, session, Menu, ipcMain } = require('electron');
  const { createNativeContent } = require('../src/native-content.cjs');
  const { createSolioChiefHost } = require('../src/solio-chief-host.cjs');

  const arg = name => process.argv.find(v => v.startsWith(`--${name}=`))?.slice(name.length + 3);
  const profile = arg('profile');
  const out = arg('out');

  app.enableSandbox();
  app.setPath('userData', profile);
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
  protocol.registerSchemesAsPrivileged([{ scheme: 'synk-desktop', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
  app.on('window-all-closed', () => {});

  const BANNED = /[·—–]|Claude\s*Code|지휘|관문|불가역|오케스트레이터|플래너|벤치마크|토큰|모티프|칸/u;
  const RUN_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const wait = ms => new Promise(r => setTimeout(r, ms));

  /* ── 고정 장면(가짜 본체 답) ── */
  const step = o => ({ stepId: 's1', title: '경쟁사 기록 확인', capability: 'competitors', departmentId: 'dmkt01', method: 'snapshot', action: null, actionKind: 'read', requiresApproval: false,
    sensitivity: '업무·강점', thirdParty: false, status: 'planning', error: null, dependsOn: [], estimatedMinutes: 1, estimatedCost: 'none', summary: null,
    nav: { capability: 'competitors', departmentId: 'dmkt01' }, approval: null, approvalNeedsRefresh: false, ...o });
  const run = (status, steps, o = {}) => ({ runId: RUN_ID, status, planVersion: 1, template: null, goalPreview: null, steps, brief: null, completedArtifacts: [], sensitivity: '업무·강점',
    thirdParty: false, caution: false, canAcknowledge: false, canExport: false, submittedCount: 0, dispatchedCount: 0, metrics: { opened: false, adopted: false, zeroEdit: false }, note: null, ...o });
  const LONG_TO = 'very.long.customer.name.' + 'a'.repeat(160) + '@example-company-with-a-long-domain.co.kr';
  const LONG_SUBJECT = 'Re: ' + '견적과 납기 일정에 관한 문의 '.repeat(20);
  const LONG_BODY = ('안녕하세요. 문의 주신 견적과 납기 일정을 정리해 드립니다. ' + 'x'.repeat(160) + '\n').repeat(30);
  const mailStep = o => step({ stepId: 's3', title: '확인한 답장 메일 보내기', capability: 'auto-reply', method: 'act', action: 'draft-send', actionKind: 'irreversible', requiresApproval: true,
    sensitivity: '민감', thirdParty: true, ...o });
  const planSteps = [
    step(), step({ stepId: 's2', title: '공모전 후보 확인', capability: 'contests', departmentId: 'dplan01' }),
    step({ stepId: 's4', title: '시장 수요 자료 확인', capability: 'market-demand', departmentId: 'dplan01' }),
    step({ stepId: 's5', title: '사업계획서 심사 결과 확인', capability: 'bizplan', departmentId: 'dplan01' }),
    mailStep({}),
  ];
  const SCENES = {
    plan: run('planning', planSteps, { sensitivity: '민감', thirdParty: true }),
    approval: run('awaiting_approval', [step({ status: 'completed', summary: '경쟁사 확인을 마쳤습니다' }), mailStep({ status: 'awaiting_approval',
      approval: { token: 'tok-qa-1', expiresAt: Date.now() + 300000, planVersion: 1, positive: 'mail', targetSummary: { kind: 'mail', to: LONG_TO, from: 'owner@shop.example', subject: LONG_SUBJECT, body: LONG_BODY } } }),
    step({ stepId: 's6', title: '선택한 파일 정리', capability: 'harness-clean', departmentId: 'ddev01', status: 'planning', requiresApproval: true, actionKind: 'irreversible' })], { sensitivity: '민감', thirdParty: true }),
    unknown: run('outcome_unknown', [step({ status: 'completed' }), mailStep({ status: 'outcome_unknown', error: 'OUTCOME_UNKNOWN' })], { canAcknowledge: true, sensitivity: '민감', thirdParty: true,
      completedArtifacts: [{ capability: 'competitors', departmentId: 'dmkt01', label: '경쟁사' }] }),
    brief: run('completed', [step({ status: 'completed', summary: '공모전 후보 2건' }), step({ stepId: 's2', status: 'completed', capability: 'contests', departmentId: 'dplan01', summary: '공모전 후보 12건' })], {
      template: 'ch-morning-triage', canExport: true,
      brief: { conclusion: '3단계를 모두 마쳤습니다. ' + '확인을 기다리는 답장 초안 3건, 경쟁사 가격 변화 2건, 공모전 후보 12건. '.repeat(4),
        artifacts: [{ capability: 'auto-reply', departmentId: 'dmkt01', label: '자동 답장 비서' }, { capability: 'competitors', departmentId: 'dmkt01', label: '경쟁사' }, { capability: 'contests', departmentId: 'dplan01', label: '공모전 조사관' }],
        checklist: ['자동 답장 비서 방에서 답장 초안을 확인합니다', '경쟁사 방에서 바뀐 가격과 조건을 살펴봅니다', '공모전 조사관 방에서 마감이 가까운 공고를 고릅니다'] },
      completedArtifacts: [] }),
  };
  const SNAP = active => ({ ok: true, compartment: 'company', busy: false, active, recent: active ? [active] : [], aggregates: { visits14: 4, completed14: 2, from: '2026-11-25', to: '2026-12-08' },
    wipe: { compartmentToken: 'ct', memberToken: 'mt', pending: false }, templates: [] });
  // 맡을 부서가 여럿인 빠른 시작(긴 부서 이름은 좁은 화면에서 줄을 바꾸는지 본다)
  const CHOICE = { ok: false, code: 'CHIEF_DEPARTMENT_CHOICE', choices: [
    { capability: 'branding', name: '브랜딩 시안', departments: [{ id: 'dmkt01', name: '마케팅부' }, { id: 'dplan01', name: '기획부' }, { id: 'ddes01', name: '브랜드 경험 디자인 스튜디오 본부' }] },
    { capability: 'homepage', name: '홈페이지 제작', departments: [{ id: 'dplan01', name: '기획부' }, { id: 'ddev01', name: '개발부' }] },
  ] };
  let scene = null, choicePlanned = false;
  const fakeCalls = [], fakePlans = [];
  ipcMain.handle('qa:chief-fake', async (_e, name, input) => {
    fakeCalls.push(name);
    if (name === 'snapshot' && scene === 'choice') return SNAP(choicePlanned ? SCENES.plan : null);
    if (name === 'snapshot') return SNAP(SCENES[scene] || null);
    if (name === 'plan' && scene === 'choice') { fakePlans.push(input); if (!input?.departmentPick) return CHOICE; choicePlanned = true; return { ok: true, run: SCENES.plan }; }
    if (name === 'decideGate') return { ok: true, run: SCENES.approval };
    // 본체처럼 「수정 후 사용」은 채택(adopted)으로 돌려주지 않는다
    if (name === 'recordReviewMetrics') return { ok: true, counted: false, run: SCENES.brief };
    return { ok: false, code: 'NOT_AVAILABLE' };
  });

  /* ── 실제 데스크톱 호스트(임시 userData · 가짜 하위 기능) ── */
  const auth = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'qa-chief-user' } };
  const officeCalls = [];
  const office = {
    async snapshot(_a, input) {
      officeCalls.push(['snapshot', input.feature]);
      const base = { ok: true, feature: input.feature, departmentId: input.departmentId, progress: null };
      if (input.feature === 'auto-reply') return { ...base, drafts: [], pendingCount: 3, running: false, mailSend: { connections: [] } };
      if (input.feature === 'competitors') return { ...base, read: { items: [{ name: 'A' }, { name: 'B' }] }, state: 'idle', task: null };
      if (input.feature === 'contests') return { ...base, read: { items: Array.from({ length: 12 }, (_, i) => ({ i })) }, last: 1, running: false };
      return { ...base };
    },
    async act(_a, input) { officeCalls.push(['act', input.feature, input.action]); return { ok: true }; },
  };
  let progressTarget = null;
  const chiefHost = createSolioChiefHost({
    userData: profile, getAuthState: () => auth, office, appRoot: root,
    departments: async () => [{ id: 'dmkt01', name: '마케팅부' }, { id: 'dplan01', name: '기획부' }],
    motifBrief: async () => ({ degraded_no_brief: true }),
    onProgress: p => { try { if (progressTarget && !progressTarget.isDestroyed()) progressTarget.send('synk:solio-chief-progress', p); } catch { /* 창이 닫혔다 */ } },
  });
  // 앱(main.cjs)과 같은 채널 이름으로 실제 호스트를 건다
  const realCalls = [];
  for (const [name, channel] of Object.entries(chiefHost.channelByMethod)) {
    ipcMain.handle(channel, async (_e, input) => { realCalls.push(name); return chiefHost[name](input); });
  }
  /* 실제 preload.cjs의 solioChief 다리 원문(9채널 + onProgress)을 그대로 떼어 온다 */
  const preloadSrc = fs.readFileSync(path.join(root, 'src', 'preload.cjs'), 'utf8');
  const bridgeStart = preloadSrc.indexOf('solioChief:(()=>{');
  const bridgeEnd = bridgeStart < 0 ? -1 : preloadSrc.indexOf('})(),', bridgeStart);
  const realBridge = bridgeStart < 0 || bridgeEnd < 0 ? null : preloadSrc.slice(bridgeStart + 'solioChief:'.length, bridgeEnd + 4);

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    const checks = [];
    const consoleErrors = [];
    const blockedRequests = [];
    const screenshots = [];

    const ses = session.fromPartition(`chief-qa-${Date.now()}`);
    ses.setPermissionRequestHandler((_c, _p, cb) => cb(false));
    ses.setPermissionCheckHandler(() => false);
    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, cb) => {
      blockedRequests.push(details.url);
      cb({ cancel: true });
    });
    const baseHandler = createNativeContent({ appRoot: root });
    ses.protocol.handle('synk-desktop', async request => {
      const url = new URL(request.url);
      if (url.pathname === '/chief-qa.html') {
        const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
          <title>SYNK Chief QA</title>
          <link rel="stylesheet" href="./solio-chief.css">
          <style>html,body{margin:0;padding:0;background:#000;color:#F3F1EC;min-height:100vh}#opener{margin:12px}</style>
          </head><body><button id="opener" type="button">솔리오 치프 열기</button><script type="module">
          import { mountSolioChief } from './solio-chief-view.mjs';
          const mode = new URL(location.href).searchParams.get('mode') === 'real' ? 'real' : 'fake';
          window.__chiefNav = [];
          window.__chiefClosed = 0;
          window.__chief = mountSolioChief({ doc: document, api: mode === 'real' ? window.__chiefReal : window.__chiefFake,
            onClose: () => { window.__chiefClosed++; }, onNavigateFeature: nav => { window.__chiefNav.push(nav); } });
          document.getElementById('opener').addEventListener('click', () => window.__chief.open());
          window.__chiefReady = true;
          </script></body></html>`;
        return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      return baseHandler(request);
    });

    const NAMES = ['snapshot', 'plan', 'approvePlan', 'decideGate', 'acknowledgeOutcome', 'cancel', 'recordReviewMetrics', 'exportBenchmarkDraft', 'wipe'];
    const preloadPath = path.join(profile, 'chief-qa-preload.cjs');
    fs.writeFileSync(preloadPath, `'use strict';
      const { contextBridge, ipcRenderer } = require('electron');
      const NAMES = ${JSON.stringify(NAMES)};
      const bridge = channel => Object.freeze({ ...Object.fromEntries(NAMES.map(n => [n, input => ipcRenderer.invoke(channel, n, input)])), onProgress: () => () => {} });
      const subscribe = (channel, callback) => { if (typeof callback !== 'function') return () => {}; const h = (_e, p) => callback(p); ipcRenderer.on(channel, h); return () => ipcRenderer.removeListener(channel, h); };
      contextBridge.exposeInMainWorld('__chiefFake', bridge('qa:chief-fake'));
      contextBridge.exposeInMainWorld('__chiefReal', ${realBridge || 'null'});
    `);

    const js = (win, code) => win.webContents.executeJavaScript(code);
    async function flushFrame(win) {
      await js(win, `new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      try { win.webContents.invalidate(); } catch { /* 무시 */ }
      await wait(120);
      await js(win, `new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    }
    async function shot(win, file) {
      await flushFrame(win);
      const p = path.join(out, file);
      fs.writeFileSync(p, (await win.webContents.capturePage()).toPNG());
      screenshots.push(p);
    }
    async function until(win, code, ms = 4000) {
      const end = Date.now() + ms;
      while (Date.now() < end) { if (await js(win, code)) return true; await wait(60); }
      return false;
    }
    const clickText = (win, text) => js(win, `(() => {
      const b = [...document.querySelectorAll('dialog.sc button')].find(x => x.textContent.trim() === ${JSON.stringify(text)} && !x.disabled);
      if (b) b.click();
      return !!b;
    })()`);
    /* 가로 넘침 · 글자 잘림 · 금지어를 잰다 */
    const readMetrics = win => js(win, `(() => {
      const dlg = document.querySelector('dialog.sc');
      const shell = document.querySelector('dialog.sc .sc-shell');
      const txt = dlg ? dlg.innerText : '';
      const clipped = [];
      const shellRect = shell ? shell.getBoundingClientRect() : null;
      for (const n of dlg ? dlg.querySelectorAll('*') : []) {
        const cs = getComputedStyle(n);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        if (cs.textOverflow === 'ellipsis') clipped.push({ why: 'ellipsis', cls: n.className });
        // 세로로만 굴러가는 상자(overflow-y: auto)라도 가로가 auto · scroll이 아니면 가로로 넘친 글은 잘린 것이다
        if (n !== shell && !/(auto|scroll)/.test(cs.overflowX) && n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 1) clipped.push({ why: 'clip-x', cls: n.className, ox: cs.overflowX, oy: cs.overflowY, sw: n.scrollWidth, cw: n.clientWidth });
        const cls = String(n.className || '');
        // 긴 대상 글 상자는 가로로 넘치면(가로 굴림 포함) 잘린 것이다. 버튼 · 알약은 세로로 잘리면 안 된다
        if (/(^|\\s)sc-pre(\\s|$)/.test(cls) && n.scrollWidth > n.clientWidth + 1) clipped.push({ why: 'pre-x', cls, ox: cs.overflowX, sw: n.scrollWidth, cw: n.clientWidth });
        if ((n.tagName === 'BUTTON' || /sc-pill/.test(cls)) && cs.overflowY === 'hidden' && n.scrollHeight > n.clientHeight + 2) clipped.push({ why: 'clip-y', cls, sh: n.scrollHeight, ch: n.clientHeight });
        if (n.children.length === 0 && n.textContent.trim() && shellRect) {
          const r = n.getBoundingClientRect();
          if (r.width > 0 && (r.right > shellRect.right + 1 || r.left < shellRect.left - 1)) clipped.push({ why: 'outside', cls: n.className, text: n.textContent.slice(0, 40) });
        }
      }
      return {
        open: !!dlg && dlg.open,
        vw: window.innerWidth, vh: window.innerHeight,
        shellMissing: !shell,
        scrollW: shell ? shell.scrollWidth : 0, clientW: shell ? shell.clientWidth : 0,
        overflowX: shell ? shell.scrollWidth - shell.clientWidth : 0,
        pageOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        // 대화 창과 그 안 상자가 창 너비를 넘지 않는다(카본 검수 CB7)
        inViewport: !!dlg && dlg.getBoundingClientRect().width <= window.innerWidth + 1 && (!shellRect || shellRect.right <= window.innerWidth + 1),
        clipped: clipped.slice(0, 10), clippedCount: clipped.length,
        hasBanned: ${BANNED}.test(txt),
        textLen: txt.length, text: txt,
        active: document.activeElement ? (document.activeElement.id || document.activeElement.textContent.trim().slice(0, 40)) : null,
        state: dlg?.querySelector('.sc-in')?.className || '',
      };
    })()`).then(m => ({ ...m, viewportOk: !!win.__want && m.vw === win.__want.width && m.vh === win.__want.height }));
    /* 화면이 실제로 그려졌고 요청한 창 크기이며 넘침 · 잘림 · 금지어가 없는가(바탕 상자가 없으면 0으로 넘기지 않고 실패) */
    const layoutOk = m => m.viewportOk && m.open && !m.shellMissing && m.overflowX <= 0 && m.pageOverflowX <= 0 && m.inViewport && m.clippedCount === 0 && !m.hasBanned;
    function newWindow(width, height) {
      const win = new BrowserWindow({ width, height, useContentSize: true, show: false, frame: false, backgroundColor: '#000000',
        webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true, session: ses, backgroundThrottling: false } });
      if (win.getContentSize().join('x') !== `${width}x${height}`) win.setContentSize(width, height);
      win.__want = { width, height };
      // 새 Electron은 (details: {level: 'error', message}), 예전 Electron은 (event, level(0~3 숫자), message)로 부른다
      win.webContents.on('console-message', (...args) => {
        const [first, level, message] = args;
        if (first && typeof first === 'object' && typeof first.level === 'string') { if (first.level === 'error') consoleErrors.push(String(first.message).slice(0, 300)); return; }
        if (typeof level === 'number' && level >= 3) consoleErrors.push(String(message).slice(0, 300));
      });
      return win;
    }
    const key = async (win, keyCode, shift = false) => {
      win.webContents.focus();
      const modifiers = shift ? ['shift'] : [];
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
      if (keyCode !== 'Escape') win.webContents.sendInputEvent({ type: 'char', keyCode, modifiers });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
      await wait(150);
    };
    async function openFresh(win, mode) {
      await win.loadURL(`synk-desktop://platform/chief-qa.html?mode=${mode}`);
      await until(win, `window.__chiefReady === true`);
      await js(win, `(() => { const o = document.getElementById('opener'); o.focus(); o.click(); return true; })()`);
      await wait(400);
    }

    /* ① 핵심 4상태 · ② 키보드 */
    async function scenes(name, width, height) {
      const win = newWindow(width, height);
      const closeAt = {}; // 대화 창 오른쪽 위에서 잰 「닫기」 자리(상태마다 같아야 한다)
      for (const s of ['plan', 'approval', 'unknown', 'brief']) {
        scene = s;
        await openFresh(win, 'fake');
        const expect = { plan: ['실행 계획', '이대로 실행'], approval: ['실행 전 확인', '지금 메일 보내기', '이번엔 건너뛰기'], unknown: ['보냈는지 확인하지 못했습니다', '결과 확인 완료'],
          brief: ['결과 한 장', '핵심 결론', '다음 할 일', '성능 측정 초안 저장'] }[s];
        const m = await readMetrics(win);
        await shot(win, `chief-${name}-${s}.png`);
        closeAt[s] = await js(win, `(() => { const d = document.querySelector('dialog.sc').getBoundingClientRect(), b = document.querySelector('dialog.sc [data-fx-act="close"]').getBoundingClientRect(); return [Math.round(d.right - b.right), Math.round(b.top - d.top + document.querySelector('dialog.sc .sc-shell').scrollTop)].join(','); })()`);
        if (s === 'brief') {
          // 아래 끝의 단추 줄과, 「수정 후 사용」을 거듭 눌렀을 때 바뀐 화면을 본다
          await js(win, `(() => { const p = document.querySelector('dialog.sc .sc-shell'); p.scrollTop = p.scrollHeight; return true; })()`);
          await shot(win, `chief-${name}-brief-end.png`);
          const before = fakeCalls.filter(n => n === 'recordReviewMetrics').length;
          await js(win, `(() => { const b = document.querySelector('dialog.sc [data-fx-act="edited"]'); b.click(); b.click(); return true; })()`);
          const said = await until(win, `!!document.querySelector('dialog.sc [data-sc-recorded]') && document.activeElement === document.querySelector('dialog.sc [data-sc-recorded]')`);
          const em = await readMetrics(win);
          await shot(win, `chief-${name}-brief-edited.png`);
          const seen = await js(win, `(() => { const n = document.querySelector('dialog.sc [data-sc-recorded]'), f = document.querySelector('dialog.sc .sc-foot'); if (!n) return null; const r = n.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, foot: f.getBoundingClientRect().top, again: !!document.querySelector('dialog.sc [data-fx-act="edited"]') }; })()`);
          checks.push({ name: `${name}:brief-edited`, ok: said && layoutOk(em) && fakeCalls.filter(n => n === 'recordReviewMetrics').length - before === 1 && !!seen && seen.top >= 0 && seen.bottom <= seen.foot && !seen.again, detail: { said, ...seen, clipped: em.clipped } });
        }
        if (s === 'approval') {
          // 실제로 굴려 보고 움직였는지 본다(넘치기만 하고 굴러가지 않는 상자를 통과시키지 않는다)
          const pos = await js(win, `(() => { const p = document.querySelector('dialog.sc .sc-pre'); if (!p) return null; p.scrollTop = 0; p.scrollTop = 60; const top = p.scrollTop; p.scrollTop = 0; return { sh: p.scrollHeight, ch: p.clientHeight, top }; })()`);
          checks.push({ name: `${name}:approval-body-scrolls`, ok: !!pos && pos.sh > pos.ch && pos.top > 0, detail: pos });
        }
        checks.push({
          name: `${name}:${s}`,
          ok: layoutOk(m) && expect.every(t => m.text.includes(t)),
          detail: { ...m, text: undefined, missing: expect.filter(t => !m.text.includes(t)) },
        });
      }
      checks.push({ name: `${name}:close-place`, ok: new Set(Object.values(closeAt)).size === 1, detail: closeAt });
      // 키보드: 기본 초점은 「이번엔 건너뛰기」, Tab은 긍정 단추로, Escape는 닫고 연 단추로 초점을 돌려준다
      scene = 'approval';
      await openFresh(win, 'fake');
      const first = (await readMetrics(win)).active;
      await key(win, 'Tab');
      const afterTab = (await readMetrics(win)).active;
      await key(win, 'Tab', true);
      const back = (await readMetrics(win)).active;
      await key(win, 'Escape');
      const closed = await js(win, `({ open: document.querySelector('dialog.sc')?.open === true, active: document.activeElement?.id || null, closed: window.__chiefClosed })`);
      checks.push({ name: `${name}:keyboard`, ok: first === '이번엔 건너뛰기' && afterTab === '지금 메일 보내기' && back === '이번엔 건너뛰기' && !closed.open && closed.active === 'opener' && closed.closed === 1,
        detail: { first, afterTab, back, ...closed } });
      // 건너뛰기를 누르면 즉시 잠긴다
      await openFresh(win, 'fake');
      const before = fakeCalls.filter(n => n === 'decideGate').length;
      const locked = await js(win, `(() => {
        const s = document.querySelector('dialog.sc [data-sc-skip]'); if (!s) return false; s.click(); s.click();
        const gates = [...document.querySelectorAll('dialog.sc [data-fx-act="gate"]')];
        return gates.length > 0 && gates.every(b => b.disabled);
      })()`);
      await wait(300);
      checks.push({ name: `${name}:skip-lock`, ok: locked && fakeCalls.filter(n => n === 'decideGate').length - before === 1, detail: { locked } });
      await js(win, `window.__chief.close()`);
      win.destroy();
    }

    /* ④ 맡을 부서 고르기: 빠른 시작 아래 고르는 줄 · 넘침 · 초점 · Escape는 그 줄만 접기 · 줄마다 고르면 고른 부서로 계획 */
    async function choice(name, width, height) {
      const win = newWindow(width, height);
      scene = 'choice'; choicePlanned = false;
      await openFresh(win, 'fake');
      const opened = await until(win, `document.querySelector('dialog.sc')?.innerText.includes('브랜딩과 홈페이지 초안') === true`);
      const asked = opened && (await clickText(win, '브랜딩과 홈페이지 초안')) && await until(win, `!!document.querySelector('dialog.sc [data-sc-choice]')`);
      const look = await js(win, `(() => {
        const box = document.querySelector('dialog.sc [data-sc-choice]'), first = box?.querySelector('[data-fx-act="choice-pick"]');
        if (box) box.scrollIntoView({ block: 'center' });
        return { alert: !!document.querySelector('dialog.sc .sc-alert'), focus: !!first && document.activeElement === first, rows: box ? box.querySelectorAll('.sc-choice-row').length : 0 };
      })()`);
      const m = await readMetrics(win);
      await shot(win, `chief-${name}-choice.png`);
      await key(win, 'Escape');
      const esc = await js(win, `({ open: document.querySelector('dialog.sc')?.open === true, choice: !!document.querySelector('dialog.sc [data-sc-choice]') })`);
      const again = (await clickText(win, '브랜딩과 홈페이지 초안')) && await until(win, `!!document.querySelector('dialog.sc [data-sc-choice]')`);
      await js(win, `(() => { for (const arg of ['branding|ddes01', 'homepage|ddev01']) document.querySelector('dialog.sc [data-fx-arg="' + arg + '"]')?.click(); return true; })()`);
      const planned = await until(win, `document.querySelector('dialog.sc')?.innerText.includes('이대로 실행') === true && !document.querySelector('dialog.sc [data-sc-choice]')`);
      const sent = fakePlans.at(-1)?.departmentPick || null;
      checks.push({ name: `${name}:choice`,
        ok: asked && layoutOk(m) && look.rows === 2 && look.focus && !look.alert && esc.open && !esc.choice && again && planned && JSON.stringify(sent) === JSON.stringify({ branding: 'ddes01', homepage: 'ddev01' }),
        detail: { ...m, text: undefined, look, esc, again, planned, sent } });
      await js(win, `window.__chief.close()`);
      win.destroy();
      scene = null;
    }
    /* 실제 호스트 · 실제 preload 다리로 고르기: 기획부를 고르면 본체가 그 부서로 계획을 세운다(앞 왕복이 끝난 뒤 돌리고 취소해 둔다) */
    async function realChoice(name, width, height) {
      const win = newWindow(width, height);
      progressTarget = win.webContents;
      const steps = {};
      await openFresh(win, 'real');
      // 앞 왕복이 남긴 결과 한 장이 보이면 「새 목표」로 목표 화면을 연다
      if (await until(win, `document.querySelector('dialog.sc')?.innerText.includes('새 목표') === true`, 2000)) await clickText(win, '새 목표');
      steps.enter = await until(win, `document.querySelector('dialog.sc')?.innerText.includes('브랜딩과 홈페이지 초안') === true`);
      steps.asked = (await clickText(win, '브랜딩과 홈페이지 초안')) && await until(win, `!!document.querySelector('dialog.sc [data-sc-choice]')`);
      // 실제 부서는 마케팅부 · 기획부: 브랜딩은 둘 다 맡을 수 있고, 홈페이지는 기획부 하나뿐이라 묻지 않는다
      steps.oneRow = await js(win, `document.querySelectorAll('dialog.sc .sc-choice-row').length === 1 && !!document.querySelector('dialog.sc [data-fx-arg="branding|dplan01"]')`);
      const m = await readMetrics(win);
      steps.clean = layoutOk(m);
      await shot(win, `chief-${name}-real-choice.png`);
      steps.picked = (await js(win, `(() => { const b = document.querySelector('dialog.sc [data-fx-arg="branding|dplan01"]'); if (!b) return false; b.click(); return true; })()`))
        && await until(win, `document.querySelector('dialog.sc')?.innerText.includes('이대로 실행') === true`);
      await shot(win, `chief-${name}-real-choice-plan.png`);
      const snap = await chiefHost.snapshot({ compartment: 'company' });
      steps.hostPlan = snap.ok && snap.active?.template === 'ch-brand-homepage' && (snap.active.steps || []).map(x => x.departmentId).join() === 'dplan01,dplan01';
      steps.cancel = (await clickText(win, '취소')) && await until(win, `document.querySelector('dialog.sc')?.innerText.includes('이대로 실행') === false`);
      steps.noAct = officeCalls.every(c => c[0] === 'snapshot');
      progressTarget = null;
      checks.push({ name: `${name}:real-choice`, ok: Object.values(steps).every(Boolean), detail: steps });
      await js(win, `window.__chief.close()`);
      win.destroy();
    }

    /* ③ 실제 데스크톱 호스트와 한 번 왕복 */
    async function roundTrip(name, width, height) {
      const win = newWindow(width, height);
      progressTarget = win.webContents;
      const steps = {};
      steps.bridge = !!realBridge;
      steps.bridgeShape = await (async () => {
        await win.loadURL('synk-desktop://platform/chief-qa.html?mode=real');
        await until(win, `window.__chiefReady === true`);
        const keys = await js(win, `window.__chiefReal ? Object.keys(window.__chiefReal).sort() : []`);
        return JSON.stringify(keys) === JSON.stringify([...NAMES, 'onProgress'].sort());
      })();
      await openFresh(win, 'real');
      steps.enter = await until(win, `document.querySelector('dialog.sc')?.innerText.includes('아침 점검') === true`);
      steps.plan = (await clickText(win, '아침 점검')) && await until(win, `document.querySelector('dialog.sc')?.innerText.includes('이대로 실행') === true`);
      let m = await readMetrics(win);
      await shot(win, `chief-${name}-real-plan.png`);
      steps.planClean = layoutOk(m);
      steps.approve = (await clickText(win, '이대로 실행')) && await until(win, `document.querySelector('dialog.sc')?.innerText.includes('결과 한 장') === true`, 15000);
      m = await readMetrics(win);
      await shot(win, `chief-${name}-real-brief.png`);
      steps.briefClean = layoutOk(m) && m.text.includes('핵심 결론');
      steps.close = await clickText(win, '닫기');
      await wait(200);
      const after = await js(win, `({ open: document.querySelector('dialog.sc')?.open === true, active: document.activeElement?.id || null })`);
      steps.closed = !after.open && after.active === 'opener';
      const snap = await chiefHost.snapshot({ compartment: 'company' });
      steps.hostCompleted = snap.ok && snap.recent.some(r => r.status === 'completed' && r.template === 'ch-morning-triage');
      steps.visit = snap.ok && snap.aggregates.visits14 >= 1;
      steps.noIrreversible = officeCalls.every(c => c[0] === 'snapshot');
      // 실제 IPC 채널로 왕복했다(방 진입 · 계획 · 승인)
      steps.ipc = ['snapshot', 'plan', 'approvePlan'].every(n => realCalls.includes(n));
      progressTarget = null;
      checks.push({ name: `${name}:real-roundtrip`, ok: Object.values(steps).every(Boolean), detail: steps });
      win.destroy();
    }

    try {
      await scenes('1440', 1440, 900);
      await scenes('390', 390, 844);
      await choice('1440', 1440, 900);
      await choice('390', 390, 844);
      await roundTrip('1440', 1440, 900);
      await realChoice('1440', 1440, 900);
    } catch (e) {
      checks.push({ name: 'qa-run', ok: false, detail: String(e?.stack || e).slice(0, 800) });
    }
    await chiefHost.settle().catch(() => {});
    const ok = checks.length > 0 && checks.every(c => c.ok) && consoleErrors.length === 0 && blockedRequests.length === 0;
    process.stdout.write(TAG + JSON.stringify({ ok, checks, consoleErrors, blockedRequests, screenshots }) + '\n');
    app.exit(ok ? 0 : 1);
  });
}
