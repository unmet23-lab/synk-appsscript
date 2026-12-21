'use strict';

const assert = require('node:assert/strict');
const { 큰견줌 } = require('./lib/큰견줌.cjs');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, before, describe, test } = require('node:test');
const bridge = require('../tools/lib/cortex-native-bridge.cjs');
const testPin = require('./lib/cortex-test-pin.cjs');
const { buildIndex } = require('../tools/lib/게시성과편.js');
const { postIdOf } = require('../tools/lib/게시성과판정.js');
const { resultRows } = require('../tools/lib/게시성과연결.js');
const ledger = require('../tools/흠장부.js');
const { 재기 } = require('../tools/시스템건강.js');

const repo = path.resolve(__dirname, '..');
const marketing = path.join(repo, 'docs', '마케팅');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketing-scan-'));
let pin;
const env = { ...process.env, SYNK_CORTEX_NATIVE: 'require' };
for (const key of Object.keys(env)) if (/^GIT_/i.test(key)) delete env[key];
const rules = ledger.기준읽기();
after(() => fs.rmSync(dir, { recursive: true, force: true }));

function fixture() {
  const root = fs.mkdtempSync(path.join(dir, 'cases-'));
  function write(rel, data) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof data === 'object' && !Buffer.isBuffer(data) ? JSON.stringify(data) : data);
    return file;
  }
  const shared = 'https://instagram.com/reel/shared1';
  write('😀/기획.md', '\uFEFF <!-- 설명 -->\r\n\r\n 역할：유입 훅: A 처음 · B 다음 😀 \r\n' + shared);
  write('😀/게시/준비.json', '\uFEFF{"z":0.12345678901234567,"a":"\\ud83d","판":[{"계정":"a","훅":"B"}]}');
  write('😀/게시/게시결과.json', { 판: [{ 주소: 'https://youtu.be/ABCDEFGHIJK', 계정: 'a' }] });
  write('😀/게시/성과.json', 'https://instagram.com/reel/ignore');
  write('😀/게시/게시글.TXT', 'HTTPS://m.instagram.com/reel/higher1한글 https://facebook.com/reel/12345678...!');
  write('😀/게시글.md', 'https://www.tiktok.com/@abc/video/12345678');
  write('ｱ/기획.md', shared + ' ' + shared + ' https://instagram.com/reel/higher1');
  write('ｱ/게시/준비.json', '{oops');
  write('ｱ/게시/참고.md', 'https://instagram.com/reel/higher1');
  write('ｱ/게시/최종확인_이력.jsonl', '');
  write('ｱ/게시/최종확인.json', { 결과: '통과' });
  write('빈편/기획.md', '');
  write('다른편/기획.md', Buffer.from([0x23, 0xed, 0xa0, 0x80, 0xf0, 0x9f]));
  write('😀/컷순서.json', '[]');
  write('😀/게시/최종확인_이력.jsonl', [
    '\uFEFF{"결과":"무시"}', ' ', 'false', '{}', 'invalid', 'null',
    '{"시각":"2026-01-02","결과":"작은 흠","갈래":[7],"메모":"끝\\ud83d"}',
  ].join('\r\n'));
  write('😀/게시/검사이력.jsonl', ' '.repeat(1024 * 1024) + '\n' +
    JSON.stringify({ 때: '2026-01-01', 결과: '걸림', 걸림: [{ 등급: '걸림', 규칙: '굳음', 글: '설명' }] }));
  for (const f of ['미학맹검', '미학맹검_대체']) {
    write('😀/게시/' + f + '.json', { 만든때: '2026-01-01', 낱장: [{ 판정: '기각', 약점: ['[K07] [C12]'] }] });
  }
  for (const sub of ['묶음/A/B/LAB_네번째', '묶음/A/B/C/깊음', '판/제외', '😀/제외', '받음/제외', '옛편']) {
    write(sub + '/게시/최종확인.json', { 시각: '2025-12-01', 결과: '통과' });
  }
  const media = write('옛편/게시/movie.mp4', 'video');
  fs.utimesSync(media, 1700000000, 1700000000.123456);
  const st = fs.statSync(media);
  const row = { 바이트: st.size, 수정: new Date(st.mtimeMs).toISOString(), 결과: { 걸림: [{ 항목: '굳음' }] } };
  write('옛편/게시/최종본검사.json', {
    'D:\\작업\\옛편\\게시\\movie.mp4': row, '게시/movie.mp4': row, 'old/movie.mp4': row,
    'stale/movie.mp4': { ...row, 수정: new Date(st.mtimeMs + 1).toISOString() },
    'size/movie.mp4': { ...row, 바이트: st.size + 1 },
    'first/movie.mp4': row,
  });
  write('옛편/first/movie.mp4', 'first candidate differs');
  return root;
}

