/* 오픈AI키 — 용도 「검수」(GPT 구독 몫이 다 찬 날의 GPT 검수, 2026-12-02 판의 장 261202-전체-gpt-review-api).
 * 허용 목록 · 조직별 31일 · 하루 상한 · 장부 예약 · 잠금 · 크레딧 바닥 · 오류 가리기 · 바탕 모드 물어 받기를 본다.
 * 가짜 서버(SYNK_OPENAI_BASE) · 임시 키 목록(SYNK_OPENAI_KEYLIST) · 임시 허용 목록과 장부(SYNK_OPENAI_REVIEW_BUDGET · _LEDGER)만 쓴다 —
 * 실제 API와 ~/SYNK_보안은 건드리지 않는다. 키 값은 모두 지어낸 시험 값이다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { 차례로부르기, 키차례, 부르기오류, 검수장부합, 가리기, 검수출력상한기본 } from '../tools/lib/오픈AI키.mjs';

const 저장소 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const 키A = 'sk-test-review-alpha-0123456789abcdef', 키B = 'sk-test-review-bravo-0123456789abcdef', 키밖 = 'sk-test-review-keyfile-0123456789';
const 단가 = { 'gpt-6.2-sol': { 입력: 2, 캐시입력: 0.5, 캐시쓰기: 2.5, 출력: 10 } };
const 오늘 = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const 날전 = (n) => new Date(Date.now() + 9 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
const 조직 = (이름, 더 = {}) => ({ 이름, '31일상한USD': 50, 하루상한USD: 10, 결제수단없음확인: 오늘(), ...더 });
/** 키 지문 — 키 값 sha256 hex의 앞 16자(모듈의 정의를 따로 적어 맞춰 본다) */
const 지문 = (값) => crypto.createHash('sha256').update(값).digest('hex').slice(0, 16);

/** 가짜 OpenAI. 처리(req) → { 상태, json, 늦게, 머리 } 또는 null(답하지 않음). 받은 요청과 그때 장부 줄 수를 적는다. 머리는 덧붙일 응답 머리다 */
function 서버(처리, 장부 = null) {
  return new Promise((resolve) => {
    const 받은 = [];
    const s = http.createServer((req, res) => {
      let 글 = '';
      req.on('data', (d) => { 글 += d; });
      req.on('end', () => {
        let 몸 = null;
        try { 몸 = 글 ? JSON.parse(글) : null; } catch { /* 몸 없음 */ }
        const r = { 방법: req.method, url: req.url, 키: String(req.headers.authorization || '').replace(/^Bearer /, ''), 몸,
          장부줄: 장부 && fs.existsSync(장부) ? fs.readFileSync(장부, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [] };
        받은.push(r);
        const 답 = 처리(r);
        if (!답) return;   // 답하지 않는다(시간 초과 시험)
        const 보내기 = () => { res.writeHead(답.상태 ?? 200, { 'Content-Type': 'application/json', 'x-request-id': 'req_fake', ...(답.머리 || {}) }); res.end(JSON.stringify(답.json ?? {})); };
        if (답.늦게) setTimeout(보내기, 답.늦게); else 보내기();
      });
    });
    s.listen(0, '127.0.0.1', () => resolve({ s, 받은, 바탕: `http://127.0.0.1:${s.address().port}/v1`, 닫기: () => { s.closeAllConnections?.(); s.close(); } }));
  });
}

/** 임시 키 파일 · 키 목록 · 허용 목록 · 장부 자리. 허용 목록의 조직에 「키지문」 칸이 없으면 같은 이름 키의 지문을 채운다
 *  (칸을 일부러 비우거나 틀리게 하려면 조직에 키지문: undefined · null · '틀린값'을 준다) */
function 자리(t, { 조직들 = [조직('synk.yuh')], 몫 = undefined, 키들 = [{ 이름: 'synk.yuh', 값: 키A }, { 이름: 'q121235', 값: 키B }] } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-credit-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  for (const k of 키들) fs.writeFileSync(path.join(d, `${k.이름}.txt`), `${k.값}\n`);
  fs.writeFileSync(path.join(d, '목록.json'), JSON.stringify(키들.map((k) => ({ 이름: k.이름, 파일: `${k.이름}.txt`, ...(k.안씀 ? { 안씀: k.안씀 } : {}) }))));
  fs.writeFileSync(path.join(d, '밖키.txt'), `${키밖}\n`);
  const 값들 = Object.fromEntries(키들.map((k) => [k.이름, k.값]));
  const 채움 = (o) => (o && typeof o === 'object' && !('키지문' in o) && 값들[o.이름] ? { ...o, 키지문: 지문(값들[o.이름]) } : o);
  const 쓸몫 = 몫 ?? { 조직: 조직들, 단가 };
  if (몫 !== null) fs.writeFileSync(path.join(d, '몫.json'), JSON.stringify(Array.isArray(쓸몫?.조직) ? { ...쓸몫, 조직: 쓸몫.조직.map(채움) } : 쓸몫));
  return { d, 목록: path.join(d, '목록.json'), 몫: path.join(d, '몫.json'), 장부: path.join(d, '장부.jsonl') };
}

async function 환경(z, 바탕, 몸, 더 = {}) {
  const 이름들 = ['SYNK_OPENAI_BASE', 'SYNK_OPENAI_KEYLIST', 'OPENAI_KEY_FILE', 'SYNK_OPENAI_REVIEW_BUDGET', 'SYNK_OPENAI_REVIEW_LEDGER'];
  const 옛 = Object.fromEntries(이름들.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { SYNK_OPENAI_BASE: 바탕, SYNK_OPENAI_KEYLIST: z.목록, SYNK_OPENAI_REVIEW_BUDGET: z.몫, SYNK_OPENAI_REVIEW_LEDGER: z.장부 }, 더);
  if (!('OPENAI_KEY_FILE' in 더)) delete process.env.OPENAI_KEY_FILE;
  try { return await 몸(); } finally { for (const [k, v] of Object.entries(옛)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}

const 요청 = (바탕, 덧 = {}) => () => ({ 주소: `${바탕}/responses`, 몸: JSON.stringify({ model: 'gpt-6.2-sol', reasoning: { effort: 'max' }, input: [{ role: 'user', content: [{ type: 'input_text', text: '검수 묶음 글' }] }], ...덧 }), json: true });
const 사용 = { input_tokens: 1000, input_tokens_details: { cached_tokens: 200 }, output_tokens: 3000, output_tokens_details: { reasoning_tokens: 2500 } };
const 완료 = (id = 'resp_1', usage = 사용) => ({ id, object: 'response', status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{"ok":true}' }] }], ...(usage ? { usage } : {}) });
const 줄들 = (z) => (fs.existsSync(z.장부) ? fs.readFileSync(z.장부, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const 합 = (z, 이름 = 'synk.yuh') => 검수장부합(줄들(z), { 이름, 갱신일: null });
const 값 = (u) => Math.ceil((((u.input_tokens - u.input_tokens_details.cached_tokens) * 2 + u.input_tokens_details.cached_tokens * 0.5 + u.output_tokens * 10) / 1e6 * 1.3) * 1e4) / 1e4;
const 닫힘 = (e) => e instanceof 부르기오류 && e.코드 === 3 && e.보내기전 === true;

test('허용 목록이 없거나 조직이 적혀 있지 않으면 키를 내주지 않고 서버를 부르지 않는다 — OPENAI_KEY_FILE로 건너뛰지 못한다', async (t) => {
  const 가짜 = await 서버(() => ({ json: 완료() }));
  t.after(가짜.닫기);
  const 경우들 = [
    ['파일 없음', { 몫: null }, /허용 목록\(몫\.json\)이 없다/],
    ['조직 빈 배열', { 몫: { 조직: [], 단가 } }, /조직이 적혀 있지 않다/],
    ['조직 칸 없음', { 몫: { 단가 } }, /조직이 적혀 있지 않다/],
    ['결제 수단 없음 확인 날이 없음', { 몫: { 조직: [{ 이름: 'synk.yuh', '31일상한USD': 5, 하루상한USD: 1 }], 단가 } }, /결제수단없음확인/],
    ['확인 날이 앞날', { 몫: { 조직: [조직('synk.yuh', { 결제수단없음확인: '2999-01-01' })], 단가 } }, /결제수단없음확인/],
    ['상한이 0', { 몫: { 조직: [조직('synk.yuh', { 하루상한USD: 0 })], 단가 } }, /하루상한USD/],
    ['키 목록에 없는 조직', { 몫: { 조직: [조직('bake9')], 단가 } }, /살아 있는 키가 없다/],
    ['안씀에 검수', { 키들: [{ 이름: 'synk.yuh', 값: 키A, 안씀: ['검수'] }] }, /「안씀」에 검수가 있다/],
  ];
  for (const [이름, 설정, 말] of 경우들) {
    const z = 자리(t, 설정);
    await 환경(z, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && 말.test(e.message), 이름);
    }, { OPENAI_KEY_FILE: path.join(z.d, '밖키.txt') });
    assert.equal(fs.existsSync(z.장부), false, `${이름}: 장부를 쓰지 않는다`);
  }
  assert.equal(가짜.받은.length, 0, '어느 경우에도 서버를 부르지 않는다');
  // 키 차례만 따로 받는 길은 없다 — 시험 환경에서도
  const z = 자리(t);
  await 환경(z, 가짜.바탕, async () => {
    assert.throws(() => 키차례('검수'), (e) => e instanceof 부르기오류 && e.코드 === 3);
    // 허용 목록이 있으면 그 조직의 키로만 부른다 — OPENAI_KEY_FILE의 키는 쓰지 않는다
    const r = await 차례로부르기(요청(가짜.바탕), { 용도: '검수' });
    assert.equal(r.쓴키, 'synk.yuh');
  }, { OPENAI_KEY_FILE: path.join(z.d, '밖키.txt') });
  assert.deepEqual([...new Set(가짜.받은.map((r) => r.키))], [키A]);
});

test('단가를 모르는 모델 · 출력 상한을 넘는 요청 · 도구 · 흘려 받기 · 다른 주소는 부르지 않는다', async (t) => {
  const 가짜 = await 서버(() => ({ json: 완료() }));
  t.after(가짜.닫기);
  const z = 자리(t, { 몫: { 조직: [조직('synk.yuh')], 단가: { 'gpt-6.2-sol': { 입력: 2, 출력: 10 } } } });
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /단가/.test(e.message), '캐시입력 단가가 빠지면 모르는 단가');
  });
  // 0 단가(어림이 0이 되어 상한이 듣지 않는다)와 비워 둔(null) 예시 그대로도 열리지 않는다
  for (const 빈단가 of [{ 입력: 0, 캐시입력: 0, 출력: 0 }, { 입력: null, 캐시입력: null, 출력: null }]) {
    const z0 = 자리(t, { 몫: { 조직: [조직('synk.yuh')], 단가: { 'gpt-6.2-sol': 빈단가 } } });
    await 환경(z0, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /단가/.test(e.message), JSON.stringify(빈단가));
    });
  }
  const z2 = 자리(t);
  await 환경(z2, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕, { model: 'gpt-7-unknown' }), { 용도: '검수' }), (e) => 닫힘(e) && /gpt-7-unknown의 단가/.test(e.message));
    await assert.rejects(차례로부르기(요청(가짜.바탕, { max_output_tokens: 검수출력상한기본 + 1 }), { 용도: '검수' }), (e) => e.보내기전 && /출력상한토큰/.test(e.message));
    await assert.rejects(차례로부르기(요청(가짜.바탕, { tools: [{ type: 'web_search' }] }), { 용도: '검수' }), (e) => e.보내기전 && /받지 않는 칸 tools/.test(e.message));
    await assert.rejects(차례로부르기(요청(가짜.바탕, { stream: true }), { 용도: '검수' }), (e) => e.보내기전 && /받지 않는 칸 stream/.test(e.message));
    await assert.rejects(차례로부르기(() => ({ 주소: `${가짜.바탕}/images/generations`, 몸: '{"model":"gpt-6.2-sol"}', json: true }), { 용도: '검수' }), (e) => e.보내기전);
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 방법: 'GET' }), (e) => e.보내기전);
  });
  assert.equal(가짜.받은.length, 0);
  assert.equal(fs.existsSync(z2.장부), false);
});

