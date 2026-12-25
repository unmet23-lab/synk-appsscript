'use strict';
// 앱에 빠진 master 고침 찾기(desktop/tools/release-gap.cjs). 작은 git 저장소와 앱 원천을 만들어 커밋마다 판정을 본다.
const test = require('node:test'), { after } = test, assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const gap = require('../tools/release-gap.cjs');

const cleanup = [];
after(() => { for (const dir of cleanup) fs.rmSync(dir, { recursive: true, force: true }); });
function tempDir(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), name));
  cleanup.push(dir);
  return dir;
}
// 훅 안에서 돌 때 물려받은 git 자리 변수가 이 저장소를 가리키지 않게 뺀다.
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/.test(name)));
function makeRepo() {
  const dir = tempDir('synk-release-gap-');
  const git = (args, env = {}) => execFileSync('git', ['-c', 'user.name=synk-test', '-c', 'user.email=test@example.com', '-c', 'core.autocrlf=false', ...args], { cwd: dir, encoding: 'utf8', env: { ...cleanEnv, ...env } });
  git(['init', '-q']);
  const commit = (message, files = {}, remove = [], when = null) => {
    for (const [file, value] of Object.entries(files)) {
      const target = path.join(dir, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, value);
    }
    for (const file of remove) git(['rm', '-q', file]);
    git(['add', '-A']);
    const date = when ? { GIT_AUTHOR_DATE: `${when} +0000`, GIT_COMMITTER_DATE: `${when} +0000` } : {};
    git(['commit', '-q', '-m', message], date);
    return git(['rev-parse', 'HEAD']).trim();
  };
  return { dir, commit };
}
// 동결 폴더처럼 release-input.json과 source/를 쓴다.
function writeRelease(files, { withSource = true } = {}) {
  const dir = tempDir('synk-release-input-');
  const sourceFiles = Object.entries(files).map(([file, value]) => {
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value);
    if (withSource) {
      const target = path.join(dir, 'source', ...file.split('/'));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, bytes);
    }
    return { path: file, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  });
  fs.writeFileSync(path.join(dir, 'release-input.json'), JSON.stringify({ version: '0.1.0', buildId: '20261217.1', sourceFiles }));
  return dir;
}

const FIRST = {
  'desktop/src/main.cjs': "const alpha = require('./alpha');\nconsole.log('first release line');\n",
  'desktop/src/same.cjs': "module.exports = 'unchanged module';\n",
  'desktop/src/helper.cjs': "exports.helperName = 'helper';\n",
  'desktop/src/extra.cjs': "exports.extraName = 'extra';\n",
  'desktop/src/flags.cjs': 'function first() {\n  return false;\n}\n',
  'desktop/src/loop.cjs': 'for (const item of items) {\n  if (item.done) continue;\n}\n',
  'desktop/renderer/look.css': '.panel { color: black; }\n.panel-title { font-weight: 700; }\n',
  'desktop/renderer/old.css': '.legacy-card { margin: 4px; }\n',
  'desktop/assets/pic.png': Buffer.from([1, 0, 2, 0, 3]),
  'packages/motif/src/index.mjs': "export const motifName = 'core';\n",
  'desktop/package.json': '{"name":"not-in-release"}\n',
};
const MAIN_NOW = FIRST['desktop/src/main.cjs'] + "const beta = require('./beta');\nconsole.log('second release line');\nmodule.exports = { alpha, beta };\n";
const LOOK_ADDED = ['.panel-body { padding: 12px; }', '.panel-foot { padding: 8px; }', '.panel-note { opacity: 0.6; }', '.panel-wide { width: 100%; }'];
const MOTIF_NOW = FIRST['packages/motif/src/index.mjs'] + 'export const motifVersion = 2;\n';
const HELPER_NOW = FIRST['desktop/src/helper.cjs'] + 'exports.helperOne = 1;\nexports.helperTwo = 2;\nexports.helperThree = 3;\n';

