'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {createIdeaStore} = require('../src/idea-thinking-store.cjs');

const modulePath = require.resolve('../src/idea-thinking-store.cjs');
const digest = id => createHash('sha256').update(id).digest('hex');
const member = 'member01';
const session = 'session01';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'idea-store-'));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  const store = createIdeaStore(root);
  const open = work => store.withSession(member, session, work);
  const dir = path.join(root, 'm-' + digest(member), 's-' + digest(session));
  return {root, store, open, dir, file: path.join(dir, 'snapshot.json')};
}

test('a new session has no committed state', async t => {
  const {open} = await fixture(t);
  await open(async tx => {
    assert.equal(tx.initialState, null);
    assert.equal(await tx.load(), null);
  });
});

test('a separate instance resumes the exact saved JSON', async t => {
  const {open, root} = await fixture(t);
  const state = {phase: 'collecting', answers: ['문장\n다음 줄', null], usage: 10};
  await open(tx => tx.save(state));
  const resumed = await createIdeaStore(root).withSession(member, session, tx => tx.load());
  assert.deepEqual(resumed, state);
  assert.notEqual(resumed.answers, state.answers);
});

test('resuming from initialState reads the snapshot body once', async t => {
  const {open, file} = await fixture(t);
  await open(tx => tx.save({answer: 'saved'}));
  const readFile = t.mock.method(fs, 'readFile');
  assert.deepEqual(await open(tx => tx.initialState), {answer: 'saved'});
  assert.equal(readFile.mock.calls.filter(call => call.arguments[0] === file).length, 1);
});

test('mutating opened or loaded state cannot alter the committed bytes', async t => {
  const {open} = await fixture(t);
  await open(tx => tx.save({answers: ['saved']}));
  await open(async tx => {
    tx.initialState.answers[0] = 'edited';
    const copy = await tx.load();
    assert.deepEqual(copy.answers, ['saved']);
    copy.answers[0] = 'discarded';
    assert.deepEqual((await tx.load()).answers, ['saved']);
    await tx.save(tx.initialState);
  });
  assert.deepEqual(await open(tx => tx.initialState), {answers: ['edited']});
});

test('members sharing a session ID never share answers', async t => {
  const {store, open} = await fixture(t);
  await open(tx => tx.save({answer: 'original'}));
  await store.withSession('member02', session, async tx => {
    assert.equal(await tx.load(), null);
    await tx.save({answer: 'second'});
  });
  assert.deepEqual(await open(tx => tx.load()), {answer: 'original'});
});

test('case-only ID differences remain distinct on case-folding filesystems', async t => {
  const {store, open} = await fixture(t);
  await open(tx => tx.save({answer: 'first'}));
  assert.equal(await store.withSession(member.toUpperCase(), session, tx => tx.load()), null);
  assert.equal(await store.withSession(member, session.toUpperCase(), tx => tx.load()), null);
});

test('invalid identifiers cannot create paths', async t => {
  const {store, root} = await fixture(t);
  for (const invalid of [null, '', '../person', 'a/b', 'C:\\users', 'a'.repeat(81)]) {
    await assert.rejects(store.withSession(invalid, session, () => {}), {code: 'STORE_ID'});
    await assert.rejects(store.withSession(member, invalid, () => {}), {code: 'STORE_ID'});
  }
  assert.deepEqual(await fs.readdir(root), []);
});

test('storage locations must be absolute', () => {
  for (const value of [null, '', './sessions']) {
    assert.throws(() => createIdeaStore(value), {code: 'STORE_PATH'});
  }
});

test('the live session lock excludes another instance in the same process', async t => {
  const {open, root} = await fixture(t);
  await open(async () => {
    await assert.rejects(createIdeaStore(root).withSession(member, session, () => {
      assert.fail('second writer entered');
    }), {code: 'SESSION_BUSY'});
  });
});

test('distinct sessions can checkpoint at the same time', async t => {
  const {store, open} = await fixture(t);
  await open(async first => {
    await store.withSession(member, 'second', async second => {
      await Promise.all([first.save({n: 1}), second.save({n: 2})]);
      assert.deepEqual(await second.load(), {n: 2});
    });
    assert.deepEqual(await first.load(), {n: 1});
  });
});

