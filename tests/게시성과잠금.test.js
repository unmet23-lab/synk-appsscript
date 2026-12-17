/* 게시 성과 장부 잠금(tools/lib/게시성과잠금.js)과 그 잠금을 쓰는 tools/게시성과.js · 서버자동화 받기(2026-12-12, 12-13 OS 잠금).
 * 12-12 실제 사고: 19:25에 끊긴 판정 실행(pid 33312)이 남긴 잠금이 두 시간 규칙만 봐서 그대로 남았고, 받기가 부른 요약 다시 만들기는
 * 「다른 판정 실행이 돌고 있다 — 건너뛴다」를 종료 0으로 끝내 받기가 「다시 만듦」으로 잘못 적었다.
 * 12-13: 글 잠금의 회수가 r1 ~ r3 연달아 경쟁을 내 OS가 쥐고 OS가 푸는 잠금으로 다시 지었다(Fable 설계 검토). 이 시험은 Windows와
 * 우분투(CI) 양쪽에서 같은 단언으로 돈다 — 건너뛰는 시험은 없다. */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const 잠금 = require('../tools/lib/게시성과잠금.js');
const { 자식끄기 } = require('./lib/자식끄기.js');
const REPO = path.resolve(__dirname, '..');
const MOD = path.join(REPO, 'tools', 'lib', '게시성과잠금.js');

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-postperf-lock-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const 자리 = (d) => path.join(d, 'output', '게시성과', '잠금');

/** 다른 프로세스에서 한 번 잡아 보고 곧 끝난다 → { 잡음, 물려받음 } | { 오류 } */
function 남이잡기(f, { env = {}, stdio = null } = {}) {
  const 글 = `const l = require(${JSON.stringify(MOD)});
let out;
try {
  const 물려받음 = process.env.SYNK_POST_PERF_LOCK || null;
  delete process.env.SYNK_POST_PERF_LOCK;
  const r = l.잡기(${JSON.stringify(f)}, { 다시: 1, 물려받음 });
  out = { 잡음: Boolean(r), 물려받음: Boolean(r && r.물려받음) };
} catch (e) { out = { 오류: e.code || e.message }; }
process.stdout.write(JSON.stringify(out));`;
  const 환경 = { ...process.env, ...env };
  if (!Object.prototype.hasOwnProperty.call(env, 'SYNK_POST_PERF_LOCK')) delete 환경.SYNK_POST_PERF_LOCK;
  const r = spawnSync(process.execPath, ['-e', 글], { encoding: 'utf8', windowsHide: true, timeout: 60_000, env: 환경, ...(stdio ? { stdio } : {}) });
  assert.equal(r.status, 0, `${r.stderr}${r.error || ''}`);
  return JSON.parse(r.stdout);
}

/** 오래 사는 자식: 글을 돌린 뒤 stdin에 무엇이 오면 끝난다. 줄(무늬)이 나올 때까지 기다린다 */
function 띄우기(t, 글, { env = process.env, stdio = ['pipe', 'pipe', 'pipe'] } = {}) {
  const child = spawn(process.execPath, ['-e', 글], { env, stdio, windowsHide: true });
  let 나온 = '', 오류 = '';
  const 끝 = new Promise((r) => child.on('exit', (code, signal) => r({ code, signal })));
  child.stdout.on('data', (b) => { 나온 += b; });
  child.stderr.on('data', (b) => { 오류 += b; });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
  const 기다림 = (무늬, ms = 60_000) => new Promise((ok, no) => {
    const 시작 = Date.now();
    const 봄 = () => {
      const m = 무늬.exec(나온);
      if (m) return ok(m);
      if (child.exitCode !== null || child.signalCode !== null) return no(new Error(`자식이 먼저 끝났다: ${나온} ${오류}`));
      if (Date.now() - 시작 > ms) return no(new Error(`기다림 초과: ${나온} ${오류}`));
      setTimeout(봄, 10);
    };
    봄();
  });
  return { child, 끝, 기다림, 출력: () => 나온 + 오류 };
}

const 살았나 = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

