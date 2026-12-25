'use strict';
// 앱에 빠진 master 고침 찾기. 읽기만 한다.
//
// PC 판은 앞 판의 공개 원천 위에 그 판을 내는 세션이 고른 파일만 얹어 만든다. 그래서 master에 올린 desktop 고침도
// 누군가 판에 싣기 전까지는 앱에 없다(12-16 견적 비서 새 창과 솔리오 오늘 한 목록이 그랬다. docs/현장노트/배포_공개.md
// 「좁은 범위로 PC 판을 내며」). 이 도구는 앱 원천과 master의 desktop 원천을 파일마다 견주고, 다른 줄을 최근 커밋에
// 맞춰 커밋 단위로 보여 준다.
//
//   node desktop/tools/release-gap.cjs                    이 PC에 깔린 앱과 origin/master를 견준다
//   node desktop/tools/release-gap.cjs --release=<폴더>    동결 폴더(release-input.json과 source/)나 pc-release 가지
//                                                          사본의 unified와 견준다
//     --master=<커밋>     견줄 master 판(기본 origin/master)
//     --days=<날수>       커밋을 찾을 기간(기본 30)
//     --installed=<폴더>  설치본 resources 폴더(기본 %LOCALAPPDATA%/Programs/SYNKPlatformPreview/resources)
//     --json              묶은 결과를 JSON으로 낸다
//
// assemble-platform-release.cjs도 조립을 마친 뒤 같은 목록을 stderr로 보여 준다. 시험: desktop/tests/release-gap.test.cjs
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { 트랙들 } = require('../../tools/lib/트랙파일.js');

const REPO = path.resolve(__dirname, '..', '..');
const ROOTS = ['src/', 'renderer/', 'assets/'];
const MASTER_ROOTS = ['desktop/src', 'desktop/renderer', 'desktop/assets', 'packages/motif/src'];
// 동결 도구가 형제 폴더 packages/motif/src를 앱 원천의 src/motif-core로 옮겨 싣는다(freeze-platform-release.cjs).
const MOTIF_MASTER = 'packages/motif/src/', MOTIF_RELEASE = 'src/motif-core/';
// 글자나 숫자가 없는 줄(괄호, 빈 줄)은 어느 파일에나 있어 견주는 데 쓰지 않는다. 「break」나 JSON 값 「1」처럼 짧은 줄은 센다.
const meaningful = line => /[\p{L}\p{N}]/u.test(line);
// 저장소를 cwd로 정해 부르므로, 훅 같은 데서 물려받은 git 자리 변수가 다른 저장소를 가리키지 않게 뺀다.
const GIT_PLACE = /^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|PREFIX)$/;

const inScope = file => ROOTS.some(root => file.startsWith(root));
function toRelease(masterPath) {
  if (masterPath.startsWith(MOTIF_MASTER)) return MOTIF_RELEASE + masterPath.slice(MOTIF_MASTER.length);
  if (!masterPath.startsWith('desktop/')) return null;
  const file = masterPath.slice('desktop/'.length);
  return inScope(file) ? file : null;
}
const toMaster = releasePath => releasePath.startsWith(MOTIF_RELEASE) ? MOTIF_MASTER + releasePath.slice(MOTIF_RELEASE.length) : 'desktop/' + releasePath;

function git(cwd, args, { input, raw = false, timeout = 180000 } = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !GIT_PLACE.test(name)));
  return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd, input: input === undefined ? undefined : Buffer.from(input, 'utf8'), encoding: raw ? undefined : 'utf8',
    timeout, maxBuffer: 1 << 30, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    // 일부만 받은 사본에서 없는 글을 하나씩 내려받지 않는다. 못 읽은 파일은 해시로만 견준다.
    env: { ...env, GIT_NO_LAZY_FETCH: '1' },
  });
}
// git cat-file --batch 한 번으로 여러 글을 읽는다. 없거나 blob이 아닌 것은 결과에 넣지 않는다.
function readObjects(cwd, names) {
  const unique = [...new Set(names)], found = new Map();
  if (!unique.length) return found;
  const raw = git(cwd, ['cat-file', '--batch'], { input: unique.join('\n') + '\n', raw: true });
  let at = 0;
  for (const name of unique) {
    const end = raw.indexOf(10, at);
    if (end < 0) break;
    const head = /^[0-9a-f]{40,64} (\S+) (\d+)$/.exec(raw.subarray(at, end).toString('utf8'));
    at = end + 1;
    if (!head) continue;
    const size = Number(head[2]);
    if (head[1] === 'blob') found.set(name, Buffer.from(raw.subarray(at, at + size)));
    at += size + 1;
  }
  return found;
}

