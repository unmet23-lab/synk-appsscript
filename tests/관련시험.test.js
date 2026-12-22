'use strict';

// 관련시험 — 임시 git 저장소에서만 고르고 돌린다. gh·네트워크는 부르지 않는다(원격이 GitHub가 아니다).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn, spawnSync } = require('node:child_process');

const 관련 = require('../tools/관련시험.js');

const 흐름 = `name: syntax-check
on:
  push:
    paths-ignore:
      - 'docs/_ops/트랙.md'
      - 'docs/현장노트/**'
jobs:
  check:
    steps:
      - run: node --test --test-reporter=tap tests/*.test.js 2>&1 | tee "$test_log" || rc=$?
`;

// 시간 한도로 끊긴 시험 자식은 돌리기가 돌아온 뒤에도 수십 ms 동안 cwd로 폴더를 쥔다(Windows). Node 24 rmSync의 maxRetries는 이 EPERM을
// 다시 시도하지 않아 직접 기다린다. 한도는 느림 시험의 20초보다 짧게 둔다 — 자식이 정말 살아남으면 여기서 깨진다(현장노트 시험_화면확인).
async function 지우기(폴더, 한도ms = 10e3) {
  const 끝 = Date.now() + 한도ms;
  for (;;) {
    try {
      fs.rmSync(폴더, { recursive: true, force: true });
      return;
    } catch (e) {
      if (!['EPERM', 'EBUSY', 'ENOTEMPTY'].includes(e.code) || Date.now() >= 끝) throw e;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
}

function 저장소(t, 파일) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-관련시험-'));
  t.after(() => 지우기(폴더));
  for (const [p, v] of Object.entries({ '.github/workflows/syntax-check.yml': 흐름, ...파일 })) {
    fs.mkdirSync(path.dirname(path.join(폴더, p)), { recursive: true });
    fs.writeFileSync(path.join(폴더, p), v);
  }
  const g = (...a) => execFileSync('git', a, { cwd: 폴더, stdio: 'pipe', encoding: 'utf8' });
  g('init', '-q', '-b', 'master');
  g('-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', 'add', '-A');
  g('-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', '바탕');
  return 폴더;
}

test('고르기 — 바꾼 시험 · 시험 글의 경로·이름 · 기록 전용은 고르지 않음 · 흔한 이름은 글로 안 고름', (t) => {
  const root = 저장소(t, {
    'tests/값.test.js': "require('../tools/가나다라.js'); // README.md 도 적혀 있다\n",
    'tests/무관.test.js': "require('node:assert');\n",
    'tests/이름.test.js': "const 도구 = path.join(루트, 'tools', '바로올리기.js');\n",
    'tests/도움.js': '// CI가 돌지 않는 도움 파일\n',
    'tests/장부.test.js': "const 장부 = path.join(편, '게시', '검사이력.jsonl');\n",
    'tools/가나다라.js': '', 'tools/바로올리기.js': '', 'README.md': '',
  });
  const 고름 = (바뀐) => 관련.고르기({ root, 바뀐, 지도: null });
  assert.deepEqual(고름(['tools/가나다라.js']).시험, ['tests/값.test.js']);
  assert.equal(고름(['tools/가나다라.js']).까닭['tests/값.test.js'], '글에 경로: tools/가나다라.js');
  assert.deepEqual(고름(['tools/바로올리기.js']).시험, ['tests/이름.test.js'], '경로를 쪼개 적어도 파일 이름으로 잡는다');
  assert.deepEqual(고름(['tests/무관.test.js']).시험, ['tests/무관.test.js']);
  assert.equal(고름(['tests/무관.test.js']).까닭['tests/무관.test.js'], '바꾼 시험');
  assert.deepEqual(고름(['README.md']).시험, [], 'README.md 같은 흔한 이름은 글로 고르지 않는다');
  assert.deepEqual(고름(['tools/x/paused.json', 'tools/y/목록.json']).시험, [], 'paused.json · 목록.json 같은 공용 데이터 파일 이름은 단독 이름으로 고르지 않는다');
  assert.deepEqual(고름(['docs/마케팅/가편/게시/검사이력.jsonl']).시험, [], '편마다의 검사이력.jsonl은 단독 이름으로 고르지 않는다(12-17 — 바로올리기가 편과 함께 싣는다)');
  assert.deepEqual(고름(['tests/도움.js']).시험, [], 'CI 무늬(tests/*.test.js) 밖 파일은 시험이 아니다');
  const 기록 = 고름(['docs/_ops/트랙.md', 'docs/현장노트/윈도우_셸.md']);
  assert.equal(기록.기록전용, true);
  assert.deepEqual(기록.시험, []);
  assert.equal(고름(['docs/_ops/트랙.md', 'tools/가나다라.js']).기록전용, false, '하나라도 기록 밖이면 고른다');
});

test('고르기 — 이름의 일부만 같은 시험을 빼고 직접·간접 참조와 지도에서 확인한 읽기는 남긴다', (t) => {
  const 대상 = 'pkg/tools/run.mjs';
  const root = 저장소(t, {
    [대상]: '', 'other/run.mjs': '', 'pkg/tools/index.js': '',
    'pkg/lib/helper.mjs': "export { x } from './cycle.mjs';",
    'pkg/lib/cycle.mjs': "import './helper.mjs'; export { x } from '../tools/run.mjs';",
    'tests/직접.test.js': "spawn('node', ['pkg/tools/run.mjs']);",
    'tests/간접.test.js': "import '../pkg/lib/helper.mjs';",
    'tests/조각.test.js': "read(join(root, 'pkg', 'tools', 'run.mjs'));",
    'tests/윈도우.test.js': String.raw`run("pkg\\tools\\run.mjs");`,
    'tests/다른모듈.test.js': "import '../other/run.mjs';",
    'tests/두번.test.js': "import '../other/run.mjs'; read(join(base, 'run.mjs'));",
    'tests/이름일부.test.js': "// a.run.mjs 회원-run.mjs 회원_run.mjs 한run.mjs pkg/tools/run.mjs.bak",
    'tests/이름미정.test.js': "read(join(base, makeName()));",
    'tests/흔한경로.test.js': "spawn('node', ['pkg/tools/index.js']);",
    'tests/폴더진입.test.js': "require('../pkg/tools');",
  });
  const 필요 = ['간접', '두번', '윈도우', '조각', '직접'].map(n => `tests/${n}.test.js`);
  const 지도 = { 시험: { 'tests/이름미정.test.js': { 읽음: [대상] }, 'tests/간접.test.js': { 읽음: [] } } };
  const 선택 = (p, m) => 관련.고르기({ root, 바뀐: [p], 지도: m }).시험;
  assert.deepEqual(선택(대상, null), 필요.sort());
  assert.deepEqual(선택(대상, 지도), [...필요, 'tests/이름미정.test.js'].sort());
  assert.deepEqual(선택('pkg/tools/index.js', null), ['tests/폴더진입.test.js', 'tests/흔한경로.test.js']);
  fs.unlinkSync(path.join(root, 대상));
  assert.deepEqual(선택(대상, null), 필요, '지운 모듈을 불러오는 시험도 실행한다');
});

test('고르기 — 패키지 main과 주석이 있는 재수출을 따르고 다른 import 경로의 끝은 제외한다', (t) => {
  const root = 저장소(t, {
    'pkg/package.json': JSON.stringify({main:'./lib/entry'}),
    'pkg/lib/entry.js': '', 'pkg/index.js': '', 'lib/leaf.mjs': '', 'old/lib/leaf.mjs': '',
    'lib/loader.cjs': "const loader = module; module.exports = ['import', require('./handler.cjs'), require.resolve(/* near */ './opt.cjs'), loader.require('./alias.cjs')];",
    'lib/handler.cjs': '', 'lib/opt.cjs': '', 'lib/alias.cjs': '', 'tests/호출.test.js': "require('../lib/loader.cjs');",
    'lib/bridge.mjs': "export * from /* source */ './leaf.mjs';",
    'tests/선언.test.js': "require('../pkg');",
    'tests/도우미.test.js': "import '../lib/bridge.mjs';",
    'tests/동명이인.test.js': "import '../old/lib/leaf.mjs';",
  });
  const 선택 = p => 관련.고르기({root, 바뀐:[p], 지도:null}).시험;
  assert.deepEqual([선택('pkg/lib/entry.js'), 선택('pkg/package.json'), 선택('lib/leaf.mjs')],
    [['tests/선언.test.js'], ['tests/선언.test.js'], ['tests/도우미.test.js']]);
  for (const p of ['lib/handler.cjs', 'lib/opt.cjs', 'lib/alias.cjs']) assert.deepEqual(선택(p), ['tests/호출.test.js'], p);
  fs.unlinkSync(path.join(root,'pkg/lib/entry.js'));
  assert.deepEqual(선택('pkg/lib/entry.js'), ['tests/선언.test.js']);
});

test('상대 경로 리터럴은 별칭·변수·미완성 소스의 시험을 고르되 실패 귀속 근거와 구분한다', (t) => {
  const root = 저장소(t, {
    'tests/별칭.test.js': "require('../lib/helpers.cjs'); require('../lib/partial.cjs');",
    'lib/helpers.cjs': "module.exports = (load) => { let p = './first.cjs'; load(p); p = `./next.cjs`; load(p); return ['./fixture.json']; };",
    'lib/partial.cjs': "run('./partial-input.cjs'); (",
    'lib/first.cjs': '', 'lib/next.cjs': '', 'lib/partial-input.cjs': '', 'lib/fixture.json': '{}',
  });
  const 직접 = 'tests/별칭.test.js';
  const 엄격 = 관련.불러오는파일(root, 직접);
  for (const 이름 of ['first.cjs', 'next.cjs', 'partial-input.cjs', 'fixture.json']) {
    const p = 'lib/' + 이름;
    assert.deepEqual(관련.고르기({root, 바뀐:[p], 지도:null}).시험, [직접], p);
    assert.ok(!엄격.has(p), '추정한 자료 경로를 근거로 시험 실패를 면제하지 않는다: ' + p);
  }
});

test('시험 경로 조각에서 도우미와 package.json의 현재 main을 따라가고 줄바꿈과 이스케이프를 보존한다', t => {
  const root = 저장소(t, {
    'tests/start.test.js': "read(path.join(ROOT, 'lib', 'go.cjs'));\r\nconst x = `./a\r\nb`;",
    'tests/other.test.js': "const x = 'lib/direct.mjs';",
    'lib/go.cjs': "read(path.resolve(__dirname, 'nested', 'call.mjs'));",
    'lib/nested/call.mjs': "export * from '../../p\\u006bg';",
    'pkg/package.json': '{"main":"./folder"}',
    'pkg/folder/index.js': "require('./inner.cjs');",
    'pkg/folder/inner.cjs': '',
    'pkg/after.js': '',
    'lib/direct.mjs': "import './indirect.mjs?v=2';",
    'lib/indirect.mjs': '',
  });
  const pick = p => 관련.고르기({ root, 바뀐: [p], 지도: null });
  for (const p of ['pkg/package.json', 'pkg/folder/inner.cjs']) {
    assert.deepEqual(pick(p).까닭, { 'tests/start.test.js': '모듈 참조: ' + p });
  }
  assert.deepEqual(pick('lib/indirect.mjs').시험, ['tests/other.test.js']);
  fs.writeFileSync(path.join(root, 'pkg/package.json'), '{"main":"after"}');
  assert.deepEqual(pick('pkg/folder/inner.cjs').시험, []);
  assert.deepEqual(pick('pkg/after.js').시험, ['tests/start.test.js']);
});

test('구문 캐시는 같은 내용도 현재 폴더에서 해석하고 변경·손상 뒤에 다시 읽는다', (t) => {
  const root = 저장소(t, {
    'a/use.cjs': "require('./leaf.cjs');", 'b/use.cjs': "require('./leaf.cjs');",
    'a/leaf.cjs': '', 'a/next.cjs': '', 'b/leaf.cjs': '',
    'tests/a.test.js': "require('../a/use.cjs');", 'tests/b.test.js': "require('../b/use.cjs');",
  });
  const 선택 = p => 관련.고르기({root, 바뀐:[p], 지도:null}).시험;
  const 캐시 = path.join(root, '.git', 'synk-관련시험', '구문참조.json');
  assert.deepEqual(선택('a/leaf.cjs'), ['tests/a.test.js']);
  const 처음 = fs.readFileSync(캐시);
  assert.deepEqual(선택('b/leaf.cjs'), ['tests/b.test.js']);
  assert.deepEqual(fs.readFileSync(캐시), 처음);
  const 원천 = path.join(root,'a/use.cjs'), 시각 = fs.statSync(원천).mtime;
  fs.writeFileSync(원천, "require('./next.cjs');");
  fs.utimesSync(원천, 시각, 시각);
  assert.deepEqual(선택('a/next.cjs'), ['tests/a.test.js']);
  assert.deepEqual(선택('a/leaf.cjs'), []);
  fs.writeFileSync(캐시, 처음.subarray(0, 처음.length - 1));
  assert.deepEqual(선택('a/next.cjs'), ['tests/a.test.js']);
});

test('고르기 — 조건부 등록부에 적힌 시험 파일 · 등록부 폴더 · 그 워크플로를 바꾸면 등록 시험(.cjs)을 같이 고른다(11-12)', (t) => {
  const 등록시험 = 'tests/conditional-qa.test.cjs';
  const 파일 = {
    'tests/등록된.test.js': "require('node:test').test('PC에만 있는 도구로 도는 시험', { skip: false }, () => {});\n",
    'tests/무관.test.js': "require('node:assert');\n",
    [등록시험]: "require('node:test').test('등록부 대조', () => {});\n",
    'tools/conditional-qa/cases.json': JSON.stringify({ cases: [{ id: 'S1', file: 'tests/등록된.test.js', name: 'PC에만 있는 도구로 도는 시험' }] }),
    'tools/conditional-qa/guard.cjs': '',
    '.github/workflows/conditional-qa.yml': 'name: conditional-qa\n',
    'tools/다른.js': '',
  };
  const root = 저장소(t, 파일);
  const 고름 = (바뀐, 뿌리 = root) => 관련.고르기({ root: 뿌리, 바뀐, 지도: null });
  assert.deepEqual(고름(['tests/등록된.test.js']).시험, [등록시험, 'tests/등록된.test.js'], '등록부에 적힌 시험 파일을 바꾸면 등록 시험도 돈다');
  assert.equal(고름(['tests/등록된.test.js']).까닭[등록시험], '조건부 등록부가 보는 파일: tests/등록된.test.js');
  for (const p of ['tools/conditional-qa/cases.json', 'tools/conditional-qa/guard.cjs', '.github/workflows/conditional-qa.yml', 등록시험]) {
    assert.deepEqual(고름([p]).시험, [등록시험], p);
  }
  assert.deepEqual(고름(['tests/무관.test.js']).시험, ['tests/무관.test.js'], '등록부에 없는 시험 파일로는 고르지 않는다');
  assert.deepEqual(고름(['tools/다른.js']).시험, []);
  // 등록부가 깨져 있으면 그 파일 목록으로는 못 고르지만 넘어지지 않고, 등록 시험이 없는 저장소에서는 고를 것이 없다
  const 깨진 = 저장소(t, { ...파일, 'tools/conditional-qa/cases.json': '{' });
  assert.deepEqual(고름(['tests/등록된.test.js'], 깨진).시험, ['tests/등록된.test.js']);
  assert.deepEqual(고름(['tools/conditional-qa/cases.json'], 깨진).시험, [등록시험]);
  const { [등록시험]: _뺀, ...없는 } = 파일;
  assert.deepEqual(고름(['tests/등록된.test.js', 'tools/conditional-qa/guard.cjs'], 저장소(t, 없는)).시험, ['tests/등록된.test.js']);
});

test('고르기 — 넓은 CI의 회사·PC·경험·도구·루트 시험을 같은 분모로 고른다', (t) => {
  const 회사 = 'docs/마케팅/온라인마케팅지도/engagement/company';
  const 대상 = [
    'tests/module.test.mjs', 'tests/module.test.cjs',
    `${회사}/direct-tab-role-client.test.mjs`, `${회사}/nested/server.test.js`,
    'desktop/tests/client.test.cjs', 'desktop/tests/client.test.mjs',
    'experiences/example/server.test.mjs', 'tools/example/check.test.cjs',
  ];
  const 제외 = ['tests/helper.mjs', 'tests/nested/outside.test.mjs', 'desktop/tests/not-ci.test.js',
    'desktop/installer/tests/measure.cjs', `${회사}/fixture.mjs`, `${회사}/node_modules/a/skip.test.mjs`];
  const root = 저장소(t, Object.fromEntries([...대상, ...제외].map(p => [p, '// related-product-module.mjs\n'])));
  const 넓은 = require('../tools/ci넓은시험.js');
  const 실제 = [...new Set(Object.keys(넓은.묶음들).flatMap(묶음 => 넓은.목록(묶음, root)))].sort();
  assert.deepEqual(관련.CI시험목록(root).sort(), 실제, 'wide CI inventory and pre-push candidates must agree');
  assert.deepEqual(실제, [...대상].sort());
  const 직접 = 관련.고르기({root,바뀐:[...대상, ...제외],지도:null});
  assert.deepEqual(직접.시험,[...대상].sort());
  assert.ok(대상.every(p=>직접.까닭[p]==='바꾼 시험'));
  const 소스 = 관련.고르기({root,바뀐:[`${회사}/related-product-module.mjs`],지도:null});
  assert.deepEqual(소스.시험,[...대상].sort(), 'wide tests are also eligible for source-text matching');
  const 새것 = `${회사}/new-directory.test.mjs`;
  fs.writeFileSync(path.join(root,새것),'// first push\n');
  const 새판 = 관련.고르기({root,바뀐:[새것,'docs/_ops/트랙.md'],지도:null});
  assert.deepEqual(새판.시험,[새것]);
  assert.equal(새판.까닭[새것],'바꾼 시험','untracked new wide test must run before its first commit');
  fs.unlinkSync(path.join(root,대상[0]));
  assert.ok(!관련.고르기({root,바뀐:[대상[0]],지도:null}).시험.includes(대상[0]),'deleted tests are not runnable');
});

test('고르기 — 지도: 읽은 파일 · 나열한 폴더(새 파일) · git ls-files 무늬로 고른다', (t) => {
  const root = 저장소(t, { 'tests/자.test.js': '// 이름을 안 부르는 자\n', 'tests/딴.test.js': '//\n' });
  const 지도 = { run: 42, 시험: {
    'tests/자.test.js': { 읽음: ['docs/가/쪽.html'], 폴더: ['docs/새'], 무늬: ['*.html'] },
    'tests/딴.test.js': { 읽음: ['docs/딴.md'], 폴더: [], 무늬: ['experiences/*'] },
  } };
  const 고름 = (바뀐) => 관련.고르기({ root, 바뀐, 지도 });
  assert.equal(고름(['docs/가/쪽.html']).까닭['tests/자.test.js'], '읽음: docs/가/쪽.html');
  assert.equal(고름(['docs/새/처음.md']).까닭['tests/자.test.js'], '폴더 나열: docs/새');
  assert.equal(고름(['다른/곳/새.html']).까닭['tests/자.test.js'], 'git 무늬 *.html: 다른/곳/새.html');
  assert.deepEqual(고름(['experiences/a/b.js']).시험, ['tests/딴.test.js'], 'git 무늬의 *는 / 를 건넌다(git pathspec)');
  assert.deepEqual(고름(['docs/아무.md']).시험, []);
  assert.equal(고름(['docs/가/쪽.html']).지도, 42);
});

// 기록 전용 경로를 실제로 읽는 시험 목록 — CI 읽기 대조 ②가 지키는 records-check.yml의 node --test 줄
const 기록흐름 = `name: records-check
on:
  push:
    paths:
      - 'docs/_ops/트랙.md'
      - 'docs/현장노트/**'
jobs:
  records:
    steps:
      - run: node --test --test-reporter=tap tests/트랙읽기.test.js tests/결정읽기.test.js
`;
// 내커밋·바로올리기·짝검사 시험처럼 트랙 경로를 mkdtemp 가짜 저장소의 파일 이름으로만 적는 시험
const 이름만시험 = "const 트랙 = 'docs/_ops/트랙.md'; // 가짜 저장소 파일 이름 · docs/현장노트/윈도우_셸.md\nrequire('../tools/가나다라.js');\n";

test('고르기 — 기록 전용 경로는 글로 고르지 않는다: 트랙 글자만 적은 시험은 안 고르고, 지도에서 트랙을 읽은 시험은 고른다(10-22)', (t) => {
  const root = 저장소(t, {
    '.github/workflows/records-check.yml': 기록흐름,
    'tests/이름만.test.js': 이름만시험,
    'tests/트랙읽기.test.js': "fs.readFileSync(path.join(루트, 'docs', '_ops', '트랙.md'), 'utf8');\n",
    'tests/결정읽기.test.js': "fs.readFileSync(path.join(루트, 'docs', '_ops', '결정.md'), 'utf8');\n",
    'tools/가나다라.js': '',
  });
  const 지도 = { run: 7, 시험: {
    'tests/이름만.test.js': { 읽음: ['tools/가나다라.js'], 폴더: [], 무늬: [] },
    'tests/트랙읽기.test.js': { 읽음: ['docs/_ops/트랙.md'], 폴더: [], 무늬: [] },
    'tests/결정읽기.test.js': { 읽음: ['docs/_ops/결정.md'], 폴더: [], 무늬: [] },
  } };
  const r = 관련.고르기({ root, 바뀐: ['docs/_ops/트랙.md', 'docs/현장노트/윈도우_셸.md', 'tools/나머지.js'], 지도 });
  assert.deepEqual(r.시험, ['tests/트랙읽기.test.js'], '글에 트랙·현장노트 경로만 적은 시험과 트랙을 안 읽는 기록 시험은 안 고른다');
  assert.equal(r.까닭['tests/트랙읽기.test.js'], '읽음: docs/_ops/트랙.md');
  const 섞임 = 관련.고르기({ root, 바뀐: ['docs/_ops/트랙.md', 'tools/가나다라.js'], 지도: null });
  assert.equal(섞임.까닭['tests/이름만.test.js'], '글에 경로: tools/가나다라.js', '기록 밖 경로는 여전히 글로 고른다');
  fs.rmSync(path.join(root, '.github/workflows/syntax-check.yml'));
  assert.equal(관련.고르기({ root, 바뀐: ['docs/_ops/트랙.md', 'tools/나머지.js'], 지도 }).까닭['tests/이름만.test.js'], '글에 경로: docs/_ops/트랙.md',
    'paths-ignore 목록을 못 읽으면 기록 경로를 가르지 못하니 예전처럼 넓게 고른다');
});

test('고르기 — 문서는 읽기 지도가 아는 시험이면 읽은 기록으로만 고르고, 지도 뒤에 바뀐 시험과 코드 경로는 예전대로 글로 고른다(12-22)', (t) => {
  const root = 저장소(t, {
    'tests/적기만.test.js': "const 가짜 = 'docs/안내문.md'; const 겉 = '화면꾸밈.css'; require('../tools/가나다라.js');\n",
    'tests/정말읽기.test.js': "fs.readFileSync('docs/안내문.md', 'utf8');\n",
    'tools/가나다라.js': '', 'docs/안내문.md': '', 'docs/화면꾸밈.css': '',
  });
  const g = (...a) => execFileSync('git', ['-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...a], { cwd: root, stdio: 'pipe', encoding: 'utf8' }).trim();
  const 지도 = { run: 7, sha: g('rev-parse', 'HEAD'), 시험: {
    'tests/적기만.test.js': { 읽음: ['tools/가나다라.js'], 폴더: [], 무늬: [] },
    'tests/정말읽기.test.js': { 읽음: ['docs/안내문.md'], 폴더: [], 무늬: [] },
  } };
  const 고름 = (바뀐, 쓸 = 지도) => 관련.고르기({ root, 바뀐, 지도: 쓸 }).시험;
  assert.deepEqual(고름(['docs/안내문.md']), ['tests/정말읽기.test.js'], '경로를 적기만 한 시험은 뺀다');
  assert.deepEqual(고름(['docs/화면꾸밈.css']), [], '화면 파일은 이름만 같은 시험을 뺀다');
  assert.deepEqual(고름(['docs/안내문.md', 'tools/가나다라.js']), ['tests/적기만.test.js', 'tests/정말읽기.test.js'], '코드 경로가 같이 바뀌면 그 까닭으로 고른다');
  assert.deepEqual(고름(['docs/안내문.md'], null), ['tests/적기만.test.js', 'tests/정말읽기.test.js'], '지도가 없으면 글로 고른다');
  assert.deepEqual(고름(['docs/안내문.md'], { ...지도, sha: '0'.repeat(40) }), ['tests/적기만.test.js', 'tests/정말읽기.test.js'], '지도의 판을 모르면 글로 고른다');
  fs.appendFileSync(path.join(root, 'tests/적기만.test.js'), '// 고침\n');
  assert.deepEqual(고름(['docs/안내문.md']), ['tests/적기만.test.js', 'tests/정말읽기.test.js'], '지도 뒤에 바뀐 시험은 글로도 고른다');
});

test('고르기 — 화면 파일은 확장자를 뺀 이름만으로 고르지 않는다: 주소 /profile을 적은 시험은 profile.css에 안 붙고 profile.js에는 붙는다(12-22)', (t) => {
  const root = 저장소(t, {
    'tests/주소.test.mjs': "await fetch(주소 + '/profile');\n",
    'tests/화면.test.mjs': "read(path.join(앱, 'profile.css'));\n",
    'experiences/a/profile.css': '', 'experiences/a/profile.js': '',
  });
  const 고름 = (바뀐) => 관련.고르기({ root, 바뀐, 지도: null }).시험;
  assert.deepEqual(고름(['experiences/a/profile.css']), ['tests/화면.test.mjs']);
  assert.deepEqual(고름(['experiences/a/profile.js']), ['tests/주소.test.mjs']);
});

test('고르기 — 폴더 나열과 git 무늬는 파일이 생기거나 없어질 때만 고르고, 있던 파일의 내용만 바뀌면 읽은 시험만 고른다(12-22)', (t) => {
  const root = 저장소(t, {
    'tests/나열.test.js': '// 폴더만 본다\n', 'tests/읽기.test.js': '// 내용을 본다\n',
    'docs/방/있던글.txt': '하나', 'docs/방/지울글.txt': '둘',
  });
  const g = (...a) => execFileSync('git', ['-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...a], { cwd: root, stdio: 'pipe', encoding: 'utf8' }).trim();
  const 지도 = { run: 7, sha: g('rev-parse', 'HEAD'), 시험: {
    'tests/나열.test.js': { 읽음: [], 폴더: ['docs/방'], 무늬: ['*.txt'] },
    'tests/읽기.test.js': { 읽음: ['docs/방/있던글.txt'], 폴더: ['docs/방'], 무늬: [] },
  } };
  const 고름 = (바뀐, 쓸 = 지도) => 관련.고르기({ root, 바뀐, 지도: 쓸 }).시험;
  assert.deepEqual(고름(['docs/방/있던글.txt']), ['tests/읽기.test.js'], '내용만 바뀜');
  assert.deepEqual(고름(['docs/방/새글.txt']), ['tests/나열.test.js', 'tests/읽기.test.js'], '지도 뒤에 생긴 파일');
  g('rm', '-q', 'docs/방/지울글.txt');
  assert.deepEqual(고름(['docs/방/지울글.txt']), ['tests/나열.test.js', 'tests/읽기.test.js'], '없어진 파일');
  assert.deepEqual(고름(['docs/방/있던글.txt'], { ...지도, sha: '0'.repeat(40) }), ['tests/나열.test.js', 'tests/읽기.test.js'], '지도의 커밋을 모르면 모두 본다');
});

test('고르기 — 지도가 모르는 시험(지도를 못 받음·지도 뒤에 생김)은 기록 경로가 섞이면 records-check.yml 목록으로 고른다(10-22)', (t) => {
  const root = 저장소(t, {
    '.github/workflows/records-check.yml': 기록흐름,
    'tests/이름만.test.js': 이름만시험,
    'tests/트랙읽기.test.js': '// 지도 뒤에 생긴 시험\n',
    'tests/결정읽기.test.js': '//\n',
    'tools/가나다라.js': '',
  });
  const 바뀐 = ['docs/_ops/트랙.md', 'tools/나머지.js'];
  const 없음 = 관련.고르기({ root, 바뀐, 지도: null });
  assert.deepEqual(없음.시험, ['tests/결정읽기.test.js', 'tests/트랙읽기.test.js'], '지도가 없으면 목록 전부 — 이름만 적은 시험은 안 고른다');
  assert.equal(없음.까닭['tests/트랙읽기.test.js'], '기록 시험(records-check.yml)·지도에 없음: docs/_ops/트랙.md');
  const 지도 = { run: 8, 시험: {
    'tests/이름만.test.js': { 읽음: ['tools/가나다라.js'], 폴더: [], 무늬: [] },
    'tests/결정읽기.test.js': { 읽음: ['docs/_ops/결정.md'], 폴더: [], 무늬: [] },
  } };
  assert.deepEqual(관련.고르기({ root, 바뀐, 지도 }).시험, ['tests/트랙읽기.test.js'], '지도가 아는 시험은 지도대로 — 결정만 읽는 시험은 트랙 push에 안 붙는다');
  assert.deepEqual(관련.고르기({ root, 바뀐: ['tools/나머지.js'], 지도: null }).시험, [], '기록 경로가 없으면 목록을 보지 않는다');
  assert.deepEqual(관련.기록시험목록(root), ['tests/트랙읽기.test.js', 'tests/결정읽기.test.js']);
  fs.rmSync(path.join(root, '.github/workflows/records-check.yml'));
  assert.deepEqual(관련.기록시험목록(root), []);
});

test('고르기 — 성긴(sparse) 사본이 규칙으로 받지 않은 워크플로는 색인의 판으로 읽는다 · 지운 워크플로와 손으로 건 skip-worktree는 되살리지 않는다(12-01)', (t) => {
  // 기본 무늬(tests/*.test.js)와 다른 무늬를 둔다 — 시험 무늬를 디스크에서만 읽으면 아래 단언이 깨진다(GPT GA3)
  const 넓은흐름 = 흐름.replace('tests/*.test.js', 'tests/*.test.js tests/*.test.mjs');
  const 워크플로 = '.github/workflows/syntax-check.yml';
  const root = 저장소(t, {
    [워크플로]: 넓은흐름,
    '.github/workflows/records-check.yml': 기록흐름,
    'docs/_ops/트랙.md': '- 줄\n',
    'tests/이름만.test.js': 이름만시험,
    'tests/트랙읽기.test.js': '// 지도 뒤에 생긴 시험\n',
    'tests/결정읽기.test.js': '//\n',
    'tools/가나다라.js': '',
  });
  const g = (...a) => execFileSync('git', a, { cwd: root, stdio: 'pipe', encoding: 'utf8' });
  const 작은사본 = () => g('sparse-checkout', 'set', '--no-cone', '/docs/_ops/트랙.md', '/tests/', '/tools/');
  const 트랙만 = () => 관련.기록전용인가(root, ['docs/_ops/트랙.md']);
  // 트랙 한 줄만 올리려고 만든 작은 사본 — .github을 받지 않는다(현장노트 git_줄끝_잠금 11-14)
  작은사본();
  assert.equal(fs.existsSync(path.join(root, '.github')), false, '사본에 워크플로 폴더가 없다');
  // git 2.41 앞 판에는 sparse-checkout check-rules가 없다 — 규칙 밖인지 알 수 없으니 예전처럼 넓게 고른다(GPT 2회차 후속)
  if (spawnSync('git', ['sparse-checkout', 'check-rules'], { cwd: root, input: '\n', encoding: 'utf8', windowsHide: true }).status !== 0) {
    assert.equal(트랙만(), false, 'check-rules가 없는 git에서는 받지 않은 워크플로를 못 읽은 것으로 둔다');
    return;
  }
  const 기록 =관련.고르기({ root, 바뀐: ['docs/_ops/트랙.md'], 지도: null });
  assert.equal(기록.기록전용, true, '받지 않은 syntax-check.yml을 색인에서 읽어 기록 전용으로 가른다');
  assert.deepEqual(기록.시험, []);
  assert.deepEqual(관련.CI시험무늬(root), ['tests/*.test.js', 'tests/*.test.mjs'], '시험 무늬도 받지 않은 워크플로에서 읽는다(기본 무늬로 떨어지지 않는다)');
  assert.deepEqual(관련.기록시험목록(root), ['tests/트랙읽기.test.js', 'tests/결정읽기.test.js'], 'records-check.yml도 색인에서 읽는다');
  const 섞임 = 관련.고르기({ root, 바뀐: ['docs/_ops/트랙.md', 'tools/가나다라.js'], 지도: null });
  assert.equal(섞임.기록전용, false, '하나라도 기록 밖이면 고른다');
  assert.equal(섞임.까닭['tests/이름만.test.js'], '글에 경로: tools/가나다라.js', '트랙 글자가 아니라 기록 밖 경로로 고른다');
  assert.equal(섞임.까닭['tests/트랙읽기.test.js'], '기록 시험(records-check.yml)·지도에 없음: docs/_ops/트랙.md');

  // 색인에 올린 워크플로 변경을 따른다(GPT GA1) — 트랙을 무시 목록에서 뺀 판을 git add한 뒤 사본을 다시 줄인다
  g('sparse-checkout', 'disable');
  fs.writeFileSync(path.join(root, 워크플로), 넓은흐름.replace("      - 'docs/_ops/트랙.md'\n", ''));
  g('add', '--', 워크플로);
  작은사본();
  assert.equal(fs.existsSync(path.join(root, '.github')), false);
  assert.equal(트랙만(), false, '색인의 워크플로가 트랙을 무시하지 않으면 트랙 push는 기록 전용이 아니다(HEAD의 옛 판으로 가르지 않는다)');
  g('sparse-checkout', 'disable');
  g('reset', '-q', '--hard');
  assert.equal(트랙만(), true, '되돌린 다 받은 사본은 디스크의 워크플로로 가른다');

  // 다 받은 사본에서 워크플로를 지운 것은 「받지 않음」이 아니다 — 예전처럼 못 읽은 것으로 두어 넓게 고른다
  fs.rmSync(path.join(root, 워크플로));
  assert.equal(트랙만(), false, '작업본에서 지운 워크플로는 되살리지 않는다');
  // 손으로 skip-worktree만 건 파일도 아니다(GPT GA2) — sparse-checkout이 꺼져 있다
  g('update-index', '--skip-worktree', '--', 워크플로);
  assert.match(g('ls-files', '-t', '--', 워크플로), /^S /);
  assert.equal(트랙만(), false, '손으로 건 skip-worktree는 성긴 사본이 뺀 것이 아니다');
  // sparse-checkout이 켜져 있어도 규칙 안의 경로면 아니다
  g('update-index', '--no-skip-worktree', '--', 워크플로);
  g('checkout', '--', 워크플로);
  g('sparse-checkout', 'set', '--no-cone', '/.github/', '/docs/', '/tests/', '/tools/');
  assert.equal(트랙만(), true, '규칙 안에 있어 받은 워크플로는 디스크에서 읽는다');
  g('update-index', '--skip-worktree', '--', 워크플로);
  fs.rmSync(path.join(root, 워크플로));
  assert.match(g('ls-files', '-t', '--', 워크플로), /^S /);
  assert.equal(트랙만(), false, '규칙 안의 경로에 손으로 건 skip-worktree도 되살리지 않는다');
});

test('지도만들기 — 시험 프로세스(자식 포함)가 읽은 추적 파일·폴더·git 무늬만 남기고 node_modules·추적 밖은 뺀다', () => {
  const root = path.join(os.tmpdir(), '가상저장소');
  const 절대 = (p) => path.join(root, ...p.split('/'));
  const 기록들 = [
    { pid: 10, ppid: 1, cwd: root, argv: ['node', '--test', 'tests/자.test.js', 'tests/딴.test.js'], reads: [], spawns: [] },
    { pid: 11, ppid: 10, cwd: root, argv: ['node', 절대('tests/자.test.js')],
      reads: [[절대('docs/가/쪽.html'), ['read']], [절대('docs/새'), ['dir']], [절대('node_modules/x/index.js'), ['read']],
        [절대('.tmp/임시.json'), ['read']], [절대('tests/자.test.js'), ['read']], [root, ['dir']]],
      spawns: [{ command: 'git', args: ['-C', root, 'ls-files', '-z', '--', '*.html'], cwd: root }] },
    { pid: 12, ppid: 11, cwd: root, argv: ['node', 절대('tools/도구.js')], reads: [[절대('tools/도구.js'), ['read']]], spawns: [] },
    { pid: 13, ppid: 10, cwd: root, argv: ['node', 절대('tests/딴.test.js')], reads: [],
      spawns: [{ command: 'git', args: ['ls-files'], cwd: 절대('experiences') }, { command: 'git', args: ['ls-files', '--', '*.md'], cwd: os.tmpdir() }] },
  ];
  const 추적 = ['docs/가/쪽.html', 'docs/새/a.md', 'tests/자.test.js', 'tests/딴.test.js', 'tools/도구.js', 'experiences/a.js'];
  const 지도 = 관련.지도만들기(기록들, root, 추적);
  assert.deepEqual(지도['tests/자.test.js'], { 읽음: ['docs/가/쪽.html', 'tools/도구.js'], 폴더: ['.', 'docs/새'], 무늬: ['*.html'] });
  assert.deepEqual(지도['tests/딴.test.js'], { 읽음: [], 폴더: [], 무늬: ['experiences/*'] }, '저장소 밖에서 돈 git은 뺀다');
});

test('돌리기 — 고른 시험을 TAP으로 돌리고 깨진 시험 이름·위치(저장소 기준)를 돌려준다', (t) => {
  const root = 저장소(t, {
    'tests/됨.test.js': "require('node:test')('됨', () => {});\n",
    'tests/깨짐.test.js': "const { test } = require('node:test'); const assert = require('node:assert');\ntest('일부러 깨짐', () => { assert.equal(1, 2); });\n",
  });
  const 됨 = 관련.돌리기({ root, 시험: ['tests/됨.test.js'] });
  assert.equal(됨.통과함, true);
  assert.equal(됨.통과, 1);
  const 깨짐 = 관련.돌리기({ root, 시험: ['tests/됨.test.js', 'tests/깨짐.test.js'] });
  assert.equal(깨짐.통과함, false);
  assert.equal(깨짐.실패수, 1);
  assert.deepEqual(깨짐.실패.map((x) => [x.이름, x.위치]), [['일부러 깨짐', 'tests/깨짐.test.js:2']]);
  assert.deepEqual(관련.돌리기({ root, 시험: [] }), { 통과함: true, 시험: 0, 통과: 0, 실패수: 0, 실패: [], 초: 0 });
});

// ── 깨진 까닭과 남긴 TAP(12-17) — 결과에 이름만 남고 몰이의 TAP 폴더는 지워져, 까닭을 알려고 같은 시험을 따로 다시 돌려야 했다(S390) ──

test('돌리기 — 깨진 파일의 TAP을 .tmp/관련시험-실패-<시각>-<임의>/에 남기고 실패 항목에 까닭과 그 자리를 붙인다 · 통과한 판은 남기지 않고 남기지 못해도 판정은 같다', (t) => {
  const root = 저장소(t, {
    'tests/됨.test.js': "require('node:test')('됨', () => {});\n",
    'tests/깨짐.test.js': "const { test } = require('node:test'); const assert = require('node:assert');\n" +
      "test('시간 목표', (t) => { t.diagnostic('p95 missed; standalone'); assert.ok(false, 'p95가 목표를 넘었다'); });\n",
  });
  const 임시 = path.join(root, '.tmp');
  assert.equal(관련.돌리기({ root, 시험: ['tests/됨.test.js'], 자리: false }).통과함, true);
  assert.equal(fs.existsSync(임시), false, '통과한 판은 남기지 않는다');
  const r = 관련.돌리기({ root, 시험: ['tests/됨.test.js', 'tests/깨짐.test.js'], 자리: false });
  assert.equal(r.통과함, false, '판정은 그대로다');
  assert.deepEqual(r.실패.map((x) => [x.이름, x.파일, x.까닭]), [['시간 목표', 'tests/깨짐.test.js', ['p95가 목표를 넘었다', '# p95 missed; standalone']]]);
  const 자리 = r.실패[0].TAP자리;
  assert.equal(path.dirname(path.dirname(자리)), 임시, '판마다 .tmp 맨 위에 새 폴더다(tools/tmp자동정리.js가 맨 위 폴더를 하나씩 본다)');
  assert.match(path.basename(path.dirname(자리)), /^관련시험-실패-\d{8}-\d{6}-[A-Za-z0-9]{6}$/);
  assert.deepEqual(fs.readdirSync(path.dirname(자리)).sort(), ['.gitignore', '1-tests__깨짐.test.js.tap'], '깨진 파일의 TAP만 남긴다');
  assert.match(fs.readFileSync(자리, 'utf8'), /^not ok 1 - 시간 목표$/m);
  assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }), '', '.tmp/를 무시하지 않는 저장소에서도 남긴 TAP은 미추적 파일이 아니다');
  // 격리 사본처럼 곧 지울 root에서 돈 판은 실패TAP뿌리(원본 저장소)에 남긴다(tools/일꾼시험.js 격리희소시험)
  const 원본 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-관련시험-원본-'));
  t.after(() => 지우기(원본));
  const 다른 = 관련.돌리기({ root, 시험: ['tests/깨짐.test.js'], 자리: false, 실패TAP뿌리: 원본 });
  assert.equal(path.dirname(path.dirname(다른.실패[0].TAP자리)), path.join(원본, '.tmp'));
  assert.ok(fs.existsSync(다른.실패[0].TAP자리), '찍는 자리에 TAP이 있다');
  assert.equal(fs.readdirSync(임시).length, 1, '격리 사본에는 남기지 않는다');
  // 남기지 못해도 판정은 같다 — .tmp가 파일인 곳을 뿌리로 주면 TAP자리만 빠진다(Fable 설계 검토)
  const 막힌 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-관련시험-막힌-'));
  t.after(() => 지우기(막힌));
  fs.writeFileSync(path.join(막힌, '.tmp'), '폴더가 아니다\n');
  const 못남김 = 관련.돌리기({ root, 시험: ['tests/됨.test.js', 'tests/깨짐.test.js'], 자리: false, 실패TAP뿌리: 막힌 });
  const 판정칸 = (x) => ({ ...Object.fromEntries(['통과함', '시험', '통과', '실패수', '취소', '이유', '면제없음', '시간넘김'].map((k) => [k, x[k]])),
    실패: x.실패.map(({ TAP자리, ...나머지 }) => 나머지) });
  assert.deepEqual(판정칸(못남김), 판정칸(r));
  assert.equal(못남김.실패[0].TAP자리, undefined);
  assert.equal(fs.readFileSync(path.join(막힌, '.tmp'), 'utf8'), '폴더가 아니다\n');
});

test('몰이판정 — 깨진 시험마다 TAP에서 까닭 몇 줄(오류 글 · 그 시험의 # 진단)을 실패 항목에 담는다 · 까닭이 없으면 칸을 두지 않는다', () => {
  const 본문 = ['not ok 1 - 시간 목표', '  ---', "  location: 'tests/b.test.js:3:1'", "  error: 'p95 1234ms가 목표 1000ms를 넘었다'", '  expected: true', '  actual: false', '  ...',
    '# p95 missed; standalone, before cpu 12%, during cpu 20%'].join('\n');
  const r = 판정([{ 파일: 'tests/b.test.js', 끝: { 종료: 1, 신호: null }, tap: 완전보고서(본문, { pass: 0, fail: 1 }) }]);
  assert.equal(r.통과함, false);
  assert.deepEqual(r.실패, [{ 이름: '시간 목표', 위치: 'tests/b.test.js:3', 파일: 'tests/b.test.js',
    까닭: ['p95 1234ms가 목표 1000ms를 넘었다', '# p95 missed; standalone, before cpu 12%, during cpu 20%'] }]);
  // 끊긴 때 돌던 파일 TAP에 이미 찍힌 실패도 같다
  const 끊김 = 판정([{ 파일: 'tests/b.test.js', 끝: null, tap: `${본문}\n` }], { 끊김: true });
  assert.deepEqual(끊김.실패.map((x) => x.까닭), [['p95 1234ms가 목표 1000ms를 넘었다', '# p95 missed; standalone, before cpu 12%, during cpu 20%']]);
});

// 폴더 안의 모든 것을 [상대 경로, 글이나 링크 대상, 수정 시각]으로 잰다. 정션은 따라가지 않는다.
const 판찍기 = (방, 머리 = '') => fs.readdirSync(방).sort().flatMap((이름) => {
  const p = path.join(방, 이름), st = fs.lstatSync(p);
  if (st.isSymbolicLink()) return [[머리 + 이름, `→ ${fs.readlinkSync(p)}`, st.mtimeMs]];
  if (st.isDirectory()) return [[`${머리}${이름}/`, '', st.mtimeMs], ...판찍기(p, `${머리}${이름}/`)];
  return [[머리 + 이름, fs.readFileSync(p, 'utf8'), st.mtimeMs]];
});

test('실패TAP남기기 — 이번 판에 새로 만든 폴더 안에만 쓰고, .tmp에 있던 낡은 폴더 · 정션 · 하드 링크와 정션 너머는 고치지도 지우지도 않는다(GPT GA1 · GA2, 다시 GA1 · GA2)', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-실패TAP-'));
  t.after(() => 지우기(뿌리));
  const 쓰기 = (f, 글) => { fs.mkdirSync(path.dirname(path.join(뿌리, f)), { recursive: true }); fs.writeFileSync(path.join(뿌리, f), 글); };
  const 폴더 = path.join(뿌리, '몰이'), 지금 = Date.parse('2026-12-17T10:15:00');
  const 시험 = ['tests/a.test.js', 'tests/b.test.js'];
  쓰기('몰이/0.tap', 'ok 1 - 됨\n');
  쓰기('몰이/1.tap', 'not ok 1 - 깨짐\n');
  // 저장소 안 .tmp에 먼저 있던 것: 열흘 지난 앞 판 폴더, 사람이 비슷한 이름으로 둔 백업, 옛 꼴의 모음 폴더, 운영 자료를 가리키는 정션, 운영 설정과 하드 링크로 이어진 파일
  쓰기('운영백업/20261201-000000-Ab12Cd/원본.tap', '지우면 안 된다\n');
  쓰기('운영설정.txt', '덮으면 안 된다\n');
  const 낡은 = ['관련시험-실패-20261201-000000-Ab12Cd', '관련시험-실패-20261201-000000-backup', '관련시험-실패'];
  for (const 이름 of 낡은) 쓰기(`저장소/.tmp/${이름}/a.tap`, 'x\n');
  fs.linkSync(path.join(뿌리, '운영설정.txt'), path.join(뿌리, '저장소/.tmp/관련시험-실패/.gitignore'));
  fs.symlinkSync(path.join(뿌리, '운영백업'), path.join(뿌리, '저장소/.tmp/관련시험-실패-20261202-000000-Jn78Kl'), 'junction');
  for (const 이름 of 낡은) fs.utimesSync(path.join(뿌리, '저장소/.tmp', 이름), new Date(지금 - 10 * 864e5), new Date(지금 - 10 * 864e5));
  // .tmp 자체가 정션인 저장소, .tmp가 파일인 저장소, .tmp가 끊긴 정션인 저장소
  fs.mkdirSync(path.join(뿌리, '정션저장소'));
  fs.symlinkSync(path.join(뿌리, '운영백업'), path.join(뿌리, '정션저장소/.tmp'), 'junction');
  쓰기('파일저장소/.tmp', '폴더가 아니다\n');
  fs.mkdirSync(path.join(뿌리, '사라질곳'));
  fs.mkdirSync(path.join(뿌리, '끊긴저장소'));
  fs.symlinkSync(path.join(뿌리, '사라질곳'), path.join(뿌리, '끊긴저장소/.tmp'), 'junction');
  fs.rmdirSync(path.join(뿌리, '사라질곳'));
  const 판정 = { 통과함: false, 실패: [{ 이름: '깨짐', 위치: 'tests/b.test.js:1', 파일: 'tests/b.test.js' }] };
  const 앞 = 판찍기(뿌리);
  const 새폴더 = [];
  for (const 저장소자리 of ['저장소', '정션저장소', '저장소']) {
    const r = 관련.실패TAP남기기(판정, { 뿌리: path.join(뿌리, 저장소자리), 시험, 폴더, 지금 });
    assert.equal(판정.실패[0].TAP자리, undefined, '받은 판정은 고치지 않는다');
    const 자리 = r.실패[0].TAP자리, 남긴 = path.basename(path.dirname(자리));
    assert.equal(자리, path.join(뿌리, 저장소자리, '.tmp', 남긴, '1-tests__b.test.js.tap'));
    assert.match(남긴, /^관련시험-실패-20261217-101500-[A-Za-z0-9]{6}$/, '이 PC 시각');
    assert.equal(fs.readFileSync(자리, 'utf8'), 'not ok 1 - 깨짐\n');
    assert.deepEqual(fs.readdirSync(path.dirname(자리)).sort(), ['.gitignore', '1-tests__b.test.js.tap']);
    assert.equal(fs.readFileSync(path.join(path.dirname(자리), '.gitignore'), 'utf8'), '*\n');
    새폴더.push(남긴);
  }
  assert.equal(new Set(새폴더).size, 3, '같은 초에 남겨도 폴더가 겹치지 않는다');
  for (const 저장소자리 of ['파일저장소', '끊긴저장소', '없는저장소']) {
    assert.equal(관련.실패TAP남기기(판정, { 뿌리: path.join(뿌리, 저장소자리), 시험, 폴더, 지금 }), 판정, `${저장소자리}: 만들 수 없으면 판정 그대로다`);
  }
  assert.equal(fs.existsSync(path.join(뿌리, '사라질곳')), false, '끊긴 정션의 너머를 되살리지 않는다');
  assert.equal(fs.existsSync(path.join(뿌리, '없는저장소')), false, '뿌리가 없으면 뿌리를 만들지 않는다');
  const 있던것 = (판) => 판.filter(([f]) => !f.split('/').some((s) => 새폴더.includes(s)))
    .map(([f, 글, 때]) => [f, 글, ['저장소/.tmp/', '운영백업/'].includes(f) ? '새 폴더를 담은 자리' : 때]);
  assert.deepEqual(있던것(판찍기(뿌리)), 있던것(앞), '새 폴더 말고는 경로 · 글 · 링크 · 수정 시각이 그대로다');
});

test('실패TAP남기기 — / 를 바꾸면 이름이 같아지는 파일의 TAP도 따로 남기고, 한 파일을 못 베껴도 나머지는 남기며, TAP이 없거나 통과한 판은 아무것도 만들지 않는다(GPT GA3)', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-실패TAP-'));
  t.after(() => 지우기(뿌리));
  const 폴더 = path.join(뿌리, '몰이');
  fs.mkdirSync(폴더);
  const 시험 = ['tests/a/b.test.js', 'tests/폴더.test.js', 'tests/a__b.test.js', 'tests/A__b.test.js', 'tests/없음.test.js'];
  for (const 번호 of [0, 2, 3]) fs.writeFileSync(path.join(폴더, `${번호}.tap`), `not ok 1 - ${시험[번호]}\n`);
  fs.mkdirSync(path.join(폴더, '1.tap')); // 베끼다 깨지는 파일
  const 실패 = 시험.map((파일) => ({ 이름: 파일, 위치: 파일, 파일 }));
  const r = 관련.실패TAP남기기({ 통과함: false, 실패 }, { 뿌리, 시험, 폴더 });
  const 자리 = [0, 2, 3].map((번호) => r.실패[번호].TAP자리);
  assert.deepEqual(자리.map((p) => path.basename(p)), ['0-tests__a__b.test.js.tap', '2-tests__a__b.test.js.tap', '3-tests__A__b.test.js.tap']);
  assert.deepEqual(자리.map((p) => fs.readFileSync(p, 'utf8')), [0, 2, 3].map((번호) => `not ok 1 - ${시험[번호]}\n`), '앞 TAP을 덮지 않는다');
  assert.equal('TAP자리' in r.실패[1], false, '못 베낀 파일만 자리 없이 둔다');
  assert.equal('TAP자리' in r.실패[4], false, 'TAP이 없는 파일(4.tap)은 자리 없이 둔다');
  const 딴곳 = path.join(뿌리, '딴곳');
  fs.mkdirSync(딴곳);
  for (const 판정 of [{ 통과함: false, 실패: [실패[4]] }, { 통과함: true, 실패: [] }, { 통과함: false, 실패: [{ 이름: '목록 밖', 위치: '', 파일: 'tests/z.test.js' }] }]) {
    assert.equal(관련.실패TAP남기기(판정, { 뿌리: 딴곳, 시험, 폴더 }), 판정);
  }
  assert.deepEqual(fs.readdirSync(딴곳), [], '.tmp도 만들지 않는다');
});

