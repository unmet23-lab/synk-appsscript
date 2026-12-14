import test from 'node:test';
import path from 'node:path';
import assert from 'node:assert/strict';
import { normalize, reference, checkedMatches, sources, parseIndex, batchHeader } from '../tools/정리경로점검.mjs';

test('저장소 기준, 윈도우, 경로 조립, 상대 링크와 퍼센트 인코딩을 한 경로로 찾는다', () => {
  const target = 'docs/예시/이전 파일.md';
  for (const [file, text] of [
    ['tools/test.js', 'read("docs/예시/이전 파일.md")'],
    ['tools/test.js', 'read("docs\\\\예시\\\\이전 파일.md")'],
    ['tools/test.js', "join(base, 'docs', '예시', '이전 파일.md')"],
    ['tools/test.js', "read('../docs/예시/이전 파일.md')"],
    ['docs/예시/설명.md', '[예시](이전%20파일.md#문단)'],
    ['docs/예시/설명.md', '[예시](./이전%20파일.md)'],
    ['docs/안내/설명.md', '[예시](../' + encodeURIComponent('예시') + '/이전%20파일.md)'],
  ]) {
    assert.deepEqual(reference([target], [Buffer.from(normalize(file, text))]), [[0, 0]], text);
  }
});

test('한 파일의 반복은 한 번만 세고 다른 파일과 겹치는 이름도 각각 센다', () => {
  const names = ['docs/예시/이전.md', '예시/이전.md', 'docs/없는.md'];
  const texts = [names[0] + ' ' + names[0], 'docs/예시/이', '전.md', names[1]].map(s => Buffer.from(s));
  assert.deepEqual(reference(names, texts), [[0,0], [3,1]]);
});

test('확장자를 생략한 상대 모듈과 하위 디렉터리의 기본 파일도 후보로 찾는다', () => {
  for (const call of ["require('./lib/옛')", "require.resolve('../tools/lib/옛')", "import('./lib/옛')",
    "import './lib/옛'", "export { a } from './lib/옛'"]) {
    const paths = ['tools/lib/옛.js', 'tools/lib/옛/index.js', 'tools/lib/다른.js'];
    assert.deepEqual(reference(paths, [Buffer.from(normalize('tools/a.js', call))]), [[0,0],[0,1]], call);
  }
});

test('배열 뒤쪽, 셸, 점으로 시작하는 이름과 단어 경계를 구분한다', () => {
  const text = normalize('tools/a.js', "run('작업', './옛.js')\ncat ./.옛.json\n[책](../.숨김/글.md)\n" +
    'tools/file.json my-tools/file.js desktop/tools/file.js tools/file.jsx');
  const paths = ['tools/옛.js','tools/.옛.json','.숨김/글.md','tools/file.js'];
  assert.deepEqual(reference(paths, [Buffer.from(text)]), [[0,0],[0,1],[0,2]]);
});

test('작업 폴더, 절대 경로, 변수, 이스케이프, 쉼표 뒤 경로와 복합 모듈명도 남긴다', () => {
  const file = '.github/workflows/ci.yml';
  for (const text of ['run: node ./tools/옛.mjs', 'node "$ROOT/tools/옛.mjs"', 'node /tools/옛.mjs',
    'node "$' + '{ROOT}/tools/옛.mjs"', 'D:/build/SYNK-appsscript/tools/옛.mjs',
    JSON.stringify({ command: 'node "tools/옛.mjs"' }),
    "const p = [a, 'x'].join(',') + path.join('tools', '옛.mjs');"]) {
    assert.deepEqual(reference(['tools/옛.mjs'], [Buffer.from(normalize(file, text))]), [[0,0]], text);
  }
  const compound = normalize('tools/a.js', "require('./옛.config')");
  assert.deepEqual(reference(['tools/옛.config.js'], [Buffer.from(compound)]), [[0,0]]);
});

test('Markdown의 괄호와 # 인코딩, 참조 링크 및 제어 이스케이프를 훼손하지 않는다', () => {
  const paths = ['docs/예시(전)#1.md'];
  for (const link of ['[예시](./예시%28전%29%231.md)', '[예시](예시%28전%29%231.md)',
    '[예시]: 예시%28전%29%231.md', '[예시]: <예시%28전%29%231.md>', '[예시](/docs/예시%28전%29%231.md)',
    '[예시](../docs/예시%28전%29%231.md#줄)', 'node\\tdocs/예시(전)#1.md\\n']) {
    assert.deepEqual(reference(paths, [Buffer.from(normalize('docs/지도.md', link))]), [[0,0]], link);
  }
});

