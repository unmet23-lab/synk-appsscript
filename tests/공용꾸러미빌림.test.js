'use strict';

// 공용 꾸러미 빌림(tools/lib/공용꾸러미빌림.cjs · 공용꾸러미빌림훅.cjs, 12-18) — 새 워크트리에는 백업 엔진의 node_modules가 없어, 엔진 시험이
// 관련 시험으로 뽑히면 「Cannot find module 'tar-stream'」으로 깨져 push가 멈췄다. 임시 공용 작업본과 그 워크트리를 만들어, 관련 시험이
// 공용 작업본의 꾸러미 node_modules를 빌려 통과하고, 워크트리에는 정션도 폴더도 만들지 않으며, 꾸러미 밖 파일의 찾기는 CI처럼 그대로인지 본다.
// 12-19부터 새 Atlas 엔진(packages/atlas)의 ts-fsrs도 빌린다 — 엔진 원천을 경로로 부르는 시험에서만 걸고, 얼린 옛 엔진(atlas/)만 적은 시험으로는 걸지 않는다.
// 같은 날 desktop도 빌린다 — 「Cannot find module '@electron/asar'」로 깨지던 desktop 시험과, Electron 실행 파일 자리, 시험이 띄운 자식의 찾기,
// 뿌리 꾸러미(esbuild) 찾기를 본다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const 빌림 = require('../tools/lib/공용꾸러미빌림.cjs');
const 관련 = require('../tools/관련시험.js');

const 엔진 = 'experiences/solo-backup-rust/engine';
const 옛 = 'experiences/solo-backup';
const 엔진시험 = `${엔진}/tests/borrow.test.cjs`;
const 묶음시험 = 'experiences/solo-backup-rust/tests/move.test.cjs';
const 옛시험 = `${옛}/tests/old.test.cjs`;
const 뿌리시험 = 'tests/root.test.js';
const 적은시험 = 'tests/mention.test.js';

