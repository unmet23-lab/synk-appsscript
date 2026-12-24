'use strict';
// 일꾼시험 — 서버를 부르지 않는 부분만 본다: 쓸 수 있나의 판단과 ssh 응답 읽기(11-26).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const 일꾼 = require('../tools/일꾼시험.js');

test('커밋과 작업본 원격 시험은 설치된 일꾼 Rust를 먼저 쓰고 Cargo 쓰기 위치는 유지한다', t => {
  let 커밋;
  const 작업 = '1700000000000-1-abcdef', 기준 = 'a'.repeat(40);
  일꾼.실행({ 작업, 머리: 기준, 시험: [], 한도ms: 60000, 주소:'worker', ssh인자: () => [],
    돌림: (_, args, opts) => { 커밋 = opts.input; return { status:255 }; } });
  const 작업본 = 일꾼.작업본원격명령({ 작업, 기준 });
  assert.ok(Buffer.byteLength(작업본) < 8000);
  for (const 글 of [커밋, 작업본]) {
    const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk test rust-'));
    t.after(() => fs.rmSync(임시, { recursive:true, force:true }));
    const 설정 = 글.match(/^if \[ -x "\/opt\/synk-worker\/rust\/cargo\/bin\/cargo" [^\n]*\n[\s\S]*?^fi$/m)?.[0];
    assert.ok(설정);
    const 가짜 = 설정.replaceAll('/opt/synk-worker/rust', '$PWD/toolchain');
    const 명령 = `set -eu
cd -- "$WORKER_TEST_DIR"
export CARGO_HOME="$PWD/cache"
unset RUSTUP_HOME RUSTUP_AUTO_INSTALL
old="$PATH"
(
${가짜}
test "$PATH" = "$old"
)
mkdir -p toolchain/cargo/bin toolchain/rustup
touch toolchain/rustup/settings.toml
for program in cargo rustc; do
  printf '#!/bin/sh\\nif [ "$1" = --version ]; then [ "$RUSTUP_AUTO_INSTALL" = 0 ] && test -f "$RUSTUP_HOME/ready" || exit 1; fi\\necho ready\\n' > "toolchain/cargo/bin/$program"
  chmod +x "toolchain/cargo/bin/$program"
done
(
${가짜}
test "$PATH" = "$old"
test -z "\${RUSTUP_HOME+x}"
)
touch toolchain/rustup/ready
${가짜}
test -z "\${RUSTUP_AUTO_INSTALL+x}"
test "$CARGO_HOME" = "$PWD/cache" && test "$RUSTUP_HOME" = "$PWD/toolchain/rustup" || exit 1
test "$PATH" = "$PWD/toolchain/cargo/bin:$old"
test "$(cargo)" = ready
test "$(rustc)" = ready`;
    const 확인 = spawnSync('git', ['-c','alias.test-worker-rust=!bash -s','test-worker-rust'],
      { cwd:임시, input:명령, encoding:'utf8', windowsHide:true,
        env:{ ...깨끗한시험git환경(), GIT_CEILING_DIRECTORIES:path.dirname(임시), WORKER_TEST_DIR:임시.replaceAll('\\','/') } });
    assert.equal(확인.status, 0, 확인.stderr);
  }
});

/** 시험 저장소를 다루는 git — 대소문자 무관하게 모든 GIT_* 변수(Git_Index_File · GIT_COMMON_DIR 등)를 제거한다(r2 GA1 · GA14). */
function 깨끗한시험git환경(base = process.env) {
  const e = { ...base };
  for (const k of Object.keys(e)) if (/^git_/i.test(k)) delete e[k];
  return e;
}
/** 실제 원본 저장소 읽기용 git — 외부 인덱스·객체·참조 경로 변수는 제거하되 호출자의 safe.directory 등 GIT_CONFIG_*는 보존한다(r3 GA6). */
function 읽기전용git환경(base = process.env) {
  const e = { ...base };
  for (const k of Object.keys(e)) if (/^git_/i.test(k) && !/^git_config_(?:count|key_\d+|value_\d+|parameters)$/i.test(k)) delete e[k];
  return e;
}
const git환경 = 깨끗한시험git환경();
const 원본읽기git환경 = 읽기전용git환경();

test('격리 Git은 Windows의 파일 쓰기에만 병렬 설정을 붙이고 사용자 설정과 작은 상한을 지킨다', () => {
  const 입력 = ['checkout', '--detach', '--force', '-q', 'HEAD'];
  const 인자 = (env = {}, 플랫폼 = 'win32', 코어 = 24, 답 = { status: 1 }, 명령 = 입력) =>
    일꾼.격리Git인자('격리', 명령, env, 플랫폼, 코어, (폴더, args, 옵션) => {
      assert.equal(폴더, '격리');
      assert.deepEqual(args, ['config', '--get', 'checkout.workers']);
      assert.equal(옵션.env, env);
      return 답;
    });
  assert.deepEqual(인자(), ['-c', 'checkout.workers=5', ...입력]);
  assert.deepEqual(인자({ SYNK_LOCAL_TEST_CONCURRENCY: '24' }), ['-c', 'checkout.workers=5', ...입력]);
  assert.deepEqual(인자({}, 'win32', 12), ['-c', 'checkout.workers=3', ...입력]);
  assert.deepEqual(인자({ SYNK_LOCAL_TEST_CONCURRENCY: '2' }), ['-c', 'checkout.workers=2', ...입력]);
  assert.equal(인자({ SYNK_LOCAL_TEST_CONCURRENCY: '1' }), 입력);
  assert.equal(인자({ SYNK_LOAD_GUARD: 'off' }), 입력);
  assert.equal(인자({}, 'linux'), 입력);
  assert.equal(인자({}, 'win32', 4), 입력);
  for (const 답 of [{ status: 0, stdout: '1' }, { status: 128 }, { status: 1, stderr: '오류' }, { status: null, error: Error() }]) {
    assert.equal(인자({}, 'win32', 24, 답), 입력);
  }
  for (const 명령 of [['clean'], ['update-ref'], ['clone']]) assert.equal(인자({}, 'win32', 24, undefined, 명령), 명령);
  const 희소 = ['sparse-checkout', 'set', '--no-cone', '--stdin'];
  assert.deepEqual(인자({}, 'win32', 8, undefined, 희소), ['-c', 'checkout.workers=2', ...희소]);
  assert.equal(입력[0], 'checkout');
});

function 가짜저장소(t, url) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-일꾼시험-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', '-b', 'master'], { cwd: 폴더, env: git환경 });
  execFileSync('git', ['remote', 'add', 'origin', url], { cwd: 폴더, env: git환경 });
  return 폴더;
}

test('격리 전용 부모는 등록한 다른 드라이브의 같은 폴더만 허용하고 조건이 달라지면 기본값으로 돌아간다', (t) => {
  const 경고 = t.mock.method(process.stderr, 'write', () => true);
  const 등록 = { version: 1, dir: 'X:\\private\\scratch', dev: '1', ino: '2', birthtimeNs: '3' };
  const 파일 = {
    readFileSync: () => JSON.stringify(등록),
    realpathSync: { native: p => p },
    lstatSync: () => ({ isDirectory: () => true, isSymbolicLink: () => false, dev: 1n, ino: 2n, birthtimeNs: 3n }),
    statfsSync: () => ({ bsize: 4096, bavail: 4 * 1024 ** 2 }),
  };
  const 선택 = ({ 바꿈, 설정, 원본 = 'X:\\work', 플랫폼 = 'win32', 기본 = 'Y:\\tmp' } = {}) =>
    일꾼.격리전용부모(원본, { LOCALAPPDATA: 'Y:\\local', ...설정 }, { 플랫폼, 기본, 파일: { ...파일, ...바꿈 } });
  assert.equal(선택(), 등록.dir);
  assert.equal(선택({ 원본: 'Y:\\repo' }), 등록.dir);
  assert.equal(선택({ 플랫폼: 'linux' }), null);
  assert.equal(선택({ 바꿈: { readFileSync: () => { throw Object.assign(Error(), { code: 'ENOENT' }); } } }), null);
  assert.equal(경고.mock.callCount(), 0);
  assert.equal(선택({ 기본: 'x:\\tmp' }), null);
  assert.equal(선택({ 원본: 'x:\\PRIVATE' }), null);
  assert.equal(선택({ 원본: 등록.dir }), null);
  assert.equal(선택({ 설정: { SYNK_LOAD_GUARD: 'off' } }), null);
  for (const 바꿈 of [
    { readFileSync: () => '{' }, { readFileSync: () => { throw Error('없음'); } },
    { realpathSync: { native: () => 'X:\\other' } }, { statfsSync: () => ({ bsize: 4096, bavail: 1 }) },
    ...[{ dev: 4n }, { ino: 0n }, { ino: 5n }, { birthtimeNs: 1n }, { isSymbolicLink: () => true }].map(d =>
      ({ lstatSync: () => ({ ...파일.lstatSync(), ...d }) })),
  ]) assert.equal(선택({ 바꿈 }), null);
  assert.ok(경고.mock.calls.some(c => String(c.arguments[0]).includes('여유 공간')));
  assert.ok(경고.mock.calls.every(c => !String(c.arguments[0]).includes(등록.dir)));
});

test('격리 사본은 선택한 위치를 쓰고 그곳에 만들 수 없을 때만 기본 위치에서 다시 만든다', (t) => {
  const 원본 = 가짜저장소(t, 'https://example.invalid/disks.git');
  const 전용 = fs.realpathSync.native(가짜저장소(t, 'https://example.invalid/place.git'));
  const 경고 = t.mock.method(process.stderr, 'write', () => true);
  for (const 부모 of [전용, path.join(전용, '없음')]) {
    const 열린 = 일꾼.격리사본만들기(원본, () => 부모);
    try {
      const 예상 = 부모 === 전용 ? 전용 : fs.realpathSync.native(os.tmpdir());
      assert.equal(path.dirname(열린.사본), 예상);
      assert.equal(경고.mock.callCount(), 부모 === 전용 ? 0 : 1);
    } finally { 열린.닫기(); }
    assert.equal(fs.existsSync(열린.사본), false);
  }
  assert.match(경고.mock.calls[0].arguments[0], /전용 위치에 생성 실패/);
  assert.ok(fs.existsSync(전용));
});

test('격리 사본은 많은 파일의 바이트와 희소 예외를 지키고 다시 맞출 때 잔재와 변경을 걷는다', (t) => {
  const root = 가짜저장소(t, 'https://example.invalid/isolated.git');
  const g = (cwd, ...args) => execFileSync('git', args, { cwd, env: git환경, windowsHide: true, encoding: 'utf8' }).trim();
  const 쓰기 = (상대, 값) => {
    const 곳 = path.join(root, 상대);
    fs.mkdirSync(path.dirname(곳), { recursive: true });
    fs.writeFileSync(곳, 값);
  };
  쓰기('tools/lib/일꾼자리희소.txt', '/*\n!*.png\n/자료/남길.png\n');
  쓰기('자료/남길.png', Buffer.from([0, 255, 0]));
  쓰기('자료/뺄.png', '제외');
  const 파일들 = Array.from({ length: 132 }, (_, i) => ['자료/칸 ' + i + '.bin', Buffer.from([0, i, 10, 13, 255])]);
  for (const [p, b] of 파일들) 쓰기(p, b);
  g(root, 'add', '-f', '.');
  g(root, '-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture');
  const 머리 = g(root, 'rev-parse', 'HEAD');
  const 열린 = 일꾼.격리사본만들기(root);
  t.after(열린.닫기);
  const 사본 = 열린.사본;
  쓰기(파일들[0][0], '작업 중');
  for (let 회 = 0; 회 < 2; 회++) {
    // 별도 프로세스에만 설정하고 Git이 실제 받은 인자를 본다. 둘째 실행은 가드를 끈 재시도다.
    const 추적 = path.join(root, 'git-' + 회 + '.jsonl');
    const env = { ...git환경, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(root, '빈설정'),
      GIT_TRACE2_EVENT: 추적, SYNK_LOCAL_TEST_CONCURRENCY: '2', SYNK_LOAD_GUARD: 회 ? 'off' : 'on' };
    execFileSync(process.execPath, ['-e', 'require(process.argv[1]).격리사본맞추기(process.argv[2], process.argv[3], process.argv[4], [])',
      require.resolve('../tools/일꾼시험.js'), 사본, root, 머리], { env, windowsHide: true });
    const 호출 = fs.readFileSync(추적, 'utf8').trim().split(/\r?\n/).map(s => JSON.parse(s))
      .filter(e => e.event === 'start' && e.argv.includes('checkout')).map(e => e.argv.slice(1));
    const 병렬 = !회 && process.platform === 'win32' && os.availableParallelism?.() >= 8;
    assert.deepEqual(호출, [[...(병렬 ? ['-c', 'checkout.workers=2'] : []), 'checkout', '--detach', '--force', '-q', 머리]]);
    assert.equal(g(사본, 'rev-parse', 'HEAD'), 머리);
    assert.equal(g(사본, 'status', '--porcelain'), '');
    assert.doesNotMatch(g(사본, 'config', '--local', '--list'), /checkout\.workers=/i);
    assert.equal(fs.existsSync(path.join(사본, '자료/뺄.png')), false);
    assert.deepEqual(fs.readFileSync(path.join(사본, '자료/남길.png')), Buffer.from([0, 255, 0]));
    for (const [p, b] of 파일들) assert.deepEqual(fs.readFileSync(path.join(사본, p)), b);
    if (!회) {
      fs.writeFileSync(path.join(사본, 파일들[0][0]), '변경');
      fs.writeFileSync(path.join(사본, '임시'), '잔재');
    }
  }
  assert.equal(fs.readFileSync(path.join(root, 파일들[0][0]), 'utf8'), '작업 중');
  // 같은 이름으로 바꿔 놓은 폴더를 치우지 않는다. 번호만 다르게 보여 주고 실제 사본은 그대로 둔다.
  const 원래 = fs.lstatSync;
  const 바꿔보기 = t.mock.method(fs, 'lstatSync', (p, opt) => {
    const d = 원래(p, opt);
    if (p === 사본 && opt?.bigint) d.ino += 1n;
    return d;
  });
  const 경고 = t.mock.method(process.stderr, 'write', () => true);
  try {
    열린.닫기();
    assert.ok(fs.existsSync(사본));
    assert.ok(경고.mock.calls.some(c => String(c.arguments[0]).includes('교체됐다')));
  } finally { 바꿔보기.mock.restore(); 경고.mock.restore(); }
  열린.닫기();
  assert.equal(fs.existsSync(사본), false);
});

