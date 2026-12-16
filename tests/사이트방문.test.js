'use strict';
// synk.im 방문자 분석 모으기 도구(tools/사이트방문/) — 네트워크 없이 도는 시험. node --test tests/사이트방문.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const 값 = require('../tools/사이트방문/값.js');
const 셈 = require('../tools/사이트방문/방문셈.js');
const 구글 = require('../tools/사이트방문/구글.js');
const AI = require('../tools/사이트방문/AI재기.js');
const 요약 = require('../tools/사이트방문/요약.js');
const 모으기 = require('../tools/사이트방문/모으기.js');

const 하루 = 24 * 3600 * 1000;
const 지금 = new Date('2026-11-17T03:00:00Z'); // 한국 11-17 12:00
/** 실제 시각 → 시트 일련번호(한국 벽시계) */
const 일련 = (ms) => (ms + 540 * 60000) / 하루 + 25569;
const 머리 = ['타임스탬프', '기록'];
/** 시트 한 줄: [일련번호, 「기록」 JSON] — 사이트 쪽 세기 코드가 보내는 꼴 */
function 줄(전시간, 칸) {
  const o = { 판: 'visit-v1', 기록: '들어옴', 쪽: '/', '쪽 언어': '한국어 쪽', '들어온 곳': '직접', 기기: '휴대폰', ...칸 };
  return [일련(+지금 - 전시간 * 3600 * 1000), JSON.stringify(o)];
}

test('값 목록 — 사이트 세기 코드가 보내는 글과 같아야 한다', () => {
  assert.deepEqual(Object.values(값.기록), ['들어옴', '떠남', '누름']);
  assert.deepEqual(값.갈래차례, ['검색', 'SNS', 'AI 답변', '직접', '다른 사이트']);
  assert.equal(값.갈래표['블로그'], 'SNS');
  assert.equal(값.갈래표['SYNK 안'], null);
  assert.deepEqual(값.머문시간, ['10초 아래', '10~30초', '30초~1분', '1~3분', '3~10분', '10분 넘음']);
  assert.deepEqual(값.내려본곳, ['4분의 1 아래', '절반 아래', '4분의 3 아래', '끝 앞', '끝까지']);
  assert.deepEqual(Object.values(값.다음), ['사이트 안 다른 쪽', '바깥 링크', '화면을 떠남']);
  assert.ok(값.문의묶음.every((x) => 값.누른것.includes(x)) && 값.앱받기묶음.every((x) => 값.누른것.includes(x)));
  assert.equal(값.쪽이름('/en/pulse/'), '영어 PULSE');
  assert.equal(값.쪽이름('/en/'), '영어 홈');
  assert.equal(값.쪽이름('/try/x/'), '/try/x/');
});

test('시각읽기 — 시트 일련번호와 한국어 날짜 글', () => {
  const t = Date.parse('2026-11-16T13:40:40Z'); // 한국 22:40:40
  assert.equal(셈.시각읽기(일련(t)), t);
  assert.equal(셈.시각읽기('2026. 11. 16 오후 10:40:40'), t);
  assert.equal(셈.시각읽기('2026. 11. 16 오전 12:05:00'), Date.parse('2026-11-15T15:05:00Z'));
  assert.equal(셈.시각읽기(''), null);
  assert.equal(셈.한국날(t), '2026-11-16');
});

test('방문줄 — 우리 시험 줄과 빼기 줄은 조용히 빼고, 목록 밖 줄은 까닭과 함께 버린다', () => {
  const r = (칸) => { const [t, j] = 줄(1, 칸); return { 타임스탬프: t, 기록: j }; };
  assert.ok(셈.방문줄(r({})));
  assert.equal(셈.방문줄(r({ 꼬리표: 'launch-check' })), null);
  assert.equal(셈.방문줄({ ...r({}), 빼기: '빼기' }), null);
  assert.deepEqual(셈.방문줄(r({ 판: 'gate-v1' })), { 버림: '판' });
  assert.deepEqual(셈.방문줄(r({ 기록: '봄' })), { 버림: '기록' });
  assert.deepEqual(셈.방문줄({ 타임스탬프: 일련(+지금), 기록: '{깨짐' }), { 버림: 'JSON이 아님' });
  assert.deepEqual(셈.방문줄({ 타임스탬프: 일련(+지금), 기록: '[1,2]' }), { 버림: 'JSON이 아님' });
  assert.equal(셈.방문줄(r({})).처음들어온곳, '직접', '처음 들어온 곳이 비면 들어온 곳');
  assert.deepEqual(셈.열쇠들.slice(0, 2), ['판', '기록']);
});

// 11-17 Fable 설계 검토 P2-4: 공개 설문지에 남이 넣은 줄이 숫자와 솔리오 문장에 그대로 들어가던 것
test('방문줄 — 칸마다 허용 목록으로 다시 거른다(남이 넣은 줄)', () => {
  const r = (칸) => { const [t, j] = 줄(1, 칸); return { 타임스탬프: t, 기록: j }; };
  const 세는쪽 = ['/', '/pulse/'];
  assert.deepEqual(셈.방문줄(r({ 쪽: '/<img src=x onerror=alert(1)>' })), { 버림: '쪽' });
  assert.deepEqual(셈.방문줄(r({ 쪽: '/lab/' }), 540, { 세는쪽 }), { 버림: '쪽' }, '세는 쪽 목록 밖');
  assert.ok(셈.방문줄(r({ 쪽: '/pulse/' }), 540, { 세는쪽 }));
  assert.deepEqual(셈.방문줄(r({ '들어온 곳': '<b>가짜 글</b>' })), { 버림: '들어온 곳' });
  assert.deepEqual(셈.방문줄(r({ '들어온 곳': '검색', '들어온 곳 이름': '여기로 접속 http://evil.example' })), { 버림: '들어온 곳 이름' });
  assert.deepEqual(셈.방문줄(r({ '쪽 언어': '프랑스어 쪽' })), { 버림: '쪽 언어' });
  assert.deepEqual(셈.방문줄(r({ 기기: '냉장고' })), { 버림: '기기' });
  assert.deepEqual(셈.방문줄(r({ 꼬리표: 'Evil Tag!' })), { 버림: '꼬리표' });
  assert.deepEqual(셈.방문줄(r({ 기록: '누름', '누른 것': '모르는 것' })), { 버림: '누른 것' });
  assert.deepEqual(셈.방문줄(r({ 기록: '떠남', '머문 시간': '5초' })), { 버림: '떠남 칸' });
  assert.deepEqual(셈.방문줄(r({ '다시 연 쪽': '가짜' })), { 버림: '다시 연 쪽' });
  assert.deepEqual(셈.방문줄(r({ 쪽: 123 })), { 버림: '쪽' }, '글이 아닌 값');
  const 많이 = [머리, ...Array.from({ length: 502 }, () => 줄(1, { 기록: '누름', '누른 것': '문의 메일', 쪽: '/<b>가짜</b>' })), 줄(1, {})];
  const { 줄들, 버림, 버림까닭 } = 셈.방문줄들(셈.줄들읽기(많이));
  assert.equal(줄들.length, 1);
  assert.equal(버림, 502);
  assert.deepEqual(버림까닭, { 쪽: 502 });
});

