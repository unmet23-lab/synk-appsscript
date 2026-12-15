'use strict';
/* 디자인 참고 사흘 수집(12-01). 바깥 사이트 · 조사관 · 서버는 부르지 않는다 — 글과 임시 보관함으로 본다. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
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
test('main 전부 — 기준판 짓기가 응답 없이 멈춰도 시간 한도로 끊고, 올리기 · 판.json 쓰기가 먼저 끝나며 끝 코드 0과 요약 JSON을 낸다', async (t) => {
  const 올 = require('../tools/수집/워크스페이스올리기.js');
  const 보관함 = 임시보관함(t);
  const 날짜 = '2026-12-08';
  fs.mkdirSync(path.join(보관함, 날짜), { recursive: true });
  fs.writeFileSync(path.join(보관함, 날짜, '모음.json'), JSON.stringify({ 어워즈: 디.오늘의사이트(RSS).slice(0, 1), 리센트: [], 못받음: [] }));
  const 차례 = [];
  const 원래 = { log: console.log, 디자인올리기: 올.디자인올리기, 판단쓰기: 올.판단쓰기 };
  const 끝줄들 = [];
  console.log = (...a) => { 끝줄들.push(a.join(' ')); };
  // 디자인 참고 칸은 선조회 → 거르기 → 올리기 한 길(디자인올리기)로 올린다. 짓기에 빈 제외 목록을 넘겨 판을 받는다(짓기는 세션을 다시 보느라 Promise다).
  // 판.json은 서버가 받은(stored:true) 뒤에 쓴다 — 늦게 끝난 옛 회차가 새 회차의 판.json을 먼저 덮지 않게(GPT 6.2 SOL MAX GI2)
  올.디자인올리기 = async (짓기) => {
    const rows = await 짓기(new Set());
    차례.push(['올리기', 'design', rows.length, fs.existsSync(path.join(보관함, 날짜, '판.json'))]);
    return { stored: true, changed: true, decisions: [], rows };
  };
  올.판단쓰기 = () => {};
  const keep = setInterval(() => {}, 1000); // 멈춘 짓기 + unref 타이머만 남아도 시험 이벤트 루프가 비지 않게
  t.after(() => { clearInterval(keep); console.log = 원래.log; 올.디자인올리기 = 원래.디자인올리기; 올.판단쓰기 = 원래.판단쓰기; });

  const 시작 = Date.now();
  const 멈춤 = (옵션) => { 차례.push(['기준판', 옵션.brand]); return new Promise(() => {}); };
  const 코드 = await 디.main(['전부', '--보관함', 보관함, '--날짜', 날짜, '--조사안함'], { 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, 기준판만들기: 멈춤, 기준판시간한도ms: 50 });
  assert.equal(코드, 0);
  assert.ok(Date.now() - 시작 < 10_000, '멈춘 짓기를 끝없이 기다리지 않는다');
  const 요약 = JSON.parse(끝줄들[끝줄들.length - 1]);
  assert.equal(요약.올림, '바뀜');
  assert.deepEqual(요약.기준판, { 상태: '실패', 생성수: 0, 건너뜀수: 0, 실패수: 2 });
  assert.deepEqual(차례, [['올리기', 'design', 1, false], ['기준판', 'synkbrief'], ['기준판', 'yuhobuilds']], '올리기 → 판.json → 기준판 차례');
  assert.equal(JSON.parse(fs.readFileSync(path.join(보관함, 날짜, '판.json'), 'utf8')).length, 1, '서버가 받은 판을 기준판보다 먼저 적었다');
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

/* ── 디자인 참고 칸 선조회 · 사전 거르기 · expectedExclusionsSeq 낙관적 잠금(설계 docs/설계_솔리오_디자인부_공동템플릿_20261208.md 9절 · 12.1절 4항) ── */
const 올리기모듈 = require('../tools/수집/워크스페이스올리기.js');
const 디자인날 = '2026-12-08';
/** 오늘 회차에 Awwwards 줄 여럿을 놓은 보관함 */
const 디자인보관함 = (t, 이름들 = ['a', 'b', 'c', 'old181']) => {
  const 보관함 = 임시보관함(t);
  fs.mkdirSync(path.join(보관함, 디자인날), { recursive: true });
  fs.writeFileSync(path.join(보관함, 디자인날, '모음.json'), JSON.stringify({
    어워즈: 이름들.map((n) => ({ id: `awwwards:${n}`, 곳: 'Awwwards 오늘의 사이트', 이름: `Site ${n}`, 주소: `https://www.awwwards.com/sites/${n}` })), 리센트: [], 못받음: [],
  }));
  return 보관함;
};
const 짓기of = (보관함) => (제외) => 디.디자인판(보관함, { 오늘: 디자인날, 제외 });
const 판단파일of = (보관함) => path.join(보관함, 올리기모듈.판단파일);
const 판단읽기 = (보관함) => { try { return JSON.parse(fs.readFileSync(판단파일of(보관함), 'utf8')); } catch { return null; } };
/** 작업실예약.js parse()와 같은 꼴로 던지는 오류 */
const 서버오류 = (status, data = {}) => Object.assign(new Error(`실패(${status})`), { status, data });
const 낡음 = (목록) => 서버오류(409, { error: '낡음', code: 'SYNK_COLLECTED_EXCLUSIONS_STALE', ...목록 });
/** 가짜 연결: get · post 차례대로 정한 답(함수면 불러서, 오류면 던짐)을 낸다 */
function 가짜연결({ 선조회, 올림답들 = [] }) {
  const 부름 = { get: [], post: [] };
  const ws = {
    async get(p) { 부름.get.push(p); const v = typeof 선조회 === 'function' ? 선조회() : 선조회; if (v instanceof Error) throw v; return v; },
    async post(p, body) {
      부름.post.push({ p, body: JSON.parse(JSON.stringify(body)) });
      const 답 = 올림답들.shift();
      const v = typeof 답 === 'function' ? await 답(body) : 답;
      if (v instanceof Error) throw v;
      return v;
    },
  };
  return { 연결: async () => ws, 부름 };
}
const 저장답 = (rows, 목록) => ({ stored: true, changed: true, decisions: [], ...목록 });

test('선조회: 방금 삭제한 출처와 181일 전에 삭제한 출처, 안 씀 출처가 바로 이번 회차 판에서 빠지고, 번호를 실어 올린다', async (t) => {
  const 보관함 = 디자인보관함(t);
  const 목록 = { deletedSourceIds: ['awwwards:a', 'awwwards:old181'], skippedSourceIds: ['awwwards:c'], exclusionsSeq: 7 };
  const { 연결, 부름 } = 가짜연결({ 선조회: 목록, 올림답들: [저장답(null, 목록)] });
  const 답 = await 올리기모듈.디자인올리기(짓기of(보관함), { 연결, 보관함, generatedAt: '2026-12-08T01:00:00.000Z' });
  assert.deepEqual(부름.get, ['/api/collected/design/exclusions']);
  assert.equal(부름.post.length, 1);
  assert.equal(부름.post[0].p, '/api/collected/design/snapshot');
  assert.equal(부름.post[0].body.expectedExclusionsSeq, 7);
  assert.deepEqual(부름.post[0].body.rows.map((r) => r.id), ['awwwards:b'], '삭제 · 181일 전 삭제 · 안 씀은 1회 지연 없이 빠진다');
  assert.equal(답.재시도, 0);
  assert.deepEqual(답.rows.map((r) => r.id), ['awwwards:b']);
  // 받은 목록은 보관함에 날짜 절단 없이 통째로 적혀, 다음 로컬 거르기에도 그대로 쓰인다
  const 칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.삭제, 칸.안씀목록, 칸.exclusionsSeq], [['awwwards:a', 'awwwards:old181'], ['awwwards:c'], 7]);
  assert.deepEqual([...올리기모듈.디자인제외(보관함)].sort(), ['awwwards:a', 'awwwards:c', 'awwwards:old181']);
});

test('선조회: 되살린 출처는 안 씀 판단이 없으면 다시 올리고, 사람이 남긴 안 씀이 있으면 계속 뺀다(보관함 목록은 서버 목록으로 통째로 바뀐다)', async (t) => {
  const 보관함 = 디자인보관함(t);
  // 지난 회차에 받아 둔 목록: a · c 삭제
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: ['awwwards:a', 'awwwards:c'], skippedSourceIds: [], exclusionsSeq: 3 });
  올리기모듈.판단쓰기(보관함, 'design', [{ id: 'awwwards:c', status: '안 씀' }], new Date().toISOString(), { exclusionsSeq: 3 });
  assert.deepEqual([...올리기모듈.디자인제외(보관함)].sort(), ['awwwards:a', 'awwwards:c']);
  // 둘 다 되살렸고, c에는 사람이 남긴 안 씀이 그대로 있다
  const 목록 = { deletedSourceIds: [], skippedSourceIds: ['awwwards:c'], exclusionsSeq: 9 };
  const { 연결, 부름 } = 가짜연결({ 선조회: 목록, 올림답들: [{ ...저장답(null, 목록), decisions: [{ id: 'awwwards:c', status: '안 씀' }] }] });
  await 올리기모듈.디자인올리기(짓기of(보관함), { 연결, 보관함 });
  assert.deepEqual(부름.post[0].body.rows.map((r) => r.id), ['awwwards:a', 'awwwards:b', 'awwwards:old181']);
  assert.equal(부름.post[0].body.expectedExclusionsSeq, 9);
  const 칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.삭제, 칸.안씀목록, 칸.exclusionsSeq], [[], ['awwwards:c'], 9]);
  assert.deepEqual([칸.판단, 칸.판단번호], [[{ id: 'awwwards:c', status: '안 씀' }], 9], '받은 판단은 같은 응답의 목록 · 번호와 함께 잠금 한 번으로 적는다');
  assert.ok(Date.parse(칸.판단보낸때) <= Date.parse(칸.받은때), '판단보낸때는 POST 직전 시각이다');
});

test('선조회가 404(옛 서버)일 때만 보관함 목록으로 거르고 번호 없이 보내며, 곧바로 새 서버가 409를 주면 재시도로 수렴한다', async (t) => {
  const 보관함 = 디자인보관함(t);
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: ['awwwards:a'], skippedSourceIds: [], exclusionsSeq: 1 });
  const 최신 = { deletedSourceIds: ['awwwards:b'], skippedSourceIds: [], exclusionsSeq: 4 };
  const { 연결, 부름 } = 가짜연결({ 선조회: 서버오류(404, { error: '없음' }), 올림답들: [낡음(최신), 저장답(null, 최신)] });
  const 답 = await 올리기모듈.디자인올리기(짓기of(보관함), { 연결, 보관함, generatedAt: '2026-12-08T02:00:00.000Z' });
  assert.equal(부름.post.length, 2);
  assert.equal(Object.hasOwn(부름.post[0].body, 'expectedExclusionsSeq'), false, '404 뒤 첫 판은 번호 없이');
  assert.deepEqual(부름.post[0].body.rows.map((r) => r.id), ['awwwards:b', 'awwwards:c', 'awwwards:old181'], '보관함 목록으로 거른다');
  assert.equal(부름.post[1].body.expectedExclusionsSeq, 4);
  assert.deepEqual(부름.post[1].body.rows.map((r) => r.id), ['awwwards:a', 'awwwards:c', 'awwwards:old181'], '409가 준 최신 목록으로 다시 거른다');
  assert.equal(부름.post[1].body.generatedAt, '2026-12-08T02:00:00.000Z');
  assert.equal(답.재시도, 1);
  assert.equal(판단읽기(보관함).design.exclusionsSeq, 4);
});

test('선조회가 401 · 403 · 네트워크 오류 · 시간 초과면 오래된 목록으로 올리지 않고 멈춘다', async (t) => {
  const 망 = Object.assign(new TypeError('fetch failed'), {});
  const 시간 = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  const 끊김 = Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
  for (const 오류 of [서버오류(401, { code: 'SYNK_COLLECTED_LOGIN' }), 서버오류(403, { code: 'SYNK_COLLECTED_ADMIN' }), 서버오류(500, {}), 망, 시간, 끊김]) {
    const 보관함 = 디자인보관함(t);
    올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: [], skippedSourceIds: [], exclusionsSeq: 1 });
    const 앞 = fs.readFileSync(판단파일of(보관함), 'utf8');
    const { 연결, 부름 } = 가짜연결({ 선조회: 오류, 올림답들: [저장답(null, {})] });
    await assert.rejects(올리기모듈.디자인올리기(짓기of(보관함), { 연결, 보관함 }), (e) => e === 오류);
    assert.equal(부름.post.length, 0, `${오류.status || 오류.name}: 올리지 않는다`);
    assert.equal(fs.readFileSync(판단파일of(보관함), 'utf8'), 앞);
  }
  // 꼴이 틀린 선조회 답도 멈춘다
  const 보관함 = 디자인보관함(t);
  const { 연결, 부름 } = 가짜연결({ 선조회: { deletedSourceIds: [], exclusionsSeq: 1 } });
  await assert.rejects(올리기모듈.디자인올리기(짓기of(보관함), { 연결, 보관함 }), { code: 'EXCLUSIONS_SHAPE' });
  assert.equal(부름.post.length, 0);
});

