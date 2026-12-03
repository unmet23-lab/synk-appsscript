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
const files = ['backup.json', 'sha256.bak', 'sha256.txt', 'snapshot.json'];
const damage = (root, n) => path.join(accountDir(root), 'damaged-' + String(n).padStart(16, '0'));
const recover = { recoverCorrupt: true };

async function replacePrimaryAndFingerprint(root, n, bytes) {
  // Legacy generation with two independent fingerprints and no redundant manifest.
  await fs.rm(path.join(revision(root, n), 'sha256.bak'), { force: true });
  await fs.writeFile(primary(root, n), bytes);
  const manifest = path.join(revision(root, n), 'sha256.txt');
  const backupHash = (await fs.readFile(manifest, 'utf8')).split('\n')[1];
  await fs.writeFile(manifest, createHash('sha256').update(bytes).digest('hex') + '\n' + backupHash);
}

async function damageManifests(root, n, bytes) {
  for (const file of ['sha256.txt', 'sha256.bak']) await fs.writeFile(path.join(revision(root, n), file), bytes);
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

test('새 보고서 원본이 사라졌을 때 같은 회차를 복구하고 다시 갱신한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(7));
  await store.save(member, snapshot(10));
  await fs.rm(primary(root, 2));
  assert.deepEqual(await store.load(member), snapshot(10));
  assert.deepEqual(await store.update(member, increment), snapshot(11));
  assert.deepEqual(JSON.parse(await fs.readFile(backup(root, 3), 'utf8')), snapshot(11));
});

