// 화면 마감 검사(tools/화면마감검사.mjs · tools/lib/화면마감측정.mjs) — 순수 판정 단위 시험과, 합성 HTML 넷을 실제 Chromium으로 돌리는 시험(2026-12-06).
// 브라우저 시험은 Chromium(Playwright 기본 · SYNK_CHROMIUM · 이 PC Chrome · 리눅스 /usr/bin/chromium)이 없으면 진단만 남기고 넘어간다.
// SYNK_화면마감_브라우저필수=1이면 Chromium이 없을 때 실패한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { 줄맞춤판정, 클릭변화판정, 겹침탐지, 미완성판정, 누름제외까닭, 행나누기, 끝코드 } from '../tools/lib/화면마감측정.mjs';
import { 인자, 인자오류, 브라우저열기, 정적서버 } from '../tools/화면마감검사.mjs';

const 뿌리 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const 도구 = path.join(뿌리, 'tools', '화면마감검사.mjs');
const 카드 = (id, x, y, { w = 100, h = 120, radius = 12, 부모 = 1, 그룹 = 'div.card', padL = 16, padR = 16 } = {}) => ({ id, sel: `#${id}`, 부모, 그룹, box: { x, y, w, h }, radius, padL, padR, 상자: true });
const 종류들 = (걸림) => 걸림.map((x) => x.종류).sort();

/* ── 순수 판정 ─────────────────────────────────────────────────────── */

test('줄맞춤판정: 가지런한 행(같은 윗선 · 같은 간격 · 같은 모서리)은 걸림이 없다', () => {
  const 측정 = { viewport: { width: 390 }, docScrollWidth: 390, 요소: [카드('a', 16, 100), 카드('b', 132, 100), 카드('c', 248, 100)] };
  assert.deepEqual(줄맞춤판정(측정), []);
});

