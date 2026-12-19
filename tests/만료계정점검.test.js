'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { 만료임박점검, 앱계정한도점검, 기본감시파일, 기본클로드키목록파일 } = require('../tools/lib/만료계정점검.js');

const 키지문 = 값 => require('node:crypto').createHash('sha256').update(값).digest('hex').slice(0, 16);
/** 폴더에 키 파일을 쓰고 그 키지문을 준다(워커와 같이 실제 파일 지문이 등록값과 맞아야 경보한다). */
const 키파일쓰기 = (폴더, 파일, 값) => { fs.writeFileSync(path.join(폴더, 파일), `${값}\n`); return 키지문(값); };

// 시험용 가짜 메일 도메인(공개 저장소라 실제 주소를 쓰지 않는다)
const 도메인 = 'example.invalid';

function 임시자리() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-expiry-'));
  return { dir, 지우기: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// KST 09:00의 그 날짜
const 아침 = (날) => new Date(`${날}T09:00:00+09:00`);

test('만료임박점검: D-8은 무시하고 D-7 · D-Day · 만료 3일 경과는 잡으며 만료 8일 경과부터 다시 무시한다', () => {
  const t = 임시자리();
  try {
    const 감시파일 = path.join(t.dir, '감시.json');
    fs.writeFileSync(감시파일, JSON.stringify({ 항목: [{ 별칭: 'acct1', 무엇: '무료 크레딧', 만료일: '2026-12-15', 조치: '소진' }] }));
    const 보기 = (날) => 만료임박점검({ 지금: 아침(날), 감시파일, 오픈AI허용파일: null });
    assert.deepEqual(보기('2026-12-07'), [], 'D-8');
    const d7 = 보기('2026-12-08');
    assert.equal(d7.length, 1);
    assert.equal(d7[0].표시, 'D-7');
    assert.match(d7[0].글, /acct1 무료 크레딧 D-7\(2026-12-15\): 소진/);
    assert.equal(보기('2026-12-15')[0].표시, 'D-Day');
    assert.equal(보기('2026-12-18')[0].표시, '만료 3일 경과');
    assert.equal(보기('2026-12-22')[0].표시, '만료 7일 경과');
    assert.deepEqual(보기('2026-12-23'), [], '만료 8일 경과');
    // KST 날짜 기준: UTC로는 12-07이어도 KST로 12-08이면 D-7
    assert.equal(만료임박점검({ 지금: new Date('2026-12-07T15:30:00Z'), 감시파일, 오픈AI허용파일: null })[0].표시, 'D-7');
  } finally {
    t.지우기();
  }
});

test('만료임박점검: openai_검수몫.json의 결제수단없음확인에 40일을 더해 만료를 잡는다(2026-11-05 → 2026-12-15)', () => {
  const t = 임시자리();
  try {
    const 허용 = path.join(t.dir, 'openai_검수몫.json');
    fs.writeFileSync(허용, JSON.stringify({ 문판: 2, 검수조직: [
      { 이름: 'synk.yuh', 결제수단없음확인: '2026-11-05' },
      { 이름: 'acct-b', 결제수단없음확인: '2026-12-01' },
      { 이름: 'acct-c', 결제수단없음확인: '깨짐' },
      { 이름: 'test_org-secret', 결제수단없음확인: '2026-11-05' },
    ] }));
    const r = 만료임박점검({ 지금: 아침('2026-12-10'), 감시파일: null, 오픈AI허용파일: 허용 });
    assert.equal(r.length, 2);
    assert.equal(r[0].만료일, '2026-12-15');
    assert.equal(r[0].글, 'OpenAI 검수조직 synk.yuh 결제수단없음 확인 만료 임박(D-5, 2026-12-15)');
    assert.equal(r[1].별칭, '비공개 조직', 'org- 포함 조직명은 가린다(r2 GA7)');
    assert.doesNotMatch(r[1].글, /org-secret/);
    assert.deepEqual(만료임박점검({ 지금: 아침('2026-12-07'), 감시파일: null, 오픈AI허용파일: 허용 }), [], 'D-8');
  } finally {
    t.지우기();
  }
});

test('만료임박점검: 파일이 없거나 깨져도 예외 없이 빈 목록을 주고, 저장소 감시 파일은 공개해도 되는 꼴이다', () => {
  const t = 임시자리();
  try {
    const 깨진 = path.join(t.dir, '깨진.json');
    fs.writeFileSync(깨진, '{깨짐');
    assert.deepEqual(만료임박점검({ 지금: 아침('2026-12-10'), 감시파일: 깨진, 오픈AI허용파일: 깨진 }), []);
    assert.deepEqual(만료임박점검({ 지금: 아침('2026-12-10'), 감시파일: path.join(t.dir, '없음.json'), 오픈AI허용파일: path.join(t.dir, '없음2.json') }), []);
  } finally {
    t.지우기();
  }
  const 원문 = fs.readFileSync(기본감시파일, 'utf8');
  assert.doesNotMatch(원문, /@|sk-|AIza/);
  const 감시 = JSON.parse(원문);
  // 줄 수는 못 박지 않는다(감시할 날이 생길 때마다 늘고 준다). 대신 줄마다 꼴과 날짜 차례를 본다(12-19)
  assert.ok(감시.항목.length >= 1);
  for (const x of 감시.항목) {
    for (const 칸 of ['별칭', '무엇', '조치']) assert.ok(typeof x[칸] === 'string' && x[칸].trim(), `${x.별칭 || '?'} ${칸}`);
    assert.match(x.만료일, /^\d{4}-\d{2}-\d{2}$/, x.별칭);
  }
  const 날들 = 감시.항목.map((x) => x.만료일);
  assert.deepEqual(날들, [...날들].sort(), '만료일 차례로 적는다');
  // 12-08 아침이면 12-15 만료(q121235)만 D-7로 잡힌다
  const r = 만료임박점검({ 지금: 아침('2026-12-08'), 오픈AI허용파일: null });
  assert.deepEqual(r.map((x) => `${x.별칭} ${x.표시}`), ['q121235 D-7']);
  // 12-20 아침에는 12-13부터 12-27까지의 줄이 모두 잡힌다(정리된 줄을 지워도 시험을 고치지 않게 파일에서 센다)
  const 연말 = 만료임박점검({ 지금: 아침('2026-12-20'), 오픈AI허용파일: null });
  assert.deepEqual(연말.map((x) => x.별칭), 감시.항목.filter((x) => x.만료일 >= '2026-12-13' && x.만료일 <= '2026-12-27').map((x) => x.별칭));
  // Adobe CC 할인 종료 사전 경보: 3주 전 확인(11-15)과 종료일(12-07)이 각각 D-7부터 잡힌다
  const 어도비 = (날) => 만료임박점검({ 지금: 아침(날), 오픈AI허용파일: null }).map((x) => `${x.별칭} ${x.표시} ${x.만료일}`);
  assert.deepEqual(어도비('2027-11-07'), []);
  assert.deepEqual(어도비('2027-11-08'), ['yuhobuilds D-7 2027-11-15']);
  assert.deepEqual(어도비('2027-11-30'), ['yuhobuilds D-7 2027-12-07']);
});

function 보드자리({ 로그인 = `unmet23@${도메인}`, 줄들 }) {
  const t = 임시자리();
  const 설정 = path.join(t.dir, '.claude.json');
  if (로그인 !== null) fs.writeFileSync(설정, JSON.stringify({ oauthAccount: { emailAddress: 로그인 } }));
  const 구독 = path.join(t.dir, 'subs');
  fs.mkdirSync(구독);
  fs.writeFileSync(path.join(구독, 'board.json'), JSON.stringify({ rows: 줄들 }));
  return { ...t, 설정, 구독 };
}

const 지금 = new Date('2026-12-06T00:00:00Z');
const 뒤 = 지금.getTime() + 3 * 24 * 3600_000;
const 앞 = 지금.getTime() - 3600_000;
const 줄 = (email, folder, usedPercent, 더 = {}) => ({
  service: 'claude', source: 'auto', email, folder, loginUntil: 뒤,
  live: { weekly: { usedPercent, resetsAt: 뒤 } }, ...더,
});

function 기본줄들(현재사용률, 현재더 = {}) {
  return [
    줄(`unmet23@${도메인}`, 'claude-unmet23', 현재사용률, 현재더),
    줄(`77yuhbs@${도메인}`, 'claude-77yuhbs', 25),
    줄(null, 'claude-kjsy44ra', 50),
    줄(`busy@${도메인}`, 'claude-busy', 70),
    줄(`full@${도메인}`, 'claude-full', 90),
    줄(`relogin@${도메인}`, 'claude-relogin', 1, { state: 'needs-login' }),
    줄(`expired@${도메인}`, 'claude-expired', 2, { loginUntil: 앞 }),
    { ...줄(`gpt@${도메인}`, 'gpt-1', 0), service: 'codex' },
    { ...줄(`manual@${도메인}`, 'claude-manual', 0), source: 'manual' },
  ];
}

test('앱계정한도점검: 84%는 조용하고 85% · 96%면 경보와 여유 계정 상위 두 개를 추천하며 메일 도메인을 내보내지 않는다', () => {
  for (const [사용률, 경보] of [[84, false], [85, true], [96, true]]) {
    const t = 보드자리({ 줄들: 기본줄들(사용률) });
    try {
      const r = 앱계정한도점검({ 지금, 클로드설정파일: t.설정, 구독폴더: t.구독 });
      if (!경보) {
        assert.equal(r.문제, null);
        continue;
      }
      assert.equal(r.문제.제목, `Claude 앱 계정 주간 한도 ${사용률}% — 계정 전환 필요`);
      assert.equal(r.문제.세부, `현재 unmet23(${사용률}%) · 전환 추천: 77yuhbs(25%), claude-kjsy44ra(50%)`);
      assert.deepEqual(r.추천.map((x) => x.별칭), ['77yuhbs', 'claude-kjsy44ra']);
      assert.ok(!JSON.stringify(r).includes(도메인));
      assert.ok(!JSON.stringify(r).includes('@'));
    } finally {
      t.지우기();
    }
  }
});

test('앱계정한도점검: 리셋 시각이 지난 주간 창은 0%로 보고, 모델별 주간 창(Fable · Sonnet)은 더 높은 쪽을 쓴다', () => {
  const 지난 = 기본줄들(96, { live: { weekly: { usedPercent: 96, resetsAt: 앞 } } });
  const t1 = 보드자리({ 줄들: 지난 });
  try {
    assert.equal(앱계정한도점검({ 지금, 클로드설정파일: t1.설정, 구독폴더: t1.구독 }).문제, null);
  } finally {
    t1.지우기();
  }
  // 추천 후보도 리셋이 지났으면 0%로 맨 앞에 선다
  const 후보리셋 = 기본줄들(90);
  후보리셋[3] = 줄(`busy@${도메인}`, 'claude-busy', 99, { live: { weekly: { usedPercent: 99, resetsAt: 앞 } } });
  const t2 = 보드자리({ 줄들: 후보리셋 });
  try {
    assert.match(앱계정한도점검({ 지금, 클로드설정파일: t2.설정, 구독폴더: t2.구독 }).문제.세부, /전환 추천: busy\(0%\), 77yuhbs\(25%\)$/);
  } finally {
    t2.지우기();
  }
  const 모델별 = 기본줄들(60, { live: { weekly: { usedPercent: 60, resetsAt: 뒤 }, weeklyFable: { usedPercent: 91, resetsAt: 뒤 }, weeklySonnet: { usedPercent: 10, resetsAt: 뒤 } } });
  const t3 = 보드자리({ 줄들: 모델별 });
  try {
    assert.match(앱계정한도점검({ 지금, 클로드설정파일: t3.설정, 구독폴더: t3.구독 }).문제.제목, /주간 한도 91%/);
  } finally {
    t3.지우기();
  }
});

test('앱계정한도점검: 로그인 정보 · 보드 · 일치 줄이 없거나 깨지면 조용하고, 추천할 계정이 없으면 그렇게 적는다', () => {
  const 없음 = 보드자리({ 로그인: null, 줄들: 기본줄들(96) });
  try {
    assert.equal(앱계정한도점검({ 지금, 클로드설정파일: 없음.설정, 구독폴더: 없음.구독 }).문제, null);
    assert.equal(앱계정한도점검({ 지금, 클로드설정파일: path.join(없음.dir, 'x.json'), 구독폴더: 없음.구독 }).문제, null);
  } finally {
    없음.지우기();
  }
  const 남 = 보드자리({ 로그인: `stranger@${도메인}`, 줄들: 기본줄들(96) });
  try {
    assert.equal(앱계정한도점검({ 지금, 클로드설정파일: 남.설정, 구독폴더: 남.구독 }).문제, null);
    assert.equal(앱계정한도점검({ 지금, 클로드설정파일: 남.설정, 구독폴더: path.join(남.dir, '없는폴더') }).문제, null);
    fs.writeFileSync(path.join(남.구독, 'board.json'), '{깨짐');
    assert.equal(앱계정한도점검({ 지금, 클로드설정파일: 남.설정, 구독폴더: 남.구독 }).문제, null);
  } finally {
    남.지우기();
  }
  const 꽉 = 보드자리({ 줄들: [줄(`unmet23@${도메인}`, 'claude-unmet23', 96), 줄(`full@${도메인}`, 'claude-full', 90)] });
  try {
    const r = 앱계정한도점검({ 지금, 클로드설정파일: 꽉.설정, 구독폴더: 꽉.구독 });
    assert.match(r.문제.세부, /^현재 unmet23\(96%\) · 전환할 계정 없음/);
    assert.deepEqual(r.추천, []);
  } finally {
    꽉.지우기();
  }
});

test('시험 안에서는 기본 경로(실제 보안 폴더 · ~/.claude.json · 구독 폴더)를 읽지 않는다', () => {
  assert.equal(앱계정한도점검({ 지금 }).문제, null);
  // 보안 폴더의 OpenAI 허용 파일을 읽지 않으니 감시 파일 항목만 나온다
  assert.ok(만료임박점검({ 지금: 아침('2026-12-20') }).every((x) => x.종류 === '감시'));
});

test('앱계정한도점검: 낡은 ~/.claude.json보다 앱 config.json의 lastKnownAccountUuid가 가리키는 계정을, 그보다 CLAUDE_CODE_USER_EMAIL을 먼저 본다(GA2)', () => {
  // ~/.claude.json은 전환 전 계정(unmet23, 10%)을 가리킨다
  const t = 보드자리({ 줄들: [
    줄(`unmet23@${도메인}`, 'claude-unmet23', 10),
    줄(`77yuhbs@${도메인}`, 'claude-77yuhbs', 90),
    줄(`founder@${도메인}`, 'claude-founder', 95),
    줄(`spare@${도메인}`, 'claude-spare', 20),
  ] });
  try {
    const 계정폴더 = (folder, uuid) => {
      const d = path.join(t.구독, 'accounts', folder);
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, '.claude.json'), JSON.stringify({ oauthAccount: { accountUuid: uuid } }));
    };
    계정폴더('claude-unmet23', 'uuid-unmet23');
    계정폴더('claude-77yuhbs', 'UUID-77YUHBS');
    계정폴더('claude-founder', 'uuid-founder');
    const 옛앱 = path.join(t.dir, 'old-config.json');
    const 앱 = path.join(t.dir, 'config.json');
    fs.writeFileSync(옛앱, JSON.stringify({ lastKnownAccountUuid: 'uuid-unmet23' }));
    fs.writeFileSync(앱, JSON.stringify({ lastKnownAccountUuid: 'uuid-77yuhbs' }));
    const 옛때 = new Date('2026-12-01T00:00:00Z');
    fs.utimesSync(옛앱, 옛때, 옛때);

    // stale .claude.json만 보면 조용하다(10%)
    assert.equal(앱계정한도점검({ 지금, 환경: {}, 앱설정파일: null, 클로드설정파일: t.설정, 구독폴더: t.구독 }).문제, null);
    // 앱 config.json(가장 최근 수정본)이 가리키는 90% 계정으로 경보
    const 앱판 = 앱계정한도점검({ 지금, 환경: {}, 앱설정파일: [옛앱, 앱], 클로드설정파일: t.설정, 구독폴더: t.구독 });
    assert.equal(앱판.현재.별칭, '77yuhbs');
    assert.equal(앱판.문제.제목, 'Claude 앱 계정 주간 한도 90% — 계정 전환 필요');
    assert.equal(앱판.문제.세부, '현재 77yuhbs(90%) · 전환 추천: unmet23(10%), spare(20%)');
    assert.ok(!앱판.추천.some((x) => x.별칭 === '77yuhbs'));
    // CLAUDE_CODE_USER_EMAIL이 있으면 그것이 최우선
    const 환경판 = 앱계정한도점검({ 지금, 환경: { CLAUDE_CODE_USER_EMAIL: `FOUNDER@${도메인}` }, 앱설정파일: 앱, 클로드설정파일: t.설정, 구독폴더: t.구독 });
    assert.equal(환경판.현재.별칭, 'founder');
    assert.match(환경판.문제.제목, /주간 한도 95%/);
    // 환경 메일이 보드에 없으면 앱 config.json으로 내려간다
    assert.equal(앱계정한도점검({ 지금, 환경: { CLAUDE_CODE_USER_EMAIL: `stranger@${도메인}` }, 앱설정파일: 앱, 클로드설정파일: t.설정, 구독폴더: t.구독 }).현재.별칭, '77yuhbs');
    // uuid가 보드 어느 계정과도 맞지 않으면 ~/.claude.json으로 내려간다
    fs.writeFileSync(앱, JSON.stringify({ lastKnownAccountUuid: 'uuid-nobody' }));
    assert.equal(앱계정한도점검({ 지금, 환경: {}, 앱설정파일: 앱, 클로드설정파일: t.설정, 구독폴더: t.구독 }).문제, null);
    assert.ok(!JSON.stringify(환경판).includes(도메인));
  } finally {
    t.지우기();
  }
});

