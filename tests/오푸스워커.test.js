'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { 자식끄기 } = require('./lib/자식끄기.js');
const { loadWatch } = require('./_부하판정.cjs');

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
if (process.env.USERPROFILE !== path.dirname(LOG) || process.env.HOME !== path.dirname(LOG)) {
  throw new Error('모의 계정은 시험용 홈 폴더에서만 실행해야 한다');
}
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
    쓰기({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { rate_limits_available: !사용량덮기[누구]?.__한도없음, rate_limits: { ...기본, ...(사용량덮기[누구] || {}) } } } });
    // 재인증(auth status)이 실제로 뜬 뒤(로그 2회째 기록) 아직 기다리는 동안 벌어지는 일 — 고정 50ms 대기는 느린 CI에서 2회째 auth status 부팅보다 먼저 터질 수 있다.
    const 재인증시작뒤 = fn => {
      const 마감 = Date.now() + 3000;
      const 보기 = () => {
        let 수 = 0;
        try {
          if (fs.existsSync(LOG)) {
            for (const l of fs.readFileSync(LOG, 'utf8').split('\\n')) {
              if (!l) continue;
              try { const c = JSON.parse(l); if (c.auth && c.누구 === 누구) 수++; } catch {}
            }
          }
        } catch {}
        if (수 >= 2 || Date.now() >= 마감) return fn();
        setTimeout(보기, 10);
      };
      setTimeout(보기, 10);
    };
    if (할일 === 'reauth-overage') 재인증시작뒤(() => 쓰기({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning', isUsingOverage: true } }));
    if (할일 === 'reauth-apikey') 재인증시작뒤(() => 줄({ type: 'system', subtype: 'init', apiKeySource: 'apiKeyHelper', permissionMode: 'auto' }));
    if (할일 === 'reauth-perm') 재인증시작뒤(() => 줄({ type: 'system', subtype: 'init', apiKeySource: 'none', permissionMode: 'default' }));
    if (할일 === 'reauth-exit') 재인증시작뒤(() => process.exit(0));
    return;
  }
  if (m.type === 'user') { 받음 = true; 실행(m.message.content); }
}
function 실행(지시문) {
  기록({ 지시문, pid: process.pid, 시각: Date.now() });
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
  // 기본 계정도 임시 폴더에서 찾도록 한다. 실제 홈에 로그인 기록이 있으면 모의 계정이 바뀐다.
  return { subs, bin, log, 홈환경: { USERPROFILE: 뿌리, HOME: 뿌리 } };
}

const 내일 = Date.now() + 86400000;
const 줄 = (folder, email, 사용률) => ({ service: 'claude', source: 'auto', folder, email, state: 'ok', live: { weekly: { usedPercent: 사용률, resetsAt: 내일 } } });

// 고정 계정 파일 — 시험 중에는 구독 폴더 안에 둔다. 기존 시험은 실행마다 비워 고정 없이 보드 순서만 본다(고정유지: true면 남긴다).
const 고정파일 = 판값 => path.join(판값.subs, 'opus-worker-active.sqlite');

function 돌리기(판값, { 계획, email = 'base@example.com', 지시문 = '원래 지시: 일을 해라', 인자 = [], 환경 = {}, 인증 = {}, 초기 = {}, 사용량 = {}, bin = 판값.bin, 고정유지 = false }) {
  const 바탕 = { ...process.env, ...판값.홈환경 };
  for (const k of ['CLAUDE_CONFIG_DIR', 'SYNK_CLAUDE_NO_ROTATE', 'SYNK_OPUS_WORKER_STATE', 'SYNK_OPUS_LOCAL', 'SYNK_OPUS_REMOTE']) delete 바탕[k];
  const env = { ...바탕, SYNK_CLAUDE_BIN: bin, SYNK_CLAUDE_SUBS_DIR: 판값.subs, FAKE_CLAUDE_PLAN: JSON.stringify(계획),
    FAKE_CLAUDE_AUTH: JSON.stringify(인증), FAKE_CLAUDE_INIT: JSON.stringify(초기), FAKE_CLAUDE_USAGE: JSON.stringify(사용량), FAKE_CLAUDE_LOG: 판값.log, FAKE_CLAUDE_EMAIL: email,
    ANTHROPIC_API_KEY: 'sk-ant-should-not-pass', ANTHROPIC_AUTH_TOKEN: 'tok', ...환경 };
  if (!고정유지) fs.rmSync(고정파일(판값), { force: true });
  fs.rmSync(판값.log, { force: true });
  const r = spawnSync(process.execPath, [워커, '--model', 'claude-haiku-test', ...인자], { input: 지시문, env, encoding: 'utf8' });
  const 모두 = fs.existsSync(판값.log) ? fs.readFileSync(판값.log, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, 모두, 부름: 모두.filter(c => !c.auth && c.지시문 != null), 인증부름: 모두.filter(c => c.auth),
    제어부름: 모두.filter(c => c.제어), 실행부름: 모두.filter(c => !c.auth && !c.제어) };
}

const 두계정 = () => ({ rows: [줄('claude-aaa', 'aaa@example.com', 10), 줄('claude-bbb', 'bbb@example.com', 20)], 폴더들: ['claude-aaa', 'claude-bbb'] });
const 소진창 = () => ({ utilization: 100, resets_at: new Date(Date.now() + 86400000).toISOString() });

test('구독이 끝났다는 정보(billingType none)가 하루 안의 것이면 부르지 않고, 하루가 지났으면 0토큰 점검으로 가른다 — 다시 구독한 계정이 저절로 돌아온다(12-19 · 12-25)', t => {
  const 판값 = 판(t, 두계정());
  const aaa = path.join(판값.subs, 'accounts', 'claude-aaa');
  const 끝남적기 = 시간전 => fs.writeFileSync(path.join(aaa, '.claude.json'), JSON.stringify({ oauthAccount: { billingType: 'none', profileFetchedAt: Date.now() - 시간전 * 3600e3 } }));
  끝남적기(23);
  const 뺌 = 돌리기(판값, { 계획: {} });
  assert.equal(뺌.code, 0, 뺌.stderr);
  assert.match(뺌.stdout, /답:claude-bbb/);
  assert.ok(!뺌.모두.some(c => c.누구 === 'claude-aaa'), '끝난 계정의 로그인을 물었다');
  assert.match(뺌.stderr, /구독이 끝난 계정 제외: aaa\n/);
  // 하루가 지나 불러 봤는데 여전히 못 쓰면, CLI가 정보를 새로 적지 않아도 그때부터 하루는 다시 부르지 않는다
  끝남적기(25);
  const 못씀 = 돌리기(판값, { 계획: {}, 사용량: { 'claude-aaa': { extra_usage: { is_enabled: true } } } });
  assert.match(못씀.stderr, /계정 aaa 건너뜀/);
  assert.match(못씀.stdout, /답:claude-bbb/);
  const 쉼 = 돌리기(판값, { 계획: {} });
  assert.match(쉼.stderr, /구독이 끝난 계정 제외: aaa\n/);
  assert.ok(!쉼.모두.some(c => c.누구 === 'claude-aaa'), '방금 불러 본 끝난 계정을 또 불렀다');
  const 하루전 = Date.now() / 1000 - 25 * 3600;
  fs.utimesSync(path.join(aaa, '.synk-ended-check'), 하루전, 하루전);
  const 다시 = 돌리기(판값, { 계획: {} });
  assert.equal(다시.code, 0, 다시.stderr);
  assert.match(다시.stdout, /답:claude-aaa/);
  assert.doesNotMatch(다시.stderr, /구독이 끝난 계정 제외/);
  // --resume은 그 세션을 가진 계정을 찾아야 하므로 끝난 계정도 본다
  끝남적기(1);
  fs.mkdirSync(path.join(aaa, 'projects', 'p'), { recursive: true });
  fs.writeFileSync(path.join(aaa, 'projects', 'p', 'sess-ended.jsonl'), '{}\n');
  const 재개 = 돌리기(판값, { 계획: {}, 인자: ['--', '--resume', 'sess-ended'] });
  assert.equal(재개.code, 0, 재개.stderr);
  assert.match(재개.stdout, /답:claude-aaa/);
});

test('Claude를 기다리는 한도는 로그인 확인 · 제어 응답 · 갱신이 한 값을 쓰고, 붐비는 PC에서 켜지는 시간(90초를 넘긴 적이 있다)보다 넉넉하다(12-25)', () => {
  const { 제어대기ms, 인증대기ms } = require(워커);
  assert.equal(제어대기ms, 180_000);
  assert.equal(인증대기ms, 제어대기ms);
  assert.equal(require('../tools/lib/오푸스워커크레딧.js').제어대기ms, 제어대기ms);
});

test('Opus 워커는 계정 설정과 상관없이 xhigh로 돌고, 부른 쪽이 적은 수준과 다른 모델은 그대로 둔다(12-25)', t => {
  const 판값 = 판(t, 두계정());
  const 수준 = 인자 => {
    const r = 돌리기(판값, { 계획: {}, 인자 });
    assert.equal(r.code, 0, r.stderr);
    const a = r.부름[0].args;
    return a.flatMap((x, i) => (x === '--effort' ? [a[i + 1]] : []));
  };
  assert.deepEqual(수준(['--model', 'claude-opus-5-6']), ['xhigh']);
  assert.deepEqual(수준(['--model', 'claude-opus-5-6', '--', '--effort', 'high']), ['high']);
  assert.deepEqual(수준([]), []);
  const { 워커노력 } = require('../tools/lib/오푸스워커크레딧.js');
  for (const m of ['opus', 'opus[1m]', 'claude-opus-5-6', 'claude-opus-5-6[1m]']) assert.deepEqual(워커노력(m), ['--effort', 'xhigh'], m);
  for (const m of ['claude-fable-5-2', 'claude-sonnet-5-6', 'm', undefined]) assert.deepEqual(워커노력(m), [], String(m));
  assert.deepEqual(워커노력('claude-opus-5-6', ['--effort=medium']), []);
});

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

// 시작과 다음 계정 인증이 느린 PC에서도 해당 자식이 차단 신호를 보내고 종료될 때까지만 잰다.
// 실제 spawn과 종료 처리는 그대로 두고, 신호를 보낸 모의 프로세스와 같은 PID의 exit를 확인한다.
function 종료기록환경(판값) {
  const 파일 = path.join(path.dirname(판값.log), 'observe-exit.cjs');
  fs.writeFileSync(파일, `
    const cp = require('node:child_process'), fs = require('node:fs');
    const spawn = cp.spawn;
    cp.spawn = (...args) => {
      const child = spawn(...args);
      if (args[1]?.[0] === process.env.SYNK_CLAUDE_BIN && args[1][1] === '-p') {
        child.once('exit', (code, signal) => {
          const entry = { 종료pid: child.pid, 시각: Date.now(), code, signal };
          fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify(entry) + '\\n');
        });
      }
      return child;
    };
  `);
  return 끼우기(파일);
}

function 즉시종료확인(r, 한도ms) {
  const 첫 = r.부름.find(c => c.누구 === 'claude-aaa');
  assert.ok(첫?.pid, '첫 모의 계정이 지시문을 받지 않았다');
  const 종료 = r.모두.find(c => c.종료pid === 첫.pid);
  assert.ok(종료, '첫 모의 계정의 실제 종료 기록이 없다');
  assert.ok(종료.signal || (Number.isInteger(종료.code) && 종료.code !== 0), '차단 대상이 정상 종료할 때까지 기다렸다');
  const 걸림 = 종료.시각 - 첫.시각;
  assert.ok(걸림 >= 0 && 걸림 < 한도ms, '차단까지 ' + 걸림 + 'ms, 기준 ' + 한도ms + 'ms 미만');
}

test('r2 GA5 · 실행 중 rate_limit_event isUsingOverage면 곧바로 끊고 다음 계정으로 이어간다', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'overage', 'claude-bbb': 'ok' }, 환경: 종료기록환경(판값) });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), '답:claude-bbb');
  즉시종료확인(r, 4500);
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
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'apikey', 'claude-bbb': 'ok' }, 환경: 종료기록환경(판값) });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), '답:claude-bbb');
  즉시종료확인(r, 2800);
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
  const 종량제 = 돌리기(판값, { 계획: { 'claude-aaa': 'reauth-overage' }, 인증: { 'claude-aaa': [{}, { __지연: 2000 }] } });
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
    const r = 돌리기(판값, { 계획: { 'claude-aaa': 할일 }, 인증: { 'claude-aaa': [{}, { __지연: 2000 }] } });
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
  const 뒤 = 돌리기(판값, { 계획: { 'claude-aaa': 'init-perm-default' }, 초기: { 'claude-aaa': { top: { current_permission_mode: null } } }, 환경: 종료기록환경(판값) });
  assert.equal(뒤.code, 0, 뒤.stderr);
  assert.equal(뒤.stdout.trim(), '답:claude-bbb');
  즉시종료확인(뒤, 2800);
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
  // 여러 세션이 함께 물어 조회가 거절되면 rate_limits가 통째로 비어 온다. 최근에 크레딧이 꺼진 것을 확인한 계정만 그대로 쓴다.
  const 하루 = 864e5, now = Date.parse('2026-12-25T00:00:00Z'), 빔 = 응(null);
  assert.equal(사용량점검(빔, { now }).종류, '확인실패');
  assert.equal(사용량점검(빔, { now, 꺼짐확인: now - 하루 }), null);
  assert.equal(사용량점검(빔, { now, 꺼짐확인: now - 8 * 하루 }).종류, '확인실패');
  assert.equal(사용량점검(응({ extra_usage: { is_enabled: true } }), { now, 꺼짐확인: now - 하루 }).종류, '종량제', '방금 켜진 것이 보이면 옛 확인을 믿지 않는다');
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