test('부르기 전에 예약을 적고 · 바탕 모드로 보내 끝날 때까지 물어 받고 · 답을 받으면 실제 토큰 값으로 고치고 · 끝나면 지운다', async (t) => {
  let 물음 = 0;
  const z = 자리(t);
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') return { json: { id: 'resp_bg', object: 'response', status: 'queued' } };
    if (r.방법 === 'GET') return { json: ++물음 < 3 ? { id: 'resp_bg', status: 'in_progress' } : 완료('resp_bg') };
    if (r.방법 === 'DELETE') return { json: { id: 'resp_bg', deleted: true } };
    return { 상태: 404, json: { error: { message: 'no' } } };
  }, z.장부);
  t.after(가짜.닫기);
  const r = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5 }));
  assert.equal(r.답.status, 'completed'); assert.equal(r.쓴키, 'synk.yuh');
  const 만들기 = 가짜.받은[0];
  assert.equal(만들기.방법, 'POST');
  assert.deepEqual(만들기.장부줄.map((x) => x.단계), ['예약'], '보내기 전에 예약이 장부에 있다');
  assert.equal(만들기.몸.background, true); assert.equal(만들기.몸.store, true);
  assert.equal(만들기.몸.max_output_tokens, 검수출력상한기본, '출력 위를 허용 목록(기본값)으로 채운다');
  assert.deepEqual(가짜.받은.map((x) => x.방법), ['POST', 'GET', 'GET', 'GET', 'DELETE']);
  const 장부 = 줄들(z);
  assert.deepEqual(장부.map((x) => x.단계), ['예약', '끝']);
  assert.equal(장부[1].예약, 장부[0].예약);
  assert.equal(장부[1].USD, 값(사용)); assert.equal(r.USD, 값(사용)); assert.equal(r.어림USD, 장부[0].어림USD);
  assert.ok(장부[0].어림USD > r.USD, '예약은 위 어림이다');
  assert.equal(합(z).하루, 값(사용), '답을 받은 부름은 실제 값으로 센다');
  assert.equal(JSON.stringify(장부).includes(키A), false);
});

test('답을 못 받은 부름의 예약은 남는다 — 5xx · 끝나지 않음 · 토큰 수 없음. API가 거절한 4xx는 취소한다', async (t) => {
  for (const [이름, 처리, 기대, 던짐] of [
    ['5xx', () => ({ 상태: 500, json: { error: { message: 'server' } } }), '남음', /읽지 못했다|오류/],
    ['끝나지 않음', () => null, '남음', /끝나지 않았다/],
    ['토큰 수 없음', () => ({ json: 완료('resp_n', null) }), '남음', null],
    ['400 거절', () => ({ 상태: 400, json: { error: { code: 'invalid_request', message: 'bad' } } }), '0', /400/],
    ['429 속도 제한', () => ({ 상태: 429, json: { error: { code: 'rate_limit_exceeded', message: 'slow down' } } }), '0', /429/],
  ]) {
    const z = 자리(t);
    const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : 처리(r)));
    try {
      await 환경(z, 가짜.바탕, async () => {
        const p = 차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 300 });
        if (던짐) await assert.rejects(p, (e) => e instanceof 부르기오류 && 던짐.test(e.message), 이름);
        else assert.equal((await p).USD, null, 이름);
      });
      const 예약 = 줄들(z).find((x) => x.단계 === '예약');
      assert.ok(예약, 이름);
      assert.equal(합(z).하루, 기대 === '남음' ? 예약.어림USD : 0, 이름);
      assert.equal(가짜.받은.filter((x) => x.방법 === 'POST').length, 1, `${이름}: 다음 조직으로 넘기지 않는다`);
    } finally { 가짜.닫기(); }
  }
});

test('지난 31일 합과 하루 합이 상한에 닿은 조직은 닫히고, 다음 조직이 있으면 그 조직으로 — 하루는 지난 24시간, 31일 밖 값은 세지 않는다', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_c', null) }));
  t.after(가짜.닫기);
  // 어림 하나를 잰다
  const z0 = 자리(t);
  await 환경(z0, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  const 어림 = 줄들(z0)[0].어림USD;
  const 때 = (시간전) => new Date(Date.now() - 시간전 * 3600e3).toISOString();
  const 미리 = (z, 줄) => fs.writeFileSync(z.장부, 줄.map((x) => JSON.stringify(x)).join('\n') + '\n');
  // 하루 상한: 두 시간 전 예약(답 못 받음)이 남아 있어 하루 상한을 넘는다 → synk.yuh는 닫히고 bake1로 간다
  const z = 자리(t, { 조직들: [조직('synk.yuh', { 하루상한USD: 어림 * 1.5 }), 조직('bake1')], 키들: [{ 이름: 'synk.yuh', 값: 키A }, { 이름: 'bake1', 값: 키B }] });
  미리(z, [{ 때: 때(2), 조직: 'synk.yuh', 단계: '예약', 예약: 'p1', 어림USD: 어림 }]);
  const 알림 = [];
  const r = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수', 알림: (m) => 알림.push(m) }));
  assert.equal(r.쓴키, 'bake1');
  assert.ok(알림.some((m) => /synk\.yuh — 지난 24시간 .*하루 상한/.test(m)), 알림.join('\n'));
  // 25시간 전 줄은 하루에서 빠지고 31일에는 든다 · 40일 전 줄은 어디에도 들지 않는다
  const s = 검수장부합([{ 때: 때(25), 조직: 'x', 단계: '예약', 예약: 'a', 어림USD: 3 }, { 때: 때(40 * 24), 조직: 'x', 단계: '예약', 예약: 'b', 어림USD: 100 },
    { 때: 때(1), 조직: 'x', 단계: '예약', 예약: 'c', 어림USD: 2 }, { 때: 때(0.5), 조직: 'x', 단계: '끝', 예약: 'c', USD: 0.25 },
    { 때: 때(1), 조직: 'x', 단계: '예약', 예약: 'd', 어림USD: 9 }, { 때: 때(1), 조직: 'x', 단계: '취소', 예약: 'd', USD: 0 }], { 이름: 'x', 갱신일: null });
  assert.deepEqual([s.하루, s.달], [0.25, 3.25]);
  // 31일 상한: 열흘 전에 쓴 값 + 이번 어림이 넘으면 닫힌다(조직이 하나뿐이면 서버를 부르지 않고 코드 3)
  const z2 = 자리(t, { 조직들: [조직('synk.yuh', { '31일상한USD': 5 })] });
  미리(z2, [{ 때: 때(240), 조직: 'synk.yuh', 단계: '예약', 예약: 'q', 어림USD: 5 }, { 때: 때(240), 조직: 'synk.yuh', 단계: '끝', 예약: 'q', USD: 5 - 어림 / 2 }]);
  const 앞 = 가짜.받은.length;
  await 환경(z2, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /31일 상한/.test(e.message));
  });
  assert.equal(가짜.받은.length, 앞);
  // 깨진 금액 줄은 쓴 돈을 모르는 것이라 닫는다
  assert.throws(() => 검수장부합([{ 때: 때(1), 조직: 'x', 단계: '예약', 예약: 'e', 어림USD: 'many' }], { 이름: 'x' }), (e) => e.코드 === 3);
});

test('크레딧 바닥 · 키 거절(401)은 예약을 취소하고 다음 조직으로 — 바닥을 본 조직은 알리고 그 주기 동안 닫는다', async (t) => {
  const z = 자리(t, { 조직들: [조직('synk.yuh', { 갱신일: 8 }), 조직('bake1')], 키들: [{ 이름: 'synk.yuh', 값: 키A }, { 이름: 'bake1', 값: 키B }] });
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'DELETE') return { json: {} };
    if (r.키 === 키A) return { 상태: 429, json: { error: { code: 'credit_balance_exhausted', message: 'Your credit balance is too low (org-FAKEORG1234567890abcd).' } } };
    return { json: 완료('resp_b') };
  });
  t.after(가짜.닫기);
  const 알림 = [];
  const r = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수', 알림: (m) => 알림.push(m) }));
  assert.equal(r.쓴키, 'bake1');
  assert.deepEqual(줄들(z).map((x) => `${x.조직}:${x.단계}`), ['synk.yuh:예약', 'synk.yuh:취소', 'synk.yuh:바닥', 'bake1:예약', 'bake1:끝']);
  assert.equal(합(z).하루, 0, '바닥으로 거절된 부름은 값이 나가지 않았다');
  assert.ok(알림.some((m) => /synk\.yuh 조직의 API 크레딧이 바닥났다/.test(m)), 알림.join('\n'));
  assert.ok(합(z).바닥까지 > Date.now() + 30 * 864e5, '갱신일을 모르면 31일 동안 닫는다');
  const s = 검수장부합(줄들(z), { 이름: 'synk.yuh', 갱신일: 8 });
  assert.ok(s.바닥까지 > Date.now() && s.바닥까지 <= Date.now() + 31 * 864e5, '갱신일을 알면 다음 갱신일 0시까지 닫힌다');
  // 다음 부름은 synk.yuh를 부르지 않고 바로 bake1로 간다
  const 앞 = 가짜.받은.filter((x) => x.키 === 키A).length;
  await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  assert.equal(가짜.받은.filter((x) => x.키 === 키A).length, 앞);
  // 갱신일이 지나면 다시 연다(31일 · 갱신일 셈)
  const 옛바닥 = [{ 때: new Date(Date.now() - 40 * 864e5).toISOString(), 조직: 'x', 단계: '바닥' }];
  assert.equal(검수장부합(옛바닥, { 이름: 'x', 갱신일: null }).바닥까지, null);
  assert.equal(검수장부합(옛바닥, { 이름: 'x', 갱신일: 15 }).바닥까지, null);
});

