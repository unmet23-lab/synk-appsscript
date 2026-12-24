// 체험스모크(tools/체험스모크.mjs) 시험(2026-12-06): 순수 함수(인자 · 넘침 판정 · 결과 요약 · 브라우저 후보)와,
// 네트워크 없이 로컬 임시 HTML 픽스처(정상 · JS 오류 · 가로 넘침 · 무반응 버튼 · 필수 자원 404)를 실제 브라우저로 돌린다.
// 이 PC에서 브라우저를 못 띄우면 브라우저 시험만 건너뛴다(까닭을 남긴다).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { 인자읽기, 넘침판정, 결과요약, 콘솔오류무해, 시험주소, 브라우저후보, 브라우저환경, 브라우저열기, 정적서버, 스모크실행, 대상주소, 기본한도초, main, 주소정리, 읽기메서드 } from '../tools/체험스모크.mjs';

test('인자: 기본은 대상 전부 · 두 뷰포트 · 180초, --로컬 · --url은 대상 하나 또는 기본 시나리오', () => {
  const 기본 = 인자읽기([]);
  assert.deepEqual(기본.대상, Object.keys(대상주소));
  assert.deepEqual(기본.뷰포트, ['mobile', 'desktop']);
  assert.equal(기본.한도초, 기본한도초);
  assert.equal(기본.json, false);
  assert.deepEqual(인자읽기(['--대상', 'pulse-fit', '--뷰포트', 'mobile', '--json']), { 대상: ['pulse-fit'], url: null, 로컬: null, 뷰포트: ['mobile'], 한도초: 180, json: true });
  assert.deepEqual(인자읽기(['--로컬', 'experiences/ai-one-task', '--대상', 'shift-one-task']).대상, ['shift-one-task']);
  assert.deepEqual(인자읽기(['--로컬', 'x']).대상, ['기본']);
  assert.deepEqual(인자읽기(['--url', 'https://example.com/a/']).대상, ['기본']);
  assert.equal(인자읽기(['--시간', '30']).한도초, 30);
  assert.throws(() => 인자읽기(['--대상', '없는것']), /--대상은/);
  assert.throws(() => 인자읽기(['--뷰포트', 'tablet']), /--뷰포트는/);
  assert.throws(() => 인자읽기(['--url', 'javascript:alert(1)']), /http · https/);
  assert.throws(() => 인자읽기(['--url', 'https://a.example/', '--로컬', 'x']), /하나만/);
  assert.throws(() => 인자읽기(['--대상']), /값을 준다/);
  assert.throws(() => 인자읽기(['--모름']), /모르는 인자/);
  assert.throws(() => 인자읽기(['--시간', '0']), /1~3600/);
});

test('공개 주소에는 nocount=1을 붙이고 로컬 주소는 그대로', () => {
  assert.equal(시험주소('https://synk.im/shift/ai-one-task/'), 'https://synk.im/shift/ai-one-task/?nocount=1');
  assert.equal(시험주소('https://synk.im/x/?from=ig'), 'https://synk.im/x/?from=ig&nocount=1');
  assert.equal(시험주소('https://synk.im/x/?nocount=1'), 'https://synk.im/x/?nocount=1');
  assert.equal(시험주소('http://127.0.0.1:4321/'), 'http://127.0.0.1:4321/');
});

test('넘침 판정: 문서 가로 넘침(+2px 넘게)과 overflow hidden으로 잘린 button · a만 — 여유 안이나 숨김 없는 넘침은 아니다', () => {
  assert.deepEqual(넘침판정({ scrollWidth: 392, innerWidth: 390, 요소들: [] }), []);
  assert.match(넘침판정({ scrollWidth: 393, innerWidth: 390, 요소들: [] })[0].글, /가로로 넘친다/);
  const 요소 = (덧) => ({ 태그: 'button', 글: '맞춤 AI 강의 문의 보기', scrollWidth: 300, clientWidth: 200, overflowX: 'visible', overflow: 'visible', textOverflow: 'clip', ...덧 });
  assert.deepEqual(넘침판정({ scrollWidth: 390, innerWidth: 390, 요소들: [요소()] }), [], '숨김이 없으면 글자가 보인다(잘림 아님)');
  assert.deepEqual(넘침판정({ scrollWidth: 390, innerWidth: 390, 요소들: [요소({ overflowX: 'hidden', scrollWidth: 204 })] }), [], '4px 여유');
  const 잘림 = 넘침판정({ scrollWidth: 390, innerWidth: 390, 요소들: [요소({ overflowX: 'hidden', textOverflow: 'ellipsis' })] });
  assert.equal(잘림.length, 1);
  assert.match(잘림[0].글, /button 글자가 잘린다.*말줄임.*맞춤 AI 강의/);
  assert.equal(넘침판정({ scrollWidth: 390, innerWidth: 390, 요소들: [요소({ overflow: 'clip' })] }).length, 1);
  assert.deepEqual(넘침판정(null), []);
});

