'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Worker } = require('node:worker_threads');
const { once } = require('node:events');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createStore, MAX_BYTES } = require('../src/office-market-demand-store.cjs');

const modulePath = require.resolve('../src/office-market-demand-store.cjs');
const member = 'member_office_a';
const other = 'member_office_b';
const validate = value => value.version === 1 && Number.isSafeInteger(value.count);
const snapshot = (count = 1, owner = member) => ({ version: 1, member: owner, count });
const increment = prior => snapshot((prior?.count ?? 0) + 1);
const code = name => ({ code: name });
const accountDir = (root, id = member) => path.join(root, createHash('sha256').update(id).digest('hex'));
const revision = (root, n) => path.join(accountDir(root), 'revision-' + String(n).padStart(16, '0'));
const primary = (root, n) => path.join(revision(root, n), 'snapshot.json');
const backup = (root, n) => path.join(revision(root, n), 'backup.json');
const files = ['backup.json', 'sha256.txt', 'snapshot.json'];

async function replacePrimaryAndFingerprint(root, n, bytes) {
  await fs.writeFile(primary(root, n), bytes);
  const manifest = path.join(revision(root, n), 'sha256.txt');
  const backupHash = (await fs.readFile(manifest, 'utf8')).split('\n')[1];
  await fs.writeFile(manifest, createHash('sha256').update(bytes).digest('hex') + '\n' + backupHash);
}

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(__dirname, '.market-demand-store-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'data');
  return { dir, root, store: createStore(root, validate) };
}

test('저장소는 절대 경로와 스키마 검사를 요구한다', () => {
  assert.throws(() => createStore('relative', validate), TypeError);
  assert.throws(() => createStore(__dirname), TypeError);
});

test('새 회원 읽기는 빈 결과만 주고 파일을 만들지 않는다', async t => {
  const { root, store } = await fixture(t);
  assert.equal(await store.load(member), null);
  await assert.rejects(fs.access(root), code('ENOENT'));
});

test('경로 구분자, 다른 자료형, 길이 범위 밖 회원은 읽기와 쓰기 모두 거절한다', async t => {
  const { store } = await fixture(t);
  for (const id of ['../member_office_a', 'x/yabcde', 'D:\\member', 'member_\nA', 'A'.repeat(81), 'short', 12345678, null]) {
    await assert.rejects(store.load(id), code('ACCOUNT'));
    await assert.rejects(store.save(id, snapshot(1, id)), code('ACCOUNT'));
  }
});

test('사무실 계정 길이의 양쪽 끝과 허용된 문자를 보존한다', async t => {
  const { store } = await fixture(t);
  for (const id of ['aA9_-123', 'Z'.repeat(80)]) {
    await store.save(id, snapshot(1, id));
    assert.deepEqual(await store.load(id), snapshot(1, id));
  }
});

test('저장한 뒤 새 인스턴스에서 같은 회원 보고서를 읽는다', async t => {
  const { root, store } = await fixture(t);
  const result = await store.save(member, snapshot());
  result.count = 99;
  assert.deepEqual(await createStore(root, validate).load(member), snapshot());
});

test('Windows에서도 대소문자만 다른 두 회원의 보고서는 다른 폴더에 저장한다', async t => {
  const { root, store } = await fixture(t);
  const upper = member.toUpperCase();
  await Promise.all([store.save(member, snapshot(1)), store.save(upper, snapshot(2, upper))]);
  assert.deepEqual(await store.load(member), snapshot(1));
  assert.deepEqual(await store.load(upper), snapshot(2, upper));
  assert.equal((await fs.readdir(root)).length, 2);
});

test('다른 회원 소유 보고서를 덮어쓰거나 새 회원에게 돌려주지 않는다', async t => {
  const { store } = await fixture(t);
  await store.save(member, snapshot());
  await assert.rejects(store.save(member, snapshot(2, other)), code('SNAPSHOT_INVALID'));
  assert.deepEqual(await store.load(member), snapshot());
  assert.equal(await store.load(other), null);
});

test('스키마가 깨졌거나 JSON 직렬화한 뒤 소유자가 달라지면 이전 저장을 유지한다', async t => {
  const { store } = await fixture(t);
  await store.save(member, snapshot());
  await assert.rejects(store.save(member, { ...snapshot(), version: 2 }), code('SNAPSHOT_INVALID'));
  await assert.rejects(store.save(member, { ...snapshot(), toJSON: () => snapshot(2, other) }), code('SNAPSHOT_INVALID'));
  assert.deepEqual(await store.load(member), snapshot());
});