test('PC 시험은 끝난 주인의 하루 지난 사본만 회수하고 활성 사본, 교체된 경로와 원본은 보존한다', (t) => {
  const root = fs.realpathSync(가짜저장소(t, 'https://example.invalid/lease.git'));
  const tmp = path.join(root, '.tmp');
  const 앞판 = execFileSync(process.execPath, ['-e', `
    const { PC사본빌리기 } = require(process.argv[1]);
    console.log(JSON.stringify(Array.from({length: 4}, () => PC사본빌리기(process.argv[2]).사본)));`,
    require.resolve('../tools/일꾼시험.js'), root], { encoding: 'utf8' });
  const [오래, 최근, 바꾼것, 연결] = JSON.parse(앞판);
  const 활성 = 일꾼.PC사본빌리기(root);
  const 원본 = path.join(root, '보존');
  fs.mkdirSync(원본);
  fs.writeFileSync(path.join(원본, 'a'), '원본');
  fs.rmdirSync(연결);
  fs.symlinkSync(원본, 연결, 'junction');
  fs.renameSync(바꾼것, 바꾼것 + '-옮김');
  fs.mkdirSync(바꾼것);
  const 표없음 = path.join(tmp, 'worker-pc-Abc123');
  fs.mkdirSync(표없음);
  const 전날 = new Date(Date.now() - 25 * 60 * 60e3);
  for (const p of [오래, 바꾼것, 연결, 활성.사본]) fs.utimesSync(p + '.owner.json', 전날, 전날);
  const 다음 = 일꾼.PC사본빌리기(root);
  assert.ok(!fs.existsSync(오래) && !fs.existsSync(오래 + '.owner.json'));
  for (const p of [최근, 바꾼것, 활성.사본, 연결, 표없음]) assert.ok(fs.existsSync(p), p);
  assert.equal(fs.readFileSync(path.join(원본, 'a'), 'utf8'), '원본');
  for (const 실행 of [활성, 다음]) {
    실행.반납();
    assert.ok(!fs.existsSync(실행.사본) && !fs.existsSync(실행.사본 + '.owner.json'));
  }
});

test('PC 커밋 시험은 임시 사본을 못 지워도 얻은 결과와 원래 오류를 그대로 내고 경고만 남긴다', (t) => {
  const root = fs.realpathSync(가짜저장소(t, 'https://example.invalid/release.git'));
  const 쓰기 = (이름, 글) => {
    fs.mkdirSync(path.dirname(path.join(root, 이름)), { recursive: true });
    fs.writeFileSync(path.join(root, 이름), 글);
  };
  쓰기('tools/lib/일꾼자리희소.txt', '/*\n');
  쓰기('tools/관련시험.js', "exports.돌리기 = ({시험}) => { if (시험[0] === '깨짐') throw Error('시험 실행기 오류'); return {통과함: true, 시험}; };\n");
  const g = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', stdio: 'pipe', windowsHide: true, env: git환경 }).trim();
  g('add', '-A');
  g('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture');
  const 머리 = g('rev-parse', 'HEAD');
  const 원래지우기 = fs.rmSync, 원래경고 = process.stderr.write;
  const 경고 = [];
  // Windows에서 백신이나 색인기가 사본을 잡고 있을 때처럼 반납의 지우기만 EBUSY로 실패시킨다.
  fs.rmSync = function (p, ...나머지) {
    if (/[\\/]worker-pc-[a-zA-Z0-9]{6}$/.test(String(p))) throw Object.assign(Error('resource busy or locked'), { code: 'EBUSY' });
    return 원래지우기.call(this, p, ...나머지);
  };
  process.stderr.write = function (s, ...나머지) {
    if (String(s).startsWith('[일꾼] 경고: PC 시험 임시 사본')) { 경고.push(String(s)); return true; }
    return 원래경고.call(this, s, ...나머지);
  };
  try {
    assert.deepEqual(일꾼.PC커밋시험(root, 머리, ['tests/a.test.js']), { 통과함: true, 시험: ['tests/a.test.js'] });
    assert.throws(() => 일꾼.PC커밋시험(root, 머리, ['깨짐']), (e) => /^PC 시험 실행 실패 — /.test(e.message) && e.code === undefined);
  } finally {
    fs.rmSync = 원래지우기;
    process.stderr.write = 원래경고;
  }
  assert.equal(경고.length, 2);
  for (const 줄 of 경고) assert.match(줄, /^\[일꾼\] 경고: PC 시험 임시 사본을 치우지 못했다 \(.+worker-pc-\w{6}\) — EBUSY\n$/);
  const 남은 = fs.readdirSync(path.join(root, '.tmp')).filter((이름) => /^worker-pc-[a-zA-Z0-9]{6}$/.test(이름));
  assert.equal(남은.length, 2);
  for (const 이름 of 남은) assert.ok(fs.existsSync(path.join(root, '.tmp', 이름 + '.owner.json')), '소유 표식이 남아 하루 뒤 다음 실행이 회수한다');
});

test('일꾼 자리 희소 규칙은 tests 밖 시험이 여는 회사 PULSE 그림, 맞춤도구 그림, 브랜드킷 SVG를 실제 희소 checkout에서 남긴다', (t) => {
  // gitignore식 check-ignore는 부모 폴더 제외를 먼저 따르므로, 자리와 같은 sparse-checkout --no-cone으로 확인한다.
  const 원본 = path.join(__dirname, '..');
  const 추적 = (무늬) => execFileSync('git', ['-C', 원본, 'ls-files', '-z', '--', 무늬], { encoding: 'utf8', windowsHide: true, env: 원본읽기git환경 }).split('\0').filter(Boolean);
  const 회사그림 = 'docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/assets/request/';
  const 남길것 = [
    `${회사그림}model-scene-m03.webp`,
    추적(`${회사그림}sheet-dodam-*.webp`)[0],
    추적('docs/마케팅/맞춤도구/assets/*.webp')[0],
    'docs/홍보물/마케팅실행_20260909/브랜드킷/SYNK-Paper-정밀.svg',
  ];
  for (const p of 남길것) assert.ok(p && 추적(p).length === 1, `저장소가 추적하는 파일이어야 한다: ${p}`);
  const 뺄것 = ['docs/마케팅/온라인마케팅지도/engagement/다른곳/x.webp', 'docs/홍보물/마케팅실행_20260909/브랜드킷/배치용/x.svg', '영상/x.mp4'];
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-worker-sparse-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const git = (args, input) => execFileSync('git', ['-C', 폴더, ...args], { encoding: 'utf8', input, stdio: 'pipe', windowsHide: true, env: git환경 });
  git(['init', '-q']);
  for (const p of [...남길것, ...뺄것]) {
    fs.mkdirSync(path.dirname(path.join(폴더, p)), { recursive: true });
    fs.writeFileSync(path.join(폴더, p), p);
  }
  git(['add', '-f', '.']);
  git(['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture']);
  const 규칙 = fs.readFileSync(path.join(원본, 'tools/lib/일꾼자리희소.txt'), 'utf8').replace(/\r\n/g, '\n');
  git(['sparse-checkout', 'set', '--no-cone', '--stdin'], 규칙);
  for (const p of 남길것) assert.ok(fs.existsSync(path.join(폴더, p)), `희소 규칙이 남겨야 한다: ${p}`);
  for (const p of 뺄것) assert.ok(!fs.existsSync(path.join(폴더, p)), `희소 규칙이 빼야 한다: ${p}`);
});

test('꾸러미 올리기는 git과 시험이 없을 때 두 시간이 지난 tmp_pack 일반 파일만 치운다', (t) => {
  const 홈 = 가짜저장소(t, 'https://example.invalid/worker.git');
  const GNU도구 = spawnSync('git', ['-c', 'alias.worker-shell=!sh -s', 'worker-shell'], {
    cwd: 홈, input: 'for cmd in find df date; do "$cmd" --version | grep -q GNU || exit 1; done\n',
  });
  if (GNU도구.status !== 0) return t.skip('일꾼 올리기 셸에는 GNU find, df, date가 필요하다');
  const 저장소 = path.join(홈, 'repo');
  execFileSync('git', ['init', '-q', 저장소]);
  const 묶음 = path.join(저장소, '.git', 'objects', 'pack');
  fs.mkdirSync(path.join(홈, 'jobs'));
  fs.mkdirSync(path.join(홈, 'slot'));
  const 과거 = new Date(Date.now() - 121 * 60_000);
  const 최근 = new Date(Date.now() - 119 * 60_000);
  const 임시 = path.join(묶음, 'tmp_pack_old');
  const 신생 = path.join(묶음, 'tmp_pack_new');
  const 정식 = path.join(묶음, 'pack-keep.pack');
  const 하위 = path.join(묶음, 'tmp_pack_dir');
  fs.mkdirSync(하위);
  const 안쪽 = path.join(하위, 'tmp_pack_nested');
  for (const f of [임시, 신생, 정식, 안쪽]) {
    fs.writeFileSync(f, '유지할 내용');
    fs.utimesSync(f, 과거, f === 신생 ? 최근 : 과거);
  }
  fs.utimesSync(하위, 과거, 과거);
  const 작업 = '1700000000000-1-aaaaaa';
  const 도구폴더 = path.join(홈, 'bin');
  fs.mkdirSync(도구폴더);
  fs.writeFileSync(path.join(도구폴더, 'ps'), '#!/bin/sh\nprintf "%s\\n" "$WORKER_TEST_PROCESSES"\nexit "$PS_STATUS"\n', { mode: 0o755 });
  // git의 셸에서 운영 명령을 그대로 돈다. flock과 ps의 응답만 바꾼다.
  const 올리기 = (목록, 잠금 = 0, 조회상태 = 0, 실제공유잠금 = false, 임대미지원 = process.platform !== 'linux') => {
    const 입력 = `export HOME="$PWD"
export PATH="$HOME/bin:$PATH"
${실제공유잠금 ? 'exec 5>>"$HOME/slot/.maintenance.lock"; flock -s 5 || exit 1' : `flock() { [ "$2" != "${잠금}" ]; }`}
${임대미지원 ? 'python3() { return 1; }' : ''}
printf 'bundle' | (${일꾼.올리기명령(작업)})
`;
    const p = spawnSync('git', ['-c', 'alias.worker-shell=!sh -s', 'worker-shell'], {
      cwd: 홈, input: 입력, encoding: 'utf8', env: { ...process.env, WORKER_TEST_PROCESSES: 목록, PS_STATUS: String(조회상태) },
    });
    assert.equal(p.status, 0, p.stderr);
    assert.match(p.stdout, /^@@free-bytes \d+$/m);
    assert.equal(fs.readFileSync(path.join(홈, 'jobs', 작업 + '.bundle'), 'utf8'), 'bundle');
  };
  for (const 상태 of [['S sshd sshd', 6], ['S sshd sshd', 7], ['S git git fetch'], ['D git-pack-object git-pack-objects'],
    ['T git git gc'], ['Sl node node --test a.js'], ['Sl node-MainThread node tests/direct.test.cjs'], ['Sl node-MainThread node --test a.js'], ['Sl MainThread /usr/local/bin/node --test a.js'], ['R node node tools/lib/관련시험몰이.cjs'], ['', 0, 2]]) {
    올리기(...상태);
    assert.ok(fs.existsSync(임시), '잠긴 자리, 실행 중인 git이나 시험, 확인 오류면 오래된 파일도 남긴다');
  }
  if (process.platform === 'linux') {
    올리기('S sshd sshd', 0, 0, true);
    assert.ok(fs.existsSync(임시), '준비나 시험이 공유 잠금을 쥔 동안에는 ps에 git이 아직 없어도 보존한다');
  }
  const 지난꾸러미 = path.join(홈, 'jobs', '1699999999999-2-bbbbbb.bundle');
  const 지난참조 = 'refs/synk-worker/1699999999999-2-bbbbbb';
  const 객체 = execFileSync('git', ['-C', 저장소, 'hash-object', '-w', '--stdin'], { input: '이전 작업', encoding: 'utf8' }).trim();
  execFileSync('git', ['-C', 저장소, 'update-ref', 지난참조, 객체]);
  fs.writeFileSync(지난꾸러미, '이전 작업');
  fs.utimesSync(지난꾸러미, 과거, 과거);
  올리기('S sshd sshd', 0, 0, false, true);
  assert.ok(fs.existsSync(임시) && !fs.existsSync(지난꾸러미), '임대가 없어도 유휴 상태면 이전 작업의 꾸러미는 정리한다');
  assert.equal(spawnSync('git', ['-C', 저장소, 'show-ref', '--verify', '--quiet', 지난참조]).status, 1);
  올리기('Z git [git] <defunct>\nS sshd sshd');
  assert.equal(fs.existsSync(임시), process.platform !== 'linux', '리눅스는 오래된 파일을 지우고 임대를 쓸 수 없는 호스트는 보존한다');
  for (const f of [신생, 정식, 하위, 안쪽]) assert.ok(fs.existsSync(f), f);
  if (process.platform === 'linux') {
    // 디스크가 가득 차 팩 폴더 안의 보관 이름만 남았어도 다음 올리기가 정리 도구를 불러 원래 이름으로 되돌린다(GA2).
    fs.unlinkSync(신생);
    const 보관 = path.join(묶음, '.synk-worker-pack-full-tmp_pack_full');
    fs.writeFileSync(보관, '가득 찬 디스크에서 옮긴 팩');
    올리기('S sshd sshd');
    assert.equal(fs.readFileSync(path.join(묶음, 'tmp_pack_full'), 'utf8'), '가득 찬 디스크에서 옮긴 팩');
    assert.ok(!fs.existsSync(보관), '팩 폴더 안의 보관 이름을 남기지 않는다');
  }
  const 시험셸 = fs.readFileSync(path.join(__dirname, '../tools/일꾼/시험.sh'), 'utf8').replace(/\r\n/g, '\n');
  const 대기만료 = spawnSync('git', ['-c', 'alias.worker-bash=!bash -s', 'worker-bash'], {
    cwd: 홈, input: 'export HOME="$PWD"\nflock() { return 1; }\n' + 시험셸,
    env: { ...process.env, JOB: 작업 }, encoding: 'utf8',
  });
  assert.equal(대기만료.status, 0, 대기만료.stderr);
  assert.match(대기만료.stdout, /^@@결과 204$/m);
  assert.ok(!fs.existsSync(path.join(홈, 'jobs', 작업 + '.bundle')), '공유 잠금을 얻지 못한 작업도 자기 꾸러미를 반납한다');
});