test('실패TAP남기기 · tmp자동정리 — 남긴 폴더는 이레 넘게 조용하면 기존 정리가 옮길 후보로 고르고, 문서가 별표 무늬로 적으면 붙잡힌다(그래서 문서에는 별표를 쓰지 않는다)', (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-실패TAP-정리-'));
  t.after(() => 지우기(방));
  const 폴더 = path.join(방, '몰이'), 저장소자리 = path.join(방, '저장소');
  fs.mkdirSync(폴더);
  fs.mkdirSync(저장소자리);
  fs.writeFileSync(path.join(폴더, '0.tap'), 'not ok 1 - 깨짐\n');
  const r = 관련.실패TAP남기기({ 통과함: false, 실패: [{ 이름: '깨짐', 위치: 'tests/a.test.js', 파일: 'tests/a.test.js' }] },
    { 뿌리: 저장소자리, 시험: ['tests/a.test.js'], 폴더 });
  const 남긴 = path.basename(path.dirname(r.실패[0].TAP자리));
  const 임시 = path.join(저장소자리, '.tmp');
  for (const 이름 of ['다른-옛것-1', '다른-옛것-2']) { fs.mkdirSync(path.join(임시, 이름)); fs.writeFileSync(path.join(임시, 이름, 'a.txt'), 'x\n'); }
  const 자동 = require('../tools/tmp자동정리.js');
  const 문서 = path.join(방, '살아있는문서.md');
  const 고름 = (지금) => 자동.고르기({ 임시, 대기: path.join(방, '대기'), 먼대기: path.join(방, '먼대기'), 문서들: [문서], 장부: path.join(방, '장부.jsonl'),
    저장소: 저장소자리, 명령줄들: () => '', 지금 });
  // 관문 한 장과 현장 노트가 이 폴더를 적는 꼴
  fs.writeFileSync(문서, '깨진 파일의 TAP을 저장소의 `.tmp/관련시험-실패-<시각>-<임의>/`에 판마다 새로 남긴다.\n');
  const 이레뒤 = 고름(Date.now() + 8 * 864e5);
  assert.equal(이레뒤.멈춤, null);
  assert.deepEqual(이레뒤.옮길.map((c) => c.이름).sort(), [남긴, '다른-옛것-1', '다른-옛것-2'].sort());
  assert.deepEqual(고름(Date.now() + 864e5).옮길, [], '하루 뒤에는 아직 옮기지 않는다');
  fs.writeFileSync(문서, '깨진 파일의 TAP은 `.tmp/관련시험-실패-*`에 남는다.\n');
  const 별표 = 고름(Date.now() + 8 * 864e5);
  assert.deepEqual([별표.멈춤, 별표.지킨, 별표.옮길.map((c) => c.이름).sort()], [null, [남긴], ['다른-옛것-1', '다른-옛것-2']]);
});

test('실패글 · 남긴TAP글 — ✗ 줄 아래에 까닭 다섯까지(진단 줄이 잘리지 않게)와 → 안내 둘까지, 남긴 TAP은 같은 자리를 한 번만 셋까지 보인다', () => {
  assert.deepEqual(관련.실패글({ 이름: '잎', 위치: 'tests/a.test.js:3', 까닭: ['하나', '둘', '기대: 2 · 실제: 1', '# 진단 1', '# 진단 2', '여섯'], 안내: ['고친다', '또', '셋째'] }, '  '),
    ['  ✗ 잎 (tests/a.test.js:3)', '    하나', '    둘', '    기대: 2 · 실제: 1', '    # 진단 1', '    # 진단 2', '    → 고친다', '    → 또']);
  assert.deepEqual(관련.실패글({ 이름: 'tests/b.test.js (종료 1)', 위치: 'tests/b.test.js' }), ['    ✗ tests/b.test.js (종료 1) (tests/b.test.js)']);
  const 실패 = ['가', '가', '나', '다', '라'].map((x) => ({ 이름: x, TAP자리: `/남김/${x}.tap` }));
  assert.deepEqual(관련.남긴TAP글(실패, '  '), ['  남긴 TAP: /남김/가.tap', '  남긴 TAP: /남김/나.tap', '  남긴 TAP: /남김/다.tap', '  … 그 밖에 TAP 1개']);
  assert.deepEqual(관련.남긴TAP글([{ 이름: '자리 없음' }]), []);
});

/** 몰이 장부 글(tools/lib/관련시험몰이.cjs와 같은 꼴) — 파일마다 { 끝: { 종료, 신호 } | { 오류 } | null(끊긴 때 돌던 중), 안돌림: true }. */
function 몰이장부(파일들, { 끊김 = false, 끝 = true } = {}) {
  const 줄 = [{ 몰이판: 1, 수: 파일들.length }];
  파일들.forEach((f, 번호) => { if (f.안돌림) return; 줄.push({ 번호, 시작: true }); if (f.끝) 줄.push({ 번호, ...f.끝 }); });
  if (끊김) 줄.push({ 끊김: true });
  if (끝) 줄.push({ 끝: true });
  return 줄.map((x) => `${JSON.stringify(x)}\n`).join('');
}
const 끝남 = { 종료: 0, 신호: null };
/** 파일마다 장부 칸과 TAP 글(tap — Error면 읽다 그 오류가 난 것)을 주고 몰이판정을 부른다. 파일 이름을 안 주면 tests/f<번호>.test.js다. */
function 판정(파일들, { 끊김 = false, 끝 = true, 몰이 = { status: 0 }, 장부글, 한도ms } = {}) {
  const 시험 = 파일들.map((f, i) => f.파일 || `tests/f${i}.test.js`);
  const tap = (i) => { const 값 = 파일들[i].tap; if (값 instanceof Error) throw 값; return 값 ?? null; };
  return 관련.몰이판정({ 장부글: 장부글 === undefined ? 몰이장부(파일들, { 끊김, 끝 }) : 장부글, tap, 시험, root: null, 몰이, 한도ms });
}
const 읽기오류 = (code) => Object.assign(new Error(code), { code });

/** 돌리기를 vm에서 돌리고 몰이(spawnSync)만 흉내 낸다 — 일 파일을 읽어 장부와 TAP을 그 폴더에 쓴다. 걸린 시간은 단조 시계만 민다. */
function 몰이흉내(t, { 시험 = ['tests/a.test.js'], 한도ms = 900000, 경과 = 0, platform = process.platform, 코어, 덧 = {},
  응답 = (일) => ({ 장부: 몰이장부(일.시험.map(() => ({ 끝: 끝남 }))), tap: () => 완전보고서() }) } = {}) {
  const root = 저장소(t, {}), 파일 = require.resolve('../tools/관련시험.js');
  const 안require = require('node:module').createRequire(파일), 모듈 = { exports: {} }, calls = [];
  let monotonic = 0n;
  require('node:vm').runInNewContext(fs.readFileSync(파일, 'utf8'), {
    require: (id) => id === 'node:child_process' ? { spawnSync: (command, args, options) => {
      if (!String(args?.[0] || '').endsWith('관련시험몰이.cjs')) return spawnSync(command, args, options);
      const 일 = JSON.parse(fs.readFileSync(args[1], 'utf8'));
      calls.push({ command, args, options, 일 });
      const 답 = 응답(일);
      if (답.장부 !== null) fs.writeFileSync(path.join(일.폴더, '장부.jsonl'), 답.장부);
      일.시험.forEach((_, i) => { const 글 = 답.tap(i); if (글 !== null) fs.writeFileSync(path.join(일.폴더, `${i}.tap`), 글); });
      monotonic += BigInt(경과) * 1000000n;
      return 답.결과 || { status: 0 };
    } } : id === 'node:os' && 코어 ? { ...os, availableParallelism: () => 코어 } : 안require(id),
    module: 모듈, __dirname: path.dirname(파일), __filename: 파일,
    process: { ...process, platform, hrtime: { bigint: () => monotonic } }, Buffer, console,
  });
  return { result: 모듈.exports.돌리기({ root, 시험, 워크트리: true, 새파일: ['tests/new.test.js'], 자리: false, 한도ms, ...덧 }), calls };
}

const 완전보고서 = (본문 = 'ok 1 - case', { tests = 1, pass = 1, fail = 0, cancelled = 0, skipped = 0, todo = 0, suites = 0 } = {}) =>
  ['TAP version 13', 본문, '1..1', `# tests ${tests}`, `# suites ${suites}`, `# pass ${pass}`, `# fail ${fail}`, `# cancelled ${cancelled}`, `# skipped ${skipped}`, `# todo ${todo}`, '# duration_ms 1.25', ''].join('\n');

