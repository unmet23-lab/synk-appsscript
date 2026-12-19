'use strict';
// 메일훑기의 답장 초안(방식 A)을 본다. 본문 뽑기, 초안 파싱, 대기열과 복구 파일, 시간 예산이다. 편지와 모델 답은 모두 가짜다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { AUTO, imp, tmp, write, 읽, 지금ms, 번들, 서버폴더, 맥, 응답, 가짜메일, 계정들 } = require('./lib/자동화서버판.cjs');

// ---------- 답장 초안(방식 A) ----------

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
const 평문파트 = (s) => ({ mimeType: 'text/plain', body: { data: b64(s) } });

test('답장 초안 본문뽑기: text/plain을 먼저 쓰고, 없으면 HTML을 안전하게 벗기며, 깊이 · 파트 · 256KB 상한과 민감 · 링크 가림을 지킨다', async () => {
  const { 본문뽑기 } = await imp('bin/메일훑기.mjs');
  const 둘다 = { mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/html', body: { data: b64('<p>HTML쪽</p>') } }, 평문파트('평문쪽 본문입니다')] };
  assert.equal(본문뽑기(둘다), '평문쪽 본문입니다');
  const html = '<html><head><title>T제목</title><style>.a{color:red}</style></head><body><script>alert("훔치기")</script><!-- 숨긴 주석 --><p>안녕하세요&nbsp;강연&amp;협업 &lt;제안&gt; &quot;12월&quot; &#39;초&#39; &#54620;</p><div>둘째 줄</div><script>끝없는 코드';
  const 웹 = 본문뽑기({ mimeType: 'text/html', body: { data: b64(html) } });
  assert.equal(웹, '안녕하세요 강연&협업 <제안> "12월" \'초\' 한\n둘째 줄');
  assert.doesNotMatch(웹, /훔치기|숨긴|color|T제목|끝없는/);
  assert.equal(본문뽑기({ mimeType: 'text/html', body: { data: b64('&amp;lt;b&amp;gt;') } }), '&lt;b&gt;', '&amp;는 한 번만 푼다');
  // 깊이: 5겹은 읽고, 15겹 아래는 읽지 않는다
  const 겹 = (n, 잎) => (n ? { mimeType: 'multipart/mixed', parts: [겹(n - 1, 잎)] } : 잎);
  assert.equal(본문뽑기(겹(5, 평문파트('얕은 본문'))), '얕은 본문');
  assert.equal(본문뽑기(겹(15, 평문파트('깊은 본문'))), '');
  // 파트 수: 50개까지만 본다
  const 많음 = 본문뽑기({ mimeType: 'multipart/mixed', parts: Array.from({ length: 80 }, (_, i) => 평문파트(`조각${i}`)) });
  assert.match(많음, /조각0\n조각1/);
  assert.doesNotMatch(많음, /조각49|조각79/);
  // 256KB: 첫 파트(공백 30만 자)가 예산을 다 쓰면 뒤 파트는 디코딩하지 않는다
  assert.equal(본문뽑기({ mimeType: 'multipart/mixed', parts: [평문파트('\n'.repeat(300_000)), 평문파트('꼬리표')] }), '');
  assert.equal(본문뽑기({ mimeType: 'multipart/mixed', parts: [평문파트('\n'.repeat(1000)), 평문파트('꼬리표')] }), '꼬리표');
  // 첨부는 읽지 않는다
  assert.equal(본문뽑기({ mimeType: 'multipart/mixed', parts: [{ ...평문파트('첨부 내용'), filename: 'a.txt' }, 평문파트('본문')] }), '본문');
  // 민감 · 링크 가림
  const 민감 = 본문뽑기(평문파트('강연 요청드립니다.\n인증번호 482913\n자료 https://evil.example.com/x?token=abc\n연락처 010-1234-5678\n> 인용된 옛 글'));
  assert.doesNotMatch(민감, /482913|evil\.example|token=abc|1234-5678|인용된/);
  assert.match(민감, /\[링크\]/);
  assert.match(민감, /\[전화\]/);
  assert.ok(본문뽑기(평문파트('가'.repeat(5000))).length <= 2000 + '…(잘림)'.length);
  assert.equal(본문뽑기(null), '');
});

test('답장 초안 요약파싱 GA2: 답장필요가 없으면 예전 꼴 그대로, 있으면 양의 정수 · 중복 제거 · 3건까지, 배열이 아니면 그 칸만 버리고 요약 · 중요는 지킨다', async () => {
  const { 요약파싱 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(요약파싱('{"요약":["a"],"중요":["b"]}'), { 요약: ['a'], 중요: ['b'] });
  assert.deepEqual(요약파싱('{"요약":["a"],"중요":[],"답장필요":[]}'), { 요약: ['a'], 중요: [] }, '빈 답장필요는 싣지 않는다');
  assert.deepEqual(요약파싱('{"요약":["a"],"중요":["b"],"답장필요":[3,1,3,0,-2,1.5,"2",null,7,9]}'), { 요약: ['a'], 중요: ['b'], 답장필요: [3, 1, 7] });
  assert.deepEqual(요약파싱('```json\n{"요약":["a"],"중요":[],"답장필요":[2]}\n```'), { 요약: ['a'], 중요: [], 답장필요: [2] });
  for (const bad of ['{"요약":["a"],"중요":["b"],"답장필요":2}', '{"요약":["a"],"중요":["b"],"답장필요":"1,2"}', '{"요약":["a"],"중요":["b"],"답장필요":null}', '{"요약":["a"],"중요":["b"],"답장필요":{"1":true}}']) {
    assert.deepEqual(요약파싱(bad), { 요약: ['a'], 중요: ['b'], 답장필요무시: true }, bad);
  }
  assert.throws(() => 요약파싱('{"요약":"a","중요":[],"답장필요":[1]}'), (e) => e.code === 'SUMMARY_INVALID', '요약 칸이 틀리면 여전히 형식 오류');
});

test('답장 초안 초안파싱: 후보표의 번호만 받고 계정 · 대상은 후보에서 가져오며, 세 겹으로 가리고 멱등이며, 깨진 답은 DRAFT_INVALID', async () => {
  const { 초안파싱 } = await imp('bin/메일훑기.mjs');
  const 표 = new Map([
    [1, { 번호: 1, 계정: 'a@x.com', 보낸곳: '김 <kim@example.com>', 제목: '강연 문의' }],
    [2, { 번호: 2, 계정: 'founder@synk.im', 보낸곳: 'x@seoul.go.kr', 제목: '비밀' }],
    [3, { 번호: 3, 계정: 'b@y.com', 보낸곳: 'jury@contest.org', 제목: '서류 보완' }],
  ]);
  const 본문 = '안녕하세요, 연락 주셔서 감사합니다.\n\n\n\n강연료는 [확인 필요]입니다.\n인증번호 482913\n입금 https://bank.example.com/pay?token=zz\n연락처 010-1234-5678\u0007';
  const 답 = JSON.stringify({ 초안: [
    { 번호: 1, 계정: 'evil@attacker.com', 대상: 'boss@attacker.com', 제목: '', 본문, 확인필요: ['강연료', '강연료', '희망 일정', 5, `인증번호 739102 ${'가'.repeat(80)}`] },
    { 번호: 1, 제목: '중복', 본문: '두 번째' },
    { 번호: 2, 제목: 'founder', 본문: '보내면 안 됨' },
    { 번호: 9, 제목: '없는 번호', 본문: '없음' },
    { 번호: 3, 제목: 'Re: 서류 보완 https://evil.example.com/a', 본문: Array.from({ length: 15 }, (_, i) => `줄${i}`).join('\n') },
  ] });
  const 결과 = 초안파싱(답, 표);
  assert.equal(결과.length, 2);
  const [가, 나] = 결과;
  assert.deepEqual([가.번호, 가.계정, 가.대상, 가.제목], [1, 'a@x.com', '김 <kim@example.com>', 'Re: 강연 문의'], '모델이 쓴 계정 · 대상은 믿지 않는다');
  assert.doesNotMatch(JSON.stringify(결과), /attacker|482913|739102|bank\.example|token=zz|1234-5678|evil\.example|founder|보내면/);
  assert.equal(가.본문.split('\n').filter((l) => !l).length, 1, '연속 빈 줄은 하나로');
  assert.match(가.본문, /^안녕하세요, 연락 주셔서 감사합니다\.\n\n강연료는 \[확인 필요\]입니다\./);
  assert.doesNotMatch(가.본문, /\u0007/);
  assert.deepEqual(가.확인필요.slice(0, 2), ['강연료', '희망 일정']);
  assert.equal(가.확인필요.length, 3);
  assert.ok(가.확인필요[2].length <= 60);
  assert.equal(나.제목, 'Re: 서류 보완 [링크]');
  assert.equal(나.본문.split('\n').length, 12, '12줄까지만');
  assert.ok(나.본문.endsWith('줄11…'), '줄 수로 잘리면 「…」를 붙인다');
  // 멱등: 결과를 다시 넣어도 같다
  const 다시 = 초안파싱(JSON.stringify({ 초안: 결과 }), 표);
  assert.deepEqual(다시, 결과);
  // 코드 울타리 · 앞뒤 안내문
  assert.equal(초안파싱('초안입니다.\n```json\n{"초안":[{"번호":3,"제목":"Re: 서류","본문":"보완 서류를 보내드리겠습니다."}]}\n```\n끝.', 표)[0].계정, 'b@y.com');
  // 가리고 나면 빈 본문은 버린다
  assert.deepEqual(초안파싱('{"초안":[{"번호":1,"본문":"https://x.example.com/a"},{"번호":3,"본문":"   "}]}', 표), []);
  for (const bad of ['', '그냥 평문 초안', '{"초안":[', '```json\n{"초안":[]}', '[{"번호":1,"본문":"x"}]', '{"초안":"x"}', '{"draft":[]}']) {
    assert.throws(() => 초안파싱(bad, 표), (e) => e.code === 'DRAFT_INVALID', bad);
  }
});

const 파일들글 = (d) => { let s = ''; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); s += e.isDirectory() ? 파일들글(f) : 읽(f); } return s; };
/** 가짜메일에 format=full 본문 조회를 더한다. 본문[id] = payload, 없음 = 404를 낼 id들. */
function 초안메일(편지, { 본문 = {}, 없음 = [] } = {}) {
  const g = 가짜메일(편지);
  const 전문 = [];
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.hostname === 'gmail.googleapis.com' && u.searchParams.get('format') === 'full') {
      const id = u.pathname.split('/').pop();
      전문.push({ id, auth: o.headers.authorization });
      if (없음.includes(id)) return 응답(404, { error: { code: 404 } });
      return 응답(200, { id, payload: 본문[id] || { mimeType: 'text/plain', body: { data: b64('') } } });
    }
    return g.fetch(url, o);
  };
  return { ...g, fetch, 전문 };
}
/** 두 계정 · 세 통(심사 서류 보완 · 광고 · 강연 의뢰) 세상과, 답장필요를 제목으로 고르는 가짜 요약. */
async function 초안세상(t, { 계정 = ['a@x.com', 'b@y.com'], 없음 = [] } = {}) {
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, 계정);
  const 편지 = {
    'rt-a@x.com': [{ id: 'a1', t: n - 50, from: '심사위원회 <office@contest.org>', subject: '공모전 서류 보완 요청', snippet: '12월 10일까지 보완 서류를 보내 주세요' }, { id: 'a2', t: n - 40, from: 'promo@store.com', subject: '연말 세일', snippet: '광고' }],
    'rt-b@y.com': [{ id: 'b1', t: n - 30, from: '김 <kim@example.com>', subject: '강연 의뢰드립니다', snippet: '내년 1월 강연 가능하실까요' }],
    'rt-founder@synk.im': [{ id: 'f1', t: n - 20, from: '손님 <lee@example.com>', subject: '비밀제목', snippet: '비밀본문' }],
  };
  const g = 초안메일(편지, {
    없음,
    본문: {
      a1: { mimeType: 'multipart/alternative', parts: [평문파트('안녕하세요. 제출하신 서류 중 사업자등록증이 빠졌습니다.\n12월 10일까지 회신 바랍니다.\n담당자 연락처 010-9876-5432'), { mimeType: 'text/html', body: { data: b64('<p>HTML</p>') } }] },
      b1: { mimeType: 'text/html', body: { data: b64('<p>내년 1월 15일 오후에 AI 교육 강연을 부탁드리고 싶습니다.</p><p>강연료는 협의 가능합니다. 인증코드 551234</p>') } },
    },
  });
  const 요약입력 = [], 초안입력 = [];
  const 요약 = async (x) => {
    const 목록 = JSON.parse(x);
    요약입력.push(목록);
    const 답장필요 = 목록.filter((m) => /서류|강연/.test(m.제목)).map((m) => m.번호);
    return JSON.stringify({ 요약: ['서류 보완 요청 1통, 강연 의뢰 1통, 광고 1통'], 중요: 목록.filter((m) => /서류|강연/.test(m.제목)).map((m) => `${m.계정}: ${m.제목} 답장 필요`), 답장필요 });
  };
  const 초안답 = (목록) => JSON.stringify({ 초안: 목록.map((m) => ({ 번호: m.번호, 계정: 'evil@attacker.com', 대상: 'boss@attacker.com', 제목: '', 본문: `안녕하세요.\n${m.제목} 관련 메일 잘 받았습니다.\n일정은 [확인 필요]입니다. 계좌 https://bank.example.com/x?token=t\n감사합니다.`, 확인필요: ['희망 일정'] })) });
  return { w, n, g, 요약, 요약입력, 초안입력, 초안답 };
}

