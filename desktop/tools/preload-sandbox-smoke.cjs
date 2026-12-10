'use strict';
// 숨은 Electron 샌드박스 창에서 생성된 preload가 실제로 서는지 본다(솔리오 통합 합류 설계 5-5절). 망에는 나가지 않는다.
// 보는 것: ① 지금 커밋된 src/preload.cjs의 synkDesktop, ② 가짜 제품 둘(하나는 실행 중 오류)을 이어 붙인 생성본, ③ 곁창 생성본의 전역 이름.
// 결과는 「SYNK_PRELOAD_SMOKE <json>」 한 줄로 내고 통과 0, 실패 1로 끝난다.
//   node desktop/tools/preload-sandbox-smoke.cjs
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const PREFIX = 'synk-preload-smoke-', TAG = 'SYNK_PRELOAD_SMOKE ';
if (!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE) {
  const {spawnSync} = require('node:child_process');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX)), env = {...process.env};
  delete env.ELECTRON_RUN_AS_NODE;
  let line = null;
  try {
    const run = spawnSync(require('electron'), [__filename, '--profile=' + profile], {cwd: path.join(__dirname, '..'), env, encoding: 'utf8', windowsHide: true, timeout: 90000});
    line = run.stdout?.split(/\r?\n/).find(v => v.startsWith(TAG)) || TAG + JSON.stringify({ok: false, error: run.error?.message || 'NO_RESULT', stderr: run.stderr?.slice(-1500)});
  } finally { try { fs.rmSync(profile, {recursive: true, force: true, maxRetries: 5, retryDelay: 200}); } catch { /* 시스템이 뒤에 지운다 */ } }
  process.stdout.write(line + '\n');
  process.exit(JSON.parse(line.slice(TAG.length)).ok ? 0 : 1);
}
const {app, BrowserWindow, ipcMain} = require('electron');
const profile = process.argv.find(v => v.startsWith('--profile='))?.slice(10);
if (!profile || !path.basename(profile).startsWith(PREFIX) || path.resolve(path.dirname(profile)) !== path.resolve(os.tmpdir())) require('./electron-child-guard.cjs').refuse(__filename, 'Isolated profile required');
app.setPath('userData', path.join(profile, 'user'));
const B = require('./preload-build.cjs');
const checks = [];
const check = (name, ok, detail) => checks.push({name, ok: !!ok, ...(ok ? {} : {detail})});
const KEY = {generation: 1, member: 'm-1'}, heard = [];

function fake() {
  const root = path.join(profile, 'fake');
  fs.mkdirSync(path.join(root, 'src/preload'), {recursive: true});
  const hand = fs.readFileSync(path.join(B.DESKTOP, 'src/preload.cjs'), 'utf8').replace(/\r\n/g, '\n');
  fs.writeFileSync(path.join(root, 'src/preload.cjs'), hand);
  fs.writeFileSync(path.join(root, 'src/preload/proof.fragment.cjs'), "module.exports = ({ invoke }) => ({ start: v => invoke('start', v) });\n");
  fs.writeFileSync(path.join(root, 'src/preload/broken.fragment.cjs'), "throw new Error('boom');\n");
  const product = key => ({key, preload: {name: key + 'Api'}, ipc: {prefix: key, verbs: {start() {}}}});
  const files = B.buildAll({root, keys: ['todo'], products: [{...product('proof'), windows: {bridge: {relay: ['take'], ai: ['gpt']}}}, product('broken')]});
  for (const [name, text] of files) { const at = path.join(root, name); fs.mkdirSync(path.dirname(at), {recursive: true}); fs.writeFileSync(at, text); }
  return root;
}
async function open(preload) {
  const win = new BrowserWindow({show: false, webPreferences: {preload, sandbox: true, contextIsolation: true, nodeIntegration: false}}), errors = [];
  win.webContents.on('preload-error', (_e, _p, error) => errors.push(error.message));
  await win.loadFile(path.join(profile, 'blank.html'));
  return {errors, run: code => win.webContents.executeJavaScript(code), close: () => win.destroy()};
}
app.on('window-all-closed', () => {}); // 창을 하나씩 닫아도 시험이 끝까지 돈다
app.whenReady().then(async () => {
  try {
    fs.writeFileSync(path.join(profile, 'blank.html'), '<!doctype html><meta charset="utf-8"><title>smoke</title>');
    ipcMain.handle('synk:auth-key', () => { heard.push('auth-key'); return {authKey: KEY, disabledProducts: ['calm']}; });
    ipcMain.handle('synk:auth-ack', (_e, key) => { heard.push(['ack', key]); return {ok: true}; });
    ipcMain.handle('synk:proof-start', (_e, payload) => ({ok: true, payload}));
    const root = fake();

    const main = await open(path.join(B.DESKTOP, 'src/preload.cjs'));
    const names = await main.run('Object.keys(window.synkDesktop||{})');
    check('커밋된 synkDesktop이 샌드박스에서 선다', !main.errors.length && names.includes('authKey') && names.includes('dataWipe') && names.includes('office'), {errors: main.errors, names});
    check('첫 열쇠를 받는다', JSON.stringify(await main.run('window.synkDesktop.authKey()')) === JSON.stringify({authKey: KEY, disabledProducts: ['calm']}) && heard.filter(v => v === 'auth-key').length === 1, heard);
    main.close();

    const made = await open(path.join(root, 'src/preload.cjs'));
    const shape = await made.run("({proof:Object.keys(window.synkDesktop?.proofApi||{}),broken:typeof window.synkDesktop?.brokenApi,office:typeof window.synkDesktop?.office,none:window.synkDesktop?.proofApi?.bind({generation:1,member:null})})");
    check('제품은 묶는 함수 하나만 보이고 오류 난 조각만 빠진다', !made.errors.length && JSON.stringify(shape) === JSON.stringify({proof: ['bind'], broken: 'undefined', office: 'object', none: null}), {errors: made.errors, shape});
    const reply = await made.run("window.synkDesktop.proofApi.bind({generation:1,member:'m-1'}).start({a:1})");
    check('묶인 방의 부름이 계정 열쇠를 달고 간다', JSON.stringify(reply) === JSON.stringify({ok: true, payload: {authKey: KEY, args: [{a: 1}]}}), reply);
    made.close();

    const side = await open(path.join(root, 'src/preload/companion-proof.generated.cjs'));
    const bridge = await side.run("({keys:Object.keys(window.synkProof||{}).sort(),relay:Object.keys(window.synkProof?.relay||{}).sort(),desktop:typeof window.synkDesktop})");
    check('곁창은 제 전역 이름만 서고, 우편함은 허락한 함수만 보인다', !side.errors.length && JSON.stringify(bridge) === JSON.stringify({keys: ['ai', 'relay', 'session', 'work'], relay: ['onArrived', 'take'], desktop: 'undefined'}), {errors: side.errors, bridge});
    side.close();
  } catch (error) { check('시험이 끝까지 돈다', false, String(error?.stack || error).slice(0, 800)); }
  process.stdout.write(TAG + JSON.stringify({ok: checks.every(c => c.ok), electron: process.versions.electron, checks}) + '\n');
  app.exit(0);
});
