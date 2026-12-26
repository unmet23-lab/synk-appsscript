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

test('원자 쓰기 · 없을 때 붙이기(수집 서버 d 검수 GD5): 임시 이름이 이미 있어 열기부터 실패하면(EEXIST) 그 파일은 남의 것이라 지우지 않는다', async (t) => {
  const { 원자쓰기, 없을때붙이기 } = await 부르기('lib/바탕.mjs');
  const 뿌리 = 임시(t);
  const 원래 = fs.openSync;
  t.after(() => { fs.openSync = 원래; });
  for (const [이름, 쓰기] of [['원자쓰기', 원자쓰기], ['없을때붙이기', 없을때붙이기]]) {
    const 폴더 = path.join(뿌리, 이름);
    fs.mkdirSync(폴더);
    // 이 호출이 임시 파일을 열기 바로 전에 다른 쓰기가 같은 이름을 먼저 만든다(무작위 이름이 겹친 드문 경우).
    let 남의 = null;
    fs.openSync = function (p, flags, ...rest) {
      if (flags === 'wx' && 남의 === null && String(p).endsWith('.tmp')) { 남의 = String(p); fs.writeFileSync(남의, '남의 글'); }
      return 원래.call(this, p, flags, ...rest);
    };
    assert.throws(() => 쓰기(path.join(폴더, 'rec.json'), { a: 1 }, { 표: 'recovered', mode: 0o640 }), { code: 'EEXIST' }, 이름);
    fs.openSync = 원래;
    assert.equal(fs.readFileSync(남의, 'utf8'), '남의 글', `${이름}: 남의 임시 파일을 지우지 않는다`);
    assert.deepEqual(fs.readdirSync(폴더), [path.basename(남의)], `${이름}: 최종 이름은 생기지 않는다`);
    // 제가 만든 임시 파일은 끝나면 남기지 않는다.
    쓰기(path.join(폴더, 'rec.json'), { a: 2 }, { 표: 'recovered', mode: 0o640 });
    assert.deepEqual(fs.readdirSync(폴더).sort(), [path.basename(남의), 'rec.json'].sort(), 이름);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(폴더, 'rec.json'), 'utf8')), { a: 2 }, 이름);
  }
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

