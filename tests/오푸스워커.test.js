'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 워커 = path.join(__dirname, '..', 'tools', '오푸스워커.js');

// 가짜 claude — CLAUDE_CONFIG_DIR 폴더 이름(없으면 default)으로 FAKE_CLAUDE_PLAN에서 할 일을 고르고, 부름마다 기록(cwd 포함)을 남긴다.
// 모양은 Claude Code 2.1.323 실측을 따른다.
// - auth status: { loggedIn, authMethod claude.ai, apiProvider firstParty, email, orgId, orgName, subscriptionType max }.
//   FAKE_CLAUDE_AUTH[누구]가 객체면 늘 덮고, 배열이면 그 폴더의 n번째 부름에 n번째 칸(모자라면 마지막 칸)을 덮는다. __raw는 그 글을 그대로 내고, __지연은 그 ms만큼 늦게 답하고, __크기는 그 글자 수만큼 쏟아 낸다.
// - initialize: account { email, organization, subscriptionType 'Claude Ultra', apiProvider firstParty }(apiKeySource 없음),
//   맨 위 current_permission_mode 'auto'. FAKE_CLAUDE_INIT[누구] = { account: {...}, top: {...} }로 덮는다.
//   init-apikey는 프로젝트 설정 env.ANTHROPIC_API_KEY 실측 모양 { tokenSource, apiKeySource, apiProvider }을 돌려준다.
const 가짜claude = `
const fs = require('fs'); const path = require('path');
const 누구 = process.env.CLAUDE_CONFIG_DIR ? path.basename(process.env.CLAUDE_CONFIG_DIR) : 'default';
const 계획 = JSON.parse(process.env.FAKE_CLAUDE_PLAN || '{}');
const 덮기 = JSON.parse(process.env.FAKE_CLAUDE_AUTH || '{}');
const 초기덮기 = (JSON.parse(process.env.FAKE_CLAUDE_INIT || '{}'))[누구] || {};
const args = process.argv.slice(2);
const 막을키 = ${JSON.stringify(['ANTHROPIC_API_KEY', 'CLAUDE_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_MODEL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDECODE', 'ANTHROPIC_FOUNDRY_API_KEY'])};
const 키 = Object.keys(process.env).filter(k => 막을키.includes(k.toUpperCase()));
const LOG = process.env.FAKE_CLAUDE_LOG;
const cwd = process.cwd();
const 인증값 = 차례 => {
  const d = 덮기[누구];
  const 하나 = Array.isArray(d) ? (d[Math.min(차례, d.length - 1)] || {}) : (d || {});
  const email = 누구 === 'default' ? (process.env.FAKE_CLAUDE_EMAIL || null) : 누구.replace(/^claude-/, '') + '@example.com';
  return { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', email, orgId: 'org-' + 누구, orgName: 누구 + ' org', subscriptionType: 'max', ...하나 };
};
if (args[0] === 'auth' && args[1] === 'status') {
  const 앞 = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\\n').filter(Boolean).map(l => JSON.parse(l)).filter(c => c.auth && c.누구 === 누구).length : 0;
  fs.appendFileSync(LOG, JSON.stringify({ auth: true, 누구, 키, cwd, 차례: 앞 }) + '\\n');
  const 값 = 인증값(앞);
  const 낼글 = 값.__크기 ? 'x'.repeat(값.__크기) : 값.__raw != null ? String(값.__raw) : JSON.stringify(값);
  setTimeout(() => process.stdout.write(낼글, () => process.exit(0)), 값.__지연 || 0);
  return;
}
const 쓰기 = o => process.stdout.write(JSON.stringify(o) + '\\n');
const 사용량덮기 = JSON.parse(process.env.FAKE_CLAUDE_USAGE || '{}');
const 줄 = o => 쓰기({ session_id: 'sess-' + 누구, ...o });
const 할일 = 계획[누구] || 'ok';
const 기록 = o => fs.appendFileSync(LOG, JSON.stringify({ 누구, args, 키, cwd, ...o }) + '\\n');
const 내 = 인증값(0);
// 실제 2.1.323처럼 훅 알림이 제어 응답보다 먼저 온다.
쓰기({ type: 'system', subtype: 'hook_started', session_id: 'x' });
let 버퍼 = '', 받음 = false;
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { 버퍼 += d; let i; while ((i = 버퍼.indexOf('\\n')) >= 0) { const l = 버퍼.slice(0, i); 버퍼 = 버퍼.slice(i + 1); if (l.trim()) 받기(JSON.parse(l)); } });
process.stdin.on('end', () => { if (!받음) 기록({ 제어만: true }); });
function 받기(m) {
  if (m.type === 'control_request' && m.request.subtype === 'initialize') {
    기록({ 제어: 'initialize' });
    const 기본계정 = 할일 === 'init-apikey' ? { tokenSource: 'claude.ai', apiKeySource: 'ANTHROPIC_API_KEY', apiProvider: 'firstParty' }
      : { email: 내.email, organization: 내.orgName, subscriptionType: 'Claude Ultra', apiProvider: 'firstParty' };
    const account = { ...기본계정, ...(초기덮기.account || {}) };
    쓰기({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { account, current_permission_mode: 'auto', ...(초기덮기.top || {}) } } });
    return;
  }
  if (m.type === 'control_request' && m.request.subtype === 'get_usage') {
    기록({ 제어: 'get_usage' });
    const 기본 = { extra_usage: { is_enabled: false }, spend: { enabled: false }, five_hour: { utilization: 10, resets_at: new Date(Date.now() + 3600000).toISOString() }, seven_day: { utilization: 40, resets_at: new Date(Date.now() + 86400000).toISOString() } };
    쓰기({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { rate_limits_available: true, rate_limits: { ...기본, ...(사용량덮기[누구] || {}) } } } });
    // 재인증(auth status)이 늦는 동안 벌어지는 일
    if (할일 === 'reauth-overage') setTimeout(() => 쓰기({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning', isUsingOverage: true } }), 50);
    if (할일 === 'reauth-apikey') setTimeout(() => 줄({ type: 'system', subtype: 'init', apiKeySource: 'apiKeyHelper', permissionMode: 'auto' }), 50);
    if (할일 === 'reauth-perm') setTimeout(() => 줄({ type: 'system', subtype: 'init', apiKeySource: 'none', permissionMode: 'default' }), 50);
    if (할일 === 'reauth-exit') setTimeout(() => process.exit(0), 50);
    return;
  }
  if (m.type === 'user') { 받음 = true; 실행(m.message.content); }
}
function 실행(지시문) {
  기록({ 지시문 });
  줄({ type: 'system', subtype: 'init', apiKeySource: 할일 === 'apikey' ? 'apiKeyHelper' : 'none', permissionMode: 할일 === 'init-perm-default' ? 'default' : 'auto' });
  if (할일 === 'apikey' || 할일 === 'init-perm-default') { setTimeout(() => { 줄({ type: 'result', subtype: 'success', is_error: false, result: '막혀야 할 실행이 끝났다' }); process.exit(0); }, 3000); return; }
  if (할일 === 'tool-limit' || 할일 === 'overage') {
    줄({ type: 'assistant', message: { content: [{ type: 'text', text: '파일을 고치는 중이다' }, { type: 'tool_use', name: 'Edit', input: {} }] } });
  }
  if (할일 === 'overage') {
    줄({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning', isUsingOverage: true } });
    setTimeout(() => { 줄({ type: 'result', subtype: 'success', is_error: false, result: '종량제로 끝냈다' }); process.exit(0); }, 5000);
    return;
  }
  if (할일 === 'limit' || 할일 === 'tool-limit') {
    줄({ type: 'result', subtype: 'success', is_error: true, result: "You've hit your weekly limit · resets 5pm" });
    process.exit(1);
  }
  if (할일 === 'errors-limit') { 줄({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['You have hit your weekly limit'] }); process.exit(1); }
  if (할일 === 'service-limit') { 줄({ type: 'result', subtype: 'success', is_error: true, result: 'API Error: Server is temporarily limiting requests (not your usage limit) · Rate limited' }); process.exit(1); }
  if (할일 === 'login') { 줄({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in · Please run /login' }); process.exit(1); }
  if (할일 === 'error') { 줄({ type: 'result', subtype: 'error_during_execution', is_error: true, result: 'something broke' }); process.exit(5); }
  줄({ type: 'assistant', message: { content: [{ type: 'text', text: '끝냈다' }] } });
  줄({ type: 'result', subtype: 'success', is_error: false, result: '답:' + 누구 });
  process.exit(0);
}
`;

