'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, before, describe, test } = require('node:test');
const bridge = require('../tools/lib/cortex-native-bridge.cjs');
const { buildIndex } = require('../tools/lib/게시성과편.js');
const { postIdOf } = require('../tools/lib/게시성과판정.js');
const { resultRows } = require('../tools/lib/게시성과연결.js');
const ledger = require('../tools/흠장부.js');
const { 재기 } = require('../tools/시스템건강.js');

const repo = path.resolve(__dirname, '..');
const marketing = path.join(repo, 'docs', '마케팅');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketing-scan-'));
const pin = { pinsPath: path.join(dir, 'test-manifest.json'), binDir: dir };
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

describe('Rust marketing-scan', () => {
  before(() => {
    let exe = process.env.SYNK_CORTEX_TEST_EXE;
    if (!exe) {
      const log = execFileSync('cargo', ['build', '--locked', '--release', '-p', 'cortex-cli', '--message-format=json'], {
        cwd: path.join(repo, 'tools'), encoding: 'utf8', windowsHide: true, maxBuffer: 16 << 20,
      });
      exe = log.trim().split('\n').map(line => JSON.parse(line))
        .find(x => x.target?.name === 'synk-cortex' && x.executable).executable;
    }
    const bytes = fs.readFileSync(exe);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    fs.copyFileSync(exe, path.join(dir, bridge.hashedBinaryName(sha256)));
    fs.writeFileSync(pin.pinsPath, JSON.stringify({
      schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
      binaries: { [bridge.platformKey()]: { sha256, size: bytes.length } },
    }));
    assert.ok(bridge.verifyForCommand(pin.pinsPath, dir, 'marketing-scan').available);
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
      for (const [i, data] of actual.entries()) {
        assert.deepStrictEqual(data, expected[i]);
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
    const { repoInventory, staleScan } = bridge;
    t.mock.method(bridge, 'repoInventory', (root, opts) => repoInventory(root, { ...opts, env, ...pin }));
    t.mock.method(bridge, 'staleScan', (payload, opts) => staleScan(payload, { ...opts, env, ...pin }));
    const actual = snapshot();
    assert.equal(actual.완성도.상태, '측정됨');
    assert.deepEqual(scan.mock.calls.map(c => c.result?.engine), ['rust', 'rust']);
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
    for (const mode of ['post-perf-index', 'defect-ledger']) {
      assert.ok(bridge.marketingScan({ ...opts, mode }).folders.every(r => !r.rel.startsWith('link')));
    }
    const huge = path.join(root, '빈편', '기획.md');
    fs.truncateSync(huge, (64 << 20) + 1);
    assert.throws(() => bridge.marketingScan(opts), { code: 'CORTEX_MARKETING_FILE_TOO_LARGE' });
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