test('만료임박점검: 허용 파일의 확인유효일수(7~90 정수)를 쓰고, 틀린 값이면 40일로 본다(GA3)', () => {
  const t = 임시자리();
  try {
    const 허용 = path.join(t.dir, 'openai_검수몫.json');
    const 쓰기 = (확인유효일수) => fs.writeFileSync(허용, JSON.stringify({ 문판: 2, 확인유효일수, 검수조직: [{ 이름: 'org-a', 결제수단없음확인: '2026-11-16' }] }));
    쓰기(20);
    const r = 만료임박점검({ 지금: 아침('2026-12-01'), 감시파일: null, 오픈AI허용파일: 허용 });
    assert.equal(r.length, 1);
    assert.equal(r[0].만료일, '2026-12-06');
    assert.equal(r[0].표시, 'D-5');
    for (const 틀림 of [5, 91, 20.5, '20', null]) {
      쓰기(틀림);
      assert.equal(만료임박점검({ 지금: 아침('2026-12-20'), 감시파일: null, 오픈AI허용파일: 허용 })[0].만료일, '2026-12-26', `틀린 값 ${틀림} → 40일`);
    }
  } finally {
    t.지우기();
  }
});

test('만료요약: 2건 이상이면 짧은 꼴(별칭 무엇 표시(MM-DD))로 잇고 다섯 건도 240자 안에 든다(GA10)', () => {
  const { 만료요약 } = require('../tools/lib/만료계정점검.js');
  // 감시 파일은 때마다 늘고 주니(12-19) 그날의 여섯 줄을 여기 적어 둔다
  const t = 임시자리();
  const 감시파일 = path.join(t.dir, '감시.json');
  fs.writeFileSync(감시파일, JSON.stringify([
    ['q121235', 'OpenAI 무료 API 크레딧(168달러)', '2026-12-15'],
    ['unmet29', 'Claude 무료 API 크레딧(PC 공용 키 하나)', '2026-12-21'],
    ['yuhobuilds', 'Adobe CC 모든 앱 100GB 14일 전액 환불 마감', '2026-12-21'],
    ['hoyoointernational', 'Claude 무료 API 크레딧(200달러) 만료와 Ultra 자동 갱신', '2026-12-22'],
    ['muse1', 'Muse Code Power Usage 구독', '2026-12-22'],
    ['lalamerrose', 'OpenAI 무료 API 크레딧(146달러)', '2026-12-25'],
  ].map(([별칭, 무엇, 만료일]) => ({ 별칭, 무엇, 만료일, 조치: '확인' }))));
  const 실제 = 만료임박점검({ 지금: 아침('2026-12-20'), 감시파일, 오픈AI허용파일: null });
  t.지우기();
  assert.equal(실제.length, 6);
  // 여섯 건은 다섯 건까지 잇고 나머지는 「외 1건」으로 접는다
  const 여섯 = 만료요약(실제);
  assert.ok([...여섯].length <= 240, `${[...여섯].length}자: ${여섯}`);
  assert.match(여섯, /muse1 [^·]*D-2\(12-22\) 외 1건$/);
  // 다섯 건 짧은꼴 검증은 Adobe 환불 마감 줄을 뺀 다섯 건으로 유지한다
  const r = 실제.filter((x) => x.별칭 !== 'yuhobuilds');
  assert.equal(r.length, 5);
  const 글 = 만료요약(r);
  assert.ok([...글].length <= 240, `${[...글].length}자: ${글}`);
  assert.match(글, /lalamerrose [^·]*D-5\(12-25\)$/);
  assert.equal(만료요약(r.slice(0, 1)), r[0].글, '1건은 긴 글 그대로');
  // 무엇이 아주 길어도 별칭과 날짜는 남는다
  const 긴 = r.map((x) => ({ ...x, 짧은글: `${x.별칭} ${'아주 긴 설명 '.repeat(10)} ${x.표시}(${x.만료일.slice(5)})` }));
  const 줄인 = 만료요약(긴);
  assert.ok([...줄인].length <= 240);
  assert.match(줄인, /lalamerrose D-5\(12-25\)$/);
});

