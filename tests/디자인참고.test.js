'use strict';
/* 디자인 참고 사흘 수집(12-01). 바깥 사이트 · 조사관 · 서버는 부르지 않는다 — 글과 임시 보관함으로 본다. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 디 = require('../tools/수집/디자인참고.js');

const RSS = `<?xml version="1.0"?><rss><channel><title>Awwwards - Sites of the day</title><link>https://www.awwwards.com</link>
<item><title>Daddy Yankee</title><description><![CDATA[<div><img src='https://www.awwwards.com/x.png'/></div>Official website &amp; story.]]></description><pubDate>Tue, 01 Dec 2026 00:00:00 +0000</pubDate><link>https://www.awwwards.com/sites/daddy-yankee</link></item>
<item><title>Bad</title><description>x</description><pubDate>Mon, 30 Nov 2026 00:00:00 +0000</pubDate><link>https://evil.example/sites/bad</link></item>
<item><title>Arc's Portfolio</title><description>VHS</description><pubDate>Sun, 29 Nov 2026 00:00:00 +0000</pubDate><link>https://www.awwwards.com/sites/arcs-portfolio</link></item>
</channel></rss>`;

test('Awwwards 공식 RSS에서 카드만 읽는다 — 소개 쪽을 열지 않고, 다른 곳 주소는 버린다', () => {
  const 카드 = 디.오늘의사이트(RSS);
  assert.deepEqual(카드.map((a) => [a.id, a.날짜, a.주소]), [
    ['awwwards:daddy-yankee', '2026-12-01', 'https://www.awwwards.com/sites/daddy-yankee'],
    ['awwwards:arcs-portfolio', '2026-11-29', 'https://www.awwwards.com/sites/arcs-portfolio'],
  ]);
  assert.equal(카드[0].소개글, 'Official website & story.');
  assert.equal(카드[0].측정주소, undefined);
});

test('Recent 글은 열람 수 · 태그 · 올린 사람을 사실 칸으로, 주소가 없으면 줄을 만들지 않는다', () => {
  const r = 디.리센트줄({ id: 'abc', title: 'Footer', category: { name: 'Web' }, stats: { opens: 3960 }, tags: [{ name: 'Dark' }], source: { url: 'https://x.com/a/status/1', account: { name: 'Pranav' } } });
  assert.equal(r.id, 'recent:abc');
  const 사실 = Object.fromEntries(디.사실칸(r, null).map((f) => [f.label, f.value]));
  assert.equal(사실['Recent 열람'], '3,960'); assert.equal(사실['태그'], 'Dark'); assert.equal(사실['올린 사람'], 'Pranav');
  assert.equal(디.리센트줄({ id: 'z', source: { url: 'javascript:1' } }).주소, '');
});

test('잰 값은 사실 칸에 실측 그대로 싣고, 조사관 답은 모르는 id를 버린다', () => {
  const 사실 = 디.사실칸({ 곳: 'Awwwards 오늘의 사이트' }, { 제목: { 글꼴: 'Inter', 크기: 72, 굵기: 700, 화면비: 5, 자간em: -0.02 }, 바탕: 'rgb(10, 10, 10)', 단추모서리: 0 });
  assert.ok(사실.some((f) => f.label === '제목 글꼴' && f.value === 'Inter 72px · 굵기 700 · 화면 너비의 5% · 자간 -0.02em'));
  assert.ok(사실.some((f) => f.label === '단추 모서리' && f.value === '0px'));
  const 답 = 디.답고르기({ sites: [{ id: 'awwwards:a', when: '랜딩 첫 화면', take: '큰 제목', skip: '' }, { id: 'awwwards:ghost', when: 'x', take: 'y' }] }, new Set(['awwwards:a']));
  assert.deepEqual(Object.keys(답), ['awwwards:a']);
});

test('판은 지난 30일 회차를 새것부터 모으고, 두 조사관의 말을 「볼 때 · 가져올 것 · 빼 둘 것」으로 나눠 싣는다', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-design-collect-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 쓰기 = (날, 이름, 값) => { fs.mkdirSync(path.join(뿌리, 날), { recursive: true }); fs.writeFileSync(path.join(뿌리, 날, 이름), JSON.stringify(값)); };
  쓰기('2026-12-01', '모음.json', { 어워즈: 디.오늘의사이트(RSS).slice(0, 1), 리센트: [] });
  쓰기('2026-12-01', '답_sol.json', { 결과: '받음', 고른답: { 'awwwards:daddy-yankee': { when: '랜딩 첫 화면', take: '사진 위 큰 제목', skip: '' } } });
  쓰기('2026-12-01', '답_carbon.json', { 결과: '받음', 고른답: { 'awwwards:daddy-yankee': { when: '발표 표지', take: '검정 바탕', skip: '큰 움직임' } } });
  쓰기('2026-11-28', '모음.json', { 어워즈: 디.오늘의사이트(RSS), 리센트: [] });
  쓰기('2026-10-01', '모음.json', { 어워즈: [{ id: 'awwwards:old', 곳: 'Awwwards 오늘의 사이트', 이름: 'Old', 주소: 'https://www.awwwards.com/sites/old' }], 리센트: [] });
  const rows = 디.디자인판(뿌리, { 오늘: '2026-12-01' });
  assert.deepEqual(rows.map((r) => [r.id, r.collectedAt]), [['awwwards:daddy-yankee', '2026-12-01'], ['awwwards:arcs-portfolio', '2026-11-28']]);
  assert.equal(rows[0].take.where, '랜딩 첫 화면');
  assert.equal(rows[0].take.how, '사진 위 큰 제목 / 검정 바탕');
  assert.equal(rows[0].take.risk, '큰 움직임');
  assert.deepEqual(rows[0].reviewers, ['SOL', '카본']);
  assert.equal(rows[0].readme, null);
});

/* ── 주간 기준판(무료 · 0크레딧) ── */
const 임시보관함 = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-design-board-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const 기준판놓기 = (보관함, 브랜드, 날, { jpg = true } = {}) => {
  const 칸 = path.join(보관함, '기준판', 날);
  fs.mkdirSync(칸, { recursive: true });
  fs.writeFileSync(path.join(칸, `기준판_${브랜드}_${날}.json`), '{}');
  if (jpg) fs.writeFileSync(path.join(칸, `기준판_${브랜드}_${날}.jpg`), 'x');
};
/** 가짜 기준판 짓기 — 받은 옵션을 적고 진짜처럼 json · jpg를 놓는다 */
const 가짜짓기 = (부름, { 실패브랜드 = null } = {}) => async (옵션) => {
  부름.push(옵션);
  if (옵션.brand === 실패브랜드) throw new Error(`${옵션.brand} 판 실패`);
  기준판놓기(옵션.archiveDir, 옵션.brand, 옵션.date);
  return { outDir: path.join(옵션.archiveDir, '기준판', 옵션.date) };
};
const 줄하나 = [{ id: 'awwwards:a', url: 'https://www.awwwards.com/sites/a' }];