// ── 고정 계정 유지(2026-12-04) ──
const 보드쓰기 = (판값, rows) => fs.writeFileSync(path.join(판값.subs, 'board.json'), JSON.stringify({ rows }));
const 세계정 = () => ({ rows: [줄('claude-aaa', 'aaa@example.com', 10), 줄('claude-bbb', 'bbb@example.com', 20), 줄('claude-ccc', 'ccc@example.com', 30)], 폴더들: ['claude-aaa', 'claude-bbb', 'claude-ccc'] });
const 고정읽기 = 판값 => require(워커).고정계정읽기(고정파일(판값));
const 고정별칭 = 판값 => 고정읽기(판값)?.alias;
// SQLite 파일 머리에는 늘 0x40('@') 바이트가 있어 '@' 한 글자는 저장된 칸 값에서, 이메일 조각은 파일 전체에서 찾는다.
const 이메일없음 = (파일, 도메인) => {
  const db = new DatabaseSync(파일);
  try { for (const 행 of db.prepare('SELECT * FROM active_pin').all()) assert.ok(!Object.values(행).join('\n').includes('@'), '고정 행에 전체 이메일이 있다'); } finally { db.close(); }
  const 글 = fs.readFileSync(파일).toString('latin1');
  assert.ok(!글.includes(도메인), '고정 파일에 이메일이 있다');
};
// 같은 계정을 다시 고정하면 updatedAt만 바뀐다 — 그 밖의 값을 견준다.
const 고정값 = 판값 => { const { updatedAt, ...나머지 } = 고정읽기(판값); return 나머지; };

test('고정 · 남은 한도가 가장 높은 계정을 고정하고, 보드 숫자가 바뀌어도 그 계정을 계속 1순위로 쓴다', t => {
  const 판값 = 판(t, 두계정());
  const 첫 = 돌리기(판값, { 계획: {} });
  assert.equal(첫.code, 0, 첫.stderr);
  assert.deepEqual(첫.부름.map(c => c.누구), ['claude-aaa']);
  assert.match(첫.stderr, /고정 계정 설정: aaa/);
  이메일없음(고정파일(판값), 'example.com');
  const 값 = 고정읽기(판값);
  assert.equal(값.version, 1);
  assert.equal(값.kind, 'dir');
  assert.equal(값.alias, 'aaa');
  assert.match(값.subHash, /^[0-9a-f]{64}$/);

  보드쓰기(판값, [줄('claude-aaa', 'aaa@example.com', 75), 줄('claude-bbb', 'bbb@example.com', 20)]);
  const 둘 = 돌리기(판값, { 계획: {}, 고정유지: true });
  assert.equal(둘.code, 0, 둘.stderr);
  assert.deepEqual(둘.부름.map(c => c.누구), ['claude-aaa']);
  assert.match(둘.stderr, /고정 계정 유지: aaa \(한도 다 닳을 때까지 계속 사용\)/);
  assert.match(둘.stderr, /계정 차례: aaa\(보드 75%\) → bbb\(보드 20%\) → 기본\(base\)/);
  assert.ok(!/고정 계정 설정/.test(둘.stderr), 둘.stderr);
  assert.equal(고정별칭(판값), 'aaa');
});