test('earlier submitted writes cannot overwrite a later checkpoint', async t => {
  const {open} = await fixture(t);
  await open(async tx => {
    const mutable = {n: 1};
    const first = tx.save(mutable);
    mutable.n = 2;
    const observed = tx.load();
    const second = tx.save(mutable);
    mutable.n = 3;
    await Promise.all([first, second]);
    assert.deepEqual(await observed, {n: 1});
  });
  assert.deepEqual(await open(tx => tx.load()), {n: 2});
});

test('withSession drains queued saves even when the callback throws', async t => {
  const {open} = await fixture(t);
  await assert.rejects(open(tx => {
    tx.save({checkpoint: 'complete'});
    throw new Error('later operation failed');
  }), /later operation failed/);
  assert.deepEqual(await open(tx => tx.load()), {checkpoint: 'complete'});
});

test('an escaped callback handle cannot access a new owner', async t => {
  const {open} = await fixture(t);
  const old = await open(tx => tx);
  await open(async tx => {
    await assert.rejects(old.save({bad: true}), {code: 'STORE_CLOSED'});
    await assert.rejects(old.load(), {code: 'STORE_CLOSED'});
    assert.equal(await tx.load(), null);
  });
});

test('broken JSON blocks the callback and preserves the damaged bytes', async t => {
  const {open, file} = await fixture(t);
  await open(tx => tx.save({ok: true}));
  await fs.writeFile(file, '{"incomplete"');
  let entered = false;
  await assert.rejects(open(() => { entered = true; }), {code: 'STORE_CORRUPT'});
  assert.equal(entered, false);
  assert.equal(await fs.readFile(file, 'utf8'), '{"incomplete"');
});

test('valid JSON with modified state is rejected by its checksum', async t => {
  const {open, file} = await fixture(t);
  await open(tx => tx.save({phase: 'collecting'}));
  const envelope = JSON.parse(await fs.readFile(file, 'utf8'));
  envelope.state.phase = 'complete';
  await fs.writeFile(file, JSON.stringify(envelope));
  await assert.rejects(open(tx => tx.load()), {code: 'STORE_CORRUPT'});
});

test('a snapshot that becomes unreadable before save is preserved', async t => {
  const {open, file} = await fixture(t);
  await open(tx => tx.save({phase: 'collecting'}));
  await assert.rejects(open(async tx => {
    assert.deepEqual(await tx.load(), {phase: 'collecting'});
    await fs.writeFile(file, 'broken');
    await tx.save({phase: 'complete'});
  }), {code: 'STORE_CORRUPT'});
  assert.equal(await fs.readFile(file, 'utf8'), 'broken');
});

test('removal of an existing snapshot blocks publication of a replacement', async t => {
  const {open, file} = await fixture(t);
  await open(tx => tx.save({phase: 'collecting'}));
  await assert.rejects(open(async tx => {
    await fs.unlink(file);
    await tx.save({phase: 'complete'});
  }), {code: 'STORE_CORRUPT'});
  await assert.rejects(fs.stat(file), {code: 'ENOENT'});
});

test('a valid but unexpectedly replaced snapshot survives a queued save', async t => {
  const {open, file} = await fixture(t);
  await open(tx => tx.save({step: 1}));
  const original = await fs.readFile(file);
  await open(tx => tx.save({step: 2}));
  await assert.rejects(open(async tx => {
    await fs.writeFile(file, original);
    await tx.save({step: 3});
  }), {code: 'STORE_CORRUPT'});
  assert.deepEqual(await open(tx => tx.initialState), {step: 1});
});

test('an explicit load detects changes after the initial state was read', async t => {
  const {open, file} = await fixture(t);
  await open(tx => tx.save({step: 1}));
  await assert.rejects(open(async tx => {
    assert.equal(tx.initialState.step, 1);
    await fs.writeFile(file, '{}');
    await tx.load();
  }), {code: 'STORE_CORRUPT'});
});

