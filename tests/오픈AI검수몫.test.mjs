/* 오픈AI키 — 용도 「검수」(GPT 구독 몫이 다 찬 날의 GPT 검수, 2026-12-02 판의 장 261202-ALL-gpt-review-api).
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
import { 차례로부르기, 키차례, 부르기오류, 검수장부합, 가리기, 검수출력상한기본, 검수키등록, 검수시작여유, 검수문판 } from '../tools/lib/오픈AI키.mjs';

const 저장소 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const 키A = 'sk-test-review-alpha-0123456789abcdef', 키B = 'sk-test-review-bravo-0123456789abcdef', 키밖 = 'sk-test-review-keyfile-0123456789';
const 단가 = { 'gpt-6.2-sol': { 입력: 2, 캐시입력: 0.5, 캐시쓰기: 2.5, 출력: 10 } };
const 오늘 = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const 날전 = (n) => new Date(Date.now() + 9 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
const 조직 = (이름, 더 = {}) => ({ 이름, '31일상한USD': 50, 하루상한USD: 10, 결제수단없음확인: 오늘(), ...더 });
/** 키 지문 — 키 값 sha256 hex의 앞 16자(모듈의 정의를 따로 적어 맞춰 본다) */
const 지문 = (값) => crypto.createHash('sha256').update(값).digest('hex').slice(0, 16);
/** 청구 조직 표 — 응답 머리 openai-organization 값의 sha256 hex 앞 12자(모듈의 정의를 따로 적어 맞춰 본다) */
const 표 = (v) => crypto.createHash('sha256').update(v).digest('hex').slice(0, 12);
/** 시험 조직의 응답 머리 값 — 자리가 미리 등록하는 조직표는 이 값의 표다 */
const 머리값 = (이름) => `org-test-${이름}`;
const 머리 = (이름) => ({ 'openai-organization': 머리값(이름) });

/** 가짜 OpenAI. 처리(req) → { 상태, json, 늦게, 머리, 끊음 } 또는 null(답하지 않음). 받은 요청과 그때 장부 줄을 적는다. 머리는 덧붙일 응답 머리다.
 *  끊음이면 머리와 본문 앞 조각만 보내고 연결을 끊는다(본문을 읽다 끊기는 응답).
 *  장부줄은 돈 줄(예약 · 끝 · 취소 · 바닥)만, 장부날줄은 조직표 줄까지 모두 */
function 서버(처리, 장부 = null) {
  return new Promise((resolve) => {
    const 받은 = [];
    const s = http.createServer((req, res) => {
      let 글 = '';
      req.on('data', (d) => { 글 += d; });
      req.on('end', () => {
        let 몸 = null;
        try { 몸 = 글 ? JSON.parse(글) : null; } catch { /* 몸 없음 */ }
        const 날 = 장부 && fs.existsSync(장부) ? fs.readFileSync(장부, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
        const r = { 방법: req.method, url: req.url, 키: String(req.headers.authorization || '').replace(/^Bearer /, ''), 몸,
          장부줄: 날.filter((x) => x.단계 !== '조직표'), 장부날줄: 날 };
        받은.push(r);
        const 답 = 처리(r);
        if (!답) return;   // 답하지 않는다(시간 초과 시험)
        const 보내기 = () => {
          res.writeHead(답.상태 ?? 200, { 'Content-Type': 'application/json', 'x-request-id': 'req_fake', ...(답.머리 || {}) });
          const 몸글 = JSON.stringify(답.json ?? {});
          // 본문늦게: 머리는 곧바로 내보내고 본문은 그만큼 뒤에 보낸다(본문이 느리게 오는 응답). 보낸 뒤 답.본문보냄()을 부른다
          if (답.본문늦게) { res.flushHeaders(); setTimeout(() => { 답.본문보냄?.(); res.end(몸글); }, 답.본문늦게); return; }
          if (!답.끊음) { res.end(몸글); return; }
          // 머리와 본문 앞 조각을 내보낸 뒤 연결을 끊는다 — 받는 쪽은 머리를 받고 본문을 읽다 끊긴다
          res.write(몸글.slice(0, 8), () => setTimeout(() => res.socket?.destroy(), 50));
        };
        if (답.늦게) setTimeout(보내기, 답.늦게); else 보내기();
      });
    });
    s.listen(0, '127.0.0.1', () => resolve({ s, 받은, 바탕: `http://127.0.0.1:${s.address().port}/v1`, 닫기: () => { s.closeAllConnections?.(); s.close(); } }));
  });
}

/**
 * 임시 키 파일 · 키 목록 · 허용 목록 · 장부 자리. 허용 목록의 조직에 「키지문」 칸이 없으면 같은 이름 키의 지문을 채운다
 * (칸을 일부러 비우거나 틀리게 하려면 조직에 키지문: undefined · null · '틀린값'을 준다).
 * 시험 글에서는 조직 목록을 「조직」 칸으로 적고, 「문판」 칸이 없는 몫은 자리가 새 꼴(문판 2 · 검수조직)로 옮겨 쓴다. 옛 꼴 그대로는 z.몫에 직접 쓴다.
 * 등록: 시험 키(sk-test-)마다 장부에 조직표 줄을 미리 적어 「조직표를 아는 키」로 만든다(검수 흐름은 아는 키로만 보낸다). false면 적지 않고,
 * 이름 배열이면 그 이름만 적는다. 조직표는 표(머리값(이름))이라 가짜 서버가 머리(이름)를 실으면 같은 조직으로 읽힌다.
 */
function 자리(t, { 조직들 = [조직('synk.yuh')], 몫 = undefined, 키들 = [{ 이름: 'synk.yuh', 값: 키A }, { 이름: 'q121235', 값: 키B }], 등록 = true } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-credit-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }));
  for (const k of 키들) fs.writeFileSync(path.join(d, `${k.이름}.txt`), `${k.값}\n`);
  fs.writeFileSync(path.join(d, '목록.json'), JSON.stringify(키들.map((k) => ({ 이름: k.이름, 파일: `${k.이름}.txt`, ...(k.안씀 ? { 안씀: k.안씀 } : {}) }))));
  fs.writeFileSync(path.join(d, '밖키.txt'), `${키밖}\n`);
  const 값들 = Object.fromEntries(키들.map((k) => [k.이름, k.값]));
  const 채움 = (o) => (o && typeof o === 'object' && !('키지문' in o) && 값들[o.이름] ? { ...o, 키지문: 지문(값들[o.이름]) } : o);
  const 새꼴 = (m) => {
    if (!m || typeof m !== 'object' || Array.isArray(m) || '문판' in m) return m;
    const { 조직: 목록, ...나머지 } = m;
    return { 문판: 2, ...(목록 !== undefined ? { 검수조직: Array.isArray(목록) ? 목록.map(채움) : 목록 } : {}), ...나머지 };
  };
  const z = { d, 목록: path.join(d, '목록.json'), 몫: path.join(d, '몫.json'), 장부: path.join(d, '장부.jsonl') };
  z.몫쓰기 = (m) => fs.writeFileSync(z.몫, JSON.stringify(새꼴(m)));
  if (몫 !== null) z.몫쓰기(몫 ?? { 조직: 조직들, 단가 });
  const 등록할 = 키들.filter((k) => k.값.startsWith('sk-test-') && (등록 === true || (Array.isArray(등록) && 등록.includes(k.이름))));
  z.등록줄 = 등록할.map((k) => `${JSON.stringify({ 때: new Date(Date.now() - 864e5).toISOString(), 조직: k.이름, 단계: '조직표', 키지문: 지문(k.값), 조직표: 표(머리값(k.이름)) })}\n`).join('');
  if (z.등록줄) fs.writeFileSync(z.장부, z.등록줄);
  z.처음장부 = 장부글(z);
  return z;
}
/** 장부 파일의 글 그대로(없으면 null) — 「장부가 그대로다」를 본다 */
const 장부글 = (z) => (fs.existsSync(z.장부) ? fs.readFileSync(z.장부, 'utf8') : null);

async function 환경(z, 바탕, 몸, 더 = {}) {
  const 이름들 = ['SYNK_OPENAI_BASE', 'SYNK_OPENAI_KEYLIST', 'OPENAI_KEY_FILE', 'SYNK_OPENAI_REVIEW_BUDGET', 'SYNK_OPENAI_REVIEW_LEDGER'];
  const 옛 = Object.fromEntries(이름들.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { SYNK_OPENAI_BASE: 바탕, SYNK_OPENAI_KEYLIST: z.목록, SYNK_OPENAI_REVIEW_BUDGET: z.몫, SYNK_OPENAI_REVIEW_LEDGER: z.장부 }, 더);
  if (!('OPENAI_KEY_FILE' in 더)) delete process.env.OPENAI_KEY_FILE;
  try { return await 몸(); } finally { for (const [k, v] of Object.entries(옛)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}

/**
 * 문이 보는 시계(Date.now)를 시험이 쥔다(12-03). 부른 때에 멈춰 두고, 시험이 정한 자리에서만 앞으로 옮긴다.
 * 마감을 실제 시간으로 재면 PC가 바쁠 때 예약을 적는 사이에 마감이 먼저 와서 시험이 흔들린다(짧은 제한 0.2~0.6초로 재던 시험들이
 * CPU 100%에서 떨어졌다). 멈춘 시계에서는 묶음의 마감이 「처음 + 제한」으로 정해지고, 예약에 걸린 실제 시간이 그것을 깎지 않는다.
 * 요청 제한과 쉬는 시간은 실제 타이머라 그대로 흐른다. 장부 줄의 때도 실제 시각이다(new Date()).
 * → { 원래, 처음, 풀기, 맞춤(ms): 처음에서 ms 뒤로 멈춘다, 따름(fn): 읽을 때마다 처음 + fn()을 준다 }. 시험이 끝나면 저절로 푼다.
 */
function 멈춘시계(t) {
  const 원래 = Date.now, 처음 = 원래();
  let 읽기 = () => 처음;
  Date.now = () => 읽기();
  const 풀기 = () => { Date.now = 원래; };
  t.after(풀기);
  return { 원래, 처음, 풀기, 맞춤: (ms) => { 읽기 = () => 처음 + ms; }, 따름: (fn) => { 읽기 = () => 처음 + fn(); } };
}

const 요청 = (바탕, 덧 = {}) => () => ({ 주소: `${바탕}/responses`, 몸: JSON.stringify({ model: 'gpt-6.2-sol', reasoning: { effort: 'max' }, input: [{ role: 'user', content: [{ type: 'input_text', text: '검수 묶음 글' }] }], ...덧 }), json: true });
const 사용 = { input_tokens: 1000, input_tokens_details: { cached_tokens: 200 }, output_tokens: 3000, output_tokens_details: { reasoning_tokens: 2500 } };
const 완료 = (id = 'resp_1', usage = 사용) => ({ id, object: 'response', status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{"ok":true}' }] }], ...(usage ? { usage } : {}) });
/** 장부의 모든 줄(조직표 줄 포함) · 돈 줄만(예약 · 끝 · 취소 · 바닥) */
const 모든줄 = (z) => (fs.existsSync(z.장부) ? fs.readFileSync(z.장부, 'utf8').replace(/^﻿/, '').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const 줄들 = (z) => 모든줄(z).filter((x) => x.단계 !== '조직표');
/** 그 키(기본 키A)가 보는 합 — 새 규칙은 이름이 아니라 키지문과 조직표로 줄을 고른다 */
const 합 = (z, 이름 = 'synk.yuh', 키 = 키A) => 검수장부합(모든줄(z), { 이름, 갱신일: null, 지문: 지문(키) });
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
    assert.equal(장부글(z), z.처음장부, `${이름}: 장부를 쓰지 않는다`);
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
  assert.equal(장부글(z2), z2.처음장부);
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
  // 문이 보는 시계를 멈춰 둔다(멈춘시계): 예약을 적는 데 걸린 실제 시간이 마감을 깎지 않아 PC가 바빠도 만들기는 늘 나간다.
  // 「끝나지 않음」은 답이 오지 않아 요청 제한(실제 타이머 0.4초)까지 기다린다. 답이 바로 오는 경우는 제한을 10초로 둔다
  멈춘시계(t);
  for (const [이름, 처리, 기대, 던짐, 제한ms = 10_000] of [
    ['5xx', () => ({ 상태: 500, json: { error: { message: 'server' } } }), '남음', /읽지 못했다|오류/],
    ['끝나지 않음', () => null, '남음', /끝나지 않았다/, 400],
    ['토큰 수 없음', () => ({ json: 완료('resp_n', null) }), '남음', null],
    ['400 거절', () => ({ 상태: 400, json: { error: { code: 'invalid_request', message: 'bad' } } }), '0', /400/],
    ['429 속도 제한', () => ({ 상태: 429, json: { error: { code: 'rate_limit_exceeded', message: 'slow down' } } }), '0', /429/],
  ]) {
    const z = 자리(t);
    const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : 처리(r)));
    try {
      await 환경(z, 가짜.바탕, async () => {
        const p = 차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms });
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
  // 미리 적는 줄은 자리가 적어 둔 조직표 줄 뒤에 붙인다(키가 「조직표를 아는 키」로 남게)
  const 미리 = (z, 줄) => fs.writeFileSync(z.장부, z.등록줄 + 줄.map((x) => JSON.stringify(x)).join('\n') + '\n');
  // 하루 상한: 두 시간 전 예약(답 못 받음)이 남아 있어 하루 상한을 넘는다 → synk.yuh는 닫히고 bake1로 간다
  const z = 자리(t, { 조직들: [조직('synk.yuh', { 하루상한USD: 어림 * 1.5 }), 조직('bake1')], 키들: [{ 이름: 'synk.yuh', 값: 키A }, { 이름: 'bake1', 값: 키B }] });
  미리(z, [{ 때: 때(2), 조직: 'synk.yuh', 단계: '예약', 예약: 'p1', 어림USD: 어림, 키지문: 지문(키A) }]);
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
  미리(z2, [{ 때: 때(240), 조직: 'synk.yuh', 단계: '예약', 예약: 'q', 어림USD: 5, 키지문: 지문(키A) }, { 때: 때(240), 조직: 'synk.yuh', 단계: '끝', 예약: 'q', USD: 5 - 어림 / 2, 키지문: 지문(키A) }]);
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
  const s = 검수장부합(모든줄(z), { 이름: 'synk.yuh', 갱신일: 8, 지문: 지문(키A) });
  assert.ok(s.바닥까지 > Date.now() && s.바닥까지 <= Date.now() + 31 * 864e5, '갱신일을 알면 다음 갱신일 0시까지 닫힌다');
  // 다음 부름은 synk.yuh를 부르지 않고 바로 bake1로 간다
  const 앞 = 가짜.받은.filter((x) => x.키 === 키A).length;
  await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  assert.equal(가짜.받은.filter((x) => x.키 === 키A).length, 앞);
  // 갱신일이 지나면 다시 연다(31일 · 갱신일 셈)
  const 옛바닥 = [{ 때: new Date(Date.now() - 40 * 864e5).toISOString(), 조직: 'x', 단계: '바닥', 키지문: 'x1' }];
  assert.equal(검수장부합(옛바닥, { 이름: 'x', 갱신일: null, 지문: 'x1' }).바닥까지, null);
  assert.equal(검수장부합(옛바닥, { 이름: 'x', 갱신일: 15, 지문: 'x1' }).바닥까지, null);
  assert.ok(검수장부합([{ ...옛바닥[0], 때: new Date().toISOString() }], { 이름: 'x', 갱신일: 15, 지문: 'x1' }).바닥까지 > Date.now(), '같은 줄이 오늘이면 닫힌다');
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
  // 멈춘 시계로 잰다: 제한은 1분이고, 두 번째 물어보기를 서버가 받은 때에 시계를 마감으로 옮긴다 → 그다음 바퀴에서 묻지 않고 취소한다
  const 시계 = 멈춘시계(t);
  let 물음 = 0;
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') return { json: { id: 'resp_slow', status: 'queued' } };
    if (r.방법 === 'GET') { if (++물음 === 2) 시계.맞춤(60_000); return { json: { id: 'resp_slow', status: 'in_progress' } }; }
    return { json: { id: 'resp_slow', status: 'cancelled' } };
  });
  t.after(가짜.닫기);
  try {
    await 환경(z, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 60_000, 물음간격ms: 20 }), (e) => e.코드 === 1 && /시간 초과/.test(e.message));
    });
  } finally { 시계.풀기(); }
  assert.equal(물음, 2, '마감이 지난 뒤에는 더 묻지 않는다');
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
  assert.equal(장부글(z), z.처음장부);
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
  fs.writeFileSync(z.장부, `﻿${JSON.stringify({ 때, 조직: 'synk.yuh', 단계: '예약', 예약: 'bom', 어림USD: 1.25 })}\n${z.등록줄}`);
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
  fs.writeFileSync(z3.장부, z3.등록줄 + JSON.stringify({ 때, 조직: 'synk.yuh', 단계: '예약', 예약: 'nonl', 어림USD: 0.5 }));   // 끝에 개행 없음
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
  assert.equal(장부글(z), z.처음장부, '시험 장부에도 쓰지 않는다');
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
  assert.equal(장부글(z1), z1.처음장부);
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
    assert.equal(장부글(z), z.처음장부, `${이름}: 장부를 쓰지 않는다`);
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
    assert.equal(장부글(z), z.처음장부);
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
  assert.equal(장부글(z), z.처음장부);
  // 검수묶음 GPT_API부르기의 꼴(엄격 json_schema · 추론 · 출력 상한)은 지나간다
  const 묶음꼴 = { reasoning: { effort: 'max' }, input: 글('묶음'), max_output_tokens: 32000,
    text: { format: { type: 'json_schema', name: 'synk_review', strict: true, schema: { type: 'object', properties: {}, additionalProperties: false } } } };
  const r = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕, 묶음꼴), { 용도: '검수' }));
  assert.equal(r.답.status, 'completed');
  assert.deepEqual(Object.keys(가짜.받은[0].몸).sort(), ['background', 'input', 'max_output_tokens', 'model', 'reasoning', 'store', 'text']);
});

