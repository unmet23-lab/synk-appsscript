'use strict';
/* 사무실 봇 기능 목록이 설치본과 공개 저장소로 새지 않게 막는 대조(사무실 설계 7절).
   이 시험은 가짜 목록과 임시 폴더, 임시 git 저장소만 쓴다. 실제 목록 파일은 읽지 않는다(어디서나 같은 결과가 나온다) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const leak = require('../tools/solio-office-leak.cjs');
const { readDevCaps, devCapsFiles, cleanDevCaps, mainRoot, DEV_CAPS_REL, DEV_CAPS_NAME } = require('../src/solio-bots-dev.cjs');

/* 가짜 목록. 글은 모두 이 시험에서 지어낸 것이다 */
const FAKE = Object.freeze({
  job: '가짜 손님 봇이 맡는 넓은 일의 자세한 소개',
  sees: '가짜 손님 봇이 들여다보는 세 군데',
  lv: ['가짜 하 강도에서 하루 한 번 하는 일', '가짜 중 강도에서 여섯 시간마다 하는 일', '가짜 상 강도에서 한 시간마다 하는 일'],
  read: '가짜 손님 봇이 읽는 가게 정보 칸 이름',
  name: '가짜기능하나',
  pub: '공개된가짜기능',
  known: '이미있던가짜기능',
  short: '짧은곳',
});
const LIST = {
  kind: 'synk-solio-bots-dev/v1',
  bots: {
    guest: { job: FAKE.job, reads: [FAKE.read], sees: FAKE.sees, lv: FAKE.lv,
      caps: [{ name: FAKE.name, when: '매일', where: '오늘' }, { name: FAKE.pub, when: '매일', pub: true }, { name: FAKE.known, when: '매일', known: true }] },
    money: { job: '가짜 회계 봇이 맡는 넓은 일의 자세한 소개', sees: FAKE.short, lv: ['가', '나', '다'], caps: [] },
  },
};
const SECRETS = [FAKE.job, FAKE.sees, ...FAKE.lv, FAKE.name, '가짜 회계 봇이 맡는 넓은 일의 자세한 소개'];

const tmp = name => fs.mkdtempSync(path.join(os.tmpdir(), `solio-office-leak-${name}-`));
const put = (root, rel, body) => { const f = path.join(root, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); return f; };
function listFile() {
  const dir = tmp('list');
  return put(dir, DEV_CAPS_NAME, JSON.stringify(LIST, null, 2));
}
/* 사무실을 싣는 실을 폴더(사무실 표지 파일 하나와 깨끗한 파일 몇) */
function stage() {
  const dir = tmp('stage');
  put(dir, 'renderer/solio-office-model.mjs', "export const BOTS = { guest: { pub: '손님을 맞습니다' } };\n");
  put(dir, 'renderer/app.css', 'body { margin: 0 }\n');
  put(dir, 'assets/logo.webp', Buffer.from([1, 2, 3, 4]));
  return dir;
}
const noSecret = text => { for (const s of SECRETS) assert.equal(String(text).includes(s), false, '알림에 목록의 글이 옮겨지지 않는다'); };
const throwsWith = (fn, parts, gone = []) => assert.throws(fn, e => {
  for (const p of parts) assert.ok(e.message.includes(p), `알림에 「${p}」가 있다:\n${e.message}`);
  for (const p of gone) assert.equal(e.message.includes(p), false, `알림에 「${p}」가 없다:\n${e.message}`);
  noSecret(e.message);
  return true;
});

test('대조할 글: 자세한 소개, 보는 곳, 강도마다 하는 일은 문장 통째로, 기능 이름은 공개판이나 이미 있던 것만 빼고, 읽는 정보와 너무 짧은 글은 대조하지 않는다', () => {
  const { phrases, names } = leak.needlesOf(LIST);
  assert.deepEqual(new Set(phrases), new Set([FAKE.job, FAKE.sees, ...FAKE.lv, '가짜 회계 봇이 맡는 넓은 일의 자세한 소개']));
  assert.deepEqual(names, [FAKE.name]);
  assert.deepEqual(leak.needlesOf(null), { phrases: [], names: [] });
  assert.deepEqual(leak.needlesOf({ bots: { stranger: { job: FAKE.job } } }), { phrases: [], names: [] }, '봇 여섯 밖의 열쇠는 보지 않는다');
});

