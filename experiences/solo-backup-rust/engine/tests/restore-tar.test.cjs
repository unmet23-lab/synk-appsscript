'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { ReadStream, WriteStream, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const tar = require('tar-stream');
const { extractVerified, readManifest } = require('../src/restore-tar.cjs');
const fixture = () => fs.mkdtemp(path.join(os.tmpdir(), 'solo-backup-tar-'));
async function archive(entries) {
  const pack = tar.pack(), chunks = [];
  const collect = (async () => { for await (const part of pack) chunks.push(part); })();
  for (const e of entries) pack.entry({ name: e.name, type: e.type || 'file', linkname: e.linkname }, e.data || '');
  pack.finalize(); await collect; return Buffer.concat(chunks);
}
function manifest(entries) {
  return { nodes: new Map(entries.map(e => [e.name.toLowerCase(), { name: e.name, type: e.type || 'file', size: e.type === 'dir' ? 0 : Buffer.byteLength(e.data || '') }])), bytes: entries.reduce((n, e) => n + Buffer.byteLength(e.data || ''), 0) };
}
test('stream extraction verifies every manifest entry, empty directories and Korean content', async () => {
  const root = await fixture(), entries = [{ name: '한글', type: 'dir' }, { name: '한글/파일.txt', data: '원래 자료' }, { name: '빈 폴더', type: 'dir' }];
  const data = await archive(entries.map(e => ({ ...e, type: e.type === 'dir' ? 'directory' : 'file' })));
  async function* chunks() { for (let i = 0; i < data.length; i += 73) yield data.subarray(i, i + 73); }
  const result = await extractVerified(Readable.from(chunks()), root, manifest(entries));
  assert.equal(result.files, 1); assert.equal(await fs.readFile(path.join(root, '한글', '파일.txt'), 'utf8'), '원래 자료');
  assert.deepEqual(await fs.readdir(path.join(root, '빈 폴더')), []);
  assert.deepEqual((await fs.readdir(root)).sort(), ['빈 폴더', '한글'].sort());
});
test('truncated and silently missing whole entries are never marked complete', async () => {
  const entries = [{ name: 'first.txt', data: 'first' }, { name: 'second.txt', data: 'second' }];
  const data = await archive(entries);
  for (const broken of [data.subarray(0, 514), data.subarray(0, -1024), await archive(entries.slice(0, 1))]) {
    await assert.rejects(extractVerified(Readable.from([broken]), await fixture(), manifest(entries)));
  }
});
test('hash readback keeps small files at 64 KiB and grows to at most 1 MiB', async t => {
  const root = await fs.realpath(await fixture());
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const entries = [0, 1024, 128 * 1024, 1024 * 1024 + 1].map(size => ({ name: String(size), data: Buffer.alloc(size) }));
  const buffers = new Map();
  const emit = ReadStream.prototype.emit;
  t.mock.method(ReadStream.prototype, 'emit', function (event, ...args) {
    if (event === 'open' && path.dirname(this.path) === root) buffers.set(path.basename(this.path), this.readableHighWaterMark);
    return emit.call(this, event, ...args);
  });
  await extractVerified(Readable.from([await archive(entries)]), root, manifest(entries));
  assert.deepEqual(entries.map(entry => buffers.get(entry.name)), [64 * 1024, 64 * 1024, 128 * 1024, 1024 * 1024]);
});
test('an equal-size change after the file closes is caught by the SHA-256 readback', async t => {
  const root = await fs.realpath(await fixture()), target = path.join(root, 'changed.bin');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const original = Buffer.alloc(1024 * 1024 + 1);
  const entries = [{ name: 'changed.bin', data: original }];
  const changed = Buffer.from(original);
  changed[changed.length - 1] = 1;
  const emit = WriteStream.prototype.emit;
  t.mock.method(WriteStream.prototype, 'emit', function (event, ...args) {
    if (event === 'close' && this.path === target) writeFileSync(target, changed);
    return emit.call(this, event, ...args);
  });
  await assert.rejects(extractVerified(Readable.from([await archive(entries)]), root, manifest(entries)), /SHA-256/);
  assert.deepEqual(await fs.readFile(target), changed);
});
test('unexpected paths, symlinks, duplicates and sizes fail without escaping destination', async () => {
  const good = [{ name: 'file.txt', data: 'good' }];
  const scenarios = [
    [{ name: '../escape.txt', data: 'bad' }],
    [{ name: 'file.txt', type: 'symlink', linkname: '../../outside' }],
    [good[0], { name: 'FILE.txt', data: 'good' }],
    [{ name: 'file.txt', data: 'too much data' }]
  ];
  for (const entries of scenarios) await assert.rejects(extractVerified(Readable.from([await archive(entries)]), await fixture(), manifest(good)));
});
test('preflight counts each hardlink filename and rejects unsupported nodes before writes', async () => {
  const root = await fixture();
  const encode = rows => Readable.from([Buffer.from(rows.map(r => JSON.stringify(r)).join('\n'))]);
  const rows = [{ message_type: 'snapshot' }, ...['one', 'two'].map(name => ({ message_type: 'node', path: '/' + name, type: 'file', size: 1024, inode: 42 }))];
  const result = await readManifest(encode(rows), root); assert.equal(result.bytes, 2048); assert.equal(result.nodes.size, 2);
  // A link, a special node and a name Windows cannot hold are left out and counted (1단계 설계 4.6), not a stop.
  const left = await readManifest(encode([...rows, { message_type: 'node', path: '/link', type: 'symlink' }, { message_type: 'node', path: '/pipe', type: 'fifo' },
    { message_type: 'node', path: '/끝이 점.', type: 'dir' }, { message_type: 'node', path: '/끝이 점./안.txt', type: 'file', size: 3 }]), root);
  assert.equal(left.nodes.size, 2); assert.equal(left.bytes, 2048);
  assert.deepEqual(left.skipped, { count: 4, cut: false, list: [{ name: 'link', kind: 'link' }, { name: 'pipe', kind: 'special' }, { name: '끝이 점.', kind: 'name' }, { name: '끝이 점./안.txt', kind: 'name' }] });
  // A listing that is no path at all still stops before any write.
  await assert.rejects(readManifest(encode([...rows, { message_type: 'node', path: '/a/../b', type: 'file', size: 1 }]), root), /복구 목록 형식/);
  assert.deepEqual(await fs.readdir(root), []);
});
test('a link in the archive is drained, never made, and the files beside it are restored (4.6)', async () => {
  const root = await fixture();
  const good = [{ name: 'file.txt', data: 'good' }];
  await extractVerified(Readable.from([await archive([{ name: 'My Music', type: 'symlink', linkname: '../../outside' }, ...good])]), root, manifest(good));
  assert.deepEqual(await fs.readdir(root), ['file.txt']);
  assert.equal(await fs.readFile(path.join(root, 'file.txt'), 'utf8'), 'good');
});
test('existing files are never overwritten', async () => {
  const root = await fixture(); await fs.writeFile(path.join(root, 'file.txt'), 'original');
  const entries = [{ name: 'file.txt', data: 'replacement' }];
  await assert.rejects(extractVerified(Readable.from([await archive(entries)]), root, manifest(entries)), /비어 있는/);
  assert.equal(await fs.readFile(path.join(root, 'file.txt'), 'utf8'), 'original');
});