const isBinary = bytes => bytes.includes(0);
function lf(bytes) {
  if (isBinary(bytes) || !bytes.includes(13)) return bytes;
  const out = Buffer.allocUnsafe(bytes.length);
  let n = 0;
  for (let i = 0; i < bytes.length; i++) if (!(bytes[i] === 13 && bytes[i + 1] === 10)) out[n++] = bytes[i];
  return out.subarray(0, n);
}
function crlf(bytes) {
  const text = lf(bytes);
  let breaks = 0;
  for (const byte of text) if (byte === 10) breaks++;
  const out = Buffer.allocUnsafe(text.length + breaks);
  let n = 0;
  for (const byte of text) { if (byte === 10) out[n++] = 13; out[n++] = byte; }
  return out;
}
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const blobId = bytes => crypto.createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
// 동결 폴더는 Windows 작업본(CRLF)에서도, git에서 꺼낸 원천(LF)에서도 만들어진다. 줄 끝만 다른 것은 같은 판으로 본다.
const variants = bytes => isBinary(bytes) ? [bytes] : [bytes, lf(bytes), crlf(bytes)];
// 줄마다 몇 번 나오는지 센다(앞뒤 공백을 뺀 줄). 같은 줄이 여러 번 있는 파일에서도 몇 개가 빠졌는지 맞게 센다.
function countLines(lines) {
  const counts = new Map();
  for (const raw of lines) {
    const line = raw.trim();
    if (meaningful(line)) counts.set(line, (counts.get(line) || 0) + 1);
  }
  return counts;
}
const lineCounts = bytes => countLines(bytes ? lf(bytes).toString('utf8').split('\n') : []);
const total = counts => [...counts.values()].reduce((sum, n) => sum + n, 0);
const take = (counts, line) => { const n = counts.get(line) || 0; if (n > 0) counts.set(line, n - 1); return n > 0; };

// 한 파일을 고친 커밋들을 새 것부터 거슬러 오르며, 지금 master에 살아 있는 줄이 어느 커밋 것인지 정한다.
// 같은 커밋이 지우고 다시 넣은 줄(들여쓰기, 옮김)은 바꾼 줄로 보지 않는다. 뒤 커밋이 지운 줄은 가장 가까운 앞 커밋이
// 넣은 줄부터 지운 것으로 본다(되돌림). 앱과 master의 줄 수 차이(모자람)는 그 줄을 바꾼 가장 새 커밋부터 채운다.
// 커밋마다 onCommit(commit, 살아 있는 줄, 그 가운데 앱에 빠진 줄)을 부르고, 커밋으로 채우지 못한 모자람을 돌려준다.
function attribute(touching, masterPath, ours, theirs, onCommit) {
  const alive = new Map(ours), dead = new Map(), addGap = new Map(), delGap = new Map(), goneSeen = new Set();
  for (const [line, n] of ours) if (n > (theirs.get(line) || 0)) addGap.set(line, n - (theirs.get(line) || 0));
  for (const [line, n] of theirs) if (n > (ours.get(line) || 0)) delGap.set(line, n - (ours.get(line) || 0));
  for (const commit of touching) {
    const change = commit.files.get(masterPath);
    if (!change) continue;
    const added = countLines(change.added), removed = countLines(change.removed);
    for (const [line, n] of removed) {
      const both = Math.min(n, added.get(line) || 0);
      if (both) { removed.set(line, n - both); added.set(line, added.get(line) - both); }
    }
    let live = 0, missing = 0;
    for (const [line, n] of added) for (let i = 0; i < n; i++) {
      if (take(dead, line) || !take(alive, line)) continue;
      live++;
      if (take(addGap, line)) missing++;
    }
    for (const [line, n] of removed) for (let i = 0; i < n; i++) {
      dead.set(line, (dead.get(line) || 0) + 1);
      if (take(delGap, line)) { live++; missing++; }
      else if (!ours.has(line) && !goneSeen.has(line)) { goneSeen.add(line); live++; }
    }
    if (live) onCommit(commit, live, missing);
  }
  return { onlyMaster: total(addGap), onlyApp: total(delGap) };
}

