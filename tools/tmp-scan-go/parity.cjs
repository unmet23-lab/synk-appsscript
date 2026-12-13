'use strict';

const assert = require('node:assert/strict');
if (process.argv.length > 2) throw new Error('Usage: node parity.cjs');
const { scanInstalledRust } = require('./batch.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 훑기 } = require('../tmp정리목록.js');

const base = 1666666666;
const active = base + 5.123456;
const ignored = base + 10;
const mtime = p => fs.lstatSync(p).mtimeMs;
const stamp = (p, seconds) => fs.utimesSync(p, seconds, seconds);
const count = (latest, bytes, files) => ({ 최신: latest, 크기: bytes, 파일: files });

function fixtures(sandbox) {
  const rows = [];
  const skipped = [];
  function add(name, root, expected) {
    rows.push({ name, root, expected });
  }
  function directory(name) {
    const root = path.join(sandbox, name);
    fs.mkdirSync(root, { recursive: true });
    stamp(root, base);
    return root;
  }
  function file(dir, name, bytes, seconds) {
    const p = path.join(dir, name);
    fs.writeFileSync(p, Buffer.alloc(bytes));
    stamp(p, seconds);
    return p;
  }

  const missing = path.join(sandbox, '없는 경로');
  add('없는 루트', missing, () => ({ ...count(0, 0, 0), 없음: true }));
  const empty = directory('빈 폴더');
  add('빈 루트', empty, () => count(mtime(empty), 0, 0));
  const regular = file(sandbox, '일반 파일 루트', 11, active);
  add('일반 파일 루트', regular, () => count(mtime(regular), 0, 0));

  const unicode = directory('눈 雪 ⛄');
  const inner = directory('눈 雪 ⛄/공백 있는 이름');
  const fractional = file(inner, '메모_日本語.txt', 17, active);
  file(unicode, '빈 파일', 0, base);
  stamp(inner, base);
  stamp(unicode, base);
  add('다국어 이름과 밀리초 미만 정밀도', unicode, () => count(mtime(fractional), 17, 2));

  const dirs = directory('폴더 시각');
  const newestDir = directory('폴더 시각/newest');
  file(newestDir, 'old.bin', 7, base);
  stamp(newestDir, active);
  stamp(dirs, base);
  add('가장 최근인 하위 폴더', dirs, () => count(mtime(newestDir), 7, 1));

  const gitFileRoot = directory('git 파일');
  const gitFile = file(gitFileRoot, '.git', 9, active);
  stamp(gitFileRoot, base);
  add('일반 파일인 .git', gitFileRoot, () => count(mtime(gitFile), 9, 1));

  const gitPaths = ['HEAD', 'ORIG_HEAD', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD',
    'COMMIT_EDITMSG', 'packed-refs', 'refs/heads/topic', 'logs/refs/heads/topic'];
  for (const [i, gitPath] of gitPaths.entries()) {
    const root = directory('git-' + i);
    const git = path.join(root, '.git');
    const activity = path.join(git, gitPath);
    fs.mkdirSync(path.dirname(activity), { recursive: true });
    const tracked = file(path.dirname(activity), path.basename(activity), 3, active);
    file(git, 'index.lock', 5, ignored);
    const objects = path.join(git, 'objects');
    fs.mkdirSync(objects);
    file(objects, 'HEAD', 7, ignored);
    stamp(objects, ignored);
    for (let dir = path.dirname(activity); dir !== root; dir = path.dirname(dir)) stamp(dir, ignored);
    stamp(root, base);
    add('.git/' + gitPath, root, () => count(mtime(tracked), 15, 3));
  }

  const target = directory('링크 대상');
  const outsideFile = file(target, '외부 파일', 37, ignored);
  stamp(target, base);
  const linked = directory('링크 포함');
  const childLink = path.join(linked, '하위 폴더 링크');
  const rootLink = path.join(sandbox, '루트 폴더 링크');
  const dirLinkType = process.platform === 'win32' ? 'junction' : 'dir';
  fs.symlinkSync(target, childLink, dirLinkType);
  fs.symlinkSync(target, rootLink, dirLinkType);
  stamp(linked, base);
  add('하위 폴더 링크 자신의 시각만 반영', linked, () => count(mtime(childLink), 0, 0));
  add('루트로 명시한 폴더 링크', rootLink, () => count(Math.max(mtime(rootLink), mtime(outsideFile)), 37, 1));

  const fileLinks = directory('파일 링크');
  const fileLink = path.join(fileLinks, '파일 링크');
  const broken = path.join(fileLinks, '끊긴 파일 링크');
  try {
    fs.symlinkSync(outsideFile, fileLink, 'file');
    fs.symlinkSync(missing, broken, 'file');
    stamp(fileLinks, base);
    add('파일 링크와 끊긴 링크', fileLinks, () => count(Math.max(mtime(fileLink), mtime(broken)), 0, 0));
    add('끊긴 링크 자체가 루트', broken, () => count(mtime(broken), 0, 0));
  } catch (error) {
    if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
    skipped.push('파일 심볼릭 링크 만들기 권한 없음');
  }

  const hardlinks = directory('하드링크');
  const first = file(hardlinks, '목록에서 읽는 이름', 3, base);
  const other = path.join(sandbox, '다른 이름');
  fs.linkSync(first, other);
  fs.writeFileSync(other, Buffer.alloc(19));
  stamp(other, active);
  stamp(hardlinks, base);
  add('다른 하드링크 이름으로 크기와 시각 변경', hardlinks, () => count(mtime(other), 19, 1));

  if (process.platform === 'win32') {
    const root = directory('NTFS 이름 끝');
    const exact = path.toNamespacedPath(root);
    file(exact, '이름', 3, base);
    file(exact, '이름.', 11, base);
    for (const name of ['폴더', '폴더.', '폴더 ']) fs.mkdirSync(path.join(exact, name));
    file(path.join(exact, '폴더.'), '기록.', 17, base);
    const newest = file(path.join(exact, '폴더 '), '기록 ', 23, active);
    for (const name of ['폴더', '폴더.', '폴더 ']) stamp(path.join(exact, name), base);
    stamp(root, base);
    // Only fixture creation uses the extended path; both scanners receive the ordinary root.
    add('NTFS 파일과 폴더 이름 끝의 점과 공백', root, () => count(mtime(newest), 54, 4));
  }
  return { rows, skipped };
}

function main() {
  const temp = fs.realpathSync(os.tmpdir());
  const sandbox = fs.mkdtempSync(path.join(temp, 'synk-scan-parity-'));
  try {
    const { rows, skipped } = fixtures(sandbox);
    // Read through the installed v2 helper before lstat can refresh stale NTFS directory entries.
    const result = scanInstalledRust(rows.map(row => row.root));
    assert.ok(Array.isArray(result), '설치된 집계 도구를 확인해 주세요.');
    assert.equal(result.length, rows.length);
    for (const [i, row] of rows.entries()) {
      const node = 훑기(row.root);
      assert.deepEqual(node, row.expected(), 'Node 시험 자료 확인: ' + row.name);
      const st = fs.lstatSync(row.root, { throwIfNoEntry: false });
      if (!st?.isDirectory() || st.isSymbolicLink()) {
        assert.deepEqual(result[i], { ...count(0, 0, 0), 없음: true }, row.name);
        continue;
      }
      assert.deepEqual(result[i], node, 'v2와 Node 대조: ' + row.name);
    }
    console.log(JSON.stringify({ engine: 'rust/windows-helper', passed: rows.length, skipped }));
  } finally {
    if (path.dirname(fs.realpathSync(sandbox)) !== temp || !path.basename(sandbox).startsWith('synk-scan-parity-')) {
      throw new Error('시험 폴더의 위치가 바뀌었습니다');
    }
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
}

main();