test('답장 초안 E2E: 답장 필요 메일만 본문을 읽어 초안을 쓰고, 요약 파일과 [답장 초안] 무음 알림에 싣되 실행 기록에는 원문이 없다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const 초안생성 = async (x) => { const 목록 = JSON.parse(x); s.초안입력.push(목록); return s.초안답(목록); };
  const m = 맥(s.w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: s.g.fetch, 요약: s.요약, 초안생성 }) } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([r.status, r.detail.drafts, r.detail.draftsNotified, r.detail.notified, r.drafts, r.important], ['ok', 2, true, true, undefined, undefined]);
  assert.deepEqual(s.요약입력[0].map((x) => x.번호), [1, 2, 3], '요약 입력에 1부터 번호를 준다');
  assert.deepEqual(s.g.전문.map((x) => x.id).sort(), ['a1', 'b1'], '답장 필요 두 통만 본문을 읽는다');
  assert.deepEqual(s.g.전문.map((x) => x.auth).sort(), ['Bearer AT-rt-a@x.com', 'Bearer AT-rt-b@y.com'], '계정마다 제 토큰을 다시 쓴다');
  // 초안 입력: 정밀 본문이 들어가되 민감값은 가려졌다
  const 입력 = s.초안입력[0];
  assert.deepEqual(입력.map((x) => [x.번호, x.계정]), [[1, 'a@x.com'], [3, 'b@y.com']]);
  assert.match(입력[0].본문, /사업자등록증이 빠졌습니다/);
  assert.match(입력[1].본문, /AI 교육 강연/);
  assert.doesNotMatch(JSON.stringify(입력), /9876-5432|551234/);
  // 텔레그램: [중요 메일] 다음 [답장 초안]
  assert.equal(m.보낸.length, 2);
  assert.match(m.보낸[0], /^\[중요 메일\] 2026-12-05 10:00\n/);
  const 초안글 = m.보낸[1];
  assert.match(초안글, /^\[답장 초안\] 2026-12-05 10:00\n\n\[1\] a@x\.com → 심사위원회 <office@contest\.org>\n제목: Re: 공모전 서류 보완 요청\n확인 필요: 희망 일정\n안녕하세요\.\n/);
  assert.match(초안글, /\n\n\[2\] b@y\.com → 김 <kim@example\.com>\n제목: Re: 강연 의뢰드립니다\n/);
  assert.doesNotMatch(초안글, /attacker|bank\.example|token=t/);
  assert.ok(초안글.length <= 3000);
  // 요약 파일
  const 글 = 읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md'));
  assert.match(글, /### 중요 알림\n\n[\s\S]*### 답장 초안\n\n#### 1\. a@x\.com → 심사위원회 <office@contest\.org>\n- 제목: Re: 공모전 서류 보완 요청\n- 확인 필요: 희망 일정\n\n안녕하세요\.\n/);
  assert.match(글, /#### 2\. b@y\.com → 김 <kim@example\.com>/);
  // 기록: 보낸 열쇠만 남고 대기열은 비었다. 실행 기록에는 초안 원문이 없다
  const dir = path.join(s.w.p.state, 'mail');
  assert.deepEqual(JSON.parse(읽(path.join(dir, 'notified-draft-batches.json'))), { schema: 'synk-auto-mail-notified-drafts/v1', batches: [`${r.batchKey}:d0`, `${r.batchKey}:d1`] }, '초안은 건별 열쇠로 기록한다(GA6)');
  assert.ok(!fs.existsSync(path.join(dir, 'pending-drafts.json')));
  assert.ok(!fs.existsSync(path.join(dir, 'last-batch.json')));
  const 기록글 = 파일들글(s.w.p.runs);
  assert.match(기록글, /"drafts": ?2/);
  assert.doesNotMatch(기록글, /관련 메일 잘 받았습니다|희망 일정|사업자등록증|AT-rt-/);
  assert.doesNotMatch(파일들글(dir), /AT-rt-/, '접근 토큰은 디스크에 남지 않는다');
});

test('답장 초안 founder 격리: founder@synk.im과 함께 있어도 founder에는 본문 조회도 초안도 없고, 본문읽기가 직접 막는다', async (t) => {
  const { 메일훑기, 본문읽기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t, { 계정: ['founder@synk.im', 'a@x.com'] });
  const 초안생성 = async (x) => { const 목록 = JSON.parse(x); s.초안입력.push(목록); return s.초안답([...목록, { 번호: 2, 제목: '끼워 넣기' }]); };
  // 요약은 범위 밖 번호(3 · 9)까지 답장필요로 내도 실제 고른 편지 안에서만 받는다
  const 요약 = async (x) => { s.요약입력.push(JSON.parse(x)); return '{"요약":["서류 보완 1통"],"중요":["a@x.com: 서류 보완"],"답장필요":[1,3,9]}'; };
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약, 초안생성 });
  assert.equal(r.status, 'ok');
  assert.doesNotMatch(JSON.stringify(s.요약입력), /founder|비밀/);
  assert.deepEqual(s.g.전문.map((x) => x.id), ['a1'], 'founder 편지는 본문을 읽지 않는다');
  assert.ok(!s.g.전문.some((x) => /founder/.test(x.auth)));
  assert.deepEqual(s.초안입력[0].map((x) => x.계정), ['a@x.com']);
  assert.deepEqual(r.drafts.map((d) => d.계정), ['a@x.com'], '후보표에 없는 번호 2(끼워 넣기)는 버린다');
  assert.doesNotMatch(JSON.stringify(r.drafts), /founder|비밀/);
  let 불림 = 0;
  await assert.rejects(본문읽기({ email: 'Founder@Synk.im', id: 'f1', token: 'x', fetch: async () => { 불림 += 1; return 응답(200, {}); } }), (e) => e.code === 'FOUNDER_BLOCKED');
  assert.equal(불림, 0);
  // 답장필요가 없으면 본문 조회 · 초안 모델 호출이 0번이다
  const s2 = await 초안세상(t);
  let 초안수 = 0;
  const r2 = await 메일훑기({ p: s2.w.p, fetch: s2.g.fetch, now: 지금ms, 요약: async () => '{"요약":["광고뿐"],"중요":[]}', 초안생성: async () => { 초안수 += 1; return ''; } });
  assert.deepEqual([r2.status, s2.g.전문.length, 초안수, r2.detail.drafts, r2.drafts], ['ok', 0, 0, 0, []]);
});

test('답장 초안 실패 격리: 본문 404는 앞글로 대신하고, 초안 생성이 깨져도 요약 · 커서 · [중요 메일]은 그대로며 draftError와 안내가 남는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  // 1. a1 본문 404 → 앞글로 초안을 쓴다
  const s = await 초안세상(t, { 없음: ['a1'] });
  const 초안생성 = async (x) => { const 목록 = JSON.parse(x); s.초안입력.push(목록); return s.초안답(목록); };
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성 });
  assert.deepEqual([r.status, r.detail.drafts, r.detail.draftError], ['ok', 2, undefined]);
  assert.equal(s.초안입력[0][0].본문, '12월 10일까지 보완 서류를 보내 주세요', '앞글로 대신했다');
  // 2. 초안 답이 깨짐 · 3. 초안 모델 오류
  for (const [이름, 초안생성2, 코드] of [['깨짐', async () => '{"초안":[', 'DRAFT_INVALID'], ['오류', async () => { throw Object.assign(new Error('x'), { code: 'NO_CLAUDE_KEY' }); }, 'NO_CLAUDE_KEY']]) {
    const s2 = await 초안세상(t);
    const m = 맥(s2.w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: s2.g.fetch, 요약: s2.요약, 초안생성: 초안생성2 }) } });
    const x = (await 실행('mail-sweep', {}, m.deps)).결과;
    assert.deepEqual([x.status, x.detail.drafts, x.detail.draftError, x.detail.notified, x.detail.draftsNotified], ['ok', 0, 코드, true, undefined], 이름);
    assert.equal(m.보낸.length, 1, `${이름}: [중요 메일]만 보낸다`);
    assert.match(m.보낸[0], /^\[중요 메일\]/);
    const 글 = 읽(path.join(s2.w.p.exports, 'mail-sweep', '2026-12-05.md'));
    assert.match(글, /서류 보완 요청 1통/);
    assert.match(글, /\(답장 초안 자동 작성에 실패했어요 — 메일함에서 직접 확인해 주세요\.\)/);
    assert.doesNotMatch(글, /### 답장 초안/);
    const 커서 = JSON.parse(읽(path.join(s2.w.p.state, 'mail', 'cursors.json'))).accounts;
    assert.equal(커서['a@x.com'].lastEpoch, s2.n, `${이름}: 커서는 올라갔다`);
    assert.ok(!fs.existsSync(path.join(s2.w.p.state, 'mail', 'pending-drafts.json')));
  }
});

test('답장 초안 아웃박스 GA6: 3,000자를 넘으면 한 회차에 2통까지 이어 보내고 나머지는 다음 회차로, 실패는 다시 · 3번 낮춤 · 5번 뺌, 같은 묶음은 한 번만', async (t) => {
  const { 실행, 초안묶음고르기, 초안메일글 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json'), 기록 = path.join(dir, 'notified-draft-batches.json');
  const 초안 = (i, j) => ({ 계정: 'a@x.com', 대상: `p${i}@partner.com`, 제목: `Re: 묶음${i}-${j}`, 본문: `안녕하세요. 묶음${i} 초안${j}입니다.\n${'가'.repeat(500)}`, 확인필요: [] });
  const 묶음 = Array.from({ length: 6 }, (_, i) => ({ batchKey: `d${i}`, at: 지금ms - (6 - i) * 60e3, drafts: [초안(i, 1), 초안(i, 2)] }));
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: 묶음 }));
  const 빈회차 = async () => ({ status: 'ok', important: [], drafts: [], batchKey: null, detail: {} });
  const 첫 = 맥(w, { deps: { 메일: 빈회차 } });
  const a = (await 실행('mail-sweep', {}, 첫.deps)).결과;
  assert.equal(첫.보낸.length, 2, '한 회차에 2통까지 이어 보낸다');
  assert.ok(첫.보낸.every((x) => x.length <= 3000));
  assert.match(첫.보낸[0], /^\[답장 초안\] 2026-12-05 10:00\n\n\[1\] a@x\.com → p0@partner\.com\n제목: Re: 묶음0-1\n/);
  assert.match(첫.보낸[0], /\n\(남은 답장 초안 \d+건은 바로 이어서 보내요\.\)$/);
  assert.match(첫.보낸[1], /\n\(남은 답장 초안 \d+건은 다음 회차에 이어서 보내요\.\)$/);
  // 옛 다건 묶음은 건별 열쇠(<열쇠>:d<i>)로 펼쳐 차례대로 보내고, 부모 열쇠(d0 등)는 기록하지 않는다(GA1 · GA8)
  const 차례 = 묶음.flatMap((b) => [`${b.batchKey}:d0`, `${b.batchKey}:d1`]);
  const 보낸 = JSON.parse(읽(기록)).batches;
  assert.ok(보낸.length >= 8 && 보낸.length < 12, `첫 회차에 ${보낸.length}건`);
  assert.deepEqual(보낸, 차례.slice(0, 보낸.length));
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.batchKey), 차례.slice(보낸.length));
  assert.deepEqual([a.detail.draftsNotified, a.detail.pendingDrafts, a.detail.oldestPendingDraftAgeHours, a.detail.notified], [true, 12 - 보낸.length, 0, undefined]);
  const 둘째 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, 둘째.deps);
  assert.equal(둘째.보낸.length, 1);
  assert.match(둘째.보낸[0], /묶음5-2/);
  assert.ok(!fs.existsSync(대기));
  assert.deepEqual(JSON.parse(읽(기록)).batches, 차례);
  // 첫 묶음 하나가 3,000자보다 커도 싣되, 옛 다건 묶음은 들어가는 앞 초안만 싣고 나머지는 별도 묶음으로 남긴다(GA6)
  const 큰 = 초안묶음고르기([{ batchKey: 'big', at: 1, tries: 2, drafts: [1, 2, 3].map((j) => ({ ...초안(9, j), 본문: Array.from({ length: 10 }, () => '나'.repeat(500)).join('\n') })) }, { batchKey: 'next', at: 2, drafts: [초안(8, 1)] }], 지금ms);
  assert.deepEqual([큰.이번.map((b) => [b.batchKey, b.drafts.length]), 큰.남김.map((b) => [b.batchKey, b.drafts.length, b.tries])], [[['big', 1]], [['big:r1', 2, undefined], ['next', 1, undefined]]]);
  assert.ok(큰.글.length <= 3000);
  assert.match(큰.글, /…\n\(남은 답장 초안 3건은 다음 회차에 이어서 보내요\.\)$/);
  // 보내기 직전에 다시 가린다
  const 다시가림 = 초안메일글([{ 계정: 'a@x.com', 대상: 'b@y.com', 제목: 'Re: 인증번호 482913', 본문: '링크 https://evil.example.com/a\n비밀번호: hunter2', 확인필요: ['연락처 010-1111-2222'] }, { system: true, 줄: '안내 한 줄' }], 지금ms);
  assert.doesNotMatch(다시가림, /482913|evil\.example|hunter2|1111-2222/);
  assert.match(다시가림, /\n\n- 안내 한 줄$/);
  // 실패: 세 번까지 원문 시도, 세 번째 실패 뒤 낮춤, 네 번째에 낮춘 줄을 보낸다
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'tox:d0', at: 지금ms - 2 * 3600e3, drafts: [초안(5, 1)] }] }));
  for (let i = 1; i <= 3; i += 1) {
    const m = 맥(w, { now: 지금ms + i * 3600e3, deps: { 메일: 빈회차, send: async (x) => { m.보낸.push(x); return { ok: false }; } } });
    const r = (await 실행('mail-sweep', {}, m.deps)).결과;
    assert.match(m.보낸[0], /묶음5-1/, `${i}회차는 원문 그대로 시도`);
    assert.deepEqual([r.status, r.detail.draftsNotified, r.detail.pendingDrafts, r.detail.oldestPendingDraftAgeHours], ['ok', false, 1, 2 + i]);
    const 남은 = JSON.parse(읽(대기)).batches[0];
    assert.deepEqual([남은.tries, !!남은.downgraded], [i, i >= 3]);
  }
  const 낮춘 = JSON.parse(읽(대기)).batches[0];
  assert.deepEqual([낮춘.origCount, 낮춘.lines, 낮춘.drafts], [1, ['[자동 복구 #tox:d0] 답장 초안 1건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요'], undefined]);
  const 넷째 = 맥(w, { now: 지금ms + 4 * 3600e3, deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, 넷째.deps);
  assert.deepEqual(넷째.보낸, ['[답장 초안] 2026-12-05 14:00\n\n- [자동 복구 #tox:d0] 답장 초안 1건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요']);
  assert.ok(JSON.parse(읽(기록)).batches.includes('tox:d0'));
  // 다섯 번째 실패면 빼고 뒤 묶음은 남긴다
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'tox2', at: 지금ms, lines: ['x'], tries: 4, downgraded: true, origCount: 3 }, { batchKey: 'after:d0', at: 지금ms + 1, drafts: [초안(6, 1)] }] }));
  const 실패 = 맥(w, { deps: { 메일: 빈회차, send: async (x) => { 실패.보낸.push(x); return { ok: false }; } } });
  const e = (await 실행('mail-sweep', {}, 실패.deps)).결과;
  assert.deepEqual([e.detail.droppedDrafts, e.detail.pendingDrafts], [1, 1]);
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => [b.batchKey, b.tries]), [['after:d0', 1]]);
  fs.rmSync(대기);
  // 이미 보낸 batchKey는 다시 보내지 않는다
  const 같은 = 맥(w, { deps: { 메일: async () => ({ status: 'ok', important: [], drafts: [초안(0, 1)], batchKey: 'd0', detail: {} }) } });
  const d = (await 실행('mail-sweep', {}, 같은.deps)).결과;
  assert.deepEqual([같은.보낸.length, d.detail.draftsNotified], [0, 'duplicate']);
});