// trackIndex는 날짜를 걸러내려고 숫자만 있는 낱말을 무시한다. 시험에 쓰는
// 커밋 번호가 우연히 숫자로 시작하면 첫 글자(a-f)까지 적어 줄 위치를 검사한다.
function trackToken(hash) {
  return hash.slice(0, Math.max(9, hash.search(/[a-f]/) + 1));
}
test('트랙 시험은 숫자 아홉 자리로 시작하는 커밋도 첫 영문자까지 적는다', () => {
  assert.equal(trackToken('374473121665b3b5ef5a8414a1566a7e7343e370'), '374473121665b');
  assert.equal(trackToken('a3153f821fee67d44e0664967420322073f3ea70'), 'a3153f821');
});
// git 저장소는 한 번만 만들어 시험들이 나눠 쓴다(Windows에서 git을 부를 때마다 느리다). 시험마다 앱 원천은 새로 쓴다.
// 첫 판 커밋만 40일 전으로 적어 기본 기간(30일) 밖에 둔다.
let made = null;
function scenario() {
  if (made) return { ...made, app: { ...made.app } };
  const repo = makeRepo(), hash = {};
  hash.first = repo.commit('첫 판', FIRST, [], Math.floor(Date.now() / 1000) - 40 * 86400);
  hash.missing = repo.commit('빠진 고침', { 'desktop/src/main.cjs': MAIN_NOW });
  hash.partial = repo.commit('일부만 실린 고침', { 'desktop/renderer/look.css': FIRST['desktop/renderer/look.css'] + LOOK_ADDED.join('\n') + '\n' });
  hash.removed = repo.commit('옛 화면 걷기', {}, ['desktop/renderer/old.css']);
  hash.added = repo.commit('새 화면', { 'desktop/renderer/fresh.mjs': 'export const freshValue = 42;\n' });
  hash.picture = repo.commit('그림 바꿈', { 'desktop/assets/pic.png': Buffer.from([9, 0, 9, 0, 9]) });
  hash.shipped = repo.commit('실린 고침', { 'packages/motif/src/index.mjs': MOTIF_NOW });
  hash.twofile = repo.commit('두 파일 고침', { 'desktop/src/helper.cjs': HELPER_NOW, 'desktop/src/extra.cjs': FIRST['desktop/src/extra.cjs'] + 'exports.extraFix = true;\n' });
  hash.dupe = repo.commit('같은 줄을 한 번 더', { 'desktop/src/flags.cjs': FIRST['desktop/src/flags.cjs'] + 'function second() {\n  return false;\n}\n' });
  hash.short = repo.commit('짧은 줄', { 'desktop/src/loop.cjs': 'for (const item of items) {\n  if (item.done) continue;\n  break\n}\n' });
  hash.picAdd = repo.commit('그림 둘 넣기', { 'desktop/assets/pic2.png': Buffer.from([5, 0, 5]) });
  hash.picDel = repo.commit('그림 둘 빼기', {}, ['desktop/assets/pic2.png']);
  hash.picReadd = repo.commit('그림 둘 다시 넣기', { 'desktop/assets/pic2.png': Buffer.from([6, 0, 6]) });
  repo.commit('트랙', { 'docs/_ops/트랙.md': `# 트랙\n- 빠진 고침 \`${trackToken(hash.missing)}\`. 남은 일: 다음 PC 판\n` });
  // 앱 원천: 첫 판 위에 일부만 실린 고침의 세 줄, 실린 고침, 두 파일 고침의 한 파일만 얹었다. 바뀌지 않은 파일 하나는 CRLF로 둔다.
  const app = {
    'src/main.cjs': FIRST['desktop/src/main.cjs'],
    'src/same.cjs': FIRST['desktop/src/same.cjs'].replace(/\n/g, '\r\n'),
    'src/helper.cjs': HELPER_NOW,
    'src/extra.cjs': FIRST['desktop/src/extra.cjs'],
    'src/flags.cjs': FIRST['desktop/src/flags.cjs'],
    'src/loop.cjs': FIRST['desktop/src/loop.cjs'],
    'renderer/look.css': FIRST['desktop/renderer/look.css'] + LOOK_ADDED.slice(0, 3).join('\n') + '\n',
    'renderer/old.css': FIRST['desktop/renderer/old.css'],
    'assets/pic.png': FIRST['desktop/assets/pic.png'],
    'src/motif-core/index.mjs': MOTIF_NOW,
  };
  made = { repo, hash, app };
  return { repo, hash, app: { ...app } };
}
const byHash = result => Object.fromEntries(result.commits.map(row => [row.hash, row]));