test('꾸러미 올리기 명령은 Windows ssh가 자르는 8KB보다 짧고, 압축해 넣은 정리 도구를 풀면 임시묶음.py와 바이트까지 같다', () => {
  // 이 명령은 ssh의 인자로 간다. Windows ssh는 원격 명령을 약 8,192바이트에서 잘라 bash -c가 「unexpected EOF」로 깨진다(12-03 실측).
  const 명령 = 일꾼.올리기명령('1234567890123-1-abcdef');
  const 길이 = Buffer.byteLength(명령, 'utf8');
  assert.ok(길이 < 8000, `올리기 명령이 ${길이}바이트다(UTF-8) — 8,000 아래여야 Windows ssh가 자르지 않는다`);
  const 넣음 = /python3 -c 'import base64,zlib;exec\(zlib\.decompress\(base64\.b64decode\("([A-Za-z0-9+\/=]+)"\)\)\)' "\$HOME\/repo\/\.git" "\$idle" /.exec(명령);
  assert.ok(넣음, '정리 도구를 압축해 넣고 지금처럼 저장소와 유휴 확인을 인자로 준다');
  assert.equal(명령.split('python3 ').length, 2, '정리 도구는 한 번만 부른다');
  const 원문 = fs.readFileSync(path.join(__dirname, '../tools/일꾼/임시묶음.py'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(zlib.inflateSync(Buffer.from(넣음[1], 'base64')).equals(Buffer.from(원문, 'utf8')), '풀어 낸 코드가 임시묶음.py(줄끝 \\n)와 다르다');
});

test('임시 팩 정리는 실제 git fetch와 경합하거나 다른 프로세스가 연 파일을 보존한다', {
  skip: process.platform !== 'linux' && 'Linux 커널의 파일 임대가 필요하다',
}, () => {
  const r = spawnSync('python3', ['-B', path.join(__dirname, 'fixtures/worker-pack-race.py')], {
    encoding: 'utf8', timeout: 30000, windowsHide: true,
  });
  assert.equal(r.status, 0, r.error?.message || r.stderr);
});

test('올리기 응답은 여유가 5GB 미만이면 성공과 실패 모두에 한 줄 경고한다', () => {
  const 보관 = '[일꾼] 임시 팩 복구 대기. 원래 이름 사용 중, 보관 위치 /tmp/fixture';
  const 경고들 = [];
  assert.equal(일꾼.올리기응답({ status: 0, stderr: '기타 출력\n' + 보관 }, (s) => 경고들.push(s)), null);
  assert.deepEqual(경고들, [보관]);
  const 긴보관 = 보관 + 'x'.repeat(180);
  const 실패경고 = [];
  const 실패 = 일꾼.올리기응답({ status: 1, stderr: 긴보관 + '\ndisk full' }, (s) => 실패경고.push(s));
  assert.equal(실패.못씀, '꾸러미를 못 올렸다 — disk full');
  assert.deepEqual(실패경고, [긴보관]);
  for (const status of [0, 1]) {
    for (const [출력, 줄수] of [['@@free-bytes 0', 1], ['@@free-bytes 4999999999', 1], ['@@free-bytes 5000000000', 0], ['', 0]]) {
      const 줄 = [];
      const r = 일꾼.올리기응답({ status, stdout: Buffer.from(출력 + '\n'), stderr: 'disk full' }, (s) => 줄.push(s));
      assert.equal(줄.length, 줄수);
      if (줄수) assert.match(줄[0], /^\[일꾼\] 경고: [^\r\n]*5GB 미만[^\r\n]*$/);
      if (status) assert.match(r.못씀, /disk full/);
      else assert.equal(r, null);
    }
  }
});

test('꾸러미올리기 — 부를 때마다 새 작업 이름의 꾸러미를 만들어 올리고 임시 참조와 파일을 남기지 않는다, 올리기 실패는 늘못씀이 아니다(12-18)', (t) => {
  // 이 시험은 모듈의 git(process.env)으로 임시 저장소에 참조를 만든다 — 훅에서 불려 GIT_DIR 따위가 있으면 다른 저장소를 건드리지 않게 잠시 뺀다
  const 뺀 = Object.entries(process.env).filter(([k]) => /^git_/i.test(k));
  for (const [k] of 뺀) delete process.env[k];
  t.after(() => { for (const [k, v] of 뺀) process.env[k] = v; });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-꾸러미-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const g = (...a) => execFileSync('git', ['-c', 'user.name=시험', '-c', 'user.email=test@example.invalid', ...a], { cwd: root, encoding: 'utf8', env: git환경 }).trim();
  g('init', '-q', '-b', 'master');
  fs.writeFileSync(path.join(root, 'a.txt'), '1\n');
  g('add', '-A');
  g('commit', '-q', '-m', '바탕');
  fs.writeFileSync(path.join(root, 'a.txt'), '2\n');
  g('commit', '-q', '-am', '머리');
  const 바탕 = g('rev-parse', 'HEAD~1'), 머리 = g('rev-parse', 'HEAD');
  const 받음 = [];
  const 올림 = (명령, 인자, 옵션) => { 받음.push({ 명령, 원격: 인자[인자.length - 1], 입력: 옵션.input }); return { status: 0, stdout: '@@free-bytes 99999999999\n', stderr: '' }; };
  const 입력 = { root, 머리, 바탕, 주소: '203.0.113.7', ssh인자: (a) => [`runner@${a}`], 올림 };
  const 하나 = 일꾼.꾸러미올리기(입력), 둘 = 일꾼.꾸러미올리기(입력);
  assert.match(하나.작업, /^\d{13}-\d+-[0-9a-f]{6}$/, JSON.stringify(하나));
  assert.match(둘.작업, /^\d{13}-\d+-[0-9a-f]{6}$/, JSON.stringify(둘));
  assert.notEqual(하나.작업, 둘.작업, '시험.sh가 지운 꾸러미 자리를 다시 쓰지 않게 새 이름으로 올린다');
  assert.deepEqual(받음.map((x) => x.명령), ['ssh', 'ssh']);
  assert.ok(받음[0].원격.includes(`~/jobs/'${하나.작업}'.bundle`) && 받음[1].원격.includes(`~/jobs/'${둘.작업}'.bundle`));
  assert.match(받음[0].입력.subarray(0, 20).toString('latin1'), /^# v[23] git bundle/);
  assert.equal(g('for-each-ref', 'refs/synk-worker/'), '', '임시 참조를 지운다');
  for (const x of [하나, 둘]) assert.equal(fs.existsSync(path.join(os.tmpdir(), `synk-일꾼-${x.작업}.bundle`)), false, '임시 꾸러미 파일을 지운다');
  // 올리기가 실패하면 못씀이지만 늘못씀은 아니다 — git-publish-core가 관련시험.js에 일꾼못씀으로 넘긴다
  const 실패 = 일꾼.꾸러미올리기({ ...입력, 올림: () => ({ status: 1, stdout: '', stderr: 'disk full' }) });
  assert.deepEqual(실패, { 못씀: '꾸러미를 못 올렸다 — disk full' });
});

test('판마다꾸러미 — 첫 판은 준비가 올린 꾸러미로, 그 뒤 판은 새로 올린 꾸러미로 돈다 · 다시 올리지 못하면 돌지 않고 되돌린다(12-18)', () => {
  const 올림 = [], 돎 = [];
  const 새것 = [{ 작업: '1700000000001-1-bbbbbb' }, { 못씀: '꾸러미를 못 올렸다 — disk full' }];
  const 실행 = 일꾼.판마다꾸러미({ 작업: '1700000000000-1-aaaaaa', 올리기: () => { 올림.push(1); return 새것.shift(); },
    돌기: (입력, 작업) => { 돎.push([입력.시험, 작업]); return { 몰이: { status: 0 }, 초: 3 }; } });
  assert.deepEqual(실행({ 시험: ['a'] }), { 몰이: { status: 0 }, 초: 3 });
  assert.equal(올림.length, 0, '첫 판은 다시 올리지 않는다');
  assert.equal(실행({ 시험: ['b'] }).초, 3);
  assert.deepEqual(돎, [[['a'], '1700000000000-1-aaaaaa'], [['b'], '1700000000001-1-bbbbbb']]);
  const 셋째 = 실행({ 시험: ['c'] });
  assert.deepEqual(셋째, { 되돌림: '꾸러미를 다시 올리지 못했다 — 꾸러미를 못 올렸다 — disk full' });
  assert.equal(돎.length, 2, '다시 올리지 못하면 돌지 않는다');
  // 관련시험.js는 다시 올리기 실패를 또 다시 돌지 않는다
  assert.equal(require('../tools/관련시험.js').다시돌만한가(셋째, 1), false);
  const 던짐 = 일꾼.판마다꾸러미({ 작업: 'a', 올리기: () => { throw new Error('git 없음'); }, 돌기: () => ({ 초: 1 }) });
  던짐({ 시험: [] });
  assert.deepEqual(던짐({ 시험: [] }), { 되돌림: '꾸러미를 다시 올리지 못했다 — git 없음' });
});

test('준비 — 이 PC에서 늘 못 쓰는 까닭(꺼 둠 · 열쇠 없음 · 다른 저장소)에는 늘못씀을 붙인다(12-18)', async (t) => {
  const 옛 = process.env.SYNK_일꾼;
  t.after(() => { if (옛 === undefined) delete process.env.SYNK_일꾼; else process.env.SYNK_일꾼 = 옛; });
  process.env.SYNK_일꾼 = '끔';
  assert.deepEqual(await 일꾼.준비({ root: 가짜저장소(t, 'https://example.invalid/other.git'), 머리: 'x', 바탕: 'y' }), { 못씀: 'SYNK_일꾼=끔', 늘못씀: true });
  delete process.env.SYNK_일꾼;
  const 남 = await 일꾼.준비({ root: 가짜저장소(t, 'https://example.invalid/other.git'), 머리: 'x', 바탕: 'y' });
  assert.equal(남.늘못씀, true, JSON.stringify(남));
  assert.match(남.못씀, /열쇠가 없다|GitHub의 이 저장소가 아니다/);
});

test('자리마다 시험 커밋의 희소 규칙을 적용하고 지운 자리만 같은 규칙으로 복구한다', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-worker-slot-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const repo = path.join(폴더, 'repo');
  fs.mkdirSync(repo);
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', windowsHide: true, env: git환경 }).trim();
  const 커밋 = () => {
    git('add', '-f', '.');
    git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  fs.mkdirSync(path.join(repo, 'tools/lib'), { recursive: true });
  for (const 이름 of ['자료.png', '필요.png']) fs.writeFileSync(path.join(repo, 이름), 이름);
  const 옛판 = 커밋();
  const 규칙경로 = 'tools/lib/일꾼자리희소.txt';
  const 기본규칙 = '/*\n!*.png\n';
  fs.writeFileSync(path.join(repo, 규칙경로), 기본규칙 + '/필요.png\n');
  const 새판 = 커밋();
  const 함수 = fs.readFileSync(path.join(__dirname, '../tools/일꾼/자리.sh'), 'utf8').replace(/\r\n/g, '\n');
  const 셸 = (입력, 환경) => spawnSync('git', ['-c', 'alias.worker-bash=!bash -s', 'worker-bash'], {
    cwd: repo, input: 'cd .. || exit 1\n' + 입력, encoding: 'utf8', windowsHide: true,
    env: { ...process.env, ...환경 },
  });
  const 실행 = (rev, slot, 상태 = 0) => {
    const p = 셸(함수 + '\n자리맞추기 "$PWD/repo" "$PWD/$SLOT" "$REV"\n',
      { REV: rev, SLOT: slot, LEGACY_SPARSE_B64: Buffer.from(기본규칙).toString('base64') });
    assert.equal(p.status, 상태, p.stderr);
  };
  const 있다 = (이름) => fs.existsSync(path.join(폴더, '0', 이름));
  실행(옛판, '0');
  assert.ok(!있다('필요.png') && !있다('자료.png'), '구판에도 전달한 희소 규칙을 쓴다');
  실행(새판, '0');
  assert.ok(있다('필요.png') && !있다('자료.png'), '커밋이 다시 포함한 파일을 꺼낸다');
  실행(새판, '1');
  for (const slot of ['0', '1']) fs.rmSync(path.join(폴더, slot), { recursive: true });
  실행(새판, '0');
  assert.ok(있다('필요.png') && !있다('자료.png'), '남은 등록을 복구해도 같은 규칙이다');
  assert.match(git('worktree', 'list', '--porcelain'), /worktree [^\n]+\/1\n/, '다른 자리의 등록은 남는다');
  실행(옛판, '0');
  assert.ok(!있다('필요.png') && !있다('자료.png'), '구판으로 돌아와도 큰 파일을 꺼내지 않는다');
  fs.renameSync(path.join(폴더, '0'), path.join(폴더, '2'));
  실행(새판, '2');
  assert.ok(fs.existsSync(path.join(폴더, '2', '필요.png')), '자리를 옮겨 뒤쪽 등록만 끊겼어도 복구한다');
  fs.mkdirSync(path.join(폴더, '0'));
  fs.copyFileSync(path.join(폴더, '2', '.git'), path.join(폴더, '0', '.git'));
  실행(옛판, '0', 1);
  fs.unlinkSync(path.join(폴더, '0', '.git'));
  fs.linkSync(path.join(폴더, '2', '.git'), path.join(폴더, '0', '.git'));
  실행(옛판, '0', 1);
  assert.equal(git('-C', path.join(폴더, '2'), 'rev-parse', 'HEAD'), 새판, '하드링크도 다른 자리의 HEAD를 바꾸지 못한다');
  실행(새판, '2');
  assert.ok(fs.existsSync(path.join(폴더, '2', '필요.png')), '아직 있는 자리의 등록은 빼앗지 않는다');

  const 준비 = fs.readFileSync(path.join(__dirname, '../tools/일꾼/준비.sh'), 'utf8').replace(/\r\n/g, '\n');
  const 읽기 = /# 4\).*?\n([\s\S]+?)\n# 시험\(시험\.sh\)/.exec(준비)?.[1];
  assert.ok(읽기);
  git('update-ref', 'refs/remotes/origin/master', 새판);
  const 실패 = 셸('set -euo pipefail\nexport HOME="$PWD"\n' +
    'git() { if [ "$3" = ls-tree ]; then return 42; fi; command git "$@"; }\n' + 읽기 + '\n');
  assert.equal(실패.status, 42, 실패.stderr);
  assert.doesNotMatch(실패.stderr, /도우미가 없어/, '트리 조회 오류를 구판으로 처리하지 않는다');
  fs.unlinkSync(path.join(repo, 규칙경로));
  fs.mkdirSync(path.join(repo, '.github/workflows'), { recursive: true });
  fs.writeFileSync(path.join(repo, '.github/workflows/wide-tests.yml'), '  sparse-checkout: |\n    /*\n    !*.png\n');
  const 구판 = 커밋();
  git('update-ref', 'refs/remotes/origin/master', 구판);
  fs.mkdirSync(path.join(폴더, 'slot'));
  const 자리설치 = /# 4\).*?\n([\s\S]+?)\n# 5\)/.exec(준비)?.[1];
  assert.ok(자리설치);
  const 구판준비 = (상태 = 0, 목록 = 'S bash bash') => {
    const r = 셸('set -euo pipefail\nexport HOME="$PWD"\n' +
      'flock() { :; }\nps() { printf "%s\\n" "$TASKS"; }\n' + 자리설치 + '\n', { TASKS: 목록 });
    assert.equal(r.status, 상태, r.stderr);
    return r.stderr;
  };
  const 자리0 = path.join(폴더, 'slot/0'), 자리1 = path.join(폴더, 'slot/1'), 자리2 = path.join(폴더, 'slot/2');
  for (const d of [자리0, 자리1]) git('worktree', 'add', '-q', '--no-checkout', '--detach', d, 구판);
  // 0번은 등록 직후, 1번은 자기 규칙만 쓰고 활성화하기 전에 끊겼다.
  const 기존규칙 = git('-C', 자리1, 'rev-parse', '--path-format=absolute', '--git-path', 'info/sparse-checkout');
  fs.mkdirSync(path.dirname(기존규칙), { recursive: true });
  fs.writeFileSync(기존규칙, '/*\n!/필요.png\n');
  const 끊긴잠금 = git('-C', 자리0, 'rev-parse', '--path-format=absolute', '--git-path', 'info/sparse-checkout.lock');
  fs.mkdirSync(path.dirname(끊긴잠금), { recursive: true });
  fs.writeFileSync(끊긴잠금, '중단된 쓰기');
  for (const 목록 of ['S bash bash', 'R git git sparse-checkout set']) {
    assert.match(구판준비(1, 목록), /자리 0 준비 실패.*Git 잠금 파일.*sparse-checkout\.lock/);
    assert.equal(fs.readFileSync(끊긴잠금, 'utf8'), '중단된 쓰기');
  }
  fs.unlinkSync(끊긴잠금); // 시험이 직접 만든 잠금을 풀어 평범한 재시도도 확인한다.
  구판준비();
  assert.equal(fs.readFileSync(기존규칙, 'utf8'), '/*\n!/필요.png\n');
  for (const n of ['0', '1', '2']) {
    assert.deepEqual(fs.readdirSync(path.join(폴더, 'slot', n)), ['.git'], '구판의 새 자리는 등록하고 꺼내지 않는다');
  }
  git('-C', 자리0, 'checkout', '-q', '-f', '--detach', 구판);
  assert.ok(fs.existsSync(path.join(자리0, '.github/workflows/wide-tests.yml')) && !fs.existsSync(path.join(자리0, '자료.png')), '중단됐던 자리에서 구판 CLI가 희소 checkout한다');
  git('-C', 자리0, 'sparse-checkout', 'add', '/필요.png');
  // 0번은 색인까지 있고 1번은 규칙만 활성화됐다. 두 자리의 잠금은 다음 자리 준비를 막지 않는다.
  const 준비된잠금 = [끊긴잠금, 기존규칙 + '.lock'];
  for (const lock of 준비된잠금) fs.writeFileSync(lock, '기존 Git 잠금');
  git('worktree', 'remove', '--force', 자리2);
  구판준비();
  assert.deepEqual(fs.readdirSync(자리2), ['.git'], '잠긴 자리를 지나 지운 다음 자리도 준비한다');
  for (const lock of 준비된잠금) assert.equal(fs.readFileSync(lock, 'utf8'), '기존 Git 잠금');
  assert.ok(fs.existsSync(path.join(자리0, '필요.png')), '이미 쓰던 자리는 구판 준비를 다시 해도 규칙을 보존한다');
  git('-C', 자리1, 'checkout', '-q', '-f', '--detach', 구판);
  assert.ok(fs.existsSync(path.join(자리1, '자료.png')) && !fs.existsSync(path.join(자리1, '필요.png')), '준비 중에 쓴 기존 규칙을 보존하고 활성화한다');
  fs.unlinkSync(path.join(자리2, '.git'));
  fs.mkdirSync(path.join(자리2, '.git'));
  assert.match(구판준비(1), /자리 2 준비 실패.*\.git이 작업본 등록 파일이 아니다/);
  fs.rmdirSync(path.join(자리2, '.git'));
  const 남의저장소 = path.join(폴더, 'foreign');
  git('clone', '-q', '--no-checkout', repo, 남의저장소);
  git('-C', 남의저장소, 'worktree', 'add', '-q', '--no-checkout', '--detach', 자리2, 'HEAD');
  assert.match(구판준비(1), /자리 2 준비 실패.*공용 저장소의 작업본 등록과 일치하지 않는다/);
  fs.unlinkSync(path.join(자리2, '.git'));
  fs.linkSync(path.join(자리1, '.git'), path.join(자리2, '.git'));
  assert.match(구판준비(1), /자리 2 준비 실패.*gitdir 역참조가 이 자리를 가리키지 않는다/);
  assert.ok(fs.existsSync(path.join(자리1, '자료.png')) && !fs.existsSync(path.join(자리1, '필요.png')), '다른 자리에 잘못 연결된 구판 등록은 손대지 않는다');
});

test('못쓰는까닭 — SYNK_일꾼=끔이거나 origin이 GitHub의 이 저장소가 아니면 쓰지 않는다(다른 호스트의 같은 이름도)', (t) => {
  const 옛 = process.env.SYNK_일꾼;
  t.after(() => { if (옛 === undefined) delete process.env.SYNK_일꾼; else process.env.SYNK_일꾼 = 옛; });
  const 남 = 가짜저장소(t, 'https://example.invalid/other.git');
  process.env.SYNK_일꾼 = '끔';
  assert.equal(일꾼.못쓰는까닭(남), 'SYNK_일꾼=끔');
  delete process.env.SYNK_일꾼;
  assert.match(일꾼.못쓰는까닭(남), /열쇠가 없다|GitHub의 이 저장소가 아니다/);
  for (const url of ['https://github.com/unmet23-lab/synk-appsscript.git', 'https://github.com/unmet23-lab/synk-appsscript', 'git@github.com:unmet23-lab/synk-appsscript.git',
    'ssh://git@github.com/unmet23-lab/synk-appsscript.git']) assert.equal(일꾼.우리저장소인가(url), true, url);
  for (const url of ['https://example.invalid/unmet23-lab/synk-appsscript.git', 'git@example.invalid:unmet23-lab/synk-appsscript.git',
    'https://github.com/someone/synk-appsscript.git', 'https://github.com/unmet23-lab/synk-appsscript-fork.git', 'C:/tmp/unmet23-lab/synk-appsscript.git', '']) assert.equal(일꾼.우리저장소인가(url), false, url);
});

test('응답읽기 — 「@@결과 N」 뒤는 장부 · TAP을 담은 gzip base64 한 줄과 끝 표 「@@끝」뿐이다 · 124만 시간 넘김 · SSH 실패 · 꼴이 다름 · 200번대는 되돌림', () => {
  const 자료 = (값) => zlib.gzipSync(Buffer.from(JSON.stringify(값))).toString('base64');
  const 장부 = '{"몰이판":1,"수":1}\n{"번호":0,"시작":true}\n{"번호":0,"종료":0,"신호":null}\n{"끝":true}\n';
  const taps = { 0: 'TAP version 13\nok 1 - a\n' };
  const 실 = 자료({ 장부, taps });
  const 판 = (stdout, 덧 = {}) => 일꾼.응답읽기({ stdout, stderr: '', status: 0, ...덧 }, 3);
  assert.deepEqual(판(`@@결과 0\n${실}\n@@끝\n`), { 몰이: { status: 0, signal: null }, 장부글: 장부, taps, 환경: null, 초: 3 }, '환경이 없으면 null(못 셈)');
  assert.deepEqual(판(`@@결과 0\n${자료({ 장부, taps, 환경: ['tests/a.test.js'] })}\n@@끝\n`).환경, ['tests/a.test.js']);
  // 못본(말없이 지나간 시험의 이름, 12-15) — 꼴이 다르면 그 칸만 버린다. 칸이 없으면 PC가 환경의 파일을 통째로 돈다
  const 못본 = { 'tests/a.test.js': { 무늬: ['/^a$/'] }, 'tests/b.test.js': { 전체: '이름으로 못 짚음' } };
  assert.deepEqual(판(`@@결과 0\n${자료({ 장부, taps, 못본 })}\n@@끝\n`).못본, 못본);
  assert.deepEqual(판(`@@결과 0\n${자료({ 장부, taps, 못본: {} })}\n@@끝\n`).못본, {});
  for (const 값 of [null, [], '글', { a: null }, { a: {} }, { a: { 무늬: [] } }, { a: { 무늬: [1] } }, { a: { 무늬: '/^a$/' } }, { a: { 전체: true } }]) {
    const r = 판(`@@결과 0\n${자료({ 장부, taps, 못본: 값 })}\n@@끝\n`);
    assert.deepEqual([r.장부글, Object.hasOwn(r, '못본')], [장부, false], JSON.stringify(값));
  }
  assert.deepEqual(판(`@@결과 1\r\n${실}\r\n@@끝\r\n`).몰이, { status: 1, signal: null });
  assert.equal(판(`@@결과 0\n${자료({ 장부: null, taps: {} })}\n@@끝\n`).장부글, null, '장부가 없으면 null이다 — 몰이판정이 막는다');
  assert.deepEqual(판(`@@결과 124\n${실}\n@@끝\n`).몰이, { status: null, error: { code: 'ETIMEDOUT' } });
  assert.deepEqual(판(`@@결과 137\n${실}\n@@끝\n`).몰이, { status: 137, signal: null }, '137(SIGKILL)은 시간 넘김이 아니다 — 메모리 부족일 수 있어 몰이판정에 맡긴다');
  assert.match(판('@@결과 202\n@@끝\n', { stderr: '[일꾼] 꾸러미 받기 실패\n' }).되돌림, /준비 실패 202 — \[일꾼\] 꾸러미 받기 실패/);
  assert.match(판(`@@결과 0\n${실}\n@@끝\n`, { stderr: 'Connection reset', status: 255 }).되돌림, /끝까지 가지 않았다\(ssh 255\) — Connection reset/,
    '결과 줄이 있어도 SSH가 끊겼으면 되돌린다');
  assert.match(판('ok 1 - 가짜\n', { error: { code: 'ETIMEDOUT' }, status: null }).되돌림, /끝까지 가지 않았다\(ETIMEDOUT\)/);
  assert.match(판(`앞 기록 @@결과 0\n${실}\n@@끝\n`).되돌림, /결과 줄이 없다/, '줄 첫머리의 표만 읽는다');
  for (const [이름, 글] of [['끝 표 없음', `@@결과 0\n${실}\n`], ['자료 줄 없음', '@@결과 0\n@@끝\n'], ['끝 표 뒤에 덧붙은 줄', `@@결과 0\n${실}\n@@끝\n더\n`],
    ['자료 두 줄', `@@결과 0\n${실}\n${실}\n@@끝\n`]]) assert.match(판(글).되돌림, /자료 한 줄과 끝 표로 끝나지 않았다/, 이름);
  assert.match(판('@@결과 0\n!!!\n@@끝\n').되돌림, /자료를 읽지 못했다/);
  assert.match(판(`@@결과 0\n${Buffer.from(JSON.stringify({ 장부, taps })).toString('base64')}\n@@끝\n`).되돌림, /자료를 읽지 못했다/, '압축하지 않은 자료는 받지 않는다');
  for (const 값 of [{ 장부: 3, taps: {} }, { 장부 }, { 장부, taps: null }, null, { 장부, taps, 환경: 'tests/a.test.js' }, { 장부, taps, 환경: [1] }]) assert.match(판(`@@결과 0\n${자료(값)}\n@@끝\n`).되돌림, /꼴이 다르다/, JSON.stringify(값));
});

test('시험.sh 결과 싸기 — 장부 · TAP · 환경을 gzip해 응답읽기가 읽는 한 줄로 · 상한 없이 큰 판도 보낸다(일꾼몰이-8 GA3 · -9 GA1)', (t) => {
  // 시험.sh의 finish 안 node 글을 그대로 꺼내 돈다(서버를 부르지 않고 같은 코드를 본다)
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', '일꾼', '시험.sh'), 'utf8').replace(/\r\n/g, '\n');
  const m = /finish\(\) \{[\s\S]*?node -e '\n([\s\S]*?)\n    ' "\$jd" "\$ntests" "\$d"/.exec(글);
  assert.ok(m, 'finish의 node 글을 찾는다');
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-일꾼싸기-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 자리 = '/home/runner/slot/1';
  const 장부 = '{"몰이판":1,"수":2}\n{"끝":true}\n';
  fs.writeFileSync(path.join(폴더, '장부.jsonl'), 장부);
  fs.writeFileSync(path.join(폴더, '0.tap'), `TAP version 13\nok 1 - a # ${자리}/tests/a.test.js\n`);
  fs.writeFileSync(path.join(폴더, '환경.json'), JSON.stringify(['tests/b.test.js']));
  fs.writeFileSync(path.join(폴더, '못본.json'), JSON.stringify({ 'tests/b.test.js': { 무늬: ['/^b$/'] } }));
  const 싸기 = () => spawnSync(process.execPath, ['-e', m[1], 폴더, '2', 자리], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const p = 싸기();
  assert.equal(p.status, 0, p.stderr);
  const r = 일꾼.응답읽기({ stdout: `@@결과 0\n${p.stdout}@@끝\n`, stderr: '', status: 0 }, 1);
  assert.deepEqual(r, { 몰이: { status: 0, signal: null }, 장부글: 장부, taps: { 0: 'TAP version 13\nok 1 - a # tests/a.test.js\n' }, 환경: ['tests/b.test.js'], 못본: { 'tests/b.test.js': { 무늬: ['/^b$/'] } }, 초: 1 }, '서버 자리 경로는 지운다 · 없는 TAP(1번)은 빠진다');
  // 압축이 안 되는 큰 TAP도 버리지 않고 보낸다 — 서버에서 본 실패를 잃지 않게(일꾼몰이-9 GA1)
  const 큰글 = `TAP version 13
not ok 1 - 깨짐
# ${crypto.randomBytes(5 << 20).toString('base64')}
`;
  fs.writeFileSync(path.join(폴더, '1.tap'), 큰글);
  const 큰 = 싸기();
  assert.equal(큰.status, 0, 큰.stderr);
  assert.equal(일꾼.응답읽기({ stdout: `@@결과 1
${큰.stdout}@@끝
`, stderr: '', status: 0 }, 1).taps[1], 큰글);
});

test('시험.sh는 PC 전용 파일만 받으면 빈 자리에서 설치 없이 장부를 쓰고, 서버 시험이 있으면 설치한다', (t) => {
  const 홈 = 가짜저장소(t, 'https://example.invalid/worker.git');
  for (const 경로 of ['slot', 'jobs', '판/tools/lib', '판/tests']) fs.mkdirSync(path.join(홈, 경로), { recursive: true });
  fs.copyFileSync(require.resolve('../tools/lib/관련시험몰이.cjs'), path.join(홈, '판/tools/lib/관련시험몰이.cjs'));
  fs.writeFileSync(path.join(홈, '판/package-lock.json'), '{}');
  fs.writeFileSync(path.join(홈, '판/tests/pc.test.js'), 'throw Error("PC에서만 실행");');
  fs.writeFileSync(path.join(홈, '판/tests/server.test.js'), 'require("node:test")("서버 시험", () => require("../node_modules/환경.cjs"));');
  fs.writeFileSync(path.join(홈, '판/tools/관련시험.js'), 'exports.환경시험 = require("../node_modules/환경.cjs");');

  const 셸 = fs.readFileSync(path.join(__dirname, '..', 'tools', '일꾼', '시험.sh'), 'utf8').replace(/\r\n/g, '\n');
  function 실행(서버, PC, 흉내 = '') {
    const 준비 = `
export HOME="$PWD"
unset NODE_TEST_CONTEXT
JOB=검증 HEAD_SHA=abc CONC=1 LIMIT=60
TESTS_B64=${Buffer.from(서버.join('\n')).toString('base64')} PC_TESTS_B64=${Buffer.from(PC.join('\n')).toString('base64')}
git() { if [ "$3" = rev-parse ]; then echo "$HEAD_SHA"; fi; }
flock() { return 0; }
pgrep() { return 0; }
timeout() { shift; "$@"; }
자리맞추기() { [ -d "$2" ] || cp -R "$HOME/판" "$2"; }
sha256sum() { echo hash >> "$HOME/호출"; command sha256sum "$@"; }
npm() {
  echo "$1" >> "$HOME/호출"
  mkdir -p node_modules && echo 'module.exports = (_root, tests) => tests;' > node_modules/환경.cjs
}
${흉내}
`;
    const 결과 = spawnSync('git', ['-c', 'alias.worker-bash=!bash -s', 'worker-bash'], { cwd: 홈, input: 준비 + 셸, encoding: 'utf8' });
    assert.equal(결과.status, 0, 결과.stderr);
    return 일꾼.응답읽기(결과, 1);
  }
  const pc = ['tests/pc.test.js'];
  assert.match(실행([], ['tests/없는.test.js']).되돌림, /208/);
  const 빈 = 실행([], pc);
  assert.equal(빈.몰이?.status, 0, JSON.stringify(빈));
  assert.deepEqual(빈.장부글.trim().split('\n').map((줄) => JSON.parse(줄)), [{ 몰이판: 1, 수: 0 }, { 끝: true }]);
  assert.deepEqual(빈.taps, {});
  assert.deepEqual(빈.환경, []);
  assert.equal(fs.existsSync(path.join(홈, '호출')), false);
  const 서버 = ['tests/server.test.js'];
  const 파일수 = (수) => `stat() { [ "$3" = '%c %d' ] && [ "$5" = /tmp ] && echo '${수}'; }`;
  for (const 남음 of [0, 1, 131999]) {
    const 판 = 실행(서버, pc, 파일수('1048576 ' + 남음));
    assert.match(판.되돌림, new RegExp('준비 실패 213.*파일 수 부족.*남음 ' + 남음 + ','));
  }
  assert.equal(fs.existsSync(path.join(홈, '호출')), false, '파일 자리가 부족하면 설치하기 전에 중단한다');
  assert.match(실행([], pc, 'mkdir() { return 1; }').되돌림, /준비 실패 212.*작업 폴더/);
  const 혼합 = 실행(서버, pc, 파일수('1048576 132000'));
  assert.equal(fs.existsSync(path.join(홈, 'jobs', '검증.d')), false);
  assert.equal(혼합.몰이?.status, 0, JSON.stringify(혼합));
  assert.deepEqual(Object.keys(혼합.taps), ['0'], 혼합.장부글);
  assert.match(혼합.taps[0], /ok 1 - 서버 시험/);
  assert.deepEqual(혼합.환경, 서버);
  assert.equal(Object.hasOwn(혼합, '못본'), false, '셈하는 도구가 없는 옛 커밋이면 못본 없이 환경만 보낸다');
  assert.deepEqual(fs.readFileSync(path.join(홈, '호출'), 'utf8').trim().split('\n'), ['hash', 'ci', 'install']);
  assert.equal(실행(서버, pc, 파일수('0 0')).몰이?.status, 0, '파일 수 제한이 없는 환경에서 잘못 되돌리지 않는다');
  // 말없이 지나간 시험은 시험한 커밋의 도구로 셈한다(12-15). 셈하다 막히면 환경만 보낸다
  const 셈도구 = (글) => fs.writeFileSync(path.join(홈, 'slot', '0', 'tools/lib/서버못본시험.cjs'), 글);
  셈도구("exports.말없는시험 = (root, 시험) => Object.fromEntries(시험.map((t) => [t, { 무늬: ['/^' + require('node:path').basename(root) + '$/'] }]));");
  assert.deepEqual(실행(서버, pc, 파일수('0 0')).못본, { [서버[0]]: { 무늬: ['/^0$/'] } });
  셈도구("exports.말없는시험 = () => { throw Error('acorn 없음'); };");
  const 막힘 = 실행(서버, pc, 파일수('0 0'));
  assert.deepEqual([Object.hasOwn(막힘, '못본'), 막힘.환경], [false, 서버]);
});

// ── --작업본(축 3-B, docs/설계_PC부하분산_3축_무중단_20261209.md 3-3-2) ─────────────────────────────────────────
const MiB = 1 << 20;

/** 공개 저장소에 토큰 꼴을 남기지 않게 시험 안에서 조립한다. */
const 가짜토큰 = {
  앤트: () => ['sk', 'ant', 'api03'].join('-') + '-' + 'A'.repeat(40),
  깃허브: () => 'gh' + 'p_' + 'B'.repeat(36),
  깃허브세밀: () => 'github' + '_pat_' + '11ABCDEFG0' + '_' + 'D'.repeat(40),
  깃허브오쓰: () => 'gh' + 'o_' + 'E'.repeat(36),
  구글: () => 'AIza' + 'Sy' + 'C'.repeat(33),
  열쇠: () => '-----' + 'BEGIN RSA ' + 'PRIVATE KEY' + '-----\nMIIE\n',
};

/** origin/master가 A에서 O로 나아갔고, 로컬은 A 위에 push 안 한 B와 작업본 변경을 가진 저장소. */
function 작업본저장소(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-작업본-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const g = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', stdio: 'pipe', env: git환경 }).trim();
  const 쓰기 = (rel, 글) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), 글); };
  g('init', '-q', '-b', 'master');
  g('config', 'user.email', 't@example.invalid'); g('config', 'user.name', 't'); g('config', 'core.autocrlf', 'false');
  쓰기('a.txt', 'A판\n'); 쓰기('del.txt', '지울\n'); 쓰기('keep.txt', '그대로\n'); 쓰기('wt-del.txt', '작업본에서 지움\n');
  쓰기('media/big.png', 'png');
  쓰기('tools/lib/일꾼자리희소.txt', '/*\n!/media/**\n');
  쓰기('tests/본.test.js', "const t=require('node:test'),a=require('node:assert'),fs=require('node:fs');\n" +
    "t.test('작업본이 얹혔다',()=>{a.equal(fs.readFileSync('a.txt','utf8'),'B판\\n');a.equal(fs.readFileSync('keep.txt','utf8'),'작업본 고침\\n');" +
    "a.equal(fs.readFileSync('new.txt','utf8'),'새 파일\\n');a.ok(!fs.existsSync('del.txt'));a.ok(!fs.existsSync('wt-del.txt'));a.ok(!fs.existsSync('media/big.png'));" +
    "a.equal(fs.readFileSync('o.txt','utf8'),'기준판\\n','기준 위에서 돈다 — origin이 나아간 몫은 섞지 않는다');});\n");
  쓰기('o.txt', '기준판\n');
  g('add', '-A'); g('commit', '-q', '-m', 'A');
  const A = g('rev-parse', 'HEAD');
  // origin/master는 A 뒤로 나아갔다(다른 세션의 push)
  g('checkout', '-q', '-b', '옆', A); 쓰기('o.txt', 'origin이 나아감\n'); g('commit', '-qam', 'O');
  const O = g('rev-parse', 'HEAD');
  g('update-ref', 'refs/remotes/origin/master', O);
  g('checkout', '-q', 'master'); g('branch', '-q', '-D', '옆');
  // push 안 한 내 커밋 B
  쓰기('a.txt', 'B판\n'); fs.rmSync(path.join(root, 'del.txt')); 쓰기('c.txt', 'B에서 더함\n');
  g('add', '-A'); g('commit', '-q', '-m', 'B');
  // 커밋 안 한 작업본
  쓰기('keep.txt', '작업본 고침\n'); 쓰기('new.txt', '새 파일\n'); 쓰기('staged.txt', '올려 둠\n'); g('add', 'staged.txt');
  fs.rmSync(path.join(root, 'wt-del.txt'));
  return { root, g, 쓰기, A, O };
}

/** .git 아래 모든 파일의 경로 · 바이트 지문(객체 · 색인 · HEAD · 참조 · 로그). */
function git지문(root) {
  const h = crypto.createHash('sha256');
  const 돌기 = (d) => {
    for (const 이름 of fs.readdirSync(d).sort()) {
      const p = path.join(d, 이름);
      const st = fs.lstatSync(p);
      if (st.isDirectory()) 돌기(p);
      else { h.update(path.relative(root, p)); h.update('\0'); h.update(fs.readFileSync(p)); h.update('\0'); }
    }
  };
  돌기(path.join(root, '.git'));
  return h.digest('hex');
}

test('작업본패치수집 — merge-base(HEAD, origin/master) 위의 최종 차이를 모으고 .git(객체 · 색인 · HEAD)은 0바이트도 바꾸지 않는다', (t) => {
  const { root, A, 쓰기 } = 작업본저장소(t);
  // 색인 통계를 낡게 만들어 보통 status라면 색인을 새로 쓰게 한다
  const 나중 = new Date(Date.now() + 5000);
  fs.utimesSync(path.join(root, 'o.txt'), 나중, 나중);
  쓰기('media/big.png', 'png'); // 같은 내용, 새 mtime
  const 앞 = git지문(root);
  const 앞색인 = fs.readFileSync(path.join(root, '.git', 'index'));
  const r = 일꾼.작업본패치수집({ root });
  assert.equal(r.폴백, undefined, r.폴백);
  assert.equal(r.기준, A, '기준은 origin/master(O)가 아니라 merge-base(A)');
  assert.deepEqual(r.보낼.map((f) => f.path), ['a.txt', 'c.txt', 'keep.txt', 'new.txt', 'staged.txt']);
  assert.equal(r.보낼.find((f) => f.path === 'keep.txt').buf.toString(), '작업본 고침\n');
  assert.ok(r.보낼.every((f) => f.mode === '100644'));
  assert.deepEqual(r.지울, ['del.txt', 'wt-del.txt']);
  assert.ok(!r.보낼.some((f) => f.path === 'o.txt'), 'origin이 나아간 파일은 보내지 않는다');
  assert.equal(git지문(root), 앞, '.git 아래 어떤 파일도 바뀌지 않았다');
  assert.deepEqual(fs.readFileSync(path.join(root, '.git', 'index')), 앞색인);
  const 원문 = fs.readFileSync(require.resolve('../tools/일꾼시험.js'), 'utf8');
  const 조각 = 원문.slice(원문.indexOf('function 작업본패치수집'), 원문.indexOf('function 패치묶기'));
  assert.doesNotMatch(조각, /commit-tree|read-tree|update-index|update-ref|'add'|hash-object/, '수집은 쓰는 git 명령을 부르지 않는다');
});

test('작업본패치수집 — 비밀 파일 이름 · 본문 토큰이면 원격에 보내지 않고 로컬 폴백 사유를 낸다', (t) => {
  const { root, 쓰기 } = 작업본저장소(t);
  쓰기('.env', 'X=1\n');
  assert.match(일꾼.작업본패치수집({ root }).폴백, /^비밀 의심 파일 포함: \.env$/);
  fs.rmSync(path.join(root, '.env'));
  쓰기('config/password.txt', 'x');
  assert.match(일꾼.작업본패치수집({ root }).폴백, /비밀 의심 파일 포함: config\/password\.txt/);
  fs.rmSync(path.join(root, 'config'), { recursive: true });
  for (const [이름, 토큰] of Object.entries(가짜토큰)) {
    쓰기('tools/설정.js', `const 열쇠 = '${토큰()}';\n`);
    const r = 일꾼.작업본패치수집({ root });
    assert.equal(r.폴백, '비밀 의심 파일 포함: tools/설정.js(본문 토큰)', 이름);
  }
  assert.equal(일꾼.본문비밀있나(Buffer.from('설명: sk-ant- 꼴 키는 커밋하지 않는다 · ghp_ · AIzaSy')), false, '이름만 적은 설명은 걸지 않는다');
  assert.equal(일꾼.본문비밀있나(Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(가짜토큰.앤트())])), true, '바이너리 안의 키도 본다(GA3)');
  fs.rmSync(path.join(root, 'tools', '설정.js'));
  assert.equal(일꾼.작업본패치수집({ root }).폴백, undefined);
});