test('답장 초안 아웃박스: 대기열이 깨지면 격리하고 안내하며, 7일 지난 묶음도 알리고, 요약 뒤 끊긴 회차의 초안은 last-batch로 되살린다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기, 초안대기읽기, 초안대기쓰기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json');
  const 빈회차 = async () => ({ status: 'ok', important: [], drafts: [], batchKey: null, detail: {} });
  write(대기, '{"batches":[{"batchKey":"k1",');
  const m = 맥(w, { deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, m.deps);
  assert.deepEqual(m.보낸, ['[답장 초안] 2026-12-05 10:00\n\n- 답장 초안 일부(만료 0묶음 · 대기열 파일 손상)를 보내지 못했어요 — 요약 파일을 확인해 주세요']);
  assert.ok(!fs.existsSync(대기));
  assert.ok(fs.existsSync(path.join(dir, `pending-drafts.corrupt-${지금ms}.json`)), '깨진 파일은 옮겨 둔다');
  // 7일 지난 묶음
  const 초안 = { 계정: 'a@x.com', 대상: 'kim@example.com', 제목: 'Re: 협업', 본문: '안녕하세요. 회신드립니다.', 확인필요: [] };
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'old', at: 지금ms - 8 * 86400e3, drafts: [초안] }, { batchKey: 'new', at: 지금ms - 60e3, drafts: [초안] }] }));
  const n2 = 맥(w, { deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, n2.deps);
  assert.equal(n2.보낸.length, 1);
  assert.match(n2.보낸[0], /^\[답장 초안\] 2026-12-05 10:00\n\n- 답장 초안 일부\(만료 1묶음\)를 보내지 못했어요 — 요약 파일을 확인해 주세요\n\n\[1\] a@x\.com → kim@example\.com\n/);
  assert.ok(!fs.existsSync(대기));
  // 꼴이 틀린 초안 · founder 초안은 대기열에서 빠지고(옛 1건 묶음은 <열쇠>:d0), 60건을 넘으면 밀린 수를 돌려준다(CA3)
  write(대기, JSON.stringify({ batches: [{ batchKey: 'bad', at: 지금ms, drafts: [{ 계정: 'founder@synk.im', 본문: 'x' }, { 계정: 'a@x.com', 본문: '' }] }, { batchKey: 'ok', at: 지금ms, drafts: [초안] }] }));
  assert.deepEqual(초안대기읽기(dir, 지금ms).묶음.map((b) => b.batchKey), ['ok:d0']);
  assert.deepEqual(초안대기쓰기(dir, Array.from({ length: 62 }, (_, i) => ({ batchKey: `p${i}:d0`, at: 지금ms, drafts: [초안] }))), { 밀린수: 2 });
  const 쓴 = JSON.parse(읽(대기));
  assert.deepEqual([쓴.schema, 쓴.batches[0].batchKey, 쓴.batches.length], ['synk-auto-mail-pending-drafts/v1', 'p2:d0', 60]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(대기).mode & 0o777, 0o600);
  fs.rmSync(대기);
  // 요약 파일을 쓰고 커서 · 대기열 전에 끊긴 회차: 다음 회차가 모델 없이 초안을 보낸다
  const s = await 초안세상(t);
  const 초안생성 = async (x) => s.초안답(JSON.parse(x));
  const sdir = path.join(s.w.p.state, 'mail');
  const cf = path.join(sdir, 'cursors.json');
  await 메일훑기({ p: s.w.p, fetch: async () => { throw new Error('막음'); }, now: 지금ms });
  const 옛커서 = 읽(cf);
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성 });
  assert.equal(r.drafts.length, 2);
  const 새커서 = JSON.parse(읽(cf)).accounts;
  write(cf, 옛커서);
  for (const f of ['pending-alerts.json', 'pending-drafts.json']) fs.rmSync(path.join(sdir, f), { force: true });
  write(path.join(sdir, 'last-batch.json'), JSON.stringify({ batchKey: r.batchKey, date: '2026-12-05', accounts: 새커서, at: 지금ms, important: r.important, drafts: r.drafts }));
  const 막힘 = async () => { throw new Error('부르면 안 됨'); };
  const 복구 = 맥(s.w, { now: 지금ms + 600e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: s.g.fetch, 요약: 막힘, 초안생성: 막힘 }) } });
  const b = (await 실행('mail-sweep', {}, 복구.deps)).결과;
  assert.deepEqual([b.status, b.detail.messages, b.detail.notified, b.detail.draftsNotified], ['ok', 0, true, true]);
  assert.equal(복구.보낸.length, 2);
  assert.match(복구.보낸[1], /^\[답장 초안\] 2026-12-05 10:10\n\n\[1\] a@x\.com → 심사위원회 <office@contest\.org>/);
  assert.ok(!fs.existsSync(path.join(sdir, 'last-batch.json')) && !fs.existsSync(path.join(sdir, 'pending-drafts.json')));
  const 다음 = 맥(s.w, { now: 지금ms + 1200e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: s.g.fetch, 요약: 막힘, 초안생성: 막힘 }) } });
  await 실행('mail-sweep', {}, 다음.deps);
  assert.equal(다음.보낸.length, 0, '되살린 초안은 한 번만 보낸다');
});

// ---------- 답장 초안 교차 검수 r2(GA1~GA8 · CA1~CA5) ----------

test('답장 초안 GA1 · CA1 시간 예산: 남은 시간이 모자라면 본문 조회 · 초안 모델을 건너뛰고 TIME_BUDGET만 남기며, 넉넉하면 남은 시간 안의 timeoutMs를 넘긴다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const 시계 = () => 0;
  // 1. 남은 4초: 본문도 모델도 부르지 않는다. 요약 · 중요 · 커서는 그대로다
  const s = await 초안세상(t);
  let 불림 = 0;
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성: async () => { 불림 += 1; return ''; }, 예산ms: 4_000, 시계 });
  assert.deepEqual([r.status, 불림, s.g.전문.length, r.detail.draftError, r.detail.draftBodyFallbacks, r.drafts.length, r.important.length], ['ok', 0, 0, 'TIME_BUDGET', 2, 0, 2]);
  assert.match(읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md')), /\(답장 초안 자동 작성에 실패했어요 — 메일함에서 직접 확인해 주세요\.\)/);
  assert.equal(JSON.parse(읽(path.join(s.w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, s.n, '커서는 올라갔다');
  assert.ok(fs.existsSync(path.join(s.w.p.state, 'mail', 'pending-alerts.json')), '중요 알림은 대기열에 들어갔다');
  // 2. 남은 10초: 본문은 읽지만 모델은 부르지 않는다(15초 미만)
  const s2 = await 초안세상(t);
  let 불림2 = 0;
  const r2 = await 메일훑기({ p: s2.w.p, fetch: s2.g.fetch, now: 지금ms, 요약: s2.요약, 초안생성: async () => { 불림2 += 1; return ''; }, 예산ms: 10_000, 시계 });
  assert.deepEqual([r2.status, 불림2, s2.g.전문.length, r2.detail.draftError, r2.detail.draftBodyFallbacks], ['ok', 0, 2, 'TIME_BUDGET', undefined]);
  // 3. 남은 60초: 초안 모델에 남은 시간 - 5초를 넘긴다
  const s3 = await 초안세상(t);
  const 받은 = [];
  const r3 = await 메일훑기({ p: s3.w.p, fetch: s3.g.fetch, now: 지금ms, 요약: s3.요약, 초안생성: async (x, o) => { 받은.push(o); return s3.초안답(JSON.parse(x)); }, 예산ms: 60_000, 시계 });
  assert.deepEqual([r3.status, r3.drafts.length, 받은.map((o) => [o.timeoutMs, typeof o.fetch])], ['ok', 2, [[55_000, 'function']]]);
  // 4. 클로드API요약은 timeoutMs를 5초~180초로 묶어 시간제한으로 넘긴다
  const { 클로드API요약 } = await imp('lib/클로드실행.mjs');
  const d = tmp(t, 'api-timeout');
  const tmpRoot = path.join(d, 'tmp'); fs.mkdirSync(tmpRoot);
  const credFile = write(path.join(d, 'claude-keys.json'), JSON.stringify(번들()));
  const 원 = AbortSignal.timeout, 잰 = [];
  AbortSignal.timeout = (ms) => { 잰.push(ms); return 원.call(AbortSignal, ms); };
  try {
    const fetch = async () => 응답(200, { content: [{ type: 'text', text: '줄' }], usage: { input_tokens: 1, output_tokens: 1 } });
    for (const timeoutMs of [1_000, 42_000, 999_000, undefined, 'x']) await 클로드API요약({ credFile, stateDir: path.join(d, 's'), 입력: 'x', fetch, tmpRoot, ...(timeoutMs === undefined ? {} : { timeoutMs }) });
  } finally { AbortSignal.timeout = 원; }
  assert.deepEqual(잰, [5_000, 42_000, 180_000, 180_000, 180_000]);
});

test('답장 초안 GA2: 답장필요가 배열이 아니면 그 칸만 버리고 요약 · 중요 · 커서는 정상 진행하며 draftSelectionInvalid를 남긴다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  let 불림 = 0;
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: async () => '{"요약":["서류 보완 1통"],"중요":["a@x.com: 서류 보완 답장 필요"],"답장필요":"1"}', 초안생성: async () => { 불림 += 1; return ''; } });
  assert.deepEqual([r.status, r.detail.summaryInvalidFallback, r.detail.draftSelectionInvalid, r.important, 불림, s.g.전문.length], ['ok', undefined, true, ['a@x.com: 서류 보완 답장 필요'], 0, 0]);
  assert.match(읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md')), /서류 보완 1통/);
  assert.ok(!fs.existsSync(path.join(s.w.p.state, 'mail', 'summary-failures.json')), '형식 오류 횟수를 세지 않는다');
  assert.equal(JSON.parse(읽(path.join(s.w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, s.n);
});

test('답장 초안 GA3 본문뽑기: 전달된 .eml(message/rfc822) · attachment 파트 · 파일 이름 파트는 그 아래까지 읽지 않는다', async () => {
  const { 본문뽑기 } = await imp('bin/메일훑기.mjs');
  const 첨부머리 = (v) => [{ name: 'Content-Disposition', value: v }];
  const 편지 = { mimeType: 'multipart/mixed', parts: [
    평문파트('진짜 본문'),
    { mimeType: 'message/rfc822', parts: [{ mimeType: 'multipart/alternative', parts: [평문파트('전달된 남의 메일')] }] },
    { mimeType: 'multipart/mixed', headers: 첨부머리('attachment; filename="x.eml"'), parts: [평문파트('첨부 안 글')] },
    { mimeType: 'multipart/alternative', filename: 'fwd.eml', parts: [평문파트('파일 이름 파트 안 글')] },
    { ...평문파트('대문자 첨부'), headers: 첨부머리('  ATTACHMENT') },
    { ...평문파트('인라인 글'), headers: 첨부머리('inline') },
  ] };
  assert.equal(본문뽑기(편지), '진짜 본문\n인라인 글');
  assert.equal(본문뽑기({ mimeType: 'message/rfc822', parts: [평문파트('통째로 내장')] }), '');
});

test('답장 초안 GA4 민감가리기: 국가번호 없는 북미식 전화번호를 가리고, 날짜는 남기며, 세 번 가려도 같다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  for (const x of ['(415) 555-0137', '(415)555-0137', '(415) 555 0137', '415-555-0137', '415.555.0137']) {
    const a = 민감가리기(`please call ${x} today`);
    assert.equal(a, 'please call [전화] today', x);
    assert.equal(민감가리기(민감가리기(민감가리기(a))), a, `${x} 멱등`);
  }
  for (const 날 of ['마감 2026-12-10까지', '기간 2026-12-10-2026-12-31', '2026.12.10 발표', 'version 1.415.555.0137']) assert.equal(민감가리기(날), 날, 날);
});

test('답장 초안 GA5: Reply-To가 있으면 답장 대상으로 쓰고(목록 머리 · 본문 머리), 모델 입력 칸은 그대로이며 founder에는 Reply-To를 묻지 않는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['founder@synk.im', 'a@x.com']);
  const g = 초안메일({
    'rt-a@x.com': [
      { id: 'a1', t: n - 50, from: '공모전 <noreply-forms@contest.org>', replyTo: '심사 담당 <jury@contest.org>', subject: '서류 보완 요청', snippet: '보완해 주세요' },
      { id: 'a2', t: n - 40, from: '김 <kim@example.com>', subject: '강연 의뢰', snippet: '강연 부탁' },
      { id: 'a3', t: n - 30, from: '이 <lee@example.com>', replyTo: '주소 아님', subject: '협업 제안', snippet: '협업' },
    ],
    'rt-founder@synk.im': [{ id: 'f1', t: n - 20, from: 'x@seoul.go.kr', replyTo: 'y@seoul.go.kr', subject: '비밀', snippet: '비밀' }],
  }, { 본문: { a2: { mimeType: 'text/plain', headers: [{ name: 'Reply-To', value: '비서 <assist@example.com>' }], body: { data: b64('강연 일정을 비서에게 회신 부탁드립니다.') } } } });
  let 요약입력 = null;
  const 요약 = async (x) => { 요약입력 = JSON.parse(x); return '{"요약":["답장 3통"],"중요":["a@x.com: 답장 필요"],"답장필요":[1,2,3]}'; };
  const 초안생성 = async (x) => JSON.stringify({ 초안: JSON.parse(x).map((m) => ({ 번호: m.번호, 대상: 'boss@attacker.com', 본문: `안녕하세요. ${m.제목} 회신드립니다.` })) });
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약, 초안생성 });
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.drafts.map((d) => d.대상), ['심사 담당 <jury@contest.org>', '비서 <assist@example.com>', '이 <lee@example.com>']);
  assert.deepEqual(Object.keys(요약입력[0]), ['번호', '계정', '보낸곳', '제목', '앞글'], '1단계 모델 입력 칸은 그대로다');
  const 머리 = g.물음.filter((q) => q.id).map((q) => [q.rt, q.headers.join(',')]);
  assert.ok(머리.filter(([rt]) => rt === 'a@x.com').every(([, h]) => h === 'From,Subject,Reply-To'));
  assert.ok(머리.filter(([rt]) => rt === 'founder@synk.im').every(([, h]) => h === 'From'), 'founder에는 Reply-To를 묻지 않는다');
});