test('콘솔 오류: 클립보드 권한 거부 · 자원 실패 중복 줄은 무해로 가르고, 그 밖은 결함', () => {
  assert.ok(콘솔오류무해('NotAllowedError: Write permission denied.'));
  assert.ok(콘솔오류무해('Failed to load resource: the server responded with a status of 404 ()'));
  assert.equal(콘솔오류무해('TypeError: x is not a function'), null);
});

test('결과 요약: 종류별 결함 수와 끝 코드(결함 있으면 1)', () => {
  const r = 결과요약([
    { 대상: 'a', 뷰포트: 'mobile', 결함: [], 참고: [{}] },
    { 대상: 'a', 뷰포트: 'desktop', 결함: [{ 종류: '넘침', 글: 'x' }, { 종류: '흐름', 단계: '복사', 글: 'y' }], 참고: [] },
  ]);
  assert.deepEqual([r.전체, r.통과, r.실패, r.끝코드], [2, 1, 1, 1]);
  assert.deepEqual(r.결함수, { 런타임: 0, 네트워크: 0, 흐름: 1, 넘침: 1 });
  assert.match(r.줄[0], /^✓ a · mobile \(참고 1\)$/);
  assert.match(r.줄[1], /^✗ a · desktop — \[넘침\] x \/ \[흐름\] 복사: y$/);
  assert.equal(결과요약([]).끝코드, 0);
});

test('브라우저 후보: 환경 변수 경로 → 기본 → chrome → msedge → 있는 표준 경로, 긴 임시 폴더면 브라우저에만 짧은 TMPDIR', () => {
  const 후보 = 브라우저후보({ env: { SYNK_SMOKE_BROWSER_PATH: '/opt/x/chrome' }, 있나: (p) => p === '/usr/bin/chromium' || p === '/tmp', 플랫폼: 'linux', 임시: '/tmp' });
  assert.deepEqual(후보.map(c => c.이름), ['SYNK_SMOKE_BROWSER_PATH', 'playwright chromium', 'chrome 채널', 'msedge 채널', 'chromium']);
  assert.equal(후보[0].옵션.executablePath, '/opt/x/chrome');
  assert.equal(후보[2].옵션.channel, 'chrome');
  assert.equal(후보[3].옵션.channel, 'msedge');
  assert.ok(후보.every(c => c.옵션.headless === true && !c.옵션.env));
  assert.deepEqual(브라우저후보({ env: {}, 있나: () => false, 플랫폼: 'win32', 임시: 'C:\\t' }).map(c => c.이름), ['playwright chromium', 'chrome 채널', 'msedge 채널']);
  const 긴 = '/opt/' + 'a'.repeat(80);
  assert.equal(브라우저환경({ env: { A: '1' }, 플랫폼: 'linux', 임시: 긴, 있나: () => true }).TMPDIR, '/tmp');
  assert.equal(브라우저환경({ env: {}, 플랫폼: 'win32', 임시: 긴, 있나: () => true }), undefined);
  assert.ok(브라우저후보({ env: {}, 있나: () => true, 플랫폼: 'linux', 임시: 긴 }).every(c => c.옵션.env?.TMPDIR === '/tmp'));
});

test('브라우저 열기: Executable doesn\'t exist면 다음 후보로 넘어가고, 모두 실패하면 까닭을 모아 알린다', async () => {
  const 부른 = [];
  const 가짜 = { launch: async (o) => { 부른.push(o.channel || o.executablePath || '기본'); if (o.channel !== 'msedge') throw new Error("browserType.launch: Executable doesn't exist at /x"); return { close() {} }; } };
  const r = await 브라우저열기(가짜, { env: {}, 있나: () => false, 플랫폼: 'win32', 임시: 'C:\\t' });
  assert.equal(r.이름, 'msedge 채널');
  assert.deepEqual(부른, ['기본', 'chrome', 'msedge']);
  await assert.rejects(브라우저열기({ launch: async () => { throw new Error('없음'); } }, { env: {}, 있나: () => false, 플랫폼: 'win32', 임시: 'C:\\t' }), /SYNK_SMOKE_BROWSER_PATH[\s\S]*chrome 채널: 없음/);
});

test('정적 서버: 폴더 안 파일만 내고 밖은 막으며 끝나면 닫힌다', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'smoke-srv-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.mkdirSync(path.join(d, 'site')); fs.writeFileSync(path.join(d, 'site', 'index.html'), '<p>안녕</p>'); fs.writeFileSync(path.join(d, 'secret.txt'), 'no');
  const s = await 정적서버(path.join(d, 'site'));
  try {
    const r = await fetch(s.url);
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/html/); assert.equal(await r.text(), '<p>안녕</p>');
    assert.equal((await fetch(s.url + 'none.css')).status, 404);
    assert.notEqual((await fetch(s.url + '..%2fsecret.txt')).status, 200);
  } finally { await s.닫기(); }
  await assert.rejects(fetch(s.url));
});

