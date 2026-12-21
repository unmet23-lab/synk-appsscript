// CORTEX 8단계 Track 8-2 — doc-graph 전수 스캔의 Rust `doc-graph-scan`이 JS 경로와 결과 전체가 같은지 맞댄다.
// JS 경로(SYNK_CORTEX_NATIVE=off)가 판정 규칙의 정본이고, Rust는 같은 입력에서 같은 값을 내야 한다.
// 릴리스 핀을 바꾸지 않고, 이 작업본에서 빌드한 실행 파일을 임시 핀으로 봉인해 실제 검증·IPC 경로를 그대로 쓴다.
import assert from 'node:assert/strict';
import { 큰견줌 } from './lib/큰견줌.cjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const bridge = require('../tools/lib/cortex-native-bridge.cjs');
const { build, findMapGaps } = require('../tools/doc-graph.js');

const repo = fileURLToPath(new URL('../', import.meta.url));
const name = process.platform === 'win32' ? 'synk-cortex.exe' : 'synk-cortex';
const binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cortex-doc-graph-'));
const pinsPath = path.join(binDir, 'test-manifest.json');
const isolated = { ...process.env };
for (const key of Object.keys(isolated)) if (/^GIT_/i.test(key)) delete isolated[key];
const mode = (value) => ({ ...isolated, SYNK_CORTEX_NATIVE: value });

after(() => fs.rmSync(binDir, { recursive: true, force: true }));

function executable() {
  if (process.env.SYNK_CORTEX_TEST_EXE) return process.env.SYNK_CORTEX_TEST_EXE;
  const dir = process.env.SYNK_CORTEX_NATIVE_BIN_DIR || process.env.SYNK_CORTEX_BIN_DIR;
  if (dir) {
    const plain = path.join(dir, name);
    if (fs.existsSync(plain)) return plain;
    const installed = bridge.verifyForCommand(undefined, dir, 'doc-graph-scan');
    if (installed.available) return installed.binPath;
  }
  const out = execFileSync('cargo', ['build', '--locked', '--release', '--manifest-path', 'tools/Cargo.toml',
    '-p', 'cortex-cli', '--message-format=json'], { cwd: repo, encoding: 'utf8', windowsHide: true, maxBuffer: 16 << 20 });
  return out.trim().split('\n').map((line) => JSON.parse(line))
    .find((x) => x.target?.name === 'synk-cortex' && x.executable).executable;
}

// build() 결과를 비교 가능한 평범한 값으로 — JS 경로만 갖는 본문(text)은 뺀다.
function plain(g) {
  return {
    ...g,
    docs: [...g.docs.values()].map(({ text, ...d }) => d),
    derivedOf: [...g.derivedOf],
    canons: g.canons.map(({ text, ...d }) => d),
  };
}

function assertSame(native, js) {
  const a = plain(js);
  const b = plain(native);
  // 키 순서까지 같아야 --json 출력이 엔진에 따라 달라지지 않는다.
  assert.deepEqual(Object.keys(b), Object.keys(a));
  for (const key of Object.keys(a)) 큰견줌(b[key], a[key], key);
  assert.equal(JSON.stringify(b), JSON.stringify(a));
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-graph-fixture-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { env: isolated, windowsHide: true, stdio: 'pipe' });
  git('init', '-q', '--template=');
  const write = (file, data) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), data);
  };
  return { root, git, write };
}

const F3 = '```';