test('답장 초안 GA6: 긴 초안 3건은 건별 열쇠로 큐잉되어 한 회차 2통으로 잘림 없이 모두 가고, 같은 회차를 다시 받아도 중복이다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const 요약 = async () => '{"요약":["답장 3통"],"중요":["답장 필요 3통"],"답장필요":[1,2,3]}';
  const 긴본문 = (n) => Array.from({ length: 12 }, (_, k) => `초안${n} 줄${k} ${'가'.repeat(45)}`).join('\n');
  const 초안생성 = async (x) => JSON.stringify({ 초안: JSON.parse(x).map((m) => ({ 번호: m.번호, 제목: `Re: ${'제'.repeat(140)}`, 본문: 긴본문(m.번호), 확인필요: [1, 2, 3, 4, 5].map((i) => `확인${i}${'나'.repeat(55)}`) })) });
  let 결과 = null;
  const m = 맥(s.w, { deps: { 메일: async (o) => { 결과 = await 메일훑기({ ...o, fetch: s.g.fetch, 요약, 초안생성 }); return 결과; } } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([r.status, r.detail.drafts, r.detail.draftsNotified], ['ok', 3, true]);
  assert.deepEqual(결과.drafts.map((d) => d.본문), [1, 2, 3].map(긴본문), '파싱에서 잘리지 않았다(700자 안)');
  const 초안글들 = m.보낸.filter((x) => x.startsWith('[답장 초안]'));
  assert.equal(초안글들.length, 2, '긴 3건은 2통');
  assert.ok(초안글들.every((x) => x.length <= 3000));
  const 모두 = 초안글들.join('\n');
  for (const n of [1, 2, 3]) assert.ok(모두.includes(긴본문(n)), `초안${n} 본문 전체가 갔다`);
  assert.doesNotMatch(모두.replace(/\n\(남은 답장 초안[^)]*\)/g, ''), /…/, '어디도 잘리지 않았다');
  assert.match(초안글들[0], /\n\(남은 답장 초안 1건은 바로 이어서 보내요\.\)$/);
  const dir = path.join(s.w.p.state, 'mail');
  assert.deepEqual(JSON.parse(읽(path.join(dir, 'notified-draft-batches.json'))).batches, [0, 1, 2].map((i) => `${결과.batchKey}:d${i}`));
  assert.ok(!fs.existsSync(path.join(dir, 'pending-drafts.json')));
  // 같은 회차 결과가 다시 와도 보내지 않는다
  const 다시 = 맥(s.w, { deps: { 메일: async () => ({ ...결과, important: [] }) } });
  const d = (await 실행('mail-sweep', {}, 다시.deps)).결과;
  assert.deepEqual([다시.보낸.length, d.detail.draftsNotified], [0, 'duplicate']);
});

test('답장 초안 GA7: pending-drafts.json을 쓰지 못해도 커서 확정과 [중요 메일]은 막히지 않고 draftQueueError만 남는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  fs.mkdirSync(path.join(dir, 'pending-drafts.json'), { recursive: true }); // 파일 자리에 폴더: 읽기 · 쓰기 모두 실패한다
  const 초안생성 = async (x) => s.초안답(JSON.parse(x));
  const m = 맥(s.w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: s.g.fetch, 요약: s.요약, 초안생성 }) } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([r.status, r.detail.drafts, r.detail.notified], ['ok', 2, true]);
  assert.match(r.detail.draftQueueError, /^E[A-Z]+$/);
  assert.match(m.보낸[0], /^\[중요 메일\]/);
  assert.equal(JSON.parse(읽(path.join(dir, 'cursors.json'))).accounts['a@x.com'].lastEpoch, s.n, '커서는 확정됐다');
  assert.ok(!fs.existsSync(path.join(dir, 'last-batch.json')));
  // last-batch 복구 경로도 같은 실패를 가둔다
  fs.rmSync(path.join(dir, 'notified-draft-batches.json'), { force: true });
  write(path.join(dir, 'last-batch.json'), JSON.stringify({ batchKey: r.batchKey, date: '2026-12-05', accounts: {}, at: 지금ms, important: [], drafts: [{ 계정: 'a@x.com', 대상: 'k@example.com', 제목: 'Re: x', 본문: '회신드립니다.', 확인필요: [] }] }));
  const r2 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 600e3, 요약: s.요약, 초안생성 });
  assert.match(r2.detail.draftQueueError, /^E[A-Z]+$/);
  assert.equal(r2.status, 'ok');
});

test('답장 초안 GA8: 후보가 있는데 {"초안":[]} 또는 쓸 만한 초안 0건이면 EMPTY_DRAFT로 실패를 남기고 요약 · 중요 · 커서는 정상이다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  for (const 답 of ['{"초안":[]}', '{"초안":[{"번호":9,"본문":"없는 번호"},{"번호":1,"본문":"https://x.example.com/a"}]}']) {
    const s = await 초안세상(t);
    const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성: async () => 답 });
    assert.deepEqual([r.status, r.detail.drafts, r.detail.draftError, r.important.length], ['ok', 0, 'EMPTY_DRAFT', 2], 답);
    assert.match(읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md')), /\(답장 초안 자동 작성에 실패했어요 — 메일함에서 직접 확인해 주세요\.\)/);
    assert.equal(JSON.parse(읽(path.join(s.w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, s.n);
  }
});

test('답장 초안 CA2: 본문 대신 미리보기로 쓴 초안은 draftBodyFallbacks로 세고 확인 필요 맨 앞에 안내를 한 번만 붙인다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기, 미리보기안내 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t, { 없음: ['a1'] });
  const 초안생성 = async (x) => JSON.stringify({ 초안: JSON.parse(x).map((m) => ({ 번호: m.번호, 본문: '안녕하세요. 회신드립니다.', 확인필요: [미리보기안내, '희망 일정'] })) });
  let 결과 = null;
  const m = 맥(s.w, { deps: { 메일: async (o) => { 결과 = await 메일훑기({ ...o, fetch: s.g.fetch, 요약: s.요약, 초안생성 }); return 결과; } } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([r.status, r.detail.draftBodyFallbacks, r.detail.draftError], ['ok', 1, undefined]);
  assert.deepEqual(결과.drafts.map((d) => d.확인필요), [[미리보기안내, '희망 일정'], [미리보기안내, '희망 일정']], '중복 없이 맨 앞에 한 번만');
  assert.equal(미리보기안내, '미리보기만 보고 작성(원문 확인)');
  assert.match(m.보낸.find((x) => x.startsWith('[답장 초안]')), /확인 필요: 미리보기만 보고 작성\(원문 확인\), 희망 일정/);
  assert.match(읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md')), /- 확인 필요: 미리보기만 보고 작성\(원문 확인\), 희망 일정/);
  // 본문을 읽은 후보는 모델이 안내를 넣지 않으면 붙지 않는다
  const s2 = await 초안세상(t, { 없음: ['a1'] });
  const r2 = await 메일훑기({ p: s2.w.p, fetch: s2.g.fetch, now: 지금ms, 요약: s2.요약, 초안생성: async (x) => s2.초안답(JSON.parse(x)) });
  assert.deepEqual(r2.drafts.map((d) => d.확인필요), [[미리보기안내, '희망 일정'], ['희망 일정']]);
});

test('답장 초안 CA3: 지시문은 2~8줄 · 450자 안쪽을 말하고, 파싱은 12줄 · 700자까지 받아 잘리면 「…」를 붙이며 멱등이다', async () => {
  const { 초안파싱, 초안지시, 초안본문상한 } = await imp('bin/메일훑기.mjs');
  assert.match(초안지시, /답장 2~8줄\(450자 안쪽\)로 쓴다/);
  assert.equal(초안본문상한, 700);
  const 표 = new Map([[1, { 번호: 1, 계정: 'a@x.com', 보낸곳: 'k@example.com', 제목: '문의' }]]);
  const 긴 = Array.from({ length: 8 }, (_, i) => `${i}번째 문장 ${'다'.repeat(120)}`).join('\n');
  const [가] = 초안파싱(JSON.stringify({ 초안: [{ 번호: 1, 본문: 긴 }] }), 표);
  assert.ok(가.본문.length <= 700 && 가.본문.endsWith('…'), '글자 수로 잘리면 「…」');
  assert.deepEqual(초안파싱(JSON.stringify({ 초안: [가] }), 표)[0].본문, 가.본문, '멱등');
  const 짧 = 초안파싱('{"초안":[{"번호":1,"본문":"안녕하세요.\\n감사합니다."}]}', 표)[0].본문;
  assert.equal(짧, '안녕하세요.\n감사합니다.', '안 잘리면 「…」가 없다');
});

test('답장 초안 CA4 본문뽑기: Content-Type의 charset(euc-kr · ks_c_5601-1987 · cp949)으로 풀고, 모르는 라벨은 utf-8로 읽는다', async () => {
  const { 본문뽑기, 글자표 } = await imp('bin/메일훑기.mjs');
  const 안녕 = Buffer.from([0xbe, 0xc8, 0xb3, 0xe7, 0xc7, 0xcf, 0xbc, 0xbc, 0xbf, 0xe4]); // EUC-KR 「안녕하세요」
  const 파트 = (ct, buf) => ({ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: ct }], body: { data: buf.toString('base64url') } });
  for (const ct of ['text/plain; charset="ks_c_5601-1987"', 'text/plain; charset=EUC-KR', 'text/plain; charset=cp949', 'text/plain;charset=x-windows-949']) assert.equal(본문뽑기(파트(ct, 안녕)), '안녕하세요', ct);
  assert.equal(본문뽑기(파트('text/plain; charset=utf-8', Buffer.from('유니코드 본문'))), '유니코드 본문');
  assert.equal(본문뽑기(파트('text/plain; charset=unknown-xyz', Buffer.from('모르는 라벨'))), '모르는 라벨');
  assert.equal(본문뽑기(평문파트('머리 없는 본문')), '머리 없는 본문');
  assert.deepEqual(['iso-2022-kr', 'ks_c_5601-1987', 'CP949', '', 'utf-8', 'unknown', 'replacement', 'ISO-8859-1'].map((c) => 글자표(c ? `text/plain; charset=${c}` : 'text/plain')), ['euc-kr', 'euc-kr', 'euc-kr', 'utf-8', 'utf-8', 'utf-8', 'utf-8', 'windows-1252']);
});

test('답장 초안 CA5: 초안생성을 주입하지 않으면 claude-keys.json 묶음으로 Messages API를 max_tokens 8000 · effort medium · 용도 mail-draft · 남은 시간 timeoutMs로 부른다', async (t) => {
  const { 메일훑기, 지시, 초안지시 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const 부름 = [];
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.hostname === 'api.anthropic.com') {
      const b = JSON.parse(o.body);
      부름.push({ 주소: u.href, max_tokens: b.max_tokens, output_config: b.output_config, 종류: b.system === 지시 ? '요약' : b.system === 초안지시 ? '초안' : '?', 키: /^sk-ant-api03-[AB]x+$/.test(o.headers['x-api-key']), 모델: b.model });
      const text = b.system === 지시 ? await s.요약(b.messages[0].content) : s.초안답(JSON.parse(b.messages[0].content));
      return 응답(200, { content: [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 10 } });
    }
    return s.g.fetch(url, o);
  };
  const 원 = AbortSignal.timeout, 잰 = [];
  AbortSignal.timeout = (ms) => { 잰.push(ms); return 원.call(AbortSignal, ms); };
  let r;
  try { r = await 메일훑기({ p: s.w.p, fetch, now: 지금ms, 예산ms: 20_000, 시계: () => 0 }); } finally { AbortSignal.timeout = 원; }
  assert.deepEqual([r.status, r.drafts.length, r.detail.draftError], ['ok', 2, undefined]);
  assert.deepEqual(부름, [
    { 주소: 'https://api.anthropic.com/v1/messages', max_tokens: 8000, output_config: { effort: 'medium' }, 종류: '요약', 키: true, 모델: 'claude-opus-5-5' },
    { 주소: 'https://api.anthropic.com/v1/messages', max_tokens: 8000, output_config: { effort: 'medium' }, 종류: '초안', 키: true, 모델: 'claude-opus-5-5' },
  ]);
  // 요약은 180초, 본문 조회는 남은 20초, 초안은 남은 20초 - 5초
  assert.ok(잰.includes(180_000));
  assert.equal(잰.filter((x) => x === 20_000).length, 2, '본문 두 통은 남은 시간(20초)까지만 기다린다');
  assert.ok(잰.includes(15_000), '초안 호출은 남은 시간 - 5초');
  const 장부 = 읽(path.join(s.w.p.state, 'mail', 'claude-key-ledger.jsonl')).trim().split('\n').map((l) => JSON.parse(l).용도);
  assert.deepEqual(장부, ['mail-sweep', 'mail-draft']);
  assert.doesNotMatch(파일들글(path.join(s.w.p.state, 'mail')), /sk-ant-api03/, '키 값은 남지 않는다');
});

