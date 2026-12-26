'use strict';
// 수요 스캔 · 인스타 릴스(tools/수요스캔/릴스.js) — ego 없이 판정 · 막힘 · 결과 글만 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 릴스 = require('../tools/수요스캔/릴스.js');
const 스캔 = require('../tools/수요스캔/스캔.js');

const 초 = (날짜) => Date.parse(`${날짜}T12:00:00+09:00`) / 1000;
const 평소 = Array.from({ length: 12 }, (_, i) => ({ code: `n${i}`, 재생: 2000 + i * 10, 좋아요: 30, 댓글: 1, 올린때: 초(`2026-10-${String(10 + i).padStart(2, '0')}`), 길이: 20 }));

test('릴스 판정 — 계정 평소 재생의 3배 · 최소 조회를 넘은 창 안 편만, 주소를 붙인다', () => {
  const rec = { 핸들: 'dailystudykorean', 상태: '됨', 릴스: [...평소, { code: 'BIG1', 재생: 45000, 좋아요: 900, 댓글: 40, 올린때: 초('2026-10-25'), 길이: 18.4 }] };
  const r = 릴스.계정판정(rec, { 오늘: '2026-10-28', 기준값: { 배수: 3, 최소조회: 10000 } });
  assert.equal(r.읽은편, 13);
  assert.equal(r.기준.중앙값, 2060);
  assert.deepEqual(r.후보.map((p) => [p.id, p.주소, p.길이]), [['BIG1', 'https://www.instagram.com/reel/BIG1/', 18]]);
  const 작음 = 릴스.계정판정({ ...rec, 릴스: [...평소, { code: 'MID', 재생: 9000, 올린때: 초('2026-10-25') }] }, { 오늘: '2026-10-28', 기준값: { 배수: 3, 최소조회: 10000 } });
  assert.equal(작음.후보.length, 0, '3배를 넘어도 최소 조회 밑이면 아니다');
  assert.deepEqual(릴스.계정판정({ 핸들: 'x', 상태: '막힘', 까닭: '계정 보호 확인 창' }, { 오늘: '2026-10-28' }), { 핸들: 'x', 상태: '막힘', 까닭: '계정 보호 확인 창', 후보: [] });
});

test('릴스 판정 — 응답에 올린 때가 없으면 code에서 잰다(11-18: 80편 넘게 읽고도 「릴스 0편 · 튄 편 0」이던 자리)', () => {
  // 우리 릴스 둘의 실제 예약 시각이다(@synk.mn 10-30 21:00 · 11-15 13:00 KST).
  assert.equal(new Date(릴스.코드올린때('DfHiHf-DxUl') * 1000).toISOString().slice(0, 16), '2026-10-30T12:00');
  assert.equal(new Date(릴스.코드올린때('Dfv33Y2jZPR') * 1000).toISOString().slice(0, 16), '2026-11-15T04:00');
  assert.equal(릴스.코드올린때('BIG1'), null, '짧은 가짜 code는 재지 않는다');
  // 실제 원자료 꼴(11-17 @enkhsaikhan_bagsh): 올린때 · 길이가 다 null이다.
  const 옛 = ['DL4_GFGBSUb', 'DTc4BI_gfNg', 'DZlif3sTXJ-', 'DYLqJiSzOkC', 'DXvT9SjTr39', 'DXdVWm_k56a'].map((code) => ({ code, 재생: 7000, 좋아요: 50, 댓글: 1, 올린때: null, 길이: null }));
  const rec = { 핸들: 'enkhsaikhan_bagsh', 상태: '됨', 릴스: [...옛, { code: 'De1Mhzvyfjx', 재생: 450580, 좋아요: 6488, 댓글: 30, 올린때: null, 길이: null }, { code: '!!', 재생: 5, 올린때: null }] };
  const r = 릴스.계정판정(rec, { 오늘: '2026-11-17', 기준값: { 배수: 3, 최소조회: 10000 } });
  assert.equal(r.읽은편, 7, 'code로 올린 때를 잰 편은 판정에 든다');
  assert.equal(r.날짜없음, 1, '끝내 못 잰 편은 세어 둔다');
  assert.deepEqual(r.후보.map((p) => [p.id, String(p.날짜).slice(0, 10)]), [['De1Mhzvyfjx', '2026-10-23']]);
  const 글 = 릴스.글({ 'lab-mn': { 막힘: null, 계정: [r] } }, '2026-11-17');
  assert.match(글, /릴스 7편[\s\S]*튄 편 1[\s\S]*올린 때를 못 읽어 판정에서 빠진 편 1/);
});

