import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import bridge from '../tools/lib/cortex-native-bridge.cjs';
import installer from '../tools/cortex-native/install.cjs';
import stale from '../tools/낡은곳.js';

const repo = path.resolve(import.meta.dirname, '..');

function scratch(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-stale-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function put(dir, name, text) {
  const file = path.join(dir, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
function environment(t, key, value) {
  const previous = process.env[key];
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
  t.after(() => {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  });
}

function isolateGit(t) {
  for (const key of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY']) {
    environment(t, key, undefined);
  }
}

// Before sealing both platforms, exercise an explicitly supplied build under
// a private pin using the same hash and command checks as an installed CLI.
function candidate(t) {
  const artifact = process.env.SYNK_CORTEX_TEST_EXE;
  if (artifact) {
    const binDir = scratch(t);
    const pinsPath = path.join(binDir, 'pins.json');
    fs.copyFileSync(path.join(repo, 'tools/cortex-native/pins.json'), pinsPath);
    const pin = installer.setPin(bridge.platformKey(), artifact, pinsPath);
    fs.copyFileSync(artifact, path.join(binDir, bridge.hashedBinaryName(pin.sha256)));
    assert.equal(bridge.verifyForCommand(pinsPath, binDir, 'stale-scan').available, true);
    const original = bridge.staleScan;
    t.mock.method(bridge, 'staleScan', (payload, opts) => original(payload, { ...opts, pinsPath, binDir }));
    return true;
  }
  const status = bridge.verifyForCommand(undefined, undefined, 'stale-scan');
  if (status.available) return true;
  assert.notEqual(bridge.parseNativeMode(), 'require', status.reason);
  assert.ok(['COMMAND_UNAVAILABLE', 'PIN_NOT_CONFIGURED', 'BINARY_NOT_FOUND', 'BINARY_UNREADABLE'].includes(status.reason), status.reason);
  t.diagnostic('stale-scan 미설치 시 auto 복귀와 require 실패를 확인합니다. ' + status.reason);
  return false;
}

function compare(root, opts, available) {
  const scan = mode => {
    process.env.SYNK_CORTEX_NATIVE = mode;
    return stale.전체점검(root, opts);
  };
  const expected = scan('off');
  if (!available) assert.throws(() => scan('require'), { code: 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE' });
  const before = bridge.getNativeUsageStats();
  const actual = scan(available ? 'require' : 'auto');
  const engine = available ? 'native' : 'fallback';
  assert.ok(bridge.getNativeUsageStats()[engine] > before[engine]);
  assert.deepEqual(actual, expected);
  assert.equal(JSON.stringify(actual), JSON.stringify(expected));
  return actual;
}

test('실제 작업본 전체점검의 기본 범위와 --모두 결과는 JS와 바이트까지 같다', t => {
  const available = candidate(t);
  environment(t, 'SYNK_CORTEX_NATIVE', 'auto');
  environment(t, 'SYNK_MEMORY_DIR', scratch(t));
  for (const 모두 of [false, true]) compare(repo, { 모두 }, available);
});

test('색인 직접 읽기와 전달받은 목록은 삭제된 파일, 스킬과 설계 문서를 같은 순서로 선택한다', t => {
  const available = candidate(t);
  const root = scratch(t);
  environment(t, 'SYNK_CORTEX_NATIVE', 'auto');
  environment(t, 'SYNK_MEMORY_DIR', scratch(t));
  isolateGit(t);
  const git = args => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', windowsHide: true });
  git(['init', '-q']);
  put(root, 'AGENTS.md', '`tools/색인.js`');
  put(root, 'docs/문서_지도.md', '[문서](참조.md)');
  put(root, 'docs/참조.md', '폐어 문서');
  put(root, 'docs/계획.md', '## 여쭐 것\n- 항목');
  put(root, 'docs/보관/PLAN.md', '## 여쭐 것\n- 항목');
  put(root, '.claude/skills/one/SKILL.md', '폐어 줄');
  put(root, '.claude/skills/remotion-one/SKILL.md', '폐어 줄');
  put(root, 'tools/색인.js', '"폐어 안내"');
  put(root, 'tools/삭제됨/하위/삭제.js', '"폐어 경고"');
  put(root, 'docs/삭제됨/계획.md', '## 여쭐 것\n- 항목');
  put(root, 'tools/test.cjs', '"폐어 경고"');
  put(root, stale.표길, JSON.stringify({ 말: [{ 꼴: '폐어', 까닭: '시험', 코드: true }] }));
  git(['add', '-f', '.']);
  fs.unlinkSync(path.join(root, 'tools/색인.js'));
  for (const dir of ['tools/삭제됨', 'docs/삭제됨']) fs.rmSync(path.join(root, dir), { recursive: true });
  const 파일목록 = git(['-c', 'core.quotepath=false', 'ls-files']).trimEnd().split('\n');
  for (const version of [2, 4]) {
    git(['update-index', '--index-version=' + version]);
    const indexed = compare(root, {}, available);
    assert.deepEqual(indexed, compare(root, { 파일목록 }, available));
    assert.deepEqual(indexed.물러남.map(x => x.경로), ['.claude/skills/one/SKILL.md', 'docs/참조.md', 'tools/test.cjs']);
    assert.equal(indexed.사라짐.length, 0);
    assert.deepEqual(indexed.계획표.map(x => x.경로), ['docs/계획.md']);
  }
});

test('임시 색인과 별도 Git 디렉터리는 Git이 고른 목록만 검사하고 직접 색인은 거절한다', t => {
  const available = candidate(t);
  const root = scratch(t), other = scratch(t);
  environment(t, 'SYNK_CORTEX_NATIVE', 'auto');
  environment(t, 'SYNK_MEMORY_DIR', scratch(t));
  isolateGit(t);
  const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', windowsHide: true });
  for (const dir of [root, other]) {
    git(dir, 'init', '-q');
    put(dir, 'tools/base.js', '"폐어 경고"');
    put(dir, 'tools/temp.js', '"폐어 경고"');
    git(dir, 'add', '-f', dir === root ? 'tools/base.js' : 'tools/temp.js');
  }
  put(root, stale.표길, JSON.stringify({ 말: [{ 꼴: '폐어', 까닭: '시험', 코드: true }] }));
  const paths = () => compare(root, {}, available).물러남.map(r => r.경로);
  assert.deepEqual(paths(), ['tools/base.js']);
  const direct = () => bridge.staleScan({
    root, allMode: false, trackedFiles: [], docs: [], coreDocs: [], codeFiles: [], designFiles: [],
    retired: [], memoFiles: [], selectors: { skill: '^$', external: '^$', design: '^$', code: 'js$', records: [] },
  });
  if (available) assert.equal(direct().engine, 'rust');
  for (const [name, value] of [['GIT_INDEX_FILE', path.join(other, '.git', 'index')], ['GIT_DIR', path.join(other, '.git')]]) {
    process.env[name] = value;
    assert.deepEqual(paths(), ['tools/temp.js']);
    if (available) assert.throws(direct, { code: 'CORTEX_STALE_NEED_FILE_LIST' });
    delete process.env[name];
  }
});

test('유니코드 문맥, 메모, 코드 리터럴, 상대 링크와 중첩 계획표를 입력 순서로 검사한다', t => {
  const available = candidate(t);
  const root = scratch(t), memo = scratch(t);
  environment(t, 'SYNK_CORTEX_NATIVE', 'auto');
  environment(t, 'SYNK_MEMORY_DIR', memo);
  const rules = [
    { 꼴: '폐어', 코드: true, 결정: '2026-11-11', 까닭: '시험' },
    { 꼴: '문서전용', 까닭: '산문' },
    { 꼴: '\\bOld\\d+\\b', 코드: true, 까닭: 'ASCII 경계' },
  ];
  const files = {
    'docs/문서_지도.md': '[설계](하위/설계.md)',
    'AGENTS.md': [
      '가나다라😀폐어🙂마바사아 폐어',
      '거둔' + '😀'.repeat(10) + '폐어',
      '폐어' + '🙂'.repeat(22) + '거둔',
      '「폐어」 `폐어` [링크](폐어) <a id="폐어"> <!-- 폐어 --> https://a/폐어',
      '2026-11-11 폐어', '2월 3일 폐어', '11-12 폐어', '11-123 폐어',
      '`tools/생략.js` 파일은 없다', '`docs/길.md:2-4 tools/둘.py#표` [한 번](docs/길.md)',
      '[이름](docs/공백%20포함.md#머리) [범위 밖](../밖.md) [디스크](docs/있음.md)',
      '`tools/폴더.js` `tools/목록.js`', '한Old35글 Old９', '문서전용',
    ].join('\r\n'),
    'docs/하위/설계.md': [
      '## 일정', '### 다른 절', '이 표는 11월 12일의 계획이다. 트랙',
      '### 빠진 절', '| **날짜** | 일 |', '|---|---|', '| 11-12 | 시험 |',
      '#### 안쪽', '| 구분 | 설명 |', '|:-|:-|', '| 1주차 | 항목 |',
      '## 유호님 차례', '```md', '### 가짜', '- 항목', '```',
      '### 요청', '1. 질문', '', '* 두 번째', '## 여쭐 것',
      '이 목록은 2026-12-11의 계획이다. 트랙', '### 하위', '- 통과',
      '[상대](../상대.md#첫째) [공백](<../긴 이름.md>) [있는 길](../../AGENTS.md)',
    ].join('\n'),
    'tools/z.mjs': [
      ' // "폐어 무시"', '# "폐어 무시"', '* "폐어 무시"', 'let a = "폐어";',
      'send(`폐어${x}안내`)', "send('문서전용 안내')", 'send("사용 안내") // "폐어 무시"',
      'const x = /[${]/; log("폐어 검사"); // }', 'say("안녕 \\"폐어\\" 검사")',
    ].join('\n'),
    'tools/a.py': "print('폐어 안내')",
    'tools/폴더.js/안.py': 'pass',
  };
  for (const [name, content] of Object.entries(files)) put(root, name, content);
  put(root, stale.표길, JSON.stringify({ 말: rules }));
  put(root, 'docs/있음.md', '');
  put(memo, '기록.md', '폐어 안내 `tests/메모.js` [무시](다른.md)');
  const 파일목록 = [...Object.keys(files), 'tools/목록.js'];
  const base = compare(root, { 파일목록 }, available);
  assert.deepEqual(base.사라짐.map(x => x.길), ['docs/길.md', 'tools/둘.py', 'docs/공백 포함.md', 'tests/메모.js']);
  assert.deepEqual(base.물러남[0].문맥들, ['가나다라😀폐어🙂마바사아', '마바사아 폐어']);
  assert.deepEqual(base.물러남.filter(x => x.경로 === 'AGENTS.md').map(x => x.줄), [1, 7, 8, 13, 14]);
  assert.deepEqual(base.물러남.slice(-5).map(x => [x.경로, x.줄]), [
    ['메모/기록.md', 1], ['tools/z.mjs', 5], ['tools/z.mjs', 8], ['tools/z.mjs', 9], ['tools/a.py', 1],
  ]);
  assert.deepEqual(base.계획표.map(x => [x.줄, x.머리]), [[4, '빠진 절'], [8, '안쪽'], [17, '요청']]);
  const all = compare(root, { 파일목록, 모두: true, 폴더집합: new Set(['tools/폴더.js', 'docs/긴 이름.md']) }, available);
  assert.deepEqual(all.사라짐.map(x => x.길), [...base.사라짐.slice(0, 3).map(x => x.길), 'docs/상대.md', 'tests/메모.js']);
  put(root, stale.표길, JSON.stringify({ 말: [{ 꼴: '먼저\\s+폐어', 코드: true, 까닭: '이음' }] }));
  put(root, 'tools/a.py', "print('검사 먼저', '폐어 안내')");
  assert.equal(compare(root, { 파일목록 }, available).물러남[0].경로, 'tools/a.py');
});

test('미지원 JS 정규식은 auto에서 복귀하고 require에서는 원인을 드러낸다', t => {
  const available = candidate(t);
  const root = scratch(t), opts = { 파일목록: ['AGENTS.md'] };
  environment(t, 'SYNK_CORTEX_NATIVE', 'auto');
  environment(t, 'SYNK_MEMORY_DIR', scratch(t));
  put(root, 'AGENTS.md', '어제어제 안내');
  for (const 꼴 of ['어제(?=어제)', '(어제)\\1']) {
    put(root, stale.표길, JSON.stringify({ 말: [{ 꼴, 까닭: '시험' }] }));
    process.env.SYNK_CORTEX_NATIVE = 'auto';
    const before = bridge.getNativeUsageStats();
    const result = stale.전체점검(root, opts);
    assert.deepEqual(bridge.getNativeUsageStats(), { ...before, fallback: before.fallback + 1 });
    assert.equal(result.물러남[0].꼴, 꼴);
    process.env.SYNK_CORTEX_NATIVE = 'off';
    assert.deepEqual(result, stale.전체점검(root, opts));
    process.env.SYNK_CORTEX_NATIVE = 'require';
    assert.throws(() => stale.전체점검(root, opts), {
      code: available ? 'CORTEX_STALE_UNSUPPORTED_REGEX' : 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE',
    });
  }
});

test('브리지는 off에서 JS를 한 번만 실행하고 경로 및 파일 크기 거부를 재시도하지 않는다', t => {
  const available = candidate(t);
  const root = scratch(t);
  const payload = {
    root, trackedFiles: [], coreDocs: [], memoFiles: [], codeFiles: [], designFiles: [],
    retired: [], allMode: true, docs: ['../외부.md'],
  };
  let calls = 0;
  const run = mode => bridge.staleScan(payload, {
    env: { ...process.env, SYNK_CORTEX_NATIVE: mode },
    jsFallback() { calls++; return { 물러남: [], 사라짐: [], 계획표: [] }; },
  });
  assert.equal(run('off').engine, 'js');
  if (available) {
    assert.throws(() => run('auto'), { code: 'CORTEX_STALE_UNSAFE_PATH' });
    const dir = scratch(t);
    put(dir, '문서.md', '외부');
    fs.symlinkSync(dir, path.join(root, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
    payload.docs = ['link/문서.md'];
    assert.throws(() => run('require'), { code: 'CORTEX_STALE_UNSAFE_PATH' });
    payload.docs = ['link/없음/문서.md'];
    assert.throws(() => run('require'), { code: 'CORTEX_STALE_UNSAFE_PATH' });
    payload.docs = ['문서.md'];
    put(root, '문서.md', '');
    fs.truncateSync(path.join(root, '문서.md'), 64 * 1024 * 1024 + 1);
    assert.throws(() => run('auto'), { code: 'CORTEX_STALE_FILE_TOO_LARGE' });
  } else {
    assert.throws(() => run('require'), { code: 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE' });
  }
  assert.equal(calls, 1);
});

test('재기는 실제 Git 블롭을 일괄 처리하고 경계가 불명확한 요청만 show로 읽는다', t => {
  const root = scratch(t);
  isolateGit(t);
  const git = args => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  git(['init', '-q']);
  put(root, '자료/한 글.txt', '읽기😀\r\n끝줄');
  put(root, '두번째.txt', '본문\0내용\n');
  put(root, '비어있음', '');
  git(['-c', 'core.autocrlf=false', 'add', '-A']);
  const 판 = git(['write-tree']).trim();
  const rows = [
    ['자료/한 글.txt', '읽기😀'], ['자료/한 글.txt', '끝줄'], ['자료/한 글.txt', '끝줄'],
    ['두번째.txt', '본문\0내용'], ['비어있음', '수정'], ['없음.md', '없음'],
    ['자료', '트리'], [' 앞', '공백'], ['뒤 ', '공백'], ['줄\n바꿈', '개행'], ['제\t어', '탭'],
  ];
  const 글 = rows.map(([경로, 글]) => JSON.stringify({ 때: '2026-12-12', 종류: '길', 경로, 글 })).join('\n');
  const calls = [];
  const args = { git: a => { calls.push(a); return git(a); }, 판, 글 };
  const expected = stale.알림재기(args);
  assert.equal(expected.그대로, 3);
  assert.equal(calls.length, 9);
  calls.length = 0;
  assert.deepEqual(stale.알림재기({ ...args, 저장소: root }), expected);
  assert.deepEqual(calls, rows.slice(6).map(([name]) => ['show', 판 + ':' + name]));
  assert.deepEqual(stale.알림재기({ 판, 글, 저장소: root }), expected);
  const large = Array.from({ length: 100 }, (_, i) =>
    JSON.stringify({ 때: '2026-12-12', 종류: '길', 경로: '없음' + i, 글: '미추적' }));
  const batch = stale.알림재기({ ...args, 저장소: root, 글: [...large, 글.split('\n')[0]].join('\n') });
  assert.deepEqual([batch.그대로, batch.파일없음], [1, 100]);
  assert.equal(calls.length, 5);
  calls.length = 0;
  assert.deepEqual(stale.알림재기({ ...args, 저장소: path.join(root, '미존재') }), expected);
  assert.equal(calls.length, 9);
  calls.length = 0;
  stale.알림재기({ ...args, 저장소: root, 글: 글.split('\n')[0] });
  assert.deepEqual(calls, [['show', 판 + ':자료/한 글.txt']]);
});
