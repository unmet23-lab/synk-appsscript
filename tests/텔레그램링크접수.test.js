'use strict';
// 텔레그램 개인 대화의 게시물 링크 → 공유한 게시물 접수(tools/lib/텔레그램링크접수.js · tools/시안승인.js 받기, 2026-12-18).
//   실제 텔레그램 · 작업실에는 보내지 않는다(가짜 fetchImpl · 가짜 접수). 실제 state.json은 건드리지 않는다(임시 state + 임시 장부).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 승인 = require('../tools/시안승인.js');
const 링크 = require('../tools/lib/텔레그램링크접수.js');

const 나 = 9990001;   // 가짜 chat_id — 실제 운영 대상 ID는 시험에 적지 않는다
const 토큰 = `123456789:${'A'.repeat(32)}`;

function 판짜기(t, { 허용 = String(나) } = {}) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-link-intake-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 상태 = path.join(폴더, 'pa', 'state.json');
  const 시험설정 = path.join(폴더, 'test-telegram.env');
  fs.writeFileSync(시험설정, `TELEGRAM_BOT_TOKEN=${토큰}\nTELEGRAM_ALLOWED_USERS=${허용}\n`);
  const env = { SYNK_TELEGRAM_BOT_TOKEN: 토큰, SYNK_TELEGRAM_ALLOWED_USERS: 허용, SYNK_TELEGRAM_ENV: 시험설정, SYNK_PREVIEW_APPROVAL_STATE: 상태, LOCALAPPDATA: path.join(폴더, 'local') };
  return { 폴더, env, 상태, 장부: path.join(폴더, '고르심.jsonl') };
}

const 응답 = (status, data) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
let 다음 = 3000;
function 가짜(큐 = []) {
  const 호출 = [];
  const fetchImpl = async (url, init) => {
    const method = String(url).split('/').pop();
    assert.equal(init.redirect, 'error');
    assert.ok(init.signal, '모든 요청에 시간 제한 신호가 있다');
    const body = JSON.parse(init.body);
    호출.push({ method, body });
    if (method === 'getUpdates') return 응답(200, { ok: true, result: 큐.shift() || [] });
    if (method.startsWith('send')) return 응답(200, { ok: true, result: { message_id: 다음++ } });
    return 응답(200, { ok: true, result: true });
  };
  return { fetchImpl, 호출, 답장들: () => 호출.filter((c) => c.method === 'sendMessage').map((c) => c.body) };
}

/** 링크가 든 일반 메시지 — Bot API처럼 url 엔티티를 붙인다 */
function 링크글(update_id, text, { from = 나, chat = 나, type = 'private', 답장 = null } = {}) {
  const entities = [];
  for (const m of text.matchAll(/https?:\/\/\S+/g)) entities.push({ type: 'url', offset: m.index, length: m[0].length });
  return {
    update_id,
    message: {
      message_id: 8000 + update_id, date: 1765000000 + update_id, text, entities,
      from: { id: from }, chat: { id: chat, type }, ...(답장 ? { reply_to_message: { message_id: 답장 } } : {}),
    },
  };
}

/** 가짜 접수 — 받은 링크 · 메모를 적고, 정해 둔 판정을 돌려준다 */
function 가짜접수(판정들 = null, { ok = true, 일시오류 } = {}) {
  const 부름 = [];
  const fn = async (링크들, 메모, opts) => {
    부름.push({ 링크들, 메모, 마감: opts?.마감 });
    const 결과 = 링크들.map((_, i) => ({ 판정: (판정들 && 판정들[i]) || (ok ? '넣음' : '일시') }));
    return ok ? { ok: true, 결과 } : { ok: false, 결과, 일시오류: 일시오류 || '연결 실패' };
  };
  return { fn, 부름 };
}

const 상태 = (판) => JSON.parse(fs.readFileSync(판.상태, 'utf8'));
const 받기 = (판, f, 접수, 더 = {}) => 승인.받기({ 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl, 링크접수: 접수.fn, ...더 });

