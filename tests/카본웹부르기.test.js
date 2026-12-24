'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 웹부르기 = require('../tools/lib/카본웹부르기.js');
const 웹 = require('../tools/아르곤웹.js');

const 임시 = () => fs.mkdtempSync(path.join(os.tmpdir(), 'synk-carbonweb-test-'));
const 작업읽기 = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const 답쓰기 = (out, 몸) => fs.writeFileSync(out, 웹.답파일글('카본 웹 답', '2026-12-16 12:00', 'https://gemini.google.com/app/abc', ['검수의뢰'], 몸), 'utf8');

test('통로고르기: 화면 · 백엔드 · 영상 · 글은 웹, 모르는 종류는 agy, 손 스위치가 먼저다(12-16 「권리 동의 창 뜨면 동의하도록 해서 웹으로 해」)', () => {
  const env = {};
  assert.equal(웹부르기.통로고르기({ 종류: '화면', env }), '웹');
  assert.equal(웹부르기.통로고르기({ 종류: '백엔드', env }), '웹');
  assert.equal(웹부르기.통로고르기({ 종류: '영상', env }), '웹', '영상 직시청도 웹이 먼저(동의 창은 허락 원문을 실어 누른다)');
  assert.equal(웹부르기.통로고르기({ 종류: '글', env }), '웹', '글만 주고받는 PC 예약');
  assert.equal(웹부르기.통로고르기({ 종류: '영상', env: { SYNK_CARBON_ROUTE: 'agy' } }), 'agy');
  assert.equal(웹부르기.통로고르기({ 종류: '글', env: { SYNK_CARBON_ROUTE: 'agy' } }), 'agy');
  assert.equal(웹부르기.통로고르기({ env }), 'agy', '종류를 모르면 agy');
  assert.equal(웹부르기.통로고르기({ 종류: '화면', env: { SYNK_CARBON_ROUTE: 'agy' } }), 'agy');
  assert.equal(웹부르기.통로고르기({ 종류: '백엔드', env: { SYNK_CARBON_ROUTE: 'agy' } }), 'agy');
  assert.equal(웹부르기.통로고르기({ 종류: '영상', env: { SYNK_CARBON_ROUTE: '웹' } }), '웹');
  assert.equal(웹부르기.통로고르기({ 종류: '백엔드', 강제: '웹', env: { SYNK_CARBON_ROUTE: 'agy' } }), '웹');
  assert.equal(웹부르기.통로고르기({ 종류: '백엔드', 강제: 'agy', env }), 'agy');
  assert.equal(웹부르기.통로고르기({ 종류: '화면', 강제: 'agy', env }), 'agy');
  assert.throws(() => 웹부르기.통로고르기({ 강제: 'api', env }), /웹 · agy/);
});

test('통로고르기: 검수는 2027-01-03까지 agy가 먼저이고 1월 4일 0시(서울)부터 저절로 웹으로 돌아온다 — 글은 검수라고 준 것만, 손으로 고른 웹은 그대로(12-24)', () => {
  const 때 = (s) => Date.parse(`${s}+09:00`);
  const 안에 = 때('2026-12-24T23:00:00'), 끝날 = 때('2027-01-03T23:59:59'), 뒤 = 때('2027-01-04T00:00:00');
  for (const 종류 of ['화면', '백엔드', '영상']) {
    assert.deepEqual([안에, 끝날, 뒤].map((지금) => 웹부르기.통로고르기({ 종류, env: {}, 지금 })), ['agy', 'agy', '웹'], 종류);
    assert.equal(웹부르기.통로고르기({ 종류, 강제: '웹', env: {}, 지금: 안에 }), '웹', `${종류} — --통로 웹`);
    assert.equal(웹부르기.통로고르기({ 종류, env: { SYNK_CARBON_ROUTE: '웹' }, 지금: 안에 }), '웹');
  }
  assert.equal(웹부르기.통로고르기({ 종류: '글', env: {}, 지금: 안에 }), '웹', '콜드메일 초안 · 조사는 검수가 아니다');
  assert.deepEqual([안에, 뒤].map((지금) => 웹부르기.통로고르기({ 종류: '글', 검수: true, env: {}, 지금 })), ['agy', '웹'], '현지어 대조 · 문항 검수');
});

