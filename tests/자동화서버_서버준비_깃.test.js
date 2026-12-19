'use strict';
// 서버준비 스크립트(tools/자동화서버/서버준비.sh)가 서버에서 git을 다루는 자리를 본다. 설치 앞의 커밋 확인과 디스크 정리의 git gc다. git 설정을 바꾸는 시험이라 설정 파일 이름에 자주 뽑혀 따로 뒀다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { write, 읽, 길, git, 세상, gitBash, 셸함수, 셸, 정리글, 정리판 } = require('./lib/자동화서버정리판.cjs');

// ---------- 1차 교차 검수 회귀(GA · GB · GC · CA · CB · CC) ----------

test('회귀 GC4 · CC3: push하지 않은 커밋이면 타이머를 멈추기 전에 REPO_BEHIND_LOCAL로 끝난다', { skip: !gitBash() && 'bash 없음' }, async (t) => {
  const w = await 세상(t);
  git(w.origin, 'config', 'uploadpack.allowFilter', 'true');
  const 옛 = w.head;
  for (let i = 0; i < 3; i += 1) w.커밋('src/a.js', `const a = ${i + 5};\n`, `c${i}`);
  const 새 = git(w.origin, 'rev-parse', 'master');
  const 홀로 = git(w.seed, 'commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'local');
  const 해 = (commit, ignore = '', url = pathToFileURL(w.origin).href) => 셸(w.d, `ROOT='${길(w.p.root)}'\nREPO_URL='${url}'\n${셸함수('verify_remote_commit')}\nverify_remote_commit '${commit}' '${ignore}'\necho PASSED`);
  for (const c of [새, 옛]) { const r = 해(c); assert.match(r.stdout, /PASSED/, r.stderr); }
  const 막 = 해(홀로);
  assert.equal(막.status, 1);
  assert.match(막.stderr, /REPO_BEHIND_LOCAL/);
  assert.match(해(홀로, 'ignore-remote').stdout, /PASSED/);
  assert.match(해(새, '', pathToFileURL(path.join(w.d, 'none.git')).href).stderr, /REMOTE_UNREADABLE/);
  // 확인이 실패하면 멈춤(pause)까지 가지 않는다
  const r = 셸(w.d, `${셸함수('deploy_all')}\nverify_remote_commit() { die REPO_BEHIND_LOCAL; }\npause_install() { echo PAUSED; }\ndeploy_all /tmp/synk-auto-bundle-0123456789ab.json ${'a'.repeat(64)} ${'b'.repeat(40)}`);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /REPO_BEHIND_LOCAL/);
  assert.doesNotMatch(r.stdout, /PAUSED/);
});

// ---------- 2차 교차 검수 회귀(r2) ----------

test('r2 CE3: 커밋 확인은 서버의 얕은 리포를 빌리지 않아, 얕은 사본이 있어도 조상 커밋을 찾는다', { skip: !gitBash() && 'bash 없음' }, async (t) => {
  const w = await 세상(t);
  git(w.origin, 'config', 'uploadpack.allowFilter', 'true');
  for (let i = 0; i < 3; i += 1) w.커밋('src/a.js', `const a = ${i + 5};\n`, `c${i}`);
  const url = pathToFileURL(w.origin).href;
  fs.rmSync(w.p.repo, { recursive: true, force: true, maxRetries: 5 });
  git(w.d, 'clone', '-q', '--depth', '1', url, w.p.repo);
  w.커밋('src/a.js', 'const a = 99;\n', 'c9');
  const r = 셸(w.d, `ROOT='${길(w.p.root)}'\nREPO_URL='${url}'\n${셸함수('verify_remote_commit')}\nverify_remote_commit '${w.head}'\necho PASSED`);
  assert.match(r.stdout, /PASSED/, r.stderr);
  assert.doesNotMatch(셸함수('verify_remote_commit'), /alternates/);
});

// ---------- 디스크 자동 정리(12-10) ----------

test('디스크 정리: git gc는 크거나 pack이 많고, 도는 단위 · 작업 사본 · 리포 잠금이 모두 없을 때만 돈다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  assert.match(정리글(), /\[ "\$kb" -gt 2097152 \] \|\| \[ "\$packs" -gt 30 \] \|\| return 0/);
  const w = 정리판(t), repo = path.join(w.d, 'srv/synk-auto/repo'), 잠금 = path.join(w.d, 'srv/synk-auto/state/repo.lock');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q');
  git(repo, 'config', 'gc.auto', '0');
  git(repo, 'config', 'maintenance.auto', 'false');
  for (let i = 0; i < 3; i += 1) { write(path.join(repo, 'a.txt'), `${i}\n`); git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', `c${i}`); git(repo, 'repack', '-q'); }
  const 수 = () => fs.readdirSync(path.join(repo, '.git/objects/pack')).filter((x) => x.endsWith('.pack')).length;
  const 낮춤 = (s) => s.replace('-gt 30', '-gt 1');
  assert.equal(수(), 3);
  w.돌림();
  assert.equal(수(), 3, '문턱 아래면 그대로');
  const 막음 = [['auto-units', 'synk-auto-sns-comment.service loaded activating start x\n'], ['srv/synk-auto/work/job-1', 'x'], ['srv/synk-auto/state/repo.lock', '{"pid":1}'], ['systemctl-fail', ''], ['install-locked', ''], ['etc/synk-auto/off.install', '']];
  for (const [f, v] of 막음) {
    write(path.join(w.d, f), v);
    w.돌림(낮춤);
    assert.equal(수(), 3, f);
    if (f.endsWith('repo.lock')) assert.equal(읽(잠금), '{"pid":1}', '남의 잠금은 지우지 않는다');
    fs.rmSync(path.join(w.d, f));
  }
  w.돌림(낮춤);
  assert.equal(수(), 1, w.부른());
  assert.deepEqual(w.남은('srv/synk-auto/state'), [], '잠금과 임시 파일을 치운다');
  assert.equal(git(repo, 'fsck', '--no-progress'), '');
  // 설치 끝(init_repo)의 정리: 멈춰 있고 작업 사본이 없을 때만
  assert.match(셸함수('init_repo'), /check_commit "\$commit" "\$ignore" "\$\{G\[@\]\}"\n  gc_repo_if_big "\$repo" "\$\{G\[@\]\}"\n[\s\S]*chmod -R g-w,g\+rX,o-rwx "\$repo"/);
  const 함수 = 셸함수('gc_repo_if_big');
  assert.match(함수, /-gt 2097152 \] \|\| \[ "\$packs" -gt 20 \]/);
  const 설치 = (끝 = 0) => 셸(w.d, `ETC='${길(w.d)}'\nROOT='${길(w.d)}/srv/synk-auto'\nG() { echo "git $*"; return ${끝}; }\n${함수.replace('-gt 20 ]', '-gt 0 ]')}\ngc_repo_if_big '${길(repo)}' G\necho DONE`).stdout;
  assert.doesNotMatch(설치(), /^git /m, '멈춘 설치가 아니면 돌지 않는다');
  write(path.join(w.d, 'off.install'), '');
  assert.match(설치(), /git reflog expire --expire=now --all\ngit gc --prune=now -q\nDONE/);
  assert.match(설치(1), /주의: 리포 정리가 실패했다[^\n]*\nDONE/, '정리가 실패해도 설치는 잇는다');
  write(path.join(w.d, 'srv/synk-auto/work/job-1'), 'x');
  assert.doesNotMatch(설치(), /^git /m);
});
