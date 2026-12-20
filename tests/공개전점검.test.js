/* 공개 전 점검(tools/lib/공개전점검.js) — synk.im 공개 후보의 바뀐 HTML 쪽을 로컬에서 띄워 axe 치명 · 잡히지 않은 오류를 재고,
 * 앞 공개본에 없던 것만 막는다. 크롬 없이 도는 시험은 측정 자리에 「쪽 글의 표시를 읽는 가짜 측정」을 끼워, 정적 서버가 후보 · 공개본
 * 바이트를 제대로 내주는지까지 본다. 실제 크롬 시험은 크롬이 없으면 건너뛴다. 공개 도구와 이어 붙인 시험은 tests/공개_공개전점검.test.js에 있다. */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..');
const 점검 = require(path.join(REPO, 'tools', 'lib', '공개전점검.js'));

Object.assign(process.env, { NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' });

const 글 = (s) => Buffer.from(s, 'utf8');
const 쪽 = (몸 = '') => 글(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>t</title></head><body><main><h1>쪽</h1>${몸}</main></body></html>`);
const 판읽개 = (판) => async (p) => (판.has(p) ? 판.get(p) : null);

/**
 * 가짜 측정: 받은 쪽 글의 표시를 읽어 측정 결과를 만든다 — <!--치명:규칙:선택자--> · <!--심각:규칙:선택자--> · <!--오류:말--> ·
 * <!--콘솔:말--> · <!--멈춤-->. 한 주소에서 n번째 잴 때만 나는 오류는 <!--오류2:말-->(두 번째부터). 부른 일은 .부름에 남는다.
 */
function 가짜측정() {
  const 부름 = [];
  const 횟수 = new Map();
  const 재기 = async (일) => {
    부름.push(`${일.판} ${일.쪽.주소}${일.다시 ? ' 다시' : ''}`);
    const n = (횟수.get(일.주소) || 0) + 1;
    횟수.set(일.주소, n);
    const res = await fetch(일.주소);
    const html = await res.text();
    const 표 = [...html.matchAll(/<!--(치명|심각|오류2?|콘솔|멈춤1?):?([^>]*?)-->/g)].map((m) => [m[1], m[2]]);
    // 멈춤 = 늘 못 잼, 멈춤1 = 그 주소의 첫 잼만 못 잼(가끔 멈추는 판)
    if (표.some(([k]) => k === '멈춤' || (k === '멈춤1' && n === 1))) return { 주소: 일.주소, 문제: '150초 안에 재기를 마치지 못했다', 오류: [], 콘솔: [], axe: {} };
    const 위반 = (무게) => {
      const 규칙 = new Map();
      for (const [k, v] of 표) {
        if (k !== 무게) continue;
        const [id, 대상] = v.split(':');
        if (!규칙.has(id)) 규칙.set(id, { id, impact: 무게 === '치명' ? 'critical' : 'serious', help: id, n: 0, 곳: [] });
        const r = 규칙.get(id);
        r.곳.push({ 대상, html: `<div class="${대상}">` });
        r.n = r.곳.length;
      }
      return [...규칙.values()];
    };
    const 어긴것 = [...위반('치명'), ...위반('심각')];
    const 오류 = 표.filter(([k]) => k === '오류' || (k === '오류2' && n >= 2)).map(([, v]) => ({ 말: v, 곳: '', 열쇠: 점검.열쇠로(v), 수: 1 }));
    const 콘솔 = 표.filter(([k]) => k === '콘솔').map(([, v]) => ({ 말: v, 곳: '', 열쇠: 점검.열쇠로(v), 수: 1, 종류: 'console.error' }));
    return { 주소: 일.주소, 상태: res.status, 실림: true, 오류, 콘솔, axe: { 좁은: { 어긴것 }, 넓은: { 어긴것 } }, 문제: null };
  };
  재기.부름 = 부름;
  return 재기;
}

/** 항목(공개 도구 후보 꼴) — 버퍼 null이면 지움 */
const 항 = (경로, 종류, 버퍼) => ({ 경로, 종류, 버퍼 });

// ── 고르기 ─────────────────────────────────────────────────────────────────

test('쪽 고르기: 바뀐 · 새 · ?v= 갱신 HTML만, 지움 · 점 · 밑줄 경로는 빼고, Jekyll 머리말 쪽은 「재지 않음」으로 · 바뀐 스크립트는 가까운 위 쪽', () => {
  const 있는 = new Set(['index.html', 'world/index.html', 'world/game/index.html', 'lab/index.html']);
  const r = 점검.쪽고르기([
    항('lab/index.html', '바꿈', 쪽()),
    항('world/new/index.html', '새', 쪽()),
    항('en/page.html', '토큰', 쪽()),
    항('old/index.html', '지움', null),
    항('.github/desktop-preview/index.html', '바꿈', 쪽()),
    항('_drafts/a.html', '새', 쪽()),
    항('notes/front.html', '바꿈', 글('---\ntitle: x\n---\n<p>x</p>')),
    항('world/game/js/scene.js', '바꿈', 글('1')),     // → world/game/index.html
    항('world/data/tips.json', '바꿈', 글('{}')),      // → world/index.html (world/data/index.html 없음)
    항('lab/lab.css', '바꿈', 글('a{}')),              // lab/index.html이 이미 골라져 더하지 않는다
    항('assets/site.css', '바꿈', 글('b{}')),          // → 뿌리 index.html
    항('world/game/cover.webp', '바꿈', Buffer.from([1, 0, 2])), // 그림은 가까운 쪽을 부르지 않는다
  ], { 후보있나: (p) => 있는.has(p) });
  assert.deepEqual(r.쪽들.map((x) => [x.경로, x.주소, x.까닭, x.새쪽]), [
    ['lab/index.html', '/lab/', '바꿈', false],
    ['world/new/index.html', '/world/new/', '새', true],
    ['en/page.html', '/en/page.html', '토큰', false],
    ['world/game/index.html', '/world/game/', '가까운 쪽', false],
    ['world/index.html', '/world/', '가까운 쪽', false],
    ['index.html', '/', '가까운 쪽', false],
  ]);
  assert.equal(r.쪽들.find((x) => x.경로 === 'world/game/index.html').부른, 'world/game/js/scene.js');
  assert.deepEqual(r.빠짐.map((x) => x.경로), ['notes/front.html']);
  assert.match(r.빠짐[0].이유, /Jekyll 머리말/);
  // 가까운 쪽 한도
  const 많이 = 점검.쪽고르기(Array.from({ length: 4 }, (_, i) => 항(`g${i}/a.js`, '바꿈', 글('1'))), { 후보있나: (p) => /^g\d\/index\.html$/.test(p), 한도: 2 });
  assert.equal(많이.쪽들.length, 2);
  assert.equal(많이.빠짐.length, 2);
  assert.match(많이.빠짐[0].이유, /한도\(2개\)/);
  assert.equal(점검.주소로('index.html'), '/');
  assert.equal(점검.주소로('a b/index.html'), '/a%20b/');
});

// ── 정적 서버 ───────────────────────────────────────────────────────────────

test('정적 서버: 공개 주소처럼 내준다 — 폴더 길 · /a → /a/ · a.html · 점 · 밑줄 경로 404(404.html) · 종류 · Range · 못 실은 파일', async (t) => {
  const 판 = new Map([
    ['index.html', 쪽('홈')], ['a/index.html', 쪽('a')], ['b.html', 쪽('b')], ['m/app.mjs', 글('export const x = 1;')],
    ['404.html', 쪽('없는 쪽')], ['.well-known/x.json', 글('{}')], ['_x/y.html', 쪽('y')], ['v.mp4', Buffer.from('0123456789')],
  ]);
  const 서버 = await 점검.정적서버(async (p) => (p === 'big.mp4' ? { 못실음: '사본에 없는 큰 영상 · 소리' } : 판.get(p) || null));
  t.after(() => 서버.닫기());
  const 받기 = (p, 머리 = {}) => fetch(`${서버.주소}${p}`, { redirect: 'manual', headers: 머리 });
  let r = await 받기('/');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /홈/);
  assert.match(r.headers.get('content-type'), /^text\/html/);
  r = await 받기('/a');
  assert.equal(r.status, 301);
  assert.equal(r.headers.get('location'), '/a/');
  assert.match(await (await 받기('/a/')).text(), /<h1>쪽<\/h1>a/);
  assert.match(await (await 받기('/b')).text(), /<h1>쪽<\/h1>b/, '/b → b.html');
  r = await 받기('/m/app.mjs?v=abc');
  assert.equal(r.headers.get('content-type'), 'text/javascript; charset=utf-8', '모듈 스크립트는 자바스크립트 종류여야 실린다');
  r = await 받기('/_x/y.html');
  assert.equal(r.status, 404);
  assert.match(await r.text(), /없는 쪽/, '404는 404.html');
  assert.equal((await 받기('/.well-known/x.json')).status, 200);
  r = await 받기('/v.mp4', { range: 'bytes=2-4' });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('content-range'), 'bytes 2-4/10');
  assert.equal(await r.text(), '234');
  assert.equal((await 받기('/v.mp4', { range: 'bytes=-3' }).then((x) => x.text())), '789');
  assert.equal((await 받기('/big.mp4')).status, 404);
  assert.deepEqual(서버.요청.find((x) => x.경로 === 'big.mp4'), { 경로: 'big.mp4', 상태: 404, 못실음: '사본에 없는 큰 영상 · 소리' });
  assert.ok(서버.요청.some((x) => x.경로 === 'm/app.mjs' && x.상태 === 200), '쿼리를 뺀 공개 경로로 적는다');
});

// ── 견주기 ─────────────────────────────────────────────────────────────────

test('axe 견주기: 같은 규칙 · 같은 선택자(없으면 같은 HTML 조각 — ?v=는 뺌)는 있던 것, 나머지만 새것 · 앞 판이 없으면 모두 새것', () => {
  const 공개 = { 어긴것: [
    { id: 'image-alt', impact: 'critical', n: 2, 곳: [{ 대상: '#a', html: '<img id="a">' }, { 대상: '.card:nth-child(2) > img', html: '<img src="x.webp?v=111">' }] },
    { id: 'color-contrast', impact: 'serious', n: 1, 곳: [{ 대상: '.dim', html: '<p class="dim">' }] },
  ] };
  const 후보 = { 어긴것: [
    { id: 'image-alt', impact: 'critical', n: 3, 곳: [{ 대상: '#a', html: '<img id="a">' }, { 대상: '.card:nth-child(3) > img', html: '<img src="x.webp?v=222">' }, { 대상: '#new', html: '<img id="new">' }] },
    { id: 'aria-required-children', impact: 'critical', n: 1, 곳: [{ 대상: '.entry', html: '<div role="listbox">' }] },
    { id: 'color-contrast', impact: 'serious', n: 1, 곳: [{ 대상: '.dim', html: '<p class="dim">' }] },
  ] };
  const r = Object.fromEntries(점검.axe견주기(후보, 공개).map((x) => [x.id, x]));
  assert.deepEqual(r['image-alt'].새곳.map((x) => x.대상), ['#new'], '선택자가 바뀐 그림도 HTML 조각(토큰 뺌)이 같으면 있던 것');
  assert.equal(r['image-alt'].있던곳, 2);
  assert.deepEqual(r['aria-required-children'].새곳.map((x) => x.대상), ['.entry']);
  assert.equal(r['color-contrast'].새곳.length, 0);
  assert.equal(r['image-alt'].견줌, true);
  const 새쪽 = 점검.axe견주기(후보, null);
  assert.equal(새쪽.every((x) => !x.견줌 && x.새곳.length === x.모두), true);
  // 공개본 axe가 못 돌았으면({오류}) 견주지 못한다 — 모두 새것
  assert.equal(점검.axe견주기(후보, { 오류: 'axe 가 못 돌았다' }).find((x) => x.id === 'image-alt').새곳.length, 3);
});

test('오류 열쇠: 로컬 주소 · 포트 · ?v= · 줄:칸을 빼고 첫 줄로 견준다 — 앞 공개본에 있던 열쇠는 있던 것', () => {
  const a = 점검.열쇠로("TypeError: Cannot read properties of null (reading 'x')\n    at f (http://127.0.0.1:51234/g/app.js?v=abc:12:5)");
  const b = 점검.열쇠로("TypeError: Cannot read properties of null (reading 'x')\n    at f (http://127.0.0.1:60001/g/app.js?v=def:13:9)");
  assert.equal(a, b);
  assert.equal(점검.열쇠로('Failed to load resource http://127.0.0.1:5000/a.js?v=1:3'), 'Failed to load resource /a.js');
  const 앞 = [{ 열쇠: a }];
  const r = 점검.오류견주기([{ 열쇠: b, 말: 'x' }, { 열쇠: '새 오류', 말: 'y' }], 앞);
  assert.deepEqual(r.새.map((x) => x.말), ['y']);
  assert.deepEqual(r.있던.map((x) => x.말), ['x']);
  assert.equal(점검.오류견주기([{ 열쇠: a }], null).새.length, 1, '앞 판이 없으면(새 쪽) 모두 새것');
});

// ── 판정 ───────────────────────────────────────────────────────────────────

const 잰것 = ({ 오류 = [], 콘솔 = [], 치명 = [], 심각 = [], 문제 = null } = {}) => {
  const 어긴것 = [
    ...[...new Set(치명.map((x) => x[0]))].map((id) => ({ id, impact: 'critical', n: 치명.filter((x) => x[0] === id).length, 곳: 치명.filter((x) => x[0] === id).map((x) => ({ 대상: x[1], html: '' })) })),
    ...[...new Set(심각.map((x) => x[0]))].map((id) => ({ id, impact: 'serious', n: 심각.filter((x) => x[0] === id).length, 곳: 심각.filter((x) => x[0] === id).map((x) => ({ 대상: x[1], html: '' })) })),
  ];
  return { 실림: true, 문제, 오류: 오류.map((m) => ({ 말: m, 곳: '', 열쇠: 점검.열쇠로(m), 수: 1 })), 콘솔: 콘솔.map((m) => ({ 말: m, 곳: '', 열쇠: 점검.열쇠로(m), 수: 1 })),
    axe: 문제 ? {} : { 좁은: { 어긴것 }, 넓은: { 어긴것 } } };
};
const 쪽정보 = (경로, 새쪽 = false) => ({ 경로, 주소: 점검.주소로(경로), 까닭: 새쪽 ? '새' : '바꿈', 새쪽 });

test('판정: 앞 공개본에 없던 치명 위반 · 잡히지 않은 오류만 걸림 — 있던 것 · 심각 이하 · console.error는 알림', () => {
  const r = 점검.판정([
    { 쪽: 쪽정보('g/index.html'),
      후보: 잰것({ 오류: ['TypeError: 새 오류', 'Error: 있던 오류'], 콘솔: ['콘솔 하나'], 치명: [['aria-required-children', '.entry'], ['image-alt', '#old']], 심각: [['color-contrast', '.dim']] }),
      공개본: 잰것({ 오류: ['Error: 있던 오류'], 치명: [['image-alt', '#old']] }) },
    { 쪽: 쪽정보('ok/index.html'), 후보: 잰것({ 치명: [['image-alt', '#keep']] }), 공개본: 잰것({ 치명: [['image-alt', '#keep']] }) },
  ]);
  const 걸림 = r.걸림.map((x) => `${x.경로} ${x.이유}`);
  assert.equal(r.걸림.length, 2, 걸림.join('\n'));
  assert.ok(r.걸림.every((x) => x.검사 === '공개 전 점검' && x.경로 === 'g/index.html'));
  assert.match(걸림[0], /잡히지 않은 오류 1가지\(앞 공개본의 같은 쪽에는 없던 것\): TypeError: 새 오류/);
  assert.match(걸림[1], /axe 치명 위반\(앞 공개본에 없던 자리\): aria-required-children 새 1곳/);
  assert.doesNotMatch(걸림.join('\n'), /image-alt/, '공개본에도 같은 자리에 있던 치명 위반은 막지 않는다');
  const 알림 = r.알림.map((x) => `${x.경로} ${x.이유}`).join('\n');
  assert.match(알림, /g\/index\.html 잡히지 않은 오류 1가지는 앞 공개본에서도 같게 나 막지 않았다/);
  assert.match(알림, /g\/index\.html axe 치명 위반 image-alt 1곳은 앞 공개본에도/);
  assert.match(알림, /g\/index\.html axe 새 위반\(막지 않음\): 심각 color-contrast 새 1곳/);
  assert.match(알림, /g\/index\.html console\.error · 브라우저 오류 1가지\(앞 공개본에 없던 것\)\(막지 않음\): 콘솔 하나/);
  assert.match(알림, /ok\/index\.html axe 치명 위반 image-alt 1곳은/);
  assert.deepEqual(r.쪽.find((x) => x.경로 === 'g/index.html').axe, { 치명: 2, 새치명: 1, 그밖새: 1 });
});

test('판정: 새 쪽은 모두 새것 · 후보를 못 쟀는데 공개본은 쟀으면 걸림 · 둘 다 못 쟀으면 알림 · 공개본만 못 쟀으면 견주지 못했다고 알리고 모두 새것', () => {
  const r = 점검.판정([
    { 쪽: 쪽정보('new/index.html', true), 후보: 잰것({ 치명: [['button-name', '#go']], 오류: ['Error: 새 쪽 오류'] }), 공개본: null },
    { 쪽: 쪽정보('hang/index.html'), 후보: 잰것({ 문제: '150초 안에 재기를 마치지 못했다' }), 공개본: 잰것() },
    { 쪽: 쪽정보('both/index.html'), 후보: 잰것({ 문제: '쪽이 무너졌다' }), 공개본: 잰것({ 문제: '쪽이 무너졌다' }) },
    { 쪽: 쪽정보('newhang/index.html', true), 후보: 잰것({ 문제: '열지 못했다: net::ERR_ABORTED' }), 공개본: null },
    { 쪽: 쪽정보('pubfail/index.html'), 후보: 잰것({ 치명: [['image-alt', '#x']] }), 공개본: 잰것({ 문제: '열지 못했다' }) },
  ]);
  const 걸린쪽 = r.걸림.map((x) => x.경로);
  assert.deepEqual([...new Set(걸린쪽)], ['new/index.html', 'hang/index.html', 'newhang/index.html', 'pubfail/index.html']);
  assert.match(r.걸림.find((x) => x.경로 === 'new/index.html' && /오류/.test(x.이유)).이유, /\(새 쪽\)/);
  assert.match(r.걸림.find((x) => x.경로 === 'hang/index.html').이유, /후보 쪽을 재지 못했다 — 150초.*공개본의 같은 쪽은 쟀다/);
  assert.match(r.걸림.find((x) => x.경로 === 'newhang/index.html').이유, /새 쪽을 재지 못했다.*--공개전점검건너뜀/);
  assert.ok(r.알림.some((x) => x.경로 === 'both/index.html' && /못 잼 — 후보 · 공개본 모두/.test(x.이유)));
  assert.ok(r.알림.some((x) => x.경로 === 'pubfail/index.html' && /앞 공개본을 재지 못해/.test(x.이유)));
});

// ── 입구(점검하기) ─────────────────────────────────────────────────────────

test('점검하기: 후보 · 공개본을 각자 서버로 띄워 잰다 — 바뀐 쪽만 막고, 새 쪽은 공개본을 안 재며, 막힌 쪽은 공개본을 한 번 더 잰다', async () => {
  const 공개 = new Map([
    ['index.html', 쪽('홈')],
    ['g/index.html', 쪽('<!--치명:image-alt:#old--><!--오류:Error: 있던 오류-->')],
    ['flaky/index.html', 쪽('<!--오류2:Error: 가끔 나는 오류-->')],
  ]);
  const 후보 = new Map(공개);
  후보.set('g/index.html', 쪽('<!--치명:image-alt:#old--><!--오류:Error: 있던 오류--><!--치명:aria-required-children:.entry--><!--콘솔:새 콘솔-->'));
  후보.set('flaky/index.html', 쪽('<p>바뀜</p><!--오류:Error: 가끔 나는 오류-->'));
  후보.set('n/index.html', 쪽('<!--심각:color-contrast:.dim-->'));
  const 항목들 = ['g/index.html', 'flaky/index.html', 'n/index.html'].map((p) => 항(p, 공개.has(p) ? '바꿈' : '새', 후보.get(p)));
  const 재기 = 가짜측정();
  const r = await 점검.점검하기({ 항목들, 후보읽기: 판읽개(후보), 공개읽기: 판읽개(공개), 후보있나: (p) => 후보.has(p), 재기 });
  assert.equal(r.결과, '걸림');
  assert.deepEqual(r.걸림.map((x) => x.경로), ['g/index.html'], JSON.stringify(r.걸림));
  assert.match(r.걸림[0].이유, /aria-required-children 새 1곳/);
  assert.ok(!r.걸림.some((x) => /있던 오류|image-alt/.test(x.이유)), '공개본에도 있던 오류 · 위반은 막지 않는다');
  assert.ok(!r.걸림.some((x) => x.경로 === 'flaky/index.html'), '공개본을 한 번 더 재면 나오는 오류는 이번 공개가 만든 것이 아니다');
  assert.ok(r.알림.some((x) => x.경로 === 'n/index.html' && /심각 color-contrast/.test(x.이유)), '심각 이하는 알림만');
  assert.deepEqual(재기.부름.sort(), ['공개본 /flaky/', '공개본 /flaky/ 다시', '공개본 /g/', '공개본 /g/ 다시', '후보 /flaky/', '후보 /g/', '후보 /n/'].sort(),
    '새 쪽(/n/)은 공개본을 재지 않는다 · 막힌 두 쪽만 공개본을 한 번 더');
  assert.deepEqual(r.쪽.map((x) => x.주소), ['/g/', '/flaky/', '/n/']);
  const 줄 = 점검.점검글(r).join('\n');
  assert.match(줄, /공개 전 점검 — 걸림 · 쪽 3개\(새 1\)/);
  assert.match(줄, /--공개전점검건너뜀 "<까닭>"/);
});

test('점검하기: 앞 공개본 첫 잼이 못 잼이면 한 번 더 재서 견준다 — 공개본에도 있던 오류로 막지 않는다', async () => {
  const 공개 = new Map([['p/index.html', 쪽('<!--멈춤1--><!--오류:Error: 있던 오류-->')]]);
  const 후보 = new Map([['p/index.html', 쪽('<p>바뀜</p><!--오류:Error: 있던 오류-->')]]);
  const 재기 = 가짜측정();
  const r = await 점검.점검하기({ 항목들: [항('p/index.html', '바꿈', 후보.get('p/index.html'))], 후보읽기: 판읽개(후보), 공개읽기: 판읽개(공개), 후보있나: (p) => 후보.has(p), 재기 });
  assert.deepEqual(재기.부름.sort(), ['공개본 /p/', '공개본 /p/ 다시', '후보 /p/'].sort());
  assert.equal(r.결과, '통과', JSON.stringify(r.걸림));
  assert.ok(r.알림.some((x) => /앞 공개본에서도 같게 나 막지 않았다/.test(x.이유)));
});

test('점검하기: 후보가 시간을 넘겨 못 잼이면 풀이 끝난 뒤 혼자 한 번 더 잰다 — 다른 창이 브라우저를 붙잡아 못 잰 쪽은 지나가고, 혼자도 멈추는 쪽 · 무너진 쪽은 걸린다', async () => {
  // 11-12 실측의 꼴: 앞 공개본 /en/path/를 재는 동안 브라우저가 약 100초 멈춰, 그동안 시작한 /lab/ 후보가 「createBrowserContext 30초」로 못 잼
  const 공개 = new Map([
    ['slow/index.html', 쪽('<p>옛 판</p>')], ['lab/index.html', 쪽('<p>앞</p>')],
    ['hang/index.html', 쪽('<p>앞</p>')], ['crash/index.html', 쪽('<p>앞</p>')], ['partial/index.html', 쪽('<p>앞</p>')],
  ]);
  const 후보 = new Map([
    ['slow/index.html', 쪽('<p>새 판</p>')], ['lab/index.html', 쪽('<p>뒤</p>')],
    ['hang/index.html', 쪽('<p>뒤</p>')], ['crash/index.html', 쪽('<p>뒤</p>')], ['partial/index.html', 쪽('<p>뒤</p>')],
  ]);
  const 부름 = [];
  let 함께 = 0, 가장많이 = { 다시: 0 };
  const 재기 = async (일) => {
    부름.push(`${일.판} ${일.쪽.주소}${일.다시 ? ' 다시' : ''}`);
    함께++;
    if (일.다시 && 일.판 === '후보') 가장많이.다시 = Math.max(가장많이.다시, 함께);
    await new Promise((r) => setTimeout(r, 5));
    함께--;
    const 빈 = { 주소: 일.주소, 실림: true, 오류: [], 콘솔: [], axe: { 좁은: { 어긴것: [] }, 넓은: { 어긴것: [] } }, 문제: null };
    // 붙잡은 창(옛 공개본) · 그동안 시작해 시간을 넘긴 후보(첫 잼만) · 혼자도 멈추는 후보 · 무너지는 후보 ·
    // 첫 잼이 오류 · 치명 위반을 모은 뒤 넓은 폭에서 시간을 넘긴 후보(다시 재면 깨끗 — 첫 잼의 결함을 지우면 안 된다, GPT GA1)
    if (일.쪽.주소 === '/partial/' && 일.판 === '후보' && !일.다시) {
      const 오류 = [{ 말: 'TypeError: 첫 잼에만 난 오류', 곳: '', 열쇠: 점검.열쇠로('TypeError: 첫 잼에만 난 오류'), 수: 1 }];
      const 치명 = { id: 'aria-required-children', impact: 'critical', help: 'x', n: 1, 곳: [{ 대상: '.entry', html: '<div class="entry">' }] };
      return { ...빈, 오류, axe: { 좁은: { 어긴것: [치명] } }, 문제: 'Emulation.setDeviceMetricsOverride가 30초 안에 답하지 않았다' };
    }
    if (일.쪽.주소 === '/slow/' && 일.판 === '공개본') return { ...빈, 문제: 'Emulation.setDeviceMetricsOverride가 30초 안에 답하지 않았다' };
    if (일.쪽.주소 === '/lab/' && 일.판 === '후보' && !일.다시) return { ...빈, 문제: 'Target.createBrowserContext가 30초 안에 답하지 않았다' };
    if (일.쪽.주소 === '/hang/' && 일.판 === '후보') return { ...빈, 문제: '150초 안에 재기를 마치지 못했다' };
    if (일.쪽.주소 === '/crash/' && 일.판 === '후보') return { ...빈, 문제: '쪽이 무너졌다(렌더러 멈춤)' };
    return 빈;
  };
  const 알림말 = [];
  const 항목들 = [...후보.keys()].map((p) => 항(p, '바꿈', 후보.get(p)));
  const r = await 점검.점검하기({ 항목들, 후보읽기: 판읽개(후보), 공개읽기: 판읽개(공개), 후보있나: (p) => 후보.has(p), 재기, 알리기: (m) => 알림말.push(m), 동시: 3 });
  assert.ok(부름.includes('후보 /lab/ 다시') && 부름.includes('후보 /hang/ 다시') && 부름.includes('후보 /partial/ 다시'), '시간 넘김 후보만 한 번 더');
  assert.ok(!부름.includes('후보 /crash/ 다시') && !부름.includes('후보 /slow/ 다시'), '무너진 쪽 · 잰 쪽은 다시 재지 않는다');
  const 첫다시 = 부름.findIndex((x) => / 다시$/.test(x));
  assert.ok(부름.slice(첫다시).every((x) => / 다시$/.test(x)) && 부름.slice(0, 첫다시).length === 10, `다시 재기는 풀이(10번)가 끝난 뒤: ${부름.join(', ')}`);
  assert.equal(가장많이.다시, 1, '후보를 다시 잴 때는 혼자(막힌 쪽 공개본 다시 재기는 그 뒤 따로)');
  const 걸린쪽 = [...new Set(r.걸림.map((x) => x.경로))].sort();
  assert.deepEqual(걸린쪽, ['crash/index.html', 'hang/index.html', 'partial/index.html'], JSON.stringify(r.걸림));
  const 첫결함 = r.걸림.filter((x) => x.경로 === 'partial/index.html').map((x) => x.이유).join('\n');
  assert.match(첫결함, /TypeError: 첫 잼에만 난 오류/, '다시 잰 결과가 깨끗해도 첫 잼이 모은 오류는 남는다');
  assert.match(첫결함, /aria-required-children 새 1곳/, '첫 잼이 모은 좁은 폭 치명 위반도 남는다');
  assert.match(r.걸림.find((x) => x.경로 === 'hang/index.html').이유, /150초 안에 재기를 마치지 못했다 \(혼자 한 번 더 재도 · 첫 잼: 150초/);
  assert.ok(!r.걸림.some((x) => x.경로 === 'lab/index.html'), '다른 창 탓에 못 잰 후보는 다시 재 통과');
  assert.ok(r.쪽.find((x) => x.주소 === '/lab/') && !r.쪽.find((x) => x.주소 === '/lab/').문제);
  assert.ok(알림말.some((m) => /시간을 넘겨 못 잰 후보 쪽 3개를 하나씩 한 번 더 잰다/.test(m)), 알림말.join('\n'));
  assert.ok(r.알림.some((x) => x.경로 === 'slow/index.html' && /앞 공개본을 재지 못해/.test(x.이유)), '공개본만 못 잰 쪽은 그대로 알림');
});

test('점검하기: 건너뜀이면 재지 않고 알림 · 크롬을 못 띄우면 「못 잼」 알림으로 막지 않음 · 바뀐 HTML이 없으면 볼 쪽 없음', async () => {
  const 판 = new Map([['a/index.html', 쪽('<!--치명:button-name:#go-->')]]);
  const 항목들 = [항('a/index.html', '새', 판.get('a/index.html'))];
  const 공통 = { 항목들, 후보읽기: 판읽개(판), 공개읽기: 판읽개(new Map()), 후보있나: (p) => 판.has(p) };
  const 재기 = 가짜측정();
  const 넘김 = await 점검.점검하기({ ...공통, 재기, 건너뜀: '화면 검수에서 본 의도한 단추' });
  assert.equal(넘김.결과, '건너뜀');
  assert.equal(넘김.까닭, '화면 검수에서 본 의도한 단추');
  assert.deepEqual(넘김.걸림, []);
  assert.match(넘김.알림[0].이유, /건너뜀 — 화면 검수에서 본 의도한 단추 \(쪽 1개 \/a\/를 재지 않았다/);
  assert.equal(재기.부름.length, 0, '건너뛰면 재지 않는다');
  const 못 = await 점검.점검하기({ ...공통, 브라우저열기: async () => { throw new Error('크롬을 못 찾았다 (SYNK_CHROME 으로 경로를 줄 수 있다)'); } });
  assert.equal(못.결과, '못 잼', JSON.stringify(못));
  assert.equal(못.브라우저못엶, true, JSON.stringify(못));
  assert.deepEqual(못.걸림, [], '크롬이 없는 PC는 막지 않는다');
  assert.match(못.알림[0].이유, /못 잼 — 크롬을 못 찾았다.*막지 않았다/);
  assert.match(점검.점검글(못).join('\n'), /공개 전 점검 — 못 잼: 크롬을 못 찾았다/);
  const 없음 = await 점검.점검하기({ ...공통, 항목들: [항('a/app.css', '바꿈', 글('a{}'))], 후보있나: () => false, 재기 });
  assert.equal(없음.결과, '볼 쪽 없음');
  assert.match(점검.점검글(없음)[0], /바뀐 HTML 쪽이 없어/);
  // 측정이 던져도 그 쪽의 「문제」로 받는다(새 쪽이면 걸림)
  const 던짐 = await 점검.점검하기({ ...공통, 재기: async () => { throw new Error('조종 통로가 닫혔다'); } });
  assert.equal(던짐.결과, '걸림');
  assert.match(던짐.걸림[0].이유, /새 쪽을 재지 못했다 — 조종 통로가 닫혔다/);
});

test('점검하기: 잰 쪽이 안 부른 바뀐 스크립트는 「못 봤다」 알림으로 분모를 밝힌다', async () => {
  const 판 = new Map([
    ['p/index.html', 쪽('<script src="used.js"></script>')], ['p/used.js', 글('1')], ['p/lazy.js', 글('2')],
  ]);
  const 항목들 = [항('p/index.html', '새', 판.get('p/index.html')), 항('p/used.js', '새', 판.get('p/used.js')), 항('p/lazy.js', '새', 판.get('p/lazy.js'))];
  // 가짜 측정이 쪽과 스크립트 하나를 받아 간다(브라우저가 부르는 꼴)
  const 재기 = async (일) => { await fetch(일.주소); await fetch(new URL('used.js', 일.주소)); return { 주소: 일.주소, 실림: true, 오류: [], 콘솔: [], axe: { 좁은: { 어긴것: [] }, 넓은: { 어긴것: [] } }, 문제: null }; };
  const r = await 점검.점검하기({ 항목들, 후보읽기: 판읽개(판), 공개읽기: 판읽개(new Map()), 후보있나: (p) => 판.has(p), 재기 });
  assert.equal(r.결과, '통과');
  const 못봄 = r.알림.find((x) => /잰 쪽이 처음 3초/.test(x.이유));
  assert.ok(못봄, JSON.stringify(r.알림));
  assert.match(못봄.이유, /1개는.*p\/lazy\.js/);
  assert.doesNotMatch(못봄.이유, /used\.js/);
});

test('메시지덧: 건너뛴 까닭을 커밋 메시지 끝 한 줄로', () => {
  assert.equal(점검.메시지덧('제목\n\n본문\n', '의도한 listbox'), '제목\n\n본문\n\n공개 전 점검 건너뜀: 의도한 listbox');
  assert.equal(점검.메시지덧('제목\n', null), '제목');
});

// ── 실제 크롬 ───────────────────────────────────────────────────────────────

const 크롬있음 = (() => { try { require(path.join(REPO, 'tools', 'lib', '크롬조종.js')).크롬찾기(); return true; } catch (_) { return false; } })();

test('실제 크롬: listbox 안 단추(aria-required-children)와 크기 바꿈 처리기 오류를 공개 전에 막고, 앞 공개본에도 있던 위반은 알림만', { skip: 크롬있음 ? false : '크롬 없음(SYNK_CHROME으로 경로를 줄 수 있다)' }, async () => {
  const 쪽글 = (몸) => 글(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>t</title></head><body><main><h1>쪽</h1>${몸}</main></body></html>`);
  const 공개 = new Map([
    ['g/index.html', 쪽글('<div role="listbox" aria-label="고르기"><div role="option" aria-selected="false">하나</div></div><img src="a.png" id="old"><script src="app.js"></script>')],
    ['g/app.js', 글("window.addEventListener('resize', () => { document.getElementById('box'); });")],
  ]);
  const 후보 = new Map(공개);
  후보.set('g/index.html', 쪽글('<div role="listbox" aria-label="고르기"><button>하나</button></div><img src="a.png" id="old"><script src="app.js"></script>'));
  후보.set('g/app.js', 글("window.addEventListener('resize', () => { document.getElementById('gone').getBoundingClientRect(); });"));
  후보.set('n/index.html', 쪽글('<p>새 쪽</p><script>console.error("새 쪽의 콘솔 오류")</script>'));
  const 항목들 = [항('g/index.html', '바꿈', 후보.get('g/index.html')), 항('g/app.js', '바꿈', 후보.get('g/app.js')), 항('n/index.html', '새', 후보.get('n/index.html'))];
  const r = await 점검.점검하기({ 항목들, 후보읽기: 판읽개(후보), 공개읽기: 판읽개(공개), 후보있나: (p) => 후보.has(p), 시간: { 처음: 800, 바꾼뒤: 600, 나타남: 200 } });
  assert.equal(r.결과, '걸림', JSON.stringify(r, null, 1));
  const 걸림 = r.걸림.map((x) => `${x.경로} ${x.이유}`).join('\n');
  assert.match(걸림, /g\/index\.html 직접 열기.*잡히지 않은 오류 1가지\(앞 공개본의 같은 쪽에는 없던 것\): TypeError: Cannot read properties of null \(reading 'getBoundingClientRect'\) \(\/g\/app\.js:1\)/);
  assert.match(걸림, /g\/index\.html axe 치명 위반\(앞 공개본에 없던 자리\): aria-required-children 새 1곳/);
  assert.doesNotMatch(걸림, /image-alt|n\/index\.html/);
  const 알림 = r.알림.map((x) => `${x.경로} ${x.이유}`).join('\n');
  assert.match(알림, /g\/index\.html axe 치명 위반 image-alt 1곳은 앞 공개본에도/);
  assert.match(알림, /n\/index\.html console\.error · 브라우저 오류 1가지\(막지 않음\): 새 쪽의 콘솔 오류/);
  const g = r.쪽.find((x) => x.경로 === 'g/index.html');
  assert.deepEqual([g.오류.새, g.axe.새치명], [1, 1]);
});

