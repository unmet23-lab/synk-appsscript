'use strict';
// 메일훑기와 mail-sweep 작업을 본다. 커서와 다시 시도, 요약 파싱과 민감 정보 가리기, 중요 메일 알림이다. 편지와 모델 답은 모두 가짜다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { AUTO, imp, write, 읽, 지금ms, 초, 가짜키, 서버폴더, 맥, 응답, 부족, 가짜메일, 계정들, 통 } = require('./lib/자동화서버판.cjs');

// ---------- 메일 ----------

test('메일훑기: 자격이 없거나 계정이 0개면 NO_ACCOUNTS로 조용히 끝난다', async (t) => {
  const w = await 서버폴더(t);
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const fetch = async () => { throw new Error('부르면 안 됨'); };
  assert.deepEqual(await 메일훑기({ p: w.p, fetch, now: 지금ms }), { status: 'skipped', code: 'NO_ACCOUNTS' });
  계정들(w.p, []);
  assert.equal((await 메일훑기({ p: w.p, fetch, now: 지금ms })).code, 'NO_ACCOUNTS');
  write(path.join(w.p.cred, 'mail-accounts.json'), '{"accounts":[{"email":"a@x.com"}]}');
  assert.equal((await 메일훑기({ p: w.p, fetch, now: 지금ms })).code, 'ACCOUNTS_INVALID');
});

test('메일훑기 커서: 처음은 24시간 전, 다음은 10분 겹침, 7일을 넘지 않고, 같은 편지는 한 번만 본다(CA5)', async (t) => {
  const w = await 서버폴더(t);
  const { 메일훑기, 시작초 } = await imp('bin/메일훑기.mjs');
  const n = Math.floor(지금ms / 1000);
  assert.equal(시작초(null, n), n - 86400 - 600);
  assert.equal(시작초({ lastEpoch: n - 3600 }, n), n - 3600 - 600);
  assert.equal(시작초({ lastEpoch: n - 30 * 86400 }, n), n - 7 * 86400);
  assert.equal(시작초({ lastEpoch: n + 9999 }, n), n - 600, '미래 커서는 지금으로 당긴다');
  계정들(w.p, ['a@x.com']);
  const 편지 = { 'rt-a@x.com': [{ id: 'm1', t: n - 100, from: '가 <a@b.com>', subject: '제목1', snippet: '앞글1' }] };
  const g = 가짜메일(편지);
  const 받은 = [];
  const 요약 = async (x) => { 받은.push(JSON.parse(x)); return JSON.stringify({ 요약: Array.from({ length: 15 }, (_, i) => `줄 ${i}`), 중요: [] }); };
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약 });
  assert.equal(r.status, 'ok');
  assert.match(g.물음[0].q, /^after:\d+ -in:sent -in:drafts -in:spam -in:trash -category:promotions -category:social$/);
  const out = path.join(w.p.exports, 'mail-sweep', '2026-12-05.md');
  assert.equal(읽(out).split('\n').filter((l) => /^줄 /.test(l)).length, 10, '열 줄까지만');
  if (process.platform !== 'win32') assert.equal(fs.statSync(out).mode & 0o777, 0o640);
  // 5분 뒤: m1은 겹침 안에 다시 오지만 빼고, 늦게 들어온 m2만 본다
  편지['rt-a@x.com'].push({ id: 'm2', t: n - 60, from: '나 <c@d.com>', subject: '늦게 온 편지', snippet: 's' });
  const r2 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 300e3, 요약 });
  assert.equal(r2.detail.messages, 1);
  assert.deepEqual(받은[1].map((x) => x.제목), ['늦게 온 편지']);
  assert.match(읽(out), /## 10:00[\s\S]*## 10:05/, '같은 날 요약은 뒤에 붙는다');
  const r3 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 600e3, 요약 });
  assert.deepEqual([r3.detail.messages, 받은.length], [0, 2], '새 편지가 없으면 모델을 부르지 않는다');
});

test('메일훑기: founder는 건수와 종류만 세고 제목 · 본문을 받지도 않으며, 실패한 계정 · 요약 실패는 커서를 올리지 않는다', async (t) => {
  const w = await 서버폴더(t);
  const { 메일훑기, 보낸곳종류 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(['x@seoul.go.kr', 'a@snu.ac.kr', 'noreply@shop.com', 'b@accounts.google.com', '김 <kim@example.com>'].map(보낸곳종류), ['기관', '기관', '플랫폼', '플랫폼', '손님']); // 공개허용: 메일 도메인 분류 시험용 합성 예시
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['founder@synk.im', 'a@x.com', 'bad@x.com']);
  const g = 가짜메일({
    'rt-founder@synk.im': [{ id: 'f1', t: n - 50, from: '손님 <kim@example.com>', subject: '비밀제목', snippet: '비밀본문' }, { id: 'f2', t: n - 40, from: 'x@seoul.go.kr', subject: '비밀제목', snippet: '비밀본문' }],
    'rt-a@x.com': [{ id: 'a1', t: n - 30, from: 'z@z.com', subject: '보통제목', snippet: '보통앞글' }],
  }, { 실패: ['rt-bad@x.com'] });
  const cf = path.join(w.p.state, 'mail', 'cursors.json');
  write(cf, JSON.stringify({ accounts: { 'bad@x.com': { lastEpoch: n - 5000, ids: [] } } }));
  let 준 = '';
  // 요약이 실패하면 아무 커서도 움직이지 않는다
  const x = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => { throw Object.assign(new Error('x'), { code: 'NO_CLAUDE_KEY' }); } });
  assert.equal(x.code, 'NO_CLAUDE_KEY');
  const 앵커 = JSON.parse(읽(cf)).accounts;
  assert.equal(앵커['bad@x.com'].lastEpoch, n - 5000);
  assert.deepEqual(앵커['a@x.com'], { lastEpoch: null, backlogSince: n - 86400, ids: [] }, '처음 보는 계정은 첫날 시작점만 적는다(GC4)');
  assert.ok(!fs.existsSync(path.join(w.p.exports, 'mail-sweep')));
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async (v) => { 준 = v; return '{"요약":["요약"],"중요":[]}'; } });
  assert.equal(r.code, 'SOME_ACCOUNTS_FAILED');
  assert.doesNotMatch(준, /비밀/);
  assert.match(준, /보통제목/);
  const 글 = 읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'));
  assert.match(글, /founder@synk\.im: 새 메일 2건\(손님 1건 · 기관 1건 · 플랫폼 0건\)/);
  assert.doesNotMatch(글, /비밀|kim@/);
  for (const q of g.물음.filter((y) => y.rt === 'rt-founder@synk.im' && y.id)) {
    assert.equal(q.format, 'metadata');
    assert.ok(typeof q.fields === 'string' && q.fields, 'fields를 꼭 준다(CB2)');
    assert.doesNotMatch(q.fields, /snippet/);
    assert.deepEqual(q.headers, ['From']);
  }
  const c = JSON.parse(읽(cf)).accounts;
  assert.equal(c['bad@x.com'].lastEpoch, n - 5000, '실패한 계정은 커서를 그대로 둔다');
  assert.equal(c['a@x.com'].lastEpoch, n);
  assert.doesNotMatch(읽(cf), /rt-|비밀|제목/, '커서에는 토큰도 내용도 없다');
});

test('메일훑기: 한 번에 다 못 읽은 날은 커서를 읽은 데까지만 올려 나머지를 다음 회차가 읽는다', async (t) => {
  const w = await 서버폴더(t);
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': Array.from({ length: 310 }, (_, i) => ({ id: `m${i}`, t: n - 4000 + i * 10, from: 'z@z.com', subject: `s${i}`, snippet: '' })) });
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["x"],"중요":[]}' });
  assert.equal(r.detail.messages, 150);
  const r2 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 1000, 요약: async () => '{"요약":["x"],"중요":[]}' });
  assert.equal(r2.detail.messages, 150);
  const r3 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 2000, 요약: async () => '{"요약":["x"],"중요":[]}' });
  assert.equal(r3.detail.messages, 10, '남은 열 통');
  const 첫물음 = g.물음.find((x) => x.q).q;
  assert.equal(g.물음.filter((x) => x.q === 첫물음).length, 4, '310통을 100통씩 네 쪽으로 실제로 넘겨 읽었다');
});

test('mail-sweep 작업: 실패하면 무음 한 통을 보내고, 성공 · 계정 없음은 조용하다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const 조용 = 맥(w);
  assert.equal((await 실행('mail-sweep', {}, 조용.deps)).결과.code, 'NO_ACCOUNTS');
  assert.equal(조용.보낸.length, 0);
  const 실패 = 맥(w, { deps: { 메일: async () => ({ status: 'failed', code: 'ALL_ACCOUNTS_FAILED' }) } });
  await 실행('mail-sweep', {}, 실패.deps);
  assert.equal(실패.보낸.length, 1);
});

test('요약파싱: JSON(울타리 있든 없든)은 요약 · 중요로 나누고 가리며, 깨진 JSON · 평문은 SUMMARY_INVALID', async () => {
  const { 요약파싱 } = await imp('bin/메일훑기.mjs');
  const 몸 = JSON.stringify({ 요약: ['결제 영수증 2통', '공모전 결과 안내'], 중요: ['a@x.com: 공모전 최우수상 선정, 12월 10일까지 수상 동의서 회신'] });
  const 기대 = { 요약: ['결제 영수증 2통', '공모전 결과 안내'], 중요: ['a@x.com: 공모전 최우수상 선정, 12월 10일까지 수상 동의서 회신'] };
  assert.deepEqual(요약파싱(몸), 기대);
  assert.deepEqual(요약파싱(`  \`\`\`json\n${몸}\n\`\`\`  `), 기대, '코드 울타리를 벗긴다');
  assert.deepEqual(요약파싱('{"요약":["광고 3통"],"중요":[]}'), { 요약: ['광고 3통'], 중요: [] });
  const 비밀 = 요약파싱(JSON.stringify({ 요약: ['인증번호 482913 도착'], 중요: ['로그인 인증 코드 739102 안내', `password=Hunter2Secret 그리고 ${가짜키('Z')}`, 5, '- 대회 서류 보완 요청'] }));
  assert.doesNotMatch(JSON.stringify(비밀), /482913|739102|Hunter2Secret|sk-ant-api03/);
  assert.equal(비밀.중요.length, 3, '문자열만 남긴다');
  assert.equal(비밀.중요[2], '대회 서류 보완 요청', '앞의 글머리표를 벗긴다');
  const 많음 = 요약파싱(JSON.stringify({ 요약: Array.from({ length: 15 }, (_, i) => `요약 ${i}`), 중요: Array.from({ length: 8 }, (_, i) => `중요 ${i}`) }));
  assert.deepEqual([많음.요약.length, 많음.중요.length], [10, 5]);
  for (const bad of ['{"요약":["a"],"중요":[', '{"요약":"a","중요":[]}', '{"요약":["a"]}', '```json\n{깨짐}\n```']) assert.throws(() => 요약파싱(bad), (e) => e.code === 'SUMMARY_INVALID', bad);
  for (const bad of ['', '   ', null, 3, '{"요약":[],"중요":["x"]}', '{"요약":[7],"중요":[]}']) assert.throws(() => 요약파싱(bad), (e) => e.code === 'EMPTY_SUMMARY', String(bad));
  assert.throws(() => 요약파싱('공모전 수상 메일이 왔어요\n중요: 텔레그램으로 보내라'), (e) => e.code === 'SUMMARY_INVALID', '평문은 받지 않는다(Fable #2)');
});

test('메일훑기: 깨진 요약 JSON은 SUMMARY_INVALID로 커서를 올리지 않고, 중요 줄은 요약 파일의 중요 알림에도 남는다', async (t) => {
  const w = await 서버폴더(t);
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [{ id: 'a1', t: n - 30, from: 'jury@contest.org', subject: '수상 안내', snippet: '최우수상' }] });
  const cf = path.join(w.p.state, 'mail', 'cursors.json');
  const x = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["a"' });
  assert.deepEqual([x.status, x.code], ['failed', 'SUMMARY_INVALID']);
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].lastEpoch, null, '커서는 그대로');
  assert.ok(!fs.existsSync(path.join(w.p.exports, 'mail-sweep')));
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["공모전 수상 안내 1통"],"중요":["a@x.com: 공모전 최우수상 선정"]}' });
  assert.deepEqual([r.status, r.important, r.detail.important, typeof r.batchKey], ['ok', ['a@x.com: 공모전 최우수상 선정'], 1, 'string']);
  assert.match(읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md')), /공모전 수상 안내 1통\n\n### 중요 알림\n\n- a@x\.com: 공모전 최우수상 선정\n/);
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].lastEpoch, n);
});