test('고친 줄이 앱에 없는 커밋을 빠짐과 일부로 가르고, 지운 파일, 새 파일, 그림, 같은 줄, 짧은 줄까지 센다', () => {
  const { repo, hash, app } = scenario();
  const result = gap.findGap({ release: gap.folderRelease(writeRelease(app)), repo: repo.dir, master: 'HEAD' });
  assert.deepEqual(result.files.diff, ['assets/pic.png', 'renderer/look.css', 'src/extra.cjs', 'src/flags.cjs', 'src/loop.cjs', 'src/main.cjs']);
  assert.deepEqual(result.files.new, ['assets/pic2.png', 'renderer/fresh.mjs']);
  assert.deepEqual(result.files.gone, ['renderer/old.css']);
  const by = byHash(result);
  assert.deepEqual([by[hash.missing].state, by[hash.missing].missing, by[hash.missing].live], ['missing', 3, 3]);
  assert.deepEqual(by[hash.missing].track, ['트랙 2행']);
  assert.deepEqual([by[hash.partial].state, by[hash.partial].missing, by[hash.partial].live], ['partial', 1, 4]);
  assert.equal(by[hash.removed].state, 'missing');
  assert.deepEqual(by[hash.removed].files, ['renderer/old.css']);
  assert.equal(by[hash.added].state, 'missing');
  // 그림은 첫 판(기간 밖)에서 나왔지만 바꾼 커밋의 앞 판이 앱 판과 같아 그 커밋을 빠진 것으로 센다.
  assert.deepEqual([by[hash.picture].state, by[hash.picture].files], ['missing', ['assets/pic.png']]);
  // 한 파일은 실리고 다른 파일 한 줄만 빠진 커밋은 실린 파일의 줄까지 세어 일부만 실린 고침이다.
  assert.deepEqual([by[hash.twofile].state, by[hash.twofile].missing, by[hash.twofile].live, by[hash.twofile].files], ['partial', 1, 4, ['src/extra.cjs']]);
  // 앱에 이미 있는 줄을 master가 한 번 더 넣었어도 수가 모자라면 빠진 줄이다.
  assert.deepEqual([by[hash.dupe].state, by[hash.dupe].missing, by[hash.dupe].live], ['missing', 2, 2]);
  assert.deepEqual([by[hash.short].state, by[hash.short].missing], ['missing', 1]);
  // 넣고 빼고 다시 넣은 그림은 다시 넣은 커밋만 빠졌다. 앱에는 뺀 결과가 이미 맞다.
  assert.equal(by[hash.picReadd].state, 'missing');
  for (const name of ['shipped', 'first', 'picAdd', 'picDel']) assert.equal(by[hash[name]], undefined, name);
  assert.equal(result.commits.length, 9);
  assert.deepEqual(result.unknown, []);
  assert.deepEqual(result.leftovers, []);
  const text = gap.formatGap(result);
  assert.match(text, /앱에 없는 고침 7개/);
  assert.match(text, /일부만 실린 고침 2개/);
  assert.match(text, new RegExp(hash.missing.slice(0, 9) + '  빠진 고침'));
  assert.match(text, /빠진 줄 3\/3, 파일 1개, 트랙 2행/);
});

test('커밋 번호가 기다림 장이나 후속 장에 적혀 있어도 찾고, 어느 장의 몇 행인지 적는다', () => {
  const repo = makeRepo();
  repo.commit('첫 판', { 'desktop/src/main.cjs': FIRST['desktop/src/main.cjs'] });
  const hash = repo.commit('빠진 고침', { 'desktop/src/main.cjs': MAIN_NOW }), line = `- 빠진 고침 \`${trackToken(hash)}\`. 남은 일: 다음 PC 판\n`;
  repo.commit('트랙', { 'docs/_ops/트랙.md': '# 트랙\n', 'docs/_ops/보관/트랙_기다림.md': '# 기다림\n' + line, 'docs/_ops/보관/트랙_후속.md': '# 후속\n\n' + line });
  const result = gap.findGap({ release: gap.folderRelease(writeRelease({ 'src/main.cjs': FIRST['desktop/src/main.cjs'] })), repo: repo.dir, master: 'HEAD' });
  assert.deepEqual(byHash(result)[hash].track, ['트랙_기다림 2행', '트랙_후속 3행']);
  assert.match(gap.formatGap(result), /트랙_기다림 2행, 트랙_후속 3행/);
});

