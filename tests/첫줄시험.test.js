'use strict';
// 첫 줄 시험(tools/첫줄시험.js · tools/lib/첫줄시험셈.js) — 장의 시험 계획 1 배정 · 2 거절 · 4 판정 · 5 조작 확인. 3(관문)은 tests/LAB이야기관문.test.js.
// 꾸민 자료와 임시 git 저장소로만 본다. 저장소의 실제 사전등록 · 배정 원장 · 결과는 열지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const 바로판 = require('./lib/바로올리기판.js');
const 틀 = require('./fixtures/첫줄시험틀.js');
const 시험 = require('../tools/첫줄시험.js');
const 셈 = require('../tools/lib/첫줄시험셈.js');
const 점검 = require('../tools/lib/LAB기획점검.js');

const { 칸들, 줄, 판of, 판칸, 편만들기, 쓰기, 성과줄, 게시 } = 틀;
const { 경로 } = 셈;
const 지금 = new Date('2026-12-16T10:00:00+09:00');
const 끼움 = { 지금, 올리기: 틀.끼운올리기 };
const 안부름 = { 지금, 올리기: () => assert.fail('올리기를 부르면 안 된다') };
const 원장자리 = (root) => path.join(root, 경로.원장);
const 읽기 = (f) => fs.readFileSync(f, 'utf8');
const 값 = 셈.사전등록풀기(틀.사전등록글(틀.값()));
const 원장 = (...줄들) => 셈.원장풀기(틀.이음(줄들), 값);

// ── 1. 배정 ────────────────────────────────────────────────
test('판 차례: 같은 씨앗이면 재현되고 가와 나가 20칸씩이며, 해시가 어긋난 블록은 읽지 않는다', () => {
  assert.equal(셈.차례해시(), 틀.등록해시, '사전등록에 적은 차례와 같다');
  assert.equal(셈.씨앗, 20261213);
  assert.equal(셈.판차례().filter((x) => x === '가').length, 20);
  assert.equal(셈.판차례().length, 40);
  assert.notDeepEqual(셈.판차례(1), 셈.판차례());
  assert.deepEqual([...값.판표.values()], 셈.판차례());
  assert.throws(() => 셈.사전등록풀기(틀.사전등록글(틀.값({ 차례해시: '0'.repeat(64) }))), /해시/);
});

test('사전등록 블록: 이름으로 하나만 찾고, 자료형과 달력에 없는 값을 거절한다', () => {
  const 글 = 틀.사전등록글(틀.값());
  assert.equal(셈.사전등록풀기(`\uFEFF${글.replace(/\n/g, '\r\n')}\n## 덧붙임\n\n- 2027-01-02: 설명\n`).칸.length, 40);
  assert.throws(() => 셈.사전등록풀기(글 + 글), /2개/);
  assert.throws(() => 셈.사전등록풀기('본문만'), /0개/);
  assert.throws(() => 셈.사전등록풀기(틀.사전등록글('{')), /JSON/);
  const 바꿈 = (i, v) => ({ 칸: 칸들.map((k, n) => (n === i ? v : k)) });
  for (const 덧 of [{ D: ['2026-12-15'] }, { D: 20261215 }, { D: '2026-12-18' }, { D: '2027-02-30' }, { D: '2026-12-20' }, { 씨앗: '20261213' }, { 칸: 칸들.slice(1) }, 바꿈(0, [칸들[0]]), 바꿈(0, '2026-12-27(월) 21:00'), 바꿈(0, '2026-12-27 21:00'), 바꿈(1, 칸들[0]), 바꿈(39, '2027-02-30(화) 21:00'), { 제외: '없음' }, { 제외: [1] }, { 차례해시: [셈.차례해시()] }]) {
    assert.throws(() => 셈.사전등록풀기(틀.사전등록글(틀.값(덧))), 셈.꼴오류, JSON.stringify(덧).slice(0, 60));
  }
});

test('한국어 말 뽑기: 닫힌 허용 문법 하나(「한국어」 = 뜻)만 받고, 넷 가운데 하나라도 어기면 거절한다', () => {
  const 말 = (s) => 셈.한국어말(s).말;
  assert.deepEqual(말('「가요」 = 뜻'.normalize('NFD')), ['가요'.normalize('NFD')], '자모로 풀어 저장된 한글도 한글이다');
  // 개편 뒤 실제 칸 꼴(뜻 안의 가운뎃점 · 한글 괄호 설명)
  assert.deepEqual(말('「잠시만요!」 = Зам тавьж өгөөрэй! (지하철 · 버스에서 내릴 때 비켜 달라는 말)'), ['잠시만요!']);
  assert.deepEqual(말('「어디가 아프세요?」 = Хаана өвдөж байна вэ? (병원 · 약국)'), ['어디가 아프세요?']);
  assert.deepEqual(말('「한 입만」 = Ганц амсъя (친구끼리 · 반말)'), ['한 입만']);
  assert.deepEqual(말('  「집에 가고 싶어」  '), ['집에 가고 싶어'], '앞뒤 공백은 뺀다');
  assert.deepEqual(말('「가요」 · 「나요」 = 뜻'), ['가요', '나요']);
  assert.deepEqual(말('「가요」 = 뜻 · 「나요」 = 뜻'), ['가요', '나요']);
  assert.deepEqual(말('「가요」·「나요」'), ['가요', '나요'], '가운뎃점 앞뒤 공백 없음');
  assert.deepEqual(말('「😀안녕|/」 = 👋 · 「감사」 = Баярлалаа 🙏'), ['😀안녕|/', '감사'], '이모지와 구분자가 섞인 말');
  assert.deepEqual(말(`「${'가'.repeat(500)}」 = ${'x'.repeat(2000)}`), ['가'.repeat(500)], '아주 긴 값');
  for (const s of ['감사합니다 = Баярлалаа', '고맙습니다! / 「감사합니다」 = Баярлалаа', '「안녕하세요」 · 감사합니다 = 뜻', '「감사합니다」 = 뜻이고 「고맙습니다」도 된다',
    '「Сайн уу」 = 뜻', '「」', '「 」 = 뜻', '「가「나」」', '「가」」 = 뜻', '「가 = 뜻', '「가」 =', '「가」 = ', '「가」 · · 「나」', '「가」 = 뜻 「나」', '「가」 · 「나」 ·', '일 이 삼 … 십 = 1~10(…)',
    '', ' ', null, undefined, '「가」 (설명) = 뜻', '「가」 = 「나」', '설명뿐이다']) {
    assert.equal(말(s), undefined, String(s)); assert.match(셈.한국어말(s).까닭, /`「한국어」 = 뜻` 꼴로 적어 달라/, String(s));
  }
  assert.ok(셈.같은말(['어디가 아프세요?', '약 주세요'], ['약  주세요.', '어디가아프세요', '약주세요']), '순서 · 겹침 · 띄어쓰기 · 문장부호는 보지 않는다');
  assert.ok(!셈.같은말(['약 주세요'], ['약 주세요', '어디요']));
});

test('판 줄 넣기: BOM과 섞인 줄끝을 지키고, 이야기 관문과 기획 점검의 표 읽기가 그대로다', (t) => {
  const root = 틀.임시(t);
  const 관문 = require('../tools/lib/LAB이야기관문.js');
  for (const 글 of [틀.기획글(), `\uFEFF${틀.기획글().replace(/\n/g, '\r\n')}`, 틀.기획글().replace('묻는다 |\n', '묻는다 |\r\n'), `\uFEFF# 첫 줄이 제목\r\n본문\n`]) {
    const 새 = 셈.판줄넣기(글, '가');
    assert.equal(새.replace(/- 첫줄시험: 가\r?\n/, ''), 글);
    const m = /# [^\r\n]*(\r?\n)- 첫줄시험: 가(\r?\n)/.exec(새);
    assert.equal(m[2], m[1], '제목 줄의 줄끝을 따른다');
    const 편 = (s) => { const r = 관문.기획읽기(s.replace(/^\uFEFF/, '')); return { 위: [...r.위], 칸표: r.칸표 }; };
    assert.deepEqual(편(새), 편(글));
    const 점검읽기 = (s) => 점검.기획읽기(편만들기(root, 'LAB_표_mn_20261221', { 글: s }));
    const 본것 = (v) => JSON.stringify(v, (k, x) => (k === '기획지문' ? undefined : typeof x === 'string' ? x.replace(/- 첫줄시험: 가\r?\n/, '') : x instanceof Map ? [...x] : x));
    // 칸표가 없는 글은 기획 점검이 판 줄과 상관없이 거절한다. 나머지는 실제로 읽혀야 한다
    if (!글.includes('## 칸표')) { assert.throws(() => 점검읽기(글)); assert.throws(() => 점검읽기(새)); } else assert.equal(본것(점검읽기(새)), 본것(점검읽기(글)));
  }
  assert.equal(셈.판줄넣기('앞\n# 끝', '나'), '앞\n# 끝\n- 첫줄시험: 나\n');
  assert.equal(셈.판줄넣기('제목 없음\n', '나'), null);
});

test('배정: 한 줄을 올리고 판 줄을 쓰며, 다시 부르면 같은 판이고 줄이 늘지 않고, 지워진 판 줄만 되살아난다', (t) => {
  const r = 틀.저장소(t);
  const 편 = 'LAB_병원_mn_20261221';
  const dir = 편만들기(r.a, 편, { 글: `\uFEFF${틀.기획글().replace(/\n/g, '\r\n')}` });
  const 전 = 읽기(path.join(dir, '기획.md'));
  // 상대 경로와 끝 빗금도 같은 편이다
  const 첫 = 시험.배정(`${path.relative(process.cwd(), dir)}${path.sep}`, 끼움);
  assert.deepEqual([첫.판, 첫.칸, 첫.새로], [판of(칸들[0]), 칸들[0], true]);
  const 줄들 = 틀.원격글(r, 경로.원장).trimEnd().split('\n');
  assert.equal(줄들.length, 1);
  assert.deepEqual(JSON.parse(줄들[0]), { 종류: '배정', 칸: 칸들[0], 판: 첫.판, 편, 때: '2026-12-16T10:00:00+09:00', 말: 틀.말 });
  const 후 = 읽기(path.join(dir, '기획.md'));
  assert.equal(후, 전.replace('# 병원에서 듣는 말\r\n', `# 병원에서 듣는 말\r\n- 첫줄시험: ${첫.판}\r\n`));
  assert.ok(!fs.existsSync(path.join(dir, '첫줄시험.json')));
  for (const 인자 of [dir, path.join(path.dirname(dir), 편.replace('LAB_', 'lab_'))]) {
    const 다시 = 시험.배정(인자, 안부름);  // 대소문자를 다르게 적어도 디스크의 폴더 이름으로 찾는다
    assert.deepEqual([다시.판, 다시.새로, 다시.되살림], [첫.판, false, false]);
  }
  assert.equal(읽기(path.join(dir, '기획.md')), 후);
  fs.writeFileSync(path.join(dir, '기획.md'), 전);
  assert.equal(시험.배정(dir, 안부름).되살림, true);
  assert.equal(읽기(path.join(dir, '기획.md')), 후);
  assert.equal(읽기(원장자리(r.a)), 틀.원격글(r, 경로.원장));

  // 폴더를 지우고 같은 슬롯에 새 폴더를 만들거나 이름을 바꿔도 그 칸의 판은 다시 나오지 않는다
  fs.renameSync(dir, path.join(path.dirname(dir), 'LAB_병원새이름_mn_20261221'));
  const 새 = 편만들기(r.a, 'LAB_다른소재_mn_20261222');
  for (const d of [path.join(path.dirname(dir), 'LAB_병원새이름_mn_20261221'), 새]) assert.throws(() => 시험.배정(d, 안부름), /이미 받았다/);

  // 낡지 않은 다른 사본이 잇달아 받으면 4단계에서 거절된다
  const b = 틀.사본(r);
  const 뒤 = 편만들기(b, 'LAB_뒤사본_mn_20261221');
  assert.throws(() => 시험.배정(뒤, 안부름), new RegExp(`${편}이 이미 받았다`));
  assert.deepEqual(셈.판줄들(읽기(path.join(뒤, '기획.md'))), []);
});

test('배정: 올리기 사이에 다른 사본의 같은 칸 줄이 먼저 올라가면 두 줄이 남고 뒤 사본은 판을 받지 못한다', (t) => {
  const r = 틀.저장소(t);
  const b = 틀.사본(r);
  const 먼저 = 편만들기(r.a, 'LAB_먼저_mn_20261221'); const 뒤 = 편만들기(b, 'LAB_뒤_mn_20261221');
  assert.throws(() => 시험.배정(뒤, { 지금, 올리기: (...a) => { 시험.배정(먼저, 끼움); return 틀.끼운올리기(...a); } }), (e) => /LAB_먼저_mn_20261221이 먼저 받았다.*시험 밖 편/.test(e.message));
  const o = 셈.원장풀기(틀.원격글(r, 경로.원장), 값);
  assert.deepEqual(o.줄들.map((z) => z.편), ['LAB_먼저_mn_20261221', 'LAB_뒤_mn_20261221']);
  assert.equal(o.뒤줄.length, 1);
  assert.equal(셈.판줄들(읽기(path.join(뒤, '기획.md'))).length, 0);
  assert.equal(셈.판줄들(읽기(path.join(먼저, '기획.md'))).length, 1);
});

test('배정: 진짜 바로올리기로 두 사본이 같은 바탕에서 덧붙여도 두 줄이 다 올라가고 위쪽 줄의 편만 판을 받는다', (t) => {
  const 판 = 바로판.새판(t, { 파일: { [경로.사전등록]: 틀.사전등록글(틀.값()), [경로.원장]: '', [경로.게시성과]: '' } });
  const a = 판.공용.폴더; const b = path.join(판.뿌리, 'b');
  바로판.깃(판.뿌리)('clone', '-q', '-c', 'core.autocrlf=false', 판.원격, b);
  const 먼저 = 편만들기(a, 'LAB_먼저_mn_20261221'); const 뒤 = 편만들기(b, 'LAB_뒤_mn_20261221');
  let 안 = null;
  assert.throws(() => 시험.배정(뒤, { 지금, 올리기: (...x) => { 안 = 시험.배정(먼저, { 지금 }); return 시험.바로올리기(...x); } }), /먼저 받았다/);
  assert.equal(안.판, 판of(칸들[0]));
  assert.deepEqual(셈.원장풀기(판.원격파일(경로.원장), 값).줄들.map((z) => z.편), ['LAB_먼저_mn_20261221', 'LAB_뒤_mn_20261221']);
  assert.equal(셈.판줄들(읽기(path.join(뒤, '기획.md'))).length, 0);
  assert.deepEqual(셈.판줄들(읽기(path.join(먼저, '기획.md'))), [안.판]);
  assert.equal(읽기(원장자리(b)), 판.원격파일(경로.원장), '뒤 사본도 올린 원장을 따라간다');
});
test('배정: 진짜 바로올리기가 막히면 원장은 origin 값이고 로컬 커밋도 판 줄도 남지 않는다', (t) => {
  const 판 = 바로판.새판(t, { 파일: { [경로.사전등록]: 틀.사전등록글(틀.값()), [경로.원장]: '', [경로.게시성과]: '' } });
  const b = 판.공용.폴더;
  fs.writeFileSync(path.join(판.원격, 'hooks', 'pre-receive'), '#!/bin/sh\ntouch 막은적\nexit 1\n', { mode: 0o755 });
  const 막힘 = 편만들기(b, 'LAB_막힘_mn_20261221', { 슬롯: 칸들[1] });
  const 머리 = 바로판.깃(b)('rev-parse', 'HEAD'); const 색인 = () => 바로판.깃(b)('ls-files', '-s', '--', 경로.원장); const 전색인 = 색인();
  assert.ok(전색인);
  assert.throws(() => 시험.배정(막힘, { 지금 }), /올리지 못해/);
  assert.ok(fs.existsSync(path.join(판.원격, '막은적')), 'push가 원격의 훅까지 가서 거절됐다');
  assert.equal(색인(), 전색인, '덧붙인 줄이 색인에도 남지 않는다');
  assert.equal(읽기(원장자리(b)), 판.원격파일(경로.원장));
  assert.equal(바로판.깃(b)('rev-parse', 'HEAD'), 머리);
  assert.equal(셈.판줄들(읽기(path.join(막힘, '기획.md'))).length, 0);
});

