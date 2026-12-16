'use strict';
// 발표물 첫 시안 확인(tools/발표물첫시안.js, 2026-12-06 회고 장부 15행) — 린트를 먼저 돌리고, 쪽별로 뜬 화면을 본보기 옵션과 함께 미학맹검 --매체 발표물로 넘긴다.
// 캡처는 크롬과 Playwright가 있을 때만 실제로 뜬다(없으면 건너뛴다). 넘기기 · 멈춤은 가짜 캡처와 가짜 맹검으로 본다. 바깥 눈은 부르지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 첫시안 = require('../tools/발표물첫시안.js');
const 맹검 = require('../tools/미학맹검.js');

const 덱 = path.join(__dirname, '..', 'docs', '발표물', '01_설명회_덱_16x9.html');
const 크롬 = 첫시안.크롬찾기();
const pw있음 = (() => { try { require.resolve('playwright'); return true; } catch { return false; } })();

function 임시(t, 이름) { const d = fs.mkdtempSync(path.join(os.tmpdir(), `첫시안-${이름}-`)); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; }
// 가짜 캡처 — 쪽마다 내용이 다른 작은 파일을 쓴다
const 가짜캡처 = (쪽수 = 2, 부름 = []) => async (html, 출력, 옵션) => {
  부름.push({ html, 출력, 옵션 });
  fs.mkdirSync(출력, { recursive: true });
  const 파일들 = Array.from({ length: 쪽수 }, (_, i) => { const f = path.join(출력, `쪽${String(i + 1).padStart(2, '0')}.png`); fs.writeFileSync(f, `쪽${i + 1}`); return f; });
  return { 파일들, 쪽수, 길: '가짜' };
};

test('인자: html 하나 · --쪽 쉼표 · --본보기 여럿 · --본보기창고(값 있음 · 없음) · --본보기없음은 본보기와 따로', () => {
  const o = 첫시안.인자(['a.html', '--쪽', '1,3', '--본보기', '만족=g.png', '--본보기', '지적=b.png', '--눈', 'gpt', '--참고', '참고 시안 → 카드 셋', '--이름', 'x', '--준비만']);
  assert.deepEqual([o.html, o.쪽, o.본보기, o.눈, o.참고, o.이름, o.준비만], ['a.html', [1, 3], ['만족=g.png', '지적=b.png'], 'gpt', ['참고 시안 → 카드 셋'], 'x', true]);
  assert.equal(첫시안.인자(['a.html', '--본보기창고']).본보기창고, true);
  assert.equal(첫시안.인자(['a.html', '--본보기창고', '--캡처만']).본보기창고, true);
  assert.equal(첫시안.인자(['a.html', '--본보기창고', '/창고']).본보기창고, '/창고');
  assert.throws(() => 첫시안.인자([]), /사용법/);
  assert.throws(() => 첫시안.인자(['a.html', 'b.html']), /하나만/);
  assert.throws(() => 첫시안.인자(['a.html', '--쪽', '0']), /쪽 번호/);
  assert.throws(() => 첫시안.인자(['a.html', '--본보기', '만족=g.png', '--본보기없음', '까닭']), /따로/);
  assert.throws(() => 첫시안.인자(['a.html', '--모름']), /모르는 인자/);
});