function 판(t, { rows, 폴더들 }) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-worker-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const subs = path.join(뿌리, 'subs');
  for (const f of 폴더들) fs.mkdirSync(path.join(subs, 'accounts', f), { recursive: true });
  fs.writeFileSync(path.join(subs, 'board.json'), JSON.stringify({ rows }));
  const bin = path.join(뿌리, 'fake-claude.js');
  fs.writeFileSync(bin, 가짜claude);
  const log = path.join(뿌리, 'calls.jsonl');
  return { subs, bin, log };
}

const 내일 = Date.now() + 86400000;
const 줄 = (folder, email, 사용률) => ({ service: 'claude', source: 'auto', folder, email, state: 'ok', live: { weekly: { usedPercent: 사용률, resetsAt: 내일 } } });

function 돌리기(판값, { 계획, email = 'base@example.com', 지시문 = '원래 지시: 일을 해라', 인자 = [], 환경 = {}, 인증 = {}, 초기 = {}, 사용량 = {}, bin = 판값.bin }) {
  const env = { ...process.env, SYNK_CLAUDE_BIN: bin, SYNK_CLAUDE_SUBS_DIR: 판값.subs, FAKE_CLAUDE_PLAN: JSON.stringify(계획),
    FAKE_CLAUDE_AUTH: JSON.stringify(인증), FAKE_CLAUDE_INIT: JSON.stringify(초기), FAKE_CLAUDE_USAGE: JSON.stringify(사용량), FAKE_CLAUDE_LOG: 판값.log, FAKE_CLAUDE_EMAIL: email,
    ANTHROPIC_API_KEY: 'sk-ant-should-not-pass', ANTHROPIC_AUTH_TOKEN: 'tok', ...환경 };
  delete env.CLAUDE_CONFIG_DIR;
  delete env.SYNK_CLAUDE_NO_ROTATE;
  fs.rmSync(판값.log, { force: true });
  const r = spawnSync(process.execPath, [워커, '--model', 'claude-haiku-test', ...인자], { input: 지시문, env, encoding: 'utf8' });
  const 모두 = fs.existsSync(판값.log) ? fs.readFileSync(판값.log, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, 모두, 부름: 모두.filter(c => !c.auth && c.지시문 != null), 인증부름: 모두.filter(c => c.auth),
    제어부름: 모두.filter(c => c.제어), 실행부름: 모두.filter(c => !c.auth && !c.제어) };
}

const 두계정 = () => ({ rows: [줄('claude-aaa', 'aaa@example.com', 10), 줄('claude-bbb', 'bbb@example.com', 20)], 폴더들: ['claude-aaa', 'claude-bbb'] });
const 소진창 = () => ({ utilization: 100, resets_at: new Date(Date.now() + 86400000).toISOString() });

test('첫 계정이 도구 호출 없이 한도면 둘째 계정이 같은 지시문으로 성공한다 · API 키는 넘기지 않는다', t => {
  const 판값 = 판(t, 두계정());
  // 기본 로그인은 보드에 없는 email → 사용률 모름(50)이라 aaa(10) → bbb(20) → 기본 순서
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'limit', 'claude-bbb': 'ok' } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), '답:claude-bbb');
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa', 'claude-bbb']);
  assert.equal(r.부름[1].지시문, '원래 지시: 일을 해라');
  assert.ok(r.부름.every(c => c.키.length === 0), 'ANTHROPIC 키가 자식에 남았다');
  assert.ok(r.부름[0].args.includes('stream-json') && r.부름[0].args.includes('auto') && r.부름[0].args.includes('claude-haiku-test'));
  assert.equal(r.부름[0].args[r.부름[0].args.indexOf('--input-format') + 1], 'stream-json');
  // 지시문 앞에 initialize → get_usage 제어 요청이 계정마다 먼저 가고, auth status는 처음 한 번과 지시문 직전에 한 번 더 본다.
  assert.deepEqual(r.제어부름.filter(c => c.누구 === 'claude-aaa').map(c => c.제어), ['initialize', 'get_usage']);
  assert.equal(r.인증부름.filter(c => c.누구 === 'claude-aaa').length, 2);
  assert.equal(r.인증부름.filter(c => c.누구 === 'default').length, 1);
  assert.match(r.stderr, /계정 차례: aaa\(보드 10%\) → bbb\(보드 20%\) → 기본\(base\)/);
  assert.match(r.stderr, /1\/3번째 시도 · 계정 aaa/);
  assert.match(r.stderr, /2\/3번째 시도 · 계정 bbb/);
  assert.ok(!/@example\.com/.test(r.stderr), 'stderr에 전체 이메일이 나왔다');
});

test('도구 호출 뒤 한도면 다음 계정 지시문 앞에 이어하기 머리말과 앞 글이 붙는다', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'tool-limit', 'claude-bbb': 'ok' } });
  assert.equal(r.code, 0, r.stderr);
  const 둘째 = r.부름[1].지시문;
  assert.ok(둘째.startsWith('앞 워커가 계정 한도로 중간에 멈췄다.'));
  assert.match(둘째, /git status/);
  assert.match(둘째, /파일을 고치는 중이다/);
  assert.ok(둘째.endsWith('원래 지시: 일을 해라'));
});