test('검수시계: SYNK_CARBON_NOW가 먼저이고, 시험 안에서는 기간이 끝난 때, 실제 실행은 지금이다(12-24)', () => {
  assert.equal(웹부르기.검수시계({ SYNK_CARBON_NOW: '2026-12-25T09:00:00+09:00', NODE_TEST_CONTEXT: 'child' }), Date.parse('2026-12-25T09:00:00+09:00'));
  assert.equal(웹부르기.검수시계({ NODE_TEST_CONTEXT: 'child' }), 웹부르기.검수agy끝);
  assert.equal(웹부르기.검수시계({ SYNK_CARBON_NOW: '모름', NODE_TEST_CONTEXT: 'child' }), 웹부르기.검수agy끝);
  // 넣어 준 env가 먼저, 없으면 이 프로세스의 환경 — 통로고르기도 같은 시계를 본다(12-25 검수 A2 · GA6)
  const 안 = { SYNK_CARBON_NOW: '2026-12-25T09:00:00+09:00' };
  assert.equal(웹부르기.검수시계({}), 웹부르기.검수agy끝, '빈 env를 줘도 시험 안이면 기간 밖');
  assert.equal(웹부르기.통로고르기({ 종류: '화면', env: {} }), '웹');
  assert.equal(웹부르기.통로고르기({ 종류: '화면', env: 안 }), 'agy');
  assert.equal(웹부르기.통로고르기({ 종류: '화면', env: { SYNK_CARBON_NOW: '2027-01-04T00:00:00+09:00' } }), '웹');
  const 옛 = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  try { assert.ok(Math.abs(웹부르기.검수시계({}) - Date.now()) < 5_000); } finally { process.env.NODE_TEST_CONTEXT = 옛; }
});

test('손통로: --통로가 먼저, 없으면 SYNK_CARBON_ROUTE — 둘은 같은 뜻이고 고르지 않으면 빈 글이다(12-25)', () => {
  assert.equal(웹부르기.손통로(null, {}), '');
  assert.equal(웹부르기.손통로(null, { SYNK_CARBON_ROUTE: 'web' }), '웹');
  assert.equal(웹부르기.손통로('agy', { SYNK_CARBON_ROUTE: '웹' }), 'agy');
  assert.equal(웹부르기.손통로(null, { SYNK_CARBON_ROUTE: '모름' }), '');
  assert.throws(() => 웹부르기.손통로('api', {}), /웹 · agy/);
});

test('아르곤웹돌리기: 웹으로 정해진 부름이 띄우는 아이에게는 통로를 웹으로 못박는다 — 아이가 검수 역할을 보고 agy로 돌리지 않게(12-24)', async (t) => {
  const 옛 = process.env.SYNK_CARBON_ROUTE;
  process.env.SYNK_CARBON_ROUTE = 'agy';
  t.after(() => { if (옛 === undefined) delete process.env.SYNK_CARBON_ROUTE; else process.env.SYNK_CARBON_ROUTE = 옛; });
  const r = await 웹부르기.아르곤웹돌리기({ 작업파일: 'x', 제한ms: 20_000, 인자: ['-e', 'console.log("통로 " + process.env.SYNK_CARBON_ROUTE)'] });
  assert.equal(r.code, 0);
  assert.match(r.꼬리, /통로 웹/);
});

test('JSON뽑기: 코드 블록 · 머리 글이 붙은 블록 · 맨 JSON을 읽고, JSON이 없으면 null', () => {
  assert.deepEqual(웹부르기.JSON뽑기('설명\n```json\n{"findings":[],"endMarker":"끝"}\n```\n'), { findings: [], endMarker: '끝' });
  assert.deepEqual(웹부르기.JSON뽑기('JSON\n코드 복사\n{"a":1,"b":{"c":"x_y*z"}}'), { a: 1, b: { c: 'x_y*z' } });
  assert.equal(웹부르기.JSON뽑기('죄송합니다. 도와드릴 수 없습니다.'), null);
  assert.deepEqual(웹부르기.JSON뽑기('```text\n{"findings":[],"endMarker":"끝"}\n```'), { findings: [], endMarker: '끝' });
});

test('JSON뽑기: 화면이 JSON 블록을 나무 보기(Copy path · 키 · : · 값, 닫는 괄호 없음)로 그린 답은 답꼴로 다시 짓는다(12-16 c 줄)', () => {
  const 꼴 = {
    type: 'object',
    properties: {
      findings: { type: 'array', items: { type: 'object', properties: { grade: {}, location: {}, quote: {}, problem: {}, fix: {} } } },
      seen: { type: 'array', items: { type: 'string' } },
      coverage: { type: 'object', properties: { reviewed: {}, limitations: {}, complete: {}, missing: {} } },
      endMarker: { type: 'string' },
    },
  };
  const 쌍 = (k, v) => ['Copy path', k, ':', v];
  const 지적 = (n, g, 줄) => [
    ...쌍(String(n), '{'), ...쌍('grade', `"${g}"`), ...쌍('location', `"a.md:${줄}"`), ...쌍('quote', '"인용 \\"따옴표\\""'),
    ...쌍('problem', '"문제"'), ...쌍('fix', '"고침"'),
  ];
  const 나무 = [
    'Gemini의 응답', 'JSON', 'Tree', '코드', '{',
    ...쌍('findings', '['), ...지적(0, 'P1', 3), ...지적(1, 'P2', 9),
    ...쌍('seen', '['), ...쌍('0', '"D01-aaaa"'), ...쌍('1', '"S01-bbbb"'),
    ...쌍('coverage', '{'), ...쌍('reviewed', '"전부"'), ...쌍('limitations', '"없음"'), ...쌍('complete', 'true'), ...쌍('missing', '[]'),
    ...쌍('endMarker', '"END_OF_REVIEW_A_x"'), 'Copy path',
  ].join('\n');
  const 하나 = (g, 줄) => ({ grade: g, location: `a.md:${줄}`, quote: '인용 "따옴표"', problem: '문제', fix: '고침' });
  assert.deepEqual(웹부르기.JSON뽑기(나무, 꼴), {
    findings: [하나('P1', 3), 하나('P2', 9)],
    seen: ['D01-aaaa', 'S01-bbbb'],
    coverage: { reviewed: '전부', limitations: '없음', complete: true, missing: [] },
    endMarker: 'END_OF_REVIEW_A_x',
  });
  assert.equal(웹부르기.JSON뽑기(나무), null, '답꼴 없이는 바깥 키(seen)가 안쪽 지적에 들어갈 수 있어 읽지 않는다');
  assert.equal(웹부르기.나무JSON읽기('{\nCopy path\nfindings\n=\n[]', 꼴), null, '꼴이 어긋나면 null');
});

