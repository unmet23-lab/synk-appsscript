'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { performance } = require('node:perf_hooks');

const 원격 = require('../tools/원격오푸스워커.js');
const 엔진 = require('../tools/lib/원격고속엔진.cjs');
const 설치기 = require('../tools/remote-ops-go/install.cjs');
const { 방, git, 쓰기, 읽기, 저장소, 항목, 해시 } = require('./lib/원격오푸스워커_무대.js');

function withEnv(vars, fn) {
  const prev = {};
  for (const k of Object.keys(vars)) {
    prev[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  const restore = () => {
    for (const k of Object.keys(prev)) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  };
  try {
    const out = fn();
    if (out && typeof out.then === 'function') return out.finally(restore);
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

/**
 * 실제 synk-remote-ops 바이너리가 필요한 시험의 공통 가드(CA3 · GA6).
 * CI(wide-tests 루트 묶음)처럼 SYNK_REMOTE_OPS_GO_DIR이 지정된 환경에서는 바이너리 가용성을 단언해
 * 조용히 건너뛰지 않도록 막고, 그 외 미설치 환경에서는 해당 하위 시험만 안전하게 건너뛴다.
 */
function requireGoBinary(t) {
  if (process.env.SYNK_REMOTE_OPS_GO_DIR) {
    assert.equal(엔진.isAvailable(), true, 'SYNK_REMOTE_OPS_GO_DIR 환경에서는 synk-remote-ops 바이너리가 반드시 가용해야 한다');
    return true;
  }
  if (!엔진.isAvailable()) {
    t.skip('synk-remote-ops 바이너리 미설치');
    return false;
  }
  return true;
}

function makeFakeSshHelper(dir) {
  const script = path.join(dir, 'fake-ssh-worker.cjs');
  fs.writeFileSync(script, `'use strict';
const fs = require('node:fs');
const mode = process.argv[2];
const input = fs.readFileSync(0);
if (mode === 'echo') {
  const cmd = process.argv[process.argv.length - 1];
  process.stdout.write(JSON.stringify({ cmd, inputUtf8: input.toString('utf8'), inputHex: input.toString('hex') }));
  process.stderr.write('warn:ok');
  process.exit(0);
}
if (mode === 'exit7') {
  process.stdout.write('partial');
  process.stderr.write('remote fail');
  process.exit(7);
}
if (mode === 'exit255') {
  process.stderr.write('ssh disconnect');
  process.exit(255);
}
if (mode === 'slow') {
  setTimeout(() => { process.stdout.write('late'); process.exit(0); }, 5000);
}
if (mode === 'flood') {
  process.stdout.write('A'.repeat(64 * 1024));
  process.stderr.write('B'.repeat(64 * 1024));
  process.exit(0);
}
if (mode === 'over') {
  process.stdout.write('X'.repeat(32 * 1024));
  process.exit(0);
}
if (mode === 'probe') {
  const delayMs = Number(process.argv[3] || 0);
  const reply = process.argv[4] || '@@CLEAR';
  const code = Number(process.argv[5] || 0);
  setTimeout(() => {
    process.stdout.write(reply + '\\n');
    if (code !== 0) process.stderr.write('err-' + code);
    process.exit(code);
  }, delayMs);
}
if (mode === 'recover') {
  // 마지막 인자인 원격 명령 안의 slot-N을 보고 슬롯별 응답(clearSlots CSV)을 돌려준다.
  const clearSlots = new Set(String(process.argv[3] || '').split(',').filter(Boolean));
  const remoteCmd = String(process.argv[process.argv.length - 1] || '');
  const m = /slot-(\\d+)/.exec(remoteCmd);
  const slot = m ? m[1] : '0';
  process.stdout.write((clearSlots.has(slot) ? '@@CLEAR' : '@@STALE') + '\\n');
  process.exit(0);
}
`);
  const keyFile = path.join(dir, 'synk_worker');
  const knownHostsFile = path.join(dir, 'known_hosts_synk_worker');
  fs.writeFileSync(keyFile, 'dummy-worker-key\n');
  fs.writeFileSync(knownHostsFile, 'synk-worker ssh-ed25519 AAAA\n');
  return { script, keyFile, knownHostsFile };
}

function dirtyRows(dbPath, key) {
  const db = new DatabaseSync(dbPath);
  try {
    return db.prepare('SELECT account_key, last_job_id, last_slot, marked_at FROM account_dirty WHERE account_key = ? ORDER BY last_slot, marked_at').all(key);
  } finally {
    db.close();
  }
}

test('Go 엔진 배선 확인: 내보내기 · 기본 임계값 · CI(SYNK_REMOTE_OPS_GO_DIR) 바이너리 가용성', async t => {
  assert.equal(typeof 원격.지금상태들일괄, 'function');
  assert.equal(typeof 원격.SSH인자분석, 'function');
  assert.equal(typeof 원격.병렬슬롯프로브, 'function');
  assert.equal(typeof 원격.기본ssh, 'function');
  assert.equal(typeof 원격.비정상정리기다리기실행, 'function');
  assert.ok(원격.기본Go해시최소파일수 >= 100);
  assert.ok(원격.기본Go해시최소바이트 >= 16 * 1024 * 1024);
  await t.test('설치된 synk-remote-ops 바이너리 가용성', st => {
    if (!requireGoBinary(st)) return;
    assert.equal(엔진.isAvailable(), true);
  });
});

test('지금상태들일괄: Go 활성 vs SYNK_REMOTE_OPS_GO=0 100% 패리티(한글 · 폴더 · 부모파일 · 없음 · 중복 · 대소문자)', t => {
  if (!requireGoBinary(t)) return;
  const d = 방(t, 'batch-parity');
  쓰기(d, 'a.txt', 'alpha\n');
  쓰기(d, '한글/공백 파일.txt', '한글 본문\n');
  쓰기(d, 'nested/deep/data.json', '{"ok":true}\n');
  쓰기(d, 'Name.txt', 'case-test\n');
  쓰기(d, 'blocker', 'i am a file\n');
  fs.mkdirSync(path.join(d, 'dir-as-leaf'), { recursive: true });
  쓰기(d, 'dir-as-leaf/inner.txt', 'should not expand\n');

  const paths = [
    'a.txt',
    '한글/공백 파일.txt',
    'nested/deep/data.json',
    'Name.txt',
    'name.txt',
    'missing.txt',
    'no-parent/sub/file.txt',
    'blocker/child.txt',
    'dir-as-leaf',
    'a.txt', // 중복 경로
    '../outside.txt', // 경로 탈출 형태(Node 지금상태로 처리)
  ];

  const capturedReqs = [];
  const 추적엔진 = {
    batchHash(req, opts) {
      const res = 엔진.batchHash(req, opts);
      capturedReqs.push({ req, res });
      return res;
    },
  };

  const goMap = 원격.지금상태들일괄(d, paths, { env: { ...process.env, SYNK_REMOTE_OPS_GO: '1' }, 엔진: 추적엔진, 강제Go: true });
  assert.equal(capturedReqs.length, 1, 'Go 활성 시 batchHash를 1회 호출해야 한다');
  assert.equal(capturedReqs[0].res?.ok, true, 'Go batchHash 응답이 ok여야 한다');
  assert.ok(!capturedReqs[0].req.paths.includes('dir-as-leaf'), '폴더가 Go batchHash로 넘어갔다');
  assert.ok(!capturedReqs[0].req.paths.includes('blocker/child.txt'), '부모 파일 경로가 Go batchHash로 넘어갔다');
  assert.ok(!capturedReqs[0].req.paths.includes('missing.txt'), '없는 파일이 Go batchHash로 넘어갔다');
  assert.ok(!capturedReqs[0].req.paths.includes('../outside.txt'), '경로 탈출이 Go batchHash로 넘어갔다');

  const nodeMap = 원격.지금상태들일괄(d, paths, { env: { ...process.env, SYNK_REMOTE_OPS_GO: '0' }, 엔진: 추적엔진, 강제Go: true });
  assert.equal(capturedReqs.length, 1, 'SYNK_REMOTE_OPS_GO=0이면 batchHash를 호출하지 않는다');

  assert.deepEqual([...goMap.entries()], [...nodeMap.entries()], 'Go와 Node 결과가 100% 일치해야 한다');
  assert.equal(goMap.get('a.txt'), 해시(Buffer.from('alpha\n')));
  assert.equal(goMap.get('한글/공백 파일.txt'), 해시(Buffer.from('한글 본문\n')));
  assert.equal(goMap.get('missing.txt'), '없음');
  assert.equal(goMap.get('no-parent/sub/file.txt'), '없음');
  assert.equal(goMap.get('blocker/child.txt'), '다름:부모');
  assert.equal(goMap.get('dir-as-leaf'), '다름:폴더');
  if (process.platform === 'win32') {
    assert.equal(goMap.get('name.txt'), 해시(Buffer.from('case-test\n')));
  } else {
    assert.equal(goMap.get('name.txt'), '없음');
  }
});

test('GB3 · 지금상태들일괄: 검사 도중 파일이 삭제돼도 ENOENT 예외를 던지지 않고 없음으로 안전 처리한다(Go 비활성 · 임계 미달 · Go 응답 누락)', t => {
  // 1) Go 비활성(1패스 Node): lstat 직후 readFileSync 직전에 첫 파일이 삭제돼도 ENOENT 예외 없이 '없음'
  const d1 = 방(t, 'gb3-node-1pass');
  쓰기(d1, 'a.txt', 'alpha\n');
  쓰기(d1, 'b.txt', 'beta\n');
  const targetA = path.join(d1, 'a.txt');
  const origLstat = fs.lstatSync;
  let removed = false;
  fs.lstatSync = function (p, ...rest) {
    const st = origLstat.call(this, p, ...rest);
    if (!removed && p === targetA) {
      removed = true;
      fs.rmSync(targetA);
    }
    return st;
  };
  let m1;
  try {
    m1 = 원격.지금상태들일괄(d1, ['a.txt', 'b.txt'], { env: { ...process.env, SYNK_REMOTE_OPS_GO: '0' } });
  } finally {
    fs.lstatSync = origLstat;
  }
  assert.equal(removed, true);
  assert.equal(m1.get('a.txt'), '없음', 'lstat 직후 삭제된 파일은 ENOENT 예외 대신 없음이어야 한다');
  assert.equal(m1.get('b.txt'), 해시(Buffer.from('beta\n')));

  // 2) Go 활성 + 파일 수 10개(>=8이라 사전 스캔 진입하지만 <400개 · <48MiB라 Node 폴백): 5번째 파일 lstat 중 첫 파일이 삭제돼도 ENOENT 예외 없이 '없음'
  const d2 = 방(t, 'gb3-threshold-miss');
  const ten = [];
  for (let i = 0; i < 10; i++) {
    쓰기(d2, `f${i}.txt`, `content-${i}\n`);
    ten.push(`f${i}.txt`);
  }
  const f0 = path.join(d2, 'f0.txt');
  const f4 = path.join(d2, 'f4.txt');
  let removed2 = false;
  fs.lstatSync = function (p, ...rest) {
    const st = origLstat.call(this, p, ...rest);
    if (!removed2 && p === f4) {
      removed2 = true;
      fs.rmSync(f0);
    }
    return st;
  };
  let m2;
  try {
    m2 = 원격.지금상태들일괄(d2, ten, {
      env: { ...process.env, SYNK_REMOTE_OPS_GO: '1' },
      엔진: { batchHash: () => { throw new Error('임계 미달에서 Go가 불리면 안 된다'); } },
    });
  } finally {
    fs.lstatSync = origLstat;
  }
  assert.equal(removed2, true);
  assert.equal(m2.get('f0.txt'), '없음');
  assert.equal(m2.get('f4.txt'), 해시(Buffer.from('content-4\n')));

  // 3) Go 응답에서 사라진 파일(exists: false)이 돌아올 때도 실제 지금상태 재판정을 거쳐 '없음'으로 매핑
  const d3 = 방(t, 'gb3-go-missing');
  쓰기(d3, 'a.txt', 'alpha\n');
  쓰기(d3, 'b.txt', 'beta\n');
  const m3 = 원격.지금상태들일괄(d3, ['a.txt', 'b.txt'], {
    env: { ...process.env, SYNK_REMOTE_OPS_GO: '1' },
    엔진: {
      batchHash: () => {
        fs.rmSync(path.join(d3, 'a.txt'));
        return {
          ok: true,
          files: [
            { path: 'a.txt', exists: false, size: 0, sha256: '' },
            { path: 'b.txt', exists: true, size: 5, sha256: 해시(Buffer.from('beta\n')) },
          ],
        };
      },
    },
    강제Go: true,
  });
  assert.equal(m3.get('a.txt'), '없음');
  assert.equal(m3.get('b.txt'), 해시(Buffer.from('beta\n')));

  // 4) Go 호출이 실패(null)해 Node 폴백할 때도 그 사이 삭제된 파일이 ENOENT를 던지지 않고 '없음'으로 처리되며 충돌찾기도 안전하게 충돌을 보고한다
  const repo = 저장소(t);
  const 머리 = git(repo, 'rev-parse', 'HEAD');
  const 스냅샷 = 원격.로컬스냅샷(repo);
  const items = 원격.묶음검사({ files: [항목('a.txt', 'new-a\n', { status: 'M' }), 항목('한글/b.txt', 'new-b\n', { status: 'M' })] });
  const rConflict = withEnv({ SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_HASH_MIN_FILES: '1' }, () =>
    원격.충돌찾기(repo, 머리, 스냅샷, items, null, {
      고속엔진: {
        batchHash() {
          fs.rmSync(path.join(repo, 'a.txt'));
          return null; // Go 실패 → Node 지금상태 폴백
        },
      },
    }),
  );
  assert.equal(rConflict.지금.get('a.txt'), '없음');
  assert.ok(rConflict.충돌.some(c => c.path === 'a.txt' && /지워졌다/.test(c.까닭)));
});

test('GA3 · CA3 · GA8 · 지금상태들일괄: 스캔 중 부모 폴더가 파일로 바뀌어도 ENOTDIR 예외 없이 다름:부모 분류 + 임계 미달 중복 lstat 회피', t => {
  const origLstat = fs.lstatSync;

  // 1) GA3: 8개 경로 검사 도중 공통 부모 폴더(sub)가 일반 파일로 바뀌어도 ENOTDIR 예외 없이 Node 지금상태와 동일하게 '다름:부모'
  const d1 = 방(t, 'ga3-parent-to-file');
  const paths8 = [];
  for (let i = 0; i < 8; i++) {
    쓰기(d1, `sub/f${i}.txt`, `body-${i}\n`);
    paths8.push(`sub/f${i}.txt`);
  }
  const triggerPath = path.join(d1, 'sub', 'f3.txt');
  let flipped = false;
  fs.lstatSync = function (p, ...rest) {
    if (!flipped && p === triggerPath) {
      flipped = true;
      fs.rmSync(path.join(d1, 'sub'), { recursive: true, force: true });
      fs.writeFileSync(path.join(d1, 'sub'), 'now-a-file\n');
    }
    return origLstat.call(this, p, ...rest);
  };
  let m1;
  try {
    m1 = 원격.지금상태들일괄(d1, paths8, {
      env: { ...process.env, SYNK_REMOTE_OPS_GO: '1' },
      엔진: { batchHash: () => null },
    });
  } finally {
    fs.lstatSync = origLstat;
  }
  assert.equal(flipped, true);
  const nodeRef = 원격.지금상태들일괄(d1, paths8, { env: { ...process.env, SYNK_REMOTE_OPS_GO: '0' } });
  for (const rel of paths8) {
    assert.equal(m1.get(rel), '다름:부모', `${rel}: 부모 폴더가 파일로 바뀌면 다름:부모여야 한다`);
    assert.equal(m1.get(rel), nodeRef.get(rel), `${rel}: Node 1패스 지금상태와 동일해야 한다`);
  }

  // 2) GA3 · CA3: Go batchHash 도중 부모 폴더가 파일로 바뀌어 exists: false를 돌려줘도 부모캐시를 믿지 않고 '다름:부모'로 재판정한다
  const d2 = 방(t, 'ga3-go-exists-false');
  쓰기(d2, 'pkg/a.txt', 'aaa\n');
  쓰기(d2, 'keep.txt', 'kkk\n');
  const m2 = 원격.지금상태들일괄(d2, ['pkg/a.txt', 'keep.txt'], {
    env: { ...process.env, SYNK_REMOTE_OPS_GO: '1' },
    강제Go: true,
    엔진: {
      batchHash() {
        fs.rmSync(path.join(d2, 'pkg'), { recursive: true, force: true });
        fs.writeFileSync(path.join(d2, 'pkg'), 'file-now\n');
        return {
          ok: true,
          files: [
            { path: 'pkg/a.txt', exists: false, size: 0, sha256: '' },
            { path: 'keep.txt', exists: true, size: 4, sha256: 해시(Buffer.from('kkk\n')) },
          ],
        };
      },
    },
  });
  assert.equal(m2.get('pkg/a.txt'), '다름:부모', 'Go exists: false 시 부모가 파일로 바뀌었으면 없음이 아니라 다름:부모여야 한다');
  assert.equal(m2.get('keep.txt'), 해시(Buffer.from('kkk\n')));

  // 3) r2 GA1: 후보 스캔(>=8) 뒤 임계 미달로 Go를 부르지 않을 때 읽기 직전 심볼릭 링크 치환을 지금상태로 잡아낸다
  const d3 = 방(t, 'r2-ga1-fallback-symlink-recheck');
  const mixed = [];
  for (let i = 0; i < 8; i++) {
    쓰기(d3, `ok${i}.txt`, `ok-${i}\n`);
    mixed.push(`ok${i}.txt`);
  }
  const target0 = path.join(d3, 'ok0.txt');
  const trigger7 = path.join(d3, 'ok7.txt');
  const shadow = path.join(d3, '_shadow_ok0.txt');
  fs.writeFileSync(shadow, 'ok-0\n');
  let goCalls = 0;
  let swappedToLink = false;
  let canSymlink = true;
  fs.lstatSync = function (p, ...rest) {
    const st = origLstat.call(this, p, ...rest);
    if (!swappedToLink && p === trigger7) {
      swappedToLink = true;
      try {
        fs.rmSync(target0);
        fs.symlinkSync(shadow, target0);
      } catch {
        canSymlink = false;
        fs.writeFileSync(target0, 'ok-0\n');
      }
    }
    return st;
  };
  let m3;
  try {
    m3 = 원격.지금상태들일괄(d3, mixed, {
      env: { ...process.env, SYNK_REMOTE_OPS_GO: '1' },
      최소파일수: 400,
      엔진: { batchHash: () => { goCalls += 1; return null; } },
    });
  } finally {
    fs.lstatSync = origLstat;
  }
  assert.equal(goCalls, 0);
  if (canSymlink) {
    assert.equal(m3.get('ok0.txt'), '다름:링크', '임계 미달 폴백 읽기 직전에 심볼릭 링크로 바뀐 파일은 해시 대신 다름:링크여야 한다');
  }
  for (let i = 1; i < 8; i++) {
    assert.equal(m3.get(`ok${i}.txt`), 해시(Buffer.from(`ok-${i}\n`)));
  }
});

test('지금상태들일괄: 심볼릭 링크(내부 · 외부 · 부모)는 Go 활성 시에도 지금상태와 동일하게 차단한다', t => {
  const d = 방(t, 'batch-symlink');
  const 밖 = 방(t, 'batch-outside');
  쓰기(d, 'real.txt', 'inside\n');
  쓰기(d, 'sub/inside.txt', 'inside-dir\n');
  쓰기(밖, 'secret.txt', 'OUTSIDE-SECRET\n');

  let 파일링크됨 = false;
  let 폴더링크됨 = false;
  try {
    fs.symlinkSync(path.join(d, 'real.txt'), path.join(d, 'in-root-link.txt'), 'file');
    fs.symlinkSync(path.join(밖, 'secret.txt'), path.join(d, 'out-link.txt'), 'file');
    파일링크됨 = true;
  } catch { /* Windows 권한 제한 */ }
  try {
    fs.symlinkSync(path.join(d, 'sub'), path.join(d, 'dir-link'), process.platform === 'win32' ? 'junction' : 'dir');
    폴더링크됨 = true;
  } catch { /* 권한 제한 */ }

  if (!파일링크됨 && !폴더링크됨) {
    t.skip('이 환경에서는 심볼릭 링크/정션을 만들 수 없다');
    return;
  }

  const paths = ['real.txt'];
  if (파일링크됨) paths.push('in-root-link.txt', 'out-link.txt');
  if (폴더링크됨) paths.push('dir-link/inside.txt');

  const 받은경로 = [];
  const 모의엔진 = {
    batchHash(req, opts) {
      받은경로.push(...req.paths);
      if (엔진.isAvailable()) return 엔진.batchHash(req, opts);
      return {
        ok: true,
        files: req.paths.map(p => {
          const b = fs.readFileSync(path.join(req.root, ...p.split('/')));
          return { path: p, exists: true, size: b.length, sha256: 해시(b) };
        }),
      };
    },
  };

  const goMap = 원격.지금상태들일괄(d, paths, { env: { ...process.env, SYNK_REMOTE_OPS_GO: '1' }, 엔진: 모의엔진, 강제Go: true });
  const nodeMap = 원격.지금상태들일괄(d, paths, { env: { ...process.env, SYNK_REMOTE_OPS_GO: '0' }, 엔진: 모의엔진, 강제Go: true });
  assert.deepEqual([...goMap.entries()], [...nodeMap.entries()]);
  assert.deepEqual(받은경로, ['real.txt'], '저장소 내부를 가리키는 링크라도 Go batchHash로 넘기면 안 된다');
  if (파일링크됨) {
    assert.equal(goMap.get('in-root-link.txt'), '다름:링크');
    assert.equal(goMap.get('out-link.txt'), '다름:링크');
  }
  if (폴더링크됨) {
    assert.equal(goMap.get('dir-link/inside.txt'), '다름:부모');
  }
});

test('지금상태들일괄: Go 오류 · null · 변조 · 부분 손상 · fs.readFileSync 모의 치환 시 예외 없이 Node 폴백한다', t => {
  const d = 방(t, 'batch-fallback');
  쓰기(d, 'a.txt', 'AAA\n');
  쓰기(d, 'b.txt', 'BBB\n');
  쓰기(d, 'c.txt', 'CCC\n');
  const paths = ['a.txt', 'b.txt', 'c.txt'];
  const 기대 = new Map([
    ['a.txt', 해시(Buffer.from('AAA\n'))],
    ['b.txt', 해시(Buffer.from('BBB\n'))],
    ['c.txt', 해시(Buffer.from('CCC\n'))],
  ]);

  assert.deepEqual([...원격.지금상태들일괄(d, paths, { 엔진: null, 강제Go: true })], [...기대]);
  assert.deepEqual([...원격.지금상태들일괄(d, paths, { 엔진: { batchHash: () => null }, 강제Go: true })], [...기대]);
  assert.deepEqual([...원격.지금상태들일괄(d, paths, { 엔진: { batchHash: () => { throw new Error('boom'); } }, 강제Go: true })], [...기대]);
  assert.deepEqual([...원격.지금상태들일괄(d, paths, { 엔진: { batchHash: () => ({ ok: false, files: [] }) }, 강제Go: true })], [...기대]);

  // 부분 손상 응답(잘못된 해시 · error 항목) → 해당 항목만 지금상태로 안전 폴백
  const 부분손상 = {
    batchHash: () => ({
      ok: true,
      files: [
        { path: 'a.txt', exists: true, size: 4, sha256: 기대.get('a.txt') },
        { path: 'b.txt', exists: true, size: 4, sha256: 'not-a-valid-hex' },
        { path: 'c.txt', exists: false, size: 0, sha256: '', error: 'READ_FAILED' },
      ],
    }),
  };
  assert.deepEqual([...원격.지금상태들일괄(d, paths, { 엔진: 부분손상, 강제Go: true })], [...기대]);

  // 실제 엔진.batchHash를 감싸 호출 횟수 · 넘긴 opts · 실제 반환값을 기록하는 얇은 스파이(GA5)
  const 감시엔진만들기 = () => {
    const 기록 = [];
    return {
      기록,
      batchHash(req, opts) {
        const out = 엔진.batchHash(req, opts);
        기록.push({ opts, out });
        return out;
      },
    };
  };

  // 미설치 디렉터리 → verifiedBinary() null → 실제 batchHash도 null → 자동 폴백
  const 빈설치방 = 방(t, 'empty-go-dir');
  const 빈환경 = { ...process.env, SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_DIR: 빈설치방 };
  assert.equal(엔진.verifiedBinary({ env: 빈환경 }), null);
  {
    const 감시엔진 = 감시엔진만들기();
    assert.deepEqual([...원격.지금상태들일괄(d, paths, { 엔진: 감시엔진, env: 빈환경, 강제Go: true })], [...기대]);
    assert.equal(감시엔진.기록.length, 1, '빈 설치방에서도 Go 경로를 한 번 시도해야 한다');
    assert.equal(감시엔진.기록[0].opts?.env?.SYNK_REMOTE_OPS_GO_DIR, 빈설치방, 'env를 batchHash에 넘겨야 한다');
    assert.equal(감시엔진.기록[0].out, null, '빈 설치방의 실제 batchHash는 null을 돌려 Node 폴백으로 넘어가야 한다');
  }

  // 변조된 바이너리 → verifiedBinary() null → 자동 폴백 (바이너리 설치된 환경에서만 복사·변조)
  if (엔진.isAvailable()) {
    const 변조방 = 방(t, 'tamper-go-dir');
    const 진짜방 = 설치기.defaultInstallDir();
    // 비-Windows 설치는 releases/<tag> + current 심볼릭 링크 아래에 바이너리와 installed.json을 둔다 — 실제 자리를 찾아 복사한다.
    const 원천방 = fs.existsSync(path.join(진짜방, 'current', 설치기.BINARY_NAME)) ? path.join(진짜방, 'current') : 진짜방;
    const 변조바이너리 = path.join(변조방, 설치기.BINARY_NAME);
    fs.copyFileSync(path.join(원천방, 설치기.BINARY_NAME), 변조바이너리);
    fs.copyFileSync(path.join(원천방, 'installed.json'), path.join(변조방, 'installed.json'));
    const 변조환경 = { ...process.env, SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_DIR: 변조방 };
    assert.equal(엔진.verifiedBinary({ env: 변조환경 }), 변조바이너리, '변조 전 복사본은 verifiedBinary()가 정상 인식해야 한다');
    fs.appendFileSync(변조바이너리, Buffer.from([0x00]));
    const 직접실행 = spawnSync(변조바이너리, ['version'], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
    assert.equal(직접실행.status, 0, '변조된 바이너리 자체는 실행 가능해야 해시 검증 차단과 실행 실패를 구별할 수 있다');
    assert.equal(JSON.parse(직접실행.stdout || '{}').ok, true);
    assert.equal(엔진.verifiedBinary({ env: 변조환경 }), null, '변조된 Go 바이너리는 verifiedBinary()가 null로 거절해야 한다');
    const 감시엔진 = 감시엔진만들기();
    assert.deepEqual([...원격.지금상태들일괄(d, paths, { 엔진: 감시엔진, env: 변조환경, 강제Go: true })], [...기대]);
    assert.equal(감시엔진.기록.length, 1, '변조방에서도 Go 경로를 정확히 한 번 시도해야 한다');
    assert.equal(감시엔진.기록[0].opts?.env?.SYNK_REMOTE_OPS_GO_DIR, 변조방, 'env를 batchHash에 넘겨야 한다');
    assert.equal(감시엔진.기록[0].out, null, '변조된 바이너리를 실행하지 않고 null을 돌려 Node 폴백으로 넘어가야 한다');
  }

  // fs.readFileSync 모의 치환 시 Go 우회
  const 원래읽기 = fs.readFileSync;
  let 호출수 = 0;
  let go부름 = 0;
  fs.readFileSync = function (...a) { 호출수 += 1; return 원래읽기.apply(this, a); };
  try {
    const r = 원격.지금상태들일괄(d, paths, {
      엔진: { batchHash: () => { go부름 += 1; return null; } },
      강제Go: true,
    });
    assert.deepEqual([...r], [...기대]);
    assert.equal(go부름, 0, 'fs.readFileSync 모의 치환 시 Go를 타면 안 된다');
    assert.equal(호출수, 3);
  } finally {
    fs.readFileSync = 원래읽기;
  }
});

test('GA7 · 충돌찾기 · 반영하기: 실제 Go batchHash 실호출·응답 소비 검증 및 SYNK_REMOTE_OPS_GO=0 100% 패리티', async t => {
  const d = 저장소(t);
  쓰기(d, 'Name.txt', 'old-case\n');
  쓰기(d, 'keep.txt', 'keep1\n');
  쓰기(d, 'dirty.txt', 'base\n');
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'prep');
  const 머리 = git(d, 'rev-parse', 'HEAD');
  const 지문 = 원격.지금헤드지문(d);

  // 1) 결정적 모의 고속엔진으로 충돌찾기 · 반영하기가 Go batchHash 응답을 실제로 소비함을 단언(바이너리 유무 무관 · GA9)
  const sentinelHash = 'a'.repeat(64);
  const sentinelReqs = [];
  const 스냅0 = 원격.로컬스냅샷(d);
  const 항목1 = 원격.묶음검사({ files: [항목('a.txt', 'remote-a\n', { status: 'M' })] });
  const sentinelOut = withEnv({ SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_HASH_MIN_FILES: '1' }, () =>
    원격.충돌찾기(d, 머리, 스냅0, 항목1, 지문, {
      고속엔진: {
        batchHash(req) {
          sentinelReqs.push(req);
          return { ok: true, files: [{ path: 'a.txt', exists: true, size: 3, sha256: sentinelHash }] };
        },
      },
    }),
  );
  assert.equal(sentinelReqs.length, 1, '충돌찾기가 Go batchHash를 호출해야 한다');
  assert.deepEqual(sentinelReqs[0].paths, ['a.txt']);
  assert.equal(sentinelOut.지금.get('a.txt'), sentinelHash, '충돌찾기가 Go batchHash가 돌려준 해시를 실제로 소비해야 한다');

  // 1-b) CA3: process.env를 건드리지 않고 옵션 env만으로 SYNK_REMOTE_OPS_GO='0' / '1'을 전달해도 충돌찾기 · 반영하기가 env를 정확히 따른다
  withEnv({ SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_HASH_MIN_FILES: '1' }, () => {
    const repoEnv = 저장소(t);
    const headEnv = git(repoEnv, 'rev-parse', 'HEAD');
    const fpEnv = 원격.지금헤드지문(repoEnv);
    const snapEnv = 원격.로컬스냅샷(repoEnv);
    const itemsEnv = 원격.묶음검사({ files: [항목('a.txt', 'ca3-new-a\n', { status: 'M' })] });

    let goBypassCalls = 0;
    const bypassSpy = {
      batchHash() {
        goBypassCalls += 1;
        throw new Error('env.SYNK_REMOTE_OPS_GO=0이면 Go batchHash가 호출되면 안 된다');
      },
    };
    const disabledEnv = { ...process.env, SYNK_REMOTE_OPS_GO: '0', SYNK_REMOTE_OPS_GO_HASH_MIN_FILES: '1' };
    const conflictOut = 원격.충돌찾기(repoEnv, headEnv, snapEnv, itemsEnv, fpEnv, { env: disabledEnv, 고속엔진: bypassSpy });
    assert.equal(goBypassCalls, 0, '충돌찾기에 env.SYNK_REMOTE_OPS_GO=0을 넘기면 process.env와 무관하게 Go를 건너뛰어야 한다');
    assert.deepEqual(conflictOut.충돌, []);
    assert.equal(conflictOut.지금.get('a.txt'), 해시(Buffer.from('a1\n')));

    // 반영하기 옵션 env 검증
    원격.반영하기(repoEnv, 'ca3-apply-opt', itemsEnv, conflictOut.지금, { 기준지문: fpEnv, env: disabledEnv, 고속엔진: bypassSpy });
    assert.equal(goBypassCalls, 0, '반영하기 옵션 env.SYNK_REMOTE_OPS_GO=0이면 Go를 건너뛰어야 한다');
    assert.equal(읽기(repoEnv, 'a.txt'), 'ca3-new-a\n');
    assert.equal(process.env.SYNK_REMOTE_OPS_GO, '1', 'process.env는 건드리지 않은 그대로여야 한다');
  });

  // 1-c) CA3 역방향: process.env가 SYNK_REMOTE_OPS_GO='0'이어도 옵션 env에서 '1'을 주면 충돌찾기 · 반영하기가 Go batchHash를 호출한다
  withEnv({ SYNK_REMOTE_OPS_GO: '0', SYNK_REMOTE_OPS_GO_HASH_MIN_FILES: undefined }, () => {
    const repoEnvOn = 저장소(t);
    const headOn = git(repoEnvOn, 'rev-parse', 'HEAD');
    const fpOn = 원격.지금헤드지문(repoEnvOn);
    const snapOn = 원격.로컬스냅샷(repoEnvOn);
    const itemsOn = 원격.묶음검사({ files: [항목('a.txt', 'ca3-on-a\n', { status: 'M' })] });
    let goEnableCalls = 0;
    const enableSpy = {
      batchHash(req) {
        goEnableCalls += 1;
        return {
          ok: true,
          files: req.paths.map(p => {
            const b = fs.readFileSync(path.join(req.root, ...p.split('/')));
            return { path: p, exists: true, size: b.length, sha256: 해시(b) };
          }),
        };
      },
    };
    const enabledEnv = { ...process.env, SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_HASH_MIN_FILES: '1' };
    const outOn = 원격.충돌찾기(repoEnvOn, headOn, snapOn, itemsOn, fpOn, { env: enabledEnv, 고속엔진: enableSpy });
    assert.equal(goEnableCalls, 1, '충돌찾기에 env.SYNK_REMOTE_OPS_GO=1을 넘기면 process.env=0이어도 Go를 호출해야 한다');
    원격.반영하기(repoEnvOn, 'ca3-apply-on', itemsOn, outOn.지금, { 기준지문: fpOn, env: enabledEnv, 고속엔진: enableSpy });
    assert.equal(goEnableCalls, 2, '반영하기 옵션 env.SYNK_REMOTE_OPS_GO=1이면 process.env=0이어도 Go를 호출해야 한다');
    assert.equal(읽기(repoEnvOn, 'a.txt'), 'ca3-on-a\n');
  });

  // 2) 실제 Go 바이너리 호출 검증(충돌찾기 + 반영하기 백업 검증 모두 실제 Go batchHash 경유 단언)
  await t.test('실제 Go 바이너리 충돌찾기 · 반영하기 백업 검증 패리티', st => {
    if (!requireGoBinary(st)) return;

    쓰기(d, 'pkg/.npmrc', '//token=secret\n');
    쓰기(d, '.env', 'SECRET=1\n');
    쓰기(d, 'dirty.txt', 'local-edit\n');
    const 스냅샷 = 원격.로컬스냅샷(d);
    assert.ok(스냅샷.제외.some(x => x.path === 'pkg/.npmrc' && x.까닭 === '비밀 파일 이름'));
    assert.ok(!스냅샷.보낼.some(x => x.path === '.env' || x.path === 'pkg/.npmrc'));

    쓰기(d, 'dirty.txt', 'changed-after-snap\n');
    쓰기(d, 'already.txt', 'exists-here\n');

    const 묶음항목 = 원격.묶음검사({
      files: [
        항목('a.txt', 'remote-a\n', { status: 'M' }),
        항목('한글/b.txt', 'remote-b\n', { status: 'M' }),
        항목('dirty.txt', 'remote-dirty\n', { status: 'M' }),
        항목('already.txt', 'remote-new\n', { status: 'A' }),
        { path: 'Name.txt', status: 'D' },
        항목('name.txt', 'new-case\n', { status: 'A' }),
        { path: 'sub/del.txt', status: 'D' },
      ],
    });

    const realGoCalls = [];
    const realSpyEngine = {
      batchHash(req, opts) {
        const res = 엔진.batchHash(req, opts);
        realGoCalls.push({ root: req.root, paths: req.paths, ok: res?.ok, count: res?.files?.length });
        return res;
      },
    };

    const go찾기 = withEnv({ SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_HASH_MIN_FILES: '1' }, () =>
      원격.충돌찾기(d, 머리, 스냅샷, 묶음항목, 지문, { 고속엔진: realSpyEngine }),
    );
    assert.equal(realGoCalls.length, 1, '충돌찾기에서 실제 Go batchHash가 1회 호출돼야 한다');
    assert.equal(realGoCalls[0].ok, true);
    assert.ok(realGoCalls[0].paths.includes('a.txt') && realGoCalls[0].paths.includes('한글/b.txt'));

    const node찾기 = withEnv({ SYNK_REMOTE_OPS_GO: '0' }, () =>
      원격.충돌찾기(d, 머리, 스냅샷, 묶음항목, 지문, { 고속엔진: realSpyEngine }),
    );
    assert.equal(realGoCalls.length, 1, 'SYNK_REMOTE_OPS_GO=0에서는 batchHash가 호출되지 않아야 한다');

    assert.deepEqual(go찾기.충돌, node찾기.충돌);
    assert.deepEqual([...go찾기.지금.entries()], [...node찾기.지금.entries()]);
    assert.deepEqual(go찾기.충돌.map(c => c.path).sort(), ['already.txt', 'dirty.txt']);

    const 깨끗항목 = 원격.묶음검사({
      files: [
        항목('a.txt', 'remote-a2\n', { status: 'M' }),
        항목('한글/b.txt', 'remote-b2\n', { status: 'M' }),
        { path: 'Name.txt', status: 'D' },
        항목('name.txt', 'new-case2\n', { status: 'A' }),
        항목('new-dir/added.txt', 'added\n', { status: 'A' }),
      ],
    });
    const 깨끗찾기 = withEnv({ SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_HASH_MIN_FILES: '1' }, () =>
      원격.충돌찾기(d, 머리, 스냅샷, 깨끗항목, 지문, { 고속엔진: realSpyEngine }),
    );
    assert.deepEqual(깨끗찾기.충돌, []);
    const beforeApply = realGoCalls.length;

    쓰기(d, 'a.txt', 'tampered-before-apply\n');
    withEnv({ SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_HASH_MIN_FILES: '1' }, () => {
      assert.throws(
        () => 원격.반영하기(d, 'c-go-fail', 깨끗항목, 깨끗찾기.지금, { 기준지문: 지문, 고속엔진: realSpyEngine }),
        /반영 직전에 파일이 바뀌었다: a\.txt/,
      );
    });
    assert.equal(realGoCalls.length, beforeApply + 1, '반영하기 백업 검증에서 실제 Go batchHash가 호출돼야 한다');
    assert.equal(realGoCalls.at(-1).ok, true);

    쓰기(d, 'a.txt', 'a1\n');
    withEnv({ SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_HASH_MIN_FILES: '1' }, () => {
      원격.반영하기(d, 'c-go-ok', 깨끗항목, 깨끗찾기.지금, { 기준지문: 지문, 고속엔진: realSpyEngine });
    });
    assert.equal(realGoCalls.length, beforeApply + 2, '정상 반영하기 백업 검증에서도 실제 Go batchHash가 호출돼야 한다');
    assert.equal(realGoCalls.at(-1).ok, true);
    assert.equal(읽기(d, 'a.txt'), 'remote-a2\n');
    assert.equal(읽기(d, '한글/b.txt'), 'remote-b2\n');
    assert.equal(읽기(d, 'name.txt'), 'new-case2\n');
    assert.equal(읽기(d, 'new-dir/added.txt'), 'added\n');
  });
});

test('B2 · GA1 · A1 · CA1 · A2 · GA4 · SSH인자분석: OpenSSH argv_split 인용/이스케이프 · -i 무해제 · 선행 우선 · Go 호환 판정', t => {
  const dir = 방(t, 'b2-ssh-parse');
  const { keyFile, knownHostsFile } = makeFakeSshHelper(dir);

  // 1) A2 + GA4: -i는 OpenSSH getopt 그대로 따옴표를 해제하지 않고, -o 값 따옴표는 해제하되 Go 미지원 형식은 go호환: false로 표식한다
  const quoted = 원격.SSH인자분석([
    '-i', `"${keyFile}"`,
    '-o', 'BatchMode="yes"',
    '-o', 'StrictHostKeyChecking="yes"',
    '-o', 'UserKnownHostsFile="C:\\Users\\My Name\\known_hosts"',
  ]);
  assert.equal(quoted.badOpt, false);
  assert.equal(quoted.keyFile, `"${keyFile}"`, 'A2: -i 인자에서는 바깥 따옴표를 해제하면 안 된다');
  assert.equal(quoted.knownHostsFile, 'C:\\Users\\My Name\\known_hosts');
  assert.equal(quoted.안전, true);
  assert.equal(quoted.go호환, false, 'GA4: StrictHostKeyChecking="yes"는 Go가 거절하므로 go호환: false여야 한다');

  // 2) GA1 · A1 · CA1: 작은따옴표 · 큰따옴표 · 이스케이프 · 닫히지 않은 따옴표 · 공백 다중 경로의 금지 값 차단
  for (const badVal of [
    '/dev/null /other',
    '"/other path" /dev/null',
    '/tmp/a\\ b /dev/null',
    '/tmp/kh none',
    "'none'",
    "'/dev/null'",
    '"/other" \'none\'',
    'NUL /tmp/kh',
    '""',
    "''",
    '"unclosed',
    "'unclosed",
  ]) {
    const r = 원격.SSH인자분석([
      '-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
      '-o', `UserKnownHostsFile=${badVal}`,
    ]);
    assert.equal(r.badOpt, true, `차단돼야 할 UserKnownHostsFile=${badVal}`);
    assert.equal(r.안전, false);
    assert.equal(r.go호환, false);
  }

  for (const [label, extraOpts] of [
    ['"StrictHostKeyChecking"=no', ['-o', 'BatchMode=yes', '-o', '"StrictHostKeyChecking"=no']],
    ["'StrictHostKeyChecking'=no", ['-o', 'BatchMode=yes', '-o', "'StrictHostKeyChecking'=no"]],
    ["StrictHostKeyChecking='no'", ['-o', 'BatchMode=yes', '-o', "StrictHostKeyChecking='no'"]],
    ['StrictHostKeyChecking="unclosed', ['-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking="unclosed']],
    ['"StrictHostKeyChecking=no', ['-o', 'BatchMode=yes', '-o', '"StrictHostKeyChecking=no']],
    ["BatchMode='no'", ['-o', "BatchMode='no'", '-o', 'StrictHostKeyChecking=yes']],
    ["BatchMode='unclosed", ['-o', "BatchMode='unclosed", '-o', 'StrictHostKeyChecking=yes']],
  ]) {
    const r = 원격.SSH인자분석([
      '-i', keyFile, ...extraOpts, '-o', `UserKnownHostsFile=${knownHostsFile}`,
    ]);
    assert.equal(r.badOpt, true, `차단돼야 할 -o ${label}`);
    assert.equal(r.안전, false);
    assert.equal(r.go호환, false);
  }

  // 3) 유효한 공백 구분 다중 파일은 badOpt는 false이되 Go 단일 파일 경로만 건너뛴다(knownHostsFile: null)
  const multiValid = 원격.SSH인자분석([
    '-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
    '-o', 'UserKnownHostsFile="C:\\My Dir\\k1" "C:\\My Dir\\k2"',
  ]);
  assert.equal(multiValid.badOpt, false);
  assert.equal(multiValid.knownHostsFile, null);
  assert.equal(multiValid.안전, false);
  assert.equal(multiValid.go호환, false);

  // 4) 선행 옵션 우선(first-match-wins): 앞선 no/비활성화 뒤에 yes/정상이 와도 badOpt를 풀지 않는다
  const strictFirstNo = 원격.SSH인자분석([
    '-i', keyFile, '-o', 'BatchMode=yes',
    '-o', 'StrictHostKeyChecking=no', '-o', 'StrictHostKeyChecking=yes',
    '-o', `UserKnownHostsFile=${knownHostsFile}`,
  ]);
  assert.equal(strictFirstNo.badOpt, true);
  assert.equal(strictFirstNo.안전, false);

  const batchFirstNo = 원격.SSH인자분석([
    '-i', keyFile, '-o', 'BatchMode=no', '-o', 'BatchMode=yes',
    '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${knownHostsFile}`,
  ]);
  assert.equal(batchFirstNo.badOpt, true);
  assert.equal(batchFirstNo.안전, false);

  const khFirstNull = 원격.SSH인자분석([
    '-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', `UserKnownHostsFile=${knownHostsFile}`,
  ]);
  assert.equal(khFirstNull.badOpt, true);
  assert.equal(khFirstNull.안전, false);

  // 5) 공백 구분 key value + -o붙여쓰기 + NUL 바이트 + 따옴표 밖 \ 공백 이스케이프
  const basic = 원격.SSH인자분석(['-i', keyFile, '-oBatchMode yes', '-oStrictHostKeyChecking yes', `-oUserKnownHostsFile=${knownHostsFile}`]);
  assert.equal(basic.안전, true);
  assert.equal(basic.go호환, true);
  assert.equal(원격.SSH인자분석(['-i', `${keyFile}\0x`, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${knownHostsFile}`]).badOpt, true);
  const escSpace = 원격.SSH인자분석(['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=/tmp/my\\ dir/kh']);
  assert.equal(escSpace.badOpt, false);
  assert.equal(escSpace.knownHostsFile, '/tmp/my dir/kh');
  assert.equal(escSpace.go호환, true);

  // 6) GA4: OpenSSH 허용이지만 Go validateSSHArgs/Lstat이 거절하는 형식 → badOpt: false · 안전: true · go호환: false
  for (const [label, args] of [
    ['따옴표 값 StrictHostKeyChecking="yes"', ['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking="yes"', '-o', `UserKnownHostsFile=${knownHostsFile}`]],
    ['작은따옴표 값 BatchMode=\'yes\'', ['-i', keyFile, '-o', "BatchMode='yes'", '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${knownHostsFile}`]],
    ['선행 yes 뒤 중복 StrictHostKeyChecking=no', ['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'StrictHostKeyChecking=no', '-o', `UserKnownHostsFile=${knownHostsFile}`]],
    ['물결(~) 확장 keyFile', ['-i', '~/.ssh/id_ed25519', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${knownHostsFile}`]],
    ['퍼센트(%) 토큰 knownHostsFile', ['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=/tmp/%h_known_hosts']],
  ]) {
    const r = 원격.SSH인자분석(args);
    assert.equal(r.badOpt, false, `${label}: badOpt는 false여야 한다`);
    assert.equal(r.안전, true, `${label}: 안전은 true여야 한다`);
    assert.equal(r.go호환, false, `${label}: go호환은 false여야 한다`);
  }
});

test('CB2 · 기본ssh: Go SSH 기동 전 미가용만 폴백하고, pullRpc 호출 후 null · 예외 · 미처리 오류는 절대 이중 실행하지 않는다', t => {
  const dir = 방(t, 'cb2-no-double');
  const { script, keyFile, knownHostsFile } = makeFakeSshHelper(dir);

  const 정상서버 = {
    ssh인자: () => [
      script, 'echo',
      '-i', keyFile,
      '-o', 'BatchMode=yes',
      '-o', 'StrictHostKeyChecking=yes',
      '-o', `UserKnownHostsFile=${knownHostsFile.replaceAll('\\', '/')}`,
    ],
  };

  // 1) SSH 시작 전 조건(verifiedBinary null / isAvailable false / SYNK_REMOTE_OPS_GO=0) → 실행기로 안전 폴백
  for (const [label, opts] of [
    ['verifiedBinary null', { 엔진: { verifiedBinary: () => null, pullRpc: () => { throw new Error('불리면 안 됨'); } }, env: { SYNK_REMOTE_OPS_GO: '1' } }],
    ['isAvailable false', { 엔진: { isAvailable: () => false, pullRpc: () => { throw new Error('불리면 안 됨'); } }, env: { SYNK_REMOTE_OPS_GO: '1' } }],
    ['SYNK_REMOTE_OPS_GO=0', { 엔진: { isAvailable: () => true, pullRpc: () => { throw new Error('불리면 안 됨'); } }, env: { SYNK_REMOTE_OPS_GO: '0' } }],
  ]) {
    let fallbackCalls = 0;
    const fakeRunner = () => { fallbackCalls += 1; return { status: 0, stdout: 'from-fallback', stderr: '' }; };
    const r = 원격.기본ssh(정상서버, { ...opts, 실행기: fakeRunner, sshBin: process.execPath }).ssh실행('1.2.3.4', 'cmd');
    assert.equal(fallbackCalls, 1, `${label}: 사전 폴백은 실행기를 1회 호출해야 한다`);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, 'from-fallback');
  }

  // 2) 다중 정상 UserKnownHostsFile은 badOpt 차단 없이 OpenSSH(실행기)로 폴백
  const 다중서버 = {
    ssh인자: () => [
      script, 'echo', '-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
      '-o', `UserKnownHostsFile="${knownHostsFile}" "${knownHostsFile}"`,
    ],
  };
  let multiFallback = 0;
  const multiRes = 원격.기본ssh(다중서버, {
    엔진: { isAvailable: () => true, pullRpc: () => { throw new Error('다중 파일에서 pullRpc가 불리면 안 됨'); } },
    실행기: () => { multiFallback += 1; return { status: 0, stdout: 'multi-ok', stderr: '' }; },
    env: { SYNK_REMOTE_OPS_GO: '1' },
  }).ssh실행('1.2.3.4', 'cmd');
  assert.equal(multiFallback, 1);
  assert.equal(multiRes.stdout, 'multi-ok');

  // 3) 일단 pullRpc를 호출한 뒤 null · 예외 · 미처리 errorCode는 절대 실행기로 재실행하지 않는다(CB2)
  for (const [label, pullRpc] of [
    ['null 반환', () => null],
    ['예외 발생', () => { throw new Error('json parse crash'); }],
    ['미처리 errorCode', () => ({ ok: false, exitCode: -1, stdout: 'partial', stderr: 'weird', errorCode: 'UNEXPECTED_CODE' })],
  ]) {
    let fallbackCalls = 0;
    let pullCalls = 0;
    const fakeRunner = () => { fallbackCalls += 1; return { status: 0, stdout: 'DOUBLE_EXEC', stderr: '' }; };
    const r = 원격.기본ssh(정상서버, {
      엔진: { isAvailable: () => true, pullRpc: (...a) => { pullCalls += 1; return pullRpc(...a); } },
      실행기: fakeRunner,
      env: { SYNK_REMOTE_OPS_GO: '1' },
      sshBin: process.execPath,
    }).ssh실행('1.2.3.4', 'non-idempotent-cmd');
    assert.equal(pullCalls, 1, `${label}: pullRpc는 1회 호출돼야 한다`);
    assert.equal(fallbackCalls, 0, `${label}: pullRpc 기동 후 실행기로 이중 실행하면 안 된다`);
    assert.equal(r.status, 255);
    assert.equal(r.error?.code, 'REMOTE_OPS_GO_POST_START_ERROR');
    assert.match(r.stderr, /REMOTE_OPS_GO_POST_START_ERROR/);
  }

  // 4) CA4: pullRpc 요청의 maxStderrBytes는 4 MiB로 자르지 않고 Node spawnSync maxBuffer와 동일한 값으로 전달한다
  let capturedReq = null;
  const customMaxBuf = 10 * 1024 * 1024;
  const ca4Res = 원격.기본ssh(정상서버, {
    엔진: {
      isAvailable: () => true,
      pullRpc(req) {
        capturedReq = req;
        return { ok: true, exitCode: 0, stdout: 'ok', stderr: '' };
      },
    },
    env: { SYNK_REMOTE_OPS_GO: '1' },
    sshBin: process.execPath,
  }).ssh실행('1.2.3.4', 'cmd', { maxBuffer: customMaxBuf });
  assert.equal(ca4Res.status, 0);
  assert.equal(capturedReq?.maxStdoutBytes, customMaxBuf);
  assert.equal(capturedReq?.maxStderrBytes, customMaxBuf, 'maxStderrBytes는 maxBuffer와 패리티를 맞춰야 한다');

  // 5) A3 · GA1: 명시적 보안 위반(badOpt: true)은 Go 비활성(SYNK_REMOTE_OPS_GO=0) · Buffer 입력 · 다중 UserKnownHostsFile · 작은따옴표/따옴표 키워드에서도 항상 255 차단 + ssh스폰 throw
  for (const [label, sshArgs, env, input] of [
    ['SYNK_REMOTE_OPS_GO=0 + StrictHostKeyChecking=no', ['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no', '-o', `UserKnownHostsFile=${knownHostsFile}`], { SYNK_REMOTE_OPS_GO: '0' }, 'cmd'],
    ['SYNK_REMOTE_OPS_GO=0 + UserKnownHostsFile=\'none\'', ['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', "UserKnownHostsFile='none'"], { SYNK_REMOTE_OPS_GO: '0' }, 'cmd'],
    ['SYNK_REMOTE_OPS_GO=0 + UserKnownHostsFile=\'/dev/null\'', ['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', "UserKnownHostsFile='/dev/null'"], { SYNK_REMOTE_OPS_GO: '0' }, 'cmd'],
    ['SYNK_REMOTE_OPS_GO=0 + "StrictHostKeyChecking"=no', ['-i', keyFile, '-o', 'BatchMode=yes', '-o', '"StrictHostKeyChecking"=no', '-o', `UserKnownHostsFile=${knownHostsFile}`], { SYNK_REMOTE_OPS_GO: '0' }, 'cmd'],
    ['Buffer 입력 + UserKnownHostsFile=/dev/null', ['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=/dev/null'], { SYNK_REMOTE_OPS_GO: '1' }, Buffer.from([0x01, 0x02])],
    ['SYNK_REMOTE_OPS_GO=0 + 다중 known_hosts + BatchMode=no', ['-i', keyFile, '-o', 'BatchMode=no', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile="${knownHostsFile}" "${knownHostsFile}"`], { SYNK_REMOTE_OPS_GO: '0' }, ''],
  ]) {
    let runnerCalls = 0;
    let goCalls = 0;
    const ssh = 원격.기본ssh({ ssh인자: () => sshArgs }, {
      엔진: { isAvailable: () => true, pullRpc: () => { goCalls += 1; return { ok: true, exitCode: 0, stdout: '', stderr: '' }; } },
      실행기: () => { runnerCalls += 1; return { status: 0, stdout: 'SHOULD_NOT_RUN', stderr: '' }; },
      env,
      sshBin: process.execPath,
    });
    const r = ssh.ssh실행('1.2.3.4', 'cmd', { input });
    assert.equal(r.status, 255, `${label}: status 255로 차단해야 한다`);
    assert.equal(r.error?.code, 'SSH_ARGS_INVALID', `${label}: SSH_ARGS_INVALID를 반환해야 한다`);
    assert.equal(runnerCalls, 0, `${label}: spawnSync 실행기를 호출하면 안 된다`);
    assert.equal(goCalls, 0, `${label}: Go pullRpc를 호출하면 안 된다`);
    assert.throws(() => ssh.ssh스폰('1.2.3.4', 'cmd'), e => e?.code === 'SSH_ARGS_INVALID', `${label}: ssh스폰도 대칭으로 차단해야 한다`);
  }

  // 5-b) A3 호환: -i/-o를 아예 생략한 모의 일꾼서버 또는 필수 옵션 누락은 badOpt: false · 안전: false로 Go를 건너뛰고 실행기로 안전 폴백
  for (const [label, sshArgs] of [
    ['옵션 없는 모의 ssh인자', ['runner@1.2.3.4']],
    ['BatchMode 누락', ['-i', keyFile, '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${knownHostsFile}`]],
  ]) {
    let runnerCalls = 0;
    let goCalls = 0;
    const r = 원격.기본ssh({ ssh인자: () => sshArgs }, {
      엔진: { isAvailable: () => true, pullRpc: () => { goCalls += 1; return { ok: true, exitCode: 0, stdout: '', stderr: '' }; } },
      실행기: () => { runnerCalls += 1; return { status: 0, stdout: 'fallback-ok', stderr: '' }; },
      env: { SYNK_REMOTE_OPS_GO: '1' },
      sshBin: process.execPath,
    }).ssh실행('1.2.3.4', 'cmd');
    assert.equal(goCalls, 0, `${label}: 안전: false이므로 Go pullRpc에 진입하면 안 된다`);
    assert.equal(runnerCalls, 1, `${label}: 실행기로 안전 폴백해야 한다`);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, 'fallback-ok');
  }

  // 6) GA4: OpenSSH 허용 + Go 비호환(따옴표 값 · 중복 뒤 no · ~/% 토큰)은 차단 없이 OpenSSH 실행기로 안전 폴백
  for (const [label, sshArgs] of [
    ['StrictHostKeyChecking="yes"', ['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking="yes"', '-o', `UserKnownHostsFile=${knownHostsFile}`]],
    ['선행 yes 뒤 중복 StrictHostKeyChecking=no', ['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'StrictHostKeyChecking=no', '-o', `UserKnownHostsFile=${knownHostsFile}`]],
    ['~ 확장 keyFile', ['-i', '~/.ssh/id_ed25519', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${knownHostsFile}`]],
  ]) {
    let runnerCalls = 0;
    let goCalls = 0;
    const r = 원격.기본ssh({ ssh인자: () => sshArgs }, {
      엔진: { isAvailable: () => true, pullRpc: () => { goCalls += 1; return { ok: true, exitCode: 0, stdout: '', stderr: '' }; } },
      실행기: () => { runnerCalls += 1; return { status: 0, stdout: 'openssh-fallback', stderr: '' }; },
      env: { SYNK_REMOTE_OPS_GO: '1' },
      sshBin: process.execPath,
    }).ssh실행('1.2.3.4', 'cmd');
    assert.equal(goCalls, 0, `${label}: go호환: false이므로 Go pullRpc를 호출하면 안 된다`);
    assert.equal(runnerCalls, 1, `${label}: OpenSSH 실행기로 안전 폴백해야 한다`);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, 'openssh-fallback');
  }

  // 7) GA2 · A3: 커스텀 실행기만 주입(명시 엔진 없음)하면 Go pullRpc를 우회하고 주입된 실행기를 호출한다
  {
    let customRunnerCalls = 0;
    const r = 원격.기본ssh(정상서버, {
      실행기: () => { customRunnerCalls += 1; return { status: 0, stdout: 'custom-runner', stderr: '' }; },
      env: { SYNK_REMOTE_OPS_GO: '1' },
    }).ssh실행('1.2.3.4', 'cmd');
    assert.equal(customRunnerCalls, 1, '명시 엔진 없이 커스텀 실행기 주입 시 Go를 타지 않고 실행기를 호출해야 한다');
    assert.equal(r.stdout, 'custom-runner');
  }

  // 8) GA6: 제어 문자(\x00) 반복 입력으로 문자열은 24 MiB 미만이지만 JSON 직렬화가 60 MiB를 넘으면 Go pullRpc 0회 호출 + Node 폴백
  {
    const ctrlInput = '\x00'.repeat(11 * 1024 * 1024); // 11 MiB (< 24 MiB), JSON 이스케이프 후 ~66 MiB (> 60 MiB)
    let goCalls = 0;
    let runnerCalls = 0;
    const r = 원격.기본ssh(정상서버, {
      엔진: { isAvailable: () => true, pullRpc: () => { goCalls += 1; return { ok: true, exitCode: 0, stdout: 'WRONG', stderr: '' }; } },
      실행기: (bin, a, opts) => {
        runnerCalls += 1;
        return { status: 0, stdout: String(opts.input.length), stderr: '' };
      },
      env: { SYNK_REMOTE_OPS_GO: '1' },
      sshBin: process.execPath,
    }).ssh실행('1.2.3.4', 'cmd', { input: ctrlInput });
    assert.equal(goCalls, 0, 'JSON 직렬화 크기가 60 MiB 이상이면 Go pullRpc를 호출하면 안 된다');
    assert.equal(runnerCalls, 1, 'Node 실행기로 폴백해야 한다');
    assert.equal(r.status, 0);
    assert.equal(r.stdout, String(ctrlInput.length));
  }
});

test('기본ssh(pullRpc 실기): Go 활성 vs SYNK_REMOTE_OPS_GO=0 패리티 · 공백 따옴표 경로 · 바이너리 우회 · 보안 fail-closed', t => {
  if (!requireGoBinary(t)) return;
  const dir = 방(t, 'ssh-pullrpc-real');
  const { script, keyFile, knownHostsFile } = makeFakeSshHelper(dir);

  const 정상서버 = mode => ({
    ssh인자: () => [
      script, mode,
      '-i', keyFile,
      '-o', 'BatchMode=yes',
      '-o', 'StrictHostKeyChecking=yes',
      '-o', `UserKnownHostsFile=${knownHostsFile.replaceAll('\\', '/')}`,
    ],
  });

  let pullCalls = 0;
  const 추적엔진 = {
    verifiedBinary: opts => 엔진.verifiedBinary(opts),
    pullRpc(req, opts) {
      pullCalls += 1;
      return 엔진.pullRpc(req, opts);
    },
  };

  // 1) 정상 왕복 패리티
  const goOk = 원격.기본ssh(정상서버('echo'), { 엔진: 추적엔진, env: { SYNK_REMOTE_OPS_GO: '1' }, sshBin: process.execPath })
    .ssh실행('1.2.3.4', 'echo hi', { input: '{"hello":"세계"}' });
  assert.equal(pullCalls, 1);
  const nodeOk = 원격.기본ssh(정상서버('echo'), { 엔진: 추적엔진, env: { SYNK_REMOTE_OPS_GO: '0' }, sshBin: process.execPath })
    .ssh실행('1.2.3.4', 'echo hi', { input: '{"hello":"세계"}' });
  assert.equal(pullCalls, 1, 'SYNK_REMOTE_OPS_GO=0이면 pullRpc를 호출하지 않는다');
  assert.equal(goOk.status, 0);
  assert.equal(nodeOk.status, 0);
  assert.equal(goOk.stdout, nodeOk.stdout);
  assert.equal(goOk.stderr, nodeOk.stderr);

  // 2) B2 · A2 실기: -i는 따옴표 없이 넘기고 공백 포함 따옴표 감싼 UserKnownHostsFile 경로만 해제해 pullRpc 성공
  const spacedDir = path.join(dir, 'dir with space');
  fs.mkdirSync(spacedDir, { recursive: true });
  const spacedKh = path.join(spacedDir, 'known_hosts');
  fs.writeFileSync(spacedKh, 'synk-worker ssh-ed25519 AAAA\n');
  const 따옴표서버 = {
    ssh인자: () => [
      script, 'echo',
      '-i', keyFile,
      '-o', 'BatchMode=yes',
      '-o', 'StrictHostKeyChecking=yes',
      '-o', `UserKnownHostsFile="${spacedKh}"`,
    ],
  };
  const spacedRes = 원격.기본ssh(따옴표서버, { 엔진: 추적엔진, env: { SYNK_REMOTE_OPS_GO: '1' }, sshBin: process.execPath })
    .ssh실행('1.2.3.4', 'spaced', { input: 'ok' });
  assert.equal(pullCalls, 2);
  assert.equal(spacedRes.status, 0);
  assert.equal(JSON.parse(spacedRes.stdout).cmd, 'spaced');

  // 3) 비정상 종료 코드(7 · 255) 패리티
  for (const mode of ['exit7', 'exit255']) {
    const g = 원격.기본ssh(정상서버(mode), { env: { SYNK_REMOTE_OPS_GO: '1' }, sshBin: process.execPath }).ssh실행('1.2.3.4', 'cmd');
    const n = 원격.기본ssh(정상서버(mode), { env: { SYNK_REMOTE_OPS_GO: '0' }, sshBin: process.execPath }).ssh실행('1.2.3.4', 'cmd');
    assert.equal(g.status, n.status);
    assert.equal(g.stdout, n.stdout);
    assert.equal(g.stderr, n.stderr);
    assert.equal(g.error, undefined);
  }

  // 4) 동시 stdout/stderr 드레인 · 타임아웃 · 출력 상한
  const flood = 원격.기본ssh(정상서버('flood'), { env: { SYNK_REMOTE_OPS_GO: '1' }, sshBin: process.execPath })
    .ssh실행('1.2.3.4', 'cmd', { maxBuffer: 256 * 1024 });
  assert.equal(flood.status, 0);
  assert.equal(flood.stdout.length, 64 * 1024);
  assert.equal(flood.stderr.length, 64 * 1024);

  const to = 원격.기본ssh(정상서버('slow'), { env: { SYNK_REMOTE_OPS_GO: '1' }, sshBin: process.execPath })
    .ssh실행('1.2.3.4', 'cmd', { timeout: 250 });
  assert.equal(to.error?.code, 'ETIMEDOUT');

  const over = 원격.기본ssh(정상서버('over'), { env: { SYNK_REMOTE_OPS_GO: '1' }, sshBin: process.execPath })
    .ssh실행('1.2.3.4', 'cmd', { maxBuffer: 2048 });
  assert.equal(over.error?.code, 'ENOBUFS');

  // 5) 바이너리 Buffer(git bundle) 입력은 Go JSON 경로를 우회해 바이트 손상 없이 전달한다
  const rawBytes = Buffer.from([0x00, 0xff, 0xfe, 0x80, 0x7f, 0x23, 0x0a]);
  const binRes = 원격.기본ssh(정상서버('echo'), { 엔진: 추적엔진, env: { SYNK_REMOTE_OPS_GO: '1' }, sshBin: process.execPath })
    .ssh실행('1.2.3.4', 'bundle', { input: rawBytes });
  assert.equal(pullCalls, 2, '바이너리 Buffer 입력은 pullRpc를 타지 않아야 한다');
  assert.equal(binRes.status, 0);
  assert.equal(JSON.parse(binRes.stdout).inputHex, rawBytes.toString('hex'));

  // 6) 보안 fail-closed: 누락 파일 / StrictHostKeyChecking=no 선행 / BatchMode=no / /dev/null 다중 경로
  const 없는열쇠서버 = {
    ssh인자: () => [script, 'echo', '-i', path.join(dir, 'no-such-key'), '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${knownHostsFile.replaceAll('\\', '/')}`],
  };
  assert.equal(원격.기본ssh(없는열쇠서버, { env: { SYNK_REMOTE_OPS_GO: '1' }, sshBin: process.execPath }).ssh실행('1.2.3.4', 'cmd').error?.code, 'SSH_FILE_MISSING');

  for (const args of [
    [script, 'echo', '-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${knownHostsFile}`],
    [script, 'echo', '-i', keyFile, '-o', 'BatchMode=no', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${knownHostsFile}`],
    [script, 'echo', '-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=/dev/null /other'],
  ]) {
    const r = 원격.기본ssh({ ssh인자: () => args }, { env: { SYNK_REMOTE_OPS_GO: '1' }, sshBin: process.execPath }).ssh실행('1.2.3.4', 'cmd');
    assert.equal(r.error?.code, 'SSH_ARGS_INVALID');
    assert.equal(r.status, 255);
  }
});

test('CB1 · B1/GB7 · 병렬슬롯프로브: res.id 기반 매칭(역순 재정렬 · 불일치 거부) 및 go전용: true 동기 폴백 차단', () => {
  const targets = [
    { id: 'slot-2', command: 'echo', args: ['2'] },
    { id: 'slot-5', command: 'echo', args: ['5'] },
    { id: 'slot-7', command: 'echo', args: ['7'] },
  ];

  // 1) CB1: Go가 결과를 역순/셔플해 돌려줘도 res.id로 매칭해 targets 순서로 정규화한다
  let fallbackCalls = 0;
  const fakeRunner = () => { fallbackCalls += 1; return { status: 0, stdout: 'node\n', stderr: '' }; };
  const shuffled = 원격.병렬슬롯프로브(targets, {
    env: { SYNK_REMOTE_OPS_GO: '1' },
    실행기: fakeRunner,
    엔진: {
      probeSlots: () => ({
        ok: true,
        results: [
          { id: 'slot-7', ok: true, exitCode: 0, stdout: '@@CLEAR-7\n', stderr: '', timedOut: false },
          { id: 'slot-2', ok: true, exitCode: 0, stdout: '@@STALE-2\n', stderr: '', timedOut: false },
          { id: 'slot-5', ok: true, exitCode: 0, stdout: '@@CLEAR-5\n', stderr: '', timedOut: false },
        ],
      }),
    },
  });
  assert.equal(shuffled.엔진사용, 'go');
  assert.equal(fallbackCalls, 0);
  assert.deepEqual(shuffled.results.map(r => [r.id, r.stdout.trim()]), [
    ['slot-2', '@@STALE-2'],
    ['slot-5', '@@CLEAR-5'],
    ['slot-7', '@@CLEAR-7'],
  ]);

  // 2) CB1 + B1: id 중복 · 누락 · 불일치 시 Go 응답 무효화, go전용: true에서는 동기 실행기 0회 호출 + { 엔진사용: 'none', results: [] }
  for (const badResults of [
    [
      { id: 'slot-2', ok: true, exitCode: 0, stdout: 'a', stderr: '', timedOut: false },
      { id: 'slot-2', ok: true, exitCode: 0, stdout: 'b', stderr: '', timedOut: false },
      { id: 'slot-5', ok: true, exitCode: 0, stdout: 'c', stderr: '', timedOut: false },
    ],
    [
      { id: 'slot-2', ok: true, exitCode: 0, stdout: 'a', stderr: '', timedOut: false },
      { id: 'slot-5', ok: true, exitCode: 0, stdout: 'b', stderr: '', timedOut: false },
      { id: 'slot-999', ok: true, exitCode: 0, stdout: 'c', stderr: '', timedOut: false },
    ],
  ]) {
    let calls = 0;
    const goOnlyRes = 원격.병렬슬롯프로브(targets, {
      env: { SYNK_REMOTE_OPS_GO: '1' },
      실행기: () => { calls += 1; return { status: 0, stdout: '', stderr: '' }; },
      엔진: { probeSlots: () => ({ ok: true, results: badResults }) },
      go전용: true,
    });
    assert.equal(goOnlyRes.엔진사용, 'none');
    assert.deepEqual(goOnlyRes.results, []);
    assert.equal(calls, 0, 'go전용: true에서는 동기 spawnSync 폴백을 실행하면 안 된다');
  }

  // 3) B1/GB7: Go 미설치/비활성/null/예외 시 go전용: true는 동기 실행기 0회 호출
  for (const [env, eng] of [
    [{ SYNK_REMOTE_OPS_GO: '0' }, { probeSlots: () => { throw new Error('should not call'); } }],
    [{ SYNK_REMOTE_OPS_GO: '1' }, null],
    [{ SYNK_REMOTE_OPS_GO: '1' }, { probeSlots: () => null }],
    [{ SYNK_REMOTE_OPS_GO: '1' }, { probeSlots: () => { throw new Error('crash'); } }],
  ]) {
    let calls = 0;
    const r = 원격.병렬슬롯프로브(targets, {
      env,
      엔진: eng,
      실행기: () => { calls += 1; return { status: 0, stdout: '', stderr: '' }; },
      go전용: true,
    });
    assert.equal(r.엔진사용, 'none');
    assert.deepEqual(r.results, []);
    assert.equal(calls, 0);
  }

  // 4) A4: 사전가용확인(verifiedBinary/isAvailable) 실패 · 커스텀 실행기 주입(명시 엔진 없음)은 Node 폴백,
  //    반면 일단 probeSlots를 호출한 뒤 실패하면 go전용: false에서도 재실행 없이 'go-error'를 반환한다
  {
    let runnerCalls = 0;
    let probeCalls = 0;
    const preUnavail = 원격.병렬슬롯프로브(targets, {
      env: { SYNK_REMOTE_OPS_GO: '1' },
      엔진: { verifiedBinary: () => null, probeSlots: () => { probeCalls += 1; return null; } },
      실행기: () => { runnerCalls += 1; return { status: 0, stdout: 'node-pre\n', stderr: '' }; },
      go전용: false,
    });
    assert.equal(probeCalls, 0, '사전가용확인 실패 시 probeSlots를 호출하면 안 된다');
    assert.equal(runnerCalls, targets.length, '사전 미가용은 Node 실행기로 폴백해야 한다');
    assert.equal(preUnavail.엔진사용, 'node');

    let customRunnerCalls = 0;
    const customRes = 원격.병렬슬롯프로브(targets, {
      env: { SYNK_REMOTE_OPS_GO: '1' },
      실행기: () => { customRunnerCalls += 1; return { status: 0, stdout: 'custom\n', stderr: '' }; },
    });
    assert.equal(customRunnerCalls, targets.length, '명시 엔진 없는 커스텀 실행기는 Go를 우회하고 실행기를 호출해야 한다');
    assert.equal(customRes.엔진사용, 'node');

    for (const [label, probeSlots] of [
      ['null 반환', () => null],
      ['예외 발생', () => { throw new Error('post-start crash'); }],
      ['id 불일치', () => ({ ok: true, results: [{ id: 'wrong-1' }, { id: 'wrong-2' }, { id: 'wrong-3' }] })],
    ]) {
      let postRunnerCalls = 0;
      let postProbeCalls = 0;
      const postRes = 원격.병렬슬롯프로브(targets, {
        env: { SYNK_REMOTE_OPS_GO: '1' },
        엔진: { isAvailable: () => true, probeSlots: (...a) => { postProbeCalls += 1; return probeSlots(...a); } },
        실행기: () => { postRunnerCalls += 1; return { status: 0, stdout: 'DOUBLE_EXEC', stderr: '' }; },
        go전용: false,
      });
      assert.equal(postProbeCalls, 1, `${label}: probeSlots는 1회 호출돼야 한다`);
      assert.equal(postRunnerCalls, 0, `${label}: probeSlots 기동 후 실패 시 실행기로 이중 실행하면 안 된다`);
      assert.equal(postRes.ok, false);
      assert.equal(postRes.엔진사용, 'go-error');
      assert.deepEqual(postRes.results, []);
    }
  }
});

test('A4 · 비정상정리기다리기실행 통합: 다중 슬롯 병렬 정리 · res.id 역순 안전 매칭(CB1) · Go 미가용 시 SSH 중복 호출 0회(B1/GB7) · 기본SSH Symbol 표식(CA5)', async t => {
  const dir = 방(t, 'a4-dirty-recovery');
  const { script, keyFile, knownHostsFile } = makeFakeSshHelper(dir);
  const 자리 = {
    잠금루트: 원격.잠금뿌리,
    인증루트: 원격.인증뿌리,
    슬롯잠금루트: 원격.슬롯잠금뿌리,
    슬롯인증루트: 원격.슬롯로그인뿌리,
  };
  const 서버만들기 = clearSlotsCsv => ({
    ssh인자: () => [
      script, 'recover', clearSlotsCsv,
      '-i', keyFile,
      '-o', 'BatchMode=yes',
      '-o', 'StrictHostKeyChecking=yes',
      '-o', `UserKnownHostsFile=${knownHostsFile.replaceAll('\\', '/')}`,
    ],
  });
  const 임대준비 = name => {
    const db = path.join(dir, `${name}.sqlite`);
    원격.임대비정상표시(db, 'acc:a4', 'c-dead-2', 2);
    원격.임대비정상표시(db, 'acc:a4', 'c-dead-5', 5);
    const 목록 = dirtyRows(db, 'acc:a4');
    assert.equal(목록.length, 2);
    return { db, 목록 };
  };

  // (1) CB1 · GA9: Go probeSlots가 역순([slot5=CLEAR, slot2=STALE])으로 응답해도 res.id로 정확히 slot 5만 지우고, slot 2만 시켜보기로 재확인한다
  {
    const { db, 목록 } = 임대준비('cb1-reversed');
    const seqCalls = [];
    const capturedProbeReqs = [];
    const 서버 = 서버만들기('');
    const ok = await 원격.비정상정리기다리기실행({
      목록,
      열쇠: 'acc:a4',
      임대db: db,
      주소: '1.2.3.4',
      자리,
      도구: { ssh: 원격.기본ssh(서버), 일꾼서버: 서버, 비정상대기ms: 5000, 임대간격ms: 10 },
      env: { SYNK_REMOTE_OPS_GO: '1' },
      sshBin: process.execPath,
      엔진: {
        probeSlots(req) {
          capturedProbeReqs.push(req);
          const tSlot2 = req.targets.find(x => x.id.endsWith('slot-2'));
          const tSlot5 = req.targets.find(x => x.id.endsWith('slot-5'));
          // 배열 순서를 의도적으로 뒤집어 반환
          return {
            ok: true,
            results: [
              { id: tSlot5?.id || '', ok: true, exitCode: 0, stdout: '@@CLEAR\n', stderr: '', timedOut: false },
              { id: tSlot2?.id || '', ok: true, exitCode: 0, stdout: '@@STALE\n', stderr: '', timedOut: false },
            ],
          };
        },
      },
      시켜보기(cmd) {
        // 이 시점에 slot 5는 이미 DB에서 지워졌고 slot 2만 남아 있어야 한다!
        const left = dirtyRows(db, 'acc:a4');
        assert.deepEqual(left.map(x => x.last_slot), [2], 'res.id 역순 응답에서 slot 5가 아닌 잘못된 슬롯이 지워졌다');
        seqCalls.push(cmd);
        assert.match(cmd, /slot-2/, '남은 slot-2만 시켜보기로 재조회해야 한다');
        return { status: 0, stdout: '@@CLEAR\n', stderr: '' };
      },
      잠금확인: async () => {},
    });
    assert.equal(ok, true);
    assert.equal(capturedProbeReqs.length, 1);
    assert.equal(capturedProbeReqs[0].targets.length, 2);
    assert.ok(capturedProbeReqs[0].targets.some(x => x.id.endsWith('slot-2')));
    assert.ok(capturedProbeReqs[0].targets.some(x => x.id.endsWith('slot-5')));
    assert.equal(seqCalls.length, 1, 'Go에서 정리된 slot-5는 건너뛰고 slot-2만 1회 호출돼야 한다');
    assert.deepEqual(dirtyRows(db, 'acc:a4'), []);
  }

  // (2) B1/GB7 · GA10: Go 미가용 시 go전용: true로 인해 하위 동기 실행기가 0회 호출되고,
  // 기존 시켜보기가 정확히 슬롯 수(2회)만 호출된다
  for (const [label, eng, env] of [
    ['probeSlots null', { probeSlots: () => null }, { SYNK_REMOTE_OPS_GO: '1' }],
    ['미설치 GO_DIR', 엔진, { ...process.env, SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_DIR: 방(t, 'a4-empty-go') }],
    ['SYNK_REMOTE_OPS_GO=0', 엔진, { ...process.env, SYNK_REMOTE_OPS_GO: '0' }],
  ]) {
    const { db, 목록 } = 임대준비(`b1-${label.replace(/[^a-z0-9]/gi, '_')}`);
    const seqCalls = [];
    let syncRunnerCalls = 0;
    const 서버 = 서버만들기('2,5');
    const ok = await 원격.비정상정리기다리기실행({
      목록,
      열쇠: 'acc:a4',
      임대db: db,
      주소: '1.2.3.4',
      자리,
      도구: { ssh: 원격.기본ssh(서버), 일꾼서버: 서버, 비정상대기ms: 5000, 임대간격ms: 10 },
      env,
      sshBin: process.execPath,
      엔진: eng,
      실행기: () => { syncRunnerCalls += 1; return { status: 0, stdout: 'SHOULD_NOT_RUN', stderr: '' }; },
      시켜보기(cmd) {
        seqCalls.push(cmd);
        return { status: 0, stdout: '@@CLEAR\n', stderr: '' };
      },
      잠금확인: async () => {},
    });
    assert.equal(ok, true, label);
    assert.equal(syncRunnerCalls, 0, `${label}: Go 미가용 시 하위 동기 실행기는 0회여야 한다(GA10)`);
    assert.equal(seqCalls.length, 2, `${label}: 중복 SSH 없이 정확히 2회(slot-2, slot-5)만 호출돼야 한다`);
    assert.deepEqual(dirtyRows(db, 'acc:a4'), []);
  }

  // (2-b) CA5 · GA2: 커스텀 ssh 객체 또는 커스텀 sshBin/실행기가 주입된 기본ssh(기본SSH Symbol 표식 없음)는 Go probeSlots를 우회 호출하지 않는다
  for (const [label, makeSsh] of [
    ['커스텀 ssh 객체', () => ({ ssh실행: () => ({ status: 0, stdout: '@@CLEAR\n', stderr: '' }) })],
    ['커스텀 sshBin · 실행기 주입 기본ssh(GA2)', 서버 => 원격.기본ssh(서버, { sshBin: 'mock-ssh', 실행기: () => ({ status: 0, stdout: '@@CLEAR\n', stderr: '' }) })],
  ]) {
    const { db, 목록 } = 임대준비(`ca5-${label.replace(/[^a-z0-9]/gi, '_')}`);
    const 서버 = 서버만들기('2,5');
    let probeCalled = 0;
    const seqCalls = [];
    const ok = await 원격.비정상정리기다리기실행({
      목록,
      열쇠: 'acc:a4',
      임대db: db,
      주소: '1.2.3.4',
      자리,
      도구: {
        커스텀ssh: false, // 예전 불리언 플래그를 일부러 넘겨도 Symbol 표식이 없으면 Go를 타면 안 된다
        ssh: makeSsh(서버),
        일꾼서버: 서버,
        비정상대기ms: 5000,
        임대간격ms: 10,
      },
      env: { SYNK_REMOTE_OPS_GO: '1' },
      sshBin: process.execPath,
      엔진: {
        probeSlots() {
          probeCalled += 1;
          return { ok: true, results: [] };
        },
      },
      시켜보기(cmd) {
        seqCalls.push(cmd);
        return { status: 0, stdout: '@@CLEAR\n', stderr: '' };
      },
      잠금확인: async () => {},
    });
    assert.equal(ok, true, label);
    assert.equal(probeCalled, 0, `${label}: 기본SSH Symbol 표식이 없으므로 Go probeSlots를 호출하지 않아야 한다`);
    assert.equal(seqCalls.length, 2, label);
    assert.deepEqual(dirtyRows(db, 'acc:a4'), []);
  }

  // (3) 실제 synk-remote-ops probe-slots 통합: 2개 슬롯 동시 @@CLEAR 시 시켜보기 0회 호출 + DB 완전 정리
  await t.test('실제 Go probeSlots 다중 슬롯 병렬 정리', async st => {
    if (!requireGoBinary(st)) return;
    const { db, 목록 } = 임대준비('real-go-both-clear');
    const 서버 = 서버만들기('2,5');
    let seqCalls = 0;
    const ok = await 원격.비정상정리기다리기실행({
      목록,
      열쇠: 'acc:a4',
      임대db: db,
      주소: '1.2.3.4',
      자리,
      도구: { ssh: 원격.기본ssh(서버), 일꾼서버: 서버, 비정상대기ms: 5000, 임대간격ms: 10 },
      env: { ...process.env, SYNK_REMOTE_OPS_GO: '1' },
      sshBin: process.execPath,
      엔진,
      시켜보기() { seqCalls += 1; return { status: 0, stdout: '@@CLEAR\n', stderr: '' }; },
      잠금확인: async () => {},
    });
    assert.equal(ok, true);
    assert.equal(seqCalls, 0, '실제 Go probeSlots가 2개 슬롯 모두 @@CLEAR 확인했으면 시켜보기를 0회 호출해야 한다');
    assert.deepEqual(dirtyRows(db, 'acc:a4'), []);
  });
});

test('병렬슬롯프로브(probeSlots 실기): Go 활성 vs 비활성 패리티 · 병렬 속도 향상 실측', t => {
  if (!requireGoBinary(t)) return;
  const dir = 방(t, 'probe-slots-real');
  const { script } = makeFakeSshHelper(dir);

  const targets = [
    { id: 'slot-1', command: process.execPath, args: [script, 'probe', '10', '@@CLEAR', '0'] },
    { id: 'slot-2', command: process.execPath, args: [script, 'probe', '10', '@@STALE', '0'] },
    { id: 'slot-3', command: process.execPath, args: [script, 'probe', '10', 'fail', '2'] },
    { id: 'slot-4', command: process.execPath, args: [script, 'probe', '10', '@@CLEAR', '0'] },
  ];
  const goRes = 원격.병렬슬롯프로브(targets, { env: { ...process.env, SYNK_REMOTE_OPS_GO: '1' } });
  const nodeRes = 원격.병렬슬롯프로브(targets, { env: { ...process.env, SYNK_REMOTE_OPS_GO: '0' } });
  assert.equal(goRes.엔진사용, 'go');
  assert.equal(nodeRes.엔진사용, 'node');

  const pick = r => r.results.map(({ id, ok, exitCode, stdout, stderr, timedOut, errorCode }) => ({
    id, ok, exitCode, stdout, stderr, timedOut, errorCode: errorCode || '',
  }));
  assert.deepEqual(pick(goRes), pick(nodeRes), 'Go와 Node probeSlots 결과가 100% 일치해야 한다');

  // 6개 슬롯 병렬 프로브 실측(각 150ms 대기)
  const timedTargets = Array.from({ length: 6 }, (_, i) => ({
    id: `slot-${i + 1}`,
    command: process.execPath,
    args: [script, 'probe', '150', '@@CLEAR', '0'],
  }));
  const t0 = performance.now();
  const fastGo = 원격.병렬슬롯프로브(timedTargets, { env: { ...process.env, SYNK_REMOTE_OPS_GO: '1' }, maxConcurrency: 6 });
  const goMs = performance.now() - t0;

  const t1 = performance.now();
  const slowNode = 원격.병렬슬롯프로브(timedTargets, { env: { ...process.env, SYNK_REMOTE_OPS_GO: '0' }, maxConcurrency: 6 });
  const nodeMs = performance.now() - t1;

  assert.equal(fastGo.엔진사용, 'go');
  assert.equal(slowNode.엔진사용, 'node');
  assert.deepEqual(pick(fastGo), pick(slowNode));
  assert.ok(goMs < nodeMs * 0.75, `Go 병렬 프로브(${goMs.toFixed(1)}ms)가 순차 Node(${nodeMs.toFixed(1)}ms)보다 빨라야 한다`);
});

test('임계값 · 크기 상한 · 비밀경로 차단: 소량 변경은 Node 직행, 보안 경계는 Go 활성에서도 유지된다', t => {
  const d = 방(t, 'thresh-sec');
  for (let i = 0; i < 6; i++) 쓰기(d, `f${i}.txt`, `body-${i}\n`);
  const paths = Array.from({ length: 6 }, (_, i) => `f${i}.txt`);

  // 기본 임계값(400개 / 48 MiB) 미만에서는 Go 프로세스를 띄우지 않고 인프로세스 1패스 Node로 처리한다.
  let goCalls = 0;
  const 추적엔진 = {
    batchHash(req, opts) {
      goCalls += 1;
      if (엔진.isAvailable()) return 엔진.batchHash(req, opts);
      return {
        ok: true,
        files: req.paths.map(p => {
          const b = fs.readFileSync(path.join(req.root, ...p.split('/')));
          return { path: p, exists: true, size: b.length, sha256: 해시(b) };
        }),
      };
    },
  };
  const smallMap = 원격.지금상태들일괄(d, paths, { env: { ...process.env, SYNK_REMOTE_OPS_GO: '1' }, 엔진: 추적엔진 });
  assert.equal(goCalls, 0, '소량 변경은 프로세스 기동 오버헤드 없이 Node로 처리해야 한다');
  assert.equal(smallMap.size, 6);

  // 임계값 이상(환경변수 조정)이면 Go를 호출한다.
  const hitMap = 원격.지금상태들일괄(d, paths, {
    env: { ...process.env, SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_HASH_MIN_FILES: '6' },
    엔진: 추적엔진,
  });
  assert.equal(goCalls, 1);
  assert.deepEqual([...hitMap.entries()], [...smallMap.entries()]);

  // 송수신 크기 상한(10 MiB / 20 MiB) · 비밀경로 차단 유지 확인
  withEnv({ SYNK_REMOTE_OPS_GO: '1', SYNK_REMOTE_OPS_GO_HASH_MIN_FILES: '1' }, () => {
    const repo = 저장소(t);
    fs.writeFileSync(path.join(repo, 'huge.bin'), Buffer.alloc((10 << 20) + 1));
    const snap = 원격.로컬스냅샷(repo);
    assert.ok(snap.제외.some(x => x.path === 'huge.bin' && x.까닭 === '10 MiB 초과'));
    assert.throws(() => 원격.묶음검사({ files: [항목('big.bin', 'x', { size: (20 << 20) + 1 })] }), /20 MiB/);
    assert.throws(() => 원격.묶음검사({ files: [항목('sub/.env', 'K=1')] }), /비밀 파일/);
  });
});
