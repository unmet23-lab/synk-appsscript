#!/usr/bin/env node
'use strict';
/**
 * PC 앱에 옮긴 「사업계획서 원클릭」(가 한 장)을 실제 화면 코드로 띄워 찍고, 가로 넘침과 콘솔 오류를 잰다.
 *   node docs/디자인/솔리오_사업계획서_원클릭_20261201/앱캡처.cjs [출력 폴더=같은 폴더의 앱캡처]
 * 판(스냅숏)은 본체(desktop/src/solio-bizplan.cjs)를 가짜 서버로 실제로 돌려 만든다. 계획서는 예시 그래놀라 계획서(지어낸 것)다.
 * 화면은 desktop/renderer의 solio-bizplan-view.mjs · solio-bizplan.css · 앱 글꼴을 그대로 쓰고, 가짜 api가 그 판을 돌려준다.
 * 들어가는 입구(「SOLIO ⌄」)는 첫 화면 갈래가 두므로, 무대(#sbz-stage)에 방만 세워 찍는다.
 */
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const http = require('node:http');
const REPO = path.resolve(__dirname, '../../..');
const DESKTOP = path.join(REPO, 'desktop');
const { chromium } = require(path.join(REPO, 'node_modules', 'playwright'));
const { 화면시험 } = require(path.join(REPO, 'tools/lib/화면시험.cjs'));
const { createSolioBizplan } = require(path.join(DESKTOP, 'src/solio-bizplan.cjs'));
const bizplan = require(path.join(DESKTOP, 'src/office-feature-bizplan.cjs'));
const ck = require(path.join(DESKTOP, 'src/office-bizplan-check.cjs'));
const out = path.resolve(process.argv[2] || path.join(__dirname, '앱캡처'));

const PLAN = `# 아침 그래놀라 사업계획서

## 문제 인식
바쁜 직장인은 아침을 자주 거릅니다. 시중 그래놀라는 설탕이 많아 아침마다 먹기 부담스럽습니다.

## 고객과 시장
2025년 매출 10억 원을 달성했습니다. 단골 손님 300명이 매달 다시 삽니다.

## 비즈니스 모델
한 봉지 9,800원에 팝니다. 재료와 포장에 한 봉지 4,100원이 듭니다.

## 성장 전략
앱으로 주문하면 다음 날 아침 문 앞에 둡니다. 내년에는 온라인 판매를 넓힙니다.

## 팀
대표가 직접 굽고, 포장은 동네 자활센터와 함께합니다.
`;
const DATA = '항목,값\n2025년 매출,320000000\n10월 다시 산 손님,112명\n재료와 포장(한 봉지),4350원\n';
const MARK = { '문제 인식': [3, 3], '현실성': [2, 2], '신뢰성': [1, 1], '시장성': [3, 3], '수익 구조': [2, 2], '팀 역량': [1, 2], '읽기 쉬움': [3, 3] };
const WHY = { '신뢰성': '매출 10억 원과 단골 300명에 근거가 없습니다. 회사 자료의 숫자로 바꾸면 ○가 됩니다.', '팀 역량': '포장을 함께한다는 자활센터와의 약속이 보이지 않습니다.', '현실성': '앱 주문을 누가 언제 만드는지가 빠졌습니다.', '수익 구조': '한 봉지에 남는 돈은 보이지만 한 달 셈이 없습니다.' };

