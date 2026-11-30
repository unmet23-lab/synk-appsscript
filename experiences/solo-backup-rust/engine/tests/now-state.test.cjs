'use strict';
// 「지금 상태」 restore (STAGE1_DESIGN.md 4.2): each folder from its own newest backup (restoreBases), and what that
// one could not read from the earlier backups, file by file (gatherEarlier). Both decide from listings alone; the
// real-restic run is in engine.test.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { gatherEarlier, restoreBases, lockedVolumes } = require('../src/engine.cjs');

/** A listing as readManifest gives it: lower-cased keys, `name` as recorded. */
const listing = (entries, left = []) => ({ nodes: new Map(entries.map(([name, type, size = 0]) => [name.toLowerCase(), { name, type, size }])), skipped: { count: left.length, list: left.map(([name, kind]) => ({ name, kind })), cut: false } });
const earlier = (selector, entries, blind = [], cut = false) => ({ selector, at: `${selector}-time`, had: listing(entries), blind: new Set(blind.map(p => p.toLowerCase())), cut });
const names = extra => extra.map(e => `${e.name}@${e.selector}`).sort();

test('a file it could not read comes from the newest earlier backup that has it', async () => {
  const r = await gatherEarlier(['mail.pst'], listing([['report.txt', 'file', 3]]), [earlier('P1', [['mail.pst', 'file', 9]]), earlier('C', [['mail.pst', 'file', 7]])]);
  assert.deepEqual(r.extra, [{ selector: 'P1', name: 'mail.pst', size: 9, backupAt: 'P1-time' }]);
  assert.deepEqual([r.notFound, r.folders], [[], []]);
});

test('what an earlier backup left out where it is looked for is said, not taken for 「in no backup」 (GPT workbackup-fill GA2)', async () => {
  const P1 = { ...earlier('P1', []), had: listing([['sub', 'dir'], ['sub/a.txt', 'file', 1]], [['sub/link', 'link'], ['other/far', 'link'], ['shortcut', 'link']]) };
  const r = await gatherEarlier(['sub', 'shortcut'], listing([]), [P1]);
  assert.deepEqual(names(r.extra), ['sub/a.txt@P1']);
  assert.deepEqual(r.skipped, [{ name: 'sub/link', kind: 'link' }, { name: 'shortcut', kind: 'link' }], 'only where it was looked for');
  assert.deepEqual(r.notFound, [], 'a link is left out, not in no backup');
  // A name a newer earlier backup gives back as a file is restored, not left out, though an older one holds a link there.
  const P0 = { ...earlier('P0', []), had: listing([['sub', 'dir'], ['sub/x', 'file', 1]]), blind: new Set(['sub/y']) };
  const C = { ...earlier('C', []), had: listing([['sub', 'dir'], ['sub/y', 'file', 2]], [['sub/x', 'link']]) };
  const both = await gatherEarlier(['sub'], listing([]), [P0, C]);
  assert.deepEqual(names(both.extra), ['sub/x@P0', 'sub/y@C']);
  assert.deepEqual(both.skipped, [], 'sub/x came back from P0');
  // One the newest backup itself has is its own, not counted again.
  const mine = await gatherEarlier(['sub'], listing([['sub/link', 'file', 1]]), [P1]);
  assert.deepEqual(mine.skipped, []);
});

test('an earlier partial one that could not read it either passes it on to an older one', async () => {
  const r = await gatherEarlier(['mail.pst'], listing([]), [earlier('P1', [['other.txt', 'file', 1]], ['mail.pst']), earlier('C', [['mail.pst', 'file', 7]])]);
  assert.deepEqual(names(r.extra), ['mail.pst@C']);
});

test('an earlier backup that could read where it would be and lacks it ends the search: in no backup', async () => {
  // Made after C and never read: C's older copy of the same name is not brought back.
  const r = await gatherEarlier(['new.pst'], listing([]), [earlier('P1', [['a.txt', 'file', 1]]), earlier('C', [['new.pst', 'file', 5]])]);
  assert.deepEqual([r.extra, r.notFound], [[], ['new.pst']]);
  assert.deepEqual((await gatherEarlier(['never.pst'], listing([]), [earlier('C', [['a.txt', 'file', 1]])])).notFound, ['never.pst']);
});