// 11-17 Fable 설계 검토 P1-1: 새로 고침 · 뒤로 가기로 다시 연 쪽이 사람 방문으로 다시 세어지던 것
test('방문셈 — 다시 연 쪽은 본 쪽에는 들고 사람 방문에는 들지 않는다', () => {
  const 값들 = [머리,
    줄(5, { '들어온 곳': '인스타그램', 꼬리표: 'ig-bio' }),
    줄(4.9, { '들어온 곳': 'SYNK 안', 쪽: '/pulse/', '처음 들어온 곳': '인스타그램' }),
    줄(4.8, { '들어온 곳': '인스타그램', 꼬리표: 'ig-bio', '다시 연 쪽': '뒤로·앞으로' }),
    줄(4.7, { '들어온 곳': '인스타그램', 꼬리표: 'ig-bio', '다시 연 쪽': '새로 고침' }),
  ];
  const { 방문 } = 셈.방문셈(셈.방문줄들(셈.줄들읽기(값들)).줄들, { 지금 });
  assert.equal(방문.사람, 1, '인스타그램에서 홈 → PULSE → 뒤로 → 새로 고침은 한 번의 방문');
  assert.equal(방문.본쪽, 4);
  assert.equal(방문.다시연쪽, 2);
});

test('방문셈 — 하루 줄 수가 갑자기 뛰면 급증으로 알리고, 버린 수를 싣는다', () => {
  const 평소 = Array.from({ length: 7 }, (_, d) => 줄(24 * (d + 1), {}));
  const 오늘 = Array.from({ length: 30 }, (_, i) => 줄(0.1 + i / 100, {}));
  const { 방문 } = 셈.방문셈(셈.방문줄들(셈.줄들읽기([머리, ...평소, ...오늘])).줄들, { 지금, 버림: 3 });
  assert.equal(방문.급증.줄, 30);
  assert.equal(방문.급증.날, '2026-11-17');
  assert.equal(방문.버림, 3);
  const 조용 = 셈.방문셈(셈.방문줄들(셈.줄들읽기([머리, ...평소, 줄(1, {})])).줄들, { 지금 }).방문;
  assert.equal(조용.급증, null);
});

test('방문셈 — 사람 방문 · 갈래 · 첫 쪽 · 날마다 · 쪽 비율 · 누름', () => {
  const 값들 = [머리,
    // 이번 7일: 사람 방문 넷(검색 구글, 인스타, AI ChatGPT, 직접) + 사이트 안 이동 하나
    줄(2, { '들어온 곳': '검색', '들어온 곳 이름': '구글', 쪽: '/' }),
    줄(3, { '들어온 곳': '인스타그램', 쪽: '/pulse/' }),
    줄(30, { '들어온 곳': 'AI 답변', '들어온 곳 이름': 'ChatGPT', 쪽: '/' }),
    줄(50, { 쪽: '/lab/' }),
    줄(2.5, { '들어온 곳': 'SYNK 안', '처음 들어온 곳': '검색', 쪽: '/lab/' }),
    // 홈 떠남 여섯(비율이 보이는 문턱 5를 넘김)
    ...['10~30초', '30초~1분', '30초~1분', '1~3분', '1~3분', '3~10분'].map((m, i) => 줄(2, { 기록: '떠남', 쪽: '/', '머문 시간': m, '내려 본 곳': i < 2 ? '끝까지' : '절반 아래', 다음: i < 3 ? '사이트 안 다른 쪽' : '화면을 떠남' })),
    // 누름: 문의 메일 하나(처음 검색) · 앱 받기 Windows 둘 · 모르는 누름 하나
    줄(2, { 기록: '누름', '누른 것': '문의 메일', '처음 들어온 곳': '검색' }),
    줄(3, { 기록: '누름', '누른 것': '앱 받기(Windows)', '처음 들어온 곳': '인스타그램', '들어온 곳': '인스타그램' }),
    줄(3, { 기록: '누름', '누른 것': '앱 받기(Windows)', '처음 들어온 곳': '인스타그램', '들어온 곳': '인스타그램' }),
    줄(3, { 기록: '누름', '누른 것': '모르는 것' }),
    // 앞 7일 사람 방문 둘, 15일 전 하나(안 셈)
    줄(24 * 8, {}), 줄(24 * 10, { '들어온 곳': '검색' }), 줄(24 * 15, {}),
  ];
  const 읽음 = 셈.방문줄들(셈.줄들읽기(값들));
  assert.equal(읽음.버림, 1, '모르는 누름 하나는 목록 밖이라 버린다');
  const { 방문, 쪽, 행동 } = 셈.방문셈(읽음.줄들, { 지금 });
  assert.equal(방문.사람, 4);
  assert.equal(방문.앞사람, 2);
  assert.equal(방문.본쪽, 5);
  assert.deepEqual(방문.갈래, [{ 이름: '검색', 수: 1 }, { 이름: 'SNS', 수: 1 }, { 이름: 'AI 답변', 수: 1 }, { 이름: '직접', 수: 1 }, { 이름: '다른 사이트', 수: 0 }]);
  assert.equal(방문.AI방문, 1);
  assert.deepEqual(방문.들어온곳.map((x) => x.이름).sort(), ['ChatGPT', '구글', '인스타그램', '직접'].sort());
  assert.equal(방문.첫쪽[0].쪽, '/');
  assert.equal(방문.첫쪽[0].이름, '홈');
  assert.equal(방문.날마다.length, 7);
  assert.equal(방문.날마다[6].날, '2026-11-17');
  assert.equal(방문.날마다.reduce((a, d) => a + d.수, 0), 4);
  const 홈 = 쪽.쪽들.find((p) => p.쪽 === '/');
  assert.equal(홈.떠남수, 6);
  assert.equal(홈.머문시간, '30초~1분', '여섯의 아래쪽 가운데');
  assert.equal(홈.끝까지, 0.333);
  assert.equal(홈.떠남비율, 0.5);
  const lab = 쪽.쪽들.find((p) => p.쪽 === '/lab/');
  assert.equal(lab.머문시간, null, '떠남 줄이 5개 안 되면 비율을 보이지 않는다');
  assert.equal(행동.문의.합, 1);
  assert.equal(행동.앱받기.합, 2);
  assert.deepEqual(행동.앱받기.나눔, [{ 이름: '앱 받기(Windows)', 수: 2 }, { 이름: '앱 받기(Mac)', 수: 0 }]);
  assert.equal(행동.문의비율, null, '사람 방문이 30번 안 되면 비율을 내지 않는다(검토 P2-7)');
  assert.deepEqual(행동.처음들어온곳별, [{ 갈래: '검색', 문의: 1, 앱받기: 0 }, { 갈래: 'SNS', 문의: 0, 앱받기: 2 }]);
  assert.ok(방문.마지막기록);
});

test('목적셈 — 시트 「요약」 탭과 같은 셈, 시험 꼬리표 · 빼기 줄 뺌', () => {
  const 머리2 = ['타임스탬프', '결정', '고른 칸', '쪽 언어', '들어온 곳', '링크 꼬리표', '기기', '판', '빼기'];
  const r = (전시간, 결정, 칸 = '', 꼬리표 = '', 빼기 = '') => [일련(+지금 - 전시간 * 3600 * 1000), 결정, 칸, '한국어 쪽', '직접', 꼬리표, '휴대폰', 'gate-v1', 빼기];
  const 값들 = [머리2, r(1, '칸을 고름', 'LAB · 한국어'), r(2, '고르지 않고 내려감'), r(3, '내려갔다가 칸을 고름', 'PULSE · 광고·영상'),
    r(4, '칸을 고름', 'LAB · 한국어', 'qa'), r(5, '칸을 고름', 'LAB · 한국어', '', '빼기'), r(24 * 9, '칸을 고름', 'LAB · 한국어')];
  const c = 셈.목적셈(셈.줄들읽기(값들), { 지금 });
  assert.equal(c.방문, 2);
  assert.equal(c.고른방문, 2);
  assert.deepEqual(c.고른칸, [{ 이름: 'LAB · 한국어', 수: 1 }, { 이름: 'PULSE · 광고·영상', 수: 1 }]);
});

