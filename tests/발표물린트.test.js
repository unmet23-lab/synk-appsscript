'use strict';
// 발표물린트(tools/발표물린트.js) — 모듈로 내보내는 lint · findChrome(발표물첫시안.js가 쓴다)과, 내보내기를 더해도 CLI가 그대로인지 본다(2026-12-06).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 도구 = path.join(__dirname, '..', 'tools', '발표물린트.js');
const 덱 = path.join(__dirname, '..', 'docs', '발표물', '01_설명회_덱_16x9.html');
const 린트 = require(도구);

test('모듈: lint · findChrome · main을 내보내고, 불러오기만 해서는 CLI가 돌지 않는다', () => {
  for (const k of ['lint', 'findChrome', 'main', '넘침']) assert.equal(typeof 린트[k], 'function', k);
  const r = spawnSync(process.execPath, ['-e', `require(${JSON.stringify(도구)}); console.log('불러옴')`], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '불러옴', '불러올 때 아무것도 찍지 않고 끝내지 않는다');
});

test('findChrome은 브랜드렌더린트와 같은 판정을 돌려준다(경로 목록을 두 곳에 두지 않는다)', () => {
  assert.equal(린트.findChrome(), require('../tools/브랜드렌더린트.js').findChrome());
});

test('lint — 정본 덱은 위반이 없고, 폐기 표기 · @page 없는 파일은 위반을 낸다', (t) => {
  const 깨끗 = 린트.lint(덱);
  assert.deepEqual(깨끗.bad, []);
  assert.ok(깨끗.info.length);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '발표물린트-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 나쁜 = path.join(d, '나쁜.html');
  fs.writeFileSync(나쁜, '<!doctype html><html><head><style>p{color:#000}</style></head><body><p>Define 감응력</p></body></html>');
  const r = 린트.lint(나쁜);
  assert.ok(r.bad.some((b) => /폐기 표기: Define, 감응력/.test(b)));
  assert.ok(r.bad.some((b) => /@page 용지 선언 없음/.test(b)));
});

test('12-14 정본의 공개 부서 PULSE와 STUDIOS는 걸지 않고, 옛 이름 SYNK STUDIO는 그대로 건다(2026-12-19)', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '발표물린트-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 쓰기 = (이름, 글) => {
    const f = path.join(d, 이름);
    fs.writeFileSync(f, `<!doctype html><html><head><style>@page{size:338.667mm 190.5mm}</style></head><body><p>${글}</p></body></html>`);
    return 린트.lint(f).bad;
  };
  const 이름규칙 = (bad) => bad.filter((b) => /비노출|옛 이름/.test(b));
  assert.deepEqual(이름규칙(쓰기('부서.html', 'SYNK PULSE 앱으로 광고를 맡기고, STUDIOS가 콘텐츠를 만듭니다.')), []);
  assert.deepEqual(이름규칙(쓰기('옛이름.html', 'SYNK STUDIO 광고 제작')), ['옛 이름: SYNK STUDIO — 2026-09-07 에 SYNK PULSE 로 갈았다(계보 v1.5 부록 6)']);
});

test('외부 자원: 누르는 링크(https · mailto)는 걸지 않고, 불러오는 자원과 상대 경로 링크는 건다(2026-12-19)', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '발표물린트-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 자원 = (이름, 머리, 몸) => {
    const f = path.join(d, 이름);
    fs.writeFileSync(f, `<!doctype html><html><head>${머리}<style>@page{size:338.667mm 190.5mm}</style></head><body>${몸}</body></html>`);
    return 린트.lint(f).bad.filter((b) => /^외부 자원/.test(b));
  };
  assert.deepEqual(자원('링크.html', '', '<a class="go" href="https://synk.im/reserve/?lang=mn&amp;from=x">synk.im/reserve</a><a href="mailto:hello@synk.im">문의</a><a href="#끝">끝</a>'), []);
  assert.deepEqual(자원('그림.html', '', '<a href="https://synk.im/"><img alt="" src="https://synk.im/a.png"></a>'), ['외부 자원: https://synk.im/a.png']);
  assert.deepEqual(자원('틀.html', '', '<iframe src="https://synk.im/"></iframe>'), ['외부 자원: https://synk.im/']);
  assert.deepEqual(자원('상대.html', '', '<a href="다음.html">다음</a>'), ['외부 자원: 다음.html']);
});

test('CLI는 그대로 — 인자 없으면 2와 사용법, 위반이면 1과 🔴, 깨끗하면 0과 ✅', (t) => {
  const 없음 = spawnSync(process.execPath, [도구], { encoding: 'utf8' });
  assert.equal(없음.status, 2);
  assert.match(없음.stderr, /사용법: node tools\/발표물린트\.js/);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '발표물린트CLI-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 나쁜 = path.join(d, '나쁜.html');
  fs.writeFileSync(나쁜, '<!doctype html><html><body><p>Pretendard</p></body></html>');
  const 빨강 = spawnSync(process.execPath, [도구, 나쁜], { encoding: 'utf8' });
  assert.equal(빨강.status, 1);
  assert.match(빨강.stdout, /🔴 .*나쁜\.html/);
  const 초록 = spawnSync(process.execPath, [도구, 덱], { encoding: 'utf8' });
  assert.equal(초록.status, 0, 초록.stdout + 초록.stderr);
  assert.match(초록.stdout, /✅ /);
});