test('고정 · 고정 계정이 실시간 한도나 실행 중 한도로 막히면 곧바로 다음 계정을 새로 고정해 계속 쓴다', t => {
  const 판값 = 판(t, 세계정());
  돌리기(판값, { 계획: {} });
  assert.equal(고정별칭(판값), 'aaa');

  // 실시간 get_usage 100% → bbb로 넘어가 bbb를 고정한다.
  // 기본 로그인(base)은 폴더 없는 보드 줄에서 90%를 받아 맨 뒤에 둔다.
  const 기본줄 = 줄('claude-zzz', 'base@example.com', 90);
  보드쓰기(판값, [줄('claude-aaa', 'aaa@example.com', 50), 줄('claude-bbb', 'bbb@example.com', 60), 줄('claude-ccc', 'ccc@example.com', 70), 기본줄]);
  const 둘 = 돌리기(판값, { 계획: {}, 사용량: { 'claude-aaa': { seven_day: 소진창() } }, 고정유지: true });
  assert.equal(둘.code, 0, 둘.stderr);
  assert.deepEqual(둘.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(둘.stderr, /고정 계정 설정: bbb/);
  assert.equal(고정별칭(판값), 'bbb');

  // ccc가 보드 5%여도 고정된 bbb(60%)를 계속 쓴다.
  보드쓰기(판값, [줄('claude-aaa', 'aaa@example.com', 50), 줄('claude-bbb', 'bbb@example.com', 60), 줄('claude-ccc', 'ccc@example.com', 5), 기본줄]);
  const 셋 = 돌리기(판값, { 계획: {}, 고정유지: true });
  assert.equal(셋.code, 0, 셋.stderr);
  assert.deepEqual(셋.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(셋.stderr, /고정 계정 유지: bbb/);

  // 실행 중 한도도 같다 — bbb가 한도면 남은 한도가 가장 높은 ccc를 새로 고정한다.
  const 넷 = 돌리기(판값, { 계획: { 'claude-bbb': 'limit' }, 고정유지: true });
  assert.equal(넷.code, 0, 넷.stderr);
  assert.deepEqual(넷.부름.map(c => c.누구), ['claude-bbb', 'claude-ccc']);
  assert.equal(고정별칭(판값), 'ccc');
});

test('고정 · 일시 확인실패나 권한 오류로 아무 계정도 못 돌아도 고정 파일은 그대로 남는다', t => {
  const 판값 = 판(t, 두계정());
  돌리기(판값, { 계획: {} });
  const 처음 = 고정값(판값);
  const 모름 = { extra_usage: null };
  const 확인실패 = 돌리기(판값, { 계획: {}, 사용량: { 'claude-aaa': 모름, 'claude-bbb': 모름, default: 모름 }, 고정유지: true });
  assert.equal(확인실패.code, 1, 확인실패.stderr);
  assert.equal(확인실패.부름.length, 0);
  assert.deepEqual(고정값(판값), 처음);

  const 권한 = 돌리기(판값, { 계획: {}, 고정유지: true,
    초기: { 'claude-aaa': { top: { current_permission_mode: 'plan' } }, 'claude-bbb': { top: { current_permission_mode: 'plan' } }, default: { top: { current_permission_mode: 'plan' } } } });
  assert.equal(권한.code, 1, 권한.stderr);
  assert.deepEqual(고정값(판값), 처음);

  // 한도 아닌 실행 오류도 고정을 지우지 않는다.
  const 오류 = 돌리기(판값, { 계획: { 'claude-aaa': 'error' }, 고정유지: true });
  assert.equal(오류.code, 5, 오류.stderr);
  assert.deepEqual(고정값(판값), 처음);
});

test('고정 · 고정된 폴더에 다른 email이나 다른 조직이 다시 로그인됐으면 낡은 고정을 무시하고 새로 고른다', t => {
  for (const 바뀜 of [{ email: 'zzz@example.com' }, { orgId: 'org-other' }]) {
    const 판값 = 판(t, 두계정());
    돌리기(판값, { 계획: {} });
    assert.equal(고정별칭(판값), 'aaa');
    보드쓰기(판값, [줄('claude-aaa', 'aaa@example.com', 75), 줄('claude-bbb', 'bbb@example.com', 20)]);
    const r = 돌리기(판값, { 계획: {}, 인증: { 'claude-aaa': 바뀜 }, 고정유지: true });
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb'], JSON.stringify(바뀜));
    assert.ok(!/고정 계정 유지/.test(r.stderr), r.stderr);
    assert.equal(고정별칭(판값), 'bbb');
  }
});

test('고정 · --resume · SYNK_CLAUDE_NO_ROTATE=1 · --100포함 실행은 고정을 바꾸거나 지우지 않는다(임대는 --resume · --100포함도 빌리고 반납한다)', t => {
  const { 고정계정읽기 } = require(워커);
  const 임대 = require('../tools/lib/계정임대.cjs');
  const 판값 = 판(t, 두계정());
  돌리기(판값, { 계획: {} });
  // 같은 SQLite 파일에 임대 표(account_leases)도 있다 — --resume · --100포함도 임대를 빌리고 반납하므로(P1-5) 파일 바이트가 아니라 고정 행을 견준다.
  const 처음 = 고정계정읽기(고정파일(판값));
  assert.ok(처음);
  보드쓰기(판값, [줄('claude-aaa', 'aaa@example.com', 75), 줄('claude-bbb', 'bbb@example.com', 20)]);

  const 세션폴더 = path.join(판값.subs, 'accounts', 'claude-bbb', 'projects', 'p');
  fs.mkdirSync(세션폴더, { recursive: true });
  fs.writeFileSync(path.join(세션폴더, 'sess-7.jsonl'), '{}\n');
  const 재개 = 돌리기(판값, { 계획: {}, 인자: ['--', '--resume', 'sess-7'], 고정유지: true });
  assert.equal(재개.code, 0, 재개.stderr);
  assert.deepEqual(재개.부름.map(c => c.누구), ['claude-bbb']);
  assert.deepEqual(고정계정읽기(고정파일(판값)), 처음);
  assert.deepEqual(임대.임대행읽기(고정파일(판값)), [], '--resume이 임대를 남겼다');

  const 끔 = 돌리기(판값, { 계획: { default: 'limit' }, 환경: { SYNK_CLAUDE_NO_ROTATE: '1' }, 고정유지: true });
  assert.equal(끔.code, 3, 끔.stderr);
  assert.deepEqual(끔.부름.map(c => c.누구), ['default']);
  assert.deepEqual(고정계정읽기(고정파일(판값)), 처음);

  // --100포함은 고정을 따르지 않고(보드 순서), 고정 계정이 한도로 막혀도 지우지 않는다.
  const 포함 = 돌리기(판값, { 계획: { 'claude-bbb': 'limit', 'claude-aaa': 'limit' }, 인자: ['--100포함'], 고정유지: true });
  assert.equal(포함.code, 0, 포함.stderr);
  assert.deepEqual(포함.부름.map(c => c.누구), ['claude-bbb', 'default']);
  assert.ok(!/고정 계정/.test(포함.stderr), 포함.stderr);
  const 포함2 = 돌리기(판값, { 계획: { 'claude-bbb': 'limit', default: 'limit', 'claude-aaa': 'limit' }, 인자: ['--100포함'], 고정유지: true });
  assert.equal(포함2.code, 3, 포함2.stderr);
  assert.deepEqual(고정계정읽기(고정파일(판값)), 처음);
  assert.deepEqual(임대.임대행읽기(고정파일(판값)), [], '--100포함이 임대를 남겼다');
});

test('임대 P1-5 · --resume · --100포함도 다른 작업이 빌려 쓰는 계정에는 지시문을 보내지 않는다(고정만 건너뛰고 임대는 우회하지 않는다)', t => {
  const 임대 = require('../tools/lib/계정임대.cjs');
  const 판값 = 판(t, 두계정());
  const db = 고정파일(판값);
  const 세션폴더 = path.join(판값.subs, 'accounts', 'claude-bbb', 'projects', 'p');
  fs.mkdirSync(세션폴더, { recursive: true });
  fs.writeFileSync(path.join(세션폴더, 'sess-9.jsonl'), '{}\n');
  const bbb = { 이름: 'bbb', configDir: path.join(판값.subs, 'accounts', 'claude-bbb') };
  const 남 = 임대.계정빌리기(db, { 후보목록: [bbb], 작업ID: 'c-1-remote', 슬롯: 1 });
  assert.ok(남.계정);
  const 재개 = 돌리기(판값, { 계획: {}, 인자: ['--', '--resume', 'sess-9'], 고정유지: true });
  assert.equal(재개.code, 1, 재개.stderr);
  assert.deepEqual(재개.부름, [], '임대 중인 계정으로 --resume을 돌렸다');
  assert.match(재개.stderr, /계정 bbb 건너뜀 · 다른 원격 작업이 빌려 쓰는 중/);
  // --100포함도 임대를 지킨다 — bbb를 건너뛰고 빈 계정으로 돈다.
  const 포함 = 돌리기(판값, { 계획: {}, 인자: ['--100포함'], 고정유지: true });
  assert.equal(포함.code, 0, 포함.stderr);
  assert.ok(!포함.부름.some(c => c.누구 === 'claude-bbb'), '임대 중인 계정에 --100포함 지시문을 보냈다');
  assert.deepEqual(임대.임대행읽기(db).map(r => r.job_id), ['c-1-remote']);
  임대.임대반납(db, 남.열쇠, 남.leaseId);
  // SYNK_OPUS_NO_LEASE=1(시험 전용)만 임대를 보지 않는다.
  const 남2 = 임대.계정빌리기(db, { 후보목록: [bbb], 작업ID: 'c-2-remote', 슬롯: 2 });
  const 무임대 = 돌리기(판값, { 계획: {}, 인자: ['--', '--resume', 'sess-9'], 환경: { SYNK_OPUS_NO_LEASE: '1' }, 고정유지: true });
  assert.equal(무임대.code, 0, 무임대.stderr);
  임대.임대반납(db, 남2.열쇠, 남2.leaseId);
});

test('임대 P1-5 · 임대 장부를 열지 못하면 임대 없이 돌지 않고 종료 1로 멈춘다(fail-closed)', t => {
  const 판값 = 판(t, 두계정());
  // 장부 자리에 폴더를 두어 SQLite가 열리지 않게 한다.
  fs.rmSync(고정파일(판값), { force: true, recursive: true });
  fs.mkdirSync(고정파일(판값));
  const r = 돌리기(판값, { 계획: {}, 고정유지: true });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(r.부름, [], '임대 장부 없이 지시문을 보냈다');
  assert.match(r.stderr, /계정 임대 장부를 쓰지 못해 .* 임대 없이 돌지 않는다/);
});

test('고정 · 고정계정지우기는 디스크의 고정이 이미 다른 계정으로 바뀌었으면 지우지 않는다 · 고정파일경로', t => {
  const { 고정계정저장, 고정계정지우기, 고정계정읽기, 고정파일경로, 계정지문 } = require(워커);
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-pin-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  for (const f of ['a', 'b']) fs.mkdirSync(path.join(뿌리, f));
  const 파일 = path.join(뿌리, '속', 'active.sqlite');
  const A = { 이름: 'a', configDir: path.join(뿌리, 'a'), folder: 'a', email: 'a@x.com', orgId: 'o1', orgName: null };
  const B = { 이름: 'b', configDir: path.join(뿌리, 'b'), folder: 'b', email: 'b@x.com', orgId: 'o2', orgName: null };
  assert.equal(고정계정저장(파일, A), true);
  assert.equal(고정계정저장(파일, B), false, '다른 계정의 고정을 덮어썼다');
  assert.equal(고정계정읽기(파일).alias, 'a');
  assert.equal(고정계정지우기(파일, A), true);
  assert.equal(고정계정저장(파일, B), true); // 다른 워커가 B로 옮겼다
  assert.equal(고정계정지우기(파일, A), false);
  assert.equal(고정계정읽기(파일).alias, 'b');
  assert.equal(고정계정읽기(파일).subHash, 계정지문(B));
  이메일없음(파일, 'x.com');
  assert.deepEqual(fs.readdirSync(path.dirname(파일)), ['active.sqlite'], '임시 파일이 남았다');
  assert.equal(고정계정지우기(파일, B), true);
  assert.equal(고정계정읽기(파일), null);

  // 다른 version 행 · 표 없는 DB · 깨진 파일은 null
  assert.equal(고정계정저장(파일, A), true);
  const db = new DatabaseSync(파일);
  db.exec('UPDATE active_pin SET version = 2');
  db.close();
  assert.equal(고정계정읽기(파일), null);
  fs.writeFileSync(파일, '');
  assert.equal(고정계정읽기(파일), null);
  fs.writeFileSync(파일, 'not-a-db');
  assert.equal(고정계정읽기(파일), null);

  assert.equal(고정파일경로({ SYNK_OPUS_WORKER_STATE: 'x/y.json', NODE_TEST_CONTEXT: '1' }), path.resolve('x/y.json'));
  assert.equal(고정파일경로({ NODE_TEST_CONTEXT: '1' }), null);
  assert.equal(고정파일경로({ NODE_TEST_CONTEXT: '1', SYNK_CLAUDE_SUBS_DIR: 뿌리 }), path.join(뿌리, 'opus-worker-active.sqlite'));
  assert.equal(고정파일경로({ SYNK_CLAUDE_NO_ROTATE: '1', SYNK_OPUS_WORKER_STATE: 'x.json' }), null);
  assert.equal(계정지문({ email: 'A@x.com', orgId: null, orgName: null }), 계정지문({ email: 'a@x.com' }));
  assert.equal(계정지문({}), null);
});

test('고정 P1-1 · 고정 계정이 일시 확인실패 · 권한으로만 건너뛰어지면 다음 계정이 성공해도 고정은 그대로다', t => {
  const 판값 = 판(t, 두계정());
  돌리기(판값, { 계획: {} });
  const 처음 = 고정값(판값);
  assert.equal(처음.alias, 'aaa');
  for (const 일시 of [
    { 사용량: { 'claude-aaa': { __한도없음: true } } }, // get_usage의 rate_limits_available: false
    { 초기: { 'claude-aaa': { top: { current_permission_mode: 'plan' } } } },
    { 인증: { 'claude-aaa': { __raw: 'not json' } } }, // 처음 auth status부터 읽지 못함
  ]) {
    const r = 돌리기(판값, { 계획: {}, 고정유지: true, ...일시 });
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb'], JSON.stringify(일시));
    assert.deepEqual(고정값(판값), 처음, JSON.stringify(일시));
    assert.ok(!/고정 계정 설정/.test(r.stderr), r.stderr);
  }
  // 고정 폴더가 사라졌으면 낡은 고정을 비우고 새로 고정한다.
  fs.rmSync(path.join(판값.subs, 'accounts', 'claude-aaa'), { recursive: true });
  const 사라짐 = 돌리기(판값, { 계획: {}, 고정유지: true });
  assert.equal(사라짐.code, 0, 사라짐.stderr);
  assert.equal(고정별칭(판값), 'bbb');
});

test('고정 P1-2 · 저장 · 지우기는 다른 프로세스의 트랜잭션을 기다렸다가 다시 견주고, 강제 종료된 잠금은 바로 풀린다', async t => {
  const { 고정계정저장, 고정계정지우기, 고정계정읽기 } = require(워커);
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-lock-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  for (const f of ['a', 'b']) fs.mkdirSync(path.join(뿌리, f));
  const 파일 = path.join(뿌리, 'active.sqlite');
  const A = { 이름: 'a', configDir: path.join(뿌리, 'a'), folder: 'a', email: 'a@x.com', orgId: 'o1', orgName: null };
  const B = { 이름: 'b', configDir: path.join(뿌리, 'b'), folder: 'b', email: 'b@x.com', orgId: 'o2', orgName: null };
  const 비우기 = () => { for (const 계정 of [A, B]) 고정계정지우기(파일, 계정); assert.equal(고정계정읽기(파일), null); };

  // 다른 프로세스가 쓰기 트랜잭션을 잡고 고정을 B로 바꾼다. ms가 0이면 커밋하지 않고 죽을 때까지 쥔다.
  const 잡기 = ms => new Promise((resolve, reject) => {
    const 코드 = `const { DatabaseSync } = require('node:sqlite'); const [f, dir, hash, ms] = process.argv.slice(1);
      const db = new DatabaseSync(f); db.exec('PRAGMA busy_timeout = 3000'); db.exec('BEGIN IMMEDIATE');
      db.prepare("UPDATE active_pin SET config_dir = ?, alias = 'b', sub_hash = ?").run(dir, hash);
      process.stdout.write('잡음');
      if (+ms) setTimeout(() => { db.exec('COMMIT'); db.close(); }, +ms); else setInterval(() => db.isOpen, 1000);`;
    const c = spawn(process.execPath, ['-e', 코드, 파일, B.configDir, require(워커).계정지문(B), String(ms)], { stdio: ['ignore', 'pipe', 'inherit'] });
    const 끝남 = new Promise(끝 => c.on('close', 끝));
    t.after(() => c.kill('SIGKILL'));
    c.on('error', reject);
    c.stdout.once('data', () => resolve({ c, 끝남 }));
    끝남.then(code => reject(new Error(`잠그기 전에 끝났다(${code})`)));
  });

  // 1) 500ms 뒤 B로 커밋된다 — 기다렸다가 바뀐 고정을 보고 물러서야 한다.
  for (const 할일 of [() => 고정계정지우기(파일, A), () => 고정계정저장(파일, A)]) {
    비우기();
    assert.equal(고정계정저장(파일, A), true);
    const { 끝남 } = await 잡기(500);
    assert.equal(할일(), false);
    assert.equal(고정계정읽기(파일).alias, 'b', '다른 워커의 새 고정을 건드렸다');
    assert.equal(await 끝남, 0);
  }

  // 2) 커밋하지 않은 채 강제 종료되면 잠금이 풀리고 쓰던 값은 되돌려진다.
  for (const 할일 of [() => 고정계정저장(파일, A), () => 고정계정지우기(파일, A)]) {
    비우기();
    assert.equal(고정계정저장(파일, A), true);
    const { c, 끝남 } = await 잡기(0);
    c.kill('SIGKILL');
    await 끝남;
    const 시작 = Date.now();
    assert.equal(할일(), true);
    assert.ok(Date.now() - 시작 < 2000, '죽은 프로세스의 잠금을 기다렸다');
  }
  assert.equal(고정계정읽기(파일), null);

  // 3) 3초 넘게 쥐고 있으면 경고만 남기고 false — 기존 고정은 그대로다.
  assert.equal(고정계정저장(파일, A), true);
  const { c, 끝남 } = await 잡기(0);
  const 쓰기 = process.stderr.write;
  // 본문이 깨져도 쥔 자식을 끄고 끝난 것을 본 뒤에 나간다. 먼저 건 폴더 지우기가 자식이 쥔 SQLite 파일 때문에 윈도우에서 던지면
  // 뒤에 건 자식 끄기(잡기)가 빠지고, setInterval로 사는 자식이 시험 파일을 붙든다(tests/lib/자식끄기.js).
  try {
    let 경고 = '';
    process.stderr.write = s => { 경고 += s; return true; };
    try {
      assert.equal(고정계정지우기(파일, A), false);
      assert.equal(고정계정저장(파일, A), false);
    } finally { process.stderr.write = 쓰기; }
    assert.equal(경고.match(/고정 계정을 바꾸지 못했다\(database is locked\)/g)?.length, 2, 경고);
    assert.equal(고정계정읽기(파일).alias, 'a');
    c.kill('SIGKILL');
    await 끝남;
  } finally {
    await 자식끄기(c);
  }
  assert.equal(고정계정읽기(파일).alias, 'a');
  assert.deepEqual(fs.readdirSync(뿌리).filter(f => /-(?:wal|shm)$|\.lock$/.test(f)), []);

  // 4) 깨진 파일에는 쓰지 못해도 죽지 않는다.
  const 깨짐 = path.join(뿌리, 'broken.sqlite');
  fs.writeFileSync(깨짐, 'not-a-db');
  assert.equal(고정계정읽기(깨짐), null);
  process.stderr.write = () => true;
  try { assert.equal(고정계정저장(깨짐, A), false); } finally { process.stderr.write = 쓰기; }
});

test('고정 P2 · 지시문을 쓰기 직전에 자식이 끝나거나 stdin이 닫히면 보낸 것으로 치지 않고 고정하지 않는다', t => {
  const 판값 = 판(t, 두계정());
  const 종료 = 돌리기(판값, { 계획: { 'claude-aaa': 'reauth-exit', 'claude-bbb': 'reauth-exit', default: 'reauth-exit' },
    인증: { 'claude-aaa': [{}, { __지연: 2000 }], 'claude-bbb': [{}, { __지연: 2000 }], default: [{}, { __지연: 2000 }] } });
  assert.equal(종료.code, 1, 종료.stderr);
  assert.equal(종료.부름.length, 0);
  assert.equal(고정읽기(판값), null);

  // 재인증이 끝나는 순간 실행 자식의 stdin을 닫는다(지시문을 쓰기 바로 앞).
  const 끼움 = path.join(path.dirname(판값.bin), 'close-stdin.cjs');
  fs.writeFileSync(끼움, `const cp = require('child_process'); const 원래 = cp.spawn; let 실행자식 = null;
cp.spawn = (c, a, o) => { const 자식 = 원래(c, a, o); if (a.includes('--input-format')) 실행자식 = 자식; else if (a.includes('auth')) 자식.on('close', () => 실행자식.stdin.destroy()); return 자식; };\n`);
  const 닫힘 = 돌리기(판값, { 계획: {}, 환경: { NODE_OPTIONS: `--require "${끼움.replace(/\\/g, '/')}"` } });
  assert.equal(닫힘.code, 1, 닫힘.stderr);
  assert.equal(닫힘.부름.length, 0);
  assert.match(닫힘.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 확인실패\(지시문을 보내기 전에 stdin이 닫혔다\)/);
  assert.ok(!/고정 계정 설정/.test(닫힘.stderr), 닫힘.stderr);
  assert.equal(고정읽기(판값), null);
});

test('고정 r5 · 같은 계정이 새로 고정된 세대(pinId)는 앞 세대 스냅샷으로 지우지 못하고, 예전 JSON 경로는 SQLite로 옮긴다', t => {
  const { 고정계정저장, 고정계정읽기, 고정계정지우기, 계정지문 } = require(워커);
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-r5-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 파일 = path.join(뿌리, 'active.sqlite');
  const A = { 이름: 'a', configDir: path.join(뿌리, 'a'), folder: 'a', email: 'a@x.com', orgId: 'o1', orgName: null };

  // 1) 세대(pinId): A가 고정(1세대) → 지워지고 같은 A가 다시 고정(2세대) → 1세대 스냅샷으로는 2세대를 지울 수 없다.
  assert.equal(고정계정저장(파일, A), true);
  const 세대1 = 고정계정읽기(파일);
  assert.ok(세대1 && typeof 세대1.pinId === 'string' && 세대1.pinId.length > 0);
  assert.equal(고정계정지우기(파일, A, { 앞고정: 세대1 }), true);
  assert.equal(고정계정저장(파일, A), true);
  const 세대2 = 고정계정읽기(파일);
  assert.notEqual(세대2.pinId, 세대1.pinId);
  assert.equal(고정계정지우기(파일, A, { 앞고정: 세대1 }), false);
  assert.equal(고정계정읽기(파일).pinId, 세대2.pinId);

  // 2) SYNK_OPUS_WORKER_STATE가 예전 JSON 파일을 가리키면 원본은 그대로 두고 옆 .sqlite에 옮겨 쓴다.
  const 옛파일 = path.join(뿌리, 'legacy-active.json');
  const 원본 = 옛JSON쓰기(옛파일, A);
  const 읽음 = 고정계정읽기(옛파일);
  assert.equal(읽음.alias, 'a');
  assert.equal(fs.existsSync(`${옛파일}.sqlite`), false, '읽기만 했는데 DB를 만들었다');
  assert.equal(고정계정저장(옛파일, A), true);
  assert.equal(고정계정읽기(옛파일).pinId, 읽음.pinId);
  assert.deepEqual(fs.readFileSync(옛파일), 원본);
  assert.equal(fs.readFileSync(`${옛파일}.sqlite`).subarray(0, 15).toString('ascii'), 'SQLite format 3');
  assert.deepEqual(fs.readdirSync(뿌리).sort(), ['active.sqlite', 'legacy-active.json', 'legacy-active.json.sqlite']);

  // 3) 옮긴 뒤에는 옆 DB가 정본이다 — 지운 고정이 원본 JSON에서 되살아나지 않는다.
  assert.equal(고정계정지우기(옛파일, A, { 앞고정: 읽음 }), true);
  assert.equal(고정계정읽기(옛파일), null);
  fs.writeFileSync(`${옛파일}.sqlite`, ''); // 만들다 죽은 0바이트 파일이면 아직 옮기지 않은 것이다
  assert.deepEqual(고정계정읽기(옛파일), 읽음);
  fs.writeFileSync(`${옛파일}.sqlite`, 'not-a-db');
  assert.equal(고정계정읽기(옛파일), null);

  // 4) 없는 파일을 지우려 해도 빈 DB를 만들지 않는다.
  const 없음 = path.join(뿌리, 'none.sqlite');
  assert.equal(고정계정지우기(없음, A), false);
  assert.equal(fs.existsSync(없음), false);
});

// ── 6차 독립 검수 회귀 ──
function 옛JSON쓰기(파일, 계정, 덮기 = {}) {
  fs.writeFileSync(파일, JSON.stringify({ version: 1, kind: 'dir', configDir: 계정.configDir, alias: 계정.이름, subHash: require(워커).계정지문(계정), updatedAt: '2026-12-04T00:00:00.000Z', ...덮기 }));
  return fs.readFileSync(파일);
}
function 고정방(t, 이름들 = ['a', 'b']) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-r6-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 계정들 = 이름들.map((n, i) => {
    const configDir = path.join(뿌리, n);
    fs.mkdirSync(configDir);
    return { 이름: n, configDir, folder: n, email: `${n}@x.com`, orgId: `o${i}`, orgName: null };
  });
  return { 뿌리, 계정들 };
}
/** 다른 워커 흉내 — 지금 고정을 지우고 같은 aaa를 새 세대로 고정하는 함수 글. 새 세대를 표식 파일에 남긴다. */
function 재고정글(판값, 표식) {
  const A = { 이름: 'aaa', configDir: path.join(판값.subs, 'accounts', 'claude-aaa'), folder: 'claude-aaa', email: 'aaa@example.com', orgId: 'org-claude-aaa', orgName: 'claude-aaa org' };
  return `const 재고정 = () => { const fs = require('fs'), w = require(${JSON.stringify(워커)}); const f = ${JSON.stringify(고정파일(판값))}, A = ${JSON.stringify(A)};
  const 앞 = w.고정계정읽기(f); const 지움 = w.고정계정지우기(f, A, { 앞고정: 앞 }); const 저장 = w.고정계정저장(f, A);
  fs.writeFileSync(${JSON.stringify(표식)}, JSON.stringify({ 앞, 지움, 저장, 뒤: w.고정계정읽기(f) })); };\n`;
}
const 끼우기 = 파일 => ({ NODE_OPTIONS: `--require "${파일.replace(/\\/g, '/')}"` });

test('고정 r6 P1-1 · 처음 검사를 하는 동안 새로 고정된 세대는 낡은 인증 실패 결과로 지우지 않는다', t => {
  const 판값 = 판(t, 두계정());
  돌리기(판값, { 계획: {} });
  const 세대1 = 고정읽기(판값);
  assert.equal(세대1.alias, 'aaa');
  const 방 = path.dirname(판값.bin);
  const 표식 = path.join(방, 'repin.json');
  const 끼움 = path.join(방, 'repin-auth.cjs');
  fs.writeFileSync(끼움, `${재고정글(판값, 표식)}
if (process.argv.includes('auth') && require('path').basename(process.env.CLAUDE_CONFIG_DIR || '') === 'claude-aaa' && !require('fs').existsSync(${JSON.stringify(표식)})) 재고정();\n`);
  const r = 돌리기(판값, { 계획: {}, 인증: { 'claude-aaa': { loggedIn: false } }, 환경: 끼우기(끼움), 고정유지: true });
  const 표 = JSON.parse(fs.readFileSync(표식, 'utf8'));
  assert.equal(표.앞.pinId, 세대1.pinId);
  assert.ok(표.지움 && 표.저장);
  assert.notEqual(표.뒤.pinId, 세대1.pinId);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!r.부름.some(c => c.누구 === 'claude-aaa'));
  assert.deepEqual(고정읽기(판값), 표.뒤, '새 세대 고정을 지우거나 바꿨다');
  assert.ok(!/고정 계정 설정/.test(r.stderr), r.stderr);
});