test('그림 입력: 로컬 base64(png · jpeg · webp)만 받는다 — 밖의 주소 · file_id · svg · 21장 · 너무 큰 그림은 보내기 전에 코드 2', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_img') }));
  t.after(가짜.닫기);
  const z = 자리(t);
  const 그림 = (image_url, 덧 = {}) => ({ type: 'input_image', image_url, detail: 'high', ...덧 });
  const 몸 = (...조각) => ({ input: [{ role: 'user', content: [{ type: 'input_text', text: '그림을 본다' }, ...조각] }] });
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const 머리글 = 'data:image/png;base64,';
  const 틀린것 = [
    ['https', 몸(그림('https://example.com/a.png'))], ['http', 몸(그림('http://example.com/a.png'))], ['file', 몸(그림('file:///C:/a.png'))],
    ['svg', 몸(그림('data:image/svg+xml;base64,PHN2Zz4='))], ['빈 그림', 몸(그림(머리글))], ['base64 아님', 몸(그림(`${머리글}a b`))],
    ['file_id', 몸({ type: 'input_image', file_id: 'file_x' })], ['file_id 함께', 몸(그림(png, { file_id: 'file_x' }))],
    ['모르는 detail', 몸(그림(png, { detail: 'original' }))], ['글 아닌 주소', 몸(그림({ url: png }))],
    ['21장', 몸(...Array.from({ length: 21 }, () => 그림(png)))],
    ['메시지를 나눈 21장', { input: [...몸(...Array.from({ length: 11 }, () => 그림(png))).input, ...몸(...Array.from({ length: 10 }, () => 그림(png))).input] }],
    ['14,000,001자', 몸(그림(머리글 + 'A'.repeat(14_000_001 - 머리글.length)))],
  ];
  await 환경(z, 가짜.바탕, async () => {
    for (const [이름, 덧] of 틀린것) {
      await assert.rejects(차례로부르기(요청(가짜.바탕, 덧), { 용도: '검수' }), (e) => e instanceof 부르기오류 && e.코드 === 2 && e.보내기전 === true && /받는 꼴이 아니다/.test(e.message), 이름);
    }
    assert.equal(가짜.받은.length, 0);
    assert.equal(장부글(z), z.처음장부);
    const 맞음 = 몸(그림(png), 그림('data:image/jpeg;base64,/9j/'), { type: 'input_image', image_url: 'data:image/webp;base64,UklGRg==' });
    const r = await 차례로부르기(요청(가짜.바탕, 맞음), { 용도: '검수' });
    assert.equal(r.USD, 값(사용), '실제 토큰 값으로 정산한다');
    assert.deepEqual(가짜.받은[0].몸.input, 맞음.input, '그림을 그대로 보낸다');
    // 경계: 20장과 14,000,000자는 지나간다
    await 차례로부르기(요청(가짜.바탕, 몸(...Array.from({ length: 20 }, () => 그림(png)))), { 용도: '검수' });
    await 차례로부르기(요청(가짜.바탕, 몸(그림(머리글 + 'A'.repeat(14_000_000 - 머리글.length)))), { 용도: '검수' });
  });
  assert.deepEqual(줄들(z).map((x) => x.단계), ['예약', '끝', '예약', '끝', '예약', '끝']);
});

test('그림 입력의 예약 어림: base64 글자를 빼고 크기를 읽지 못한 그림은 한 장 10,000토큰으로 잡는다 — 글만 있는 요청은 요청 바이트 그대로', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_est') }));
  t.after(가짜.닫기);
  const z = 자리(t);
  const 어림값 = (입력) => Math.ceil(Number(((입력 * 2.5 + 검수출력상한기본 * 10) / 1e6 * 1.3 * 1e4).toFixed(6))) / 1e4;   // 입력은 입력 · 캐시쓰기 단가 가운데 큰 쪽
  const 큰그림 = `data:image/png;base64,${'A'.repeat(4_000_000)}`;
  const 글 = { type: 'input_text', text: '한글과 그림 두 장' };
  const 그림 = { type: 'input_image', image_url: 큰그림, detail: 'high' };
  await 환경(z, 가짜.바탕, async () => {
    await 차례로부르기(요청(가짜.바탕, { input: [{ role: 'user', content: [글] }] }), { 용도: '검수' });
    // 바이트로 세면 800만 토큰($26)이라 하루 상한 $10에 막힌다
    await 차례로부르기(요청(가짜.바탕, { input: [{ role: 'user', content: [글, 그림, 그림] }] }), { 용도: '검수' });
  });
  const [글만, 그림둘] = 가짜.받은.filter((r) => r.방법 === 'POST').map((r) => Buffer.byteLength(JSON.stringify(r.몸), 'utf8'));
  const 예약 = 줄들(z).filter((x) => x.단계 === '예약').map((x) => x.어림USD);
  assert.deepEqual(예약, [어림값(글만 + 1000), 어림값(그림둘 - 2 * 큰그림.length + 2 * 10_000 + 1000)]);
  assert.ok(예약[1] < 1, `${예약[1]}`);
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
  // 시간 초과에서 취소가 거절되면 「취소했다」고 쓰지 않는다.
  // 멈춘 시계로 잰다: 제한은 1분이고, 두 번째 물어보기를 서버가 받은 때에 시계를 마감으로 옮긴다
  const z = 자리(t);
  const 시계 = 멈춘시계(t);
  let 물음 = 0;
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') return { json: { id: 'resp_cx', status: 'queued' } };
    if (r.방법 === 'GET') { if (++물음 === 2) 시계.맞춤(60_000); return { json: { id: 'resp_cx', status: 'in_progress' } }; }
    if (r.url.endsWith('/cancel')) return { 상태: 400, json: { error: { message: 'cannot cancel' } } };
    return { json: {} };
  });
  t.after(가짜.닫기);
  try {
    await 환경(z, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 60_000, 물음간격ms: 20 }),
        (e) => e.코드 === 1 && /취소 요청이 거절됐다\(400\)/.test(e.message) && !/바탕 응답을 취소했다/.test(e.message));
    });
  } finally { 시계.풀기(); }
  assert.equal(가짜.받은.filter((x) => x.url.endsWith('/cancel')).length, 1, '400 거절은 다시 하지 않는다');
});

test('GA9 물어보기 마감: 쉬고 나서 남은 때를 다시 세 지났으면 묻지 않고 취소 · 한 번 묻는 시간도 남은 때 안(60초 고정이 아니다)', async (t) => {
  // 두 갈래 모두 멈춘 시계로 잰다(예약을 적는 데 걸린 실제 시간이 마감을 깎지 않는다).
  // 쉬는 사이에 마감이 지나면 GET 없이 바로 취소 — 제한과 쉬는 간격을 같은 0.3초로 둔다. 만들기를 보낸 뒤 남은 때가 쉴 시간보다 길지 않으니
  // 마감까지만 쉬고, 깬 뒤에는 묻지 않고 취소한다
  const z = 자리(t);
  const 시계 = 멈춘시계(t);
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') return { json: { id: 'resp_d1', status: 'queued' } };
    if (r.방법 === 'GET') return { json: { id: 'resp_d1', status: 'in_progress' } };
    return { json: { id: 'resp_d1', status: 'cancelled' } };
  });
  t.after(가짜.닫기);
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 300, 물음간격ms: 300 }), (e) => e.코드 === 1 && /시간 초과/.test(e.message) && /바탕 응답을 취소했다/.test(e.message));
  });
  assert.deepEqual(가짜.받은.map((x) => x.방법), ['POST', 'POST', 'DELETE'], '만들기 · 취소 · 지우기 — 물어보기(GET)는 없다');
  // GET이 답하지 않아도 남은 때(1.5초)에 끊고 취소한다 — 예전에는 60초를 기다렸다.
  // 물어보기를 서버가 받은 때에 시계를 마감으로 옮긴다. 그 물어보기는 보낼 때 잰 남은 때(1.5초)에 끊기고, 다음 바퀴에서 묻지 않고 취소한다
  const z2 = 자리(t);
  const 가짜2 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') return { json: { id: 'resp_d2', status: 'queued' } };
    if (r.방법 === 'GET') { 시계.맞춤(1500); return null; }   // 답하지 않는다
    return { json: {} };
  });
  t.after(가짜2.닫기);
  const 시작 = 시계.원래();
  await 환경(z2, 가짜2.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜2.바탕), { 용도: '검수', 제한ms: 1500, 물음간격ms: 10 }), (e) => e.코드 === 1 && /시간 초과/.test(e.message));
  });
  const 걸림 = 시계.원래() - 시작;
  assert.ok(걸림 < 10_000, `남은 때 안에서 끝나야 한다(${걸림}ms)`);
  assert.equal(가짜2.받은.filter((x) => x.방법 === 'GET').length, 1, '끊긴 물어보기 한 번뿐 — 마감이 지나 다시 묻지 않는다');
  assert.ok(가짜2.받은.some((x) => x.url.endsWith('/resp_d2/cancel')));
});

test('GA9 깬 뒤 다시 세기(12-03 GB6): 쉬기 전에는 시간이 넉넉했다가 쉬는 사이에 시계가 마감을 넘으면, 깬 뒤 물어보지 않고 취소한다', async (t) => {
  // 멈춘 시계로 잰다(제한 1분). 쉬기 전에 잰 남은 때는 1분 그대로 넉넉하다. 쉬는 타이머(물음간격 777ms — 이 값으로 다른 타이머와 가른다)가
  // 깨어나는 바로 그 순간에 시계를 마감 1초 뒤로 옮긴다 — 실제 시간이 얼마나 걸리든 「쉬기 전 넉넉 → 쉬는 사이 마감」의 차례가 같다
  const 제한 = 60_000, 쉼표 = 777;
  const z = 자리(t);
  const 시계 = 멈춘시계(t);
  const 원래타이머 = globalThis.setTimeout;
  let 깸 = 0;
  globalThis.setTimeout = (fn, ms, ...a) => (ms === 쉼표 ? 원래타이머(() => { 깸++; 시계.맞춤(제한 + 1000); fn(...a); }, ms) : 원래타이머(fn, ms, ...a));
  t.after(() => { globalThis.setTimeout = 원래타이머; });
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') return { json: { id: 'resp_d3', status: 'queued' } };
    if (r.방법 === 'GET') return { json: { id: 'resp_d3', status: 'in_progress' } };
    return { json: { id: 'resp_d3', status: 'cancelled' } };
  });
  t.after(가짜.닫기);
  try {
    await 환경(z, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 제한, 물음간격ms: 쉼표 }),
        (e) => e.코드 === 1 && /시간 초과/.test(e.message) && /바탕 응답을 취소했다/.test(e.message));
    });
  } finally { globalThis.setTimeout = 원래타이머; 시계.풀기(); }
  assert.equal(깸, 1, '한 번 쉬었고, 그 쉼이 깨는 순간에 마감이 지났다');
  assert.deepEqual(가짜.받은.map((x) => `${x.방법} ${x.url}`), ['POST /v1/responses', 'POST /v1/responses/resp_d3/cancel', 'DELETE /v1/responses/resp_d3'],
    '깬 뒤 물어보기(GET) 없이 취소와 지우기만');
  assert.equal(합(z).하루, 줄들(z)[0].어림USD, '예약이 남는다');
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
  assert.equal(마지막.예약, JSON.parse(날줄.find((l) => l.includes('"단계":"예약"'))).예약);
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

test('재검수 3: 조직마다 예약 잠금 안에서 키 파일을 다시 읽어 지문을 맞춘다 — 부르는 도중 바뀐 키는 옛 값으로도 새 값으로도 보내지 않고 예약도 적지 않는다', async (t) => {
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
      (e) => e.코드 === 3 && /bake1: 허용 목록의 키지문이 지금 키와 다르다/.test(e.message) && e.보내기전 !== true && !e.message.includes(키C));
  });
  assert.deepEqual(가짜.받은.map((x) => x.키), [키A], '옛 키(키B)도 바뀐 키(키C)도 보내지 않는다');
  assert.deepEqual(줄들(z).map((x) => `${x.조직}:${x.단계}`), ['synk.yuh:예약', 'synk.yuh:취소', 'synk.yuh:바닥'], '자격을 예약 전에 보므로 보내지 않을 조직에는 예약을 적지 않는다');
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
  fs.writeFileSync(z.장부, `${z.등록줄}${JSON.stringify({ 때: 때(1), 조직: 'synk.yuh', 단계: '끝', 예약: 'lost', USD: 0.6, 키지문: 지문(키A) })}\n`);
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /하루 상한/.test(e.message));
  });
  assert.equal(가짜.받은.length, 0);
});

test('재검수 6: 묶음의 마감은 한 번만 정한다 — 다음 조직에는 남은 시간만 주고, 남은 시간이 없으면 다음 조직으로 보내지 않는다', async (t) => {
  // 두 갈래 모두 실제 시간에 기대지 않고 시계(Date.now)를 옮긴다(12-03). 짧은 제한으로 재면 PC가 바쁠 때 예약을 적는 사이에 마감이 먼저 와서 흔들린다.
  // 제한은 60초로 두고, 문이 보는 시계만 필요한 자리에서 앞으로 옮긴다(요청 제한과 쉬는 시간은 실제 타이머라 그대로다)
  const 원래 = Date.now;
  t.after(() => { Date.now = 원래; });
  // 첫 조직이 마감 뒤에 늦은 바닥으로 끝난다 → 둘째 조직에는 보내지 않고 시간 초과.
  // 첫 조직의 물어 받기를 서버가 받은 때에 시계를 마감 1분 뒤로 옮긴 다음 늦은 바닥으로 답한다
  const z = 자리(t, 두조직());
  let 시작 = 0;
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'DELETE') return { json: {} };
    if (r.키 === 키A && r.방법 === 'POST') return { json: { id: 'resp_d6', status: 'queued' } };
    if (r.키 === 키A && r.방법 === 'GET') {
      const 덧 = 시작 + 120_000 - 원래();
      Date.now = () => 원래() + 덧;
      return { json: 늦은바닥답('resp_d6') };
    }
    return { json: 완료('resp_d6b') };
  });
  t.after(가짜.닫기);
  try {
    await 환경(z, 가짜.바탕, async () => {
      시작 = 원래();
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 60_000, 물음간격ms: 20 }),
        (e) => e.코드 === 1 && /시간 초과/.test(e.message) && /bake1/.test(e.message) && e.보내기전 !== true);
    });
  } finally { Date.now = 원래; }
  assert.equal(가짜.받은.filter((x) => x.키 === 키A && x.방법 === 'GET').length, 1, '첫 조직의 답을 물어 받았다');
  assert.equal(가짜.받은.filter((x) => x.키 === 키B).length, 0, '마감이 지나 둘째 조직에는 보내지 않는다');
  assert.deepEqual(줄들(z).map((x) => `${x.조직}:${x.단계}`), ['synk.yuh:예약', 'synk.yuh:취소', 'synk.yuh:바닥']);
  // 첫 조직이 마감 안에 바닥으로 끝나면 둘째 조직은 남은 시간만 받는다(묶음의 마감을 조직마다 다시 시작하지 않는다).
  // 첫 조직이 바닥으로 끝나 다음 조직으로 넘어갈 때 시계를 10초 앞으로 옮긴다(첫 조직이 10초를 쓴 셈이다. 남은 50초는 시작 여유 3초보다
  // 넉넉해 둘째 조직의 만들기는 늘 나간다). 둘째 조직의 만들기를 서버가 받은 때에는 묶음의 마감 0.3초 앞으로 다시 옮긴다.
  // 마감을 함께 쓰면 그 뒤 곧 끝나고, 조직마다 다시 시작하면 만들기 뒤로 10초 넘게 더 물어본다
  const z2 = 자리(t, 두조직());
  let 시작2 = 0, 받은때 = 0, 넘김 = false;
  const 가짜2 = await 서버((r) => {
    if (r.방법 === 'DELETE' || r.url.endsWith('/cancel')) return { json: {} };
    if (r.방법 === 'POST' && r.키 === 키B) {
      받은때 = 원래();
      const 덧 = 시작2 + 60_000 - 300 - 원래();
      Date.now = () => 원래() + 덧;
      return { json: { id: 'resp_e2', status: 'queued' } };
    }
    if (r.방법 === 'POST') return { json: { id: 'resp_e1', status: 'queued' } };
    if (r.키 === 키A) return { json: 늦은바닥답('resp_e1') };
    return { json: { id: 'resp_e2', status: 'in_progress' } };
  });
  t.after(가짜2.닫기);
  try {
    await 환경(z2, 가짜2.바탕, async () => {
      시작2 = 원래();
      await assert.rejects(차례로부르기(요청(가짜2.바탕), { 용도: '검수', 제한ms: 60_000, 물음간격ms: 20, 알림: (m) => {
        if (넘김 || !/다음 조직\(bake1\)으로/.test(m)) return;
        넘김 = true;
        Date.now = () => 원래() + 10_000;
      } }), (e) => e.코드 === 1 && /시간 초과/.test(e.message));
    });
  } finally { Date.now = 원래; }
  const 걸림 = 원래() - 받은때;
  assert.ok(넘김, '첫 조직이 바닥으로 끝나 다음 조직으로 넘어갔다');
  assert.ok(받은때 > 0, '둘째 조직에는 보냈다');
  assert.ok(가짜2.받은.some((x) => x.키 === 키B && x.url.endsWith('/cancel')), '둘째 조직의 응답을 마감에 취소했다');
  assert.ok(걸림 < 6000, `둘째 조직은 묶음의 남은 시간만 받는다 — 조직마다 다시 시작하면 만들기 뒤로 10초 넘게 걸린다(${걸림}ms)`);
});

