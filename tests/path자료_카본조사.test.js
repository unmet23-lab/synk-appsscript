'use strict';
// PATH 자료 딥리서치 감싸개 시험(2026-11-27). 카본조사.js에 갈래 설정이 없으면(얹기 전) 건너뛴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// 수요 스캔의 카본조사.js는 다른 세션이 아직 origin에 올리지 않았다(11-29). 없으면 그 도구가 필요한 시험만 건너뛴다.
let 카 = null;
try { 카 = require('../tools/수요스캔/카본조사.js'); } catch { /* 아직 없다 */ }
const 감 = require('../tools/path자료/카본조사.js');
const 설정있음 = !!(카 && 카.기본설정);
const 시 = (ms) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });

test('인자 — 갈래와 회차를 「<갈래>-<회차>」 회차 키와 꼴로 바꾼다', () => {
  assert.deepEqual(감.인자바꾸기(['보내기', '--갈래', '대학', '--회차', '05']).argv, ['보내기', '--회차', '대학-05', '--꼴', '05']);
  assert.deepEqual(감.인자바꾸기(['보내기', '--갈래', '소식', '--회차', '시험', '--꼴', '17']).argv, ['보내기', '--회차', '소식-시험', '--꼴', '17']);
  assert.deepEqual(감.인자바꾸기(['읽기', '--밀린', '--기다림', '60']).argv, ['읽기', '--밀린', '--기다림', '60']);
  assert.throws(() => 감.인자바꾸기(['보내기', '--회차', '05']), /--갈래/);
  assert.throws(() => 감.인자바꾸기(['보내기', '--갈래', '대학', '--회차', '시험', '--꼴', '08']), /05 · 17/);
  assert.throws(() => 감.PATH설정('공고', ''), /갈래는/);
});

test('갈래 설정 — 회차 05 · 17, 조사 기간 12시간, 앞 회차는 바로 앞 시각', { skip: !설정있음 && '카본조사.js에 갈래 설정이 아직 없다' }, () => {
  try {
    카.설정쓰기(감.PATH설정('대학', '값'));
    const 아침 = 카.회차기간('2026-11-28', '대학-05', '05');
    assert.equal(시(아침.끝), '2026-11-28 05:00:00');
    assert.equal(시(아침.앞회차), '2026-11-27 17:00:00');
    assert.equal(시(아침.시작), '2026-11-27 17:00:00');
    const 저녁 = 카.회차기간('2026-11-28', '대학-17', '17');
    assert.equal(시(저녁.앞회차), '2026-11-28 05:00:00');
    assert.throws(() => 카.회차꼴('대학-08', '08'), /05 · 17/);
  } finally { 카.설정쓰기(null); }
  // 기본값(수요 스캔)은 그대로
  const 기본 = 카.회차기간('2026-11-28', '08');
  assert.equal(시(기본.앞회차), '2026-11-27 20:00:00');
  assert.equal(시(기본.시작), '2026-11-27 08:00:00');
});

test('지시문 — 갈래마다 지금 앱 값을 넣어 채우면 4,000자 안 한 줄이고 남은 자리가 없다', { skip: !설정있음 && '카본조사.js에 갈래 설정이 아직 없다' }, async () => {
  const { 요약, 모듈읽기, 갈래들 } = await import(pathToFileURL(path.join(__dirname, '..', 'tools', 'path자료', '현재자료.mjs')).href);
  const 모듈 = await 모듈읽기();
  for (const 갈래 of 갈래들) {
    const 현재 = 요약(갈래, 모듈);
    const 설정 = 감.PATH설정(갈래, 현재);
    const 글 = 카.지시문채우기(fs.readFileSync(설정.틀경로, 'utf8'), { 기간시작: 'x', 기간끝: 'x', 앞회차: '2026년 11월 27일 17시 회차', 날짜: '2026-11-28', 회차: `${갈래}-05`, ...설정.값 });
    assert.ok(글.length <= 4000, `${갈래} ${글.length}자`);
    assert.ok(!/\n/.test(글));
    assert.ok(글.includes(현재), `${갈래}: 지금 앱 값이 끝까지 들어간다`);
    assert.match(글, /공식 누리집|공식 원문/);
    assert.match(글, /확인 못 함/);
  }
  assert.match(요약('일자리', 모듈), /개별 채용 공고는 앱에 싣지 않는다/);
});