test('최근기준판날 · 주간기준판필요하나 — 없으면 필요, 5일 전은 불필요, 6일 전은 필요(사흘 수집 기준 주 1회), jpg 없는 판과 기준일 뒤 판은 보지 않는다', (t) => {
  const 보관함 = 임시보관함(t);
  assert.equal(디.최근기준판날(보관함, 'synkbrief', '2026-12-08'), null);
  assert.equal(디.주간기준판필요하나(보관함, 'synkbrief', '2026-12-08'), true);
  기준판놓기(보관함, 'synkbrief', '2026-12-02');
  assert.equal(디.최근기준판날(보관함, 'synkbrief', '2026-12-08'), '2026-12-02');
  assert.equal(디.주간기준판간격일, 6);
  assert.equal(디.주간기준판필요하나(보관함, 'synkbrief', '2026-12-05'), false, '3일 전(앞 사흘 회차)');
  assert.equal(디.주간기준판필요하나(보관함, 'synkbrief', '2026-12-07'), false, '5일 전');
  assert.equal(디.주간기준판필요하나(보관함, 'synkbrief', '2026-12-08'), true, '6일 전 — Day 6 회차에서 갱신되고 Day 9로 밀리지 않는다');
  assert.equal(디.주간기준판필요하나(보관함, 'yuhobuilds', '2026-12-08'), true, '다른 브랜드 판은 세지 않는다');
  기준판놓기(보관함, 'synkbrief', '2026-12-07', { jpg: false });
  assert.equal(디.최근기준판날(보관함, 'synkbrief', '2026-12-08'), '2026-12-02', 'jpg 없는 판은 무시');
  기준판놓기(보관함, 'synkbrief', '2026-12-20');
  assert.equal(디.최근기준판날(보관함, 'synkbrief', '2026-12-09'), '2026-12-02', '기준일 뒤 판은 무시');
  assert.equal(디.주간기준판필요하나(보관함, 'synkbrief', '2026-12-09'), true);
  fs.mkdirSync(path.join(보관함, '기준판', '메모'), { recursive: true });
  assert.equal(디.최근기준판날(보관함, 'synkbrief', '2026-12-21'), '2026-12-20');
});