test('직전 조사로 복구해도 이미 발행한 세대 번호를 새 조사에 재사용하지 않는다', async t => {
  const { root, store } = await fixture(t);
  const build = (previous, nextRevision) => ({ ...increment(previous), revision: nextRevision });
  assert.equal((await store.update(member, build)).revision, 1);
  assert.equal((await store.update(member, build)).revision, 2);
  await fs.writeFile(primary(root, 2), 'broken');
  await fs.writeFile(backup(root, 2), 'broken');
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

test('최신 세대의 지문 파일 하나가 손상되어도 같은 회차를 돌려준다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(1));
  await store.save(member, snapshot(2));
  await fs.writeFile(path.join(revision(root, 2), 'sha256.txt'), 'partial checksum');
  assert.deepEqual(await store.load(member), snapshot(2));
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
  // From revision 2 on, a generation also keeps the survey it replaced.
  const kept = path.join(revision(root, n), 'previous.json');
  if (await fs.access(kept).then(() => true, () => false)) await fs.writeFile(kept, '[');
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
  // The backup of a generation is its own verified copy.
  assert.deepEqual(await store.load(member), snapshot(2));
  await damageAll(root, 2);
  assert.deepEqual(await store.recoverCorrupt(member), { recovered: false, quarantine: null });
  // The predecessor it fingerprinted still verifies.
  assert.deepEqual(await store.load(member), snapshot(1));
  assert.deepEqual((await fs.readdir(accountDir(root))).sort(), [path.basename(revision(root, 1)), path.basename(revision(root, 2))]);
});

// 병합 검수 #8: 두 복구 방식이 함께 있어도 저장 때 알린 상태와 다시 읽은 상태가 같아야 한다.
test('격리 뒤 첫 조사는 복구 요청이 붙어도 first로 저장되고 직전 세대가 정리된 뒤에도 first로 읽힌다', async t => {
  const { root, store } = await fixture(t);
  await store.update(member, numbered);
  await damageAll(root, 1);
  assert.equal((await store.recoverCorrupt(member)).recovered, true);
  const seen = [];
  const watch = (previous, nextRevision, info) => { seen.push(info); return numbered(previous, nextRevision); };
  assert.equal((await store.update(member, watch, undefined, recover)).revision, 2);
  assert.deepEqual(seen, [{ recovered: false }]);
  assert.deepEqual((await fs.readdir(revision(root, 2))).sort(), ['first', ...files].sort());
  assert.ok(!(await fs.readdir(accountDir(root))).some(name => name.startsWith('damaged-')));
  const fresh = await store.loadPair(member);
  assert.deepEqual([fresh.snapshot.revision, fresh.previous, fresh.baselineStatus, fresh.recovery], [2, null, 'first', undefined]);
  // A third survey retires the reset generation. If it is then lost, the
  // surviving second survey still reads as the first survey it was.
  await store.update(member, numbered);
  await assert.rejects(fs.access(revision(root, 1)), code('ENOENT'));
  await damageAll(root, 3);
  const fallback = await store.loadPair(member);
  assert.deepEqual([fallback.snapshot.revision, fallback.baselineStatus, fallback.recovery],
    [2, 'first', { storedRevision: 3, returnedRevision: 2 }]);
});

test('손상 세대 위에 보관본을 품고 이어 쓴 조사는 저장 때와 다시 읽을 때 모두 recovered다', async t => {
  const { root, store } = await fixture(t);
  await store.update(member, numbered);
  await damageAll(root, 1);
  const seen = [];
  const watch = (previous, nextRevision, info) => { seen.push(info); return numbered(previous, nextRevision); };
  assert.equal((await store.update(member, watch, undefined, recover)).revision, 2);
  assert.deepEqual(seen, [{ recovered: true }]);
  await fs.access(damage(root, 1));
  await assert.rejects(fs.access(path.join(revision(root, 2), 'first')), code('ENOENT'));
  const pair = await store.loadPair(member);
  assert.deepEqual([pair.snapshot.revision, pair.previous, pair.baselineStatus], [2, null, 'recovered']);
  // An ordinary save reports no recovery to its builder.
  seen.length = 0;
  await store.update(member, watch);
  assert.deepEqual(seen, [{ recovered: false }]);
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

test('복구를 명시한 새 조사는 기준 회차 없이 시작하고 손상 파일의 원래 바이트를 따로 보존한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(7));
  const damaged = [Buffer.from([0xff, 0x0a, 0x00]), Buffer.from('bad checksum copy'), Buffer.from('bad checksum'), Buffer.from('{')];
  await Promise.all(files.map((file, i) => fs.writeFile(path.join(revision(root, 1), file), damaged[i])));
  await assert.rejects(store.update(member, increment, undefined, { recoverCorrupt: 'yes' }), code('SNAPSHOT_CORRUPT'));
  const result = await store.update(member, (prior, n) => {
    assert.equal(prior, null);
    assert.equal(n, 2);
    return snapshot(9);
  }, undefined, recover);
  assert.deepEqual(result, snapshot(9));
  const copy = path.join(damage(root, 1), path.basename(revision(root, 1)));
  for (const [i, name] of files.entries()) {
    assert.deepEqual(await fs.readFile(path.join(revision(root, 1), name)), damaged[i]);
    assert.deepEqual(await fs.readFile(path.join(copy, name)), damaged[i]);
  }
  await store.update(member, increment);
  assert.deepEqual(await store.load(member), snapshot(10));
  assert.deepEqual((await fs.readdir(copy)).sort(), files);
});

test('정상 직전 세대가 남아 있으면 명시적 복구도 그 값을 기준으로 비교한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(8));
  await store.save(member, snapshot(2));
  await damageManifests(root, 2, '');
  assert.deepEqual(await store.update(member, increment, undefined, recover), snapshot(9));
  assert.ok(!(await fs.readdir(accountDir(root))).some(name => name.startsWith('damaged-')));
});

test('여러 번 손실되어도 가장 최근 사고의 두 세대만 별도로 보존한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await damageManifests(root, 1, 'first loss');
  await store.update(member, increment, undefined, recover);
  await damageManifests(root, 2, 'second loss');
  await store.update(member, increment, undefined, recover);
  await assert.rejects(fs.access(damage(root, 1)), code('ENOENT'));
  assert.deepEqual((await fs.readdir(damage(root, 2))).sort(), [1, 2].map(n => path.basename(revision(root, n))));
  assert.equal(await fs.readFile(path.join(damage(root, 2), path.basename(revision(root, 1)), 'sha256.txt'), 'utf8'), 'first loss');
});