function 대학요약(요약, 모듈, PROGRAMS) {
  return 요약('대학', { ...모듈, 유학: { ...모듈.유학, PROGRAMS } });
}

test('대학 조사 요약은 실제 공개 과정마다 요강 주소와 모든 첫해 장학 금액을 싣는다', async () => {
  const { 요약, 모듈읽기, 상한 } = await import('../tools/path자료/현재자료.mjs');
  const 모듈 = await 모듈읽기();
  const 현재 = 요약('대학', 모듈);
  assert.ok(현재.length <= 상한);
  for (const p of 모듈.유학.PROGRAMS.filter(p => !p.example)) {
    const 행 = 대학요약(요약, 모듈, [p]);
    assert.ok(현재.includes(행), p.id);
    assert.ok(행.includes(p.source.url), p.id);
    assert.equal(p.periods.tuition, 'perYear');
    assert.equal(p.periods.dorm, 'perYear');
    assert.ok(행.includes('연간 등록금 ' + p.costs.tuition.toLocaleString('ko-KR') + '원'));
    const 기숙사비 = p.costs.dorm === null ? '안내 없음' : p.costs.dorm.toLocaleString('ko-KR') + '원';
    assert.ok(행.includes('연간 기숙사비 ' + 기숙사비));
    for (const 단계 of p.scholarship) {
      const 첫해금액 = 모듈.유학.scholarshipAmount(p, 단계);
      const 대상 = 단계.topik === 0 ? '모든 신입생' : `TOPIK ${단계.topik}급 이상`;
      assert.ok(행.includes(대상 + ' ' + 첫해금액.toLocaleString('ko-KR') + '원'), p.id + ': ' + 대상);
    }
    if (p.scholarship.length) assert.match(행, /첫해 장학금/);
  }
});

test('대학 조사 요약은 지급 횟수, 단계별 기간과 소수 비율에 따라 첫해 금액을 구분한다', async () => {
  const { 요약, 모듈읽기 } = await import('../tools/path자료/현재자료.mjs');
  const 모듈 = await 모듈읽기();
  const 원본 = 모듈.유학.PROGRAMS.find(p => p.id === 'wku-ug');
  const 기준 = { ...원본, semestersPerYear: 2, tuitionBySemester: [3248000, 3131000],
    costs: { ...원본.costs, tuition: 6379000 }, periods: { ...원본.periods, won: 'perSemester', tuitionRate: 'perSemester' } };
  for (const [단계, 횟수, 단서들] of [
    [{ topik: 0, won: 500000 }, 2, ['모든 신입생', '첫 2학기 반영', '학기당 500,000원', '1,000,000원']],
    [{ topik: 3, tuitionRate: 0.125 }, 1, ['3급', '첫 학기만 반영', '12.5%', '406,000원']],
    [{ topik: 4, tuitionRate: 0.125, period: 'perYear' }, 2, ['4급', '연간 기준', '12.5%', '797,375원']],
    [{ topik: 5, won: 700000, period: 'oneTime' }, 2, ['5급', '1회 지급', '700,000원']]
  ]) {
    const 행 = 대학요약(요약, 모듈, [{ ...기준, scholarshipTerms: 횟수, scholarship: [단계] }]);
    for (const 단서 of ['첫해 장학금', ...단서들]) assert.ok(행.includes(단서), `${단서}: ${행}`);
  }
  const 혼합 = 대학요약(요약, 모듈, [{ ...기준, scholarshipTerms: 2, scholarship: [
    { topik: 3, won: 100000 }, { topik: 4, won: 300000, period: 'oneTime' }, { topik: 5, won: 400000 }
  ] }]);
  assert.match(혼합, /첫 2학기 반영.*3급.*200,000원.*1회 지급.*4급.*300,000원.*첫 2학기 반영.*5급.*800,000원/);
});