test('카본웹묻기: 의뢰 전문 · 답꼴을 글 파일로 붙이고 답 JSON을 돌려준 뒤 답을 옮긴다', async () => {
  const 뿌리 = 임시();
  let 본작업 = null;
  const 실행 = async ({ 작업파일, 역할 }) => {
    본작업 = 작업읽기(작업파일);
    assert.equal(역할, '카본검수');
    답쓰기(본작업.out, '```json\n{"findings":[{"grade":"P2"}],"endMarker":"END-1"}\n```');
    return { code: 0, 꼬리: '받음' };
  };
  const r = await 웹부르기.카본웹묻기({ 지시: '의뢰서를 보라', 글자료: [{ 이름: '검수의뢰', 글: '긴 의뢰서'.repeat(2000) }], 스키마: { type: 'object' }, 실행, 방뿌리: 뿌리, 쉼ms: 0 });
  assert.deepEqual(r.값, { findings: [{ grade: 'P2' }], endMarker: 'END-1' });
  assert.equal(r.selectedModel, 'gemini-4-carbon-web');
  assert.deepEqual(본작업.files.map((f) => path.basename(f)), ['검수의뢰.txt', '답꼴.txt']);
  assert.ok(본작업.prompt.length < 웹.지시문한도);
  assert.match(본작업.prompt, /```text 로 여는 코드 블록 하나/);
  assert.equal(fs.existsSync(본작업.out), false, '읽은 답은 옮겨 다음 부름이 새로 묻게 한다');
  assert.ok(fs.readdirSync(r.방).some((f) => /^답-.*\.md$/.test(f)));
});

test('카본웹묻기: 보내 놓고 답을 못 읽은 작업은 같은 방에서 다시 읽는다', async () => {
  const 뿌리 = 임시();
  let n = 0;
  const 실행 = async ({ 작업파일 }) => {
    const j = 작업읽기(작업파일);
    n += 1;
    if (n === 1) fs.writeFileSync(웹.표시경로(j.out), '{"보낸때":"2026-12-16T03:00:00Z"}');
    else { fs.rmSync(웹.표시경로(j.out)); 답쓰기(j.out, '{"findings":[]}'); }
    return { code: 0, 꼬리: '' };
  };
  const r = await 웹부르기.카본웹묻기({ 지시: '보라', 글자료: [{ 이름: '직시청의뢰', 글: 'x' }], 실행, 방뿌리: 뿌리, 쉼ms: 0 });
  assert.equal(n, 2);
  assert.deepEqual(r.값, { findings: [] });
});

test('카본웹묻기: 줄 · 자리를 기다린 시간은 답 시간에서 빼고, 보낸 때부터 제한을 다시 센다(12-16 큰 묶음)', async () => {
  const 분 = 60_000;
  const 처음 = Date.parse('2026-12-16T13:59:00+09:00');
  const 한국시각 = (t) => new Date(t).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
  const 돌리기 = async (제한분, 읽기분 = 14) => {
    const 뿌리 = 임시();
    let 지금 = 처음, n = 0;
    const 실행 = async ({ 작업파일, 제한ms }) => {
      const j = 작업읽기(작업파일);
      n += 1;
      if (n === 1) {
        지금 += 13 * 분; // 줄과 ego 자리를 13분 기다려 보낸다
        fs.writeFileSync(웹.표시경로(j.out), JSON.stringify({ 시각: 한국시각(지금), 대화: 'https://gemini.google.com/u/2/app/abc' }));
        지금 += 12 * 분; // 페이지는 12분 기다리다 「나중에 읽기」로 끝난다 — 처음부터 센 35분은 이미 25분이 갔다
        return { code: 0, 꼬리: '보냄(답 기다림)' };
      }
      // 다시 읽기는 줄 쉼과 자리를 기다려 읽기분(기본 14분) 걸린다 — 받은 제한이 그보다 짧으면 그 자리에서 끊긴다(옛 마감은 10분만 남겨 끊었다)
      if (제한ms < 읽기분 * 분) { 지금 += 제한ms; return { code: null, 꼬리: '끊김' }; }
      지금 += 읽기분 * 분;
      답쓰기(j.out, '{"findings":[],"endMarker":"E"}');
      return { code: 0, 꼬리: '받음' };
    };
    const r = await 웹부르기.카본웹묻기({ 지시: '보라', 글자료: [{ 이름: '검수의뢰', 글: 'x' }], 제한ms: 제한분 * 분, 실행, 방뿌리: 뿌리, 지금: () => 지금, 쉼ms: 0 });
    return { r, n };
  };
  const { r, n } = await 돌리기(35);
  assert.equal(n, 2, '보낸 때(13분째)부터 35분 안이라 다시 읽는다');
  assert.deepEqual(r.값, { findings: [], endMarker: 'E' });
  // 보낸 뒤에는 페이지 답 기다림(기본 20분)과 마지막 그물(18분)을 합친 38분까지 기다리고, 그것도 지나면 던진다(부르는 쪽이 agy로 넘긴다)
  await assert.rejects(돌리기(10, 40), /답이 보낸 뒤 38분 안에 오지 않았다/);
});

test('검수웹부르기: 보냈다가 큰 일 오류로 돌아온 시간은 제한에서 한 번 빼, 다음 계정 줄을 기다릴 시간을 남긴다(12-17) · 예약이 부르는 카본웹묻기는 그대로 센다', async () => {
  const 분 = 60_000;
  const 돌리기 = async (오류였나, 검수인가) => {
    let 지금 = Date.parse('2026-12-17T12:29:00+09:00');
    const 받은제한 = [];
    const 실행 = async ({ 작업파일, 제한ms, 재검수시작 }) => {
      const j = 작업읽기(작업파일);
      assert.equal(재검수시작, 검수인가 && 받은제한.length === 1 ? Date.parse('2026-12-17T12:29:00+09:00') : 0);
      받은제한.push(Math.round(제한ms / 분));
      if (받은제한.length === 1) {
        지금 += 29 * 분; // 두 계정이 7분 · 16분 만에 오류를 냈거나(오류였나), 줄과 자리만 29분 기다렸다
        if (오류였나) fs.writeFileSync(웹.피할줄경로(j.out), JSON.stringify({ 줄들: ['gemini-d', 'gemini-b'], 때: new Date(지금).toISOString() }));
        return { code: 1, 꼬리: 'Gemini 오류 1' };
      }
      if (제한ms < 20 * 분) { 지금 += 제한ms; return { code: null, 꼬리: '줄을 기다리다 끊김' }; } // 세 번째 계정 줄은 20분 뒤에 빈다
      지금 += 20 * 분;
      답쓰기(j.out, '{"findings":[]}');
      return { code: 0, 꼬리: '받음' };
    };
    const 시계 = Date.now;
    Date.now = () => 지금; // 검수웹부르기는 지금을 받지 않는다
    try {
      const 답 = 검수인가 ? await 웹부르기.검수웹부르기({ prompt: '의뢰서', schema: { type: 'object' }, 실행, 방뿌리: 임시(), 쉼ms: 0 })
        : await 웹부르기.카본웹묻기({ 지시: '보라', 글자료: [{ 이름: '수집의뢰', 글: 'x' }], 실행, 방뿌리: 임시(), 쉼ms: 0 });
      return { 답, 받은제한 };
    } catch (e) { return { 까닭: e.message, 받은제한 }; } finally { Date.now = 시계; }
  };
  const 오류 = await 돌리기(true, true);
  assert.equal(오류.답?.text, '{"findings":[]}', 오류.까닭);
  assert.deepEqual(오류.받은제한, [35, 35], '검수는 오류로 날린 29분을 빼고 처음 제한을 그대로 준다');
  const 기다림 = await 돌리기(false, true);
  assert.match(기다림.까닭, /보내지 못했다.*끊김/);
  assert.deepEqual(기다림.받은제한, [35, 6], '줄 · 자리를 기다리기만 한 시간은 검수도 옛날처럼 센다');
  const 예약 = await 돌리기(true, false);
  assert.match(예약.까닭, /보내지 못했다.*끊김/);
  assert.deepEqual(예약.받은제한, [35, 6], '예약은 웹 최대 시간(카본웹먼저.js)을 믿고 바깥 한도를 잡아, 오류가 나도 늘리지 않는다');
});

test('카본웹묻기: 두 번 못 보내면 던진다(부르는 쪽이 agy로 넘긴다)', async () => {
  let n = 0;
  const 실행 = async () => { n += 1; return { code: 1, 꼬리: 'gemini 줄이 모두 꺼짐' }; };
  await assert.rejects(웹부르기.카본웹묻기({ 지시: '보라', 실행, 방뿌리: 임시(), 쉼ms: 0 }), /보내지 못했다.*꺼짐/);
  assert.equal(n, 2);
});

test('카본웹묻기: JSON이 아닌 답은 던지고, 지시가 길면 보내기 전에 멈춘다', async () => {
  const 실행 = async ({ 작업파일 }) => { 답쓰기(작업읽기(작업파일).out, '검수 결과를 말로 정리하면 큰 문제는 없어 보입니다.'); return { code: 0, 꼬리: '' }; };
  await assert.rejects(웹부르기.카본웹묻기({ 지시: '보라', 실행, 방뿌리: 임시(), 쉼ms: 0 }), /JSON이 아니다/);
  let 불림 = false;
  await assert.rejects(웹부르기.카본웹묻기({ 지시: '가'.repeat(5000), 실행: async () => { 불림 = true; }, 방뿌리: 임시() }), /자 안으로/);
  assert.equal(불림, false);
});

test('검수웹부르기: 후 캡처는 넷까지 붙이고 검수묶음 call 꼴로 돌려준다', async () => {
  const 뿌리 = 임시();
  const 그림들 = [1, 2, 3, 4, 5].map((i) => { const p = path.join(뿌리, `후${i}.png`); fs.writeFileSync(p, Buffer.from([137, 80, 78, 71, i])); return p; });
  let 본 = null;
  const 실행 = async ({ 작업파일 }) => { 본 = 작업읽기(작업파일); 답쓰기(본.out, '{"findings":[],"seen":["A-1"],"coverage":{},"endMarker":"E"}'); return { code: 0, 꼬리: '' }; };
  const r = await 웹부르기.검수웹부르기({ prompt: '의뢰서 [A-1]', schema: { type: 'object' }, timeoutMs: 1000, 그림들, 실행, 방뿌리: 뿌리, 쉼ms: 0 });
  assert.equal(JSON.parse(r.text).endMarker, 'E');
  assert.equal(r.selectedModel, 'gemini-4-carbon-web');
  assert.equal(r.통로, '웹');
  assert.equal(본.files.filter((f) => f.endsWith('.png')).length, 4);
  assert.match(본.prompt, /그림 4장/);
  assert.equal(본.answerMin, 20, '페이지는 기본 12분이 아니라 20분 답을 기다린다');
});

test('스튜디오검수부르기 · 카본웹묻기 곳 「스튜디오」(12-17): AI 스튜디오 길로 그림 없이 · 지시 한도 없이 · 웹과 다른 방에서 받고, 못 받으면 다시 부르지 않고 던진다', async () => {
  const 뿌리 = 임시();
  const 부름 = [];
  const 실행 = async (a) => {
    부름.push(a);
    답쓰기(작업읽기(a.작업파일).out, '```text\n{"findings":[],"seen":["A-1"],"coverage":{},"endMarker":"E"}\n```');
    return { code: 0, 꼬리: '받음' };
  };
  const 큰 = `의뢰서 [A-1] ${'가'.repeat(40_000)}`;
  const 그림 = path.join(뿌리, '후.png');
  fs.writeFileSync(그림, Buffer.from([137, 80, 78, 71]));
  const r = await 웹부르기.스튜디오검수부르기({ prompt: 큰, schema: { type: 'object' }, timeoutMs: 1000, 그림들: [그림], 실행, 방뿌리: 뿌리, 쉼ms: 0 });
  assert.equal(JSON.parse(r.text).endMarker, 'E');
  assert.equal(r.selectedModel, 'gemini-4-carbon-studio');
  assert.equal(r.통로, '스튜디오');
  assert.equal(부름[0].곳, '스튜디오', '실행이 tools/아르곤스튜디오.js를 띄운다');
  assert.ok(부름[0].표시파일.endsWith('답.md.스튜디오보냄.json'), 부름[0].표시파일);
  const j = 작업읽기(부름[0].작업파일);
  assert.deepEqual(j.files.map((f) => path.basename(f)), ['검수의뢰.txt', '답꼴.txt'], '그림은 붙이지 않는다');
  assert.doesNotMatch(j.prompt, /그림/);
  assert.deepEqual(j.스튜디오, { 모델: 'gemini-4-carbon', 검색: false });
  assert.equal(j.head, '카본 스튜디오 답');
  assert.equal(j.answerMin, 30, '백KB 넘는 의뢰서');
  const 웹답 = await 웹부르기.검수웹부르기({ prompt: 큰, schema: { type: 'object' }, 실행, 방뿌리: 뿌리, 쉼ms: 0 });
  assert.notEqual(웹답.방, r.방, '같은 의뢰라도 웹 방(보냄 표시 · 답)과 섞이지 않는다');
  assert.equal(부름[1].곳, undefined, '웹 길은 곳을 넘기지 않는다(아르곤웹.js)');
  const 긴 = await 웹부르기.카본웹묻기({ 지시: '가'.repeat(5000), 곳: '스튜디오', 받을꼴: 'json', 실행, 방뿌리: 뿌리, 쉼ms: 0 });
  assert.equal(긴.selectedModel, 'gemini-4-carbon-studio', '스튜디오는 지시 4,000자 한도가 없다');
  const 하 = await 웹부르기.카본웹묻기({ 지시: '직역해라', 곳: '스튜디오', 스튜디오: { 모델: 'gemini-4-hydrogen' }, 받을꼴: '글', 실행, 방뿌리: 뿌리, 쉼ms: 0 });
  assert.equal(하.selectedModel, 'gemini-4-hydrogen-studio', '스튜디오 답 모델은 고른 모델을 따른다(12-18 판본 대조의 하이드로젠)');
  assert.deepEqual(작업읽기(부름.at(-1).작업파일).스튜디오, { 모델: 'gemini-4-hydrogen', 검색: false });
  await assert.rejects(웹부르기.카본웹묻기({ 지시: '보라', 곳: '스튜디오', 첨부: [그림], 실행, 방뿌리: 뿌리 }), /글 자료만/);
  await assert.rejects(웹부르기.카본웹묻기({ 지시: '보라', 곳: '앱', 실행, 방뿌리: 뿌리 }), /웹 · 스튜디오/);
  let n = 0, 표시 = '';
  const 빈실행 = async (a) => { n += 1; 표시 = a.표시파일; fs.writeFileSync(a.표시파일, '{}'); return { code: 1, 꼬리: '  실패  작업 — 한도 · quota exceeded' }; };
  await assert.rejects(웹부르기.카본웹묻기({ 지시: '다른 의뢰', 곳: '스튜디오', 실행: 빈실행, 방뿌리: 뿌리, 쉼ms: 0 }), /카본 AI 스튜디오로 받지 못했다.*quota exceeded/);
  assert.equal(n, 1, '임시 채팅이라 같은 방에서 다시 읽지 않는다(실행기가 줄을 바꿔 세 번까지 보낸다)');
  assert.equal(fs.existsSync(표시), false, '끊긴 실행이 남긴 표시는 지운다');
});

test('아르곤웹돌리기: 곳 「스튜디오」면 tools/아르곤스튜디오.js를 띄운다(12-17)', async () => {
  const r = await 웹부르기.아르곤웹돌리기({ 작업파일: path.join(임시(), '없는작업.json'), 곳: '스튜디오', 제한ms: 60_000 });
  assert.equal(r.code, 2, r.꼬리);
  assert.match(r.꼬리, /작업 파일을 못 읽음/);
});

test('검수답분: 의뢰서가 백KB를 넘으면 30분, 그 밖은 20분(12-16 144KB 묶음은 12분에 70자)', () => {
  assert.equal(웹부르기.검수답분('작은 의뢰서'), 20);
  assert.equal(웹부르기.검수답분('가'.repeat(40_000)), 30, '한글 4만 자는 120KB');
  assert.equal(웹부르기.검수답분('a'.repeat(100_000)), 20);
});

test('아르곤웹돌리기: 보냄 표시가 생기면 끊을 때를 보낸뒤ms로 늦추고, 표시가 없으면 처음 제한에 끊는다', async () => {
  const 뿌리 = 임시();
  const 표시 = path.join(뿌리, '답.md.보냄.json');
  // 가짜 아이: (표시를 쓰면 0.2초에 쓰고) 2.5초 뒤 0으로 끝난다
  const 아이 = (쓰나) => ['-e', `${쓰나 ? `setTimeout(() => require('fs').writeFileSync(${JSON.stringify(표시)}, '{}'), 200);` : ''} setTimeout(() => process.exit(0), 2500);`];
  const 산 = await 웹부르기.아르곤웹돌리기({ 작업파일: 'x', 제한ms: 1200, 표시파일: 표시, 보낸뒤ms: 6000, 살핌ms: 50, 인자: 아이(true) });
  assert.equal(산.code, 0, '보낸 뒤라 1.2초 제한에 끊지 않고 끝까지 기다린다');
  fs.rmSync(표시, { force: true });
  const 끊긴 = await 웹부르기.아르곤웹돌리기({ 작업파일: 'x', 제한ms: 1200, 표시파일: 표시, 보낸뒤ms: 6000, 살핌ms: 50, 인자: 아이(false) });
  assert.notEqual(끊긴.code, 0, '보내기 전(줄 · 자리 기다림)이면 처음 제한대로 끊는다');
});

test('직시청웹부르기: agy용 read_file 머리를 첨부 영상 말로 바꾸고 블라인드 이름으로 붙인다', async () => {
  const 뿌리 = 임시();
  const 영상 = path.join(뿌리, '최종-원본이름.mp4');
  fs.writeFileSync(영상, Buffer.alloc(64, 1));
  let 본 = null, 의뢰 = '';
  const 실행 = async ({ 작업파일 }) => {
    본 = 작업읽기(작업파일);
    의뢰 = fs.readFileSync(본.files.find((f) => f.endsWith('직시청의뢰.txt')), 'utf8');
    답쓰기(본.out, '{"findings":[],"audioReceived":"직접 들음","audioProof":"4.0초 말소리 「빨간 우산」"}');
    return { code: 0, 꼬리: '' };
  };
  const 알림 = [];
  const 글 = await 웹부르기.직시청웹부르기({
    request: { prompt: '현재 작업 폴더의 target.mp4 파일을 read_file 도구로 직접 열어 영상과 소리를 처음부터 끝까지 본 뒤 JSON으로만 답하라. 다른 파일이나 도구는 쓰지 마라.\n\n본문' },
    files: [{ videoPath: 영상, name: 'target.mp4' }], 실행, 방뿌리: 뿌리, 쉼ms: 0, 알리기: (m) => 알림.push(m),
  });
  assert.deepEqual(JSON.parse(글), { findings: [] }, '소리 칸은 떼고 직시청 답 꼴 그대로 돌려준다');
  assert.doesNotMatch(의뢰, /read_file|작업 폴더|다른 파일이나 도구/);
  assert.match(의뢰, /첨부한 영상 target\.mp4을 열어/);
  assert.ok(본.files.some((f) => path.basename(f) === 'target.mp4'));
  assert.ok(!본.files.some((f) => /원본이름/.test(f)), '원본 파일 이름은 웹에 보이지 않는다');
  assert.equal(본.answerMin, 20);
  assert.equal(본.동의허락, 웹.기본영상동의허락, '직시청은 유호님 허락 원문을 실어 동의 창을 넘긴다');
  assert.match(본.동의허락, /권리 동의 창 뜨면 동의하도록 해서 웹으로 해/);
  assert.match(본.prompt, /audioReceived/);
  assert.match(본.prompt, /답은 JSON 하나만 ```text/, '답꼴이 없는 직시청도 ```text 블록으로 받는다');
  assert.ok(알림.some((m) => /소리 직접 들음/.test(m)), 알림.join(' | '));
});

