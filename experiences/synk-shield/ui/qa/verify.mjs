// SYNK Shield PC 보안 방 브라우저 확인
// 실행: node experiences/synk-shield/ui/qa/verify.mjs [스크린샷 폴더]
// 설치된 Chrome(없으면 Edge)을 헤드리스로 띄워 Chrome DevTools Protocol(Node 내장 WebSocket)로 직접 조종한다.
// 1440px, 솔리오 최소 창 960px, 휴대폰 폭 390px에서 네 탭, 네 신호등 상태를 돌며 가로 넘침 0px(scrollWidth <= clientWidth),
// 머리 요소 겹침 0, 콘솔 오류 0건, 외부 요청 0건, 확인하지 못함 상태의 상단 신호등이 초록이 아님을 확인하고 캡처를 저장소 밖에 남긴다.
// preload도 ?mock=도 없는 화면은 닫힌 실패(무결성 경고, 초록 금지)인지, 알림이 와도 입력창과 한글 조합이 유지되는지도 본다.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from './serve.mjs';
import { FIXED } from '../copy.mjs';

const outDir = process.argv[2] || path.join(os.tmpdir(), `synk-shield-ui-qa-${Date.now()}`);
mkdirSync(outDir, { recursive: true });

function findBrowser() {
  const c = [
    process.env.CHROMIUM_PATH,
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ].filter(Boolean);
  return c.find((p) => existsSync(p));
}

const exe = findBrowser();
if (!exe) {
  console.error('Chrome이나 Edge를 찾지 못했습니다. CHROME_PATH로 지정해 주세요.');
  process.exit(2);
}

const server = createServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const profile = mkdtempSync(path.join(os.tmpdir(), 'synk-shield-chrome-'));
const proc = spawn(exe, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
  '--disable-background-networking', '--disable-component-update', '--disable-default-apps',
  '--hide-scrollbars', '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });

async function devtoolsPort() {
  const f = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 200; i++) {
    if (existsSync(f)) {
      const [port, wsPath] = readFileSync(f, 'utf8').trim().split(/\r?\n/);
      if (port && wsPath) return `ws://127.0.0.1:${port}${wsPath}`;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('DevToolsActivePort 없음');
}

const ws = new WebSocket(await devtoolsPort());
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let nextId = 0;
const pending = new Map();
const listeners = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  } else if (msg.method) for (const l of listeners) l(msg);
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);
const errors = [];
listeners.push((msg) => {
  if (msg.sessionId !== sessionId) return;
  const p = msg.params || {};
  if (msg.method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push(`console: ${p.args?.map((a) => a.value ?? a.description).join(' ')}`);
  if (msg.method === 'Runtime.exceptionThrown') errors.push(`exception: ${p.exceptionDetails?.exception?.description || p.exceptionDetails?.text}`);
  if (msg.method === 'Log.entryAdded' && p.entry?.level === 'error') errors.push(`log: ${p.entry.text} ${p.entry.url || ''}`);
  if (msg.method === 'Network.loadingFailed') errors.push(`요청 실패: ${p.errorText}`);
  if (msg.method === 'Network.requestWillBeSent') {
    const u = p.request?.url || '';
    if (!u.startsWith(base) && !u.startsWith('data:') && u !== 'about:blank') errors.push(`외부 요청 ${u}`);
  }
});
await S('Runtime.enable');
await S('Log.enable');
await S('Network.enable');
await S('Page.enable');

const evaluate = async (expr) => {
  const r = await S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`evaluate: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
  return r.result.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function go(url) {
  const loaded = new Promise((r) => { const l = (m) => { if (m.method === 'Page.loadEventFired' && m.sessionId === sessionId) { listeners.splice(listeners.indexOf(l), 1); r(); } }; listeners.push(l); });
  await S('Page.navigate', { url });
  await loaded;
  await evaluate('document.fonts.ready.then(() => true)');
  await sleep(350);
}
async function shot(name) {
  const m = await S('Page.getLayoutMetrics');
  const w = Math.ceil(m.cssContentSize.width), h = Math.ceil(m.cssContentSize.height);
  const r = await S('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
  const file = path.join(outDir, `${name}.png`);
  writeFileSync(file, Buffer.from(r.data, 'base64'));
  return file;
}
const overflow = () => evaluate('Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, document.body.scrollWidth - document.body.clientWidth, document.documentElement.scrollWidth - window.innerWidth)');
// 머리 줄 요소끼리 겹치거나 화면 밖으로 나가면 그 쌍을 돌려준다
const headerOverlaps = () => evaluate(`(() => {
  const els = [...document.querySelectorAll('.top .brand-logo, .top .brand-room, .top .brand-sub, .top .tray')].filter((e) => getComputedStyle(e).display !== 'none');
  const r = els.map((e) => ({ n: e.className, b: e.getBoundingClientRect() }));
  const bad = [];
  for (const x of r) if (x.b.left < 0 || x.b.right > document.documentElement.clientWidth + 0.5) bad.push('밖 ' + x.n);
  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
    const a = r[i].b, b = r[j].b;
    if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) bad.push(r[i].n + ' x ' + r[j].n);
  }
  return bad;
})()`);
const clickText = (t) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === ${JSON.stringify(t)} && !x.disabled); if (!b) return false; b.click(); return true; })()`);