test('판 올리기가 409 SYNK_COLLECTED_EXCLUSIONS_STALE이면 처음 generatedAt 그대로 최신 목록으로 다시 걸러 최대 3번 다시 보내고, 다 충돌하면 올리지 않은 채 실패한다', async (t) => {
  const 보관함 = 디자인보관함(t);
  const 목록들 = [
    { deletedSourceIds: [], skippedSourceIds: [], exclusionsSeq: 1 },
    { deletedSourceIds: ['awwwards:a'], skippedSourceIds: [], exclusionsSeq: 2 },
    { deletedSourceIds: ['awwwards:a'], skippedSourceIds: ['awwwards:b'], exclusionsSeq: 3 },
    { deletedSourceIds: [], skippedSourceIds: ['awwwards:b'], exclusionsSeq: 5 },
  ];
  const 처음 = '2026-12-08T03:00:00.000Z';
  const 셋째에됨 = 가짜연결({ 선조회: 목록들[0], 올림답들: [낡음(목록들[1]), 낡음(목록들[2]), 낡음(목록들[3]), 저장답(null, 목록들[3])] });
  const 답 = await 올리기모듈.디자인올리기(짓기of(보관함), { 연결: 셋째에됨.연결, 보관함, generatedAt: 처음 });
  assert.equal(답.재시도, 3);
  assert.equal(셋째에됨.부름.post.length, 4, '처음 1번 + 다시 3번');
  assert.deepEqual(셋째에됨.부름.post.map((x) => x.body.generatedAt), [처음, 처음, 처음, 처음], '처음 generatedAt을 바꾸지 않는다');
  assert.deepEqual(셋째에됨.부름.post.map((x) => x.body.expectedExclusionsSeq), [1, 2, 3, 5]);
  assert.deepEqual(셋째에됨.부름.post.map((x) => x.body.rows.map((r) => r.id).join(',')), [
    'awwwards:a,awwwards:b,awwwards:c,awwwards:old181', 'awwwards:b,awwwards:c,awwwards:old181', 'awwwards:c,awwwards:old181', 'awwwards:a,awwwards:c,awwwards:old181',
  ], '되살린 a는 다시 올라온다');

  const 보관함2 = 디자인보관함(t);
  const 계속 = 가짜연결({ 선조회: 목록들[0], 올림답들: [낡음(목록들[1]), 낡음(목록들[2]), 낡음(목록들[3]), 낡음({ ...목록들[3], exclusionsSeq: 6 }), 저장답(null, 목록들[3])] });
  await assert.rejects(올리기모듈.디자인올리기(짓기of(보관함2), { 연결: 계속.연결, 보관함: 보관함2, generatedAt: 처음 }), { code: 'EXCLUSIONS_STALE', status: 409 });
  assert.equal(계속.부름.post.length, 4, '네 번째 충돌 뒤 더 보내지 않는다');
  // 409가 아닌 오류(다른 409 포함)는 다시 보내지 않는다
  const 보관함3 = 디자인보관함(t);
  const 다른 = 가짜연결({ 선조회: 목록들[0], 올림답들: [서버오류(409, { code: 'SYNK_COLLECTED_DECIDER' })] });
  await assert.rejects(올리기모듈.디자인올리기(짓기of(보관함3), { 연결: 다른.연결, 보관함: 보관함3 }), { status: 409 });
  assert.equal(다른.부름.post.length, 1);
});

test('main은 디자인 참고 올리기가 실패하면 「못 올림」으로 알리고, 걸러 올린 판으로 판.json을 맞춘다', async (t) => {
  const 원래 = { log: console.log, 디자인올리기: 올리기모듈.디자인올리기, 판단쓰기: 올리기모듈.판단쓰기 };
  const 끝줄들 = [];
  console.log = (...a) => { 끝줄들.push(a.join(' ')); };
  t.after(() => { console.log = 원래.log; 올리기모듈.디자인올리기 = 원래.디자인올리기; 올리기모듈.판단쓰기 = 원래.판단쓰기; });
  const 보관함 = 디자인보관함(t);
  const 인자 = ['올리기', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'];
  const 딸린 = { 엔드포인트: path.join(보관함, '없는세션'), 설정env: {} };
  올리기모듈.디자인올리기 = async () => { throw Object.assign(new Error('디자인 참고 제외 목록이 계속 바뀌어 3번 다시 보내도 올리지 못했다'), { code: 'EXCLUSIONS_STALE', status: 409 }); };
  await 디.main(인자, 딸린);
  assert.match(JSON.parse(끝줄들.at(-1)).올림, /^못 올림 — .*3번 다시 보내도/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(보관함, 디자인날, '판.json'), 'utf8')).length, 4, '올리지 못하면 지은 판 그대로');

  올리기모듈.디자인올리기 = async (짓기) => ({ stored: true, changed: true, decisions: [], rows: await 짓기(new Set(['awwwards:a'])) });
  올리기모듈.판단쓰기 = () => {};
  await 디.main(인자, 딸린);
  assert.equal(JSON.parse(끝줄들.at(-1)).올림, '바뀜');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(보관함, 디자인날, '판.json'), 'utf8')).map((r) => r.id), ['awwwards:b', 'awwwards:c', 'awwwards:old181']);
});

test('진짜 수집 자료 서비스: 선조회와 올리기 사이에 안 씀 · 삭제가 생기고 더 새 회차 B가 저장되면, 다시 보낸 회차 A는 B를 덮지 않는다', async (t) => {
  const 회사 = path.join(__dirname, '..', 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company');
  const { Store } = await import(pathToFileURL(path.join(회사, 'store.mjs')).href);
  const { createCollectedService } = await import(pathToFileURL(path.join(회사, 'collected.mjs')).href);
  const { createDesignTemplatesService } = await import(pathToFileURL(path.join(회사, 'design-templates.mjs')).href);
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-design-e2e-'));
  const store = new Store(폴더);
  t.after(() => { store.close(); fs.rmSync(폴더, { recursive: true, force: true }); });
  let 지금 = Date.parse('2026-12-08T05:00:00.000Z');
  const clock = () => new Date(지금).toISOString();
  const collected = createCollectedService({ store, clock, sessionAlive: () => true });
  const design = createDesignTemplatesService({ store, collected, clock });
  const admin = store.createUser({ email: 'admin@example.test', name: 'Admin', role: 'admin' });
  const 기한 = new Date(지금 + 7 * 86400e3).toISOString();
  const 도구 = { session: 'pc-tool', expiresAt: 기한 }, 화면 = { session: 'browser', expiresAt: 기한 };
  const 보관함 = 디자인보관함(t, ['a', 'b', 'c', 'd']);
  const 짓기 = 짓기of(보관함);
  // 앞 판: a b c d가 올라가 있다
  collected.snapshot(admin, 'design', { version: 1, generatedAt: '2026-12-08T04:00:00.000Z', rows: 짓기(new Set()), expectedExclusionsSeq: 0 }, 도구);
  const 회차A = '2026-12-08T04:30:00.000Z', 회차B = '2026-12-08T04:45:00.000Z';
  const 부름 = [];
  let 끼어듦 = false;
  const ws = {
    async get(p) { assert.equal(p, '/api/collected/design/exclusions'); return design.exclusions(admin, 도구); },
    async post(p, body) {
      부름.push(JSON.parse(JSON.stringify(body)));
      if (!끼어듦) {
        끼어듦 = true;
        // 선조회 뒤, A가 닿기 전: 사람이 c를 안 씀으로 고르고, d를 공동 템플릿에서 삭제하고, 다른 실행이 더 새 회차 B를 올린다
        collected.decide(admin, 'design', { id: 'awwwards:c', status: '안 씀', note: '분위기 안 맞음' }, 화면);
        design.remove(admin, { sourceId: 'awwwards:d', baseSeq: design.curation(admin, 화면).meta.nextSeq }, 화면);
        const 목록 = design.exclusions(admin, 도구);
        지금 += 1000;
        collected.snapshot(admin, 'design', { version: 1, generatedAt: 회차B, rows: 짓기(new Set([...목록.deletedSourceIds, ...목록.skippedSourceIds])).slice(0, 1), expectedExclusionsSeq: 목록.exclusionsSeq }, 도구);
      }
      try { return collected.snapshot(admin, 'design', body, 도구); }
      catch (e) { throw 서버오류(e.status, { error: e.message, code: e.code, ...(e.exclusions || {}) }); }
    },
  };
  const 답 = await 올리기모듈.디자인올리기(짓기, { 연결: async () => ws, 보관함, generatedAt: 회차A });
  assert.equal(부름.length, 2, '번호 충돌 1번 뒤 다시 보낸다');
  assert.deepEqual(부름.map((b) => b.generatedAt), [회차A, 회차A]);
  assert.deepEqual(부름[1].rows.map((r) => r.id), ['awwwards:a', 'awwwards:b'], '안 씀 c와 삭제한 d를 뺀 최신 목록으로 다시 거른다');
  assert.equal(답.stored, false, '더 새 회차 B가 있으면 A는 저장되지 않는다');
  const 지금판 = collected.snapshotOf('design');
  assert.equal(지금판.generatedAt, 회차B);
  assert.deepEqual(지금판.rows.map((r) => r.id), ['awwwards:a']);
  assert.deepEqual(답.deletedSourceIds, ['awwwards:d']);
  assert.deepEqual(답.skippedSourceIds, ['awwwards:c']);
  assert.equal(판단읽기(보관함).design.exclusionsSeq, 답.exclusionsSeq);
});

/* ── GPT 6.2 SOL MAX 교차 검수 GJ1 · GJ2 · GJ3 ── */

test('GJ1 제외목록쓰기는 보관함의 exclusionsSeq를 더 작은 옛 번호로 되돌리지 않고, 판단쓰기와 서로의 칸을 지우지 않는다', (t) => {
  const 보관함 = 디자인보관함(t);
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: ['awwwards:new'], skippedSourceIds: ['awwwards:s'], exclusionsSeq: 5 });
  // 겹친 옛 회차가 늦게 번호 3의 목록을 적으려 해도 5가 남는다
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: ['awwwards:old'], skippedSourceIds: [], exclusionsSeq: 3 });
  let 칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.삭제, 칸.안씀목록, 칸.exclusionsSeq], [['awwwards:new'], ['awwwards:s'], 5]);
  // 같은 번호는 다시 적고, 더 큰 번호는 바꾼다
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: ['awwwards:new', 'awwwards:x'], skippedSourceIds: ['awwwards:s'], exclusionsSeq: 8 });
  assert.equal(판단읽기(보관함).design.exclusionsSeq, 8);
  // 판단쓰기는 제외 칸을, 제외목록쓰기는 판단 칸과 다른 칸(opensource)을 지우지 않는다
  올리기모듈.판단쓰기(보관함, 'opensource', [{ id: 'oss:1', status: '안 씀' }]);
  올리기모듈.판단쓰기(보관함, 'design', [{ id: 'awwwards:q', status: '써 볼 것' }], '2026-12-08T00:00:00.000Z', { exclusionsSeq: 8 });
  칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.삭제, 칸.exclusionsSeq, 칸.받은때], [['awwwards:new', 'awwwards:x'], 8, '2026-12-08T00:00:00.000Z']);
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: [], skippedSourceIds: [], exclusionsSeq: 9 });
  const 전체 = 판단읽기(보관함);
  assert.deepEqual(전체.design.판단, [{ id: 'awwwards:q', status: '써 볼 것' }]);
  assert.deepEqual(전체.opensource.판단, [{ id: 'oss:1', status: '안 씀' }]);
  assert.deepEqual(fs.readdirSync(보관함).filter((n) => n.endsWith('.tmp')), [], '임시 파일을 남기지 않는다');
});

test('GJ2 옛 서버(404) 대체 길: 「안 씀」이 「써 볼 것」으로 바뀐 출처는 서버 안씀목록 원본은 그대로 둔 채 더 새 판단으로 풀려 다음 판에 다시 올라간다', async (t) => {
  const 보관함 = 디자인보관함(t);
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: ['awwwards:a'], skippedSourceIds: ['awwwards:b', 'awwwards:c'], exclusionsSeq: 4 });
  // 판단 파일이 옛것이어도(최신 판단 맵에 「안 씀」이 아닌 b) 거르기에서 b를 풀어 준다
  const 파일 = 판단파일of(보관함);
  const 앞 = JSON.parse(fs.readFileSync(파일, 'utf8'));
  앞.design.판단 = [{ id: 'awwwards:b', status: '써 볼 것' }, { id: 'awwwards:c', status: '안 씀' }];
  // 판단은 제외 목록보다 뒤에 받은 전체 스냅샷이다(GPT r2 GA8: 시각이 없는 판단은 더 새 제외 목록을 이기지 못한다)
  앞.design.제외받은때 = new Date(Date.now() - 60_000).toISOString();
  앞.design.받은때 = new Date(Date.now() - 30_000).toISOString();
  fs.writeFileSync(파일, JSON.stringify(앞));
  assert.deepEqual([...올리기모듈.디자인제외(보관함)].sort(), ['awwwards:a', 'awwwards:c']);
  // 404 선조회 → 보관함 목록으로 거른 판을 올리고, 받은 판단(b는 써 볼 것)은 디자인올리기가 잠금 한 번으로 적는다. 안씀목록은 서버 원본 그대로다(GA3)
  const 없음 = 서버오류(404, {});
  const { 연결, 부름 } = 가짜연결({ 선조회: 없음, 올림답들: [{ stored: true, changed: true, decisions: [{ id: 'awwwards:b', status: '써 볼 것' }, { id: 'awwwards:c', status: '안 씀' }] }] });
  const 답 = await 올리기모듈.디자인올리기(짓기of(보관함), { 연결, 보관함 });
  assert.deepEqual(부름.post[0].body.rows.map((r) => r.id), ['awwwards:b', 'awwwards:old181']);
  assert.equal(부름.post[0].body.expectedExclusionsSeq, undefined);
  assert.equal(답.stored, true);
  const 칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.삭제, 칸.안씀목록, 칸.exclusionsSeq, 칸.판단번호], [['awwwards:a'], ['awwwards:b', 'awwwards:c'], 4, null]);
  assert.deepEqual(칸.판단, 답.decisions);
  assert.deepEqual([...올리기모듈.디자인제외(보관함)].sort(), ['awwwards:a', 'awwwards:c']);
});