// ── 실제 브라우저 픽스처 ──
const 픽스처 = {
  정상: `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>정상</title></head>
<body style="margin:0;font:16px sans-serif"><main style="padding:16px"><p id="s">처음</p><button type="button" onclick="document.getElementById('s').textContent='눌렀어요'">눌러 보기</button></main></body></html>`,
  오류: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body><p id="s">처음</p><button type="button" onclick="document.getElementById('s').textContent='눌렀어요'">눌러 보기</button><script>console.error('설정을 못 읽었다'); undefinedFunction();</script></body></html>`,
  넘침: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0"><div style="width:1800px;height:20px;background:#eee"></div><p id="s">처음</p>
<button type="button" style="width:80px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis" onclick="document.getElementById('s').textContent='눌렀어요'">아주 긴 단추 글자가 잘려서 보이지 않는다</button></body></html>`,
  무반응: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body><p>처음</p><button type="button">눌러도 아무 일 없음</button></body></html>`,
  빈화면: `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>준비 중</title></head>
<body><main><p>준비 중</p></main></body></html>`,
  링크만: `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body><main><p>안내</p><a href="/other/">다른 화면으로</a></main></body></html>`,
  자원없음: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="missing.css"></head>
<body><p id="s">처음</p><button type="button" onclick="document.getElementById('s').textContent='눌렀어요'">눌러 보기</button></body></html>`,
};

let 브라우저까닭 = null;
async function 브라우저되나() {
  if (브라우저까닭 !== null) return 브라우저까닭;
  try { const { chromium } = await import('playwright'); const { browser } = await 브라우저열기(chromium); await browser.close(); 브라우저까닭 = ''; }
  catch (e) { 브라우저까닭 = String(e.message).split('\n')[0]; }
  return 브라우저까닭;
}

async function 픽스처돌리기(t, 이름, 뷰포트 = ['mobile']) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `smoke-${이름}-`)); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 'index.html'), 픽스처[이름]);
  const r = await 스모크실행({ 대상: ['기본'], url: null, 로컬: d, 뷰포트, 한도초: 90, json: true });
  assert.equal(r.로컬, path.basename(d), '로컬 폴더는 이름만 남긴다(절대 경로 없음)');
  assert.ok(!JSON.stringify(r).includes(d), '결과에 로컬 절대 경로가 없다');
  return r;
}

test('브라우저 픽스처: 정상 화면은 두 뷰포트 모두 결함 0 · 끝 코드 0', { timeout: 120000 }, async (t) => {
  const 까닭 = await 브라우저되나(); if (까닭) { t.skip(`브라우저를 못 띄움: ${까닭}`); return; }
  const r = await 픽스처돌리기(t, '정상', ['mobile', 'desktop']);
  assert.deepEqual(r.결과들.map(x => [x.뷰포트, x.크기, x.결함]), [['mobile', '390x844', []], ['desktop', '1440x900', []]]);
  assert.equal(r.요약.끝코드, 0);
});

test('브라우저 픽스처: JS 오류 화면은 pageerror와 console.error를 런타임 결함으로', { timeout: 120000 }, async (t) => {
  const 까닭 = await 브라우저되나(); if (까닭) { t.skip(`브라우저를 못 띄움: ${까닭}`); return; }
  const r = await 픽스처돌리기(t, '오류');
  const 런타임 = r.결과들[0].결함.filter(d => d.종류 === '런타임').map(d => d.글).join('\n');
  assert.match(런타임, /pageerror: .*undefinedFunction/);
  assert.match(런타임, /console\.error: 설정을 못 읽었다/);
  assert.equal(r.요약.끝코드, 1);
});

test('브라우저 픽스처: 가로 넘침과 overflow hidden으로 잘린 단추를 넘침 결함으로', { timeout: 120000 }, async (t) => {
  const 까닭 = await 브라우저되나(); if (까닭) { t.skip(`브라우저를 못 띄움: ${까닭}`); return; }
  const r = await 픽스처돌리기(t, '넘침');
  const 넘침 = r.결과들[0].결함.filter(d => d.종류 === '넘침').map(d => d.글).join('\n');
  assert.match(넘침, /문서가 가로로 넘친다/);
  assert.match(넘침, /button 글자가 잘린다.*말줄임/);
  assert.equal(r.결과들[0].결함.filter(d => d.종류 === '흐름').length, 0, '단추는 반응한다');
});

test('브라우저 픽스처: 눌러도 아무 변화 없는 단추는 흐름 결함(무반응 클릭)', { timeout: 120000 }, async (t) => {
  const 까닭 = await 브라우저되나(); if (까닭) { t.skip(`브라우저를 못 띄움: ${까닭}`); return; }
  const r = await 픽스처돌리기(t, '무반응');
  assert.deepEqual(r.결과들[0].결함.map(d => [d.종류, d.단계]), [['흐름', '첫 버튼 누르기']]);
  assert.match(r.결과들[0].결함[0].글, /다음 상태가 안 나왔다/);
});

