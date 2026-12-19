import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { shareSegments, shareSegmentsAt, takeSegments, pendingFiles } from '../tools/자동화서버/jobs/agent-spool.mjs';
import { ledgerDrain } from '../tools/자동화서버/jobs/ledger-drain.mjs';
import { collectFiles, buildBundle } from '../tools/서버자동화/설치.mjs';
import { collectFiles as autoFiles } from '../tools/자동화서버/설치.mjs';
import { SPARSE, 경로 } from '../tools/서버자동화/lib/공통.mjs';
import { 실행 as 작업 } from '../tools/서버자동화/lib/작업.mjs';
import spool from '../tools/lib/원장스풀러.js';
import capture from '../tools/lib/고유학습포집.js';
import contest from '../tools/lib/contest-eligibility.cjs';
import forecast from '../tools/lib/게시성과고유진단.js';
import bridge from '../tools/lib/판단모델연결.js';
import perf from '../tools/게시성과.js';
import health from '../tools/lib/고유엔진점검.js';
import morning from '../tools/아침점검.js';
import { companyExport, collectEvidence } from '../tools/폴백관측집계.mjs';
import { parseEvidence, sources } from '../tools/은퇴판정.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(file, 'utf8');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const day = 86_400_000;
const linux = process.platform === 'linux';
function temp(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-stage4-')));
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  return dir;
}
function put(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value), { mode: 0o600 });
  return file;
}
function cli(args, env = {}) {
  const r = spawnSync(process.execPath, args, { cwd: repo, encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(r.status, 0, r.stderr || String(r.error));
  return r.stdout.trim();
}

test('다섯 생산자가 같은 이름을 써도 각자 인수하며 링크와 미공유 파일은 드레인에 세지 않는다', async t => {
  const data = temp(t), primary = path.join(data, 'ledger-spool');
  const producers = ['agent', 'ops', 'argon', 'mail', 'collect'];
  const boxes = producers.map(k => path.join(data, 'ledger-spool-' + k));
  const inboxes = producers.map(k => path.join(primary, k + '-inbox'));
  const file = 'seg-1700000000000-1.jsonl';
  for (const [i, box] of boxes.entries()) {
    put(path.join(box, file), producers[i]);
    put(path.join(box, 'deferred', file), 'deferred');
    put(path.join(box, 'quarantine', file), 'quarantine');
    const other = put(path.join(box, 'private'), 'private');
    fs.linkSync(other, path.join(box, 'seg-hard.jsonl'));
    if (linux) fs.symlinkSync(other, path.join(box, 'seg-link.jsonl'));
    if (i === 0) shareSegments(data);
    else if (i === 1) shareSegments(data, 'ledger-spool-ops');
    else shareSegmentsAt(box);
    assert.equal(pendingFiles(box), 2);
    if (linux) {
      assert.equal(fs.statSync(box).mode & 0o7777, 0o2770);
      assert.equal(fs.statSync(other).mode & 0o777, 0o600);
      for (const sub of ['', 'deferred', 'quarantine']) {
        const st = fs.statSync(path.join(box, sub, file));
        assert.equal(st.mode & 0o777, 0o660);
        assert.equal(st.gid, fs.statSync(box).gid);
      }
    }
    put(path.join(box, 'seg-private.jsonl'), 'not shared');
  }
  const calls = [];
  const ctx = { p: { data }, node: process.execPath, drainTool: import.meta.filename,
    env: { SYNK_SUPABASE_URL: 'https://local.invalid', SYNK_SUPABASE_SERVICE_ROLE_KEY: 'test' },
    log() {}, childEnv: e => e, run: async (_, args) => {
      calls.push(args[2]);
      return { code: 0, out: '{"sent":2}', err: '' };
    } };
  if (linux) {
    t.mock.method(process, 'getuid', () => -1);
    spool.withStorageLock(boxes[1], () => {
      assert.equal(takeSegments(data, boxes[1], primary, 'ops-inbox'), inboxes[1]);
      assert.ok(!fs.existsSync(inboxes[1]));
    });
    const r = await ledgerDrain(ctx);
    assert.deepEqual(calls, inboxes);
    assert.deepEqual([r.detail.segments, r.detail.drained], [10, 10]);
    for (const [i, inbox] of inboxes.entries()) {
      assert.equal(read(path.join(inbox, file)), producers[i]);
      assert.equal(read(path.join(inbox, 'quarantine', file)), 'quarantine');
      assert.deepEqual(fs.readdirSync(inbox).sort(), ['deferred', 'quarantine', file]);
      assert.equal(read(path.join(boxes[i], 'seg-private.jsonl')), 'not shared');
    }
    for (const i of [1, 3, 4]) fs.renameSync(boxes[i], boxes[i] + '-old');
    calls.length = 0;
    await ledgerDrain(ctx);
    assert.deepEqual(calls, inboxes);
    fs.symlinkSync(boxes[2], boxes[1], 'dir');
    assert.equal((await ledgerDrain(ctx)).code, 'SYMLINK_REJECTED');
    assert.throws(() => shareSegmentsAt(boxes[1]), { code: 'SYMLINK_REJECTED' });
  } else {
    await ledgerDrain(ctx);
    assert.deepEqual(calls, boxes);
  }
});

test('인수 전후에 파일이 바뀌면 새 inode를 받아들이지 않는다', t => {
  const data = temp(t), box = path.join(data, 'ledger-spool-ops'), primary = path.join(data, 'ledger-spool');
  const file = put(path.join(box, 'seg-1-1.jsonl'), 'original');
  assert.throws(() => takeSegments(data, box, primary, '../escape'));
  if (!linux) return;
  shareSegmentsAt(box);
  t.mock.method(process, 'getuid', () => -1);
  const rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (from === file) {
      rename(file, path.join(data, 'original'));
      put(file, 'replaced');
      fs.chmodSync(file, 0o660);
    }
    rename(from, to);
  });
  const inbox = takeSegments(data, box, primary, 'ops-inbox');
  assert.equal(read(path.join(data, 'original')), 'original');
  assert.equal(pendingFiles(inbox), 0);
});

