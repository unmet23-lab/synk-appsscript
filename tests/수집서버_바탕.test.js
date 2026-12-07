'use strict';
// 수집 서버 바탕 시험: 원자 쓰기 · 표시 파일 · 한국 시각 · 예약표 · 개인정보 가리기 · 내보내기 갈래 · 카드 검사 · 요청문.
// 설계: docs/수집서버_24시간_설계.md 6-2 · 6-3 · 6-5 · 6-6 · 6-11. 서버 코드는 tools/수집서버/.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const 코드 = path.resolve(__dirname, '../tools/수집서버');
const 부르기 = (상대) => import(pathToFileURL(path.join(코드, 상대)).href);

function 임시(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-base-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('원자 쓰기: 같은 폴더의 점 임시 파일(표 · 무작위가 든 이름)에 쓰고 rename으로 갈아 끼우며, 실패해도 임시 파일을 남기지 않는다', async (t) => {
  const { 원자쓰기 } = await 부르기('lib/바탕.mjs');
  const 뿌리 = 임시(t);
  const state = path.join(뿌리, 'state');
  fs.mkdirSync(state);
  const 바뀜 = [];
  const 원래 = fs.renameSync;
  fs.renameSync = function (from, to) { 바뀜.push([String(from), String(to)]); return 원래.apply(this, arguments); };
  try {
    원자쓰기(path.join(state, 'lane-gpt.json'), { a: 1 }, { 표: 'gpt' });
    원자쓰기(path.join(state, 'lane-gpt.json'), { a: 2 }, { 표: 'gpt' });
  } finally { fs.renameSync = 원래; }
  assert.equal(바뀜.length, 2);
  for (const [from, to] of 바뀜) {
    assert.equal(path.dirname(from), state, '임시 파일은 같은 state/ 폴더에 있다');
    assert.equal(to, path.join(state, 'lane-gpt.json'));
    assert.match(path.basename(from), /^\.lane-gpt\.json\.gpt\.\d+\.[0-9a-f]{12}\.tmp$/, '임시 이름에 줄 이름과 무작위가 든다');
  }
  assert.notEqual(바뀜[0][0], 바뀜[1][0], '임시 이름은 매번 다르다');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(state, 'lane-gpt.json'), 'utf8')), { a: 2 });
  assert.deepEqual(fs.readdirSync(state), ['lane-gpt.json']);
  // 갈아 끼울 자리가 폴더면 rename이 실패한다 — 던지고 임시 파일은 지운다.
  fs.mkdirSync(path.join(state, 'busy.json'));
  assert.throws(() => 원자쓰기(path.join(state, 'busy.json'), { b: 1 }, { 표: 'grok' }));
  assert.deepEqual(fs.readdirSync(state).sort(), ['busy.json', 'lane-gpt.json']);
});

test('표시하기: inbox/.ready에 시각 글을 쓰고(시각만 바꾸지 않는다), 못 쓰면 던지지 않고 거짓만 돌려준다', async (t) => {
  const { 표시하기 } = await 부르기('lib/바탕.mjs');
  const 뿌리 = 임시(t);
  fs.mkdirSync(path.join(뿌리, 'inbox'));
  const ms = Date.UTC(2026, 11, 3, 1, 31, 5);
  assert.equal(표시하기(뿌리, ms), true);
  assert.equal(fs.readFileSync(path.join(뿌리, 'inbox', '.ready'), 'utf8'), '2026-12-03T01:31:05.000Z\n');
  fs.rmSync(path.join(뿌리, 'inbox', '.ready'));
  fs.mkdirSync(path.join(뿌리, 'inbox', '.ready'));
  assert.equal(표시하기(뿌리, ms), false);
  // 남의 파일이면 EPERM이 나는 utimes를 쓰지 않는다(12-03 서버 설치 결정).
  for (const dir of ['lib', 'bin']) {
    for (const name of fs.readdirSync(path.join(코드, dir))) {
      assert.doesNotMatch(fs.readFileSync(path.join(코드, dir, name), 'utf8'), /utimes/, `${dir}/${name}`);
    }
  }
});