// ── 2. 거절과 P1 자리 ──────────────────────────────────────
test('배정 거절: 볼 편 · 슬롯 · 제목 · 남는 것이 맞지 않으면 원장과 기획.md를 건드리지 않는다', (t) => {
  const r = 틀.저장소(t, { 원장: [줄.빈칸(칸들[2]), 줄.배정(칸들[3], 'LAB_빠진편_mn_20261221'), 줄.빠짐('LAB_빠진편_mn_20261221')] });
  const 경우 = [
    ['LAB_칸밖_mn_20261221', { 슬롯: '2026-12-26(토) 21:00' }, /시험 칸이 아니다/],
    ['LAB_꼬리_mn_20261221', { 슬롯: `${칸들[0]} KST` }, /그날 등록된 시험 칸과 다르다/],
    ['LAB_못읽음_mn_20261221', { 첫줄: '기획 · 슬롯 미정' }, /슬롯을 읽지 못했다/],
    ['LAB_옛날짜_mn_20261219', {}, /D\(2026-12-19\)보다 뒤가 아니다/],
    ['LAB_옛편_mn_20261223', {}, /제외 목록/],
    ['LAB_참여그래픽_가_mn_20261221', { prep: {} }, /이야기 편이 아니다/],
    ['LAB_제목없음_mn_20261221', { 제목: '' }, /제목 줄이 비었다/],
    ['LAB_말없음_mn_20261221', { 남는것: '설명뿐' }, /`「한국어」 = 뜻` 꼴로 적어 달라/],
    ['LAB_층노래_mn_20261221', { 남는것: '일 이 삼 … 십 = 1~10(…)' }, /`「한국어」 = 뜻` 꼴로 적어 달라/],
    ['LAB_앞글_mn_20261221', { 남는것: '고맙습니다! / 「감사합니다」 = Баярлалаа' }, /`「한국어」 = 뜻` 꼴로 적어 달라/],
    ['LAB_섞음_mn_20261221', { 남는것: '「안녕하세요」 · 감사합니다 = x' }, /꼴로 적어 달라/],
    ['LAB_이음_mn_20261221', { 남는것: '가 = x, 나 = y' }, /꼴로 적어 달라/],
    ['LAB_빈칸자리_mn_20261221', { 슬롯: 칸들[2] }, /빈칸으로 적혔다/],
    ['LAB_빠진자리_mn_20261221', { 슬롯: 칸들[3] }, /이미 받았다/],
    ['LAB_빠진편_mn_20261221', {}, /빠짐으로 적힌/],
    ['LABX_mn_v2_mn_20261221', {}, /꼴이 맞지 않아/],
  ];
  for (const [편, o, 까닭] of 경우) {
    const dir = 편만들기(r.a, 편, o); const 전 = 읽기(path.join(dir, '기획.md'));
    assert.throws(() => 시험.배정(dir, 안부름), 까닭, 편);
    assert.equal(읽기(path.join(dir, '기획.md')), 전, 편);
  }
  // 판 없이 이미 나간 편은 작업 사본이나 origin 어느 쪽에 적혔든 받지 못한다
  const 나간 = 편만들기(r.a, 'LAB_나감_mn_20261221', { 게시결과: 게시() });
  assert.throws(() => 시험.배정(나간, 안부름), /작업 사본의 게시결과\.json에 인스타 판이 이미 게시됨.*빈칸/);
  const b = 틀.사본(r); 쓰기(b, `${경로.편뿌리}/LAB_나감_mn_20261221/게시/게시결과.json`, JSON.stringify(게시())); 틀.올림(b, '게시');
  fs.rmSync(path.join(나간, '게시', '게시결과.json'));
  assert.throws(() => 시험.배정(나간, 안부름), /origin\/master의 게시결과/);
  const 늦은 = 편만들기(r.a, 'LAB_늦음_mn_20261221');
  assert.throws(() => 시험.배정(늦은, { ...안부름, 지금: new Date('2027-01-24T21:00:00+09:00') }), /28일이 지나/);
  assert.equal(읽기(원장자리(r.a)), 틀.원격글(r, 경로.원장));
});

test('견주기: 사전등록이나 원장이 origin과 다르거나 없거나 추적하지 않거나, origin을 못 받으면 멈추고, CRLF로 꺼낸 같은 글은 받는다', (t) => {
  const r = 틀.저장소(t, { 원장: [줄.빈칸(칸들[5])] });
  const c = 틀.사본(r, 'c', { autocrlf: true });
  assert.match(읽기(원장자리(c)), /\r\n/);
  const dir = 편만들기(c, 'LAB_씨알_mn_20261221');
  // 올리기 실패: CRLF 사본의 원장은 덧붙이기 전 그대로다
  const 전 = 읽기(원장자리(c));
  assert.throws(() => 시험.배정(dir, { 지금, 올리기: () => ({ ok: false, 글: '[멈춤] 잠금이 있다' }) }), /되돌렸다[\s\S]*잠금이 있다/);
  assert.equal(읽기(원장자리(c)), 전);
  assert.deepEqual(셈.판줄들(읽기(path.join(dir, '기획.md'))), []);
  assert.equal(시험.배정(dir, 끼움).새로, true);

  const a = r.a; const 편 = 편만들기(a, 'LAB_견줌_mn_20261221', { 슬롯: 칸들[1] });
  assert.throws(() => 시험.배정(편, 안부름), /배정원장\.jsonl이 origin\/master와 다르다.*따라간다/, '남이 올린 줄을 못 받은 사본');
  틀.git(a, ['pull', '-q', 'origin', 'master']);
  fs.appendFileSync(path.join(a, 경로.사전등록), '덧\n');
  for (const f of [() => 시험.배정(편, 안부름), () => 시험.빠짐(a, 'LAB_씨알_mn_20261221', '까닭', 안부름), () => 시험.빈칸(a, 칸들[1], '까닭', 안부름)]) assert.throws(f, /사전등록\.md이 origin\/master와 다르다/);
  틀.git(a, ['checkout', '-q', '--', '.']);
  틀.git(a, ['rm', '-q', '--cached', 경로.원장]);
  assert.throws(() => 시험.배정(편, 안부름), /다르다/, '추적하지 않는 원장');
  틀.git(a, ['reset', '-q']);
  // origin/master에 원장이 없다
  틀.git(a, ['rm', '-q', 경로.원장]); 틀.git(a, ['commit', '-qm', '지움']); 틀.git(a, ['push', '-q', 'origin', 'HEAD:master']);
  쓰기(a, 경로.원장, '');
  assert.throws(() => 시험.배정(편, 안부름), /origin\/master에 없다/);
  fs.renameSync(r.bare, `${r.bare}.치움`);
  for (const f of [() => 시험.배정(편, 안부름), () => 시험.빠짐(a, 'LAB_씨알_mn_20261221', '까닭', 안부름), () => 시험.빈칸(a, 칸들[1], '까닭', 안부름), () => 시험.판정(a)]) assert.throws(f, /origin을 받지 못했다/);
});

test('올리기 뒤: 남의 줄이 올라온 채 실패하면 그 값으로 돌아가고, 올라갔는데 다시 받지 못하면 다시 부를 때 이어지며, 올라가지 않은 성공은 멈춘다', (t) => {
  const r = 틀.저장소(t); const b = 틀.사본(r);
  const dir = 편만들기(r.a, 'LAB_가편_mn_20261221'); const 기획 = path.join(dir, '기획.md');
  const 남 = () => { 쓰기(b, 경로.원장, `${줄.빈칸(칸들[7])}\n`); 틀.올림(b); return { ok: false, 글: '' }; };
  assert.throws(() => 시험.배정(dir, { 지금, 올리기: 남 }), /되돌렸다/);
  assert.equal(읽기(원장자리(r.a)), `${줄.빈칸(칸들[7])}\n`);
  assert.throws(() => 시험.배정(dir, { 지금, 올리기: () => ({ ok: true, 글: '[올릴 것 없음]' }) }), /이 줄이 없다/);
  assert.equal(읽기(원장자리(r.a)), `${줄.빈칸(칸들[7])}\n`);
  틀.git(r.a, ['checkout', '-q', '--', '.']); 틀.git(r.a, ['pull', '-q', 'origin', 'master']);
  const 치움 = `${r.bare}.치움`;
  assert.throws(() => 시험.배정(dir, { 지금, 올리기: (...x) => { const y = 틀.끼운올리기(...x); fs.renameSync(r.bare, 치움); return y; } }), /줄은 올라갔는데.*다시 부른다/);
  fs.renameSync(치움, r.bare);
  assert.deepEqual(셈.판줄들(읽기(기획)), []);
  const 다시 = 시험.배정(dir, 안부름);
  assert.deepEqual([다시.새로, 다시.되살림, 다시.판], [false, true, 판of(칸들[0])]);
});

test('원장의 꼴: 자료형 · 칸 · 판 · 달력이 틀린 줄이 하나라도 있으면 줄 번호를 알리며 멈춘다', (t) => {
  const 편 = 'LAB_가_mn_20261221'; const 맞음 = 줄.빈칸(칸들[9]);
  const 배 = (덧) => 줄.배정(칸들[0], 편, 덧);
  const 틀린 = [
    배({ 때: ['2026-12-16T10:00:00+09:00'] }), 배({ 때: 1797313747304 }), 배({ 때: '2026-12-16T01:00:00Z' }), 배({ 때: '2026-02-30T10:00:00+09:00' }), 배({ 때: '2026-12-16T24:00:00+09:00' }),
    배({ 칸: '2026-12-26(토) 21:00' }), 배({ 칸: [칸들[0]] }), 배({ 칸: `${칸들[0]} ` }), 배({ 판: 판of(칸들[0]) === '가' ? '나' : '가' }), 배({ 판: [판of(칸들[0])] }),
    배({ 편: '../LAB_가_mn_20261221' }), 배({ 편: 'LAB_가_mn_20261340' }), 배({ 편: [편] }), 배({ 편: 'LAB_가_MN_20261216' }), 배({ 말: '말' }), 배({ 말: [1] }), 배({ 종류: ['배정'] }), 배({ 종류: '취소' }),
    줄.빈칸([칸들[0]]), 줄.빠짐(편, { 까닭: ' ' }), 줄.빠짐(편, { 까닭: 5 }), 줄.빈칸(칸들[0], { 까닭: undefined }), 'null', '[]', '"글"', '{', '', ' ',
  ];
  for (const z of 틀린) assert.throws(() => 셈.원장풀기(`${맞음}\n${z}\n${맞음}\n`, 값), /2째 줄이 틀렸다/, z);
  assert.equal(셈.원장풀기(`\uFEFF${맞음}\r\n${배()}\r\n`, 값).줄들.length, 2, 'BOM과 CRLF는 정상이다');
  for (const x of ['', null, '\uFEFF']) assert.equal(셈.원장풀기(x, 값).줄들.length, 0);
  // 마지막 줄의 줄바꿈 하나 말고는 파일 끝의 빈 줄도 틀린 줄이다
  for (const [x, 번] of [[`${맞음}\n\n`, 2], [`${맞음}\r\n\r\n`, 2], [`${맞음}\n\n\n`, 2], ['\n', 1], ['\r\n', 1]]) { const 멈춤 = new RegExp(`${번}째 줄이 틀렸다: JSON이 아니다`); assert.throws(() => 셈.원장풀기(x, 값), 멈춤); }
  assert.throws(() => 셈.결과풀기(`${줄.결과('중간', '계속')}\n\n`), /결과 2째 줄이 틀렸다: JSON이 아니다/);
  // 정상으로 읽히는 파일 뒤에 덧붙인 것도 정상으로 읽힌다
  for (const [x, 있던] of [['', []], ['\uFEFF', []], [맞음, [맞음]], [`${맞음}\n`, [맞음]], [`\uFEFF${맞음}\r\n`, [맞음]]]) for (const eol of ['\n', '\r\n']) {
    const 새 = 시험.덧붙인글(x, 배(), eol); assert.ok(새.startsWith(x)); assert.deepEqual(셈.원장풀기(새, 값).줄들.map((z) => z.글), [...있던, 배()], JSON.stringify(x));
  }
  // 네 명령이 모두 멈춘다
  const r = 틀.저장소(t, { 원장: [맞음, 틀린[0]] });
  const dir = 편만들기(r.a, 'LAB_나_mn_20261221');
  for (const f of [() => 시험.배정(dir, 안부름), () => 시험.빠짐(r.a, 편, '까닭', 안부름), () => 시험.빈칸(r.a, 칸들[1], '까닭', 안부름), () => 시험.판정(r.a), () => 시험.묶음(r.a)]) assert.throws(f, /배정 원장 2째 줄이 틀렸다: 때가/);
});

test('주인과 빠짐: 칸마다 처음 줄, 편마다 한 배정, 주인 배정 뒤의 처음 빠짐만 센다', () => {
  const [가, 나] = ['LAB_가_mn_20261221', 'LAB_나_mn_20261221'];
  const o = 원장(줄.빠짐(가), 줄.배정(칸들[0], 가), 줄.배정(칸들[0], 나), 줄.배정(칸들[1], 가), 줄.빈칸(칸들[0]), 줄.빈칸(칸들[2]), 줄.배정(칸들[2], 나), 줄.빠짐(나), 줄.빠짐(가), 줄.빠짐(가));
  assert.equal(o.주인.get(칸들[0]).편, 가);
  assert.equal(o.주인.get(칸들[1]).종류, '빈칸', '한 편은 한 칸만 받고, 둘째 배정이 처음 줄인 칸은 닫힌다');
  {
    // 그 칸의 뒤 줄은 주인이 되지 못한다. 칸은 빈 칸으로 끝나고 먼저 받은 칸은 그대로다
    const x = 원장(줄.배정(칸들[0], 가), 줄.배정(칸들[1], 가), 줄.배정(칸들[1], 나));
    assert.deepEqual([...x.편주인.keys()], [가]); assert.equal(x.주인.get(칸들[0]).편, 가); assert.deepEqual(x.뒤줄.map((z) => z.번), [2, 3]);
    assert.deepEqual(시험.칸셈({ 값, 원장: x, 성과: [], 결과of: () => null, 지금ms: 셈.칸ms(칸들[0]) }).slice(0, 2).map((r) => [r.갈래, r.끝남]), [['기다림', false], ['빈 칸', true]]);
  }
  assert.equal(o.주인.get(칸들[2]).종류, '빈칸');
  assert.deepEqual([...o.편주인.keys()], [가]);
  assert.equal(o.빠짐.get(가).번, 9, '배정 앞의 빠짐은 세지 않는다');
  assert.deepEqual(o.뒤줄.map((z) => z.번), [1, 3, 4, 5, 7, 8, 10]);
});