test('작업본패치수집 — 10MiB 넘는 추적 수정 · 비추적 비미디어는 로컬 폴백, 순수 비추적 미디어만 건너뛰고, 합계 100MiB를 넘으면 폴백', (t) => {
  const { root, 쓰기, g } = 작업본저장소(t);
  const 큰 = Buffer.alloc(10 * MiB + 1, 0x61);
  쓰기('docs/마케팅/편/원본.mov', 큰); 쓰기('영상.mp4', 큰);
  let r = 일꾼.작업본패치수집({ root });
  assert.equal(r.폴백, undefined, r.폴백);
  assert.deepEqual(r.건너뜀.map((x) => [x.path, x.까닭]), [['docs/마케팅/편/원본.mov', '10MiB 넘는 비추적 미디어'], ['영상.mp4', '10MiB 넘는 비추적 미디어']]);
  // docs/마케팅/ 아래여도 미디어가 아닌 큰 자료는 빼지 않는다(GB10) — 16MB data.json은 로컬 폴백
  쓰기('docs/마케팅/data.json', Buffer.alloc(16 * MiB, 0x20));
  assert.equal(일꾼.작업본패치수집({ root }).폴백, '10MiB 넘는 비추적 파일: docs/마케팅/data.json');
  fs.rmSync(path.join(root, 'docs', '마케팅', 'data.json'));
  assert.ok(!r.보낼.some((f) => f.buf.length > 10 * MiB));
  쓰기('자료.json', 큰);
  assert.equal(일꾼.작업본패치수집({ root }).폴백, '10MiB 넘는 비추적 파일: 자료.json');
  fs.rmSync(path.join(root, '자료.json'));
  쓰기('keep.txt', 큰);
  assert.equal(일꾼.작업본패치수집({ root }).폴백, '10MiB 넘는 추적 수정 파일: keep.txt', '추적 파일은 빼지 않는다(옛 데이터로 거짓 통과 방지)');
  쓰기('keep.txt', '작업본 고침\n');
  // 색인에 올린 미디어(A)도 추적이다
  쓰기('올림.mp4', 큰); g('add', '올림.mp4');
  assert.equal(일꾼.작업본패치수집({ root }).폴백, '10MiB 넘는 추적 수정 파일: 올림.mp4');
  g('rm', '-q', '--cached', '올림.mp4'); fs.rmSync(path.join(root, '올림.mp4'));
  // push 안 한 커밋의 큰 파일도 추적이다(status에는 없어도)
  쓰기('docs/마케팅/커밋.mp4', 큰); g('add', '-A'); g('commit', '-q', '-m', '큰 것');
  assert.equal(일꾼.작업본패치수집({ root }).폴백, '10MiB 넘는 추적 수정 파일: docs/마케팅/커밋.mp4');
  g('reset', '-q', '--hard', 'HEAD~1');
  쓰기('keep.txt', '작업본 고침\n'); 쓰기('new.txt', '새 파일\n'); 쓰기('staged.txt', '올려 둠\n'); g('add', 'staged.txt'); fs.rmSync(path.join(root, 'wt-del.txt'));
  r = 일꾼.작업본패치수집({ root });
  assert.equal(r.폴백, undefined, r.폴백);
  for (let i = 0; i < 11; i++) 쓰기(`묶음/조각${i}.dat`, Buffer.alloc(9.5 * MiB, 0x62));
  assert.match(일꾼.작업본패치수집({ root }).폴백, /^보낼 합계가 100MiB를 넘는다/);
});