test('만료임박점검: OpenAI 조직 이름이나 감시 별칭이 이메일이면 @ 앞 별칭만 쓴다(GA3)', () => {
  const t = 임시자리();
  try {
    const 허용파일 = path.join(t.dir, '허용.json');
    fs.writeFileSync(허용파일, JSON.stringify({ 검수조직: [{ 이름: 'operator@example.test', 결제수단없음확인: '2026-11-01' }] }));
    const 감시파일 = path.join(t.dir, '감시.json');
    fs.writeFileSync(감시파일, JSON.stringify({ 항목: [{ 별칭: 'watcher@example.test', 무엇: '크레딧', 만료일: '2026-12-12' }] }));
    const r = 만료임박점검({ 지금: 아침('2026-12-08'), 감시파일, 오픈AI허용파일: 허용파일 });
    assert.equal(r.length, 2);
    const 조직 = r.find((x) => x.종류 === '오픈AI검수조직');
    assert.equal(조직.별칭, 'operator');
    assert.equal(r.find((x) => x.종류 === '감시').별칭, 'watcher');
    const { 만료요약 } = require('../tools/lib/만료계정점검.js');
    const 전부 = JSON.stringify(r) + 만료요약(r) + 만료요약(r.slice(0, 1));
    assert.ok(!전부.includes('@'), 전부);
    assert.ok(!전부.includes('example.test'), 전부);
  } finally {
    t.지우기();
  }
});

