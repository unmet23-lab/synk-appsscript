'use strict';
// 그림눈.GPT묻기의 2단계(2026-12-03) — GPT 구독 계정이 모두 한도일 때만 허용된 무료 OpenAI API 크레딧으로 그림 검수를 잇는다.
// 가짜 codex계정(SYNK_CODEX_ROTATE)과 이 프로세스 안의 가짜 Responses 서버(SYNK_OPENAI_BASE) · 임시 키 목록 · 허용 목록 · 장부만 쓴다.
// 실제 codex · ~/SYNK_보안 · 실제 API는 건드리지 않는다. 키 값은 지어낸 sk-test- 값이다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const 그림눈 = require('../tools/lib/그림눈.js');
const { GPT검수, 아스트라모델인가, 아스트라계열인가 } = require('../tools/lib/GPT검수모델.js');
// 2단계 무료 API 크레딧 메커니즘은 비아스트라 모델로만 시험한다 — 아스트라(기본 GPT검수)는 Pro 구독 전용이라 2단계를 타지 않는다(GA1)
const 루나 = Object.freeze({ 모델: 'gpt-6-luna', 추론: 'high' });

const 지문 = (값) => crypto.createHash('sha256').update(값).digest('hex').slice(0, 16);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const 키들 = { 'org.one': 'sk-test-eye-alpha-0123456789abcdef', 'org.two': 'sk-test-eye-bravo-0123456789abcdef' };
const 완료 = (덧 = {}) => ({ id: 'resp_eye1', object: 'response', status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{"낱장":["좋음"]}' }] }],
  usage: { input_tokens: 4000, input_tokens_details: { cached_tokens: 0 }, output_tokens: 1500, output_tokens_details: { reasoning_tokens: 1100 } }, ...덧 });
const 바닥 = { 상태: 429, json: { error: { code: 'insufficient_quota', type: 'insufficient_quota', message: 'no credit org-SECRETORG123456 sk-test-****WXYZ' } } };

// FAKE_EYE: ok(답을 쓰고 0) · limit(모두 한도, 3) · login(로그인 필요가 섞임, 3) · mixed(머리는 모두 한도인데 계정 줄에 로그인 필요, 3) · fail(다른 오류, 1)
const 가짜돌림 = `
const fs = require('fs');
const a = process.argv.slice(2);
process.stdin.resume().on('end', () => {
  fs.writeFileSync(process.env.FAKE_EYE_LOG, JSON.stringify({ 키: Object.keys(process.env).filter((k) => /^(OPENAI|CODEX)_API_KEY$/i.test(k)), 인자: a }));
  const 꼴 = process.env.FAKE_EYE;
  if (꼴 === 'ok') { fs.writeFileSync(a[a.indexOf('-o') + 1], '구독 답'); return; }
  if (꼴 === 'fail') { console.error('ERROR: stream disconnected (모두 한도)'); process.exit(1); }
  console.error('[codex계정] 쓸 수 있는 굽기 계정이 없다(' + (꼴 === 'login' ? '로그인 필요·실패 포함' : '모두 한도') + '). 본 계정 폴더(~/.codex)로는 넘어가지 않는다.');
  console.error('  bake1 ba***@example.com — ' + (꼴 === 'limit' ? '12-10 09:00에 풀림' : '로그인 필요'));
  process.exit(3);
});
`;