// GPT workbackup-nowstate GA2: the newest backup could not read a folder; an earlier partial one lacks some of its files.
test('a folder it could not read is gathered file by file — what one earlier backup lacked comes from an older one', async () => {
  const C = earlier('C', [['project', 'dir'], ['project/a.txt', 'file', 1], ['project/b.txt', 'file', 2], ['project/gone.txt', 'file', 3]]);
  const P1 = earlier('P1', [['project', 'dir'], ['project/b.txt', 'file', 20]], ['project/a.txt']);
  const r = await gatherEarlier(['project'], listing([]), [P1, C]);
  assert.deepEqual(names(r.extra), ['project/a.txt@C', 'project/b.txt@P1'], 'gone.txt was read away by P1: deleted before it');
  assert.deepEqual([r.folders, r.notFound], [['project'], []]);
});

test('a cut list says nothing about what is missing, so the search goes on', async () => {
  const r = await gatherEarlier(['new.pst'], listing([]), [earlier('P1', [['a.txt', 'file', 1]], [], true), earlier('C', [['new.pst', 'file', 5]])]);
  assert.deepEqual(names(r.extra), ['new.pst@C']);
});

test('what the newest backup holds is never replaced, and each file is taken once', async () => {
  const base = listing([['project', 'dir'], ['project/kept.txt', 'file', 4]]);
  const r = await gatherEarlier(['project', 'project/a.txt', 'PROJECT/A.TXT'], base, [earlier('C', [['project', 'dir'], ['project/kept.txt', 'file', 1], ['project/a.txt', 'file', 2]])]);
  assert.deepEqual(names(r.extra), ['project/a.txt@C']);
  assert.deepEqual((await gatherEarlier(['kept.txt'], listing([['kept.txt', 'file', 4]]), [earlier('C', [['kept.txt', 'file', 1]])])).extra, []);
});

// 끝판 카본 nowstate A4 ①: an old folder of the same name, deleted before an earlier backup that could read there.
test('a name an earlier backup could read and did not have is not an older folder brought back', async () => {
  const r = await gatherEarlier(['foo'], listing([]), [earlier('P1', [['a.txt', 'file', 1]]), earlier('C', [['foo', 'dir'], ['foo/x.txt', 'file', 2]])]);
  assert.deepEqual([r.extra, r.folders, r.notFound], [[], [], ['foo']]);
});

// 끝판 카본 nowstate A4 ②: a folder became a file — no path under a file is taken.
test('a path under a file is left out: the file wins, the restore can write it', async () => {
  const P1 = earlier('P1', [['a', 'dir'], ['a/b', 'file', 5]], [], true);
  const C = earlier('C', [['a', 'dir'], ['a/b', 'dir'], ['a/b/old.txt', 'file', 3]]);
  assert.deepEqual(names((await gatherEarlier(['a'], listing([]), [P1, C])).extra), ['a/b@P1']);
  const base = listing([['a', 'dir'], ['a/b', 'file', 5]]);
  assert.deepEqual((await gatherEarlier(['a/b/old.txt'], base, [C])).extra, [], 'under a file the newest backup holds');
});

test('one distinct folder keeps the direct scan alongside file and missing requests', async () => {
  const snapshot = earlier('C', [['Docs', 'dir'], ['Docs/f', 'file', 9], ['loose', 'file', 2]]);
  const nodes = snapshot.had.nodes;
  let scans = 0;
  nodes.values = function () { scans++; return Map.prototype.values.call(this); };
  const result = await gatherEarlier(['Docs', 'loose', 'absent', 'DOCS'], listing([]), [snapshot]);
  assert.deepEqual(result.extra.map(file => file.name), ['Docs/f', 'loose']);
  assert.deepEqual(result.notFound, ['absent']);
  assert.equal(scans, 2, 'each visit to the same folder still scans the listing directly');
});

