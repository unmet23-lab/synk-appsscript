/* 희소읽기_올리기 시험의 공용 판 — 임시 bare 원격 · 공용 작업본 · 워크트리로 실제 올리기를 돌린다(12-10 한 파일을 나누며 옮김).
 * 실제 저장소 · 원격 · 전역 git 설정은 건드리지 않는다. 지어낸 워크플로와 시험 글은 tests/lib/희소읽기판.js에 있다.
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const 관련 = require('../../tools/관련시험.js');
const 일꾼 = require('../../tools/일꾼시험.js');
const 바로올리기 = require('../../tools/바로올리기.js');

const { ROOT, 체크아웃, 문법덧, 직접시험 } = require('./희소읽기판.js');

const 저장정책 = fs.readFileSync(path.join(ROOT, 'tools', 'git-storage-policy.json'), 'utf8');
const 임시전역설정 = path.join(os.tmpdir(), 'synk-baro-test-no-global-config');
const 처음GIT전역 = process.env.GIT_CONFIG_GLOBAL;

/** 올리기판을 쓴 하위 시험이 끝난 뒤 — 임시 git 환경이 남아 있지 않다(12-07 GA3: t.after가 쌓여 거꾸로 되돌려지면 임시 경로가 남았다). */
const 환경되돌림확인 = () => {
  assert.notEqual(process.env.GIT_CONFIG_GLOBAL, 임시전역설정, '임시 GIT_CONFIG_GLOBAL이 남지 않는다');
  assert.equal(process.env.GIT_CONFIG_GLOBAL, 처음GIT전역, 'GIT_CONFIG_GLOBAL이 원래 값으로 돌아온다');
};

/** 올리기 판 — 실제 git 환경(전역 설정 · 훅)을 끊고 끝나면 되돌린다. 한 시험에서 여러 판을 쓰면 판마다 하위 시험(t.test)으로 감싸
 *  그 하위 시험이 끝날 때 바로 되돌린다(12-07 GA3). */
function 올리기판(t, 파일) {
  const 옛env = { ...process.env };
  for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
  Object.assign(process.env, {
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: 임시전역설정,
    GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  });
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-희소올리기-'));
  t.after(() => {
    for (const k of Object.keys(process.env)) if (!(k in 옛env)) delete process.env[k];
    Object.assign(process.env, 옛env);
    fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 });
  });
  const git = (cwd, ...a) => execFileSync('git', ['-c', 'core.quotepath=false', ...a], { cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const 쓰기 = (곳, p, v) => { fs.mkdirSync(path.dirname(path.join(곳, p)), { recursive: true }); fs.writeFileSync(path.join(곳, p), v); };
  const 원격 = path.join(뿌리, 'origin.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'master', 원격], { stdio: 'pipe' });
  const 공용 = path.join(뿌리, '공용');
  fs.mkdirSync(공용);
  git(공용, 'init', '-q', '-b', 'master');
  git(공용, 'config', 'core.autocrlf', 'false');
  git(공용, 'config', 'extensions.worktreeConfig', 'true');
  for (const [p, v] of Object.entries({ 'tools/git-storage-policy.json': 저장정책, 'tools/값.json': '{"값":1}\n', 'a.txt': '1\n', ...파일 })) 쓰기(공용, p, v);
  git(공용, 'add', '-A');
  git(공용, 'commit', '-q', '-m', '바탕');
  git(공용, 'remote', 'add', 'origin', 원격);
  git(공용, 'push', '-q', 'origin', 'master');
  git(공용, 'fetch', '-q', 'origin');
  const 워 = path.join(뿌리, 'wt');
  git(공용, 'worktree', 'add', '-q', '-b', 'claude/wt', 워, 'master');
  const 원격git = (...a) => execFileSync('git', ['--git-dir', 원격, ...a], { encoding: 'utf8', stdio: 'pipe' }).trim();
  return {
    워, 공용, 쓰기, git,
    원격머리: () => 원격git('rev-parse', 'master'),
    남push: (파일들) => {
      const 다른 = path.join(뿌리, `다른-${Math.random().toString(36).slice(2, 8)}`);
      execFileSync('git', ['clone', '-q', '-c', 'core.autocrlf=false', 원격, 다른], { stdio: 'pipe' });
      // 값이 null이면 그 파일을 지운다(이름 바꾸기 = 지움 + 더함)
      for (const [p, v] of Object.entries(파일들)) { if (v === null) fs.rmSync(path.join(다른, p)); else 쓰기(다른, p, v); }
      git(다른, 'add', '-A');
      git(다른, 'commit', '-q', '-m', '남의 push');
      git(다른, 'push', '-q', 'origin', 'master');
      return git(다른, 'rev-parse', 'HEAD').trim();
    },
  };
}

/** 격리 사본을 실제로 쓰되 연 사본을 적어 둔다(끝나면 치워졌는지 본다). */
function 격리지켜보기(t) {
  const 원래 = 일꾼.격리사본만들기;
  const 연 = [];
  일꾼.격리사본만들기 = (root) => { const x = 원래(root); 연.push(x.사본); return x; };
  t.after(() => { 일꾼.격리사본만들기 = 원래; });
  return 연;
}
const 올리기3 = (판, 곳, 덧 = {}) => 바로올리기.올리기({ 저장소: 곳, 경로들: ['tools/남.js'], 메시지: '남 2', 실행: true,
  관련시험돌리기: (o) => 관련.돌리기({ ...o, 자리: false }), ...덧 });
const 흐름5 = (직접 = true) => 체크아웃(['/*'], { 덧: `${직접 ? `      - run: node --test ${직접시험}\n` : ''}${문법덧}` });
const 남쓰는시험 = "require('../tools/남.js');\nrequire('node:test')('남', () => {});\n";

module.exports = { 저장정책, 임시전역설정, 처음GIT전역, 환경되돌림확인, 올리기판, 격리지켜보기, 올리기3, 흐름5, 남쓰는시험 };