test('구글 — 서비스 계정 JWT 서명과 서치콘솔 칸(끝은 오늘에서 3일 앞)', async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const 열쇠 = { type: 'service_account', client_email: 'reader@x.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://oauth2.googleapis.com/token' };
  let 받은 = null;
  const 토큰 = await 구글.접근토큰(열쇠, { 지금: () => +지금, fetch기: async (u, o) => { 받은 = { u, body: String(o.body) }; return { ok: true, status: 200, json: async () => ({ access_token: 'T' }) }; } });
  assert.equal(토큰, 'T');
  const assertion = new URLSearchParams(받은.body).get('assertion');
  const [h, b, s] = assertion.split('.');
  assert.ok(crypto.createVerify('RSA-SHA256').update(`${h}.${b}`).verify(publicKey, Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')));
  const 몸 = JSON.parse(Buffer.from(b.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
  assert.equal(몸.scope, 구글.범위.join(' '));
  assert.equal(몸.exp - 몸.iat, 3600);

  const 부름 = [];
  const fetch기 = async (u, o) => {
    const q = JSON.parse(o.body); 부름.push(q);
    const rows = q.dimensions.length === 0 ? [{ clicks: q.startDate === '2026-10-17' ? 3 : 1, impressions: 400, position: 9.46 }]
      : q.dimensions[0] === 'query' ? [{ keys: ['synk'], clicks: 2, impressions: 300 }] : [{ keys: ['https://synk.im/en/'], clicks: 0, impressions: 200 }];
    return { ok: true, status: 200, json: async () => ({ rows }) };
  };
  const c = await 구글.구글칸({ 속성: 'https://synk.im/', 오늘: '2026-11-17', 토큰: 'T', fetch기 });
  assert.equal(c.끝, '2026-11-14');
  assert.equal(c.시작, '2026-10-18');
  assert.equal(부름[1].endDate, '2026-10-17');
  assert.equal(부름[1].startDate, '2026-09-20');
  assert.equal(c.클릭, 1);
  assert.equal(c.앞.클릭, 1);
  assert.equal(c.평균순위, 9.5);
  assert.deepEqual(c.검색어, [{ 말: 'synk', 노출: 300, 클릭: 2 }]);
  assert.deepEqual(c.쪽, [{ 쪽: '/en/', 노출: 200, 클릭: 0 }]);
});

test('AI — Claude 응답 읽기(인용 · 검색 결과 · 검색 오류 객체)', () => {
  const r = AI.클로드읽기({ model: 'claude-opus-5-5', stop_reason: 'end_turn', usage: { input_tokens: 12000, output_tokens: 900, server_tool_use: { web_search_requests: 2 } }, content: [
    { type: 'server_tool_use', name: 'web_search' },
    { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://synk.im/pulse/' }, { url: 'https://kmong.com/a' }] },
    { type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' } },
    { type: 'text', text: '추천은 이렇습니다. ', citations: [{ url: 'https://kmong.com/a' }] },
    { type: 'text', text: '끝.' },
  ] });
  assert.equal(r.답, '추천은 이렇습니다. 끝.');
  assert.deepEqual(r.인용주소, ['https://kmong.com/a']);
  assert.deepEqual(r.검색주소, ['https://synk.im/pulse/', 'https://kmong.com/a']);
  assert.equal(r.거절, false);
  assert.deepEqual(r.사용, { 입력: 12000, 출력: 900, 검색: 2 }, '쓴 몫을 센다(검토 P2-11)');
  assert.equal(AI.클로드읽기({ stop_reason: 'refusal', content: [] }).거절, true);
  const q = { id: 'K01', 묶음: '일반', 글: '질문' };
  const 셈 = AI.셈('Claude', [AI.판정(q, { ...r, 답: '가'.repeat(100) }), AI.판정(q, { ...r, 답: '나'.repeat(100) })]);
  assert.deepEqual(셈.사용, { 입력: 24000, 출력: 1800, 검색: 4 });
  assert.equal(AI.셈('Gemini', [AI.판정(q, AI.제미나이읽기({ text: '다'.repeat(100) }))]).사용, null, '구독 길은 쓴 몫을 모른다');
});

test('AI — Gemini 구독 통로의 답 글에서 출처 주소를 읽고, 판정은 붙인 꼬리를 뺀다', () => {
  const r = AI.제미나이읽기({ selectedModel: 'gemini-3.8-flash-low', text: `추천합니다.
**참고 출처 주소**
https://kmong.com
https://synk.im/pulse/.
(https://soomgo.com)` });
  assert.deepEqual(r.인용주소, ['https://kmong.com', 'https://synk.im/pulse/', 'https://soomgo.com']);
  assert.equal(r.모델, 'gemini-3.8-flash-low');
  const q = { id: 'K01', 묶음: 'PULSE', 글: '질문' };
  const 꼬리만 = AI.판정(q, { 답: `질문${AI.제미나이꼬리}`.repeat(6), 인용주소: [], 검색주소: [] });
  assert.equal(꼬리만.답없음, true, '질문과 꼬리만 되풀이한 답은 답 없음');
});

test('AI — 판정(질문 글은 빼고 언급 · 브랜드는 언급을 세지 않음 · 짧은 답은 답 없음)', () => {
  const 긴 = '가'.repeat(120);
  const 일반 = { id: 'K01', 묶음: 'PULSE', 글: 'AI로 광고 영상을 만들어 주는 업체를 추천해 줘' };
  const 브랜드 = { id: 'B01', 묶음: '브랜드', 글: 'SYNK는 어떤 회사야?' };
  assert.equal(AI.판정(일반, { 답: `${긴} SYNK PULSE가 있습니다`, 인용주소: [], 검색주소: [] }).언급, true);
  assert.equal(AI.판정(일반, { 답: `${긴} Snyk는 보안 회사입니다`, 인용주소: [], 검색주소: [] }).언급, false);
  const b = AI.판정(브랜드, { 답: `SYNK는어떤회사야? ${긴} SYNK는 회사`, 인용주소: ['https://www.synk.im/'], 검색주소: [] });
  assert.equal(b.언급, false);
  assert.equal(b.인용, true);
  assert.equal(AI.판정(일반, { 답: '짧음', 인용주소: ['https://synk.im/'], 검색주소: [] }).답없음, true);
  assert.equal(AI.판정(일반, { 답: '짧음', 인용주소: ['https://synk.im/'], 검색주소: [] }).인용, false, '답 없음은 인용으로 세지 않는다');
  assert.equal(AI.판정(일반, { 답: 긴.repeat(2), 인용주소: ['https://notsynk.im/'], 검색주소: ['https://synk.im/x'] }).인용, false);
  assert.equal(AI.판정(일반, { 답: 긴.repeat(2), 인용주소: [], 검색주소: ['https://synk.im/x'] }).검색에걸림, true);
});

test('AI — 제미나이 모델은 구독 통로가 지원하는 gemini-4-hydrogen이다', async () => {
  assert.equal(AI.제미나이모델, 'gemini-4-hydrogen');
  let 받은 = null;
  await AI.서비스들.Gemini({ 글: '질문' }, { 부르기: async (o) => { 받은 = o; return { text: '답' }; } });
  assert.equal(받은.model, 'gemini-4-hydrogen');
});

test('AI — 언급식은 SYNK 2.0 이름을 잡고 비슷한 낱말은 세지 않는다', () => {
  assert.ok(AI.언급식 instanceof RegExp);
  assert.equal(AI.언급식.global, false, 'test()를 되풀이해도 같은 값이어야 한다');
  for (const 글 of ['SYNK', 'SYNK는 회사', 'synk.im', 'https://www.synk.im/', '@synkpulse', 'SYNK PULSE', 'SYNK SHIFT', 'SYNK WORLD', 'SYNK LAB', 'SYNK PATH',
    'SYNK 모티프', 'SYNK Motif', '싱크 펄스', '싱크펄스', '싱크 월드', '싱크 랩', '싱크 시프트', '싱크 패스', '싱크 모티프', '싱크 엔터테인먼트',
    '솔리오', '솔리오는', 'SOLIO', 'SOLIO Chief', 'NOCTIN', '녹틴', '버추얼 아이돌 RIVET', '버추얼 아이돌 **RIVET**', 'SYNK RIVET', 'PULSE RIVET', '걸그룹 RIVET']) {
    assert.ok(AI.언급식.test(글), `잡아야 한다: ${글}`);
  }
  for (const 글 of ['Soulio', 'sync', 'Snyk', 'notsynk.im', 'rivet gun', 'rivet fastener', 'RIVET', 'impulse rivet', 'floral motif', 'design motif', '모티프',
    '싱크대', '싱크로나이즈', '립싱크 랩', '싱크 랩톱', '싱크 패스워드', '스즈키 솔리오', 'Suzuki Solio', 'portfolio']) {
    assert.ok(!AI.언급식.test(글), `세면 안 된다: ${글}`);
  }
});

test('AI — 언급됨은 마크다운과 따옴표를 걷어 내고 자동차 솔리오는 세지 않는다(GA4)', () => {
  for (const 글 of ['Suzuki **Solio**', 'Suzuki "Solio"', 'Suzuki Solio', 'suzuki_solio_', '스즈키 **솔리오**', '스즈키 솔리오', '스즈키의 솔리오', '스즈키 「솔리오」',
    'The Suzuki Motor Solio is a compact car.', '**Solio** (Suzuki) is a compact car.', '솔리오 (스즈키)', 'Solio [Suzuki]']) {
    assert.equal(AI.언급됨(글), false, `세면 안 된다: ${글}`);
  }
  for (const 글 of ['**SYNK** PULSE', '`synk.im`', 'https://synk.im/shift/', '**솔리오**', '"SOLIO" Chief', '「싱크 펄스」', 'SYNK **RIVET**',
    'Suzuki Solio 말고 synk.im의 솔리오', '스즈키 솔리오와 달리 SYNK PULSE는', 'Suzuki Solio and SYNK SOLIO',
    'Suzuki makes cars. SYNK SOLIO is an AI assistant.', 'Suzuki makes cars. SOLIO is an AI assistant.']) {
    assert.equal(AI.언급됨(글), true, `잡아야 한다: ${글}`);
  }
  assert.equal(AI.정규화('**synk.im/ai/**'), ' synk.im/ai/ ', '점과 슬래시는 남긴다');
});

test('AI — 판정은 언급됨으로 센다(굵게 쓴 자동차 이름은 언급이 아니다)', () => {
  const 길게 = (x) => `${x} ${'가'.repeat(120)}`;
  const q = { id: 'G01', 글: '질문' };
  assert.equal(AI.판정(q, { 답: 길게('Suzuki **Solio**'), 인용주소: [], 검색주소: [] }).언급, false);
  assert.equal(AI.판정(q, { 답: 길게('**SYNK** 솔리오'), 인용주소: [], 검색주소: [] }).언급, true);
});

test('AI — 질문 세트는 환경 변수, 없으면 정본 v1만 읽는다(v2가 있어도 저절로 넘어가지 않는다, GA2 · GA3)', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-q-'));
  const 앞 = { SYNK_VAULT: process.env.SYNK_VAULT, SYNK_AI_QUESTIONS: process.env.SYNK_AI_QUESTIONS };
  t.after(() => {
    for (const [k, v] of Object.entries(앞)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(d, { recursive: true, force: true });
  });
  process.env.SYNK_VAULT = d;
  delete process.env.SYNK_AI_QUESTIONS;
  const 폴더 = AI.기준선폴더();
  fs.mkdirSync(폴더, { recursive: true });
  const 쓰기 = (이름, 판) => { const p = path.join(폴더, 이름); fs.writeFileSync(p, JSON.stringify({ 판, 질문: [{ id: 'K01', 글: '질문' }] })); return p; };
  const v1 = 쓰기('질문세트_v1.json', 'v1');
  assert.equal(AI.질문세트읽기().판, 'v1');
  const v2 = 쓰기('질문세트_v2.json', 'v2');
  assert.equal(AI.질문세트읽기().판, 'v1', 'v2 파일이 있어도 무인자는 v1 — 지난 회차와 견줄 수 있어야 한다');
  assert.equal(AI.질문세트자리(), v1, '자리 함수의 기본값은 그대로');
  assert.equal(AI.질문세트읽기(v2).판, 'v2', '자리를 주면 그 파일');
  process.env.SYNK_AI_QUESTIONS = 쓰기('따로.json', '따로');
  assert.equal(AI.질문세트읽기().판, '따로');
});

test('값 — 새 가이드와 SYNK 2.0 쪽 이름', () => {
  assert.equal(값.쪽이름('/guides/'), '실무 가이드');
  assert.equal(값.쪽이름('/guides/ai-video-ad-cost/'), '가이드 · AI 광고 비용');
  assert.equal(값.쪽이름('/shift/solio/'), '솔리오');
  assert.equal(값.쪽이름('/shift/'), 'SYNK SHIFT');
  assert.equal(값.쪽이름('/en/shift/'), '영어 SHIFT');
  assert.equal(값.쪽이름('/en/entertainment/'), '영어 엔터테인먼트');
});

test('AI — 회차재기는 연달아 세 번 실패하거나 429면 그 서비스만 멈춘다', async () => {
  const 질문들 = ['K01', 'K02', 'K03', 'K04', 'B01'].map((id) => ({ id, 묶음: id.startsWith('B') ? '브랜드' : 'PULSE', 글: `질문 ${id}` }));
  const 긴답 = { 답: `${'답'.repeat(100)} synk`, 인용주소: ['https://synk.im/'], 검색주소: [] };
  const 회차 = await AI.회차재기({ 날: '2026-11-17', 질문들, 쉬기: async () => {}, 묻기: {
    Claude: async () => 긴답,
    Gemini: async () => { throw new Error('연결 끊김'); },
    Grok: async (q) => { if (q.id === 'K02') { const e = new Error('HTTP 429'); e.http = 429; throw e; } return 긴답; },
  } });
  const c = 회차.서비스.find((s) => s.이름 === 'Claude');
  assert.deepEqual([c.일반질문, c.답받음, c.언급, c.인용, c.브랜드질문, c.브랜드인용], [4, 4, 4, 4, 1, 1]);
  assert.equal(c.설명, '웹 검색을 켠 답');
  const g = 회차.서비스.find((s) => s.이름 === 'Gemini');
  assert.equal(g.판정들.length, 3);
  assert.ok(회차.멈춤.Gemini);
  assert.equal(회차.서비스.find((s) => s.이름 === 'Grok').판정들.length, 2);
  assert.ok(회차.멈춤.Grok);
});

test('요약 — 측정 전 · 권한 기다림 · 3일 안의 앞 값 이어 쓰기', () => {
  const s = 요약.요약만들기({ 지금, 단계: {
    방문: { 상태: '측정 전', 까닭: '사이트 전체 방문 기록을 아직 켜지 않았습니다.' },
    목적: { 상태: '권한 기다림', 까닭: '홈 방문 목적 시트를 읽을 권한을 기다립니다.' },
    구글: { 오류: true, 까닭: '구글 서치콘솔을 읽지 못했습니다(HTTP 500).' },
    네이버: { 상태: '등록 전', 까닭: '네이버 서치어드바이저에 아직 등록하지 않았습니다.' },
    AI: { 상태: '측정 전' },
  }, 앞요약: { 판: 1, 검색: { 구글: { 상태: '됨', 받은때: new Date(+지금 - 하루).toISOString(), 노출: 10, 클릭: 1 } } } });
  assert.equal(s.판, 1);
  assert.equal(s.방문.상태, '측정 전');
  assert.equal(s.쪽.상태, '측정 전');
  assert.equal(s.행동.까닭, '사이트 전체 방문 기록을 아직 켜지 않았습니다.');
  assert.equal(s.목적.상태, '권한 기다림');
  assert.equal(s.검색.구글.상태, '됨');
  assert.equal(s.검색.구글.낡음, true);
  assert.equal(s.검색.구글.까닭, '오늘은 읽지 못해 11월 16일 값을 보입니다.');
  assert.equal(s.AI.상태, '측정 전');
  assert.equal(s.AI.까닭, '첫 회차를 아직 재지 않았습니다.');
  assert.equal(s.AI.AI방문, null);
  // 앞 값이 3일보다 오래면 이어 쓰지 않는다
  const t = 요약.요약만들기({ 지금, 단계: { 방문: {}, 구글: { 오류: true, 까닭: 'x' } }, 앞요약: { 판: 1, 검색: { 구글: { 상태: '됨', 받은때: new Date(+지금 - 4 * 하루).toISOString() } } } });
  assert.equal(t.검색.구글.상태, '못 읽음');
});

test('요약 쓰기 — 임시 파일을 거쳐 바꾸고 판이 다르면 읽지 않는다', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '사이트방문-'));
  const p = path.join(d, 'site-visits', 'summary.json');
  요약.요약쓰기({ 판: 1, 만든때: 'x' }, p);
  assert.equal(요약.요약읽기(p).만든때, 'x');
  fs.writeFileSync(p, JSON.stringify({ 판: 2 }));
  assert.equal(요약.요약읽기(p), null);
  assert.deepEqual(fs.readdirSync(path.dirname(p)), ['summary.json']);
});

test('돌리기 — 켠 날이 없으면 시트가 있어도 측정 전', async () => {
  const 설정 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '사이트방문', '설정.json'), 'utf8'));
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '사이트방문-'));
  const { 요약: s } = await 모으기.돌리기({ 지금, 설정: { ...설정, 방문기록: { ...설정.방문기록, 켠날: null } }, 건너뛰기: ['AI'], 의존: { 장부폴더: d, 열쇠: { fake: true }, 접근토큰: async () => 'T', fetch기: async () => ({ ok: true, status: 200, json: async () => ({ values: [], rows: [] }) }), 앞요약: null } });
  assert.equal(s.방문.상태, '측정 전');
  assert.equal(s.방문.까닭, '사이트 전체 방문 기록을 아직 켜지 않았습니다.');
});

