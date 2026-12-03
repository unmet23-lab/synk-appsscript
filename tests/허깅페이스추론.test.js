'use strict';
// tools/lib/허깅페이스추론.js — 망 없이 _내부.http요청을 바꿔 끼워 시험한다. node --test tests/허깅페이스추론.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const { EventEmitter } = require('events');

const 추론 = require('../tools/lib/허깅페이스추론.js');

const 가짜토큰 = 'hf_SECRETtoken1234567890abcdef';
const 원래 = { http요청: 추론._내부.http요청, 토큰읽기: 추론._내부.토큰읽기 };
const 키순서 = ['때', '월', '모델', '입력토큰', '출력토큰', '비용usd', '비용출처', '왕복초', '메모', '결과'];

function 정상답({ cost, 입 = 1000, 출 = 500, 글 = '답이다' } = {}) {
  const usage = { prompt_tokens: 입, completion_tokens: 출 };
  if (cost !== undefined) usage.cost = cost;
  return { status: 200, body: { model: 'google/gemma-4-26B-A4B-it', choices: [{ message: { content: 글 } }], usage } };
}

function 판짜기(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'hf추론-'));
  const 옛 = { state: process.env.SYNK_HF_STATE, cap: process.env.SYNK_HF_INFER_MONTHLY_CAP_USD };
  process.env.SYNK_HF_STATE = 폴더;
  delete process.env.SYNK_HF_INFER_MONTHLY_CAP_USD;
  const 판 = { 폴더, 요청: [], 답들: [] };
  추론._내부.토큰읽기 = () => 가짜토큰;
  추론._내부.http요청 = async (방법, url, 토큰, 본문) => {
    판.요청.push({ 방법, url, 토큰, 본문 });
    return 판.답들.length ? 판.답들.shift() : 정상답();
  };
  판.장부 = () => {
    const p = path.join(폴더, '추론장부.jsonl');
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x)) : [];
  };
  t.after(() => {
    Object.assign(추론._내부, 원래);
    if (옛.state === undefined) delete process.env.SYNK_HF_STATE; else process.env.SYNK_HF_STATE = 옛.state;
    if (옛.cap !== undefined) process.env.SYNK_HF_INFER_MONTHLY_CAP_USD = 옛.cap;
    fs.rmSync(폴더, { recursive: true, force: true });
  });
  return 판;
}

const 이번달 = () => 추론._내부.지금KST().slice(0, 7);

test('상태는 빈 장부에서 0과 기본 상한 1.80을 준다', (t) => {
  판짜기(t);
  const d = 추론.상태();
  assert.equal(d.누적usd, 0);
  assert.equal(d.상한usd, 1.8);
  assert.equal(d.남은usd, 1.8);
  assert.equal(d.호출수, 0);
  assert.equal(d.멈춤, false);
  assert.match(d.월, /^\d{4}-\d{2}$/);
});

test('usage.cost를 그대로 장부에 적고 키 차례는 Python과 같다', async (t) => {
  const 판 = 판짜기(t);
  판.답들.push(정상답({ cost: 0.0123 }));
  const out = await 추론.묻기('안녕', { 메모: '시험' });
  assert.equal(out.답, '답이다');
  assert.equal(out.비용usd, 0.0123);
  assert.equal(out.비용출처, 'api');
  const 줄 = 판.장부().at(-1);
  assert.deepEqual(Object.keys(줄), 키순서);
  assert.equal(줄.비용출처, 'api');
  assert.equal(줄.결과, '됨');
  assert.match(줄.때, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/);
  assert.equal(판.요청[0].본문.model, 'google/gemma-4-26B-A4B-it');
  assert.equal(판.요청[0].url, 'https://router.huggingface.co/v1/chat/completions');
});

test('cost가 없으면 프리셋 단가로 추정한다', async (t) => {
  const 판 = 판짜기(t);
  판.답들.push(정상답({ 입: 1_000_000, 출: 1_000_000 }));
  const out = await 추론.묻기('x', { 모델: '고품질' });
  assert.equal(out.비용usd, 1.114);
  assert.equal(out.비용출처, '추정');
  assert.equal(판.요청[0].본문.model, 'Qwen/Qwen3.6-35B-A3B');
});

test('Python이 쓴 줄(띄어 쓴 JSON)도 같은 달 누적에 센다', (t) => {
  const 판 = 판짜기(t);
  const py줄 = `{"때": "${이번달()}-01T09:00:00+09:00", "월": "${이번달()}", "모델": "openai/gpt-oss-120b", "입력토큰": 10, "출력토큰": 5, "비용usd": 0.25, "비용출처": "api", "왕복초": 1.2, "메모": "파이썬", "결과": "됨"}`;
  fs.writeFileSync(path.join(판.폴더, '추론장부.jsonl'),
    `${py줄}\n{"월":"2000-01","비용usd":9}\n\n`, 'utf8');
  const d = 추론.상태();
  assert.equal(d.누적usd, 0.25);
  assert.equal(d.호출수, 1);
});