// asar 머리를 한 번만 읽고 파일은 제자리에서 바로 꺼낸다. @electron/asar의 extractFile은 파일마다 머리를
// 다시 읽어서 원천 760개를 꺼내는 데 100초가 걸렸다(12-17).
function readAsar(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(16);
    fs.readSync(fd, head, 0, 16, 0);
    const headerSize = head.readUInt32LE(4), jsonSize = head.readUInt32LE(12);
    if (head.readUInt32LE(0) !== 4 || jsonSize + 8 > headerSize) throw Error('asar 머리를 읽지 못했다: ' + file);
    const json = Buffer.alloc(jsonSize);
    fs.readSync(fd, json, 0, jsonSize, 16);
    const base = 8 + headerSize, files = new Map();
    const walk = (node, prefix) => {
      for (const [name, entry] of Object.entries(node.files || {})) {
        const item = prefix ? prefix + '/' + name : name;
        if (entry.files) { walk(entry, item); continue; }
        if (entry.link || !inScope(item)) continue;
        if (entry.unpacked) {
          const outside = path.join(file + '.unpacked', ...item.split('/'));
          files.set(item, fs.existsSync(outside) ? fs.readFileSync(outside) : null);
          continue;
        }
        const bytes = Buffer.alloc(Number(entry.size));
        if (bytes.length) fs.readSync(fd, bytes, 0, bytes.length, base + Number(entry.offset));
        files.set(item, bytes);
      }
    };
    walk(JSON.parse(json.toString('utf8')), '');
    return files;
  } finally { fs.closeSync(fd); }
}

function installedDir() {
  return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'SYNKPlatformPreview', 'resources');
}
function installedRelease(dir = installedDir()) {
  const info = JSON.parse(fs.readFileSync(path.join(dir, 'synk-install.json'), 'utf8'));
  const files = new Map();
  for (const [file, bytes] of readAsar(path.join(dir, 'app.asar'))) files.set(file, { bytes, sha256: null });
  return { label: '이 PC에 깔린 앱', version: info.version, buildId: info.buildId, files };
}
// 동결 폴더나 그 안의 release-input.json 경로를 받는다(조립 도구의 --release=와 같다).
function folderRelease(target, label = '동결 폴더') {
  const dir = fs.statSync(target).isDirectory() ? target : path.dirname(target);
  const input = JSON.parse(fs.readFileSync(path.join(dir, 'release-input.json'), 'utf8'));
  const items = (input.sourceFiles || []).filter(item => inScope(item.path));
  const source = path.join(dir, 'source'), files = new Map();
  let fromGit = null;
  if (!fs.existsSync(source)) {
    // 공개 사본이 원천 폴더를 받지 않았으면(듬성 받기) 같은 사본의 HEAD에서 읽는다.
    fromGit = new Map();
    try {
      const prefix = git(dir, ['rev-parse', '--show-prefix']).trim();
      const names = items.map(item => 'HEAD:' + prefix + 'source/' + item.path), got = readObjects(dir, names);
      items.forEach((item, i) => fromGit.set(item.path, got.get(names[i]) || null));
    } catch { /* git 사본이 아니면 해시로만 견준다 */ }
  }
  for (const item of items) {
    const file = path.join(source, ...item.path.split('/'));
    let bytes = fromGit ? fromGit.get(item.path) || null : fs.existsSync(file) ? fs.readFileSync(file) : null;
    // 원천 파일이 release-input.json에 적힌 판과 다르면(다른 판이 남은 폴더, 원천만 앞서 바뀐 사본) 바이트를 믿지 않고
    // 적힌 해시로만 견준다.
    if (bytes && item.sha256 && !variants(bytes).some(v => sha256(v) === item.sha256)) bytes = null;
    files.set(item.path, { bytes, sha256: item.sha256 });
  }
  return { label, version: input.version, buildId: input.buildId, files };
}