test('게시 성과 잠금: 하나만 잡히고(같은 프로세스의 두 번째도 null) · 풀면 다시 잡히고 · 파일에는 아무것도 쓰거나 지우지 않고 · 옛 잠금 글이 남은 파일도 바로 잡힌다', (t) => {
  const d = tmp(t);
  const f = 자리(d);
  const a = 잠금.잡기(f, { 누가: '받기' });
  assert.ok(a);
  assert.match(a.token, new RegExp(`^${process.pid}:\\d+:받기$`));
  assert.equal(a.물려받음, false);
  assert.equal(a.열림, true);
  assert.ok(Number.isInteger(a.fd));
  assert.equal(잠금.잡기(f, { 다시: 1 }), null, '같은 프로세스의 두 번째 잡기는 막힌다');
  assert.deepEqual(남이잡기(f), { 잡음: false, 물려받음: false }, '다른 프로세스도 막힌다');
  if (process.platform === 'win32') assert.throws(() => fs.readFileSync(f), { code: 'EBUSY' }, 'Windows는 쥔 동안 남의 열기를 막는다');
  a.풀기();
  a.풀기();
  assert.equal(a.열림, false);
  assert.equal(fs.existsSync(f), true, '풀기는 파일을 지우지 않는다');
  assert.equal(fs.statSync(f).size, 0, '잠금 파일에는 아무것도 쓰지 않는다');
  assert.deepEqual(남이잡기(f), { 잡음: true, 물려받음: false }, '풀면 다시 잡힌다');
  // 12-12 실제 옛 잠금 글 — 글은 보지 않으니 바로 잡히고, 풀어도 글을 지우거나 자르지 않는다
  fs.writeFileSync(f, '33312:1797071143445');
  const b = 잠금.잡기(f, { 다시: 1 });
  assert.ok(b, '옛 글이 남은 파일도 바로 잡힌다');
  b.풀기();
  assert.equal(fs.readFileSync(f, 'utf8'), '33312:1797071143445');
  // 푼 잠금은 물려주지 않는다
  assert.equal(잠금.물려줄설정(b).stdio.length, 3);
  assert.equal(잠금.물려줄설정(b).env.SYNK_POST_PERF_LOCK, undefined);
  assert.equal(잠금.물려줄설정(null, { SYNK_POST_PERF_LOCK: '3', A: '1' }).env.SYNK_POST_PERF_LOCK, undefined, '물려줄 잠금이 없으면 남은 값도 지운다');
});

test('게시 성과 잠금: 쥔 프로세스가 강제로 죽으면(SIGKILL) 다음 잡기가 바로 된다 — 12-12 끊긴 판정 실행 재현', async (t) => {
  const d = tmp(t);
  const f = 자리(d);
  const 쥔 = 띄우기(t, `const l = require(${JSON.stringify(MOD)});
const r = l.잡기(${JSON.stringify(f)}, { 누가: '판정', 다시: 1 });
process.stdout.write(r ? 'held\\n' : 'busy\\n');
setInterval(() => {}, 1000);`);
  // 본문이 깨져도 자식을 끄고 끝난 것을 본 뒤에 나간다. 먼저 건 폴더 지우기(tmp)가 자식이 쥔 잠금 파일 때문에 윈도우에서 던지면
  // 뒤에 건 자식 끄기(띄우기)가 빠지고, setInterval로 사는 자식이 시험 파일을 붙든다(tests/lib/자식끄기.js).
  try {
    await 쥔.기다림(/held\n/);
    assert.equal(잠금.잡기(f, { 다시: 1 }), null, '살아 있는 동안은 못 잡는다');
    쥔.child.kill('SIGKILL');
    const 끝 = await 쥔.끝;
    assert.ok(끝.signal === 'SIGKILL' || 끝.code !== 0, JSON.stringify(끝));
    const 다음 = 잠금.잡기(f, { 다시: 1 });
    assert.ok(다음, '주인이 죽으면 치울 것 없이 바로 잡힌다');
    다음.풀기();
  } finally {
    await 자식끄기(쥔.child);
  }
});