test('only requests that recover folders count towards building an earlier-file index', async t => {
  const base = listing([['kept', 'file', 7]]);
  const newer = earlier('P', [
    ['A', 'dir'], ['A/z', 'file', 1], ['A/a', 'file', 2], ['B', 'dir'], ['B/f', 'file', 3],
    ['C', 'dir'], ['C/f', 'file', 4], ['D', 'dir'], ['D/f', 'file', 5], ['loose', 'file', 6], ['kept', 'dir'],
  ]);
  let olderLoads = 0;
  const older = { selector: 'C', at: 'C-time', blind: new Set(), cut: false, load: async () => {
    olderLoads++;
    return listing([['loose', 'dir'], ['loose/old', 'file', 1], ['absent', 'dir'], ['absent/old', 'file', 1]]);
  } };
  const recover = wanted => gatherEarlier(wanted, base, [newer, older]);

  // Counting scans cannot distinguish two direct reads from one read plus an index.
  // Count the completed indexes stored for this particular listing; other weak maps work normally.
  let indexes = 0;
  const set = WeakMap.prototype.set;
  t.mock.method(WeakMap.prototype, 'set', function (key, value) {
    if (key === newer.had && value instanceof Map) indexes++;
    return set.call(this, key, value);
  });
  const many = await recover(['D', 'B', 'A', 'C']);
  assert.deepEqual(many.extra.map(file => file.name), ['D/f', 'B/f', 'A/z', 'A/a', 'C/f']);
  assert.equal(indexes, 1, 'several folders share one index');
  for (const [wanted, expected] of [
    [['B'], ['B/f', 'loose']],
    [['B', 'A'], ['B/f', 'A/z', 'A/a', 'loose']],
  ]) {
    indexes = 0;
    const result = await recover([...wanted, 'loose', 'absent', 'kept']);
    assert.deepEqual(result.extra.map(file => file.name), expected);
    assert.deepEqual(result.folders, wanted);
    assert.deepEqual(result.notFound, ['absent']);
    assert.equal(indexes, 0, 'trailing files and missing requests do not cause an index');
  }
  assert.equal(olderLoads, 0, 'the newer complete listing settles every request');
});

test('several folders keep request and listing order across nested, overlapping and earlier snapshots', async () => {
  const partial = earlier('P', [
    ['A', 'dir'], ['A/Sub', 'dir'], ['B', 'dir'], ['AB', 'dir'],
    ['A/own', 'file', 1], ['AB/exact', 'file', 2], ['B/FILE', 'file', 3],
    ['A/Sub/z', 'file', 4], ['A/keep', 'file', 5],
  ], ['A/Sub/back']);
  partial.had.skipped.list = [{ name: 'A/Sub/link', kind: 'link' }];
  const complete = earlier('C', [
    ['A', 'dir'], ['A/Sub', 'dir'], ['A/Sub/BACK', 'file', 7], ['A/Sub/deleted', 'file', 6],
  ]);
  const wanted = ['B', 'a/sub', 'A', 'ab', 'b'];
  const result = await gatherEarlier(wanted.values(), listing([['A/keep', 'file', 8]]), [partial, complete]);
  assert.deepEqual(result.extra.map(file => [file.name, file.selector, file.size]), [
    ['B/FILE', 'P', 3], ['A/Sub/z', 'P', 4], ['A/Sub/BACK', 'C', 7], ['A/own', 'P', 1], ['AB/exact', 'P', 2],
  ]);
  assert.deepEqual(result.folders, wanted);
  assert.deepEqual(result.notFound, []);
  assert.deepEqual(result.skipped, partial.had.skipped.list);
});

test('indexed sibling folders under an unrequested parent keep file order across overlapping requests', async () => {
  const previous = earlier('P', [
    ['First', 'dir'], ['First/f', 'file'], ['X', 'dir'], ['X/A', 'dir'], ['X/A/Sub', 'dir'], ['X/B', 'dir'],
    ['X/A/top', 'file'], ['X/A/Sub/z', 'file'], ['X/B/z', 'file'], ['X/B/a', 'file'], ['X/AB/unwanted', 'file'],
  ]);
  const wanted = ['First', 'x/B', 'X/A/sub', 'x/a'];
  const result = await gatherEarlier(wanted, listing([]), [previous]);
  assert.deepEqual(result.folders, wanted);
  assert.deepEqual(result.extra.map(file => file.name), ['First/f', 'X/B/z', 'X/B/a', 'X/A/Sub/z', 'X/A/top']);
});

test('folders discovered in older partial backups share the newest listing scan', async () => {
  const wanted = ['A', 'B', 'C', 'D', 'E'];
  const newest = earlier('recent', [['A', 'dir'], ['A/f', 'file'], ['B', 'dir'], ['B/f', 'file']], wanted.slice(2));
  let scans = 0;
  newest.had.nodes.values = function () { scans++; return Map.prototype.values.call(this); };
  const opened = [];
  const older = wanted.slice(2).map((folder, i) => ({
    selector: folder, at: folder, blind: new Set(wanted.slice(i + 3).map(name => name.toLowerCase())), cut: false,
    async load() {
      opened.push(folder);
      return listing([[folder, 'dir'], [folder + '/f', 'file']]);
    },
  }));
  const result = await gatherEarlier(wanted, listing([]), [newest, ...older]);
  assert.deepEqual(opened, wanted.slice(2));
  assert.deepEqual(result.extra.map(file => file.name + '@' + file.selector), ['A/f@recent', 'B/f@recent', 'C/f@C', 'D/f@D', 'E/f@E']);
  assert.ok(scans <= 2, `the newest listing was scanned ${scans} times`);
});