const problems = [];
const check = (cond, msg) => { if (!cond) problems.push(msg); };
const shots = [];
const expectBadge = { unknown: FIXED.badges.unknown, caution: FIXED.badges.caution, danger: FIXED.badges.danger, safe: FIXED.badges.ok };

for (const vp of [{ w: 1440, h: 900 }, { w: 960, h: 720 }, { w: 390, h: 844 }]) {
  await S('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: false });
  const scenarios = [
    { mock: 'unknown', tab: 'pc' },
    { mock: 'caution', tab: 'apps' },
    { mock: 'danger', tab: 'vault' },
    { mock: 'safe', tab: 'privacy' },
  ];
  for (const sc of scenarios) {
    const tag = `${vp.w}-${sc.mock}-${sc.tab}`;
    await go(`${base}?mock=${sc.mock}&tab=${sc.tab}`);
    const info = await evaluate(`(() => {
      const sig = document.querySelector('.signal');
      const mark = document.querySelector('.signal .mark');
      return {
        signal: sig?.dataset.signal,
        badge: document.querySelector('.signal-badge span:last-child')?.textContent,
        markColor: mark ? getComputedStyle(mark).backgroundColor : '',
        title: document.querySelector('.title')?.textContent,
        tabs: [...document.querySelectorAll('[role=tab]')].map((t) => t.textContent),
        selected: document.querySelector('[role=tab][aria-selected=true]')?.textContent,
        foot: document.querySelector('.foot-line')?.textContent,
        suit: document.fonts.check('700 16px "SUIT Variable"'),
        latin: document.fonts.check('600 13px "SYNK Latin"'), loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + f.weight),
      };
    })()`);
    check(info.signal === sc.mock, `${tag}: 신호 ${info.signal}`);
    check(info.badge === expectBadge[sc.mock], `${tag}: 배지 ${info.badge}`);
    if (sc.mock !== 'safe') check(info.markColor !== 'rgb(22, 163, 74)', `${tag}: 초록 신호등`);
    check(info.title === FIXED.heroTitle.replace(' 한곳에서', '한곳에서'), `${tag}: 제목 ${info.title}`);
    check(JSON.stringify(info.tabs) === JSON.stringify(Object.values(FIXED.tabs)), `${tag}: 탭 ${info.tabs}`);
    check(info.selected === FIXED.tabs[sc.tab], `${tag}: 고른 탭 ${info.selected}`);
    check(info.foot === FIXED.privacyLine, `${tag}: 하단 줄`);
    check(info.suit && info.latin, `${tag}: 글꼴 ${JSON.stringify(info.loaded)}`);
    if (sc.mock === 'unknown') {
      const summary = await evaluate(`document.querySelector('.signal-summary')?.textContent`);
      check(summary === FIXED.summaryUnknown, `${tag}: 미확인 요약`);
    }
    check((await overflow()) <= 0, `${tag}: 가로 넘침 ${await overflow()}`);
    const ov = await headerOverlaps();
    check(ov.length === 0, `${tag}: 머리 겹침 ${ov.join(', ')}`);
    check(await evaluate(`!document.querySelector('.signal .mark')?.hasAttribute('title')`), `${tag}: 신호등 표식 HEX 툴팁`);
    check(await evaluate(`!['null', 'undefined'].some((w) => document.getElementById('app').innerText.split(/\\s+/).includes(w))`), `${tag}: 화면에 null · undefined 글자`);
    shots.push(await shot(tag));
    if (vp.w === 390 && sc.tab === 'pc') shots.push(await shot('390-pc'));

    if (sc.mock === 'caution' && sc.tab === 'apps') {
      // extra가 비어 있는 MCP_RUG_PULL도 펼쳐지고 승인 단추가 보인다(A3 · CA5), 펼침 단추에 aria-expanded
      const before = await evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent === ${JSON.stringify(FIXED.buttons.reviewChanges)})?.getAttribute('aria-expanded')`);
      check(before === 'false', `${tag}: aria-expanded 처음 ${before}`);
      check(await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === ${JSON.stringify(FIXED.buttons.reviewChanges)}); if (!b) return false; b.focus(); b.click(); return true; })()`), `${tag}: 변경 내용 확인 단추`);
      await sleep(100);
      const after = await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === ${JSON.stringify(FIXED.buttons.reviewChanges)}); return { exp: b?.getAttribute('aria-expanded'), focused: document.activeElement === b, approve: [...document.querySelectorAll('.row-actions.is-inline button')].length }; })()`);
      check(after.exp === 'true' && after.approve === 1, `${tag}: 펼침 승인 ${JSON.stringify(after)}`);
      check(after.focused, `${tag}: 다시 그린 뒤 포커스 복원`);
      check((await overflow()) <= 0, `${tag}: 펼친 뒤 가로 넘침`);
    }
    if (sc.tab === 'privacy') {
      // 입력 중(포커스 + 한글 조합) 알림이 와도 입력창 노드 · 포커스 · 값이 그대로다(CA9 · CA10 · A7)
      const ime = await evaluate(`(async () => {
        const t = document.getElementById('pii-input');
        t.focus(); t.value = '한글 조합 중'; t.dispatchEvent(new Event('input'));
        t.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }));
        window.synkShieldMock.emit('synk:shield-progress', { phase: 'done' });
        await new Promise((r) => setTimeout(r, 200));
        const same = document.getElementById('pii-input') === t && document.activeElement === t && t.value === '한글 조합 중';
        t.dispatchEvent(new CompositionEvent('compositionend', { data: '중' }));
        t.blur();
        return same;
      })()`);
      check(ime, `${tag}: 입력 중 알림에 입력창 유지`);
      await evaluate(`(() => { const t = document.getElementById('pii-input'); t.value = '담당 연락처 010-1234-5678, 메일 kim@example.co.kr 로 보내 주세요.'; t.dispatchEvent(new Event('input')); return true; })()`);
      check(await clickText(FIXED.buttons.maskPaste), `${tag}: 가리기 단추`);
      await sleep(150);
      const masked = await evaluate(`document.getElementById('pii-output')?.textContent || ''`);
      check(masked.includes('⟪PII_') && !masked.includes('010-1234-5678'), `${tag}: 가림 결과 ${masked}`);
      check((await overflow()) <= 0, `${tag}: 가림 뒤 가로 넘침`);
      shots.push(await shot(`${tag}-masked`));
      check(await clickText(FIXED.buttons.clearPseudo), `${tag}: 비우기 단추`);
      await sleep(150);
      const cleared = await evaluate(`(document.getElementById('pii-output')?.textContent || '') + (document.getElementById('pii-input')?.value || '')`);
      check(cleared === '', `${tag}: 비운 뒤 입력 남음`);
    }
    if (sc.mock === 'unknown') {
      // 확인함으로 두 항목을 닫으면 안전으로 바뀐다
      check(await clickText(FIXED.buttons.acknowledge), `${tag}: 확인함 1`);
      await sleep(150);
      check(await clickText(FIXED.buttons.acknowledge), `${tag}: 확인함 2`);
      await sleep(150);
      check((await evaluate(`document.querySelector('.signal')?.dataset.signal`)) === 'safe', `${tag}: 닫은 뒤 안전`);
    }
  }
}

// preload도 ?mock=도 없는 화면: 모의 데이터 대신 닫힌 실패(무결성 경고, 초록 금지)
await S('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await go(base);
{
  const info = await evaluate(`({ signal: document.querySelector('.signal')?.dataset.signal, notice: document.querySelector('.notice[role=alert]')?.textContent || '', tray: document.querySelector('.tray span:last-child')?.textContent, rows: document.querySelectorAll('.row').length })`);
  check(info.signal === 'danger', `닫힌 실패: 신호 ${info.signal}`);
  check(info.notice === FIXED.notices.integrity, '닫힌 실패: 무결성 안내');
  check(info.tray === FIXED.tray.off, `닫힌 실패: 트레이 ${info.tray}`);
  check(info.rows === 0, `닫힌 실패: 모의 행 ${info.rows}`);
  shots.push(await shot('1440-closed'));
}

check(errors.length === 0, `콘솔 오류 ${errors.join(' | ')}`);

ws.close();
proc.kill();
server.close();
await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* 브라우저가 아직 잡고 있으면 남긴다 */ }

console.log(`캡처 폴더: ${outDir}`);
for (const s of shots) console.log(`- ${s}`);
if (problems.length) {
  console.error(`실패 ${problems.length}건\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('SYNK Shield UI 브라우저 확인 통과: 1440px, 960px, 390px 가로 넘침 0px, 머리 겹침 0, 콘솔 오류 0건, 외부 요청 0건');