test('대학 목록이 요약 상한을 넘으면 과정의 처음과 요강 주소를 함께 싣고 생략한 수를 알린다', async () => {
  const { 요약, 모듈읽기, 상한 } = await import('../tools/path자료/현재자료.mjs');
  const 모듈 = await 모듈읽기();
  const 원본 = 모듈.유학.PROGRAMS.find(p => !p.example);
  const 과정들 = Array.from({ length: 20 }, (_, i) => ({ ...원본,
    name: { ko: `견본-${String(i).padStart(2, '0')}-대학교`, en: 'Fixture' },
    source: { ...원본.source, url: `https://example.test/university/${String(i).padStart(2, '0')}/guide` } }));
  const 현재 = 대학요약(요약, 모듈, 과정들);
  assert.ok(현재.length <= 상한);
  let 수록 = 0;
  for (const p of 과정들) {
    const 완전 = 현재.includes(대학요약(요약, 모듈, [p]));
    assert.equal(현재.includes(p.name.ko), 완전, p.name.ko);
    assert.equal(현재.includes(p.source.url), 완전, p.source.url);
    if (완전) 수록++;
  }
  assert.ok(수록 > 0 && 수록 < 과정들.length);
  const 누락 = 과정들.length - 수록;
  assert.match(현재, new RegExp(`(?:${누락}\\s*개?\\s*과정[^/]*생략|생략[^/]*${누락}\\s*개?)`));

  // 앞 행을 실은 뒤 10개가 남는다. 중간 9개는 넘치고 마지막 짧은 행은 한도에 꼭 맞는다.
  const [첫, 끝] = 과정들;
  const 짧은행 = 대학요약(요약, 모듈, [끝]);
  const 꼬리 = ' / … 9개 과정 생략';
  const 여백 = 상한 - (대학요약(요약, 모듈, [첫]) + ' / ' + 짧은행 + 꼬리).length;
  assert.ok(여백 > 0);
  const 첫과정 = { ...첫, source: { ...첫.source, url: 첫.source.url + 'a'.repeat(여백) } };
  const 긴과정들 = 과정들.slice(2, 11).map(p => ({ ...p, source: { ...p.source, url: p.source.url + 'a'.repeat(상한) } }));
  const 경계 = 대학요약(요약, 모듈, [첫과정, ...긴과정들, 끝]);
  assert.equal(경계, 대학요약(요약, 모듈, [첫과정]) + ' / ' + 짧은행 + 꼬리);
  assert.equal(경계.length, 상한);
});

test('도는 대화 — 같은 계정이면 다른 갈래의 보낸목록까지 넷을 센다', { skip: !설정있음 && '카본조사.js에 갈래 설정이 아직 없다' }, () => {
  const 지금 = Date.parse('2026-11-28T05:30:00+09:00');
  const 줄 = (회차, 계정) => JSON.stringify({ 날짜: '2026-11-28', 회차, 상태: '보냄', 계정, 보낸때: new Date(지금 - 600_000).toISOString() });
  const 내 = 카.보낸목록읽기([줄('대학-05', 'acct-a'), 줄('비자-05', 'acct-a')].join('\n'));
  const 남 = 카.보낸목록읽기([줄('08', 'acct-a'), 줄('14', 'acct-a'), 줄('20', 'acct-b')].join('\n'));
  assert.equal(카.보내도되나(내, '2026-11-28', '소식-05', 'acct-a', 지금).된다, true);
  assert.equal(카.보내도되나(내, '2026-11-28', '소식-05', 'acct-a', 지금, [남]).된다, false, '수요 스캔 둘 + PATH 둘 = 넷');
  assert.equal(카.보내도되나(내, '2026-11-28', '소식-05', 'acct-b', 지금, [남]).된다, true, '다른 계정은 세지 않는다');
});