test('릴스 판정 — 창 안에 새 릴스가 없는 계정은 결과 글에 멈춘 계정일 수 있다고 적는다(11-18)', () => {
  const 산 = 릴스.계정판정({ 핸들: 'live', 상태: '됨', 릴스: 평소 }, { 오늘: '2026-10-28' });
  assert.equal(산.창안, 12);
  assert.equal(산.가장새편, '2026-10-21');
  const 멈춘 = 릴스.계정판정({ 핸들: 'stopped', 상태: '됨', 릴스: 평소 }, { 오늘: '2026-12-31' });
  assert.equal(멈춘.창안, 0);
  const 글 = 릴스.글({ 'lab-mn': { 막힘: null, 계정: [산, 멈춘] } }, '2026-12-31');
  assert.match(글, /@live — 릴스 12편 · 창 안 12편 · 중앙 [^\n]*튄 편 0\n/);
  assert.match(글, /@stopped — 릴스 12편 · 창 안 0편 [^\n]*28일 안 새 릴스 없음\(가장 새 편 2026-10-21\)/);
});

test('릴스 읽기 — 한 계정에서 막히면 남은 브랜드는 부르지 않고 막힘을 적는다', () => {
  const 출력 = fs.mkdtempSync(path.join(os.tmpdir(), '릴스-'));
  try {
    const 불림 = [];
    const 돌리기 = (job) => { 불림.push(job.계정); return { 결과: [{ 핸들: job.계정[0], 상태: '막힘', 까닭: '계정 보호 확인 창(본인입니다 / 내가 아닙니다)' }] }; };
    const r = 릴스.읽기(['lab-en', 'lab-mn'], { 날짜: '2026-10-28', 출력, 돌리기 });
    assert.equal(불림.length, 1, '막힌 뒤에는 ego를 다시 부르지 않는다');
    assert.match(r.결과['lab-mn'].막힘, /계정 보호/);
    const 글 = fs.readFileSync(path.join(출력, '릴스.md'), 'utf8');
    assert.match(글, /## lab-en[\s\S]*\*\*막힘 — 계정 보호 확인 창/);
    assert.ok(!/본인입니다를 눌/.test(글));
    assert.ok(!/릴스_내용\.md/.test(글), '내용 표가 없으면 가리키지 않는다');
  } finally { fs.rmSync(출력, { recursive: true, force: true }); }
});

test('릴스 읽기 — 같은 폴더에 튄 편 내용 표가 있으면 결과 글 머리에서 가리킨다(11-18)', () => {
  const 출력 = fs.mkdtempSync(path.join(os.tmpdir(), '릴스-'));
  try {
    fs.writeFileSync(path.join(출력, '릴스_내용.md'), '# 표\n');
    const 돌리기 = (job) => ({ 결과: job.계정.map((핸들) => ({ 핸들, 상태: '됨', 릴스: 평소 })) });
    릴스.읽기(['lab-mn'], { 날짜: '2026-10-28', 출력, 돌리기 });
    const 글 = fs.readFileSync(path.join(출력, '릴스.md'), 'utf8');
    assert.match(글.split('## ')[0], /`릴스_내용\.md`/);
    assert.equal(fs.readFileSync(path.join(출력, '릴스_내용.md'), 'utf8'), '# 표\n', '내용 표는 건드리지 않는다');
  } finally { fs.rmSync(출력, { recursive: true, force: true }); }
});

test('설정 — 인스타 계정은 핸들 목록이고, 두 LAB 설정에 들어 있다(10-28 못 잼에서 옮김)', () => {
  for (const b of ['lab-en', 'lab-mn']) {
    const { 설정, 오류 } = 스캔.설정읽기(b);
    assert.deepEqual(오류, []);
    assert.ok(설정.인스타.length >= 3, b);
    assert.ok(!설정.못잼.some((m) => 설정.인스타.some((x) => m.계정 === `@${x.핸들}`)), '읽는 계정은 못 잼에서 뺀다');
  }
});

test('릴스 읽기 — 로그아웃 막힘이면 일시정지를 남기고, 24시간 안 다음 회차는 ego 없이 건너뛰며, --강제 · 정상 읽기에 풀린다(12-06)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '릴스-쉼-'));
  const 출력 = path.join(방, '2026-12-06');
  const 일시정지파일 = path.join(방, '쉼.json');
  const 막힌때 = Date.parse('2026-12-06T08:00:00+09:00');
  try {
    let 불림 = 0;
    const 로그아웃 = (job) => { 불림 += 1; return { 결과: [{ 핸들: job.계정[0], 상태: '막힘', 까닭: '로그아웃 화면(「유호」 프로필에 인스타 로그인이 없다)' }] }; };
    const 정상 = (job) => { 불림 += 1; return { 결과: job.계정.map((핸들) => ({ 핸들, 상태: '됨', 릴스: 평소 })) }; };
    let 알림 = 0;
    const 처음 = 릴스.읽기(['lab-mn'], { 날짜: '2026-12-06', 출력, 돌리기: 로그아웃, 일시정지파일, 지금: 막힌때, 알림: () => { 알림 += 1; } });
    assert.match(처음.막힘, /로그아웃 화면/);
    const 쉼 = JSON.parse(fs.readFileSync(일시정지파일, 'utf8'));
    assert.equal(쉼.막힌때, new Date(막힌때).toISOString());
    assert.match(쉼.까닭, /로그아웃/);
    assert.equal(쉼.알림보냄, true);
    assert.equal(알림, 1);
    // 23시간 뒤 — ego를 부르지 않는다
    const 다음 = 릴스.읽기(['lab-mn', 'lab-en'], { 날짜: '2026-12-07', 출력, 돌리기: 정상, 일시정지파일, 지금: 막힌때 + 23 * 3600_000 });
    assert.equal(불림, 1, '일시정지 안에서는 ego를 띄우지 않는다');
    assert.equal(다음.일시정지건너뜀, true);
    assert.match(다음.막힘, /^로그아웃 일시정지\(/);
    assert.deepEqual(Object.keys(다음.결과), ['lab-mn', 'lab-en']);
    assert.ok(fs.existsSync(일시정지파일), '건너뛸 때는 파일을 그대로 둔다');
    // --강제 — 일시정지를 풀고 읽는다. 정상이면 파일이 없어진다
    const 강제 = 릴스.읽기(['lab-mn'], { 날짜: '2026-12-07', 출력, 돌리기: 정상, 일시정지파일, 지금: 막힌때 + 23 * 3600_000, 강제: true });
    assert.equal(불림, 2);
    assert.equal(강제.막힘, null);
    assert.ok(!fs.existsSync(일시정지파일));
    // 다시 막힘 → 24시간이 지난 회차는 다시 읽고, 로그인이 돌아왔으면 파일을 지운다
    릴스.읽기(['lab-mn'], { 날짜: '2026-12-07', 출력, 돌리기: 로그아웃, 일시정지파일, 지금: 막힌때 });
    assert.equal(JSON.parse(fs.readFileSync(일시정지파일, 'utf8')).알림보냄, false, '알림 고리가 없으면 false');
    const 하루뒤 = 릴스.읽기(['lab-mn'], { 날짜: '2026-12-08', 출력, 돌리기: 정상, 일시정지파일, 지금: 막힌때 + 24 * 3600_000 });
    assert.equal(불림, 4, '24시간이 지나면 다시 확인한다');
    assert.equal(하루뒤.일시정지건너뜀, undefined);
    assert.ok(!fs.existsSync(일시정지파일), '정상이면 자동으로 지운다');
    // 로그아웃이 아닌 막힘(계정 보호)은 일시정지를 만들지 않고, 깨진 파일은 무시한다
    릴스.읽기(['lab-mn'], { 날짜: '2026-12-08', 출력, 돌리기: () => ({ 결과: [{ 핸들: 'x', 상태: '막힘', 까닭: '계정 보호 확인 창(본인입니다 / 내가 아닙니다)' }] }), 일시정지파일, 지금: 막힌때 });
    assert.ok(!fs.existsSync(일시정지파일));
    fs.writeFileSync(일시정지파일, '{깨짐');
    assert.equal(릴스.일시정지읽기(일시정지파일, 막힌때), null);
    fs.writeFileSync(일시정지파일, JSON.stringify({ 막힌때: new Date(막힌때).toISOString(), 까닭: '계정 보호 확인 창' }));
    assert.equal(릴스.일시정지읽기(일시정지파일, 막힌때 + 1000), null, '까닭이 로그아웃이 아니면 건너뛰지 않는다');
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

test('릴스 CLI — --강제를 받고, 일시정지 중이면 건너뜀으로 끝난다(12-06)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '릴스-cli-'));
  const 출력 = path.join(방, '2026-12-06');
  const 파일 = path.join(방, 릴스.일시정지이름);
  fs.writeFileSync(파일, JSON.stringify({ 막힌때: new Date().toISOString(), 까닭: '로그아웃 화면(시험)', 알림보냄: false }));
  const 앞log = console.log;
  const 로그 = [];
  console.log = (s) => 로그.push(String(s));
  try {
    assert.equal(릴스.main(['읽기', 'lab-mn', '--출력', 출력], { 멈춤: null }), 3);
    assert.match(로그.join('\n'), /건너뜀 — 로그아웃 일시정지/);
    assert.ok(fs.existsSync(파일));
    assert.deepEqual(fs.readdirSync(출력).filter((f) => !f.endsWith('.lock.sqlite')).sort(), ['릴스.json', '릴스.md'], 'ego는 띄우지 않고(원자료 없음) 일시정지 상태만 산출물로 남긴다(GA7)');
  } finally {
    console.log = 앞log;
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('릴스 멈춤 — 유호님이 멈추신 동안에는 --강제로도 읽기와 받기가 인스타를 열지 않고, 결과 글에 쉬는 까닭을 남긴다(12-26)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '릴스-멈춤-'));
  const 출력 = path.join(방, '2026-12-26');
  const 파일 = path.join(방, '릴스_멈춤.json');
  const 앞log = console.log;
  try {
    assert.equal(릴스.멈춤읽기(파일), null, '표시가 없으면 멈춘 것이 아니다');
    fs.writeFileSync(파일, '{깨짐');
    assert.match(릴스.멈춤읽기(파일), /읽지 못해 쉰다/, '표시를 못 읽으면 여는 쪽이 아니라 쉬는 쪽이다');
    fs.writeFileSync(파일, JSON.stringify({ 날짜: '2026-12-26', 말씀: '멈춰 둬', 까닭: '계정이 잠겨 쉰다' }));
    const 멈춤 = 릴스.멈춤읽기(파일);
    assert.equal(멈춤, '유호님이 멈추심(2026-12-26 「멈춰 둬」) — 계정이 잠겨 쉰다');

    let 불림 = 0;
    const 돌리기 = () => { 불림 += 1; return { 결과: [] }; };
    const r = 릴스.읽기(['synkbrief', 'yuhobuilds'], { 날짜: '2026-12-26', 출력, 돌리기, 멈춤, 강제: true });
    assert.equal(불림, 0, '--강제를 주어도 ego를 띄우지 않는다');
    assert.equal(r.일시정지건너뜀, true);
    const md = fs.readFileSync(path.join(출력, '릴스.md'), 'utf8');
    for (const b of ['synkbrief', 'yuhobuilds']) assert.ok(md.includes(`## ${b}\n\n**쉼 — ${멈춤}.**`), b);
    assert.doesNotMatch(md, /유호님 손/, '유호님께 로그인을 부탁하는 글로 읽히지 않는다');

    // 주소가 아닌 값을 준다 — 멈춤이 새면 ego를 띄우기 전에 「릴스 주소나 code가 아니다」로 깨진다
    const 로그 = [];
    console.log = (s) => 로그.push(String(s));
    assert.equal(릴스.main(['받기', '주소 아님'], { 멈춤 }), 3);
    assert.deepEqual(로그, [`건너뜀 — ${멈춤}`]);
  } finally {
    console.log = 앞log;
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('릴스 읽기 — 일시정지로 건너뛴 저녁 회차도 릴스.json · 릴스.md에 요청한 브랜드를 일시정지로 적되, 같은 날 정상 수집된 브랜드와 다른 기록은 보존한다(12-06 GA7 · 2차 GA4)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '릴스-저녁-'));
  const 출력 = path.join(방, '2026-12-06');
  const 일시정지파일 = path.join(방, '쉼.json');
  const 막힌때 = Date.parse('2026-12-06T08:00:00+09:00');
  try {
    // 오전 회차: 두 브랜드를 정상으로 읽었다
    const 정상 = (job) => ({ 결과: job.계정.map((핸들) => ({ 핸들, 상태: '됨', 릴스: 평소 })) });
    릴스.읽기(['lab-en', 'lab-mn'], { 날짜: '2026-12-06', 출력, 돌리기: 정상, 일시정지파일, 지금: 막힌때 - 3600_000 });
    const 오전 = JSON.parse(fs.readFileSync(path.join(출력, '릴스.json'), 'utf8'));
    assert.deepEqual(Object.keys(오전.브랜드).sort(), ['lab-en', 'lab-mn']);
    // 같은 폴더의 내용 표는 건너뛴 회차 글에서도 가리킨다
    fs.writeFileSync(path.join(출력, '릴스_내용.md'), '# 내용 표\n');
    fs.writeFileSync(일시정지파일, JSON.stringify({ 막힌때: new Date(막힌때).toISOString(), 까닭: '로그아웃 화면(시험)', 알림보냄: false }));
    let 불림 = 0;
    const 저녁 = 릴스.읽기(['lab-en', 'lab-mn', 'synkbrief', 'yuhobuilds'], { 날짜: '2026-12-06', 출력, 돌리기: () => { 불림 += 1; return { 결과: [] }; }, 일시정지파일, 지금: 막힌때 + 11 * 3600_000 });
    assert.equal(저녁.일시정지건너뜀, true);
    assert.equal(불림, 0);
    const j = JSON.parse(fs.readFileSync(path.join(출력, '릴스.json'), 'utf8'));
    assert.equal(j.날짜, '2026-12-06');
    assert.deepEqual(Object.keys(j.브랜드).sort(), ['lab-en', 'lab-mn', 'synkbrief', 'yuhobuilds']);
    // 오전에 정상 수집된 두 브랜드는 빈 막힘으로 덮지 않는다
    for (const b of ['lab-en', 'lab-mn']) assert.deepEqual(j.브랜드[b], 오전.브랜드[b], b);
    for (const b of ['synkbrief', 'yuhobuilds']) {
      assert.match(j.브랜드[b].막힘, /^로그아웃 일시정지\(/, b);
      assert.deepEqual(j.브랜드[b].계정, [], b);
    }
    assert.deepEqual(j.일시정지.브랜드, ['synkbrief', 'yuhobuilds']);
    assert.deepEqual(j.일시정지.보존, ['lab-en', 'lab-mn']);
    const md = fs.readFileSync(path.join(출력, '릴스.md'), 'utf8');
    for (const b of ['synkbrief', 'yuhobuilds']) assert.match(md, new RegExp(`## ${b}\\n\\n\\*\\*막힘 — 로그아웃 일시정지\\(`), b);
    for (const b of ['lab-en', 'lab-mn']) assert.doesNotMatch(md, new RegExp(`## ${b}\\n\\n\\*\\*막힘`), b);
    assert.match(md, /릴스_내용\.md/);
    // 같은 날 다른 회차가 읽은(이번 요청에 없는) 브랜드는 보존한다
    fs.writeFileSync(path.join(출력, '릴스.json'), JSON.stringify({ 날짜: '2026-12-06', 브랜드: { 'lab-en': { 막힘: null, 계정: [{ 핸들: 'keep', 상태: '됨', 읽은편: 3, 창안: 3, 기준: null, 후보: [] }] } } }));
    릴스.읽기(['synkbrief'], { 날짜: '2026-12-06', 출력, 일시정지파일, 지금: 막힌때 + 12 * 3600_000 });
    const 보존 = JSON.parse(fs.readFileSync(path.join(출력, '릴스.json'), 'utf8'));
    assert.equal(보존.브랜드['lab-en'].계정[0].핸들, 'keep');
    assert.match(보존.브랜드.synkbrief.막힘, /로그아웃 일시정지/);
    // 다른 날짜의 옛 릴스.json은 섞지 않는다
    fs.writeFileSync(path.join(출력, '릴스.json'), JSON.stringify({ 날짜: '2026-12-05', 브랜드: { 'lab-en': { 막힘: null, 계정: [] } } }));
    릴스.읽기(['synkbrief'], { 날짜: '2026-12-06', 출력, 일시정지파일, 지금: 막힌때 + 12 * 3600_000 });
    assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(출력, '릴스.json'), 'utf8')).브랜드), ['synkbrief']);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

test('릴스 읽기 — lab-en 성공 뒤 같은 날 lab-en · lab-mn 일시정지 회차는 lab-en 후보를 보존하고 lab-mn만 일시정지로 적는다(2차 GA4 · CA1)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '릴스-보존-'));
  const 출력 = path.join(방, '2026-12-06');
  const 일시정지파일 = path.join(방, '쉼.json');
  const 막힌때 = Date.parse('2026-12-06T08:00:00+09:00');
  try {
    const 튄 = [...평소, { code: 'BIG1', 재생: 45000, 좋아요: 900, 댓글: 40, 올린때: 초('2026-12-03'), 길이: 18 }].map((x, i) => (i < 12 ? { ...x, 올린때: 초(`2026-11-${String(10 + i).padStart(2, '0')}`) } : x));
    릴스.읽기(['lab-en'], { 날짜: '2026-12-06', 출력, 돌리기: (job) => ({ 결과: job.계정.map((핸들) => ({ 핸들, 상태: '됨', 릴스: 튄 })) }), 일시정지파일, 지금: 막힌때 - 3600_000 });
    const 앞 = JSON.parse(fs.readFileSync(path.join(출력, '릴스.json'), 'utf8')).브랜드['lab-en'];
    assert.ok(앞.계정.length > 0 && 앞.계정.some((a) => a.후보.length > 0), '앞 회차에 튄 편이 있다');
    fs.writeFileSync(일시정지파일, JSON.stringify({ 막힌때: new Date(막힌때).toISOString(), 까닭: '로그아웃 화면(시험)', 알림보냄: false }));
    const r = 릴스.읽기(['lab-en', 'lab-mn'], { 날짜: '2026-12-06', 출력, 돌리기: () => { throw new Error('부르면 안 된다'); }, 일시정지파일, 지금: 막힌때 + 3600_000 });
    assert.equal(r.일시정지건너뜀, true);
    const j = JSON.parse(fs.readFileSync(path.join(출력, '릴스.json'), 'utf8'));
    assert.deepEqual(j.브랜드['lab-en'], 앞, 'lab-en 후보 보존');
    assert.match(j.브랜드['lab-mn'].막힘, /^로그아웃 일시정지\(/);
    assert.deepEqual(r.결과['lab-en'], 앞);
    const md = fs.readFileSync(path.join(출력, '릴스.md'), 'utf8');
    assert.match(md, /BIG1/);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

test('릴스 읽기 — lab-mn만 --강제로 다시 읽어도 같은 날 lab-en 기록은 보존해 병합한다(2차 GA5) · 막힌때는 로그인 화면을 본 시각이다(GA13)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '릴스-병합-'));
  const 출력 = path.join(방, '2026-12-06');
  const 일시정지파일 = path.join(방, '쉼.json');
  try {
    const 정상 = (job) => ({ 결과: job.계정.map((핸들) => ({ 핸들, 상태: '됨', 릴스: 평소 })) });
    릴스.읽기(['lab-en'], { 날짜: '2026-12-06', 출력, 돌리기: 정상, 일시정지파일, 지금: Date.parse('2026-12-06T08:00:00+09:00') });
    const en = JSON.parse(fs.readFileSync(path.join(출력, '릴스.json'), 'utf8')).브랜드['lab-en'];
    릴스.읽기(['lab-mn'], { 날짜: '2026-12-06', 출력, 돌리기: 정상, 일시정지파일, 강제: true, 지금: Date.parse('2026-12-06T09:00:00+09:00') });
    const j = JSON.parse(fs.readFileSync(path.join(출력, '릴스.json'), 'utf8'));
    assert.deepEqual(Object.keys(j.브랜드).sort(), ['lab-en', 'lab-mn']);
    assert.deepEqual(j.브랜드['lab-en'], en);
    assert.match(fs.readFileSync(path.join(출력, '릴스.md'), 'utf8'), /## lab-en[\s\S]*## lab-mn/);
    assert.deepEqual(fs.readdirSync(출력).filter((f) => f.endsWith('.tmp')), [], '임시 파일이 남지 않는다');
    // 지금을 주지 않으면 막힌때는 수집 시작이 아니라 로그인 화면을 감지한 뒤의 시각이다
    const 시작 = Date.now();
    const 느린로그아웃 = (job) => { const 끝 = Date.now() + 30; while (Date.now() < 끝) { /* 수집에 걸린 시간 */ } return { 결과: [{ 핸들: job.계정[0], 상태: '막힘', 까닭: '로그아웃 화면(시험)' }] }; };
    릴스.읽기(['lab-mn'], { 날짜: '2026-12-06', 출력, 돌리기: 느린로그아웃, 일시정지파일, 알림: () => true });
    const 쉼 = JSON.parse(fs.readFileSync(일시정지파일, 'utf8'));
    assert.ok(Date.parse(쉼.막힌때) >= 시작 + 30, `${쉼.막힌때}`);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});