function edgeCases(t) {
  const f = fixture(t);
  const other = fixture(t);
  other.write('secret.md', '<!-- 정본: v9 -->\n<!-- 파생: docs/철학.md@v1 -->');

  // 지도와 명시 상세 색인. 코드·주석 속 가짜 색인 링크는 따로 둔다.
  f.write('docs/문서_지도.md', [
    '# 지도', '| **파생.md** | `철학.md` |', '[상세 문서 색인](자료안내/상세_색인.md)',
    '<!-- [상세 문서 색인](자료안내/다른.md) -->', '`[상세 문서 색인](자료안내/상세_색인.md)`',
  ].join('\n'));
  f.write('docs/자료안내/상세_색인.md', '[링크](../링크.md)\n급여 정본 · 미상_정본.md · 보류만료_정본.md · 😀.md');
  // 정본 — 경로 규칙, 판 없는 자기 선언과 보류, 만료된 보류, 판 미상, 꼬리 판, 머리 아무 vN.
  f.write('docs/정본/급여 정본.txt', '급여 인센티브 정본\r\n\r\nv1.3 · 2026-08-26\r\n');
  f.write('docs/정본/README.md', '# 안내 v2\n');
  f.write('docs/철학.md', '<!-- 정본 -->\n<!-- 전파보류: V1.4 -->\n# 철학\n> **v1.4 · 2026-08-16**\n');
  f.write('docs/보류만료_정본.md', '<!-- 정본: v2.1 -->\n<!-- 전파보류: v2.0 -->\n# 판\n');
  f.write('docs/미상_정본.md', '# 판 표기가 없다\n본문\n');
  f.write('docs/꼬리판_정본.md', ['# 조직 정본 v1', ...Array(20).fill('본문'), '', 'v3.2 · 2026-09-01', '*v1.5 가 한 일*'].join('\n'));
  f.write('docs/제목판_정본.md', '# 반편성 정본 v2a 한v7.1 참고\n');
  // 코드 안 가짜 선언은 정본이 아니다(펜스·닫히지 않은 틸드·인용 펜스·들여쓰기·인라인).
  f.write('docs/가짜.md', [`${F3}`, '<!-- 정본: v9 -->', `${F3}`, '    <!-- 정본 -->', '`<!-- 정본: v8 -->`',
    '> ~~~~', '> <!-- 파생: docs/없는1.md -->', '', '<!-- 파생: docs/철학.md@v1.4 -->', '~~~', '<!-- 파생: docs/없는2.md -->'].join('\n'));
  // 파생 — 쉼표·가운뎃점 구분, 버전 대소문자, 산문 섞임, 줄바꿈 산문, 범위 밖, 디스크에만 있는 파일.
  f.write('docs/파생.md', [
    '# 파생', '<!-- 파생: docs/정본/급여 정본.txt@v1.1 · docs/철학.md@V1.2, docs/보류만료_정본.md@v2.0 -->',
    '<!-- 파생: docs/미상_정본.md@v1, docs/없는.md, 이건 산문 설명 -->',
    '<!-- 파생: docs/철학.md\n줄바꿈 산문 -->', '<!-- 파생: ../밖.md@v1, C:/절대.md, docs\\꼬리판_정본.md@v3.2 -->',
    '<!-- 파생: tools/real.js, docs/제목판_정본.md@v2, docs/정본/README.md@v2 , ,  -->',
    // path.join이 끝 `/.`과 겹친 `/`를 접는다 — 일반 파일 뒤에 붙어도 있는 파생이다(GA8).
    '<!-- 파생: tools/real.js/., tools//real.js -->',
    '본문은 급여 정본과 철학, 꼬리판_정본, 제목판_정본, README 을 이름으로 부른다.',
  ].join('\n'));
  f.write('tools/real.js', '// 문서가 아니라 디스크에만 있다\n');
  // 링크 — 인라인·꺾쇠·인코딩·깨진 인코딩·상위 이탈·외부·앵커·이미지·이스케이프·참조 정의·CRLF·CR만.
  f.write('docs/링크.md', [
    '[현재](철학.md#절) [각도](<정본/급여 정본.txt> "제목") [인코딩](%EB%AF%B8%EC%83%81_정본.md?x=1)',
    '[깨짐](%E2x.md) [상위](../../밖.md) [밖](https://example.com/a.md) [앵커](#a) ![그림](그림.png) \\[예](예.md)',
    '<!-- [주석](주석.md) -->', '`[코드](코드.md)`', '[참조][철학] [꼬리판][] [보류만료] ![이미지][철학]',
    '[철학]: 철학.md', '`가`[d]: 꼬리판_정본.md', '[꼬리판]:\r\n  <꼬리판_정본.md>', 'x\r[보류만료]: 보류만료_정본.md',
    '[d] [없는 정의] 😀 [슬래시](a\\b.md) [점](./././파생.md)',
  ].join('\r\n'));
  // HTML — 큰 data:base64는 줄 위치를 유지한 채 검색에서 빠지고, 12줄 밖 선언은 정본이 아니다.
  f.write('docs/standalone.html', '<!doctype html>\n<!-- 파생: docs/철학.md@v1.4 -->\n<img src="data:image/png;base64,' +
    Array(14).fill('AAAA').join('\r\n') + '">\n<!-- 정본: v9 -->\n<p>급여 정본</p>\n');
  f.write('docs/대문자.HTML', '<!-- 정본: v1.0 --><img src="data:image/svg+xml;base64,PHN2Zz4=">\n');
  f.write('docs/대문자.MD', '[대](파생.md)\n철학');
  // 루트 .js — 정본 이름이 든 코드와 파생을 선언한 코드.
  f.write('급여정본.js', '// v4.0 판\n');
  f.write('급여계산.js', "'use strict';\n// <!-- 파생: docs/정본/급여 정본.txt@v1.3, 급여정본.js@v4 -->\n급여정본 호출\n");
  f.write('tools/무시.md', '<!-- 파생: docs/없는.md -->');
  // 정렬은 UTF-16 순서 — 😀(서로게이트)가 ｱ(U+FF71)보다 앞선다.
  f.write('docs/😀.md', '이모지 문서');
  f.write('docs/ｱ.md', '반각 문서');
  f.write('docs/깨진.md', Buffer.from([0x23, 0x20, 0xff, 0xfe, 0xed, 0xa0, 0x80, 0x0a, 0xc3, 0x28, 0x20, 0xe2, 0x82]));
  f.write('docs/_archive/옛.md', '<!-- 파생: docs/없는.md -->');
  f.write('docs/삭제.md', '# 지워질 문서');
  f.write('docs/linked/x.md', '# 링크 뒤');
  f.git('add', '--', '.');
  // 작업 중 미추적 문서와 삭제된 추적 문서.
  f.write('docs/작업중.md', '철학 이름만 언급');
  fs.unlinkSync(path.join(f.root, 'docs/삭제.md'));
  // 디렉터리 링크로 저장소 밖을 읽지 않는다.
  fs.rmSync(path.join(f.root, 'docs/linked'), { recursive: true });
  fs.symlinkSync(other.root, path.join(f.root, 'docs/linked'), process.platform === 'win32' ? 'junction' : 'dir');
  let fileLink = false;
  try {
    fs.symlinkSync(path.join(other.root, 'secret.md'), path.join(f.root, 'docs/파일링크.md'), 'file');
    f.git('add', '--', 'docs/파일링크.md');
    fileLink = true;
  } catch { /* Windows에서 개발자 모드가 아니면 파일 심볼릭 링크를 만들 수 없다. */ }
  return { ...f, fileLink };
}