test('실을 폴더: 사무실을 싣지 않으면 목록이 없어도 건너뛰고, 싣는데 목록이 없으면 대조하지 못했다고 멈춘다', () => {
  const plain = tmp('plain');
  put(plain, 'renderer/app.mjs', 'export {};\n');
  assert.deepEqual(leak.guardStage(plain, { file: path.join(plain, 'none.json') }), { checked: false, why: 'no-office' });
  throwsWith(() => leak.guardStage(stage(), { file: path.join(plain, 'none.json') }), ['기능 목록 파일이 없어']);
  // 표지는 둘 중 하나만 있어도 사무실을 싣는 판이다
  const dev = tmp('devmark');
  put(dev, 'src/solio-bots-dev.cjs', "'use strict';\n");
  throwsWith(() => leak.guardStage(dev, { file: path.join(plain, 'none.json') }), ['기능 목록 파일이 없어']);
});

test('실을 폴더: 깨끗하면 통과하고, 문장(줄이 바뀌어도)과 기능 이름은 몇째 글인지만 알린다. 공개판과 이미 있던 이름, 읽는 정보, 짧은 글은 걸리지 않는다', () => {
  const file = listFile();
  const clean = stage();
  put(clean, 'renderer/fine.mjs', `const a = '${FAKE.pub}', b = '${FAKE.known}', c = '${FAKE.read}', d = '${FAKE.short}';\n`);
  assert.deepEqual(leak.guardStage(clean, { file, repo: false }), { checked: true, files: 4, repo: null });
  const dirty = stage();
  put(dirty, 'renderer/solio-office-view.mjs', `const say = '${FAKE.lv[1].replace(' 강도에서 ', ' 강도에서\n    ')}';\n`);
  put(dirty, 'src/menu.cjs', `module.exports = ['${FAKE.name}'];\n`);
  throwsWith(() => leak.guardStage(dirty, { file, repo: false }), ['실을 폴더에 봇 기능 목록의 글이 있다', 'renderer/solio-office-view.mjs: 문장', 'src/menu.cjs: 기능 이름'], ['renderer/app.css', 'assets/logo.webp']);
});

test('실을 폴더: 목록 파일 자체나 이름을 바꾼 같은 바이트 사본이 있어도 멈춘다', () => {
  const file = listFile();
  const own = stage();
  put(own, `docs/${DEV_CAPS_NAME}`, '{}');
  throwsWith(() => leak.guardStage(own, { file, repo: false }), [`docs/${DEV_CAPS_NAME}: 목록 파일`]);
  const copy = stage();
  put(copy, 'assets/data.bin', fs.readFileSync(file));
  throwsWith(() => leak.guardStage(copy, { file, repo: false }), ['assets/data.bin: 목록 사본']);
});

test('알림은 스무 곳까지만 줄로 적고 나머지는 수로 말한다', () => {
  const hits = Array.from({ length: 23 }, (x, i) => ({ rel: `f${i}.mjs`, kind: '문장', n: 1 }));
  const text = leak.report(hits);
  assert.equal(text.split('\n').length, 21);
  assert.match(text, /그 밖에 3곳$/);
  assert.equal(leak.report([{ rel: 'a', kind: '목록 사본', n: 0 }]), '  a: 목록 사본');
});

/* 임시 git 저장소. 추적하는 파일, 추적하지 않지만 무시하지 않는 파일, 무시하는 파일을 둔다 */
function repo() {
  const dir = tmp('repo');
  const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', ...args], { cwd: dir, stdio: 'pipe' });
  git('init', '-q');
  put(dir, '.gitignore', 'desktop/ignored/\n');
  put(dir, 'docs/ok.md', '# 깨끗한 글\n');
  put(dir, 'docs/leak.md', `회의 메모: ${FAKE.job}\n`);
  // 그림처럼 바이트 사이에 0이 든 파일. 그 안에 목록의 글이 있어도 보지 않는다
  put(dir, 'docs/pic.png', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]), Buffer.from(FAKE.sees)]));
  put(dir, 'other/z.md', `${FAKE.sees}\n`);
  put(dir, `deep/${DEV_CAPS_NAME}`, '{}');
  git('add', '.gitignore', 'docs', 'other', 'deep');
  put(dir, 'desktop/new.mjs', `export const x = '${FAKE.name}';\n`);
  put(dir, 'desktop/ignored/y.mjs', `export const y = '${FAKE.job}';\n`);
  put(dir, 'tools/fine.cjs', `module.exports = '${FAKE.pub}';\n`);
  return dir;
}