test('월 상한 1.80에 닿으면 망에 나가지 않고 막는다', async (t) => {
  const 판 = 판짜기(t);
  fs.writeFileSync(path.join(판.폴더, '추론장부.jsonl'), JSON.stringify({ 월: 이번달(), 비용usd: 1.8 }) + '\n');
  await assert.rejects(추론.묻기('x'), { name: '추론한도초과' });
  assert.equal(판.요청.length, 0);
  const 원래err = console.error;
  console.error = () => {};
  try { assert.equal(await 추론.main(['묻기', 'x']), 2); } finally { console.error = 원래err; }
});

test('최악 비용을 더해 넘칠 것 같아도 막는다', async (t) => {
  const 판 = 판짜기(t);
  fs.writeFileSync(path.join(판.폴더, '추론장부.jsonl'), JSON.stringify({ 월: 이번달(), 비용usd: 1.7999 }) + '\n');
  await assert.rejects(추론.묻기('x', { 모델: '고품질', 최대토큰: 4096 }), { name: '추론한도초과' });
  assert.equal(판.요청.length, 0);
});

test('상한은 환경으로 낮추되 2달러 위로는 못 올린다', (t) => {
  판짜기(t);
  process.env.SYNK_HF_INFER_MONTHLY_CAP_USD = '0.5';
  assert.equal(추론.월상한읽기(), 0.5);
  process.env.SYNK_HF_INFER_MONTHLY_CAP_USD = '50';
  assert.equal(추론.월상한읽기(), 2);
  process.env.SYNK_HF_INFER_MONTHLY_CAP_USD = '글자';
  assert.equal(추론.월상한읽기(), 1.8);
  delete process.env.SYNK_HF_INFER_MONTHLY_CAP_USD;
});

test('402면 멈춤 파일을 남기고 다시 불러도 막다가 풀기(확인)로 푼다', async (t) => {
  const 판 = 판짜기(t);
  판.답들.push({ status: 402, body: { error: 'payment required' } });
  await assert.rejects(추론.묻기('x'), { name: '추론멈춤' });
  assert.ok(fs.existsSync(path.join(판.폴더, '추론멈춤.json')));
  assert.equal(판.장부().at(-1).결과, '402 멈춤');
  await assert.rejects(추론.묻기('x'), { name: '추론멈춤' });
  assert.equal(판.요청.length, 1);
  assert.equal((await 추론.풀기(false)).풀었다, false);
  assert.equal(추론.상태().멈춤, true);
  assert.equal((await 추론.풀기(true)).풀었다, true);
  assert.equal(추론.상태().멈춤, false);
  await 추론.묻기('x');
  assert.equal(판.요청.length, 2);
});

test('Python이 건 멈춤 파일도 똑같이 막는다', async (t) => {
  const 판 = 판짜기(t);
  fs.writeFileSync(path.join(판.폴더, '추론멈춤.json'), JSON.stringify({ 까닭: '파이썬 402', 때: 'x', 상태코드: 402 }));
  await assert.rejects(추론.묻기('x'), /파이썬 402/);
  assert.equal(판.요청.length, 0);
});

test('토큰은 출력 · 오류 · 장부 어디에도 찍히지 않는다', async (t) => {
  const 판 = 판짜기(t);
  판.답들.push({ status: 500, body: `echo Bearer ${가짜토큰}` }, 정상답({ cost: 0.001 }));
  const 찍힌 = [];
  const [log, err] = [console.log, console.error];
  console.log = (...a) => 찍힌.push(a.join(' '));
  console.error = (...a) => 찍힌.push(a.join(' '));
  try {
    assert.equal(await 추론.main(['묻기', 'x']), 1);
    assert.equal(await 추론.main(['묻기', 'x', '--json']), 0);
    assert.equal(await 추론.main(['상태', '--json']), 0);
  } finally {
    console.log = log;
    console.error = err;
  }
  const 모두 = 찍힌.join('\n') + fs.readFileSync(path.join(판.폴더, '추론장부.jsonl'), 'utf8');
  assert.ok(!모두.includes(가짜토큰));
  assert.ok(!모두.includes('SECRETtoken'));
  assert.equal(판.요청[0].토큰, 가짜토큰);
});

test('낡은 잠금(60초 넘음)은 걷고 부른다', async (t) => {
  const 판 = 판짜기(t);
  const 자물쇠 = path.join(판.폴더, '추론.lock');
  fs.writeFileSync(자물쇠, '');
  const 옛 = new Date(Date.now() - 120000);
  fs.utimesSync(자물쇠, 옛, 옛);
  await 추론.묻기('x');
  assert.ok(!fs.existsSync(자물쇠));
});