test('동기 계산이 실패해도 다음 조사가 이전 정상값에서 이어진다', async t => {
  const { store } = await fixture(t);
  await store.save(member, snapshot());
  await assert.rejects(store.update(member, () => { throw new Error('fixture'); }), /fixture/);
  assert.deepEqual(await store.update(member, increment), snapshot(2));
});

test('문자 수가 적어도 UTF-8 바이트 제한을 넘으면 저장하지 않는다', async t => {
  const { store } = await fixture(t);
  const value = { ...snapshot(), note: '수'.repeat(Math.ceil(MAX_BYTES / 3)) };
  await assert.rejects(store.save(member, value), code('SNAPSHOT_TOO_LARGE'));
  assert.equal(await store.load(member), null);
});

test('첫 조사 원본을 읽을 수 없으면 복제본에서 파일을 복구한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(5));
  await fs.writeFile(primary(root, 1), '{"');
  assert.deepEqual(await store.load(member), snapshot(5));
  assert.deepEqual(JSON.parse(await fs.readFile(primary(root, 1), 'utf8')), snapshot(5));
});

test('새 보고서 원본이 사라졌을 때 직전 정상 조사를 복구하고 다시 갱신한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(7));
  await store.save(member, snapshot(10));
  await fs.rm(primary(root, 2));
  assert.deepEqual(await store.load(member), snapshot(7));
  assert.deepEqual(await store.update(member, increment), snapshot(8));
  assert.deepEqual(JSON.parse(await fs.readFile(backup(root, 3), 'utf8')), snapshot(7));
});

test('직전 조사로 복구해도 이미 발행한 세대 번호를 새 조사에 재사용하지 않는다', async t => {
  const { root, store } = await fixture(t);
  const build = (previous, nextRevision) => ({ ...increment(previous), revision: nextRevision });
  assert.equal((await store.update(member, build)).revision, 1);
  assert.equal((await store.update(member, build)).revision, 2);
  await fs.writeFile(primary(root, 2), 'broken');
  const result = await store.update(member, (previous, nextRevision) => {
    assert.equal(previous.revision, 1);
    return build(previous, nextRevision);
  });
  assert.equal(result.revision, 3);
  assert.equal(result.count, 2);
});

test('새 세대 번호가 안전한 정수 범위를 넘으면 계산 전에 중단한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await fs.rename(revision(root, 1), revision(root, Number.MAX_SAFE_INTEGER));
  await assert.rejects(store.update(member, () => assert.fail('unexpected build')), code('SNAPSHOT_LIMIT'));
});

test('원본이 JSON이어도 다른 회원 내용이면 정상 백업으로 복구한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await replacePrimaryAndFingerprint(root, 1, JSON.stringify(snapshot(22, other)));
  assert.deepEqual(await store.load(member), snapshot());
});

test('손상된 UTF-8을 대체 문자로 살려서 정상 자료로 채택하지 않는다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  const bytes = Buffer.concat([Buffer.from('{"note":"'), Buffer.from([0xff]), Buffer.from('",' + JSON.stringify(snapshot(8)).slice(1))]);
  await replacePrimaryAndFingerprint(root, 1, bytes);
  assert.deepEqual(await store.load(member), snapshot());
});

test('형식이 정상이어도 저장 뒤 숫자가 바뀐 원본은 지문으로 검출한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(42));
  await fs.writeFile(primary(root, 1), JSON.stringify(snapshot(43)));
  assert.deepEqual(await store.load(member), snapshot(42));
  assert.deepEqual(JSON.parse(await fs.readFile(primary(root, 1), 'utf8')), snapshot(42));
});

test('최신 세대의 지문 파일이 손상되면 직전 세대의 지문으로 확인한 자료를 돌려준다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(1));
  await store.save(member, snapshot(2));
  await fs.writeFile(path.join(revision(root, 2), 'sha256.txt'), 'partial checksum');
  assert.deepEqual(await store.load(member), snapshot(1));
});

test('디스크에서 한도를 넘는 원본은 백업으로 되살린다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await fs.truncate(primary(root, 1), MAX_BYTES + 1);
  assert.deepEqual(await store.load(member), snapshot());
  assert.ok((await fs.stat(primary(root, 1))).size < MAX_BYTES);
});