/** 임시 PNG 두 장 · 가짜 돌림 · 가짜 서버(처리(r) → { 상태, json }) · 임시 API 자리. 묻기(덧옵션, 덧환경) → GPT묻기의 결과 */
async function 판(t, 처리 = () => ({ json: 완료() })) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '그림눈-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true, maxRetries: 5 }));
  const 곳 = (이름) => path.join(방, 이름);
  const 그림들 = ['a.png', 'b.jpg'].map(곳);   // 확장자가 틀려도 앞 바이트로 형식을 가른다
  for (const f of 그림들) fs.writeFileSync(f, PNG);
  fs.writeFileSync(곳('돌림.js'), 가짜돌림);
  const 오늘 = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const 이름들 = Object.keys(키들);
  for (const n of 이름들) fs.writeFileSync(곳(`${n}.txt`), `${키들[n]}\n`);
  fs.writeFileSync(곳('키목록.json'), JSON.stringify(이름들.map((n) => ({ 이름: n, 파일: `${n}.txt` }))));
  fs.writeFileSync(곳('몫.json'), JSON.stringify({
    문판: 2,
    검수조직: 이름들.map((n) => ({ 이름: n, 키지문: 지문(키들[n]), '31일상한USD': 50, 하루상한USD: 10, 결제수단없음확인: 오늘 })),
    단가: { [GPT검수.모델]: { 입력: 2, 캐시입력: 0.5, 캐시쓰기: 2.5, 출력: 10 }, [루나.모델]: { 입력: 2, 캐시입력: 0.5, 캐시쓰기: 2.5, 출력: 10 } },
  }));
  fs.writeFileSync(곳('장부.jsonl'), 이름들.map((n, i) => `${JSON.stringify({ 때: new Date().toISOString(), 조직: n, 단계: '조직표', 키지문: 지문(키들[n]), 조직표: `testorg0000${i}` })}\n`).join(''));
  const 받은 = [];
  const s = http.createServer((req, res) => {
    let 글 = '';
    req.setEncoding('utf8').on('data', (d) => { 글 += d; });
    req.on('end', () => {
      const r = { 방법: req.method, 키: String(req.headers.authorization || '').replace(/^Bearer /, ''), 몸: 글 ? JSON.parse(글) : null };
      받은.push(r);
      const 답 = r.방법 === 'POST' ? 처리(r) : { json: {} };
      res.writeHead(답.상태 ?? 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(답.json));
    });
  });
  await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
  t.after(() => { s.closeAllConnections?.(); s.close(); });
  const 바탕환경 = {
    SYNK_CODEX_ROTATE: 곳('돌림.js'), FAKE_EYE: 'limit', FAKE_EYE_LOG: 곳('돌림.json'), OPENAI_API_KEY: 'sk-test-must-not-leak', OPENAI_KEY_FILE: undefined, SYNK_GPT_NO_API_CREDIT: undefined,
    SYNK_OPENAI_BASE: `http://127.0.0.1:${s.address().port}/v1`, SYNK_OPENAI_KEYLIST: 곳('키목록.json'), SYNK_OPENAI_REVIEW_BUDGET: 곳('몫.json'), SYNK_OPENAI_REVIEW_LEDGER: 곳('장부.jsonl'),
  };
  const 답파일 = 곳('답.md');
  const 묻기 = async (옵션 = {}, 환경 = {}) => {
    const 바꿀 = { ...바탕환경, ...환경 };
    const 옛 = Object.fromEntries(Object.keys(바꿀).map((k) => [k, process.env[k]]));
    const 넣기 = (값들) => { for (const [k, v] of Object.entries(값들)) if (v === undefined) delete process.env[k]; else process.env[k] = v; };
    넣기(바꿀);
    try { return await 그림눈.GPT묻기({ 그림들, 글: '판정해라', 답파일, 물음간격ms: 5, 검수설정: 루나, ...옵션 }); } finally { 넣기(옛); }
  };
  return { 방, 곳, 묻기, 받은, 답파일, 보냄: () => 받은.filter((r) => r.방법 === 'POST') };
}

test('구독이 모두 한도면 무료 API 크레딧으로 그림 두 장을 보내 답을 받는다 — 구독 호출에는 API 키 변수를 넘기지 않는다', async (t) => {
  const p = await 판(t);
  const 알림 = [];
  const r = await p.묻기({ 알림: (m) => 알림.push(m) });
  assert.deepEqual([r.결과, r.답, r.코드, r.경로], ['받음', '{"낱장":["좋음"]}', 0, 'OpenAI API 크레딧'], r.첫줄);
  assert.equal(r.API크레딧.조직, 'org.one');
  assert.equal(r.API크레딧.정산, true);
  assert.ok(r.API크레딧.어림USD > 0);
  assert.equal(fs.readFileSync(p.답파일, 'utf8'), r.답);
  assert.equal(p.보냄().length, 1);
  const { 몸 } = p.보냄()[0];
  assert.deepEqual([몸.model, 몸.reasoning.effort], [루나.모델, 루나.추론]);
  const [글, ...그림] = 몸.input[0].content;
  assert.match(글.text, /첨부 그림은 이 순서로 붙였다: a\.png, b\.jpg[\s\S]*판정해라/);
  const 조각 = { type: 'input_image', image_url: `data:image/png;base64,${PNG.toString('base64')}`, detail: 'high' };
  assert.deepEqual(그림, [조각, 조각]);
  assert.match(알림.join('\n'), /모두 한도/);
  assert.deepEqual(JSON.parse(fs.readFileSync(p.곳('돌림.json'), 'utf8')).키, []);
});