test('빠짐과 빈칸: 낡은 사본에서도 남이 올린 게시 결과를 보고 거절하고, 폴더 없이 이름으로 적으며, 주인 있는 칸은 닫지 않는다', (t) => {
  const [가, 나, 다] = ['LAB_가_mn_20261221', 'LAB_나_mn_20261221', 'LAB_다_mn_20261221'];
  const r = 틀.저장소(t, { 원장: [줄.배정(칸들[0], 가), 줄.배정(칸들[1], 나), 줄.배정(칸들[2], 다)], 채우기: (a) => { for (const x of [가, 다]) 편만들기(a, x); } });
  const b = 틀.사본(r);
  쓰기(b, `${경로.편뿌리}/${가}/게시/게시결과.json`, JSON.stringify(게시())); 틀.올림(b, '게시');
  assert.throws(() => 시험.빠짐(r.a, 가, '소재를 바꿨다', 안부름), /origin\/master의 게시결과\.json에 인스타 판이 게시됨/);
  쓰기(r.a, `${경로.편뿌리}/${다}/게시/게시결과.json`, JSON.stringify(게시()));
  assert.throws(() => 시험.빠짐(r.a, 다, '소재를 바꿨다', 안부름), /작업 사본의 게시결과/);
  쓰기(r.a, `${경로.편뿌리}/${다}/게시/게시결과.json`, '{');
  assert.throws(() => 시험.빠짐(r.a, 다, '소재를 바꿨다', 안부름), /나갔는지 모른다/);
  assert.throws(() => 시험.빠짐(r.a, 'LAB_없는편_mn_20261221', '까닭', 안부름), /시험 편이 아니다/);
  for (const x of [undefined, '', '  ']) assert.throws(() => 시험.빠짐(r.a, 나, x, 안부름), /까닭/);
  const 전 = 읽기(원장자리(r.a));
  assert.throws(() => 시험.빠짐(r.a, 나, '버렸다', { 지금, 올리기: () => ({ ok: false, 글: '' }) }), /되돌렸다/);
  assert.equal(읽기(원장자리(r.a)), 전);
  assert.equal(시험.빠짐(r.a, 나, '편을 버렸다', 끼움).칸, 칸들[1], '폴더가 없어도 이름으로');
  assert.equal(시험.빠짐(r.a, 나, '편을 버렸다', 안부름).이미, true);
  assert.throws(() => 시험.빈칸(r.a, 칸들[1], '시간표', 안부름), /나_mn_20261221이 이미 받았다/);
  assert.throws(() => 시험.빈칸(r.a, '2026-12-26(토) 21:00', '시간표', 안부름), /시험 칸이 아니다/);
  assert.equal(시험.빈칸(r.a, 칸들[4], '시간표가 바뀌었다', 끼움).칸, 칸들[4]);
  assert.throws(() => 시험.빈칸(r.a, 칸들[4], '시간표', 안부름), /이미 빈칸으로/);
  // 올리는 사이 다른 사본이 그 칸을 받았다
  틀.git(b, ['pull', '-q', 'origin', 'master']);
  const 먼저 = 편만들기(b, 'LAB_먼저_mn_20261221', { 슬롯: 칸들[6] });
  assert.throws(() => 시험.빈칸(r.a, 칸들[6], '시간표', { 지금, 올리기: (...x) => { 시험.배정(먼저, 끼움); return 틀.끼운올리기(...x); } }), /LAB_먼저_mn_20261221이 이미 받았다/);
});

test('같은 순간: 같은 이름의 편이 다른 칸이나 다른 말로 먼저 올라가면 판을 주지 않고, 빠짐을 적는 사이 올라온 게시 결과는 알린다', (t) => {
  for (const 다른 of [{ 슬롯: 칸들[1] }, { 남는것: '「다른 말」' }]) {
    const r = 틀.저장소(t); const b = 틀.사본(r); const 이름 = 'LAB_같은_mn_20261221';
    const 내 = 편만들기(r.a, 이름); const 남 = 편만들기(b, 이름, 다른);
    assert.throws(() => 시험.배정(내, { 지금, 올리기: (...x) => { 시험.배정(남, 끼움); return 틀.끼운올리기(...x); } }), /같은 이름의 편으로 칸 .*먼저 받았다/);
    assert.deepEqual(셈.판줄들(읽기(path.join(내, '기획.md'))), []);
  }
  // 한계 ①: 판을 받는 사이에 게시 결과가 먼저 올라와도 배정 줄은 주인으로 남고 시험 편이다. 사후 빠짐 줄을 덧붙이지 않고 알리기만 한다
  {
    const r = 틀.저장소(t); const b = 틀.사본(r); const 이름 = 'LAB_사이_mn_20261221'; const dir = 편만들기(r.a, 이름); let 번 = 0;
    const x = 시험.배정(dir, { 지금, 올리기: (...y) => { if (!번++) { 쓰기(b, `${경로.편뿌리}/${이름}/게시/게시결과.json`, JSON.stringify(게시())); 틀.올림(b, '게시'); } return 틀.끼운올리기(...y); } });
    assert.equal(x.그사이나감, true); assert.equal(x.새로, true);
    const o = 셈.원장풀기(틀.원격글(r, 경로.원장), 값);
    assert.equal(o.빠짐.has(이름), false); assert.equal(o.줄들 ? o.줄들.length : 틀.원격글(r, 경로.원장).trim().split('\n').length, 1, '원장에는 배정 한 줄뿐');
    assert.deepEqual(셈.판줄들(읽기(path.join(dir, '기획.md'))), [x.판]);
    // 같은 편으로 다시 불러도 줄이 늘지 않는다
    const 다시 = 시험.배정(dir, { 지금, 올리기: () => { throw new Error('부르면 안 된다'); } });
    assert.deepEqual([다시.새로, 다시.판], [false, x.판]);
    assert.equal(틀.원격글(r, 경로.원장).trim().split('\n').length, 1);
  }
  const 편 = 'LAB_가_mn_20261221'; const r = 틀.저장소(t, { 원장: [줄.배정(칸들[0], 편)] }); const b = 틀.사본(r);
  const x = 시험.빠짐(r.a, 편, '버렸다', { 지금, 올리기: (...y) => { 쓰기(b, `${경로.편뿌리}/${편}/게시/게시결과.json`, JSON.stringify(게시())); 틀.올림(b, '게시'); return 틀.끼운올리기(...y); } });
  assert.equal(x.그사이나감, true);
  const o = 셈.원장풀기(틀.원격글(r, 경로.원장), 값);
  assert.deepEqual([o.줄들.length, o.빠짐.has(편), o.편주인.get(편).칸, o.뒤줄.length], [2, true, 칸들[0], 0], '빠짐은 한 번 세어지고 받은 칸은 그대로다');
});

// ── 4. 판정 ────────────────────────────────────────────────
const ID = (n) => `Dg${String(n).padStart(3, '0')}U9hcf0`.slice(0, 11);
const 셈칸 = (o, 성과줄들, 결과들, 때 = '2027-01-10T00:00:00+09:00') => 시험.칸셈({ 값, 원장: o, 성과: 시험.성과풀기(틀.이음(성과줄들)), 결과of: (편) => 결과들[편] || null, 지금ms: Date.parse(때) });

test('잇기: 주소 세 꼴과 게시물 ID로만 잇고, 시각으로는 잇지 않는다(한계 ③)', () => {
  const id = ID(1);
  const 하나 = 시험.성과풀기(틀.이음([성과줄({ id })]));
  const 본 = (판, s = 하나) => [...시험.잇기(게시(판), s).id들];
  for (const 주소 of [`https://www.instagram.com/synk.mn/reel/${id}/`, `https://www.instagram.com/reel/${id}/`, `https://www.instagram.com/p/${id}/`, `https://instagram.com/p/${id}`, `https://www.instagram.com/reel/${id}/?igsh=x`]) assert.deepEqual(본({ 주소 }), [id], 주소);
  assert.deepEqual(본({ 게시물ID: id }), [id]);
  // 게시결과.json에는 /p/, 게시 성과 원장에는 /reel/로 적힌 같은 게시물
  assert.deepEqual(본({ 주소: `https://www.instagram.com/p/${id}/` }, 시험.성과풀기(틀.이음([성과줄({ id })]))), [id]);
  const p줄 = 성과줄({ id }).replace(`/reel/${id}/`, `/p/${id}/`).replace(`instagram:${id}`, 'instagram:1784000000000009');
  assert.deepEqual(본({ 주소: `https://www.instagram.com/reel/${id}/` }, 시험.성과풀기(p줄)), [id], '원장 쪽이 /p/');
  // 계정 주소뿐이거나 세 꼴이 아닌 주소는 없는 것으로 본다
  for (const 주소 of ['https://www.instagram.com/synk.mn/', `https://www.instagram.com/stories/synk.mn/${id}/`, `https://www.instagram.com/synk.mn/tv/${id}/`, `reel/${id}`, '', ['x']]) {
    const r = 시험.잇기(게시({ 주소 }), 하나);
    assert.deepEqual([r.id들.size, r.못이음, r.주소없음], [0, true, true], String(주소));
  }
  for (const u of ['https://www.instagram.com/synk.mn/', 'https://www.instagram.com/synk.mn/p/ABC/', 'https://www.instagram.com/stories/synk.mn/ABC/', 'https://www.instagram.com/tv/ABC/']) assert.equal(시험.주소ID(u), null, u);
  for (const u of ['https://www.instagram.com/synk.mn/reel/ABC/', 'https://www.instagram.com/reel/ABC', 'https://www.instagram.com/p/ABC/?x=1']) assert.equal(시험.주소ID(u), 'ABC', u);
  // 주소와 ID가 없는 게시됨 편은 게시 시각이 꼭 맞는 줄이 하나뿐이어도 잇지 않는다
  for (const 시각 of ['2026-12-27T21:00:30+09:00', '2026-12-27T21:00:00+09:00']) assert.deepEqual(본({ 시각 }), [], 시각);
  // 적힌 ID의 줄이 원장에 없으면 못 이음(주소는 있음)
  const 없는 = 시험.잇기(게시({ 게시물ID: ID(7) }), 하나);
  assert.deepEqual([없는.id들.size, 없는.못이음, 없는.주소없음], [0, true, false]);
  // 게시됨이 아닌 판은 원장에 있는 ID가 적혀 있어도 잇지 않고 나간 것으로도 보지 않는다
  for (const 상태 of ['실패', '예약됨', '지움', undefined]) {
    const r = 시험.잇기(게시({ 상태, 게시물ID: id, 주소: `https://www.instagram.com/reel/${id}/` }), 하나);
    assert.deepEqual([r.id들.size, r.나감, r.못이음], [0, false, false], String(상태));
  }
  // 실패한 판이 앞에 있든 뒤에 있든 게시됨인 판의 ID만 쓴다
  const 실패 = { 계정: 'lab-instagram', 상태: '실패', 게시물ID: id }; const 된 = 게시({ 게시물ID: ID(2) }).판[0];
  for (const 판 of [[실패, 된], [된, 실패]]) assert.deepEqual([...시험.잇기({ 판 }, 시험.성과풀기(틀.이음([성과줄({ id }), 성과줄({ id: ID(2) })]))).id들], [ID(2)]);
  assert.equal(시험.성과풀기(틀.이음([성과줄({ id }).replace('"lab-instagram"', '"x"').replace('@synk.mn', '@synk.kr')])).length, 0, '다른 계정은 보지 않는다');
});

test('잇기: 주소와 게시물 ID가 다른 줄, 같은 게시물을 두 편이 쥔 때, 주소와 ID가 없는 편, 읽지 못하는 줄', () => {
  const 편 = (n) => `LAB_편${n}_mn_20261221`;
  // 성과 줄의 post는 숫자 ID이고 주소에만 짧은 ID가 있다. 주소 없이 숫자 ID만 적힌 줄도 같은 게시물이다
  const 숫자줄 = 성과줄({ id: ID(1) }).replace(`instagram:${ID(1)}`, 'instagram:1784000000000001');
  const 주소없음 = 성과줄({ id: ID(1), saves: 77, observedAt: '2027-01-05T00:00:00Z' }).replace(`instagram:${ID(1)}`, 'instagram:1784000000000001').replace(/"url":"[^"]*"/, '"url":""');
  for (const z of [[숫자줄, 주소없음], [주소없음, 숫자줄]]) {
    const s = 시험.성과풀기(틀.이음(z));
    for (const p of [{ 주소: `https://www.instagram.com/synk.mn/reel/${ID(1)}/` }, { 게시물ID: '1784000000000001' }]) assert.deepEqual([...시험.잇기(게시({ 시각: '2026-12-29T21:00:00+09:00', ...p }), s).id들], [ID(1)]);
    assert.deepEqual(new Set(s.map((x) => x.id)).size, 1);
    assert.deepEqual(s.map((x) => x.metrics.saves).sort((x, y) => x - y), [10, 77], '주소 없는 줄을 버리지 않는다');
  }
  // 원장에는 두 ID가 한 줄에 함께 적힌 적이 없고 게시결과.json에만 함께 있다: 숫자 ID 줄에는 72시간 관측뿐이고 7일 관측은 주소 ID 줄에 있다
  {
    const 숫자만 = 성과줄({ id: 'x', point: '72h', metrics: { averageWatchSeconds: 9.5 } }).replace('instagram:x', 'instagram:1784000000000003').replace(/"url":"[^"]*"/, '"url":""');
    const 값들 = [성과줄({ id: ID(3), saves: 30 }), 숫자만]; const 게 = 게시({ 게시물ID: '1784000000000003', 주소: `https://www.instagram.com/reel/${ID(3)}/` });
    const o = 원장(줄.배정(칸들[0], 편(0)), 줄.배정(칸들[1], 편(1)));
    for (const z of [값들, [...값들].reverse()]) {
      assert.deepEqual(new Set(시험.성과풀기(틀.이음(z)).map((x) => x.id)).size, 2);
      const 칸 = 셈칸(o, z, { [편(0)]: 게 }, '2027-01-10T00:00:00+09:00')[0];
      assert.deepEqual([칸.갈래, 칸.값], ['분석', Math.log(30.5 / 1000)]);
      // 다른 편이 그 게시물의 다른 ID를 쥐어도 같은 게시물을 두 편이 쥔 것이다
      assert.equal(칸.보조['72시간 평균 시청 초'], 9.5, '숫자 ID 줄에만 있는 72시간 관측도 쓴다');
      for (const id of [ID(3), '1784000000000003']) assert.deepEqual(셈칸(o, z, { [편(0)]: 게, [편(1)]: 게시({ 게시물ID: id }) }, '2027-02-10T00:00:00+09:00').slice(0, 2).map((x) => x.갈래), ['못 이음', '못 이음'], id);
    }
  }
  // 게시물 하나는 한 편에만 잇는다: 두 편이 같은 게시물을 쥐면 ID끼리든 주소와 ID든 모두 못 이음이다
  const o = 원장(줄.배정(칸들[0], 편(0)), 줄.배정(칸들[1], 편(1)));
  const 늦게 = '2027-02-10T00:00:00+09:00';
  const ID편 = 게시({ 게시물ID: ID(0) }); const 주소편 = 게시({ 주소: `https://www.instagram.com/p/${ID(0)}/` });
  for (const [a, b] of [[ID편, ID편], [ID편, 주소편], [주소편, 주소편]]) assert.deepEqual(셈칸(o, [성과줄({ id: ID(0) })], { [편(0)]: a, [편(1)]: b }, 늦게).slice(0, 2).map((x) => x.갈래), ['못 이음', '못 이음']);
  // 주소와 ID가 없는 편은 게시 시각이 가까워도 잇지 않고, 그 게시물을 쥔 다른 편의 이음도 막지 않는다
  const 시각만 = 게시({ 시각: '2026-12-27T21:30:00+09:00' });
  assert.deepEqual(셈칸(o, [성과줄({ id: ID(0) })], { [편(0)]: ID편, [편(1)]: 시각만 }, 늦게).slice(0, 2).map((x) => x.갈래), ['분석', '못 이음']);
  assert.deepEqual(셈칸(o, [성과줄({ id: ID(0) })], { [편(0)]: 게시(), [편(1)]: 시각만 }, 늦게).slice(0, 2).map((x) => x.갈래), ['못 이음', '못 이음']);
  assert.throws(() => 시험.성과풀기(`${성과줄({ id: ID(0) })}\n{"platform":"instagram"\n`), /게시 성과 원장 2째 줄/);
});