// ── 링크뽑기 ──
test('링크뽑기: 인스타그램 · 유튜브는 받는 곳, 그 밖은 못 받는 곳으로 나누고 링크를 뺀 글을 메모로 남긴다', () => {
  const r = 링크.링크뽑기(링크글(1, 'https://www.instagram.com/reel/Dg-CxHRhCUB/?gwpx=abc 이 느낌 어때? https://example.com/a').message);
  assert.deepEqual(r.받는, ['https://www.instagram.com/reel/Dg-CxHRhCUB/?gwpx=abc']);
  assert.deepEqual(r.못받는, ['https://example.com/a']);
  assert.equal(r.메모, '이 느낌 어때?');
  // text_link · http → https · 끝 문장부호 · 겹친 주소
  const 글2 = '여기 봐 http://youtu.be/abc123. 그리고 https://youtu.be/abc123';
  const 첫 = 'http://youtu.be/abc123.'; const 둘 = 'https://youtu.be/abc123';
  const r2 = 링크.링크뽑기({
    text: 글2,
    entities: [{ type: 'url', offset: 글2.indexOf(첫), length: 첫.length }, { type: 'url', offset: 글2.lastIndexOf(둘), length: 둘.length }, { type: 'text_link', offset: 0, length: 2, url: 'https://m.instagram.com/p/XyZ/' }],
  });
  assert.deepEqual(r2.받는, ['https://youtu.be/abc123', 'https://m.instagram.com/p/XyZ/']);
  assert.equal(r2.메모, '여기 봐 그리고');
  // 엔티티가 없으면 글에서 찾는다 · 주소가 없으면 null
  assert.deepEqual(링크.링크뽑기({ text: '봐 www.instagram.com/p/AbC/' }).받는, ['https://www.instagram.com/p/AbC/']);
  assert.equal(링크.링크뽑기({ text: '오늘 저녁 뭐 먹지' }), null);
  assert.equal(링크.링크뽑기({ caption: '' }), null);
  // 한 메시지에서 다섯 개까지만, 메모는 200자와 제어 문자 정리
  const 많이 = Array.from({ length: 7 }, (_, i) => `https://www.instagram.com/p/A${i}/`).join(' ');
  const 많이뽑음 = 링크.링크뽑기({ text: 많이 });
  assert.equal(많이뽑음.받는.length, 링크.한번최대);
  assert.equal(많이뽑음.넘침, 2);
  const 긴 = 링크.링크뽑기({ text: `https://youtu.be/x ${'가'.repeat(300)}\u0007끝` });
  assert.equal(긴.메모.length, 링크.메모최대);
  assert.ok(!/[\u0000-\u001f]/.test(긴.메모));
  // 메모는 서버처럼 UTF-16 길이로 자르고 이모지를 가르지 않는다
  const 이모지 = 링크.링크뽑기({ text: `https://youtu.be/x ${'😀'.repeat(150)}` });
  assert.ok(이모지.메모.length <= 링크.메모최대);
  assert.equal(이모지.메모.length % 2, 0);
  // 스킴 없이 잡힌 인스타그램 · 유튜브 주소는 받고, 스킴 없는 다른 낱말(README.md)은 못 받는 링크로 알리지 않는다
  const 맨 = 'instagram.com/reel/AbC/ youtu.be/xyz README.md';
  const e = (t) => ({ type: 'url', offset: 맨.indexOf(t), length: t.length });
  const r3 = 링크.링크뽑기({ text: 맨, entities: [e('instagram.com/reel/AbC/'), e('youtu.be/xyz'), e('README.md')] });
  assert.deepEqual(r3.받는, ['https://instagram.com/reel/AbC/', 'https://youtu.be/xyz']);
  assert.deepEqual(r3.못받는, []);
  assert.equal(링크.링크뽑기({ text: 'README.md', entities: [{ type: 'url', offset: 0, length: 9 }] }), null);
});