test('GJ3 서버가 stored:true로 받은 뒤 보관함 쓰기가 EPERM이어도 업로드 결과를 돌려주고 경고만 남긴다', async (t) => {
  const 보관함 = 디자인보관함(t);
  const 목록 = { deletedSourceIds: ['awwwards:a'], skippedSourceIds: [], exclusionsSeq: 2 };
  const { 연결, 부름 } = 가짜연결({ 선조회: 목록, 올림답들: [저장답(null, { ...목록, exclusionsSeq: 2 })] });
  const 원래 = { rename: fs.renameSync, warn: console.warn };
  const 경고 = [];
  fs.renameSync = () => { throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' }); };
  console.warn = (...a) => 경고.push(a.join(' '));
  t.after(() => { fs.renameSync = 원래.rename; console.warn = 원래.warn; });
  const 답 = await 올리기모듈.디자인올리기(짓기of(보관함), { 연결, 보관함 });
  fs.renameSync = 원래.rename; console.warn = 원래.warn;
  assert.equal(부름.post.length, 1);
  assert.deepEqual([답.stored, 답.rows.map((r) => r.id)], [true, ['awwwards:b', 'awwwards:c', 'awwwards:old181']]);
  assert.ok(경고.length >= 1 && 경고.every((l) => /EPERM/.test(l)), '경고를 남긴다');
  assert.equal(판단읽기(보관함), null, '쓰지 못했다');
  assert.deepEqual(fs.readdirSync(보관함).filter((n) => n.endsWith('.tmp')), [], '실패한 임시 파일도 치운다');
});

test('GI2 · GI3 main: stored:false면 기존 판.json을 그대로 두고, stored:true면 같은 id라도 내용이 다른 올린 판으로 맞춘다', async (t) => {
  const 원래 = { log: console.log, 디자인올리기: 올리기모듈.디자인올리기, 판단쓰기: 올리기모듈.판단쓰기 };
  console.log = () => {};
  t.after(() => { console.log = 원래.log; 올리기모듈.디자인올리기 = 원래.디자인올리기; 올리기모듈.판단쓰기 = 원래.판단쓰기; });
  올리기모듈.판단쓰기 = () => {};
  const 보관함 = 디자인보관함(t);
  const 판파일 = path.join(보관함, 디자인날, '판.json');
  const 인자 = ['올리기', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'];
  const 딸린 = { 엔드포인트: path.join(보관함, '없는세션'), 설정env: {} };
  fs.writeFileSync(판파일, '[{"id":"b-run"}]');
  올리기모듈.디자인올리기 = async (짓기) => ({ stored: false, changed: false, decisions: [], rows: await 짓기(new Set()) });
  await 디.main(인자, 딸린);
  assert.equal(fs.readFileSync(판파일, 'utf8'), '[{"id":"b-run"}]', '더 새 회차의 판.json을 덮지 않는다');
  올리기모듈.디자인올리기 = async (짓기) => ({ stored: true, changed: true, decisions: [], rows: (await 짓기(new Set())).map((r) => ({ ...r, take: { ...r.take, how: '바뀐 내용' } })) });
  await 디.main(인자, 딸린);
  const 판 = JSON.parse(fs.readFileSync(판파일, 'utf8'));
  assert.deepEqual(판.map((r) => r.id), ['awwwards:a', 'awwwards:b', 'awwwards:c', 'awwwards:old181']);
  assert.ok(판.every((r) => r.take.how === '바뀐 내용'), '내용 변화도 반영한다');
});

/* ── GPT r2 교차 검수 GA1 · GA2 · GA3 · GA4 · GA6 · GA7 · GA8 ── */
const 수집모델 = require('../tools/수집/모델.js');
/** main을 부를 동안 디자인올리기 · 판단쓰기 · console.log(· 솔리오 세션)를 바꿔 끼운다 */
function 메인판(t, { 세션 = undefined } = {}) {
  const 원래 = { log: console.log, warn: console.warn, 디자인올리기: 올리기모듈.디자인올리기, 판단쓰기: 올리기모듈.판단쓰기, 현재세션: 수집모델.현재세션, 워크플로우읽기: 수집모델.워크플로우읽기 };
  const 끝줄들 = [], 경고 = [];
  console.log = (...a) => { 끝줄들.push(a.join(' ')); };
  console.warn = (...a) => { 경고.push(a.join(' ')); };
  const 판 = { 끝줄들, 경고, 세션, 요약: () => JSON.parse(끝줄들.filter((l) => l.startsWith('{')).at(-1)) };
  if (세션 !== undefined) {
    수집모델.현재세션 = async () => 판.세션;
    수집모델.워크플로우읽기 = async () => (판.세션 ? { sessionId: 판.세션, assignments: {} } : null);
  }
  t.after(() => { Object.assign(console, { log: 원래.log, warn: 원래.warn }); Object.assign(올리기모듈, { 디자인올리기: 원래.디자인올리기, 판단쓰기: 원래.판단쓰기 }); Object.assign(수집모델, { 현재세션: 원래.현재세션, 워크플로우읽기: 원래.워크플로우읽기 }); });
  return 판;
}
const 미룸 = () => { let 풀기; const p = new Promise((r) => { 풀기 = r; }); return { p, 풀기 }; };
const 표시판 = async (짓기, 표시) => (await 짓기(new Set())).map((r) => ({ ...r, take: { ...r.take, how: 표시 } }));
const tA = '2026-12-08T01:00:00.000Z', tB = '2026-12-08T01:30:00.000Z';
const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
/** 날 폴더 .판상태.sqlite의 한 행(없으면 null) */
const 판상태 = (폴더) => {
  if (!fs.existsSync(path.join(폴더, 디.판상태파일))) return null;
  const db = new DatabaseSync(path.join(폴더, 디.판상태파일));
  try { const 행 = db.prepare('SELECT run_at, run_ms, accepted, hash, body FROM board_state WHERE id = 1').get(); return 행 ? { ...행 } : null; } finally { db.close(); }
};
const 판해시 = (글) => crypto.createHash('sha256').update(글, 'utf8').digest('hex');
const 진것 = { 썼음: false, 내보냄: true, 까닭: '더새판있음' };
const 이긴것 = { 썼음: true, 내보냄: true, 까닭: null };

test('GA1 회차 A가 POST를 기다리는 사이 더 새 회차 B가 받고(stored:true) 판.json을 쓰면, A의 POST가 실패해도 B의 판.json을 덮지 않는다', async (t) => {
  const 판 = 메인판(t);
  올리기모듈.판단쓰기 = () => {};
  const 보관함 = 디자인보관함(t);
  const 판파일 = path.join(보관함, 디자인날, '판.json');
  const 인자 = ['올리기', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'];
  const 문 = 미룸(), 보냄A = 미룸();
  올리기모듈.디자인올리기 = async (짓기, { generatedAt }) => {
    if (generatedAt === tA) { await 짓기(new Set()); 보냄A.풀기(); await 문.p; throw 서버오류(503, { error: '잠시 못 받음' }); }
    return { stored: true, changed: true, decisions: [], rows: await 표시판(짓기, 'B판') };
  };
  const 딸린 = (g) => ({ 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, generatedAt: g });
  const A = 디.main(인자, 딸린(tA));
  await 보냄A.p;
  assert.equal(await 디.main(인자, 딸린(tB)), 0);
  assert.ok(JSON.parse(fs.readFileSync(판파일, 'utf8')).every((r) => r.take.how === 'B판'));
  문.풀기();
  assert.equal(await A, 0);
  assert.match(판.요약().올림, /^못 올림/);
  const 남은판 = JSON.parse(fs.readFileSync(판파일, 'utf8'));
  assert.equal(남은판.length, 4);
  assert.ok(남은판.every((r) => r.take.how === 'B판'), '실패한 옛 회차 A가 B의 판.json을 덮지 않는다');
  const 행 = 판상태(path.join(보관함, 디자인날));
  assert.deepEqual([행.run_at, 행.accepted, 행.hash], [tB, 1, 판해시(fs.readFileSync(판파일, 'utf8'))], '진실은 .판상태.sqlite 한 행이고 판.json은 그 사본이다');
  assert.equal(판.요약().판쓰기, '더새판있음');
  for (const 옛 of ['판.json.lock', '.판메타.json']) assert.equal(fs.existsSync(path.join(보관함, 디자인날, 옛)), false, `${옛}을 만들지 않는다`);
  // 받은 판이 없을 때 실패한 회차는 판을 남기되, 더 새 회차가 남긴 미수락 판은 덮지 않는다
  const 폴더 = path.join(임시보관함(t), 디자인날);
  assert.deepEqual(await 디.판파일쓰기(폴더, [{ id: 'B' }], { 회차시각: tB }), 이긴것);
  assert.deepEqual(await 디.판파일쓰기(폴더, [{ id: 'A' }], { 회차시각: tA }), 진것);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(폴더, '판.json'), 'utf8')), [{ id: 'B' }]);
  // 구 폴더 씨앗: 행 없이 판.json만 있으면 그 파일(수정 시각 · 미수락)을 씨앗 행으로 넣고 비교한다
  const 옛폴더 = path.join(임시보관함(t), 디자인날);
  fs.mkdirSync(옛폴더, { recursive: true });
  fs.writeFileSync(path.join(옛폴더, '판.json'), '[{"id":"옛 B"}]');
  fs.utimesSync(path.join(옛폴더, '판.json'), new Date(tB), new Date(tB));
  assert.deepEqual(await 디.판파일쓰기(옛폴더, [{ id: 'A' }], { 회차시각: tA, 수락됨: true }), 진것, '파일 시각보다 옛 회차는 이기지 못한다');
  assert.equal(fs.readFileSync(path.join(옛폴더, '판.json'), 'utf8'), '[{"id":"옛 B"}]');
  assert.deepEqual([판상태(옛폴더).run_ms, 판상태(옛폴더).accepted], [Date.parse(tB), 0]);
  // 옛 .판메타.json이 있으면 그 회차시각 · 수락됨으로 씨앗을 심는다
  const 메타폴더 = path.join(임시보관함(t), 디자인날);
  fs.mkdirSync(메타폴더, { recursive: true });
  fs.writeFileSync(path.join(메타폴더, '판.json'), '[{"id":"옛 받은 판"}]');
  fs.writeFileSync(path.join(메타폴더, '.판메타.json'), JSON.stringify({ 회차시각: tA, 수락됨: true }));
  assert.deepEqual(await 디.판파일쓰기(메타폴더, [{ id: '같은 때 미수락' }], { 회차시각: tA }), 진것, '같은 회차시각이면 수락판이 이긴다');
  assert.deepEqual(await 디.판파일쓰기(메타폴더, [{ id: '더 늦은 미수락' }], { 회차시각: tB }), 이긴것, '더 늦은 회차는 수락 여부와 상관없이 이긴다');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(메타폴더, '판.json'), 'utf8')), [{ id: '더 늦은 미수락' }]);
});