test('주간기준판갱신 — 무료 · 크레딧 0으로만 짓고, 6일 안 브랜드는 건너뛰며, --기준판안함이면 끄고, 한 브랜드가 실패해도 다른 브랜드는 짓는다', async (t) => {
  assert.deepEqual(디.주간기준판브랜드, ['synkbrief', 'yuhobuilds']);
  assert.equal(디.인자(['전부']).기준판함, true);
  assert.equal(디.인자(['전부', '--기준판안함']).기준판함, false);
  const 보관함 = 임시보관함(t);
  const o = { ...디.인자(['전부', '--보관함', 보관함, '--날짜', '2026-12-08']) };

  const 꺼짐부름 = [];
  assert.deepEqual(await 디.주간기준판갱신({ ...o, 기준판함: false }, 줄하나, { 기준판만들기: 가짜짓기(꺼짐부름) }), { 상태: '끔', 생성: [], 건너뜀: [] });
  assert.deepEqual(await 디.주간기준판갱신(o, [], { 기준판만들기: 가짜짓기(꺼짐부름) }), { 상태: '참고없음', 생성: [], 건너뜀: [] });
  assert.equal(꺼짐부름.length, 0);

  기준판놓기(보관함, 'synkbrief', '2026-12-04');
  const 부름 = [];
  const r = await 디.주간기준판갱신(o, 줄하나, { 기준판만들기: 가짜짓기(부름) });
  assert.equal(r.상태, '생성');
  assert.deepEqual(r.건너뜀, [{ 브랜드: 'synkbrief', 최근날: '2026-12-04' }]);
  assert.deepEqual(r.생성.map((x) => x.브랜드), ['yuhobuilds']);
  assert.deepEqual(부름, [{ brand: 'yuhobuilds', archiveDir: 보관함, date: '2026-12-08', mode: 'free', creditsUsed: 0 }]);
  for (const 옵션 of 부름) assert.ok(!Object.keys(옵션).some((k) => /dreamina/i.test(k)), '유료 옵션을 넘기지 않는다');

  const 보관함2 = 임시보관함(t);
  const 부름2 = [];
  const r2 = await 디.주간기준판갱신({ ...o, 보관함: 보관함2 }, 줄하나, { 기준판만들기: 가짜짓기(부름2, { 실패브랜드: 'synkbrief' }) });
  assert.equal(r2.상태, '생성');
  assert.deepEqual(r2.실패.map((x) => x.브랜드), ['synkbrief']);
  assert.match(r2.실패[0].까닭, /synkbrief 판 실패/);
  assert.deepEqual(r2.생성.map((x) => x.브랜드), ['yuhobuilds']);
  assert.ok(부름2.every((x) => x.mode === 'free' && x.creditsUsed === 0));

  const r3 = await 디.주간기준판갱신({ ...o, 보관함: 보관함2 }, 줄하나, { 기준판만들기: async () => { throw new Error('모두 실패'); } });
  assert.equal(r3.상태, '실패');
  assert.deepEqual(r3.건너뜀.map((x) => x.브랜드), ['yuhobuilds']);
  assert.deepEqual(r3.실패.map((x) => x.브랜드), ['synkbrief']);
});