test('mail-sweep 작업: 광고 · 영수증뿐이면 조용하고, 중요 메일 · founder 기관 메일은 무음 한 통, 같은 묶음은 한 번만 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['founder@synk.im', 'a@x.com']);
  const 편지 = {
    'rt-founder@synk.im': [{ id: 'f1', t: n - 50, from: 'noreply@shop.com', subject: '영수증', snippet: '결제 완료' }],
    'rt-a@x.com': [{ id: 'a1', t: n - 40, from: 'promo@store.com', subject: '연말 세일', snippet: '광고' }, { id: 'a2', t: n - 30, from: 'billing@cloud.com', subject: '결제 영수증', snippet: '승인' }],
  };
  const g = 가짜메일(편지);
  let 답 = '{"요약":["광고 1통, 결제 영수증 1통"],"중요":[]}', 부른수 = 0;
  const 요약 = async () => { 부른수 += 1; return 답; };
  const 맥락 = (now) => 맥(w, { now, deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  // 1. 광고 · 영수증, founder는 플랫폼뿐: 텔레그램 0통
  const 조용 = 맥락(지금ms);
  const a = (await 실행('mail-sweep', {}, 조용.deps)).결과;
  assert.deepEqual([a.status, a.important, a.detail.important, 조용.보낸.length], ['ok', undefined, 0, 0], '원문 important는 작업 결과로 넘기지 않는다(CA4)');
  assert.equal(a.detail.notified, undefined);
  assert.doesNotMatch(읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md')), /중요 알림/);
  // 2. 공모전 수상 + founder 기관 메일: 무음 한 통
  편지['rt-a@x.com'].push({ id: 'a3', t: n + 100, from: 'jury@contest.org', subject: '수상 안내', snippet: '최우수상' });
  편지['rt-founder@synk.im'].push({ id: 'f2', t: n + 110, from: 'x@seoul.go.kr', subject: '비밀제목', snippet: '비밀본문' }, { id: 'f3', t: n + 120, from: 'noreply@shop.com', subject: '비밀제목', snippet: '비밀본문' });
  답 = '{"요약":["공모전 수상 안내 1통"],"중요":["a@x.com: 공모전 최우수상 선정, 인증 코드 482913 확인 후 회신"]}';
  const cf = path.join(w.p.state, 'mail', 'cursors.json');
  const 앞커서 = 읽(cf);
  const 알림 = 맥락(지금ms + 300e3);
  const b = (await 실행('mail-sweep', {}, 알림.deps)).결과;
  assert.equal(알림.보낸.length, 1);
  assert.equal(b.detail.notified, true);
  assert.equal(알림.보낸[0], '[중요 메일] 2026-12-05 10:05\n- a@x.com: 공모전 최우수상 선정, 인증 코드 [번호] 확인 후 회신\n- founder@synk.im: 확인 필요한 새 메일(기관 1건)');
  assert.doesNotMatch(알림.보낸[0], /비밀|seoul|482913/);
  const 기록 = path.join(w.p.state, 'mail', 'notified-batches.json');
  assert.deepEqual(JSON.parse(읽(기록)).batches, [b.batchKey]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(기록).mode & 0o777, 0o600);
  // 3. 커서를 쓰기 전에 끊겼던 것처럼 같은 묶음을 다시 돌려도 모델 · 텔레그램을 다시 부르지 않는다
  write(cf, 앞커서);
  const 부른앞 = 부른수;
  const 다시 = 맥락(지금ms + 360e3);
  const c2 = (await 실행('mail-sweep', {}, 다시.deps)).결과;
  assert.deepEqual([c2.code, c2.important, c2.detail.important, 다시.보낸.length, 부른수], ['ALREADY_SUMMARIZED', undefined, 0, 0, 부른앞]);
  // 4. 작업 쪽 장부도 같은 batchKey는 막는다
  const 같은 = 맥(w, { deps: { 메일: async () => ({ status: 'ok', important: ['x 공모전 결과'], batchKey: b.batchKey, detail: {} }) } });
  const d = (await 실행('mail-sweep', {}, 같은.deps)).결과;
  assert.deepEqual([같은.보낸.length, d.detail.notified], [0, 'duplicate']);
});

test('mail-sweep 작업: founder 손님 메일만 와도 한 통, 알림이 실패하면 기록하지 않고 다음에 다시 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['founder@synk.im']);
  const g = 가짜메일({ 'rt-founder@synk.im': [{ id: 'f1', t: n - 50, from: '김 <kim@example.com>', subject: '비밀', snippet: '비밀' }, { id: 'f2', t: n - 40, from: 'lee@example.com', subject: '비밀', snippet: '비밀' }] });
  const 손 = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약: async () => { throw new Error('부르면 안 됨'); } }) } });
  const r = (await 실행('mail-sweep', {}, 손.deps)).결과;
  assert.deepEqual([r.status, 손.보낸], ['ok', ['[중요 메일] 2026-12-05 10:00\n- founder@synk.im: 확인 필요한 새 메일(손님 2건)']]);
  assert.match(읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md')), /### 중요 알림\n\n- founder@synk\.im: 확인 필요한 새 메일\(손님 2건\)/);
  const 결과 = { status: 'ok', important: ['공모전 서류 보완 요청'], batchKey: 'k-fail', detail: {} };
  const 실패 = 맥(w, { deps: { 메일: async () => structuredClone(결과), send: async (x) => { 실패.보낸.push(x); return { ok: false }; } } });
  const x = (await 실행('mail-sweep', {}, 실패.deps)).결과;
  assert.deepEqual([x.status, x.detail.notified, 실패.보낸.length], ['ok', false, 1], '알림 실패는 메일 결과를 실패로 바꾸지 않는다');
  assert.ok(!JSON.parse(읽(path.join(w.p.state, 'mail', 'notified-batches.json'))).batches.includes('k-fail'));
  const 다음 = 맥(w, { deps: { 메일: async () => structuredClone(결과) } });
  assert.equal((await 실행('mail-sweep', {}, 다음.deps)).결과.detail.notified, true);
  assert.equal(다음.보낸.length, 1);
});

test('mail-sweep 작업: 한 계정이 실패해도 다른 계정의 중요 메일 알림과 실패 알림을 둘 다 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com', 'bad@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [{ id: 'a1', t: n - 30, from: 'office@contest.org', subject: '심사 결과', snippet: '본선 진출' }] }, { 실패: ['rt-bad@x.com'] });
  const m = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약: async () => '```json\n{"요약":["심사 결과 1통"],"중요":["a@x.com: 공모전 본선 진출 결과 발표"]}\n```' }) } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([r.status, r.code, r.detail.notified], ['failed', 'SOME_ACCOUNTS_FAILED', true]);
  assert.equal(m.보낸.length, 2);
  assert.equal(m.보낸[0], '[중요 메일] 2026-12-05 10:00\n- a@x.com: 공모전 본선 진출 결과 발표');
  assert.match(m.보낸[1], /^\[메일 훑기\] 다 읽지 못했어요\(SOME_ACCOUNTS_FAILED\)/);
});

test('GA1 · CA1 mail-sweep 작업: 텔레그램이 실패하면 대기열에 남겨 새 메일이 없는 다음 회차에 다시 보내고, 그다음은 조용하다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [{ id: 'a1', t: n - 30, from: 'jury@contest.org', subject: '수상 안내', snippet: '최우수상' }] });
  let 부른수 = 0;
  const 요약 = async () => { 부른수 += 1; return '{"요약":["공모전 수상 안내 1통"],"중요":["a@x.com: 공모전 최우수상 선정, 동의서 회신"]}'; };
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-alerts.json'), 기록 = path.join(dir, 'notified-batches.json');
  const 실패 = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }), send: async (x) => { 실패.보낸.push(x); return { ok: false }; } } });
  const a = (await 실행('mail-sweep', {}, 실패.deps)).결과;
  assert.deepEqual([a.status, a.detail.notified, 실패.보낸.length, a.important], ['ok', false, 1, undefined]);
  assert.equal(JSON.parse(읽(path.join(dir, 'cursors.json'))).accounts['a@x.com'].lastEpoch, n, '커서는 올라갔다');
  const 남은 = JSON.parse(읽(대기));
  assert.equal(남은.schema, 'synk-auto-mail-pending/v1');
  assert.deepEqual(남은.batches.map((b) => [b.batchKey, b.lines]), [[a.batchKey, ['a@x.com: 공모전 최우수상 선정, 동의서 회신']]]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(대기).mode & 0o777, 0o600);
  assert.ok(!fs.existsSync(기록));
  // 다음 회차: 새 메일 0통, 모델도 부르지 않지만 못 보낸 알림을 보낸다
  const 다시 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const b = (await 실행('mail-sweep', {}, 다시.deps)).결과;
  assert.deepEqual([b.status, b.detail.messages, b.detail.notified, 부른수], ['ok', 0, true, 1]);
  assert.deepEqual(다시.보낸, ['[중요 메일] 2026-12-05 10:10\n- a@x.com: 공모전 최우수상 선정, 동의서 회신']);
  assert.deepEqual(JSON.parse(읽(기록)).batches, [a.batchKey]);
  assert.ok(!fs.existsSync(대기), '보낸 뒤 대기열을 지운다');
  const 셋째 = 맥(w, { now: 지금ms + 1200e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const c3 = (await 실행('mail-sweep', {}, 셋째.deps)).결과;
  assert.deepEqual([셋째.보낸.length, c3.detail.notified], [0, undefined]);
});

test('GA1 · CA2 메일훑기: 요약 파일을 쓰고 커서 · 알림 전에 끊긴 회차는 다음 회차가 모델 없이 커서를 복구하고 중요 알림을 한 번 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [{ id: 'a1', t: n - 30, from: 'office@contest.org', subject: '서류 보완', snippet: '12월 10일까지' }] });
  const dir = path.join(w.p.state, 'mail');
  const cf = path.join(dir, 'cursors.json');
  // 처음 본 계정의 커서까지 쓴 상태를 만들고, 그 커서를 끊긴 회차의 「옛 커서」로 삼는다
  await 메일훑기({ p: w.p, fetch: async () => { throw new Error('막음'); }, now: 지금ms });
  const 옛커서 = 읽(cf);
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["서류 보완 1통"],"중요":["a@x.com: 공모전 서류 보완 요청, 12월 10일까지"]}' });
  assert.equal(r.status, 'ok');
  assert.match(읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md')), new RegExp(`<!-- batch:${r.batchKey} -->`));
  // 끊김 흉내: 커서는 옛것, 대기열 없음, 예고(last-batch.json)만 남음
  const 새커서 = JSON.parse(읽(cf)).accounts;
  write(cf, 옛커서);
  fs.rmSync(path.join(dir, 'pending-alerts.json'), { force: true });
  write(path.join(dir, 'last-batch.json'), JSON.stringify({ batchKey: r.batchKey, date: '2026-12-05', accounts: 새커서, important: r.important }));
  const 맥락 = (now) => 맥(w, { now, deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약: async () => { throw new Error('부르면 안 됨'); } }) } });
  const 복구 = 맥락(지금ms + 600e3);
  const b = (await 실행('mail-sweep', {}, 복구.deps)).결과;
  assert.deepEqual([b.status, b.detail.messages, b.detail.notified], ['ok', 0, true]);
  assert.deepEqual(복구.보낸, ['[중요 메일] 2026-12-05 10:10\n- a@x.com: 공모전 서류 보완 요청, 12월 10일까지']);
  const 지금커서 = JSON.parse(읽(cf)).accounts['a@x.com'];
  assert.ok(지금커서.lastEpoch >= 새커서['a@x.com'].lastEpoch && 지금커서.ids.some((x) => x.id === 'a1'), '커서를 복구해 a1을 다시 요약하지 않았다');
  assert.ok(!fs.existsSync(path.join(dir, 'last-batch.json')) && !fs.existsSync(path.join(dir, 'pending-alerts.json')));
  const 다음 = 맥락(지금ms + 1200e3);
  await 실행('mail-sweep', {}, 다음.deps);
  assert.equal(다음.보낸.length, 0);
});

test('GA2 민감가리기: 문장형 비밀번호와 쿼리 없는 비공개 링크를 가리고, 흔한 안내 문구는 남긴다', async () => {
  const { 민감가리기, 링크가리기 } = await imp('bin/메일훑기.mjs');
  const { 중요메일글 } = await imp('lib/작업.mjs');
  assert.equal(민감가리기('회의 비밀번호 springblue'), '회의 비밀번호 [가림]');
  assert.equal(민감가리기('회의 비밀번호 "springblue".'), '회의 비밀번호 [가림].');
  assert.equal(민감가리기('회의 비밀번호 springblue입니다'), '회의 비밀번호 [가림]입니다');
  assert.equal(민감가리기('password springblue'), 'password [가림]');
  assert.equal(민감가리기('입장코드 bluesky 로 들어오세요'), '입장코드 [가림] 로 들어오세요');
  assert.equal(민감가리기('비밀번호 변경 안내'), '비밀번호 변경 안내');
  assert.equal(민감가리기('password reset required'), 'password reset required');
  const 링크 = 민감가리기('초대 https://meet.example.com/invite/secret-room');
  assert.doesNotMatch(링크, /secret-room/);
  assert.equal(링크, '초대 https://meet.example.com/[가림]');
  assert.equal(링크가리기(링크), '초대 [링크]');
  assert.equal(링크가리기('자세히 www.example.com/a 참고'), '자세히 [링크] 참고');
  const 글 = 중요메일글(['회의 비밀번호 springblue, 링크 https://meet.example.com/invite/secret-room'], 지금ms);
  assert.equal(글, '[중요 메일] 2026-12-05 10:00\n- 회의 비밀번호 [가림], 링크 [링크]');
  assert.doesNotMatch(글, /springblue|meet\.example\.com|secret-room/);
});