test('브라우저 픽스처: 필수 자원(CSS) 404는 네트워크 결함, 콘솔의 자원 실패 줄은 중복으로 참고에만', { timeout: 120000 }, async (t) => {
  const 까닭 = await 브라우저되나(); if (까닭) { t.skip(`브라우저를 못 띄움: ${까닭}`); return; }
  const r = await 픽스처돌리기(t, '자원없음');
  const 결함 = r.결과들[0].결함;
  assert.deepEqual(결함.map(d => d.종류), ['네트워크']);
  assert.match(결함[0].글, /^404 stylesheet http:\/\/127\.0\.0\.1:\d+\/missing\.css$/);
});

test('main: 쓰는 법이 틀리면 끝 코드 2', async (t) => {
  t.mock.method(console, 'error', () => {});
  assert.equal(await main(['--대상', '없는것']), 2);
});

test('브라우저 픽스처: 단추도 링크도 없는 「준비 중」 빈 화면은 흐름 결함(끝 코드 1), 보이는 링크가 있으면 통과(12-06 GA11)', { timeout: 120000 }, async (t) => {
  const 까닭 = await 브라우저되나(); if (까닭) { t.skip(`브라우저를 못 띄움: ${까닭}`); return; }
  const r = await 픽스처돌리기(t, '빈화면');
  assert.deepEqual(r.결과들[0].결함, [{ 종류: '흐름', 단계: '첫 버튼 찾기', 글: '화면에 누를 수 있는 단추나 링크가 없다' }]);
  assert.equal(r.요약.끝코드, 1);
  const 링크 = await 픽스처돌리기(t, '링크만');
  assert.deepEqual(링크.결과들[0].결함, []);
  assert.equal(링크.요약.끝코드, 0);
});

test('기본 시나리오(브라우저 없이): 보이는 단추 · 링크가 0이면 흐름 결함을 남긴다(12-06 GA11)', async () => {
  const { 시나리오 } = await import('../tools/체험스모크.mjs');
  const 가짜쪽 = (단추수, 링크수) => ({
    locator: (sel) => {
      const n = sel.startsWith('a[href]') ? 링크수 : sel === 'body' ? 1 : 단추수;
      const l = { first: () => l, count: async () => n, waitFor: async () => {}, click: async () => {} };
      return l;
    },
  });
  const 단계 = async (_, 할일) => { await 할일(); };
  const 맥락 = { 결함: [], 확인: {} };
  await 시나리오.기본(가짜쪽(0, 0), 단계, 맥락);
  assert.deepEqual(맥락.결함, [{ 종류: '흐름', 단계: '첫 버튼 찾기', 글: '화면에 누를 수 있는 단추나 링크가 없다' }]);
  const 링크맥락 = { 결함: [], 확인: {} };
  await 시나리오.기본(가짜쪽(0, 2), 단계, 링크맥락);
  assert.deepEqual(링크맥락.결함, []);
});

test('스모크실행: 브라우저를 띄우는 도중 전체 한도가 터지면 뒤늦게 뜬 브라우저를 바로 닫고 화면 검사에 들어가지 않는다(12-06 GA12)', async () => {
  const 기록 = { 닫음: 0, 새맥락: 0 };
  let 풀기;
  const 늦음 = new Promise((ok) => { 풀기 = ok; });
  const 가짜브라우저 = { close: async () => { 기록.닫음 += 1; }, newContext: async () => { 기록.새맥락 += 1; throw new Error('화면 검사에 들어가면 안 된다'); } };
  const 알림 = [];
  const 실행 = 스모크실행({ 대상: ['기본'], url: 'https://example.invalid/', 로컬: null, 뷰포트: ['mobile'], 한도초: 0.05, json: true },
    { chromium: {}, 브라우저열기: async () => { await 늦음; return { browser: 가짜브라우저, 이름: '가짜' }; }, 알리기: (m) => 알림.push(m) });
  await assert.rejects(실행, (e) => e.한도넘김 === true && /전체 시간 한도/.test(e.message));
  assert.equal(기록.닫음, 0, '아직 뜨지 않았다');
  풀기();
  for (let i = 0; i < 20 && 기록.닫음 === 0; i += 1) await new Promise((r) => setTimeout(r, 10));
  assert.equal(기록.닫음, 1, '뒤늦게 뜬 브라우저를 닫는다');
  assert.equal(기록.새맥락, 0, '화면 검사(newContext)에 들어가지 않는다');
  assert.ok(!알림.some((m) => /^브라우저:/.test(m)));
  // 실제 브라우저열기 경로(chromium.launch가 늦게 끝남)도 같다
  let 풀기2;
  const 늦음2 = new Promise((ok) => { 풀기2 = ok; });
  const 기록2 = { 닫음: 0, 새맥락: 0 };
  const 브2 = { close: async () => { 기록2.닫음 += 1; }, newContext: async () => { 기록2.새맥락 += 1; throw new Error('안 됨'); } };
  await assert.rejects(스모크실행({ 대상: ['기본'], url: 'https://example.invalid/', 로컬: null, 뷰포트: ['mobile'], 한도초: 0.05, json: true },
    { chromium: { launch: async () => { await 늦음2; return 브2; } } }), (e) => e.한도넘김 === true);
  풀기2();
  for (let i = 0; i < 20 && 기록2.닫음 === 0; i += 1) await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(기록2, { 닫음: 1, 새맥락: 0 });
});