// ── 작업실접수 ──
test('작업실접수: 새 세션으로 로그인해 링크마다 접수하고 200 · 409 중복 · 400을 넣음 · 이미 · 거절로, 5xx는 일시 오류로 돌린 뒤 로그아웃한다', async () => {
  const 부름 = [];
  let 연결옵션;
  const 답들 = {
    'https://www.instagram.com/p/A/': null,
    'https://www.instagram.com/p/B/': Object.assign(new Error('중복'), { status: 409, data: { code: 'SYNK_TIP_INTAKE_DUPLICATE' } }),
    'https://www.instagram.com/p/C/': Object.assign(new Error('형식'), { status: 400, data: { code: 'SYNK_TIP_INVALID' } }),
    'https://www.instagram.com/p/D/': Object.assign(new Error('서버'), { status: 503, data: {} }),
  };
  const 연결 = async (o) => {
    연결옵션 = o;
    return { post: async (p, body, { signal } = {}) => { assert.ok(signal); 부름.push({ p, body }); const e = 답들[body.url]; if (e) throw e; return { ok: true }; } };
  };
  const r = await 링크.작업실접수(Object.keys(답들), '메모', { 연결, 마감: Date.now() + 10_000 });
  assert.equal(연결옵션.session, '', 'SYNK_WORKSPACE_SESSION을 물려받지 않는다');
  assert.deepEqual(r.결과.map((x) => x.판정), ['넣음', '이미', '거절', '일시']);
  assert.equal(r.ok, false);
  assert.match(r.일시오류, /접수 실패/);
  assert.deepEqual(부름.map((x) => x.p), ['/api/tip-shares/intake', '/api/tip-shares/intake', '/api/tip-shares/intake', '/api/tip-shares/intake', '/api/logout']);
  assert.deepEqual(부름[0].body, { url: 'https://www.instagram.com/p/A/', memo: '메모' });
  // 메모가 없으면 memo 칸을 보내지 않는다 · 모두 되면 ok
  부름.length = 0;
  const r2 = await 링크.작업실접수(['https://www.instagram.com/p/A/'], '', { 연결, 마감: Date.now() + 10_000 });
  assert.equal(r2.ok, true);
  assert.deepEqual(부름[0].body, { url: 'https://www.instagram.com/p/A/' });
  // 로그인 실패 · 시간 부족은 일시 오류
  const r3 = await 링크.작업실접수(['https://www.instagram.com/p/A/'], '', { 연결: async () => { throw new Error('작업실 로그인 실패(502)'); }, 마감: Date.now() + 10_000 });
  assert.equal(r3.ok, false); assert.match(r3.일시오류, /로그인 실패/);
  const r4 = await 링크.작업실접수(['https://www.instagram.com/p/A/'], '', { 연결, 마감: Date.now() + 500 });
  assert.equal(r4.ok, false); assert.equal(r4.일시오류, '시간 부족'); assert.equal(r4.안셈, true);
  // 다시 해도 안 되는 오류는 막힘: 로그인 거절 · 자격 없음 · 접수 401/403/404
  for (const 오류 of [Object.assign(new Error('작업실 로그인 실패(401)'), { status: 401 }), Object.assign(new Error('자격 없음'), { code: 'NO_CREDENTIAL' })]) {
    const r5 = await 링크.작업실접수(['https://www.instagram.com/p/A/'], '', { 연결: async () => { throw 오류; }, 마감: Date.now() + 10_000 });
    assert.equal(r5.막힘, true, 오류.message);
  }
  const 권한없음 = async () => ({ post: async (p) => { if (p === '/api/logout') return {}; throw Object.assign(new Error('관리자만'), { status: 403, data: { code: 'SYNK_TIP_ADMIN' } }); } });
  const r6 = await 링크.작업실접수(['https://www.instagram.com/p/A/'], '', { 연결: 권한없음, 마감: Date.now() + 10_000 });
  assert.equal(r6.ok, false); assert.equal(r6.막힘, true); assert.deepEqual(r6.결과.map((x) => x.판정), ['막힘']);
  // 연결을 주입하지 않은 시험 자리 호출은 실제 작업실로 가지 않는다
  const r7 = await 링크.작업실접수(['https://www.instagram.com/p/A/'], '', { 마감: Date.now() + 10_000 });
  assert.equal(r7.막힘, true); assert.match(r7.일시오류, /시험 자리/);
});

// ── 받기 ──
test('받기: 허용한 개인 대화의 게시물 링크는 접수로 넘기고 짧게 답하며, state에는 메시지 키만 남고 링크 · 글은 남지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const 접수 = 가짜접수();
  const 업데이트 = 링크글(10, 'https://www.instagram.com/reel/Dg-CxHRhCUB/?gwpx=abc 이 느낌 어때?');
  const f = 가짜([[업데이트]]);
  const r = await 받기(판, f, 접수);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.처리, [{ update_id: 10, 링크접수: { 넣음: 1, 이미: 0, 거절: 0, 실패: 0, 못받는: 0, 넘침: 0 } }]);
  assert.deepEqual(접수.부름.map((x) => [x.링크들, x.메모]), [[['https://www.instagram.com/reel/Dg-CxHRhCUB/?gwpx=abc'], '이 느낌 어때?']]);
  const 답 = f.답장들();
  assert.equal(답.length, 1);
  assert.equal(답[0].reply_parameters.message_id, 업데이트.message.message_id);
  assert.match(답[0].text, /공유한 게시물에 넣었어요/);
  const 원문 = fs.readFileSync(판.상태, 'utf8');
  assert.equal(상태(판).last_update_id, 10);
  assert.ok(!원문.includes('instagram') && !원문.includes('느낌'), 'state.json에 링크 · 글이 남지 않는다');
  // 같은 업데이트가 다시 와도(offset 확정 전) 다시 접수하지 않는다
  const g = 가짜([[업데이트]]);
  const r2 = await 받기(판, g, 접수);
  assert.deepEqual(r2.처리.map((x) => x.무시), ['처리함']);
  assert.equal(접수.부름.length, 1);
  assert.equal(g.답장들().length, 0);
});

