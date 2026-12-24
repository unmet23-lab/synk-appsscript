'use strict';
// 수요 스캔 · 카본 조사(tools/수요스캔/카본조사.js) — 네트워크 · 브라우저 없이 순수 함수만 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const 카 = require('../tools/수요스캔/카본조사.js');

const 시 = (s) => Date.parse(`${s}+09:00`);

test('회차 기간 — 끝은 그 회차 시각, 24시간 앞이 시작, 앞 회차는 하루 세 번 가운데 바로 앞', () => {
  const a = 카.회차기간('2026-11-27', '08');
  assert.equal(a.끝, 시('2026-11-27T08:00:00'));
  assert.equal(a.시작, 시('2026-11-26T08:00:00'));
  assert.equal(a.앞회차, 시('2026-11-26T20:00:00'));
  assert.equal(a.기간시작, '2026년 11월 26일 08시');
  assert.equal(a.앞회차글, '2026년 11월 26일 20시 회차');
  assert.equal(카.회차기간('2026-11-27', '14').앞회차, 시('2026-11-27T08:00:00'));
  assert.equal(카.회차기간('2026-11-27', '20').앞회차, 시('2026-11-27T14:00:00'));
  const t = 카.회차기간('2026-11-27', '시험');
  assert.equal(t.꼴, '08', '시험 회차는 08 꼴');
  assert.equal(카.회차기간('2026-11-27', '시험', '20').꼴, '20');
  assert.throws(() => 카.회차기간('11-27', '08'), /날짜/);
  assert.throws(() => 카.회차기간('2026-11-27', '시험', '09'), /꼴/);
  assert.throws(() => 카.회차기간('2026-11-27', '../x'), /회차 이름/);
});

test('회차 기간 — 보내는 날이면 끝은 보내는 시각(분까지), 지난 날짜는 회차 시각', () => {
  const 늦게 = 카.회차기간('2026-11-30', '08', undefined, 시('2026-11-30T11:34:27'));
  assert.equal(늦게.끝, 시('2026-11-30T11:34:00'));
  assert.equal(늦게.시작, 시('2026-11-29T11:34:00'));
  assert.equal(늦게.기간끝, '2026년 11월 30일 11시 34분');
  assert.equal(늦게.앞회차글, '2026년 11월 29일 20시 회차', '앞 회차는 회차 시각 그대로');
  const 정각 = 카.회차기간('2026-11-30', '14', undefined, 시('2026-11-30T14:00:10'));
  assert.equal(정각.기간끝, '2026년 11월 30일 14시');
  const 지난날 = 카.회차기간('2026-11-29', '20', undefined, 시('2026-11-30T09:00:00'));
  assert.equal(지난날.끝, 시('2026-11-29T20:00:00'), '지난 날짜를 마저 보내면 회차 시각');
});

test('지시문 채우기 — 「## 보낼 글」 뒤만, 한 줄로, 자리를 다 채우고, 남으면 멈춘다', () => {
  const 틀 = '# 틀\n\n설명 {{안채움}}\n\n## 보낼 글\n\n첫 줄 {{기간시작}}부터\n\n둘째 줄 {{기간끝}}까지. {{앞회차}}\n';
  const 글 = 카.지시문채우기(틀, { 기간시작: 'A', 기간끝: 'B', 앞회차: 'C' });
  assert.equal(글, '첫 줄 A부터 둘째 줄 B까지. C');
  assert.ok(!/\n/.test(글), '줄바꿈이 없어야 한다(입력창이 문단을 따로 센다)');
  assert.throws(() => 카.지시문채우기(틀, { 기간시작: 'A' }), /채우지 못한 자리/);
  assert.throws(() => 카.지시문채우기('본문만', {}), /보낼 글/);
  assert.throws(() => 카.지시문채우기('## 보낼 글\nDeep Research로 찾아 줘', {}), /영어 이름/);
  assert.throws(() => 카.지시문채우기(`## 보낼 글\n${'가'.repeat(4001)}`, {}), /4000자/);
});

test('실제 틀 파일 — 채우면 4,000자 안 한 줄이고 꼭 들어갈 말이 있다', () => {
  const 틀 = fs.readFileSync(카.틀경로, 'utf8');
  const g = 카.회차기간('2026-11-27', '08');
  const 글 = 카.지시문채우기(틀, { 기간시작: g.기간시작, 기간끝: g.기간끝, 앞회차: g.앞회차글, 날짜: '2026-11-27', 회차: '08' });
  assert.ok(글.length < 4000 && 글.length > 500, `${글.length}자`);
  for (const 말 of ['10만', '인스타그램', '유튜브', '틱톡', 'X', '확인 못 함', '지어내지', '뉴스', '광고', '따라 할 한 가지', '2026년 11월 26일 08시', '2026년 11월 27일 08시']) assert.ok(글.includes(말), `「${말}」이 없다`);
});

const 덩이 = (o) => ({ n: 19208, tables: 6, heads: 7, newwin: 0, text: '보고서 본문 표가 있다', ...o });

test('보고서 덩이 판정 — 표나 제목 셋 넘게, 새 창 스무 줄 안, 진행 문구 · 지시문 없음, 6천 자 넘게', () => {
  assert.equal(카.보고서인가(덩이()), true);
  assert.equal(카.보고서인가(덩이({ tables: 0, heads: 4 })), true, '표 없이 제목 넷');
  assert.equal(카.보고서인가(덩이({ tables: 0, heads: 3 })), false, '제목 셋은 「셋 넘게」가 아니다');
  assert.equal(카.보고서인가(덩이({ newwin: 134 })), false, '참고 사이트 목록을 품은 덩이(11-02 immersive-panel)');
  assert.equal(카.보고서인가(덩이({ n: 3305 })), false, '지시문 · 계획만(10-26 4번 3,305자)');
  assert.equal(카.보고서인가(덩이({ text: '… 심층 분석하고 정리하고 있습니다 …' })), false, '조사 과정 기록(10-27 2번)');
  assert.equal(카.보고서인가(덩이({ text: '말씀하신 내용 AI를 처음 써 보는 한국 사람이 오늘 바로 따라 해 볼 거리를 고르려고 합니다 …' }), 'AI를처음써보는한국사람이오늘바로따라해볼거리를'), false, '지시문을 품은 대화 전체');
});