test('재검수 Q3(넷째 판): 합은 별칭이 아니라 키지문과 조직표로 잇는다 — 같은 키를 옛 별칭으로 쓴 값과 바닥, 같은 청구 조직의 다른 키가 본 바닥이 이어진다', async (t) => {
  const 때 = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const T = 표(머리값('synk.yuh'));
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_q3') }));
  t.after(가짜.닫기);
  // 같은 키(같은 키지문)를 옛 별칭으로 쓴 예약이 하루 상한을 채운다
  const z = 자리(t, { 조직들: [조직('synk.yuh', { 하루상한USD: 1 })] });
  fs.appendFileSync(z.장부, `${JSON.stringify({ 때: 때(1), 조직: 'old.name', 단계: '예약', 예약: 'p', 어림USD: 0.6, 키지문: 지문(키A) })}\n`);
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /하루 상한/.test(e.message));
  });
  // 같은 키를 옛 별칭으로 본 바닥 · 같은 청구 조직(같은 조직표)의 다른 키가 다른 별칭으로 본 바닥
  for (const 바닥 of [{ 조직: 'old.name', 키지문: 지문(키A) }, { 조직: 'bake9', 키지문: 'ffffffffffffffff', 조직표: T }]) {
    const zb = 자리(t);
    fs.appendFileSync(zb.장부, `${JSON.stringify({ 때: 때(1), 단계: '바닥', ...바닥 })}\n`);
    await 환경(zb, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /크레딧 바닥/.test(e.message), JSON.stringify(바닥));
    });
  }
  // 다른 청구 조직의 바닥은 이 키를 닫지 않는다(별칭이 같아도)
  const zx = 자리(t);
  fs.appendFileSync(zx.장부, `${JSON.stringify({ 때: 때(1), 조직: 'synk.yuh', 단계: '바닥', 키지문: 'eeeeeeeeeeeeeeee', 조직표: 표('org-test-다른곳') })}\n`);
  assert.equal((await 환경(zx, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }))).쓴키, 'synk.yuh');
  assert.equal(가짜.받은.filter((x) => x.방법 === 'POST').length, 1);
  // 새로 적는 줄에는 키지문과 그때 아는 조직표가 남는다. 응답 머리가 아는 값과 같거나 없으면 조직표 줄을 더 적지 않는다
  for (const 덧머리 of [머리('synk.yuh'), {}]) {
    const zk = 자리(t);
    const 가짜k = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { 머리: 덧머리, json: 완료('resp_tag') }));
    try { await 환경(zk, 가짜k.바탕, () => 차례로부르기(요청(가짜k.바탕), { 용도: '검수' })); } finally { 가짜k.닫기(); }
    assert.deepEqual(모든줄(zk).map((x) => [x.단계, x.키지문, x.조직표]),
      [['조직표', 지문(키A), T], ['조직표', 지문(키B), 표(머리값('q121235'))], ['예약', 지문(키A), T], ['끝', 지문(키A), T]], JSON.stringify(덧머리));
    assert.equal(fs.readFileSync(zk.장부, 'utf8').includes('org-test'), false, '머리 값 자체는 어디에도 적지 않는다');
  }
  // 동기 429 바닥의 취소 · 바닥 줄에도 조직표가 남는다
  const zs = 자리(t);
  const 가짜s = await 서버(() => ({ 상태: 429, 머리: 머리('synk.yuh'), json: { error: { code: 'credit_balance_exhausted', message: 'low' } } }));
  t.after(가짜s.닫기);
  await 환경(zs, 가짜s.바탕, async () => { await assert.rejects(차례로부르기(요청(가짜s.바탕), { 용도: '검수' }), (e) => e.코드 === 3); });
  assert.deepEqual(줄들(zs).map((x) => [x.단계, x.조직표 ?? null]), [['예약', T], ['취소', T], ['바닥', T]]);
});

test('옛 장부: 키지문 · 조직표 칸이 없는 옛 꼴의 예약 · 취소 · 끝 줄도 그대로 읽히고, 조직을 알 수 없는 지출이라 모든 키의 합에 든다(더 세는 쪽)', async (t) => {
  const 때 = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const 옛줄 = [
    { 때: 때(5), 조직: 'synk.yuh', 단계: '예약', 예약: 'a', 어림USD: 0.75, 모델: 'gpt-6.2-sol', 메모: 'GPT 검수' },
    { 때: 때(4.9), 조직: 'synk.yuh', 단계: '끝', 예약: 'a', USD: 0.32, 상태: 'completed', 사용: { 입력: 15144, 캐시입력: 0, 출력: 21251, 추론: 20361 } },
    { 때: 때(4), 조직: 'synk.yuh', 단계: '예약', 예약: 'b', 어림USD: 0.8, 모델: 'gpt-6.2-sol', 메모: 'GPT 검수' },
    { 때: 때(4), 조직: 'synk.yuh', 단계: '취소', 예약: 'b', USD: 0 },
    { 때: 때(3), 조직: 'synk.yuh', 단계: '예약', 예약: 'c', 어림USD: 0.7, 모델: 'gpt-6.2-sol', 메모: 'GPT 검수' },
  ];
  assert.equal(검수장부합(옛줄, { 이름: 'synk.yuh', 갱신일: null, 지문: 지문(키A) }).하루, 0.32 + 0.7);
  assert.equal(검수장부합(옛줄, { 이름: 'q121235', 갱신일: null, 지문: 지문(키B) }).하루, 0.32 + 0.7, '별칭이 달라도 조직을 모르는 줄은 든다');
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_old') }));
  t.after(가짜.닫기);
  // 옛 줄 합(1.02)에 이번 어림을 더하면 하루 상한 1.5를 넘는다 → 닫힌다
  const z = 자리(t, { 조직들: [조직('synk.yuh', { 하루상한USD: 1.5 })] });
  fs.writeFileSync(z.장부, z.등록줄 + 옛줄.map((x) => JSON.stringify(x)).join('\n') + '\n');
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /지난 24시간 \$1\.02/.test(e.message));
  });
  // 상한이 넉넉하면 부르고, 옛 줄은 그대로 두고 새 줄에만 키지문이 붙는다
  const z2 = 자리(t);
  fs.writeFileSync(z2.장부, z2.등록줄 + 옛줄.map((x) => JSON.stringify(x)).join('\n') + '\n');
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

/* ── 넷째 판(설계 검토 .tmp/오리진/검수/gpt_api_설계검토_20261202.md): 예약 잠금 안의 자격 · 조직표 · 합의 규칙 · 시작 여유 · 등록 입구 · 문판 ── */

test('넷째 판 문판: 허용 목록은 "문판": 2와 「검수조직」 칸이어야 한다 — 옛 꼴 · 문판 없음 · 다른 문판은 요청 없이 닫힌다', async (t) => {
  const 가짜 = await 서버(() => ({ json: 완료() }));
  t.after(가짜.닫기);
  assert.equal(검수문판, 2);
  const 하나 = { ...조직('synk.yuh'), 키지문: 지문(키A) };
  for (const [이름, 날몫, 말] of [
    ['옛 꼴(조직 칸, 문판 없음)', { 조직: [하나], 단가 }, /허용 목록의 문판이 이 도구와 다르다/],
    ['문판 없음', { 검수조직: [하나], 단가 }, /허용 목록의 문판이 이 도구와 다르다/],
    ['문판 1', { 문판: 1, 검수조직: [하나], 단가 }, /허용 목록의 문판이 이 도구와 다르다/],
    ['문판이 글', { 문판: '2', 검수조직: [하나], 단가 }, /허용 목록의 문판이 이 도구와 다르다/],
    ['문판 2인데 옛 칸 이름', { 문판: 2, 조직: [하나], 단가 }, /검수조직이 적혀 있지 않다/],
    // 옛 칸이 함께 남으면 옛 판의 문이 그 칸을 읽어 보낼 수 있다(12-03 GC9)
    ['검수조직과 옛 칸 조직이 함께', { 문판: 2, 검수조직: [하나], 조직: [하나], 단가 }, /옛 칸 「조직」이 남아 있다 — .*지우고 검수조직에만 적는다/],
  ]) {
    const z = 자리(t);
    fs.writeFileSync(z.몫, JSON.stringify(날몫));
    await 환경(z, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && 말.test(e.message), 이름);
    });
    assert.equal(장부글(z), z.처음장부, 이름);
  }
  assert.equal(가짜.받은.length, 0);
});

test('넷째 판: 조직표를 모르는 키는 요청 없이 닫히고 등록을 먼저 하라고 알린다 — 아는 키가 뒤에 있으면 그 조직으로', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_u') }));
  t.after(가짜.닫기);
  const z = 자리(t, { 등록: false });
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }),
      (e) => 닫힘(e) && /synk\.yuh: 이 키의 청구 조직을 아직 모른다/.test(e.message) && /검수키등록 synk\.yuh/.test(e.message));
  });
  assert.equal(가짜.받은.length, 0);
  assert.equal(장부글(z), null, '예약도 적지 않는다');
  const z2 = 자리(t, { ...두조직(), 등록: ['bake1'] });
  const 알림 = [];
  const r = await 환경(z2, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수', 알림: (m) => 알림.push(m) }));
  assert.equal(r.쓴키, 'bake1');
  assert.deepEqual([...new Set(가짜.받은.map((x) => x.키))], [키B]);
  assert.ok(알림.some((m) => /synk\.yuh — 이 키의 청구 조직을 아직 모른다/.test(m)), 알림.join('\n'));
});

test('넷째 판 합의 규칙: 별칭은 합에 쓰지 않고, 조직을 아는 줄은 그 조직에, 모르는 금액 줄은 모두에, 모르는 바닥 줄은 그 키에만 든다(설계 검토 물음 2의 표)', () => {
  const 때 = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const 봄 = (줄, f) => { const s = 검수장부합(줄, { 이름: '시험', 갱신일: null, 지문: f }); return { 달: Math.round(s.달 * 1e4) / 1e4, 닫힘: s.바닥까지 !== null, 표여럿: s.표여럿, 표앎: s.표앎 }; };
  const F = 'f'.repeat(16), G = 'a'.repeat(16), H = 'b'.repeat(16), K = 'c'.repeat(16);
  // 키지문 · 조직표 칸이 없는 옛 줄(12-02 오전의 1.27달러)
  const 옛 = [{ 때: 때(30), 조직: 'synk.yuh', 단계: '예약', 예약: 'o1', 어림USD: 2 }, { 때: 때(30), 조직: 'synk.yuh', 단계: '끝', 예약: 'o1', USD: 1.27 }];
  const 새 = [{ 때: 때(5), 조직: 'new.alias', 단계: '예약', 예약: 'n1', 어림USD: 1, 키지문: F, 조직표: 'T' }, { 때: 때(5), 조직: 'new.alias', 단계: '끝', 예약: 'n1', USD: 0.3, 키지문: F, 조직표: 'T' }];
  // 1. 옛 줄 1.27이 있는 조직의 별칭을 바꿈(같은 키로 0.3을 더 씀) → 1.57
  assert.equal(봄([...옛, ...새], F).달, 1.57, '별칭을 바꿔도 옛 줄이 빠지지 않는다');
  // 2. 지금 판 꼴로 남은 예약 0.75(끝 줄 없음, 조직표 없음)를 같은 조직의 새 키가 본다(옛 키가 0.3을 정산했고 그 끝 줄에 조직표가 있다) → 1.05
  const 옛키 = [{ 때: 때(5), 조직: 'a', 단계: '예약', 예약: 'r1', 어림USD: 0.75, 키지문: F },
    { 때: 때(4), 조직: 'a', 단계: '예약', 예약: 'r2', 어림USD: 1, 키지문: F }, { 때: 때(4), 조직: 'a', 단계: '끝', 예약: 'r2', USD: 0.3, 키지문: F, 조직표: 'T' },
    { 때: 때(1), 조직: 'b', 단계: '조직표', 키지문: G, 조직표: 'T' }];
  assert.equal(봄(옛키, G).달, 1.05, '조직표 없는 예약도 키지문으로 조직이 풀리면 같은 조직의 다른 키가 센다');
  // 키지문으로 조직(T)이 풀린 줄은 다른 조직(U)의 키에는 들지 않는다 — 모르는 줄로 모두에 넣어도 G는 1.05라 이것까지 봐야 가른다(12-03 GB2)
  const 옛키와다른 = [...옛키, { 때: 때(1), 조직: 'c', 단계: '조직표', 키지문: H, 조직표: 'U' }];
  assert.equal(봄(옛키와다른, G).달, 1.05);
  assert.equal(봄(옛키와다른, H).달, 0, '조직표 없는 예약이 키지문으로 T에 풀리면 U의 키는 세지 않는다');
  // 3. 별칭을 다른 조직에 다시 씀(옛 조직 X가 5를 쓰고 바닥을 봄) → 0, 열림
  const 다시씀 = [{ 때: 때(5), 조직: 'A', 단계: '예약', 예약: 'x1', 어림USD: 6, 키지문: F, 조직표: 'X' }, { 때: 때(5), 조직: 'A', 단계: '끝', 예약: 'x1', USD: 5, 키지문: F, 조직표: 'X' },
    { 때: 때(4), 조직: 'A', 단계: '바닥', 키지문: F, 조직표: 'X' }, { 때: 때(1), 조직: 'A', 단계: '조직표', 키지문: H, 조직표: 'Y' }];
  assert.deepEqual(봄(다시씀, H), { 달: 0, 닫힘: false, 표여럿: false, 표앎: true }, '같은 별칭이라도 다른 조직의 지출과 바닥은 딸려 오지 않는다');
  // 4. 조직을 끝내 못 배운 다른 키의 예약 0.004와 바닥 → 0.004, 열림(그 키 자신은 닫힌다)
  const 못배움 = [{ 때: 때(2), 조직: 'q', 단계: '예약', 예약: 'u1', 어림USD: 0.004, 키지문: K, 메모: '조직 알아보기' }, { 때: 때(2), 조직: 'q', 단계: '바닥', 키지문: K },
    { 때: 때(1), 조직: 'A', 단계: '조직표', 키지문: H, 조직표: 'Y' }];
  assert.deepEqual(봄(못배움, H), { 달: 0.004, 닫힘: false, 표여럿: false, 표앎: true }, '조직을 모르는 금액 줄은 모두에게 들고, 모르는 바닥은 그 키만 닫는다');
  assert.deepEqual(봄(못배움, K), { 달: 0.004, 닫힘: true, 표여럿: false, 표앎: false });
  // 5. 한 키지문에 조직표가 둘 → 그 키는 닫는다(표여럿)
  assert.equal(봄([{ 때: 때(3), 조직: 'a', 단계: '조직표', 키지문: F, 조직표: 'T' }, { 때: 때(1), 조직: 'a', 단계: '조직표', 키지문: F, 조직표: 'T2' }], F).표여럿, true);
  // 6 · 7. 지금 장부 꼴: 옛 줄(synk.yuh 1.27, q121235의 취소) + synk.yuh 키 F(조직 T)의 0.3 + q121235-review 키 G(조직 U)의 0.0005
  const 지금꼴 = [...옛, { 때: 때(29), 조직: 'q121235', 단계: '예약', 예약: 'c1', 어림USD: 0.8 }, { 때: 때(29), 조직: 'q121235', 단계: '취소', 예약: 'c1', USD: 0 },
    ...새.map((x) => ({ ...x, 조직: 'synk.yuh' })),
    { 때: 때(1), 조직: 'q121235-review', 단계: '예약', 예약: 'g1', 어림USD: 0.004, 키지문: G, 조직표: 'U' }, { 때: 때(1), 조직: 'q121235-review', 단계: '끝', 예약: 'g1', USD: 0.0005, 키지문: G, 조직표: 'U' }];
  assert.equal(봄(지금꼴, F).달, 1.57);
  assert.equal(봄(지금꼴, G).달, 1.2705, '권하는 규칙이 치르는 값 — 옛 줄 1.27이 다른 조직에도 얹힌다(더 세는 쪽)');
  // 바닥 줄은 조직표로 같은 조직의 다른 키를 닫는다(줄표가 T), 조직표가 없어도 그 키지문이 T로 풀리면 같다
  assert.equal(봄([{ 때: 때(1), 조직: 'b', 단계: '바닥', 키지문: G, 조직표: 'T' }, { 때: 때(2), 조직: 'a', 단계: '조직표', 키지문: F, 조직표: 'T' }], F).닫힘, true);
  assert.equal(봄([{ 때: 때(1), 조직: 'b', 단계: '바닥', 키지문: G }, { 때: 때(2), 조직: 'b', 단계: '조직표', 키지문: G, 조직표: 'T' },
    { 때: 때(2), 조직: 'a', 단계: '조직표', 키지문: F, 조직표: 'T' }], F).닫힘, true);
  // 조직을 모르는 줄의 깨진 금액도 모두에게 드는 줄이라 닫는다
  assert.throws(() => 검수장부합([{ 때: 때(1), 조직: 'x', 단계: '예약', 예약: 'e', 어림USD: 'many' }], { 이름: 'x', 지문: F }), (e) => e.코드 === 3);
  // 8. 응답이 두 조직을 알린 키 F(조직표 A와 B 두 줄)의 끝나지 않은 예약 0.05 — 줄에 적힌 옛 조직표 A만이 아니라 알려진 조직 모두(A, B)의 합에 든다.
  //    B인 다른 키 G는 세고(실제로 청구된 조직일 수 있다), A인 다른 키 K도 세고, 관계없는 C인 키 H는 세지 않는다(12-03 GC2)
  const 두표 = [{ 때: 때(3), 조직: 'f', 단계: '조직표', 키지문: F, 조직표: 'A' }, { 때: 때(2), 조직: 'f', 단계: '예약', 예약: 'm1', 어림USD: 0.05, 키지문: F, 조직표: 'A' },
    { 때: 때(2), 조직: 'f', 단계: '조직표', 키지문: F, 조직표: 'B' }, { 때: 때(1), 조직: 'g', 단계: '조직표', 키지문: G, 조직표: 'B' },
    { 때: 때(1), 조직: 'k', 단계: '조직표', 키지문: K, 조직표: 'A' }, { 때: 때(1), 조직: 'h', 단계: '조직표', 키지문: H, 조직표: 'C' }];
  assert.equal(봄(두표, G).달, 0.05, '응답이 알려 준 새 조직의 다른 키가 그 예약을 센다');
  assert.equal(봄(두표, K).달, 0.05, '옛 조직의 다른 키도 그대로 센다');
  assert.equal(봄(두표, H).달, 0, '관계없는 셋째 조직의 키는 세지 않는다');
  assert.equal(봄(두표, F).표여럿, true);
});