// Windows에서는 막 끝난 시험 자식이 잠깐 폴더를 쥔다 — 비킬 때까지 기다렸다 지운다(tests/관련시험.test.js와 같다)
async function 지우기(폴더, 한도ms = 10e3) {
  const 끝 = Date.now() + 한도ms;
  for (;;) {
    try { fs.rmSync(폴더, { recursive: true, force: true }); return; } catch (e) {
      if (!['EPERM', 'EBUSY', 'ENOTEMPTY'].includes(e.code) || Date.now() >= 끝) throw e;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
}
const 쓰기 = (뿌리, rel, 글) => {
  const p = path.join(뿌리, ...rel.split('/'));
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, 글);
};
const 깃 = (cwd, ...a) => execFileSync('git', a, { cwd, stdio: 'pipe', encoding: 'utf8' }).trim();
const 없나 = (p) => { try { fs.lstatSync(p); return false; } catch (e) { return e.code === 'ENOENT'; } };
// 이 시험을 돌린 바깥 관련 시험이 건 빌림과 node --test 표시를 뺀 환경
const 맨환경 = () => { const env = 빌림.벗기기({ ...process.env }); delete env.NODE_TEST_CONTEXT; return env; };

/** 공용 작업본(공용)과 그 워크트리(사본). 두 백업 꾸러미의 node_modules(가짜 tar-stream · ESM 전용 jose)는 공용 쪽에만 있고 git이 무시한다. */
function 세상(t) {
  const 바닥 = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-꾸러미빌림-')));
  t.after(() => 지우기(바닥));
  const 공용 = path.join(바닥, '공용'), 사본 = path.join(바닥, '사본');
  fs.mkdirSync(공용);
  const 파일 = {
    '.gitignore': 'node_modules/\n',
    [`${엔진}/package.json`]: JSON.stringify({ name: 'engine', private: true, dependencies: { jose: '6.2.16' }, devDependencies: { 'tar-stream': '3.2.2' } }),
    [`${엔진}/src/auth.cjs`]: "exports.jose = () => import('jose');\n",
    [엔진시험]: [
      "const test = require('node:test'), assert = require('node:assert/strict');",
      "test('엔진 시험이 tar-stream(CommonJS)과 jose(ESM 전용)를 찾는다', async () => {",
      "  assert.equal(require('tar-stream').빌림, '공용 엔진 tar-stream');",
      "  assert.equal((await require('../src/auth.cjs').jose()).빌림, '공용 엔진 jose');",
      "  assert.equal((await import('jose')).빌림, '공용 엔진 jose');",
      // 정션이었다면 꾸러미 바깥(뿌리 쪽) node_modules보다 엔진 것을 먼저 찾는다 — require와 import 둘 다
      "  assert.equal(require('both').빌림, '공용 엔진 both');",
      "  assert.equal((await import('both')).default.빌림, '공용 엔진 both');",
      // 꾸러미 이름이 아닌 경로는 빌리지 않는다 — 사본에 없는 파일을 공용 작업본 것으로 집으면 CI에서 깨질 시험이 여기서 통과한다
      "  assert.throws(() => require('../src/공용만.cjs'), { code: 'MODULE_NOT_FOUND' });",
      "  await assert.rejects(import('../src/공용만.mjs'), { code: 'ERR_MODULE_NOT_FOUND' });",
      '});', ''].join('\n'),
    [묶음시험]: [
      "const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');",
      "test('엔진 폴더를 기준으로 찾으면(require.resolve의 paths) 빌린다', () => {",
      "  const p = require.resolve('tar-stream', { paths: [path.join(__dirname, '..', 'engine')] });",
      "  assert.equal(require(p).빌림, '공용 엔진 tar-stream');",
      '});',
      "test('엔진 밖 파일의 찾기는 CI처럼 그대로다', async () => {",
      "  assert.throws(() => require('tar-stream'), { code: 'MODULE_NOT_FOUND' });",
      "  await assert.rejects(import('jose'), { code: 'ERR_MODULE_NOT_FOUND' });",
      "  assert.equal(require('both').빌림, '바깥 both');",
      "  assert.equal((await import('both')).default.빌림, '바깥 both');",
      '});', ''].join('\n'),
    [`${옛}/package.json`]: JSON.stringify({ name: 'old-backup', private: true, dependencies: { 'tar-stream': '3.2.2' } }),
    [`${옛}/src/restore-tar.cjs`]: "module.exports = require('tar-stream');\n",
    [옛시험]: [
      "const test = require('node:test'), assert = require('node:assert/strict');",
      "test('옛 백업 원천이 tar-stream을 찾는다', () => { assert.equal(require('../src/restore-tar.cjs').빌림, '공용 옛 tar-stream'); });", ''].join('\n'),
    [뿌리시험]: [
      "const test = require('node:test'), assert = require('node:assert/strict');",
      "test('바깥 판의 빌림은 따라오지 않는다', () => { assert.equal(process.env.SYNK_공용꾸러미빌림, undefined); });", ''].join('\n'),
    [적은시험]: "// experiences/solo-backup-rust/engine/src/solio.cjs를 path.join으로 부르는 desktop 시험처럼 묶음 이름만 적었다\nrequire('node:test')('적음', () => {});\n",
  };
  for (const [rel, 글] of Object.entries(파일)) 쓰기(공용, rel, 글);
  깃(공용, 'init', '-q', '-b', 'master');
  깃(공용, 'add', '-A');
  깃(공용, '-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', '바탕');
  const 꾸러미 = (뿌리, 이름, 글) => {
    쓰기(뿌리, `${이름}/package.json`, JSON.stringify({ name: path.basename(이름), version: '0.0.0', main: 'index.js' }));
    쓰기(뿌리, `${이름}/index.js`, 글);
  };
  꾸러미(공용, `${엔진}/node_modules/tar-stream`, "exports.빌림 = '공용 엔진 tar-stream';\n");
  쓰기(공용, `${엔진}/node_modules/jose/package.json`, JSON.stringify({ name: 'jose', version: '6.2.16', type: 'module', exports: { '.': './index.js' } }));
  쓰기(공용, `${엔진}/node_modules/jose/index.js`, "export const 빌림 = '공용 엔진 jose';\n");
  꾸러미(공용, `${옛}/node_modules/tar-stream`, "exports.빌림 = '공용 옛 tar-stream';\n");
  // 같은 이름 꾸러미가 공용 엔진과 두 작업본의 부모 폴더(D:/SYNK-worktrees/SYNK-appsscript/node_modules 자리)에 다른 판으로 있다
  꾸러미(공용, `${엔진}/node_modules/both`, "exports.빌림 = '공용 엔진 both';\n");
  꾸러미(바닥, 'node_modules/both', "exports.빌림 = '바깥 both';\n");
  // 공용 작업본에만 있는 추적 안 된 원천 — 사본의 엔진 시험이 경로로 부르면 못 찾아야 한다
  쓰기(공용, `${엔진}/src/공용만.cjs`, "exports.빌림 = '공용에만';\n");
  쓰기(공용, `${엔진}/src/공용만.mjs`, "export const 빌림 = '공용에만';\n");
  깃(공용, 'worktree', 'add', '-q', '--detach', 사본);
  return { 바닥, 공용, 사본 };
}

test('빌림짝 — 사본에 꾸러미 node_modules가 아예 없고 공용 작업본에 있을 때만 짝짓고, 공용 작업본 자신은 빌리지 않는다', (t) => {
  const { 바닥, 공용, 사본 } = 세상(t);
  const 쌍 = (뿌리) => 빌림.빌림짝(뿌리).map((x) => [x.꾸러미, x.내, x.공용]);
  const 실제 = (뿌리, rel) => fs.realpathSync(path.join(뿌리, ...rel.split('/')));
  assert.deepEqual(쌍(사본), [[엔진, 실제(사본, 엔진), 실제(공용, 엔진)], [옛, 실제(사본, 옛), 실제(공용, 옛)]]);
  assert.deepEqual(쌍(공용), [], '공용 작업본에서는 제 node_modules를 쓴다');

  // 사본에 무엇이든 있으면(실제 폴더 · 정션이나 링크) Node의 찾기에 맡긴다
  const 엔진모듈 = path.join(사본, ...엔진.split('/'), 'node_modules');
  fs.mkdirSync(엔진모듈);
  assert.deepEqual(쌍(사본).map((x) => x[0]), [옛], '실제 폴더를 깐 꾸러미는 빌리지 않는다');
  fs.rmdirSync(엔진모듈);
  const 빈 = path.join(바닥, '빈');
  fs.mkdirSync(빈);
  const 옛모듈 = path.join(사본, ...옛.split('/'), 'node_modules');
  fs.symlinkSync(빈, 옛모듈, 'junction');
  try {
    assert.deepEqual(쌍(사본).map((x) => x[0]), [엔진], '정션이 있으면 빌리지 않는다');
  } finally { fs.unlinkSync(옛모듈); }
  assert.equal(fs.existsSync(빈), true, '링크만 지웠다');

  // 공용 작업본에 node_modules가 없거나, 사본에 꾸러미가 없으면(가벼운 사본) 빌리지 않는다
  const 공용옛모듈 = path.join(공용, ...옛.split('/'), 'node_modules'), 숨김 = `${공용옛모듈}.숨김`;
  fs.renameSync(공용옛모듈, 숨김);
  try { assert.deepEqual(쌍(사본).map((x) => x[0]), [엔진]); } finally { fs.renameSync(숨김, 공용옛모듈); }
  const 엔진꾸러미표 = path.join(사본, ...엔진.split('/'), 'package.json');
  fs.renameSync(엔진꾸러미표, `${엔진꾸러미표}.숨김`);
  try { assert.deepEqual(쌍(사본).map((x) => x[0]), [옛]); } finally { fs.renameSync(`${엔진꾸러미표}.숨김`, 엔진꾸러미표); }
});

test('빌림환경 — 고른 시험이 그 꾸러미를 쓸 때만 훅을 붙이고, 받은 NODE_OPTIONS를 앞에 둔다', (t) => {
  const { 공용, 사본 } = 세상(t);
  assert.equal(빌림.빌림환경({ root: 사본, 시험: [뿌리시험] }), null, '꾸러미와 무관한 판에는 아무것도 걸지 않는다');
  assert.equal(빌림.빌림환경({ root: 공용, 시험: [엔진시험, 옛시험] }), null);
  const 짝들 = (e) => JSON.parse(e[빌림.환경이름]).map(([내]) => path.relative(사본, 내).split(path.sep).join('/'));
  const 옛만 = 빌림.빌림환경({ root: 사본, 시험: [뿌리시험, 옛시험], env: { NODE_OPTIONS: '--max-old-space-size=64' } });
  assert.deepEqual(짝들(옛만), [옛]);
  assert.equal(옛만.NODE_OPTIONS, `--max-old-space-size=64 ${빌림.훅인자}`);
  assert.equal(빌림.빌림환경({ root: 사본, 시험: [묶음시험], env: {} }).NODE_OPTIONS, 빌림.훅인자, '앞 값이 없으면 훅만');
  assert.deepEqual(짝들(빌림.빌림환경({ root: 사본, 시험: [묶음시험] })), [엔진], '묶음 안의 엔진 밖 시험도 엔진을 쓴다');
  assert.deepEqual(짝들(빌림.빌림환경({ root: 사본, 시험: [적은시험] })), [엔진, 옛], '묶음 이름을 글에 적은 시험(옛 이름이 그 안에 든다)');
});

test('벗기기 — 바깥 판이 건 훅과 짝만 벗기고 다른 NODE_OPTIONS는 남긴다', () => {
  const 바깥 = { NODE_OPTIONS: `--max-old-space-size=64 --require "C:/다른/사본/tools/lib/공용꾸러미빌림훅.cjs" --require "C:/x/tools/ci읽기기록.cjs"`,
    [빌림.환경이름]: '[["a","b"]]', 다른: '1' };
  assert.deepEqual(빌림.벗기기(바깥), { NODE_OPTIONS: '--max-old-space-size=64 --require "C:/x/tools/ci읽기기록.cjs"', 다른: '1' });
  assert.deepEqual(빌림.벗기기({ NODE_OPTIONS: 빌림.훅인자, [빌림.환경이름]: '[]' }), {}, '훅만 있었으면 NODE_OPTIONS째 뺀다');
  assert.deepEqual(빌림.벗기기({ NODE_OPTIONS: ' --inspect=0 ' }), { NODE_OPTIONS: ' --inspect=0 ' }, '훅이 없으면 손대지 않는다');
});

test('훅 — 짝이 깨져 있어도 Node를 막지 않는다', () => {
  for (const 짝 of ['{깨짐', '{"a":1}', '[["상대/경로","b"]]', '[]']) {
    const p = spawnSync(process.execPath, ['--require', 빌림.훅파일, '-e', "process.stdout.write('살아있다')"],
      { env: { ...맨환경(), [빌림.환경이름]: 짝 }, encoding: 'utf8', windowsHide: true });
    assert.equal(p.status, 0, `${짝} — ${p.stderr}`);
    assert.equal(p.stdout, '살아있다');
  }
});

test('돌리기 — 새 워크트리에서 백업 엔진 · 옛 백업 시험이 공용 작업본의 tar-stream · jose를 빌려 통과하고, 워크트리에는 아무것도 만들지 않는다', (t) => {
  const { 공용, 사본 } = 세상(t);
  // 고치기 전 꼴: 빌림 없이 돌면 엔진 시험이 그대로 깨진다
  const 맨 = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 엔진시험], { cwd: 사본, env: 맨환경(), encoding: 'utf8', windowsHide: true });
  assert.notEqual(맨.status, 0, '빌리지 않으면 깨진다');
  assert.match(맨.stdout, /Cannot find module 'tar-stream'/);

  const r = 관련.돌리기({ root: 사본, 시험: [엔진시험, 묶음시험, 옛시험], 워크트리: true, 자리: false, 한도ms: 180e3 });
  assert.deepEqual([r.통과함, r.시험, r.실패수], [true, 4, 0], JSON.stringify(r.실패));
  for (const 꾸러미 of [엔진, 옛]) assert.equal(없나(path.join(사본, ...꾸러미.split('/'), 'node_modules')), true, `${꾸러미}에 정션도 폴더도 만들지 않는다`);
  assert.equal(깃(사본, 'status', '--porcelain', '--ignored'), '', '워크트리에 남은 것이 없다');
  assert.equal(fs.existsSync(path.join(공용, ...엔진.split('/'), 'node_modules', 'tar-stream', 'index.js')), true, '공용 작업본 것은 그대로다');
});