// ── 게시 성과 원장 펼쳐 읽기(장 「재는 법」, 기록 12-19 04:50 ②) ──
const crypto_ = require('node:crypto');
const 조각해시 = (글) => crypto_.createHash('sha256').update(글).digest('hex');
const 참조줄 = (h, count, from, to) => JSON.stringify({ kind: 'synk-perf-part/v1', sha256: h, count, from, to });
test('펼쳐 읽기: 참조 줄 자리에 조각의 범위를 펴고, 조각이 없거나 해시 · 줄 수 · 범위가 맞지 않으면 멈춘다', () => {
  const 줄들 = [0, 1, 2, 3].map((n) => 성과줄({ id: ID(n) }));
  const 조각 = 틀.이음(줄들); const h = 조각해시(조각);
  const 읽기_ = (m) => (k) => m[k] ?? null;
  const 펼 = (본, m = { [h]: 조각 }) => 시험.성과펼치기(본, 읽기_(m));
  const 뒤 = 성과줄({ id: ID(9) });
  assert.equal(펼(틀.이음([참조줄(h, 4, 0, 4), 뒤])), 틀.이음([...줄들, 뒤]));
  assert.equal(펼(틀.이음([참조줄(h, 4, 0, 2), 뒤, 참조줄(h, 4, 2, 4)])), 틀.이음([줄들[0], 줄들[1], 뒤, 줄들[2], 줄들[3]]), '같은 조각을 나눠 편다');
  assert.equal(펼(`﻿${틀.이음([참조줄(h, 4, 0, 4)]).replace(/\n/g, '\r\n')}`, { [h]: Buffer.from(조각) }), 조각, 'BOM · CRLF · Buffer');
  assert.equal(펼(''), ''); assert.equal(펼(null), '');
  const 멈춤 = [
    [틀.이음([참조줄(h, 4, 0, 4)]), {}, /보관 조각 .*이 없다/],
    [틀.이음([참조줄(h, 4, 0, 4)]), { [h]: `${조각} ` }, /sha256이 참조와 다르다/],
    [틀.이음([참조줄(h, 4, 0, 4)]), { [h]: Buffer.from(조각.replace(/\n/g, '\r\n')) }, /sha256이 참조와 다르다/],
    [틀.이음([참조줄(h, 5, 0, 4)]), undefined, /줄 수 4가 참조의 count 5와 다르다/],
    [틀.이음([참조줄(h, 4, 0, 3)]), undefined, /조각 누락/],
    [틀.이음([참조줄(h, 4, 0, 2), 참조줄(h, 4, 3, 4)]), undefined, /이어지지 않는다/],
    [틀.이음([참조줄(h, 4, 0, 3), 참조줄(h, 4, 2, 4)]), undefined, /이어지지 않는다/],
    [틀.이음([참조줄(h, 4, 2, 4), 참조줄(h, 4, 0, 2)]), undefined, /이어지지 않는다/],
    [틀.이음([참조줄(h, 4, 0, 4), 참조줄(h, 4, 0, 4)]), undefined, /이어지지 않는다/],
    [틀.이음([참조줄(h, 4, 2, 2)]), undefined, /참조 줄의 꼴이 틀렸다/],
    ...[{ kind: ['synk-perf-part/v1'] }, { kind: undefined }, { kind: '판정' }, { sha256: [h] }].map((덧) => [틀.이음([JSON.stringify({ ...JSON.parse(참조줄(h, 4, 0, 4)), ...덧 })]), undefined, /참조 줄의 꼴이 틀렸다/]),
    [틀.이음([참조줄(h, 4, -1, 4)]), undefined, /참조 줄의 꼴이 틀렸다/],
    [틀.이음([참조줄(h, 4, 0, 5)]), undefined, /참조 줄의 꼴이 틀렸다/],
    [틀.이음([참조줄(h, '4', 0, 4)]), undefined, /참조 줄의 꼴이 틀렸다/],
    [틀.이음([참조줄('ab', 4, 0, 4)]), undefined, /참조 줄의 꼴이 틀렸다/],
    [틀.이음([JSON.stringify({ kind: 'synk-perf-part/v2', sha256: h, count: 4, from: 0, to: 4 })]), undefined, /참조 줄의 꼴이 틀렸다/],
    ['{"kind":"synk-perf-part/v1",\n', undefined, /참조 줄이 JSON이 아니다/],
  ];
  for (const [본, m, 식] of 멈춤) assert.throws(() => 펼(본, m), 식, 본.slice(0, 80));
  const 속참조 = 틀.이음([줄들[0], 참조줄(h, 4, 0, 4)]); const h2 = 조각해시(속참조);
  assert.throws(() => 펼(틀.이음([참조줄(h2, 2, 0, 2)]), { [h2]: 속참조 }), /조각 안에 참조 줄이 있다/);
  assert.throws(() => 시험.성과풀기(틀.이음([참조줄(h, 4, 0, 4)])), /펼치지 않은 참조 줄/);
});

test('펼쳐 읽기: 판정은 바탕 커밋의 보관 조각에서 읽어 나누기 전과 같은 숫자를 내고, 조각이 커밋에 없으면 멈추며 디스크 조각은 읽지 않는다', (t) => {
  const 편 = 'LAB_편0_mn_20261221';
  const 내 = 성과줄({ id: ID(0) }); const 남 = 성과줄({ id: ID(5) });
  const 조각 = 틀.이음([남, 내]); const h = 조각해시(조각); const 조각자리 = `docs/_ops/게시성과_보관/${h}.jsonl`;
  const 본 = (본글, 조각들 = {}) => {
    const r = 틀.저장소(t, { 원장: [줄.배정(칸들[0], 편)], 채우기: (a) => { 편만들기(a, 편, { 게시결과: 게시({ 게시물ID: ID(0) }) }); 쓰기(a, 경로.게시성과, 본글); for (const [k, v] of Object.entries(조각들)) 쓰기(a, k, v); } });
    return r;
  };
  const 숫자 = (r) => { const x = 시험.판정(r.a); return [x.셈.분석.length, JSON.stringify(x.셈.분석)]; };
  const 안나눔 = 본(조각); const 나눔 = 본(틀.이음([참조줄(h, 2, 0, 2)]), { [조각자리]: 조각 });
  assert.deepEqual(숫자(나눔), 숫자(안나눔)); assert.equal(숫자(나눔)[0], 1);
  // 줄끝만 CRLF로 꺼낸 작업 사본에서도 상태는 조각을 펼친다
  assert.match(시험.상태(틀.사본(나눔, 'crlf', { autocrlf: true }), { 지금: new Date('2027-01-10T00:00:00+09:00') }).join('\n'), /나감, 7일 관측 있음/);
  // 작업 사본의 조각을 고쳐도(디스크) 바탕 커밋의 조각으로 셈한다
  fs.writeFileSync(path.join(나눔.a, 조각자리), 'x\n');
  assert.deepEqual(숫자(나눔), 숫자(안나눔));
  // 조각이 바탕 커밋에 없거나(디스크에만 있음) 해시가 다르면 셈하지 않고 멈춘다
  const 빠진 = 본(틀.이음([참조줄(h, 2, 0, 2)]));
  fs.mkdirSync(path.join(빠진.a, 'docs/_ops/게시성과_보관'), { recursive: true }); fs.writeFileSync(path.join(빠진.a, 조각자리), 조각);
  assert.throws(() => 시험.판정(빠진.a), /게시 성과 원장을 펼치지 못했다.*없다/);
  const 다른 = 본(틀.이음([참조줄(h, 2, 0, 2)]), { [조각자리]: 틀.이음([내, 남]) });
  assert.throws(() => 시험.판정(다른.a), /sha256이 참조와 다르다/);
  // 상태는 작업 사본의 조각을 같은 규칙으로 펼치고, 못 펴면 한 줄로 보인다
  assert.match(시험.상태(빠진.a, { 지금: new Date('2027-01-10T00:00:00+09:00') }).join('\n'), /1 2026-12-27\(일\) 13:00 LAB_편0_mn_20261221, 나감, 7일 관측 있음/);
  assert.match(시험.상태(다른.a, { 지금: new Date('2027-01-10T00:00:00+09:00') }).join('\n'), /- 게시 성과 원장을 펼치지 못했다: .*sha256/);
  // 관측을 못 읽은 것을 관측이 없는 것으로 세지 않는다
  { const 글 = 시험.상태(다른.a, { 지금: new Date('2027-03-10T00:00:00+09:00') }).join('\n'); assert.match(글, /^ 1 .*, 관측을 읽지 못해 모름$/m); assert.match(글, /중간 판정까지 남은 칸 셀 수 없음/); assert.doesNotMatch(글, /관측 없음|못 이음|7일 관측 있음/); }
});

test('칸 셈: 끝나는 때와 빠짐의 갈래, 옮겨 나간 편과 처음 줄, 28일 앞뒤', () => {
  const 편 = (n) => `LAB_편${n}_mn_20261221`;
  const o = 원장(줄.배정(칸들[0], 편(0)), 줄.배정(칸들[0], 편(9)), 줄.배정(칸들[1], 편(1)), 줄.빠짐(편(1)), 줄.배정(칸들[2], 편(2)), 줄.배정(칸들[3], 편(3)), 줄.배정(칸들[4], 편(4)), 줄.빈칸(칸들[5]), 줄.배정(칸들[6], 편(6)));
  const 성과 = [성과줄({ id: ID(0), saves: 5, observedAt: '2027-01-05T00:00:00Z' }), 성과줄({ id: ID(0), saves: 20, publishedAt: '2026-12-30T05:00:00Z', observedAt: '2027-01-06T00:00:00Z' }), 성과줄({ id: ID(0), saves: 20, point: '72h', metrics: { earlyRetention3sPct: 52.5 } }), 성과줄({ id: ID(1) }), 성과줄({ id: ID(3), point: '72h' }), 성과줄({ id: ID(4), folder: 편(4), publishedAt: '2027-01-09T00:00:00Z' }),
    성과줄({ id: ID(6), publishedAt: '2027-02-01T00:00:00Z', observedAt: '2027-02-08T00:00:00Z' })];
  const 결과들 = { [편(0)]: 게시({ 게시물ID: ID(0), 시각: '2026-12-30T14:00:00+09:00' }), [편(9)]: 게시({ 게시물ID: ID(3) }), [편(1)]: 게시({ 게시물ID: ID(1) }), [편(3)]: 게시({ 게시물ID: ID(3) }), [편(4)]: 게시({ 시각: '2026-12-31T21:00:00+09:00' }), [편(6)]: 게시({ 게시물ID: ID(6) }) };
  const 앞 = 셈칸(o, 성과, 결과들, '2027-01-24T20:59:59+09:00');
  assert.deepEqual(앞.slice(0, 8).map((r) => r.갈래), ['분석', '빠짐', '기다림', '기다림', '기다림', '빈 칸', '기다림', '기다림']);
  assert.equal(앞[0].편, 편(0)); assert.equal(앞[0].판, 판of(칸들[0]));
  assert.equal(앞[0].값, Math.log(20.5 / 1000), '옮겨 나가도 받은 칸의 값이고, 가장 늦은 관측을 쓴다');
  assert.equal(앞[0].보조['72시간 3초 유지율'], 52.5);
  const 뒤 = 셈칸(o, 성과, 결과들, '2027-02-28T00:00:00+09:00');
  assert.deepEqual(뒤.slice(0, 8).map((r) => r.갈래), ['분석', '빠짐', '나가지 않음', '관측 없음', '못 이음', '빈 칸', '관측 없음', '빈 칸'], '28일 뒤에 들어온 관측으로 칸이 다시 열리지 않는다');
  const 첫빈 = (때) => 시험.칸셈({ 값, 원장: 원장(), 성과: [], 결과of: () => null, 지금ms: Date.parse(때) })[0].끝남;
  assert.deepEqual([첫빈('2027-01-24T12:59:59.999+09:00'), 첫빈('2027-01-24T13:00:00+09:00'), 첫빈('2027-01-24T03:59:59+00:00'), 첫빈('2027-01-24T04:00:00Z')], [false, true, false, true], '한국 시각으로 꼭 28일(UTC로 적어도 같다)');
  // 원장의 줄 차례나 저장 수가 아니라 관측 시각이 가장 늦은 줄을 쓴다
  assert.equal(셈칸(o, [성과줄({ id: ID(0), saves: 7, observedAt: '2027-01-06T00:00:00Z' }), 성과줄({ id: ID(0), saves: 50, observedAt: '2027-01-05T00:00:00Z' })], 결과들)[0].값, Math.log(7.5 / 1000));
  // 도달이 없으면 조회로 나누되 「7일 도달」에는 적지 않고, 글자열 수는 쓰지 않는다
  const 칸of = (m) => 셈칸(o, [성과줄({ id: ID(0), metrics: m })], 결과들)[0];
  assert.equal(칸of({ reach: null }).값, Math.log(10.5 / 1500));
  assert.deepEqual([칸of({ reach: null }).보조['7일 도달'], 칸of({}).보조['7일 도달']], [null, 1000]);
  assert.equal(칸of({ saves: '10' }).값, null);
  // 관측 줄은 왔는데 지표가 깨진 것은 관측 없음과 다르다고 표시한다
  for (const [m, 까닭] of [[{ saves: null }, /LAB_.*저장 수\(saves\)/], [{ saves: -1 }, /저장 수\(saves\)/], [{ reach: null, views: null }, /도달\(reach\)/], [{ reach: -1, views: null }, /도달\(reach\)/], [{ reach: 0, views: '1500' }, /조회\(views\)/], [{ reach: '1000' }, /도달\(reach\)/], [{ reach: null, views: -1 }, /조회\(views\)/]]) assert.match(칸of(m).깨진관측, 까닭);
  // 도달과 조회가 모두 0인 것은 깨진 것이 아니라 나눌 수가 없는 편이다: 판정을 멈추지 않고, 28일이 지나도 그대로면 관측 없음이다
  for (const m of [{ reach: 0, views: 0 }, { reach: 0, views: null }, { reach: null, views: 0 }]) {
    const r = 칸of(m); assert.deepEqual([r.깨진관측, r.도달없음, r.갈래, r.끝남, r.값], [undefined, true, '기다림', false, null]);
    const 뒤늦 = 셈칸(o, [성과줄({ id: ID(0), metrics: m })], 결과들, '2027-02-28T00:00:00+09:00')[0]; assert.deepEqual([뒤늦.깨진관측, 뒤늦.갈래, 뒤늦.끝남], [undefined, '관측 없음', true]);
  }
  assert.equal(칸of({ reach: 0 }).값, Math.log(10.5 / 1500));
  // 때를 읽을 수 없는 줄은 뒤에 쓸 수 있는 줄이 와야 풀린다: 28일이 지난 때의 줄이나 앞서 본 줄보다 이른 줄이 뒤에 있어도 틀린 관측으로 남는다
  {
    const 본 = (...때들) => 셈칸(o, 때들.map((observedAt, i) => 성과줄({ id: ID(0), saves: 10 + i, observedAt })), 결과들, '2027-02-28T00:00:00+09:00')[0];
    for (const 때들 of [['모름'], ['2027-01-04T12:00:00'], ['모름', '2027-01-24T13:00:01+09:00'], ['모름', '2027-02-20T00:00:00Z'], ['2027-01-06T00:00:00Z', '모름', '2027-01-05T00:00:00Z'], ['2027-01-06T00:00:00Z', '모름', '2027-02-20T00:00:00Z']]) {
      const r = 본(...때들); assert.match(r.깨진관측 || '', /관측 시각\(observedAt\)/, JSON.stringify(때들)); assert.notEqual(r.갈래, '분석');
    }
    for (const [때들, 저장] of [[['모름', '2027-01-05T00:00:00Z'], 11], [['모름', '2027-01-24T13:00:00+09:00', '2027-02-20T00:00:00Z'], 11], [['2027-01-06T00:00:00Z', '모름', '2027-01-06T00:00:00Z'], 12]]) {
      const r = 본(...때들); assert.equal(r.깨진관측, undefined); assert.deepEqual([r.갈래, r.보조['7일 저장']], ['분석', 저장], JSON.stringify(때들));
    }
  }
  assert.equal(칸of({}).깨진관측, undefined); assert.equal(셈칸(o, [], 결과들)[0].깨진관측, undefined);
});

test('판정: 준비.json의 게시글 칸이 폴더나 저장소 밖을 가리키면 그 편의 캡션만 세지 않고 판정은 돈다', (t) => {
  const r = 다나간저장소(t, { 때: 중간때, 칸수: 20 });
  for (const [i, 게시글] of [[0, '../../..'], [1, '../../../..'], [2, '.'], [3, '게시'], [4, ''], [5, '../../../../밖.txt']]) {
    const f = path.join(r.a, 경로.편뿌리, `LAB_편0${i}_mn_20261221`, '게시', '준비.json'); const v = JSON.parse(읽기(f)); v.판[0].게시글 = 게시글; fs.writeFileSync(f, JSON.stringify(v));
  }
  틀.올림(r.a, '이상한 게시글 칸', { 때: 중간때 });
  const x = 시험.판정(r.a); assert.equal(x.셈.분석.length, 20); assert.match(x.줄들[1], /14편 가운데 14편이 판을 지켰다/);
});