test('오류 글의 키 값 · 가려진 키 조각 · 조직 ID는 던지는 글 · 알림 · 장부 어디에도 남지 않는다', async (t) => {
  const z = 자리(t, { 조직들: [조직('synk.yuh'), 조직('bake1')], 키들: [{ 이름: 'synk.yuh', 값: 키A }, { 이름: 'bake1', 값: 키B }] });
  const 가짜 = await 서버((r) => (r.키 === 키A
    ? { 상태: 401, json: { error: { code: 'invalid_api_key', message: `Incorrect API key provided: sk-test-****************WXYZ. You can find your API key at https://platform.openai.com/account/api-keys. ${키A}` } } }
    : { 상태: 429, json: { error: { code: 'rate_limit_exceeded', message: `Rate limit reached for gpt-6.2-sol in organization org-FAKEORG1234567890abcd on tokens per min. key ${키B}` } } }));
  t.after(가짜.닫기);
  const 알림 = [];
  let 던진 = null;
  await 환경(z, 가짜.바탕, async () => {
    try { await 차례로부르기(요청(가짜.바탕), { 용도: '검수', 알림: (m) => 알림.push(m) }); } catch (e) { 던진 = e; }
  });
  assert.ok(던진 instanceof 부르기오류);
  const 모두 = [던진.message, ...알림, fs.readFileSync(z.장부, 'utf8')].join('\n');
  for (const 비밀 of [키A, 키B, 'WXYZ', 'FAKEORG1234567890abcd', 'sk-test-']) assert.equal(모두.includes(비밀), false, `${비밀}이 남았다:\n${모두}`);
  assert.match(던진.message, /429/);
  // 가리기는 두 번 거쳐도 같다
  const 한번 = 가리기(`x sk-proj-abc org-ABCDEF123456 ****abcd ${키A}`, [키A]);
  assert.equal(가리기(한번), 한번);
});

test('두 실행이 동시에 불러도 장부 합이 상한을 넘지 않는다(잠금 시험 — 프로세스 여섯)', async (t) => {
  const 가짜0 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_m', null) }));
  const z0 = 자리(t);
  await 환경(z0, 가짜0.바탕, () => 차례로부르기(요청(가짜0.바탕), { 용도: '검수' }));
  가짜0.닫기();
  const 어림 = 줄들(z0)[0].어림USD;
  // 하루 상한 = 어림 2.5배 → 동시에 여섯이 불러도 둘만 보낸다(답은 늦게 오고 토큰 수가 없어 예약 어림이 그대로 남는다)
  const z = 자리(t, { 조직들: [조직('synk.yuh', { 하루상한USD: 어림 * 2.5 })] });
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { 늦게: 600, json: 완료('resp_m', null) }));
  t.after(가짜.닫기);
  const 대본 = path.join(z.d, '부름.mjs');
  fs.writeFileSync(대본, `import { 차례로부르기 } from ${JSON.stringify(pathToFileURL(path.join(저장소, 'tools/lib/오픈AI키.mjs')).href)};
const 바탕 = process.env.SYNK_OPENAI_BASE;
try {
  await 차례로부르기(() => ({ 주소: bat(), 몸: ${JSON.stringify(요청('X')().몸)}, json: true }), { 용도: '검수' });
  console.log(JSON.stringify({ ok: true }));
} catch (e) { console.log(JSON.stringify({ ok: false, 코드: e.코드, 말: e.message })); }
function bat() { return \`\${바탕}/responses\`; }
`);
  const env = { ...process.env, SYNK_OPENAI_BASE: 가짜.바탕, SYNK_OPENAI_KEYLIST: z.목록, SYNK_OPENAI_REVIEW_BUDGET: z.몫, SYNK_OPENAI_REVIEW_LEDGER: z.장부 };
  delete env.OPENAI_KEY_FILE;
  const 하나 = () => new Promise((resolve) => {
    const c = spawn(process.execPath, [대본], { env, windowsHide: true });
    let 글 = '';
    c.stdout.on('data', (d) => { 글 += d; });
    c.on('close', () => resolve(JSON.parse(글.trim().split('\n').pop() || '{}')));
  });
  const 결과 = await Promise.all(Array.from({ length: 6 }, 하나));
  const 보낸 = 가짜.받은.filter((x) => x.방법 === 'POST').length;
  assert.equal(보낸, 2, JSON.stringify(결과));
  assert.equal(결과.filter((x) => x.ok).length, 2);
  assert.ok(결과.filter((x) => !x.ok).every((x) => x.코드 === 3 && /하루 상한/.test(x.말)), JSON.stringify(결과));
  const s = 합(z);
  assert.ok(s.하루 <= 어림 * 2.5 + 1e-9, `합 ${s.하루} > 상한 ${어림 * 2.5}`);
  assert.equal(줄들(z).filter((x) => x.단계 === '예약').length, 2);
  assert.equal(fs.existsSync(`${z.장부}.lock`), false, '잠금을 남기지 않는다');
});

test('시간이 다 되면 바탕 응답을 취소하고 예약을 남긴다 · failed · incomplete는 답을 못 받은 것이고 토큰이 있으면 그 값으로 고친다', async (t) => {
  const z = 자리(t);
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') return { json: { id: 'resp_slow', status: 'queued' } };
    if (r.방법 === 'GET') return { json: { id: 'resp_slow', status: 'in_progress' } };
    return { json: { id: 'resp_slow', status: 'cancelled' } };
  });
  t.after(가짜.닫기);
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 400, 물음간격ms: 40 }), (e) => e.코드 === 1 && /시간 초과/.test(e.message));
  });
  assert.ok(가짜.받은.some((x) => x.방법 === 'POST' && x.url === '/v1/responses/resp_slow/cancel'), '취소를 보냈다');
  assert.ok(가짜.받은.some((x) => x.방법 === 'DELETE' && x.url === '/v1/responses/resp_slow'), '취소한 응답의 서버 보관분도 지운다');
  assert.equal(합(z).하루, 줄들(z)[0].어림USD, '예약이 남는다');
  for (const [상태, 덧, 말] of [['failed', { error: { code: 'server_error', message: 'boom' } }, /failed · server_error/], ['incomplete', { incomplete_details: { reason: 'max_output_tokens' } }, /incomplete · max_output_tokens/]]) {
    const z2 = 자리(t);
    const 가짜2 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: { id: 'resp_f', status: 상태, usage: 사용, ...덧 } }));
    try {
      await 환경(z2, 가짜2.바탕, async () => {
        await assert.rejects(차례로부르기(요청(가짜2.바탕), { 용도: '검수' }), (e) => e.코드 === 1 && 말.test(e.message), 상태);
      });
      assert.equal(합(z2).하루, 값(사용), `${상태}: 토큰이 온 부름은 그 값으로 센다`);
      assert.ok(가짜2.받은.some((x) => x.방법 === 'DELETE'), `${상태}: 저장된 응답을 지운다`);
    } finally { 가짜2.닫기(); }
  }
});

test('긴 문맥 단가가 적힌 모델은 입력이 문턱을 넘으면 요청 전체를 그 단가로 세고 · 꼴이 틀린 긴 문맥 단가는 닫힌다', async (t) => {
  const 긴 = { 넘으면: 500, 입력: 4, 캐시입력: 1, 캐시쓰기: 5, 출력: 15 };
  const 큰사용 = { input_tokens: 900, input_tokens_details: { cached_tokens: 100 }, output_tokens: 2000 };
  const 올림 = (v) => Math.ceil(v * 1e4) / 1e4;
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_long', 큰사용) }));
  t.after(가짜.닫기);
  const z = 자리(t, { 몫: { 조직: [조직('synk.yuh')], 단가: { 'gpt-6.2-sol': { ...단가['gpt-6.2-sol'], 긴문맥: 긴 } } } });
  const r = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  assert.equal(r.USD, 올림(((900 - 100) * 4 + 100 * 1 + 2000 * 15) / 1e6 * 1.3), '입력 900 > 문턱 500 — 요청 전체가 긴 문맥 단가');
  // 예약 어림: 위 토큰(요청 바이트 + 1000)이 문턱을 넘으니 긴 문맥 단가로 잡는다(입력은 입력 4와 캐시쓰기 5 가운데 큰 쪽)
  const 바이트 = Buffer.byteLength(JSON.stringify(가짜.받은[0].몸), 'utf8');
  assert.equal(r.어림USD, 올림(((바이트 + 1000) * 5 + 검수출력상한기본 * 15) / 1e6 * 1.3));
  // 문턱 아래면 보통 단가 그대로 — 어림도 실제 값도
  const z1 = 자리(t, { 몫: { 조직: [조직('synk.yuh')], 단가: { 'gpt-6.2-sol': { ...단가['gpt-6.2-sol'], 긴문맥: { ...긴, 넘으면: 272000 } } } } });
  const 가짜1 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_short') }));
  t.after(가짜1.닫기);
  const r1 = await 환경(z1, 가짜1.바탕, () => 차례로부르기(요청(가짜1.바탕), { 용도: '검수' }));
  assert.equal(r1.USD, 값(사용));
  const 바이트1 = Buffer.byteLength(JSON.stringify(가짜1.받은[0].몸), 'utf8');
  assert.equal(r1.어림USD, 올림(((바이트1 + 1000) * 2.5 + 검수출력상한기본 * 10) / 1e6 * 1.3));
  // 꼴이 틀린 긴 문맥 단가는 싸게 세지 않고 닫는다
  const 앞 = 가짜.받은.length;
  for (const 틀린 of [{ ...긴, 넘으면: 0 }, { 넘으면: 272000, 입력: 4, 캐시입력: 1 }, { ...긴, 출력: 0 }, 'x']) {
    const z2 = 자리(t, { 몫: { 조직: [조직('synk.yuh')], 단가: { 'gpt-6.2-sol': { ...단가['gpt-6.2-sol'], 긴문맥: 틀린 } } } });
    await 환경(z2, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /단가/.test(e.message), JSON.stringify(틀린));
    });
  }
  assert.equal(가짜.받은.length, 앞);
});