test('딥리서치 모델 · 수준 기본값 — Neon, 사고 수준은 건드리지 않음(12-01)', { skip: !설정있음 && '카본조사.js에 갈래 설정이 아직 없다' }, () => {
  const 앞 = { 수준: process.env.SYNK_PATH_GEMINI_LEVEL, 모델: process.env.SYNK_PATH_GEMINI_MODEL };
  delete process.env.SYNK_PATH_GEMINI_LEVEL; delete process.env.SYNK_PATH_GEMINI_MODEL;
  try {
    assert.equal(카.기본설정.모델, 'Neon');
    assert.equal(카.기본설정.수준, '기본');
    const 설 = 감.PATH설정('소식', '값');
    assert.equal(설.수준, '기본');
    assert.equal(설.모델, undefined, 'PATH는 수요 스캔 기본 모델을 따른다');
    카.설정쓰기(설);
    try {
      const JOB = 카.보내기일감({ 날짜: '2026-12-01', 회차: '소식-05', 계정: '시험', u: 4, 지시문: '한 줄', 표시: 'C:/시험/표시.json' });
      assert.equal(JOB.model, 'Neon');
      assert.equal(JOB.level, '기본');
    } finally { 카.설정쓰기(null); }
    process.env.SYNK_PATH_GEMINI_MODEL = '카본';
    assert.equal(감.PATH설정('소식', '값').모델, '카본', '환경 변수로 모델을 바꿀 수 있다');
  } finally {
    for (const [k, v] of [['SYNK_PATH_GEMINI_LEVEL', 앞.수준], ['SYNK_PATH_GEMINI_MODEL', 앞.모델]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('보내기 --갈래 전부 — 갈래마다 연구 시작까지 띄우고, 앞 갈래를 보낸 때부터 --사이 분 뒤에 다음 갈래를 보낸다(12-01)', { skip: !설정있음 && '카본조사.js에 갈래 설정이 아직 없다' }, async () => {
  const 뿌리 = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'path-carbon-all-'));
  const 앞뿌리 = process.env.SYNK_PATH_REFRESH_ROOT;
  process.env.SYNK_PATH_REFRESH_ROOT = 뿌리;
  const 목록 = path.join(뿌리, '카본조사_보낸목록.jsonl');
  const 줄 = (회차, 상태) => fs.appendFileSync(목록, JSON.stringify({ 날짜: '2026-12-02', 회차, 상태 }) + '\n');
  줄('일자리-05', '보냄'); // 앞 실행이 이미 보낸 갈래
  let 때 = Date.parse('2026-12-02T04:30:00+09:00');
  const 쉰 = [];
  const 부름 = [];
  const 가짜 = {
    기본설정: {},
    보낸목록읽기: 카 ? 카.보낸목록읽기 : null,
    main: async (argv) => {
      const 명령 = argv[0];
      const 키 = argv[argv.indexOf('--회차') + 1];
      부름.push(`${명령} ${키} ${시(때).slice(11, 16)}`);
      때 += 60_000;
      if (명령 === '읽기') { 줄(키, '보냄'); return 4; }
      if (키 === '대학-05') { 줄(키, '계획기다림'); return 0; }
      if (키 === '비자-05') { 줄(키, 'Gemini오류'); return 1; }
      if (키 === '일자리-05') return 0; // 이미 보냄 — 건너뜀
      return 5; // 소식: 차례 바쁨
    },
  };
  const 로그 = [];
  const 앞log = console.log;
  console.log = (s) => 로그.push(String(s));
  let 코드;
  try {
    코드 = await 감.main(['보내기', '--갈래', '전부', '--회차', '05', '--날짜', '2026-12-02', '--사이', '30'], { 카본: 가짜, 지금: () => 때, 쉬기: async (ms) => { 쉰.push(ms / 60_000); 때 += ms; } });
  } finally {
    console.log = 앞log;
    if (앞뿌리 === undefined) delete process.env.SYNK_PATH_REFRESH_ROOT; else process.env.SYNK_PATH_REFRESH_ROOT = 앞뿌리;
    fs.rmSync(뿌리, { recursive: true, force: true });
  }
  assert.deepEqual(부름, ['보내기 대학-05 04:30', '읽기 대학-05 04:35', '보내기 비자-05 05:00', '보내기 일자리-05 05:30', '보내기 소식-05 05:31']);
  assert.deepEqual(쉰, [4, 24, 29], '계획 읽기 4분 · 대학을 보낸 때부터 30분 · 비자를 보낸 때부터 30분 · 이미 보낸 일자리 뒤에는 쉬지 않음');
  assert.equal(코드, 3, '한 갈래라도 0이 아니면 3');
  const 끝 = JSON.parse(로그[로그.length - 1]);
  assert.deepEqual(끝.갈래, [
    { 갈래: '대학', 코드: 0, 상태: '보냄' },
    { 갈래: '비자', 코드: 1, 상태: 'Gemini오류' },
    { 갈래: '일자리', 코드: 0, 상태: '보냄', 이미: '보냄' },
    { 갈래: '소식', 코드: 5, 상태: null },
  ]);
  assert.equal(await 감.main(['보내기', '--갈래', '전부', '--회차', '05', '--사이', '-1'], { 카본: 가짜 }), 2);
});

// 12-06 빠른 실패 — 가짜 카본으로 전부 보내기를 돌린다. 각본 = 갈래 회차키 → [상태, 까닭, 코드]
async function 전부각본(각본, 사이 = '30') {
  const 뿌리 = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'path-carbon-early-'));
  const 앞뿌리 = process.env.SYNK_PATH_REFRESH_ROOT;
  process.env.SYNK_PATH_REFRESH_ROOT = 뿌리;
  const 목록 = path.join(뿌리, '카본조사_보낸목록.jsonl');
  let 때 = Date.parse('2026-12-06T04:30:00+09:00');
  const 쉰 = [], 부름 = [], 로그 = [];
  const 가짜 = {
    기본설정: {},
    보낸목록읽기: 카.보낸목록읽기,
    main: async (argv) => {
      const 키 = argv[argv.indexOf('--회차') + 1];
      부름.push(`${argv[0]} ${키}`);
      때 += 60_000;
      const [상태, 까닭, 코드] = 각본[키] || ['보냄', null, 0];
      fs.appendFileSync(목록, JSON.stringify({ 날짜: '2026-12-06', 회차: 키, 상태, ...(까닭 ? { 까닭 } : {}) }) + '\n');
      return 코드;
    },
  };
  const 앞log = console.log;
  console.log = (s) => 로그.push(String(s));
  let 코드;
  try {
    코드 = await 감.main(['보내기', '--갈래', '전부', '--회차', '05', '--날짜', '2026-12-06', '--사이', 사이], { 카본: 가짜, 지금: () => 때, 쉬기: async (ms) => { 쉰.push(ms / 60_000); 때 += ms; } });
  } finally {
    console.log = 앞log;
    if (앞뿌리 === undefined) delete process.env.SYNK_PATH_REFRESH_ROOT; else process.env.SYNK_PATH_REFRESH_ROOT = 앞뿌리;
    fs.rmSync(뿌리, { recursive: true, force: true });
  }
  return { 코드, 쉰, 부름, 로그, 끝: JSON.parse(로그[로그.length - 1]) };
}

test('보내기 --갈래 전부 — 「서버 용량이 부족합니다」 Gemini오류 한 번이면 남은 갈래를 기다리지 않고 조기 중단(12-06)', { skip: !설정있음 && '카본조사.js에 갈래 설정이 아직 없다' }, async () => {
  const r = await 전부각본({ '대학-05': ['Gemini오류', 'Gemini 오류 답: 서버 용량이 부족합니다. 나중에 다시 시도해 보세요.', 1] });
  assert.deepEqual(r.부름, ['보내기 대학-05'], '남은 갈래는 부르지 않는다');
  assert.deepEqual(r.쉰, [], '30분씩 기다리지 않는다');
  assert.equal(r.코드, 3);
  assert.equal(r.끝.조기중단, true);
  assert.match(r.끝.까닭, /용량/);
  assert.deepEqual(r.끝.갈래, [
    { 갈래: '대학', 코드: 1, 상태: 'Gemini오류' },
    { 갈래: '비자', 코드: 3, 상태: '조기중단' },
    { 갈래: '일자리', 코드: 3, 상태: '조기중단' },
    { 갈래: '소식', 코드: 3, 상태: '조기중단' },
  ]);
  assert.ok(감.용량부족꼴.test('at capacity'));
});

test('보내기 --갈래 전부 — 용량 문구가 아닌 Gemini오류는 연달아 두 번에 조기 중단, 사이에 정상이 끼면 다시 센다(12-06)', { skip: !설정있음 && '카본조사.js에 갈래 설정이 아직 없다' }, async () => {
  const 오류 = ['Gemini오류', 'Gemini 오류 답: 오류가 발생한 것 같습니다.', 1];
  const 둘 = await 전부각본({ '대학-05': 오류, '비자-05': 오류 });
  assert.deepEqual(둘.부름, ['보내기 대학-05', '보내기 비자-05']);
  assert.deepEqual(둘.쉰, [29], '첫 오류 뒤에는 사이를 두고, 두 번째 오류 뒤에는 기다리지 않는다');
  assert.equal(둘.끝.조기중단, true);
  assert.match(둘.끝.까닭, /연달아 2번/);
  assert.deepEqual(둘.끝.갈래.slice(2).map((g) => g.상태), ['조기중단', '조기중단']);
  assert.equal(둘.코드, 3);
  const 띄엄 = await 전부각본({ '대학-05': 오류, '일자리-05': 오류 }, '0');
  assert.deepEqual(띄엄.부름, ['보내기 대학-05', '보내기 비자-05', '보내기 일자리-05', '보내기 소식-05'], '대학 · 일자리 사이에 비자가 정상이면 끝까지 보낸다');
  assert.equal(띄엄.끝.조기중단, undefined);
});

// 12-06 GPT 검수 GA4 · GA5 — 앞 줄(이미 적힌 보낸목록)과 명령별 각본(보내기 · 읽기)을 받는 가짜 카본
async function 각본돌리기({ 앞줄 = [], 각본 = {}, 사이 = '30' }) {
  const 뿌리 = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'path-carbon-retry-'));
  const 앞뿌리 = process.env.SYNK_PATH_REFRESH_ROOT;
  process.env.SYNK_PATH_REFRESH_ROOT = 뿌리;
  const 목록 = path.join(뿌리, '카본조사_보낸목록.jsonl');
  const 적기 = (회차, 상태, 까닭) => fs.appendFileSync(목록, JSON.stringify({ 날짜: '2026-12-06', 회차, 상태, ...(까닭 ? { 까닭 } : {}) }) + '\n');
  for (const [회차, 상태, 까닭] of 앞줄) 적기(회차, 상태, 까닭);
  let 때 = Date.parse('2026-12-06T04:30:00+09:00');
  const 쉰 = [], 부름 = [], 로그 = [];
  const 가짜 = {
    기본설정: {},
    보낸목록읽기: 카.보낸목록읽기,
    main: async (argv) => {
      const 키 = argv[argv.indexOf('--회차') + 1];
      부름.push(`${argv[0]} ${키}`);
      때 += 60_000;
      // 각본 값이 [[…], […]]이면 부를 때마다 차례로 쓴다(마지막 것은 남은 부름에 계속 쓴다)
      const 값 = 각본[`${argv[0]} ${키}`];
      const 한 = Array.isArray(값) && Array.isArray(값[0]) ? (값.length > 1 ? 값.shift() : 값[0]) : 값;
      const [상태, 까닭, 코드] = 한 || ['보냄', null, 0];
      if (상태) 적기(키, 상태, 까닭);
      return 코드;
    },
  };
  const 앞log = console.log;
  console.log = (s) => 로그.push(String(s));
  let 코드;
  try {
    코드 = await 감.main(['보내기', '--갈래', '전부', '--회차', '05', '--날짜', '2026-12-06', '--사이', 사이], { 카본: 가짜, 지금: () => 때, 쉬기: async (ms) => { 쉰.push(ms / 60_000); 때 += ms; } });
  } finally {
    console.log = 앞log;
    if (앞뿌리 === undefined) delete process.env.SYNK_PATH_REFRESH_ROOT; else process.env.SYNK_PATH_REFRESH_ROOT = 앞뿌리;
    fs.rmSync(뿌리, { recursive: true, force: true });
  }
  return { 코드, 쉰, 부름, 끝: JSON.parse(로그[로그.length - 1]) };
}