test('분류는 후보 밖 답을 버린다', async (t) => {
  const 판 = 판짜기(t);
  판.답들.push(정상답({ 글: '{"분류": "광고"}' }), 정상답({ 글: '{"분류": "딴것"}' }));
  assert.equal((await 추론.분류하기('글', ['광고', '일상'])).분류, '광고');
  assert.equal((await 추론.분류하기('글', ['광고', '일상'])).분류, null);
  assert.deepEqual(판.요청[0].본문.response_format, { type: 'json_object' });
});

// ── 교차 검수 지적(2026-12-04) — Python 시험과 같은 규격 ──
const 조용히 = async (일) => {
  const [log, err] = [console.log, console.error];
  console.log = () => {};
  console.error = () => {};
  try { return await 일(); } finally { console.log = log; console.error = err; }
};

test('등록 안 된 모델과 provider 지정은 망에 나가지 않고 끝 코드 2 (CA2 · GA7)', async (t) => {
  const 판 = 판짜기(t);
  for (const 모델 of ['누군가/모르는', 'google/gemma-4-26B-A4B-it:fireworks-ai', '빠름:cerebras', 'constructor']) {
    await assert.rejects(async () => 추론.묻기('x', { 모델 }), { name: '추론모델미등록' });
    assert.equal(await 조용히(() => 추론.main(['묻기', 'x', '--모델', 모델])), 2);
  }
  assert.equal(판.요청.length, 0);
});

test('ZeroGPU 넘침이면 막고, 확인하면 풀리고, 새로 넘치면 다시 막는다 (GA6)', async (t) => {
  const 판 = 판짜기(t);
  const 쓰기 = (이름, 글) => fs.writeFileSync(path.join(판.폴더, 이름), 글);
  쓰기('멈춤.json', '{}');
  await assert.rejects(추론.묻기('x'), /결제 화면/);
  assert.equal((await 추론.풀기(true)).풀었다, false);
  fs.rmSync(path.join(판.폴더, '멈춤.json'));
  const 줄 = (초, 넘친초) => JSON.stringify({ 때: `${이번달()}-01T00:00:0${초}+09:00`, 넘친초 }) + '\n';
  쓰기('사용기록.jsonl', 줄(1, 0) + JSON.stringify({ 때: '2000-01-01T00:00:00+09:00', 넘친초: 9 }));
  await 추론.묻기('x');
  쓰기('사용기록.jsonl', 줄(1, 3.5));
  await assert.rejects(추론.묻기('x'), { name: '추론멈춤' });
  assert.equal(추론.상태().멈춤, true);
  assert.equal((await 추론.풀기(true, 1)).풀었다, true);
  await 추론.묻기('x');
  쓰기('사용기록.jsonl', 줄(1, 3.5) + 줄(2, 1));
  await assert.rejects(추론.묻기('x'), { name: '추론멈춤' });
  assert.equal(판.요청.length, 2);
});

test('과금됐을 수 있는 실패는 최악 비용, 거절은 0 (CA3 · GA8)', async (t) => {
  const 판 = 판짜기(t);
  const 최악 = 0.000617; // (1글자 + 16) × 0.15/1M + 1024 × 0.6/1M
  for (const [status, body, 있음] of [[500, 'x', true], [504, '', true], [200, '깨진 글', true], [429, 'x', false], [401, 'x', false]]) {
    판.답들.push({ status, body });
    await assert.rejects(추론.묻기('x'), { name: '추론오류' });
    assert.ok(Math.abs(판.장부().at(-1).비용usd - (있음 ? 최악 : 0)) < 1e-6, String(status));
  }
  추론._내부.http요청 = async () => { throw new Error('시간 넘김'); };
  await assert.rejects(추론.묻기('x'), { name: '추론오류' });
  assert.equal(판.장부().at(-1).비용출처, '보수추정');
  assert.ok(판.장부().at(-1).비용usd > 0);
});

test('usage가 없거나 0이면 글 길이로 어림한다 (CA3 · GA8)', async (t) => {
  const 판 = 판짜기(t);
  for (const usage of [undefined, null, {}, { prompt_tokens: 0, completion_tokens: 0 }, []]) {
    const 답 = 정상답({ 글: '나'.repeat(100) });
    답.body.usage = usage;
    판.답들.push(답);
    const out = await 추론.묻기('가'.repeat(1000));
    assert.deepEqual([out.입력토큰, out.출력토큰, out.비용출처, out.비용usd], [1000, 100, '보수추정', 0.00021]);
  }
});

test('402는 장부를 못 써도 멈춤이 남는다 (GA11)', async (t) => {
  const 판 = 판짜기(t);
  판.답들.push({ status: 402, body: 'x' });
  t.mock.method(fs, 'appendFileSync', () => { throw Object.assign(new Error('잠김'), { code: 'EACCES' }); });
  await assert.rejects(추론.묻기('x'), { name: '추론멈춤' });
  assert.ok(fs.existsSync(path.join(판.폴더, '추론멈춤.json')));
});

