'use strict';
// 도는명령(tools/lib/도는명령.js, src/command.rs)이 지킬 경우들. tests/도는명령.test.js와 parity.cjs가 함께 쓴다.
// [셸 글, 남아야 할 머리]
exports.배시 = [
  ['cd x && node tools/공개.js 올리기 -m "바로올리기 고침" --실행', 'cd\nnode tools/공개.js 올리기'],
  ['rg -n ffmpeg docs/현장노트 | head', 'rg\nhead'],
  ['cat tools/공개.js', 'cat'],
  ['rg "바로올리기" docs/_ops/트랙.md', 'rg'],
  ['node tools/기록찾기.js 바로올리기', ''],
  ['# ffmpeg 를 돌린다\nls', 'ls'],
  ['echo it\\\'s ffmpeg; ls', 'echo\nls'],
  ["echo $'a\\'b ffmpeg' && codex exec", 'echo\ncodex'],
  // git은 하위 명령까지만 본다. 읽기만 하는 것은 뺀다.
  ['git log -3 -- tools/공개.js', 'git log'],
  ['MSYS_NO_PATHCONV=1 git -C /d/x -c core.quotepath=false worktree add ../y', 'git worktree'],
  ['git worktree list; git stash list; git branch -a; git merge-base HEAD origin/master', ''],
  // 히어독 본문과 커밋 글은 도는 명령이 아니다.
  ['git commit -m "$(cat <<\'EOF\'\nffmpeg 고침 git push\nEOF\n)" && git push', 'cat\ngit commit\ngit push'],
  ['cat > x.py <<\'PY\'\nimport ffmpeg  # it\'s\nsubprocess.run(["git","push"])\nPY\npython -X utf8 x.py C1', 'cat\npython x.py C1'],
  ['cat <<-EOF\n\tgit push\n\tEOF\nnode a.js', 'cat\nnode a.js'],
  ['cat <<< "ffmpeg" | wc', 'cat\nwc'],
  ['n=$((1 << 20))\nffmpeg -i a b', 'ffmpeg'],
  // 감싸거나 이어 부른 명령도 본다.
  ['timeout 600 python -I -X utf8 tools/시드림그림.py C1 2>&1 | tail -5', 'python tools/시드림그림.py C1\ntail'],
  ['for f in a b; do ffmpeg -i "$f" out.mp4; done', 'for\nffmpeg\ndone'],
  ['find . -name "*.js" | xargs -0 -n 1 node tools/바로올리기.js 보기', 'find\nnode tools/바로올리기.js 보기'],
  ['bash -c "cd x && yt-dlp -j https://a"', 'bash\ncd\nyt-dlp'],
  ['foo() { ffmpeg -i a b; }; foo', 'foo\nffmpeg\nfoo'],
  ['X="$(node tools/a.js b)" node tools/c.js', 'node tools/a.js b\nnode tools/c.js'],
  ['diff <(git push) <(ls)', 'git push\nls\ndiff'],
  ['arr=(tools/공개.js b); echo ${arr[0]}', 'echo'],
  // 대본을 돌리지 않는 부름은 깃발까지만 남긴다.
  ['node --test tests/공개.test.js', 'node --test'],
  ['node --check tools/공개.js', 'node --check'],
  ['"C:/Program Files/nodejs/node.exe" tools/돌림표.js 보기', 'node tools/돌림표.js 보기'],
  ['curl -s "https://www.awwwards.com/x" -o a.html', 'curl https://www.awwwards.com/x'],
  ['ego nodejs < a.js', 'ego nodejs'],
];
exports.파워셸 = [
  ['$r = node tools/공개.js 올리기; "ffmpeg $($r.Count)"', 'node tools/공개.js 올리기'],
  ['Get-Process | Where-Object { $_.Name -match "codex" } | Select-Object Id', 'Get-Process\nWhere-Object\nSelect-Object'],
  ['& "C:\\Program Files\\nodejs\\node.exe" tools\\바로올리기.js 보기', 'node tools\\바로올리기.js 보기'],
  ["@'\ngit push\n'@ | node -", 'node -'],
  ["git commit -m @'\nffmpeg\n'@", 'git commit'],
  ['<# git push #> git add a', 'git add'],
  ['foreach ($f in $a) { ffmpeg -i $f }', 'ffmpeg\nforeach'],
  ['$env:CODEX_HOME = "x"; codex exec "바로올리기"', 'codex'],
  ['Get-Content a.txt | # 주석 ffmpeg\n  Select-String ffmpeg', 'Get-Content\nSelect-String'],
  // 이름이 아닌 것으로 시작하는 값은 부르는 것이 아니다.
  ['$n = [math]::Round((Get-Item a).Length / 1MB, 1); -join @(1, 2); .\\a.ps1; ../b.sh', 'Get-Item\n.\\a.ps1\n../b.sh'],
  ['Get-Date | % { [pscustomobject]@{ ffmpeg = $_; git = (node a.js) } }; "a".Substring(0, 3)', 'Get-Date\nnode a.js\n%'],
];