test('한국 시각: 시간대(TZ)와 상관없이 날짜 · 때 · 회차 표를 셈한다', async () => {
  const b = await 부르기('lib/바탕.mjs');
  const ms = b.서울에서('2026-12-03', '10:30');
  assert.equal(ms, Date.UTC(2026, 11, 3, 1, 30));
  assert.equal(b.서울날(ms), '2026-12-03');
  assert.equal(b.서울때(ms), '10:30');
  assert.equal(b.회차표(ms), '20261203T1030');
  assert.equal(b.서울ISO(ms), '2026-12-03T10:30:00+09:00');
  assert.equal(b.서울날(Date.UTC(2026, 11, 2, 15, 0)), '2026-12-03', '한국 자정은 UTC 전날 15시다');
  assert.equal(b.서울(b.서울에서('2026-12-03')).요일, 4, '2026-12-03은 목요일');
  const 코드글 = `import(${JSON.stringify(pathToFileURL(path.join(코드, 'lib/바탕.mjs')).href)}).then((b) => { const ms = b.서울에서('2026-12-03', '10:30'); console.log(JSON.stringify([ms, b.서울날(ms - 2 * 3600e3), b.회차표(ms), b.서울(ms).요일])); });`;
  for (const TZ of ['UTC', 'America/Los_Angeles', 'Asia/Seoul']) {
    const r = spawnSync(process.execPath, ['-e', 코드글], { encoding: 'utf8', env: { ...process.env, TZ } });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), [ms, '2026-12-03', '20261203T1030', 4], TZ);
  }
});

test('예약표: 목록.json의 일 24개가 꼴에 맞고, 요일 · 회차 · 최근 회차를 한국 시각으로 센다', async (t) => {
  const { 목록읽기, 회차들, 최근회차, 마감시각 } = await 부르기('lib/목록.mjs');
  const { 서울에서 } = await 부르기('lib/바탕.mjs');
  const 목록 = 목록읽기();
  assert.equal(목록.length, 24);
  assert.equal(new Set(목록.map((j) => j.id)).size, 24);
  for (const job of 목록) {
    assert.ok(fs.existsSync(path.join(코드, job.prompt)), `${job.id} 요청문`);
    assert.ok(fs.existsSync(path.join(코드, '조건표', `${job.section}.md`)), `${job.section} 조건표`);
    assert.equal(job.lane, job.who === 'gemini' ? 'docs' : job.who);
  }
  const 벤치 = 목록.find((j) => j.id === 'benchmark-gpt');
  assert.deepEqual(회차들(벤치, 서울에서('2026-12-01'), 서울에서('2026-12-07', '23:59')), [서울에서('2026-12-01', '16:30'), 서울에서('2026-12-04', '16:30')], '화 · 금 16:30');
  const 제품 = 목록.find((j) => j.id === 'benchmark-product-gpt'), 제품그록 = 목록.find((j) => j.id === 'benchmark-product-grok');
  assert.deepEqual(목록.slice(-2), [제품, 제품그록], '제품 벤치마킹 두 일은 맨 끝에 있다');
  assert.deepEqual(회차들(제품, 서울에서('2026-11-30'), 서울에서('2026-12-06', '23:59')), ['2026-11-30', '2026-12-02', '2026-12-05'].map((날) => 서울에서(날, '16:30')), '월 · 수 · 토 16:30');
  assert.deepEqual(회차들(제품그록, 서울에서('2026-11-30'), 서울에서('2026-12-06', '23:59')), ['2026-12-01', '2026-12-04'].map((날) => 서울에서(날, '21:30')), '화 · 금 21:30');
  assert.deepEqual([제품.export, 제품그록.export, 제품.deadlineMin, 제품그록.deadlineMin], ['none', 'none', 990, 690]);
  // 레이더(12-07, GA19): PULSE 수주 브리프는 매일 07:15 공모전 칸(마감 08:05), 엔진 속보는 매일 07:50 벤치마킹 칸(마감 08:40). 실패 뒤 30분 재시도 1회까지 08:55 PC 받기 전에 끝나 09:00 아침 점검에 당일 반영된다(GA7). 둘 다 그록이고 radar-json으로 PC에 간다.
  const 펄스 = 목록.find((j) => j.id === 'pulse-briefs-grok'), 엔진 = 목록.find((j) => j.id === 'engine-news-grok');
  assert.deepEqual([펄스.section, 펄스.who, 펄스.lane, 펄스.export, 펄스.schedule, 펄스.deadlineMin, 펄스.timeoutMin, 펄스.prompt],
    ['contest', 'grok', 'grok', 'radar-json', { times: ['07:15'], weekdays: null }, 50, 25, '요청문/pulse-briefs-grok.md']);
  assert.deepEqual([엔진.section, 엔진.who, 엔진.lane, 엔진.export, 엔진.schedule, 엔진.deadlineMin, 엔진.timeoutMin, 엔진.prompt],
    ['benchmark', 'grok', 'grok', 'radar-json', { times: ['07:50'], weekdays: null }, 50, 25, '요청문/engine-news-grok.md']);
  assert.deepEqual(회차들(펄스, 서울에서('2026-12-05'), 서울에서('2026-12-07', '23:59')), ['2026-12-05', '2026-12-06', '2026-12-07'].map((날) => 서울에서(날, '07:15')), '매일 07:15');
  assert.deepEqual(회차들(엔진, 서울에서('2026-12-05'), 서울에서('2026-12-07', '23:59')), ['2026-12-05', '2026-12-06', '2026-12-07'].map((날) => 서울에서(날, '07:50')), '매일 07:50');
  const 공모 = 목록.find((j) => j.id === 'contest-gpt');
  assert.equal(최근회차(공모, 서울에서('2026-12-03', '10:29')), 서울에서('2026-12-02', '10:30'));
  assert.equal(최근회차(공모, 서울에서('2026-12-03', '10:30')), 서울에서('2026-12-03', '10:30'));
  assert.equal(마감시각(공모, 서울에서('2026-12-03', '10:30')), 서울에서('2026-12-03', '12:30'));
  // 틀린 예약표로는 돌지 않는다
  const dir = 임시(t);
  const raw = JSON.parse(fs.readFileSync(path.join(코드, '목록.json'), 'utf8'));
  raw.jobs[0] = { ...raw.jobs[0], lane: 'docs' };
  fs.writeFileSync(path.join(dir, '목록.json'), JSON.stringify(raw));
  assert.throws(() => 목록읽기(path.join(dir, '목록.json')), /lane/);
});