test('상태 파일이 깨졌거나 못 읽으면 부르지 않는다 (GA10)', async (t) => {
  const 판 = 판짜기(t);
  for (const 글 of ['{깨짐', 'null', '[]', '']) {
    fs.writeFileSync(path.join(판.폴더, '추론멈춤.json'), 글);
    await assert.rejects(추론.묻기('x'), { name: '추론멈춤' });
  }
  assert.equal((await 추론.풀기(true)).풀었다, true);
  for (const 이름 of ['추론멈춤.json', '추론장부.jsonl', '사용기록.jsonl']) {
    fs.mkdirSync(path.join(판.폴더, 이름));
    await assert.rejects(추론.묻기('x'));
    fs.rmdirSync(path.join(판.폴더, 이름));
  }
  assert.equal(판.요청.length, 0);
});

test('줄 구분자가 든 메모도 한 줄로 남는다 (GA12)', async (t) => {
  const 판 = 판짜기(t);
  const 메모 = '가\u2028나\u2029다';
  await 추론.묻기('x', { 메모 });
  assert.doesNotMatch(fs.readFileSync(path.join(판.폴더, '추론장부.jsonl'), 'utf8'), /[\u2028\u2029]/);
  assert.equal(판.장부()[0].메모, 메모);
});

test('남이 새로 잡은 잠금은 치우지도 풀지도 않는다 (CA5 · GA9)', async (t) => {
  const 판 = 판짜기(t);
  const 자물쇠 = path.join(판.폴더, '추론.lock');
  추론._내부.낡은잠금치우기(자물쇠);
  fs.writeFileSync(자물쇠, 'new');
  추론._내부.낡은잠금치우기(자물쇠);
  assert.equal(fs.readFileSync(자물쇠, 'utf8'), 'new');
  fs.rmSync(자물쇠);
  await 추론._내부.잠그고(async () => fs.writeFileSync(자물쇠, 'other'));
  assert.equal(fs.readFileSync(자물쇠, 'utf8'), 'other');
  assert.deepEqual(fs.readdirSync(판.폴더).filter((x) => x.includes('.stale.')), []);
});

test('응답이 끊기면 기다리지 않고 실패하고, 402는 끊겨도 402다 (CA4 · GA20)', async (t) => {
  const 부르기 = (statusCode, 끊기) => {
    const req = Object.assign(new EventEmitter(), { write() {}, destroy() {}, end() {
      const res = Object.assign(new EventEmitter(), { statusCode });
      setImmediate(() => { 받기(res); res.emit('data', Buffer.from('{"a"')); 끊기(res); });
    } });
    let 받기;
    const 가짜 = t.mock.method(https, 'request', (url, 옵션, cb) => { 받기 = cb; return req; });
    return 원래.http요청('POST', 'https://example.invalid', 't', {}).finally(() => 가짜.mock.restore());
  };
  await assert.rejects(부르기(200, (r) => r.emit('error', new Error('ECONNRESET'))), /ECONNRESET/);
  await assert.rejects(부르기(200, (r) => r.emit('aborted')), /응답 중단/);
  await assert.rejects(부르기(200, (r) => r.emit('close')), /끝나기 전에/);
  assert.equal((await 부르기(402, (r) => r.emit('aborted'))).status, 402);
  assert.deepEqual(await 부르기(200, (r) => { r.emit('data', Buffer.from(':1}')); r.emit('end'); r.emit('close'); }), { status: 200, body: { a: 1 } });
});

test('빈 답은 비용을 적고 실패한다 (GA21)', async (t) => {
  const 판 = 판짜기(t);
  for (const 글 of [null, '', '  \n']) {
    판.답들.push(정상답({ cost: 0.002, 글 }));
    await assert.rejects(추론.묻기('x'), { name: '추론오류' });
    assert.deepEqual([판.장부().at(-1).결과, 판.장부().at(-1).비용usd], ['실패: 빈응답', 0.002]);
  }
  판.답들.push(정상답({ 글: null }));
  assert.equal(await 조용히(() => 추론.main(['묻기', 'x'])), 1);
});

test('분류는 코드 펜스를 벗기고 짧은 후보에 속지 않는다 (CA6 · GA22)', () => {
  assert.equal(추론.분류고르기('```json\n{"분류": "비정상", "까닭": "정상 아님"}\n```', ['정상', '비정상']), '비정상');
  assert.equal(추론.분류고르기('비정상입니다', ['정상', '비정상']), null);
  assert.equal(추론.분류고르기('분류: 품질\n까닭: 가격 이야기가 아니다', ['가격', '품질']), '품질');
  assert.equal(추론.분류고르기('{"분류": "품질", "까닭": "가격 말고', ['가격', '품질']), '품질');
});

// ── 2차 교차 검수(2026-12-04) — Python 시험과 같은 규격 ──
const 최악 = 0.00061695; // ('x' 한 글자 + 16) × 0.15/1M + 1024 × 0.6/1M