// ── 축 3-A 적응 동시성(docs/설계_PC부하분산_3축_무중단_20261209.md 3-3-1) ──
test('기본동시성: 평시 2 · LoRA 학습 중 1 · SYNK_LOAD_GUARD=off면 예전 3 · SYNK_PRECHECK_CONCURRENCY(1~8) 덮어쓰기', () => {
  const 꺼짐 = () => false, 켜짐 = () => true;
  assert.equal(점검.기본동시성({ env: {}, 로라활성: 꺼짐 }), 2);
  assert.equal(점검.기본동시성({ env: {}, 로라활성: 켜짐 }), 1);
  assert.equal(점검.기본동시성({ env: { SYNK_LORA_ACTIVE: '1' } }), 1, '기본 감지기는 ego차례.로라활성인가(SYNK_LORA_ACTIVE=1)');
  assert.equal(점검.기본동시성({ env: { SYNK_LORA_ACTIVE: '0' } }), 2);
  for (const v of ['off', '0', 'false', '끔', 'OFF']) assert.equal(점검.기본동시성({ env: { SYNK_LOAD_GUARD: v, SYNK_PRECHECK_CONCURRENCY: '1' }, 로라활성: 켜짐 }), 3, v);
  assert.equal(점검.기본동시성({ env: { SYNK_PRECHECK_CONCURRENCY: '3' }, 로라활성: 켜짐 }), 3, '수동 값이 LoRA 감지보다 앞선다');
  assert.equal(점검.기본동시성({ env: { SYNK_PRECHECK_CONCURRENCY: '8' }, 로라활성: 꺼짐 }), 8);
  for (const v of ['0', '9', '-1', '2.5', 'abc', '']) assert.equal(점검.기본동시성({ env: { SYNK_PRECHECK_CONCURRENCY: v }, 로라활성: 꺼짐 }), 2, `무효 ${JSON.stringify(v)}는 무시`);
  assert.equal(점검.기본동시성({ env: {}, 로라활성: () => { throw Error('못 봄'); } }), 2, '감지가 던지면 평시');
  const 감지인자 = [];
  점검.기본동시성({ env: { X: '1' }, 로라활성: (o) => { 감지인자.push(o); return false; } });
  assert.deepEqual(감지인자, [{ env: { X: '1' } }]);
});