test('공개 저장소: 추적하는 글 파일은 저장소 어디든 보고 아직 추적하지 않은 파일은 네 폴더 안만 본다. 무시하는 파일과 그림은 보지 않고, 같은 바이트 사본은 줄끝이 달라도 저장소 어디든 걸린다(카본 검수 H2). 목록 파일 이름은 저장소 어디든 추적하면 걸린다', () => {
  const file = listFile(), root = repo();
  // 네 폴더 밖에 이름을 바꿔 추적한 같은 바이트 사본, 줄끝만 바꾼 사본, 다른 확장자의 글, 아직 추적하지 않은 글
  put(root, 'notes/copy.dat', fs.readFileSync(file));
  put(root, 'notes/crlf.dat', fs.readFileSync(file, 'utf8').replace(/\n/g, '\r\n'));
  put(root, 'experiences/app.ts', `const a = '${FAKE.lv[0]}';\n`);
  // 확장자가 그림이어도 속이 글이면 읽는다
  put(root, 'notes/shot.png', `${FAKE.job}\n`);
  execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', 'add', 'notes', 'experiences'], { cwd: root, stdio: 'pipe' });
  put(root, 'other/untracked.md', `${FAKE.job}\n`);
  const r = leak.auditRepo({ repoRoot: root, file });
  assert.equal(r.checked, true);
  assert.deepEqual([...new Set(r.hits.map(h => `${h.rel}: ${h.kind}`))].sort(), ['deep/' + DEV_CAPS_NAME + ': 목록 파일', 'desktop/new.mjs: 기능 이름', 'docs/leak.md: 문장', 'experiences/app.ts: 문장', 'notes/copy.dat: 목록 사본', 'notes/crlf.dat: 목록 사본', 'notes/shot.png: 문장', 'other/z.md: 문장']);
  noSecret(leak.report(r.hits));
  assert.deepEqual(leak.auditRepo({ repoRoot: root, file: path.join(root, 'none.json') }), { checked: false, why: 'no-list' }, '목록이 없으면 통과가 아니라 대조하지 못한 것이다');
});

test('출시본과 설치본: 실을 폴더가 깨끗해도 공개 저장소에 글이 있으면 멈추고, 저장소를 읽지 못해도 멈춘다', () => {
  const file = listFile(), root = repo();
  throwsWith(() => leak.guardStage(stage(), { root, file }), ['공개 저장소에 봇 기능 목록의 글이 있다', 'docs/leak.md: 문장', 'desktop/new.mjs: 기능 이름', 'other/z.md: 문장'], ['desktop/ignored', 'docs/pic.png']);
  const cleanRoot = tmp('cleanrepo');
  execFileSync('git', ['init', '-q'], { cwd: cleanRoot, stdio: 'pipe' });
  put(cleanRoot, 'docs/ok.md', '# 깨끗한 글\n');
  const ok = leak.guardStage(stage(), { root: cleanRoot, file });
  assert.deepEqual([ok.checked, ok.files, ok.repo], [true, 3, 1]);
  const notRepo = tmp('notrepo');
  const outside = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: notRepo, stdio: 'pipe' });
  if (outside.status === 0) return; // 임시 폴더가 다른 저장소 안에 있으면 이 경우를 만들 수 없다
  throwsWith(() => leak.guardStage(stage(), { root: notRepo, file }), ['공개 저장소의 파일 목록을 읽지 못해']);
});

/* 개발판 읽기: 가짜 파일 체계 */
const DIR = Symbol('dir');
function fakeFs(files) {
  const map = new Map(Object.entries(files).map(([k, v]) => [path.resolve(k), v]));
  const calls = [];
  const get = p => { const k = path.resolve(p); if (!map.has(k)) throw Object.assign(Error('ENOENT'), { code: 'ENOENT' }); return map.get(k); };
  return {
    calls,
    statSync(p) { calls.push(['stat', p]); const v = get(p); return { isDirectory: () => v === DIR, isFile: () => v !== DIR, size: v === DIR ? 0 : Buffer.byteLength(v) }; },
    readFileSync(p) { calls.push(['read', p]); const v = get(p); if (v === DIR) throw Object.assign(Error('EISDIR'), { code: 'EISDIR' }); return v; },
  };
}
const capsAt = root => path.join(root, ...DEV_CAPS_REL);