test('고정 r6 P1-2 · 저장 직후 다른 워커가 같은 계정을 새 세대로 고정하면, 실행 중 한도여도 새 세대를 지우지 않는다', t => {
  const 판값 = 판(t, 두계정());
  const 방 = path.dirname(판값.bin);
  const 표식 = path.join(방, 'repin.json');
  const 다른워커 = path.join(방, 'repin-other.cjs');
  const 끼움 = path.join(방, 'repin-commit.cjs');
  fs.writeFileSync(다른워커, `${재고정글(판값, 표식)}재고정();\n`);
  // 워커가 1세대를 커밋한 바로 그 순간(다음 줄이 돌기 전)에 다른 프로세스가 2세대로 갈아 끼운다.
  fs.writeFileSync(끼움, `const { DatabaseSync } = require('node:sqlite'); const 원래 = DatabaseSync.prototype.exec; let 했음 = false;
DatabaseSync.prototype.exec = function (sql) {
  const r = 원래.call(this, sql);
  if (sql === 'COMMIT' && !했음 && this.prepare("SELECT name FROM sqlite_master WHERE name = 'active_pin'").get() && this.prepare('SELECT 1 FROM active_pin').get()) {
    했음 = true;
    require('child_process').spawnSync(process.execPath, [${JSON.stringify(다른워커)}], { env: { ...process.env, NODE_OPTIONS: '' }, stdio: 'ignore' });
  }
  return r;
};\n`);
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'limit' }, 환경: 끼우기(끼움) });
  const 표 = JSON.parse(fs.readFileSync(표식, 'utf8'));
  assert.equal(표.앞.alias, 'aaa');
  assert.ok(표.지움 && 표.저장);
  assert.notEqual(표.뒤.pinId, 표.앞.pinId);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa', 'claude-bbb']);
  assert.match(r.stderr, /고정 계정 설정: aaa/);
  assert.ok(!/고정 계정 설정: bbb/.test(r.stderr), r.stderr);
  assert.deepEqual(고정읽기(판값), 표.뒤, '새 세대 고정을 지우거나 바꿨다');
});

test('고정 r6 P1-3 · 예전 JSON 고정에도 늘 같은 세대가 있고, 세대가 다르거나 빈 앞고정은 아무 고정도 지우지 못한다', t => {
  const { 고정계정저장, 고정계정읽기, 고정계정지우기 } = require(워커);
  const { 뿌리, 계정들: [A] } = 고정방(t);
  for (const [이름, 덮기] of [['one.json', {}], ['no-date.json', { updatedAt: undefined }], ['default.json', { kind: 'default', configDir: null }]]) {
    const 파일 = path.join(뿌리, 이름);
    const 계정 = 덮기.kind === 'default' ? { ...A, configDir: null } : A;
    const 원본 = 옛JSON쓰기(파일, A, 덮기);
    const 앞 = 고정계정읽기(파일);
    assert.match(앞.pinId, /^legacy-json:[0-9a-f]{24}$/);
    assert.deepEqual(고정계정읽기(파일), 앞);
    if (덮기.updatedAt === undefined && 'updatedAt' in 덮기) assert.equal(앞.updatedAt, '');

    assert.equal(고정계정지우기(파일, 계정, { 앞고정: { ...앞, pinId: null } }), false);
    assert.deepEqual(고정계정읽기(파일), 앞);
    assert.equal(고정계정지우기(파일, 계정, { 앞고정: 앞 }), true);
    assert.equal(고정계정읽기(파일), null);
    assert.equal(고정계정저장(파일, 계정), true);
    const 새 = 고정계정읽기(파일);
    assert.notEqual(새.pinId, 앞.pinId);
    for (const 앞고정 of [앞, { ...앞, pinId: null }, { ...새, pinId: null }, { ...새, pinId: '' }]) assert.equal(고정계정지우기(파일, 계정, { 앞고정 }), false);
    assert.deepEqual(고정계정읽기(파일), 새);
    assert.deepEqual(fs.readFileSync(파일), 원본);
  }
});