test('최신 원본과 백업이 모두 깨져도 직전 세대를 읽고 손상본 둘은 보존한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await store.save(member, snapshot(12));
  await fs.writeFile(primary(root, 2), 'damaged-a');
  await fs.writeFile(backup(root, 2), 'damaged-b');
  assert.deepEqual(await store.load(member), snapshot());
  assert.equal(await fs.readFile(primary(root, 2), 'utf8'), 'damaged-a');
  assert.equal(await fs.readFile(backup(root, 2), 'utf8'), 'damaged-b');
  assert.deepEqual(await store.update(member, increment), snapshot(2));
});

test('유효한 사본이 하나도 없으면 읽기와 갱신을 멈추고 깨진 파일을 보존한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await fs.writeFile(primary(root, 1), '{');
  await fs.writeFile(backup(root, 1), 'null');
  await assert.rejects(store.load(member), code('SNAPSHOT_CORRUPT'));
  await assert.rejects(store.save(member, snapshot(99)), code('SNAPSHOT_CORRUPT'));
  assert.equal(await fs.readFile(primary(root, 1), 'utf8'), '{');
  assert.equal(await fs.readFile(backup(root, 1), 'utf8'), 'null');
});

// 검수 P2-4: 정상 사본이 하나도 없으면 손상본을 격리하고 새로 시작할 길이 있어야 한다.
async function damageAll(root, n) {
  await fs.writeFile(primary(root, n), '{');
  await fs.writeFile(backup(root, n), 'null');
}
const numbered = (previous, nextRevision) => ({ ...increment(previous), revision: nextRevision });

test('정상 사본이 없을 때 복구하면 손상본을 격리 폴더에 그대로 두고 새 조사를 다음 번호로 저장한다', async t => {
  const { root, store } = await fixture(t);
  await store.update(member, numbered);
  await damageAll(root, 1);
  await assert.rejects(store.load(member), code('SNAPSHOT_CORRUPT'));
  await assert.rejects(store.update(member, numbered), code('SNAPSHOT_CORRUPT'));
  const { recovered, quarantine } = await store.recoverCorrupt(member);
  assert.equal(recovered, true);
  assert.equal(path.dirname(quarantine), accountDir(root));
  const kept = path.join(quarantine, path.basename(revision(root, 1)));
  assert.deepEqual((await fs.readdir(kept)).sort(), files);
  assert.equal(await fs.readFile(path.join(kept, 'snapshot.json'), 'utf8'), '{');
  assert.equal(await fs.readFile(path.join(kept, 'backup.json'), 'utf8'), 'null');
  assert.equal(await store.load(member), null);
  const fresh = await store.update(member, (previous, nextRevision) => {
    assert.equal(previous, null);
    return numbered(previous, nextRevision);
  });
  assert.deepEqual([fresh.count, fresh.revision], [1, 2]);
  assert.deepEqual(await createStore(root, validate).load(member), fresh);
  await store.update(member, numbered);
  await store.update(member, numbered);
  assert.deepEqual((await createStore(root, validate).load(member)).revision, 4);
  assert.equal(await fs.readFile(path.join(kept, 'snapshot.json'), 'utf8'), '{');
});

test('여러 세대가 모두 깨져도 격리 뒤 이미 발행한 가장 큰 번호를 다시 쓰지 않는다', async t => {
  const { root, store } = await fixture(t);
  await store.update(member, numbered);
  await store.update(member, numbered);
  await damageAll(root, 1);
  await damageAll(root, 2);
  await assert.rejects(store.load(member), code('SNAPSHOT_CORRUPT'));
  const { quarantine } = await store.recoverCorrupt(member);
  assert.deepEqual((await fs.readdir(quarantine)).sort(), [path.basename(revision(root, 1)), path.basename(revision(root, 2))]);
  assert.equal((await store.update(member, numbered)).revision, 3);
});

test('격리 도중 끊겨 빈 세대가 없어도 다시 복구하면 격리한 번호 다음부터 이어진다', async t => {
  const { root, store } = await fixture(t);
  await store.update(member, numbered);
  await store.update(member, numbered);
  await damageAll(root, 2);
  await damageAll(root, 1);
  await store.recoverCorrupt(member);
  // Simulate an exit after the move and before the empty generation appeared.
  await fs.rm(revision(root, 2), { recursive: true });
  await assert.rejects(store.load(member), code('SNAPSHOT_CORRUPT'));
  assert.equal((await store.recoverCorrupt(member)).recovered, true);
  assert.equal(await store.load(member), null);
  assert.equal((await store.update(member, numbered)).revision, 3);
});