test('받기: 허용 밖 사용자 · 그룹 · 링크 없는 대화는 접수하지 않고 예전처럼 일반 대화로 넘기며, 시안 아닌 메시지에 단 답장 링크는 받는다', async (t) => {
  const 판 = 판짜기(t);
  const 접수 = 가짜접수();
  const f = 가짜([[
    링크글(20, 'https://www.instagram.com/p/A/', { from: 999 }),
    링크글(21, 'https://www.instagram.com/p/B/', { type: 'group' }),
    링크글(22, '오늘 저녁 뭐 먹지'),
    링크글(23, 'https://www.instagram.com/p/C/', { 답장: 12345 }),
  ]]);
  const r = await 받기(판, f, 접수);
  assert.deepEqual(r.처리.slice(0, 3).map((x) => x.무시), ['일반 대화', '일반 대화', '일반 대화']);
  // 시안이 아닌 메시지(봇의 「넣었어요」 답 따위)에 이어 답장으로 보낸 링크는 받는다
  assert.deepEqual(r.처리[3].링크접수, { 넣음: 1, 이미: 0, 거절: 0, 실패: 0, 못받는: 0, 넘침: 0 });
  assert.deepEqual(접수.부름.map((x) => x.링크들), [['https://www.instagram.com/p/C/']]);
  assert.equal(f.답장들().length, 1);
  assert.ok(!fs.readFileSync(판.상태, 'utf8').includes('저녁'));
});

test('받기: 중복 · 못 받는 링크는 그에 맞게 답하고, 못 받는 링크만 있으면 접수를 부르지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const 접수 = 가짜접수(['이미']);
  const f = 가짜([[링크글(30, 'https://www.instagram.com/p/A/'), 링크글(31, 'https://x.com/someone/status/1')]]);
  const r = await 받기(판, f, 접수);
  assert.deepEqual(r.처리.map((x) => x.링크접수), [
    { 넣음: 0, 이미: 1, 거절: 0, 실패: 0, 못받는: 0, 넘침: 0 },
    { 넣음: 0, 이미: 0, 거절: 0, 실패: 0, 못받는: 1, 넘침: 0 },
  ]);
  assert.equal(접수.부름.length, 1, '못 받는 링크만 있는 메시지는 접수를 부르지 않는다');
  const 답 = f.답장들().map((x) => x.text);
  assert.match(답[0], /이미 공유한 게시물에 들어가 있는/);
  assert.match(답[1], /인스타그램과 유튜브 링크만/);
});