// ── 2차 교차 검수(GC1~GC8 · CC1 · CC2): 가짜 브라우저로 브라우저 없이 본다 ──
function 가짜브라우저({ 콘솔 = [], 넘침던짐 = false, 요청들 = [] } = {}) {
  const 기록 = { 권한: null, 라우트: null, 막음: [], 이어감: [], 채움: [] };
  const 듣기 = {};
  const page = {
    setDefaultTimeout() {},
    on(이름, f) { 듣기[이름] = f; },
    async goto() {
      for (const [method, url, resourceType = 'xhr'] of 요청들) {
        const q = { method: () => method, url: () => url, resourceType: () => resourceType, failure: () => ({ errorText: 'net::ERR_BLOCKED_BY_CLIENT' }) };
        await 기록.라우트({ request: () => q, abort: async (why) => { 기록.막음.push([method, why]); 듣기.requestfailed?.(q); }, continue: async () => { 기록.이어감.push(method); }, fulfill: async () => { 기록.채움.push(method); } });
      }
      for (const 글 of 콘솔) 듣기.console?.({ type: () => 'error', text: () => 글 });
    },
    async evaluate() { if (넘침던짐) throw new Error('Execution context was destroyed'); return { scrollWidth: 390, innerWidth: 390, 요소들: [] }; },
    locator: (sel) => { const l = { first: () => l, count: async () => (sel.startsWith('a[href]') ? 1 : 0), waitFor: async () => {}, click: async () => {} }; return l; },
    async waitForTimeout() {},
  };
  const context = {
    async grantPermissions(권한, o) { 기록.권한 = { 권한, o }; },
    async route(_, f) { 기록.라우트 = f; },
    async newPage() { return page; },
    async close() {},
  };
  return { 기록, 브라우저: { newContext: async () => context, close: async () => {} } };
}
const 가짜실행 = (가짜, 덧 = {}) => 스모크실행({ 대상: ['기본'], url: 'https://user:pw@example.invalid/a/?token=SECRET123#top', 로컬: null, 뷰포트: ['mobile'], 한도초: 30, json: true, ...덧 },
  { chromium: {}, 브라우저열기: async () => ({ browser: 가짜.브라우저, 이름: '가짜' }) });

test('2차 GC1: GET · HEAD · OPTIONS만 보내고 POST · PUT · PATCH · DELETE는 blockedbyclient로 막아 참고에만 남긴다', async () => {
  const 가짜 = 가짜브라우저({ 요청들: [['GET', 'https://example.invalid/a/app.js', 'script'], ['POST', 'https://example.invalid/api/form?token=SECRET123', 'document'], ['PUT', 'https://example.invalid/x'], ['PATCH', 'https://example.invalid/x'], ['DELETE', 'https://example.invalid/x'], ['HEAD', 'https://example.invalid/h'], ['OPTIONS', 'https://example.invalid/o']] });
  const r = await 가짜실행(가짜);
  assert.deepEqual(가짜.기록.막음, [['POST', 'blockedbyclient'], ['PUT', 'blockedbyclient'], ['PATCH', 'blockedbyclient'], ['DELETE', 'blockedbyclient']]);
  assert.deepEqual(가짜.기록.이어감, ['GET', 'HEAD', 'OPTIONS']);
  const 결과 = r.결과들[0];
  assert.deepEqual(결과.결함, [], '막은 요청을 네트워크 결함으로 세지 않는다');
  assert.equal(결과.참고.filter((x) => x.종류 === '차단').length, 4);
  assert.ok(!JSON.stringify(r).includes('SECRET123'), '막은 요청 주소의 쿼리도 남기지 않는다');
  assert.deepEqual([...읽기메서드], ['GET', 'HEAD', 'OPTIONS']);
});