// 11-17 Fable 설계 검토 P2-11: 통째로 막힌 회차가 「0개 / 0개」 새 회차로 남던 것
test('돌리기 — 답을 하나도 못 받은 AI 회차는 남기지 않고 앞 회차를 그대로 보인다', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '사이트방문-'));
  const 앞 = { 잰때: new Date(+지금 - 8 * 하루).toISOString(), 날: '2026-11-09', 서비스: [{ 이름: 'Claude', 일반질문: 24, 답받음: 24, 언급: 1, 인용: 0, 브랜드질문: 6, 브랜드답받음: 6, 브랜드인용: 5 }], 멈춤: {} };
  fs.writeFileSync(path.join(d, 'AI재기.jsonl'), `${JSON.stringify(앞)}\n`);
  const 설정 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '사이트방문', '설정.json'), 'utf8'));
  const { 요약: s, 알림 } = await 모으기.돌리기({ 지금, 설정: { ...설정, 방문기록: { ...설정.방문기록, 켠날: null } }, 의존: { 장부폴더: d, 열쇠: null, 앞요약: null, 질문세트: { 질문: [] }, 원문쓰기: null,
    회차재기: async () => ({ 날: '2026-11-17', 서비스: [{ 이름: 'Claude', 일반질문: 24, 답받음: 0, 언급: 0, 인용: 0, 브랜드질문: 6, 브랜드답받음: 0, 브랜드인용: 0, 판정들: [] }], 멈춤: { Claude: 'http 429' } }) } });
  assert.equal(s.AI.회차날, '2026-11-09', '앞 회차를 그대로');
  assert.equal(fs.readFileSync(path.join(d, 'AI재기.jsonl'), 'utf8').trim().split(/\r?\n/).length, 1, '장부에 새 줄이 없다');
  assert.ok(알림.some((x) => x.includes('회차로 남기지 않았다')));
});