test('게시 성과 잠금: 여러 프로세스가 한꺼번에 잡으려 하면 하나만 잡힌다', async (t) => {
  const d = tmp(t);
  const f = 자리(d);
  const 출발 = path.join(d, '출발');
  const 넷 = Array.from({ length: 4 }, () => 띄우기(t, `const fs = require('fs');
const l = require(${JSON.stringify(MOD)});
process.stdout.write('ready\\n');
const 봄 = setInterval(() => {
  if (!fs.existsSync(${JSON.stringify(출발)})) return;
  clearInterval(봄);
  const r = l.잡기(${JSON.stringify(f)}, { 다시: 1 });
  process.stdout.write(r ? 'won\\n' : 'lost\\n');
  setTimeout(() => process.exit(0), r ? 3000 : 0);
}, 5);`));
  for (const x of 넷) await x.기다림(/ready\n/);
  fs.writeFileSync(출발, '');
  const 결과 = [];
  for (const x of 넷) { const m = await x.기다림(/(won|lost)\n/); 결과.push(m[1]); }
  await Promise.all(넷.map((x) => x.끝));
  assert.equal(결과.filter((x) => x === 'won').length, 1, 결과.join(' '));
  const 뒤 = 잠금.잡기(f, { 다시: 1 });
  assert.ok(뒤, '모두 끝나면 풀린다');
  뒤.풀기();
});

test('게시 성과 잠금: 잠금이 실제로 걸리지 않으면 던지고 · EPERM · EACCES는 잠김(null)이 아니라 오류이고 · 리눅스는 flock이 없으면 던진다', (t) => {
  const d = tmp(t);
  const f = 자리(d);
  assert.throws(() => 잠금.잡기(f, { 다시: 1, 시험: { 잠금안걸림: true } }), { code: 'LOCK_NOT_ENFORCED' });
  const 뒤 = 잠금.잡기(f, { 다시: 1 });
  assert.ok(뒤, '던진 뒤에 손잡이를 남기지 않는다');
  뒤.풀기();
  // 읽기 전용 잠금 파일 — root는 권한을 넘어 열 수 있으니 그때는 잡히는지만 본다
  fs.chmodSync(f, 0o444);
  try {
    if (typeof process.getuid === 'function' && process.getuid() === 0) {
      const r = 잠금.잡기(f, { 다시: 1 });
      assert.ok(r);
      r.풀기();
    } else {
      assert.throws(() => 잠금.잡기(f, { 다시: 2 }), (e) => ['EPERM', 'EACCES'].includes(e.code), '잠깐 다시 해 본 뒤 오류로 끝난다');
    }
  } finally { fs.chmodSync(f, 0o644); }
  // flock이 없는 PATH — 리눅스는 잠금 없이 돌지 않고 던진다, Windows는 flock을 쓰지 않는다
  const 환경 = process.platform === 'linux' ? { PATH: path.join(d, '없는폴더') } : {};
  assert.deepEqual(남이잡기(f, { env: 환경 }), process.platform === 'linux' ? { 오류: 'NO_FLOCK' } : { 잡음: true, 물려받음: false });
});

test('게시 성과 잠금: 잡는 사이 잠금 파일이 바뀌면 닫고 다시 잡는다(리눅스는 지우고 다시 만들 수 있다 · Windows는 쥔 파일을 지울 수 없다)', (t) => {
  const d = tmp(t);
  const f = 자리(d);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, '');
  let 부름 = 0;
  let 지움오류 = null;
  const r = 잠금.잡기(f, { 다시: 3, 시험: { 잡은뒤: () => {
    부름 += 1;
    if (부름 > 1) return;
    try { fs.rmSync(f); fs.writeFileSync(f, ''); } catch (e) { 지움오류 = e; }
  } } });
  assert.ok(r);
  try {
    const 손 = fs.fstatSync(r.fd, { bigint: true });
    const 길 = fs.statSync(f, { bigint: true });
    assert.equal(손.ino, 길.ino, '쥔 손잡이가 지금 경로의 파일이다');
    assert.equal(손.dev, 길.dev);
    if (process.platform === 'win32') {
      assert.ok(['EPERM', 'EBUSY'].includes(지움오류?.code), String(지움오류));
      assert.equal(부름, 1);
    } else {
      assert.equal(지움오류, null);
      assert.equal(부름, 2, '바뀐 것을 보고 새 파일을 한 번 더 잡았다');
    }
    assert.deepEqual(남이잡기(f), { 잡음: false, 물려받음: false });
  } finally { r.풀기(); }
});