test('줄맞춤판정: 윗선 10px 어긋남 · 간격 편차 · 모서리 하나만 8px을 각각 잡는다', () => {
  const 측정 = { viewport: { width: 1440 }, docScrollWidth: 1440, 요소: [카드('a', 16, 100, { radius: 16 }), 카드('b', 132, 110, { radius: 8 }), 카드('c', 260, 100, { radius: 16 })] };
  const 걸림 = 줄맞춤판정(측정);
  assert.deepEqual(종류들(걸림), ['간격', '모서리', '윗선']);
  const 윗선 = 걸림.find((x) => x.종류 === '윗선');
  assert.equal(윗선.값.어긋남, 10);
  assert.match(윗선.글, /#b/);
  assert.deepEqual(걸림.find((x) => x.종류 === '간격').값.간격들, [16, 28]);
  const 모서리 = 걸림.find((x) => x.종류 === '모서리');
  assert.deepEqual(모서리.요소, ['#b']);
  assert.equal(모서리.값.대부분, 16);
  assert.ok(걸림.every((x) => x.등급 === '결함'));
});

test('줄맞춤판정: 허용 안(윗선 2px · 간격 4px)은 지나가고, 가운데나 아랫선으로 맞춘 높이 다른 행은 윗선을 따지지 않는다', () => {
  const 조금 = [카드('a', 0, 100), 카드('b', 116, 102), 카드('c', 236, 100)];
  assert.deepEqual(줄맞춤판정({ 요소: 조금 }), []);
  const 가운데 = [카드('제목', 0, 100, { h: 40, 그룹: 'h1' }), 카드('단추', 300, 110, { h: 20, 그룹: 'button' })];
  assert.deepEqual(줄맞춤판정({ 요소: 가운데 }), []);
  assert.equal(줄맞춤판정({ 요소: 조금 }, { 윗선허용: 1 }).length, 1, '옵션으로 허용을 좁힌다');
});

test('줄맞춤판정: 간격은 같은 꼴끼리만 견준다 — 머리글의 상표 · 메뉴 · 단추(space-between)는 걸지 않는다', () => {
  const 머리글 = [카드('상표', 0, 0, { 그룹: 'a.brand' }), 카드('메뉴', 148, 0, { 그룹: 'nav' }), 카드('단추', 1000, 0, { 그룹: 'button.cta' })];
  assert.deepEqual(줄맞춤판정({ 요소: 머리글 }), []);
});

test('줄맞춤판정: 세로로 쌓인 형제는 한 행이 아니고, 다른 부모끼리는 견주지 않는다', () => {
  const 쌓임 = [카드('a', 0, 0), 카드('b', 0, 140), 카드('c', 0, 280)];
  assert.equal(행나누기(쌓임).length, 0);
  const 다른부모 = [카드('a', 0, 100, { 부모: 1 }), 카드('b', 120, 115, { 부모: 2 })];
  assert.deepEqual(줄맞춤판정({ 요소: 다른부모 }), []);
  // 두 줄로 감긴 격자는 줄마다 따로
  const 격자 = [카드('a', 0, 0), 카드('b', 116, 0), 카드('c', 0, 136), 카드('d', 116, 136)];
  assert.deepEqual(행나누기(격자).map((r) => r.map((e) => e.id)), [['a', 'b'], ['c', 'd']]);
});

test('줄맞춤판정: 좌우 여백 비대칭은 참고 · 가로 넘침과 글자 잘림은 결함 · 말줄임은 참고', () => {
  const 걸림 = 줄맞춤판정({
    viewport: { width: 390 }, docScrollWidth: 412, 넘친요소: ['#넓은표'],
    요소: [
      { ...카드('여백', 0, 0, { padL: 24, padR: 8 }), 부모: null },
      { id: '잘림', sel: '#잘림', box: { x: 0, y: 200, w: 100, h: 20 }, overflowHidden: true, scrollW: 180, clientW: 100, scrollH: 20, clientH: 20 },
      { id: '말줄임', sel: '#말줄임', box: { x: 0, y: 240, w: 100, h: 20 }, overflowHidden: true, 말줄임: true, scrollW: 180, clientW: 100, scrollH: 20, clientH: 20 },
      { id: '딱', sel: '#딱', box: { x: 0, y: 280, w: 100, h: 20 }, overflowHidden: true, scrollW: 102, clientW: 100, scrollH: 20, clientH: 20 },
    ],
  });
  const 표 = 걸림.map((x) => `${x.종류}:${x.등급}:${x.요소.join(',')}`).sort();
  assert.deepEqual(표, ['넘침:결함:#넓은표', '여백:참고:#여백', '잘림:결함:#잘림', '잘림:참고:#말줄임']);
  assert.equal(끝코드(걸림), 1);
  assert.equal(끝코드(걸림.filter((x) => x.등급 === '참고')), 0);
});

test('클릭변화판정: 아무것도 안 바뀌면 무반응, 칸 하나라도 바뀌면 반응(가장 이른 시점), 이동 · 대화창 · 새창도 반응', () => {
  const 전 = { url: 'http://x/', 구조: 'a1', 글: 'g1', 아리아: 'r1', 모달: 0, 스크롤: '0,0' };
  const 같음 = [50, 150, 350].map((ms) => ({ ms, ...전 }));
  assert.deepEqual(클릭변화판정(전, 같음), { 반응: false, 바뀐것: [], 첫반응ms: null });
  const 펼침 = [{ ms: 50, ...전 }, { ms: 150, ...전, 아리아: 'r2' }, { ms: 350, ...전, 아리아: 'r2', 구조: 'a2' }];
  const r = 클릭변화판정(전, 펼침);
  assert.equal(r.반응, true);
  assert.equal(r.첫반응ms, 150);
  assert.deepEqual([...new Set(r.바뀐것.map((x) => x.칸))].sort(), ['구조', '아리아']);
  assert.equal(클릭변화판정(null, [], { 이동: true }).반응, true, '다른 문서로 가 스냅샷을 못 읽어도 반응');
  assert.equal(클릭변화판정(전, 같음, { 대화창: true }).반응, true);
  assert.equal(클릭변화판정(전, 같음, { 새창: true }).반응, true);
  assert.equal(클릭변화판정(전, [{ ms: 50, ...전, 모달: 1 }]).반응, true);
});

test('겹침탐지: 조상 · 자손이 아닌 두 글 상자가 유의미하게 겹치면 잡고, 맞닿음 · 조상 관계 · 오버레이는 뺀다', () => {
  const 박스 = (id, x, y, w, h, 덧 = {}) => ({ id, sel: `#${id}`, 조상: [], box: { x, y, w, h }, 글: id, ...덧 });
  const 겹침 = 겹침탐지([박스('가', 0, 0, 200, 40), 박스('나', 20, 10, 200, 40)]);
  assert.equal(겹침.length, 1);
  assert.deepEqual([겹침[0].가, 겹침[0].나, 겹침[0].면적], ['#가', '#나', 180 * 30]);
  assert.deepEqual(겹침탐지([박스('가', 0, 0, 200, 40), 박스('나', 199.5, 0, 200, 40)]), [], '경계 맞닿음');
  assert.deepEqual(겹침탐지([박스('카드', 0, 0, 300, 200), 박스('제목', 10, 10, 200, 40, { 조상: ['카드'] })]), [], '자손');
  assert.deepEqual(겹침탐지([박스('가', 0, 0, 200, 40), 박스('막', 0, 0, 1440, 900, { 오버레이: true })]), [], '모달 배경');
  // 큰 상자 귀퉁이를 조금 스치는 것(작은 쪽의 20% 미만)은 넘긴다
  assert.deepEqual(겹침탐지([박스('큰', 0, 0, 400, 400), 박스('작은', 395, 0, 100, 100)]), []);
});

test('미완성판정: TODO · FIXME · 준비 중 · coming soon · undefined · NaN 글과 깨진 그림을 잡고, 같은 줄은 한 번만', () => {
  const 걸림 = 미완성판정({
    글들: ['TODO: 문구 넣기', '이 기능은 준비 중입니다', 'Coming soon', '합계 NaN원', '이름: undefined', 'FIXME', 'TODO: 문구 넣기', '정상 문장', 'TODOS 목록', 'undefinedness'],
    그림들: [{ sel: '#깨짐', src: 'x.png', complete: true, naturalWidth: 0 }, { sel: '#로딩', src: 'y.png', complete: false, naturalWidth: 0 }, { sel: '#정상', complete: true, naturalWidth: 120 }],
  });
  assert.equal(걸림.filter((x) => x.종류 === '미완성').length, 6);
  assert.deepEqual(걸림.filter((x) => x.종류 === '깨진그림').map((x) => x.요소[0]), ['#깨짐']);
});

test('누름제외까닭: 다른 출처 · mailto · tel · 위험 낱말은 누르지 않고, 같은 출처 · 쪽 안 링크 · 일반 단추는 누른다', () => {
  const 시작 = 'http://127.0.0.1:5000/a.html';
  assert.match(누름제외까닭({ 글: '문서', href: 'https://example.com/' }, 시작), /다른 출처/);
  assert.match(누름제외까닭({ 글: '메일', href: 'mailto:a@b.c' }, 시작), /mailto/);
  assert.match(누름제외까닭({ 글: '전화', href: 'tel:010' }, 시작), /tel/);
  for (const 글 of ['계정 삭제', '결제하기', '로그아웃', 'Delete item', 'Sign out', 'Checkout']) assert.match(누름제외까닭({ 글 }, 시작), /위험 낱말/, 글);
  assert.equal(누름제외까닭({ 글: '더 보기' }, 시작), null);
  assert.equal(누름제외까닭({ 글: '아래로', href: '#아래' }, 시작), null);
  assert.equal(누름제외까닭({ 글: '다음 쪽', href: '/b.html' }, 시작), null);
});

test('인자: 기본값 · 모드 · 폭 · 최대클릭 · 모르는 인자는 인자오류', () => {
  const o = 인자(['a.html']);
  assert.deepEqual([o.모드, o.폭, o.최대클릭, o.한도, o.json], ['모두', [390, 1440], 25, 180, false]);
  assert.deepEqual(인자(['a.html', '--모드', '흐름', '--폭', '360', '--최대클릭', '5', '--json', '--한도', '600']).폭, [360]);
  for (const 틀림 of [[], ['a', '--모드', '전부'], ['a', '--폭', 'x'], ['a', '--최대클릭', '-1'], ['a', '--한도', '5000'], ['a', '--뭐'], ['a', 'b']]) {
    assert.throws(() => 인자(틀림), 인자오류, 틀림.join(' '));
  }
});

test('정적서버: 폴더 안 파일만 내주고 폴더 밖 경로는 막는다', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '마감서버-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.mkdirSync(path.join(d, '안'));
  fs.writeFileSync(path.join(d, '안', '쪽.html'), '<p>안</p>');
  fs.writeFileSync(path.join(d, '비밀.txt'), '밖');
  const 서버 = await 정적서버(path.join(d, '안'));
  try {
    const r = await fetch(`${서버.주소}/${encodeURIComponent('쪽.html')}`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/html/);
    assert.equal(await r.text(), '<p>안</p>');
    assert.notEqual((await fetch(`${서버.주소}/..%2F${encodeURIComponent('비밀.txt')}`)).status, 200);
    assert.equal((await fetch(`${서버.주소}/없음.html`)).status, 404);
  } finally { await 서버.닫기(); }
});

