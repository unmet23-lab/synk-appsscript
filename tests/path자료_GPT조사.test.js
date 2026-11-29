'use strict';
// PATH 자료 GPT 조사 시험(2026-11-30). 실제 GPT는 부르지 않는다 — main의 덮개로 부르기 · 현재자료를 바꾼다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 지 = require('../tools/path자료/GPT조사.js');
const 감 = require('../tools/path자료/카본조사.js');
const 카 = require('../tools/수요스캔/카본조사.js');

function 임시뿌리() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'path-gpt-test-'));
  const 앞 = process.env.SYNK_PATH_REFRESH_ROOT;
  process.env.SYNK_PATH_REFRESH_ROOT = d;
  return { d, 끝: () => { if (앞 === undefined) delete process.env.SYNK_PATH_REFRESH_ROOT; else process.env.SYNK_PATH_REFRESH_ROOT = 앞; fs.rmSync(d, { recursive: true, force: true }); } };
}
const 조용히 = async (f) => { const 로그 = console.log; console.log = () => {}; try { return await f(); } finally { console.log = 로그; } };

test('인자 — 「전부」는 네 갈래, 회차 05 · 17은 꼴이 저절로, 그 밖은 --꼴(기본 05)', () => {
  const a = 지.인자(['--갈래', '전부', '--회차', '17', '--날짜', '2026-11-30']);
  assert.deepEqual(a.갈래들, ['대학', '일자리', '비자', '소식']);
  assert.equal(a.꼴, '17');
  assert.equal(지.인자(['--갈래', '대학', '--회차', '시험']).꼴, '05');
  assert.equal(지.인자(['--갈래', '대학', '--회차', '시험', '--꼴', '17']).꼴, '17');
  assert.throws(() => 지.인자(['--갈래', '공고', '--회차', '05']), /갈래는/);
  assert.throws(() => 지.인자(['--갈래', '대학']), /--회차/);
  assert.throws(() => 지.인자(['--갈래', '대학', '--회차', '시험', '--꼴', '08']), /05 · 17/);
  assert.throws(() => 지.인자(['--갈래', '대학', '--회차', '05', '--날짜', '11-30']), /날짜/);
});

test('지시문 — 카본 딥리서치와 같은 글에 GPT 꼬리만 붙는다', () => {
  const 글 = 지.지시문('대학', '05', '05', '2026-11-30', '앱 값 요약');
  카.설정쓰기(감.PATH설정('대학', '앱 값 요약'));
  let 카본글;
  try {
    const 기간 = 카.회차기간('2026-11-30', '대학-05', '05');
    카본글 = 카.지시문채우기(fs.readFileSync(path.join(__dirname, '..', 'tools', 'path자료', '지시문', '대학.md'), 'utf8'),
      { 기간시작: 기간.기간시작, 기간끝: 기간.기간끝, 앞회차: 기간.앞회차글, 날짜: '2026-11-30', 회차: '대학-05', 현재자료: '앱 값 요약' });
  } finally { 카.설정쓰기(null); }
  assert.equal(글, `${카본글} ${지.꼬리}`);
  assert.match(글, /앞 조사\(2026년 11월 29일 17시 회차\)/);
  assert.doesNotMatch(글, /\{\{/);
  // 카본 쪽 설정을 기본(수요 스캔)으로 되돌려 둔다
  assert.equal(카.회차꼴('08'), '08');
});

test('codex 인자 — 읽기 전용 · 웹 검색 live · 모델과 추론 · 표준입력 지시문', () => {
  const a = 지.codex인자('C:/방', 'C:/방/답.md');
  assert.match(a[0], /codex계정\.js$/);
  assert.deepEqual(a.slice(1, 3), ['exec', '--skip-git-repo-check']);
  const i = (x) => a.indexOf(x);
  assert.equal(a[i('-s') + 1], 'read-only');
  assert.equal(a[i('-m') + 1], 지.GPT조사모델.모델);
  assert.ok(a.includes('web_search="live"'));
  assert.ok(a.includes(`model_reasoning_effort="${지.GPT조사모델.추론}"`));
  assert.equal(a[i('-o') + 1], 'C:/방/답.md');
  assert.equal(a[a.length - 1], '-');
});

test('표 세기 — 구분 줄만 센다', () => {
  const 답 = '| a | b |\n|---|---|\n| 1 | 2 |\n\n글 --- 글\n\n|:--|--:|\n|x|y|\n';
  assert.equal(지.표세기(답), 2);
  assert.equal(지.표세기('표 없음'), 0);
});

test('main — 받은 답을 갈래 파일로 쓰고 기록하며, 이미 받은 갈래는 다시 부르지 않는다', async () => {
  const t = 임시뿌리();
  try {
    let 부른수 = 0;
    const 덮개 = { 현재자료: async (g) => `${g} 값`, 부르기: async (글) => { 부른수 += 1; return { 답글: `| 칸 | 값 |\n|---|---|\n| ${글.slice(0, 6)} | 1 |\n`, 초: 120 }; } };
    const c = await 조용히(() => 지.main(['--갈래', '전부', '--회차', '05', '--날짜', '2026-11-30'], 덮개));
    assert.equal(c, 0);
    assert.equal(부른수, 4);
    const 대학 = fs.readFileSync(지.결과경로('2026-11-30', '대학', '05'), 'utf8');
    assert.match(대학, /^# PATH 대학 GPT 조사 — 2026-11-30 05/);
    assert.match(대학, /## 보낸 지시문\n\n몽골 학생이 한국 대학에/);
    const 기록 = fs.readFileSync(path.join(t.d, '2026-11-30', '기록.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(기록.length, 4);
    assert.ok(기록.every((r) => r.곳 === 'GPT조사' && r.결과 === '받음' && r.표 === 1));
    // 같은 회차를 다시 부르면 건너뛴다
    const c2 = await 조용히(() => 지.main(['--갈래', '대학', '--회차', '05', '--날짜', '2026-11-30'], 덮개));
    assert.equal(c2, 0);
    assert.equal(부른수, 4);
    // --다시는 다시 부른다
    await 조용히(() => 지.main(['--갈래', '대학', '--회차', '05', '--날짜', '2026-11-30', '--다시'], 덮개));
    assert.equal(부른수, 5);
  } finally { t.끝(); }
});

test('main — 한 갈래가 막히면 끝 코드 3, 막힌 갈래는 파일 없이 기록만', async () => {
  const t = 임시뿌리();
  try {
    const 덮개 = {
      현재자료: async () => '값',
      부르기: async (글) => (/유학 비자/.test(글) ? { 막힘: '한도', 까닭: '굽기 계정이 모두 막힘', 초: 3 } : /일할 수 있는/.test(글) ? { 답글: '  ', 초: 5 } : { 답글: '답', 초: 60 }),
    };
    const c = await 조용히(() => 지.main(['--갈래', '전부', '--회차', '17', '--날짜', '2026-11-30'], 덮개));
    assert.equal(c, 3);
    assert.ok(!fs.existsSync(지.결과경로('2026-11-30', '비자', '17')));
    assert.ok(!fs.existsSync(지.결과경로('2026-11-30', '일자리', '17')));
    assert.ok(fs.existsSync(지.결과경로('2026-11-30', '소식', '17')));
    const 기록 = fs.readFileSync(path.join(t.d, '2026-11-30', '기록.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const 비자 = 기록.find((r) => r.회차 === '비자-17');
    assert.equal(비자.결과, '못 받음');
    assert.equal(비자.막힘, '한도');
    assert.equal(기록.find((r) => r.회차 === '일자리-17').까닭, '빈 답');
  } finally { t.끝(); }
});
