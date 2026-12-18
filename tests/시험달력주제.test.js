'use strict';
// 장 261214-MARKETING-topik-calendar-content 「시험 계획」의 줄마다 시험이다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 도구 = require('../tools/시험달력주제.js');

const 도구경로 = path.join(__dirname, '..', 'tools', '시험달력주제.js');
const 실제달력 = 도구.기본달력;
const 원본 = JSON.parse(fs.readFileSync(실제달력, 'utf8'));
const 임시들 = [];
process.on('exit', () => { for (const d of 임시들) fs.rmSync(d, { recursive: true, force: true }); });
function 임시() { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-topik-cal-')); 임시들.push(d); return d; }
function 빈뿌리() { const d = path.join(임시(), '마케팅'); fs.mkdirSync(d); return d; }
function 달력파일(내용) {
  const f = path.join(임시(), 'topik-calendar.json');
  fs.writeFileSync(f, typeof 내용 === 'string' ? 내용 : JSON.stringify(내용), 'utf8');
  return f;
}
// 실제 달력, 빈 편 뿌리로 목록을 낸다(지금 저장소의 편 폴더에 영향받지 않게).
function 목록(오늘, { 달력경로 = 실제달력, 뿌리 = 빈뿌리() } = {}) {
  const r = 도구.실행(['--json', '--오늘', 오늘], { 달력경로, 뿌리 });
  return { ...r, 값: JSON.parse(r.나감 || '{}') };
}
const 칸 = (값, 표시) => 값.칸.find(c => c.표시 === 표시);
const 더하기 = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// 편 폴더를 짓는다.
function 편짓기(뿌리, 이름, { 슬롯 = '2027-01-26', 표시 = '시험달력:111-접수', 공고확인 = '2027-01-12', 글 = {}, 판본 = {}, 몽골판수 = 4 } = {}) {
  const 폴더 = path.join(뿌리, 이름);
  const 게시 = path.join(폴더, '게시');
  fs.mkdirSync(path.join(게시, '01-ig-fb-mn'), { recursive: true });
  fs.mkdirSync(path.join(게시, '02-youtube-mn'), { recursive: true });
  const 첫줄 = `기획 · LAB · lab-instagram(@synk.mn) · M999 · 2027-01-05 · 슬롯 **${슬롯}(화) 21:00**(울란바토르 20:00) · 이야기`;
  const 근거 = [표시 && `| 근거 | ${표시} ${공고확인 ? `공고확인:${공고확인}` : ''} |`].filter(Boolean).join('\n');
  fs.writeFileSync(path.join(폴더, '기획.md'), `${첫줄}\n\n# 제목\n\n| 칸 | 내용 |\n|---|---|\n${근거}\n`, 'utf8');
  const 날짜줄 = '\n\nТОПИК 111: 2027.01.26 - 2027.02.01\n\nБид SYNK LAB — ...\n#солонгосхэл';
  const 기본 = {
    ig: `Эхний мөр${날짜줄}`, fb: `Эхний мөр${날짜줄}`, tt: `Эхний мөр${날짜줄}`, yt게시: `Эхний мөр${날짜줄}`,
    첫댓글: 'Сэтгэгдэл 👇', caption: `Эхний мөр${날짜줄}`, pinned: 'Тогтоосон сэтгэгдэл',
  };
  const g = { ...기본, ...글 };
  const 쓰기 = (상대, 내용) => fs.writeFileSync(path.join(폴더, 상대), 내용, 'utf8');
  쓰기('게시/01-ig-fb-mn/캡션_mn_instagram.txt', g.ig);
  쓰기('게시/01-ig-fb-mn/캡션_mn_facebook.txt', g.fb);
  쓰기('게시/01-ig-fb-mn/캡션_mn_tiktok.txt', g.tt);
  쓰기('게시/01-ig-fb-mn/첫댓글_mn.txt', g.첫댓글);
  쓰기('게시/02-youtube-mn/게시문안.txt', g.yt게시);
  쓰기('게시/02-youtube-mn/원고.json', JSON.stringify({ platform: 'youtube', caption: g.caption, pinnedComment: g.pinned }));
  const 저장소꼴 = 상대 => `docs/마케팅/${이름}/${상대}`;
  const 판 = [
    { 계정: 'lab-instagram', 게시글: 저장소꼴('게시/01-ig-fb-mn/캡션_mn_instagram.txt'), 첫댓글: 저장소꼴('게시/01-ig-fb-mn/첫댓글_mn.txt') },
    { 계정: 'lab-facebook', 게시글: 저장소꼴('게시/01-ig-fb-mn/캡션_mn_facebook.txt'), 첫댓글: 저장소꼴('게시/01-ig-fb-mn/첫댓글_mn.txt') },
    { 계정: 'lab-tiktok', 게시글: 저장소꼴('게시/01-ig-fb-mn/캡션_mn_tiktok.txt'), 첫댓글: 저장소꼴('게시/01-ig-fb-mn/첫댓글_mn.txt') },
    { 계정: 'lab-youtube', 게시글: 저장소꼴('게시/02-youtube-mn/게시문안.txt'), 원고: 저장소꼴('게시/02-youtube-mn/원고.json') },
  ].slice(0, 몽골판수);
  for (const [나라, 파일들] of Object.entries(판본)) {
    fs.mkdirSync(path.join(게시, '판본', 나라), { recursive: true });
    for (const [f, 내용] of Object.entries(파일들)) 쓰기(`게시/판본/${나라}/${f}`, 내용);
    if (파일들['원고_youtube.json']) 판.push({ 계정: `lab-${나라.toLowerCase()}-youtube`, 원고: `게시/판본/${나라}/원고_youtube.json` });
  }
  쓰기('게시/준비.json', JSON.stringify({ 브랜드: 'LAB', 판 }, null, 2));
  return 폴더;
}
const 좋은판본 = { JP: { '글.json': JSON.stringify({ 줄: [{ 글: '「잠시만요」とは' }] }), '원고_youtube.json': JSON.stringify({ caption: '日本語のキャプション', pinnedComment: '👇' }), '렌더.json': '{"시각":"2027-01-20T00:00:00Z"}' }, MN: { '렌더.json': '{}' } };
function 대조(폴더, 뿌리, 오늘 = '2027-01-12', 달력경로 = 실제달력) {
  return 도구.실행(['--대조', 폴더, '--오늘', 오늘], { 달력경로, 뿌리 });
}

// ── 목록 ──

test('지금 달력으로 2027년 한 해를 하루씩 넘기면 창은 열여섯이고 110회 접수와 2주전은 없다', () => {
  const 뿌리 = 빈뿌리();
  const 본 = new Map();
  for (let d = '2026-12-18'; d <= '2027-12-31'; d = 더하기(d, 1)) {
    const r = 도구.칸목록({ 오늘: d, 뿌리 });
    assert.equal(r.오류, undefined);
    for (const c of r.칸) 본.set(c.표시, `${c.창첫날}~${c.창끝날}`);
  }
  assert.equal(본.size, 16);
  const 때별 = 때 => [...본.keys()].filter(k => k.endsWith(`-${때}`)).length;
  assert.deepEqual([때별('접수'), 때별('2주전'), 때별('발표')], [5, 5, 6]);
  assert.ok(!본.has('시험달력:110-접수'));
  assert.ok(!본.has('시험달력:110-2주전'));
  assert.equal(본.get('시험달력:111-접수'), '2027-01-26~2027-01-30');
  assert.equal(본.get('시험달력:110-발표'), '2027-02-04~2027-02-07');
  const 처음 = 목록('2026-12-18');
  assert.equal(처음.코드, 0);
  assert.equal(처음.값.칸.length, 0);
});

test('--오늘 2027-01-12: 첫 칸은 111회 접수, 낼날 01-26 밀릴날 01-27, 21일 밖의 110 발표는 아직 안 보인다', () => {
  const { 코드, 값 } = 목록('2027-01-12');
  assert.equal(코드, 0);
  assert.deepEqual(값.칸.map(c => c.표시), ['시험달력:111-접수']);
  const c = 값.칸[0];
  assert.equal(c.창첫날, '2027-01-26');
  assert.equal(c.창끝날, '2027-01-30');
  assert.equal(c.낼날, '2027-01-26');
  assert.equal(c.밀릴날, '2027-01-27');
  assert.deepEqual(c.날짜글, ['2027.01.26', '2027.02.01']);
  assert.equal(c.몽골날짜, null);
  assert.equal(c.만든편, null);
  assert.equal(c.늦음, false);
  assert.equal(c.뺌, null);
  assert.equal(c.확인, null);
  assert.equal(c.확인일, '2026-12-07');
  assert.deepEqual(Object.keys(c).sort(), ['표시', '회차', '때', '창첫날', '창끝날', '낼날', '밀릴날', '날짜글', '한국날짜', '몽골날짜', '출처', '확인일', '만든편', '뺌', '늦음', '확인'].sort());
});

test('칸은 창 첫날 21일 전부터 보이고 사흘 전까지는 늦음이 아니다', () => {
  assert.equal(목록('2027-01-04').값.칸.length, 0);
  assert.equal(목록('2027-01-05').값.칸[0].표시, '시험달력:111-접수');
  assert.equal(칸(목록('2027-01-23').값, '시험달력:111-접수').늦음, false);
  assert.equal(칸(목록('2027-01-24').값, '시험달력:111-접수').늦음, true);
});

test('--오늘 2027-01-28: 111회 접수 낼날은 오늘이고 늦음이 붙는다', () => {
  const c = 칸(목록('2027-01-28').값, '시험달력:111-접수');
  assert.equal(c.낼날, '2027-01-28');
  assert.equal(c.늦음, true);
  // 접수 끝날(02-01)이 낼날 뒤라 첫날도 함께 싣는다.
  assert.deepEqual(c.날짜글, ['2027.01.26', '2027.02.01']);
});

test('--오늘 2027-06-05: 112 발표 06-24, 113 2주전 06-20이고 밀릴날은 null', () => {
  const { 값 } = 목록('2027-06-05');
  const 발표 = 칸(값, '시험달력:112-발표');
  const 전 = 칸(값, '시험달력:113-2주전');
  assert.equal(발표.낼날, '2027-06-24');
  assert.equal(전.창첫날, '2027-06-20');
  assert.equal(전.창끝날, '2027-06-26');
  assert.equal(전.낼날, '2027-06-20');
  assert.equal(전.밀릴날, null);
  assert.equal(전.뺌, null);
});

test('--오늘 2027-06-22: 만든 편이 없으면 113 2주전은 뺌이고 까닭에 112 발표가 적힌다', () => {
  const 전 = 칸(목록('2027-06-22').값, '시험달력:113-2주전');
  assert.equal(전.낼날, null);
  assert.match(전.뺌, /시험달력:112-발표/);
});

test('같은 주에 만든 편이 둘이면 두 칸 모두 확인, 하나만 만들면 다른 칸은 뺌', () => {
  const 뿌리 = 빈뿌리();
  편짓기(뿌리, 'LAB_수험표_mn_20270601', { 슬롯: '2027-06-21', 표시: '시험달력:113-2주전' });
  편짓기(뿌리, 'LAB_몇급_mn_20270603', { 슬롯: '2027-06-24', 표시: '시험달력:112-발표' });
  const { 값 } = 목록('2027-06-05', { 뿌리 });
  const 전 = 칸(값, '시험달력:113-2주전');
  const 발표 = 칸(값, '시험달력:112-발표');
  assert.equal(전.만든편, 'LAB_수험표_mn_20270601');
  assert.equal(전.낼날, '2027-06-21');
  assert.match(전.확인, /같은|둘 이상/);
  assert.match(발표.확인, /시험달력:113-2주전/);

  const 뿌리2 = 빈뿌리();
  편짓기(뿌리2, 'LAB_수험표_mn_20270601', { 슬롯: '2027-06-21', 표시: '시험달력:113-2주전' });
  const 값2 = 목록('2027-06-05', { 뿌리: 뿌리2 }).값;
  assert.equal(칸(값2, '시험달력:113-2주전').확인, null);
  assert.equal(칸(값2, '시험달력:112-발표').낼날, null);
  assert.match(칸(값2, '시험달력:112-발표').뺌, /시험달력:113-2주전/);
});

test('슬롯이 창 밖인 만든 편, 슬롯을 못 읽는 만든 편, 같은 표시의 편 둘에 확인이 붙는다', () => {
  const 뿌리 = 빈뿌리();
  편짓기(뿌리, 'LAB_수험표_mn_20270601', { 슬롯: '2027-06-28', 표시: '시험달력:113-2주전' });
  const 전 = 칸(목록('2027-06-05', { 뿌리 }).값, '시험달력:113-2주전');
  assert.equal(전.낼날, '2027-06-28');
  assert.match(전.확인, /창 2027-06-20~2027-06-26 밖/);

  const 뿌리2 = 빈뿌리();
  편짓기(뿌리2, 'LAB_수험표_mn_20270601', { 슬롯: '언젠가', 표시: '시험달력:113-2주전' });
  const 전2 = 칸(목록('2027-06-05', { 뿌리: 뿌리2 }).값, '시험달력:113-2주전');
  assert.equal(전2.낼날, null);
  assert.match(전2.확인, /슬롯 날짜를 읽지 못했다/);

  const 뿌리3 = 빈뿌리();
  편짓기(뿌리3, 'LAB_둘째_mn_20270110', { 슬롯: '2027-01-27' });
  편짓기(뿌리3, 'LAB_첫째_mn_20270105', { 슬롯: '2027-01-26' });
  const 접수 = 칸(목록('2027-01-12', { 뿌리: 뿌리3 }).값, '시험달력:111-접수');
  assert.equal(접수.만든편, 'LAB_첫째_mn_20270105');
  assert.equal(접수.낼날, '2027-01-26');
  assert.match(접수.확인, /둘 이상/);
});

test('만든편은 표시가 적힌 기획.md가 있을 때만 채워지고, 몽골 편 폴더가 아니면 세지 않는다', () => {
  const 뿌리 = 빈뿌리();
  편짓기(뿌리, 'LAB_여느편_mn_20270105', { 표시: null });
  편짓기(뿌리, 'LAB_다른나라_vn_20270105', { 표시: '시험달력:111-접수' });
  편짓기(뿌리, 'LAB_비슷_mn_20270105', { 표시: '시험달력:1111-접수' });
  fs.mkdirSync(path.join(뿌리, 'LAB_기획없음_mn_20270105'));
  const c = 칸(목록('2027-01-12', { 뿌리 }).값, '시험달력:111-접수');
  assert.equal(c.만든편, null);
  assert.equal(c.늦음, false);
});

test('한 주에 창 셋이 몰린 합성 달력: 접수가 주를 갖고 발표와 2주전은 까닭과 함께 뺌', () => {
  const 출처 = 'https://www.topik.go.kr/TWINFO/TWINFO0011.do?bbsId=BBSMSTR00076&nttId=140003';
  const 달력 = {
    version: 1, coveredUntil: '2027-12-31', pbt: [
      { round: 201, registerStart: '2027-03-02', registerEnd: '2027-03-06', exam: '2027-04-18', announce: '2027-05-20', source: 출처, checkedAt: '2027-01-02' },
      { round: 202, registerStart: '2027-01-10', registerEnd: '2027-01-12', exam: '2027-02-01', announce: '2027-03-03', source: 출처, checkedAt: '2027-01-02' },
      { round: 203, registerStart: '2027-02-01', registerEnd: '2027-02-07', exam: '2027-03-15', announce: '2027-04-26', source: 출처, checkedAt: '2027-01-02' },
    ],
  };
  const { 코드, 값 } = 목록('2027-02-20', { 달력경로: 달력파일(달력) });
  assert.equal(코드, 0);
  assert.equal(칸(값, '시험달력:201-접수').낼날, '2027-03-02');
  for (const 표시 of ['시험달력:202-발표', '시험달력:203-2주전']) {
    const c = 칸(값, 표시);
    assert.equal(c.낼날, null, 표시);
    assert.equal(c.밀릴날, null, 표시);
    assert.match(c.뺌, /시험달력:201-접수 칸이 가졌다/, 표시);
  }
});

function 몽골달력() {
  const 달력 = structuredClone(원본);
  달력.pbt.find(r => r.round === 111).abroad = {
    MN: { receiptStart: '2027-02-10', receiptEnd: '2027-02-11', exam: '2027-04-10', source: 'https://www.topikguide.com/topik-test-registration-locations-outside-korea/', checked: '2027-01-20' },
  };
  return 달력파일(달력);
}

test('abroad.MN이 있는 합성 회차: 접수와 2주전은 몽골 날짜, 발표는 announce, 지난 한국 날짜는 빠지고 이틀 접수는 하루 창', () => {
  const 달력경로 = 몽골달력();
  const 접수 = 칸(목록('2027-02-01', { 달력경로 }).값, '시험달력:111-접수');
  assert.deepEqual(접수.몽골날짜, { 접수첫날: '2027-02-10', 접수끝날: '2027-02-11', 시험일: '2027-04-10' });
  assert.equal(접수.창첫날, '2027-02-10');
  assert.equal(접수.창끝날, '2027-02-10');
  assert.equal(접수.낼날, '2027-02-10');
  assert.deepEqual(접수.날짜글, ['2027.02.10', '2027.02.11']);
  assert.ok(!접수.날짜글.includes('2027.01.26') && !접수.날짜글.includes('2027.02.01'));
  assert.equal(접수.확인일, '2027-01-20');

  const 전 = 칸(목록('2027-03-20', { 달력경로 }).값, '시험달력:111-2주전');
  assert.equal(전.창첫날, '2027-03-27');
  assert.equal(전.창끝날, '2027-04-02');
  assert.deepEqual(전.날짜글, ['2027.04.10', '2027.04.11']);

  const 발표 = 칸(목록('2027-05-25', { 달력경로 }).값, '시험달력:111-발표');
  assert.equal(발표.창첫날, '2027-05-31');
  assert.deepEqual(발표.날짜글, ['2027.05.31']);

  const 다른 = 칸(목록('2027-02-20', { 달력경로 }).값, '시험달력:112-접수');
  assert.equal(다른.몽골날짜, null);
  assert.equal(다른.창첫날, '2027-03-09');
});

test('몽골 날짜가 뒤에 들어와 한국 날짜로 만든 편의 슬롯이 새 창 밖이면 확인', () => {
  const 뿌리 = 빈뿌리();
  편짓기(뿌리, 'LAB_접수_mn_20270105', { 슬롯: '2027-01-26' });
  const c = 칸(목록('2027-02-01', { 달력경로: 몽골달력(), 뿌리 }).값, '시험달력:111-접수');
  assert.equal(c.만든편, 'LAB_접수_mn_20270105');
  assert.match(c.확인, /창 2027-02-10~2027-02-10 밖/);
});

test('발표 편의 발표일은 발표 뒤 사흘 동안에도 날짜글에 남는다', () => {
  const c = 칸(목록('2027-02-06').값, '시험달력:110-발표');
  assert.equal(c.낼날, '2027-02-06');
  assert.deepEqual(c.날짜글, ['2027.02.04']);
});

test('달력이 없거나 깨졌거나 null이거나 dropped>0이면 칸 0개와 0 아닌 종료', () => {
  const 깨진날짜 = structuredClone(원본);
  깨진날짜.pbt[2].exam = '2027-5-16';
  const 경우 = {
    없음: path.join(임시(), '없는.json'),
    'JSON 깨짐': 달력파일('{"version":1,'),
    null: 달력파일({ version: 2, pbt: [] }),
    dropped: 달력파일(깨진날짜),
  };
  for (const [이름, 달력경로] of Object.entries(경우)) {
    for (const argv of [['--json', '--오늘', '2027-01-12'], ['--오늘', '2027-01-12']]) {
      const r = 도구.실행(argv, { 달력경로, 뿌리: 빈뿌리() });
      assert.notEqual(r.코드, 0, 이름);
      assert.ok(r.오류.length > 0, 이름);
      if (argv[0] === '--json') assert.deepEqual(JSON.parse(r.나감).칸, [], 이름);
    }
  }
  const d = JSON.parse(도구.실행(['--json', '--오늘', '2027-01-12'], { 달력경로: 경우.dropped }).나감);
  assert.equal(d.버려진회차, 1);
  // 대조도 달력이 깨졌으면 0이 아니다.
  const 뿌리 = 빈뿌리();
  const 폴더 = 편짓기(뿌리, 'LAB_접수_mn_20270105');
  assert.notEqual(대조(폴더, 뿌리, '2027-01-12', 경우.dropped).코드, 0);
});

test('날짜가 아닌 --오늘과 모르는 인자는 0 아닌 종료', () => {
  for (const argv of [['--오늘', '2027-02-30'], ['--오늘', '27-01-12'], ['--오늘'], ['--쓰기'], ['--대조']]) {
    const r = 도구.실행(argv, { 뿌리: 빈뿌리() });
    assert.equal(r.코드, 2, argv.join(' '));
  }
});

test('--오늘을 안 주면 한국 날짜가 오늘이다(한국 자정 직전과 직후)', () => {
  assert.equal(도구.한국오늘(new Date('2027-01-25T14:59:59Z')), '2027-01-25');
  assert.equal(도구.한국오늘(new Date('2027-01-25T15:00:00Z')), '2027-01-26');
  const 앞 = JSON.parse(도구.실행(['--json'], { now: new Date('2027-01-04T14:59:59Z'), 뿌리: 빈뿌리() }).나감);
  const 뒤 = JSON.parse(도구.실행(['--json'], { now: new Date('2027-01-04T15:00:00Z'), 뿌리: 빈뿌리() }).나감);
  assert.equal(앞.오늘, '2027-01-04');
  assert.equal(앞.칸.length, 0);
  assert.equal(뒤.오늘, '2027-01-05');
  assert.equal(뒤.칸[0].표시, '시험달력:111-접수');
});

test('같은 입력을 두 번 주면 같은 결과, 명령줄 실행도 같다', () => {
  const 뿌리 = 빈뿌리();
  편짓기(뿌리, 'LAB_수험표_mn_20270601', { 슬롯: '2027-06-21', 표시: '시험달력:113-2주전' });
  const 하나 = 도구.실행(['--json', '--오늘', '2027-06-05'], { 뿌리 });
  const 둘 = 도구.실행(['--json', '--오늘', '2027-06-05'], { 뿌리 });
  assert.deepEqual(하나, 둘);
  const 명령 = spawnSync(process.execPath, [도구경로, '--json', '--오늘', '2027-01-12'], { encoding: 'utf8' });
  assert.equal(명령.status, 0);
  assert.equal(JSON.parse(명령.stdout).칸[0].표시, '시험달력:111-접수');
});

test('도구는 어떤 파일도 쓰지 않는다', () => {
  const 원문 = fs.readFileSync(도구경로, 'utf8');
  assert.doesNotMatch(원문, /fs\.(write|append|mkdir|rm|unlink|rename|copyFile|cp|createWriteStream|open)|fs\/promises/);
  const 막을 = ['writeFileSync', 'writeFile', 'appendFileSync', 'mkdirSync', 'rmSync', 'unlinkSync', 'renameSync', 'copyFileSync', 'createWriteStream', 'openSync'];
  const 원래 = Object.fromEntries(막을.map(k => [k, fs[k]]));
  const 뿌리 = 빈뿌리();
  const 폴더 = 편짓기(뿌리, 'LAB_접수_mn_20270105', { 판본: 좋은판본 });
  const 쓴것 = [];
  try {
    for (const k of 막을) fs[k] = (...a) => { 쓴것.push([k, a[0]]); throw new Error(`쓰기 금지 ${k}`); };
    도구.실행(['--json', '--오늘', '2027-01-12'], { 뿌리 });
    도구.실행(['--오늘', '2027-06-22'], { 뿌리 });
    도구.실행(['--대조', 폴더, '--오늘', '2027-01-12'], { 뿌리 });
    도구.실행(['--json'], { 달력경로: path.join(뿌리, '없음.json'), 뿌리 });
  } finally { Object.assign(fs, 원래); }
  assert.deepEqual(쓴것, []);
});

// ── 대조 ──

test('대조: 다섯 다 맞는 편은 0으로 끝난다', () => {
  const 뿌리 = 빈뿌리();
  const 폴더 = 편짓기(뿌리, 'LAB_접수_mn_20270105', { 판본: 좋은판본 });
  const r = 대조(폴더, 뿌리);
  assert.equal(r.코드, 0, r.나감);
  for (const 물음 of ['하나', '둘', '셋', '넷', '다섯']) assert.match(r.나감, new RegExp(`^${물음} 예$`, 'm'));
  assert.doesNotMatch(r.나감, /판본 없음/);
});

test('대조 하나: 인스타그램 글에만 날짜 줄이 있고 유튜브 caption에는 없으면 걸린다', () => {
  const 뿌리 = 빈뿌리();
  const 폴더 = 편짓기(뿌리, 'LAB_접수_mn_20270105', { 글: { caption: 'Эхний мөр\n\nБид SYNK LAB' } });
  const r = 대조(폴더, 뿌리);
  assert.equal(r.코드, 1);
  assert.match(r.나감, /^하나 아니오: .*원고\.json caption에 날짜글/m);
  assert.match(r.나감, /^둘 예$/m);
});

test('대조 하나: 몽골 판이 넷이 아니거나 글 파일을 못 읽으면 걸린다', () => {
  const 뿌리 = 빈뿌리();
  const 셋 = 편짓기(뿌리, 'LAB_셋_mn_20270105', { 몽골판수: 3 });
  assert.match(대조(셋, 뿌리).나감, /^하나 아니오: 몽골 판이 넷이 아니다/m);
  const 빠짐 = 편짓기(뿌리, 'LAB_빠짐_mn_20270106');
  fs.rmSync(path.join(빠짐, '게시', '01-ig-fb-mn', '캡션_mn_tiktok.txt'));
  const r = 대조(빠짐, 뿌리);
  assert.equal(r.코드, 1);
  assert.match(r.나감, /^하나 아니오: lab-tiktok 게시글 파일을 읽지 못했다/m);
  const 준비깨짐 = 편짓기(뿌리, 'LAB_준비깨짐_mn_20270107');
  fs.writeFileSync(path.join(준비깨짐, '게시', '준비.json'), '{', 'utf8');
  assert.match(대조(준비깨짐, 뿌리).나감, /^하나 아니오: 게시\/준비\.json/m);
});

test('대조 둘: 유튜브 pinnedComment에 달력에 없는 날짜가 들면 걸린다', () => {
  const 뿌리 = 빈뿌리();
  const 폴더 = 편짓기(뿌리, 'LAB_접수_mn_20270105', { 글: { pinned: 'Бүртгэл 2027.01.25 хүртэл' } });
  const r = 대조(폴더, 뿌리);
  assert.equal(r.코드, 1);
  assert.match(r.나감, /^둘 아니오: .*pinnedComment에 달력 날짜글 밖의 날짜 2027\.01\.25/m);
  assert.match(r.나감, /^하나 예$/m);
});

test('대조 셋: 판본/JP/원고_youtube.json에 날짜가 옮겨지면 걸리고, 판본 폴더가 MN뿐이면 판본 없음으로 지난다', () => {
  const 뿌리 = 빈뿌리();
  const 판본 = structuredClone(좋은판본);
  판본.JP['원고_youtube.json'] = JSON.stringify({ caption: '受付 2027.01.26', pinnedComment: '👇' });
  const 폴더 = 편짓기(뿌리, 'LAB_접수_mn_20270105', { 판본 });
  const r = 대조(폴더, 뿌리);
  assert.equal(r.코드, 1);
  assert.match(r.나감, /^셋 아니오: 게시\/판본\/JP\/원고_youtube\.json에 날짜 2027\.01\.26/m);

  const 글만 = 편짓기(뿌리, 'LAB_글만_mn_20270106', { 판본: { NP: { '글.json': '{"줄":[{"글":"2027.01.26"}]}' } } });
  assert.match(대조(글만, 뿌리).나감, /^셋 아니오: 게시\/판본\/NP\/글\.json/m);

  const 몽골만 = 편짓기(뿌리, 'LAB_몽골만_mn_20270107', { 판본: { MN: { '렌더.json': '{}' } } });
  const r2 = 대조(몽골만, 뿌리);
  assert.match(r2.나감, /^셋 예$/m);
  assert.match(r2.나감, /판본 없음, 판본을 만든 뒤 다시 돌린다/);
});

test('대조 넷: 슬롯이 창 밖이거나 같은 주에 다른 달력 편 슬롯이 있으면 걸린다', () => {
  const 뿌리 = 빈뿌리();
  const 밖 = 편짓기(뿌리, 'LAB_접수_mn_20270105', { 슬롯: '2027-01-31' });
  const r = 대조(밖, 뿌리);
  assert.equal(r.코드, 1);
  assert.match(r.나감, /^넷 아니오: 슬롯 2027-01-31이 시험달력:111-접수 창 2027-01-26~2027-01-30 밖이다/m);

  const 뿌리2 = 빈뿌리();
  const 편 = 편짓기(뿌리2, 'LAB_수험표_mn_20270601', { 슬롯: '2027-06-21', 표시: '시험달력:113-2주전', 공고확인: '2027-06-01', 글: { ig: 'x 2027.07.04', fb: 'x 2027.07.04', tt: 'x 2027.07.04', yt게시: 'x 2027.07.04', caption: 'x 2027.07.04' } });
  편짓기(뿌리2, 'LAB_몇급_mn_20270603', { 슬롯: '2027-06-24', 표시: '시험달력:112-발표' });
  const r2 = 대조(편, 뿌리2, '2027-06-05');
  assert.equal(r2.코드, 1);
  assert.match(r2.나감, /^넷 아니오: 같은 주에 다른 달력 편 슬롯이 있다\(LAB_몇급_mn_20270603 2027-06-24\)/m);
  assert.match(r2.나감, /^하나 예$/m);
});

test('대조 다섯: 공고확인이 없거나 달력 확인일보다 앞이면 걸린다', () => {
  const 뿌리 = 빈뿌리();
  const 없음 = 편짓기(뿌리, 'LAB_접수_mn_20270105', { 공고확인: null });
  const r = 대조(없음, 뿌리);
  assert.equal(r.코드, 1);
  assert.match(r.나감, /^다섯 아니오: 기획\.md에 공고확인: 날짜가 없다/m);
  const 앞 = 편짓기(뿌리, 'LAB_앞_mn_20270106', { 공고확인: '2026-12-01', 슬롯: '2027-01-26' });
  assert.match(대조(앞, 뿌리).나감, /^다섯 아니오: 공고확인 2026-12-01이 달력 확인일 2026-12-07보다 앞이다/m);
});

test('대조: 표시 없는 편은 달력 편이 아니라 0으로 끝나고, 기획.md가 없거나 달력에 없는 칸이면 걸린다', () => {
  const 뿌리 = 빈뿌리();
  const 여느 = 편짓기(뿌리, 'LAB_여느편_mn_20270105', { 표시: null });
  const r = 대조(여느, 뿌리);
  assert.equal(r.코드, 0);
  assert.match(r.나감, /달력 편이 아니다/);
  const 빈 = path.join(뿌리, 'LAB_빈_mn_20270105');
  fs.mkdirSync(빈);
  assert.equal(대조(빈, 뿌리).코드, 1);
  const 옛 = 편짓기(뿌리, 'LAB_옛_mn_20261220', { 표시: '시험달력:110-2주전', 슬롯: '2026-12-28' });
  const r2 = 대조(옛, 뿌리);
  assert.equal(r2.코드, 1);
  assert.match(r2.나감, /칸이 달력에 없다/);
});

test('대조를 명령줄로 돌리면 종료 코드가 그대로 나온다', () => {
  const 뿌리 = 빈뿌리();
  const 여느 = 편짓기(뿌리, 'LAB_여느편_mn_20270105', { 표시: null });
  const r = spawnSync(process.execPath, [도구경로, '--대조', 여느], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /달력 편이 아니다/);
});
