'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { 큰견줌 } = require('./lib/큰견줌.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const 공개도구 = import('../tools/사이트방문/공개사본.mjs');

const 한글이름 = '/korean/name/';
const 관용구 = '/korean/idioms/', 업무 = '/shift/ai-one-task/', 진단 = '/studio/fit/', 맞춤진단 = '/diagnosis/', 영문진단 = '/en/diagnosis/', 영문광고 = '/en/studio/fit/', 모의시험 = '/korean/topik-mock/', 만료확인 = '/study-abroad/topik-expiry/';
// 공개 사본을 만들지 않고 public/assets/v13/hub-action.js가 직접 행동을 보내는 허브 네 쪽
const 허브들 = ['/entertainment/artist/', '/en/entertainment/artist/', '/entertainment/contents/', '/en/entertainment/contents/'];
// 공개 사본을 만들지 않고 public/assets/v13/study-home.js가 앱 열기를 직접 보내는 유학 안내 홈 두 쪽
const 유학홈 = ['/study-abroad/', '/en/study-abroad/'];
const 맞춤진단필수 = ['index.html', 'app.js', 'core.mjs', 'data.mjs', 'handoff-client.mjs', 'share-card.mjs', 'style.css'];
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

test('공개 사본의 일시 잠금은 Windows에서만 재시도하고 다른 작업자의 출력은 모든 환경에서 보존한다', async t => {
  const { 공개사본 } = await 공개도구;
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.resolve(__dirname, '../experiences/idiom-daily');
  const 기존 = fs.renameSync;
  let 시도 = 0;
  const 경합 = path.join(폴더, '먼저만듦');
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === 출력 && ++시도 === 1) throw Object.assign(new Error('일시 잠금'), { code: 'EPERM' });
    if (to === 경합) {
      fs.mkdirSync(경합);
      fs.writeFileSync(path.join(경합, '기존.txt'), '유지');
      throw Object.assign(new Error('이미 생성'), { code: 'EACCES' });
    }
    return 기존(from, to);
  });
  const 만들기 = () => 공개사본({ 원본, 기준, 출력, 경로: 관용구 });
  if (process.platform === 'win32') {
    assert.equal(만들기(), 출력);
    assert.ok(시도 >= 2);
    assert.ok(fs.existsSync(path.join(출력, 'korean/idioms/index.html')));
  } else {
    assert.throws(만들기, { code: 'EPERM' });
    assert.equal(시도, 1);
    assert.equal(fs.existsSync(출력), false);
  }
  assert.throws(() => 공개사본({ 원본, 기준, 출력: 경합, 경로: 관용구 }), { code: 'EACCES' });
  assert.deepEqual(fs.readdirSync(경합), ['기존.txt']);
  assert.equal(fs.readFileSync(path.join(경합, '기존.txt'), 'utf8'), '유지');
  assert.equal(fs.readdirSync(폴더).some(n => n.startsWith('.core-action-')), false);
});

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
  assert.throws(() => 공개사본({원본, 기준, 출력, 경로:업무}), /style\.css, share-card\.mjs, assets\/suit-one-task\.woff2/);
  적기('share-card.mjs', 'export const buildShareCardModel = () => null;');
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
  for (const 파일 of ['style.css', 'core.mjs', 'data.mjs', 'share-card.mjs', 'assets/suit-one-task.woff2', 'assets/OFL.txt']) {
    큰견줌(fs.readFileSync(path.join(화면, 파일)), fs.readFileSync(path.join(원본, 파일)));
  }
  assert.match(fs.readFileSync(path.join(화면, 'core-action.mjs'), 'utf8'), /ai_one_task_copy/);
  assert.deepEqual(fs.readdirSync(화면).sort(), ['app.js', 'assets', 'core-action.mjs', 'core.mjs', 'data.mjs', 'index.html', 'share-card.mjs', 'style.css']);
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