test('작업본실행 — 켜기: false로만 묻고, 서버 꺼짐 · SSH 실패 · 준비 실패 · 수집 폴백 · SYNK_LOAD_GUARD=off면 이 PC의 node --test, --원격전용이면 비0', async () => {
  const 수집 = () => ({ 기준: 'a'.repeat(40), 머리: 'b'.repeat(40), 보낼: [{ path: 'x.js', buf: Buffer.from('1'), mode: '100644' }], 지울: [], 건너뜀: [] });
  const 판 = (주소, ssh) => {
    const 기록 = { 물음: [], ssh: [], 로컬: [] };
    const 덧 = {
      까닭확인: () => null, 수집, 알림: () => {},
      서버: { 주소얻기: async (o) => { 기록.물음.push(o); if (주소 instanceof Error) throw 주소; return 주소; }, ssh인자: (a) => ['-o', 'X', `u@${a}`] },
      돌림: (cmd, args, opts) => { 기록.ssh.push({ cmd, args, opts }); return ssh; },
      로컬돌림: (o) => { 기록.로컬.push(o.시험); return 7; },
    };
    return { 기록, 덧 };
  };
  const root = path.resolve(__dirname, '..');
  const 인자 = { root, 시험: ['tests/a.test.js'] };

  let { 기록, 덧 } = 판(null);
  assert.equal(await 일꾼.작업본실행(인자, 덧), 7, '서버 꺼짐 → 로컬 결과');
  assert.deepEqual(기록.물음, [{ 켜기: false, 최대기다림초: 10 }], '꺼진 VM을 깨우지 않는다');
  assert.deepEqual(기록.로컬, [['tests/a.test.js']]);
  assert.equal(기록.ssh.length, 0);

  ({ 기록, 덧 } = 판(null));
  assert.equal(await 일꾼.작업본실행({ ...인자, 원격전용: true }, 덧), 2, '--원격전용은 비0');
  assert.equal(기록.로컬.length, 0);

  ({ 기록, 덧 } = 판(Error('토큰 없음')));
  assert.equal(await 일꾼.작업본실행(인자, 덧), 7);

  for (const ssh of [{ status: 255 }, { status: 202 }, { status: 203 }, { status: null, error: { code: 'ETIMEDOUT' } }]) {
    ({ 기록, 덧 } = 판('10.0.0.1', ssh));
    assert.equal(await 일꾼.작업본실행(인자, 덧), 7, JSON.stringify(ssh));
    assert.equal(기록.ssh.length, 1);
    assert.equal(기록.로컬.length, 1);
  }
  ({ 기록, 덧 } = 판('10.0.0.1', { status: 255 }));
  assert.equal(await 일꾼.작업본실행({ ...인자, 원격전용: true }, 덧), 2);

  for (const status of [0, 1]) {
    ({ 기록, 덧 } = 판('10.0.0.1', { status }));
    assert.equal(await 일꾼.작업본실행(인자, 덧), status, '원격 시험 결과를 그대로(로컬에서 다시 돌지 않는다)');
    assert.equal(기록.로컬.length, 0);
    const { cmd, args, opts } = 기록.ssh[0];
    assert.equal(cmd, 'ssh');
    assert.deepEqual(args.slice(0, 3), ['-o', 'X', 'u@10.0.0.1']);
    assert.ok(Buffer.isBuffer(opts.input) && zlib.gunzipSync(opts.input).length > 4, 'stdin은 gzip 패치 묶음');
    assert.match(args[3], /~\/dev-test\/slots\/dev-\$n\.lock/);
    assert.match(args[3], /trap 'rm -rf "\$JOBDIR"' EXIT/);
    assert.doesNotMatch(args[3], /~\/slot\/[0-2]\.lock|~\/jobs|update-ref|fetch/, 'push 관문 자리 · ~/jobs · 미러 참조를 건드리지 않는다');
  }

  ({ 기록, 덧 } = 판('10.0.0.1', { status: 0 }));
  assert.equal(await 일꾼.작업본실행({ ...인자, env: { SYNK_LOAD_GUARD: 'off' } }, 덧), 7);
  assert.equal(기록.물음.length, 0, '원복 스위치면 서버를 묻지도 않는다');

  ({ 기록, 덧 } = 판('10.0.0.1', { status: 0 }));
  덧.수집 = () => ({ 폴백: '비밀 의심 파일 포함: .env' });
  assert.equal(await 일꾼.작업본실행(인자, 덧), 7);
  assert.equal(기록.물음.length, 0);
  ({ 기록, 덧 } = 판('10.0.0.1', { status: 0 }));
  덧.수집 = () => ({ 폴백: '비밀 의심 파일 포함: .env' });
  assert.equal(await 일꾼.작업본실행({ ...인자, 원격전용: true }, 덧), 2);

  ({ 기록, 덧 } = 판('10.0.0.1', { status: 0 }));
  assert.equal(await 일꾼.작업본실행({ root, 시험: ['../밖.test.js'] }, 덧), 2, '저장소 밖 시험은 거절');
});