test('원본으로 채택할 수 없는 큰 손상 파일과 없어진 파일은 실제 상태 그대로 보존한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await fs.truncate(primary(root, 1), MAX_BYTES + 42);
  await fs.rm(backup(root, 1));
  await store.update(member, increment, undefined, recover);
  const copy = path.join(damage(root, 1), path.basename(revision(root, 1)));
  assert.equal((await fs.stat(path.join(copy, 'snapshot.json'))).size, MAX_BYTES + 42);
  await assert.rejects(fs.access(path.join(copy, 'backup.json')), code('ENOENT'));
});

test('손상 자료 보존 도중 계정이 바뀌면 새 결과와 진단 묶음을 모두 공개하지 않는다', async t => {
  const { root, store } = await fixture(t);
  const { existsSync, readdirSync } = require('node:fs');
  const prior = revision(root, 1);
  await store.save(member, snapshot());
  await fs.writeFile(primary(root, 1), 'p');
  await fs.writeFile(backup(root, 1), 'b');
  function current() {
    const stage = readdirSync(prior).find(n => n.startsWith('.writing-'));
    return !stage || !existsSync(path.join(prior, stage, path.basename(damage(root, 1)), path.basename(prior), 'snapshot.json'));
  }
  await assert.rejects(store.update(member, increment, current, recover), code('AUTH_CHANGED'));
  assert.equal(await fs.readFile(primary(root, 1), 'utf8'), 'p');
  await assert.rejects(fs.access(damage(root, 1)), code('ENOENT'));
  await assert.rejects(fs.access(revision(root, 2)), code('ENOENT'));
  assert.deepEqual((await fs.readdir(prior)).sort(), files);
});

test('지문이 깨져도 진단 보존은 회원 폴더 밖으로 이어진 연결 파일을 거부한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await store.save(other, snapshot(100, other));
  await damageManifests(root, 1, 'corrupt');
  await fs.rm(primary(root, 1));
  await fs.symlink(accountDir(root, other), primary(root, 1), 'junction');
  await assert.rejects(store.update(member, increment, undefined, recover), code('SNAPSHOT_PATH'));
  await assert.rejects(fs.access(revision(root, 2)), code('ENOENT'));
  assert.deepEqual(await store.load(other), snapshot(100, other));
});

test('두 프로세스가 동시에 복구해도 한 번만 새 기준을 세우고 손상 사본 한 묶음만 남긴다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(7));
  await damageManifests(root, 1, 'broken');
  const script = `
    const [runner, root, member] = process.argv.slice(1);
    const store = require(runner).createStore(root, v => Number.isSafeInteger(v.count));
    store.update(member, p => ({ version: 1, member, count: (p?.count ?? 0) + 1 }), undefined,
      { recoverCorrupt: true }).then(v => console.log(v.count)).catch(e => { console.error(e); process.exitCode = 1; });
  `;
  const run = promisify(execFile);
  const writers = await Promise.all(Array.from({ length: 2 }, () => run(process.execPath, ['-e', script, modulePath, root, member],
    { cwd: __dirname, windowsHide: true, timeout: 30000 })));
  assert.deepEqual(writers.map(w => Number(w.stdout)).sort(), [1, 2]);
  assert.deepEqual(await store.load(member), snapshot(2));
  assert.deepEqual((await fs.readdir(accountDir(root))).filter(n => n.startsWith('damaged-')), [path.basename(damage(root, 1))]);
});