function indexSnapshot(root) {
  const connections = new Map([['explicit', { folder: '😀', account: 'A' }]]);
  const { folders, resolve } = buildIndex(root, connections);
  const keys = new Set(['explicit', 'youtube:ABCDEFGHIJK', 'instagram:shared1', 'instagram:higher1',
    'instagram:ignore', 'facebook:12345678', 'tiktok:12345678']);
  for (const info of folders.values()) {
    for (const p of resultRows(info.result)) {
      const id = postIdOf(p?.주소);
      if (id) keys.add(id.key);
    }
  }
  const resolved = [...keys].map(key => {
    const hit = resolve(key);
    return [key, hit?.info ? [hit.info.folder, hit.account] : hit];
  });
  return { folders: [...folders].map(([k, v]) => [k, { ...v, plateHooks: [...v.plateHooks] }]), resolved };
}

function off(t) {
  const previous = process.env.SYNK_CORTEX_NATIVE;
  t.after(() => {
    if (previous === undefined) delete process.env.SYNK_CORTEX_NATIVE;
    else process.env.SYNK_CORTEX_NATIVE = previous;
  });
  process.env.SYNK_CORTEX_NATIVE = 'off';
}

test('JS 기준의 강도, 모호한 주소, 잘린 이모지, 빈 이력, 탐색 깊이와 옛 파일 검증', t => {
  off(t);
  const root = fixture();
  const { resolved } = indexSnapshot(root);
  assert.deepEqual(Object.fromEntries(resolved), {
    explicit: ['😀', 'A'], 'youtube:ABCDEFGHIJK': ['😀', 'a'],
    'instagram:shared1': { ambiguous: fs.readdirSync(root).filter(s => ['😀', 'ｱ'].includes(s)) },
    'instagram:higher1': ['😀', null], 'instagram:ignore': null,
    'facebook:12345678': ['😀', null], 'tiktok:12345678': ['😀', null],
  });
  const episodes = ledger.모으기(root, rules);
  assert.equal(episodes.length, 3);
  assert.equal(episodes.find(p => p.편 === '옛편').옛띄움.length, 3);
  assert.equal(episodes.find(p => p.편 === '😀').사건[0].메모, '끝\ud83d');
  assert.equal(episodes.find(p => p.편 === '😀').길, '컷표영상');
  assert.equal(episodes.find(p => p.편 === 'LAB_네번째').길, 'LAB');
});

function useBinary(t) {
  process.env.SYNK_CORTEX_NATIVE = 'require';
  const scan = bridge.marketingScan;
  return t.mock.method(bridge, 'marketingScan', opts => scan({ ...opts, env, ...pin }));
}

function legacyRow(file) {
  const st = fs.statSync(file);
  return { 바이트: st.size, 수정: new Date(st.mtimeMs).toISOString(), 결과: { 걸림: [{ 항목: '굳음' }] } };
}

function linkDirectory(target, link) {
  fs.symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
}

test('both는 네이티브를 끄거나 설치하지 않은 경우 CJS와 ESM에서 null을 돌려준다', async () => {
  const esm = await import('../tools/lib/cortex-native-bridge.mjs');
  assert.equal(esm.marketingScan, bridge.marketingScan);
  for (const api of [bridge, esm]) {
    for (const mode of ['off', 'auto', 'require']) {
      assert.equal(api.marketingScan({ root: dir, mode: 'both', pinsPath: path.join(dir, 'missing.json'),
        env: { SYNK_CORTEX_NATIVE: mode } }), null);
    }
  }
});