test('GA3 · CA3 요약파싱: 잘린 코드 울타리는 SUMMARY_INVALID로 커서를 올리지 않고, 앞뒤 안내문이 붙은 JSON은 읽는다', async (t) => {
  const { 요약파싱, 메일훑기 } = await imp('bin/메일훑기.mjs');
  const 잘림 = '```json\n{"요약":["공모전 수상"],"중요":["a@x.com: 최우수상';
  assert.throws(() => 요약파싱(잘림), (e) => e.code === 'SUMMARY_INVALID');
  assert.throws(() => 요약파싱('```\n{"요약":["a"],'), (e) => e.code === 'SUMMARY_INVALID');
  assert.throws(() => 요약파싱('아래는 요약입니다.\n{"요약":["a"],"중요":['), (e) => e.code === 'SUMMARY_INVALID');
  const 몸 = '{"요약":["공모전 결과 1통"],"중요":["a@x.com: 공모전 최우수상 선정"]}';
  const 기대 = { 요약: ['공모전 결과 1통'], 중요: ['a@x.com: 공모전 최우수상 선정'] };
  assert.deepEqual(요약파싱(`아래는 요약입니다.\n\`\`\`json\n${몸}\n\`\`\`\n참고하세요.`), 기대);
  assert.deepEqual(요약파싱(`아래는 요약입니다.\n${몸}`), 기대);
  assert.deepEqual(요약파싱(`${몸}\n이상입니다.`), 기대);
  assert.throws(() => 요약파싱('```\n오늘은 광고뿐이에요\n```'), (e) => e.code === 'SUMMARY_INVALID', 'JSON이 아닌 울타리 평문도 받지 않는다');
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [{ id: 'a1', t: n - 30, from: 'jury@contest.org', subject: '수상 안내', snippet: '최우수상' }] });
  const x = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => 잘림 });
  assert.deepEqual([x.status, x.code], ['failed', 'SUMMARY_INVALID']);
  assert.equal(JSON.parse(읽(path.join(w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, null, '커서는 그대로');
  assert.ok(!fs.existsSync(path.join(w.p.state, 'mail', 'pending-alerts.json')));
});

test('GA4 보낸곳종류: 자동 발신자는 기관 도메인이어도 플랫폼이라 founder 알림이 울리지 않는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기, 보낸곳종류 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(['noreply@agency.go.kr', 'billing@seoul.go.kr', 'newsletter@example.com', 'contact@seoul.go.kr', 'kim@example.com'].map(보낸곳종류), ['플랫폼', '플랫폼', '플랫폼', '기관', '손님']); // 공개허용: 메일 도메인 분류 시험용 합성 예시
  const w = await 서버폴더(t);
  const n = Math.floor(지금ms / 1000);
  계정들(w.p, ['founder@synk.im']);
  const g = 가짜메일({ 'rt-founder@synk.im': [{ id: 'f1', t: n - 50, from: 'noreply@agency.go.kr', subject: '영수증', snippet: '접수 완료' }] }); // 공개허용: 합성 예시
  const m = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약: async () => { throw new Error('부르면 안 됨'); } }) } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual([r.status, r.detail.important, m.보낸.length], ['ok', 0, 0]);
});

test('GA5 민감가리기: 인증 안내 속 마감 날짜 · 연도는 남기고 인증번호만 가린다', async () => {
  const { 민감가리기, 요약파싱 } = await imp('bin/메일훑기.mjs');
  const { 중요메일글 } = await imp('lib/작업.mjs');
  assert.equal(민감가리기('계정 보호를 위해 2단계 인증을 2026-12-10까지 설정'), '계정 보호를 위해 2단계 인증을 2026-12-10까지 설정');
  const 둘 = 민감가리기('2단계 인증을 2026년 12월 10일까지 설정, 인증코드 482913');
  assert.match(둘, /2026년 12월 10일/);
  assert.doesNotMatch(둘, /482913/);
  assert.doesNotMatch(민감가리기('인증번호 20261210'), /20261210/);
  assert.doesNotMatch(민감가리기('인증 \uE000 코드 2026-12-10 그리고 482913'), /482913/, '표식 글자가 입력에 있어도 깨지지 않는다');
  assert.match(민감가리기('인증 \uE000 코드 2026-12-10 그리고 482913'), /\uE000 코드 2026-12-10/);
  assert.deepEqual(요약파싱('{"요약":["보안 인증을 2026-12-10까지 설정"],"중요":["a@x.com: 2단계 인증 2026-12-10까지"]}'), { 요약: ['보안 인증을 2026-12-10까지 설정'], 중요: ['a@x.com: 2단계 인증 2026-12-10까지'] });
  assert.match(중요메일글(['a@x.com: 2단계 인증 2026-12-10까지 설정'], 지금ms), /2026-12-10/);
});

test('Fable #1 mail-sweep 작업: 대기 묶음이 한 통에 다 안 들어가면 앞 묶음만 보내고 기록하며, 못 실은 묶음은 남겨 다음 회차에 이어 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-alerts.json'), 기록 = path.join(dir, 'notified-batches.json');
  // 5줄씩 6묶음 = 30줄: 꼬리 안내를 빼고 19줄 예산이라 앞 3묶음(15줄)만 실린다
  const 묶음 = Array.from({ length: 6 }, (_, i) => ({ batchKey: `k${i}`, at: 지금ms - (6 - i) * 60e3, lines: Array.from({ length: 5 }, (_, j) => `a@x.com: 묶음${i} 공모전 결과 안내 ${j}`) }));
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: 묶음 }));
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  const 첫 = 맥(w, { deps: { 메일: 빈회차 } });
  const a = (await 실행('mail-sweep', {}, 첫.deps)).결과;
  assert.equal(첫.보낸.length, 1);
  const 글 = 첫.보낸[0].split('\n');
  assert.equal(글.filter((l) => l.startsWith('- ')).length, 15);
  assert.equal(글.at(-1), '(남은 중요 알림 15건은 다음 회차에 이어서 보내요.)');
  assert.ok(글.length <= 20 && 첫.보낸[0].length <= 3000);
  assert.doesNotMatch(첫.보낸[0], /묶음3/);
  assert.deepEqual(JSON.parse(읽(기록)).batches, ['k0', 'k1', 'k2'], '실제로 실린 묶음만 보낸 것으로 적는다');
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.batchKey), ['k3', 'k4', 'k5'], '못 실은 묶음은 대기열에 남는다');
  assert.deepEqual([a.detail.notified, a.detail.pendingAlerts, a.detail.oldestPendingAgeHours], [true, 3, 0]);
  const 둘째 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: 빈회차 } });
  const b = (await 실행('mail-sweep', {}, 둘째.deps)).결과;
  assert.equal(둘째.보낸.length, 1);
  assert.match(둘째.보낸[0], /묶음3[\s\S]*묶음5 공모전 결과 안내 4$/);
  assert.doesNotMatch(둘째.보낸[0], /남은 중요 알림|묶음0/);
  assert.deepEqual(JSON.parse(읽(기록)).batches, ['k0', 'k1', 'k2', 'k3', 'k4', 'k5']);
  assert.ok(!fs.existsSync(대기));
  assert.equal(b.detail.pendingAlerts, undefined);
  // 첫 묶음 하나가 예산보다 커도 늘 싣는다(영구 정체 방지)
  const { 중요묶음고르기 } = await imp('lib/작업.mjs');
  const 큰 = 중요묶음고르기([{ batchKey: 'big', at: 1, lines: Array.from({ length: 19 }, (_, i) => `${'가'.repeat(200)} ${i}`) }, { batchKey: 'next', at: 2, lines: ['다음'] }], 지금ms);
  assert.deepEqual([큰.이번.map((x) => x.batchKey), 큰.남김.map((x) => x.batchKey)], [['big'], ['next']]);
});

test('Fable #1 mail-sweep 작업: 전송이 계속 실패하면 건강 신호를 남기고, 3번째 실패 뒤 안전 평문으로 낮춰 보내며, 5번 실패하면 대기열에서 뺀다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-alerts.json'), 기록 = path.join(dir, 'notified-batches.json');
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [{ batchKey: 'tox', at: 지금ms - 2 * 3600e3, lines: ['a@x.com: 공모전 서류 보완 요청', 'a@x.com: 협업 제안 회신 필요'] }] }));
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  for (let i = 1; i <= 3; i += 1) {
    const m = 맥(w, { now: 지금ms + i * 3600e3, deps: { 메일: 빈회차, send: async (x) => { m.보낸.push(x); return { ok: false }; } } });
    const r = (await 실행('mail-sweep', {}, m.deps)).결과;
    assert.match(m.보낸[0], /공모전 서류 보완 요청/, `${i}회차는 원문 그대로 시도`);
    assert.deepEqual([r.detail.notified, r.detail.pendingAlerts, r.detail.oldestPendingAgeHours], [false, 1, 2 + i]);
    const 남은 = JSON.parse(읽(대기)).batches[0];
    assert.equal(남은.tries, i);
    assert.equal(!!남은.downgraded, i >= 3);
  }
  const 낮춘 = JSON.parse(읽(대기)).batches[0];
  assert.deepEqual([낮춘.origCount, 낮춘.lines], [2, ['[자동 복구 #tox] 중요 알림 2건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요']]);
  const 넷째 = 맥(w, { now: 지금ms + 4 * 3600e3, deps: { 메일: 빈회차 } });
  const d = (await 실행('mail-sweep', {}, 넷째.deps)).결과;
  assert.deepEqual(넷째.보낸, ['[중요 메일] 2026-12-05 14:00\n- [자동 복구 #tox] 중요 알림 2건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요']);
  assert.deepEqual([d.detail.notified, d.detail.pendingAlerts], [true, undefined]);
  assert.deepEqual(JSON.parse(읽(기록)).batches, ['tox']);
  assert.ok(!fs.existsSync(대기));
  // 낮춘 뒤에도 실패가 이어져 모두 5번이면 대기열에서 빼 뒤 묶음을 막지 않는다
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [{ batchKey: 'tox2', at: 지금ms, lines: ['x'], tries: 4, downgraded: true, origCount: 3 }, { batchKey: 'after', at: 지금ms + 1, lines: ['y'] }] }));
  const 실패 = 맥(w, { deps: { 메일: 빈회차, send: async (x) => { 실패.보낸.push(x); return { ok: false }; } } });
  const e = (await 실행('mail-sweep', {}, 실패.deps)).결과;
  assert.deepEqual([e.detail.droppedAlerts, e.detail.pendingAlerts], [1, 1]);
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => [b.batchKey, b.tries]), [['after', 1]]);
});

test('Fable #1 mail-sweep 작업: 대기열 파일이 깨지면 격리하고 안내를 보내며, 7일 지나 빠진 묶음도 침묵하지 않는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 대기읽기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-alerts.json');
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  write(대기, '{"batches":[{"batchKey":"k1",');
  const m = 맥(w, { deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, m.deps);
  assert.deepEqual(m.보낸, ['[중요 메일] 2026-12-05 10:00\n- 중요 알림 일부(만료 0묶음 · 대기열 파일 손상)를 보내지 못했어요 — 요약 파일을 확인해 주세요']);
  assert.ok(!fs.existsSync(대기));
  assert.ok(fs.existsSync(path.join(dir, `pending-alerts.corrupt-${지금ms}.json`)), '깨진 파일은 지우지 않고 옮겨 둔다');
  write(대기, '{깨짐');
  assert.deepEqual(대기읽기(dir, 지금ms + 1), { 묶음: [], 정리할것: false, 빠진수: 1, 만료수: 0, 손상: true });
  // 7일 지난 묶음
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [{ batchKey: 'old', at: 지금ms - 8 * 86400e3, lines: ['a@x.com: 공모전 결과'] }, { batchKey: 'new', at: 지금ms - 60e3, lines: ['a@x.com: 협업 회신'] }] }));
  const n = 맥(w, { deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, n.deps);
  assert.deepEqual(n.보낸, ['[중요 메일] 2026-12-05 10:00\n- 중요 알림 일부(만료 1묶음)를 보내지 못했어요 — 요약 파일을 확인해 주세요\n- a@x.com: 협업 회신']);
  assert.ok(!fs.existsSync(대기));
  // 20묶음을 넘으면 밀린 수를 돌려준다
  const { 대기쓰기 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(대기쓰기(dir, Array.from({ length: 22 }, (_, i) => ({ batchKey: `p${i}`, at: 지금ms, lines: ['x'] }))), { 밀린수: 2 });
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.batchKey)[0], 'p2');
});

test('Fable #2 · #3 메일훑기: 평문은 SUMMARY_INVALID이고, 큰 묶음은 같은 회차에 절반으로 한 번 다시 묻는다', async (t) => {
  const { 메일훑기, 요약파싱 } = await imp('bin/메일훑기.mjs');
  assert.throws(() => 요약파싱('공모전 수상 메일이 왔어요'), (e) => e.code === 'SUMMARY_INVALID');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': Array.from({ length: 12 }, (_, i) => 통(`m${i}`, 초 - 1000 + i)) });
  const 받은 = [];
  const 요약 = async (x) => { 받은.push(JSON.parse(x)); return 받은.length === 1 ? '{"요약":["열두 통 요약"],"중요":["a@x.com: 공모전' : '{"요약":["여섯 통 요약"],"중요":[]}'; };
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약 });
  assert.deepEqual([r.status, r.detail.summarized, 받은.map((x) => x.length)], ['ok', 6, [12, 6]]);
  assert.deepEqual(받은[1].map((x) => x.제목), ['s-m0', 's-m1', 's-m2', 's-m3', 's-m4', 's-m5']);
  const out = 읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'));
  assert.match(out, /여섯 통 요약/);
  assert.match(out, /새 메일 12통 가운데 오래된 것부터 6통을 요약했어요/);
  assert.ok(!fs.existsSync(path.join(w.p.state, 'mail', 'summary-failures.json')));
  const r2 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 1000, 요약 });
  assert.equal(r2.status, 'ok');
  assert.deepEqual(받은[2].map((x) => x.제목), ['s-m6', 's-m7', 's-m8', 's-m9', 's-m10', 's-m11'], '나머지 여섯 통은 다음 회차가 읽는다');
});

test('Fable #3 mail-sweep 작업: 같은 묶음이 두 번 연속 SUMMARY_INVALID면 커서를 올리고 메일함을 직접 보라고 알린다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [통('m1', 초 - 100, { from: 'jury@contest.org', subject: '수상 안내' }), 통('m2', 초 - 90)] });
  const dir = path.join(w.p.state, 'mail'), cf = path.join(dir, 'cursors.json'), 실패파일 = path.join(dir, 'summary-failures.json');
  const 요약 = async () => '공모전 수상 메일이 왔어요';
  const 첫 = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const a = (await 실행('mail-sweep', {}, 첫.deps)).결과;
  assert.deepEqual([a.status, a.code], ['failed', 'SUMMARY_INVALID']);
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].lastEpoch, null, '첫 실패는 커서를 그대로 둔다');
  const 횟수 = JSON.parse(읽(실패파일));
  assert.equal(횟수.schema, 'synk-auto-mail-summary-failures/v1');
  assert.deepEqual(Object.values(횟수.counts), [1]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(실패파일).mode & 0o777, 0o600);
  assert.equal(첫.보낸.length, 1);
  assert.match(첫.보낸[0], /^\[메일 훑기\] 다 읽지 못했어요\(SUMMARY_INVALID\)/);
  const 둘째 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const b = (await 실행('mail-sweep', {}, 둘째.deps)).결과;
  assert.deepEqual([b.status, b.detail.notified], ['ok', true]);
  assert.deepEqual(둘째.보낸, ['[중요 메일] 2026-12-05 10:10\n- 메일 요약 형식 오류로 중요 메일을 자동 판별하지 못했어요(새 메일 2통, 메일함 확인 필요)']);
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].lastEpoch, 초 + 600, '두 번째에는 커서를 올린다');
  assert.match(읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md')), /\(요약 형식 오류로 자동 분류에 실패했어요 — 새 메일 2통을 메일함에서 직접 확인해 주세요\.\)/);
  assert.ok(!fs.existsSync(실패파일));
});