test('끝남 판정 — 받음 · 불완전 · 버림 · 도는중', () => {
  const 보낸때 = 시('2026-11-27T08:00:00');
  const 지금 = 보낸때 + 30 * 60_000;
  // 11-02 실물 꼴: 대화 전체(main · 새 창 135) · 패널(새 창 134) · message-content(표 6, 새 창 0)
  const 화면 = { 덩이들: [덩이({ n: 46121, newwin: 135 }), 덩이({ n: 43214, newwin: 134 }), 덩이({ n: 19208 })], 멈춤: false, 진행: true, 시작중만: false };
  const r = 카.끝남판정(화면, 보낸때, 지금);
  assert.equal(r.상태, '받음', '진행 문구는 지난 기록에도 남으니 멈춤 단추가 없고 보고서 덩이가 있으면 받음');
  assert.equal(r.보고서.n, 19208);
  assert.equal(카.끝남판정({ ...화면, 멈춤: true }, 보낸때, 지금).상태, '불완전', '보고서를 쓰는 중');
  const 도는 = { 덩이들: [덩이({ n: 2900, tables: 0, heads: 0 })], 멈춤: true, 진행: true, 시작중만: true };
  assert.equal(카.끝남판정(도는, 보낸때, 보낸때 + 10 * 60_000).상태, '도는중', '보낸 지 10분 — 버림시간(20분) 안');
  assert.equal(카.끝남판정(도는, 보낸때, 보낸때 + 20 * 60_000 + 1).상태, '버림', '「조사 시작 중」만 20분 넘게(12-06 빠른 실패 — 옛 2시간)');
  assert.equal(카.끝남판정(도는, 보낸때, 보낸때 + 19 * 60_000).상태, '도는중', '20분 안이면 아직 기다린다');
  assert.equal(카.끝남판정({ ...도는, 시작중만: false }, 보낸때, 보낸때 + 5 * 3600_000).상태, '도는중', '사이트를 모으는 중이면 오래여도 버리지 않는다');
  // 12-01: 마지막 답이 Gemini 오류 문장뿐이면 기다리지 않고 닫는다(보고서가 있으면 보고서가 먼저)
  const 오류 = { 덩이들: [], 멈춤: false, 진행: false, 시작중만: false, 오류: '오류가 발생한 것 같습니다. 다른 작업을 도와드릴까요?' };
  const 닫음 = 카.끝남판정(오류, 보낸때, 지금);
  assert.equal(닫음.상태, 'Gemini오류');
  assert.match(닫음.까닭, /오류가 발생한 것 같습니다/);
  assert.equal(카.끝남판정({ ...오류, 멈춤: true }, 보낸때, 지금).상태, '도는중', '멈춤 단추가 살아 있으면 아직 쓰는 중');
  assert.equal(카.끝남판정({ ...화면, 오류: '오류가 발생했습니다.' }, 보낸때, 지금).상태, '받음');
  const 이상 = { 덩이들: [덩이({ n: 8000, tables: 0, heads: 1 })], 멈춤: false, 진행: false, 시작중만: false };
  const x = 카.끝남판정(이상, 보낸때, 지금);
  assert.equal(x.상태, '불완전', '끝난 모양인데 보고서 조건을 못 채우면 불완전으로 남긴다');
  assert.equal(카.끝남판정({ 덩이들: [], 멈춤: false, 진행: false }, 보낸때, 지금).상태, '도는중', '덩이가 없으면 아직(패널이 안 열림)');
});

test('보낸목록 읽기 — 같은 날짜 · 회차는 뒤 줄이 덮고, 깨진 줄은 건너뛴다', () => {
  const 글 = [
    JSON.stringify({ 날짜: '2026-11-27', 회차: '08', 상태: '보냄', 대화: 'https://gemini.google.com/u/2/app/abc123', 계정: '시험계정', 보낸때: '2026-11-26T23:05:00Z' }),
    '{깨짐',
    '',
    JSON.stringify({ 날짜: '2026-11-27', 회차: '14', 상태: '보내기 전 실패' }),
    JSON.stringify({ 날짜: '2026-11-27', 회차: '08', 상태: '받음', 글자: 20000 }),
  ].join('\n');
  const 표 = 카.보낸목록읽기(글);
  assert.equal(표.size, 2);
  const a = 표.get('2026-11-27|08');
  assert.equal(a.상태, '받음');
  assert.equal(a.대화, 'https://gemini.google.com/u/2/app/abc123', '앞 줄의 대화 주소는 남는다');
  assert.equal(a.글자, 20000);
  assert.equal(카.읽을만한가(a), false);
  assert.equal(카.읽을만한가({ 상태: '보냄', 대화: 'x/app/1' }), true);
  assert.equal(카.읽을만한가({ 상태: '보냄' }), false, '주소가 없으면 못 읽는다');
});