test('낡은 잠금은 청소 차례를 맡은 하나만 걷는다 (GA6 · GB3 · CB7)', (t) => {
  const 판 = 판짜기(t);
  const 자물쇠 = path.join(판.폴더, '추론.lock');
  const 청소 = `${자물쇠}.gc`;
  const 낡게 = (p, 초) => { const d = new Date(Date.now() - 초 * 1000); fs.utimesSync(p, d, d); };
  fs.writeFileSync(자물쇠, 'old');
  낡게(자물쇠, 120);
  fs.mkdirSync(청소); // 남이 청소 중이면 손대지 않는다
  assert.equal(추론._내부.낡은잠금치우기(자물쇠), false);
  assert.ok(fs.existsSync(자물쇠) && fs.existsSync(청소));
  낡게(청소, 40); // 청소하던 쪽이 죽었으면 걷고 다시
  assert.equal(추론._내부.낡은잠금치우기(자물쇠), false);
  assert.ok(!fs.existsSync(청소));
  const 진짜 = fs.mkdirSync;
  t.mock.method(fs, 'mkdirSync', (...a) => { 진짜(...a); fs.unlinkSync(자물쇠); fs.writeFileSync(자물쇠, 'new'); }); // 그사이 새 주인
  t.mock.method(fs, 'renameSync', () => { throw new Error('옮기면 안 된다'); });
  assert.equal(추론._내부.낡은잠금치우기(자물쇠), true);
  assert.equal(fs.readFileSync(자물쇠, 'utf8'), 'new');
  assert.ok(!fs.existsSync(청소));
});

test('장부를 못 쓰면 부르지 않고, 부른 뒤 못 쓰면 멈춘다 (GA4 · GB4 · CB2)', async (t) => {
  const 판 = 판짜기(t);
  const 장부 = path.join(판.폴더, '추론장부.jsonl');
  fs.writeFileSync(장부, '');
  fs.chmodSync(장부, 0o444);
  try { await assert.rejects(추론.묻기('x')); } finally { fs.chmodSync(장부, 0o666); }
  assert.equal(판.요청.length, 0);
  const 멈춤 = path.join(판.폴더, '추론멈춤.json');
  t.mock.method(fs, 'appendFileSync', () => { throw Object.assign(new Error('꽉 참'), { code: 'ENOSPC' }); });
  for (const 답 of [정상답(), 정상답({ 글: '' }), { status: 500, body: 'x' }]) {
    판.답들.push(답);
    await assert.rejects(추론.묻기('x'), { name: '추론상태오류' });
    assert.match(JSON.parse(fs.readFileSync(멈춤, 'utf8')).까닭, /과금 누락/);
    const 번 = 판.요청.length;
    await assert.rejects(추론.묻기('x'), { name: '추론멈춤' });
    assert.equal(판.요청.length, 번);
    fs.rmSync(멈춤);
  }
  추론._내부.http요청 = async () => { throw new Error('늦음'); };
  await assert.rejects(추론.묻기('x'), { name: '추론상태오류' });
  assert.ok(fs.existsSync(멈춤));
});

test('깨진 장부면 막고, 끊긴 줄에는 안 붙인다 (GA5 · GB5 · CB1)', async (t) => {
  const 판 = 판짜기(t);
  const 장부 = path.join(판.폴더, '추론장부.jsonl');
  const 줄 = JSON.stringify({ 월: 이번달(), 비용usd: 0.5 });
  for (const 글 of [`${줄}\n{"월":"2026\n`, `${줄}${줄}\n`, '[]\n', '5\n', '\0\0\n']) {
    fs.writeFileSync(장부, 글);
    await assert.rejects(추론.묻기('x'), /추론 장부 손상/);
    assert.equal(await 조용히(() => 추론.main(['상태'])), 1);
  }
  fs.writeFileSync(장부, '');
  const 사용 = path.join(판.폴더, '사용기록.jsonl');
  fs.writeFileSync(사용, '{깨짐\n');
  await assert.rejects(추론.묻기('x'), { name: '추론상태오류' });
  fs.rmSync(사용);
  assert.equal(판.요청.length, 0);
  fs.writeFileSync(장부, 줄); // 개행 없이 끝난 장부
  await 추론.묻기('x');
  await 추론.묻기('x');
  assert.equal(판.장부().length, 3);
  assert.doesNotMatch(fs.readFileSync(장부, 'utf8'), /\n\n/);
});