test('받기: 일시 오류는 수신 위치를 옮기지 않고 다시 받으며, 세 번 넘게 40분이 지나야 포기한다 · 막힘은 바로 포기 · 시간 부족은 세지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const 업데이트 = 링크글(40, 'https://www.instagram.com/p/A/');
  const 키 = `link:${나}:${업데이트.message.message_id}:${업데이트.message.date}`;
  const 실패 = 가짜접수(null, { ok: false, 일시오류: '작업실 로그인 실패(502)' });
  // 1 · 2 · 3회차를 곧바로 불러도(기다리기의 15초 받기처럼) 40분이 안 지났으면 포기하지 않는다
  for (const 회차 of [1, 2, 3]) {
    const f = 가짜([[업데이트, 링크글(41, '다음 메시지')]]);
    const r = await 받기(판, f, 실패);
    assert.equal(r.보류, 2, JSON.stringify(r));
    assert.match(r.링크오류, /로그인 실패/);
    assert.equal(상태(판).last_update_id, null, '수신 위치를 옮기지 않는다');
    assert.equal(상태(판).linkRetry[키].n, 회차);
    assert.equal(f.답장들().length, 0);
  }
  // 첫 실패가 41분 전이면 포기한다 — 다시 보내 달라고 답하고 위치를 옮기며 재시도 기록을 지운다
  const s = 상태(판); s.linkRetry[키].first = Date.now() - 41 * 60_000; fs.writeFileSync(판.상태, JSON.stringify(s));
  const f = 가짜([[업데이트]]);
  const r = await 받기(판, f, 실패);
  assert.deepEqual(r.처리.map((x) => x.링크접수), [{ 넣음: 0, 이미: 0, 거절: 0, 실패: 1, 못받는: 0, 넘침: 0 }]);
  assert.match(r.링크오류, /로그인 실패/);
  assert.match(f.답장들()[0].text, /다시 보내 주세요/);
  assert.equal(상태(판).last_update_id, 40);
  assert.equal(상태(판).linkRetry, undefined);
  // 막힘(자격 · 권한 · 로그인 거절)은 첫 회에 바로 포기해 뒤 업데이트를 붙잡지 않는다
  const 판2 = 판짜기(t);
  const 막힘 = async (링크들) => ({ ok: false, 막힘: true, 결과: 링크들.map(() => ({ 판정: '막힘' })), 일시오류: '작업실 로그인 거절: 401' });
  const g = 가짜([[링크글(50, 'https://www.instagram.com/p/B/'), 링크글(51, '다음')]]);
  const r2 = await 승인.받기({ 장부: 판2.장부, env: 판2.env, fetchImpl: g.fetchImpl, 링크접수: 막힘 });
  assert.equal(r2.보류, undefined);
  assert.equal(r2.처리[0].링크접수.실패, 1);
  assert.equal(상태(판2).last_update_id, 51);
  assert.match(r2.링크오류, /로그인 거절/);
  // 시간 부족(시도 못 함)은 보류하되 횟수에 넣지 않는다
  const 판3 = 판짜기(t);
  const 부족 = async () => ({ ok: false, 안셈: true, 결과: [], 일시오류: '시간 부족' });
  const r3 = await 승인.받기({ 장부: 판3.장부, env: 판3.env, fetchImpl: 가짜([[링크글(60, 'https://www.instagram.com/p/C/')]]).fetchImpl, 링크접수: 부족 });
  assert.equal(r3.보류, 1);
  assert.equal(fs.existsSync(판3.상태) ? 상태(판3).linkRetry : undefined, undefined);
  // 일시 오류 뒤 회복하면 재시도 기록을 지운다
  const 판4 = 판짜기(t);
  const u4 = 링크글(70, 'https://www.instagram.com/p/D/');
  await 받기(판4, 가짜([[u4]]), 가짜접수(null, { ok: false }));
  assert.ok(상태(판4).linkRetry);
  const r4 = await 받기(판4, 가짜([[u4]]), 가짜접수());
  assert.equal(r4.처리[0].링크접수.넣음, 1);
  assert.equal(상태(판4).linkRetry, undefined);
});

test('링크사용인가: 시험 자리에서는 주입 없이 켜지지 않고(운영 흉내 경로여도), 끔 스위치 · 시안 끔이면 꺼진다', (t) => {
  const 판 = 판짜기(t);
  const 운영흉내 = path.join(판.env.LOCALAPPDATA, 'synk', 'preview-approval', 'state.json');
  const env = { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: 운영흉내 };
  assert.equal(승인.링크사용인가({ env }), false, '시험 자리 · 가짜 LOCALAPPDATA에서는 실제 작업실을 부르지 않는다');
  assert.equal(승인.링크사용인가({ env, 주입: true }), true);
  assert.equal(승인.링크사용인가({ env: { ...env, SYNK_TELEGRAM_LINK_INTAKE: 'off' }, 주입: true }), false);
  assert.equal(승인.링크사용인가({ env: { ...env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off' }, 주입: true }), false);
  // 대기있음: 시안 대기가 없어도 링크 접수를 주입하면 받을 일이 있다 · 주입이 없으면 예전과 같다
  assert.equal(승인.대기있음({ env, 링크접수: async () => ({ ok: true, 결과: [] }) }), true);
  assert.equal(승인.대기있음({ env: { ...env, SYNK_TELEGRAM_ACTIONS_ENABLED: 'off' } }), false);
});

test('답장글: 건수에 맞게 한국어 한두 줄을 만든다', () => {
  assert.equal(링크.답장글({ 넣음: 1 }), '공유한 게시물에 넣었어요. 판단이 나오면 알려 드릴게요.');
  assert.equal(링크.답장글({ 넣음: 2, 이미: 1 }), '링크 2개를 공유한 게시물에 넣었어요. 판단이 나오면 알려 드릴게요.\n이미 공유한 게시물에 들어가 있는 링크예요.');
  assert.equal(링크.답장글({}), '');
  assert.match(링크.답장글({ 넣음: 5, 넘침: 2 }), /나머지 2개는 넣지 않았어요/);
  assert.match(링크.답장글({ 실패: 1 }), /조금 뒤에 다시 보내 주세요/);
});