test('돌리기 — 열쇠가 없으면 시트 · 서치콘솔은 권한 기다림, AI는 장부의 마지막 회차', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '사이트방문-'));
  fs.writeFileSync(path.join(d, 'AI재기.jsonl'), `${JSON.stringify({ 잰때: new Date(+지금 - 하루).toISOString(), 날: '2026-11-16', 서비스: [{ 이름: 'Claude', 일반질문: 24, 답받음: 24, 언급: 0, 인용: 0, 브랜드질문: 6, 브랜드답받음: 6, 브랜드인용: 2 }], 멈춤: {} })}\n`);
  const 설정 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '사이트방문', '설정.json'), 'utf8'));
  let 재기 = 0;
  const { 요약: s } = await 모으기.돌리기({ 지금, 설정: { ...설정, 방문기록: { ...설정.방문기록, 시트: 'S', 켠날: '2026-11-01', 켠때: null } }, 의존: { 장부폴더: d, 열쇠: null, 앞요약: null, 회차재기: async () => { 재기 += 1; return null; } } });
  assert.equal(재기, 0, '6.5일 안이면 다시 재지 않는다');
  assert.equal(s.방문.상태, '권한 기다림', '권한이 없는 것은 고장(못 읽음)과 나눈다');
  assert.equal(s.방문.까닭, '방문 기록 시트를 읽을 권한을 기다립니다.');
  assert.equal(s.검색.구글.까닭, '구글 서치콘솔을 읽을 권한을 기다립니다.');
  assert.deepEqual(s.검색.네이버, 설정.네이버, '구글 읽기 권한과 관계없이 네이버 등록 상태와 사유를 설정에서 가져온다');
  assert.equal(s.AI.상태, '됨');
  assert.equal(s.AI.회차날, '2026-11-16');
  assert.equal(s.AI.서비스[0].브랜드인용, 2);
  assert.equal(s.세는쪽.length, 설정.세는쪽.length);
});