test('모든 계정이 한도나 로그인 문제면 종료 3', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'limit', 'claude-bbb': 'login', default: 'limit' } });
  assert.equal(r.code, 3);
  assert.equal(r.부름.length, 3);
  assert.equal(r.stdout.trim(), '');
  assert.match(r.stderr, /모든 계정이 한도 · 종량제 · 인증 문제로 막혔다/);
});

test('한도 아닌 오류면 다음 계정으로 넘어가지 않고 자식 코드로 끝난다', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'error', 'claude-bbb': 'ok' } });
  assert.equal(r.code, 5);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa']);
});

test('GA1 · OAuth 토큰 · Bedrock · 외부 주소 환경변수는 auth status와 실행 자식 모두에 넘어가지 않는다', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'limit', 'claude-bbb': 'ok' },
    환경: { CLAUDE_CODE_OAUTH_TOKEN: 'oauth-should-not-pass', CLAUDE_CODE_USE_BEDROCK: '1', ANTHROPIC_BASE_URL: 'https://example.invalid', ANTHROPIC_MODEL: 'x', CLAUDECODE: '1', claude_code_use_vertex: '1' } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.부름.length, 2);
  assert.ok(r.인증부름.length >= 3);
  for (const c of [...r.부름, ...r.인증부름]) assert.deepEqual(c.키, [], `${c.누구}에 ${c.키.join(',')}이 남았다`);
});

test('GA1 · apiProvider가 firstParty가 아니거나 구독 로그인이 아닌 계정은 건너뛴다', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: { 'claude-bbb': 'limit', default: 'ok' },
    인증: { 'claude-aaa': { apiProvider: 'bedrock' }, default: { authMethod: 'console' } } });
  assert.equal(r.code, 3, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(r.stderr, /계정 aaa 건너뜀 · Anthropic 직접 연결이 아님\(apiProvider bedrock\)/);
  assert.match(r.stderr, /계정 기본\(base\) 건너뜀 · 구독 로그인이 아님/);
});

test('GA1 · 같은 email · 같은 조직의 후보는 처음 것만 돈다', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'limit', 'claude-bbb': 'ok', default: 'limit' },
    인증: { 'claude-bbb': { email: 'aaa@example.com', orgId: 'org-claude-aaa', orgName: 'claude-aaa org' } } });
  assert.equal(r.code, 3, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa', 'default']);
  // bbb 폴더는 aaa로 다시 로그인돼 있어 이름도 지금 email의 별칭(aaa)으로 보인다(r2 GA1).
  assert.match(r.stderr, /같은 계정 중복 제외: aaa/);

  // orgId 없이 조직 이름만 같아도 같은 계정이다.
  const 이름 = 돌리기(판값, { 계획: { 'claude-aaa': 'limit', 'claude-bbb': 'ok', default: 'limit' },
    인증: { 'claude-aaa': { orgId: null, orgName: 'Team X' }, 'claude-bbb': { email: 'aaa@example.com', orgId: null, orgName: 'team x' } } });
  assert.deepEqual(이름.부름.map(c => c.누구), ['claude-aaa', 'default']);
  assert.match(이름.stderr, /같은 계정 중복 제외: aaa/);
});

test('r3 GA1 · 조직 정보가 없는 같은 email 두 후보는 중복으로 빼지 않고 둘 다 시도한다', t => {
  const 판값 = 판(t, 두계정());
  const 조직없음 = { orgId: null, orgName: null };
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'limit', 'claude-bbb': 'ok' },
    인증: { 'claude-aaa': 조직없음, 'claude-bbb': { email: 'aaa@example.com', ...조직없음 } },
    초기: { 'claude-aaa': { account: { organization: null } }, 'claude-bbb': { account: { organization: null } } } });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!/중복 제외/.test(r.stderr), r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa', 'claude-bbb']);
});

test('보드에 주간 100%로 적힌 후보도 빼지 않고 뒤 묶음에서 실시간 점검을 거쳐 돈다', t => {
  const 판값 = 판(t, { rows: [줄('claude-aaa', 'aaa@example.com', 100), 줄('claude-bbb', 'bbb@example.com', 40)], 폴더들: ['claude-aaa', 'claude-bbb'] });
  const r = 돌리기(판값, { 계획: { 'claude-bbb': 'limit', default: 'limit', 'claude-aaa': 'ok' } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb', 'default', 'claude-aaa']);
  assert.equal(r.stdout.trim(), '답:claude-aaa');
  assert.ok(!/소진 계정 제외/.test(r.stderr), r.stderr);
  assert.match(r.stderr, /계정 차례: bbb\(보드 40%\) → 기본\(base\) → aaa\(보드 100%\)/);
});

test('보드가 모두 100%여도 실시간이 여유면 돈다 · --100포함도 같다', t => {
  // 기본 로그인의 email(base)은 폴더가 없는 보드 줄에서 100%를 받는다.
  const 판값 = 판(t, { rows: [줄('claude-aaa', 'aaa@example.com', 100), 줄('claude-bbb', 'bbb@example.com', 100), 줄('claude-zzz', 'base@example.com', 100)], 폴더들: ['claude-aaa', 'claude-bbb'] });
  const r = 돌리기(판값, { 계획: { default: 'limit' } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['default', 'claude-aaa']);
  assert.match(r.stderr, /계정 차례: 기본\(base\)\(보드 100%\) → aaa\(보드 100%\) → bbb\(보드 100%\)/);
  const 포함 = 돌리기(판값, { 계획: { default: 'limit' }, 인자: ['--100포함'] });
  assert.equal(포함.code, 0, 포함.stderr);
  assert.deepEqual(포함.부름.map(c => c.누구), ['default', 'claude-aaa']);
});

test('r3 GA1 · 보드에 주간 40% · 5시간 100%가 남은 유일한 후보도 실시간이 여유면 돌아 종료 0', t => {
  // 기본 로그인과 claude-aaa 폴더가 같은 email · 같은 조직이라 후보는 기본 하나뿐이다.
  const 세션줄 = { ...줄('claude-aaa', 'aaa@example.com', 40), live: { weekly: { usedPercent: 40, resetsAt: 내일 }, session: { usedPercent: 100, resetsAt: Date.now() + 3600000 } } };
  const 판값 = 판(t, { rows: [세션줄], 폴더들: ['claude-aaa'] });
  const r = 돌리기(판값, { 계획: { default: 'ok' }, email: 'aaa@example.com', 인증: { default: { orgId: 'org-claude-aaa', orgName: 'claude-aaa org' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['default']);
  assert.match(r.stderr, /같은 계정 중복 제외: aaa/);
  assert.match(r.stderr, /계정 차례: 기본\(aaa\)\(보드 40%, 5시간 100%\)\n/);
});

test('보드는 여유인데 실시간이 모두 소진이면 지시문 0건에 종료 3', t => {
  const 판값 = 판(t, 두계정());
  const 소진 = { seven_day: 소진창() };
  const r = 돌리기(판값, { 계획: {}, 사용량: { 'claude-aaa': 소진, 'claude-bbb': 소진, default: 소진 } });
  assert.equal(r.code, 3, r.stderr);
  assert.equal(r.부름.length, 0);
  assert.equal(r.제어부름.filter(c => c.제어 === 'get_usage').length, 3);
  assert.match(r.stderr, /모든 계정이 한도 · 종량제 · 인증 문제로 막혔다/);
});

test('GA3 · -- 뒤의 막은 플래그는 claude를 한 번도 부르지 않고 거부한다(종료 2)', t => {
  const 판값 = 판(t, 두계정());
  for (const 넘길 of [['--permission-mode', 'bypassPermissions'], ['--permission-mode=bypassPermissions'], ['--input-format', 'stream-json'],
    ['--dangerously-skip-permissions'], ['--model', 'x'], ['-p'], ['--output-format=text'], ['--continue'], ['-c'], ['--fork-session'], ['--resume'],
    ['--session-id', '123e4567-e89b-12d3-a456-426614174000'], ['--session-id=123e4567-e89b-12d3-a456-426614174000'],
    ['--settings', 'foo.json'], ['--settings={"env":{"ANTHROPIC_API_KEY":"x"}}'], ['--setting-sources', 'user'], ['--setting-sources=project'], ['--mcp-config', 'm.json']]) {
    const r = 돌리기(판값, { 계획: {}, 인자: ['--', ...넘길] });
    assert.equal(r.code, 2, `${넘길.join(' ')}: ${r.stderr}`);
    // auth status · 제어 요청 · 실행을 모두 포함한 기록 전체가 0줄이어야 한다.
    assert.equal(r.모두.length, 0, `${넘길.join(' ')}: ${JSON.stringify(r.모두)}`);
    assert.equal(fs.existsSync(판값.log), false, 넘길.join(' '));
  }
});

test('GA4 · result 없이 errors 배열에만 한도 문구가 있어도 다음 계정으로 넘어간다', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'errors-limit', 'claude-bbb': 'ok' } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa', 'claude-bbb']);
});

test('GA5 · 서비스 일시 제한(not your usage limit)은 계정 한도가 아니라 돌지 않고 곧바로 실패한다', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'service-limit', 'claude-bbb': 'ok' } });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa']);
  assert.match(r.stderr, /한도 아닌 실패/);
  assert.match(r.stderr, /temporarily limiting requests/);
});