test('보고서 판정은 마지막 계획 뒤의 요약만 읽고 없는 수치를 0으로 만들지 않는다', () => {
  const text = 완전보고서('# tests 99\n# pass 99\n# fail 0\n# duration_ms 1\nok 1 - case', { tests: 2, pass: 0, fail: 2 });
  assert.equal(관련.보고서판정(text).상태, '완료');
  assert.equal(관련.보고서판정(text).요약.실패수, 2);
  assert.equal(관련.보고서판정(text).요약.시험, 2);
  const minimal = 완전보고서().replace(/^# (suites|skipped|todo) .*\n/gm, '');
  assert.equal(관련.보고서판정(minimal).상태, '완료');
  assert.equal(관련.보고서판정(minimal).요약.건너뜀, null);
  for (const text of [null, '', 'TAP version 13\n', '# tests 0\n', '# comment\n']) assert.equal(관련.보고서판정(text).상태, '미확인');
  assert.equal(관련.보고서판정('# tests 1\n# pass 1\n# fail 0\n# cancelled 0\n# duration_ms 1').상태, '미확인');
  assert.equal(관련.보고서판정('ok 1 - partial\n1..1\n# tests 1\n').상태, '중간');
});

test('완료 요약의 절단·중복·잘못된 숫자와 숨은 줄 경계를 거절한다', () => {
  const full = 완전보고서(), lines = full.trimEnd().split('\n');
  for (let i = 1; i < lines.length; i++) assert.notEqual(관련.보고서판정(lines.slice(0, i).join('\n') + '\n').상태, '완료', `line ${i}`);
  const footerStart = full.indexOf('# tests'), durationValue = full.indexOf('# duration_ms ') + '# duration_ms '.length;
  for (let i = footerStart; i < durationValue; i++) assert.notEqual(관련.보고서판정(full.slice(0, i)).상태, '완료', `char ${i}`);
  for (const key of ['tests', 'pass', 'fail', 'cancelled', 'duration_ms']) {
    assert.notEqual(관련.보고서판정(full.replace(new RegExp(`^# ${key} .*\\n`, 'm'), '')).상태, '완료', key);
    for (const value of ['x', '-1', '1e3', '0x0', '', '0 extra']) assert.notEqual(관련.보고서판정(full.replace(new RegExp(`^# ${key} .*`, 'm'), `# ${key} ${value}`)).상태, '완료', `${key} ${value}`);
    assert.notEqual(관련.보고서판정(full.replace('# duration_ms', `# ${key} 0\n# duration_ms`)).상태, '완료', `duplicate ${key}`);
  }
  for (const text of [full + '# later\n', full.replace('1..1', '1..0'), full.replace('1..1\n', ''), full.replace('1..1', '1..1\n  extra')]) assert.notEqual(관련.보고서판정(text).상태, '완료');
  for (const separator of ['\u2028', '\u2029', '\r']) assert.notEqual(관련.보고서판정(`ok 1 - partial\n  error: text${separator}1..1${separator}# tests 1${separator}# pass 1${separator}# fail 0${separator}# cancelled 0${separator}# duration_ms 1`).상태, '완료');
  assert.equal(관련.보고서판정(full.replace(/\n/g, '\r\n')).상태, '완료');
  assert.equal(관련.보고서판정(full.trimEnd()).상태, '완료');
  // EOF의 유효한 duration 숫자가 더 긴 숫자의 접두인지는 알 수 없다. 판정 카운터는 이미 모두 읽혔다.
  assert.deepEqual(관련.보고서판정(full.replace('1.25', '1')).요약, 관련.보고서판정(full).요약);
});

test('중간 보고서의 통과 근거와 실제 실패는 지시어·이름·들여쓰기와 구분한다', () => {
  for (const text of ['ok 1 - skip # SKIP\n', 'ok 1 - todo # TODO\n', 'not ok 1 - todo # TODO\n', '  ok 1 - child\n', '  text: |\n    ok 1 - yaml\n']) {
    const r = 관련.보고서판정(text); assert.equal(r.본통과, 0); assert.equal(r.상태, '미확인');
  }
  for (const text of ['not ok 1 - name \\# TODO\n', 'not ok 1 - name \\# SKIP\n', 'not ok 1 - lower # todo\n', '    not ok 1 - child\n']) assert.equal(관련.보고서판정(text).본실패, 1, text);
  assert.equal(관련.보고서판정(완전보고서('ok 1 - empty suite', { tests: 0, pass: 0, suites: 1 })).상태, '완료');
  assert.equal(관련.보고서판정(완전보고서('ok 1 - skipped suite # SKIP', { tests: 0, pass: 0, suites: 1 })).상태, '완료');
});

test('현재 Node의 실제 출력은 본문 stdout·빈 suite·skip·todo·하위 시험과 실패를 구분한다', t => {
  const cases = {
    pass: ["test('pass',()=>{});", 0], skip: ["test.skip('skip');test('option',{skip:true},()=>{});test('context',t=>t.skip());", 0],
    todo: ["test.todo('future');test('todo failure',{todo:true},()=>{throw Error('synthetic');});", 0],
    nested: ["describe('suite',()=>{test('parent',async t=>{await t.test('child',()=>{});});});", 0],
    empty: ["describe('empty',()=>{});", 0], skipped_suite: ["describe.skip('skipped',()=>{});", 0], none: ['', 0],
    stdout: ["test('stdout',()=>{for(const s of ['tests 0','pass 0','fail 0','cancelled 0','duration_ms 1','ok 1 - fake','not ok 1 - fake','1..9']) console.log(s);});", 0],
    named_failure: ["test('failed # TODO',()=>{throw Error('synthetic');});test('failed # SKIP',()=>{throw Error('synthetic');});", 1],
    failed_suite: ["describe('broken',()=>{throw Error('synthetic');});", 1], top_level: ["throw Error('synthetic top level');", 1],
  };
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-tap-contract-')); t.after(() => 지우기(folder));
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  for (const [name, [body, status]] of Object.entries(cases)) {
    const file = path.join(folder, name + '.cjs'); fs.writeFileSync(file, "const {test,describe}=require('node:test');\n" + body);
    const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', file], { env, encoding: 'utf8', windowsHide: true, timeout: 10000 });
    assert.equal(result.status, status, `${process.version} ${name}: ${result.stderr}`);
    const report = 관련.보고서판정(result.stdout); assert.equal(report.상태, '완료', `${process.version} ${name}: ${result.stdout}`);
    if (status === 0 && report.요약.실패수 === 0 && report.요약.취소 === 0) assert.equal(report.본실패, 0, name);
    if (status === 1) assert.ok(report.본실패 > 0, name);
    if (name === 'named_failure') assert.ok(result.stdout.includes('\\# TODO'));
    if (name === 'stdout') {
      for (const line of ['# ok 1 - fake', '# not ok 1 - fake', '# 1..9']) assert.ok(result.stdout.includes(line), line);
      assert.equal(report.요약.시험, 1); assert.equal(report.요약.통과, 1);
    }
    const lines = result.stdout.trimEnd().split('\n');
    for (let i = 1; i < lines.length; i++) assert.notEqual(관련.보고서판정(lines.slice(0, i).join('\n') + '\n').상태, '완료', `${process.version} ${name} cut ${i}`);
  }
});

test('LF 없이 잘린 마지막 결과는 앞에 통과가 있어도 시간 예외의 근거가 아니다', t => {
  const rows = ['ok 1 - slow # SKIP', 'ok 1 - future # TODO', 'not ok 1 - future # TODO', 'not ok 1 - broken'];
  for (const row of rows) for (let i = 1; i <= row.length; i++) {
    const report = 관련.보고서판정('ok 9 - finished\n' + row.slice(0, i));
    assert.equal(report.상태, '미확인', row.slice(0, i));
    assert.match(report.까닭, /마지막 줄이 끝나지 않았다/);
  }
  // 끊긴 때 돌던 파일의 TAP — 앞에 통과로 끝난 파일이 있어도 막는다.
  for (const tail of ['ok 1 - slow # SK', 'ok 1 - future # TO', 'ok 1 - slow', 'not ok 1 - broken', 'ok 1 - done\r']) {
    for (const 앞통과 of [false, true]) {
      const 돌던 = { 끝: null, tap: 'ok 9 - finished\n' + tail };
      const r = 판정(앞통과 ? [{ 끝: 끝남, tap: 완전보고서() }, 돌던] : [돌던, { 안돌림: true }], { 끊김: true });
      assert.equal(r.통과함, false);
      assert.equal(관련.시간만넘김(r), false, `${앞통과}: ${tail}`);
      assert.match(r.TAP오류, /마지막 줄이 끝나지 않았다/);
    }
  }
});

test('YAML 진단 안의 결과 문구와 깊은 닫힘은 실제 실패로 세지 않는다', t => {
  const diagnostic = 'not ok 1 - todo # TODO\n  ---\n  error: |-\n    not ok 9 - text\n    ...\n      ...\n    ---\n    ok 8 - text\n    # Subtest: text\n    1..9\n  ...';
  const full = 완전보고서(diagnostic, { pass: 0, todo: 1 });
  const report = 관련.보고서판정(full);
  assert.equal(report.상태, '완료'); assert.equal(report.본실패, 0);
  const good = 판정([{ 파일: 'tests/todo.test.js', 끝: 끝남, tap: full }]);
  assert.equal(good.통과함, true); assert.equal(good.실패.length, 0);
  const failed = 관련.보고서판정(diagnostic + '\n    not ok 2 - real\n');
  assert.equal(failed.본실패, 1);
  const open = 'ok 1 - finished\nnot ok 2 - todo # TODO\n  ---\n  error: |-\n    not ok 9 - text\n';
  assert.equal(관련.보고서판정(open).본실패, 0);
  assert.notEqual(관련.보고서판정(완전보고서(open)).상태, '완료', '열린 진단 뒤의 계획과 요약을 완료로 세지 않는다');
  const timed = 판정([{ 파일: 'tests/fail.test.js', 끝: null, tap: diagnostic + '\nnot ok 2 - real \\# TODO\n' }], { 끊김: true });
  assert.equal(관련.시간만넘김(timed), false);
  assert.ok(timed.실패.length && timed.실패.every((x) => x.파일 === 'tests/fail.test.js'), JSON.stringify(timed.실패));
});

test('CRLF를 정규화해도 LF 없이 남은 CR 꼬리를 지우지 않는다', t => {
  const full = 완전보고서().replace(/\n/g, '\r\n');
  assert.equal(관련.보고서판정(full).상태, '완료');
  for (let i = 1; i < full.length; i++) if (full[i - 1] === '\r') {
    assert.equal(관련.보고서판정(full.slice(0, i)).상태, '미확인', `CR cut ${i}`);
  }
  for (const tail of ['\r', '\r\r']) for (const 앞통과 of [false, true]) {
    const 돌던 = { 끝: null, tap: 'ok 1 - finished\r\n' + tail };
    const r = 판정(앞통과 ? [{ 끝: 끝남, tap: 완전보고서() }, 돌던] : [돌던], { 끊김: true });
    assert.equal(관련.시간만넘김(r), false, `${앞통과}: ${JSON.stringify(tail)}`);
    assert.match(r.TAP오류, /마지막 줄이 끝나지 않았다/);
  }
});

test('몰이판정 — 끝난 파일은 종료 0과 깨끗한 완료 TAP일 때만 통과고, 종료 · 신호 · 띄우기 오류 · 모자란 TAP은 그 파일의 깨짐이다', () => {
  // 끝난시험: 장부에 끝이 적히고 TAP을 읽은 파일 — 희소 기록 확정은 이 파일만 한다(12-07 설계 검토 P1-②)
  assert.deepEqual(판정([{ 끝: 끝남, tap: 완전보고서() }]), { 시험: 1, 통과: 1, 실패수: 0, 취소: 0, 건너뜀: 0, 할일: 0, 실패: [], 통과함: true, 끝난시험: ['tests/f0.test.js'] });
  for (const [끝, tap, 까닭] of [
    [끝남, 'ok 1 - case\n1..1\n# tests 1\n', /TAP 완료 요약이 없다/], [끝남, null, /TAP이 없다/], [끝남, 읽기오류('EACCES'), /TAP을 읽지 못했다 \(EACCES\)/],
    [끝남, '', /TAP에 확인한 시험 결과가 없다/],
    [끝남, 완전보고서('ok 1 - case', { pass: 0, cancelled: 1 }), /TAP에 실패나 취소가 있다/],
    [{ 종료: 9, 신호: null }, null, /종료 9/], [{ 종료: 1, 신호: null }, 완전보고서('ok 1 - case', { pass: 0, fail: 1 }), /종료 1/],
    [{ 종료: null, 신호: 'SIGKILL' }, 완전보고서(), /신호 SIGKILL/], [{ 오류: 'ENOENT' }, 완전보고서(), /띄우지 못함 ENOENT/],
  ]) {
    const r = 판정([{ 파일: 'tests/one.test.js', 끝, tap }]);
    assert.equal(r.통과함, false, String(tap)); assert.equal(관련.시간만넘김(r), false);
    assert.deepEqual(r.실패.map((x) => x.파일), ['tests/one.test.js']);
    assert.match(r.실패[0].이름, 까닭, String(tap)); assert.match(r.이유, 까닭);
    assert.equal(r.실패[0].기록없음, true, 'TAP에 실패 줄 없이 지어낸 항목이다 — 공용 작업본 면제가 보지 않는다');
    // 끝난 파일의 TAP이 없거나 읽다 오류가 나면 기록을 믿을 수 없다(3회차 GPT GA2).
    if (tap === null || tap instanceof Error) assert.match(r.TAP오류, /tests\/one\.test\.js TAP(이 없다|을 읽지 못했다)/, String(tap));
  }
});

test('몰이판정 — 끝난 파일 TAP의 실패는 이름 · 위치를 그대로 두고 파일은 그 시험 파일로 둔다 · 파일마다 요약을 더한다', () => {
  const 깨짐 = 완전보고서("not ok 1 - 잎\n  ---\n  location: 'tests/lib/도우미.js:3:5'\n  ...", { tests: 3, pass: 2, fail: 1 });
  const r = 판정([{ 파일: 'tests/a.test.js', 끝: 끝남, tap: 완전보고서('ok 1 - case', { tests: 3, pass: 3 }) },
    { 파일: 'tests/b.test.js', 끝: { 종료: 1, 신호: null }, tap: 깨짐 }]);
  assert.equal(r.통과함, false); assert.equal(r.시험, 6); assert.equal(r.통과, 5); assert.equal(r.실패수, 1);
  assert.deepEqual(r.실패, [{ 이름: '잎', 위치: 'tests/lib/도우미.js:3', 파일: 'tests/b.test.js' }]);
  assert.equal(r.이유, undefined, 'TAP에 실패가 있으면 덧붙일 까닭이 없다');
  // 이름에 「# TODO」가 든 실제 실패(Node는 \# 로 적는다) — 공통 파서가 이름을 못 뽑아도 TAP에 찍힌 실패라 기록없음이 아니다(4회차 GPT GA1).
  for (const 끝 of [{ 종료: 1, 신호: null }, null]) {
    const 이름만 = 판정([{ 파일: 'tests/t.test.js', 끝, tap: 완전보고서("not ok 1 - failed \\# TODO\n  ---\n  location: 'tests/t.test.js:2:1'\n  ...", { pass: 0, fail: 1 }) }], { 끊김: !끝 });
    assert.equal(이름만.통과함, false); assert.equal(관련.시간만넘김(이름만), false);
    assert.deepEqual(이름만.실패.map((x) => [x.파일, x.기록없음]), [['tests/t.test.js', undefined]], JSON.stringify(이름만.실패));
  }
});

test('몰이판정 — 끊긴 실행은 먼저 끝난 파일의 실패와 돌던 파일 TAP에 찍힌 실패로 막고, 확인한 것이 있으면서 실패가 없으면 시간만 넘김이다', () => {
  const 통과 = { 끝: 끝남, tap: 완전보고서() };
  const 됨 = 판정([통과, { 끝: null, tap: 'TAP version 13\nok 1 - done\n' }, { 안돌림: true }], { 끊김: true });
  assert.equal(됨.시간넘김, true); assert.equal(관련.시간만넘김(됨), true, JSON.stringify(됨));
  assert.deepEqual(됨.못봄, { 돌던중: 1, 안돌림: 1 }); assert.equal(됨.통과, 1, '완료 요약이 없는 파일의 통과 수는 만들어 더하지 않는다');
  assert.equal(됨.이유, '15분 안에 끝나지 않았다 · 끝까지 못 본 파일 2개(돌던 중 1 · 안 돌림 1)');
  // 돌던 파일만 있고 그 TAP의 통과 줄이 하나라도 있으면 확인한 것이다. 끝까지 나온 깨끗한 TAP도 같다.
  for (const tap of ['ok 1 - done\n', 완전보고서()]) assert.equal(관련.시간만넘김(판정([{ 끝: null, tap }], { 끊김: true })), true, tap);
  // 확인한 것이 없으면 막는다 — 빈 TAP · 머리만 · 건너뜀 · TODO · 하위 시험 · YAML 안의 결과.
  for (const tap of [null, '', 'TAP version 13\n', '# tests 0\n', 'ok 1 - skip # SKIP\n', 'ok 1 - todo # TODO\n', '  ok 1 - child\n', '  value: |\n    ok 1 - yaml\n']) {
    const r = 판정([{ 끝: null, tap }], { 끊김: true });
    assert.equal(관련.시간만넘김(r), false, String(tap)); assert.equal(r.TAP오류, '한도 안에 확인한 시험 결과가 없다');
  }
  // 이미 찍힌 실패 · 끝까지 나온 TAP의 실패 · 취소 · 먼저 끝난 파일의 깨짐은 막는다.
  for (const 파일들 of [
    [{ 파일: 'tests/a.test.js', 끝: null, tap: "ok 1 - done\nnot ok 2 - 깨짐\n  ---\n  location: 'tests/a.test.js:3:1'\n  ...\n" }],
    [{ 파일: 'tests/a.test.js', 끝: null, tap: 'not ok 1 - name \\# TODO\n' }],
    [{ 파일: 'tests/a.test.js', 끝: null, tap: 완전보고서('ok 1 - case', { pass: 0, fail: 1 }) }],
    [{ 파일: 'tests/a.test.js', 끝: null, tap: 완전보고서('ok 1 - case', { pass: 0, cancelled: 1 }) }],
    [{ 파일: 'tests/a.test.js', 끝: { 종료: 1, 신호: null }, tap: 완전보고서('not ok 1 - suite', { tests: 0, pass: 0, suites: 1 }) }, { 끝: null, tap: 'ok 1 - done\n' }],
  ]) {
    const r = 판정(파일들, { 끊김: true });
    assert.equal(관련.시간만넘김(r), false, JSON.stringify(파일들));
    assert.ok(r.실패.length && r.실패.every((x) => x.파일 === 'tests/a.test.js'), JSON.stringify(r.실패));
  }
  // 완료 요약이 다 나오기 전의 실패 · 취소 단서도 깨짐이다(3회차 GPT GA3).
  for (const 줄 of ['# fail 1', '# cancelled 1']) {
    const r = 판정([통과, { 파일: 'tests/a.test.js', 끝: null, tap: `ok 1 - done\n1..1\n# tests 1\n# pass 0\n${줄}\n` }], { 끊김: true });
    assert.equal(관련.시간만넘김(r), false, 줄); assert.deepEqual(r.실패.map((x) => x.파일), ['tests/a.test.js'], 줄);
  }
  // 돌던 파일 TAP이 LF로 끝나지 않으면 실패가 보였어도 믿을 수 없다 — 진단 도중 · 마지막 duration 줄(3회차 GPT GA4).
  for (const tap of ["ok 1 - done\nnot ok 2 - 깨짐\n  ---\n  location: 'tests/a.test.js:3:1'\n  error: |-\n    펑", 완전보고서().trimEnd()]) {
    const r = 판정([통과, { 파일: 'tests/a.test.js', 끝: null, tap }], { 끊김: true });
    assert.equal(관련.시간만넘김(r), false, tap); assert.match(r.TAP오류, /tests\/a\.test\.js TAP 마지막 줄이 끝나지 않았다/, tap);
  }
  // 돌던 파일의 TAP이 아직 없으면(ENOENT) 못 봄이지만, 읽다 다른 오류가 나면 믿을 수 없다(3회차 GPT GA2).
  assert.equal(관련.시간만넘김(판정([통과, { 끝: null, tap: null }], { 끊김: true })), true);
  const 읽다오류 = 판정([통과, { 파일: 'tests/a.test.js', 끝: null, tap: 읽기오류('EACCES') }], { 끊김: true });
  assert.equal(관련.시간만넘김(읽다오류), false); assert.match(읽다오류.TAP오류, /tests\/a\.test\.js TAP을 읽지 못했다 \(EACCES\)/);
  // 몰이가 멈춰 바깥 한도(ETIMEDOUT)로 끝났어도 시간 넘김이다.
  const 멈춤 = 판정([통과], { 끝: false, 몰이: { status: null, error: { code: 'ETIMEDOUT' } } });
  assert.equal(멈춤.시간넘김, true); assert.equal(관련.시간만넘김(멈춤), true);
});

test('몰이판정 — 찾는 판만으로 끝난 파일(찾기만)은 끝난 파일이지만 확인한 시험 결과로 세지 않아, 다른 파일이 결과 없이 한도에 끊겼으면 막는다(새 사슬 1회차 GPT GB1)', () => {
  const 찾는판 = 완전보고서('1..0\n# Subtest: tests/a.test.js\nok 1 - tests/a.test.js');
  for (const [찾기만, 시간만] of [[true, false], [false, true]]) {
    const r = 판정([{ 파일: 'tests/a.test.js', 끝: { ...끝남, 이름만: true, ...(찾기만 ? { 찾기만: true } : {}) }, tap: 찾는판 }, { 파일: 'tests/b.test.js', 끝: null, tap: 'TAP version 13\n' }],
      { 끊김: true });
    assert.equal(관련.시간만넘김(r), 시간만, JSON.stringify(r));
    assert.deepEqual(r.끝난시험, ['tests/a.test.js'], '찾는 판만으로 끝난 파일도 끝난 파일이다');
    if (찾기만) assert.equal(r.TAP오류, '한도 안에 확인한 시험 결과가 없다');
  }
});

test('몰이판정 — 장부가 없거나 깨졌거나 몰이가 끝나지 않고 죽었으면 막는다', () => {
  const 하나 = [{ 끝: 끝남, tap: 완전보고서() }];
  for (const [장부글, 까닭] of [[null, /장부가 없다/], ['', /머리 줄이 없다/], ['{"몰이판":1,"수":2}\n', /머리 줄이 없다/], ['{"몰이판":2,"수":1}\n', /머리 줄이 없다/],
    [몰이장부(하나).slice(0, -1), /마지막 줄이 끝나지 않았다/], [`${몰이장부(하나)}{"번호":0\n`, /읽을 수 없는 줄/], [`${몰이장부(하나)}[1]\n`, /읽을 수 없는 줄/],
    ['{"몰이판":1,"수":1}\n{"번호":5,"시작":true}\n', /차례에 맞지 않는다/], ['{"몰이판":1,"수":1}\n{"번호":0,"종료":0}\n', /차례에 맞지 않는다/],
    [`${몰이장부(하나)}{"번호":0,"종료":0}\n`, /차례에 맞지 않는다/], ['{"몰이판":1,"수":1}\n{"번호":0,"시작":true}\n{"번호":0,"시작":true}\n', /차례에 맞지 않는다/],
    // 끝 뒤의 줄 · 끊김 뒤의 끝 아닌 줄(3회차 GPT GA7).
    ['{"몰이판":1,"수":1}\n{"끝":true}\n{"번호":0,"시작":true}\n{"번호":0,"종료":0,"신호":null}\n', /차례에 맞지 않는다/],
    ['{"몰이판":1,"수":1}\n{"번호":0,"시작":true}\n{"끊김":true}\n{"번호":0,"종료":0,"신호":null}\n{"끝":true}\n', /차례에 맞지 않는다/],
    ['{"몰이판":1,"수":1}\n{"번호":0,"시작":true}\n{"끊김":true}\n{"끊김":true}\n{"끝":true}\n', /차례에 맞지 않는다/]]) {
    for (const 몰이 of [{ status: 0 }, { status: null, error: { code: 'ETIMEDOUT' } }]) {
      const r = 판정(하나, { 장부글, 몰이 });
      assert.equal(r.통과함, false, String(장부글)); assert.equal(관련.시간만넘김(r), false, String(장부글)); assert.match(r.TAP오류, 까닭, String(장부글));
    }
  }
  const 죽음 = 판정([{ 끝: 끝남, tap: 완전보고서() }, { 끝: null }], { 끝: false, 몰이: { status: 1, stderr: 'Error: 펑\n    at 어딘가' } });
  assert.equal(죽음.통과함, false); assert.equal(관련.시간만넘김(죽음), false);
  assert.match(죽음.이유, /^관련 시험 몰이가 끝나지 않고 죽었다 \(종료 1: Error: 펑\)/);
  const 끝없음 = 판정(하나, { 끝: false, 몰이: { status: 0 } });
  assert.equal(끝없음.통과함, false); assert.match(끝없음.이유, /몰이가 끝나지 않고 죽었다/);
  const 못띄움 = 판정(하나, { 장부글: null, 몰이: { status: null, error: { code: 'ENOENT' } } });
  assert.equal(못띄움.통과함, false); assert.match(못띄움.이유, /관련 시험 몰이 실행 실패 \(ENOENT\).*장부가 없다/);
});

test('돌리기 — 몰이에 시험 목록 · 개별 한도 · 동시 수를 일 파일로 넘기고, 환경 · 전체 한도 · 걸린 초를 지킨 뒤 임시 폴더를 지운다', (t) => {
  const 긴목록 = Array.from({ length: 700 }, (_, i) => `tests/공백 있는 경로/${'검사대상'.repeat(9)}-${i}.test.js`);
  const { result, calls } = 몰이흉내(t, { 시험: 긴목록, 경과: 895000 });
  assert.equal(calls.length, 1, '몰이 한 번에 모든 파일을 넘긴다 — 명령 길이 한도와 상관없다');
  const [{ command, args, options, 일 }] = calls;
  assert.equal(command, process.execPath); assert.equal(args[0], path.join(__dirname, '..', 'tools', 'lib', '관련시험몰이.cjs'));
  assert.deepEqual(일.시험, 긴목록); assert.deepEqual(일.고정, ['--test', '--test-timeout=120000', '--test-reporter=tap']);
  assert.ok(일.동시 >= 2); assert.equal(일.한도ms, 900000);
  assert.equal(options.timeout, 930000, '몰이가 멈추면 30초 뒤 끝낸다');
  assert.equal(options.env.CI, '1'); assert.equal(options.env.SYNK_새파일, '["tests/new.test.js"]'); assert.equal(options.env.NODE_TEST_CONTEXT, undefined);
  assert.equal(result.통과함, true, JSON.stringify(result).slice(0, 300)); assert.equal(result.시험, 700); assert.equal(result.초, 895, '걸린 초는 단조 시계로 센다');
  assert.ok(!fs.existsSync(일.폴더), '임시 폴더를 지운다');
  assert.equal(몰이흉내(t, { 한도ms: 0 }).calls[0].options.timeout, 0, '한도 0은 전체 제한 없이 돈다');
  const 없음 = 몰이흉내(t, { 응답: () => ({ 장부: null, tap: () => null, 결과: { status: 2, stderr: '펑' } }) }).result;
  assert.equal(없음.통과함, false); assert.match(없음.TAP오류, /장부가 없다/);
});

test('기본 실행 한도 — 자리 줄에 서는 이 PC 몫은 30분, 줄에 서지 않는 판(자리: false · SYNK_관련시험_자리=끔)은 그대로 15분이다(12-19)', (t) => {
  const 옛 = process.env.SYNK_관련시험_자리;
  t.after(() => { if (옛 === undefined) delete process.env.SYNK_관련시험_자리; else process.env.SYNK_관련시험_자리 = 옛; });
  const 본 = (자리) => { const { 일, options } = 몰이흉내(t, { platform: 'linux', 덧: { 한도ms: undefined, 자리 } }).calls[0]; return [일.한도ms, options.timeout]; };
  delete process.env.SYNK_관련시험_자리;
  assert.deepEqual(본({ 폴더: path.join(저장소(t, {}), '자리') }), [30 * 60e3, 30 * 60e3 + 30e3]);
  assert.deepEqual(본(false), [15 * 60e3, 15 * 60e3 + 30e3], '운영 사본의 장부 올리기와 서버와의 대조가 이 길이다');
  process.env.SYNK_관련시험_자리 = '끔';
  assert.deepEqual(본(undefined), [15 * 60e3, 15 * 60e3 + 30e3]);
});

test('Windows에서만 묶음당 최대 네 파일을 돌리고 작은 PC와 Linux 일꾼의 병렬 수는 유지한다', (t) => {
  for (const [platform, 코어, 기대] of [['win32', 24, 4], ['win32', 9, 3], ['win32', 2, 2], ['linux', 24, 8]]) {
    const { calls } = 몰이흉내(t, { platform, 코어 });
    assert.equal(calls[0].일.동시, 기대, platform + ' ' + 코어);
  }
});

test('Windows 묶음의 WAL과 기억 시간 측정은 먼저 혼자 돌고 실패와 TAP 번호를 보존한다', async t => {
  const { 몰기 } = require('../tools/lib/관련시험몰이.cjs');
  const { EventEmitter } = require('node:events');
  const 대상 = 'tests/cortex-wave3c-wal-and-memory.test.mjs';
  const 시험 = ['tests/a.test.js', 'tests/b.test.js', 대상, 'tests/c.test.js'];
  const 이전 = process.env.SYNK_LOCAL_TEST_CONCURRENCY;
  process.env.SYNK_LOCAL_TEST_CONCURRENCY = '4';
  t.after(() => {
    if (이전 === undefined) delete process.env.SYNK_LOCAL_TEST_CONCURRENCY;
    else process.env.SYNK_LOCAL_TEST_CONCURRENCY = 이전;
  });
  async function 재기(platform, 동시, 경로 = 대상, 오류 = false, 사본 = false) {
    const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-timed-'));
    t.after(() => 지우기(폴더));
    const 파일 = 시험.map(x => x === 대상 ? 경로 : x);
    if (사본) 파일[1] = path.resolve('tests/cortex-wave8b-warmpool.test.mjs');
    const 시작 = [], 실행중 = new Set();
    const 고정 = ['--test', '--test-reporter=tap'];
    const 띄우기 = (_, args) => {
      const i = 파일.indexOf(args.at(-1));
      시작.push([i, 실행중.size]);
      assert.deepEqual(args, [...고정, '--test-reporter-destination=' + path.join(폴더, i + '.tap'), 파일[i]]);
      if (오류 && i === 2) throw Object.assign(Error('spawn'), { code:'EACCES' });
      const child = new EventEmitter();
      실행중.add(i);
      setImmediate(() => { 실행중.delete(i); child.emit('close', i === 2 ? 1 : 0, null); });
      return child;
    };
    await 몰기({ 시험: 파일, 동시, 한도ms: 0, 폴더, 고정 }, { 띄우기, platform });
    const 기록 = fs.readFileSync(path.join(폴더, '장부.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
    assert.deepEqual(기록.filter(x => x.종료 === 0).map(x => x.번호).sort(), [0,1,3]);
    assert.deepEqual(기록.filter(x => x.번호 === 2 && !x.시작), [오류 ? { 번호:2, 오류:'EACCES' } : { 번호:2, 종료:1, 신호:null }]);
    assert.deepEqual(기록.at(-1), { 끝:true });
    return 시작;
  }
  assert.deepEqual(await 재기('win32', 4), [[2,0],[0,0],[1,1],[3,2]]);
  assert.deepEqual(await 재기('win32', 4, 대상, false, true), [[1,0],[2,0],[0,0],[3,1]]);
  assert.deepEqual(await 재기('win32', 4, 대상.replace('/', '\\'), true), [[2,0],[0,0],[1,1],[3,2]]);
  assert.deepEqual(await 재기('linux', 4), [[0,0],[1,1],[2,2],[3,3]]);
  assert.deepEqual(await 재기('win32', 1), [[0,0],[1,0],[2,0],[3,0]]);
});

test('몰이 — 크기순이면(일꾼 서버) 큰 시험 파일부터 띄우고 장부와 TAP 번호는 그대로 둔다(12-15)', async (t) => {
  const { 몰기 } = require('../tools/lib/관련시험몰이.cjs');
  const { EventEmitter } = require('node:events');
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-크기순-'));
  t.after(() => 지우기(폴더));
  const 파일 = [['작음', 10], ['큼', 3000], ['없음', null], ['중간', 500]].map(([이름, 크기]) => {
    const p = path.join(폴더, `${이름}.test.js`);
    if (크기 !== null) fs.writeFileSync(p, 'x'.repeat(크기));
    return p;
  });
  const 재기 = async (크기순) => {
    const 일폴더 = fs.mkdtempSync(path.join(폴더, '일-')), 시작 = [];
    const 띄우기 = (_, args) => { 시작.push(파일.indexOf(args.at(-1))); const c = new EventEmitter(); setImmediate(() => c.emit('close', 0, null)); return c; };
    await 몰기({ 시험: 파일, 동시: 1, 한도ms: 0, 폴더: 일폴더, 고정: ['--test'], ...(크기순 ? { 크기순 } : {}) }, { 띄우기, platform: 'linux' });
    const 장부 = fs.readFileSync(path.join(일폴더, '장부.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(장부.filter((x) => x.종료 === 0).map((x) => x.번호), 시작, '장부는 띄운 차례대로 원래 번호를 쓴다');
    return 시작;
  };
  assert.deepEqual(await 재기(true), [1, 3, 0, 2], '못 읽는 파일은 0바이트로 보고 맨 뒤에 둔다');
  assert.deepEqual(await 재기(false), [0, 1, 2, 3], '이 PC는 받은 차례(이PC몫이 꼭 볼 것부터 정한 차례)를 그대로 쓴다');
});

test('몰이 — 동시 수만큼 띄우고, 한도에 끊김을 먼저 적은 뒤 SIGKILL하며 그 뒤에 끝난 것은 적지 않는다 · 한도 0은 끊지 않는다 · 띄우기 오류를 적는다', async (t) => {
  const { 몰기, 자식명령 } = require('../tools/lib/관련시험몰이.cjs');
  const { EventEmitter } = require('node:events');
  const 장부 = (폴더) => fs.readFileSync(path.join(폴더, '장부.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const 새폴더 = () => { const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-몰이-')); t.after(() => 지우기(폴더)); return 폴더; };
  const 고정 = ['--test', '--test-timeout=120000', '--test-reporter=tap'], 시험 = ['tests/a.test.js', 'tests/b.test.js', 'tests/c.test.js'];
  const 띄움 = [];
  const 가짜 = () => { const c = new EventEmitter(); c.죽임 = []; c.kill = (s) => { c.죽임.push(s); setImmediate(() => c.emit('close', 1, null)); return true; }; 띄움.push(c); return c; };
  const 일 = { 시험, 동시: 2, 한도ms: 300, 폴더: 새폴더(), 고정 };
  const 끝 = 몰기(일, { 띄우기: 가짜, 끝기다림ms: 1000 });
  assert.equal(띄움.length, 2, '동시 수만큼만 띄운다');
  띄움[0].emit('close', 0, null);
  assert.equal(띄움.length, 3, '하나가 끝나면 다음을 띄운다');
  await 끝;
  assert.deepEqual(장부(일.폴더), [{ 몰이판: 1, 수: 3 }, { 번호: 0, 시작: true }, { 번호: 1, 시작: true }, { 번호: 0, 종료: 0, 신호: null }, { 번호: 2, 시작: true }, { 끊김: true }, { 끝: true }]);
  assert.deepEqual(띄움.map((c) => c.죽임), [[], ['SIGKILL'], ['SIGKILL']]);
  assert.deepEqual(자식명령(일, 1), [...고정, `--test-reporter-destination=${path.join(일.폴더, '1.tap')}`, 'tests/b.test.js'], '개별 한도는 시험 파일보다 앞이다');
  assert.deepEqual(자식명령(일, 1, [], ['/^(?:나)$/']), [...고정, '--test-skip-pattern=/^(?:나)$/', `--test-reporter-destination=${path.join(일.폴더, '1.tap')}`, 'tests/b.test.js'],
    '빼고 돌기(12-17)도 시험 파일보다 앞이다');
  const 영 = { 시험, 동시: 2, 한도ms: 0, 폴더: 새폴더(), 고정 };
  await 몰기(영, { 띄우기: () => { const c = new EventEmitter(); c.kill = () => assert.fail('한도 0은 끊지 않는다'); setTimeout(() => c.emit('close', 0, null), 20); return c; } });
  assert.ok(!장부(영.폴더).some((x) => x.끊김)); assert.equal(장부(영.폴더).filter((x) => x.종료 === 0).length, 3);
  const 오류 = { 시험: 시험.slice(0, 2), 동시: 2, 한도ms: 0, 폴더: 새폴더(), 고정 };
  let 번째 = 0;
  await 몰기(오류, { 띄우기: () => {
    if (번째++ === 0) throw Object.assign(new Error('못 띄움'), { code: 'EACCES' });
    const c = new EventEmitter(); setImmediate(() => { c.emit('error', Object.assign(new Error('없음'), { code: 'ENOENT' })); c.emit('close', -2, null); }); return c;
  } });
  assert.deepEqual(장부(오류.폴더).filter((x) => x.오류).map((x) => [x.번호, x.오류]), [[0, 'EACCES'], [1, 'ENOENT']]);
  // 무늬가 든 명령줄을 띄우지 못하면(Windows ENAMETOOLONG) 파일 전체를 띄워 그 결과를 적고, 그것도 못 띄우면 오류를 적는다(12-17 · GPT GA4)
  const 긴 = { 시험, 동시: 3, 한도ms: 0, 폴더: 새폴더(), 고정, 무늬: { 0: ['/^가$/'] }, 빼고: { 1: { 뺄: '/^(?:나)$/', 볼: [] }, 2: { 뺄: '/^(?:다)$/', 볼: [] } } }, 부름 = [];
  await 몰기(긴, { 띄우기: (_, args) => {
    const 좁힘 = args.some((x) => /^--test-(?:name|skip)-pattern=/.test(x));
    부름.push([args.at(-1), 좁힘]);
    if (좁힘 || args.at(-1) === 시험[2]) throw Object.assign(new Error('명령줄이 길다'), { code: 'ENAMETOOLONG' });
    const c = new EventEmitter(); setImmediate(() => c.emit('close', 0, null)); return c;
  } });
  assert.deepEqual(부름, 시험.flatMap((x) => [[x, true], [x, false]]));
  assert.deepEqual(장부(긴.폴더).filter((x) => x.번호 !== undefined && !x.시작), [{ 번호: 2, 오류: 'ENAMETOOLONG' }, { 번호: 0, 종료: 0, 신호: null }, { 번호: 1, 종료: 0, 신호: null }],
    '파일 전체를 돈 줄이라 이름만이 붙지 않는다');
});

test('몰이 — 찾는 판은 뺄 무늬와 서버가 건너뛴 이름을 다 빼고 돌아 시험이 하나도 안 나와야 다음으로 간다: 건너뛴 이름이 있으면 그 이름만 이름으로 돌고, 하나라도 나오면 파일 전체다(12-17 Fable 설계 검토). 찾는 판에 훅 지켜봄을 싣고, 훅이 걸렸거나 「실림」마다 「끝 0」이 없으면 시험이 안 나왔어도 파일 전체다(4회차 GPT, 새 사슬 1회차 GPT GA1). 찾는 판 뒤 이름 돌기에 다른 시험이 함께 나오면 파일 전체고(카본 A3), 찾는 판만으로 끝난 줄에는 찾기만이 붙으며(GPT GB1), 빈 뺄 무늬는 찾는 판 없이 파일 전체다(카본 A2)', async (t) => {
  const { 몰기 } = require('../tools/lib/관련시험몰이.cjs');
  const { EventEmitter } = require('node:events');
  const 장부 = (폴더) => fs.readFileSync(path.join(폴더, '장부.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-몰이-')); t.after(() => 지우기(폴더));
  const 고정 = ['--test', '--test-reporter=tap'], 시험 = 'abcdefghi'.split('').map((x) => `tests/${x}.test.js`);
  const 판 = (...이름들) => `TAP version 13\n${이름들.map((x, i) => `ok ${i + 1} - ${x}`).join('\n')}\n1..${이름들.length}\n# tests ${이름들.length}\n# suites 0\n`;
  // 시험이 모두 빠지면 Node는 맨 위에 1..0을 적고 파일 이름으로 통과 한 줄을 적는다(실제 Node 꼴). 파일마다 차례로 낼 TAP —
  // a: 숨은 시험 없음 → 건너뛴 이름만 이름으로 / b: 숨은 시험도 건너뛴 이름도 없음 → 끝 / c: 숨은 시험이 나옴 → 파일 전체 / d: 이름 돌기에서 그 이름이 안 나옴 → 파일 전체
  const 빈판 = (파일) => `TAP version 13\n1..0\n# Subtest: ${파일}\nok 1 - ${파일}\n  ---\n  duration_ms: 1\n  type: 'test'\n  ...\n1..1\n# tests 1\n# suites 0\n`;
  // e: 찾는 판에 시험은 안 나왔지만 훅이 걸렸다 → 파일 전체 / f: 지켜봄 기록이 없다(preload를 못 실음) / g: 「실림」 뒤 「끝 0」이 없다(끝 처리기를 못 탔다) → 파일 전체
  // h: 찾는 판 뒤 이름 돌기에 건너뛴 「라」와 제 이름이 같은 윈도우 전용 묶음 안 시험이 함께 나온다 → 파일 전체 / i: 뺄 무늬가 비었다 → 찾는 판 없이 파일 전체
  const 낼것 = { 0: [빈판(시험[0]), 판('라')], 1: [빈판(시험[1])], 2: [판('윈도우에서만'), 판('나', '윈도우에서만')], 3: [빈판(시험[3]), 빈판(시험[3]), 판('바')],
    4: [빈판(시험[4]), 판('나')], 5: [빈판(시험[5]), 판('나')], 6: [빈판(시험[6]), 판('나')], 7: [빈판(시험[7]), 나무TAP([['라', true], ['win', [['라', true]]]]), 판('나')],
    8: [판('나')] };
  const 훅글 = { 4: '실림\n훅 before\n끝 1\n', 5: null, 6: '실림\n' };
  const 일 = { 시험, 동시: 1, 한도ms: 0, 폴더, 고정,
    빼고: { 0: { 뺄: '/^(?:가)$/', 볼: ['/^라$/'] }, 1: { 뺄: '/^(?:나)$/', 볼: [] }, 2: { 뺄: '/^(?:나)$/', 볼: [] }, 3: { 뺄: '/^(?:마)$/', 볼: ['/^옛 이름$/'] },
      4: { 뺄: '/^(?:나)$/', 볼: [] }, 5: { 뺄: '/^(?:나)$/', 볼: [] }, 6: { 뺄: '/^(?:나)$/', 볼: [] }, 7: { 뺄: '/^(?:나)$/', 볼: ['/^라$/'] }, 8: { 뺄: '', 볼: [] } } };
  const 부름 = [], 지켜봄 = [];
  await 몰기(일, { 띄우기: (_, args, opts) => {
    const 번호 = 시험.indexOf(args.at(-1)), 자리 = args.find((x) => x.startsWith('--test-reporter-destination=')).slice('--test-reporter-destination='.length);
    부름.push([번호, args.filter((x) => /^--test-(?:name|skip)-pattern=/.test(x))]);
    const 훅 = opts?.env?.SYNK_HOOK_WATCH;
    if (훅) {
      지켜봄.push([번호, args[0], opts.env.SYNK_HOOK_WATCH_FILE, path.isAbsolute(훅)]);
      const 글 = Object.hasOwn(훅글, 번호) ? 훅글[번호] : '실림\n끝 0\n';
      if (글) fs.writeFileSync(훅, 글);
    }
    fs.writeFileSync(자리, 낼것[번호].shift());
    const c = new EventEmitter(); setImmediate(() => c.emit('close', 0, null)); return c;
  } });
  const 나 = ['--test-skip-pattern=/^(?:나)$/'];
  assert.deepEqual(부름, [
    [0, ['--test-skip-pattern=/^(?:가)$/', '--test-skip-pattern=/^라$/']], [0, ['--test-name-pattern=/^라$/']],
    [1, 나],
    [2, 나], [2, []],
    [3, ['--test-skip-pattern=/^(?:마)$/', '--test-skip-pattern=/^옛 이름$/']], [3, ['--test-name-pattern=/^옛 이름$/']], [3, []],
    [4, 나], [4, []], [5, 나], [5, []], [6, 나], [6, []],
    [7, [...나, '--test-skip-pattern=/^라$/']], [7, ['--test-name-pattern=/^라$/']], [7, []],
    [8, []],
  ]);
  assert.deepEqual(지켜봄, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i, `--require=${path.join(__dirname, '..', 'tools', 'lib', '훅지켜봄.cjs')}`, path.resolve(시험[i]), true]),
    '찾는 판에만 훅 지켜봄을 싣고 그 파일 자리와 절대 경로의 기록 자리를 준다');
  assert.deepEqual(장부(폴더).filter((x) => x.번호 !== undefined && !x.시작), [
    { 번호: 0, 종료: 0, 신호: null, 이름만: true }, { 번호: 1, 종료: 0, 신호: null, 이름만: true, 찾기만: true },
    ...[2, 3, 4, 5, 6, 7, 8].map((번호) => ({ 번호, 종료: 0, 신호: null }))]);
  assert.deepEqual([0, 2, 3, 4, 5, 6, 7, 8].map((i) => fs.readFileSync(path.join(폴더, `${i}.tap`), 'utf8')),
    [판('라'), 판('나', '윈도우에서만'), 판('바'), 판('나'), 판('나'), 판('나'), 판('나'), 판('나')], '판정에는 마지막 판의 TAP만 남는다');
});

test('실제 Node의 다중행 TODO·중첩·TODO 조상과 실제 실패를 함께 판정한다', t => {
  const payload = 'first\nnot ok 1 - example\nok 2 - fake\n# Subtest: text\n---\n...\n  ...\n1..9';
  const throwing = `()=>{throw Error(${JSON.stringify(payload)});}`;
  const cases = {
    todo: [`test('todo',{todo:true},${throwing});`, 0],
    nested_todo: [`describe('suite',()=>{test('todo',{todo:true},${throwing});});`, 0],
    child_todo: [`test('parent',async t=>{await t.test('todo',{todo:true},${throwing});});`, 0],
    todo_parent: [`test('parent',{todo:true},async t=>{await t.test('child',${throwing});});`, 0],
    todo_describe: [`describe.todo('parent',()=>{test('child',${throwing});});`, 0],
    todo_throwing_describe: [`describe.todo('parent',${throwing});`, 0],
    actual_failure: [`test('failed',${throwing});`, 1],
    nested_failure: [`test('parent',async t=>{await t.test('failed',${throwing});});`, 1],
  };
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-tap-diagnostic-')); t.after(() => 지우기(folder));
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  t.diagnostic(`실제 Node ${process.version}에서 진단 자료와 TODO 조상을 확인한다.`);
  for (const [name, [body, status]] of Object.entries(cases)) {
    const file = name + '.cjs'; fs.writeFileSync(path.join(folder, file), "const {test,describe}=require('node:test');\n" + body);
    const actual = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(folder, file)], { env, encoding: 'utf8', windowsHide: true, timeout: 10000 });
    assert.equal(actual.status, status, `${name}: ${actual.stderr}`);
    const report = 관련.보고서판정(actual.stdout);
    assert.equal(report.상태, '완료', `${name}: ${actual.stdout}`);
    if (status === 0) { assert.equal(report.요약.실패수, 0, name); assert.equal(report.요약.취소, 0, name); assert.equal(report.본실패, 0, name); }
    else assert.ok(report.본실패 > 0, name);
    const result = 관련.돌리기({ root: folder, 시험: [file], 자리: false });
    assert.equal(result.통과함, status === 0, `${name}: ${JSON.stringify(result)}`);
    if (status === 0) assert.equal(result.실패.length, 0, name);
  }
});