test('맹검인자짓기: 쪽마다 같은 중립 설명 · --매체 발표물 · 본보기 옵션 · --눈 · --준비만을 그대로 넘기고, 미학맹검이 그 인자를 받는다', () => {
  const o = 첫시안.인자(['a.html', '--본보기창고', '--본보기', '지적=b.png', '--눈', 'gpt', '--준비만', '--참고', '참고 시안 2장']);
  const 인자들 = 첫시안.맹검인자짓기(o, ['/x/쪽01.png', '/x/쪽02.png'], '덱-시험');
  assert.deepEqual(인자들.slice(0, 2), [`/x/쪽01.png::${첫시안.쪽설명}`, `/x/쪽02.png::${첫시안.쪽설명}`]);
  assert.equal(인자들[인자들.indexOf('--매체') + 1], '발표물');
  assert.ok(인자들[인자들.indexOf('--본보기창고') + 1].startsWith('--'), '기본 창고 뒤에는 그림이 오지 않는다(그림을 창고 폴더로 읽지 않게)');
  const m = 맹검.인자(인자들);
  assert.equal(m.본보기창고, true);
  assert.deepEqual(m.본보기.map((b) => b.구분), ['지적본']);
  assert.equal(맹검.발표물맹검(m), true);
  assert.deepEqual([m.눈, m.준비만, m.이름, m.참고], ['gpt', true, '덱-시험', ['참고 시안 2장']]);
  assert.deepEqual(m.그림.map((g) => g.설명), [첫시안.쪽설명, 첫시안.쪽설명]);
  const 폴더 = 첫시안.맹검인자짓기(첫시안.인자(['a.html', '--본보기창고', '/창고']), ['/x/쪽01.png'], 'n');
  assert.equal(맹검.인자(폴더).본보기창고, '/창고', '창고 폴더를 그대로 넘긴다');
  const 없음 = 첫시안.맹검인자짓기(첫시안.인자(['a.html', '--본보기없음', '첫 장표라 창고가 비었다']), ['/x/쪽01.png'], 'n');
  assert.equal(맹검.인자(없음).본보기없음, '첫 장표라 창고가 비었다');
});

test('흐름: 린트를 먼저 돌리고(위반은 경고, --엄격이면 멈춤), --캡처만은 맹검을 부르지 않으며, 아니면 뜬 쪽을 미학맹검에 넘겨 그 끝 코드를 돌려준다', async (t) => {
  const 찍힘 = [];
  t.mock.method(console, 'log', (...a) => 찍힘.push(a.join(' ')));
  const d = 임시(t, '흐름');
  const 나쁜 = path.join(d, '나쁜.html'); fs.writeFileSync(나쁜, '<!doctype html><html><body><p>Define</p></body></html>');
  const 캡처부름 = [], 맹검부름 = [];
  // 맹검 작업 폴더도 임시 폴더에 둔다. 기본 자리(공용 작업본의 .tmp/미학맹검)는 일꾼 서버처럼 공용 사본에 .gitignore가 풀려 있지 않으면
  // 올라가는 자리로 보여 쓰기 전 검사에서 멈춘다(이 시험이 보려는 흐름과 무관하다).
  const 손 = { 출력뿌리: path.join(d, '출력'), 맹검손: { 작업뿌리: path.join(d, 'tmp') }, 캡처: 가짜캡처(2, 캡처부름), 맹검: async (인자들) => { 맹검부름.push(인자들); return 1; } };
  assert.equal(await 첫시안.main([나쁜, '--엄격'], 손), 1);
  assert.equal(캡처부름.length, 0, '--엄격이면 쪽을 뜨지 않는다');
  assert.ok(찍힘.some((x) => /폐기 표기: Define/.test(x)));
  assert.equal(await 첫시안.main([나쁜, '--캡처만', '--이름', 'c1', '--쪽', '2'], 손), 0);
  assert.deepEqual(캡처부름[0].옵션.쪽, [2]);
  assert.equal(캡처부름[0].출력, path.join(d, '출력', 'c1'));
  assert.equal(맹검부름.length, 0, '--캡처만은 맹검을 부르지 않는다');
  assert.ok(찍힘.some((x) => /쪽01\.png/.test(x)));
  assert.equal(await 첫시안.main([덱, '--이름', 'c2', '--본보기', '만족=/x/g.png'], 손), 1, '미학맹검의 끝 코드를 돌려준다');
  const 넘김 = 맹검부름[0];
  assert.ok(넘김.includes('--매체') && 넘김.includes('발표물'));
  assert.ok(넘김.includes('만족=/x/g.png'));
  assert.equal(넘김.filter((a) => /쪽0\d\.png::/.test(a)).length, 2);
  await assert.rejects(첫시안.main([path.join(d, '없는.html')], 손), /없다/);
});