test('게시 성과 잠금: 잡는 동안(경로를 다시 열기 직전 · 다시 연 손잡이를 본 뒤 · 마지막 확인 직전) 파일이 바뀌고 남이 새 파일을 잡아도 둘이 함께 쥐지 않는다(r4 · r5 GPT)', (t) => {
  // 그 자리에 한 번 끼어들어 파일을 지우고 새로 만든 뒤 같은 프로세스의 다른 잡기가 새 파일을 쥐게 한다
  const 시점들 = [
    {
      이름: '경로를 다시 열기 직전',
      함수: 'openSync',
      끼우기: (원래, f, 바꾸기) => function 가로채기(p, ...rest) {
        if (p === f && (rest[0] === 'r' || rest[0] === fs.constants.O_RDONLY)) 바꾸기();
        return 원래.call(this, p, ...rest);
      },
    },
    // 리눅스만: 다시 연 손잡이가 같은 파일임을 본 바로 뒤 · 그 손잡이의 flock 전(Windows는 다시 열기가 EBUSY라 이 자리가 없다)
    ...(process.platform === 'linux' ? [{
      이름: '다시 연 손잡이가 같은 파일임을 본 뒤 flock 전',
      함수: 'fstatSync',
      끼우기: (원래, f, 바꾸기) => {
        let 셈 = 0;
        return function 가로채기(fd, ...rest) {
          const r = 원래.call(this, fd, ...rest);
          셈 += 1;
          if (셈 === 2) 바꾸기();
          return r;
        };
      },
    }] : []),
    {
      이름: '걸렸나를 본 뒤 마지막 확인 직전',
      함수: 'statSync',
      끼우기: (원래, f, 바꾸기) => function 가로채기(p, ...rest) {
        if (p === f) 바꾸기();
        return 원래.call(this, p, ...rest);
      },
    },
  ];
  for (const 시점 of 시점들) {
    const f = 자리(tmp(t));
    const 원래 = fs[시점.함수];
    let 끼어듦 = 0;
    let 바꿈오류 = null;
    let 남 = null;
    const 바꾸기 = () => {
      if (끼어듦 > 0) return;
      끼어듦 += 1;
      try { fs.rmSync(f); fs.writeFileSync(f, ''); } catch (e) { 바꿈오류 = e; }
      남 = 잠금.잡기(f, { 다시: 1 });
    };
    fs[시점.함수] = 시점.끼우기(원래, f, 바꾸기);
    let 나 = null;
    try { 나 = 잠금.잡기(f, { 다시: 2 }); } finally { fs[시점.함수] = 원래; }
    try {
      assert.equal(끼어듦, 1, `${시점.이름}: 잡는 동안 그 자리를 지난다`);
      assert.equal(Number(Boolean(나)) + Number(Boolean(남)), 1, `${시점.이름}: 둘이 함께 쥐지 않는다`);
      if (process.platform === 'win32') {
        assert.ok(['EPERM', 'EBUSY'].includes(바꿈오류?.code), `${시점.이름}: 쥔 파일은 지울 수 없다: ${바꿈오류}`);
        assert.ok(나 && !남, 시점.이름);
      } else {
        assert.equal(바꿈오류, null, 시점.이름);
        assert.ok(남 && !나, `${시점.이름}: 새 파일을 잡은 쪽만 쥐고, 옛 파일을 잡았던 쪽은 바뀐 것을 보고 물러난다`);
        const 손 = fs.fstatSync(남.fd, { bigint: true });
        const 길 = fs.statSync(f, { bigint: true });
        assert.equal(손.ino, 길.ino, 시점.이름);
      }
    } finally { 나?.풀기(); 남?.풀기(); }
  }
});