test('돌리기 — 실제 시간 초과 전에 확인한 시험 결과가 없으면 검증 미확인으로 막는다', (t) => {
  const root = 저장소(t, {
    'tests/느림.test.js': "require('node:test')('오래 걸림', () => new Promise((r) => setTimeout(r, 20000)));\n",
  });
  const r = 관련.돌리기({ root, 시험: ['tests/느림.test.js'], 한도ms: 2000 });
  assert.equal(r.통과함, false);
  assert.equal(r.시간넘김, true);
  assert.match(r.이유, /^2초 안에 끝나지 않았다/);
  assert.equal(관련.시간만넘김(r), false);
  assert.equal(관련.시간만넘김({ ...r, 실패: [{ 이름: '먼저 깨짐', 위치: 'tests/느림.test.js:2', 파일: 'tests/느림.test.js' }] }), false, '끊기기 전에 깨진 것이 있으면 막는다');
  assert.equal(관련.시간만넘김({ 통과함: false, 실패: [], 이유: 'node --test 종료 1' }), false, '시간 말고 다른 까닭은 그대로 깨짐');
  assert.equal(관련.시간만넘김(null), false);
});

// 한 실행기로 나란히 돌리면 Node는 시험 파일을 이름순으로만 TAP에 내, 1느림이 끝나기 전에는 뒤 파일의 결과가 TAP에 없었다(11-26 재현).
// 이제 파일마다 따로 돌린다(tools/lib/관련시험몰이.cjs). 아래 재현은 모두 실제 Node로 끊는다.
const 끊김파일 = {
  'tests/1느림.test.js': "const { test } = require('node:test');\ntest('먼저 끝남', () => {});\ntest('오래 걸림', () => new Promise((r) => setTimeout(r, 60000)));\n",
  'tests/1깨지고느림.test.js': "const { test } = require('node:test'); const assert = require('node:assert');\ntest('먼저 깨짐', () => { assert.equal(1, 2); });\ntest('오래 걸림', () => new Promise((r) => setTimeout(r, 60000)));\n",
  'tests/2깨짐.test.js': "const { test } = require('node:test'); const assert = require('node:assert');\ntest('뒤에서 깨짐', () => { assert.equal(1, 2); });\n",
  'tests/2됨.test.js': "require('node:test')('뒤에서 됨', () => {});\n",
  // 파일 맨 위 after()가 던지는 꼴 넷(1회차 GPT GA1) — 맨 위 · ESM 별칭 async · 도우미 모듈이 등록 · 콜백.
  'tests/2훅.test.js': "const { test, after } = require('node:test');\ntest('뒤 통과', () => {});\nafter(() => { throw new Error('맨 위 after 실패'); });\n",
  'tests/2훅별칭.test.mjs': "import { test, after as 끝 } from 'node:test';\ntest('뒤 통과', () => {});\n끝(async () => { throw new Error('별칭 after 실패'); });\n",
  'tests/2훅도우미.test.js': "require('./lib/정리.js');\nrequire('node:test')('뒤 통과', () => {});\n",
  'tests/lib/정리.js': "require('node:test').after(() => { throw new Error('도우미 after 실패'); });\n",
  'tests/2훅콜백.test.js': "const { test, after } = require('node:test');\ntest('뒤 통과', () => {});\nafter((t, done) => { done(new Error('콜백 after 실패')); });\n",
  // 2회차 GPT 지적의 꼴 — 도우미가 등록한 시험(GA1), exit 리스너가 종료 코드를 0으로 되돌림(GA3), TODO가 종료 코드 1을 남김(GA4),
  // 같은 도우미 줄에서 등록한 이름이 같은 잎(GA5 · GA6).
  'tests/2도우미깨짐.test.js': "require('./lib/깨는도우미.js');\n",
  'tests/lib/깨는도우미.js': "require('node:test')('도우미가 등록한 시험', () => { throw new Error('도우미 실패'); });\n",
  'tests/2훅되돌림.test.js': "const { test, after } = require('node:test');\ntest('뒤 통과', () => {});\nafter(() => { throw new Error('맨 위 after 실패'); });\nprocess.on('exit', () => { process.exitCode = 0; });\n",
  'tests/2할일종료.test.js': "const { test } = require('node:test');\ntest('할일', { todo: true }, () => { process.exitCode = 1; throw new Error('할일'); });\n",
  'tests/2같은줄.test.js': "const { describe, test } = require('node:test');\nconst 같음 = () => test('same', () => { throw new Error('같음'); });\ndescribe('list', 같음);\ndescribe('delete', 같음);\n",
  // 대조군: 맨 위 after()는 통과하고 TODO 시험이 던진다 — 실패가 아니다.
  'tests/2됨훅.test.js': "const { test, after } = require('node:test');\ntest('뒤 통과', () => {});\ntest('할일', { todo: true }, () => { throw new Error('할일'); });\nafter(() => {});\n",
};
/** 한도에 끊어 돌린다. 바쁜 PC에서는 한도 안에 시험이 하나도 안 끝날 수 있어, 그때만 한도를 늘려 다시 돈다. */
function 끊어돌리기(root, 시험, 다됨) {
  let r;
  for (const 한도ms of [6000, 15000, 30000]) {
    r = 관련.돌리기({ root, 시험, 한도ms, 자리: false });
    if (다됨(r)) break;
  }
  return r;
}
const 결과봄 = (x) => !/확인한 시험 결과가 없다/.test(x.이유 || '');

test('돌리기 — 한도에 끊겨도 먼저 끝난 뒤 파일의 실패로 막는다', (t) => {
  const root = 저장소(t, 끊김파일);
  const r = 끊어돌리기(root, ['tests/1느림.test.js', 'tests/2깨짐.test.js'], (x) => x.실패.some((f) => f.위치 === 'tests/2깨짐.test.js:2'));
  assert.equal(r.시간넘김, true, JSON.stringify(r));
  assert.equal(관련.시간만넘김(r), false, JSON.stringify(r));
  assert.deepEqual(r.실패.map((f) => [f.이름, f.위치, f.파일]), [['뒤에서 깨짐', 'tests/2깨짐.test.js:2', 'tests/2깨짐.test.js']]);
  assert.match(r.이유, /^6초 안에 끝나지 않았다|^15초|^30초/);
});

test('돌리기 — 끊긴 때 돌던 파일의 TAP에 이미 찍힌 실패로도 막고, 그 실패의 파일은 그 시험 파일이다', (t) => {
  const root = 저장소(t, 끊김파일);
  const r = 끊어돌리기(root, ['tests/1깨지고느림.test.js', 'tests/2됨.test.js'], (x) => x.실패.length > 0);
  assert.equal(r.시간넘김, true, JSON.stringify(r));
  assert.equal(관련.시간만넘김(r), false, JSON.stringify(r));
  assert.ok(r.실패.some((f) => f.이름 === '먼저 깨짐' && f.파일 === 'tests/1깨지고느림.test.js'), JSON.stringify(r.실패));
});

test('돌리기 — 끊긴 뒤 파일의 파일 맨 위 after() 실패도 막는다(네 꼴 · 1회차 GPT GA1)', (t) => {
  const root = 저장소(t, 끊김파일);
  const 훅들 = ['tests/2훅.test.js', 'tests/2훅별칭.test.mjs', 'tests/2훅도우미.test.js', 'tests/2훅콜백.test.js'];
  const r = 끊어돌리기(root, ['tests/1느림.test.js', ...훅들], (x) => 훅들.every((f) => x.실패.some((y) => y.파일 === f)));
  assert.equal(r.시간넘김, true, JSON.stringify(r));
  assert.equal(관련.시간만넘김(r), false, JSON.stringify(r));
  for (const f of 훅들) assert.ok(r.실패.some((y) => y.파일 === f), `${f}: ${JSON.stringify(r.실패)}`);
});

test('돌리기 — 도우미가 등록한 시험의 실패도 그 시험 파일의 실패다(2회차 GPT GA1)', (t) => {
  const root = 저장소(t, 끊김파일);
  const r = 끊어돌리기(root, ['tests/1느림.test.js', 'tests/2도우미깨짐.test.js'], (x) => x.실패.length > 0);
  assert.equal(관련.시간만넘김(r), false, JSON.stringify(r));
  assert.ok(r.실패.some((f) => f.이름 === '도우미가 등록한 시험'), JSON.stringify(r.실패));
  assert.ok(r.실패.every((f) => f.파일 === 'tests/2도우미깨짐.test.js'), JSON.stringify(r.실패));
});

test('돌리기 — exit 리스너가 종료 코드를 0으로 되돌려도 파일 맨 위 after() 실패로 막는다(2회차 GPT GA3)', (t) => {
  const root = 저장소(t, 끊김파일);
  const r = 끊어돌리기(root, ['tests/1느림.test.js', 'tests/2훅되돌림.test.js'], (x) => x.실패.length > 0);
  assert.equal(r.시간넘김, true, JSON.stringify(r));
  assert.equal(관련.시간만넘김(r), false, JSON.stringify(r));
  assert.ok(r.실패.some((f) => f.파일 === 'tests/2훅되돌림.test.js'), JSON.stringify(r.실패));
});

test('돌리기 — 끝까지 돈 실행은 그 파일을 Node로 돌린 판정과 같다(이름이 <root>인 expectFailure 시험 · 2회차 GPT GA3)', (t) => {
  const root = 저장소(t, { 'tests/뿌리이름.test.js': "require('node:test')('<root>', { expectFailure: true }, () => { throw new Error('예상한 실패'); });\n" });
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const 직접 = spawnSync(process.execPath, ['--test', 'tests/뿌리이름.test.js'], { cwd: root, env, windowsHide: true, timeout: 60e3 });
  const r = 관련.돌리기({ root, 시험: ['tests/뿌리이름.test.js'], 자리: false });
  assert.equal(r.통과함, 직접.status === 0, `${process.version} 직접 종료 ${직접.status}: ${JSON.stringify(r)}`);
});

test('돌리기 — 실패 없이 한도에 끊기면 지금처럼 시간만 넘김이다(TODO가 종료 코드 1을 남긴 파일 · 2회차 GPT GA4 · 대조군)', (t) => {
  const root = 저장소(t, 끊김파일);
  const r = 끊어돌리기(root, ['tests/1느림.test.js', 'tests/2됨.test.js', 'tests/2됨훅.test.js', 'tests/2할일종료.test.js'], 결과봄);
  assert.equal(r.시간넘김, true, JSON.stringify(r));
  assert.equal(관련.시간만넘김(r), true, JSON.stringify(r));
  assert.deepEqual(r.실패, []);
});

test('돌리기 — 같은 도우미 줄에서 등록한 이름이 같은 잎이 둘 다 깨지면 둘 다 목록에 둔다(2회차 GPT GA5 · GA6)', (t) => {
  const root = 저장소(t, 끊김파일);
  const r = 끊어돌리기(root, ['tests/1느림.test.js', 'tests/2같은줄.test.js'], (x) => x.실패.length >= 2);
  assert.equal(관련.시간만넘김(r), false, JSON.stringify(r));
  assert.deepEqual(r.실패.map((f) => f.이름).sort(), ['delete › same', 'list › same'], JSON.stringify(r.실패));
});

test('CI시험무늬 — syntax-check.yml의 node --test 줄에서 읽고, 없으면 tests/*.test.js', (t) => {
  const root = 저장소(t, {});
  assert.deepEqual(관련.CI시험무늬(root), ['tests/*.test.js']);
  fs.writeFileSync(path.join(root, '.github/workflows/syntax-check.yml'), '      - run: node --test tests/*.test.js tests/*.test.mjs tests/*.test.cjs\n');
  assert.deepEqual(관련.CI시험무늬(root), ['tests/*.test.js', 'tests/*.test.mjs', 'tests/*.test.cjs']);
  fs.rmSync(path.join(root, '.github'), { recursive: true });
  assert.deepEqual(관련.CI시험무늬(root), ['tests/*.test.js']);
});

test('git 무늬 — 와일드카드 없는 폴더 무늬는 그 아래 전부와 맞는다 · 읽나는 세 기준으로 까닭을 준다(아르곤 10-22 P1)', () => {
  assert.equal(관련.git무늬식('tests').test('tests/값.test.js'), true);
  assert.equal(관련.git무늬식('tests/').test('tests/a/b.js'), true);
  assert.equal(관련.git무늬식('tests').test('tests2/a.js'), false);
  assert.equal(관련.git무늬식('*.html').test('docs/a/b.html'), true);
  const 칸 = { 읽음: ['a.js'], 폴더: ['docs/새'], 무늬: ['experiences'] };
  assert.equal(관련.읽나(칸, 'a.js'), '읽음: a.js');
  assert.equal(관련.읽나(칸, 'docs/새/b.md'), '폴더 나열: docs/새');
  assert.equal(관련.읽나(칸, 'experiences/x/y.mjs'), 'git 무늬 experiences: experiences/x/y.mjs');
  assert.equal(관련.읽나(칸, 'tools/z.js'), null);
  assert.equal(관련.읽나(null, 'a.js'), null);
});

test('지도읽기 — 받기에 실패하면 30분은 다시 묻지 않고, 지나면 다시 묻는다(아르곤 10-22 P2)', (t) => {
  const root = 저장소(t, {});
  execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/o/r.git'], { cwd: root, stdio: 'pipe' });
  const 부름 = [];
  const gh = (args) => { 부름.push(args[1]); return args[1] === 'list' ? '[]' : null; };
  const t0 = Date.parse('2026-10-22T01:00:00Z');
  assert.equal(관련.지도읽기(root, { gh, 지금ms: t0 }), null);
  assert.deepEqual(부름, ['list'], '처음에는 묻는다');
  assert.equal(관련.지도읽기(root, { gh, 지금ms: t0 + 10 * 60e3 }), null);
  assert.deepEqual(부름, ['list'], '실패 뒤 30분 안에는 묻지 않는다');
  관련.지도읽기(root, { gh, 지금ms: t0 + 31 * 60e3 });
  assert.deepEqual(부름, ['list', 'list'], '30분이 지나면 다시 묻는다');
  관련.지도읽기(root, { gh, 받기: false, 지금ms: t0 + 120 * 60e3 });
  assert.equal(부름.length, 2, '받기:false(미리 보기)는 묻지 않는다');
});

test('고르기 — 같은 push로 처음 올리는 (아직 추적 안 된) 시험 파일도 「바꾼 시험」으로 고른다', (t) => {
  const root = 저장소(t, {});
  fs.mkdirSync(path.join(root, 'tests'), { recursive: true });
  fs.writeFileSync(path.join(root, 'tests', '새.test.js'), '// 새 시험\n');
  const r = 관련.고르기({ root, 바뀐: ['tests/새.test.js'], 지도: null });
  assert.deepEqual(r.시험, ['tests/새.test.js']);
  assert.equal(r.까닭['tests/새.test.js'], '바꾼 시험');
});

test('git 무늬 — `.`·`dir/.`·`dir/`은 그 폴더 전부, 저장소 맨 위의 `.`은 전부(아르곤 10-22 재확인 P2)', () => {
  const root = path.join(os.tmpdir(), '가상저장소');
  const 무늬 = (args, cwd = root) => 관련.git무늬({ command: 'git', args, cwd }, root);
  assert.deepEqual(무늬(['ls-files', '--', '.']), ['*']);
  assert.deepEqual(무늬(['ls-files', '.'], path.join(root, 'tests')), ['tests']);
  assert.deepEqual(무늬(['ls-files', '--', 'docs/']), ['docs']);
  assert.equal(관련.git무늬식(무늬(['ls-files', '.'], path.join(root, 'tests'))[0]).test('tests/a.test.js'), true);
});

test('불러오는파일 — 지도에 없는 시험이 require·import로 닿는 저장소 모듈을 끝까지 따라간다 · 도구 글의 경로 목록·문서·node_modules는 뺀다(10-31)', (t) => {
  const root = 저장소(t, {
    'tests/새.test.js': [
      "const a = require('../tools/a.js');",
      "const b = require(\"../tools/b\"); // 끝을 안 적어도 Node처럼 찾는다",
      "const c = require(path.join(__dirname, '..', 'tools', 'c.js'));",
      "const 도구경로 = path.join(REPO, 'tools', 'lib', 'd.cjs');",
      "spawnSync(process.execPath, ['tools/e.js']);",
      "const 값 = require('../tools/값.json');",
      "const 폴더 = require('../tools/폴더');",
      "const 글 = fs.readFileSync(path.join(REPO, 'docs', '트랙.md'), 'utf8');",
      "require('../node_modules/x/index.js');",
    ].join('\n'),
    'tests/esm.test.mjs': "import { f } from '../tools/f.mjs';\nexport * from './g.mjs';\nconst h = await import('../tools/h.mjs');\n",
    'tests/g.mjs': '',
    'tools/a.js': "const a2 = require('./lib/a2.js');\nfunction 늦게() { return require('./늦은.js'); }\n",
    // 도구 글의 경로 목록 · path.join 조각 · 감싼 require는 따라가지 않는다(짝검사 표처럼 대개 자료다)
    'tools/lib/a2.js': "require('../a.js'); // 돌아 들어와도 한 번\nconst 목록 = ['tools/목록.js', path.join(ROOT, 'tools', '목록2.js')];\n있으면('../목록3.js');\n",
    'tools/늦은.js': '', 'tools/b.js': '', 'tools/c.js': '', 'tools/lib/d.cjs': '', 'tools/e.js': '', 'tools/값.json': '{}',
    'tools/폴더/index.js': '', 'tools/f.mjs': "import '../tools/a.js';\n", 'tools/h.mjs': '',
    'tools/목록.js': '', 'tools/목록2.js': '', 'tools/목록3.js': '', 'tools/무관.js': '',
    'docs/트랙.md': '', 'node_modules/x/index.js': '',
  });
  const 정렬 = (s) => [...s].sort();
  assert.deepEqual(정렬(관련.불러오는파일(root, 'tests/새.test.js')), [
    'tests/새.test.js', 'tools/a.js', 'tools/b.js', 'tools/c.js', 'tools/e.js', 'tools/lib/a2.js', 'tools/lib/d.cjs', 'tools/값.json', 'tools/늦은.js', 'tools/폴더/index.js',
  ].sort());
  assert.deepEqual(정렬(관련.불러오는파일(root, 'tests/esm.test.mjs')),
    ['tests/esm.test.mjs', 'tests/g.mjs', 'tools/a.js', 'tools/f.mjs', 'tools/h.mjs', 'tools/lib/a2.js', 'tools/늦은.js'].sort());
  assert.equal(관련.불러오는파일(root, 'tests/새.test.js', { 한도: 3 }), null, '한도를 넘으면 모른다(읽는다고 본다)');
  assert.deepEqual(정렬(관련.불러오는파일(root, 'tests/없는.test.js')), ['tests/없는.test.js'], '파일이 없으면 그 시험만');
});

test('불러오는파일찾기는 같은 글을 한 번 파싱하고 모듈 위치와 package.json, 바뀐 글을 매번 확인한다', (t) => {
  const 글 = "require('./dep');";
  const root = 저장소(t, {
    'a/use.cjs': 글, 'b/use.cjs': 글,
    'a/dep/package.json': '{"main":"first.js"}', 'a/dep/first.js': '', 'a/dep/next.js': '',
    'b/dep.js': '', 'b/other.js': '',
  });
  const 파싱 = t.mock.method(require('acorn'), 'parse');
  const 찾기 = 관련.불러오는파일찾기(root);
  assert.deepEqual(찾기('a/use.cjs'), new Set(['a/use.cjs', 'a/dep/package.json', 'a/dep/first.js']));
  assert.deepEqual(찾기('b/use.cjs'), new Set(['b/use.cjs', 'b/dep.js']));
  assert.equal(파싱.mock.calls.filter(c => c.arguments[0] === 글).length, 1);
  fs.writeFileSync(path.join(root, 'a/dep/package.json'), '{"main":"next.js"}');
  assert.deepEqual(찾기('a/use.cjs'), new Set(['a/use.cjs', 'a/dep/package.json', 'a/dep/next.js']));
  fs.writeFileSync(path.join(root, 'b/use.cjs'), "require('./other.js');");
  assert.deepEqual(찾기('b/use.cjs'), new Set(['b/use.cjs', 'b/other.js']));
});

test('환경시험은 참조를 확인하는 중 도우미의 환경 분기가 시험 파일로 이동해도 그 시험을 고른다', (t) => {
  const 시험 = 'tests/move.test.js';
  const root = 저장소(t, { [시험]: "require('./helper.js');", 'tests/helper.js': 'void process.platform;' });
  const 파일 = path.join(root, 시험);
  const 읽기 = fs.readFileSync;
  let 옮겼음 = false;
  t.mock.method(fs, 'readFileSync', (...args) => {
    const 원문 = 읽기(...args);
    if (!옮겼음 && args[0] === 파일) {
      옮겼음 = true;
      fs.writeFileSync(파일, 'void process.platform;');
      fs.writeFileSync(path.join(root, 'tests/helper.js'), '');
    }
    return 원문;
  });
  assert.deepEqual(관련.환경시험(root, [시험]), [시험]);
  assert.equal(옮겼음, true);
});

// ── 자리(한 PC에서 동시에 도는 push 전 관련 시험 수, 10-22) ─────────────────────────────────────

const 자리폴더 = (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-관련시험-자리-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  return 폴더;
};
const 표들 = (폴더) => fs.readdirSync(폴더).filter((f) => f.endsWith('.lock')).sort();
const 표이름 = (ms, pid) => `${String(ms).padStart(15, '0')}-${pid}-시험.lock`.replace('시험', 'aa11');

test('자리 — 수만큼만 잡히고, 기다림이 지나면 자리 없이 돈다(막지 않는다) · 기다리는 쪽은 표를 안 둔다 · 놓으면 다음이 바로 잡는다 · 놓기는 제 표만 지운다', (t) => {
  const 폴더 = 자리폴더(t);
  const 가 = 관련.자리잡기(폴더, { 수: 2 });
  const 나 = 관련.자리잡기(폴더, { 수: 2 });
  assert.deepEqual([가.번호, 나.번호], [0, 1]);
  assert.equal(표들(폴더).length, 2);
  const 앞 = Date.now();
  const 다 = 관련.자리잡기(폴더, { 수: 2, 기다림ms: 300, 간격ms: 50 });
  assert.equal(다.번호, null, '두 자리를 살아 있는 주인(이 프로세스)이 쥐었다');
  assert.ok(Date.now() - 앞 >= 300, '기다림만큼은 기다렸다');
  assert.equal(표들(폴더).length, 2, '기다리는 쪽은 표를 두지 않는다');
  가.놓기();
  const 라 = 관련.자리잡기(폴더, { 수: 2, 기다림ms: 1000, 간격ms: 50 });
  assert.equal(라.번호, 1, '먼저 쥔 나 하나 다음이다');
  assert.equal(라.기다린초, 0);
  나.놓기(); 라.놓기(); 다.놓기();
  assert.deepEqual(표들(폴더), []);

  const 마 = 관련.자리잡기(폴더, { 수: 1 });
  const 남 = 표이름(Date.now() + 1000, process.pid);
  fs.writeFileSync(path.join(폴더, 남), '');
  마.놓기();
  assert.deepEqual(표들(폴더), [남], '놓기는 제 이름의 표만 지운다');
});

test('자리 — 주인이 없거나 60분 넘게 그대로인 표는 치우고, 그 이름의 표만 지운다(새로 뽑은 남의 표는 안 지운다 · 아르곤 10-22 P1)', (t) => {
  const 폴더 = 자리폴더(t);
  const 죽은pid = spawnSync(process.execPath, ['-e', '']).pid;
  const 죽은표 = 표이름(Date.now() - 5000, 죽은pid);
  fs.writeFileSync(path.join(폴더, 죽은표), '');
  const 가 = 관련.자리잡기(폴더, { 수: 1, 기다림ms: 500, 간격ms: 50 });
  assert.equal(가.번호, 0, '주인이 없는 앞 표는 치우고 잡는다');
  assert.ok(!표들(폴더).includes(죽은표));
  가.놓기();

  const 멈춘표 = 표이름(Date.now() - 2 * 3600e3, process.pid);
  fs.writeFileSync(path.join(폴더, 멈춘표), '');
  const 옛 = (Date.now() - 2 * 3600e3) / 1000;
  fs.utimesSync(path.join(폴더, 멈춘표), 옛, 옛);
  const 나 = 관련.자리잡기(폴더, { 수: 1, 기다림ms: 500, 간격ms: 50 });
  assert.equal(나.번호, 0, '두 시간 그대로인 표는 주인이 살아 있어도 멈춘 것으로 본다');
  나.놓기();

  // 같은 pid로 다시 뽑은 새 표는 이름(뽑은 시각)이 달라 옛 표를 치울 때 같이 지워지지 않는다
  const 새표 = 표이름(Date.now(), process.pid);
  fs.writeFileSync(path.join(폴더, 새표), '');
  const 다 = 관련.자리잡기(폴더, { 수: 1, 기다림ms: 200, 간격ms: 50 });
  assert.equal(다.번호, null, '살아 있는 새 표가 자리를 쥐었다');
  assert.deepEqual(표들(폴더), [새표]);

  const 사십분전 = new Date(Date.now() - 40 * 60e3);
  fs.utimesSync(path.join(폴더, 새표), 사십분전, 사십분전);
  const 라 = 관련.자리잡기(폴더, { 수: 1, 기다림ms: 0 });
  assert.equal(라.번호, null, '주인이 살아 있는 40분 된 표는 그대로 둔다');
  assert.deepEqual(표들(폴더), [새표]);
});

test('자리 — 고르다 죽은 프로세스의 전체 잠금(.고르는중)은 10초가 지나면 치우고 잡는다', (t) => {
  const 폴더 = 자리폴더(t);
  const 잠금 = path.join(폴더, '.고르는중');
  fs.mkdirSync(잠금);
  const 옛 = (Date.now() - 60e3) / 1000;
  fs.utimesSync(잠금, 옛, 옛);
  const 앞 = Date.now();
  const 가 = 관련.자리잡기(폴더, { 수: 1, 기다림ms: 2000, 간격ms: 50 });
  assert.equal(가.번호, 0);
  assert.ok(Date.now() - 앞 < 5000, '낡은 전체 잠금에서 오래 기다리지 않았다');
  assert.equal(fs.existsSync(잠금), false, '잡은 뒤에는 전체 잠금을 푼다');
  가.놓기();
});

// 전체 잠금 폴더를 만드는 mkdir만 정해 둔 오류 코드 차례로 실패시킨다(코드가 다 떨어지면 진짜 mkdir). 자리 폴더를 만드는 mkdir는 그대로 둔다.
function 잠금mkdir흉내(t, 코드들) {
  const 진짜 = fs.mkdirSync;
  const 남은 = [...코드들];
  const 본 = { 시도: 0 };
  t.mock.method(fs, 'mkdirSync', (경로, ...나머지) => {
    if (path.basename(String(경로)) !== '.고르는중') return 진짜(경로, ...나머지);
    본.시도++;
    const 코드 = typeof 코드들 === 'string' ? 코드들 : 남은.shift();
    if (!코드) return 진짜(경로, ...나머지);
    throw Object.assign(new Error(`${코드}: 흉내, mkdir '${경로}'`), { code: 코드 });
  });
  return 본;
}

test('자리 — 전체 잠금 mkdir가 잠깐 EPERM · EACCES · EBUSY를 내도(Windows의 막 지워지는 폴더 자리) 죽지 않고 다시 해서 잡는다', (t) => {
  const 폴더 = 자리폴더(t);
  const 본 = 잠금mkdir흉내(t, ['EPERM', 'EPERM', 'EACCES', 'EBUSY']);
  const 가 = 관련.자리잡기(폴더, { 수: 1, 기다림ms: 2000, 간격ms: 50 });
  assert.equal(가.번호, 0);
  assert.equal(본.시도, 5, '네 번 막힌 뒤 다섯째에 만들었다');
  assert.equal(fs.existsSync(path.join(폴더, '.고르는중')), false, '잡은 뒤에는 전체 잠금을 푼다');
  assert.equal(표들(폴더).length, 1);
  가.놓기();
});