test('작업본실행 — 일꾼을 못 쓰는 저장소면 실제로 이 PC의 node --test로 돌고 그 종료 코드를 낸다', async (t) => {
  const { root, 쓰기 } = 작업본저장소(t);
  쓰기('tests/통과.test.js', "require('node:test').test('ok', () => {});\n");
  쓰기('tests/깨짐.test.js', "require('node:test').test('no', () => { throw Error('깨짐'); });\n");
  const 글 = [];
  const 조용히 = (o) => {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT; // 빈 값도 「시험 안」으로 보고 파일을 건너뛴다
    return spawnSync(process.execPath, ['--test', ...o.시험], { cwd: o.root, env, encoding: 'utf8' }).status;
  };
  assert.equal(await 일꾼.작업본실행({ root, 시험: ['tests/통과.test.js'] }, { 알림: (m) => 글.push(m), 로컬돌림: 조용히 }), 0);
  assert.match(글[0], /^\[일꾼시험 --작업본\] 원격을 못 씀 — .+ · 이 PC에서 node --test로 돈다$/, '열쇠 없음 · origin이 다름 등 못 쓰는 까닭');
  assert.equal(await 일꾼.작업본실행({ root, 시험: ['tests/깨짐.test.js'] }, { 알림: () => {}, 로컬돌림: 조용히 }), 1);
  assert.equal(await 일꾼.작업본실행({ root, 시험: ['tests/통과.test.js'], 원격전용: true }, { 알림: () => {} }), 2);
  // 기본 로컬돌림도 node --test를 그 저장소에서 돈다(출력은 이 시험 출력에 섞인다) — 깨진 시험은 종료 1(GA18)
  assert.equal(일꾼.작업본로컬돌림({ root, 시험: ['tests/통과.test.js'], env: { ...process.env } }), 0);
  assert.equal(일꾼.작업본로컬돌림({ root, 시험: ['tests/깨짐.test.js'], env: { ...process.env } }), 1);
});