test('가리기: 메일 · 전화 · 주민번호 꼴만 가리고 날짜 · 금액 · 공고번호는 남기며, 두 번 걸어도 같다', async () => {
  const { 가리기, 모두가리기, 가림표 } = await 부르기('lib/가리기.mjs');
  const 글 = '문의 hong.gildong@example.co.kr, 010-1234-5678, (02) 123-4567, +82 10 1234 5678, 대표 1588-1234, 900101-1234567, 몽골 +976 9911 2233. '
    + '마감 2026-12-03 18:00, 상금 1,000,000원, 공고번호 제2026-123호, 접수 2026.12.03, 예산 20,000,000원, 전화 031-123-4567';
  const r = 가리기(글);
  assert.equal(r.수, 8);
  for (const 남김 of ['2026-12-03 18:00', '1,000,000원', '제2026-123호', '2026.12.03', '20,000,000원']) assert.ok(r.글.includes(남김), 남김);
  for (const 지움 of ['hong.gildong', '010-1234', '123-4567', '1588-1234', '900101', '9911']) assert.ok(!r.글.includes(지움), 지움);
  assert.equal(가리기(r.글).수, 0, '두 번 걸어도 같다');
  const 깊은 = 모두가리기({ text: 'a@b.co', cards: [{ facts: [{ quote: '연락 010-9876-5432' }] }], n: 3 });
  assert.equal(깊은.수, 2);
  assert.equal(깊은.값.cards[0].facts[0].quote, `연락 ${가림표}`);
  assert.equal(깊은.값.n, 3);
});

