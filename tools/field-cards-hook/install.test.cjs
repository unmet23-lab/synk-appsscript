'use strict';
// node --test tools/field-cards-hook/install.test.cjs
// 설치기: 빈 파일 · 실행할 수 없는 파일 · 카드를 내지 않는 정상 EXE의 --from 거절, CARGO_TARGET_DIR · .cargo/config.toml
// (build.target-dir · build.target)을 바꿨을 때 Cargo가 보고한 그 EXE 설치, parity · bench · install이 같은 기본 산출물을 바라보는지,
// --exe를 주면 parity · bench가 Cargo를 띄우지 않는지, 멈춘 옛 훅이 파일을 붙들고 있어도 바꿔 끼우는지를 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { once } = require('node:events');
const { spawn, spawnSync } = require('node:child_process');
const { build, install, 설치경로, 산출물경로, 실행검증, 기본산출물 } = require('./install.cjs');

const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

// 윈도우에만 설치하는 훅이라 EXE를 만들고 띄우는 시험은 윈도우에서만 돈다. 리눅스(CI · 일꾼 서버)에서는 건너뛰고,
// 훅을 고친 push에서는 이 PC가 이 파일을 돌린다(tools/관련시험.js).
const 윈도우만 = { timeout: 600_000, skip: process.platform !== 'win32' && '윈도우에만 설치하는 훅' };

/** 시험 결과를 바꾸는 Cargo 경로 · 대상 환경 변수(Windows는 대소문자를 가리지 않는다). */
const CARGO_VARS = ['CARGO_TARGET_DIR', 'CARGO_BUILD_TARGET_DIR', 'CARGO_BUILD_TARGET'];
const cargo변수 = (k) => CARGO_VARS.includes(k.toUpperCase());
/** env 사본에서 Cargo 경로 · 대상 변수를 모두 뺀다. */
function cargo없는환경(env = process.env) {
  const out = { ...env };
  for (const k of Object.keys(out)) if (cargo변수(k)) delete out[k];
  return out;
}

/** 정상 EXE를 한 번만 확보한다. 깨끗한 작업 사본이면 Cargo가 실제로 만든다(시험을 건너뛰지 않는다). */
let 확보한EXE = null;
function 정상EXE() {
  if (확보한EXE && fs.existsSync(확보한EXE)) return 확보한EXE;
  확보한EXE = build(cargo없는환경(), __dirname);
  assert.ok(fs.existsSync(확보한EXE), `정상 EXE를 확보하지 못함: ${확보한EXE}`);
  return 확보한EXE;
}