test('출력 자리가 공개 저장소에 올라가는 자리면 아무것도 뜨지 않고 멈춘다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 부름 = [];
  const 올라감 = path.join(__dirname, '_발표물첫시안_출력시험');
  await assert.rejects(첫시안.main([덱, '--출력', 올라감], { 캡처: 가짜캡처(1, 부름), 맹검: async () => 0 }), /저장소에 올라갈 수 있다/);
  assert.equal(부름.length, 0);
  assert.ok(!fs.existsSync(올라감));
});

test('미학맹검까지 — 뜬 쪽과 창고 본보기(발표물 첫 시안 칸)가 중립 번호로 한 대화에 섞이고 결과에 본보기목록이 남는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const d = 임시(t, '끝까지');
  const 받은 = [];
  const 뽑기 = (옵션) => {
    받은.push(옵션);
    fs.mkdirSync(옵션.판폴더, { recursive: true });
    const 항목 = [['만족 사례', '만족'], ['지적본', '지적']].map(([구분, 내용], i) => { const 파일 = path.join(옵션.판폴더, `본보기_0${i + 1}.png`); fs.writeFileSync(파일, 내용); return { 구분, 파일, 방향: null, 바뀐것: null, 번호: i + 1 }; });
    return { ok: true, 칸: 옵션.칸, 단계: '장표 첫 시안', 항목, 부족구분: ['참고 앱'] };
  };
  const 부름 = [];
  const 아르곤부르기 = async (작업들) => {
    부름.push(작업들);
    for (const w of 작업들) {
      const 낱장 = w.이.map((h) => ({ 번호: h.번호, 판정: h.본보기 === '지적본' ? '기각' : '그대로 냄', 점수: h.본보기 === '지적본' ? 3 : 8, 이해: '예', 약점: [], 강점: '' }));
      const 쌍 = [...w.지시.matchAll(/\((\d\d), (\d\d)\)/g)].map((m) => ({ 쌍: `${m[1]}-${m[2]}`, 고름: 낱장.find((x) => x.번호 === m[1]).점수 >= 낱장.find((x) => x.번호 === m[2]).점수 ? m[1] : m[2], 까닭: 'x' }));
      fs.writeFileSync(w.답, JSON.stringify({ 낱장, 쌍 }));
    }
    return '';
  };
  const 맹검손 = { 작업뿌리: path.join(d, 'tmp'), 격자: () => null, 줄꺼짐: () => null, 아르곤부르기, 본보기뽑기: 뽑기 };
  const 손 = { 출력뿌리: path.join(d, '출력'), 캡처: 가짜캡처(2), 맹검손 };
  assert.equal(await 첫시안.main([덱, '--이름', 'e1', '--본보기창고'], 손), 0);
  assert.equal(받은[0].칸, '발표물 첫 시안');
  assert.equal(부름[0].length, 1, '쪽 둘 + 본보기 둘 = 한 대화 4장');
  assert.equal(부름[0][0].번호들.length, 4);
  assert.doesNotMatch(부름[0][0].지시, /본보기|만족|지적본|쪽0\d/);
  const 결과 = JSON.parse(fs.readFileSync(path.join(d, 'tmp', 'e1', '결과.json'), 'utf8'));
  assert.equal(결과.낱장.length, 2);
  assert.deepEqual(결과.본보기목록.map((x) => x.구분).sort(), ['만족 사례', '지적본']);
  assert.equal(결과.본보기견줌.역전경고, false);
});

test('실제 캡처 — 정본 덱의 쪽 상자를 쪽별 PNG로 뜬다(--쪽으로 고른 쪽만)', { skip: 크롬 && pw있음 ? false : '크롬이나 Playwright가 없다', timeout: 120_000 }, async (t) => {
  const d = 임시(t, '캡처');
  const r = await 첫시안.캡처(덱, d, { 쪽: [1, 2] });
  assert.deepEqual(r.파일들.map((f) => path.basename(f)), ['쪽01.png', '쪽02.png']);
  assert.ok(r.쪽수 >= 2);
  for (const f of r.파일들) {
    const b = fs.readFileSync(f);
    assert.deepEqual([...b.subarray(1, 4)], [0x50, 0x4e, 0x47]);
    const [w, h] = [b.readUInt32BE(16), b.readUInt32BE(20)];
    assert.ok(w > h && w >= 800, `16:9 쪽 상자여야 한다(${w}×${h})`);
  }
  await assert.rejects(첫시안.캡처(덱, path.join(d, '없는쪽'), { 쪽: [999] }), /없는 쪽/);
});