test('GA2 솔리오 세션 A로 보낸 뒤 응답을 기다리는 사이 로그아웃 · 세션 B로 바뀌면, stored:true여도(줄 id · 순서 그대로) 판.json을 쓰지 않고 기준판도 짓지 않는다', async (t) => {
  const 판 = 메인판(t, { 세션: 'sess-A' });
  올리기모듈.판단쓰기 = () => {};
  for (const 다음세션 of [null, 'sess-B']) {
    판.세션 = 'sess-A';
    const 보관함 = 디자인보관함(t);
    const 판파일 = path.join(보관함, 디자인날, '판.json');
    fs.writeFileSync(판파일, '[{"id":"앞 판"}]');
    let 보낸줄;
    올리기모듈.디자인올리기 = async (짓기) => {
      보낸줄 = await 짓기(new Set());
      판.세션 = 다음세션; // POST 응답을 기다리는 사이 바뀐다
      return { stored: true, changed: true, decisions: [], rows: 보낸줄 };
    };
    const 부름 = [];
    const 코드 = await 디.main(['전부', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'], { 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, 기준판만들기: 가짜짓기(부름), generatedAt: tA });
    assert.equal(코드, 0);
    assert.equal(보낸줄.length, 4);
    assert.equal(fs.readFileSync(판파일, 'utf8'), '[{"id":"앞 판"}]', `세션 ${다음세션}: 옛 세션 A의 판으로 덮지 않는다`);
    assert.ok(판.끝줄들.some((l) => /세션이 바뀌어 판.json을 덮지 않았다/.test(l)));
    assert.equal(부름.length, 0, '옛 세션의 답으로 기준판을 짓지 않는다');
    assert.deepEqual(판.요약().기준판, { 상태: '건너뜀', 생성수: 0, 건너뜀수: 1, 실패수: 0 });
    assert.equal(판.요약().올림, '바뀜');
    assert.equal(fs.existsSync(`${판파일}.lock`), false);
    assert.equal(fs.existsSync(path.join(보관함, 디자인날, 디.판상태파일)), false, '세션이 바뀌면 DB도 건드리지 않는다');
    assert.equal(판.요약().판쓰기, '세션바뀜');
  }
  // 세션이 그대로면 쓴다
  const 폴더 = path.join(임시보관함(t), 디자인날);
  assert.deepEqual(await 디.판파일쓰기(폴더, [{ id: 'x' }], { 회차시각: tA, 수락됨: true, 허용세션ID: 'sess-A', 세션확인: async () => 'sess-A' }), 이긴것);
  assert.deepEqual(await 디.판파일쓰기(폴더, [{ id: 'y' }], { 회차시각: tB, 수락됨: true, 허용세션ID: 'sess-A', 세션확인: async () => null }), { 썼음: false, 내보냄: false, 까닭: '세션바뀜' });
});

test('GA4 서버가 stored:true로 받은 뒤 판.json 내보내기가 실패(EPERM · EISDIR)해도 main은 죽지 않고 끝 코드 0 · 올림 바뀜을 내고, 늦게 끝난 옛 회차가 판.json을 최신 행으로 맞춘다', async (t) => {
  const 판 = 메인판(t);
  const 판단부름 = [];
  올리기모듈.판단쓰기 = (...a) => { 판단부름.push(a); };
  const 보관함 = 디자인보관함(t);
  const 판파일 = path.join(보관함, 디자인날, '판.json');
  // 판.json 자리를 비어 있지 않은 폴더로 막는다 — 이름 바꾸기가 Windows(EPERM) · POSIX(EISDIR) 모두 실패한다
  fs.mkdirSync(path.join(판파일, '막음'), { recursive: true });
  올리기모듈.디자인올리기 = async (짓기) => ({ stored: true, changed: true, decisions: [{ id: 'awwwards:a', status: '안 씀' }], rows: await 짓기(new Set()), 받은때: tB, 제외: { exclusionsSeq: 5 } });
  const 코드 = await 디.main(['올리기', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'], { 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, generatedAt: tA });
  assert.equal(코드, 0);
  assert.equal(판.요약().올림, '바뀜');
  assert.equal(판.요약().판, 4);
  assert.ok(판.경고.some((l) => /판.json을 보관함에 적지 못했다\(서버 결과는 그대로\)/.test(l)));
  assert.deepEqual(판단부름, [], '판단은 디자인올리기가 응답과 함께 적으므로 main이 따로 적지 않는다');
  assert.equal(판.요약().판쓰기, '내보내기오류');
  assert.deepEqual([판상태(path.join(보관함, 디자인날)).run_at, 판상태(path.join(보관함, 디자인날)).accepted], [tA, 1], '기록은 이미 커밋돼 있다');
  assert.ok(fs.statSync(판파일).isDirectory());
  assert.deepEqual(fs.readdirSync(path.join(보관함, 디자인날)).filter((n) => n.endsWith('.tmp') || n.endsWith('.lock')), [], '임시 파일 · 잠금이 남지 않는다');
  // 진짜 EPERM(이름 바꾸기 거절)도 같다
  const 원래rename = fs.renameSync;
  fs.renameSync = (a, b) => { if (String(b).endsWith('판.json')) throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' }); return 원래rename(a, b); };
  t.after(() => { fs.renameSync = 원래rename; });
  fs.rmSync(판파일, { recursive: true, force: true });
  assert.equal(await 디.main(['올리기', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'], { 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, generatedAt: tB }), 0);
  fs.renameSync = 원래rename;
  assert.equal(판.요약().올림, '바뀜');
  assert.equal(판.요약().판쓰기, '내보내기오류');
  assert.equal(fs.existsSync(판파일), false);
  const B행 = 판상태(path.join(보관함, 디자인날));
  assert.deepEqual([B행.run_at, B행.accepted], [tB, 1]);
  // 늦게 끝난 옛 회차 A(올리기 실패 길)는 비교에서 지지만 맞추기 단계에서 판.json을 B의 커밋된 행으로 고친다
  올리기모듈.디자인올리기 = async () => { throw 서버오류(503, {}); };
  assert.equal(await 디.main(['올리기', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'], { 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, generatedAt: tA }), 0);
  assert.equal(판.요약().판쓰기, '더새판있음');
  assert.equal(fs.readFileSync(판파일, 'utf8'), B행.body, 'B의 행으로 자가 치유한다');
});

test('GA6 A · 더 새 B 모두 stored:true일 때 B 응답이 먼저 와 판.json을 쓰면, 늦게 온 A의 stored:true가 B의 판.json을 덮지 않는다', async (t) => {
  메인판(t);
  올리기모듈.판단쓰기 = () => {};
  const 보관함 = 디자인보관함(t);
  const 판파일 = path.join(보관함, 디자인날, '판.json');
  const 인자 = ['올리기', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'];
  const 문 = 미룸(), 보냄A = 미룸();
  올리기모듈.디자인올리기 = async (짓기, { generatedAt }) => {
    if (generatedAt === tA) { const rows = await 표시판(짓기, 'A판'); 보냄A.풀기(); await 문.p; return { stored: true, changed: true, decisions: [], rows }; }
    return { stored: true, changed: true, decisions: [], rows: await 표시판(짓기, 'B판') };
  };
  const 딸린 = (g) => ({ 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, generatedAt: g });
  const A = 디.main(인자, 딸린(tA));
  await 보냄A.p;
  assert.equal(await 디.main(인자, 딸린(tB)), 0);
  문.풀기();
  assert.equal(await A, 0);
  assert.ok(JSON.parse(fs.readFileSync(판파일, 'utf8')).every((r) => r.take.how === 'B판'), '늦게 온 A가 B를 덮지 않는다');
  const 폴더 = path.join(보관함, 디자인날);
  assert.deepEqual([판상태(폴더).run_at, 판상태(폴더).accepted], [tB, 1]);
  assert.deepEqual(await 디.판파일쓰기(폴더, [], { 회차시각: tA, 수락됨: true }), 진것);
  assert.deepEqual(await 디.판파일쓰기(폴더, [], { 회차시각: tA }), 진것);
  assert.ok(JSON.parse(fs.readFileSync(판파일, 'utf8')).every((r) => r.take.how === 'B판'));
});

const t1 = '2026-12-08T01:00:00.000Z', t2 = '2026-12-08T02:00:00.000Z', t3 = '2026-12-08T03:00:00.000Z';
test('GA3 (a) 옛 t1의 「써 볼 것」 판단 뒤 t2에 X를 안 씀으로 정한 42번 목록이 오면 404 대체 길에서도 X를 뺀다', (t) => {
  const 보관함 = 디자인보관함(t);
  올리기모듈.판단쓰기(보관함, 'design', [{ id: 'awwwards:x', status: '써 볼 것' }], t1);
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: [], skippedSourceIds: ['awwwards:x'], exclusionsSeq: 42 }, t2);
  assert.deepEqual([...올리기모듈.디자인제외(보관함, null)], ['awwwards:x']);
  // 같은 번호를 더 옛 시각으로 다시 적어도 제외받은때는 뒤로 가지 않는다
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: [], skippedSourceIds: ['awwwards:x'], exclusionsSeq: 42 }, t1);
  assert.equal(판단읽기(보관함).design.제외받은때, t2);
  assert.deepEqual([...올리기모듈.디자인제외(보관함, null)], ['awwwards:x']);
});

test('GA3 (b) 42번 목록(t2) 뒤 늦게 온 옛 t1 판단과 41번 회차 판단은 적히지도 않고 안씀목록에서 X를 지우지 않는다', (t) => {
  const 보관함 = 디자인보관함(t);
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: ['awwwards:d'], skippedSourceIds: ['awwwards:x'], exclusionsSeq: 42 }, t2);
  올리기모듈.판단쓰기(보관함, 'design', [{ id: 'awwwards:x', status: '써 볼 것' }], t1);
  let 칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.안씀목록, 칸.exclusionsSeq, 칸.제외받은때, 칸.받은때, 칸.판단], [['awwwards:x'], 42, t2, undefined, undefined], '목록을 받은 때보다 옛 요청의 구버전 판단은 버린다');
  assert.deepEqual([...올리기모듈.디자인제외(보관함, null)].sort(), ['awwwards:d', 'awwwards:x']);
  // 41번 회차의 늦은 판단은 시각이 더 뒤여도 아무것도 덮지 않는다
  올리기모듈.판단쓰기(보관함, 'design', [{ id: 'awwwards:x', status: '써 볼 것' }], t3, { exclusionsSeq: 41 });
  칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.안씀목록, 칸.받은때], [['awwwards:x'], undefined]);
  // 더 새 판단이 이미 적혀 있으면 더 옛 판단은 덮지 않는다
  올리기모듈.판단쓰기(보관함, 'design', [{ id: 'awwwards:x', status: '안 씀' }], t3, { exclusionsSeq: 42 });
  올리기모듈.판단쓰기(보관함, 'design', [], t2);
  칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.받은때, 칸.판단보낸때, 칸.판단번호, 칸.판단, 칸.안씀목록], [t3, t3, 42, [{ id: 'awwwards:x', status: '안 씀' }], ['awwwards:x']]);
});

test('GA8 42번 목록(t1) 뒤 구버전 서버가 X의 안 씀을 지운 더 새 t2 전체 판단(빈 목록)을 적으면 404 대체 길에서 X가 풀린다', (t) => {
  const 보관함 = 디자인보관함(t);
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: ['awwwards:d'], skippedSourceIds: ['awwwards:x'], exclusionsSeq: 42 }, t1);
  assert.deepEqual([...올리기모듈.디자인제외(보관함, null)].sort(), ['awwwards:d', 'awwwards:x']);
  올리기모듈.판단쓰기(보관함, 'design', [], t2);
  const 칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.안씀목록, 칸.삭제, 칸.exclusionsSeq, 칸.판단보낸때, 칸.판단번호], [['awwwards:x'], ['awwwards:d'], 42, t2, null], '안씀목록은 서버 원본 그대로 둔다(GA3)');
  assert.deepEqual([...올리기모듈.디자인제외(보관함, null)], ['awwwards:d'], '삭제는 그대로, 풀린 안 씀은 다시 올라간다');
  // 새 판단에서 다른 출처를 안 씀으로 고르면 그것만 뺀다
  올리기모듈.판단쓰기(보관함, 'design', [{ id: 'awwwards:y', status: '안 씀' }, { id: 'awwwards:x', status: '써 볼 것' }], t3);
  assert.deepEqual(판단읽기(보관함).design.안씀목록, ['awwwards:x']);
  assert.deepEqual([...올리기모듈.디자인제외(보관함, null)].sort(), ['awwwards:d', 'awwwards:y']);
});

/* ── GPT r3 · Fable 5.2 설계 검토: SQLite BEGIN IMMEDIATE 잠금 · 판 한 행 · 시각 하한/상한(GA1 ~ GA10) ── */
const { spawn } = require('node:child_process');
const 워크스페이스모듈길 = path.join(__dirname, '..', 'tools', '수집', '워크스페이스올리기.js');
const 디자인모듈길 = path.join(__dirname, '..', 'tools', '수집', '디자인참고.js');
/** 자식 node 프로세스로 코드를 돌린다. 끝 코드 0이면 표준 출력을 돌려준다 */
const 자식돌리기 = (코드) => new Promise((풀기, 거절) => {
  const c = spawn(process.execPath, ['-e', 코드], { stdio: ['ignore', 'pipe', 'inherit'] });
  let 나옴 = '';
  c.stdout.on('data', (d) => { 나옴 += d; });
  c.on('error', 거절);
  c.on('exit', (끝) => (끝 === 0 ? 풀기(나옴) : 거절(new Error(`자식 끝 코드 ${끝}`))));
});
const 제외자식 = (보관함, 번호) => 자식돌리기(`require(${JSON.stringify(워크스페이스모듈길)}).제외목록쓰기(${JSON.stringify(보관함)}, { deletedSourceIds: [], skippedSourceIds: ['s${번호}'], exclusionsSeq: ${번호} })`);

test('GA2 · GA10 판단파일고치기는 워크스페이스판단.잠금.sqlite의 BEGIN IMMEDIATE 안에서 고치고, 남이 잡은 잠금은 풀릴 때까지 기다리며, 옛 .lock 파일은 보지 않는다', async (t) => {
  const 보관함 = 임시보관함(t);
  const db파일 = path.join(보관함, 올리기모듈.판단잠금파일);
  // 고치는 동안 다른 연결은 BEGIN IMMEDIATE를 잡지 못한다
  let 안에서막힘 = null;
  올리기모듈.판단파일고치기(보관함, () => {
    const 남 = new DatabaseSync(db파일);
    try { 남.exec('PRAGMA busy_timeout = 0'); 남.exec('BEGIN IMMEDIATE'); 안에서막힘 = false; 남.exec('ROLLBACK'); }
    catch (e) { 안에서막힘 = e.errcode === 5; } finally { 남.close(); }
    return null;
  });
  assert.equal(안에서막힘, true, '잠금 안에서는 남이 못 들어온다');
  // 고치기가 던지면 되돌리고 그대로 던진다. 비동기 일은 거절한다
  assert.throws(() => 올리기모듈.판단파일고치기(보관함, () => { throw new Error('터짐'); }), /터짐/);
  assert.throws(() => 올리기모듈.잠금안에서(db파일, async () => 1), /동기여야/);
  // 저널은 기본(DELETE) 그대로이고 끝나면 저널 · 임시 파일이 남지 않는다
  const 본 = new DatabaseSync(db파일);
  try { assert.equal(본.prepare('PRAGMA journal_mode').get().journal_mode, 'delete'); } finally { 본.close(); }
  assert.deepEqual(fs.readdirSync(보관함).filter((n) => /-journal$|-wal$|\.tmp$/.test(n)), []);
  // 옛 wx 잠금 파일이 남아 있어도 기다리지 않는다
  fs.writeFileSync(path.join(보관함, `${올리기모듈.판단파일}.lock`), '99999 남의 옛 잠금');
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: [], skippedSourceIds: [], exclusionsSeq: 1 });
  assert.equal(판단읽기(보관함).design.exclusionsSeq, 1);
  // 다른 프로세스가 잠금을 쥐고 있으면 42번 쓰기는 기다렸다가 풀린 뒤에 쓴다
  const 남 = new DatabaseSync(db파일);
  남.exec('BEGIN IMMEDIATE');
  let 끝남 = false;
  const 준비 = Promise.withResolvers();
  const 자식 = spawn(process.execPath, ['-e', `
    const 모듈 = require(${JSON.stringify(워크스페이스모듈길)});
    process.stdout.write('ready');
    모듈.제외목록쓰기(${JSON.stringify(보관함)}, { deletedSourceIds: [], skippedSourceIds: ['s42'], exclusionsSeq: 42 });
  `], { stdio: ['ignore', 'pipe', 'inherit'] });
  자식.stdout.once('data', 준비.resolve);
  const 기다림 = require('node:events').once(자식, 'close').then(([끝]) => {
    끝남 = true;
    assert.equal(끝, 0);
  });
  try {
    await Promise.race([준비.promise, 기다림]);
    await Promise.race([기다림, new Promise((r) => setTimeout(r, 300))]);
    assert.equal(끝남, false, '잠금이 풀릴 때까지 기다린다');
    assert.equal(판단읽기(보관함).design.exclusionsSeq, 1);
  } finally {
    남.close(); // 자식의 시작이 늦어져도 검사하기 전에는 잠금을 놓지 않는다
  }
  await 기다림;
  assert.equal(판단읽기(보관함).design.exclusionsSeq, 42);
  // 41번 · 42번이 겹쳐 여러 번 돌아도 42번 목록은 41번으로 되돌아가지 않는다
  for (let 번 = 0; 번 < 3; 번 += 1) {
    await Promise.all([제외자식(보관함, 41), 제외자식(보관함, 42), 제외자식(보관함, 41)]);
    const 칸 = 판단읽기(보관함).design;
    assert.deepEqual([칸.exclusionsSeq, 칸.안씀목록], [42, ['s42']]);
  }
  assert.deepEqual(fs.readdirSync(보관함).filter((n) => /-journal$|\.tmp$/.test(n)), []);
});