test('직시청웹부르기: 답꼴에 소리 칸을 더하고, 소리가 있는 영상을 직접 듣지 못한 답은 던진다(부르는 쪽이 agy로 넘긴다)', async () => {
  const 뿌리 = 임시();
  const 영상 = path.join(뿌리, 'v.mp4');
  fs.writeFileSync(영상, Buffer.alloc(64, 2));
  const 꼴 = { type: 'object', properties: { findings: { type: 'array' } }, required: ['findings'] };
  const 부르기 = async (답, request = {}) => {
    let 답꼴 = null;
    const 실행 = async ({ 작업파일 }) => {
      const 본 = 작업읽기(작업파일);
      답꼴 = JSON.parse(fs.readFileSync(본.files.find((f) => f.endsWith('답꼴.txt')), 'utf8'));
      답쓰기(본.out, 답);
      return { code: 0, 꼬리: '' };
    };
    const 글 = await 웹부르기.직시청웹부르기({ request: { prompt: '본문', responseSchema: 꼴, ...request }, files: [{ videoPath: 영상, name: 'target.mp4' }], 실행, 방뿌리: 임시(), 쉼ms: 0 });
    return { 글, 답꼴 };
  };
  const r = await 부르기('{"findings":[{"startSec":1}],"audioReceived":"직접 들음","audioProof":"1.0초 삐 소리"}');
  assert.deepEqual(JSON.parse(r.글), { findings: [{ startSec: 1 }] });
  assert.deepEqual(Object.keys(r.답꼴.properties), ['findings', 'audioReceived', 'audioProof']);
  assert.deepEqual(r.답꼴.required, ['findings', 'audioReceived', 'audioProof']);
  assert.deepEqual(꼴.required, ['findings'], '받은 답꼴은 고치지 않는다');
  await assert.rejects(부르기('{"findings":[],"audioReceived":"못 받음","audioProof":"시각 프레임만 확인"}'), /직접 듣지 못했다\(못 받음 · 시각 프레임만 확인\)/);
  await assert.rejects(부르기('{"findings":[],"audioReceived":"받아쓰기만","audioProof":""}'), /직접 듣지 못했다\(받아쓰기만\)/);
  await assert.rejects(부르기('{"findings":[]}'), /직접 듣지 못했다\(적지 않음\)/, '소리 칸을 빼먹은 답도 받지 않는다');
  await assert.rejects(부르기('{"findings":[],"audioReceived":"소리 없음","audioProof":""}'), /직접 듣지 못했다\(소리 없음\)/, '소리 줄이 있는 영상에 소리 없음은 못 들은 것');
  const 무음 = await 부르기('{"findings":[],"audioReceived":"소리 없음","audioProof":""}', { media: [{ streams: { video: true, audio: false } }] });
  assert.deepEqual(JSON.parse(무음.글), { findings: [] }, '소리 줄이 없는 영상(media audio false)은 소리 없음도 받는다');
});