test('돌리기 — 격리 사본 판(격리커밋)은 빌리지 않고, 바깥 판이 건 빌림은 이 판으로 따라오지 않는다', (t) => {
  const { 사본 } = 세상(t);
  const 앞 = { 희소: process.env.SYNK_희소읽기, 옵션: process.env.NODE_OPTIONS, 짝: process.env[빌림.환경이름] };
  const 되돌리기 = (k, v) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  try {
    // 격리 사본은 커밋 그대로 npm ci하고 모듈 경계를 건다 — 빌리지 않으니 깔지 않은 꾸러미 시험은 그대로 깨진다
    process.env.SYNK_희소읽기 = '끔';
    const 격리 = 관련.돌리기({ root: 사본, 시험: [옛시험], 워크트리: true, 자리: false, 한도ms: 180e3, 격리커밋: true });
    assert.equal(격리.통과함, false);
    // 바깥 판의 훅(다른 사본의 없는 파일)과 짝이 남아 있으면 시험 자식이 시작하지도 못한다 — 벗기고 이 판의 뿌리로 다시 정한다
    process.env.NODE_OPTIONS = [앞.옵션, '--require "C:/없는/사본/tools/lib/공용꾸러미빌림훅.cjs"'].filter(Boolean).join(' ');
    process.env[빌림.환경이름] = JSON.stringify([[path.join(사본, '없음'), path.join(사본, '없음2')]]);
    const 뿌리 = 관련.돌리기({ root: 사본, 시험: [뿌리시험], 워크트리: true, 자리: false, 한도ms: 180e3 });
    assert.deepEqual([뿌리.통과함, 뿌리.시험], [true, 1], JSON.stringify(뿌리.실패));
    const 엔진판 = 관련.돌리기({ root: 사본, 시험: [엔진시험], 워크트리: true, 자리: false, 한도ms: 180e3 });
    assert.deepEqual([엔진판.통과함, 엔진판.시험], [true, 1], JSON.stringify(엔진판.실패));
  } finally {
    되돌리기('SYNK_희소읽기', 앞.희소);
    되돌리기('NODE_OPTIONS', 앞.옵션);
    되돌리기(빌림.환경이름, 앞.짝);
  }
});