test('게시 성과 잠금 물려주기: 손잡이를 받은 자식만 이어 쓰고, 부모가 먼저 닫아도 자식이 사는 동안 남은 못 잡고, 자식이 끝나면 풀린다 · 자식이 남긴 손자는 잠금을 쥐지 않는다', async (t) => {
  const d = tmp(t);
  const f = 자리(d);
  const 부모 = 잠금.잡기(f, { 누가: '받기' });
  assert.ok(부모);
  const 설정 = 잠금.물려줄설정(부모, { ...process.env, SYNK_POST_PERF_LOCK: 'x' });
  assert.equal(설정.env.SYNK_POST_PERF_LOCK, '3');
  assert.deepEqual(설정.stdio, ['pipe', 'pipe', 'pipe', 부모.fd]);
  const 자식 = 띄우기(t, `const { spawn } = require('child_process');
const l = require(${JSON.stringify(MOD)});
const 물려받음 = process.env.SYNK_POST_PERF_LOCK || null;
delete process.env.SYNK_POST_PERF_LOCK;
const r = l.잡기(${JSON.stringify(f)}, { 물려받음, 다시: 1 });
const 손자 = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore', detached: true, windowsHide: true });
손자.unref();
process.stdout.write('ready ' + JSON.stringify({ 잡음: Boolean(r), 물려받음: Boolean(r && r.물려받음), 손자: 손자.pid }) + '\\n');
process.stdin.on('data', () => process.exit(0));`, { env: 설정.env, stdio: 설정.stdio });
  // 본문이 깨져도 자식을 끄고 부모 손잡이를 닫은 뒤에 나간다. 둘 중 하나라도 잠금 파일을 쥐고 있으면 먼저 건 폴더 지우기(tmp)가
  // 윈도우에서 던져 뒤에 건 자식 끄기와 손자 끄기가 빠지고, stdin을 기다리는 자식이 시험 파일을 붙든다(tests/lib/자식끄기.js).
  try {
    const m = await 자식.기다림(/ready (\{.*\})\n/);
    const 받음 = JSON.parse(m[1]);
    t.after(() => { try { process.kill(받음.손자, 'SIGKILL'); } catch { /* 이미 끝남 */ } });
    assert.deepEqual([받음.잡음, 받음.물려받음], [true, true], '자식은 넘겨받은 잠금을 이어 쓴다');
    부모.풀기();
    assert.deepEqual(남이잡기(f), { 잡음: false, 물려받음: false }, '부모가 닫아도 자식이 사는 동안은 넘겨받은 손잡이가 지킨다');
    assert.equal(잠금.잡기(f, { 다시: 1 }), null);
    자식.child.stdin.end('끝\n');
    assert.equal((await 자식.끝).code, 0);
    assert.equal(살았나(받음.손자), true, '손자는 아직 살아 있다');
    assert.deepEqual(남이잡기(f), { 잡음: true, 물려받음: false }, '자식이 끝나면 풀린다 — 손자는 잠금을 쥐지 않는다');
  } finally {
    await 자식끄기(자식.child);
    부모.풀기();
  }
});

test('게시 성과 잠금 물려주기: 환경 변수만 있고 fd 3이 없거나 다른 파일이면 · 손잡이만 오고 환경 변수가 없으면 이어 쓰지 않는다(75)', (t) => {
  const d = tmp(t);
  const f = 자리(d);
  const 부모 = 잠금.잡기(f, { 누가: '받기' });
  assert.ok(부모);
  try {
    assert.deepEqual(남이잡기(f, { env: { SYNK_POST_PERF_LOCK: '3' } }), { 잡음: false, 물려받음: false }, 'fd 3이 없다');
    const 딴 = path.join(d, '딴파일');
    fs.writeFileSync(딴, '');
    const 딴fd = fs.openSync(딴, 'r');
    try {
      assert.deepEqual(남이잡기(f, { env: { SYNK_POST_PERF_LOCK: '3' }, stdio: ['pipe', 'pipe', 'pipe', 딴fd] }), { 잡음: false, 물려받음: false }, 'fd 3이 다른 파일이다');
    } finally { fs.closeSync(딴fd); }
    assert.deepEqual(남이잡기(f, { stdio: ['pipe', 'pipe', 'pipe', 부모.fd] }), { 잡음: false, 물려받음: false }, '환경 변수 없이 손잡이만 왔다');
    assert.deepEqual(남이잡기(f, { env: { SYNK_POST_PERF_LOCK: `${process.pid}:1797071143445:받기` }, stdio: ['pipe', 'pipe', 'pipe', 부모.fd] }), { 잡음: false, 물려받음: false }, '옛 판의 잠금 글은 물려받음이 아니다');
    const 설정 = 잠금.물려줄설정(부모);
    assert.deepEqual(남이잡기(f, { env: 설정.env, stdio: 설정.stdio }), { 잡음: true, 물려받음: true }, '제대로 넘기면 이어 쓴다');
    assert.equal(잠금.잡기(f, { 다시: 1 }), null, '자식이 끝나도 부모의 잠금은 그대로');
  } finally { 부모.풀기(); }
  const 뒤 = 잠금.잡기(f, { 다시: 1 });
  assert.ok(뒤);
  뒤.풀기();
});