test('고정 r6 P1-4 · 예전 JSON을 여러 프로세스가 동시에 옮겨도 새 고정이 옛 값으로 덮이지 않는다', async t => {
  const { 고정계정저장, 고정계정읽기, 고정계정지우기, 계정지문 } = require(워커);
  const { 뿌리, 계정들: [A, B, ...나머지] } = 고정방(t, ['a', 'b', 'c', 'd', 'e', 'f']);
  const 띄우기 = (코드, 인자) => {
    const c = spawn(process.execPath, ['-e', 코드, ...인자], { stdio: ['ignore', 'pipe', 'inherit'] });
    t.after(() => c.kill('SIGKILL'));
    let 글 = '';
    c.stdout.on('data', d => { 글 += d; });
    return { c, 끝남: new Promise((끝, 깨짐) => { c.on('error', 깨짐); c.on('close', code => 끝({ code, 글 })); }) };
  };

  // 1) 다른 프로세스가 옆 DB의 쓰기 잠금을 쥐고 B를 커밋하는 동안 저장 · 지우기를 시도한다.
  for (const [이름, 할일] of [['save.json', (f) => 고정계정저장(f, A)], ['del.json', (f, 앞) => 고정계정지우기(f, A, { 앞고정: 앞 })]]) {
    const 파일 = path.join(뿌리, 이름);
    const 원본 = 옛JSON쓰기(파일, A);
    const 앞 = 고정계정읽기(파일);
    const { c, 끝남 } = 띄우기(`const { DatabaseSync } = require('node:sqlite'); const [f, dir, hash] = process.argv.slice(1);
      const db = new DatabaseSync(f); db.exec('PRAGMA busy_timeout = 3000'); db.exec('BEGIN IMMEDIATE');
      db.exec('CREATE TABLE active_pin (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, kind TEXT NOT NULL, config_dir TEXT, alias TEXT NOT NULL, sub_hash TEXT, pin_id TEXT NOT NULL, updated_at TEXT NOT NULL)');
      db.prepare("INSERT INTO active_pin VALUES (1, 1, 'dir', ?, 'b', ?, 'gen-b', 'x')").run(dir, hash);
      db.exec('PRAGMA user_version = 2'); process.stdout.write('잡음');
      setTimeout(() => { db.exec('COMMIT'); db.close(); }, 500);`, [`${fs.realpathSync.native(파일)}.sqlite`, B.configDir, 계정지문(B)]);
    await Promise.race([new Promise(끝 => c.stdout.once('data', 끝)), 끝남.then(({ code }) => { throw new Error(`잠그기 전에 끝났다(${code})`); })]);
    assert.equal(할일(파일, 앞), false);
    assert.equal(고정계정읽기(파일).pinId, 'gen-b');
    assert.equal((await 끝남).code, 0);
    assert.deepEqual(fs.readFileSync(파일), 원본);
  }

  // 2) 여섯 프로세스가 같은 스냅샷을 지우고 저마다 다른 계정을 고정하려 한다 — 지우기와 저장은 꼭 하나씩만 이긴다.
  const 파일 = path.join(뿌리, 'race.json');
  const 원본 = 옛JSON쓰기(파일, A);
  const 앞 = 고정계정읽기(파일);
  const 시작 = String(Date.now() + 1000);
  const 결과들 = await Promise.all([A, B, ...나머지].map(계정 => 띄우기(`const w = require(process.argv[1]); const [f, 계정글, 시작, 앞글] = process.argv.slice(2); const 계정 = JSON.parse(계정글), 앞고정 = JSON.parse(앞글);
    while (Date.now() < +시작);
    const 지움 = w.고정계정지우기(f, 계정, { 앞고정 }); const 저장 = w.고정계정저장(f, 계정);
    process.stdout.write(JSON.stringify({ 이름: 계정.이름, 지움, 저장 }));`, [워커, 파일, JSON.stringify(계정), 시작, JSON.stringify(앞)]).끝남));
  for (const r of 결과들) assert.equal(r.code, 0);
  const 값들 = 결과들.map(r => JSON.parse(r.글));
  const 이긴저장 = 값들.filter(v => v.저장);
  assert.equal(값들.filter(v => v.지움).length, 1, JSON.stringify(값들));
  assert.equal(이긴저장.length, 1, JSON.stringify(값들));
  assert.equal(고정계정읽기(파일).alias, 이긴저장[0].이름);
  assert.ok(!고정계정읽기(파일).pinId.startsWith('legacy-'));
  assert.deepEqual(fs.readFileSync(파일), 원본);
  assert.deepEqual(fs.readdirSync(뿌리).filter(f => f.startsWith('race')).sort(), ['race.json', 'race.json.sqlite']);
});

test('고정 r6 P2 · pin_id 열이 없는 5차판 DB도 읽고 쓰며, 읽은 세대와 채운 세대가 같다', t => {
  const { 고정계정저장, 고정계정읽기, 고정계정지우기, 계정지문 } = require(워커);
  const { 뿌리, 계정들: [A, B] } = 고정방(t);
  const 옛DB = (이름, 행있음) => {
    const 파일 = path.join(뿌리, 이름);
    const db = new DatabaseSync(파일);
    db.exec('CREATE TABLE active_pin (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, kind TEXT NOT NULL, config_dir TEXT, alias TEXT NOT NULL, sub_hash TEXT, updated_at TEXT NOT NULL)');
    if (행있음) db.prepare("INSERT INTO active_pin VALUES (1, 1, 'dir', ?, 'a', ?, '2026-12-04T00:00:00.000Z')").run(A.configDir, 계정지문(A));
    db.close();
    return 파일;
  };
  const 열어 = (파일, fn) => { const db = new DatabaseSync(파일); try { return fn(db); } finally { db.close(); } };
  const 열있음 = 파일 => 열어(파일, db => db.prepare('PRAGMA table_info(active_pin)').all().some(c => c.name === 'pin_id'));

  const 파일 = 옛DB('r5.sqlite', true);
  const 앞 = 고정계정읽기(파일);
  assert.match(앞.pinId, /^legacy-v1db:[0-9a-f]{24}$/);
  assert.deepEqual(고정계정읽기(파일), 앞);
  assert.equal(열있음(파일), false, '읽기만 했는데 표를 바꿨다');

  assert.equal(고정계정저장(파일, B), false);
  assert.equal(열있음(파일), true);
  assert.equal(열어(파일, db => db.prepare('SELECT pin_id FROM active_pin').get().pin_id), 앞.pinId);
  assert.deepEqual(고정계정읽기(파일), 앞);

  assert.equal(고정계정지우기(파일, A, { 앞고정: 앞 }), true);
  assert.equal(고정계정저장(파일, A), true);
  const 새 = 고정계정읽기(파일);
  assert.notEqual(새.pinId, 앞.pinId);
  assert.equal(고정계정지우기(파일, A, { 앞고정: 앞 }), false);
  assert.deepEqual(고정계정읽기(파일), 새);

  // 열을 채우는 것과 지우는 것이 한 번에 일어나도(저장 없이 바로 지우기) 읽어 둔 세대로 지워진다.
  const 바로 = 옛DB('r5-del.sqlite', true);
  assert.equal(고정계정지우기(바로, A, { 앞고정: 고정계정읽기(바로) }), true);
  assert.equal(고정계정읽기(바로), null);

  const 빈 = 옛DB('r5-empty.sqlite', false);
  assert.equal(고정계정읽기(빈), null);
  assert.equal(고정계정저장(빈, B), true);
  assert.equal(고정계정읽기(빈).alias, 'b');
  assert.ok(고정계정읽기(빈).pinId);
  assert.ok(!fs.readdirSync(뿌리).some(f => f.endsWith('.sqlite.sqlite')));
});

test('고정 r7 P1 · 저장 트랜잭션 직전에 다른 워커가 같은 계정을 새 세대로 고정해도, 실행 중 한도 때 새 세대를 지우지 않는다', t => {
  const 판값 = 판(t, 두계정());
  돌리기(판값, { 계획: {} });
  const 세대1 = 고정읽기(판값);
  assert.equal(세대1.alias, 'aaa');
  const 방 = path.dirname(판값.bin);
  const 표식 = path.join(방, 'repin-before-save.json');
  const 다른워커 = path.join(방, 'repin-other-before.cjs');
  const 끼움 = path.join(방, 'repin-before-begin.cjs');
  fs.writeFileSync(다른워커, `${재고정글(판값, 표식)}재고정();\n`);
  // 워커가 1세대를 읽고 지시문을 보낸 뒤, 저장 트랜잭션(BEGIN IMMEDIATE)이 시작되기 직전에 다른 프로세스가 2세대로 갈아 끼운다.
  fs.writeFileSync(끼움, `const { DatabaseSync } = require('node:sqlite'); const 원래 = DatabaseSync.prototype.exec; let 했음 = false;
DatabaseSync.prototype.exec = function (sql) {
  if (sql === 'BEGIN IMMEDIATE' && !했음) {
    했음 = true;
    require('child_process').spawnSync(process.execPath, [${JSON.stringify(다른워커)}], { env: { ...process.env, NODE_OPTIONS: '' }, stdio: 'ignore' });
  }
  return 원래.call(this, sql);
};
`);
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'limit' }, 환경: 끼우기(끼움), 고정유지: true });
  const 표 = JSON.parse(fs.readFileSync(표식, 'utf8'));
  assert.equal(표.앞.pinId, 세대1.pinId);
  assert.ok(표.지움 && 표.저장);
  assert.notEqual(표.뒤.pinId, 세대1.pinId);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa', 'claude-bbb']);
  assert.ok(!/고정 계정 설정/.test(r.stderr), r.stderr);
  const 남음 = 고정읽기(판값);
  assert.ok(남음, '새 세대 고정을 지웠다');
  assert.deepEqual({ ...남음, updatedAt: '' }, { ...표.뒤, updatedAt: '' }, '저장 직전 다른 워커가 만든 새 세대를 넘겨받아 지웠다');
});
// ── 서버 우선 라우팅 ── 네트워크 · SSH를 한 번도 부르지 않는다(원격 · 일꾼 서버 · 이 PC 실행은 모두 가짜로 넣는다).
const 오푸스워커 = require(워커);
const 원격본 = require('../tools/원격오푸스워커.js');