function masterSnapshot(repo, ref, release) {
  const commit = git(repo, ['rev-parse', '--verify', ref + '^{commit}']).trim();
  const when = Number(git(repo, ['show', '-s', '--format=%ct', commit]).trim());
  const entries = [];
  for (const row of git(repo, ['ls-tree', '-r', '-z', commit, '--', ...MASTER_ROOTS]).split('\0')) {
    const tab = row.indexOf('\t');
    if (tab < 0) continue;
    const [, type, blob] = row.slice(0, tab).split(' '), file = toRelease(row.slice(tab + 1));
    if (type === 'blob' && file) entries.push([file, blob]);
  }
  if (!entries.length) throw Error(ref + '에 desktop 원천이 없다. SYNK 저장소에서 돌린다.');
  // 앱 바이트의 git 해시가 master 판과 같은 파일은 읽지 않는다. 다른 파일만 읽어서 견준다.
  const same = new Set(entries.filter(([file, blob]) => {
    const theirs = release.files.get(file);
    return theirs && theirs.bytes && variants(theirs.bytes).some(v => blobId(v) === blob);
  }).map(([file]) => file));
  const bytes = readObjects(repo, entries.filter(([file]) => !same.has(file)).map(([, blob]) => blob));
  return { commit, when, files: new Map(entries.map(([file, blob]) => [file, same.has(file) ? { blob, same: true } : { blob, bytes: bytes.get(blob) || Buffer.alloc(0) }])) };
}
function sameFile(master, release) {
  if (master.same) return true;
  if (release.bytes) return lf(master.bytes).equals(lf(release.bytes));
  return Boolean(release.sha256) && variants(master.bytes).some(v => sha256(v) === release.sha256);
}