test('새 회차 공개 뒤 종료되어 세대 안에 남은 진단 묶음은 다음 청소에서 안전하게 옮긴다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot());
  await fs.writeFile(backup(root, 1), 'damaged backup');
  await fs.writeFile(primary(root, 1), 'damaged snapshot');
  await store.update(member, increment, undefined, recover);
  await fs.rename(damage(root, 1), path.join(revision(root, 2), path.basename(damage(root, 1))));
  await store.update(member, increment);
  assert.equal(await fs.readFile(path.join(damage(root, 1), path.basename(revision(root, 1)), 'backup.json'), 'utf8'), 'damaged backup');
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

test('이전 세대 두 개 이상 뒤처진 작성자도 최신 보고서에서 계산을 다시 한다', { timeout: 90_000 }, async t => {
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
        // The parent opens the gate after four committed writes. Its test
        // cleanup terminates this worker even when a parent assertion fails.
        Atomics.wait(new Int32Array(gate), 0, 0);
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

test('재시작 후 읽은 두 회차는 실제 발행에 쓴 기준과 같고 첫 조사와 빈 회원도 구별한다', async t => {
  const { root, store } = await fixture(t);
  const reopen = () => createStore(root, validate).loadPair(member);
  assert.deepEqual(await reopen(), { snapshot: null, previous: null, baselineStatus: null });
  await store.save(member, snapshot(5));
  assert.deepEqual(await reopen(), { snapshot: snapshot(5), previous: null, baselineStatus: 'first' });
  await store.save(member, snapshot(12));
  assert.deepEqual(await reopen(), { snapshot: snapshot(12), previous: snapshot(5), baselineStatus: null });
});

test('건너뛴 손상 회차 대신 실제 비교에 사용한 회차를 오래된 폴더 정리 뒤에도 읽는다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(11));
  await store.save(member, snapshot(80));
  await damageManifests(root, 2, 'broken');
  await store.update(member, increment);
  await assert.rejects(fs.access(revision(root, 1)), code('ENOENT'));
  assert.deepEqual(await store.loadPair(member), { snapshot: snapshot(12), previous: snapshot(11), baselineStatus: null });
});

test('명시적으로 다시 시작한 조사는 예전 손상 자료를 복구하더라도 비교 기준으로 가져오지 않는다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(31));
  const old = await fs.readFile(primary(root, 1));
  await fs.writeFile(primary(root, 1), 'broken');
  await fs.writeFile(backup(root, 1), 'broken');
  await store.update(member, increment, undefined, recover);
  await fs.writeFile(primary(root, 1), old);
  assert.deepEqual(await store.loadPair(member), { snapshot: snapshot(1), previous: null, baselineStatus: 'recovered' });
  await fs.writeFile(primary(root, 2), 'broken again');
  await fs.writeFile(backup(root, 2), 'broken again');
  await assert.rejects(store.loadPair(member), code('SNAPSHOT_CORRUPT'));
});

test('명시적 복구로 시작한 회차의 지문 두 개를 잃으면 되살린 이전 조사로 돌아가지 않는다', async t => {
  const { root, store } = await fixture(t);
  const first = { ...snapshot(31), revision: 1 };
  const restarted = { ...snapshot(42), revision: 2 };
  await store.save(member, first);
  const original = await fs.readFile(primary(root, 1));
  await fs.writeFile(primary(root, 1), 'damaged');
  await fs.writeFile(backup(root, 1), 'damaged');
  await store.update(member, () => restarted, undefined, recover);
  await fs.writeFile(primary(root, 1), original);
  assert.deepEqual(await store.loadPair(member), {
    snapshot: restarted, previous: null, baselineStatus: 'recovered',
  });

  await damageManifests(root, 2, 'lost manifest');
  await assert.rejects(store.loadPair(member), code('SNAPSHOT_CORRUPT'));
});

test('비교 사본 손실 때 동일한 지문의 이전 세대만 사용하고 근거가 모두 사라지면 알려준다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(31));
  await store.save(member, snapshot(42));
  await fs.rm(path.join(revision(root, 2), 'previous.json'));
  const reopened = createStore(root, validate);
  assert.deepEqual((await reopened.loadPair(member)).previous, snapshot(31));
  await fs.writeFile(primary(root, 1), JSON.stringify(snapshot(88)));
  await fs.writeFile(backup(root, 1), JSON.stringify(snapshot(88)));
  assert.deepEqual(await reopened.loadPair(member), { snapshot: snapshot(42), previous: null, baselineStatus: 'unavailable' });
});