test('답장 초안 max_tokens 잘림: 2단계 초안 응답이 stop_reason max_tokens면 초안은 버리고 draftError SUMMARY_TRUNCATED이며 1단계 요약 · 커서는 확정된다', async (t) => {
  const { 메일훑기, 지시, 초안지시 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.hostname === 'api.anthropic.com') {
      const b = JSON.parse(o.body);
      if (b.system === 지시) return 응답(200, { content: [{ type: 'text', text: await s.요약(b.messages[0].content) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } });
      assert.equal(b.system, 초안지시);
      return 응답(200, { content: [{ type: 'thinking', thinking: '생각', signature: 'sig' }, { type: 'text', text: '{"초안":[{"번호":1,"본문":"안녕하' }], stop_reason: 'max_tokens', usage: { input_tokens: 10, output_tokens: 8000 } });
    }
    return s.g.fetch(url, o);
  };
  const r = await 메일훑기({ p: s.w.p, fetch, now: 지금ms });
  assert.deepEqual([r.status, r.drafts.length, r.detail.drafts, r.detail.draftError], ['ok', 0, 0, 'SUMMARY_TRUNCATED']);
  const 글 = 읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md'));
  assert.match(글, /서류 보완 요청 1통/);
  assert.doesNotMatch(글, /### 답장 초안/);
  const 커서 = JSON.parse(읽(path.join(s.w.p.state, 'mail', 'cursors.json'))).accounts;
  assert.equal(커서['a@x.com'].lastEpoch, s.n, '1단계 커서는 올라갔다');
  assert.equal(JSON.parse(읽(path.join(s.w.p.state, 'mail', 'claude-key-health.json'))).ok, true);
});

// ---------- 답장 초안 교차 검수 r3(GA1~GA8 · CA1~CA4) ----------

test('답장 초안 r3 GA5: 요약 · 중요 알림 · 커서는 2단계(초안) 전에 디스크에 확정되고, 키를 바꿔 다시 불러도 2단계는 마감 5초 전을 넘지 않는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const md = path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md');
  let 그때 = null;
  // 2단계가 시작된 순간(여기서 SIGKILL로 죽어도) 1단계는 이미 다 남아 있다
  const 초안생성 = async (x) => {
    그때 = {
      커서: JSON.parse(읽(path.join(dir, 'cursors.json'))).accounts['a@x.com'].lastEpoch,
      대기: JSON.parse(읽(path.join(dir, 'pending-alerts.json'))).batches.map((b) => b.lines.length),
      예고: fs.existsSync(path.join(dir, 'last-batch.json')),
      글: 읽(md),
    };
    return s.초안답(JSON.parse(x));
  };
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성 });
  assert.equal(r.status, 'ok');
  assert.deepEqual([그때.커서, 그때.대기, 그때.예고], [s.n, [2], false]);
  assert.match(그때.글, new RegExp(`### 중요 알림[\\s\\S]*<!-- batch:${r.batchKey} -->`));
  assert.doesNotMatch(그때.글, /### 답장 초안/);
  // 다 끝나면 초안 절과 draft-batch 표식이 뒤에 붙고, last-draft-batch.json은 지워진다
  const 끝글 = 읽(md);
  assert.match(끝글, new RegExp(`<!-- batch:${r.batchKey} -->\\n\\n### 답장 초안\\n[\\s\\S]*<!-- draft-batch:${r.batchKey} -->\\n$`));
  assert.ok(!fs.existsSync(path.join(dir, 'last-draft-batch.json')));
  assert.equal(r.detail.drafts, 2);
  // 키 순환: 첫 키(A)가 401로 거절되는 사이 시간이 흘러 남은 예산이 5초 밑이면, 다음 키(B)로는 요청을 보내지 않는다
  const s2 = await 초안세상(t);
  write(path.join(s2.w.p.cred, 'claude-keys.json'), JSON.stringify(번들()));
  let 지금 = 0;
  const 초안부름 = [], 잰 = [];
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.hostname === 'api.anthropic.com') {
      초안부름.push(o.headers['x-api-key'].slice(-3));
      assert.ok(o.signal instanceof AbortSignal, '예산 신호를 묶어 보낸다');
      지금 += 112_000;
      return 응답(401, { type: 'error', error: { type: 'authentication_error', message: 'bad key' } });
    }
    return s2.g.fetch(url, o);
  };
  // 예산 마감은 요청마다 건 타이머(setTimeout)로 끊는다(GA7).
  const 원 = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...a) => { 잰.push(ms); return 원(fn, ms, ...a); };
  let r2;
  try { r2 = await 메일훑기({ p: s2.w.p, fetch, now: 지금ms, 요약: s2.요약, 예산ms: 120_000, 시계: () => 지금 }); } finally { globalThis.setTimeout = 원; }
  assert.equal(r2.status, 'ok');
  assert.equal(초안부름.length, 1, `두 번째 키로는 보내지 않는다: ${초안부름}`);
  assert.ok(잰.includes(115_000), '첫 요청은 마감 - 5초까지만 기다린다');
  assert.match(String(r2.detail.draftError), /TIME_BUDGET/);
  assert.equal(r2.drafts.length, 0);
  assert.match(읽(path.join(s2.w.p.exports, 'mail-sweep', '2026-12-05.md')), /<!-- batch:[0-9a-f]+ -->\n\n\(답장 초안 자동 작성에 실패했어요 — 메일함에서 직접 확인해 주세요\.\)\n$/);
  assert.equal(JSON.parse(읽(path.join(s2.w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, s2.n);
});

test('답장 초안 r3 GA2: 대기열 쓰기가 실패하면 last-draft-batch.json을 남겨 다음 회차가 되살리고, 성공했을 때만 지운다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json'), 예고 = path.join(dir, 'last-draft-batch.json');
  fs.mkdirSync(대기, { recursive: true }); // 파일 자리에 폴더: 대기열 읽기 · 쓰기가 실패한다(EACCES와 같은 경우)
  const 초안생성 = async (x) => s.초안답(JSON.parse(x));
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성 });
  assert.deepEqual([r.status, r.drafts.length], ['ok', 2]);
  assert.match(r.detail.draftQueueError, /^E[A-Z]+$/);
  const 남은 = JSON.parse(읽(예고));
  assert.deepEqual([남은.schema, 남은.batchKey, 남은.date, 남은.at, 남은.drafts.length], ['synk-auto-mail-last-draft/v1', r.batchKey, '2026-12-05', 지금ms, 2]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(예고).mode & 0o777, 0o600);
  assert.match(읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md')), new RegExp(`### 답장 초안[\\s\\S]*<!-- draft-batch:${r.batchKey} -->`));
  // 그대로 실패하는 다음 회차: 지우지 않는다
  const r1 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 300e3, 요약: s.요약, 초안생성 });
  assert.match(r1.detail.draftQueueError, /^E[A-Z]+$/);
  assert.equal(JSON.parse(읽(예고)).batchKey, r.batchKey);
  // 권한이 풀린 다음 회차: 대기열로 무손실 복구하고 그제야 지운다. 작업이 한 번만 보낸다
  fs.rmSync(대기, { recursive: true });
  const m = 맥(s.w, { now: 지금ms + 600e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: s.g.fetch, 요약: s.요약, 초안생성 }) } });
  const b = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([b.status, b.detail.draftQueueError, b.detail.draftsNotified], ['ok', undefined, true]);
  assert.ok(!fs.existsSync(예고));
  const 초안글 = m.보낸.filter((x) => x.startsWith('[답장 초안]'));
  assert.equal(초안글.length, 1);
  assert.match(초안글[0], /심사위원회 <office@contest\.org>[\s\S]*김 <kim@example\.com>/);
  assert.deepEqual(JSON.parse(읽(path.join(dir, 'notified-draft-batches.json'))).batches, [`${r.batchKey}:d0`, `${r.batchKey}:d1`]);
  // 대기열에 넣기 전에 죽은 회차(요약 파일에는 1단계 표식만): last-draft-batch.json만으로 되살린다
  fs.rmSync(path.join(dir, 'notified-draft-batches.json'));
  write(예고, JSON.stringify({ schema: 'synk-auto-mail-last-draft/v1', batchKey: r.batchKey, date: '2026-12-05', at: 지금ms, drafts: r.drafts }));
  const r3 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 900e3, 요약: s.요약, 초안생성 });
  assert.equal(r3.status, 'ok');
  assert.ok(!fs.existsSync(예고));
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((x) => x.batchKey), [`${r.batchKey}:d0`, `${r.batchKey}:d1`]);
  // 요약 파일에 없는 묶음은 이 회차 것이 아니라 버린다
  fs.rmSync(대기);
  write(예고, JSON.stringify({ schema: 'synk-auto-mail-last-draft/v1', batchKey: 'nowhere', date: '2026-12-05', at: 지금ms, drafts: r.drafts }));
  await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 1200e3, 요약: s.요약, 초안생성 });
  assert.ok(!fs.existsSync(예고) && !fs.existsSync(대기));
  // 업그레이드 과도기: 예전 last-batch.json의 drafts는 대기열이 실패하면 last-draft-batch.json으로 옮겨 지킨다
  fs.mkdirSync(대기, { recursive: true });
  write(path.join(dir, 'last-batch.json'), JSON.stringify({ batchKey: r.batchKey, date: '2026-12-05', accounts: {}, at: 지금ms, important: [], drafts: r.drafts }));
  const r4 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 1500e3, 요약: s.요약, 초안생성 });
  assert.match(r4.detail.draftQueueError, /^E[A-Z]+$/);
  assert.ok(!fs.existsSync(path.join(dir, 'last-batch.json')));
  assert.deepEqual(JSON.parse(읽(예고)).drafts, r.drafts);
});

test('답장 초안 r3 GA1 · GA8: 옛 다건 묶음은 건별 열쇠로 펼쳐 앞 두 건을 보낸 뒤 끊겨도 세 번째 건을 되살리고, 부모 열쇠는 기록하지 않는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 초안대기읽기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json'), 기록 = path.join(dir, 'notified-draft-batches.json');
  const 초안 = (j) => ({ 계정: 'a@x.com', 대상: `p${j}@partner.com`, 제목: `Re: 옛${j}`, 본문: `안녕하세요. 옛 초안${j}입니다.`, 확인필요: [] });
  const 옛 = { schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'old', at: 지금ms - 60e3, drafts: [초안(0), 초안(1), 초안(2)] }] };
  write(대기, JSON.stringify(옛));
  // 펼친 꼴
  const 읽음 = 초안대기읽기(dir, 지금ms);
  assert.deepEqual([읽음.묶음.map((b) => [b.batchKey, b.drafts.length]), 읽음.정리할것], [[['old:d0', 1], ['old:d1', 1], ['old:d2', 1]], true]);
  // 앞 두 건을 보내고 기록만 남긴 채 죽었다: 대기열은 옛 꼴 그대로다
  write(기록, JSON.stringify({ schema: 'synk-auto-mail-notified-drafts/v1', batches: ['old:d0', 'old:d1'] }));
  assert.deepEqual(초안대기읽기(dir, 지금ms).묶음.map((b) => b.batchKey), ['old:d2']);
  const m = 맥(w, { deps: { 메일: async () => ({ status: 'ok', important: [], drafts: [], batchKey: null, detail: {} }) } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.equal(r.detail.draftsNotified, true);
  assert.equal(m.보낸.length, 1);
  assert.match(m.보낸[0], /옛 초안2/);
  assert.doesNotMatch(m.보낸[0], /옛 초안0|옛 초안1/);
  assert.deepEqual(JSON.parse(읽(기록)).batches, ['old:d0', 'old:d1', 'old:d2']);
  assert.ok(!fs.existsSync(대기));
  // 부모 열쇠를 이미 보냈으면(예전 꼴 기록) 통째로 뺀다
  write(대기, JSON.stringify(옛));
  write(기록, JSON.stringify({ schema: 'synk-auto-mail-notified-drafts/v1', batches: ['old'] }));
  assert.deepEqual(초안대기읽기(dir, 지금ms).묶음, []);
  // 첫 통만 성공하고 둘째 통이 실패해도, 기록은 건별 열쇠뿐이고 남은 건은 대기열에 남는다
  fs.rmSync(기록);
  const 긴 = (j) => ({ ...초안(j), 본문: Array.from({ length: 12 }, () => `${j}${'가'.repeat(200)}`).join('\n') });
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'big', at: 지금ms - 60e3, drafts: [긴(0), 긴(1), 긴(2)] }] }));
  let 통 = 0;
  const m2 = 맥(w, { deps: { 메일: async () => ({ status: 'ok', important: [], drafts: [], batchKey: null, detail: {} }), send: async (x) => { m2.보낸.push(x); 통 += 1; return { ok: 통 === 1 }; } } });
  await 실행('mail-sweep', {}, m2.deps);
  const 보낸 = JSON.parse(읽(기록)).batches;
  assert.ok(보낸.length >= 1 && 보낸.every((k) => /^big:d\d$/.test(k)), `기록: ${보낸}`);
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.batchKey), ['big:d0', 'big:d1', 'big:d2'].filter((k) => !보낸.includes(k)));
});

