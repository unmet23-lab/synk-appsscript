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
    assert.ok(글.includes(현재.slice(0, 40)), `${갈래}: 지금 앱 값이 들어간다`);
    assert.match(글, /공식 누리집|공식 원문/);
    assert.match(글, /확인 못 함/);
  }
  assert.match(요약('일자리', 모듈), /개별 채용 공고는 앱에 싣지 않는다/);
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