test('2차 GC2 · GC3 · r2 GA13 · GA14: 결과 url에서 아이디 · 비밀번호 · 쿼리 · 프래그먼트를 빼고, 기본 시나리오는 클립보드 권한을 주지 않는다', async () => {
  const 가짜 = 가짜브라우저();
  const r = await 가짜실행(가짜);
  assert.equal(r.결과들[0].url, 'https://example.invalid/a/');
  const 글 = JSON.stringify(r);
  for (const 빠질 of ['SECRET123', 'token=', 'user:', ':pw@', 'nocount', '#top']) assert.ok(!글.includes(빠질), 빠질);
  assert.equal(가짜.기록.권한, null, '임의 --url 기본 시나리오는 클립보드 권한을 부여하지 않는다(r2 GA14)');
  assert.equal(주소정리('https://a:b@x.example/p/q?t=1#preview_key=1'), 'https://x.example/p/q');
  assert.equal(주소정리('주소 아님'), '');
});

test('2차 GC4 · GC5: --대상 constructor 같은 프로토타입 이름과 --로컬 빈 값은 쓰는 법 오류다', () => {
  for (const 이름 of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) assert.throws(() => 인자읽기(['--대상', 이름]), /--대상은/, 이름);
  assert.throws(() => 인자읽기(['--로컬', '']), /--로컬 뒤에 값을 준다/);
  assert.throws(() => 인자읽기(['--url', '']), /--url 뒤에 값을 준다/);
});

test('2차 GC6: 한글 폴더 이름도 301 Location을 인코딩해 서버가 죽지 않고 쿼리를 잇는다', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'smoke-ko-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.mkdirSync(path.join(d, '체험 화면')); fs.writeFileSync(path.join(d, '체험 화면', 'index.html'), '<p>한글</p>');
  const s = await 정적서버(d);
  try {
    const r = await fetch(`${s.url}${encodeURIComponent('체험 화면')}?a=1`, { redirect: 'manual' });
    assert.equal(r.status, 301);
    assert.equal(r.headers.get('location'), `/${encodeURIComponent('체험 화면')}/?a=1`);
    const 따라감 = await fetch(`${s.url}${encodeURIComponent('체험 화면')}`);
    assert.equal(따라감.status, 200);
    assert.equal(await 따라감.text(), '<p>한글</p>');
  } finally { await s.닫기(); }
});

test('2차 GC8 · CC4: 권한 문구가 섞여도 TypeError 같은 JS 오류는 런타임 결함이고, 순수 권한 거부만 무해다', async () => {
  assert.equal(콘솔오류무해("TypeError: Cannot read properties of undefined (reading 'writeText') at navigator.clipboard"), null);
  assert.equal(콘솔오류무해('TypeError: navigator.clipboard is undefined'), null);
  assert.equal(콘솔오류무해('Uncaught (in promise) TypeError: NotAllowedError shim failed'), null);
  assert.equal(콘솔오류무해('ReferenceError: clipboard is not defined'), null);
  assert.ok(콘솔오류무해('Uncaught (in promise) NotAllowedError: Document is not focused.'));
  const 가짜 = 가짜브라우저({ 콘솔: ['TypeError: navigator.clipboard.writeText is not a function', 'NotAllowedError: Write permission denied.'] });
  const r = await 가짜실행(가짜);
  assert.deepEqual(r.결과들[0].결함.map((d) => [d.종류, d.글]), [['런타임', 'console.error: TypeError: navigator.clipboard.writeText is not a function']]);
  assert.equal(r.결과들[0].참고.filter((x) => x.종류 === '콘솔').length, 1);
  assert.equal(r.요약.끝코드, 1);
});

test('2차 CC2 · GC12: 넘침 측정이 실패하면 빈 배열로 넘기지 않고 흐름 결함으로 남긴다', async () => {
  const r = await 가짜실행(가짜브라우저({ 넘침던짐: true }));
  const 결함 = r.결과들[0].결함;
  assert.ok(결함.some((d) => d.종류 === '흐름' && /넘침 측정을 끝내지 못했다/.test(d.글)), JSON.stringify(결함));
  assert.equal(r.요약.끝코드, 1);
});

test('2차 CC1: shift-one-task 앞 단계가 끊기면 「다음 도움 링크」 거짓 결함을 덧붙이지 않는다', async () => {
  const { 시나리오 } = await import('../tools/체험스모크.mjs');
  const 쪽 = { getByRole: () => ({ waitFor: async () => { throw new Error('Timeout 8000ms exceeded'); }, click: async () => {}, first: () => 쪽.getByRole() }), locator: () => ({ count: async () => 0, first: () => ({ waitFor: async () => {}, click: async () => {} }), waitFor: async () => {}, fill: async () => {} }) };
  const 맥락 = { 결함: [], 확인: {}, 로컬: true };
  let 끊김 = false;
  const 단계 = async (이름, 할일) => { if (끊김) return; try { await 할일(); } catch (e) { 끊김 = true; 맥락.결함.push({ 종류: '흐름', 단계: 이름, 글: e.message }); } };
  await 시나리오['shift-one-task'](쪽, 단계, 맥락);
  assert.deepEqual(맥락.결함.map((d) => d.단계), ['첫 화면'], '첫 단계 결함 하나만');
  assert.equal(맥락.확인.다음도움링크, undefined);
});

