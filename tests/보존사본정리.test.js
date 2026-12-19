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
  const 상태 = path.join(dir, 'sched');
  fs.mkdirSync(상태);
  /** 예약 상태 파일(실행.js state.json) — { 예약 id: { lastSuccessAt } } */
  const 상태쓰기 = (tasks) => fs.writeFileSync(path.join(상태, 'state.json'), JSON.stringify({ tasks }));
  const 정리 = (옵션 = {}, 주입 = {}) => P.정리({ ...옵션, 저장소: main, 대기, 상태 }, { 명령줄들: () => '', now: () => NOW, ...주입 });
  return { main, 대기, m, copy, 정리, 상태쓰기 };
}

/** 사본의 .git 파일과 고친 파일의 시각을 ms로 되돌린다(이어올리기 inspect의 latest가 이것을 본다). */
function 오래(wt, ms, ...rels) {
  for (const rel of ['.git', ...rels]) fs.utimesSync(path.join(wt, ...rel.split('/')), ms / 1000, ms / 1000);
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

  const 답 = 정리({ 실행: true, 시간: 6 }, { 명령줄들: () => `node worker.js --cwd ${도는.wt.toLowerCase().replace(/\\/g, '/')}` });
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

test('미커밋만 남은 사본은 같은 예약이 그 뒤에 정상으로 끝났을 때 바뀐 파일과 차이를 챙기고 치운다', (t) => {
  const { m, copy, 정리, 상태쓰기 } = fixture(t);
  const c = copy('publish', NOW - 7 * HOUR);
  fs.writeFileSync(path.join(c.wt, 'a.txt'), 'edited\n');
  fs.writeFileSync(path.join(c.wt, 'new.txt'), 'new\n');
  결과물(c.wt, 'out/r.mp4', 'render');
  오래(c.wt, NOW - 8 * HOUR, 'a.txt', 'new.txt');

  상태쓰기({ publish: { lastSuccessAt: new Date(NOW - 7.5 * HOUR).toISOString() } });  // 보존되기 전에 끝난 회차는 대조하지 않았다
  let 답 = 정리({ 실행: true });
  assert.equal(답.치움.length, 0, JSON.stringify(답));
  assert.match(답.남김[0].까닭, /미커밋 변경 2개 — 같은 예약의 다음 회차가 대조하기 전/);

  상태쓰기({ publish: { lastSuccessAt: new Date(NOW - 1 * HOUR).toISOString() }, other: {} });
  const 미리 = 정리();
  assert.equal(미리.치움[0].미커밋, 2, JSON.stringify(미리));
  assert.equal(미리.치움[0].미커밋까닭, '다음 회차가 대조함');
  assert.ok(fs.existsSync(c.wt), '미리 보기는 아무것도 지우지 않는다');

  답 = 정리({ 실행: true });
  assert.equal(답.치움.length, 1, JSON.stringify(답));
  assert.ok(!fs.existsSync(c.wt), '사본이 사라진다');
  const 곳 = 답.치움[0].챙긴곳;
  assert.equal(fs.readFileSync(path.join(곳, '미커밋', 'a.txt'), 'utf8'), 'edited\n');
  assert.equal(fs.readFileSync(path.join(곳, '미커밋', 'new.txt'), 'utf8'), 'new\n');
  assert.equal(fs.readFileSync(path.join(곳, 'out', 'r.mp4'), 'utf8'), 'render', '무시된 결과물도 그대로 챙긴다');
  assert.match(fs.readFileSync(path.join(곳, '미커밋.patch'), 'utf8'), /^\+edited$/m);
  assert.match(fs.readFileSync(path.join(곳, '미커밋상태.txt'), 'utf8'), /new\.txt/);
  assert.equal(답.치움[0].가지지움, true);
  assert.equal(m('branch', '--list', c.branch), '');
  assert.match(P.글로(답), /미커밋 파일 2개 챙김\(다음 회차가 대조함\)/);
});

test('72시간이 지난 미커밋 사본은 다음 회차 기록이 없어도 지운 파일까지 차이로 챙기고 치운다', (t) => {
  const { copy, 정리 } = fixture(t);
  const c = copy('stale', NOW - 80 * HOUR);
  fs.rmSync(path.join(c.wt, 'a.txt'));
  오래(c.wt, NOW - 80 * HOUR);
  const 답 = 정리({ 실행: true });
  assert.equal(답.치움.length, 1, JSON.stringify(답));
  assert.equal(답.치움[0].미커밋까닭, '72시간 지남');
  assert.ok(!fs.existsSync(c.wt));
  assert.match(fs.readFileSync(path.join(답.치움[0].챙긴곳, '미커밋.patch'), 'utf8'), /deleted file mode/);
});

test('챙긴 뒤 지우기 직전에 미커밋 파일이 또 바뀌면 사본을 남긴다', (t) => {
  const { copy, 정리, 상태쓰기 } = fixture(t);
  const c = copy('busy', NOW - 7 * HOUR);
  fs.writeFileSync(path.join(c.wt, 'a.txt'), 'edited\n');
  오래(c.wt, NOW - 8 * HOUR, 'a.txt');
  상태쓰기({ busy: { lastSuccessAt: new Date(NOW - 1 * HOUR).toISOString() } });
  let 부름 = 0;
  const run = (cmd, args, timeout) => {
    if (args.includes('--porcelain=v1') && ++부름 === 2) fs.writeFileSync(path.join(c.wt, 'a.txt'), 'edited again\n');
    const { spawnSync } = require('node:child_process');
    const r = spawnSync(cmd, args, { timeout, encoding: 'utf8', windowsHide: true });
    return { status: r.status, stdout: String(r.stdout || ''), stderr: String(r.stderr || '') };
  };
  const 답 = 정리({ 실행: true }, { run });
  assert.equal(답.치움.length, 0, JSON.stringify(답));
  assert.match(답.남김[0].까닭, /재확인/);
  assert.equal(fs.readFileSync(path.join(c.wt, 'a.txt'), 'utf8'), 'edited again\n');
});

test('미커밋판정 — 성공 시각은 보존과 마지막 변경 뒤여야 하고, 없으면 72시간을 기다린다', () => {
  const 앞 = { latest: NOW - 2 * HOUR };
  assert.equal(P.미커밋판정(앞, NOW - 3 * HOUR, NOW - 1 * HOUR, NOW).됨, true);
  assert.equal(P.미커밋판정(앞, NOW - 3 * HOUR, NOW - 2.5 * HOUR, NOW).됨, false, '마지막 변경 전에 끝난 회차');
  assert.equal(P.미커밋판정(앞, NOW - 1 * HOUR, NOW - 1.5 * HOUR, NOW).됨, false, '보존 전에 끝난 회차');
  assert.equal(P.미커밋판정(앞, NOW - 3 * HOUR, NaN, NOW).됨, false);
  assert.equal(P.미커밋판정({ latest: NOW - 73 * HOUR }, NOW - 73 * HOUR, NaN, NOW).됨, true);
  assert.equal(P.미커밋판정({ latest: 0 }, 0, NaN, NOW).됨, false, '시각을 모르면 기다린다');
});

test('이어올리기 inspect의 git도 이 도구에서는 5분까지 기다린다', (t) => {
  const { copy, 정리 } = fixture(t);
  copy('slow', NOW - 7 * HOUR);
  const 한도 = [];
  const run = (cmd, args, timeout) => {
    if (args.includes('status') || args.includes('--cherry-pick')) 한도.push(timeout);
    const { spawnSync } = require('node:child_process');
    const r = spawnSync(cmd, args, { timeout, encoding: 'utf8', windowsHide: true });
    return { status: r.status, stdout: String(r.stdout || ''), stderr: String(r.stderr || '') };
  };
  const 답 = 정리({}, { run });
  assert.equal(답.치움.length, 1, JSON.stringify(답));
  assert.ok(한도.length >= 2, JSON.stringify(한도));
  assert.ok(한도.every((ms) => ms >= 300_000), JSON.stringify(한도));
});

test('기본 점검은 30분 지난 완료 사본만 먼저 치우고 6시간 미만의 미커밋과 검사 중 다시 쓰는 사본은 둔다', t => {
  const { main, copy, 정리, 상태쓰기 } = fixture(t);
  const done = copy('done', NOW - HOUR / 2);
  const young = copy('young', NOW - HOUR / 2 + 1);
  const dirty = copy('dirty', NOW - HOUR);
  const busy = copy('busy', NOW - HOUR);
  const unique = copy('unique', NOW - HOUR);
  const late = copy('late', NOW - HOUR);
  결과물(unique.wt, 'out/only.mp4', 'unique');
  오래(unique.wt, NOW - HOUR, 'out/only.mp4');
  for (const dir of [main, done.wt, late.wt]) 결과물(dir, 'out/a.mp4', 'same');
  오래(done.wt, NOW - HOUR, 'out/a.mp4');
  오래(late.wt, NOW - 1000, 'out/a.mp4');
  결과물(dirty.wt, 'a.txt', 'edit');
  오래(dirty.wt, NOW - HOUR, 'a.txt');
  상태쓰기({ dirty: { lastSuccessAt: new Date(NOW - 1000).toISOString() } });
  let calls = 0;
  const r = 정리(P.인자읽기(['--실행', '--json']), {
    명령줄들: () => calls++ ? path.basename(busy.wt) : '',
  });
  assert.deepEqual(r.치움.map(x => x.예약), ['done'], JSON.stringify(r));
  assert.equal(r.치움[0].같음, 1);
  assert.equal(fs.readFileSync(path.join(unique.wt, 'out/only.mp4'), 'utf8'), 'unique');
  for (const x of [young, dirty, busy, late]) assert.ok(fs.existsSync(x.wt));
  assert.equal(r.남김.filter(x => x.까닭.includes('조기 정리 제외')).length, 2);
  assert.ok(r.남김.some(x => x.까닭.includes('미커밋 변경 보존 6시간')));
  assert.ok(r.남김.some(x => x.까닭.includes('사용 중')));
});

test('대여 사본은 느린 git도 두 번 확인해 재사용하고, 늦은 변경이나 시간 초과 때는 보존한다', t => {
  const { cleanupWorktree } = require('../tools/클로드예약/실행.js');
  const { spawnSync } = require('node:child_process');
  const { main, copy } = fixture(t);
  const check = (id, hook) => {
    const { wt: dir, branch } = copy(id, NOW);
    const markerFile = dir + '.marker';
    fs.writeFileSync(markerFile + '.preserve', 'mine');
    const wt = { dir, branch, poolLease: { slotDir: dir, markerFile, token: 'mine' } };
    let count = 0;
    const logged = [];
    const r = cleanupWorktree({ wt, mainRepo: main, nodeBin: process.execPath, env: process.env,
      logStream: { write: text => logged.push(text) },
      spawnSyncImpl(cmd, args, opts) {
        if (cmd === process.execPath) return { status: 0, stdout: JSON.stringify({ 결과: '지워도 됨', 남은것: [] }) };
        if (args.includes('status')) {
          count++;
          if (opts.timeout < 60_000 || hook?.(dir, count) === 'timeout') {
            return { status: null, error: { code: 'ETIMEDOUT' } };
          }
        }
        return spawnSync(cmd, args, opts);
      } });
    assert.equal(count, 2, logged.join(''));
    if (hook) assert.equal(r.preserved, dir, logged.join(''));
    else assert.equal(r.kept, dir, logged.join(''));
    return r;
  };
  check('clean');
  check('slow', (_, n) => n === 2 ? 'timeout' : '');
  for (const [id, rel] of [['dirty', 'a.txt'], ['new', 'new.txt'], ['ignored', 'out/new.mp4']]) {
    check(id, (dir, n) => { if (n === 2) 결과물(dir, rel, 'late'); });
  }
  const late = check('media', (dir, n) => {
    if (n === 2) {
      const exclude = path.join(main, '.git/info/exclude');
      fs.appendFileSync(exclude, '\n*.mp4\n');
      결과물(dir, 'docs/마케팅/late.mp4', 'late');
    }
  });
  assert.equal(late.checks.recheckMarketingSame, false);
});

test('인자 · 쓰는 법', () => {
  assert.deepEqual(P.인자읽기(['--실행', '--시간', '12', '--json']).시간, 12);
  assert.equal(P.인자읽기(['--상태', 'x']).상태, path.resolve('x'));
  assert.throws(() => P.인자읽기(['--모름']), /모르는 인자/);
  assert.throws(() => P.인자읽기(['--시간']), /값이 없다/);
  const 줄 = [];
  assert.equal(P.실행(['--모름'], { log: (s) => 줄.push(s) }), 2);
  assert.match(줄[0], /쓰는 법/);
});