test('만료임박점검: 2027-02-29 같은 없는 날짜는 무효로 건너뛴다(GA11)', () => {
  const t = 임시자리();
  try {
    const 감시파일 = path.join(t.dir, '감시.json');
    fs.writeFileSync(감시파일, JSON.stringify({ 항목: [{ 별칭: 'bad', 만료일: '2027-02-29' }, { 별칭: 'good', 만료일: '2027-02-28' }] }));
    const r = 만료임박점검({ 지금: 아침('2027-02-25'), 감시파일, 오픈AI허용파일: null });
    assert.deepEqual(r.map((x) => x.별칭), ['good']);
  } finally {
    t.지우기();
  }
});

test('만료요약: 6건이면 「외 1건」을 붙이고, 긴 별칭이나 긴 단건 원문도 상한 안으로 자른다(GA12 · CA4)', () => {
  const { 만료요약 } = require('../tools/lib/만료계정점검.js');
  const 항목 = (i, 별칭 = `acct${i}`) => ({ 별칭, 표시: `D-${i}`, 만료일: `2026-12-1${i}`, 짧은글: `${별칭} D-${i}(12-1${i})`, 글: `${별칭} 긴 글 D-${i}` });
  const 여섯 = [1, 2, 3, 4, 5, 6].map((i) => 항목(i));
  const 글 = 만료요약(여섯);
  assert.match(글, / 외 1건$/);
  assert.ok(!글.includes('acct6'));
  const 긴별칭 = [1, 2, 3, 4, 5, 6].map((i) => 항목(i, `별칭${'가'.repeat(80)}${i}`));
  const 긴글 = 만료요약(긴별칭);
  assert.ok([...긴글].length <= 240, `${[...긴글].length}자`);
  assert.match(긴글, / 외 1건$/);
  const 단건 = 만료요약([{ 글: '아'.repeat(500) }]);
  assert.equal([...단건].length, 240);
  assert.ok(단건.endsWith('…'));
  assert.ok([...만료요약(긴별칭, { 상한: 50 })].length <= 50);
});