test('2차 GC1(실제 브라우저): 단추가 fetch POST · 양식 제출을 해도 서버에는 GET만 닿는다', { timeout: 120000 }, async (t) => {
  const 까닭 = await 브라우저되나(); if (까닭) { t.skip(`브라우저를 못 띄움: ${까닭}`); return; }
  const http = await import('node:http');
  const 받은 = [];
  const 쪽 = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body><p id="s">처음</p><form method="post" action="/submit"><input name="a" value="1"></form>
<button type="button" onclick="document.getElementById('s').textContent='눌렀어요'; fetch('/api?token=SECRET123', { method: 'POST', body: 'x' }).catch(() => {}); document.forms[0].submit();">보내기</button></body></html>`;
  const 서버 = http.createServer((req, res) => { 받은.push(`${req.method} ${req.url.split('?')[0]}`); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(쪽); });
  await new Promise((ok) => 서버.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise((ok) => { 서버.closeAllConnections?.(); 서버.close(() => ok()); }));
  const r = await 스모크실행({ 대상: ['기본'], url: `http://127.0.0.1:${서버.address().port}/?token=SECRET123`, 로컬: null, 뷰포트: ['mobile'], 한도초: 60, json: true });
  assert.ok(받은.length >= 1 && 받은.every((x) => x.startsWith('GET ')), 받은.join(', '));
  assert.ok(r.결과들[0].참고.some((x) => x.종류 === '차단' && /^POST /.test(x.글)), JSON.stringify(r.결과들[0].참고));
  assert.ok(!JSON.stringify(r).includes('SECRET123'));
});

// ── SHIFT 출강 1차 검수 보완(포맷 제목 정확 일치, 복사 실패 거부) ──
test('SHIFT 출강 메일 선택 판정: 제목과 본문 첫 줄이 고른 이름과 정확히 같아야 참', async () => {
  const { 메일선택맞나 } = await import('../tools/체험스모크.mjs');
  const 메일 = (제목, 본문) => `mailto:hello@synk.im?subject=${encodeURIComponent(제목)}&body=${encodeURIComponent(본문)}`;
  const 글 = '선택한 포맷: 03 하루 종일 마스터 과정 (7시간에서 8시간)';
  const 맞음 = 메일('SHIFT 출강 문의: 03 하루 종일 마스터 과정 (7시간에서 8시간)', `${글}\n\n대상(기업, 회사, 학교 등): `);
  assert.equal(메일선택맞나({ 숨김: false, 배너: 글, hero: 맞음, btn: 맞음 }, 글), true);
  // 공통 접두어만 같고 다른 포맷 제목이 남은 경우
  const 다른제목 = 메일('SHIFT 출강 문의: 02 실무 집중 워크숍 (4시간)', `${글}\n\n`);
  assert.equal(메일선택맞나({ 숨김: false, 배너: 글, hero: 다른제목, btn: 맞음 }, 글), false);
  assert.equal(메일선택맞나({ 숨김: false, 배너: 글, hero: 맞음, btn: 다른제목 }, 글), false);
  // 본문 첫 줄에 다른 글이 덧붙은 경우, 배너가 숨은 경우, 받는 주소가 다른 경우
  assert.equal(메일선택맞나({ 숨김: false, 배너: 글, hero: 메일('SHIFT 출강 문의: 03 하루 종일 마스터 과정 (7시간에서 8시간)', `${글} 외\n`), btn: 맞음 }, 글), false);
  assert.equal(메일선택맞나({ 숨김: true, 배너: 글, hero: 맞음, btn: 맞음 }, 글), false);
  assert.equal(메일선택맞나({ 숨김: false, 배너: 글, hero: 맞음.replace('hello@', 'other@'), btn: 맞음 }, 글), false);
  assert.equal(메일선택맞나({ 숨김: false, 배너: 글, hero: 'mailto:hello@synk.im', btn: 맞음 }, 글), false);
  assert.equal(메일선택맞나(undefined, 글), false);
});