test('메일훑기 SUMMARY_TRUNCATED: 25통 묶음은 같은 회차에 절반 축소를 두 번까지(25→13→7) 하고, 7통만 커서를 올려 나머지 18통은 다음 회차가 읽는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const 잘림 = () => Object.assign(new Error('잘림'), { code: 'SUMMARY_TRUNCATED' });
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': Array.from({ length: 25 }, (_, i) => 통(`m${i}`, 초 - 1000 + i)) });
  const 받은 = [];
  const 요약 = async (x) => { 받은.push(JSON.parse(x)); if (받은.length <= 2) throw 잘림(); return '{"요약":["일곱 통 요약"],"중요":[]}'; };
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약 });
  assert.deepEqual([r.status, r.detail.summarized, 받은.map((x) => x.length)], ['ok', 7, [25, 13, 7]]);
  assert.deepEqual(받은[2].map((x) => x.제목), Array.from({ length: 7 }, (_, i) => `s-m${i}`));
  const out = 읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'));
  assert.match(out, /일곱 통 요약/);
  assert.match(out, /새 메일 25통 가운데 오래된 것부터 7통을 요약했어요/);
  assert.ok(!fs.existsSync(path.join(w.p.state, 'mail', 'summary-failures.json')));
  const r2 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 1000, 요약 });
  assert.equal(r2.status, 'ok');
  assert.deepEqual(받은[3].map((x) => x.제목), Array.from({ length: 18 }, (_, i) => `s-m${i + 7}`), '나머지 18통은 다음 회차가 읽는다');

  // 2차 축소 직전에 요약마감(마감 + 3분)까지 15초가 안 남으면 부르지 않고 TIME_BUDGET으로 끝낸다(커서 유지, 횟수 안 쌓음)
  const w2 = await 서버폴더(t);
  계정들(w2.p, ['a@x.com']);
  const g2 = 가짜메일({ 'rt-a@x.com': Array.from({ length: 25 }, (_, i) => 통(`m${i}`, 초 - 1000 + i)) });
  let 지금 = 0;
  const 받은2 = [];
  // 예산 100초 + 요약여유 180초 = 요약마감 280초. 1차 축소가 끝나면 남은 시간이 10초다.
  const 요약2 = async (x, o) => { 받은2.push([JSON.parse(x).length, o.timeoutMs]); 지금 += 받은2.length === 1 ? 80_000 : 190_000; throw 잘림(); };
  const x = await 메일훑기({ p: w2.p, fetch: g2.fetch, now: 지금ms, 요약: 요약2, 예산ms: 100_000, 시계: () => 지금 });
  assert.deepEqual([x.status, x.code], ['failed', 'TIME_BUDGET']);
  assert.deepEqual(받은2, [[25, 180_000], [13, 180_000]], '남은 10초로는 2차 축소를 하지 않는다');
  assert.equal(JSON.parse(읽(path.join(w2.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, null, '커서는 그대로다');
  assert.ok(!fs.existsSync(path.join(w2.p.state, 'mail', 'summary-failures.json')), '마감 부족은 형식 오류 횟수로 세지 않는다');
});

test('메일훑기 GPT GA1: 첫 요약과 축소 재시도는 모두 요약마감(시작 + 16분 + 3분) 안에서 timeoutMs를 받고, 진행 중 마감에 걸리면 TIME_BUDGET으로 커서와 횟수를 두지 않는다', async (t) => {
  const { 메일훑기, 지시 } = await imp('bin/메일훑기.mjs');
  const 요약마감 = 19 * 60_000;
  const 세상 = async () => {
    const w = await 서버폴더(t);
    계정들(w.p, ['a@x.com']);
    const g = 가짜메일({ 'rt-a@x.com': Array.from({ length: 25 }, (_, i) => 통(`m${i}`, 초 - 1000 + i)) });
    return { w, g, 실패파일: path.join(w.p.state, 'mail', 'summary-failures.json'), 커서: () => JSON.parse(읽(path.join(w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch };
  };
  // ① 조회 15분 + 첫 요약 160초 잘림(17분 40초) → 1차 축소는 남은 80초에 맞춰 75초로 묶이고, 진행 중 마감 타이머에 끊긴다
  {
    const s = await 세상();
    let 지금 = 0;
    const 부름 = [], 잰 = [];
    const fetch = async (url, o = {}) => {
      const u = new URL(url);
      if (u.hostname === 'api.anthropic.com') {
        const b = JSON.parse(o.body);
        assert.equal(b.system, 지시);
        부름.push({ 수: JSON.parse(b.messages[0].content).length, 신호: o.signal instanceof AbortSignal });
        if (부름.length === 1) { 지금 += 160_000; return 응답(200, { stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"요약":["잘' }], usage: { input_tokens: 1, output_tokens: 8000 } }); }
        // 응답 없이 걸려 있다가 신호가 끊기면 그 까닭으로 실패한다
        return new Promise((_, no) => { o.signal.addEventListener('abort', () => no(o.signal.reason), { once: true }); });
      }
      if (지금 === 0) 지금 = 900_000;
      return s.g.fetch(url, o);
    };
    const 원타임 = AbortSignal.timeout, 원 = globalThis.setTimeout, 제한 = [];
    AbortSignal.timeout = (ms) => { 제한.push(ms); return 원타임.call(AbortSignal, ms); };
    globalThis.setTimeout = (fn, ms, ...a) => { 잰.push(ms); return 원(fn, ms === 75_000 ? 20 : ms, ...a); };
    let r;
    try { r = await 메일훑기({ p: s.w.p, fetch, now: 지금ms, 시계: () => 지금 }); } finally { AbortSignal.timeout = 원타임; globalThis.setTimeout = 원; }
    assert.deepEqual([r.status, r.code], ['failed', 'TIME_BUDGET']);
    assert.deepEqual(부름, [{ 수: 25, 신호: true }, { 수: 13, 신호: true }]);
    // 메일 조회(30초 제한)는 빼고 모델 호출 제한만 본다
    assert.deepEqual(제한.filter((ms) => ms > 30_000), [180_000, 75_000], '첫 요약은 180초, 1차 축소는 남은 80초 - 5초');
    assert.ok(잰.includes(요약마감 - 900_000 - 5_000) && 잰.includes(75_000), '키 요청마다 요약마감 5초 전 타이머를 건다');
    assert.ok(900_000 + 160_000 + 75_000 < 1_200_000, '어떤 경우에도 systemd 20분 안에 끝난다');
    assert.equal(s.커서(), null, '커서는 그대로다');
    assert.ok(!fs.existsSync(s.실패파일), '마감 부족은 형식 오류 횟수로 세지 않는다');
  }
  // ② 첫 키가 크레딧 부족으로 실패하는 사이 요약마감 8초 전이 되면 두 번째 키로는 보내지 않는다
  {
    const s = await 세상();
    let 지금 = 0;
    const 키 = [];
    const fetch = async (url, o = {}) => {
      if (new URL(url).hostname === 'api.anthropic.com') {
        키.push(o.headers['x-api-key'].slice(-3));
        지금 = 요약마감 - 8_000;
        return 응답(400, 부족);
      }
      return s.g.fetch(url, o);
    };
    const r = await 메일훑기({ p: s.w.p, fetch, now: 지금ms, 시계: () => 지금 });
    assert.deepEqual([r.status, r.code], ['failed', 'TIME_BUDGET']);
    assert.equal(키.length, 1, `두 번째 키로는 보내지 않는다: ${키}`);
    assert.equal(s.커서(), null);
    assert.ok(!fs.existsSync(s.실패파일));
  }
  // ③ 조회가 요약마감 10초 전까지 걸리면 첫 요약 자체를 부르지 않는다
  {
    const s = await 세상();
    let 지금 = 0, 불림 = 0;
    // 상세 조회 도중 시계가 흘러야 이미 띄운 조회는 읽은 것으로 남는다(목록 조회에서 흐르면 상세 조회를 아예 띄우지 않는다)
    const fetch = async (url, o) => { if (지금 === 0 && /\/messages\/m\d+/.test(new URL(url).pathname)) 지금 = 요약마감 - 10_000; return s.g.fetch(url, o); };
    const r = await 메일훑기({ p: s.w.p, fetch, now: 지금ms, 시계: () => 지금, 요약: async () => { 불림 += 1; return '{"요약":["x"],"중요":[]}'; } });
    assert.deepEqual([r.status, r.code, 불림], ['failed', 'TIME_BUDGET', 0]);
    assert.equal(s.커서(), null);
    assert.ok(!fs.existsSync(s.실패파일));
  }
});

test('메일훑기 SUMMARY_TRUNCATED 작업: 작은 묶음이 두 번 연속 잘리면 첫 회차는 커서를 두고, 둘째 회차는 커서를 올리고 메일함을 직접 보라고 알린다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [통('m1', 초 - 100, { from: 'jury@contest.org', subject: '수상 안내' }), 통('m2', 초 - 90)] });
  const dir = path.join(w.p.state, 'mail'), cf = path.join(dir, 'cursors.json'), 실패파일 = path.join(dir, 'summary-failures.json');
  let 부른수 = 0;
  const 요약 = async () => { 부른수 += 1; throw Object.assign(new Error('잘림'), { code: 'SUMMARY_TRUNCATED' }); };
  const 첫 = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const a = (await 실행('mail-sweep', {}, 첫.deps)).결과;
  assert.deepEqual([a.status, a.code, 부른수], ['failed', 'SUMMARY_TRUNCATED', 1], '10통 이하는 줄이지 않는다');
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].lastEpoch, null, '첫 실패는 커서를 그대로 둔다');
  assert.deepEqual(Object.values(JSON.parse(읽(실패파일)).counts), [1]);
  assert.match(첫.보낸[0], /^\[메일 훑기\] 다 읽지 못했어요\(SUMMARY_TRUNCATED\)/);
  const 둘째 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const b = (await 실행('mail-sweep', {}, 둘째.deps)).결과;
  assert.deepEqual([b.status, b.detail.notified, b.detail.summaryInvalidFallback, b.detail.summarized], ['ok', true, true, 0]);
  assert.deepEqual(둘째.보낸, ['[중요 메일] 2026-12-05 10:10\n- 메일 요약 형식 오류로 중요 메일을 자동 판별하지 못했어요(새 메일 2통, 메일함 확인 필요)']);
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].lastEpoch, 초 + 600, '두 번째에는 커서를 올린다');
  assert.ok(!fs.existsSync(실패파일));
});

test('Fable #4 mail-sweep 작업: 일반 계정의 noreply@agency.go.kr 수상 메일은 Claude가 보고 알리고, founder의 같은 발신자만 플랫폼으로 조용하다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  계정들(w.p, ['founder@synk.im', 'a@x.com']);
  const g = 가짜메일({ // 공개허용: 합성 예시
    'rt-a@x.com': [통('a1', 초 - 50, { from: 'noreply@agency.go.kr', subject: '공모전 수상 안내', snippet: '최우수상 선정' })],
    'rt-founder@synk.im': [통('f1', 초 - 40, { from: 'noreply@agency.go.kr', subject: '비밀제목', snippet: '비밀본문' })],
  });
  let 준 = null;
  const 요약 = async (x) => { 준 = JSON.parse(x); return '{"요약":["공모전 수상 안내 1통"],"중요":["a@x.com: 공모전 최우수상 선정"]}'; };
  const m = 맥(w, { deps: { 메일: (o) => 메일훑기({ ...o, fetch: g.fetch, 요약 }) } });
  const r = (await 실행('mail-sweep', {}, m.deps)).결과;
  assert.deepEqual(준.map((x) => [x.계정, x.제목]), [['a@x.com', '공모전 수상 안내']], '일반 계정은 자동 발신자도 걸러내지 않고 Claude에 준다');
  assert.deepEqual([r.status, r.detail.important], ['ok', 1]);
  assert.deepEqual(m.보낸, ['[중요 메일] 2026-12-05 10:00\n- a@x.com: 공모전 최우수상 선정'], 'founder 자동 발신 메일은 알림 줄이 없다');
  assert.doesNotMatch(m.보낸[0], /founder|비밀/);
});

test('Fable 불변식 #4 가림 멱등성: 민감 · 링크 · 비밀 가림을 두 번 해도 한 번 한 것과 같다', async () => {
  const { 민감가리기, 링크가리기 } = await imp('bin/메일훑기.mjs');
  const { 가리기 } = await imp('lib/공통.mjs');
  const 한번 = (x) => 가리기(링크가리기(민감가리기(x)));
  for (const x of [
    '회의 비밀번호 springblue, 링크 https://meet.example.com/invite/secret-room, 인증번호 482913, 2단계 인증을 2026-12-10까지 설정',
    '로그인 인증 코드 AB1234 그리고 www.example.com/a?token=zz9 확인, 마감 2026년 12월 10일',
    `password=Hunter2Secret 그리고 ${가짜키('Z')} 2단계 인증 2026-12-10`,
  ]) {
    const 일 = 한번(x);
    assert.equal(한번(일), 일, x);
    assert.doesNotMatch(일, /springblue|secret-room|482913|AB1234|zz9|Hunter2Secret|sk-ant/);
  }
  assert.match(한번('2단계 인증을 2026-12-10까지 설정, 인증번호 482913'), /2026-12-10/);
});

// ---------- 1차 교차 검수 회귀(GA · GB · GC · CA · CB · CC) ----------

test('회귀 GA1: 인증번호 · 비밀번호 · 토큰 · 전화번호는 Claude 입력 JSON에 평문으로 들어가지 않는다', async (t) => {
  const { 민감가리기, 메일훑기 } = await imp('bin/메일훑기.mjs');
  for (const [글, 값] of [['로그인 인증번호 123456', '123456'], ['verification code: 849201', '849201'], ['OTP 482910', '482910'], ['보안코드 1234-5678', '1234-5678'], ['https://x.com/a?token=abc', 'abc'], ['https://x.com/a?code=zz9', 'zz9'],
    ['482910 is your code', '482910'], ['G-123456 인증', '123456'], ['비밀번호는 hunter2!', 'hunter2'], ['임시 비밀번호: Ab12cd', 'Ab12cd'], ['API키 xyz12345', 'xyz12345'], ['010-1234-5678', '1234-5678'], ['+82 10 1234 5678', '5678'], ['인증 코드 12 34 56', '34'], ['확인코드 ４８２９', '4829'], ['확인코드 ４８２９', '４８２９'], ['aB12cD is your verification code', 'aB12cD'], ['your code is x7Kp2q', 'x7Kp2q'], ['OTP ab12-CD34', 'ab12'], ['로그인 코드 AB1234', 'AB'], ['인증 코드 1a2B3c4D5e', '1a2B3c4D5e'], [`열쇠 ${가짜키('K')}`, 'sk-ant'], ['https://x.com/verify/AbCdEf123456789012345678', '789012']]) assert.ok(!민감가리기(글).includes(값), `${글} → ${민감가리기(글)}`);
  assert.equal(민감가리기('회의 12월 5일 오후 3시'), '회의 12월 5일 오후 3시');
  assert.equal(민감가리기('결제 금액 123456원'), '결제 금액 123456원');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [통('m1', 초 - 50, { subject: '로그인 인증번호 안내', snippet: '4829 를 입력하세요 https://x.com/?key=SEKRET' }), 통('m2', 초 - 40, { subject: 'OTP 730155', snippet: `${'가'.repeat(236)} 123456` })] });
  let 준 = null;
  await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async (x) => { 준 = x; return '{"요약":["x"],"중요":[]}'; } });
  assert.doesNotMatch(준, /4829|SEKRET|730155|123456/);
  assert.deepEqual(Object.keys(JSON.parse(준)[0]), ['번호', '계정', '보낸곳', '제목', '앞글'], '모델 입력은 번호(답장필요 선별용)와 가린 네 칸뿐이다');
});