test('판정과 묶음: 지표가 깨진 7일 관측이 있으면 관측 없음으로 세지 않고 멈추며, 상태가 알린다', (t) => {
  const r = 다나간저장소(t, { 때: 중간때, 칸수: 20 }); const f = path.join(r.a, 경로.게시성과); const 전 = 읽기(f);
  쓰기(r.a, 경로.게시성과, 전.replace(/"saves":\d+/, '"saves":null')); 틀.올림(r.a, '깨진 관측', { 때: 중간때 });
  assert.throws(() => 시험.판정(r.a), /지표가 깨진 7일 관측이 있다.*LAB_편.*저장 수\(saves\)/); assert.throws(() => 시험.묶음(r.a), /지표가 깨진 7일 관측/);
  assert.match(시험.상태(r.a).join('\n'), /지표가 깨진 관측: LAB_편.*판정과 묶음이 멈춘다/);
  // 깨진 줄을 그대로 두고 뒤에 바른 관측을 더하면 이어지고, 더한 값으로 센다
  const 바른 = JSON.parse(전.split('\n')[0]);
  const 더함 = (덧) => JSON.stringify({ ...바른, observedAt: new Date(Date.parse(바른.observedAt) + 3600e3).toISOString(), metrics: { ...바른.metrics, saves: 77 }, ...덧 });
  fs.appendFileSync(f, `${더함()}\n`); 틀.올림(r.a, '바른 관측', { 때: 중간때 });
  const x = 시험.판정(r.a); assert.equal(x.셈.분석.length, 20); assert.ok(x.셈.분석.some((z) => z.보조['7일 저장'] === 77)); assert.equal(시험.묶음(r.a).수, 20);
  // 칸에서 28일이 지난 뒤에도 잰 때를 그대로 적은 바른 줄을 더하면 풀린다. 28일 뒤에 새로 잰 관측으로는 풀리지 않으므로 그렇게 알린다
  {
    const 깨진줄 = 더함({ metrics: { ...바른.metrics, saves: null } }); const 늦은때 = new Date(셈.칸ms(칸들[0]) + 40 * 86400e3).toISOString();
    쓰기(r.a, 경로.게시성과, `${전}${깨진줄}\n${더함({ observedAt: 늦은때 })}\n`); 틀.올림(r.a, '늦게 잰 관측', { 때: 끝때 }); assert.throws(() => 시험.판정(r.a), /observedAt에는 실제로 잰 때를 적는다.*28일이 지난 때의 관측은 쓰지 않는다/);
    쓰기(r.a, 경로.게시성과, `${전}${깨진줄}\n${더함()}\n`); 틀.올림(r.a, '같은 때의 바른 줄', { 때: 끝때 }); assert.ok(시험.판정(r.a).셈.분석.some((z) => z.보조['7일 저장'] === 77));
  }
  // 지표가 없거나 때를 읽을 수 없는 줄도 옛 관측으로 조용히 넘기지 않는다
  for (const [덧, 까닭] of [[{ metrics: null, observedAt: new Date(Date.parse(바른.observedAt) + 7200e3).toISOString() }, /지표\(metrics\)가 객체가 아니다/], [{ observedAt: null }, /관측 시각\(observedAt\)/], [{ observedAt: '2027-01-25T12:00:00' }, /관측 시각\(observedAt\)/]]) {
    쓰기(r.a, 경로.게시성과, `${전}${더함(덧)}\n`); 틀.올림(r.a, '깨진 줄', { 때: 중간때 }); assert.throws(() => 시험.판정(r.a), 까닭, JSON.stringify(덧));
  }
});

test('판정: 바탕 커밋의 준비.json이 깨진 편은 이름을 알리고 캡션 셈에서만 뺀다', (t) => {
  const r = 다나간저장소(t, { 때: 중간때, 칸수: 20 });
  쓰기(r.a, `${경로.편뿌리}/LAB_편00_mn_20261221/게시/준비.json`, '{'); 쓰기(r.a, `${경로.편뿌리}/LAB_편01_mn_20261221/게시/준비.json`, '{"판":{}}'); 틀.올림(r.a, '깨진 준비', { 때: 중간때 });
  const x = 시험.판정(r.a); assert.equal(x.셈.분석.length, 20);
  assert.match(x.줄들[1], /18편 가운데 18편이 판을 지켰다\. 준비\.json이 깨져 세지 못한 편 2: LAB_편00_mn_20261221, LAB_편01_mn_20261221\./);
});

test('받기: origin/master라는 이름의 로컬 가지나 태그가 있어도 방금 받은 원격 커밋을 읽는다', (t) => {
  const r = 틀.저장소(t); const 옛 = 틀.git(r.a, ['rev-parse', 'HEAD']).stdout.trim();
  틀.git(r.a, ['update-ref', 'refs/heads/origin/master', 옛]); 틀.git(r.a, ['update-ref', 'refs/tags/origin/master', 옛]);
  const b = 틀.사본(r, 'b'); 쓰기(b, 경로.원장, `${줄.빈칸(칸들[3])}\n`); 틀.올림(b, '남의 빈칸');
  assert.throws(() => 시험.배정(편만들기(r.a, 'LAB_내편_mn_20261221'), 끼움), /origin\/master와 다르다. 먼저 따라간다/);
  assert.match(시험.상태(r.a).join('\n'), /작업 사본의 배정 원장이 origin\/master와 다르다/);
});

test('갈래와 문턱: 바로 앞뒤 수를 반올림하지 않고 가른다', () => {
  const 끝 = (덧) => 시험.갈래of('끝', { R: 1.2, p: 0.05, 분석수: { 가: 15, 나: 15 }, 빠짐수: { 가: 0, 나: 3 }, 조작: { 통과: true }, ...덧 })[0];
  const 중 = (R, 가 = 6, 나 = 6) => 시험.갈래of('중간', { R, p: 0.5, 분석수: { 가, 나 } })[0];
  const 중조작 = (통과) => 시험.갈래of('중간', { R: 0.6, p: 0.5, 분석수: { 가: 8, 나: 8 }, 조작: { 통과 } })[0];
  assert.deepEqual([중조작(true), 중조작(false)], ['멈춤', '계속'], '중간 조작 확인 미달은 멈추지 않고 계속한다');
  assert.deepEqual([중(0.7499999), 중(0.75), 중(0.5, 5, 9), 중(0.5, 9, 5), 중(null, 0, 9), 중(3)], ['멈춤', '계속', '계속', '계속', '계속', '계속']);
  assert.equal(끝(), '채택');
  // 저장과 도달에서 셈한 R이 꼭 문턱이면 로그와 지수의 끝자리 오차로 갈래가 바뀌지 않는다
  const 꼭 = (단계, 편, [가도달, 나도달]) => 시험.단계셈([...Array(편)].flatMap(() => [['가', 가도달], ['나', 나도달]]).map(([판, 도달]) => ({ 판, 값: Math.log(7.5 / 도달), 갈래: '분석', 끝남: true, 보조: {} })), 단계, { 통과: true, 가: 1, 나: 0 });
  assert.ok(Math.abs(꼭('중간', 6, [1000, 750]).R - 0.75) < 1e-12);
  assert.deepEqual([중(0.7499999999999994), 끝({ R: 1.0999999999999996 }), 끝({ R: 0.9999999999999996 })], ['계속', '채택', '정하지 못함'], '셈이 문턱 바로 밑으로 새어도 문턱과 같은 값이다');
  // 정말로 조금 작은 값은 문턱 밑이다: 나 판 두 편의 도달만 한 명씩 다르면 R은 0.9999999995쯤이다
  {
    const 편들 = ['가', '나'].flatMap((판) => Array.from({ length: 20 }, (_, i) => ({ 판, 값: Math.log(100.5 / (판 === '나' && i < 2 ? 9999 + 2 * i : 10000)), 갈래: '분석', 끝남: true, 보조: {} })));
    const x = 시험.단계셈(편들, '끝', { 통과: true, 가: 1, 나: 0 }); assert.ok(x.R < 1 && x.R > 1 - 1e-9, String(x.R)); assert.equal(x.갈래, '근거 없음');
  }
  assert.deepEqual([꼭('중간', 6, [1000, 750]), 꼭('중간', 6, [1001, 750]), 꼭('끝', 15, [1000, 1100]), 꼭('끝', 15, [1001, 1100]), 꼭('끝', 15, [1000, 1000]), 꼭('끝', 15, [1001, 1000])].map((x) => x.갈래), ['계속', '멈춤', '채택', '정하지 못함', '정하지 못함', '근거 없음']);
  assert.deepEqual([끝({ R: 1.1 }), 끝({ R: 1.0999999 }), 끝({ p: 0.0999999 }), 끝({ p: 0.1 })], ['채택', '정하지 못함', '채택', '정하지 못함']);
  assert.deepEqual([끝({ R: 0.9999999 }), 끝({ R: 1 }), 끝({ R: 0.5, p: 0.99 })], ['근거 없음', '정하지 못함', '근거 없음']);
  assert.deepEqual([끝({ 분석수: { 가: 15, 나: 14 } }), 끝({ 분석수: { 가: 18, 나: 12 } }), 끝({ 분석수: { 가: 19, 나: 11 } })], ['정하지 못함', '채택', '정하지 못함']);
  assert.deepEqual([끝({ 분석수: { 가: 11, 나: 19 }, 빠짐수: { 가: 0, 나: 0 } }), 끝({ 분석수: { 가: 12, 나: 18 }, 빠짐수: { 가: 0, 나: 0 } })], ['정하지 못함', '채택']);
  assert.deepEqual([끝({ 빠짐수: { 가: 4, 나: 0 } }), 끝({ 빠짐수: { 가: 0, 나: 4 } }), 끝({ 빠짐수: { 가: 5, 나: 2 } })], ['정하지 못함', '정하지 못함', '채택']);
  assert.deepEqual([끝({ 조작: null }), 끝({ 조작: { 통과: false } }), 끝({ 조작: { 통과: false }, R: 0.5 })], ['정하지 못함', '정하지 못함', '정하지 못함']);
  assert.deepEqual([[0.75, 0.25], [0.7499, 0.25], [0.75, 0.2501], [null, 0], [1, null]].map((x) => 시험.조작통과(...x)), [true, false, false, false, false]);
});

test('R과 p: 로그 평균 차의 지수와 10,001로 나눈 한쪽 순열 값이 재현된다', () => {
  const 가 = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8]; const 나 = [0, 0.1, 0.2, 0.25, 0.15, 0.05];
  const p = 시험.순열p(가, 나);
  assert.equal(p, 시험.순열p(가, 나));
  assert.ok(p >= 1 / 10001 && p < 0.01, `정확한 값은 1/924 근처다: ${p}`);
  assert.ok(Math.abs(p * 10001 - Math.round(p * 10001)) < 1e-6);
  assert.equal(Math.round(p * 10001), 6, '씨앗 20261213으로 만 번 섞어 다섯 번 넘는다(어림 10.8번)');
  const 섞임 = 시험.순열p([0.1, 0.4, 0.3], [0.2, 0.35, 0.05]);
  assert.ok(Math.abs(섞임 - 7 / 20) < 0.02, `정확한 값은 스무 가지 가운데 일곱이다: ${섞임}`);
  assert.equal(시험.순열p(나, 가), 1);
  assert.equal(시험.순열p([1, 1], [1, 1]), 1, '같은 차이도 센다');
  const 칸 = [...가.map((v) => ['가', v]), ...나.map((v) => ['나', v])].map(([판, v]) => ({ 판, 값: v, 갈래: '분석', 끝남: true, 보조: {} }));
  assert.ok(Math.abs(시험.단계셈(칸, '중간').R - Math.exp(0.55 - 0.125)) < 1e-12);
});

test('남는 것의 한국어 말: 자모만 있는 말도 한글이다', () => {
  assert.deepEqual(셈.한국어말('「ㅇㅇ」 = Тийм · 「ㅋㅋㅋ」'), { 말: ['ㅇㅇ', 'ㅋㅋㅋ'] });
  for (const x of ['「OK」 = за', '「123」', '「ааа」']) assert.match(셈.한국어말(x).까닭, /한글이 없다/, x);
});

test('사전등록의 칸: 정해진 편성(매일 13:00과 21:00, 수요일 13:00 제외)의 차례대로 이어져야 한다', () => {
  const 풀 = (칸) => 셈.사전등록풀기(틀.사전등록글(틀.값({ 칸 }))); const 바꿈 = (i, k) => 칸들.map((x, j) => (j === i ? k : x));
  assert.equal(풀(칸들).칸.length, 40);
  for (const 칸 of [바꿈(0, '2026-12-27(일) 13:01'), 바꿈(1, '2026-12-27(일) 20:00'), [...칸들.slice(0, 6), '2026-12-30(수) 13:00', ...칸들.slice(6, 39)], [...칸들.slice(0, 5), ...칸들.slice(6), '2027-01-17(일) 21:00'], ['2026-12-30(수) 13:00', ...칸들.slice(6), '2027-01-17(일) 21:00', '2027-01-18(월) 13:00', '2027-01-18(월) 21:00', '2027-01-19(화) 13:00', '2027-01-19(화) 21:00']]) {
    assert.equal(칸.length, 40); assert.throws(() => 풀(칸), /차례대로 이어지지 않는다/, 칸.slice(0, 8).join());
  }
  // 앞 칸에 이미 기획한 편이 있어 늦게 시작하는 것은 된다
  assert.equal(풀([...칸들.slice(1), '2027-01-17(일) 21:00']).칸[0], '2026-12-27(일) 21:00');
});

test('결과의 꼴: 단계마다 처음 줄만 세고, 중간 없는 끝은 세지 않으며, 틀린 줄은 멈춘다', () => {
  const 풀 = (...z) => 셈.결과풀기(틀.이음(z));
  assert.equal(풀().끝났나, false);
  const o = 풀(줄.결과('끝', '채택'), 줄.결과('중간', '계속'), 줄.결과('중간', '멈춤', { 바탕: 'b'.repeat(40) }));
  assert.deepEqual([o.중간.갈래, o.끝, o.끝났나, o.뒤줄.map((z) => z.번)], ['계속', null, false, [1, 3]]);
  assert.equal(풀(줄.결과('중간', '멈춤')).끝났나, true);
  assert.equal(풀(줄.결과('중간', '계속'), 줄.결과('끝', '근거 없음')).끝.갈래, '근거 없음');
  // 판별 수나 분석에 든 편과 값이 빠지거나 틀린 줄은 판정이 아니다(관문을 끄지 않는다)
  const 맞는편 = JSON.parse(줄.결과('중간', '멈춤')).분석편;
  for (const 덧 of [{ 분석수: undefined }, { 빠짐수: { 가: 1 } }, { 빈칸수: { 가: '0', 나: 0 } }, { 분석수: { 가: 1.5, 나: 1 } }, { 분석수: { 가: -1, 나: 1 } }, { 분석편: undefined }, { 분석편: {} }, { 분석편: [] }, { 분석편: [null, ...맞는편] }, { 분석편: [맞는편[0], 맞는편[0]] },
    ]) assert.throws(() => 풀(줄.결과('중간', '멈춤', 덧)), /결과 1째 줄이 틀렸다: 분석|결과 1째 줄이 틀렸다: 빠짐|결과 1째 줄이 틀렸다: 빈칸/, JSON.stringify(덧));
  for (const x of [{ 값: null }, { 값: '-4.5' }, { 판: '다' }, { 편: 3 }, { 편: 'LAB_가' }, { 칸: '2026-12-27' }]) assert.throws(() => 풀(줄.결과('중간', '멈춤', { 분석편: 맞는편.map((y, i) => (i ? y : { ...y, ...x })) })), /분석편이 편 · 칸 · 판 · 값의 목록이 아니다/, JSON.stringify(x));
  // 꼴은 맞아도 서로 어긋난 근거: 칸 수, R, p, 조작 확인, 갈래
  const 멈춤 = JSON.parse(줄.결과('중간', '멈춤')); const 영 = { 가: 0, 나: 0 }; const 온 = { 가: 멈춤.분석수.가, 나: 멈춤.분석수.나 };
  for (const [덧, 까닭] of [
    [{ 분석수: 영, 분석편: [], R: 0.7, p: 1 }, /칸 수가 아니다/], [{ 빠짐수: { 가: 1, 나: 0 } }, /칸 수가 아니다/], [{ 분석수: 영, 분석편: [], 빠짐수: 온, R: 0.7, p: 1 }, /R이 분석편의 값/],
    [{ R: 0.7 }, /R이 분석편의 값/], [{ p: 0 }, /p가 0보다/], [{ p: 1.2 }, /p가 0보다/], [{ 조작: undefined }, /조작 확인/], [{ 조작: { 통과: true, 가: 0.5, 나: 0 } }, /조작 확인/], [{ 조작: { 통과: false, 가: 1, 나: 0 } }, /조작 확인/],
    [{ 조작: { 통과: false, 가: 0.5, 나: 0 } }, /셈하면 갈래가 「계속」/], [{ 조작: { 통과: true, 가: 0.751, 나: 0 } }, /조작 확인/], [{ 조작: { 통과: false, 가: null, 나: 0.5 } }, /조작 확인/], [{ 분석편: 멈춤.분석편.map((x, i) => (i ? x : { ...x, 칸: 멈춤.분석편[1].칸 })) }, /두 번 있다/],
    [{ 분석수: 영, 분석편: [], 빠짐수: 온, R: 1, p: 1, 견줄수없음: true, 조작: { 통과: false, 가: null, 나: null } }, /셈하면 갈래가 「계속」/],
  ]) assert.throws(() => 풀(줄.결과('중간', '멈춤', 덧)), 까닭, JSON.stringify(덧));
  assert.throws(() => 풀(줄.결과('중간', '계속', { 갈래: '멈춤' })), /셈하면 갈래가 「계속」/);
  assert.throws(() => 풀(줄.결과('중간', '계속'), 줄.결과('끝', '채택', { p: 0.2 })), /결과 2째 줄이 틀렸다: 적힌 숫자로 셈하면 갈래가 「정하지 못함」/);
  assert.equal(풀(줄.결과('중간', '계속', { 분석수: 영, 분석편: [], 빠짐수: 온, R: 1, p: 1, 견줄수없음: true, 조작: { 통과: false, 가: null, 나: null } })).중간.갈래, '계속', '견줄 편이 하나도 없는 중간');
  assert.throws(() => 풀(줄.결과('중간', '계속'), 줄.결과('끝', '정하지 못함', { 조작: { 통과: false, 가: null, 나: 0.5 } })), /결과 2째 줄이 틀렸다: 조작 확인/, '채점한 편이 있는데 평균이 없을 수 없다');
  assert.throws(() => 풀(줄.결과('중간', '계속'), 줄.결과('끝', '계속', { 번: 7, 글: 'x' })), /결과 2째 줄이 틀렸다/, '줄에 「번」이 적혀 있어도 실제 줄 번호를 알린다');
  for (const z of [줄.결과('중간', '채택'), 줄.결과('끝', '계속'), 줄.결과('중간', ['계속']), 줄.결과(['중간'], '계속'), 줄.결과('중간', '계속', { 바탕: 'a'.repeat(39) }), 줄.결과('중간', '계속', { 바탕: ['a'.repeat(40)] }), 줄.결과('중간', '계속', { R: '0.9' }), 줄.결과('중간', '계속', { p: null }), 줄.결과('toString', '계속'), 'null', '']) {
    assert.throws(() => 풀(z, 줄.결과('중간', '계속')), /결과 1째 줄이 틀렸다/, z);
  }
});