const 진단필수 = ['index.html', 'app.js', 'core.mjs', 'data.mjs', 'audit.mjs', 'handoff.mjs', 'share-card.mjs', 'style.css', 'assets/suit-studio-fit.woff2',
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

test('화면 등록표는 열 화면의 행동 · 필수 파일 · 방문 조건을 한곳에 두고 등록 안 된 화면은 거부한다', async () => {
  const { 화면규칙, 화면앱, 행동모듈 } = await 공개도구;
  assert.deepEqual([...화면규칙.keys()], [관용구, 업무, 진단, 유학, 맞춤진단, 영문진단, 영문광고, 모의시험, 만료확인, 한글이름]);
  assert.deepEqual([...화면규칙.values()].map(r => [r.행동, r.방문필수]),
    [['idiom_daily_complete', true], ['ai_one_task_copy', false], ['studio_fit_brief_copy', false], ['path_study_check_copy', false],
      ['boss_diagnosis_copy', true], ['boss_diagnosis_en_copy', true], ['studio_fit_en_brief_copy', true], ['topik_mock_complete', false], ['topik_expiry_calendar', false],
      ['name_hangul_card_save', false]]);
  assert.deepEqual([...화면규칙].filter(([, r]) => r.보조행동).map(([쪽]) => 쪽), [만료확인, 한글이름]);
  assert.ok(화면규칙.get(관용구).필수파일.includes('share-card.mjs'));
  assert.ok(화면규칙.get(업무).필수파일.includes('share-card.mjs'));
  assert.deepEqual(화면규칙.get(맞춤진단).필수파일, 맞춤진단필수);
  assert.match(행동모듈(맞춤진단), /boss_diagnosis_copy/);
  assert.match(행동모듈(맞춤진단), /\/diagnosis\//);
  assert.deepEqual(화면규칙.get(영문진단).필수파일, 맞춤진단필수);
  assert.match(행동모듈(영문진단), /boss_diagnosis_en_copy/);
  assert.match(행동모듈(영문진단), /\/en\/diagnosis\//);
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
    큰견줌(fs.readFileSync(path.join(화면, 파일)), fs.readFileSync(path.join(원본, 파일)), 파일);
  }
  assert.deepEqual(fs.readdirSync(화면).sort(), ['app.js', 'assets', 'audit.mjs', 'core-action.mjs', 'core.mjs', 'data.mjs', 'handoff.mjs', 'index.html', 'share-card.mjs', 'style.css']);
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
  적기('share-card.mjs', 'export const buildShareCardModel = () => null;');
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
  적기('share-card.mjs', 'export const buildShareCardModel = () => null;');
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
  적기('share-card.mjs', 'export const buildShareCardModel = () => null;');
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

test('화면 등록표는 허브 네 쪽, 유학 안내 홈 두 쪽과 따로 싣는 화면을 뺀 행동 허용 목록과 같은 화면을 갖고 유학 확인 화면의 필수 파일을 적는다', async () => {
  const { 화면규칙, 따로싣는화면 } = await 공개도구;
  const 행동목록 = require('../tools/사이트방문/핵심행동목록.json');
  // WORLD는 제 공개 빌드가 싣는다(송신 시험은 tests/world-core-action.test.mjs)
  assert.deepEqual([...따로싣는화면], ['/world/', '/shift/solio/', '/en/shift/', '/korean/mongle/',
    '/study-abroad/mn/', '/study-abroad/mn/jbnu-ug/', '/study-abroad/mn/jbnu-lang/', '/study-abroad/mn/wku-ug/', '/study-abroad/mn/wku-lang/', '/study-abroad/mn/jj-ug/', '/study-abroad/mn/this-week/', '/shift/ai-homework/', '/level/', '/reserve/']);
  assert.deepEqual([...화면규칙.keys(), ...허브들, ...유학홈, ...따로싣는화면].sort(), Object.keys(행동목록).sort());
  for (const [쪽, 화면] of 화면규칙) assert.deepEqual(행동목록[쪽], [화면.행동, ...(화면.보조행동 || []), ...(화면.지난행동 || [])], 쪽);
  assert.deepEqual(행동목록[유학], ['path_study_check_copy']);
  assert.deepEqual([...화면규칙.get(유학).필수파일], ['index.html', 'app.js', 'core.mjs', 'i18n.mjs', 'share-card.mjs', 'style.css',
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
    'i18n.mjs', 'index.html', 'share-card.mjs', 'style.css']);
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
    큰견줌(fs.readFileSync(path.join(출력, 'korean/idioms/assets/say', 이름)), fs.readFileSync(path.join(원본, 'assets/say', 이름)));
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

// ── 60초 진단(/diagnosis/): 문서 전체 복사 성공 · synk.im 공용 자산 · 이어받기 두 주소 ──
const 맞춤진단원본 = path.resolve(__dirname, '../experiences/boss-diagnosis');
const 인계발급 = 'https://workspace.synk.im/api/public/handoff';
const 인계철회 = 'https://workspace.synk.im/api/public/handoff/withdraw';

test('60초 진단 공개 후보는 실제 원본의 문서 전체 복사 성공 분기 한 곳에만 송신을 넣고 공용 자산과 공식 주소만 사본 밖으로 둔다', async t => {
  const { 공개사본, 화면앱 } = await 공개도구;
  const { 기준, 출력 } = 시험자리(t);
  const 원문 = fs.readFileSync(path.join(맞춤진단원본, 'app.js'), 'utf8');
  공개사본({ 원본: 맞춤진단원본, 기준, 출력, 경로: 맞춤진단 });
  const 화면 = path.join(출력, 'diagnosis');
  const 받아 = 이름 => fs.readFileSync(path.join(화면, 이름), 'utf8');
  assert.equal(fs.readFileSync(path.join(맞춤진단원본, 'app.js'), 'utf8'), 원문);
  assert.deepEqual(파일목록(화면), ['app.js', 'core-action.mjs', 'core.mjs', 'data.mjs', 'handoff-client.mjs', 'index.html', 'share-card.mjs', 'style.css']);
  const 사본 = 받아('app.js');
  assert.equal(사본.split('./core-action.mjs').length, 2);
  const 복사 = 사본.slice(사본.indexOf('  async function doCopy()'));
  assert.match(복사, /const ok = await copyText\(d\.text\);\n {4}if \(ok\) \{\n {6}import\('\.\/core-action\.mjs'\)\.then\(module => module\.sendCoreAction\(\)\)\.catch\(\(\) => \{\}\);/);
  assert.ok(!복사.slice(복사.indexOf('} else {'), 복사.indexOf('\n  }\n')).includes('core-action'));
  assert.match(받아('core-action.mjs'), /행동: 'boss_diagnosis_copy'/);
  assert.match(받아('core-action.mjs'), /const page = "\/diagnosis\/";/);
  // 원본이 방문 송신을 직접 싣는다(방문필수). 사본에 한 번만 있다
  assert.equal((받아('index.html').match(/visit-count\.js\?v=37cff7e301e4/g) || []).length, 1);
  assert.match(받아('index.html'), /<link rel="canonical" href="https:\/\/synk\.im\/diagnosis\/">/);
  for (const 파일 of 맞춤진단필수.filter(f => !['app.js', 'index.html'].includes(f))) {
    큰견줌(fs.readFileSync(path.join(화면, 파일)), fs.readFileSync(path.join(맞춤진단원본, 파일)), 파일);
  }
  // 바깥 요청은 handoff-client.mjs가 내보낸 두 주소 상수를 app.js가 fetch 첫 인자로 그대로 넘기는 두 곳뿐이다
  assert.match(받아('handoff-client.mjs'), /^export const HANDOFF_ENDPOINT = 'https:\/\/workspace\.synk\.im\/api\/public\/handoff';$/m);
  assert.match(받아('handoff-client.mjs'), /^export const HANDOFF_WITHDRAW_URL = 'https:\/\/workspace\.synk\.im\/api\/public\/handoff\/withdraw';$/m);
  assert.ok(!/globalThis\.fetch|\bfetch\(/.test(받아('handoff-client.mjs')), 'handoff-client.mjs는 전역 요청 함수를 직접 쓰지 않는다');
  assert.deepEqual([...사본.matchAll(/\bfetch\(([^,)]*)/g)].map(m => m[1]), ['HANDOFF_WITHDRAW_URL', 'HANDOFF_ENDPOINT']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(출력, 'site-visit-scope.json'))).measured, ['/', 맞춤진단]);
  assert.throws(() => 화면앱(맞춤진단, 사본), /이미/);
  const 원문LF = 원문.replaceAll('\r\n', '\n');
  for (const 수정 of [원문LF.replace('    if (ok) { flash(copyBtn', '    if (!ok) { flash(copyBtn'),
    원문LF.replace('const ok = await copyText(d.text);', 'const ok = await copyText(d.title);'),
    원문LF.replace('    const ok = await copyText(d.text);\n    if (ok)', '    const ok = await copyText(d.text);\n    note = "";\n    if (ok)')]) {
    assert.notEqual(수정, 원문LF, '변형이 원문에 실제로 들어가야 한다');
    assert.throws(() => 화면앱(맞춤진단, 수정), /한 곳|달라졌/);
  }
});

test('60초 진단은 등록한 공용 자산과 이 화면의 canonical만 사본 밖 주소로 받고, 그 밖의 절대 경로와 외부 주소는 막는다', async t => {
  const { 공개사본, 화면HTML } = await 공개도구;
  const 파일들 = new Map([['app.js', ''], ['style.css', '']]);
  const 방문 = '<script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script>';
  const 문서 = 머리 => '<!doctype html><html><head>' + 머리 + '<link rel="stylesheet" href="./style.css?v=4"><script type="module" src="./app.js?v=4"></script>' + 방문 + '</head><body></body></html>';
  for (const 머리 of [
    '<link rel="canonical" href="https://synk.im/diagnosis/">',
    '<link rel="icon" href="/assets/v13/img/favicon.svg" type="image/svg+xml">',
    '<link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-synk-20260919-32.png">',
    '<link rel="preload" href="/assets/v13/fonts/SUIT.woff2" as="font" type="font/woff2" crossorigin>',
    '<img src="/assets/v13/img/synk-master-dark.svg" alt="SYNK">',
  ]) assert.doesNotThrow(() => 화면HTML(문서(머리), 파일들, 맞춤진단), 머리);
  for (const 머리 of [
    '<link rel="canonical" href="https://synk.im/studio/fit/">',
    '<link rel="canonical" href="https://evil.example/diagnosis/">',
    '<link rel="canonical alternate" href="https://synk.im/diagnosis/">',
    '<link rel="stylesheet" href="https://synk.im/diagnosis/">',
    '<link rel="icon" href="/assets/v13/img/other.svg">',
    '<link rel="preload" href="/assets/v13/fonts/SUIT.woff2?v=2" as="font">',
    '<script type="module" src="/assets/v13/img/favicon.svg"></script>',
    '<img src="https://synk.im/assets/v13/img/synk-master-dark.svg">',
    '<img src="./assets/missing.png">',
  ]) assert.throws(() => 화면HTML(문서(머리), 파일들, 맞춤진단), /공개 사본에 없는 자산/, 머리);
  // 다른 화면은 공용 자산을 받지 않는다(기존 규칙 그대로). canonical은 그 화면 자기 주소일 때만 받는다(내려받는 자산이 아니다)
  assert.throws(() => 화면HTML(문서('<link rel="icon" href="/assets/v13/img/favicon.svg">'), 파일들, 업무), /공개 사본에 없는 자산/);
  assert.doesNotThrow(() => 화면HTML(문서('<link rel="canonical" href="https://synk.im/shift/ai-one-task/">'), 파일들, 업무));
  assert.throws(() => 화면HTML(문서('<link rel="canonical" href="https://synk.im/diagnosis/">'), 파일들, 업무), /공개 사본에 없는 자산/);

  // CSS url()도 등록한 공용 자산만 받고, 모듈 import에는 공용 자산을 쓰지 못한다
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.join(폴더, '원본');
  fs.cpSync(맞춤진단원본, 원본, { recursive: true });
  let 차례 = 0;
  const 만들기 = () => 공개사본({ 원본, 기준, 출력: `${출력}-${차례++}`, 경로: 맞춤진단 });
  const css = path.join(원본, 'style.css'), js = path.join(원본, 'share-card.mjs');
  const 스타일 = fs.readFileSync(css, 'utf8'), 카드 = fs.readFileSync(js, 'utf8');
  assert.ok(fs.existsSync(만들기()));
  for (const [파일, 앞, 이유] of [
    [css, "@font-face{font-family:x;src:url('/assets/v13/fonts/Other.woff2')}", /Other\.woff2/],
    [css, "body{background:url('https://synk.im/assets/v13/img/favicon.svg')}", /favicon\.svg/],
    [js, "import '/assets/v13/img/favicon.svg';", /favicon\.svg/],
  ]) {
    fs.writeFileSync(파일, 앞 + '\n' + (파일 === css ? 스타일 : 카드));
    const 자리 = `${출력}-${차례}`;
    assert.throws(만들기, 이유);
    assert.equal(fs.existsSync(자리), false);
    fs.writeFileSync(파일, 파일 === css ? 스타일 : 카드);
  }
});

test('60초 진단의 바깥 fetch는 handoff-client.mjs의 두 주소 상수를 그대로 넘길 때만 되고, 모듈의 전역 fetch 기본값이나 다른 주소는 막는다', async t => {
  const { 공개사본 } = await 공개도구;
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.join(폴더, '원본');
  fs.cpSync(맞춤진단원본, 원본, { recursive: true });
  const 인계 = path.join(원본, 'handoff-client.mjs'), 앱 = path.join(원본, 'app.js');
  const 인계원문 = fs.readFileSync(인계, 'utf8'), 앱원문 = fs.readFileSync(앱, 'utf8');
  let 차례 = 0;
  const 만들기 = () => 공개사본({ 원본, 기준, 출력: `${출력}-${차례++}`, 경로: 맞춤진단 });
  assert.ok(fs.existsSync(만들기()));
  for (const [파일, 바꿈, 이유, 무엇] of [
    [인계, 인계원문.replace('fetchImpl = null, storage = null, clock', 'fetchImpl = globalThis.fetch, storage = null, clock'), /간접 fetch/, '전역 fetch 기본값'],
    [인계, 인계원문.replace(`'${인계철회}'`, "'https://evil.example/withdraw'"), /HANDOFF_WITHDRAW_URL/, '철회 주소가 다름'],
    [인계, 인계원문.replace(`export const HANDOFF_WITHDRAW_URL = '${인계철회}';`, `export let HANDOFF_WITHDRAW_URL = '${인계철회}';`), /HANDOFF_WITHDRAW_URL/, 'let'],
    [인계, 인계원문.replace(`export const HANDOFF_ENDPOINT = '${인계발급}';`, `export const HANDOFF_ENDPOINT = '${인계발급}/';`), /HANDOFF_ENDPOINT/, '발급 주소가 다름'],
    [앱, 앱원문.replace('fetch(HANDOFF_WITHDRAW_URL, init)', 'fetch(url, init)'), /주소를 확정할 수 없습니다/, '받은 주소를 그대로 fetch'],
    [앱, 앱원문.replace('fetch(HANDOFF_ENDPOINT, init)', 'fetch(HANDOFF_ENDPOINT + "/x", init)'), /주소를 확정할 수 없습니다/, '주소를 식으로 바꿈'],
    [앱, 앱원문.replace("try { return name === 'sessionStorage' ? window.sessionStorage : window.localStorage; }", 'try { return window[name]; }'), /전역 객체의 간접 참조/, '계산된 전역 속성'],
  ]) {
    assert.notEqual(바꿈, 파일 === 인계 ? 인계원문 : 앱원문, 무엇);
    fs.writeFileSync(파일, 바꿈);
    const 자리 = `${출력}-${차례}`;
    assert.throws(만들기, 이유, 무엇);
    assert.equal(fs.existsSync(자리), false, 무엇);
    fs.writeFileSync(파일, 파일 === 인계 ? 인계원문 : 앱원문);
  }
});

test('다섯 화면을 이어서 준비하면 같은 측정 목록에 차례대로 들어가고 공유 카드 모듈이 다섯 화면 사본에 모두 실린다', async t => {
  const { 공개사본 } = await 공개도구;
  await 유학동기화;
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 차례 = [[관용구, '../experiences/idiom-daily'], [업무, '../experiences/ai-one-task'], [진단, '../experiences/studio-fit'],
    [유학, '../experiences/study-cost-check'], [맞춤진단, '../experiences/boss-diagnosis']];
  let 앞기준 = 기준, 마지막 = null;
  차례.forEach(([경로, 원본], i) => {
    const 자리 = i ? path.join(폴더, '다음' + i) : 출력;
    공개사본({ 원본: path.resolve(__dirname, 원본), 경로, 기준: 앞기준, 출력: 자리 });
    앞기준 = path.join(자리, 'site-visit-scope.json');
    마지막 = 자리;
    assert.ok(fs.existsSync(path.join(자리, 경로.slice(1), 'share-card.mjs')), 경로);
  });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(마지막, 'site-visit-scope.json'))).measured, ['/', 관용구, 업무, 진단, 유학, 맞춤진단]);
});

test('화면HTML은 link의 imagesrcset 후보 주소도 자산 목록과 공용자산 기준으로 검증한다(D1)', async () => {
  const { 화면HTML } = await 공개도구;
  const 파일들 = new Map([['app.js', Buffer.from('')], ['style.css', Buffer.from('')]]);
  const 틀 = extra => `<!doctype html><html><head><link rel="stylesheet" href="./style.css">${extra}<script type="module" src="./app.js"></script><script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script></head><body></body></html>`;
  assert.throws(() => 화면HTML(틀('<link rel="preload" as="image" href="/assets/v13/img/favicon.svg" imagesrcset="https://evil.example/a.png 1x">'), 파일들, 맞춤진단), /evil\.example/);
  assert.throws(() => 화면HTML(틀('<link rel="preload" as="image" imagesrcset="/assets/v13/img/other.svg 1x">'), 파일들, 맞춤진단), /other\.svg/);
  assert.ok(화면HTML(틀('<link rel="preload" as="image" imagesrcset="/assets/v13/img/favicon.svg 1x">'), 파일들, 맞춤진단));
});

// ── 영문 60초 진단(/en/diagnosis/): 한국어 진단과 같은 주입 규칙 · 공용 자산 · 이어받기 두 주소, 두 언어 hreflang 대체 주소 ──
const 영문진단원본 = path.resolve(__dirname, '../experiences/boss-diagnosis-en');

test('영문 60초 진단 공개 후보는 문서 전체 복사 성공 분기 한 곳에만 송신을 넣고, 공용 자산 · canonical · hreflang 대체 주소만 사본 밖으로 둔다', async t => {
  const { 공개사본, 화면앱 } = await 공개도구;
  const { 기준, 출력 } = 시험자리(t);
  const 원문 = fs.readFileSync(path.join(영문진단원본, 'app.js'), 'utf8');
  공개사본({ 원본: 영문진단원본, 기준, 출력, 경로: 영문진단 });
  const 화면 = path.join(출력, 'en', 'diagnosis');
  const 받아 = 이름 => fs.readFileSync(path.join(화면, 이름), 'utf8');
  assert.equal(fs.readFileSync(path.join(영문진단원본, 'app.js'), 'utf8'), 원문);
  assert.deepEqual(파일목록(화면), ['app.js', 'core-action.mjs', 'core.mjs', 'data.mjs', 'handoff-client.mjs', 'index.html', 'share-card.mjs', 'style.css']);
  const 사본 = 받아('app.js');
  assert.equal(사본.split('./core-action.mjs').length, 2);
  const 복사 = 사본.slice(사본.indexOf('  async function doCopy()'));
  assert.match(복사, /const ok = await copyText\(d\.text\);\n {4}if \(ok\) \{\n {6}import\('\.\/core-action\.mjs'\)/);
  assert.match(받아('core-action.mjs'), /행동: 'boss_diagnosis_en_copy'/);
  assert.match(받아('core-action.mjs'), /const page = "\/en\/diagnosis\/";/);
  assert.equal((받아('index.html').match(/visit-count\.js\?v=37cff7e301e4/g) || []).length, 1);
  assert.match(받아('index.html'), /<link rel="canonical" href="https:\/\/synk\.im\/en\/diagnosis\/">/);
  assert.match(받아('index.html'), /<link rel="alternate" hreflang="ko" href="https:\/\/synk\.im\/diagnosis\/">/);
  assert.deepEqual([...사본.matchAll(/\bfetch\(([^,)]*)/g)].map(m => m[1]), ['HANDOFF_WITHDRAW_URL', 'HANDOFF_ENDPOINT']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(출력, 'site-visit-scope.json'))).measured, ['/', 영문진단]);
  assert.throws(() => 화면앱(영문진단, 사본), /이미/);
  // 한국어 진단 원본도 hreflang 대체 주소를 실은 채로 공개 후보가 된다
  const 둘째 = 시험자리(t);
  공개사본({ 원본: 맞춤진단원본, 기준: 둘째.기준, 출력: 둘째.출력, 경로: 맞춤진단 });
  assert.match(fs.readFileSync(path.join(둘째.출력, 'diagnosis', 'index.html'), 'utf8'), /hreflang="en" href="https:\/\/synk\.im\/en\/diagnosis\/"/);
});

test('hreflang 대체 주소는 rel="alternate" 하나 · hreflang 있음 · 두 진단 주소 글자 그대로일 때만 받고, 다른 화면이나 다른 주소는 막는다', async () => {
  const { 화면HTML } = await 공개도구;
  const 파일들 = new Map([['app.js', ''], ['style.css', '']]);
  const 방문 = '<script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script>';
  const 문서 = 머리 => '<!doctype html><html><head>' + 머리 + '<link rel="stylesheet" href="./style.css"><script type="module" src="./app.js"></script>' + 방문 + '</head><body></body></html>';
  for (const 쪽 of [맞춤진단, 영문진단]) {
    for (const 머리 of [
      '<link rel="alternate" hreflang="ko" href="https://synk.im/diagnosis/">',
      '<link rel="alternate" hreflang="en" href="https://synk.im/en/diagnosis/">',
      '<link rel="alternate" hreflang="x-default" href="https://synk.im/diagnosis/">',
    ]) assert.doesNotThrow(() => 화면HTML(문서(머리), 파일들, 쪽), 머리);
    for (const 머리 of [
      '<link rel="alternate" href="https://synk.im/en/diagnosis/">',
      '<link rel="alternate stylesheet" hreflang="en" href="https://synk.im/en/diagnosis/">',
      '<link rel="alternate" hreflang="en" href="https://evil.example/en/diagnosis/">',
      '<link rel="alternate" hreflang="en" href="https://synk.im/studio/fit/">',
      '<link rel="alternate" hreflang="en" href="https://synk.im/en/diagnosis/" imagesrcset="https://evil.example/a.png 1x">',
    ]) assert.throws(() => 화면HTML(문서(머리), 파일들, 쪽), /공개 사본에 없는 자산|evil/, 머리);
  }
  assert.throws(() => 화면HTML(문서('<link rel="alternate" hreflang="en" href="https://synk.im/en/diagnosis/">'), 파일들, 업무), /공개 사본에 없는 자산/);
});

// ── 영문 60초 광고 견적 진단(/en/studio/fit/): 공용 v13 자산 · 인계 코드 꺼내기 한 주소 · 두 언어 hreflang ──
const 영문광고원본 = path.resolve(__dirname, '../experiences/studio-fit-en');
const 영문광고필수 = ['index.html', 'app.js', 'core.mjs', 'data.mjs', 'audit.mjs', 'handoff.mjs', 'share-card.mjs', 'style.css'];

test('영문 광고 진단 공개 후보는 doCopy 성공 분기 한 곳에만 송신을 넣고, 바깥 요청은 인계 코드 꺼내기 하나뿐이다', async t => {
  const { 공개사본, 화면앱, 화면규칙 } = await 공개도구;
  const { 기준, 출력 } = 시험자리(t);
  assert.deepEqual(화면규칙.get(영문광고).필수파일, 영문광고필수);
  assert.deepEqual(화면규칙.get(영문광고).허용API, { HANDOFF_REDEEM_URL: { 모듈: 'handoff.mjs', 주소: 인계주소 } });
  const 원문 = fs.readFileSync(path.join(영문광고원본, 'app.js'), 'utf8');
  공개사본({ 원본: 영문광고원본, 기준, 출력, 경로: 영문광고 });
  const 화면 = path.join(출력, 'en/studio/fit');
  const 받아 = 이름 => fs.readFileSync(path.join(화면, 이름), 'utf8');
  assert.equal(fs.readFileSync(path.join(영문광고원본, 'app.js'), 'utf8'), 원문);
  assert.deepEqual(파일목록(화면), [...영문광고필수, 'core-action.mjs'].sort());
  for (const 파일 of 영문광고필수.filter(f => !['app.js', 'index.html'].includes(f))) {
    큰견줌(fs.readFileSync(path.join(화면, 파일)), fs.readFileSync(path.join(영문광고원본, 파일)), 파일);
  }
  const 사본 = 받아('app.js');
  assert.equal(사본.split('./core-action.mjs').length, 2);
  const 함수 = 사본.slice(사본.indexOf('async function doCopy()'));
  assert.match(함수, /const ok = await copyText\(memoText\);\n {2}if \(ok\) \{\n {4}import\('\.\/core-action\.mjs'\)\.then\(module => module\.sendCoreAction\(\)\)\.catch\(\(\) => \{\}\);\n/);
  assert.ok(!함수.slice(함수.indexOf('} else {'), 함수.indexOf('\n}\n')).includes('core-action'));
  assert.match(받아('core-action.mjs'), /행동: 'studio_fit_en_brief_copy'/);
  assert.match(받아('core-action.mjs'), /const page = "\/en\/studio\/fit\/";/);
  assert.equal((받아('index.html').match(/visit-count\.js\?v=37cff7e301e4/g) || []).length, 1);
  assert.deepEqual([...사본.matchAll(/\bfetch\(([^,)]*)/g)].map(m => m[1]), ['HANDOFF_REDEEM_URL']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(출력, 'site-visit-scope.json'))).measured, ['/', 영문광고]);
  assert.throws(() => 화면앱(영문광고, 사본), /이미/);
});

test('광고 진단 두 언어 화면은 서로의 hreflang 주소만 받고, 영문 화면은 목록 밖 자산과 다른 서버 주소를 막는다', async t => {
  const { 공개사본, 화면HTML } = await 공개도구;
  const 파일들 = new Map([['app.js', ''], ['style.css', '']]);
  const 문서 = 머리 => '<!doctype html><html><head>' + 머리 + '<script type="module" src="./app.js"></script><script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script></head><body></body></html>';
  for (const 쪽 of [진단, 영문광고]) {
    for (const [언어, 주소] of [['ko', '/studio/fit/'], ['en', '/en/studio/fit/'], ['x-default', '/studio/fit/']]) {
      assert.doesNotThrow(() => 화면HTML(문서(`<link rel="alternate" hreflang="${언어}" href="https://synk.im${주소}">`), 파일들, 쪽));
    }
    assert.throws(() => 화면HTML(문서('<link rel="alternate" hreflang="en" href="https://synk.im/en/diagnosis/">'), 파일들, 쪽), /공개 사본에 없는 자산/);
  }
  const 한국어 = 시험자리(t);
  공개사본({ 원본: path.resolve(__dirname, '../experiences/studio-fit'), 기준: 한국어.기준, 출력: 한국어.출력, 경로: 진단 });
  assert.match(fs.readFileSync(path.join(한국어.출력, 'studio/fit/index.html'), 'utf8'), /hreflang="en" href="https:\/\/synk\.im\/en\/studio\/fit\/"/);

  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.join(폴더, '원본');
  fs.cpSync(영문광고원본, 원본, { recursive: true });
  for (const [파일, 앞, 뒤, 이유] of [
    ['style.css', '/assets/v13/fonts/SUIT.woff2', './assets/suit.woff2', /suit\.woff2/],
    ['handoff.mjs', `HANDOFF_REDEEM_URL = '${인계주소}'`, "HANDOFF_REDEEM_URL = 'https://evil.example/redeem'", /HANDOFF_REDEEM_URL/],
    ['audit.mjs', 'const T = COPY.audit;', "const T = COPY.audit;\nexport const ask = () => fetch('https://workspace.synk.im/pulse/api/free-audit');", /free-audit/],
    ['index.html', '<script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script>', '', /방문 송신 파일/],
  ]) {
    const 자리 = path.join(원본, 파일), 원문 = fs.readFileSync(자리, 'utf8');
    assert.ok(원문.includes(앞), 파일);
    fs.writeFileSync(자리, 원문.replace(앞, () => 뒤));
    assert.throws(() => 공개사본({ 원본, 기준, 출력, 경로: 영문광고 }), 이유, 파일);
    assert.equal(fs.existsSync(출력), false);
    fs.writeFileSync(자리, 원문);
  }
  assert.equal(공개사본({ 원본, 기준, 출력, 경로: 영문광고 }), 출력);
});

// ── TOPIK 모의시험(/korean/topik-mock/): 앱 파일 이름 · ./ 없는 주소 · const 객체 fetch · CSP 연결 · 시험지와 그림 · 소리의 집합 ──
const 송신줄 = "import('./core-action.mjs').then(module => module.sendCoreAction()).catch(() => {});";
const 방문줄 = '\n<script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script>';

// 넓히기 전 도구가 하던 변환을 글자 바꾸기로 따로 적어, 사본 전체(파일 집합과 바이트)를 원본에서 다시 만들어 견준다.
test('도구를 넓힌 뒤에도 기존 일곱 화면의 사본은 넓히기 전과 바이트까지 같다', async t => {
  const { 공개사본, 화면규칙 } = await 공개도구;
  await 유학동기화;
  const { 폴더, 기준 } = 시험자리(t);
  const 한번 = (글, 앞, 뒤) => { assert.equal(글.split(앞).length, 2, 앞); return 글.replace(앞, () => 뒤); };
  const 복사 = (앞, 칸) => 글 => 한번(글, 앞, 앞 + '\n' + 칸 + 송신줄);
  const 관용구변환 = 글 => {
    let 새 = 한번(글, 'state = answer(state, today, index, opt.correct);', 'const __synkWasDone = isDone(state.days[today]);\n  state = answer(state, today, index, opt.correct);');
    새 = 한번(새, 'const last = isDone(day);', 'const last = isDone(day);\n  if (!__synkWasDone && last) ' + 송신줄);
    if (!/role: 'img',\s*class: 'steps'/.test(새)) 새 = 한번(새, "{ class: 'steps'", "{ role: 'img', class: 'steps'");
    const 빈칸 = 새.indexOf("q.format === 'blank'"), 지시 = 새.indexOf("h('p', { class: 'ask'", 빈칸);
    return 새.slice(0, 지시) + "h('h1', { class: 'ask'" + 새.slice(지시 + "h('p', { class: 'ask'".length);
  };
  const 차례 = [
    [관용구, 'idiom-daily', 관용구변환], [업무, 'ai-one-task', 복사('const ok = await copyText(p.text);\n    if (ok) {', '      ')],
    [진단, 'studio-fit', 복사('const ok = await copyText(memoText);\n  if (ok) {', '    ')],
    [유학, 'study-cost-check', 복사('const ok = await copyText(summaryText, isStillCurrent);\n  if (ok) {', '    ')],
    [맞춤진단, 'boss-diagnosis', 복사('const ok = await copyText(d.text);\n    if (ok) {', '      ')],
    [영문진단, 'boss-diagnosis-en', 복사('const ok = await copyText(d.text);\n    if (ok) {', '      ')],
    [영문광고, 'studio-fit-en', 복사('const ok = await copyText(memoText);\n  if (ok) {', '    ')],
  ];
  assert.deepEqual(차례.map(([쪽]) => 쪽), [...화면규칙.keys()].filter(쪽 => 쪽 !== 모의시험 && 쪽 !== 만료확인 && 쪽 !== 한글이름));
  const 송신틀 = fs.readFileSync(path.resolve(__dirname, '../tools/사이트방문/행동송신.mjs'), 'utf8');
  차례.forEach(([쪽, 이름, 앱변환], i) => {
    const 원본 = path.resolve(__dirname, '../experiences', 이름), 출력 = path.join(폴더, '판' + i), 규칙 = 화면규칙.get(쪽);
    for (const 칸 of ['앱파일', '문항파일', '맨상대주소', '객체fetch', 'CSP연결']) assert.equal(규칙[칸], undefined, 쪽 + 칸);
    공개사본({ 원본, 기준, 출력, 경로: 쪽 });
    const 화면 = path.join(출력, 쪽.slice(1));
    const 소리 = 쪽 === 관용구 ? fs.readdirSync(path.join(원본, 'assets/say')).map(n => 'assets/say/' + n) : [];
    assert.deepEqual(파일목록(화면), [...규칙.필수파일, ...소리, 'core-action.mjs'].sort(), 쪽);
    for (const 파일 of 파일목록(화면)) {
      let 기대 = 파일 === 'core-action.mjs' ? Buffer.from(송신틀.replace('__PAGE_PATH__', 쪽).replace('__ACTION_NAME__', 규칙.행동)) : fs.readFileSync(path.join(원본, 파일));
      if (파일 === 'app.js') 기대 = Buffer.from(앱변환(기대.toString('utf8').replaceAll('\r\n', '\n')));
      if (파일 === 'index.html' && !규칙.방문필수) 기대 = Buffer.from(기대.toString('utf8').replace(/<script type="module" src="\.\/app\.js[^"]*"><\/script>/, 앱 => 앱 + 방문줄));
      if (파일 === 'style.css' && 규칙.스타일보강 && !기대.toString('utf8').includes(규칙.스타일보강)) 기대 = Buffer.from(기대.toString('utf8') + '\n' + 규칙.스타일보강 + '\n');
      assert.ok(fs.readFileSync(path.join(화면, 파일)).equals(기대), 쪽 + 파일);
    }
  });
});

// 빌드(dist)는 저장소에 없으므로 실제 src의 화면 파일과 작은 시험지로 같은 짜임을 만든다.
function 모의원본(폴더) {
  const 원천 = path.resolve(__dirname, '../experiences/topik-mock/src'), 원본 = path.join(폴더, 'dist');
  const 적기 = (이름, 값) => { const 자리 = path.join(원본, 이름); fs.mkdirSync(path.dirname(자리), { recursive: true }); fs.writeFileSync(자리, 값); };
  for (const 이름 of ['index.html', 'app.css', 'fonts.css', 'app.mjs', 'exam.mjs', 'copy.mjs', 'chart.mjs', 'card.mjs']) 적기(이름, fs.readFileSync(path.join(원천, 이름)));
  적기('og.png', 'png'); // 그림은 CI 희소 체크아웃이 받지 않으니 자리 표시만 둔다
  적기('writing.mjs', fs.readFileSync(path.join(원천, 'writing.mjs'), 'utf8').replace('../../synk-world-app/world-writing-check.mjs', './vendor/world-writing-check.mjs'));
  적기('vendor/world-writing-check.mjs', 'export const checkWriting = () => [];\nexport const writingLength = () => 0;\n');
  // 앱 안 모드(12-18): build.mjs처럼 약속 모듈을 vendor로 옮기고 embed.mjs의 import 줄을 바꾼다.
  const 앱안 = fs.readFileSync(path.join(원천, 'embed.mjs'), 'utf8'), 약속 = "'../../play-common/level-full-mock.mjs'";
  assert.equal(앱안.split(약속).length, 2, 'embed.mjs가 약속 모듈을 한 번 부른다');
  적기('embed.mjs', 앱안.replace(약속, "'./vendor/level-full-mock.mjs'"));
  적기('vendor/level-full-mock.mjs', fs.readFileSync(path.resolve(__dirname, '../experiences/play-common/level-full-mock.mjs')));
  // 앱 안 입구(12-18): build.mjs의 embedPage처럼 index.html의 CSP 줄 바로 뒤에 검색 제외와 측정 제외 두 줄만 더한 쪽이다.
  const 쪽 = fs.readFileSync(path.join(원천, 'index.html'), 'utf8');
  적기('embed.html', 쪽.replace(/(<meta http-equiv="Content-Security-Policy"[^>]*>)(\r?\n)/, (온, 줄, 끝) => 줄 + 끝 + '<meta name="robots" content="noindex">' + 끝 + '<meta name="synk-visit-scope" content="excluded">' + 끝));
  for (const 이름 of ['synk-master-white.svg', 'favicon.svg', 'favicon-32.png', 'apple-touch-icon.png']) 적기('brand/' + 이름, 'brand');
  for (const 이름 of ['SUIT-Variable.woff2', 'InterTight-Variable.woff2', 'DMMono-Regular.woff2', 'DMMono-Medium.woff2', 'SUIT-OFL.txt', 'InterTight-OFL.txt', 'DMMono-OFL.txt']) 적기('fonts/' + 이름, 'font');
  const 시험지 = (그림, 소리) => JSON.stringify({ items: [{ id: 'a', media: { choicePictures: [{ file: 그림 }] }, audio: { status: 'ready', file: 소리 } }, { id: 'b', media: null, audio: null }] });
  적기('data/topik-i-m01.json', 시험지('img/i-1.svg', 'audio/i-1.mp3'));
  적기('data/topik-ii-m01.json', 시험지('img/ii-1.svg', 'audio/ii-1.mp3'));
  for (const 이름 of ['img/i-1.svg', 'img/ii-1.svg', 'audio/i-1.mp3', 'audio/ii-1.mp3']) 적기(이름, 이름);
  적기('build.json', '{}');
  return { 원본, 적기, 읽기: 이름 => fs.readFileSync(path.join(원본, 이름), 'utf8') };
}

// 파일 하나의 글을 바꿔 사본이 멈추는지(출력도 남지 않는지) 보고 되돌린다.
function 모의판(t, 공개사본) {
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 판 = 모의원본(폴더);
  let 차례 = 0;
  const 만들기 = () => 공개사본({ 원본: 판.원본, 기준, 출력: path.join(폴더, '판' + (차례 += 1)), 경로: 모의시험 });
  const 바꿔 = (파일, 앞, 뒤, 할일) => {
    const 원문 = 판.읽기(파일);
    assert.equal(원문.split(앞).length, 2, 파일 + ': ' + 앞);
    판.적기(파일, 원문.replace(앞, () => 뒤));
    try { 할일(); } finally { 판.적기(파일, 원문); }
  };
  const 거부 = (파일, 앞, 뒤, 이유) => 바꿔(파일, 앞, 뒤, () => {
    assert.throws(만들기, 이유, 뒤);
    assert.equal(fs.existsSync(path.join(폴더, '판' + 차례)), false);
  });
  return { ...판, 폴더, 기준, 출력, 만들기, 바꿔, 거부 };
}

test('모의시험 사본은 빌드와 송신 한 줄 · 방문 모듈 · connect-src 한 곳 · 빠진 build.json만 다르다', async t => {
  const { 공개사본, 화면앱 } = await 공개도구;
  const 판 = 모의판(t, 공개사본);
  const 나온곳 = 판.만들기(), 화면 = path.join(나온곳, 'korean/topik-mock');
  assert.deepEqual(파일목록(화면), [...파일목록(판.원본).filter(n => n !== 'build.json'), 'core-action.mjs'].sort());
  const 받아 = 이름 => fs.readFileSync(path.join(화면, 이름), 'utf8');
  for (const 파일 of 파일목록(화면)) {
    if (['app.mjs', 'index.html', 'core-action.mjs'].includes(파일)) continue;
    assert.ok(fs.readFileSync(path.join(화면, 파일)).equals(fs.readFileSync(path.join(판.원본, 파일))), 파일);
  }
  const 앱줄끝 = 판.읽기('app.mjs').includes('\r\n') ? '\r\n' : '\n';
  assert.equal(받아('app.mjs'), 판.읽기('app.mjs').replace('function markComplete() {', 머리 => 머리 + 앱줄끝 + '  ' + 송신줄));
  assert.equal(받아('index.html'), 판.읽기('index.html').replace("connect-src 'self'", "connect-src 'self' https://docs.google.com")
    .replace('<script type="module" src="app.mjs"></script>', 앱 => 앱 + 방문줄));
  assert.match(받아('core-action.mjs'), /const page = "\/korean\/topik-mock\/";[\s\S]*행동: 'topik_mock_complete'/);
  // 앱 안 입구(embed.html)는 원본 그대로 옮긴다: 방문 셈을 넣지 않고 측정 제외 표시를 지닌다(앱 안에서 푼 회가 이 쪽의 방문으로 세지 않게).
  assert.ok(!받아('embed.html').includes('visit-count') && 받아('embed.html').includes('<meta name="synk-visit-scope" content="excluded">'));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(나온곳, 'site-visit-scope.json'))).measured, ['/', 모의시험]);
  assert.throws(() => 화면앱(모의시험, 받아('app.mjs')), /이미/);
  판.거부('app.mjs', "ui.state.mode === 'real') markComplete();", "ui.state.mode === 'practice') markComplete();", /처음 여는 자리/);
  판.거부('app.mjs', 'function breakView() {', 'function again() { markComplete(); }\nfunction breakView() {', /처음 여는 자리/);
  판.거부('app.mjs', 'function markComplete() {', 'const markComplete = () => {', /markComplete 한 곳/);
});