test('정상 사본이 있으면 복구 요청은 아무것도 옮기지 않는다', async t => {
  const { root, store } = await fixture(t);
  assert.deepEqual(await store.recoverCorrupt(member), { recovered: false, quarantine: null });
  await assert.rejects(fs.access(root), code('ENOENT'));
  await store.save(member, snapshot(1));
  await store.save(member, snapshot(2));
  await fs.writeFile(primary(root, 2), JSON.stringify(snapshot(3)));
  assert.deepEqual(await store.recoverCorrupt(member), { recovered: false, quarantine: null });
  // The backup of a generation is the verified survey it replaced.
  assert.deepEqual(await store.load(member), snapshot(1));
  await damageAll(root, 2);
  assert.deepEqual(await store.recoverCorrupt(member), { recovered: false, quarantine: null });
  assert.deepEqual(await store.load(member), snapshot(1));
  assert.deepEqual((await fs.readdir(accountDir(root))).sort(), [path.basename(revision(root, 1)), path.basename(revision(root, 2))]);
});

test('동시에 복구를 두 번 불러도 한 번만 격리하고 같은 회원 저장과 순서를 지킨다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(1));
  await damageAll(root, 1);
  const second = createStore(root, validate);
  const [a, b, saved] = await Promise.all([store.recoverCorrupt(member), second.recoverCorrupt(member),
    store.update(member, increment)]);
  assert.deepEqual([a.recovered, b.recovered], [true, false]);
  assert.deepEqual(saved, snapshot(1));
  assert.equal((await fs.readdir(accountDir(root))).filter(n => n.startsWith('.quarantine-')).length, 1);
});

test('복구 중 계정이 바뀌거나 파일 입출력 오류가 나면 손상본을 옮기지 않는다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await damageAll(root, 1);
  await assert.rejects(store.recoverCorrupt(member, () => false), code('AUTH_CHANGED'));
  let checks = 0;
  await assert.rejects(store.recoverCorrupt(member, () => ++checks === 1), code('AUTH_CHANGED'));
  assert.equal(await fs.readFile(primary(root, 1), 'utf8'), '{');
  await assert.rejects(store.recoverCorrupt('../member_office_a'), code('ACCOUNT'));
  await fs.rm(primary(root, 1));
  await fs.mkdir(primary(root, 1));
  await assert.rejects(store.recoverCorrupt(member), code('SNAPSHOT_PATH'));
  assert.equal((await fs.stat(primary(root, 1))).isDirectory(), true);
  assert.equal(await fs.readFile(backup(root, 1), 'utf8'), 'null');
});

test('저장 전 계정이 바뀌면 회원 폴더를 만들지 않는다', async t => {
  const { root, store } = await fixture(t);
  await assert.rejects(store.save(member, snapshot(), () => false), code('AUTH_CHANGED'));
  await assert.rejects(fs.access(root), code('ENOENT'));
});

test('계산 뒤 계정이 바뀌면 임시 세대도 공개하지 않는다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  let current = true;
  await assert.rejects(store.update(member, prior => {
    current = false;
    return increment(prior);
  }, () => current), code('AUTH_CHANGED'));
  assert.deepEqual(await store.load(member), snapshot());
  assert.deepEqual((await fs.readdir(revision(root, 1))).sort(), files);
});

test('백업으로 원본을 수리하기 직전에도 계정 전환을 확인한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await fs.writeFile(primary(root, 1), 'broken');
  let checks = 0;
  await assert.rejects(store.update(member, increment, () => ++checks === 1), code('AUTH_CHANGED'));
  assert.equal(await fs.readFile(primary(root, 1), 'utf8'), 'broken');
  assert.deepEqual((await fs.readdir(revision(root, 1))).sort(), files);
});

test('읽기 중 계정이 바뀌면 백업도 원본 자리에 쓰지 않는다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await fs.writeFile(primary(root, 1), 'broken');
  let checks = 0;
  await assert.rejects(store.load(member, () => ++checks === 1), code('AUTH_CHANGED'));
  assert.equal(await fs.readFile(primary(root, 1), 'utf8'), 'broken');
});