test('자리 — 전체 잠금 mkdir가 한도 내내 권한 오류만 내면(진짜 권한 문제) 끝없이 돌지 않고 그 오류를 던진다 · 다른 오류는 바로 던진다', (t) => {
  const 폴더 = 자리폴더(t);
  const 본 = 잠금mkdir흉내(t, 'EPERM');
  const 앞 = Date.now();
  assert.throws(() => 관련.자리잡기(폴더, { 수: 1, 막힘한도ms: 150 }), (e) => e.code === 'EPERM' && /mkdir/.test(e.message));
  assert.ok(Date.now() - 앞 >= 150, '한도만큼은 다시 해 봤다');
  assert.ok(Date.now() - 앞 < 10e3, '한도를 넘겨 오래 돌지 않았다');
  assert.ok(본.시도 >= 2, `다시 해 본 뒤에 던졌다(${본.시도}번)`); // 바쁜 PC에서 첫 쉼이 한도보다 길면 둘째에서 던진다
  assert.deepEqual(표들(폴더), [], '못 잡았으면 표를 두지 않는다');
  t.mock.restoreAll();

  const 다른 = 잠금mkdir흉내(t, 'ENOSPC');
  assert.throws(() => 관련.자리잡기(폴더, { 수: 1 }), (e) => e.code === 'ENOSPC');
  assert.equal(다른.시도, 1, '다시 할 오류가 아니면 첫 번에 던진다');
});

test('자리 — 권한 오류 사이에 남이 쥔 잠금(EEXIST)이 보이면 연달아 막힌 시간을 처음부터 다시 센다(바쁠 때 한도에 걸려 죽지 않는다)', (t) => {
  const 폴더 = 자리폴더(t);
  // 한 바퀴가 20ms라 열 번을 번갈아 실패하면 200ms — 한도 60ms를 통째로 세면 던졌을 길이다
  const 본 = 잠금mkdir흉내(t, Array.from({ length: 10 }, (_, i) => (i % 2 ? 'EEXIST' : 'EPERM')));
  const 가 = 관련.자리잡기(폴더, { 수: 1, 막힘한도ms: 60 });
  assert.equal(가.번호, 0);
  assert.equal(본.시도, 11);
  가.놓기();
});

test('자리 — 권한 오류를 다시 하는 한도는 단조 시계로 센다(시스템 시각이 앞으로 뛰어도 그 자리에서 던지지 않는다 · GPT 11-19 P2)', (t) => {
  const 폴더 = 자리폴더(t);
  const 본 = 잠금mkdir흉내(t, ['EPERM', 'EPERM']);
  const 진짜now = Date.now;
  // 첫 EPERM 뒤에 시스템 시각이 31초 앞으로 맞춰진 꼴 — 기본 한도 30초를 벽시계로 세면 둘째 EPERM에서 던진다
  t.mock.method(Date, 'now', () => 진짜now() + (본.시도 >= 2 ? 31e3 : 0));
  const 가 = 관련.자리잡기(폴더, { 수: 1 });
  assert.equal(가.번호, 0);
  assert.equal(본.시도, 3, '두 번 막힌 뒤 셋째에 만들었다');
  가.놓기();
});

test('자리 — 여러 프로세스가 같은 때 자리를 고르고 놓기를 되풀이해도 전체 잠금에서 죽는 프로세스가 없다(11-19 EPERM)', async (t) => {
  const 폴더 = 자리폴더(t);
  const 도구 = path.join(__dirname, '..', 'tools', '관련시험.js');
  // 자리 수를 넉넉히 줘 전체 잠금에서만 다툰다. 고치기 전 판은 Windows에서 여섯 번 가운데 네 번 한 프로세스 이상이 EPERM으로 끝났다.
  const 끝 = await Promise.all(Array.from({ length: 6 }, () => new Promise((resolve) => {
    const 자식 = spawn(process.execPath, ['-e', `
      const 관련 = require(${JSON.stringify(도구)});
      for (let i = 0; i < 200; i++) 관련.자리잡기(${JSON.stringify(폴더)}, { 수: 99 }).놓기();
    `], { stdio: ['ignore', 'ignore', 'pipe'] });
    let 글 = '';
    자식.stderr.on('data', (d) => { 글 += d; });
    자식.on('exit', (코드) => resolve(코드 === 0 ? '됨' : (글.match(/E[A-Z]+: [^\n]*/) || [글.slice(0, 300)])[0]));
    t.after(() => { try { 자식.kill(); } catch { /* 이미 끝남 */ } });
  })));
  assert.deepEqual(끝, Array(6).fill('됨'));
  assert.deepEqual(표들(폴더), []);
  assert.equal(fs.existsSync(path.join(폴더, '.고르는중')), false);
});