test('풀기는 ZeroGPU 멈춤이 먼저고, 잠금 안에서 402만 지운다 (GA7 · GB6 · GB7 · CB3)', async (t) => {
  const 판 = 판짜기(t);
  const 멈춤 = path.join(판.폴더, '추론멈춤.json');
  fs.writeFileSync(멈춤, JSON.stringify({ 까닭: '402', 때: 'x' }));
  fs.writeFileSync(path.join(판.폴더, '멈춤.json'), '{}');
  assert.deepEqual(await 추론.풀기(true), { 멈춤: true, 풀었다: false, 까닭: '먼저 허깅페이스.py 풀기 --확인으로 ZeroGPU 멈춤을 풀어라' });
  assert.ok(fs.existsSync(멈춤));
  fs.rmSync(path.join(판.폴더, '멈춤.json'));
  let 끝 = false;
  let 기다린것;
  await 추론._내부.잠그고(async () => { // 남이 잠금을 쥔 동안은 지우지 않는다
    기다린것 = 추론.풀기(true).then((d) => { 끝 = true; return d; });
    await new Promise((r) => setTimeout(r, 250));
    assert.equal(끝, false);
    assert.ok(fs.existsSync(멈춤));
  });
  assert.equal((await 기다린것).풀었다, true);
  assert.ok(!fs.existsSync(멈춤));
  assert.ok(!fs.existsSync(path.join(판.폴더, '추론넘침확인.json')));
  assert.deepEqual(await 추론.풀기(true), { 멈춤: false, 풀었다: false });
});

test('넘침을 풀면 확인한 잔액이 상한이다 (GB6 · CB3)', async (t) => {
  const 판 = 판짜기(t);
  const 때 = `${이번달()}-01T00:00:01+09:00`;
  const 확인 = path.join(판.폴더, '추론넘침확인.json');
  fs.writeFileSync(path.join(판.폴더, '사용기록.jsonl'), JSON.stringify({ 때, 넘친초: 3 }) + '\n');
  assert.equal((await 추론.풀기(true)).풀었다, true);
  const v = JSON.parse(fs.readFileSync(확인, 'utf8'));
  assert.deepEqual([v.까지, v.남은잔액usd], [때, 0]);
  await assert.rejects(추론.묻기('x'), { name: '추론한도초과' });
  assert.equal(await 조용히(() => 추론.main(['풀기', '--확인', '--남은잔액', '0.0001'])), 0); // 다시 적을 수 있다
  for (const 틀림 of ['nan', '-1', 'Infinity', '']) assert.equal(await 조용히(() => 추론.main(['풀기', '--확인', '--남은잔액', 틀림])), 1);
  assert.equal(추론.상태().상한usd, 0.0001);
  await assert.rejects(추론.묻기('x'), { name: '추론한도초과' });
  assert.equal(판.요청.length, 0);
  await 추론.풀기(true, 50);
  assert.equal(추론._내부.유효월상한(), 1.8);
  await 추론.묻기('x');
  for (const [글, 기대] of [['{깨짐', 0], [JSON.stringify({ 까지: 때 }), 0], [JSON.stringify({ 까지: 때, 남은잔액usd: 'x', 때 }), 0],
    [JSON.stringify({ 까지: '2000-01-01', 남은잔액usd: 0, 때: '2000-01-02' }), 1.8]]) {
    fs.writeFileSync(확인, 글);
    assert.equal(추론._내부.유효월상한(), 기대, 글);
  }
});

const 가짜요청 = (t, 하기, 시간초 = 180) => {
  const req = new EventEmitter();
  req.write = () => {};
  req.destroy = () => { req.부서짐 = true; };
  req.end = () => setImmediate(() => 하기(req, req.받기));
  const 가짜 = t.mock.method(https, 'request', (url, 옵션, cb) => { req.받기 = cb; return req; });
  return 원래.http요청('POST', 'https://example.invalid', 't', {}, 시간초).finally(() => 가짜.mock.restore());
};
const 답머리 = (statusCode) => Object.assign(new EventEmitter(), { statusCode });

test('402 머리글 뒤에는 무엇으로 끊겨도 402다 (GA8)', async (t) => {
  for (const 끊기 of [(req) => req.emit('error', new Error('ECONNRESET')), (req, res) => res.emit('error', new Error('x')),
    (req, res) => res.emit('aborted'), (req, res) => res.emit('close'), (req) => req.emit('timeout')]) {
    const 답 = await 가짜요청(t, (req, 받기) => { const res = 답머리(402); 받기(res); 끊기(req, res); });
    assert.equal(답.status, 402);
  }
  await assert.rejects(가짜요청(t, (req, 받기) => { 받기(답머리(200)); req.emit('error', new Error('끊김')); }), /끊김/);
});

test('전체 시간을 넘기면 조금씩 오더라도 끊는다 (GA20 · GB17)', async (t) => {
  const 흘리기 = (코드) => {
    let 본;
    let 흐름;
    return 가짜요청(t, (req, 받기) => {
      본 = req;
      const res = 답머리(코드);
      받기(res);
      흐름 = setInterval(() => res.emit('data', Buffer.from('x')), 20);
    }, 0.15).finally(() => { clearInterval(흐름); assert.ok(본.부서짐); });
  };
  await assert.rejects(흘리기(200), /전체 응답 제한 시간 초과/);
  assert.equal((await 흘리기(402)).status, 402);
});