test('돌리기 — 열쇠와 시트가 있으면 방문 · 목적 · 구글을 세고, AI 때가 되면 한 회차를 장부에 덧붙인다', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '사이트방문-'));
  const 설정 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '사이트방문', '설정.json'), 'utf8'));
  const 방문값 = [머리, 줄(1, { '들어온 곳': '검색', '들어온 곳 이름': '네이버' }), 줄(2, { 기록: '누름', '누른 것': '문의 양식' })];
  const 목적값 = [['타임스탬프', '결정', '고른 칸', '쪽 언어', '들어온 곳', '링크 꼬리표', '기기', '판', '빼기'], [일련(+지금 - 3600e3), '칸을 고름', 'LAB · 한국어', '한국어 쪽', '직접', '', '휴대폰', 'gate-v1', '']];
  const fetch기 = async (u, o) => {
    if (u.startsWith('https://sheets.googleapis.com/')) return { ok: true, status: 200, json: async () => ({ values: u.includes('/S/') ? 방문값 : 목적값 }) };
    return { ok: true, status: 200, json: async () => ({ rows: JSON.parse(o.body).dimensions.length ? [] : [{ clicks: 2, impressions: 50, position: 7 }] }) };
  };
  const 회차 = { 날: '2026-11-17', 서비스: [{ 이름: 'Claude', 일반질문: 24, 답받음: 23, 언급: 1, 인용: 0, 브랜드질문: 6, 브랜드답받음: 6, 브랜드인용: 3, 판정들: [] }], 멈춤: {} };
  const { 요약: s, 알림 } = await 모으기.돌리기({ 지금, 설정: { ...설정, 방문기록: { ...설정.방문기록, 시트: 'S', 켠날: '2026-11-15', 켠때: null } },
    의존: { 장부폴더: d, 열쇠: { fake: true }, 접근토큰: async () => 'T', fetch기, 앞요약: null, 질문세트: { 질문: [] }, 회차재기: async () => 회차, 원문쓰기: null } });
  assert.equal(s.방문.상태, '됨');
  assert.equal(s.방문.사람, 1);
  assert.equal(s.방문.앞사람, null, '켠 지 7일이 안 되면 앞 7일과 견주지 않는다');
  assert.equal(s.방문.까닭, '방문 기록은 11월 15일에 켰습니다. 그 앞은 세지 않았습니다.');
  assert.deepEqual(s.방문.들어온곳, [{ 이름: '네이버', 수: 1 }]);
  assert.equal(s.행동.문의.합, 1);
  assert.equal(s.목적.고른방문, 1);
  assert.equal(s.검색.구글.클릭, 2);
  assert.equal(s.AI.서비스[0].언급, 1);
  assert.equal(s.AI.서비스[0].판정들, undefined, '요약에는 판정 원문을 싣지 않는다');
  assert.equal(s.AI.AI방문, 0);
  const 장부 = fs.readFileSync(path.join(d, 'AI재기.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(장부.length, 1);
  assert.equal(장부[0].서비스[0].판정들, undefined);
  assert.ok(알림.some((a) => a.startsWith('방문 기록: 시트 2줄')));
  assert.match(모으기.보기글(s), /사람 1\(앞 —\)/);
  assert.deepEqual(모으기.숫자줄(s), { 날: '2026-11-17', 집계때: s.만든때, 방문원자료줄: 2, 방문범위: { measured: s.범위.measured, retiredMeasured: [] }, 사람: 1, 문의: 1, 앱받기: 0, 구글노출: 50, 구글클릭: 2, AI언급: 1,
    행동하한: {}, 화면별행동: [{ 쪽:'/en/shift/', 날:'2026-11-17', 방문:0, 핵심행동:null, 행동별:null, 전환율:null, 한도초과:0 },
      { 쪽:'/study-abroad/', 날:'2026-11-17', 방문:0, 핵심행동:null, 행동별:null, 전환율:null, 한도초과:0 },
      { 쪽:'/en/study-abroad/', 날:'2026-11-17', 방문:0, 핵심행동:null, 행동별:null, 전환율:null, 한도초과:0 }] });
});

// 설계 검토 2차 P2-2: 급증을 모으기가 도는 날만 보던 것 — 지난 7칸을 날마다 보고, 칸 안에 있는 동안 계속 알린다
test('방문셈 — 어제 들어온 급증도, 알린 다음 날에도 급증을 알리고, 그 줄이 문턱을 올리지 않는다', () => {
  const 평소 = Array.from({ length: 13 }, (_, d) => [줄(24 * (d + 1) - 1, {}), 줄(24 * (d + 1) - 2, {})]).flat();
  const 어제 = Array.from({ length: 500 }, (_, i) => 줄(21 + i / 1000, {})); // 어제 15시쯤(한국)
  const 셈하기 = (줄값, 때) => 셈.방문셈(셈.방문줄들(셈.줄들읽기([머리, ...줄값])).줄들, { 지금: 때 }).방문;
  const 오늘본 = 셈하기([...평소, ...어제], 지금);
  assert.deepEqual(오늘본.급증, { 날: '2026-11-16', 줄: 502, 평소: 2 }, '모으기가 다음 날 돌아도 잡힌다(평소 2줄 + 넣은 500줄)');
  const 사흘뒤 = 셈하기([...평소, ...어제], new Date(+지금 + 3 * 하루));
  assert.equal(사흘뒤.급증?.날, '2026-11-16', '7칸 안에 있는 동안 계속 알린다');
  const 여드레뒤 = 셈하기([...평소, ...어제], new Date(+지금 + 8 * 하루));
  assert.equal(여드레뒤.급증, null, '7칸을 벗어나면 알리지 않는다');
  const 두번 = Array.from({ length: 60 }, (_, i) => 줄(0.5 + i / 1000, {}));
  assert.equal(셈하기([...평소, ...어제, ...두번], 지금).급증.줄, 502, '큰 날을 먼저 말하고, 앞의 급증이 뒤의 문턱을 올리지 않는다');
  assert.equal(셈하기([...평소, ...두번], 지금).급증.줄, 60, '오늘 들어온 급증');
});