// Windows 체크아웃의 CRLF app.mjs든 LF든 원문 바이트는 그대로 두고 markComplete 몸 첫머리에 송신 한 줄(원문과 같은 줄끝)만 더한다.
test('모의시험 app.mjs는 CRLF · LF 원문의 줄끝을 1바이트도 바꾸지 않고 송신 한 줄만 더한다', async t => {
  const { 공개사본, 화면앱 } = await 공개도구;
  const 판 = 모의판(t, 공개사본);
  const 원천 = fs.readFileSync(path.resolve(__dirname, '../experiences/topik-mock/src/app.mjs'), 'utf8');
  const LF = 원천.replaceAll('\r\n', '\n'), CRLF = LF.replaceAll('\n', '\r\n');
  for (const [원문, 줄끝] of [[CRLF, '\r\n'], [LF, '\n']]) {
    const 기대 = 원문.replace('function markComplete() {', 머리 => 머리 + 줄끝 + '  ' + 송신줄);
    assert.ok(Buffer.from(화면앱(모의시험, 원문)).equals(Buffer.from(기대)), JSON.stringify(줄끝));
    판.적기('app.mjs', 원문);
    const 나온 = fs.readFileSync(path.join(판.만들기(), 'korean/topik-mock/app.mjs'));
    assert.ok(나온.equals(Buffer.from(기대)), '사본 ' + JSON.stringify(줄끝));
    assert.equal(나온.length, Buffer.byteLength(원문) + Buffer.byteLength(줄끝 + '  ' + 송신줄));
  }
  // CRLF 원문의 사본에서 송신 한 줄을 빼면 원문과 바이트까지 같다(다른 줄의 CRLF가 하나도 LF로 바뀌지 않았다)
  assert.equal(화면앱(모의시험, CRLF).replace('\r\n  ' + 송신줄, ''), CRLF);
});

