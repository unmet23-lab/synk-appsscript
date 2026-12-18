'use strict';
// 12-14 전사 정리(7742dfc72)로 지운 문서를 가리키는 글 링크가 다시 생기지 않게 막는다(12-19).
// 정리 직후 HTML 13곳과 제품 설명 · 검수 기록 8곳이 지운 문서로 이어졌고, 5e306486f9가 지금 정본으로 고쳤다.
// docs/_ops의 장부와 운영 기록은 그때의 경로를 그대로 보존하기로 해서 보지 않는다.
// 현장노트 · 오리진 판처럼 CI가 기록 전용으로 두는 경로(syntax-check.yml paths-ignore)도 열지 않는다 — 열면 CI 읽기 대조가 멈춘다.
// 코드 · 시험 · 작업 지침 안의 경로는 tools/정리경로점검.mjs가 따로 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { 푸시필터, 걸리나 } = require('../tools/원격ci.js');

const repo = path.resolve(__dirname, '..');
const CLEANUP = '7742dfc723ea5f45b444cd6e6c7bb3b6ccff0ae2';
const 보존 = /^docs\/_ops\//;

function 부모들(paths) {
  const dirs = new Set();
  for (const p of paths) {
    for (let d = path.posix.dirname(p); d && d !== '.'; d = path.posix.dirname(d)) dirs.add(d);
  }
  return dirs;
}

// 글 하나에서 지운 경로를 가리키는 상대 링크를 찾는다. 바깥 주소, 문단 링크, 루트 경로, 틀 자리는 보지 않는다.
function 끊긴링크(file, text, { deleted, deletedDirs, tracked, trackedDirs }) {
  const hits = [];
  text.split('\n').forEach((line, i) => {
    // 인라인 링크 [글](경로) · [글](<공백 경로>), 참조 링크 정의줄 [이름]: 경로, HTML href · src
    for (const m of line.matchAll(/\]\(<([^>\n]+)>(?:\s+"[^"]*")?\)|\]\(([^)\s<>]+)(?:\s+"[^"]*")?\)|^\s{0,3}\[[^\]\n]+\]:\s*(?:<([^>\n]+)>|([^\s<>]+))|(?:href|src)\s*=\s*["']([^"']+)["']/g)) {
      const raw = m[1] || m[2] || m[3] || m[4] || m[5];
      let target = raw;
      if (!target || /^(?:[a-z][a-z0-9+.-]*:|#|\/\/|\$\{|\{|\/)/i.test(target)) continue;
      target = target.replace(/[#?].*$/, '');
      if (!target) continue;
      let decoded;
      try { decoded = decodeURIComponent(target); } catch { decoded = target; }
      const rel = path.posix.normalize(path.posix.join(path.posix.dirname(file), decoded)).replace(/\/$/, '');
      if (rel.startsWith('..') || tracked.has(rel) || trackedDirs.has(rel)) continue;
      if (!deleted.has(rel) && !deletedDirs.has(rel)) continue;
      hits.push(`${file}:${i + 1} → ${raw}`);
    }
  });
  return hits;
}

function git(args) {
  return spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true });
}

test('지운 문서를 가리키는 링크만 잡고 살아 있는 문서 · 바깥 주소 · 문단 링크는 넘긴다', () => {
  const deleted = new Set(['docs/옛/소개.md', 'docs/옛/그림/표지.png', 'docs/옛/소개 자료.md', 'docs/남음/소개.md']);
  const tracked = new Set(['docs/새/소개.md', 'docs/새/안내.html', 'docs/남음/소개.md 초안.md']);
  const ctx = { deleted, deletedDirs: 부모들(deleted), tracked, trackedDirs: 부모들(tracked) };
  const text = [
    '[옛 소개](../옛/소개.md#처음)',
    '[새 소개](소개.md)',
    '<a href="../옛/%EC%86%8C%EA%B0%9C.md">옛</a>',
    '<img src="../옛/그림/표지.png">',
    '[바깥](https://synk.im/옛/소개.md)',
    '[문단](#옛)',
    '[옛 폴더](../옛/)',
    '[옛 소개][old]',
    '[old]: ../옛/소개.md "옛 글"',
    '[옛 그림](<../옛/그림/표지.png>)',
    '[새 정의]: 소개.md',
    '[old2]: <../옛/소개 자료.md>',
    '[live]: <../남음/소개.md 초안.md>',
  ].join('\n');
  assert.deepEqual(끊긴링크('docs/새/안내.md', text, ctx), [
    'docs/새/안내.md:1 → ../옛/소개.md#처음',
    'docs/새/안내.md:3 → ../옛/%EC%86%8C%EA%B0%9C.md',
    'docs/새/안내.md:4 → ../옛/그림/표지.png',
    'docs/새/안내.md:7 → ../옛/',
    'docs/새/안내.md:9 → ../옛/소개.md',
    'docs/새/안내.md:10 → ../옛/그림/표지.png',
    'docs/새/안내.md:12 → ../옛/소개 자료.md',
  ]);
});

test('운영 기록 밖의 글과 HTML은 12-14 정리로 지운 문서를 가리키지 않는다', (t) => {
  const repoCheck = git(['rev-parse', '--is-inside-work-tree']);
  assert.equal(repoCheck.status, 0, `git을 부르지 못했다: ${repoCheck.error?.message || repoCheck.stderr}`);
  // 얕은 사본은 정리 커밋이나 그 부모가 없을 수 있다 — 둘 다 있을 때만 본다
  for (const rev of [CLEANUP, `${CLEANUP}~1`]) {
    if (git(['cat-file', '-e', `${rev}^{commit}`]).status !== 0) return t.skip('정리 커밋이나 그 부모가 없는 얕은 사본이라 건너뛴다');
  }
  const diff = git(['diff', '--name-only', '--diff-filter=D', '-z', `${CLEANUP}~1`, CLEANUP]);
  assert.equal(diff.status, 0, diff.stderr);
  const deleted = new Set(diff.stdout.split('\0').filter(Boolean));
  assert.ok(deleted.size > 1000, `지운 목록이 너무 적다: ${deleted.size}`);
  const listed = git(['ls-files', '-z']);
  assert.equal(listed.status, 0, listed.stderr);
  const files = listed.stdout.split('\0').filter(Boolean);
  const tracked = new Set(files);
  const ctx = { deleted, deletedDirs: 부모들(deleted), tracked, trackedDirs: 부모들(tracked) };
  const 무거운 = 푸시필터(fs.readFileSync(path.join(repo, '.github/workflows/syntax-check.yml'), 'utf8'));
  assert.equal(무거운.종류 === '모름', false, 'syntax-check.yml의 push 경로 필터를 읽지 못했다');
  const 기록경로 = (file) => 걸리나(무거운, [file]) === false;
  const hits = [];
  let read = 0;
  for (const file of files) {
    if (!/\.(?:md|html?)$/i.test(file) || 보존.test(file) || 기록경로(file)) continue;
    let text;
    // 부분 체크아웃이 내려받지 않은 파일만 넘긴다. 다른 읽기 오류는 시험을 깨뜨린다
    try { text = fs.readFileSync(path.join(repo, file), 'utf8'); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    read += 1;
    hits.push(...끊긴링크(file, text, ctx));
  }
  assert.ok(read > 1000, `읽은 글이 너무 적다: ${read}`);
  assert.deepEqual(hits, [], '지운 문서 대신 지금 정본으로 잇거나 링크를 걷는다');
});