test('GA6 · --resume <id>는 그 세션 파일을 가진 계정 하나로만 돌고, 없는 세션은 실행 전에 거부한다', t => {
  const 판값 = 판(t, 두계정());
  const 세션폴더 = path.join(판값.subs, 'accounts', 'claude-bbb', 'projects', 'C--work-repo');
  fs.mkdirSync(세션폴더, { recursive: true });
  fs.writeFileSync(path.join(세션폴더, 'sess-123.jsonl'), '{}\n');
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'ok', 'claude-bbb': 'ok' }, 인자: ['--', '--resume', 'sess-123'] });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb']);
  assert.ok(r.부름[0].args.includes('sess-123'));

  const 한도 = 돌리기(판값, { 계획: { 'claude-bbb': 'limit' }, 인자: ['--', '-r=sess-123'] });
  assert.equal(한도.code, 3, 한도.stderr);
  assert.deepEqual(한도.부름.map(c => c.누구), ['claude-bbb']);

  const 없음 = 돌리기(판값, { 계획: {}, 인자: ['--', '--resume', 'sess-없는것'] });
  assert.equal(없음.code, 2, 없음.stderr);
  assert.equal(없음.부름.length, 0);
});

test('GA6 · 세션을 가진 계정이 보드 100%여도 실시간이 여유면 돌고, 실시간 소진이면 지시문 없이 종료 3', t => {
  const 판값 = 판(t, { rows: [줄('claude-aaa', 'aaa@example.com', 100), 줄('claude-bbb', 'bbb@example.com', 20)], 폴더들: ['claude-aaa', 'claude-bbb'] });
  const 세션폴더 = path.join(판값.subs, 'accounts', 'claude-aaa', 'projects', 'p');
  fs.mkdirSync(세션폴더, { recursive: true });
  fs.writeFileSync(path.join(세션폴더, 'sess-9.jsonl'), '{}\n');
  const r = 돌리기(판값, { 계획: {}, 인자: ['--', '--resume=sess-9'] });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa']);
  assert.deepEqual(r.제어부름.map(c => c.제어), ['initialize', 'get_usage']);

  const 소진 = 돌리기(판값, { 계획: {}, 인자: ['--', '--resume=sess-9'], 사용량: { 'claude-aaa': { seven_day: 소진창() } } });
  assert.equal(소진.code, 3, 소진.stderr);
  assert.equal(소진.부름.length, 0);
});

test('GA7 · Windows에서 claude.cmd(npm 설치 꼴)로 auth status와 실행이 실제로 통과한다', { skip: process.platform !== 'win32' && 'Windows 전용' }, t => {
  const 판값 = 판(t, 두계정());
  const cmd = path.join(path.dirname(판값.bin), 'claude.cmd');
  fs.writeFileSync(cmd, `@echo off\r\n"${process.execPath}" "${판값.bin}" %*\r\n`);
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'limit', 'claude-bbb': 'ok' }, bin: cmd });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), '답:claude-bbb');
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa', 'claude-bbb']);
  assert.ok(r.인증부름.length >= 3);
  assert.ok(r.부름[0].args.includes('--permission-mode') && r.부름[0].args.includes('claude-haiku-test'));
});

test('GA7 · SYNK_CLAUDE_BIN이 없으면 설치 자리의 claude.cmd를 찾아 cmd.exe로 띄운다', { skip: process.platform !== 'win32' && 'Windows 전용' }, t => {
  const { claude명령 } = require(워커);
  const 홈 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-home-'));
  t.after(() => fs.rmSync(홈, { recursive: true, force: true }));
  const 자리 = path.join(홈, '.local', 'bin');
  fs.mkdirSync(자리, { recursive: true });
  fs.writeFileSync(path.join(자리, 'claude.cmd'), '@echo off\r\n');
  const r = claude명령(['auth', 'status'], { PATH: '', ComSpec: 'C:\\Windows\\System32\\cmd.exe' }, { platform: 'win32', home: 홈 });
  assert.equal(r.command, 'C:\\Windows\\System32\\cmd.exe');
  assert.equal(r.verbatim, true);
  assert.ok(r.argv.join(' ').includes(path.join(자리, 'claude.cmd')));
  const js = claude명령(['x'], { SYNK_CLAUDE_BIN: 'C:\\fake\\claude.js' });
  assert.deepEqual(js, { command: process.execPath, argv: ['C:\\fake\\claude.js', 'x'], verbatim: false });
});