test('동시에 두 인스턴스로 실행해도 조사별 이전 값이 유실되지 않고 최근 두 세대를 남긴다', async t => {
  const { root, store } = await fixture(t);
  const second = createStore(root, validate);
  const results = await Promise.all(Array.from({ length: 14 }, (_, i) => (i % 2 ? second : store).update(member, increment)));
  assert.deepEqual(results.map(r => r.count), Array.from({ length: 14 }, (_, i) => i + 1));
  assert.deepEqual(await store.load(member), snapshot(14));
  assert.deepEqual((await fs.readdir(accountDir(root))).sort(), [path.basename(revision(root, 13)), path.basename(revision(root, 14))]);
});

test('이전 세대 두 개 이상 뒤처진 작성자도 최신 보고서에서 계산을 다시 한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(1));
  const gate = new SharedArrayBuffer(4);
  const worker = new Worker(`
    const { workerData, parentPort } = require('node:worker_threads');
    const { modulePath, member, root, gate } = workerData;
    const store = require(modulePath).createStore(root, v => Number.isSafeInteger(v.count));
    let tries = 0;
    store.update(member, previous => {
      if (++tries === 1) {
        parentPort.postMessage('selected');
        if (Atomics.wait(new Int32Array(gate), 0, 0, 10000) === 'timed-out') throw Error('timeout');
      }
      return { ...previous, count: previous.count + 1 };
    }).then(result => parentPort.postMessage({ count: result.count, tries }));
  `, { eval: true, workerData: { modulePath, root, member, gate } });
  t.after(() => worker.terminate());
  assert.deepEqual(await once(worker, 'message'), ['selected']);
  for (let i = 2; i <= 5; i++) await store.update(member, increment);
  const result = once(worker, 'message');
  Atomics.store(new Int32Array(gate), 0, 1);
  Atomics.notify(new Int32Array(gate), 0);
  assert.deepEqual(await result, [{ count: 6, tries: 2 }]);
  assert.deepEqual(await store.load(member), snapshot(6));
});

test('독립 Node 프로세스의 동시 조사도 세대 번호와 변화량 기준을 잃지 않는다', async t => {
  const { root, store } = await fixture(t);
  const script = `
    const [runner, root, member] = process.argv.slice(1);
    const store = require(runner).createStore(root, v => Number.isSafeInteger(v.count));
    (async () => {
      for (let i = 0; i < 5; i++) {
        await store.update(member, p => ({ version: 1, member, count: (p?.count ?? 0) + 1 }));
      }
    })().catch(err => { console.error(err); process.exitCode = 1; });
  `;
  const run = promisify(execFile);
  await Promise.all(Array.from({ length: 3 }, () => run(process.execPath, ['-e', script, modulePath, root, member],
    { cwd: __dirname, windowsHide: true, timeout: 30000 })));
  assert.deepEqual(await store.load(member), snapshot(15));
});

test('준비 중 남은 임시 폴더의 JSON은 조사 결과로 노출하지 않는다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  const stage = path.join(revision(root, 1), '.writing-interrupted');
  await fs.mkdir(stage);
  await fs.writeFile(path.join(stage, 'snapshot.json'), JSON.stringify(snapshot(88)));
  assert.deepEqual(await store.load(member), snapshot());
});

test('종료로 정리가 중단된 이전 세대는 다음 저장에서 지우고 다른 폴더는 보존한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  const retired = path.join(accountDir(root), '.retired-1a583e81-241b-48df-9c58-deadbeef0001');
  const unrelated = path.join(accountDir(root), '.retired-personal');
  await fs.mkdir(retired);
  await fs.writeFile(path.join(retired, 'snapshot.json'), 'old file');
  await fs.mkdir(unrelated);
  await store.update(member, increment);
  await assert.rejects(fs.access(retired), code('ENOENT'));
  assert.equal((await fs.stat(unrelated)).isDirectory(), true);
});

test('다른 회원 저장소를 가리키는 회원 폴더 연결은 읽기와 쓰기 모두 거절한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await fs.symlink(accountDir(root), accountDir(root, other), 'junction');
  await assert.rejects(store.load(other), code('SNAPSHOT_PATH'));
  await assert.rejects(store.save(other, snapshot(2, other)), code('SNAPSHOT_PATH'));
  assert.deepEqual(await store.load(member), snapshot());
});

test('최신 파일 자리에 폴더가 생겨도 파일 입출력 오류를 일반 손상으로 취급하지 않는다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await fs.rm(primary(root, 1));
  await fs.mkdir(primary(root, 1));
  await assert.rejects(store.update(member, increment), code('SNAPSHOT_PATH'));
  assert.equal((await fs.stat(primary(root, 1))).isDirectory(), true);
});