test('닿기 전 실패는 0원, 닿은 뒤는 최악 (CA5)', async (t) => {
  const 판 = 판짜기(t);
  const 볼것 = ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH'].map((code) => [{ code }, 0, '연결전실패']);
  볼것.push([{ code: 'ECONNREFUSED', syscall: 'connect' }, 0, '연결전실패'], [{ code: 'EHOSTUNREACH', syscall: 'read' }, 최악, '보수추정'],
    [{ code: 'ECONNRESET' }, 최악, '보수추정'], [{}, 최악, '보수추정']);
  for (const [덧, 비용, 출처] of 볼것) {
    추론._내부.http요청 = () => 가짜요청(t, (req) => req.emit('error', Object.assign(new Error('x'), 덧))); // 코드가 http요청을 지나도 남는다
    await assert.rejects(추론.묻기('x'), { name: '추론오류' });
    assert.deepEqual([판.장부().at(-1).비용usd, 판.장부().at(-1).비용출처], [비용, 출처], JSON.stringify(덧));
  }
});

test('잘린 답과 usage 없는 답은 넉넉히 센다 (GB8 · CB4)', async (t) => {
  const 판 = 판짜기(t);
  const 답 = (글, 끝 = 'length', usage = undefined) => {
    const d = 정상답({ 글 });
    d.body.choices[0].finish_reason = 끝;
    d.body.usage = usage;
    판.답들.push(d);
  };
  답('가나');
  let out = await 추론.묻기('다라마', { 최대토큰: 100 });
  assert.deepEqual([out.입력토큰, out.출력토큰, out.비용출처, out.잘림], [3, 100, '보수추정', true]);
  답('가나', 'stop');
  out = await 추론.묻기('다라마', { 최대토큰: 100 });
  assert.deepEqual([out.출력토큰, out.잘림], [2, undefined]);
  for (const 빈 of ['', null, ' ']) {
    답(빈, 'stop');
    await assert.rejects(추론.묻기('x', { 최대토큰: 100 }), { name: '추론오류' });
    assert.deepEqual([판.장부().at(-1).출력토큰, 판.장부().at(-1).비용출처], [100, '보수추정']);
  }
  답('가', 'length', { prompt_tokens: 5, completion_tokens: 7, cost: 0.01 });
  out = await 추론.묻기('x');
  assert.deepEqual([out.출력토큰, out.비용출처, out.잘림], [7, 'api', true]);
  답('가', 'stop', { cost: 0.5 });
  assert.equal((await 추론.묻기('x')).비용usd, 0.5);
});

test('토큰 자리는 허깅페이스 표준과 같다 (GA9)', (t) => {
  const 판 = 판짜기(t);
  const 이름들 = ['HF_TOKEN', 'HF_TOKEN_PATH', 'HF_HOME'];
  const 옛 = 이름들.map((k) => process.env[k]);
  t.after(() => 이름들.forEach((k, i) => { if (옛[i] === undefined) delete process.env[k]; else process.env[k] = 옛[i]; }));
  fs.writeFileSync(path.join(판.폴더, '따로'), 'hf_path\n');
  fs.writeFileSync(path.join(판.폴더, 'token'), 'hf_home\n');
  Object.assign(process.env, { HF_TOKEN: 'hf_env', HF_TOKEN_PATH: path.join(판.폴더, '따로'), HF_HOME: 판.폴더 });
  assert.equal(원래.토큰읽기(), 'hf_env');
  delete process.env.HF_TOKEN;
  assert.equal(원래.토큰읽기(), 'hf_path');
  delete process.env.HF_TOKEN_PATH;
  assert.equal(원래.토큰읽기(), 'hf_home');
});

test('@로 시작하는 글은 파일로 안 읽고, 파일은 --파일로만 (GB15 · CA4 · CB6)', async (t) => {
  const 판 = 판짜기(t);
  const p = path.join(판.폴더, '비밀.env');
  fs.writeFileSync(p, 'SECRET=1');
  const 끝글 = () => 판.요청.at(-1).본문.messages.at(-1).content;
  for (const [명령, ...덧] of [['묻기'], ['요약'], ['분류', '--후보', '가,나']]) {
    assert.equal(await 조용히(() => 추론.main([명령, `@${p}`, ...덧])), 0);
    assert.equal(끝글(), `@${p}`);
    assert.equal(await 조용히(() => 추론.main([명령, '--파일', p, ...덧])), 0);
    assert.equal(끝글(), 'SECRET=1');
    const 번 = 판.요청.length;
    for (const 나쁨 of [['--파일', `${p}없음`], ['--파일', 판.폴더], [], ['글', '--파일', p]]) {
      assert.equal(await 조용히(() => 추론.main([명령, ...나쁨, ...덧])), 2);
    }
    assert.equal(판.요청.length, 번);
  }
  assert.equal(await 조용히(() => 추론.main(['묻기', '--파일'])), 2);
});