test('older PAX archives cross arbitrary pipe boundaries and reject a damaged header or terminator', async () => {
  const name = '자료'.repeat(38) + '.txt';
  const entries = [{ name, data: '이전 판' }, { name: 'zero', data: '' }];
  const bytes = await archive(entries);
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 17) chunks.push(bytes.subarray(i, i + 17));
  const root = await fixture();
  const report = await extractVerified(Readable.from(chunks), root, manifest(entries));
  assert.equal(report.files, 2);
  assert.equal(await fs.readFile(path.join(root, name), 'utf8'), entries[0].data);
  const corrupt = Buffer.from(bytes);
  corrupt[35] ^= 1;
  for (const bad of [corrupt, bytes.subarray(0, -512), Buffer.concat([bytes, Buffer.alloc(512, 1)])]) {
    await assert.rejects(extractVerified(Readable.from([bad]), await fixture(), manifest(entries)));
  }
});

test('a header-only visitor drains the file and PAX timestamps survive subsecond and pre-epoch dates', async () => {
  const { readArchive } = require('../src/data-worker.cjs');
  const pack = tar.pack(), chunks = [];
  const collected = (async () => { for await (const part of pack) chunks.push(part); })();
  pack.entry({ name: 'skip', mtime: new Date(0), pax: { mtime: '-1.25' } }, Buffer.alloc(512, 7));
  pack.entry({ name: 'keep' }, 'kept');
  pack.finalize();
  await collected;
  const seen = [];
  await readArchive(Readable.from(chunks), async (header, stream) => {
    seen.push(header.name);
    if (header.name === 'skip') { assert.equal(header.mtime.getTime(), -1250); return; }
    const content = [];
    for await (const part of stream) content.push(part);
    assert.equal(Buffer.concat(content).toString(), 'kept');
  });
  assert.deepEqual(seen, ['skip', 'keep']);
});

test('a legacy tar link with a non-UTF-8 PAX name cannot prevent restoring the other files', async () => {
  const good = [{ name: 'keep', data: 'verified' }];
  const bytes = await archive([{ name: '이름'.repeat(35), type: 'symlink', linkname: 'elsewhere' }, ...good]);
  const start = bytes.indexOf(Buffer.from(' path='));
  assert.ok(start >= 512, 'fixture has a PAX path record');
  bytes[start + 6] = 0xff;
  const root = await fixture();
  await extractVerified(Readable.from([bytes]), root, manifest(good));
  assert.deepEqual(await fs.readdir(root), ['keep']);
  assert.equal(await fs.readFile(path.join(root, 'keep'), 'utf8'), 'verified');
});

test('a truncated multibyte filename in a legacy PAX archive matches the restic JSON listing', async () => {
  const prefix = 'a'.repeat(101), expected = prefix + '��';
  const bytes = await archive([{ name: prefix + 'XY', data: 'kept' }]);
  const record = Buffer.from(' path=' + prefix + 'XY\n');
  const start = bytes.indexOf(record);
  assert.ok(start >= 512, 'fixture has a PAX path record');
  bytes.set([0xe1, 0x80], start + record.length - 3);
  const root = await fixture();
  await extractVerified(Readable.from([bytes]), root, manifest([{ name: expected, data: 'kept' }]));
  assert.equal(await fs.readFile(path.join(root, expected), 'utf8'), 'kept');
});