test('불변식 1 · GA1 · GA2 · GA6 · GA10 자식 프로세스 8개가 서로 다른 회차의 판파일쓰기와 41~48번 제외 목록을 동시에 겨뤄도 가장 큰 키의 판과 48번 목록이 남는다', async (t) => {
  const 보관함 = 임시보관함(t);
  const 폴더 = path.join(보관함, 디자인날);
  // 회차시각이 같은 두 판은 수락됨이, 수락 여부까지 같으면 해시가 순서를 가른다
  const 회차들 = [
    { 회차시각: '2026-12-08T01:00:00.000Z', 수락됨: true, 표: 'r0' }, { 회차시각: '2026-12-08T03:00:00.000Z', 수락됨: false, 표: 'r1' },
    { 회차시각: '2026-12-08T02:00:00.000Z', 수락됨: true, 표: 'r2' }, { 회차시각: '2026-12-08T03:00:00.000Z', 수락됨: true, 표: 'r3' },
    { 회차시각: '2026-12-08T03:00:00.000Z', 수락됨: true, 표: 'r4' }, { 회차시각: '2026-12-08T00:30:00.000Z', 수락됨: false, 표: 'r5' },
    { 회차시각: '2026-12-08T02:59:59.999Z', 수락됨: true, 표: 'r6' }, { 회차시각: '2026-12-08T01:30:00.000Z', 수락됨: false, 표: 'r7' },
  ];
  const 키of = (r) => { const body = JSON.stringify([{ id: r.표 }], null, 1); return { run_ms: Date.parse(r.회차시각), accepted: r.수락됨 ? 1 : 0, hash: 판해시(body), body, 회차시각: r.회차시각 }; };
  const 이길것 = 회차들.map(키of).sort(디.키비교).at(-1);
  for (let 판 = 0; 판 < 2; 판 += 1) {
    fs.rmSync(보관함, { recursive: true, force: true });
    fs.mkdirSync(보관함, { recursive: true });
    const 결과들 = (await Promise.all(회차들.map((r, i) => 자식돌리기(`
      const 디 = require(${JSON.stringify(디자인모듈길)}); const 올 = require(${JSON.stringify(워크스페이스모듈길)});
      (async () => {
        const 결과 = await 디.판파일쓰기(${JSON.stringify(폴더)}, [{ id: ${JSON.stringify(r.표)} }], { 회차시각: ${JSON.stringify(r.회차시각)}, 수락됨: ${r.수락됨} });
        올.디자인응답쓰기(${JSON.stringify(보관함)}, { 목록: { deletedSourceIds: ['d${41 + i}'], skippedSourceIds: ['s${41 + i}'], exclusionsSeq: ${41 + i} }, decisions: [{ id: 's${41 + i}', status: '안 씀' }], 요청시각: new Date().toISOString() });
        process.stdout.write(JSON.stringify(결과));
      })().catch((e) => { console.error(e); process.exit(1); });`)))).map((x) => JSON.parse(x));
    const 행 = 판상태(폴더);
    assert.deepEqual([행.run_ms, 행.accepted, 행.hash, 행.body], [이길것.run_ms, 이길것.accepted, 이길것.hash, 이길것.body], '가장 큰 키 (회차시각, 수락됨, 해시)가 남는다');
    assert.equal(fs.readFileSync(path.join(폴더, '판.json'), 'utf8'), 이길것.body, '판.json은 커밋된 행의 사본이다');
    assert.ok(결과들.every((r) => r.내보냄 === true), '모든 회차가 맞추기 단계를 마친다');
    assert.ok(결과들.filter((r) => r.썼음).length >= 1);
    const 칸 = 판단읽기(보관함).design;
    assert.deepEqual([칸.exclusionsSeq, 칸.삭제, 칸.안씀목록, 칸.판단번호], [48, ['d48'], ['s48'], 48], '48번 목록이 손실 없이 남는다');
    assert.deepEqual(fs.readdirSync(폴더).filter((n) => /-journal$|-wal$|\.tmp$|\.lock$/.test(n)), []);
  }
});