test('답장 초안 r3 GA4: 옛 1건 묶음(legacy)이 대기 중이면 복구가 legacy:d0을 넣어도 겹치지 않고, 부모를 보냈으면 넣지 않는다', async (t) => {
  const { 초안대기더하기, 초안들대기더하기, 초안대기읽기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json');
  const d0 = { 계정: 'a@x.com', 대상: 'k@example.com', 제목: 'Re: 협업', 본문: '안녕하세요. 회신드립니다.', 확인필요: [] };
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'legacy', at: 지금ms, drafts: [d0] }] }));
  초안대기더하기(dir, { batchKey: 'legacy:d0', at: 지금ms, drafts: [d0] }, 지금ms);
  초안들대기더하기(dir, 'legacy', 지금ms, [d0], 지금ms);
  assert.deepEqual(초안대기읽기(dir, 지금ms).묶음.map((b) => b.batchKey), ['legacy:d0']);
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.batchKey), ['legacy:d0'], '파일도 건별 열쇠 한 건으로 정리된다');
  // 부모를 이미 보냈으면 건별 열쇠로도 넣지 않는다
  fs.rmSync(대기);
  write(path.join(dir, 'notified-draft-batches.json'), JSON.stringify({ schema: 'synk-auto-mail-notified-drafts/v1', batches: ['legacy'] }));
  초안들대기더하기(dir, 'legacy', 지금ms, [d0], 지금ms);
  assert.ok(!fs.existsSync(대기));
  // 작업(mail-sweep)도 같은 회차를 옛 1건 묶음과 겹쳐 보내지 않는다
  const { 실행 } = await imp('lib/작업.mjs');
  fs.rmSync(path.join(dir, 'notified-draft-batches.json'));
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending-drafts/v1', batches: [{ batchKey: 'legacy', at: 지금ms, drafts: [d0] }] }));
  const m = 맥(w, { deps: { 메일: async () => ({ status: 'ok', important: [], drafts: [d0], batchKey: 'legacy', detail: {} }) } });
  await 실행('mail-sweep', {}, m.deps);
  assert.equal(m.보낸.length, 1);
  assert.equal((m.보낸[0].match(/회신드립니다/g) || []).length, 1, '한 번만 싣는다');
  assert.deepEqual(JSON.parse(읽(path.join(dir, 'notified-draft-batches.json'))).batches, ['legacy:d0']);
});

test('답장 초안 r3 GA3 · GA7: Reply-To 표시 이름이 길어도 <주소>는 잘리지 않고, reply+123456@ 주소 속 숫자는 가려지지 않는다', async (t) => {
  const { 답장주소다듬기, 민감가리기, 초안파싱, 메일훑기 } = await imp('bin/메일훑기.mjs');
  const { 초안메일글 } = await imp('lib/작업.mjs');
  const 긴이름 = `"${'심사위원회 사무국 '.repeat(15)}" <Partner@Example.net>`;
  const 다듬 = 답장주소다듬기(긴이름);
  assert.ok(다듬.endsWith(' <Partner@Example.net>'), `원문 대소문자를 지킨다(GA4): ${다듬}`);
  assert.ok(다듬.length <= 50 + ' <Partner@Example.net>'.length);
  assert.equal(답장주소다듬기('reply+123456@example.net'), 'reply+123456@example.net');
  assert.equal(답장주소다듬기('알림 <reply+123456@example.net>'), '알림 <reply+123456@example.net>');
  assert.equal(답장주소다듬기('partner@example.net <partner@example.net>'), 'partner@example.net');
  assert.equal(답장주소다듬기('인증번호 482913 <a@b.co>'), '인증번호 [번호] <a@b.co>', '표시 이름은 가린다');
  for (const bad of ['', '주소 아님', 'x@y', `${'a'.repeat(130)}@example.net`]) assert.equal(답장주소다듬기(bad), '', bad);
  for (const s of ['reply+123456@example.net', '답장: reply+123456@example.net', '인증 안내 reply+123456@example.net', '010-1234-5678 reply+123456@example.net']) {
    assert.match(민감가리기(s), /reply\+123456@example\.net/, s);
  }
  assert.equal(민감가리기('인증번호 123456'), '인증번호 [번호]', '단독 여섯 자리는 여전히 가린다');
  assert.equal(민감가리기('+123456 7890'), '[전화]');
  // 초안파싱 · 초안메일글을 거쳐도 주소가 온전하다
  const 표 = new Map([[1, { 번호: 1, 계정: 'a@x.com', 보낸곳: 'x', 제목: '문의', 답장대상: 다듬 }], [2, { 번호: 2, 계정: 'a@x.com', 보낸곳: '알림 <reply+123456@example.net>', 제목: '협업' }]]);
  const 초안 = 초안파싱('{"초안":[{"번호":1,"본문":"회신드립니다."},{"번호":2,"본문":"회신드립니다."}]}', 표);
  assert.deepEqual(초안.map((d) => d.대상), [다듬, '알림 <reply+123456@example.net>']);
  const 글 = 초안메일글(초안, 지금ms);
  assert.ok(글.includes(다듬) && 글.includes('<Partner@Example.net>'), 글);
  assert.ok(글.includes('<reply+123456@example.net>'), 글);
  // E2E: 목록 머리 · 본문 머리 Reply-To 모두
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const g = 초안메일({ 'rt-a@x.com': [
    { id: 'a1', t: n - 50, from: '공모전 <noreply@contest.org>', replyTo: 긴이름, subject: '서류 보완 요청', snippet: '보완해 주세요' },
    { id: 'a2', t: n - 40, from: '김 <kim@example.com>', subject: '협업 제안', snippet: '협업' },
  ] }, { 본문: { a2: { mimeType: 'text/plain', headers: [{ name: 'Reply-To', value: '협업 담당 <reply+123456@example.net>' }], body: { data: b64('협업 회신 부탁드립니다.') } } } });
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["2통"],"중요":["답장 필요"],"답장필요":[1,2]}', 초안생성: async (x) => JSON.stringify({ 초안: JSON.parse(x).map((m) => ({ 번호: m.번호, 본문: '회신드립니다.' })) }) });
  assert.deepEqual(r.drafts.map((d) => d.대상), [다듬, '협업 담당 <reply+123456@example.net>']);
  assert.match(읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md')), /→ 협업 담당 <reply\+123456@example\.net>/);
});

test('답장 초안 r3 GA6 · CA1 · CA4 민감가리기: 문장 끝 마침표 뒤 · 1을 붙인 북미 번호도 가리고, 날짜와 판 번호는 남기며 세 번 가려도 같다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  const 기대 = { '(415) 555-0137': '[전화]', '(415) 555-0137.': '[전화].', '415-555-0137.': '[전화].', '415.555.0137.': '[전화].', '1-415-555-0137': '[전화]', '1-415-555-0137.': '[전화].', '+1-415-555-0137': '[전화]', '+1 (415) 555-0137.': '[전화].' };
  for (const [x, y] of Object.entries(기대)) {
    const a = 민감가리기(`Call me at ${x}`);
    assert.equal(a, `Call me at ${y}`, x);
    assert.equal(민감가리기(민감가리기(민감가리기(a))), a, `${x} 멱등`);
  }
  for (const 남김 of ['마감 2026-12-10', '기간 2026-12-10-2026-12-31', 'version 1.415.555.0137']) assert.equal(민감가리기(남김), 남김, 남김);
  // 연도에 이어 붙은 숫자는 전화 일부로 쪼개 가리지 않는다(13자리 이상이라 번호 규칙이 통째로 가린다)
  const 이음 = 민감가리기('ref 2026-415-555-0137');
  assert.doesNotMatch(이음, /\[전화\]/);
  assert.doesNotMatch(이음, /555-0137/);
});

test('답장 초안 r4 GA6 · CA2 본문뽑기: 적힌 charset을 먼저 따르고(euc-kr C3 B6 → 철, iso-2022-jp), 없거나 us-ascii · 모르는 라벨이면 utf-8로 푼다', async () => {
  const { 본문뽑기, 글자표 } = await imp('bin/메일훑기.mjs');
  const 파트 = (ct, buf) => ({ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: ct }], body: { data: buf.toString('base64url') } });
  const 안녕euc = Buffer.from([0xbe, 0xc8, 0xb3, 0xe7, 0xc7, 0xcf, 0xbc, 0xbc, 0xbf, 0xe4]);
  // C3 B6은 UTF-8로도 맞는 바이트(ö)지만 euc-kr로 적혀 있으면 「철」이다
  assert.equal(본문뽑기(파트('text/plain; charset=euc-kr', Buffer.from([0xc3, 0xb6]))), '철', 'euc-kr C3 B6');
  assert.equal(본문뽑기(파트('text/plain; charset=euc-kr', 안녕euc)), '안녕하세요', 'euc-kr 바이트');
  // iso-2022-jp는 7비트라 UTF-8로도 오류 없이 풀리지만, 적힌 대로 풀어야 「こんにちは」다
  const jis = Buffer.from([0x1b, 0x24, 0x42, 0x24, 0x33, 0x24, 0x73, 0x24, 0x4b, 0x24, 0x41, 0x24, 0x4f, 0x1b, 0x28, 0x42]);
  assert.equal(본문뽑기(파트('text/plain; charset=ISO-2022-JP', jis)), 'こんにちは', 'iso-2022-jp');
  assert.equal(본문뽑기(파트('text/plain; charset=shift_jis', Buffer.from([0x82, 0xb1, 0x82, 0xf1]))), 'こん', 'shift_jis');
  assert.equal(본문뽑기(파트('text/plain; charset=iso-8859-1', Buffer.from([0x63, 0x61, 0x66, 0xe9]))), 'café', 'latin-1 바이트');
  // charset이 없거나 utf-8 · us-ascii · 모르는 라벨이면 utf-8(us-ascii로 잘못 적힌 UTF-8도 깨지지 않는다)
  for (const ct of ['text/plain', 'text/plain; charset=UTF-8', 'text/plain; charset=utf8', 'text/plain; charset=us-ascii', 'text/plain; charset="ascii"', 'text/plain; charset=x-unknown-9']) {
    assert.equal(본문뽑기(파트(ct, Buffer.from('안녕 UTF-8 본문'))), '안녕 UTF-8 본문', ct);
  }
  assert.deepEqual(['us-ascii', 'ascii', 'utf8', 'gbk', 'big5', 'utf-16', 'replacement'].map((c) => 글자표(`text/plain; charset=${c}`)), ['utf-8', 'utf-8', 'utf-8', 'gbk', 'big5', 'utf-16le', 'utf-8']);
});

test('답장 초안 r3 CA3: 초안 건별 대기열은 60건(20회차 × 3), 보낸 기록은 600건(200회차 × 3)까지 두고 README도 같다', async (t) => {
  const { 초안대기최대, 초안알린묶음최대, 초안대기쓰기 } = await imp('bin/메일훑기.mjs');
  const { 실행 } = await imp('lib/작업.mjs');
  assert.deepEqual([초안대기최대, 초안알린묶음최대], [60, 600]);
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const d = { 계정: 'a@x.com', 대상: 'k@example.com', 제목: 'Re: x', 본문: '회신드립니다.', 확인필요: [] };
  assert.deepEqual(초안대기쓰기(dir, Array.from({ length: 61 }, (_, i) => ({ batchKey: `q${i}:d0`, at: 지금ms, drafts: [d] }))), { 밀린수: 1 });
  fs.rmSync(path.join(dir, 'pending-drafts.json'));
  const 옛기록 = Array.from({ length: 599 }, (_, i) => `old${i}:d0`);
  write(path.join(dir, 'notified-draft-batches.json'), JSON.stringify({ schema: 'synk-auto-mail-notified-drafts/v1', batches: 옛기록 }));
  const m = 맥(w, { deps: { 메일: async () => ({ status: 'ok', important: [], drafts: [d, d], batchKey: 'nk', detail: {} }) } });
  await 실행('mail-sweep', {}, m.deps);
  const 기록 = JSON.parse(읽(path.join(dir, 'notified-draft-batches.json'))).batches;
  assert.deepEqual([기록.length, 기록[0], 기록.at(-1)], [600, 'old1:d0', 'nk:d1']);
  assert.match(읽(path.join(AUTO, 'README.md')), /7일·20회차분\(최대 60건\)/);
});

