'use strict';

// 올리기전좁히기 — push 전에는 바꾼 파일과 직접 이어진 시험만, 몇 단계 건너 이어진 시험은 push 뒤 GitHub(12-19).
// 고르기의 「간접」은 임시 git 저장소로, 맡겨도 되는지는 가짜 저장소 상태로 본다. gh · 네트워크는 부르지 않는다. 실제 올리기 흐름은 바로올리기_좁히기.test.js가 본다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const 관련 = require('../tools/관련시험.js');
const 좁 = require('../tools/lib/올리기전좁히기.cjs');
const { 핵심승격경로인가 } = require('../tools/lib/핵심경로.cjs');
const { 저장소이름 } = require('../tools/lib/윈도우CI덮음.cjs');

const 흐름 = `name: syntax-check
on:
  push:
    paths-ignore:
      - 'docs/_ops/트랙.md'
jobs:
  check:
    steps:
      - run: node --test tests/*.test.js
`;
const 넓은흐름 = `name: wide-tests
on:
  push:
    paths-ignore:
      - 'docs/_ops/트랙.md'
jobs:
  wide:
    strategy:
      matrix:
        bundle: [루트]
    steps:
      - run: npm ci
      - name: run tests
        env:
          BUNDLE: \${{ matrix.bundle }}
        run: node tools/ci넓은시험.js "$BUNDLE"
`;
const 넓은도구 = `const 시험꼴 = /\\.test\\.js$/;
const 묶음들 = {
  루트: (p) => 시험꼴.test(p),
};
function 목록(묶음) {
  return 묶음;
}
`;
const 기준선 = 'tests/ci넓은시험_알려진실패.json', 기준선글 = (줄들) => JSON.stringify({ 묶음: { 루트: 줄들 } });
const 실행목록 = { [기준선]: 기준선글([]), '.github/workflows/wide-tests.yml': 넓은흐름, '.github/workflows/conditional-qa.yml': 흐름.replace('syntax-check', 'conditional-qa'), 'tools/ci넓은시험.js': 넓은도구 };
function 저장소(t, 파일) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-좁히기-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  for (const [p, v] of Object.entries({ '.github/workflows/syntax-check.yml': 흐름, ...파일 })) {
    fs.mkdirSync(path.dirname(path.join(폴더, p)), { recursive: true });
    fs.writeFileSync(path.join(폴더, p), v);
  }
  const g = (...a) => execFileSync('git', ['-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...a], { cwd: 폴더, stdio: 'pipe', encoding: 'utf8' });
  g('init', '-q', '-b', 'master'); g('add', '-A'); g('commit', '-q', '-m', '바탕');
  return 폴더;
}
const 직접들 = (r) => r.시험.filter((x) => !r.간접.includes(x));

test('고르기 간접 — 바꾼 코드를 바로 부르는 시험은 직접, 다른 모듈을 거쳐야 닿는 시험은 간접이다', (t) => {
  const root = 저장소(t, {
    'tools/바닥도구.js': 'module.exports = 1;\n',
    'tools/가운데.js': "module.exports = require('./바닥도구.js');\n",
    'tools/꼭대기.js': "module.exports = require('./가운데.js');\n",
    'tests/바로.test.js': "require('../tools/바닥도구.js');\n",
    'tests/건너.test.js': "require('../tools/꼭대기.js');\n",
    'tests/무관.test.js': "require('node:assert');\n",
  });
  const r = 관련.고르기({ root, 바뀐: ['tools/바닥도구.js'], 지도: null });
  assert.deepEqual(r.시험, ['tests/건너.test.js', 'tests/바로.test.js'], '고른 시험 자체는 줄이지 않는다');
  assert.deepEqual(r.간접, ['tests/건너.test.js']);
  // 지도에는 불러온 모듈도 「읽음」으로 남는다 — 모듈로 닿는 시험은 그것만으로 직접이 되지 않는다
  const 칸 = (읽음) => ({ 읽음, 폴더: [], 무늬: [] });
  const 지도 = { run: 1, 시험: { 'tests/건너.test.js': 칸(['tools/바닥도구.js', 'tools/가운데.js']), 'tests/무관.test.js': 칸(['tools/바닥도구.js']) } };
  const m = 관련.고르기({ root, 바뀐: ['tools/바닥도구.js'], 지도 });
  assert.deepEqual(m.간접, ['tests/건너.test.js']);
  assert.ok(직접들(m).includes('tests/무관.test.js'), '모듈로 닿지 않는데 읽은 시험(자료로 읽음)은 직접이다');
});

test('고르기 간접 — 바로 부르는 시험이 없으면 가장 적게 거쳐 부르는 시험을 직접으로 남긴다', (t) => {
  const root = 저장소(t, {
    'tools/바닥도구.js': 'module.exports = 1;\n',
    'tools/가운데.js': "module.exports = require('./바닥도구.js');\n",
    'tools/꼭대기.js': "module.exports = require('./가운데.js');\n",
    'tests/한칸.test.js': "require('../tools/가운데.js');\n",
    'tests/두칸.test.js': "require('../tools/꼭대기.js');\n",
  });
  const r = 관련.고르기({ root, 바뀐: ['tools/바닥도구.js'], 지도: null });
  assert.deepEqual(r.간접, ['tests/두칸.test.js']);
  assert.deepEqual(직접들(r), ['tests/한칸.test.js']);
});

test('고르기 간접 — 바꾼 시험을 바로 부르는 시험은 직접이다', (t) => {
  const root = 저장소(t, {
    'tests/밑.test.js': 'module.exports = 1;\n',
    'tests/부름.test.js': "require('./밑.test.js');\n",
    'tests/건너.test.js': "require('./부름.test.js');\n",
  });
  assert.deepEqual(관련.고르기({ root, 바뀐: ['tests/밑.test.js'], 지도: null }).간접, ['tests/건너.test.js']);
});

test('고르기 간접 — GitHub에 준비물이 없어 이 PC에서만 도는 시험은 몇 단계 건너여도 간접으로 두지 않는다', (t) => {
  const 전용 = 'tests/hermes-synk-validation-data.test.cjs';
  const root = 저장소(t, {
    '.github/workflows/wide-tests.yml': `name: wide-tests\non:\n  push:\njobs:\n  t:\n    steps:\n      - run: node --test tests/*.test.cjs\n`,
    'tools/바닥도구.js': 'module.exports = 1;\n',
    'tools/꼭대기.js': "module.exports = require('./바닥도구.js');\n",
    'tests/바로.test.js': "require('../tools/바닥도구.js');\n",
    'tests/건너.test.js': "require('../tools/꼭대기.js');\n",
    [전용]: "require('../tools/꼭대기.js');\n",
  });
  const r = 관련.고르기({ root, 바뀐: ['tools/바닥도구.js'], 지도: null });
  assert.ok(r.시험.includes(전용), r.시험.join());
  assert.deepEqual(r.간접, ['tests/건너.test.js']);
});

test('고르기 간접 — 편마다 있는 흔한 이름은 간접, 하나뿐인 이름과 경로가 적힌 시험 · 폴더를 훑는 시험 · 바꾼 시험은 직접', (t) => {
  const root = 저장소(t, {
    'docs/편/가/오마주장부.json': '{}\n', 'docs/편/나/오마주장부.json': '{}\n', 'docs/편/가/하나뿐인장부.json': '{}\n',
    'docs/편/가나/오마주장부.json': '{}\n', 'tests/편/가/오마주장부.json': '{}\n',
    'tests/딴편.test.js': "const f = path.join(root, 'docs', '편', '가나', '오마주장부.json');\n",
    'tests/흔한.test.js': "const f = path.join(임시, '오마주장부.json');\n",
    'tests/하나뿐.test.js': "const f = path.join(임시, '하나뿐인장부.json');\n",
    'tests/경로.test.js': "const f = 'docs/편/가/오마주장부.json';\n",
    'tests/조각.test.js': "const f = path.join(root, 'docs', '편', '가', '오마주장부.json');\n",
    'tests/곁.test.js': "const f = path.join(__dirname, '편', '가', '오마주장부.json');\n",
    'tests/훑는.test.js': "require('node:assert');\n",
    'tests/바꾼.test.js': "require('node:assert');\n",
  });
  const 지도 = { run: 1, 시험: { 'tests/훑는.test.js': { 읽음: [], 폴더: [], 무늬: ['*.json'] } } };
  const r = 관련.고르기({ root, 바뀐: ['docs/편/가/오마주장부.json', 'docs/편/가/하나뿐인장부.json', 'tests/바꾼.test.js'], 지도 });
  assert.deepEqual(r.간접, ['tests/곁.test.js', 'tests/딴편.test.js', 'tests/흔한.test.js'], '폴더 이름은 조각째 맞아야 한다');
  const 곁 = 관련.고르기({ root, 바뀐: ['tests/편/가/오마주장부.json'], 지도: null });
  // 저장소 뿌리의 흔한 이름은 폴더를 가릴 수 없으니, 이름이 적힌 시험은 모두 직접으로 둔다
  const 밑 = 저장소(t, { 'package.json': '{}\n', 'desktop/package.json': '{}\n', 'tests/뿌리.test.js': "const f = path.join(root, 'package.json');\n" });
  assert.deepEqual(직접들(관련.고르기({ root: 밑, 바뀐: ['package.json'], 지도: null })), ['tests/뿌리.test.js']);
  assert.deepEqual(직접들(곁), ['tests/경로.test.js', 'tests/곁.test.js', 'tests/조각.test.js'], '시험과 함께 있는 윗폴더는 적지 않아도 된다');
  assert.deepEqual(직접들(r), ['tests/경로.test.js', 'tests/바꾼.test.js', 'tests/조각.test.js', 'tests/하나뿐.test.js', 'tests/훑는.test.js']);
});

const 좋은상태 = { 켜짐: true, 비공개: false, 변수: null, 흐름: { 'syntax-check.yml': 'active', 'wide-tests.yml': 'active', 'conditional-qa.yml': 'active' } };
const 좋은판 = { 바뀐: ['tools/무엇.js'], 핵심인가: () => false, 가지: 'master', 저장소: 저장소이름, 커밋글: ['고침\n'], 상태: 좋은상태 };

test('못맡기는까닭 — 다 맞으면 맡기고, 하나라도 아니거나 모르면 까닭을 낸다', () => {
  assert.equal(좁.못맡기는까닭(좋은판), null);
  const 까닭 = (덧) => 좁.못맡기는까닭({ ...좋은판, ...덧 });
  assert.match(까닭({ 핵심인가: (p) => p === 'tools/무엇.js' }), /핵심 경로.*tools\/무엇\.js/);
  assert.match(까닭({ 가지: 'pc-release' }), /master가 아니다/);
  assert.match(까닭({ 저장소: null }), /push 주소/);
  assert.match(까닭({ 저장소: '남/저장소' }), /push 주소/);
  assert.match(까닭({ 액션: true }), /GitHub Actions 안/);
  assert.match(까닭({ 커밋글: null }), /못 읽었다/);
  assert.match(까닭({ 커밋글: ['고침', '기록 [skip ci]'] }), /건너뛴다/);
  assert.match(까닭({ 상태: { 못씀: 'gh 실패' } }), /gh 실패/);
  assert.match(까닭({ 상태: null }), /상태가 없다/);
  assert.match(까닭({ 상태: { ...좋은상태, 켜짐: false } }), /꺼져 있다/);
  assert.match(까닭({ 상태: { ...좋은상태, 비공개: true } }), /비공개/);
  assert.equal(까닭({ 상태: { ...좋은상태, 비공개: true, 변수: 'on' } }), null);
  for (const f of 좁.흐름들) assert.match(까닭({ 상태: { ...좋은상태, 흐름: { ...좋은상태.흐름, [f]: 'disabled_manually' } } }), new RegExp(f.replace('.', '\\.')));
  let 물음 = 0;
  까닭({ 가지: '딴가지', 상태: () => { 물음 += 1; return 좋은상태; } });
  assert.equal(물음, 0, '앞 조건에서 걸리면 GitHub에 묻지 않는다');
});

const 고름 = { 시험: ['tests/가.test.js', 'tests/나.test.js'], 간접: ['tests/나.test.js'], 까닭: {}, 가까운: {}, 기록전용: false, 지도: 1 };
const 실행 = (명령, 인자) => 인자[0] === 'remote' ? { ok: true, out: `https://github.com/${저장소이름}.git\n` }
  : 인자[0] === 'log' ? { ok: true, out: `${'a'.repeat(40)}\x01고침\n\0` } : 인자[0] === 'diff' ? { ok: true, out: 인자.includes('--name-status') ? 'M\0tools/무엇.js\0' : 'tools/무엇.js\0' } : { ok: false, 사유: '안 부른다' };
// 올릴 커밋의 글 — 여기서는 작업본과 같다. 바꿈으로 그 커밋에서만 다른 글(null은 없는 파일)을 준다. 세 워크플로 모두 트랙만 바꾼 push에 안 뜬다
const 커밋글 = (바꿈 = {}) => (p) => {
  if (바꿈[p] === null) throw Object.assign(new Error('커밋에 없다'), { code: 'ENOENT' });
  if (바꿈[p] instanceof Error) throw 바꿈[p];
  return 바꿈[p] ?? fs.readFileSync(path.join(뿌리, p), 'utf8');
};
const 글읽기 = 커밋글();
const 통과시험 = "const { test } = require('node:test');\nconst assert = require('node:assert/strict');\ntest('값은 하나다', () => { assert.equal(1, 1); });\n";
const 윈도우확인 = "const { test } = require('node:test');\nconst assert = require('node:assert/strict');\ntest('윈도우 폴더 잠금', () => { if (process.platform === 'win32') assert.equal(1, 1); });\n";
let 뿌리 = null;
const 부르기 = (덧) => 좁.좁히기({ root: 뿌리, 고름, 바뀐: ['tools/무엇.js'], 앞: 'O', 머리: 'C', 가지: 'master', 환경: {}, 실행, 글읽기, 상태: 좋은상태, ...덧 });

test('좁히기 — 간접만 빼고 무엇을 미뤘는지 적는다 · 핵심 경로 · 끄기 · 고장에서는 예전처럼 다 돈다', async (t) => {
  뿌리 = 저장소(t, { ...실행목록, 'tests/가.test.js': 통과시험, 'tests/나.test.js': 통과시험, 'tests/창문.test.js': 윈도우확인 });
  const r = await 부르기({});
  assert.deepEqual(r.고름.시험, ['tests/가.test.js']);
  assert.deepEqual(r.미룸, { 수: 1, 시험: ['tests/나.test.js'], 목록: 좁.시험목록글(글읽기) });
  assert.equal(r.못미룸, null);
  assert.deepEqual(고름.시험.length, 2, '받은 고름은 고치지 않는다');

  const 다돈다 = async (덧, 무늬) => {
    const x = await 부르기(덧);
    assert.equal(x.고름.시험.length, 2, String(무늬));
    assert.equal(x.미룸, null);
    assert.match(x.못미룸, 무늬);
  };
  for (const p of ['tools/공개.js', 'tools/lib/git-publish-core.cjs', 'docs/x/company/solio-billing.mjs', 'experiences/a/login.mjs', 'tools/결제창구.js',
    'experiences/a/로그인.mjs', 'desktop/src/sign-in-return.cjs', 'tools/lib/희소읽기.cjs', 'tools/lib/git-commit-plan.cjs', 'tools/낡은곳.js', 기준선, 'tools\\관련시험.js', './tools/관련시험.js',
    // 핵심 경로 목록에 없는 배포 · 시험 관문과, 간접 시험을 돌 워크플로를 고치거나 지운 push(GPT 검수 GA4 · GA5)
    'tools/관련시험.js', 'tools/lib/올리기전좁히기.cjs', 'tools/ci넓은시험.js', 'tools/일꾼/시험.sh', 'tools/company-release/옮기기.mjs', 'tools/배포도우미.js', 'desktop/tools/release-win.cjs', '.github/workflows/syntax-check.yml']) {
    await 다돈다({ 바뀐: ['tools/무엇.js', p] }, /핵심 경로/);
  }
  // 부른 쪽이 모르는 경로라도 바탕..올릴 커밋의 비교에 있으면 본다(지운 워크플로) · 비교를 못 하면 다 돈다
  const 비교 = (답) => (명령, 인자, ...나머지) => (인자[0] === 'diff' ? 답 : 실행(명령, 인자, ...나머지));
  await 다돈다({ 실행: 비교({ ok: true, out: 'tools/무엇.js\0.github/workflows/wide-tests.yml\0' }) }, /wide-tests\.yml/);
  await 다돈다({ 실행: 비교({ ok: false }) }, /바뀐 경로를 못 셌다/);
  // 이번 push의 경로로 세 워크플로가 모두 뜨지 않으면 다 돈다 — 무시하는 경로뿐 · 지운 것뿐 · 300개 넘음 · 워크플로를 못 읽음
  const 상태비교 = (글) => (명령, 인자, ...나머지) => (인자.includes('--name-status') ? { ok: true, out: 글 } : 실행(명령, 인자, ...나머지));
  await 다돈다({ 실행: 상태비교('M\0docs/_ops/트랙.md\0') }, /syntax-check\.yml이 뜬다고 볼 수 없다/);
  await 다돈다({ 실행: 상태비교('D\0tools/무엇.js\0') }, /뜬다고 볼 수 없다/);
  await 다돈다({ 실행: 상태비교(Array.from({ length: 301 }, (_, i) => `M\0docs/${i}.md\0`).join('')) }, /301개/);
  await 다돈다({ 글읽기: () => { throw new Error('커밋에 없다'); } }, /커밋에 없다/);
  await 다돈다({ 글읽기: 커밋글({ '.github/workflows/conditional-qa.yml': 흐름.replace('docs/_ops/트랙.md', 'tools/**') }) }, /conditional-qa\.yml/);
  // 올릴 커밋에서 GitHub가 도는 시험 목록이 작업본과 다르면(낡은 작업본) 다 돈다
  await 다돈다({ 글읽기: 커밋글({ '.github/workflows/syntax-check.yml': 흐름.replace('tests/*.test.js', 'tests/*.test.cjs') }) }, /시험 목록이 이 작업본과 다르다/);
  await 다돈다({ 글읽기: 커밋글({ '.github/workflows/wide-tests.yml': 넓은흐름.replace('[루트]', '[회사]') }) }, /시험 목록이 이 작업본과 다르다/);
  await 다돈다({ 글읽기: 커밋글({ 'tools/ci넓은시험.js': 넓은도구.replace('시험꼴.test(p)', 'false') }) }, /시험 목록이 이 작업본과 다르다/);
  // 시험 걸음의 조건이나 묶음 연결이 달라도 다르다(여러 줄 조건까지) · 다른 걸음만 다르면 같다
  await 다돈다({ 글읽기: 커밋글({ '.github/workflows/syntax-check.yml': `${흐름}        if: >-\n          github.event_name == 'pull_request'\n` }) }, /시험 목록이 이 작업본과 다르다/);
  await 다돈다({ 글읽기: 커밋글({ '.github/workflows/wide-tests.yml': 넓은흐름.replace(/ {8}env:\n.*\n/, '') }) }, /시험 목록이 이 작업본과 다르다/);
  await 다돈다({ 글읽기: 커밋글({ '.github/workflows/wide-tests.yml': 넓은흐름.replace('  wide:\n', "  wide:\n    if: github.event_name == 'schedule'\n") }) }, /시험 목록이 이 작업본과 다르다/);
  // 작업 전체의 조건은 마지막 걸음 뒤에 적혀도 본다
  for (const [f, 글] of [['syntax-check.yml', 흐름], ['wide-tests.yml', 넓은흐름]]) {
    await 다돈다({ 글읽기: 커밋글({ [`.github/workflows/${f}`]: `${글}      - run: echo done\n    if: github.event_name == 'pull_request'\n` }) }, /시험 목록이 이 작업본과 다르다/);
    assert.equal((await 부르기({ 글읽기: 커밋글({ [`.github/workflows/${f}`]: `${글}      - run: echo done\n        if: failure()\n` }) })).미룸.수, 1);
  }
  assert.equal((await 부르기({ 글읽기: 커밋글({ '.github/workflows/wide-tests.yml': 넓은흐름.replace('npm ci', 'npm ci --ignore-scripts').replace("      - 'docs/_ops/트랙.md'\n", "      - 'docs/_ops/트랙.md'\n      - 'docs/새기록.md'\n") }) })).미룸.수, 1);
  await 다돈다({ 글읽기: 커밋글({ 'tools/ci넓은시험.js': 넓은도구.replace('return 묶음;', 'return 묶음.slice(0, 1);') }) }, /시험 목록이 이 작업본과 다르다/);
  for (const 글 of [넓은흐름.replace('tools/ci넓은시험.js', 'tools/딴도구.js'), 넓은흐름.replace('run: node tools', 'run: echo 쉼\n        # node tools')]) {
    await 다돈다({ 글읽기: 커밋글({ '.github/workflows/wide-tests.yml': 글 }) }, /시험 목록 자리를 못 찾았다/);
  }
  // 글자 그대로 견준다 — 접힌 글(run: >-)에서는 빈 줄 하나가 명령을 가르고 설명 줄이 뒤 명령을 지운다. #으로 시작하는 마지막 줄이 따옴표 안의 글일 수도 있다
  const 접힌 = (앞, 줄, 뒤) => 좁.시험목록글(커밋글({ '.github/workflows/syntax-check.yml': 흐름.replace('- run: node --test tests/*.test.js', () => `- run: >-\n          ${앞}\n${줄}          ${뒤}`) }));
  for (const [앞, 뒤] of [['echo checking', 'node --test tests/*.test.js'], [`cmd='node --test tests/*.test.js'; [ "$TITLE" != 'Fix`, "#42' ] || $cmd"]]) {
    for (const 줄 of ['\n', '          # 설명\n']) assert.notEqual(접힌(앞, 줄, 뒤), 접힌(앞, '', 뒤), JSON.stringify([줄, 뒤]));
  }
  // 넓은 시험 기준선에 적힌 시험은 깨져도 빨강이 안 된다 — 미루지 않는다. 기준선이 없거나 파일을 모르는 줄이 있으면 다 돈다
  assert.equal((await 부르기({ 글읽기: 커밋글({ [기준선]: 기준선글([{ 파일: 'tests/나.test.js', 시험: '값' }]) }) })).미룸, null);
  assert.equal((await 부르기({ 글읽기: 커밋글({ [기준선]: 기준선글([{ 파일: 'tests/다.test.js', 시험: '값' }]) }) })).미룸.수, 1);
  await 다돈다({ 글읽기: 커밋글({ [기준선]: 기준선글([{ 파일: '(파일 모름)', 시험: '값' }]) }) }, /파일을 모르는 줄/);
  await 다돈다({ 글읽기: 커밋글({ [기준선]: null }) }, /커밋에 없다/);
  assert.equal((await 부르기({ 글읽기: 커밋글({ 'tools/ci넓은시험.js': 넓은도구.replace(/\n/g, '\r\n') }) })).미룸.수, 1, '줄끝만 다르면 같다');
  for (const 빈 of [{ 앞: '' }, { 머리: null }]) await 다돈다(빈, /올릴 커밋이나 바탕을 모른다/);
  assert.equal((await 부르기({ 환경: null })).미룸.수, 1);
  assert.equal((await 부르기({ 바뀐: ['docs/현장노트/배포_공개.md'] })).미룸.수, 1, '배포를 적은 글은 관문이 아니다');
  await 다돈다({ 환경: { SYNK_올리기전시험: '전부' } }, /전부/);
  await 다돈다({ 환경: { GITHUB_ACTIONS: 'true' } }, /Actions 안/);
  await 다돈다({ 가지: '딴가지' }, /master가 아니다/);
  await 다돈다({ 덧글: '[skip ci]가 붙은 사례' }, /CI를 건너뛴다/);
  assert.equal((await 부르기({ 덧글: '이 push와 무관한 낡은 시험' })).미룸.수, 1);
  await 다돈다({ 실행: () => { throw new Error('git이 없다'); } }, /git이 없다/);
  await 다돈다({ 상태: () => { throw new Error('gh가 없다'); } }, /gh가 없다/);

  // GitHub의 리눅스에서 확인 없이 지나가는 시험은 간접이어도 push 전에 돈다 — 미루면 아무도 안 본다
  const 창문 = { ...고름, 시험: [...고름.시험, 'tests/창문.test.js'], 간접: ['tests/나.test.js', 'tests/창문.test.js'] };
  const 윈 = await 부르기({ 고름: 창문 });
  assert.deepEqual(윈.고름.시험, ['tests/가.test.js', 'tests/창문.test.js']);
  assert.deepEqual(윈.미룸.시험, ['tests/나.test.js']);
  // 작업본이 아니라 올릴 커밋의 시험 글로 본다 — 그 커밋에서 윈도우에서만 확인하는 꼴이 됐거나 없는 시험은 미루지 않는다
  for (const 그글 of [윈도우확인, null]) {
    const x = await 부르기({ 글읽기: 커밋글({ 'tests/나.test.js': 그글 }) });
    assert.deepEqual([x.고름.시험.length, x.미룸, x.못미룸], [2, null, null]);
  }
  for (const 따옴표 of ["'", '`']) {
    const 도우미로 = await 부르기({ 글읽기: 커밋글({ 'tests/나.test.js': `const { test } = require('node:test');\nconst { 보기 } = require(${따옴표}./lib/도우미.js${따옴표});\ntest('값', () => 보기());\n`,
      'tests/lib/도우미.js': "const assert = require('node:assert/strict');\nexports.보기 = () => { if (process.platform === 'win32') assert.equal(1, 1); };\n" }) });
    assert.equal(도우미로.미룸, null, '커밋에만 있는 도우미의 확인도 본다');
  }
  // 커밋의 도우미를 읽다 실패한 것은 없는 것이 아니다 — 그 시험은 미루지 않는다. 폴더 이름이면 없는 것으로 친다
  for (const [탈, 미룸] of [[Object.assign(new Error('읽기 실패'), { code: 'EIO' }), false], [new Error('커밋 C의 tests/lib가 파일이 아니다(tree)'), true]]) {
    const x = await 부르기({ 글읽기: 커밋글({ 'tests/나.test.js': `${통과시험}require('./lib/도우미.cjs');\n`, 'tests/lib/도우미.cjs': 탈,
      ...Object.fromEntries(['.js', '.cjs', '.mjs', '/index.js'].map((s) => [`tests/lib/도우미.cjs${s}`, null])) }) });
    assert.equal(Boolean(x.미룸), 미룸, 탈.message);
  }
  const 윈만 = await 부르기({ 고름: { ...창문, 간접: ['tests/창문.test.js'] } });
  assert.deepEqual([윈만.고름.시험.length, 윈만.미룸, 윈만.못미룸], [3, null, null]);

  const 없음 = await 부르기({ 고름: { ...고름, 간접: [] } });
  assert.deepEqual([없음.고름.시험.length, 없음.미룸, 없음.못미룸], [2, null, null], '간접이 없으면 물을 것도 없다');
});

test('시험목록글 — 실제 워크플로의 어느 줄이 바뀌어도, 시험을 돌지 않는 걸음 안이 아니면 알아챈다', () => {
  const 뿌리폴더 = path.resolve(__dirname, '..');
  const 원글 = new Map(['.github/workflows/syntax-check.yml', '.github/workflows/wide-tests.yml', 'tools/ci넓은시험.js'].map((p) => [p, fs.readFileSync(path.join(뿌리폴더, p), 'utf8').replace(/\r/g, '')]));
  const 본디 = 좁.시험목록글((p) => 원글.get(p));
  const 바꿔 = (f, 줄들) => { try { return 좁.시험목록글((p) => (p === f ? 줄들.join('\n') : 원글.get(p))) !== 본디; } catch { return true; } };
  for (const [f, 시험줄] of [['.github/workflows/syntax-check.yml', /node --test .*tests\/\*/], ['.github/workflows/wide-tests.yml', /ci넓은시험\.js/]]) {
    const 줄들 = 원글.get(f).split('\n');
    const on안 = (i) => /^on:/.test(줄들.slice(0, i + 1).findLast((l) => /^\S/.test(l) && !l.startsWith('#')) || '');
    const 걸음 = (i) => { // i번째 줄이 든 걸음의 글 — 걸음 밖이면 null
      let a = i, b = i + 1;
      while (a >= 0 && !/^ {6}- /.test(줄들[a])) { if (/^ {0,4}[^\s#]/.test(줄들[a])) return null; a -= 1; }
      while (b < 줄들.length && !/^ {6}- |^ {0,4}[^\s#]/.test(줄들[b])) b += 1;
      return 줄들.slice(a, b).filter((l) => !/^\s*#/.test(l)).join('\n');
    };
    let 봄 = 0;
    줄들.forEach((l, i) => {
      if (on안(i)) return;
      const 조건 = [...줄들.slice(0, i + 1), "    if: github.event_name == 'pull_request'", ...줄들.slice(i + 1)];
      assert.ok(바꿔(f, 조건), `${f} ${i + 1}줄 뒤의 작업 조건`);
      if (!l.trim() || /^\s*#/.test(l)) return;
      봄 += 1;
      if (바꿔(f, [...줄들.slice(0, i), ...줄들.slice(i + 1)])) return;
      const 글 = 걸음(i);
      assert.ok(글 !== null && !시험줄.test(글), `${f} ${i + 1}줄을 지워도 모른다: ${l}`);
    });
    assert.ok(봄 > 50, `${f}에서 본 줄 ${봄}`);
  }
});

test('관문인가 — 올리기와 시험 도구를 불러들일 때 함께 실리는 저장소 모듈은 모두 관문이거나 핵심 경로다', () => {
  // 깨지면 관문 도구가 새 모듈을 부르기 시작한 것이다 — tools/lib/올리기전좁히기.cjs 관문경로들에 그 이름을 더한다
  // .git 안의 것은 저장소 모듈이 아니다. tools/일꾼시험.js가 격리 사본에 먼저 불러오는 .git/worker-pc-modules.cjs가 여기 든다
  const 뿌리폴더 = path.resolve(__dirname, '..');
  const 글 = `const path = require('node:path');
    for (const p of ['tools/바로올리기.js', 'tools/lib/git-publish-core.cjs', 'tools/관련시험.js', 'tools/일꾼시험.js', 'tools/lib/올리기전좁히기.cjs']) require(path.resolve(p));
    const 모듈 = Object.keys(require.cache).map((p) => path.relative(process.cwd(), p).replace(/\\\\/g, '/')).filter((p) => !p.startsWith('..') && !p.startsWith('.git/') && !p.includes('node_modules/'));
    const { 관문인가 } = require(path.resolve('tools/lib/올리기전좁히기.cjs')), { 핵심승격경로인가 } = require(path.resolve('tools/lib/핵심경로.cjs'));
    console.log(JSON.stringify({ 모듈, 빠짐: 모듈.filter((p) => !관문인가(p) && !핵심승격경로인가(p)) }));`;
  const r = JSON.parse(execFileSync(process.execPath, ['-e', 글], { cwd: 뿌리폴더, encoding: 'utf8', windowsHide: true }).trim().split('\n').at(-1));
  assert.ok(r.모듈.length > 10 && r.모듈.includes('tools/lib/핵심경로.cjs'), `불러들인 모듈 ${r.모듈.length}`);
  assert.deepEqual(r.빠짐, []);
});

test('핵심승격경로인가 — 로그인, 돈, 보안과 내보내는 관문은 들고, 시험과 보통 파일은 들지 않는다', () => {
  for (const p of ['src/auth/login.js', 'atlas/engine.js', 'tools/payment.js', 'tools/GPT워커.js', 'tools/검수.mjs', 'tools/lib/검수판정.mjs', 'tools\\lib\\클로드키.js', './docs/_ops/돈장부.json', 'experiences/a/결제창.mjs']) assert.equal(핵심승격경로인가(p), true, p);
  for (const p of ['tests/auth.test.js', 'tools/무엇.js', 'tools/lib/검수캡처.mjs', 'experiences/a/authors.mjs', '', null]) assert.equal(핵심승격경로인가(p), false, String(p));
});

test('관문인가 — 손님의 로그인과 돈을 다루는 서버와 계정 자리는 이름에 그런 낱말이 없어도 모두 돈다(12-20)', () => {
  const 회사 = 'docs/마케팅/온라인마케팅지도/engagement/company/';
  for (const p of ['solio-portone.mjs', 'solio-credits.mjs', 'solio-orders.mjs', 'solio-plans.mjs', 'book-store.mjs', 'pulse-ledger.mjs', 'synk-identity.mjs', 'customer-identity.mjs', 'admin-role.mjs', 'server.mjs', '새로생긴.mjs', 'pulse-mail-relay/코드.gs']) {
    assert.equal(좁.관문인가(회사 + p), true, p);
  }
  for (const p of ['account/world-learning-host.js', 'experiences/synk-account/src/app.mjs', 'experiences/synk-shield/crates/shield-core/src/lib.rs', 'tools/synk-id/lib.js', 'Code.js', '엔진_synkbrief.js',
    'desktop/src/personal-account.cjs', 'desktop/src/chatgpt-identity.cjs', 'experiences/synk-home-v2/public/shift/solio/checkout/checkout.mjs', 'tools/cortex-native/crates/cortex-vault/src/lib.rs']) assert.equal(좁.관문인가(p), true, p);
  // 서버의 화면과 시험, 문서, 딴 자리의 같은 낱말은 넓히지 않는다
  for (const p of [회사 + 'public/pulse-app/film-views.mjs', 회사 + 'qa/verify-social-workspace.mjs', 회사 + 'solio-orders.test.mjs', 회사 + 'solio-portone.test.mjs', 회사 + 'qa/verify-identity.mjs', 회사 + 'README.md', 'experiences/drama/Code.js', 'desktop/src/accounting-view.cjs', 'tools/무엇.js']) {
    assert.equal(좁.관문인가(p), false, p);
  }
});

test('미룸확인 — push 바로 앞에서 올릴 커밋과 저장소 상태를 다시 보고, 어긋나거나 던지면 까닭을 낸다', async (t) => {
  뿌리 = 저장소(t, { ...실행목록, 'tests/나.test.js': 통과시험 });
  const 확인 = (덧) => 좁.미룸확인({ root: 뿌리, 미룬: ['tests/나.test.js'], 목록: 좁.시험목록글(글읽기), 바뀐: ['tools/무엇.js'], 앞: 'O', 머리: 'C', 가지: 'master', 환경: {}, 실행, 글읽기, 상태: 좋은상태, ...덧 });
  assert.equal(await 확인({}), null);
  const 글 = (g) => (명령, 인자, ...나머지) => (인자[0] === 'log' ? { ok: true, out: `${'a'.repeat(40)}\x01${g}\n\0` } : 실행(명령, 인자, ...나머지));
  assert.match(await 확인({ 실행: 글('고침\n\n관련 시험 무관 실패: x — [skip ci]가 붙은 사례') }), /건너뛴다/);
  assert.match(await 확인({ 상태: { ...좋은상태, 흐름: { ...좋은상태.흐름, 'syntax-check.yml': 'disabled_manually' } } }), /syntax-check\.yml/);
  assert.match(await 확인({ 상태: () => { throw new Error('gh가 없다'); } }), /확인 실패\(gh가 없다\)/);
  // 거절돼 다시 쌓는 사이 남이 미룬 시험을 윈도우 전용으로 바꾸거나 지웠거나, GitHub 실행 목록을 바꿨으면 올리지 않는다
  for (const 그글 of [윈도우확인, null]) assert.match(await 확인({ 글읽기: 커밋글({ 'tests/나.test.js': 그글 }) }), /tests\/나\.test\.js.*확인하지 못하는 꼴/);
  assert.match(await 확인({ 글읽기: 커밋글({ '.github/workflows/wide-tests.yml': 넓은흐름.replace('[루트]', '[회사]') }) }), /시험 목록이 시험을 고를 때와 다르다/);
  // 공용 작업본은 시험을 도는 사이 최신 판으로 옮겨진다 — 작업본이 새 커밋과 같아졌어도 고를 때의 목록과 다르면 올리지 않는다
  const 새흐름 = 흐름.replace('tests/*.test.js', 'tests/*-unit.test.js'), 워크플로 = '.github/workflows/syntax-check.yml';
  const 본디목록 = 좁.시험목록글(글읽기);
  fs.writeFileSync(path.join(뿌리, 워크플로), 새흐름);
  assert.match(await 확인({ 목록: 본디목록, 글읽기: 커밋글({ [워크플로]: 새흐름 }) }), /시험 목록이 시험을 고를 때와 다르다/);
  assert.equal(await 확인({ 목록: 본디목록, 글읽기: 커밋글({ [워크플로]: 흐름 }) }), null, '작업본만 달라진 것은 막지 않는다');
  fs.writeFileSync(path.join(뿌리, 워크플로), 흐름);
  for (const 빈 of [{ 미룬: undefined }, { 미룬: [] }, { 목록: undefined }]) assert.match(await 확인(빈), /목록을 못 받았다/);
  // 둔 상태(한 시간)가 멀쩡해도 쓰지 않고 새로 묻는다 — 고를 때는 그 상태를 쓴다
  const 둠 = path.join(뿌리, '.git', 'synk-윈도우CI', '저장소상태.json');
  fs.mkdirSync(path.dirname(둠), { recursive: true });
  fs.writeFileSync(둠, JSON.stringify({ ...좋은상태, 저장소: 저장소이름, 시각: Date.now() }));
  let 물음 = 0;
  const 셈 = (명령, 인자, ...나머지) => {
    if (명령 === 'gh') { 물음 += 1; return { ok: false, 사유: '끊김' }; }
    return 인자[0] === 'rev-parse' ? { ok: true, out: `${path.join(뿌리, '.git')}\n` } : 실행(명령, 인자, ...나머지);
  };
  assert.equal((await 부르기({ 상태: undefined, 실행: 셈 })).미룸.수, 1);
  assert.equal(물음, 0, '고를 때는 둔 상태를 쓴다');
  assert.match(await 확인({ 상태: undefined, 실행: 셈 }), /끊김/);
  assert.ok(물음 > 0);
});

test('고르기 간접 — 지도에서 자료를 읽었거나 코드를 읽고 이름도 적은 시험은 모듈로 닿아도 직접이다 · 가르다 던지면 모두 직접이다', (t) => {
  const root = 저장소(t, {
    'docs/편/가/오마주장부.js': 'module.exports = 1;\n', 'docs/편/나/오마주장부.js': 'module.exports = 2;\n', 'docs/편/가/값.json': '{}\n',
    'tools/도우미.js': "require('../docs/편/가/값.json');\nmodule.exports = require('../docs/편/가/오마주장부.js');\n",
    'tests/바로.test.js': "require('../docs/편/가/오마주장부.js');\nrequire('../docs/편/가/값.json');\n",
    'tests/둘다.test.js': "require('../tools/도우미.js');\nconst dir = 편폴더();\nfs.readFileSync(dir + '/오마주장부.js');\n",
    'tests/건너.test.js': "require('../tools/도우미.js');\n",
  });
  const p = 'docs/편/가/오마주장부.js', 칸 = (무늬 = []) => ({ 읽음: [p], 폴더: [], 무늬 });
  const 지도 = (무늬) => ({ run: 1, 시험: { 'tests/둘다.test.js': 칸(), 'tests/건너.test.js': 칸(무늬) } });
  assert.deepEqual(관련.고르기({ root, 바뀐: [p], 지도: 지도() }).간접, ['tests/건너.test.js']);
  // 자료는 모듈로 닿아도 시험이 그 값을 보는지 가르지 못하니, 읽은 기록이 있으면 직접으로 둔다
  const 자료 = 'docs/편/가/값.json', 자료지도 = { run: 1, 시험: { 'tests/건너.test.js': { 읽음: [자료], 폴더: [], 무늬: [] } } };
  assert.deepEqual(관련.고르기({ root, 바뀐: [자료], 지도: 자료지도 }).간접, ['tests/둘다.test.js']);
  // index.js처럼 글에서 이름만으로는 고르지 않는 파일도, 읽은 기록이 있고 이름이 적혔으면 직접이다
  const 흔한 = 저장소(t, {
    'tools/가/index.js': 'module.exports = 1;\n', 'tools/나/index.js': 'module.exports = 2;\n', 'tools/도우미.js': "module.exports = require('./가/index.js');\n",
    'tests/바로.test.js': "require('../tools/가/index.js');\n", 'tests/둘다.test.js': "require('../tools/도우미.js');\nfs.readFileSync(dir + '/index.js');\n", 'tests/건너.test.js': "require('../tools/도우미.js');\n",
  });
  const 흔한칸 = { 읽음: ['tools/가/index.js'], 폴더: [], 무늬: [] };
  assert.deepEqual(관련.고르기({ root: 흔한, 바뀐: ['tools/가/index.js'], 지도: { run: 1, 시험: { 'tests/둘다.test.js': 흔한칸, 'tests/건너.test.js': 흔한칸 } } }).간접, ['tests/건너.test.js']);
  const 깨진 = 관련.고르기({ root, 바뀐: [p], 지도: 지도([null]) }); // 무늬 칸이 글이 아닌 지도
  assert.deepEqual(깨진.간접, []);
  assert.deepEqual(깨진.시험, ['tests/건너.test.js', 'tests/둘다.test.js', 'tests/바로.test.js'], '고른 시험은 그대로 남는다');
});