test('r2 GA1 · 보드에 A(100%)로 적힌 폴더를 B(10%)로 다시 로그인했으면 B의 사용률로 돈다', t => {
  // claude-aaa 폴더 줄은 aaa 100%, B(bbb)의 줄은 지금 없는 옛 폴더에 10%로 남아 있다.
  const 판값 = 판(t, { rows: [줄('claude-aaa', 'aaa@example.com', 100), 줄('claude-old', 'bbb@example.com', 10)], 폴더들: ['claude-aaa'] });
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'ok', default: 'limit' }, 인증: { 'claude-aaa': { email: 'bbb@example.com' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa']);
  assert.match(r.stderr, /계정 차례: bbb\(보드 10%\) → 기본\(base\)/);
  assert.ok(!/@example\.com/.test(r.stderr));

  // B의 줄이 보드에 없으면 옛 A 사용률을 쓰지 않고 미확인(사용률 표시 없음)으로 둔다.
  const 판2 = 판(t, { rows: [줄('claude-aaa', 'aaa@example.com', 100)], 폴더들: ['claude-aaa'] });
  const r2 = 돌리기(판2, { 계획: { 'claude-aaa': 'ok', default: 'limit' }, 인증: { 'claude-aaa': { email: 'bbb@example.com' } } });
  assert.equal(r2.code, 0, r2.stderr);
  assert.match(r2.stderr, /계정 차례: 기본\(base\) → bbb\n/);
});

test('r2 GA2 · 같은 email이라도 조직(orgId)이 다른 개인 구독(소진)과 Team은 중복으로 빼지 않는다', t => {
  // 기본 로그인이 개인 구독(org-p)이고 실제 주간 한도가 소진, Team 폴더는 같은 email · org-team · 20%.
  const 판값 = 판(t, { rows: [줄('claude-team', 'same@example.com', 20)], 폴더들: ['claude-team'] });
  const r = 돌리기(판값, { 계획: { 'claude-team': 'ok', default: 'ok' }, email: 'same@example.com',
    인증: { default: { orgId: 'org-p' }, 'claude-team': { email: 'same@example.com', orgId: 'org-team' } }, 사용량: { default: { seven_day: 소진창() } } });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!/중복 제외/.test(r.stderr), r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-team']);
  assert.equal(r.stdout.trim(), '답:claude-team');

  // 같은 email · 같은 orgId면 여전히 중복이다.
  const 같음 = 돌리기(판값, { 계획: { default: 'ok' }, email: 'same@example.com',
    인증: { default: { orgId: 'org-team' }, 'claude-team': { email: 'same@example.com', orgId: 'org-team' } } });
  assert.match(같음.stderr, /같은 계정 중복 제외/);
});

test('r2 GA3 · 같은 세션 파일이 두 계정 폴더에 있으면 --resume은 임의로 고르지 않고 종료 2', t => {
  const 판값 = 판(t, 두계정());
  for (const f of ['claude-aaa', 'claude-bbb']) {
    const d = path.join(판값.subs, 'accounts', f, 'projects', 'p');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'dup-1.jsonl'), '{}\n');
  }
  const r = 돌리기(판값, { 계획: {}, 인자: ['--', '--resume', 'dup-1'] });
  assert.equal(r.code, 2, r.stderr);
  assert.equal(r.실행부름.length, 0);
  assert.match(r.stderr, /여러 계정 폴더에 있다\(aaa, bbb\)/);
  assert.match(r.stderr, /SYNK_CLAUDE_NO_ROTATE=1/);
});

test('r2 GA5 · 사용량 크레딧이 켜진 계정은 지시문 없이 건너뛰고, 꺼짐 미확인은 종량제가 아니라 확인실패다', t => {
  const 판값 = 판(t, { rows: [줄('claude-aaa', 'aaa@example.com', 40), 줄('claude-bbb', 'bbb@example.com', 45)], 폴더들: ['claude-aaa', 'claude-bbb'] });
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'ok', 'claude-bbb': 'ok' }, 사용량: { 'claude-aaa': { extra_usage: { is_enabled: true } } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.부름.filter(c => c.누구 === 'claude-aaa').length, 0, 'aaa가 지시문을 받았다');
  assert.deepEqual(r.제어부름.filter(c => c.누구 === 'claude-aaa').map(c => c.제어), ['initialize', 'get_usage']);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(r.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 종량제/);

  // 꺼짐이 확인되지 않으면(extra_usage 없음) 지시문은 보내지 않지만 종량제가 아니라 확인실패로 센다.
  const 모름 = 돌리기(판값, { 계획: { 'claude-aaa': 'ok', 'claude-bbb': 'ok' }, 사용량: { 'claude-aaa': { extra_usage: null } } });
  assert.equal(모름.code, 0, 모름.stderr);
  assert.deepEqual(모름.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(모름.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 확인실패\(사용량 크레딧이 꺼졌는지 확인되지 않는다\)/);

  // spend.enabled도 종량제다.
  const 지출 = 돌리기(판값, { 계획: { 'claude-aaa': 'ok', 'claude-bbb': 'ok' }, 사용량: { 'claude-aaa': { spend: { enabled: true } } } });
  assert.deepEqual(지출.부름.map(c => c.누구), ['claude-bbb']);
});

test('r2 GA5 · get_usage에서 5시간 한도 100%(초기화 전)인 계정은 지시문 없이 건너뛴다 · 보드 live.session 100%는 순서만 민다', t => {
  const 판값 = 판(t, { rows: [줄('claude-aaa', 'aaa@example.com', 40), 줄('claude-bbb', 'bbb@example.com', 45)], 폴더들: ['claude-aaa', 'claude-bbb'] });
  const 다섯 = { five_hour: { utilization: 100, resets_at: new Date(Date.now() + 3600000).toISOString() } };
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'ok', 'claude-bbb': 'ok' }, 사용량: { 'claude-aaa': 다섯 } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.부름.filter(c => c.누구 === 'claude-aaa').length, 0);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(r.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 한도\(5시간 한도 100% 소진\)/);

  // 초기화가 지난 5시간 창은 소진이 아니다.
  const 지남 = 돌리기(판값, { 계획: { 'claude-aaa': 'ok' }, 사용량: { 'claude-aaa': { five_hour: { utilization: 100, resets_at: new Date(Date.now() - 1000).toISOString() } } } });
  assert.deepEqual(지남.부름.map(c => c.누구), ['claude-aaa']);

  // 보드의 live.session(5시간) 100%는 빼지 않고 뒤 묶음으로만 민다.
  const 세션줄 = { ...줄('claude-aaa', 'aaa@example.com', 40), live: { weekly: { usedPercent: 40, resetsAt: 내일 }, session: { usedPercent: 100, resetsAt: Date.now() + 3600000 } } };
  const 판2 = 판(t, { rows: [세션줄, 줄('claude-bbb', 'bbb@example.com', 45)], 폴더들: ['claude-aaa', 'claude-bbb'] });
  const r2 = 돌리기(판2, { 계획: { 'claude-bbb': 'ok' } });
  assert.equal(r2.code, 0, r2.stderr);
  assert.equal(r2.실행부름.filter(c => c.누구 === 'claude-aaa').length, 0);
  assert.match(r2.stderr, /계정 차례: bbb\(보드 45%\) → 기본\(base\) → aaa\(보드 40%, 5시간 100%\)/);
  const 뒤 = 돌리기(판2, { 계획: { 'claude-bbb': 'limit', default: 'limit', 'claude-aaa': 'ok' } });
  assert.equal(뒤.code, 0, 뒤.stderr);
  assert.deepEqual(뒤.부름.map(c => c.누구), ['claude-bbb', 'default', 'claude-aaa']);
});