test('게시성과.js --요약 --실행: 남이 잠금을 쥐면 건너뛰고 종료 75(요약을 쓰지 않는다) · 옛 잠금 글이 남은 파일은 그대로 두고 돈다 · 받기가 손잡이를 넘기면 그 잠금으로 만들고 잠금은 받기에게 남긴다', (t) => {
  const d = tmp(t);
  fs.mkdirSync(path.join(d, 'docs', '_ops'), { recursive: true });
  fs.mkdirSync(path.join(d, 'docs', '마케팅'), { recursive: true });
  fs.writeFileSync(path.join(d, 'docs', '_ops', '게시성과.jsonl'), '');
  const f = 자리(d);
  const 요약 = path.join(d, 'docs', '마케팅', '게시성과.md');
  const 돌리기 = () => spawnSync(process.execPath, [path.join(REPO, 'tools', '게시성과.js'), '--요약', '--실행', '--안따라감', '--저장소', d],
    { cwd: d, encoding: 'utf8', windowsHide: true, timeout: 120000, env: { ...process.env, SYNK_POST_PERF_NO_PUSH: '1', SYNK_POST_PERF_LOCK: '' } });
  const 남 = 잠금.잡기(f, { 누가: '판정' });
  assert.ok(남);
  try {
    const 막힘 = 돌리기();
    assert.equal(막힘.status, 75, 막힘.stderr + 막힘.stdout);
    assert.match(막힘.stderr, /다른 판정 실행이 돌고 있다\(잠금\)/);
    assert.equal(fs.existsSync(요약), false, '건너뛴 회차는 요약을 쓰지 않는다');
  } finally { 남.풀기(); }
  // 끊긴 옛 판이 남긴 잠금 글 — 그대로 두고 돈다
  fs.writeFileSync(f, '33312:1797071143445');
  const r = 돌리기();
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(fs.existsSync(요약));
  assert.equal(fs.readFileSync(f, 'utf8'), '33312:1797071143445', '잠금 파일은 쓰지도 지우지도 않는다');
  // 서버자동화 받기: 쥔 잠금의 손잡이를 넘기면 자식이 그 잠금으로 요약을 만들고, 넘기지 않으면 자식은 받기의 잠금에 막힌다(75 → LOCKED, GPT GA6)
  const 받기 = require('../tools/서버자동화/받기.cjs');
  fs.rmSync(요약, { force: true });
  const 앞푸시 = process.env.SYNK_POST_PERF_NO_PUSH;
  process.env.SYNK_POST_PERF_NO_PUSH = '1';
  t.after(() => { if (앞푸시 === undefined) delete process.env.SYNK_POST_PERF_NO_PUSH; else process.env.SYNK_POST_PERF_NO_PUSH = 앞푸시; });
  const 받기잠금 = 받기.게시잠금잡기(f);
  assert.ok(받기잠금);
  assert.match(받기잠금.token, new RegExp(`^${process.pid}:\\d+:받기$`));
  try {
    assert.deepEqual(받기.게시성과요약(d), { ok: false, error: 'LOCKED' }, '손잡이를 넘기지 않으면 자식은 받기의 잠금에 막힌다');
    assert.equal(fs.existsSync(요약), false);
    assert.deepEqual(받기.게시성과요약(d, { 잠금: 받기잠금 }), { ok: true });
    assert.ok(fs.existsSync(요약), '물려받은 잠금으로 요약을 만든다');
    assert.equal(잠금.잡기(f, { 다시: 1 }), null, '자식이 끝난 뒤에도 잠금은 받기가 쥐고 있다');
  } finally { 받기잠금.풀기(); }
  const 뒤 = 잠금.잡기(f, { 다시: 1 });
  assert.ok(뒤, '받기가 풀면 다시 잡힌다');
  뒤.풀기();
  // 받기의 게시잠금(풀기만 돌려줌)도 같은 잠금이다
  const 풀기 = 받기.게시잠금(f);
  assert.equal(typeof 풀기, 'function');
  assert.equal(잠금.잡기(f, { 다시: 1 }), null);
  풀기();
  assert.deepEqual(남이잡기(f), { 잡음: true, 물려받음: false });
});
