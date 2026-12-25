'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 결정들, 트랙들 } = require('../tools/지금상태.js');

test('지금과 두 기준 판의 결정·트랙을 git show로 읽은 행과 대조한다', (t) => {
  const 작업 = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-docs-'));
  t.after(() => fs.rmSync(작업, { recursive: true, force: true }));
  const 상태폴더 = path.join(작업, 'cache');
  const 문서 = path.join(작업, 'docs', '_ops');
  fs.mkdirSync(문서, { recursive: true });
  const git = (args, options = {}) => execFileSync('git', ['-C', 작업, ...args], {
    encoding: 'utf8', windowsHide: true, ...options,
  });
  git(['init', '-q']);
  git(['config', 'core.autocrlf', 'false']);
  const 올리기 = (제목, 날) => {
    git(['add', 'docs']);
    git(['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 제목], {
      env: { ...process.env, GIT_AUTHOR_DATE: '2025-12-01T10:00:00+09:00', GIT_COMMITTER_DATE: 날 },
    });
    return git(['rev-parse', 'HEAD']).trim();
  };
  const 결정글 = (날, 글) => `| ${날} | 확정 | [시험 작업] ${글} | 참조 |\r\n`;
  const 옛결정 = 결정글('2026-01-01', '첫 선택');
  fs.writeFileSync(path.join(문서, '결정.md'), 옛결정);
  const 밖기준 = 올리기('outside', '2026-01-01T01:02:03+09:00');
  const 트랙글 = '## 1. 유호님 차례\r\n- **시험 작업** [자료](../../tools/example.js) 😀\r\n';
  fs.writeFileSync(path.join(문서, '트랙.md'), 트랙글);
  const 기준 = 올리기('track', '2026-01-02T03:02:01-04:00');
  fs.writeFileSync(path.join(문서, '결정.md'), 옛결정 + 결정글('2026-01-02', '다음 선택'));
  const 판 = 올리기('new decision', '2026-01-03T11:00:00+02:00');
  const 예전 = (sha, 종류) => (종류 === '결정' ? 결정들 : 트랙들)(git(['show', `${sha}:docs/_ops/${종류}.md`]));
  const 판때 = (sha) => Number(git(['show', '-s', '--format=%ct', sha]).trim()) * 1000 || null;
  const 예상 = {
    판시각: 판때(판),
    결정지금: 예전(판, '결정'), 트랙지금: 예전(판, '트랙'),
    결정기준: 예전(기준, '결정'), 트랙기준: 예전(기준, '트랙'), 결정기준밖: 예전(밖기준, '결정'),
  };
  const { 판문서읽기 } = require('../tools/lib/지금상태판.js');
  let 호출 = 0, 파싱 = 0;
  const 읽기 = (선택 = {}, 실행 = 판문서읽기) => 실행({
    판, 기준, 밖기준, 상태폴더, git폴더: path.join(작업, '.git'),
    git(args, options) { 호출++; assert.deepEqual(args, ['cat-file', '--batch']); return git(args, options); },
    결정들(글) { 파싱++; return 결정들(글); },
    트랙들(글) { 파싱++; return 트랙들(글); },
    ...선택,
  });
  assert.deepEqual(읽기(), 예상);
  assert.equal(호출, 1);
  assert.equal(파싱, 3, '같은 문서의 같은 blob을 판이 달라도 한 번만 푼다');
  assert.deepEqual(읽기(), 예상);
  assert.equal(호출, 1, '변하지 않는 커밋과 blob의 검증된 행이 있으면 git을 다시 띄우지 않는다');
  assert.equal(파싱, 3, '다음 훅에서 저장해 둔 행을 쓴다');

  const 파일들 = fs.readdirSync(상태폴더).filter((이름) => 이름.endsWith('.gz'));
  assert.equal(파일들.length, 3);
  const 결정캐시들 = 파일들.filter((이름) => 이름.includes('결정'));
  assert.equal(결정캐시들.length, 2);
  fs.copyFileSync(path.join(상태폴더, 결정캐시들[0]), path.join(상태폴더, 결정캐시들[1]));
  assert.deepEqual(읽기(), 예상, '다른 blob의 정상 캐시가 잘못 놓여도 그 판을 다시 푼다');
  assert.equal(파싱, 4);
  fs.writeFileSync(path.join(상태폴더, 파일들[0]), '손상');
  assert.deepEqual(읽기(), 예상);
  assert.equal(파싱, 5);
  const 사본 = path.join(작업, 'copy', 'tools');
  fs.mkdirSync(path.join(사본, 'lib'), { recursive: true });
  for (const 경로 of ['지금상태.js', 'lib/지금상태판.js', 'lib/표.js', 'lib/트랙파일.js']) {
    fs.copyFileSync(path.join(__dirname, '../tools', 경로), path.join(사본, 경로));
  }
  fs.appendFileSync(path.join(사본, 'lib', '표.js'), '\n// 파서 원천이 바뀐다.\n');
  const 새해석 = require(path.join(사본, 'lib', '지금상태판.js')).판문서읽기;
  assert.deepEqual(읽기({}, 새해석), 예상);
  assert.equal(파싱, 8, '표 파서 원천이 달라지면 같은 blob의 행도 다시 푼다');
  const 막힌폴더 = path.join(작업, 'cache-unavailable');
  fs.writeFileSync(막힌폴더, '파일이 놓인 자리');
  assert.deepEqual(읽기({ 상태폴더: 막힌폴더 }), 예상, '캐시를 만들 수 없어도 git의 행을 쓴다');
  assert.deepEqual(읽기({ 기준: 밖기준, 밖기준 }).트랙기준, [], '과거 판에 문서가 없다');
  assert.deepEqual(읽기({ 기준: 밖기준, 밖기준 }).트랙기준, [], '없다고 적어 둔 문서도 빈 행이다');
  assert.equal(읽기({ 밖기준: 기준 }).결정기준밖, undefined);
  assert.equal(읽기({ 판: 'HEAD' }).판시각, 판때('HEAD'));
  for (const 대상 of [기준, 판]) {
    git(['update-ref', 'refs/heads/moving', 대상]);
    assert.equal(읽기({ 판: 'moving' }).판시각, 판때('moving'), '가지가 가리키는 커밋의 시각을 따른다');
  }
  assert.deepEqual(읽기({ 기준: null, 밖기준: null }).결정기준, []);
  assert.throws(() => 읽기({ 판: 'HEAD', git: () => { throw new Error('git 실패'); } }), /git 실패/);
  assert.throws(() => 읽기({ 판: 'HEAD', git: () => Buffer.from('잘린 응답') }));
  git(['replace', 판, 기준]);
  assert.deepEqual(읽기().결정지금, 예전(판, '결정'), '같은 커밋 이름을 git replace로 바꾼 경우');
  assert.equal(읽기().판시각, 판때(판), '대체한 커밋의 시각도 git show와 같다');
  git(['pack-refs', '--all']);
  assert.deepEqual(읽기().결정지금, 예전(판, '결정'), 'packed replace ref도 기존 이름의 캐시를 건너뛴다');
  git(['replace', '-d', 판]);
  const 원래blob = git(['rev-parse', `${판}:docs/_ops/결정.md`]).trim();
  const 다른blob = git(['rev-parse', `${기준}:docs/_ops/결정.md`]).trim();
  git(['replace', 원래blob, 다른blob]);
  assert.deepEqual(읽기().결정지금, 예전(판, '결정'), 'blob 자체가 바뀌어도 현재 본문의 해시로 읽는다');
});