/* ── GPT 6.2 교차 검수(retro-compare-grade-20261207) 회귀 ── */

const { spawnSync } = require('node:child_process');
const 도구 = path.join(__dirname, '..', 'tools', '발표물첫시안.js');
// 가짜 Playwright — evaluate(쪽찾기소스)는 상자들을, screenshot은 작은 파일을 쓴다
const 가짜pw = (상자들, 찍음 = []) => ({ chromium: { launch: async () => ({
  newPage: async () => ({ goto: async () => {}, evaluate: async (src) => (typeof src === 'string' ? 상자들 : true), screenshot: async ({ path: f }) => { 찍음.push(f); fs.writeFileSync(f, 'png'); } }),
  close: async () => {},
}) } });
const 상자 = (i) => ({ x: 0, y: i * 900, 너비: 1600, 높이: 900 });
function 임시저장소(t, 무시글) {
  const d = 임시(t, '저장소');
  const r = spawnSync('git', ['init', '-q', d], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  fs.writeFileSync(path.join(d, '.gitignore'), 무시글);
  return d;
}
const 쪽html = (t, 몸) => { const d = 임시(t, 'html'); const f = path.join(d, '덱.html'); fs.writeFileSync(f, `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}</style></head><body>${몸}</body></html>`); return f; };

test('GB1 — 쓸 쪽 파일을 모두 쓰기 전에 묻는다: 쪽01만 무시되고 쪽02는 올라가는 자리면 --쪽 2 --캡처만도, 쪽 수를 안 뒤의 전체 캡처도 아무것도 쓰지 않고 거절한다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 저장소 = 임시저장소(t, 'out/쪽01.png\n');
  const 출력 = path.join(저장소, 'out');
  // 미리 아는 쪽(--쪽 2) — 캡처를 부르기 전에 거절
  const 부름 = [];
  await assert.rejects(첫시안.main([덱, '--출력', 출력, '--쪽', '2', '--캡처만'], { 캡처: 가짜캡처(2, 부름) }), /저장소에 올라갈 수 있다/);
  assert.equal(부름.length, 0, '캡처를 부르지 않았다');
  assert.ok(!fs.existsSync(출력), '아무것도 쓰지 않는다');
  // 쪽 수를 모르는 전체 캡처 — 쪽01은 무시돼 앞 검사는 지나가도, 쪽 상자 둘을 안 뒤 쪽01 · 쪽02를 함께 물어 한 장도 쓰지 않는다
  const 찍음 = [];
  await assert.rejects(첫시안.main([덱, '--출력', 출력, '--캡처만'], { 캡처옵션: { pw: 가짜pw([상자(0), 상자(1)], 찍음), 크롬: 'chrome-가짜' } }), /저장소에 올라갈 수 있다/);
  assert.deepEqual(찍음, [], '한 장도 찍지 않았다');
  assert.ok(!fs.existsSync(출력), '출력 폴더도 만들지 않는다');
  // 둘 다 무시되면 쓴다
  fs.writeFileSync(path.join(저장소, '.gitignore'), 'out/\n');
  assert.equal(await 첫시안.main([덱, '--출력', 출력, '--캡처만'], { 캡처옵션: { pw: 가짜pw([상자(0), 상자(1)], 찍음), 크롬: 'chrome-가짜' } }), 0);
  assert.deepEqual(fs.readdirSync(출력).sort(), ['쪽01.png', '쪽02.png']);
});