test('불변식 2 · GA1 · GA7 · GA9 더 새 회차 B의 판.json 교체가 EPERM · 폴더 막힘으로 실패해 내보냄 false로 끝나도, 늦게 끝난 옛 회차 A(실패 길 · stored:true 길)가 B의 커밋된 행으로 판.json을 맞춘다', async (t) => {
  const B판 = [{ id: 'B' }, { id: 'B2' }], B글 = JSON.stringify(B판, null, 1);
  for (const [막는법, A수락] of [['EPERM', false], ['EPERM', true], ['폴더', false], ['폴더', true]]) {
    const 폴더 = path.join(임시보관함(t), 디자인날);
    fs.mkdirSync(폴더, { recursive: true });
    const 판파일 = path.join(폴더, '판.json');
    // 앞 회차가 남긴 옛 판.json
    assert.deepEqual(await 디.판파일쓰기(폴더, [{ id: '앞' }], { 회차시각: '2026-12-08T00:00:00.000Z' }), 이긴것);
    const 원래rename = fs.renameSync;
    if (막는법 === 'EPERM') fs.renameSync = (a, b) => { if (b === 판파일) throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' }); return 원래rename(a, b); };
    else { fs.rmSync(판파일); fs.mkdirSync(path.join(판파일, '막음'), { recursive: true }); }
    let B결과;
    try { B결과 = await 디.판파일쓰기(폴더, B판, { 회차시각: tB, 수락됨: true }); } finally { fs.renameSync = 원래rename; }
    assert.deepEqual([B결과.썼음, B결과.내보냄, B결과.까닭], [true, false, '내보내기오류'], `${막는법}: 기록은 커밋되고 내보내기만 실패한다`);
    assert.equal(판상태(폴더).hash, 판해시(B글));
    if (막는법 === '폴더') fs.rmSync(판파일, { recursive: true, force: true });
    else assert.equal(fs.readFileSync(판파일, 'utf8'), JSON.stringify([{ id: '앞' }], null, 1), 'EPERM이면 옛 판.json이 그대로 남아 있다');
    // 늦게 끝난 옛 회차 A: 비교에서 지지만 맞추기 단계에서 판.json을 B로 고친다
    assert.deepEqual(await 디.판파일쓰기(폴더, [{ id: 'A' }], { 회차시각: tA, 수락됨: A수락 }), 진것);
    assert.equal(fs.readFileSync(판파일, 'utf8'), B글, `${막는법} · A수락 ${A수락}: B의 행으로 자가 치유한다`);
    assert.deepEqual(fs.readdirSync(폴더).filter((n) => /\.tmp$|-journal$/.test(n)), []);
  }
});

test('불변식 3 · GA5 같은 날 서버 수락판을 저장한 뒤 새 자료 · 더 늦은 generatedAt으로 전부 --올리지않음을 돌리면 판.json이 새 판으로 바뀌고 기준판도 새 판을 읽는다', async (t) => {
  const 판 = 메인판(t);
  const 보관함 = 디자인보관함(t, ['a', 'b']);
  const 폴더 = path.join(보관함, 디자인날), 판파일 = path.join(폴더, '판.json');
  올리기모듈.디자인올리기 = async (짓기) => ({ stored: true, changed: true, decisions: [], rows: await 짓기(new Set()) });
  assert.equal(await 디.main(['올리기', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'], { 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, generatedAt: tA }), 0);
  assert.deepEqual([판상태(폴더).accepted, JSON.parse(fs.readFileSync(판파일, 'utf8')).length], [1, 2]);
  // 새 자료가 들어온다
  fs.writeFileSync(path.join(폴더, '모음.json'), JSON.stringify({ 어워즈: ['a', 'b', 'c'].map((n) => ({ id: `awwwards:${n}`, 곳: 'Awwwards 오늘의 사이트', 이름: `Site ${n}`, 주소: `https://www.awwwards.com/sites/${n}` })), 리센트: [], 못받음: [] }));
  const 읽은판 = [];
  const 기준판만들기 = async (옵션) => { 읽은판.push(JSON.parse(fs.readFileSync(판파일, 'utf8')).map((r) => r.id)); 기준판놓기(옵션.archiveDir, 옵션.brand, 옵션.date); return {}; };
  assert.equal(await 디.main(['전부', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함', '--올리지않음'], { 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, generatedAt: tB, 기준판만들기 }), 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(판파일, 'utf8')).map((r) => r.id), ['awwwards:a', 'awwwards:b', 'awwwards:c'], '더 늦은 미수락 판이 옛 수락판을 이긴다');
  assert.deepEqual([판상태(폴더).run_at, 판상태(폴더).accepted], [tB, 0]);
  assert.equal(판.요약().판쓰기, '씀');
  assert.equal(판.요약().기준판.상태, '생성');
  assert.deepEqual(읽은판, [['awwwards:a', 'awwwards:b', 'awwwards:c'], ['awwwards:a', 'awwwards:b', 'awwwards:c']], '기준판은 새 판을 읽는다');
  // 판.json을 내보내지 못하면 옛 판으로 기준판을 짓지 않는다
  fs.rmSync(path.join(보관함, '기준판'), { recursive: true, force: true });
  fs.writeFileSync(path.join(폴더, '모음.json'), JSON.stringify({ 어워즈: ['a', 'b', 'c', 'd'].map((n) => ({ id: `awwwards:${n}`, 곳: 'Awwwards 오늘의 사이트', 이름: `Site ${n}`, 주소: `https://www.awwwards.com/sites/${n}` })), 리센트: [], 못받음: [] }));
  const 원래rename = fs.renameSync;
  fs.renameSync = (a, b) => { if (b === 판파일) throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' }); return 원래rename(a, b); };
  try { assert.equal(await 디.main(['전부', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함', '--올리지않음'], { 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, generatedAt: '2026-12-08T02:00:00.000Z', 기준판만들기 }), 0); }
  finally { fs.renameSync = 원래rename; }
  assert.equal(판.요약().판쓰기, '내보내기오류');
  assert.deepEqual(판.요약().기준판, { 상태: '건너뜀', 생성수: 0, 건너뜀수: 1, 실패수: 0 });
  assert.equal(읽은판.length, 2);
});

test('불변식 4 · GA3 · GA8 구버전 서버: T42 전에 보낸 요청의 응답이 T42 뒤에 와도 42번 안씀목록의 X를 풀지 않고, 롤백 뒤 T42 뒤에 보낸 요청의 빈 판단은 다음 404 대체 길에서 X를 푼다', async (t) => {
  const 보관함 = 디자인보관함(t, ['a', 'x']);
  const 잠깐 = (ms) => new Promise((r) => setTimeout(r, ms));
  const 목록42 = { deletedSourceIds: [], skippedSourceIds: ['awwwards:x'], exclusionsSeq: 42 };
  // 구버전 서버로 보낸 요청이 기다리는 사이 다른 회차가 42번 목록을 받는다(T42). 응답은 그 뒤에 온다
  let T42;
  const 늦은답 = 가짜연결({ 선조회: 서버오류(404, {}), 올림답들: [async () => { await 잠깐(3); T42 = new Date().toISOString(); 올리기모듈.제외목록쓰기(보관함, 목록42, T42); await 잠깐(3); return { stored: true, changed: true, decisions: [] }; }] });
  const 답 = await 올리기모듈.디자인올리기(짓기of(보관함), { 연결: 늦은답.연결, 보관함 });
  assert.ok(Date.parse(답.보낸때) < Date.parse(T42) && Date.parse(T42) < Date.parse(답.받은때), '요청 < T42 < 응답');
  let 칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.안씀목록, 칸.판단, 칸.판단보낸때], [['awwwards:x'], undefined, undefined], '옛 요청의 구버전 판단은 적지 않는다');
  assert.deepEqual([...올리기모듈.디자인제외(보관함)], ['awwwards:x'], 'X는 계속 빠진다');
  // 같은 조건을 디자인응답쓰기로 직접 줘도 버린다(요청 = T42도 엄격히 뒤가 아니다)
  assert.equal(올리기모듈.디자인응답쓰기(보관함, { decisions: [], 요청시각: T42, 응답시각: new Date().toISOString() }), null);
  // 롤백: 서버가 구버전으로 돌아가 X의 안 씀이 지워졌다. T42 뒤에 보낸 요청이 빈 판단을 받는다
  await 잠깐(3);
  const 새답 = 가짜연결({ 선조회: 서버오류(404, {}), 올림답들: [{ stored: true, changed: true, decisions: [] }] });
  const 첫판 = await 올리기모듈.디자인올리기(짓기of(보관함), { 연결: 새답.연결, 보관함 });
  assert.deepEqual(새답.부름.post[0].body.rows.map((r) => r.id), ['awwwards:a'], '이번 판은 아직 X를 뺀 목록으로 걸렀다');
  assert.ok(Date.parse(첫판.보낸때) > Date.parse(T42));
  칸 = 판단읽기(보관함).design;
  assert.ok(Date.parse(첫판.기준시각) > Date.parse(T42) && Date.parse(첫판.기준시각) <= Date.parse(첫판.보낸때), '기준시각은 목록을 읽은 시각(요청 직전 시각 이하)');
  assert.deepEqual([칸.안씀목록, 칸.exclusionsSeq, 칸.판단, 칸.판단번호, 칸.판단보낸때], [['awwwards:x'], 42, [], null, 첫판.기준시각], '목록 원본은 그대로, 판단만 적는다');
  const 다음 = 가짜연결({ 선조회: 서버오류(404, {}), 올림답들: [{ stored: true, changed: true, decisions: [] }] });
  await 올리기모듈.디자인올리기(짓기of(보관함), { 연결: 다음.연결, 보관함 });
  assert.deepEqual(다음.부름.post[0].body.rows.map((r) => r.id), ['awwwards:a', 'awwwards:x'], '다음 404 대체 길에서 X가 풀린다');
  // 그 뒤 새 서버가 43번 목록만 주면(선조회) 옛 판단보다 뒤라 목록이 다시 이긴다
  올리기모듈.제외목록쓰기(보관함, { ...목록42, exclusionsSeq: 43 });
  칸 = 판단읽기(보관함).design;
  assert.ok(Date.parse(칸.제외받은때) >= Date.parse(칸.판단보낸때));
  assert.deepEqual([...올리기모듈.디자인제외(보관함)], ['awwwards:x']);
  // 더 작은 번호의 응답은 아무것도 쓰지 않는다
  assert.equal(올리기모듈.디자인응답쓰기(보관함, { 목록: { ...목록42, skippedSourceIds: [], exclusionsSeq: 41 }, decisions: [], 요청시각: new Date().toISOString() }), null);
});

test('불변식 5 · GA4 · P3 디자인제외계산은 한 객체에서 일관되게 계산하고, 디자인제외는 파일을 한 번만 읽으며, 깨진 판단 파일이면 404 대체 길이 빈 목록으로 통과하지 않고 멈춘다', async (t) => {
  const 계 = 올리기모듈.디자인제외계산;
  const 판단 = [{ id: 'j', status: '안 씀' }, { id: 'k', status: '써 볼 것' }];
  assert.deepEqual([...계({})], []);
  assert.deepEqual([...계({ 삭제: ['d'], 판단 })].sort(), ['d', 'j'], '목록이 없으면 삭제 + 판단의 안 씀');
  const 목록칸 = { 삭제: ['d'], 안씀목록: ['s'], exclusionsSeq: 5, 제외받은때: t2, 판단 };
  assert.deepEqual([...계({ ...목록칸, 판단보낸때: t1 })].sort(), ['d', 's'], '목록보다 옛 판단은 섞지 않는다');
  assert.deepEqual([...계({ ...목록칸, 판단보낸때: t2 })].sort(), ['d', 's'], '같은 때도 목록이 이긴다');
  assert.deepEqual([...계({ ...목록칸, 판단보낸때: t3 })].sort(), ['d', 'j'], '목록보다 확실히 새 구버전 판단은 목록 대신 쓴다');
  assert.deepEqual([...계({ ...목록칸, 판단보낸때: t3, 판단번호: 5 })].sort(), ['d', 's'], '신버전 판단(번호 있음)이면 목록을 쓴다');
  assert.deepEqual([...계({ ...목록칸, 받은때: t3 })].sort(), ['d', 'j'], '판단보낸때가 없으면 받은때를 본다');
  // 파일은 한 번만 읽는다
  const 보관함 = 디자인보관함(t);
  올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: ['awwwards:a'], skippedSourceIds: ['awwwards:b'], exclusionsSeq: 2 });
  const 원래read = fs.readFileSync;
  let 읽음 = 0;
  fs.readFileSync = function (f, ...a) { if (String(f) === 판단파일of(보관함)) 읽음 += 1; return 원래read.call(this, f, ...a); };
  let 결과;
  try { 결과 = 올리기모듈.디자인제외(보관함, null); } finally { fs.readFileSync = 원래read; }
  assert.equal(읽음, 1);
  assert.deepEqual([...결과].sort(), ['awwwards:a', 'awwwards:b']);
  // 판단 파일이 없으면 빈 목록이다
  assert.deepEqual([...올리기모듈.디자인제외(임시보관함(t), null)], []);
  // 깨진 JSON: 디자인제외는 던지고, 404 대체 길의 디자인올리기는 올리지 않고 멈춘다
  fs.writeFileSync(판단파일of(보관함), '{"design": {"삭제": ["awwwards:a"]');
  assert.throws(() => 올리기모듈.디자인제외(보관함, null), SyntaxError);
  const { 연결, 부름 } = 가짜연결({ 선조회: 서버오류(404, {}), 올림답들: [저장답(null, {})] });
  await assert.rejects(올리기모듈.디자인올리기(짓기of(보관함), { 연결, 보관함 }), SyntaxError);
  assert.equal(부름.post.length, 0, '제외 목록이 비어 전부 올라가는 일이 없다');
  // 깨진 파일은 판단파일고치기도 덮지 않는다
  assert.throws(() => 올리기모듈.제외목록쓰기(보관함, { deletedSourceIds: [], skippedSourceIds: [], exclusionsSeq: 3 }), SyntaxError);
  assert.equal(fs.readFileSync(판단파일of(보관함), 'utf8'), '{"design": {"삭제": ["awwwards:a"]');
});

/* ── GPT r4 교차 검수 GA1 · GA2 · GA4 · GA5 · GA6 ── */
test('r4 GA1 · GA5 같은 날 수락판(t1) 뒤 더 늦은 회차(t2)의 업로드가 503으로 실패해도 SQLite 행과 판.json의 수락판을 덮지 않고, 전부 --올리지않음은 여전히 새 회차로 바꾼다', async (t) => {
  const 판 = 메인판(t);
  올리기모듈.판단쓰기 = () => {};
  const 보관함 = 디자인보관함(t, ['a', 'b']);
  const 폴더 = path.join(보관함, 디자인날), 판파일 = path.join(폴더, '판.json');
  const 딸린 = (g, 더 = {}) => ({ 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, generatedAt: g, ...더 });
  // t1: 서버가 받은 판
  올리기모듈.디자인올리기 = async (짓기) => ({ stored: true, changed: true, decisions: [], rows: await 표시판(짓기, '수락판') });
  assert.equal(await 디.main(['올리기', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'], 딸린(tA)), 0);
  const 수락글 = fs.readFileSync(판파일, 'utf8');
  assert.deepEqual([판상태(폴더).run_at, 판상태(폴더).accepted], [tA, 1]);
  // 새 자료가 들어온 뒤 더 늦은 t2 회차의 업로드가 503으로 실패한다(올리기 · 전부 두 길 모두)
  fs.writeFileSync(path.join(폴더, '모음.json'), JSON.stringify({ 어워즈: ['a', 'b', 'c'].map((n) => ({ id: `awwwards:${n}`, 곳: 'Awwwards 오늘의 사이트', 이름: `Site ${n}`, 주소: `https://www.awwwards.com/sites/${n}` })), 리센트: [], 못받음: [] }));
  올리기모듈.디자인올리기 = async (짓기) => { await 짓기(new Set()); throw 서버오류(503, { error: '잠시 못 받음' }); };
  const 읽은판 = [];
  const 기준판만들기 = async (옵션) => { 읽은판.push(JSON.parse(fs.readFileSync(판파일, 'utf8')).map((r) => r.take.how)); 기준판놓기(옵션.archiveDir, 옵션.brand, 옵션.date); return {}; };
  for (const [명령, 회차] of [['올리기', tB], ['전부', '2026-12-08T01:45:00.000Z']]) {
    assert.equal(await 디.main([명령, '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'], 딸린(회차, { 기준판만들기 })), 0);
    assert.match(판.요약().올림, /^못 올림/);
    assert.equal(판.요약().판쓰기, '수락판있음', `${명령}: 실패판은 수락판 앞에서 물러난다`);
    assert.equal(fs.readFileSync(판파일, 'utf8'), 수락글, `${명령}: 판.json은 수락판 그대로다`);
    const 행 = 판상태(폴더);
    assert.deepEqual([행.run_at, 행.accepted, 행.body], [tA, 1, 수락글], `${명령}: SQLite 행도 수락판 그대로다`);
  }
  assert.ok(읽은판.length > 0 && 읽은판.every((판들) => 판들.length === 2 && 판들.every((how) => how === '수락판')), '전부의 기준판은 실패판이 아니라 수락판을 읽는다');
  // 명시적 로컬 실행(전부 --올리지않음)은 더 늦은 회차로 수락판을 바꾼다(r3 GA5 그대로)
  const t3 = '2026-12-08T02:00:00.000Z';
  assert.equal(await 디.main(['전부', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함', '--올리지않음', '--기준판안함'], 딸린(t3)), 0);
  assert.equal(판.요약().판쓰기, '씀');
  assert.deepEqual(JSON.parse(fs.readFileSync(판파일, 'utf8')).map((r) => r.id), ['awwwards:a', 'awwwards:b', 'awwwards:c']);
  assert.deepEqual([판상태(폴더).run_at, 판상태(폴더).accepted], [t3, 0]);
  // 그날 첫 실행이 실패하면(수락판 없음) 실패판이라도 보관함에 남긴다
  const 첫보관함 = 디자인보관함(t, ['a']);
  const 첫폴더 = path.join(첫보관함, 디자인날);
  assert.equal(await 디.main(['올리기', '--보관함', 첫보관함, '--날짜', 디자인날, '--조사안함'], { 엔드포인트: path.join(첫보관함, '없는세션'), 설정env: {}, generatedAt: tA }), 0);
  assert.equal(판.요약().판쓰기, '씀');
  assert.deepEqual([판상태(첫폴더).run_at, 판상태(첫폴더).accepted], [tA, 0]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(첫폴더, '판.json'), 'utf8')).map((r) => r.id), ['awwwards:a']);
  // 그날 첫 실패판만 행이 되고, 뒤 실패판은 앞 행을 덮지 않고 판.미올림.json에 남는다(r5 GA3). 실패경로가 아니면(로컬 실행) 수락판도 덮는다
  const 폴더2 = path.join(임시보관함(t), 디자인날);
  assert.deepEqual(await 디.판파일쓰기(폴더2, [{ id: '실패1' }], { 회차시각: tA, 실패경로: true }), 이긴것);
  assert.deepEqual(await 디.판파일쓰기(폴더2, [{ id: '실패2' }], { 회차시각: tB, 실패경로: true }), { 썼음: false, 내보냄: true, 까닭: '기존판있음' });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(폴더2, '판.json'), 'utf8')), [{ id: '실패1' }]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(폴더2, '판.미올림.json'), 'utf8')), [{ id: '실패2' }]);
  assert.deepEqual(await 디.판파일쓰기(폴더2, [{ id: '수락' }], { 회차시각: '2026-12-08T01:40:00.000Z', 수락됨: true }), 이긴것);
  assert.deepEqual(await 디.판파일쓰기(폴더2, [{ id: '실패3' }], { 회차시각: '2026-12-08T01:50:00.000Z', 실패경로: true }), { 썼음: false, 내보냄: true, 까닭: '수락판있음' });
  assert.deepEqual(await 디.판파일쓰기(폴더2, [{ id: '옛 실패' }], { 회차시각: tA, 실패경로: true }), 진것, '더 옛 회차는 여전히 더새판있음');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(폴더2, '판.json'), 'utf8')), [{ id: '수락' }]);
  assert.deepEqual(await 디.판파일쓰기(폴더2, [{ id: '로컬' }], { 회차시각: '2026-12-08T01:55:00.000Z' }), 이긴것);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(폴더2, '판.json'), 'utf8')), [{ id: '로컬' }]);
});

test('r4 GA2 다른 연결이 .판상태.sqlite에 BEGIN IMMEDIATE를 쥔 사이 판파일쓰기가 기다리다 세션이 A→B(또는 로그아웃)로 바뀌면, 잠금이 풀려도 A의 답을 SQLite에도 판.json에도 쓰지 않는다', async (t) => {
  const 행있나 = (db파일) => {
    const db = new DatabaseSync(db파일);
    try { return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'board_state'").get()) && Boolean(db.prepare('SELECT 1 FROM board_state WHERE id = 1').get()); } finally { db.close(); }
  };
  for (const 다음세션 of ['sess-B', null, 'sess-A']) {
    const 폴더 = path.join(임시보관함(t), 디자인날);
    fs.mkdirSync(폴더, { recursive: true });
    const db파일 = path.join(폴더, 디.판상태파일);
    const 남 = new DatabaseSync(db파일);
    남.exec('BEGIN IMMEDIATE');
    let 세션 = 'sess-A', 확인수 = 0, 끝남 = false;
    const 재확인 = Promise.withResolvers();
    const 쓰기 = 디.판파일쓰기(폴더, [{ id: 'A의 답' }], { 회차시각: tA, 수락됨: true, 허용세션ID: 'sess-A', 세션확인: async () => {
      if (++확인수 === 2) 재확인.resolve();
      return 세션;
    } }).finally(() => { 끝남 = true; });
    try {
      // 먼저 끝나거나 잠금 한도를 넘기면 쓰기의 실패를 그대로 받는다.
      await Promise.race([재확인.promise, 쓰기.then(() => assert.fail('잠금이 풀리기 전에 끝났다'))]);
      await new Promise((r) => setImmediate(r));
      assert.ok(확인수 >= 2, '기다리는 동안 이벤트 루프를 막지 않고 세션을 거듭 본다');
      assert.equal(끝남, false, '잠금이 풀릴 때까지 기다린다');
      assert.equal(행있나(db파일), false, '1단계 기록은 아직 잠금을 기다린다');
      assert.equal(fs.existsSync(path.join(폴더, '판.json')), false, '잠금을 잡기 전에 내보내지 않는다');
      if (다음세션 !== 세션) {
        const 변경전 = 확인수;
        세션 = 다음세션;
        await 쓰기;
        assert.ok(확인수 > 변경전, '잠금을 놓기 전에 변경된 세션을 읽었다');
      }
      남.exec('COMMIT');
    } finally {
      남.close();
    }
    const 결과 = await 쓰기;
    if (다음세션 === 'sess-A') {
      assert.deepEqual(결과, 이긴것, '세션이 그대로면 잠금이 풀린 뒤 쓴다');
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(폴더, '판.json'), 'utf8')), [{ id: 'A의 답' }]);
      continue;
    }
    assert.deepEqual(결과, { 썼음: false, 내보냄: false, 까닭: '세션바뀜' }, `세션 ${다음세션}`);
    assert.equal(행있나(db파일), false, `세션 ${다음세션}: SQLite에 A의 답이 없다`);
    assert.equal(fs.existsSync(path.join(폴더, '판.json')), false, `세션 ${다음세션}: 판.json도 쓰지 않는다`);
  }
  // 끝내 잠금을 못 얻으면 ELOCKED로 던진다(만료 회수 없음)
  const 폴더 = path.join(임시보관함(t), 디자인날);
  fs.mkdirSync(폴더, { recursive: true });
  const 남 = new DatabaseSync(path.join(폴더, 디.판상태파일));
  남.exec('BEGIN IMMEDIATE');
  try { await assert.rejects(디.세션지키며잠금안에서(path.join(폴더, 디.판상태파일), { 기다림ms: 60 }, () => 1), (e) => e.code === 'ELOCKED'); }
  finally { 남.exec('ROLLBACK'); 남.close(); }
  assert.deepEqual(await 디.세션지키며잠금안에서(path.join(폴더, 디.판상태파일), {}, () => 7), { 잠금얻음: true, 값: 7 });
});