// closed-go onclick 블록의 셋째 최상위 문장이 아니면(다른 if · 블록에 감싸이거나 문장 수가 바뀌면) 멈춘다.
test('모의시험은 closed-go 안의 markComplete 부름이 다른 조건에 감싸이거나 자리가 바뀌면 거절한다', async t => {
  const { 화면앱 } = await 공개도구;
  const 원문 = fs.readFileSync(path.resolve(__dirname, '../experiences/topik-mock/src/app.mjs'), 'utf8').replaceAll('\r\n', '\n');
  const 부름 = "if (last && !ui.paused && !EMBED && ui.state?.stage === 'result' && ui.state.mode === 'real') markComplete();";
  assert.equal(원문.split(부름).length, 2);
  assert.match(화면앱(모의시험, 원문), /function markComplete\(\) \{\n  import\('\.\/core-action\.mjs'\)/);
  for (const [이름, 뒤] of [
    ['reading 조건으로 감쌈', "if (id === 'reading') { " + 부름 + ' }'],
    ['section 조건으로 감쌈', "if (section === 'reading') {\n          " + 부름 + '\n        }'],
    ['맨 블록으로 감쌈', '{ ' + 부름 + ' }'],
    ['조건 없는 if로 감쌈', 'if (true) ' + 부름],
  ]) assert.throws(() => 화면앱(모의시험, 원문.replace(부름, () => 뒤)), /처음 여는 자리/, 이름);
  // 앞 두 문장도 원문 그대로여야 한다: 둘째 문장을 return;으로 바꿔 부름을 건너뛰거나 첫째 · 둘째를 바꾸면 멈춘다
  const 블록 = "'data-key': 'closed-go', onclick: () => {\n        window.scrollTo({ top: 0 });\n        update(advance(ui.state));\n        " + 부름;
  assert.equal(원문.split(블록).length, 2);
  for (const [이름, 앞, 뒤] of [
    ['둘째를 return;으로', 'update(advance(ui.state));', 'return;'],
    ['첫째를 return;으로', 'window.scrollTo({ top: 0 });', 'return;'],
    ['둘째를 다른 부름으로', 'update(advance(ui.state));', 'update(ui.state);'],
    ['첫째를 다른 부름으로', 'window.scrollTo({ top: 0 });', 'render();'],
    ['둘째를 조건 return으로', 'update(advance(ui.state));', 'if (ui.paused) return;'],
  ]) assert.throws(() => 화면앱(모의시험, 원문.replace(블록, () => 블록.replace(앞, 뒤))), /처음 여는 자리/, 이름);
  // 블록의 문장 수가 달라지면(앞에 한 줄 더함 · 뒤에 한 줄 더함) 멈춘다
  assert.throws(() => 화면앱(모의시험, 원문.replace(부름, () => 'render(); ' + 부름)), /처음 여는 자리/);
  assert.throws(() => 화면앱(모의시험, 원문.replace(부름, () => 부름 + ' render();')), /처음 여는 자리/);
  // 다른 버튼으로 옮기거나 closed-go 버튼이 둘이면 멈춘다
  assert.throws(() => 화면앱(모의시험, 원문.replace("'data-key': 'closed-go'", "'data-key': 'closed-next'")), /closed-go 버튼 한 곳|처음 여는 자리/);
  assert.throws(() => 화면앱(모의시험, 원문.replace("'data-key': 'closed-go', onclick", "'data-key': 'closed-go', x: h('i', { 'data-key': 'closed-go' }), onclick")), /closed-go 버튼 한 곳/);
});

test('./ 없는 같은 폴더 주소는 모의시험의 HTML에서만 받고, 위 폴더 · 뿌리 · 바깥 · 빈 주소와 모듈 이름은 막는다', async t => {
  const { 공개사본, 화면HTML } = await 공개도구;
  const 파일들 = new Map([['app.mjs', ''], ['app.js', ''], ['app.css', ''], ['style.css', '']]);
  const 문서 = (앱, 머리 = '') => `<!doctype html><head>${머리}<script type="module" src="${앱}"></script></head>`;
  for (const 앱 of ['app.mjs', './app.mjs', 'app.mjs?v=1']) assert.ok(화면HTML(문서(앱, '<link rel="stylesheet" href="app.css"><link rel="stylesheet" href="./app.css">'), 파일들, 모의시험).includes('visit-count.js'));
  for (const 앱 of ['./app.js', 'app.js', '/app.mjs', '../app.mjs', '//app.mjs', 'https://synk.im/korean/topik-mock/app.mjs', 'app.mjs#x', 'x/app.mjs', 'appxmjs', '']) {
    assert.throws(() => 화면HTML(문서(앱), 파일들, 모의시험), /화면 앱 한 곳/, 앱);
  }
  for (const 주소 of ['/app.css', '../app.css', './../app.css', '//evil.example/app.css', 'https://evil.example/app.css', 'data:text/css,x', '\\app.css', '?app.css', '#app.css', 'missing.css', 'x/../app.css', ' app.css']) {
    assert.throws(() => 화면HTML(문서('app.mjs', `<link rel="stylesheet" href="${주소}">`), 파일들, 모의시험), /공개 사본에 없는 자산/, 주소);
  }
  // 기존 화면의 판정은 그대로다
  assert.throws(() => 화면HTML(문서('app.js'), 파일들, 업무), /화면 앱 한 곳/);
  assert.throws(() => 화면HTML(문서('./app.mjs'), 파일들, 업무), /화면 앱 한 곳/);
  assert.throws(() => 화면HTML(문서('./app.js', '<link rel="stylesheet" href="style.css">'), 파일들, 업무), /공개 사본에 없는 자산/);
  const 판 = 모의판(t, 공개사본);
  판.거부('card.mjs', "from './copy.mjs'", "from 'copy.mjs'", /공개 사본에 없습니다: copy\.mjs/);
  판.거부('fonts.css', "url('fonts/SUIT-Variable.woff2')", "url('fonts/none.woff2')", /none\.woff2/);
  판.거부('fonts.css', "url('fonts/SUIT-Variable.woff2')", "url('https://evil.example/a.woff2')", /evil\.example/);
});

test('fetch(객체[키])는 맨 위 const 객체의 값이 모두 사본 안의 글자 그대로의 주소이고 그 이름이 다른 데 쓰이지 않을 때만 받는다', async t => {
  const { 공개사본 } = await 공개도구;
  const 판 = 모의판(t, 공개사본);
  const 선언 = "const EXAM_FILES = { 'topik-i': 'data/topik-i-m01.json', 'topik-ii': 'data/topik-ii-m01.json' };";
  const 부름 = 'fetch(EXAM_FILES[exam], ';
  const 확정못함 = /EXAM_FILES\[…\]를 확정할 수 없습니다/;
  for (const [새, 이유] of [
    [선언.replace('const', 'let'), 확정못함],
    [선언.replace("'data/topik-ii-m01.json'", "'data/private.json'"), /private\.json/],
    [선언.replace("'data/topik-ii-m01.json'", "'https://evil.example/x.json'"), /evil\.example/],
    [선언.replace("'data/topik-ii-m01.json'", "'//evil.example/x.json'"), /evil\.example/],
    [선언.replace("'data/topik-ii-m01.json'", "''"), 확정못함],
    [선언.replace("'data/topik-ii-m01.json'", '`data/${location.hash}.json`'), 확정못함],
    [선언.replace("'data/topik-ii-m01.json'", 'location.hash'), 확정못함],
    [선언.replace("'data/topik-ii-m01.json'", '2'), 확정못함],
    [선언.replace("'topik-ii':", "['topik-ii']:"), 확정못함],
    [선언.replace("'topik-ii': 'data/topik-ii-m01.json'", "get x() { return 'data/topik-ii-m01.json'; }"), 확정못함],
    [선언.replace("'topik-ii': 'data/topik-ii-m01.json'", "...JSON.parse(location.hash)"), 확정못함],
    ['const EXAM_FILES = {};', 확정못함],
    ["const EXAM_FILES = ['data/topik-i-m01.json'];", 확정못함],
    ['export ' + 선언, 확정못함],
    [선언 + "\nEXAM_FILES['topik-i'] = 'https://evil.example/x.json';", 확정못함],
    [선언 + "\nObject.assign(EXAM_FILES, { x: 'https://evil.example/x.json' });", 확정못함],
    [선언 + '\nconst other = EXAM_FILES;', 확정못함],
    [선언 + '\nconst put = () => { EXAM_FILES = {}; };', 확정못함],
    [선언 + '\nconst inner = EXAM_FILES => EXAM_FILES;', 확정못함],
    [선언 + '\nconst inner = () => { const EXAM_FILES = { x: location.hash }; return fetch(EXAM_FILES[0]); };', 확정못함],
    [선언 + '\nexport { EXAM_FILES };', 확정못함],
    // 주소 값은 그대로 두고 키만 바꾸거나 빼거나 겹치면 실행 때 EXAM_FILES['topik-ii']가 undefined가 되므로 거부한다
    [선언.replace("'topik-ii':", "'topik-iii':"), /topik-iii.*규칙의 표/],
    [선언.replace("'topik-ii':", 'topikII:'), /topikII.*규칙의 표/],
    [선언.replace(", 'topik-ii': 'data/topik-ii-m01.json'", ''), /규칙의 표/],
    [선언.replace(' };', ", 'topik-iii': 'data/topik-ii-m01.json' };"), /규칙의 표/],
    [선언.replace(' };', ", 'topik-ii': 'data/topik-ii-m01.json' };"), /같은 키 "topik-ii"가 두 번/],
    [선언.replace("'data/topik-i-m01.json', 'topik-ii': 'data/topik-ii-m01.json'", "'data/topik-ii-m01.json', 'topik-ii': 'data/topik-i-m01.json'"), /규칙의 표/],
  ]) 판.거부('app.mjs', 선언, 새, 이유);
  // 규칙 표에 없는 다른 객체 이름은 선언이 같은 꼴이어도 받지 않는다
  판.바꿔('app.mjs', 선언, 선언 + "\nconst OTHER = { 'topik-i': 'data/topik-i-m01.json', 'topik-ii': 'data/topik-ii-m01.json' };",
    () => 판.거부('app.mjs', 부름, 'fetch(OTHER[exam], ', /OTHER\[…\]를 확정할 수 없습니다: 규칙에 등록된 객체 이름이 아닙니다/));
  for (const [새, 이유] of [
    ["fetch(EXAM_FILES['topik-i'].replace('data', exam), ", /확정/],
    ['fetch(EXAM_FILES?.[exam], ', /확정/],
    ['fetch(EXAM_FILES.exam, ', /확정/],
    // 키는 변수 이름 하나만: 계산식 · 글자 키 · 템플릿 키는 표에 없는 키를 만들 수 있다
    ["fetch(EXAM_FILES[exam + '-m01'], ", 확정못함],
    ["fetch(EXAM_FILES['topik-i'], ", 확정못함],
    ['fetch(EXAM_FILES[`${exam}`], ', 확정못함],
    ['fetch(EXAM_FILES[ui.exam], ', 확정못함],
    ['fetch(PLAN_ROWS[exam], ', /PLAN_ROWS\[…\]를 확정/],
    ['fetch(ui.forms[exam], ', /확정/],
    ['window.fetch(EXAM_FILES[exam], ', 확정못함],
  ]) 판.거부('app.mjs', 부름, 새, 이유);
  // 값이 템플릿 글자여도 안에 식이 없으면 같은 글자다. 규칙의 표와 글자까지 같아야 하므로 ./를 붙인 주소는 받지 않는다.
  판.바꿔('app.mjs', 선언, 선언.replace("'data/topik-i-m01.json'", '`data/topik-i-m01.json`'), () => assert.ok(판.만들기()));
  판.거부('app.mjs', 선언, 선언.replace("'data/topik-i-m01.json'", '`./data/topik-i-m01.json`'), /규칙의 표/);
  // 이 칸이 없는 기존 화면에서는 같은 꼴도 지금처럼 멈춘다
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = path.join(폴더, '소스');
  fs.cpSync(path.resolve(__dirname, '../experiences/idiom-daily'), 원본, { recursive: true });
  fs.appendFileSync(path.join(원본, 'app.js'), "\nconst FILES = { a: './data.json' };\nconst load = k => fetch(FILES[k]);\n");
  assert.throws(() => 공개사본({ 원본, 기준, 출력, 경로: 관용구 }), /주소를 확정할 수 없습니다/);
});

test('CSP 설문 주소는 정본 머리 여섯 줄이 글자 그대로일 때만 connect-src에 더하고 원문 줄바꿈 바이트는 그대로 둔다', async () => {
  const { 연결더하기, 모의시험CSP } = await 공개도구;
  const { CSP: 정본CSP } = await import(pathToFileURL(path.resolve(__dirname, '../experiences/topik-mock/build.mjs')).href);
  assert.equal(Buffer.from(모의시험CSP).equals(Buffer.from(정본CSP)), true, '모의시험CSP가 build.mjs CSP와 바이트까지 같아야 한다');
  const 주소 = 'https://docs.google.com';
  const 줄들 = ['<!doctype html>', '<html lang="ko">', '<head>', '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">', `<meta http-equiv="Content-Security-Policy" content="${모의시험CSP}">`];
  const 몸 = '<meta name="referrer" content="no-referrer">\n<title>t</title>\n</head>\n<body><p>x</p></body>\n</html>\n';
  const 문서 = (줄바꿈, 머리 = 줄들, 뒤 = 몸) => 머리.join(줄바꿈) + 줄바꿈 + 뒤;
  const 더한 = 모의시험CSP.replace("connect-src 'self'", `connect-src 'self' ${주소}`);
  for (const 줄바꿈 of ['\n', '\r\n']) {
    const 원문 = 문서(줄바꿈, 줄들, 몸.replaceAll('\n', 줄바꿈));
    const 결과 = 연결더하기(원문, 주소);
    assert.equal(결과, 원문.replace(모의시험CSP, 더한), JSON.stringify(줄바꿈));
    assert.equal(결과.split('\r\n').length, 원문.split('\r\n').length, '줄바꿈 바이트가 그대로여야 한다');
    assert.ok(Buffer.from(결과).equals(Buffer.concat([Buffer.from(원문.slice(0, 원문.indexOf("connect-src 'self'") + 18)), Buffer.from(' ' + 주소),
      Buffer.from(원문.slice(원문.indexOf("connect-src 'self'") + 18))])));
  }
  // 줄바꿈이 섞여도 각 자리의 바이트는 그대로다
  const 섞음 = 줄들.slice(0, 3).join('\r\n') + '\n' + 줄들.slice(3).join('\r\n') + '\r\n' + 몸;
  assert.equal(연결더하기(섞음, 주소), 섞음.replace(모의시험CSP, 더한));
  // 여섯 줄 뒤가 바로 문서 끝이어도 된다
  assert.equal(연결더하기(줄들.join('\n'), 주소), 줄들.join('\n').replace(모의시험CSP, 더한));
  // 실제 정본 index.html도 통과하고 CRLF가 그대로 남는다
  const 정본 = fs.readFileSync(path.resolve(__dirname, '../experiences/topik-mock/src/index.html'), 'utf8');
  assert.equal(연결더하기(정본, 주소), 정본.replace(모의시험CSP, 더한));

  const 거절 = (원문, 무엇) => assert.throws(() => 연결더하기(원문, 주소), e => e instanceof Error && /[가-힣]/.test(e.message), 무엇);
  const 바꾼머리 = (i, 새줄) => 줄들.map((줄, j) => j === i ? 새줄 : 줄);
  // 1. NBSP
  거절(문서('\n', 바꾼머리(1, '<html lang="ko">')), 'NBSP');
  거절(문서('\n', 바꾼머리(5, 줄들[5].replace('connect-src', 'connect-src ').replace("connect-src  'self'", "connect-src 'self'"))), 'CSP 안 NBSP');
  // 2. 문자 참조
  거절(문서('\n', 바꾼머리(5, 줄들[5].replace("connect-src 'self'", "connect-src&#32;'self'"))), '&#32;');
  // 3. html에 다른 속성
  거절(문서('\n', 바꾼머리(1, '<html style="color:red">')), 'html style');
  // 4. template 안 CSP 메타
  거절(문서('\n', [...줄들.slice(0, 5), `<template>${줄들[5]}</template>`]), 'template 안');
  // 5. head 밖(body) 메타
  거절(문서('\n', 줄들.slice(0, 5), `</head>\n<body>\n${줄들[5]}\n</body>\n`), 'body 안');
  // 6. http-equiv 끝 공백
  거절(문서('\n', 바꾼머리(5, 줄들[5].replace('"Content-Security-Policy"', '"Content-Security-Policy "'))), 'http-equiv 끝 공백');
  // 7. CSP 상수 일부 변형
  for (const 값 of ["connect-src 'self'", 모의시험CSP.replace("'none'; script", "'none';  script"), 모의시험CSP + ';', 모의시험CSP.replace('connect-src', 'CONNECT-SRC'),
    모의시험CSP.replace("connect-src 'self'", `connect-src 'self' ${주소}`)]) {
    거절(문서('\n', 바꾼머리(5, `<meta http-equiv="Content-Security-Policy" content="${값}">`)), 값);
  }
  // 8. 뒤쪽에 http-equiv가 또 나옴(주석 · template · 대소문자 포함)
  for (const 뒤 of [`<!-- http-equiv -->\n${몸}`, `<template><meta http-equiv="Content-Security-Policy" content="default-src *"></template>\n${몸}`,
    `<meta HTTP-EQUIV="refresh" content="0">\n${몸}`, 몸.replace('<p>x</p>', '<p>Http-Equiv</p>')]) {
    거절(문서('\n', 줄들, 뒤), 뒤);
  }
  // 9. doctype 앞에 공백 · BOM · 주석
  for (const 앞 of [' ', '\n', '﻿', '<!-- x -->']) 거절(앞 + 문서('\n'), JSON.stringify(앞));
  // 줄바꿈은 \n과 \r\n만, 여섯 줄 뒤에도 줄바꿈이나 끝이 와야 한다
  for (const 줄바꿈 of ['\r', ' ', '\n\n', '\t\n']) 거절(줄들.join(줄바꿈) + '\n' + 몸, JSON.stringify(줄바꿈));
  거절(줄들.join('\n') + '<title>t</title>', '여섯 줄 뒤 바로 다른 글');
  // 주소는 https:// 단일 토큰만
  for (const 나쁜 of ['', 'https://', 'http://docs.google.com', "https://a.example 'unsafe-inline'", 'https://a.example;script-src *', 'https://a.example"',
    "https://a.example'", 'https://a.example\n', 'https://a.example\u0000', 'https://한글.example', 'https://a.example ', undefined]) {
    assert.throws(() => 연결더하기(문서('\n'), 나쁜), /https:\/\//, JSON.stringify(나쁜));
  }
});

test('모의시험의 그림과 소리는 시험지가 가리키는 이름과 정확히 같은 집합일 때만 싣고, 목록 밖 파일이 있으면 멈춘다', async t => {
  const { 공개사본 } = await 공개도구;
  const 판 = 모의판(t, 공개사본);
  for (const 이름 of ['img/extra.svg', 'audio/extra.mp3', 'audio/sub/i-1.mp3', 'notes.txt', 'data/parts/a.json', 'fonts/extra.woff2', 'app.js']) {
    판.적기(이름, 'x');
    assert.throws(판.만들기, e => /공개 목록에 없는 파일/.test(e.message) && e.message.includes(이름), 이름);
    fs.rmSync(path.join(판.원본, 이름));
  }
  for (const 이름 of ['img/ii-1.svg', 'audio/i-1.mp3']) {
    fs.rmSync(path.join(판.원본, 이름));
    assert.throws(판.만들기, e => /가리킨 파일이 원본에 없습니다/.test(e.message) && e.message.includes(이름), 이름);
    판.적기(이름, '');
    assert.throws(판.만들기, /읽을 수 없습니다/, '빈 ' + 이름);
    판.적기(이름, 이름);
  }
  for (const 값 of ['', '../secret.svg', 'img/../app.mjs', 'img/a/b.svg', '/img/i-1.svg', 'https://evil.example/a.svg', 'data/topik-i-m01.json', 'img/..', 'img\\\\i-1.svg']) {
    판.거부('data/topik-i-m01.json', '"img/i-1.svg"', JSON.stringify(값), /바로 아래가 아닙니다/);
  }
  판.거부('data/topik-i-m01.json', ',"file":"audio/i-1.mp3"', '', /바로 아래가 아닙니다/);
  // media는 img/만, audio.file은 audio/만 가리킨다. 두 칸을 서로 바꿔 넣거나 한쪽만 다른 폴더를 가리켜도 멈춘다.
  const 첫시험지 = 판.읽기('data/topik-i-m01.json');
  for (const [이름, 그림, 소리, 이유] of [
    ['서로 바꿈', 'audio/i-1.mp3', 'img/i-1.svg', /media가 가리키는 파일 이름이 img 바로 아래가 아닙니다: "audio\/i-1\.mp3"/],
    ['media만 소리 폴더', 'audio/i-1.mp3', 'audio/i-1.mp3', /media가 가리키는 파일 이름이 img 바로 아래가 아닙니다/],
    ['audio.file만 그림 폴더', 'img/i-1.svg', 'img/i-1.svg', /audio\.file가 가리키는 파일 이름이 audio 바로 아래가 아닙니다: "img\/i-1\.svg"/],
  ]) {
    판.적기('data/topik-i-m01.json', 첫시험지.replace('"img/i-1.svg"', '"@그림@"').replace('"audio/i-1.mp3"', '"@소리@"')
      .replace('"@그림@"', () => JSON.stringify(그림)).replace('"@소리@"', () => JSON.stringify(소리)));
    try { assert.throws(판.만들기, 이유, 이름); } finally { 판.적기('data/topik-i-m01.json', 첫시험지); }
  }
  // 준비되지 않은 소리는 가리키는 것으로 세지 않아, 그 파일이 남아 있으면 멈춘다
  판.거부('data/topik-i-m01.json', '"ready"', '"pending"', /공개 목록에 없는 파일.*audio\/i-1\.mp3/);
  const 원문 = 판.읽기('data/topik-ii-m01.json');
  for (const 글 of ['{}', '{"items":[]}']) { 판.적기('data/topik-ii-m01.json', 글); assert.throws(판.만들기, /문항이 없습니다/); }
  판.적기('data/topik-ii-m01.json', 원문);
  fs.rmSync(path.join(판.원본, 'fonts/SUIT-OFL.txt'));
  assert.throws(판.만들기, /SUIT-OFL\.txt/);
  판.적기('fonts/SUIT-OFL.txt', 'x');
  fs.rmSync(path.join(판.원본, 'build.json'));
  assert.ok(판.만들기());
});

// ── TOPIK 만료일 확인: 한 화면이 행동 셋을 처음 한 번씩 보낸다 ──
const 만료원본 = t => import('../experiences/topik-expiry/build.mjs').then(({ build }) => {
  const 자리 = 시험자리(t);
  return { ...자리, 원본: build(path.join(자리.폴더, 'dist')) };
});
const 만료송신 = 행동 => "\n  import('./core-action.mjs').then(module => module.sendCoreAction('" + 행동 + "')).catch(() => {});";

test('만료일 확인 사본은 빌드와 송신 세 줄 · 방문 모듈만 다르고, 목록의 파일만 싣는다', async t => {
  const { 공개사본, 화면앱, 화면규칙 } = await 공개도구;
  const { 원본, 기준, 출력 } = await 만료원본(t);
  공개사본({ 원본, 기준, 출력, 경로: 만료확인 });
  const 화면 = path.join(출력, 만료확인.slice(1)), 받아 = n => fs.readFileSync(path.join(화면, n), 'utf8'), 원문 = n => fs.readFileSync(path.join(원본, n), 'utf8');
  assert.deepEqual(파일목록(화면), [...화면규칙.get(만료확인).필수파일, 'core-action.mjs'].sort());
  assert.deepEqual(파일목록(원본), [...화면규칙.get(만료확인).필수파일].sort());
  for (const 파일 of 파일목록(원본)) {
    if (!['app.mjs', 'index.html'].includes(파일)) assert.ok(fs.readFileSync(path.join(화면, 파일)).equals(fs.readFileSync(path.join(원본, 파일))), 파일);
  }
  let 기대 = 원문('app.mjs');
  for (const [표시, 행동] of [['markResult', 'topik_expiry_result'], ['markCalendar', 'topik_expiry_calendar'], ['markLevel', 'topik_expiry_level']]) {
    기대 = 기대.replace('function ' + 표시 + '() {', 머리 => 머리 + 만료송신(행동));
  }
  assert.equal(받아('app.mjs'), 기대);
  assert.equal(받아('index.html'), 원문('index.html').replace('<script type="module" src="./app.mjs"></script>', 앱 => 앱 + 방문줄));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(출력, 'site-visit-scope.json'))).measured, ['/', 만료확인]);
  assert.throws(() => 화면앱(만료확인, 받아('app.mjs')), /이미/);
  // 부르는 자리가 옮겨지거나, 값을 넘기거나, 다른 데서도 부르면 멈춘다
  for (const [앞, 뒤] of [['  markResult();\n', '  if (a) markResult();\n'], ['  markCalendar();\n  render();\n', '  render();\n  markCalendar();\n'],
    ['  markLevel();\n', '  markLevel(input.value);\n'], ['function markResult() {', 'function markResult(day) {'],
    ['function markLevel() {\n', 'function markLevel() {\n  read();\n'], ['function showIdle() {\n', 'function showIdle() {\n  markResult();\n']]) {
    // Windows 작업본은 CRLF로 꺼내므로 바꿀 자리를 LF 꼴로 맞춰 찾는다
    const 바탕 = 원문('app.mjs').replace(/\r\n/g, '\n'), 수정 = 바탕.replace(앞, () => 뒤);
    assert.notEqual(수정, 바탕, 앞);
    assert.throws(() => 화면앱(만료확인, 수정), /부르는 자리/, 뒤);
  }
});