test('원천 폴더가 없거나 원천이 적힌 판과 다르면 해시로 앱 판을 찾아 그 뒤 커밋을 빠진 것으로 센다', () => {
  const { repo, hash, app } = scenario();
  const release = gap.folderRelease(writeRelease(app, { withSource: false }));
  assert.equal(release.files.get('src/main.cjs').bytes, null);
  const result = gap.findGap({ release, repo: repo.dir, master: 'HEAD' });
  const by = byHash(result);
  assert.equal(by[hash.missing].state, 'missing');
  assert.equal(by[hash.picture].state, 'missing');
  assert.equal(by[hash.removed].state, 'missing');
  // 가지에서 세 줄만 얹은 look.css는 master 역사에 같은 판이 없어 커밋에 붙이지 않고 따로 알린다.
  assert.ok(result.unknown.includes('renderer/look.css'));
  assert.equal(by[hash.partial], undefined);
  assert.ok(!result.files.diff.includes('src/same.cjs'), 'CRLF만 다른 파일은 같은 판이다');

  // 원천 폴더에 다른 판(지금 master 판)이 남아 있어도 release-input.json에 적힌 판으로 견준다.
  const dir = writeRelease(app);
  fs.writeFileSync(path.join(dir, 'source', 'src', 'main.cjs'), MAIN_NOW);
  const stale = gap.folderRelease(dir);
  assert.equal(stale.files.get('src/main.cjs').bytes, null);
  const again = gap.findGap({ release: stale, repo: repo.dir, master: 'HEAD' });
  assert.ok(again.files.diff.includes('src/main.cjs'));
  assert.equal(byHash(again)[hash.missing].state, 'missing');
});

test('기간 밖 커밋은 보지 않고, 커밋으로 설명되지 않는 줄과 들여쓰기만 다른 파일은 따로 알린다', () => {
  const { repo, hash, app } = scenario();
  app['src/same.cjs'] = FIRST['desktop/src/same.cjs'] + "module.exports.hotfix = 'only in the app';\n";
  app['renderer/look.css'] = app['renderer/look.css'].replace('.panel-title { font-weight: 700; }\n', '');
  app['src/motif-core/index.mjs'] = MOTIF_NOW.replace(/^/gm, '  ').trimEnd() + '\n';
  const release = gap.folderRelease(writeRelease(app));
  const recent = gap.findGap({ release, repo: repo.dir, master: 'HEAD' });
  assert.deepEqual(recent.leftovers, [
    { path: 'renderer/look.css', onlyMaster: 1, onlyApp: 0 },
    { path: 'src/motif-core/index.mjs', onlyMaster: 0, onlyApp: 0 },
    { path: 'src/same.cjs', onlyMaster: 0, onlyApp: 1 },
  ]);
  assert.equal(byHash(recent)[hash.first], undefined);
  const text = gap.formatGap(recent);
  assert.match(text, /앱에만 있는 줄이 남은 파일 1개[^\n]*\n  src\/same\.cjs: 앱에만 있는 줄 1/);
  assert.match(text, /설명되지 않는 master 줄이 남은 파일 1개[^\n]*\n  renderer\/look\.css: master에만 있는 줄 1/);
  assert.match(text, /들여쓰기, 괄호 줄, 줄 순서만 다른 파일 1개\n  src\/motif-core\/index\.mjs/);
  // 기간을 늘리면 첫 판 커밋이 빠진 .panel-title 줄을 설명한다.
  const wide = gap.findGap({ release, repo: repo.dir, master: 'HEAD', days: 3650 });
  const first = byHash(wide)[hash.first];
  assert.deepEqual([first.state, first.missing, first.files], ['partial', 1, ['renderer/look.css']]);
  assert.deepEqual(wide.leftovers.map(item => item.path), ['src/motif-core/index.mjs', 'src/same.cjs']);
  assert.throws(() => gap.findGap({ release, repo: repo.dir, master: 'HEAD', days: 0 }), /--days/);
});