test('보내도 되나 — 같은 회차 다시 안 보냄 · 도는 대화 넷이면 안 보냄 · 보내기 전 실패와 버림은 다시', () => {
  const 지금 = Date.parse('2026-11-27T05:00:00Z');
  const 줄 = (회차, 상태, 시간전 = 1) => JSON.stringify({ 날짜: '2026-11-27', 회차, 상태, 계정: '시험계정', 대화: 'u/app/1', 보낸때: new Date(지금 - 시간전 * 3600_000).toISOString() });
  let 표 = 카.보낸목록읽기([줄('08', '보냄')].join('\n'));
  assert.equal(카.보내도되나(표, '2026-11-27', '08', '시험계정', 지금).된다, false);
  assert.equal(카.보내도되나(표, '2026-11-27', '08', '시험계정', 지금).이미, true);
  assert.equal(카.보내도되나(표, '2026-11-27', '14', '시험계정', 지금).된다, true);
  for (const s of ['계획기다림', '받음', '불완전', '보냄모름', '거절', '한도']) assert.equal(카.보내도되나(카.보낸목록읽기(줄('08', s)), '2026-11-27', '08', '', 지금).된다, false, s);
  for (const s of ['보내기 전 실패', '버림']) assert.equal(카.보내도되나(카.보낸목록읽기(줄('08', s)), '2026-11-27', '08', '', 지금).된다, true, s);
  표 = 카.보낸목록읽기([줄('a', '보냄'), 줄('b', '계획기다림'), 줄('c', '보냄모름'), 줄('d', '불완전')].join('\n'));
  assert.equal(카.도는대화수(표, '시험계정', 지금), 4);
  const r = 카.보내도되나(표, '2026-11-27', '14', '시험계정', 지금);
  assert.equal(r.된다, false);
  assert.match(r.까닭, /넷|4개/);
  표 = 카.보낸목록읽기([줄('a', '보냄', 7), 줄('b', '보냄'), 줄('c', '받음'), 줄('d', '보냄')].join('\n'));
  assert.equal(카.도는대화수(표, '시험계정', 지금), 2, '여섯 시간 넘은 것 · 받은 것은 세지 않는다');
  assert.equal(카.도는대화수(표, '다른계정', 지금), 0, '다른 계정은 세지 않는다');
});

test('실행기 출력 → 보낸목록 상태', () => {
  const 출력 = (...줄들) => 줄들.map((o) => `[log] ${JSON.stringify(o)}`).join('\n');
  const u = 'https://gemini.google.com/u/2/app/0f1e2d3c';
  assert.deepEqual(카.단계들('잡소리\n' + 출력({ step: '시작' }) + '\n{"step":"잘림'), [{ step: '시작' }]);
  let r = 카.보내기결과(카.단계들(출력({ step: '누름' }, { step: '보냄', url: u }, { step: '연구시작', url: u, 제목: 'AI 초보 주제 조사' })), true);
  assert.deepEqual([r.상태, r.대화, r.제목], ['보냄', u, 'AI 초보 주제 조사']);
  r = 카.보내기결과(카.단계들(출력({ step: '누름' }, { step: '보냄', url: u }, { step: '계획기다림', url: u, why: '3분' })), true);
  assert.equal(r.상태, '계획기다림');
  r = 카.보내기결과(카.단계들(출력({ step: '모드' }, { step: '실패', kind: '실패', why: '보내기 직전 딥리서치 칩이 없음' })), false);
  assert.equal(r.상태, '보내기 전 실패', '누르기 전 실패는 다시 보내도 된다');
  r = 카.보내기결과(카.단계들(출력({ step: '누름' }, { step: '실패', kind: '거절', why: '딥리서치 거절', url: u })), true);
  assert.deepEqual([r.상태, r.막힘], ['거절', true]);
  r = 카.보내기결과(카.단계들(출력({ step: '누름' }, { step: '실패', kind: '오류', why: 'CDP 끊김' })), true);
  assert.equal(r.상태, '보냄모름', '누른 뒤 실패는 다시 보내지 않는다');
  r = 카.보내기결과([], true);
  assert.equal(r.상태, '보냄모름', '출력이 없어도 보냄 표시가 남았으면');
  r = 카.보내기결과(카.단계들(출력({ step: '실패', kind: 'sorry', why: 'sorry' })), false);
  assert.deepEqual([r.상태, r.sorry, r.막힘], ['보내기 전 실패', true, true]);
  r = 카.보내기결과(카.단계들(출력({ step: '실패', kind: '한도', why: '한도' })), false);
  assert.deepEqual([r.상태, r.막힘], ['보내기 전 실패', true]);
});

test('페이지 글 — 판단 함수가 소스째 붙어 페이지 쪽에서 같은 판정을 한다', async () => {
  const 글 = 카.판단머리();
  for (const 이름 of ['글정규화', '카본인가', '수준순위', '가장높은수준', '카본모드맞나', '보고서인가', '끝남판정', '진행꼴', '버림시간']) assert.match(글, new RegExp(`const ${이름} = `));
  // 붙인 소스만으로 돌려 본다(아르곤웹 · Node 모듈 없이)
  const f = new Function(`${글}\nreturn { 끝남판정, 카본모드맞나, 작업탭그리기 };`)();
  const 호출 = [];
  await f.작업탭그리기({ cdp(method) { 호출.push(method); } });
  assert.deepEqual(호출, ['Page.captureScreenshot']);
  assert.equal(f.끝남판정({ 덩이들: [덩이()], 멈춤: false }, 0, 1).상태, '받음');
  assert.equal(f.카본모드맞나('모드 선택 도구 열기, 현재 카본 높음 모드 사용 중', '높음'), true);
  assert.equal(f.카본모드맞나('모드 선택 도구 열기, 현재 Argon 높음 모드 사용 중', '높음'), false);
  for (const p of [카.보내기글, 카.읽기글]) assert.ok(fs.existsSync(p), p);
});