async function snapshots() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'solio-bizplan-cap-'));
  const docs = path.join(root, '문서');
  await fsp.mkdir(docs, { recursive: true });
  const plan = path.join(docs, '그래놀라_사업계획서.md'), data = path.join(docs, '2025_매출장부.csv'), hwp = path.join(docs, '그래놀라_사업계획서.hwp');
  await fsp.writeFile(plan, PLAN); await fsp.writeFile(data, DATA); await fsp.writeFile(hwp, 'HWP');
  const read = await bizplan.readPlan(fsp, plan);
  const paragraphs = read.paragraphs.map(p => ({ text: p.text, level: p.level, toc: p.toc, inTable: p.inTable }));
  const secs = ck.sections(paragraphs);
  // 메모의 para는 묶음 안 차례(1부터)다(office-bizplan-check.cjs checkNotes). 이 예시 계획서는 묶음 하나다
  const chunk = ck.chunks(secs, paragraphs)[0];
  const line = q => chunk.paras.indexOf(paragraphs.findIndex(p => p.text.includes(q))) + 1;
  const secId = title => secs.find(s => s.title.includes(title))?.id;
  const notes = { notes: [
    { kind: 'mismatch', para: line('매출 10억'), quote: '2025년 매출 10억 원을 달성했습니다.', why: '매출 장부의 2025년 매출과 다릅니다.', evidence: '2025년 매출,320000000', source: 1, fix: '2025년 매출은 3억 2천만 원입니다.' },
    { kind: 'mismatch', para: line('단골 손님'), quote: '단골 손님 300명이 매달 다시 삽니다.', why: '매출 장부의 다시 산 손님과 다릅니다.', evidence: '10월 다시 산 손님,112명', source: 1, fix: '10월에 다시 구매한 손님은 112명입니다.' },
    { kind: 'mismatch', para: line('4,100원'), quote: '재료와 포장에 한 봉지 4,100원이 듭니다.', why: '매출 장부의 재료와 포장 값과 다릅니다.', evidence: '재료와 포장(한 봉지),4350원', source: 1, fix: '재료와 포장에 한 봉지 4,350원이 듭니다.' },
    { kind: 'unsupported', para: line('자활센터'), quote: '대표가 직접 굽고, 포장은 동네 자활센터와 함께합니다.', why: '자활센터와 함께한다는 근거를 찾지 못했습니다.', evidence: '', source: 0, fix: '대표가 직접 굽고 포장합니다.' },
    { kind: 'unsupported', para: line('앱으로 주문'), quote: '앱으로 주문하면 다음 날 아침 문 앞에 둡니다.', why: '앱 주문이 있다는 근거를 찾지 못했습니다.', evidence: '', source: 0, fix: '' },
  ] };
  const items = { items: [
    { item: '성장 전략', secs: [secId('성장 전략')], thin: true, why: '새 손님을 어디서 만날지가 빠졌습니다.', asks: [{ q: '첫해에 새 손님을 어디서 만나나요?', opts: [{ label: '인스타그램', sentence: '첫해에는 인스타그램에서 새 손님을 만납니다.' }, { label: '지인 소개', sentence: '첫해에는 지인 소개로 새 손님을 만납니다.' }] }] },
    { item: '팀 구성', secs: [secId('팀')], thin: true, why: '누가 무엇을 맡는지가 짧습니다.', asks: [{ q: '포장은 누가 맡나요?', opts: [{ label: '대표', sentence: '포장도 대표가 맡습니다.' }, { label: '직원', sentence: '포장은 직원이 맡습니다.' }] }] },
    { item: '문제 인식', secs: [secId('문제 인식')], thin: false, why: '', asks: [] },
  ] };
  let judge = 0;
  const score = schema => { const k = judge++ % 2; return { scores: schema.properties.scores.items.properties.crit.enum.map(crit => ({ crit, score: MARK[crit]?.[k] ?? 2, strong: false, why: WHY[crit] || '근거가 보입니다.', para: 0, quote: '' })), line: k ? '공고 항목은 빠짐없이 썼습니다.' : '숫자를 자료로 맞추면 투자 이야기를 할 수 있습니다.', reacts: [] }; };
  let used = 0;
  const server = {
    status: async () => ({ free: { limit: 3, used, left: 3 - used }, ready: true, maxChars: 50000 }),
    start: async () => ({ ticket: 't', free: { limit: 3, used, left: 3 - used } }),
    turn: async (t, prompt, schema) => ({ value: schema.properties.scores ? score(schema) : schema.properties.notes ? notes : items, model: 'claude-opus-5-5' }),
    finish: async (t, ok) => { if (ok) used++; return { counted: ok, free: { limit: 3, used, left: 3 - used } }; },
  };
  const a = { synk_user_id: '11111111-1111-4111-8111-111111111111' };
  const userData = path.join(root, 'ud');
  const s = createSolioBizplan({ userData, server, current: () => a, pick: async () => [plan, data], openPath: async () => '', reveal: async () => ({ ok: true }), now: () => Date.parse('2026-12-02T12:40:00+09:00') });
  const idle = async () => { for (let i = 0; i < 600; i++) { const v = await s.snapshot(a); if (!v.busy) return v; await new Promise(r => setTimeout(r, 10)); } throw new Error('심사가 끝나지 않음'); };
  const clean = v => JSON.parse(JSON.stringify(v));
  const shots = {};
  await s.snapshot(a); await new Promise(r => setTimeout(r, 30));
  shots.empty = clean(await s.snapshot(a));
  await s.act(a, 'pick');
  shots.consent = clean(await s.snapshot(a));
  shots.judging = clean({ ...shots.consent, pending: null, consent: { at: Date.now() }, busy: { at: Date.now(), stage: 'reading', part: 2, total: 4, title: '평가 항목', plan: shots.consent.pending.plan, data: shots.consent.pending.data } });
  await s.act(a, 'consent');
  shots.result = clean(await idle());
  if (shots.result.notice || shots.result.view?.read?.status !== 'ok') throw new Error('결과 판을 만들지 못함: ' + JSON.stringify(shots.result.notice || shots.result.view?.read?.status));
  await s.act(a, 'save');
  shots.saved = clean(await s.snapshot(a));
  await s.act(a, 'drop', { paths: [hwp] });
  shots.locked = clean(await s.snapshot(a));
  shots.usedup = clean({ ...shots.result, free: { limit: 3, used: 3, left: 0 }, notice: { code: 'FREE_USED_UP' } });
  // 받기 전 결과 화면은 「받은 뒤」 판이 없는 결과다(받기 전 그대로)
  shots.settings = shots.result;
  await fsp.rm(root, { recursive: true, force: true });
  const stats = { notes: shots.result.view.read.notes.length, items: shots.result.view.read.items.length, judges: shots.result.view.scores.judges.map(j => j.status) };
  return { shots, stats };
}