test('분류는 0을 살리고 겹치는 후보는 애매하다고 본다 (GA17 · GB16)', () => {
  assert.equal(추론.분류고르기('{"분류": 0}', ['0', '1']), '0');
  assert.equal(추론.분류고르기('{"분류": null}', ['0', 'null']), null);
  assert.equal(추론.분류고르기('환불 요청 처리 상태', ['환불 요청', '요청 처리 상태']), null);
  assert.equal(추론.분류고르기('분류는 환불 요청', ['환불 요청', '요청 처리 상태']), '환불 요청');
});

test('프리셋은 Python과 같다', () => {
  const py = fs.readFileSync(path.join(__dirname, '..', 'tools', 'lib', '허깅페이스추론.py'), 'utf8');
  for (const [k, v] of Object.entries(추론.프리셋)) assert.ok(py.includes(`'${k}': '${v}'`), `${k} → ${v}`);
});

// ── 3차 교차 검수(2026-12-04) ──
test('남은 잔액은 이미 쓴 돈을 다시 빼지 않는다 (GA7 · GB6)', async (t) => {
  const 판 = 판짜기(t);
  const 확인 = path.join(판.폴더, '추론넘침확인.json');
  fs.writeFileSync(path.join(판.폴더, '추론장부.jsonl'), JSON.stringify({ 월: 이번달(), 비용usd: 0.5 }) + '\n');
  await 추론.풀기(true, 0.3);
  const v = JSON.parse(fs.readFileSync(확인, 'utf8'));
  assert.deepEqual([v.기준누적usd, v.남은잔액usd], [0.5, 0.3]);
  assert.deepEqual([추론.상태().상한usd, 추론.상태().남은usd], [0.8, 0.3]);
  판.답들.push(정상답({ cost: 0.3 }));
  await 추론.묻기('x');
  await assert.rejects(추론.묻기('x'), { name: '추론한도초과' }); // 딱 0.3까지만
  fs.writeFileSync(확인, JSON.stringify({ 때: `${이번달()}-01`, 남은잔액usd: 0.3 }));
  assert.equal(추론._내부.유효월상한(), 0.3); // 옛 기록
});

test('토큰 수가 한쪽만 오면 빠진 쪽을 어림한다 (GA6 · GB4)', async (t) => {
  const 판 = 판짜기(t);
  const 묻고 = async (usage, 끝 = 'stop') => {
    const 답 = 정상답({ 글: '나'.repeat(10) });
    답.body.choices[0].finish_reason = 끝;
    답.body.usage = usage;
    판.답들.push(답);
    const o = await 추론.묻기('가'.repeat(20), { 최대토큰: 100 });
    return [o.입력토큰, o.출력토큰, o.비용출처, o.비용usd];
  };
  assert.deepEqual((await 묻고({ prompt_tokens: 5 })).slice(0, 3), [5, 10, '보수추정']);
  assert.ok(판.장부().at(-1).비용usd > 0.000006);
  assert.deepEqual((await 묻고({ prompt_tokens: 5, completion_tokens: 0 }, 'length')).slice(0, 3), [5, 100, '보수추정']);
  assert.deepEqual((await 묻고({ completion_tokens: 7 })).slice(0, 3), [20, 7, '보수추정']);
  assert.deepEqual((await 묻고({ prompt_tokens: 5, cost: 0.01 })).slice(2), ['api', 0.01]);
});

test('장부 비용이 숫자가 아니면 막는다 (GB5)', async (t) => {
  const 판 = 판짜기(t);
  for (const 값 of ['NaN', '-0.1', '"0.1"', 'null', 'true', '1e999', undefined]) {
    fs.writeFileSync(path.join(판.폴더, '추론장부.jsonl'), `{"월":"${이번달()}"${값 === undefined ? '' : `,"비용usd":${값}`}}\n`);
    await assert.rejects(추론.묻기('x'), { name: '추론상태오류' }, String(값));
  }
  assert.equal(판.요청.length, 0);
});

test('토큰은 첫 줄만 쓰고 오류에도 가린다 (GB9)', async (t) => {
  const 판 = 판짜기(t);
  const 옛 = { HF_TOKEN: process.env.HF_TOKEN, HF_TOKEN_PATH: process.env.HF_TOKEN_PATH };
  t.after(() => { for (const [k, v] of Object.entries(옛)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  const 파일 = path.join(판.폴더, 'token');
  fs.writeFileSync(파일, '\n  plainSecret-1 \r\nplainSecret-2\n');
  delete process.env.HF_TOKEN;
  process.env.HF_TOKEN_PATH = 파일;
  추론._내부.토큰읽기 = 원래.토큰읽기;
  assert.equal(원래.토큰읽기(), 'plainSecret-1');
  const 찍힘 = [];
  const 가짜 = t.mock.method(console, 'error', (x) => 찍힘.push(x));
  assert.equal(await 추론.main(['묻기', '--파일', path.join(판.폴더, 'plainSecret-1')]), 2);
  가짜.mock.restore();
  assert.match(찍힘[0], /\*\*\*/);
  assert.doesNotMatch(찍힘.join(''), /plainSecret/);
});