// Windows에서는 공유 권한과 실행 계정만 모사한다. 파일 ID, 링크, 복사와 삭제는 실제 파일을 쓴다.
function crossMount(t, onMove = () => {}) {
  const data = temp(t), box = path.join(data, 'ledger-spool-ops'), primary = path.join(data, 'ledger-spool');
  const file = path.join(box, 'seg-1.jsonl'), inbox = path.join(primary, 'ops-inbox');
  const target = path.join(inbox, path.basename(file));
  const bytes = Buffer.concat([Buffer.alloc(131072, 0xab), Buffer.from('한글\r\n\0')]);
  put(file, bytes);
  if (process.getuid) t.mock.method(process, 'getuid', () => -1);
  else {
    process.getuid = () => -1;
    t.after(() => { delete process.getuid; });
  }
  if (process.platform === 'win32') {
    const lstat = fs.lstatSync, fstat = fs.fstatSync;
    t.mock.method(fs, 'lstatSync', (p, ...args) => {
      const st = lstat(p, ...args);
      if (p === box && st) st.mode = (st.mode & ~0o777) | 0o770;
      if (p === file && st && args[0]?.bigint) st.mode = (st.mode & ~0o777n) | 0o660n;
      return st;
    });
    t.mock.method(fs, 'fstatSync', (...args) => {
      const st = fstat(...args);
      if (args[1]?.bigint) st.mode = (st.mode & ~0o777n) | 0o660n;
      return st;
    });
  } else {
    fs.chmodSync(box, 0o770);
    fs.chmodSync(file, 0o660);
  }
  const rename = fs.renameSync;
  const moves = [];
  t.mock.method(fs, 'renameSync', (from, to) => {
    moves.push([from, to]);
    if (from === file) {
      onMove({ file, target, data, rename });
      throw Object.assign(Error('cross mount'), { code: 'EXDEV' });
    }
    return rename(from, to);
  });
  return { data, file, target, bytes, inbox, moves, rename, take: () => takeSegments(data, box, primary, 'ops-inbox') };
}

test('EXDEV이면 인수함 안에서 동기화한 임시 파일을 한 번에 배치하고 원본을 제거한다', t => {
  const { file, target, bytes, inbox, moves, take } = crossMount(t);
  const sync = t.mock.method(fs, 'fsyncSync');
  take();
  take();
  assert.equal(sync.mock.callCount(), 1);
  assert.equal(moves.length, 2);
  assert.deepEqual(moves[0], [file, target]);
  assert.equal(path.dirname(moves[1][0]), inbox);
  assert.match(path.basename(moves[1][0]), /^\.take-[\da-f-]+\.tmp$/);
  assert.equal(moves[1][1], target);
  assert.deepEqual(fs.readFileSync(target), bytes);
  assert.equal(fs.existsSync(file), false);
  assert.deepEqual(fs.readdirSync(inbox), [path.basename(target)]);
  if (linux) assert.equal(fs.statSync(target).mode & 0o777, 0o600);
});

test('EXDEV 직후 링크로 바뀐 경로를 거절한다', t => {
  const { file, inbox, moves, take } = crossMount(t, ({ file, data, rename }) => {
    rename(file, path.join(data, 'original'));
    const other = path.join(data, 'other');
    fs.mkdirSync(other);
    fs.symlinkSync(other, file, 'junction');
  });
  take();
  assert.equal(moves.length, 1);
  assert.ok(fs.lstatSync(file).isSymbolicLink());
  assert.deepEqual(fs.readdirSync(inbox), []);
});

test('EXDEV 직후 하드링크가 추가되면 원본을 인수하지 않는다', t => {
  const { file, inbox, moves, take } = crossMount(t, ({ file, data }) => {
    fs.linkSync(file, path.join(data, 'also-linked'));
  });
  take();
  assert.equal(moves.length, 1);
  assert.equal(fs.statSync(file).nlink, 2);
  assert.deepEqual(fs.readdirSync(inbox), []);
});

test('EXDEV 재개방 직전에 교체된 일반 파일은 열린 파일 ID로 거절한다', t => {
  const { data, file, inbox, rename, take } = crossMount(t);
  const open = fs.openSync;
  t.mock.method(fs, 'openSync', (p, ...args) => {
    if (p === file && typeof args[0] === 'number') {
      rename(file, path.join(data, 'original'));
      put(file, 'replacement');
      if (linux) fs.chmodSync(file, 0o660);
    }
    return open(p, ...args);
  });
  take();
  assert.equal(read(file), 'replacement');
  assert.deepEqual(fs.readdirSync(inbox), []);
});

test('EXDEV 복사 중 원본 이름이 바뀌어도 새 파일을 지우지 않는다', t => {
  const { data, file, target, bytes, rename, take } = crossMount(t);
  const sync = fs.fsyncSync;
  t.mock.method(fs, 'fsyncSync', fd => {
    sync(fd);
    rename(file, path.join(data, 'original'));
    put(file, 'replacement');
  });
  take();
  assert.deepEqual(fs.readFileSync(target), bytes);
  assert.equal(read(file), 'replacement');
});

test('EXDEV 복사 도중 대상이 생기면 양쪽 파일을 보존하고 임시 파일만 지운다', t => {
  const { file, target, inbox, bytes, moves, take } = crossMount(t);
  const sync = fs.fsyncSync;
  t.mock.method(fs, 'fsyncSync', fd => { sync(fd); put(target, 'existing'); });
  take();
  take();
  assert.equal(moves.length, 1);
  assert.equal(read(target), 'existing');
  assert.deepEqual(fs.readFileSync(file), bytes);
  assert.deepEqual(fs.readdirSync(inbox), [path.basename(target)]);
});

test('EXDEV 동기화 실패는 원본을 남기고 임시 파일을 회수한다', t => {
  const { file, bytes, inbox, take } = crossMount(t);
  t.mock.method(fs, 'fsyncSync', () => { throw Error('disk full'); });
  assert.throws(take, /disk full/);
  assert.deepEqual(fs.readFileSync(file), bytes);
  assert.deepEqual(fs.readdirSync(inbox), []);
});

