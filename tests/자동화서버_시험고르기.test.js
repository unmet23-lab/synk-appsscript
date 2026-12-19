'use strict';
// 서버 작업이 낸 변경에 어떤 시험을 고르고 어떻게 돌리는지 본다. 올리기 도구와 이름이 같은 가짜 파일을 쓰므로 그 도구를 고치면 이 조각이 뽑힌다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { imp, write, 읽, git, 서버폴더, 세상, 맥, 성공 } = require('./lib/자동화서버판.cjs');

// ---------- 1차 교차 검수 회귀(GA · GB · GC · CA · CB · CC) ----------

test('관련시험은 삭제한 JS를 건너뛰고 옵션처럼 생긴 파일 이름도 문법 검사한다', async (t) => {
  const { 관련시험 } = await imp('jobs/shared.mjs');
  const { p } = await 서버폴더(t);
  fs.mkdirSync(p.repo, { recursive: true });
  git(p.repo, 'init', '-q');
  write(path.join(p.repo, '--sample.js'), 'const x = 1;');
  const calls = [];
  const c = {
    p, node: process.execPath, childEnv: () => ({}), selectTests: () => ({ 시험: [] }),
    sandbox: (cmd, args) => ({ cmd, args }),
    run: (cmd, args, { cwd }) => {
      calls.push(args);
      const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', windowsHide: true });
      return { code: r.status, err: r.stderr, out: r.stdout };
    },
  };
  assert.equal(await 관련시험(c, { dir: p.repo }, ['deleted.mjs', '--sample.js']), null);
  assert.deepEqual(calls, [['--check', '--', '--sample.js']]);
});

test('회귀 GB7: 시험 고르기는 공용 리포 도구로만 하고, 고르지 못하면 실패하며, 시험이 없으면 문법이라도 본다', async (t) => {
  const { 실행, 맥락 } = await imp('lib/작업.mjs');
  const w = await 세상(t, { 'docs/오리진/판/card-a.md': '# 장\n', 'tools/관련시험.js': "module.exports = { 고르기: () => ({ 시험: ['trusted.test.js'], 기록전용: false }) };\n" });
  const 기본고르기 = 맥락({ p: w.p, env: {} }).selectTests;
  assert.deepEqual(기본고르기({ root: 'R', 바뀐: ['x'] }).시험, ['trusted.test.js'], '작업 사본이 아니라 공용 리포 것을 부른다');
  const 장 = { ...성공, out: JSON.stringify({ 장: [{ id: 'card-a' }] }) };
  const 시험방 = [];
  const 해 = async (selectTests, 시험답 = () => 성공) => {
    const 부름 = [];
    const m = 맥(w, { 모델: (a) => { write(path.join(a.cwd, 'tools/관련시험.js'), 'process.exit(0);\n'); write(path.join(a.cwd, 'src/n.js'), 'n();\n'); }, deps: { selectTests, sandbox: (cmd, args, s) => { 부름.push([args, s.net, s.roBinds.map((x) => path.basename(x))]); 시험방.push([s.cwd, fs.existsSync(path.join(s.cwd, 'src', 'n.js'))]); return { cmd, args }; }, run: async (cmd, args) => (args.includes('다음') ? 장 : 시험답(args)) } });
    fs.rmSync(path.join(w.p.state, 'build-attempts.json'), { force: true });
    return [(await 실행('origin-build', {}, m.deps)).결과.code, 부름];
  };
  assert.equal((await 해(() => { throw new Error('x'); }))[0], 'TEST_SELECT_FAILED');
  assert.equal((await 해(() => ({ 시험: ['--x'] })))[0], 'TEST_SELECT_FAILED');
  assert.equal((await 해(() => ({ 시험: ['tests/a.test.js'] }), () => ({ ...성공, timedOut: true })))[0], 'TIMEOUT', '코드 0이어도 시간 초과면 실패');
  const [코드2, 부름2] = await 해(() => ({ 시험: [], 기록전용: false }), (a) => (a[0] === '--check' && a[1] === '--' && a[2] === 'src/n.js' ? { ...성공, code: 1, err: 'SyntaxError' } : 성공));
  assert.deepEqual([코드2, 부름2.map((x) => x[0])], ['TEST_FAILED', [['--check', '--', 'tools/관련시험.js'], ['--check', '--', 'src/n.js']]]);
  const [코드3, 부름3] = await 해(기본고르기);
  assert.equal(코드3, 'PATCH_EXPORTED');
  assert.deepEqual(부름3, [[['--test', 'trusted.test.js'], false, ['.git']]], '모델이 고친 고르기 도구는 쓰이지 않고, 네트워크 없이, .git은 읽기만');
  assert.ok(시험방.length && 시험방.every(([x, 있음]) => /^test-origin-build-[0-9a-f]{10}-[0-9a-f]{8}$/.test(path.basename(x)) && 있음), '시험은 복제에서만 돈다(GD9)');
  assert.deepEqual(fs.readdirSync(w.p.work), []);
});

// ---------- 2차 교차 검수 회귀(r2) ----------

test('r2 GD9: 시험이 파일을 써도 내보낼 사본은 그대로고, 그래도 원본을 바꾸면 TEST_MUTATED로 막는다', async (t) => {
  const { 실행 } = await imp('lib/작업.mjs');
  for (const [이름, 쓰기, 기대] of [['복제에 씀', (방) => write(path.join(방, 'src', 'n.js'), '시험이 쓴 값\n'), 'PATCH_EXPORTED'], ['원본에 씀', (방, 원본) => write(path.join(원본, 'src', 'n.js'), '시험이 쓴 값\n'), 'TEST_MUTATED']]) {
    const w = await 세상(t, { 'docs/오리진/판/card-a.md': '# 장\n' });
    let 원본 = null;
    const run = async (cmd, args, o) => { if (args.includes('다음')) return { ...성공, out: JSON.stringify({ 장: [{ id: 'card-a' }] }) }; if (args[0] === '--test') { assert.notEqual(o.cwd, 원본); 쓰기(o.cwd, 원본); } return 성공; };
    const m = 맥(w, { 모델: (a) => { 원본 = a.cwd; write(path.join(a.cwd, 'src', 'n.js'), '모델이 쓴 값\n'); }, deps: { run } });
    assert.equal((await 실행('origin-build', {}, m.deps)).결과.code, 기대, 이름);
    const 방 = path.join(w.p.exports, 'patches');
    if (기대 === 'PATCH_EXPORTED') assert.match(읽(path.join(방, fs.readdirSync(방)[0], 'patch.diff')), /\+모델이 쓴 값/); else assert.ok(!fs.existsSync(방));
    assert.deepEqual(fs.readdirSync(w.p.work), [], '시험용 복제도 지운다');
    // 강제로 끝난 회차가 남긴 시험용 복제는 정리가 치운다
    write(path.join(w.p.work, 'test-origin-build-0123456789-89abcdef', 'a'), 'x'); write(path.join(w.p.work, 'test-seoul-day-0123456789-89abcdef', 'a'), 'x');
    w.공.남은잠금치우기(w.p, 'origin-build');
    assert.deepEqual(fs.readdirSync(w.p.work), ['test-seoul-day-0123456789-89abcdef']);
  }
});