test('보내기 --갈래 전부 — 앞 실행의 Gemini오류 갈래를 다시 보내 또 용량 부족이면 바로 조기 중단한다(12-06 GA4)', { skip: !설정있음 && '카본조사.js에 갈래 설정이 아직 없다' }, async () => {
  const r = await 각본돌리기({
    앞줄: [['대학-05', 'Gemini오류', 'Gemini 오류 답: 오류가 발생한 것 같습니다.']],
    각본: { '보내기 대학-05': ['Gemini오류', 'Gemini 오류 답: 서버 용량이 부족합니다.', 1] },
  });
  assert.deepEqual(r.부름, ['보내기 대학-05'], '다시 보낸 갈래의 용량 부족도 세어 남은 갈래를 부르지 않는다');
  assert.deepEqual(r.쉰, []);
  assert.equal(r.끝.조기중단, true);
  assert.match(r.끝.까닭, /용량/);
  assert.equal(r.코드, 3);
  // 앞 Gemini오류 두 갈래를 다시 보내 둘 다 일반 Gemini오류면 연달아 2번으로 멈춘다
  const 오류 = ['Gemini오류', 'Gemini 오류 답: 오류가 발생한 것 같습니다.', 1];
  const 둘 = await 각본돌리기({
    앞줄: [['대학-05', 'Gemini오류', 'x'], ['비자-05', 'Gemini오류', 'x']],
    각본: { '보내기 대학-05': 오류, '보내기 비자-05': 오류 },
  });
  assert.deepEqual(둘.부름, ['보내기 대학-05', '보내기 비자-05']);
  assert.match(둘.끝.까닭, /연달아 2번/);
  // 다시 보내지 않고(새 줄 없음) 앞 상태만 남은 갈래는 세지 않는다
  const 건너뜀 = await 각본돌리기({
    앞줄: [['대학-05', 'Gemini오류', 'Gemini 오류 답: 서버 용량이 부족합니다.']],
    각본: { '보내기 대학-05': [null, null, 0] },
    사이: '0',
  });
  assert.equal(건너뜀.끝.조기중단, undefined);
  assert.equal(건너뜀.부름.length, 4);
  assert.deepEqual(건너뜀.끝.갈래[0], { 갈래: '대학', 코드: 0, 상태: 'Gemini오류', 이미: 'Gemini오류' });
});