test('main 전부 — 판.json을 쓴 뒤 무료 기준판을 짓고, 다음 회차는 최신이라 건너뛰며, 기준판이 던져도 끝 코드 0', async (t) => {
  const 보관함 = 임시보관함(t);
  const 날짜 = '2026-12-08';
  fs.mkdirSync(path.join(보관함, 날짜), { recursive: true });
  fs.writeFileSync(path.join(보관함, 날짜, '모음.json'), JSON.stringify({ 어워즈: 디.오늘의사이트(RSS).slice(0, 1), 리센트: [], 못받음: [] }));
  const 없는길 = path.join(보관함, '없는세션');
  const 인자 = ['전부', '--보관함', 보관함, '--날짜', 날짜, '--조사안함', '--올리지않음'];
  const 끝줄들 = [];
  const 원래 = console.log;
  console.log = (...a) => { 끝줄들.push(a.join(' ')); };
  t.after(() => { console.log = 원래; });
  const 돌리기 = async (기준판만들기) => {
    끝줄들.length = 0;
    const 코드 = await 디.main(인자, { 엔드포인트: 없는길, 설정env: {}, 기준판만들기 });
    return { 코드, 요약: JSON.parse(끝줄들[끝줄들.length - 1]) };
  };

  const 부름 = [];
  const 첫 = await 돌리기(가짜짓기(부름));
  assert.equal(첫.코드, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(보관함, 날짜, '판.json'), 'utf8')).length, 1);
  assert.deepEqual(부름.map((x) => [x.brand, x.mode, x.creditsUsed, x.date]), [['synkbrief', 'free', 0, 날짜], ['yuhobuilds', 'free', 0, 날짜]]);
  assert.deepEqual(첫.요약.기준판, { 상태: '생성', 생성수: 2, 건너뜀수: 0, 실패수: 0 });

  const 둘 = await 돌리기(가짜짓기(부름));
  assert.equal(둘.코드, 0);
  assert.equal(부름.length, 2, '최신이면 다시 짓지 않는다');
  assert.deepEqual(둘.요약.기준판, { 상태: '최신', 생성수: 0, 건너뜀수: 2, 실패수: 0 });

  fs.rmSync(path.join(보관함, '기준판'), { recursive: true, force: true });
  const 셋 = await 돌리기(async () => { throw new Error('기준판 터짐'); });
  assert.equal(셋.코드, 0);
  assert.deepEqual(셋.요약.기준판, { 상태: '실패', 생성수: 0, 건너뜀수: 0, 실패수: 2 });

  // 기준판 갱신 자체가 던져도(딸린을 읽다가 터짐) 수집 끝 코드는 그대로다
  const 터지는딸린 = { 엔드포인트: 없는길, 설정env: {} };
  Object.defineProperty(터지는딸린, '기준판만들기', { get() { throw new Error('딸린 터짐'); } });
  끝줄들.length = 0;
  assert.equal(await 디.main(인자, 터지는딸린), 0);
  assert.equal(JSON.parse(끝줄들[끝줄들.length - 1]).기준판.상태, '실패');

  // 「읽기」 단독 실행은 기준판을 부르지 않는다
  끝줄들.length = 0;
  const 부름4 = [];
  assert.equal(await 디.main(['읽기', '--보관함', 보관함, '--날짜', 날짜, '--조사안함'], { 엔드포인트: 없는길, 설정env: {}, 기준판만들기: 가짜짓기(부름4) }), 0);
  assert.equal(부름4.length, 0);
  assert.equal(JSON.parse(끝줄들[끝줄들.length - 1]).기준판, undefined);
});

/* ── 교차 검수 보강: 올리기 뒤 · 시간 한도 · 잠금 ── */
test('main 전부 — 기준판 짓기가 응답 없이 멈춰도 시간 한도로 끊고, 판.json 쓰기 · 올리기가 먼저 끝나며 끝 코드 0과 요약 JSON을 낸다', async (t) => {
  const 올 = require('../tools/수집/워크스페이스올리기.js');
  const 보관함 = 임시보관함(t);
  const 날짜 = '2026-12-08';
  fs.mkdirSync(path.join(보관함, 날짜), { recursive: true });
  fs.writeFileSync(path.join(보관함, 날짜, '모음.json'), JSON.stringify({ 어워즈: 디.오늘의사이트(RSS).slice(0, 1), 리센트: [], 못받음: [] }));
  const 차례 = [];
  const 원래 = { log: console.log, 올리기: 올.올리기, 판단쓰기: 올.판단쓰기 };
  const 끝줄들 = [];
  console.log = (...a) => { 끝줄들.push(a.join(' ')); };
  올.올리기 = async (갈래, rows) => {
    차례.push(['올리기', 갈래, rows.length, fs.existsSync(path.join(보관함, 날짜, '판.json'))]);
    return { stored: true, changed: true, decisions: [] };
  };
  올.판단쓰기 = () => {};
  const keep = setInterval(() => {}, 1000); // 멈춘 짓기 + unref 타이머만 남아도 시험 이벤트 루프가 비지 않게
  t.after(() => { clearInterval(keep); console.log = 원래.log; 올.올리기 = 원래.올리기; 올.판단쓰기 = 원래.판단쓰기; });

  const 시작 = Date.now();
  const 멈춤 = (옵션) => { 차례.push(['기준판', 옵션.brand]); return new Promise(() => {}); };
  const 코드 = await 디.main(['전부', '--보관함', 보관함, '--날짜', 날짜, '--조사안함'], { 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, 기준판만들기: 멈춤, 기준판시간한도ms: 50 });
  assert.equal(코드, 0);
  assert.ok(Date.now() - 시작 < 10_000, '멈춘 짓기를 끝없이 기다리지 않는다');
  const 요약 = JSON.parse(끝줄들[끝줄들.length - 1]);
  assert.equal(요약.올림, '바뀜');
  assert.deepEqual(요약.기준판, { 상태: '실패', 생성수: 0, 건너뜀수: 0, 실패수: 2 });
  assert.deepEqual(차례, [['올리기', 'design', 1, true], ['기준판', 'synkbrief'], ['기준판', 'yuhobuilds']], '판.json → 올리기 → 기준판 차례');
  assert.ok(끝줄들.some((l) => /50ms 안에 끝나지 않았다/.test(l)));
  assert.equal(fs.existsSync(path.join(보관함, '기준판', '.weekly-board.lock')), false, '잠금을 풀고 끝난다');
});