function git돌리기(cwd, args) {
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[k];
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

/** 커밋 하나와 origin을 가진 임시 저장소. origin이 null이면 origin을 두지 않는다. */
function 저장소만들기(t, origin = 'https://github.com/unmet23-lab/synk-appsscript.git') {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-route-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  git돌리기(뿌리, ['init', '-q']);
  fs.writeFileSync(path.join(뿌리, 'a.txt'), 'a');
  git돌리기(뿌리, ['add', 'a.txt']);
  git돌리기(뿌리, ['commit', '-q', '-m', 'init']);
  if (origin) git돌리기(뿌리, ['remote', 'add', 'origin', origin]);
  return 뿌리;
}

/** 가짜 원격 · 일꾼 서버 · 이 PC 실행을 꾸린다. 원격답(argv, env, 덧)이 원격.실행의 동작이다. */
function 라우팅판({ 주소 = '1.2.3.4', 원격답 = async () => 0, 로컬답 = 0 } = {}) {
  const 기록 = { 원격: [], 주소: [], 로컬: [] };
  const 원격 = { ...원격본, 실행: async (argv, env, 덧) => { 기록.원격.push({ argv, env, 덧 }); return 원격답(argv, env, 덧); } };
  const 일꾼서버 = { 서버이름: 'synk-worker-1', 주소얻기: async o => { 기록.주소.push(o); return typeof 주소 === 'function' ? 주소(o) : 주소; } };
  const 실행로컬 = async (옵션, 원래, env) => { 기록.로컬.push({ 옵션, 원래, env }); return 로컬답; };
  return { 기록, 덧: { 원격, 일꾼서버, 실행로컬, 열쇠있음: () => true, 원래글: '라우팅 지시' } };
}

/** stderr에 쓴 글을 모은다. */
async function stderr잡기(fn) {
  const 본 = process.stderr.write;
  let 글 = '';
  process.stderr.write = (d, ...rest) => { 글 += String(d); const cb = rest.find(x => typeof x === 'function'); if (cb) cb(); return true; };
  try { return { 값: await fn(), 글 }; } finally { process.stderr.write = 본; }
}

test('라우팅 · 원격모드판정 차례: --로컬 > --원격 > SYNK_OPUS_LOCAL=1 > SYNK_OPUS_REMOTE > auto', () => {
  const 판정 = 오푸스워커.원격모드판정;
  assert.equal(판정({ 로컬: true, 원격: true }, { SYNK_OPUS_REMOTE: '1' }), 'local');
  assert.equal(판정({ 원격: true }, { SYNK_OPUS_LOCAL: '1' }), 'remote');
  assert.equal(판정({}, { SYNK_OPUS_LOCAL: ' 1 ', SYNK_OPUS_REMOTE: 'on' }), 'local');
  assert.equal(판정({}, { SYNK_OPUS_LOCAL: '0', SYNK_OPUS_REMOTE: '1' }), 'remote');
  for (const v of ['0', 'false', 'OFF', ' off ']) assert.equal(판정({}, { SYNK_OPUS_REMOTE: v }), 'local', v);
  for (const v of ['1', 'TRUE', 'on']) assert.equal(판정({}, { SYNK_OPUS_REMOTE: v }), 'remote', v);
  for (const v of ['', 'auto', 'whatever']) assert.equal(판정({}, { SYNK_OPUS_REMOTE: v }), 'auto', v);
  assert.equal(판정({}, {}), 'auto');
});

test('라우팅 · --로컬 --원격을 함께 주면 종료 2, --지시문 --로컬은 파일 이름, -- --로컬은 claude 인자로 남는다', async () => {
  const 판값 = 라우팅판();
  const 둘 = await stderr잡기(() => 오푸스워커.실행(['--로컬', '--원격'], {}, 판값.덧));
  assert.equal(둘.값, 2);
  assert.match(둘.글, /--로컬과 --원격은 함께 쓸 수 없다/);
  assert.equal(await 오푸스워커.실행(['--지시문', '--로컬'], { SYNK_OPUS_REMOTE: '0' }, 판값.덧), 0);
  assert.equal(await 오푸스워커.실행(['--', '--로컬'], { SYNK_OPUS_REMOTE: 'off' }, 판값.덧), 0);
  assert.equal(판값.기록.로컬[0].옵션.지시문, '--로컬');
  assert.equal(판값.기록.로컬[0].옵션.로컬, false);
  assert.deepEqual(판값.기록.로컬[1].옵션.넘길, ['--로컬']);
  assert.equal(판값.기록.로컬[1].옵션.로컬, false);
  assert.equal(판값.기록.원격.length + 판값.기록.주소.length, 0);
});

test('라우팅 · 기본인자조립은 --로컬 · --원격을 빼고 나머지를 원격 인자로 옮긴다', () => {
  assert.deepEqual(오푸스워커.기본인자조립({ model: 'm', 지시문: null, 작업폴더: null, 소진포함: false, 넘길: [] }), ['--model', 'm']);
  assert.deepEqual(오푸스워커.기본인자조립({ model: 'm', 지시문: 'p.md', 작업폴더: 'w', 소진포함: true, 넘길: ['--add-dir', 'x'], 로컬: true }),
    ['--model', 'm', '--지시문', 'p.md', '--작업폴더', 'w', '--100포함', '--', '--add-dir', 'x']);
});

test('라우팅 · 우리저장소인가는 우리 저장소의 https · git@ 꼴과 대소문자 변형만 받는다', () => {
  const 됨 = ['https://github.com/unmet23-lab/synk-appsscript', 'https://github.com/unmet23-lab/synk-appsscript.git', 'https://github.com/unmet23-lab/synk-appsscript/',
    'git@github.com:unmet23-lab/synk-appsscript.git', 'ssh://git@github.com/unmet23-lab/synk-appsscript.git', 'https://GitHub.com/Unmet23-Lab/SYNK-AppsScript.git',
    'https://user:tok@github.com/unmet23-lab/synk-appsscript.git'];
  for (const u of 됨) assert.equal(오푸스워커.우리저장소인가(u), true, u);
  const 안됨 = ['https://github.com/someone/synk-appsscript.git', 'https://github.com/unmet23-lab/synk-appsscript-fork.git', 'git@gitlab.com:unmet23-lab/synk-appsscript.git',
    'https://github.com.evil.example/unmet23-lab/synk-appsscript.git', 'http://github.com/unmet23-lab/synk-appsscript.git', '', null, 'D:/repo'];
  for (const u of 안됨) assert.equal(오푸스워커.우리저장소인가(u), false, String(u));
});

test('라우팅 auto · 켜진 서버면 --로컬대체 · 잠금 30초(축 2 · SYNK_LOAD_GUARD=off면 5초) · 받은 주소 · 원래 지시 · 로컬실행 콜백을 넘기고 그 종료 코드를 낸다', async t => {
  const 뿌리 = 저장소만들기(t);
  const 판값 = 라우팅판();
  const r = await stderr잡기(() => 오푸스워커.실행(['--model', 'm', '--작업폴더', 뿌리], {}, 판값.덧));
  assert.equal(r.값, 0);
  assert.match(r.글, /일꾼 서버\(synk-worker-1\)가 켜져 있어 원격으로 실행한다/);
  assert.equal(판값.기록.주소.length, 1);
  const { signal: 조회신호, ...조회옵션 } = 판값.기록.주소[0];
  assert.deepEqual(조회옵션, { 켜기: false, 최대기다림초: 20 });
  assert.ok(조회신호 instanceof AbortSignal);
  assert.equal(조회신호.aborted, false, '켜진 서버를 받으면 조회를 끊지 않는다');
  assert.equal(판값.기록.원격.length, 1);
  const { argv, 덧 } = 판값.기록.원격[0];
  assert.deepEqual(argv, ['--로컬대체', '--model', 'm', '--작업폴더', 뿌리]);
  assert.equal(덧.잠금대기초, 30);
  assert.equal(덧.원래글, '라우팅 지시');
  assert.equal(typeof 덧.로컬실행, 'function');
  assert.equal(await 덧.일꾼서버.주소얻기({ 켜기: true }), '1.2.3.4');
  assert.equal(판값.기록.주소.length, 1, '다시 켜거나 다시 묻지 않고 받은 주소를 쓴다');
  assert.deepEqual(판값.기록.로컬, []);
});

test('라우팅 auto · 서버 꺼짐 · 확인 예외 · 확인 시간 초과면 원격을 부르지 않고 이 PC에서 돈다(늦은 거절도 흘리지 않는다)', async t => {
  const 뿌리 = 저장소만들기(t);
  const 흘림 = [];
  const 받기 = e => 흘림.push(e);
  process.on('unhandledRejection', 받기);
  t.after(() => process.off('unhandledRejection', 받기));
  // 늦은 거절은 손으로 낸다 — 이 PC 실행이 불린 때 아직 거절되지 않았어야 하고(시간 초과로 넘어갔다), 거절된 뒤에도 흘리지 않아야 한다.
  let 늦은거절 = null, 늦은거절발생 = false;
  const 경우 = [
    [null, /꺼져 있다/],
    [() => { throw new Error('토큰 없음'); }, /토큰 없음/],
    [() => Promise.reject(new Error('API 거절')), /API 거절/],
    [() => new Promise((_, rej) => { 늦은거절 = () => { 늦은거절발생 = true; rej(new Error('늦은 거절')); }; }), /답이 없다/, true],
  ];
  for (const [주소, 까닭, 늦음] of 경우) {
    let 로컬때거절 = null;
    const 판값 = 라우팅판({ 주소: o => (typeof 주소 === 'function' ? 주소(o) : 주소) });
    const 로컬 = 판값.덧.실행로컬;
    const r = await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...판값.덧, 프로브상한ms: 30, 실행로컬: (...x) => { 로컬때거절 = 늦은거절발생; return 로컬(...x); } }));
    assert.equal(r.값, 0);
    if (늦음) {
      assert.equal(로컬때거절, false, '늦은 거절을 기다린 뒤에야 이 PC로 넘어갔다');
      assert.equal(typeof 늦은거절, 'function');
      늦은거절();
    }
    assert.match(r.글, /일꾼 서버가 꺼져 있거나 닿지 않아 이 PC에서 실행한다/);
    assert.match(r.글, 까닭);
    assert.equal(판값.기록.주소.length, 1);
    assert.deepEqual(판값.기록.원격, []);
    assert.equal(판값.기록.로컬.length, 1);
    assert.equal(판값.기록.로컬[0].원래, '라우팅 지시');
  }
  await new Promise(r => setTimeout(r, 50));
  assert.equal(늦은거절발생, true);
  assert.deepEqual(흘림, []);
});

test('라우팅 auto · 영영 답하지 않는 서버 확인(활성 핸들 없음)도 시간 초과 뒤 이 PC에서 끝나고, 프로세스가 먼저 빠지지 않는다', async t => {
  const 뿌리 = 저장소만들기(t);
  const 판값 = 라우팅판({ 주소: () => new Promise(() => {}) });
  const r = await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...판값.덧, 프로브상한ms: 30 }));
  assert.equal(r.값, 0);
  assert.match(r.글, /답이 없다/);
  assert.equal(판값.기록.로컬.length, 1);
  assert.deepEqual(판값.기록.원격, []);
  // 시험 실행기의 핸들이 없는 자식 프로세스에서도 타이머가 프로세스를 붙잡아 이 PC 실행까지 간다(unref면 종료 0으로 조용히 빠진다).
  const 글 = `const w = require(${JSON.stringify(워커)}); const 원격 = require(${JSON.stringify(path.join(__dirname, '..', 'tools', '원격오푸스워커.js'))});
    w.실행(['--작업폴더', ${JSON.stringify(뿌리)}], {}, { 원격, 열쇠있음: () => true, 원래글: '지시',
      일꾼서버: { 서버이름: 'synk-worker-1', 주소얻기: () => new Promise(() => {}) }, 프로브상한ms: 30,
      실행로컬: async () => { process.stdout.write('로컬실행'); return 7; } }).then(c => { process.exitCode = c; });`;
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const 자식 = spawnSync(process.execPath, ['-e', 글], { env, encoding: 'utf8', timeout: 30000 });
  assert.equal(자식.stdout, '로컬실행', 자식.stderr);
  assert.equal(자식.status, 7, 자식.stderr);
});

test('라우팅 auto · 확인 시간 초과면 주소얻기에 넘긴 signal을 중단하고, 실패 · 꺼짐에도 끝난 뒤 중단한다', async t => {
  const 뿌리 = 저장소만들기(t);
  const 받은 = [];
  const 판값 = 라우팅판({ 주소: o => { 받은.push(o.signal); return new Promise(() => {}); } });
  const r = await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...판값.덧, 프로브상한ms: 30 }));
  assert.equal(r.값, 0);
  assert.match(r.글, /답이 없다/);
  assert.equal(받은.length, 1);
  assert.ok(받은[0] instanceof AbortSignal);
  assert.equal(받은[0].aborted, true);
  for (const 답 of [null, () => Promise.reject(new Error('API 거절'))]) {
    const 신호들 = [];
    const 판 = 라우팅판({ 주소: o => { 신호들.push(o.signal); return typeof 답 === 'function' ? 답() : 답; } });
    await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...판.덧, 프로브상한ms: 1000 }));
    assert.equal(신호들[0].aborted, true);
  }
});

test('라우팅 auto · signal을 존중하는 느린 확인(5초)에 상한 30ms면 자식 프로세스가 이 PC 실행 뒤 곧바로(1초 안) 끝난다', async t => {
  const 뿌리 = 저장소만들기(t);
  const 글 = `const w = require(${JSON.stringify(워커)}); const 원격 = require(${JSON.stringify(path.join(__dirname, '..', 'tools', '원격오푸스워커.js'))});
    let 울림 = false;
    const 느린 = ({ signal }) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => { 울림 = true; resolve('1.2.3.4'); }, 5000);
      signal?.addEventListener('abort', () => { clearTimeout(timer); const e = new Error('중단'); e.name = 'AbortError'; reject(e); }, { once: true });
    });
    const 시작 = Date.now();
    w.실행(['--작업폴더', ${JSON.stringify(뿌리)}], {}, { 원격, 열쇠있음: () => true, 원래글: '지시',
      일꾼서버: { 서버이름: 'synk-worker-1', 주소얻기: 느린 }, 프로브상한ms: 30,
      실행로컬: async () => { process.stdout.write('로컬실행'); return 7; } }).then(c => { process.exitCode = c; });
    process.on('exit', () => process.stderr.write('걸린ms=' + (Date.now() - 시작) + ' 울림=' + 울림));`;
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  // 5초 타이머를 기다리지 않았는지는 타이머가 울리지 않은 채 끝났는지로 늘 본다(타이머가 살아 있으면 울린 뒤에야 끝난다).
  // 1초는 한가한 PC의 목표라 못 채웠을 때만 측정 앞, 동안, 뒤의 부하로 판정한다(tests/_부하판정.cjs). 12-17 CPU 100%인 PC에서 2.3초가 걸렸다.
  const 부하 = loadWatch();
  const 자식 = spawnSync(process.execPath, ['-e', 글], { env, encoding: 'utf8', timeout: 30000 });
  assert.equal(자식.stdout, '로컬실행', 자식.stderr);
  assert.equal(자식.status, 7, 자식.stderr);
  const 걸린 = Number((자식.stderr.match(/걸린ms=(\d+)/) || [])[1]);
  assert.ok(Number.isFinite(걸린), 자식.stderr);
  assert.match(자식.stderr, /울림=false/, `5초 타이머가 울리기 전에 끝나야 한다: ${자식.stderr}`);
  if (걸린 >= 1000 && 부하.skipIfLoaded(t, `자식이 끝나는 시간(${걸린}ms < 1000)`)) return;
  assert.ok(걸린 < 1000, `5초 타이머를 기다리지 않아야 한다: ${자식.stderr}`);
});

