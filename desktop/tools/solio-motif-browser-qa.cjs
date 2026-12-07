'use strict';
// 솔리오 「내 모티프」 실제 Electron Chromium 브라우저 QA(1440x900 · 390x844).
// 숨은 Electron 창에서 실제 solio-motif-view.mjs + solio-motif.css를 마운트하고
// 3개 탭(성격과 카테고리 · 나 설명서 · AI 연결)을 실제로 클릭·렌더·캡처하며
// 콘솔 오류 0, 막힌 요청 0, 가로 넘침 0, 금지 문구 0을 검증한다.
//   node desktop/tools/solio-motif-browser-qa.cjs <결과 폴더>

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const root = path.resolve(__dirname, '..');
const PREFIX = 'synk-motif-qa-';

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  const out = path.resolve(process.argv[2] || path.join(root, '..', '.tmp', 'solio-motif-qa'));
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  try {
    const run = spawnSync(require('electron'), [__filename, `--profile=${profile}`, `--out=${out}`], {
      cwd: root,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 180000,
    });
    const line = run.stdout?.split(/\r?\n/).find(v => v.startsWith('SYNK_MOTIF_QA '));
    const parsed = line
      ? JSON.parse(line.slice('SYNK_MOTIF_QA '.length))
      : { ok: false, error: run.error?.message || 'NO_RESULT', stderr: run.stderr?.slice(-2000), stdout: run.stdout?.slice(-1000) };
    fs.writeFileSync(path.join(out, 'motif-qa.json'), JSON.stringify(parsed, null, 2) + '\n');
    process.stdout.write(JSON.stringify(parsed, null, 2) + '\n');
    if (!parsed.ok) process.exitCode = 1;
  } finally {
    if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith(PREFIX)) {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }
} else {
  const { app, BrowserWindow, protocol, session, Menu } = require('electron');
  const { createNativeContent } = require('../src/native-content.cjs');
  const { createDesktopSolioMotif } = require('../src/solio-motif-desktop.cjs');

  const arg = name => process.argv.find(v => v.startsWith(`--${name}=`))?.slice(name.length + 3);
  const profile = arg('profile');
  const out = arg('out');

  app.enableSandbox();
  app.setPath('userData', profile);
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
  protocol.registerSchemesAsPrivileged([{ scheme: 'synk-desktop', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
  app.on('window-all-closed', () => {});

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    const checks = [];
    const consoleErrors = [];
    const blockedRequests = [];
    const screenshots = [];

    const homeDir = path.join(profile, 'qa-home');
    const appDataDir = path.join(profile, 'qa-appdata');
    fs.mkdirSync(homeDir, { recursive: true });
    fs.mkdirSync(appDataDir, { recursive: true });

    const auth = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'qa-motif-user', is_adult_verified: true } };
    const motifHost = createDesktopSolioMotif({
      userData: profile,
      homeDir,
      appDataDir,
      platform: process.platform,
      getAuthState: () => auth,
    });
    // 실사용감 있는 초기 데이터 시드
    await motifHost.selectCategory({ categoryId: 'work_chief' });
    await motifHost.declareCore({ slotKey: 'answer_length', value: '결론 3줄 요약과 실행 항목 중심' });
    await motifHost.declareCore({ slotKey: 'decision_style', value: '최악 손실 방어선부터 먼저 확인' });
    await motifHost.upsertOverlay({ guideDomain: 'work_finance', slotKey: 'industry', value: '1인 AI 자동화 스튜디오' });
    await motifHost.updateConsent({ sensitiveDerivedConsent: true });
    await motifHost.bindMcp({ hostId: 'claude_cli' });

    const ses = session.fromPartition(`motif-qa-${Date.now()}`);
    ses.setPermissionRequestHandler((_c, _p, cb) => cb(false));
    ses.setPermissionCheckHandler(() => false);
    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, cb) => {
      blockedRequests.push(details.url);
      cb({ cancel: true });
    });

    const baseHandler = createNativeContent({ appRoot: root });
    ses.protocol.handle('synk-desktop', async request => {
      const url = new URL(request.url);
      if (url.pathname === '/motif-qa.html') {
        const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
          <title>SYNK Motif QA</title>
          <link rel="stylesheet" href="./solio-motif.css">
          <style>html,body{margin:0;padding:0;background:#000;color:#F3F1EC;min-height:100vh}</style>
          </head><body><script type="module">
          import { mountSolioMotif } from './solio-motif-view.mjs';
          window.__motifMounted = mountSolioMotif({ doc: document, api: window.__motifApi, onClose: () => {} });
          window.__motifMounted.open();
          </script></body></html>`;
        return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      return baseHandler(request);
    });

    const { ipcMain } = require('electron');
    ipcMain.handle('qa:motif-snapshot', (_e, input) => motifHost.snapshot(input));
    ipcMain.handle('qa:motif-act', (_e, action, input) => motifHost[action](input));

    const preloadPath = path.join(profile, 'motif-qa-preload.cjs');
    fs.writeFileSync(preloadPath, `'use strict';
      const { contextBridge, ipcRenderer } = require('electron');
      contextBridge.exposeInMainWorld('__motifApi', Object.freeze({
        snapshot: input => ipcRenderer.invoke('qa:motif-snapshot', input),
        act: (action, input) => ipcRenderer.invoke('qa:motif-act', action, input),
        onChanged: () => () => {},
      }));
    `);

    const wait = ms => new Promise(r => setTimeout(r, ms));

    async function captureViewport(name, width, height) {
      const win = new BrowserWindow({
        width,
        height,
        useContentSize: true,
        show: false,
        frame: false,
        backgroundColor: '#000000',
        webPreferences: {
          preload: preloadPath,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          session: ses,
          backgroundThrottling: false,
        },
      });
      if (win.getContentSize().join('x') !== `${width}x${height}`) win.setContentSize(width, height);
      win.webContents.on('console-message', d => { if (d.level === 'error') consoleErrors.push(String(d.message).slice(0, 300)); });

      await win.loadURL('synk-desktop://platform/motif-qa.html');
      await wait(700);

      for (const [tabKey, label] of [['persona', '성격과 카테고리'], ['guide', '나 설명서'], ['connect', 'AI 연결']]) {
        await win.webContents.executeJavaScript(`(() => {
          const btns = [...document.querySelectorAll('dialog.sm .oss-track button')];
          const target = btns.find(b => b.textContent.trim() === ${JSON.stringify(label)});
          if (target) target.click();
          return !!target;
        })()`);
        await wait(350);

        if (tabKey === 'connect') {
          await win.webContents.executeJavaScript(`(() => {
            const b = [...document.querySelectorAll('dialog.sm button')].find(x => x.textContent.trim() === '미리보기');
            if (b) b.click();
            return !!b;
          })()`);
          await wait(350);
        }

        const metrics = await win.webContents.executeJavaScript(`(() => {
          const dlg = document.querySelector('dialog.sm');
          const shell = document.querySelector('dialog.sm .sm-shell');
          const txt = dlg ? dlg.innerText : '';
          return {
            open: !!dlg && dlg.open,
            scrollW: shell ? shell.scrollWidth : 0,
            clientW: shell ? shell.clientWidth : 0,
            overflowX: shell ? shell.scrollWidth - shell.clientWidth : 0,
            hasBanned: /[·—]|Claude\\s*Code/i.test(txt),
            textLen: txt.length,
          };
        })()`);

        const shotFile = path.join(out, `motif-${name}-${tabKey}.png`);
        const img = await win.webContents.capturePage();
        fs.writeFileSync(shotFile, img.toPNG());
        screenshots.push(shotFile);

        checks.push({
          name: `${name}:${tabKey}`,
          ok: metrics.open && metrics.overflowX <= 2 && !metrics.hasBanned && metrics.textLen > 60,
          detail: metrics,
        });
      }
      win.destroy();
    }

    await captureViewport('1440', 1440, 900);
    await captureViewport('390', 390, 844);

    motifHost.dispose();
    const ok = checks.every(c => c.ok) && consoleErrors.length === 0 && blockedRequests.length === 0;
    process.stdout.write('SYNK_MOTIF_QA ' + JSON.stringify({ ok, checks, consoleErrors, blockedRequests, screenshots }) + '\n');
    app.exit(ok ? 0 : 1);
  });
}