/** 40칸을 모두 받아 나간 저장소 — 가의 저장은 R배. 커밋 시각은 때 */
function 다나간저장소(t, { 때, R = 1.5, 결과 = null, 칸수 = 40, 원장덧 = [], 나간칸 = 칸수 } = {}) {
  const 편 = (i) => `LAB_편${String(i).padStart(2, '0')}_mn_20261221`;
  const 원장줄 = 칸들.slice(0, 칸수).map((k, i) => 줄.배정(k, 편(i)));
  const r = 틀.저장소(t, { 원장: [...원장줄, ...원장덧], 결과, 커밋때: 때, 채우기: (a) => {
    const 성과 = [];
    칸들.slice(0, 나간칸).forEach((k, i) => {
      const 판 = 판of(k); const at = new Date(셈.칸ms(k)).toISOString();
      편만들기(a, 편(i), { 슬롯: k, 판, 첫말: 판 === '가' ? `간호사 「어디가 아프세요? ${i}」` : `몽글 「와아~! ${i}」`, 캡션: 판 === '가' ? 'Яах вэ?' : '«뭐예요?» гэдэг', 게시결과: 게시({ 게시물ID: ID(i), 시각: at }) });
      성과.push(성과줄({ id: ID(i), reach: 1000 + i, saves: Math.round((판 === '가' ? R : 1) * (20 + (i % 7))), publishedAt: at }));
    });
    쓰기(a, 경로.게시성과, 틀.이음(성과));
  } });
  return { ...r, 편 };
}
/** 묶음을 내고 채점 틀을 채워 시험 폴더에 올린다 → 저장소 기준 경로 */
function 채점올리기(root, 답of, { 이름 = '채점_중간.json', 때, 올려 = true } = {}) {
  const m = 시험.묶음(root);
  const 틀값 = JSON.parse(읽기(m.틀자리));
  // 채점자는 묶음 글만 본다 — 답을 폴더 이름이 아니라 그 번호의 대사에서 만든다(대사 끝의 수가 편 번호다)
  const 대사 = [...읽기(m.묶음자리).matchAll(/^\d+\. .*?(\d+)」$/gm)].map((x) => Number(x[1]));
  assert.deepEqual(대사, 틀값.편.map((편) => Number(편.slice(5, 7))), '묶음의 차례가 채점 틀의 편 차례와 하나씩 맞는다');
  const 답 = 대사.map((n, i) => 답of(판of(칸들[n]), i));
  틀값.채점 = { 'OpenAI/gpt': 답.map((x) => x[0]), 'Google/gemini': 답.map((x) => x[1]) };
  const rel = `${경로.시험폴더}/${이름}`;
  쓰기(root, rel, JSON.stringify(틀값));
  if (올려) 틀.올림(root, '채점', { 때 });
  return { rel, m };
}
const 지킴 = (판) => (판 === '가' ? ['예', '예'] : ['아니오', '아니오']);
const 중간때 = '2027-02-19T22:00:00+09:00'; const 끝때 = '2027-03-19T22:00:00+09:00';

test('판정(중간): 조건을 채울 때만 한 줄 적고, 바탕 커밋에서만 읽으며, 커밋과 push를 하지 않는다', (t) => {
  const r = 다나간저장소(t, { 때: 중간때, 칸수: 20, R: 1.5 });
  const 결과자리 = path.join(r.a, 경로.결과);
  const 안적음 = (o, 까닭) => { const x = 시험.판정(r.a, o); assert.equal(x.적음, false); assert.match(x.줄들.join('\n'), 까닭); assert.ok(!fs.existsSync(결과자리)); return x; };
  const 첫 = 안적음({}, /채점 파일\(--조작\)이 없다/);
  assert.deepEqual(첫.셈.분석수, { 가: 셈.판차례().slice(0, 20).filter((x) => x === '가').length, 나: 셈.판차례().slice(0, 20).filter((x) => x === '나').length });
  assert.match(첫.줄들[1], /20편 가운데 20편이 판을 지켰다/);
  // 채점 파일이 바탕 커밋에 없다 · 시험 폴더 밖이다
  const { rel, m } = 채점올리기(r.a, 지킴, { 올려: false });
  안적음({ 조작파일: rel }, /바탕 커밋에 없다/);
  쓰기(r.a, '채점.json', 읽기(path.join(r.a, rel)));
  틀.올림(r.a, '채점', { 때: 중간때 });
  안적음({ 조작파일: '채점.json' }, /시험 폴더.*안에 없다/);
  // 묶음은 판을 가리고 정의를 붙인다
  const 묶음글 = 읽기(m.묶음자리);
  assert.match(묶음글, /가: 몽골 학생이[\s\S]*어디가 아프세요[\s\S]*나: 보는 사람이[\s\S]*와아~!/);
  assert.doesNotMatch(묶음글, /LAB_|첫줄시험|2026-|2027-/);
  // 항목 줄은 번호와 그 편의 1번 칸 글뿐이다(판이 어떤 꼴로도 붙지 않는다)
  const 항목줄 = 묶음글.split('\n').filter((l) => /^\d+\. /.test(l)); const 틀편 = JSON.parse(읽기(m.틀자리)).편;
  assert.deepEqual(항목줄, 틀편.map((편, i) => { const n = Number(편.slice(5, 7)); return `${i + 1}. ${판of(칸들[n]) === '가' ? `간호사 「어디가 아프세요? ${n}」` : `몽글 「와아~! ${n}」`}`; }));
  assert.equal(항목줄.length, 20);
  assert.notDeepEqual(JSON.parse(읽기(m.틀자리)).편, [...JSON.parse(읽기(m.틀자리)).편].sort(), '순서를 섞는다');
  // 작업 사본의 원장과 게시 성과를 고쳐 놓아도 숫자는 바탕 커밋의 것이다
  const 바탕 = 틀.원격머리(r);
  쓰기(r.a, 경로.원장, ''); 쓰기(r.a, 경로.게시성과, 'x\n');
  // origin이 더 나아가도 준 바탕의 숫자다. 빈 바탕은 origin/master로 넘어가지 않고 멈춘다
  const b = 틀.사본(r, 'b'); 쓰기(b, 경로.게시성과, ''); 틀.올림(b, '성과가 바뀜', { 때: 중간때 });
  assert.notEqual(틀.원격머리(r), 바탕);
  assert.equal(시험.판정(r.a, { 조작파일: rel }).셈.분석.length, 0, '새 origin에는 관측이 없다');
  assert.throws(() => 시험.판정(r.a, { 조작파일: rel, 바탕: '' }), /커밋을 찾지 못했다/);
  const 잠정 = 시험.판정(r.a, { 조작파일: rel, 바탕 });
  틀.git(r.base, ['--git-dir', r.bare, 'update-ref', 'refs/heads/master', 바탕]);
  assert.equal(잠정.적음, false); assert.equal(잠정.셈.R, 첫.셈.R);
  assert.ok(!fs.existsSync(결과자리));
  // 채점의 답도 바탕 커밋의 것이다: 작업 사본에서만 모두 뒤집어도 조작 확인은 그대로다
  {
    const f = path.join(r.a, rel); const 전 = 읽기(f); const v = JSON.parse(전);
    for (const k of Object.keys(v.채점)) v.채점[k] = v.채점[k].map((x) => (x === '예' ? '아니오' : '예'));
    fs.writeFileSync(f, JSON.stringify(v)); const { 가, 나, 통과 } = 시험.판정(r.a, { 조작파일: rel, 바탕 }).셈.조작; assert.deepEqual([가, 나, 통과], [1, 0, true]); fs.writeFileSync(f, 전);
  }
  // 작업 사본의 결과가 바탕 커밋과 다르면 적지 않는다
  쓰기(r.a, 경로.결과, `${줄.결과('중간', '계속')}\n`);
  const 다름 = 시험.판정(r.a, { 조작파일: rel });
  assert.equal(다름.적음, false); assert.match(다름.줄들.join('\n'), /바탕 커밋과 다르다/);
  fs.rmSync(결과자리);
  // 모두 채우면 적는다
  const 적 = 시험.판정(r.a, { 조작파일: path.join(r.a, rel) });
  assert.equal(적.적음, true, 적.줄들.join('\n'));
  const 줄들 = 읽기(결과자리).trimEnd().split('\n').map((x) => JSON.parse(x));
  assert.equal(줄들.length, 1);
  assert.deepEqual([줄들[0].단계, 줄들[0].갈래, 줄들[0].바탕, 줄들[0].R, 줄들[0].p, 줄들[0].분석편.length], ['중간', '계속', 바탕, 잠정.셈.R, 잠정.셈.p, 20]);
  assert.match(적.줄들.join('\n'), /바로올리기\.js docs\/_ops\/첫줄시험_결과\.jsonl/);
  assert.equal(틀.원격머리(r), 바탕, 'push하지 않는다'); assert.equal(틀.git(r.a, ['rev-parse', 'HEAD']).stdout.trim(), 바탕, '커밋하지 않는다');
  // 올린 뒤에는 중간을 다시 적지 않고 끝 단계로 간다
  틀.git(r.a, ['checkout', '-q', '--', 경로.원장, 경로.게시성과]); 틀.올림(r.a, '결과', { 때: 중간때 });
  const 뒤 = 시험.판정(r.a, { 조작파일: rel });
  assert.equal(뒤.단계, '끝'); assert.equal(뒤.적음, false);
  assert.equal(읽기(결과자리).trimEnd().split('\n').length, 1);
  // 상태는 적힌 판정을 그 바탕에서 다시 셈해 같으면 조용하다. 「계속」이 올라간 뒤에도 판별 숫자와 받지 않은 칸의 판은 숨긴다
  const 올린뒤 = 시험.상태(r.a, { 지금: new Date('2027-01-25T00:00:00+09:00') }).join('\n');
  assert.doesNotMatch(올린뒤, /적힌 중간 판정/); assert.match(올린뒤, /판별 저장률은 끝 판정 전까지 보이지 않는다/);
  assert.doesNotMatch(올린뒤, /저장률\(|가 \d|나 \d|\bR \d|\[[가나]\]/);
  assert.deepEqual(올린뒤.split('\n').filter((l) => /주인 없음/.test(l)), 칸들.slice(20).map((k, i) => `${i + 21} ${k} 주인 없음, 기다림`));
  // 갈래와 R, p가 같아도 분석에 든 편이나 판별 수가 바탕 커밋의 셈과 다르면 알린다
  const 적힌글 = 읽기(결과자리); const 적힌줄 = JSON.parse(적힌글);
  쓰기(r.a, 경로.결과, 적힌글.replace(/LAB_편00_mn/, 'LAB_딴편_mn')); assert.match(시험.상태(r.a).join('\n'), /적힌 중간 판정이 그 바탕 커밋의 셈과 다르다\(분석편\)/);
  // 조작 확인이 채점 파일의 셈과 다르거나 그 커밋에 채점 파일이 없는 것, 칸이 남은 커밋을 바탕으로 적은 것도 알린다
  const 조작고침 = (덧) => { 쓰기(r.a, 경로.결과, `${JSON.stringify({ ...적힌줄, 조작: { ...적힌줄.조작, ...덧 } })}\n`); return 시험.상태(r.a).join('\n'); };
  assert.match(조작고침({ 가: 1 - 1 / (2 * 적힌줄.분석수.가) }), /적힌 중간 판정이 그 바탕 커밋의 셈과 다르다\(조작 확인\)/);
  assert.match(조작고침({ 파일: `${경로.시험폴더}/없는.json` }), /적힌 중간 판정의 조작 확인을 그 바탕 커밋에서 다시 셈하지 못했다: 채점 파일이 바탕 커밋에 없다/);
  { const x = 틀.저장소(t); const 머리 = 틀.git(x.a, ['rev-parse', 'HEAD']).stdout.trim(); 쓰기(x.a, 경로.결과, `${줄.결과('중간', '계속', { 바탕: 머리 })}\n`); assert.match(시험.상태(x.a).join('\n'), /적힌 중간 판정의 바탕 커밋에는 끝나지 않은 칸이 20개 있다/); }
  const 뺄 = 적힌줄.분석편.findIndex((x) => x.판 === '가'); const 값들 = (판, xs) => xs.filter((x) => x.판 === 판).map((x) => x.값); const 남은편 = 적힌줄.분석편.filter((_, i) => i !== 뺄);
  쓰기(r.a, 경로.결과, `${JSON.stringify({ ...적힌줄, 분석편: 남은편, 분석수: { ...적힌줄.분석수, 가: 적힌줄.분석수.가 - 1 }, 빠짐수: { ...적힌줄.빠짐수, 가: 1 }, R: 셈.배수(값들('가', 남은편), 값들('나', 남은편)) })}\n`);
  assert.match(시험.상태(r.a).join('\n'), /적힌 중간 판정이 그 바탕 커밋의 셈과 다르다\([^)]*분석수, 빠짐수, 분석편\)/);
});