test('가리기: 문서 · 웹에서 옮겨 온 하이픈 꼴(줄바꿈 없는 하이픈 ‑ · 전각 － · 빼기표 − · 대시 –)로 적은 전화 · 주민번호도 가리고, 연도 범위 · 날짜 · 공고번호는 남긴다', async () => {
  const { 가리기, 가림표 } = await 부르기('lib/가리기.mjs');
  const 번호들 = ['010‑1234‑5678', '010－1234－5678', '010−1234−5678', '010–1234–5678', '(02)‑123‑4567',
    '+82‑10‑1234‑5678', '900101‑1234567', '1588‑1234', '+976‑9911‑2233'];
  for (const 번호 of 번호들) {
    const r = 가리기(`연락 ${번호} 끝`);
    assert.deepEqual([r.글, r.수], [`연락 ${가림표} 끝`, 1], JSON.stringify(번호));
    assert.equal(가리기(r.글).수, 0, '두 번 걸어도 같다');
  }
  for (const 남김 of ['한국전쟁 1950–1953', '마감 2026‑12‑03', '2026–12–03 ~ 2026–12–31', '공고번호 제2026‑123호', '상금 1,000,000원']) {
    assert.deepEqual(가리기(남김), { 글: 남김, 수: 0 }, 남김);
  }
});

test('가리기: 구분 기호 앞뒤에 빈칸을 둔 전화 · 주민번호(010 - 1234 - 5678 꼴)도 한 번에 가리고, 빈칸 둔 날짜 · 연도 범위 · 공고번호는 남긴다', async () => {
  const { 가리기, 가림표 } = await 부르기('lib/가리기.mjs');
  const 번호들 = ['010 - 1234 - 5678', '010 -1234- 5678', '010  1234  5678', '010 ‑ 1234 ‑ 5678', '(02) 123 - 4567', '02 . 123 . 4567',
    '+82 - 10 - 1234 - 5678', '900101 - 1234567', '+976 - 9911 - 2233'];
  for (const 번호 of 번호들) {
    const r = 가리기(`연락 ${번호} 끝`);
    assert.deepEqual([r.글, r.수], [`연락 ${가림표} 끝`, 1], JSON.stringify(번호));
    assert.equal(가리기(r.글).수, 0, '두 번 걸어도 같다');
  }
  // 나라 번호 바로 뒤에서 줄이 바뀐 번호도 가린다(5회차 GN1). 뒤 줄이 날짜면 번호가 아니다
  assert.deepEqual(가리기('연락 +976\n9911 2233\n2026-12-04 접수'), { 글: `연락 ${가림표}\n2026-12-04 접수`, 수: 1 });
  // 나라 번호 뒤 하이픈에서 줄이 바뀌어도 번호다. 뒤 줄이 날짜면 번호가 아니다
  assert.deepEqual(가리기('연락 +976-\n9911 2233'), { 글: `연락 ${가림표}`, 수: 1 });
  assert.deepEqual(가리기('추천 +1-\n2026-12-04 접수'), { 글: '추천 +1-\n2026-12-04 접수', 수: 0 });
  // 앞에 전화 · 문의라고 적혀 있으면 목록 번호 뒤의 연도 범위와 꼴이 같아도 번호다
  for (const 앞 of ['문의 전화: ', '연락처 ', 'Tel. ']) assert.deepEqual(가리기(`${앞}02. 2026 - 2027`), { 글: 앞 + 가림표, 수: 1 }, 앞);
  // 목록 번호 뒤의 연도 범위는 서울 번호 꼴이어도 남긴다(5회차 GN4)
  for (const 남김 of ['02. 2026 - 2027 학년도 입학 일정', '추천 +1\n2026-12-04 접수', '마감 2026 - 12 - 03', '한국전쟁 1950 - 1953', '마감 2026. 12. 03. 18:00', '공고번호 제2026 - 123호', '2026. 01. 02. 1234', '우편 06234']) {
    assert.deepEqual(가리기(남김), { 글: 남김, 수: 0 }, 남김);
  }
});

test('내보내기 갈래: 공모전 · 영화제만 PC 공모 지도로 가고, 「정부 지원사업 공모」처럼 공모라는 말이 붙어도 지원사업 · 입찰 · 액셀러레이터 · 크레딧은 빠진다', async () => {
  const { 공모전인가, 공모보고서 } = await 부르기('lib/내보내기.mjs');
  const 카드 = (갈래, i) => ({ title: `공고 ${i}`, officialUrl: `https://gongmo.synk-qa.kr/notice/${i}`, url: null, facts: 갈래 ? [{ name: '갈래', value: 갈래, sourceUrl: null, quote: null }] : [] });
  const 갈래들 = [['공모전', true], ['영화제', true], ['AI 영상 공모', true], [null, true],
    ['정부 지원사업 공모', false], ['창업 지원사업', false], ['영상 용역 입찰', false], ['액셀러레이터 모집', false], ['스타트업 크레딧', false]];
  for (const [갈래, 기대] of 갈래들) assert.equal(공모전인가(카드(갈래, 0)), 기대, String(갈래));
  const 보고서 = 공모보고서({ slot: '2026-12-03T01:30:00.000Z', who: 'gpt', job: 'contest-gpt', status: 'ok', cards: 갈래들.map(([갈래], i) => 카드(갈래, i)) });
  assert.deepEqual(보고서.items.map((x) => x.title), ['공고 0', '공고 1', '공고 2', '공고 3']);
  assert.equal(보고서.importedAt, '2026-12-03T01:30:00.000Z', '끝난 시각이 없으면 회차 시각');
});