test('JS 경로는 픽스처의 갈래를 모두 밟는다(맞대기가 빈 결과끼리의 일치가 아니다)', (t) => {
  const f = edgeCases(t);
  const g = build({ root: f.root, env: mode('off') });
  const kinds = new Set(g.broken.map((b) => b.kind));
  assert.ok(kinds.has('없는파일') && kinds.has('산문'));
  assert.ok(g.broken.some((b) => b.target === '../밖.md'));
  assert.ok(g.stale.some((s) => s.target === 'docs/보류만료_정본.md'));
  assert.deepEqual(g.staleHeld.map((s) => [s.target, s.hold]), [['docs/철학.md', 'v1.4']]);
  assert.ok(g.unversioned.some((u) => u.target === 'tools/real.js' && u.now === null));
  for (const target of ['tools/real.js/.', 'tools//real.js']) {
    assert.ok(g.unversioned.some((u) => u.target === target && u.now === null), target);
    assert.ok(!g.broken.some((b) => b.target === target), target);
  }
  assert.ok(g.canonUnknown.some((c) => c.target === 'docs/미상_정본.md'));
  assert.equal(g.docs.get('docs/꼬리판_정본.md').version, 'v3.2');
  assert.equal(g.docs.get('docs/제목판_정본.md').version, 'v7.1');
  assert.equal(g.docs.get('docs/가짜.md').canon, false);
  assert.equal(g.docs.get('docs/standalone.html').canon, false);
  assert.equal(g.docs.get('docs/대문자.HTML').canon, true);
  assert.ok(g.references.some((r) => r.from === 'docs/링크.md' && r.target === 'docs/꼬리판_정본.md' && r.line === 11));
  assert.ok(g.candidates.length > 3);
  assert.ok(g.scanErrors.some((e) => e.file === 'docs/삭제.md'));
  assert.ok(g.scanErrors.some((e) => e.file === 'docs/linked/x.md'));
  if (f.fileLink) assert.ok(g.scanErrors.some((e) => e.file === 'docs/파일링크.md'));
  assert.deepEqual(g.workingMapGaps, ['docs/작업중.md']);
  assert.ok(g.mapGaps.missing.indexOf('docs/ｱ.md') > -1 && !g.mapGaps.missing.includes('docs/😀.md'));
  // 상세 색인에만 이름이 있는 문서 — 지도에서 색인을 따라가야 빠진다.
  assert.ok(!findMapGaps(g.docs).missing.includes('docs/미상_정본.md'));
});