test('GB1 — 올라가는 자리 검사 도구를 못 부르면 통과시키지 않고 멈춘다(fail-closed)', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 밖 = path.join(임시(t, '밖'), 'out');
  assert.throws(() => 첫시안.출력자리확인([path.join(밖, '쪽01.png')], () => { throw new Error('모듈 없음'); }), /검사 도구.*부르지 못해 쓰지 않는다/);
  assert.throws(() => 첫시안.출력자리확인([path.join(밖, '쪽01.png')], () => ({})), /검사 도구.*없어 쓰지 않는다/);
  const 부름 = [];
  await assert.rejects(첫시안.main([덱, '--출력', 밖, '--캡처만'], { 캡처: 가짜캡처(1, 부름), 검사불러오기: () => { throw new Error('모듈 없음'); } }), /부르지 못해 쓰지 않는다/);
  assert.equal(부름.length, 0);
  assert.ok(!fs.existsSync(밖));
});

test('GB4 — --쪽을 줬는데 Playwright가 없거나 쪽 상자를 못 찾거나 없는 쪽이면 쪽01 한 장으로 바꾸지 않고 멈춘다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 밖 = path.join(임시(t, '밖'), 'out');
  const 찍음 = [];
  await assert.rejects(첫시안.캡처(덱, 밖, { 쪽: [2], pw: null, 크롬: 'chrome-가짜' }), /Playwright가 있어야 한다/);
  await assert.rejects(첫시안.캡처(덱, 밖, { 쪽: [2], pw: 가짜pw([], 찍음), 크롬: 'chrome-가짜' }), /쪽 상자를 찾지 못했다/);
  await assert.rejects(첫시안.캡처(덱, 밖, { 쪽: [2], pw: 가짜pw([상자(0)], 찍음), 크롬: 'chrome-가짜' }), /없는 쪽/);
  assert.deepEqual(찍음, []);
  assert.ok(!fs.existsSync(밖), '아무 파일도 쓰지 않는다');
  await assert.rejects(첫시안.main([덱, '--출력', 밖, '--쪽', '2', '--캡처만'], { 캡처옵션: { pw: null, 크롬: 'chrome-가짜' } }), /Playwright/);
  // --쪽이 없으면 예전처럼 페이지 전체 한 장
  const r = await 첫시안.캡처(덱, 밖, { pw: 가짜pw([], 찍음), 크롬: 'chrome-가짜' });
  assert.deepEqual(r.파일들.map((f) => path.basename(f)), ['쪽01.png']);
});

test('GB4 — 실제 명령: 쪽 상자가 없는 HTML에 --쪽 2를 주면 0이 아닌 끝 코드로 멈추고 파일을 내지 않는다', { skip: 크롬 && pw있음 ? false : '크롬이나 Playwright가 없다', timeout: 120_000 }, (t) => {
  const html = 쪽html(t, '<p>쪽 표식도 넘침 상자도 없는 글</p>');
  const 밖 = path.join(임시(t, '밖'), 'out');
  const r = spawnSync(process.execPath, [도구, html, '--출력', 밖, '--쪽', '2', '--캡처만'], { encoding: 'utf8', timeout: 110_000 });
  assert.notEqual(r.status, 0, r.stdout);
  assert.match(r.stderr, /쪽 상자를 찾지 못했다/);
  assert.ok(!fs.existsSync(밖) || !fs.readdirSync(밖).some((f) => f.endsWith('.png')), '쪽 파일이 없다');
});

test('GB5 — .slide 두 장 가운데 첫 장에 overflow: hidden 카드가 있어도 명시 표식을 먼저 보아 정확히 2쪽을 뜬다', { skip: 크롬 && pw있음 ? false : '크롬이나 Playwright가 없다', timeout: 120_000 }, async (t) => {
  const 장 = (글, 속 = '') => `<section class="slide" style="width:1600px;height:900px;position:relative;background:#fff">${속}<h1>${글}</h1></section>`;
  const html = 쪽html(t, 장('첫 장', '<div class="card" style="overflow:hidden;width:400px;height:300px;background:#eee">카드</div>') + 장('둘째 장'));
  const 밖 = 임시(t, '쪽');
  const r = await 첫시안.캡처(html, 밖);
  assert.equal(r.쪽수, 2);
  assert.deepEqual(r.파일들.map((f) => path.basename(f)), ['쪽01.png', '쪽02.png']);
  for (const f of r.파일들) { const b = fs.readFileSync(f); assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1600, 900], '카드가 아니라 쪽 전체'); }
});