test('바탕 주소 바꿈(SYNK_OPENAI_BASE)은 임시 키 목록 없이는 듣지 않는다 — 실제 키를 다른 주소로 보내지 않는다', async (t) => {
  const 가짜 = await 서버(() => ({ json: 완료() }));
  t.after(가짜.닫기);
  const z = 자리(t);
  await 환경(z, 가짜.바탕, async () => {
    delete process.env.SYNK_OPENAI_KEYLIST;   // 환경()이 끝나며 되돌린다
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /SYNK_OPENAI_BASE/.test(e.message));
  });
  assert.equal(가짜.받은.length, 0);
  assert.equal(fs.existsSync(z.장부), false);
});

test('제한을 주지 않으면 검수는 45분, 주면 그 값을 쓴다 — 차례로부르기의 기본 15분이 넘어가지 않는다(12-02 Fable 검수 CA1)', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_t') }));
  t.after(가짜.닫기);
  const z = 자리(t);
  await 환경(z, 가짜.바탕, async () => {
    assert.equal((await 차례로부르기(요청(가짜.바탕), { 용도: '검수' })).제한ms, 45 * 60 * 1000);
    assert.equal((await 차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 7000 })).제한ms, 7000);
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 0 }), (e) => e.보내기전 === true && /제한ms/.test(e.message));
  });
});

test('장부의 깨진 줄은 조용히 건너뛰지 않고 닫는다 · 맨 앞 BOM은 뗀다 · 개행 없이 끝난 조각에 새 줄이 붙지 않는다(12-02 Fable 검수 CA2)', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_l') }));
  t.after(가짜.닫기);
  const 때 = new Date(Date.now() - 3600e3).toISOString();
  // 맨 앞 BOM: 첫 줄이 빠지지 않고 합에 든다
  const z = 자리(t);
  fs.writeFileSync(z.장부, `﻿${JSON.stringify({ 때, 조직: 'synk.yuh', 단계: '예약', 예약: 'bom', 어림USD: 1.25 })}\n`);
  await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  const 뒤 = fs.readFileSync(z.장부, 'utf8').replace(/^﻿/, '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(뒤[0].예약, 'bom');
  assert.ok(검수장부합(뒤, { 이름: 'synk.yuh', 갱신일: null }).하루 >= 1.25, 'BOM 뒤 첫 줄도 센다');
  // 깨진 줄: 서버를 부르지 않고 닫힌다
  const z2 = 자리(t);
  fs.writeFileSync(z2.장부, `${JSON.stringify({ 때, 조직: 'synk.yuh', 단계: '예약', 예약: 'ok', 어림USD: 1 })}\n{"때":"${때}","조직":"synk.yuh","단계":"예\n`);
  const 앞 = 가짜.받은.length;
  await 환경(z2, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /2째 줄을 읽을 수 없다/.test(e.message));
  });
  assert.equal(가짜.받은.length, 앞, '깨진 장부로는 보내지 않는다');
  // 개행 없이 끝난 장부: 새 예약 줄은 새 줄에서 시작한다(앞 줄에 붙어 함께 사라지지 않는다)
  const z3 = 자리(t);
  fs.writeFileSync(z3.장부, JSON.stringify({ 때, 조직: 'synk.yuh', 단계: '예약', 예약: 'nonl', 어림USD: 0.5 }));   // 끝에 개행 없음
  await 환경(z3, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  const 줄3 = 줄들(z3);
  assert.deepEqual(줄3.map((x) => x.단계), ['예약', '예약', '끝']);
  assert.equal(줄3[0].예약, 'nonl');
});

test('결제수단없음확인에 날짜가 아닌 값을 적어도 던지는 것은 닫힘이다 — RangeError가 새지 않는다(12-02 Fable 검수 CA4)', async (t) => {
  const 가짜 = await 서버(() => ({ json: 완료() }));
  t.after(가짜.닫기);
  for (const 값 of ['2026-13-01', '2026-00-10', '2026-02-30', '0000-00-00']) {
    const z = 자리(t, { 몫: { 조직: [조직('synk.yuh', { 결제수단없음확인: 값 })], 단가 } });
    await 환경(z, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /결제수단없음확인/.test(e.message), 값);
    });
  }
  assert.equal(가짜.받은.length, 0);
});

test('바탕 응답이 열린 뒤 크레딧 바닥으로 끝나도 동기 바닥과 같게 — 예약을 취소하고 바닥을 적고 다음 조직으로, 마지막 조직이면 코드 3(12-02 카본 검수 A3)', async (t) => {
  const 바닥답 = (id) => ({ id, object: 'response', status: 'failed', error: { code: 'insufficient_quota', message: 'You exceeded your current quota (org-FAKEORG1234567890abcd).' } });
  const z = 자리(t, { 조직들: [조직('synk.yuh'), 조직('bake1')], 키들: [{ 이름: 'synk.yuh', 값: 키A }, { 이름: 'bake1', 값: 키B }] });
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'DELETE') return { json: {} };
    if (r.키 === 키A) return r.방법 === 'POST' ? { json: { id: 'resp_q', status: 'queued' } } : { json: 바닥답('resp_q') };
    return { json: 완료('resp_ok') };
  });
  t.after(가짜.닫기);
  const 알림 = [];
  const r = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5, 알림: (m) => 알림.push(m) }));
  assert.equal(r.쓴키, 'bake1');
  assert.deepEqual(줄들(z).map((x) => `${x.조직}:${x.단계}`), ['synk.yuh:예약', 'synk.yuh:취소', 'synk.yuh:바닥', 'bake1:예약', 'bake1:끝']);
  assert.equal(합(z).하루, 0, '토큰이 쓰이지 않은 바닥 거절은 값이 나가지 않았다');
  assert.ok(합(z).바닥까지 > Date.now());
  assert.equal(알림.join('\n').includes('FAKEORG'), false);
  // 조직이 하나뿐이면 코드 3으로 끝난다(예약은 취소, 바닥은 적힘)
  const z1 = 자리(t);
  await 환경(z1, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5 }), (e) => e instanceof 부르기오류 && e.코드 === 3 && /쓸 조직이 남지 않았다/.test(e.message) && !/FAKEORG/.test(e.message));
  });
  assert.deepEqual(줄들(z1).map((x) => x.단계), ['예약', '취소', '바닥']);
});

test('허용 목록의 조직 이름은 짧은 별칭만 받는다 — 키 조각이나 조직 ID 꼴이면 닫힌다(12-02 Fable 검수)', async (t) => {
  const 가짜 = await 서버(() => ({ json: 완료() }));
  t.after(가짜.닫기);
  for (const 이름 of ['org-FAKEORG1234567890abcd', 'sk-test-abcdef', 'proj_abcdef123456', '이름 에 빈칸', 'a'.repeat(41)]) {
    const z = 자리(t, { 몫: { 조직: [조직(이름)], 단가 }, 키들: [{ 이름: 'synk.yuh', 값: 키A }] });
    await 환경(z, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /별칭/.test(e.message) && !e.message.includes(이름), 이름);
    });
  }
  assert.equal(가짜.받은.length, 0);
});

test('구독으로 부르는 codex 환경에서는 대소문자가 다른 API 키 변수도 지운다(12-02 카본 검수 A4)', async () => {
  const { createRequire } = await import('node:module');
  const { 구독키지우기 } = createRequire(import.meta.url)('../tools/codex계정.js');
  const env = 구독키지우기({ openai_api_key: 'a', Codex_Api_Key: 'b', OPENAI_API_KEY: 'c', OPENAI_API_KEY_FILE: 'keep', PATH: 'p' });
  assert.deepEqual(env, { OPENAI_API_KEY_FILE: 'keep', PATH: 'p' });
});

/* ── 12-02 GPT 검수 묶음 A(GA1~GA9)와 캐시 쓰기 단가 ─────────────────────────────── */

test('GA1 공식 주소: 시험 자리가 하나라도 켜져 있으면 조용히 무시하지 않고 닫는다 — fetch를 바꾸지 않고 만들기도 부르지 않는다', async (t) => {
  const z = 자리(t);
  const 셋 = { SYNK_OPENAI_KEYLIST: z.목록, SYNK_OPENAI_REVIEW_BUDGET: z.몫, SYNK_OPENAI_REVIEW_LEDGER: z.장부 };
  const 경우들 = [셋, ...Object.entries(셋).map(([k, v]) => ({ [k]: v }))];
  for (const 켠것 of 경우들) {
    let 만듦 = 0;
    await 환경(z, 'http://127.0.0.1:9/v1', async () => {
      for (const k of ['SYNK_OPENAI_BASE', ...Object.keys(셋)]) delete process.env[k];   // 바탕 = 공식 주소(환경()이 끝나며 되돌린다)
      Object.assign(process.env, 켠것);
      await assert.rejects(차례로부르기(() => { 만듦++; throw new Error('부르면 안 된다'); }, { 용도: '검수' }),
        (e) => 닫힘(e) && /공식 주소로 보낼 때는 시험 자리를 듣지 않는다/.test(e.message), Object.keys(켠것).join(','));
    });
    assert.equal(만듦, 0, '요청을 만들지도 않는다');
  }
  assert.equal(fs.existsSync(z.장부), false, '시험 장부에도 쓰지 않는다');
});