test('만료임박점검: 클로드_키목록.json 「키」의 결제수단없음확인에 확인유효일수를 더해 잡고, 한도키(이름 겹침 포함) · 제외 키 · 키지문 없는 키 · 키 값은 다루지 않는다', () => {
  const t = 임시자리();
  try {
    const 목록 = path.join(t.dir, '클로드_키목록.json');
    const 지문 = 키파일쓰기(t.dir, 'a.txt', 'sk-ant-api03-test-free-a');
    fs.copyFileSync(path.join(t.dir, 'a.txt'), path.join(t.dir, 'c.txt'));
    // 한도키는 키지문이 없으면 키파일에서 카드 키를 읽을 수 있어야 한다(GA7 — 읽지 못하면 Claude 키 경보 전체를 닫는다).
    fs.writeFileSync(path.join(t.dir, 'p.txt'), 'sk-ant-api03-test-promo\n');
    fs.writeFileSync(목록, JSON.stringify({
      키: [
        { 이름: 'free-a', 키파일: 'a.txt', 결제수단없음확인: '2026-11-05', 키지문: 지문 },
        { 이름: 'free-b', 키파일: 'b.txt', 결제수단없음확인: '2026-12-09', 키지문: 지문 },
        { 이름: 'sk-ant-api03-leak', 키파일: 'c.txt', 결제수단없음확인: '2026-11-06', 키지문: 지문 },
        { 이름: 'excluded', 키파일: 'd.txt', 결제수단없음확인: '2026-11-05', 워커제외: true, 키지문: 지문 },
        { 이름: 'card', 키파일: 'e.txt', 결제수단없음확인: '2026-11-05', 결제수단있음: true, 키지문: 지문 },
        // 워커가 쓰지 않는 키는 경보하지 않는다 — 키지문 없음 · 꼴이 틀린 키지문 · 한도키와 이름 겹침.
        { 이름: 'no-print', 키파일: 'f.txt', 결제수단없음확인: '2026-11-05' },
        { 이름: 'bad-print', 키파일: 'g.txt', 결제수단없음확인: '2026-11-05', 키지문: 'xyz' },
        { 이름: 'promo', 키파일: 'h.txt', 결제수단없음확인: '2026-11-05', 키지문: 지문 },
      ],
      한도키: [{ 이름: 'promo', 키파일: 'p.txt', 한도USD: 100, 결제수단없음확인: '2026-11-05' }],
    }));
    const r = 만료임박점검({ 지금: 아침('2026-12-10'), 감시파일: null, 오픈AI허용파일: null, 클로드목록파일: 목록 });
    assert.deepEqual(r.map(x => [x.종류, x.별칭, x.만료일, x.표시]), [
      ['클로드무료키', 'free-a', '2026-12-15', 'D-5'],
      ['클로드무료키', '비공개 키', '2026-12-16', 'D-6'],
    ]);
    assert.ok(!JSON.stringify(r).includes('sk-ant'), '키 꼴 이름은 가린다');
    assert.ok(!r.some(x => ['no-print', 'bad-print', 'promo'].includes(x.별칭)), '워커가 쓰지 않는 키(키지문 없음 · 한도키 이름 겹침)를 경보했다');
    // 확인유효일수(7~90)를 따르고, 범위 밖이면 40일이다.
    fs.writeFileSync(목록, JSON.stringify({ 확인유효일수: 30, 키: [{ 이름: 'free-a', 키파일: 'a.txt', 결제수단없음확인: '2026-11-15', 키지문: 지문 }] }));
    assert.equal(만료임박점검({ 지금: 아침('2026-12-10'), 감시파일: null, 오픈AI허용파일: null, 클로드목록파일: 목록 })[0].만료일, '2026-12-15');
    fs.writeFileSync(목록, JSON.stringify({ 확인유효일수: 3, 키: [{ 이름: 'free-a', 키파일: 'a.txt', 결제수단없음확인: '2026-11-05', 키지문: 지문 }] }));
    assert.equal(만료임박점검({ 지금: 아침('2026-12-10'), 감시파일: null, 오픈AI허용파일: null, 클로드목록파일: 목록 })[0].만료일, '2026-12-15');
    // 깨진 파일 · 없는 파일은 예외 없이 빈 목록, node --test 안의 기본 경로는 읽지 않는다.
    fs.writeFileSync(목록, '{깨짐');
    assert.deepEqual(만료임박점검({ 지금: 아침('2026-12-10'), 감시파일: null, 오픈AI허용파일: null, 클로드목록파일: 목록 }), []);
    assert.deepEqual(만료임박점검({ 지금: 아침('2026-12-10'), 감시파일: null, 오픈AI허용파일: null }), []);
  } finally {
    t.지우기();
  }
});