test('실행: 없는 파일 · 틀린 인자는 끝 코드 2', () => {
  const 없음 = spawnSync(process.execPath, [도구, path.join(os.tmpdir(), '없는-화면-마감.html')], { encoding: 'utf8', timeout: 60_000 });
  assert.equal(없음.status, 2, 없음.stderr);
  assert.match(없음.stderr, /대상 파일이 없다/);
  const 틀림 = spawnSync(process.execPath, [도구, 'a.html', '--모드', '전부'], { encoding: 'utf8', timeout: 60_000 });
  assert.equal(틀림.status, 2);
  assert.match(틀림.stderr, /--모드/);
});

/* ── 실제 브라우저 ─────────────────────────────────────────────────── */

const 바탕글 = `<style>*{box-sizing:border-box}body{margin:0;font:16px/1.5 sans-serif;color:#222}main{padding:16px;max-width:100%}
.row{display:flex;flex-wrap:wrap;gap:16px}.card{width:100px;min-height:120px;padding:16px;border-radius:12px;background:#f2f4f7}
button{font:inherit;padding:8px 12px;border:1px solid #ccc;border-radius:8px;background:#fff}</style>`;

const 합성 = {
  정상: `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>정상</title>${바탕글}
<style>.tabs{display:flex;gap:8px;margin:16px 0}.panel{padding:12px 0}</style></head><body><main>
<h1>오늘의 학습</h1>
<div class="row"><div class="card">첫째</div><div class="card">둘째</div><div class="card">셋째</div></div>
<div class="tabs" role="tablist"><button role="tab" id="t1" aria-selected="true">읽기</button><button role="tab" id="t2" aria-selected="false">쓰기</button></div>
<div class="panel" id="p1">읽기 화면</div><div class="panel" id="p2" hidden>쓰기 화면</div>
<button id="more" aria-expanded="false">더 보기</button><p id="extra" hidden>숨은 설명이 열렸다</p>
<details><summary>도움말</summary><p>도움말 내용</p></details>
<p><a href="#끝">끝으로</a> · <a href="https://example.com/">바깥 문서</a> · <a href="mailto:a@example.com">메일</a></p>
<button id="del">계정 삭제</button>
<div style="height:1200px"></div><p id="끝">끝</p>
</main><script>
const tabs=[...document.querySelectorAll('[role=tab]')];
tabs.forEach((t,i)=>t.addEventListener('click',()=>{tabs.forEach((x,j)=>x.setAttribute('aria-selected',String(i===j)));p1.hidden=i!==0;p2.hidden=i!==1;}));
more.addEventListener('click',()=>{const o=more.getAttribute('aria-expanded')==='true';more.setAttribute('aria-expanded',String(!o));extra.hidden=o;});
del.addEventListener('click',()=>{document.body.innerHTML='';});
</script></body></html>`,

  줄맞춤: `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>줄맞춤</title>${바탕글}
<style>.row{gap:0;flex-wrap:nowrap;align-items:flex-start}</style></head><body><main>
<h1>요금</h1>
<div class="row"><div class="card" id="c1" style="border-radius:16px;margin-right:16px">기본</div><div class="card" id="c2" style="border-radius:8px;margin-top:10px;margin-right:28px">추천</div><div class="card" id="c3" style="border-radius:16px">기업</div></div>
</main></body></html>`,

  무반응: `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>무반응</title>${바탕글}</head><body><main>
<h1>설정</h1>
<p id="문구">TODO: 안내 문구 넣기</p>
<button id="save">저장</button>
<button id="ok" aria-pressed="false">알림 켜기</button>
<button id="off" disabled>꺼진 단추</button>
</main><script>
ok.addEventListener('click',()=>ok.setAttribute('aria-pressed',ok.getAttribute('aria-pressed')==='true'?'false':'true'));
console.error('설정을 못 불러왔다');
</script></body></html>`,

  순간겹침: `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>순간겹침</title>${바탕글}
<style>.tabs{display:flex;gap:8px;margin:16px 0}.stage{position:relative;height:80px}.panel{position:absolute;left:0;top:0;width:260px;font-size:20px}</style></head><body><main>
<h1>코스</h1>
<div class="tabs" role="tablist"><button role="tab" id="t1" aria-selected="true">입문</button><button role="tab" id="t2" aria-selected="false">심화</button></div>
<div class="stage"><div class="panel" id="p1">입문 코스는 하루 10분</div><div class="panel" id="p2" hidden>심화 코스는 하루 30분</div></div>
</main><script>
const ps=[p1,p2],ts=[t1,t2];
ts.forEach((t,i)=>t.addEventListener('click',()=>{
  ts.forEach((x,j)=>x.setAttribute('aria-selected',String(i===j)));
  const 옛=ps.find(p=>!p.hidden);ps[i].hidden=false;
  if(옛&&옛!==ps[i])setTimeout(()=>{옛.hidden=true;},80);
}));
</script></body></html>`,
};

