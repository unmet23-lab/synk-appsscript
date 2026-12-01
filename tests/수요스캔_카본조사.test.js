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
  assert.equal(카.끝남판정(도는, 보낸때, 지금).상태, '도는중');
  assert.equal(카.끝남판정(도는, 보낸때, 보낸때 + 2 * 3600_000 + 1).상태, '버림', '「조사 시작 중」만 두 시간 넘게');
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

test('페이지 글 — 판단 함수가 소스째 붙어 페이지 쪽에서 같은 판정을 한다', () => {
  const 글 = 카.판단머리();
  for (const 이름 of ['글정규화', '카본인가', '수준순위', '가장높은수준', '카본모드맞나', '보고서인가', '끝남판정', '진행꼴', '버림시간']) assert.match(글, new RegExp(`const ${이름} = `));
  // 붙인 소스만으로 돌려 본다(아르곤웹 · Node 모듈 없이)
  const f = new Function(`${글}\nreturn { 끝남판정, 카본모드맞나 };`)();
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
