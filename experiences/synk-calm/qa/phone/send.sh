#!/usr/bin/env bash
# 앱의 사본과 대본만 시험용 가지에 올려 깃허브의 가상 휴대폰에서 돌린다. 쓰는 법은 README.md
#   bash send.sh <가지 꼬리> "<갈래 이름 …>"
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(git -C "$HERE" rev-parse --show-toplevel)"; APP="$HERE/../.."; BRANCH="claude/calm-phone-check-$1"; BOX="$ROOT/.tmp/calm-phone/$1"
[ ! -e "$BOX" ] || { echo "이미 있는 꼬리다: $BOX"; exit 1; }
mkdir -p "$BOX/.github/workflows" "$BOX/site/calm"
cp -r "$HERE"/{phone.mjs,serve.mjs,look.js,android.sh,fingers} "$HERE/../layout.cjs" "$BOX/"
for f in index.html calm.mjs main.mjs manifest.webmanifest assets core home room rooms sheets sound styles ui; do cp -r "$APP/$f" "$BOX/site/calm/"; done
node - "$HERE/workflow.yml" "$BOX/.github/workflows/calm-phone-check.yml" "$2" <<'J'
// 고른 갈래만 남긴다. 갈래가 하나도 안 남은 일은 통째로 뺀다
const fs = require('fs'), [, , from, to, names] = process.argv, keep = names.split(/\s+/).filter(Boolean);
const [head, jobs] = fs.readFileSync(from, 'utf8').replace(/\r\n/g, '\n').split('\njobs:\n'), lane = /- \{ name: (\w+)/;
const left = jobs.split(/^(?=  \w+:\n)/m).map((job) => job.split('\n').filter((l) => !lane.test(l) || keep.includes(l.match(lane)[1])).join('\n').trimEnd()).filter((job) => lane.test(job));
if ((left.join('\n').match(new RegExp(lane, 'g')) || []).length !== keep.length) throw new Error(`모르는 갈래가 있다: ${keep.join(' ')}`);
fs.writeFileSync(to, `${head}\njobs:\n${left.join('\n\n')}\n`);
J
cd "$BOX"; find . -type f \( -name '*.sh' -o -name '*.swift' -o -name '*.pbxproj' -o -name '*.xcscheme' \) -exec sed -i 's/\r$//' {} +
git init -q -b "$BRANCH"; git config core.autocrlf false; git config user.name "$(git -C "$ROOT" config user.name)"; git config user.email "$(git -C "$ROOT" config user.email)"
git add -A; git commit -q -m "SYNK Calm을 아이폰과 안드로이드 화면에서 눌러 본다($1)"
git push -q "$(git -C "$ROOT" remote get-url origin)" "HEAD:refs/heads/$BRANCH"
echo "올림 $BRANCH $(git rev-parse --short HEAD)"