/* ── GPT 6.2 2차 교차 검수(retro-compare-grade-20261207-r2) 회귀 — GA5 · GA6 · GA9 ── */

test('GA5(r2) — <body class="page"> 안에 1600×900 .slide 두 장이면 body를 쪽으로 보지 않고 2쪽을 뜨며 --쪽 2도 뜬다', { skip: 크롬 && pw있음 ? false : '크롬이나 Playwright가 없다', timeout: 120_000 }, async (t) => {
  const d = 임시(t, 'html');
  const html = path.join(d, '덱.html');
  const 장 = (글) => `<div class="slide" style="width:1600px;height:900px;position:relative;background:#fff"><div class="card" style="overflow:hidden;width:400px;height:300px;background:#eee">카드</div><h1>${글}</h1></div>`;
  fs.writeFileSync(html, `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}</style></head><body class="page">${장('첫 장')}${장('둘째 장')}</body></html>`);
  const 밖 = 임시(t, '쪽');
  const r = await 첫시안.캡처(html, 밖);
  assert.equal(r.쪽수, 2, 'body가 아니라 두 .slide');
  assert.deepEqual(r.파일들.map((f) => path.basename(f)), ['쪽01.png', '쪽02.png']);
  for (const f of r.파일들) { const b = fs.readFileSync(f); assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1600, 900], '쪽 전체'); }
  const 밖2 = 임시(t, '쪽2');
  const r2 = await 첫시안.캡처(html, 밖2, { 쪽: [2] });
  assert.deepEqual(r2.파일들.map((f) => path.basename(f)), ['쪽02.png']);
  const b = fs.readFileSync(r2.파일들[0]);
  assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1600, 900]);
});

test('GA6(r2) — 사전 검사 목록에 결과_opus.json · 결과_opus.md가 들고, 그 둘만 올라가는 자리여도 아무것도 뜨지 않고 멈춘다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 목록 = 첫시안.맹검쓸파일('덱-x', { 맹검손: { 작업뿌리: '/작업' } }).map((f) => path.basename(f));
  assert.ok(목록.includes('결과_opus.json') && 목록.includes('결과_opus.md'));
  const 저장소 = 임시저장소(t, 'out/\nwork/*/*\n!work/*/결과_opus.json\n');
  const 출력 = path.join(저장소, 'out');
  const 부름 = [], 맹검부름 = [];
  await assert.rejects(첫시안.main([덱, '--출력', 출력, '--이름', 'x', '--눈', 'opus'], { 캡처: 가짜캡처(1, 부름), 맹검: async (a) => { 맹검부름.push(a); return 4; }, 맹검손: { 작업뿌리: path.join(저장소, 'work') } }), /저장소에 올라갈 수 있다/);
  assert.equal(부름.length, 0);
  assert.equal(맹검부름.length, 0);
  assert.ok(!fs.existsSync(출력));
});

test('GA9(r2) — --눈 opus 안내의 --받기 명령은 실제 작업 폴더 전체 경로와 이름을 따옴표로 감싸고, 설명은 다른 줄에 둔다', async (t) => {
  const 찍힘 = [];
  t.mock.method(console, 'log', (...a) => 찍힘.push(a.join(' ')));
  const d = 임시(t, '빈칸');
  const 작업뿌리 = path.join(d, '맹검 작업');
  const 손 = { 출력뿌리: path.join(d, '출력'), 캡처: 가짜캡처(1), 맹검: async () => 4, 맹검손: { 작업뿌리 } };
  assert.equal(await 첫시안.main([덱, '--이름', '덱 첫 시안', '--눈', 'opus'], 손), 4);
  const 글 = 찍힘.find((x) => x.startsWith('Opus 답을 받은 뒤'));
  assert.ok(글, 찍힘.join('\n'));
  const 줄 = 글.split('\n');
  const 명령 = 줄.find((x) => x.includes('--받기'));
  assert.equal(명령.trim(), `node tools/미학맹검.js --눈 opus --받기 "${path.join(작업뿌리, '덱 첫 시안')}" --이름 "덱 첫 시안"`);
  assert.ok(!명령.includes('('), '괄호 설명은 같은 줄에 붙지 않는다');
  assert.ok(줄.some((x) => /^\s*\(발표물은 편이 없어/.test(x)));
});

/* ── GPT 6.2 3차 교차 검수(retro-compare-grade-20261207-r3) 회귀 — GA3 · GA5 ── */

test('GA3(r3) — 1600×900 .slide 안에 .sheet와 [data-page]가 겹겹이 든 한 장이면 바깥 .slide 전체 한 장을 뜬다', { skip: 크롬 && pw있음 ? false : '크롬이나 Playwright가 없다', timeout: 120_000 }, async (t) => {
  const html = 쪽html(t, '<div class="slide" style="width:1600px;height:900px;position:relative;background:#fff"><div class="sheet" style="width:800px;height:450px;background:#eee"><div data-page style="width:400px;height:200px;background:#ddd">안</div></div></div>');
  const 밖 = 임시(t, '쪽');
  const r = await 첫시안.캡처(html, 밖);
  assert.equal(r.쪽수, 1, '.slide 한 장');
  assert.deepEqual(r.파일들.map((f) => path.basename(f)), ['쪽01.png']);
  const b = fs.readFileSync(r.파일들[0]);
  assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1600, 900], '안쪽 .sheet가 아니라 .slide 전체');
});