test('보내기 --갈래 전부 — 마지막 갈래가 계획기다림 뒤 읽기에서 Gemini오류(코드 3)면 전체 코드가 3이다(12-06 GA5)', { skip: !설정있음 && '카본조사.js에 갈래 설정이 아직 없다' }, async () => {
  const r = await 각본돌리기({
    각본: {
      '보내기 소식-05': ['계획기다림', null, 0],
      '읽기 소식-05': ['Gemini오류', 'Gemini 오류 답: 오류가 발생한 것 같습니다.', 3],
    },
  });
  assert.deepEqual(r.부름, ['보내기 대학-05', '보내기 비자-05', '보내기 일자리-05', '보내기 소식-05', '읽기 소식-05']);
  assert.deepEqual(r.끝.갈래[3], { 갈래: '소식', 코드: 3, 상태: 'Gemini오류' });
  assert.equal(r.코드, 3);
  // 읽기가 0을 줘도 상태가 Gemini오류면 갈래 코드는 3 이상
  const 영 = await 각본돌리기({
    각본: { '보내기 소식-05': ['계획기다림', null, 0], '읽기 소식-05': ['Gemini오류', 'x', 0] },
  });
  assert.equal(영.끝.갈래[3].코드, 3);
  assert.equal(영.코드, 3);
  // 읽기가 연구를 띄워 4(아직)면 정상으로 본다
  const 됨 = await 각본돌리기({
    각본: { '보내기 소식-05': ['계획기다림', null, 0], '읽기 소식-05': ['보냄', null, 4] },
  });
  assert.equal(됨.코드, 0);
});