const 아틀라스 = 'packages/atlas';
const 아틀라스시험 = 'experiences/demo/atlas-next.test.mjs';
const 옛엔진시험 = 'tests/old-atlas.test.js';

/** 새 Atlas 엔진만 든 공용 작업본과 그 워크트리. ts-fsrs(조건부 exports)는 공용 쪽 엔진 node_modules에만 있고 git이 무시한다. */
function 아틀라스세상(t) {
  const 바닥 = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-꾸러미빌림-아틀라스-')));
  t.after(() => 지우기(바닥));
  const 공용 = path.join(바닥, '공용'), 사본 = path.join(바닥, '사본');
  fs.mkdirSync(공용);
  const 파일 = {
    '.gitignore': 'node_modules/\n',
    [`${아틀라스}/package.json`]: JSON.stringify({ name: '@synk/atlas', private: true, type: 'module', dependencies: { 'ts-fsrs': '5.4.2' } }),
    [`${아틀라스}/src/memory/fsrs.mjs`]: "import { fsrs } from 'ts-fsrs';\nexport const 두뇌 = fsrs();\n",
    // WORLD 새 길 · 게임 시험처럼 꾸러미 밖에서 엔진 원천을 경로로 부른다
    [아틀라스시험]: [
      "import test from 'node:test';",
      "import assert from 'node:assert/strict';",
      "test('엔진 원천이 ts-fsrs를 찾고, 엔진 밖 파일의 찾기는 CI처럼 그대로다', async () => {",
      "  const { 두뇌 } = await import('../../packages/atlas/src/memory/fsrs.mjs');",
      "  assert.equal(두뇌, '공용 ts-fsrs');",
      "  await assert.rejects(import('ts-fsrs'), { code: 'ERR_MODULE_NOT_FOUND' });",
      '});', ''].join('\n'),
    [옛엔진시험]: "// 얼린 옛 엔진 atlas/engine.js만 부르는 시험\nrequire('node:test')('옛 엔진', () => {});\n",
  };
  for (const [rel, 글] of Object.entries(파일)) 쓰기(공용, rel, 글);
  깃(공용, 'init', '-q', '-b', 'master');
  깃(공용, 'add', '-A');
  깃(공용, '-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', '바탕');
  쓰기(공용, `${아틀라스}/node_modules/ts-fsrs/package.json`,
    JSON.stringify({ name: 'ts-fsrs', version: '5.4.2', exports: { '.': { import: './index.mjs', require: './index.cjs' } } }));
  쓰기(공용, `${아틀라스}/node_modules/ts-fsrs/index.mjs`, "export const fsrs = () => '공용 ts-fsrs';\n");
  쓰기(공용, `${아틀라스}/node_modules/ts-fsrs/index.cjs`, "exports.fsrs = () => '공용 ts-fsrs(require)';\n");
  깃(공용, 'worktree', 'add', '-q', '--detach', 사본);
  return { 공용, 사본 };
}