test('개발판 읽기: 설치판과 출시 Preview, 모르는 판은 파일을 찾지도 않는다', () => {
  const trap = fakeFs({});
  assert.equal(readDevCaps({ packaged: true, root: path.resolve('/x'), read: trap }), null);
  assert.equal(readDevCaps({ root: path.resolve('/x'), read: trap }), null);
  assert.equal(readDevCaps({ packaged: 'false', root: path.resolve('/x'), read: trap }), null);
  assert.deepEqual(trap.calls, []);
});

test('개발판 읽기: 저장소 뿌리의 목록을 먼저 읽고, 워크트리면 공용 작업본의 같은 자리를 읽는다. 큰 파일과 깨진 파일은 넘긴다', () => {
  const main = path.resolve('/fake/main'), wt = path.resolve('/fake/wt');
  const good = JSON.stringify(LIST);
  const own = fakeFs({ [path.join(main, '.git')]: DIR, [capsAt(main)]: good });
  assert.deepEqual(Object.keys(readDevCaps({ packaged: false, root: main, read: own }).bots), ['guest', 'money']);
  const files = {
    [path.join(wt, '.git')]: 'gitdir: ' + path.join(main, '.git', 'worktrees', 'wt') + '\n',
    [path.join(main, '.git', 'worktrees', 'wt', 'commondir')]: '../..\n',
    [capsAt(main)]: good,
  };
  assert.equal(mainRoot(wt, fakeFs(files)), main);
  assert.deepEqual(devCapsFiles(wt, fakeFs(files)), [capsAt(wt), capsAt(main)]);
  assert.deepEqual(Object.keys(readDevCaps({ packaged: false, root: wt, read: fakeFs(files) }).bots), ['guest', 'money']);
  // commondir이 없으면 worktrees 위를 공용 작업본으로 본다
  const bare = { ...files };
  delete bare[path.join(main, '.git', 'worktrees', 'wt', 'commondir')];
  assert.equal(mainRoot(wt, fakeFs(bare)), main);
  // 워크트리 자리의 파일이 깨졌으면 공용 작업본 자리로 넘어가고, 둘 다 못 쓰면 null
  assert.ok(readDevCaps({ packaged: false, root: wt, read: fakeFs({ ...files, [capsAt(wt)]: '{깨짐' }) }));
  assert.equal(readDevCaps({ packaged: false, root: wt, read: fakeFs({ ...files, [capsAt(main)]: 'x'.repeat(600 * 1024) }) }), null);
  assert.equal(readDevCaps({ packaged: false, root: main, read: fakeFs({ [path.join(main, '.git')]: DIR }) }), null);
  assert.deepEqual(devCapsFiles(''), []);
});

test('개발판 꼴 고르기: 봇 여섯 열쇠와 소개가 있는 봇만, 강도 글은 세 칸일 때만, 기능은 이름과 때가 있을 때만 받고 길이를 자른다', () => {
  assert.equal(cleanDevCaps('{'), null);
  assert.equal(cleanDevCaps({ bots: [] }), null);
  assert.equal(cleanDevCaps({ bots: { stranger: { job: '소개' } } }), null);
  const long = '가'.repeat(500);
  const r = cleanDevCaps({ bots: {
    guest: { job: long, reads: Array.from({ length: 25 }, (x, i) => `칸${i}`), sees: ' 보는  곳 ', lv: ['하', '중'],
      caps: [{ name: '이름', when: ['아침', '낮', '밤'], where: '오늘', pub: 'yes' }, { name: '때 둘', when: ['아침', '낮'] }, { name: '', when: '매일' }, { name: '때 없음' }, { name: '한 때', when: '매일', known: true }] },
    money: { reads: ['칸'] },
  } });
  assert.deepEqual(Object.keys(r.bots), ['guest']);
  const g = r.bots.guest;
  assert.deepEqual([g.job.length, g.reads.length, g.sees, g.lv], [400, 20, '보는 곳', null]);
  assert.deepEqual(g.caps.map(c => [c.name, c.when, c.pub]), [['이름', ['아침', '낮', '밤'], false], ['한 때', '매일', false]]);
  assert.equal('known' in g.caps[1], false, '렌더러에는 공개 여부만 넘긴다');
  assert.ok(Object.isFrozen(r) && Object.isFrozen(g.caps[0].when));
  const many = cleanDevCaps({ bots: { guard: { job: '소개', caps: Array.from({ length: 90 }, (x, i) => ({ name: `기능${i}`, when: '매일' })) } } });
  assert.equal(many.bots.guard.caps.length, 80);
});

