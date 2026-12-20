'use strict';

// 바로올리기 — push 전에는 직접 이어진 시험만 돌고 몇 단계 건너 이어진 시험은 GitHub에 미루는 흐름(12-19, tools/lib/올리기전좁히기.cjs).
// 임시 bare 원격과 세션 워크트리로 실제 올리기를 돈다. 저장소 상태와 시험 실행기는 가짜다 — gh · 네트워크는 부르지 않는다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

const 좁 = require('../tools/lib/올리기전좁히기.cjs');
const { 저장소이름 } = require('../tools/lib/윈도우CI덮음.cjs');
const { 도구, 새판 } = require('./lib/바로올리기판.js');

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
const 파일 = {
  'tests/ci넓은시험_알려진실패.json': '{ "묶음": { "루트": [] } }\n',
  '.github/workflows/syntax-check.yml': 흐름, '.github/workflows/wide-tests.yml': 넓은흐름,
  'tools/ci넓은시험.js': 'const 시험꼴 = /\\.test\\.js$/;\nconst 묶음들 = {\n  루트: (p) => 시험꼴.test(p),\n};\nfunction 목록(묶음) {\n  return 묶음;\n}\n',
  '.github/workflows/conditional-qa.yml': 흐름.replace('syntax-check', 'conditional-qa'),
  'tools/바닥도구.js': 'module.exports = 1;\n',
  'tools/꼭대기.js': "module.exports = require('./바닥도구.js');\n",
  'tests/바로.test.js': "require('../tools/바닥도구.js');\n",
  'tests/건너.test.js': "require('../tools/꼭대기.js');\n",
};
const 좋은상태 = { 켜짐: true, 비공개: false, 변수: null, 흐름: { 'syntax-check.yml': 'active', 'wide-tests.yml': 'active', 'conditional-qa.yml': 'active' } };
// 원격 주소만 GitHub로 보이게 하고 커밋 글과 비교는 임시 저장소의 실제 git으로 읽는다
const 실행 = (명령, 인자, { cwd }) => {
  if (인자[0] === 'remote') return { ok: true, out: `https://github.com/${저장소이름}.git\n` };
  const r = spawnSync(명령, 인자, { cwd, encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? { ok: true, out: r.stdout } : { ok: false, 사유: r.stderr };
};

test('바로올리기 — 좁힌 시험만 push 전에 돌리고, 미룬 수나 못 미룬 까닭을 결과 글에 보인다', async (t) => {
  const 원래 = 좁.좁히기, 원래확인 = 좁.미룸확인;
  t.after(() => { 좁.좁히기 = 원래; 좁.미룸확인 = 원래확인; });
  let 확인답 = 'gh 끊김';
  const 확인받음 = [];
  좁.미룸확인 = async (옵션) => { 확인받음.push(옵션); return 확인답 || 원래확인({ ...옵션, 환경: {}, 실행, 상태: 좋은상태 }); };
  let 받은 = null;
  좁.좁히기 = (옵션) => { 받은 = 옵션; return 원래({ ...옵션, 환경: {}, 실행, 상태: 좋은상태 }); };
  const 판 = 새판(t, { 파일 }), 워 = 판.워크트리('wt');
  워.쓰기('tools/바닥도구.js', 'module.exports = 2;\n');
  const 돈 = [], 바탕 = 판.원격머리();
  const 올리기 = (덧) => 도구.올리기({ 저장소: 워.폴더, 경로들: ['tools/바닥도구.js'], 메시지: '바닥 2\n',
    관련시험돌리기: ({ 시험 }) => { 돈.push([...시험]); return { 통과함: true, 시험: 1, 통과: 1, 실패수: 0, 실패: [], 초: 1 }; }, ...덧 });
  // 미리 보기는 GitHub에 묻지 않고 건너 이어진 수만 알린다
  const 미리 = await 올리기({});
  assert.equal(받은, null);
  assert.equal(미리.관련시험.건너이어짐, 1);
  assert.match(도구._시험.올리기글(미리), /이 가운데 1개는 몇 단계 건너 이어진 시험이다/);
  // push 바로 앞 확인이 어긋나면 올리지 않는다
  const 멈춤 = await 올리기({ 실행: true });
  assert.equal(멈춤.결과, '멈춤');
  assert.match(멈춤.이유, /GitHub에 미룬 시험 1개를 .*확인하지 못했다\(gh 끊김\)/);
  assert.equal(판.원격머리(), 바탕);
  확인답 = null;
  // 커밋 글이 CI를 건너뛰면 미루지 않고 모두 돈다(실제 커밋 글을 읽는다)
  const 건너뜀 = await 올리기({ 실행: true, 메시지: '바닥 2 [skip ci]\n', 관련시험돌리기: ({ 시험 }) => ({ 통과함: false, 시험: 시험.length, 통과: 0, 실패수: 1, 초: 1, 실패: [{ 이름: '일부러 멈춤', 위치: 시험[0], 파일: 시험[0] }] }) });
  assert.equal(건너뜀.결과, '멈춤');
  assert.equal(건너뜀.관련시험.수, 2);
  assert.match(건너뜀.관련시험.못미룸, /CI를 건너뛴다/);
  const r = await 올리기({ 실행: true });
  assert.equal(r.결과, '올림', r.이유);
  assert.deepEqual(돈, [['tests/바로.test.js'], ['tests/바로.test.js']]);
  const 머리 = 판.원격머리();
  assert.equal(받은.덧글, '', '무관까닭을 넘긴다');
  assert.deepEqual(확인받음.at(-1).미룬, ['tests/건너.test.js']);
  assert.match(확인받음.at(-1).목록, /node --test tests/, '고를 때 확인한 실행 목록을 넘긴다');
  for (const x of [받은, 확인받음.at(-1)]) assert.deepEqual([x.바뀐, x.가지, x.앞, x.머리], [['tools/바닥도구.js'], 'master', 바탕, 머리], '올릴 커밋과 바탕을 넘긴다');
  assert.deepEqual(r.관련시험.미룸, { 수: 1, 시험: ['tests/건너.test.js'] });
  assert.match(도구._시험.올리기글(r), /몇 단계 건너 이어진 시험 1개 파일은 올린 뒤 GitHub가 확인한다/);
  // 못 미뤘으면(핵심 경로 · GitHub 상태 모름 따위) 그 까닭을 보인다
  const 못 = 도구._시험.올리기글({ ...r, 관련시험: { ...r.관련시험, 미룸: undefined, 못미룸: 'gh 실패' } });
  assert.match(못, /GitHub에 맡기지 않고 여기서 돈다 — gh 실패/);
});

test('바로올리기 — 시험을 건너뛰는 판은 가르지 않고, 여기서 돈다는 말도 하지 않는다', async (t) => {
  const 원래 = 좁.좁히기;
  t.after(() => { 좁.좁히기 = 원래; });
  let 부름 = 0;
  좁.좁히기 = async (o) => { 부름 += 1; return { 고름: o.고름, 미룸: null, 못미룸: '핵심 경로' }; };
  const 판 = 새판(t, { 파일 }), 워 = 판.워크트리('wt');
  워.쓰기('tools/바닥도구.js', 'module.exports = 2;\n');
  const 미리 = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['tools/바닥도구.js'], 메시지: '바닥 2\n', 시험건너뜀: '시험 자리' });
  assert.equal(미리.관련시험.건너이어짐, undefined);
  assert.doesNotMatch(도구._시험.올리기글(미리), /몇 단계 건너 이어진/);
  const r = await 도구.올리기({ 저장소: 워.폴더, 경로들: ['tools/바닥도구.js'], 메시지: '바닥 2\n', 실행: true, 시험건너뜀: '시험 자리' });
  assert.equal(r.결과, '올림', r.이유);
  assert.equal(부름, 0);
  assert.doesNotMatch(도구._시험.올리기글(r), /여기서 돈다|GitHub가 확인한다/);
});