test('GA5(r3) — 결과_opus.md만 Git 추적 중이면 --눈 아르곤은 막지 않고, --눈 opus는 뜨기 전에 막는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  assert.ok(!첫시안.맹검쓸파일('덱-x', { 맹검손: { 작업뿌리: '/작업' } }, '아르곤').some((f) => /결과_opus\./.test(f)));
  const 저장소 = 임시저장소(t, 'out/\nwork/*/*\n!work/*/결과_opus.md\n');
  const 추적 = path.join(저장소, 'work', 'x', '결과_opus.md');
  fs.mkdirSync(path.dirname(추적), { recursive: true });
  fs.writeFileSync(추적, '옛 결과\n');
  assert.equal(spawnSync('git', ['-C', 저장소, 'add', '-f', 'work/x/결과_opus.md'], { encoding: 'utf8' }).status, 0);
  const 손 = (부름, 맹검부름) => ({ 캡처: 가짜캡처(1, 부름), 맹검: async (a) => { 맹검부름.push(a); return 0; }, 맹검손: { 작업뿌리: path.join(저장소, 'work') } });
  const 출력 = path.join(저장소, 'out');
  const 부름 = [], 맹검부름 = [];
  assert.equal(await 첫시안.main([덱, '--출력', 출력, '--이름', 'x', '--눈', '아르곤'], 손(부름, 맹검부름)), 0);
  assert.equal(부름.length, 1, '아르곤은 쓰지 않는 결과_opus.md로 막히지 않는다');
  assert.equal(맹검부름.length, 1);
  const 부름2 = [], 맹검부름2 = [];
  // 출력은 무시되는 out/ 그대로 — 쪽 파일이 아니라 추적 중인 결과_opus.md 때문에 막혀야 한다(GPT 6.2 4차 GA4)
  await assert.rejects(첫시안.main([덱, '--출력', 출력, '--이름', 'x', '--눈', 'opus'], 손(부름2, 맹검부름2)), (e) => {
    assert.match(e.message, /저장소에 올라갈 수 있다/);
    assert.match(e.message, /결과_opus\.md/, e.message);
    assert.doesNotMatch(e.message, /쪽01\.png/, e.message);
    return true;
  });
  assert.equal(부름2.length, 0);
  assert.equal(맹검부름2.length, 0);
});

/* ── GPT 6.2 4차 교차 검수(retro-compare-grade-20261207-r4) 회귀 — GA1 ── */

