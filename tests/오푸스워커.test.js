'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 워커 = path.join(__dirname, '..', 'tools', '오푸스워커.js');

// 가짜 claude — CLAUDE_CONFIG_DIR 폴더 이름(없으면 default)으로 FAKE_CLAUDE_PLAN에서 할 일을 고르고, 부름마다 기록을 남긴다.
const 가짜claude = `
const fs = require('fs'); const path = require('path');
const 누구 = process.env.CLAUDE_CONFIG_DIR ? path.basename(process.env.CLAUDE_CONFIG_DIR) : 'default';
const 계획 = JSON.parse(process.env.FAKE_CLAUDE_PLAN || '{}');
const args = process.argv.slice(2);
if (args[0] === 'auth' && args[1] === 'status') {
  process.stdout.write(JSON.stringify({ loggedIn: true, email: process.env.FAKE_CLAUDE_EMAIL || null }));
  process.exit(0);
}
const 지시문 = fs.readFileSync(0, 'utf8');
fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ 누구, 지시문, args,
  키: Object.keys(process.env).filter(k => /^ANTHROPIC_(API_KEY|AUTH_TOKEN)$/i.test(k)) }) + '\\n');
const 줄 = o => process.stdout.write(JSON.stringify({ session_id: 'sess-' + 누구, ...o }) + '\\n');
const 할일 = 계획[누구] || 'ok';
줄({ type: 'system', subtype: 'init' });
if (할일 === 'tool-limit') {
  줄({ type: 'assistant', message: { content: [{ type: 'text', text: '파일을 고치는 중이다' }, { type: 'tool_use', name: 'Edit', input: {} }] } });
}
if (할일 === 'limit' || 할일 === 'tool-limit') {
  줄({ type: 'result', subtype: 'success', is_error: true, result: "You've hit your weekly limit · resets 5pm" });
  process.exit(1);
}
if (할일 === 'login') { 줄({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in · Please run /login' }); process.exit(1); }
if (할일 === 'error') { 줄({ type: 'result', subtype: 'error_during_execution', is_error: true, result: 'something broke' }); process.exit(5); }
줄({ type: 'assistant', message: { content: [{ type: 'text', text: '끝냈다' }] } });
줄({ type: 'result', subtype: 'success', is_error: false, result: '답:' + 누구 });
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

const 줄 = (folder, email, 사용률) => ({ service: 'claude', source: 'auto', folder, email, state: 'ok', live: { weekly: { usedPercent: 사용률 } } });

function 돌리기(판값, { 계획, email = 'base@example.com', 지시문 = '원래 지시: 일을 해라' }) {
  const env = { ...process.env, SYNK_CLAUDE_BIN: 판값.bin, SYNK_CLAUDE_SUBS_DIR: 판값.subs, FAKE_CLAUDE_PLAN: JSON.stringify(계획),
    FAKE_CLAUDE_LOG: 판값.log, FAKE_CLAUDE_EMAIL: email, ANTHROPIC_API_KEY: 'sk-ant-should-not-pass', ANTHROPIC_AUTH_TOKEN: 'tok' };
  delete env.CLAUDE_CONFIG_DIR;
  delete env.SYNK_CLAUDE_NO_ROTATE;
  const r = spawnSync(process.execPath, [워커, '--model', 'claude-haiku-test'], { input: 지시문, env, encoding: 'utf8' });
  const 부름 = fs.existsSync(판값.log) ? fs.readFileSync(판값.log, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [];
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, 부름 };
}

const 두계정 = () => ({ rows: [줄('claude-aaa', 'aaa@example.com', 10), 줄('claude-bbb', 'bbb@example.com', 20)], 폴더들: ['claude-aaa', 'claude-bbb'] });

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
});

test('한도 아닌 오류면 다음 계정으로 넘어가지 않고 자식 코드로 끝난다', t => {
  const 판값 = 판(t, 두계정());
  const r = 돌리기(판값, { 계획: { 'claude-aaa': 'error', 'claude-bbb': 'ok' } });
  assert.equal(r.code, 5);
  assert.deepEqual(r.부름.map(c => c.누구), ['claude-aaa']);
});

test('기본 로그인의 email이 보드에서 100%면 맨 뒤로 밀리고, 100% 계정도 지우지는 않는다', t => {
  const 판값 = 판(t, { rows: [줄('claude-aaa', 'aaa@example.com', 100), 줄('claude-bbb', 'bbb@example.com', 40), 줄('claude-ccc', 'base@example.com', 100)], 폴더들: ['claude-aaa', 'claude-bbb', 'claude-ccc'] });
  const r = 돌리기(판값, { 계획: { 'claude-bbb': 'limit', default: 'limit', 'claude-aaa': 'limit', 'claude-ccc': 'ok' } });
  assert.equal(r.code, 0, r.stderr);
  const 순서 = r.부름.map(c => c.누구);
  assert.equal(순서[0], 'claude-bbb');
  assert.deepEqual(순서.slice(1).sort(), ['claude-aaa', 'claude-ccc', 'default'].sort());
  assert.match(r.stderr, /계정 차례: bbb\(40%\) → /);
  assert.match(r.stderr, /기본\(base\)\(100%\)/);
});