test('만료임박점검(GA13): 한도키와 같은 키 파일(표기만 다름) · 같은 키지문(적힌 값 · 실제 한도키 파일 값)을 다른 별칭으로 「키」에 넣어도 경보하지 않고, 「한도키」 꼴이 틀리면 Claude 키 경보를 내지 않는다', () => {
  const t = 임시자리();
  try {
    const 목록 = path.join(t.dir, '클로드_키목록.json');
    const 지문 = 값 => require('node:crypto').createHash('sha256').update(값).digest('hex').slice(0, 16);
    const 카드값 = 'sk-ant-api03-test-card';
    fs.writeFileSync(path.join(t.dir, 'card.txt'), `${카드값}\n`);
    fs.writeFileSync(path.join(t.dir, 'promo.txt'), 'sk-ant-api03-test-promo\n');
    const a지문 = 키파일쓰기(t.dir, 'a.txt', 'sk-ant-api03-test-free-a');
    const 판 = 한도키 => JSON.stringify({
      키: [
        { 이름: 'free-a', 키파일: 'a.txt', 결제수단없음확인: '2026-11-05', 키지문: a지문 },
        // 같은 파일(표기만 다름) — 다른 별칭.
        { 이름: 'same-file', 키파일: './card.txt', 결제수단없음확인: '2026-11-05', 키지문: 'fedcba9876543210' },
        // 한도키에 지문이 적혀 있지 않아도 실제 한도키 파일 값의 지문과 같으면 뺀다.
        { 이름: 'same-print', 키파일: 'copy.txt', 결제수단없음확인: '2026-11-05', 키지문: 지문(카드값).toUpperCase() },
        // 한도키에 적힌 지문과 같으면 뺀다.
        { 이름: 'same-listed', 키파일: 'other.txt', 결제수단없음확인: '2026-11-05', 키지문: 'aaaaaaaaaaaaaaaa' },
      ],
      한도키,
    });
    fs.writeFileSync(목록, 판([{ 이름: 'card', 키파일: 'card.txt', 한도USD: 50 }, { 이름: 'promo', 키파일: 'promo.txt', 한도USD: 10, 키지문: 'AAAAAAAAAAAAAAAA' }]));
    const 점검 = () => 만료임박점검({ 지금: 아침('2026-12-10'), 감시파일: null, 오픈AI허용파일: null, 클로드목록파일: 목록 });
    assert.deepEqual(점검().map(x => x.별칭), ['free-a']);
    // 「한도키」 꼴이 틀리면(객체 · 객체 아닌 원소) 워커가 풀 전체를 쓰지 않으니 경보도 내지 않는다(fail-closed).
    for (const 틀림 of [{ 이름: 'card', 키파일: 'card.txt' }, ['card'], [{ 이름: 'card' }, null]]) {
      fs.writeFileSync(목록, 판(틀림));
      assert.deepEqual(점검(), [], JSON.stringify(틀림));
    }
    // GA7 · 원소마다 이름 · 키파일이 있어야 하고, 키지문이 있으면 16자리 16진수, 없으면 키파일에서 카드 키를 읽을 수 있어야 한다.
    for (const 틀림 of [
      [{ 이름: 'card', 한도USD: 50 }],
      [{ 키파일: 'card.txt', 한도USD: 50 }],
      [{ 이름: 'card', 키파일: 'card.txt', 한도USD: 50 }, { 이름: 'ghost', 키파일: 'missing.txt', 한도USD: 5 }],
      [{ 이름: 'card', 키파일: 'card.txt', 한도USD: 50, 키지문: 'xyz' }],
    ]) {
      fs.writeFileSync(목록, 판(틀림));
      assert.deepEqual(점검(), [], JSON.stringify(틀림));
    }
    // 읽지 못하는 키파일이어도 16자리 키지문이 적혀 있으면 그 지문으로 막을 수 있으니 받는다.
    fs.writeFileSync(목록, 판([{ 이름: 'card', 키파일: 'card.txt', 한도USD: 50 }, { 이름: 'promo', 키파일: 'promo.txt', 한도USD: 10, 키지문: 'AAAAAAAAAAAAAAAA' },
      { 이름: 'ghost', 키파일: 'missing.txt', 한도USD: 5, 키지문: 'bbbbbbbbbbbbbbbb' }]));
    assert.deepEqual(점검().map(x => x.별칭), ['free-a']);
  } finally {
    t.지우기();
  }
});