test('r2 GA5 · 실행 중 rate_limit_event isUsingOverage면 곧바로 끊고 다음 계정으로 이어간다', t => {
  const 판값 = 판(t, 두계정());
  const 시작 = Date.now();
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'overage', 'claude-bbb': 'ok' } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), '답:claude-bbb');
  assert.ok(Date.now() - 시작 < 4500, '종량제 줄을 받고도 자식이 끝날 때까지 기다렸다');
  assert.match(r.stderr, /계정 aaa 실행 중단 · 종량제/);
  // 도구 호출이 있었으니 다음 계정은 이어하기로 받는다.
  assert.ok(r.부름[1].지시문.startsWith('앞 워커가 계정 한도로 중간에 멈췄다.'));
});

test('r4 GA4 (a) · 2.1.323 실측 · 프로젝트 설정 env.ANTHROPIC_API_KEY는 initialize에서 드러나 지시문 전에 막는다', t => {
  const 판값 = 판(t, 두계정());
  // auth status는 claude.ai 구독으로 보이고, initialize는 { tokenSource, apiKeySource, apiProvider }만 돌려준다(email · 구독 종류 없음).
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'init-apikey', 'claude-bbb': 'ok' } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.부름.filter(c => c.누구 === 'claude-aaa').length, 0);
  assert.deepEqual(r.제어부름.filter(c => c.누구 === 'claude-aaa').map(c => c.제어), ['initialize']);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(r.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 인증\(API 키로 돈다\(apiKeySource ANTHROPIC_API_KEY\)\)/);
});

test('r4 GA4 (b) · 2.1.323 실측 · apiKeyHelper는 auth status에서 드러나 실행 자식을 띄우기 전에 막는다', t => {
  const 판값 = 판(t, 두계정());
  const 도우미 = { __raw: JSON.stringify({ loggedIn: true, authMethod: 'api_key_helper', apiKeySource: 'apiKeyHelper', apiProvider: 'firstParty' }) };
  const r = 돌리기(판값, { 계획: {}, 인증: { 'claude-aaa': 도우미, 'claude-bbb': 도우미, default: 도우미 } });
  assert.equal(r.code, 3, r.stderr);
  const 모든부름 = r.모두.filter(c => !c.auth);
  assert.equal(모든부름.length, 0, JSON.stringify(모든부름));
  assert.equal(r.인증부름.length, 3);
  assert.match(r.stderr, /구독 로그인이 아님\(authMethod api_key_helper\)/);
});

test('방어막 · 지시문 뒤 system/init에 예기치 않은 apiKeySource가 오면 즉시 끊는다', t => {
  const 판값 = 판(t, 두계정());
  const 시작 = Date.now();
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'apikey', 'claude-bbb': 'ok' } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), '답:claude-bbb');
  assert.ok(Date.now() - 시작 < 2800);
  assert.match(r.stderr, /계정 aaa 실행 중단 · 인증\(API 키로 돈다\(apiKeySource apiKeyHelper\)\)/);
});

test('r4 GA1 · orgId 없이 orgName만 바뀌어도 재확인에서 인증으로 건너뛴다', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: {}, 인증: { 'claude-aaa': [{ orgId: null, orgName: '개인' }, { orgId: null, orgName: 'Team X' }] } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.부름.filter(c => c.누구 === 'claude-aaa').length, 0);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(r.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 인증\(다시 본 auth status의 조직\(orgName\)이 처음과 다르다\)/);
});

test('r4 GA2 · 재인증을 기다리는 동안 온 종량제 이벤트와 자식 종료를 처리하고 지시문을 보내지 않는다', t => {
  const 판값 = 판(t, 두계정());
  const 종량제 = 돌리기(판값, { 계획: { 'claude-aaa': 'reauth-overage' }, 인증: { 'claude-aaa': [{}, { __지연: 300 }] } });
  assert.equal(종량제.code, 0, 종량제.stderr);
  assert.equal(종량제.부름.filter(c => c.누구 === 'claude-aaa').length, 0);
  assert.equal(종량제.인증부름.filter(c => c.누구 === 'claude-aaa').length, 2);
  assert.deepEqual(종량제.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(종량제.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 종량제/);

  // 자식이 먼저 꺼지면 재인증을 끝까지 기다리지 않고 확인실패로 넘어간다.
  const 시작 = Date.now();
  const 꺼짐 = 돌리기(판값, { 계획: { 'claude-aaa': 'reauth-exit' }, 인증: { 'claude-aaa': [{}, { __지연: 15000 }] } });
  assert.equal(꺼짐.code, 0, 꺼짐.stderr);
  assert.ok(Date.now() - 시작 < 12000, '자식이 꺼졌는데 재인증을 끝까지 기다렸다');
  assert.deepEqual(꺼짐.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(꺼짐.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 확인실패\(지시문을 보내기 전에 자식이 끝났다\)/);
});

test('r5 GA1 · 재인증을 기다리는 동안 온 system/init의 API 키 · 권한 모드도 지시문 전에 막는다', t => {
  const 판값 = 판(t, 두계정());
  for (const [할일, 까닭] of [['reauth-apikey', /계정 aaa 건너뜀 · 지시문을 보내기 전 인증\(API 키로 돈다\(apiKeySource apiKeyHelper\)\)/],
    ['reauth-perm', /계정 aaa 건너뜀 · 지시문을 보내기 전 권한\(권한 모드가 auto가 아니다\(default\)\)/]]) {
    const r = 돌리기(판값, { 계획: { 'claude-aaa': 할일 }, 인증: { 'claude-aaa': [{}, { __지연: 300 }] } });
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.부름.filter(c => c.누구 === 'claude-aaa').length, 0);
    assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb']);
    assert.match(r.stderr, 까닭);
  }
});

test('r5 GA2 · 같은 email · 같은 orgId면 조직 표시 이름만 바뀌어도 그대로 돈다', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: {}, 인증: { 'claude-aaa': [{ orgId: 'org-1', orgName: 'Old Team' }, { orgId: 'org-1', orgName: 'New Team' }] } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa']);
});

