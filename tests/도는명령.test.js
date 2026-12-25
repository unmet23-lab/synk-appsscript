'use strict';
// 셸 글에서 실제로 도는 명령만 추리는 부품(tools/lib/도는명령.js) 시험. Rust 판과의 대조는 tools/field-cards-hook/parity.cjs가 한다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 도는명령, 읽기만하나 } = require('../tools/lib/도는명령.js');
const 경우 = require('../tools/field-cards-hook/명령경우.cjs');

test('Bash와 PowerShell 글에서 실행되는 명령의 머리만 남긴다', () => {
  for (const [글, 답] of 경우.배시) assert.equal(도는명령(글), 답, 글);
  for (const [글, 답] of 경우.파워셸) assert.equal(도는명령(글, true), 답, 글);
});

test('찾고 읽기만 하는 명령들과 무엇을 바꾸거나 돌리는 명령을 가른다', () => {
  for (const 글 of ['rg -n x docs | head', 'cd a && git log -3; cat b', 'node tools/기록찾기.js x', '',
    'grep -rl a docs | while read -r f; do cat "$f"; done', 'nl -ba a.md | tac | jq .', 'pwd; basename "$f"; git blame a.md || true', 'set -e; export A=1; which node', 'git rev-list --count HEAD; git merge-tree a b',
    'rg.exe x a.log', '/usr/bin/grep x a.log', '"C:/Program Files/Git/usr/bin/tail.exe" a.log', 'egrep "a|b" a.log', 'pushd logs && cat a.log; popd', 'for f in *; do case $f in a*) cat "$f";; b*) echo b;; esac; done',
    'git config --get user.name', 'git config -l', 'git remote', 'git remote -v', 'git remote get-url origin', 'git branch --show-current', 'git branch -r --contains a', 'git tag -l "v*"', 'git stash show -p', 'git -C a worktree list']) assert.equal(읽기만하나(도는명령(글)), true, 글);
  for (const 글 of ['cat a | python -', 'git push', 'git status && node a.js', 'while read -r f; do rm "$f"; done', 'git remote update', 'git config user.name a', 'git branch -D a', 'git tag v1', 'git stash', 'git stash pop', './rm.exe a', 'case $f in a*) rm b;; esac']) assert.equal(읽기만하나(도는명령(글)), false, 글);
  for (const 글 of ['Get-Process | Where-Object { $_.CPU -gt 9 } | Sort-Object CPU | Format-Table', '[math]::Round((Get-Item a.txt).Length / 1KB, 1); $n = 3', '@{ 이름 = "a"; 수 = (ls).Count }',
    'findstr.exe x a.log', 'Get-Content a.log | Out-Host', 'Push-Location a; Get-Content b; Pop-Location']) assert.equal(읽기만하나(도는명령(글, true)), true, 글);
  for (const 글 of ['Get-Process node | Stop-Process', 'Get-Content a.js | node -', 'Set-Content a.txt b']) assert.equal(읽기만하나(도는명령(글, true)), false, 글);
});