test('이전 두 줄 지문의 원본과 직전값 백업을 다시 비교하고 예전 사본으로도 수리한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(10));
  await store.save(member, snapshot(50));
  const dir = revision(root, 2);
  const current = await fs.readFile(primary(root, 2));
  const previous = await fs.readFile(primary(root, 1));
  await fs.writeFile(backup(root, 2), previous);
  await fs.rm(path.join(dir, 'previous.json'));
  await fs.rm(path.join(dir, 'sha256.bak'));
  const sha = bytes => createHash('sha256').update(bytes).digest('hex');
  await fs.writeFile(path.join(dir, 'sha256.txt'), sha(current) + '\n' + sha(previous));
  assert.deepEqual(await store.loadPair(member), { snapshot: snapshot(50), previous: snapshot(10), baselineStatus: null });
  await fs.writeFile(primary(root, 2), 'damaged');
  assert.deepEqual(await store.load(member), snapshot(10));
  assert.deepEqual(await fs.readFile(primary(root, 2)), previous);
  assert.deepEqual(await store.loadPair(member), { snapshot: snapshot(10), previous: null, baselineStatus: 'unavailable' });
});

test('지문 사본 한 파일이 깨져도 기준과 원본 지문 모두 남는다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(1));
  await store.save(member, snapshot(2));
  const manifest = path.join(revision(root, 2), 'sha256.bak');
  const bytes = await fs.readFile(manifest);
  bytes[bytes.length - 1] ^= 1;
  await fs.writeFile(manifest, bytes);
  assert.deepEqual(await store.loadPair(member), { snapshot: snapshot(2), previous: snapshot(1), baselineStatus: null });
});

test('정상 형식이라도 다른 회차의 지문 사본은 현재 조사 바이트와 대조해 배제한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(1));
  await store.save(member, snapshot(2));
  await fs.copyFile(path.join(revision(root, 1), 'sha256.bak'), path.join(revision(root, 2), 'sha256.bak'));
  assert.deepEqual(await store.loadPair(member), { snapshot: snapshot(2), previous: snapshot(1), baselineStatus: null });
});

test('비교 지문만 서로 다르면 두 지문이 확인한 최신 조사와 복제본은 유지한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(10));
  await store.save(member, snapshot(20));
  const dir = revision(root, 2), file = path.join(dir, 'sha256.txt');
  const hashes = (await fs.readFile(file, 'utf8')).split('\n');
  hashes[2] = '0'.repeat(64);
  await fs.writeFile(file, hashes.join('\n'));
  await fs.rm(path.join(dir, 'previous.json'));
  const expected = { snapshot: snapshot(20), previous: null, baselineStatus: 'unavailable' };
  assert.deepEqual(await store.loadPair(member), expected);
  await fs.writeFile(primary(root, 2), 'damaged');
  assert.deepEqual(await store.loadPair(member), expected);
  assert.deepEqual(await fs.readFile(primary(root, 2)), await fs.readFile(backup(root, 2)));
});

test('너무 커서 읽지 못한 비교 파일은 첫 회차 지문의 기준 없음 표지를 입증하지 않는다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(4));
  await store.save(member, snapshot(4));
  await fs.copyFile(path.join(revision(root, 1), 'sha256.bak'), path.join(revision(root, 2), 'sha256.bak'));
  await fs.truncate(path.join(revision(root, 2), 'previous.json'), MAX_BYTES + 1);
  assert.deepEqual(await store.loadPair(member), { snapshot: snapshot(4), previous: null, baselineStatus: 'unavailable' });
});

test('다른 회차의 원본 지문과 옛 두 줄 지문을 모두 대조하고 합의된 칸만 인용한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(6));
  await store.save(member, snapshot(9));
  const dir = revision(root, 2), file = path.join(dir, 'sha256.txt');
  const [now, , prior] = (await fs.readFile(file, 'utf8')).split('\n');
  const pair = { snapshot: snapshot(9), previous: snapshot(6), baselineStatus: null };
  await fs.copyFile(path.join(revision(root, 1), 'sha256.txt'), file);
  assert.deepEqual(await store.loadPair(member), pair); // Only the redundant manifest matches.
  await fs.writeFile(file, now + '\n' + prior);
  assert.deepEqual(await store.loadPair(member), pair); // Modern same-revision backup.
  await fs.copyFile(primary(root, 1), backup(root, 2));
  await fs.rm(path.join(dir, 'previous.json'));
  assert.deepEqual(await store.loadPair(member), pair); // Legacy prior-revision backup.
  await fs.writeFile(backup(root, 2), 'bad backup');
  const uncertain = { snapshot: snapshot(9), previous: null, baselineStatus: 'unavailable' };
  assert.deepEqual(await store.loadPair(member), uncertain); // Primary alone agrees.
  await fs.copyFile(primary(root, 2), backup(root, 2));
  await fs.writeFile(primary(root, 2), 'bad primary');
  await fs.writeFile(file, prior + '\n' + now);
  assert.deepEqual(await store.loadPair(member), uncertain); // Backup alone agrees.
  assert.equal(await fs.readFile(primary(root, 2), 'utf8'), 'bad primary');
});

