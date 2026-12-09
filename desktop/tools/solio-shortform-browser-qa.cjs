'use strict';
// 가게 숏폼 제작 방 실제 Electron Chromium 브라우저 QA(1440x900 · 390x844).
// 숨은 Electron 창에서 실제 solio-shortform-view.mjs + solio-shortform.css를 앱과 같은 대화 창(dialog) 방식으로 마운트하고
// ① 6개 상태(최초 등록 · 자료 부족 · 진행과 취소 · 글자 수정 · 표시 확인 대기 · 저장 실패)를 긴 가게명 · 두 줄 자막으로 그려
//    가로 넘침 0 · 글자 잘림 0 · 금지어 0 · 5칸 균등 미리보기 · 9:16 재생기 · 콘솔 오류 0을 재고
// ② 실제 데스크톱 호스트(createSolioShortformHost, 임시 userData, 로컬 FFmpeg, Windows 커널 잠금)를 앱과 같은 synk:solio-shortform-* 채널과
//    실제 preload.cjs의 solioShortform 다리(원문을 그대로 떼어 쓴다)로 이어 자료 넣기 → 영상 만들기 → 창 안 재생 → 영상 저장을 한 번 왕복한다.
// 결과는 「SYNK_SHORTFORM_QA <json>」 한 줄로 내고 통과 0 · 실패 1로 끝난다.
//   node desktop/tools/solio-shortform-browser-qa.cjs [결과 폴더] [--electron=<electron 실행 파일>]

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const PREFIX = 'synk-shortform-qa-';
const TAG = 'SYNK_SHORTFORM_QA ';