test('oversize stored snapshots are rejected before parsing', async t => {
  const {open, file} = await fixture(t);
  await open(tx => tx.save({phase: 'collecting'}));
  await fs.truncate(file, 16 * 1024 * 1024 + 1);
  await assert.rejects(open(tx => tx.load()), {code: 'STORE_SIZE'});
  assert.equal((await fs.stat(file)).size, 16 * 1024 * 1024 + 1);
});

test('a copied snapshot is bound to its original member and session', async t => {
  const {store, root, open, file} = await fixture(t);
  await open(tx => tx.save({answer: 'private'}));
  for (const [m, s] of [['member02', session], [member, 'session02']]) {
    await store.withSession(m, s, () => {});
    await fs.copyFile(file, path.join(root, 'm-' + digest(m), 's-' + digest(s), 'snapshot.json'));
    await assert.rejects(store.withSession(m, s, tx => tx.load()), {code: 'STORE_CORRUPT'});
  }
});

test('a staged but unpublished checkpoint cannot replace a completed response', async t => {
  const {open, dir} = await fixture(t);
  await open(tx => tx.save({answer: 'saved'}));
  await fs.writeFile(path.join(dir, 'snapshot.next'), '{"answer":');
  assert.deepEqual(await open(tx => tx.load()), {answer: 'saved'});
  await assert.rejects(fs.stat(path.join(dir, 'snapshot.next')), {code: 'ENOENT'});
});

test('a hard-linked snapshot cannot cross a member boundary', async t => {
  const {open, root, file} = await fixture(t);
  await open(tx => tx.save({answer: 'saved'}));
  await fs.link(file, path.join(root, 'copy'));
  await assert.rejects(open(tx => tx.load()), {code: 'STORE_PATH'});
});

test('publishing a checkpoint tolerates a Windows status reader finishing during rename', async t => {
  const {open, file} = await fixture(t);
  await open(tx => tx.save({n: 1}));
  const reader = await fs.open(file, 'r');
  const originalRename = fs.rename.bind(fs);
  let first = true;
  t.mock.method(fs, 'rename', async (...args) => {
    try { return await originalRename(...args); }
    finally {
      if (first) { first = false; await reader.close(); }
    }
  });
  try {
    await open(tx => tx.save({n: 2}));
    assert.deepEqual(await open(tx => tx.initialState), {n: 2});
  } finally {
    if (first) await reader.close();
  }
});

test('a single injected share collision retries exactly once on every platform', async t => {
  const {open} = await fixture(t);
  await open(tx => tx.save({n: 1}));
  let attempts = 0;
  const rename = fs.rename.bind(fs);
  t.mock.method(fs, 'rename', (...args) => {
    if (++attempts === 1) throw Object.assign(new Error('reading'), {code: 'EBUSY'});
    return rename(...args);
  });
  await open(tx => tx.save({n: 2}));
  assert.equal(attempts, 2);
  assert.deepEqual(await open(tx => tx.initialState), {n: 2});
});

test('a share collision cannot retry over externally changed snapshot bytes', async t => {
  const {open, file} = await fixture(t);
  await open(tx => tx.save({n: 1}));
  let attempts = 0;
  t.mock.method(fs, 'rename', async () => {
    attempts++;
    await fs.writeFile(file, 'changed after validation');
    throw Object.assign(new Error('reading'), {code: 'EPERM'});
  });
  await assert.rejects(open(tx => tx.save({n: 2})), {code: 'STORE_CORRUPT'});
  assert.equal(attempts, 1);
  assert.equal(await fs.readFile(file, 'utf8'), 'changed after validation');
});

test('rename retries stop at a finite bound and never retry storage exhaustion', async t => {
  const {open} = await fixture(t);
  await open(tx => tx.save({n: 1}));
  let code = 'EACCES';
  let attempts = 0;
  t.mock.method(fs, 'rename', () => {
    attempts++;
    throw Object.assign(new Error('cannot publish'), {code});
  });
  await assert.rejects(open(tx => tx.save({n: 2})), {code});
  assert.equal(attempts, 9); // The first try and eight scheduled retries.
  code = 'ENOSPC';
  attempts = 0;
  await assert.rejects(open(tx => tx.save({n: 3})), {code});
  assert.equal(attempts, 1);
  assert.deepEqual(await open(tx => tx.initialState), {n: 1});
});