test('원문과 두 상대 기준을 모두 유지하고 같은 줄의 뒤쪽 경로를 놓치지 않는다', () => {
  const target = 'tools/옛.mjs';
  const inputs = [
    'run: node ./tools/현행.mjs && node ./tools/옛.mjs',
    'https://example.test/a [현행](/docs/a.md) [옛](/tools/옛.mjs)',
    '[옛](tools/옛.mjs)', '[옛]: tools/옛.mjs',
    '$' + '{{ github.workspace }}/tools/옛.mjs', '"$(dirname "$0")/../tools/옛.mjs"',
    '$(pwd)/tools/옛.mjs', "__dirname + '/../tools/옛.mjs'",
    'https://github.com/org/repo/blob/master/tools/옛.mjs',
    'https://raw.githubusercontent.com/org/repo/master/tools/옛.mjs',
  ];
  for (const line of inputs) {
    assert.deepEqual(reference([target], [Buffer.from(normalize('docs/설명.md', line))]), [[0,0]], line);
  }
  const both = Buffer.from(normalize('docs/설명.md', '[옛](tools/옛.mjs)'));
  assert.deepEqual(reference([target, 'docs/' + target], [both]), [[0,0],[0,1]]);
});

test('인덱스의 일반 파일만 선별하고 크기와 경계를 바이트 단위로 검증한다', () => {
  const hash = 'a'.repeat(40);
  const files = ['tools/check-dist.mjs','tests/dist.test.mjs','packages/vendor-client/src/a.ts',
    'desktop/package.json','package.json','tools/vendor/a.js','tests/dist/old.js','tests/package-lock.json'];
  const found = sources(files.map(p => '100644 ' + hash + ' 0\t' + p).concat('120000 ' + hash + ' 0\ttools/link.js'));
  assert.deepEqual(found.map(x => x.file), files.slice(0,5));
  const blob = Buffer.from(hash + ' blob 3\n글\n');
  const [text] = parseIndex(found.slice(0,1), blob);
  assert.equal(text.toString(), '글');
  assert.equal(batchHeader(['글'], [text]).toString(), '{"paths":["글"],"sizes":[3]}\n');
  assert.throws(() => parseIndex(found.slice(0,1), blob.subarray(0, -1)), /INDEX_BLOB_INVALID/);
});

test('루트부터 세 단계까지 파일 위치와 한 줄 여러 표기, 상위와 하위 조립을 독립 대조한다', () => {
  const forms = [
    p => "__dirname + '/" + p + "'",
    p => '$(dirname "$0")/' + p,
    p => '$PSScriptRoot\\' + p.replaceAll('/', '\\'),
    p => "path.join(__dirname, '" + p.split('/').join("', '") + "')",
    p => "path.join('lib/', '..', '" + p + "')",
    p => JSON.stringify({ main: p }),
    p => '<a href="' + p + '">',
    p => '[자료](' + p + ')',
    p => 'require("./' + p + '")',
  ];
  for (let depth = 0; depth <= 3; depth++) {
    const dir = ['tools','sub','deep'].slice(0, depth).join('/') || '.';
    for (const rel of ['옛.md','lib/옛.json', ...(depth ? ['../옛.mjs','../'.repeat(depth) + 'docs/옛.md'] : [])]) {
      const target = path.posix.join(dir, rel);
      for (const f of forms) for (const lead of ['', 'cat ./현재.md && [책](./책.md) ']) {
        const line = lead + f(rel);
        const text = normalize(path.posix.join(dir, 'a.js'), line);
        assert.deepEqual(reference([target], [Buffer.from(text)]), [[0,0]], dir + ' ' + line);
      }
    }
  }
  const text = normalize('desktop/package.json', '{"main":"src/옛.js","문서":"docs/\\uc61b.md"}');
  assert.deepEqual(reference(['desktop/src/옛.js','docs/옛.md'], [Buffer.from(text)]), [[0,0],[0,1]]);
});

test('결과가 깨졌거나 파일과 경로 번호가 범위를 벗어나면 실패한다', () => {
  for (const hits of [null, {}, [0], [[-1,0]], [[0,1]], [[1,0]], [[0,0,0]], [['0',0]]]) {
    assert.throws(() => checkedMatches(hits, [{ file: 'a' }], ['b']), /INVALID_SCAN_RESULT/);
  }
  assert.deepEqual(checkedMatches([[0,0]], [{ file: 'a' }], ['b']), [{ file: 'a', path: 'b' }]);
});