test('비교 지문이 엇갈리고 최신 원본과 복제본까지 소실되면 확인할 수 없는 이전 조사를 반환하지 않는다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(1));
  await store.save(member, snapshot(2));
  const dir = revision(root, 2);
  const manifest = path.join(dir, 'sha256.txt');
  const [current] = (await fs.readFile(manifest, 'utf8')).split('\n');
  await fs.writeFile(manifest, [current, current, '-'].join('\n'));
  for (const file of ['snapshot.json', 'backup.json', 'previous.json']) await fs.rm(path.join(dir, file));
  await assert.rejects(store.loadPair(member), code('SNAPSHOT_CORRUPT'));
  assert.deepEqual(JSON.parse(await fs.readFile(primary(root, 1), 'utf8')), snapshot(1));
});

test('첫 회차에서 비교 파일 부재만으로 상충하는 지문 중 하나를 선택하지 않는다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(1));
  const manifest = path.join(revision(root, 1), 'sha256.txt');
  const [current] = (await fs.readFile(manifest, 'utf8')).split('\n');
  await fs.writeFile(manifest, [current, current, current].join('\n'));
  assert.deepEqual(await store.loadPair(member), { snapshot: snapshot(1), previous: null, baselineStatus: 'unavailable' });
});

test('크기를 확인한 뒤 읽기 직전에 줄어든 비교 파일은 첫 조사라는 근거가 될 수 없다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(4));
  await store.save(member, snapshot(4));
  const dir = revision(root, 2), previous = path.join(dir, 'previous.json');
  await fs.copyFile(path.join(revision(root, 1), 'sha256.bak'), path.join(dir, 'sha256.bak'));
  // The shortened bytes must match a real baseline; an arbitrary truncation
  // would fail the hash check even if the size-change guard were removed.
  const { size: baselineSize } = await fs.stat(previous);
  await fs.appendFile(previous, 'padding');
  const open = fs.open;
  let changed = false;
  t.mock.method(fs, 'open', async (file, ...args) => {
    const handle = await open(file, ...args);
    if (file === previous && !changed) {
      const stat = handle.stat.bind(handle);
      t.mock.method(handle, 'stat', async () => {
        const before = await stat();
        await fs.truncate(file, baselineSize);
        changed = true;
        return before;
      });
    }
    return handle;
  });
  assert.deepEqual(await store.loadPair(member), { snapshot: snapshot(4), previous: null, baselineStatus: 'unavailable' });
  assert.equal(changed, true);
});

test('세 지문이 전부 엇갈리고 현재 자료가 모두 깨지면 자체 지문으로 확인한 이전 회차를 읽는다', async t => {
  const { root, store } = await fixture(t);
  const first = { ...snapshot(1), revision: 1 };
  await store.save(member, first);
  await store.save(member, { ...snapshot(2), revision: 2 });
  const expected = {
    snapshot: first, previous: null, baselineStatus: 'first',
    recovery: { storedRevision: 2, returnedRevision: 1 },
  };
  const dir = revision(root, 2);
  const primaryManifest = path.join(dir, 'sha256.txt');
  const original = await fs.readFile(primaryManifest);
  await fs.copyFile(path.join(revision(root, 1), 'sha256.txt'), primaryManifest);
  for (const file of ['snapshot.json', 'backup.json', 'previous.json']) await fs.writeFile(path.join(dir, file), 'damaged');
  assert.deepEqual(await store.load(member), first);
  assert.deepEqual(await store.loadPair(member), expected);
  assert.equal(await fs.readFile(primary(root, 2), 'utf8'), 'damaged');
  // Swap which manifest is stale so always preferring either one fails.
  await fs.writeFile(primaryManifest, original);
  await fs.copyFile(path.join(revision(root, 1), 'sha256.bak'), path.join(dir, 'sha256.bak'));
  assert.deepEqual(await store.load(member), first);
  assert.deepEqual(await store.loadPair(member), expected);
  assert.equal(await fs.readFile(primary(root, 2), 'utf8'), 'damaged');
});