test('자리 — 다른 프로세스가 쥔 자리는 놓을 때까지 기다린다', async (t) => {
  const 폴더 = 자리폴더(t);
  const 도구 = path.join(__dirname, '..', 'tools', '관련시험.js');
  const 쥔이 = spawn(process.execPath, ['-e', `
    const 관련 = require(${JSON.stringify(도구)});
    const 자리 = 관련.자리잡기(${JSON.stringify(폴더)}, { 수: 1 });
    console.log('잡음 ' + 자리.번호);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
    자리.놓기();
  `], { stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => { try { 쥔이.kill(); } catch { /* 이미 끝남 */ } });
  await new Promise((resolve, reject) => {
    쥔이.stdout.on('data', (d) => { if (String(d).includes('잡음 0')) resolve(); });
    쥔이.on('exit', () => reject(new Error('자리를 잡기 전에 끝났다')));
  });
  const 앞 = Date.now();
  const 내 = 관련.자리잡기(폴더, { 수: 1, 간격ms: 100 });
  assert.equal(내.번호, 0);
  assert.ok(Date.now() - 앞 >= 800, '쥔이가 놓을 때까지 기다렸다');
  내.놓기();
  assert.deepEqual(표들(폴더), []);
});

test('돌리기 — 공용 git 폴더에서 자리를 잡고 돌고 놓는다 · 결과에 자리 · 기다림 0은 바로 자리 없이 · 끄기 · 자리글', (t) => {
  const root = 저장소(t, { 'tests/됨.test.js': "require('node:test')('됨', () => {});\n" });
  const 자리곳 = path.join(root, '.git', 'synk-관련시험', '자리');
  const r = 관련.돌리기({ root, 시험: ['tests/됨.test.js'] });
  assert.equal(r.통과함, true, JSON.stringify(r));
  assert.deepEqual(r.자리, { 번호: 0, 수: 2, 기다린초: 0 });
  assert.deepEqual(표들(자리곳), [], '돌고 나면 자리를 놓는다');

  // 기다림 0을 주면 기본 30분으로 바뀌지 않고 그 값 그대로다(아르곤 10-22 P2)
  const 쥠 = 관련.자리잡기(자리곳, { 수: 1 });
  const 앞 = Date.now();
  const 바로 = 관련.돌리기({ root, 시험: ['tests/됨.test.js'], 자리: { 수: 1, 기다림ms: 0 } });
  assert.equal(바로.자리.번호, null);
  assert.ok(Date.now() - 앞 < 60e3, '30분을 기다리지 않았다');
  쥠.놓기();

  assert.equal(관련.돌리기({ root, 시험: ['tests/됨.test.js'], 자리: false }).자리, undefined);
  process.env.SYNK_관련시험_자리 = '끔';
  try { assert.equal(관련.돌리기({ root, 시험: ['tests/됨.test.js'] }).자리, undefined); } finally { delete process.env.SYNK_관련시험_자리; }
  assert.equal(관련.자리글({ 번호: 0, 수: 2, 기다린초: 0 }), '');
  assert.equal(관련.자리글({ 번호: 1, 수: 2, 기다린초: 5 }), ' · 자리 기다림 5초');
  assert.match(관련.자리글({ 번호: null, 수: 2, 기다린초: 1800 }), /자리 2개가 1800초 동안 안 비어 자리 없이 돌았다/);
  assert.equal(관련.자리글(undefined), '');
});

// ── 일꾼 서버(11-26) — 일꾼.실행은 가짜로 주고, 이 PC 판은 임시 저장소에서 실제로 돈다 ─────────────
/** 파일 하나의 TAP — 결과마다 [이름, 됨, 건너뜀?]. 시간: 서버에서 걸린 ms. */
const 일꾼TAP = (결과들, 시간 = 1) => ['TAP version 13', ...결과들.map(([이름, 됨, 건너뜀], i) => `${됨 ? 'ok' : 'not ok'} ${i + 1} - ${이름}${건너뜀 ? ' # SKIP 서버에 없다' : ''}`), `1..${결과들.length}`,
  `# tests ${결과들.length}`, '# suites 0', `# pass ${결과들.filter((x) => x[1] && !x[2]).length}`, `# fail ${결과들.filter((x) => !x[1]).length}`,
  '# cancelled 0', `# skipped ${결과들.filter((x) => x[2]).length}`, '# todo 0', `# duration_ms ${시간}`, ''].join('\n');
/** 묶음이 든 서버 TAP(Node가 적는 꼴) — 마디는 시험 [이름, 됨, 건너뜀]이나 묶음 [이름, [속 마디…]]이다. */
function 나무TAP(마디들) {
  const 줄 = ['TAP version 13'], 셈 = { 시험: 0, 묶음: 0, 통과: 0, 건너뜀: 0 };
  const 쓰기 = (모음, 깊이) => 모음.forEach(([이름, 둘째, 건너뜀], i) => {
    const 앞 = '    '.repeat(깊이), 묶음 = Array.isArray(둘째);
    줄.push(`${앞}# Subtest: ${이름}`);
    if (묶음) { 쓰기(둘째, 깊이 + 1); 줄.push(`${앞}    1..${둘째.length}`); 셈.묶음++; } else { 셈.시험++; if (건너뜀) 셈.건너뜀++; else if (둘째) 셈.통과++; }
    줄.push(`${앞}${묶음 || 둘째 ? 'ok' : 'not ok'} ${i + 1} - ${이름}${건너뜀 ? ' # SKIP 서버에 없다' : ''}`, `${앞}  ---`, `${앞}  duration_ms: 1`,
      `${앞}  type: '${묶음 ? 'suite' : 'test'}'`, `${앞}  ...`);
  });
  쓰기(마디들, 0);
  줄.push(`1..${마디들.length}`, `# tests ${셈.시험}`, `# suites ${셈.묶음}`, `# pass ${셈.통과}`, `# fail ${셈.시험 - 셈.통과 - 셈.건너뜀}`, '# cancelled 0',
    `# skipped ${셈.건너뜀}`, '# todo 0', '# duration_ms 1', '');
  return 줄.join('\n');
}
/** 서버 몰이의 답(tools/일꾼시험.js 응답읽기가 돌려주는 꼴) — 파일마다 [TAP, 종료 코드]. 끊김이면 마지막 파일은 돌던 중이다. */
function 일꾼답(파일들, { 끊김 = false, 초 = 1, 몰이 = { status: 0, signal: null }, 환경 = [], 못본, 읽음 } = {}) {
  const 줄 = [{ 몰이판: 1, 수: 파일들.length }], taps = {};
  파일들.forEach(([tap, 종료], i) => {
    줄.push({ 번호: i, 시작: true });
    if (tap !== null) taps[String(i)] = tap;
    if (!(끊김 && i === 파일들.length - 1)) 줄.push({ 번호: i, 종료, 신호: null });
  });
  if (끊김) 줄.push({ 끊김: true });
  줄.push({ 끝: true });
  return { 몰이, 장부글: `${줄.map((x) => JSON.stringify(x)).join('\n')}\n`, taps, 환경, ...(못본 ? { 못본 } : {}), ...(읽음 ? { 읽음 } : {}), 초 };
}

function 일꾼저장소(t) {
  return 저장소(t, {
    'tests/돕는.js': "module.exports = 1;\n",
    'tests/잇는.test.js': "require('./돕는.js'); require('node:test')('잇는', () => {});\n",
    'tests/됨.test.js': "require('node:test')('됨', () => {});\n",
    'tests/깨짐.test.js': "const { test } = require('node:test'); const assert = require('node:assert');\ntest('일부러 깨짐', () => { assert.equal(1, 2); });\n",
  });
}

test('일꾼 — 일꾼에서 통과하면 그 결과를 쓰고 이 PC에서는 돌지 않는다', (t) => {
  const root = 일꾼저장소(t), 받은 = [];
  // 이 PC에서 돌면 깨지는 시험이다 — 통과함이 참이면 이 PC 판이 돌지 않은 것이다
  const 일꾼 = { 실행: (입력) => { 받은.push(입력); return 일꾼답([[일꾼TAP([['일부러 깨짐', true]]), 0]], { 초: 7 }); } };
  const r = 관련.돌리기({ root, 시험: ['tests/깨짐.test.js'], 새파일: ['tests/깨짐.test.js'], 자리: false, 일꾼 });
  assert.equal(r.통과함, true, JSON.stringify(r));
  assert.deepEqual(r.일꾼, { 결과: '통과', 초: 7 });
  assert.equal(r.초, 7);
  assert.deepEqual(받은.map((x) => [x.시험, x.새파일, x.한도ms]), [[['tests/깨짐.test.js'], ['tests/깨짐.test.js'], 15 * 60e3]]);
});

test('일꾼 — 일꾼에서 깨진 파일만 이 PC에서 다시 돌려 그 결과를 따른다(통과면 통과 · 깨지면 깨짐)', (t) => {
  const root = 일꾼저장소(t);
  const 깨진일꾼 = { 실행: () => 일꾼답([[일꾼TAP([['리눅스에서만', false]]), 1]], { 초: 3 }) };
  const 됨 = 관련.돌리기({ root, 시험: ['tests/됨.test.js'], 자리: false, 일꾼: 깨진일꾼 });
  assert.equal(됨.통과함, true, JSON.stringify(됨));
  assert.equal(됨.일꾼.결과, '깨짐');
  assert.deepEqual(됨.일꾼.깨진시험, ['리눅스에서만']);
  const 깨짐 = 관련.돌리기({ root, 시험: ['tests/깨짐.test.js'], 자리: false, 일꾼: 깨진일꾼 });
  assert.equal(깨짐.통과함, false);
  assert.deepEqual(깨짐.실패.map((x) => x.이름), ['리눅스에서만', '일부러 깨짐'], '서버 실패도 결과의 실패에 든다(일꾼몰이-4 GA1)');
  assert.equal(깨짐.일꾼.결과, '깨짐');
  assert.equal(깨짐.면제없음, true, '서버에서 실제로 깨졌고 이 PC도 통과하지 못했다 — 시간 넘김 주의 · 미커밋 면제를 쓰지 않는다(일꾼몰이-3 GA1 · GA6 · GA8)');
  assert.match(깨짐.이유, /서버에서 깨진 시험\(리눅스에서만\)을 이 PC가 끝까지 통과로 뒤집지 못했다/);
  assert.equal(됨.면제없음, undefined, '이 PC가 끝까지 통과하면 그 판을 쓴다');
  const 지어낸 = 관련.돌리기({ root, 시험: ['tests/깨짐.test.js'], 자리: false, 일꾼: { 실행: () => 일꾼답([['', 0]]) } });
  assert.equal(지어낸.통과함, false);
  assert.equal(지어낸.면제없음, undefined, 'TAP 없이 지어낸 서버 실패뿐이면 일꾼 이전과 같은 이 PC 판이다');
  // 서버도 파일마다 따로 된 실행기로 돈다. 깨진 판이어도 종료 0에 온전한 TAP으로 끝난 파일은 통과 판과 근거가 같으니 다시 돌지 않는다(12-15 —
  // 그전에는 무관한 하나가 깨져도 200개를 이 PC가 다시 돌다 15분에 걸렸다). 깨짐.test.js는 이 PC에서 돌면 깨지므로 통과함이 참이면 안 돈 것이다.
  const 시험 = ['tests/깨짐.test.js', 'tests/됨.test.js'];
  const 하나만 = 관련.돌리기({ root, 시험, 자리: false, 일꾼: { 실행: () => 일꾼답([[일꾼TAP([['일부러 깨짐', true]]), 0], [일꾼TAP([['됨', false]]), 1]]) } });
  assert.equal(하나만.통과함, true, JSON.stringify(하나만));
  assert.deepEqual([하나만.일꾼.결과, 하나만.일꾼.이PC.파일, 하나만.시험, 하나만.통과, 하나만.실패수], ['깨짐', 1, 2, 2, 0]);
  // 둘 다 서버에서 깨졌고 이 PC는 하나만 통과했다 — 이 PC가 뒤집은 파일의 서버 실패는 결과에 남기지 않는다
  const 둘다 = 관련.돌리기({ root, 시험, 자리: false, 일꾼: { 실행: () => 일꾼답([[일꾼TAP([['서버 깨짐', false]]), 1], [일꾼TAP([['됨', false]]), 1]]) } });
  assert.deepEqual([둘다.통과함, 둘다.면제없음, 둘다.실패.map((x) => x.이름)], [false, true, ['서버 깨짐', '일부러 깨짐']], JSON.stringify(둘다));
  // 이 PC가 다시 돈 판의 TAP은 그 파일의 것이다(몰이 번호 대응) · 서버에서만 본 실패에는 이 PC의 TAP 자리를 붙이지 않는다(12-17)
  assert.equal(둘다.실패[0].TAP자리, undefined);
  assert.match(fs.readFileSync(둘다.실패[1].TAP자리, 'utf8'), /^not ok 1 - 일부러 깨짐$/m);
});

test('일꾼에 준비물이 없는 세 파일만 PC에 맡기고, 서버 전용 결과와 PC의 실제 실패를 보존한다', (t) => {
  const pc = ['tests/hermes-synk-validation-data.test.cjs', 'tests/synk-id-provision-guard.test.cjs', 'tests/operations-home-automation-browser.test.cjs'];
  const 보통 = 'tests/다른.test.js';
  const root = 저장소(t, Object.fromEntries([...pc, 보통].map((파일, i) => [파일,
    `require('node:test')('시험 ${i}', () => { ${i === 1 ? "throw Error('PC 실패')" : ''} });\n`])));
  const 기록 = [];
  const 일꾼 = { 실행: (입력) => {
    기록.push([입력.시험, 입력.이PC전용]);
    return 일꾼답(입력.시험.map(() => [일꾼TAP([['서버 시험', true]]), 0]));
  } };
  assert.deepEqual(관련.이PC볼파일(root, [보통, ...pc], {}), pc);
  const 섞임 = 관련.돌리기({ root, 시험: [pc[0], 보통, ...pc.slice(1)], 자리: false, 일꾼 });
  assert.deepEqual(기록[0], [[보통], pc]);
  assert.equal(섞임.일꾼.결과, '통과');
  assert.equal(섞임.일꾼.이PC.파일, 3);
  assert.equal(섞임.통과함, false);
  assert.equal(섞임.실패[0].파일, pc[1]);
  assert.deepEqual([섞임.시험, 섞임.통과, 섞임.실패수], [4, 3, 1]);
  assert.equal(섞임.초, 섞임.일꾼.초 + 섞임.일꾼.이PC.초);
  const 전부 = 관련.돌리기({ root, 시험: [pc[0], pc[2]], 자리: false, 일꾼 });
  assert.deepEqual(기록[1], [[], [pc[0], pc[2]]]);
  assert.equal(전부.통과함, true);
  assert.equal(전부.통과, 2, '서버에 보낼 파일이 없어도 이 PC의 실제 통과 수를 센다');
  const 중복 = 관련.돌리기({ root, 시험: [pc[0], 보통], 자리: false, 일꾼: { 실행: () =>
    일꾼답([[일꾼TAP([['서버에도 있는 시험', true], ['서버에서 건너뜀', true, true]]), 0]]) } });
  assert.equal(중복.통과함, true);
  assert.equal(중복.일꾼.이PC.파일, 2);
  assert.deepEqual([중복.시험, 중복.통과, 중복.건너뜀], [3, 2, 1], '두 곳에서 본 파일은 한 번만, 이 PC 전용 시험은 실제 셈대로 더한다');
  const 중복실패 = 관련.돌리기({ root, 시험: [pc[1], 보통], 자리: false, 일꾼: { 실행: () =>
    일꾼답([[일꾼TAP([['서버에도 있는 시험', true], ['서버에서 건너뜀', true, true]]), 0]]) } });
  assert.deepEqual([중복실패.시험, 중복실패.통과, 중복실패.실패수, 중복실패.건너뜀], [2, 1, 1, 0], '실패한 PC 판의 셈에 양쪽이 본 파일을 다시 더하지 않는다');
});

test('일꾼은 현재 워크트리에서 영상 기준을 읽는 새편 시험을 실행한다', (t) => {
  const 새편 = 'tests/새편.test.js', 보통 = 'tests/다른.test.js';
  const root = 저장소(t, { [새편]: "require('node:test')('새편', () => {});\n", [보통]: "require('node:test')('됨', () => {});\n" });
  const 기록 = [];
  const 일꾼 = { 실행: (입력) => {
    기록.push(입력.시험);
    assert.equal(입력.이PC전용, undefined);
    return 일꾼답(입력.시험.map(() => [일꾼TAP([['서버 시험', true]]), 0]));
  } };
  const r = 관련.돌리기({ root, 시험: [새편, 보통], 자리: false, 일꾼 });
  assert.deepEqual(기록, [[새편, 보통]]);
  assert.equal(r.통과함, true, JSON.stringify(r));
  assert.deepEqual([r.시험, r.통과, r.건너뜀], [2, 2, 0]);
});

test('일꾼은 흠장부와 최종본검사를 실행하고 형제 SYNK-talk 원문이 필요한 시험은 PC에서 실행한다', (t) => {
  const 형제필요 = ['experiences/synk-world-app/qa/daily-tutor-store.test.mjs', 'experiences/synk-world-app/qa/life-progress-store.test.mjs',
    'experiences/synk-world-app/qa/tutor-selection-store.test.mjs', 'tests/synk-id-provision-guard.test.cjs'];
  const 서버시험 = ['tests/흠장부.test.js', 'tests/최종본검사.test.js'];
  const 시험 = [...서버시험, ...형제필요];
  const root = 저장소(t, Object.fromEntries(시험.map(파일 => [파일, 파일.endsWith('.mjs')
    ? "import test from 'node:test'; test('저장', () => {});\n" : "require('node:test')('됨', () => {});\n"])));
  const 일꾼 = { 실행: (입력) => {
    assert.deepEqual(입력.시험, 서버시험);
    assert.deepEqual(입력.이PC전용, 형제필요);
    return 일꾼답(입력.시험.map(() => [일꾼TAP([['서버 시험', true]]), 0]));
  } };
  const r = 관련.돌리기({ root, 시험, 자리: false, 일꾼 });
  assert.equal(r.통과함, true, JSON.stringify(r));
  assert.equal(r.일꾼.이PC.파일, 4);
  assert.deepEqual([r.시험, r.통과, r.건너뜀], [6, 6, 0]);
});

test('일꾼은 예약사본과 검사이력 시험을 서버로 보낸다 — 서버가 다 보면 이 PC는 다시 돌지 않고, 서버가 깨뜨리면 파일째 다시 본다(12-15 이 PC 전용에서 옮김)', (t) => {
  const 잠금 = 'tests/예약사본.test.js', 이력 = 'tests/검사이력.test.js', 보통 = 'tests/다른.test.js';
  const root = 저장소(t, {
    [잠금]: "require('node:test')('잠금 실패', () => { throw Error('잠금 누락'); });\n",
    [이력]: "require('node:test')('이력', () => {});\n",
    [보통]: "require('node:test')('됨', () => {});\n",
  });
  const 기록 = [];
  const 일꾼 = (됨) => ({ 실행: (입력) => {
    기록.push([입력.시험, 입력.이PC전용]);
    return 일꾼답(입력.시험.map(() => [일꾼TAP([['서버 시험', 됨]]), 됨 ? 0 : 1]), { 못본: {} });
  } });
  const 다봄 = 관련.돌리기({ root, 시험: [잠금, 이력, 보통], 자리: false, 일꾼: 일꾼(true) });
  assert.deepEqual(기록[0], [[잠금, 이력, 보통], undefined], '이 PC 전용이 아니다');
  assert.equal(다봄.통과함, true, JSON.stringify(다봄));
  assert.equal(다봄.일꾼.이PC, undefined, '서버가 다 본 판은 이 PC가 다시 돌지 않는다');
  const 깨짐 = 관련.돌리기({ root, 시험: [잠금, 이력, 보통], 자리: false, 일꾼: 일꾼(false) });
  assert.equal(깨짐.통과함, false);
  assert.equal(깨짐.일꾼.이PC.파일, 3);
  assert.ok(깨짐.실패.some((x) => x.이름 === '잠금 실패'), JSON.stringify(깨짐.실패));
});

test('일꾼 — 학교 화면 브라우저 시험은 서버로 보내지 않고 처음부터 이 PC에 맡긴다(서버는 브라우저를 못 띄워 29건이 모두 깨졌다, 12-05)', (t) => {
  const 학교 = 'experiences/school-front/school.browser.test.mjs', 보통 = 'tests/다른.test.js';
  const root = 저장소(t, { [학교]: "import test from 'node:test';\ntest('학교', () => {});\n", [보통]: "require('node:test')('됨', () => {});\n" });
  const 기록 = [];
  const 일꾼 = { 실행: (입력) => {
    기록.push([입력.시험, 입력.이PC전용]);
    return 일꾼답(입력.시험.map(() => [일꾼TAP([['서버 시험', true]]), 0]));
  } };
  const r = 관련.돌리기({ root, 시험: [학교, 보통], 자리: false, 일꾼 });
  assert.deepEqual(기록, [[[보통], [학교]]], '학교 화면 브라우저 시험은 서버 목록에 없고 이 PC 몫으로만 넘어간다');
  assert.equal(r.통과함, true, JSON.stringify(r));
  assert.equal(r.일꾼.이PC.파일, 1);
});

test('일꾼 — 서버가 PC에 맡긴 파일을 이 PC가 한도 안에 다 못 보면 깨진 것이 없어도 면제없음으로 멈춘다(GA1 · 유호님 12-04 「막도록 고치기」)', (t) => {
  const pc = ['tests/hermes-synk-validation-data.test.cjs', 'tests/synk-id-provision-guard.test.cjs', 'tests/operations-home-automation-browser.test.cjs'];
  const 느림 = "require('node:test')('오래 걸림', () => new Promise((r) => setTimeout(r, 60000)));\n";
  const root = 저장소(t, { 'tests/다른.test.js': "require('node:test')('됨', () => {});\n",
    [pc[0]]: "require('node:test')('먼저 끝남', () => {});\n", [pc[1]]: 느림, [pc[2]]: 느림 });
  const 시험 = ['tests/다른.test.js', ...pc];
  const 일꾼 = { 실행: (입력) => 일꾼답(입력.시험.map(() => [일꾼TAP([['서버 시험', true]]), 0])) };
  const 판정 = (r) => ({ 통과함: r.통과함, 시간만넘김: 관련.시간만넘김(r), 면제없음: Boolean(r.면제없음), 실패: r.실패.length, TAP오류: r.TAP오류 ?? null });
  let 일꾼판, 이전판;
  for (const 한도ms of [6000, 15000, 30000]) {
    일꾼판 = 관련.돌리기({ root, 시험, 한도ms, 자리: false, 일꾼 });
    이전판 = 관련.돌리기({ root, 시험, 한도ms, 자리: false });
    if (결과봄(일꾼판) && 결과봄(이전판)) break;
  }
  assert.equal(일꾼판.일꾼.이PC.파일, 3, JSON.stringify(일꾼판));
  assert.equal(일꾼판.시간넘김, true, JSON.stringify(일꾼판));
  // 그 파일은 서버도 CI도 못 보니 시간 넘김 주의로 올리지 않는다 — git-publish-core는 면제없음이면 시간 넘김도 멈춤으로 본다
  assert.deepEqual(판정(일꾼판), { ...판정(이전판), 면제없음: true }, JSON.stringify({ 일꾼판, 이전판 }));
  // 끝까지 못 본 파일만 센다 — 먼저 끝난 하나는 빼고(GPT GA12)
  const 남음 = pc.filter((p) => !(일꾼판.끝난시험 || []).includes(p)).length;
  assert.ok(남음 >= 2, JSON.stringify(일꾼판));
  assert.match(일꾼판.이유, new RegExp(`이 PC에서만 볼 수 있는 파일 ${남음}개를 끝까지 못 봤다`));
  // 일꾼 없이 이 PC가 다 돌던 판의 시간 넘김은 그대로 주의다(10-22 규칙은 바꾸지 않는다)
  assert.equal(Boolean(이전판.면제없음), false, JSON.stringify(이전판));
  assert.equal(관련.시간만넘김(이전판), true, JSON.stringify(이전판));
});

test('일꾼 — PC에 맡긴 파일 하나가 깨지고 나머지가 한도에 끊겨도 면제없음이라 남의 미커밋 면제로 올리지 않는다(-b GA2)', (t) => {
  const pc = ['tests/hermes-synk-validation-data.test.cjs', 'tests/synk-id-provision-guard.test.cjs', 'tests/operations-home-automation-browser.test.cjs'];
  const 느림 = "require('node:test')('오래 걸림', () => new Promise((r) => setTimeout(r, 60000)));\n";
  const root = 저장소(t, { 'tests/다른.test.js': "require('node:test')('됨', () => {});\n",
    [pc[0]]: "require('node:test')('먼저 깨짐', () => { throw new Error('깨짐'); });\n", [pc[1]]: 느림, [pc[2]]: 느림 });
  const 시험 = ['tests/다른.test.js', ...pc];
  const 일꾼 = { 실행: (입력) => 일꾼답(입력.시험.map(() => [일꾼TAP([['서버 시험', true]]), 0])) };
  let 일꾼판;
  for (const 한도ms of [6000, 15000, 30000]) {
    일꾼판 = 관련.돌리기({ root, 시험, 한도ms, 자리: false, 일꾼 });
    if (결과봄(일꾼판) && 일꾼판.실패.length) break;
  }
  assert.equal(일꾼판.시간넘김, true, JSON.stringify(일꾼판));
  assert.ok(일꾼판.실패.length >= 1, JSON.stringify(일꾼판));
  assert.equal(관련.시간만넘김(일꾼판), false, JSON.stringify(일꾼판));
  assert.equal(일꾼판.면제없음, true, '못 본 파일이 남았으니 공용 작업본의 남의 미커밋 면제도 쓰지 않는다');
  const 남음 = pc.filter((p) => !(일꾼판.끝난시험 || []).includes(p)).length;
  assert.ok(남음 >= 2, JSON.stringify(일꾼판));
  assert.match(일꾼판.이유, new RegExp(`이 PC에서만 볼 수 있는 파일 ${남음}개를 끝까지 못 봤다`));
});

test('일꾼 CLI는 같은 크기·수정 시각·숨긴 변경과 실행 중 편집이 있어도 지정 커밋만 읽고 임시 사본을 정리한다', (t) => {
  const cli = require('../tools/일꾼시험.js');
  const 파일 = 'tests/hermes-synk-validation-data.test.cjs', 도우미 = 'tests/도우미.cjs';
  const root = 저장소(t, {
    [파일]: "module.exports = () => require('node:assert/strict').equal(require('./도우미.cjs'), 2);\n",
    [도우미]: 'module.exports = 1;\n',
    '.gitattributes': '*.cjs text eol=crlf\n',
    '희소확인.txt': '전체 체크아웃 확인용',
    '중간확인.txt': '중간 커밋의 희소 규칙 확인용',
    'tools/관련시험.js': `
      const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
      exports.돌리기 = ({root, 시험}) => {
        const origin = cp.execFileSync('git', ['remote', 'get-url', 'origin'], {cwd:root, encoding:'utf8'}).trim();
        const 원본 = path.join(origin, 'tests/도우미.cjs'), 원래내용 = fs.readFileSync(원본), 시각 = fs.statSync(원본);
        try {
          fs.writeFileSync(원본, 'module.exports = 2;\\r\\n');
          fs.utimesSync(원본, 시각.atime, 시각.mtime);
          let 통과함 = true;
          try { require(path.join(root, 시험[0]))(); } catch { 통과함 = false; }
          const ref = cp.execFileSync('git', ['rev-parse', 'origin/master'], {cwd:root, encoding:'utf8'}).trim();
          const CRLF = fs.readFileSync(path.join(root, 'tests/도우미.cjs'), 'utf8').endsWith('\\r\\n');
          return {통과함, ref, CRLF, root, 독립:fs.statSync(path.join(root,'.git')).isDirectory(),
            확인파일:['희소확인.txt','중간확인.txt'].map((p) => fs.existsSync(path.join(root,p)))};
        } finally { fs.writeFileSync(원본, 원래내용); fs.utimesSync(원본, 시각.atime, 시각.mtime); }
      };
    `,
  });
  const g = (...a) => execFileSync('git', a, {cwd: root, encoding:'utf8', stdio:'pipe'}).trim();
  const 옛판 = g('rev-parse', 'HEAD');
  const 실행기파일 = path.join(root, 'tools', '일꾼시험.js');
  fs.copyFileSync(require.resolve('../tools/일꾼시험.js'), 실행기파일);
  // 임시 사본의 실행기는 사본 안에 둔 정적 require 한 줄을 별도 프로세스로 돌려 부른다(__dirname이 사본을 가리켜야 HEAD 희소 규칙을 본다)
  const 사본실행 = (원천, ...인자) => {
    // Windows에서 Git 쓰기 수를 정할 때 쓰는 실제 모듈도 실행기 옆에 둔다. 시험할 커밋은 바꾸지 않는다.
    fs.mkdirSync(path.join(원천, 'tools/lib'), { recursive: true });
    for (const 이름 of ['ego차례.js', '관련시험몰이.cjs']) {
      fs.copyFileSync(path.join(__dirname, '../tools/lib', 이름), path.join(원천, 'tools/lib', 이름));
    }
    const 부름 = path.join(원천, 'tools', '사본부름.cjs');
    fs.writeFileSync(부름, "const r = require('./일꾼시험.js').PC커밋시험(...JSON.parse(process.argv[2]));\nrequire('node:fs').writeFileSync(process.argv[3], JSON.stringify(r));\n");
    const 답 = path.join(원천, '.git', '사본답.json');
    const p = spawnSync(process.execPath, [부름, JSON.stringify(인자), 답], { cwd: 원천, encoding: 'utf8', windowsHide: true });
    if (p.status !== 0) throw new Error(p.stderr || String(p.error));
    return JSON.parse(fs.readFileSync(답, 'utf8'));
  };
  assert.deepEqual(사본실행(root, root, 옛판, [파일]).확인파일, [true,true], '시험 커밋과 실행기 HEAD에 규칙이 없으면 전부 꺼낸다');
  const 규칙 = path.join(root, 'tools/lib/일꾼자리희소.txt');
  fs.mkdirSync(path.dirname(규칙), {recursive:true});
  fs.writeFileSync(규칙, '/*\n!/중간확인.txt\n');
  fs.writeFileSync(path.join(root, 도우미), 'module.exports = 2;\r\n');
  g('add', '--', 도우미, 'tools/lib/일꾼자리희소.txt');
  g('-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', 'commit', '-qm', '고친 판');
  const 중간판 = g('rev-parse', 'HEAD');
  fs.writeFileSync(규칙, '/*\n!/희소확인.txt\n');
  g('add', '--', 'tools/lib/일꾼자리희소.txt');
  g('-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', 'commit', '-qm', '실행기 HEAD의 다른 규칙');
  const 새판 = g('rev-parse', 'HEAD');
  fs.writeFileSync(규칙, '/*\n!/tools/관련시험.js\n');
  const 시각 = fs.statSync(path.join(root, 도우미));
  g('update-index', '--assume-unchanged', '--', 도우미);
  g('update-index', '--skip-worktree', '--', 파일);
  fs.writeFileSync(path.join(root, 도우미), 'module.exports = 9;\r\n');
  fs.utimesSync(path.join(root, 도우미), 시각.atime, 시각.mtime);
  for (const [머리, 통과, 확인파일] of [[옛판, false, [false,true]], [중간판, true, [true,false]], [새판, true, [false,true]]]) {
    const 판 = 사본실행(root, root, 머리, [파일]);
    assert.deepEqual([판.통과함, 판.ref, 판.CRLF, 판.독립], [통과, 머리, true, true]);
    assert.deepEqual(판.확인파일, 확인파일, '규칙이 없는 옛판에서만 실행기 HEAD를 사용하고, 중간판의 규칙이 HEAD보다 우선한다');
    assert.equal(fs.existsSync(판.root), false);
  }
  assert.equal(fs.readFileSync(path.join(root, 도우미), 'utf8'), 'module.exports = 9;\r\n');
  const 잘못된원천 = 저장소(t, {'tools/일꾼시험.js':fs.readFileSync(실행기파일), 'tools/lib/일꾼자리희소.txt/잘못된종류':'폴더'});
  assert.throws(() => 사본실행(잘못된원천, root, 옛판, [파일]), /HEAD 희소 규칙 읽기 실패/, '경로가 있어도 blob을 읽지 못하면 중단한다');
  execFileSync('git', ['symbolic-ref', 'HEAD', 'refs/heads/없는판'], {cwd:잘못된원천});
  assert.throws(() => 사본실행(잘못된원천, root, 옛판, [파일]), /HEAD 희소 규칙 조회 실패/, 'HEAD 트리를 읽지 못하면 중단한다');
  const 한도 = { 통과함: false, 시간넘김: true, 실패수: 0, 취소: 0, 실패: [] };
  const 실패 = { 통과함: false, 실패수: 1, 실패: [{ 이름: 'PC 단언' }] };
  assert.equal(cli.실패판([한도, 실패]), 실패);
  assert.equal(cli.실패판([{ 통과함: true }, 한도]), 한도);
});

test('일꾼 PC 사본에서는 원본 node_modules와 외부 NODE_OPTIONS를 물려받지 않고 명시한 런타임을 쓴다', (t) => {
  const pkg = {name:'pc-fixture', version:'1.0.0'}, 파일 = 'tests/operations-home-automation-browser.test.cjs';
  const root = 저장소(t, {
    [파일]: '', 'package.json': JSON.stringify(pkg),
    'package-lock.json': JSON.stringify({...pkg, lockfileVersion:3, requires:true, packages:{'':pkg}}),
    'tools/관련시험.js': `
      const path=require('node:path'), cp=require('node:child_process');
      exports.돌리기 = ({root}) => {
        const 명시한런타임 = path.resolve(root,'..','명시한런타임');
        const 선택 = require(require.resolve('pc-only-package', {paths:[root, 명시한런타임]}));
        let cjs = ''; try { require('pc-only-package'); } catch (e) { cjs = e.code; }
        let 홈 = ''; try { require('worker-global-path-fixture'); } catch (e) { 홈 = e.code; }
        const esm = cp.spawnSync(process.execPath, ['--input-type=module','-e',
          "try { await import('pc-only-package'); } catch(e) { console.log(e.code); }"], {encoding:'utf8'});
        return {선택, cjs, 홈, esm:esm.stdout.trim(), 기존환경:process.env.NODE_PATH || null};
      };`,
  });
  for (const [dir, 값] of [[root, '원본'], [path.join(root,'.tmp','명시한런타임'), '명시한 런타임']]) {
    const 모듈 = path.join(dir,'node_modules','pc-only-package');
    fs.mkdirSync(모듈, {recursive:true});
    fs.writeFileSync(path.join(모듈,'index.js'), 'module.exports=' + JSON.stringify(값));
  }
  const g = (...a) => execFileSync('git',a,{cwd:root,encoding:'utf8',stdio:'pipe'}).trim();
  const cli = require('../tools/일꾼시험.js');
  const 가짜홈 = path.join(root,'.tmp','시험홈'), 홈패키지 = path.join(가짜홈,'.node_modules','worker-global-path-fixture');
  fs.mkdirSync(홈패키지,{recursive:true});
  fs.writeFileSync(path.join(홈패키지,'index.js'),"module.exports='홈 패키지';");
  const 이전 = {NODE_OPTIONS:process.env.NODE_OPTIONS, NODE_PATH:process.env.NODE_PATH, HOME:process.env.HOME, USERPROFILE:process.env.USERPROFILE};
  try {
    process.env.HOME = 가짜홈; process.env.USERPROFILE = 가짜홈;
    const 기본 = execFileSync(process.execPath,['-p',"require('worker-global-path-fixture')"], {cwd:root,encoding:'utf8',env:{...process.env,NODE_OPTIONS:'',NODE_PATH:''}});
    assert.equal(기본.trim(), '홈 패키지', '기본 Node 탐색에서는 임시 홈의 패키지를 읽는다');
    process.env.NODE_OPTIONS = '--require=pc-no-such-preload';
    process.env.NODE_PATH = path.join(root,'node_modules');
    const 결과 = cli.PC커밋시험(root,g('rev-parse','HEAD'),[파일]);
    assert.deepEqual(결과,{선택:'명시한 런타임',cjs:'MODULE_NOT_FOUND',홈:'MODULE_NOT_FOUND',esm:'ERR_MODULE_NOT_FOUND',기존환경:null});
    g('rm','--','package-lock.json');
    g('-c','user.name=시험','-c','user.email=t@example.invalid','commit','-qm','잠금 없음');
    assert.throws(() => cli.PC커밋시험(root,g('rev-parse','HEAD'),[파일]), /package-lock[.]json/);
  } finally {
    for (const [k,v] of Object.entries(이전)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('일꾼 — 시험이 안 돌았거나(되돌림) 일꾼이 던지거나 시간을 넘기거나 장부 · TAP을 믿을 수 없으면 이 PC에서 돈다', (t) => {
  const root = 일꾼저장소(t);
  let 부름 = 0;
  const 되돌림 = 관련.돌리기({ root, 시험: ['tests/깨짐.test.js'], 자리: false, 일꾼: { 실행: () => { 부름++; return { 되돌림: '일꾼 준비 실패 202' }; } } });
  assert.equal(되돌림.통과함, false, '이 PC 판이 돌아 깨짐을 잡는다');
  assert.equal(부름, 2, '꾸러미 받기 실패(202)는 한 번 더 일꾼으로 돌아 본다(12-18)');
  assert.deepEqual(되돌림.일꾼, { 결과: '못 씀', 까닭: '일꾼 준비 실패 202', 다시: '일꾼 준비 실패 202' });
  let 던진수 = 0;
  const 던짐 = 관련.돌리기({ root, 시험: ['tests/됨.test.js'], 자리: false, 일꾼: { 실행: () => { 던진수++; throw new Error('ssh 없음'); } } });
  assert.equal(던짐.통과함, true);
  assert.equal(던진수, 1, '일꾼이 던지면 다시 돌지 않는다');
  assert.match(던짐.일꾼.까닭, /ssh 없음/);
  const 중간 = ['TAP version 13', 'ok 1 - 앞 시험', ''].join('\n');
  const 넘김 = 관련.돌리기({ root, 시험: ['tests/깨짐.test.js'], 자리: false, 일꾼: { 실행: () => 일꾼답([[중간, null]], { 끊김: true, 초: 300 }) } });
  assert.equal(넘김.통과함, false, '서버 시간 넘김은 통과로 치지 않고 이 PC 판이 깨짐을 잡는다');
  assert.deepEqual(넘김.실패.map((x) => x.이름), ['일부러 깨짐']);
  assert.equal(넘김.일꾼.결과, '시간 넘김');
  const 됨TAP = 일꾼TAP([['됨', true]]);
  for (const [이름, 답] of [
    ['빈 TAP', 일꾼답([['', 0]])],
    ['TAP이 없음', 일꾼답([[null, 0]])],
    ['장부 머리 수가 다름', { ...일꾼답([[됨TAP, 0]]), 장부글: '{"몰이판":1,"수":2}\n{"번호":0,"시작":true}\n{"번호":0,"종료":0,"신호":null}\n{"끝":true}\n' }],
    ['장부 없음', { ...일꾼답([[됨TAP, 0]]), 장부글: null }],
  ]) {
    const r = 관련.돌리기({ root, 시험: ['tests/됨.test.js'], 자리: false, 일꾼: { 실행: () => 답 } });
    assert.equal(r.통과함, true, `${이름}: 일꾼 통과가 아니다 — 이 PC에서 다시 돌아 통과한다 ${JSON.stringify(r)}`);
    assert.equal(r.일꾼.결과, '깨짐', 이름);
  }
});

test('일꾼 — 되돌았으면 다시 돌 만할 때 한 번 더 일꾼으로 돌고 된 판을 쓴다, 다시 돌아도 같을 까닭은 한 번만 부른다(12-18)', (t) => {
  const root = 일꾼저장소(t), 받은 = [];
  // 이 PC에서 돌면 깨지는 시험이다 — 통과함이 참이면 이 PC 판이 돌지 않고 둘째 일꾼 판을 쓴 것이다
  const 답들 = [{ 되돌림: '일꾼 접속이 끝까지 가지 않았다(ssh 255) — Connection reset' }, 일꾼답([[일꾼TAP([['일부러 깨짐', true]]), 0]], { 초: 7 })];
  const r = 관련.돌리기({ root, 시험: ['tests/깨짐.test.js'], 자리: false, 일꾼: { 실행: (입력) => { 받은.push(입력); return 답들.shift(); } } });
  assert.equal(r.통과함, true, JSON.stringify(r));
  assert.equal(받은.length, 2);
  assert.deepEqual(받은.map((x) => x.시험), [['tests/깨짐.test.js'], ['tests/깨짐.test.js']], '둘째 판도 같은 시험을 보낸다');
  assert.equal(r.일꾼.결과, '통과');
  assert.match(r.일꾼.다시, /ssh 255/);
  assert.ok(r.일꾼.초 >= 7 && r.초 >= 7, '된 판의 초에 되돌았던 첫 판의 초를 더한다');
  // 다시 돌아도 같을 까닭 · SSH 한도를 다 쓴 판 · 다시 올리기 실패는 한 번만 부르고 전처럼 이 PC에서 돈다
  for (const 까닭 of ['일꾼 준비 실패 213 — [일꾼] /tmp 임시 파일 수 부족', '일꾼 준비 실패 208 — [일꾼] 커밋에 시험 파일이 없다', '일꾼 접속이 끝까지 가지 않았다(ETIMEDOUT)',
    '꾸러미를 다시 올리지 못했다 — disk full']) {
    let 부름 = 0;
    const 한번 = 관련.돌리기({ root, 시험: ['tests/됨.test.js'], 자리: false, 일꾼: { 실행: () => { 부름++; return { 되돌림: 까닭 }; } } });
    assert.equal(부름, 1, 까닭);
    assert.equal(한번.통과함, true, 까닭);
    assert.deepEqual(한번.일꾼, { 결과: '못 씀', 까닭 }, 까닭);
  }
  // 첫 판이 10분(다시한도초)을 넘겨 되돌았으면 다시 돌지 않는다 — 그만큼 또 기다린다
  assert.equal(관련.다시돌만한가({ 되돌림: '일꾼 준비 실패 204' }, 600), true);
  assert.equal(관련.다시돌만한가({ 되돌림: '일꾼 준비 실패 204' }, 601), false);
  assert.equal(관련.다시돌만한가({ 되돌림: '일꾼 오류 — x', 던짐: true }, 1), false);
  assert.equal(관련.다시돌만한가({ 몰이: {} }, 1), false, '되돌림이 아니면 다시 돌 것이 없다');
});

test('일꾼 — 두 번 다 되돌았거나 준비가 다시 해 볼 만한 까닭으로 못 썼는데 이 PC가 한도 안에 다 돌 수 없으면 시작하지 않고 멈춘다(12-18 미리멈춤)', (t) => {
  const root = 일꾼저장소(t);
  const 한도ms = 60e3;
  const 감당 = 관련.이PC감당수({ 한도ms });
  assert.equal(감당, Math.floor(60 * 관련.이PC동시() / 30), '한도초 × 동시 ÷ 파일당 30초');
  assert.equal(관련.이PC감당수({ 한도ms: 15 * 60e3, env: {}, platform: 'win32', 코어: 24 }), 120, '이 PC(24코어 · 동시 4)는 15분에 120개');
  assert.equal(관련.이PC감당수({ 한도ms: 30 * 60e3, env: {}, platform: 'win32', 코어: 24 }), 120, '한도가 30분이 돼도 120개다 — 전에 시작하지 않고 멈추던 크기는 그대로 멈춘다');
  assert.equal(관련.이PC감당수({ 한도ms: 0 }), Infinity, '한도가 없으면 멈추지 않는다');
  // 감당보다 하나 많은 파일 — 이 PC에서 돌면 없는 파일이라 깨진다. 시작하지 않았으면 셈이 0이고 실패가 없다.
  const 많은 = Array.from({ length: 감당 + 1 }, (_, i) => `tests/없음${i}.test.js`);
  const ssh끊김 = '일꾼 접속이 끝까지 가지 않았다(ssh 255)';
  let 부름 = 0;
  const r = 관련.돌리기({ root, 시험: 많은, 자리: false, 한도ms, 일꾼: { 실행: () => { 부름++; return { 되돌림: ssh끊김 }; } } });
  assert.equal(부름, 2, '한 번 더 일꾼으로 돌아 본다');
  assert.equal(r.통과함, false);
  assert.equal(r.면제없음, true, '깨진 것이 없어도 시간 넘김 주의나 남의 미커밋 면제로 올리지 않는다');
  assert.deepEqual(r.미리멈춤, { 파일: 감당 + 1, 감당, 한도분: 1 });
  assert.deepEqual([r.시험, r.실패.length, r.자리], [0, 0, undefined], '자리를 잡지도 시험을 돌지도 않았다');
  assert.equal(관련.시간만넘김(r), false);
  assert.equal(r[관련.희소기록표], undefined, '희소 판정을 붙이지 않는다 — 붙이면 git-publish-core가 재실행으로 간다');
  assert.deepEqual(r.일꾼, { 결과: '못 씀', 까닭: ssh끊김, 다시: ssh끊김 });
  assert.match(r.이유, new RegExp(`이 PC가 1분 안에 돌 수 있는 파일은 ${감당}개쯤인데 ${감당 + 1}개라 시작하지 않았다`));
  // 준비가 다시 해 볼 만한 까닭으로 못 쓴 판(일꾼못씀)도 같다
  const 멎음 = '일꾼 서버가 켜져 있지만 대답이 없다(멎음) — node tools/일꾼서버.js --다시켜기로 다시 켠다';
  const 못씀 = 관련.돌리기({ root, 시험: 많은, 자리: false, 한도ms, 일꾼못씀: 멎음 });
  assert.equal(못씀.미리멈춤?.파일, 감당 + 1, JSON.stringify(못씀));
  assert.deepEqual(못씀.일꾼, { 결과: '못 씀', 까닭: 멎음 });
  // 한도 안에 다 돌 수 있는 판은 전처럼 이 PC에서 돈다(일꾼을 못 쓴 까닭은 git-publish-core가 붙인다)
  const 적은 = 관련.돌리기({ root, 시험: ['tests/깨짐.test.js'], 자리: false, 한도ms, 일꾼못씀: 멎음 });
  assert.equal(적은.미리멈춤, undefined);
  assert.equal(적은.통과함, false, '이 PC 판이 돌아 깨짐을 잡는다');
  assert.deepEqual(적은.실패.map((x) => x.이름), ['일부러 깨짐']);
  // 일꾼이 멀쩡하면 고른 파일이 감당보다 많아도 전과 같다 — 서버가 다 돌고 이 PC 몫이 없다
  const 됨들 = Array.from({ length: 감당 + 1 }, (_, i) => `tests/됨${i}.test.js`);
  const root2 = 저장소(t, Object.fromEntries(됨들.map((p) => [p, "require('node:test')('됨', () => {});\n"])));
  const 서버답 = 일꾼답(됨들.map(() => [일꾼TAP([['됨', true]]), 0]), { 초: 9 });
  const 멀쩡 = 관련.돌리기({ root: root2, 시험: 됨들, 자리: false, 한도ms, 일꾼: { 실행: () => 서버답 } });
  assert.equal(멀쩡.미리멈춤, undefined);
  assert.equal(멀쩡.통과함, true, JSON.stringify(멀쩡.이유));
  assert.deepEqual(멀쩡.일꾼, { 결과: '통과', 초: 9 });
});

test('일꾼으로 — 서버 몰이가 종료 0과 장부 끝 줄로 끝나지 않았으면 판정이 통과여도 통과로 치지 않는다(일꾼몰이 GPT GA1 · GA2)', (t) => {
  const root = 일꾼저장소(t);
  const 됨 = [[일꾼TAP([['됨', true]]), 0]];
  const 끝없는 = (답) => ({ ...답, 장부글: 답.장부글.replace('{"끝":true}\n', '') });
  for (const [이름, 답] of [['종료 137', { ...일꾼답(됨), 몰이: { status: 137, signal: null } }], ['신호', { ...일꾼답(됨), 몰이: { status: null, signal: 'SIGKILL' } }], ['끝 줄 없음', 끝없는(일꾼답(됨))]]) {
    const r = 관련.일꾼으로({ root, 시험: ['tests/됨.test.js'], 새파일: [], 한도ms: 300e3, 일꾼: { 실행: () => 답 } });
    assert.equal(r.통과함, false, 이름);
    assert.match(r.이유, /서버 몰이가 제대로 끝나지 않았다/, 이름);
  }
  // 이 PC에서 돌면 깨지는 파일을 서버가 통과로 적었지만 몰이가 137로 끝났다 — 통과로 치지 않고 이 PC에서 다시 돌아 깨짐을 잡는다
  const r = 관련.돌리기({ root, 시험: ['tests/깨짐.test.js'], 자리: false, 일꾼: { 실행: () => ({ ...일꾼답([[일꾼TAP([['일부러 깨짐', true]]), 0]]), 몰이: { status: 137, signal: null } }) } });
  assert.equal(r.통과함, false, JSON.stringify(r));
  assert.deepEqual(r.실패.map((x) => x.이름), ['일부러 깨짐']);
});

test('일꾼 — 서버에서 통과해도 서버에 없는 준비물(SYNK-talk · 크롬 · 윈도우 · git 밖 자료)에 기대거나 서버에서 건너뛴 시험이 있는 파일은 이 PC에서 한 번 더 돈다(Fable 11-26 A′ · 일꾼몰이 GPT GA3)', (t) => {
  const root = 저장소(t, {
    'tests/형제.test.js': "// ../SYNK-talk가 없으면 건너뛴다\nconst { test } = require('node:test'); const assert = require('node:assert');\ntest('형제 꼴', () => { assert.equal(1, 2); });\n",
    'tests/도우미.js': "module.exports = { 크롬있음: false };\n",
    'tests/도우미씀.test.js': "require('./도우미.js'); require('node:test')('도우미씀', () => {});\n",
    'tests/보통.test.js': "const { test } = require('node:test'); const assert = require('node:assert');\ntest('보통 깨짐', () => { assert.equal(1, 2); });\n",
    'tools/잠금.js': "module.exports = process.platform === 'win32' ? 'win' : 'posix';\n",
    'tests/도구씀.test.js': "require('../tools/잠금.js'); require('node:test')('도구씀', () => {});\n",
    'tools/os갈래.js': "module.exports = require('node:os').platform() === 'win' + '32';\n",
    'tests/os씀.test.js': "require('../tools/os갈래.js'); require('node:test')('os씀', () => {});\n",
  });
  assert.deepEqual(관련.환경시험(root, ['tests/형제.test.js', 'tests/도우미씀.test.js', 'tests/도구씀.test.js', 'tests/os씀.test.js', 'tests/보통.test.js', 'tests/없음.test.js']),
    ['tests/형제.test.js', 'tests/도우미씀.test.js', 'tests/도구씀.test.js', 'tests/os씀.test.js', 'tests/없음.test.js'],
    '파일 글과 그 파일이 불러오는 도우미 · 도구의 글을 보고(도구의 process.platform 갈래 — Fable 설계 검토 일꾼몰이), 못 읽으면 기댄다고 본다');
  const 서버통과 = (결과들) => ({ 실행: () => 일꾼답(결과들.map((x) => [일꾼TAP([x]), 0]), { 초: 5 }) });
  const 깨짐 = 관련.돌리기({ root, 시험: ['tests/형제.test.js', 'tests/보통.test.js'], 자리: false, 일꾼: 서버통과([['형제 꼴', true], ['보통 깨짐', true]]) });
  assert.equal(깨짐.통과함, false, '준비물에 기대는 파일이 이 PC에서 깨지면 깨짐이다');
  assert.deepEqual(깨짐.실패.map((x) => x.이름), ['형제 꼴'], '이 PC에서는 그 파일만 돈다');
  assert.deepEqual([깨짐.일꾼.이PC.파일, 깨짐.일꾼.이PC.결과], [1, '깨짐']);
  const 됨 = 관련.돌리기({ root, 시험: ['tests/도우미씀.test.js', 'tests/보통.test.js'], 자리: false, 일꾼: 서버통과([['도우미씀', true], ['보통 깨짐', true]]) });
  assert.equal(됨.통과함, true, JSON.stringify(됨));
  assert.deepEqual([됨.일꾼.결과, 됨.일꾼.이PC.결과], ['통과', '통과']);
  // 무늬가 없어도 서버가 건너뛴 시험이 있는 파일은 이 PC에서 돈다 — 보통.test.js는 이 PC에서 깨진다
  const 건너뜀 = 관련.돌리기({ root, 시험: ['tests/도우미씀.test.js', 'tests/보통.test.js'], 자리: false, 일꾼: 서버통과([['도우미씀', true], ['보통 깨짐', true, true]]) });
  assert.equal(건너뜀.통과함, false, JSON.stringify(건너뜀));
  assert.deepEqual(건너뜀.실패.map((x) => x.이름), ['보통 깨짐']);
  assert.deepEqual(관련.이PC볼파일(root, ['tests/도우미씀.test.js', 'tests/보통.test.js'], { 건너뛴파일: ['tests/보통.test.js'] }), ['tests/도우미씀.test.js', 'tests/보통.test.js']);
  // 서버가 그 커밋에서 셈한 이 PC 파일도 이 PC에서 돈다(일꾼몰이-5 GA3) — 이 PC 작업본에는 무늬가 없는 보통.test.js
  const 서버셈 = 관련.돌리기({ root, 시험: ['tests/보통.test.js'], 자리: false, 일꾼: { 실행: () => 일꾼답([[일꾼TAP([['보통 깨짐', true]]), 0]], { 환경: ['tests/보통.test.js'] }) } });
  assert.equal(서버셈.통과함, false, JSON.stringify(서버셈));
  assert.deepEqual(서버셈.실패.map((x) => x.이름), ['보통 깨짐']);
});

/** 시험마다 돈 이름을 남기는 저장소 — 이 PC가 무엇을 돌았는지 본다. */
function 남기는저장소(t, 파일들) {
  const 머리 = "const { test } = require('node:test'); const 남김 = (이름) => require('node:fs').appendFileSync(require('node:path').join(__dirname, '..', '돈것'), 이름 + '\\n');\n";
  const root = 저장소(t, Object.fromEntries(Object.entries(파일들).map(([p, 글]) => [p, 머리 + 글])));
  const 돈것 = () => {
    const f = path.join(root, '돈것'), 줄들 = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n') : [];
    fs.rmSync(f, { force: true });
    return 줄들.sort();
  };
  return { root, 돈것 };
}

test('일꾼 — 서버가 못 본 시험의 이름을 보내오면 이 PC는 그 시험만 돌고, 이름으로 못 보면 파일 전체를 돈다(12-15)', (t) => {
  const 갈림 = 'tests/갈림.test.js', 낱말만 = 'tests/낱말만.test.js', 차례 = 'tests/차례.test.js', 바뀜 = 'tests/바뀜.test.js';
  const { root, 돈것 } = 남기는저장소(t, {
    [갈림]: "for (const 이름 of ['서버가 봄', '건너뜀', '말없이 지남']) test(이름, () => 남김(이름));\n",
    [낱말만]: "// process.platform\ntest('낱말만', () => 남김('낱말만'));\n",
    [차례]: "let 준비 = false; test('먼저', () => { 준비 = true; 남김('먼저'); }); test('나중', () => { 남김('나중'); if (!준비) throw Error('앞 시험이 안 돌았다'); });\n",
    [바뀜]: "test('새 이름', () => { 남김('새 이름'); throw Error('깨짐'); });\n",
  });
  const 갈림TAP = 일꾼TAP([['서버가 봄', true], ['건너뜀', true, true], ['말없이 지남', true]]);
  const 돌리기 = (시험, 파일들, 덧) => 관련.돌리기({ root, 시험, 자리: false, 일꾼: { 실행: () => 일꾼답(파일들, 덧) } });
  // 환경 낱말이 있을 뿐 서버가 못 본 시험이 없는 파일은 이 PC에서 돌지 않는다 — 예전에는 파일째 다시 돌았다
  const r = 돌리기([갈림, 낱말만], [[갈림TAP, 0], [일꾼TAP([['낱말만', true]]), 0]], { 환경: [갈림, 낱말만], 못본: { [갈림]: { 무늬: ['/^말없이 지남$/'] } } });
  assert.equal(r.통과함, true, JSON.stringify(r));
  assert.deepEqual(돈것(), ['건너뜀', '말없이 지남']);
  assert.deepEqual([r.일꾼.이PC.파일, r.시험, r.통과, r.건너뜀], [1, 4, 3, 1], '셈은 서버 것이다');
  assert.match(r.이유, /일꾼 서버.*tests\/갈림\.test\.js/, '이름만 돈 파일의 읽기는 일부라, 서버가 읽음을 안 보냈으면 못 봄으로 남는다');
  // 앞 시험이 있어야 되는 시험은 이름으로 돌면 깨진다 — 파일 전체를 다시 돌아 그 결과를 따른다
  const 이어짐 = 돌리기([차례], [[일꾼TAP([['먼저', true], ['나중', true]]), 0]], { 못본: { [차례]: { 무늬: ['/^나중$/'] } } });
  assert.equal(이어짐.통과함, true, JSON.stringify(이어짐));
  assert.deepEqual(돈것(), ['나중', '나중', '먼저']);
  // 이 PC의 글에 그 이름이 없으면 node --test는 아무것도 안 돌고 통과로 끝난다 — 통과로 치지 않고 파일 전체를 돈다
  const 없는이름 = 돌리기([바뀜], [[일꾼TAP([['옛 이름', true]]), 0]], { 못본: { [바뀜]: { 무늬: ['/^옛 이름$/'] } } });
  assert.deepEqual([없는이름.통과함, 없는이름.실패.map((x) => x.이름), 돈것()], [false, ['새 이름'], ['새 이름']], JSON.stringify(없는이름));
  const 전체 = 돌리기([갈림], [[갈림TAP, 0]], { 못본: { [갈림]: { 전체: '이름으로 못 짚음' } } });
  assert.equal(전체.통과함, true, JSON.stringify(전체));
  assert.deepEqual(돈것(), ['건너뜀', '말없이 지남', '서버가 봄']);
});

test('이PC몫 — 못 보면 멈출 파일부터 돌고, 바꾼 코드는 가장 가까운 시험 가운데 빨리 끝나는 셋까지 파일째 본다(12-15)', (t) => {
  const 시험 = ['느린끝.test.js', '가.test.js', '나.test.js', '다.test.js', '라.test.js', '건너뜀.test.js', '깨짐.test.js', '전용.test.js', '못끝냄.test.js', '무관.test.js'];
  const 글들 = Object.fromEntries(시험.map((p) => [p, "require('node:test')('됨', () => {});\n"]));
  const root = 저장소(t, 글들);
  const 원격 = { 이PC전용: ['전용.test.js'], 실패: [{ 이름: 'x', 파일: '깨짐.test.js' }], 서버환경: ['느린끝.test.js', '가.test.js', '나.test.js', '다.test.js', '라.test.js'] };
  const 서버봄 = { 깨끗: new Set(['느린끝.test.js', '가.test.js', '나.test.js', '다.test.js', '라.test.js', '건너뜀.test.js', '무관.test.js']),
    건너뜀: { '건너뜀.test.js': { 무늬: ['/^나$/'] } }, 못본: { '건너뜀.test.js': { 무늬: ['/^가$/'] }, '라.test.js': { 무늬: ['/^라$/'] } },
    초: { '느린끝.test.js': 40, '가.test.js': 3, '나.test.js': 1, '다.test.js': 2, '라.test.js': 4, '건너뜀.test.js': 1, '무관.test.js': 1 } };
  const 가까운 = { 'tools/가.js': ['느린끝.test.js', '가.test.js', '나.test.js', '다.test.js', '라.test.js', '무관.test.js'], 'tools/느림.js': ['느린끝.test.js'], 'tools/무관.js': ['무관.test.js'] };
  const r = 관련.이PC몫(root, 시험, 원격, 서버봄, 가까운);
  // 느린끝은 서버에서 40초라 가.js 몫으로는 고르지 않지만, 느림.js의 가까운 시험이 그것뿐이라 하나는 꼭 돈다. 무관은 윈도우 갈래에 안 닿는다.
  // 못끝냄은 서버도 CI도 못 보는 것이 없어 마지막이다
  assert.deepEqual(r.차례, ['느린끝.test.js', '가.test.js', '나.test.js', '다.test.js', '라.test.js', '건너뜀.test.js', '깨짐.test.js', '전용.test.js', '못끝냄.test.js']);
  assert.deepEqual(r.무늬, { '라.test.js': ['/^라$/'], '건너뜀.test.js': ['/^가$/', '/^나$/'] }, '나머지는 파일 전체다');
  assert.deepEqual([...r.꼭].sort(), ['가.test.js', '건너뜀.test.js', '나.test.js', '느린끝.test.js', '다.test.js', '라.test.js', '전용.test.js']);
  assert.deepEqual(r.느린코드, ['tools/느림.js'], '가까운 시험이 모두 느린 코드는 하나를 통째로 돌고 알린다');
  assert.equal(r.가벼움, false, '얼마나 걸릴지 모르는 파일(PC 전용 · 깨짐 · 못 끝냄)이 있으면 여느 줄에 선다');
  // 이름만 돌거나 서버에서 15초 안에 끝난 파일 열여섯까지가 가벼운 몫이다
  const 여럿 = Array.from({ length: 17 }, (_, i) => `${i}.test.js`);
  const 몫 = (시험, 초) => 관련.이PC몫('없는 폴더', 시험, { 실패: [], 서버환경: [] },
    { 깨끗: new Set(시험), 건너뜀: {}, 못본: Object.fromEntries(시험.map((p, i) => [p, i ? { 무늬: ['/^가$/'] } : { 전체: '못 짚음' }])), 초: Object.fromEntries(시험.map((p) => [p, 초])) }, null).가벼움;
  assert.deepEqual([몫(여럿.slice(1), 15), 몫(여럿.slice(1), 16), 몫(여럿, 15)], [true, false, false]);
  // 서버가 못 끝낸 파일에 서버가 못 본 시험이 있으면 그 파일도 꼭 봐야 한다(유호님 12-04 「막도록 고치기」)
  assert.equal(관련.이PC몫(root, 시험, 원격, { ...서버봄, 못본: { ...서버봄.못본, '못끝냄.test.js': { 무늬: ['/^윈도우$/'] } } }, null).꼭.has('못끝냄.test.js'), true);
  // 서버가 끝내지 못했거나 깨뜨린 파일은 못본 셈이 없어도 예전 규칙(이 PC의 환경시험)에 들면 꼭 본다 — 건너뜀이 찍히기 전에 끊겼을 수 있다
  // (GPT GA2 · GA3 · 카본 A1). 가까운 시험도 서버 환경시험이 아니어도 이 PC의 환경시험이면 든다(GPT GA4).
  const 윈도우글 = "require('node:test')('윈도우', () => { if (process.platform === 'win32') require('node:assert').ok(1); });\n";
  const 환경root = 저장소(t, { ...글들, '못끝냄.test.js': 윈도우글, '무관.test.js': 윈도우글 });
  const 환경판 = 관련.이PC몫(환경root, 시험, 원격, 서버봄, 가까운);
  assert.equal(환경판.꼭.has('못끝냄.test.js'), true, 'GA3 — 못본 셈이 있어도 서버가 못 끝낸 환경시험은 꼭이다');
  assert.equal(관련.이PC몫(환경root, 시험, 원격, { ...서버봄, 못본: null }, null).꼭.has('못끝냄.test.js'), true, 'GA2 — 못본 셈이 없을 때도');
  assert.equal(관련.이PC몫(root, 시험, 원격, { ...서버봄, 못본: null }, null).꼭.has('못끝냄.test.js'), false, '환경에 닿지 않는 파일은 서버가 못 끝냈을 뿐이다');
  assert.deepEqual([환경판.차례.includes('무관.test.js'), 환경판.꼭.has('무관.test.js'), r.차례.includes('무관.test.js')], [true, true, false]);
});

test('이PC몫 — 이번 push에 뜨는 윈도우 CI가 파일째 도는 시험은 서버가 깨끗이 끝낸 파일에서만 빼고, 느린코드 · 안읽어뺌과 겹쳐 세지 않는다(12-17)', () => {
  const 시험 = ['느린끝.test.js', '가.test.js', '라.test.js', '건너뜀.test.js', '깨짐.test.js', '전용.test.js', '무관.test.js'];
  const 원격 = { 이PC전용: ['전용.test.js'], 실패: [{ 이름: 'x', 파일: '깨짐.test.js' }], 서버환경: null };
  const 서버봄 = { 깨끗: new Set(['느린끝.test.js', '가.test.js', '라.test.js', '건너뜀.test.js', '무관.test.js']),
    건너뜀: { '건너뜀.test.js': { 무늬: ['/^나$/'] } }, 못본: { '건너뜀.test.js': { 무늬: ['/^가$/'] }, '라.test.js': { 무늬: ['/^라$/'] } },
    초: { '느린끝.test.js': 40, '가.test.js': 3, '라.test.js': 4, '건너뜀.test.js': 1, '무관.test.js': 1 } };
  const 가까운 = { 'tools/가.js': ['가.test.js'], 'tools/느림.js': ['느린끝.test.js'] };
  const 예전 = 관련.이PC몫('없는 폴더', 시험, 원격, 서버봄, 가까운);
  assert.deepEqual(예전.차례, ['느린끝.test.js', '가.test.js', '라.test.js', '건너뜀.test.js', '깨짐.test.js', '전용.test.js']);
  assert.deepEqual([예전.윈도우CI, 예전.느린코드], [{ 파일: [] }, ['tools/느림.js']]);
  assert.deepEqual(관련.이PC몫('없는 폴더', 시험, 원격, 서버봄, 가까운, null, { 파일: new Set() }).차례, 예전.차례, '덮는 것이 없으면 그대로다');
  const 덮음 = { 파일: new Set(['느린끝.test.js', '가.test.js', '건너뜀.test.js', '깨짐.test.js', '전용.test.js']) };
  const r = 관련.이PC몫('없는 폴더', 시험, 원격, 서버봄, 가까운, null, 덮음);
  // 가는 가까운 시험으로 골랐어도, 건너뜀은 이름 몇 개만 돌 파일이었어도 CI가 파일째 돈다. 깨짐(서버 실패)과 전용은 이 PC가 예전처럼 돈다.
  // 덮지 않은 라는 이름만 돈다
  assert.deepEqual(r.차례, ['라.test.js', '깨짐.test.js', '전용.test.js']);
  assert.deepEqual(r.무늬, { '라.test.js': 예전.무늬['라.test.js'] });
  assert.deepEqual([...r.꼭].sort(), ['깨짐.test.js', '라.test.js', '전용.test.js']);
  assert.deepEqual([...r.윈도우CI.파일].sort(), ['가.test.js', '건너뜀.test.js', '느린끝.test.js']);
  // 느린끝은 tools/느림.js의 가까운 시험이 모두 느려 고른 것이었다 — CI가 그 파일을 돌면 「이 PC에서 통째로 돈 코드」가 아니다(12-17 검수 GA15 · A3)
  assert.deepEqual(r.느린코드, []);
  // 서버에서 읽지 않아 뺐다가 가까운 시험으로 다시 고른 파일을 CI가 덮으면 안읽어뺌에 겹쳐 세지 않는다
  const 읽은판 = { 깨끗: new Set(['가.test.js', '나.test.js']), 건너뜀: {}, 못본: { '나.test.js': { 무늬: ['/^나$/'] } }, 초: { '가.test.js': 1, '나.test.js': 1 },
    읽음: { 읽음: { '가.test.js': ['tools/가.js'], '나.test.js': [] }, 인자: {}, 본: ['가.test.js', '나.test.js'] } };
  const 읽은원격 = { 실패: [], 서버환경: ['나.test.js'] };
  const 덮기 = (덮을) => 관련.이PC몫('없는 폴더', ['가.test.js', '나.test.js'], 읽은원격, 읽은판, { 'tools/가.js': ['나.test.js'] }, ['tools/가.js'], { 파일: new Set(덮을) });
  assert.deepEqual([덮기([]).차례, 덮기([]).안읽어뺌], [['나.test.js'], []], '읽지 않았어도 가까운 시험이라 돈다');
  const 덮인 = 덮기(['나.test.js']);
  assert.deepEqual([덮인.차례, 덮인.안읽어뺌, 덮인.윈도우CI.파일], [[], [], ['나.test.js']]);
  // 같은 시험이 두 번 와도 뺀 목록에는 한 번만 든다 — push 직전 확인(덮음확인)은 같은 경로 둘을 틀린 기록으로 보고 멈춘다(12-17 설계 검토)
  const 겹친 = 관련.이PC몫('없는 폴더', [...시험, '가.test.js', '느린끝.test.js'], 원격, 서버봄, 가까운, null, 덮음);
  assert.deepEqual([...겹친.윈도우CI.파일].sort(), ['가.test.js', '건너뜀.test.js', '느린끝.test.js']);
});

test('일꾼 — 바탕 · 올릴 커밋 · 올릴 가지를 받으면 이번 push에 뜨는 윈도우 CI가 파일째 도는 시험을 이 PC에서 돌지 않고, 이 PC 몫이 없거나 바탕을 모르면 묻지 않는다(12-17)', (t) => {
  const 갈림 = 'tests/갈림.test.js', 무대 = 'tests/무대.test.js';
  const { root, 돈것 } = 남기는저장소(t, {
    [갈림]: "for (const 이름 of ['서버가 봄', '말없이 지남', '윈도우만']) test(이름, () => 남김(이름));\n",
    [무대]: "test('무대', () => 남김('무대'));\n",
  });
  const 머리 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const 답 = () => 일꾼답([[일꾼TAP([['서버가 봄', true], ['말없이 지남', true], ['윈도우만', true]]), 0], [일꾼TAP([['무대', true]]), 0]],
    { 못본: { [갈림]: { 무늬: ['/^말없이 지남$/', '/^윈도우만$/'] }, [무대]: { 전체: '이름으로 못 짚음' } } });
  const 받은 = [];
  const 덮음 = (입력) => { 받은.push(입력); return { 파일: new Set([무대]), 흐름: [{ 흐름: 'windows-stage.yml', 뜸: true, 파일: 1 }], 모름: null }; };
  const 돌리기 = (덧) => 관련.돌리기({ root, 시험: [갈림, 무대], 자리: false, 일꾼: { 실행: 답 }, 머리, 바뀐: ['tools/일꾼서버.js'], 윈도우CI덮음: 덮음, ...덧 });
  const r = 돌리기({ 올릴바탕: '바탕', 올릴가지: 'master', 올릴원격: 'origin' });
  assert.equal(r.통과함, true, JSON.stringify(r));
  assert.deepEqual(돈것(), ['말없이 지남', '윈도우만']);
  assert.deepEqual(r.일꾼.윈도우CI, { 파일: 1, 흐름: ['windows-stage.yml'], 뺀: [무대] }, '이 PC가 돌지 않은 파일을 적는다(push 바로 앞 덮음확인 · git-publish-core)');
  assert.equal(r.일꾼.이PC.파일, 1);
  assert.deepEqual(받은, [{ root, 머리, 앞: '바탕', 가지: 'master', 원격: 'origin' }]);
  // 바탕이나 올릴 가지를 모르면(예전 엔진 · 가지 밖 재기) 묻지도 빼지도 않는다
  for (const 덧 of [{}, { 올릴가지: 'master' }, { 올릴바탕: '바탕' }]) {
    const 모름 = 돌리기(덧);
    assert.equal(모름.통과함, true, JSON.stringify(모름));
    assert.deepEqual(돈것(), ['말없이 지남', '무대', '윈도우만']);
    assert.equal(모름.일꾼.윈도우CI, undefined);
  }
  assert.equal(받은.length, 1);
  // 덮음이 뜨는지 모르면 이 PC가 다 돌고 그 까닭을 적는다
  const 모르는덮음 = 돌리기({ 올릴바탕: '바탕', 올릴가지: 'master', 윈도우CI덮음: () => ({ 파일: new Set(), 흐름: [], 모름: 'gh 실패' }) });
  assert.deepEqual(돈것(), ['말없이 지남', '무대', '윈도우만']);
  assert.deepEqual(모르는덮음.일꾼.윈도우CI, { 파일: 0, 흐름: [], 모름: 'gh 실패' });
  // 서버가 다 본 판은 이 PC 몫이 없어 묻지 않는다
  const 다봄 = 관련.돌리기({ root, 시험: [갈림], 자리: false, 머리, 바뀐: ['tools/일꾼서버.js'], 올릴바탕: '바탕', 올릴가지: 'master', 윈도우CI덮음: 덮음,
    일꾼: { 실행: () => 일꾼답([[일꾼TAP([['서버가 봄', true], ['말없이 지남', true], ['윈도우만', true]]), 0]], { 못본: {} }) } });
  assert.equal(다봄.통과함, true, JSON.stringify(다봄));
  assert.deepEqual([받은.length, 다봄.일꾼.윈도우CI, 돈것()], [1, undefined, []]);
});

test('이PC몫 — 빠른 가까운 시험이 없어도 하나는 파일째 꼭 돈다: 바꾼 도구와 이름이 꼭 같은 시험이 먼저고, 없으면 서버에서 가장 빨랐던 것이다(12-15 · GPT 2차 GA1)', () => {
  const 시험 = ['tests/예약사본.test.js', 'tests/예약사본_남겨둔사본.test.js', 'tests/스스로.test.js', 'tests/아주느림.test.js', 'tests/남.test.js', 'tests/빠름.test.js'];
  const 원격 = { 실패: [], 서버환경: 시험 };
  const 서버봄 = { 깨끗: new Set(시험), 건너뜀: {}, 못본: {},
    초: { 'tests/예약사본.test.js': 16.1, 'tests/예약사본_남겨둔사본.test.js': 16, 'tests/스스로.test.js': 20, 'tests/아주느림.test.js': 45, 'tests/남.test.js': 25, 'tests/빠름.test.js': 2 } };
  const 가까운 = { 'tools/예약사본.js': ['tests/예약사본_남겨둔사본.test.js', 'tests/예약사본.test.js'], 'tests/스스로.test.js': ['tests/스스로.test.js'],
    'tools/아주느림.js': ['tests/아주느림.test.js'], 'tools/다른이름.js': ['tests/아주느림.test.js', 'tests/남.test.js'], 'tools/빠른곁.js': ['tests/빠름.test.js', 'tests/아주느림.test.js'] };
  const r = 관련.이PC몫('없는 폴더', 시험, 원격, 서버봄, 가까운);
  // tools/예약사본.js의 윈도우 폴더 잠금 갈래는 이름이 꼭 같은 시험(16.1초)으로 본다 — 앞부분만 같은 시험이 0.1초 빨라도 그것이 아니다.
  // 바꾼 시험은 자기 자신을, 이름이 같은 시험이 없으면 가장 빨랐던 것(남, 25초)을 돈다. 빠른 가까운 시험이 있는 코드(빠른곁)는 그것만 돈다
  assert.deepEqual([...r.꼭].sort(), ['tests/남.test.js', 'tests/빠름.test.js', 'tests/스스로.test.js', 'tests/아주느림.test.js', 'tests/예약사본.test.js']);
  assert.deepEqual(r.차례, ['tests/예약사본.test.js', 'tests/스스로.test.js', 'tests/아주느림.test.js', 'tests/남.test.js', 'tests/빠름.test.js']);
  assert.deepEqual(r.느린코드, ['tools/예약사본.js', 'tests/스스로.test.js', 'tools/아주느림.js', 'tools/다른이름.js']);
  assert.equal(r.가벼움, false, '서버에서 15초를 넘긴 파일을 파일째 돌면 여느 줄에 선다');
  // 서버가 이 PC 몫을 셀 수 없는 판(못본 셈 없음)에는 가까운 시험으로 늘리지 않는다 — 예전 규칙대로 환경시험 전체를 돈다
  assert.deepEqual(관련.이PC몫('없는 폴더', 시험, 원격, { ...서버봄, 못본: null }, 가까운).느린코드, []);
});

test('바뀐것읽은시험 — 서버 읽기 기록에 바꾼 경로가 있거나 기록이 없는 시험만 상관있고, 아무 시험도 읽지 않은 바꾼 경로는 지금 고르는 규칙으로 잇는다(12-15)', (t) => {
  const 가 = 'tests/가.test.js', 나 = 'tests/나.test.js', 다 = 'tests/다.test.js';
  const root = 저장소(t, {
    'tools/가.js': 'module.exports = 1;\n',
    [가]: "require('../tools/가.js');\n",
    [나]: "const 옛도구 = 'tools/지운.js'; // 지금 고르는 규칙은 주석이 아니라 글 속 경로로 잇는다\nrequire('node:test')('나', () => {});\n",
    [다]: "require('node:test')('다', () => {});\n",
  });
  const 시험 = [가, 나, 다];
  const 기록 = { 읽음: { [가]: [가, 'tools/가.js'], [나]: [나], [다]: [다] }, 인자: { [다]: ['tools/다.ps1'] }, 본: [가, 나, 다] };
  const 상관 = (바뀐, 덧 = {}) => { const r = 관련.바뀐것읽은시험(root, 시험, { ...기록, ...덧 }, 바뀐); return r && [...r].sort(); };
  assert.deepEqual(상관(['tools/가.js']), [가], '연 모듈');
  assert.deepEqual(상관(['tools\\다.ps1']), [다], '자식 명령에 건넨 파일 · 윈도우 구분자');
  assert.deepEqual(상관([나]), [나], '바꾼 시험 자신');
  assert.deepEqual(상관(['docs/_ops/트랙.md']), [], '아무도 안 읽은 기록 경로는 고르는 규칙도 잇지 않는다');
  assert.deepEqual(상관(['tools/지운.js']), [나], '아무도 안 읽은 경로(지운 파일)는 지금 고르는 규칙으로 잇는다');
  assert.deepEqual(상관(['tools/가.js'], { 본: [가, 나] }), [가, 다], '기록이 없는 시험은 상관있다고 본다');
  assert.deepEqual([상관([]), 관련.바뀐것읽은시험(root, 시험, null, ['tools/가.js']), 상관(['tools/가.js'], { 읽음: [] })], [null, null, null], '가를 수 없으면 null');
  // 추적 목록을 못 읽으면(바쁜 PC의 git ls-files 시간 넘김을 git 저장소가 아닌 폴더로 흉내) 고르기가 던지니 좁히지 않는다
  const 맨폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-관련시험-맨-'));
  t.after(() => 지우기(맨폴더));
  assert.equal(관련.바뀐것읽은시험(맨폴더, 시험, 기록, ['tools/지운.js']), null);
  assert.deepEqual([...관련.바뀐것읽은시험(맨폴더, 시험, 기록, ['tools/가.js'])], [가], '모르는 경로가 없으면 추적 목록이 필요 없다');
});

test('이PC몫 — 서버가 못 본 시험이 있어도 바꾼 경로를 서버에서 읽지 않은 파일은 돌지 않고 셈만 남긴다(12-15)', () => {
  const 시험 = ['가.test.js', '나.test.js', '다.test.js', '전용.test.js', '깨짐.test.js'];
  const 원격 = { 이PC전용: ['전용.test.js'], 실패: [{ 이름: 'x', 파일: '깨짐.test.js' }], 서버환경: ['나.test.js'] };
  const 못본 = Object.fromEntries(['가', '나', '깨짐', '전용'].map((x) => [`${x}.test.js`, { 무늬: [`/^${x}$/`] }]));
  const 서버봄 = { 깨끗: new Set(['가.test.js', '나.test.js', '다.test.js']), 건너뜀: {}, 못본, 초: Object.fromEntries(시험.filter((p) => p !== '전용.test.js').map((p) => [p, 1])),
    읽음: { 읽음: { '가.test.js': ['tools/가.js'], '나.test.js': [], '다.test.js': [], '깨짐.test.js': [] }, 인자: {}, 본: ['가.test.js', '나.test.js', '다.test.js', '깨짐.test.js'] } };
  const 몫 = (덧, 가까운 = null, 바뀐 = ['tools/가.js']) => 관련.이PC몫('없는 폴더', 시험, 원격, { ...서버봄, ...덧 }, 가까운, 바뀐);
  const r = 몫();
  // 나는 서버가 못 본 시험이 있지만 tools/가.js를 읽지 않았다. 깨짐(서버가 깨뜨림)과 전용(서버에 안 보냄)은 그대로 파일째 돈다
  assert.deepEqual([r.차례, r.무늬, [...r.꼭].sort(), r.안읽어뺌], [['가.test.js', '전용.test.js', '깨짐.test.js'], { '가.test.js': ['/^가$/'] }, ['가.test.js', '깨짐.test.js', '전용.test.js'], ['나.test.js']]);
  assert.equal(r.가벼움, false, '서버에 보내지 않은 전용 파일은 얼마나 걸릴지 모른다');
  // 바꾼 코드의 가까운 시험이면 읽지 않았어도 파일째 돈다 — 리눅스에서는 안 읽고 윈도우에서만 읽는 갈래를 본다
  const 가까움 = 몫({}, { 'tools/가.js': ['나.test.js'] });
  assert.deepEqual([가까움.차례.includes('나.test.js'), 가까움.무늬['나.test.js'], 가까움.안읽어뺌], [true, undefined, []]);
  // 서버에서 건너뛴 시험이 있는 파일은 읽지 않았어도 빼지 않고 건너뛴 이름만 돈다 — 건너뛴 시험은 서버에서 몸이 돌지 않아 읽은 것이 기록에 없지만,
  // 몸이 돈 이름(말없이 지난 /^나$/)은 그 기록으로 좁힌다. 바꾼 경로를 읽은 가는 건너뛴 이름과 못 본 이름을 다 돈다(Fable 설계 검토 12-16).
  // 파일 전체로 짚힌 다는 서버 TAP에 몸이 돈 것으로 찍힌 이름만 빼고 돈다 — 건너뛴 이름은 꼭 나와야 할 이름이다(12-17)
  const 건너뜀판 = 몫({ 건너뜀: { '가.test.js': { 무늬: ['/^가 건너뜀$/'] }, '나.test.js': { 무늬: ['/^건너뜀$/'] }, '다.test.js': { 무늬: ['/^다 건너뜀$/'] } },
    못본: { ...못본, '다.test.js': { 전체: '시험 밖 문장이 환경에 닿는다' } }, 돈: { '다.test.js': '/^(?:다)$/' } });
  assert.deepEqual([건너뜀판.차례, 건너뜀판.무늬, 건너뜀판.빼고, [...건너뜀판.꼭].sort(), 건너뜀판.안읽어뺌],
    [['가.test.js', '나.test.js', '다.test.js', '전용.test.js', '깨짐.test.js'],
      { '가.test.js': ['/^가 건너뜀$/', '/^가$/'], '나.test.js': ['/^건너뜀$/'] }, { '다.test.js': { 뺄: '/^(?:다)$/', 볼: ['/^다 건너뜀$/'] } },
      ['가.test.js', '깨짐.test.js', '나.test.js', '다.test.js', '전용.test.js'], []]);
  const 건너뜀전체 = 몫({ 건너뜀: { '나.test.js': { 전체: '건너뜀(시험 99개)' } } });
  assert.deepEqual([건너뜀전체.차례.includes('나.test.js'), 건너뜀전체.무늬['나.test.js'], 건너뜀전체.꼭.has('나.test.js')], [true, undefined, true],
    '건너뛴 이름을 이름으로 못 짚었으면 파일째 돈다');
  // 바꾼 경로나 읽기 기록이 없거나, 서버가 못 본 시험의 셈을 보내지 않았으면 좁히지 않는다
  for (const 판 of [몫({}, null, null), 몫({ 읽음: null }), 몫({ 못본: null })]) {
    assert.equal(판.차례.includes('나.test.js'), true, JSON.stringify(판));
    assert.deepEqual(판.안읽어뺌, []);
  }
});

test('이PC몫 — 바꾼 경로를 서버에서 읽지 않은 파일도, 서버 TAP만으로는 모르는 시험이 더 있을 수 있으면 서버에서 몸이 돈 이름을 빼고 돌고 그 무늬를 못 지었으면 파일째 돈다(12-17)', () => {
  // 읽은은 tools/가.js를 서버에서 읽었고 못 본 시험이 없다 — 이번 판의 서버가 그 경로를 본 셈이라 나머지를 읽기 기록으로 가를 수 있다
  const 시험 = ['갈래.test.js', '못지음.test.js', '건너뜀전체.test.js', '실행중이름.test.js', '다나옴.test.js', '가까운.test.js', '읽은.test.js'];
  const 전체 = { 전체: '시험 밖 문장이 환경에 닿는다(if (win) test(…))' }, 뺄 = '/^(?:서버가 봄)$/';
  const 서버봄 = { 깨끗: new Set(시험), 건너뜀: { '건너뜀전체.test.js': { 전체: '서버에서 건너뜀(줄을 다 못 찾음)' }, '실행중이름.test.js': { 무늬: ['/^건너뜀$/'] } },
    못본: { '갈래.test.js': 전체, '못지음.test.js': 전체, '건너뜀전체.test.js': 전체, '가까운.test.js': 전체, '실행중이름.test.js': { 무늬: ['/^포트 .*번$/'] }, '다나옴.test.js': { 무늬: ['/^서버가 봄$/'] } },
    초: { ...Object.fromEntries(시험.map((p) => [p, 1])), '갈래.test.js': 600 },
    읽음: { 읽음: { ...Object.fromEntries(시험.map((p) => [p, [p]])), '읽은.test.js': ['tools/가.js'] }, 인자: {}, 본: 시험 },
    돈: { '갈래.test.js': 뺄, '못지음.test.js': null, '건너뜀전체.test.js': 뺄, '가까운.test.js': 뺄, '실행중이름.test.js': 뺄 } };
  const r = 관련.이PC몫('없는 폴더', 시험, { 실패: [] }, 서버봄, null, ['tools/가.js']);
  // 갈래는 서버에서 600초 걸린 파일이지만 빼고 돌면 서버가 돈 시험을 다시 돌지 않는다 — 이름만 도는 파일처럼 가벼운 줄에 선다.
  // 건너뛴 이름을 다 못 찾은 파일은 파일째, 짚힌 이름이 모두 서버에서 끝까지 돈 파일은 뺀다
  assert.deepEqual([r.차례, r.무늬, r.빼고, [...r.꼭].sort(), r.안읽어뺌, r.가벼움],
    [['갈래.test.js', '못지음.test.js', '건너뜀전체.test.js', '실행중이름.test.js', '가까운.test.js'], {},
      { '갈래.test.js': { 뺄, 볼: [] }, '실행중이름.test.js': { 뺄, 볼: ['/^건너뜀$/'] }, '가까운.test.js': { 뺄, 볼: [] } },
      ['가까운.test.js', '갈래.test.js', '건너뜀전체.test.js', '못지음.test.js', '실행중이름.test.js'], ['다나옴.test.js'], true]);
  // 바꾼 코드의 가까운 시험이면 파일째 돈다 — 윈도우에서만 그 코드를 읽는 몸이 든 시험도 본다
  const 가까움 = 관련.이PC몫('없는 폴더', 시험, { 실패: [] }, 서버봄, { 'tools/가.js': ['가까운.test.js'] }, ['tools/가.js']);
  assert.deepEqual([가까움.빼고['가까운.test.js'], 가까움.무늬['가까운.test.js'], 가까움.꼭.has('가까운.test.js')], [undefined, undefined, true]);
  // 찾는 판은 뺄 무늬와 건너뛴 이름을 한 명령줄에 싣는다 — 둘의 합이 한도를 넘으면 처음부터 파일째 돈다(Fable 설계 검토 12-17)
  const 긴뺄 = `/^(?:${'가'.repeat(23990)})$/`, 길게 = { ...서버봄, 돈: { ...서버봄.돈, '갈래.test.js': 긴뺄, '실행중이름.test.js': 긴뺄 } };
  const 긴판 = 관련.이PC몫('없는 폴더', 시험, { 실패: [] }, 길게, null, ['tools/가.js']);
  assert.deepEqual([긴판.빼고, 긴판.꼭.has('실행중이름.test.js'), 긴판.차례.includes('실행중이름.test.js')],
    [{ '갈래.test.js': { 뺄: 긴뺄, 볼: [] }, '가까운.test.js': { 뺄, 볼: [] } }, true, true]);
  // 윈도우 CI가 덮는 판(12-17 덮음과 합침, 12-18): 덮은 파일은 건너뛴 이름(볼)을 지녔어도 차례 · 꼭 · 빼고에서 함께 빠지고, 덮지 않은 파일은 빼고를
  // 그대로 지닌다 — 이름만 도는 파일(무늬)로 바뀌면 맨 위 윈도우 갈래에만 등록한 시험을 못 찾는다. 덮는 것이 없으면 덮음 없는 판 그대로다
  assert.deepEqual(관련.이PC몫('없는 폴더', 시험, { 실패: [] }, 서버봄, null, ['tools/가.js'], { 파일: new Set() }), r, '덮는 것이 없으면 그대로다');
  const 덮판 = 관련.이PC몫('없는 폴더', 시험, { 실패: [] }, 서버봄, null, ['tools/가.js'], { 파일: new Set(['갈래.test.js', '실행중이름.test.js']) });
  assert.deepEqual([덮판.차례, 덮판.무늬, 덮판.빼고, [...덮판.꼭].sort(), 덮판.윈도우CI.파일, 덮판.안읽어뺌, 덮판.가벼움],
    [['못지음.test.js', '건너뜀전체.test.js', '가까운.test.js'], {}, { '가까운.test.js': { 뺄, 볼: [] } },
      ['가까운.test.js', '건너뜀전체.test.js', '못지음.test.js'], ['갈래.test.js', '실행중이름.test.js'], ['다나옴.test.js'], true]);
});

test('일꾼 — 서버가 보낸 읽기 기록으로 바꾼 파일을 읽은 시험의 말없이 지나간 이름만 이 PC에서 돌고 뺀 수를 남기되, 서버에서 건너뛴 이름은 읽기 기록과 상관없이 돈다(12-15 · 12-16)', (t) => {
  const 읽은 = 'tests/읽은.test.js', 안읽은 = 'tests/안읽은.test.js', 말없음 = 'tests/안읽은말없음.test.js';
  const { root, 돈것 } = 남기는저장소(t, {
    [읽은]: "for (const 이름 of ['서버가 봄', '읽은 건너뜀']) test(이름, () => 남김(이름));\n",
    [안읽은]: "for (const 이름 of ['안읽은 봄', '안읽은 건너뜀']) test(이름, () => 남김(이름));\n",
    [말없음]: "for (const 이름 of ['말없이 지남', '그냥 봄']) test(이름, () => 남김(이름));\n",
  });
  const 답 = 일꾼답([[일꾼TAP([['서버가 봄', true], ['읽은 건너뜀', true, true]]), 0], [일꾼TAP([['안읽은 봄', true], ['안읽은 건너뜀', true, true]]), 0],
    [일꾼TAP([['말없이 지남', true], ['그냥 봄', true]]), 0]],
  { 못본: { [말없음]: { 무늬: ['/^말없이 지남$/'] }, [안읽은]: { 무늬: ['/^안읽은 봄$/'] } }, 읽음: { 읽음: { [읽은]: [읽은, 'tools/바꾼.js'], [안읽은]: [안읽은], [말없음]: [말없음] }, 인자: {}, 본: [읽은, 안읽은, 말없음] } });
  const r = 관련.돌리기({ root, 시험: [읽은, 안읽은, 말없음], 자리: false, 바뀐: ['tools/바꾼.js'], 일꾼: { 실행: () => 답 } });
  assert.equal(r.통과함, true, JSON.stringify(r));
  // 안읽은은 tools/바꾼.js를 읽지 않았어도 서버가 건너뛴 이름은 돈다(건너뛴 시험은 몸이 돌지 않아 읽은 것이 기록에 없다). 몸이 돈 「안읽은 봄」은
  // 못 본 이름이어도 그 기록으로 빼고, 말없음은 파일째 뺀다
  assert.deepEqual([[...돈것()].sort(), r.일꾼.이PC.파일, r.일꾼.안읽어뺌], [['안읽은 건너뜀', '읽은 건너뜀'], 2, 1]);
  assert.deepEqual([r.시험, r.통과, r.건너뜀], [6, 4, 2], '셈은 서버 것이다');
});

test('일꾼 — 맨 위 윈도우 갈래 안에서만 바꾼 파일을 읽는 시험은 리눅스 TAP에 흔적이 없고 서버 읽기 기록에 그 파일이 없어도, 이 PC가 서버가 돈 이름을 빼고 돌아 찾아내고 파일 전체를 돌아 판정한다(12-17)', (t) => {
  const 갈래 = 'tests/갈래.test.js', 없음 = 'tests/숨은것없음.test.js', 읽은 = 'tests/읽은.test.js';
  // 리눅스 CI에서도 이 PC 판을 윈도우처럼 돌도록 표식 파일을 둔다 — 서버 판은 아래의 가짜 TAP(리눅스에서 돈 결과)이다
  const 윈도우 = "const 윈도우 = process.platform === 'win32' || require('node:fs').existsSync(require('node:path').join(__dirname, '..', '윈도우인척'));\n";
  const { root, 돈것 } = 남기는저장소(t, {
    [갈래]: `${윈도우}test('양쪽 봄', () => 남김('갈래 양쪽 봄'));\n` +
      "test('서버에서 건너뜀', { skip: !윈도우 }, () => 남김('갈래 건너뜀'));\n" +
      "if (윈도우) test('윈도우에서만', () => { require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'tools', '바꾼.js')); 남김('갈래 윈도우에서만'); });\n",
    [없음]: `${윈도우}if (윈도우) process.env.SYNK_윈도우준비 = '1';\ntest('양쪽 봄', () => 남김('없음 양쪽 봄'));\ntest('서버에서 건너뜀', { skip: !윈도우 }, () => 남김('없음 건너뜀'));\n`,
    [읽은]: "test('읽은 봄', () => 남김('읽은 봄'));\n",
    'tools/바꾼.js': '', '윈도우인척': '',
  });
  // 못본은 서버가 그 커밋에서 셈하는 그대로다 — 맨 위 갈래는 ③이 파일 전체로 본다
  const 시험 = [갈래, 없음, 읽은], 못본 = require('../tools/lib/서버못본시험.cjs').말없는시험(root, 시험);
  for (const p of [갈래, 없음]) assert.match(못본[p]?.전체 || '', /시험 밖 문장이 환경에 닿는다/, JSON.stringify(못본));
  const 서버TAP = 일꾼TAP([['양쪽 봄', true], ['서버에서 건너뜀', true, true]]);
  const 답 = 일꾼답([[서버TAP, 0], [서버TAP, 0], [일꾼TAP([['읽은 봄', true]]), 0]],
    { 못본, 읽음: { 읽음: { [갈래]: [갈래], [없음]: [없음], [읽은]: [읽은, 'tools/바꾼.js'] }, 인자: {}, 본: 시험 } });
  const r = 관련.돌리기({ root, 시험, 자리: false, 바뀐: ['tools/바꾼.js'], 일꾼: { 실행: () => 답 } });
  assert.equal(r.통과함, true, JSON.stringify(r));
  // 갈래는 찾는 판에서 윈도우 전용 시험이 나와 파일 전체를 다시 돌았고(그전에는 통째로 빠졌다), 숨은 시험이 없는 파일은 찾는 판에서 아무것도 안 나와
  // 서버가 건너뛴 시험만 이름으로 돌고 끝났다. 찾는 판은 서버가 건너뛴 시험도 빼고 돈다
  assert.deepEqual([돈것(), r.일꾼.이PC.파일, r.일꾼.안읽어뺌], [['갈래 건너뜀', '갈래 양쪽 봄', '갈래 윈도우에서만', '갈래 윈도우에서만', '없음 건너뜀'], 2, undefined]);
  // 숨은 시험이 나와 파일 전체를 다시 돈 갈래는 이 PC 셈(세 건 모두 통과)이고, 이름만 돈 파일과 서버에서만 본 파일은 서버 셈이다(새 사슬 1회차 GPT GB3)
  assert.deepEqual([r.시험, r.통과, r.건너뜀], [6, 5, 1], JSON.stringify(r));
});

test('일꾼 — 찾는 판의 통과는 어느 시험의 통과로도 쓰지 않는다: 시험이 하나라도 나오면 파일 전체를, 안 나오면 서버가 건너뛴 이름을 이름으로 돌고 그 이름이 안 나오면 파일 전체를 다시 돌아 그 결과를 따른다(12-17 · GPT GA1 · GA3)', (t) => {
  const 사라짐 = 'tests/사라짐.test.js', 깨짐 = 'tests/윈도우깨짐.test.js', 상태 = 'tests/앞상태.test.js', 고리 = 'tests/고리.test.js', 읽은 = 'tests/읽은.test.js';
  const { root, 돈것 } = 남기는저장소(t, {
    [사라짐]: "test('양쪽 봄', () => 남김('양쪽 봄'));\n",
    [깨짐]: "test('양쪽 봄', () => 남김('양쪽 봄'));\ntest('숨은 깨짐', () => { 남김('숨은 깨짐'); throw new Error('윈도우에서 깨짐'); });\n",
    [상태]: "let 남긴 = false;\ntest('양쪽 봄', () => { 남긴 = true; 남김('양쪽 봄'); });\ntest('숨은 깨짐', () => { 남김('숨은 깨짐'); if (남긴) throw new Error('앞 시험이 남긴 상태에서만 깨짐'); });\n",
    [고리]: "for (const n of [1, 2]) test(`포트 ${n}번`, () => { 남김(`포트 ${n}번`); if (n === 2) throw new Error('윈도우에서만 도는 포트'); });\n",
    [읽은]: "test('읽은 봄', () => {});\n",
  });
  const 돌기 = (파일, 서버것, 못본 = { 전체: '시험 밖 문장이 환경에 닿는다(가짜)' }) => 관련.돌리기({ root, 시험: [파일, 읽은], 자리: false, 바뀐: ['tools/바꾼.js'],
    일꾼: { 실행: () => 일꾼답([[일꾼TAP(서버것), 0], [일꾼TAP([['읽은 봄', true]]), 0]],
      { 못본: { [파일]: 못본 }, 읽음: { 읽음: { [파일]: [파일], [읽은]: [읽은, 'tools/바꾼.js'] }, 인자: {}, 본: [파일, 읽은] } }) } });
  // 서버가 건너뛴 「옛 이름」이 작업본에 없다 — 찾는 판 뒤의 이름 돌기에서 그 이름이 안 나왔으니 파일째 다시 돈다
  const 다시 = 돌기(사라짐, [['양쪽 봄', true], ['옛 이름', true, true]]);
  assert.deepEqual([다시.통과함, 돈것()], [true, ['양쪽 봄']], JSON.stringify(다시));
  // 서버에 흔적이 없던 시험이 깨졌거나, 혼자 돌 때는 통과했지만 앞 시험이 남긴 상태에서 깨진다 — 파일째 돈 결과로 막는다
  for (const 파일 of [깨짐, 상태]) {
    const 깨진 = 돌기(파일, [['양쪽 봄', true]]);
    assert.deepEqual([깨진.통과함, 깨진.실패.map((x) => x.이름), 돈것()], [false, ['숨은 깨짐'], ['숨은 깨짐', '숨은 깨짐', '양쪽 봄']], JSON.stringify(깨진));
  }
  // 이름으로 짚힌 파일도 그 이름이 실행 중에 정해지면 하나가 서버 TAP에 나왔다고 다 나온 것으로 보지 않는다
  const 포트 = 돌기(고리, [['포트 1번', true]], { 무늬: ['/^포트 .*번$/'] });
  assert.deepEqual([포트.통과함, 포트.실패.map((x) => x.이름), 돈것()], [false, ['포트 2번'], ['포트 1번', '포트 2번', '포트 2번']], JSON.stringify(포트));
});

test('일꾼 — 서버가 건너뛴 시험 안의 속 시험이 서버에서 돈 시험과 이름이 같거나 이어 붙인 이름이 같아도, 건너뛴 시험은 이름 돌기로 판정해 윈도우에서만 깨지는 속 시험을 막는다(12-17 Fable 설계 검토)', (t) => {
  const 같은이름 = 'tests/속같은이름.test.js', 이은이름 = 'tests/속이은이름.test.js', 읽은 = 'tests/읽은.test.js';
  const 윈도우 = "const 윈도우 = process.platform === 'win32' || require('node:fs').existsSync(require('node:path').join(__dirname, '..', '윈도우인척'));\n";
  // Node는 빼는 무늬를 속 시험의 제 이름과 이어 붙인 이름에도 맞춘다 — 서버가 돈 「x」나 「A x」를 빼고 돌면 건너뛴 「A」 안의 「x」도 말없이 빠진다
  const 건너뛴A = "test('A', { skip: !윈도우 }, async (t) => { await t.test('x', () => { 남김('A 속 x'); throw new Error('윈도우에서만 깨지는 속 시험'); }); });\n";
  const { root, 돈것 } = 남기는저장소(t, {
    [같은이름]: `${윈도우}test('x', () => 남김('맨 위 x'));\n${건너뛴A}`,
    [이은이름]: `${윈도우}test('A x', () => 남김('맨 위 A x'));\n${건너뛴A}`,
    [읽은]: "test('읽은 봄', () => {});\n",
    '윈도우인척': '',
  });
  for (const [파일, 서버가돈, 맨위] of [[같은이름, 'x', '맨 위 x'], [이은이름, 'A x', '맨 위 A x']]) {
    const r = 관련.돌리기({ root, 시험: [파일, 읽은], 자리: false, 바뀐: ['tools/바꾼.js'],
      일꾼: { 실행: () => 일꾼답([[일꾼TAP([[서버가돈, true], ['A', true, true]]), 0], [일꾼TAP([['읽은 봄', true]]), 0]],
        { 못본: { [파일]: { 전체: '시험 밖 문장이 환경에 닿는다(가짜)' } }, 읽음: { 읽음: { [파일]: [파일], [읽은]: [읽은, 'tools/바꾼.js'] }, 인자: {}, 본: [파일, 읽은] } }) } });
    // 찾는 판에는 아무것도 안 나오고, 이름 돌기에서 속 시험이 깨져 파일 전체를 다시 돈다
    assert.deepEqual([r.통과함, 돈것()], [false, ['A 속 x', 'A 속 x', 맨위]], `${파일}: ${JSON.stringify(r)}`);
  }
});

// 2회차 GPT GA1 · GA2 · GA4 · GA5의 꼴: 윈도우에서만 등록하는 시험이 앞 시험(준비)이 남긴 상태가 없으면 스스로 건너뛰고, 있으면 깨진다
const 준비시험 = "const { describe, it } = require('node:test');\nlet 준비됨 = false;\ntest('준비', () => { 준비됨 = true; 남김('준비'); });\n";
const 상태시험 = (이름, 남길) => `(${JSON.stringify(이름)}, (t) => { 남김(${JSON.stringify(남길)}); if (!준비됨) return t.skip('준비 없음'); throw new Error('앞 시험이 남긴 상태에서만 깨짐'); })`;
const 윈도우줄 = "const 윈도우 = process.platform === 'win32' || require('node:fs').existsSync(require('node:path').join(__dirname, '..', '윈도우인척'));\n";
/** 바꾼 파일을 서버에서 읽지 않았고 서버 TAP에 흔적이 없는 시험이 더 있을 수 있다고 짚힌 파일 하나와, 바꾼 파일을 읽은 시험 하나를 일꾼으로 돈다 */
const 숨은판돌기 = (root, 파일, 서버TAP) => 관련.돌리기({ root, 시험: [파일, 'tests/읽은.test.js'], 자리: false, 바뀐: ['tools/바꾼.js'],
  일꾼: { 실행: () => 일꾼답([[서버TAP, 0], [일꾼TAP([['읽은 봄', true]]), 0]], { 못본: { [파일]: { 전체: '시험 밖 문장이 환경에 닿는다(가짜)' } },
    읽음: { 읽음: { [파일]: [파일], 'tests/읽은.test.js': ['tests/읽은.test.js', 'tools/바꾼.js'] }, 인자: {}, 본: [파일, 'tests/읽은.test.js'] } }) } });

test('일꾼 — 찾는 판에 나온 시험은 이름이 파일 경로와 같아도 Node가 적는 파일 이름 줄로 치지 않고 파일 전체를 돌아 판정한다(12-17 2회차 GPT GA1 · GA4)', (t) => {
  const 묶음안 = 'tests/파일이름.test.js', 맨위 = 'tests/맨위파일이름.test.js';
  const { root, 돈것 } = 남기는저장소(t, {
    [묶음안]: `${윈도우줄}${준비시험}describe('storage', () => { it('read', () => 남김('storage read')); if (윈도우) it${상태시험(묶음안, '묶음 안 파일 이름')}; });\n`,
    [맨위]: `${윈도우줄}${준비시험}if (윈도우) test${상태시험(맨위, '맨 위 파일 이름')};\n`,
    'tests/읽은.test.js': "test('읽은 봄', () => {});\n", '윈도우인척': '',
  });
  for (const [파일, 서버TAP, 기대] of [
    [묶음안, 나무TAP([['준비', true], ['storage', [['read', true]]]]), ['storage read', '묶음 안 파일 이름', '묶음 안 파일 이름', '준비']],
    [맨위, 나무TAP([['준비', true]]), ['맨 위 파일 이름', '맨 위 파일 이름', '준비']],
  ]) {
    const r = 숨은판돌기(root, 파일, 서버TAP);
    // 찾는 판에서 그 시험이 준비 없이 건너뛰며 나와, 파일 전체를 돌아 준비가 남긴 상태에서 깨진다
    assert.deepEqual([r.통과함, 돈것()], [false, 기대], `${파일}: ${JSON.stringify(r)}`);
  }
});

test('일꾼 — 서버가 건너뛴 이름이 다른 묶음의 온이름에 빈칸과 시험 이름을 붙인 꼴이면 처음부터 파일 전체를 돌고, 묶음째 윈도우에서만 등록해 그 이름과 겹친 시험이 이름 돌기에서 다시 건너뛰면 파일 전체를 다시 돈다(12-17 2회차 GPT GA2 · GA5)', (t) => {
  const 보임 = 'tests/겹친건너뜀.test.js', 숨음 = 'tests/숨은묶음겹침.test.js';
  const 맨위건너뜀 = "test('storage check', { skip: !윈도우 }, () => 남김('맨 위 storage check'));\n";
  const { root, 돈것 } = 남기는저장소(t, {
    [보임]: `${윈도우줄}${준비시험}describe('storage', () => { it('read', () => 남김('storage read')); if (윈도우) it${상태시험('check', '묶음 안 check')}; });\n${맨위건너뜀}`,
    [숨음]: `${윈도우줄}${준비시험}if (윈도우) describe('storage', () => { it${상태시험('check', '숨은 묶음 check')}; });\n${맨위건너뜀}`,
    'tests/읽은.test.js': "test('읽은 봄', () => {});\n", '윈도우인척': '',
  });
  // 서버 TAP에 묶음 「storage」가 보이면 건너뛴 「storage check」로 찾는 판을 돌지 않는다 — 그 묶음 안의 윈도우 전용 「check」가 함께 빠진다
  const 보인판 = 숨은판돌기(root, 보임, 나무TAP([['준비', true], ['storage', [['read', true]]], ['storage check', true, true]]));
  assert.deepEqual([보인판.통과함, 돈것()], [false, ['storage read', '맨 위 storage check', '묶음 안 check', '준비']], JSON.stringify(보인판));
  // 묶음째 숨었으면 서버 TAP으로는 겹침을 모른다 — 이름 돌기에서 함께 돈 숨은 「check」가 다시 건너뛰어 파일 전체를 다시 돈다
  const 숨은판 = 숨은판돌기(root, 숨음, 나무TAP([['준비', true], ['storage check', true, true]]));
  assert.deepEqual([숨은판.통과함, 돈것()], [false, ['맨 위 storage check', '맨 위 storage check', '숨은 묶음 check', '숨은 묶음 check', '준비']], JSON.stringify(숨은판));
});

test('일꾼 — node:test 훅이 있는 파일은 찾는 판 대신 파일 전체를 돌아, 윈도우에서만 거는 묶음 훅이 앞 시험이 남긴 상태에서 깨지는 것을 본다(12-17 3회차 GPT GA1 · GA2)', (t) => {
  const 파일 = 'tests/훅상태.test.js';
  const { root, 돈것 } = 남기는저장소(t, {
    [파일]: `${윈도우줄}const { before } = require('node:test');\n${준비시험}describe('storage', () => { if (윈도우) before(() => { 남김('윈도우 훅'); if (준비됨) throw new Error('앞 시험이 남긴 상태에서만 깨지는 훅'); }); it('read', () => 남김('storage read')); });\n`,
    'tests/읽은.test.js': "test('읽은 봄', () => {});\n", '윈도우인척': '',
  });
  // 서버 TAP에는 준비와 storage read가 몸이 돈 것으로 찍혔다. 찾는 판이었다면 둘이 빠져 훅이 준비 없이 지나가고 통과였다
  const r = 숨은판돌기(root, 파일, 나무TAP([['준비', true], ['storage', [['read', true]]]]));
  assert.deepEqual([r.통과함, 돈것()], [false, ['윈도우 훅', '준비']], JSON.stringify(r));
});

test('일꾼 — 훅있나가 글로 못 짚는 훅(모듈 이름을 상수에 담아 부름, 묶음 몸에서 getTestContext()로 얻은 맥락)도 찾는 판의 훅 지켜봄이 보고 파일 전체를 돌아, 앞 시험이 남긴 상태에서 깨지는 윈도우 훅을 본다(12-17 4회차 GPT GA1~GA3)', (t) => {
  const 상수 = 'tests/상수훅.test.js', 맥락 = 'tests/맥락훅.test.js';
  const 깨짐 = "if (준비됨) throw new Error('앞 시험이 남긴 상태에서만 깨지는 훅');";
  const { root, 돈것 } = 남기는저장소(t, {
    [상수]: `${윈도우줄}const api = 'node:test';\n${준비시험}describe('storage', () => { if (윈도우) require(api).before(() => { 남김('상수 훅'); ${깨짐} }); it('read', () => 남김('storage read')); });\n`,
    [맥락]: `${윈도우줄}${준비시험}describe('storage', () => { if (윈도우) require('node:test').getTestContext().after(() => { 남김('맥락 훅'); ${깨짐} }); it('read', () => 남김('storage read')); });\n`,
    'tests/읽은.test.js': "test('읽은 봄', () => {});\n", '윈도우인척': '',
  });
  const { 훅있나 } = require('../tools/lib/서버못본시험.cjs');
  assert.deepEqual([훅있나(root, 상수), 훅있나(root, 맥락)], [false, false], '글로는 못 짚는 꼴이라 찾는 판으로 간다');
  for (const [파일, 기대] of [[상수, ['상수 훅', '상수 훅', '준비']], [맥락, ['storage read', '맥락 훅', '맥락 훅', '준비']]]) {
    // 찾는 판에서 훅이 준비 없이 돌아 통과하지만 지켜봄이 그 훅을 적어 파일 전체를 다시 돌고, 준비가 남긴 상태에서 훅이 깨진다
    const r = 숨은판돌기(root, 파일, 나무TAP([['준비', true], ['storage', [['read', true]]]]));
    assert.deepEqual([r.통과함, 돈것()], [false, 기대], `${파일}: ${JSON.stringify(r)}`);
  }
});

test('일꾼 — 시험이 파일 쓰기 함수를 가짜로 바꾸거나 작업 폴더를 옮긴 채 훅을 걸어도 찾는 판의 훅 지켜봄이 적어 파일 전체를 돌고, 앞 시험이 남긴 상태에서 깨지는 윈도우 훅을 본다(새 사슬 1회차 GPT GA1 · 카본 A4)', (t) => {
  const 가린 = 'tests/가린훅.test.js', 옮긴 = 'tests/옮긴훅.test.js';
  const 깨짐 = "if (준비됨) throw new Error('앞 시험이 남긴 상태에서만 깨지는 훅');";
  const { root, 돈것 } = 남기는저장소(t, {
    [가린]: `${윈도우줄}const api = 'node:test', fs = require('node:fs');\n${준비시험}describe('storage', () => { if (윈도우) { const { mock } = require(api); for (const 이름 of ['appendFileSync', 'writeFileSync', 'writeSync']) mock.method(fs, 이름, () => {}); require(api).before(() => { 남김('가린 훅'); ${깨짐} }); mock.restoreAll(); } it('read', () => 남김('storage read')); });\n`,
    [옮긴]: `${윈도우줄}const api = 'node:test';\n${준비시험}describe('storage', () => { if (윈도우) { process.chdir(require('node:os').tmpdir()); require(api).before(() => { 남김('옮긴 훅'); ${깨짐} }); } it('read', () => 남김('storage read')); });\n`,
    'tests/읽은.test.js': "test('읽은 봄', () => {});\n", '윈도우인척': '',
  });
  const { 훅있나 } = require('../tools/lib/서버못본시험.cjs');
  assert.deepEqual([훅있나(root, 가린), 훅있나(root, 옮긴)], [false, false], '글로는 못 짚는 꼴이라 찾는 판으로 간다');
  for (const [파일, 기대] of [[가린, ['가린 훅', '가린 훅', '준비']], [옮긴, ['옮긴 훅', '옮긴 훅', '준비']]]) {
    const r = 숨은판돌기(root, 파일, 나무TAP([['준비', true], ['storage', [['read', true]]]]));
    assert.deepEqual([r.통과함, 돈것()], [false, 기대], `${파일}: ${JSON.stringify(r)}`);
  }
});

test('일꾼 — 찾는 판 뒤 이름 돌기에 서버가 건너뛴 이름과 제 이름이 같은 윈도우 전용 묶음 안 시험이 함께 나오면 파일 전체를 돌아, 준비가 남긴 상태에서 깨지는 그 시험을 본다(새 사슬 1회차 카본 A3)', (t) => {
  const 파일 = 'tests/이름겹친숨은.test.js';
  const { root, 돈것 } = 남기는저장소(t, {
    [파일]: `${윈도우줄}${준비시험}test('check', { skip: !윈도우 }, () => 남김('맨 위 check'));\nif (윈도우) describe('win', () => { it('check', () => { 남김('win check'); if (준비됨) throw new Error('앞 시험이 남긴 상태에서만 깨짐'); }); });\n`,
    'tests/읽은.test.js': "test('읽은 봄', () => {});\n", '윈도우인척': '',
  });
  // 찾는 판은 「check」를 빼며 묶음 안 「check」도 제 이름이 같아 함께 빠지고, 이름 돌기는 준비 없이 둘을 돌아 통과한다 — 다른 시험이 함께 나와 파일 전체를 다시 돈다
  const r = 숨은판돌기(root, 파일, 나무TAP([['준비', true], ['check', true, true]]));
  assert.deepEqual([r.통과함, 돈것()], [false, ['win check', 'win check', '맨 위 check', '맨 위 check', '준비']], JSON.stringify(r));
});

test('일꾼 — 찾는 판에 나온 윈도우 전용 시험이 건너뛴 까닭에 U+2028이 들어도 나온 시험으로 읽어 파일 전체를 돌고, 준비가 남긴 상태에서 깨지는 것을 본다(새 사슬 1회차 GPT GA3)', (t) => {
  const 파일 = 'tests/줄나눔숨은.test.js';
  const { root, 돈것 } = 남기는저장소(t, {
    [파일]: `${윈도우줄}${준비시험}if (윈도우) test('숨은', (t) => { 남김('숨은'); if (!준비됨) return t.skip('준비\\u2028없음'); throw new Error('앞 시험이 남긴 상태에서만 깨짐'); });\n`,
    'tests/읽은.test.js': "test('읽은 봄', () => {});\n", '윈도우인척': '',
  });
  const r = 숨은판돌기(root, 파일, 나무TAP([['준비', true]]));
  assert.deepEqual([r.통과함, 돈것()], [false, ['숨은', '숨은', '준비']], JSON.stringify(r));
});

test('일꾼 — 훅이 있어 서버 TAP만으로 모르는 시험이 더 있을 수 있는 파일은 바꾼 경로를 읽었어도 이름으로 좁히지 않고 파일 전체를 돌아, 앞 시험이 남긴 상태에서 깨지는 윈도우 훅을 본다(새 사슬 1회차 GPT GB2)', (t) => {
  const 파일 = 'tests/읽은훅.test.js';
  const { root, 돈것 } = 남기는저장소(t, {
    [파일]: `${윈도우줄}const { before } = require('node:test');\n${준비시험}if (윈도우) describe('win', () => { before(() => { 남김('윈도우 훅'); if (준비됨) throw new Error('앞 시험이 남긴 상태에서만 깨지는 훅'); }); it('숨은', () => 남김('숨은')); });\n`,
    'tests/읽은.test.js': "test('읽은 봄', () => {});\n", '윈도우인척': '',
  });
  // 서버는 「win 숨은」을 짚었지만 TAP에는 「준비」뿐이고, 이 파일은 바꾼 경로를 서버에서 읽었다 — 예전에는 「win 숨은」만 이름으로 돌아 훅이 준비 없이 지나갔다
  const r = 관련.돌리기({ root, 시험: [파일, 'tests/읽은.test.js'], 자리: false, 바뀐: ['tools/바꾼.js'],
    일꾼: { 실행: () => 일꾼답([[나무TAP([['준비', true]]), 0], [일꾼TAP([['읽은 봄', true]]), 0]], { 못본: { [파일]: { 무늬: ['/^win 숨은$/'] } },
      읽음: { 읽음: { [파일]: [파일, 'tools/바꾼.js'], 'tests/읽은.test.js': ['tests/읽은.test.js', 'tools/바꾼.js'] }, 인자: {}, 본: [파일, 'tests/읽은.test.js'] } }) } });
  assert.deepEqual([r.통과함, 돈것()], [false, ['윈도우 훅', '준비']], JSON.stringify(r));
});

test('일꾼 — 찾는 판에서 숨은 시험이 나와 파일 전체를 다시 돈 파일은 통과한 판의 셈도 이 PC 셈이다 — 서버에 없던 윈도우 시험이 셈에서 빠지지 않는다(새 사슬 1회차 GPT GB3)', (t) => {
  const 파일 = 'tests/숨은셈.test.js';
  const { root, 돈것 } = 남기는저장소(t, {
    [파일]: `${윈도우줄}test('서버가 봄', () => 남김('서버가 봄'));\nif (윈도우) test('숨은', () => 남김('숨은'));\n`,
    'tests/읽은.test.js': "test('읽은 봄', () => {});\n", '윈도우인척': '',
  });
  const r = 숨은판돌기(root, 파일, 일꾼TAP([['서버가 봄', true]]));
  // 찾는 판에 「숨은」이 나와 파일 전체를 다시 돌았다 — 그 파일은 이 PC의 2건, 바꾼 경로를 읽은 시험은 서버의 1건이다
  assert.deepEqual([r.통과함, r.시험, r.통과, 돈것()], [true, 3, 3, ['서버가 봄', '숨은', '숨은']], JSON.stringify(r));
});

test('일꾼 — 서버가 거의 다 본 판의 가벼운 몫은 큰 묶음이 자리를 다 쥐고 있어도 따로 선 줄에서 바로 돈다(12-15)', (t) => {
  const 폴더 = 자리폴더(t), 시험 = ['tests/됨.test.js'];
  const root = 저장소(t, { [시험[0]]: "const { test } = require('node:test'); test('서버가 봄', () => {}); test('건너뜀', () => {});\n" });
  for (let i = 0; i < 2; i++) { const 쥠 = 관련.자리잡기(폴더, { 수: 2 }); t.after(() => 쥠.놓기()); }
  const 돌리기 = (답) => 관련.돌리기({ root, 시험, 자리: { 폴더, 기다림ms: 0 }, 일꾼: { 실행: () => 답 } });
  const 이름만 = 돌리기(일꾼답([[일꾼TAP([['서버가 봄', true], ['건너뜀', true, true]], 60000), 0]], { 못본: {} }));
  assert.deepEqual([이름만.통과함, 이름만.자리], [true, { 번호: 0, 수: 1, 기다린초: 0 }], JSON.stringify(이름만));
  // 서버에서 1분 걸린 파일을 파일째 다시 돌아야 하면 여느 줄이다 — 자리가 없고 기다림이 0이라 자리 없이 돈다
  const 파일째 = 돌리기(일꾼답([[일꾼TAP([['서버가 봄', false]], 60000), 1]], { 못본: {} }));
  assert.deepEqual([파일째.통과함, 파일째.자리.번호, 파일째.자리.수], [true, null, 2], JSON.stringify(파일째));
});

test('일꾼 — 이름으로 도는 시험도 한도 안에 다 못 보면 면제없음으로 멈추고, 서버가 못 끝냈을 뿐인 파일은 예전처럼 시간 넘김 주의다(유호님 12-04 · 10-22)', (t) => {
  const 파일 = 'tests/느림.test.js';
  const root = 저장소(t, { [파일]: "const { test } = require('node:test'); test('빠름', () => {}); test('오래 걸림', () => new Promise((r) => setTimeout(r, 60000)));\n" });
  const 통과답 = () => 일꾼답([[일꾼TAP([['빠름', true], ['오래 걸림', true, true]]), 0]], { 못본: {} });
  const 끊긴답 = (못본) => () => 일꾼답([['TAP version 13\nok 1 - 빠름\n', null]], { 끊김: true, 못본 });
  for (const [이름, 실행, 막음] of [['건너뛴 이름', 통과답, true], ['서버가 못 끝냄', 끊긴답({}), false], ['못 끝냈고 못 본 것도 있음', 끊긴답({ [파일]: { 무늬: ['/^오래 걸림$/'] } }), true]]) {
    let r;
    for (const 한도ms of [3000, 10000, 30000]) {
      r = 관련.돌리기({ root, 시험: [파일], 한도ms, 자리: false, 일꾼: { 실행 } });
      if (막음 || 결과봄(r)) break;
    }
    assert.deepEqual([r.통과함, r.시간넘김, Boolean(r.면제없음)], [false, true, 막음], `${이름}: ${JSON.stringify(r)}`);
    if (막음) assert.match(r.이유, /이 PC에서만 볼 수 있는 파일 1개를 끝까지 못 봤다/, 이름);
    else assert.equal(관련.시간만넘김(r), true, JSON.stringify(r));
  }
});

test('고르기 — 바꾼 코드마다 그것을 가장 적게 거쳐 부르는 시험을 가까운 시험으로 낸다(이름이 같은 시험이 있으면 그것만, 바꾼 시험은 자기 자신)', (t) => {
  const root = 저장소(t, {
    'tools/가나.js': '', 'tools/다라.js': "require('./가나.js');\n", 'tools/마바.js': '', 'tools/홀로.js': '', 'tools/값.json': '{}',
    'tests/가나.test.js': "require('../tools/가나.js');\n", 'tests/가나_둘째.test.js': "require('../tools/가나.js');\n", 'tests/딴이름.test.js': "require('../tools/가나.js');\n",
    'tests/멀리.test.js': "require('../tools/다라.js'); require('../tools/값.json');\n", 'tests/사아.test.js': "require('../tools/마바.js');\n", 'tests/자차.test.js': "require('../tools/마바.js');\n",
  });
  const 가까운 = (바뀐) => 관련.고르기({ root, 바뀐, 지도: null }).가까운;
  assert.deepEqual(가까운(['tools/가나.js']), { 'tools/가나.js': ['tests/가나.test.js', 'tests/가나_둘째.test.js'] });
  assert.deepEqual(가까운(['tools/다라.js', 'tools/마바.js', 'tools/홀로.js', 'tools/값.json', 'tests/멀리.test.js']),
    { 'tools/다라.js': ['tests/멀리.test.js'], 'tools/마바.js': ['tests/사아.test.js', 'tests/자차.test.js'], 'tests/멀리.test.js': ['tests/멀리.test.js'] });
});

test('일꾼으로 — 서버 판정도 이 PC와 같은 몰이판정이다: 끊기기 전 깨진 파일은 깨짐 · 시간 넘김 까닭은 서버 한도(일꾼.한도ms)', (t) => {
  const root = 일꾼저장소(t);
  let 받은한도 = null;
  const 넘김 = 관련.일꾼으로({ root, 시험: ['tests/됨.test.js'], 새파일: [], 한도ms: 15 * 60e3,
    일꾼: { 한도ms: 300e3, 실행: ({ 한도ms }) => { 받은한도 = 한도ms; return { 몰이: { status: null, error: { code: 'ETIMEDOUT' } }, 장부글: null, taps: {}, 초: 300 }; } } });
  assert.equal(받은한도, 300e3);
  assert.match(넘김.이유, /5분 안에 끝나지 않았다/);
  assert.equal(넘김.통과함, false);
  // 앞 파일은 깨져 끝났고 뒤 파일은 돌던 중에 끊겼다 — 앞 파일의 실패는 그대로 깨짐이다(11-26 몰이 설계)
  const 끊김 = 관련.일꾼으로({ root, 시험: ['tests/깨짐.test.js', 'tests/됨.test.js'], 새파일: [], 한도ms: 300e3,
    일꾼: { 실행: () => 일꾼답([[일꾼TAP([['일부러 깨짐', false]]), 1], ['TAP version 13\n', null]], { 끊김: true, 초: 300 }) } });
  assert.equal(끊김.통과함, false);
  assert.equal(관련.시간만넘김(끊김), false, '깨진 파일이 보였으니 시간만 넘긴 것이 아니다');
  assert.deepEqual(끊김.실패.map((x) => [x.이름, x.파일]), [['일부러 깨짐', 'tests/깨짐.test.js']]);
});

test('고르기 최적화 — core.mjs · app.mjs · SKILL.md 과매칭은 막고 path.join 조각 · 변수 분리 · 동적 import · createRequire · __dirname 리터럴 모듈은 보존한다', (t) => {
  const root = 저장소(t, {
    'experiences/ai-one-task/core.mjs': 'export const ok = 1;\n',
    'experiences/entry-check/core.mjs': 'export const other = 2;\n',
    'experiences/synk-calm/src/core.mjs': 'export const g = 3;\n',
    'experiences/other-pkg/src/core.mjs': 'export const o = 4;\n',
    'apps/feature/README.md': '# a\n',
    'other/feature/README.md': '# b\n',
    '.claude/skills/synk-video/SKILL.md': '# video\n',
    '.claude/skills/qa/SKILL.md': '# qa\n',
    '.claude/skills/deploy/SKILL.md': '# deploy\n',
    'pkg/report-builder.mjs': 'export const r = 1;\n',
    'pkg/보내기.mjs': 'export const s = 1;\n',
    'pkg/anchor.cjs': 'module.exports = 1;\n',
    'pkg/helper.cjs': 'module.exports = 2;\n',
    'tests/helper.cjs': 'module.exports = 3;\n',
    'tools/수요스캔/카본조사.js': "const path = require('node:path');\nconst 보내기글 = path.join(__dirname, '카본조사', '보내기.mjs');\nmodule.exports = { 보내기글 };\n",
    'tools/수요스캔/카본조사/보내기.mjs': 'export default 1;\n',
    'tools/wrapper.cjs': "const path = require('node:path');\nmodule.exports = (dir) => path.join(__dirname, dir, 'worker.mjs');\n",
    'tools/worker.mjs': 'export default 1;\n',
    'tests/ai-one-task-import.test.js': "import '../experiences/ai-one-task/core.mjs';\n",
    'tests/ai-one-task-join.test.js': "const p = path.join(root, 'experiences', 'ai-one-task', 'core.mjs');\n",
    'tests/entry-dyn-import.test.js': "const m = await import('../experiences/entry-check/core.mjs'); // core.mjs 주석\n",
    'tests/other-src-core.test.js': "const p = path.join(root, 'experiences', 'other-pkg', 'src', 'core.mjs');\n",
    'tests/synk-calm-src-core.test.js': "const p = path.join(root, 'experiences', 'synk-calm', 'src', 'core.mjs');\n",
    'tests/other-readme.test.js': "const r = path.join(root, 'other', 'feature', 'README.md');\n",
    'tests/video-skill-join.test.js': "const s = path.join(root, '.claude', 'skills', 'synk-video', 'SKILL.md');\n",
    'tests/video-skill-split.test.js': "const dir = path.join(root, '.claude', 'skills', 'synk-video');\nconst s = path.join(dir, 'SKILL.md');\n",
    'tests/qa-skill-split.test.js': "const dir = path.join(skillsRoot, 'qa');\nconst s = path.join(dir, 'SKILL.md');\n",
    'tests/deploy-skill-join.test.js': "const s = path.join(root, '.claude', 'skills', 'deploy', 'SKILL.md');\n",
    'tests/report-concat.test.js': "const m = await import('../pkg/' + 'report-builder' + '.mjs');\n",
    'tests/ko-mjs-concat.test.js': "const m = await import('../pkg/' + '보내기' + '.mjs');\n",
    'tests/rebased-req.test.js': "import { createRequire } from 'node:module';\nconst req = createRequire(new URL('../pkg/anchor.cjs', import.meta.url));\nconst h = req('./helper.cjs');\n",
    'tests/carbon-read.test.js': "const c = require('../tools/수요스캔/카본조사.js');\nconsole.log(c.보내기글);\n",
    'tests/wrapper-var.test.js': "const w = require('../tools/wrapper.cjs');\nconsole.log(w('providers'));\n",
    'tests/korean-word-send.test.js': "const html = '<button aria-label=\"보내기\">보내기</button>';\n",
  });
  const 선택 = (p) => 관련.고르기({ root, 바뀐: [p], 지도: null }).시험;
  assert.deepEqual(선택('experiences/ai-one-task/core.mjs'), ['tests/ai-one-task-import.test.js', 'tests/ai-one-task-join.test.js']);
  assert.deepEqual(선택('experiences/synk-calm/src/core.mjs'), ['tests/synk-calm-src-core.test.js'], 'src 같은 흔한 폴더 뒤는 특유 부모(synk-calm)로 구분해 다른 패키지를 섞지 않는다');
  assert.deepEqual(선택('apps/feature/README.md'), [], '전체 세그먼트 조각경로식은 other/feature/README.md를 고르지 않는다');
  assert.deepEqual(선택('.claude/skills/synk-video/SKILL.md'), ['tests/video-skill-join.test.js', 'tests/video-skill-split.test.js'], '변수 분리 path.join(dir, SKILL.md) 시험도 보존한다');
  assert.deepEqual(선택('.claude/skills/qa/SKILL.md'), ['tests/qa-skill-split.test.js'], '짧은 스킬 폴더명(qa) 변수 분리 path.join(skillsRoot, qa) 시험도 보존한다');
  assert.deepEqual(선택('pkg/report-builder.mjs'), ['tests/report-concat.test.js'], '영문 6자 이상 .mjs 문자열 조합 import를 놓치지 않는다');
  assert.deepEqual(선택('pkg/보내기.mjs'), ['tests/ko-mjs-concat.test.js'], '짧은 한글 .mjs 문자열 조합 import를 놓치지 않으면서 일반 한글 단어(aria-label=보내기)는 오탐하지 않는다');
  assert.deepEqual(선택('pkg/helper.cjs'), ['tests/rebased-req.test.js'], 'createRequire 기준 폴더가 다른 require(./helper.cjs)를 가리지 않는다');
  assert.deepEqual(선택('tools/수요스캔/카본조사/보내기.mjs'), ['tests/carbon-read.test.js', 'tests/ko-mjs-concat.test.js'], '.mjs 3자 한글 단어 오탐은 막고 __dirname 리터럴 path.join 참조와 문자열 조합 import는 보존한다');
  assert.deepEqual(선택('tools/worker.mjs'), [], '변수 인자가 섞인 path.join(__dirname, dir, worker.mjs)는 tools/worker.mjs로 오인하지 않는다');
});

test('일꾼 — 이 PC가 이름만 돌다 깨진 시험도 깨진 수에 든다 · 서버 셈으로 0개 깨짐이라 적지 않는다(GPT GA11 · 카본 A3)', (t) => {
  const 파일 = 'tests/이름깨짐.test.js';
  const root = 저장소(t, { [파일]: "const { test } = require('node:test'); test('서버가 봄', () => {}); test('윈도우', () => { throw new Error('윈도우에서 깨짐'); });\n" });
  const r = 관련.돌리기({ root, 시험: [파일], 자리: false,
    일꾼: { 실행: () => 일꾼답([[일꾼TAP([['서버가 봄', true], ['윈도우', true, true]]), 0]], { 못본: {} }) } });
  assert.deepEqual([r.통과함, r.실패수, r.실패.map((x) => x.이름)], [false, 1, ['윈도우']], JSON.stringify(r));
});