test('later folders revealed by separate fills do not repeatedly scan the complete listing', async () => {
  const later = ['C', 'D', 'E', 'F'], requested = ['F', 'C', 'E', 'D'];
  const wanted = ['A', 'B', ...requested];
  const opened = [];
  const fills = later.map(folder => ({
    selector: folder, at: folder, only: new Set([folder.toLowerCase()]),
    blind: new Set([folder.toLowerCase() + '/old']), cut: false,
    async load() {
      opened.push(folder);
      return listing([[folder, 'dir'], [folder + '/new', 'file', 2]]);
    },
  }));
  const complete = earlier('full', wanted.flatMap(folder => [[folder, 'dir'], [folder + '/old', 'file', 1]]));
  let scans = 0;
  complete.had.nodes.values = function () { scans++; return Map.prototype.values.call(this); };
  const result = await gatherEarlier(wanted, listing([]), [...fills, complete]);
  assert.deepEqual(opened, requested);
  assert.deepEqual(result.folders, wanted);
  assert.deepEqual(result.extra.map(file => file.name + '@' + file.selector),
    ['A/old@full', 'B/old@full', ...requested.flatMap(folder => [folder + '/new@' + folder, folder + '/old@full'])]);
  assert.ok(scans <= 2, `the complete listing was scanned ${scans} times`);
});

test('individual files across earlier backups are resolved once even after two folders', async () => {
  const files = Array.from({ length: 6 }, (_, i) => 'note-' + i);
  let lookups = 0;
  const snapshots = files.map((file, i) => {
    const snapshot = earlier('P' + i, [['A', 'dir'], ['B', 'dir'], [file, 'file', i + 1]],
      i === files.length - 1 ? [] : ['']);
    snapshot.had.nodes.get = function (key) {
      if (files.includes(key)) lookups++;
      return Map.prototype.get.call(this, key);
    };
    return snapshot;
  });
  const result = await gatherEarlier(['A', 'B', ...files], listing([]), snapshots);
  assert.deepEqual(result.extra.map(({ name, selector }) => [name, selector]), files.map((file, i) => [file, 'P' + i]));
  // The first file needs one lookup, the last six. Resolving again during planning or collection exceeds that sum.
  const visits = files.length * (files.length + 1) / 2;
  assert.ok(lookups <= visits, `the files were looked up ${lookups} times`);
});

// 끝판 카본 nowstate A1: listings are read only as far as needed.
test('an earlier listing is read only when needed, and a folder stops at the first backup that read all of it', async () => {
  let loaded = 0;
  const lazy = (selector, entries, blind = []) => ({ selector, at: selector, blind: new Set(blind), cut: false, load: async () => { loaded++; return listing(entries); } });
  await gatherEarlier([], listing([]), [lazy('C', [['a.txt', 'file', 1]])]);
  assert.equal(loaded, 0, 'nothing wanted: nothing listed');
  const r = await gatherEarlier(['project'], listing([]), [lazy('P1', [['project', 'dir'], ['project/a.txt', 'file', 1]]), lazy('C', [['project', 'dir'], ['project/old.txt', 'file', 1]])]);
  assert.equal(loaded, 1, 'P1 read all of project: C is not listed');
  assert.deepEqual(names(r.extra), ['project/a.txt@P1']);
});

test('a fill that read a whole folder read all of it: what it lacks was gone by then, and no older backup is listed for it (4.4 r7 GA4 · Fable 후속 4)', async () => {
  let loaded = 0;
  const lazy = (selector, entries, more = {}) => ({ selector, at: selector, blind: new Set(), cut: false, ...more, load: async () => { loaded++; return listing(entries); } });
  // `only` '' is how fillFor names a fill asked for the folder itself.
  const F = lazy('F', [['project', 'dir'], ['project/a.txt', 'file', 1]], { only: new Set(['']) });
  const C = lazy('C', [['project', 'dir'], ['project/a.txt', 'file', 1], ['project/old.txt', 'file', 1]]);
  const r = await gatherEarlier(['project'], listing([]), [F, C]);
  assert.deepEqual(names(r.extra), ['project/a.txt@F']);
  assert.equal(loaded, 1, 'C is not listed');
});