test('세 지문이 모두 엇갈리고 복구할 직전 회차 폴더도 사라지면 손상으로 보고한다', async t => {
  const { dir, root, store } = await fixture(t);
  const first = { ...snapshot(1), revision: 1 };
  await store.save(member, first);
  await store.save(member, { ...snapshot(2), revision: 2 });
  const previousDir = revision(root, 1);
  const latestDir = revision(root, 2);
  await fs.copyFile(path.join(previousDir, 'sha256.txt'), path.join(latestDir, 'sha256.txt'));
  for (const file of ['snapshot.json', 'backup.json', 'previous.json']) {
    await fs.writeFile(path.join(latestDir, file), 'damaged');
  }
  assert.deepEqual(await store.loadPair(member), {
    snapshot: first, previous: null, baselineStatus: 'first',
    recovery: { storedRevision: 2, returnedRevision: 1 },
  });

  await fs.rename(previousDir, path.join(dir, 'removed-revision'));
  await assert.rejects(store.loadPair(member), code('SNAPSHOT_CORRUPT'));
});

test('원본과 다른 두 파일이 서로 다른 지문을 뒷받침하면 원본과 일치하는 지문을 우선한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(1));
  await store.save(member, snapshot(2));
  const dir = revision(root, 2), manifest = path.join(dir, 'sha256.txt');
  const [current, , prior] = (await fs.readFile(manifest, 'utf8')).split('\n');
  await fs.writeFile(manifest, [prior, prior, current].join('\n'));
  await fs.copyFile(primary(root, 1), backup(root, 2));
  await fs.copyFile(primary(root, 2), path.join(dir, 'previous.json'));
  assert.deepEqual(await store.loadPair(member), { snapshot: snapshot(2), previous: snapshot(1), baselineStatus: null });
});

test('원본이 깨졌으면 복제본을 그 파일의 지문과 비교해 옛 형식의 백업으로 복구한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(1));
  await store.save(member, snapshot(2));
  const dir = revision(root, 2), manifest = path.join(dir, 'sha256.txt');
  const [, , prior] = (await fs.readFile(manifest, 'utf8')).split('\n');
  await fs.writeFile(manifest, ['0'.repeat(64), prior].join('\n'));
  await fs.copyFile(primary(root, 1), backup(root, 2));
  await fs.writeFile(primary(root, 2), 'damaged');
  assert.deepEqual(await store.loadPair(member), { snapshot: snapshot(1), previous: null, baselineStatus: 'unavailable' });
  assert.deepEqual(await fs.readFile(primary(root, 2)), await fs.readFile(primary(root, 1)));
});

test('두 판을 읽는 사이 두 세대가 교체되어도 서로 다른 시점의 결과를 짝짓지 않는다', { timeout: 90_000 }, async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(1));
  await store.save(member, snapshot(2));
  let release, started;
  const gate = new Promise(r => { release = r; });
  const entered = new Promise(r => { started = r; });
  const original = fs.open;
  t.mock.method(fs, 'open', async (file, ...args) => {
    if (file === path.join(revision(root, 2), 'previous.json')) { started(); await gate; }
    return original(file, ...args);
  });
  const result = store.loadPair(member);
  await entered;
  try {
    await store.save(member, snapshot(3));
    await store.save(member, snapshot(4));
  } finally { release(); }
  assert.deepEqual(await result, { snapshot: snapshot(4), previous: snapshot(3), baselineStatus: null });
});