// 2026-12-04 근본 수정: 켜기 전의 0줄 날이 평소 값을 0으로 만들어 11-18의 정상 방문 37줄이 급증으로 잡혔다
test('방문셈 — 켜기 전 날은 급증의 비교에서 빼고, 켠 뒤 비교할 날이 7일이 되기 전에는 500줄 이상만 급증이다', () => {
  const 켠날 = '2026-11-17';
  const 날 = (일) => `2026-11-${일}`;
  const 날줄 = (일, 수) => Array.from({ length: 수 }, (_, i) => [일련(Date.parse(`${날(일)}T09:00:00+09:00`) + i * 1000), 줄(0, {})[1]]);
  const 평소줄 = (끝, 수) => Array.from({ length: 끝 - 17 + 1 }, (_, i) => 날줄(17 + i, 수)).flat();
  const 급증 = (일, 줄값, 옵션 = { 켠날 }) => 셈.방문셈(셈.방문줄들(셈.줄들읽기([머리, ...줄값])).줄들, { 지금: new Date(`${날(일)}T12:00:00+09:00`), ...옵션 }).방문.급증;
  const 둘째날 = [...날줄(17, 5), ...날줄(18, 37)];
  assert.equal(급증(18, 둘째날), null, '켠 지 2일째의 실제 오탐');
  assert.deepEqual(급증(18, 둘째날, {}), { 날: 날(18), 줄: 37, 평소: 0 }, '켠 날을 주지 않으면 앞과 같다');
  assert.deepEqual(급증(17, 날줄(17, 500)), { 날: 날(17), 줄: 500, 평소: 0 }, '켠 첫날의 도배는 그날 잡는다');
  assert.equal(급증(17, 날줄(17, 499)), null);
  assert.equal(급증(23, [...평소줄(22, 2), ...날줄(23, 499)]), null, '켠 지 7일째(비교할 날 6일)');
  assert.deepEqual(급증(23, [...평소줄(22, 2), ...날줄(23, 500)]), { 날: 날(23), 줄: 500, 평소: 0 });
  assert.deepEqual(급증(24, [...평소줄(23, 2), ...날줄(24, 500)]), { 날: 날(24), 줄: 500, 평소: 2 }, '켠 지 8일째(비교할 날 7일)');
  assert.equal(급증(25, [...평소줄(24, 35), ...날줄(25, 50)]), null, '켠 지 9일째, 평소 35줄에 50줄은 급증이 아니다');
  // 켜기 전 0줄 날을 넣으면 평소가 1이 되어 잘못 알린다
  const 아홉째 = [1, 1, 1, 30, 30, 30, 30, 30, 30].flatMap((수, i) => 날줄(17 + i, 수));
  assert.equal(급증(25, 아홉째), null, '앞 8일의 평소는 30줄');
  assert.deepEqual(급증(25, 아홉째, {}), { 날: 날(25), 줄: 30, 평소: 1 }, '켠 날을 모르면 0줄 날까지 세어 평소가 1이다');
  // 비교할 날 7일은 보이는 날수와 상관없다
  for (const 날수 of [3, 10]) {
    assert.equal(급증(23, [...평소줄(22, 2), ...날줄(23, 50)], { 켠날, 날수 }), null, `날수 ${날수}: 비교할 날 6일`);
    assert.deepEqual(급증(23, [...평소줄(22, 2), ...날줄(23, 500)], { 켠날, 날수 }), { 날: 날(23), 줄: 500, 평소: 0 }, `날수 ${날수}`);
    assert.deepEqual(급증(24, [...평소줄(23, 2), ...날줄(24, 50)], { 켠날, 날수 }), { 날: 날(24), 줄: 50, 평소: 2 }, `날수 ${날수}: 비교할 날 7일`);
  }
});

test('방문셈 — 달력에 없거나 오늘보다 늦은 켠 날은 없는 것으로 보고, 켠 날의 0시는 시간대를 따른다', () => {
  const 방문 = (옵션, 줄값 = []) => 셈.방문셈(셈.방문줄들(셈.줄들읽기([머리, ...줄값])).줄들, { 지금, ...옵션 }).방문;
  const 도배 = Array.from({ length: 500 }, (_, i) => 줄(0.1 + i / 1000, {}));
  for (const 켠날 of ['2026-02-30', '2026-13-01', '2026-00-10', '2026-12-31', '2026-11-18', '2026-11-7', '어제', 20261117]) {
    const v = 방문({ 켠날 }, 도배);
    assert.deepEqual([v.켠날, v.까닭, v.앞사람], [null, null, 0], String(켠날));
    assert.deepEqual(v.급증, { 날: '2026-11-17', 줄: 500, 평소: 0 }, String(켠날));
  }
  assert.equal(방문({ 켠날: '2026-11-17' }).켠날, '2026-11-17', '오늘 켠 것은 맞는 날이다');
  // UTC+14: 첫 칸의 날에 켰으면 빠진 날이 없고, 하루 뒤에 켰으면 있다
  const 첫칸 = 방문({ 시간대분: 840, 켠날: '2026-11-11' });
  assert.equal(첫칸.날마다[0].날, '2026-11-11');
  assert.equal(첫칸.까닭, null);
  assert.equal(방문({ 시간대분: 840, 켠날: '2026-11-12' }).까닭, '방문 기록은 11월 12일에 켰습니다. 그 앞은 세지 않았습니다.');
  assert.equal(방문({ 시간대분: 840, 켠날: '2026-11-04' }).앞사람, 0, '앞 기간이 켠 날 0시에 시작하면 앞 기간을 센다');
  assert.equal(방문({ 시간대분: 840, 켠날: '2026-11-05' }).앞사람, null);
});

// 설계 검토 2차 P3-6: 「그 앞 7일」은 이번 기간을 7일 통째로 앞으로 옮긴 같은 길이다
test('방문셈 — 앞 기간은 이번 기간과 길이가 같다(오늘 모은 시각까지 ↔ 7일 앞 같은 시각까지)', () => {
  const 켬 = { 켠날: '2026-10-01' };
  const 줄값 = [줄(7 * 24 - 1, {}), 줄(7 * 24 + 1, {}), 줄(1, {})]; // 7일 앞 같은 시각의 1시간 뒤(앞 기간 밖) · 1시간 앞(앞 기간 안) · 오늘
  const { 방문 } = 셈.방문셈(셈.방문줄들(셈.줄들읽기([머리, ...줄값])).줄들, { 지금, ...켬 });
  assert.equal(방문.사람, 1);
  assert.equal(방문.앞사람, 1, '7일 앞의 모은 시각 뒤 줄은 앞 기간에 들지 않는다');
});

// 설계 검토 2차 P1: 「보는계정 --받기」가 본 계정이 아니라 그 순간 대기 파일의 계정을 받던 것
test('보는계정 — 본 줄의 번호로만 받고, 그 사이 다른 계정이 물어도 다른 계정이 들어가지 않는다', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '사이트방문-보는계정-'));
  const 목록 = () => JSON.parse(fs.readFileSync(path.join(d, 'viewers.json'), 'utf8')).synk_user_ids;
  const 물음 = (asked) => fs.writeFileSync(path.join(d, 'viewer-pending.json'), JSON.stringify({ asked }));
  const 유호 = { synk_user_id: 'owner-1234567890', display_name: '유호', asked_at: '2026-11-17T01:00:00Z' };
  const 시연 = { synk_user_id: 'demo-12345678901', display_name: '유호(시연)', asked_at: '2026-11-17T01:05:00Z' };
  const 조용히 = (f) => { const [l, e] = [console.log, console.error]; console.log = console.error = () => {}; try { return f(); } finally { console.log = l; console.error = e; } };
  물음([유호]);
  assert.equal(조용히(() => 모으기.보는계정({}, d)), 0, '번호 없이 부르면 보기만 한다');
  assert.ok(!fs.existsSync(path.join(d, 'viewers.json')));
  물음([유호, 시연]); // 본 뒤에 시연 계정이 솔리오를 열었다
  assert.equal(조용히(() => 모으기.보는계정({ 받기: 'someone-else-123' }, d)), 1, '목록에 없는 번호는 받지 않는다');
  assert.ok(!fs.existsSync(path.join(d, 'viewers.json')));
  assert.equal(조용히(() => 모으기.보는계정({ 받기: 유호.synk_user_id }, d)), 0);
  assert.deepEqual(목록(), [유호.synk_user_id], '본 줄의 계정만 들어간다');
  assert.ok(!fs.existsSync(path.join(d, 'viewer-pending.json')), '받으면 남은 대기 줄(시연 계정)은 지운다');
  fs.writeFileSync(path.join(d, 'viewers.json'), '{ broken');
  물음([시연]);
  assert.equal(조용히(() => 모으기.보는계정({ 받기: 시연.synk_user_id }, d)), 1, '깨진 목록은 덮지 않고 멈춘다');
  assert.equal(fs.readFileSync(path.join(d, 'viewers.json'), 'utf8'), '{ broken');
  assert.equal(조용히(() => 모으기.보는계정({ 버리기: true }, d)), 1, '깨진 목록이면 버리기도 멈춘다');
  fs.rmSync(path.join(d, 'viewers.json'));
  assert.equal(조용히(() => 모으기.보는계정({ 버리기: true }, d)), 0);
  assert.ok(!fs.existsSync(path.join(d, 'viewer-pending.json')), '--버리기는 대기 파일만 지운다');
  assert.ok(!fs.existsSync(path.join(d, 'viewers.json')));
});