test('GA1 가짜 서버: 시험 자리 셋이 모두 있어야 하고 · sk-test- 키만 보낸다(다른 키의 조직은 닫히고 값은 어디에도 나가지 않는다)', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_g1') }));
  t.after(가짜.닫기);
  // 셋 가운데 하나라도 빠지면 닫힌다
  for (const 빠짐 of ['SYNK_OPENAI_KEYLIST', 'SYNK_OPENAI_REVIEW_BUDGET', 'SYNK_OPENAI_REVIEW_LEDGER']) {
    const z = 자리(t);
    await 환경(z, 가짜.바탕, async () => {
      delete process.env[빠짐];
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && e.message.includes(`빠진 자리 ${빠짐}`), 빠짐);
    });
  }
  assert.equal(가짜.받은.length, 0);
  // 시험 키가 아닌 값(실제 키 꼴)은 지문이 맞아도 가짜 서버로 보내지 않는다 — 다음 조직(시험 키)으로
  const 실키 = 'sk-proj-REALLOOKING-0123456789abcdefABCDEF';
  const z = 자리(t, { 조직들: [조직('synk.yuh'), 조직('bake1')], 키들: [{ 이름: 'synk.yuh', 값: 실키 }, { 이름: 'bake1', 값: 키B }] });
  const 알림 = [];
  const r = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수', 알림: (m) => 알림.push(m) }));
  assert.equal(r.쓴키, 'bake1');
  assert.deepEqual([...new Set(가짜.받은.map((x) => x.키))], [키B]);
  assert.ok(알림.some((m) => /synk\.yuh: 공식 주소가 아닌 바탕에는 시험 키만 보낸다/.test(m)), 알림.join('\n'));
  const 모두 = [알림.join('\n'), fs.readFileSync(z.장부, 'utf8')].join('\n');
  for (const 조각 of [실키, 'REALLOOKING', 지문(실키)]) assert.equal(모두.includes(조각), false, `${조각}이 남았다`);
  // 시험 키가 아닌 조직뿐이면 닫히고 아무것도 보내지 않는다
  const z1 = 자리(t, { 키들: [{ 이름: 'synk.yuh', 값: 실키 }] });
  const 앞 = 가짜.받은.length;
  await 환경(z1, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /시험 키만/.test(e.message) && !e.message.includes('REALLOOKING'));
  });
  assert.equal(가짜.받은.length, 앞);
  assert.equal(fs.existsSync(z1.장부), false);
});

test('GA3 키지문: 없거나 틀리면 그 조직만 닫히고 지금 키의 지문을 알려 준다 — 키 값이나 조각은 말에 없다', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_g3') }));
  t.after(가짜.닫기);
  for (const [이름, 칸, 말] of [['없음', { 키지문: undefined }, /키지문이 없다/], ['빈 값', { 키지문: null }, /키지문이 없다/], ['틀림', { 키지문: 지문(키B) }, /키지문이 지금 키와 다르다/]]) {
    const z = 자리(t, { 조직들: [조직('synk.yuh', 칸)] });
    await 환경(z, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => {
        assert.ok(닫힘(e), 이름); assert.match(e.message, 말, 이름);
        assert.ok(e.message.includes(`이 키를 허용하려면 "키지문": "${지문(키A)}"을 적는다`), e.message);
        for (const 조각 of [키A, 'review-alpha', '0123456789abcdef']) assert.equal(e.message.includes(조각), false, `${이름}: ${조각}`);
        return true;
      });
    });
    assert.equal(fs.existsSync(z.장부), false, `${이름}: 장부를 쓰지 않는다`);
  }
  assert.equal(가짜.받은.length, 0);
  // 대문자로 적어도 같은 지문이다 · 앞 조직이 틀리면 알리고 다음 조직으로
  const z = 자리(t, { 조직들: [조직('synk.yuh', { 키지문: 'ffffffffffffffff' }), 조직('bake1', { 키지문: 지문(키B).toUpperCase() })], 키들: [{ 이름: 'synk.yuh', 값: 키A }, { 이름: 'bake1', 값: 키B }] });
  const 알림 = [];
  const r = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수', 알림: (m) => 알림.push(m) }));
  assert.equal(r.쓴키, 'bake1');
  assert.ok(알림.some((m) => m.includes(`synk.yuh: 허용 목록의 키지문이 지금 키와 다르다 — 이 키를 허용하려면 "키지문": "${지문(키A)}"을 적는다`)), 알림.join('\n'));
  assert.deepEqual([...new Set(가짜.받은.map((x) => x.키))], [키B]);
});

test('GA3 한 조직을 두 이름으로: 같은 키 파일 · 같은 키 값 · 같은 키지문이면 길 전체를 닫는다', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_dup') }));
  t.after(가짜.닫기);
  const 둘 = [{ 이름: 'synk.yuh', 값: 키A }, { 이름: 'bake1', 값: 키B }];
  // 같은 키 파일: 키 목록의 두 이름이 한 파일을 가리킨다(적힌 지문은 서로 다르게 해 키 파일 겹침만 본다)
  const z1 = 자리(t, { 조직들: [조직('synk.yuh'), 조직('bake1')], 키들: 둘 });
  // Windows는 대소문자만 다른 경로도 같은 파일이다
  fs.writeFileSync(z1.목록, JSON.stringify([{ 이름: 'synk.yuh', 파일: 'synk.yuh.txt' }, { 이름: 'bake1', 파일: process.platform === 'win32' ? 'SYNK.YUH.TXT' : 'synk.yuh.txt' }]));
  // 같은 키 값: 다른 파일에 같은 키(bake1에 적힌 지문은 키B 것이라 적힌 지문은 겹치지 않는다)
  const z2 = 자리(t, { 조직들: [조직('synk.yuh'), 조직('bake1', { 키지문: 지문(키B) })], 키들: [{ 이름: 'synk.yuh', 값: 키A }, { 이름: 'bake1', 값: 키A }] });
  // 같은 키지문: 허용 목록에 같은 지문을 두 번 적었다
  const z3 = 자리(t, { 조직들: [조직('synk.yuh'), 조직('bake1', { 키지문: 지문(키A) })], 키들: 둘 });
  for (const [z, 말] of [[z1, /같은 키 파일을 가리킨다/], [z2, /같은 키를 쓴다/], [z3, /키지문이 같다/]]) {
    await 환경(z, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && 말.test(e.message) && /한 조직은 한 이름으로만 적는다/.test(e.message), String(말));
    });
    assert.equal(fs.existsSync(z.장부), false);
  }
  assert.equal(가짜.받은.length, 0);
});

test('GA4 결제 수단 없음 확인은 기본 40일, 확인유효일수(7~90)로 바꿀 수 있고 지나면 그 조직을 닫는다', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_g4') }));
  t.after(가짜.닫기);
  const 부름 = async (몫, 기대) => {
    const z = 자리(t, { 몫 });
    await 환경(z, 가짜.바탕, async () => {
      const p = 차례로부르기(요청(가짜.바탕), { 용도: '검수' });
      if (기대 === '열림') assert.equal((await p).쓴키, 'synk.yuh');
      else await assert.rejects(p, (e) => 닫힘(e) && 기대.test(e.message), JSON.stringify(몫));
    });
  };
  await 부름({ 조직: [조직('synk.yuh', { 결제수단없음확인: 날전(40) })], 단가 }, '열림');
  await 부름({ 조직: [조직('synk.yuh', { 결제수단없음확인: 날전(41) })], 단가 }, /40일을 지났다 — 결제 화면을 다시 보고 결제수단없음확인 날짜를 고친다/);
  await 부름({ 조직: [조직('synk.yuh', { 결제수단없음확인: 날전(10) })], 단가, 확인유효일수: 10 }, '열림');
  await 부름({ 조직: [조직('synk.yuh', { 결제수단없음확인: 날전(11) })], 단가, 확인유효일수: 10 }, /10일을 지났다 — 결제 화면을 다시 보고/);
  await 부름({ 조직: [조직('synk.yuh', { 결제수단없음확인: 날전(80) })], 단가, 확인유효일수: 90 }, '열림');
  const 앞 = 가짜.받은.length;
  for (const 틀린 of [6, 91, 7.5, '40']) await 부름({ 조직: [조직('synk.yuh')], 단가, 확인유효일수: 틀린 }, /확인유효일수는 7~90/);
  assert.equal(가짜.받은.length, 앞, '틀린 유효 일수로는 보내지 않는다');
});

test('GA5 요청 몸은 받는 칸(model · reasoning · input · text · max_output_tokens)만 지나간다 — 그 밖은 보내기 전에 코드 2', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_g5') }));
  t.after(가짜.닫기);
  const z = 자리(t);
  const 글 = (text) => [{ role: 'user', content: [{ type: 'input_text', text }] }];
  const 틀린것 = [
    ['previous_response_id', { previous_response_id: 'resp_x' }], ['include', { include: ['reasoning.encrypted_content'] }],
    ['prompt_cache_retention', { prompt_cache_retention: '24h' }], ['background 직접', { background: false }], ['store 직접', { store: false }],
    ['metadata', { metadata: { a: 'b' } }], ['input 글 하나', { input: '검수 묶음 글' }], ['input 빈 배열', { input: [] }],
    ['그림 입력', { input: [{ role: 'user', content: [{ type: 'input_image', image_url: 'https://example.com/a.png' }] }] }],
    ['파일 입력', { input: [{ role: 'user', content: [{ type: 'input_file', file_id: 'file_x' }] }] }],
    ['메시지 칸 더', { input: [{ role: 'user', content: [{ type: 'input_text', text: 'a' }], id: 'm1' }] }],
    ['조각 칸 더', { input: [{ role: 'user', content: [{ type: 'input_text', text: 'a', cache: true }] }] }],
    ['글이 글 아님', { input: [{ role: 'user', content: [{ type: 'input_text', text: 3 }] }] }],
    ['모르는 역할', { input: [{ role: 'tool', content: [{ type: 'input_text', text: 'a' }] }] }],
    ['reasoning 칸 더', { reasoning: { effort: 'max', budget: 9 } }], ['text 칸 더', { text: { format: { type: 'text' }, extra: 1 } }],
    ['text 형식 모름', { text: { format: { type: 'json_object' } } }],
  ];
  await 환경(z, 가짜.바탕, async () => {
    for (const [이름, 덧] of 틀린것) {
      await assert.rejects(차례로부르기(요청(가짜.바탕, 덧), { 용도: '검수' }), (e) => e instanceof 부르기오류 && e.코드 === 2 && e.보내기전 === true && /받는 꼴이 아니다/.test(e.message), 이름);
    }
  });
  assert.equal(가짜.받은.length, 0);
  assert.equal(fs.existsSync(z.장부), false);
  // 검수묶음 GPT_API부르기의 꼴(엄격 json_schema · 추론 · 출력 상한)은 지나간다
  const 묶음꼴 = { reasoning: { effort: 'max' }, input: 글('묶음'), max_output_tokens: 32000,
    text: { format: { type: 'json_schema', name: 'synk_review', strict: true, schema: { type: 'object', properties: {}, additionalProperties: false } } } };
  const r = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕, 묶음꼴), { 용도: '검수' }));
  assert.equal(r.답.status, 'completed');
  assert.deepEqual(Object.keys(가짜.받은[0].몸).sort(), ['background', 'input', 'max_output_tokens', 'model', 'reasoning', 'store', 'text']);
});