test('보고서 파일 글 — 머리(대화 · 계정 · 기간)와 본문 · 출처', () => {
  const g = 카.보고서글({ 날짜: '2026-11-27', 회차: '08', 대화: 'https://gemini.google.com/u/2/app/abc', 계정: '시험계정', 줄: 'gemini-a', 보낸때: '2026-11-26T23:05:00Z', 기간: 'A ~ B' }, '## 표 1\n\n| a |', ['https://x.example/1']);
  assert.match(g, /^# 카본 조사 2026-11-27 08 회차/);
  assert.match(g, /대화: https:\/\/gemini\.google\.com\/u\/2\/app\/abc/);
  assert.match(g, /보낸 때 2026-11-27 08:05:00/);
  assert.match(g, /## 표 1/);
  assert.match(g, /- https:\/\/x\.example\/1/);
});

test('인자 — 값이 빠지면 멈춘다', () => {
  assert.deepEqual(카.parseArgs(['읽기', '--회차', '08', '--기다림', '30', '--밀린']), { _: ['읽기'], 회차: '08', 기다림: '30', 밀린: true });
  assert.throws(() => 카.parseArgs(['보내기', '--회차']), /값이 없다/);
});

test('페이지 스크립트에 넘기는 JOB — 머리에 적힌 칸과 쓰는 칸이 모두 값이다(꼬리 주석이 칸을 삼키지 않는다, 11-29)', () => {
  const 머리칸 = (파일) => {
    const m = /JOB = \{([^}]*)\}/.exec(fs.readFileSync(파일, 'utf8'));
    assert.ok(m, `${path.basename(파일)} 머리에 「JOB = { … }」 칸 목록이 없다`);
    return m[1].split(',').map((s) => s.trim().replace(/\(.*$/, '')).filter(Boolean);
  };
  const 쓰는칸 = (파일) => [...fs.readFileSync(파일, 'utf8').matchAll(/\bJ\.([A-Za-z가-힣_$][\w가-힣$]*)/g)].map((m) => m[1]);
  const 슬 = (p) => p.replace(/\\/g, '/');
  const 시험뿌리 = path.resolve('/시험/수요스캔');
  const 옛뿌리 = process.env.SYNK_SCAN_ROOT;
  process.env.SYNK_SCAN_ROOT = 시험뿌리;
  try {
    const 보 = 카.보내기일감({ 날짜: '2026-11-29', 회차: '20', 계정: '시험계정', u: 2, 지시문: '한 줄', 표시: path.join(시험뿌리, '표시.json') });
    const r = { 날짜: '2026-11-29', 회차: '20', 상태: '보냄', 보낸때: '2026-11-29T11:05:00Z' };
    const 읽 = 카.읽기일감(r, { 계정: '시험계정', u: 2 }, 'abc123');
    for (const [JOB, 파일] of [[보, 카.보내기글], [읽, 카.읽기글]]) {
      const 칸들 = new Set([...머리칸(파일), ...쓰는칸(파일)]);
      assert.ok(칸들.size >= 8, `${path.basename(파일)}의 칸을 못 읽었다`);
      for (const 칸 of 칸들) assert.notEqual(JOB[칸], undefined, `${path.basename(파일)}가 쓰는 JOB.${칸}이 비었다`);
    }
    assert.equal(읽.받을곳, 슬(path.join(시험뿌리, '2026-11-29', '카본조사_20.본문.tmp.md')));
    assert.equal(읽.받을곳, 슬(카.받을곳경로(r)), '받을곳은 한건읽기가 읽는 파일과 같다');
    assert.equal(읽.덩이폴더, 슬(path.join(시험뿌리, '2026-11-29', '카본조사_20_덩이')));
    assert.equal(읽.보낸때, Date.parse('2026-11-29T11:05:00Z'));
    assert.equal(읽.url, 'https://gemini.google.com/u/2/app/abc123');
    assert.equal(보.mark, 슬(path.join(시험뿌리, '표시.json')));
  } finally {
    if (옛뿌리 === undefined) delete process.env.SYNK_SCAN_ROOT; else process.env.SYNK_SCAN_ROOT = 옛뿌리;
  }
});

// 가짜 차례(python 한 장)로 읽기 고리만 돈다 — 브라우저 · 네트워크는 쓰지 않는다. python이 없으면 건너뛴다.
const 파이썬있음 = require('node:child_process').spawnSync('python', ['--version'], { windowsHide: true }).status === 0;
test('읽기 --밀린 — 다른 계정으로 보낸 대화는 건너뛰고 막지 않는다 · 이름을 대고 읽으면 막힘(12-01)', { skip: !파이썬있음 && 'python 없음' }, async () => {
  const os = require('node:os');
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '카본읽기-'));
  const 차례py = path.join(방, '차례.py');
  fs.writeFileSync(차례py, [
    'import sys',
    'a = sys.argv[2:]',
    "if a[0] == '줄들': print('[]')",
    "elif a[0] == '계정': print('gemini-d synk.yuh https://gemini.google.com/u/4/')",
    "else: print('ok')",
  ].join('\n'));
  const 뿌리 = path.join(방, '뿌리');
  fs.mkdirSync(뿌리, { recursive: true });
  fs.writeFileSync(path.join(뿌리, '카본조사_보낸목록.jsonl'), `${JSON.stringify({ 날짜: '2026-12-01', 회차: '소식-시험5', 꼴: '05', 상태: '보냄', 대화: 'https://gemini.google.com/u/9/app/4a0e959425d899a8', 계정: 'unmet22', 줄: 'gemini-e', u: 9, 보낸때: '2026-11-30T17:12:20.253Z' })}\n`);
  const 옛 = process.env.SYNK_CHARYE_PY;
  process.env.SYNK_CHARYE_PY = 차례py;
  const 글 = [];
  const 옛log = console.log;
  console.log = (...x) => { 글.push(x.join(' ')); };
  try {
    const 덮개 = { 뿌리: () => 뿌리, 줄: 'd', 함께셀목록: () => [] };
    const 밀린 = await 카.main(['읽기', '--밀린', '--날짜', '2026-12-01'], 덮개);
    const 이름댐 = await 카.main(['읽기', '--회차', '소식-시험5', '--날짜', '2026-12-01'], 덮개);
    console.log = 옛log;
    assert.equal(밀린, 0, `밀린 읽기는 막히지 않는다:\n${글.join('\n')}`);
    assert.ok(글.some((l) => /건너뜀 · .*unmet22/.test(l)), '건너뛴 까닭을 남긴다');
    assert.equal(이름댐, 3, '이름을 대고 읽으면 계정이 달라 막힘');
    const 기록 = fs.readFileSync(path.join(뿌리, '2026-12-01', '기록.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(기록[0].건너뜀, ['2026-12-01|소식-시험5']);
    assert.equal(기록[1].결과, '막힘');
  } finally {
    console.log = 옛log;
    카.설정쓰기(null);
    if (옛 === undefined) delete process.env.SYNK_CHARYE_PY; else process.env.SYNK_CHARYE_PY = 옛;
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('빠른 실패(12-06) — 「조사 시작 중」 버림은 기본 20분, 환경 변수로 바꾸고 페이지 쪽에도 같은 값이 붙는다', () => {
  assert.equal(카.버림시간, 20 * 60_000);
  assert.match(카.판단머리(), /const 버림시간 = 1200000;/);
  const { spawnSync } = require('node:child_process');
  const r = spawnSync(process.execPath, ['-e', `process.stdout.write(String(require(${JSON.stringify(path.resolve(__dirname, '..', 'tools', '수요스캔', '카본조사.js'))}).버림시간))`], { env: { ...process.env, SYNK_CARBON_ABANDON_MIN: '45' }, encoding: 'utf8' });
  assert.equal(r.stdout, String(45 * 60_000));
  const 글 = fs.readFileSync(path.resolve(__dirname, '..', 'tools', '수요스캔', '카본조사.js'), 'utf8');
  assert.match(글, /원문경로\(날짜, `보내기_\$\{회차\}`\), 15 \* 60_000/, '보내기 ego 상한 15분');
  assert.match(글, /Number\(o\.차례기다림 \|\| 15\) \* 60_000/, '차례 기다림 기본 15분');
});

test('「연구 시작」 — 보내기 · 읽기 모두 단추를 가운데로 끌어와 누르고, 미시작일 때만 한 번 더 누른다(12-06)', () => {
  for (const 파일 of [카.보내기글, 카.읽기글]) {
    const 글 = fs.readFileSync(파일, 'utf8');
    const 이름 = path.basename(파일);
    assert.match(글, /scrollIntoView\(\{ block: 'center', inline: 'center' \}\)/, `${이름}: 가운데 정렬`);
    // 가운데로 → 작업 탭 그리기 → 400ms → 클릭 순서
    const 몸 = 글.slice(글.indexOf('const 가운데로누름'));
    const [s, f, w, c] = ['scrollIntoView', 'await 작업탭그리기(page)', 'waitForTimeout(400)', "page.click('loc=css:[data-synk=\"go\"]'"].map((x) => 몸.indexOf(x));
    assert.ok(s >= 0 && s < f && f < w && w < c, `${이름}: 스크롤 → 작업 탭 그리기 → 400ms → 클릭 순서`);
    // 확인은 ~15초(1.5초 × 10), 재시도는 한 번만(가운데로누름 호출이 미시작 분기 안에 하나)
    assert.match(글, /for \(let i = 0; i < 10; i\+\+\) \{ await page\.waitForTimeout\(1500\)/, `${이름}: 15초 확인`);
    const 분기 = 글.slice(글.indexOf('연구시작 다시') - 1200, 글.indexOf('연구시작 다시') + 200);
    assert.match(분기, /if \(!(ok|됨)\) \{/, `${이름}: 미시작일 때만 다시`);
    assert.equal((글.match(/if \(남은단추\) await 가운데로누름\(\);/g) || []).length, 1, `${이름}: 재시도는 한 번`);
    assert.ok(!/while\s*\(!(ok|됨)\)/.test(글), `${이름}: 무한 재시도 없음`);
  }
  const 읽 = fs.readFileSync(카.읽기글, 'utf8');
  assert.match(읽, /if \(!됨\) \{[\s\S]{0,120}await fail\([^)]*진행 표시가 없음[^)]*"실패"\)/, '읽기는 두 번째도 미시작이면 실패로 넘긴다');
});

test('「연구 시작」 뒤 확인 — 보내기 · 읽기의 시작확인이 마지막 답의 오류답(용량 부족)을 보고 Gemini오류로 끝낸다(12-06 GA6)', () => {
  const 몸 = (글) => { const i = 글.indexOf('const 시작확인'); return 글.slice(i, 글.indexOf('return false;', i)); };
  const 보 = fs.readFileSync(카.보내기글, 'utf8');
  const 보몸 = 몸(보);
  assert.match(보몸, /const 답 = await 마지막답\(\);/, '보내기: 확인 루프 안에서 마지막 답을 읽는다');
  assert.match(보몸, /if \(!진행답 && 오류답\(답\)\) await fail\([^\n]*"Gemini오류", \{ url \}\)/, '보내기: 오류답이면 Gemini오류로 끝낸다(보냄모름이 아니라, 진행 문구가 함께 들면 진행)');
  assert.match(보몸, /if \(한도꼴\.test\(답\)\) await fail\([^\n]*"한도"/);
  assert.match(보몸, /if \(거절꼴\.test\(답\)\) await fail\([^\n]*"거절"/);
  assert.ok(보몸.indexOf('오류답(답)') < 보몸.indexOf('시작흔적.source'), '화면 전체 진행 표시를 보기 전에 마지막 답의 오류부터 본다');
  assert.equal((보.match(/await 시작확인\(url\)/g) || []).length, 2, '보내기: 두 번 모두 대화 주소를 넘긴다');
  const 읽 = fs.readFileSync(카.읽기글, 'utf8');
  const 읽몸 = 몸(읽);
  assert.match(읽, /const 오류답 = \(글\) =>[^\n]*서버 용량이 부족[^\n]*at capacity/, '읽기에도 보내기와 같은 오류답 꼴이 있다');
  assert.match(읽몸, /const 답 = await 마지막답\(\);\s*const 오류 = 시작흔적\.test\(답\) \? "" : 오류답\(답\);/, '읽기: 확인 루프 안에서 마지막 답을 보고, 진행 문구가 함께 들면 오류로 보지 않는다');
  assert.match(읽몸, /log\(\{ step: "판정", 상태: "Gemini오류", 까닭:/, '읽기: 일반 실패가 아니라 판정 Gemini오류로 남긴다');
  assert.ok(!/await fail\(/.test(읽몸), '읽기: 오류답은 fail(실패)로 넘기지 않는다');
  // 판정 줄이 끝 단계가 되어 카본조사.js가 Gemini오류(막힘)로 받는다
  const 출력 = (...줄들) => 줄들.map((o) => `[log] ${JSON.stringify(o)}`).join('\n');
  const 단 = 카.단계들(출력({ step: '열림' }, { step: '판정', 상태: 'Gemini오류', 까닭: '「연구 시작」 뒤 Gemini 오류 답: 서버 용량이 부족합니다.' }));
  const 끝 = 단.filter((s) => s.step === '판정' || s.step === '실패' || s.step === '연구시작').pop();
  assert.deepEqual([끝.step, 끝.상태], ['판정', 'Gemini오류']);
  // 보내기 쪽 실패 kind Gemini오류는 보냄모름이 아닌 Gemini오류로 적힌다
  const r = 카.보내기결과(카.단계들(출력({ step: '누름' }, { step: '보냄', url: 'https://gemini.google.com/u/2/app/0f1e' }, { step: '실패', kind: 'Gemini오류', why: '「연구 시작」 뒤 Gemini 오류 답 — 서버 용량이 부족합니다.', url: 'https://gemini.google.com/u/2/app/0f1e' })), true);
  assert.equal(r.상태, 'Gemini오류');
});

// 페이지 스크립트의 한 줄 정의(const 이름 = …;)를 꺼내 Node에서 같은 판정을 돌린다
function 정의꺼내기(파일, 이름들) {
  const 글 = fs.readFileSync(파일, 'utf8');
  const 줄 = 이름들.map((n) => { const m = new RegExp(`^const ${n} = .*;$`, 'm').exec(글); assert.ok(m, `${path.basename(파일)}: ${n}`); return m[0]; });
  return new Function(`${줄.join('\n')}\nreturn { ${이름들.join(', ')} };`)();
}

test('「연구 시작」 뒤 확인 — 진행 문구가 함께 든 오류 문구는 Gemini오류가 아니라 진행으로 통과한다(2차 GB5)', () => {
  const 섞임 = '일부 사이트에서 오류가 발생했지만 계속 조사하는 중입니다.';
  for (const 파일 of [카.보내기글, 카.읽기글]) {
    const { 시작흔적, 오류답 } = 정의꺼내기(파일, ['시작흔적', '오류답']);
    const 오류로봄 = (답) => !시작흔적.test(답) && Boolean(오류답(답));
    assert.ok(오류답(섞임), '오류 꼴은 맞지만');
    assert.equal(오류로봄(섞임), false, `${path.basename(파일)}: 진행 문구가 함께 들면 진행`);
    assert.equal(오류로봄('서버 용량이 부족합니다. 나중에 다시 시도해 보세요.'), true, `${path.basename(파일)}: 오류뿐이면 오류`);
  }
});

test('끝남 판정 — 실제 조사 진행 문구가 보이면 시작중만이 거짓이라 20분 넘어도 버리지 않는다(2차 GB1) · 보내기는 시작때를 남긴다', () => {
  const 읽 = fs.readFileSync(카.읽기글, 'utf8');
  const m = /const 시작중만 = (\/[^\n]*\/)\.test\(body\) && !(\/[^\n]*\/)\.test\(body\);/.exec(읽);
  assert.ok(m, '읽기.mjs 시작중만 줄');
  const 시작꼴 = new Function(`return ${m[1]};`)(), 진행꼴 = new Function(`return ${m[2]};`)();
  const 시작중만 = (body) => 시작꼴.test(body) && !진행꼴.test(body);
  assert.equal(시작중만('조사 시작 중'), true);
  for (const 문구 of ['조사 시작 중\n조사하는 중...', '조사 시작 중 연구 중...', '조사 시작 중 Researching', '조사 시작 중 심층 분석하고 정리하고 있습니다', '조사 시작 중 분석하고 정리하고 있습니다', '조사 시작 중 보고서를 작성하고 있습니다', '조사 시작 중 보고서를 만들고 있습니다']) {
    assert.equal(시작중만(문구), false, 문구);
  }
  const 보낸때 = 시('2026-11-27T08:00:00');
  const 도는 = { 덩이들: [], 멈춤: true, 진행: true, 시작중만: 시작중만('조사 시작 중 보고서를 작성하고 있습니다') };
  assert.equal(카.끝남판정(도는, 보낸때, 보낸때 + 60 * 60_000).상태, '도는중');
  // 보낸목록의 시작때가 있으면 읽기일감은 그것부터 잰다
  const 일 = 카.읽기일감({ 날짜: '2026-12-06', 회차: '05', 보낸때: '2026-12-06T00:00:00Z', 시작때: '2026-12-06T00:12:00Z' }, { 계정: 'a', u: 0 }, 'abc');
  assert.equal(일.보낸때, Date.parse('2026-12-06T00:12:00Z'));
  const 글 = fs.readFileSync(path.resolve(__dirname, '..', 'tools', '수요스캔', '카본조사.js'), 'utf8');
  assert.match(글, /시작때: 결과\.상태 === '보냄' \? new Date\(\)\.toISOString\(\) : null/, '보내기가 보냄이면 시작때를 적고 그 밖이면 앞 시작때를 비운다(r2 GA1)');
});

// ── 새 화면(12-17 a · e 줄)의 딥리서치 대화 ──
const { 새조사화면, h: 칸, 그림 } = require('./lib/제미나이새화면.js');
// 실물에서 뜬 구조를 옮긴 가짜 화면에서 읽기.mjs를 처음부터 끝까지 돌린다 — 화면에 없는 자리를 누르면 실물처럼 시간 초과로 던진다
async function 새조사읽기(화면, { 분 = 40, 제목 = '' } = {}) {
  const 폴더 = fs.mkdtempSync(path.join(require('node:os').tmpdir(), '카본조사_새화면_'));
  const JOB = { u: 2, account: 'acct', space: 's', profile: 'p', url: 'https://gemini.google.com/u/2/app/ab12', id: 'ab12', 제목, 지시문앞: '오늘조사할것을적은지시문', 보낸때: Date.now() - 분 * 60_000,
    받을곳: path.join(폴더, '본문.md'), 덩이폴더: path.join(폴더, '덩이'), shots: path.join(폴더, '그림'), piece: '시험', 계획기다림: false };
  const steps = [];
  const old = { taskSpace: globalThis.taskSpace, listTaskSpaces: globalThis.listTaskSpaces, JOB: globalThis.JOB, log: console.log };
  globalThis.listTaskSpaces = async () => [{ name: 's', profileId: 'p' }];
  globalThis.taskSpace = async () => ({ pages: async () => [], newPage: async () => 화면.page });
  console.log = (s) => steps.push(JSON.parse(s));
  try { await new ((async () => {}).constructor)(카.페이지글(카.읽기글, JOB))(); } finally { globalThis.taskSpace = old.taskSpace; globalThis.listTaskSpaces = old.listTaskSpaces; globalThis.JOB = old.JOB; console.log = old.log; }
  const 글 = fs.existsSync(JOB.받을곳) ? fs.readFileSync(JOB.받을곳, 'utf8') : null;
  fs.rmSync(폴더, { recursive: true, force: true });
  return { steps, 끝: steps.filter((s) => ['판정', '실패', '연구시작'].includes(s.step)).pop(), 글 };
}
const 인용 = (곳) => 칸('span', { 'data-hide-from-message-actions': '' }, 칸('button', { 'aria-label': `${곳}의 인용에 대한 소스 세부정보를 봅니다.` }, `${곳} + 8`));
const 새조사본문 = () => [
  칸('div', { id: 'section-0' }, 칸('h1', {}, 칸('span', {}, '오늘 따라 할 거리'))),
  칸('p', {}, 칸('span', {}, '막 가입한 사람도 ', 칸('b', {}, '돈 없이'), ' 쓸 수 있습니다. ', '긴 설명입니다. '.repeat(700)), 인용('help.openai.com')),
  칸('div', { id: 'section-1' }, 칸('h2', {}, '표 1. 인기 게시물')),
  칸('table', {}, 칸('thead', {}, 칸('tr', {}, ...['주제', '주소'].map((x) => 칸('th', {}, 칸('div', {}, 칸('p', {}, x)), 칸('span', { 'data-hide-from-message-actions': '' }, '칸막이'))))),
    칸('tbody', {}, 칸('tr', {}, 칸('td', {}, 칸('div', {}, 칸('p', {}, '첫째 문단'), 칸('p', {}, '둘째 문단', 인용('youtube.com')))), 칸('td', {}, 칸('a', { href: 'https://x.example/1' }, '원문'))))),
  칸('div', { 'data-hide-from-message-actions': '' }, 칸('button', { 'aria-label': '옵션 더보기' }, 그림('more_horiz'))),
  칸('h2', {}, '주제 둘'), 칸('h2', {}, '덧붙임'),
  칸('ol', {}, ...['카카오톡으로 시작하기', '사진 정리'].map((x, i) => 칸('li', {}, 칸('div', { 'data-hide-from-message-actions': '' }, 칸('span', {}, `${i + 1}.`)), 칸('p', {}, x), ...(i ? [] : [칸('div', {}, 칸('ul', {}, 칸('li', {}, 칸('p', {}, '문자로도 됩니다'))))])))),
];

test('새 화면(12-17) 읽기 — 끝난 조사는 카드를 눌러 판을 열고, 본문만 옛 화면과 같은 글로 받는다', async () => {
  const 화면 = 새조사화면({ 제목: 'AI 초보자 실습 주제 조사', 본문: 새조사본문(), 판늦음: 4 });
  const { 끝, 글 } = await 새조사읽기(화면);
  assert.deepEqual([끝.step, 끝.상태, 끝.표, 끝.제목], ['판정', '받음', 1, 'AI 초보자 실습 주제 조사'], JSON.stringify(끝));
  assert.deepEqual(화면.화.누름, ['Canvas에서 AI 초보자 실습 주제 조사 열기'], '카드만 누른다 — 꺼진 「연구 시작」은 건드리지 않는다');
  assert.match(글, /^# 오늘 따라 할 거리\n\n막 가입한 사람도 \*\*돈 없이\*\* 쓸 수 있습니다\. 긴 설명입니다\./);
  assert.match(글, /\| 주제 \| 주소 \|\n\|---\|---\|\n\| 첫째 문단 둘째 문단 \| \[원문\]\(https:\/\/x\.example\/1\) \|/);
  assert.match(글, /\n1\. 카카오톡으로 시작하기\n {2}- 문자로도 됩니다\n+2\. 사진 정리$/, '목록 번호는 한 번만, 안쪽 목록은 들여쓴다');
  assert.doesNotMatch(글, /help\.openai|youtube\.com|칸막이|more_horiz|소스 및 참조|Research Process|정리하고 있습니다|보고서 생성/, '인용 단추 · 칸막이 · 연구 과정 · 출처 목록은 보고서가 아니다');
  assert.deepEqual(끝.링크들, ['https://x.example/1']);
  assert.equal(화면.화.닫힘, true);
  // 짧은 보고서도 본문 자리에 든 것이면 받는다. 본문에 「Researching」 같은 진행 문구가 들어 있거나, 판 아래 연구 과정에 남은 「정리하고 있습니다」는 조사 중이라는 뜻이 아니다
  const 짧은 = 새조사화면({ 본문: [칸('h1', {}, '도서관 셋'), 칸('p', {}, 'Researching 도구를 썼습니다. ' + '짧은 설명입니다. '.repeat(120))] });
  const 짧 = await 새조사읽기(짧은);
  assert.deepEqual([짧.끝.상태, /^# 도서관 셋\n\nResearching 도구를 썼습니다/.test(짧.글)], ['받음', true], JSON.stringify(짧.끝));
  // 본문 자리를 끝내 못 찾으면(구글이 이름을 또 바꾼 때) 받았다고 하지 않는다. 연구 과정에 남은 진행 문구에 속아 「도는 중」으로 묻히지도 않고, 까닭이 남는 「불완전」이 되어 다음 회차가 다시 읽는다
  const 빈판 = await 새조사읽기(새조사화면({ 판늦음: 1000 }));
  assert.deepEqual([빈판.끝.상태, 빈판.끝.까닭], ['불완전', '진행 표시가 없는데 표 · 제목이 있는 보고서 덩이가 없다'], JSON.stringify(빈판.끝));
});

test('새 화면(12-17) 읽기 — 조사 중이면 카드도 단추도 누르지 않고 기다리고, 계획만 떴으면 「연구 시작」을 눌러 시작을 확인한다', async () => {
  const 도는 = 새조사화면({ 때: '조사중', 제목: '새 조사', 본문: 새조사본문() });
  const a = await 새조사읽기(도는, { 분: 90 });
  assert.deepEqual([a.끝.step, a.끝.상태, a.글, a.끝.제목], ['판정', '도는중', null, '새 조사'], '90분째 조사해도 버리지 않고, 제목은 그림 글자(progress_activity)가 아니다');
  assert.deepEqual(도는.화.누름, []);
  const 켜짐 = 새조사화면({ 때: '조사중', 단추켜짐: true });
  assert.equal((await 새조사읽기(켜짐, { 분: 5 })).끝.상태, '도는중');
  assert.deepEqual(켜짐.화.누름, [], '조사 카드가 있으면 단추가 눌리는 채 남아 있어도 다시 시작하지 않는다');
  const 계획 = 새조사화면({ 때: '계획' });
  const b = await 새조사읽기(계획, { 분: 15 });
  assert.equal(b.끝.step, '연구시작', JSON.stringify(b.끝));
  assert.deepEqual([계획.화.누름, 계획.화.때], [['연구 시작'], '조사중']);
});

test('새 화면(12-17) 읽기 — 계획이 안 나온 채 「생각하는 중…」이면 20분까지 기다리고, 넘으면 버린다', async () => {
  assert.equal((await 새조사읽기(새조사화면({ 때: '계획중' }), { 분: 8 })).끝.상태, '도는중');
  assert.equal((await 새조사읽기(새조사화면({ 때: '계획중' }), { 분: 25 })).끝.상태, '버림');
});

test('새 화면(12-17) — 시작 흔적은 보내기 · 읽기 모두 조사 카드와 새 문구를 본다', () => {
  for (const 파일 of [카.보내기글, 카.읽기글]) {
    const { 시작흔적 } = 정의꺼내기(파일, ['시작흔적']);
    assert.ok(시작흔적.test('착수할게요. 연구가 완료되면 알려 드릴게요. 그러는 동안 이 대화에서 나가셔도 됩니다.'), path.basename(파일));
    const 글 = fs.readFileSync(파일, 'utf8');
    const 몸 = 글.slice(글.indexOf('const 시작확인'));
    assert.match(몸, /!!document\.querySelector\('\[data-test-id="canvas-artifact-card"\]'\) \|\| new RegExp\(/, `${path.basename(파일)}: 시작확인`);
  }
  assert.match(fs.readFileSync(카.보내기글, 'utf8'), /deep-research-confirmation"\] \[data-test-id="title"\]/, '계획 제목은 새 화면의 제목 자리부터 본다');
  assert.equal(카.보고서인가({ n: 9000, tables: 2, heads: 6, newwin: 0, text: '웹사이트 183개 조사 중...' }), false, '조사 중인 판은 보고서가 아니다');
});