test('넷째 판 응답 머리 대조: 본 요청의 응답이 알려 준 청구 조직이 아는 값과 다르면 그 값을 적고 바탕 응답을 취소하고 예약을 남긴 채 멈춘다 — 그 뒤로 그 키는 닫힌다(만들기 응답 · 물어 받는 응답)', async (t) => {
  const 다른 = 'org-OTHERBILLING1234567890';
  for (const 어디 of ['만들기', '물어받기']) {
    const z = 자리(t, 두조직());
    const 가짜 = await 서버((r) => {
      if (r.키 === 키B) return r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_ok') };
      if (r.url.endsWith('/cancel')) return { json: { id: 'resp_mm', status: 'cancelled' } };
      if (r.방법 === 'DELETE') return { json: {} };
      if (r.방법 === 'POST') return { 머리: 어디 === '만들기' ? { 'openai-organization': 다른 } : 머리('synk.yuh'), json: { id: 'resp_mm', status: 'queued' } };
      return { 머리: { 'openai-organization': 다른 }, json: { id: 'resp_mm', status: 'in_progress' } };
    });
    try {
      const 알림 = [];
      let 던진 = null;
      await 환경(z, 가짜.바탕, async () => {
        try { await 차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5, 알림: (m) => 알림.push(m) }); } catch (e) { 던진 = e; }
      });
      assert.ok(던진 && 던진.코드 === 1 && /청구 조직이 장부에 적힌 것과 다르다/.test(던진.message) && /바탕 응답을 취소했다/.test(던진.message) && /예약을 남긴다/.test(던진.message), `${어디}: ${던진?.message}`);
      assert.notEqual(던진.보내기전, true);
      assert.deepEqual(가짜.받은.map((x) => `${x.방법} ${x.url.replace(/^\/v1\/responses/, '')}`),
        어디 === '만들기' ? ['POST ', 'POST /resp_mm/cancel', 'DELETE /resp_mm'] : ['POST ', 'GET /resp_mm', 'POST /resp_mm/cancel', 'DELETE /resp_mm'], 어디);
      assert.equal(가짜.받은.some((x) => x.키 === 키B), false, `${어디}: 다음 조직으로 넘어가지 않고 멈춘다`);
      const T = 표(머리값('synk.yuh'));
      assert.deepEqual(모든줄(z).filter((x) => x.키지문 === 지문(키A)).map((x) => [x.단계, x.조직표]), [['조직표', T], ['예약', T], ['조직표', 표(다른)]], `${어디}: 예약은 남고 본 값이 조직표 줄로 적힌다`);
      const s = 합(z);
      assert.equal(s.하루, 줄들(z).find((x) => x.단계 === '예약').어림USD, '예약 어림이 남는다');
      assert.equal(s.표여럿, true);
      const 모두 = [던진.message, ...알림].join('\n');
      for (const 값 of [다른, 'OTHERBILLING', 표(다른), T]) assert.equal(모두.includes(값), false, `${어디}: ${값}이 글에 남았다`);
      // 장부는 필드 몇 개만 꺼내 보지 않고 파일 전체에서 가짜 응답 머리 원문을 찾는다(12-03 GB5) — 장부에는 표(sha256 앞 12자)만 남는다
      const 장부전체 = fs.readFileSync(z.장부, 'utf8');
      for (const 값 of [다른, 'OTHERBILLING', 'org-test']) assert.equal(장부전체.includes(값), false, `${어디}: 장부에 응답 머리 원문 ${값}이 남았다`);
      // 그 뒤로 그 키는 닫힌다 — 다음 부름은 synk.yuh에 보내지 않고 bake1로
      const 앞 = 가짜.받은.length, 알림2 = [];
      const r2 = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수', 알림: (m) => 알림2.push(m) }));
      assert.equal(r2.쓴키, 'bake1');
      assert.equal(가짜.받은.slice(앞).some((x) => x.키 === 키A), false);
      assert.ok(알림2.some((m) => /synk\.yuh — 이 키의 응답이 알려 준 청구 조직이 장부에 둘 이상/.test(m)), 알림2.join('\n'));
    } finally { 가짜.닫기(); }
  }
});

test('넷째 판 부름 도중 설정: 첫 조직의 답을 기다리는 사이 허용 목록에서 빼거나 · 하루 상한을 낮추거나 · 「안씀」에 검수를 넣으면 둘째 조직으로 요청이 나가지 않는다', async (t) => {
  const 경우들 = [
    ['허용 목록에서 뺌', (z) => z.몫쓰기({ 조직: [조직('synk.yuh')], 단가 }), /bake1: 허용 목록의 검수조직에서 빠졌다/],
    ['하루 상한을 낮춤', (z) => z.몫쓰기({ 조직: [조직('synk.yuh'), 조직('bake1', { 하루상한USD: 0.01 })], 단가 }), /bake1: 지난 24시간 .*하루 상한/],
    ['안씀에 검수', (z) => fs.writeFileSync(z.목록, JSON.stringify([{ 이름: 'synk.yuh', 파일: 'synk.yuh.txt' }, { 이름: 'bake1', 파일: 'bake1.txt', 안씀: ['검수'] }])), /bake1: 키 목록의 「안씀」에 검수가 있다/],
  ];
  for (const [이름, 고침, 말] of 경우들) {
    const z = 자리(t, 두조직());
    const 가짜 = await 서버((r) => {
      if (r.방법 === 'DELETE') return { json: {} };
      if (r.키 === 키A && r.방법 === 'POST') return { json: { id: 'resp_mid', status: 'queued' } };
      if (r.키 === 키A) { 고침(z); return { json: 늦은바닥답('resp_mid') }; }
      return { json: 완료('resp_mid2') };
    });
    try {
      await 환경(z, 가짜.바탕, async () => {
        await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5 }), (e) => e.코드 === 3 && 말.test(e.message) && e.보내기전 !== true, 이름);
      });
      assert.equal(가짜.받은.some((x) => x.키 === 키B), false, `${이름}: 둘째 조직에 보내지 않는다`);
      assert.deepEqual(줄들(z).map((x) => `${x.조직}:${x.단계}`), ['synk.yuh:예약', 'synk.yuh:취소', 'synk.yuh:바닥'], 이름);
    } finally { 가짜.닫기(); }
  }
});

test('넷째 판 시작 여유: 남은 시간이 응답 id를 받을 여유(30초와 제한의 20분의 1 가운데 작은 값)보다 적으면 만들기를 보내지 않는다 — 잠금을 기다리다 잃으면 적은 예약을 취소한다', async (t) => {
  assert.equal(검수시작여유(45 * 60_000), 30_000);
  assert.equal(검수시작여유(400), 20);
  // ① 자식 프로세스가 장부 잠금을 쥔 사이 남은 시간이 시작 여유 밑으로 내려간다 — 둘째 조직은 잠금 안에서 예약을 적은 뒤 보내지 않고 취소한다.
  // 멈춘 시계로 잰다(제한 1분, 시작 여유 3초). 다음 조직으로 넘어갈 때 시험이 잠금 파일을 만들고 0.4초 뒤에 그것을 지울 자식을 띄운 다음,
  // 시계를 「남은 시간 = 시작 여유 + 1초」에 멈춘다(넘어가는 자리의 검사를 지나 잠금을 기다리러 들어간다). 그 뒤로 잠금 파일이 없어진 것을
  // 처음 본 때(자식이 놓은 뒤)부터는 「남은 1초」로 읽힌다 — 0보다 크고 시작 여유보다 작은 값이라, 잠금 뒤에 0 이하만 막는 회귀도 여기서 떨어진다
  // (12-03 GB1). 실제로 몇 초가 걸리든 차례가 같다
  const z = 자리(t, 두조직());
  const 잠금 = `${z.장부}.lock`;
  t.after(() => fs.rmSync(잠금, { force: true }));
  const 거절401 = { 상태: 401, json: { error: { code: 'invalid_api_key', message: 'no' } } };
  const 가짜 = await 서버((r) => (r.키 === 키A ? 거절401 : { json: 완료('resp_late') }));
  t.after(가짜.닫기);
  const 시계 = 멈춘시계(t);
  const 제한 = 60_000;
  let 쥠 = null, 놓음 = false;
  const 알림 = (m) => {
    if (쥠 || !/다음 조직\(bake1\)으로/.test(m)) return;
    // 문이 방금 지운 잠금 파일을 백신 · 색인이 잠깐 잡고 있으면 Windows가 새로 만들기를 거절한다(EPERM 등) — 문처럼 몇 번 다시 해 본다
    for (let i = 0; ; i++) {
      try { fs.writeFileSync(잠금, 'test-holder', { flag: 'wx' }); break; }
      catch (e) { if (i >= 200 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10); }
    }
    쥠 = spawn(process.execPath, ['-e', 'setTimeout(() => require("fs").rmSync(process.argv[1], { force: true }), 400)', 잠금], { stdio: 'ignore', windowsHide: true });
    const 쥔때 = 시계.원래();
    시계.따름(() => {
      // 자식이 20초가 지나도 잠금을 놓지 못하면 잠금 기다림이 한계(30초)로 끝나게 멀리 옮긴다(시험이 멈춰 서지 않게)
      if (!놓음 && 시계.원래() - 쥔때 > 20_000) return 제한 + 600_000;
      if (!놓음 && !fs.existsSync(잠금)) 놓음 = true;
      return 놓음 ? 제한 - 1000 : 제한 - 검수시작여유(제한) - 1000;
    });
  };
  try {
    await 환경(z, 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수', 제한ms: 제한, 알림 }),
        (e) => e.코드 === 1 && /시간 초과/.test(e.message) && /bake1에 보내지 않았다/.test(e.message) && e.보내기전 !== true);
    });
  } finally { 시계.풀기(); }
  assert.ok(쥠, '잠금을 쥐는 자식 프로세스를 띄웠다');
  assert.ok(놓음, '자식이 잠금을 놓은 뒤에 남은 시간이 1초(시작 여유 3초보다 적고 0보다 크다)가 됐다');
  assert.equal(가짜.받은.some((x) => x.키 === 키B), false, '둘째 조직에는 만들기를 보내지 않는다');
  assert.deepEqual(줄들(z).map((x) => `${x.조직}:${x.단계}`), ['synk.yuh:예약', 'synk.yuh:취소', 'bake1:예약', 'bake1:취소']);
  // ② 남은 시간이 0보다 커도 여유보다 적으면 다음 조직은 예약부터 하지 않는다(멈춘 시계를 마감 250ms 앞으로 옮긴다 — 제한 10초의 여유는 500ms)
  const z2 = 자리(t, 두조직());
  const 가짜2 = await 서버((r) => (r.키 === 키A ? 거절401 : { json: 완료('resp_late2') }));
  t.after(가짜2.닫기);
  const 시계2 = 멈춘시계(t);
  let 옮김 = false;
  try {
    await 환경(z2, 가짜2.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜2.바탕), { 용도: '검수', 제한ms: 10_000, 알림: (m) => {
        if (옮김 || !/다음 조직\(bake1\)으로/.test(m)) return;
        옮김 = true;
        시계2.맞춤(10_000 - 250);
      } }), (e) => e.코드 === 1 && /시간 초과/.test(e.message) && /다음 조직\(bake1\)으로 보내지 않았다/.test(e.message) && e.보내기전 !== true);
    });
  } finally { 시계2.풀기(); }
  assert.ok(옮김);
  assert.equal(가짜2.받은.some((x) => x.키 === 키B), false);
  assert.deepEqual(줄들(z2).map((x) => `${x.조직}:${x.단계}`), ['synk.yuh:예약', 'synk.yuh:취소']);
});

const 작은사용 = { input_tokens: 74, input_tokens_details: { cached_tokens: 0 }, output_tokens: 16, output_tokens_details: { reasoning_tokens: 16 } };

test('넷째 판 등록 ①: 머리가 실린 응답을 받고 끝나면 배운다 — 예약 → 조직표(머리를 처음 본 자리) → 끝(조직표), 몸은 한 낱말 · 출력 상한 16, 그 뒤 검수가 그 키로 나간다', async (t) => {
  const T = 표(머리값('synk.yuh'));
  for (const 어디 of ['만들기', '물어받기']) {
    const z = 자리(t, { 등록: false });
    const 가짜 = await 서버((r) => {
      if (r.방법 === 'DELETE') return { json: {} };
      if (r.방법 === 'POST' && r.몸?.max_output_tokens !== 16) return { json: 완료('resp_main') };
      if (r.방법 === 'POST') return { ...(어디 === '만들기' ? { 머리: 머리('synk.yuh') } : {}), json: { id: 'resp_reg', status: 'queued' } };
      return { 머리: 머리('synk.yuh'), json: { id: 'resp_reg', status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, usage: 작은사용 } };
    }, z.장부);
    try {
      const 알림 = [];
      const r = await 환경(z, 가짜.바탕, () => 검수키등록('synk.yuh', { 물음간격ms: 5, 알림: (m) => 알림.push(m) }));
      assert.deepEqual(r, { 배웠다: true }, 어디);
      assert.deepEqual(가짜.받은[0].몸, { model: 'gpt-6.2-sol', input: [{ role: 'user', content: [{ type: 'input_text', text: 'ping' }] }], max_output_tokens: 16, background: true, store: true });
      assert.deepEqual(모든줄(z).map((x) => [x.단계, x.조직표 ?? null]), [['예약', null], ['조직표', T], ['끝', T]], 어디);
      assert.equal(모든줄(z)[0].메모, '조직 알아보기');
      // 등록 요청의 허용 한계는 예약 반 센트, 실제 0.001달러다 — 장부에서 둘 다 읽어 본다(12-03 GB4 · GC8)
      const 예약줄 = 모든줄(z).find((x) => x.단계 === '예약'), 끝줄 = 모든줄(z).find((x) => x.단계 === '끝');
      assert.ok(예약줄.어림USD > 0 && 예약줄.어림USD <= 0.005, `예약 어림은 반 센트 안(${예약줄.어림USD})`);
      assert.ok(끝줄.USD > 0 && 끝줄.USD <= 0.001, `정산은 0.001달러 안(${끝줄.USD})`);
      // 장부 파일 전체에 응답 머리 원문이 없다(GB5) — 조직표(sha256 앞 12자)만 남는다
      assert.equal(fs.readFileSync(z.장부, 'utf8').includes(머리값('synk.yuh')), false, `${어디}: 장부에 응답 머리 원문이 남았다`);
      // 만들기 응답에 머리가 있었으면 물어 받기 전에 이미 조직표 줄이 있다(정산을 기다리지 않는다)
      const 물음 = 가짜.받은.find((x) => x.방법 === 'GET');
      assert.deepEqual(물음.장부날줄.map((x) => x.단계), 어디 === '만들기' ? ['예약', '조직표'] : ['예약'], 어디);
      assert.ok(가짜.받은.some((x) => x.방법 === 'DELETE'), '서버 보관분을 지운다');
      assert.equal(알림.join('\n').includes(T), false);
      // 그 뒤 검수는 이 키로 나가고, 새 줄에 조직표가 붙는다
      const r2 = await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
      assert.equal(r2.쓴키, 'synk.yuh');
      assert.deepEqual(줄들(z).slice(-2).map((x) => [x.단계, x.조직표]), [['예약', T], ['끝', T]]);
    } finally { 가짜.닫기(); }
  }
});

test('넷째 판 등록 ②: 200으로 끝났는데 어느 응답에도 머리가 없으면 못 배운다 — 예약 → 끝(조직표 없음), 까닭에 머리가 오지 않았다고 적고 그 키의 검수는 닫힌 채다', async (t) => {
  const z = 자리(t, { 등록: false });
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : r.방법 === 'POST' ? { json: { id: 'resp_nh', status: 'queued' } } : { json: { id: 'resp_nh', status: 'completed', usage: 작은사용 } }));
  t.after(가짜.닫기);
  const r = await 환경(z, 가짜.바탕, () => 검수키등록('synk.yuh', { 물음간격ms: 5 }));
  assert.equal(r.배웠다, false);
  assert.match(r.까닭, /청구 조직 머리\(openai-organization\)가 오지 않았다 — 다시 등록하면 값이 또 나가므로/);
  assert.deepEqual(모든줄(z).map((x) => [x.단계, x.조직표 ?? null]), [['예약', null], ['끝', null]]);
  const 앞 = 가짜.받은.length;
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /청구 조직을 아직 모른다/.test(e.message));
  });
  assert.equal(가짜.받은.length, 앞);
});