test('점검하기: 동시를 넘기지 않으면 기본동시성을 쓰고, 부른 쪽이 넘긴 동시는 그대로 지킨다 — 크롬 GPU를 끄는 깃발은 없다', async () => {
  const 후보 = new Map(['a', 'b', 'c', 'd', 'e', 'f'].map((x) => [`${x}/index.html`, 쪽(`<p>${x}</p>`)]));
  const 항목들 = [...후보.keys()].map((p) => 항(p, '새', 후보.get(p)));
  const 돌려보기 = async (동시) => {
    let 함께 = 0, 최대 = 0;
    const 재기 = async (일) => {
      함께++; 최대 = Math.max(최대, 함께);
      await new Promise((r) => setTimeout(r, 10));
      함께--;
      return { 주소: 일.주소, 실림: true, 오류: [], 콘솔: [], axe: { 좁은: { 어긴것: [] }, 넓은: { 어긴것: [] } }, 문제: null };
    };
    const r = await 점검.점검하기({ 항목들, 후보읽기: 판읽개(후보), 공개읽기: 판읽개(new Map()), 후보있나: (p) => 후보.has(p), 재기, ...(동시 === undefined ? {} : { 동시 }) });
    assert.equal(r.결과, '통과');
    assert.deepEqual(Object.keys(r).sort(), ['걸림', '결과', '빠짐', '쪽', '알림', '초'].sort(), '반환 꼴 그대로');
    return 최대;
  };
  const 앞 = { ...process.env };
  try {
    delete process.env.SYNK_LOAD_GUARD;
    process.env.SYNK_LORA_ACTIVE = '0';
    delete process.env.SYNK_PRECHECK_CONCURRENCY;
    assert.equal(await 돌려보기(), 2, '평시 기본 2');
    process.env.SYNK_LORA_ACTIVE = '1';
    assert.equal(await 돌려보기(), 1, 'LoRA 학습 중 직렬');
    process.env.SYNK_LOAD_GUARD = 'off';
    assert.equal(await 돌려보기(), 3, '원복 스위치면 예전 3');
    delete process.env.SYNK_LOAD_GUARD;
    assert.equal(await 돌려보기(4), 4, '부른 쪽이 넘긴 값 존중(LoRA 중이어도)');
  } finally {
    for (const k of ['SYNK_LOAD_GUARD', 'SYNK_LORA_ACTIVE', 'SYNK_PRECHECK_CONCURRENCY']) { if (k in 앞) process.env[k] = 앞[k]; else delete process.env[k]; }
  }
  const 원문 = require('node:fs').readFileSync(path.join(REPO, 'tools', 'lib', '공개전점검.js'), 'utf8');
  assert.ok(!/['"`]--disable-gpu['"`]/.test(원문), '크롬 깃발에 --disable-gpu가 없다(3자 검수 금지)');
});

// ── 원격 이관(PC 부하 분산 후속 2026-12-09 · tools/lib/공개전점검원격.js) ──
const 원격 = require(path.join(REPO, 'tools', 'lib', '공개전점검원격.js'));
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const fsx = require('node:fs');
const osx = require('node:os');

test('원격가능인가: 가드 끔 · SYNK_PRECHECK_REMOTE=off · SYNK_CHROME · 시험 맥락 · 열쇠 없음이면 false, 비시험 · 시험 on이면 true(A2 · r2 GA5)', (t) => {
  const 폴더 = fsx.mkdtempSync(path.join(osx.tmpdir(), 'synk-원격열쇠-'));
  t.after(() => fsx.rmSync(폴더, { recursive: true, force: true }));
  const 열쇠경로 = path.join(폴더, 'synk_worker');
  fsx.writeFileSync(열쇠경로, 'dummy');
  const 비시험 = { NODE_TEST_CONTEXT: '' };
  const 켬 = { SYNK_PRECHECK_REMOTE: 'on' };
  assert.equal(원격.원격가능인가({ env: {}, 열쇠경로 }), false, 'r2 GA5: node --test 안에서는 빈 env도 프로세스 시험 표식을 존중한다');
  assert.equal(원격.원격가능인가({ env: 비시험, 열쇠경로 }), true, 'A2: 비시험 env는 기본 켠다');
  assert.equal(원격.원격가능인가({ env: { NODE_TEST_CONTEXT: 'child-v8', ...켬 }, 열쇠경로 }), true, '시험 맥락이어도 on이면 켠다');
  assert.equal(원격.원격가능인가({ env: { ...켬, SYNK_LOAD_GUARD: 'off' }, 열쇠경로 }), false);
  for (const v of ['off', '0', 'false', '끔', ' OFF ']) assert.equal(원격.원격가능인가({ env: { ...비시험, SYNK_PRECHECK_REMOTE: v }, 열쇠경로 }), false, v);
  assert.equal(원격.원격가능인가({ env: { ...켬, SYNK_CHROME: '/usr/bin/chromium' }, 열쇠경로 }), false, '명시적 로컬 크롬 존중');
  assert.equal(원격.원격가능인가({ env: { NODE_TEST_CONTEXT: 'child-v8' }, 열쇠경로 }), false, '시험 맥락 기본은 끔');
  assert.equal(원격.원격가능인가({ env: 비시험, 열쇠경로: path.join(폴더, '없는열쇠') }), false, '열쇠 없음');
});

test('포트할당파싱: 127.0.0.1 · localhost · [::1] 할당 줄을 모두 읽고 무효 포트는 버린다', () => {
  const 글 = [
    'Warning: Permanently added ...',
    'Allocated port 41234 for remote forward to 127.0.0.1:50001',
    'Allocated port 41235 for remote forward to localhost:50002',
    'Allocated port 41236 for remote forward to [::1]:50003',
    'Allocated port 0 for remote forward to 127.0.0.1:50004',
    'Allocated port 41237 for remote forward to 127.0.0.1:70000',
    'Allocated port 41238 for remote forward to 10.0.0.1:50005',
  ].join('\n');
  assert.deepEqual(원격.포트할당파싱(글), [{ remote: 41234, local: 50001 }, { remote: 41235, local: 50002 }, { remote: 41236, local: 50003 }]);
  assert.deepEqual(원격.포트할당파싱(''), []);
  assert.deepEqual(원격.포트할당파싱(undefined), []);
});

test('원격브리지소스: 크기 한도 · 문법 · 깃발(SwiftShader 유지 · dev-shm 끔 · TCP 포트 0개 remote-debugging-pipe) · 정리 흐름', () => {
  const 소스 = 원격.원격브리지소스();
  assert.ok(Buffer.byteLength(소스, 'utf8') <= 2560, `UTF-8 ${Buffer.byteLength(소스, 'utf8')}B`);
  assert.ok(Buffer.from(소스, 'utf8').toString('base64').length <= 3584);
  assert.doesNotThrow(() => new Function('require', 'process', 소스), '문법');
  for (const 깃 of ['use-angle=swiftshader', 'enable-unsafe-swiftshader', 'disable-dev-shm-usage', 'headless=new', 'remote-debugging-pipe', "stdio:['ignore','ignore','ignore','pipe','pipe']", '/usr/bin/chromium', 'synk-precheck-', 'SIGHUP', 'SIGKILL', 'rmSync']) {
    assert.ok(소스.includes(깃), 깃);
  }
  assert.ok(!소스.includes('remote-debugging-port'), '공유 호스트 TCP DevTools 포트를 열지 않는다(GA2)');
  assert.ok(!/disable-gpu(?!-shader)/.test(소스), 'GPU 끄는 깃발 없음');
  const 원문 = fsx.readFileSync(path.join(REPO, 'tools', 'lib', '공개전점검원격.js'), 'utf8');
  assert.ok(!/['"`]--disable-gpu['"`]/.test(원문) && !/disable-gpu(?!-shader)/.test(원문), '공개전점검원격.js에 --disable-gpu 없음');
});

/** 가짜 ssh 자식 — stdin NDJSON을 .보낸에 모으고, Browser.close에는 답하며, stdin이 닫히면 끝난다 */
function 가짜ssh({ 자동답 = true } = {}) {
  const p = new EventEmitter();
  p.stdin = new PassThrough();
  p.stdout = new PassThrough();
  p.stderr = new PassThrough();
  p.보낸 = [];
  p.죽임 = 0;
  p.끝남 = false;
  const 끝 = (code, sig) => { if (p.끝남) return; p.끝남 = true; setImmediate(() => { p.emit('exit', code, sig); p.emit('close', code, sig); }); };
  p.kill = () => { p.죽임++; 끝(null, 'SIGTERM'); return true; };
  p.끝 = 끝;
  p.답 = (o) => p.stdout.write(`${JSON.stringify(o)}\n`);
  p.할당 = (remote, local) => p.stderr.write(`Allocated port ${remote} for remote forward to 127.0.0.1:${local}\n`);
  let 버퍼 = '';
  p.stdin.on('data', (d) => {
    버퍼 += d;
    let i;
    while ((i = 버퍼.indexOf('\n')) >= 0) {
      const m = JSON.parse(버퍼.slice(0, i));
      버퍼 = 버퍼.slice(i + 1);
      p.보낸.push(m);
      if (자동답 && (m.method === 'Browser.close' || m.method === 'Fetch.enable' || m.method === 'Fetch.continueRequest')) p.답({ id: m.id, result: {} });
      p.emit('보냄', m);
    }
  });
  p.stdin.on('finish', () => { p.stdin끝 = true; 끝(0, null); });
  return p;
}
const 켜진서버 = (주소 = '203.0.113.7') => ({ 주소얻기: async (o) => { 켜진서버.마지막 = o; return 주소; }, ssh인자: (a) => ['-i', 'k', '-o', 'ServerAliveInterval=30', `runner@${a}`] });

test('원격크롬열기: ready가 먼저 와도 두 포트 할당을 기다렸다 연다 — 명령 · 사건 · 주소맵 · ServerAliveInterval=15 우선 · 토큰 · 의도한 닫기', async () => {
  let 자식, 인자, 옵션;
  const 열림 = 원격.원격크롬열기({
    후보포트: 50001, 공개포트: 50002, 토큰: 'tok-abc', 일꾼서버: 켜진서버(),
    spawnImpl: (cmd, a, o) => { 인자 = [cmd, ...a]; 옵션 = o; 자식 = 가짜ssh(); return 자식; },
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(켜진서버.마지막.켜기, false, '서버는 켜지 않는다');
  자식.답({ __bridge: 'ready' });
  let 풀림 = false;
  열림.then(() => { 풀림 = true; }, () => {});
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(풀림, false, 'ready만으로는 열리지 않는다');
  자식.할당(41001, 50001);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(풀림, false, '포트 하나로는 열리지 않는다');
  자식.할당(41002, 50002);
  const b = await 열림;
  assert.equal(인자[0], 'ssh');
  assert.deepEqual(옵션.stdio, ['pipe', 'pipe', 'pipe']);
  for (const x of ['ExitOnForwardFailure=yes', 'ServerAliveInterval=15', 'ServerAliveCountMax=3', '0:127.0.0.1:50001', '0:127.0.0.1:50002', 'runner@203.0.113.7']) assert.ok(인자.includes(x), x);
  assert.ok(인자.indexOf('ServerAliveInterval=15') < 인자.indexOf('ServerAliveInterval=30'), 'GA6: OpenSSH 첫-일치 규칙상 15초 설정이 30초보다 앞에 온다');
  assert.ok(인자.indexOf('runner@203.0.113.7') === 인자.length - 2, '목적지 바로 뒤에 원격 명령이 온다');
  const b64 = /Buffer\.from\("([A-Za-z0-9+/=]+)","base64"\)/.exec(인자.at(-1))[1];
  assert.equal(Buffer.from(b64, 'base64').toString('utf8'), 원격.원격브리지소스());
  assert.equal(b.원격, true);
  assert.deepEqual(b.주소맵, { 후보: 'http://127.0.0.1:41001', 공개본: 'http://127.0.0.1:41002' });
  assert.equal(b.토큰, 'tok-abc');
  assert.deepEqual(b.인증원점들, ['http://127.0.0.1:41001', 'http://127.0.0.1:41002']);
  assert.equal(b.끊김(), false);
  // r2 GA1: 브라우저 레벨 Fetch.enable이 등록되어 Service Worker(/sw.js) 등 모든 하위 대상 요청에 토큰을 붙인다
  const fetchEnable = 자식.보낸.find((m) => m.method === 'Fetch.enable');
  assert.ok(fetchEnable && !fetchEnable.sessionId, '브라우저 레벨 Fetch.enable');
  assert.deepEqual(fetchEnable.params.patterns, [{ urlPattern: 'http://127.0.0.1:41001/*' }, { urlPattern: 'http://127.0.0.1:41002/*' }]);
  자식.답({ method: 'Fetch.requestPaused', params: { requestId: 'req-sw', request: { url: 'http://127.0.0.1:41001/sw.js', headers: { Accept: '*/*' } } } });
  await new Promise((r) => setTimeout(r, 10));
  const cont = 자식.보낸.find((m) => m.method === 'Fetch.continueRequest');
  assert.ok(cont && cont.params.requestId === 'req-sw');
  assert.ok(cont.params.headers.some((h) => h.name === 'X-Synk-Precheck-Token' && h.value === 'tok-abc'));
  await b.cdp.열림;
  const 사건 = [];
  b.cdp.듣기('Runtime.exceptionThrown', (p, s) => 사건.push([p.n, s]));
  자식.once('보냄', (m) => 자식.답({ id: m.id, result: { targetInfos: [1] } }));
  assert.deepEqual(await b.cdp.보냄('Target.getTargets', {}, 'S1'), { targetInfos: [1] });
  assert.equal(자식.보낸.find((m) => m.method === 'Target.getTargets').sessionId, 'S1');
  자식.once('보냄', (m) => 자식.답({ id: m.id, error: { message: '없다' } }));
  await assert.rejects(b.cdp.보냄('Page.navigate', { url: 'x' }), /Page\.navigate: 없다/);
  자식.답({ method: 'Runtime.exceptionThrown', params: { n: 7 }, sessionId: 'S1' });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(사건, [[7, 'S1']]);
  await b.닫기();
  await b.닫기();
  assert.ok(자식.보낸.some((m) => m.method === 'Browser.close'));
  assert.equal(자식.stdin끝, true);
  assert.equal(b.끊김(), false, '닫기()로 끝낸 것은 끊김이 아니다');
});

test('원격크롬열기: 잘못된 포트 · 서버 꺼짐 · 준비 시간 넘김 · 조기 종료 · 브리지 오류는 던지고 ssh를 치운다', async () => {
  let 띄움 = 0;
  const 띄우기 = () => { 띄움++; return 가짜ssh(); };
  for (const [후보포트, 공개포트] of [[0, 50002], [50001, 70000], [NaN, 50002], [50001, 50001]]) {
    await assert.rejects(원격.원격크롬열기({ 후보포트, 공개포트, 일꾼서버: 켜진서버(), spawnImpl: 띄우기 }), /포트/);
  }
  await assert.rejects(원격.원격크롬열기({ 후보포트: 1, 공개포트: 2, 일꾼서버: { 주소얻기: async () => null, ssh인자: () => [] }, spawnImpl: 띄우기 }), /꺼져 있거나 닿지 않는다/);
  await assert.rejects(원격.원격크롬열기({ 후보포트: 1, 공개포트: 2, 프로브상한ms: 50, 일꾼서버: { 주소얻기: () => new Promise(() => {}), ssh인자: () => [] }, spawnImpl: 띄우기 }), /주소를/);
  assert.equal(띄움, 0, '주소를 못 얻으면 ssh를 띄우지 않는다');

  let 자식;
  const 잡기 = () => { 자식 = 가짜ssh(); return 자식; };
  const 늦음 = 원격.원격크롬열기({ 후보포트: 1, 공개포트: 2, 기다림ms: 80, 일꾼서버: 켜진서버(), spawnImpl: 잡기 });
  setTimeout(() => { 자식.답({ __bridge: 'ready' }); 자식.할당(41001, 1); }, 10);
  await assert.rejects(늦음, /준비되지 않았다/);
  assert.equal(자식.죽임, 1, '시간 넘김이면 ssh를 죽인다');

  const 조기 = 원격.원격크롬열기({ 후보포트: 1, 공개포트: 2, 일꾼서버: 켜진서버(), spawnImpl: 잡기 });
  setTimeout(() => { 자식.stderr.write('Permission denied (publickey).\n'); 자식.끝(255, null); }, 10);
  await assert.rejects(조기, /ssh\)이 (끝났다|닫혔다)\(rc=255\).*Permission denied/);

  const 오류 = 원격.원격크롬열기({ 후보포트: 1, 공개포트: 2, 일꾼서버: 켜진서버(), spawnImpl: 잡기 });
  setTimeout(() => 자식.답({ __bridge: 'error', message: 'no chromium' }), 10);
  await assert.rejects(오류, /원격 브리지 오류: no chromium/);
  assert.equal(자식.죽임, 1, '브리지 오류면 ssh를 죽인다');
});

test('원격크롬열기: 재는 도중 ssh가 끊기거나 브리지가 닫히면 기다리던 명령을 곧바로 거절하고 끊김()이 참이다', async () => {
  for (const 끊는법 of ['ssh', '브리지']) {
    let 자식;
    const 열림 = 원격.원격크롬열기({ 후보포트: 1, 공개포트: 2, 일꾼서버: 켜진서버(), spawnImpl: () => { 자식 = 가짜ssh(); return 자식; } });
    await new Promise((r) => setImmediate(r));
    자식.할당(41001, 1); 자식.할당(41002, 2); 자식.답({ __bridge: 'ready' });
    const b = await 열림;
    const 시작 = Date.now();
    const 대기 = b.cdp.보냄('Page.navigate', { url: 'x' }, 'S', 30000);
    await new Promise((r) => setTimeout(r, 10));
    if (끊는법 === 'ssh') 자식.끝(255, null); else 자식.답({ __bridge: 'closed' });
    await assert.rejects(대기, /원격/);
    assert.ok(Date.now() - 시작 < 2000, '30초를 기다리지 않는다');
    assert.equal(b.끊김(), true, 끊는법);
    await assert.rejects(b.cdp.보냄('Target.getTargets'), /원격/, '끊긴 뒤 새 명령도 곧바로 거절');
    await b.닫기();
  }
});

/** 원격 통합 시험용 가짜 측정 — 쪽 글을 받아 <!--오류:말-->을 잡히지 않은 오류로, <!--부름:경로-->는 그 파일도 받아 정적 서버 요청에 남긴다 */
function 브라우저측정(기록) {
  let 함께 = 0;
  기록.최대 = 0;
  return async ({ 브라우저, 주소 }) => {
    함께++; 기록.최대 = Math.max(기록.최대, 함께);
    try {
      기록.push({ 누구: 브라우저.이름, 주소 });
      if (브라우저.끊김 && 브라우저.끊김()) return { 주소, 문제: '원격 브리지가 닫혔다', 오류: [], 콘솔: [], axe: {} };
      const 머리 = 브라우저.토큰 ? { 'x-synk-precheck-token': 브라우저.토큰 } : {};
      const html = await (await fetch(주소, { headers: 머리 })).text();
      for (const m of html.matchAll(/<!--부름:([^>]*?)-->/g)) await fetch(new URL(m[1], 주소), { headers: 머리 });
      await new Promise((r) => setTimeout(r, 15));
      if (브라우저.끊는다) 브라우저.끊는다();
      const 오류 = [...html.matchAll(/<!--오류:([^>]*?)-->/g)].map((m) => ({ 말: m[1], 곳: '', 열쇠: 점검.열쇠로(m[1]), 수: 1 }));
      return { 주소, 실림: true, 오류, 콘솔: [], axe: { 좁은: { 어긴것: [] }, 넓은: { 어긴것: [] } }, 문제: null };
    } finally { 함께--; }
  };
}
const 평시env = { SYNK_LORA_ACTIVE: '0' };

test('점검하기 원격: 원격으로 열리면 토큰 인증 · 주소맵 · 동시 3 · 반환 꼴 그대로 · 원격 알림과 점검글 문구(GA1 · GA8)', async () => {
  const 후보 = new Map(['a', 'b', 'c', 'd', 'e', 'f'].map((x) => [`${x}/index.html`, 쪽(`<p>${x}</p>`)]));
  const 기록 = [];
  const 알림 = [];
  let 원격닫힘 = 0, 받은포트 = null, 받은토큰 = null, 무인증상태 = 0, 무인증본문 = null;
  const r = await 점검.점검하기({
    항목들: [...후보.keys()].map((p) => 항(p, '새', 후보.get(p))), 후보읽기: 판읽개(후보), 공개읽기: 판읽개(new Map()), 후보있나: (p) => 후보.has(p),
    env: 평시env, 원격가능: () => true,
    원격열기: async ({ 후보포트, 공개포트, 토큰 }) => {
      받은포트 = [후보포트, 공개포트];
      받은토큰 = 토큰;
      // GA1: ssh -R을 띄우는 시점에 이미 토큰이 걸려 있어 무인증 요청은 403 빈 본문이어야 한다
      const unauth = await fetch(`http://127.0.0.1:${후보포트}/a/`);
      무인증상태 = unauth.status;
      무인증본문 = await unauth.text();
      return { 이름: '원격', 원격: true, 토큰, 주소맵: { 후보: `http://localhost:${후보포트}`, 공개본: `http://localhost:${공개포트}` }, 끊김: () => false, 닫기: async () => { 원격닫힘++; } };
    },
    브라우저열기: async () => { throw new Error('로컬 크롬을 열면 안 된다'); },
    브라우저재기: 브라우저측정(기록), 알리기: (m) => 알림.push(m),
  });
  assert.equal(무인증상태, 403, 'GA1: 토큰 없는 요청은 403 차단');
  assert.equal(무인증본문, '', 'GA1: 403 응답 본문은 비어 있다');
  assert.match(받은토큰, /^[0-9a-f]{64}$/, '256비트 hex 토큰');
  assert.equal(r.결과, '통과', JSON.stringify(r));
  assert.deepEqual(Object.keys(r).sort(), ['걸림', '결과', '빠짐', '쪽', '알림', '초'].sort(), '반환 꼴 그대로');
  assert.match(점검.점검글(r)[0], /원격 일꾼 서버에서 직접 열어 잼/, 'GA8: 원격 점검 요약 문구');
  assert.ok(받은포트.every((p) => Number.isInteger(p) && p > 0));
  assert.equal(기록.length, 6);
  assert.ok(기록.every((x) => x.누구 === '원격' && x.주소.startsWith('http://localhost:')), '원격 주소맵으로 잰다');
  assert.equal(기록.최대, 3, '원격은 동시 3');
  assert.match(알림[0], /원격 일꾼 서버\(synk-worker-1\)에서 열어 잰다/);
  assert.equal(원격닫힘, 1);
  // 수동 동시성 값이 있으면 그 값
  const 기록2 = [];
  await 점검.점검하기({
    항목들: [...후보.keys()].map((p) => 항(p, '새', 후보.get(p))), 후보읽기: 판읽개(후보), 공개읽기: 판읽개(new Map()), 후보있나: (p) => 후보.has(p),
    env: { ...평시env, SYNK_PRECHECK_CONCURRENCY: '1' }, 원격가능: () => true,
    원격열기: async ({ 토큰 }) => ({ 이름: '원격', 원격: true, 토큰, 주소맵: {}, 끊김: () => false, 닫기: async () => {} }),
    브라우저재기: 브라우저측정(기록2),
  });
  assert.equal(기록2.최대, 1, 'SYNK_PRECHECK_CONCURRENCY가 있으면 그 값');
});

test('점검하기 원격: 원격을 못 열면 알리고 곧바로 로컬 크롬으로 잰다 · 원격가능이 거짓이면 원격을 부르지 않는다', async () => {
  const 후보 = new Map([['g/index.html', 쪽('<!--오류:새 오류-->')]]);
  const 공개 = new Map([['g/index.html', 쪽('')]]);
  const 공통 = { 항목들: [항('g/index.html', '바꿈', 후보.get('g/index.html'))], 후보읽기: 판읽개(후보), 공개읽기: 판읽개(공개), 후보있나: (p) => 후보.has(p), env: 평시env };
  const 기록 = [], 알림 = [];
  let 로컬닫힘 = 0, 원격시도포트 = null, 로컬무인증상태 = 0, 로컬받은원점들 = null;
  const r = await 점검.점검하기({
    ...공통, 원격가능: () => true,
    원격열기: async ({ 후보포트 }) => { 원격시도포트 = 후보포트; throw new Error('일꾼 서버가 꺼져 있거나 닿지 않는다'); },
    브라우저열기: async ({ 토큰, 원점들 } = {}) => {
      로컬받은원점들 = 원점들;
      // r4 GA3: 로컬 크롬으로 전환한 새 정적 서버도 세션별 256비트 토큰으로 잠겨 무인증 요청은 403 차단된다
      로컬무인증상태 = (await fetch(`${원점들[0]}/g/`)).status;
      return { 이름: '로컬', 토큰, 닫기: async () => { 로컬닫힘++; } };
    },
    브라우저재기: 브라우저측정(기록), 알리기: (m) => 알림.push(m),
  });
  assert.equal(로컬무인증상태, 403, 'r4 GA3: 로컬 폴백 정적 서버도 무인증 요청을 403으로 차단한다');
  assert.equal(로컬받은원점들.length, 2);
  assert.equal(r.결과, '걸림');
  assert.deepEqual(Object.keys(r).sort(), ['걸림', '결과', '빠짐', '쪽', '알림', '초'].sort());
  assert.ok(알림.some((m) => /원격 일꾼 서버 대신 로컬 크롬으로 전환한다\(일꾼 서버가 꺼져 있거나 닿지 않는다\)/.test(m)), 알림.join('\n'));
  assert.ok(알림.some((m) => /로컬에서 직접 열어 잰다/.test(m)));
  assert.ok(기록.length >= 2 && 기록.every((x) => x.누구 === '로컬' && x.주소.startsWith('http://127.0.0.1:')));
  assert.ok(기록.every((x) => Number(new URL(x.주소).port) !== 원격시도포트), 'r2 GA7: 원격 실패 뒤 옛 포트는 닫고 새 포트 정적 서버로 전환한다');
  assert.equal(기록.최대, 2, '로컬 폴백은 기본동시성(평시 2)');
  assert.equal(로컬닫힘, 1);
  let 원격부름 = 0;
  await 점검.점검하기({ ...공통, 원격가능: () => false, 원격열기: async () => { 원격부름++; throw new Error('x'); }, 브라우저열기: async ({ 토큰 } = {}) => ({ 이름: '로컬', 토큰, 닫기: async () => {} }), 브라우저재기: 브라우저측정([]) });
  assert.equal(원격부름, 0);
});

test('점검하기 원격: 재는 도중 원격이 끊기면 정적 서버 요청 기록을 비우고 로컬 크롬으로 한 판 다시 잰다', async () => {
  const 후보 = new Map([
    ['g/index.html', 쪽('<!--오류:새 오류-->')],
    ['h/index.html', 쪽('<!--부름:/h/app.js-->')],
    ['h/app.js', 글('1')],
  ]);
  const 공개 = new Map([['g/index.html', 쪽('')], ['h/index.html', 쪽('')]]);
  const 기록 = [], 알림 = [];
  let 끊김 = false, 원격닫힘 = 0, 로컬열림 = 0;
  const 원격b = { 이름: '원격', 원격: true, 주소맵: null, 끊김: () => 끊김, 닫기: async () => { 원격닫힘++; }, 끊는다: () => { 끊김 = true; } };
  const 로컬b = { 이름: '로컬', 닫기: async () => {} };
  const r = await 점검.점검하기({
    항목들: [항('g/index.html', '바꿈', 후보.get('g/index.html')), 항('h/index.html', '바꿈', 후보.get('h/index.html')), 항('h/app.js', '바꿈', 후보.get('h/app.js'))],
    후보읽기: 판읽개(후보), 공개읽기: 판읽개(공개), 후보있나: (p) => 후보.has(p), env: 평시env,
    원격가능: () => true,
    원격열기: async ({ 후보포트, 공개포트, 토큰 }) => Object.assign(원격b, { 토큰, 주소맵: { 후보: `http://localhost:${후보포트}`, 공개본: `http://localhost:${공개포트}` } }),
    브라우저열기: async ({ 토큰 } = {}) => { 로컬열림++; 로컬b.토큰 = 토큰; return 로컬b; },
    브라우저재기: async (a) => {
      // 로컬 판의 h 쪽은 app.js를 부르지 않는다 — 요청 기록을 비우지 않았다면 원격 판의 app.js 요청이 남아 「못 봤다」 알림이 사라진다
      if (a.브라우저 === 로컬b && /\/h\/$/.test(a.주소)) {
        기록.push({ 누구: '로컬', 주소: a.주소 });
        return { 주소: a.주소, 실림: true, 오류: [], 콘솔: [], axe: { 좁은: { 어긴것: [] }, 넓은: { 어긴것: [] } }, 문제: null };
      }
      return 브라우저측정(기록)(a);
    },
    알리기: (m) => 알림.push(m),
  });
  assert.equal(원격닫힘, 1, '끊긴 원격을 닫는다');
  assert.equal(로컬열림, 1, '로컬 크롬은 한 번만 연다');
  assert.ok(알림.some((m) => m === '공개 전 점검: 원격 연결이 끊어져 로컬 크롬으로 다시 잰다'), 알림.join('\n'));
  assert.ok(기록.some((x) => x.누구 === '원격'));
  const 로컬기록 = 기록.filter((x) => x.누구 === '로컬');
  assert.ok(로컬기록.length >= 4 && 로컬기록.every((x) => x.주소.startsWith('http://127.0.0.1:')), '로컬 판은 로컬 주소로');
  assert.equal(r.결과, '걸림', JSON.stringify(r));
  assert.match(점검.점검글(r)[0], /로컬에서 직접 열어 잼/, 'GA8: 로컬로 다시 잰 결과는 로컬 요약 문구');
  assert.deepEqual(Object.keys(r).sort(), ['걸림', '결과', '빠짐', '쪽', '알림', '초'].sort());
  assert.ok(r.걸림.some((x) => x.경로 === 'g/index.html' && /잡히지 않은 오류 1가지\(앞 공개본의 같은 쪽에는 없던 것\): 새 오류/.test(x.이유)));
  assert.ok(!r.걸림.some((x) => x.경로 === 'h/index.html'), '로컬로 다시 잰 h 쪽은 통과');
  assert.ok(r.알림.some((x) => /h\/app\.js/.test(x.이유) && /못 봤다/.test(x.이유)), '원격 판의 요청 기록은 비웠다');
  // 원격에서 확인된 차단 없이 끊기고 로컬 크롬도 못 열면 기존 「못 잼」 계약 그대로
  끊김 = false;
  const 못 = await 점검.점검하기({
    항목들: [항('h/index.html', '바꿈', 후보.get('h/index.html'))], 후보읽기: 판읽개(후보), 공개읽기: 판읽개(공개), 후보있나: (p) => 후보.has(p), env: 평시env,
    원격가능: () => true, 원격열기: async ({ 후보포트, 공개포트, 토큰 }) => Object.assign(원격b, { 토큰, 주소맵: { 후보: `http://localhost:${후보포트}`, 공개본: `http://localhost:${공개포트}` } }), 브라우저열기: async () => { throw new Error('크롬을 못 찾았다'); }, 브라우저재기: 브라우저측정([]),
  });
  assert.equal(못.결과, '못 잼', JSON.stringify(못));
  assert.equal(못.브라우저못엶, true, JSON.stringify(못));
  assert.match(못.이유, /크롬을 못 찾았다/);
});

test('GA3 · r2 GA8 · r3 GA3 · 점검하기 원격: SSH/CDP는 살아 있고 HTTP 리버스 터널이 ERR_CONNECTION_RESET · ERR_CONNECTION_TIMED_OUT · Page.navigate 30초 시간 초과로 막혀도 로컬 크롬으로 다시 잰다', async () => {
  for (const 오류문구 of ['열지 못했다: net::ERR_CONNECTION_RESET', '열지 못했다: net::ERR_CONNECTION_TIMED_OUT', 'Page.navigate가 30초 안에 답하지 않았다']) {
    const 후보 = new Map([['g/index.html', 쪽('<!--오류:새 오류-->')], ['n/index.html', 쪽('<p>정상 새 쪽</p>')]]);
    const 공개 = new Map([['g/index.html', 쪽('')]]);
    const 알림 = [];
    let 원격닫힘 = 0, 로컬열림 = 0;
    const 로컬b = { 이름: '로컬', 닫기: async () => {} };
    const r = await 점검.점검하기({
      항목들: [항('g/index.html', '바꿈', 후보.get('g/index.html')), 항('n/index.html', '새', 후보.get('n/index.html'))],
      후보읽기: 판읽개(후보), 공개읽기: 판읽개(공개), 후보있나: (p) => 후보.has(p), env: 평시env,
      원격가능: () => true,
      원격열기: async ({ 후보포트, 공개포트, 토큰 }) => ({
        이름: '원격', 원격: true, 토큰, 주소맵: { 후보: `http://localhost:${후보포트}`, 공개본: `http://localhost:${공개포트}` },
        끊김: () => false, 닫기: async () => { 원격닫힘++; },
      }),
      브라우저열기: async ({ 토큰 } = {}) => { 로컬열림++; 로컬b.토큰 = 토큰; return 로컬b; },
      브라우저재기: async (a) => {
        if (a.브라우저.원격) return { 주소: a.주소, 실림: false, 오류: [], 콘솔: [], axe: {}, 문제: 오류문구 };
        return 브라우저측정([])(a);
      },
      알리기: (m) => 알림.push(m),
    });
    assert.equal(원격닫힘, 1, 오류문구);
    assert.equal(로컬열림, 1, 오류문구);
    assert.ok(알림.some((m) => m === '공개 전 점검: 원격 연결이 끊어져 로컬 크롬으로 다시 잰다'), 오류문구);
    assert.equal(r.결과, '걸림', JSON.stringify(r));
    assert.deepEqual(r.걸림.map((x) => x.경로), ['g/index.html'], `${오류문구}: 새 쪽은 정상 통과하고 실제 오류가 있는 g 쪽만 걸린다`);
  }
});

test('r4 GA1 · 점검하기 원격: 원격에서 확인한 새 오류가 있는 상태에서 다른 쪽이 Page.navigate 30초 초과로 로컬 폴백 실패 시 확인된 차단을 보존한다', async () => {
  const 후보 = new Map([['g/index.html', 쪽('<!--오류:새 오류-->')], ['n/index.html', 쪽('<p>다른 쪽</p>')]]);
  const 공개 = new Map([['g/index.html', 쪽('')]]);
  const r = await 점검.점검하기({
    항목들: [항('g/index.html', '바꿈', 후보.get('g/index.html')), 항('n/index.html', '새', 후보.get('n/index.html'))],
    후보읽기: 판읽개(후보), 공개읽기: 판읽개(공개), 후보있나: (p) => 후보.has(p), env: 평시env,
    원격가능: () => true,
    원격열기: async ({ 후보포트, 공개포트, 토큰 }) => ({
      이름: '원격', 원격: true, 토큰, 주소맵: { 후보: `http://localhost:${후보포트}`, 공개본: `http://localhost:${공개포트}` },
      끊김: () => false, 닫기: async () => {},
    }),
    브라우저열기: async () => { throw new Error('로컬 크롬을 못 찾았다'); },
    브라우저재기: async (a) => {
      if (/\/n\/$/.test(a.주소)) return { 주소: a.주소, 실림: false, 오류: [], 콘솔: [], axe: {}, 문제: 'Page.navigate가 30초 안에 답하지 않았다' };
      return 브라우저측정([])(a);
    },
  });
  assert.equal(r.결과, '걸림', JSON.stringify(r));
  assert.deepEqual(Object.keys(r).sort(), ['걸림', '결과', '빠짐', '쪽', '알림', '초'].sort(), '반환 키 꼴 불변');
  assert.deepEqual(r.걸림.map((x) => x.경로), ['g/index.html'], '원격에서 확인된 g/index.html 차단 항목이 보존된다');
  assert.match(r.걸림[0].이유, /새 오류/);
  assert.equal(r.쪽.length, 2, '전체 쪽 목록을 유지한다');
  assert.ok(r.알림.some((x) => /원격에서 이미 확인된 차단 항목만 반영/.test(x.이유)), JSON.stringify(r.알림));
});

test('r5 GA1 · GA5 · 점검하기 원격: 공개본 axe 미완료 폭은 오탐 차단에서 빼고, 후보 렌더러 무너짐은 로컬 폴백 실패 시에도 보존한다', async () => {
  const 치명 = { id: 'aria-required-children', impact: 'critical', help: 'x', n: 1, 곳: [{ 대상: '.entry', html: '<div class="entry">' }] };
  // r5 GA1: 기존 쪽에서 공개본 390px(좁은) axe가 시간 초과해 비교 불가면, 후보의 390px 치명 위반으로 오탐 차단하지 않는다
  const 후보1 = new Map([['g/index.html', 쪽('<p>바꿈</p>')], ['n/index.html', 쪽('<p>다른 쪽</p>')]]);
  const 공개1 = new Map([['g/index.html', 쪽('<p>앞</p>')]]);
  const r1 = await 점검.점검하기({
    항목들: [항('g/index.html', '바꿈', 후보1.get('g/index.html')), 항('n/index.html', '새', 후보1.get('n/index.html'))],
    후보읽기: 판읽개(후보1), 공개읽기: 판읽개(공개1), 후보있나: (p) => 후보1.has(p), env: 평시env,
    원격가능: () => true,
    원격열기: async ({ 후보포트, 공개포트, 토큰 }) => ({
      이름: '원격', 원격: true, 토큰, 주소맵: { 후보: `http://localhost:${후보포트}`, 공개본: `http://localhost:${공개포트}` },
      끊김: () => false, 닫기: async () => {},
    }),
    브라우저열기: async () => { throw new Error('로컬 크롬을 못 찾았다'); },
    브라우저재기: async (a) => {
      if (/\/n\/$/.test(a.주소)) return { 주소: a.주소, 실림: false, 오류: [], 콘솔: [], axe: {}, 문제: 'Page.navigate가 30초 안에 답하지 않았다' };
      const 공개판 = a.주소.includes(String(new URL(a.브라우저.주소맵.공개본).port));
      if (공개판) return { 주소: a.주소, 실림: true, 오류: [], 콘솔: [], axe: { 좁은: { 오류: 'axe 60초 초과' }, 넓은: { 어긴것: [] } }, 문제: null };
      return { 주소: a.주소, 실림: true, 오류: [], 콘솔: [], axe: { 좁은: { 어긴것: [치명] }, 넓은: { 어긴것: [] } }, 문제: null };
    },
  });
  assert.equal(r1.결과, '못 잼', `비교 못한 390px axe 위반으로 오탐 차단하면 안 된다: ${JSON.stringify(r1)}`);
  assert.deepEqual(r1.걸림, []);

  // r5 GA5: 공개본은 정상이고 후보에서 렌더러가 무너진 경우, 다른 쪽 Page.navigate 시간 초과 + 로컬 기동 실패여도 차단을 보존한다
  const r2 = await 점검.점검하기({
    항목들: [항('g/index.html', '바꿈', 후보1.get('g/index.html')), 항('n/index.html', '새', 후보1.get('n/index.html'))],
    후보읽기: 판읽개(후보1), 공개읽기: 판읽개(공개1), 후보있나: (p) => 후보1.has(p), env: 평시env,
    원격가능: () => true,
    원격열기: async ({ 후보포트, 공개포트, 토큰 }) => ({
      이름: '원격', 원격: true, 토큰, 주소맵: { 후보: `http://localhost:${후보포트}`, 공개본: `http://localhost:${공개포트}` },
      끊김: () => false, 닫기: async () => {},
    }),
    브라우저열기: async () => { throw new Error('로컬 크롬을 못 찾았다'); },
    브라우저재기: async (a) => {
      if (/\/n\/$/.test(a.주소)) return { 주소: a.주소, 실림: false, 오류: [], 콘솔: [], axe: {}, 문제: 'Page.navigate가 30초 안에 답하지 않았다' };
      const 공개판 = a.주소.includes(String(new URL(a.브라우저.주소맵.공개본).port));
      if (공개판) return { 주소: a.주소, 실림: true, 오류: [], 콘솔: [], axe: { 좁은: { 어긴것: [] }, 넓은: { 어긴것: [] } }, 문제: null };
      return { 주소: a.주소, 실림: false, 오류: [], 콘솔: [], axe: {}, 문제: '쪽이 무너졌다(렌더러 멈춤)' };
    },
  });
  assert.equal(r2.결과, '걸림', JSON.stringify(r2));
  assert.deepEqual(r2.걸림.map((x) => x.경로), ['g/index.html']);
  assert.match(r2.걸림[0].이유, /렌더러 멈춤/);
});

test('r5 GA2 · GA6 · 정적 서버 기동 오류는 못 잼으로 삼키지 않고 전파하며, ssh가 종료되기 전에는 옛 원격 포트를 해제하지 않는다', async () => {
  const httpMod = require('node:http');
  const net = require('node:net');
  const 후보 = new Map([['g/index.html', 쪽('<p>ok</p>')]]);
  const 공통 = { 항목들: [항('g/index.html', '새', 후보.get('g/index.html'))], 후보읽기: 판읽개(후보), 공개읽기: 판읽개(new Map()), 후보있나: (p) => 후보.has(p), env: 평시env };
  // r5 GA2: 정적 서버 listen() 실패(EADDRINUSE)는 못 잼이 아니라 예외로 전파된다
  const 본createServer = httpMod.createServer;
  httpMod.createServer = () => {
    const s = new EventEmitter();
    s.listen = () => { queueMicrotask(() => s.emit('error', Object.assign(new Error('listen EADDRINUSE'), { code: 'EADDRINUSE' }))); return s; };
    s.close = (cb) => cb && cb();
    return s;
  };
  try {
    await assert.rejects(
      점검.점검하기({ ...공통, 원격가능: () => false, 브라우저열기: async () => { throw new Error('브라우저가 불리면 안 된다'); } }),
      /EADDRINUSE/,
    );
  } finally {
    httpMod.createServer = 본createServer;
  }

  // r5 GA6: 원격 ssh 종료가 아직 확인되지 않았으면(e.ssh끝 미해결) 로컬 폴백 중 옛 원격 포트가 계속 403 점유되고, ssh 종료 뒤에야 해제된다
  let ssh풀기;
  const ssh끝 = new Promise((r) => { ssh풀기 = r; });
  let 옛포트 = 0;
  let 로컬중옛포트상태 = 0;
  let 로컬중재바인딩실패 = false;
  await 점검.점검하기({
    ...공통,
    원격가능: () => true,
    원격열기: async ({ 후보포트 }) => {
      옛포트 = 후보포트;
      const e = new Error('원격 준비 실패');
      e.ssh끝 = ssh끝;
      throw e;
    },
    브라우저열기: async ({ 토큰 } = {}) => {
      // 로컬 크롬 기동 시점에 옛 포트는 아직 403 토큰 서버가 점유 중이라 다른 TCP 리스너가 재할당받을 수 없다
      로컬중옛포트상태 = (await fetch(`http://127.0.0.1:${옛포트}/g/`)).status;
      로컬중재바인딩실패 = await new Promise((resolve) => {
        const probe = net.createServer();
        probe.once('error', () => resolve(true));
        probe.listen(옛포트, '127.0.0.1', () => probe.close(() => resolve(false)));
      });
      return { 이름: '로컬', 토큰, 닫기: async () => {} };
    },
    브라우저재기: 브라우저측정([]),
  });
  assert.equal(로컬중옛포트상태, 403, '옛 원격 포트는 ssh 종료 전까지 256비트 토큰 403 상태를 유지한다');
  assert.equal(로컬중재바인딩실패, true, 'ssh가 살아 있는 동안 로컬 Chrome 등 어떤 리스너도 옛 포트를 배정받을 수 없다');
  ssh풀기();
  await new Promise((r) => setTimeout(r, 50));
  const 해제뒤연결실패 = await fetch(`http://127.0.0.1:${옛포트}/g/`).then(() => false, () => true);
  assert.equal(해제뒤연결실패, true, 'ssh가 실제로 종료된 직후에야 옛 포트가 닫힌다');
});

test('r6 GA1 · GA2 · GA3 · GA5 · 브리지 닫힘 새 쪽 오탐 방지, 원판못잼 정상 폭 보존, 제외 알림 정확화, Fetch.enable 실패 시 ssh끝 전파', async () => {
  const 치명 = { id: 'aria-required-children', impact: 'critical', help: 'x', n: 1, 곳: [{ 대상: '.entry', html: '<div class="entry">' }] };
  const 후보 = new Map([['g/index.html', 쪽('<p>바꿈</p>')], ['n/index.html', 쪽('<p>새 쪽</p>')]]);
  const 공개 = new Map([['g/index.html', 쪽('<p>앞</p>')]]);

  // r6 GA1: 새 쪽 측정 중 원격 브리지가 닫혔고 로컬 크롬도 못 열면 정상 새 쪽을 걸림으로 오탐하지 않고 못 잼을 반환한다
  const r1 = await 점검.점검하기({
    항목들: [항('n/index.html', '새', 후보.get('n/index.html'))],
    후보읽기: 판읽개(후보), 공개읽기: 판읽개(new Map()), 후보있나: (p) => 후보.has(p), env: 평시env,
    원격가능: () => true,
    원격열기: async ({ 후보포트, 공개포트, 토큰 }) => ({
      이름: '원격', 원격: true, 토큰, 주소맵: { 후보: `http://localhost:${후보포트}`, 공개본: `http://localhost:${공개포트}` },
      끊김: () => true, 닫기: async () => {},
    }),
    브라우저열기: async () => { throw new Error('로컬 크롬을 못 찾았다'); },
    브라우저재기: async (a) => ({ 주소: a.주소, 실림: false, 오류: [], 콘솔: [], axe: {}, 문제: '원격 브리지가 닫혔다' }),
  });
  assert.equal(r1.결과, '못 잼', JSON.stringify(r1));
  assert.deepEqual(r1.걸림, []);

  // r6 GA2: 공개본 390px에서 원판못잼: 1(정상 완료)이고 후보 390px에 새 치명 위반이 있으면 확정 차단으로 보존한다
  const r2 = await 점검.점검하기({
    항목들: [항('g/index.html', '바꿈', 후보.get('g/index.html')), 항('n/index.html', '새', 후보.get('n/index.html'))],
    후보읽기: 판읽개(후보), 공개읽기: 판읽개(공개), 후보있나: (p) => 후보.has(p), env: 평시env,
    원격가능: () => true,
    원격열기: async ({ 후보포트, 공개포트, 토큰 }) => ({
      이름: '원격', 원격: true, 토큰, 주소맵: { 후보: `http://localhost:${후보포트}`, 공개본: `http://localhost:${공개포트}` },
      끊김: () => false, 닫기: async () => {},
    }),
    브라우저열기: async () => { throw new Error('로컬 크롬을 못 찾았다'); },
    브라우저재기: async (a) => {
      if (/\/n\/$/.test(a.주소)) return { 주소: a.주소, 실림: false, 오류: [], 콘솔: [], axe: {}, 문제: 'Page.navigate가 30초 안에 답하지 않았다' };
      const 공개판 = a.주소.includes(String(new URL(a.브라우저.주소맵.공개본).port));
      if (공개판) return { 주소: a.주소, 실림: true, 오류: [], 콘솔: [], axe: { 좁은: { 원판못잼: 1, 어긴것: [] }, 넓은: { 어긴것: [] } }, 문제: null };
      return { 주소: a.주소, 실림: true, 오류: [], 콘솔: [], axe: { 좁은: { 어긴것: [치명] }, 넓은: { 어긴것: [] } }, 문제: null };
    },
  });
  assert.equal(r2.결과, '걸림', JSON.stringify(r2));
  assert.deepEqual(r2.걸림.map((x) => x.경로), ['g/index.html']);
  assert.match(r2.걸림[0].이유, /aria-required-children/);

  // r6 GA3: 공개본 390px axe 실패 + 새 JS 오류로 차단될 때 「모두 새것으로 봤다」 대신 제외 알림이 나간다
  const r3 = await 점검.점검하기({
    항목들: [항('g/index.html', '바꿈', 후보.get('g/index.html')), 항('n/index.html', '새', 후보.get('n/index.html'))],
    후보읽기: 판읽개(후보), 공개읽기: 판읽개(공개), 후보있나: (p) => 후보.has(p), env: 평시env,
    원격가능: () => true,
    원격열기: async ({ 후보포트, 공개포트, 토큰 }) => ({
      이름: '원격', 원격: true, 토큰, 주소맵: { 후보: `http://localhost:${후보포트}`, 공개본: `http://localhost:${공개포트}` },
      끊김: () => false, 닫기: async () => {},
    }),
    브라우저열기: async () => { throw new Error('로컬 크롬을 못 찾았다'); },
    브라우저재기: async (a) => {
      if (/\/n\/$/.test(a.주소)) return { 주소: a.주소, 실림: false, 오류: [], 콘솔: [], axe: {}, 문제: 'Page.navigate가 30초 안에 답하지 않았다' };
      const 공개판 = a.주소.includes(String(new URL(a.브라우저.주소맵.공개본).port));
      if (공개판) return { 주소: a.주소, 실림: true, 오류: [], 콘솔: [], axe: { 좁은: { 오류: 'axe 60초 초과' }, 넓은: { 어긴것: [] } }, 문제: null };
      return {
        주소: a.주소, 실림: true,
        오류: [{ 말: 'TypeError: 새 오류', 곳: '', 열쇠: 점검.열쇠로('TypeError: 새 오류'), 수: 1 }],
        콘솔: [], axe: { 좁은: { 어긴것: [치명] }, 넓은: { 어긴것: [] } }, 문제: null,
      };
    },
  });
  assert.equal(r3.결과, '걸림', JSON.stringify(r3));
  assert.ok(!r3.알림.some((x) => /모두 새것으로 봤다/.test(x.이유)), JSON.stringify(r3.알림));
  assert.ok(r3.알림.some((x) => /원격 확정 차단 판정에서 제외했다/.test(x.이유)), JSON.stringify(r3.알림));

  // r6 GA5: Fetch.enable이 실패하고 ssh가 종료 대기 안에 안 끝났으면 던진 오류에 e.ssh끝이 붙는다
  let 좀비;
  const 열림 = 원격.원격크롬열기({
    후보포트: 51001, 공개포트: 51002, 토큰: 'tok-fail', 일꾼서버: 켜진서버(), 기다림ms: 500,
    spawnImpl: () => {
      좀비 = 가짜ssh({ 자동답: false });
      // kill · stdin.end 뒤에도 즉시 exit를 내지 않는 지연 종료 ssh 모의
      좀비.kill = () => { 좀비.죽임++; return true; };
      좀비.stdin.removeAllListeners('finish');
      좀비.on('보냄', (m) => {
        if (m.method === 'Fetch.enable') 좀비.답({ id: m.id, error: { message: 'fetch disabled' } });
        if (m.method === 'Browser.close') 좀비.답({ id: m.id, result: {} });
      });
      return 좀비;
    },
  });
  await new Promise((r) => setImmediate(r));
  좀비.할당(42001, 51001); 좀비.할당(42002, 51002); 좀비.답({ __bridge: 'ready' });
  let 잡은오류 = null;
  try { await 열림; } catch (e) { 잡은오류 = e; }
  assert.ok(잡은오류 && /fetch disabled/.test(잡은오류.message), String(잡은오류));
  assert.ok(잡은오류.ssh끝 && typeof 잡은오류.ssh끝.then === 'function', 'r6 GA5: Fetch.enable 실패에도 미종료 ssh끝 Promise가 붙는다');
  좀비.끝(null, 'SIGKILL');
  await 잡은오류.ssh끝;
});

test('r7 GA1 · GA2 · 브리지 닫힘 전 수집한 새 쪽 오류 보존 및 단독 재측정 렌더러 멈춤 보존', async () => {
  const 후보 = new Map([['g/index.html', 쪽('<p>바꿈</p>')], ['n/index.html', 쪽('<p>새 쪽</p>')]]);
  const 공개 = new Map([['g/index.html', 쪽('<p>앞</p>')]]);

  // r7 GA1: 새 쪽에서 잡히지 않은 TypeError를 수집한 뒤 1440px 전환 중 원격 브리지가 닫히고 로컬 크롬도 못 열면 수집된 오류를 걸림으로 보존한다
  const r1 = await 점검.점검하기({
    항목들: [항('n/index.html', '새', 후보.get('n/index.html'))],
    후보읽기: 판읽개(후보), 공개읽기: 판읽개(new Map()), 후보있나: (p) => 후보.has(p), env: 평시env,
    원격가능: () => true,
    원격열기: async ({ 후보포트, 공개포트, 토큰 }) => ({
      이름: '원격', 원격: true, 토큰, 주소맵: { 후보: `http://localhost:${후보포트}`, 공개본: `http://localhost:${공개포트}` },
      끊김: () => true, 닫기: async () => {},
    }),
    브라우저열기: async () => { throw new Error('로컬 크롬을 못 찾았다'); },
    브라우저재기: async (a) => ({
      주소: a.주소, 실림: true,
      오류: [{ 말: 'TypeError: 1440 전환 전 수집된 오류', 곳: '/n/app.js:1', 열쇠: 점검.열쇠로('TypeError: 1440 전환 전 수집된 오류'), 수: 1 }],
      콘솔: [], axe: { 좁은: { 어긴것: [] } }, 문제: '원격 브리지가 닫혔다',
    }),
  });
  assert.equal(r1.결과, '걸림', JSON.stringify(r1));
  assert.deepEqual(r1.걸림.map((x) => x.경로), ['n/index.html']);
  assert.match(r1.걸림[0].이유, /1440 전환 전 수집된 오류/);

  // r7 GA2: 첫 측정 시간 초과 뒤 단독 재측정에서 렌더러가 멈추고(재시도 설명 꼬리 붙음), 이어진 공개본 재측정에서 브리지가 닫혀 로컬 크롬도 못 열면 차단을 보존한다
  let 끊김 = false;
  let 후보호출 = 0;
  let 공개호출 = 0;
  const r2 = await 점검.점검하기({
    항목들: [항('g/index.html', '바꿈', 후보.get('g/index.html'))],
    후보읽기: 판읽개(후보), 공개읽기: 판읽개(공개), 후보있나: (p) => 후보.has(p), env: 평시env,
    원격가능: () => true,
    원격열기: async ({ 후보포트, 공개포트, 토큰 }) => ({
      이름: '원격', 원격: true, 토큰, 주소맵: { 후보: `http://localhost:${후보포트}`, 공개본: `http://localhost:${공개포트}` },
      끊김: () => 끊김, 닫기: async () => {},
    }),
    브라우저열기: async () => { throw new Error('로컬 크롬을 못 찾았다'); },
    브라우저재기: async (a) => {
      const 공개판 = a.주소.includes(String(new URL(a.브라우저.주소맵.공개본).port));
      if (공개판) {
        공개호출++;
        if (공개호출 === 1) return { 주소: a.주소, 실림: true, 오류: [], 콘솔: [], axe: { 좁은: { 어긴것: [] }, 넓은: { 어긴것: [] } }, 문제: null };
        끊김 = true;
        return { 주소: a.주소, 실림: false, 오류: [], 콘솔: [], axe: {}, 문제: '원격 브리지가 닫혔다' };
      }
      후보호출++;
      if (후보호출 === 1) return { 주소: a.주소, 실림: false, 오류: [], 콘솔: [], axe: {}, 문제: 'Target.createBrowserContext가 30초 안에 답하지 않았다' };
      return { 주소: a.주소, 실림: false, 오류: [], 콘솔: [], axe: {}, 문제: '쪽이 무너졌다(렌더러 멈춤)', 페이지확정실패: true };
    },
  });
  assert.equal(r2.결과, '걸림', JSON.stringify(r2));
  assert.deepEqual(r2.걸림.map((x) => x.경로), ['g/index.html']);
  assert.match(r2.걸림[0].이유, /렌더러 멈춤.*혼자 한 번 더 재도/);
});