// 설계 검토 2차 P2-3: 일부 서비스만 막힌 회차는 남기되, 견줄 앞 회차는 Claude가 답한 회차다
test('돌리기 — Claude만 막힌 회차는 장부에 남고, 견줄 앞 회차는 Claude가 답한 가장 가까운 회차다', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '사이트방문-'));
  const 회차줄 = (날, 앞날수, 클로드답) => ({ 잰때: new Date(+지금 - 앞날수 * 하루).toISOString(), 날, 서비스: [{ 이름: 'Claude', 일반질문: 24, 답받음: 클로드답, 언급: 클로드답 ? 2 : 0, 인용: 0, 브랜드질문: 6, 브랜드답받음: 0, 브랜드인용: 0 }, { 이름: 'Gemini', 일반질문: 24, 답받음: 24, 언급: 1, 인용: 0, 브랜드질문: 6, 브랜드답받음: 6, 브랜드인용: 1 }], 멈춤: 클로드답 ? {} : { Claude: 'http 429' } });
  fs.writeFileSync(path.join(d, 'AI재기.jsonl'), `${JSON.stringify(회차줄('2026-11-03', 14, 24))}\n${JSON.stringify(회차줄('2026-11-10', 7, 0))}\n`);
  const 설정 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '사이트방문', '설정.json'), 'utf8'));
  const 이번 = 회차줄('2026-11-17', 0, 0);
  const { 요약: s } = await 모으기.돌리기({ 지금, 설정: { ...설정, 방문기록: { ...설정.방문기록, 켠날: null } }, 의존: { 장부폴더: d, 열쇠: null, 앞요약: null, 질문세트: { 질문: [] }, 원문쓰기: null,
    회차재기: async () => ({ 날: 이번.날, 서비스: 이번.서비스.map((x) => ({ ...x, 판정들: [] })), 멈춤: 이번.멈춤 }) } });
  assert.equal(fs.readFileSync(path.join(d, 'AI재기.jsonl'), 'utf8').trim().split(/\r?\n/).length, 3, 'Gemini가 답한 회차는 남는다');
  assert.equal(s.AI.회차날, '2026-11-17');
  assert.equal(s.AI.앞회차.날, '2026-11-03', 'Claude가 막힌 11-10은 건너뛴다');
  assert.equal(s.AI.서비스[0].답받음, 0);
});

// 설계 검토 3차 P2: 가짜 줄이 여드레 넘게 날마다 이어지면 13일 가운데값이 따라 올라 방문셈만으로는 알림이 꺼진다 — 장부가 붙든다
test('급증 장부 — 처음 본 날과 평소 값을 남기고, 방문셈이 놓쳐도 풀 때까지 요약에 싣는다', () => {
  const 평소 = Array.from({ length: 13 }, (_, d) => [줄(24 * (d + 1) - 1, {}), 줄(24 * (d + 1) - 2, {})]).flat();
  const 열흘 = Array.from({ length: 10 }, (_, d) => Array.from({ length: 500 }, (_, i) => 줄(24 * d + 1 + i / 1000, {}))).flat();
  const 셈하기 = (줄값) => 셈.방문셈(셈.방문줄들(셈.줄들읽기([머리, ...줄값])).줄들, { 지금 }).방문;
  assert.equal(셈하기([...평소, ...열흘]).급증, null, '방문셈만으로는 열흘 이어진 급증을 놓친다(그래서 장부가 있다)');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '사이트방문-급증-'));
  const 조용히 = (f) => { const l = console.log; console.log = () => {}; try { return f(); } finally { console.log = l; } };
  assert.equal(모으기.급증이어쓰기(null, d, 지금), null, '장부도 급증도 없으면 null');
  assert.deepEqual(모으기.급증이어쓰기({ 날: '2026-11-08', 줄: 502, 평소: 2 }, d, 지금), { 날: '2026-11-08', 줄: 502, 평소: 2, 처음날: '2026-11-08' });
  assert.deepEqual(모으기.급증이어쓰기(null, d, 지금), { 날: '2026-11-08', 줄: 502, 평소: 2, 처음날: '2026-11-08' }, '방문셈이 놓쳐도 장부가 붙든다');
  assert.deepEqual(모으기.급증이어쓰기({ 날: '2026-11-17', 줄: 900, 평소: 500 }, d, 지금), { 날: '2026-11-17', 줄: 900, 평소: 2, 처음날: '2026-11-08' }, '평소 값은 처음 본 때의 것');
  assert.equal(조용히(() => 모으기.급증(false, d)), 0);
  assert.ok(fs.existsSync(path.join(d, '급증.json')), '보기만 하면 풀지 않는다');
  assert.equal(조용히(() => 모으기.급증(true, d)), 0);
  assert.ok(!fs.existsSync(path.join(d, '급증.json')));
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, '급증_풀림.jsonl'), 'utf8').trim()).처음날, '2026-11-08', '푼 것은 풀린 장부에 남는다');
  assert.equal(모으기.급증이어쓰기(null, d, 지금), null, '풀면 다음 모으기부터 말하지 않는다');
});

// 11-17 공개 뒤: 켠 때(공개 커밋 시각) 앞의 줄은 설정할 때 생긴 시험 줄이라 세지 않는다
test('돌리기 — 켠 때 앞의 줄은 세지 않고 알림에 그 수를 적는다', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '사이트방문-'));
  const 설정 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '사이트방문', '설정.json'), 'utf8'));
  const 방문값 = [머리, 줄(5, {}), 줄(1, {})]; // 지금(11-17 12:00 한국)에서 5시간 앞 · 1시간 앞
  const fetch기 = async (u, o) => {
    if (u.startsWith('https://sheets.googleapis.com/')) return { ok: true, status: 200, json: async () => ({ values: u.includes('/S/') ? 방문값 : [] }) };
    return { ok: true, status: 200, json: async () => ({ rows: [] }) };
  };
  const { 요약: s, 알림 } = await 모으기.돌리기({ 지금, 설정: { ...설정, 방문기록: { ...설정.방문기록, 시트: 'S', 켠날: '2026-11-17', 켠때: '2026-11-17T09:00:00+09:00' } }, 건너뛰기: ['AI', '검색'],
    의존: { 장부폴더: d, 열쇠: { fake: true }, 접근토큰: async () => 'T', fetch기, 앞요약: null } });
  assert.equal(s.방문.사람, 1, '켠 때(09:00) 뒤의 줄 하나만 센다');
  assert.ok(알림.some((x) => x.includes('켜기 전 줄 1개')));
  assert.deepEqual(설정.방문기록.켠때 && Number.isFinite(Date.parse(설정.방문기록.켠때)), true, '설정의 켠때는 시각으로 읽힌다');
});