test('넷째 판 등록 ③~⑥: 401 · 403 · 크레딧 바닥 · 그 밖의 4xx · 5xx — 장부에 남는 줄과 그 뒤 판단이 설계 검토의 결과표대로다', async (t) => {
  const T = 표(머리값('synk.yuh')), G = 'd'.repeat(16);
  const 거절 = (상태, code) => ({ 상태, json: { error: { code, message: `refused ${code}` } } });
  const 경우들 = [
    ['401 머리 없음', 거절(401, 'invalid_api_key'), false, [['예약', null], ['취소', null]], false],
    // 401은 머리가 와도 쓸 수 있는 키가 아니라 「배웠다」로 끝내지 않고(12-04 GA8) 조직표 줄도 적지 않는다(12-04 재검수 r2 GA1)
    ['401 머리 있음', 거절(401, 'invalid_api_key'), true, [['예약', null], ['취소', null]], false],
    ['403 머리 없음', 거절(403, 'forbidden'), false, [['예약', null], ['취소', null]], false],
    ['바닥 머리 있음', 거절(429, 'credit_balance_exhausted'), true, [['예약', null], ['조직표', T], ['취소', T], ['바닥', T]], true],
    ['바닥 머리 없음', 거절(429, 'credit_balance_exhausted'), false, [['예약', null], ['취소', null], ['바닥', null]], false],
    ['속도 제한(그 밖의 4xx)', 거절(429, 'rate_limit_exceeded'), false, [['예약', null], ['취소', null]], false],
    ['5xx', { 상태: 500, json: { error: { message: 'server' } } }, false, [['예약', null]], false],
  ];
  const 장부들 = {};
  for (const [이름, 답, 실림, 기대, 배움] of 경우들) {
    const z = 자리(t, { 등록: false });
    const 가짜 = await 서버(() => ({ ...답, ...(실림 ? { 머리: 머리('synk.yuh') } : {}) }));
    try {
      const 알림 = [];
      const r = await 환경(z, 가짜.바탕, () => 검수키등록('synk.yuh', { 물음간격ms: 5, 알림: (m) => 알림.push(m) }));
      assert.equal(r.배웠다, 배움, `${이름}: ${r.까닭}`);
      if (!배움) assert.ok(typeof r.까닭 === 'string' && r.까닭.length > 0, 이름);
      // 배웠는데 그 조직의 바닥을 적었으면 그렇다고 돌려준다 — 「이제 쓸 수 있다」로 끝내지 않게(12-03 GC10)
      assert.equal(r.바닥, 이름 === '바닥 머리 있음' ? true : undefined, `${이름}: 바닥`);
      assert.equal(fs.readFileSync(z.장부, 'utf8').includes(머리값('synk.yuh')), false, `${이름}: 장부에 응답 머리 원문이 남았다(GB5)`);
      assert.deepEqual(모든줄(z).map((x) => [x.단계, x.조직표 ?? null]), 기대, 이름);
      assert.equal(가짜.받은.filter((x) => x.방법 === 'POST').length, 1, `${이름}: 한 번만 보내고 다음 조직으로 넘어가지 않는다`);
      assert.equal([r.까닭 ?? '', ...알림].join('\n').includes(T), false, 이름);
      장부들[이름] = 모든줄(z);
    } finally { 가짜.닫기(); }
  }
  // 그 뒤 판단: 같은 조직(T)의 다른 키 G가 본다
  const 다른키 = (줄) => 검수장부합([...줄, { 때: new Date().toISOString(), 조직: 'g', 단계: '조직표', 키지문: G, 조직표: T }], { 이름: 'g', 갱신일: null, 지문: G });
  assert.ok(다른키(장부들['바닥 머리 있음']).바닥까지 > Date.now(), '머리가 있던 바닥은 같은 조직의 다른 키도 닫는다');
  assert.equal(다른키(장부들['바닥 머리 없음']).바닥까지, null, '조직을 모르는 바닥은 그 키만 닫는다');
  assert.ok(검수장부합(장부들['바닥 머리 없음'], { 이름: 'synk.yuh', 갱신일: null, 지문: 지문(키A) }).바닥까지 > Date.now());
  const 남은예약 = 장부들['5xx'][0].어림USD;
  assert.equal(다른키(장부들['5xx']).하루, 남은예약, '5xx로 남은 예약은 조직을 모르는 금액 줄이라 다른 조직의 합에도 든다');
});

test('넷째 판 등록 ⑦: 만들기 뒤 시간 초과 — 만들기 응답에 머리가 있었으면 배운 채로 취소와 지우기를 보내고 예약을 남긴다', async (t) => {
  const z = 자리(t, { 등록: false });
  // 멈춘 시계로 잰다: 제한은 1분이고, 두 번째 물어보기를 서버가 받은 때에 시계를 마감으로 옮긴다
  const 시계 = 멈춘시계(t);
  let 물음 = 0;
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') return { 머리: 머리('synk.yuh'), json: { id: 'resp_to', status: 'queued' } };
    if (r.방법 === 'GET') { if (++물음 === 2) 시계.맞춤(60_000); return { json: { id: 'resp_to', status: 'in_progress' } }; }
    return { json: { id: 'resp_to', status: 'cancelled' } };
  });
  t.after(가짜.닫기);
  const r = await 환경(z, 가짜.바탕, () => 검수키등록('synk.yuh', { 제한ms: 60_000, 물음간격ms: 20 }));
  시계.풀기();
  assert.deepEqual(r, { 배웠다: true });
  assert.equal(물음, 2, '마감이 지난 뒤에는 더 묻지 않는다');
  assert.deepEqual(모든줄(z).map((x) => [x.단계, x.조직표 ?? null]), [['예약', null], ['조직표', 표(머리값('synk.yuh'))]]);
  assert.ok(가짜.받은.some((x) => x.url === '/v1/responses/resp_to/cancel'), '취소를 보냈다');
  assert.ok(가짜.받은.some((x) => x.방법 === 'DELETE' && x.url === '/v1/responses/resp_to'), '지우기를 보냈다');
});

test('넷째 판 등록 입구: 이미 아는 키는 다시 확인이 되고(같으면 줄을 더 적지 않음 · 다르면 닫힘) · 허용 목록에 없는 이름 · 안씀 · 단가 모델이 여럿이면 요청 없이 못 배운다', async (t) => {
  let 지금머리 = 머리('synk.yuh');
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : r.url.endsWith('/cancel') ? { 상태: 400, json: { error: { message: 'already done' } } }
    : { 머리: 지금머리, json: { id: 'resp_re', status: 'incomplete', usage: 작은사용 } }));
  t.after(가짜.닫기);
  const z = 자리(t);
  const 표줄 = () => 모든줄(z).filter((x) => x.단계 === '조직표' && x.키지문 === 지문(키A)).length;
  assert.deepEqual(await 환경(z, 가짜.바탕, () => 검수키등록('synk.yuh')), { 배웠다: true });
  assert.equal(표줄(), 1, '같은 값이면 조직표 줄을 더 적지 않는다');
  지금머리 = { 'openai-organization': 'org-MOVEDBILLING123456' };
  const r = await 환경(z, 가짜.바탕, () => 검수키등록('synk.yuh'));
  assert.equal(r.배웠다, false);
  assert.match(r.까닭, /청구 조직이 장부에 적힌 것과 다르다/);
  assert.equal(r.까닭.includes('MOVEDBILLING') || r.까닭.includes(표('org-MOVEDBILLING123456')), false);
  assert.equal(표줄(), 2);
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /둘 이상/.test(e.message));
  });
  // 요청 없이 못 배우는 경우들
  const 앞 = 가짜.받은.length;
  const z1 = 자리(t);
  const r1 = await 환경(z1, 가짜.바탕, () => 검수키등록('nobody'));
  assert.equal(r1.배웠다, false); assert.match(r1.까닭, /검수조직에 없다/);
  const z2 = 자리(t, { 키들: [{ 이름: 'synk.yuh', 값: 키A, 안씀: ['검수'] }] });
  const r2 = await 환경(z2, 가짜.바탕, () => 검수키등록('synk.yuh'));
  assert.equal(r2.배웠다, false); assert.match(r2.까닭, /「안씀」에 검수가 있다/);
  const z3 = 자리(t, { 등록: false, 몫: { 조직: [조직('synk.yuh')], 단가: { ...단가, 'gpt-6.2-mini': 단가['gpt-6.2-sol'] } } });
  const r3 = await 환경(z3, 가짜.바탕, () => 검수키등록('synk.yuh'));
  assert.equal(r3.배웠다, false); assert.match(r3.까닭, /--모델/);
  assert.equal(가짜.받은.length, 앞, '요청을 보내지 않았다');
  assert.equal(장부글(z3), z3.처음장부);
  assert.deepEqual(await 환경(z3, 가짜.바탕, () => 검수키등록('synk.yuh', { 모델: 'gpt-6.2-mini' })), { 배웠다: true });
  assert.ok(가짜.받은.some((x) => x.방법 === 'POST' && x.몸?.model === 'gpt-6.2-mini'), '준 모델로 보낸다');
});

test('넷째 판 등록 명령: 인자가 틀리면 사용법만 찍고(코드 2) · node tools/lib/오픈AI키.mjs 검수키등록 <이름>은 배웠다를 찍는다 — 조직표 값은 출력에 없다', async (t) => {
  const 실행 = (args, env) => new Promise((resolve) => {
    const c = spawn(process.execPath, [path.join(저장소, 'tools/lib/오픈AI키.mjs'), ...args], { env, windowsHide: true });
    let 출력 = '';
    c.stdout.on('data', (d) => { 출력 += d; });
    c.stderr.on('data', (d) => { 출력 += d; });
    const 시계 = setTimeout(() => c.kill(), 60_000);
    c.on('close', (code) => { clearTimeout(시계); resolve({ code, 출력 }); });
  });
  const z = 자리(t, { 등록: false });
  let 바닥답 = false;
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} }
    : 바닥답 ? { 상태: 429, 머리: 머리('synk.yuh'), json: { error: { code: 'credit_balance_exhausted', message: 'low' } } }
      : { 머리: 머리('synk.yuh'), json: { id: 'resp_cli', status: 'incomplete', usage: 작은사용 } }));
  t.after(가짜.닫기);
  const env = { ...process.env, SYNK_OPENAI_BASE: 가짜.바탕, SYNK_OPENAI_KEYLIST: z.목록, SYNK_OPENAI_REVIEW_BUDGET: z.몫, SYNK_OPENAI_REVIEW_LEDGER: z.장부 };
  delete env.OPENAI_KEY_FILE;
  for (const args of [[], ['검수키등록'], ['다른명령', 'synk.yuh'], ['검수키등록', 'synk.yuh', '--모양', 'x'], ['검수키등록', '--모델', 'x']]) {
    const p = await 실행(args, env);
    assert.equal(p.code, 2, args.join(' '));
    assert.match(p.출력, /쓰는 법: node tools\/lib\/오픈AI키\.mjs 검수키등록 <이름>/);
  }
  assert.equal(가짜.받은.length, 0, '사용법만 찍을 때는 부르지 않는다');
  const p = await 실행(['검수키등록', 'synk.yuh'], env);
  assert.equal(p.code, 0, p.출력);
  assert.match(p.출력, /배웠다 — synk\.yuh/);
  for (const 값 of [머리값('synk.yuh'), 표(머리값('synk.yuh'))]) assert.equal(p.출력.includes(값), false, 값);
  assert.ok(모든줄(z).some((x) => x.단계 === '조직표' && x.조직표 === 표(머리값('synk.yuh'))));
  // 배웠는데 그 조직이 크레딧 바닥이면 「이제 쓸 수 있다」고 하지 않고 이 주기 동안 쓰이지 않는다고 알린다(12-03 GC10)
  바닥답 = true;
  const p2 = await 실행(['검수키등록', 'synk.yuh'], env);
  assert.equal(p2.code, 0, p2.출력);
  assert.match(p2.출력, /배웠다 — synk\.yuh .*API 크레딧이 바닥이라 이 주기 동안 검수에 쓰이지 않는다/);
  assert.doesNotMatch(p2.출력, /이제 GPT 검수가 이 키를 쓸 수 있다/);
  assert.equal(모든줄(z).at(-1).단계, '바닥');
});

/* ── 12-03 GPT 검수(gpt-review-api-20261202-v4) GC1 · GC2 · GC5~GC8과 시험 보강 GB3 ─────────────────── */

test('GC1 주소 판정은 한 시점: 만들기 안에서 바탕 주소 설정이 바뀌어 새 주소가 돌아와도 보내지 않는다 — 두 서버 어디에도 요청이 없고 예약도 없다', async (t) => {
  const 가짜1 = await 서버(() => ({ json: 완료() })), 가짜2 = await 서버(() => ({ json: 완료() }));
  t.after(가짜1.닫기); t.after(가짜2.닫기);
  const z = 자리(t);
  await 환경(z, 가짜1.바탕, async () => {
    // 만들기 콜백이 같은 프로세스의 바탕 주소 설정을 둘째 서버로 바꾸고 그 주소를 돌려준다(환경()이 끝나며 되돌린다)
    const 만들기 = () => { process.env.SYNK_OPENAI_BASE = 가짜2.바탕; return 요청(가짜2.바탕)(); };
    await assert.rejects(차례로부르기(만들기, { 용도: '검수' }), (e) => e instanceof 부르기오류 && e.보내기전 === true && /시작할 때의 바탕 주소/.test(e.message));
  });
  assert.equal(가짜1.받은.length, 0, '처음 서버에도 보내지 않는다');
  assert.equal(가짜2.받은.length, 0, '바뀐 주소로 보내지 않는다');
  assert.equal(장부글(z), z.처음장부, '예약 줄이 없다');
});

test('GC2 다른 조직을 알린 응답이 4xx 크레딧 바닥이면 예약 취소와 함께 바닥 줄을 응답이 알려 준 조직표로 적는다 — 그 조직의 다른 키가 닫힌다', async (t) => {
  const z = 자리(t, 두조직());
  // synk.yuh 키로 보낸 만들기에 bake1의 청구 조직 머리와 크레딧 바닥이 온다
  const 가짜 = await 서버((r) => (r.키 === 키A ? { 상태: 429, 머리: 머리('bake1'), json: { error: { code: 'credit_balance_exhausted', message: 'low' } } } : { json: 완료('resp_c2') }));
  t.after(가짜.닫기);
  let 던진 = null;
  const 알림 = [];
  await 환경(z, 가짜.바탕, async () => {
    try { await 차례로부르기(요청(가짜.바탕), { 용도: '검수', 알림: (m) => 알림.push(m) }); } catch (e) { 던진 = e; }
  });
  assert.ok(던진 && 던진.코드 === 1 && /청구 조직이 장부에 적힌 것과 다르다/.test(던진.message) && /예약은 취소했다/.test(던진.message) && /이 키는 닫혔다/.test(던진.message), 던진?.message);
  const Ts = 표(머리값('synk.yuh')), Tb = 표(머리값('bake1'));
  assert.deepEqual(모든줄(z).filter((x) => x.키지문 === 지문(키A)).map((x) => [x.단계, x.조직표]),
    [['조직표', Ts], ['예약', Ts], ['조직표', Tb], ['취소', Ts], ['바닥', Tb]], '바닥 줄은 이 키가 알던 옛 조직표가 아니라 응답이 알려 준 조직표로 적는다');
  assert.ok(검수장부합(모든줄(z), { 이름: 'bake1', 갱신일: null, 지문: 지문(키B) }).바닥까지 > Date.now(), '응답이 알려 준 조직의 다른 키(bake1)가 닫힌다');
  for (const 값 of [Ts, Tb, 'org-test']) assert.equal([던진.message, ...알림].join('\n').includes(값), false, 값);
  assert.equal(fs.readFileSync(z.장부, 'utf8').includes('org-test'), false, '장부에 응답 머리 원문이 없다');
  // 다음 부름은 synk.yuh(조직표 둘)도 bake1(바닥)도 닫혀 아무 요청도 보내지 않는다
  const 앞 = 가짜.받은.length;
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }),
      (e) => 닫힘(e) && /synk\.yuh: 이 키의 응답이 알려 준 청구 조직이 장부에 둘 이상/.test(e.message) && /bake1: 크레딧 바닥을 본 조직/.test(e.message));
  });
  assert.equal(가짜.받은.length, 앞);
});

test('GC5 같은 청구 조직의 키들은 가장 낮은 상한을 함께 쓴다 — 거절 글에는 그 상한의 별칭만 적고, 조직이 다르면 제 상한으로 보낸다', async (t) => {
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_c5') }));
  t.after(가짜.닫기);
  const 때 = new Date(Date.now() - 3600e3).toISOString();
  // 별칭 a(하루 20)와 b(하루 10). 함께 쓴 값 9.95는 a 키의 예약으로 적는다. b 키의 조직표만 바꿔 가며 본다
  const 판 = (b표) => {
    const z = 자리(t, { 조직들: [조직('a', { 하루상한USD: 20 }), 조직('b', { 하루상한USD: 10 })], 키들: [{ 이름: 'a', 값: 키A }, { 이름: 'b', 값: 키B }], 등록: false });
    fs.writeFileSync(z.장부, [{ 때, 조직: 'a', 단계: '조직표', 키지문: 지문(키A), 조직표: 'T' }, { 때, 조직: 'b', 단계: '조직표', 키지문: 지문(키B), 조직표: b표 },
      { 때, 조직: 'a', 단계: '예약', 예약: 'p', 어림USD: 9.95, 키지문: 지문(키A), 조직표: 'T' }].map((x) => JSON.stringify(x)).join('\n') + '\n');
    return z;
  };
  // 같은 조직표: a로 보내려 해도 b의 하루 상한 10으로 거절된다(b 자신도 제 상한으로 거절)
  const z = 판('T');
  await 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => {
      assert.ok(닫힘(e), e.message);
      assert.match(e.message, /a: 지난 24시간 \$9\.95에 이번 위 어림 \$[\d.]+를 더하면 하루 상한 \$10\(같은 청구 조직에 적힌 b의 상한\)을 넘는다/);
      assert.match(e.message, /b: 지난 24시간 \$9\.95에 이번 위 어림 \$[\d.]+를 더하면 하루 상한 \$10을 넘는다/);
      return true;
    });
  });
  assert.equal(가짜.받은.length, 0, '보내지 않는다');
  // 조직표가 다르면 a는 제 상한(20)으로 판정해 보낸다
  const z2 = 판('U');
  const r = await 환경(z2, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  assert.equal(r.쓴키, 'a');
  assert.deepEqual([...new Set(가짜.받은.map((x) => x.키))], [키A]);
  // b 키의 응답이 두 조직(T와 U)을 알려 b가 닫혀 있어도, T가 그 가운데 있으면 a는 b의 낮은 상한을 함께 쓴다 — 상한을 낮게 잡는 쪽으로만 틀린다
  const z3 = 판('T');
  fs.appendFileSync(z3.장부, JSON.stringify({ 때, 조직: 'b', 단계: '조직표', 키지문: 지문(키B), 조직표: 'U' }) + '\n');
  const 앞3 = 가짜.받은.length;
  await 환경(z3, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => {
      assert.ok(닫힘(e), e.message);
      assert.match(e.message, /a: 지난 24시간 \$9\.95에 이번 위 어림 \$[\d.]+를 더하면 하루 상한 \$10\(같은 청구 조직에 적힌 b의 상한\)을 넘는다/);
      assert.match(e.message, /b: 이 키의 응답이 알려 준 청구 조직이 장부에 둘 이상/);
      return true;
    });
  });
  assert.equal(가짜.받은.length, 앞3, '두 조직을 알린 키와 같은 조직일 수 있는 키도 낮은 상한으로 거절되어 보내지 않는다');
});