test('카본웹묻기: 받을꼴 「글」은 코드 블록 머리를 떼고 글자 그대로, 「json」은 답꼴 없이도 ```text 블록으로 청한다 · 동의허락은 준 작업에만 싣는다', async () => {
  let 본 = null;
  const 실행 = (몸) => async ({ 작업파일 }) => { 본 = 작업읽기(작업파일); 답쓰기(본.out, 몸); return { code: 0, 꼬리: '' }; };
  const 글답 = await 웹부르기.카본웹묻기({ 지시: '그대로 돌려줘', 받을꼴: '글', 실행: 실행('Gemini의 응답\n텍스트\n첫째 *별표*\n- 둘째\n    셋째\n'), 방뿌리: 임시(), 쉼ms: 0 });
  assert.equal(글답.값, null);
  assert.equal(글답.text, '첫째 *별표*\n- 둘째\n    셋째');
  assert.match(본.prompt, /답 전체를 ```text 로 여는 코드 블록 하나/);
  assert.equal('동의허락' in 본, false, '허락을 주지 않은 작업에는 싣지 않는다');
  const json답 = await 웹부르기.카본웹묻기({ 지시: '골라줘', 받을꼴: 'json', 동의허락: ' 허락 원문 ', 실행: 실행('JSON\n{"고른":[1,2]}'), 방뿌리: 임시(), 쉼ms: 0 });
  assert.deepEqual(json답.값, { 고른: [1, 2] });
  assert.match(본.prompt, /답은 JSON 하나만 ```text 로 여는 코드 블록 하나/);
  assert.equal(본.동의허락, '허락 원문');
  await assert.rejects(웹부르기.카본웹묻기({ 지시: 'x', 받을꼴: 'xml', 실행: 실행('{}'), 방뿌리: 임시(), 쉼ms: 0 }), /받을꼴은 json · 글/);
  await assert.rejects(웹부르기.카본웹묻기({ 지시: 'x', 받을꼴: '글', 스키마: { type: 'object' }, 실행: 실행('{}'), 방뿌리: 임시(), 쉼ms: 0 }), /스키마를 주지 않는다/);
  await assert.rejects(웹부르기.카본웹묻기({ 지시: 'x', 받을꼴: '글', 실행: 실행('Gemini의 응답\n텍스트\n'), 방뿌리: 임시(), 쉼ms: 0 }), /답이 비었다/);
});