// ---------- 답장 초안 교차 검수 r4(GA1~GA10 · CA1~CA2) ----------

test('답장 초안 r4 GA1: last-draft-batch.json을 읽지 못하면(EACCES · EISDIR) 지우지 않고 오류만 남기며, JSON이 깨졌을 때만 격리한다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 예고 = path.join(dir, 'last-draft-batch.json');
  fs.mkdirSync(path.join(예고, '안'), { recursive: true }); // 파일 자리에 폴더: 읽기가 ENOENT가 아닌 오류로 실패한다(EACCES와 같은 경우)
  const 초안생성 = async (x) => s.초안답(JSON.parse(x));
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성 });
  assert.equal(r.status, 'ok');
  assert.match(r.detail.draftQueueError, /^E[A-Z]+$/);
  assert.ok(fs.statSync(예고).isDirectory() && fs.existsSync(path.join(예고, '안')), '읽지 못한 복구 파일은 지우지 않는다');
  // 초안은 그래도 대기열에 들어간다
  assert.deepEqual(JSON.parse(읽(path.join(dir, 'pending-drafts.json'))).batches.map((b) => b.batchKey), [`${r.batchKey}:d0`, `${r.batchKey}:d1`]);
  // 깨진 JSON은 옆 파일로 격리하고 손상으로 알린다
  fs.rmSync(예고, { recursive: true });
  write(예고, '{"batchKey": 깨짐');
  const r2 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 300e3, 요약: s.요약, 초안생성 });
  assert.equal(r2.detail.pendingDraftsCorrupt, true);
  assert.ok(!fs.existsSync(예고));
  assert.equal(읽(path.join(dir, `last-draft-batch.corrupt-${지금ms + 300e3}.json`)), '{"batchKey": 깨짐');
});

test('답장 초안 r4 GA8 · r5 GA5: 예전 last-batch.json의 초안을 대기열에도 last-draft-batch.json에도 못 옮기면 회차는 멈추지 않고 옛 초안을 last-batch.json에 남긴다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 초안생성 = async (x) => s.초안답(JSON.parse(x));
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성 });
  const 대기 = path.join(dir, 'pending-drafts.json'), 예고 = path.join(dir, 'last-draft-batch.json'), 옛예고 = path.join(dir, 'last-batch.json');
  fs.rmSync(대기, { force: true });
  fs.mkdirSync(대기, { recursive: true });
  fs.mkdirSync(path.join(예고, '안'), { recursive: true });
  const 옛 = JSON.stringify({ batchKey: r.batchKey, date: '2026-12-05', accounts: {}, at: 지금ms, important: [], drafts: r.drafts });
  write(옛예고, 옛);
  const r2 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 300e3, 요약: s.요약, 초안생성 });
  assert.equal(r2.status, 'ok');
  // 두 곳 모두 같은 EISDIR이면 한 번만 적는다(r5 GA4 초안오류더하기). 서로 다른 오류가 모두 남는지는 r5 GA4 시험이 본다.
  assert.match(r2.detail.draftQueueError, /^E[A-Z]+(?:; E[A-Z]+)*$/);
  const 남은 = JSON.parse(읽(옛예고));
  assert.equal(남은.recoveredPhase1, true, '커서 · 알림은 다시 적용되지 않게 표시한다');
  assert.deepEqual(남은.legacyDrafts.map((x) => [x.batchKey, x.drafts.length]), [[r.batchKey, r.drafts.length]], '옛 초안은 사라지지 않는다');
  // 권한이 풀리면 다음 회차가 대기열로 옮기고 그제야 지운다
  fs.rmSync(대기, { recursive: true });
  fs.rmSync(예고, { recursive: true });
  const r3 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 600e3, 요약: s.요약, 초안생성 });
  assert.equal(r3.status, 'ok');
  assert.ok(!fs.existsSync(옛예고));
  assert.ok(JSON.parse(읽(대기)).batches.some((b) => b.batchKey === `${r.batchKey}:d0`));
});

test('답장 초안 r4 GA2: 복구 파일만 적고 요약 파일에 초안 절을 붙이기 전에 끊긴 회차는 ### 답장 초안과 draft-batch 표식부터 붙인 뒤 대기열에 넣는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 어제 = path.join(s.w.p.exports, 'mail-sweep', '2026-12-04.md');
  write(어제, '## 메일 요약\n\n- 1통\n\n<!-- batch:kk -->\n');
  const 초안 = [{ 계정: 'a@x.com', 대상: '김 <kim@example.com>', 제목: 'Re: 강연', 본문: '안녕하세요. 강연 건 회신드립니다.', 확인필요: ['희망 일정'] }];
  write(path.join(dir, 'last-draft-batch.json'), JSON.stringify({ schema: 'synk-auto-mail-last-draft/v1', batchKey: 'kk', date: '2026-12-04', at: 지금ms - 86_400_000, drafts: 초안 }));
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: async () => '{"요약":["1통"],"중요":[],"답장필요":[]}' });
  assert.equal(r.status, 'ok');
  assert.equal(읽(어제), '## 메일 요약\n\n- 1통\n\n<!-- batch:kk -->\n\n### 답장 초안\n\n#### 1. a@x.com → 김 <kim@example.com>\n- 제목: Re: 강연\n- 확인 필요: 희망 일정\n\n안녕하세요. 강연 건 회신드립니다.\n\n<!-- draft-batch:kk -->\n');
  assert.deepEqual(JSON.parse(읽(path.join(dir, 'pending-drafts.json'))).batches.map((b) => b.batchKey), ['kk:d0']);
  assert.ok(!fs.existsSync(path.join(dir, 'last-draft-batch.json')));
  // 이미 초안 표식이 있으면 다시 붙이지 않는다
  write(path.join(dir, 'last-draft-batch.json'), JSON.stringify({ schema: 'synk-auto-mail-last-draft/v1', batchKey: 'kk', date: '2026-12-04', at: 지금ms - 86_400_000, drafts: 초안 }));
  const 전 = 읽(어제);
  await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 300e3, 요약: async () => '{"요약":["1통"],"중요":[],"답장필요":[]}' });
  assert.equal(읽(어제), 전);
});

test('답장 초안 r4 GA3: last-draft-batch.json의 21회차(63건)는 오래된 순으로 넣어 가장 오래된 3건만 밀리고 최신 20회차 60건이 남는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  write(path.join(s.w.p.exports, 'mail-sweep', '2026-12-04.md'), Array.from({ length: 21 }, (_, i) => `<!-- batch:r${i} -->\n<!-- draft-batch:r${i} -->`).join('\n') + '\n');
  const 회차 = (i) => ({ batchKey: `r${i}`, date: '2026-12-04', at: 지금ms - 86_400_000 + i * 60e3, drafts: [0, 1, 2].map((j) => ({ 계정: 'a@x.com', 대상: 'k@example.com', 제목: `Re: ${i}-${j}`, 본문: `회신 ${i}-${j}`, 확인필요: [] })) });
  // 파일 안 차례를 일부러 섞는다(가장 오래된 r0을 맨 앞에, 나머지는 거꾸로)
  const [첫, ...older] = [회차(0), ...Array.from({ length: 20 }, (_, k) => 회차(20 - k))];
  write(path.join(dir, 'last-draft-batch.json'), JSON.stringify({ schema: 'synk-auto-mail-last-draft/v1', ...첫, older }));
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: async () => '{"요약":["x"],"중요":[],"답장필요":[]}' });
  assert.equal(r.detail.pendingDraftsOverflow, 3);
  const 남은 = JSON.parse(읽(path.join(dir, 'pending-drafts.json'))).batches.map((b) => b.batchKey);
  assert.equal(남은.length, 60);
  assert.deepEqual([남은[0], 남은.at(-1)], ['r1:d0', 'r20:d2']);
  assert.ok(!남은.some((k) => k.startsWith('r0:')), '가장 오래된 r0 3건만 밀린다');
  assert.ok(!fs.existsSync(path.join(dir, 'last-draft-batch.json')));
});

test('답장 초안 r4 GA4 · GA9 · GA10 · CA1: 회신 주소는 원문 대소문자 · 아포스트로피를 지키고, 표시 이름이 120자를 넘어도 원본 From에서 온전히 뽑는다', async (t) => {
  const { 답장주소다듬기, 원본주소, 보낸곳종류, 본문읽기, 메일훑기 } = await imp('bin/메일훑기.mjs');
  const { 초안메일글 } = await imp('lib/작업.mjs');
  assert.equal(답장주소다듬기('Partner@Example.net'), 'Partner@Example.net');
  assert.equal(답장주소다듬기("팀 <o'connor@example.net>"), "팀 <o'connor@example.net>");
  assert.equal(답장주소다듬기("o'connor@example.net"), "o'connor@example.net");
  assert.equal(원본주소('"Kim, Lee" <Kim.Lee+tag_1@Mail.Example.co.kr>'), 'Kim.Lee+tag_1@Mail.Example.co.kr');
  assert.equal(원본주소('x <a@b.com>, 진짜 <Real@Example.com>'), 'Real@Example.com', '꺾쇠는 마지막 것');
  for (const bad of ['a@b.com@c.com', 'a b@', '<a\u0000b@c.com>', '@example.com']) assert.equal(원본주소(bad), '', JSON.stringify(bad));
  assert.equal(보낸곳종류('Partner <NoReply@Example.go.kr>'), '플랫폼', '분류는 소문자로 본다');
  // 본문 머리: Reply-To가 없으면 원본 From
  const 가짜 = (headers) => async () => 응답(200, { id: 'm1', payload: { mimeType: 'text/plain', headers, body: { data: b64('본문') } } });
  assert.equal((await 본문읽기({ email: 'a@x.com', id: 'm1', token: 't', fetch: 가짜([{ name: 'From', value: "팀 <O'Connor@Example.net>" }]) })).답장대상, "팀 <O'Connor@Example.net>");
  assert.equal((await 본문읽기({ email: 'a@x.com', id: 'm1', token: 't', fetch: 가짜([{ name: 'From', value: 'x@y.com' }, { name: 'Reply-To', value: 'Desk@Example.com' }]) })).답장대상, 'Desk@Example.com');
  // E2E: 목록 머리 From의 표시 이름이 길어 보낸곳(120자)이 주소 중간에서 잘려도 대상은 온전하다
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const 긴From = `"${'심사위원회 사무국 '.repeat(15)}" <Partner@Example.com>`;
  const g = 초안메일({ 'rt-a@x.com': [
    { id: 'a1', t: n - 50, from: 긴From, subject: '서류 보완 요청', snippet: '보완해 주세요' },
    { id: 'a2', t: n - 40, from: "팀 <o'connor@example.net>", subject: '협업 제안', snippet: '협업' },
  ] });
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["2통"],"중요":["답장 필요"],"답장필요":[1,2]}', 초안생성: async (x) => JSON.stringify({ 초안: JSON.parse(x).map((m) => ({ 번호: m.번호, 본문: '회신드립니다.' })) }) });
  assert.equal(r.status, 'ok');
  assert.ok(r.drafts[0].대상.endsWith(' <Partner@Example.com>'), r.drafts[0].대상);
  assert.equal(r.drafts[1].대상, "팀 <o'connor@example.net>");
  const 글 = 초안메일글(r.drafts, 지금ms);
  assert.ok(글.includes('<Partner@Example.com>') && 글.includes("팀 <o'connor@example.net>"), 글);
});

test('답장 초안 r4 GA5 민감가리기: 이메일 주소 속 북미식 번호꼴(staff.415-555-0137@example.net)은 세 번 가려도 남고, 진짜 번호는 계속 가린다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  const { 초안메일글 } = await imp('lib/작업.mjs');
  for (const s of ['staff.415-555-0137@example.net', '담당 <staff.415-555-0137@example.net>', '문의 staff.(415) 555-0137@example.net'.replace(/ /g, ''), 'x.1-415-555-0137@example.net']) {
    assert.equal(민감가리기(민감가리기(민감가리기(s))), s, s);
  }
  for (const [x, y] of Object.entries({ '415-555-0137.': '[전화].', '(415) 555-0137.': '[전화].', '1-415-555-0137': '[전화]', '415.555.0137.': '[전화].' })) assert.equal(민감가리기(`Call ${x}`), `Call ${y}`, x);
  const 글 = 초안메일글([{ 계정: 'a@x.com', 대상: '담당 <staff.415-555-0137@example.net>', 제목: 'Re: 문의', 본문: '회신은 staff.415-555-0137@example.net 로, 급하면 415-555-0137.', 확인필요: [] }], 지금ms);
  assert.ok(글.includes('→ 담당 <staff.415-555-0137@example.net>'), 글);
  assert.ok(글.includes('회신은 staff.415-555-0137@example.net 로, 급하면 [전화].'), 글);
});

test('답장 초안 r4 GA7: 초안 요청이 진행 중일 때 마감 타이머로 끊겨도 draftError는 TIME_BUDGET이다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  write(path.join(s.w.p.cred, 'claude-keys.json'), JSON.stringify(번들()));
  let 불림 = 0;
  const fetch = async (url, o = {}) => {
    if (new URL(url).hostname === 'api.anthropic.com') {
      불림 += 1;
      // 응답 없이 걸려 있다가 신호가 끊기면 그 까닭으로 실패한다
      return new Promise((_, no) => { o.signal.addEventListener('abort', () => no(o.signal.reason), { once: true }); });
    }
    return s.g.fetch(url, o);
  };
  // 마감 타이머(남은 115초)만 짧게 줄여 실제로 진행 중 마감을 일으킨다
  const 원 = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...a) => 원(fn, ms === 115_000 ? 20 : ms, ...a);
  let r;
  try { r = await 메일훑기({ p: s.w.p, fetch, now: 지금ms, 요약: s.요약, 예산ms: 120_000, 시계: () => 0 }); } finally { globalThis.setTimeout = 원; }
  assert.equal(r.status, 'ok');
  assert.equal(불림, 1);
  assert.equal(r.detail.draftError, 'TIME_BUDGET');
  assert.equal(r.drafts.length, 0);
});