const unquote = name => {
  const trimmed = name.replace(/\t$/, '');
  if (!trimmed.startsWith('"')) return trimmed;
  try { return JSON.parse(trimmed); } catch { return trimmed.slice(1, -1); }
};
// git log --raw -p -U0 출력을 커밋마다 { raw: 경로 → { from, to, status }, files: 경로 → { added, removed } }로 읽는다.
// 줄 수를 @@ 머리로 세어서 「---」로 시작하는 지운 줄(CSS 변수 등)을 파일 머리로 잘못 읽지 않는다.
function parseLog(text) {
  const commits = [];
  let commit = null, file = null, hunk = null, oldName = '';
  for (const line of text.split('\n')) {
    if (line.startsWith('\0')) {
      const [hash, time, ...subject] = line.slice(1).split('\t');
      commit = { hash, time: Number(time), subject: subject.join('\t'), raw: new Map(), files: new Map() };
      commits.push(commit);
      file = null; hunk = null;
      continue;
    }
    if (!commit) continue;
    if (hunk) {
      if (line.startsWith('\\')) continue;
      if (line[0] === '-' && hunk.old > 0) { hunk.old--; file.removed.push(line.slice(1)); }
      else if (line[0] === '+' && hunk.new > 0) { hunk.new--; file.added.push(line.slice(1)); }
      else if (line[0] === ' ') { hunk.old--; hunk.new--; }
      if (hunk.old <= 0 && hunk.new <= 0) hunk = null;
      continue;
    }
    if (line.startsWith(':')) {
      const tab = line.indexOf('\t'), fields = line.slice(1, tab).split(' ');
      commit.raw.set(unquote(line.slice(tab + 1)), { from: fields[2], to: fields[3], status: fields[4] });
      continue;
    }
    if (line.startsWith('diff --git ')) { file = null; continue; }
    if (line.startsWith('--- ')) { oldName = unquote(line.slice(4)); continue; }
    if (line.startsWith('+++ ')) {
      const newName = unquote(line.slice(4)), name = newName === '/dev/null' ? oldName.replace(/^a\//, '') : newName.replace(/^b\//, '');
      file = { added: [], removed: [] };
      commit.files.set(name, file);
      continue;
    }
    const header = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line);
    if (header && file) {
      hunk = { old: header[1] === undefined ? 1 : Number(header[1]), new: header[2] === undefined ? 1 : Number(header[2]) };
      if (hunk.old <= 0 && hunk.new <= 0) hunk = null;
    }
  }
  return commits;
}
const LOG_FORMAT = ['--no-renames', '--no-color', '--raw', '--no-abbrev', '-p', '-U0', '--format=%x00%H%x09%ct%x09%s'];
function history(repo, commit, days, masterPaths) {
  // 경로가 너무 많으면(Windows 명령 줄 한도) 원천 뿌리 전체를 받아 읽을 때 거른다.
  const specs = masterPaths.join(' ').length > 20000 ? MASTER_ROOTS : masterPaths;
  return parseLog(git(repo, ['log', commit, '--since=' + days + '.days.ago', '--no-merges', ...LOG_FORMAT, '--', ...specs], { timeout: 300000 }));
}
// 트랙 세 장에서 커밋 번호(앞 7자 이상)가 적힌 줄을 찾는다. 숫자만으로 된 낱말(날짜)은 커밋 번호로 보지 않는다.
function trackIndex(repo, commit) {
  const index = new Map();
  for (const sheet of 트랙들) {
    let text;
    try { text = git(repo, ['show', commit + ':' + sheet]); } catch { continue; }
    text.split(/\r?\n/).forEach((line, i) => {
      for (const token of line.match(/\b[0-9a-f]{7,64}\b/g) || []) {
        if (!/[a-f]/.test(token)) continue;
        if (!index.has(token)) index.set(token, new Set());
        index.get(token).add(path.posix.basename(sheet, '.md') + ' ' + (i + 1) + '행');
      }
    });
  }
  return hash => {
    const lines = new Set();
    for (let n = 7; n <= hash.length; n++) for (const line of index.get(hash.slice(0, n)) || []) lines.add(line);
    return [...lines];
  };
}