test('예약표: 목록.json의 일 31개(12-18 강사 모집 넷, 12-26 새 공모 글 읽기 더함)가 꼴에 맞고, 요일 · 회차 · 최근 회차를 한국 시각으로 센다', async (t) => {
  const { 목록읽기, 회차들, 최근회차, 마감시각 } = await 부르기('lib/목록.mjs');
  const { 서울에서 } = await 부르기('lib/바탕.mjs');
  const 목록 = 목록읽기();
  assert.equal(목록.length, 31);
  assert.equal(new Set(목록.map((j) => j.id)).size, 31);
  for (const job of 목록) {
    assert.ok(fs.existsSync(path.join(코드, job.prompt)), `${job.id} 요청문`);
    assert.ok(fs.existsSync(path.join(코드, '조건표', `${job.section}.md`)), `${job.section} 조건표`);
    assert.equal(job.lane, job.who === 'gemini' ? 'docs' : job.who);
  }
  const 벤치 = 목록.find((j) => j.id === 'benchmark-gpt');
  assert.deepEqual(회차들(벤치, 서울에서('2026-12-01'), 서울에서('2026-12-07', '23:59')), [서울에서('2026-12-01', '16:30'), 서울에서('2026-12-04', '16:30')], '화 · 금 16:30');
  const 제품 = 목록.find((j) => j.id === 'benchmark-product-gpt'), 제품그록 = 목록.find((j) => j.id === 'benchmark-product-grok'), 제품뮤즈 = 목록.find((j) => j.id === 'benchmark-product-muse');
  assert.deepEqual(목록.slice(-3), [제품, 제품그록, 제품뮤즈], '제품 벤치마킹 세 일은 맨 끝에 있다');
  assert.deepEqual(회차들(제품, 서울에서('2026-11-30'), 서울에서('2026-12-06', '23:59')), ['2026-11-30', '2026-12-02', '2026-12-05'].map((날) => 서울에서(날, '16:30')), '월 · 수 · 토 16:30');
  assert.deepEqual(회차들(제품그록, 서울에서('2026-11-30'), 서울에서('2026-12-06', '23:59')), ['2026-12-01', '2026-12-04'].map((날) => 서울에서(날, '21:30')), '화 · 금 21:30');
  assert.deepEqual(회차들(제품뮤즈, 서울에서('2026-12-05'), 서울에서('2026-12-07', '23:59')), ['2026-12-05', '2026-12-06', '2026-12-07'].map((날) => 서울에서(날, '10:00')), '매일 10:00');
  assert.deepEqual([제품.export, 제품그록.export, 제품뮤즈.export, 제품.deadlineMin, 제품그록.deadlineMin, 제품뮤즈.deadlineMin], ['none', 'none', 'none', 990, 690, 120]);
  // 레이더(12-07, GA19 · 12-09 SHIFT 해외 B2B 리드 추가): PULSE 수주 브리프(05:40) · 엔진 속보(06:20) · SHIFT 해외 B2B 리드(07:00) 모두 Muse이고 radar-json으로 PC에 간다.
  const 펄스 = 목록.find((j) => j.id === 'pulse-briefs-grok'), 엔진 = 목록.find((j) => j.id === 'engine-news-grok'), 시프트리드 = 목록.find((j) => j.id === 'shift-b2b-leads-grok');
  assert.deepEqual([펄스.section, 펄스.who, 펄스.lane, 펄스.export, 펄스.schedule, 펄스.deadlineMin, 펄스.timeoutMin, 펄스.prompt],
    ['contest', 'muse', 'muse', 'radar-json', { times: ['05:40'], weekdays: null }, 50, 25, '요청문/pulse-briefs-grok.md']);
  assert.deepEqual([엔진.section, 엔진.who, 엔진.lane, 엔진.export, 엔진.schedule, 엔진.deadlineMin, 엔진.timeoutMin, 엔진.prompt],
    ['benchmark', 'muse', 'muse', 'radar-json', { times: ['06:20'], weekdays: null }, 50, 25, '요청문/engine-news-grok.md']);
  assert.deepEqual([시프트리드.section, 시프트리드.who, 시프트리드.lane, 시프트리드.export, 시프트리드.schedule, 시프트리드.deadlineMin, 시프트리드.timeoutMin, 시프트리드.prompt],
    ['contest', 'muse', 'muse', 'radar-json', { times: ['07:00'], weekdays: null }, 50, 25, '요청문/shift-b2b-leads-grok.md']);
  assert.deepEqual(회차들(펄스, 서울에서('2026-12-05'), 서울에서('2026-12-07', '23:59')), ['2026-12-05', '2026-12-06', '2026-12-07'].map((날) => 서울에서(날, '05:40')), '매일 05:40');
  assert.deepEqual(회차들(엔진, 서울에서('2026-12-05'), 서울에서('2026-12-07', '23:59')), ['2026-12-05', '2026-12-06', '2026-12-07'].map((날) => 서울에서(날, '06:20')), '매일 06:20');
  assert.deepEqual(회차들(시프트리드, 서울에서('2026-12-05'), 서울에서('2026-12-07', '23:59')), ['2026-12-05', '2026-12-06', '2026-12-07'].map((날) => 서울에서(날, '07:00')), '매일 07:00');
  const 공모 = 목록.find((j) => j.id === 'contest-gpt');
  assert.equal(최근회차(공모, 서울에서('2026-12-03', '10:29')), 서울에서('2026-12-02', '10:30'));
  assert.equal(최근회차(공모, 서울에서('2026-12-03', '10:30')), 서울에서('2026-12-03', '10:30'));
  assert.equal(마감시각(공모, 서울에서('2026-12-03', '10:30')), 서울에서('2026-12-03', '12:30'));
  // 새 공모 글 읽기(12-26): 밤 목록 보기가 담은 글을 GPT가 읽고, 남은 글은 아침에 제미나이 공모 조사가 대신 읽는다
  const 읽기 = 목록.find((j) => j.id === 'contest-read-gpt');
  assert.deepEqual([읽기.section, 읽기.lane, 읽기.export, 읽기.schedule, 읽기.list], ['contest', 'gpt', 'contest-report', { times: ['06:20', '13:00', '22:45'], weekdays: null }, { main: true, max: 30 }]);
  assert.deepEqual(목록.filter((j) => j.list).map((j) => [j.id, j.list.olderMin]), [['contest-read-gpt', undefined], ['contest-gemini', 600]]);
  // 틀린 예약표로는 돌지 않는다
  const dir = 임시(t);
  const raw = JSON.parse(fs.readFileSync(path.join(코드, '목록.json'), 'utf8'));
  raw.jobs[0] = { ...raw.jobs[0], lane: 'docs' };
  fs.writeFileSync(path.join(dir, '목록.json'), JSON.stringify(raw));
  assert.throws(() => 목록읽기(path.join(dir, '목록.json')), /lane/);
  for (const list of [{}, { max: 0 }, { max: 3, olderMin: '600' }, { max: 3, main: false }]) {
    raw.jobs[0] = { ...raw.jobs[0], lane: raw.jobs[0].who, list };
    fs.writeFileSync(path.join(dir, '목록.json'), JSON.stringify(raw));
    assert.throws(() => 목록읽기(path.join(dir, '목록.json')), /list/, JSON.stringify(list));
  }
});