test('GC6 조직 머리는 본문을 읽기 전에 본다 — 다른 조직 머리를 보낸 뒤 본문 도중에 끊겨도 조직표 줄이 적히고, 다음 부름은 요청 없이 닫힌다(만들기 · 물어 받기)', async (t) => {
  const 다른 = 'org-CUTBILLING1234567890';
  for (const 어디 of ['만들기', '물어받기']) {
    const z = 자리(t);
    const 가짜 = await 서버((r) => {
      if (r.url.endsWith('/cancel')) return { json: { id: 'resp_cut', status: 'cancelled' } };
      if (r.방법 === 'DELETE') return { json: {} };
      if (r.방법 === 'POST') return 어디 === '만들기' ? { 머리: { 'openai-organization': 다른 }, 끊음: true, json: { id: 'resp_cut', status: 'queued' } } : { 머리: 머리('synk.yuh'), json: { id: 'resp_cut', status: 'queued' } };
      return { 머리: { 'openai-organization': 다른 }, 끊음: true, json: { id: 'resp_cut', status: 'in_progress' } };
    });
    try {
      let 던진 = null;
      const 알림 = [];
      await 환경(z, 가짜.바탕, async () => {
        try { await 차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5, 알림: (m) => 알림.push(m) }); } catch (e) { 던진 = e; }
      });
      assert.ok(던진 && 던진.코드 === 1 && /청구 조직이 장부에 적힌 것과 다르다/.test(던진.message) && /이 키는 닫혔다/.test(던진.message) && /예약을 남긴다/.test(던진.message), `${어디}: ${던진?.message}`);
      assert.notEqual(던진.보내기전, true);
      // 만들기 쪽은 응답 id를 모르니 취소하지 못한다. 물어 받기 쪽은 취소하고 지운다
      assert.deepEqual(가짜.받은.map((x) => `${x.방법} ${x.url.replace(/^\/v1\/responses/, '')}`),
        어디 === '만들기' ? ['POST '] : ['POST ', 'GET /resp_cut', 'POST /resp_cut/cancel', 'DELETE /resp_cut'], 어디);
      const T = 표(머리값('synk.yuh'));
      assert.deepEqual(모든줄(z).filter((x) => x.키지문 === 지문(키A)).map((x) => [x.단계, x.조직표]), [['조직표', T], ['예약', T], ['조직표', 표(다른)]], `${어디}: 예약은 남고 본 값이 조직표 줄로 적힌다`);
      const 장부전체 = fs.readFileSync(z.장부, 'utf8');
      for (const 값 of [다른, 'CUTBILLING', 'org-test']) assert.equal(장부전체.includes(값), false, `${어디}: 장부에 응답 머리 원문 ${값}이 남았다`);
      for (const 값 of [다른, 'CUTBILLING', 표(다른), T]) assert.equal([던진.message, ...알림].join('\n').includes(값), false, `${어디}: ${값}이 글에 남았다`);
      // 다음 부름은 POST 없이 닫힌다
      const 앞 = 가짜.받은.length;
      await 환경(z, 가짜.바탕, async () => {
        await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /둘 이상 적혀 있어 닫는다/.test(e.message), 어디);
      });
      assert.equal(가짜.받은.length, 앞, `${어디}: 다음 부름은 보내지 않는다`);
    } finally { 가짜.닫기(); }
  }
  // 등록도 본문이 끊겨도 머리만으로 배운다(만들기 응답이 머리를 싣고 끊김)
  const zr = 자리(t, { 등록: false });
  const 가짜r = await 서버(() => ({ 머리: 머리('synk.yuh'), 끊음: true, json: { id: 'resp_cutreg', status: 'queued' } }));
  t.after(가짜r.닫기);
  const r = await 환경(zr, 가짜r.바탕, () => 검수키등록('synk.yuh', { 물음간격ms: 5 }));
  assert.deepEqual(r, { 배웠다: true });
  assert.deepEqual(모든줄(zr).map((x) => [x.단계, x.조직표 ?? null]), [['예약', null], ['조직표', 표(머리값('synk.yuh'))]]);
});

test('GC7 다른 조직을 봤는데 장부에 적지 못했으면 「닫혔다」고 하지 않는다 — 아직 닫히지 않았고, 장부를 쓸 수 있게 한 뒤 다시 부르면 같은 자리에서 닫힌다고 알린다', async (t) => {
  const 다른 = 'org-ROBILLING1234567890';
  const z = 자리(t);
  const 되돌림 = () => { try { fs.chmodSync(z.장부, 0o666); } catch { /* 이미 없음 */ } };
  t.after(되돌림);
  // 만들기를 받은 순간 장부 파일을 읽기 전용으로 바꾼다(예약은 이미 적혔다) — 조직표 줄을 적는 자리만 실패한다
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'POST' && r.url === '/v1/responses') { fs.chmodSync(z.장부, 0o444); return { 머리: { 'openai-organization': 다른 }, json: { id: 'resp_ro', status: 'queued' } }; }
    if (r.url.endsWith('/cancel')) return { json: { id: 'resp_ro', status: 'cancelled' } };
    return { json: {} };
  });
  t.after(가짜.닫기);
  let 던진 = null;
  const 알림 = [];
  try {
    await 환경(z, 가짜.바탕, async () => {
      try { await 차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5, 알림: (m) => 알림.push(m) }); } catch (e) { 던진 = e; }
    });
  } finally { 되돌림(); }
  assert.ok(던진 && 던진.코드 === 1, 던진?.message);
  assert.match(던진.message, /청구 조직이 장부에 적힌 것과 다르다 — 그 값을 장부에 적지 못해 이 키는 아직 닫히지 않았다\. 장부를 쓸 수 있게 한 뒤 다시 부르면 같은 자리에서 닫힌다/);
  assert.doesNotMatch(던진.message, /이 키는 닫혔다/);
  assert.ok(알림.some((m) => /청구 조직 표를 장부에 적지 못했다/.test(m)), 알림.join('\n'));
  assert.equal(모든줄(z).filter((x) => x.단계 === '조직표' && x.키지문 === 지문(키A)).length, 1, '새 조직표 줄은 적히지 않았다');
  for (const 값 of [다른, 'ROBILLING', 표(다른)]) assert.equal([던진.message, ...알림].join('\n').includes(값), false, 값);
});

test('GC8 등록 예약은 반 센트 위 — 비싼 단가(입력 5 · 캐시쓰기 5 · 출력 20)면 요청 없이 못 배우고 단가 설정을 보라고 알린다', async (t) => {
  // (평소 단가에서 예약 반 센트 안 · 정산 0.001달러 안은 「넷째 판 등록 ①」이 장부에서 읽어 본다)
  const 가짜 = await 서버(() => ({ 머리: 머리('synk.yuh'), json: { id: 'resp_c8', status: 'incomplete', usage: 작은사용 } }));
  t.after(가짜.닫기);
  const z = 자리(t, { 등록: false, 몫: { 조직: [조직('synk.yuh')], 단가: { 'gpt-6.2-sol': { 입력: 5, 캐시입력: 0.5, 캐시쓰기: 5, 출력: 20 } } } });
  const r = await 환경(z, 가짜.바탕, () => 검수키등록('synk.yuh', { 물음간격ms: 5 }));
  assert.equal(r.배웠다, false);
  assert.match(r.까닭, /등록 요청의 위 어림 \$0\.00\d+가 반 센트\(\$0\.005\)를 넘는다 — 허용 목록에 적은 그 모델의 입력, 캐시쓰기, 출력 단가와 어림보정/);
  assert.equal(가짜.받은.length, 0, '보내지 않는다');
  assert.equal(장부글(z), z.처음장부, '예약도 적지 않는다');
});

test('GB3 같은 청구 조직의 서로 다른 두 키로 여러 프로세스가 동시에 예약해도 합이 상한을 넘지 않는다(프로세스 여섯 — 셋은 a 키, 셋은 b 키)', async (t) => {
  const 가짜0 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_m', null) }));
  const z0 = 자리(t);
  await 환경(z0, 가짜0.바탕, () => 차례로부르기(요청(가짜0.바탕), { 용도: '검수' }));
  가짜0.닫기();
  const 어림 = 줄들(z0)[0].어림USD;
  // 두 키 모두 하루 상한 = 어림 2.5배. 조직표가 같아 합을 함께 쓰므로 여섯이 두 키로 나눠 동시에 불러도 둘만 보낸다.
  // 합을 함께 쓰지 않으면(잠금이나 합이 키별로 좁아지면) 키마다 둘씩 넷이 나간다
  const z = 자리(t, { 조직들: [조직('a', { 하루상한USD: 어림 * 2.5 }), 조직('b', { 하루상한USD: 어림 * 2.5 })], 키들: [{ 이름: 'a', 값: 키A }, { 이름: 'b', 값: 키B }], 등록: false });
  const 때 = new Date(Date.now() - 3600e3).toISOString();
  fs.writeFileSync(z.장부, [['a', 키A], ['b', 키B]].map(([이름, 값]) => JSON.stringify({ 때, 조직: 이름, 단계: '조직표', 키지문: 지문(값), 조직표: 'T' })).join('\n') + '\n');
  // 프로세스마다 한 키만 쓰게 허용 목록을 둘로 나눈다(장부와 키 목록은 같이 쓴다)
  const 전체 = JSON.parse(fs.readFileSync(z.몫, 'utf8'));
  const 몫파일 = Object.fromEntries(['a', 'b'].map((이름) => {
    const 파일 = path.join(z.d, `몫_${이름}.json`);
    fs.writeFileSync(파일, JSON.stringify({ ...전체, 검수조직: 전체.검수조직.filter((o) => o.이름 === 이름) }));
    return [이름, 파일];
  }));
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { 늦게: 600, json: 완료('resp_m', null) }));
  t.after(가짜.닫기);
  // 프로세스가 따로 뜨는 사이가 벌어져 예약 구간(장부를 읽고 예약을 적는 몇 ms)이 겹치지 않을 수 있다 — 그러면 잠금이 키마다 좁아져도
  // 이 시험이 통과한다. 그래서 시험이 장부 잠금을 먼저 쥐고 여섯을 모두 띄워 부르게 한 뒤에 놓는다. 부름은 잠금까지 await 없이 곧바로 가므로
  // 「준비」 표시를 남긴 프로세스는 잠금 앞에서 기다린다. 잠금이 키마다 따로면 쥐고 있는 동안에 예약 줄이 생긴다
  const 잠금 = `${z.장부}.lock`;
  fs.writeFileSync(잠금, 'test-holder', { flag: 'wx' });
  t.after(() => fs.rmSync(잠금, { force: true }));
  const 대본 = path.join(z.d, '부름.mjs');
  fs.writeFileSync(대본, `import fs from 'node:fs';
import { 차례로부르기 } from ${JSON.stringify(pathToFileURL(path.join(저장소, 'tools/lib/오픈AI키.mjs')).href)};
const 바탕 = process.env.SYNK_OPENAI_BASE;
try {
  fs.writeFileSync(process.env.READY_FILE, '1');
  const r = await 차례로부르기(() => ({ 주소: bat(), 몸: ${JSON.stringify(요청('X')().몸)}, json: true }), { 용도: '검수' });
  console.log(JSON.stringify({ ok: true, 쓴키: r.쓴키 }));
} catch (e) { console.log(JSON.stringify({ ok: false, 코드: e.코드, 말: e.message })); }
function bat() { return \`\${바탕}/responses\`; }
`);
  const 준비 = (i) => path.join(z.d, `준비_${i}`);
  const 하나 = (이름, i) => new Promise((resolve) => {
    const env = { ...process.env, SYNK_OPENAI_BASE: 가짜.바탕, SYNK_OPENAI_KEYLIST: z.목록, SYNK_OPENAI_REVIEW_BUDGET: 몫파일[이름], SYNK_OPENAI_REVIEW_LEDGER: z.장부, READY_FILE: 준비(i) };
    delete env.OPENAI_KEY_FILE;
    const c = spawn(process.execPath, [대본], { env, windowsHide: true });
    let 글 = '';
    c.stdout.on('data', (d) => { 글 += d; });
    c.on('close', () => resolve({ 이름, ...JSON.parse(글.trim().split('\n').pop() || '{}') }));
  });
  const 이름들 = ['a', 'b', 'a', 'b', 'a', 'b'];
  const 모두 = Promise.all(이름들.map(하나));
  // 여섯 모두 준비를 남길 때까지(잠금 기다림이 30초에서 끝나므로 20초 안) 기다린 뒤, 1.5초를 더 쥐고 있는 동안 예약도 요청도 없어야 한다
  const 처음때 = Date.now();
  while (!이름들.every((_, i) => fs.existsSync(준비(i)))) {
    assert.ok(Date.now() - 처음때 < 20_000, '여섯 프로세스가 20초 안에 준비하지 못했다');
    await new Promise((r) => setTimeout(r, 50));
  }
  const 쥔끝 = Date.now() + 1500;
  while (Date.now() < 쥔끝) {
    assert.equal(줄들(z).length, 0, '장부 잠금을 남이 쥐고 있는 동안에는 어느 키도 예약하지 않는다(잠금은 키마다가 아니라 장부 하나다)');
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal(가짜.받은.length, 0);
  fs.rmSync(잠금, { force: true, maxRetries: 5, retryDelay: 20 });
  const 결과 = await 모두;
  const 보낸 = 가짜.받은.filter((x) => x.방법 === 'POST');
  assert.equal(보낸.length, 2, JSON.stringify(결과));
  assert.equal(결과.filter((x) => x.ok).length, 2);
  assert.ok(결과.filter((x) => !x.ok).every((x) => x.코드 === 3 && /하루 상한/.test(x.말)), JSON.stringify(결과));
  // 어느 쪽이 이겼든 두 키 모두 적어도 한 번은 거절됐다 — 키마다 셋이라 이긴 둘로는 한쪽을 다 채우지 못한다
  assert.ok(['a', 'b'].every((이름) => 결과.some((x) => x.이름 === 이름 && !x.ok)), JSON.stringify(결과));
  assert.equal(줄들(z).filter((x) => x.단계 === '예약').length, 2);
  for (const [이름, 값] of [['a', 키A], ['b', 키B]]) {
    const s = 합(z, 이름, 값);
    assert.ok(s.하루 <= 어림 * 2.5 + 1e-9, `${이름}: 합 ${s.하루} > 상한 ${어림 * 2.5}`);
  }
  assert.equal(fs.existsSync(`${z.장부}.lock`), false, '잠금을 남기지 않는다');
});

/* ── 12-04 GPT 검수(gpt-review-api-20261204-final) GA1 · GA2 · GA4 · GA5 · GA8 ─────────────────── */

/** 크기 칸만 맞춘 시험 그림(data URL) — JPEG는 APP0 · 큰 APP1(EXIF 자리) 뒤에 SOF0, PNG는 IHDR까지 */
const 시험JPEG = (가로, 세로) => `data:image/jpeg;base64,${Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
  Buffer.from([0xff, 0xe1, 0x75, 0x32]), Buffer.alloc(0x7530, 0x11),
  Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 세로 >> 8, 세로 & 255, 가로 >> 8, 가로 & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]),
  Buffer.alloc(64, 0x22), Buffer.from([0xff, 0xd9]),
]).toString('base64')}`;
const 시험PNG = (가로, 세로) => {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(b, 0);
  b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(가로, 16); b.writeUInt32BE(세로, 20); b[24] = 8; b[25] = 6;
  return `data:image/png;base64,${b.toString('base64')}`;
};

test('GA1 그림 어림은 실제 크기로 잡는다 — 4096×3072 JPEG 넉 장(detail auto)은 장마다 18,432토큰이라 실제(약 58,984토큰)를 덮고, 하루 상한 $10 가까이에서는 보내지 않는다', async (t) => {
  const 어림값 = (입력) => Math.ceil(Number(((입력 * 2.5 + 검수출력상한기본 * 10) / 1e6 * 1.3 * 1e4).toFixed(6))) / 1e4;
  const 큰 = 시험JPEG(4096, 3072);
  const 그림 = (image_url, detail) => ({ type: 'input_image', image_url, ...(detail ? { detail } : {}) });
  const 글 = { type: 'input_text', text: '고해상도 넉 장' };
  const 몸들 = {
    큰넷: { input: [{ role: 'user', content: [글, ...Array.from({ length: 4 }, () => 그림(큰, 'auto'))] }] },
    작은: { input: [{ role: 'user', content: [글, 그림(시험PNG(1, 1), 'high')] }] },
    낮음: { input: [{ role: 'user', content: [글, 그림(큰, 'low')] }] },
  };
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_ga1') }));
  t.after(가짜.닫기);
  const z = 자리(t);
  await 환경(z, 가짜.바탕, async () => {
    for (const 몸 of Object.values(몸들)) await 차례로부르기(요청(가짜.바탕, 몸), { 용도: '검수' });
  });
  // 장부의 예약 = (그림 data URL을 뺀 요청 바이트 + 장마다 그림 토큰 + 머리 1,000)의 어림
  const 바이트 = 가짜.받은.filter((r) => r.방법 === 'POST').map((r) => Buffer.byteLength(JSON.stringify(r.몸), 'utf8')
    - r.몸.input.flatMap((m) => m.content).filter((c) => c.type === 'input_image').reduce((a, c) => a + c.image_url.length, 0));
  const 예약 = 줄들(z).filter((x) => x.단계 === '예약').map((x) => x.어림USD);
  assert.deepEqual(예약, [어림값(바이트[0] + 4 * 18_432 + 1000), 어림값(바이트[1] + 10_000 + 1000), 어림값(바이트[2] + 5000 + 1000)],
    '4096×3072는 장마다 18,432(패치 12,288 × 1.5) · 1×1 high는 최소 10,000 · detail low는 5,000');
  assert.ok(예약[0] >= 어림값(바이트[0] + 58_984 + 1000), '넉 장의 예약이 실제 그림 토큰(58,984)보다 작지 않다');
  // 하루 상한 $10에서 남은 몫이 옛 어림(장당 5,000)으로는 들어가고 새 어림으로는 넘치는 자리 — 보내지 않는다
  const 옛어림 = 어림값(바이트[0] + 4 * 5000 + 1000);
  const z2 = 자리(t);
  fs.appendFileSync(z2.장부, JSON.stringify({ 때: new Date(Date.now() - 3600e3).toISOString(), 조직: 'synk.yuh', 단계: '예약', 예약: 'ga1-앞', 어림USD: Number((10 - (옛어림 + 예약[0]) / 2).toFixed(4)), 키지문: 지문(키A), 조직표: 표(머리값('synk.yuh')) }) + '\n');
  const 앞 = 가짜.받은.length;
  await 환경(z2, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕, 몸들.큰넷), { 용도: '검수' }), (e) => 닫힘(e) && /하루 상한 \$10/.test(e.message));
  });
  assert.equal(가짜.받은.length, 앞, '하루 상한을 넘길 수 있는 넉 장은 보내지 않는다');
});

