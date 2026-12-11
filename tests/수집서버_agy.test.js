'use strict';
// 수집 서버 agy 부르기 시험(12-11 contest-gemini 직접 수집): 몫풀기 · 설정풀기 · 오류가르기 · 구독설정안전 · 계정고르기 · agy부르기(가짜 CLI).
// 가짜 agy(수집서버_가짜agy.cjs)는 HOME 끝 이름으로 할 일을 고른다. 진짜 agy · 바깥 인터넷은 쓰지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const 코드 = path.resolve(__dirname, '../tools/수집서버');
const 부르기 = () => import(pathToFileURL(path.join(코드, 'lib', '부르기agy.mjs')).href);
const 비밀꼴 = /API_KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL/i;

/** 시험 판: 홈뿌리(synk-argon-<이름> 홈들) · 가짜 agy가 든 bin 폴더. */
function 판(t, 계정들 = {}) {
  const 바닥 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-agy-'));
  t.after(() => fs.rmSync(바닥, { recursive: true, force: true }));
  const 홈뿌리 = path.join(바닥, 'var-lib'), 도구 = path.join(바닥, 'bin');
  fs.mkdirSync(홈뿌리, { recursive: true }); fs.mkdirSync(도구, { recursive: true });
  const bin = path.join(도구, 'agy.cjs');
  fs.copyFileSync(path.join(__dirname, '수집서버_가짜agy.cjs'), bin);
  const 홈 = (이름) => path.join(홈뿌리, `synk-argon-${이름}`);
  const 로그인 = (이름) => { const d = path.join(홈(이름), '.gemini', 'antigravity-cli'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'antigravity-oauth-token'), '{}'); };
  const 설정쓰기 = (이름, j) => fs.writeFileSync(path.join(홈(이름), '.gemini', 'antigravity-cli', 'settings.json'), JSON.stringify(j));
  for (const [이름, v] of Object.entries(계정들)) if (v.로그인 !== false) 로그인(이름); else fs.mkdirSync(홈(이름), { recursive: true });
  const p = {
    바닥, 홈뿌리, 도구, bin, 홈, 로그인, 설정쓰기,
    할일: (j) => fs.writeFileSync(path.join(도구, 'agy.json'), JSON.stringify(j)),
    기록: () => { try { return fs.readFileSync(path.join(도구, 'agy.log.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } },
  };
  p.할일(Object.fromEntries(Object.entries(계정들).map(([k, v]) => [k, v.할일 || {}])));
  return p;
}

const 몫글 = (주간, 다섯, { 꺼짐 = false } = {}) => JSON.stringify({ status: 'SUCCESS', command: { data: { groups: [
  { name: 'Claude and GPT Models', buckets: [{ id: 'other-weekly', remaining_fraction: 0.01 }] },
  { name: 'Gemini Models', buckets: [
    { id: 'gemini-weekly', remaining_fraction: 주간, reset_time: '2026-12-14T00:00:00Z' },
    { id: 'gemini-5h', remaining_fraction: 다섯, reset_time: '2026-12-11T05:00:00Z', ...(꺼짐 ? { disabled: true } : {}) },
  ] },
] } } });

test('몫풀기: Gemini 묶음의 주간 · 5시간만 사용률(%)과 풀림(ms)으로 읽고, disabled인 5시간 창은 null, 모르는 꼴은 null', async () => {
  const agy = await 부르기();
  assert.deepEqual(agy.몫풀기('잡음\n' + 몫글(0.25, 0.9)), { windowUsedPct: 10, windowResetsAt: Date.parse('2026-12-11T05:00:00Z'), weeklyUsedPct: 75, weeklyResetsAt: Date.parse('2026-12-14T00:00:00Z') });
  assert.deepEqual(agy.몫풀기(JSON.parse(몫글(0.333, 0, { 꺼짐: true }))), { windowUsedPct: null, windowResetsAt: null, weeklyUsedPct: 66.7, weeklyResetsAt: Date.parse('2026-12-14T00:00:00Z') });
  assert.equal(agy.몫풀기('Error: not logged in'), null);
  assert.equal(agy.몫풀기(JSON.stringify({ command: { data: { groups: [{ name: 'Gemini Models', buckets: [] }] } } })), null);
  // 문턱: 5시간 창 100% 또는 주간 stopPct 이상이면 풀림(모르면 1시간 뒤)
  const 지금 = Date.parse('2026-12-11T01:00:00Z');
  assert.equal(agy.막힘풀림({ windowUsedPct: 100, windowResetsAt: 지금 + 5e3, weeklyUsedPct: 10, weeklyResetsAt: null }, 95, 지금), 지금 + 5e3);
  assert.equal(agy.막힘풀림({ windowUsedPct: null, windowResetsAt: null, weeklyUsedPct: 96, weeklyResetsAt: null }, 95, 지금), 지금 + agy.모름쉼);
  assert.equal(agy.막힘풀림({ windowUsedPct: 50, windowResetsAt: null, weeklyUsedPct: 94.9, weeklyResetsAt: null }, 95, 지금), null);
});

test('오류가르기: 한도 · 로그인 · 모델 글을 가르고 그 밖은 CLI_FAILED', async () => {
  const { 오류가르기 } = await 부르기();
  for (const 글 of ['RESOURCE_EXHAUSTED', 'Quota exceeded for model', 'rate limit hit', 'HTTP 429', 'usage limit reached']) assert.equal(오류가르기(글), 'QUOTA', 글);
  for (const 글 of ['UNAUTHENTICATED', 'status 401', 'Error: not logged in', 'authentication failed']) assert.equal(오류가르기(글), 'LOGIN_EXPIRED', 글);
  for (const 글 of ['invalid model selection', 'unknown model gemini-x', 'model gemini-4-foo not found']) assert.equal(오류가르기(글), 'MODEL_UNAVAILABLE', 글);
  assert.equal(오류가르기('segfault'), 'CLI_FAILED');
  assert.equal(오류가르기(''), 'CLI_FAILED');
});

test('구독설정안전 · 환경: useG1Credits: true · modelProvider · 깨진 settings.json은 막고, 환경에는 API 키 꼴 변수가 하나도 없다', async (t) => {
  const agy = await 부르기();
  const p = 판(t, { '77yuhbs': {} });
  const 자리 = agy.계정자리(p.홈뿌리, '77yuhbs');
  assert.deepEqual(agy.구독설정안전(자리), { 안전: true, 까닭: null }, 'settings.json이 없으면 안전');
  p.설정쓰기('77yuhbs', { useG1Credits: false });
  assert.equal(agy.구독설정안전(자리).안전, true);
  p.설정쓰기('77yuhbs', { useG1Credits: true });
  assert.equal(agy.구독설정안전(자리).안전, false);
  p.설정쓰기('77yuhbs', { modelProvider: 'gemini-api-key' });
  assert.equal(agy.구독설정안전(자리).안전, false);
  fs.writeFileSync(path.join(자리, '.gemini', 'antigravity-cli', 'settings.json'), '{ 깨짐');
  assert.equal(agy.구독설정안전(자리).안전, false);
  assert.equal(agy.계정자리(p.홈뿌리, '../etc'), null, '이름 꼴이 틀리면 자리가 없다');
  assert.equal(agy.계정자리(p.홈뿌리, 'unmet25'), null, '없는 홈');
  const 옛 = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'AIza-가짜';
  try {
    const env = agy.환경(자리);
    assert.deepEqual(Object.keys(env).filter((k) => 비밀꼴.test(k)), []);
    assert.equal(env.HOME, 자리);
    assert.equal(env.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');
  } finally { if (옛 === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = 옛; }
});

test('계정고르기: 설정 차례대로 로그인 · 설정 안전 · 몫 문턱을 보고 첫 쓸 계정을 고르며, 바닥난 계정은 until을 남기고 가장 이른 풀림을 돌려준다', async (t) => {
  const agy = await 부르기();
  const p = 판(t, {
    '77yuhbs': { 할일: { usage: { weekly: 0.02, h5: 0.5 } } }, // 주간 98% — 문턱(95) 넘음
    unmet25: { 할일: { usage: { weekly: 0.6, h5: 0 } } }, // 5시간 100%
    unmet23: { 할일: { usage: { weekly: 0.6, h5: 0.6 } } },
    unmet29: { 로그인: false },
  });
  const 지금 = Date.parse('2026-12-11T01:00:00Z');
  const r = await agy.계정고르기({ 계정들: ['unmet29', '77yuhbs', 'unmet25', 'unmet23'], stopPct: 95, 홈뿌리: p.홈뿌리, bin: p.bin, 실행파일검사안함: true, 지금 });
  assert.equal(r.계정, 'unmet23');
  assert.equal(r.로그인수, 3);
  assert.deepEqual(r.본.map((b) => [b.이름, b.until ?? null, b.로그인 ?? null]), [
    ['unmet29', null, false], ['77yuhbs', Date.parse('2026-12-14T00:00:00Z'), null], ['unmet25', Date.parse('2026-12-11T05:00:00Z'), null], ['unmet23', null, null]]);
  assert.equal(r.풀림, Date.parse('2026-12-11T05:00:00Z'), '가장 이른 풀림');
  // 몫 읽기는 HOME을 그 계정 홈으로 주고, API 키 꼴 변수를 넘기지 않는다
  const 읽음 = p.기록().filter((x) => x.mode === 'usage');
  assert.deepEqual(읽음.map((x) => x.name), ['77yuhbs', 'unmet25', 'unmet23']);
  for (const x of 읽음) assert.deepEqual(x.envKeys.filter((k) => 비밀꼴.test(k)), []);
  // 설정이 불안전한 계정은 몫도 읽지 않고 건너뛴다
  p.설정쓰기('unmet23', { useG1Credits: true });
  const r2 = await agy.계정고르기({ 계정들: ['unmet23'], stopPct: 95, 홈뿌리: p.홈뿌리, bin: p.bin, 실행파일검사안함: true, 지금 });
  assert.deepEqual([r2.계정, r2.로그인수, r2.설정불안전수], [null, 0, 1]);
  assert.equal(p.기록().filter((x) => x.mode === 'usage').length, 3);
  // 막은 계정은 until 동안 건너뛰고, 1시간이 지나면 다시 본다(다시볼)
  // (막은 때는 로그인 파일을 만든 실제 시각보다 뒤여야 한다 — 그 앞이면 막은 뒤 다시 로그인한 것으로 본다)
  const 막은때 = Date.now() + 60e3;
  const 막힌계정 = { unmet25: { until: 막은때 + 3 * 3600e3, blockedAt: 막은때 } };
  p.설정쓰기('unmet23', {});
  const r3 = await agy.계정고르기({ 계정들: ['unmet25'], stopPct: 95, 홈뿌리: p.홈뿌리, bin: p.bin, 실행파일검사안함: true, 지금: 막은때 + 1e3, 막힌계정 });
  assert.deepEqual([r3.계정, r3.본[0].막힘], [null, 'QUOTA']);
  const r4 = await agy.계정고르기({ 계정들: ['unmet25'], stopPct: 95, 홈뿌리: p.홈뿌리, bin: p.bin, 실행파일검사안함: true, 지금: 막은때 + agy.다시보기, 막힌계정 });
  assert.deepEqual(r4.다시볼, ['unmet25']);
  // 로그인이 풀린 계정(/usage가 not logged in)은 새로 막는다
  p.할일({ unmet23: { usage: 'login' } });
  const r5 = await agy.계정고르기({ 계정들: ['unmet23'], stopPct: 95, 홈뿌리: p.홈뿌리, bin: p.bin, 실행파일검사안함: true, 지금 });
  assert.deepEqual(r5.본, [{ 이름: 'unmet23', 로그인: false, 막힘: 'LOGIN_EXPIRED', 새로: true }]);
});

test('agy부르기(가짜 CLI): stream-json 입출력 · 샌드박스 · 스키마 인자로 빈 임시 작업 폴더에서 부르고, 답 · 토큰을 받으며 폴더를 지운다', async (t) => {
  const agy = await 부르기();
  const 답 = { report: '가짜 조사', unavailable: [], cards: [] };
  const p = 판(t, { '77yuhbs': { 할일: { run: 'ok', answer: 답 } } });
  const 자리 = agy.계정자리(p.홈뿌리, '77yuhbs');
  const r = await agy.agy부르기({ bin: p.bin, 실행파일검사안함: true, 계정자리: 자리, 프롬프트: '공모전을 찾는다', 스키마파일: '/tmp/schema.json', 모델: 'gemini-4-hydrogen-high', 시간ms: 60e3 });
  assert.equal(r.됨, true);
  assert.equal(r.code, null);
  assert.deepEqual(r.답, 답);
  assert.deepEqual(r.토큰, { input_tokens: 1200, output_tokens: 340 });
  const [x] = p.기록();
  assert.deepEqual(x.args, ['--input-format', 'stream-json', '--output-format', 'stream-json', '--model', 'gemini-4-hydrogen-high',
    '--print-timeout', '60s', '--sandbox', '--disable-slash-commands', '--json-schema', '/tmp/schema.json']);
  assert.deepEqual(JSON.parse(x.input), { event: 'user', message: { content: '공모전을 찾는다' } });
  assert.equal(x.home, 자리);
  assert.deepEqual(x.envKeys.filter((k) => 비밀꼴.test(k)), []);
  assert.match(path.basename(x.cwd), /^synk-collect-agy-work-/);
  assert.equal(fs.existsSync(x.cwd), false, '작업 폴더를 지웠다');
  // 글 안의 JSON 울타리도 읽는다
  p.할일({ '77yuhbs': { run: 'text', answer: 답 } });
  assert.deepEqual((await agy.agy부르기({ bin: p.bin, 실행파일검사안함: true, 계정자리: 자리, 프롬프트: 'x', 모델: 'gemini-4-hydrogen-high', 시간ms: 60e3 })).답, 답);
});

test('agy부르기: 결과를 낸 뒤 끝나지 않는 agy는 여유 뒤 묶음째 끄고 받은 답을 돌려준다(행 방지)', async (t) => {
  const agy = await 부르기();
  const p = 판(t, { '77yuhbs': { 할일: { run: 'hang' } } });
  const 시작 = Date.now();
  const r = await agy.agy부르기({ bin: p.bin, 실행파일검사안함: true, 계정자리: agy.계정자리(p.홈뿌리, '77yuhbs'), 프롬프트: 'x', 모델: 'gemini-4-hydrogen-high', 시간ms: 60e3, 여유ms: 300 });
  assert.equal(r.됨, true);
  assert.ok(Date.now() - 시작 < 10e3, '시간 한도까지 기다리지 않는다');
});

test('agy부르기: 한도 · 로그인 · 모델 바뀜 · 답 없음 · 설정 불안전 · 실행 파일 없음을 코드로 가른다', async (t) => {
  const agy = await 부르기();
  const p = 판(t, { '77yuhbs': {} });
  const 자리 = agy.계정자리(p.홈뿌리, '77yuhbs');
  const 한번 = (run, 덧 = {}) => { p.할일({ '77yuhbs': { run } }); return agy.agy부르기({ bin: p.bin, 실행파일검사안함: true, 계정자리: 자리, 프롬프트: 'x', 모델: 'gemini-4-hydrogen-high', 시간ms: 60e3, ...덧 }); };
  assert.equal((await 한번('quota')).code, 'QUOTA');
  assert.equal((await 한번('login')).code, 'LOGIN_EXPIRED');
  assert.equal((await 한번('model')).code, 'MODEL_UNAVAILABLE', '요청과 다른 모델로 돈 답은 받지 않는다');
  assert.equal((await 한번('bad')).code, 'BAD_OUTPUT');
  assert.equal((await 한번('ok', { bin: path.join(p.도구, '없음.cjs') })).code, 'NOT_INSTALLED');
  const 앞 = p.기록().length;
  p.설정쓰기('77yuhbs', { useG1Credits: true });
  assert.equal((await 한번('ok')).code, 'CONFIG_INVALID');
  p.설정쓰기('77yuhbs', { modelProvider: 'vertex' });
  assert.equal((await 한번('ok')).code, 'CONFIG_INVALID');
  assert.equal(p.기록().length, 앞, '설정이 불안전하면 agy를 띄우지 않는다');
});

test('몫읽기(가짜 CLI): /usage로 몫을 읽고, 로그인이 없으면 { 로그인: false }', async (t) => {
  const agy = await 부르기();
  const p = 판(t, { '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.75 } } }, unmet25: { 할일: { usage: 'login' } } });
  assert.deepEqual(await agy.몫읽기({ bin: p.bin, 실행파일검사안함: true, 계정자리: agy.계정자리(p.홈뿌리, '77yuhbs') }),
    { windowUsedPct: 25, windowResetsAt: Date.parse('2026-12-11T05:00:00Z'), weeklyUsedPct: 50, weeklyResetsAt: Date.parse('2026-12-14T00:00:00Z') });
  assert.deepEqual(await agy.몫읽기({ bin: p.bin, 실행파일검사안함: true, 계정자리: agy.계정자리(p.홈뿌리, 'unmet25') }), { 로그인: false });
  assert.deepEqual(p.기록().map((x) => x.args), [['-p', '/usage', '--output-format', 'json'], ['-p', '/usage', '--output-format', 'json']]);
});

/* ── 교차 검수 반영(12-11 contest-agy-multi 보완) ─────────────────────────── */

test('막힘풀림 문턱(GA6): 표시용 반올림(94.96 → 95.0)으로 막지 않고 원래 남은 비율로 잰다 — 주간 0.0504는 통과 · 0.05는 막힘, 5시간 0.0004는 통과 · 0은 막힘', async () => {
  const agy = await 부르기();
  const 지금 = Date.parse('2026-12-11T01:00:00Z');
  const 몫 = (주간, 다섯) => agy.몫풀기(몫글(주간, 다섯));
  const a = 몫(0.0504, 0.5);
  assert.equal(a.weeklyUsedPct, 95, '표시는 소수 한 자리 반올림 그대로');
  assert.deepEqual(Object.keys(a), ['windowUsedPct', 'windowResetsAt', 'weeklyUsedPct', 'weeklyResetsAt'], '반환 꼴(열거 칸)은 그대로');
  assert.equal(agy.막힘풀림(a, 95, 지금), null, '실제 94.96%는 95% 문턱 아래');
  assert.equal(agy.막힘풀림(몫(0.05, 0.5), 95, 지금), Date.parse('2026-12-14T00:00:00Z'), '정확히 95%는 막힘');
  const b = 몫(0.5, 0.0004);
  assert.equal(b.windowUsedPct, 100);
  assert.equal(agy.막힘풀림(b, 95, 지금), null, '실제 99.96%는 100% 아래');
  assert.equal(agy.막힘풀림(몫(0.5, 0), 95, 지금), Date.parse('2026-12-11T05:00:00Z'), '정확히 100%는 막힘');
  // 남은 비율이 없는 몫(저장된 몫 · 손으로 만든 객체)은 사용률로 잰다
  assert.equal(agy.막힘풀림({ windowUsedPct: 100, windowResetsAt: null, weeklyUsedPct: 10, weeklyResetsAt: null }, 95, 지금), 지금 + agy.모름쉼);
});

test('오류가르기 · agy부르기(GA8): DEADLINE_EXCEEDED · --print-timeout 시간 끝 · 가를 글 없이 한도를 다 쓴 실패는 TIMEOUT이다', async (t) => {
  const agy = await 부르기();
  for (const 글 of ['DEADLINE_EXCEEDED', 'context deadline exceeded', 'Error: print timeout reached', 'request timed out', 'operation timeout']) assert.equal(agy.오류가르기(글), 'TIMEOUT', 글);
  const p = 판(t, { '77yuhbs': {} });
  const 자리 = agy.계정자리(p.홈뿌리, '77yuhbs');
  const 한번 = (run) => { p.할일({ '77yuhbs': { run } }); return agy.agy부르기({ bin: p.bin, 실행파일검사안함: true, 계정자리: 자리, 프롬프트: 'x', 모델: 'gemini-4-hydrogen-high', 시간ms: 1000 }); };
  assert.equal((await 한번('deadline')).code, 'TIMEOUT');
  assert.equal((await 한번('printtimeout')).code, 'TIMEOUT');
  assert.equal((await 한번('slowfail')).code, 'TIMEOUT', '가를 글이 없어도 시간 한도를 다 썼으면 시간 끝');
});

test('agy부르기(GA7): init 사건이 없어 모델을 확인하지 못한 답은 받지 않는다(MODEL_UNAVAILABLE)', async (t) => {
  const agy = await 부르기();
  const p = 판(t, { '77yuhbs': { 할일: { run: 'no-init' } } });
  const r = await agy.agy부르기({ bin: p.bin, 실행파일검사안함: true, 계정자리: agy.계정자리(p.홈뿌리, '77yuhbs'), 프롬프트: 'x', 모델: 'gemini-4-hydrogen-high', 시간ms: 60e3 });
  assert.deepEqual([r.됨, r.code], [false, 'MODEL_UNAVAILABLE']);
});

test('agy부르기(GA9): 결과 없이 바깥 시간 끝에 걸리고 묶음 밖 손주가 파이프를 물고 있어도 SIGKILL 뒤 마무리 유예에 파이프를 끊고 TIMEOUT으로 끝난다', { skip: process.platform === 'win32' }, async (t) => {
  const agy = await 부르기();
  const p = 판(t, { '77yuhbs': { 할일: { run: 'orphan' } } });
  t.after(() => { for (const x of p.기록().filter((y) => y.mode === 'grandchild')) { try { process.kill(x.pid, 'SIGKILL'); } catch { /* 끝남 */ } } });
  const 시작 = Date.now();
  const r = await agy.agy부르기({ bin: p.bin, 실행파일검사안함: true, 계정자리: agy.계정자리(p.홈뿌리, '77yuhbs'), 프롬프트: 'x', 모델: 'gemini-4-hydrogen-high',
    시간ms: 1000, 바깥여유ms: 200, 죽임유예ms: 200, 마무리ms: 200 });
  assert.equal(r.code, 'TIMEOUT');
  assert.ok(Date.now() - 시작 < 8e3, `손주를 기다리지 않는다(${Date.now() - 시작}ms)`);
  assert.equal(p.기록().filter((x) => x.mode === 'grandchild').length, 1, '손주가 실제로 떴다');
});

test('몫읽기 · 계정고르기(GA2): /usage가 한도 오류(exit 1 + RESOURCE_EXHAUSTED)를 내면 { 한도: true }로 그 계정을 1시간 막고 다음 계정으로 넘어간다', async (t) => {
  const agy = await 부르기();
  const p = 판(t, { '77yuhbs': { 할일: { usage: 'quota' } }, unmet25: { 할일: { usage: { weekly: 0.5, h5: 0.5 } } } });
  assert.deepEqual(await agy.몫읽기({ bin: p.bin, 실행파일검사안함: true, 계정자리: agy.계정자리(p.홈뿌리, '77yuhbs') }), { 한도: true });
  const 지금 = Date.parse('2026-12-11T01:00:00Z');
  const r = await agy.계정고르기({ 계정들: ['77yuhbs', 'unmet25'], stopPct: 95, 홈뿌리: p.홈뿌리, bin: p.bin, 실행파일검사안함: true, 지금 });
  assert.equal(r.계정, 'unmet25');
  assert.deepEqual(r.본[0], { 이름: '77yuhbs', 막힘: 'QUOTA', until: 지금 + agy.모름쉼, 새로한도: true });
  assert.equal(r.풀림, 지금 + agy.모름쉼);
  assert.equal(r.로그인수, 2);
});

test('허용계정들 · 실행파일꼴 · 실행파일안전(GA3 · GB4): 여섯 격리 홈 밖의 이름과 서비스가 쓸 수 있는 자리의 agy는 설정에서 거절하고, 띄우기 직전에도 root 소유 /opt · /usr 아래의 파일만 띄운다', async (t) => {
  const agy = await 부르기();
  assert.deepEqual([...agy.허용계정들], ['77yuhbs', 'unmet25', 'yuhobuilds', 'unmet23', 'unmet29', '77unmet']);
  assert.equal(agy.설정풀기({ agy: { accounts: [...agy.허용계정들] } }).됨, true);
  for (const 이름 of ['extra01', 'ultra1']) assert.deepEqual(agy.설정풀기({ agy: { accounts: ['77yuhbs', 이름] } }), { 됨: false, 칸: 'agy.accounts' }, 이름);
  assert.deepEqual(agy.설정풀기({ agy: { accounts: [...agy.허용계정들, '77yuhbs'] } }), { 됨: false, 칸: 'agy.accounts' }, '일곱 개 이상');
  for (const bin of ['/opt/synk-argon-77yuhbs/bin/agy', '/usr/bin/agy', '/usr/local/bin/agy']) assert.equal(agy.설정풀기({ agy: { bin } }).됨, true, bin);
  for (const bin of ['/var/lib/synk-argon-unmet25/bin/agy', '/srv/synk-collect/state/agy', '/opt/synk-argon-77yuhbs/bin/../../../tmp/agy', '/opt/other/bin/agy', '/usr/bin/agy2']) {
    assert.deepEqual(agy.설정풀기({ agy: { bin } }), { 됨: false, 칸: 'agy.bin' }, bin);
  }
  if (process.platform === 'win32') return;
  for (const f of ['/var/lib/synk-argon-unmet25/bin/agy', '/srv/synk-collect/state/agy', 'relative/agy']) assert.equal(agy.실행파일안전(f).안전, false, f);
  const p = 판(t, { '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.5 }, run: 'ok' } } });
  assert.equal(agy.실행파일안전(p.bin).안전, false, '임시 폴더(서비스가 쓸 수 있는 자리)의 파일');
  if (fs.existsSync('/usr/bin/env') && !fs.lstatSync('/usr/bin/env').isSymbolicLink() && fs.statSync('/usr/bin').uid === 0) assert.equal(agy.경로사슬안전('/usr/bin/env'), '안전', 'root 소유 /usr/bin 파일의 사슬');
  // 실행 직전 검사: 시험 옵션 없이 부르면 띄우지 않는다(환경 AGY_BIN으로도 우회되지 않는다)
  const 자리 = agy.계정자리(p.홈뿌리, '77yuhbs');
  const 옛 = process.env.AGY_BIN; process.env.AGY_BIN = p.bin;
  t.after(() => { if (옛 === undefined) delete process.env.AGY_BIN; else process.env.AGY_BIN = 옛; });
  assert.deepEqual(await agy.몫읽기({ 계정자리: 자리 }), { 실행파일불안전: true });
  const r = await agy.agy부르기({ 계정자리: 자리, 프롬프트: 'x', 모델: 'gemini-4-hydrogen-high', 시간ms: 60e3 });
  assert.deepEqual([r.됨, r.code], [false, 'CONFIG_INVALID']);
  const g = await agy.계정고르기({ 계정들: ['77yuhbs'], stopPct: 95, 홈뿌리: p.홈뿌리, 지금: Date.now() });
  assert.deepEqual([g.계정, g.설정불안전수, g.로그인수], [null, 1, 0]);
  assert.equal(p.기록().length, 0, '불안전한 실행 파일은 /usage도 띄우지 않았다');
});

/* ── GPT r2 재검수 반영(12-11 contest-agy-multi-20261211-r2) ─────────────── */

test('막힘풀림 문턱(GPT r2 GA7): 반올림 없이 남은 비율을 그대로 견준다 — 주간 0.0500000001 통과 · 0.05 막힘, stopPct 86에서 0.14 막힘 · 0.1400000001 통과, 5시간 0.0000000004 통과 · 0 막힘', async () => {
  const agy = await 부르기();
  const 지금 = Date.parse('2026-12-11T01:00:00Z');
  const 몫 = (주간, 다섯) => agy.몫풀기(몫글(주간, 다섯));
  const 주간풀림 = Date.parse('2026-12-14T00:00:00Z'), 창풀림 = Date.parse('2026-12-11T05:00:00Z');
  assert.equal(agy.막힘풀림(몫(0.0500000001, 0.5), 95, 지금), null, '0.0500000001 > 0.05');
  assert.equal(agy.막힘풀림(몫(0.05, 0.5), 95, 지금), 주간풀림, '0.05 <= 0.05');
  assert.equal(agy.막힘풀림(몫(0.14, 0.5), 86, 지금), 주간풀림, '0.14 <= 0.14');
  assert.equal(agy.막힘풀림(몫(0.1400000001, 0.5), 86, 지금), null, '0.1400000001 > 0.14');
  assert.equal(agy.막힘풀림(몫(0.5, 0.0000000004), 95, 지금), null, '0.0000000004 > 0');
  assert.equal(agy.막힘풀림(몫(0.5, 0), 95, 지금), 창풀림, '0 <= 0');
});

test('오류가르기(GPT r2 GA5): CLI 인자 · 옵션 해석 오류는 --print-timeout이 들어 있어도 TIMEOUT이 아니라 CLI_FAILED다', async () => {
  const { 오류가르기 } = await 부르기();
  assert.equal(오류가르기('unknown option: --print-timeout'), 'CLI_FAILED');
  assert.equal(오류가르기('flag provided but not defined: -print-timeout'), 'CLI_FAILED');
  for (const 글 of ['Error: unrecognized argument --sandbox', 'invalid flag: --json-schema', 'unknown flag: --disable-slash-commands']) assert.equal(오류가르기(글), 'CLI_FAILED', 글);
  for (const 글 of ['Error: print timeout reached after 60s', 'print-timeout exceeded', 'DEADLINE_EXCEEDED', 'request timed out']) assert.equal(오류가르기(글), 'TIMEOUT', 글);
});

test('계정고르기(GPT r2 GA4): 모델 막힘(modelBlocked)은 요청 모델이 같을 때만 지키고, 옛 modelUnavailable의 until은 몫 막힘으로 읽지 않으며, 다시 로그인하면 다시 본다', async (t) => {
  const agy = await 부르기();
  const p = 판(t, { '77yuhbs': {}, unmet25: {} });
  const 지금 = Date.parse('2026-12-11T01:00:00Z');
  const 읽은 = [];
  const 고름 = (막힌계정, 모델) => agy.계정고르기({ 계정들: ['77yuhbs', 'unmet25'], stopPct: 95, 홈뿌리: p.홈뿌리, bin: p.bin, 실행파일검사안함: true, 지금, 막힌계정, 모델,
    몫읽기함수: async ({ 계정자리: 자리 }) => { 읽은.push(path.basename(자리)); return { windowUsedPct: 10, windowResetsAt: null, weeklyUsedPct: 10, weeklyResetsAt: null }; } });
  const 토큰 = path.join(p.홈('77yuhbs'), '.gemini', 'antigravity-cli', 'antigravity-oauth-token');
  const 옛 = new Date('2026-11-01T00:00:00Z'); fs.utimesSync(토큰, 옛, 옛); // 로그인은 막기 훨씬 전
  const 막힘 = { '77yuhbs': { modelBlocked: { model: 'gemini-4-hydrogen-high', until: 지금 + 30 * 60e3, blockedAt: 지금 - 30 * 60e3 } } };
  const 같은 = await 고름(막힘, 'gemini-4-hydrogen-high');
  assert.deepEqual([같은.계정, 같은.본[0]], ['unmet25', { 이름: '77yuhbs', 막힘: 'MODEL_UNAVAILABLE', until: 지금 + 30 * 60e3 }]);
  assert.equal((await 고름(막힘, 'gemini-4-carbon-high')).계정, '77yuhbs', '모델을 바꾸면 그 계정을 바로 쓴다');
  assert.equal((await 고름({ '77yuhbs': { modelUnavailable: true, until: 지금 + 30 * 60e3 } }, 'gemini-4-carbon-high')).계정, '77yuhbs', '옛 모델 막힘의 until은 몫 막힘이 아니다');
  assert.equal((await 고름({ '77yuhbs': { until: 지금 + 30 * 60e3, blockedAt: 지금 } }, 'gemini-4-carbon-high')).계정, 'unmet25', '몫 막힘은 모델과 상관없이 지킨다');
  // 막은 뒤 다시 로그인했으면 같은 모델이어도 다시 본다
  const 새 = new Date(지금 - 60e3); fs.utimesSync(토큰, 새, 새);
  assert.equal((await 고름(막힘, 'gemini-4-hydrogen-high')).계정, '77yuhbs');
});

/* ── GPT r3 재검수 · Fable 5.2 설계 검토 대안 A(12-11 contest-agy-multi-20261211-r3): 심볼릭 링크 전면 금지 · 3상태 · realpath 없음 ─────── */

const 가짜오류 = (code, p) => Object.assign(new Error(`${code} ${p}`), { code });
/** 가짜 lstat: 표에 없으면 ENOENT, 칸에 오류가 있으면 그 오류(서버준비.sh 시험의 가짜 파일시스템과 같은 꼴). */
const 가짜lstat = (표, 본 = []) => (p) => {
  본.push(p);
  const e = 표[p];
  if (!e) throw 가짜오류('ENOENT', p);
  if (e.오류) throw 가짜오류(e.오류, p);
  return { uid: e.uid, mode: e.mode, isSymbolicLink: () => !!e.link, isFile: () => !e.link && (e.mode & 0o170000) === 0o100000, isDirectory: () => !e.link && (e.mode & 0o170000) === 0o040000 };
};
const 폴더 = (mode = 0o755, uid = 0) => ({ uid, mode: 0o040000 | mode });
const 파일 = (mode = 0o755, uid = 0) => ({ uid, mode: 0o100000 | mode });
const 링크 = (link, uid = 0) => ({ uid, mode: 0o120777, link });
const 운영bin = '/opt/synk-argon-77yuhbs/bin/agy';
const 바탕 = { '/': 폴더(), '/opt': 폴더(), '/usr': 폴더(), '/usr/lib': 폴더(), '/usr/lib/agy': 폴더(), '/usr/lib/agy/agy': 파일() };
const 집 = { '/opt/synk-argon-77yuhbs': 폴더(), '/opt/synk-argon-77yuhbs/bin': 폴더() };
/** [이름, 표, 기대 상태] — 링크는 root 것이고 보호된 대상을 가리켜도 어느 단계든 불안전이다. */
const 사슬표 = [
  ['전 구간 root 0755 폴더 + root 파일', { ...바탕, ...집, [운영bin]: 파일() }, '안전'],
  ['대상만 없음(부모 모두 안전)', { ...바탕, ...집 }, '없음'],
  ['중간 폴더가 아직 없음(그 위 부모 안전)', { ...바탕 }, '없음'],
  ['최종 파일이 root 링크', { ...바탕, ...집, [운영bin]: 링크('/usr/lib/agy/agy') }, '불안전'],
  ['끊긴 최종 링크', { ...바탕, ...집, [운영bin]: 링크('/usr/lib/agy/없음') }, '불안전'],
  ['중간 bin 폴더가 root 링크 · 그 아래 미설치(GA3)', { ...바탕, '/opt/synk-argon-77yuhbs': 폴더(), '/opt/synk-argon-77yuhbs/bin': 링크('/usr/lib/agy') }, '불안전'],
  ['중간 홈 폴더가 root 링크 · 파일 있음', { ...바탕, '/opt/synk-argon-77yuhbs': 링크('/usr/lib'), '/opt/synk-argon-77yuhbs/bin': 폴더(), [운영bin]: 파일() }, '불안전'],
  ['중간 폴더 그룹 쓰기(0775)', { ...바탕, ...집, '/opt/synk-argon-77yuhbs/bin': 폴더(0o775), [운영bin]: 파일() }, '불안전'],
  ['중간 폴더 다른 사용자 쓰기(0757) · 미설치', { ...바탕, ...집, '/opt/synk-argon-77yuhbs/bin': 폴더(0o757) }, '불안전'],
  ['중간 폴더가 서비스 사용자 것 · 미설치', { ...바탕, '/opt/synk-argon-77yuhbs': 폴더(0o755, 1000) }, '불안전'],
  ['/opt를 누구나 쓸 수 있음 · 미설치', { ...바탕, '/opt': 폴더(0o777) }, '불안전'],
  ['/ 를 누구나 쓸 수 있음', { ...바탕, '/': 폴더(0o777), ...집, [운영bin]: 파일() }, '불안전'],
  ['중간이 폴더가 아닌 파일', { ...바탕, '/opt/synk-argon-77yuhbs': 파일() }, '불안전'],
  ['최종 파일이 서비스 사용자 것', { ...바탕, ...집, [운영bin]: 파일(0o755, 1000) }, '불안전'],
  ['최종 파일 그룹 쓰기', { ...바탕, ...집, [운영bin]: 파일(0o775) }, '불안전'],
  ['최종이 폴더', { ...바탕, ...집, [운영bin]: 폴더() }, '불안전'],
  ['중간 lstat EACCES', { ...바탕, '/opt/synk-argon-77yuhbs': { 오류: 'EACCES' } }, '불안전'],
  ['최종 lstat EACCES', { ...바탕, ...집, [운영bin]: { 오류: 'EACCES' } }, '불안전'],
];

test('실행파일안전 3상태(r3 GA1~GA5 · 대안 A): 같은 가짜 lstat 표로 Windows에서도 / 부터 한 단계씩 보고, 링크는 어디서든 불안전 · 미설치는 부모가 모두 안전할 때만 없음', async () => {
  const agy = await 부르기();
  for (const [이름, 표, 기대] of 사슬표) {
    const 본 = [];
    const r = agy.실행파일안전(운영bin, { 플랫폼: 'linux', lstat: 가짜lstat(표, 본) });
    assert.equal(r.상태, 기대, 이름);
    assert.equal(r.안전, 기대 === '안전', 이름);
    if (기대 === '안전') assert.equal(r.실경로, 운영bin, '링크를 받지 않으니 적힌 경로 그대로 띄운다');
    assert.equal(본[0], '/', `${이름}: / 부터 본다`);
    assert.equal(agy.경로사슬안전(운영bin, { lstat: 가짜lstat(표) }), 기대, `경로사슬안전 ${이름}`);
  }
  // 꼴 밖은 파일시스템을 보지 않고 불안전
  for (const f of ['/var/lib/synk-argon-unmet25/bin/agy', 'relative/agy', '/opt/synk-argon-77yuhbs/bin/../../../tmp/agy', '/usr/bin/agy-없음', 7]) {
    const 본 = [];
    assert.deepEqual(agy.실행파일안전(f, { 플랫폼: 'linux', lstat: 가짜lstat({}, 본) }), { 안전: false, 상태: '불안전' }, String(f));
    assert.equal(본.length, 0);
  }
  // 경로사슬안전: 끝파일 false면 끝도 폴더여야 한다 · 상대 경로와 .. 는 불안전
  assert.equal(agy.경로사슬안전('/opt/synk-argon-77yuhbs/bin', { lstat: 가짜lstat({ ...바탕, ...집 }), 끝파일: false }), '안전');
  assert.equal(agy.경로사슬안전('/opt/synk-argon-77yuhbs/bin', { lstat: 가짜lstat({ ...바탕, ...집 }) }), '불안전', '끝파일인데 폴더');
  assert.equal(agy.경로사슬안전('relative/agy'), '불안전');
  assert.equal(agy.경로사슬안전('/opt/../tmp/agy'), '불안전');
  // realpath를 쓰지 않는다
  const 글 = fs.readFileSync(path.join(코드, 'lib', '부르기agy.mjs'), 'utf8');
  const 몸 = 글.slice(글.indexOf('export function 경로사슬안전'), 글.indexOf('export function 설정풀기'));
  assert.doesNotMatch(몸, /realpathSync|statSync\(/);
});

test('몫읽기 · agy부르기 운영 모드(r3 GA1): 실행 파일이 없으면 띄우지 않고 null · NOT_INSTALLED, 불안전하면 띄우지 않고 실행파일불안전 · CONFIG_INVALID, 안전할 때만 띄운다', async (t) => {
  const agy = await 부르기();
  const p = 판(t, { '77yuhbs': { 할일: { usage: { weekly: 0.5, h5: 0.5 }, run: 'ok' } } });
  const 자리 = agy.계정자리(p.홈뿌리, '77yuhbs');
  const 띄움 = [];
  const 실행함수 = async (파일, args) => { 띄움.push([파일, args[1]]); return { code: 0, out: 몫글(0.5, 0.5), err: '' }; };
  const 없음표 = { ...바탕, ...집 }, 불안전표 = { ...바탕, ...집, [운영bin]: 링크('/usr/lib/agy/agy') }, 안전표 = { ...바탕, ...집, [운영bin]: 파일() };
  assert.equal(await agy.몫읽기({ bin: 운영bin, 계정자리: 자리, lstat: 가짜lstat(없음표), 실행함수 }), null, '미설치');
  assert.equal(await agy.몫읽기({ bin: 운영bin, 계정자리: 자리, lstat: 가짜lstat({ ...바탕 }), 실행함수 }), null, '중간 폴더부터 미설치');
  assert.deepEqual(await agy.몫읽기({ bin: 운영bin, 계정자리: 자리, lstat: 가짜lstat(불안전표), 실행함수 }), { 실행파일불안전: true });
  assert.equal(띄움.length, 0, '없음 · 불안전은 /usage도 띄우지 않았다');
  const 몫 = await agy.몫읽기({ bin: 운영bin, 계정자리: 자리, lstat: 가짜lstat(안전표), 실행함수 });
  assert.equal(몫.weeklyUsedPct, 50);
  assert.deepEqual(띄움, [[운영bin, '/usage']], '안전하면 적힌 경로 그대로 한 번 띄운다');
  const 부름 = (표) => agy.agy부르기({ bin: 운영bin, 계정자리: 자리, 프롬프트: 'x', 모델: 'gemini-4-hydrogen-high', 시간ms: 60e3, lstat: 가짜lstat(표) });
  assert.deepEqual(await 부름(없음표), { 됨: false, code: 'NOT_INSTALLED', 걸린ms: 0 });
  assert.deepEqual(await 부름({ ...바탕 }), { 됨: false, code: 'NOT_INSTALLED', 걸린ms: 0 });
  const 불 = await 부름(불안전표);
  assert.deepEqual([불.됨, 불.code, 불.걸린ms], [false, 'CONFIG_INVALID', 0]);
  const 중간링크 = await 부름({ ...바탕, '/opt/synk-argon-77yuhbs': 폴더(), '/opt/synk-argon-77yuhbs/bin': 링크('/usr/lib/agy') });
  assert.equal(중간링크.code, 'CONFIG_INVALID', '링크 부모 아래 미설치는 NOT_INSTALLED로 위장되지 않는다');
  assert.equal(p.기록().length, 0);
});

test('경로사슬안전 · 실행파일안전(실제 파일시스템, POSIX): 그룹 · 다른 사용자가 쓸 수 있는 폴더 안의 링크는 보호된 파일을 가리켜도 불안전이고, 안전하면 적힌 경로를 돌려준다', { skip: process.platform === 'win32' }, async (t) => {
  const agy = await 부르기();
  const 바닥 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-chain-'));
  t.after(() => fs.rmSync(바닥, { recursive: true, force: true }));
  fs.chmodSync(바닥, 0o777);
  const 링크자리 = path.join(바닥, 'agy');
  fs.symlinkSync('/usr/bin/env', 링크자리);
  assert.equal(agy.경로사슬안전(링크자리), '불안전', '링크가 놓인 부모가 모두 쓸 수 있다');
  const 뿌리 = fs.lstatSync('/');
  assert.equal(agy.경로사슬안전('/', { 끝파일: false }), 뿌리.uid === 0 && (뿌리.mode & 0o022) === 0 ? '안전' : '불안전');
  assert.deepEqual(agy.실행파일안전(링크자리), { 안전: false, 상태: '불안전' }, '설정 꼴 밖');
  assert.deepEqual(agy.실행파일안전('/usr/bin/agy-없음'), { 안전: false, 상태: '불안전' });
  // 운영 자리에 진짜로 설치된 agy가 있으면(root 소유 · 링크 아님) 적힌 경로를 돌려준다
  for (const f of ['/usr/local/bin/agy', '/usr/bin/agy']) {
    const r = agy.실행파일안전(f);
    if (r.안전) assert.equal(r.실경로, f);
  }
});

test('실행파일안전(Windows 시험): 가짜 lstat이 없으면 검사하지 않고 받은 경로를 그대로 돌려준다', async () => {
  const agy = await 부르기();
  assert.deepEqual(agy.실행파일안전('C:/x/agy.cjs', { 플랫폼: 'win32' }), { 안전: true, 상태: '안전', 실경로: 'C:/x/agy.cjs' });
});