test('만료임박점검(GA1): 시험 밖에서는 SYNK_CLAUDE_KEYS가 가리키는 목록을 홈 기본 목록보다 먼저 읽는다', () => {
  const t = 임시자리();
  try {
    const 목록 = path.join(t.dir, '다른곳', '키목록.json');
    fs.mkdirSync(path.dirname(목록));
    const 지문 = 키파일쓰기(path.dirname(목록), 'a.txt', 'sk-ant-api03-test-env');
    fs.writeFileSync(목록, JSON.stringify({ 키: [{ 이름: 'env-key', 키파일: 'a.txt', 결제수단없음확인: '2026-11-05', 키지문: 지문 }] }));
    // 홈 기본 목록이 없어도 지정 목록의 D-5를 잡는다(env를 넘겨 NODE_TEST_CONTEXT 없는 실제 실행을 흉내 낸다).
    const env = { SYNK_CLAUDE_KEYS: 목록 };
    assert.equal(기본클로드키목록파일(env), path.resolve(목록));
    assert.equal(기본클로드키목록파일({}), path.join(os.homedir(), 'SYNK_보안', '클로드_키목록.json'));
    const r = 만료임박점검({ 지금: 아침('2026-12-10'), 감시파일: null, 오픈AI허용파일: null, env });
    assert.deepEqual(r.map(x => [x.별칭, x.표시]), [['env-key', 'D-5']]);
    // node --test 안(NODE_TEST_CONTEXT)이면 지정이 있어도 기본 경로를 쓰지 않는다(시험 격리).
    assert.equal(기본클로드키목록파일({ ...env, NODE_TEST_CONTEXT: 'child' }), null);
    assert.deepEqual(만료임박점검({ 지금: 아침('2026-12-10'), 감시파일: null, 오픈AI허용파일: null }), []);
  } finally {
    t.지우기();
  }
});