test('GA2 조직 머리는 본문을 기다리지 않고 곧바로 장부에 적는다 — 다른 조직 머리 뒤 본문이 느린 동안 들어온 둘째 부름은 POST 없이 닫힌다(만들기 · 물어 받기)', async (t) => {
  const 다른 = 'org-SLOWBILLING1234567890';
  for (const 어디 of ['만들기', '물어받기']) {
    const z = 자리(t);
    let 본문보냄 = false;
    const 느린답 = (json) => ({ 머리: { 'openai-organization': 다른 }, 본문늦게: 1500, 본문보냄: () => { 본문보냄 = true; }, json });
    const 가짜 = await 서버((r) => {
      if (r.url.endsWith('/cancel')) return { json: { id: 'resp_slow', status: 'cancelled' } };
      if (r.방법 === 'DELETE') return { json: {} };
      if (r.방법 === 'POST') return 어디 === '만들기' ? 느린답({ id: 'resp_slow', status: 'queued' }) : { 머리: 머리('synk.yuh'), json: { id: 'resp_slow', status: 'queued' } };
      return 느린답({ id: 'resp_slow', status: 'in_progress' });
    });
    try {
      const Tb = 표(다른);
      const 만들기수 = () => 가짜.받은.filter((x) => x.방법 === 'POST' && x.url === '/v1/responses').length;
      await 환경(z, 가짜.바탕, async () => {
        const 첫 = 차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5 }).then(() => null, (e) => e);
        // 본문이 오기 전에 장부에 새 조직표 줄이 생겨야 한다
        const 처음때 = Date.now();
        while (!모든줄(z).some((x) => x.단계 === '조직표' && x.조직표 === Tb)) {
          assert.ok(Date.now() - 처음때 < 1200 && !본문보냄, `${어디}: 본문을 받기 전에 새 조직표 줄이 장부에 적히지 않았다`);
          await new Promise((r) => setTimeout(r, 10));
        }
        const 앞 = 만들기수();
        await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /둘 이상 적혀 있어 닫는다/.test(e.message), 어디);
        assert.equal(본문보냄, false, `${어디}: 둘째 부름은 첫 부름의 본문이 오기 전에 닫혔다`);
        assert.equal(만들기수(), 앞, `${어디}: 둘째 POST는 서버에 닿지 않는다`);
        const e1 = await 첫;
        assert.ok(e1 && e1.코드 === 1 && /청구 조직이 장부에 적힌 것과 다르다/.test(e1.message) && /이 키는 닫혔다/.test(e1.message), `${어디}: ${e1?.message}`);
      });
      assert.equal(모든줄(z).filter((x) => x.단계 === '조직표' && x.조직표 === Tb).length, 1, `${어디}: 새 조직표 줄은 한 번만 적는다`);
      assert.equal(만들기수(), 1, 어디);
    } finally { 가짜.닫기(); }
  }
});

test('GA4 다른 조직 머리가 붙은 200 응답이 크레딧 바닥(failed · insufficient_quota)으로 끝났으면 그 조직표로 바닥 줄을 적는다 — 그 조직의 다른 키가 닫힌다(만들기 · 물어 받기)', async (t) => {
  for (const 어디 of ['만들기', '물어받기']) {
    const z = 자리(t, 두조직());
    const 가짜 = await 서버((r) => {
      if (r.키 !== 키A) return { json: 완료('resp_other') };
      if (r.url.endsWith('/cancel')) return { json: { id: 'resp_g4', status: 'cancelled' } };
      if (r.방법 === 'DELETE') return { json: {} };
      if (r.방법 === 'POST') return 어디 === '만들기' ? { 머리: 머리('bake1'), json: 늦은바닥답('resp_g4') } : { 머리: 머리('synk.yuh'), json: { id: 'resp_g4', status: 'queued' } };
      return { 머리: 머리('bake1'), json: 늦은바닥답('resp_g4') };
    });
    try {
      let 던진 = null;
      const 알림 = [];
      await 환경(z, 가짜.바탕, async () => {
        try { await 차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5, 알림: (m) => 알림.push(m) }); } catch (e) { 던진 = e; }
      });
      assert.ok(던진 && 던진.코드 === 1 && /청구 조직이 장부에 적힌 것과 다르다/.test(던진.message) && /크레딧 바닥도 적었다/.test(던진.message), `${어디}: ${던진?.message}`);
      const Ts = 표(머리값('synk.yuh')), Tb = 표(머리값('bake1'));
      assert.deepEqual(모든줄(z).filter((x) => x.키지문 === 지문(키A)).map((x) => [x.단계, x.조직표]),
        [['조직표', Ts], ['예약', Ts], ['조직표', Tb], ['취소', Ts], ['바닥', Tb]], `${어디}: 바닥 줄은 응답이 알려 준 조직표로 적는다`);
      assert.ok(검수장부합(모든줄(z), { 이름: 'bake1', 갱신일: null, 지문: 지문(키B) }).바닥까지 > Date.now(), `${어디}: bake1 키가 닫힌다`);
      assert.ok(가짜.받은.some((x) => x.방법 === 'DELETE' && x.url === '/v1/responses/resp_g4'), `${어디}: 서버 보관분을 지운다`);
      assert.equal(가짜.받은.some((x) => x.키 === 키B), false, `${어디}: 다음 조직으로 넘어가지 않는다`);
      for (const 값 of [Ts, Tb, 'org-test']) assert.equal([던진.message, ...알림].join('\n').includes(값), false, 값);
      const 앞 = 가짜.받은.length;
      await 환경(z, 가짜.바탕, async () => {
        await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /bake1: 크레딧 바닥을 본 조직/.test(e.message), 어디);
      });
      assert.equal(가짜.받은.length, 앞, `${어디}: 다음 부름은 보내지 않는다`);
    } finally { 가짜.닫기(); }
  }
});

test('GA5 같은 청구 조직 별칭들의 갱신일이 다르면 닫는다 — 11월 20일 바닥이면 12월 4일에는 갱신일 1일인 키로도 보내지 않는다', async (t) => {
  const 원래 = Date.now;
  t.after(() => { Date.now = 원래; });
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_ga5') }));
  t.after(가짜.닫기);
  const 판 = (b표) => {
    const z = 자리(t, { 조직들: [조직('a', { 갱신일: 15, 결제수단없음확인: '2026-12-01' }), 조직('b', { 갱신일: 1, 결제수단없음확인: '2026-12-01' })],
      키들: [{ 이름: 'a', 값: 키A }, { 이름: 'b', 값: 키B }], 등록: false });
    const 때 = '2026-11-01T00:00:00Z';
    fs.writeFileSync(z.장부, [{ 때, 조직: 'a', 단계: '조직표', 키지문: 지문(키A), 조직표: 'T' }, { 때, 조직: 'b', 단계: '조직표', 키지문: 지문(키B), 조직표: b표 },
      { 때: '2026-11-20T03:00:00Z', 조직: 'a', 단계: '바닥', 키지문: 지문(키A), 조직표: 'T' }].map((x) => JSON.stringify(x)).join('\n') + '\n');
    return z;
  };
  // 12월 4일: a(15일)는 물론 b(1일)도 닫힌다 — 갱신일이 어긋난 설정이라 바닥 셈 전에 닫힌다(r3 GA5)
  Date.now = () => Date.parse('2026-12-04T03:00:00Z');
  await 환경(판('T'), 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /a: 같은 청구 조직에 서로 다른 갱신일/.test(e.message) && /b: 같은 청구 조직에 서로 다른 갱신일/.test(e.message));
  });
  assert.equal(가짜.받은.length, 0, '갱신일이 이른 별칭으로 보내지 않는다');
  // 청구 조직이 다르면 b는 a의 바닥과 상관없이 열린다
  const r1 = await 환경(판('U'), 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  assert.equal(r1.쓴키, 'b');
  // 12월 16일 · 31일이 지난 12월 22일에도 갱신일을 맞추기 전에는 닫혀 있다(r3 GA5 — 아래 r3-GA5 시험이 자세히 본다)
  for (const 날 of ['2026-12-16T03:00:00Z', '2026-12-22T03:00:00Z']) {
    Date.now = () => Date.parse(날);
    await 환경(판('T'), 가짜.바탕, async () => {
      await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /서로 다른 갱신일이 적혀 있어 닫는다/.test(e.message), 날);
    });
  }
  assert.equal(가짜.받은.filter((x) => x.방법 === 'POST').length, 1, '청구 조직이 다른 b 한 번만 보냈다');
});

test('GA8 등록 요청이 401 키 거절이면 조직 머리를 받았어도 「쓸 수 있다」로 끝내지 않는다 — 거절을 돌려주고 명령은 0이 아닌 코드로 끝난다', async (t) => {
  const 가짜 = await 서버(() => ({ 상태: 401, 머리: 머리('synk.yuh'), json: { error: { code: 'invalid_api_key', message: 'Incorrect API key provided: sk-test-****cdef' } } }));
  t.after(가짜.닫기);
  const z = 자리(t, { 등록: false });
  const r = await 환경(z, 가짜.바탕, () => 검수키등록('synk.yuh', { 물음간격ms: 5 }));
  assert.equal(r.배웠다, false);
  assert.equal(r.거절, true);
  assert.match(r.까닭, /키가 거절됐다\(401 invalid_api_key\) — 이 키로는 GPT 검수를 쓸 수 없다/);
  assert.equal(r.까닭.includes(표(머리값('synk.yuh'))) || r.까닭.includes('org-test'), false);
  // 명령도 성공으로 끝내지 않는다
  const z2 = 자리(t, { 등록: false });
  const env = { ...process.env, SYNK_OPENAI_BASE: 가짜.바탕, SYNK_OPENAI_KEYLIST: z2.목록, SYNK_OPENAI_REVIEW_BUDGET: z2.몫, SYNK_OPENAI_REVIEW_LEDGER: z2.장부 };
  delete env.OPENAI_KEY_FILE;
  const p = await new Promise((resolve) => {
    const c = spawn(process.execPath, [path.join(저장소, 'tools/lib/오픈AI키.mjs'), '검수키등록', 'synk.yuh'], { env, windowsHide: true });
    let 출력 = '';
    c.stdout.on('data', (d) => { 출력 += d; });
    c.stderr.on('data', (d) => { 출력 += d; });
    const 시계 = setTimeout(() => c.kill(), 60_000);
    c.on('close', (code) => { clearTimeout(시계); resolve({ code, 출력 }); });
  });
  assert.notEqual(p.code, 0, p.출력);
  assert.match(p.출력, /못 배웠다 — 키가 거절됐다/);
  assert.doesNotMatch(p.출력, /이제 GPT 검수가 이 키를 쓸 수 있다/);
});

/* ── 12-04 GPT 재검수(gpt-review-api-20261204-final-r2) GA1 · GA3/GA6 · GA4 · GA5 · GA7 ─────────────────── */

test('r2-GA1 등록 요청이 조직 머리가 붙은 401로 거절되면 본문이 늦는 동안에도 조직표를 적지 않는다 — 그 사이 들어온 일반 검수는 등록 전이라 POST 없이 닫힌다', async (t) => {
  for (const 상태 of [401, 403]) {
    const z = 자리(t, { 등록: false });
    let 본문보냄 = false;
    const 가짜 = await 서버(() => ({ 상태, 머리: 머리('synk.yuh'), 본문늦게: 1200, 본문보냄: () => { 본문보냄 = true; },
      json: { error: { code: 상태 === 401 ? 'invalid_api_key' : 'forbidden', message: 'refused' } } }));
    try {
      const POST수 = () => 가짜.받은.filter((x) => x.방법 === 'POST').length;
      await 환경(z, 가짜.바탕, async () => {
        const 등록됨 = 검수키등록('synk.yuh', { 물음간격ms: 5 });
        const 처음때 = Date.now();
        while (POST수() < 1) { assert.ok(Date.now() - 처음때 < 1000, '등록 요청이 서버에 닿지 않았다'); await new Promise((r) => setTimeout(r, 10)); }
        await new Promise((r) => setTimeout(r, 300));   // 머리는 이미 받았고 본문은 아직이다
        assert.equal(본문보냄, false, `${상태}: 본문이 오기 전에 일반 검수를 보낸다`);
        assert.equal(모든줄(z).some((x) => x.단계 === '조직표'), false, `${상태}: 본문 전에 조직표 줄이 적혔다`);
        await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /청구 조직을 아직 모른다/.test(e.message), String(상태));
        const r = await 등록됨;
        assert.equal(r.배웠다, false, String(상태));
        assert.equal(r.거절, true, String(상태));
      });
      assert.equal(POST수(), 1, `${상태}: 등록 POST 한 건만 나간다`);
      assert.deepEqual(모든줄(z).map((x) => [x.단계, x.조직표 ?? null]), [['예약', null], ['취소', null]], `${상태}: 본문을 받은 뒤에도 조직표를 적지 않는다`);
    } finally { 가짜.닫기(); }
  }
});

test('r2-GA3/GA6 A로 등록된 키에 B 머리와 usage가 붙은 200 failed · insufficient_quota가 오면 정산 끝 줄과 바닥 줄 모두 B 조직표로 적는다(만들기 · 물어 받기)', async (t) => {
  for (const 어디 of ['만들기', '물어받기']) {
    const z = 자리(t, 두조직());
    const 바닥답 = 늦은바닥답('resp_r2g3', { usage: 사용 });
    const 가짜 = await 서버((r) => {
      if (r.키 !== 키A) return { json: 완료('resp_other') };
      if (r.url.endsWith('/cancel')) return { json: { id: 'resp_r2g3', status: 'cancelled' } };
      if (r.방법 === 'DELETE') return { json: {} };
      if (r.방법 === 'POST') return 어디 === '만들기' ? { 머리: 머리('bake1'), json: 바닥답 } : { 머리: 머리('synk.yuh'), json: { id: 'resp_r2g3', status: 'queued' } };
      return { 머리: 머리('bake1'), json: 바닥답 };
    });
    try {
      let 던진 = null;
      await 환경(z, 가짜.바탕, async () => {
        try { await 차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5 }); } catch (e) { 던진 = e; }
      });
      assert.ok(던진 && /크레딧 바닥도 적었다/.test(던진.message), `${어디}: ${던진?.message}`);
      const Ts = 표(머리값('synk.yuh')), Tb = 표(머리값('bake1'));
      assert.deepEqual(모든줄(z).filter((x) => x.키지문 === 지문(키A)).map((x) => [x.단계, x.조직표]),
        [['조직표', Ts], ['예약', Ts], ['조직표', Tb], ['끝', Tb], ['바닥', Tb]], `${어디}: 끝 줄도 응답이 알려 준 조직표(B)다`);
      const 끝 = 모든줄(z).find((x) => x.단계 === '끝');
      assert.equal(끝.USD, 값(사용), `${어디}: 실제 토큰 값으로 정산한다`);
      assert.equal(끝.상태, 'failed');
    } finally { 가짜.닫기(); }
  }
});

test('r2-GA4 다른 조직 머리의 200 failed · insufficient_quota에서 장부가 읽기 전용이라 적지 못하면 「바닥을 적었다」고 거짓 안내하지 않는다', async (t) => {
  const z = 자리(t, 두조직());
  const 가짜 = await 서버((r) => {
    if (r.url.endsWith('/cancel')) return { json: { id: 'resp_r2g4', status: 'cancelled' } };
    if (r.방법 === 'DELETE') return { json: {} };
    // 예약을 적은 뒤 장부를 읽기 전용으로 바꾼다 — 그 뒤의 적기()는 모두 실패한다
    if (r.방법 === 'POST') fs.chmodSync(z.장부, 0o444);
    return { 머리: 머리('bake1'), json: 늦은바닥답('resp_r2g4', { usage: 사용 }) };
  });
  t.after(() => { try { fs.chmodSync(z.장부, 0o666); } catch { /* 이미 지워짐 */ } });
  try {
    let 던진 = null;
    const 알림 = [];
    await 환경(z, 가짜.바탕, async () => {
      try { await 차례로부르기(요청(가짜.바탕), { 용도: '검수', 물음간격ms: 5, 알림: (m) => 알림.push(m) }); } catch (e) { 던진 = e; }
    });
    fs.chmodSync(z.장부, 0o666);
    assert.ok(던진 && 던진.코드 === 1, 던진?.message);
    assert.doesNotMatch(던진.message, /적었다/, '오류 글이 「적었다」고 하지 않는다');
    assert.match(던진.message, /장부에 적지 못해 응답이 알려 준 조직은 아직 닫히지 않았다/);
    assert.match(던진.message, /이 키는 아직 닫히지 않았다/);
    assert.equal(알림.some((m) => /크레딧이 바닥났다 — 그 조직의 키는 이 주기 동안 검수에 쓰지 않는다/.test(m)), false, '닫았다는 알림을 내지 않는다');
    assert.ok(알림.some((m) => /장부에 적지 못해 그 조직은 아직 닫히지 않았다/.test(m)), 알림.join('\n'));
    assert.deepEqual(모든줄(z).filter((x) => x.키지문 === 지문(키A)).map((x) => x.단계), ['조직표', '예약'], '읽기 전용 뒤로는 아무 줄도 늘지 않았다');
  } finally { 가짜.닫기(); }
});