test('만료일 확인 송신은 행동마다 처음 한 번만, 정한 세 칸만 보내고 목록 밖 이름은 버린다', async t => {
  const { 행동모듈 } = await 공개도구;
  const { 폴더 } = 시험자리(t), 게이트 = path.join(폴더, 'gate.mjs'), 실행 = path.join(폴더, 'action.mjs');
  fs.writeFileSync(게이트, "export const FORM = { action: 'https://example.invalid/form', record: 'entry.test' };\nexport const pageOf = h => new URL(h).pathname;\nexport const counting = () => true;\n");
  fs.writeFileSync(실행, 행동모듈(만료확인).replace('/assets/v10/visit-count.js?v=37cff7e301e4', pathToFileURL(게이트).href));
  const 주소 = new URL('https://synk.im' + 만료확인 + '#mn');
  const 옛값 = Object.fromEntries(['window', 'location', 'document'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const [k, value] of Object.entries({ window: {}, location: 주소, document: { prerendering: false } })) Object.defineProperty(globalThis, k, { configurable: true, value });
  t.after(() => { for (const [k, v] of Object.entries(옛값)) { if (v) Object.defineProperty(globalThis, k, v); else delete globalThis[k]; } });
  const 몸들 = [];
  t.mock.method(globalThis, 'fetch', async (_, o) => { 몸들.push(JSON.parse(o.body.get('entry.test'))); });
  const { sendCoreAction } = await import(pathToFileURL(실행));
  const 차례 = ['topik_expiry_result', 'topik_expiry_calendar', 'topik_expiry_level'];
  for (const 이름 of [...차례, ...차례, '2025-08-20', undefined, 'path_study_check_copy']) await sendCoreAction(이름);
  assert.deepEqual(몸들, 차례.map(행동 => ({ 판: 'action-v1', 쪽: 만료확인, 행동 })));
});

const 한글이름견적주소 = 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/formResponse';

test('한글 카드 사본은 저장, 견적 열기와 보냄, 사전예약에만 이름 없이 한 번씩 송신 코드를 넣는다', async t => {
  const { 공개사본, 화면규칙, 화면앱 } = await 공개도구;
  const { build } = await import('../experiences/name-hangul-mn/build.mjs');
  assert.ok(화면규칙.get(한글이름).필수파일.includes('gift-form.mjs'));
  assert.deepEqual(화면규칙.get(한글이름).허용API, {
    GIFT_FORM_URL: { 모듈: 'gift-form.mjs', 주소: 한글이름견적주소 },
  });
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = build(path.join(폴더, 'dist'));
  공개사본({ 원본, 기준, 출력, 경로: 한글이름 });
  const 화면 = path.join(출력, 한글이름.slice(1));
  const 문서 = fs.readFileSync(path.join(화면,'index.html'),'utf8');
  assert.equal(문서.split('<script type="module" src="./core-action.mjs"></script>').length,2);
  assert.ok(문서.indexOf('src="./core-action.mjs"')<문서.indexOf('src="app.mjs"'));
  assert.deepEqual(파일목록(화면), [...화면규칙.get(한글이름).필수파일, 'core-action.mjs'].sort());
  큰견줌(fs.readFileSync(path.join(화면, 'gift-form.mjs')), fs.readFileSync(path.join(원본, 'gift-form.mjs')), 'gift-form.mjs');
  const 송신모듈 = fs.readFileSync(path.join(화면, 'core-action.mjs'), 'utf8');
  for (const 행동 of ['name_hangul_card_save', 'name_hangul_to_reserve', 'name_hangul_gift_quote', 'name_hangul_gift_sent']) {
    assert.ok(송신모듈.includes(JSON.stringify(행동)), 행동);
  }
  const 앱 = fs.readFileSync(path.join(원본, 'app.mjs'), 'utf8');
  let 기대 = 앱;
  for (const [표시, 행동] of [
    ['markSave', 'name_hangul_card_save'],
    ['markReserve', 'name_hangul_to_reserve'],
    ['markGift', 'name_hangul_gift_quote'],
    ['markGiftSent', 'name_hangul_gift_sent'],
  ]) {
    기대 = 기대.replace(new RegExp('function ' + 표시 + '\\(\\)\\s*\\{'), 머리 => 머리 + 만료송신(행동));
    assert.throws(() => 화면앱(한글이름, 앱.replace(표시 + '();', 표시 + '(name);')), /부르는 자리/);
    assert.throws(() => 화면앱(한글이름, 앱.replace(표시 + '();', 'if (true) ' + 표시 + '();')), /부르는 자리/);
    assert.throws(() => 화면앱(한글이름, 앱 + '\n' + 표시 + '();'), /부르는 자리/);
  }
  assert.equal(fs.readFileSync(path.join(화면, 'app.mjs'), 'utf8'), 기대);
  assert.throws(() => 화면앱(한글이름, 기대), /이미/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(출력, 'site-visit-scope.json'))).measured, ['/', 한글이름]);
});