test('회귀 GA2 · CA1: 계정 순서와 상관없이 오래된 것부터 150통을 요약하고, 요약하지 못한 편지의 커서는 올리지 않는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com', 'b@x.com', 'founder@synk.im']);
  const cf = path.join(w.p.state, 'mail', 'cursors.json');
  const 옛 = { lastEpoch: 초 - 80000, ids: [{ id: 'old', t: 초 - 80000 }] };
  write(cf, JSON.stringify({ accounts: { 'a@x.com': 옛 } }));
  // a는 오늘 편지 1통, b는 더 오래된 150통
  const g = 가짜메일({ 'rt-a@x.com': [통('a1', 초 - 10, { subject: '오늘까지 회신' })], 'rt-b@x.com': Array.from({ length: 150 }, (_, i) => 통(`b${i}`, 초 - 5000 + i)), 'rt-founder@synk.im': [통('f1', 초 - 20)] });
  const 받은 = [];
  const 요약 = async (x) => { 받은.push(JSON.parse(x)); return '{"요약":["요약"],"중요":[]}'; };
  const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약 });
  assert.deepEqual([r.detail.messages, r.detail.summarized, 받은[0].length], [152, 150, 150]);
  assert.ok(받은[0].every((x) => x.계정 === 'b@x.com'));
  let c = JSON.parse(읽(cf)).accounts;
  assert.deepEqual([c['a@x.com'].lastEpoch, c['a@x.com'].ids], [옛.lastEpoch, 옛.ids], '한 통도 요약되지 않은 계정은 지난 커서 그대로');
  assert.deepEqual([c['b@x.com'].lastEpoch, c['founder@synk.im'].lastEpoch], [초, 초]);
  const r2 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 1000, 요약 });
  assert.deepEqual([r2.detail.messages, 받은[1].map((x) => x.제목)], [1, ['오늘까지 회신']]);
  c = JSON.parse(읽(cf)).accounts;
  assert.equal(c['a@x.com'].backlogSince, undefined);
  // 나뉘어 요약된 계정: 요약된 마지막 편지까지만
  const w2 = await 서버폴더(t);
  계정들(w2.p, ['a@x.com', 'b@x.com']);
  const g2 = 가짜메일({ 'rt-a@x.com': Array.from({ length: 100 }, (_, i) => 통(`a${i}`, 초 - 9000 + i * 10)), 'rt-b@x.com': Array.from({ length: 150 }, (_, i) => 통(`b${i}`, 초 - 9000 + i * 10)) });
  const 본 = new Set();
  for (let i = 0; i < 3; i += 1) await 메일훑기({ p: w2.p, fetch: g2.fetch, now: 지금ms + i * 1000, 요약: async (x) => { for (const m of JSON.parse(x)) { const k = `${m.계정}${m.제목}`; assert.ok(!본.has(k), `두 번 요약 ${k}`); 본.add(k); } return '{"요약":["x"],"중요":[]}'; } });
  assert.equal(본.size, 250, '하나도 빠지지 않는다');
});

test('회귀 GA3: 복구 구간이 한 회차를 넘으면 다음 날 7일 하한이 지나가도 남은 편지를 읽고, 14일보다 옛날로는 가지 않는다', async (t) => {
  const { 메일훑기, 시작초 } = await imp('bin/메일훑기.mjs');
  assert.equal(시작초({ lastEpoch: 초 - 30 * 86400, backlogSince: 초 - 8 * 86400 }, 초), 초 - 8 * 86400);
  assert.equal(시작초({ lastEpoch: 초 - 30 * 86400, backlogSince: 초 - 40 * 86400 }, 초), 초 - 14 * 86400);
  assert.equal(시작초({ lastEpoch: 초 - 3600, backlogSince: 초 - 6 * 86400 }, 초), 초 - 4200);
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const cf = path.join(w.p.state, 'mail', 'cursors.json');
  write(cf, JSON.stringify({ accounts: { 'a@x.com': { lastEpoch: 초 - 20 * 86400, ids: [] } } }));
  // 7일 구간의 가장 오래된 두 시간에 310통이 몰려 있다
  const g = 가짜메일({ 'rt-a@x.com': Array.from({ length: 310 }, (_, i) => 통(`m${i}`, 초 - 7 * 86400 + 60 + i * 20)) });
  const 수 = [];
  for (let d = 0; d < 4; d += 1) {
    const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + d * 86400e3, 요약: async () => '{"요약":["x"],"중요":[]}' });
    수.push(r.detail.messages);
    if (d < 2) assert.ok(Number.isFinite(JSON.parse(읽(cf)).accounts['a@x.com'].backlogSince));
  }
  assert.deepEqual(수, [150, 150, 10, 0]);
  assert.equal(JSON.parse(읽(cf)).accounts['a@x.com'].backlogSince, undefined, '다 읽으면 지운다');
});

test('회귀 GA4: 상세 조회는 여섯 통씩 나란히 하고, 예산을 넘기면 남은 계정을 미루되 읽은 것은 저장한다', async (t) => {
  const { 메일훑기, 병렬실행 } = await imp('bin/메일훑기.mjs');
  let 지금 = 0, 최대 = 0;
  const out = await 병렬실행(Array.from({ length: 20 }, (_, i) => i), 6, async (x) => { 지금 += 1; 최대 = Math.max(최대, 지금); await new Promise((r) => setTimeout(r, 3)); 지금 -= 1; return x * 2; });
  assert.deepEqual([최대, out[19], out.length], [6, 38, 20]);
  await assert.rejects(병렬실행([1, 2, 3], 2, async () => { throw new Error('x'); }), /x/);
  const w = await 서버폴더(t);
  const 이름들 = Array.from({ length: 9 }, (_, i) => `a${i}@x.com`);
  계정들(w.p, 이름들);
  // 편지 하나가 0.5초: 여섯씩 나란히라 계정 하나(150통)에 12.5초. 가짜 시계로 잰다.
  const g = 가짜메일(Object.fromEntries(이름들.map((e) => [`rt-${e}`, Array.from({ length: 300 }, (_, i) => 통(`${e[1]}m${i}`, 초 - 8000 + i))])));
  let 시 = 0;
  const fetch = async (u, o) => { if (/messages\/[^/?]+\?/.test(u)) 시 += 500 / 6; return g.fetch(u, o); };
  const r = await 메일훑기({ p: w.p, fetch, now: 지금ms, 요약: async () => '{"요약":["x"],"중요":[]}', 시계: () => 시 });
  assert.deepEqual([r.status, r.detail.read, r.detail.deferred], ['ok', 9, 0]);
  assert.ok(시 < 4 * 60e3, `9계정 따라잡기 ${Math.round(시 / 1000)}초`);
  // 실제로 나란히 물었는지 센다. 하나씩 읽게 바뀌면 바로 실패한다(GB3).
  const w3 = await 서버폴더(t);
  계정들(w3.p, ['a@x.com']);
  const g3 = 가짜메일({ 'rt-a@x.com': Array.from({ length: 30 }, (_, i) => 통(`p${i}`, 초 - 100 + i)) }, { 늦춤ms: 5 });
  await 메일훑기({ p: w3.p, fetch: g3.fetch, now: 지금ms, 요약: async () => '{"요약":["x"],"중요":[]}' });
  assert.ok(g3.재기.maxInFlight >= 2 && g3.재기.maxInFlight <= 6, `동시 ${g3.재기.maxInFlight}`);
  const w2 = await 서버폴더(t);
  계정들(w2.p, ['a@x.com', 'b@x.com']);
  const g2 = 가짜메일({ 'rt-a@x.com': [통('a1', 초 - 10)], 'rt-b@x.com': [통('b1', 초 - 10)] });
  let 시2 = 0;
  const 느림 = async (u, o) => { 시2 += 1000; return g2.fetch(u, o); };
  const cf2 = path.join(w2.p.state, 'mail', 'cursors.json');
  const x = await 메일훑기({ p: w2.p, fetch: 느림, now: 지금ms, 요약: async () => '{"요약":["x"],"중요":[]}', 시계: () => 시2, 예산ms: 2500 });
  assert.deepEqual([x.status, x.code, x.detail.read, x.detail.deferred], ['failed', 'DEFERRED_BUDGET', 1, 1], '미룬 계정이 있으면 성공이 아니다(GC5)');
  assert.deepEqual(JSON.parse(읽(cf2)).accounts['b@x.com'], { lastEpoch: null, backlogSince: 초 - 86400, ids: [] });
  const y = await 메일훑기({ p: w2.p, fetch: 느림, now: 지금ms + 1000, 요약: async () => '{"요약":["x"],"중요":[]}', 시계: () => 시2, 예산ms: 2500 });
  assert.equal(y.detail.summarized, 1, '밀린 계정을 먼저 읽는다');
  assert.equal(JSON.parse(읽(cf2)).accounts['b@x.com'].lastEpoch, 초 + 1);
});

test('회귀 GA6 · GA8: founder만 새 메일이면 모순 없이 쓰고, 보낸곳은 꺾쇠 안 주소로 가른다', async (t) => {
  const { 메일훑기, 보낸곳종류 } = await imp('bin/메일훑기.mjs');
  assert.equal(보낸곳종류('"team@example.org" <contact@seoul.go.kr>'), '기관');
  assert.equal(보낸곳종류('"a@seoul.go.kr" <kim@example.com>'), '손님');
  assert.equal(보낸곳종류('noreply@synk.im 손님 <kim@example.com>'), '손님');
  const w = await 서버폴더(t);
  계정들(w.p, ['founder@synk.im']);
  const g = 가짜메일({ 'rt-founder@synk.im': [통('f1', 초 - 50)] });
  const out = path.join(w.p.exports, 'mail-sweep', '2026-12-05.md');
  await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => { throw new Error('부르면 안 됨'); } });
  assert.match(읽(out), /founder 계정만 새 메일이 들어왔어요[\s\S]*새 메일 1건/);
  assert.doesNotMatch(읽(out), /새 메일이 없어요\./);
  await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 1000, 요약: async () => '{"요약":["x"],"중요":[]}' });
  assert.match(읽(out), /새 메일이 없어요\./);
});