test('보내기 --갈래 전부 — 계획기다림 재읽기가 처음엔 일시 실패(5 · 3)여도 다음 읽기가 성공해 보냄 · 받음이면 갈래 코드는 0이다(2차 GA7 · CA2)', { skip: !설정있음 && '카본조사.js에 갈래 설정이 아직 없다' }, async () => {
  for (const 첫코드 of [5, 3]) {
    const r = await 각본돌리기({
      각본: {
        '보내기 소식-05': ['계획기다림', null, 0],
        '읽기 소식-05': [[null, null, 첫코드], ['보냄', null, 4]],
      },
    });
    assert.deepEqual(r.부름.filter((x) => x.startsWith('읽기')), ['읽기 소식-05', '읽기 소식-05'], `${첫코드}`);
    assert.deepEqual(r.끝.갈래[3], { 갈래: '소식', 코드: 0, 상태: '보냄' }, `${첫코드}`);
    assert.equal(r.코드, 0, `${첫코드}`);
  }
  const 받음 = await 각본돌리기({
    각본: { '보내기 소식-05': ['계획기다림', null, 0], '읽기 소식-05': [[null, null, 5], ['받음', null, 0]] },
  });
  assert.equal(받음.끝.갈래[3].코드, 0);
  assert.equal(받음.코드, 0);
  // 회복하지 못하고 끝나면 앞 실패 코드가 남는다
  const 못함 = await 각본돌리기({
    각본: { '보내기 소식-05': ['계획기다림', null, 0], '읽기 소식-05': [[null, null, 5]] },
  });
  assert.equal(못함.끝.갈래[3].코드, 5);
  assert.equal(못함.코드, 3);
});

test('보내기 --갈래 전부 — 조기 중단 뒤에도 이미 받음 · 보냄인 갈래는 조기중단으로 덮지 않고 코드 0으로 남긴다(2차 CA3)', { skip: !설정있음 && '카본조사.js에 갈래 설정이 아직 없다' }, async () => {
  const r = await 각본돌리기({
    앞줄: [['일자리-05', '받음'], ['소식-05', '보냄']],
    각본: { '보내기 대학-05': ['Gemini오류', 'Gemini 오류 답: 서버 용량이 부족합니다.', 1] },
  });
  assert.equal(r.끝.조기중단, true);
  assert.deepEqual(r.부름, ['보내기 대학-05']);
  assert.deepEqual(r.끝.갈래, [
    { 갈래: '대학', 코드: 1, 상태: 'Gemini오류' },
    { 갈래: '비자', 코드: 3, 상태: '조기중단' },
    { 갈래: '일자리', 코드: 0, 상태: '받음', 이미: '받음' },
    { 갈래: '소식', 코드: 0, 상태: '보냄', 이미: '보냄' },
  ]);
  assert.equal(r.코드, 3);
});