test('주간기준판갱신 — 겹쳐 두 번 불러도 잠금 안에서 다시 봐 두 번째는 앞 판을 보고 짓지 않고, 못 얻은 잠금 · 묵은 잠금 · undefined 거절을 안전히 처리한다', async (t) => {
  const 보관함 = 임시보관함(t);
  const o = { ...디.인자(['전부', '--보관함', 보관함, '--날짜', '2026-12-08']) };
  const 부름 = [];
  const 느린짓기 = async (옵션) => { 부름.push(옵션.brand); await new Promise((r) => { setTimeout(r, 40); }); 기준판놓기(옵션.archiveDir, 옵션.brand, 옵션.date); };
  const [가, 나] = await Promise.all([디.주간기준판갱신(o, 줄하나, { 기준판만들기: 느린짓기 }), 디.주간기준판갱신(o, 줄하나, { 기준판만들기: 느린짓기 })]);
  assert.deepEqual(부름, ['synkbrief', 'yuhobuilds'], '브랜드마다 한 번만 짓는다');
  const 결과들 = [가, 나].map((r) => r.상태).sort();
  assert.deepEqual(결과들, ['생성', '최신']);
  const 둘째 = [가, 나].find((r) => r.상태 === '최신');
  assert.deepEqual(둘째.건너뜀, [{ 브랜드: 'synkbrief', 최근날: '2026-12-08' }, { 브랜드: 'yuhobuilds', 최근날: '2026-12-08' }]);
  const 락 = path.join(보관함, '기준판', '.weekly-board.lock');
  assert.equal(fs.existsSync(락), false);

  // 다른 실행이 잠금을 쥐고 있으면 기다림 한도 뒤 「건너뜀」만 남기고 던지지 않는다
  const 보관함2 = 임시보관함(t);
  const o2 = { ...o, 보관함: 보관함2 };
  fs.mkdirSync(path.join(보관함2, '기준판'), { recursive: true });
  const 락2 = path.join(보관함2, '기준판', '.weekly-board.lock');
  fs.writeFileSync(락2, '{}');
  const 부름2 = [];
  const 잠김 = await 디.주간기준판갱신(o2, 줄하나, { 기준판만들기: 가짜짓기(부름2), 기준판락기다림ms: 80 });
  assert.equal(잠김.상태, '건너뜀');
  assert.match(잠김.까닭, /잠금/);
  assert.equal(부름2.length, 0);
  assert.equal(fs.existsSync(락2), true, '남의 잠금은 지우지 않는다');

  // 10분 넘은 잠금은 죽은 실행의 것으로 보고 회수한다
  const 옛 = new Date(Date.now() - 11 * 60_000);
  fs.utimesSync(락2, 옛, 옛);
  const 회수 = await 디.주간기준판갱신(o2, 줄하나, { 기준판만들기: 가짜짓기(부름2), 기준판락기다림ms: 80 });
  assert.equal(회수.상태, '생성');
  assert.equal(부름2.length, 2);
  assert.equal(fs.existsSync(락2), false);

  // undefined로 거절해도 TypeError 없이 실패로 적는다
  const 보관함3 = 임시보관함(t);
  const r3 = await 디.주간기준판갱신({ ...o, 보관함: 보관함3 }, 줄하나, { 기준판만들기: () => Promise.reject() });
  assert.equal(r3.상태, '실패');
  assert.deepEqual(r3.실패.map((x) => x.까닭), ['알 수 없는 오류', '알 수 없는 오류']);
});