test('글블록뽑기: ``` 울타리가 있으면 가장 긴 블록 안, 없으면 응답 머리와 코드 블록 머리 · 복사 단추 줄만 뗀다', () => {
  assert.equal(웹부르기.글블록뽑기('앞말\n```text\n가\n  나\n```\n뒷말'), '가\n  나');
  assert.equal(웹부르기.글블록뽑기('```\n짧음\n```\n```text\n더 긴 블록\n둘째 줄\n```'), '더 긴 블록\n둘째 줄');
  assert.equal(웹부르기.글블록뽑기('Gemini의 응답\ntext\n본문 한 줄\n코드 복사\n'), '본문 한 줄');
  assert.equal(웹부르기.글블록뽑기('Gemini의 응답\nPlain text\n텍스트로 시작하는 본문\n'), '텍스트로 시작하는 본문', '머리 줄은 그 낱말 하나뿐인 줄만 뗀다');
  assert.equal(웹부르기.글블록뽑기('그냥 글\n둘째'), '그냥 글\n둘째');
  assert.equal(웹부르기.글블록뽑기(''), '');
});

test('아르곤웹.js 경로는 관련시험이 따라가지 않는 꼴로 적는다 — 글자로 적으면 이 모듈을 건너 부르는 시험 230여 개가 아르곤웹.js를 고칠 때마다 딸려 온다(12-17)', () => {
  const 글 = fs.readFileSync(require.resolve('../tools/lib/카본웹부르기.js'), 'utf8');
  assert.doesNotMatch(글, /(?:join|resolve)\(\s*__dirname\s*,[^()]*아르곤웹\.js/);
  assert.doesNotMatch(글, /require\(\s*['"`][^'"`]*아르곤웹/);
  assert.doesNotMatch(글, /(?:join|resolve)\(\s*__dirname\s*,[^()]*아르곤스튜디오\.js/, '스튜디오 실행기도 같은 꼴(12-17)');
  assert.doesNotMatch(글, /require\(\s*['"`][^'"`]*아르곤스튜디오/);
});