test('조작 확인: 중간 미달은 경고만 남기고, 묶음 뒤에 글이 바뀌거나 채점 꼴이 틀리면 적지 않는다', (t) => {
  const r = 다나간저장소(t, { 때: 중간때, 칸수: 20, R: 1 });
  const { rel } = 채점올리기(r.a, () => ['예', '아니오'], { 때: 중간때 });
  const 원래 = 읽기(path.join(r.a, rel));
  const 바꿔 = (f, 까닭) => {
    const v = JSON.parse(원래); f(v); 쓰기(r.a, rel, JSON.stringify(v)); 틀.올림(r.a, '채점 고침', { 때: 중간때 });
    const x = 시험.판정(r.a, { 조작파일: rel }); assert.equal(x.적음, false); assert.match(x.줄들.join('\n'), 까닭);
  };
  바꿔((v) => { v.지문 = '0'.repeat(64); }, /지문이 다르다/);
  바꿔((v) => { v.편.pop(); }, /편 목록이나 차례가 이 단계의 묶음과 다르다/);
  바꿔((v) => { [v.편[0], v.편[1]] = [v.편[1], v.편[0]]; }, /편 목록이나 차례가/);
  // 채점자는 「회사/모델」 둘이고 회사가 서로 달라야 한다
  for (const 이름들 of [['OpenAI/gpt'], ['OpenAI/gpt-a', 'openai /gpt-b'], ['gpt', 'gemini'], ['<회사 1>/<모델>', '<회사 2>/<모델>'], ['OpenAI/gpt', 'Google/'], ['OpenAI/a', 'Google/b', 'xAI/c']]) 바꿔((v) => { const 답 = v.채점['OpenAI/gpt']; v.채점 = Object.fromEntries(이름들.map((이름) => [이름, 답])); }, /둘이 아니다/);
  바꿔((v) => { v.채점['OpenAI/gpt'][0] = true; }, /예나 아니오/);
  // 묶음 뒤에 분석 편의 1번 칸 글이 바뀌었다
  쓰기(r.a, rel, 원래);
  const 기획 = path.join(r.a, 경로.편뿌리, r.편(3), '기획.md'); const 전 = 읽기(기획);
  fs.writeFileSync(기획, 전.replace(/「[^」]*3」/, '「바뀐 말」')); 틀.올림(r.a, '기획 고침', { 때: 중간때 });
  assert.match(시험.판정(r.a, { 조작파일: rel }).줄들.join('\n'), /지문이 다르다/);
  fs.writeFileSync(기획, 전); 틀.올림(r.a, '기획 되돌림', { 때: 중간때 });
  const x = 시험.판정(r.a, { 조작파일: rel });
  assert.equal(x.적음, true); assert.equal(x.셈.갈래, '계속'); assert.equal(x.셈.조작.통과, false);
  assert.match(x.줄들.join('\n'), /경고: 중간 조작 확인이 문턱에 못 미친다/);
});

test('판정(중간): R이 0.75 밑이면 멈추되, 조작 확인이 미달이면 멈추지 않고 계속한다', (t) => {
  const r = 다나간저장소(t, { 때: 중간때, 칸수: 20, R: 0.5 });
  for (const [답, 통과, 갈래] of [[() => ['예', '아니오'], false, '계속'], [지킴, true, '멈춤']]) {
    const { rel } = 채점올리기(r.a, 답, { 때: 중간때 }); const { 셈: s } = 시험.판정(r.a, { 조작파일: rel });
    assert.ok(s.R < 0.75 && Math.min(s.분석수.가, s.분석수.나) >= 6); assert.deepEqual([s.조작.통과, s.갈래], [통과, 갈래]);
    fs.rmSync(path.join(r.a, 경로.결과));
  }
});

test('조작 확인: 두 채점자의 답이 다르면 편마다 평균을 쓴다', (t) => {
  const r = 다나간저장소(t, { 때: 중간때, 칸수: 20 }); const 수 = { 가: 0, 나: 0 }; const 뒤 = { 가: 0, 나: 0 };
  const { rel } = 채점올리기(r.a, (판) => {
    const 예 = (수[판]++ % 3 === 0) === (판 === '나'); if (예) 뒤[판]++;
    return [판 === '가' ? '예' : '아니오', 예 ? '예' : '아니오'];
  }, { 때: 중간때 });
  const { 조작 } = 시험.판정(r.a, { 조작파일: rel }).셈;
  assert.ok(뒤.가 < 수.가 && 뒤.나 > 0);
  assert.ok(Math.abs(조작.가 - (수.가 + 뒤.가) / (2 * 수.가)) < 1e-12, String(조작.가)); assert.ok(Math.abs(조작.나 - 뒤.나 / (2 * 수.나)) < 1e-12, String(조작.나));
  assert.equal(조작.통과, true);
});

test('판정: 단계의 칸이 남아 있으면 판별 저장률 같은 보조 값을 보이지 않고, 모두 끝나면 저장률만 빼고 보인다', (t) => {
  const 본 = (나간칸) => 시험.판정(다나간저장소(t, { 때: '2027-01-20T00:00:00+09:00', 칸수: 20, 나간칸 }).a).줄들.join('\n');
  const 다끝 = 본(20); assert.match(다끝, /7일 저장\(중앙값\): 가 \d/); assert.doesNotMatch(다끝, /저장률/, '판별 저장률은 중간에는 보이지 않는다');
  const 남음 = 본(19); assert.match(남음, /남은 칸 1,/); assert.doesNotMatch(남음, /중앙값|저장률/);
  // 빈칸으로 닫은 칸이 어느 판인지는 끝 판정 전까지 드러나지 않는다
  for (const k of [칸들[18], 칸들[19]]) {
    const r = 다나간저장소(t, { 때: 중간때, 칸수: 18, 원장덧: [줄.빈칸(k)] }); const 글 = 시험.판정(r.a).줄들.join('\n');
    assert.match(글, /, 빈 칸 2\./); assert.doesNotMatch(글, /빈 칸 [가나]/);
  }
});

test('판정: 작업 사본에만 빈 결과 파일이 있으면 바탕 커밋과 다른 것이므로 적지 않는다', (t) => {
  const r = 다나간저장소(t, { 때: 중간때, 칸수: 20 }); const { rel } = 채점올리기(r.a, 지킴, { 때: 중간때 });
  쓰기(r.a, 경로.결과, ''); const x = 시험.판정(r.a, { 조작파일: rel }); assert.equal(x.적음, false); assert.match(x.줄들.at(-1), /바탕 커밋과 다르다/); assert.equal(읽기(path.join(r.a, 경로.결과)), '');
  fs.rmSync(path.join(r.a, 경로.결과)); assert.equal(시험.판정(r.a, { 조작파일: rel }).적음, true);
});

test('판정: 끝 단계라도 끝 판정이 적히기 전에는 판별 7일 저장률과 판별 빈 칸 수를 보이지 않는다', (t) => {
  const r = 다나간저장소(t, { 때: 끝때, 결과: [줄.결과('중간', '계속')] }); const 본 = (o) => 시험.판정(r.a, o).줄들.join('\n');
  for (const o of [{}, { 바탕: 'HEAD' }]) { const 글 = 본(o); assert.match(글, /끝 단계다\. 남은 칸 0,/); assert.match(글, /7일 도달\(중앙값\)/); assert.match(글, /, 빈 칸 0\./); assert.doesNotMatch(글, /저장률/); }
  const { rel } = 채점올리기(r.a, 지킴, { 이름: '채점_끝.json', 때: 끝때 });
  const 적은 = 시험.판정(r.a, { 조작파일: rel }); assert.equal(적은.적음, true); assert.doesNotMatch(적은.줄들.slice(0, -2).join('\n'), /저장률/); assert.match(적은.줄들.join('\n'), /끝 판정 「.*」을 .*에 적었다\. 빈 칸은 가 0, 나 0이고 7일 저장률\(중앙값\): 가 0\.\d{4}, 나 0\.\d{4}\. 올려야/);
  틀.올림(r.a, '끝 판정', { 때: 끝때 }); assert.match(본({}), /7일 저장률\(중앙값\)/);
});

test('판정: 한 판의 분석 편이 하나도 없어도 중간과 끝을 적고 시험이 끝까지 간다', (t) => {
  const 가칸 = 칸들.filter((k) => 판of(k) === '가');
  const r = 다나간저장소(t, { 때: 끝때, 원장덧: 가칸.map((k) => 줄.빠짐(`LAB_편${String(칸들.indexOf(k)).padStart(2, '0')}_mn_20261221`)) });
  for (const [단계, 갈래] of [['중간', '계속'], ['끝', '정하지 못함']]) {
    const { rel } = 채점올리기(r.a, 지킴, { 이름: `채점_${단계}.json`, 때: 끝때 });
    const x = 시험.판정(r.a, { 조작파일: rel });
    assert.deepEqual([x.단계, x.적음, x.셈.R, x.셈.갈래], [단계, true, null, 갈래], x.줄들.join('\n'));
    const z = 셈.결과풀기(읽기(path.join(r.a, 경로.결과)))[단계];
    assert.deepEqual([z.R, z.p, z.견줄수없음], [1, 1, true]);
    const 글 = 시험.상태(r.a).join('\n');
    assert.doesNotMatch(글, /적힌 .* 판정/);
    if (단계 === '끝') { assert.match(글, /끝 판정: 「정하지 못함」, 한 판의 분석 편이 없어 R과 p는 견줄 수 없음/); assert.doesNotMatch(글, /R 1\.000/); }
    틀.올림(r.a, 단계, { 때: 끝때 });
  }
});

test('판정(끝): 채택과 조작 미달, 빠진 뒤 나간 편, 이미 적힌 중간 줄이 둘일 때', (t) => {
  const 중간둘 = [줄.결과('중간', '계속'), 줄.결과('중간', '멈춤', { 바탕: 'b'.repeat(40) })];
  const r = 다나간저장소(t, { 때: 끝때, R: 1.8, 결과: 중간둘, 원장덧: [줄.빠짐('LAB_편00_mn_20261221'), 줄.배정(칸들[1], 'LAB_뒤에_mn_20261221')] });
  // 가 0.75 · 나 0.25 문턱: 가 편 넷에 하나꼴로 두 채점자가 아니라고 하면 0.75 근처다
  let 가 = 0; let 나 = 0;
  const 가수 = 20 - (판of(칸들[0]) === '가' ? 1 : 0); const 나수 = 39 - 가수;
  const { rel } = 채점올리기(r.a, (판) => {
    if (판 === '가') { 가++; return 가 <= Math.floor(가수 / 4) ? ['아니오', '아니오'] : ['예', '예']; }
    나++; return 나 <= Math.floor(나수 / 4) ? ['예', '예'] : ['아니오', '아니오'];
  }, { 이름: '채점_끝.json', 때: 끝때 });
  const x = 시험.판정(r.a, { 조작파일: rel });
  assert.equal(x.단계, '끝', '위 중간 줄의 「계속」을 쓴다');
  assert.equal(x.셈.갈래, '채택', x.줄들.join('\n')); assert.equal(x.적음, true);
  assert.equal(x.셈.분석.length, 39); assert.equal(x.셈.빠짐수[판of(칸들[0])], 1);
  assert.ok(!x.셈.분석.some((y) => y.편 === 'LAB_편00_mn_20261221' || y.편 === 'LAB_뒤에_mn_20261221'));
  const 글 = 시험.상태(r.a).join('\n');
  assert.match(글, /빠진 뒤 나간 편: LAB_편00/); assert.match(글, /뒤에 쓴 줄: 결과 2째 줄\(중간, 멈춤\)/); assert.match(글, /뒤에 쓴 줄: 배정 원장 42째 줄/);
  assert.match(글, /결과가 origin\/master와 다르다\. 올리지 않은 판정이 1줄 있다/); assert.doesNotMatch(글, /결과가 origin.*먼저 따라간다/); assert.match(글, /끝 판정: 「채택」/);
  // 줄 수가 같아도 서로 다른 판정이면 올리지 않은 줄과 받지 않은 줄을 모두 알린다
  const 적힌 = 읽기(path.join(r.a, 경로.결과)); 쓰기(r.a, 경로.결과, 적힌.trimEnd().split('\n').slice(1).map((l) => `${l}\n`).join(''));
  assert.match(시험.상태(r.a).join('\n'), /결과가 origin\/master와 다르다\. 올리지 않은 판정이 1줄 있다.* 먼저 따라간다/);
  쓰기(r.a, 경로.결과, '');
  assert.match(시험.상태(r.a).join('\n'), /결과가 origin\/master와 다르다\. 먼저 따라간다/);
  쓰기(r.a, 경로.결과, 적힌); assert.match(글, new RegExp(`\\[${판of(칸들[0])}\\] LAB_편00`)); assert.match(글, /7일 저장률\(중앙값\)/);
  fs.rmSync(path.join(r.a, 경로.결과)); 틀.git(r.a, ['checkout', '-q', '--', 경로.결과]);
  채점올리기(r.a, () => ['예', '예'], { 이름: '채점_끝.json', 때: 끝때 });
  const y = 시험.판정(r.a, { 조작파일: rel });
  assert.equal(y.적음, true); assert.equal(y.셈.갈래, '정하지 못함'); assert.match(y.셈.까닭, /조작 확인이 문턱에/);
  틀.올림(r.a, '끝 판정', { 때: 끝때 });
  assert.equal(시험.판정(r.a, { 조작파일: rel }).적음, false, '끝은 다시 적지 않는다');
  assert.throws(() => 시험.묶음(r.a), /끝났다/);
  assert.throws(() => 시험.배정(편만들기(r.a, 'LAB_끝뒤_mn_20261222'), 안부름), /시험이 끝났다/);
});

// ── 겹쳐 쓰기와 되돌리기 ────────────────────────────────────
test('덧붙이기: 올리기에 실패해 되돌릴 때 같은 사본에서 그사이 적힌 남의 줄은 남기고 내 줄만 뺀다', (t) => {
  for (const autocrlf of [false, true]) {
    const r = 틀.저장소(t, { 원장: [줄.빈칸(칸들[9])] }); const c = 틀.사본(r, 'c', { autocrlf });
    const 자리 = 원장자리(c); const eol = autocrlf ? '\r\n' : '\n';
    const dir = 편만들기(c, 'LAB_내편_mn_20261221');
    const 남 = 줄.빈칸(칸들[8]);
    for (const 결과 of [{ ok: false, 글: '잠금' }, { ok: true, 글: '올릴 것 없음' }]) {
      쓰기(c, 경로.원장, `${줄.빈칸(칸들[9])}${eol}`);
      assert.throws(() => 시험.배정(dir, { 지금, 올리기: () => { fs.appendFileSync(자리, `${남}${eol}`); return 결과; } }), /되돌렸다/);
      assert.equal(읽기(자리), `${줄.빈칸(칸들[9])}${eol}${남}${eol}`);
    }
    assert.deepEqual(셈.판줄들(읽기(path.join(dir, '기획.md'))), []);
  }
});

test('덧붙이기: 올리기에 실패하면 BOM만 있던 원장도, 합치다 만 표식이나 쓰다 만 줄이 남거나 있던 줄이 사라진 원장도 origin 값으로 돌아간다', (t) => {
  for (const [원글, 망치기] of [['\uFEFF', null], [`\uFEFF${줄.빈칸(칸들[9])}\r\n`, null], [줄.빈칸(칸들[9]), null], [`${줄.빈칸(칸들[9])}\n`, (f) => fs.writeFileSync(f, `<<<<<<< HEAD\n${읽기(f)}=======\n>>>>>>> x\n`)], [`${줄.빈칸(칸들[9])}\n`, (f) => fs.writeFileSync(f, 읽기(f).slice(0, -20))],
    [틀.이음([줄.빈칸(칸들[8]), 줄.빈칸(칸들[9])]), (f) => fs.writeFileSync(f, `${줄.빈칸(칸들[8])}\n`)], [틀.이음([줄.빈칸(칸들[8]), 줄.빈칸(칸들[9])]), (f) => fs.writeFileSync(f, 틀.이음([줄.빈칸(칸들[9]), 줄.빈칸(칸들[8])]))]]) {
    const r = 틀.저장소(t, { 원장: 원글 }); const dir = 편만들기(r.a, 'LAB_내편_mn_20261221');
    assert.throws(() => 시험.배정(dir, { 지금, 올리기: () => { if (망치기) 망치기(원장자리(r.a)); return { ok: false, 글: '잠금' }; } }), /되돌렸다/);
    assert.equal(읽기(원장자리(r.a)), 원글, JSON.stringify(원글.slice(0, 5)));
    assert.equal(시험.배정(dir, 끼움).새로, true, '막힌 까닭이 풀리면 바로 다시 받는다');
  }
});

test('덧붙이기: 원장에 적는 순간 같은 사본에서 남의 줄이 먼저 적혀도 지워지지 않는다', (t) => {
  const r = 틀.저장소(t, { 원장: [줄.빈칸(칸들[9])] }); const dir = 편만들기(r.a, 'LAB_내편_mn_20261221'); const 남 = 줄.빈칸(칸들[8]);
  const 원래 = fs.appendFileSync; let 번 = 0;
  t.mock.method(fs, 'appendFileSync', (자리, 글, ...z) => { if (자리 === 원장자리(r.a) && !번++) 원래(자리, `${남}\n`); return 원래(자리, 글, ...z); });
  const x = 시험.배정(dir, 끼움);
  assert.equal(x.새로, true); assert.equal(번, 1);
  assert.deepEqual(셈.원장풀기(틀.원격글(r, 경로.원장), 값).줄들.map((z) => z.칸), [칸들[9], 칸들[8], 칸들[0]]);
});