test('라우팅 auto · --resume · SYNK_일꾼=끔 · 열쇠 없음 · 비 git · 다른 origin · 긴 인자 · 큰 미커밋 변경은 서버를 묻지 않고 이 PC에서 돈다', async t => {
  const 좋은 = 저장소만들기(t);
  const 남의 = 저장소만들기(t, 'https://github.com/someone/synk-appsscript.git');
  const 없는 = 저장소만들기(t, null);
  const 비git = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-route-nogit-'));
  t.after(() => fs.rmSync(비git, { recursive: true, force: true }));
  const 큰 = 저장소만들기(t);
  fs.writeFileSync(path.join(큰, 'new.txt'), 'x'.repeat(100));
  const 경우 = [
    ['--resume', ['--작업폴더', 좋은, '--', '--resume', 'sess-1'], {}, {}, /--resume 세션은 이 PC에서 실행한다/],
    ['SYNK_일꾼=끔', ['--작업폴더', 좋은], { SYNK_일꾼: '끔' }, {}, /SYNK_일꾼=끔 · 이 PC에서 실행한다/],
    ['열쇠 없음', ['--작업폴더', 좋은], {}, { 열쇠있음: () => false }, /일꾼 서버 열쇠가 없어 이 PC에서 실행한다/],
    ['비 git', ['--작업폴더', 비git], {}, {}, /git 저장소가 아니라 이 PC에서 실행한다/],
    ['다른 origin', ['--작업폴더', 남의], {}, {}, /일꾼 서버 대상 저장소가 아니라 이 PC에서 실행한다/],
    ['origin 없음', ['--작업폴더', 없는], {}, {}, /일꾼 서버 대상 저장소가 아니라 이 PC에서 실행한다/],
    ['긴 인자', ['--작업폴더', 좋은, '--', '--append-system-prompt', 'x'.repeat(9000)], {}, {}, /인자가 원격 명령 한도를 넘어 이 PC에서 실행한다/],
    ['큰 미커밋', ['--작업폴더', 큰], {}, { 미커밋한도: { 전체최대: 50 } }, /미커밋 변경이 .*MiB를 넘는다 · 이 PC에서 실행한다/],
  ];
  for (const [이름, argv, env, 덧더, 글꼴] of 경우) {
    const 판값 = 라우팅판();
    const r = await stderr잡기(() => 오푸스워커.실행(argv, env, { ...판값.덧, ...덧더 }));
    assert.equal(r.값, 0, 이름);
    assert.match(r.글, 글꼴, 이름);
    assert.deepEqual(판값.기록.주소, [], `${이름}: 서버를 물었다`);
    assert.deepEqual(판값.기록.원격, [], `${이름}: 원격을 불렀다`);
    assert.equal(판값.기록.로컬.length, 1, 이름);
  }
});

test('라우팅 · 미커밋용량초과는 보낼 파일만 세고, git을 읽지 못하면 초과로 본다', t => {
  const 뿌리 = 저장소만들기(t);
  fs.mkdirSync(path.join(뿌리, 'node_modules'));
  fs.writeFileSync(path.join(뿌리, 'node_modules', 'big.js'), 'x'.repeat(500));
  fs.writeFileSync(path.join(뿌리, '.env'), 'x'.repeat(500));
  fs.writeFileSync(path.join(뿌리, 'a.txt'), 'y'.repeat(40));
  assert.deepEqual(오푸스워커.미커밋용량초과(뿌리, 원격본, { 파일최대: 100, 전체최대: 50 }), { 초과: false, 까닭: null }, 'node_modules · .env는 세지 않는다');
  // 보낼 파일 하나가 파일최대를 넘으면 서버에서 빠지므로 곧바로 초과다.
  fs.writeFileSync(path.join(뿌리, 'huge.bin'), 'x'.repeat(500));
  const 큰파일 = 오푸스워커.미커밋용량초과(뿌리, 원격본, { 파일최대: 100, 전체최대: 5000 });
  assert.equal(큰파일.초과, true);
  assert.match(큰파일.까닭, /미커밋 파일이 .*MiB를 넘는다\(huge\.bin\)/);
  fs.rmSync(path.join(뿌리, 'huge.bin'));
  fs.writeFileSync(path.join(뿌리, 'b.txt'), 'z'.repeat(20));
  assert.equal(오푸스워커.미커밋용량초과(뿌리, 원격본, { 파일최대: 100, 전체최대: 50 }).초과, true);
  const 비git = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-route-nogit-'));
  t.after(() => fs.rmSync(비git, { recursive: true, force: true }));
  assert.deepEqual(오푸스워커.미커밋용량초과(비git, 원격본), { 초과: true, 까닭: '미커밋 상태를 읽지 못했다' });
});

test('라우팅 · 미커밋용량초과는 git rm --cached로 두 번 나오는 경로를 한 번만 센다', t => {
  const 뿌리 = 저장소만들기(t);
  fs.writeFileSync(path.join(뿌리, 'c.txt'), 'c'.repeat(40));
  git돌리기(뿌리, ['add', 'c.txt']);
  git돌리기(뿌리, ['commit', '-q', '-m', 'c']);
  git돌리기(뿌리, ['rm', '-q', '--cached', 'c.txt']);
  const 상태 = git돌리기(뿌리, ['status', '--porcelain=v1', '--untracked-files=all']);
  assert.match(상태, /^D  c\.txt$/m);
  assert.match(상태, /^\?\? c\.txt$/m);
  assert.deepEqual(오푸스워커.미커밋용량초과(뿌리, 원격본, { 파일최대: 100, 전체최대: 50 }), { 초과: false, 까닭: null });
});

test('라우팅 auto · 원격 사전 확인이 던져도 종료 2로 죽지 않고 이 PC에서 돈다', async t => {
  const 뿌리 = 저장소만들기(t);
  const 판값 = 라우팅판();
  const 원격 = { ...판값.덧.원격, 저장소자리: () => { throw new Error('저장소 읽기 터짐'); } };
  const r = await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...판값.덧, 원격 }));
  assert.equal(r.값, 0);
  assert.match(r.글, /원격 사전 확인 실패\(저장소 읽기 터짐\) · 이 PC에서 실행한다/);
  assert.deepEqual(판값.기록.주소, []);
  assert.deepEqual(판값.기록.원격, []);
  assert.equal(판값.기록.로컬.length, 1);
  assert.equal(판값.기록.로컬[0].원래, '라우팅 지시');
});

test('라우팅 auto · 실제 원격오푸스워커.실행이 지시문 전에 서버를 못 쓰면 --로컬대체로 이 PC 실행을 부른다(네트워크 · SSH 0회)', async t => {
  const 뿌리 = 저장소만들기(t);
  const 로컬 = [];
  let ssh부름 = 0;
  const 일꾼서버 = { 서버이름: 'synk-worker-1', 주소얻기: async () => '1.2.3.4', ssh인자: () => { ssh부름++; return []; } };
  const r = await stderr잡기(() => 오푸스워커.실행(['--model', 'm', '--작업폴더', 뿌리], {}, {
    원격: 원격본, 일꾼서버, 열쇠있음: () => true, 원래글: '라우팅 지시',
    원격덧: { 열쇠있음: () => false, ssh실행: async () => { ssh부름++; throw new Error('ssh를 불렀다'); }, ssh스폰: () => { ssh부름++; throw new Error('ssh를 불렀다'); } },
    실행로컬: async (옵션, 원래) => { 로컬.push({ 옵션, 원래 }); return 0; },
  }));
  assert.equal(r.값, 0, r.글);
  assert.match(r.글, /일꾼 서버\(synk-worker-1\)가 켜져 있어 원격으로 실행한다/);
  assert.match(r.글, /서버를 쓰지 못해 이 PC에서 돈다/);
  assert.equal(ssh부름, 0);
  assert.equal(로컬.length, 1);
  assert.equal(로컬[0].원래, '라우팅 지시');
  assert.equal(로컬[0].옵션.model, 'm');
});

test('라우팅 auto · 원격이 지시문 전에 로컬실행을 부르면 이 PC에서 끝내고, 종료 1 · 3은 이 PC에서 다시 돌리지 않는다', async t => {
  const 뿌리 = 저장소만들기(t);
  const 넘김 = 라우팅판({ 원격답: async (argv, env, 덧) => 덧.로컬실행() });
  const r = await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, 넘김.덧));
  assert.equal(r.값, 0);
  assert.equal(넘김.기록.원격.length, 1);
  assert.equal(넘김.기록.로컬.length, 1);
  assert.equal(넘김.기록.로컬[0].원래, '라우팅 지시');
  for (const 코드 of [1, 3]) {
    const 판값 = 라우팅판({ 원격답: async () => 코드 });
    const q = await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, 판값.덧));
    assert.equal(q.값, 코드);
    assert.deepEqual(판값.기록.로컬, [], `종료 ${코드}인데 이 PC에서 다시 돌았다`);
  }
  // 원격이 던져도 감싸서 이 PC로 넘기지 않는다.
  const 던짐 = 라우팅판({ 원격답: async () => { throw new Error('원격 터짐'); } });
  await assert.rejects(stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, 던짐.덧)), /원격 터짐/);
  assert.deepEqual(던짐.기록.로컬, []);
});

test('라우팅 --원격 · SYNK_OPUS_REMOTE=1은 서버를 미리 묻지 않고 --로컬대체 없이 원격에 맡긴다', async () => {
  for (const [argv, env] of [[['--원격', '--model', 'm'], {}], [['--model', 'm'], { SYNK_OPUS_REMOTE: 'true' }]]) {
    const 판값 = 라우팅판({ 원격답: async () => 3 });
    assert.equal(await 오푸스워커.실행(argv, env, { ...판값.덧, 열쇠있음: () => false }), 3);
    assert.deepEqual(판값.기록.주소, []);
    assert.deepEqual(판값.기록.로컬, []);
    assert.equal(판값.기록.원격.length, 1);
    const { argv: 원격인자, 덧 } = 판값.기록.원격[0];
    assert.deepEqual(원격인자, ['--model', 'm']);
    assert.equal(덧.원래글, '라우팅 지시');
    assert.equal(덧.로컬실행, undefined);
    assert.equal(덧.잠금대기초, undefined);
  }
});

test('라우팅 · --로컬 · SYNK_OPUS_LOCAL=1 · SYNK_OPUS_REMOTE=0 · 시험 환경은 원격과 서버를 전혀 부르지 않는다', async () => {
  const 경우 = [[['--로컬'], {}], [[], { SYNK_OPUS_LOCAL: '1' }], [[], { SYNK_OPUS_REMOTE: '0' }]];
  for (const [argv, env] of 경우) {
    const 판값 = 라우팅판();
    const r = await stderr잡기(() => 오푸스워커.실행(argv, env, 판값.덧));
    assert.equal(r.값, 0);
    assert.equal(r.글, '');
    assert.deepEqual(판값.기록.주소, []);
    assert.deepEqual(판값.기록.원격, []);
    assert.equal(판값.기록.로컬.length, 1);
  }
  // 원격을 넣지 않은 시험 환경(NODE_TEST_CONTEXT · SYNK_CLAUDE_BIN)의 auto는 말없이 이 PC에서 돈다.
  for (const env of [{ NODE_TEST_CONTEXT: 'child' }, { SYNK_CLAUDE_BIN: 'x.js' }]) {
    const 판값 = 라우팅판();
    const { 원격: _원격, ...덧 } = 판값.덧;
    const r = await stderr잡기(() => 오푸스워커.실행([], env, 덧));
    assert.equal(r.값, 0);
    assert.equal(r.글, '');
    assert.deepEqual(판값.기록.주소, []);
    assert.equal(판값.기록.로컬.length, 1);
  }
});