test('쉬게 한 일(12-26): 쉬는 회차는 없는 것으로 세고, pausedUntil을 적으면 그때부터 다시 돌며, 칸을 틀리게 적은 예약표로는 돌지 않는다', async (t) => {
  const { 목록읽기, 회차들, 최근회차, 문서닫음 } = await 부르기('lib/목록.mjs');
  const { 서울에서 } = await 부르기('lib/바탕.mjs');
  const 목록 = 목록읽기(), 쉼 = 목록.filter((j) => j.pausedFrom);
  assert.deepEqual(쉼.map((j) => j.id).sort(), ['benchmark-product-muse', 'content-gemini-0600', 'content-gemini-1200', 'content-gemini-1700', 'content-radio-muse', 'contest-muse', 'engine-news-grok',
    'info-gemini-jobs', 'info-gemini-news', 'info-gemini-univ', 'info-gemini-visa', 'info-muse', 'lecturer-gemini', 'lecturer-grok', 'lecturer-muse']);
  for (const j of 쉼) for (const 이을 of j.pauseReason.match(/[a-z]+(?:-[a-z]+)+/g) || []) assert.ok(목록.some((x) => x.id === 이을 && !x.pausedFrom), `${j.id}를 잇는다는 ${이을}은 도는 일이다`);
  const 일 = { ...목록.find((j) => j.id === 'info-gpt'), pausedFrom: '2026-12-10T10:00:00+09:00', pauseReason: '시험' };
  const 때 = (...줄) => 줄.map((x) => 서울에서(...x.split(' ')));
  const 부터 = 서울에서('2026-12-09'), 까지 = 서울에서('2026-12-12', '23:59');
  assert.deepEqual(회차들(일, 부터, 까지), 때('2026-12-09 02:00', '2026-12-09 14:00', '2026-12-10 02:00'));
  assert.equal(최근회차(일, 까지), 서울에서('2026-12-10', '02:00'));
  assert.deepEqual(회차들({ ...일, pausedUntil: '2026-12-12T00:00:00+09:00' }, 부터, 까지), 때('2026-12-09 02:00', '2026-12-09 14:00', '2026-12-10 02:00', '2026-12-12 02:00', '2026-12-12 14:00'));
  assert.deepEqual(때('2026-12-13 09:59', '2026-12-13 10:01', '2026-12-14 00:01').map((x) => 문서닫음({ ...일, pausedUntil: '2026-12-14T00:00:00+09:00' }, x)), [false, true, false], '문서는 쉰 지 사흘 뒤에 닫고 되살리면 바로 연다');
  const 파일 = path.join(임시(t), '목록.json'), raw = JSON.parse(fs.readFileSync(path.join(코드, '목록.json'), 'utf8')), 첫일 = raw.jobs[0];
  for (const 칸 of [{ pausedFrom: '2026-12-26T22:00:00+09:00' }, { pauseReason: '까닭만' }, { pausedUntil: '2026-12-27T22:00:00+09:00' }, { pausedFrom: '2026-12-26 22:00', pauseReason: '시간대 없음' },
    { pausedFrom: '2026-12-26T22:00:00+09:00', pauseReason: '거꾸로', pausedUntil: '2026-12-25T22:00:00+09:00' },
    { pausedFrom: '2026-12-26T22:00:00+09:00', pauseReason: '없는 날', pausedUntil: '2027-02-29T00:00:00+09:00' }]) {
    raw.jobs[0] = { ...첫일, ...칸 };
    fs.writeFileSync(파일, JSON.stringify(raw));
    assert.throws(() => 목록읽기(파일), /pausedFrom/, JSON.stringify(칸));
  }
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

test('내보내기 갈래: 공모전 · 영화제 · 해커톤 · 경진대회 · 챌린지 · 어워드는 PC 공모 지도로 가고, 지원사업 · 입찰 · 액셀러레이터 · 크레딧 · 강사 모집은 빠진다(12-22 해커톤 재포함)', async () => {
  const { 공모전인가, 공모보고서 } = await 부르기('lib/내보내기.mjs');
  const 카드 = (갈래, i, 덧 = {}) => ({ title: `공고 ${i}`, officialUrl: `https://gongmo.synk-qa.kr/notice/${i}`, url: null, facts: [...(갈래 ? [{ name: '갈래', value: 갈래, sourceUrl: null, quote: null }] : []), ...(덧.facts || [])], ...(덧.title ? { title: 덧.title } : {}) });
  const 갈래들 = [['공모전', true], ['영화제', true], ['AI 영상 공모', true], [null, true],
    ['AI 경진대회', true], ['챌린지', true], ['어워드', true], ['Startup Challenge', true],
    ['해커톤', true], ['AI Hackathon', true], ['AI 해커톤 공모', true],
    ['정부 지원사업 공모', false], ['정부 지원사업 해커톤', false], ['창업 지원사업', false], ['영상 용역 입찰', false], ['액셀러레이터 모집', false], ['스타트업 크레딧', false],
    // 12-17 강사 모집 갈래를 걷었다(유호님 「강사 모집 지원은 없애자」): 강사 · 전문가 · 컨설턴트 인력풀과 운영기관 모집도 지도로 가지 않는다
    ['강사 모집', false], ['AI 강사 인력풀 모집', false], ['소상공인 컨설턴트 모집 지원사업', false], ['교육 운영기관 모집', false], ['전문가 풀', false], ['멘토링 지원사업', false], ['해외리드', false]];
  for (const [갈래, 기대] of 갈래들) assert.equal(공모전인가(카드(갈래, 0)), 기대, String(갈래));
  // 비영상 해커톤 · 개발자 경진대회 · 개발 플랫폼도 영상 출품 해커톤 · 조기 마감 정정 공지와 함께 지도로 간다(12-22 해커톤 재포함)
  assert.equal(공모전인가(카드('경진대회', 90, { title: 'OO AI 에이전트 개발 해커톤', facts: [{ name: '트랙', value: 'SHIFT' }, { name: '영상', value: '아니오' }] })), true, '갈래가 경진대회인 비영상 해커톤 통과');
  assert.equal(공모전인가(카드('경진대회', 901, { title: 'AIHackathon: AI Agents Challenge 2026', facts: [{ name: '영상', value: '아니오' }] })), true, '붙여 쓴 영문 AIHackathon 통과');
  assert.equal(공모전인가(카드('경진대회', 902, { title: '2026 인공지능코딩 경진대회', facts: [{ name: '영상', value: '아니오' }] })), true, '코딩 경진대회 통과');
  assert.equal(공모전인가(카드('경진대회', 9020, { title: '바이브코딩 경진대회', facts: [{ name: '영상', value: '아니오' }] })), true, '바이브코딩 경진대회 통과');
  assert.equal(공모전인가(카드('경진대회', 9021, { title: 'AI 사진 판독 경진대회', facts: [{ name: '트랙', value: 'SHIFT' }, { name: '영상', value: '아니오' }, { name: '제출물', value: '학습 모델 파일(.onnx)' }] })), true, '학습 모델 파일(.onnx)을 내는 경진대회 통과');
  assert.equal(공모전인가(카드('공모전', 90211, { title: 'AI 활용 수업 혁신 공모전', facts: [{ name: '트랙', value: 'SHIFT' }, { name: '영상', value: '아니오' }, { name: '제출물', value: '교수·학습 모델 설계안, 수업 지도안' }] })), true, '교육 공모 교수·학습 모델 제출물 오탐 방지');
  assert.equal(공모전인가(카드('공모전', 90212, { title: '캐릭터 3D 공모전', facts: [{ name: '트랙', value: '일반' }, { name: '영상', value: '아니오' }, { name: '제출물', value: '3D 모델 파일(.obj), 작품 설명서' }] })), true, '3D 모델 파일(.obj) 제출물 오탐 방지');
  assert.equal(공모전인가(카드('경진대회', 9022, { title: '2026 AI 비즈니스 모델 개발 경진대회', facts: [{ name: '트랙', value: 'SHIFT' }, { name: '영상', value: '아니오' }, { name: '제출물', value: '사업계획서' }] })), true, '비즈니스 모델 개발 경진대회 오탐 방지');
  assert.equal(공모전인가(카드('공모전', 9023, { title: 'AI 활용 수업 모델 개발 공모전', facts: [{ name: '트랙', value: 'SHIFT' }, { name: '영상', value: '아니오' }, { name: '제출물', value: '수업 지도안' }] })), true, '수업 모델 개발 공모전 오탐 방지');
  assert.equal(공모전인가(카드('경진대회', 9024, { title: 'AI 기반 사진 데이터 분석 경진대회', facts: [{ name: '트랙', value: 'SHIFT' }, { name: '영상', value: '아니오' }, { name: '제출물', value: '분석 보고서, 기획서' }] })), true, '비개발 데이터 분석 경진대회 오탐 방지');
  assert.equal(공모전인가(카드('챌린지', 9025, { title: 'AI 노코딩 챌린지', facts: [{ name: '트랙', value: 'SHIFT' }, { name: '영상', value: '아니오' }, { name: '제출물', value: '서비스 기획서' }] })), true, 'AI 노코딩 챌린지 오탐 방지');
  assert.equal(공모전인가({ title: 'Kaggle LLM Challenge 2026', officialUrl: 'https://www.kaggle.com/competitions/llm-2026', url: null, facts: [{ name: '갈래', value: '경진대회' }, { name: '영상', value: '아니오' }] }), true, '개발 플랫폼(kaggle.com) 대회 통과');
  assert.equal(공모전인가(카드('해커톤', 903, { title: 'AI 에이전트 개발 해커톤', facts: [{ name: '영상', value: '영상은 데모 시연만 제출' }] })), true, '영상 사실이 자유문장이어도 해커톤 통과');
  assert.equal(공모전인가(카드('해커톤', 91, { title: 'Global AI Film Hackathon 2026', facts: [{ name: '트랙', value: '영상' }] })), true, '트랙: 영상인 AI 영화제 해커톤 유지');
  assert.equal(공모전인가(카드('해커톤', 92, { title: 'AI 단편영상 해커톤', facts: [{ name: '영상', value: '「예」' }] })), true, '낫표 정규화된 영상: 「예」 AI 영상 해커톤 유지');
  assert.equal(공모전인가(카드('해커톤', 921, { title: '기존 수집 AI 해커톤', facts: [{ name: '트랙', value: 'SHIFT' }, { name: '영상', value: '아니오' }, { name: '접수 상태', value: '마감' }] })), true, '이미 수집된 해커톤의 조기 마감 정정 공지는 accepting:false 전달을 위해 통과');
  assert.equal(공모전인가(카드('공모전', 922, { title: '2026 공공데이터 활용 행정혁신 아이디어 공모전', facts: [{ name: '트랙', value: 'SHIFT' }, { name: '영상', value: '아니오' }, { name: '제출물', value: '기획서, 발표자료' }] })), true, '비개발 AI 활용 SHIFT 공모전 유지');
  assert.equal(공모전인가(카드('정부 지원사업', 93, { title: 'AI 영상 지원사업', facts: [{ name: '트랙', value: '영상' }] })), false, '지원사업은 영상이어도 지도 밖');
  assert.equal(공모전인가(카드('해커톤', 94, { title: 'AI 강사 모집' })), false, '갈래가 해커톤이어도 강사 모집 제목은 지도 밖');
  const 보고서 = 공모보고서({ slot: '2026-12-03T01:30:00.000Z', who: 'gpt', job: 'contest-gpt', status: 'ok', cards: 갈래들.map(([갈래], i) => 카드(갈래, i)) });
  assert.deepEqual(보고서.items.map((x) => x.title), ['공고 0', '공고 1', '공고 2', '공고 3', '공고 4', '공고 5', '공고 6', '공고 7', '공고 8', '공고 9', '공고 10']);
  assert.equal(보고서.importedAt, '2026-12-03T01:30:00.000Z', '끝난 시각이 없으면 회차 시각');
});

test('내보내기 구조화 사실: 접수 상태 닫힌 두 값(마감 · 재개)과 트랙 세 값(SHIFT · 영상 · 일반)만 결정적으로 변환하고, 자유문장 바뀐 점이나 접수 중 · 마감 연장은 상태를 바꾸지 않는다(12-08)', async () => {
  const { 공모보고서 } = await 부르기('lib/내보내기.mjs');
  const { 사실이름 } = await 부르기('lib/카드검사.mjs');
  const 그록 = require('../tools/lib/grok-contests.cjs');
  const 지도 = require('../tools/공모지도.js');
  assert.deepEqual([사실이름('접수상태'), 사실이름('트랙'), 사실이름('track'), 사실이름('분야'), 사실이름('바뀐점')], ['접수 상태', '트랙', '트랙', '분야', '바뀐 점']);

  const 기본카드 = (title, id, { 접수상태 = null, 바뀐점 = null, 트랙 = null, 분야 = null, 영상 = '아니오' } = {}) => ({
    title, officialUrl: `https://agent.synk-qa.kr/${id}`, url: null, deadline: '2026-12-20', aiClause: 'allowed',
    facts: [
      { name: '갈래', value: '공모전' }, { name: '영상', value: 영상 },
      ...(분야 ? [{ name: '분야', value: 분야 }] : []),
      ...(트랙 ? [{ name: '트랙', value: 트랙 }] : []),
      ...(바뀐점 ? [{ name: '바뀐 점', value: 바뀐점 }] : []),
      ...(접수상태 ? [{ name: '접수상태', value: 접수상태 }] : []),
    ],
  });
  const 항목 = (opt) => 공모보고서({
    slot: '2026-12-04T01:30:00.000Z', who: 'grok', job: 'contest-grok', status: 'ok',
    cards: [기본카드('테스트 공모전', 99, opt)],
  }).items[0];

  // 닫힌 값(마감/취소 계열 · 재개 계열)만 accepting으로 변환한다(백틱 · 마침표 · 공백 정규화 포함).
  for (const 닫힘 of ['마감', ' 마감. ', '`마감`', '조기 마감', '접수 취소', '취소', 'closed']) {
    assert.equal(항목({ 접수상태: 닫힘 }).accepting, false, `접수 상태 닫힘: ${닫힘}`);
  }
  for (const 재개 of ['재개', '`재개`', '접수 재개', '모집 재개']) {
    assert.equal(항목({ 접수상태: 재개 }).accepting, true, `접수 상태 재개: ${재개}`);
  }
  for (const 무시 of ['접수 중', '열림', 'open', '마감 연장', '마감 예정', '마감일 변경', '조기 마감 후 재개', '마감 임박']) {
    assert.equal(항목({ 접수상태: 무시 }).accepting, undefined, `접수 상태 무시: ${무시}`);
  }
  // 자유문장 바뀐 점만으로는 accepting을 추측하지 않는다.
  for (const 자유문장 of [
    '접수 마감일을 12월 25일로 변경',
    '정원 초과 신청도 추첨으로 선발',
    '12월 15일부터 접수 재개',
    '신청자가 많을 경우 조기 마감',
  ]) assert.equal(항목({ 바뀐점: 자유문장 }).accepting, undefined, `자유문장 무시: ${자유문장}`);

  // 구조화 트랙이 있으면 track을 싣고 video도 트랙에서 일관되게 도출한다(분야: 일반이 앞에 있어도 트랙: SHIFT를 가리지 않는다).
  assert.deepEqual([항목({ 분야: '일반', 트랙: 'SHIFT', 영상: '예' }).track, 항목({ 분야: '일반', 트랙: 'SHIFT', 영상: '예' }).video], ['shift', false]);
  assert.equal(항목({ 트랙: '`SHIFT`' }).track, 'shift');
  assert.deepEqual([항목({ 트랙: '영상', 영상: '아니오' }).track, 항목({ 트랙: '영상', 영상: '아니오' }).video], ['video', true]);
  assert.deepEqual([항목({ 트랙: '일반', 영상: '예' }).track, 항목({ 트랙: '일반', 영상: '예' }).video], ['general', false]);
  assert.equal(항목({ 트랙: 'SHIFT (설명 붙임)' }).track, undefined, '닫힌 값 밖의 설명 문구는 track으로 받지 않는다');

  // 지도 통합(닫힘 → 일반 회차 유지 → 재개)
  const 첫보고 = 공모보고서({ slot: '2026-12-03T01:30:00.000Z', who: 'gpt', job: 'contest-gpt', status: 'ok', cards: [
    기본카드('비 마이 에이전트 활용 공모전', 1, { 트랙: 'SHIFT' }),
    기본카드('공공 AX 자동화 아이디어 공모전', 2, { 트랙: 'SHIFT' }),
  ] });
  const 조기마감보고 = 공모보고서({ slot: '2026-12-04T01:30:00.000Z', who: 'grok', job: 'contest-grok', status: 'ok', cards: [
    기본카드('비 마이 에이전트 활용 공모전', 1, { 바뀐점: '12월 4일 선착순 조기 마감', 접수상태: '마감' }),
  ] });
  const 일반후속보고 = 공모보고서({ slot: '2026-12-04T12:00:00.000Z', who: 'muse', job: 'contest-muse', status: 'ok', cards: [
    기본카드('비 마이 에이전트 활용 공모전', 1, { 접수상태: '접수 중' }),
  ] });
  const 닫힘열린 = 지도.열린영상(그록.합치기({ items: [] }, [첫보고, 조기마감보고, 일반후속보고]), { items: [] }, '2026-12-08');
  assert.deepEqual(닫힘열린.map((x) => x.전체이름), ['공공 AX 자동화 아이디어 공모전'], '닫힌 공고는 일반 회차(접수 중)가 와도 닫힘을 유지한다');
  const 재개보고 = 공모보고서({ slot: '2026-12-05T01:30:00.000Z', who: 'grok', job: 'contest-grok', status: 'ok', cards: [
    기본카드('비 마이 에이전트 활용 공모전', 1, { 바뀐점: '추가 모집 시작', 접수상태: '재개' }),
  ] });
  const 재개열린 = 지도.열린영상(그록.합치기({ items: [] }, [첫보고, 조기마감보고, 일반후속보고, 재개보고]), { items: [] }, '2026-12-08');
  assert.deepEqual(재개열린.map((x) => x.전체이름).sort(), ['공공 AX 자동화 아이디어 공모전', '비 마이 에이전트 활용 공모전']);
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
  const 해커톤제외 = /개발 중심의 AI 해커톤|해커톤[^\n.]{0,12}제외|비개발 공모전/;
  for (const name of ['contest-gpt.md', 'contest-gemini.md', 'contest-grok.md', 'contest-muse.md', 'gemini-contest-gemini.md']) {
    const 글 = 읽기('요청문', name);
    assert.match(글, /SHIFT/, `${name}: SYNK SHIFT 커리어 갈래 포함`);
    assert.match(글, /바이브코딩 · AI 서비스 · 도구 개발 해커톤과 경진대회\(국내외 · 지역\/지자체 · 대학\/기관 AI 해커톤 포함\)/, `${name}: 해커톤 수집 지시`);
    assert.match(글, /공모전 · 영화제 · 해커톤 · 경진대회 · 지원사업/, `${name}: 갈래에 해커톤`);
    assert.match(글, /전북 · 전주 지역 해커톤/, `${name}: 전북 지역 해커톤`);
    assert.doesNotMatch(글, 해커톤제외, `${name}: 해커톤 제외 문구 없음`);
    assert.match(글, /글로 쓰는.*공모전|글쓰기.*아이디어|글쓰기 · 기획/, `${name}: 글쓰기 · 기획 공모 수집 지시`);
    assert.match(글, /새로 찾은 공고 가운데.*선착순.*조기 종료/, `${name}: 신규 선착순 조기 마감 제외`);
    assert.match(글, /선착순 조기 마감.*바뀐 점|바뀐 점.*선착순 조기 마감/, `${name}: 기수집 공고 선착순 조기 마감 정정 공지 예외`);
    assert.match(글, /접수 상태/, `${name}: 닫힌 구조화 사실 '접수 상태' 안내`);
    assert.match(글, /트랙.*SHIFT|SHIFT.*영상.*일반/, `${name}: 닫힌 구조화 사실 '트랙' 안내`);
  }
  const 공모조건 = 읽기('조건표', 'contest.md');
  assert.match(공모조건, /SYNK SHIFT 커리어/);
  assert.match(공모조건, /AI 서비스\/모델 개발 해커톤 · 경진대회\(지역 · 오프라인 해커톤 포함\)/);
  assert.match(공모조건, /제출물 자체의 AI 기능을 금지한 개발 · 해커톤 공모/);
  assert.match(공모조건, /강사 · 강사 인력풀 · 전문가 풀 · 운영기관 모집 공고/);
  assert.doesNotMatch(공모조건, 해커톤제외);
  assert.match(공모조건, /글쓰기 · 수기 · 사례 · 정책 · 아이디어 · 기획서 공모/);
  assert.match(공모조건, /선착순 인원 마감 등으로 조기 종료/);
});

test('contest-muse · benchmark-product-muse(12-09): 뮤즈는 글로벌 AI 영화제 중심(3일 제한 완화) · 오픈소스 및 해외 제품 벤치마킹을 돌고, info-muse도 3일 제한을 완화한다', async () => {
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const 읽기 = (...p) => fs.readFileSync(path.join(코드, ...p), 'utf8');
  const 목록 = 목록읽기();
  const 뮤즈 = 목록.find((j) => j.id === 'contest-muse');
  assert.equal(뮤즈.export, 'contest-report');
  assert.match(뮤즈.readers, /PC 공모 지도 갱신 15:30 · 21:00 · 다음 날 09:30\(글로벌 AI 영화제 · 공식 게시판 훑기 포함\)/);
  const 벤치뮤즈 = 목록.find((j) => j.id === 'benchmark-product-muse');
  assert.deepEqual([벤치뮤즈.section, 벤치뮤즈.who, 벤치뮤즈.lane, 벤치뮤즈.export, 벤치뮤즈.schedule, 벤치뮤즈.deadlineMin, 벤치뮤즈.timeoutMin, 벤치뮤즈.prompt],
    ['benchmark', 'muse', 'muse', 'none', { times: ['10:00'], weekdays: null }, 120, 30, '요청문/benchmark-product-muse.md']);
  const raw = JSON.parse(fs.readFileSync(path.join(코드, '목록.json'), 'utf8'));
  assert.doesNotMatch(raw.설명, /contest-muse · info-muse/);
  assert.match(raw.설명, /benchmark-product-muse/);
  const 공모뮤즈글 = 읽기('요청문', 'contest-muse.md');
  assert.match(공모뮤즈글, /글로벌 AI 영화제/);
  assert.match(공모뮤즈글, /FilmFreeway/);
  assert.match(공모뮤즈글, /게시일이 3일보다 이전.*카드로 만든다/);
  assert.match(공모뮤즈글, /아직 시작하지 않은 미래 접수 예정 공고는 제외/);
  const 정보뮤즈글 = 읽기('요청문', 'info-muse.md');
  assert.match(정보뮤즈글, /최근 14일 이내.*게시일이 따로 안 적혀 있어도 카드로 만든다/);
  assert.match(정보뮤즈글, /게시일이 14일보다 오래되었거나 원문에 게시일이 아예 적혀 있지 않은 공지/);
  const 벤치뮤즈글 = 읽기('요청문', 'benchmark-product-muse.md');
  for (const 필수 of ['GitHub', 'Hugging Face', 'Product Hunt', '0번 동결 차단', '대상 부서', '핵심 흐름', '첫 가치 체감', '전환·재방문 장치', '검증 수치', '한계·주의', '첫 번째 `검증 수치`는 반드시 카드의 대표 출처']) {
    assert.ok(벤치뮤즈글.includes(필수), `benchmark-product-muse.md: ${필수}`);
  }
});

test('요청문 · 조건표 · 카드검사(12-22): SHIFT 고정 원천 · 해커톤 원천 · 비용 · 수상 규모 사실, 유료 결제 필수 메모', async () => {
  const 읽기 = (...p) => fs.readFileSync(path.join(코드, ...p), 'utf8');
  for (const name of ['contest-gpt.md', 'contest-gemini.md', 'contest-grok.md', 'contest-muse.md', 'gemini-contest-gemini.md']) {
    const 글 = 읽기('요청문', name);
    for (const 원천 of ['dacon.io', 'aifactory.space', 'devpost.com', 'kaggle.com', 'aihub.or.kr', 'hackable.co.kr', 'event-us.kr', 'data.go.kr', 'k-startup.go.kr', 'nipa.kr', 'nia.or.kr', '과학기술정보통신부', '위비티 · 씽굿 · 올콘']) {
      assert.ok(글.includes(원천), `${name}: ${원천}`);
    }
    assert.match(글, /논문\/리포트 · 기획\/아이디어 · 글쓰기\/에세이 · IT\/SW/, `${name}: 모음 사이트 카테고리`);
    assert.match(글, /`비용`.*`유료 결제 필수`.*`무료 크레딧 지원`.*`무료`/, `${name}: 비용 사실`);
    assert.match(글, /`수상 규모`.*총 22편, 750만 원/, `${name}: 수상 규모 사실`);
  }
  assert.match(읽기('요청문', 'contest-muse.md'), /20장 안에서 AI 영상 공고와 SHIFT 커리어 공고를 균형/);
  const 공모조건 = 읽기('조건표', 'contest.md');
  const 거르지않음 = 공모조건.indexOf('## 거르지 않을 것'), 유료 = 공모조건.indexOf('유료 결제 필수');
  assert.ok(거르지않음 > 0 && 유료 > 거르지않음, '유료 결제 필수 공고는 거르지 않을 것에 든다');
  const { 사실이름 } = await 부르기('lib/카드검사.mjs');
  assert.deepEqual(['참가비', '유료 여부', 'cost', '수상 규모', '시상 규모', '수상편수', '시상 내역', '접수 상태', 'track'].map(사실이름),
    ['비용', '비용', '비용', '수상 규모', '수상 규모', '수상 규모', '수상 규모', '접수 상태', '트랙']);
});