test('모델 이름 가르기: 지금 쓰는 아스트라만 정본이고, 옛 아스트라와 전각 글자로 쓴 이름은 계열로 잡아 막는다', () => {
  for (const 모델 of ['gpt-6.3-astra', 'GPT-6.3-ASTRA', 'gpt-6.3-astra-xhigh', GPT검수.모델]) assert.deepEqual([아스트라모델인가(모델), 아스트라계열인가(모델)], [true, true], 모델);
  for (const 모델 of ['gpt-6-astra', 'gpt-6.2-astra', 'gpt-6.2-astra-xhigh', 'gpt-6.2-astra（본 계정）', 'ｇｐｔ－６．２－ａｓｔｒａ', 'gpt-6.3-astra · gpt-6.2-sol']) assert.deepEqual([아스트라모델인가(모델), 아스트라계열인가(모델)], [false, true], 모델);
  for (const 모델 of ['gpt-6.2-sol', 'gpt-6.2-sol-max · astra-pro', 'gpt-6.2-sol (gpt-6.2-astra)', 'astra-pro', '', null, undefined]) assert.deepEqual([아스트라모델인가(모델), 아스트라계열인가(모델)], [false, false], String(모델));
});

test('GA1 기본 GPT검수(아스트라)는 구독이 모두 한도여도 무료 API 크레딧을 0회 부르고 Pro 구독 전용 막힘(3)으로 끝낸다', async (t) => {
  const p = await 판(t);
  assert.deepEqual([GPT검수.모델, GPT검수.추론], ['gpt-6.3-astra', 'high']);
  for (const 설정 of [GPT검수, { 모델: 'gpt-6.3-astra-xhigh', 추론: 'xhigh' }]) {
    const r = await p.묻기({ 검수설정: 설정 });
    assert.deepEqual([r.결과, r.답, r.꼴, r.코드], ['막힘', '', '계정 없음', 3], 설정.모델);
    assert.match(r.첫줄, /Pro 구독 전용/);
    assert.equal(typeof r.초, 'number');
  }
  // 검수설정을 주지 않으면 기본 GPT검수(아스트라)다
  const 기본 = await p.묻기({ 검수설정: undefined });
  assert.deepEqual([기본.결과, 기본.코드], ['막힘', 3]);
  assert.match(기본.첫줄, /Pro 구독 전용/);
  assert.equal(p.받은.length, 0, 'API 서버에 아무것도 보내지 않는다');
});

test('GA1 옛·비정본 아스트라(gpt-6.2-astra)는 구독 · API 모두 0회 부르고 실행 전 코드 2로 거절하며 기존 답파일을 지우지 않는다', async (t) => {
  const p = await 판(t);
  fs.writeFileSync(p.답파일, '앞 답');
  const r = await p.묻기({ 검수설정: { 모델: 'gpt-6.2-astra', 추론: 'xhigh' } });
  assert.deepEqual([r.결과, r.답, r.꼴, r.코드, r.초], ['막힘', '', '부르기 실패', 2, 0]);
  assert.match(r.첫줄, /옛·비정본 아스트라 모델\(gpt-6\.2-astra\)은 쓸 수 없다 — 정본 아스트라 모델은 gpt-6\.3-astra이다/);
  assert.equal(fs.readFileSync(p.답파일, 'utf8'), '앞 답', '답파일을 지우지 않는다');
  assert.equal(fs.existsSync(p.곳('돌림.json')), false, '구독 돌림을 띄우지 않는다');
  assert.equal(p.받은.length, 0, 'API 서버에 아무것도 보내지 않는다');
});

test('GA2 실행 중 호출자가 검수설정을 바꿔도 입구에서 고정한 모델 · 추론으로 구독 · API를 부른다', async (t) => {
  const p = await 판(t);
  const 설정 = { 모델: 'gpt-6-luna', 추론: 'high' };
  const 약속 = p.묻기({ 검수설정: 설정 });
  설정.모델 = 'gpt-6.3-astra'; 설정.추론 = 'low';   // 바뀐 값을 따랐다면 아스트라 차단으로 API를 부르지 않았을 것이다
  const r = await 약속;
  assert.deepEqual([r.결과, r.경로], ['받음', 'OpenAI API 크레딧'], r.첫줄);
  const 인자 = JSON.parse(fs.readFileSync(p.곳('돌림.json'), 'utf8')).인자;
  assert.equal(인자[인자.indexOf('-m') + 1], 'gpt-6-luna');
  assert.equal(인자[인자.indexOf('-c') + 1], 'model_reasoning_effort="high"');
  assert.equal(p.보냄().length, 1);
  assert.deepEqual([p.보냄()[0].몸.model, p.보냄()[0].몸.reasoning.effort], ['gpt-6-luna', 'high']);
});

