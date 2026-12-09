'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const 공개도구 = import('../tools/사이트방문/공개사본.mjs');

const 관용구 = '/korean/idioms/', 업무 = '/shift/ai-one-task/', 진단 = '/studio/fit/';
const 복사앱 = [
  'function renderFill() {',
  '  async function doCopy() {',
  '    const ok = await copyText(p.text);',
  '    if (ok) { done(); } else { retry(); }',
  '  }',
  '}',
].join('\n');

function 시험자리(t) {
  const 임시 = path.resolve(__dirname, '../.tmp');
  fs.mkdirSync(임시, { recursive: true });
  const 폴더 = fs.mkdtempSync(path.join(임시, 'action-build-test-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 기준 = path.join(폴더, 'scope.json');
  fs.writeFileSync(기준, JSON.stringify({version:1, measured:['/'], excluded:[], note:'유지'}));
  return { 폴더, 기준, 출력: path.join(폴더, '후보') };
}

test('관용구 공개 후보는 원본과 분리하고 명시한 현재 측정 목록을 보존한다', async t => {
  const { 공개사본, 화면앱 } = await 공개도구;
  const { 기준, 출력 } = 시험자리(t);
  const 원본 = path.resolve(__dirname, '../experiences/idiom-daily');
  const 원문 = fs.readFileSync(path.join(원본, 'app.js'), 'utf8');
  공개사본({ 원본, 기준, 출력, 경로: 관용구 });
  const 받아 = 이름 => fs.readFileSync(path.join(출력, 'korean/idioms', 이름), 'utf8');
  const 사본 = 받아('app.js');
  assert.equal(fs.readFileSync(path.join(원본, 'app.js'), 'utf8'), 원문);
  assert.ok(사본.includes('./core-action.mjs'));
  assert.ok(받아('core-action.mjs').includes('idiom_daily_complete'));
  assert.match(받아('style.css'), /\.literal\s*>\s*\.en(?:\[lang="?en"?\])?\s*\{\s*color:\s*var\(--muted\)/);
  assert.equal((받아('index.html').match(/visit-count\.js/g) || []).length, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(출력,'site-visit-scope.json'))), {
    version:1, measured:['/', 관용구], excluded:[], note:'유지'
  });
  assert.throws(() => 화면앱(관용구, 사본), /이미/);
  assert.throws(() => 공개사본({ 원본, 기준, 출력, 경로: 관용구 }), /이미/);
  for (const 수정 of [원문.replace('const last = isDone(day);','const last = true;'),
    원문.replace('store.save(state);','store.save(state);\n  store.save(state);')]) {
    assert.throws(() => 화면앱(관용구, 수정), /한 곳/);
  }
});

test('관용구의 진행 점을 이름 있는 한 그림으로 읽고 원본이 수정돼 있어도 역할을 중복하지 않는다', async () => {
  const { 화면앱 } = await 공개도구;
  const { parse } = require('acorn');
  const 원문 = fs.readFileSync(path.resolve(__dirname, '../experiences/idiom-daily/app.js'), 'utf8');
  const 기대 = 화면앱(관용구, 원문);
  const 함수들 = parse(기대, { ecmaVersion:'latest', sourceType:'module' }).body;
  const 함수 = 함수들.find(n => n.id?.name === 'top');
  const h = (종류, 속성, ...자식) => ({ 종류, 속성, 자식 });
  const 머리 = require('node:vm').runInNewContext('(' + 기대.slice(함수.start, 함수.end) + ')', { h });
  for (const 차례 of [0, 1, 2]) {
    const 날 = { a:[0, 1, 2].map(i => i < 차례 ? true : null) };
    const 진행 = 머리(날, 차례).자식.find(n => n.속성.class === 'steps');
    assert.equal(진행.속성.role, 'img');
    assert.equal(진행.속성['aria-label'], `세 문제 가운데 ${차례 + 1}번째`);
  }
  const 역할있음 = 원문.replace("class: 'steps'", "role: 'img', class: 'steps'");
  assert.equal(화면앱(관용구, 역할있음), 기대);
  assert.throws(() => 화면앱(관용구, 원문.replace("class: 'steps'", "role: 'button', class: 'steps'")), /역할/);
  const 지시문 = 함수들.find(n => n.id?.name === 'questionHead');
  const 질문 = require('node:vm').runInNewContext('(' + 기대.slice(지시문.start, 지시문.end) + ')', {
    h, ASK:{ blank:['빈칸 질문', 'Question'] }, en:글 => 글, exampleParts:() => [],
  });
  const 빈칸 = 질문({ example:{ ko:'문장' } }, { format:'blank' });
  assert.equal(빈칸.filter(n => n.종류 === 'h1').length, 1);
  assert.equal(빈칸[0].종류, 'h1');
  assert.equal(빈칸[0].속성.class, 'ask');
});

test('SHIFT는 실제 복사의 성공 분기 하나를 확인하고 자산이나 원본이 바뀌면 새 후보를 남기지 않는다', async t => {
  const { 공개사본, 화면앱 } = await 공개도구;
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.join(폴더, '원본');
  fs.mkdirSync(path.join(원본, 'assets/brand'), { recursive: true });
  const 적기 = (이름, 값) => fs.writeFileSync(path.join(원본, 이름), 값);
  적기('index.html', '<link rel="stylesheet" href="./style.css"><script type="module" src="./app.js"></script>');
  적기('app.js', 복사앱);
  적기('core.mjs','export {};'); 적기('data.mjs','export {};');
  assert.throws(() => 공개사본({원본, 기준, 출력, 경로:업무}), /style\.css.*suit-one-task\.woff2/);
  assert.equal(fs.existsSync(출력), false);
  적기('style.css', 'body{}'); 적기('assets/suit-one-task.woff2','fixture');
  assert.throws(() => 공개사본({원본, 기준, 출력, 경로:업무}), /OFL\.txt/);
  적기('assets/OFL.txt', 'license fixture');
  적기('assets/brand/synk-master-dark.svg', '<svg></svg>');
  적기('assets/brand/favicon.svg', '<svg></svg>');
  공개사본({원본, 기준, 출력, 경로:업무});
  assert.equal(fs.readFileSync(path.join(출력, 'shift/ai-one-task/assets/OFL.txt'), 'utf8'), 'license fixture');
  const src = fs.readFileSync(path.join(출력,'shift/ai-one-task/app.js'),'utf8');
  assert.match(src, /if \(ok\) \{\s*import\(['"]\.\/core-action\.mjs['"]\)/);
  assert.ok(!src.slice(src.indexOf('else')).includes('core-action.mjs'));
  assert.throws(() => 화면앱(업무, 복사앱.replace('if (ok)', 'if (!ok)')), /한 곳/);
  assert.throws(() => 화면앱(업무, 복사앱.replace('if (ok)', 'if (ok) {}\n if (ok)')), /한 곳/);
});

test('두 실제 화면을 이어서 준비하면 같은 측정 목록에 들어가고 SHIFT 배포 자산만 복사된다', async t => {
  const { 공개사본 } = await 공개도구;
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.resolve(__dirname, '../experiences/ai-one-task');
  const 다음 = path.join(폴더, 'SHIFT');
  공개사본({ 원본: path.resolve(__dirname, '../experiences/idiom-daily'), 경로: 관용구, 기준, 출력 });
  공개사본({ 원본, 경로: 업무, 기준: path.join(출력, 'site-visit-scope.json'), 출력: 다음 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(다음, 'site-visit-scope.json'))).measured, ['/', 관용구, 업무]);
  const 화면 = path.join(다음, 'shift/ai-one-task');
  for (const 파일 of ['style.css', 'core.mjs', 'data.mjs', 'assets/suit-one-task.woff2', 'assets/OFL.txt']) {
    assert.deepEqual(fs.readFileSync(path.join(화면, 파일)), fs.readFileSync(path.join(원본, 파일)));
  }
  assert.match(fs.readFileSync(path.join(화면, 'core-action.mjs'), 'utf8'), /ai_one_task_copy/);
  assert.deepEqual(fs.readdirSync(화면).sort(), ['app.js', 'assets', 'core-action.mjs', 'core.mjs', 'data.mjs', 'index.html', 'style.css']);
});

test('중첩 import와 fetch, CSS 참조가 공개 파일 안에서 확정될 때만 후보를 만든다', async t => {
  const { 공개사본 } = await 공개도구;
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.join(폴더, '소스');
  fs.cpSync(path.resolve(__dirname, '../experiences/idiom-daily'), 원본, { recursive: true });
  const 생성 = () => 공개사본({ 원본, 기준, 출력, 경로: 관용구 });
  const js = path.join(원본, 'app.js'), css = path.join(원본, 'style.css');
  const 앱 = fs.readFileSync(js, 'utf8'), 스타일 = fs.readFileSync(css, 'utf8');
  for (const [파일, 내용, 이유] of [
    [js, 'function lazy() { return () => import("./extra.mjs"); }', /extra\.mjs/],
    [js, 'const lazy = file => import(file);', /확정/],
    [js, 'const lazy = () => import("core.mjs");', /core\.mjs/],
    [js, 'const lazy = () => window.fetch("./private.json");', /private\.json/],
    [js, 'const read = window.fetch.bind(window); const load = () => read("extra.json");', /간접 fetch/],
    [js, 'const read = fetch; const load = () => read("extra.json");', /간접 fetch/],
    [js, 'const { fetch: read } = globalThis; const load = () => read("extra.json");', /간접/],
    [js, 'const load = (w = window) => w.fetch("./extra.json"); load();', /간접/],
    [js, 'const load = () => fetch("https://name@synk.im/korean/idioms/data.json");', /사용자 정보/],
    [js, 'const load = () => fetch("https://:secret@synk.im/korean/idioms/data.json");', /사용자 정보/],
    [js, 'const lazy = file => fetch(file);', /확정/],
    [css, '@import "./missing.css" screen;', /missing\.css/],
    [css, 'body { background: url(./missing.png); }', /missing\.png/],
  ]) {
    fs.writeFileSync(파일, 내용 + '\n' + (파일 === js ? 앱 : 스타일));
    assert.throws(생성, 이유);
    assert.equal(fs.existsSync(출력), false);
    fs.writeFileSync(파일, 파일 === js ? 앱 : 스타일);
  }
  fs.appendFileSync(js, '\nconst { location: pageLocation } = window;\n' +
    'const loadBank = () => typeof fetch === "function" && Promise.all([import(`./core.mjs`), fetch("data.json?v=1"), window.fetch("./data.json")]);\n');
  fs.appendFileSync(css, '\n/* @import "./comment.css"; */\n');
  assert.equal(생성(), 출력);
});

test('생성된 송신 모듈은 같은 방문 제외 조건을 지키고 익명 설문 한 칸만 POST한다', async t => {
  const { 공개사본 } = await 공개도구;
  const { 폴더, 기준, 출력 } = 시험자리(t);
  공개사본({ 원본: path.resolve(__dirname,'../experiences/idiom-daily'), 기준, 출력, 경로:관용구 });
  const 송신코드 = fs.readFileSync(path.join(출력, 'korean/idioms/core-action.mjs'), 'utf8');
  const 게이트 = path.join(폴더,'gate.mjs');
  fs.writeFileSync(게이트, `
    export function pageOf(href) {
      const page = new URL(href).pathname;
      return ["/korean/idioms/index.html", "/korean/idioms"].includes(page) ? "/korean/idioms/" : page;
    }
    export function counting(w,d) { return !w.navigator.globalPrivacyControl && !d.prerendering && !w.location.search }
    export const FORM = {action:'https://example.invalid/form',record:'entry.test'};
  `);
  const 자산 = '/assets/v10/visit-count.js?v=37cff7e301e4';
  assert.equal(송신코드.split(자산).length, 2);
  const 실행파일 = path.join(폴더,'action.mjs');
  fs.writeFileSync(실행파일, 송신코드.replace(자산,pathToFileURL(게이트).href));
  const 주소 = new URL('https://synk.im' + 관용구);
  const 브라우저 = { location:주소,navigator:{globalPrivacyControl:false} }, 문서 = {prerendering:false};
  const 옛값 = Object.fromEntries(['window','location','document'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  for (const [k,v] of Object.entries({window:브라우저,location:주소,document:문서})) Object.defineProperty(globalThis,k,{configurable:true,value:v});
  t.after(()=>{ for (const [k,v] of Object.entries(옛값)) { if (v) Object.defineProperty(globalThis,k,v); else delete globalThis[k]; } });
  const 요청들 = [];
  t.mock.method(globalThis,'fetch',async (url, opts)=>{ 요청들.push([url,opts]); throw Error('시험에서 실제 송신 차단'); });
  const {sendCoreAction} = await import(pathToFileURL(실행파일));
  await sendCoreAction();
  assert.equal(요청들.length,1);
  const [url,opts]=요청들[0];
  assert.equal(url,'https://example.invalid/form');
  assert.deepEqual([opts.method,opts.credentials,opts.referrerPolicy,opts.mode,opts.keepalive,opts.redirect ?? 'follow'],['POST','omit','no-referrer','no-cors',true,'follow']);
  assert.deepEqual([...opts.body.keys()],['entry.test']);
  assert.deepEqual(JSON.parse(opts.body.get('entry.test')),{판:'action-v1',쪽:관용구,행동:'idiom_daily_complete'});
  주소.search='?nocount=1'; await sendCoreAction();
  주소.search=''; 브라우저.navigator.globalPrivacyControl=true; await sendCoreAction();
  브라우저.navigator.globalPrivacyControl=false; 문서.prerendering=true; await sendCoreAction();
  문서.prerendering=false; 주소.pathname='/'; await sendCoreAction();
  assert.equal(요청들.length,1);
  for (const 별칭 of [관용구 + 'index.html', 관용구.slice(0, -1)]) {
    주소.pathname = 별칭;
    await sendCoreAction();
  }
  assert.deepEqual(요청들.map(([, 옵션]) => JSON.parse(옵션.body.get('entry.test')).쪽), [관용구, 관용구, 관용구]);
});

const 진단필수 = ['index.html', 'app.js', 'core.mjs', 'data.mjs', 'audit.mjs', 'handoff.mjs', 'style.css', 'assets/suit-studio-fit.woff2',
  'assets/inter-tight-studio-fit.woff2', 'assets/dm-mono-studio-fit.woff2', 'assets/OFL.txt', 'assets/brand/synk-master-dark.svg', 'assets/brand/favicon.svg'];
const 진단앱 = [
  "import { memoOf } from './core.mjs';",
  'async function copyText() { return true; }',
  'async function doCopy() {',
  '  const memoText = memoOf();',
  '  const ok = await copyText(memoText);',
  '  if (ok) { done(); } else { selectNode(memo); }',
  '}',
].join('\n');
const 진단주소 = 'https://workspace.synk.im/pulse/api/free-audit';
const 진단감사 = `export const AUDIT_URL = '${진단주소}';\nexport const AUDIT_TIMEOUT_MS = 8000;\n`;
const 인계주소 = 'https://workspace.synk.im/api/public/handoff/redeem';
const 진단인계 = `export const HANDOFF_REDEEM_URL = '${인계주소}';\nexport async function redeem({ fetchImpl } = {}) { return fetchImpl ? fetchImpl('x', {}) : null; }\n`;

test('화면 등록표는 네 화면의 행동 · 필수 파일 · 방문 조건을 한곳에 두고 등록 안 된 화면은 거부한다', async () => {
  const { 화면규칙, 화면앱, 행동모듈 } = await 공개도구;
  assert.deepEqual([...화면규칙.keys()], [관용구, 업무, 진단, 유학]);
  assert.deepEqual([...화면규칙.values()].map(r => [r.행동, r.방문필수]),
    [['idiom_daily_complete', true], ['ai_one_task_copy', false], ['studio_fit_brief_copy', false], ['path_study_check_copy', false]]);
  assert.deepEqual(화면규칙.get(진단).필수파일, 진단필수);
  const 목록 = require('../tools/사이트방문/핵심행동목록.json');
  for (const [쪽, 규칙] of 화면규칙) assert.ok(목록[쪽].includes(규칙.행동), 쪽);
  assert.match(행동모듈(진단), /studio_fit_brief_copy/);
  assert.match(행동모듈(진단), /\/studio\/fit\//);
  for (const 쪽 of ['/studio/', '/__proto__/', 'constructor']) {
    assert.throws(() => 화면앱(쪽, 진단앱), /등록되지 않은/);
    assert.throws(() => 행동모듈(쪽), /허용 목록/);
  }
});

test('광고 진단 공개 후보는 실제 원본에서 성공 분기 한 곳에만 송신을 넣고 방문 집계를 자동으로 싣는다', async t => {
  const { 공개사본, 화면앱 } = await 공개도구;
  const { 기준, 출력 } = 시험자리(t);
  const 원본 = path.resolve(__dirname, '../experiences/studio-fit');
  const 원문 = fs.readFileSync(path.join(원본, 'app.js'), 'utf8');
  assert.ok(!fs.readFileSync(path.join(원본, 'index.html'), 'utf8').includes('visit-count'), '원본에는 방문 송신을 직접 싣지 않는다');
  공개사본({ 원본, 기준, 출력, 경로: 진단 });
  const 화면 = path.join(출력, 'studio/fit');
  const 받아 = 이름 => fs.readFileSync(path.join(화면, 이름), 'utf8');
  assert.equal(fs.readFileSync(path.join(원본, 'app.js'), 'utf8'), 원문);
  const 사본 = 받아('app.js');
  assert.equal(사본.split('./core-action.mjs').length, 2);
  const 함수 = 사본.slice(사본.indexOf('async function doCopy()'));
  assert.match(함수, /const ok = await copyText\(memoText\);\n  if \(ok\) \{\n    import\('\.\/core-action\.mjs'\)\.then\(module => module\.sendCoreAction\(\)\)\.catch\(\(\) => \{\}\);\n/);
  assert.ok(!함수.slice(함수.indexOf('} else {'), 함수.indexOf('\n}\n')).includes('core-action'));
  assert.match(받아('core-action.mjs'), /studio_fit_brief_copy/);
  assert.equal((받아('index.html').match(/visit-count\.js\?v=37cff7e301e4/g) || []).length, 1);
  for (const 파일 of 진단필수.filter(f => !['app.js', 'index.html'].includes(f))) {
    assert.deepEqual(fs.readFileSync(path.join(화면, 파일)), fs.readFileSync(path.join(원본, 파일)), 파일);
  }
  assert.deepEqual(fs.readdirSync(화면).sort(), ['app.js', 'assets', 'audit.mjs', 'core-action.mjs', 'core.mjs', 'data.mjs', 'handoff.mjs', 'index.html', 'style.css']);
  // 진단 인계 코드 꺼내기는 handoff.mjs가 내보낸 HANDOFF_REDEEM_URL을 app.js가 fetch 첫 인자로 그대로 넘긴다
  assert.match(받아('handoff.mjs'), /^export const HANDOFF_REDEEM_URL = 'https:\/\/workspace\.synk\.im\/api\/public\/handoff\/redeem';$/m);
  assert.match(사본, /fetch\(HANDOFF_REDEEM_URL, init\)/);
  assert.deepEqual(fs.readdirSync(path.join(화면, 'assets')).sort(), ['OFL.txt', 'brand', 'dm-mono-studio-fit.woff2', 'inter-tight-studio-fit.woff2', 'suit-studio-fit.woff2']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(출력, 'site-visit-scope.json'))).measured, ['/', 진단]);
  assert.throws(() => 화면앱(진단, 사본), /이미/);
});

test('광고 진단은 doCopy의 복사 성공 · 실패 분기 구조가 달라지거나 자산이 빠지면 후보를 남기지 않는다', async t => {
  const { 공개사본, 화면앱 } = await 공개도구;
  assert.match(화면앱(진단, 진단앱), /if \(ok\) \{\n    import\('\.\/core-action\.mjs'\)/);
  for (const [수정, 이유] of [
    [진단앱.replace('if (ok)', 'if (!ok)'), /한 곳/],
    [진단앱.replace(' else { selectNode(memo); }', ''), /분기 구조/],
    [진단앱.replace(' else { selectNode(memo); }', ' else if (ok) { selectNode(memo); }'), /분기 구조/],
    [진단앱.replace(' else { selectNode(memo); }', ' else if (!ok) { selectNode(memo); } else { retry(); }'), /분기 구조/],
    [진단앱.replace('  if (ok)', '  note();\n  if (ok)'), /분기 구조/],
    [진단앱.replace('if (ok) { done(); }', 'if (ok) done();'), /분기 구조/],
    [진단앱.replace('const ok = await copyText(memoText);', 'const ok = await copyText(memoText.trim());'), /한 곳/],
    [진단앱.replace('if (ok) {', 'if (ok) {} if (ok) {'), /한 곳/],
    [진단앱 + '\nasync function doCopy() {}', /already been declared/],
    ['function wrap() {\n' + 진단앱.split('\n').slice(2).join('\n') + '\n}', /한 곳/],
  ]) assert.throws(() => 화면앱(진단, 수정), 이유);

  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.join(폴더, '진단원본');
  fs.mkdirSync(path.join(원본, 'assets/brand'), { recursive: true });
  const 적기 = (이름, 값) => fs.writeFileSync(path.join(원본, 이름), 값);
  적기('index.html', '<link rel="stylesheet" href="./style.css"><script type="module" src="./app.js"></script>');
  적기('app.js', 진단앱);
  for (const 이름 of ['core.mjs', 'data.mjs']) 적기(이름, 'export const memoOf = () => "";');
  적기('audit.mjs', 진단감사);
  적기('handoff.mjs', 진단인계);
  적기('style.css', 'body{}');
  assert.throws(() => 공개사본({ 원본, 기준, 출력, 경로: 진단 }), /suit-studio-fit\.woff2, assets\/inter-tight-studio-fit\.woff2, assets\/dm-mono-studio-fit\.woff2, assets\/OFL\.txt/);
  assert.equal(fs.existsSync(출력), false);
  for (const 이름 of ['suit-studio-fit.woff2', 'inter-tight-studio-fit.woff2']) 적기('assets/' + 이름, 'fixture');
  assert.throws(() => 공개사본({ 원본, 기준, 출력, 경로: 진단 }), /dm-mono-studio-fit\.woff2, assets\/OFL\.txt/);
  적기('assets/dm-mono-studio-fit.woff2', '');
  assert.throws(() => 공개사본({ 원본, 기준, 출력, 경로: 진단 }), /dm-mono-studio-fit\.woff2/);
  적기('assets/dm-mono-studio-fit.woff2', 'fixture'); 적기('assets/OFL.txt', 'license fixture');
  적기('assets/brand/synk-master-dark.svg', '<svg></svg>'); 적기('assets/brand/favicon.svg', '<svg></svg>');
  // 소스가 목록 밖 자산을 부르면 거부한다.
  적기('style.css', '@font-face{src:url(./assets/extra.woff2)}');
  assert.throws(() => 공개사본({ 원본, 기준, 출력, 경로: 진단 }), /extra\.woff2/);
  assert.equal(fs.existsSync(출력), false);
  적기('style.css', '@font-face{src:url(./assets/suit-studio-fit.woff2?v=1)}');
  // 원본이 방문 송신의 다른 판을 직접 실으면 거부한다.
  적기('index.html', '<script type="module" src="./app.js"></script><script type="module" src="/assets/v10/visit-count.js?v=old"></script>');
  assert.throws(() => 공개사본({ 원본, 기준, 출력, 경로: 진단 }), /방문 송신 파일/);
  적기('index.html', '<script type="module" src="./app.js"></script>');
  공개사본({ 원본, 기준, 출력, 경로: 진단 });
  assert.match(fs.readFileSync(path.join(출력, 'studio/fit/app.js'), 'utf8'), /if \(ok\) \{\n    import\(/);
});

test('광고 진단의 바깥 fetch는 audit.mjs가 정확한 주소로 내보낸 AUDIT_URL을 가리지 않고 그대로 넘길 때만 된다', async t => {
  const { 공개사본 } = await 공개도구;
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.join(폴더, '진단원본');
  fs.mkdirSync(path.join(원본, 'assets/brand'), { recursive: true });
  const 적기 = (이름, 값) => fs.writeFileSync(path.join(원본, 이름), 값);
  적기('index.html', '<link rel="stylesheet" href="./style.css"><script type="module" src="./app.js"></script>');
  for (const 이름 of ['core.mjs', 'data.mjs']) 적기(이름, 'export const memoOf = () => "";\nexport const AUDIT_URL = "' + 진단주소 + '";');
  적기('style.css', 'body{}');
  for (const 이름 of ['suit-studio-fit.woff2', 'inter-tight-studio-fit.woff2', 'dm-mono-studio-fit.woff2', 'OFL.txt']) 적기('assets/' + 이름, 'fixture');
  적기('assets/brand/synk-master-dark.svg', '<svg></svg>'); 적기('assets/brand/favicon.svg', '<svg></svg>');
  적기('handoff.mjs', 진단인계);
  const 앱 = (머리, 몸) => 머리 + '\n' + 진단앱 + '\n' + 몸;
  const 보내기 = 'async function send(body) { return fetch(AUDIT_URL, { method: "POST", body }); }';
  let 차례 = 0;
  const 만들기 = () => 공개사본({ 원본, 기준, 출력: `${출력}-${차례++}`, 경로: 진단 });
  const 거부 = (이유, 무엇) => {
    const 자리 = `${출력}-${차례}`;
    assert.throws(만들기, 이유, 무엇);
    assert.equal(fs.existsSync(자리), false, 무엇);
  };

  // 원래 이름 그대로 · 별칭으로 가져와도 정확히 확인하고 후보를 만든다
  적기('audit.mjs', 진단감사);
  적기('app.js', 앱("import { AUDIT_URL } from './audit.mjs?v=2';", 보내기));
  assert.ok(fs.existsSync(만들기()));
  적기('app.js', 앱("import { AUDIT_URL as url } from './audit.mjs?v=2';", 'async function send(body) { return window.fetch(url, { method: "POST", body }); }'));
  assert.ok(fs.existsSync(만들기()));
  // 진단 인계 코드 꺼내기: handoff.mjs의 HANDOFF_REDEEM_URL을 그대로 넘기면 되고, 모듈 안에서 자기 이름으로 fetch하거나 주소가 다르면 거부한다
  적기('app.js', 앱("import { AUDIT_URL } from './audit.mjs?v=3';\nimport { HANDOFF_REDEEM_URL, redeem } from './handoff.mjs?v=3';",
    보내기 + '\nredeem({ fetchImpl: (url, init) => fetch(HANDOFF_REDEEM_URL, init) });'));
  assert.ok(fs.existsSync(만들기()));
  적기('handoff.mjs', 진단인계 + 'export function own(init) { return fetch(HANDOFF_REDEEM_URL, init); }\n');
  거부(/handoff\.mjs의 import 또는 fetch 주소를 확정할 수 없습니다/, '모듈 안에서 자기 상수로 fetch');
  적기('handoff.mjs', 진단인계.replace(인계주소, 'https://evil.example/redeem'));
  거부(/HANDOFF_REDEEM_URL/, '인계 주소가 다름');
  적기('handoff.mjs', 진단인계);
  적기('app.js', 앱("import { HANDOFF_REDEEM_URL } from './handoff.mjs?v=3';", 'async function go() { return fetch(HANDOFF_REDEEM_URL + "?x"); }'));
  거부(/주소를 확정할 수 없습니다/, '인계 주소를 식으로 바꿈');

  // audit.mjs의 AUDIT_URL이 다른 주소 · let · 동적 식 · 다시 쓰기 · 두 번 선언이면 거부한다
  적기('app.js', 앱("import { AUDIT_URL } from './audit.mjs?v=2';", 보내기));
  for (const [감사, 무엇] of [
    [진단감사.replace(진단주소, 'https://evil.example/api'), '다른 주소'],
    [진단감사.replace('export const AUDIT_URL', 'export let AUDIT_URL'), 'let'],
    [진단감사.replace('export const AUDIT_URL', 'export var AUDIT_URL'), 'var'],
    ["const 앞 = 'https://workspace.synk.im';\nexport const AUDIT_URL = `${앞}/pulse/api/free-audit`;\n", '동적 템플릿'],
    ["export const AUDIT_URL = 'https://workspace.synk.im' + '/pulse/api/free-audit';\n", '이어 붙인 식'],
    [진단감사 + 'export function bend() { AUDIT_URL = "https://evil.example/api"; }\n', '다시 쓰기'],
    [진단감사 + 'export function bend(AUDIT_URL) { return AUDIT_URL; }\n', '안에서 가림'],
    ["const AUDIT_URL = 'https://evil.example/api';\nexport { AUDIT_URL };\n", '이름만 내보내기'],
    ["const real = '" + 진단주소 + "';\nexport { real as AUDIT_URL };\n", '다른 이름 다시 내보내기'],
  ]) {
    적기('audit.mjs', 감사);
    거부(/AUDIT_URL/, 무엇);
  }
  적기('audit.mjs', 진단감사);

  // app.js에서 가려지거나 · 다시 쓰이거나 · 다른 모듈에서 가져오거나 · 허용 밖 주소면 거부한다
  for (const [머리, 몸, 이유, 무엇] of [
    ["import { AUDIT_URL } from './audit.mjs?v=2';", 'async function send() { const AUDIT_URL = "https://evil.example/api"; return fetch(AUDIT_URL); }', /가려지거나/, '지역 변수로 가림'],
    ["import { AUDIT_URL } from './audit.mjs?v=2';", 'async function send(AUDIT_URL) { return fetch(AUDIT_URL); }', /가려지거나/, '매개변수로 가림'],
    ["import { AUDIT_URL } from './audit.mjs?v=2';", 'try { go(); } catch (AUDIT_URL) { fetch(AUDIT_URL); }', /가려지거나/, 'catch로 가림'],
    ["import { AUDIT_URL } from './audit.mjs?v=2';", 'function AUDIT_URL2() {} class X { m() { const { a: AUDIT_URL } = {}; return fetch(AUDIT_URL); } }', /가려지거나/, '구조 분해로 가림'],
    ["import { AUDIT_URL as url } from './audit.mjs?v=2';", 'async function send() { return fetch(AUDIT_URL); }', /주소를 확정할 수 없습니다/, '별칭인데 원래 이름으로 부름'],
    ["import { AUDIT_URL } from './data.mjs';", 보내기, /주소를 확정할 수 없습니다/, '다른 모듈에서 가져옴'],
    ["import { AUDIT_URL } from './core.mjs?v=2';", 보내기, /주소를 확정할 수 없습니다/, '또 다른 모듈에서 가져옴'],
    ["import { AUDIT_TIMEOUT_MS } from './audit.mjs?v=2';", 'async function send() { return fetch(AUDIT_TIMEOUT_MS); }', /주소를 확정할 수 없습니다/, '허용 밖 이름'],
    ["import { AUDIT_URL } from './audit.mjs?v=2';", 'async function send() { const u = AUDIT_URL; return fetch(u); }', /주소를 확정할 수 없습니다/, '다른 변수로 옮김'],
    ["import { AUDIT_URL } from './audit.mjs?v=2';", 'async function send() { return fetch(AUDIT_URL + "?x=1"); }', /주소를 확정할 수 없습니다/, '식으로 바꿈'],
    ["import { AUDIT_URL } from './audit.mjs?v=2';", 'async function send() { return fetch("https://evil.example/api"); }', /evil\.example/, '허용 밖 외부 주소'],
    ["import { AUDIT_URL } from './audit.mjs?v=2';", 'function relay(u, f) { return f(u); } async function send() { return relay(AUDIT_URL, fetch); }', /간접 fetch/, 'fetch를 callee가 아닌 인자로 넘김(CA1)'],
  ]) {
    적기('app.js', 앱(머리, 몸));
    거부(이유, 무엇);
  }

  // HTML의 importmap · base 태그로 ./audit.mjs나 상대 주소를 다른 곳으로 바꾸려 하면 거부한다(GA1)
  적기('app.js', 앱("import { AUDIT_URL } from './audit.mjs?v=2';", 보내기));
  for (const [html, 이유, 무엇] of [
    ['<script type="importmap">{"imports":{"./audit.mjs?v=2":"./data.mjs"}}</script><link rel="stylesheet" href="./style.css"><script type="module" src="./app.js"></script>', /importmap/, 'importmap'],
    ['<script type=" ImportMap ">{"imports":{"./audit.mjs?v=2":"./data.mjs"}}</script><link rel="stylesheet" href="./style.css"><script type="module" src="./app.js"></script>', /importmap/, 'importmap 대소문자·공백'],
    ['<template shadowrootmode="open"><script type="importmap">{"imports":{"./audit.mjs?v=2":"./data.mjs"}}</script></template><link rel="stylesheet" href="./style.css"><script type="module" src="./app.js"></script>', /importmap/, '선언형 shadow root 안 importmap(r2 GA2)'],
    ['<base href="https://evil.example/"><link rel="stylesheet" href="./style.css"><script type="module" src="./app.js"></script>', /base/, 'base 태그'],
  ]) {
    적기('index.html', html);
    거부(이유, 무엇);
  }
});

test('세 화면을 이어서 준비해도 앞 두 화면의 사본은 진단 등록 전과 같은 규칙으로 나온다', async t => {
  const { 공개사본 } = await 공개도구;
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 업무폴더 = path.join(폴더, 'SHIFT'), 진단폴더 = path.join(폴더, 'FIT');
  공개사본({ 원본: path.resolve(__dirname, '../experiences/idiom-daily'), 경로: 관용구, 기준, 출력 });
  공개사본({ 원본: path.resolve(__dirname, '../experiences/ai-one-task'), 경로: 업무, 기준: path.join(출력, 'site-visit-scope.json'), 출력: 업무폴더 });
  공개사본({ 원본: path.resolve(__dirname, '../experiences/studio-fit'), 경로: 진단, 기준: path.join(업무폴더, 'site-visit-scope.json'), 출력: 진단폴더 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(진단폴더, 'site-visit-scope.json'))).measured, ['/', 관용구, 업무, 진단]);
  const 관용구앱 = fs.readFileSync(path.join(출력, 'korean/idioms/app.js'), 'utf8');
  assert.match(관용구앱, /const __synkWasDone = isDone\(state\.days\[today\]\);\n  state = answer/);
  assert.match(관용구앱, /if \(!__synkWasDone && last\) import\('\.\/core-action\.mjs'\)/);
  const 업무앱 = fs.readFileSync(path.join(업무폴더, 'shift/ai-one-task/app.js'), 'utf8');
  assert.match(업무앱, /const ok = await copyText\(p\.text\);\n    if \(ok\) \{\n      import\('\.\/core-action\.mjs'\)/);
  assert.equal((fs.readFileSync(path.join(업무폴더, 'shift/ai-one-task/index.html'), 'utf8').match(/visit-count/g) || []).length, 1);
});

const 유학 = '/study-abroad/check/';
const 유학원본 = path.resolve(__dirname, '../experiences/study-cost-check');
const 유학동기화 = import('../experiences/study-cost-check/sync-data.mjs').then(m => { m.syncStudyData(); return m; });

function 파일목록(폴더, 앞 = '') {
  const 목록 = [];
  for (const 이름 of fs.readdirSync(폴더)) {
    const 전체 = path.join(폴더, 이름);
    if (fs.statSync(전체).isDirectory()) 목록.push(...파일목록(전체, 앞 + 이름 + '/')); else 목록.push(앞 + 이름);
  }
  return 목록.sort();
}

test('화면 등록표는 행동 허용 목록과 같은 화면을 갖고 유학 확인 화면의 필수 파일을 적는다', async () => {
  const { 화면규칙 } = await 공개도구;
  const 행동목록 = require('../tools/사이트방문/핵심행동목록.json');
  assert.deepEqual([...화면규칙.keys()].sort(), Object.keys(행동목록).sort());
  for (const [쪽, 화면] of 화면규칙) assert.deepEqual(행동목록[쪽], [화면.행동], 쪽);
  assert.deepEqual(행동목록[유학], ['path_study_check_copy']);
  assert.deepEqual([...화면규칙.get(유학).필수파일], ['index.html', 'app.js', 'core.mjs', 'i18n.mjs', 'style.css',
    'generated/study-data.mjs', 'generated/study-shape.mjs', 'assets/suit-study-check.woff2',
    'assets/inter-tight-study-check.woff2', 'assets/dm-mono-study-check.woff2', 'assets/OFL.txt',
    'assets/brand/synk-master-dark.svg', 'assets/brand/favicon.svg']);
});

test('유학 확인 화면 공개 후보는 정본 자료 사본과 필수 파일만 싣고 복사 성공 분기에만 행동을 넣는다', async t => {
  const { 공개사본, 화면앱 } = await 공개도구;
  const { sha256 } = await 유학동기화;
  const { 기준, 출력 } = 시험자리(t);
  const 원문 = fs.readFileSync(path.join(유학원본, 'app.js'), 'utf8');
  공개사본({ 원본: 유학원본, 기준, 출력, 경로: 유학 });
  const 화면 = path.join(출력, 'study-abroad/check');
  assert.deepEqual(파일목록(화면), ['app.js', 'assets/OFL.txt', 'assets/brand/favicon.svg', 'assets/brand/synk-master-dark.svg',
    'assets/dm-mono-study-check.woff2', 'assets/inter-tight-study-check.woff2',
    'assets/suit-study-check.woff2', 'core-action.mjs', 'core.mjs', 'generated/study-data.mjs', 'generated/study-shape.mjs',
    'i18n.mjs', 'index.html', 'style.css']);
  for (const 이름 of ['study-data.mjs', 'study-shape.mjs']) {
    assert.equal(sha256(fs.readFileSync(path.join(화면, 'generated', 이름))),
      sha256(fs.readFileSync(path.resolve(__dirname, '../experiences/path-app', 이름))), 이름);
  }
  assert.equal(fs.readFileSync(path.join(유학원본, 'app.js'), 'utf8'), 원문);
  const 사본 = fs.readFileSync(path.join(화면, 'app.js'), 'utf8');
  assert.match(사본, /const ok = await copyText\(summaryText, isStillCurrent\);\n {2}if \(ok\) \{\n {4}import\('\.\/core-action\.mjs'\)\.then\(module => module\.sendCoreAction\(\)\)\.catch\(\(\) => \{\}\);/);
  assert.equal(사본.split('core-action.mjs').length, 2);
  assert.ok(!사본.slice(사본.indexOf('} else {', 사본.indexOf('async function doCopy'))).includes('core-action.mjs'));
  const 송신 = fs.readFileSync(path.join(화면, 'core-action.mjs'), 'utf8');
  assert.match(송신, /const page = "\/study-abroad\/check\/";/);
  assert.match(송신, /행동: 'path_study_check_copy'/);
  assert.equal((fs.readFileSync(path.join(화면, 'index.html'), 'utf8').match(/visit-count\.js/g) || []).length, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(출력, 'site-visit-scope.json'))).measured, ['/', 유학]);
  assert.throws(() => 화면앱(유학, 사본), /이미/);
  const 원문LF = 원문.replaceAll('\r\n', '\n');
  for (const 수정 of [원문LF.replace('if (ok) {', 'if (!ok) {'), 원문LF.replace('const ok = await copyText(summaryText, isStillCurrent);', 'const ok = await copyText(text, isStillCurrent);'),
    원문LF.replace('  if (ok) {\n    copyDone(seq, rev, true', '  console.log(ok);\n  if (ok) {\n    copyDone(seq, rev, true')]) {
    assert.notEqual(수정, 원문LF, '변형이 원문에 실제로 들어가야 한다');
    assert.throws(() => 화면앱(유학, 수정), /한 곳|달라졌/);
  }
});

test('유학 확인 화면은 자료 사본이 없거나 폴더 밖 또는 목록 밖 자산을 참조하면 후보를 남기지 않는다', async t => {
  const { 공개사본 } = await 공개도구;
  await 유학동기화;
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.join(폴더, '원본');
  fs.cpSync(유학원본, 원본, { recursive: true });
  const 생성 = () => 공개사본({ 원본, 기준, 출력, 경로: 유학 });
  fs.rmSync(path.join(원본, 'generated'), { recursive: true, force: true });
  assert.throws(생성, /generated\/study-data\.mjs, generated\/study-shape\.mjs/);
  assert.equal(fs.existsSync(출력), false);
  fs.cpSync(path.join(유학원본, 'generated'), path.join(원본, 'generated'), { recursive: true });
  const 자료 = path.join(원본, 'generated/study-data.mjs');
  const 자료원문 = fs.readFileSync(자료, 'utf8');
  for (const [내용, 이유] of [
    ['import "../../path-app/extra.mjs";', /extra\.mjs/],
    ['import "./missing.mjs";', /missing\.mjs/],
  ]) {
    fs.writeFileSync(자료, 내용 + '\n' + 자료원문);
    assert.throws(생성, 이유);
    assert.equal(fs.existsSync(출력), false);
  }
  fs.writeFileSync(자료, 자료원문);
  const 스타일 = path.join(원본, 'style.css');
  fs.appendFileSync(스타일, '\n@font-face{font-family:x;src:url(./assets/other.woff2)}\n');
  assert.throws(생성, /other\.woff2/);
  fs.copyFileSync(path.join(유학원본, 'style.css'), 스타일);
  assert.equal(생성(), 출력);
});

test('유학 확인 화면은 generated/ 자료가 PATH 정본과 1바이트라도 다르면 공개 후보를 만들지 않는다', async t => {
  const { 공개사본 } = await 공개도구;
  await 유학동기화;
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.join(폴더, '원본');
  fs.cpSync(유학원본, 원본, { recursive: true });
  for (const 이름 of ['study-data.mjs', 'study-shape.mjs']) {
    const 자료 = path.join(원본, 'generated', 이름);
    const 바이트 = fs.readFileSync(자료);
    const 바뀜 = Buffer.from(바이트);
    const 자리 = 바뀜.indexOf('//') + 2;
    바뀜[자리] = 바뀜[자리] === 0x20 ? 0x21 : 0x20;
    fs.writeFileSync(자료, 바뀜);
    assert.throws(() => 공개사본({ 원본, 기준, 출력, 경로: 유학 }), new RegExp('generated/' + 이름.replace('.', '\\.') + '가 PATH 정본과 다릅니다'));
    assert.equal(fs.existsSync(출력), false);
    fs.writeFileSync(자료, 바이트);
  }
  assert.equal(공개사본({ 원본, 기준, 출력, 경로: 유학 }), 출력);
});

test('화면HTML은 img와 source의 srcset 후보 주소와 WHATWG 디스크립터를 검증한다', async () => {
  const { 화면HTML, srcset후보, srcset서술맞음 } = await 공개도구;
  const 파일들 = new Set(['app.js', 'style.css', 'assets/a.png', 'assets/b.png']);
  const 문서 = 몸 => '<!doctype html><html><head><link rel="stylesheet" href="./style.css"></head><body>' + 몸 +
    '<script type="module" src="./app.js"></script></body></html>';
  assert.deepEqual(srcset후보('./assets/a.png 1x, ./assets/b.png 2x'), [{ url: './assets/a.png', 서술: ['1x'] }, { url: './assets/b.png', 서술: ['2x'] }]);
  assert.deepEqual(srcset후보('./assets/a.png,./assets/b.png'), [{ url: './assets/a.png,./assets/b.png', 서술: [] }]);
  for (const 맞음 of ['.5x', '1.5x', '2x', '0320w', '640w']) assert.equal(srcset서술맞음(맞음), true, 맞음);
  for (const 틀림 of ['2.5w', '0w', '00w', '-1w', '0x', '-1x', '1.5.2x', '2X']) assert.equal(srcset서술맞음(틀림), false, 틀림);
  assert.ok(화면HTML(문서('<img src="./assets/a.png" srcset="./assets/a.png .5x, ./assets/b.png 1.5x">'), 파일들, 업무).includes('visit-count.js'));
  assert.throws(() => 화면HTML(문서('<img src="./assets/a.png" srcset="./assets/a.png,./assets/b.png">'), 파일들, 업무), /공개 사본에 없는 자산/);
  assert.throws(() => 화면HTML(문서('<img src="./assets/a.png" srcset="./assets/a.png 00w">'), 파일들, 업무), /srcset 후보/);
  assert.throws(() => 화면HTML(문서('<img src="./assets/a.png" srcset="./assets/a.png 2x 3x">'), 파일들, 업무), /srcset 후보/);
});

test('관용구 pick에 wasDone이나 내부 이름이 이미 있어도 겹치지 않는 이름으로 넣고 구문이 맞는 사본만 낸다', async () => {
  const { 화면앱 } = await 공개도구;
  const { parse } = require('acorn');
  const 원문 = fs.readFileSync(path.resolve(__dirname, '../experiences/idiom-daily/app.js'), 'utf8');
  const 자리 = 'state = answer(state, today, index, opt.correct);';
  const 겹침 = 원문.replace(자리, 'const wasDone = false;\n  ' + 자리);
  const 사본 = 화면앱(관용구, 겹침);
  assert.doesNotThrow(() => parse(사본, { ecmaVersion: 'latest', sourceType: 'module' }));
  assert.match(사본, /const wasDone = false;/);
  assert.match(사본, /if \(!__synkWasDone && last\) import\(/);
  const 내부이름 = 원문.replace(자리, 'const __synkWasDone = false;\n  ' + 자리);
  const 둘째 = 화면앱(관용구, 내부이름);
  assert.doesNotThrow(() => parse(둘째, { ecmaVersion: 'latest', sourceType: 'module' }));
  assert.match(둘째, /const __synkWasDone_1 = isDone\(state\.days\[today\]\);/);
  assert.match(둘째, /if \(!__synkWasDone_1 && last\) import\(/);
});

test('img와 source의 srcset 후보마다 공개 사본에 있는 자산인지 확인한다', async () => {
  const { 화면HTML, srcset주소들 } = await 공개도구;
  const 파일들 = new Map([['app.js', ''], ['assets/a.png', ''], ['assets/a@2x.png', ''], ['assets/b.webp', '']]);
  const 문서 = 몸 => '<script type="module" src="./app.js"></script>' + 몸;
  for (const 몸 of [
    '<img src="./assets/a.png" srcset="./assets/a.png 1x, ./assets/a@2x.png 2x">',
    '<picture><source srcset="./assets/b.webp 480w,./assets/a.png 960w" type="image/webp"><img src="./assets/a.png"></picture>',
    '<img srcset="./assets/a.png">',
  ]) assert.doesNotThrow(() => 화면HTML(문서(몸), 파일들, 업무), 몸);
  for (const 몸 of [
    '<img src="./assets/a.png" srcset="./assets/a.png 1x, ./assets/missing@2x.png 2x">',
    '<picture><source srcset="./assets/missing.webp 480w"><img src="./assets/a.png"></picture>',
    '<img src="./assets/a.png" srcset="https://example.com/a.png 2x">',
  ]) assert.throws(() => 화면HTML(문서(몸), 파일들, 업무), /공개 사본에 없는 자산/, 몸);
  for (const 값 of ['', ' ', './a.png 1x,, ./b.png 2x', ',./a.png', './a.png 1x,', './a.png 2q',
    './a.png 1x 2x', './a.png 480w 2x', './a.png 1x, ./b.png 1x', './a.png 0x', './a.png 300h']) {
    assert.throws(() => srcset주소들(값), /srcset/, JSON.stringify(값));
  }
  assert.deepEqual(srcset주소들(' ./a.png 1.5x,\n./b.png 2x , ./c.png'), ['./a.png', './b.png', './c.png']);
  assert.deepEqual(srcset주소들('./a.png 480w 300h, ./b.png 960w'), ['./a.png', './b.png']);
  // WHATWG srcset 명세: 너비(w) 후보와 배율(x 또는 생략 1x) 후보 혼용, ASCII 밖 공백(&nbsp;)을 거부한다.
  for (const 값 of ['./a.png 480w, ./b.png 1x', './a.png 480w 300h, ./b.png', './a.png 1x, ./b.png 2x\u00a0']) {
    assert.throws(() => srcset주소들(값), /srcset/, JSON.stringify(값));
  }
  // <template> 안의 비활성·선언적 섀도 <script>는 화면 앱이나 방문 송신으로 인정·허용하지 않는다.
  assert.throws(() => 화면HTML('<template><script type="module" src="./app.js"></script></template>', 파일들, 업무), /템플릿 안에 화면 앱/);
  assert.throws(() => 화면HTML('<script type="module" src="./app.js"></script><div><template shadowrootmode="open"><script type="module" src="./app.js?shadow"></script></template></div>', 파일들, 업무), /템플릿 안에 화면 앱/);
  assert.throws(() => 화면HTML('<script type="module" src="./app.js"></script><div><template shadowrootmode="open"><script type="MODULE" src="./app.js?shadow"></script></template></div>', 파일들, 업무), /템플릿 안에 화면 앱/);
  assert.throws(() => 화면HTML('<script type=" module " src="./app.js"></script>', 파일들, 업무), /type="module"/);
  assert.doesNotThrow(() => 화면HTML('<script type="MODULE" src="./app.js"></script>', 파일들, 업무));
  assert.throws(() => 화면HTML('<script type="module" src="./app.js"></script><template><script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script></template>', 파일들, 업무), /방문 송신/);
  // HTML 표준의 음 아닌 정수는 선행 0을 허용한다. 0800w는 800w이고, 0w와 00w는 0이라 거부한다.
  assert.deepEqual(srcset주소들('./a.png 0800w'), ['./a.png']);
  assert.deepEqual(srcset주소들('./a.png 0800w 0300h, ./b.png 1600w'), ['./a.png', './b.png']);
  for (const 값 of ['./a.png 0w', './a.png 00w', './a.png 800w, ./b.png 0800w', './a.png 800w 0h']) {
    assert.throws(() => srcset주소들(값), /srcset/, 값);
  }
  assert.throws(() => srcset주소들('./a.png 800w, ./b.png 0800w'), /같은 기술자/);
  // 2^53을 넘는 너비도 정밀도를 잃지 않고 서로 다른 기술자로 본다. 선행 0만 다른 같은 너비는 겹침이다.
  assert.deepEqual(srcset주소들('a.webp 9007199254740992w, b.webp 9007199254740993w'), ['a.webp', 'b.webp']);
  assert.throws(() => srcset주소들('a.webp 09007199254740992w, b.webp 9007199254740992w'), /같은 기술자/);
  // 무한대로 넘치는 배율은 0보다 큰 유한 배율이 아니다.
  assert.throws(() => srcset주소들('./a.png 1e400x'), /srcset/);
});

test('관용구 사본은 data.json이 가리키는 소리만 싣고, 소리 폴더가 어긋나면 멈추며, 다른 화면은 필수폴더가 없다', async t => {
  const { 공개사본, 화면규칙 } = await 공개도구;
  assert.deepEqual(화면규칙.get(관용구).필수폴더, ['assets/say']);
  for (const [쪽, 규칙] of 화면규칙) if (쪽 !== 관용구) assert.equal(규칙.필수폴더, undefined, 쪽);
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.join(폴더, '소스');
  fs.cpSync(path.resolve(__dirname, '../experiences/idiom-daily'), 원본, { recursive: true });
  const 자료 = JSON.parse(fs.readFileSync(path.join(원본, 'data.json'), 'utf8'));
  const 가리킴 = [...new Set(자료.items.flatMap(it => Object.values(it.example.audio)))].map(x => path.posix.basename(x)).sort();
  assert.equal(가리킴.length, 자료.items.length * 2);
  공개사본({ 원본, 기준, 출력, 경로: 관용구 });
  const 실린 = fs.readdirSync(path.join(출력, 'korean/idioms/assets/say')).sort();
  assert.deepEqual(실린, 가리킴);
  for (const 이름 of 실린.slice(0, 3)) {
    assert.deepEqual(fs.readFileSync(path.join(출력, 'korean/idioms/assets/say', 이름)), fs.readFileSync(path.join(원본, 'assets/say', 이름)));
  }
  const 소리 = path.join(원본, 'assets/say');
  let 차례 = 0;
  const 다시 = 이유 => {
    차례 += 1;
    assert.throws(() => 공개사본({ 원본, 기준, 출력: path.join(폴더, '다시' + 차례), 경로: 관용구 }), 이유);
  };
  fs.writeFileSync(path.join(소리, 'notes.txt'), 'x');
  다시(/mp3가 아닌/);
  fs.rmSync(path.join(소리, 'notes.txt'));
  fs.writeFileSync(path.join(소리, 'ffffffffff.mp3'), 'x');
  다시(/가리키지 않는/);
  fs.rmSync(path.join(소리, 'ffffffffff.mp3'));
  const 빠질 = path.join(소리, 가리킴[0]);
  const 바이트 = fs.readFileSync(빠질);
  fs.rmSync(빠질);
  다시(/소리 파일이 assets\/say에 없습니다/);
  fs.writeFileSync(빠질, 바이트);
  fs.rmSync(소리, { recursive: true, force: true });
  다시(/폴더를 읽을 수 없습니다/);
});