test('r5 GA4 · 처음에 있던 orgId나 orgName이 재확인에서 사라지면 확인실패라 한도와 섞여도 종료 1', t => {
  const 판값 = 판(t, 두계정());
  for (const 응답들 of [[{}, { orgId: null }], [{ orgId: null }, { orgId: null, orgName: null }]]) {
    const r = 돌리기(판값, { 계획: { 'claude-bbb': 'limit', default: 'limit' }, 인증: { 'claude-aaa': 응답들 } });
    assert.equal(r.code, 1, r.stderr);
    assert.equal(r.부름.filter(c => c.누구 === 'claude-aaa').length, 0);
    assert.match(r.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 확인실패\(다시 본 auth status와 처음 중 한쪽에 조직 정보가 빠져/);
  }
});

test('r5 GA3 · 재인증 출력이 1MB를 넘으면 확인실패로 끊고 다음 계정으로 넘어간다', t => {
  const 판값 = 판(t, 두계정());
  const 큰답 = [{}, { __크기: 3 * 1024 * 1024 }];
  const r = 돌리기(판값, { 계획: {}, 인증: { 'claude-aaa': 큰답 } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(r.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 확인실패\(다시 본 auth status 출력이 1MB를 넘는다\)/);

  const 모두 = 돌리기(판값, { 계획: {}, 인증: { 'claude-aaa': 큰답, 'claude-bbb': 큰답, default: 큰답 } });
  assert.equal(모두.code, 1, 모두.stderr);
  assert.equal(모두.부름.length, 0);
});

test('r4 GA3 · auth status에 loggedIn이 없으면 로그아웃이 아니라 확인실패라 종료 1', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'limit', default: 'limit' }, 인증: { 'claude-bbb': { __raw: '{}' } } });
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /auth status 응답에 loggedIn이 없다/);
});

test('initialize가 구독 종류나 email을 밝히지 않으면 지시문 없이 확인실패, email · 조직 이름이 처음과 다르면 인증', t => {
  const 판값 = 판(t, 두계정());
  const 종류없음 = 돌리기(판값, { 계획: {}, 초기: { 'claude-aaa': { account: { subscriptionType: null } } } });
  assert.equal(종류없음.code, 0, 종류없음.stderr);
  assert.deepEqual(종류없음.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(종류없음.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 확인실패\(initialize가 구독 종류를 밝히지 않았다\)/);

  const 빈종류 = 돌리기(판값, { 계획: {}, 초기: { 'claude-aaa': { account: { subscriptionType: '  ' } } } });
  assert.deepEqual(빈종류.부름.map(c => c.누구), ['claude-bbb']);

  const email없음 = 돌리기(판값, { 계획: {}, 초기: { 'claude-aaa': { account: { email: null } } } });
  assert.deepEqual(email없음.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(email없음.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 확인실패\(initialize가 email을 밝히지 않았다\)/);

  const 다른email = 돌리기(판값, { 계획: {}, 초기: { 'claude-aaa': { account: { email: 'zzz@example.com' } } } });
  assert.deepEqual(다른email.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(다른email.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 인증\(실행 계정의 email이 auth status와 다르다\)/);

  const 다른조직 = 돌리기(판값, { 계획: {}, 초기: { 'claude-aaa': { account: { organization: 'Other Team' } } } });
  assert.deepEqual(다른조직.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(다른조직.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 인증\(실행 계정의 조직이 auth status와 다르다\)/);
});

test('권한 모드가 auto가 아니면 initialize에서 지시문 전에 막고, system/init에서는 곧바로 끊는다', t => {
  const 판값 = 판(t, 두계정());
  const 전 = 돌리기(판값, { 계획: {}, 초기: { 'claude-aaa': { top: { current_permission_mode: 'default' } } } });
  assert.equal(전.code, 0, 전.stderr);
  assert.deepEqual(전.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(전.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 권한\(권한 모드가 auto가 아니다\(default\)\)/);

  // initialize에 current_permission_mode가 없으면 system/init의 permissionMode가 마지막 안전망이다.
  const 시작 = Date.now();
  const 뒤 = 돌리기(판값, { 계획: { 'claude-aaa': 'init-perm-default' }, 초기: { 'claude-aaa': { top: { current_permission_mode: null } } } });
  assert.equal(뒤.code, 0, 뒤.stderr);
  assert.equal(뒤.stdout.trim(), '답:claude-bbb');
  assert.ok(Date.now() - 시작 < 2800, '권한 모드를 보고도 자식이 끝날 때까지 기다렸다');
  assert.match(뒤.stderr, /계정 aaa 실행 중단 · 권한\(권한 모드가 auto가 아니다\(default\)\)/);
});

test('지시문 직전에 다시 본 auth status에서 로그인이 풀렸거나 email · 조직이 바뀌면 지시문 0건', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: {},
    인증: { 'claude-aaa': [{}, { loggedIn: false }], 'claude-bbb': [{}, { email: 'zzz@example.com' }], default: [{}, { orgId: 'org-other' }] } });
  assert.equal(r.code, 3, r.stderr);
  assert.equal(r.부름.length, 0);
  assert.equal(r.제어부름.filter(c => c.제어 === 'get_usage').length, 3);
  for (const 누구 of ['claude-aaa', 'claude-bbb', 'default']) assert.equal(r.인증부름.filter(c => c.누구 === 누구).length, 2, 누구);
  assert.match(r.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 인증\(다시 본 auth status: 로그인 안 됨\)/);
  assert.match(r.stderr, /계정 bbb 건너뜀 · 지시문을 보내기 전 인증\(다시 본 auth status의 email이 처음과 다르다\)/);
  assert.match(r.stderr, /계정 기본\(base\) 건너뜀 · 지시문을 보내기 전 인증\(다시 본 auth status의 조직\(orgId\)이 처음과 다르다\)/);

  // 다시 본 auth status를 읽지 못하면 확인실패라 종료 1이다.
  const 못읽음 = 돌리기(판값, { 계획: {}, 인증: { 'claude-aaa': [{}, { __raw: 'not json' }], 'claude-bbb': [{}, { loggedIn: false }], default: [{}, { loggedIn: false }] } });
  assert.equal(못읽음.code, 1, 못읽음.stderr);
  assert.equal(못읽음.부름.length, 0);
  assert.match(못읽음.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 확인실패\(다시 본 auth status 출력을 읽지 못했다\)/);
});

test('auth status(처음 · 다시)와 실행 자식이 모두 --작업폴더를 cwd로 받는다', t => {
  const 판값 = 판(t, 두계정());
  const 작업 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-cwd-'));
  t.after(() => fs.rmSync(작업, { recursive: true, force: true }));
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'limit', 'claude-bbb': 'ok' }, 인자: ['--작업폴더', 작업] });
  assert.equal(r.code, 0, r.stderr);
  const 같은자리 = p => fs.realpathSync.native(p).toLowerCase();
  assert.ok(r.인증부름.length >= 5, JSON.stringify(r.인증부름));
  assert.ok(r.부름.length === 2);
  for (const c of r.모두) assert.equal(같은자리(c.cwd), 같은자리(작업), JSON.stringify(c));
});