test('실을 폴더: 너무 큰 글 파일은 말없이 건너뛰지 않고 대조하지 못했다고 멈춘다. 글이 아닌 큰 파일은 사본만 본다(카본 검수 H1)', () => {
  const file = listFile();
  const big = stage();
  put(big, 'renderer/bundle.js', `// ${'x'.repeat(200)}\n`);
  put(big, 'assets/big.bin', Buffer.alloc(300, 1));
  throwsWith(() => leak.guardStage(big, { file, repo: false, maxText: 128 }), ['renderer/bundle.js: 너무 커서 대조하지 못한 글 파일'], ['assets/big.bin']);
  assert.equal(leak.guardStage(big, { file, repo: false }).checked, true, '기본 한도 안이면 읽어서 대조한다');
});

test('실을 폴더: 묶은 번들처럼 한글을 \\uXXXX로 적은 글도 풀어서 대조한다(Fable 검수 F7)', () => {
  const file = listFile(), dir = stage();
  const esc = s => [...s].map(ch => (ch.codePointAt(0) > 127 ? `\\u${ch.codePointAt(0).toString(16).padStart(4, '0')}` : ch)).join('');
  put(dir, 'renderer/bundle.js', `var a="${esc(FAKE.job)}";var b="\\u{${FAKE.name.codePointAt(0).toString(16)}}${esc(FAKE.name.slice(1))}";\n`);
  throwsWith(() => leak.guardStage(dir, { file, repo: false }), ['renderer/bundle.js: 문장', 'renderer/bundle.js: 기능 이름']);
});

test('명령줄 --stage: 실을 폴더를 주지 않거나 없는 폴더면 멈추고, 사무실 표지가 없는 폴더는 대조하지 못했다고 알린다(카본 검수 H3)', () => {
  const file = listFile(), tool = path.join(__dirname, '..', 'tools', 'solio-office-leak.cjs');
  const run = (...args) => spawnSync(process.execPath, [tool, '--stage', ...args], { encoding: 'utf8', env: { ...process.env, SYNK_SOLIO_BOTS_DEV_FILE: file } });
  const none = run();
  assert.equal(none.status, 1);
  assert.match(none.stderr, /실을 폴더를 --stage 뒤에/);
  assert.equal(run(path.join(tmp('gone'), 'none')).status, 1);
  const plain = tmp('plaincli');
  put(plain, 'renderer/app.mjs', 'export {};\n');
  const p = run(plain);
  assert.equal(p.status, 2);
  assert.match(p.stdout, /사무실 표지가 없는 폴더/);
  const ok = run(stage());
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /걸린 곳이 없습니다/);
  throwsWith(() => leak.guardStage(path.join(plain, 'renderer', 'app.mjs'), { file }), ['실을 폴더가 없다']);
});

test('설치판 본체는 개발판 읽기 모듈을 불러오지도 않고 빈 값을 준다(카본 검수 G2)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  const line = src.split(/\r?\n/).find(l => l.includes("'synk:solio-bots-dev':"));
  assert.ok(line, '개발판 읽기 채널이 있다');
  assert.match(line, /'synk:solio-bots-dev':\(\)=>packaged\?null:require\('\.\/solio-bots-dev\.cjs'\)\.readDevCaps\(\{packaged,/);
});
test('목록 자리는 git이 무시하고 추적하지 않는다', () => {
  const root = path.resolve(__dirname, '..', '..'), rel = DEV_CAPS_REL.join('/');
  assert.equal(spawnSync('git', ['check-ignore', '-q', '--no-index', rel], { cwd: root }).status, 0, '기능 목록 자리는 git 무시 대상이다');
  assert.equal(spawnSync('git', ['ls-files', '--', rel], { cwd: root, encoding: 'utf8' }).stdout.trim(), '', '기능 목록은 추적하지 않는다');
});
