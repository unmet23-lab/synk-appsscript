#!/usr/bin/env bash
# 시안의 사본만 시험용 가지에 올려 깃허브의 가상 휴대폰에서 돌린다. 저장소가 공개라 비용이 들지 않는다.
#   bash 올리기.sh <가지 꼬리> "<갈래 …>"      갈래: android iphone18 iphone26 iphone27. iphone18*3처럼 쓰면 같은 갈래를 세 번 돌린다
#   받기: gh run download <실행 번호> -D <폴더>. 다 보았으면 가지(claude/water-phone-check-<꼬리>)를 지운다
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(git -C "$HERE" rev-parse --show-toplevel)"; KIT="C:/Users/q1212/Documents/SYNK-appsscript/experiences/synk-calm/qa/phone"
BRANCH="claude/water-phone-check-$1"; BOX="$ROOT/.tmp/water-phone/$1"
rm -rf "$BOX"; mkdir -p "$BOX/.github/workflows" "$BOX/site" "$BOX/fingers"
cp -r "$HERE/../../시안" "$BOX/site/water"; cp "$HERE/android.mjs" "$HERE/serve.mjs" "$BOX/"; cp "$HERE/iphone.sh" "$BOX/fingers/run.sh"
cp "$KIT/android.sh" "$BOX/"; cp -r "$KIT/fingers/Fingers.xcodeproj" "$BOX/fingers/"; cp "$HERE/Water.swift" "$BOX/fingers/Fingers.swift"
node - "$HERE/workflow.yml" "$BOX/.github/workflows/water-phone-check.yml" "$2" <<'J'
const fs = require('fs'), [, , from, to, names] = process.argv, keep = new Map(names.split(/\s+/).filter(Boolean).map((n) => [n.split('*')[0], +(n.split('*')[1] || 1)])), lane = /- \{ name: (\w+)/;
const lines = (l) => { const [, n] = l.match(lane) || []; return !n ? [l] : keep.get(n) > 1 ? Array.from({ length: keep.get(n) }, (_, i) => l.replace(`name: ${n}`, `name: ${n}-${i + 1}`)) : keep.has(n) ? [l] : []; };
const [head, jobs] = fs.readFileSync(from, 'utf8').replace(/\r\n/g, '\n').split('\njobs:\n');
const left = jobs.split(/^(?=  \w+:\n)/m).map((job) => job.split('\n').flatMap(lines).join('\n').trimEnd()).filter((job) => lane.test(job));
if ((left.join('\n').match(new RegExp(lane, 'g')) || []).length !== [...keep.values()].reduce((a, b) => a + b, 0)) throw new Error(`모르는 갈래가 있다: ${names}`);
fs.writeFileSync(to, `${head}\njobs:\n${left.join('\n\n')}\n`);
J
cd "$BOX"; for f in android.sh fingers/run.sh; do tr -d '\r' < "$f" > "$f.lf"; mv "$f.lf" "$f"; done
git init -q -b "$BRANCH"; git config core.autocrlf false; git config user.name "$(git -C "$ROOT" config user.name)"; git config user.email "$(git -C "$ROOT" config user.email)"
git add -A; git commit -q -m "물 한 그릇의 첫 10초를 가상 아이폰과 안드로이드에서 열어 본다($1)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
git push -q "$(git -C "$ROOT" remote get-url origin)" "HEAD:refs/heads/$BRANCH"
echo "올림 $BRANCH $(git rev-parse --short HEAD)"