const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.html': 'text/html; charset=utf-8', '.json': 'application/json' };
function serve(shots) {
  const page = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>@font-face{font-family:SUIT;src:url('/assets/launcher/SUIT.woff2') format('woff2');font-weight:100 900}
@font-face{font-family:'Inter Tight';src:url('/assets/launcher/InterTight.woff2') format('woff2');font-weight:100 900}
html,body{margin:0;height:100%;background:#000}#sbz-stage{position:fixed;inset:0}#host{height:100%}</style>
<link rel="stylesheet" href="/renderer/solio-bizplan.css"></head><body><div id="sbz-stage"><div id="host"></div></div>
<script type="module">
import { mountSolioBizplan } from '/renderer/solio-bizplan-view.mjs';
const shots = await (await fetch('/shots.json')).json();
const state = new URL(location.href).searchParams.get('state') || 'empty';
const api = { snapshot: async () => shots[state], act: async () => ({ ok: true }), dropFiles: async () => ({ ok: true }), onChanged: () => () => {} };
const view = mountSolioBizplan(document.getElementById('host'), { api, onBack: () => {} });
view.open();
window.__ready = true;
</script></body></html>`;
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/' || u.pathname === '/harness.html') { res.writeHead(200, { 'content-type': TYPES['.html'] }); return res.end(page); }
    if (u.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
    if (u.pathname === '/shots.json') { res.writeHead(200, { 'content-type': TYPES['.json'] }); return res.end(JSON.stringify(shots)); }
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
    const file = path.resolve(DESKTOP, rel);
    if (!file.startsWith(path.join(DESKTOP, 'renderer')) && !file.startsWith(path.join(DESKTOP, 'assets'))) { res.writeHead(404); return res.end(); }
    fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(buf); });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

const PLANS = [
  ['놓기전', 'empty', null, [1440, 390]], ['처음놓을때', 'consent', null, [1440, 390]], ['결과', 'result', null, [1440, 390]],
  ['결과_미리보기', 'result', '바꿀 문장', [1440]], ['심사중', 'judging', null, [1440, 390]], ['받은뒤', 'saved', null, [1440, 390]],
  ['한글파일', 'locked', null, [1440]], ['무료다씀', 'usedup', null, [1440]], ['설정', 'settings', '설정', [1440, 390]],
];
화면시험({ 분: 6 }, async () => {
  const { shots, stats } = await snapshots();
  const server = await serve(shots);
  const base = `http://127.0.0.1:${server.address().port}`;
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ headless: true }));
  const report = { stats, shots: [] };
  try {
    for (const [name, state, click, widths] of PLANS) for (const w of widths) {
      const h = w === 390 ? 844 : 900;
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      const errors = [];
      page.on('pageerror', e => errors.push(String(e)));
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('requestfailed', r => errors.push('요청 실패 ' + r.url()));
      await page.goto(`${base}/harness.html?state=${state}`);
      await page.waitForFunction(() => window.__ready === true && document.querySelector('.sbz .sbz-col'));
      await page.evaluate(() => document.fonts.ready);
      if (click) await page.getByRole('button', { name: new RegExp(click) }).first().click();
      await page.waitForTimeout(800);
      const wide = await page.evaluate(() => {
        const vw = window.visualViewport ? window.visualViewport.width : innerWidth;
        const host = document.querySelector('.sbz');
        const over = [...document.querySelectorAll('.sbz *')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > vw + 0.5 || r.left < -0.5); })
          .slice(0, 5).map(el => el.className || el.tagName);
        return { doc: document.documentElement.scrollWidth - vw, host: host.scrollWidth - host.clientWidth, over };
      });
      const file = path.join(out, `${name}_${w}.png`);
      await page.screenshot({ path: file });
      report.shots.push({ name, w, file: path.relative(REPO, file).replace(/\\/g, '/'), overflow: wide, errors });
      await page.close();
    }
  } finally { await browser.close(); server.close(); }
  console.log(JSON.stringify(report, null, 1));
  const bad = report.shots.filter(s => s.errors.length || s.overflow.doc > 0 || s.overflow.host > 0 || s.overflow.over.length);
  if (bad.length) { console.error('넘침이나 오류가 있다: ' + bad.map(b => b.name + '_' + b.w).join(', ')); process.exitCode = 1; }
});