test('새 Atlas 엔진 — 엔진 원천을 부르는 시험을 고르면 ts-fsrs를 빌려 통과하고, 얼린 옛 엔진(atlas/)만 적은 시험으로는 걸지 않는다', (t) => {
  const { 공용, 사본 } = 아틀라스세상(t);
  assert.ok(빌림.빌릴꾸러미.some((x) => x.꾸러미 === 아틀라스), '빌릴 꾸러미에 있다');
  assert.equal(빌림.빌림환경({ root: 사본, 시험: [옛엔진시험] }), null, '글에 폴더 이름 atlas만 있는 시험으로는 걸지 않는다');
  const 짝 = JSON.parse(빌림.빌림환경({ root: 사본, 시험: [옛엔진시험, 아틀라스시험] })[빌림.환경이름]);
  assert.deepEqual(짝, [[fs.realpathSync(path.join(사본, ...아틀라스.split('/'))), fs.realpathSync(path.join(공용, ...아틀라스.split('/')))]]);

  // 고치기 전 꼴: 빌림 없이 돌면 엔진 원천이 ts-fsrs를 못 찾는다(11-15부터 새 워크트리마다)
  const 맨 = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 아틀라스시험], { cwd: 사본, env: 맨환경(), encoding: 'utf8', windowsHide: true });
  assert.notEqual(맨.status, 0, '빌리지 않으면 깨진다');
  assert.match(맨.stdout, /Cannot find package 'ts-fsrs'/);

  const r = 관련.돌리기({ root: 사본, 시험: [아틀라스시험, 옛엔진시험], 워크트리: true, 자리: false, 한도ms: 180e3 });
  assert.deepEqual([r.통과함, r.시험, r.실패수], [true, 2, 0], JSON.stringify(r.실패));
  assert.equal(없나(path.join(사본, ...아틀라스.split('/'), 'node_modules')), true, '정션도 폴더도 만들지 않는다');
  assert.equal(깃(사본, 'status', '--porcelain', '--ignored'), '', '워크트리에 남은 것이 없다');
});