test('들여쓰기만 바꾼 커밋, 뒤에서 되돌린 줄, 한 글자 값, 앱에 실린 그림을 바꾼 줄 수에 맞게 센다', () => {
  const repo = makeRepo(), hash = {};
  const BASE = {
    'desktop/src/twice.cjs': 'function a() {\n  return false;\n}\nfunction b() {\n  return false;\n}\n',
    'desktop/src/log.cjs': 'log();\n',
    'desktop/src/boot.cjs': 'start();\n',
    'desktop/assets/config.json': '{\n  "levels": [\n    1\n  ]\n}\n',
    'desktop/assets/icon.png': Buffer.from([1, 0, 1]),
    'desktop/src/note.cjs': "exports.note = 'n';\n",
  };
  hash.first = repo.commit('첫 판', BASE, [], Math.floor(Date.now() / 1000) - 40 * 86400);
  hash.delA = repo.commit('같은 줄 하나 빼기', { 'desktop/src/twice.cjs': 'function a() {\n  return false;\n}\nfunction b() {\n}\n' });
  hash.indentB = repo.commit('남은 줄 들여쓰기만', { 'desktop/src/twice.cjs': 'function a() {\n    return false;\n}\nfunction b() {\n}\n' });
  hash.logA = repo.commit('로그 둘과 시작 줄', { 'desktop/src/log.cjs': 'log();\nlog();\nlog();\n', 'desktop/src/boot.cjs': 'start();\ninit();\n' });
  hash.revertB = repo.commit('로그 둘 되돌림', { 'desktop/src/log.cjs': 'log();\n' });
  hash.level = repo.commit('단계 값', { 'desktop/assets/config.json': '{\n  "levels": [\n    2\n  ]\n}\n' });
  hash.iconPlus = repo.commit('아이콘과 메모', { 'desktop/assets/icon.png': Buffer.from([2, 0, 2]), 'desktop/src/note.cjs': "exports.note = 'n';\nexports.extra = 1;\n" });
  const app = {
    'src/twice.cjs': BASE['desktop/src/twice.cjs'],
    'src/log.cjs': BASE['desktop/src/log.cjs'],
    'src/boot.cjs': BASE['desktop/src/boot.cjs'],
    'assets/config.json': BASE['desktop/assets/config.json'],
    'assets/icon.png': Buffer.from([2, 0, 2]),
    'src/note.cjs': BASE['desktop/src/note.cjs'],
  };
  const result = gap.findGap({ release: gap.folderRelease(writeRelease(app)), repo: repo.dir, master: 'HEAD' });
  const by = byHash(result), seen = name => by[hash[name]] && [by[hash[name]].state, by[hash[name]].missing, by[hash[name]].live];
  // 앱에 없는 것은 줄을 뺀 커밋이다. 남은 줄의 들여쓰기만 바꾼 뒤 커밋을 그 자리에 세우지 않는다.
  assert.deepEqual(seen('delA'), ['missing', 1, 1]);
  assert.equal(by[hash.indentB], undefined);
  // 뒤에서 되돌린 로그 두 줄은 지금 master에 남은 줄이 아니라 분모에 넣지 않는다.
  assert.deepEqual(seen('logA'), ['missing', 1, 1]);
  assert.equal(by[hash.revertB], undefined);
  // JSON 배열의 한 글자 값이 바뀐 것도 줄로 센다.
  assert.deepEqual(seen('level'), ['missing', 2, 2]);
  // 앱에 실린 그림은 바꾼 것 하나로 분모에 들어간다.
  assert.deepEqual(seen('iconPlus'), ['missing', 1, 2]);
  assert.equal(result.commits.length, 4);
  assert.deepEqual(result.leftovers, []);
});