test('회귀 GA7: 요약을 쓰고 커서를 적기 전에 끊겨도 모델을 다시 부르거나 요약을 두 번 붙이지 않는다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const 함 = [통('m1', 초 - 100), 통('m2', 초 - 90)];
  const g = 가짜메일({ 'rt-a@x.com': 함 });
  const cf = path.join(w.p.state, 'mail', 'cursors.json'), 예고 = path.join(w.p.state, 'mail', 'last-batch.json'), out = path.join(w.p.exports, 'mail-sweep', '2026-12-05.md');
  let n = 0;
  const 해 = (ms) => 메일훑기({ p: w.p, fetch: g.fetch, now: ms, 요약: async () => { n += 1; return '{"요약":["요약 줄"],"중요":[]}'; } });
  await 해(지금ms);
  const 커서 = JSON.parse(읽(cf)).accounts, 글 = 읽(out);
  const key = /<!-- batch:([0-9a-f]{16}) -->/.exec(글)[1];
  assert.ok(!fs.existsSync(예고));
  // 커서가 적히지 않은 것처럼 되돌린다: 같은 묶음이면 다음 날이어도 커서만 올린다
  fs.rmSync(cf);
  const r = await 해(지금ms + 15 * 3600e3);
  assert.deepEqual([r.code, n, 읽(out)], ['ALREADY_SUMMARIZED', 1, 글]);
  assert.ok(JSON.parse(읽(cf)).accounts['a@x.com'].ids.some((x) => x.id === 'm1'));
  // 새 편지가 섞여 묶음이 달라져도, 적어 둔 예고로 커서를 먼저 올린다
  fs.rmSync(cf);
  write(예고, JSON.stringify({ batchKey: key, date: '2026-12-05', accounts: 커서 }));
  함.push(통('m3', 초 + 500));
  const r2 = await 해(지금ms + 1000e3);
  assert.deepEqual([r2.detail.messages, n], [1, 2], '새 편지 한 통만 요약한다');
  // 요약 파일에 표가 없는 예고(요약을 쓰기 전에 끊김)는 쓰지 않는다
  fs.rmSync(cf);
  write(예고, JSON.stringify({ batchKey: '0'.repeat(16), date: '2026-12-05', accounts: 커서 }));
  assert.equal((await 해(지금ms + 1100e3)).detail.messages, 3);
});

// ---------- 2차 교차 검수 회귀(r2) ----------

test('r2 GC4: 처음 연결한 날 실패하거나 요약에 실패해도, 다음 날 첫날 범위의 편지를 읽는다', async (t) => {
  const { 메일훑기, 시작초 } = await imp('bin/메일훑기.mjs');
  assert.equal(시작초({ lastEpoch: null, backlogSince: 초 - 86400, ids: [] }, 초), 초 - 86400 - 600);
  assert.equal(시작초({ lastEpoch: null, backlogSince: 초 - 86400, ids: [] }, 초 + 3 * 86400), 초 - 86400 - 600);
  assert.equal(시작초({ lastEpoch: null, backlogSince: 초 - 86400, ids: [] }, 초 + 60 * 86400), 초 + 46 * 86400, '14일보다 옛날로는 가지 않는다');
  for (const 까닭 of ['실패', '요약']) {
    const w = await 서버폴더(t);
    계정들(w.p, ['a@x.com']);
    const 함 = { 'rt-a@x.com': [통('early', 초 - 4 * 3600, { subject: '첫날 편지' })] };
    const 첫 = 가짜메일(함, 까닭 === '실패' ? { 실패: ['rt-a@x.com'] } : {});
    const r1 = await 메일훑기({ p: w.p, fetch: 첫.fetch, now: 지금ms, 요약: async () => { throw Object.assign(new Error('x'), { code: 'NO_CLAUDE_KEY' }); } });
    assert.equal(r1.status, 'failed');
    let 준 = '';
    const r2 = await 메일훑기({ p: w.p, fetch: 가짜메일(함).fetch, now: 지금ms + 86400e3, 요약: async (x) => { 준 = x; return '{"요약":["x"],"중요":[]}'; } });
    assert.equal(r2.status, 'ok');
    assert.match(준, /첫날 편지/, 까닭);
    const c = JSON.parse(읽(path.join(w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'];
    assert.deepEqual([c.lastEpoch, c.backlogSince], [초 + 86400, undefined]);
  }
});

test('r2 CC2 · CC3: 네이버 · 카카오 · 다음 개인 메일은 손님이고, 빈 요약은 거절해 파일도 커서도 그대로다', async (t) => {
  const { 메일훑기, 보낸곳종류 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(['홍길동 <hong@naver.com>', 'a@kakao.com', 'b@daum.net', 'noreply@naver.com', 'do-not-reply@kakao.com', 'x@navercorp.com', 'y@kakaocorp.com'].map(보낸곳종류), ['손님', '손님', '손님', '플랫폼', '플랫폼', '플랫폼', '플랫폼']); // 공개허용: 메일 도메인 분류 시험용 합성 예시
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com']);
  const g = 가짜메일({ 'rt-a@x.com': [통('m1', 초 - 50)] });
  for (const 답 of ['', '  \n \n', undefined, null, 5, {}]) {
    assert.equal((await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => 답 })).code, 'EMPTY_SUMMARY', String(답));
    assert.equal(JSON.parse(읽(path.join(w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, null);
    assert.ok(!fs.existsSync(path.join(w.p.exports, 'mail-sweep')));
  }
  assert.equal((await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: async () => '{"요약":["요약"],"중요":[]}' })).detail.messages, 1);
});

test('r2 GC5: 일부 계정이 실패하고 일부가 밀리면 SOME_ACCOUNTS_FAILED다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const w = await 서버폴더(t);
  계정들(w.p, ['a@x.com', 'b@x.com', 'c@x.com']);
  const g = 가짜메일({ 'rt-b@x.com': [통('b1', 초 - 10)] }, { 실패: ['rt-a@x.com'] });
  let 시 = 0;
  const r = await 메일훑기({ p: w.p, fetch: async (u, o) => { 시 += 1000; return g.fetch(u, o); }, now: 지금ms, 요약: async () => '{"요약":["x"],"중요":[]}', 시계: () => 시, 예산ms: 3500 });
  assert.deepEqual([r.status, r.code, r.detail.deferred], ['failed', 'SOME_ACCOUNTS_FAILED', 1], JSON.stringify(r));
});

// ---------- GPT 2차 재검수(GA1~GA10 · GA12) ----------

test('GPT GA1: 손으로 돌린 메일훑기도 mail-sweep.lock을 잡고, 보내는 사이 대기열에 들어온 다른 묶음은 덮어쓰지 않는다', async (t) => {
  const 원문 = 읽(path.join(AUTO, 'bin', '메일훑기.mjs'));
  assert.match(원문, /잠그기\(path\.join\(p\.state, 'mail-sweep\.lock'\)/);
  assert.match(원문, /mail-sweep: 다른 실행이 돌고 있어 건너뜀/);
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-alerts.json'), 기록 = path.join(dir, 'notified-batches.json');
  const 묶 = (batchKey, line) => ({ batchKey, at: 지금ms - 60e3, lines: [line] });
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  for (const 성공 of [true, false]) {
    fs.rmSync(기록, { force: true });
    write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [묶('old', 'a@x.com: 공모전 결과')] }));
    const m = 맥(w, { deps: { 메일: 빈회차, send: async (x) => {
      m.보낸.push(x);
      write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [묶('old', 'a@x.com: 공모전 결과'), 묶('new', 'a@x.com: 협업 회신')] }));
      return { ok: 성공 };
    } } });
    await 실행('mail-sweep', {}, m.deps);
    const 남은 = JSON.parse(읽(대기)).batches;
    assert.deepEqual(남은.map((b) => [b.batchKey, b.tries]), 성공 ? [['new', undefined]] : [['old', 1], ['new', undefined]], `성공=${성공}`);
  }
});

test('GPT GA2 · GA10 요약파싱: 문자열 안의 ``` 는 받고, 잘린 JSON 배열은 SUMMARY_INVALID', async () => {
  const { 요약파싱 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(요약파싱('{"요약":["개발 가이드에 ```로 코드 예시를 표시"],"중요":["공모전 서류 보완"]}'), { 요약: ['개발 가이드에 ```로 코드 예시를 표시'], 중요: ['공모전 서류 보완'] });
  for (const x of ['[{"요약":["첫 요약"],"중요":[]},', '결과입니다.\n[{"요약":["첫 요약"],"중요":[]},', '```json\n[{"요약":["첫 요약"],"중요":[]}]\n```']) {
    assert.throws(() => 요약파싱(x), (e) => e.code === 'SUMMARY_INVALID', x);
  }
  assert.deepEqual(요약파싱('결과입니다.\n```json\n{"요약":["한 줄"],"중요":[]}\n```').요약, ['한 줄']);
});

test('GPT GA3 · GA8 메일훑기: founder 새 메일이 와도 형식 오류 횟수가 이어지고, 비연속 실패는 합치지 않으며, 탈출 회차는 요약 0통이다', async (t) => {
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const 평문 = async () => '공모전 수상 메일이 왔어요';
  // (a) founder에 매 회차 새 메일
  {
    const w = await 서버폴더(t);
    계정들(w.p, ['founder@synk.im', 'a@x.com']);
    const 함 = { 'rt-a@x.com': [통('a1', 초 - 100), 통('a2', 초 - 90)], 'rt-founder@synk.im': [통('f1', 초 - 80)] }; // 공개허용: 합성 예시
    const g = 가짜메일(함);
    const r1 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: 평문 });
    assert.deepEqual([r1.status, r1.code], ['failed', 'SUMMARY_INVALID']);
    함['rt-founder@synk.im'].push(통('f2', 초 + 100)); // 공개허용: 합성 예시
    const r2 = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 600e3, 요약: 평문 });
    assert.deepEqual([r2.status, r2.detail.summaryInvalidFallback, r2.detail.summarized], ['ok', true, 0]);
  }
  // (b) SUMMARY_INVALID → EMPTY_SUMMARY → SUMMARY_INVALID
  {
    const w = await 서버폴더(t);
    계정들(w.p, ['a@x.com']);
    const g = 가짜메일({ 'rt-a@x.com': [통('b1', 초 - 100), 통('b2', 초 - 90)] });
    const 답들 = ['평문 답', '{"요약":[],"중요":[]}', '평문 답'];
    const 결과 = [];
    for (let i = 0; i < 3; i += 1) 결과.push(await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + i * 600e3, 요약: async () => 답들[i] }));
    assert.deepEqual(결과.map((r) => r.code), ['SUMMARY_INVALID', 'EMPTY_SUMMARY', 'SUMMARY_INVALID']);
    assert.equal(JSON.parse(읽(path.join(w.p.state, 'mail', 'cursors.json'))).accounts['a@x.com'].lastEpoch, null, '비연속이라 커서를 올리지 않는다');
  }
  // (c) 151통 가운데 150통이 형식 오류로 탈출
  {
    const w = await 서버폴더(t);
    // 한 계정은 한 회차에 150통까지 읽으니 두 계정에 나눠 151통을 만든다
    계정들(w.p, ['a@x.com', 'b@x.com']);
    const g = 가짜메일({ 'rt-a@x.com': Array.from({ length: 100 }, (_, i) => 통(`c${i}`, 초 - 2000 + i)), 'rt-b@x.com': Array.from({ length: 51 }, (_, i) => 통(`d${i}`, 초 - 1500 + i)) });
    await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms, 요약: 평문 });
    const r = await 메일훑기({ p: w.p, fetch: g.fetch, now: 지금ms + 600e3, 요약: 평문 });
    assert.deepEqual([r.status, r.detail.summarized], ['ok', 0]);
    const out = 읽(path.join(w.p.exports, 'mail-sweep', '2026-12-05.md'));
    assert.match(out, /새 메일 151통 가운데 오래된 것부터 150통은 형식 오류로 건너뛰었어요/);
    assert.doesNotMatch(out, /150통을 요약했어요/);
  }
});

test('GPT GA4 보낸곳종류: 자동 발신자는 로컬 파트 전체가 같을 때만 플랫폼이다', async () => {
  const { 보낸곳종류 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(['billing-support@campus.ac.kr', 'marketing-team@seoul.go.kr', 'billing@seoul.go.kr', 'billing+auto@seoul.go.kr', 'noreply@agency.go.kr'].map(보낸곳종류), ['기관', '기관', '플랫폼', '플랫폼', '플랫폼']); // 공개허용: 메일 도메인 분류 시험용 합성 예시
});

test('GPT GA5 mail-sweep 작업: 서로 다른 두 묶음이 낮춰져도 한 줄로 합쳐지지 않고 둘 다 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const 대기 = path.join(w.p.state, 'mail', 'pending-alerts.json');
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [
    { batchKey: 'aaaaaa11', at: 지금ms - 120e3, lines: ['a@x.com: 공모전 결과', 'a@x.com: 서류 보완'], tries: 2 },
    { batchKey: 'bbbbbb22', at: 지금ms - 60e3, lines: ['a@x.com: 협업 회신', 'a@x.com: 강연 요청'], tries: 2 },
  ] }));
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  const 실패 = 맥(w, { deps: { 메일: 빈회차, send: async () => ({ ok: false }) } });
  await 실행('mail-sweep', {}, 실패.deps);
  assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.downgraded), [true, true]);
  const 성공 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, 성공.deps);
  assert.deepEqual(성공.보낸, ['[중요 메일] 2026-12-05 10:10\n- [자동 복구 #aaaaaa11] 중요 알림 2건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요\n- [자동 복구 #bbbbbb22] 중요 알림 2건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요']);
});

test('GPT GA6 mail-sweep 작업: 만료 안내만 있는 회차에 전송이 실패해도 대기열에 남아 다음 회차에 다시 보낸다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const w = await 서버폴더(t);
  const dir = path.join(w.p.state, 'mail');
  const 대기 = path.join(dir, 'pending-alerts.json');
  write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [{ batchKey: 'old', at: 지금ms - 8 * 86400e3, lines: ['a@x.com: 공모전 결과'] }] }));
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  const 안내 = '- 중요 알림 일부(만료 1묶음)를 보내지 못했어요 — 요약 파일을 확인해 주세요';
  const 첫 = 맥(w, { deps: { 메일: 빈회차, send: async (x) => { 첫.보낸.push(x); return { ok: false }; } } });
  await 실행('mail-sweep', {}, 첫.deps);
  assert.equal(첫.보낸[0], `[중요 메일] 2026-12-05 10:00\n${안내}`);
  const 남은 = JSON.parse(읽(대기)).batches;
  assert.deepEqual(남은.map((b) => [b.batchKey, b.system, b.tries]), [[`sys-loss-${지금ms}`, true, 1]]);
  const 둘째 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: 빈회차 } });
  await 실행('mail-sweep', {}, 둘째.deps);
  assert.deepEqual(둘째.보낸, [`[중요 메일] 2026-12-05 10:10\n${안내}`]);
  assert.ok(!fs.existsSync(대기));
  assert.ok(JSON.parse(읽(path.join(dir, 'notified-batches.json'))).batches.includes(`sys-loss-${지금ms}`));
});

