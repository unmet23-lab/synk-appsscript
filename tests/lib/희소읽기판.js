/* CI 희소 체크아웃 검사 시험의 공용 판 — tests/희소읽기*.test.js가 함께 쓴다(12-10 한 파일을 나누며 옮김).
 * 여기에는 임시 저장소 · 지어낸 워크플로 · 일꾼 서버 답을 둔다. 실제로 올리는 판(bare 원격 · 공용 작업본 · 워크트리)은 tests/lib/희소올리기판.js다.
 * 나눈 까닭: 한 파일 안 시험은 동기 git 호출로 차례로 돈다. 61개가 한 파일이라 덜 바쁠 때도 8분 안팎, 바쁠 때는 push 앞 관련 시험의 15분 한도를 넘겼다.
 *   파일을 나눠야 나란히 돈다(docs/현장노트/시험_화면확인.md).
 * 나눈 자리: 판정 · 워크플로 해석 · 격리 설치 폴더는 희소읽기, 관련 시험을 실제로 돌리는 시험은 희소읽기_돌리기, push까지 가는 시험은 희소읽기_올리기 1~5(띄우는 프로세스 수로 맞췄다).
 *   실제 저장소 목록을 git ls-files로 훑는 시험은 희소읽기에만 둔다 — 그런 시험이 든 파일은 읽기 지도의 무늬가 *가 되어 무엇을 바꿔도 뽑힌다.
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const 희소 = require('../../tools/lib/희소읽기.cjs');

const ROOT = path.resolve(__dirname, '..', '..');

/** 저장소 체크아웃 한 단계의 워크플로 글. 덧: sparse 블록 뒤에 붙일 줄(시험을 고르는 줄). */
const 체크아웃 = (규칙들, { 원뿔끔 = true, 덧 = '' } = {}) => [
  'name: x', 'jobs:', '  a:', '    steps:', '      - uses: actions/checkout@v5', '        with:', '          persist-credentials: false',
  ...(원뿔끔 ? ['          sparse-checkout-cone-mode: false'] : []), '          sparse-checkout: |', ...규칙들.map((r) => `            ${r}`), '', 덧,
].join('\n');
const 문법덧 = '      - run: node --test --test-reporter=tap tests/*.test.js 2>&1 | tee "$log"\n';

function 저장소(t, 파일) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-희소읽기-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  for (const [p, v] of Object.entries({ 'README.md': '시험\n', ...파일 })) {
    fs.mkdirSync(path.dirname(path.join(폴더, p)), { recursive: true });
    fs.writeFileSync(path.join(폴더, p), v);
  }
  const g = (...a) => execFileSync('git', ['-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...a], { cwd: 폴더, stdio: 'pipe' });
  g('init', '-q', '-b', 'master');
  g('add', '-A');
  g('commit', '-q', '-m', '바탕');
  return 폴더;
}

function 임시(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-희소기록-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  return 폴더;
}
const 기록쓰기 = (폴더, 기록들) => 기록들.forEach((r, i) => fs.writeFileSync(path.join(폴더, `${r.pid}-${i}.json`), JSON.stringify(r)));

/** 일꾼 서버 답(tools/일꾼시험.js 응답읽기가 돌려주는 꼴) — 시험 하나가 통과한 판. */
function 일꾼답(읽음) {
  const tap = ['TAP version 13', 'ok 1 - 서버', '1..1', '# tests 1', '# suites 0', '# pass 1', '# fail 0', '# cancelled 0', '# skipped 0', '# todo 0', '# duration_ms 1', ''].join('\n');
  const 장부글 = [{ 몰이판: 1, 수: 1 }, { 번호: 0, 시작: true }, { 번호: 0, 종료: 0, 신호: null }, { 끝: true }].map((x) => `${JSON.stringify(x)}\n`).join('');
  return { 몰이: { status: 0, signal: null }, 장부글, taps: { 0: tap }, 환경: [], 초: 1, ...(읽음 ? { 읽음 } : {}) };
}
const 커밋하기 = (root, 글) => {
  const g = (...a) => execFileSync('git', ['-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...a], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
  g('add', '-A');
  g('commit', '-q', '-m', 글);
  return g('rev-parse', 'HEAD').trim();
};
const 값읽는시험 = (덧 = '') => "const fs = require('node:fs'), path = require('node:path');\n"
  + `require('../tools/값.json');${덧}\nrequire('node:test')('wasm을 읽는다', () => { fs.readFileSync(path.join(__dirname, '..', 'src', 'data-worker.wasm')); });\n`;

/** 그 커밋의 tests/값.test.js가 data-worker.wasm을 읽나 — 가짜 일꾼이 「그 커밋에서 돈」 읽음을 지어낸다. */
const 커밋에서읽나 = (root, 머리) => execFileSync('git', ['show', `${머리}:tests/값.test.js`], { cwd: root, encoding: 'utf8' }).includes('data-worker.wasm');
const 가짜일꾼 = (root, 머리) => ({ 머리, 실행: (입력) => 일꾼답({
  읽음: Object.fromEntries(입력.시험.map((x) => [x, 커밋에서읽나(root, 머리) ? ['src/data-worker.wasm'] : []])), 인자: {}, 본: 입력.시험 }) });
const 흐름3 = (예외, 돈다 = true) => 체크아웃(['/*', '!*.[wW][aA][sS][mM]', ...(예외 ? ['/src/data-worker.wasm'] : [])],
  { 덧: 돈다 ? 문법덧 : '      - run: node --test --test-reporter=tap tests/다른.test.js 2>&1 | tee "$log"\n' });
const wasm읽기 = "fs.readFileSync(path.join(__dirname, '..', 'src', 'data-worker.wasm'))";
const 직접시험 = 'tests/git-storage-check.test.cjs';
const 문법시험 = (yaml) => 희소.흐름들.find((x) => x.이름 === 'syntax-check').시험(ROOT, yaml);
const 읽어 = (yaml) => { const 도나 = 문법시험(yaml); return { 직접: [...도나.직접].sort(), 도나 }; };

module.exports = { ROOT, 체크아웃, 문법덧, 저장소, 임시, 기록쓰기, 일꾼답, 커밋하기, 값읽는시험, 커밋에서읽나, 가짜일꾼, 흐름3, wasm읽기, 직접시험, 문법시험, 읽어 };