function 임시설치(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fch-install-'));
  // LOCALAPPDATA를 임시 폴더로 돌리고, 바깥 셸의 Cargo 경로 · 대상 변수는 지웠다가 끝나면 원래 이름 그대로 되돌린다.
  const savedLocal = process.env.LOCALAPPDATA;
  const savedCargo = Object.entries(process.env).filter(([k]) => cargo변수(k));
  for (const [k] of savedCargo) delete process.env[k];
  process.env.LOCALAPPDATA = path.join(tmp, 'local');
  t.after(() => {
    for (const k of Object.keys(process.env)) if (cargo변수(k)) delete process.env[k];
    for (const [k, v] of savedCargo) process.env[k] = v;
    if (savedLocal === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = savedLocal;
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  return tmp;
}

test('산출물경로는 compiler-artifact 중 훅 실행 파일만 고른다', () => {
  const lines = [
    JSON.stringify({ reason: 'compiler-artifact', target: { name: 'serde_json' }, executable: null }),
    'not json',
    JSON.stringify({ reason: 'compiler-artifact', target: { name: 'synk-field-cards-hook' }, executable: 'D:/t/release/synk-field-cards-hook.exe' }),
    JSON.stringify({ reason: 'build-finished', success: true }),
  ].join('\n');
  assert.equal(산출물경로(lines), 'D:/t/release/synk-field-cards-hook.exe');
  assert.equal(산출물경로('{"reason":"build-finished"}'), null);
  const multi = [
    JSON.stringify({ reason: 'compiler-artifact', target: { name: 'synk-field-cards-hook' }, executable: 'D:/t/x86_64/release/synk-field-cards-hook.exe' }),
    JSON.stringify({ reason: 'compiler-artifact', target: { name: 'synk-field-cards-hook' }, executable: 'D:/t/i686/release/synk-field-cards-hook.exe' }),
  ].join('\n');
  assert.throws(() => 산출물경로(multi), /둘 이상/);
});

test('빈 파일과 MZ가 아닌 파일의 --from은 거절하고 설치된 훅을 그대로 둔다', 윈도우만, (t) => {
  const tmp = 임시설치(t);
  const empty = path.join(tmp, 'empty.exe');
  fs.writeFileSync(empty, '');
  const fake = path.join(tmp, 'fake.exe');
  fs.writeFileSync(fake, 'hello');
  assert.throws(() => install(['--from', empty]), /빈 파일/);
  assert.equal(fs.existsSync(설치경로()), false);
  assert.throws(() => install(['--from', fake]), /MZ/);
  assert.throws(() => install(['--from']), /경로가 필요/);

  const good = 정상EXE();
  assert.equal(install(['--from', good]).바뀜, true);
  const before = sha(설치경로());
  assert.throws(() => install(['--from', empty]), /빈 파일/);
  assert.throws(() => install(['--from', fake]), /MZ/);
  assert.equal(sha(설치경로()), before);
  // 임시 복사본이 남지 않는다.
  assert.deepEqual(fs.readdirSync(path.dirname(설치경로())), [path.basename(설치경로())]);
});

test('옛 훅이 멈춘 채 파일을 붙들고 있어도 새것을 설치하고, 치운 옛 파일은 그 훅이 끝난 뒤에 지운다', 윈도우만, async (t) => {
  const tmp = 임시설치(t);
  const good = 정상EXE();
  const 새것 = path.join(tmp, 'new.exe');
  fs.writeFileSync(새것, Buffer.concat([fs.readFileSync(good), Buffer.alloc(1)]));
  install(['--from', good]);
  const 멈춘훅 = spawn(설치경로(), [], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });   // 입력이 끝나기를 기다린다
  await once(멈춘훅, 'spawn');
  try {
    assert.equal(install(['--from', 새것]).바뀜, true);
    assert.equal(sha(설치경로()), sha(새것));
  } finally {
    멈춘훅.kill();
    await once(멈춘훅, 'exit');
  }
  assert.equal(install(['--from', 새것]).바뀜, false);
  assert.deepEqual(fs.readdirSync(path.dirname(설치경로())), [path.basename(설치경로())]);
});

test('CARGO_TARGET_DIR을 임시 폴더로 바꾸면 그 폴더의 새 EXE를 설치한다', 윈도우만, (t) => {
  const tmp = 임시설치(t);
  const targetDir = path.join(tmp, 'cargo-target');
  process.env.CARGO_TARGET_DIR = targetDir;
  const r = install([]);
  assert.ok(path.resolve(r.원본).startsWith(path.resolve(targetDir) + path.sep), r.원본);
  assert.equal(sha(설치경로()), sha(r.원본));
  assert.equal(r.바뀜, true);
});

test('훅 폴더 밖의 cwd에서 상대 CARGO_TARGET_DIR을 주면 기본산출물()과 실제 빌드 · 설치 원본이 같은 경로다', 윈도우만, (t) => {
  const tmp = 임시설치(t);
  const repoRoot = path.resolve(__dirname, '..', '..');
  const savedCwd = process.cwd();
  t.after(() => process.chdir(savedCwd));
  process.chdir(repoRoot);
  const rel = path.relative(repoRoot, path.join(tmp, 'rel-target'));
  if (path.isAbsolute(rel)) { t.skip('임시 폴더가 저장소와 다른 드라이브라 상대 경로를 만들 수 없음'); return; }
  process.env.CARGO_TARGET_DIR = rel;
  const want = 기본산출물();
  assert.equal(want, path.join(tmp, 'rel-target', 'release', 'synk-field-cards-hook.exe'));
  const r = install([]);
  assert.equal(path.resolve(r.원본), want);
  assert.equal(sha(설치경로()), sha(want));
});

test('소문자 synk_field_cards=off가 환경에 있어도 정상 EXE의 설치 시험은 통과한다', 윈도우만, (t) => {
  const tmp = 임시설치(t);
  const good = 정상EXE();
  const saved = process.env.synk_field_cards;
  t.after(() => { if (saved === undefined) delete process.env.synk_field_cards; else process.env.synk_field_cards = saved; });
  process.env.synk_field_cards = 'off';
  assert.doesNotThrow(() => 실행검증(good));
  assert.equal(install(['--from', good]).바뀜, true);
  assert.equal(sha(설치경로()), sha(good));
  assert.ok(tmp);
});

test('기본 산출물은 Cargo가 보고한 경로이고, parity · bench는 --exe가 없을 때만 Cargo를 부른다', 윈도우만, (t) => {
  const tmp = 임시설치(t);
  const defaultExe = 기본산출물(cargo없는환경(), __dirname);
  assert.equal(defaultExe, build(cargo없는환경(), __dirname));
  assert.ok(fs.existsSync(defaultExe));
  // 경로를 추측하지 않는다. Cargo를 띄울 수 없으면 실패를 그대로 알린다.
  const noCargo = path.join(tmp, 'no-cargo');
  fs.mkdirSync(noCargo);
  const 빈PATH = cargo없는환경();
  for (const k of Object.keys(빈PATH)) if (k.toUpperCase() === 'PATH') delete 빈PATH[k];
  빈PATH.PATH = noCargo;
  assert.throws(() => 기본산출물(빈PATH, __dirname));
  for (const f of ['parity.cjs', 'bench.cjs']) {
    const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
    assert.match(src, /path\.resolve\(exeOpt \|\| require\('\.\/install\.cjs'\)\.기본산출물\(\)\)/, `${f}가 --exe 없을 때만 기본산출물()을 부르지 않는다`);
    assert.doesNotMatch(src, /'target', 'release'/, `${f}에 옛 기본 경로가 남아 있다`);
  }
  // --exe를 주면 PATH에 cargo가 없어도 Cargo를 찾지 않고 곧장 그 경로를 검사한다(없는 파일이라 그 경로를 말하며 끝난다).
  const missing = path.join(tmp, 'no-such-hook.exe');
  for (const f of ['parity.cjs', 'bench.cjs']) {
    const r = spawnSync(process.execPath, [path.join(__dirname, f), '--exe', missing], { env: 빈PATH, encoding: 'utf8', windowsHide: true, timeout: 30_000 });
    assert.equal(r.status, 1, `${f}: ${r.stderr}`);
    assert.ok(r.stderr.includes(`Rust 실행 파일이 없습니다: ${missing}`), `${f}: ${r.stderr}`);
    assert.doesNotMatch(r.stderr, /ENOENT|spawnSync cargo|cargo build 실패/, `${f}가 Cargo를 띄우려 했다: ${r.stderr}`);
    const bare = spawnSync(process.execPath, [path.join(__dirname, f), '--exe'], { env: 빈PATH, encoding: 'utf8', windowsHide: true, timeout: 30_000 });
    assert.equal(bare.status, 1, `${f} --exe 값 없음: ${bare.stderr}`);
    assert.ok(bare.stderr.includes('--exe 뒤에 실행 파일 경로가 필요합니다'), `${f}: ${bare.stderr}`);
  }
});

test('출력 없이 0으로 끝나는 정상 EXE(카드 기능 없음)의 --from은 거절하고 설치된 훅을 그대로 둔다', 윈도우만, (t) => {
  const tmp = 임시설치(t);
  const src = path.join(tmp, 'noop.rs');
  fs.writeFileSync(src, 'fn main() {}\n');
  const noop = path.join(tmp, 'noop.exe');
  const rc = spawnSync('rustc', ['+1.99.1-x86_64-pc-windows-msvc', '-O', '-o', noop, src], { cwd: tmp, encoding: 'utf8', windowsHide: true });
  if (rc.error || rc.status !== 0) { t.skip(`rustc로 no-op EXE를 만들지 못함: ${rc.error ? rc.error.message : rc.stderr}`); return; }
  // 1차 검사(꺼짐 + 빈 stdin)만으로는 통과하는 파일임을 먼저 확인한다.
  const off = spawnSync(noop, [], { input: '', env: { ...process.env, SYNK_FIELD_CARDS: 'off' }, encoding: 'utf8', windowsHide: true });
  assert.equal(off.status, 0);
  assert.equal(off.stdout, '');
  assert.throws(() => install(['--from', noop]), /현장 카드가 나오지 않습니다/);
  assert.equal(fs.existsSync(설치경로()), false);

  const good = 정상EXE();
  assert.equal(install(['--from', good]).바뀜, true);
  const before = sha(설치경로());
  assert.throws(() => install(['--from', noop]), /현장 카드가 나오지 않습니다/);
  assert.equal(sha(설치경로()), before);
  assert.deepEqual(fs.readdirSync(path.dirname(설치경로())), [path.basename(설치경로())]);
});

test('호출 폴더의 .cargo/config.toml build.target-dir · build.target도 기본산출물()과 실제 빌드 · 설치 원본이 같은 경로다', 윈도우만, (t) => {
  // 임시 폴더를 지우기 전에 cwd를 먼저 되돌린다(after는 등록 순서로 돈다).
  const savedCwd = process.cwd();
  t.after(() => process.chdir(savedCwd));
  const tmp = 임시설치(t);
  const dir = path.join(tmp, 'outside');
  fs.mkdirSync(path.join(dir, '.cargo'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.cargo', 'config.toml'), '[build]\ntarget-dir = "review-target"\ntarget = "x86_64-pc-windows-msvc"\n');
  process.chdir(dir);
  const env = { ...process.env };
  const want = 기본산출물(env, dir);
  assert.equal(path.resolve(want).toLowerCase(), path.join(dir, 'review-target', 'x86_64-pc-windows-msvc', 'release', 'synk-field-cards-hook.exe').toLowerCase());
  assert.equal(기본산출물(), want);
  const r = install([]);
  assert.equal(path.resolve(r.원본), want);
  assert.ok(fs.existsSync(want));
  assert.equal(sha(설치경로()), sha(want));
});