test('r4 GA4 · GA6 42번 목록을 A의 구버전 POST(T1.5) 전에 받았어도 잠금을 기다려 T2에 저장하면 제외받은때는 T2이고, 늦게 온 A의 빈 판단은 버려져 다음 404 대체 길에서도 X가 빠진다', async (t) => {
  const 보관함 = 디자인보관함(t, ['a', 'x']);
  const 목록42 = { deletedSourceIds: [], skippedSourceIds: ['awwwards:x'], exclusionsSeq: 42 };
  const db파일 = path.join(보관함, 올리기모듈.판단잠금파일);
  // 자식이 잠금을 쥔 뒤 부모가 T1을 기록해야 구버전 요청 시각 T1.5를 찍을 수 있다.
  const 쥠 = spawn(process.execPath, ['-e', `const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(${JSON.stringify(db파일)});
    db.exec('BEGIN IMMEDIATE');
    process.stdin.once('data', () => {
      const 쉼 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
      쉼(150); const T15 = new Date().toISOString(); 쉼(150);
      db.exec('COMMIT'); db.close(); process.stdout.write(T15 + '\\n');
    });
    process.stdin.resume(); process.stdout.write('ready\\n');`], { stdio: ['pipe', 'pipe', 'inherit'] });
  const 준비 = Promise.withResolvers();
  let 나옴 = '';
  쥠.stdout.setEncoding('utf8').on('data', (d) => { 나옴 += d; if (나옴.includes('ready\n')) 준비.resolve(); });
  const 다나옴 = require('node:events').once(쥠, 'close');
  await Promise.race([준비.promise, 다나옴.then(() => assert.fail('판단 잠금을 잡지 못했다'))]);
  const T1 = new Date().toISOString();
  await new Promise((r, reject) => 쥠.stdin.end('T1', (err) => err ? reject(err) : r()));
  올리기모듈.디자인응답쓰기(보관함, { 목록: 목록42 });
  assert.equal((await 다나옴)[0], 0);
  const T15 = 나옴.trim().split('\n').at(-1);
  assert.ok(Date.parse(T1) < Date.parse(T15), `T1(${T1}) < T1.5(${T15})`);
  let 칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.exclusionsSeq, 칸.안씀목록], [42, ['awwwards:x']]);
  assert.ok(Date.parse(칸.제외받은때) > Date.parse(T15), `제외받은때(${칸.제외받은때})는 잠금 안 저장 시각이라 A의 요청시각(${T15})보다 뒤다`);
  // 늦게 도착한 A의 빈 판단(요청시각 T1.5)은 버린다
  assert.equal(올리기모듈.디자인응답쓰기(보관함, { decisions: [], 요청시각: T15 }), null);
  칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.안씀목록, 칸.판단, 칸.판단보낸때], [['awwwards:x'], undefined, undefined]);
  // 다음 404 대체 길(T3 > T2에 보낸 롤백 회차 C): 보내는 판은 아직 42번 목록으로 걸러 X가 빠진다.
  // 같은 밀리초에 목록을 읽지 않도록 제외받은때보다 확실히 뒤의 밀리초까지 기다린다(r5 GA2)
  while (Date.now() <= Date.parse(칸.제외받은때) + 2) await new Promise((r) => setTimeout(r, 2));
  const 늦은답 = 가짜연결({ 선조회: 서버오류(404, {}), 올림답들: [{ stored: true, changed: true, decisions: [] }] });
  const 다음 = await 올리기모듈.디자인올리기(짓기of(보관함), { 연결: 늦은답.연결, 보관함 });
  assert.deepEqual(늦은답.부름.post[0].body.rows.map((r) => r.id), ['awwwards:a'], '다음 404 대체 길에서도 X는 빠진다');
  assert.ok(Date.parse(다음.기준시각) > Date.parse(칸.제외받은때));
  // C의 빈 판단(기준시각 T3 > T2)은 적혀 그다음 404 대체 길에서 X가 풀린다
  칸 = 판단읽기(보관함).design;
  assert.deepEqual([칸.판단, 칸.판단보낸때], [[], 다음.기준시각]);
  const 그다음 = 가짜연결({ 선조회: 서버오류(404, {}), 올림답들: [{ stored: true, changed: true, decisions: [] }] });
  await 올리기모듈.디자인올리기(짓기of(보관함), { 연결: 그다음.연결, 보관함 });
  assert.deepEqual(그다음.부름.post[0].body.rows.map((r) => r.id), ['awwwards:a', 'awwwards:x']);
  // 시험이 준 시각은 그대로 쓴다(결정론)
  const 보관함2 = 디자인보관함(t, ['a', 'x']);
  올리기모듈.제외목록쓰기(보관함2, 목록42, '2026-12-08T00:00:00.000Z');
  assert.equal(판단읽기(보관함2).design.제외받은때, '2026-12-08T00:00:00.000Z');
});

/* ── GPT r5 교차 검수 GA1 · GA2 · GA3 · GA4 · GA5 · GA6 · GA7 ── */
const 모음바꾸기 = (보관함, 이름들) => fs.writeFileSync(path.join(보관함, 디자인날, '모음.json'), JSON.stringify({
  어워즈: 이름들.map((n) => ({ id: `awwwards:${n}`, 곳: 'Awwwards 오늘의 사이트', 이름: `Site ${n}`, 주소: `https://www.awwwards.com/sites/${n}` })), 리센트: [], 못받음: [],
}));
/** 판단 잠금을 쥐는 자식 프로세스. 쥐면 「쥠」, 놓기 바로 앞 시각을 끝줄로 낸다 */
const 판단잠금쥐기 = (db파일, ms) => {
  const 쥠 = spawn(process.execPath, ['-e', `const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(${JSON.stringify(db파일)}); db.exec('BEGIN IMMEDIATE'); process.stdout.write('쥠\\n');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${ms}); const T = new Date().toISOString(); db.exec('COMMIT'); db.close(); process.stdout.write(T + '\\n');`], { stdio: ['ignore', 'pipe', 'inherit'] });
  let 나옴 = '';
  const 다나옴 = new Promise((r) => { 쥠.stdout.on('data', (d) => { 나옴 += d; }); 쥠.on('exit', () => r(나옴.trim().split('\n').at(-1))); });
  const 쥠됨 = new Promise((r) => { const 봄 = () => (나옴.includes('쥠') ? r() : setTimeout(봄, 2)); 봄(); });
  return { 쥠됨, 다나옴 };
};