if (!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE) {
  const { spawnSync } = require('node:child_process');
  const argOut = process.argv.slice(2).find(a => !a.startsWith('--'));
  const out = path.resolve(argOut || path.join(root, '..', '.tmp', 'solio-shortform-qa'));
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  let parsed;
  try {
    let electron = process.argv.find(a => a.startsWith('--electron='))?.slice('--electron='.length) || null;
    if (!electron) { try { electron = require('electron'); } catch (e) { parsed = { ok: false, error: 'ELECTRON_MISSING', detail: String(e?.message || e).slice(0, 300) }; } }
    if (electron) {
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;
      const run = spawnSync(electron, [__filename, `--profile=${profile}`, `--out=${out}`], { cwd: root, env, encoding: 'utf8', windowsHide: true, timeout: 420000 });
      const line = run.stdout?.split(/\r?\n/).find(v => v.startsWith(TAG));
      const cleanExit = run.status === 0 && !run.signal;
      parsed = line ? JSON.parse(line.slice(TAG.length)) : { ok: false, error: run.error?.message || 'NO_RESULT', status: run.status, signal: run.signal, stderr: run.stderr?.slice(-2000), stdout: run.stdout?.slice(-1000) };
      if (!cleanExit) parsed = { ...parsed, ok: false, exitError: { status: run.status, signal: run.signal } };
    }
    fs.writeFileSync(path.join(out, 'shortform-qa.json'), JSON.stringify(parsed, null, 2) + '\n');
  } finally {
    try { if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith(PREFIX)) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* 정리 오류로 결과 출력을 막지 않는다 */ }
  }
  process.stdout.write(TAG + JSON.stringify(parsed) + '\n');
  process.exitCode = parsed.ok ? 0 : 1;
} else {
  const { app, BrowserWindow, protocol, session, Menu, ipcMain } = require('electron');
  const { execFileSync } = require('node:child_process');
  const { createNativeContent } = require('../src/native-content.cjs');
  const { createSolioShortformHost } = require('../src/solio-shortform-host.cjs');

  const arg = name => process.argv.find(v => v.startsWith(`--${name}=`))?.slice(name.length + 3);
  const profile = arg('profile');
  const out = arg('out');
  app.enableSandbox();
  app.setPath('userData', path.join(profile, 'userData'));
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
  app.commandLine.appendSwitch('autoplay-policy', 'user-gesture-required');
  protocol.registerSchemesAsPrivileged([{ scheme: 'synk-desktop', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
  app.on('window-all-closed', () => {});

  const BANNED = /[·—–]|Claude\s*Code|C2PA|BT\.709|LUFS|매니페스트|Brand\s*Kit|벤치마크|렌더|프리셋/u;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const which = name => { try { return execFileSync(process.platform === 'win32' ? 'where' : 'which', [name], { encoding: 'utf8' }).split(/\r?\n/)[0].trim() || null; } catch { return null; } };
  // 번들 FFmpeg(desktop/build/shortform-ffmpeg/pin.json)가 있으면 고정 핀과 LGPL을 우선 검증하고, 비패키징 개발 작업본에서만 로컬 FFmpeg로 폴백한다(B1)
  const bundledDir = path.join(root, 'build', 'shortform-ffmpeg');
  const bundledPin = path.join(bundledDir, 'pin.json');
  const hasBundled = fs.existsSync(bundledPin);
  const FFMPEG = hasBundled ? path.join(bundledDir, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg') : which('ffmpeg');
  const FFPROBE = hasBundled ? path.join(bundledDir, process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe') : which('ffprobe');
  const HAS_FF = !!(FFMPEG && FFPROBE && fs.existsSync(FFMPEG) && fs.existsSync(FFPROBE));
  const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const fixtures = path.join(profile, 'fixtures');
  fs.mkdirSync(fixtures, { recursive: true });
  const ff = (...a) => execFileSync(FFMPEG, ['-v', 'error', '-y', ...a]);
  const pickH264 = () => {
    try { const enc = execFileSync(FFMPEG, ['-hide_banner', '-encoders'], { encoding: 'utf8' }); return enc.includes('libopenh264') ? 'libopenh264' : 'libx264'; }
    catch { return 'libx264'; }
  };
  if (HAS_FF) {
    try {
      const enc = pickH264();
      ff('-f', 'lavfi', '-i', 'color=c=0xFF8800@0.7:s=512x512,format=rgba', '-frames:v', '1', path.join(fixtures, 'mascot.png'));
      ff('-f', 'lavfi', '-i', 'testsrc2=s=800x600', '-frames:v', '1', path.join(fixtures, 'photo.jpg'));
      ff('-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=30:d=2', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '2', '-c:v', enc, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', path.join(fixtures, 'sample.mp4'));
      ff('-f', 'lavfi', '-i', 'testsrc2=s=216x384', '-vf', 'tile=5x1', '-frames:v', '1', path.join(fixtures, 'strip.jpg'));
    } catch { /* 샘플 생성 실패 시 아래 검사에서 정직하게 보고 */ }
  }

  /* ── 고정 장면(가짜 본체 답) ── */
  const SID = 'a0ffb858f153ec75';
  const LONG = '아주 긴 가게 이름이 들어가는 동네 카페 마스코트 하우스 본점 두 번째 지점';
  const asset = (id, kind) => ({ assetId: id, kind, mascotName: kind === 'mascot' ? '아주 긴 이름의 동네 마스코트 콩이' : null, width: 512, height: 512, durationSec: kind === 'bgm' ? 20 : null, aiGenerated: 'no', deleteToken: 'tok' });
  const caps = [{ index: 0, kind: 'content', text: '겨울 한정 딸기 라떼가 새로 나왔어요', lines: ['겨울 한정 딸기 라떼가', '새로 나왔어요'], frames: 60 },
    { index: 1, kind: 'content', text: '딸기 라떼와 바닐라 크림 케이크', lines: ['딸기 라떼와 바닐라', '크림 케이크'], frames: 90 },
    { index: 2, kind: 'content', text: '한 잔 5,500원', lines: ['한 잔 5,500원'], frames: 60 },
    { index: 3, kind: 'endcard', text: '지금 매장에서 만나요', lines: ['지금 매장에서 만나요'], frames: 90 }];
  const run = (status, disclosure) => ({ runId: 'run0000001', status, version: 2, preset: 'sf-cafe-15s', createdAt: 1, error: null, mp4Sha256: 'a'.repeat(64), exported: false, editCount: 0,
    aiCopyAdopted: false, captions: caps, accent: '#FF6600', accentChoices: ['#FF6600', '#222222', '#111111', '#FFFFFF', '#FFD84D', '#2F6BFF'], lastPhrase: '지금 매장에서 만나요', brandName: LONG, disclosure });
  const NO_AI = { anyAiGenerated: false, realisticSynthetic: false, c2paAiLabelCompliant: true, c2paPresent: false, validAiClaim: false, manualToggleState: 'not_needed' };
  const AI_REQ = { anyAiGenerated: true, realisticSynthetic: true, c2paAiLabelCompliant: false, c2paPresent: false, validAiClaim: false, manualToggleState: 'required' };
  const KEPT = [{ path: 'C:\\Users\\사장님\\Videos\\아주 긴 폴더 이름의 홍보 영상 모음\\우리 가게 겨울 신메뉴 홍보 영상 최종본.mp4', classification: 'confirmed_incomplete_artifact', suggestedName: '우리 가게 겨울 신메뉴 홍보 영상 최종본-다시저장.mp4' }];
  const FULL = [asset('mascot0001', 'mascot'), asset('mascot0002', 'mascot'), asset('photo00001', 'store_photo'), asset('photo00002', 'store_photo'), asset('music00001', 'bgm')];
  const snap = (assets, runs, extra = {}) => ({ ok: true, stores: [{ storeId: SID, name: LONG }, { storeId: 'b'.repeat(16), name: '분식집' }], storeId: SID, canExport: true, rev: 3, assets, runs,
    aggregates: { visits14: 4, exported14: 1 }, notices: [], wipeTokens: { store: 'w1', member: 'w2' }, brand: null, ...extra });
  const SCENES = {
    first_setup: { label: '최초 등록', snap: snap([], []) },
    insufficient: { label: '자료 부족', snap: snap([asset('mascot0001', 'mascot')], []), local: { planError: 'INSUFFICIENT_STORE_ASSETS', brand: { brandName: LONG, primary: '#FF6600', secondary: '#222222' } } },
    progress: { label: '진행과 취소', snap: snap(FULL, [run('rendering', null)]) },
    editing: { label: '글자 수정', snap: snap(FULL, [run('completed', NO_AI)]) },
    disclosure_pending: { label: '표시 확인 대기', snap: snap(FULL, [run('completed', AI_REQ)], { notices: KEPT }) },
    export_failed: { label: '저장 실패', snap: snap(FULL, [run('completed', NO_AI)]), local: { exportError: 'EXPORT_INCOMPLETE', kept: KEPT } },
  };
  let scene = 'first_setup';
  ipcMain.handle('qa:sf-fake', async (_e, name, input) => {
    if (name === 'snapshot') return SCENES[scene].snap;
    if (name === 'media') {
      const f = input?.kind === 'video' ? path.join(fixtures, 'sample.mp4') : input?.kind === 'asset' ? path.join(fixtures, 'photo.jpg') : path.join(fixtures, 'strip.jpg');
      return fs.existsSync(f) ? { ok: true, mime: input.kind === 'video' ? 'video/mp4' : 'image/jpeg', bytes: new Uint8Array(fs.readFileSync(f)) } : { ok: false, code: 'NOT_FOUND' };
    }
    return { ok: false, code: 'NOT_AVAILABLE' };
  });

  /* ── 실제 데스크톱 호스트 ── */
  const auth = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'qa-shortform-user' } };
  const opens = [], saves = [];
  const host = createSolioShortformHost({ userData: path.join(profile, 'userData'), getAuthState: () => auth, appRoot: root,
    departments: async () => [{ id: 'dept-qa-cafe', name: LONG }],
    dialog: { open: async () => opens.shift() || null, save: async () => saves.shift() || null },
    ffmpeg: hasBundled ? { bundledDir } : (HAS_FF ? { ffmpegPath: FFMPEG, ffprobePath: FFPROBE, pins: { ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE) }, licenses: ['GPL', 'LGPL'] } : {}),
    onProgress: () => {} });
  const realCalls = [];
  for (const [name, channel] of Object.entries(host.channelByMethod)) ipcMain.handle(channel, async (_e, input) => { realCalls.push(name); return host[name](input); });
  ipcMain.handle(host.mediaChannel, async (_e, input) => { realCalls.push('media'); return host.media(input); });
  const preloadSrc = fs.readFileSync(path.join(root, 'src', 'preload.cjs'), 'utf8');
  const start = preloadSrc.indexOf('solioShortform:(()=>{');
  const end = start < 0 ? -1 : preloadSrc.indexOf('})(),', start);
  const realBridge = start < 0 || end < 0 ? null : preloadSrc.slice(start + 'solioShortform:'.length, end + 4);

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    const checks = [], consoleErrors = [], blockedRequests = [], screenshots = [];
    const ses = session.fromPartition(`shortform-qa-${Date.now()}`);
    ses.setPermissionRequestHandler((_c, _p, cb) => cb(false));
    ses.setPermissionCheckHandler(() => false);
    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (d, cb) => { blockedRequests.push(d.url); cb({ cancel: true }); });
    const baseHandler = createNativeContent({ appRoot: root });
    ses.protocol.handle('synk-desktop', async request => {
      const url = new URL(request.url);
      if (url.pathname === '/shortform-qa.html') {
        const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
          <title>SYNK Shortform QA</title><link rel="stylesheet" href="./solio-shortform.css">
          <style>html,body{margin:0;padding:0;background:#000;color:#F3F1EC;min-height:100vh}</style></head><body><script type="module">
          import { mountSolioShortform } from './solio-shortform-view.mjs';
          const mode = new URL(location.href).searchParams.get('mode') === 'real' ? 'real' : 'fake';
          window.__sf = mountSolioShortform({ doc: document, api: mode === 'real' ? window.__sfReal : window.__sfFake, onClose: () => {} });
          window.__sfReady = true;
          </script></body></html>`;
        return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      return baseHandler(request);
    });
    const NAMES = ['snapshot', 'saveAsset', 'deleteAsset', 'plan', 'render', 'reviseText', 'confirmPlatformAiDisclosure', 'exportVideo', 'exportBenchmarkDraft', 'cancel', 'wipe', 'media'];
    const preloadPath = path.join(profile, 'shortform-qa-preload.cjs');
    fs.writeFileSync(preloadPath, `'use strict';
      const { contextBridge, ipcRenderer } = require('electron');
      const NAMES = ${JSON.stringify(NAMES)};
      const subscribe = (channel, callback) => { if (typeof callback !== 'function') throw new TypeError('A callback is required'); const h = (_e, p) => callback(p); ipcRenderer.on(channel, h); return () => ipcRenderer.removeListener(channel, h); };
      contextBridge.exposeInMainWorld('__sfFake', Object.freeze({ ...Object.fromEntries(NAMES.map(n => [n, input => ipcRenderer.invoke('qa:sf-fake', n, input)])), onProgress: () => () => {} }));
      contextBridge.exposeInMainWorld('__sfReal', ${realBridge || 'null'});
    `);
    const js = (win, code) => win.webContents.executeJavaScript(code);
    const flush = async win => { await js(win, 'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'); try { win.webContents.invalidate(); } catch { /* 무시 */ } await wait(150); };
    async function shot(win, file) { await flush(win); const p = path.join(out, file); fs.writeFileSync(p, (await win.webContents.capturePage()).toPNG()); screenshots.push(p); }
    async function until(win, code, ms = 6000) { const t = Date.now() + ms; while (Date.now() < t) { if (await js(win, code)) return true; await wait(80); } return false; }
    const readMetrics = win => js(win, `(() => {
      const dlg = document.querySelector('dialog.ssf'), shell = document.querySelector('dialog.ssf .ssf-shell');
      const extraTxt = dlg ? [...dlg.querySelectorAll('input,textarea,[aria-label],[title],[alt]')].map(e => [e.value, e.getAttribute('placeholder'), e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('alt')].filter(Boolean).join(' ')).join(' ') : '';
      const txt = (dlg ? dlg.innerText : '') + ' ' + extraTxt;
      const clipped = [], shellRect = shell ? shell.getBoundingClientRect() : null;
      for (const n of dlg ? dlg.querySelectorAll('*') : []) {
        const cs = getComputedStyle(n);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        if (cs.textOverflow === 'ellipsis') clipped.push({ why: 'ellipsis', cls: String(n.className) });
        if (n !== shell && !['INPUT', 'TEXTAREA', 'VIDEO'].includes(n.tagName) && n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 1) clipped.push({ why: 'clip-x', cls: String(n.className), sw: n.scrollWidth, cw: n.clientWidth });
        if (n.tagName === 'BUTTON' && cs.overflowY === 'hidden' && n.scrollHeight > n.clientHeight + 2) clipped.push({ why: 'clip-y', cls: String(n.className) });
        if (n.children.length === 0 && n.textContent.trim() && shellRect) { const r = n.getBoundingClientRect(); if (r.width > 0 && (r.right > shellRect.right + 1 || r.left < shellRect.left - 1)) clipped.push({ why: 'outside', text: n.textContent.slice(0, 40) }); }
      }
      const cellEls = [...document.querySelectorAll('dialog.ssf .ssf-strip .ssf-cell')];
      const cells = cellEls.map(c => c.getBoundingClientRect());
      const strip = document.querySelector('dialog.ssf .ssf-strip')?.getBoundingClientRect();
      const player = document.querySelector('dialog.ssf .ssf-player')?.getBoundingClientRect();
      const video = document.querySelector('dialog.ssf video');
      const dlgRect = dlg ? dlg.getBoundingClientRect() : null;
      return { open: !!dlg && dlg.open, vw: window.innerWidth, vh: window.innerHeight, state: dlg?.dataset.state || '', shellMissing: !shell,
        overflowX: shell ? Math.max(shell.scrollWidth - shell.clientWidth, dlg.scrollWidth - dlg.clientWidth) : 0, pageOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        inViewport: !!dlgRect && dlgRect.left >= -1 && dlgRect.right <= window.innerWidth + 1 && (!shellRect || (shellRect.left >= -1 && shellRect.right <= window.innerWidth + 1)),
        clipped: clipped.slice(0, 8), clippedCount: clipped.length, hasBanned: ${BANNED}.test(txt),
        cells: cells.length, cellsEqual: cells.length === 5 ? Math.max(...cells.map(r => r.width)) - Math.min(...cells.map(r => r.width)) <= 1 : null,
        stripInside: strip && shellRect ? strip.right <= shellRect.right + 1 && strip.left >= shellRect.left - 1 : null,
        stripLoaded: cellEls.length === 5 ? cellEls.every(c => c.style.getPropertyValue('--strip').startsWith('url(')) : null,
        videoHasSrc: video ? !!video.getAttribute('src') : null,
        playerRatio: player ? Math.round(player.height / player.width * 1000) / 1000 : null, autoplay: video ? video.autoplay || video.hasAttribute('autoplay') : null,
        paused: video ? video.paused : null, text: txt.slice(0, 4000) };
    })()`);
    function newWindow(width, height) {
      const win = new BrowserWindow({ width, height, useContentSize: true, show: false, frame: false, backgroundColor: '#000000',
        webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true, session: ses, backgroundThrottling: false } });
      if (win.getContentSize().join('x') !== `${width}x${height}`) win.setContentSize(width, height);
      win.webContents.on('console-message', (...args) => {
        const [first, level, message] = args;
        if (first && typeof first === 'object' && typeof first.level === 'string') { if (first.level === 'error') consoleErrors.push(String(first.message).slice(0, 300)); return; }
        if (typeof level === 'number' && level >= 3) consoleErrors.push(String(message).slice(0, 300));
      });
      return win;
    }
    try {
      for (const [w, h] of [[1440, 900], [390, 844]]) {
        const win = newWindow(w, h);
        for (const [key, def] of Object.entries(SCENES)) {
          scene = key;
          await win.loadURL('synk-desktop://platform/shortform-qa.html?mode=fake');
          await until(win, 'window.__sfReady === true');
          await js(win, 'window.__sf.open()');
          await until(win, `document.querySelector('dialog.ssf')?.dataset.state === ${JSON.stringify(key === 'export_failed' || key === 'insufficient' ? (key === 'insufficient' ? 'insufficient' : 'editing') : key)}`);
          if (def.local) await js(win, `window.__sf.setLocal(${JSON.stringify(def.local)})`);
          const mediaReady = !['editing', 'disclosure_pending'].includes(key) || await until(win, `!!document.querySelector('dialog.ssf video')?.getAttribute('src') && [...document.querySelectorAll('dialog.ssf .ssf-strip .ssf-cell')].every(c => c.style.getPropertyValue('--strip').startsWith('url('))`, 4000);
          await flush(win);
          const m = await readMetrics(win);
          await shot(win, `shortform-${w}x${h}-${key}.png`);
          const media = ['editing', 'disclosure_pending'].includes(key);
          const ok = m.open && m.state === key && m.vw === w && m.vh === h && !m.shellMissing && m.overflowX <= 0 && m.pageOverflowX <= 0 && m.inViewport && m.clippedCount === 0 && !m.hasBanned &&
            (!media || (mediaReady && m.videoHasSrc && m.stripLoaded && m.cells === 5 && m.cellsEqual && m.stripInside && Math.abs(m.playerRatio - 16 / 9) < 0.02 && m.autoplay === false && m.paused === true));
          checks.push({ name: `${w}x${h} ${def.label}`, ok, metrics: { ...m, text: undefined } });
          await js(win, 'window.__sf.close()');
        }
        win.destroy();
      }
      // ② 데스크톱 창 실제 왕복
      if (!HAS_FF || process.platform !== 'win32' || !realBridge) checks.push({ name: '실제 왕복', ok: false, why: !HAS_FF ? 'FFMPEG_MISSING' : !realBridge ? 'BRIDGE_MISSING' : 'WINDOWS_ONLY' });
      else {
        const win = newWindow(1440, 900);
        await win.loadURL('synk-desktop://platform/shortform-qa.html?mode=real');
        await until(win, 'window.__sfReady === true');
        await js(win, 'window.__sf.open()');
        await until(win, `document.querySelector('dialog.ssf')?.dataset.state === 'first_setup'`, 8000);
        opens.push(path.join(fixtures, 'mascot.png'));
        await js(win, `(async () => { await window.__sf.act('declare', 'mascot'); await window.__sf.act('decl-rights', ''); await window.__sf.act('pick', 'mascot'); })()`);
        opens.push(path.join(fixtures, 'photo.jpg'));
        await js(win, `(async () => { await window.__sf.act('declare', 'store_photo'); await window.__sf.act('decl-rights', ''); await window.__sf.act('pick', 'store_photo'); })()`);
        await until(win, `document.querySelector('dialog.ssf')?.dataset.state === 'ready'`, 8000);
        await js(win, `window.__sf.setLocal({ brief: '겨울 한정 딸기 라떼가 새로 나왔어요', facts: { menuName: '딸기 라떼', price: '5,500원', feature: '' }, brand: { brandName: ${JSON.stringify(LONG.slice(0, 30))}, primary: '#FF6600', secondary: '#222222' } })`);
        await js(win, `window.__sf.act('make', '')`);
        const made = await until(win, `document.querySelector('dialog.ssf')?.dataset.state === 'editing' && !!document.querySelector('dialog.ssf video')?.getAttribute('src')`, 120000);
        const playback = made ? await js(win, `(async () => {
          const v = document.querySelector('dialog.ssf video');
          if (v.readyState < 1) await new Promise(r => { v.addEventListener('loadedmetadata', r, { once: true }); setTimeout(r, 5000); });
          const before = { paused: v.paused, autoplay: v.autoplay };
          v.muted = true;
          await v.play().catch(() => {});
          await new Promise(r => setTimeout(r, 800));
          const after = { time: v.currentTime, duration: v.duration, w: v.videoWidth, h: v.videoHeight };
          v.pause();
          return { before, after };
        })()`) : null;
        await shot(win, 'shortform-real-editing.png');
        const dest = path.join(profile, 'customer', '우리 가게 홍보.mp4');
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        saves.push(dest);
        await js(win, `window.__sf.act('save-video', '')`);
        const saved = await until(win, `document.querySelector('dialog.ssf')?.innerText.includes('저장했습니다')`, 30000);
        const files = fs.existsSync(path.dirname(dest)) ? fs.readdirSync(path.dirname(dest)).sort() : [];
        const m = await readMetrics(win);
        const roundTrip = { made, playback, saved, files, calls: [...new Set(realCalls)] };
        checks.push({ name: '데스크톱 창 로컬 재생 · 저장 왕복', ok: !!made && !!playback && playback.before.paused === true && playback.before.autoplay === false && playback.after.time > 0.2 &&
          Math.abs(playback.after.duration - 15) < 0.2 && playback.after.w === 1080 && playback.after.h === 1920 && saved && files.join() === '우리 가게 홍보.mp4,우리 가게 홍보.shortform-manifest.json' &&
          m.clippedCount === 0 && m.overflowX <= 0 && m.pageOverflowX <= 0 && m.inViewport && m.stripLoaded === true && !m.hasBanned, roundTrip });
        win.destroy();
      }
    } catch (e) {
      checks.push({ name: 'QA 실행', ok: false, error: String(e?.stack || e).slice(0, 600) });
    }
    await host.dispose().catch(() => {});
    const result = { ok: checks.every(c => c.ok) && consoleErrors.length === 0 && blockedRequests.length === 0, checks, consoleErrors, blockedRequests, screenshots };
    process.stdout.write(TAG + JSON.stringify(result) + '\n');
    app.exit(0);
  });
}