// ---------- 답장 초안 교차 검수 r5(GA1~GA11 · CA1~CA3) ----------

test('답장 초안 r5 GA1 · GA7 · GA11 · CA2 원본주소: 꺾쇠가 있으면 꺾쇠 안만 보고 국제화 주소를 받으며, 맨 주소는 감싼 따옴표만 벗긴다', async () => {
  const { 원본주소, 답장주소다듬기 } = await imp('bin/메일훑기.mjs');
  const 기대 = {
    '팀 <지원ops@example.net>': '지원ops@example.net',
    '팀 <지원@example.net>': '지원@example.net',
    '"billing@corp.com" <담당@회사.한국>': '담당@회사.한국',
    'x <a@b.com>, 진짜 <Real@Example.com>': 'Real@Example.com',
    "'kim@example.net'": 'kim@example.net',
    '"a@b.com"': 'a@b.com',
    "o'connor@example.net": "o'connor@example.net",
    "연락처: 'o'connor@example.net'": "o'connor@example.net",
    'Partner@Example.net': 'Partner@Example.net',
  };
  for (const [x, y] of Object.entries(기대)) assert.equal(원본주소(x), y, x);
  // 꺾쇠가 있는데 안이 주소가 아니면 표시 이름 속 주소나 조각으로 내려가지 않는다
  for (const bad of ['"billing@corp.com" <없음>', 'ops@example.net <지원 ops@example.net>', '"billing@corp.com" <a@b>', '<a\u0000b@c.com>', 'x@y.com <>']) assert.equal(원본주소(bad), '', JSON.stringify(bad));
  // 꺾쇠 없는 맨 주소가 유니코드 글자 · 제어문자 · 「@」에 붙은 조각이면 받지 않는다
  for (const bad of ['지원ops@example.net', 'ops@example.net한', 'a\u0001b@c.com', 'a@b.com@c.com', 'a b@', '@example.com']) assert.equal(원본주소(bad), '', JSON.stringify(bad));
  assert.equal(답장주소다듬기('팀 <지원ops@example.net>'), '팀 <지원ops@example.net>');
  assert.equal(답장주소다듬기('"billing@corp.com" <담당@회사.한국>'), 'billing@corp.com <담당@회사.한국>');
});

test('답장 초안 r5 GA2 · GA9 · CA1 · CA3 본문뽑기: 옛 charset 머리에 Gmail이 UTF-8로 바꾼 본문은 UTF-8로, 원래 바이트는 적힌 charset으로 푼다', async () => {
  const { 본문뽑기 } = await imp('bin/메일훑기.mjs');
  const 파트 = (ct, buf) => ({ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: ct }], body: { data: buf.toString('base64url') } });
  // ① euc-kr 원시 바이트 C3 B6(UTF-8로는 ö라 한글이 없다) → 철
  assert.equal(본문뽑기(파트('text/plain; charset=euc-kr', Buffer.from([0xc3, 0xb6]))), '철', '①');
  // ② euc-kr 머리 + Gmail UTF-8 한국어
  assert.equal(본문뽑기(파트('text/plain; charset=euc-kr', Buffer.from('안녕하세요 공모전', 'utf8'))), '안녕하세요 공모전', '②');
  assert.equal(본문뽑기(파트('text/plain; charset="ks_c_5601-1987"', Buffer.from('안녕하세요 공모전', 'utf8'))), '안녕하세요 공모전', '② ks_c');
  // ③ iso-8859-1 머리 + Gmail UTF-8
  assert.equal(본문뽑기(파트('text/plain; charset=iso-8859-1', Buffer.from('café', 'utf8'))), 'café', '③');
  assert.equal(본문뽑기(파트('text/plain; charset=windows-1252', Buffer.from('café', 'utf8'))), 'café', '③ windows-1252');
  // ④ iso-8859-1 원시 바이트(0xE9)
  assert.equal(본문뽑기(파트('text/plain; charset=iso-8859-1', Buffer.from([0x63, 0x61, 0x66, 0xe9]))), 'café', '④');
  // ⑤ iso-2022-jp는 적힌 대로
  const jis = Buffer.from([0x1b, 0x24, 0x42, 0x24, 0x33, 0x24, 0x73, 0x24, 0x4b, 0x24, 0x41, 0x24, 0x4f, 0x1b, 0x28, 0x42]);
  assert.equal(본문뽑기(파트('text/plain; charset=iso-2022-jp', jis)), 'こんにちは', '⑤');
  // 원래 euc-kr 바이트와 그 밖 라벨은 그대로
  assert.equal(본문뽑기(파트('text/plain; charset=euc-kr', Buffer.from([0xbe, 0xc8, 0xb3, 0xe7, 0xc7, 0xcf, 0xbc, 0xbc, 0xbf, 0xe4]))), '안녕하세요');
  assert.equal(본문뽑기(파트('text/plain; charset=shift_jis', Buffer.from([0x82, 0xb1, 0x82, 0xf1]))), 'こん');
});

test('답장 초안 r5 GA3 · GA8 민감가리기: 북미식 번호 뒤 「@」는 실제 도메인일 때만 주소로 보고, % 든 로컬 파트도 지킨다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  assert.equal(민감가리기('Call (415) 555-0137@9am'), 'Call [전화]@9am');
  assert.equal(민감가리기('Call 415-555-0137@9am'), 'Call [전화]@9am');
  for (const s of ['desk.415-555-0137%west@example.net', 'staff.415-555-0137@example.net']) assert.equal(민감가리기(민감가리기(s)), s, s);
  for (const [x, y] of Object.entries({ '415-555-0137.': '[전화].', '(415) 555-0137.': '[전화].', '1-415-555-0137': '[전화]', '415.555.0137.': '[전화].' })) assert.equal(민감가리기(`Call ${x}`), `Call ${y}`, x);
});

test('답장 초안 r5 GA4: last-draft-batch.json이 두 회차 연달아 깨져도 격리본은 시각을 붙여 따로 남는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 예고 = path.join(dir, 'last-draft-batch.json');
  const 요약 = async () => '{"요약":["x"],"중요":[],"답장필요":[]}';
  write(예고, '{"첫": 깨짐');
  await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약 });
  write(예고, '{"둘": 깨짐');
  await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 300e3, 요약 });
  assert.equal(읽(path.join(dir, `last-draft-batch.corrupt-${지금ms}.json`)), '{"첫": 깨짐');
  assert.equal(읽(path.join(dir, `last-draft-batch.corrupt-${지금ms + 300e3}.json`)), '{"둘": 깨짐');
});

test('답장 초안 r5 GA6: 최신 60건이 대기 중일 때 오래된 복구분을 합쳐도 시각 순으로 늘어놓아 가장 오래된 것부터 빠진다', async (t) => {
  const { 초안대기쓰기, 초안대기더하기, 초안들대기더하기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const d = { 계정: 'a@x.com', 대상: 'k@example.com', 제목: 'Re: x', 본문: '회신드립니다.', 확인필요: [] };
  const 대기키 = () => JSON.parse(읽(path.join(dir, 'pending-drafts.json'))).batches.map((b) => b.batchKey);
  초안대기쓰기(dir, Array.from({ length: 60 }, (_, i) => ({ batchKey: `n${i}:d0`, at: 지금ms + i * 1000, drafts: [d] })));
  assert.equal(초안대기더하기(dir, { batchKey: 'old:d0', at: 지금ms - 3600e3, drafts: [d] }, 지금ms + 60e3).밀린수, 1);
  let 키 = 대기키();
  assert.deepEqual([키.length, 키[0], 키.at(-1)], [60, 'n0:d0', 'n59:d0']);
  assert.ok(!키.includes('old:d0'), '오래된 복구분이 최신 건을 밀어내지 않는다');
  // 중간 시각의 복구분은 제자리에 들어가고 가장 오래된 n0이 빠진다
  초안들대기더하기(dir, 'mid', 지금ms + 30_500, [d], 지금ms + 60e3);
  키 = 대기키();
  assert.deepEqual([키.length, 키[0], 키.indexOf('mid:d0'), 키.at(-1)], [60, 'n1:d0', 30, 'n59:d0']);
});

test('답장 초안 r5 GA5 · GA10: 옛 초안을 대기열 · 복구 파일 어디에도 못 옮겨도 새 메일 요약 · 중요 알림 · 커서는 확정되고 옛 초안은 남는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json'), 예고 = path.join(dir, 'last-draft-batch.json'), 옛예고 = path.join(dir, 'last-batch.json');
  write(path.join(s.w.p.exports, 'mail-sweep', '2026-12-04.md'), '## 메일 요약\n\n- 1통\n\n<!-- batch:old -->\n');
  const 옛초안 = [{ 계정: 'a@x.com', 대상: 'k@example.com', 제목: 'Re: 옛', 본문: '옛 회신입니다.', 확인필요: [] }];
  write(옛예고, JSON.stringify({ batchKey: 'old', date: '2026-12-04', accounts: {}, at: 지금ms - 86_400_000, important: [], drafts: 옛초안 }));
  fs.mkdirSync(대기, { recursive: true });
  fs.mkdirSync(path.join(예고, '안'), { recursive: true });
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성: async (x) => s.초안답(JSON.parse(x)) });
  assert.equal(r.status, 'ok');
  assert.ok(r.batchKey && r.important.length >= 2, '새 메일 1단계는 그대로 돈다');
  assert.match(읽(path.join(s.w.p.exports, 'mail-sweep', '2026-12-05.md')), new RegExp(`<!-- batch:${r.batchKey} -->`));
  assert.ok(JSON.parse(읽(path.join(dir, 'pending-alerts.json'))).batches.some((b) => b.batchKey === r.batchKey), '중요 알림이 대기열에 들어간다');
  assert.ok(Object.keys(JSON.parse(읽(path.join(dir, 'cursors.json'))).accounts).length >= 2, '커서가 확정된다');
  assert.match(r.detail.draftQueueError, /E[A-Z]+/);
  assert.equal(r.detail.legacyDraftsHeld, 1);
  const 남은 = JSON.parse(읽(옛예고));
  assert.equal(남은.recoveredPhase1, true);
  assert.ok(!남은.accounts && !남은.important, '확정된 커서 · 알림은 다시 적용되지 않는다');
  assert.deepEqual(남은.legacyDrafts.map((x) => x.batchKey), ['old']);
  // 장애가 풀리면 다음 회차가 옛 초안을 대기열로 옮기고 그제야 지운다
  fs.rmSync(대기, { recursive: true });
  fs.rmSync(예고, { recursive: true });
  const r2 = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms + 300e3, 요약: s.요약 });
  assert.equal(r2.status, 'ok');
  assert.ok(!fs.existsSync(옛예고));
  assert.ok(JSON.parse(읽(대기)).batches.some((b) => b.batchKey === 'old:d0'), '옛 초안이 증발하지 않는다');
});

// ---------- 답장 초안 r5 GA4(초안오류더하기) ----------

test('답장 초안 r5 GA4: 대기열 EACCES와 복구 파일 EISDIR이 겹치면 draftQueueError에 두 오류가 모두 남는다(뒤 오류가 앞 오류를 덮지 않는다)', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const s = await 초안세상(t);
  const dir = path.join(s.w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-drafts.json'), 예고 = path.join(dir, 'last-draft-batch.json'), 옛예고 = path.join(dir, 'last-batch.json');
  write(path.join(s.w.p.exports, 'mail-sweep', '2026-12-04.md'), '## 메일 요약\n\n- 1통\n\n<!-- batch:old -->\n');
  write(옛예고, JSON.stringify({ batchKey: 'old', date: '2026-12-04', accounts: {}, at: 지금ms - 86_400_000, important: [],
    drafts: [{ 계정: 'a@x.com', 대상: 'k@example.com', 제목: 'Re: 옛', 본문: '옛 회신입니다.', 확인필요: [] }] }));
  fs.mkdirSync(path.join(예고, '안'), { recursive: true }); // 복구 파일 자리에 폴더: EISDIR
  // 대기열 읽기는 권한 오류(EACCES)로 실패한다
  const 본읽기 = fs.readFileSync;
  fs.readFileSync = function (f, ...rest) {
    if (typeof f === 'string' && path.resolve(f) === path.resolve(대기)) throw Object.assign(new Error(`EACCES: permission denied, open '${f}'`), { code: 'EACCES' });
    return 본읽기.call(this, f, ...rest);
  };
  t.after(() => { fs.readFileSync = 본읽기; });
  const r = await 메일훑기({ p: s.w.p, fetch: s.g.fetch, now: 지금ms, 요약: s.요약, 초안생성: async (x) => s.초안답(JSON.parse(x)) });
  fs.readFileSync = 본읽기;
  assert.equal(r.status, 'ok');
  assert.match(r.detail.draftQueueError, /EACCES/);
  assert.match(r.detail.draftQueueError, /EISDIR|EPERM/);
  assert.equal(new Set(r.detail.draftQueueError.split('; ')).size, r.detail.draftQueueError.split('; ').length, '같은 오류는 한 번만 적는다');
  assert.ok(r.detail.draftQueueError.length <= 160);
  assert.equal(r.detail.legacyDraftsHeld, 1);
});