// ── 공유 임대 회차(2026-12-10 핵심 검수 GA1 · GA6 · A1) — 구독차례돌리기를 이 프로세스 안에서 돌려 장부 조회와 트랜잭션 사이에 끼어든다 ──
function 안환경(판값, 환경 = {}) {
  const 바탕 = { ...process.env, ...판값.홈환경 };
  for (const k of ['CLAUDE_CONFIG_DIR', 'SYNK_CLAUDE_NO_ROTATE', 'SYNK_OPUS_WORKER_STATE', 'SYNK_OPUS_LOCAL', 'SYNK_OPUS_REMOTE', 'SYNK_OPUS_NO_LEASE',
    'SYNK_OPUS_PARENT_LEASE_KEY', 'SYNK_OPUS_PARENT_LEASE_ID', 'SYNK_OPUS_SHARE_MAX', 'SYNK_OPUS_SHARE_UNDER', 'SYNK_OPUS_LEASE_POLL_MS']) delete 바탕[k];
  return { ...바탕, SYNK_CLAUDE_BIN: 판값.bin, SYNK_CLAUDE_SUBS_DIR: 판값.subs, FAKE_CLAUDE_PLAN: '{}', FAKE_CLAUDE_AUTH: '{}', FAKE_CLAUDE_INIT: '{}', FAKE_CLAUDE_USAGE: '{}',
    FAKE_CLAUDE_LOG: 판값.log, FAKE_CLAUDE_EMAIL: 'base@example.com', SYNK_OPUS_LEASE_WAIT_SEC: '0', ...환경 };
}
async function 안에서돌리기(env, { 임대감싸기 = x => x } = {}) {
  const 모듈 = require(워커);
  const 옵션 = 모듈.인자읽기(['--model', 'claude-haiku-test']);
  fs.rmSync(env.FAKE_CLAUDE_LOG, { force: true });
  const 글 = [];
  const 원래err = process.stderr.write, 원래out = process.stdout.write;
  process.stderr.write = (s, ..._rest) => { 글.push(String(s)); return true; };
  process.stdout.write = function (s, ...rest) { if (typeof s === 'string' && s.startsWith('답:')) { 글.push(`[stdout] ${s}`); return true; } return 원래out.call(this, s, ...rest); };
  let code;
  const 시작 = Date.now();
  try {
    code = await 모듈.구독차례돌리기(옵션, '원래 지시: 일을 해라', env, [], { 일했음: false, 앞글: '' }, {}, new Set(),
      { 임대준비: (db, e) => 임대감싸기(모듈.로컬임대준비(db, e), db) });
  } finally { process.stderr.write = 원래err; process.stdout.write = 원래out; }
  const 모두 = fs.existsSync(env.FAKE_CLAUDE_LOG) ? fs.readFileSync(env.FAKE_CLAUDE_LOG, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  return { code, stderr: 글.join(''), 걸림: Date.now() - 시작, 부름: 모두.filter(c => !c.auth && c.지시문 != null) };
}
const 폴더계정 = (판값, 폴더, 사용률 = null) => ({ 이름: 폴더.replace(/^claude-/, ''), configDir: path.join(판값.subs, 'accounts', 폴더), 사용률 });

test('GA1 · 공유 차례는 남은 후보 전체를 한 트랜잭션에 넘겨, 같이쓸차례 조회 직후 풀린 빈 bbb를 aaa 공유 대신 단독으로 빌려 돈다', async t => {
  const 임대 = require('../tools/lib/계정임대.cjs');
  const 판값 = 판(t, 두계정());
  const env = 안환경(판값);
  const db = require(워커).임대DB경로결정(env);
  assert.ok(db);
  const a쥔 = 임대.계정임대잡기(db, { 후보목록: [폴더계정(판값, 'claude-aaa')], 작업ID: 'local-other-a' });
  const b쥔 = 임대.계정임대잡기(db, { 후보목록: [폴더계정(판값, 'claude-bbb')], 작업ID: 'local-other-b' });
  // 기본 로그인은 원격이 쥐어 같이 쓸 수도 없다.
  const d쥔 = 임대.계정임대잡기(db, { 후보목록: [{ 이름: '기본', configDir: null }], 작업ID: 'c-other-d', 슬롯: 1 });
  assert.ok(a쥔.계정 && b쥔.계정 && d쥔.계정);
  let 본차례 = null;
  const r = await 안에서돌리기(env, { 임대감싸기: 임대값 => {
    const 원래 = 임대값.같이쓸차례;
    임대값.같이쓸차례 = 계정들 => {
      const 차례 = 원래(계정들);
      본차례 = 차례.map(a => a.이름);
      // 조회 직후 · 트랜잭션 직전에 bbb가 반납된다.
      임대.계정임대풀기(db, b쥔.열쇠, b쥔.leaseId);
      return 차례;
    };
    return 임대값;
  } });
  try {
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(본차례, ['aaa', 'bbb'], '조회 시점에는 둘 다 쥐어 aaa가 맨 앞이었다');
    assert.deepEqual(r.부름.map(c => c.누구), ['claude-bbb'], r.stderr);
    assert.ok(!/같이 씀/.test(r.stderr), `빈 bbb를 두고 aaa에 끼어들었다: ${r.stderr}`);
    assert.equal(임대.임대행읽기(db).filter(x => x.account_key === a쥔.열쇠).length, 1, 'aaa에 공유 임대를 찍었다');
  } finally {
    임대.계정임대풀기(db, a쥔.열쇠, a쥔.leaseId);
    임대.계정임대풀기(db, d쥔.열쇠, d쥔.leaseId);
  }
});

test('GA6 · 모두 쥐어 건너뛴 뒤 같이쓸차례의 장부 조회가 SQLite 오류면 기다리지 않고 장부 오류로 종료 1', async t => {
  const 임대 = require('../tools/lib/계정임대.cjs');
  const 판값 = 판(t, 두계정());
  const env = 안환경(판값, { SYNK_OPUS_LEASE_WAIT_SEC: '30', SYNK_OPUS_LEASE_POLL_MS: '60000' });
  const db = require(워커).임대DB경로결정(env);
  임대.계정임대잡기(db, { 후보목록: [폴더계정(판값, 'claude-aaa')], 작업ID: 'local-other-a' });
  임대.계정임대잡기(db, { 후보목록: [폴더계정(판값, 'claude-bbb')], 작업ID: 'local-other-b' });
  임대.계정임대잡기(db, { 후보목록: [{ 이름: '기본', configDir: null }], 작업ID: 'c-other-d', 슬롯: 1 });
  let 불림 = 0;
  const r = await 안에서돌리기(env, { 임대감싸기: 임대값 => {
    const 원래 = 임대값.같이쓸차례;
    임대값.같이쓸차례 = 계정들 => { 불림++; fs.writeFileSync(db, 'not a database '.repeat(512)); return 원래(계정들); };
    return 임대값;
  } });
  assert.equal(불림, 1);
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(r.부름, []);
  assert.match(r.stderr, /계정 임대 장부를 읽지 못해 .* 임대 없이 돌지 않는다/);
  assert.ok(!/빌려 쓰는 중이라 쓰지 못했다|다시 본다/.test(r.stderr), `장부 오류를 점유로 오인했다: ${r.stderr}`);
  assert.ok(r.걸림 < 20000, `기다렸다(${r.걸림}ms)`);
});

test('A1 · 단독 설정(SYNK_OPUS_SHARE_MAX=1) 자식은 부모가 다른 로컬 회차와 같이 쓰는 유일 계정을 기다리지 않고 SELF_PARENT_LEASE_DEADLOCK으로 곧바로 끝난다', async t => {
  const 임대 = require('../tools/lib/계정임대.cjs');
  const 판값 = 판(t, 두계정());
  const aaa = path.join(판값.subs, 'accounts', 'claude-aaa');
  const 바탕 = 안환경(판값, { CLAUDE_CONFIG_DIR: aaa, SYNK_CLAUDE_NO_ROTATE: '1' });
  const db = require(워커).임대DB경로결정(바탕);
  assert.ok(db);
  const 부모 = 임대.계정임대잡기(db, { 후보목록: [폴더계정(판값, 'claude-aaa', 10)], 작업ID: 'local-parent' });
  const 남 = 임대.계정임대잡기(db, { 후보목록: [폴더계정(판값, 'claude-aaa', 10)], 작업ID: 'local-other', 공유: true });
  assert.ok(남.공유, '다른 로컬 회차가 부모 계정을 같이 쓰지 못했다');
  const env = { ...바탕, SYNK_OPUS_SHARE_MAX: '1', SYNK_OPUS_LEASE_WAIT_SEC: '30', SYNK_OPUS_LEASE_POLL_MS: '60000',
    SYNK_OPUS_PARENT_LEASE_KEY: 부모.열쇠, SYNK_OPUS_PARENT_LEASE_ID: 부모.leaseId };
  const r = await 안에서돌리기(env);
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(r.부름, []);
  assert.match(r.stderr, /SELF_PARENT_LEASE_DEADLOCK/);
  assert.ok(r.걸림 < 20000, `교착인데 기다렸다(${r.걸림}ms)`);
});

test('GA3 · GA6 · 놓기확인에서 임대격리표시가 보류실패(장부 · 보류 파일 이중 실패)로 던지면 임대를 놓지 않고 종료 1 오류로 멈춘다', async t => {
  const 임대 = require('../tools/lib/계정임대.cjs');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-dblfail-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const db = path.join(뿌리, 'opus-worker-active.sqlite');
  const 준비 = require(워커).로컬임대준비(db, { NODE_TEST_CONTEXT: '1' });
  t.after(() => 준비.끝());
  const 원래 = 임대.임대격리표시;
  임대.임대격리표시 = () => { const e = new Error('database is locked · 보류 격리 파일 기록도 실패(EACCES)'); e.code = 'ERR_SQLITE_ERROR'; e.보류실패 = true; throw e; };
  t.after(() => { 임대.임대격리표시 = 원래; });
  assert.equal(준비.빌리기({ 이름: 'aaa', configDir: path.join(뿌리, 'claude-aaa'), 사용률: 10 }), true);
  await assert.rejects(준비.놓기확인({ 남은: () => [{}], 끄기: async () => false, 남은PID: () => [4194301] }),
    e => e.종료코드 === 1 && e.code === 'QUARANTINE_RECORD_FAILED' && e.cause?.보류실패 === true);
  assert.equal(임대.임대행읽기(db).length, 1, '격리 기록을 못 남겼는데 임대를 놓았다');
  // 보류 파일만 남긴 보통 실패(보류실패 없음)는 예전처럼 격리로 넘긴다.
  임대.임대격리표시 = () => { throw new Error('database is locked'); };
  assert.equal(준비.빌리기({ 이름: 'bbb', configDir: path.join(뿌리, 'claude-bbb'), 사용률: 10 }), true);
  assert.equal(await 준비.놓기확인({ 남은: () => [{}], 끄기: async () => false, 남은PID: () => [4194302] }), '격리');
});

test('GA3 · GA6 · 첫 계정이 한도로 끝난 뒤 격리 기록이 이중 실패하면 구독차례돌리기는 다음 계정으로 넘어가지 않고 종료 1로 멈춘다', async t => {
  const 임대 = require('../tools/lib/계정임대.cjs');
  const 판값 = 판(t, 두계정());
  const env = 안환경(판값, { FAKE_CLAUDE_PLAN: JSON.stringify({ 'claude-aaa': 'limit', 'claude-bbb': 'ok' }) });
  const 원래 = 임대.임대격리표시;
  임대.임대격리표시 = () => { const e = new Error('database is locked · 보류 격리 파일 기록도 실패(EACCES)'); e.보류실패 = true; throw e; };
  t.after(() => { 임대.임대격리표시 = 원래; });
  let 오류 = null, r = null;
  try {
    r = await 안에서돌리기(env, { 임대감싸기: 임대값 => {
      // 본 실행 뒤 자식 종료를 확인하지 못한 경우를 만든다 — 실제 놓기확인의 격리 경로를 그대로 탄다.
      const 놓기확인 = 임대값.놓기확인;
      임대값.놓기확인 = () => 놓기확인({ 남은: () => [{}], 끄기: async () => false, 남은PID: () => [4194301] });
      return 임대값;
    } });
  } catch (e) { 오류 = e; }
  assert.ok(오류, `다음 계정으로 넘어갔다: ${r && r.stderr}`);
  assert.equal(오류.종료코드, 1);
  const 부름 = fs.readFileSync(env.FAKE_CLAUDE_LOG, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(c => !c.auth && c.지시문 != null);
  assert.deepEqual(부름.map(c => c.누구), ['claude-aaa'], '격리 기록 이중 실패 뒤 bbb를 돌렸다');
  const db = require(워커).임대DB경로결정(env);
  const 남은 = 임대.임대행읽기(db);
  t.after(() => { for (const x of 남은) 임대.계정임대풀기(db, x.account_key, x.lease_id); });
  assert.equal(남은.length, 1, 'aaa 임대를 놓았거나 bbb를 빌렸다');
});