test('a member directory junction cannot redirect reads or writes', async t => {
  const {open, root} = await fixture(t);
  const target = path.join(root, 'other');
  await fs.mkdir(target);
  await fs.symlink(target, path.join(root, 'm-' + digest(member)), 'junction');
  await assert.rejects(open(tx => tx.save({wrong: true})), {code: 'STORE_PATH'});
  assert.deepEqual(await fs.readdir(target), []);
});

test('invalid checkpoint values leave the previous state intact', async t => {
  const {open} = await fixture(t);
  await open(tx => tx.save({valid: true}));
  for (const value of [null, [], {n: Infinity}, {n: undefined}, {n: 1n}]) {
    await assert.rejects(open(tx => tx.save(value)), {code: 'STORE_STATE'});
  }
  assert.deepEqual(await open(tx => tx.load()), {valid: true});
});

test('forced process death releases the OS lock and retains finished work', {timeout: 20000}, async t => {
  const {open, root} = await fixture(t);
  const source = [
    "const {createIdeaStore} = require(process.argv[1]);",
    "process.on('message', () => {});",
    "createIdeaStore(process.argv[2]).withSession('member01', 'session01', async tx => {",
    "  await tx.save({answers: ['completed', null]});",
    "  process.send('ready');",
    "  await new Promise(() => {});",
    "}).catch(e => { console.error(e); process.exit(1); });",
  ].join('\n');
  const child = spawn(process.execPath, ['-e', source, modulePath, root], {
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'], windowsHide: true,
  });
  const exited = once(child, 'exit');
  try {
    const ready = await Promise.race([once(child, 'message'), exited]);
    assert.equal(ready[0], 'ready');
    await assert.rejects(open(tx => tx.save({wrong: true})), {code: 'SESSION_BUSY'});
  } finally {
    child.kill('SIGKILL');
    await exited;
  }
  await open(async tx => {
    assert.deepEqual(await tx.load(), {answers: ['completed', null]});
    await assert.rejects(createIdeaStore(root).withSession(member, session, () => {}), {code: 'SESSION_BUSY'});
    await tx.save({answers: ['completed', 'resumed']});
  });
  assert.deepEqual(await open(tx => tx.load()), {answers: ['completed', 'resumed']});
});

test('transient Windows rename locks are retried until the checkpoint lands', async t => {
  const {open, dir} = await fixture(t);
  const rename = fs.rename;
  const failures = ['EPERM', 'EBUSY', 'EACCES'];
  const mocked = t.mock.method(fs, 'rename', (from, to) => {
    const code = failures.shift();
    return code ? Promise.reject(Object.assign(new Error(code), {code})) : rename(from, to);
  });
  await open(tx => tx.save({phase: 'collecting'}));
  assert.equal(mocked.mock.callCount(), 4);
  mocked.mock.restore();
  assert.deepEqual(await open(tx => tx.load()), {phase: 'collecting'});
  await assert.rejects(fs.stat(path.join(dir, 'snapshot.next')), {code: 'ENOENT'});
});

test('a rename error that is not a sharing lock fails at once and keeps the previous snapshot', async t => {
  const {open, dir} = await fixture(t);
  await open(tx => tx.save({n: 1}));
  const mocked = t.mock.method(fs, 'rename', () => Promise.reject(Object.assign(new Error('EXDEV'), {code: 'EXDEV'})));
  await assert.rejects(open(tx => tx.save({n: 2})), {code: 'EXDEV'});
  assert.equal(mocked.mock.callCount(), 1);
  mocked.mock.restore();
  assert.deepEqual(await open(tx => tx.load()), {n: 1});
  await assert.rejects(fs.stat(path.join(dir, 'snapshot.next')), {code: 'ENOENT'});
});