test('r5 GA3 · GA6 수락 → --올리지않음 → 503이면 로컬판(판.json · SQLite 행)을 덮지 않고, 수락 → 503이면 수락판을 지키며, 두 길 모두 실패 초안은 판.미올림.json에 따로 남는다', async (t) => {
  const 판 = 메인판(t);
  올리기모듈.판단쓰기 = () => {};
  const 딸린 = (보관함, g) => ({ 엔드포인트: path.join(보관함, '없는세션'), 설정env: {}, generatedAt: g });
  const 수락하기 = () => { 올리기모듈.디자인올리기 = async (짓기) => ({ stored: true, changed: true, decisions: [], rows: await 표시판(짓기, '수락판') }); };
  const 실패하기 = () => { 올리기모듈.디자인올리기 = async (짓기) => { await 짓기(new Set()); throw 서버오류(503, { error: '잠시 못 받음' }); }; };
  // (a) GA3: 수락(t1) → 전부 --올리지않음(t2) → 올리기 503(t3)
  const 보관함 = 디자인보관함(t, ['a', 'b']);
  const 폴더 = path.join(보관함, 디자인날), 판파일 = path.join(폴더, '판.json'), 미올림 = path.join(폴더, '판.미올림.json');
  수락하기();
  assert.equal(await 디.main(['올리기', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'], 딸린(보관함, t1)), 0);
  모음바꾸기(보관함, ['a', 'b', 'c']);
  assert.equal(await 디.main(['전부', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함', '--올리지않음', '--기준판안함'], 딸린(보관함, t2)), 0);
  assert.equal(판.요약().판쓰기, '씀');
  const 로컬글 = fs.readFileSync(판파일, 'utf8');
  assert.deepEqual([판상태(폴더).run_at, 판상태(폴더).accepted], [t2, 0]);
  모음바꾸기(보관함, ['a', 'b', 'c', 'd']);
  실패하기();
  assert.equal(await 디.main(['올리기', '--보관함', 보관함, '--날짜', 디자인날, '--조사안함'], 딸린(보관함, t3)), 0);
  assert.match(판.요약().올림, /^못 올림/);
  assert.equal(판.요약().판쓰기, '기존판있음');
  assert.equal(fs.readFileSync(판파일, 'utf8'), 로컬글, '(a) 판.json은 --올리지않음 로컬판 그대로다');
  assert.deepEqual([판상태(폴더).run_at, 판상태(폴더).accepted, 판상태(폴더).body], [t2, 0, 로컬글], '(a) SQLite 행도 로컬판 그대로다');
  assert.deepEqual(JSON.parse(fs.readFileSync(미올림, 'utf8')).map((r) => r.id), ['awwwards:a', 'awwwards:b', 'awwwards:c', 'awwwards:d'], '(a) 실패 초안은 판.미올림.json에');
  // (b) GA6: 수락(t1) → 올리기 503(t2)
  const 보관함b = 디자인보관함(t, ['a', 'b']);
  const 폴더b = path.join(보관함b, 디자인날);
  수락하기();
  assert.equal(await 디.main(['올리기', '--보관함', 보관함b, '--날짜', 디자인날, '--조사안함'], 딸린(보관함b, t1)), 0);
  const 수락글 = fs.readFileSync(path.join(폴더b, '판.json'), 'utf8');
  assert.equal(fs.existsSync(path.join(폴더b, '판.미올림.json')), false, '수락된 회차는 미올림을 만들지 않는다');
  모음바꾸기(보관함b, ['a', 'b', 'c']);
  실패하기();
  assert.equal(await 디.main(['올리기', '--보관함', 보관함b, '--날짜', 디자인날, '--조사안함'], 딸린(보관함b, t2)), 0);
  assert.equal(판.요약().판쓰기, '수락판있음');
  assert.equal(fs.readFileSync(path.join(폴더b, '판.json'), 'utf8'), 수락글, '(b) 판.json은 수락판 그대로다');
  assert.deepEqual([판상태(폴더b).run_at, 판상태(폴더b).accepted, 판상태(폴더b).body], [t1, 1, 수락글]);
  const 초안b = JSON.parse(fs.readFileSync(path.join(폴더b, '판.미올림.json'), 'utf8'));
  assert.deepEqual(초안b.map((r) => r.id), ['awwwards:a', 'awwwards:b', 'awwwards:c'], '(b) 실패 초안은 판.미올림.json에');
  // 세션이 바뀐 실패 회차는 판.미올림.json에도 쓰지 않는다. 미올림 쓰기 실패는 경고만 남긴다
  let 세션 = 'sess-A';
  const 세션결과 = await 디.판파일쓰기(폴더b, [{ id: '세션 바뀐 실패' }], { 회차시각: t3, 실패경로: true, 허용세션ID: 'sess-A', 세션확인: async () => { const 지금 = 세션; 세션 = 'sess-B'; return 지금; } });
  assert.deepEqual(세션결과, { 썼음: false, 내보냄: false, 까닭: '세션바뀜' });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(폴더b, '판.미올림.json'), 'utf8')), 초안b, '세션이 바뀌면 판.미올림.json도 그대로다');
  fs.rmSync(path.join(폴더b, '판.미올림.json'));
  fs.mkdirSync(path.join(폴더b, '판.미올림.json')); // 막힌 경로
  const 막힘 = await 디.판파일쓰기(폴더b, [{ id: '막힌 실패' }], { 회차시각: t3, 실패경로: true });
  assert.deepEqual([막힘.썼음, 막힘.내보냄, 막힘.까닭, typeof 막힘.미올림오류], [false, true, '수락판있음', 'string']);
  assert.equal(fs.readFileSync(path.join(폴더b, '판.json'), 'utf8'), 수락글);
});

test('r5 GA4 1단계 기록 뒤 2단계 내보내기 잠금을 기다리는 사이 세션이 A→B로 바뀌면 판.json을 쓰지 않고 세션바뀜으로 멈추며, 그 뒤 B · 로그아웃 상태의 맞추기도 A의 행을 내보내지 않는다', async (t) => {
  const 폴더 = path.join(임시보관함(t), 디자인날);
  fs.mkdirSync(폴더, { recursive: true });
  const db파일 = path.join(폴더, 디.판상태파일);
  let 세션 = 'sess-A', 확인수 = 0, 남 = null, 끝남 = false;
  const 재확인 = Promise.withResolvers();
  const 쓰기 = 디.판파일쓰기(폴더, [{ id: 'A의 답' }], { 회차시각: tB, 수락됨: true, 허용세션ID: 'sess-A', 세션확인: async () => {
    확인수 += 1;
    // 두 번째 확인은 1단계 커밋 뒤, 세 번째 확인은 2단계 잠금 획득 실패 뒤에 온다.
    if (확인수 === 2) { 남 = new DatabaseSync(db파일); 남.exec('BEGIN IMMEDIATE'); }
    if (확인수 === 3) 재확인.resolve();
    return 세션;
  } }).finally(() => { 끝남 = true; });
  try {
    await Promise.race([재확인.promise, 쓰기.then(() => assert.fail('2단계 잠금이 풀리기 전에 끝났다'))]);
    await new Promise((r) => setImmediate(r));
    assert.equal(끝남, false, '2단계 잠금을 기다린다');
    assert.ok(확인수 >= 3, '2단계를 기다리는 동안에도 세션을 거듭 본다');
    assert.deepEqual([판상태(폴더).run_at, 판상태(폴더).accepted], [tB, 1], '1단계 기록은 이미 커밋됐다');
    assert.equal(fs.existsSync(path.join(폴더, '판.json')), false, '2단계는 아직 잠금을 기다린다');
    const 변경전 = 확인수;
    세션 = 'sess-B';
    await 쓰기;
    assert.ok(확인수 > 변경전, '내보내기 잠금을 놓기 전에 세션 B를 읽었다');
    남.exec('ROLLBACK');
  } finally {
    남?.close();
  }
  assert.deepEqual(await 쓰기, { 썼음: true, 내보냄: false, 까닭: '세션바뀜' });
  assert.equal(fs.existsSync(path.join(폴더, '판.json')), false, 'A의 답은 판.json에 없다');
  const 행db = new DatabaseSync(db파일);
  try { assert.deepEqual({ ...행db.prepare('SELECT run_at, session_id FROM board_state WHERE id = 1').get() }, { run_at: tB, session_id: 'sess-A' }, '행에 기록한 세션이 적힌다'); } finally { 행db.close(); }
  // 그 뒤 세션 B · 로그아웃의 진 회차가 맞추기를 해도 A의 행은 판.json으로 새지 않는다
  assert.deepEqual(await 디.판파일쓰기(폴더, [{ id: 'B의 옛 답' }], { 회차시각: tA, 허용세션ID: 'sess-B', 세션확인: async () => 'sess-B' }), { 썼음: false, 내보냄: false, 까닭: '세션바뀜' });
  assert.deepEqual(await 디.판파일쓰기(폴더, [{ id: '로그아웃 옛 답' }], { 회차시각: tA, 세션확인: async () => null }), { 썼음: false, 내보냄: false, 까닭: '세션바뀜' });
  assert.equal(fs.existsSync(path.join(폴더, '판.json')), false);
  // 세션 A로 돌아오면 맞춘다
  assert.deepEqual(await 디.판파일쓰기(폴더, [{ id: 'A 옛 답' }], { 회차시각: tA, 허용세션ID: 'sess-A', 세션확인: async () => 'sess-A' }), 진것);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(폴더, '판.json'), 'utf8')), [{ id: 'A의 답' }]);
  // 옛 .판상태.sqlite(session_id 칸 없음)는 칸을 더해 그대로 쓴다
  const 옛폴더 = path.join(임시보관함(t), 디자인날);
  fs.mkdirSync(옛폴더, { recursive: true });
  const 옛db = new DatabaseSync(path.join(옛폴더, 디.판상태파일));
  옛db.exec('CREATE TABLE board_state (id INTEGER PRIMARY KEY CHECK (id = 1), run_at TEXT NOT NULL, run_ms INTEGER NOT NULL, accepted INTEGER NOT NULL, hash TEXT NOT NULL, body TEXT NOT NULL)');
  옛db.prepare('INSERT INTO board_state VALUES (1, ?, ?, 0, ?, ?)').run(tA, Date.parse(tA), 판해시('[]'), '[]');
  옛db.close();
  assert.deepEqual(await 디.판파일쓰기(옛폴더, [{ id: '새' }], { 회차시각: tB, 허용세션ID: 'sess-A', 세션확인: async () => 'sess-A' }), 이긴것);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(옛폴더, '판.json'), 'utf8')), [{ id: '새' }]);
});

test('r5 GA5 · GA7 404 대체 길의 목록 읽기는 판단 잠금으로 42번 쓰기와 직렬화된다: 42번이 시각을 찍고 파일을 바꿔 끼우기 전이면 기다렸다 새 목록을 읽고, 먼저 옛 목록을 읽었으면 그 빈 판단은 버려져 다음 404 대체 길에서도 X가 빠진다', async (t) => {
  const 잠깐 = (ms) => new Promise((r) => setTimeout(r, ms));
  const 목록41 = { deletedSourceIds: [], skippedSourceIds: [], exclusionsSeq: 41 };
  const 목록42 = { deletedSourceIds: [], skippedSourceIds: ['awwwards:x'], exclusionsSeq: 42 };
  // (i) 42번 쓰기(자식 프로세스)가 잠금 안에서 제외받은때를 찍고 renameSync 바로 앞에서 300ms 멈춘 사이 회차 A가 404 대체 길로 들어온다
  const 보관함 = 디자인보관함(t, ['a', 'x']);
  올리기모듈.제외목록쓰기(보관함, 목록41, '2026-12-08T00:00:00.000Z');
  const 자식 = spawn(process.execPath, ['-e', `const fs = require('node:fs'); const 원래 = fs.renameSync;
    fs.renameSync = function (a, b, ...r) { if (String(b).endsWith(${JSON.stringify(올리기모듈.판단파일)})) { process.stdout.write('찍음\\n'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300); } return 원래.call(this, a, b, ...r); };
    require(${JSON.stringify(워크스페이스모듈길)}).제외목록쓰기(${JSON.stringify(보관함)}, ${JSON.stringify(목록42)});`], { stdio: ['ignore', 'pipe', 'inherit'] });
  let 나옴 = '';
  const 끝 = new Promise((r) => { 자식.stdout.on('data', (d) => { 나옴 += d; }); 자식.on('exit', r); });
  await new Promise((r) => { const 봄 = () => (나옴.includes('찍음') ? r() : setTimeout(봄, 2)); 봄(); });
  assert.equal(판단읽기(보관함).design.exclusionsSeq, 41, '아직 파일은 41번(옛 목록)이다');
  const A = 가짜연결({ 선조회: 서버오류(404, {}), 올림답들: [서버오류(503, {})] });
  await assert.rejects(올리기모듈.디자인올리기(짓기of(보관함), { 연결: A.연결, 보관함 }), (e) => e.status === 503);
  await 끝;
  assert.deepEqual(A.부름.post[0].body.rows.map((r) => r.id), ['awwwards:a'], 'A는 잠금을 기다렸다 42번 새 목록을 읽어 X를 뺐다');
  assert.deepEqual([판단읽기(보관함).design.exclusionsSeq, 판단읽기(보관함).design.안씀목록], [42, ['awwwards:x']]);
  // (ii) A가 먼저 옛 목록(41번)을 읽고(목록읽기시각 T0) 그 뒤 42번이 저장되면(T1 ≥ T0), A의 POST가 T1 뒤에 나가도 A의 빈 판단은 버린다
  const 보관함2 = 디자인보관함(t, ['a', 'x']);
  올리기모듈.제외목록쓰기(보관함2, 목록41, '2026-12-08T00:00:00.000Z');
  let 짓기수 = 0;
  const 짓기A = async (제외) => {
    짓기수 += 1;
    if (짓기수 === 1) { 올리기모듈.제외목록쓰기(보관함2, 목록42); await 잠깐(3); }
    return 짓기of(보관함2)(제외);
  };
  const B = 가짜연결({ 선조회: 서버오류(404, {}), 올림답들: [{ stored: true, changed: true, decisions: [] }] });
  const 답 = await 올리기모듈.디자인올리기(짓기A, { 연결: B.연결, 보관함: 보관함2 });
  assert.deepEqual(B.부름.post[0].body.rows.map((r) => r.id), ['awwwards:a', 'awwwards:x'], 'A는 옛 목록을 읽었다');
  let 칸 = 판단읽기(보관함2).design;
  assert.ok(Date.parse(답.보낸때) > Date.parse(칸.제외받은때), '요청시각은 42번 저장보다 뒤지만');
  assert.ok(Date.parse(답.기준시각) <= Date.parse(칸.제외받은때), '기준시각(목록읽기시각)은 42번 저장보다 앞이다');
  assert.deepEqual([칸.exclusionsSeq, 칸.안씀목록, 칸.판단, 칸.판단보낸때], [42, ['awwwards:x'], undefined, undefined], 'A의 빈 판단은 42번 목록을 이기지 못한다');
  while (Date.now() <= Date.parse(칸.제외받은때) + 2) await 잠깐(2);
  const 다음 = 가짜연결({ 선조회: 서버오류(404, {}), 올림답들: [서버오류(503, {})] });
  await assert.rejects(올리기모듈.디자인올리기(짓기of(보관함2), { 연결: 다음.연결, 보관함: 보관함2 }));
  assert.deepEqual(다음.부름.post[0].body.rows.map((r) => r.id), ['awwwards:a'], '다음 404 대체 길에서도 X는 빠진다');
  // 보관함 폴더가 아직 없으면 잠금 파일을 만들지 않고 빈 목록이다
  const 없는곳 = path.join(임시보관함(t), '아직없음');
  assert.deepEqual([...올리기모듈.디자인제외(없는곳, null)], []);
  assert.equal(fs.existsSync(없는곳), false);
});

test('r5 GA1 디자인올리기의 받은때는 저장 잠금이 늦게 풀려도 잠금 해제 시각이 아니라 POST 응답을 받은 시각이다', async (t) => {
  const 보관함 = 디자인보관함(t, ['a', 'b']);
  const 목록 = { deletedSourceIds: [], skippedSourceIds: [], exclusionsSeq: 1 };
  let 받음 = null, 풀림 = null;
  const { 연결 } = 가짜연결({ 선조회: 목록, 올림답들: [async () => {
    // 응답이 오기 바로 앞에 다른 프로세스가 판단 잠금을 300ms 쥔다
    const 남 = 판단잠금쥐기(path.join(보관함, 올리기모듈.판단잠금파일), 300);
    await 남.쥠됨;
    풀림 = 남.다나옴;
    받음 = new Date().toISOString();
    return { stored: true, changed: true, decisions: [{ id: 'awwwards:a', status: '써 볼 것' }], ...목록 };
  }] });
  const 답 = await 올리기모듈.디자인올리기(짓기of(보관함), { 연결, 보관함 });
  const 끝난때 = Date.now();
  const T풀림 = await 풀림;
  assert.ok(Date.parse(답.받은때) - Date.parse(받음) < 100, `받은때(${답.받은때})는 응답 받은 때(${받음}) 바로 그 시각이다`);
  assert.ok(Date.parse(답.받은때) < Date.parse(T풀림), `받은때(${답.받은때})는 잠금이 풀린 때(${T풀림})보다 앞이다`);
  assert.ok(끝난때 >= Date.parse(T풀림), '저장은 잠금이 풀린 뒤에 끝났다');
  const 칸 = 판단읽기(보관함).design;
  assert.deepEqual(칸.판단, [{ id: 'awwwards:a', status: '써 볼 것' }]);
  assert.ok(Date.parse(칸.받은때) >= Date.parse(T풀림), '보관함의 받은때(제외받은때)는 잠금 안의 선형화 저장 시각이다');
});