test('한글 카드 사본은 gift-form.mjs의 GIFT_FORM_URL을 다른 주소나 선언으로 바꾸면 생성을 거절한다', async t => {
  const { 공개사본 } = await 공개도구;
  const { build } = await import('../experiences/name-hangul-mn/build.mjs');
  const { 폴더, 기준, 출력 } = 시험자리(t);
  const 원본 = build(path.join(폴더, 'dist'));
  const 양식모듈 = path.join(원본, 'gift-form.mjs'), 앱모듈 = path.join(원본, 'app.mjs');
  const 양식원문 = fs.readFileSync(양식모듈, 'utf8'), 앱원문 = fs.readFileSync(앱모듈, 'utf8');
  assert.ok(양식원문.includes(한글이름견적주소), 'gift-form.mjs에 정한 양식 주소가 있어야 한다');
  let 차례 = 0;
  const 거부 = (파일, 원문, 바꿈, 이유, 무엇) => {
    assert.notEqual(바꿈, 원문, 무엇);
    const 자리 = `${출력}-${차례++}`;
    fs.writeFileSync(파일, 바꿈);
    try {
      assert.throws(() => 공개사본({ 원본, 기준, 출력: 자리, 경로: 한글이름 }), 이유, 무엇);
      assert.equal(fs.existsSync(자리), false, 무엇);
    } finally {
      fs.writeFileSync(파일, 원문);
    }
  };
  거부(양식모듈, 양식원문, 양식원문.replace(한글이름견적주소, 'https://evil.example/formResponse'), /GIFT_FORM_URL/, '다른 도메인 주소');
  거부(양식모듈, 양식원문, 양식원문.replace(한글이름견적주소, 'https://docs.google.com/forms/d/e/1FAIpQLSotherFormId/formResponse'), /GIFT_FORM_URL/, '다른 설문 주소');
  거부(양식모듈, 양식원문, 양식원문.replace(/export\s+const\s+GIFT_FORM_URL\b/, 'export let GIFT_FORM_URL'), /GIFT_FORM_URL/, 'const가 아닌 선언');
  거부(양식모듈, 양식원문, 양식원문 + '\nexport const own = () => fetch(GIFT_FORM_URL);\n', /gift-form\.mjs의 import 또는 fetch 주소를 확정할 수 없습니다/, '모듈 안에서 자기 상수로 fetch');
  거부(앱모듈, 앱원문, 앱원문 + "\nexport const other = () => fetch('https://docs.google.com/forms/d/e/1FAIpQLSotherFormId/formResponse');\n", /공개 사본에 없습니다/, '앱에서 다른 양식 주소 직접 fetch');
  거부(앱모듈, 앱원문, 앱원문 + "\nexport const changed = () => fetch(GIFT_FORM_URL + '?x=1');\n", /주소를 확정할 수 없습니다/, 'GIFT_FORM_URL을 식으로 변형');
  fs.rmSync(양식모듈);
  assert.throws(() => 공개사본({ 원본, 기준, 출력: `${출력}-missing`, 경로: 한글이름 }), /gift-form\.mjs/);
  fs.writeFileSync(양식모듈, 양식원문);
  assert.equal(공개사본({ 원본, 기준, 출력, 경로: 한글이름 }), 출력);
});

test('몽골어 이름 체험의 핵심 행동은 카드 만들기이고 사전예약과 견적 열기 · 보냄은 따로 센다', () => {
  const { 화면별행동 } = require('../tools/사이트방문/방문셈.js');
  const 시각 = Date.parse('2026-12-20T12:00:00+09:00');
  const 범위 = { measured: [한글이름], retiredMeasured: [] };
  const 행동줄들 = ['name_hangul_card_save', 'name_hangul_to_reserve', 'name_hangul_gift_quote', 'name_hangul_gift_sent'].map(행동 => ({ 시각, 쪽: 한글이름, 행동 }));
  const [화면] = 화면별행동({ 줄들: [], 행동줄들, 한도초과: new Map() }, 범위, [], 시각, new Map(), {});
  assert.equal(화면.날마다.at(-1).핵심행동, 1);
  assert.deepEqual(화면.날마다.at(-1).행동별, {
    name_hangul_card_save: 1,
    name_hangul_to_reserve: 1,
    name_hangul_gift_quote: 1,
    name_hangul_gift_sent: 1,
  });
});