test('r2-GA5 512×512 PNG(high)와 크기를 읽지 못한 그림은 장마다 적어도 10,000토큰으로 예약한다 — GPT-4o mini의 8,500토큰보다 크다', async (t) => {
  const 어림값 = (입력) => Math.ceil(Number(((입력 * 2.5 + 검수출력상한기본 * 10) / 1e6 * 1.3 * 1e4).toFixed(6))) / 1e4;
  const 그림 = (image_url, detail) => ({ type: 'input_image', image_url, ...(detail ? { detail } : {}) });
  const 글 = { type: 'input_text', text: '그림 최소 어림' };
  const 모름 = `data:image/png;base64,${'A'.repeat(4000)}`;
  const 몸들 = [
    { input: [{ role: 'user', content: [글, 그림(시험PNG(512, 512), 'high')] }] },
    { input: [{ role: 'user', content: [글, 그림(모름, 'high')] }] },
    { input: [{ role: 'user', content: [글, 그림(모름)] }] },
    { input: [{ role: 'user', content: [글, 그림(모름, 'low')] }] },
  ];
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_r2g5') }));
  t.after(가짜.닫기);
  const z = 자리(t);
  await 환경(z, 가짜.바탕, async () => { for (const 몸 of 몸들) await 차례로부르기(요청(가짜.바탕, 몸), { 용도: '검수' }); });
  const 바이트 = 가짜.받은.filter((r) => r.방법 === 'POST').map((r) => Buffer.byteLength(JSON.stringify(r.몸), 'utf8')
    - r.몸.input.flatMap((m) => m.content).filter((c) => c.type === 'input_image').reduce((a, c) => a + c.image_url.length, 0));
  const 예약 = 줄들(z).filter((x) => x.단계 === '예약').map((x) => x.어림USD);
  assert.deepEqual(예약, [어림값(바이트[0] + 10_000 + 1000), 어림값(바이트[1] + 10_000 + 1000), 어림값(바이트[2] + 10_000 + 1000), 어림값(바이트[3] + 5000 + 1000)],
    '512×512 high · 크기 모름(high · detail 없음)은 10,000, low는 5,000');
  for (const i of [0, 1, 2]) assert.ok(예약[i] > 어림값(바이트[i] + 8500 + 1000), `${i}: GPT-4o mini 8,500토큰보다 크게 잡는다`);
});

test('r2-GA7 같은 청구 조직 별칭의 갱신일이 모두 비었으면 31일 잠그고, 모두 같을 때만 그 갱신일에 풀린다(충돌은 r3-GA5)', async (t) => {
  const 원래 = Date.now;
  t.after(() => { Date.now = 원래; });
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_r2g7') }));
  t.after(가짜.닫기);
  const 판 = (갱a, 갱b) => {
    const z = 자리(t, { 조직들: [조직('a', { 갱신일: 갱a, 결제수단없음확인: '2026-12-01' }), 조직('b', { 갱신일: 갱b, 결제수단없음확인: '2026-12-01' })],
      키들: [{ 이름: 'a', 값: 키A }, { 이름: 'b', 값: 키B }], 등록: false });
    const 때 = '2026-11-01T00:00:00Z';
    fs.writeFileSync(z.장부, [{ 때, 조직: 'a', 단계: '조직표', 키지문: 지문(키A), 조직표: 'T' }, { 때, 조직: 'b', 단계: '조직표', 키지문: 지문(키B), 조직표: 'T' },
      { 때: '2026-11-20T03:00:00Z', 조직: 'a', 단계: '바닥', 키지문: 지문(키A), 조직표: 'T' }].map((x) => JSON.stringify(x)).join('\n') + '\n');
    return z;
  };
  const 닫힘판 = async (z, 날) => 환경(z, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && new RegExp(`a: 크레딧 바닥을 본 조직이라 ${날}까지`).test(e.message) && new RegExp(`b: 크레딧 바닥을 본 조직이라 ${날}까지`).test(e.message));
  });
  // 12월 16일: 두 별칭 모두 갱신일이 비었으면 바닥에서 31일(12월 21일)까지 닫힌다
  Date.now = () => Date.parse('2026-12-16T03:00:00Z');
  await 닫힘판(판(undefined, undefined), '2026-12-21');
  assert.equal(가짜.받은.length, 0, '빈 갱신일로는 12월 16일에 보내지 않는다');
  // 두 별칭이 모두 15일이면 12월 15일 갱신 뒤라 풀린다
  const r1 = await 환경(판(15, 15), 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  assert.equal(r1.쓴키, 'a');
  // 12월 22일: 모두 빈 갱신일도 바닥에서 31일이 지나 풀린다
  Date.now = () => Date.parse('2026-12-22T03:00:00Z');
  const r2 = await 환경(판(undefined, undefined), 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  assert.equal(r2.쓴키, 'a');
});

/* ── 12-04 GPT 재검수(gpt-review-api-20261204-final-r3) GA1 · GA2 · GA3 · GA5 ─────────────────── */

test('r3-GA1 detail low는 앞 판처럼 장마다 5,000토큰으로 예약한다 — 2048×2048 JPEG 여덟 장(low)은 하루 $9.91을 쓴 뒤에는 보내지 않는다', async (t) => {
  const 출력 = 100;
  const 어림값 = (입력) => Math.ceil(Number(((입력 * 2.5 + 출력 * 10) / 1e6 * 1.3 * 1e4).toFixed(6))) / 1e4;
  const 사진 = 시험JPEG(2048, 2048);
  const 몸 = { max_output_tokens: 출력, input: [{ role: 'user', content: [{ type: 'input_text', text: '낮은 해상도 여덟 장' },
    ...Array.from({ length: 8 }, () => ({ type: 'input_image', image_url: 사진, detail: 'low' }))] }] };
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_r3g1') }));
  t.after(가짜.닫기);
  // 빈 장부에서는 보내고, 예약은 장마다 5,000토큰이다
  const z = 자리(t);
  await 환경(z, 가짜.바탕, () => 차례로부르기(요청(가짜.바탕, 몸), { 용도: '검수' }));
  const 보낸 = 가짜.받은.find((r) => r.방법 === 'POST');
  const 바이트 = Buffer.byteLength(JSON.stringify(보낸.몸), 'utf8') - 8 * 사진.length;
  const 예약 = 줄들(z).find((x) => x.단계 === '예약').어림USD;
  assert.equal(예약, 어림값(바이트 + 8 * 5000 + 1000), 'low 여덟 장은 40,000토큰으로 잡는다');
  // 하루 $9.91을 쓴 자리: 장당 3,000이면 넣었을 몫이지만 5,000으로는 하루 상한 $10을 넘는다 — 보내지 않는다
  assert.ok(9.91 + 어림값(바이트 + 8 * 3000 + 1000) <= 10, '장당 3,000 어림이었다면 보냈을 자리다');
  assert.ok(9.91 + 예약 > 10);
  const z2 = 자리(t);
  fs.appendFileSync(z2.장부, JSON.stringify({ 때: new Date(Date.now() - 3600e3).toISOString(), 조직: 'synk.yuh', 단계: '예약', 예약: 'r3g1-앞', 어림USD: 9.91, 키지문: 지문(키A), 조직표: 표(머리값('synk.yuh')) }) + '\n');
  const 앞 = 가짜.받은.length;
  await 환경(z2, 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕, 몸), { 용도: '검수' }), (e) => 닫힘(e) && /하루 상한 \$10/.test(e.message));
  });
  assert.equal(가짜.받은.length, 앞, '$9.91 뒤의 low 여덟 장은 보내지 않는다');
});

test('r3-GA2 A로 등록된 키를 다시 등록할 때 B 머리가 붙은 403이 오면 B 조직표를 적어 키를 닫는다 — 다음 일반 검수는 POST 없이 닫힌다', async (t) => {
  const z = 자리(t);
  const 가짜 = await 서버(() => ({ 상태: 403, 머리: 머리('bake1'), json: { error: { code: 'forbidden', message: 'refused' } } }));
  t.after(가짜.닫기);
  const Ts = 표(머리값('synk.yuh')), Tb = 표(머리값('bake1'));
  await 환경(z, 가짜.바탕, async () => {
    const r = await 검수키등록('synk.yuh', { 물음간격ms: 5 });
    assert.equal(r.배웠다, false);
    const 표들 = 모든줄(z).filter((x) => x.단계 === '조직표' && x.키지문 === 지문(키A)).map((x) => x.조직표);
    assert.deepEqual(표들, [Ts, Tb], '이미 있던 A에 더해 응답이 알려 준 B 조직표를 적는다');
    const 앞 = 가짜.받은.length;
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /청구 조직이 장부에 둘 이상/.test(e.message));
    assert.equal(가짜.받은.length, 앞, '닫힌 키로 POST를 보내지 않는다');
  });
  assert.equal(가짜.받은.filter((x) => x.방법 === 'POST').length, 1, '재등록 POST 한 건만 나갔다');
});

test('r3-GA3 미등록 키 등록의 POST가 머리 없는 200 queued이고 첫 GET이 조직 머리가 붙은 403에 본문이 늦으면, 그 사이 일반 검수는 POST 없이 닫히고 끝난 뒤에도 조직표를 적지 않는다', async (t) => {
  const z = 자리(t, { 등록: false });
  let 본문보냄 = false, 물음 = 0;
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'DELETE') return { json: {} };
    if (r.url.endsWith('/cancel')) return { json: { id: 'resp_r3g3', status: 'cancelled' } };
    if (r.방법 === 'POST') return { json: { id: 'resp_r3g3', status: 'queued' } };
    const 거절 = { 상태: 403, 머리: 머리('synk.yuh'), json: { error: { code: 'forbidden', message: 'refused' } } };
    return ++물음 === 1 ? { ...거절, 본문늦게: 1200, 본문보냄: () => { 본문보냄 = true; } } : 거절;
  });
  t.after(가짜.닫기);
  const 만들기수 = () => 가짜.받은.filter((x) => x.방법 === 'POST' && x.url === '/v1/responses').length;
  await 환경(z, 가짜.바탕, async () => {
    const 등록됨 = 검수키등록('synk.yuh', { 물음간격ms: 5 });
    const 처음때 = Date.now();
    while (!가짜.받은.some((x) => x.방법 === 'GET')) { assert.ok(Date.now() - 처음때 < 1000, '첫 GET이 서버에 닿지 않았다'); await new Promise((r) => setTimeout(r, 10)); }
    await new Promise((r) => setTimeout(r, 300));   // GET의 머리는 받았고 본문은 아직이다
    assert.equal(본문보냄, false, '본문이 오기 전에 일반 검수를 보낸다');
    assert.equal(모든줄(z).some((x) => x.단계 === '조직표'), false, 'GET 본문 전에 조직표 줄이 적혔다');
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /청구 조직을 아직 모른다/.test(e.message));
    assert.equal(만들기수(), 1, '지연 중 일반 검수가 POST를 보내지 않았다');
    const r = await 등록됨;
    assert.equal(r.배웠다, false);
  });
  assert.equal(만들기수(), 1, '등록 POST 한 건만 나간다');
  assert.equal(모든줄(z).some((x) => x.단계 === '조직표'), false, '끝난 뒤에도 조직표 줄이 없다');
});

test('r3-GA5 같은 청구 조직 별칭의 갱신일이 서로 다르거나 한쪽만 적혀 있으면 31일이 지나도 닫고, 하나로 맞추면 열린다', async (t) => {
  const 원래 = Date.now;
  t.after(() => { Date.now = 원래; });
  const 가짜 = await 서버((r) => (r.방법 === 'DELETE' ? { json: {} } : { json: 완료('resp_r3g5') }));
  t.after(가짜.닫기);
  const 판 = (갱a, 갱b) => {
    const z = 자리(t, { 조직들: [조직('a', { 갱신일: 갱a, 결제수단없음확인: '2026-12-01' }), 조직('b', { 갱신일: 갱b, 결제수단없음확인: '2026-12-01' })],
      키들: [{ 이름: 'a', 값: 키A }, { 이름: 'b', 값: 키B }], 등록: false });
    const 때 = '2026-11-01T00:00:00Z';
    fs.writeFileSync(z.장부, [{ 때, 조직: 'a', 단계: '조직표', 키지문: 지문(키A), 조직표: 'T' }, { 때, 조직: 'b', 단계: '조직표', 키지문: 지문(키B), 조직표: 'T' },
      { 때: '2026-11-20T03:00:00Z', 조직: 'a', 단계: '바닥', 키지문: 지문(키A), 조직표: 'T' }].map((x) => JSON.stringify(x)).join('\n') + '\n');
    return z;
  };
  const 충돌닫힘 = (e) => 닫힘(e) && ['a', 'b'].every((n) => e.message.includes(`${n}: 같은 청구 조직에 서로 다른 갱신일이 적혀 있어 닫는다 — 허용 목록의 갱신일을 하나로 맞춘다`));
  for (const 날 of ['2026-12-04', '2026-12-16', '2026-12-22']) {
    Date.now = () => Date.parse(`${날}T03:00:00Z`);
    for (const [갱a, 갱b] of [[15, 1], [15, undefined]]) {
      await 환경(판(갱a, 갱b), 가짜.바탕, async () => {
        await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), 충돌닫힘, `${날} ${갱a}/${갱b}`);
      });
    }
  }
  assert.equal(가짜.받은.length, 0, '갱신일이 어긋난 동안에는 한 번도 보내지 않는다');
  // 두 별칭의 갱신일을 15일로 맞추면 12월 22일에는 열린다(12월 15일 갱신 뒤)
  const r = await 환경(판(15, 15), 가짜.바탕, () => 차례로부르기(요청(가짜.바탕), { 용도: '검수' }));
  assert.equal(r.쓴키, 'a');
  // 12월 4일에는 맞춰도 아직 바닥 주기 안이라 갱신일까지 닫혀 있다
  Date.now = () => Date.parse('2026-12-04T03:00:00Z');
  await 환경(판(15, 15), 가짜.바탕, async () => {
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /2026-12-1[45]까지 닫혀 있다/.test(e.message));
  });
});

/* ── 12-04 GPT 재검수(gpt-review-api-20261204-final-r4) GA1/GA4 · GA2 ─────────────────── */

test('r4-GA1/GA4 미등록 키 등록의 POST가 A 머리 200 queued로 조직표를 배운 뒤 GET이 B 머리 403에 본문이 늦으면, 지연 중에도 A · B가 함께 적혀 일반 검수는 POST 없이 닫히고 등록은 거절로 끝난다', async (t) => {
  const z = 자리(t, { 등록: false });
  let 본문보냄 = false;
  const 가짜 = await 서버((r) => {
    if (r.방법 === 'DELETE') return { json: {} };
    if (r.url.endsWith('/cancel')) return { json: { id: 'resp_r4g1', status: 'cancelled' } };
    if (r.방법 === 'POST') return { 머리: 머리('synk.yuh'), json: { id: 'resp_r4g1', status: 'queued' } };
    return { 상태: 403, 머리: 머리('bake1'), 본문늦게: 1200, 본문보냄: () => { 본문보냄 = true; }, json: { error: { code: 'forbidden', message: 'refused' } } };
  });
  t.after(가짜.닫기);
  const Ta = 표(머리값('synk.yuh')), Tb = 표(머리값('bake1'));
  const 만들기수 = () => 가짜.받은.filter((x) => x.방법 === 'POST' && x.url === '/v1/responses').length;
  const 조직표들 = () => 모든줄(z).filter((x) => x.단계 === '조직표' && x.키지문 === 지문(키A)).map((x) => x.조직표);
  await 환경(z, 가짜.바탕, async () => {
    const 등록됨 = 검수키등록('synk.yuh', { 물음간격ms: 5 });
    const 처음때 = Date.now();
    while (!가짜.받은.some((x) => x.방법 === 'GET')) { assert.ok(Date.now() - 처음때 < 1000, '첫 GET이 서버에 닿지 않았다'); await new Promise((r) => setTimeout(r, 10)); }
    await new Promise((r) => setTimeout(r, 300));   // GET의 머리는 받았고 본문은 아직이다
    assert.equal(본문보냄, false, '본문이 오기 전에 일반 검수를 보낸다');
    assert.deepEqual(조직표들(), [Ta, Tb], 'GET 본문 전에 POST가 알려 준 A와 GET이 알려 준 B가 함께 적혀야 한다');
    await assert.rejects(차례로부르기(요청(가짜.바탕), { 용도: '검수' }), (e) => 닫힘(e) && /청구 조직이 장부에 둘 이상/.test(e.message));
    assert.equal(만들기수(), 1, '지연 중 일반 검수가 POST를 보내지 않았다');
    const r = await 등록됨;
    assert.equal(r.배웠다, false);
    assert.equal(r.거절, true, '등록은 거절로 끝난다');
  });
  assert.equal(만들기수(), 1, '등록 POST 한 건만 나간다');
  assert.deepEqual(조직표들(), [Ta, Tb], '끝난 뒤에도 A · B가 남아 키가 닫혀 있다');
  assert.ok(가짜.받은.some((x) => x.방법 === 'POST' && x.url.endsWith('/cancel')), '거절된 바탕 응답을 취소한다');
});

test('r4-GA2 A로 등록된 키의 재등록 POST가 A 머리 403을 보낸 뒤 본문 도중에 끊기면 성공으로 끝내지 않고 { 배웠다: false, 거절: true }를 돌려준다', async (t) => {
  for (const 상태 of [401, 403]) {
    const z = 자리(t);
    const 가짜 = await 서버(() => ({ 상태, 머리: 머리('synk.yuh'), 끊음: true, json: { error: { code: 'forbidden', message: 'refused' } } }));
    try {
      const r = await 환경(z, 가짜.바탕, () => 검수키등록('synk.yuh', { 물음간격ms: 5 }));
      assert.equal(r.배웠다, false, `${상태}: 본문이 끊긴 거절을 성공으로 돌려줬다`);
      assert.equal(r.거절, true, String(상태));
      assert.ok(r.까닭.includes(`키가 거절됐다(${상태}`), `${상태}: ${r.까닭}`);
      assert.equal(가짜.받은.filter((x) => x.방법 === 'POST').length, 1, `${상태}: 재등록 POST 한 건만 나간다`);
    } finally { 가짜.닫기(); }
  }
  // JSON이 아닌 403 본문(HTML 오류 쪽)도 거절로 끝나고 예약은 취소된다
  const zh = 자리(t);
  const 가짜h = await 서버(() => ({ 상태: 403, 머리: 머리('synk.yuh'), json: '<html>forbidden</html>' }));
  t.after(가짜h.닫기);
  const rh = await 환경(zh, 가짜h.바탕, () => 검수키등록('synk.yuh', { 물음간격ms: 5 }));
  assert.deepEqual([rh.배웠다, rh.거절], [false, true]);
  assert.deepEqual(모든줄(zh).filter((x) => x.단계 !== '조직표').map((x) => x.단계), ['예약', '취소'], 'JSON이 아닌 403도 예약을 취소한다');
});