const 데스크 = 'desktop';
const 데스크시험 = `${데스크}/tests/asar.test.cjs`;
const 데스크뿌리시험 = 'tests/shell-path.test.js';
const 맨뿌리시험 = 'tests/plain.test.js';

/** desktop 꾸러미만 든 공용 작업본과 그 워크트리. 가짜 @electron/asar와 제 자리로 실행 파일 경로를 정하는 electron은 공용 쪽 desktop
 *  node_modules에만 있고 git이 무시한다. 뿌리 꾸러미 esbuild는 두 작업본의 부모 폴더(D:/SYNK-worktrees/SYNK-appsscript/node_modules 자리)에만 있다. */
function 데스크세상(t) {
  const 바닥 = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-꾸러미빌림-데스크-')));
  t.after(() => 지우기(바닥));
  const 공용 = path.join(바닥, '공용'), 사본 = path.join(바닥, '사본');
  fs.mkdirSync(공용);
  const 파일 = {
    '.gitignore': 'node_modules/\n',
    [`${데스크}/package.json`]: JSON.stringify({ name: 'synk-desktop-shell', private: true, devDependencies: { '@electron/asar': '4.2.0', electron: '44.10.0' } }),
    [`${데스크}/src/asar-name.cjs`]: "module.exports = require('@electron/asar').빌림;\n",
    [`${데스크}/src/probe.cjs`]: "process.stdout.write(require('./asar-name.cjs'));\n",
    [데스크시험]: [
      "const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path'), { spawnSync } = require('node:child_process');",
      "test('desktop 시험이 @electron/asar와 Electron 실행 파일 자리를 찾는다', async () => {",
      "  assert.equal(require('@electron/asar').빌림, '공용 desktop asar');",
      "  assert.equal((await import('@electron/asar')).default.빌림, '공용 desktop asar');",
      // electron 꾸러미가 제 자리로 실행 파일 경로를 정한다 — 빌리면 공용 작업본에 깔린 실행 파일이다(정션 때와 같다)
      "  const 표 = require.resolve('electron/package.json');",
      "  assert.equal(require(표).빌림, '공용 desktop electron');",
      "  assert.equal(require('electron'), path.join(path.dirname(표), 'dist', 'electron.exe'));",
      "  assert.ok(path.relative(path.join(__dirname, '..'), require('electron')).startsWith('..'), '사본 밖(공용 작업본)의 실행 파일');",
      // 묶음 도구 esbuild는 뿌리 꾸러미다 — desktop 안에서도 전처럼 뿌리 것을 찾는다
      "  assert.equal(require('esbuild').빌림, '바깥 esbuild');",
      "  assert.equal(require(require.resolve('esbuild', { paths: [path.join(__dirname, '..')] })).빌림, '바깥 esbuild');",
      // 시험이 띄운 자식(Electron 본 프로세스 자리)도 NODE_OPTIONS로 훅을 받아 desktop 안 파일이 같은 자리에서 찾는다
      "  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;",
      "  const p = spawnSync(process.execPath, [path.join(__dirname, '..', 'src', 'probe.cjs')], { env, encoding: 'utf8', windowsHide: true });",
      "  assert.equal(p.status, 0, p.stderr);",
      "  assert.equal(p.stdout, '공용 desktop asar');",
      '});', ''].join('\n'),
    // 글에 묶음 이름만 적고 path.join으로 desktop 원천을 부르는 뿌리 시험 — 표시 없는 꾸러미라 이 판에도 훅이 붙는다
    [데스크뿌리시험]: [
      "const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');",
      "test('뿌리 시험이 경로로 부른 원천도 @electron/asar를 찾는다', () => {",
      "  assert.equal(require(path.join(__dirname, '..', 'desktop', 'src', 'asar-name.cjs')), '공용 desktop asar');",
      '});', ''].join('\n'),
    [맨뿌리시험]: "require('node:test')('뿌리', () => {});\n",
  };
  for (const [rel, 글] of Object.entries(파일)) 쓰기(공용, rel, 글);
  깃(공용, 'init', '-q', '-b', 'master');
  깃(공용, 'add', '-A');
  깃(공용, '-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', '바탕');
  const 꾸러미 = (뿌리, 이름, 글, 덧 = {}) => {
    쓰기(뿌리, `${이름}/package.json`, JSON.stringify({ name: 이름.split('node_modules/').pop(), version: '0.0.0', main: 'index.js', ...덧 }));
    쓰기(뿌리, `${이름}/index.js`, 글);
  };
  꾸러미(공용, `${데스크}/node_modules/@electron/asar`, "exports.빌림 = '공용 desktop asar';\n");
  꾸러미(공용, `${데스크}/node_modules/electron`, "module.exports = require('node:path').join(__dirname, 'dist', 'electron.exe');\n", { 빌림: '공용 desktop electron' });
  꾸러미(바닥, 'node_modules/esbuild', "exports.빌림 = '바깥 esbuild';\n");
  깃(공용, 'worktree', 'add', '-q', '--detach', 사본);
  return { 공용, 사본 };
}