describe('Rust marketing-scan', () => {
  before(() => {
    pin = testPin(dir);
    assert.ok(bridge.verifyForCommand(pin.pinsPath, dir, 'marketing-scan').available);
  });

  test('both는 CJS와 ESM에서 각 모드의 행과 순서, JSON을 보존한다', async () => {
    const esm = await import('../tools/lib/cortex-native-bridge.mjs');
    const root = fixture();
    const opts = { ...pin, env, root };
    const postPerfFolders = bridge.marketingScan({ ...opts, mode: 'post-perf-index' }).folders;
    const defectLedgerFolders = bridge.marketingScan({ ...opts, mode: 'defect-ledger' }).folders;
    const expected = { schemaVersion: 1, mode: 'both', root, postPerfFolders, defectLedgerFolders };
    for (const api of [bridge, esm]) {
      const pair = api.marketingScan({ ...opts, mode: 'both' });
      assert.equal(pair.engine, 'rust');
      assert.deepEqual(pair, expected);
      assert.equal(JSON.stringify(pair.postPerfFolders), JSON.stringify(postPerfFolders));
      assert.equal(JSON.stringify(pair.defectLedgerFolders), JSON.stringify(defectLedgerFolders));
      assert.equal(api.marketingScan({ ...opts, mode: 'both', env: { SYNK_CORTEX_NATIVE: 'off' } }), null);
    }
  });

  test('both를 모르는 구형 바이너리와 불완전한 응답은 두 목록을 함께 포기한다', t => {
    const root = fixture();
    const key = require.resolve('../tools/lib/cortex-native-bridge.cjs');
    const previous = require.cache[key];
    const pair = { schemaVersion: 1, mode: 'both', root, postPerfFolders: [], defectLedgerFolders: [] };
    let result = null;
    const spawn = t.mock.method(require('node:child_process'), 'spawnSync', (_file, args, options) => {
      if (args[0] === '--optional-commands') return { status: 0, stdout: 'marketing-scan\n' };
      const { requestId } = JSON.parse(options.input);
      const exitCode = result ? 0 : 2;
      const meta = { engine: 'rust', protocolVersion: 1, elapsedMs: 1 };
      return { status: exitCode, stdout: Buffer.from(JSON.stringify({ requestId, ok: !exitCode, exitCode, meta,
        result, error: result ? null : 'CORTEX_NATIVE_REQUEST_INVALID' })) };
    });
    try {
      delete require.cache[key];
      const older = require(key);
      const run = () => older.marketingScan({ ...pin, env, root, mode: 'both' });
      for (result of [null, { folders: [] }, { ...pair, postPerfFolders: null },
        { ...pair, defectLedgerFolders: [{ rel: '../escape' }] }]) {
        assert.equal(run(), null);
      }
      result = pair;
      assert.deepEqual(run(), pair);
      assert.equal(spawn.mock.callCount(), 6);
    } finally {
      require.cache[key] = previous;
      spawn.mock.restore();
    }
  });

  test('재시도 없이 읽은 독립 숫자는 V8의 반올림과 일치한다', () => {
    const root = fs.mkdtempSync(path.join(dir, 'numbers-'));
    const raw = ['0.1', '0.10000000000000005', '1.7976931348623157e+308', '2.2250738585072014e-308',
      '0.12345678901234568', '9007199254740993', '5e-324'];
    raw.forEach((value, i) => {
      const pub = path.join(root, String(i), '게시');
      fs.mkdirSync(pub, { recursive: true });
      fs.writeFileSync(path.join(pub, '준비.json'), value);
    });
    for (const mode of ['post-perf-index', 'defect-ledger']) {
      const frame = bridge.runNativeCommandSync({ ...pin, env, cmd: 'marketing-scan',
        workspaceRoot: root, payload: { root, mode } });
      assert.equal(frame.ok, true);
      assert.equal(frame.result.folders.length, raw.length);
      for (const row of frame.result.folders) {
        assert.deepEqual(row.retry, {});
        assert.equal(row.prep, JSON.parse(raw[row.rel]));
      }
    }
  });

  test('최종본검사에서 이모지 쌍과 문자 그대로의 역슬래시를 보존하고 단독 서러게이트를 복원한다', t => {
    off(t);
    const root = fixture();
    const pub = path.join(root, '옛편', '게시');
    const emoji = path.join(pub, '😀.mp4');
    fs.writeFileSync(emoji, 'pair');
    const raw = JSON.stringify({
      '게시/😀.mp4': { ...legacyRow(emoji), 메모: '😀\\uD83D\ud83d' },
      '옛\\uD83D\\movie.mp4': { ...legacyRow(path.join(pub, 'movie.mp4')), 메모: '\udc00' },
      '옛\ud83d/movie.mp4': legacyRow(path.join(pub, 'movie.mp4')),
    }).replaceAll('😀', '\\uD83D\\ude00');
    fs.writeFileSync(path.join(pub, '최종본검사.json'), raw);
    const expected = ledger.모으기(root, rules);
    assert.equal(expected.find(r => r.편 === '옛편').옛띄움.length, 3);
    const scan = useBinary(t);
    assert.deepEqual(ledger.모으기(root, rules), expected);
    const rows = scan.mock.calls[0].result.folders;
    assert.deepEqual(rows.find(r => r.rel === '옛편').legacy, JSON.parse(raw));
    assert.deepEqual(bridge.marketingScan({ root, mode: 'both' }).defectLedgerFolders, rows);
  });

  test('게시 안의 비 UTF-8 파일명은 대상 확장자에서만 JS로 넘긴다', t => {
    const root = fixture();
    const options = { ...pin, env, root, mode: 'post-perf-index' };
    const pub = path.join(root, '옛편', '게시');
    // Node replaces an isolated surrogate on the way to Win32. Use UTF-16
    // directly for both creation and cleanup of these three test files.
    const wide = (extensions, remove = false) => execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command', `
        $ErrorActionPreference = 'Stop'
        foreach ($ext in $env:EXTENSIONS.Split(',')) {
          $file = [IO.Path]::Combine($env:PUBLISH, ([string][char]0xd800 + $ext))
          if ($env:CLEANUP -eq '1') { [IO.File]::Delete($file) }
          else { [IO.File]::WriteAllText($file, '') }
        }`,
    ], { windowsHide: true, env: { ...env, PUBLISH: pub, EXTENSIONS: extensions.join(','), CLEANUP: remove ? '1' : '0' } });
    const put = (...extensions) => {
      if (process.platform === 'win32') return wide(extensions);
      for (const ext of extensions) {
        fs.writeFileSync(Buffer.concat([Buffer.from(pub + '/'), Buffer.from([0xff]), Buffer.from(ext)]), '');
      }
    };
    if (process.platform === 'win32') t.after(() => wide(['.mp4', '.png', '.JsOn'], true));
    put('.mp4', '.png');
    assert.equal(bridge.marketingScan(options).engine, 'rust');
    assert.equal(bridge.marketingScan({ ...options, mode: 'both' }).engine, 'rust');
    put('.JsOn');
    assert.throws(() => bridge.marketingScan(options), { code: 'CORTEX_MARKETING_UNSAFE_PATH' });
    assert.equal(bridge.marketingScan({ ...options, env: { ...env, SYNK_CORTEX_NATIVE: 'auto' } }), null);
    assert.equal(bridge.marketingScan({ ...options, mode: 'both' }), null);
  });

  test('깊은 폴더 링크를 따라 편을 찾거나 최종본과 대조하지 않는다', () => {
    const root = fixture();
    const outside = path.join(fixture(), '옛편');
    linkDirectory(outside, path.join(root, '묶음', 'A', '밖'));
    linkDirectory(outside, path.join(root, '옛편', 'first', '밖'));
    const file = path.join(outside, '게시', 'outside.mp4');
    fs.writeFileSync(file, 'outside');
    fs.writeFileSync(path.join(root, '옛편', '게시', '최종본검사.json'),
      JSON.stringify({ 'first/밖/게시/outside.mp4': legacyRow(file) }));
    const { folders } = bridge.marketingScan({ ...pin, env, root, mode: 'defect-ledger' });
    assert.ok(!folders.some(r => r.rel === path.join('묶음', 'A', '밖')));
    assert.deepEqual(folders.find(r => r.rel === '옛편').legacy, {});
  });

  test('게시 폴더 자체가 링크면 게시 자료를 수집하지 않는다', () => {
    const root = fixture();
    linkDirectory(path.join(fixture(), '😀', '게시'), path.join(root, '빈편', '게시'));
    const opts = { ...pin, env, root };
    const post = bridge.marketingScan({ ...opts, mode: 'post-perf-index' }).folders.find(r => r.rel === '빈편');
    assert.equal(post.prep, null);
    assert.equal(post.result, null);
    assert.deepEqual(post.urls, []);
    assert.ok(!bridge.marketingScan({ ...opts, mode: 'defect-ledger' }).folders.some(r => r.rel === '빈편'));
  });

  test('게시 안의 파일 링크는 개별 스캔과 합친 스캔에서 모두 읽지 않는다', t => {
    const root = fixture();
    const pub = path.join(root, '옛편', '게시');
    const outside = path.join(fixture(), '😀', '게시');
    const link = path.join(pub, '준비.json');
    try {
      fs.symlinkSync(path.join(outside, '준비.json'), link, 'file');
    } catch (e) {
      if (process.platform !== 'win32' || e.code !== 'EPERM') throw e;
      t.diagnostic('파일 링크 권한이 없어 같은 이름의 디렉터리 정션으로 검증합니다.');
      linkDirectory(outside, link);
    }
    const pair = bridge.marketingScan({ ...pin, env, root, mode: 'both' });
    for (const [mode, combined] of [['defect-ledger', pair.defectLedgerFolders], ['post-perf-index', pair.postPerfFolders]]) {
      const { folders } = bridge.marketingScan({ ...pin, env, root, mode });
      assert.deepEqual(combined, folders);
      const row = folders.find(r => r.rel === '옛편');
      assert.equal(row.prep, null);
      if (row.urls) assert.deepEqual(row.urls, []);
    }
  });

  test('최종본검사 키의 ../ 바깥 파일은 크기와 수정 시각이 맞아도 제외한다', () => {
    const root = fixture();
    const file = path.join(root, 'outside.mp4');
    fs.writeFileSync(file, 'outside');
    const row = legacyRow(file);
    fs.writeFileSync(path.join(root, '옛편', '게시', '최종본검사.json'),
      JSON.stringify({ '../outside.mp4': row, '옛편\\..\\outside.mp4': row }));
    const { folders } = bridge.marketingScan({ ...pin, env, root, mode: 'defect-ledger' });
    assert.deepEqual(folders.find(r => r.rel === '옛편').legacy, {});
  });

  for (const real of [false, true]) {
    test((real ? '실제 마케팅' : '합성 자료') + '의 색인, 연결, 흠장부 JSON과 순서가 같고 JS가 편 파일을 다시 열지 않는다', t => {
      off(t);
      const root = real ? marketing : fixture();
      const run = () => [indexSnapshot(root), ledger.모으기(root, rules), ledger.모으기(root, rules, { 부터: '2026-01-01' })];
      const expected = run();
      assert.ok(expected[0].folders.length && expected[1].length);
      const scan = useBinary(t);
      const read = fs.readFileSync;
      const reads = [];
      t.mock.method(fs, 'readFileSync', (file, ...args) => {
        if (typeof file === 'string' && file.startsWith(root + path.sep)) reads.push(file);
        return read(file, ...args);
      });
      const actual = run();
      assert.deepEqual(reads, []);
      assert.deepEqual(scan.mock.calls.map(c => c.result?.engine), ['rust', 'rust', 'rust']);
      if (real) {
        const pair = bridge.marketingScan({ root, mode: 'both' });
        assert.equal(JSON.stringify(pair.postPerfFolders), JSON.stringify(scan.mock.calls[0].result.folders));
        assert.equal(JSON.stringify(pair.defectLedgerFolders), JSON.stringify(scan.mock.calls[1].result.folders));
      }
      for (const [i, data] of actual.entries()) {
        큰견줌(data, expected[i]);
        assert.equal(JSON.stringify(data), JSON.stringify(expected[i]));
      }
    });
  }

  test('시스템 건강은 같은 기준일에 완성도와 속도, 개선 후보를 그대로 계산한다', { timeout: 600_000 }, t => {
    off(t);
    const snapshot = () => {
      const { 완성도, 속도, 후보 } = 재기({ 저장소: repo, 공용: repo, 운영: repo, 보관함: dir,
        기준날: '2026-12-19', 윈도예약조회: () => null });
      return { 완성도, 속도, 후보 };
    };
    const expected = snapshot();
    const scan = useBinary(t);
    const { repoInventory, staleScan, reviewBundles } = bridge;
    t.mock.method(bridge, 'repoInventory', (root, opts) => repoInventory(root, { ...opts, env, ...pin }));
    t.mock.method(bridge, 'staleScan', (payload, opts) => staleScan(payload, { ...opts, env, ...pin }));
    t.mock.method(bridge, 'reviewBundles', opts => reviewBundles({ ...opts, env, ...pin }));
    const actual = snapshot();
    assert.equal(actual.완성도.상태, '측정됨');
    assert.deepEqual(scan.mock.calls.map(c => [c.arguments[0].mode, c.result?.engine]), [['both', 'rust']]);
    assert.equal(JSON.stringify(actual), JSON.stringify(expected));
  });

  test('잘못된 mode, 루트 링크와 크기 초과는 거부하고 하위 링크 너머를 읽지 않는다', t => {
    const root = fixture();
    const opts = { ...pin, env, root, mode: 'post-perf-index' };
    const bad = bridge.runNativeCommandSync({ ...pin, env, cmd: 'marketing-scan', workspaceRoot: root,
      payload: { root, mode: 'bad' } });
    assert.equal(bad.error, 'CORTEX_NATIVE_REQUEST_INVALID');
    const outside = fixture();
    const link = path.join(root, 'link');
    fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(() => bridge.marketingScan({ ...opts, root: link }), { code: 'CORTEX_MARKETING_UNSAFE_PATH' });
    const both = root => bridge.runNativeCommandSync({ ...pin, env, cmd: 'marketing-scan',
      workspaceRoot: root, payload: { root, mode: 'both' } });
    assert.equal(both(link).error, 'CORTEX_MARKETING_UNSAFE_PATH');
    for (const mode of ['post-perf-index', 'defect-ledger']) {
      assert.ok(bridge.marketingScan({ ...opts, mode }).folders.every(r => !r.rel.startsWith('link')));
    }
    const huge = path.join(root, '빈편', '기획.md');
    fs.truncateSync(huge, (64 << 20) + 1);
    assert.throws(() => bridge.marketingScan(opts), { code: 'CORTEX_MARKETING_FILE_TOO_LARGE' });
    assert.equal(both(root).error, 'CORTEX_MARKETING_FILE_TOO_LARGE');
  });
});

test('스캔 결과만으로 게시 주소와 흠을 계산하고 파일을 다시 열지 않는다', t => {
  const root = path.join(dir, 'memory');
  const rel = '가상편';
  const prep = { 브랜드: 'SHIFT', 판: [{ 계정: 'x', 훅: 'A' }] };
  const result = { 판: [{ 주소: 'https://instagram.com/p/example', 계정: 'x' }] };
  const scan = t.mock.method(bridge, 'marketingScan', opts => {
    assert.equal(opts.root, root);
    return { folders: [opts.mode === 'post-perf-index'
      ? { rel, prep, result, firstLine: '역할 전환 훅: A 첫째', hasPlan: true, urls: [['https://facebook.com/reel/12345678', 2]] }
      : { rel, prep, finals: null, single: { 결과: '통과', 시각: '2026-01-01' }, checks: [], hasCuts: true,
        legacy: { 'movie.mp4': { 수정: '2025-12-01', 결과: { 걸림: [{ 항목: '굳음' }] } } },
        blind: null, alternate: null }] };
  });
  const spies = ['readFileSync', 'readdirSync', 'statSync', 'accessSync'].map(key =>
    t.mock.method(fs, key, () => assert.fail(key)));
  const index = buildIndex(root);
  const episodes = ledger.모으기(root, rules);
  const [posts, defects] = scan.mock.calls.map(c => c.result.folders);
  assert.deepEqual(buildIndex(root, new Map(), { preScanned: posts }).folders, index.folders);
  assert.deepEqual(ledger.모으기(root, rules, { preScanned: defects }), episodes);
  assert.deepEqual(ledger.모으기(root, rules, { preScanned: defects, 부터: '2026-01-02' }), []);
  assert.equal(buildIndex(root, new Map(), { preScanned: [] }).folders.size, 0);
  assert.deepEqual(ledger.모으기(root, rules, { preScanned: [] }), []);
  for (const spy of spies) {
    spy.mock.restore();
    assert.equal(spy.mock.callCount(), 0);
  }
  assert.deepEqual(scan.mock.calls.map(c => c.arguments[0].mode), ['post-perf-index', 'defect-ledger']);
  assert.equal(index.resolve('instagram:example').account, 'x');
  assert.equal(index.resolve('facebook:12345678').info.role, '전환');
  assert.equal(index.folders.get(rel).plateHooks.get('x'), 'A');
  assert.equal(episodes[0].사건[0].옛기록, true);
  assert.equal(episodes[0].길, '컷표영상');
  assert.equal(episodes[0].옛띄움.length, 1);
});
