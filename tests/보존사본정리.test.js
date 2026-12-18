'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const P = require('../tools/클로드예약/보존사본정리.js');

function temp(t) {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-preserved-'));
  t.after(() => fs.rmSync(p, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }));
  return p;
}

const HOUR = 3600_000;
const NOW = Date.UTC(2026, 11, 18, 6, 0, 0);

function fixture(t) {
  const dir = temp(t), bare = path.join(dir, 'remote.git'), main = path.join(dir, 'main'), 대기 = path.join(dir, '정리대기');
  const run = (cwd, ...args) => execFileSync('git', args, { cwd, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  run(dir, 'init', '--bare', '-b', 'master', bare);
  run(dir, 'init', '-b', 'master', main);
  const m = (...args) => run(main, ...args);
  m('config', 'user.name', 'tester'); m('config', 'user.email', 'test@example.invalid');
  m('config', 'commit.gpgSign', 'false'); m('config', 'core.autocrlf', 'false');
  m('remote', 'add', 'origin', bare);
  fs.writeFileSync(path.join(main, '.gitignore'), '.tmp/\nout/\nnode_modules/\n');
  fs.writeFileSync(path.join(main, 'a.txt'), 'base\n');
  m('add', '.'); m('commit', '-m', 'base'); m('push', 'origin', 'master');
  fs.mkdirSync(path.join(main, 'node_modules', 'pkg'), { recursive: true });
  fs.writeFileSync(path.join(main, 'node_modules', 'pkg', 'index.js'), 'module.exports = 1;\n');
  const kept = path.join(main, '.tmp', '오리진', '_warm_pool-preserved');
  fs.mkdirSync(kept, { recursive: true });
  /** 보존 사본 하나 — 보존 시각(ms)과 예약 id로 만든다. */
  const copy = (id, at) => {
    const wt = path.join(kept, `slot-1-${at}-${crypto.randomUUID()}`);
    const branch = `wsched/${id}-${crypto.randomBytes(12).toString('hex')}`;
    m('worktree', 'add', '-b', branch, wt, 'origin/master');
    return { wt, branch, w: (...a) => run(wt, ...a) };
  };
  const 정리 = (옵션 = {}, 주입 = {}) => P.정리({ 저장소: main, 대기, 시간: 6, ...옵션 }, { 명령줄들: () => '', now: () => NOW, ...주입 });
  return { main, 대기, m, copy, 정리 };
}

function 결과물(wt, rel, 글) {
  const p = path.join(wt, ...rel.split('/'));
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, 글);
}

test('다 올라간 오래된 보존 사본은 공용 작업본에 없는 결과물만 정리 대기로 챙기고 치운다', (t) => {
  const { main, 대기, m, copy, 정리 } = fixture(t);
  const c = copy('lab', NOW - 7 * HOUR);
  결과물(c.wt, 'out/same.mp4', 'same video');
  결과물(main, 'out/same.mp4', 'same video');
  결과물(c.wt, 'out/only.mp4', 'only here');
  결과물(c.wt, 'out/changed.png', 'copy version');
  결과물(main, 'out/changed.png', 'main version');           // 크기는 같고 내용이 다르다
  결과물(c.wt, 'node_modules/cache.bin', 'disposable');        // 버려도 되는 폴더
  fs.symlinkSync(path.join(main, 'node_modules'), path.join(c.wt, 'out', 'node_modules'), 'junction');

  const 미리 = 정리();
  assert.equal(미리.치움.length, 1, JSON.stringify(미리));
  assert.equal(미리.치움[0].미리보기, true);
  assert.equal(미리.치움[0].같음, 1);
  assert.equal(미리.치움[0].챙김, 2);
  assert.ok(fs.existsSync(c.wt), '미리 보기는 아무것도 지우지 않는다');
  assert.ok(!fs.existsSync(대기));

  const 답 = 정리({ 실행: true });
  assert.equal(답.치움.length, 1, JSON.stringify(답));
  assert.ok(!fs.existsSync(c.wt), '사본이 사라진다');
  const 챙긴곳 = 답.치움[0].챙긴곳;
  assert.match(챙긴곳, /20261218_예약보존결과물/);
  assert.equal(fs.readFileSync(path.join(챙긴곳, 'out', 'only.mp4'), 'utf8'), 'only here');
  assert.equal(fs.readFileSync(path.join(챙긴곳, 'out', 'changed.png'), 'utf8'), 'copy version');
  assert.ok(!fs.existsSync(path.join(챙긴곳, 'out', 'same.mp4')), '공용 작업본과 같은 것은 챙기지 않는다');
  assert.ok(!fs.existsSync(path.join(챙긴곳, 'node_modules')), '버려도 되는 폴더는 챙기지 않는다');
  assert.equal(fs.readFileSync(path.join(main, 'node_modules', 'pkg', 'index.js'), 'utf8'), 'module.exports = 1;\n', '연결이 가리키던 원본은 그대로다');
  assert.equal(답.치움[0].가지지움, true);
  assert.equal(m('branch', '--list', c.branch), '');
  assert.ok(!m('worktree', 'list').includes(path.basename(c.wt)));
});

test('미커밋 변경 · 올리지 않은 커밋 · 아직 젊은 사본 · 돌고 있는 사본은 남긴다', (t) => {
  const { copy, 정리 } = fixture(t);
  const 변경 = copy('dirty', NOW - 7 * HOUR);
  fs.writeFileSync(path.join(변경.wt, 'a.txt'), 'edited\n');
  const 새파일 = copy('untracked', NOW - 7 * HOUR);
  fs.writeFileSync(path.join(새파일.wt, 'new.txt'), 'new\n');
  const 커밋 = copy('commit', NOW - 7 * HOUR);
  fs.writeFileSync(path.join(커밋.wt, 'b.txt'), 'b\n'); 커밋.w('add', '.'); 커밋.w('commit', '-m', 'unpushed');
  const 젊은 = copy('young', NOW - 1 * HOUR);
  const 도는 = copy('running', NOW - 7 * HOUR);

  const 답 = 정리({ 실행: true }, { 명령줄들: () => `node worker.js --cwd ${도는.wt.toLowerCase().replace(/\\/g, '/')}` });
  assert.equal(답.치움.length, 0, JSON.stringify(답));
  const 까닭 = Object.fromEntries(답.남김.map((x) => [x.사본, x.까닭]));
  assert.match(까닭[path.basename(변경.wt)], /미커밋 변경 1개/);
  assert.match(까닭[path.basename(새파일.wt)], /미커밋 변경 1개/);
  assert.match(까닭[path.basename(커밋.wt)], /올리지 않은 커밋 1개/);
  assert.match(까닭[path.basename(젊은.wt)], /6시간 안 됨/);
  assert.match(까닭[path.basename(도는.wt)], /명령줄/);
  for (const c of [변경, 새파일, 커밋, 젊은, 도는]) assert.ok(fs.existsSync(c.wt));
});

test('원격에 같은 내용으로 다시 올라간 커밋(cherry-pick)은 다 올라간 것으로 보고 치우되 가지는 남긴다', (t) => {
  const { main, m, copy, 정리 } = fixture(t);
  const c = copy('rebased', NOW - 7 * HOUR);
  fs.writeFileSync(path.join(c.wt, 'c.txt'), 'c\n'); c.w('add', '.'); c.w('commit', '-m', 'work');
  const sha = c.w('rev-parse', 'HEAD');
  fs.writeFileSync(path.join(main, 'other.txt'), 'other\n'); m('add', '.'); m('commit', '-m', 'other');
  m('cherry-pick', sha); m('push', 'origin', 'master');
  const 답 = 정리({ 실행: true });
  assert.equal(답.치움.length, 1, JSON.stringify(답));
  assert.equal(답.치움[0].가지지움, false);
  assert.ok(!fs.existsSync(c.wt));
  assert.notEqual(m('branch', '--list', c.branch), '');
});

test('지우기 직전에 결과물이 바뀌면 챙긴 것은 두고 사본도 남긴다', (t) => {
  const { copy, 정리 } = fixture(t);
  const c = copy('late', NOW - 7 * HOUR);
  결과물(c.wt, 'out/render.mp4', 'first');
  let 부름 = 0;
  const run = (cmd, args, timeout) => {
    if (args.includes('ls-files') && ++부름 === 2) 결과물(c.wt, 'out/render2.mp4', 'late file');
    const { spawnSync } = require('node:child_process');
    const r = spawnSync(cmd, args, { timeout, encoding: 'utf8', windowsHide: true });
    return { status: r.status, stdout: String(r.stdout || ''), stderr: String(r.stderr || '') };
  };
  const 답 = 정리({ 실행: true }, { run });
  assert.equal(답.치움.length, 0, JSON.stringify(답));
  assert.match(답.남김[0].까닭, /재확인/);
  assert.ok(fs.existsSync(c.wt));
});

test('인자 · 쓰는 법', () => {
  assert.deepEqual(P.인자읽기(['--실행', '--시간', '12', '--json']).시간, 12);
  assert.throws(() => P.인자읽기(['--모름']), /모르는 인자/);
  assert.throws(() => P.인자읽기(['--시간']), /값이 없다/);
  const 줄 = [];
  assert.equal(P.실행(['--모름'], { log: (s) => 줄.push(s) }), 2);
  assert.match(줄[0], /쓰는 법/);
});