test('판정: 같은 사본에서 판정 둘이 함께 적어도 처음 줄이 남고 뒤에 적은 쪽이 그렇다고 알린다', (t) => {
  const r = 다나간저장소(t, { 때: 중간때, 칸수: 20 }); const { rel } = 채점올리기(r.a, 지킴, { 때: 중간때 });
  const 먼저 = 줄.결과('중간', '멈춤'); const 결과자리 = path.join(r.a, 경로.결과);
  const 원래 = fs.appendFileSync; let 번 = 0;
  t.mock.method(fs, 'appendFileSync', (자리, 글, ...z) => { if (자리 === 결과자리 && !번++) 원래(자리, `${먼저}\n`); return 원래(자리, 글, ...z); });
  const x = 시험.판정(r.a, { 조작파일: rel });
  assert.equal(번, 1); assert.equal(x.적음, false);
  assert.match(x.줄들.join('\n'), /먼저 적힌 중간 판정 「멈춤」이 있다.*뒤에 쓴 줄/); assert.doesNotMatch(x.줄들.join('\n'), /올려야 다른 사본/);
  const 줄들 = 읽기(결과자리).trimEnd().split('\n');
  assert.deepEqual([줄들.length, 줄들[0]], [2, 먼저]); assert.equal(셈.결과풀기(읽기(결과자리)).중간.갈래, '멈춤');
});

test('게시결과.json의 꼴: JSON이지만 「판」이 목록이 아니거나 판이 객체가 아니면 나가지 않은 것으로 보지 않고 멈춘다', (t) => {
  const 편 = 'LAB_꼴_mn_20261221'; const 판 = 게시({ 게시물ID: ID(0) }).판[0];
  const 깨짐 = [{ 판: 판 }, { 판: [[판]] }, { 판: [{ ...판, 상태: ['게시됨'] }] }, { 판: [{ ...판, 계정: 3 }] }, [판], 'x', null];
  for (const v of 깨짐) assert.throws(() => 셈.게시결과읽기(JSON.stringify(v)), 셈.꼴오류, JSON.stringify(v));
  for (const 글 of [null, '{}', '{"판":[]}', '\uFEFF{"판":[{"계정":"lab-instagram"}]}']) assert.doesNotThrow(() => 셈.게시결과읽기(글), String(글));
  const r = 틀.저장소(t); const dir = 편만들기(r.a, 편, { 게시결과: 깨짐[0] });
  assert.throws(() => 시험.배정(dir, 안부름), /작업 사본의 게시결과\.json을 읽지 못해 나갔는지 모른다\(「판」이 목록이 아니다\)/);
  const q = 틀.저장소(t, { 원장: [줄.배정(칸들[0], 편)], 채우기: (a) => 편만들기(a, 편, { 게시결과: 깨짐[0] }) });
  for (const f of [() => 시험.빠짐(q.a, 편, '까닭', 안부름), () => 시험.판정(q.a)]) assert.throws(f, /「판」이 목록이 아니다/);
  assert.match(시험.상태(q.a, { 지금 }).join('\n'), /읽지 못한 파일: LAB_꼴_mn_20261221\/게시\/게시결과\.json/);
  fs.rmSync(path.join(dir, '게시', '게시결과.json'));
  쓰기(r.a, `${경로.편뿌리}/${편}/게시/준비.json`, '{"판":{"계정":"lab-instagram"}}');
  assert.throws(() => 시험.배정(dir, 안부름), /준비\.json의 꼴이 틀렸다\(「판」이 목록이 아니다\)/);
});

test('같은 말: 띄어쓰기 · 문장부호 · 그림 글자만 다르면 같고, 소리 내어 읽는 기호나 숫자 사이의 부호가 바뀌면 다르다', () => {
  for (const [a, b] of [['어디가 아프세요?', '어디가  아프세요'], ['와아~!', '와아～'], ['하아…', '하아'], ['안녕👋🏻', '안녕'], ['진짜!? ❤️', '진짜'], ['네, 맞아요.', '네 맞아요'], ['1 + 1 주세요', '1+1 주세요'], ['3:00에 봐요', '3 : 00에 봐요!']]) assert.ok(셈.같은말([a], [b]), `${a} = ${b}`);
  for (const [a, b] of [['1+1 주세요', '11 주세요'], ['50% 세일이에요', '50 세일이에요'], ['3:00에 봐요', '300에 봐요'], ['1~2개 주세요', '12개 주세요'], ['1.5층이에요', '15층이에요'], ['₩500이에요', '500이에요'], ['농도는 5‰예요', '농도는 5예요'], ['1/2 주세요', '12 주세요'], ['24/7이에요', '247이에요'], ['A/B예요', 'AB예요'], ['5§예요', '5예요'], ['A&B 주세요', 'AB 주세요'], ['가요', '나요']]) assert.ok(!셈.같은말([a], [b]), `${a} ≠ ${b}`);
  // 한 글자로 된 단위 기호는 그림 글자가 아니라 읽는 말이다
  for (const [a, b] of [['500㎖ 주세요', '500㎎ 주세요'], ['500㎖ 주세요', '500 주세요'], ['37℃예요', '37℉예요'], ['2㎏이에요', '2㎞이에요'], ['30°예요', '30예요'], ['-5도예요', '5도예요'], ['3,5번이에요', '35번이에요']]) assert.ok(!셈.같은말([a], [b]), `${a} / ${b}`);
  for (const [a, b] of [['500㎖ 주세요', '500ml 주세요'], ['노래해요♪♬', '노래해요'], ['몽골🇲🇳 사람', '몽골 사람'], ['최고★☆', '최고'], ['１２시', '12시'], ['3,000원이에요', '3000원이에요'], ['1,234,567원', '1234567원']]) assert.ok(셈.같은말([a], [b]), `${a} / ${b}`);
  assert.ok(셈.같은말(['가요', '나요'], ['나요!', '가요'])); assert.ok(!셈.같은말(['가요', '나요'], ['가요']));
});

test('첫 칸 글: 칸표에 1번 칸이 없으면 다른 칸의 말을 대신 쓰지 않는다', () => {
  const 글 = 틀.기획글({});
  assert.match(셈.첫칸말(글), /어디가 아프세요/);
  assert.equal(셈.첫칸말(글.replace(/^\| 1 \|.*\n/m, '')), '');
});

// ── 상태와 명령 ─────────────────────────────────────────────
test('상태: 드러낼 것을 한 줄씩 보이고, 받지 않은 칸의 판과 저장률은 숨긴다', (t) => {
  const 편 = (x) => `LAB_${x}_mn_20261221`;
  const r = 틀.저장소(t, { 원장: [줄.배정(칸들[0], 편('폴더없음')), 줄.배정(칸들[1], 편('판줄틀림')), 줄.배정(칸들[1], 편('늦음')), 줄.배정(칸들[3], 편('빠진뒤나감')), 줄.빠짐(편('빠진뒤나감')), 줄.배정(칸들[4], 편('버린편')), 줄.빠짐(편('버린편'))], 채우기: (a) => {
    편만들기(a, 편('판줄틀림'), { 판: 판of(칸들[1]) === '가' ? '나' : '가' });
    편만들기(a, 편('빠진뒤나감'), { 게시결과: 게시() });
    편만들기(a, 편('판없이나감'), { 슬롯: 칸들[6], 게시결과: 게시({ 시각: new Date(셈.칸ms(칸들[6])).toISOString() }) });
    편만들기(a, 편('다른시각'), { 슬롯: '2026-12-26(토) 21:00', 게시결과: 게시({ 시각: '2026-12-26T21:00:00+09:00' }) });
  } });
  쓰기(r.a, 경로.원장, 읽기(원장자리(r.a)) + `${줄.빈칸(칸들[8])}\n`);
  const 줄들 = 시험.상태(r.a, { 지금 }); const 글 = 줄들.join('\n');
  for (const x of [/뒤에 쓴 줄: 배정 원장 3째 줄/, /원장 편의 폴더가 없다: LAB_폴더없음/, /빠진 뒤 나간 편: LAB_빠진뒤나감/, /판 없이 시험 칸에 나간 편: LAB_판없이나감.*주인 없음/, /판 줄이 원장과 다른 편: LAB_판줄틀림/, /배정 원장이 origin\/master와 다르다/, /시험 밖 편 2: .*LAB_다른시각/, /중간 판정까지 남은 칸 17/, /끝 판정까지 남은 칸 37/]) assert.equal(줄들.filter((l) => x.test(l)).length, 1, `${x}\n${글}`);
  assert.doesNotMatch(글, /폴더가 없다: LAB_버린편|나간 편: LAB_다른시각/);
  const 칸줄 = 줄들.filter((l) => /^\s*\d+ 20/.test(l));
  assert.equal(칸줄.length, 40);
  // 주인 없는 칸의 줄은 글자 그대로 이것뿐이다(판이 어떤 표기로도 새지 않는다)
  assert.deepEqual(칸줄.slice(9), 칸들.slice(9).map((k, i) => `${i + 10} ${k} 주인 없음, 기다림`));
  assert.equal(칸줄[1], ` 2 ${칸들[1]} LAB_판줄틀림_mn_20261221, 아직 안 나감, 기다림`);
  // 판별 숫자는 말로도 내지 않는다
  assert.doesNotMatch(글, /저장률\(|가 \d|나 \d|\bR \d/);
});

test('상태: 두 판에 7일 관측이 들어온 뒤에도 끝 판정 전에는 판별 저장률과 받지 않은 칸의 판을 보이지 않는다', (t) => {
  const r = 다나간저장소(t, { 때: 중간때, 칸수: 20 });
  const 글 = 시험.상태(r.a, { 지금: new Date(셈.칸ms(칸들[30])) }).join('\n');
  assert.equal((글.match(/7일 관측 있음/g) || []).length, 20);
  assert.match(글, /판별 저장률은 끝 판정 전까지 보이지 않는다/);
  assert.doesNotMatch(글, /저장률\(|가 \d|나 \d|\bR \d|\[[가나]\]/);
  // 보이는 줄을 통째로 견준다: 판이나 판별 숫자가 어떤 말로 붙어도 깨진다
  assert.deepEqual(글.split('\n').slice(1), [
    ...칸들.map((k, i) => `${String(i + 1).padStart(2)} ${k} ${i < 20 ? `LAB_편${String(i).padStart(2, '0')}_mn_20261221, 나감, 7일 관측 있음` : '주인 없음, 기다림'}`),
    '중간 판정까지 남은 칸 0', '끝 판정까지 남은 칸 20', '받지 않은 칸의 판과 판별 저장률은 끝 판정 전까지 보이지 않는다.',
    '칸 시각이 지났는데 주인이 없는 칸: 11', '드러낼 것 없음',
  ]);
});

test('상태: 원장이나 결과 파일이 한쪽에만 있으면 빈 파일과 같게 보지 않고, origin의 결과가 깨졌으면 그렇다고 알린다', (t) => {
  const r = 틀.저장소(t); const 본 = () => 시험.상태(r.a).join('\n');
  assert.match(본(), /드러낼 것 없음/);
  쓰기(r.a, 경로.결과, ''); assert.match(본(), /작업 사본의 결과가 origin\/master와 다르다/); fs.rmSync(path.join(r.a, 경로.결과));
  fs.rmSync(원장자리(r.a)); assert.match(본(), /작업 사본의 배정 원장이 origin\/master와 다르다/); 쓰기(r.a, 경로.원장, '');
  const b = 틀.사본(r, 'b'); 쓰기(b, 경로.결과, 'null\n'); 틀.올림(b, '깨진 결과');
  assert.match(본(), /origin과 견주지 못했다: origin\/master의 결과를 읽지 못했다/);
});

test('상태: 게시 성과 원장 본 파일이 없으면 빈 원장으로 읽지 않고 알린다', (t) => {
  const r = 틀.저장소(t); assert.doesNotMatch(시험.상태(r.a).join('\n'), /게시 성과 원장을 펼치지 못했다/);
  fs.rmSync(path.join(r.a, 경로.게시성과));
  assert.match(시험.상태(r.a).join('\n'), /게시 성과 원장을 펼치지 못했다: docs\/_ops\/게시성과\.jsonl이 없다/);
});

test('명령: 끝 코드와 잘못 쓴 인자', (t) => {
  const r = 틀.저장소(t); const 출 = []; const 오 = [];
  t.mock.method(console, 'log', (x) => 출.push(x)); t.mock.method(console, 'error', (x) => 오.push(x));
  const 부름 = (...a) => 시험.main(a, { root: r.a, ...끼움 });
  for (const a of [[], ['없는명령'], ['배정'], ['빈칸', 칸들[0], '--까닭'], ['판정', '--바탕', ''], ['판정', '--조작', ' '], ['판정', '--단계', '끝'], ['toString'], ['빈칸', '2026-12-27(일)', '21:00', '--까닭', 'x']]) assert.equal(부름(...a), 2, a.join(' '));
  const dir = 편만들기(r.a, 'LAB_명령_mn_20261221');
  assert.equal(부름('배정', dir), 0); assert.match(출.at(-1), /판은 「[가나]」이다/);
  assert.equal(부름('빠짐', 'LAB_명령_mn_20261221', '--까닭', '소재를 바꿨다'), 0);
  assert.equal(부름('빈칸', 칸들[1], '--까닭', '시간표가 바뀌었다'), 0);
  assert.equal(부름('빈칸', 칸들[1], '--까닭', '시간표가 바뀌었다'), 1); assert.match(오.at(-1), /^멈춤: /);
  assert.equal(부름('상태'), 0); assert.equal(부름('판정'), 0); assert.equal(부름('묶음'), 1);
});

test('상태: 등록되지 않은 시각으로 기획한 볼 편, 게시됨인데 주소와 ID가 없는 편, 칸 시각이 지났는데 주인이 없는 칸의 수를 한 줄씩 보인다', (t) => {
  const 받은 = 'LAB_받은_mn_20261221'; const 엇시 = 'LAB_엇시_mn_20261221'; const 수요 = 'LAB_수요_mn_20261221';
  const r = 틀.저장소(t, { 원장: [줄.배정(칸들[0], 받은), 줄.빈칸(칸들[1])], 채우기: (a) => {
    편만들기(a, 받은, { 판: 판of(칸들[0]), 게시결과: 게시() });
    편만들기(a, 엇시, { 슬롯: '2026-12-28(월) 20:00' });
    편만들기(a, 수요, { 슬롯: '2026-12-30(수) 13:00' });
  } });
  const 본 = (때) => 시험.상태(r.a, { 지금: new Date(때) }).join('\n');
  const 줄들 = 본('2027-01-01T13:00:00+09:00');
  assert.match(줄들, /- 시험 칸 날짜에 등록되지 않은 시각으로 기획한 볼 편: LAB_엇시_mn_20261221\(슬롯 「2026-12-28\(월\) 20:00」의 시각 20:00는/);
  assert.match(줄들, /- 시험 칸 날짜에 등록되지 않은 시각으로 기획한 볼 편: LAB_수요_mn_20261221/, '수요일 13:00도 등록되지 않은 시각');
  assert.match(줄들, /- 게시됨인데 주소와 ID가 없다: LAB_받은_mn_20261221\(칸 2026-12-27\(일\) 13:00/);
  // 12-27 13:00 ~ 1-01 13:00(포함): 12-27 · 28 · 29 · 31 둘씩, 수요일 12-30은 21:00 하나, 1-01은 13:00 하나 → 10칸, 주인 있는 둘을 뺀 8
  assert.match(줄들, /칸 시각이 지났는데 주인이 없는 칸: 8$/m);
  assert.match(본('2027-01-01T12:59:59+09:00'), /칸 시각이 지났는데 주인이 없는 칸: 7$/m, '칸 시각 바로 앞');
  assert.match(본('2026-12-27T12:59:59+09:00'), /칸 시각이 지났는데 주인이 없는 칸: 0$/m);
  assert.doesNotMatch(줄들, /판 없이 시험 칸에 나간 편/);
});