const 복사쪽 = (스크립트) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body><button type="button" data-qa="inq-copy" id="c">메일 주소 복사</button><script>${스크립트}
async function copyText(t){try{await navigator.clipboard.writeText(t);return true;}catch{}const ta=document.createElement('textarea');ta.value=t;document.body.append(ta);ta.select();let ok=false;try{ok=document.execCommand('copy');}catch{ok=false;}ta.remove();return ok;}
document.getElementById('c').addEventListener('click',async(e)=>{const ok=await copyText('hello@synk.im');e.currentTarget.textContent=ok?'복사했습니다':'복사할 수 없습니다';});</script></body></html>`;

async function 복사돌리기(t, 쪽, 권한) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'smoke-copy-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 'index.html'), 쪽);
  const { 메일복사확인 } = await import('../tools/체험스모크.mjs');
  const { chromium } = await import('playwright');
  const { browser } = await 브라우저열기(chromium);
  const s = await 정적서버(d);
  try {
    const ctx = await browser.newContext();
    if (권한) await ctx.grantPermissions(['clipboard-write'], { origin: new URL(s.url).origin }).catch(() => {});
    const page = await ctx.newPage();
    await page.goto(s.url);
    return await 메일복사확인(page, 'hello@synk.im', 4000).then(() => '통과', (e) => e.message);
  } finally { await browser.close(); await s.닫기(); }
}

test('SHIFT 출강 메일 주소 복사: 클립보드와 대체 복사가 모두 실패해 「복사할 수 없습니다」가 뜨면 통과하지 않는다', { timeout: 120000 }, async (t) => {
  const 까닭 = await 브라우저되나(); if (까닭) { t.skip(`브라우저를 못 띄움: ${까닭}`); return; }
  const 실패 = await 복사돌리기(t, 복사쪽("navigator.clipboard.writeText=()=>Promise.reject(new Error('막힘'));document.execCommand=()=>false;"), false);
  assert.match(실패, /메일 주소 복사가 실패했다: 단추 글 「복사할 수 없습니다」/);
});

test('SHIFT 출강 메일 주소 복사: 클립보드가 실패해도 대체 복사가 참이면 통과하고, 쓰기 전 기록에 속지 않는다', { timeout: 120000 }, async (t) => {
  const 까닭 = await 브라우저되나(); if (까닭) { t.skip(`브라우저를 못 띄움: ${까닭}`); return; }
  assert.equal(await 복사돌리기(t, 복사쪽("navigator.clipboard.writeText=()=>Promise.reject(new Error('막힘'));document.execCommand=()=>true;"), false), '통과');
  // 화면이 실패를 숨기고 「복사했습니다」를 띄워도, 실제로 써진 글이 없으면 통과하지 않는다.
  const 거짓 = 복사쪽("navigator.clipboard.writeText=()=>Promise.reject(new Error('막힘'));document.execCommand=()=>false;").replace("ok?'복사했습니다':'복사할 수 없습니다'", "'복사했습니다'");
  assert.match(await 복사돌리기(t, 거짓, false), /복사한 글이 메일 주소가 아니다: undefined/);
});

test('정적 서버의 빈자리: 폴더에 없는 파일만 공개 주소에서 읽어 주고, 폴더의 것이 늘 먼저다', async (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-smoke-gap-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  fs.writeFileSync(path.join(폴더, 'mine.js'), '내 것');
  const 물음 = [];
  const 공개본 = http.createServer((req, res) => { 물음.push(req.url); if (req.url === '/shared.js') res.end('공개된 것'); else { res.statusCode = 404; res.end(); } });
  await new Promise((r) => 공개본.listen(0, '127.0.0.1', r));
  t.after(() => 공개본.close());
  const 서버 = await 정적서버(폴더, { 빈자리: `http://127.0.0.1:${공개본.address().port}`, 지운것: ['/gone/app.js'] });
  t.after(() => 서버.닫기());
  const 받기 = async (길, 옵션) => { const r = await fetch(new URL(길, 서버.url), 옵션); return [r.status, await r.text()]; };
  assert.deepEqual(await 받기('mine.js'), [200, '내 것']);
  assert.deepEqual(await 받기('shared.js'), [200, '공개된 것']);
  assert.equal((await 받기('shared.js', { method: 'HEAD' }))[0], 200);
  assert.equal((await 받기('none.js'))[0], 404);
  // 이번 변경이 지운 파일은 공개본에 아직 있다. 채워 주면 지우고도 화면이 멀쩡해 보인다. html 문서도 내 폴더에 있어야 한다
  for (const 길 of ['folder/', 'gone/app.js', 'page.html']) assert.equal((await 받기(길))[0], 404, 길);
  assert.deepEqual(물음.filter((x) => !['/shared.js', '/none.js'].includes(x)), []);
  assert.throws(() => 인자읽기(['--빈자리', 'https://synk.im']), /--로컬과 함께/);
  assert.throws(() => 인자읽기(['--로컬', 'x', '--빈자리', 'http://synk.im']), /https 주소만/);
  const 목록 = path.join(폴더, 'gone.json'), 인자 = ['--로컬', 'x', '--빈자리', 'https://synk.im', '--지운것', 목록];
  fs.writeFileSync(목록, '["/a.js"]');
  assert.deepEqual(인자읽기(인자).지운것, ['/a.js']);
  fs.writeFileSync(목록, '["a.js"]');
  assert.throws(() => 인자읽기(인자), /json 배열이다/);
  assert.throws(() => 인자읽기(['--로컬', 'x', '--지운것', 목록]), /--빈자리와 함께/);
});