test('발행 rename의 일시 EPERM과 EACCES는 같은 준비본으로 재시도하고 계산을 반복하지 않는다', async t => {
  const { store } = await fixture(t);
  const native = require('node:fs'), real = native.renameSync;
  const attempts = [];
  t.mock.method(native, 'renameSync', (source, dest) => {
    attempts.push([source, dest]);
    if (attempts.length <= 2) throw Object.assign(new Error('fixture'), code(attempts.length === 1 ? 'EPERM' : 'EACCES'));
    return real(source, dest);
  });
  let builds = 0;
  await store.update(member, () => snapshot(++builds));
  assert.equal(builds, 1);
  assert.deepEqual(attempts, [attempts[0], attempts[0], attempts[0]]);
  assert.deepEqual(await store.load(member), snapshot(1));
});

test('일시 오류 뒤 재시도 직전에 계정이 바뀌면 준비한 회차도 발행하지 않는다', async t => {
  const { store } = await fixture(t);
  let current = true, tries = 0;
  t.mock.method(require('node:fs'), 'renameSync', () => {
    current = false; tries++;
    throw Object.assign(new Error('fixture'), code('EPERM'));
  });
  await assert.rejects(store.save(member, snapshot(), () => current), code('AUTH_CHANGED'));
  assert.equal(tries, 1);
  assert.equal(await store.load(member), null);
});

test('파일 권한 오류가 계속되면 네 번 이내로 끝나고 원래 회차를 보존한다', async t => {
  const { store } = await fixture(t);
  await store.save(member, snapshot());
  let tries = 0;
  t.mock.method(require('node:fs'), 'renameSync', () => {
    tries++;
    throw Object.assign(new Error('fixture'), code('EACCES'));
  });
  await assert.rejects(store.update(member, increment), code('EACCES'));
  assert.equal(tries, 4);
  assert.deepEqual(await store.load(member), snapshot(1));
});

test('읽는 도중 원본 수리 rename이 잠시 거부되어도 같은 회차를 복구한다', async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(3));
  await fs.writeFile(primary(root, 1), '?');
  const native = require('node:fs'), real = native.renameSync;
  let tries = 0;
  t.mock.method(native, 'renameSync', (...args) => {
    if (++tries === 1) throw Object.assign(new Error('fixture'), code('EPERM'));
    return real(...args);
  });
  assert.deepEqual(await store.load(member), snapshot(3));
  assert.equal(tries, 2);
});

test('두 손상 세대를 복구하는 도중 다른 프로세스가 직전 세대를 치우면 승자의 정상값으로 재계산한다', { timeout: 90_000 }, async t => {
  const { root, store } = await fixture(t);
  await store.save(member, snapshot(8));
  await store.save(member, snapshot(9));
  for (const n of [1, 2]) await damageManifests(root, n, 'broken');
  const selected = [];
  let started, release;
  const entered = new Promise(r => { started = r; });
  const gate = new Promise(r => { release = r; });
  const original = fs.mkdir;
  t.mock.method(fs, 'mkdir', async (dir, ...args) => {
    if (path.basename(dir) === path.basename(damage(root, 2))) { started(); await gate; }
    return original(dir, ...args);
  });
  const losing = store.update(member, previous => {
    selected.push(previous?.count ?? null);
    return increment(previous);
  }, undefined, recover);
  await entered;
  try {
    const script = `
      const [runner, root, member] = process.argv.slice(1);
      const store = require(runner).createStore(root, v => Number.isSafeInteger(v.count));
      store.update(member, p => {
        if (p !== null) throw Error('expected a lost baseline');
        return { version: 1, member, count: 71 };
      }, undefined, { recoverCorrupt: true }).catch(e => { console.error(e); process.exitCode = 1; });
    `;
    await promisify(execFile)(process.execPath, ['-e', script, modulePath, root, member], { cwd: __dirname, windowsHide: true });
    await assert.rejects(fs.access(revision(root, 1)), code('ENOENT'));
  } finally { release(); }
  assert.deepEqual(await losing, snapshot(72));
  assert.deepEqual(selected, [null, 71]);
  assert.deepEqual(await store.loadPair(member), { snapshot: snapshot(72), previous: snapshot(71), baselineStatus: null });
});