let 브라우저있음 = null;
async function 브라우저확인(t) {
  if (브라우저있음 === null) {
    try { const b = await 브라우저열기(); await b.close(); 브라우저있음 = true; } catch (e) { 브라우저있음 = String(e.message).split('\n')[0]; }
  }
  if (브라우저있음 === true) return true;
  if (process.env.SYNK_화면마감_브라우저필수 === '1') assert.fail(`Chromium이 없다: ${브라우저있음}`);
  t.diagnostic(`Chromium이 없어 브라우저 시험을 건너뛴다(순수 판정 시험은 돌았다): ${브라우저있음}`);
  return false;
}

function 돌리기(t, 이름, 덧 = []) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '마감-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 파일 = path.join(d, `${이름}.html`);
  fs.writeFileSync(파일, 합성[이름]);
  const r = spawnSync(process.execPath, [도구, 파일, '--json', ...덧], { encoding: 'utf8', timeout: 170_000 });
  let j = null;
  try { j = JSON.parse(r.stdout); } catch { /* 아래에서 */ }
  assert.ok(j, `JSON을 못 읽었다(끝 코드 ${r.status}): ${r.stdout.slice(0, 400)} ${r.stderr.slice(0, 800)}`);
  return { 코드: r.status, j, d };
}

test('브라우저 1: 가지런하고 모든 단추가 반응하는 화면은 걸림 0(끝 코드 0) — 바깥 · 메일 링크와 위험 단추는 누르지 않는다', { timeout: 180_000 }, async (t) => {
  if (!await 브라우저확인(t)) return;
  const { 코드, j } = 돌리기(t, '정상');
  assert.deepEqual(j.결함, [], JSON.stringify(j.결함, null, 1));
  assert.equal(코드, 0);
  assert.deepEqual(j.폭, [390, 1440]);
  for (const f of j.흐름) {
    assert.ok(f.누름.length >= 4, `${f.폭}: 누름 ${f.누름.length}`);
    assert.ok(f.누름.every((x) => x.반응));
    const 까닭 = f.제외.map((x) => x.까닭).join(' | ');
    assert.match(까닭, /다른 출처/);
    assert.match(까닭, /mailto/);
    assert.match(까닭, /위험 낱말/);
    assert.match(까닭, /이미 고른 탭/);
  }
});