function findGap({ release, repo = REPO, master = 'origin/master', days = 30 } = {}) {
  if (!release || !(release.files instanceof Map)) throw Error('견줄 앱 원천이 없다');
  if (!Number.isInteger(days) || days < 1) throw Error('--days는 1 이상의 정수다');
  const head = masterSnapshot(repo, master, release), changed = [];
  for (const file of new Set([...head.files.keys(), ...release.files.keys()])) {
    const ours = head.files.get(file), theirs = release.files.get(file);
    if (ours && theirs) { if (!sameFile(ours, theirs)) changed.push({ path: file, kind: 'diff' }); }
    else changed.push({ path: file, kind: ours ? 'new' : 'gone' });
  }
  changed.sort((a, b) => a.path.localeCompare(b.path, 'en'));
  const commits = changed.length ? history(repo, head.commit, days, changed.map(item => toMaster(item.path))) : [];

  const tally = new Map(), leftovers = [], unknown = [];
  const count = (commit, file, live, missing) => {
    if (!tally.has(commit.hash)) tally.set(commit.hash, { hash: commit.hash, time: commit.time, subject: commit.subject, live: 0, missing: 0, files: new Set() });
    const row = tally.get(commit.hash);
    row.live += live; row.missing += missing;
    if (missing) row.files.add(file);
  };
  // 앱 바이트를 못 읽은 파일은 해시로 앱 판을 찾아야 하니 그 파일들의 지난 판(커밋 앞뒤)을 한 번에 읽어 둔다.
  const hashOnly = changed.filter(item => { const theirs = release.files.get(item.path); return theirs && !theirs.bytes; });
  const oldBlobs = readObjects(repo, hashOnly.flatMap(item => commits.map(c => c.raw.get(toMaster(item.path))).filter(Boolean)
    .flatMap(raw => [raw.from, raw.to])).filter(id => id && !/^0+$/.test(id)));

  for (const item of changed) {
    const ours = head.files.get(item.path), theirs = release.files.get(item.path), masterPath = toMaster(item.path);
    const touching = commits.filter(c => c.raw.has(masterPath));
    const known = !theirs || Boolean(theirs.bytes);
    const binary = (ours && isBinary(ours.bytes)) || (theirs && theirs.bytes && isBinary(theirs.bytes));
    if (known && !binary) {
      // 줄로 견준다. master에 있는 수보다 앱에 적은 줄은 빠진 더함이고, 앱에 더 많은 줄은 빠진 지움이다(attribute).
      let fileMissing = 0;
      const { onlyMaster, onlyApp } = attribute(touching, masterPath, lineCounts(ours && ours.bytes), lineCounts(theirs && theirs.bytes), (commit, live, missing) => {
        count(commit, item.path, live, missing);
        fileMissing += missing;
      });
      if (onlyMaster || onlyApp) { leftovers.push({ path: item.path, onlyMaster, onlyApp }); continue; }
      if (fileMissing) continue;
      // 글자가 든 줄은 수까지 같은데 파일이 다르면 들여쓰기, 괄호 줄, 줄 순서만 다른 것이다. 말없이 빼지 않고 따로 알린다.
      if (item.kind === 'diff') { leftovers.push({ path: item.path, onlyMaster: 0, onlyApp: 0 }); continue; }
      // 글자가 든 줄이 없는 새 파일이나 지운 파일은 아래에서 파일째로 본다.
    }
    // 그림 같은 바이너리와 앱 바이트를 못 읽은 파일은 파일째로 본다.
    const targets = theirs && theirs.bytes ? new Set(variants(theirs.bytes).map(blobId)) : null;
    const matches = id => {
      if (!theirs || !id || /^0+$/.test(id)) return false;
      if (targets) return targets.has(id);
      const old = oldBlobs.get(id);
      return Boolean(old && theirs.sha256 && variants(old).some(v => sha256(v) === theirs.sha256));
    };
    let cut = -1;
    if (!theirs) {
      // 앱에 없는 파일은 기간 안의 마지막 지움보다 새 커밋만 빠진 것이다. 지운 커밋과 그 앞은 앱과 맞는다.
      const removedAt = touching.findIndex(commit => commit.raw.get(masterPath).status === 'D');
      cut = removedAt < 0 ? touching.length : removedAt;
    } else {
      // 새 커밋부터 거슬러 오르며 앱 판이 어느 커밋의 뒤 판(to)이나 앞 판(from)인지 찾는다. 그보다 새 커밋이 빠진 것이다.
      for (let i = 0; i < touching.length && cut < 0; i++) {
        const raw = touching[i].raw.get(masterPath);
        if (matches(raw.to)) cut = i;
        else if (matches(raw.from)) cut = i + 1;
      }
    }
    // 앱 판을 기간 안에서 못 찾으면 기간 밖의 옛 판인지 가지에서 따로 만든 판인지 알 수 없어 커밋에 붙이지 않고 따로 알린다.
    if (cut > 0) for (const commit of touching.slice(0, cut)) count(commit, item.path, 1, 1);
    else unknown.push(item.path);
  }

  // 빠진 커밋이 함께 고친 파일 가운데 앱과 master가 같은 파일의 줄도 그 커밋의 바꾼 줄에 더한다. 여러 파일 중 일부만
  // 실은 커밋이 통째로 빠진 것처럼 보이지 않게 한다. 그 파일을 고친 기간 안 커밋을 모두 같은 규칙(attribute)으로 거슬러
  // 올라가야 뒤에서 되돌린 줄을 살아 있는 줄로 세지 않는다. 커밋 번호 대신 경로로 부르니 빠진 커밋이 많아도 명령 줄이 넘치지 않는다.
  const flagged = new Set([...tally.values()].filter(row => row.missing > 0).map(row => row.hash));
  if (flagged.size) {
    const changedPaths = new Set(changed.map(item => item.path)), sameFiles = new Set();
    const names = parseLog(git(repo, ['log', head.commit, '--since=' + days + '.days.ago', '--no-merges', '--no-renames', '--raw', '--no-abbrev', '--format=%x00%H%x09%ct%x09%s', '--', ...MASTER_ROOTS], { timeout: 300000 }));
    for (const commit of names) if (flagged.has(commit.hash)) for (const masterPath of commit.raw.keys()) {
      const file = toRelease(masterPath);
      if (file && !changedPaths.has(file) && head.files.has(file)) sameFiles.add(file);
    }
    const entries = [...sameFiles].map(file => [file, head.files.get(file)]);
    const blobs = readObjects(repo, entries.filter(([, entry]) => entry.same).map(([, entry]) => entry.blob));
    const texts = new Map();
    for (const [file, entry] of entries) {
      const bytes = entry.same ? blobs.get(entry.blob) : entry.bytes;
      if (bytes && !isBinary(bytes)) texts.set(file, lineCounts(bytes));
      // 앱에 실린 그림은 빠진 커밋이 만든 판이 지금 master 판일 때만 그 커밋의 바꾼 것 하나로 센다.
      else if (bytes) for (const commit of names) {
        const raw = flagged.has(commit.hash) && commit.raw.get(toMaster(file));
        if (raw && raw.to === entry.blob) tally.get(commit.hash).live += 1;
      }
    }
    const more = texts.size ? history(repo, head.commit, days, [...texts.keys()].map(toMaster)) : [];
    for (const [file, lines] of texts) {
      const masterPath = toMaster(file);
      attribute(more.filter(commit => commit.raw.has(masterPath)), masterPath, lines, lines, (commit, live) => {
        if (flagged.has(commit.hash)) tally.get(commit.hash).live += live;
      });
    }
  }

  const track = trackIndex(repo, head.commit), all = [...tally.values()];
  const rows = all.filter(row => row.missing > 0).map(row => ({
    hash: row.hash, time: row.time, subject: row.subject, live: row.live, missing: row.missing, files: [...row.files].sort(),
    // 커밋이 바꾼 줄 가운데 지금도 master에 살아 있는 줄의 절반 이상이 앱에 없으면 빠진 고침, 그보다 적으면 일부만 실린 고침이다.
    state: row.missing * 2 >= row.live ? 'missing' : 'partial', track: track(row.hash),
  })).sort((a, b) => b.time - a.time || a.hash.localeCompare(b.hash));
  const by = kind => changed.filter(item => item.kind === kind).map(item => item.path);
  return {
    release: { label: release.label, version: release.version, buildId: release.buildId },
    master: { ref: master, commit: head.commit, when: head.when }, days,
    files: { compared: head.files.size, diff: by('diff'), new: by('new'), gone: by('gone') },
    commits: rows, shipped: all.filter(row => row.missing === 0).length, leftovers, unknown,
  };
}