test('희소무늬맞나 — 일꾼 자리 희소 규칙을 비원뿔 무늬로 읽어 마지막으로 맞는 줄을 따른다', () => {
  const 맞나 = 일꾼.희소무늬맞나(fs.readFileSync(path.join(__dirname, '..', 'tools', 'lib', '일꾼자리희소.txt'), 'utf8'));
  for (const p of ['tools/일꾼시험.js', 'tests/일꾼시험.test.js', 'package.json', 'docs/마케팅/편/글.md', 'docs/라디오/무대/a.png',
    'docs/캐릭터/정본_4K/마린_본체.png', 'docs/마케팅/맞춤도구/voice/samples/voice-a.wav']) assert.equal(맞나(p), true, p);
  for (const p of ['docs/마케팅/편/컷.png', 'docs/마케팅/편/최종.MP4', 'docs/캐릭터/x.png', '영상/a/b.mp4', 'docs/홍보물/a.webp']) assert.equal(맞나(p), false, p);
  const 작은 = 일꾼.희소무늬맞나('/*\n!/a/\n/a/keep/**\nb.txt\n!*.log\n/c/[!x]?.md\n');
  assert.equal(작은('a/x.js'), false);
  assert.equal(작은('a/keep/y.js'), true);
  assert.equal(작은('z/q.log'), false);
  assert.equal(작은('c/ab.md'), true);
  assert.equal(작은('c/xb.md'), true, '/*가 c를 넣었고 [!x]?.md는 다시 넣을 뿐');
  assert.equal(일꾼.희소무늬맞나('/tools/\n')('tests/a.js'), false);
});

test('작업본원격명령 — Windows ssh 한도(8,000바이트) 아래이고, 실제 bash에서 기준 커밋 위에 패치를 얹어 시험을 돈 뒤 작업 폴더를 지운다', { skip: process.platform === 'win32' ? '리눅스 셸 · flock 필요' : false }, (t) => {
  const 명령 = 일꾼.작업본원격명령({ 작업: '1700000000000-1-abcdef', 기준: 'a'.repeat(40) });
  assert.ok(Buffer.byteLength(명령) < 8000, `${Buffer.byteLength(명령)}바이트`);
  const 있나 = (c) => spawnSync('bash', ['-c', `command -v ${c}`]).status === 0;
  if (!['flock', 'tar', 'xargs', 'git'].every(있나)) return t.skip('flock · tar · xargs · git 중 없음');
  const { root, A, g } = 작업본저장소(t);
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-작업본집-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  execFileSync('git', ['clone', '-q', '--bare', root, path.join(집, 'repo')], { env: git환경 });
  const 수집 = 일꾼.작업본패치수집({ root });
  const 캐시 = path.join(집, 'cache', 'node_modules');
  fs.mkdirSync(캐시, { recursive: true });
  const env = { ...git환경, HOME: 집, SYNK_NODE_CACHE: 캐시, PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH}` };
  delete env.NODE_TEST_CONTEXT;
  const 돌기 = (기준, 시험 = ['tests/본.test.js'], 덧env = {}, 묶을 = 수집) => spawnSync('bash', ['-c', 일꾼.작업본원격명령({ 작업: `1700000000000-${process.pid}-abcdef`, 기준 })],
    { input: 일꾼.패치묶기(묶을, 시험), env: { ...env, ...덧env }, encoding: 'utf8', timeout: 120000 });
  const p = 돌기(A);
  assert.equal(p.status, 0, `${p.stdout}\n${p.stderr}`);
  assert.match(p.stderr, /dev-0 자리 · 기준 .{10} 위 작업본으로 시험 1개/);
  assert.deepEqual(fs.readdirSync(path.join(집, 'dev-test', 'jobs')), [], '끝나면 작업 폴더를 지운다');
  // 서버 저장소는 파일 내용을 쓸 때 받는 꼴이다. 서버가 꺼낸 적 없는 커밋이 기준이어도 빠진 내용을 받아서 돈다
  const 저장 = path.join(집, 'repo'), 온것 = path.join(집, 'repo-온것');
  fs.renameSync(저장, 온것);
  g('config', 'uploadpack.allowFilter', 'true'); g('config', 'uploadpack.allowAnySHA1InWant', 'true');
  execFileSync('git', ['clone', '-q', '--bare', '--filter=blob:none', `file://${root}`, 저장], { env: git환경, stdio: 'pipe' });
  assert.match(execFileSync('git', ['-C', 저장, 'cat-file', '--batch-check'], { input: g('rev-parse', `${A}:keep.txt`), encoding: 'utf8', env: { ...git환경, GIT_NO_LAZY_FETCH: '1' } }), / missing/);
  const 빠진판 = 돌기(A);
  assert.equal(빠진판.status, 0, `${빠진판.stdout}\n${빠진판.stderr}`);
  fs.rmSync(저장, { recursive: true, force: true }); fs.renameSync(온것, 저장);
  assert.deepEqual(fs.readdirSync(path.join(집, 'dev-test', 'slots')).sort(), ['dev-0.lock']);
  assert.ok(!fs.existsSync(path.join(집, 'slot')) && !fs.existsSync(path.join(집, 'jobs')), 'push 관문 자리를 만들지 않는다');
  const 원문명령 = 일꾼.작업본원격명령({ 작업: 'x', 기준: 'a'.repeat(40) });
  assert.doesNotMatch(원문명령, /slot\/0/, 'push 관문 자리(~/slot/0)를 직접 링크하거나 잠금 없이 복사하지 않는다(r3 A3 · A4 · GA8 · GA10)');
  assert.match(원문명령, /nm-dev-\$got/, '개발 슬롯마다 전용 node_modules를 분리한다(r2 GA3 · GA16)');
  assert.match(원문명령, /rev-parse --verify -q "\$BASE:package-lock\.json"/, '기준 커밋 package-lock.json 해시로 캐시를 검증한다(r2 GA3 · A1 · A7)');
  assert.match(원문명령, /npm ci --ignore-scripts --no-audit --no-fund --prefer-offline/, '원격 개발 캐시 설치에도 --ignore-scripts를 적용한다(r3 GA7)');
  assert.match(원문명령, /"\$NMSLOT\.tmp\/\.synk-lock" && rm -rf "\$NMSLOT" && mv "\$NMSLOT\.tmp" "\$NMSLOT"/, '해시 표식을 임시 디렉터리 안에 먼저 써서 mv 한 번에 원자 공개한다(r3 A2 · GA2)');
  const 없는기준 = 돌기('f'.repeat(40));
  assert.equal(없는기준.status, 203, 없는기준.stderr);
  const 없는시험 = 돌기(A, ['tests/없음.test.js']);
  assert.equal(없는시험.status, 205, 없는시험.stderr);
  assert.deepEqual(fs.readdirSync(path.join(집, 'dev-test', 'jobs')), []);
  // r3 A1: LOCKSHA=none일 때도 상위 폴더 SYNK_NODE_CACHE 정규화가 동작한다
  fs.rmSync(path.join(집, 'dev-test', 'nm-dev-0'), { recursive: true, force: true });
  fs.mkdirSync(path.join(캐시, '표식'), { recursive: true });
  fs.writeFileSync(path.join(캐시, '표식', 'index.js'), "module.exports = 'nm';\n");
  fs.writeFileSync(path.join(root, 'tests', 'nm.test.js'), "const t=require('node:test'),a=require('node:assert'),fs=require('node:fs');\n" +
    "t.test('nm',()=>{a.equal(require('표식'),'nm');const r=fs.realpathSync('node_modules');a.ok(!r.includes('/slot/0/'),r);a.ok(r.endsWith('/dev-test/nm-dev-0/node_modules'),r);});\n");
  const 수집nm = 일꾼.작업본패치수집({ root });
  assert.equal(수집nm.폴백, undefined, 수집nm.폴백);
  const 상위캐시 = 돌기(A, ['tests/nm.test.js'], { SYNK_NODE_CACHE: path.join(집, 'cache'), SYNK_NODE_CI_FALLBACK: '0' }, 수집nm);
  assert.equal(상위캐시.status, 0, `${상위캐시.stdout}\n${상위캐시.stderr}`);
  assert.ok(fs.lstatSync(path.join(집, 'dev-test', 'nm-dev-0', 'node_modules')).isDirectory(), '링크가 아니라 슬롯 전용 복사본');
  assert.equal(fs.readFileSync(path.join(집, 'dev-test', 'nm-dev-0', '.synk-lock'), 'utf8').trim(), `none|${process.version}`);
  // 공용 캐시가 없고 CI 폴백도 끄면 204 (~/slot/0에 모듈이 있어도 훔쳐 복사하지 않는다)
  fs.rmSync(path.join(집, 'dev-test', 'nm-dev-0'), { recursive: true, force: true });
  fs.mkdirSync(path.join(집, 'slot', '0', 'node_modules', '표식'), { recursive: true });
  const 캐시없음 = { SYNK_NODE_CACHE: path.join(집, '없는캐시'), SYNK_NODE_CI_FALLBACK: '0' };
  const 없음 = 돌기(A, ['tests/본.test.js'], 캐시없음);
  assert.equal(없음.status, 204, 없음.stderr);
  // r3 GA10: 공용 캐시의 node_modules 자체가 심볼릭 링크이면 204로 거절한다
  const 링크캐시루트 = path.join(집, 'link-cache');
  fs.mkdirSync(링크캐시루트, { recursive: true });
  fs.symlinkSync(캐시, path.join(링크캐시루트, 'node_modules'));
  const 링크거절 = 돌기(A, ['tests/본.test.js'], { SYNK_NODE_CACHE: 링크캐시루트, SYNK_NODE_CI_FALLBACK: '0' });
  assert.equal(링크거절.status, 204, 링크거절.stderr);
  // r2 GA3 · r3 GA1: 기준 커밋 B에 package-lock.json이 생겼을 때 .lock.sha 설치 도장이 없거나 package-lock.json만 바뀐 캐시는 204로 거절한다
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"t"}\n');
  fs.writeFileSync(path.join(root, 'package-lock.json'), '{"lockfileVersion":3,"v":1}\n');
  g('add', 'package.json', 'package-lock.json'); g('commit', '-q', '-m', 'lock-v1');
  const B = g('rev-parse', 'HEAD');
  execFileSync('git', ['-C', path.join(집, 'repo'), 'fetch', '-q', root, 'HEAD'], { env: git환경 });
  const 패치B = { ...수집nm, 기준: B, 머리: B };
  fs.writeFileSync(path.join(집, 'cache', 'package-lock.json'), '{"lockfileVersion":3,"v":1}\n');
  const 도장없음 = 돌기(B, ['tests/본.test.js', 'tests/nm.test.js'], { SYNK_NODE_CACHE: path.join(집, 'cache'), SYNK_NODE_CI_FALLBACK: '0' }, 패치B);
  assert.equal(도장없음.status, 204, `설치 도장(.lock.sha) 없이 package-lock.json만 바뀐 캐시는 거절해야 한다(r3 GA1): ${도장없음.stderr}`);
  // 설치 완료 도장(.lock.sha)이 기준 커밋 해시와 일치할 때만 nm-dev-0에 복사하고 .synk-lock을 디렉터리 안에 원자 기록한다
  const 기대해시 = g('rev-parse', `${B}:package-lock.json`);
  fs.writeFileSync(path.join(집, 'cache', '.lock.sha'), 기대해시);
  const 일치 = 돌기(B, ['tests/본.test.js', 'tests/nm.test.js'], { SYNK_NODE_CACHE: path.join(집, 'cache'), SYNK_NODE_CI_FALLBACK: '0' }, 패치B);
  assert.equal(일치.status, 0, `${일치.stdout}\n${일치.stderr}`);
  assert.equal(fs.readFileSync(path.join(집, 'dev-test', 'nm-dev-0', '.synk-lock'), 'utf8').trim(), `${기대해시}|${process.version}`);
  // 두 자리가 다 차면(다른 셸이 쥠) 15초 뒤 202
  const 쥠 = require('node:child_process').spawn('bash', ['-c', 'exec 8>>"$1/dev-0.lock" 9>>"$1/dev-1.lock"; flock 8; flock 9; echo 쥠; sleep 60', '_', path.join(집, 'dev-test', 'slots')], { stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => 쥠.kill('SIGKILL'));
  return new Promise((r) => 쥠.stdout.once('data', r)).then(() => {
    const 만석 = 돌기(A);
    assert.equal(만석.status, 202, 만석.stderr);
  });
});

