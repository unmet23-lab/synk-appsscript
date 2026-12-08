'use strict';
// 솔리오 「내 모티프」 실제 Electron Chromium 브라우저 QA(1440x900 · 390x844).
// 숨은 Electron 창에서 실제 solio-motif-view.mjs + solio-motif.css를 마운트하고
// 3개 탭(성격과 카테고리 · 나 설명서 · AI 연결)을 실제로 클릭·렌더·캡처하며
// 콘솔 오류 0, 막힌 요청 0, 가로 넘침 0, 금지 문구 0을 검증한다.
// 2단계: AI 연결 탭의 실행 환경 한 줄, 「서버 동기화와 암호화」, 「웹 AI 원격 MCP 연결」 구역을
// 실제 호스트 스냅샷과 네트워크 없는 가짜 2단계 상태(동기화 완료, 원격 발급, 종단간 잠금)로 렌더링하고 검사한다.
// 원격 시크릿 복사 단추는 누르지 않는다(이 PC 클립보드에 가짜 시크릿을 남기지 않기 위해).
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
    // 2단계 가짜 상태(네트워크 0건): scenario가 정해지면 실제 스냅샷 위에 2단계 필드를 덮어 쓴다
    const QA_SECRET = 'smfs_QA' + 'x'.repeat(40);
    const QA_PASS = 'qa recovery passphrase 2026';
    const QA_URL = 'https://workspace.synk.im/api/native/solio/motif/mcp';
    const longItems = [
      { tokenId: 'tokQAgem1', clientId: 'smfc_0123456789abcdef01234567', label: 'gemini_web', destinationKey: 'remote_mcp:gemini_web', createdAt: null, lastUsedAt: null },
      { tokenId: 'tokQAcus1', clientId: 'smfc_fedcba9876543210fedcba98', label: 'custom', destinationKey: 'remote_mcp:custom:tokQAcus1', createdAt: null, lastUsedAt: null },
    ];
    const SCENARIOS = {
      remote: {
        sync_state: { enabled: true, status: 'synced', revision: 4, mode: 'server_encrypted', last_synced_at: '2026-12-07T00:00:00Z', last_error: null, pending_remote_wipe: false },
        encryption: { status: 'os_delegated', policy: 'qa', local_delegated_hosts: ['claude_cli'], kid: 'qa', e2e_enabled: false, e2e_locked: false },
        remote_mcp: { available: true, blocked_reason: null, items: longItems },
      },
      e2eLocked: {
        sync_state: { enabled: true, status: 'e2e_passphrase_required', revision: 4, mode: 'client_sealed', last_synced_at: null, last_error: 'E2E_PASSPHRASE_REQUIRED', pending_remote_wipe: false },
        encryption: { status: 'os_solo', policy: 'qa', local_delegated_hosts: [], kid: 'qa', e2e_enabled: true, e2e_locked: true },
        remote_mcp: { available: false, blocked_reason: 'e2e', items: [] },
      },
    };
    let scenario = null;
    let qaState = null;
    let passSeen = 0;
    const decorate = snap => (scenario && snap && snap.ok ? { ...snap, ...qaState } : snap);
    const fakeActs = {
      manageRemoteMcp: async input => {
        if (input?.action === 'issue') {
          const tok = { tokenId: 'tokQAnew1', clientId: 'smfc_aaaaaaaaaaaaaaaaaaaaaaaa', label: input.label, destinationKey: input.label === 'custom' ? 'remote_mcp:custom:tokQAnew1' : `remote_mcp:${input.label}`, createdAt: null, lastUsedAt: null };
          qaState = { ...qaState, remote_mcp: { ...qaState.remote_mcp, items: [...qaState.remote_mcp.items.filter(i => i.label !== tok.label || tok.label === 'custom'), tok].slice(-5) } };
          return { ...decorate(await motifHost.snapshot(input)), remote_issued: { ...tok, clientSecret: QA_SECRET, mcpUrl: QA_URL } };
        }
        if (input?.action === 'revoke') {
          qaState = { ...qaState, remote_mcp: { ...qaState.remote_mcp, items: qaState.remote_mcp.items.filter(i => i.tokenId !== input.tokenId) } };
        }
        return decorate(await motifHost.snapshot(input));
      },
      unlockE2eSync: async input => {
        if (input?.passphrase === QA_PASS) passSeen++;
        qaState = {
          ...qaState,
          sync_state: { ...qaState.sync_state, status: 'synced', last_error: null },
          encryption: { ...qaState.encryption, e2e_locked: false },
        };
        return decorate(await motifHost.snapshot(input));
      },
      syncNow: async input => decorate(await motifHost.snapshot(input)),
      setCloudSync: async input => decorate(await motifHost.snapshot(input)),
    };
    ipcMain.handle('qa:motif-snapshot', async (_e, input) => decorate(await motifHost.snapshot(input)));
    ipcMain.handle('qa:motif-act', async (_e, action, input) => {
      if (scenario && fakeActs[action]) return fakeActs[action](input);
      return decorate(await motifHost[action](input));
    });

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
    const P2 = {
      syncHeading: '서버 동기화와 암호화',
      remoteHeading: '웹 AI 원격 MCP 연결',
      runtime: ['실행 환경: 솔리오 내장 Node 런타임 사용 중', '실행 환경: 이 PC의 Node.js 사용 중', '실행 환경: 개발용 Electron 런타임 사용 중', '실행 환경: Node.js가 없어 브리프 카드 복사를 안내합니다.'],
      syncStates: ['동기화 완료', '동기화 중', '동기화 대기 중', '동기화 꺼짐', '동기화 오류'],
      encStates: ['기기 암호화 단독 잠금', '기기 암호화 잠금 (연결된 로컬 AI에 복호화 열쇠 위임)', '종단간 암호화 동기화', '로컬 기본 보호'],
    };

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

        const metrics = await readMetrics(win);

        await flushFrame(win);
        const shotFile = path.join(out, `motif-${name}-${tabKey}.png`);
        const img = await win.webContents.capturePage();
        fs.writeFileSync(shotFile, img.toPNG());
        screenshots.push(shotFile);

        const p2ok = tabKey !== 'connect' || (
          metrics.text.includes(P2.syncHeading)
          && metrics.text.includes(P2.remoteHeading)
          && P2.runtime.some(t => metrics.text.includes(t))
          && P2.syncStates.some(t => metrics.text.includes(t))
          && P2.encStates.some(t => metrics.text.includes(t))
        );
        checks.push({
          name: `${name}:${tabKey}`,
          ok: metrics.open && metrics.overflowX <= 2 && !metrics.hasBanned && metrics.textLen > 60 && p2ok,
          detail: { ...metrics, text: undefined, phase2: tabKey === 'connect' ? p2ok : undefined },
        });
      }

      await phase2Scenarios(win, name);
      win.destroy();
    }

    async function readMetrics(win) {
      return win.webContents.executeJavaScript(`(() => {
        const dlg = document.querySelector('dialog.sm');
        const shell = document.querySelector('dialog.sm .sm-shell');
        const txt = dlg ? dlg.innerText : '';
        const inputs = [...document.querySelectorAll('dialog.sm input')].map(i => i.value).join('\\n');
        return {
          open: !!dlg && dlg.open,
          scrollW: shell ? shell.scrollWidth : 0,
          clientW: shell ? shell.clientWidth : 0,
          overflowX: shell ? shell.scrollWidth - shell.clientWidth : 0,
          hasBanned: /[·—]|Claude\\s*Code/i.test(txt),
          textLen: txt.length,
          text: txt,
          inputs,
          passType: document.querySelector('dialog.sm .sm-pass')?.type || null,
        };
      })()`);
    }

    const clickText = (win, text) => win.webContents.executeJavaScript(`(() => {
      const b = [...document.querySelectorAll('dialog.sm button')].find(x => x.textContent.trim() === ${JSON.stringify(text)} && !x.disabled);
      if (b) b.click();
      return !!b;
    })()`);

    async function reopenAtConnect(win) {
      await win.webContents.executeJavaScript(`(() => { window.__motifMounted.close(); window.__motifMounted.open(); return true; })()`);
      await wait(500);
      await clickText(win, 'AI 연결');
      await wait(350);
    }

    async function flushFrame(win) {
      await win.webContents.executeJavaScript(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      try { win.webContents.invalidate(); } catch { /* ignore */ }
      await wait(120);
      await win.webContents.executeJavaScript(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    }

    async function shot(win, file, selector) {
      let scrolled = null;
      if (selector) {
        scrolled = await win.webContents.executeJavaScript(`(() => {
          const shell = document.querySelector('dialog.sm .sm-shell');
          const n = document.querySelector(${JSON.stringify(selector)});
          if (!shell || !n) return null;
          const sr = shell.getBoundingClientRect();
          const nr = n.getBoundingClientRect();
          shell.scrollTop = Math.max(0, Math.round(shell.scrollTop + (nr.top - sr.top) - 16));
          return { scrollTop: shell.scrollTop, targetTop: Math.round(n.getBoundingClientRect().top - sr.top) };
        })()`);
      }
      await flushFrame(win);
      const shotFile = path.join(out, file);
      const img = await win.webContents.capturePage();
      fs.writeFileSync(shotFile, img.toPNG());
      screenshots.push(shotFile);
      return scrolled;
    }

    async function phase2Scenarios(win, name) {
      const baseOk = m => m.open && m.overflowX <= 2 && !m.hasBanned;

      // ① 동기화 완료 + 로컬 위임 암호화 + 원격 목록 두 개 → 클로드 웹 발급(시크릿은 화면에 0건)
      scenario = 'remote';
      qaState = JSON.parse(JSON.stringify(SCENARIOS.remote));
      await reopenAtConnect(win);
      let m = await readMetrics(win);
      await shot(win, `motif-${name}-p2-sync.png`, 'dialog.sm .sm-sync');
      checks.push({
        name: `${name}:p2-sync`,
        ok: baseOk(m) && m.text.includes('동기화 완료') && m.text.includes('기기 암호화 잠금 (연결된 로컬 AI에 복호화 열쇠 위임)') && m.text.includes('지금 동기화') && m.text.includes('암호화 키 다시 발급') && m.passType === 'password',
        detail: { overflowX: m.overflowX, hasBanned: m.hasBanned, passType: m.passType },
      });
      const pickedClaude = await clickText(win, 'Claude 웹');
      await wait(200);
      const issued = await clickText(win, '원격 연결 정보 발급');
      await wait(450);
      m = await readMetrics(win);
      await shot(win, `motif-${name}-p2-remote.png`, 'dialog.sm .sm-remote');
      checks.push({
        name: `${name}:p2-remote-issue`,
        ok: baseOk(m) && pickedClaude && issued
          && m.text.includes(QA_URL) && m.text.includes('서버 주소 복사') && m.text.includes('클라이언트 ID 복사') && m.text.includes('시크릿 복사')
          && m.text.includes('이 원격 AI에 관계와 가치관 전달 허용') && m.text.includes('원격 연결 끄기')
          && !m.text.includes(QA_SECRET) && !m.inputs.includes(QA_SECRET),
        detail: { overflowX: m.overflowX, hasBanned: m.hasBanned, secretInText: m.text.includes(QA_SECRET) },
      });
      // 창을 닫았다 열면 발급 정보(주소, 시크릿 복사 단추)가 사라진다
      await reopenAtConnect(win);
      m = await readMetrics(win);
      checks.push({
        name: `${name}:p2-remote-dropped-on-close`,
        ok: baseOk(m) && !m.text.includes('시크릿 복사') && !m.text.includes(QA_URL),
        detail: { overflowX: m.overflowX },
      });

      // ② 새 기기 종단간 잠금: 복구 암호 칸(password) → 잠금 해제 → 칸과 화면에 평문 0건
      scenario = 'e2eLocked';
      qaState = JSON.parse(JSON.stringify(SCENARIOS.e2eLocked));
      passSeen = 0;
      await reopenAtConnect(win);
      m = await readMetrics(win);
      await shot(win, `motif-${name}-p2-e2e-locked.png`, 'dialog.sm .sm-sync');
      const lockedOk = baseOk(m) && m.text.includes('동기화 오류') && m.text.includes('복구 암호로 잠금 해제') && m.passType === 'password'
        && m.text.includes('종단간 암호화가 켜져 있어 웹 원격 MCP를 사용할 수 없습니다.');
      await win.webContents.executeJavaScript(`(() => { const i = document.querySelector('dialog.sm .sm-pass'); if (i) { i.value = ${JSON.stringify(QA_PASS)}; } return !!i; })()`);
      const unlocked = await clickText(win, '복구 암호로 잠금 해제');
      await wait(450);
      const after = await readMetrics(win);
      checks.push({
        name: `${name}:p2-e2e-unlock`,
        ok: lockedOk && unlocked && passSeen === 1 && baseOk(after)
          && !after.text.includes(QA_PASS) && !after.inputs.includes(QA_PASS)
          && after.text.includes('종단간 암호화 끄기') && after.text.includes('동기화 완료'),
        detail: { lockedOk, unlocked, passSeen, overflowX: after.overflowX, passInText: after.text.includes(QA_PASS) },
      });

      scenario = null;
      qaState = null;
    }

    await captureViewport('1440', 1440, 900);
    await captureViewport('390', 390, 844);

    motifHost.dispose();
    const ok = checks.every(c => c.ok) && consoleErrors.length === 0 && blockedRequests.length === 0;
    process.stdout.write('SYNK_MOTIF_QA ' + JSON.stringify({ ok, checks, consoleErrors, blockedRequests, screenshots }) + '\n');
    app.exit(ok ? 0 : 1);
  });
}