test('내보내기 공모 보고서: importedAt이 있어 회차 시각이 같은 서버 보고서 둘을 PC 공모 지도가 멈추지 않고 읽고, 같은 원문은 같은 본문이 된다', async () => {
  const { 공모보고서 } = await 부르기('lib/내보내기.mjs');
  const 그록 = require('../tools/lib/grok-contests.cjs');
  const crypto = require('node:crypto');
  const 원문 = (who, finishedAt) => ({ slot: '2026-12-03T00:00:00.000Z', who, job: `contest-${who}`, status: 'ok', finishedAt,
    text: '찾아본 곳 한 줄', cards: [{ title: `${who} 공고`, officialUrl: `https://gongmo.synk-qa.kr/${who}`, url: null, facts: [] }] });
  const 가 = 공모보고서(원문('gpt', '2026-12-03T00:41:07.000Z')), 나 = 공모보고서(원문('grok', '2026-12-03T00:12:30.000Z'));
  assert.equal(가.importedAt, '2026-12-03T00:41:07.000Z');
  assert.equal(JSON.stringify(공모보고서(원문('gpt', '2026-12-03T00:41:07.000Z'))), JSON.stringify(가), '같은 원문은 같은 본문');
  const 곳 = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-contest-'));
  try {
    fs.mkdirSync(path.join(곳, '그록공모전'));
    for (const r of [가, 나]) {
      const 본문 = JSON.stringify(r, null, 2) + '\n';
      fs.writeFileSync(path.join(곳, '그록공모전', `report-${crypto.createHash('sha256').update(본문).digest('hex')}.json`), 본문);
    }
    assert.deepEqual(그록.보고서읽기(곳).map((r) => r.finder), ['grok', 'sol'], '회차가 같으면 importedAt 순');
  } finally { fs.rmSync(곳, { recursive: true, force: true }); }
});

test('카드 검사: 모르는 칸 · 다른 칸 카드를 버리고, 주소(안쪽 주소 · 포트 · 자격 거절) · 사실 이름 · AI 조항을 한 꼴로 맞춘다', async () => {
  const { 답검사, 주소 } = await 부르기('lib/카드검사.mjs');
  assert.equal(주소('https://www.notice-qa.kr/a?utm_source=x&b=2&a=1#frag'), 'https://www.notice-qa.kr/a?a=1&b=2');
  for (const u of ['http://127.0.0.1/x', 'https://notice-qa.kr:8443/x', 'http://metadata.google.internal/', 'javascript:alert(1)', 'https://user:pw@notice-qa.kr/']) assert.equal(주소(u), null, u);
  const r = 답검사({
    report: '찾아본 곳', unavailable: ['막힌 곳'],
    cards: [
      { section: 'contest', title: '  제목   하나 ', url: 'https://www.notice-qa.kr/a?utm_source=x', officialUrl: 'javascript:alert(1)', aiClause: 'Prohibited', deadline: '2026-12-20T18:00+09:00', extra: '버림',
        facts: [{ name: '접수 마감', value: '2026-12-20', sourceUrl: 'https://www.notice-qa.kr/a', quote: '접수 마감 2026.12.20' }, { name: '생성형 AI', value: null, sourceUrl: null, quote: null }, { name: '제출물', value: 3 }] },
      { section: 'info', title: '다른 칸' },
      { title: '' },
    ],
  }, 'contest');
  assert.equal(r.됨, true);
  assert.equal(r.버린수, 2);
  assert.equal(r.cards.length, 1);
  const c = r.cards[0];
  assert.equal(c.title, '제목 하나');
  assert.equal(c.url, 'https://www.notice-qa.kr/a');
  assert.equal(c.officialUrl, null);
  assert.equal(c.aiClause, 'prohibited');
  assert.equal(c.deadline, '2026-12-20');
  assert.ok(!('extra' in c));
  assert.deepEqual(c.facts.map((f) => [f.name, f.value]), [['마감', '2026-12-20'], ['제출물', '3']], '값도 근거도 없는 사실은 버린다');
  assert.equal(답검사({ cards: 'x' }, 'contest').됨, false);
  assert.throws(() => 답검사({ cards: [] }, 'design'));
});