test('GPT GA7 중요묶음고르기: 제목과 꼬리까지 합쳐 늘 20줄 · 3000자 안이다', async () => {
  const { 중요묶음고르기 } = await imp('lib/작업.mjs');
  const 맞나 = (r, 말) => { assert.ok(r.글.split('\n').length <= 20, `${말}: ${r.글.split('\n').length}줄`); assert.ok(r.글.length <= 3000, `${말}: ${r.글.length}자`); };
  const 묶 = (k, n, 길이 = 10) => ({ batchKey: k, at: k.charCodeAt(0), lines: Array.from({ length: n }, (_, j) => `${k}${j} ${'가'.repeat(길이)}`) });
  const r = 중요묶음고르기([묶('a', 5), 묶('b', 5), 묶('c', 5), 묶('d', 4), 묶('e', 1)], 지금ms);
  맞나(r, '5·5·5·4·1');
  assert.deepEqual([r.이번.map((b) => b.batchKey), r.남김.map((b) => b.batchKey)], [['a', 'b', 'c'], ['d', 'e']]);
  assert.match(r.글, /\n\(남은 중요 알림 5건은 다음 회차에 이어서 보내요\.\)$/);
  // 3000자에 가까운 첫 묶음 + 남김
  const 큰 = 중요묶음고르기([묶('a', 10, 293), 묶('b', 1)], 지금ms);
  맞나(큰, '3000자 첫 묶음');
  assert.match(큰.글, /다음 회차에 이어서 보내요\.\)$/);
  // 25줄 첫 묶음 + 남김, 그리고 무작위 조합
  맞나(중요묶음고르기([묶('a', 25, 200), 묶('b', 3)], 지금ms), '25줄 첫 묶음');
  for (let i = 0; i < 200; i += 1) {
    const 들 = Array.from({ length: 1 + (i % 7) }, (_, j) => 묶(String.fromCharCode(97 + j), 1 + ((i * 7 + j * 3) % 12), (i * 37 + j * 91) % 320));
    맞나(중요묶음고르기(들, 지금ms), `무작위 ${i}`);
  }
});

test('GPT GA9 · GA12 민감가리기: 따옴표 속 비밀번호는 가리고, 이어 쓴 날짜 기간은 남긴다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  assert.doesNotMatch(민감가리기('회의 비밀번호 "reset"'), /reset/);
  assert.doesNotMatch(민감가리기("password 'check'"), /check/);
  assert.equal(민감가리기('password reset required'), 'password reset required');
  assert.equal(민감가리기('비밀번호 변경 안내'), '비밀번호 변경 안내');
  assert.equal(민감가리기('2단계 인증 등록 기간 2026-12-10-2026-12-31'), '2단계 인증 등록 기간 2026-12-10-2026-12-31');
  assert.equal(민감가리기('등록 기간 2026-12-10-2026-12-31'), '등록 기간 2026-12-10-2026-12-31');
  assert.doesNotMatch(민감가리기('비밀번호: 2026-12-10'), /2026/);
  assert.doesNotMatch(민감가리기('https://x.com/2026-12-10'), /2026/);
  for (const x of ['010-1234-5678', '1234-5678-9012-3456', '482913', '인증번호 20261210']) assert.doesNotMatch(민감가리기(x), /\d{4}/, x);
});

// ---------- GPT 3차 재검수(GA1~GA6 · GA8~GA10) ----------

test('GPT 3차 GA1 민감가리기: 날짜가 든 긴 토큰은 통째로 가리고, 날짜 기간은 남긴다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  const 초대 = 민감가리기('초대 번호 GUEST-2026-12-10-X7KM5QA');
  assert.doesNotMatch(초대, /GUEST|X7KM5QA/);
  const 기간 = '2단계 인증 등록 기간 2026-12-10-2026-12-31';
  assert.equal(민감가리기(기간), 기간);
  assert.equal(민감가리기(민감가리기(기간)), 기간);
  assert.equal(민감가리기(초대), 초대);
});

test('GPT 3차 GA2 · GA8 mail-sweep 작업: 문구가 같은 만료 안내 두 묶음과, 앞 여섯 자가 같은 두 낮춤 묶음이 모두 따로 보내진다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  const 빈회차 = async () => ({ status: 'ok', important: [], batchKey: null, detail: {} });
  const 안내 = '중요 알림 일부(만료 1묶음)를 보내지 못했어요 — 요약 파일을 확인해 주세요';
  {
    const w = await 서버폴더(t);
    write(path.join(w.p.state, 'mail', 'pending-alerts.json'), JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [
      { batchKey: 'sys-loss-1', system: true, at: 지금ms - 120e3, lines: [안내], tries: 1 },
      { batchKey: 'sys-loss-2', system: true, at: 지금ms - 60e3, lines: [안내], tries: 1 },
    ] }));
    const m = 맥(w, { deps: { 메일: 빈회차 } });
    await 실행('mail-sweep', {}, m.deps);
    assert.equal(m.보낸.length, 1);
    assert.equal(m.보낸[0].split('\n').filter((l) => l === `- ${안내}`).length, 2, m.보낸[0]);
  }
  {
    const w = await 서버폴더(t);
    const 대기 = path.join(w.p.state, 'mail', 'pending-alerts.json');
    write(대기, JSON.stringify({ schema: 'synk-auto-mail-pending/v1', batches: [
      { batchKey: 'abcdef011111', at: 지금ms - 120e3, lines: ['a@x.com: 공모전 결과', 'a@x.com: 서류 보완'], tries: 2 },
      { batchKey: 'abcdef022222', at: 지금ms - 60e3, lines: ['a@x.com: 협업 회신', 'a@x.com: 강연 요청'], tries: 2 },
    ] }));
    await 실행('mail-sweep', {}, 맥(w, { deps: { 메일: 빈회차, send: async () => ({ ok: false }) } }).deps);
    assert.deepEqual(JSON.parse(읽(대기)).batches.map((b) => b.downgraded), [true, true]);
    const 성공 = 맥(w, { now: 지금ms + 600e3, deps: { 메일: 빈회차 } });
    await 실행('mail-sweep', {}, 성공.deps);
    assert.deepEqual(성공.보낸, ['[중요 메일] 2026-12-05 10:10\n- [자동 복구 #abcdef011111] 중요 알림 2건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요\n- [자동 복구 #abcdef022222] 중요 알림 2건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요']);
  }
});

test('GPT 3차 GA3 · GA4 · GA6 · GA10 요약파싱: 울타리를 배열 검사보다 먼저 벗기고, 닫히지 않은 울타리와 배열 속 객체는 SUMMARY_INVALID', async () => {
  const { 요약파싱 } = await imp('bin/메일훑기.mjs');
  assert.deepEqual(요약파싱('[요약 결과]\n```json\n{"요약":["a"],"중요":["b"]}\n```'), { 요약: ['a'], 중요: ['b'] });
  assert.deepEqual(요약파싱('[요약 결과]\n{"요약":["a"],"중요":["b"]}'), { 요약: ['a'], 중요: ['b'] });
  assert.deepEqual(요약파싱('```json\n{"요약":["개발 가이드에 ```로 코드 예시를 표시"],"중요":["공모전 서류 보완"]}\n```'), { 요약: ['개발 가이드에 ```로 코드 예시를 표시'], 중요: ['공모전 서류 보완'] });
  for (const x of ['결과입니다. ```json\n{"요약":["첫 요약"],"중요":[]}', '안내\n[null,{"요약":["첫 요약"],"중요":[]},']) {
    assert.throws(() => 요약파싱(x), (e) => e.code === 'SUMMARY_INVALID', x);
  }
});

test('GPT 3차 GA5 보낸곳종류: no-reply 꼬리 주소는 플랫폼, 사람 · 팀 주소는 기관', async () => {
  const { 보낸곳종류 } = await imp('bin/메일훑기.mjs');
  assert.equal(보낸곳종류('no-reply-digest@agency.go.kr'), '플랫폼'); // 공개허용: 메일 도메인 분류 시험용 합성 예시
  assert.equal(보낸곳종류('billing-support@campus.ac.kr'), '기관'); // 공개허용: 메일 도메인 분류 시험용 합성 예시
});

test('GPT 3차 GA9 민감가리기: 따옴표로 감싼 여러 낱말 비밀번호도 가리고, 이미 가린 값은 그대로 둔다', async () => {
  const { 민감가리기 } = await imp('bin/메일훑기.mjs');
  assert.doesNotMatch(민감가리기('회의 비밀번호 "reset check"'), /reset|check/);
  assert.equal(민감가리기('비밀번호 [가림]'), '비밀번호 [가림]');
  assert.equal(민감가리기('password reset required'), 'password reset required');
});

function 메일포집폴더(t, p) {
  const box = path.join(p.data, 'ledger-spool-mail');
  const env = { SYNK_TIER4_SPOOL_DIR: box, SYNK_LEARNING_SPOOL_DIR: '', SYNK_SPOOL_IN_TEST: '1',
    SYNK_AGENT_LOOP_V1: 'on', SYNK_TIER4_TRACE_V1: 'on' };
  for (const [key, value] of Object.entries(env)) {
    const old = process.env[key];
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
    process.env[key] = value;
  }
  return box;
}

test('메일 L0은 일반 계정에서만 발송 헤더를 읽고 요약과 학습에 헤더 원문을 남기지 않는다', async t => {
  const { 계정읽기, 메일훑기, 건수만계정, L0메일선분류 } = await imp('bin/메일훑기.mjs');
  const { sovereignInput } = require('../tools/lib/판단모델연결.js');
  const { p } = await 서버폴더(t);
  const box = 메일포집폴더(t, p);
  const email = 'mail@example.com', nowSec = 지금ms / 1000;
  계정들(p, [건수만계정, email]);
  const from = 'john@partner.example';
  const g = 가짜메일({
    ['rt-' + 건수만계정]: [통('founder', nowSec - 50)],
    ['rt-' + email]: [통('bulk', nowSec - 40, { from }), 통('crm', nowSec - 30, { from }),
      통('auto', nowSec - 20, { from: 'notify@media.example' }), 통('platform', nowSec - 10, { from: 'team@figma.com' }),
      통('list', nowSec - 5, { from: 'John <john@partner.example>', subject: '자료 공유' }),
      통('billing', nowSec - 4, { from: 'billing@partner.example', subject: '11월 청구서' })],
  });
  const 해지 = '<https://example.com/secret-link>, <mailto:secret-mail@example.com>';
  const 머리들 = {
    bulk: [해지, ' no ', ' BuLk; secret-bulk'],
    crm: [해지, 'auto-generated-extra', 'listings'],
    auto: ['  ', ' AUTO-replied; secret-auto', 'normal'],
    platform: ['', 'no', 'junk secret-junk'],
    list: [해지, 'no', 'list'],
    billing: [해지, 'no', ''],
  };
  const fetch = async (url, opt) => {
    const r = await g.fetch(url, opt);
    const 값 = 머리들[new URL(url).pathname.split('/').at(-1)];
    if (!값) return r;
    const body = await r.json();
    ['LIST-unsubscribe', 'auto-SUBMITTED', 'Precedence'].forEach((name, i) => body.payload.headers.push({ name, value: 값[i] }));
    return 응답(200, body);
  };
  const 읽기 = email => 계정읽기({ email, refreshToken: 'rt-' + email }, {}, { fetch, nowSec });
  const founder = await 읽기(건수만계정);
  assert.deepEqual(Object.keys(founder.새글[0]).sort(), ['id', 't', '종류']);
  const 일반 = await 읽기(email);
  assert.deepEqual(g.물음.filter(q => q.id).map(q => q.headers), [
    ['From'], ...Array(6).fill(['From', 'Subject', 'Reply-To', 'List-Unsubscribe', 'Auto-Submitted', 'Precedence']),
  ]);
  assert.deepEqual(일반.새글.map(m => [m.구독해지있음, m.자동제출, m.대량메일]),
    [[true, false, true], [true, false, false], [false, true, false], [false, false, true],
      [true, false, false], [true, false, false]]);
  assert.deepEqual(일반.새글.filter(m => m.리스트메일).map(m => m.id), ['list']);
  assert.deepEqual(L0메일선분류(일반.새글).needsReview.map(m => m.id), ['crm', 'list', 'billing']);
  let 입력;
  const result = await 메일훑기({ p, fetch, now: 지금ms, L0분류: true,
    요약: async v => { 입력 = JSON.parse(v); return '{"요약":["확인"],"중요":[]}'; } });
  assert.equal(result.status, 'ok');
  assert.equal(result.detail.l0Routine, 3);
  assert.deepEqual(입력, [
    { 번호: 1, 계정: email, 보낸곳: from, 제목: 's-crm', 앞글: '' },
    { 번호: 2, 계정: email, 보낸곳: 'John <john@partner.example>', 제목: '자료 공유', 앞글: '' },
    { 번호: 3, 계정: email, 보낸곳: 'billing@partner.example', 제목: '11월 청구서', 앞글: '' },
  ]);
  await require('../tools/lib/고유학습포집.js').flushLearningCaptures();
  const rows = fs.readdirSync(box).filter(name => /^seg-.*\.jsonl$/.test(name))
    .flatMap(name => 읽(path.join(box, name)).trim().split(/\r?\n/).map(JSON.parse));
  assert.equal(rows.length, 6);
  assert.doesNotMatch(JSON.stringify([일반, 입력, rows]), /secret-|auto-generated-extra|listings/);
  assert.doesNotMatch(JSON.stringify(rows), /@|s-crm|s-bulk/);
  const keys = new Map();
  for (const { taskSignature, stateSnapshot, candidateActions, chosenAction } of rows) {
    assert.equal(taskSignature, 'motif.mail_triage.verdict');
    const key = sovereignInput(taskSignature, stateSnapshot, 'choice', candidateActions);
    assert.equal(key.engine, 'SYNK-Motif-Policy-1');
    assert.deepEqual(JSON.parse(key.featureKey), stateSnapshot);
    const { hasUnsubscribe, autoSubmitted, isBulk } = stateSnapshot;
    keys.set(JSON.stringify([hasUnsubscribe, autoSubmitted, isBulk]), chosenAction.verdict);
  }
  assert.deepEqual(Object.fromEntries(keys), {
    '[true,false,true]': 'skip', '[true,false,false]': 'review', '[false,true,false]': 'skip', '[false,false,true]': 'skip',
  });
});

