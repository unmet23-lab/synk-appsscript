'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const 공개도구 = import('../tools/사이트방문/공개사본.mjs');

const 관용구 = '/korean/idioms/', 업무 = '/shift/ai-one-task/';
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
  fs.mkdirSync(path.join(원본, 'assets'), { recursive: true });
  const 적기 = (이름, 값) => fs.writeFileSync(path.join(원본, 이름), 값);
  적기('index.html', '<link rel="stylesheet" href="./style.css"><script type="module" src="./app.js"></script>');
  적기('app.js', 복사앱);
  적기('core.mjs','export {};'); 적기('data.mjs','export {};');
  assert.throws(() => 공개사본({원본, 기준, 출력, 경로:업무}), /style\.css.*suit-one-task\.woff2/);
  assert.equal(fs.existsSync(출력), false);
  적기('style.css', 'body{}'); 적기('assets/suit-one-task.woff2','fixture');
  assert.throws(() => 공개사본({원본, 기준, 출력, 경로:업무}), /OFL\.txt/);
  적기('assets/OFL.txt', 'license fixture');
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