test('본문비밀있나 — 바이너리 · UTF-16LE/BE · github_pat_ · gho_ 토큰도 잡고, 작업본패치수집은 로컬 폴백한다(GA3 · GB3 · GB4)', (t) => {
  const 앤트 = 가짜토큰.앤트();
  const 바이너리 = Buffer.concat([Buffer.from([0x53, 0x51, 0, 0, 0xff, 0x01]), Buffer.from(앤트, 'latin1'), Buffer.from([0, 0, 7])]);
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`key=${앤트}`, 'utf16le')]);
  const be = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(`key=${앤트}`, 'utf16le').swap16()]);
  const le무BOM홀수 = Buffer.concat([Buffer.from([0x01]), Buffer.from(`key=${앤트}`, 'utf16le')]);
  for (const [이름, buf] of Object.entries({ 바이너리, le, be, le무BOM홀수, 세밀: Buffer.from(가짜토큰.깃허브세밀()), 오쓰: Buffer.from(가짜토큰.깃허브오쓰()) })) {
    assert.equal(일꾼.본문비밀있나(buf), true, 이름);
  }
  assert.equal(일꾼.본문비밀있나(Buffer.from('설명: github_pat_ · gho_ 꼴', 'utf8')), false);
  assert.equal(일꾼.본문비밀있나(Buffer.from([0, 1, 2, 3, 0xff, 0xfe, 0])), false);
  const { root, 쓰기 } = 작업본저장소(t);
  for (const [이름, buf] of Object.entries({ 'cache.sqlite': 바이너리, 'notes16.txt': le, 'pat.txt': Buffer.from(가짜토큰.깃허브세밀()) })) {
    쓰기(이름, buf);
    assert.equal(일꾼.작업본패치수집({ root }).폴백, `비밀 의심 파일 포함: ${이름}(본문 토큰)`, 이름);
    fs.rmSync(path.join(root, 이름));
  }
  assert.equal(일꾼.작업본패치수집({ root }).폴백, undefined);
});

test('작업본패치수집 — 부모가 링크(정션)면 읽지 않고 폴백 · ..notes 정상 허용 · package.json/lock 변경은 폴백 · 대소문자 무관 GIT_* 제거(GB2 · GB5 · r2 GA1 · GA13 · GA14 · A5)', (t) => {
  const { root, 쓰기, g } = 작업본저장소(t);
  // r2 GA1 · GA14: 혼합 대소문자 Git_Index_File · GIT_COMMON_DIR도 모두 제거한다
  const 닦임 = 깨끗한시험git환경({ Git_Index_File: 'X', GIT_COMMON_DIR: 'Y', KEEP_ME: '1' });
  assert.equal(닦임.Git_Index_File, undefined);
  assert.equal(닦임.GIT_COMMON_DIR, undefined);
  assert.equal(닦임.KEEP_ME, '1');
  // r2 GA13: 점 두 개로 시작하는 정상 폴더 이름(..notes/file.txt)은 저장소 안으로 인정한다
  쓰기('..notes/file.txt', '정상\n');
  const 점폴더 = 일꾼.작업본패치수집({ root });
  assert.equal(점폴더.폴백, undefined, 점폴더.폴백);
  assert.ok(점폴더.보낼.some((f) => f.path === '..notes/file.txt'));
  fs.rmSync(path.join(root, '..notes'), { recursive: true, force: true });
  // r2 A5: Windows에서는 일반 권한 junction으로 정션 차단을 실제로 검증한다
  쓰기('sub/a.txt', '안\n'); g('add', 'sub/a.txt'); g('commit', '-q', '-m', 'sub');
  const 밖 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-작업본밖-'));
  t.after(() => fs.rmSync(밖, { recursive: true, force: true }));
  fs.writeFileSync(path.join(밖, 'a.txt'), `밖의 비밀 아닌 글\n`);
  fs.rmSync(path.join(root, 'sub'), { recursive: true });
  fs.symlinkSync(밖, path.join(root, 'sub'), process.platform === 'win32' ? 'junction' : 'dir');
  const r = 일꾼.작업본패치수집({ root });
  assert.match(r.폴백 || '', /^링크 또는 저장소 밖 경로 포함\(sub\/a\.txt · 부모 경로에 심볼릭 링크나 정션이 있다\)$/, JSON.stringify(r.폴백));
  fs.rmSync(path.join(root, 'sub'));
  fs.mkdirSync(path.join(root, 'sub'));
  fs.writeFileSync(path.join(root, 'sub', 'a.txt'), '안\n');
  assert.equal(일꾼.작업본패치수집({ root }).폴백, undefined);
  for (const 이름 of ['package.json', 'package-lock.json']) {
    쓰기(이름, '{}\n');
    assert.equal(일꾼.작업본패치수집({ root }).폴백, `package.json/lock 변경으로 원격 캐시와 다를 수 있다(${이름})`);
    fs.rmSync(path.join(root, 이름));
  }
  쓰기('sub/package.json', '{}\n');
  assert.equal(일꾼.작업본패치수집({ root }).폴백, undefined, '하위 폴더의 package.json은 루트 캐시와 무관하다');
});

test('작업본패치수집 — 지운 추적 파일 자리가 폴더로 바뀌면 지우고 · Windows 대소문자 이름 바꿈은 지우고 · Windows 실행 비트는 색인을 따른다(GB8 · CB3 · GB9 · GB11)', (t) => {
  const { root, 쓰기, g } = 작업본저장소(t);
  // 파일 → 폴더 치환
  쓰기('entry', '파일\n'); g('add', 'entry'); g('commit', '-q', '-m', 'entry');
  fs.rmSync(path.join(root, 'entry'));
  쓰기('entry/child.js', '자식\n');
  let r = 일꾼.작업본패치수집({ root });
  assert.equal(r.폴백, undefined, r.폴백);
  assert.ok(r.지울.includes('entry'), JSON.stringify(r.지울));
  assert.ok(r.보낼.some((f) => f.path === 'entry/child.js'));
  assert.ok(!r.건너뜀.some((x) => x.path === 'entry'));
  fs.rmSync(path.join(root, 'entry'), { recursive: true });
  // 폴더 → 파일 치환(부모가 파일): 옛 entry2/a.js는 지우고 entry2 파일을 보낸다
  쓰기('entry2/a.js', 'a\n'); g('add', 'entry2/a.js'); g('commit', '-q', '-m', 'entry2');
  fs.rmSync(path.join(root, 'entry2'), { recursive: true });
  쓰기('entry2', '이제 파일\n');
  r = 일꾼.작업본패치수집({ root });
  assert.equal(r.폴백, undefined, r.폴백);
  assert.ok(r.지울.includes('entry2/a.js'));
  assert.ok(r.보낼.some((f) => f.path === 'entry2'));
  fs.rmSync(path.join(root, 'entry2'));
  g('checkout', '-q', '--', 'entry', 'entry2');
  fs.rmSync(path.join(root, 'entry'));
  g('rm', '-q', '--cached', 'entry');
  쓰기('entry', '같은 이름 비추적\n');
  // Windows 대소문자 바꿈 흉내 — 색인에서 지운 Old.js가 lstat으로는 있어도 정확한 이름이 없으면 지운다
  쓰기('Old.js', 'old\n'); g('add', 'Old.js'); g('commit', '-q', '-m', 'Old');
  g('rm', '-q', '--cached', 'Old.js');
  const 이름있음 = (뿌리, p) => p !== 'Old.js';
  r = 일꾼.작업본패치수집({ root, platform: 'win32', 실제이름있음: 이름있음 });
  assert.equal(r.폴백, undefined, r.폴백);
  assert.ok(r.지울.includes('Old.js'), JSON.stringify(r.지울));
  assert.ok(!r.보낼.some((f) => f.path === 'Old.js'));
  r = 일꾼.작업본패치수집({ root, platform: 'linux', 실제이름있음: 이름있음 });
  assert.ok(r.보낼.some((f) => f.path === 'Old.js'), '리눅스는 대소문자를 가리므로 그대로');
  fs.rmSync(path.join(root, 'Old.js'));
  // 새로 올린 +x 스크립트 — Windows는 디스크에 실행 비트가 없어도 색인 모드(100755)를 따른다
  쓰기('run.sh', '#!/bin/sh\necho hi\n');
  g('add', 'run.sh'); g('update-index', '--chmod=+x', 'run.sh');
  if (process.platform !== 'win32') fs.chmodSync(path.join(root, 'run.sh'), 0o644);
  r = 일꾼.작업본패치수집({ root, platform: 'win32' });
  assert.equal(r.폴백, undefined, r.폴백);
  assert.equal(r.보낼.find((f) => f.path === 'run.sh').mode, '100755');
  assert.equal(r.보낼.find((f) => f.path === 'keep.txt').mode, '100644');
});

test('시험.sh — 환경 셈과 못본 셈은 따로 끊기고 따로 실패한다 · 한쪽이 깨지거나 한도에 걸려도 다른 쪽의 온전한 셈은 보낸다(GPT GB1)', (t) => {
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', '일꾼', '시험.sh'), 'utf8').replace(/\r\n/g, '\n');
  const 처음 = 글.indexOf('# 환경 셈과 못본 셈은 따로 돌린다'), 끝 = 글.indexOf('# 읽기 기록을 시험 파일별 읽음으로 묶는다');
  assert.ok(처음 > 0 && 끝 > 처음, '두 셈 토막을 찾는다');
  const 토막 = 글.slice(처음, 끝);
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-일꾼셈-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  const 시험 = ['tests/a.test.js', 'tests/b.test.js'];
  const 돌기 = (이름, { 환경 = 'module.exports = { 환경시험: (root, 시험) => 시험.filter((x) => x.includes("b")) };', 못본 = 'exports.말없는시험 = () => ({ "tests/b.test.js": { 무늬: ["/^b$/"] } });', 남은 = 60 } = {}) => {
    const s = path.join(집, 이름, 'slot'), jd = path.join(집, 이름, 'job');
    fs.mkdirSync(path.join(s, 'tools', 'lib'), { recursive: true }); fs.mkdirSync(jd, { recursive: true });
    fs.writeFileSync(path.join(s, 'tools', '관련시험.js'), 환경);
    fs.writeFileSync(path.join(s, 'tools', 'lib', '서버못본시험.cjs'), 못본);
    const 셸 = `남은() { echo ${남은}; }\nlog() { echo "[일꾼] $*" >&2; }\ns="$1"; jd="$2"\n${토막}`;
    const p = spawnSync('git', ['-c', `alias.worker-bash=!bash -c '${셸.replace(/'/g, `'\\''`)}' _`, 'worker-bash', s, jd], {
      cwd: 집, encoding: 'utf8', windowsHide: true, env: { ...process.env, TESTS_B64: Buffer.from(시험.join('\n')).toString('base64') } });
    assert.equal(p.status, 0, `${이름}: ${p.stderr}`);
    const 읽기 = (n) => (fs.existsSync(path.join(jd, n)) ? JSON.parse(fs.readFileSync(path.join(jd, n), 'utf8')) : undefined);
    return { 환경: 읽기('환경.json'), 못본: 읽기('못본.json'), 남은파일: fs.readdirSync(jd).filter((n) => n.endsWith('.쓰는중')), 오류: p.stderr };
  };
  assert.deepEqual(돌기('정상'), { 환경: ['tests/b.test.js'], 못본: { 'tests/b.test.js': { 무늬: ['/^b$/'] } }, 남은파일: [], 오류: '' });
  const 던짐 = 돌기('못본 셈이 던짐', { 못본: 'exports.말없는시험 = () => { throw new Error("구문 도구 없음"); };' });
  assert.deepEqual([던짐.환경, 던짐.못본, 던짐.남은파일], [['tests/b.test.js'], undefined, []]);
  assert.match(던짐.오류, /말없이 지나간 시험을 셈하지 못했다 — 구문 도구 없음/);
  const 환경없음 = 돌기('환경 셈이 없는 옛 커밋', { 환경: 'module.exports = {};' });
  assert.deepEqual([환경없음.환경, 환경없음.못본, 환경없음.남은파일], [undefined, { 'tests/b.test.js': { 무늬: ['/^b$/'] } }, []], '환경을 못 세도 못본은 보낸다');
  assert.match(환경없음.오류, /환경 셈 실패/);
  // 남은 15초 → 못본 셈 한도 5초. 한도에 걸린 못본 셈은 반쪽 파일을 남기지 않고, 먼저 끝낸 환경 셈은 그대로 보낸다
  const 멈춤 = 돌기('못본 셈이 한도에 걸림', { 못본: 'exports.말없는시험 = () => { require("fs").writeFileSync(process.argv[2] + ".쓰는중", "{"); for (;;); };', 남은: 15 });
  assert.deepEqual([멈춤.환경, 멈춤.못본, 멈춤.남은파일], [['tests/b.test.js'], undefined, []]);
  assert.match(멈춤.오류, /못본 셈 실패/);
});