test('외부 생산자 스풀은 드레인만 모두 열며 서버자동화는 자기 칸만 쓴다', () => {
  for (const service of ['자동화서버', '서버자동화']) {
    const dir = path.join(repo, 'tools', service);
    cli([path.join(dir, '단위만들기.mjs'), '--검사']);
    for (const file of fs.readdirSync(path.join(dir, 'systemd')).filter(n => n.endsWith('.service'))) {
      const unit = read(path.join(dir, 'systemd', file));
      const base = '/srv/synk-auto/data/ledger-spool-';
      if (service === '자동화서버') {
        const directive = file === 'synk-auto-ledger-drain.service' ? 'ReadWritePaths' : 'InaccessiblePaths';
        assert.ok(unit.includes(directive + '=-' + base + 'ops -' + base + 'argon -' + base + 'collect\n'), file);
        // CA2: 메일 스풀 칸은 메일 훑기 · 드레인만 '-' 선택 쓰기로 열고(필수 쓰기 줄에는 없다) 나머지 15개 단위는 '-' 차단한다.
        const mailWriter = ['synk-auto-mail-sweep.service', 'synk-auto-ledger-drain.service'].includes(file);
        const required = unit.split('\n').filter(s => s.startsWith('ReadWritePaths=/'));
        assert.ok(required.every(s => !s.includes(base + 'mail')), file);
        assert.equal(unit.includes('\nReadWritePaths=-' + base + 'mail\n'), mailWriter, file);
        assert.equal(/^InaccessiblePaths=.*-\/srv\/synk-auto\/data\/ledger-spool-mail( |$)/m.test(unit), !mailWriter, file);
      } else {
        const key = { 'synk-ops-post-perf.service': 'ops', 'synk-ops-contest-elig.service': 'argon' }[file];
        assert.equal(unit.includes('synk-auto-spool'), Boolean(key), file);
        assert.equal(unit.includes('SYNK_TIER4_SPOOL_DIR='), Boolean(key), file);
        const writes = unit.split('\n').filter(s => s.startsWith('ReadWritePaths=') && s.includes(base));
        assert.deepEqual(writes, key ? ['ReadWritePaths=-' + base + key] : []);
        if (key) {
          assert.ok(unit.includes('Environment=SYNK_TIER4_SPOOL_DIR=' + base + key + '\n'));
          assert.match(unit, /^SupplementaryGroups=synk-ops-shared synk-auto-spool$/m);
          assert.ok(unit.includes('InaccessiblePaths=-' + base + 'agent -' + base + (key === 'ops' ? 'argon' : 'ops')));
        }
      }
    }
  }
  assert.match(read(path.join(repo, 'tools/서버자동화/서버준비.sh')), /getent group synk-auto-spool .*groupadd --system synk-auto-spool/);
  // A1: synk-collect-screen.service의 SupplementaryGroups가 새 수집 호스트에서 216/GROUP으로 멈추지 않게 그룹을 먼저 만든다.
  assert.match(read(path.join(repo, 'tools/수집서버/서버준비.sh')), /getent group synk-auto-spool .*groupadd --system synk-auto-spool/);
});

test('공유 폴더의 상위 볼륨 링크는 허용하고 데이터 폴더 안의 링크는 거절한다', t => {
  const root = temp(t), volume = path.join(root, 'volume'), mount = path.join(root, 'mount');
  const data = path.join(mount, 'data');
  fs.mkdirSync(volume);
  fs.symlinkSync(volume, mount, 'junction');
  const box = path.join(data, 'ledger-spool-agent');
  const file = put(path.join(box, 'seg-1.jsonl'), 'first');
  shareSegments(data);
  const next = put(path.join(box, 'seg-2.jsonl'), 'second');
  shareSegmentsAt(box);
  if (linux) {
    for (const f of [file, next]) assert.equal(fs.statSync(f).mode & 0o777, 0o660);
    assert.throws(() => shareSegmentsAt(box, root), { code: 'SYMLINK_REJECTED' });
  }
});