test('git log 조각에서 「---」나 「+++」로 시작하는 바뀐 줄을 파일 머리로 읽지 않는다', () => {
  const log = [
    '\0' + 'a'.repeat(40) + '\t1765900000\tCSS 변수 바꿈',
    ':100644 100644 ' + 'b'.repeat(40) + ' ' + 'c'.repeat(40) + ' M\tdesktop/renderer/x.css',
    '',
    'diff --git a/desktop/renderer/x.css b/desktop/renderer/x.css',
    'index bbbbbbb..ccccccc 100644',
    '--- a/desktop/renderer/x.css',
    '+++ b/desktop/renderer/x.css',
    '@@ -2 +2 @@',
    '---accent-old: #111111;',
    '+--accent-new: #222222;',
    '@@ -5,0 +6 @@',
    '+++counter;',
    '',
  ].join('\n');
  const [commit] = gap.parseLog(log);
  assert.equal(commit.subject, 'CSS 변수 바꿈');
  assert.deepEqual(commit.raw.get('desktop/renderer/x.css'), { from: 'b'.repeat(40), to: 'c'.repeat(40), status: 'M' });
  assert.deepEqual(commit.files.get('desktop/renderer/x.css'), { added: ['--accent-new: #222222;', '++counter;'], removed: ['--accent-old: #111111;'] });
});

// asar 머리(pickle 둘)와 파일 몸통을 직접 써서 작은 설치본을 만든다.
function writeAsar(file, entries, unpacked = {}) {
  const header = { files: {} }, chunks = [];
  let offset = 0;
  const place = (name, entry) => {
    const parts = name.split('/');
    let node = header;
    for (const part of parts.slice(0, -1)) node = node.files[part] = node.files[part] || { files: {} };
    node.files[parts.at(-1)] = entry;
  };
  for (const [name, value] of Object.entries(entries)) {
    const bytes = Buffer.from(value);
    place(name, { size: bytes.length, offset: String(offset) });
    offset += bytes.length;
    chunks.push(bytes);
  }
  for (const [name, value] of Object.entries(unpacked)) {
    place(name, { size: Buffer.byteLength(value), unpacked: true });
    const target = path.join(file + '.unpacked', ...name.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, value);
  }
  const json = Buffer.from(JSON.stringify(header)), padded = Math.ceil(json.length / 4) * 4;
  const headerPickle = Buffer.alloc(8 + padded);
  headerPickle.writeUInt32LE(4 + padded, 0);
  headerPickle.writeUInt32LE(json.length, 4);
  json.copy(headerPickle, 8);
  const sizePickle = Buffer.alloc(8);
  sizePickle.writeUInt32LE(4, 0);
  sizePickle.writeUInt32LE(headerPickle.length, 4);
  fs.writeFileSync(file, Buffer.concat([sizePickle, headerPickle, ...chunks]));
}

test('설치본 app.asar에서 src, renderer, assets만 읽고 풀어 둔 파일도 읽는다', () => {
  const dir = tempDir('synk-release-asar-');
  fs.writeFileSync(path.join(dir, 'synk-install.json'), JSON.stringify({ version: '0.6.2', buildId: '20261216.20' }));
  writeAsar(path.join(dir, 'app.asar'), {
    'package.json': '{}', 'src/main.cjs': 'main();\n', 'renderer/estimate/estimate-ui.js': 'export const ui = 1;\n', 'assets/a.txt': 'asset',
  }, { 'src/native/tool.node': 'native-bytes' });
  const release = gap.installedRelease(dir);
  assert.deepEqual([release.version, release.buildId, release.label], ['0.6.2', '20261216.20', '이 PC에 깔린 앱']);
  assert.deepEqual([...release.files.keys()].sort(), ['assets/a.txt', 'renderer/estimate/estimate-ui.js', 'src/main.cjs', 'src/native/tool.node']);
  assert.equal(release.files.get('renderer/estimate/estimate-ui.js').bytes.toString(), 'export const ui = 1;\n');
  assert.equal(release.files.get('src/native/tool.node').bytes.toString(), 'native-bytes');
});

test('모티프 코어는 master의 packages/motif/src와 앱의 src/motif-core로 서로 옮겨 견준다', () => {
  assert.equal(gap.toRelease('packages/motif/src/index.mjs'), 'src/motif-core/index.mjs');
  assert.equal(gap.toMaster('src/motif-core/index.mjs'), 'packages/motif/src/index.mjs');
  assert.equal(gap.toRelease('desktop/renderer/a.css'), 'renderer/a.css');
  assert.equal(gap.toRelease('desktop/package.json'), null);
  assert.deepEqual(gap.parseArgs(['--release=x', '--days=7', '--json']), { master: 'origin/master', days: 7, json: true, release: 'x' });
  assert.throws(() => gap.parseArgs(['--모름']), /모르는 인자/);
});