test('GA6 장부의 메모도 가린다 — 부르는 쪽이 지은 메모에 섞인 키 · 키 조각 · 조직 ID가 남지 않는다', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_g6') }));
  t.after(가짜.닫기);
  const z = 자리(t);
  await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수', 메모: `묶음 abc ${키A} sk-test-****WXYZ org-FAKEORG1234567890abcd proj_FAKEPROJ123456` }));
  const 예약 = 줄들(z).find((x) => x.단계 === '예약');
  assert.match(예약.메모, /^묶음 abc /);
  for (const 비밀 of [키A, 'WXYZ', 'FAKEORG1234567890abcd', 'FAKEPROJ123456', 'sk-test-']) assert.equal(예약.메모.includes(비밀), false, `${비밀}: ${예약.메모}`);
});

test('GA8 뒷정리: 지우기 상태를 보고 429 · 5xx는 두 번 더 · 404는 이미 없음 · 끝내 못 지우면 결과는 그대로 두고 id 끝 6자만 알린다', async (t) => {
  const id = 'resp_abcdefghijkl654321';
  const 경우들 = [
    ['늘 500', () => ({ 상태: 500, json: { error: { message: 'x' } } }), 3, /서버 보관분을 지우지 못했다\(500, 응답 …654321\)/],
    ['400', () => ({ 상태: 400, json: { error: { message: 'x' } } }), 1, /서버 보관분을 지우지 못했다\(400, 응답 …654321\)/],
    ['404', () => ({ 상태: 404, json: { error: { message: 'gone' } } }), 1, null],
    ['429 뒤 200', (n) => (n === 1 ? { 상태: 429, json: { error: { message: 'slow' } } } : { json: { deleted: true } }), 2, null],
  ];
  for (const [이름, 지우기답, 번, 말] of 경우들) {
    const z = 자리(t);
    let 지움 = 0;
    const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? 지우기답(++지움) : { json: 완료(id) }));
    try {
      const 알림 = [];
      const r = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5, 알림: (m) => 알림.push(m) }));
      assert.equal(r.답.status, 'completed', `${이름}: 검수 결과는 그대로`);
      assert.equal(지움, 번, `${이름}: 지우기 횟수`);
      if (말) assert.ok(알림.some((m) => 말.test(m)), `${이름}: ${알림.join('\n')}`);
      else assert.equal(알림.some((m) => /지우지 못했다/.test(m)), false, `${이름}: ${알림.join('\n')}`);
      assert.equal(알림.join('\n').includes('abcdefghijkl'), false, `${이름}: 응답 id 전체를 적지 않는다`);
    } finally { 가짜.닫기(); }
  }
  // 시간 초과에서 취소가 거절되면 「취소했다」고 쓰지 않는다
  const z = 자리(t);
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') return { json: { id: 'resp_cx', status: 'queued' } };
    if (r.방법 === 'GET') return { json: { id: 'resp_cx', status: 'in_progress' } };
    if (r.url.endsWith('/cancel')) return { 상태: 400, json: { error: { message: 'cannot cancel' } } };
    return { json: {} };
  });
  t.after(가짜.닫기);
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 200, 물음간격ms: 20 }),
      (e) => e.코드 === 1 && /취소 요청이 거절됐다\(400\)/.test(e.message) && !/바탕 응답을 취소했다/.test(e.message));
  });
  assert.equal(가짜.받은.filter((x) => x.url.endsWith('/cancel')).length, 1, '400 거절은 다시 하지 않는다');
});

test('GA9 물어보기 마감: 쉬고 나서 남은 때를 다시 세 지났으면 묻지 않고 취소 · 한 번 묻는 시간도 남은 때 안(60초 고정이 아니다)', async (t) => {
  // 쉬는 사이에 마감이 지나면 GET 없이 바로 취소
  const z = 자리(t);
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') return { json: { id: 'resp_d1', status: 'queued' } };
    if (r.방법 === 'GET') return { json: { id: 'resp_d1', status: 'in_progress' } };
    return { json: { id: 'resp_d1', status: 'cancelled' } };
  });
  t.after(가짜.닫기);
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 250, 물음간격ms: 1000 }), (e) => e.코드 === 1 && /시간 초과/.test(e.message) && /바탕 응답을 취소했다/.test(e.message));
  });
  assert.deepEqual(가짜.받은.map((x) => x.방법), ['POST', 'POST', 'DELETE'], '만들기 · 취소 · 지우기 — 물어보기(GET)는 없다');
  // GET이 답하지 않아도 남은 때(약 1.5초)에 끊고 취소한다 — 예전에는 60초를 기다렸다
  const z2 = 자리(t);
  const 가짜2 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') return { json: { id: 'resp_d2', status: 'queued' } };
    if (r.방법 === 'GET') return null;   // 답하지 않는다
    return { json: {} };
  });
  t.after(가짜2.닫기);
  const 시작 = Date.now();
  await 환경(z2, 가짜2.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜2.바탕), { 용도: '검수', 제한ms: 1500, 물음간격ms: 10 }), (e) => e.코드 === 1 && /시간 초과/.test(e.message));
  });
  const 걸림 = Date.now() - 시작;
  assert.ok(걸림 < 10_000, `남은 때 안에서 끝나야 한다(${걸림}ms)`);
  assert.ok(가짜2.받은.filter((x) => x.방법 === 'GET').length >= 1);
  assert.ok(가짜2.받은.some((x) => x.url.endsWith('/resp_d2/cancel')));
});

test('캐시 쓰기 토큰: 캐시쓰기 단가로 세고 · 예약은 입력과 캐시쓰기 가운데 큰 단가 · 장부 끝 줄의 사용에 캐시쓰기가 남는다', async (t) => {
  const 쓰기사용 = { input_tokens: 1000, input_tokens_details: { cached_tokens: 200, cache_write_tokens: 300 }, output_tokens: 3000, output_tokens_details: { reasoning_tokens: 2500 } };
  const 올림 = (v) => Math.ceil(v * 1e4) / 1e4;
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_cw', 쓰기사용) }));
  t.after(가짜.닫기);
  const z = 자리(t, { 몫: { 조직: [조직('synk.yuh')], 단가: { 'gpt-6.2-sol': { 입력: 2, 캐시입력: 0.5, 캐시쓰기: 2.5, 출력: 10 } } } });
  const r = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  assert.equal(r.USD, 올림(((1000 - 200 - 300) * 2 + 200 * 0.5 + 300 * 2.5 + 3000 * 10) / 1e6 * 1.3));
  const 바이트 = Buffer.byteLength(JSON.stringify(가짜.받은[0].몸), 'utf8');
  assert.equal(r.어림USD, 올림(((바이트 + 1000) * 2.5 + 검수출력상한기본 * 10) / 1e6 * 1.3), '예약 입력 단가 = max(입력, 캐시쓰기)');
  const 끝 = 줄들(z).find((x) => x.단계 === '끝');
  assert.deepEqual(끝.사용, { 입력: 1000, 캐시입력: 200, 캐시쓰기: 300, 출력: 3000, 추론: 2500 });
  // (캐시쓰기 단가가 빠지거나 0이면 모델이 닫힌다 — 「재검수 4」가 본다)
  // 답에 cache_write_tokens가 없으면 0(기존 시험들의 사용) — 장부에도 0
  const 가짜0 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_cw0') }));
  t.after(가짜0.닫기);
  const z0 = 자리(t, { 몫: { 조직: [조직('synk.yuh')], 단가: { 'gpt-6.2-sol': { 입력: 2, 캐시입력: 0.5, 캐시쓰기: 2.5, 출력: 10 } } } });
  const r0 = await 환경(z0, 가짜0.바탕, () => 차례로부르기(요청(가짜0.바탕), { 용도: '검수' }));
  assert.equal(r0.USD, 값(사용));
  assert.equal(줄들(z0).find((x) => x.단계 === '끝').사용.캐시쓰기, 0);
  // 긴 문맥 줄의 캐시쓰기도 그 줄 단가로 · 꼴이 틀린 캐시쓰기(null · 음수 · 글)는 닫힌다
  const 큰 = { input_tokens: 900, input_tokens_details: { cached_tokens: 100, cache_write_tokens: 400 }, output_tokens: 2000 };
  const 가짜L = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_cwl', 큰) }));
  t.after(가짜L.닫기);
  const zL = 자리(t, { 몫: { 조직: [조직('synk.yuh')], 단가: { 'gpt-6.2-sol': { 입력: 2, 캐시입력: 0.5, 캐시쓰기: 2.5, 출력: 10, 긴문맥: { 넘으면: 500, 입력: 4, 캐시입력: 1, 캐시쓰기: 5, 출력: 15 } } } } });
  const rL = await 환경(zL, 가짜L.바탕, () => 차례로부르기(요청(가짜L.바탕), { 용도: '검수' }));
  assert.equal(rL.USD, 올림(((900 - 100 - 400) * 4 + 100 * 1 + 400 * 5 + 2000 * 15) / 1e6 * 1.3));
  const 앞 = 가짜.받은.length;
  for (const 틀린 of [null, -1, '2.5']) {
    const z2 = 자리(t, { 몫: { 조직: [조직('synk.yuh')], 단가: { 'gpt-6.2-sol': { 입력: 2, 캐시입력: 0.5, 캐시쓰기: 틀린, 출력: 10 } } } });
    await 환경(z2, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /단가/.test(e.message), JSON.stringify(틀린));
    });
  }
  assert.equal(가짜.받은.length, 앞);
});