test('desktop — 새 워크트리에서 desktop 시험과 desktop 원천을 경로로 부르는 뿌리 시험이 @electron/asar와 Electron 실행 파일 자리를 빌려 통과하고, 뿌리 꾸러미 찾기와 워크트리는 그대로다', (t) => {
  const { 공용, 사본 } = 데스크세상(t);
  const 줄 = 빌림.빌릴꾸러미.find((x) => x.꾸러미 === 데스크);
  assert.ok(줄 && 줄.묶음 === 데스크 && !줄.표시, '빌릴 꾸러미에 있고, 표시 없이 묶음 이름 desktop으로 가린다');
  const 짝 = [[fs.realpathSync(path.join(사본, 데스크)), fs.realpathSync(path.join(공용, 데스크))]];
  assert.deepEqual(JSON.parse(빌림.빌림환경({ root: 사본, 시험: [데스크시험] })[빌림.환경이름]), 짝);
  assert.deepEqual(JSON.parse(빌림.빌림환경({ root: 사본, 시험: [데스크뿌리시험] })[빌림.환경이름]), 짝, '글에 desktop을 적은 뿌리 시험도 건다');
  assert.equal(빌림.빌림환경({ root: 사본, 시험: [맨뿌리시험] }), null, 'desktop과 무관한 판에는 걸지 않는다');

  // 고치기 전 꼴(12-18 installations-asar · release-pipeline): 빌림 없이 돌면 @electron/asar를 못 찾아 깨진다
  for (const 시험 of [데스크시험, 데스크뿌리시험]) {
    const 맨 = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 시험], { cwd: 사본, env: 맨환경(), encoding: 'utf8', windowsHide: true });
    assert.notEqual(맨.status, 0, `${시험}은 빌리지 않으면 깨진다`);
    assert.match(`${맨.stdout}${맨.stderr}`, /Cannot find module '@electron\/asar'/);
  }

  const r = 관련.돌리기({ root: 사본, 시험: [데스크시험, 데스크뿌리시험, 맨뿌리시험], 워크트리: true, 자리: false, 한도ms: 180e3 });
  assert.deepEqual([r.통과함, r.시험, r.실패수], [true, 3, 0], JSON.stringify(r.실패));
  assert.equal(없나(path.join(사본, 데스크, 'node_modules')), true, 'desktop에 정션도 폴더도 만들지 않는다');
  assert.equal(깃(사본, 'status', '--porcelain', '--ignored'), '', '워크트리에 남은 것이 없다');
  assert.equal(fs.existsSync(path.join(공용, 데스크, 'node_modules', '@electron', 'asar', 'index.js')), true, '공용 작업본 것은 그대로다');
});