test('브라우저 2: 윗선 10px 어긋남 · 간격 편차 · 모서리 반경 불일치를 각각 잡는다(끝 코드 1)', { timeout: 180_000 }, async (t) => {
  if (!await 브라우저확인(t)) return;
  const { 코드, j } = 돌리기(t, '줄맞춤', ['--모드', '마감', '--폭', '1440']);
  assert.equal(코드, 1);
  const 윗선 = j.결함.find((x) => x.종류 === '윗선');
  assert.ok(윗선, JSON.stringify(j.결함));
  assert.equal(윗선.값.어긋남, 10);
  assert.match(윗선.글, /#c2/);
  const 간격 = j.결함.find((x) => x.종류 === '간격');
  assert.deepEqual(간격.값.간격들, [16, 28]);
  const 모서리 = j.결함.find((x) => x.종류 === '모서리');
  assert.deepEqual(모서리.요소, ['#c2']);
  assert.equal(모서리.값.대부분, 16);
  assert.deepEqual([...new Set(j.결함.map((x) => x.종류))].sort(), ['간격', '모서리', '윗선']);
});

test('브라우저 3: 무반응 단추 · 콘솔 오류 · 덜 만든 TODO 글을 잡고, 비활성 단추와 반응하는 단추는 걸지 않는다', { timeout: 180_000 }, async (t) => {
  if (!await 브라우저확인(t)) return;
  const { 코드, j } = 돌리기(t, '무반응', ['--폭', '390']);
  assert.equal(코드, 1);
  const 무반응 = j.결함.filter((x) => x.종류 === '무반응');
  assert.deepEqual(무반응.map((x) => x.요소[0]), ['#save']);
  assert.ok(j.결함.some((x) => x.종류 === '콘솔' && /설정을 못 불러왔다/.test(x.글)));
  assert.ok(j.결함.some((x) => x.종류 === '미완성' && /TODO/.test(x.글)));
  const 흐름 = j.흐름[0];
  assert.ok(흐름.누름.some((x) => x.sel === '#ok' && x.반응 && x.바뀐것.includes('아리아')));
  assert.ok(흐름.제외.some((x) => x.sel === '#off' && x.까닭 === '비활성'));
});

test('브라우저 4: 탭을 바꾼 직후 80ms 동안 두 글 상자가 겹치는 것을 연속 스냅샷(50ms)으로 잡는다 — 가만히 있을 때는 겹치지 않는다', { timeout: 180_000 }, async (t) => {
  if (!await 브라우저확인(t)) return;
  const { 코드, j, d } = 돌리기(t, '순간겹침', ['--폭', '390', '--캡처폴더', path.join(os.tmpdir(), `마감캡처-${process.pid}`)]);
  t.after(() => fs.rmSync(path.join(os.tmpdir(), `마감캡처-${process.pid}`), { recursive: true, force: true }));
  void d;
  assert.equal(코드, 1);
  const 겹침 = j.결함.filter((x) => x.종류 === '겹침');
  assert.equal(겹침.length, 1, JSON.stringify(j.결함, null, 1));
  assert.deepEqual([...겹침[0].요소].sort(), ['#p1', '#p2']);
  assert.ok(겹침[0].값.ms <= 150, `겹친 시점 ${겹침[0].값.ms}ms`);
  assert.match(겹침[0].글, /심화/);
  assert.ok(Array.isArray(겹침[0].캡처) && 겹침[0].캡처.length >= 1, '걸린 누름의 연속 캡처를 남긴다');
  assert.deepEqual(j.결함.filter((x) => x.종류 !== '겹침'), []);
});