test('첫 조직의 크레딧이 바닥이면 다음 조직으로 넘어가 받는다', async (t) => {
  const p = await 판(t, (r) => (r.키 === 키들['org.one'] ? 바닥 : { json: 완료() }));
  const r = await p.묻기();
  assert.deepEqual([r.결과, r.API크레딧?.조직], ['받음', 'org.two'], r.첫줄);
  assert.deepEqual(p.보냄().map((x) => x.키), Object.values(키들));
});

test('구독이 답했거나 · 로그인 필요가 섞였거나 · 다른 오류거나 · 크레딧을 껐으면 API를 부르지 않는다', async (t) => {
  const p = await 판(t);
  const 구독 = await p.묻기({}, { FAKE_EYE: 'ok' });
  assert.deepEqual([구독.결과, 구독.답, 구독.코드, '로그' in 구독, '경로' in 구독], ['받음', '구독 답', 0, false, false]);
  for (const [이름, 옵션, 환경, 꼴] of [
    ['로그인 필요', {}, { FAKE_EYE: 'login' }, '계정 없음'],
    ['모두 한도 글에 로그인 필요가 섞임', {}, { FAKE_EYE: 'mixed' }, '계정 없음'],
    ['다른 오류(종료 1)', {}, { FAKE_EYE: 'fail' }, '부르기 실패'],
    ['API크레딧허용 false', { API크레딧허용: false }, {}, '계정 없음'],
    ['SYNK_GPT_NO_API_CREDIT=1', {}, { SYNK_GPT_NO_API_CREDIT: '1' }, '계정 없음'],
    ['가짜 서버 없는 시험', {}, { SYNK_OPENAI_BASE: undefined }, '계정 없음'],
  ]) {
    const r = await p.묻기(옵션, 환경);
    assert.deepEqual([r.결과, r.꼴], ['막힘', 꼴], 이름);
    assert.doesNotMatch(r.첫줄, /무료 API 크레딧도 실패/, 이름);
  }
  assert.equal(p.받은.length, 0);
});

test('무료 API 조직도 모두 바닥이면 계정 없음(3)으로 막히고 키 조각 · 조직 ID를 남기지 않는다', async (t) => {
  const p = await 판(t, () => 바닥);
  const r = await p.묻기();
  assert.deepEqual([r.결과, r.답, r.꼴, r.코드], ['막힘', '', '계정 없음', 3]);
  assert.match(r.첫줄, /^구독 모두 한도 · 무료 API 크레딧도 실패: /);
  assert.doesNotMatch(r.첫줄, /SECRETORG|WXYZ|sk-test/);
  assert.equal(p.보냄().length, 2);
});

test('모르는 그림 형식 · 없는 그림은 API로 보내기 전에 막히고, 거절과 빈 답도 막힘이다', async (t) => {
  const p = await 판(t);
  fs.writeFileSync(p.곳('c.png'), 'GIF89a....');
  for (const [그림, 말] of [[p.곳('c.png'), /형식이다.*c\.png/], [p.곳('없음.png'), /읽지 못했다\(ENOENT\): 없음\.png/]]) {
    const r = await p.묻기({ 그림들: [그림] });
    assert.deepEqual([r.결과, r.코드], ['막힘', 3]);
    assert.match(r.첫줄, 말);
  }
  assert.equal(p.받은.length, 0);
  for (const [content, 말] of [[[{ type: 'refusal', refusal: '못 본다' }], /거절했다/], [[], /글 답이 비었다/]]) {
    const q = await 판(t, () => ({ json: 완료({ output: [{ type: 'message', content }] }) }));
    const r = await q.묻기();
    assert.equal(r.결과, '막힘');
    assert.match(r.첫줄, 말);
    assert.equal(fs.existsSync(q.답파일), false);
  }
});
test('GA5 구독 돌림이 시간을 거의 다 썼으면(남은 5초 이하) 새 시간을 주지 않고 API를 부르지 않은 채 시간 넘김으로 끝낸다', async (t) => {
  const p = await 판(t);
  // 전체 4초: 가짜 돌림이 「모두 한도」로 끝난 뒤 남은 시간은 5초 이하다
  const r = await p.묻기({ 시간: 4_000 });
  assert.deepEqual([r.결과, r.답, r.꼴, r.코드], ['막힘', '', '답 없음', 3], r.첫줄);
  assert.equal(r.첫줄, '시간 넘김(구독 한도 뒤 API 대체 시간 부족)');
  assert.equal(typeof r.초, 'number');
  assert.equal(p.받은.length, 0, 'API 서버에 아무것도 보내지 않는다');
});