test('off이거나 auto에서 바이너리를 못 쓰면 JS 경로, require에서는 조용히 내려가지 않는다', (t) => {
  const f = fixture(t);
  f.write('docs/a.md', '# 문서');
  const missing = { pinsPath: path.join(binDir, 'missing.json'), binDir };
  const js = build({ root: f.root, env: mode('off') });
  assertSame(build({ root: f.root, env: mode('auto'), ...missing }), js);
  assert.throws(() => build({ root: f.root, env: mode('require'), ...missing }), /CORTEX_NATIVE_REQUIRED_UNAVAILABLE/);
  assert.equal(bridge.docGraphScan({ root: f.root, files: [{ rel: 'docs/a.md', tracked: false }], env: mode('off') }), null);
});

test('Git 목록을 못 읽으면 네이티브를 부르지 않고 같은 오류를 낸다', () => {
  const root = path.join(os.tmpdir(), 'doc-graph-없는폴더-' + process.pid);
  const g = build({ root, env: mode('require'), pinsPath: path.join(binDir, 'missing.json'), binDir });
  assert.deepEqual(g.scanErrors, [{ kind: 'git-inventory-unavailable' }]);
  assert.equal(g.docs.size, 0);
});

describe('Rust doc-graph-scan', () => {
  const pin = { pinsPath, binDir };
  before(() => {
    const binary = executable();
    const commands = execFileSync(binary, ['--commands'], { encoding: 'utf8', windowsHide: true }).trim().split(/\s+/);
    assert.ok(commands.includes('doc-graph-scan'));
    const data = fs.readFileSync(binary);
    const sha256 = createHash('sha256').update(data).digest('hex');
    fs.copyFileSync(binary, path.join(binDir, bridge.hashedBinaryName(sha256)));
    fs.writeFileSync(pinsPath, JSON.stringify({
      schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
      binaries: { [bridge.platformKey()]: { sha256, size: data.length } },
    }));
    assert.ok(bridge.verifyForCommand(pinsPath, binDir, 'doc-graph-scan').available);
  });

  test('엣지 케이스 픽스처에서 JS 결과와 통째로 같다', (t) => {
    const f = edgeCases(t);
    const js = build({ root: f.root, env: mode('off') });
    const native = build({ root: f.root, env: mode('require'), ...pin });
    assert.equal(native.references.length, js.references.length);
    assertSame(native, js);
    assert.equal(native.docs.get('docs/파생.md').full, path.join(f.root, 'docs/파생.md'));
    // GA8 — 끝 `/.`과 겹친 `/`도 JS와 같이 있는 파생으로 본다.
    for (const target of ['tools/real.js/.', 'tools//real.js']) {
      assert.ok(native.unversioned.some((u) => u.target === target && u.now === null), target);
    }
  });

  test('네이티브 build()의 docs로도 findMapGaps가 JS와 같다(지도 + 상세 색인)', (t) => {
    const f = edgeCases(t);
    const js = build({ root: f.root, env: mode('off') });
    const native = build({ root: f.root, env: mode('require'), ...pin });
    assert.equal(typeof native.docs.get('docs/문서_지도.md').text, 'string');
    assert.equal(typeof native.docs.get('docs/자료안내/상세_색인.md').text, 'string');
    assert.equal(native.docs.get('docs/파생.md').text, undefined);
    const got = findMapGaps(native.docs);
    assert.deepStrictEqual(got, findMapGaps(js.docs));
    assert.equal(got.noMap, false);
    assert.ok(!got.missing.includes('docs/미상_정본.md') && got.missing.includes('docs/ｱ.md'));
    const tracked = (g) => new Map([...g.docs].filter(([, d]) => d.tracked));
    assert.deepStrictEqual(findMapGaps(tracked(native)), findMapGaps(tracked(js)));
    assert.deepStrictEqual(findMapGaps(tracked(native)), native.mapGaps);
  });

  test('역슬래시가 섞인 경로도 디렉터리 링크 너머를 읽지 않는다(GA7)', (t) => {
    const f = edgeCases(t);
    const rels = ['docs/linked\\secret.md', 'docs\\linked\\secret.md', 'docs/linked/secret.md', 'docs/./linked\\secret.md'];
    const out = bridge.docGraphScan({ root: f.root, env: mode('require'), ...pin,
      files: rels.map((rel) => ({ rel, tracked: true })) });
    assert.deepEqual(out.docs, []);
    assert.deepEqual(out.scanErrors, rels.map((file) => ({ file, kind: 'read-unavailable' })));
    assert.deepEqual(out.broken, []);
  });

  test('기존 지식 관리 시험의 작은 그래프도 같다', (t) => {
    const f = fixture(t);
    f.write('docs/문서_지도.md', '# 지도\n[기준](기준_정본.md)\n[보고](보고.md)');
    f.write('docs/기준_정본.md', '<!-- 정본: v2 -->');
    f.write('docs/보고.md', '[기준을 찾아보기](기준_정본.md)');
    f.git('add', '--', 'docs');
    f.write('docs/작업.md', '기준_정본 이름 언급');
    f.write('docs/파생.html', '<!-- 파생: docs/기준_정본.md@v1 -->');
    assertSame(build({ root: f.root, env: mode('require'), ...pin }), build({ root: f.root, env: mode('off') }));
  });

  test('빈 목록과 잘못된 입력', (t) => {
    const f = fixture(t);
    const empty = bridge.docGraphScan({ root: f.root, files: [], env: mode('require'), ...pin });
    assert.deepEqual(empty.docs, []);
    assert.deepEqual(empty.mapGaps, { noMap: true, missing: [] });
    const bad = bridge.docGraphScan({ root: f.root, env: mode('require'), ...pin, files: [
      { rel: '../밖.md', tracked: true }, { rel: '', tracked: true }, { rel: 'docs/a\u0001.md', tracked: true },
      { rel: path.join(f.root, 'x.md'), tracked: true },
    ] });
    assert.equal(bad.docs.length, 0);
    assert.equal(bad.scanErrors.length, 4);
    assert.throws(() => bridge.docGraphScan({ root: 'relative', files: [], env: mode('require'), ...pin }), /DOC_GRAPH_ROOT_INVALID/);
  });

  test('실제 작업본 전체에서도 JS 결과와 같다', { timeout: 600_000 }, () => {
    const js = build({ root: repo, env: mode('off') });
    const native = build({ root: repo, env: mode('require'), ...pin });
    assert.ok(js.docs.size > 1000);
    assertSame(native, js);
  });
});