test('GA1(r4) — .page > .sheet > (1600×900 .slide 두 장) 다단 그릇이면 바깥 .page · .sheet를 모두 빼고 2쪽을 뜨며 --쪽 2도 뜬다', { skip: 크롬 && pw있음 ? false : '크롬이나 Playwright가 없다', timeout: 120_000 }, async (t) => {
  const 장 = (글) => `<div class="slide" style="width:1600px;height:900px;position:relative;background:#fff"><h1>${글}</h1></div>`;
  const html = 쪽html(t, `<div class="page"><div class="sheet">${장('첫 장')}${장('둘째 장')}</div></div>`);
  const 밖 = 임시(t, '쪽');
  const r = await 첫시안.캡처(html, 밖);
  assert.equal(r.쪽수, 2, '.page 한 장으로 합치지 않고 두 .slide');
  assert.deepEqual(r.파일들.map((f) => path.basename(f)), ['쪽01.png', '쪽02.png']);
  for (const f of r.파일들) { const b = fs.readFileSync(f); assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1600, 900], '쪽 전체'); }
  const 밖2 = 임시(t, '쪽2');
  const r2 = await 첫시안.캡처(html, 밖2, { 쪽: [2] });
  assert.deepEqual(r2.파일들.map((f) => path.basename(f)), ['쪽02.png']);
  const b = fs.readFileSync(r2.파일들[0]);
  assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1600, 900]);
});

/* ── GPT 6.2 5차 교차 검수(retro-compare-grade-20261207-r5) 회귀 — GA1 ── */

const 그림크기 = (f) => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const 패널장 = (sheet) => `<div class="slide" style="width:1600px;height:900px;position:relative;background:#fff"><div class="sheet" style="${sheet};display:flex;background:#eee"><div data-page style="width:400px;height:200px;background:#ddd">패널 1</div><div data-page style="width:400px;height:200px;background:#ccc">패널 2</div></div><h1>첫 장</h1></div>`;
const 둘째장 = '<div class="slide" style="width:1600px;height:900px;position:relative;background:#06c"><h1>둘째 장</h1></div>';

async function 두쪽확인(t, html, 뜻) {
  const 밖 = 임시(t, '쪽');
  const r = await 첫시안.캡처(html, 밖);
  assert.equal(r.쪽수, 2, `${뜻}: 패널 둘을 따로 쪽으로 보지 않고 .slide 두 장`);
  assert.deepEqual(r.파일들.map((f) => path.basename(f)), ['쪽01.png', '쪽02.png']);
  for (const f of r.파일들) assert.deepEqual(그림크기(f), [1600, 900], `${뜻}: 쪽 전체`);
  const 밖2 = 임시(t, '쪽2');
  const r2 = await 첫시안.캡처(html, 밖2, { 쪽: [2] });
  assert.deepEqual(r2.파일들.map((f) => path.basename(f)), ['쪽02.png']);
  assert.deepEqual(그림크기(r2.파일들[0]), [1600, 900]);
  const 둘째 = fs.readFileSync(r2.파일들[0]);
  assert.ok(둘째.equals(fs.readFileSync(r.파일들[1])), `${뜻}: --쪽 2는 둘째 .slide를 뜬다`);
  assert.ok(!둘째.equals(fs.readFileSync(r.파일들[0])), `${뜻}: --쪽 2가 첫 장이 아니다`);
}

for (const [이름, sheet] of [['꼭 맞는 800×200', 'width:800px;height:200px'], ['꽉 찬 1600×900', 'width:1600px;height:900px']]) {
  test(`GA1(r5) — 첫 .slide의 .sheet(${이름}) 안에 400×200 [data-page] 패널 둘이 있어도 .slide 두 장을 2쪽으로 뜨고 --쪽 2는 둘째 .slide다`, { skip: 크롬 && pw있음 ? false : '크롬이나 Playwright가 없다', timeout: 120_000 }, async (t) => {
    await 두쪽확인(t, 쪽html(t, 패널장(sheet) + 둘째장), 이름);
  });
}

test('GA1(r5) — .page > .sheet > (패널 둘을 품은 첫 .slide, 둘째 .slide)면 바깥 .page · .sheet만 빼고 2쪽을 뜬다', { skip: 크롬 && pw있음 ? false : '크롬이나 Playwright가 없다', timeout: 120_000 }, async (t) => {
  await 두쪽확인(t, 쪽html(t, `<div class="page"><div class="sheet">${패널장('width:800px;height:200px')}${둘째장}</div></div>`), '다단 그릇');
});