test('종료 코드 · 모두 확인실패면 1, 한도와 확인실패가 섞여도 1, 모두 한도 · 종량제 · 인증이면 3', t => {
  const 판값 = 판(t, 두계정());
  const 모름 = { extra_usage: null };
  const 모두모름 = 돌리기(판값, { 계획: {}, 사용량: { 'claude-aaa': 모름, 'claude-bbb': 모름, default: 모름 } });
  assert.equal(모두모름.code, 1, 모두모름.stderr);
  assert.equal(모두모름.부름.length, 0);
  assert.match(모두모름.stderr, /계정 3개는 구독 상태를 확인하지 못했다/);
  assert.match(모두모름.stderr, /확인하지 못한 계정이 있어 모든 계정이 한도라고 말할 수 없다/);
  assert.ok(!/모든 계정이 한도 · 종량제 · 인증 문제로 막혔다/.test(모두모름.stderr));

  const 섞임 = 돌리기(판값, { 계획: { default: 'limit' }, 사용량: { 'claude-aaa': { seven_day: 소진창() }, 'claude-bbb': 모름 } });
  assert.equal(섞임.code, 1, 섞임.stderr);
  assert.match(섞임.stderr, /계정 1개는 구독 상태를 확인하지 못했다\(bbb 확인실패\)/);

  const 권한 = 돌리기(판값, { 계획: { default: 'limit', 'claude-bbb': 'limit' }, 초기: { 'claude-aaa': { top: { current_permission_mode: 'plan' } } } });
  assert.equal(권한.code, 1, 권한.stderr);
  assert.match(권한.stderr, /aaa 권한/);

  const 막힘 = 돌리기(판값, { 계획: { 'claude-bbb': 'login' }, 사용량: { 'claude-aaa': { seven_day: 소진창() }, default: { extra_usage: { is_enabled: true } } } });
  assert.equal(막힘.code, 3, 막힘.stderr);

  // 처음 auth status를 읽지 못한 후보도 확인실패로 센다.
  const 처음못읽음 = 돌리기(판값, { 계획: { 'claude-bbb': 'limit', default: 'limit' }, 인증: { 'claude-aaa': { __raw: '' } } });
  assert.equal(처음못읽음.code, 1, 처음못읽음.stderr);
  assert.match(처음못읽음.stderr, /aaa 확인실패/);
});

test('--100포함이어도 종량제가 켜진 계정에는 지시문이 가지 않고, 한도만 넘긴다', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: {}, 인자: ['--100포함'],
    사용량: { 'claude-aaa': { extra_usage: { is_enabled: true }, seven_day: 소진창() }, 'claude-bbb': { seven_day: 소진창() } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.부름.filter(c => c.누구 === 'claude-aaa').length, 0);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(r.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 종량제/);

  const 종량제 = { extra_usage: { is_enabled: true } };
  const 끝 = 돌리기(판값, { 계획: {}, 인자: ['--100포함'], 사용량: { 'claude-aaa': 종량제, 'claude-bbb': { spend: { enabled: true } }, default: 종량제 } });
  assert.equal(끝.code, 3, 끝.stderr);
  assert.equal(끝.부름.length, 0);
});

test('r2 · 사용량점검은 종량제 · 미확인 · 한도 · --100포함을 가른다', () => {
  const { 사용량점검 } = require(워커);
  const 응 = rl => ({ response: { subtype: 'success', response: { rate_limits_available: true, rate_limits: rl } } });
  const 꺼짐 = { extra_usage: { is_enabled: false } };
  assert.equal(사용량점검(응(꺼짐)), null);
  assert.equal(사용량점검(응({ ...꺼짐, seven_day: { utilization: 100, resets_at: '2999-01-01T00:00:00Z' } })).종류, '한도');
  assert.equal(사용량점검(응({ ...꺼짐, seven_day: { utilization: 100, resets_at: '2999-01-01T00:00:00Z' } }), { 소진포함: true }), null);
  assert.equal(사용량점검(응({ ...꺼짐, five_hour: { utilization: 100, resets_at: null } })).종류, '한도');
  assert.equal(사용량점검(응({ extra_usage: { is_enabled: true } }), { 소진포함: true }).종류, '종량제');
  assert.equal(사용량점검(응({ ...꺼짐, spend: { enabled: true } }), { 소진포함: true }).종류, '종량제');
  assert.equal(사용량점검(응({})).종류, '확인실패');
  assert.equal(사용량점검(응({ extra_usage: { is_enabled: null } }), { 소진포함: true }).종류, '확인실패');
  assert.equal(사용량점검({ response: { subtype: 'success', response: { rate_limits_available: false } } }).종류, '확인실패');
});

test('중복열쇠 · 끝코드는 조직을 알 때만 빼고, 확인하지 못한 계정이 있으면 3을 내지 않는다', () => {
  const { 중복열쇠, 끝코드 } = require(워커);
  assert.equal(중복열쇠({ email: 'A@x.com', orgId: 'U1', orgName: 'n' }), 'a@x.com|id:u1');
  assert.equal(중복열쇠({ email: 'a@x.com', orgId: null, orgName: 'Team' }), 'a@x.com|name:team');
  assert.equal(중복열쇠({ email: 'a@x.com', orgId: null, orgName: null }), null);
  assert.equal(중복열쇠({ email: null, orgId: 'U1', orgName: null }), null);
  const 쓰기 = process.stderr.write;
  process.stderr.write = () => true;
  try {
    assert.equal(끝코드([{ 이름: 'a', 종류: '한도' }, { 이름: 'b', 종류: '종량제' }, { 이름: 'c', 종류: '인증' }, { 이름: 'd', 종류: '로그인' }]), 3);
    assert.equal(끝코드([]), 3);
    assert.equal(끝코드([{ 이름: 'a', 종류: '한도' }, { 이름: 'b', 종류: '확인실패' }]), 1);
    assert.equal(끝코드([{ 이름: 'a', 종류: '권한' }]), 1);
  } finally { process.stderr.write = 쓰기; }
});