test('GA2 다시 보기: 개행 없이 끝난 깨진 조각이면 닫히고 · 부르는 도중 붙은 조각 뒤에도 끝 줄은 제 줄에 남는다', async (t) => {
  const 때 = new Date(Date.now() - 3600e3).toISOString();
  const 가짜0 = await 서버(() => ({ json: 완료() }));
  t.after(가짜0.닫기);
  // 개행 없이 끝난 깨진 조각: 그 뒤에 예약을 붙이지 않고 닫는다
  const z0 = 자리(t);
  fs.writeFileSync(z0.장부, `${JSON.stringify({ 때, 조직: 'synk.yuh', 단계: '예약', 예약: 'ok', 어림USD: 1 })}\n{"때":"${때}","조직":"synk.yuh","단계":"예`);
  await 환경(z0, 가짜0.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜0.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /2째 줄을 읽을 수 없다/.test(e.message));
  });
  assert.equal(가짜0.받은.length, 0);
  // 예약과 끝 사이에 다른 손이 개행 없는 조각을 붙여도 끝 줄은 그 조각에 붙지 않는다(끝 줄이 사라져 덜 세는 일이 없다)
  const z = 자리(t);
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') return { json: { id: 'resp_frag', status: 'queued' } };
    if (r.방법 === 'GET') { fs.appendFileSync(z.장부, '{"때":"x","조직":"synk.yuh","단'); return { json: 완료('resp_frag') }; }
    return { json: {} };
  });
  t.after(가짜.닫기);
  const r = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5 }));
  const 날줄 = fs.readFileSync(z.장부, 'utf8').split('\n').filter(Boolean);
  const 마지막 = JSON.parse(날줄.at(-1));
  assert.equal(마지막.단계, '끝'); assert.equal(마지막.USD, r.USD);
  assert.equal(마지막.예약, JSON.parse(날줄[0]).예약);
  // 깨진 조각은 남아 있으므로 다음 부름은 덜 세지 않고 닫힌다
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /읽을 수 없다/.test(e.message));
  });
});

/* ── 12-02 GPT 재검수(gpt-review-api-20261202-r2) 새 지적 1~6과 덜 풀린 Q3 · Q6 ─────────────────── */

const 두조직 = () => ({ 조직들: [조직('synk.yuh'), 조직('bake1')], 키들: [{ 이름: 'synk.yuh', 값: 키A }, { 이름: 'bake1', 값: 키B }] });
const 늦은바닥답 = (id, 덧 = {}) => ({ id, object: 'response', status: 'failed', error: { code: 'insufficient_quota', message: 'quota' }, ...덧 });

test('재검수 1: 한 조직에라도 보낸 뒤의 실패는 「보내기 전」이 아니다 — 다음 조직의 예약이 닫혀도 부르는 쪽이 계정을 다시 읽게 한다', async (t) => {
  const z = 자리(t, 두조직());
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'DELETE') return { json: {} };
    if (r.방법 === 'POST' && r.키 === 키A) return { json: { id: 'resp_s1', status: 'queued' } };
    // 첫 조직의 답을 기다리는 사이 장부에 깨진 줄이 생긴다 → 둘째 조직의 예약이 닫힌다
    if (r.방법 === 'GET') { fs.appendFileSync(z.장부, '{"깨진":'); return { json: 늦은바닥답('resp_s1') }; }
    return { json: 완료('resp_s2') };
  });
  t.after(가짜.닫기);
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5 }), (e) => {
      assert.equal(e.코드, 3); assert.match(e.message, /읽을 수 없다/, '닫힘 글은 그대로');
      assert.notEqual(e.보내기전, true, '첫 조직에 보냈으므로 보내기 전 표시를 떼야 한다');
      return true;
    });
  });
  assert.equal(가짜.받은.filter((x) => x.키 === 키B).length, 0, '깨진 장부로는 둘째 조직에 보내지 않는다');
});

test('재검수 2: 크레딧 바닥을 보면 예약 취소(또는 정산)와 바닥 줄을 함께 적고, 서버 뒷정리(DELETE)는 그 뒤에 한다', async (t) => {
  for (const [이름, usage] of [['토큰 없음', null], ['토큰 있음', 사용]]) {
    const z = 자리(t);
    const 가짜 = await 서버((r) => {
      if (r.방법 === 'POST') return { json: { id: 'resp_f2', status: 'queued' } };
      if (r.방법 === 'GET') return { json: 늦은바닥답('resp_f2', usage ? { usage } : {}) };
      return { json: {} };
    }, z.장부);
    try {
      await 환경(z, 가짜.바탕, async () => {
        await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5 }), (e) => e.코드 === 3 && /쓸 조직이 남지 않았다/.test(e.message));
      });
      const 지움 = 가짜.받은.find((x) => x.방법 === 'DELETE');
      assert.ok(지움, 이름);
      assert.deepEqual(지움.장부줄.map((x) => x.단계), ['예약', usage ? '끝' : '취소', '바닥'], `${이름}: 서버를 지우기 전에 이미 장부에 바닥까지 있다`);
    } finally { 가짜.닫기(); }
  }
});

test('재검수 3: 보내기 직전에 키 파일을 다시 읽어 지문을 맞춘다 — 부르는 도중 바뀐 키는 옛 값으로도 새 값으로도 보내지 않는다', async (t) => {
  const 키C = 'sk-test-review-charlie-0123456789abcdef';
  const z = 자리(t, 두조직());
  const 가짜 = await 서버((r) => {
    // 첫 조직의 답을 기다리는 사이 운영자가 둘째 조직의 키 파일을 바꾼다
    if (r.키 === 키A) { fs.writeFileSync(path.join(z.d, 'bake1.txt'), `${키C}\n`); return { 상태: 429, json: { error: { code: 'credit_balance_exhausted', message: 'low' } } }; }
    return { json: 완료('resp_k3') };
  });
  t.after(가짜.닫기);
  const 알림 = [];
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 알림: (m) => 알림.push(m) }),
      (e) => e.코드 === 3 && /bake1: 키 파일이 이번 부름 도중에 바뀌었다/.test(e.message) && e.보내기전 !== true && !e.message.includes(키C));
  });
  assert.deepEqual(가짜.받은.map((x) => x.키), [키A], '옛 키(키B)도 바뀐 키(키C)도 보내지 않는다');
  assert.deepEqual(줄들(z).map((x) => `${x.조직}:${x.단계}`), ['synk.yuh:예약', 'synk.yuh:취소', 'synk.yuh:바닥', 'bake1:예약', 'bake1:취소'], '보내지 않은 조직의 예약은 취소한다');
});

test('재검수 4: 캐시쓰기 단가는 꼭 적어야 한다(0보다 큰 수) — 없거나 0이면 그 모델은 닫히고, 긴문맥이 있으면 그 안에도', async (t) => {
  const 가짜 = await 서버(() => ({ json: 완료() }));
  t.after(가짜.닫기);
  const 보통 = { 입력: 2, 캐시입력: 0.5, 출력: 10 };
  const 긴 = { 넘으면: 272000, 입력: 4, 캐시입력: 1, 출력: 15 };
  const 경우들 = [
    ['캐시쓰기 없음', 보통], ['캐시쓰기 0', { ...보통, 캐시쓰기: 0 }],
    ['긴문맥에 캐시쓰기 없음', { ...보통, 캐시쓰기: 2.5, 긴문맥: 긴 }], ['긴문맥 캐시쓰기 0', { ...보통, 캐시쓰기: 2.5, 긴문맥: { ...긴, 캐시쓰기: 0 } }],
  ];
  for (const [이름, 값] of 경우들) {
    const z = 자리(t, { 몫: { 조직: [조직('synk.yuh')], 단가: { 'gpt-6.2-sol': 값 } } });
    await 환경(z, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /캐시쓰기/.test(e.message), 이름);
    });
  }
  assert.equal(가짜.받은.length, 0);
});

test('재검수 5: 예약 줄 없이 끝 줄만 남은 지출도 그 끝 줄의 때로 합에 든다', async (t) => {
  const 때 = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const s = 검수장부합([{ 때: 때(2), 조직: 'x', 단계: '끝', 예약: 'lost', USD: 3 }, { 때: 때(30), 조직: 'x', 단계: '끝', USD: 1 },
    { 때: 때(1), 조직: 'x', 단계: '취소', 예약: 'lost2', USD: 0 }, { 때: 때(40 * 24), 조직: 'x', 단계: '끝', 예약: 'old', USD: 50 }], { 이름: 'x', 갱신일: null });
  assert.deepEqual([s.하루, s.달], [3, 4], '짝 없는 끝 줄은 그 줄의 때로 · 31일 밖은 세지 않는다');
  assert.throws(() => 검수장부합([{ 때: 때(1), 조직: 'x', 단계: '끝', 예약: 'z', USD: 'many' }], { 이름: 'x' }), (e) => e.코드 === 3);
  // 끝까지: 짝 없는 끝 줄이 하루 상한을 채우고 있으면 닫힌다
  const 가짜 = await 서버(() => ({ json: 완료() }));
  t.after(가짜.닫기);
  const z = 자리(t, { 조직들: [조직('synk.yuh', { 하루상한USD: 1 })] });
  fs.writeFileSync(z.장부, `${JSON.stringify({ 때: 때(1), 조직: 'synk.yuh', 단계: '끝', 예약: 'lost', USD: 0.6 })}\n`);
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /하루 상한/.test(e.message));
  });
  assert.equal(가짜.받은.length, 0);
});

test('재검수 6: 묶음의 마감은 한 번만 정한다 — 다음 조직에는 남은 시간만 주고, 남은 시간이 없으면 다음 조직으로 보내지 않는다', async (t) => {
  // 첫 조직이 마감 뒤에 늦은 바닥으로 끝난다 → 둘째 조직에는 보내지 않고 시간 초과
  const z = 자리(t, 두조직());
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'DELETE') return { json: {} };
    if (r.키 === 키A && r.방법 === 'POST') return { json: { id: 'resp_d6', status: 'queued' } };
    if (r.키 === 키A && r.방법 === 'GET') return { 늦게: 500, json: 늦은바닥답('resp_d6') };
    return { json: 완료('resp_d6b') };
  });
  t.after(가짜.닫기);
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 400, 물음간격ms: 300 }),
      (e) => e.코드 === 1 && /시간 초과/.test(e.message) && /bake1/.test(e.message) && e.보내기전 !== true);
  });
  assert.equal(가짜.받은.filter((x) => x.키 === 키B).length, 0, '마감이 지나 둘째 조직에는 보내지 않는다');
  assert.deepEqual(줄들(z).map((x) => `${x.조직}:${x.단계}`), ['synk.yuh:예약', 'synk.yuh:취소', 'synk.yuh:바닥']);
  // 첫 조직이 마감 안에 바닥으로 끝나면 둘째 조직은 남은 시간만 받는다(묶음 전체가 제한을 크게 넘지 않는다)
  const z2 = 자리(t, 두조직());
  const 가짜2 = await 서버((r) => {
    if (r.방법 === 'DELETE' || r.url.endsWith('/cancel')) return { json: {} };
    if (r.방법 === 'POST') return { json: { id: r.키 === 키A ? 'resp_e1' : 'resp_e2', status: 'queued' } };
    if (r.키 === 키A) return { 늦게: 1000, json: 늦은바닥답('resp_e1') };
    return { json: { id: 'resp_e2', status: 'in_progress' } };
  });
  t.after(가짜2.닫기);
  const 시작 = Date.now();
  await 환경(z2, 가짜2.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜2.바탕), { 용도: '검수', 제한ms: 1500, 물음간격ms: 20 }), (e) => e.코드 === 1 && /시간 초과/.test(e.message));
  });
  const 걸림 = Date.now() - 시작;
  assert.ok(가짜2.받은.some((x) => x.키 === 키B && x.방법 === 'POST'), '둘째 조직에는 보냈다');
  assert.ok(걸림 < 2300, `묶음 전체가 제한(1.5초) 근처에서 끝나야 한다 — 조직마다 다시 시작하면 2.5초를 넘는다(${걸림}ms)`);
});