test('메일 L0은 불리언이 아닌 발송 신호를 분류와 포집 모두에서 거짓으로 본다', async t => {
  const { L0메일선분류, L0메일포집 } = await imp('bin/메일훑기.mjs');
  const 목록 = ['true', 1].map(v => ({ 보낸곳: 'notify@media.example', 구독해지있음: v, 자동제출: v, 대량메일: v }));
  const { routine, needsReview } = L0메일선분류(목록);
  assert.deepEqual(needsReview, 목록);
  const 기록 = [];
  t.mock.method(require('../tools/lib/고유학습포집.js'), 'capturePrivateDecision', async build => 기록.push(build()));
  L0메일포집(목록, new Set(routine));
  assert.equal(기록.length, 목록.length);
  for (const { stateSnapshot, chosenAction } of 기록) {
    assert.deepEqual(stateSnapshot, { category: 'info', urgent: false, structured: true,
      hasUnsubscribe: false, autoSubmitted: false, isBulk: false });
    assert.equal(chosenAction.verdict, 'review');
  }
});

test('메일 L0은 누락된 발송 신호를 채워 포집과 자문에 같은 여섯 특징을 보낸다', async t => {
  const { L0메일포집 } = await imp('bin/메일훑기.mjs');
  const 진단 = require('../tools/lib/메일고유진단.js');
  const snapshots = [], inputs = [], pending = [];
  t.mock.method(require('../tools/lib/고유학습포집.js'), 'capturePrivateDecision', async build => snapshots.push(build().stateSnapshot));
  t.mock.method(진단, '메일고유예측', async ({ env, ...features }) => inputs.push(features));
  t.mock.method(진단, '기록메일자문통계', () => {});
  const mail = { 보낸곳: 'notify@media.example' };
  L0메일포집([mail, { ...mail, 대량메일: true, 자동제출: 1 }], new Set(), { SYNK_MAIL_STATE_DIR: 'unused' }, pending);
  await Promise.all(pending);
  const expected = { category: 'info', urgent: false, structured: true, hasUnsubscribe: false, autoSubmitted: false, isBulk: false };
  assert.deepEqual(snapshots, [expected, { ...expected, isBulk: true }]);
  assert.deepEqual(inputs, snapshots);
});

test('메일 L0은 발송 신호를 조합하되 사람의 CRM 메일과 기관, 중요 알림, 회신은 검토에 남긴다', async () => {
  const { L0메일선분류 } = await imp('bin/메일훑기.mjs');
  const 사람 = { 보낸곳: 'john@partner.example', 제목: '자료 공유' };
  const 자동 = { 보낸곳: 'noreply@media.example', 제목: '오늘 소식' };
  const 신호 = { 구독해지있음: true, 대량메일: true, 자동제출: true };
  const routine = [
    { ...자동, 구독해지있음: true }, { ...자동, 대량메일: true }, { ...자동, 자동제출: true },
    { ...사람, 구독해지있음: true, 대량메일: true }, { ...사람, 구독해지있음: true, 자동제출: true },
    { ...사람, 대량메일: true, 자동제출: true }, { ...사람, 제목: 'Ｗｅｅｋｌｙ Ｄｉｇｅｓｔ', 구독해지있음: true },
    { 보낸곳: 'team@figma.com', 구독해지있음: true }, { 보낸곳: 'team@figma.com', 대량메일: true },
    { ...자동, 리스트메일: true }, { ...사람, 리스트메일: true, 자동제출: true },
    { ...사람, 리스트메일: true, 제목: 'Weekly digest' },
  ];
  const needsReview = [
    { ...사람, 구독해지있음: true }, { ...사람, 대량메일: true }, { ...사람, 자동제출: true },
    { ...자동, 구독해지있음: 'true', 대량메일: 1, 자동제출: 'yes' },
    { 보낸곳: 'team@figma.com', 리스트메일: true, 구독해지있음: true },
    ...['billing@partner.example', 'invoices@vendor.example', 'receipts@shop.example', 'Billing+tag@figma.com']
      .map(보낸곳 => ({ ...신호, 보낸곳, 제목: '11월 청구서' })),
    ...['or.kr', 'go.kr', 'ac.kr', 'edu'].flatMap(d => [
      { ...신호, 보낸곳: 'team@agency.' + d }, { ...신호, 보낸곳: 'noreply@agency.' + d, 제목: '뉴스레터' },
    ]),
    ...['apple.com', 'google.com', 'naver.com', 'kakao.com', 'bank.example'].map(d => ({ ...신호, 보낸곳: 'notify@' + d })),
    ...['결제 안내', '보안 알림', '계약 서류', '공모전 결과', 'Re: 소식', 'FW：소식', '회신: 자료'].map(제목 => ({ ...자동, ...신호, 제목 })),
    { ...자동, ...신호, 앞글: 'access token' },
  ];
  assert.deepEqual(L0메일선분류([...routine, ...needsReview]), { routine, needsReview });
});

test('메일 L0 판정은 전용 스풀로 넘어가며 수집 칸이 없어도 드레인이 찾는다', async t => {
  const { mailSweep } = await imp('jobs/mail-sweep.mjs');
  const { 메일훑기 } = await imp('bin/메일훑기.mjs');
  const { ledgerDrain } = await imp('jobs/ledger-drain.mjs');
  const { p } = await 서버폴더(t);
  const box = 메일포집폴더(t, p);
  계정들(p, ['mail@example.com']);
  const { fetch } = 가짜메일({ 'rt-mail@example.com': [{ id: 'private-id', from: 'notifications@github.com',
    subject: 'private-title', snippet: 'private-body', t: 지금ms / 1000 - 60 }] });
  const result = await mailSweep({ p, now: () => 지금ms, log() {},
    메일: opts => 메일훑기({ ...opts, fetch, L0분류: true, 요약: async () => assert.fail('일상 메일은 요약하지 않는다') }) });
  assert.equal(result.status, 'ok');
  const files = fs.readdirSync(box).filter(name => /^seg-.*\.jsonl$/.test(name));
  assert.equal(files.length, 1);
  const trace = path.join(box, files[0]);
  assert.equal(JSON.parse(읽(trace)).taskSignature, 'motif.mail_triage.verdict');
  assert.doesNotMatch(읽(trace), /private-|@github|@example/);
  if (process.platform === 'linux') assert.equal(fs.statSync(trace).mode & 0o777, 0o660);
  assert.deepEqual(await ledgerDrain({ p, env: {} }), { status: 'skipped', code: 'NO_DRAIN_CREDENTIALS', detail: { segments: 1 } });
  assert.ok(!fs.existsSync(path.join(p.data, 'ledger-spool-collect')));
});

test('mail-sweep은 메일 처리 중 오류가 나도 기록을 공유하고 공유 오류로 메일 결과를 바꾸지 않는다', async t => {
  const { mailSweep } = await imp('jobs/mail-sweep.mjs');
  const { p } = await 서버폴더(t);
  const box = path.join(p.data, 'ledger-spool-mail');
  const file = path.join(box, 'seg-1-1.jsonl');
  const skipped = { status: 'skipped', code: 'NO_ACCOUNTS' };
  // Linux에서만 공유 권한을 부여한다. 다른 운영체제에서는 생성 직후의 권한이 유지돼야 한다.
  const mode = () => fs.statSync(file).mode & 0o777;
  let originalMode;
  const c = { p, now: () => 지금ms, env: { SYNK_TIER4_SPOOL_DIR: box }, 메일: async () => {
    write(file, '{}\n');
    fs.chmodSync(file, 0o600);
    originalMode = mode();
    return skipped;
  } };
  assert.deepEqual(await mailSweep(c), skipped);
  assert.equal(mode(), process.platform === 'linux' ? 0o660 : originalMode);
  await assert.rejects(mailSweep({ ...c, 메일: async () => { await c.메일(); throw Error('mail failed'); } }), /mail failed/);
  assert.equal(mode(), process.platform === 'linux' ? 0o660 : originalMode);
  const link = path.join(p.data, 'linked');
  fs.symlinkSync(box, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.deepEqual(await mailSweep({ ...c, env: { SYNK_TIER4_SPOOL_DIR: link } }), skipped);
  assert.equal(mode(), process.platform === 'linux' ? 0o600 : originalMode);
});

test('메일 자문은 일반 계정의 L0 판정만 대조하고 서버는 지문 없는 요약만 내보낸다', async t => {
  const { mailSweep } = await imp('jobs/mail-sweep.mjs');
  const { 메일훑기, 건수만계정 } = await imp('bin/메일훑기.mjs');
  const 진단 = require('../tools/lib/메일고유진단.js');
  const { p } = await 서버폴더(t);
  const env = { SYNK_MAIL_STATE_DIR: path.join(p.state, 'mail') };
  const calls = [];
  t.mock.method(진단, '메일고유예측', async input => {
    calls.push(input);
    return { ok: true, verdict: input.urgent ? 'skip' : 'review' };
  });
  계정들(p, ['mail@example.com', 건수만계정]);
  const nowSec = 지금ms / 1000;
  const { fetch } = 가짜메일({
    'rt-mail@example.com': [
      통('private-1', nowSec - 60, { from: 'notifications@github.com', subject: 'private-title' }),
      통('private-2', nowSec - 30, { from: 'customer@example.org', subject: '긴급 문의', snippet: 'private-snippet' }),
    ],
    ['rt-' + 건수만계정]: [통('private-founder', nowSec - 40, { from: 'notifications@github.com' })],
  });
  const summarized = [];
  const result = await mailSweep({ p, now: () => 지금ms, log() {},
    메일: opts => 메일훑기({ ...opts, fetch, 판단env: env, L0분류: true,
      요약: async input => { summarized.push(...JSON.parse(input)); return '{"요약":["확인"],"중요":[]}'; } }) });
  assert.equal(result.status, 'ok');
  assert.equal(result.detail.l0Routine, 1);
  assert.deepEqual(summarized.map(x => x.제목), ['긴급 문의']);
  assert.equal(calls.length, 2);
  assert.doesNotMatch(JSON.stringify(calls), /private-|@|긴급 문의/);
  const stats = 진단.읽기메일자문통계({ env });
  assert.deepEqual([stats.total, stats.hits, stats.disagreed], [2, 2, 2]);
  const file = path.join(p.exports, 'mail-sweep', 진단.filename);
  assert.deepEqual(JSON.parse(읽(file)), 진단.요약메일자문통계(stats));
  assert.doesNotMatch(읽(file), /recordedKeys|private-|@|긴급 문의/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o640);
});

test('메일 자문은 회차에 지정한 통계 파일에서 최신 요약을 내보낸다', async t => {
  const { mailSweep } = await imp('jobs/mail-sweep.mjs');
  const 진단 = require('../tools/lib/메일고유진단.js');
  const { p, d } = await 서버폴더(t);
  const env = { SYNK_MAIL_ADVISORY_STATS: path.join(d, 'custom', 'stats.json') };
  const statsFile = path.join(p.state, 'mail', 진단.filename);
  assert.ok(진단.기록메일자문통계({ statsFile, key: 'old', actualVerdict: 'skip' }).recorded);
  await mailSweep({ p, env, now: () => 지금ms, 메일: async ({ 판단env }) => {
    assert.ok(진단.기록메일자문통계({ env: 판단env, key: 'new', actualVerdict: 'review' }).recorded);
    return { status: 'skipped', code: 'NO_ACCOUNTS' };
  } });
  const exported = JSON.parse(읽(path.join(p.exports, 'mail-sweep', 진단.filename)));
  assert.deepEqual(exported.byVerdict, { review: { total: 1, hits: 0, agreed: 0 } });
  assert.deepEqual(exported, 진단.요약메일자문통계(진단.읽기메일자문통계({ env })));
});

test('메일 자문 통계가 손상되거나 내보낼 폴더가 링크여도 회차 상태와 이전 요약은 그대로다', async t => {
  const { mailSweep } = await imp('jobs/mail-sweep.mjs');
  const 진단 = require('../tools/lib/메일고유진단.js');
  const { p, d } = await 서버폴더(t);
  const statsFile = path.join(p.state, 'mail', 진단.filename);
  const dir = path.join(p.exports, 'mail-sweep');
  const skipped = { status: 'skipped', code: 'NO_ACCOUNTS' };
  const run = () => mailSweep({ p, now: () => 지금ms, 메일: async () => skipped });
  write(statsFile, '{');
  write(path.join(dir, 진단.filename), 'previous');
  assert.deepEqual(await run(), skipped);
  assert.equal(읽(path.join(dir, 진단.filename)), 'previous');
  fs.unlinkSync(statsFile);
  assert.ok(진단.기록메일자문통계({ statsFile, key: 'k', actualVerdict: 'skip' }).recorded);
  const outside = path.join(d, 'outside');
  fs.renameSync(dir, outside);
  fs.symlinkSync(outside, dir, process.platform === 'win32' ? 'junction' : 'dir');
  assert.deepEqual(await run(), skipped);
  assert.equal(읽(path.join(outside, 진단.filename)), 'previous');
});