// restoreBases — the backup each folder comes from.
const snap = (id, time, paths, tags = []) => ({ id, time: new Date(Date.UTC(2026, 10, 14, time)).toISOString(), paths, tags });
const lists = map => async s => map[s.id] ?? { v: 1, unreadable: [], cut: false };
const bases = sets => sets.map(s => `${s.original}<-${s.snapshot.id}${s.cut ? ' cut' : ''}`);

test('each folder from its newest backup: a newer partial one over the complete one', async () => {
  const C = snap('C', 1, ['D:\\A', 'D:\\B'], ['complete-structure-checked']);
  const P = snap('P', 3, ['D:\\A', 'D:\\B'], ['partial']);
  assert.deepEqual(bases(await restoreBases(C, [C], [P], lists({}))), ['D:\\A<-P', 'D:\\B<-P']);
  // A cut list leaves the complete one; a list that says the folder itself could not be read, too (끝판 A3).
  assert.deepEqual(bases(await restoreBases(C, [C], [P], lists({ P: { v: 1, unreadable: [], cut: true } }))), ['D:\\A<-C', 'D:\\B<-C']);
  assert.deepEqual(bases(await restoreBases(C, [C], [P], lists({ P: { v: 1, unreadable: ['D:\\B'], cut: false } }))), ['D:\\A<-P', 'D:\\B<-C']);
});

// 끝판 카본 nowstate A2 ① · GPT GA1: a folder only a partial backup holds, after a newer backup without it.
test('a folder no complete backup holds comes from the newest partial one that does, whatever came after', async () => {
  const C1 = snap('C1', 1, ['D:\\A'], ['complete-structure-checked']);
  const P1 = snap('P1', 2, ['D:\\A', 'E:\\B'], ['partial']);
  const C2 = snap('C2', 3, ['D:\\A'], ['complete-structure-checked']);
  const P2 = snap('P2', 4, ['D:\\A'], ['partial']);
  assert.deepEqual(bases(await restoreBases(C2, [C2, C1], [P2, P1], lists({}))), ['D:\\A<-P2', 'E:\\B<-P1']);
  // Its list is cut: still the only one, and told as such.
  assert.deepEqual(bases(await restoreBases(C2, [C2, C1], [P2, P1], lists({ P1: { v: 1, unreadable: [], cut: true } }))), ['D:\\A<-P2', 'E:\\B<-P1 cut']);
});

// 끝판 카본 nowstate A2 ②: a folder with newer content in a partial backup, then taken away.
test('a folder taken away comes from its newest backup — a partial one newer than its complete one', async () => {
  const C1 = snap('C1', 1, ['D:\\A', 'E:\\B'], ['complete-structure-checked']);
  const P1 = snap('P1', 2, ['D:\\A', 'E:\\B'], ['partial']);
  const C2 = snap('C2', 3, ['D:\\A'], ['complete-structure-checked']);
  assert.deepEqual(bases(await restoreBases(C2, [C2, C1], [P1], lists({}))), ['D:\\A<-C2', 'E:\\B<-P1']);
});

test('a fill is asked only for the drives a file another program holds is on (4.2 step 8 · 9)', async t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swb-locked-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const free = path.join(root, 'free.txt'); fs.writeFileSync(free, 'readable again');
  // Free again, gone, a folder, not a drive path: none needs a shadow copy (the next backup takes what is free again).
  assert.deepEqual(await lockedVolumes([free, path.join(root, 'gone.txt'), root, 'relative\\x', null, 7]), []);
  if (process.platform !== 'win32') return;
  // Held without sharing (Windows sharing violation 32 — EBUSY in Node): its drive is asked for, once.
  const held = path.join(root, 'held.pst'); fs.writeFileSync(held, 'held');
  const { spawn } = require('node:child_process');
  const holder = spawn('powershell.exe', ['-NoProfile', '-Command', "$f=[IO.File]::Open('" + held + "','Open','ReadWrite','None'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()"], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  await new Promise(ok => holder.stdout.once('data', ok));
  try { assert.deepEqual(await lockedVolumes([free, held, held]), [held.slice(0, 2).toUpperCase()]); }
  finally { holder.stdin.end('\n'); await new Promise(ok => holder.once('exit', ok)); }
  assert.deepEqual(await lockedVolumes([held]), [], 'closed again: no copy needed');
});