test('재검수 Q3: 합은 이름 · 키지문 · 조직표로 잇는다 — 별칭을 바꾸거나 같은 청구 조직의 다른 키를 다른 별칭으로 적어도 쓴 값과 바닥이 이어진다', async (t) => {
  const 때 = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const 표 = (v) => crypto.createHash('sha256').update(v).digest('hex').slice(0, 12);
  const 줄 = [
    { 때: 때(2), 조직: 'old.name', 단계: '예약', 예약: 'a', 어림USD: 2, 키지문: 'aaaa' },          // 같은 키를 옛 별칭으로
    { 때: 때(2), 조직: 'legacy', 단계: '예약', 예약: 'b', 어림USD: 5 },                           // 키지문 없는 옛 줄 — 이름으로만 센다
    { 때: 때(1), 조직: 'synk.yuh', 단계: '예약', 예약: 'c', 어림USD: 1, 키지문: 'aaaa' },
    { 때: 때(1), 조직: 'synk.yuh', 단계: '끝', 예약: 'c', USD: 0.5, 키지문: 'aaaa', 조직표: 'T1' },
    { 때: 때(3), 조직: 'other', 단계: '예약', 예약: 'd', 어림USD: 4, 키지문: 'bbbb' },            // 같은 청구 조직(T1)의 다른 키
    { 때: 때(3), 조직: 'other', 단계: '끝', 예약: 'd', USD: 0.25, 키지문: 'bbbb', 조직표: 'T1' },
    { 때: 때(3), 조직: 'other', 단계: '바닥', 키지문: 'bbbb', 조직표: 'T1' },
    { 때: 때(3), 조직: 'third', 단계: '예약', 예약: 'e', 어림USD: 7, 키지문: 'cccc' },            // 다른 청구 조직(T9)
    { 때: 때(3), 조직: 'third', 단계: '끝', 예약: 'e', USD: 7, 키지문: 'cccc', 조직표: 'T9' },
  ];
  const s = 검수장부합(줄, { 이름: 'synk.yuh', 갱신일: null, 지문: 'aaaa' });
  assert.equal(s.하루, 2 + 0.5 + 0.25, '이름 · 키지문 · 조직표로 이은 줄만');
  assert.ok(s.바닥까지 > Date.now(), '같은 청구 조직의 다른 별칭이 본 바닥도 이어진다');
  const s0 = 검수장부합(줄, { 이름: 'legacy', 갱신일: null });
  assert.deepEqual([s0.하루, s0.바닥까지], [5, null], '키지문 칸 없는 옛 줄은 이름으로만 센다');

  // 끝까지 ①: 별칭을 바꿔 적어도 같은 키(같은 키지문)로 쓴 값과 바닥이 이어진다
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_q3') }));
  t.after(가짜.닫기);
  const z = 자리(t, { 조직들: [조직('synk.yuh', { 하루상한USD: 1 })] });
  fs.writeFileSync(z.장부, `${JSON.stringify({ 때: 때(1), 조직: 'old.name', 단계: '예약', 예약: 'p', 어림USD: 0.6, 키지문: 지문(키A) })}\n`);
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /하루 상한/.test(e.message));
  });
  const zb = 자리(t);
  fs.writeFileSync(zb.장부, `${JSON.stringify({ 때: 때(1), 조직: 'old.name', 단계: '바닥', 키지문: 지문(키A) })}\n`);
  await 환경(zb, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /크레딧 바닥/.test(e.message));
  });
  assert.equal(가짜.받은.length, 0);
  // 새로 적는 줄에는 키지문이 남는다(예약 · 끝 · 취소 · 바닥)
  const zk = 자리(t);
  await 환경(zk, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  assert.ok(줄들(zk).every((x) => x.키지문 === 지문(키A)), JSON.stringify(줄들(zk)));

  // 끝까지 ②: 만들기 응답의 openai-organization 머리는 sha256 앞 12자(조직표)로만 남는다 — 머리가 없으면 아무 일도 하지 않는다
  const 머리값 = 'org-FAKEORGHEADER1234567890';
  for (const 머리 of [true, false]) {
    const 덧머리 = 머리 ? { 'openai-organization': 머리값 } : {};
    const zt = 자리(t);
    const 가짜t = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { 머리: 덧머리, json: 완료('resp_tag') }));
    try {
      await 환경(zt, 가짜t.바탕, () => 차례로부르기(요청(가짜t.바탕), { 용도: '검수' }));
      const 끝 = 줄들(zt).find((x) => x.단계 === '끝');
      assert.equal(끝.조직표, 머리 ? 표(머리값) : undefined, `머리 ${머리}`);
      assert.equal(fs.readFileSync(zt.장부, 'utf8').includes('FAKEORGHEADER'), false, '머리 값 자체는 어디에도 적지 않는다');
      // 같은 청구 조직의 다른 별칭(다른 키)이 본 바닥 — 조직표가 이어 주면 닫히고, 머리가 없어 조직표가 없으면 잇지 않는다
      fs.appendFileSync(zt.장부, `${JSON.stringify({ 때: 때(0.5), 조직: 'bake9', 단계: '바닥', 키지문: 'ffffffffffffffff', 조직표: 표(머리값) })}\n`);
      await 환경(zt, 가짜t.바탕, async () => {
        const p = 차례로부르기(요청(가짜t.바탕), { 용도: '검수' });
        if (머리) await assert.rejects(p, (e) => 닫힘(e) && /크레딧 바닥/.test(e.message));
        else assert.equal((await p).답.status, 'completed');
      });
    } finally { 가짜t.닫기(); }
  }
  // 동기 429 바닥의 취소 · 바닥 줄에도 조직표가 남는다
  const zs = 자리(t);
  const 가짜s = await 서버(() => ({ 상태: 429, 머리: { 'openai-organization': 머리값 }, json: { error: { code: 'credit_balance_exhausted', message: 'low' } } }));
  t.after(가짜s.닫기);
  await 환경(zs, 가짜s.바탕, async () => { await assert.rejects(차례로부르기(요청(가짜s.바탕), { 용도: '검수' }), (e) => e.코드 === 3); });
  assert.deepEqual(줄들(zs).map((x) => [x.단계, x.조직표 ?? null]), [['예약', null], ['취소', 표(머리값)], ['바닥', 표(머리값)]]);
});

test('재검수 옛 장부: 키지문 · 조직표 칸이 없는 옛 꼴의 예약 · 취소 · 끝 줄도 그대로 읽히고 이름으로 합에 든다', async (t) => {
  const 때 = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const 옛줄 = [
    { 때: 때(5), 조직: 'synk.yuh', 단계: '예약', 예약: 'a', 어림USD: 0.75, 모델: 'gpt-6.2-sol', 메모: 'GPT 검수' },
    { 때: 때(4.9), 조직: 'synk.yuh', 단계: '끝', 예약: 'a', USD: 0.32, 상태: 'completed', 사용: { 입력: 15144, 캐시입력: 0, 출력: 21251, 추론: 20361 } },
    { 때: 때(4), 조직: 'synk.yuh', 단계: '예약', 예약: 'b', 어림USD: 0.8, 모델: 'gpt-6.2-sol', 메모: 'GPT 검수' },
    { 때: 때(4), 조직: 'synk.yuh', 단계: '취소', 예약: 'b', USD: 0 },
    { 때: 때(3), 조직: 'synk.yuh', 단계: '예약', 예약: 'c', 어림USD: 0.7, 모델: 'gpt-6.2-sol', 메모: 'GPT 검수' },
  ];
  assert.equal(검수장부합(옛줄, { 이름: 'synk.yuh', 갱신일: null, 지문: 지문(키A) }).하루, 0.32 + 0.7);
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_old') }));
  t.after(가짜.닫기);
  // 옛 줄 합(1.02)에 이번 어림을 더하면 하루 상한 1.5를 넘는다 → 닫힌다
  const z = 자리(t, { 조직들: [조직('synk.yuh', { 하루상한USD: 1.5 })] });
  fs.writeFileSync(z.장부, 옛줄.map((x) => JSON.stringify(x)).join('\n') + '\n');
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /지난 24시간 \$1\.02/.test(e.message));
  });
  // 상한이 넉넉하면 부르고, 옛 줄은 그대로 두고 새 줄에만 키지문이 붙는다
  const z2 = 자리(t);
  fs.writeFileSync(z2.장부, 옛줄.map((x) => JSON.stringify(x)).join('\n') + '\n');
  await 환경(z2, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  const 뒤 = 줄들(z2);
  assert.deepEqual(뒤.slice(0, 5), 옛줄);
  assert.ok(뒤.slice(5).every((x) => x.키지문 === 지문(키A)) && 뒤.length === 7);
});

test('재검수 Q6: 별칭 어디에든 키 조각 · org- · proj_ 꼴이 들어 있으면 닫힌다(앞머리만 보지 않는다) — 닫힘 글에 그 이름을 옮기지 않는다', async (t) => {
  const 가짜 = await 서버(() => ({ json: 완료() }));
  t.after(가짜.닫기);
  for (const 이름 of ['team_org-FAKEORG1234567890', 'team.org-FAKEORG1234567890', 'teamsk-abcdef', 'xproj_abcdef123456', 'a-ORG-FAKE12']) {
    const z = 자리(t, { 몫: { 조직: [조직(이름)], 단가 }, 키들: [{ 이름: 'synk.yuh', 값: 키A }] });
    await 환경(z, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /별칭/.test(e.message) && !e.message.includes(이름), 이름);
    });
  }
  assert.equal(가짜.받은.length, 0);
});