function checkMigration(t, id, user, home) {
  const src = read(path.join(repo, 'tools/자동화서버/서버준비.sh'));
  const ops = read(path.join(repo, 'tools/서버자동화/서버준비.sh'));
  // CA3: 자동화 서버가 먼저 설치된 호스트에서는 수집 서버 준비가 자기 스풀 칸을 대칭으로 보충한다.
  const collect = id === 'collect' ? read(path.join(repo, 'tools/수집서버/서버준비.sh')) : '';
  if (id === 'collect') assert.ok(collect.includes('if [ -d /srv/synk-auto/data ] && [ ! -L /srv/synk-auto/data ]; then'));
  const start = src.indexOf(id === 'mail' ? 'ensure_dirs()' : 'if id -u ' + user);
  assert.ok(start > 0);
  const block = src.slice(start, src.indexOf('\nEOF', start));
  assert.ok(ops.includes('if [ -d /srv/synk-auto/data ] && [ ! -L /srv/synk-auto/data ]; then'));
  for (const sub of ['', '/deferred', '/quarantine']) {
    const dir = '/data/ledger-spool-' + id + sub + ' 2770 ' + (id === 'mail' ? '$MAIL' : user);
    assert.ok(block.includes('d $ROOT' + dir + ' $SPOOL_GROUP -'));
    if (['ops', 'argon'].includes(id)) assert.ok(ops.includes('d /srv/synk-auto' + dir + ' synk-auto-spool -'));
    if (id === 'collect') assert.ok(collect.includes('\nd /srv/synk-auto' + dir + ' synk-auto-spool -\n'), dir);
  }
  const migrate = 'migrate_' + id + '_spool';
  assert.ok(src.includes('\n  ' + migrate + '\n') && src.includes(home));
  if (!linux) return;
  const root = temp(t), old = path.join(root, 'home/SYNK_보안/원장스풀'), box = path.join(root, 'data/ledger-spool-' + id);
  for (const sub of ['', 'deferred', 'quarantine']) {
    put(path.join(old, sub, 'seg-1.jsonl'), sub + 'ok');
    fs.mkdirSync(path.join(box, sub), { recursive: true });
  }
  put(path.join(box, 'seg-2.jsonl'), 'existing');
  const other = put(path.join(old, 'seg-2.jsonl'), 'old');
  fs.linkSync(put(path.join(old, 'private'), 'private'), path.join(old, 'seg-hard.jsonl'));
  fs.symlinkSync(other, path.join(old, 'seg-link.jsonl'));
  const functions = src.slice(src.indexOf('migrate_agent_spool()'), src.indexOf('# 폴더는 tmpfiles')).replace(home, '"$ROOT/home"');
  const r = spawnSync('bash', ['-c', [
    'set -eu', 'ROOT=$1', 'AGENT=agent', 'MAIL=synk-auto-mail', 'SPOOL_GROUP=synk-auto-spool',
    'runuser() { test "$2:$4" = ' + user + ':synk-auto-spool; shift 5; "$@"; }',
    functions,
    ...(id === 'mail' ? [] : ['id() { return 1; }', migrate, 'test ! -e "$ROOT/data/ledger-spool-' + id + '/seg-1.jsonl"']),
    'id() { test "$2" = ' + user + '; }', migrate, migrate, 'test "$AGENT" = agent',
  ].join('\n'), 'test', root], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  for (const sub of ['', 'deferred', 'quarantine']) {
    assert.equal(read(path.join(box, sub, 'seg-1.jsonl')), sub + 'ok');
    assert.equal(fs.existsSync(path.join(old, sub, 'seg-1.jsonl')), false);
  }
  assert.equal(read(other), 'old');
  assert.equal(read(path.join(box, 'seg-2.jsonl')), 'existing');
  assert.equal(fs.readdirSync(box).filter(x => /^seg-(hard|link)/.test(x)).length, 0);
}

for (const [id, user, home] of [['ops', 'synk-ops', '/var/lib/synk-ops'], ['argon', 'synk-argon-ultra', '/home/synk-argon-ultra'],
  ['mail', 'synk-auto-mail', '"/var/lib/$MAIL"'], ['collect', 'synk-collect', '/var/lib/synk-collect']]) {
  test('기존 ' + id + ' 홈 이관은 계정이 있어야 하며 이름 충돌, 하드링크, 심볼릭 링크를 그대로 둔다',
    t => checkMigration(t, id, user, home));
}

test('서버 앱 묶음만으로 작업 모듈을 열고 별도 희소 리포에서 게시 성과와 고유 판단 모듈을 읽는다', async t => {
  const dir = temp(t);
  const files = collectFiles();
  assert.deepEqual(files.filter(f => !f.startsWith('tools/서버자동화/')), ['tools/lib/원장스풀공유.mjs']);
  assert.ok(autoFiles().includes('tools/lib/원장스풀공유.mjs'));
  for (const f of JSON.parse(buildBundle(files)).files) put(path.join(dir, f.path), Buffer.from(f.b64, 'base64'));
  const installed = await import(pathToFileURL(path.join(dir, 'tools/서버자동화/lib/작업.mjs')));
  assert.equal(typeof installed.실행, 'function');
  const loaded = JSON.parse(cli(['-e', `
    for (const entry of ['게시성과', 'lib/게시성과고유진단', 'lib/판단모델연결', 'lib/판단모델']) require('./tools/' + entry + '.js');
    const files = Object.keys(require.cache).map(f => require('node:path').relative('.', f).split(require('node:path').sep).join('/'));
    console.log(JSON.stringify(files.filter(f => f.startsWith('tools/'))));
  `]));
  const checkout = path.join(dir, 'repo');
  for (const file of [...loaded, 'packages/motif/src/gate.mjs', 'packages/motif/src/constants.mjs']) {
    assert.ok(SPARSE.some(p => p === '/' + file || (p.endsWith('/') && ('/' + file).startsWith(p))), file);
    put(path.join(checkout, file), fs.readFileSync(path.join(repo, file)));
  }
  const p = policy(dir);
  const ledger = put(path.join(checkout, perf.LEDGER), JSON.stringify(pair) + '\n');
  const result = cli([path.join(checkout, 'tools/게시성과.js'), '--고유예측', '--장부', ledger, '--json'],
    { NODE_TEST_CONTEXT: '', SYNK_SOVEREIGN_ENGINE: 'on', SYNK_SOVEREIGN_MANIFEST_PATH: p.manifestPath, SYNK_SOVEREIGN_PACK_PATH: p.packPath });
  assert.equal(JSON.parse(result).matched, 1);
});

test('두 작업의 자식에게 경로가 전달되며 예외로 끝나도 자기 분할 파일을 공유한다', async t => {
  const root = temp(t);
  for (const [job, name] of [['post-perf', 'ops'], ['contest-elig', 'argon']]) {
    const box = path.join(root, 'ledger-spool-' + name);
    const env = { SYNK_OPS_ROOT: root, SYNK_OPS_ETC: path.join(root, 'etc'), SYNK_TIER4_SPOOL_DIR: box,
      SYNK_OPS_COLLECT_CONTEST: path.join(root, 'absent') };
    const p = 경로(env);
    for (const dir of [p.runs, p.etc, p.contest, p.repo, box]) fs.mkdirSync(dir, { recursive: true });
    put(path.join(p.inbox, 'post-perf-snapshot.json'), { checkedAt: new Date().toISOString(), channels: [], posts: [], snapshots: [], entries: [] });
    put(path.join(p.repo, 'docs/_ops/게시성과.jsonl'), '');
    const result = await 작업(job, {}, { env, p, log() {}, sync: () => ({ ok: true }), revert() {},
      run: async (_, args, opts) => {
        put(path.join(opts.env.SYNK_TIER4_SPOOL_DIR, 'seg-1-1.jsonl'), path.basename(args[0]));
        throw Error('test failure');
      } });
    assert.equal(result.끝코드, 1);
    const file = path.join(box, 'seg-1-1.jsonl');
    assert.equal(read(file), job === 'post-perf' ? '게시성과.js' : '공모자격.js');
    if (linux) assert.equal(fs.statSync(file).mode & 0o777, 0o660);
    const link = box + '-link';
    fs.symlinkSync(box, link, 'junction');
    for (const invalid of [box + '-absent', link, file]) {
      const logs = [], calls = [];
      const input = { ...env, SYNK_TIER4_SPOOL_DIR: invalid };
      await 작업(job, {}, { env: input, p, log: s => logs.push(s), sync: () => ({ ok: true }), revert() {},
        run: async (_, args, opts) => {
          calls.push(Object.hasOwn(opts.env, 'SYNK_TIER4_SPOOL_DIR'));
          throw Error('test failure');
        } });
      assert.deepEqual(calls, [false]);
      assert.equal(input.SYNK_TIER4_SPOOL_DIR, invalid);
      assert.ok(logs.some(s => s.includes('SYNK_TIER4_SPOOL_DIR') && s.includes('홈 스풀')));
      assert.ok(!logs.some(s => s.includes('원장 스풀 공유 실패')));
    }
  }
});

test('경로 인자를 빼도 공모 판정과 수동 제외, 게시 성과가 환경의 전용 칸에 남고 반환 전에 포집을 끝낸다', async t => {
  const root = temp(t), box = path.join(root, 'box');
  const env = { SYNK_TIER4_SPOOL_DIR: box, SYNK_SPOOL_IN_TEST: '1', SYNK_LEARNING_SPOOL_DIR: '',
    SYNK_TIER4_TRACE_V1: 'on', SYNK_AGENT_LOOP_V1: 'on', SYNK_CORTEX_NATIVE: 'off' };
  for (const [k, v] of Object.entries(env)) {
    const previous = process.env[k];
    process.env[k] = v;
    t.after(() => { if (previous === undefined) delete process.env[k]; else process.env[k] = previous; });
  }
  put(path.join(root, '신청자조건.json'), { schema: 'synk-applicant-v1', 만나이: 40, 사는곳: ['춘천'], 학생: false, 직장인: false, 사업자: false, 법인: false, 가지않는곳: [] });
  const flush = capture.flushLearningCaptures;
  let flushed = 0;
  t.mock.method(capture, 'flushLearningCaptures', async () => {
    await new Promise(resolve => setImmediate(resolve));
    await flush();
    flushed++;
  });
  const rows = () => fs.readdirSync(box).filter(n => /^seg-.*\.jsonl$/.test(n)).flatMap(n =>
    read(path.join(box, n)).trim().split('\n').map(line => JSON.parse(line)));
  const checked = await contest.자격확인(root, [{ 제목: '가상공모대회', 주소: 'https://private.example.kr/1' }], {
    useDecisionLayer: true, env: {}, fetchPage: async () => ({ 됨: true, 글: '<p>응모자격: 대한민국 국민 누구나 응모할 수 있습니다.</p>' }),
    첨부읽기: async () => ({ 글: '', 본: [] }), carbon: async () => { throw Error('unexpected'); },
  });
  assert.equal(flushed, 1);
  assert.equal(checked.l0, 1);
  assert.equal(rows()[0].provider, 'internal-contest-l0');
  const manual = contest.수동제외(root, '가상공모대회', '직접 제외');
  assert.equal(manual.by, '수동');
  await manual;
  assert.equal(flushed, 2);
  assert.equal((await contest.자격확인(path.join(root, 'absent'), [])).checked, 0);
  assert.equal(flushed, 3);
  await perf.성과보상포집({ kind: '판정', post: 'yt:id', point: '72h', multiple: { value: 2 }, platform: 'youtube', format: 'youtube-shorts' });
  assert.deepEqual(rows().map(r => r.source).sort(), ['contest_l0_eligibility', 'contest_manual_exclude', 'post_perf']);
  assert.doesNotMatch(JSON.stringify(rows()), /가상공모대회|직접 제외|private\.example/);
});

const task = 'marketing.post_perf.ad_watch_72h';
const pair = { platform: 'youtube', format: 'youtube-shorts' };
const choices = ['poor', 'fair', 'good'];
function policy(root, now = Date.now(), horizon = 'ad_watch_72h') {
  const manifestPath = path.join(root, 'manifest.json'), packPath = path.join(root, 'pack.json');
  const stateFile = path.join(root, 'state', 'seen.json');
  const rule = { ...bridge.sovereignInput(task, { ...pair, horizon }, 'choice', choices),
    outcome: 'GRADUATED', promotable: true, label: 'good', confidence: 0.91 };
  const pack = { schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', promotable: true, rules: [rule] };
  const bytes = JSON.stringify(pack, null, 2) + '\n';
  const model = { model_id: 'synk-taste-1-pack-v1', role: 'SYNK-Taste-1', engine_family: 'SYNK_TASTE', task_role: 'taste',
    effective_retrain_due_at: new Date(now + 8 * day).toISOString(), artifact_sha256: hash(bytes) };
  const manifest = { schema: 'synk-sovereign-manifest/v1', syncedAt: now, models: [model] };
  put(packPath, bytes);
  put(manifestPath, manifest);
  return { manifestPath, packPath, stateFile, manifest, model, pack, bytes, now: new Date(now) };
}

test('고유 예측은 닫힌 값만 한 번씩 보내고 외부 공급자, 낮은 신뢰도와 예외를 제외한다', async () => {
  const calls = [];
  const 연결 = { tryDecideChoice: async input => {
    calls.push(input);
    return { ok: true, provider: 'synk-sovereign', choice: 'fair', confidence: 0.85 };
  } };
  const summary = await forecast.요약고유예측([pair, { ...pair, platform: ' YOUTUBE ' },
    { platform: 'naver-blog', format: 'naver-blog-post', post: 'naver-blog:private' },
    { platform: 'naver-blog', format: 'naver-blog-post' },
    { platform: 'personal input', format: 'secret' }, { kind: '화면', post: 'yt:id' }], { 연결, env: {} });
  assert.deepEqual([summary.checked, summary.matched, calls.length], [3, 3, 3]);
  assert.deepEqual(summary.items.map(x => [x.platform, x.format]),
    [['blog', 'naver-blog-post'], ['unknown', 'other'], ['youtube', 'youtube-shorts']]);
  for (const req of calls) {
    assert.deepEqual([req.provider, req.dataClass, req.allowPaid, req.choices], ['synk-sovereign', 'public_non_pii', false, choices]);
    assert.deepEqual(Object.keys(req.sovereignState).sort(), ['format', 'horizon', 'platform', 'task']);
    assert.equal(req.sovereignState.task, task);
    assert.equal(req.sovereignState.horizon, '72h');
  }
  assert.doesNotMatch(JSON.stringify(calls), /personal input|secret|private/);
  const all = await forecast.요약고유예측([], { 전체형식: true, 연결 });
  assert.deepEqual([all.checked, all.matched, new Set(all.items.map(x => x.format)).size], [12, 12, 12]);
  for (const patch of [{ ok: false }, { provider: 'gemini' }, { choice: 'pass' }, { confidence: 0.69 }, { confidence: NaN }, null]) {
    const answer = await forecast.예상등급({ ...pair, 연결: { tryDecideChoice: async () => {
      if (!patch) throw Error('offline');
      return { ok: true, provider: 'synk-sovereign', choice: 'fair', confidence: 1, ...patch };
    } } });
    assert.equal(answer.fallback, true);
    assert.ok(answer.reason);
  }
});

test('원장 AD_WATCH_72H로 만든 졸업 규칙을 72h 조회에서 정확히 한 건만 매칭한다', t => {
  const { pack } = policy(temp(t), Date.now(), 'AD_WATCH_72H');
  const [rule] = pack.rules;
  assert.equal(JSON.parse(rule.featureKey).horizon, 'ad_watch_72h');
  const req = { sovereignState: { task, ...pair, horizon: '72h' },
    questions: { decision: { type: 'choice', criteria: Object.fromEntries(choices.map(k => [k, k])) } } };
  assert.deepEqual(bridge.evaluateSovereignPack(pack, req), {
    answers: { decision: { type: 'choice', choice: 'good', confidence: 0.91 } },
  });
  assert.equal(bridge.evaluateSovereignPack(pack, { ...req, sovereignState: { ...req.sovereignState, format: 'youtube-video' } }), null);
  const duplicate = { ...rule, ...bridge.sovereignInput(task, req.sovereignState, 'choice', choices) };
  assert.equal(bridge.evaluateSovereignPack({ ...pack, rules: [rule, duplicate] }, req), null);
});

test('실제 연결기로 발행 형식과 72h 규칙을 읽으며 미졸업, 해시 오류, TTL 만료와 재학습 만료 시 외부 호출이 없다', async t => {
  const root = temp(t);
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('external'); });
  for (const horizon of ['72h', 'ad_watch_72h']) {
    const { manifest, bytes, model } = policy(root, Date.now(), horizon);
    const 연결 = { tryDecideChoice: input => bridge.tryDecideChoice({ ...input, sovereignManifest: manifest, sovereignPack: bytes }) };
    const item = await forecast.예상등급({ ...pair, 연결 });
    assert.deepEqual(item, { ok: true, provider: 'synk-sovereign', verdict: 'good', confidence: 0.91, ...pair, horizon: '72h' });
    if (horizon === 'ad_watch_72h') {
      const durations = [];
      for (let i = 0; i < 101; i++) {
        const start = performance.now();
        const match = await forecast.예상등급({ ...pair, 연결 });
        durations.push(performance.now() - start);
        assert.equal(match.verdict, 'good');
      }
      t.diagnostic('SYNK-Taste-1 합성 정책팩 101회 매칭 중앙값 ' + durations.sort((a, b) => a - b)[50].toFixed(3) + 'ms');
    }
    const summary = await forecast.요약고유예측([pair, { ...pair, format: 'youtube-video' }], { 연결 });
    assert.deepEqual(summary, { checked: 2, matched: 1, items: [item] });
    const options = { ledger: [], now: manifest.syncedAt };
    const before = perf.summarize(options);
    assert.equal(forecast.고유예측마크다운({ items: [] }), '');
    assert.deepEqual(Buffer.from(perf.summarize({ ...options, sovereignForecast: { items: [] } })), Buffer.from(before));
    const md = perf.summarize({ ...options, sovereignForecast: summary });
    assert.ok(md.startsWith(before));
    assert.match(md, /## 고유 엔진 형식별 예상 반응 \(SYNK-Taste-1\)/);
    assert.match(md, /\| youtube \| youtube-shorts \| good \| 91% \|\n$/);
    for (const change of [{ models: [] }, { syncedAt: Date.now() - day - 1 },
      { models: [{ ...model, artifact_sha256: '0'.repeat(64) }] }, { models: [{ ...model, effective_retrain_due_at: new Date(0).toISOString() }] }]) {
      const old = { ...manifest };
      Object.assign(manifest, change);
      const result = await forecast.예상등급({ ...pair, 연결, env: { GEMINI_API_KEY: 'test' } });
      assert.ok(!result.ok && result.fallback);
      Object.assign(manifest, old);
    }
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('요약 생성 시 예측 조회 실패는 기존 보고서를 그대로 두고 매칭되면 표를 한 번 덧붙인다', async t => {
  const dir = temp(t), now = Date.now();
  const options = { 저장소: dir, 요약: true };
  const ledger = [pair];
  put(path.join(dir, perf.LEDGER), JSON.stringify(pair) + '\n');
  const before = perf.summarize({ ledger, now });
  const lookup = t.mock.method(forecast, '요약고유예측', async () => { throw Error('offline'); });
  assert.equal((await perf.run(options, { now })).요약, before);
  const summary = { items: [{ ...pair, verdict: 'good', confidence: 0.91 }] };
  lookup.mock.mockImplementation(async () => summary);
  const report = await perf.run(options, { now });
  assert.equal(report.요약, before + '\n' + forecast.고유예측마크다운(summary) + '\n');
  assert.deepEqual(lookup.mock.calls.map(call => call.arguments[0]), [ledger, ledger]);
});

test('판정이 있는 장부도 --전체형식으로 12가지 형식을 모두 조회하고 장부의 다른 조합을 보존한다', async t => {
  const dir = temp(t);
  const { manifestPath, packPath } = policy(dir);
  const row = { kind: '판정', ...pair };
  const file = put(path.join(dir, 'ledger.jsonl'), JSON.stringify(row) + '\n');
  const all = JSON.parse(cli(['tools/게시성과.js', '--고유예측', '--장부', file, '--전체형식', '--json'],
    { HOME: dir, USERPROFILE: dir, NODE_TEST_CONTEXT: '', SYNK_SOVEREIGN_ENGINE: 'on',
      SYNK_SOVEREIGN_MANIFEST_PATH: manifestPath, SYNK_SOVEREIGN_PACK_PATH: packPath }));
  assert.deepEqual([all.checked, all.matched, all.items[0].format], [12, 1, pair.format]);
  const calls = [];
  const 연결 = { tryDecideChoice: async ({ sovereignState }) => { calls.push(sovereignState.format); } };
  await forecast.요약고유예측([row, row, { ...row, format: 'other' }], { 전체형식: true, 연결 });
  assert.deepEqual(calls.sort(), [...capture.postRewardFormats, 'other'].sort());
});

test('게시성과 CLI는 주입한 정책팩으로 장부만 읽고 JSON과 마크다운을 출력한다', t => {
  const dir = temp(t);
  const { manifestPath, packPath } = policy(dir);
  const file = put(path.join(dir, 'ledger.jsonl'), JSON.stringify(pair) + '\n' + JSON.stringify(pair) + '\n');
  const env = { HOME: dir, USERPROFILE: dir, NODE_TEST_CONTEXT: '', SYNK_SOVEREIGN_ENGINE: 'on',
    SYNK_SOVEREIGN_MANIFEST_PATH: manifestPath, SYNK_SOVEREIGN_PACK_PATH: packPath };
  const args = ['tools/게시성과.js', '--고유예측', '--장부', file];
  const actual = JSON.parse(cli([...args, '--json'], env));
  assert.deepEqual([actual.ok, actual.horizon, actual.checked, actual.matched, actual.items[0]?.verdict], [true, '72h', 1, 1, 'good']);
  assert.match(cli(args, env), /플랫폼 \| 형식 \| 72시간 예상 \| 신뢰도/);
  fs.unlinkSync(manifestPath);
  assert.equal(cli(args, env), '활성 SYNK-Taste-1 규칙 없음 (확인 1개 형식)');
  put(file, '');
  assert.deepEqual(JSON.parse(cli([...args, '--전체형식', '--json'], env)), { ok: true, horizon: '72h', checked: 12, matched: 0, items: [] });
});

function morningOptions(dir, now) {
  const checkedAt = now.toISOString();
  const backupHealthFile = put(path.join(dir, 'backup.json'), { schemaVersion: 1, checkedAt,
    components: ['server', 'onedrive'].map(id => ({ id, label: id, status: 'healthy', lastSuccessAt: checkedAt, codes: [] })) });
  const opsStatusFile = put(path.join(dir, 'ops.json'), { schemaVersion: 1, checkedAt, state: 'ok', behind: 0, unpushed: [], head: 'abc1234' });
  return { now, backupHealthFile, opsStatusFile, 점검방: path.join(dir, 'morning'), gitLockLogFile: path.join(dir, 'lock.jsonl'),
    uptimeSeconds: 7200, skipFieldNoteArchive: true, skipTempSweep: true, skipWorkflowBoardSync: true,
    staleWorktreesCheck: () => [], docHealthCheck: () => [], fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
    실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
    readSnsRemote: async () => ({ appRunning: true, connections: [{ platform: 'youtube', state: 'connected', checkedAt }],
      inbox: [], jobs: { total: 2, overdue: 0, recentFailed: 0 } }) };
}

test('매니페스트와 정책팩 중 한쪽만 남으면 즉시 경고한다', t => {
  for (const missing of ['manifestPath', 'packPath']) {
    const p = policy(temp(t));
    fs.unlinkSync(p[missing]);
    const result = health.고유엔진건강점검({ ...p, persist: true });
    assert.deepEqual([result.ok, result.status, result.newlyActivated], [false, 'attention', false]);
    assert.deepEqual(result.issues, ['고유 엔진 매니페스트 또는 정책팩 한쪽 누락']);
    assert.ok(!fs.existsSync(p.stateFile));
  }
});

test('점검은 모델에 해당하는 승격 가능 졸업 규칙만 세고 0건이라도 해시와 기한을 점검한다', t => {
  const p = policy(temp(t));
  const [rule] = p.pack.rules;
  const excluded = [null, { ...rule, outcome: 'CANDIDATE' }, { ...rule, promotable: false }, { ...rule, engine: 'other' }];
  function check(rules, promotable = true, patch = {}) {
    const bytes = JSON.stringify({ ...p.pack, rules, promotable });
    put(p.packPath, bytes);
    put(p.manifestPath, { ...p.manifest, models: [{ ...p.model, artifact_sha256: hash(bytes) }], ...patch });
    const r = health.고유엔진건강점검(p);
    return [r.status, r.activeRules, r.newlyActivated];
  }
  assert.deepEqual(check([...excluded, rule]), ['active', 1, true]);
  assert.deepEqual(check(excluded), ['idle', 0, false]);
  assert.deepEqual(check([rule], false), ['idle', 0, false]);
  assert.deepEqual(check([], true, { syncedAt: +p.now - day - 1 }), ['attention', 0, false]);
  assert.deepEqual(check([], true, { models: [p.model] }), ['attention', 0, false]);
});

test('시험에서 경로를 주지 않으면 홈의 고유 엔진 파일을 읽거나 쓰지 않는다', async t => {
  const dir = temp(t);
  assert.ok(process.env.NODE_TEST_CONTEXT);
  const stat = t.mock.method(fs, 'lstatSync');
  const result = await morning.실행({ ...morningOptions(dir, new Date()), sender: async () => ({ ok: true }) });
  assert.deepEqual(result.sovereign, { ok: true, status: 'skipped', activeModels: 0, activeRules: 0, models: [], issues: [], newlyActivated: false });
  assert.ok(!stat.mock.calls.some(c => path.basename(String(c.arguments[0])).startsWith('고유엔진_')));
});

test('전송 실패, 예외, 본문에서 잘린 활성 알림은 다음 발송 성공 전까지 저장하지 않는다', async t => {
  const dir = temp(t), p = policy(dir);
  const run = (i, sender, extra = {}) => morning.실행({ ...morningOptions(dir, new Date(+p.now + day * i)),
    sovereignManifestPath: p.manifestPath, sovereignPackPath: p.packPath, sovereignStateFile: p.stateFile,
    sender, ...extra });
  const send = async () => ({ ok: true });
  for (const [i, sender] of [async () => ({ ok: false }), async () => { throw Error('offline'); }].entries()) {
    const result = await run(i, sender);
    assert.equal(result.status, 'failed');
    assert.ok(result.sovereign.newlyActivated && !fs.existsSync(p.stateFile));
    assert.equal((await run(i, send)).status, 'already_claimed');
    assert.ok(!fs.existsSync(p.stateFile));
  }
  put(p.manifestPath, { ...p.manifest, syncedAt: +p.now + 2 * day });
  const cut = await run(2, send, { outreachCheck: () => ({
    이벤트들: Array.from({ length: 8 }, (_, i) => ({ id: 'priority-' + i, title: '우선 알림', needs_attention: true })),
  }) });
  assert.ok(cut.sent && cut.sovereign.newlyActivated && !cut.shownIds.includes('sovereign-activated'));
  assert.ok(!fs.existsSync(p.stateFile));
  const success = await run(3, async () => {
    assert.ok(!fs.existsSync(p.stateFile));
    return { ok: true };
  });
  assert.ok(success.sent && success.shownIds.includes('sovereign-activated'));
  assert.deepEqual(JSON.parse(read(p.stateFile)), { modelIds: [p.model.model_id], activeRules: 1 });
});

test('아침 점검은 미설치와 미졸업 때 조용하고, 최초 활성 때만 한 번 알린다', async t => {
  const dir = temp(t), p = policy(dir);
  const sent = [];
  const options = { ...morningOptions(dir, p.now), sovereignManifestPath: p.manifestPath,
    sovereignPackPath: p.packPath, sovereignStateFile: p.stateFile,
    sender: async (_, text) => { sent.push(text); return { ok: true, message_id: 'test' }; } };
  fs.unlinkSync(p.manifestPath);
  fs.unlinkSync(p.packPath);
  const missing = await morning.실행(options);
  assert.deepEqual(missing.sovereign, { ok: true, status: 'missing', activeModels: 0, activeRules: 0, models: [], issues: [], newlyActivated: false });
  assert.equal(missing.counts.attention, 0);
  put(p.manifestPath, { ...p.manifest, syncedAt: 0, models: [] });
  put(p.packPath, { ...p.pack, rules: [] });
  const idle = await morning.실행(options);
  assert.deepEqual([idle.sovereign.status, idle.counts.attention, sent.length], ['idle', 0, 0]);
  put(p.manifestPath, p.manifest);
  put(p.packPath, p.bytes);
  const dry = await morning.실행({ ...options, dryRun: true });
  assert.ok(dry.sovereign.newlyActivated && !fs.existsSync(p.stateFile));
  const first = await morning.실행(options);
  assert.deepEqual([first.sovereign.status, first.sovereign.newlyActivated, first.counts.attention], ['active', true, 1]);
  assert.match(sent[0], /SYNK 고유 엔진 활성: 1개 모델, 1개 규칙 적용 중/);
  assert.deepEqual(JSON.parse(read(p.stateFile)), { modelIds: [p.model.model_id], activeRules: 1 });
  const again = await morning.실행(options);
  assert.deepEqual([again.sovereign.newlyActivated, again.counts.attention, sent.length], [false, 0, 1]);
  put(p.stateFile, { modelIds: [p.model.model_id], activeRules: 2 });
  assert.equal(health.고유엔진건강점검(p).newlyActivated, true);
  for (const [flag, delta, patch] of [
    ['stale', day + 1, {}],
    ['expiredRetrain', 8 * day, { syncedAt: +p.now + 8 * day }],
    ['hashMismatch', 0, { models: [p.model, { ...p.model, model_id: 'second', artifact_sha256: '0'.repeat(64) }] }],
  ]) {
    put(p.manifestPath, { ...p.manifest, ...patch });
    const result = await morning.실행({ ...options, ...morningOptions(dir, new Date(+p.now + delta)), dryRun: true });
    assert.deepEqual([result.sovereign.ok, result.sovereign.status, result.sovereign[flag]], [false, 'attention', true]);
    assert.deepEqual(result.attentionIds, ['sovereign-health']);
    assert.match(result.text, /SYNK 고유 엔진 점검 필요/);
  }
});

test('점검은 빈 모델 목록에서도 정책팩 손상과 경로 링크를 거절하고 원본을 바꾸지 않는다', t => {
  const p = policy(temp(t));
  const check = opts => health.고유엔진건강점검({ ...p, persist: true, ...opts });
  assert.equal(check({ now: new Date(+p.now + day) }).status, 'active');
  assert.equal(read(p.packPath), p.bytes);
  assert.equal(check({ stateFile: p.packPath }).status, 'attention');
  put(p.manifestPath, { ...p.manifest, models: [] });
  for (const data of ['{', { schema: 'wrong', rules: [] }, { ...p.pack, rules: {} }]) {
    put(p.packPath, data);
    assert.deepEqual(check().issues, ['고유 엔진 매니페스트 또는 정책팩 손상']);
  }
  if (linux) {
    fs.unlinkSync(p.packPath);
    fs.symlinkSync(put(p.packPath + '.real', p.bytes), p.packPath);
    assert.equal(check().status, 'attention');
    const link = p.packPath + '.dir';
    fs.symlinkSync(path.dirname(p.packPath), link, 'dir');
    assert.equal(check({ packPath: p.packPath + '.real', manifestPath: path.join(link, 'manifest.json') }).status, 'attention');
  }
});

test('회사 백업 코드는 읽기만 하고 미연결 0건, 연결, 미제공을 집계와 은퇴 판정에서 구별한다', async t => {
  const dir = temp(t), file = path.join(dir, 'daily.json');
  const backup = path.join(dir, 'backup-media.py');
  const bridgeFile = put(path.join(dir, 'bridge.py'), 'def read_evidence(): return []\n');
  const now = Date.parse('2026-12-16T00:00:00Z');
  const reader = { query: async () => [{ status: { tables: [{ started_at: new Date(now).toISOString() }] } }] };
  const run = async (role, source) => {
    assert.equal(role, 'primary');
    const code = source.replace('/etc/synk/company.env', path.join(dir, 'absent').replaceAll('\\', '/'))
      .replace('/opt/synk/company-dr/bridge.py', bridgeFile.replaceAll('\\', '/'))
      .replace('/opt/synk/current/docs/마케팅/온라인마케팅지도/engagement/company/deploy/backup-media.py', backup.replaceAll('\\', '/'));
    const r = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-B', '-X', 'utf8', '-c', code],
      { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const autoFile = put(path.join(dir, 'auto.json'), [{ source: sources[1], date: '2026-12-15', coveredSeconds: 86400, native: 2, fallback: 0 }]);
  const companyFile = path.join(dir, 'company.json');
  const collect = async (value, wired, count) => {
    put(companyFile, value);
    const result = await collectEvidence({ file, now, reader, pcDir: dir, probe() {}, autoFile, companyFile });
    const saved = JSON.parse(read(file));
    assert.deepEqual(result.diagnostics, { companyDrDeployWired: wired, companyDrEvidenceCount: count });
    assert.deepEqual(result.issues, []);
    assert.deepEqual(saved.lastIssues, []);
    assert.deepEqual(saved.diagnostics, result.diagnostics);
    assert.deepEqual(parseEvidence(saved), { evidence: result.evidence, logWindows: result.logWindows });
  };
  assert.equal((await companyExport(run)).deployWired, null);
  const record = { source: sources[2], date: '2026-12-15', coveredSeconds: 86400, native: 1, fallback: 0 };
  await collect([record], null, 1);
  put(backup, 'raise AssertionError("never execute")\n');
  await collect(await companyExport(run), false, 0);
  assert.equal(JSON.parse(read(file)).evidence.filter(r => r.source === sources[2]).length, 1);
  const output = spawnSync(process.execPath, ['tools/폴백관측집계.mjs', '--json'], { cwd: repo, encoding: 'utf8',
    env: { ...process.env, USERPROFILE: dir, HOME: dir, NODE_TEST_CONTEXT: 'test', DRAMA_PILOT_PROJECT_REF: 'offline-test',
      SYNK_AUTO_WAL_EXPORT: autoFile, SYNK_COMPANY_DR_EXPORT: companyFile, SYNK_CORTEX_TELEMETRY_DIR: '' } });
  const report = JSON.parse(output.stdout);
  assert.deepEqual(report.diagnostics, { companyDrDeployWired: false, companyDrEvidenceCount: 0 });
  assert.ok(!report.issues.includes(sources[2]));
  assert.equal(output.status, report.issues.length ? 1 : 0);
  put(backup, 'import company_dr\n');
  await collect(await companyExport(run), true, 0);
});