function stamp(seconds) {
  const d = new Date(seconds * 1000), pad = n => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function formatGap(gap, { limit = 40 } = {}) {
  const num = n => n.toLocaleString('en-US'), out = [];
  out.push(`앱에 빠진 master 고침: 앱 ${gap.release.version}(빌드 ${gap.release.buildId}, ${gap.release.label}), 견준 master ${gap.master.ref} ${gap.master.commit.slice(0, 9)}(${stamp(gap.master.when)} 커밋)`);
  out.push(`  앱과 다른 파일 ${num(gap.files.diff.length)}개, master에만 있는 파일 ${num(gap.files.new.length)}개, 앱에만 남은 파일 ${num(gap.files.gone.length)}개`);
  const row = commit => [
    `  ${stamp(commit.time)}  ${commit.hash.slice(0, 9)}  ${commit.subject}`,
    `      빠진 줄 ${num(commit.missing)}/${num(commit.live)}, 파일 ${commit.files.length}개, ${commit.track.length ? commit.track.slice(0, 3).join(', ') : '트랙에 번호 없음'}`,
  ];
  const section = (title, list) => {
    if (!list.length) return;
    out.push('', title);
    for (const commit of list.slice(0, limit)) out.push(...row(commit));
    if (list.length > limit) out.push(`  그 밖에 ${list.length - limit}개는 --json으로 본다`);
  };
  const missing = gap.commits.filter(c => c.state === 'missing'), partial = gap.commits.filter(c => c.state === 'partial');
  const loose = gap.unknown.length + gap.leftovers.length;
  if (!gap.commits.length) out.push('', `최근 ${gap.days}일 커밋 가운데 앱에 빠진 고침은 없다.${loose ? ' 다만 아래 파일은 커밋으로 설명되지 않아 따로 본다.' : ''}`);
  section(`앱에 없는 고침 ${missing.length}개(최근 ${gap.days}일 커밋)`, missing);
  section(`일부만 실린 고침 ${partial.length}개`, partial);
  const list = (items, show) => items.slice(0, 8).map(show).concat(items.length > 8 ? [`  그 밖에 ${items.length - 8}개`] : []);
  if (gap.unknown.length) out.push('', `앱 판을 최근 ${gap.days}일 master 역사에서 찾지 못한 파일 ${gap.unknown.length}개(바이너리나 해시로만 견준 파일이라 커밋에 붙이지 않았다)`, ...list(gap.unknown, file => '  ' + file));
  const appOnly = gap.leftovers.filter(item => item.onlyApp), masterOnly = gap.leftovers.filter(item => item.onlyMaster);
  const layout = gap.leftovers.filter(item => !item.onlyApp && !item.onlyMaster);
  if (appOnly.length) out.push('', `앱에만 있는 줄이 남은 파일 ${appOnly.length}개(이 파일을 master 판으로 덮으면 그 줄이 사라진다. 앱 쪽에서만 고친 것인지 먼저 본다)`, ...list(appOnly, item => `  ${item.path}: 앱에만 있는 줄 ${num(item.onlyApp)}`));
  if (masterOnly.length) out.push('', `최근 ${gap.days}일 커밋으로 설명되지 않는 master 줄이 남은 파일 ${masterOnly.length}개(--days를 늘려 다시 본다)`, ...list(masterOnly, item => `  ${item.path}: master에만 있는 줄 ${num(item.onlyMaster)}`));
  if (layout.length) out.push('', `들여쓰기, 괄호 줄, 줄 순서만 다른 파일 ${layout.length}개`, ...list(layout, item => '  ' + item.path));
  return out.join('\n');
}

function parseArgs(args) {
  const options = { master: 'origin/master', days: 30, json: false };
  for (const arg of args) {
    if (arg === '--json') { options.json = true; continue; }
    const match = /^--(release|master|days|installed)=(.+)$/.exec(arg);
    if (!match) throw Error('모르는 인자: ' + arg);
    options[match[1]] = match[1] === 'days' ? Number(match[2]) : match[2];
  }
  return options;
}
if (require.main === module) {
  try {
    const options = parseArgs(process.argv.slice(2));
    const release = options.release ? folderRelease(path.resolve(options.release)) : installedRelease(options.installed ? path.resolve(options.installed) : undefined);
    const gap = findGap({ release, master: options.master, days: options.days });
    process.stdout.write((options.json ? JSON.stringify(gap, null, 1) : formatGap(gap)) + '\n');
  } catch (error) {
    console.error('앱에 빠진 고침을 찾지 못했다: ' + error.message);
    process.exitCode = 1;
  }
}
module.exports = { findGap, formatGap, folderRelease, installedRelease, readAsar, parseLog, parseArgs, toRelease, toMaster };