test('만료임박점검(GA2): 크레딧 만료일이 지난 키 · 키 파일이 없거나 실제 지문이 등록값과 다른 키는 D-5여도 경보하지 않는다', () => {
  const t = 임시자리();
  try {
    const 목록 = path.join(t.dir, '클로드_키목록.json');
    const 좋은 = 키파일쓰기(t.dir, 'ok.txt', 'sk-ant-api03-test-ok');
    const 지난 = 키파일쓰기(t.dir, 'old.txt', 'sk-ant-api03-test-old');
    키파일쓰기(t.dir, 'swap.txt', 'sk-ant-api03-test-swapped');
    const 확인 = '2026-11-05'; // 40일 뒤 2026-12-15 → 12-10 기준 D-5
    fs.writeFileSync(목록, JSON.stringify({ 키: [
      { 이름: 'ok', 키파일: 'ok.txt', 결제수단없음확인: 확인, 키지문: 좋은, 만료일: '2026-12-10' },
      { 이름: 'expired', 키파일: 'old.txt', 결제수단없음확인: 확인, 키지문: 지난, 만료일: '2026-12-09' },
      { 이름: 'bad-expiry', 키파일: 'old.txt', 결제수단없음확인: 확인, 키지문: 지난, 만료일: '2026-02-30' },
      { 이름: 'mismatch', 키파일: 'swap.txt', 결제수단없음확인: 확인, 키지문: 키지문('sk-ant-api03-test-registered') },
      { 이름: 'missing', 키파일: 'none.txt', 결제수단없음확인: 확인, 키지문: 키지문('sk-ant-api03-test-none') },
    ] }));
    const r = 만료임박점검({ 지금: 아침('2026-12-10'), 감시파일: null, 오픈AI허용파일: null, 클로드목록파일: 목록 });
    assert.deepEqual(r.map(x => [x.별칭, x.표시]), [['ok', 'D-5']]);
  } finally {
    t.지우기();
  }
});