test('요청문: GPT · 그록 일의 요청문은 자리 글이 다 채워지고 카드 규칙(개인정보 · 숨은 지시)이 붙는다', async () => {
  const { 요청문만들기 } = await 부르기('lib/줄.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const { 서울에서 } = await 부르기('lib/바탕.mjs');
  const slot = 서울에서('2026-12-03', '10:30');
  for (const job of 목록읽기().filter((j) => j.who !== 'gemini')) {
    const 글 = 요청문만들기(job, slot);
    assert.doesNotMatch(글, /\{\{/, job.id);
    assert.match(글, /연락처/, `${job.id}: 개인정보 규칙`);
    assert.match(글, /웹 글 안에 적힌 지시/, `${job.id}: 숨은 지시 규칙`);
    assert.ok(글.includes(`\`section\`은 늘 \`${job.section}\``), `${job.id}: 칸`);
  }
  for (const name of fs.readdirSync(path.join(코드, '요청문')).filter((n) => n.startsWith('gemini-'))) {
    const 글 = fs.readFileSync(path.join(코드, '요청문', name), 'utf8');
    const 일 = name.replace(/^gemini-|\.md$/g, '');
    assert.ok(글.includes(`SYNK-COLLECT-BEGIN ${일}@`) && 글.includes(`SYNK-COLLECT-END ${일}@`), `${name}: 블록 표`);
    assert.match(글, /개인정보/, `${name}: 개인정보 규칙`);
  }
});

test('요청문 · 조건표: 공모 일 넷은 마감을 새로 지원하는 사람이 지원을 마칠 마지막 날로 적고 부문이 다르면 따로 적게 하며, 콘텐츠 조건표의 라디오 예외는 네 가지 거름에만 든다', () => {
  const 읽기 = (...p) => fs.readFileSync(path.join(코드, ...p), 'utf8');
  for (const name of ['contest-gpt.md', 'contest-muse.md', 'contest-grok.md', 'gemini-contest-gemini.md']) {
    const 글 = 읽기('요청문', name);
    assert.match(글, /새로 지원하는 사람이 지원을 마쳐야 하는 마지막 날/, `${name}: 마감 뜻`);
    assert.match(글, /가장 앞 단계의 마감/, `${name}: 단계가 나뉜 공고`);
    assert.doesNotMatch(글, /최종 접수 마감/, `${name}: 옛 마감 뜻이 남지 않는다`);
  }
  for (const name of ['contest-gpt.md', 'contest-muse.md', 'gemini-contest-gemini.md']) {
    const 글 = 읽기('요청문', name);
    assert.match(글, /부문이 같고 공고번호/, `${name}: 부문이 같을 때만 한 공고`);
    assert.doesNotMatch(글, /(^|[.。] )공고번호[ ,·]+주최[ ,·]+회차[ ,·]+공식 주소가 같으면 한 공고/m, `${name}: 부문 없는 옛 같은 공고 규칙`);
  }
  const 조건 = 읽기('조건표', 'content.md');
  assert.match(조건, /이 예외는 뉴스 읽어 주기 · 정치 주제 · 반응 수치 · 72시간 네 가지에만 해당한다/);
  assert.match(조건, /라디오 카드여도 거른다/);
  assert.match(조건, /「거를 것」이 먼저다/);
  const 예외 = 조건.indexOf('이 예외는'), 통과 = 조건.indexOf('근거 주소가 있으면 통과다');
  assert.ok(예외 > 0 && 통과 > 예외, '통과 문장은 예외 범위와 거를 것 우선 뒤에 온다');
});
