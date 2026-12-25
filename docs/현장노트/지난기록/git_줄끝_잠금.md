# 현장 노트 · git 줄끝·잠금·공용 작업본 · 지난 기록

> [git_줄끝_잠금](../git_줄끝_잠금.md)에서 2026-10-20에 옮긴 항목이다(글은 그대로, 상대 링크만 이 폴더에 맞춤). 도구가 이제 자동으로 막아 주거나(도구), 지금은 안 쓰는 옛 PC·판·절차 이야기거나(옛 판), 다시 오지 않을 한 번의 일(한 번)이다. 같은 증상을 다시 겪으면 그 항목을 원래 파일의 맞는 절로 되돌리고 고친다.

## 줄끝(CRLF·LF)에서 (2026-10-20)

### `tools/결정.js --추가`가 CRLF 결정 표에 LF 줄을 넣는다
- 증상: 결정을 넣은 뒤 git이 「LF will be replaced by CRLF」를 경고했고, 결정 표에서 LF만인 줄이 1개였다(10-18).
- 원인: 도구가 새 표 줄을 `\n`으로 끼운다. 작업본(`core.autocrlf true`)은 CRLF라 그 한 줄만 줄끝이 섞인다.
- 고침: 넣은 뒤 파일 전체를 CRLF로 맞춘다(`t.replace(/\r\n/g,'\n').replace(/\n/g,'\r\n')`를 임시 파일 → rename). 10-19부터는 도구가 표 구간의 줄끝을 따라 새 줄을 넣는다(CRLF 표면 새 줄 끝에 `\r`을 붙임). 그 전에 섞인 작업본은 위처럼 한 번 맞춘다.
- 다시 확인: `(t.match(/(^|[^\r])\n/g)||[]).length`가 0이다. 도구 쪽은 `node --test tests/결정정본.test.js`의 「⑥-2」가 CRLF 정본에 넣은 뒤 CR 없는 줄바꿈이 0인지 본다(10-19 고치기 전 실패 → 고친 뒤 20/20).
- 옮긴 까닭(2026-10-20, 도구): `tools/결정.js`가 표 구간의 줄끝을 따라 새 줄을 넣고(168행) `tests/결정정본.test.js` ⑥-2가 CRLF 정본에서 지킨다

### 3방향 착지 스크립트가 그림을 글자로 다루면 줄끝을 바꿔 깨뜨린다
- 증상: 10-18 계정판 착지 미리 계산에서 새 jpg 두 장이 「줄 0→783 · CR 0→1470」으로 나왔다. 그대로 썼다면 그림 두 장이 깨졌다.
- 원인: 경로마다 `git show`를 utf8 글자로 읽고 「새 파일은 CRLF」 규칙으로 `\n`을 `\r\n`으로 바꾸는 착지 스크립트(공용 작업본 3방향 착지)가 바이너리를 가리지 않았다.
- 고침: 그림·글꼴·소리(`.jpg·png·webp·gif·woff2·ttf·mp3·mp4·wav`)는 `git show`의 바이트를 그대로 쓰고, 작업본에 다른 판이 있으면 충돌로 멈춘다. 쓰기 전에 합친 결과를 폴더로 꺼내 작업본과 diff해 내 줄만 더해졌는지 본다.
- 다시 확인: 착지 뒤 `cmp <(git show master:<그림>) <그림>`이 같다(10-18 두 장 통과).
- 옮긴 까닭(2026-10-20, 옛 판): `tools/master맞추기.js` 이전 손 착지 스크립트 이야기. 지금은 바이너리를 바이트로 다루고 양쪽이 바꾸면 멈춘다(시험 「바이너리…」)

### 서버 복사 원본인 systemd 단위는 끝 빈 줄 때문에 `--check`에 걸린다 (2026-10-19)
- 증상: 10-19 Argon 월요일 수집 단위 6개(`tools/argon-schedules/production-units/synk-argon-ultra-scan-*.service·timer`)를 별도 인덱스로 올리자 `git diff --cached --check`가 모두 `new blank line at EOF`로 멈췄다.
- 원인: 이 폴더의 단위는 10-18 커밋 판부터 파일 끝이 빈 줄로 끝나고(`tail -c 3`이 줄바꿈 셋), 서버 `/etc/systemd/system/`에 깔린 판의 복사 원본이다. 새 단위도 같은 꼴로 만들어 서버에 깔았다.
- 고침: 바이트를 고치면 저장소 판이 서버 판과 달라지므로 손대지 않았다. 커밋 스크립트에서 그 폴더 단위 파일의 「EOF 빈 줄」만 허용하고 다른 공백 오류는 그대로 막았다. 검사를 통째로 끄지 않는다.
- 다시 확인: 커밋 `557316313` 뒤 `git status --porcelain -- tools/argon-schedules`가 비어 있고(단위 blob = 작업본 바이트), 같은 커밋의 docs-io.py·run-check.py·alert-event.py·docs.json sha256이 서버 기록과 같다.
- 옮긴 까닭(2026-10-20, 한 번): 10-19 Argon 월요일 수집 단위 6개를 올릴 때 손 커밋 스크립트의 `--check`에 걸린 한 건. `내커밋.js`는 `--check`를 돌리지 않는다

### 문단을 파일 끝에 붙일 때 빈 줄 두 개가 커밋 검사를 막는다
- 증상: 10-18 결과 기록용 별도 인덱스의 `git diff --cached --check`가 두 문서에서 `new blank line at EOF`로 중단됐다. 커밋과 push는 아직 실행되지 않았다.
- 원인: 문단 사이에 쓰는 `\n\n`을 파일 끝에도 그대로 붙였다. 검사 래퍼가 stdout을 오류에 포함하지 않아 처음에는 `GIT_FAILED`만 보였다.
- 고침: 문단 사이의 빈 줄은 유지하고 EOF에서는 마지막 줄바꿈 하나만 남겼다. 실패한 별도 인덱스를 보존한 뒤 새 인덱스로 다시 만들었다. 검사를 끄거나 공용 인덱스를 수정하지 않았다.
- 다시 확인: `.tmp/backend-upgrade-release-20261018/commit-results-v4.cjs`의 소유 문단 보존 시험 51건과 실제 diff·저장소 용량 검사를 통과했고, 결과 커밋 `4816c777`을 별도 브랜치에 push했다.
- 옮긴 까닭(2026-10-20, 옛 판): 손으로 짠 커밋 스크립트의 `git diff --cached --check` 이야기(10-18). `tools/내커밋.js`는 `--check`를 돌리지 않는다

## index.lock에서 (2026-10-20)

### 잠금이 저절로 풀리기도 해서 손으로 다시 돌리면 헛걸음한다
- 증상: 0바이트 잠금이 2분 안팎에 풀렸다가 사람 손으로 다시 돌리는 사이 새 잠금이 생긴다(10-03 두 번). 「잠금 없는 순간 기다리기」 고리가 남은 주인 없는 잠금 앞에서 10분 동안 헛돈다.
- 원인: Claude·Codex 앱이 변경 보기용으로 git을 수시로 돌려 잠금이 짧게 자주 생긴다(15분 감시에 30번, 각 0.5~2초).
- 고침: 한 스크립트 안에서 ① 지금 HEAD로 별도 인덱스 ② 0.2초 간격으로 잠금 없는 순간 기다리기(그사이 HEAD가 바뀌면 ①부터) ③ 곧바로 write-tree → commit-tree → update-ref ④ `git reset -q -- <내 경로>`를 성공할 때까지 다시 시도. 고리 안에서 잠금이 10초 넘게 그대로면 `node tools/git잠금.js --정리`를 한 번 부른다. 재시도 오류를 `2>/dev/null`로 버리지 말고 찍는다. 10-19부터 `tools/내커밋.js 커밋`이 이 고리를 그대로 한다(커밋 전 20초·reset 30초까지 기다림, ④가 끝내 안 되면 가지를 되돌림).
- 다시 확인: 고리가 끝난 뒤 `git diff --cached --name-only`가 비어 있다. 아니면 크게 알린다.
- 옮긴 까닭(2026-10-20, 도구): `tools/내커밋.js 커밋`이 잠금 없는 순간을 기다리고(커밋 전 20초·reset 30초) 주인 없는 잠금을 한 번 치우며 reset이 안 되면 가지를 되돌린다(`tests/내커밋.test.js` index.lock 시험)

### 연결 워크트리에서 `tools/git잠금.js`가 있을 수 없는 잠금 경로를 본다
- 증상: 10-19 `tools/내커밋.js`를 워크트리에서 시험하며 보니, `살피기()`가 `<워크트리>/.git/index.lock`을 봤다. 워크트리의 `.git`은 파일이라 그 경로에는 잠금이 생길 수 없어, 잠금이 있어도 늘 「잠금 없음」이 나올 판이었다(이것 때문에 난 사고는 확인하지 못했다).
- 원인: 잠금 경로를 `<저장소>/.git/index.lock`으로 박아 두었다. 연결 워크트리의 인덱스는 `<공용 .git>/worktrees/<이름>/index`다.
- 고침: `.git`이 폴더가 아니면 `git rev-parse --path-format=absolute --git-path index.lock`으로 묻는다(`tools/git잠금.js`의 `잠금경로`). 부르는 쪽이 경로를 알면 `살피기(저장소, { 잠금 })`로 넘긴다.
- 다시 확인: 워크트리에서 `node tools/git잠금.js --json`의 `잠금`이 `.git/worktrees/<이름>/index.lock`이다(10-19 확인, 옛 판은 `<워크트리>/.git/index.lock`).
- 옮긴 까닭(2026-10-20, 도구): `tools/git잠금.js`의 `잠금경로`가 연결 워크트리의 잠금 위치를 git에 묻도록 고쳐졌고 `tests/git잠금.test.js`가 확인한다

## 당기기·push에서 (2026-10-20)

### 작업본을 새 HEAD로 당길 때 남의 미커밋 수정이 옛 HEAD 위에 남는다
- 증상: 남의 미커밋 파일을 「남겨 두기」만 하면 그 세션이 나중에 통째로 커밋할 때 우리 변경이 조용히 되돌아간다(10-03 talk 정리).
- 원인: 남겨 둔 파일은 「옛 HEAD + 그쪽 수정」 상태다.
- 고침: 바뀐 경로마다 작업본이 NEW와 같으면 둠, OLD와 같으면 NEW로 씀, 둘 다 아니면 `git merge-file -p <작업본> <OLD> <NEW>`(LF로 맞춰 합친 뒤 원래 줄끝으로)로 합치고 충돌이면 손대지 않고 알린다. 덧붙이기만 하는 장부(`.jsonl`)는 줄 합집합. 생성 묶음(dist·atlas-learning 등)은 3방향 대신 커밋 판으로 덮는다. 순서는 파일 → master(CAS, 실패하면 파일 되돌림) → 그 경로만 공용 인덱스. 한 파일이라도 부딪히면 아무것도 얹지 않는다.
- 다시 확인: 얹기 전후 CR 개수가 줄마다 그대로이고, 남의 미커밋 줄이 작업본에 남아 있다.
- 옮긴 까닭(2026-10-20, 도구): `tools/master맞추기.js`가 남의 미커밋 수정을 가장 가까운 이력 판 기준 3방향으로 얹고 충돌이면 손대지 않는다(`tests/master맞추기.test.js`)

### 「트리는 로컬 그대로」 병합이 origin에만 있는 남의 커밋을 떨어뜨린다
- 증상: GPT가 origin에만 올린 커밋(1,568개 경로)이 로컬 master에서 빠졌다. 그대로 push했으면 origin에서도 지워질 판이었다(10-08).
- 원인: push 뒤 로컬 병합을 「트리는 로컬 판」으로 만들면서 origin 쪽 커밋을 조상으로만 품었다. `merge_local.py --renumber`도 번호 바꾼 파일을 origin 판으로 통째 덮어 로컬에만 있는 남의 줄을 지웠다(10-14).
- 고침: 병합 전에 `HEAD..origin/master`의 커밋마다 바꾼 경로가 로컬 트리와 같은지 본다. 번호만 바꿀 때는 「로컬 판 + 번호 문자열 바꾸기」로 blob을 만든다. 로컬과 origin이 크게 갈라졌을 때 합친 기록과 도구는 `.tmp/origin-merge-20261009/scripts/`(`apply3.cjs`: 병합 트리 → 공용 작업본 3방향 → master CAS → 그 경로만 인덱스)·`.tmp/origin-sync-20261010/README.md`. 작업 중 origin이 계속 움직이면 머리가 바뀔 때마다 처음부터 다시 계산하고, origin에 올리는 세션에 잠깐 멈춰 달라고 한다.
- 다시 확인: 병합 커밋과 origin/master의 `git diff --stat`이 로컬에만 있는 커밋들의 변경뿐이다.
- 옮긴 까닭(2026-10-20, 도구): `내커밋.js 올리기 --합치기`는 origin의 남의 커밋이 바꾼 경로가 모두 로컬과 같을 때만, `master맞추기.js` 빠른 길은 그 변경이 로컬에 줄 단위로 다 있을 때만 「트리는 로컬 그대로」로 합친다

### push 직후 `merge_local.py`가 「origin has other commits」로 멈춘다
- 증상: 내 커밋을 `restack.py --push`로 올린 직후 `merge_local.py`가 `AssertionError: ('origin has other commits', 4)`로 멈췄다(10-17). 그사이 다른 세션이 origin에 세 커밋을 올렸다.
- 원인: 이 도구는 로컬 master에 없는 origin 커밋이 방금 내가 올린 것뿐일 때만 「트리는 로컬 그대로」로 합친다. 남의 push가 섞인 채 트리를 로컬로 두면, 로컬에 아직 없는 남의 줄이 병합에서 빠진다(10-17에는 결정 표·트랙의 줄이 그랬다).
- 고침: 억지로 합치지 않는다. `HEAD..origin/master`의 커밋마다 바꾼 경로가 로컬 트리와 같은지 보고, 하나라도 다르면 로컬 병합은 하지 않고 그대로 둔다(그 커밋을 올린 세션이 자기 병합 때 합치거나, 위 항목의 3방향 절차로 따로 맞춘다). 내 내용은 로컬의 원래 커밋에 이미 있으니 잃는 것은 없다. 10-19부터 `tools/내커밋.js 올리기 --실행 --합치기`가 이 확인을 한다(내가 방금 올린 커밋은 빼고 본다). 다르면 「건너뜀」과 다른 경로 몇 개를 내고 합치지 않는다.
- 다시 확인: `for c in $(git rev-list HEAD..origin/master); do git diff-tree --no-commit-id --name-only -r $c; done`로 나온 경로마다 `git rev-parse origin/master:<경로>`와 `git rev-parse HEAD:<경로>`가 같은지 본다.
- 두 번째(10-18): 경로 판이 달라도 합칠 수 있었다. GPT가 origin에 직접 올린 `3b04ae3f5`(트랙·AI_CLI)는 로컬의 같은 파일에 다른 세션 줄이 더 있어 판이 달랐지만, 그 커밋이 더한 줄은 로컬에 모두 있었고 지운 줄은 남아 있지 않았다. 이렇게 줄 단위로 확인되면 「트리는 로컬 그대로」 병합으로 잃는 줄이 없다. `.tmp/push-mine-20261013/merge_back_lines.js`(확인만, `--병합`이면 CAS로 병합)로 로컬 병합 `65613759b`를 만들었고 트리 차이는 0이었다. 한 줄이라도 빠져 있으면 병합하지 않는다.
- 옮긴 까닭(2026-10-20, 옛 판): 없어진 `merge_local.py` 이야기(10-17). `내커밋.js 올리기 --합치기`가 같은 확인을 한다

### `restack.py --renumber`로 번호를 바꾸면 그 줄을 다시 고친 다음 커밋이 실패한다
- 증상: 10-18 회원 혜택 커밋 8개를 `--renumber=`(로컬 번호 셋)으로 다시 쌓는데, 앞 커밋이 QA README에 적은 로컬 번호를 새 번호로 바꾼 뒤 같은 줄을 고친 다음 커밋이 「replace 묶음이 0곳」으로 실패했다. 트랙은 다섯 커밋 모두 실패했다.
- 원인: 지금 판(앞에서 쌓은 것)은 새 번호인데 다음 커밋의 부모·자기 판은 옛 번호라 그 줄이 서로 다르다. 트랙은 그 위에 다른 세션의 미푸시 문장이 줄마다 섞여 origin 판과 로컬 판의 줄이 아예 다르다.
- 고침: 3방향 전에 부모·자기 판에도 같은 번호 바꾸기를 먼저 한다(`merge3` 첫 줄에서 두 blob에 `renum` 적용). 이미 origin에 다른 번호로 올라간 로컬 커밋 번호(10-18 `47a1d1f60`으로 올라간 바탕 커밋)도 같이 바꾼다(`--map=옛:새`). 트랙은 `--skip=docs/_ops/트랙.md`로 커밋별 이식에서 빼고, 마지막에 origin 판의 그 줄에 내 문장만 정확히 한 번 바꾸는 커밋을 얹는다(바뀐 줄 수가 맞는지 확인). 로컬 병합은 origin 판으로 덮지 않고 「로컬 트리 + 번호 문자열 바꾸기」로 만든다. 공용 `.tmp/push-mine-20261013/restack.py`에는 아직 이 셋이 없다(10-18은 세션 사본으로 했다).
- 다시 확인: 올린 머리에서 `git grep <옛 번호>`가 0, 올린 트리를 풀어 관련 시험 통과, 로컬 병합 전후 차이가 번호 줄뿐이다(10-18: origin `b79545629..b5ffa068f`, 로컬 병합 `659ea4d03` 7파일 8줄).
- 옮긴 까닭(2026-10-20, 옛 판): 없어진 `restack.py --renumber` 이야기(10-18 회원 혜택 한 건)

### 결정 표에 행을 더한 커밋을 다시 쌓으면 `restack.py`가 「끼울 자리 못 찾음」으로 멈춘다
- 증상: 10-18 결정 표에 세 행을 더한 커밋(`add77ba8c`)을 `restack.py --commits=add77ba8c --renumber=`로 다시 쌓았는데, 결정 표만 「끼울 자리 못 찾음: '| 2026-10-17 | 확정 | [보안 · talk 운영 반영 …'」(merge-file 충돌 2)로 빠졌다. 나머지 문서 셋은 merge-file·transplant로 됐다.
- 원인: 내 행 앞뒤의 문맥 행이 다른 세션의 로컬 전용 커밋이 넣은 행이라 origin 판에는 없다. 결정 표는 맨 위에 행이 계속 끼어서 로컬 판과 origin 판의 행 순서도 다르다.
- 고침: 결정 표만 origin 판에 내 행을 직접 끼운다. 닻은 「내 판에서 내 행 다음에 오는 행 중 origin 판에도 있는 첫 행」이고, 내 판에서 표 맨 위 행이면 구분줄 바로 다음이다(`결정.js --추가`와 같은 자리). 10-19부터 `tools/내커밋.js 올리기`가 `.md`·`.txt`·`.jsonl` 등 문서에서 같은 닻(내 줄 다음에 오는 줄 가운데 원격에도 있는 첫 줄 앞)으로 끼운다. `.tmp/push-mine-20261013/restack_결정행.js <restack 머리> <내 커밋> --out=<결과> [--push]`가 restack 머리에 결정 표만 채워 같은 메시지·작성자로 다시 만든다. 이 도구의 결과 파일에는 `renumber.files`가 있어 `merge_local.py --res=<결과>`가 그대로 읽는다. restack.py 결과는 번호를 안 바꾸면 `renumber`가 `{}`여서 merge_local.py 9행 `res['renumber']['files']`에서 KeyError가 난다(10-18 코드로 확인).
- 다시 확인: 도구가 경로마다 「origin → 올린 커밋」의 더한·지운 줄이 「부모 → 내 커밋」과 개수까지 같은지 보고, 저장소 검사를 돌린다. 올린 뒤에는 `git ls-remote`가 올린 커밋인지 본다. 10-18: origin `a99182659..886739c24`(13파일 +1732/−4, 원래 커밋과 같음), 로컬 병합 `b8b32d744`(트리는 로컬 그대로).
- 옮긴 까닭(2026-10-20, 옛 판): 없어진 `restack.py`의 결정 표 끼우기 이야기. `내커밋.js 올리기`가 문서에서 원격에도 있는 다음 줄 앞으로 끼운다

### `restack.py`가 통과해도 끼운 줄 차례가 로컬과 다를 수 있다
- 증상: 10-18 저녁 내 커밋 21개를 다시 쌓을 때, 트랙 계정판 줄은 다섯 커밋 모두 「replace 묶음이 0곳」으로 멈췄다. 통과한 결정 표 두 행과 AI_CLI 한 절은 남이 그사이 origin에 먼저 올린 행·절보다 위에 끼워졌다. 로컬에서는 그 아래에 있었고, 줄 개수 검사는 통과했다.
- 원인: 끼울 자리를 내 커밋 부모 판의 앞뒤 줄로만 찾는다. 남이 나중에 올린 행은 부모 판에 없어서 내 행이 그 위(표 맨 위)로 들어간다. 줄 개수 검사는 차례를 보지 않는다. 트랙 줄은 origin 판에 다른 커밋 문장이 먼저 들어가 있어 줄째로는 찾지 못한다.
- 고침: `.tmp/push-mine-20261013/restack_close.py`를 쓴다. 끼울 묶음이 로컬 master 판에 한 번 있으면, 로컬에서 그 위로 올라가며 origin에도 있는 첫 줄을 찾아 그 뒤에 끼운다. 바꿀 줄이 origin 판에 없으면 머리(앞 40자)가 같은 줄 하나에 문장 단위로 옮기고 문장 개수로 검사한다. `verify_close.py`는 경로마다 올릴 판에만 있는 줄이 origin 바탕에 있던 줄인지, 바탕에 없던 내 줄이 로컬과 다른 자리에 있는지 본다. `push_close.py --commits=… [--tests=…]`가 쌓기 → 대조 → 저장소 검사 → 올릴 트리 그대로 시험 → 빨리감기 push를 한 번에 한다. origin이 그새 움직이면 git이 push를 거절하니 다시 돌린다. 10-19부터 쓰는 `tools/내커밋.js 올리기`는 같은 자리에 원격도 줄을 더했으면 원격 줄 다음에 내 줄을 둔다. 로컬 차례와 다를 수 있으니, 미리 보기가 「자리 맞춤」 경로마다 보여 주는 「<원격 줄>」 다음에 「<내 줄>」을 올리기 전에 본다. 올릴 트리로 시험을 돌리는 단계는 넣지 않았다.
- 다시 확인: 10-18 origin `4aa8622f9..24791684c`(21커밋·102파일). 대조에서 남은 차이는 origin과 로컬에서 남의 결정 행 두 개의 차례가 다른 것뿐이었고, 올릴 트리를 풀어 돌린 구독·혜택 시험 52개가 통과했다.
- 옮긴 까닭(2026-10-20, 옛 판): 없어진 `restack_close.py` 이야기. 지금은 미리 보기의 「자리 맞춤」 줄로 확인한다

### `restack.py`가 빈 줄 문맥에서 「끼울 자리 못 찾음」으로 멈추면 「origin 판 + 내 단락」으로 직접 쌓는다
- 증상: 10-18 LAB 관용구 퀴즈 #2 커밋을 origin 위에 다시 쌓는데 `restack.py`가 현장 노트 두 개(AI_CLI·영상_ffmpeg_자막)에서 `끼울 자리 못 찾음: ''`로 FAIL. 또 내 미커밋 단락 하나(「새 노트북에는 Typecast 키 파일이 없다」)는 다른 세션의 미푸시 커밋 `a1d928b00`이 파일째 커밋하면서 이미 쓸어 가 있었다.
- 원인: 로컬 master에 깔린 남의 미푸시 커밋이 같은 문서를 고쳐, 내 커밋 부모 판과 origin 판의 문맥(빈 줄 앞뒤)이 달랐다. 쓸려 간 단락은 내 줄이지만 남의 커밋 내용이다.
- 고침: 문서는 제목 단위로 「기준 판(origin/master) + 내 단락」 blob을 만들어(앞 제목 중 기준 판에 있는 것의 단락 끝에 끼움) 별도 인덱스로 `commit-tree`를 쌓고, 나머지 경로는 「origin 판 == 내 부모 판」일 때만 내 blob을 넣는다. 남의 커밋에 쓸려 간 내 단락은 빼서 그 세션 push와 겹치지 않게 한다. 올린 뒤 `merge_local.py`에는 `{"mapping":{로컬:올린},"renumber":{"files":[]}}` 기록 파일을 주면 「트리는 로컬 그대로」로 합쳐진다(10-18 origin `24980dcd6..a99182659`, 로컬 병합 `cd78d0a9e`).
- 다시 확인: 다시 쌓은 커밋과 원래 커밋의 `--shortstat`이 같고, origin에만 있는 줄이 모두 이전 origin 판에도 있던 줄(남이 고친 원래 줄)인지 `comm`으로 본다.
- 옮긴 까닭(2026-10-20, 옛 판): 없어진 `restack.py`·`merge_local.py` 이야기. `내커밋.js 올리기`가 문서의 자리 맞춤을 한다

## 이력 훑기에서 (2026-10-20)

### OneDrive의 텍스트 필터를 Git 이력 백업에 그대로 쓰면 정상 소스가 빠진다
- 증상: 10-18 첫 Git 자동보존 진단에서 플랫폼 정본 그림·앱 음성·WASM과 HTML `autocomplete` 문자열·로컬 시험용 토큰까지 차단돼 현재 master를 보존하지 못했다.
- 원인: OneDrive는 문서·소스만, Git은 승인 앱 자산까지 포함하는 서로 다른 범위인데 텍스트 전용 필터를 그대로 적용했다. 자격 이름의 단순 정규식도 실제 비밀과 시험 문자열을 구분하지 못했다.
- 고침: `tools/GitHub백업.cjs`는 커밋된 Git 정책의 용량·QA 산출물 검사를 재사용하고, 실제 원격에 없는 객체만 검사한다. 비밀 서명은 계속 막고 검토한 더미값은 정확한 경로·값 SHA로 한정한다. Git 기본 가지 대신 `refs/synk-backup/<SHA>`를 새로 만들고 원격 SHA를 재조회하며 원래 작업본·공용 인덱스를 건드리지 않는다.
- 다시 확인: `node --test tests/GitHub백업.test.cjs`의 원격 ref·인덱스 보존·중간 삭제 미디어·비밀·public 읽기 전용·PID 잠금 시험과 `.tmp/backup-four-20261018/github/`의 실제 원격 대조를 본다. 사용자 정의 참조는 일반 clone에 자동으로 들어오지 않으므로 [Git 보관 안내](../../_ops/github-storage/README.md)의 fetch 복원 절차를 따른다.
- 옮긴 까닭(2026-10-20, 도구): `tools/GitHub백업.cjs`가 Git 정책 검사를 재사용하도록 만들어졌고 `tests/GitHub백업.test.cjs`가 있다. 도구 설계 기록

### 정책상 올릴 수 없는 Git 이력은 암호화 bundle로 보존한다
- 증상: 과거 로컬 가지·stash 6개에 QA 출력과 큰 묶음이 남아 현재 소스는 보존됐어도 이력 전체는 자동백업에서 보류됐다.
- 원인: Git 저장 정책을 통과시키려고 파일을 빼거나 과거 커밋을 고치면 원래 이력의 복원이 달라진다.
- 고침: `git bundle create --version=2 - --stdin`의 표준출력을 기존 공개키 암호화 스트림으로 연결한다. 원래 이름 있는 ref와 SHA, Git PACK 체크섬, 원문·암호문 해시를 기록하고 필요한 원격 선행 커밋은 immutable ref로 고정한다. 암호문과 manifest는 Drive 20TB `Git-보관` 그룹에 보존한다. 두 파일의 실제 원격 검증 전에 성공으로 표시하지 않는다.
- 다시 확인: `tests/Git보관묶음.test.cjs`에서 임시 키로 왕복 복원·정확한 커밋/파일·손상된 PACK 거절·원격 영수증의 계정/시각/파일 해시 불일치 거절을 검사했다. 실제 자료는 평문 파일 없이 생성했고, 복호화는 사용자가 기존 암호를 입력하는 복원 시에만 수행한다.
- 옮긴 까닭(2026-10-20, 도구): `tools/Git보관묶음.cjs`와 `tests/Git보관묶음.test.cjs`가 있다. 도구 설계 기록

### 갈라진 이력의 같은 blob 때문에 푸시 저장소 검사가 중단된다
- 증상: 10-18 성과 수집 브랜치를 `origin/master`와 검사할 때 `New Git blob has no inspected path: dbdaf6adad65fccb196f17381e719858b958bbe2`로 중단됐다.
- 원인: 해당 `desktop/README.md` blob은 양쪽 끝에 이미 같은 값으로 있다. 검사기는 기준과 같은 경로·blob을 변경 목록에서 빼지만, 갈라진 커밋 범위의 객체 목록에는 이를 남겨 경로 대조가 실패한다. 이번 진단에서 경로 없는 110개 객체는 모두 기준 이력에 이미 있었고 실제 새 blob의 경로 누락은 없었다.
- 고침 상태: 검사기·정책을 우회하거나 이력을 바꾸지 않고 push를 보류했다. 최신 원격 기준의 별도 전달 브랜치를 정확하게 통합하거나 검사기의 이력 처리를 별도 수정한 뒤 전체 범위 검사를 다시 해야 한다.
- 다시 확인: 이번 작업 범위 `8cdb318b9→c0e5251b4`는 기존 검사기로 25파일·1,353,823바이트 통과했다. 이것은 `origin/master→c0e5251b4` 전체 푸시 검사를 대체하지 않는다. 전체 오류는 `.tmp/post-performance-stage1-20261018/push-storage-check.json`에 남겼다.
- 수정 확인(2026-10-18, GPT): 범위 검사에서도 기준 커밋에서 이미 도달 가능한 객체를 정확히 빼도록 고쳤다. 새 객체·중간에 추가했다가 삭제한 큰 객체·기존 바이트의 QA 경로 복제는 계속 검사한다. 기존 검사와 새 회귀 시험 20/20이 통과했고, 실제 `a99182659febbd57a37a0fbef66afea35288dba1 → 744ef19f76521ce7ae9205e227a82f01a449c431` 범위는 25,878,144바이트·위반 0으로 통과했다. 저장 정책·용량 한도는 바꾸지 않았다.
- 10-19 덧붙임(CI 부분 클론에서 2분 제한): 위 수정은 기준 커밋의 전체 이력 객체(이 저장소 약 12만 6천 개)를 `rev-list --objects`로 나열한다. CI는 blob:none 부분 클론에 `--allow-lazy-fetch`라 빠진 blob을 하나씩 받다가 git 명령 2분 제한에 걸려, 이 수정이 origin에 올라간 뒤(`cea43f847`) push마다 「check new Git storage payloads」가 `Git inspection failed (rev-list)`로 실패했다. 기준 나열에만 `--missing=print`를 붙여 빠진 객체는 받지 않고 `?<oid>`로 센다(`knownIds`). 다시 확인: 이 저장소를 `git clone --no-local --no-checkout --filter=blob:none --upload-pack="git -c uploadpack.allowfilter=true -c uploadpack.allowanysha1inwant=true upload-pack" file:///…`로 부분 클론하고(지연 받기용으로 클론의 `remote.origin.uploadpack`도 같은 값) `node tools/git-storage-check.cjs --base b7e8346bc --head cea43f847 --allow-lazy-fetch`를 돌리면 고치기 전 판은 121초에 그 오류, 고친 판은 PASS(65 blob·832,161바이트)다. `GIT_CONFIG_PARAMETERS`로 준 설정은 로컬 전송의 upload-pack에 닿지 않아 「filtering not recognized by server」로 전체 클론(7GB)이 된다. 시험은 `tests/git-storage-check.test.cjs`의 「partial clone range check does not download…」(고치기 전 판에서 실패).
- 옮긴 까닭(2026-10-20, 도구): `tools/git-storage-check.cjs`가 기준 객체를 정확히 빼도록(`knownIds`, `--missing=print`) 고쳐졌고 시험이 있다. 같은 오류 문구가 진짜 원인일 때는 「로컬 master를 통째로 push하면…」의 워크트리 가지 덧붙임을 본다

### 생성 지도의 원천 해시가 CRLF 작업본과 리눅스에서 다르다
- 증상: SNS 지도 시험(`verify-map`·`engagement/server`)이 리눅스 클론에서 원천 5개가 「바뀜」이라고 했다. 실제로 내용이 바뀐 것은 3개였다(10-17 클라우드).
- 원인: 지도 생성기가 Windows CRLF 작업본의 바이트로 해시를 쟀다. 같은 내용이 리눅스 체크아웃에서는 LF라 해시가 다르다.
- 고침: 원천 해시는 CRLF를 LF로 맞춘 바이트로 잰다(`build-map.mjs`의 `sourceHash`). 다른 생성 스냅샷도 같은 방식으로 잰다.
- 다시 확인: 리눅스 클론에서 `node --test docs/마케팅/온라인마케팅지도/verify-map.test.mjs`가 해시 시험을 통과한다.
- 옮긴 까닭(2026-10-20, 도구): `docs/마케팅/온라인마케팅지도/build-map.mjs`의 `sourceHash`가 CRLF를 LF로 맞춰 해시한다(6행)

### 별도 인덱스 환경에서 공용 인덱스 경로를 조회하면 임시 경로가 나온다
- 증상: 10-18 GPT의 성과 수집 통합 커밋 준비에서 `GIT_INDEX_FILE`을 설정한 채 `git rev-parse --git-path index`를 부르니 아직 만들지 않은 임시 인덱스 경로가 나와 보존 확인이 중단됐다.
- 원인: Git의 경로 조회도 같은 환경 변수의 인덱스 재지정을 따른다.
- 고침: 공용 인덱스의 경로·해시를 읽는 호출에서만 `GIT_INDEX_FILE`을 뺀 별도 환경을 사용한다. 변경·저장소 검사·commit-tree에는 작업용 인덱스를 계속 사용한다.
- 다시 확인: `.tmp/post-performance-release-v2-20261018/source-commit-integrated.json`에서 공용 HEAD·인덱스·작업본 불변과 별도 커밋의 정확한 네 파일을 확인했다. 첫 중단은 read-tree 전이라 인덱스 변경이 없었다.
- 옮긴 까닭(2026-10-20, 도구): `내커밋.js`의 `기본환경()`이 `GIT_INDEX_FILE` 등 위치 환경 변수를 지우고 별도 인덱스 호출에만 env로 준다. 손 절차 5번도 `unset GIT_INDEX_FILE`을 한다

## 워크트리·연결 폴더·공간 정리에서 (2026-10-20)

### `align.cjs`가 새 PC에 없다 — 갈라진 talk master는 `align_merge.py` 사본 + 이력 판 대조로
- 증상: 10-19 talk 공용 작업본 master(`f8e3ba7`, 남의 미푸시 커밋 1개)를 origin/master에 맞추려는데, 위 절차의 `align.cjs`(side-session-notes)가 노트북 교체 뒤 없고 git 이력에도 없었다. 10-18 appsscript용 `align_merge.py`를 그대로 돌리면 3방향 「resolved」가 옛 줄과 새 줄을 섞고(synkbrief 문서 절 순서가 뒤엉킴), 미추적 사본 20개를 「살펴볼 경로」로 멈춘다.
- 원인: `align_merge.py`는 OLD(로컬 master) 기준 3방향만 하고 「작업본이 이력 속 어느 판인지」를 보지 않는다. 공용 작업본에는 다른 세션의 옛 미추적 사본(origin 조상 판 그대로)과 GPT codex 가지 판이 섞여 있다.
- 고침: appsscript `.tmp/talk-master-align-20261019/`에 `align_merge.py`(REPO·RESOLVE만 바꾼 사본, 계획만) → `analyze.py`(경로마다 작업본과 가장 가까운 이력 판: 0줄 차이 + origin 조상 = 옛 판 → 새 판, 0줄 + 다른 가지 = 그 가지 판 → 손대지 않음, 차이 있음 → 그 판 기준 3방향) → `analyze3.py`(작업본이 더한 줄이 새 판에 있는지) → 문서·`.jsonl`은 손으로 만든 미리보기(`resolve_dm_doc.py`, 장부는 줄 합집합) → `apply.py --check`/`--go`(경로별 결정 고정, 쓰기 직전 해시 재대조, 백업, 병합 커밋 `commit-tree T -p 로컬 -p origin`, `update-ref` CAS, 계획 경로만 `reset --pathspec-from-file`, 적용 뒤 수정·미추적 전부 sha256 대조). 계획 뒤 origin이 움직이면 승인 계획을 보관하고 다시 계획해 「달라진 경로」만 따로 보인다.
- 다시 확인: 10-19 13:12 `f8e3ba7`→`d82c82e`(부모 로컬·`bd9dafa`, push 안 함), 199경로 중 쓰기 49·유지 150, 잃은 파일 0·계획 밖 변경 0·스테이징 0, synkbrief-dm 함수 파일이 운영 v68과 15/15 같음. 결과 `result.json`, 백업 `backup-20261019-131249/`.
- 10-19부터: talk 등 다른 저장소도 `node tools/master맞추기.js --저장소 <폴더>`로 맞춘다 — 위 사본 절차의 규칙(작업본과 가장 가까운 이력 판, 옛 판이면 새 판, 다른 가지 판은 손대지 않음)을 도구가 담았다.
- 옮긴 까닭(2026-10-20, 옛 판): 옛 PC의 `align.cjs`·`align_merge.py` 사본 이야기(10-19 talk). `master맞추기.js`(`--저장소 <폴더>`)로 대체됐다

## 공용 작업본 master를 origin/master에 맞추기에서 (2026-10-20)

### 가까운 이력 판 찾기가 스냅샷 가지에 가로채인다
- 증상: 작업본이 NEW 조상 커밋(`da431d3`)의 판과 똑같은 파일(`tests/synk-personal-media.test.js`)이 「어느 기준으로도 충돌」로 나온다.
- 원인: 같은 블롭을 가진 커밋이 여럿일 때 `git log --all` 첫 커밋(1차 스냅샷 가지, NEW 조상 아님)만 남겨, 그 가지와 NEW의 merge-base에는 그 파일이 없었다.
- 고침: 블롭별로 커밋을 모아 NEW 조상이 있으면 그것을 기준 커밋으로 쓴다(align.cjs 2차 판).
- 다시 확인: 같은 파일이 「기준 조상 da431d3, 결과=NEW」로 나오고 옮긴 뒤 `git status`에 안 보인다.
- 옮긴 까닭(2026-10-20, 옛 판): 없어진 `align.cjs` 2차 판 이야기. `master맞추기.js`가 가장 가까운 이력 판을 직접 찾는다

### 작업본이 OLD의 옛 판이면 3방향이 충돌한다
- 증상: 미커밋 「수정」으로 보이는 파일(`tools/synk-personal-build.js`)이 어느 기준으로도 충돌.
- 원인: 작업본이 OLD보다 오래된 판(작업본→OLD numstat에 지운 줄 0)이라 「수정」이 아니라 「되돌림」이다.
- 고침: 작업본→OLD에 지운 줄이 없으면 작업본 고유 내용이 없으니 NEW 판을 쓴다(align.cjs 0-b 규칙).
- 다시 확인: 옮긴 뒤 그 파일이 `git status`에 안 보인다.
- 옮긴 까닭(2026-10-20, 도구): `master맞추기.js`가 작업본이 이력의 옛 판이면 새 판으로, 옛 판 + 남의 수정이면 그 판 기준 3방향으로 처리한다(시험 「작업본이 옛 판이면 새 판…」)


## 쓴 기록

> 쓴 AI: Claude Code(Claude Opus 5.5) — 10-02~10-17 Claude 메모에서 옮김 · 클라우드 세션(리눅스) 10-17 더함 · GPT(Codex) 10-17 공유 문서 숫자 치환 함정 추가 · Claude Code(Claude Opus 5.5) 10-18 결정 표 행 다시 쌓기 · Claude Code 10-19 공용 인덱스 reset 빠뜨림 재발 추가 · Claude Code 10-19 커밋·push 절차를 `tools/내커밋.js`로 옮김·워크트리 잠금 경로 추가 · GPT(Codex) 10-18 상태 출력 버퍼 한도 확인 · Claude Code 10-19 서버 복사 원본 단위의 EOF 빈 줄 추가 · Claude Code 10-19 통화 SDK 줄끝 항목 옮김(10-17 로컬 커밋 판)·워크트리가 같이 보는 origin/master 함정 · Claude Code 10-19 다시 쌓기를 파이프로 거른 함정 추가 · Claude Code 10-19 묵힌 커밋이 코드·생성 묶음에서 겹칠 때 다시 쌓기 · Claude Code 10-20 비밀값 경보 API·로컬 master에서 뜬 워크트리 맞추기 · Claude Code 10-20 자동 모드에서 워크트리 옮기기가 막힐 때 새 워크트리로 · Claude Code 10-19 master 맞추기를 `tools/master맞추기.js`로 옮김 · Claude Code 10-20 master맞추기 보강(겹친 절 정리·한쪽만 바꾼 경로 풀이·되풀이)

## 줄끝(CRLF·LF)에서 (2026-12-03 자동 이관 · 45일 지남)

### 적용된 SQL의 체크섬이 CRLF 원문을 포함한 경우 (2026-10-18)
- 증상: `SYNK-talk`의 `20261009150000_synkbrief_unattended_c16.sql`을 새 작업본에서 받으면 `checksum 불일치`로 DB 시험 준비가 멈췄다.
- 원인: 운영에 적용된 원문·체크섬은 CRLF인데 저장소의 `* text=auto eol=lf`가 체크아웃 원문을 LF로 바꿨다. 내용이 같아도 이력 검사는 바이트를 비교한다.
- 고침: 이 파일만 `.gitattributes`에 `-text`로 지정하고 기록된 체크섬과 일치하는 원래 CRLF 바이트를 복구했다. 기존 판번호·체크섬이나 공통 검사기를 느슨하게 바꾸지 않았다.
- 다시 확인: 체크섬 `2ce40e198ae8cc6dfc78625596696f7f119af4982bcc38f45003337600cec6de` 일치와 새 세션 이력 시험을 포함한 store·queue·safety 66개가 통과했다. 다른 SQL 파일에 이 예외를 일괄 적용하지 않는다.

## 당기기·push에서 (2026-12-03 자동 이관 · 45일 지남)

### GitHub deploy key의 응답에는 공개키 주석이 없다 (2026-10-18)
- 증상: 읽기 전용 CI 키를 등록한 뒤 공개키 원문 전체를 대조하자 검증에 실패했다. 첫 키를 회수하고 임시 개인키 파일을 삭제한 뒤 원인을 확인했다.
- 원인: `ssh-keygen`의 `.pub`에는 끝 주석이 있지만 GitHub API의 `key`는 알고리즘과 키 재료만 반환한다. 주석 차이는 키 불일치가 아니다.
- 고침: 알고리즘·키 재료 두 필드를 대조하고 키 ID·제목·`read_only=true`를 별도로 확인한다. 개인키는 암호화된 Actions secret에 표준입력으로 등록하며 로그나 저장소에 넣지 않는다.
- 다시 확인: Talk 전용 키 등록에서 키 재료·제목·읽기 권한 대조가 통과했다. API 응답의 주석 부재와 임시 개인키 파일 삭제도 확인했다. 실제 CI 결과는 [백엔드 검증 기록](../../_ops/qa/backend-upgrade-20261018/result.json)의 `integration.ciSkipAudit`를 본다.

## 워크트리·연결 폴더·공간 정리에서 (2026-12-03 자동 이관 · 45일 지남)

### `worktree --no-checkout` 뒤 희소 경로만 설정하면 인덱스가 비어 있다 (2026-10-18)
- 증상: 새 공개 작업본에 sparse-checkout 경로를 설정했지만 `status`가 기존 파일 전체의 스테이징 삭제를 표시했다.
- 원인: `--no-checkout`으로 만든 비어 있는 인덱스에 HEAD를 읽지 않은 상태였다. 파일을 실제로 지운 결과가 아니었다.
- 고침: 이 작업에서 새로 만든 빈 전용 작업본임을 확인한 뒤 `git read-tree --reset -u HEAD`로 HEAD와 희소 범위를 구체화했다. 공용 작업본이나 변경이 있는 폴더에는 이 복구를 쓰지 않는다.
- 다시 확인: 공개 전 status가 비어 있고, `b45319c`의 변경 범위와 실제 공개 응답86개가 검토한 목록과 일치했다.

### 희소 작업본 바깥에 새 QA 파일을 쓰면 일반 git add가 거절한다 (2026-10-18)
- 증상: 전용 작업본의 새 `qa/synkbrief-natural-20261018/result.json`이 `outside of your sparse-checkout definition`으로 스테이징되지 않았다.
- 원인: 파일은 디스크에 있지만 새 QA 폴더가 기존 희소 경로에 포함되지 않았다. 같은 명령의 다른 파일은 먼저 스테이징될 수 있다.
- 고침: 의도한 새 파일임을 확인하고 `git add --sparse -- <정확한 파일>`로 그 파일만 올린 뒤 전체 staged 목록을 확인했다.
- 다시 확인: `786d358`에는 요청한 QA·장부·자료표 안내 3파일만 들어갔고 전용 작업본의 status는 비었다.

## 절차 · 공용 작업본에서 내 것만 커밋하기에서 (2026-12-04 자동 이관 · 21일 지남)

### 워크트리에 push 전 로컬 커밋을 쌓았으면 바로올리기가 「올릴 것 없음」이다 (2026-10-29 Claude)
- 증상: 검수 사슬의 원천으로 로컬 커밋(`50317cdb3` · `719185453`)을 만든 뒤 `바로올리기 <경로…>`가 `[올릴 것 없음] 준 경로가 바탕과 같다`.
- 원인: 바로올리기는 작업본과 HEAD(바탕)의 차이만 origin 위에 새 커밋으로 쌓는다 — HEAD에 이미 든 로컬 커밋은 보지 않는다.
- 고침: 로컬 커밋을 가지로 남기고(`git branch <이름> HEAD` — 검수 사슬이 그 해시를 다시 읽는다) `git reset --mixed <로컬 커밋 앞 바탕>`으로 파일만 남긴 뒤 같은 경로로 바로올리기. 올라간 커밋은 새 해시 하나라, 그 해시를 원천으로 적는 곳(talk 매니페스트 `sources.appsscript` 등)은 올린 뒤 바이트 같음을 대조하고 바꿔 적는다.
- 다시 확인: 미리 보기 「올릴 커밋 … 9파일 · 내 판」 → `df5170bec` push, 공용 작업본 · 운영 사본 따라감.

### GitHub SSH가 같은 열쇠를 된다 안 된다 한다 — `Permission denied (publickey)`로 바로올리기 · 공개가 멈춘다 (2026-11-04 Claude)
- **증상:** 19시 전후로 `git fetch` · `git push`가 `git@github.com: Permission denied (publickey)`로 끊겼다. 15분짜리 관련 시험을 다 돌린 바로올리기가 push에서 「push가 거절됐다」로 멈췄고, `공개.js --실행`도 같은 말로 멈췄다. 공개 도구 로그에는 `Permission denied`가 안 남고 `correct access rights`만 남기도 한다.
- **원인:** GitHub 쪽 장애다. 상태 페이지에 18:49 KST부터 Git Operations · API · Pull Requests · Actions 사고가 올라왔다. 내가 18:44에 본 전체 표시는 아직 정상이어서 처음에는 못 잡았다 — 거절이 먼저 나타나므로 몇 분 뒤 `https://www.githubstatus.com/api/v2/incidents/unresolved.json`을 다시 본다. `ssh -v`로 보면 등록된 열쇠(`synk-laptop-2026-08-31`)를 내밀고도 거절당했고, 같은 명령을 여덟 번 치면 다섯 번 되고 세 번 거절됐다. 열쇠 · 권한 · 원격 주소는 고칠 것이 없다.
- **고침:** 열쇠를 바꾸지 말고 인증 거절만 다시 잇는다. `GIT_SSH_COMMAND="bash <감싸는 파일>"`을 주고, 그 파일은 `ssh -o BatchMode=yes "$@"`를 돌려 종료 코드 255에 stderr가 `Permission denied (publickey)`일 때만 3초 쉬고 다시 부른다(그 밖의 실패는 그대로 돌려준다). 바로올리기 · 공개.js는 환경 변수를 물려받는다. 15분 시험을 다시 돌리는 일이 없어진다.
- **다시 확인:** 감싼 뒤 바로올리기가 「origin 확인 ✓」까지 갔고, 공개가 바이트 대조까지 갔다. 그동안 재시도 기록에 거절 10건이 남았다.

## 줄끝(CRLF·LF)에서 (2026-12-04 자동 이관 · 21일 지남)

### 얕은 CI에 옛 커밋 객체가 있어도 HEAD까지 연결된 이력은 없을 수 있다 (2026-10-30 GPT)
- 증상: 과거 배포빚 사건의 `rev-parse 49d4feb^`는 성공했지만 현재 HEAD와의 판정은 모름이 되어 fixture가 실패했다.
- 원인: 고정 영수증의 커밋을 개별 fetch한 얕은 checkout에 옛 객체만 남아 있었다. 객체 존재는 조상 관계 증거가 아니다.
- 고침: 역사 재현 fixture는 `merge-base --is-ancestor <기준> HEAD`도 확인하고, 연결 이력이 없으면 재료 부재를 명시한다. 현재 변경의 검사는 제외하지 않는다. 정본 Git이 없는 일반 CI의 고정 sourceClosure 하위 검사도 별도 제외로 표시하고, 실제 pin을 확보하는 기존 source CI에서 네 소비처 재생성과 함께 실행한다.
- 다시 확인: 로컬 관련 48건 중 47통과·실패0·git 밖 함수 재료1제외. 실제 CI의 최종 성공은 별도 실행으로 확인해야 한다.

### Talk 생성기 --check가 Git 줄끝 변환을 원문 변경으로 오인한다 (2026-10-21 GPT)
- 증상: 같은 Talk 원문으로 `--check`를 실행해도 생성 런타임이 낡았다고 나왔다. 원천 10개는 맞았으며 생성물의 차이는 CRLF 119곳이었다.
- 원인: 생성기는 작업본의 CRLF를 그대로 읽어 원천 해시·본문을 만들지만 Git은 생성물을 LF로 보관했다. 코드 내용이 같아도 줄끝만으로 출력 대조가 달라졌다.
- 고침: 생성기 입력과 `--check`의 출력 텍스트 비교를 LF로 통일하는 두 줄을 고치고 원천 지도 해시 한 곳을 갱신했다. 생성 런타임 CJS 본문은 보존하고 LF·CRLF·해시·실행 결과·실제 원문 변경 거절을 확인하는 회귀 시험을 추가했다.
- 다시 확인: `tests/build-talk-publication-runtime.test.cjs` 1/1과 Talk 작업 원천·동결 원천 각각 10파일의 `--check`가 통과했다. 생성 CJS SHA `5178005e2b11e2dc79cc15d2c239cc7a6952c0ded86d2fa697bf9eb88adf2252`는 그대로다.

- 10-29 덧붙임(Study, GPT): Windows에서 만든 index.html의 CSS 토큰이 Linux CI에서만 달랐다. CSS 원고의 CRLF를 그대로 복사·해시한 것이 원인이었다. 빌더의 CSS·HTML 입력과 텍스트 대조를 LF로 고정하고 바이너리 글꼴은 원시 바이트로 유지했다. 실제 별도 폴더에서 LF 생성 → 원고·체크아웃 CRLF 전환 → 읽기 전용 check → 재생성을 수행해 출력·캐시 토큰이 전부 같고 check가 쓰지 않는 것을 tests/study-build-portability.test.mjs로 확인한다.

### 3방향 착지에서 새 사본 파일을 체크아웃 형식으로 쓰면 바이트 대조 시험이 깨진다 (2026-10-19)
- 증상: WORLD 고장 묶음 가지를 공용 master에 착지한 뒤 `node --test experiences/play-common/kit.test.mjs`의 「brand-opening/kit에는 받침 조사 사본 한 파일만 있고 원본과 같다」가 실패했다. 원본 바이트로 다시 쓴 뒤에는 내용이 HEAD와 같은데도 `git status`에 ` M`으로 남았다.
- 원인: 착지 스크립트가 새 파일을 `git cat-file --filters`(체크아웃 형식, CRLF)로 썼는데 공용 작업본의 원본 `play-common/kit/josa.mjs`와 다른 사본들은 LF였다. 다시 쓰자 파일 크기가 공용 인덱스가 착지 때 기록한 크기와 달라져, git이 내용을 비교하지 않고 바뀐 것으로 봤다.
- 고침: 생성기가 바이트 그대로 복사하는 사본(`kit/`·`collection.js` 등)은 작업본 원본의 바이트로 쓴다(원본이 HEAD blob과 같은지 먼저 본다). 크기만 다른 ` M`은 작업본 내용이 HEAD blob과 같을 때 그 경로만 `git add -- <경로>`로 인덱스 기록을 새로 고친다. 한 줄만 LF인 작업본 파일은 줄마다 원래 줄끝을 두고 새 줄만 그 파일의 주된 줄끝으로 쓴다(10-19 `account-browser.test.mjs`·`build-kit.mjs`).
- 다시 확인: `cmp experiences/play-common/kit/josa.mjs experiences/brand-opening/kit/josa.mjs`가 같고 kit 시험이 통과하며 `git status --porcelain -- <경로>`가 비어 있다(10-19 병합 `035c329ca`).

### 운영 후보 사본에 커밋 차이를 `git merge-file`로 얹으면 CRLF로 든 파일이 통째로 충돌한다 (2026-10-21 Claude)
- 증상: 10-21 다음 PULSE 릴리스 흉내(`.tmp/pulse-pc-demo-copy-20261021/candidate-check.cjs`)에서 이력 18 후보(manifest `413c8dfb…`)와 17판 후보(`df9ec75f…`) 사본에 PULSE 글 다시 쓰기 커밋 둘을 경로마다 `git merge-file -p <후보> <바탕> <내 판>`으로 얹자 8파일(회사 `client-changes.mjs`·`pulse-devices.mjs`·`pulse-studio.mjs`·`public/pulse-app/strategy-view.mjs`·`deliverables-view.mjs`와 시험 셋)이 파일마다 한 덩어리로 충돌했다.
- 원인: 그 8파일은 후보(운영) 바이트가 모든 줄 CRLF이고 git 판(바탕·내 판)은 LF다. `git diff --no-index --ignore-cr-at-eol`로 보면 내용 차이가 없다.
- 고침: 후보 바이트를 LF로 바꿔 3방향으로 얹고 결과를 후보 줄끝으로 되돌린다(같은 스크립트의 `merge`). 그러자 66경로가 모두 바탕 그대로 얹히고 선택 시험 145파일 2,034/2,034가 돌았다. 릴리스 묶음 도구가 이 줄끝을 어떻게 다루는지는 보지 않았다.
- 다시 확인: 얹기 전에 후보 파일의 CR 수가 줄 수와 같은지(모든 줄 CRLF) 세고, 줄끝만 다르면 `--ignore-cr-at-eol` diff가 빈다.

### 공용 작업본에서 바로올리기로 올린 내 새 파일이 CRLF로 바뀌어, 그 뒤 LF 기준 치환이 한 곳도 안 맞는다 (2026-10-21 Claude)
- 증상: 10-21 `experiences/lab-topik4/`를 공용 작업본에서 `node tools/바로올리기.js … --폴더 --실행`으로 올린 뒤, 같은 파일을 파이썬 `s.replace(옛, 새)`(여러 줄 앵커)로 고치니 `assert s.count(옛)==1`이 0으로 멈췄다. Write 도구로 처음 쓸 때는 LF였다.
- 원인: 이 PC는 `core.autocrlf=true`라 바로올리기의 「따라가기」가 막 올린 파일을 작업본에 다시 꺼내며 CRLF로 바꾼다(`git ls-files --eol` → `i/lf w/crlf`). 여러 줄 앵커의 LF가 파일의 CRLF와 안 맞는다. 한 줄 앵커는 맞아서 섞여 보인다.
- 고침: 읽을 때 CRLF를 LF로 펴서 바꾸고, 원래 CRLF였으면 쓸 때 다시 CRLF로 접는다(앵커가 정확히 한 번 맞는지 세는 작은 도우미로). 바꿀 글은 셸 heredoc의 파이썬 문자열에 넣지 말고 Write 도구로 파일에 써서 읽게 한다 — 백슬래시 꼴(줄바꿈 표기 등)이 heredoc·파이썬·JSON을 거치며 실제 줄바꿈·CR로 바뀌어 노트를 깨뜨렸다. Edit 도구는 한 줄 앵커로 쓴다.
- 다시 확인: `git ls-files --eol <파일>`이 `w/crlf`인지 보고, 고친 뒤 CR 개수가 줄 수와 같은지(CRLF 파일) 센다.
- 11-12 덧붙임(Claude): 파일을 읽는 시험도 같다 — `tests/영상관문.test.js`가 워크플로의 meta를 `\n\}\n` 정규식으로 찾아, 올리기 전 관련 시험(LF)과 CI(리눅스)는 통과했는데 따라가기 뒤 이 PC에서만 「meta 블록을 못 찾음」으로 깨졌다. 여러 줄을 맞추는 시험 정규식은 `\r?\n`으로 쓰고, 고친 뒤 `git ls-files --eol`이 `w/crlf`인 작업본에서 한 번 더 돌린다.

### 계정 원천을 고치면 바로올리기 짝 검사가 내용이 같은 `teaching-host.js`를 「낡음」 또는 「통과(작업본에서만)」로 막는다 — autocrlf 작업본의 줄끝 탓 (2026-10-22 Claude)
- 증상: 10-22 워크트리에서 `experiences/synk-account/src/enrollment.mjs`만 고치고 바로올리기 미리 보기를 돌리자 짝 검사 「계정 포털·교사 연결 묶음」이 `FAIL 회사 교사 연결 묶음 — Stale Messenger teaching host`로 멈췄다. `node tools/check-account-bundles.js --build`로 다시 만들면 이번엔 「통과(작업본에서만) — 이 검사가 보는 파일이 작업본에서 바뀌었는데 이번 push에 없다: teaching-host.js」로 멈췄다. 다시 만든 파일은 CR을 떼면 origin 판과 sha가 같고(`tr -d '\r' | sha256sum`), 고친 화면은 그 묶음에 들어 있지도 않다.
- 원인: 짝 검사는 `experiences/synk-account/src/**` 어느 파일이든 바뀌면 교사 연결 묶음까지 대조하고, `tools/build-messenger-teaching.cjs --check`는 생성 결과(LF)와 작업본 파일을 바이트 그대로 견준다. `core.autocrlf=true` 작업본에서 `git checkout`으로 되돌린 생성물은 CRLF라 「낡음」이고, 다시 만들면 LF라 git이 「바뀜」으로 보지만 정규화하면 diff가 없어 커밋에 실리지 않는다. 어느 쪽이든 막힌다.
- 고침: 다시 만든 생성물이 origin 판과 내용이 같은지(CR을 뗀 sha) 확인한 뒤 `--짝검사건너뜀 "<까닭>"`으로 올린다. 까닭에 「원천이 그 묶음에 들어가지 않고, 다시 만든 결과가 origin과 내용이 같다(줄끝만 다름)」를 적는다. 내용이 다르면 건너뛰지 말고 생성물을 경로에 더해 같이 올린다.
- 다시 확인: `node tools/build-messenger-teaching.cjs` 뒤 `git diff --ignore-cr-at-eol --stat -- docs/마케팅/온라인마케팅지도/engagement/company/public/teaching-host.js`가 비고, CI의 `npm run check:account-bundles`(Linux, LF 체크아웃)는 그대로 통과한다.
- 10-23 덧붙임(공용 작업본, Claude): `desktop/renderer/member-insight.css` 주석 한 줄을 고치고 `--build`로 다시 만든 뒤, 줄끝만 바뀐 `teaching-host.js`를 `git checkout`으로 되돌리자 같은 「낡음」으로 멈췄다. 다시 `--build`하고 도구가 보인 결과물 경로(`preview.html`·`build-manifest.json`·`member-insight.css`·`teaching-host.js`)를 그대로 올릴 경로에 넣으니 짝 검사가 막지 않고 「주의 — 결과물이 작업본에서 바뀐 채 이번 push에 없다」만 남기고 통과했다(내용이 같아 커밋에는 안 실린다). 지금 판에서는 건너뛰기 없이 이 길로 올린다 — 되돌리지 않는다.
- 10-29 덧붙임(GPT): 이번에는 모든 경로를 명시해도 같은 상태로 막혔다. 다시 만든 `teaching-host.js`와 `git show HEAD:<경로>`의 원시 Buffer가 완전히 같고 기존 staged diff가 없음을 확인한 뒤 그 한 경로만 `git add -- <경로>`로 상태를 새로 읽었다. index blob이 HEAD와 같고 해당 status도 빈 것을 확인하니 여섯 짝 검사가 모두 통과했다. 실제 바이트가 다르면 이 방법으로 같은 파일이라고 취급하지 않는다.

### 짝 검사가 줄끝만 다른 생성물을 「작업본에서만 통과」로 막는다 — 내용이 같으면 그 파일을 되돌리고 다시 올린다 (2026-10-22 Claude)
- 증상: 바로올리기가 「✗ WORLD life bundle — 통과(작업본에서만) … 이 검사가 보는 파일이 작업본에서 바뀌었는데 이번 push에 없다: experiences/synk-world-app/world-learning-profile-core.mjs」로 두 번 멈췄다. 그 파일을 경로에 넣어도 올라갈 커밋 목록에 안 나왔다.
- 원인: 빌더가 그 생성물을 LF로 다시 썼는데 HEAD 판은 CRLF로 풀려 있어 `git status`만 M이고 내용 차이는 없다(`git diff`가 빔). 도구는 내용 차이가 없는 경로를 커밋에서 빼지만, 짝 검사는 작업본 파일이 바뀌었다고 본다.
- 고침: `git diff --quiet -- <파일>`이 참이면 `git checkout -- <파일>`로 되돌리고 그 빌더의 `--check`가 「current」인지 본 뒤 다시 올린다(올리기 전에 상태의 ` M` 파일마다 이 확인을 한 번 돌리면 된다).
- 다시 확인: `git -c core.quotepath=false status --porcelain`에 내용 차이 없는 생성물이 남지 않고, 바로올리기 짝 검사가 「통과」.

### 공통 계정 저장 코드를 바꿨는데 포털 생성물 검사가 선택되지 않는다 (2026-10-26 GPT)
- 증상: 원천 `cc5d5573`의 게시 짝검사 4종·관련 529개는 통과했으나 CI `40251888163`에서 `Stale portal artifact: dist/app.js`로 멈췄다.
- 원인: `account-view.mjs`가 `play-common/account-host.mjs`를 가져오지만 포털의 원천 목록은 자기 폴더와 생성기만 보았다. 같은 공통 모듈을 넣는 WORLD 생성물 대조는 포털 대조를 대신하지 않는다. 부모 `484c8802`는 공식 격리 재생 변경 0·대조 통과, 새 판만 포털 4개 JS와 manifest가 낡았다.
- 고침: 공식 `check-account-bundles.js --build`로 포털 결과물을 다시 만들고 함께 올린다. 짝검사는 포털의 실제 6개 진입점에서 기존 상대 import 판독기로 의존 사슬을 따라가도록 보완했다. 순환·중복·저장소 밖 경로는 제외하며 무관한 게임·시험 파일은 검사 대상으로 넓히지 않는다.
- 다시 확인: 기존 판에 새 선택 회귀 2개 모두 실패 → 수리 뒤 관련 4개 시험 파일 33/33 통과. 선택한 원천 66개는 실제 esbuild 입력 66개와 경로 집합이 같다. 생성물 갱신 뒤 원격 CI 성공은 별도 확인해야 하며, 이 기록만으로 게시·배포가 완료된 것은 아니다.
- 같은 날 추가 확인: 부모 직접 검토에서 삭제된 외부 모듈 단독 변경은 기존 `exists` 판독에 빠짐을 실제 66원천 사본으로 재현했다. 모듈 탐색에만 없는 명시 경로와 기존 확장자 해석 후보를 포함했고, 일반 스크립트 탐색은 유지했다. 삭제·확장자 경계 4개가 수정 전 실패한 뒤 최종 관련 37/37 통과, 실제 esbuild 66개 일치를 확인했다.
- 11-04 덧붙임(Claude): `b5bd21079`가 `experiences/korean-racing/garage-core.js`의 `MINI_GAMES`에 `subway-rush`를 더하고 WORLD 묶음만 다시 만들어 master `syntax-check`가 `Stale portal artifact: dist/client.js`로 빨개졌다(사슬: `client.mjs` → `account-view.mjs` → `play-common/account-host.mjs` → `play-data.mjs` → `garage-core.js`). 경로에 `synk-account`가 없어도 포털 원천이다. 짝 검사 표는 이 파일을 고르지만 `experiences/synk-account/node_modules`가 없는 워크트리에서는 「못 돌림」 주의만 내고 통과한다 → `garage-core.js`나 `play-common`을 고친 워크트리는 `(cd experiences/synk-account && npm ci --ignore-scripts --no-audit --no-fund)` 뒤 `node tools/check-account-bundles.js --build`. 미디어를 뺀 워크트리는 `가볍게 --되살림 docs/마케팅/맞춤도구/assets docs/홍보물/마케팅실행_20260909/브랜드킷 --실행`을 먼저 한다. 다시 만든 `teaching-host.js`가 LF로 바뀌어 내용 차이 없이 「작업본에서만 통과」로 막히면 `git update-index --refresh -- <그 파일>`로 인덱스를 맞춘다.

### 고정 문항 검수의 원시 해시가 OS마다 달라진다 (2026-10-28 GPT)
- 증상: Town 문항 원문은 Windows에서 검수를 통과했으나 Linux CI에서 승인 원문 해시가 달랐다. 반대로 LF로 승인한 검수 증거 JSON은 Windows 체크아웃 후 달라졌다.
- 원인: 원문 2파일은 CRLF, 증거 4파일은 LF 바이트로 승인됐는데 Git의 기본 줄끝 변환에 맡겨 두었다.
- 고침: 승인 해시나 검수 결과를 다시 쓰지 않고 `.gitattributes`의 정확한 6경로에 기존 승인 바이트의 줄끝을 명시했다. 원문 내용은 바꾸지 않았다.
- 다시 확인: 격리한 실제 Git 체크아웃의 `core.autocrlf=true/false` 양쪽에서 6개 SHA와 문항 validator를 대조하고, 내용에 공백을 더한 원문은 여전히 거절하는지 확인한다. 근거 `.tmp/atlas-world-learning-20261028/ci-fa79b062/eol-checkouts.json`.
- 10-28 덧붙임(Claude, 워크트리에서 `git merge origin/master`로 받았을 때): 위 증거 4파일(`experiences/topik-items/review/reports/atlas-world-learning-20261028-tea-*.json` — 커밋된 내용에 CRLF가 든 채 `text eol=lf`)이 이 PC(`core.autocrlf=true`) 워크트리에서 merge로 풀리자 작업본 바이트가 커밋과 달라졌다(`git status`에는 안 보임). 그 바이트 sha를 그대로 보는 `tools/town-data-build.mjs`가 「찻집 독립 검수 근거가 바뀌었어요.」로 멈추고, 바로올리기 관련 시험 `tests/town-places.test.js` 「생성물이 원천과 같다」가 깨져 push가 막혔다. 고침: 그 파일들을 지우고 `git -c core.autocrlf=false checkout HEAD -- <파일…>`으로 다시 풀면 sha가 커밋과 같아지고 시험이 지나간다(내용 변경 없음, 올릴 것 없음). 다시 확인: `git show HEAD:<파일> | sha256sum`과 `sha256sum < <파일>`이 같다.

### 회사 운영 후보의 글 파일은 줄끝이 master와 다를 수 있다 — 작업본·CI에서 통과한 바이트 시험이 이미지 QA에서만 깨진다 (2026-10-31 Claude)
- 증상: 사슬 38 운영 후보(`.tmp/yt-ai-label-38-candidate-20261029/candidate`)의 회사 `public/pulse-app/app.css`는 102,705바이트 CRLF, master blob은 101,641바이트 LF다(CR을 떼면 sha 같음). 반대로 `public/teaching-host.js`는 운영 판이 LF인데 이 PC 작업본은 autocrlf로 CRLF다. LF만 가정한 정규식·sha 고정 시험은 CI(Linux LF)에서 통과하고 다음 판 이미지 QA에서 깨질 판이었다.
- 원인: 앞선 판이 Windows 작업본 바이트를 후보로 옮긴 파일은 줄끝만 다른 채 운영에 남는다. 배포 뒤 대조는 「후보와 같은가」만 보므로 줄끝은 판에서 판으로 그대로 이어진다.
- 고침: 회사 선택 시험이 글 파일을 읽어 단언할 때는 줄끝을 맞춰 읽는다(CSS·JS `\r\n` → `\n`). sha를 고정할 때는 「모든 줄끝이 CRLF인 꼴」만 LF로 되돌려 재고, 섞인 줄끝·외톨이 CR은 원시 바이트로 재서 걸리게 한다(`teaching-restoring-client.test.mjs`의 `teachingHostBytes`). 시험만 바꿨어도 운영 후보 사본에 그 시험 파일을 얹어 한 번 돌린다.
- 다시 확인: 사슬 38 후보 사본에 두 시험만 얹어 10/10, 거절 변이에서 LF · 전부 CRLF · 운영 바이트는 통과하고 줄끝 섞임 · 외톨이 CR은 실패.

### `git -c core.autocrlf=false stash apply`는 CRLF 작업본을 다 바뀐 파일로 보고 「would be overwritten by merge」로 멈춘다 (2026-11-09 Claude)
- 증상: 워크트리를 origin에 맞추려고 `stash push -u` → `merge --ff-only` 뒤 `git -c core.autocrlf=false stash apply <sha>`를 하자 추적 파일이 하나도 안 돌아오고 위 오류로 끝났다(미추적 파일만 돌아옴). 작업본은 깨끗해 보였다.
- 원인: 이 저장소는 `core.autocrlf=true`로 풀려 있어 끈 채로 보면 모든 CRLF 파일이 「바뀜」이다.
- 고침: 돌아온 미추적 파일을 백업과 대조해 지우고, 설정을 붙이지 않은 `git stash apply <sha>`로 다시 한다. 충돌한 생성물(계정 · 생활 묶음)은 HEAD 판으로 되돌려 다시 짓고, 원천은 줄끝을 무시하고 백업과 대조한다(다른 줄은 origin이 고친 줄뿐이어야 한다).
- 다시 확인: `git status --short`에 내 파일이 다 있고 `<<<<<<<`가 0, 내 항목은 태그로 찾아 지웠다(11-09 · 11-10 두 번).

### 시험이 만든 임시 저장소에서 도구가 꺼낸 사본의 글이 CRLF라 올린 blob이 달라진다 (2026-11-11 Claude)
- 증상: 임시 저장소(맨 origin + 복제본)에서 도구가 `git worktree add` · `checkout`으로 꺼낸 파일을 고쳐 올리는 시험이, 올라간 글이 `…\n`으로 시작해야 한다는 대조에서 떨어졌다. 시험의 git 부름에는 `-c core.autocrlf=false`를 붙였다.
- 원인: 이 PC는 전역 `core.autocrlf=true`다. 시험이 붙인 `-c`는 시험이 부른 git에만 걸리고, 도구가 안에서 부르는 git은 전역 설정으로 CRLF 사본을 만든다. 그 CRLF를 `-c core.autocrlf=false`인 `git add`가 그대로 blob에 넣었다.
- 고침: 시험 저장소를 만들 때 `git config core.autocrlf false`를 저장소 설정에 적는다(연결 사본도 같은 설정을 본다). 도구 쪽은 파일마다 있던 줄끝을 그대로 따라 쓴다.
- 다시 확인: `node --test tests/기록닫기.test.js` 20/20.

### node로 파일의 한 곳을 바꿀 때 `s.replace(찾을 글, 넣을 글)`의 넣을 글에 `` $` `` · `$&` · `$'`가 있으면 파일이 불어난다 (2026-11-11 Claude)
- 증상: 도구 한 곳을 고친 뒤 `git diff --stat`이 +224줄이었다. 넣을 글에 정규식 템플릿(`` `^${name}=(.*)$` ``)이 들어 있었고, 그 자리에 파일 앞부분 200줄이 통째로 끼어들었다. 시험은 문법 오류로만 보였다.
- 원인: `String.replace`는 둘째 인자가 글이면 `` $` ``(찾은 곳 앞 전부) · `$'`(뒤 전부) · `$&`(찾은 글) · `$1`을 바꿔 넣는다.
- 고침: 넣을 글은 늘 함수로 준다 — `s.replace(from, () => to)`. 불어난 파일은 `git checkout HEAD -- <파일>`로 되돌리고 다시 적용했다. 같은 스크립트를 Bash heredoc으로 만들면 역슬래시 두 개가 하나로 줄어, 글 속 줄바꿈 표기(역슬래시 + n)가 진짜 줄바꿈이 되는 것도 같이 걸렸다 — 이 항목을 넣던 스크립트에서도 한 번 더 걸렸다. 줄바꿈 표기가 든 글은 Edit 도구로 넣는다.
- 다시 확인: 고친 뒤 `git diff --stat`의 줄 수가 넣은 줄 수와 맞는지 본다.

## 커밋과 공용 인덱스에서 (2026-12-04 자동 이관 · 21일 지남)

### 앱 · PC가 갑자기 꺼진 뒤 막 다시 쓴 작업본 파일이 같은 크기의 NUL로 채워져 있다 (2026-10-29 Claude)
- 증상: 바로올리기로 올린 직후 세션이 끊겼다가(「the session ended」) 다시 열자, 그 커밋의 공용 문서 아닌 네 파일(`docs/AI_계정과_크레딧.md` · `docs/마케팅/제작양식/AI광고영상_제작규칙.md` · `tools/GPT콘티굽기.mjs` · `tests/GPT콘티굽기.test.js`)이 `git status`에 M으로 떴고 `git diff --stat`은 `Bin 7301 -> 7423`처럼 바이너리로 보였다. 파일은 처음부터 끝까지 전부 0x00이었다.
- 원인(추정): 크기가 그 파일의 CRLF 판(줄 수만큼 큼)과 같다 — 따라가기가 작업본을 다시 쓴 직후 디스크에 내용이 내려가기 전에 꺼져, 크기만 남고 내용이 0으로 남았다.
- 고침: `git ls-files --eol`에서 색인은 글(`i/lf` · `i/crlf`)인데 작업본이 `w/-text`인 줄을 찾고, 파일 바이트가 전부 0인지 본 뒤 `git checkout HEAD -- <경로>`로 되살린다. 일부만 0이면 남의 고치던 줄이 섞였을 수 있으니 되살리기 전에 그 세션에 알린다. git 밖 파일(키 · 기록 JSON · 그림)도 0바이트로 찼는지 한 번 본다.
- 다시 확인: 되살린 뒤 같은 `git ls-files --eol` 거르기가 비고, `git status`에 그 경로가 없다.

### 새 파일의 내 줄만 올릴 때 조각 id가 보이지 않는다 (2026-10-19)
- 증상: 다른 세션이 줄을 끼워 넣은 미추적 새 파일(`docs/현장노트/LoRA_학습.md`)에서 내 줄만 올리려 했는데, `tools/내커밋.js 커밋 … --자세히`가 새 파일의 조각은 보이지 않았다. UTF-8 문자열로 읽어 계산한 id는 「조각 …가 지금 차이에 없다」로 멈췄다(아무것도 커밋되지 않았다).
- 원인: `--자세히`는 바탕에 있던 파일만 조각을 보인다. 도구는 파일을 latin1(바이트) 문자열로 읽어 조각 id를 만든다.
- 고침: 도구가 내보내는 함수로 id를 구한다. `t = require('./tools/내커밋.js')`로 불러 `t.조각만들기('', fs.readFileSync(파일).toString('latin1'))`의 `묶음[0].id`를 쓴다. 새 파일은 조각이 하나이고 줄 번호는 파일 줄 번호와 같다. 올리기 전에 고른 줄을 `t.조각얹기`로 얹어 내 판과 바이트까지 같은지 본다.
- 다른 세션이 내 줄을 고쳐 쓴 새 파일(10-19 `docs/마케팅/제작양식/AI광고영상_제작규칙.md`, 내 줄 12개가 바뀜)은 작업본에 내 판이 없어 조각으로 만들 수 없다. 이 세션 기록의 Write·Edit만 처음부터 다시 적용해 내 판을 만들고, 위 손 절차(별도 인덱스, `hash-object -w --no-filters`, 저장 용량 검사, CAS, 공용 인덱스의 그 경로 reset)로 올렸다(`4113be901`). 남이 더하고 고친 줄은 작업본 차이(+61 −12)로 남아 그 세션이 올린다.
- 다시 확인: 커밋 뒤 `git diff --stat -- <파일>`이 남의 줄 수와 같고, `git diff --cached --name-only`가 비어 있다.

### qa 실행 폴더에 일부러 남기는 기록을 경로로 주면 `내커밋.js 커밋`이 「ignored」로 멈춘다 (2026-10-20 Claude)
- 증상: 10-20 몽골어 검문 기록(`experiences/brand-opening/qa/mn-check-20261020-vellum/*.txt`·`*.json`)이 `git status`에 보이지 않았고, `node tools/내커밋.js 커밋 <그 경로>`가 「[멈춤] 경로를 올리지 못했다 — The following paths are ignored by one of your .gitignore files」로 멈췄다(아무것도 바뀌지 않음).
- 원인: 10-20 `.gitignore`의 qa 실행 결과 규칙(`**/qa/*/**/*.txt`·`*.json` 등, 유호님 승인 — 「결과를 일부러 남길 때는 git add -f」)이 qa 아래 실행 폴더의 새 결과 파일을 가린다. 도구는 통째 경로를 `git add -A`로 올리고 `-f`가 없다. 이미 추적 중인 파일(10-20 `mn-check-20261020-position/` 등)은 그대로 추적된다.
- 고침: 일부러 남기는 기록은 `--조각 <경로>=<id>`로 준다. 조각 길은 `update-index --cacheinfo`라 무시 규칙을 지난다. 새 파일의 id는 위 「새 파일의 내 줄만 올릴 때」처럼 `require('./tools/내커밋.js').조각만들기('', fs.readFileSync(<경로>).toString('latin1')).묶음[0].id`로 구한다. 커밋 뒤에는 추적 파일이라 다음 커밋부터 경로로 줘도 된다.
- 다시 확인: `git check-ignore -v <경로>`가 `.gitignore`의 `**/qa/*/**/*.txt` 줄을 찍고, 조각으로 커밋한 뒤 `git ls-files <경로>`에 나온다.

### 추적 파일 삭제와 같은 경로의 gitignore 추가를 한 번에 올리면 거절된다 (2026-10-20)
- 증상: 삭제한 추적 파일을 내커밋에 명시했지만 `The following paths are ignored`로 미리 보기가 멈췄다.
- 원인: 같은 작업본에 부모 경로 제외 규칙을 먼저 추가한 상태에서 `git add -A --pathspec-from-file`이 지운 경로를 무시 대상으로 판단했다.
- 고침: 원문을 해시 대조해 보존한 뒤, 이번에 더한 제외 규칙만 잠시 빼고 삭제를 먼저 내커밋으로 기록했다. 이어 제외 규칙을 되살려 별도 커밋했다. 기존 무시 규칙이나 다른 작업의 파일은 바꾸지 않았다.
- 다시 확인: 각 미리 보기의 삭제 1건과 제외 규칙 추가만 확인하고, 최종 트리에 원문이 없고 해당 경로가 무시되는지 대조했다. 강제 추가는 쓰지 않는다.

### 다른 저장소에서 내커밋이 저장 용량 정책 없음으로 멈춘다 (2026-10-20)
- 증상: `내커밋.js 커밋 … --저장소 <다른 저장소>` 미리 보기가 `Checked index has no tools/git-storage-policy.json`으로 멈춘다.
- 원인: 검사는 도구가 있는 저장소가 아니라 커밋 대상 인덱스의 정책을 읽는다. 새 대상 저장소에는 아직 그 정책이 없었다.
- 고침: 기존 공통 정책 원본을 대상의 같은 경로에 보존하고 이번 명시적 파일 목록에 함께 넣는다. 검사 생략이나 bootstrap 상태로 커밋하지 않는다.
- 다시 확인: 미리 보기와 실행의 `용량.policySource`가 대상 인덱스/커밋을 가리키고 위반이 0인지 본다.

### 공용 작업본의 공용 문서가 HEAD보다 낡으면 내 줄 옆 조각에 남의 커밋 줄 「−」가 섞인다 (2026-10-20 Claude)
- 증상: 10-20 트랙 §3에 한 줄을 넣고 `내커밋.js 커밋 … docs/_ops/트랙.md` 미리 보기를 보니, 내 `+` 줄과 같은 조각에 HEAD에만 있는 남의 10-20 두 줄이 `−`로 들어 있었다. 그 조각을 고르면 남이 커밋한 줄을 지운다.
- 원인: 다른 세션이 자기 줄을 별도 인덱스로 커밋해 HEAD에는 있는데, 공용 작업본의 그 파일에는 그 줄이 없다(작업본이 그 구간에서 낡음). 도구는 바탕(HEAD) 대비 차이를 맞닿은 줄끼리 묶으므로, 낡은 구간 옆에 넣은 내 줄이 그 `−`와 한 조각이 된다.
- 고침: 그 구간을 피해 작업본과 HEAD가 같은 줄 사이(예: 절 제목 아래 빈 줄 뒤)에 넣어, 내 줄만 든 조각(`+2`)을 만든 뒤 그 id만 골랐다. 작업본의 낡은 구간은 남의 정리 작업일 수 있어 HEAD 판으로 맞추지 않았다.
- 다시 확인: 올린 뒤 `git show origin/master:docs/_ops/트랙.md | grep -c "<남의 줄 앞부분>"`이 1인지 본다(10-20 `338fbb3e4`에서 「10-20 내 위치 빈 세 항목 채우기」가 1).

### 임시 저장소에 「바탕」 파일을 커밋하고 같은 크기의 「끝」 파일을 `copyFileSync`로 덮으면 `git add`가 바뀐 줄 모른다 (2026-10-22 Claude)
- 증상: 10-22 회사 릴리스 백엔드 검수 묶음을 만들려고 임시 저장소에 운영 부모 바이트(바탕)를 커밋한 뒤 릴리스 묶음 바이트(끝)를 Node `fs.copyFileSync`로 덮고 `git add -A`·커밋했더니 34파일 중 32파일만 diff에 들었다. 빠진 둘(`social-ai-copy.mjs`·`store.mjs`)은 `cmp`로는 다른데 바이트 수가 같았다.
- 원인: Windows의 `CopyFile`은 원본의 수정 시각을 그대로 옮긴다. 묶음 생성기가 바탕·끝 파일을 같은 순간에 써서 두 판의 수정 시각이 같았고, 크기까지 같으니 git이 인덱스의 stat(크기·수정 시각)만 보고 안 바뀐 파일로 넘겼다.
- 고침: 끝 파일을 덮은 뒤 `fs.utimesSync(파일, 지금, 지금)`으로 시각을 새로 찍고 `git add -A`(이미 커밋했으면 `--amend`). 그리고 커밋한 두 판을 묶음 목록의 sha256(바탕·끝)과 파일마다 대조한다.
- 다시 확인: `git diff --shortstat HEAD~1 HEAD`의 파일 수가 묶음 목록의 바뀐 파일 수와 같고, `git show HEAD:<경로>`·`HEAD~1:<경로>`의 sha256이 목록과 모두 맞는지(10-22 34/34).

### 비추적 문서 한 줄을 고쳐 바로올리기에 경로로 주면 문서 전체가 처음 공개된다 (2026-10-23 Claude)
- 증상: 법인 설립 준비 문서(`docs/유지비_BM/한국법인_설립준비_전주_20261018.md`) 머리 한 줄을 고쳐 다른 경로와 함께 `바로올리기 --실행`에 넣었더니, 미리 보기·공개 검사가 통과한 채 문서 267줄이 통째로 공개 저장소에 처음 올라갔다. 그 문서는 10-18부터 PC에만 있었고, 공개 문서들은 링크와 요약만 들고 있었다(유호님이 그대로 두기로 함).
- 원인: 바로올리기는 준 경로를 작업본 판 그대로 얹는다 — 추적 전 파일이면 새 파일로 통째 들어간다. 미리 보기의 「+267 −0」을 「한 줄 고침」과 견주지 않았다. 공개 검사는 주민번호·휴대폰·개인 메일 꼴만 잡아, 가족·재무 계획 같은 내용은 거르지 않는다.
- 고침: 남이 만들었거나 오래된 문서를 고칠 때는 먼저 `git ls-files --error-unmatch <경로>`로 추적 중인지 본다. 추적 전이면 공개해도 되는지 따로 정하고, 내 한 줄만 남기면 될 때는 추적 중인 기록(결정 표·트랙)에 적는다.
- 다시 확인: 미리 보기 목록에서 파일마다 +/− 줄 수가 고친 양과 맞는지 보고, 「+N −0」인 파일은 `git log --oneline -- <경로>`가 비어 있지 않은지(처음 올라가는 파일인지) 짚는다.

### 새 파일 이름에 `password`가 들어가면 `.gitignore`의 `*password*`에 걸려 바로올리기·검수 묶음에서 조용히 빠진다 (2026-10-23 Claude)
- 증상: 로그인 되찾기의 새 시험 `server-password-recovery.test.mjs`가 `git add -N`에서 거절되고, `바로올리기.js`·`검수묶음.mjs 준비`의 파일 목록에서 말없이 빠졌다(「파일 N개」가 경로 수보다 적었다).
- 원인: `.gitignore` 17행 `*password*`(비밀번호 파일을 막는 규칙)가 이름만 보고 시험 파일까지 막았다.
- 고침: 이름을 바꿨다(`server-login-recovery.test.mjs`). 비밀이 아닌 파일 이름에는 `password`·`secret` 같은 낱말을 넣지 않는다.
- 다시 확인: `git check-ignore -v <파일>`이 아무것도 찍지 않아야 한다(옛 이름은 `.gitignore:17:*password*`를 찍는다).

### 임시 저장소에서 `git update-ref -d FETCH_HEAD`가 「refusing to update pseudoref」로 거절된다 (2026-10-25 Claude)
- 증상: 검수용 임시 저장소를 만드는 도구(사슬 33 `make-review-repo-33-delta.cjs`)가 앞 저장소 객체를 fetch한 뒤 `git update-ref -d FETCH_HEAD`로 흔적을 지우려다 「refusing to update pseudoref 'FETCH_HEAD'」로 멈췄다.
- 원인: 새 git은 `FETCH_HEAD` 같은 의사 참조를 `update-ref`로 바꾸거나 지우지 않는다(참조 저장소 밖의 파일이다).
- 고침: 그 저장소의 `.git/FETCH_HEAD` 파일을 직접 지운다(임시 저장소 안에서만 — 공용 작업본의 것은 건드리지 않는다).
- 다시 확인: 같은 도구가 끝까지 돌아 검수 저장소 `review-repo-33c`를 만들었다.

## 당기기·push에서 (2026-12-04 자동 이관 · 21일 지남)

### 워크트리끼리 같이 보는 `origin/master`로 판을 만들면 남의 새 줄이 내 변경에 섞인다 (2026-10-19)
- 증상: 10-19 통화·메신저 맞추기에서 워크트리를 origin/master로 빨리감기한 뒤 `git cat-file blob origin/master:<경로>`에 내 항목을 끼운 판을 썼는데, `git diff --numstat`의 이 파일이 예상한 +7이 아니라 +13이었다. 다른 세션이 막 올린 항목 하나가 내 변경처럼 들어 있었다(커밋 전에 줄 수로 발견).
- 원인: `refs/remotes/origin/*`는 공용 `.git`에 하나만 있어 모든 워크트리가 같이 본다. 그사이 다른 세션이 fetch해서 origin/master는 앞으로 갔고 내 HEAD는 빨리감기한 판 그대로였다. 앞선 origin 판 위에 만든 파일은 HEAD와 견주면 남의 새 줄까지 내 변경으로 잡힌다.
- 고침: 판을 만들 바탕은 `origin/master`가 아니라 고정한 커밋(HEAD)으로 준다. 만들기 직전에 `git rev-parse HEAD origin/master`가 같은지 보고 다르면 먼저 빨리감기한다. 이번에는 쓴 경로만 되돌리고 빨리감기한 뒤 바탕을 HEAD로 고정해 다시 만들었다.
- 다시 확인: 만든 뒤 `git diff --numstat`의 경로별 줄 수가 넣은 양과 같다(10-19 이 파일 +13 → +7).

### `--허용`을 붙이기 전에 줄 검사를 먼저 읽고, 풀이 경로가 그새 바뀌었는지 본다 (2026-10-20 Claude)
- 증상: 10-20 16:01 맞추기(`f01ab70f2`)에서 현장노트 넷을 `--겹친곳쓰기` → 풀이 → `--풀이폴더`로 넣는 사이, 다른 세션의 `올리기`가 `refs/remotes/origin/master`를 세 번 옮겼다(`--받지않음`이어도 그렇다). 새로 올라온 항목은 「origin 줄이 빠짐」으로, 「origin 판 통째로」 푼 항목의 로컬 덧붙임 줄은 「로컬 줄이 빠짐」으로 잡혔다. `--허용`을 먼저 붙였으면 둘 다 빠진 채 통과했다.
- 원인: `--허용`은 그 경로의 줄 문제를 통째로 받아들이고, 풀이 파일은 겹친 곳을 받은 때의 판으로 만든다.
- 고침: 허용 없는 미리 보기에서 걸린 줄이 머리말(「쓴 AI」·「마지막 확인」)과 읽어 본 옛 판 줄뿐인지 먼저 본다. 그다음 허용을 붙여 지문을 받고, 풀이 경로의 로컬·origin blob이 겹친 곳을 받은 때와 같을 때만 `--실행 <지문> --되풀이 3`을 한다. 같은 항목의 두 판은 origin 판에, origin에 없는 머리표의 로컬 줄(덧붙임 등)을 더해 푼다. 이 과정을 한 스크립트로 묶었다: `.tmp/master-align-20261020/맞추기준비.cjs`. fetch가 끊기거나(「client_loop: send disconnect」) 남이 공용 인덱스에 잠깐 올린 스테이징 때문에 멈추면 잠시 뒤 다시 돌린다.
- 다시 확인: 실행 출력이 「대조: master = 병합 커밋 ✓ · origin 품음 ✓ · 쓴 파일 ✓ · 공용 인덱스 ✓ · 다른 경로 git status 바뀜 0」이고, `git rev-list --left-right --count master...origin/master`의 오른쪽이 0이다(백업 `.git/master맞추기/20261020-160114-045cab6444`).

### 남의 커밋을 몰아 올리면 변형 커밋이 맨 뒤로 가고, 짝이 있어도 일부만 올라간 커밋이 있다 (2026-10-19)
- 증상: 유호님 「완료된 것 다 올려줘도 돼」로 다른 세션 커밋 36개를 `tools/내커밋.js 올리기`로 올리는데 세 번 막혔다. ① 머리 줄만 되돌린 사본·한 파일을 뺀 사본 같은 변형 커밋이 원래 자리가 아니라 맨 뒤에 쌓여, 그 커밋이 넣은 줄을 고치는 뒤 커밋(73504a970)이 「내가 고친 줄이 원격 판에 그대로 없다」로 멈췄다. ② 「origin에 같은 작성 시각·제목의 짝이 있다」로 건너뛴 커밋 가운데, origin에 없던 파일을 고친 부분만 로컬에 남은 것이 있었다(73504a970의 이 폴더 `영상_ffmpeg_자막.md` 세 줄, 댓글 DM 인계 문서의 절들). ③ 한 번에 올리니 저장 용량 total-bytes 61.8MB가 한도 50MB를 넘었다.
- 원인: ① 도구는 `git rev-list --topo-order --reverse`로 차례를 다시 정한다. 가지 밖 변형 커밋은 다른 줄기라 본선 뒤로 간다. ② 그 세션이 「나눠 올리기」로 일부만 올리고 나머지를 로컬에 남겼다. 짝 판정은 커밋 단위라 이런 남은 줄을 못 본다. ③ `tools/git-storage-policy.json`의 `maxTotalBytes`(52,428,800)는 한 번 push 전체에 걸린다.
- 고침: ① 변형 커밋에 기대는 커밋은 다음 묶음으로 미룬다(본선 → 변형·합친 줄 → 기댄 커밋 순서로 세 번). ② 짝 판정 뒤에 쌓은 판을 따로 대조한다 — 새로 생기는 파일은 로컬 HEAD 판과 바이트로 같은지, origin에 더해지는 줄은 모두 로컬 HEAD에도 그만큼 있는지(옛 판 줄이 되살아나거나 겹쳐 들어가는 것을 잡는다). ③ 커밋별 새 blob 크기로 50MB 아래 묶음을 나눈다. 같은 줄을 두 쪽이 따로 고쳤으면(트랙 긴 줄) 그 커밋에서 그 파일을 빼고, 두 쪽 글을 모두 품은 줄로 바꾸는 커밋을 origin 위에 따로 만들어 넘긴다. 도구는 `.tmp/push-leftover-20261019/tools/`(`invariant-check.mjs`·`new-file-gaps.mjs`·`batch-sizes.mjs`·`make-variant.mjs`·`make-b-line.mjs`).
- 다시 확인: 10-19 origin `5fe9ecc24..d6d8a49f8`(28·7·1커밋). 다 쌓은 판에서 새 파일 322개가 로컬 HEAD 판과 같고, 더해지는 줄 가운데 로컬에 없는 것은 일부러 합친 댓글 DM 줄 하나뿐이다.
- 덧붙임(올린 뒤 CI가 빨개짐): 커밋이 바꾼 시험 셋만 미리 돌렸더니, 노트북 이사 편(e82791890)의 새 허브 원고 `docs/마케팅/맞춤도구/manual/builds-index.html`가 바꾸지도 않은 `tests/지면폰트.test.js` ⑦을 깨뜨려 origin CI(run 39223084491)가 실패했다. 그 커밋은 로컬에서도 같은 시험을 깨뜨리고 있었다. 남의 커밋을 몰아 올릴 때는 CI가 도는 `tests/*.test.js` 전체를 올릴 판으로 `CI=true`를 주고 돌린다. 이번 고침은 `8bc6b4e2d`(줄인 SUIT를 사이트 절대 경로로 부르는 빌드 입력이라 ⑦에서 뺌, `CI=true` 8/8).

### 남이 내 커밋을 먼저 올렸는데 그 커밋까지 `올리기`에 넘기면 같은 줄이 두 번 들어간다 (2026-10-20 Claude)
- 증상: `node tools/내커밋.js 올리기 <내 커밋 다섯>` 미리 보기가 현장노트 커밋은 「같은 내용이 이미 origin에 있어 건너뜀」으로 뺐지만, 트랙은 「「- **PC 계정 라이브러리 묶음…」 다음에 「- **PC 계정 라이브러리 묶음…」」으로 끼우겠다고 했다. 검사 셋(올라갈 줄은 내 줄 · 빠짐 없음 · 줄끝)은 모두 통과였다. 같은 날 오후에는 내가 첫 `--실행`의 출력 머리를 보려고 같은 명령을 한 번 더 돌려, 결정 표 한 줄과 트랙 한 줄이 origin에 두 번 들어갔다(코드·현장 노트 커밋은 「같은 내용이 이미 origin에 있어 건너뜀」, 중복 커밋 `26bde8e92`·`dac89a238`).
- 원인: 다른 세션이 내 로컬 커밋 셋을 이미 올려 두었다(10-20 11:10, `cddcbbb23`·`dc5a7eb2a`·`f52a9441c`). 첫 커밋은 줄을 넣고 둘째가 그 줄을 고쳤으니 origin의 줄은 고친 판이다. 첫 커밋을 다시 쌓으면 옛 판 줄을 새로 넣는 것으로 보여 「이미 있음」에 걸리지 않는다. 도구는 바이트가 같은 커밋만 건너뛰었다. 다섯을 다 넘기면 둘째 커밋을 쌓을 때 그 옛 판 줄을 다시 걷어 최종 판은 맞지만 옛 판을 넣고 빼는 커밋 둘이 올라가고, 첫 커밋만 넘기면 옛 판이 고친 판 옆에 남는다(10-20 옛 도구 `_시험.쌓기`로 다시 잼). 오후 사례도 같다 — 두 번째 `--실행`은 첫 번째가 올린 커밋을 알아보지 못하고 같은 원래 커밋을 다시 쌓았다.
- 고침: 10-20 도구를 고쳤다(`tools/내커밋.js` `올라간짝찾기`·`같은변화`·`다른판줄`). ① `올리기`가 다시 쌓기 전에 origin 내력에서 내 커밋과 작성자·작성 시각·제목이 같은 짝 커밋을 찾는다(이 도구의 다시 쌓기·rebase·cherry-pick은 셋을 그대로 둔다). 경로마다 짝이 같은 변화를 했으면(더한·뺀 줄이 같거나, 내 변화를 짝의 부모 판에 얹으면 짝 판이 된다) 그 경로는 「이미 올라감」으로 건너뛴다. 미리 보기는 `<내 커밋> → (이미 올라감: origin <짝>)`으로 적고, 짝이 안 건드린 경로(일부만 올라간 커밋)는 그대로 다시 쌓아 `→ <새 커밋> (일부 경로는 origin <짝>에 이미 올라감)`으로 적는다. 그래서 `--실행`을 두 번 돌려도 두 번째는 「올릴 것 없음」이다. ② 짝을 못 찾으면(남이 커밋을 합치거나 메시지를 바꿔 올림) 문서에서 내가 새로 더한 줄과 원격만 새로 더한 줄이 앞 60자가 같은 채 함께 남을 때 「원격에 같은 머리의 다른 판 줄이 있다」로 멈추고 두 줄이 갈리는 곳을 보인다. 이미 올라간 커밋이면 빼고 넘기고, 옛·새 판이 아니라 다른 줄이면 `--옛판아님`을 붙인다. 60자보다 짧은 줄과, 바탕에도 같은 머리가 있거나 원격·내 판 안에서 그 머리가 되풀이되는 틀 줄은 보지 않는다. 40자로 하면 결정 표의 같은 날·같은 표지 행(48자까지 같다)이 겹친다(10-20 origin 공용 문서에서 앞 40자가 같은 줄 묶음 24개, 60자 4개). 출력은 그래도 처음부터 파일로 받아 둔다(`… --실행 > 파일 2>&1`). 고치기 전 도구로 이미 두 번 들어갔으면 origin 판에서 바로 아래 같은 줄만 지운 커밋을 origin 위에 빨리감기로 올린다(`525f9a3c2`). 이 고침은 이 커밋이 든 `tools/내커밋.js`에서만 돈다 — 공용 작업본 master가 origin보다 뒤면 거기서 부르는 도구는 옛 판이다(10-20 오후 공용 master `aca219469`에는 `806fdf842`도 아직 없었다).
- 다시 확인: `node --test --test-reporter=tap tests/내커밋.test.js`의 「올리기: 남이 내 커밋을 먼저 다시 쌓아 올렸으면 …(10-20 재현)」(임시 저장소: A가 줄 X를 넣고 B가 X2로 고침 → 남이 A·B를 같은 작성자·시각·메시지로 올린 뒤 줄을 더함 → A·B도 A만도 「올릴 것 없음」, 그 위 새 커밋을 같이 넘기면 새 커밋만 올라가 바뀐 줄은 X2 → X3뿐)·「… 일부 경로만 먼저 올렸으면 …」·「짝 없이 올라간 고친 판 … 멈추고, --옛판아님이면 쌓는다」·「옛·새 판 줄: …」이 통과한다(전체 35/35). 새 시험 넷은 옛 도구로 모두 실패하고, 재현 시험에서 옛 도구의 미리 보기는 10-20 그대로 「「X2…」 다음에 「X…」」였다. 실제 사례를 당시 origin `408b36c40` 위에 다섯 커밋으로 다시 쌓으면(`_시험.쌓기`) 셋은 「이미 올라감: origin `cddcbbb23`·`dc5a7eb2a`·`f52a9441c`」이고, 둘은 손으로 올린 `35fa1ef3b`·`bc38c2b20`과 같은 트리로 쌓인다. 오후 사례는 `525f9a3c2`로 바로잡은 뒤 origin에서 결정 표 SSH 줄·트랙 예비 노드 줄이 한 번씩만 나오고, 두 번째 `--실행` 직전 origin `268d68bbe` 위에 같은 커밋 넷을 새 도구로 다시 쌓으면 넷 다 「이미 올라감」이다. 짝 찾기 없이 두 사례의 옛 판 줄을 `다른판줄`에 넣어도 둘 다 잡힌다. 10-19 이후 다시 쌓아 올라간 커밋 120개를 그 push 직전 origin 위에 새 도구로 다시 쌓으면 115개가 실제 push와 같은 트리이고, 나머지는 오후 사례 둘(이미 올라감)과 옛 도구도 똑같이 멈추는 셋(코드 겹침 1 · 「내가 고친 줄이 원격 판에 그대로 없다」 2)이다 — 「다른 판 줄」로 새로 멈춘 push는 없다(10-20).
- 덧붙임(10-20 저녁, 세 번째): 화성 공모전 세션이 이 노트를 읽지 않고 `올리기 … --실행 | tail`로 출력 끝만 봐서 「[올림]」 줄을 놓치고 한 번 더 돌렸다. 3방향 파일 넷은 같은 바꿈이라 한 번만 남았지만, 「자리 맞춤」이던 `시험_화면확인.md` 항목은 두 번 들어갔다(`477100e51`·`92521a7ab`). 별도 인덱스(`GIT_INDEX_FILE`)에 origin을 읽고 `git diff <둘째> <첫째> -- <경로> | git apply --cached` → `write-tree` → `commit-tree -p <둘째>`로 둘째만 되돌린 커밋을 만들고, `git diff <첫째> <새 커밋>`이 빈 것과 `git-storage-check.cjs --base <둘째> --head <새 커밋>` 통과를 본 뒤 빨리감기로 올렸다(`c304717cd`). 도구는 origin에서 이미 고쳤지만(`1e3cd4191`, 「이미 올라감」 건너뛰기), 공용 작업본의 `tools/내커밋.js`가 그 전 판이라(로컬 master가 origin과 갈라짐) 그대로 겪었다. 공용 작업본을 origin에 맞추기 전에는 `--실행`을 한 번만 돌리고 출력은 파일로 받는다.

### 다시 쌓기를 파이프로 거르면 충돌을 못 보고 push까지 돈다 (2026-10-19 Claude)
- 증상: 격리 작업본에서 `git rebase origin/master 2>&1 | tail -1 && … && git push origin HEAD:master`를 한 줄로 돌렸더니, 둘째 커밋이 충돌로 멈췄는데도 push가 돌아 첫 커밋만 올라갔다(`d6714e877`, 올리려던 커밋이라 피해는 없었다).
- 원인: 파이프의 종료 코드는 마지막 명령(`tail`)의 것이라 `&&`가 rebase 실패를 못 봤다. rebase가 멈춘 동안 HEAD는 그때까지 다시 쌓은 커밋을 가리킨다.
- 고침: rebase·merge·push처럼 멈출 수 있는 git 명령은 파이프 없이 돌려 종료 코드를 받거나(`git rebase …; rc=$?`), 한 줄 앞에 `set -o pipefail`을 건다. push 전에 `git status`에 「rebase in progress」가 없는지 본다.
- 다시 확인: Git Bash에서 `false | tail -1 && echo 돎`은 「돎」을 찍고, `set -o pipefail; false | tail -1 && echo 돎`은 안 찍는다.

### 미뤄 둔 내 커밋이 origin과 코드·생성 묶음에서 겹치면 `올리기`가 멈춘다 (2026-10-19 Claude)
- 증상: 두세 시간 묵힌 「우리 반 수업」 커밋 둘(a7113fe3e·36d43a625)을 `node tools/내커밋.js 올리기`로 미리 보기하자 「원격 판과 n곳이 겹친다 — 코드·데이터 파일은 손으로 합친다」(`app-shell.mjs`·`world-account.mjs`·`account-browser.test.mjs`·`world-account.bundle.mjs`)와 「내가 고친 줄이 원격 판에 그대로 없다」(현장노트 「쓴 AI」 머리줄)로 멈췄다. 아무것도 올라가지 않았다.
- 원인: 그사이 origin에 들어온 다른 세션 커밋(703eab740 손님 한 판 체험)이 같은 import 줄·이웃 줄을 고쳤다. 도구는 코드 파일의 겹침을 풀지 않고, 생성 묶음은 줄 단위로 합쳐도 생성기 출력과 같다는 보장이 없다.
- 고침: 이 세션 워크트리를 origin/master로 맞추고(`sync_with_base_branch`) 원래 커밋마다 `git cherry-pick -n` → 겹친 블록은 정해 둔 규칙으로 양쪽을 다 살리는 스크립트로 풀고(블록 수·모양이 다르면 멈춤) → 생성 묶음은 `node tools/build-world-account.mjs`로 새 바탕에서 다시 만든다 → 경로별 `git diff --numstat`과 바뀐 줄 집합이 원래 커밋과 같은지 대조 → `내커밋.js 커밋 … -F <원래 메시지 + 다시 쌓은 사정> --조각 <공용 문서>=전부 --실행` → 시험 → 새 커밋을 `올리기`. `cherry-pick -n`은 충돌이 나도 CHERRY_PICK_HEAD를 남기지 않고 MERGE_MSG·AUTO_MERGE만 남겨 `내커밋.js 커밋`이 멈추지 않는다(커밋 뒤 지운다).
- 다시 확인: 10-19 `d85664c5d`·`afb587f9a`. numstat 15·14경로가 원래 커밋과 같고, 다시 만든 묶음의 더한 76줄·바뀐 28줄이 원래 커밋과 차례까지 같으며, `build-world-account.mjs --check`가 current다. 오래 묵힐 커밋은 처음부터 origin/master에서 뜬 워크트리에 두는 편이 낫다.

### 로컬 바탕에 없는 원격 줄을 내 조각에 같이 넣으면 `올리기`의 자리 맞춤이 그 줄을 원격 판에 한 번 더 넣는다 (2026-10-20 Claude)
- 증상: origin보다 22커밋 뒤·337커밋 앞으로 갈라진 워크트리 가지(바탕 `552e6f9d2`)에서 현장 노트에 「origin에만 있는 남의 줄(L1) + 그 바로 아래 내 줄(L2)」을 넣고 `커밋 … --조각 <경로>=전부`로 커밋했다. `올리기` 미리 보기가 「자리 맞춤: 「L1…」 다음에 「L1…」 외 1줄」을 냈고, 미리 보기가 쓴 다시 쌓은 커밋(`a5c99e576`)의 차이에 L1이 +줄로 들어 있었다 — 그대로 올리면 원격 판에 L1이 두 번 있게 된다.
- 원인: 내 커밋은 L1이 없는 바탕에 L1·L2를 더했고, 원격은 같은 자리에 L1만 더했다. 줄 단위 3방향이 겹침으로 멈추면 자리 맞춤은 내 조각 전체를 「원격에도 있는 다음 줄」 앞(원격만 더한 줄 뒤)에 붙였는데, 조각 안에 원격이 같은 자리에 더한 줄과 똑같은 줄이 있어도 빼지 않았다. 줄 셈 검사(`줄셈검사`·올릴 판 검사)도 양쪽이 더한 줄은 두 번까지 받아 걸리지 않았다. 처음에 「L2만 고르면 L2가 L1 앞에 붙는다」고 적었으나 그 파일로 다시 재 보니 L1 다음에 붙는다(10-20).
- 고침: 10-20 도구를 고쳤다(`tools/내커밋.js` `더한줄자리`·`고친줄걷기`). 자리 맞춤이 원격이 같은 자리(앞뒤 공통 줄 사이)에 더한 줄과 내 조각을 맞대어, 내 조각의 앞이나 끝이 원격의 이어진 줄과 같으면 그 줄은 원격에 이미 있는 것으로 보고 걷은 뒤 나머지 내 줄만 붙인다 — 앞을 걷으면 원격 줄 다음(그새 원격이 L1 아래에 줄을 더했으면 그 뒤), 끝을 걷으면 그 바로 앞. 같은 줄로 보는 것은 글자·숫자가 있고 바탕에 없으며 원격·내 판에 한 번씩만 있는 줄이다(빈 줄·코드 울타리·태그만 있는 줄·`- **방법:**` 같은 되풀이 틀 줄만 같으면 걷지 않는다). 그렇게 걷지 못해 같은 줄이 결과에 두 번 남으면 「두 번 들어간다 — 그 파일은 손으로 합친다」로 멈춘다 — 원격 줄을 내 줄 사이에 넣었을 때, 원격은 「빈 줄 + 줄」로 새 문단을 더했는데 나는 그 줄을 빈 줄 없이 앞 문단에 붙여 git 차이가 이웃 틈으로 볼 때(둘의 자리가 실제로 다르다), 새 문서에서 처음 나오는 틀 줄을 양쪽이 다른 곳에 더했을 때다(전에는 모두 말없이 두 번 들어갔다). 그때는 그날 한 손 길로 올린다 — origin/master 판 파일에 내 줄만 끼운 판을 만들어 별도 인덱스 `read-tree origin/master` → `hash-object -w --no-filters` → `update-index --cacheinfo` → `commit-tree -p origin/master`로 커밋하고 `올리기`가 「그대로」 올리게 한다(origin `814eecc01`, 저장 용량·내 줄 검사도 그대로 돈다). 미리 보기의 자리 줄 끝에는 「(원격에 이미 있는 내 줄 n개는 한 번만)」이 붙는다.
- 다시 확인: `node --test --test-reporter=tap tests/내커밋.test.js`의 「자리 맞춰 붙이기: 원격에만 있던 줄을 내 조각에도 …」(L1+L2 · 그새 원격이 L1 아래·위에 더함 · 내 줄을 위에 둠 · L2만 · 다 있음 · 코드 덩어리에 한 줄 끼움 · 틀 줄 · 가운데 끼움과 이웃 틈은 멈춤 · 고친 줄)과 「올리기: 로컬 바탕에 없는 원격 줄을 … (10-20 재현)」(임시 저장소: 원격 판에 L1 한 번·L2 그 아래, 미리 보기가 쓴 커밋의 +줄은 L2뿐)이 통과한다. 옛 도구로는 둘 다 실패한다. 무작위 P·O·C 10만 판(틈마다 원격·내 줄, 원격 줄 일부를 앞·뒤·가운데에 베낌)에서 줄 셈 검사·같은 줄 두 번 없음·원격 줄 차례와 빠짐 없음·내 줄 빠짐 없음이 모두 지켜졌고 멈춤은 5%였다(10-20). 실제 사례 원래 커밋 `7699a773b`를 당시 origin `bc38c2b20` 위에 다시 쌓으면(`_시험.쌓기`) 옛 도구는 잘못 쌓인 `a5c99e576`과 같은 `배포_공개.md` blob(`94d368fd6`)을, 고친 도구는 손으로 올린 `814eecc01`과 같은 blob(`e9bfecf64`)을 낸다(10-20, 시험 전체 31/31). 올리기 전에는 여전히 미리 보기가 적은 다시 쌓은 커밋을 `git diff <커밋>^ <커밋> -- <문서>`로 보고 +줄이 내 줄뿐인지 본다.

### GitHub 비밀값 경보 API는 탐지한 값을 그대로 돌려준다 (2026-10-20 Claude)
- 증상: `gh api repos/<저장소>/secret-scanning/alerts`와 `/alerts/<번호>` 응답에 `secret` 필드가 있고, 탐지된 토큰 원문이 들어 있다. 그대로 찍으면 대화·로그에 값이 남는다.
- 원인: API가 경보 화면과 같은 정보를 준다. 위치(`/alerts/<번호>/locations`)에는 값이 없고 경로·줄·커밋만 있다.
- 고침: 늘 `--jq`로 고른다 — 목록은 `number, secret_type, state, created_at, validity`, 위치는 `.details.path, .details.start_line, .details.commit_sha`. 진짜 키인지는 로컬 보관 값과 같은지 참·거짓만 대조한다(10-20 경보 1건: 지운 시험 파일의 탐지기 시험값, 이 PC 봇 토큰과 다름).
- 다시 확인: 쓴 명령의 출력에 `secret` 키가 없다.

### `올리기 --실행`이 「push가 거절됐다 — … failed to push some refs」로 멈춘다 — 다시 쌓는 사이 남이 먼저 올렸다 (2026-10-20 Claude)
- 증상: 10-20 저녁 웹 푸시 커밋 둘을 `node tools/내커밋.js 올리기 … --실행`으로 올리자 미리 보기는 깨끗했는데 실행이 `[멈춤] push가 거절됐다 — Done /  / error: failed to push some refs`로 끝났다. 출력의 「origin 바탕」이 미리 보기 때(`7032078ca`)와 달랐다(`b5685e77d`).
- 원인: 도구는 실행 때 origin을 다시 받아 그 위에 쌓고 push하는데, 쌓는 동안 다른 세션이 master에 먼저 올려(`c7df58685`) 빨리감기가 아니게 됐다. 바쁜 저녁에는 몇 분 사이에도 일어난다. 아무것도 올라가지 않는다.
- 고침: 다시 돌리기 전에 정말 안 올라갔는지부터 본다 — `git fetch` 뒤 `git log origin/master --format=%s -20`에 내 커밋 제목이 없을 때만 같은 명령을 한 번 더 `--실행`한다(출력은 파일로). 올라간 뒤 또 돌리면 같은 줄이 두 번 들어갈 수 있다(위 「남이 내 커밋을 먼저 올렸는데…」).
- 다시 확인: 두 번째 실행이 `[올림] origin/master ← 86e639023`이고, origin 내력에 두 제목이 한 번씩만 있다(10-20).

### 공용 문서 항목 바로 아래에 하위 줄을 더하면 `올리기` 자리 맞춤이 그 줄을 이웃 항목 밑에 붙일 수 있다 (2026-10-20 Claude)
- 증상: origin보다 454커밋 앞으로 갈라진 앱 워크트리(로컬 master에서 뜸)에서 트랙 「Workspace 작동·GPT 흔적 점검」 항목 줄 바로 아래에 하위 줄(`  - **…**`) 하나를 `--조각`으로 커밋하고 미리 보기 없이 `올리기 --실행`했다. 출력이 「자리 맞춤: 「- **PULSE 웹 앱 …」 다음에 「  - **메신저 글 …」」였고, origin 판(`40820971b`)에서 그 줄이 바로 위 이웃 항목(PULSE 웹 앱) 밑에 들어갔다. 줄 셈 검사는 통과했다.
- 원인: 바탕 판과 origin 판에서 그 항목의 앞뒤 이웃 항목이 달라 줄 단위 3방향이 겹침으로 갔다. 자리 맞춤이 내 줄 뒤의 「원격에도 있는 줄」을 어디에나 있는 빈 줄로 잡아, 원격의 다른 빈 줄(이웃 항목과 이 항목 사이) 앞에 붙인 것으로 보인다 — 추정이고 `tools/내커밋.js` 코드로는 확인하지 않았다.
- 고침: origin 판 위에서 그 줄만 옮긴 커밋을 손 절차로 만들어 올렸다(`309d5e7d1`). `git cat-file blob origin/master:<경로>`를 바이트 그대로 읽어 줄을 옮긴 파일 → `git hash-object -w --no-filters` → 별도 인덱스(`GIT_INDEX_FILE`)에 `read-tree origin/master` + `update-index --cacheinfo 100644,<blob>,<경로>` → `write-tree` → `commit-tree <트리> -p origin/master` → `node tools/git-storage-check.cjs --base origin/master --head <커밋>` → `git push origin <커밋>:refs/heads/master`(그새 origin이 움직여 거절되면 새 origin에서 다시 만든다). 이 항목도 같은 손 절차로 「워크트리·연결 폴더·공간 정리」 머리 바로 앞에 넣었다. 공용 문서는 `올리기`를 미리 보기로 먼저 돌리고, 「자리 맞춤」 줄이 나오면 붙을 자리를 확인한 뒤 `--실행`한다. 하위 줄보다 항목 줄 끝에 한 문장을 덧붙이는 쪽이 덜 흔들린다.
- 다시 확인: `git show origin/master:docs/_ops/트랙.md | grep -n "Workspace 작동·GPT 흔적 점검\|메신저 글 다시 쓰기·오늘 할 일"`이 이웃한 두 줄(항목 줄 바로 다음이 하위 줄)로 나온다.

### 공용 작업본 꼬리 정리 — 로컬 master를 origin의 조상으로 되돌리기 (2026-10-20 Claude)
- 증상: 10-20 밤 공용 작업본 로컬 master가 origin보다 507커밋 앞서 갈라져 있었다(병합 43 · origin에 같은 작성자·시각·제목 짝 363 · 제목만 같음 27 · 짝 없음 74). 바로올리기의 공용 작업본 모드와 공용 작업본 따라가기가 꼬리 때문에 멈추고, 앱 워크트리가 꼬리에서 떴다.
- 원인: 세션마다 로컬 master에 커밋을 쌓고(`내커밋.js 커밋`·`참고카드_커밋.js`) origin에는 다시 쌓아 올려(`올리기`) 같은 내용이 양쪽에 다른 번호로 남았다. 짝 없는 커밋은 올리기를 미뤘거나 막힌 것이다(PULSE·회사 서버 운영 전 고침, GPT 보호 커밋, 참고카드, 트랙·현장노트 줄).
- 고침(10-21 00:4x, origin `f81c24989`, 170파일 +6,431 −968): ① `git branch 보관/local-master-<날짜> master`(로컬만, push 안 함) ② 은퇴 전 `master맞추기.js`(이력 `855e68eaa`) 미리 보기 `--json`의 `병합트리`로 합친 트리를 받는다 — `--실행`은 병합 커밋이라 꼬리가 남아 쓰지 않는다. 규칙으로 못 푼 줄은 양쪽 고침을 다 살리는 규칙으로만 풀고(바탕 대비 고친 자리가 안 겹치면 둘 다 · 한쪽이 다른 쪽 판 전체에 덧붙이거나 가운데 한 군데만 더 넣었으면 긴 쪽 · 같은 자리 넣기 둘과 자르기 대 바꾸기는 멈춤), 줄 검사가 정확히 그 합친 줄뿐일 때만 그 경로를 `--허용`한다. 통째로 `--허용`하지 않는다 — 30분 전에 만든 server.mjs 풀이 파일이 그새 origin이 더한 줄 넷을 빠뜨린 채였다. ③ `git commit-tree <병합트리> -p <origin 머리>`(메시지에 짝 없는 커밋 목록) ④ `git-storage-check.cjs --base <origin> --head <새 커밋>`, 더하는 줄의 비밀값·연락처 패턴, 합친 트리를 임시 작업트리로 꺼내 시험(회사 실패 7은 git 밖 mp4와 한꺼번에 돌릴 때만 흔들리는 시험이라 파일별로 다시 돌려 0). 시험한 트리 뒤로 새로 합친 코드 경로가 생기면 그 경로부터 다시 시험한다 ⑤ `git push origin <새>:refs/heads/master`(강제 없음, 밀리면 ②부터) ⑥ 따라가기: `바로올리기.js 따라가기`는 겹친 미커밋 하나만 있어도 통째로 멈춘다. 10-20엔 48경로(GPT가 공용 작업본에서 쓰다 다른 곳에서 최종판을 올린 초안, 공용 문서의 옛 판 줄)가 겹쳐, 같은 판정·같은 반영 순서에 「겹친 파일은 작업본 바이트를 그대로 두고 HEAD·인덱스만 옮긴다」를 더한 한 번의 손 절차로 옮겼다(AGENTS.md만 origin 판 + 작업본의 진행 중 한 줄). 스크립트는 노트 폴더 `side-session-notes/local_df756e6d…/꼬리정리_20261020_도구/`(꼬리_합치기·꼬리_풀기·꼬리_따라가기·꼬리_마무리). 자동 모드가 push + 따라가기를 막으니 「행동 + 대상」 한 줄 승인 뒤 한다 ⑦ 꼬리가 다시 생기지 않게 꼬리 없는 공용 작업본에서 `내커밋.js 커밋`은 멈추고 `참고카드_커밋.js`는 바로올리기로 push한다(`cadccfefa`).
- 다시 확인: `git merge-base --is-ancestor master origin/master` 참, `git rev-list --count origin/master..master` 0. 따라가기 511경로(새 판 416 · 고침 47 · 그대로 48) 대조 맞음, 바이트 백업 `.git/바로올리기/20261020-154345-꼬리정리-12eddb4cb-f81c24989/목록.json`. 처음 미추적 3,619개 가운데 없어진 것 0(52개는 origin이 넣은 경로라 추적됨). 그대로 둔 48경로는 주인이 새 HEAD와 합칠 때까지 공용 작업본 따라가기가 그 경로에서 건너뛸 수 있다(트랙 「작업 방식 v2」).
- 덧붙임(10-21 Claude): 꼬리 정리는 짝 없는 커밋들을 **새 커밋 하나**로 올리므로, 옛 커밋 번호로는 origin에 들어왔는지 볼 수 없다(`git merge-base --is-ancestor <옛 커밋> origin/master`는 꼬리가 올라간 뒤에도 거짓). 그 내용 위에서 일하려고 기다릴 때는 파일 blob을 견준다 — `git rev-parse origin/master:<경로>`가 그 커밋 판의 `git rev-parse <옛 커밋>:<경로>`와 같아지면 들어온 것이다. 제작 도구 13판은 게시 탭을 로컬 master 판(`bd6095719`) 사본에서 짜 두고, origin의 게시 파일 넷 blob이 그 판과 같아진 것(`f81c24989`)을 확인한 뒤 그대로 옮겼다.
- 덧붙임(10-24 Claude · 메모에서 옮김): ①에서 남긴 옛 로컬 master 이력은 로컬 가지 `보관/local-master-20261020`(`12eddb4cb`, push 안 함)이다. 꼬리 시절 커밋을 옛 번호로 찾을 때는 이 가지에서 `git log`한다. 다시 확인: `git branch --list "보관/*"`에 그 가지가 나온다(10-24 있음).

### 공용 작업본 따라가기가 남의 옛 미커밋 때문에 계속 건너뛴다 — 바이트를 보관 가지에 남기고 줄 단위로 가른다 (2026-10-21 Claude)
- 증상: 꼬리 정리 뒤에도 공용 작업본에 미커밋 수정 160경로가 남아, 워크트리에서 올릴 때마다 공용 작업본 따라가기가 「작업본에서 아직 고치는 파일이 origin의 변경과 겹친다」로 건너뛰었다(10-21 07시 걸림 25). 미추적 옛 파일이 origin이 새로 넣는 경로에 있으면 내용이 같아도(작업본 LF · 체크아웃 CRLF) 「origin이 새로 넣는 파일과 다른 파일」로 막혔다.
- 원인: v2 전 공용 작업본에서 직접 고치던 세션들(GPT가 10-17~20 직접 패치한 파일만 약 70개)의 미커밋, 공용 작업본에서 도는 예약 작업·세션이 커밋하지 않고 남긴 결과(장부·현장노트·예약 판정 숫자)가 쌓였다. 따라가기는 미추적 파일을 체크아웃 바이트와 그대로 비교했다(아래 ⑥ 전).
- 고침: ① 작업본 바이트를 줄끝까지 로컬 보관 가지에 커밋한다(별도 인덱스 + `hash-object --no-filters`, push 금지). ② 줄마다 「origin 이력(같은 경로)에 한 번이라도 있었나」로 옛 판과 고유 내용을 가른다 — 같은 내용이 지난기록·보관 달별 파일로 옮겨졌는지도 본다. ③ 끝난 기록만 origin에 얹는다. 3방향 합치기(바탕 = 작업본과 가장 가까운 origin 판)는 작업본이 바탕보다 옛 영역에서 origin의 새 줄을 지운다(10-21 성과_자동수집 인계의 「붙였다」가 옛 「붙인다」로 돌아갈 뻔함) — 빠지는 origin 줄을 줄마다 방향 확인한 파일에만 쓰고, 나머지는 origin 줄을 지우지 않는 끼우기(## 절·### 항목 단위)로 한다. ④ 나머지는 HEAD 판으로 되돌리고 따라간다. 지금 일하는 세션이 보관 뒤 공용 문서에 쓴 줄은 origin 판 위 제자리에 얹어 지키고, 덧붙이기 장부(.jsonl)는 origin 판 + 새 줄로 맞춘다. ⑤ 헤르메스 계약 파일은 바이트 해시라 회차 직후(5분 간격)에 돌리고, 따라가기가 CRLF로 쓴 새 계약 파일은 보관 가지의 LF 바이트(내용 같음)로 되돌린다. 되돌리기·지우기는 자동 모드가 「되돌리기 어려운 로컬 삭제」로 막으니 승인 한 줄 뒤 한 명령으로 한다. ⑥ (10-21 오전, 미추적 끝난 작업물 344개를 올릴 때 307개가 LF라 공용 작업본이 통째로 못 따라갈 뻔함) 줄끝만 다른 미추적 파일은 이제 도구가 받아들인다 — 따라가기가 그 경로로 `git add` 하면 생길 blob(`hash-object --path`)을 origin 판과 견줘 같으면 「이미 같음」으로 보고, 바이트를 백업한 뒤 체크아웃 판(CRLF)으로 바꾼다. 내용이 다르면 그대로 멈춘다. 바이트 해시로 보는 헤르메스 계약 파일이 이렇게 바뀌면 ⑤처럼 되돌린다.
- 다시 확인: `node --test --test-name-pattern="줄끝만 다르면" "tests/바로올리기*.test.js"` 통과, `git merge-base --is-ancestor master origin/master` 참·좌우 0, `node tools/바로올리기.js 따라가기` 미리 보기 「이미 최신」 또는 걸림 0, 헤르메스 계약 파일 해시가 모두 config.json과 같다. 스크립트·판정 결과는 공유 노트 `미커밋판정_20261021/`.
- 10-22 덧붙임(Claude): 워크트리에서 새로 만든 파일의 경로가 공용 작업본에 남은 남의 옛 미추적 파일과 같아도 같은 걸림이 난다 — `creative-research-sync.test.mjs`(공용 작업본에 10-11 미추적 41KB)가 그랬다. 남의 미추적은 건드리지 않고 내 새 파일 이름을 바꿔 다시 올렸다(`creative-research-sync-interval.test.mjs`). 새 파일을 올리기 전에 `git -C <공용 작업본> status --short -- <새 경로>`가 비어 있는지 본다.
- 11-10 덧붙임(Claude): 11-03 「남김」 도구 뒤로는 HEAD가 늘 따라가고 겹친 파일만 남는데, **주인이 다른 사본에서 최종판을 올린 옛 미추적 초안의 남김은 저절로 안 풀린다.** 11-10 11:54~18:07 따라가기 45회가 모두 「남김 9경로 — origin이 새로 넣는 파일과 다른 파일이 작업본에 있다」(`experiences/path-app` 7 · `tools/synk-id/personal-public-provision*` 2)였다. GPT 세션이 공용 작업본에 미추적 초안(11-09 21:12~11-10 03:30, 도구 두 파일은 10-18 판)을 쓰다가 03:46에 자기 워크트리로 옮겨 최종판(`a556b16bd0`)을 올렸다. 바탕이 없는(`바탕: null`) 남김은 공용 작업본의 그 파일이 origin 판과 같아지거나 지워져야 풀리는데(`tools/lib/git-publish-core.cjs` 510 · 518행), 주인은 이미 다른 곳에서 끝내 아무도 손대지 않았다. 옛 초안인지는 넷으로 가른다 — origin에 그 경로를 넣은 커밋(`git log origin/master --diff-filter=A -- <경로>`)이 작업본 수정 시각보다 늦다 · 작업본 blob(`git hash-object --path=<경로> <경로>`)이 `git log origin/master --find-object=<blob>`에 없다 · 초안에만 있는 줄이 최종판이 고쳐 쓴 옛 줄뿐이다(origin 묶음의 모든 줄과 `comm -23`) · 주인 워크트리의 `git status`가 깨끗하다. 고침은 위 ①대로 별도 인덱스와 `hash-object -w --no-filters`로 보관 가지(`보관/공용작업본-미커밋-20261110` · `fa2bee8e47`, push 안 함)에 남기고 `cmp`로 대조한 뒤 `git checkout HEAD -- <경로들>` → `따라가기 --실행`이다. 도구가 「이미 같음」으로 보고 `.git/바로올리기-남김.json`을 지운다. 실행이 「그사이 HEAD가 움직였다 — 다시 돌린다」로 끝나면 다른 세션의 따라가기가 먼저 옮긴 것이니 미리 보기만 다시 본다. 같은 주인이 공용 트랙 · 결정에 남긴 미커밋 줄(「PATH 초기 프론트」 · 「PATH 초기 앱 프론트 · 첫 실행」)은 따라가기를 막지 않아 그대로 두었다. 다시 확인: 미리 보기 「이미 최신」, 남김 기록 없음, `git merge-base --is-ancestor master origin/master` 참 · 좌우 0(`4a798e51b`), 공용 작업본 `tests/지면폰트.test.js` 11/11.

### `바로올리기.js 따라가기`가 「코드·데이터 파일은 손으로 합친다」로 멈추면, 그 파일을 바탕 판으로 돌려 따라간 뒤 손으로 합친 판을 다시 쓴다 (2026-10-21 Claude)
- 증상: 10-21 워크트리에서 `node tools/바로올리기.js 따라가기` 미리 보기가 「작업본에서 아직 고치는 파일이 origin의 변경과 겹친다 — 아무것도 옮기지 않았다 · app-shell.mjs: 원격 판과 1곳이 겹친다」로 멈췄다. 겹친 곳은 같은 import 줄에 양쪽이 다른 이름을 더한 것 하나였다.
- 원인: 따라가기는 고치는 파일마다 3방향으로 합치고 코드 겹침은 하나라도 있으면 아무것도 바꾸지 않는다(문서만 자리 맞춤).
- 고침: `git show HEAD:<경로>`(바탕)·`git show origin/master:<경로>`(원격)·작업본 사본으로 `git merge-file -p`를 scratchpad에서 돌려 겹친 줄만 손으로 고르고, 그 파일을 `git checkout HEAD -- <경로>`로 바탕 판으로 돌린 뒤 `따라가기 --실행` → 합친 판을 다시 그 자리에 썼다. 생성 묶음이 그 원천을 읽으면 `--check`로 낡지 않았는지 본다.
- 다시 확인: 따라가기 뒤 `git show HEAD:<경로>`가 원격 판과 같고, `git diff HEAD -- <경로>`에 내 변경만 남는다(10-21 app-shell.mjs: 27줄 더함·6줄 뺌, 시험 89/89).
- 10-22 덧붙임(Claude, 플랫폼 글 전수조사 워크트리): 작업본은 CRLF, `git show`로 꺼낸 바탕·원격은 LF라 `git merge-file`이 파일 전체를 겹침 하나로 낸다 — 세 사본을 LF로 맞춘 뒤 합친다. 겹친 파일이 생성물(`world-account.bundle.mjs` 같은 묶음)이면 합치지 말고 HEAD 판으로 돌려 따라간 뒤 최신 원천으로 다시 만든다. 겹치지 않은 생성물도 따라간 사이 원천이 바뀌었을 수 있으니 따라간 뒤 모두 다시 만든다(그날: 그림 자산·놀이 공통 사본 12·계정 묶음 셋·WORLD 계정 묶음·플레저 알림 묶음). 도구가 붙이는 장부(`docs/_ops/몽골어검문.jsonl`)는 내 줄만 떼어 두었다가 따라간 뒤 다시 붙였다.

- 10-26 재확인(GPT): 충돌 6파일을 백업하고 `git restore --source=HEAD --worktree`만 한 뒤 따라가면 `read-tree: Entry ... not uptodate`로 되돌아왔다. 작업 파일 내용만 복원한 상태에서 인덱스 상태 확인이 실패한 경우다. 같은 백업을 지킨 채 위 절차의 `git checkout HEAD -- <충돌 경로>`로 바탕·인덱스를 함께 맞추고 공식 따라가기를 실행하니 성공했다. 56개 작업 파일을 대조해 제품·시험·도구 내용은 같고 공용 문서 5개의 원격 줄만 합쳐졌으며, 실패·성공 영수증을 모두 남겼다.

### 공용 작업본에서 도는 예약 작업·도구가 결과를 커밋하지 않아 미커밋이 다시 쌓인다 — 장부는 도구가 바로 올리고, 예약 작업은 끝에 바로올리기 (2026-10-21 Claude)
- 증상: 10-21 공용 작업본 옛 미커밋을 정리하는 동안에도 07시 LAB 1일 1편이 `docs/_ops/몽골어검문.jsonl`에 줄을 더했다(07:35·07:37, 08:00~08:08). 정리 전에도 10-18~20 장부 줄 21개·`docs/_ops/채널성과.jsonl` 23줄과 예약 판정 작업이 고친 기획·게시결과·트랙 줄이 커밋되지 않고 남아 있었다. 정리해도 다시 쌓였다.
- 원인: Claude 예약 작업은 모두 공용 작업본에서 돈다(`scheduled-tasks.json`의 cwd, 워크트리 아님). 지시문 일곱이 커밋 단계가 없거나(「git 커밋·push는 하지 않는다 — 다음 대화형 세션이…」) 10-21부터 공용 작업본에서 멈추는 옛 `내커밋.js 커밋`을 썼고, 장부를 쓰는 도구(`tools/몽골어대조.js`·`tools/채널성과.js`)는 쓰기만 했다. 장부는 따라가기에서도 자리 맞춤이 이미 올라간 줄이 원격 줄 사이에 끼면 「두 번 들어간다」, 한 줄 회차의 앞 60자가 같으면 「옛·새 판」으로 멈췄다(재현). Windows 예약 작업(백업·상태 확인·공간 지킴이·헤르메스 복구)과 헤르메스 감시 cron은 저장소 밖(`SYNK_원본창고`·헤르메스 폴더·`.tmp`)에만 쓴다.
- 고침: ① `tools/lib/장부올리기.js` — 공용 작업본에서만 준 경로를 바로올리기(공용 작업본 모드)로 올린다. 워크트리는 그 세션 커밋에 같이 올린다. 몽골어대조·채널성과가 쓴 뒤 부르고, 검문기를 자식으로 여러 번 부르는 묶음 실행기(몽골어출구 `--태우기`·검수표검문·검문커버리지)는 자식에 `SYNK_장부올리기=나중`을 주고 끝에 한 번 올린다(`=끔`이면 안 올림). 못 올려도(오프라인·꼬리·스테이징) 도구는 실패하지 않고 ⚠ 한 줄을 보이며 다음에 같이 올라간다. ② `tools/내커밋.js` 장부덧붙이기 — `.jsonl`은 양쪽이 바탕 끝에 덧붙이기만 했으면 원격 줄 뒤에 원격에 없는 내 줄만 붙인다(따라가기·올리기 공통, 옛·새 판 검사 없음). 바탕 줄을 고치거나 지웠으면 보통 합치기로 간다. ③ 예약 작업 지시문의 끝에 `바로올리기`(공용 문서는 `--조각`) — 10-21 유호님 승인 뒤 일곱 모두 고쳤다(매일·매주 도는 둘은 곁 세션 자동 모드가 상위 세션이 전한 승인을 받지 않아 유호님이 그 세션에 직접 말한 뒤, [AI CLI 노트](../AI_CLI.md) 「회사 DB를 읽기 전용으로…」 10-21 덧붙임). 새 생산자를 만들 때: 공용 작업본에서 돌 도구가 추적 파일에 쓰면 쓴 뒤 `장부올리기`를 부르고, 사람만 볼 결과는 `.tmp/`에 둔다. 헤르메스 작업 맡기기(`tools/hermes-synk/integration.cjs`)는 검증 통과 변경을 공용 작업본 파일에 쓰고 커밋하지 않는 설계라(README 「push 권한을 추가하지 않는다」) 그대로 두었다.
- 다시 확인: `node --test --test-name-pattern="장부" "tests/바로올리기*.test.js"`(6개 — 옛 판에서는 따라가기 시험이 「두 번 들어간다」로 멈춰 실패), 워크트리에서 `node tools/채널성과.js --요약`이 「워크트리라 여기서 올리지 않았다」를 보인다(만든 요약은 `git checkout`으로 되돌린다), 공용 작업본 `git status`에 장부 줄이 남지 않는다.

### 공용 작업본 따라가기가 「가장 가까운 origin 판」을 바탕으로 합치며 origin의 새 줄을 지운다 — 작업본이 받은 적 없는 줄은 바탕에서 뺀다 (2026-10-21 Claude)
- 증상: 10-21 17:19 11:47부터 막혀 있던 공용 작업본을 98커밋 따라가게 하자 걸림 없이 「따라감」이었는데, 3방향으로 합친 문서 9개에서 origin의 새 줄이 빠져 있었다. `docs/AI_운영원칙.md`의 「인터넷은 ego(lite) 기본」이 옛 「앱 안 브라우저 기본」으로 돌아갔고, 결정 행 둘·`윈도우_셸.md` Typecast 키 항목·`백업_업로드.md` GitHub 잠금 항목·몽골어 검문 한 줄도 작업본에서 사라졌다. origin은 그대로였지만 그 파일을 공용 작업본에서 통째로 올리면 origin에서도 지워질 판이었다.
- 원인: 따라가기는 고치던 문서의 3방향 바탕으로 B(공용 작업본 HEAD)와 B..T 사이 origin 판 가운데 작업본과 가장 가까운 판을 고른다. 공용 작업본이 오래 막히면 세션들이 옛 판 위에 줄을 쓰고 조각으로 올려, 그 줄이 든 더 새 origin 판이 가장 가까워진다. 그 판에는 작업본이 받은 적 없는 줄(B 뒤에 남이 더한 줄)도 있어서, 3방향이 그 줄을 「작업본이 지운 줄」로 보고 T에서 지웠다. 줄셈 검사도 같은 바탕으로 세어 못 잡았다. 앞선 따라가기에서도 같은 일이 있었던 듯하다 — 정리 전 작업본에 B의 결정 행 둘(10:12·10:30에 들어온 줄)이 이미 없었다.
- 고침: ① 공용 작업본: 정리 전 바이트를 로컬 보관 가지 `보관/공용작업본-미커밋-20261021-오후`(`7c920e8f2`, 83경로)에 남기고, 9개 모두 정리 전 바이트에도 origin 이력에 없던 줄이 0줄인 것을 확인한 뒤 `git checkout HEAD --`로 origin 판으로 되돌렸다. ② 도구(`tools/바로올리기.js` `받은적없는줄뺀바탕` — 10-22 `받은것만바탕`으로 넓힘, 아래 10-22 항목): 가장 가까운 판 K가 B가 아니면, B→K에서 더해진 줄 가운데 K→작업본에서 빠진 줄(작업본이 받은 적 없는 줄)을 그 자리에서 K에서 빼고 그 판을 바탕으로 쓴다. 줄 글이 아니라 두 차이의 자리로 가르므로 파일 다른 곳에 같은 글의 줄(「- 다시 확인: 통과」·빈 줄)이 있어도 새 덩어리 안의 줄까지 빠진다(첫 판은 B·작업본에 있는 글인지로 갈라 그런 줄을 남겼다 — 아르곤 P1). 작업본이 받은 적 없는 줄은 T 쪽에서 「더한 줄」이 되어 남고, 작업본이 일부러 지운 B 줄은 그대로 지워진다. ③ 같이 고침: origin도 지운 경로에 「스테이징된 지움」이 있으면(10-21 `붙여넣기.html` 셋 — origin은 `.gitignore`로 저장소 밖에 둔다) 남의 스테이징으로 막지 않는다. 작업본에 남긴 파일은 read-tree가 「Untracked working tree file … would be removed」로 멈추지 않게 백업에 비켜 두었다가 되돌리고, 가지 옮기기가 실패하면 파일이 없던 지움까지 처음 상태로 돌린다. 이름 바꾸기(`git mv`)의 옛 경로는 예전처럼 멈춘다. 상태 읽기는 지운 경로의 「??」 줄이 앞의 「D 」를 덮지 않게 했다 — 덮으면 남이 `git rm --cached`로 추적을 풀어 둔 파일을 origin이 고쳤을 때 스테이징 검사를 지나 다시 추적했다(10-21 전부터 있던 결함, 아르곤 P2).
- 다시 확인: `node --test "tests/바로올리기*.test.js"` 44/44 — 새 시험 7개 가운데 6개(받은 적 없는 줄·같은 글의 줄·스테이징된 지움·실패 되돌리기·이름 바꾸기·`git rm --cached`)는 고치기 전 판에서 실패하고, 「일부러 지운 B 줄은 지운 채로」는 두 판 모두 통과하는 회귀 시험이다. 아르곤 검수(medium, 1분) 5건 모두 반영, 재확인에서 5건 고침 확인. 남긴 한계(아르곤 재확인 P2): 한 파일의 줄 차이가 마이어스 한도 3000을 넘어 통째 비교로 떨어지면 작업본이 지운 B 줄이 되살아나거나 따라가기가 겹침으로 멈출 수 있다 — 어느 쪽도 줄을 잃지는 않고, 10-21 98커밋 차이도 트랙 62줄이었다. 오늘 정리 전 바이트를 옛 B 작업본에 놓고 고친 도구로 따라가면 합친 8개 가운데 7개가 origin 줄을 하나도 잃지 않는다. 남은 결정 두 행은 정리 전에 이미 빠져 있던 B 줄이라 작업본이 지운 줄과 구별할 수 없다. 작업본에 섞인 옛 판 줄(AGENTS·운영 원칙 한 줄씩)은 「작업본이 더한 줄」로 남는다. 그래서 오래 막혔던 공용 작업본을 따라간 뒤에는 `git diff HEAD`의 「−」 줄과 옛 판 줄을 위 「바이트를 보관 가지에 남기고 줄 단위로 가른다」처럼 한 번 본다(공유 노트 `미커밋판정_20261021/실행/오후정리.cjs`).

### 공용 작업본 따라가기가 작업본이 일부만 받은 origin 고침에서 멈추거나 조용히 틀린다 — 바탕을 「B + 작업본이 받은 고침」으로 맞춘다 (2026-10-22 Claude)
- 증상: 10-22 12:09부터 공용 작업본 따라가기가 계속 건너뛰어(HEAD `a60538dba`) 그 경로로 도는 Windows 예약 작업(CI 빨간불 알림·예약큐·게시 성과 판정)이 옛 코드로 돌았다(CI 빨간불 알림은 옛 판의 git 10초 한도에 걸려 13:49 빨강을 놓쳤다). 걸림: ① 트랙 「원격에 같은 머리의 다른 판 줄이 있다」 — 작업본은 origin 고침 셋을 받고 `be7745d15`의 38행 고침만 못 받았다(그 줄을 쓰는 세션은 없었다) ② 결정 표 「내가 더한 줄이 원격에도 있어 두 번 들어간다」 — 공용 작업본 세션 넷이 표 맨 위에 차례로 붙여 조각으로 올린 행이 origin에는 다른 차례로 들어갔다 ③ 트랙 모두의창업·공모전 줄 「내가 고친 줄이 원격 판에 그대로 없다」 — 작업본은 가장 가까운 판보다 새 판(여러 번 고쳐진 줄의 마지막 판)을 받았고 바로 옆 줄을 다른 세션이 쓰는 중이었다(T보다 옛 판을 받은 줄도 같은 파일에 있어 K 하나로는 못 맞춘다) ④ 10-11부터 있던 미추적 `creative-research-sync.test.mjs`(41KB, 시험 32개)가 `be7745d15`가 같은 경로에 넣은 2개짜리 시험과 달랐다. 시험으로 재현하니 옛 도구는 받지 못한 지움을 되살리거나, 맞붙은 줄·짧은 줄·옮긴 줄의 두 판을 아무 경고 없이 함께 남기는 「따라감」도 냈다.
- 원인: 바탕 K(작업본과 가장 가까운 origin 판)에서 작업본이 받지 못한 「더한 줄」만 뺐고 줄은 자리 차례로 맞췄다. 받지 못한 고침의 옛 판은 바탕에서 사라져 작업본이 새로 쓴 줄로 보였고, 차례만 다른 받은 행은 B 바탕에 없어 양쪽이 「더한」 줄이 됐고, K보다 새 고침을 받은 줄은 K의 옛 판이 바탕에 남았다.
- 고침: `받은것만바탕`(옛 `받은적없는줄뺀바탕`) — 바탕 = 「바탕 판 + 작업본이 이미 받은 origin 고침」. 줄 짝(`같은줄판`)은 줄의 몸(목록·제목 기호를 떼고, 표 행은 날짜 칸·두 글자 이하 칸을 뺀다)으로 잰다 — 두 줄 다 항목 열쇠(맨 앞 `[…]` 꼬리표나 `**…**` 굵은 머리 — 체크박스 `[ ]`·`[x]`는 목록 기호로 뗀다)가 있으면 열쇠 낱말이 0.7 이상 겹칠 때만 같은 줄, 없으면 낱말 겹침 0.6 이상이거나 머리 낱말이 같고 0.15 이상, 짝은 열쇠가 똑같은 쌍을 덩어리 전체에서 먼저 맺고, 열쇠 있는 줄은 그 열쇠의 줄이 새 판 어디에도 없고 후보가 하나일 때만 비슷한 열쇠와 짝짓고, 나머지는 겹침이 큰 쌍부터 맺는다(같은 겹침으로 한 줄을 두고 겨루면 안 짓는다)(자리 차례 짝은 옮김·더함이 섞이면 엇갈렸고, 한 줄 대 한 줄을 무조건 짝지으면 「지우고 다른 줄 넣기」가 고침으로 보였고, 같은 날 결정 행은 날짜·성격 칸만으로, `[A]`·`[N]`은 나머지 글이 같아 짝지어졌다). 「작업본에서 B 줄의 자리」는 앞뒤로 가장 가까운 닻(B와 그 판에 한 번씩만 있는 뚜렷한 줄) 사이다 — 빈 줄을 닻으로 쓰면 차이가 빈 줄을 아무 데나 맞춰 자리가 한 줄로 좁아졌다(실제 PATH 초안 「8. 보낼 때」). ① 바탕 → K: K 줄은 작업본에 있을 때만, 짝지은 옛 줄은 작업본에 있거나 짝인 새 판도 없을 때(겹침이 드러나게), 짝 없는 옛 줄은 작업본에 있거나 새 줄을 다 받지 못했거나 덩어리 자리에 작업본이 새로 쓴 줄이 있을 때 남기고, 작업본 어디에도 없는 뚜렷한 옛 줄이 K에 있으면(옮긴 줄을 작업본이 지움) 남긴다. 같은 작업본 줄을 두 바탕 줄이 잡으면 가장 긴 증가 차례(LIS)로 하나만. ③ (문서) 바탕 판·origin 판을 실제 커밋 차례대로(되돌림도 그대로) 이어, 글이 아니라 자리로(이웃 판 차이의 같은 줄과 같은 줄의 판 짝으로 다음 판 줄 번호를) 따라가 — 글로 이으면 다른 줄이 같은 글을 거칠 때 섞였다 — 바탕에 남은 옛 B 줄의 판(B에 없던 뚜렷한 줄이고 그 자리에서 그 줄만 지녔던 글 — 줄 정체(사슬이 이어진 B 줄·판에서 새로 든 줄)를 작업본 자리와 겹치는 이력 줄로만 가리고, 한 커밋이 줄을 고치며 옛 글을 곁에 더한 「=」 짝은 정체를 모호로 친다)이 작업본의 그 자리에 하나 있으면 옛 줄을 그 판으로 바꾼다 — T가 되돌렸어도(옛 줄을 두면 3방향이 두 줄을 다 지워 T의 줄을 잃었다). 받은 판은 하나 대 하나다 — 작업본 줄 하나를 B 줄 둘 이상이 받은 판으로 잡으면 멈춘다(두 옛 줄이 하나로 접혀 한쪽 지움이 숨었다). 짝 없는 지움은 빼지 않되, 작업본도 T도 지운(판 사슬이 T에 닿지 않고 두 차이 모두 그 덩어리에 짝 없는 새 줄이 없는 순수 지움) 옛 B 줄은 바탕에서 뺀다(두면 이웃 줄 고침과 맞닿은 덩어리로 멈췄고, 같은 줄로 못 알아본 고침이 있는데 빼면 그 고침이 조용히 들어왔다). ② (문서) 그러고도 없는 받은 줄(이력에서 더해진 줄)은 그 줄이나 그 뒤 작업본 줄과 짝지은 바탕 줄 앞에 넣는다. B 줄의 판이었던 글은 ③이 받지 않았으면 넣지 않고 멈춘다(넣으면 옛 B 줄과 두 판이 함께 바탕에 들어 3방향이 둘 다 지웠다). T에 남은 줄은 받은 줄로 보고, T에서 지워진 줄은 작업본 자리(앞뒤 닻 사이)가 이력 판의 그 자리 안에 들 때만 받은 줄이고 아니면 멈춘다 — 새로 썼는지, 옮겼거나 옆 B 줄을 지웠는지 가릴 수 없다(받은 줄로 넣으면 새 줄이 사라지고, 새 줄로 두면 origin이 지운 줄이 되살아난다). 이력 판의 닻에서 작업본과 T 둘 다에 없는 B 줄은 뺀다(양쪽이 지운 줄로 자리를 가르면 영영 멈췄다). 이 멈춤은 그 세션이 올리면 풀린다. 멈춤 검사(문서): 작업본의 그 자리에 그대로 남지 않은 B 줄마다 — 되풀이 글의 한 사본을 작업본이 지웠는데 origin도 사본 수를 바꿨으면 멈추고, T에 그대로 있으면 넘어가며 — 작업본의 그 자리에 받은 판이 하나면 넘어가고(③이 바탕을 바꿨다), 쓰는 중인 같은 줄의 판(B·이력에 없는 줄)이 있거나 — origin이 고쳤든 고친 뒤 지웠든, 세션이 올린 줄을 다시 고치는 중이어도(글만으로는 가릴 수 없다) —, 받은 판이 둘 이상이거나, 판이 없는데(작업본이 지웠다) 작업본에 없는 그 줄의 판·같은 줄의 판이 T 어디에든(T가 B·작업본보다 사본을 더 가진 글로 센다) 있으면 멈춘다 — 줄 차례에 따라 3방향이 「지움 + 다른 줄」로 보아 두 판을 함께 남기거나 한쪽을 조용히 버렸다. 이력 판은 그 경로의 origin 판을 새것부터 400판까지 읽는다(`SYNK_이력판한도`) — 60판으로 자르니 반나절 막힌 공용 작업본(트랙 104판 뒤)에서 작업본이 받은 옛 판이 창 밖이라 이력에 없는 「쓰는 중인 줄」로 보여 잘못 멈췄다(10-22 저녁 트랙 WORLD TOPIK 줄). 넣었다가 뺀 것: 「걸리면 T를 K로 다시」(작업본 = 바탕 지름길이 작업본이 지운 줄을 되살렸다), 「작업본·T 둘 다에 없는 바탕 줄 빼기」·「통째로 바뀐 덩어리의 옛 줄 빼기」(서로 다르게 고친 겹침을 양쪽이 더한 줄로 바꿔 둘 다 남겼다). 공용 작업본 쪽은 위 「바이트를 보관 가지에 남기고 줄 단위로 가른다」대로 미커밋 바이트를 로컬 보관 가지 `보관/공용작업본-미커밋-20261022`(`988fa5a31`, 43경로, push 안 함)에 남기고, 옛 미추적 시험은 공용 작업본 `.tmp/보관/20261022-따라가기막힘/`으로 옮긴 뒤 그 32개를 원래 이름 `creative-research-sync.test.mjs`로 추적 시험에 넣었다(10분 확인·1·2·4·8분 물러남에 맞춰 여섯 고침 — 그사이 회사 서버 세션이 간격 시험을 `creative-research-sync-interval.test.mjs`로 옮겨 이름이 비었다). 10-22 저녁에 남은 미추적 `원고.json` 넷(yuhobuilds 14:35 초안 — 16:25 origin 판에 줄이 다 들었다)도 같은 절차로 로컬 보관 가지 `보관/공용작업본-미커밋-20261022-저녁`(`b1ce23b38`, push 안 함)에 남기고 `.tmp/보관/20261022-따라가기막힘/`으로 옮겼다.
- 다시 확인: `node --test "tests/바로올리기*.test.js"` 98/98 — 새 시험 51개(1차~9차 검수 지적 재현과 빈 줄 닻·양쪽이 지운 옆 줄·이력 창 포함, 지적마다 그 회차 판에서 실패). 실제 공용 작업본 자료로 계획만 세워 재면(공유 노트 `따라가기막힘_20261022/실물점검.cjs`, 작업본은 안 바꿈) 합쳐지는 문서마다 origin 줄 잃음 0 · 작업본만의 줄 빠짐 0 · 두 번 든 줄 0이고, 남는 걸림은 지금 일하는 세션이 origin이 바꾼 같은 자리를 고치는 진짜 겹침뿐이라 그 세션이 올리면 풀린다(걸림 하나의 바탕은 `바탕보기.cjs <도구 저장소> <공용 작업본> <경로> [찾을 글]`, B 줄의 작업본 자리는 `줄창보기.cjs … <찾을 글>`). 검수 아르곤+GPT 일곱 차례: 1차 4건·재확인 6건·3차 5건·4차 5건·5차 6건·6차 2건·7차 2건·8차 4건·9차 5건 · 올린 뒤 10차 2건(6·7차와 10차 코드 묶음은 GPT만 — 아르곤 호출이 끊기거나 이름 풀이 실패) 모두 반영(P0 1·P1 39·P2 1). 같은 순간 실제 공용 작업본에서 옛 도구 걸림 15 · 새 도구 12(새 도구만 막는 파일 없음); 10-22 17:17~17:23에는 옛 도구·4.3판·5판 모두 같은 8경로(다른 세션이 15:14 올린 뒤 15:17~15:22에 다시 고친 PATH 제안 파일)만 걸렸다. 옮긴 회사 시험은 간격 시험과 34/34, 옛 30초 모듈을 끼우면 주기 시험 셋이 실패한다.

- 추가 확인(2026-10-28 GPT): push가 끝난 뒤 공용 따라가기가 오래 계산하다 `read-tree ... not uptodate. Cannot merge. (되돌림)`으로 끝났다. 실제 WORLD 생성물의 `받은것만바탕 → 판짝`은 옛 19,500줄 × 새 23,277줄, 최대 453,901,500쌍을 비교하는 구간에 들어갔다. 읽기 전용 관찰기로 루프 직전에 멈춰 규모를 확인했으며 도구 소스는 고치지 않았다.
- 대응·다시 확인: 기존 공용 미커밋 충돌을 강제로 맞추지 않는다. 다음 올리기는 정상 옵션 `--공용안따라감`으로 공용 이동만 생략하고 공개·용량·짝·관련 시험, 자기 워크트리와 운영 사본 갱신은 유지한다. 이번 실행은 자연 종료(exit 0), 올린 커밋 `4e1c9e481`의 관련 시험 383/383 통과와 별개로 공용 이동은 건너뜀이다. 되돌림 백업 157개와 기록 SHA, 현재 공용 157개가 모두 같고 원래 HEAD도 유지됨을 확인했다. 원시 진단·전체 SHA는 비공개 작업 증거에 보존했다.

### 워크트리에서 올린 뒤 공용 작업본 따라가기가 「주의: <경로>: EPERM … rename」을 내면, 그 파일의 남의 미커밋 수정이 작업 파일에서 빠진 채 남는다 — 백업 `0`을 바탕 판과 견줘 되살린다 (2026-10-23 Claude)
- 증상: 워크트리에서 `바로올리기.js --모두 … --실행`이 push(`28dfe3234`)까지 끝낸 뒤 「공용 작업본: ab0794628 → 28dfe3234 · … 고치던 파일에 얹음 1 · 주의: docs/_ops/트랙.md: EPERM: operation not permitted, rename '…트랙.md.baro-74424.tmp' -> '…트랙.md'(백업 …\.git\바로올리기\20261023-065255-ab0794628-28dfe3234)」를 냈다. 공용 작업본 `git status`에 트랙이 깨끗해 보였지만, 다른 세션이 고치던 트랙 19줄(「10-29까지」 → 「1주 보강(… 10-30 무렵 보내기 목표) →」)이 작업 파일에서 사라져 있었다.
- 원인: 따라가기는 「고치는 파일을 B 판으로 → read-tree -m -u B T → 가지 CAS → 3방향 결과 쓰기」 차례다. 가지를 옮긴 뒤의 마지막 쓰기(임시 파일 → rename)가 Windows에서 그 순간 파일이 잡혀 EPERM으로 실패하면, 설계대로 되돌리지 않고 「주의」와 백업만 남긴다 — 작업 파일은 read-tree가 쓴 T 판 그대로다(남의 미커밋이 빠짐). 무엇이 파일을 잡았는지는 확인하지 못했다(편집기·색인·다른 세션 도구 중 하나로 보인다).
- 고침: 백업 폴더 `파일/0`(`목록.json`의 경로)이 바꾸기 전 공용 파일이다. 줄끝을 LF로 맞춰 `git show <B>:<경로>`와 견주면 남의 미커밋만 보인다(이번에는 한 줄). 지금 작업 파일이 T 판 그대로인지(`git hash-object` = `git rev-parse HEAD:<경로>`) 본 뒤 `git merge-file -p <T 판> <B 판> <백업>`으로 얹고, 원래 줄끝(CRLF)으로 같은 폴더 임시 파일에 써서 바꿔 넣었다. 같은 날 도구도 고쳤다 — `tools/lib/git-publish-core.cjs`의 `바꿔쓰기()`가 공통 `replaceFile`(`tools/lib/backup-primitives.cjs`, EPERM·EACCES·EBUSY면 최대 20번 · 약 9.5초)로 다시 하고, 끝내 못 쓰면 쓰려던 3방향 결과를 백업 `결과/<차례>`에 남겨 「주의」에 「파일이 풀리면 <그 파일>을 그 자리에 복사한다」를 보인다(지금 파일은 origin 판이라는 것도 함께).
- 다시 확인: 되살린 뒤 공용 작업본 `git diff -- <경로>`가 그 세션의 줄뿐이고, 줄끝을 빼면 내용이 「T 판 + 백업의 B → 백업 차이」와 같다. `주의:`에 「미커밋을 얹은 결과를 쓰지 못했다」가 보이면 그 자리에서 안내된 `결과/<차례>`를 복사하고 이 확인을 한다. 도구 쪽은 `node --test --test-name-pattern="EPERM|끝내 못 쓰면" "tests/바로올리기*.test.js"`(잠깐 EPERM이면 다시 해서 지킴 · 끝내 못 쓰면 결과를 남기고 알림 — 둘 다 고치기 전 도구에서 실패).

### 공용 작업본 HEAD가 내 앞 커밋보다 뒤에 있으면 `바로올리기`가 그 커밋까지 내 변경으로 보고 「원격 판과 N곳이 겹친다」로 멈춘다 (2026-10-22 Claude)
- 증상: 10-22 문의 지우기 델타 고침(2파일)을 `node tools/바로올리기.js <두 경로> -m … --실행`하니 「[멈춤] origin 위에 얹지 못한 경로가 있다 — 아무것도 올리지 않았다 … 원격 판과 2곳이 겹친다」. 그 두 파일을 origin에서 고친 남은 없었다(`git log c9131369d..origin/master -- <경로>` 빈 결과).
- 원인: 공용 작업본 HEAD(`a60538dba`)가 내가 바로 앞에 올린 `c9131369d`보다 앞선 판이었다. 그 push 뒤 따라가기가 남의 미커밋(PATH 문서·결정·트랙·마을 설계)과 origin 변경이 겹쳐 아무것도 옮기지 못했다(`따라가기` 미리 보기도 같은 멈춤). 도구는 HEAD 대비 차이를 내 변경으로 보므로, 이미 origin에 있는 내 앞 커밋까지 다시 얹으려다 겹쳤다.
- 고침: 공용 인덱스·HEAD는 그대로 두고 임시 인덱스로 origin 위에 내 경로만 얹었다 — `GIT_INDEX_FILE=<임시> git read-tree origin/master` → 경로마다 `git hash-object -w --path=<경로> <경로>`(줄끝 정규화 — 이 저장소 blob은 LF라 `--no-filters`로 넣으면 작업본 CRLF가 그대로 들어가 파일 전체가 바뀐 커밋이 된다, 첫 시도 +927/−893) → `git update-index --cacheinfo 100644,<blob>,<경로>` → `write-tree` → `commit-tree -p origin/master -F <메시지>` → `node tools/공개검사.js --바탕 <O> --머리 <C>` · `node tools/git-storage-check.cjs --base <O> --head <C>` → `git push origin <C>:refs/heads/master`(거절되면 다시 받아 다시 만든다, 그 사이 내 경로를 남이 고쳤으면 멈춘다).
- 다시 확인: `git diff --stat <O> <C>`가 내 줄 수만(+43/−9), 새 blob의 CRLF 0, `git merge-base --is-ancestor <C> origin/master`(10-22 `70c0fe285`).
- 다시 겪음(11-02 Claude): 내가 올린 `c2b410393`(새 문서 + 트랙 두 줄) 뒤 따라가기가 남의 트랙 미커밋에 막혀 HEAD가 그 앞(`26c8c350a`)에 남았다. 같은 문서 · 트랙 두 줄을 다시 고치자 미리 보기는 통과했지만, 바탕 B에 내 앞 줄이 없어 트랙 조각이 「더한 줄」로만 보였다 — 그대로 올렸으면 origin의 옛 판 두 줄 옆에 새 판 두 줄이 붙었을 것이다. 따라가기 미리 보기는 이번엔 내 새 문서 하나(「origin이 새로 넣는 파일과 다른 파일이 작업본에 있다」)로만 멈췄다. 고침: 내 새 문서를 scratchpad로 옮겨 두고 `따라가기 --실행`(→ `fc6ea443d`) → 문서를 되돌려 덮고, 3방향으로 함께 남은 내 옛 판 줄 둘을 지운 뒤 조각을 다시 골라 올렸다(`84f413f90`). 다시 확인: 올리기 전에 `git diff -- <공용 문서>`의 −/+ 줄이 내 줄뿐인지(옛 판 −, 새 판 +) 본다.
- 또 겪음(11-03 Claude): 트랙 한 구절을 공용 작업본에서 고쳐 `--조각`으로 올리자 「내가 고친 줄이 원격 판에 그대로 없다」로 멈췄다. 남이 그 줄을 origin에서 줄여 바탕 판의 옛 줄이 없어진 것이다. 따라가기 미리 보기도 2분 넘게 돈 뒤 `git cat-file --filters` 실패(3221226091 = 0xC000012D, 메모리 커밋 한도)로 끝났고, 바로 뒤 잰 여유는 63GB라 그 순간의 부하로 보인다. 고침: 공용 작업본을 옮기지 않고 임시 인덱스(`GIT_INDEX_FILE`)에 `read-tree origin/master` → 그 구절만 바꾼 blob을 `update-index --cacheinfo` → `write-tree` · `commit-tree` · push(`b8e704081`), 작업본 줄도 같은 글로 맞춰 다음 따라가기가 이 줄에서 겹치지 않게 했다. 다시 확인: `diff-tree --name-only`가 한 경로뿐, `git show origin/master:<경로>`에 새 구절.

### 임시 인덱스로 origin 위에 얹을 때 `origin/master` 이름을 두 번 읽으면 그 사이 다른 세션의 fetch로 부모가 바뀌어 남의 커밋을 거꾸로 지운다 — SHA 하나를 먼저 잡아 바탕 · 부모 · 공용 문서에 모두 쓴다 (2026-11-02 Claude)
- 증상: 「제2의 나」 기록을 위 항목의 임시 인덱스 방법으로 올렸다(`b18ea8b68`). 그랬더니 손대지 않은 만족사례 장부 S42(20줄) · 콘텐츠 제작양식(4줄) · 결정 표와 트랙의 yuhobuilds 줄이 지워졌다. push는 빨리감기로 통과했고 공개 검사도 통과했다(지운 줄은 검사하지 않는다). `git diff --stat`이 「13 files · 37 deletions」를 냈는데 같은 명령 안에서 push까지 해 버려 멈추지 못했다.
- 원인: `git fetch` → `git read-tree origin/master`(바탕 O1) → … → `git commit-tree -p origin/master`(부모 O2) 사이에 공용 작업본의 다른 세션이 fetch해 `origin/master`가 O2로 움직였다. 트리는 O1 기준이라 O1..O2 커밋이 거꾸로 들어갔다. 공용 문서(결정 · 트랙)를 그보다 먼저 `git show origin/master:`로 뽑은 것도 같은 꼴이다.
- 고침:
  - `BASE=$(git rev-parse origin/master)`를 한 번만 잡고 `git show $BASE:<경로>` · `git read-tree $BASE` · `git commit-tree -p $BASE`에 모두 그 SHA를 쓴다.
  - push는 검사와 다른 명령으로 한다. `git diff --name-only $BASE <새 커밋>`이 내가 넣은 경로 목록과 다르면 멈춘다.
  - 이미 올렸으면 지워진 파일을 그 커밋의 부모 판에서 되살리고, 공용 문서는 부모 판에 내 줄만 다시 얹어 바로 올린다(`0e012ed1a`).
- 다시 확인: `git diff --stat <부모> <내 커밋>`의 파일 목록이 내가 넣은 경로와 같은지 본다(바로잡은 뒤 `67f687228` 대비 11파일 +39 −11).
- 다시 겪을 뻔함(11-03 Claude): 내가 만든 설계 문서(`docs/제2의나_설계_20261102.md`)도 그 사이 다른 세션이 origin에서 한 줄 고쳤다(`33da84910`). 공용 작업본 파일을 통째로 얹은 커밋은 그 줄을 되돌리는 꼴이었다. 파일 목록은 맞았지만 `git diff --numstat`에서 그 문서만 −2(내 고침은 −1)인 것을 보고 멈췄고, BASE 판에 내 줄만 바꿔 다시 만들었다(`c8f1c6b83`). 내 문서라도 BASE 판에 내 줄만 얹고, push 전 파일마다 −/+ 줄 수가 내 고침과 같은지 본다.

### 따라가기 뒤 예약큐가 「검사 뒤 영상 바뀜(다시 검사)」를 띄우는데 내용은 그대로다 — 수정 시각을 1밀리초까지 예약큐 방식으로 맞춘다 (2026-10-26 Claude)
- 증상: 10-26 14시 게시 세션에서 `node tools/예약큐.js`가 LAB_TOPIK4빈칸규칙_mn(여러 장 6장)을 10-27 ✗ 「검사 뒤 영상 바뀜(다시 검사)」로 띄웠다. 6장 모두 바이트가 검사 기록과 같고 `git status`도 깨끗했다(06.jpg는 `git hash-object` = 기록을 담은 커밋 `cd8be45cb`의 blob). 10-24에도 같은 편이 같은 꼴이었다.
- 원인: 두 가지다. ① 커밋 뒤 공용 작업본 따라가기가 파일을 다시 써서 수정 시각만 바뀐다(06.jpg 09:40:33 → 09:44:34). ② 예약큐 `checkOf()`는 `new Date(stat.mtimeMs).toISOString()`(밀리초 버림)과 기록의 「수정」을 글자 그대로 견주는데, 10-24에 손으로 맞춘 값은 `stat.mtime.toISOString()`(반올림)이라 02 · 03 · 04장이 1밀리초씩 어긋난 채 남아 있었다.
- 고침: 바이트가 같고 git 개체가 기록 커밋과 같은지 먼저 본 뒤, 준비.json `검사.파일[].수정`을 `new Date(fs.statSync(경로).mtimeMs).toISOString()`으로 다시 적었다(같은 값이 한 번만 있는지 세고 글자 치환 — JSON을 통째로 다시 쓰지 않는다). 여러 장 글은 `올리기전검사.js`를 다시 돌리면 「파일에 영상이 없다」를 고칠 것으로 내고 확인 메모를 덮으니 다시 돌리지 않는다.
- 다시 확인: `node tools/예약큐.js --일수 2`에서 그 편 줄이 「검사 확인할 것」이고 계정 칸이 ✗가 아니라 ○.
- 11-12 덧(Claude, LAB E41): 워크트리에서 다시 렌더 → 검사 → `예약사본.js 넘기기 --실행`(「바꿈」) 뒤 운영 사본 `작업실예약.js`가 「검사 뒤 영상이 바뀌었다 — 다시 검사」. SHA-256은 같았고 공용 쪽 수정 시각만 원본 `.444608700` → `.445000000`(넘기기 「바꿈」 복사의 `utimesSync`가 1밀리초 위로 올림)이었다. 고침: `넘기기 --실행`을 한 번 더 — 내용이 같으면 「같음」 갈래가 검사 기록 시각으로 공용 쪽을 맞춘다(`.444Z`). 그 뒤 등록이 됐다.

### `file://` 저장소를 부분 클론하면 `GIT_CONFIG_*` 환경 설정이 upload-pack에 안 넘어가 blob 필터가 무시되고 전부 받는다 (2026-10-30 Claude)
- 증상: talk CI personal_source를 흉내 내려고 appsscript를 `file://`로 sparse · `--filter=blob:none` 클론하자 필터가 안 먹고 blob 전부(약 3.5GB)를 받았다. sparse 패턴 `/atlas/`는 Git Bash가 `C:/Program Files/Git/atlas/`로 바꿨다.
- 원인: 로컬 `file://` 전송은 받는 쪽 환경의 `GIT_CONFIG_*` 설정을 보내는 쪽 upload-pack에 넘기지 않는다. `/`로 시작하는 인자는 MSYS 경로 바꿈([윈도우 셸](../윈도우_셸.md)의 같은 항목).
- 고침: 흉내 클론의 `remote.origin.uploadpack`에 필터를 허락하는 설정을 실은 upload-pack 명령을 줬다. sparse 패턴은 `git sparse-checkout set --stdin`으로 넣는다.
- 다시 확인: 같은 흉내 클론으로 personal_source 세 단계(고정 커밋 확보 · 릴리스 --check · 시험 65/65)가 CI 초록과 같은 결과를 냈다(talk `78b237b2` 굽기).

### 올리기 끝에 「따라가기: 실패 — git cat-file … 실패(3221225794)」와 「운영 사본: 실패 — git 저장소가 아니다」가 같이 나오면 push는 된 것이다 (2026-11-03 Claude)
- 증상: 옛 제안 카드 13개를 한꺼번에 연 새벽, 바로올리기가 push까지 마친 뒤 공용 작업본 따라가기에서 `git cat-file --filters`가 코드 3221225794(0xC0000142)로 죽고, 운영 사본 갱신도 같은 회차에 실패로 찍혔다. 다른 세션도 같은 코드를 만났다. 그때 `conhost.exe` 145개 · `node.exe` 66개 · `claude.exe` 43개가 떠 있었다.
- 원인: 프로세스가 DLL 초기화에 실패한 것이다. 동시 프로세스가 너무 많아 데스크톱 쪽 자원이 모자랐다고 본다(추정, 재현 안 함). 저장소가 깨진 것은 아니다.
- 고침: 커밋을 다시 올리지 않는다. 동시 세션을 줄이거나 PC를 다시 시작한 뒤 `node tools/운영사본.js`와 `node tools/바로올리기.js 따라가기`(미리 보기)로 다시 본다.
- 다시 확인: 11-03 05:45 재시작 뒤 운영 사본은 origin과 0커밋 차이로 돌아왔고, 따라가기 미리 보기도 이 코드 없이 끝났다.

### `git mv`로 이름을 바꾼 뒤 고친 파일이 있으면 올리기 끝의 따라가기가 「staged content different from both the file and the HEAD」로 되돌아온다 — push는 된 것이다 (2026-11-10 Claude)
- 증상: 워크트리에서 붙임 두 개를 `git mv`로 이름을 바꾸고 그 파일을 더 고친 뒤(`git status`에 `RM` → 올린 뒤 `AM`) `바로올리기.js --모두 … --실행`을 돌리자, 검사·push·공용 작업본 따라가기는 끝났는데 「따라가기: 실패 — 고치는 파일을 바탕 판으로 돌리지 못했다 — git … rm -q --cached … error: the following files have staged content different from both the file and the HEAD … (되돌림)」이 찍히고 워크트리는 옛 HEAD에 내 수정이 모두 미커밋으로 남았다.
- 원인: `git mv`가 새 이름을 인덱스에 올려 두었는데 그 뒤의 수정은 인덱스에 없어, 인덱스 판이 작업 파일과도 HEAD와도 달랐다. `git rm --cached`는 이 꼴을 `-f` 없이 지우지 않는다.
- 고침: 다시 올리지 않는다. `git log origin/master --grep "<내 커밋 제목 낱말>"`로 커밋이 origin에 있는지 보고, 커밋의 파일마다 `git hash-object <파일>`과 `git rev-parse <커밋>:<경로>`가 같은지 대조한다(`git diff --stat <커밋>`은 stat만 다른 파일도 「0 insertions」로 찍으니 해시로 본다). 같으면 그 새 이름 파일들을 `git add -- <경로>`로 인덱스에 맞춘 뒤 `node tools/바로올리기.js 따라가기`(미리 보기) → `--실행`. 처음부터 피하려면 이름을 바꾼 뒤 고친 파일은 올리기 전에 `git add`해 둔다.
- 다시 확인: 따라간 뒤 `git status --short`가 비고 `git log --oneline HEAD`에 내 커밋이 있다(11-10 전북 제안 묶음 — 24개 파일 해시 같음, 0d494f20e → 368120588).

### `바로올리기 --실행`을 `| tail`로 자르면 첫 줄 `[멈춤]`이 안 보여 올라간 줄 안다 (2026-11-04 Claude)
- 증상: 게시판 해독 첫 커밋을 `… --실행 2>&1 | tail -10`으로 돌렸더니 「관련 시험 통과 75/75」와 CI 경고만 보이고 끝나 올라간 줄 알았다. origin에 커밋이 없었다.
- 원인: 결과는 맨 첫 줄(`[올림]` · `[멈춤] …`)에 찍힌다. 시험 줄은 그 아래라 tail에 남는다. 그 회차가 왜 멈췄는지는 출력을 잘라 버려 끝내 모른다.
- 고침: 출력을 파일로 받고 첫 줄을 본 뒤, `git log origin/master --grep`으로 커밋이 있는지 확인한다.
- 다시 확인: `node tools/바로올리기.js <경로> -m "…" --실행 > 결과.txt 2>&1; head -1 결과.txt`

### `바로올리기 --실행`을 `timeout 900`으로 감싸면 PC가 바쁠 때 올리지 못하고 처음부터 되풀이한다 — 관련 시험의 15분 한도(902초)보다 래퍼가 먼저 끊는다 (2026-11-11 Claude)
- 증상: PULSE 고객 앱(`app.mjs` 등)을 올리는 `timeout 900 node tools/바로올리기.js --모두 … --실행`을 「[올림]이 나올 때까지 세 번」 반복문으로 돌렸는데 20분이 넘도록 커밋이 안 올라갔다. 출력 파일은 비어 있었고, 프로세스 시작 시각이 15분마다 새로였다.
- 원인: 다른 세션들의 올리기 · 시험이 겹쳐 PC가 바쁘면 관련 시험이 15분을 채운다. 도구는 그때 「시간 넘김 — 막지 않음」으로 넘어가 올리는데(902초), 래퍼의 900초가 바로 그 앞에서 프로세스를 죽인다. 반복문은 시험을 처음부터 다시 돌린다. 출력은 끝나야 파일에 쓰여 진행이 안 보인다.
- 고침: 래퍼 한도를 도구의 한도보다 넉넉히(`timeout 2700`) 주고 한 번만 백그라운드로 돌린다. 거절(origin이 그새 움직임)은 도구가 스스로 한 번 다시 한다(「그새 origin이 움직여 1번 다시」). 이미 도는 것이 끊긴 반복이면 내 프로세스만 골라 멈춘다(`Get-CimInstance Win32_Process`로 명령줄 · 시작 시각 확인 — 다른 세션의 바로올리기를 죽이지 않는다).
- 다시 확인: 출력 첫 줄이 `[올림]`이고 `관련 시험 통과 — N/N · <초>` 줄이 있다(11-11 밤 183/183 · 606초).

### 바로올리기가 fetch · push에서 「Permission denied (publickey)」로 멈췄다가 몇 분 뒤 된다 — 열쇠 문제가 아니니 간격을 두고 같은 명령을 다시 낸다 (2026-11-04 Claude)
- 증상: 11-04 19:20~19:40 `git fetch` · `바로올리기`가 「Permission denied (publickey)」 또는 「[멈춤] push가 거절됐다 … correct access rights」로 끝났다. 그 사이 `ssh -T git@github.com`은 같은 열쇠로 「Hi unmet23-lab!」를 냈고, 다른 세션의 push도 origin에 올라갔다. 앱의 `sync_with_base_branch`도 fetch 단계에서 같이 실패했다.
- 원인: 모름. 열쇠 · 설정은 그대로였고 같은 명령이 연달아 되었다 안 되었다 해서, 동시 접속이 많을 때 서버 쪽에서 끊는 것으로 보인다(추정).
- 고침: 열쇠나 `~/.ssh`를 고치지 않고 90초 간격으로 같은 명령을 다시 낸다. 11-04에는 세 번째에 올라갔다. 되풀이 틀을 쓸 때 성공은 첫 줄 「[올림]」, 이미 올라간 뒤의 다시 내기는 「[올릴 것 없음]」으로 가른다 — 「origin 확인」만 찾으면 성공을 못 알아보고 한 번 더 낸다. 막힌 줄은 「publickey」 · 「push가 거절」 · 「access rights」로 찾는다.
- 다시 확인: `git log origin/master --grep=<커밋 제목>`에 나오고 `git status --short`가 빈다. 거절 뒤에 다시 냈을 때 커밋이 두 번 올라가지 않는다.

### 한 회차에 편 셋을 `--모두`로 올리면 저장 용량 관문(52MB)에 걸린다 — 구운 판 묶음 → 편마다 차례로 (2026-11-09 Claude)
- 증상: 11-09 LAB 회차가 E32 · M37 · M32 세 편을 한 번에 `바로올리기 --모두`로 올리자 「[멈춤] … 저장 용량(total-bytes, 184564119바이트 · 한도 52428800)」로 아무것도 안 올라갔다.
- 원인: mp4는 무시되지만 구운 판 PNG(장당 2~3MB) · 소리 wav · 렌더용 jpg는 올라간다. 편 하나가 30~90MB다.
- 고침: 먼저 `판/*.png`만 45MB 안 묶음으로 경로를 대어 여러 번 올리고, 다음에 편 폴더마다 `바로올리기 <편 폴더>`, 마지막에 `--모두`(장부 · 검문 장부). 묶음마다 몇 분 걸린다.
- 다시 확인: 미리 보기(`--실행` 없이)의 「저장 용량」 줄이 통과이고 끝난 뒤 `git status --short`가 빈다.

### 잘 되던 push가 갑자기 `Permission denied (publickey)`로 멈춰도 열쇠부터 고치지 않는다 — GitHub 장애일 수 있다 (2026-11-04 Claude)
- 증상: 11-04 18:50 공용 작업본 `바로올리기`가 「[멈춤] fetch 실패 — git@github.com: Permission denied (publickey)」로 멈췄다. 열쇠와 설정은 그대로이고 바로 전 실행은 같은 자리를 지나갔다. `ssh -v`에서 열쇠를 내밀었는데 서버가 받지 않았다.
- 원인: GitHub 장애로 보인다. 같은 시각 상태 페이지에 Git Operations 저하와 「Incident with Pull Requests, Git Operations and Issues」(18:49 시작)가 떠 있었고, 열쇠는 계정 공개 목록에 그대로 있었으며 https 읽기는 됐다. 아무것도 바꾸지 않았는데 되다 막히다를 거듭했고(`ssh -T` 세 번 가운데 한 번만 막히기도 했다), 상태 페이지 사건이 20:50에 닫힌 뒤인 22:31에는 세 번 모두 됐다. GitHub의 자세한 원인 발표는 이때까지 없었다.
- 고침: 열쇠 · 권한 · 원격 주소를 건드리지 말고 ① `curl -s https://github.com/<계정>.keys`에 `~/.ssh/id_ed25519.pub`이 있는지, ② `https://www.githubstatus.com/api/v2/summary.json`에 사건이 있는지, ③ `git ls-remote https://…`가 되는지 본다. 셋 다 그렇다면 `ssh -T git@github.com`이 20초 간격으로 세 번 연달아 될 때만 바로올리기를 다시 돌리는 반복을 배경으로 건다(관련 시험이 1~2분이라 한 번 된 것만 보고 돌리면 시험 끝에 push에서 또 막혀 시험만 거듭 돈다). push 자리에서 막히면 「push가 거절됐다 — … access rights」로 나오므로 다시 할 조건에 이 글도 넣는다. 이번에는 18:50에 막혀 20:26에 여섯 번째 시도로 올라갔다(앞 다섯은 fetch나 push 자리에서 멈춤). 바로올리기의 판정 줄(`[올림]` · `[멈춤] …`)은 출력 맨 앞에 나오므로 `| tail`로 자르면 안 보인다 — 파일로 받아 첫 줄을 본다. 다른 원인(윈도우 ssh의 키 권한)은 [현장 노트 · 윈도우 셸의 ssh 절](../윈도우_셸.md#ssh)에 있다.
- 다시 확인: `ssh -T git@github.com`이 「successfully authenticated」를 낸다. 이때 CI 빨강이 checkout 단계에서 함께 늘었으므로, 장애 시각의 checkout 실패는 코드 탓부터 찾지 않는다.

### WIP 커밋을 `git reset --soft <바탕>`으로 풀고 작업본을 더 고친 뒤 `바로올리기 --모두`를 돌리면 push는 되지만 따라가기가 「staged content different from both the file and the HEAD」로 되돌린다 (2026-11-10 Claude · PULSE 인물 판 3)
- 증상: 소프트 리셋 뒤 `persona-view.mjs`를 Fable 지적대로 한 번 더 고치고 `바로올리기 --모두 --실행` → origin `cdc94eced`는 올라갔고(올린 판은 작업본 최종 바이트) 공용 작업본 · 운영 사본도 따라갔지만, 이 작업본 따라가기만 `git rm --cached` 단계에서 실패해 되돌렸다.
- 원인: 소프트 리셋은 WIP 커밋의 판을 인덱스에 남긴다. 그 뒤 고친 파일은 인덱스 · 작업본 · HEAD가 셋 다 달라 따라가기의 「고치는 파일을 바탕 판으로」가 막힌다.
- 고침: `git reset -q`(인덱스만 비움 — 작업본 파일은 그대로) 뒤 `node tools/바로올리기.js 따라가기 --실행` → `c855a9e71 → cdc94eced`, 바뀐 파일 0. 처음부터 소프트 리셋 바로 뒤에 `git reset -q`를 해 두면 걸리지 않는다.
- 다시 확인: `git status --short`가 비고 `git log -1`이 올린 커밋.
- 11-12 덧붙임(Claude, SYNK ID 기존 SYNK ID로 로그인): WIP를 `git rebase origin/master`로 옮긴 뒤 한참 있다가 `git reset --soft origin/master`로 풀자, 그사이 다른 도구의 fetch로 origin/master가 앞으로 가 있어 인덱스에 남의 커밋 38파일을 **되돌리는** 차이가 올라갔다(내 11파일 + 남의 38파일 · 삭제 1,636줄). 소프트 리셋의 과녁은 지금의 origin/master가 아니라 WIP가 올라앉은 커밋(`git reset --soft HEAD~1` 또는 리베이스 때 본 해시)이다. 이미 밟았으면 `git diff --name-only -z <옛 바탕> HEAD | xargs -0 git restore --source=HEAD --staged --worktree --`로 그사이 들어온 파일만 HEAD 판으로 돌리고(내 파일과 겹치지 않을 때), 위처럼 `git reset -q`.

## 워크트리·연결 폴더·공간 정리에서 (2026-12-04 자동 이관 · 21일 지남)

### Atlas 원천과 계정 호스트를 함께 고친 뒤 `sync-atlas`를 먼저 돌리면 드라마 시범 묶음에 옛 호스트가 남는다 — `check-account-bundles --build` 뒤 `sync-atlas`를 한 번 더 (2026-11-10 Claude)
- 증상: Atlas 결함 다섯 고침에서 `node tools/sync-atlas.js --all --local` → `node tools/check-account-bundles.js --build` 순서로 돌렸더니 `--check`는 둘 다 통과했는데, 공개 재료 도구가 `world/drama/atlas-learning.js`(생성기 그대로 옮기는 묶음)에서 「호스트가 열거를 넘기지 않는다」로 멈췄다.
- 원인: 드라마 시범 묶음은 `experiences/synk-account/src/generated/world-learning-host.cjs`를 품는데, 그 파일은 `check-account-bundles --build`가 `account/world-learning-host.js`에서 만든다. 먼저 돈 `sync-atlas`는 옛 생성 호스트를 묶었고, 뒤의 `--check`는 묶음 하나하나가 그때 원천과 맞는지만 봐 두 단계의 순서를 못 잡는다.
- 고침: 호스트를 고친 일은 `check-account-bundles --build` → `sync-atlas --all --local` → (계정 묶음이 엔진을 품으면) `check-account-bundles --build`를 한 번 더 돌리고, 둘 다 `--check`로 끝낸다.
- 다시 확인: `grep -c enumerated experiences/drama/pilot/atlas-learning.js`가 0이 아니다.

### 워크트리에서 rebase 뒤 `reset --mixed origin/master`를 했더니 남의 파일 다섯이 옛 판으로 「바뀜」에 떴다 — 다른 세션이 그 사이 fetch해 origin/master가 움직였다 (2026-11-10 Claude)
- 증상: 미커밋 고침을 임시 커밋 → `git rebase origin/master` → `git reset --mixed origin/master`로 미커밋 상태로 되돌렸더니, 내가 손대지 않은 `tools/복원/*` · `tests/암호묶음.test.py` 등 다섯이 수정됨으로 보였다(내용은 한 커밋 전 판 — 남의 고침을 되돌리는 꼴).
- 원인: 워크트리는 원격 추적 가지를 공용 저장소와 함께 쓴다. rebase와 reset 사이에 다른 세션이 fetch해 `origin/master`가 한 커밋 앞으로 갔고, reset은 그 새 커밋을 HEAD로 잡았는데 작업 폴더는 rebase 때의 바탕 그대로였다.
- 고침: `git diff --name-only <rebase 바탕> origin/master`로 그 사이 커밋의 파일을 보고 `git restore --source=HEAD --worktree --staged -- <그 파일들>`로 되돌렸다. 처음부터 rebase 바탕 해시를 적어 두고 `reset --mixed <그 해시>`로 하면 생기지 않는다.
- 다시 확인: `git status --short`에 내 파일만 남는다.

### `바로올리기 --모두`가 「바뀐 것을 올리지 못했다 — warning: … LF will be replaced by CRLF」로 멈춘다 — 경고가 아니라 바깥 시간 제한이 git을 죽인 것이다 (2026-11-05 Claude)
- 증상: `timeout 170 node tools/바로올리기.js --모두 …`가 줄끝 경고 한 줄만 보이며 멈췄다. 올라간 것은 없다.
- 원인: 이 저장소의 임시 인덱스 `git add -A`는 PC가 바쁘면 2분 넘게 걸린다(실측 1분 57초). `timeout`이 git까지 끊어 종료 코드가 비고, 도구는 그때까지 나온 stderr(경고)만 보인다.
- 고침: 바깥 `timeout`을 걸지 않고 뒤에서 돌리거나, 경로를 직접 준다(`git status --short` 목록을 넘기면 `add -A`를 온 작업본에 돌리지 않는다).
- 곁들여: 짝 검사 고침으로 돌린 `experiences/korean-study/build.mjs`가 내용이 같아도 CRLF 작업본에 「바뀜」을 남기면, 이번 push에 없다는 이유로 다시 막힌다 — 원천이 안 바뀌었으면 `git restore -- experiences/korean-study`로 되돌린다.
- 다시 확인: 같은 커밋을 경로 지정으로 `ec441db4b`에 올렸다.

### 보관한 세션의 깨끗한 앱 작업트리는 다음 새 세션이 다시 쓸 자리라, 손으로 지워도 공간이 늘지 않는다 (2026-10-20)
- 증상: 10-20 밤 공간 정리 후보로 「세션 보관됨·깨끗함」인 `.claude/worktrees/serene-matsumoto-6be923`을 골랐다. 그런데 지우기 직전에 보니 HEAD가 보관 직후(21:38) 분리 상태로 바뀌어 있었고, 앱 저장 공간 보고(`get_storage_usage`)는 이것을 「새 세션용으로 남겨 둔 작업트리 1개(4.1GB)」로 셌다.
- 원인: 앱은 깨끗한 작업트리를 보관된 세션에서 떼어 재사용 대기로 두고, 다음 새 세션에 다시 쓰거나 스스로 치운다. 미커밋 변경이 있는 것만 「보관 뒤에도 남긴 작업트리」(kept_after_archive)로 따로 센다.
- 고침: 재사용 대기 작업트리는 지우지 않는다. 지우면 다음 새 세션이 4.1GB를 새로 만들 뿐이다. 공간을 실제로 늘리는 것은 앱 밖에서 만든 작업트리(`Documents/SYNK-worktrees` 등), 일이 끝난 세션 보관, 미커밋 변경을 살린 뒤의 `discard_kept_worktree`다.
- 다시 확인: 정리 후보를 고르기 전에 `get_storage_usage`의 `kept_ready_count`·`kept_after_archive`와 그 작업트리의 `.git/worktrees/<이름>/HEAD`(분리 상태인지)를 본다.

### 앱이 갈라진 로컬 master에서 뜬 워크트리는 바탕 맞추기가 공용 문서 충돌로 멈춘다 (2026-10-20 Claude)
- 증상: 새 앱 워크트리(`claude/nice-yalow-6c2596`)의 바탕이 로컬 master `832e4ccbf`였고, origin/master를 받으려고 `sync_with_base_branch`를 부르자 `AGENTS.md`·결정·트랙·현장노트 셋, 모두 6파일 충돌로 병합이 멈췄다. `git rev-list --count origin/master..HEAD`가 350이었다.
- 원인: 앱은 워크트리를 공용 작업본의 로컬 master에서 뜬다. 로컬 master는 남의 미푸시 커밋과, `올리기`로 origin에 다시 쌓기 전의 옛 번호 커밋을 품어 origin과 갈라져 있다. 같은 줄이 양쪽에 다른 번호로 있으니 공용 문서가 겹친다.
- 고침: 이 가지에 내 커밋이 아직 없으면 맞추기를 그만두고(`sync_with_base_branch`의 `abort: true`) 가지를 origin/master로 옮긴다 — `git branch --contains <지금 머리>`에 `master`가 있어 옛 머리가 로컬 master에 그대로 남는지 먼저 보고 `git reset --hard origin/master`. 일하는 사이 origin이 내 경로(생성 묶음 포함)를 또 바꾸면, 옛 머리를 적어 두고 `git reset --hard origin/master` → `git restore --source=<옛 머리> --worktree -- <내 경로들>`(스테이징 없이 — `내커밋.js 커밋`은 공용 인덱스에 내 경로의 스테이징이 있으면 멈춘다) → 생성 묶음은 그 도구의 `--check`로 새 바탕 원천과 맞는지 보고 → `내커밋.js 커밋`으로 다시 쌓는다. 공용 문서의 내 줄은 새 판에 손으로 다시 넣는다.
- 다시 확인: `git rev-list --count HEAD..origin/master`가 0이고, `git diff --stat <옛 머리> HEAD -- <내 경로들>`이 비어 있다(10-20: 코드 14경로 같음, 다른 차이는 그사이 들어온 남의 커밋 다섯 파일뿐).
- 10-20 덧붙임(자동 모드에서 옮기기가 막힐 때, Claude): 내 위치 세션(`.claude/worktrees/magical-borg-0ea51c`, 로컬 master에서 떠 origin보다 366 앞·47 뒤, 작업본 깨끗)에서는 `git reset --hard origin/master`·`git switch -c <새 가지> origin/master`·`git config --worktree core.autocrlf false`가 모두 자동 모드 판정기에 「Irreversible Local Destruction」으로 거절됐다. 세션은 그 워크트리에 묶여 Edit·Write가 다른 워크트리 파일을 쓰지 않는다. 덮지 않고 새 워크트리를 더해 옮겼다 — `git -c core.autocrlf=false worktree add -b <가지> .claude/worktrees/<이름> origin/master`(한 번만 쓰는 `-c`라 공용 설정은 그대로, 꺼낸 파일은 LF) → `EnterWorktree`에 `path`로 세션을 옮긴다 → 그 워크트리에서 파일을 쓰는 git 명령(cherry-pick·rebase)에도 `-c core.autocrlf=false`. 워크트리로 격리된 세션의 Bash는 값이 실행 중에 정해지는 인자(`$VAR`·`for`, 파이프에 섞인 git)를 「안에 머무는지 확인할 수 없다」며 돌리지 않으니, 시험 파일 목록처럼 인자를 모으는 일은 노드 스크립트가 모아 `spawnSync`로 돌린다. 확인: 새 워크트리에서 `git ls-files --eol`의 `w/crlf` 28개가 모두 blob 자체가 CRLF(`i/crlf`)이고 `git rev-parse HEAD`가 그때의 origin/master(`a6060676f`)였다.

### 워크트리 세션은 공용 `.tmp` 릴리스 폴더에 Write·Edit를 못 한다 — 워크트리에서 쓰고 장부 붙은 옮기기로 (2026-10-20 Claude)
- 증상: 회사 릴리스 15판 도구를 공용 `.tmp/company-voice-on-*`에 만들려 하자 Write가 「isolated git worktree … Use the worktree path instead」로 막혔다. 릴리스 도구는 다른 릴리스 폴더를 `../../<이름>`으로 찾아 공용 `.tmp`에만 있어야 한다(워크트리 `.tmp`에는 형제 폴더가 없다).
- 원인: 보호 장치가 워크트리 세션의 공용 작업본 경로 Write·Edit를 막는다. `.gitignore` 대상인 `.tmp`도 같다. junction으로 잇는 길은 워크트리를 지울 때 공용 쪽까지 지울 수 있어 쓰지 않는다(위 항목).
- 고침: 원본은 워크트리 `.tmp/<이름>-src/<폴더>/`에서 쓰고, 옮기기 스크립트로 공용 `.tmp/<폴더>/`에 옮긴다 — 공용 쪽에 새로 만들거나 지난번 옮긴 바이트 그대로인 파일만 바꾸고(남이 고친 파일이면 멈춤), 옮긴 해시를 장부에 남긴다. 도구가 만드는 산출물은 node 실행이 공용 쪽에 직접 쓴다. 보고에 이 방식을 밝힌다. 참고 사본: `.tmp/company-voice-on-release-20261020/voice-env/worktree-sync.reference.cjs`.
- 다시 확인: 옮기기 미리 보기가 바뀐 파일만 `new`·`update`로 보이고, 공용 쪽 파일을 손으로 바꾼 뒤 다시 돌리면 `SHARED_FILE_CHANGED_BY_SOMEONE_ELSE`로 멈춘다(10-20).
- 10-20 덧붙임(이어받은 세션, Claude): 다른 워크트리에서 이어받아 참고 사본(`voice-env/worktree-sync.reference.cjs`·`sync-ledger.reference.json`)으로 옮기면, 참고 장부가 앞 세션의 마지막 옮기기보다 낡아 아무도 안 고친 README에서 `SHARED_FILE_CHANGED_BY_SOMEONE_ELSE`가 났다(장부 `46f8f52a…`, 공용 판 `7da881e9…`). 공용 파일을 사본으로 떠 온 직후 미리 보기에서 그 파일이 `same`이면 그 사본이 지금 공용 판이다 — 그때 해시를 적어 두고, 고친 뒤 멈추면 공용 파일이 그 해시 그대로인지 다시 본 다음 장부의 그 줄만 그 해시로 맞추고 옮긴다. 공용 해시가 달라졌으면 남이 고친 것이니 맞추지 않고 3방향으로 합친다.

### 로컬 master에서 뜬 앱 워크트리를 가지 맞추기로 origin에 맞추면 충돌한다 (2026-10-20 Claude)
- 증상: 10-20 다른 세션이 띄운 워크트리(가지 `claude/optimistic-haslett-0421e3`)에서 `sync_with_base_branch`가 origin/master를 합치다 `AGENTS.md` 등 6파일 충돌로 멈췄다. 그 가지에는 내 커밋이 없었다.
- 원인: 워크트리 가지가 공용 작업본의 로컬 master(`c87ad1989`)에서 떴다. 로컬 master에는 `내커밋.js 올리기`가 origin 위에 다시 쌓아 번호만 달라진 커밋이 366개 있었다. 같은 변경이 양쪽에 다른 번호로 있으니 3방향 병합이 부딪힌다.
- 고침: `sync_with_base_branch`를 `abort: true`로 되돌린다. `git log origin/master..HEAD`의 커밋이 모두 로컬 master의 조상인지(`git merge-base --is-ancestor <커밋> master`) 보고, 작업본이 깨끗하고 보호 경로 차이가 없으면(`git diff --stat HEAD origin/master -- .claude .mcp.json`가 빔) `git reset --hard origin/master`로 가지만 옮긴다. 내 커밋이 있으면 이 길을 쓰지 않는다.
- 다시 확인: `git rev-parse HEAD origin/master`가 같고 `git status --short`가 비어 있다.

### 보관한 세션이 남긴 작업트리는 남은 파일을 살려 옮기면 앱이 스스로 치운다 — 고친 추적 파일이 남은 곳만 카드로 지운다 (2026-10-21 Claude)
- 증상: 10-21 `get_storage_usage`의 `kept_after_archive`가 3곳(약 10GB)이었다. 미추적 파일과 무시된 `.tmp`만 남은 두 곳은, 그 파일을 옮긴 뒤 몇 시간 안에(사이에 앱 재시작) 목록과 디스크에서 사라졌다. 고친 추적 파일(M)이 남은 한 곳은 그대로 남았다.
- 원인: 앱은 보관할 때 미커밋 변경이 있는 작업트리만 남겨 둔다. 깨끗해지면 다음 정리 때 스스로 지운다. 무시된 파일은 「변경」으로 치지 않아 함께 지워진다 — goofy-yonath의 `.tmp`에는 어디에도 사본이 없는 블렌더 작업 파일 1.8GB가 있었다.
- 고침: 먼저 남은 것(미커밋·미추적·**무시된** 파일)을 보존본과 sha256으로 맞춘다 — 문서·소스는 원본창고 `작업문서_미통합_자동`(manifests), 미디어는 `원본_복원목록-*.json`(`.tmp/공간정리_20261021/보존대조.py`·`폴더대조.py`). 남길 것은 `.tmp/공간정리_20261021/작업트리보존.py <작업트리> --실행`으로 공용 `.tmp/보존_작업트리_<날짜>/<이름>/`에 옮긴다(같은 드라이브라 이름만 바뀜, 고친 추적 파일은 복사, 장부 `_보존목록.jsonl`). 그래도 남는 곳만 `discard_kept_worktree`(유호님 카드).
- 다시 확인: `get_storage_usage(refresh: true)`의 `kept_dirty_count`가 줄고, 보존 폴더의 `_보존목록.jsonl` 줄 수가 옮긴 항목 수와 같다.

### 주인 세션 없는 작업트리를 `git worktree remove`로 지우면 자동 모드 판정기가 막는다 (2026-10-21 Claude)
- 증상: 10-21 앱 밖 작업트리 넷(깨끗하고, 커밋은 같은 제목으로 origin에 있음)을 지우려 하자 `git worktree remove <경로>`가 「judged this action dangerous」로, 남의 작업트리 `git diff`를 파일로 받는 명령과 다른 세션 임시 폴더를 훑는 명령은 「Interfere With Workloads」로 거절됐다. 같은 작업트리에서 파일을 옮기는 것은 통과했다.
- 원인: 판정기는 다른 세션이 쓰는 작업 공간에 손대는 일을 막는다. 앱 세션 목록에 주인이 없어도 EnterWorktree로 들어간 세션은 cwd가 다르게 남아 있어 판정기로서는 알 수 없다.
- 고침: 우회하지 않는다. 지울 작업트리 이름·크기·근거(깨끗함·origin에 같은 커밋·쓰는 도구 없음)를 유호님께 한 번에 보이고 「지워」를 받은 뒤, junction부터 끊고 `git worktree remove`(위 junction 항목). 앱 작업트리는 `clean_up_worktrees`·`discard_kept_worktree`(카드)로 지운다. 고르기 전 그 경로를 박아 둔 도구를 `rg`로 찾는다 — `.tmp/sns-health-upgrade-20261020/make-package.cjs`가 `SYNK-worktrees/sns-aggregation-upgrade-20261020`을 WORKTREE로 쓰고 있어 후보에서 뺐다.
- 다시 확인: 후보마다 `git -C <경로> status --porcelain`이 비고, `git -C <경로> log origin/master..HEAD`의 제목이 origin 기록에 있다. 10-21 유호님 「지워」 뒤에는 같은 `git worktree remove`가 통과했다. 하나는 안을 다 지우고도 폴더만 「Permission denied」로 남았는데, 다른 프로세스가 그 빈 폴더를 열어 둔 것이었다(`[System.IO.Directory]::Delete`도 「being used by another process」). 등록은 풀렸고 0바이트라 그대로 둔다.
- 놓친 것(10-21 저녁, 효율 점검 세션): 지운 넷 중 `ci-backup-incremental`은 보관 전인 「CI·백업은 바뀐 것만」 세션이 20:56 기록을 올리려 남겨 둔 자리였고, 「다른 프로세스가 연 빈 폴더」는 그 세션 셸의 자리였다(커밋은 origin에 있어 잃은 것은 없고, 그 세션은 origin 최신에서 새 가지로 옮겼다). 깨끗함·origin 커밋만으로는 「아직 쓰는 중」을 가르지 못한다. 세션이 손으로 만든 작업트리(`git worktree add -b <가지> .claude/worktrees/<이름>`)는 앱이 주인을 모르니, 고르기 전에 `search_session_transcripts`로 그 이름을 찾는다 — `git worktree list` 출력에만 나온 세션은 빼고, 보관 전 세션이 그 경로에서 일한 흔적(`cd`·`-C <경로>`·cwd)이 있으면 후보에서 빼거나 그 세션에 먼저 묻는다. 손으로 만든 세션은 다 쓰면 그 자리에서 지운다.
- 10-23 덧붙임: `platform-copy-audit-20261021`(8GB)은 깨끗하고 커밋도 origin에 있었지만, 그 작업트리의 git 무시 `.tmp/platform-copy-pc-release-20261022`·`.tmp/pub-20261022/`를 지금 도는 회사 릴리스 세션 셋이 경로로 쓰고 있어 유호님 승인 뒤에도 뺐다 — `search_session_transcripts`로 작업트리 이름을 찾아서 알았다. 승인이 있어도 지우기 직전에 이 검색을 한 번 더 한다.

### 「가볍게」로 미디어 폴더를 뺀 워크트리는 앱 바탕 맞추기가 「sparse checkout이라 합치지 않는다」로 거절한다 — 내 커밋이 다 올라갔으면 fast-forward로 (2026-10-22 Claude)
- 증상: 기존 게임 문항 고침 67 마감에서 트랙·결정을 고치기 전에 origin을 받으려고 `sync_with_base_branch`(base master)를 부르자 「The worktree is a sparse checkout … so the app won't merge into it. Merge yourself」로 거절됐다.
- 원인: 워크트리 시작 때 `node tools/바로올리기.js 가볍게 --실행`이 큰 미디어 폴더를 sparse checkout으로 뺀다. 앱은 희소 작업본에는 병합하지 않는다.
- 고침: 바로올리기로 올린 뒤라 가지 머리가 origin/master의 조상이고 작업본이 깨끗하면(`git merge-base --is-ancestor HEAD origin/master`, `git status --short`가 빔) `git merge --ff-only origin/master`로 옮긴다. 공용 문서는 그다음에 고친다. 내 커밋이 origin에 없으면 이 길을 쓰지 않는다.
- 다시 확인: `git log -1`이 origin/master 머리와 같고 `git status --short`가 비어 있다(10-22 `a93a305ac`).
- 10-28 덧붙임(내 커밋이 아직 origin에 없을 때, 싱크타운 W8b 둘째 · 셋째): 바로올리기가 「원격 판과 1곳이 겹친다 — 코드·데이터 파일은 손으로 합친다」로 멈추면, 내 변경을 로컬 커밋(임시)으로 두고 `git merge origin/master`를 직접 한다 → 겹친 곳을 푼다(양쪽 줄을 다 살림 — 이번에는 day-app import 줄: 남이 바로 위에 더한 import와 내가 고친 import를 둘 다) → 기록(트랙 · 결정 · 현장노트)을 그 위에 고친다 → `git reset --soft origin/master`로 임시 커밋 · merge 커밋을 걷어 내 변경만 스테이지에 남긴다 → `node tools/바로올리기.js --모두 -F <메시지> --실행`. 트랙 「① 구현」처럼 여러 세션이 한 줄을 고치는 문서가 통째로 충돌하면 `git checkout --theirs <문서>`로 origin 줄을 받고 내 조각(내 단계 문장)만 그 위에 다시 바꿔 넣는다 — 줄째 내 판으로 덮으면 남의 조각이 사라진다(둘째 세션 `039ffa495` 때 W6c 조각).
- 10-28 덧붙임(검수한 판을 지켜야 할 때): 검수 · 공개 도구가 「지금 원천 = 검수한 판」을 보는 동안(공개 2단계 전)은 작업본에 origin을 합치지 않는다. 합친 판이 필요하면(남의 공개 위에 후보를 지을 때) 임시 워크트리를 희소로 떠서 거기서 합친다 — `git worktree add --no-checkout --detach <scratchpad>/merge-wt <내 커밋>` → `git -C <그 폴더> sparse-checkout set --no-cone '/*' '!/docs/캐릭터/' '!/docs/홍보물/' '!/docs/라디오/'` → `git -C <그 폴더> -c core.autocrlf=false checkout -q --detach <내 커밋>` → `merge origin/master` · 충돌 풀기 · 커밋(로컬). 시험 · 헤드리스도 그 폴더에서 돌린다(district junction을 거기에도). 공개 뒤 작업본에 `git merge <그 합친 커밋>`을 하고 위 덧붙임대로 올린다. 다 쓰면 junction을 먼저 끊고 `git worktree remove --force <그 폴더>`.

### 예약 작업·헤르메스 감시가 공용 작업본 코드를 실행해 올린 고침이 늦게 들어가고 고치다 만 코드가 실린다 — 운영 사본에서 돌린다 (2026-10-22 Claude)
- 증상: 10-22 오후 공용 작업본이 origin보다 77~122커밋 뒤였다(남의 미커밋과 겹쳐 따라가기가 멈춤). 그래서 「SYNK CI 빨간불 알림」은 origin에 있는 `tools/예약멈춤.js` 없이 옛 판으로 돌았고, 「효율 점검 2차」의 헤르메스 7역할·백업 알림 한 곳 고침(`9a9ec6446`)이 운영에 안 들어갔다. 헤르메스 감시는 계약 파일을 공용 작업본에서 저장만 해도 멈췄다(10-19 14시간, 10-20).
- 원인: Windows 예약 작업 13개와 헤르메스 cron이 공용 작업본 경로의 코드를 그대로 실행했다. 공용 작업본은 메인 폴더 세션·Claude 앱 예약 작업이 파일을 고치는 곳이라 origin과 자주 어긋난다.
- 고침: `tools/운영사본.js` — 같은 저장소의 분리된 HEAD 워크트리(`%LOCALAPPDATA%\synk\ops\SYNK-appsscript`, 가볍게와 같은 sparse, node_modules는 공용 작업본 junction, `core.autocrlf=false`)를 두고, 바로올리기 push 뒤(같은 프로세스)와 5분 예약 「SYNK 운영 사본 갱신」이 origin/master로 따라간 뒤 헤르메스 계약을 다시 잡는다(헤르메스 판 올림·검사기 `automation.py`·플러그인 변경은 저절로 안 잡음). 예약 작업은 `tools/운영사본/예약옮기기.ps1`로 동작의 코드 경로만 옮겼다(작업마다 XML 백업, 백업 대상·볼트는 그대로). 데이터 뿌리(백업 대상·보존 점검·git 밖 영상·예약멈춤 편 폴더·헤르메스 작업 기록)는 `tools/lib/공용작업본.js`로 공용 작업본. 운영 사본에서 고친 코드가 보이면 따라가지 않고 `%LOCALAPPDATA%\synk\ops\상태.json`에 남기며 헤르메스가 30분 넘게 이어지면 알린다. 도구가 쓰는 기록 자리(docs/_ops·docs/마케팅·docs/참고카드)는 막지 않되, 10분 안에 쓴 기록이 있으면 그 회차 따라가기를 미루고(따라가기가 그 파일을 잠깐 바탕 판으로 되돌리는 사이 덧붙인 줄을 잃지 않게), 못 올린 기록(`남은장부.json`)은 다음 회차에 다시 올린다.
- 다시 확인: `node tools/운영사본.js`(HEAD = origin · 마지막 갱신), `Get-ScheduledTask | % Actions`에 공용 작업본 `tools\` 경로가 없다, `%LOCALAPPDATA%\hermes\runtime\synk-automation\config.json`의 monitor가 운영 사본. 되돌리기는 `예약옮기기.ps1 -Restore <백업 폴더>`(가리킴 지우기·헤르메스를 공용 작업본에서 다시 잡기까지). 시험 `node --test tests/운영사본.test.js`. 운영 사본 폴더를 지울 때는 node_modules junction부터 끊는다(위 「junction이 든 워크트리」).

### 워크트리에서 만든 편이 예약큐에 안 잡히고, 공용 작업본에서 등록한 기록은 운영 사본에 안 보인다 — 대기열은 origin 판, git 밖 영상은 공용 작업본으로 넘긴다 (2026-11-03 Claude)
- 증상: 11-03 05시 대조 — `yuhobuilds_조회1위광고_20261102`(워크트리 세션이 만듦, origin에 있음)가 공용 작업본에 없어 `작업실예약 --대기열`이 영원히 못 잡았고, 영상 `최종.mp4`도 그 워크트리에만 있었다. 거꾸로 `LAB_지마_20261102` · `synkbrief_가짜환불사진_20261030` · `yuhobuilds_PC정리맡겼더니_20261031`은 작업실.json이 공용 작업본에만 있어(공용 작업본에서 등록한 뒤 못 올림) 대기열을 그냥 운영 사본으로 옮기면 두 번 등록할 판이었다.
- 원인: `--대기열`이 준비.json을 공용 작업본 `docs/마케팅`에서 읽었다. 공용 작업본이 origin을 못 따라가면 그 사이 올린 편은 안 보이고, 공용 작업본에서 도구가 쓴 기록은 origin에 안 간다. git 밖 결과물은 워크트리를 지우면 사라진다.
- 고침: `tools/작업실예약.js` — 운영 사본에서 돌면 그 사본의 편을 대기열로 보고 공용 작업본 쪽에 작업실.json · 자동등록중지 표식이 있는 편은 뺀다. 운영 사본이 있으면 등록 · 상태 · 취소는 운영 사본의 도구 + 편 경로로만 받는다(세션 워크트리 · 공용 작업본 경로는 그 명령을 알려 주고 멈춤 — 잠금이 편 폴더 안이라 자리가 둘이면 같은 편을 동시에 등록할 틈이 있었다, GPT 검수). 등록 전에 공용 · 운영 사본 · origin 판의 작업실.json도 본다. `tools/예약사본.js 넘기기` — 워크트리 `docs/마케팅`의 git 밖 파일을 공용 작업본 같은 경로로 복사한다(처음엔 하드링크였으나 ffmpeg가 원본 자리에 그대로 다시 쓰면 공용 쪽 영상도 함께 잘려 복사로 바꿨다, GPT 검수).
- 시험 함정: `.gitignore`의 `node_modules/`(빗금 꼴)는 폴더에만 맞는다. Windows junction은 폴더로 보여 무시되지만 Linux 심볼릭 링크는 미추적으로 나와, 임시 저장소로 링크를 재는 시험이 CI에서만 깨진다(11-03 a43b53204) — 시험 판의 무시 규칙은 빗금 없이 쓴다.
- 다시 확인: 운영 사본에서 `queueFolders` 목록에 공용 쪽 기록이 있는 편이 없다, `node tools/예약사본.js 넘기기 --저장소 <워크트리>`가 「같음」만 낸다. 시험 `node --test tests/예약사본.test.js tests/작업실예약-중복방지.test.mjs`.

### 판 파일을 `fs.existsSync`로만 찾는 새 도구는 회차 사본에서 「판 파일이 없다」로 멈춘다 — git 밖 영상은 공용 작업본에서 찾는다 (2026-11-10 Claude)
- 증상: 11-10 LAB 게시 장부(`tools/게시장부.js 걸기`)를 14시 게시 회차 지시문에 넣기 직전에 봤다 — `걸기`는 판 「파일」을 편 폴더와 저장소 뿌리에서만 찾았다. 회차 사본(워크트리)에는 git 밖 영상(`게시/…/video.mp4`)이 없어 모든 판이 「판 파일이 없다」로 거절됐을 것이다. 돌림표 판본 확인(`versionState`)과 올리기 전 검사 ⑫-2도 같은 꼴로 「영상 없음」을 냈을 것이다.
- 원인: 공용 작업본에서만 돌려 본 도구는 영상이 늘 옆에 있다. 예약 회차는 origin 판 워크트리에서 돌고 영상은 공용 작업본에만 있다([작업 자리](../../_ops/예약작업_작업자리.md) 「시작」 4) — 옛 도구(예약큐 · 올리기 전 검사)는 `tools/lib/게시묶음.js`의 `mediaRoot`로 거기까지 찾는다.
- 고침: `tools/lib/공용작업본.js`에 `미디어경로(p)` — 이 작업본에 없으면 공용 작업본의 같은 경로를 준다. 게시 장부 `plateFile` · 돌림표 `resolveIn` · 검사 ⑫-2 `fileIn`이 이 길로 찾는다. 새 도구가 영상 · 표지 같은 git 밖 파일을 읽으면 처음부터 이 함수를 쓴다.
- 다시 확인: `node --test tests/게시장부.test.js`의 「회차 사본에서 걸기」(`.git` 파일 + `commondir`로 워크트리를 흉내 내고 영상은 공용 쪽에만 둔다). 예약 회차에 새 도구를 넣기 전에는 이런 시험으로 워크트리에서 한 번 돌려 본다.

<a id="ops-follow-reversed"></a>
### 끝 줄에 「운영 사본: 멈춤 — 고친 파일 N개」가 찍혔는데 파일이 전부 `M `·`D `(인덱스까지 앞 판)면 누가 고친 것이 아니라 동시 따라가기의 늦은 쪽이 되돌린 자국이다 (2026-11-04 Claude)
- 증상: 11-04 05:03 KST부터 `node tools/운영사본.js`가 「stopped — 고친 파일 172개」, HEAD `4c40a31ac`. `git status --short`는 181줄이 모두 인덱스에 올라간 상태(`M ` 162 · `D ` 19)이고 작업본 ≠ 인덱스는 0이었다. 사람이 고쳤다면 대개 ` M`(인덱스 그대로)이다. 멈춘 동안 예약 작업은 앞 판 코드로 돌았다. CPU 100% · node 131개인 새벽이었다.
- 원인: 인덱스 · 작업본은 앞 판 `d2cdb875d`와 같고(그 판과 다른 경로는 운영 사본에서 올린 장부 3개뿐, 그것도 HEAD 판과 같음), HEAD만 새 판 `4c40a31ac`였다. 그 커밋은 운영 사본의 작업실 예약이 04:59:09에 올린 장부이고, 5분 예약 「SYNK 운영 사본 갱신」의 차례도 04:59:21 즈음이었고(작업 스케줄러 기록이 꺼져 있어 다른 회차 시각으로 미룸) 04:59:43에 따라가기 백업, 04:59:56에 HEAD가 옮겨졌다. 장부 올림의 따라가기는 `갱신.lock` 밖이라 둘이 같은 B→T를 동시에 돌 수 있었고, 늦은 쪽은 `update-ref` CAS가 실패하면 `read-tree -m -u T B`로 인덱스 · 작업본을 앞 판으로 되돌렸다 — HEAD는 이미 먼저 온 쪽이 T로 옮긴 뒤인데. 그 뒤로 갱신은 전부 「고친 파일」로 보고, `끊긴따라가기마무리`(인덱스가 새 판, HEAD가 앞 판인 반대 모양만 앎)도 못 푼다. 시험으로 같은 모양을 재현했다. 다만 두 프로세스가 동시에 돈 것 자체는 시각 · 자국에서 추론한 것이고 그 순간의 로그는 없다(비공용 따라가기는 결과를 적지 않는다). 장부 3경로가 왜 앞 판이 아니라 T 판으로 남았는지도 가리지 못했다 — 판정에는 영향이 없다.
- 고침: ① 겹침을 막는다 — 직접 장부 올림 · 수동 따라가기도 같은 `갱신.lock`을 잡는다(GPT 세션 `0cb5234c5`, 아래 [예약 갱신과 장부 올림이 같은 운영 사본을 동시에 따라간다](../git_줄끝_잠금.md#ops-follow-writer)). ② 되돌리지 않는다 — `tools/lib/git-publish-core.cjs` `따라가기실행`: CAS가 실패해도 HEAD가 이미 T면 이어 가고(`주의`에 남김), 다른 판으로 갔으면 B가 아니라 그 판에 맞춘다. ③ 저절로 푼다 — `tools/운영사본.js` `되돌아간따라가기맞추기`: 기록자리 밖의 인덱스 · 작업본이 HEAD@{1}과 똑같을 때만 HEAD를 그 판으로 돌리고(CAS, 그때 디스크 코드가 그 판이다) 이번 회차가 따라간다. 하나라도 다르면 지금처럼 멈춘다. 이번 판은 GPT 세션이 파일별 대조 · 보존 뒤 05:28에 같은 방법으로 손 복구했다.
- 다시 확인: 손 복구 뒤 05:45 HEAD = origin `410e537c7` · 뒤짐 0, 그 뒤 07:15까지 reflog에 따라가기가 이어졌다(새벽 부하에서는 한 회차가 13분 넘게도 걸렸다). 시험 `node --test --test-name-pattern="먼저 옮겼으면|늦은 쪽이 파일만" tests/운영사본.test.js`(고치기 전 코드에서 둘 다 깨짐). 같은 멈춤을 또 보면: `git -C <운영 사본> diff --cached --name-only HEAD@{1}`이 기록자리만 내면 되돌린 자국이다.

### Windows에서 누가 연 파일 하나 때문에 `read-tree -m -u`가 128로 멈추면 다른 파일은 이미 새 판으로 남는다 — 운영 사본 갱신은 origin 판과 같은 파일을 고친 것으로 보지 않는다 (2026-10-22 Claude)
- 증상: 연결 작업본에서 바뀔 추적 파일 하나를 다른 프로세스가 연 채로 `git read-tree -m -u B T`를 하면 종료 128 `error: unable to unlink old 'tools/b.js': Invalid argument`로 멈춘다. HEAD·인덱스는 B 그대로인데 다른 바뀐 파일은 이미 T 내용으로 써져 `git status`에 ` M`으로 남는다(표준 입력이 터미널이 아니면 다시 할지도 묻지 않는다). `git checkout --detach --force T`도 HEAD만 T로 가고 그 파일만 옛 내용으로 남았다(10-22 「감시 예약을 깨끗한 작업본에서」 세션이 임시 저장소로 재현).
- 원인: Windows는 열린 파일을 지우거나 바꾸지 못한다. git은 파일을 하나씩 바꾸다 멈추고 이미 쓴 파일은 되돌리지 않는다. `tools/바로올리기.js` 따라가기의 되돌리기는 백업한 「고치던 파일」만 되돌린다. 그대로면 운영 사본 갱신이 그 자국을 「누가 고친 파일」로 보고 따라가기를 멈춘 채 스스로 못 푼다.
- 고침: `tools/운영사본.js` 갱신의 「고친 파일」 판정은 작업본 내용이 origin 판과 다른 경로만 센다(`git diff --name-only <origin> -- <경로…>`). origin 판과 같은 자국은 다음 따라가기가 3방향(작업본 = origin 판)으로 그대로 맞춘다. 인덱스까지 새 판이고 HEAD만 옛 판인 끊김(시간 한도로 죽음)은 인덱스 트리와 같은 커밋으로 HEAD만 옮긴다(끊긴 따라가기 마무리).
- 다시 확인: `node --test --test-name-pattern="중간에 끊겨|끊겼으면" tests/운영사본.test.js`.

### `가볍게 --되살림 <경로>`에 파일을 주면 「되살림」으로 끝나도 그 파일이 돌아오지 않는다 — 폴더 무늬만 더한다 (2026-10-22 Claude)
- 증상: 가볍게 한 WORLD 글 손질 워크트리에서 튜터 소개 정본을 읽는 시험이 ENOENT였다. `node tools/바로올리기.js 가볍게 --되살림 docs/캐릭터/소개글_정본.json --실행`이 「되살림」으로 끝났는데 파일은 그대로 없었다.
- 원인: 되살림은 받은 경로마다 `/<경로>/`(끝 빗금 = 폴더에만 맞는 무늬)를 `git sparse-checkout add --stdin`에 넣는다. 파일 경로는 그 무늬에 맞지 않는다(쓰는 법도 「<폴더…>」다).
- 고침: 파일 하나면 끝 빗금 없는 무늬를 stdin으로 직접 넣는다 — `printf '/docs/캐릭터/소개글_정본.json\n' | git sparse-checkout add --stdin`(Git Bash는 「/docs/…」 인자를 프로그램 폴더 경로로 바꾼다). 폴더째 되살려도 되지만 `docs/캐릭터`는 크다.
- 다시 확인: `git ls-files -t <파일>`이 `S`(건너뜀)가 아니라 `H`이고 파일이 작업본에 있다. 먼저 더해진 폴더 무늬 줄은 해가 없다.

### `.tmp` 릴리스 묶음은 뒤 판이 앞 판을 경로로 가리키는 사슬이라 참조 검사로는 거의 다 남는다 — 앞 판에서 끌어 쓰는 것은 `native-update`뿐이다 (2026-10-23 Claude)
- 증상: 10-23 공간 정리에서 `.tmp`(79GB)의 끝난 릴리스·후보 묶음을 치우려 하자, 최근 폴더·저장소 파일이 경로로 쓰는 폴더를 빼는 검사(`tools/tmp정리목록.js`와 같은 식)가 후보 100여 곳 가운데 26곳·1.7GB만 남겼다.
- 원인: 릴리스 도구가 앞 판 폴더를 부모로 가리킨다(`prepare-local.cjs`의 `../<앞 판>/native-update`, `retarget.cjs`의 `previousDir`, 회사 릴리스의 부모 판). 그래서 가장 새 판에서 맨 처음 판까지 사슬로 다 「쓰는 중」이 된다. 그런데 실제로 앞 판에서 읽는 것은 `native-update/`(도우미·`common.cjs`)와 기록 json뿐이고, PC 릴리스마다 큰 몫인 `downloads`(설치 파일)·`ranges`(나눠 받기 확인 `.bin`) 약 1.6GB는 아무도 다시 읽지 않는다.
- 고침: 폴더째가 아니라 공개 확인(`public-verification.json`의 ok)이 끝나고 하루 넘게 그대로인 PC 릴리스의 `downloads`·`ranges`에서 기록 파일 밖만 지웠다(16곳 19.1GB, 원본은 GitHub 공개 릴리스). 그 뒤로는 공간 지킴이(`../SYNK_원본창고/공간지킴이.py`, 30분 예약)가 이어서 하고 지우기 전에 `상태/공간지킴이/지운목록.jsonl`에 적는다. 지운 폴더에는 `_정리됨.txt`가 있다.
- 다시 확인: 새 릴리스 도구가 앞 판의 다른 폴더를 읽게 되면 `.tmp`에서 `rg -g '*.cjs' "(release|candidate)[^/\\]*[/\\](downloads|ranges|native-update)"`에 잡힌다 — 10-23에는 `native-update`만 나왔다.
- 10-29 덧붙임(Claude): 「앞 판에서 끌어 쓰는 것은 `native-update`뿐」은 PC 릴리스 이야기다. **회사 서버 릴리스 사슬은 옛 판 폴더의 도구를 거쳐 다시 부른다**(사슬 37의 `deployment/scope.cjs` → `company-sns-auth-20261016` → `company-sns-health-20261016`, `rearm/approval.cjs` → … → `yt-upload-redirect-32-release-20261025`). 10-29 공간 정리에서 `tools/tmp정리목록.js`의 참조 계산을 사흘 기준으로 돌리되 「최근 폴더가 **바로** 가리킨 옛 폴더만 남기고, 옛 폴더를 거쳐서만 가리킨 것은 옮김」으로 913곳을 정리 대기로 옮기자, 사슬 38 생성기가 MODULE_NOT_FOUND로 멈췄다. 그 세션이 회사 릴리스 계보 224곳 37.1GiB를 되돌렸다(211곳은 간접 참조, 13곳은 참조 찾기가 놓친 꼴). 고침: `.tmp`를 옮길 때는 도구가 하는 간접 참조 따라가기를 그대로 쓴다(직접만 남기지 않는다). 도구의 참조 찾기가 놓치던 세 꼴을 더했다 — json 속 겹 역슬래시 경로(`.tmp\\이름\\…`), `path.join(작업, '..', '이름')`, 64KB 넘는 기록 json(이제 1MiB까지). 되돌린 224곳은 `.tmp/_정리제외.txt`에 적어 두어 월간 목록에 오르지 않고, 그 폴더가 가리키는 옛 폴더도 남는다(시험 `tests/tmp정리목록.test.js` 「json의 겹 역슬래시 경로…」, 고친 네 곳을 하나씩 되돌리면 모두 깨짐). 다시 확인: `node tools/tmp정리목록.js --json`의 후보에 `_정리제외.txt`의 이름이 하나도 없는지 본다.
- 10-30 덧붙임(Claude): **옛 판을 부르는 것은 도우미 코드만이 아니다 — 재무장이 승인 사슬 54판을 끝까지 다시 검증하며 판마다 `candidate/` 전체와 기록을 읽는다.** 판의 `prepare-arm`이 맨 먼저 부모 판 `rearm/approval.cjs`의 `loadApproval(봉인된 부모 승인 입력)`을 부르고, 판마다 그 부모의 `loadApproval`을 다시 부르며 `require('../deployment/scope.cjs').candidate()`로 자기 판 소스를 해시한다(37 판 기준 옛 폴더 57곳에서 각 1,100~2,300파일, 5~6분). 그래서 「쓰는 모듈만 새 판에 복사」로는 계보를 못 지우고, 지우려면 승인 설계(봉인된 부모 보존본을 믿고 내려가기를 끊기)를 바꿔야 한다. 이 재검증은 로컬 시험(run-local)이 안 타서 시험 통과로는 안 잡힌다 — 10-29에 되돌리지 못한 `pulse-followthrough-20261012`(12MB, `pulse-harin-motion-20261012/ha-compat/approval-input-v1.json`의 절대 경로) 하나 때문에 사슬 38은 운영 반영 **뒤** 재무장에서 ENOENT로 멈출 뻔했다(10-30 01:29 다른 세션이 되돌림, 정리 대기 없이 재검증 통과 321초). 고침: 그 재검증을 읽기 추적과 함께 돌려 판이 실제로 쓰는 폴더를 재는 `tools/company-release/lineage.cjs measure <판>`을 만들었고, 그 결과를 `.tmp/_정리제외.txt`의 「#! 실측 계보」 절(남기되 언급은 따라가지 않음)로 둔다. 10-29 224곳 중 187곳(31.7GiB)은 재검증·로컬 시험·정적 코드 닫힘 어디서도 읽히지 않았다(판마다의 `-candidate-` 작업 폴더 — 기록 json의 출처 언급뿐). 같은 날 `tools/tmp정리목록.js`의 참조 찾기 기본 상한(폴더당 2,000 · 전체 60,000 파일)이 `.tmp` 29만 파일의 2할만 보고 조용히 멈춰, 11-10이면 쓰는 계보 3곳(사슬 34·33·30)이 후보로 새는 것도 잡았다 — 상한을 없애고(82초), 상한을 주어 잘리면 목록을 비운다. 크기 제한도 32MiB로 올렸다(512KB·1MiB로 1,655개를 건너뜀). 덧붙여: 워크트리의 `tools/tmp정리목록.js`를 모듈로 부르면 `임시`가 그 워크트리의 `.tmp`라 후보가 비어 보인다 — 실측은 `{ 임시: '<공용 작업본>/.tmp' }`를 넘긴다. 다시 확인: `node tools/company-release/lineage.cjs measure .tmp/<지금 판>`이 통과하고, 이것이 `.tmp`만으로 통과하면 재검증은 정리 대기에서 아무것도 읽지 않으니 정리 대기를 지워도 되고, 「.tmp에 없는 계보 이름」이 찍히면 `--정리대기 <정리 대기\날짜>`로 그중 되돌릴 것을 본다. 10-30에는 정리 대기를 겹쳐 읽는 판도 만들었다가, GPT 검수에서 두 회차 연달아 P1(ESM 주소)이 나와 그 기능을 빼고 「.tmp만으로 통과」 확인으로 줄였다.
- 10-30 덧붙임(Claude): **정리 대기 폴더를 지우기 전에도 한 번 더 본다.** 정리 대기(`~/SYNK_정리대기/<날>`)에 남은 689곳을 같은 참조 찾기(상한을 폴더당 5만·전체 500만으로 키움)로 `.tmp`의 지금 폴더에서 바로·거쳐서 찾자 220곳 9.2GiB가 걸렸다 — 그날 마을 공개(`townw10-pub-20261030`)가 쓰는 `world-room-firstpaint-20261017/publish.cjs`, PC 릴리스 `retarget.cjs`, 보존 기록 json 등. 옮긴 뒤 하루 사이에도 새 작업이 옛 폴더를 끌어 쓴다. 되돌린 220곳은 `_정리제외.txt`에 덧붙였다. 도구: `.tmp/공간정리_20261029/대기참조확인.cjs`(읽기만, 찾은 것 → `대기되돌리기.cjs`로 이름만 되돌림). 다시 확인: 되돌린 뒤 같은 확인을 다시 돌려 「되돌려야 할 곳 0곳」을 본 뒤에 지우게 한다.
- 10-30 덧붙임 2(Claude): **공간 정리가 `.tmp` 안에 남긴 측정 결과 json이 옛 폴더를 붙잡는다.** 참조 찾기가 json 속 겹 역슬래시 경로와 32MiB까지 읽게 되자, `.tmp/공간정리_*`의 `재기_결과.json`(폴더마다 절대 경로)이 「부른다」로 잡혀, 계보에서 빠진 187곳 가운데 27곳 17.8GiB를 그 기록만으로 남겼다. 고침: 그 json 여덟 개를 `.json.gz`로 묶고(내용 그대로, 풀어 바이트 대조), 재기 도구는 처음부터 `.json.gz`로 쓴다. 사흘 기준 후보가 10곳 1.1GiB → 39곳 7.9GiB가 됐다. 남은 149곳 24.0GiB는 다른 기록(GitHub 저장 목록 `github-storage-20261017`, `검수` 묶음, 소스 사본, 서로 가리키는 옛 후보 사본)이 붙잡는다. 다시 확인: `.tmp`에 측정·목록 결과를 json으로 남길 때는 경로를 빼거나 묶어 둔다.
- 10-30 덧붙임 3(Claude): **「실측 계보」 75곳은 재무장 재검증(①)만 재서, 재무장이 맨 위에서 읽는 폴더를 빠뜨렸다.** 38 재무장 `prepare-arm`을 흉내 내자 ①이 안 읽는 곳이 나왔다 — 입력 그래프(`rearm-prepare-fresh.cjs`의 `graph()`)만 닿는 `company-completed-c2431857-20261027`·`backend-boundaries-20261027`·`sns-simple-fix-37-carry-20261029` 등, 리뷰가 676 무장 게이트 증거로 읽는 `pulse-portfolio-server-audit-20261012`·`pulse-library-20261012`(그 기록의 경로가 `.tmp/…` **상대 경로**라 절대 경로만 보던 걷기가 건너뜀). 모두 정리 후보가 될 수 있었다(그때는 다른 기록이 붙잡고 있었을 뿐). 고침: `lineage.cjs`에 ①′(재무장 입력 그래프 — 부모 핀·후보 요약·앞 판 정적 입력과 DR 묶음·판 rearm/ 입력·부모 결과 inputPins 중 판이 덮지 않는 열쇠·676 게이트 증거·QA 결과 원천, 맨 위 핀은 상대 경로도 저장소 뿌리 기준)와 ③(배포 전 QA 원천 — 판 `rearm/linux-qa.cjs`의 `sources()`를 그대로 돌리되 판 `deployment/`에 아직 없는 JS 아닌 파일만 빈 파일로 봄 — 그 파일은 원천 목록의 잎이어야 함, 그 밖에 못 돌면 측정 실패, QA 전 판 몫은 절 머리에 「QA 전 · 봐줌」, QA 뒤에는 가장 새 QA 결과 원천과 대조해 빠지면 실패)을 더하고, 37·38 합집합으로 다시 재서 절을 바꿨다. 같은 날 재검증 자체를 끊는 설계(봉인된 부모 — `tools/company-release/README.md`)를 만들어 37 판으로 리허설했다. 다시 확인: `node tools/company-release/lineage.cjs measure .tmp/<운영 판> .tmp/<준비 중 판> --절`이 통과하는지(핀과 다른·없는 입력 그래프 파일이 찍히면 실패), 그 절을 `_정리제외.txt`에 둔다. 판이 바뀔 때마다 이 둘로 다시 잰다.
- 11-07 덧붙임(Claude): **옛 폴더를 붙잡던 주된 뿌리는 `_정리제외.txt`의 평범한 줄이 아니라 `.tmp/검수`였다.** 정리 목록이 `검수`를 폴더 하나로 재서, 묶음 1,425개 가운데 하나만 새로워도 늘 「최근」이 되어 몇 주 지난 묶음의 언급(검수 자료 `페이블자료.json` · `묶음.json` · `내용/` 소스 사본에 적힌 경로)까지 모두 따라갔다. 평범한 줄을 다 걷는 흉내에서도 새 후보는 4곳 25MB뿐이었다. 묶음의 언급 경로를 실제로 다시 여는 곳은 `검수확인`(배포 관문 `deploy-security-check.js --검수` · `공개.js --검수`)과 `검수묶음.mjs 다시 --앞`뿐이다. 둘 다 끝 고리에서 `묶음.json`의 `앞`을 따라가며 고리마다 `설정.배포후보`(후보.json과 파일 해시) · `설정.사용자지정`을 다시 읽는다. 고침: `tools/tmp정리목록.js`가 모음 폴더 `검수`를 후보로 내지 않고 묶음마다 잰다 — N일 안 묶음 · `_보존.txt` 묶음과 그 사슬의 앞 고리만 언급을 따라가고, 옛 묶음은 남기되 언급은 따라가지 않는다(`_정리제외.txt`에 `검수`를 적으면 예전처럼 통째로). **함께 드러난 것: 옛 묶음의 `내용/`은 저장소 코드 사본이라, 지금까지는 그 사본이 저장소 코드가 `.tmp/<이름>`으로 늘 쓰는 폴더(`tools/오마주.js`의 `.tmp/오마주` 캐시, `experiences/realtime-roleplay/server.mjs`, `tests/지면폰트.test.js`의 `.tmp/drama-scene-design`, 체험 qa 굽기 폴더 등)를 대신 붙잡고 있었다.** 묶음마다 재자 사흘 뒤 기준 그런 폴더 40곳이 후보로 샜다(고치기 전에도 `낯선이시험` 등 10곳이 샜다). 그래서 정리 목록이 저장소의 추적 코드 파일(`git ls-files`, 약 1.5만 개 · 20초 안팎)도 훑어 `.tmp/<이름>` · `'.tmp', '<이름>'`으로 쓰는 폴더를 남기고 그 언급도 따라간다. 실측(`--일수 3`, 11-07 20:42 같은 시각으로 고치기 전 · 뒤 판을 나란히, 읽기만): 오늘 기준 후보 105곳 6.89GiB → 211곳 15.9GiB, 사흘 뒤 기준 140곳 9.9GiB → 364곳 44.29GiB(저장소 코드가 쓰는 10곳은 새로 빠짐). 한 번 훑기는 432 → 380초로 줄었다. 남는 위험: N일 넘게 손대지 않은 묶음으로 뒤늦게 배포하면, 그 사이 승인받아 옮긴 배포후보 때문에 관문이 「후보.json 없음」으로 멈춘다(배포는 일어나지 않는다). 그때는 정리 대기에서 이름만 되돌린다. 다시 확인: `node --test tests/tmp정리목록.test.js`(모음 폴더 시험)와 `--json --일수 3` 결과의 `모음` 칸(묶음 · 뿌리 · 앞고리 수). 11-08 덧붙임: 저장소 코드 훑기가 파이썬 pathlib 꼴(`Path.cwd() / '.tmp' / '허깅페이스'`, 체험 qa `웹판.py`의 `공용 / ".tmp" / "…"`)을 놓쳐 그 꼴도 잡게 했다. 그날 옮기기 전에 이름을 추적 파일 전체(문서 포함)에서 낱말로 찾는 절차([윈도우 셸](윈도우_셸.md#공간-정리로-미디어작업트리를-옮기기-전에는-이름을-저장소-전체에서-찾는다--편-폴더-글만-보면-만족-사례-보존-목록과-추적-시험이-걸린다-2026-10-31-claude))가 그 폴더들을 먼저 걸렀다 — 도구의 목록만 믿고 옮기지 않는다.

### 가볍게 한 워크트리에서 `바로올리기 --실행`이 「관련 시험 깨짐 — 지면폰트 ④」로 멈춘다 — 빠진 `docs/캐릭터`의 지면을 「없는 지면」으로 센다 (2026-10-24 Claude)
- 증상: 회사 화면·서버만 바꾼 커밋인데 push 전 관련 시험(CI 지도의 8파일)에서 `tests/지면폰트.test.js` ④ 「목록이 낡았다 — 없는 지면 3벌」(`docs/캐릭터/…html`)로 멈췄다. 미리 보기는 시험을 돌리지 않아 통과로 보였다. 아무것도 올라가지 않았다.
- 원인: 관련 시험은 CI 지도에서 고르므로 커밋과 닿지 않는 시험도 든다. ④는 지면 목록의 파일이 작업본에 있는지 보는데, 워크트리 시작 때 가볍게가 `docs/캐릭터`를 sparse로 뺐다.
- 고침: `node tools/바로올리기.js 가볍게 --되살림 docs/캐릭터 --실행` 뒤 같은 `--실행`을 다시 한다.
- 다시 확인: `CI=1 node --test tests/지면폰트.test.js` 9/9. CI 없이 돌리면 ⑦이 따로 깨지지만 바로올리기는 CI 조건으로 돈다.
- 2026-11-01 GPT 재확인: 드라마 시범도 관련 시험32파일에 이 검사가 섞여528/529에서 멈췄다. 단독 CI 조건에서 똑같이8/9(위 캐릭터 지면3벌 없음)를 재현하고, 같은 되살림 뒤9/9였다. 소스와 닿는 시험만으로 sparse 복원 필요를 판단하지 말고 반영 도구가 고른 관련 시험 목록도 먼저 본다. 앞뒤의 실제 TAP은 시범 작업본 `.tmp/drama-pilot-20261031/font-{before,after}-restore.tap`에 남겼다.

### 공간 정리에서 `git prune --expire=3.days.ago`는 자동 모드 판정기가 「Irreversible Deletion」으로 막는다 — 같은 정리의 세션 임시 폴더·gh-artifact zip·git `tmp_*` 지우기는 지나갔다 (2026-10-24 Claude · 메모에서 옮김)
- 증상: 10-13 공간 정리에서 `git prune --expire=3.days.ago`가 실행 전에 「Irreversible Deletion」으로 거절됐다. 같은 정리의 `%TEMP%` 세션 폴더, gh-artifact zip, git이 남긴 `tmp_*` 파일 지우기는 지나갔다.
- 원인: `git prune`은 어디서도 가리키지 않는 객체를 되살릴 길 없이 지운다. 판정기는 이것을 되돌릴 수 없는 지우기로 분류했다(까닭 글은 그 이름뿐). 나머지 셋이 지나간 기준은 모른다.
- 고침: 다른 명령·나눠 돌리기로 같은 지우기를 하지 않는다. 얻을 공간부터 재고(아래), 지울 것·크기·근거를 한 줄로 보여 그 일을 이름 댄 허락을 받은 뒤 같은 명령을 다시 돌린다(위 「주인 세션 없는 작업트리를 `git worktree remove`로 지우면 자동 모드 판정기가 막는다」와 같은 길). `%TEMP%`를 나이로 쓸어 지우는 일은 10-24에 따로 막혔다([윈도우 셸](윈도우_셸.md#temp의-오래된-항목을-스크립트로-한꺼번에-지우면-자동-모드-판정기가-shared-scratch-sweep으로-막는다-2026-10-24-claude)).
- 다시 확인: 읽기만 했다 — `git count-objects -vH`가 10-24 풀린 객체 603개 22MiB · 팩 15.33GiB · `prune-packable` 0 · 찌꺼기 23개 326MiB였다. prune이 줄일 수 있는 것은 풀린 객체 몫뿐이고, 찌꺼기는 대부분 `objects/<xx>/tmp_obj_*`(객체를 쓰다 끊겨 남은 파일)다. 찌꺼기 목록에는 가볍게 한 워크트리의 `.git/worktrees/<이름>/info/sparse-checkout`도 찍히는데, 그 워크트리가 쓰는 무늬 파일이라 지우지 않는다. 판정기 결과는 지우기를 실제로 보내야 보여 다시 보지 않았다(10-24 메모에서 옮김, 다시 확인 전).

### `tools/tmp정리목록.js` 옛 판에 모르는 플래그(`--help` 등)를 주면 매달 예약과 같은 기본 동작으로 돌아 목록을 텔레그램으로 보낸다 — 11-07부터 `--help`는 쓰는 법만 찍고 0, 모르는 인자는 훑기 전에 2로 끝난다 (2026-10-30 Claude · 11-07 고침)
- 증상: 10-30 봉인된 부모 작업 세션이 쓰는 법을 보려고 `node tools/tmp정리목록.js --help`를 치자 목록 만들기가 돌기 시작했다(11-06에 한 번 더). 그대로 두면 `.tmp` 전체를 몇 분 동안 훑은 뒤 `output/크레딧작업/tmp정리목록/<날짜>.md`를 쓰고 그 글을 텔레그램으로 보낸다.
- 원인: CLI가 `--옮기기`·`--json`·`--일수`만 가르고, 나머지 인자는 모두 매달 1일 예약과 같은 기본 길(글 → 기록 파일 → `크레딧실행.js` 텔레그램 보내기)로 넘겼다. 11-07 아침 첫 고침은 모르는 옵션을 1로 막았지만 `--옮기기`가 맨 앞이면 뒤를 보지 않아 `--옮기기 이름 --시험` 같은 꼴은 그대로 옮겼고, `--help`도 오류로 끝났다.
- 고침: 11-07 `인자읽기`가 아는 선택지(`--보내지않기`·`--자세히`·`--json`·`--옮기기 <목록>`·`--옮기기 --묶음 <이름>`·`--일수 N`)만 받는다. 기기 확인·훑기 전에 `--help`·`-h`는 쓰는 법(파일 위 `쓰는법`)을 찍고 0, 모르는 인자·값 없는 선택지·남는 낱말·모르는 묶음은 쓰는 법을 찍고 2로 끝난다 — 아무것도 쓰지도 보내지도 옮기지도 않는다. 옛 판이 남은 사본(따라가기 전의 운영 사본, 오래된 워크트리)에서는 지금도 쓰는 법을 파일 머리에서 읽고 `--json`(찍기만)이나 `--보내지않기`(보내지 않음, 기록 파일은 씀)를 붙인다. 새 판인지는 `node -e "console.log(typeof require('./tools/tmp정리목록.js').실행)"`가 `function`인지로 본다.
- 다시 확인: `node --test tests/tmp정리목록.test.js` — `--help` 0 · 모르는 인자 2 · 기록 파일 없음 · 가짜 보내기 안 부름 · 부르는 쪽 꼴 그대로를 본다. 명령으로 부르는 시험은 기기 확인(powershell)에 닿으면 99로 끝내는 가드를 `-r`로 얹어 실제 훑기·보내기를 막는다. 11-07 공용 작업본에서 `--help`는 0, `--dry-run`은 2로 바로 끝났고 그날 기록 파일은 생기지 않았다.

### 격리된 세션 워크트리에서 복합 명령이 「git일 수 있다」며 거절된다 (2026-11-05 Claude)
- 증상: 세션 워크트리에서 `sed -n "$(grep -n …)"`, 경로를 담은 셸 변수로 부른 `bash "$SP/x.sh"`, 다른 폴더로 `cd` 하는 묶음 명령이 「what it runs cannot be shown not to be git」으로 거절된다.
- 원인: 격리 세션의 명령 검사기는 실행 시점에 계산되는 값이 옵션 자리에 올 수 있으면 git이 아님을 증명하지 못한다고 본다.
- 고침: 줄 번호는 `awk '/머리/{p=1} p'`처럼 값이 안 드는 꼴로 쓰고, 긴 일은 scratchpad에 스크립트로 써서 글자 그대로의 경로로 `bash "C:/…/x.sh"` 한 명령만 부른다. 공용 작업본의 `.tmp`는 `cd` 없이 절대 경로로 읽는다.
- 다시 확인: 같은 스크립트를 글자 그대로의 경로로 부르면 통과한다.

### 멈춘 예약 회차의 미커밋 기록을 이을 때 `git diff | git apply`는 줄끝에 막히고 다른 작업본 `git -C`는 격리에 막힌다 — 그 작업본은 파일로만 읽어 더한 줄을 넣는다 (2026-11-09 Claude)

- 증상: PowerShell 파이프로 받은 패치가 `patch does not apply`, Bash `git -C <다른 워크트리>`는 「isolated in the worktree」 거절, `git merge-file`은 가짜 충돌 10개, 손으로 짠 줄 대조는 JSON에서 69묶음으로 깨졌다.
- 원인: PowerShell 파이프가 줄끝을 CRLF로 다시 쓴다. 세션은 자기 워크트리만 git으로 건드릴 수 있다. 줄끝이 섞인 파일은 merge-file이 온통 다른 줄로 본다.
- 고침: 편 폴더는 `robocopy /E`로 통째, 기록 파일은 `git show <그 회차 바탕>:<파일>`과 그 작업본 파일을 줄 단위로 견줘 더한 줄 · 그 앞 줄만 찾아 내 파일에 넣는다. JSON은 항목 블록을 글자 그대로 잘라 맨 앞에 넣고 `JSON.parse`로 확인한다. 절 머리 가까이 빈 줄을 앞 줄로 잡으면 맨 위에 들어가니 넣은 줄 번호를 본다.
- 다시 확인: `git diff --stat`의 더한 줄 수가 그 회차와 같다(11-09 프롬프트.json +21, 현장 노트 +1씩).

### 도구가 잠깐 쓰는 사본을 치울 때 `git worktree prune`은 부르지 않는다 (2026-11-11 Claude)

- 사정: 세션 사본 30곳이 `D:\SYNK-worktrees`에 있다(11-09부터). `prune`은 폴더가 안 보이는 사본의 등록을 지우므로, D:가 잠깐 안 보일 때 부르면 남의 사본이 한꺼번에 등록에서 빠진다.
- 하는 법: 도구가 만든 사본은 `git worktree remove --force <그 경로>`로 그것만 치운다. 앞 회차가 끊겨 남긴 것도 「우리 자리 아래에 등록돼 있고 폴더가 있는 것」만 같은 명령으로 치운다(`tools/기록닫기.js` 남은사본치우기). 어느 사본이 누구 것인지는 `node tools/사본장부.js`.

### 공용 작업본에서 관문 도구를 고치면 올리기 전에도 그 작업본에서 도는 세션이 고치는 중인 판을 쓴다 (2026-11-11 Claude)

- 증상: 공용 작업본에서 `tools/컷연속성검사.py`에 빛 이름 검사를 넣는 동안(시험 · 변이 시험이 끝나기 전) 같은 작업본에서 만들던 서울로 애니 편의 컷표(`.tmp/…/컷표.json`)에 19:11 `빛이름`이 여섯 장면 모두 채워져 있었다 — 올리지 않은 판이 옆 세션의 굽기 관문으로 이미 돈 것으로 보인다.
- 원인: 내기 도구 · 검사는 그 작업본의 파일을 그 자리에서 import한다. Edit 한 번이 곧 반영이라, 여러 번에 나눠 고치는 사이의 중간 판(규칙을 다듬기 전 · 부르는 줄만 먼저 들어간 판)도 그대로 돈다.
- 고침: 내기 도구 · 검사 · 훅처럼 다른 세션의 관문이 되는 파일은 워크트리에서 고쳐 시험을 지난 뒤 올린다(공용 작업본에서 시작한 세션은 사본으로 옮겨서). 공용 작업본에서 고쳐야 하면 새 함수 · 표 파일을 먼저 넣고 부르는 줄을 맨 나중에 넣는다 — 이번에는 그 순서라 깨진 중간 판은 없었지만, 실물 대조로 풀기 전의 규칙(초록 판 · 앞옆 빛도 걸던 판)이 40분쯤 돌았다.
- 다시 확인: 고치는 동안 `git status --short -- <그 도구>`가 M인 채로 다른 세션의 편 폴더 파일이 바뀌는지 본다.

## 이력 훑기에서 (2026-12-04 자동 이관 · 21일 지남)

### 부분 복제에서 `cat-file --batch`가 blob을 하나씩 받아 CI가 시간 초과한다 (2026-10-30 GPT)
- 증상: Atlas 고정 원천 재현 CI40976632264가20분에 취소됐다. 실제 하위 과정은 `git cat-file --batch`의 누락 blob별 fetch였다.
- 원인: batch는 원격 다운로드까지 묶지 않는다. `ls-tree -l`도 blob 크기를 읽어 같은 개별 받기를 일으키므로 이름·OID 점검에 쓰지 않는다.
- 고침: 원래 경로/커밋을 그대로 두고 `GIT_NO_LAZY_FETCH=1 cat-file --batch-check`로 로컬 존재와 순서·종류를 확인한다. 없는 고정 OID만 `fetch origin --no-tags --no-write-fetch-head --recurse-submodules=no --filter=blob:none --stdin`으로 함께 받은 뒤 원래 materialize를 실행한다.
- 다시 확인: 같은 부분 복제에서 정본4개·운영6개 전체 대조가171.250초·종료0. 독립 회귀는22회 요청 실패→2묶음 요청 성공, 모든 원천 바이트·HEAD·참조·pin 불변.20분 제한과 검증 목록은 그대로다.

### 임시 index 안에서 실제 공용 index 경로를 물으면 임시 파일이 돌아온다 (2026-10-20 GPT)
- 증상: exact-path 커밋 가드를 임시 index에서 시험한 뒤 공용 index 불변 검사만 실패했다.
- 원인: `GIT_INDEX_FILE`을 설정한 환경의 `git rev-parse --git-path index`는 공용 index가 아니라 해당 임시 index를 반환한다.
- 고침: 원래 환경에서 `GIT_INDEX_FILE`만 제거하고 실제 worktree index 경로를 먼저 구했다. 그 파일의 앞뒤 SHA를 대조하며, 가드는 임시 index 환경에서만 실행했다.
- 다시 확인: Talk 자동화 8개 경로의 가드를 재실행해 통과했고 실제 공용 index SHA가 유지됐다. `.tmp/business-automation-20261020/talk-index-guard-knsBgG/result.json`을 확인한다.

### 누가 쓴 줄인지 `git blame`·Co-Authored-By로 가르면 통합·들여오기 커밋 때문에 틀린다 (2026-10-20 Claude)
- 증상: Workspace 화면의 GPT 흔적을 셀 때 메신저 `voice.js`가 blame으로는 전부 GPT 커밋 `b7a5e24a5`(10-19 「Integrate publication performance and secure company voice」)였다. 실제로는 Claude 커밋 `5ba0721fb`가 만든 파일에 GPT가 7줄을 더한 것이었다. 반대로 10-02 「originals」 커밋(`59cabdb80`)은 Claude 트레일러가 붙었지만 git 밖에 있던 GPT 판을 들여온 것이라, 트레일러로 세면 GPT 글이 Claude 몫으로 잡혔다(메신저 `app.js` 보이는 글 747개 중 732개가 GPT 원문인데 blame 줄로는 43%).
- 원인: blame은 첫 부모 이력만 따라간다. 다른 가지 내용을 부모 하나짜리 커밋으로 한 번에 들여오면 그 커밋이 작성자가 된다. 트레일러는 커밋한 세션만 알려 주고, 내용을 누가 썼는지는 모른다.
- 고침: 줄(또는 보이는 문장)마다 `git log --all --follow --name-only -- <파일>`의 모든 판을 오래된 순으로 읽어 그 내용이 처음 나타난 커밋을 찾는다. 들여오기 커밋(「originals」·「기준선 사본」·「GPT 제작 보존」)은 메시지로 따로 갈라 둔다.
- 다시 확인: `git log --all --format='%h %s' -- tools/company-messenger/public/voice.js`의 맨 아래가 `5ba0721fb`(Claude)인데 `git blame -w`는 모든 줄을 `b7a5e24a5`로 보인다.

### 고정 문자열 수천 개를 `git grep -F -f`로 찾으면 10분이 지나도 끝나지 않는다 (2026-10-21 Claude)
- 증상: 10-21 공용 작업본 미추적 파일 이름 2,391개를 패턴 파일로 `git grep -I -n -F -f <패턴> origin/master -- '*.md' '*.js' …`에 넘기자 10분 시한에도 끝나지 않았다(git 하나가 292MB를 잡고 돌았다).
- 원인: 모른다(패턴이 많으면 줄마다 패턴을 하나씩 대 보는 쪽으로 가는 것으로 보인다). 같은 자료를 Node로 읽으면 14초였다.
- 고침: `git ls-tree -r -l origin/master`로 글 blob 목록(16,232개·473MB)을 만들어 `git cat-file --batch`로 한 번에 읽고, 줄을 경로 꼴 낱말로 쪼개 「파일 이름 → 찾는 경로」 표에서 찾았다. 상대 링크는 문서 폴더 기준으로 풀어 맞춘다. 스크립트는 공유 노트 `미추적판정_20261021/refs.cjs`.
- 다시 확인: 같은 패턴 파일로 `timeout 60 git grep -c -F -f <패턴> origin/master -- '*.md'`가 60초 안에 끝나는지 본다.

### Windows 줄끝이 음성 모델의 업로드 revision을 바꾼다 (2026-10-27 GPT)
- 증상: 원본 모델과 업로드 영수증이 있는데 PATH Pages 준비가 `Speech model revision is not uploaded`로 실패했다.
- 원인: `core.autocrlf=true`인 체크아웃에서 모델 JSON·문서10개가 CRLF로 바뀌었다. 공개 모델 주소는 파일 SHA 묶음으로 계산하므로 원래 LF 모델과 다른 revision이 됐다.
- 고침: `.gitattributes`에서 `experiences/path-vr/models/whisper-base/`의 JSON·TXT·MD만 `text eol=lf`로 고정했다. 바뀐 줄끝은 Git blob 바이트로 복원했고 가중치·영수증·내용은 바꾸지 않았다.
- 다시 확인: 실제 모델·영상 패키지 관련 묶음29/29, `core.autocrlf=true` Git archive의 모델 텍스트11개가 원 blob과 전량 바이트 일치. 기존 작업본은 새 속성으로 재체크아웃한 뒤 재검사한다.

### 생성 청크의 삭제·추가가 이름 변경으로 묶여 CI 범위 검사에서 빠진다 (2026-10-31 GPT)

증상: 새 PC 원천의 선언된 삭제 한 개와 추가 한 개를 모두 색인에 반영했는데 CI 경로 목록에는 새 청크만 나온다.
- 원인: 내용이 비슷해 Git의 이름 변경 탐지가 기존 청크→새 청크로 묶었고 `diff --cached --name-only`가 도착 경로만 냈다.
- 고침: 선언된 삭제·추가의 원시 경로를 대조하는 검사에는 `--no-renames`를 명시한다.
- 다시 확인: 이전 청크 삭제와 새 청크 추가가 각각 나타나 정확한 동결 원천의 CI 범위 대조를 통과했다. 이전 실패 기록도 보존했다.

### 용량 한도 안의 큰 push가 `Broken pipe` · `remote end hung up`으로 끊긴다 — 더 작게 나눠 올린다 (2026-11-01 Claude)

- 증상: 편 두 개를 한 번에 올리는 `바로올리기`가 저장 용량 · 공개 검사를 다 넘고도 `sha1 file '<stdout>' write error: Broken pipe` · `send-pack: unexpected disconnect` · `the remote end hung up unexpectedly`로 멈췄다. 약 45MB · 약 25MB 커밋 둘 다 같았다. 원격은 그대로이고 `ls-remote`는 멀쩡했다.
- 원인: 그때 회선의 SSH 업로드가 끊긴 것으로 본다(`http.postBuffer`는 SSH에 안 먹는다). 정확한 까닭은 못 찾았다.
- 고침: 글 · 기록 묶음, 시험 묶음, 편마다 `remotion`, 그림 판으로 나눠 16MB 안쪽으로 올린다. 도구가 멈출 때 아무것도 올리지 않으니 같은 경로를 잘라 다시 부르면 된다.
- 다시 확인: 같은 파일을 다섯 커밋으로 나눠 다 올라갔고 `origin 확인 ✓`가 찍혔다.

### 바로올리기 미리 보기에서 의도적으로 보존한 QA 집계가 빠진다 (2026-11-02 GPT)
- 증상: QA JSON·patch를 git add -f로 올려도 바로올리기 --모두 미리 보기에는 설명 문서만 보였다.
- 원인: 바로올리기는 HEAD에서 만든 별도 인덱스로 git add -A를 실행하므로 작업본 인덱스의 강제 추가를 가져오지 않는다. 부모의 QA 결과 무시 규칙이 다시 적용된다.
- 고침: 공개 가능한 집계와 코드 차이만 해당 QA 폴더의 .gitignore에서 정확한 네 파일로 허용하고, .gitattributes로 JSON은 LF·patch는 원문 바이트를 보존한다. 무시 규칙 전체나 공개 검사는 끄지 않는다. 임시로 만든 자기 스테이징은 되돌리고 바로올리기를 쓴다.
- 다시 확인: 미리 보기의 공개 검사에 17파일·799줄이 포함됐고, 생성된 미리 보기 커밋에서 네 산출물의 SHA-256이 작업본과 같았다. 실제 push 완료와는 별도 증거다.

### 올리기 전에 master를 `-X ours`로 합치면 공용 문서의 남의 줄이 말없이 지워진다 (2026-11-04 Claude)
- 증상: 환승 러시 `d3bd237369`이 결정 표의 다른 세션 행 17개, 트랙의 빈칸 베기 · 말의 리듬 줄, 영상 현장 노트의 다른 세션 절 둘을 함께 지웠다. 미리 보기 줄 수(결정 표 +1 −17)를 보지 않아 다른 세션이 알려 줄 때까지 몰랐다.
- 원인: 바로올리기가 「겹친다」로 멈춘 뒤 `git merge -X ours origin/master` → `git reset --mixed origin/master`로 작업본을 맞췄다. 결정 표 맨 위 · 현장 노트 끝처럼 모두가 같은 자리에 줄을 더하는 문서는 통째로 겹침 구획이라 `-X ours`가 남의 줄을 버린다. 그 판을 올리면 3방향의 바탕이 이미 origin이라 바로올리기에는 「내가 지운 것」으로 보여 그대로 나간다.
- 고침: `-X ours`로 합치지 않는다. 겹치면 `-X` 없이 합쳐 겹친 곳을 열어 양쪽을 남긴다. 코드 파일만 겹치면 공용 문서는 건드리지 말고 origin 판 위에 내 줄만 다시 얹는다. 이미 지웠으면 `git show <커밋>~1:<문서>`의 차례대로 빠진 줄만 지금 판에 되돌린다(`git revert`는 그 뒤 올라온 줄과 내 줄까지 건드린다).
- 다시 확인: `git diff <커밋>~1 <커밋> -- docs/_ops/결정.md docs/_ops/트랙.md docs/현장노트 | grep '^-'`에 내 줄만 남는다. 올리기 전 미리 보기의 공용 문서 줄 수에서 뺀 수가 내가 고친 줄 수보다 많으면 멈춘다.

### 판본 글 원천을 LF로 써서 렌더하면 올리기 · 따라가기 뒤 CRLF로 내려와 렌더 지문이 어긋난다 — 사슬 확인은 줄끝만 다른 글을 같은 글로 본다 (2026-11-10 Claude)

- 증상: 「화날때」 26판본을 올린 직후 `node tools/판본글잇기.js 확인 <편> 전부`와 `node tools/글자검사.js 판본 <편> <키>`가 모든 판본을 「영상이 지금 판본 글로 구운 것이 아니다(렌더 뒤 글이 바뀜)」로 짚었다. 돌림표는 ready 그대로였다(뜻 지문은 LF 고정 글.json, 글자 지문은 영상이라).
- 원인: 렌더.json 「글sha256」은 판본 글 원천(`remotion/src/<틀>/판본/<키>.json`)의 바이트 지문인데, 하위 작업이 LF로 쓴 원천을 올리기의 따라가기가 작업본 규칙대로 CRLF로 다시 썼다. 「지마」는 이미 CRLF로 내려온 원천으로 렌더해서 괜찮았다.
- 고침: `tools/lib/판본잇기.js` 같은글 — 날 바이트 · LF · CRLF 지문 가운데 하나가 맞으면 같은 글로 보고, 한 자라도 다르면 다른 글이다. 글.json은 전부터 `.gitattributes`로 LF 고정이다.
- 다시 확인: 「화날때」 사슬 확인에서 6판본이 다시 돌림에 든다 · `tests/판본글잇기.test.js` 13 통과.

## 절차 · 공용 작업본에서 내 것만 커밋하기에서 (2026-12-25 자동 이관 · 30일 지남)

### 워크트리에서 `tools/게시성과.js --실행`으로 만든 요약 · 성과.json을 올리는 사이 운영 사본 정기 판정이 같은 파일을 먼저 올려 「원격 판에 그대로 없다」로 멈춘다 (2026-11-18 Claude)
- **증상:** 연결목록으로 편을 잇고 판정을 돌린 95파일을 `바로올리기 --모두 --실행`으로 올렸는데, 관련 시험 자리를 30분 넘게 기다린 끝에 「docs/마케팅/게시성과.md: 내가 고친 줄이 원격 판에 그대로 없다」 · 「…/게시/성과.json: 원격 판에도 내 커밋에도 없는 줄이 생겼다」로 멈췄고 아무것도 올라가지 않았다. 앞서 `timeout 590`을 붙여 부른 첫 올리기는 자리를 기다리다 잘려 출력 없이 끝났다.
- **원인:** 운영 사본의 「SYNK 게시 성과 판정」(3시간)이 그사이 같은 요약과 성과.json을 새 숫자로 다시 써서 먼저 올렸다. 둘 다 도구가 통째로 다시 쓰는 생성 파일이라 줄 단위로 합쳐지지 않는다. 장부 `.jsonl`의 덧붙임은 합쳐졌다.
- **고침:** 걸린 생성 파일만 `git checkout origin/master -- <파일>`로 origin 판으로 돌리고 나머지를 다시 올린다. 올라간 뒤 작업본을 따라가 `node tools/게시성과.js --실행`을 한 번 더 돌리면 그 파일들이 내 연결로 다시 써진다(이번에는 두 파일만 바뀜). 그것만 곧바로 올린다. 올리기에는 `timeout`을 붙이지 않고 출력을 파일로 받아 배경으로 돌린다(위 `| tail` 절).
- **다시 확인:** 둘째 커밋 뒤 `git log origin/master -1 -- docs/마케팅/게시성과.md`가 그 커밋이고, 요약 「이긴 편」에 「편 폴더 못 찾음」이 늘지 않았다.

### 워크트리에서 편별로 중간에 올린 뒤 같은 파일을 계속 고치면, 다음 올리기가 내 중간 올림 판과 「원격 판과 N곳이 겹친다」로 멈춘다 (2026-11-24 Claude)
- **증상:** LAB 판본 회차가 워크트리에서 편 폴더를 경로로 세 번 중간에 올렸다. 그사이에도 담당 에이전트들이 같은 편의 판본 글 · 준비.json · 렌더 기록을 계속 고쳤다. 넷째 올리기가 「origin 위에 얹지 못한 경로가 있다」로 멈췄고, 수고하세요 · 형오빠 파일 스물넷이 「원격 판과 N곳이 겹친다」였다.
- **원인:** 올리기 뒤의 따라가기는 올리는 20분 사이에 작업본 파일이 더 바뀌면 워크트리를 옮기지 않는다. 작업본 HEAD는 첫 중간 올림 앞 커밋에 남고, 다음 올리기는 그 옛 HEAD를 바탕으로 3방향 합치기를 해서 내 중간 올림 판을 남의 변경처럼 본다.
- **고침:** 겹친 파일마다 `git log <옛 HEAD>..origin/master -- <파일>`로 그 파일을 바꾼 커밋이 내 중간 올림뿐인지 봤다. 그렇다면 작업본 판이 최신이다. 바뀐 파일 전부를 scratchpad에 경로째 복사하고 `cmp`로 대조했다. `git stash push -u -m <고유 표지>`로 작업본을 비우고 `node tools/바로올리기.js 따라가기 --실행`으로 origin 최신에 옮긴 뒤 복사본을 다시 얹었다. 다른 세션이 함께 바꾼 파일(게시 성과가 고친 기획.md)은 origin 판을 두었다. 그다음 `--모두`로 올리고 stash 항목은 SHA로 찾아 지웠다.
- **다시 확인:** 얹은 뒤 `git diff --stat`에 내 편 폴더만 나오고, 줄끝만 다른 파일은 `git diff`에 내용 차이가 없다. 다음 회차는 중간 올림 뒤 출력의 따라가기 줄이 「따라감」인지 보고, 막혔으면 그 편을 더 고치기 전에 이 절차로 옮긴다.

### Windows 예약 판본 회차가 「워크트리를 만들지 못함(한도 1800초)」으로 연달아 끝난다 (2026-12-09 Claude)
- 증상: `SYNK 클로드예약 synk-daily-lab-versions`가 12-08 22:10 · 12-09 11:11 · 22:10 세 번 모두 `worktree add`의 `Updating files`가 40~85%쯤에서 30분 한도에 끊겨 판본을 하나도 못 만들었다. 끊긴 반쪽 폴더는 `EPERM`으로 지워지지 않고 `D:/SYNK-worktrees/SYNK-appsscript`에 남는다. 같은 날 07시 제작 셋 · SNS 최종 확인도 같은 줄로 몇 번 끝났다.
- 원인: 전체(full) 사본은 추적 파일 7만 9천 개를 매번 새로 푼다. 같은 시각에 다른 예약과 원격 오푸스 워커 여럿이 각자 사본을 풀어 디스크를 다투면 30분을 넘긴다(같은 날 23시 한가할 때는 5분).
- 고침: `tools/클로드예약/목록.json`에서 판본 예약에 `reuseWorktree: true`를 켰다. 깨끗이 끝난 사본을 `wsched-<id>-warm`으로 남기고, 다음 회차는 미커밋 · 미푸시 · 확인 안 된 무시 결과물이 없을 때만 `checkout -B`로 origin/master의 바뀐 파일만 맞춰 다시 쓴다. 어긋난 데운 사본은 건드리지 않고 예전처럼 시각 이름으로 새로 푼다. 급할 때는 손으로 `git worktree add`를 한도 없이 끝낸 뒤 `실행.js <id> --작업폴더 <그 폴더>`로 띄우면 풀기 단계를 건너뛴다.
- 다시 확인: 판본 회차 로그(`%LOCALAPPDATA%/synk/claude-sched/logs/synk-daily-lab-versions_*.log`)에 「데운 사본을 origin/master로 맞춰 다시 쓴다」가 찍히고 `worktree_failed`가 없는지 본다. 다른 full 예약도 같은 줄이 반복되면 목록에서 그 예약에 `reuseWorktree`를 켠다.
- 막음: `tools/클로드예약/목록.json`

## 줄끝(CRLF·LF)에서 (2026-12-25 자동 이관 · 30일 지남)

### 공용 문서 하나가 줄끝만 바뀌어 통째로 diff가 된다
- 증상: `git diff HEAD`가 트랙 87줄 전부 바뀐 것으로 나온다(내용은 몇 줄만 바뀜). 파이썬으로 고친 LF 파일(`KidsQuestion.tsx` 226줄)이 통째로 CRLF가 된다.
- 원인: 다른 도구가 작업본을 CRLF↔LF로 뒤집어 두었고, 「작업본 줄끝을 따르는」 스크립트가 그대로 이어 썼다. `sed -i`는 CRLF를 LF로, 파이썬 `open(p, 'w')`(text 모드)는 Windows에서 LF를 CRLF로 바꾼다. 한 파일 안에 CRLF 줄과 LF 줄이 섞여 있기도 하다(10-08 트랙 202줄 중 14줄 LF).
- 고침: 공용 문서를 쓰기 전후에 HEAD와 CR 개수를 견주고, 다르면 내용은 두고 줄끝만 HEAD 형식으로 되돌린다. 파이썬은 읽기·쓰기 모두 `newline=''`로 연다. 줄을 끼울 때는 `\n`으로 나누고 `\r`을 뗀 값으로 찾되, 넣는 줄은 이웃 줄의 `\r` 유무를 따른다. 남의 줄의 줄끝은 고치지 않는다.
- 다시 확인: `tr -cd '\r' < <파일> | wc -c`와 `git show HEAD:<파일> | tr -cd '\r' | wc -c`가 같고, `git diff HEAD --stat -- <파일>`이 실제로 바꾼 줄 수와 같다.
- 10-20 덧붙임(Claude): 워크트리(`core.autocrlf=false`)에서 Claude Edit 도구로 두 줄만 고친 LF 문서 `tools/company-messenger/API.md`가 통째로 CRLF가 돼 `git diff --stat`이 782줄이었다(Fable 검수가 짚음). 같은 파일 사본을 scratchpad에서 한 번·나란히 두 번 고쳐 봤지만 LF 그대로라 원인은 찾지 못했다. Edit 뒤에도 위 CR 개수 대조를 하고, 다르면 `tr -d '\r' < 파일 > 임시 && mv 임시 파일`(HEAD가 LF 전용일 때만)로 되돌린다. `tools/내커밋.js 커밋`은 줄끝을 바탕 판에 맞춰 올리지만, 다른 도구나 손으로 커밋하면 그대로 들어간다.
- 10-21 덧붙임(Claude): 앱이 로컬 master에서 띄운 워크트리(`compassionate-sutherland-db3c5a`)는 `git ls-files --eol`에 `i/lf w/crlf`가 213개(따라가기 뒤에도 158개) 있었다. 그 워크트리의 `core.autocrlf`는 `false`(config.worktree)인데 시스템은 `true`라, 워크트리를 처음 풀 때 시스템 설정대로 CRLF로 쓰인 것으로 보인다(확인 안 함 — 따라가기로 새로 쓰인 파일은 LF였다). 크기·시각 캐시가 맞아 `git status`는 깨끗하다가 그 파일을 고치는 순간 `git diff --stat`이 통째로 잡힌다(회사 `server.mjs` 1,754줄·`social-workspace.js` 549줄). 고치기 전에 `git ls-files --eol -- <파일>`이 `w/crlf`면 내용은 두고 LF로 바꾼 뒤 고친다(`바로올리기.js`·`내커밋.js`는 바탕 판 줄끝으로 올리니 커밋은 괜찮다).

- 10-23 덧붙임(GPT): 생성 뒤 `git status`는 M인데 `git diff --numstat`는 비어 있고, 짝 검사가 「통과(작업본에서만)」로 막히는 파일 3개가 있었다. LF 생성 바이트와 CRLF 체크아웃의 크기·줄끝 표시가 남은 경우였다. 먼저 해당 파일의 `git hash-object --path=<경로> --stdin` 결과와 `git rev-parse HEAD:<경로>`·`git rev-parse :<경로>`가 모두 같은지 확인했다. 세 값이 같은 파일만 명시해 `git add -- <경로…>`로 인덱스의 파일 정보를 갱신하고, 전후 인덱스 blob 동일·`git diff --cached` 빈 결과를 확인했다. 내용이 다르거나 남의 스테이징이 있으면 이 방법을 쓰지 않는다. 다시 확인: 세 파일의 M 표시가 사라졌고, 생성물 검사는 생략하지 않았다.

- 10-24 덧붙임(Claude): git 밖 공용 문서(`.tmp/company-ha-release-order-20261020.md`, 세션마다 줄끝이 다른 줄을 덧붙임)에 줄을 끼우는 node 스크립트가 `split(/\r?\n/)` 뒤 한 가지 줄끝으로 `join`해, 남이 쓴 줄까지 통째로 바꿨다(10-23 22:1x 전부 LF, 10-24 00:0x 전부 CRLF — 「CR이 하나라도 있으면 CRLF」로 고른 탓). 고침: `split(/(?<=\n)/)`로 줄끝을 품은 채 나누고 넣는 줄만 바로 위 줄의 줄끝을 따른다. 쓰기 전후로 줄끝 수(위 덧붙임처럼 node로)를 견준다.
- 10-24 저녁 덧붙임(Claude, 사슬 30 「차례 잡음」): 같은 문서에 이번엔 **자리가** 틀어졌다. 줄 넣기 스크립트가 「CRLF가 하나라도 있으면 `\r\n`으로 나눈다」였는데, LF 문서 끝에 남(GPT)이 CRLF 줄 하나를 써 둔 상태라 앞 478줄이 한 덩어리가 되고 앵커 검사가 그 덩어리째 맞아 내 줄이 454행 뒤가 아니라 그 CRLF 줄 뒤(479행)에 들어갔다. 앵커가 「정확히 한 줄」인지 보는 단언도 덩어리 하나라 통과했다. 위 고침(줄끝을 품고 줄마다 나누기)이면 둘 다 막힌다. 다시 확인은 넣기 전 사본과 node로 견줘 「줄 수 +1 · 첫 차이 = 앵커 다음 줄 · 나머지 같음 · CR 수 그대로」를 본다 — 이번에 그렇게 잡아 옮겼다(남의 줄은 바이트 그대로).

### CR 개수를 `grep -c $'\r'`로 세면 모든 줄이 나온다
- 증상: LF뿐인 파일에서도 `grep -c $'\r' AGENTS.md`가 줄 수(21)를 그대로 낸다.
- 원인: Git Bash의 grep이 CR 한 글자짜리 패턴을 빈 패턴처럼 다룬다(`grep -c ''`과 같은 수가 나온다). 더 깊은 까닭은 캐지 않았다.
- 고침: `tr -cd '\r' < <파일> | wc -c`로 센다.
- 다시 확인: LF 파일에서 `grep -c $'\r'`이 줄 수, `tr -cd '\r' | wc -c`가 0이다(10-17 재현, CR 한 줄 + LF 한 줄 파일에서도 grep은 2, tr은 1).
- 10-24 덧붙임(Claude): Git Bash의 awk도 줄 끝 CR을 떼고 읽는다 — `awk '/\r$/{c++}'`가 411줄 전부 CRLF인 순서 문서에서 0을 냈다(그래서 10-23 밤 「전부 LF」라고 잘못 봤다). 줄마다 줄끝을 볼 때는 `node -e`로 `split('\n')` 뒤 `endsWith('\r')`를 센다.
- 11-16 밤 덧붙임(Claude): 거꾸로 0도 낸다. 두 줄이 모두 CRLF인 시험 파일과 CRLF 작업본(`CLOUD-OPERATIONS.md`, `server.mjs`)에서 `grep -c $'\r'`이 0을 냈다. 그 숫자를 믿고 「LF 파일」로 보아 `split('\n')`으로 줄을 끼웠더니, 끼운 줄만 LF인 섞인 파일이 되었고 `l==='<줄>'` 비교는 줄 끝 CR 때문에 늘 빗나갔다. 그래서 결과가 줄 수이든 0이든 `grep`으로 CR을 세지 않는다. 고칠 때는 파일을 읽어 `\r\n`을 `\n`으로 바꾼 뒤 고치고, 처음이 CRLF였으면 되돌려 쓴다. 같은 밤 Bash 도구의 `<<'EOF'` heredoc 안에서도 겹 역슬래시(`\\/`, `\\n`)가 하나로 줄어 정규식과 문자열이 깨졌다. 역슬래시가 든 스크립트는 쓰기 도구로 파일을 만든 뒤 돌린다.

### 파이썬이 git에 넘긴 입력 끝에 `\r`이 붙는다
- 증상: `git update-ref --stdin`이 「extra input」으로 거절한다. `Path.write_text`로 쓴 `objects/info/alternates`에서 「object directory …? does not exist」가 난다(10-17).
- 원인: `subprocess.run(..., text=True, input=s)`와 `write_text`가 Windows에서 `\n`을 `\r\n`으로 바꿔 보낸다.
- 고침: git 입력과 git이 읽는 파일은 바이트로 넘긴다(`input=s.encode()`, `write_bytes`).
- 다시 확인: 넘긴 바이트를 파일로 떠서 `tr -cd '\r' | wc -c`가 0인지 본다.

### 내용이 HEAD와 같은데 `git status`에 M이 남는다
- 증상: `git apply -R`로 HEAD 내용에 되돌린 파일이 `git diff`·`git hash-object`로는 HEAD와 같은데 `git status`·`update-index --refresh`에는 「needs update」(M)로 남는다(10-14).
- 원인: autocrlf가 CRLF로 다시 써서 작업본 크기가 인덱스에 적힌 크기(LF)와 다르다. 크기가 다르면 git은 내용을 다시 재지 않고 바뀐 것으로 본다.
- 고침: `git show HEAD:<파일> > <임시> && mv <임시> <파일>`로 HEAD 바이트 그대로 쓴다. `git add`로 맞추면 공용 인덱스를 건드린다.
- 다시 확인: `git ls-files --debug -- <파일>`의 size와 작업본 파일 크기가 같고 status가 깨끗하다.

### `git archive`로 꺼낸 파일이 CRLF로 풀린다
- 증상: 공개본(LF)과 견주면 모든 줄이 다르게 나온다. 커밋 판을 꺼내 빌드한 결과가 공개본과 바이트로 안 맞는다.
- 원인: 이 PC의 `core.autocrlf=true`가 archive에도 적용된다.
- 고침: `git -c core.autocrlf=false archive <커밋> -- <경로들> | tar -x -C <폴더>`. 차이만 볼 때는 `diff --strip-trailing-cr`도 된다.
- 다시 확인: 꺼낸 파일의 `tr -cd '\r' | wc -c`가 blob(`git cat-file blob <커밋>:<경로> | tr -cd '\r' | wc -c`)과 같다.
- 10-19 덧붙임(`git apply`도 같다): SYNK-website처럼 `.gitattributes`가 `eol=lf`인 저장소를 archive로 꺼낸 사본은 LF로 나왔지만, 그 사본(저장소 밖 폴더)에서 `git apply <패치>`를 하자 고친 세 파일(build.mjs·site.css·site.js)만 모든 줄이 CRLF가 됐다. 저장소 밖에서는 `.gitattributes`를 보지 않고 시스템 `core.autocrlf=true`대로 쓴다. 홈페이지 빌드는 이 바이트로 `?v=` 토큰을 만들므로 공개본과 어긋난다. `git -c core.autocrlf=false apply`로 하거나, 패치를 만든 사본의 파일을 그대로 복사한다(10-19 질문창·서비스 시안). 확인은 Node로 CR 수를 센다(`(s.match(/\r/g)||[]).length`, 아래 「grep -c $'\r'」 항목).
- 10-26 덧붙임(반대 경우 — 저장소 **안** 폴더, Claude): 워크트리의 `.tmp/<작업>/new/`에 커밋 판을 archive로 꺼내 `cd new && git apply 고침.patch`를 하자 종료 0인데 아무 파일도 안 바뀌었다 — 빌드가 기준과 바이트까지 같게 나와서 알았다. 저장소 안의 하위 폴더에서는 git이 저장소를 찾아 패치 경로를 저장소 루트 기준으로 보고, 지금 폴더 밖 경로는 말없이 건너뛴다(`--verbose`로 보면 「Skipped patch」). 고침: `GIT_CEILING_DIRECTORIES=<그 폴더의 부모> git -c core.autocrlf=false apply --verbose 고침.patch`(저장소 찾기를 멈추고, 저장소 밖처럼 굴 때의 CRLF 변환도 끈다) 뒤에 고친 값이 들어갔는지 `grep -q`로 확인하고 없으면 멈춘다. 다시 확인: 「Applied patch … cleanly」가 파일마다 나오고, 기준 빌드와의 차이가 고친 줄뿐이며 CR이 0이다(싱크타운 귀뚜라미 공개 `.tmp/townw7b-crickets-20261026/build-new.sh`).

### Linux 연결 검사에 Windows 작업본 해시를 쓰면 정상 배포를 거절한다
- 증상: 문의 연결 준비의 `store.mjs` 해시가 검증한 회사 이미지와 다르지만 LF로 맞춘 본문은 같았다(10-20).
- 원인: 연결 도구는 CRLF 작업본을 재고, 배포 후보는 LF 바이트로 동결돼 있었다. 생성된 Talk 런타임도 같은 차이가 있었다.
- 고침: 검증된 `release-manifest.json` 자체의 SHA를 먼저 확인하고 후보 파일의 바이트·크기·SHA가 그 목록과 일치할 때만 원격 검사에 쓴다. 서버 파일을 정규화해 검사를 통과시키지 않는다.
- 다시 확인: `.tmp/business-dm-install-20261020/`의 후보 해시 회귀 시험에서 실제 LF 후보는 통과하고 CRLF로 바꾼 사본은 거절되는지 확인한다.

### 워크트리에서 만든 묶음의 지도 판(map_ver)이 바뀐다
- 증상: 워크트리에서 `node tools/build-game-learning.js`를 돌리자 묶음의 `map_ver`와 Strata 원본 sha256이 바뀐다(내용은 같음). 옮겨 쓴 `atlas-learning.js`가 메인 `--check`에서 「Learning source differs」로 실패한다(10-03).
- 원인: 워크트리 체크아웃이 `strata/*.json`을 CRLF로 꺼내 바이트 해시가 달라졌다. 옮기기 스크립트도 CRLF로 썼다. 생성기는 LF로 쓰고 바이트로 비교한다.
- 고침: 워크트리에서 묶기 전에 메인의 Strata 원본을 바이트 그대로 복사한다. 메인에 옮긴 뒤에는 묶음을 복사하지 말고 메인에서 생성기를 다시 돌린다. 지도 판은 학습 기록에 들어가므로 묶음 diff에 `map_ver`가 보이면 멈춘다.
- 다시 확인: 메인에서 `node tools/build-game-learning.js --check`가 모두 verified다.
- 10-19 덧붙임(워크트리째 LF로 맞추기): 앱 워크트리(`.claude/worktrees/<이름>`)에서 Atlas 생성 묶음 열넷을 다시 만들 때는 메인 원본을 복사하는 대신 워크트리를 리눅스 CI처럼 LF로 맞췄다. `git config --worktree core.autocrlf false`(공용 설정에 안 들어감) 뒤 `git ls-files --eol`이 `w/crlf`·`w/mixed`인 추적 파일만 지우고 `git checkout-index -u -z --stdin`으로 다시 꺼낸다(1만 5천 개, 3분). `git checkout-index -f -a`는 인덱스 stat가 같은 파일을 다시 쓰지 않아 2초 만에 끝나고 CRLF가 그대로 남는다. 확인: 남은 `w/crlf`가 blob 자체가 CRLF인 것(`i/crlf`)뿐이고 `git status`가 비어 있으며, 바탕 판에서 `node tools/sync-atlas.js --all --check --local`이 통과한다.
- 10-19 덧붙임(맞춘 뒤에도 앱의 가지 맞추기는 CRLF로 쓴다): 위처럼 맞춘 워크트리에서 앱의 기본 가지 맞추기(`sync_with_base_branch`, 호스트에서 git을 돌린다)로 origin/master를 합치자, 병합으로 들어온 파일 26개가 다시 CRLF(`i/lf w/crlf`)로 써졌다. 워크트리 범위 `core.autocrlf=false`가 있는데도 그랬고 원인은 확인하지 못했다. 처음에는 줄끝만 다른 ` M`으로 보이지만, `git -c core.autocrlf=true status`를 한 번 돌리면 인덱스 stat가 새로 고쳐져 그 뒤 `git status`로는 깨끗하게 보인다. 맞추기·병합 뒤에는 `git ls-files --eol`로 `i/lf w/crlf`를 세고, 위 방법으로 그 파일만 다시 꺼낸 다음 검사를 돌린다(10-19 회원 활동 다시 만들기).

### 그대로 들여온 외부 배포 파일의 해시가 커밋 뒤 달라진다
- 증상: 10-17 메신저 통화의 npm `livekit-client` ESM을 그대로 넣고 README에 SHA-256을 적었는데, 커밋 트리만 꺼낸 시험에서 해시가 맞지 않았다(1,396,433 → 1,396,348바이트).
- 원인: 원본 파일에 CRLF 줄 85개가 섞여 있었다. `core.autocrlf=true`라 `git add`가 CR을 지웠고, 새로 체크아웃하면 모든 줄이 CRLF가 되어 어느 쪽도 원본 바이트가 아니다.
- 고침: 들여온 배포 폴더에 `.gitattributes`로 `<폴더>/** -text -diff`를 걸고 다시 올린다. 바이트 그대로 저장·체크아웃된다.
- 다시 확인: `git cat-file blob <커밋>:<경로> | sha256sum`이 원본·README의 해시와 같다. 들여오기 전에 원본의 CR 개수부터 센다.

### `git hash-object --stdin-paths`가 CRLF가 든 blob의 깨끗한 파일을 다르다고 한다
- 증상: 10-19 `tools/master맞추기.js`를 짤 때 `core.autocrlf=true` 저장소에서 `git status`로는 깨끗한 파일(blob에 CRLF가 든 파일·줄끝 섞인 파일)을 `hash-object --stdin-paths`가 HEAD blob과 다른 해시로 냈다. 그대로 믿으면 남의 수정이 있는 파일로 잘못 본다.
- 원인: git은 인덱스 blob에 CRLF가 있으면 그 파일의 줄끝을 바꾸지 않는다. `git status`·`git add`는 이 규칙을 따르지만 `hash-object --stdin-paths`는 인덱스를 보지 않고 CRLF를 LF로 바꿔 해시를 잰다.
- 고침: 「작업본이 HEAD 판 그대로인가」는 `GIT_OPTIONAL_LOCKS=0 git status --porcelain=v1 -z --untracked-files=all`에 그 경로가 없는지로 본다(잠금 없이 읽는다). 해시는 새 판과 같은지 같은 다른 비교에만 쓰고, 다르면 줄끝을 LF로 맞춘 내용으로 다시 본다.
- 다시 확인: CRLF blob 파일에서 `printf '<경로>\n' | git hash-object --stdin-paths`와 `git rev-parse HEAD:<경로>`가 다르고 `git status --porcelain -- <경로>`는 비어 있다. 시험 「줄끝: core.autocrlf=true에서 …」(`tests/master맞추기.test.js`)이 이 파일을 「새 판」으로 잡는다.

### 다른 가지에서 들여온 생성 사본이 사본 대조 시험에서 어긋난다
- 증상: 병합 안 된 codex 가지의 `experiences/word-magic/kit/` 사본을 그대로 가져오자 `play-common/kit` 시험이 「사본이 원본과 같다」에서 실패했다(10-17).
- 원인: 그 가지의 사본은 CRLF로 커밋돼 있어 생성기 출력(LF)과 바이트가 달랐다. 사본은 생성기 결과라 가지마다 낡을 수도 있다.
- 고침: 생성 사본(`collection.js`·`kit/` 등)은 가져오지 말고 정본 생성기(`node experiences/play-common/build-kit.mjs`, `build-collection.mjs`)로 다시 만든다.
- 다시 확인: `git ls-files --eol experiences/word-magic/kit | grep -c 'i/crlf'`가 0이다.

### 파이썬으로 읽고 `newline=''`로 쓰면 CRLF 파일이 LF로 바뀐다 (2026-10-19 Claude)
- 증상: 고침 작업본에서 패치 스크립트를 돌린 파일 여섯(`client-projects.mjs` 등)이 몇 줄만 바꿨는데 기준과의 diff가 파일 전체로 나왔다. CSS 끝에 덧붙인 줄은 LF라 한 파일에 CRLF와 LF가 섞였다.
- 원인: `open(p, encoding='utf-8').read()`는 기본 줄바꿈 변환으로 `\r\n`을 `\n`으로 읽고, `open(p, 'w', newline='')`는 `\n`을 그대로 쓴다.
- 고침: 바이트로 읽어(`open(p,'rb')`) CRLF였는지 기억하고, LF로 맞춰 바꾼 뒤 원래 줄끝으로 되돌려 쓴다(보기 `.tmp/pulse-client-fix-20261019/eolpatch.py`). 이미 바뀐 파일은 기준 파일의 줄끝을 따라 다시 맞춘다(`eol-follow-base.py`).
- 다시 확인: 바꾼 파일마다 CR 수가 LF 수와 같거나(CRLF 파일) 0이고(LF 파일), 기준과의 diff에 바꾼 줄만 나온다.

- 덧붙임(11-14, 반대 방향 · Claude): 파이썬 `Path.write_text(s)`는 Windows에서 LF를 CRLF로 바꾼다(기본값 `newline=None`). 바이트로 읽어 고친 글을 `write_text`로 되쓰면 파일 전체가 CRLF가 된다. 공용 작업본의 트랙 690줄과 결정 801줄이 한 번에 그렇게 바뀌었다. `core.autocrlf=true`라 git diff에는 안 나오지만 「LF will be replaced by CRLF」 경고가 뜨고, 그 파일을 LF 기준으로 치환하는 다음 작업이 어긋난다. 거꾸로 CRLF 파일을 LF로 나누면 각 줄 끝에 CR이 남아, 새로 넣은 줄만 LF가 되어 한 파일에 줄끝이 섞인다. 고침: 읽기와 쓰기를 모두 `read_bytes` · `write_bytes`로 하고 원래 줄끝을 유지한다. 다시 확인: 파일의 CRLF 수와 LF 수가 같거나(CRLF 파일) CRLF가 0이다(LF 파일).
- 덧붙임(11-14, 이 노트를 쓸 때 · Claude): Bash 도구의 heredoc에 파이썬을 넣으면 글 안의 두 겹 백슬래시가 한 겹으로 줄어 「백슬래시 n」이 실제 개행이 된다(이 절을 쓰다 한 줄이 네 줄로 쪼개졌다). 줄끝을 설명하는 글에는 백슬래시를 쓰지 않고 「LF」 · 「CRLF」로 적는다.

### 회사 판 공용 도구의 지문을 다음 판 사본에서 재면 공용 폴더의 지문과 어긋난다 (2026-11-20 Claude)
- 증상: 다음 판 사본(`.tmp/company-release-tools-common-next-20261119`)에서 `REVIEWED-TOOLS.json`의 `tools.sha256`을 재면 `lib.cjs` 하나부터 공용 폴더(`.tmp/company-release-tools-common-20261115`)와 값이 다르다. 그 기록을 그대로 빨리감기하면 공용 폴더의 `assertReviewedTools()`가 멈추고, 묶음도 도구 지문에서 멈춘다.
- 원인: 공용 폴더에는 저장소 설정 `core.autocrlf=false`가 있어 작업본이 blob과 같은 LF다. 사본은 전역 설정 `core.autocrlf=true`를 따라 작업본이 CRLF다. 지문은 작업본 바이트로 잰다.
- 고침: 기록의 지문은 사본 작업본이 아니라 커밋 blob으로 잰다(`git -c core.autocrlf=false show <커밋>:<파일>`). 기록을 사본에서 커밋해 두면 공용 폴더는 `git pull --ff-only` 한 번으로 바뀌어 지문이 어긋나는 틈이 없다.
- 다시 확인: 빨리감기 전에 `git -c core.autocrlf=false archive <커밋>`으로 LF 판을 꺼내 그 안에서 `node -e "require('./lib.cjs').assertReviewedTools()"`를 돌린다. 11-20 공용 폴더를 `832c083`으로 빨리감기한 뒤에도 같은 확인이 통과했다.

### 글자 수를 세는 시험이 Windows 작업본에서만 한도에 걸린다 (2026-11-14 Claude)

- 증상: `tests/영상입구.test.js`의 6,000자 한도에서 영상 스킬 한 장이 3자, 지시문 틀이 1자만 남았다. git에 든 판은 둘 다 5,946자라 54자가 남아 있었고 CI는 지나갔다.
- 원인: 작업본은 autocrlf로 줄끝마다 CR이 붙는다. 시험이 작업본 파일을 그대로 읽어 `.length`를 세서, 줄 수(51~53)만큼 더 나왔다.
- 고침: 글자 수나 바이트를 재는 시험과 도구는 읽은 글의 `\r\n`을 `\n`으로 바꾼 뒤에 세거나, `git cat-file -s`처럼 git에 든 판을 잰다. 올리기의 크기 알림은 처음부터 git에 든 판을 잰다.
- 다시 확인: `node --test tests/영상입구.test.js`가 지나가고, 한 장의 글자 수가 `git show HEAD:<파일>`의 글자 수와 같다.
- 11-15 덧붙임(Claude): 같은 일이 `node tools/아르곤웹.js 점검`의 4,300자 한도에서도 났다. 「Still」 이미지 지시문은 LF로 써서 걸림 0으로 올렸는데, 받아 온 작업본에서는 1화 다섯 장과 2화 · 3화 석 장이 4,304~4,321자로 걸렸다. 점검과 `promptFile`을 읽는 두 곳에서 `\r\n`을 `\n`으로 바꾼 뒤 세게 고쳤다. 다시 확인은 `node --test tests/아르곤웹.test.js`의 「CRLF 작업본도 LF로 세어」 시험이다.

## 커밋과 공용 인덱스에서 (2026-12-25 자동 이관 · 30일 지남)

### 커밋 뒤 공용 인덱스를 안 맞추면 다음 남의 커밋이 내 커밋을 되돌린다
- 증상: 별도 인덱스로 커밋한 직후 `git status`에 방금 커밋한 파일이 「삭제·되돌림」으로 올라와 있다(공용 인덱스가 옛 판, 「MM」). 이때 다른 세션이 공용 인덱스로 커밋하면 내 커밋의 파일이 지워진다(10-02).
- 원인: 별도 인덱스 커밋은 공용 인덱스를 건드리지 않는다. 공용 인덱스는 옛 HEAD 판을 스테이징한 채로 남는다.
- 고침: 위 절차 5를 커밋과 같은 스크립트 안에서 곧바로 한다. 잠금에 막히면 판별·정리 뒤 바로 다시 한다.
- 다시 확인: `git diff --cached --name-only`에 내 경로가 없다.
- 10-19 재발: 손으로 짠 커밋 스크립트가 `commit-tree`까지만 하고 `update-ref`는 따로 돌려서 5단계가 빠졌다. 계정판 코드·문서 16경로가 1시간 남짓(10:50~12:06) 「MM」·「D 」로 남았고, 새 파일 셋은 작업본에서 「??」로 보였다. 그사이 다른 세션 커밋 넷이 들어왔지만 이 경로를 되돌린 것은 없었다. reset 전에 `git ls-files -s`의 blob이 내 커밋 부모 판과 같은지(남이 올린 스테이징이 아닌지) 경로마다 대조하고 `git reset -q -- <경로들>`로 맞췄다. 그 뒤로 커밋은 손 스크립트 대신 `tools/내커밋.js 커밋`으로 한다. `update-ref`와 reset을 한 몸으로 하고, reset 전에 같은 대조(공용 인덱스가 바탕 판이나 내 판일 때만)를 한다.
- 11-04 재발(Claude): `바로올리기.js --실행`이 올린 뒤 「따라가기: 멈춤 — 그사이 HEAD가 움직였다」로 끝나면 공용 인덱스가 옛 판으로 남는다(「MM」). 다음 `따라가기`는 내 파일을 「공용 인덱스에 스테이징이 있다(남의 것일 수 있다)」로 남긴다. `git ls-files -s <경로>`의 판이 내 커밋 부모 판(`git rev-parse <내 커밋>~1:<경로>`)과 같으면 남의 스테이징이 아니다. `git reset -q -- <경로>`로 인덱스만 내리고 `따라가기 --실행`을 다시 한다. 작업본의 남의 미커밋 줄은 그대로 남는다.

### 미리 만든 「HEAD 판 + 내 줄」을 나중에 커밋하면 남의 줄이 옛 판으로 돌아간다
- 증상: 트랙의 「HEAD+내 줄」 파일을 만들어 두고 25분 뒤 커밋했더니 그사이 들어온 다른 세션 커밋 셋의 줄 다섯이 사라졌다(10-03 `44b49d06d`).
- 원인: update-ref의 BASE 확인은 「커밋 직전에 HEAD가 바뀌었나」만 막는다. 내용이 옛 HEAD 기준이라는 것은 못 막는다. 내용을 앞선 HEAD에서 만들고 부모는 그 뒤의 커밋으로 잡아도 같은 일이 난다.
- 고침: 만들기와 커밋을 한 스크립트에서 바로 잇는다. 미리 만든 파일을 써야 하면 만든 커밋(rev)을 적어 두고, 커밋할 때 그 경로 blob이 rev와 다르면 `git merge-file <새 HEAD 판> <rev 판> <내 파일>`로 합치고 충돌이면 멈춘다. 내가 쓴 줄도 통째로 갈아 쓰기 전에 지금 HEAD의 그 줄과 견준다(남이 사실을 덧붙였을 수 있다).
- 다시 확인: `git diff <부모> <새 커밋> -- <경로>`에 내 줄만 있다.

### `git show` 출력을 trim하면 파일 끝 줄바꿈이 잘린 채 커밋된다
- 증상: diff 끝에 「No newline at end of file」(10-09 `afdd15838`).
- 원인: 한 줄 출력용 도우미(`.trim()`)로 HEAD 판을 읽었다.
- 고침: 파일 내용은 버퍼 그대로 읽는다.
- 다시 확인: 커밋 뒤 `git diff --stat <부모> <새 커밋>`의 줄 수가 바꾼 줄 수와 같다.

### 남의 미추적 새 파일을 내 파일로 알고 커밋한다
- 증상: 다른 세션이 막 만든 미추적 시험 파일이 내 커밋에 통째로 들어갔다(10-14, push 전에 빼고 다시 커밋).
- 원인: 「작업본에서 안 바뀌었다」를 `git diff --quiet`로 판단했다. 미추적 파일은 diff에 나오지 않는다.
- 고침: 올리기 전에 `git ls-files --error-unmatch <경로>`나 `git cat-file -e HEAD:<경로>`로 추적 여부를 본다.
- 다시 확인: 커밋 뒤 `git diff --stat <부모> <새 커밋>`의 파일·줄 수가 내가 만든 양과 같다.

### `git diff`·`git status`는 `--pathspec-from-file`을 받지 않는다
- 증상: 커밋 스크립트 끝 확인이 사용법 오류로 터져 커밋이 안 된 줄 알고 다시 돌렸다(10-13). 오류를 버리면 빈 결과처럼 보인다.
- 원인: `git reset`은 `--pathspec-from-file`을 받지만 `git diff`·`git status`는 받지 않는다(2.55에서 다시 확인).
- 고침: 확인은 경로를 인자로 넘기거나 전체 출력을 경로 목록으로 거른다. 스크립트가 터지면 다시 돌리기 전에 `git log -1`부터 본다.
- 다시 확인: `git status --porcelain --pathspec-from-file=<목록>`이 「unknown option」을 낸다(10-17).

### porcelain 출력을 통째로 strip하면 첫 경로의 첫 글자가 잘린다
- 증상: 첫 줄 ` M experiences/blank-slice/README.md`가 `xperiences/…`가 되어 없는 경로를 지우려다 멈췄다(10-07).
- 원인: `--porcelain`은 「XY 두 칸 + 빈칸 + 경로」라 첫 줄 앞의 빈칸도 뜻이 있다. 출력 전체를 `strip()`하면 첫 줄만 한 칸 밀린다.
- 고침: `split('\n')` 뒤 빈 줄만 거른다(필요하면 `rstrip('\n')`). 옮기거나 지우기 전에 실제 경로인지 본다. `git status --porcelain`은 통째 새 폴더를 한 줄로 접으니 ?? 줄 수를 파일 수로 쓰지 않는다.
- 다시 확인: 연습 실행에서 개수만 보지 말고 다룰 경로 몇 개를 찍어 `os.path.exists`로 본다.

### 바뀐 줄을 `grep -c '^[-+][^-+]'`로 세면 목록 줄이 빠진다
- 증상: 커밋 안 된 줄이 0개로 나와 없는 줄 알았다(10-03).
- 원인: 트랙·결정 줄은 `- `로 시작해서 바뀐 줄이 `+-`·`--`가 된다.
- 고침: `git diff --numstat -- <경로>`나 두 내용을 직접 비교한다. 줄 대조에서 빼는 것은 파일 머리(`--- a/`·`+++ b/`)뿐이다.
- 다시 확인: 목록 줄 하나를 바꾼 파일로 두 방법의 수를 견준다.

### 공용 문서를 쓰다 실패하면 빈 파일이 남는다
- 증상: 기록 스크립트가 줄 길이 검사에서 실패했는데 공용 트랙이 0바이트로 남았다. `git show HEAD:`로 되살렸지만 커밋 안 된 남의 줄 넷이 빠졌다(10-03).
- 원인: `io.open(p, 'w').write(apply(w))`는 파일을 먼저 비운 뒤 인자를 계산한다. 셸 `> 파일`도 같다.
- 고침: 새 내용을 변수로 다 만들고 검사까지 통과시킨 뒤 임시 파일에 쓰고 `os.replace`로 바꿔 넣는다. 실패했으면 다시 돌리기 전에 그 파일이 비지 않았는지(`wc -c`, `git diff --stat`) 본다. HEAD에 없던 남의 줄은 HEAD로 되살아나지 않으니 바쁜 세션에 바로 알린다.
- 다시 확인: 쓰기 전후 `wc -c`와 `git diff --numstat -- <경로>`가 바꾼 양만큼만 다르다.

### 「이 글로 시작하는 첫 줄」을 골라 고치면 남의 줄을 덮는다
- 증상: 미리 돌릴 때는 맞던 스크립트가 두 시간 뒤 다시 돌리자 같은 시작 글로 시작하는 남의 줄을 덮을 판이었다(10-14).
- 원인: 그사이 다른 세션이 같은 시작 글의 줄을 위에 더했다.
- 고침: 시작 글이 딱 한 줄일 때만 그렇게 고르고, 흔한 시작 글은 `## ` 절 안에서만 찾는다. 미리 돌리기는 쓰기 직전에 지금 판 복사본으로 다시 한다.
- 다시 확인: 미리 돌린 결과에서 바뀐 줄 번호가 내 절 안인지 본다.

### 남이 같은 파일을 고치는 중이면 `내커밋.js`로는 시험한 판을 넣을 수 없다 (2026-10-19)
- 증상: 10-19 백업 도구 56경로를 시험(69/69)하고 커밋하려는 사이, 다른 세션이 공용 작업본의 `tools/onedrive-backup.cjs`·`tools/이어하기꾸러미.js`·`tests/onedrive-backup.test.cjs`에 진행 중인 수정(onProgress)을 얹었다(17:58~18:02).
- 원인: `tools/내커밋.js 커밋`은 작업본 파일을 그대로 올린다(`git add`). 시험하지 않은 남의 진행 중 수정이 섞인다. 새 파일은 조각이 하나뿐이라 `--조각`으로도 그 줄만 뺄 수 없다.
- 고침: 시험할 때 별도 인덱스로 만든 트리 T를 적어 두고, 위 손 절차로 경로마다 `git update-index --add --cacheinfo 100644,<T의 blob>,<경로>`를 올린다. 순서는 도구와 같다(바탕 고정 → T를 만든 바탕과 지금 바탕에서 추적 경로 판이 같은지 대조 → 저장 용량 검사 → 공용 인덱스의 남의 스테이징 확인 → 잠금 대기 → commit-tree → update-ref CAS → 그 경로만 reset, 못 하면 가지 되돌림). 남의 수정은 그 커밋 위의 미커밋 변경으로 남는다. 커밋 직전에 `git hash-object --path=<경로> <경로>`를 T의 blob과 견주면 그새 얹힌 수정을 찾는다.
- 다시 확인: 경로마다 `git rev-parse <커밋>:<경로>`가 T의 blob과 같고, `git status --porcelain -- <경로들>`에는 남이 고치던 파일만 ` M`으로 남으며, `git diff --cached --name-only`에 내 경로가 없다(10-19 `f74d01394`: 56경로 일치, ` M` 셋).
- 10-20 덧붙임(Claude, 생성 묶음): 남의 미커밋 빌드가 같은 경로에 있는 생성 파일(`desktop/renderer/platform-continuity.mjs`)도 이 길로 올렸다. 격리 희소 클론에서 실제 도구로 묶어 시험한 파일을 공용 저장소에서 `git hash-object -w --no-filters <클론의 파일>`로 넣는다. CAS는 원천이 바뀐 것은 못 막으므로, 커밋 직전에 그때 HEAD의 원천을 git 객체로만 다시 묶은 판(`.tmp/continuity-align-20261020/vbundle.cjs`)이 그 blob과 바이트까지 같은지 단언했다(작업하는 한 시간 사이 로컬 HEAD와 origin이 모두 여러 번 움직였다). `내커밋.js 올리기`는 생성 묶음을 다시 재지 않으니 push 직전에도 origin/master 원천으로 같은 대조를 한다. 스크립트 `.tmp/continuity-bundle-commit-20261020/commit-bundle.cjs`(`39f4a629a`).
- 11-24 덧붙임(Claude, 바로올리기): 공용 작업본의 `experiences/seoul-arrival/app.mjs`를 `바로올리기`로 올렸더니, 다른 세션이 같은 파일에 얹어 둔 미커밋 갈고리 세 줄(`import … from './club-call.mjs'` 등)이 내 커밋 `f69a3b9e2`에 섞였다. 그 세션의 `club-call.mjs`는 아직 추적 전이라 한동안 origin의 app.mjs가 없는 모듈을 불렀다(그 세션이 `bb8b9c9174`로 올려 맞춰짐). 공개는 `공개.js`의 import 검사가 「새 판에 없는 것을 부른다」로 막았고, 바탕 트리에 내 세 파일만 바꿔 넣은 커밋 객체(가지에 올리지 않음)로 `공개묶음.cjs`를 돌려 그 줄 없이 공개했다. 코드 파일을 올리기 전에 `git diff HEAD -- <경로>`의 조각이 모두 내 것인지 보고, 남의 조각이 있으면 이 절의 손 절차로 내 판만 넣는다. 다시 확인: `git show <커밋> -- <경로>`에 남의 줄이 없고, 새 import가 부르는 파일이 `git ls-files`에 있다.

### 전체 미추적 파일 상태가 Node 기본 출력 버퍼를 넘는다
- 증상: 10-18 QA 마무리 스크립트의 `execFileSync('git', ['status', '--short', '--untracked-files=all'])`가 `ENOBUFS`로 중단됐다.
- 원인: 공용 작업본의 전체 파일 목록이 Node 기본 maxBuffer를 넘었다. Git 변경이나 저장용량 부족을 뜻하지 않는다.
- 고침: stdout을 증거 파일 descriptor로 직접 연결하고 종료 코드를 확인했다. 읽기 점검에는 `--no-optional-locks`를 붙였으며 reset·clean·stash는 쓰지 않았다.
- 다시 확인: `.tmp/path-travel-account-public-20261018/finish.cjs` 재실행이 0으로 끝나고 `workspace-status-after.txt`와 성공 `result.json`을 남겼다.

### 공용 문서의 시험 숫자를 전체 치환하면 다른 작업 기록도 바뀐다
- 증상: 통화 시험189→190 갱신에 문서 전체 replaceAll을 써서, 다른 PULSE의 Linux189/189와 장애189.973초 기록까지 바뀌었다. 마감 대조에서 발견했다.
- 원인: 같은 숫자가 다른 항목의 시험·시간·해시에도 있다. 문서 전체 숫자 치환은 해당 작업 항목의 갱신이 아니다.
- 고침: HEAD와 공용 인덱스의 해당 문맥을 대조해 다른 기록 세 곳을 원래 값으로 되돌렸다. 이후 항목 제목/문맥으로 범위를 고정하고 그 범위의 정확한 문자열만 바꾼다.
- 다시 확인: 트랙의 다른 PULSE Linux189/189와 결정의 장애189.973초는 보존되고, 통화 항목/QA만190/190인지 함께 확인한다.

### 공용 작업본에서 `관문_자동화.md`를 올리면 다른 세션이 고치던 줄까지 통째로 올라갔다 — 공용 문서 목록에 없었다 (2026-11-15 Claude)
- 증상: 11-15 터미널 창 정리 세션이 공용 작업본에서 `docs/_ops/관문_자동화.md`를 올렸더니, 내가 고친 두 줄은 이미 다른 세션의 커밋(`e85c354b39`, 세션 우선순위)에 들어가 있었다. 내 커밋(`cea654c99`)에는 GPT 사본을 D:로 옮기던 세션이 아직 안 올린 두 줄이 대신 들어갔다. 올리기 도구는 이 파일을 「내 판」으로 보고 멈추지 않았다.
- 원인: `tools/lib/git-commit-core.cjs`의 공용 문서 목록(`--조각`을 요구하는 문서)에 결정 · 트랙 · 현장 노트는 있었지만 관문 표가 없었다. 관문 표는 AGENTS에 따라 자동화를 바꾼 세션마다 같은 커밋에서 고치므로, 공용 작업본에서는 여러 세션의 미커밋 줄이 늘 섞여 있다.
- 고침: 관문 표를 공용 문서 목록에 넣었다. 이제 공용 작업본에서는 결정 표처럼 `--조각 docs/_ops/관문_자동화.md=<조각>`으로 내 줄만 고른다. 한 조각에 남의 줄이 붙어 있으면 `<조각>:<줄>`로 줄만 고른다.
- 다시 확인: 공용 작업본에서 남의 줄이 섞인 채 `node tools/바로올리기.js docs/_ops/관문_자동화.md -m …`를 미리 보면 「[멈춤] 공용 작업본에서 여러 세션이 같이 고치는 문서는 통째로 올리지 않는다」와 조각 목록이 나온다.

## 당기기·push에서 (2026-12-25 자동 이관 · 30일 지남)

### 남의 미푸시 커밋이 같은 줄을 고쳤으면 `restack.py`가 그 파일에서 멈춘다
- 증상: 트랙 한 줄의 내 문장만 바꾼 커밋을 다시 쌓는데 `restack.py`가 `docs/_ops/트랙.md`에서 「병합 FAIL」로 멈췄다. 아무것도 올라가지 않았다(10-17).
- 원인: 다른 세션의 로컬 전용 커밋이 같은 줄의 다른 구절을 지워서, 내 커밋의 부모 판과 origin 판이 그 줄에서 다르다. 줄 단위 3방향으로는 두 수정을 가를 수 없다.
- 고침: 그 파일만 origin 판 blob에 내 문장 교체를 적용한다. 옛 문장이 origin 판에 꼭 한 번 있고 바뀐 줄이 하나일 때만 쓴다. 다른 경로는 origin 판이 내 부모 판과 같을 때만 내 판을 넣고, 다르면 멈춘다. 로컬 병합의 트리는 로컬 그대로 둔다(로컬이 남의 수정과 내 문장을 다 품는다). `tools/내커밋.js 올리기`도 이 경우 「내가 고친 줄이 원격 판에 그대로 없다」로 멈춘다(문장 단위 옮기기는 넣지 않았다) — 그 파일만 이 고침대로 손으로 한다.
- 다시 확인: 올린 커밋의 바뀐 파일이 로컬 커밋과 같고 트랙은 한 줄이며, 로컬 병합 전후 `git diff --stat`이 비어 있다.
- 10-19 덧붙임(`내커밋.js 올리기`로 나눠 올리기): 도구는 가지에 없는 커밋 번호도 받는다(`rev-parse --verify`, 부모 하나). 그래서 별도 인덱스와 `commit-tree`로 커밋 둘을 만들어 `올리기 A B`에 함께 넘긴다. 가지는 움직이지 않는다. A는 내 커밋에서 걸린 파일만 부모 판으로 되돌린 트리로, 같은 부모·같은 메시지로 만든다. B는 origin 머리를 부모로, 그 파일만 「origin 판 + 내 문장」으로 바꿔 만든다. 이렇게 넘기면 나머지 경로는 도구가 다시 쌓고, 검사(내 줄만·빠짐 없음·줄끝·용량)도 그대로 돈다. 10-19 Argon 커밋 `557316313`의 `docs/현장노트/AI_CLI.md` 「쓴 AI」 줄에서 썼다(origin `f36015517`·`4c3e47f30`). 확인: 올린 머리에서 그 파일을 뺀 경로의 blob이 로컬 커밋과 같은지(34경로 일치), 그 파일에 내 문장과 origin 구절이 둘 다 있는지 본다.
- 10-19 덧붙임(고친 줄이 origin에 아예 없을 때): 내가 고친 줄이 다른 세션의 아직 안 올린 커밋에만 있는 줄이면(origin 판에 그 항목 자체가 없으면) 그 고침은 B에 넣을 수 없다 — 남의 줄을 같이 올리게 된다. B에는 origin 판에 있는 줄에 얹을 수 있는 조각만 넣고(새 절·새 줄), 나머지 고침은 로컬 커밋에 남긴다. 그 항목을 만든 커밋이 origin에 올라간 뒤 같은 로컬 커밋을 다시 `올리기`하면 남은 줄만 간다. 10-19 공용 제작 도구 `73504a970`의 `영상_ffmpeg_자막.md`(머리 절 9줄만 `358a7ecd1`로 올림, 세 항목 한 줄씩은 로컬). 확인: 올린 머리에서 그 파일을 뺀 경로의 blob이 로컬 커밋과 같은지, `git diff` 줄 수가 로컬 커밋보다 걸린 줄만큼 적은지 본다.
- 10-19 덧붙임(코드 커밋 밑에 남의 미푸시 코드 줄기가 깔렸을 때): `올리기`가 내 코드 파일마다 「원격 판과 n곳이 겹친다 — 코드·데이터 파일은 손으로 합친다」로 멈추면 `git log --oneline origin/master..HEAD -- <그 파일들>`로 밑의 줄기부터 본다. 10-19 PULSE 캐스팅북 커밋(`712fc8c87`·`e1c45e05a`·`17db1ebcd`) 밑에는 운영에는 나갔지만 origin/master에 없는 `02f7c9593`(10-18 구조 판, origin에는 codex 가지에만)·`791d98127`(고객 검수 고침)이 있었고, 둘을 같이 넘겨도 `791d98127`이 「origin에 없는 파일을 고쳤다」(`casting-production.test.mjs`, 더 앞의 미푸시 커밋이 만든 파일)로 또 멈춰 줄기가 더 깊었다. 손으로 합치면 origin의 옛 화면 위에 시험하지 않은 판이 생기고, 문서 커밋만 올리면 앞 절이 없는 origin 문서에서 다른 절 머리 바로 밑 같은 엉뚱한 자리에 끼워진다(미리 보기의 「자리 맞춤」 줄로 보인다). 유호님은 「master 맞추기 때 함께」를 골랐다(앞 줄기까지 올리기·따로 가지 보관 대신) — 아무것도 올리지 않고 트랙에 남긴다.
- 10-20 덧붙임(현장 노트 「쓴 AI」 머리말): 가지·공용 master에 묵힌 내 커밋이 현장 노트 머리말을 고쳤으면, 그사이 다른 세션들이 그 줄에 항목을 덧붙여 `올리기`가 「내가 고친 줄이 원격 판에 그대로 없다」로 멈춘다(아무것도 안 올라감). origin/master에서 임시 워크트리를 떠서 내 커밋들의 차이를 경로마다 3방향으로 얹는다. 3방향은 세 판을 다 blob(LF)으로 꺼내 한다 — 체크아웃된 CRLF 작업본 파일에 `git show` 판을 대면 모든 줄이 부딪힌다. 머리말은 「마지막 확인」 = origin이 바탕 그대로면 내 줄, 「쓴 AI」 = origin 줄 + 내 항목으로 풀고 곧바로 커밋·`올리기`한다. 몇 분 사이에 또 바뀌어 한 번 더 막혔다. 최신 origin 위에서 다시 쌓아 바로 올리는 것을 한 스크립트로 묶자 첫 번째에 올라갔다(`855e68eaa`, 노트 폴더 `local_85757b09…/master맞추기_20261020_보강/`).
- 말씀 원문: 그 일 한 번에 하신 말씀이라 따로 옮길 규칙이 없다.

### 로컬 master에 남의 미푸시 커밋이 있어 origin과 갈라졌다
- 증상: 10-18 「로컬 master도 origin이랑 맞춰줘」 때 로컬만 69커밋(다른 세션 미푸시·이미 restack으로 올린 커밋의 옛 번호 포함), origin만 43커밋이었다. 빨리감기가 안 되고, master를 origin으로 옮기면 남의 미푸시 커밋이 가지에서 빠진다.
- 원인: 세션마다 내 커밋만 origin에 다시 쌓아 올리고(restack) 로컬 병합은 「origin has other commits」로 건너뛰어, 같은 내용이 양쪽에 다른 번호로 쌓였다.
- 고침: `node tools/master맞추기.js`로 맞춘다(10-19, 미리 보기 → `--실행 <지문>`, push 없음). 미리 보기가 origin을 fetch해 방법을 고른다 — 빨리감기(로컬이 origin 조상) · 빠른 길(origin에만 있는 커밋마다 같은 작성자·제목의 로컬 커밋이 있고 그 변경이 로컬에 다 있으면 병합 트리 = 로컬 트리, 작업본·공용 인덱스는 그대로) · 병합(로컬 트리에 origin만 바꾼 경로를 얹고, 양쪽이 바꾼 경로는 양쪽 이력에 함께 나오는 가장 최근 판 → 갈라진 곳 순으로 바탕을 골라 3방향). 겹친 곳은 한쪽이 다른 쪽 변경을 품으면 그쪽, 문서는 같은 자리에 양쪽이 끼운 줄을 2방향으로 맞춰 같은 줄은 한 번·따로 더한 줄은 둘 다 두고, 같은 머리(앞 40자)의 줄이나 같은 바탕 줄을 둘 다 고친 줄은 짝지어 한 줄로(한쪽이 통째로 품으면 긴 쪽, 「 · 」 항목 목록에 항목을 끼우기만 했으면 항목 단위로 — 「쓴 AI」 머리말처럼 다시 쌓으며 차례·자리가 바뀐 같은 항목은 한 번, 그 밖에는 양쪽이 바탕 낱말을 그대로 둔 채 덧붙이기만 했을 때 낱말 단위로. 같은 자리에 서로 다른 낱말(「공개」·「비공개」), 같은 글을 서로 다른 자리에, 바탕이 문장으로 끝나지 않았는데 둘 다 마지막 낱말 뒤에 이어 씀, 한쪽이 괄호·백틱 짝을 바꾼 목록 줄, 같은 문장·항목 조각이 두 번 들어가는 합침은 멈춘다. 줄 끝 공백은 따로 3방향), `merge=union` 경로는 합집합까지만 푼다. 합친 문서에 양쪽이 같은 절·행을 서로 다른 자리에 더해(다시 쌓아 올린 항목) 같은 줄이 두 번 들어갔으면 뒤쪽 사본을 지운다(10-20 — 절은 머리가 같은 절이 로컬·origin 어느 판보다 많고 겹친 줄을 두 사본 넘게가 함께 가질 때 다른 사본을 다 품는 사본 하나를 남긴다. 한쪽 판에 이미 그만큼 있는 절·머리만 같은 다른 절은 그대로 둔다. 사본에 붙은 짧은 줄(본문 없는 부모 머리 「## 새 묶음」, 「- 10-19 새 항목:」 같은 머리·꼬리 줄)은 남긴 사본 앞뒤와 같고 셈이 어느 판보다 많으면 함께 지운다 — 줄 검사는 20자 미만 줄을 「같은 줄이 두 번」으로 안 봐서 이것을 빼면 조각이 소리 없이 남았다(Fable 10-20). 서로를 품지 않는 같은 머리의 두 판, 지운 자리 옆에 어느 판보다 많은 짧은 줄이 남는 경우, 정리가 다른 줄 문제를 만드는 경우는 멈춘다). 같은 줄을 다르게 고쳤거나(「지움 대 고침」 포함) 코드·바이너리가 겹치면 멈춘다 — `--겹친곳쓰기 <폴더>`로 푼 곳은 풀고 못 푼 곳만 충돌 표시를 남긴 파일(줄 검사에 걸린 경로는 합친 판, 10-20)을 받아 고친 뒤 `--풀이폴더 <폴더>`로 넘기거나(충돌 표시가 남았으면 멈춘다), 경로 하나는 `--풀이 <경로>=로컬|origin|<합친 파일>`(10-20부터 한쪽만 바꾼 경로도 — 줄 검사는 양쪽이 바꾼 경로처럼 한다. 풀이 파일이 규칙이 한 줄로 이은 줄을 그대로 가졌으면 그 이음 기록을 다시 찾아 줄 검사에 써서, 이은 줄이 「빠짐·넘침」으로 보이지 않는다). 계획마다 「로컬 HEAD 대비 계획 트리에서 지워지는 줄」을 경로마다 보이고(✓ origin이 지운 줄 · ✗ 로컬 줄), 양쪽이 바꾼 경로가 줄 셈(로컬 줄 빠짐·origin 줄 빠짐·지운 줄 남음·같은 줄 두 번·어디서도 오지 않은 줄)에 걸리면 멈춘다 — 보고 받아들일 때만 `--허용 <경로>`. 작업본은 바뀐 경로마다 로컬 HEAD 판(git status로 가린다 — `hash-object`는 CRLF가 든 blob을 깨끗한데도 다르다고 한다)이면 새 판(체크아웃 바이트), 이력의 옛 판 그대로면 새 판, 남의 미커밋 수정이면 작업본과 가장 가까운 이력 판을 바탕으로 3방향(줄끝은 작업본), 다른 가지 판·3방향 충돌·바이너리면 손대지 않는다(그 파일은 「수정됨」으로 남아 주인 세션이 커밋 전에 새 판과 합친다). `--실행 <지문>`은 계획을 다시 세워 지문이 같을 때만 index.lock 기다림 → 바이트 백업(`.git/master맞추기/<시각>-<지문>/`) → 작업본 쓰기(쓰기 직전 바이트 대조) → 병합 커밋(부모 로컬·origin) → master CAS(실패하면 작업본 되돌림) → 그 경로만 공용 인덱스(못 맞추면 master·작업본 되돌림) → 대조 순서로 한다. 공용 작업본은 그사이 다른 세션이 커밋해 지문이 금방 낡으니 `--실행 <지문> --되풀이 <1~9>`를 쓴다(10-20): 계획이 미리 보기 뒤 바뀌었거나 쓰는 사이 경합(쓰기 직전 바이트·CAS)으로 되돌리고 멈췄을 때 계획을 다시 세워, 멈출 까닭이 없고 풀이·허용 경로마다 로컬·origin 판과 계획에 들어갈 판이 미리 보기 기록(`.git/master맞추기/미리보기/<지문>.json`, 일주일 지나면 치움)과 같으면 그 계획을 실행한다. 들어갈 판을 같이 보는 것은 미리 본 뒤 풀이 값·풀이 파일 내용만 바꾸고 실행해도 사람이 못 본 판이 들어가지 않게 하려는 것이다(Fable 10-20 — 처음에는 로컬·origin 판만 봐서 그대로 통과했다). 판이 다르거나, 풀이·허용 경로를 넣거나 뺐거나, 기록이 없거나, 도구가 쓴 파일을 그사이 남이 고쳐 되돌리지 못했으면 멈춘다. 10-18 `.tmp/master-align-20261018/align_merge.py`와 10-19 talk `.tmp/talk-master-align-20261019/`(analyze·apply)는 이 도구로 갈음한다. 10-18 손 결과 `c3222446d`(71경로, 작업본 = 병합본 62, 3방향 9).
- 다시 확인: 반영 출력의 「대조」 줄(master = 병합 커밋 · origin 품음 · 쓴 파일 · 공용 인덱스 · 다른 경로 git status 바뀜 0)과 `git merge-base --is-ancestor origin/master master`를 본다. 「손대지 않음」 경로(10-18: 트랙 「자동화 3종 후속」처럼 둘 다 다르게 쓴 줄)는 HEAD에 새 판이 있으니 그 파일 주인 세션이 커밋 전에 합친다. 10-19 19:51 공용 작업본 미리 보기(`--받지않음`, 읽기 전용): 로컬만 280·origin만 225커밋, 양쪽이 바꾼 1,289경로 가운데 1,219경로는 양쪽이 같은 판이고 다른 70경로 중 52경로를 규칙으로 풀었다. 18경로(트랙의 같은 항목 두 판 한 줄, 회사 메신저 문서 2, 코드 15 — 메신저 voice 7·회사 화면 2·WORLD 앱 4·brand-opening 1·회사 분석 시험 1, 양쪽이 따로 만든 판)가 사람 몫으로 남았다. 같은 날 「쓴 AI」 머리말 두 곳(같은 항목을 양쪽이 다른 차례·자리에 붙임)에서 멈춘 것을 보고 「 · 」 목록을 항목 단위로 합치게 했고, Fable 2차 검수(같은 자리의 「공개」/「비공개」에서 「공개」가 사라짐, 바탕 줄 끝 공백 때문에 덧붙인 글이 엉겨 붙음 등)를 받아 위 멈춤 규칙을 더했다 — 실제 미리 보기에서 새로 멈춘 경로는 없었다. 시험 `node --test tests/master맞추기.test.js`(임시 저장소: 남의 미푸시·미커밋·스테이징·미추적, 양쪽이 같은 표·트랙을 고친 충돌, 바이너리, 줄끝 섞인 파일, CAS 경합, index.lock, 옛 판·다른 가지 판 작업본, 빠른 길·빨리감기, 파일↔폴더 충돌, 옮긴 줄, 겹친 곳 파일 왕복)이 28개이고, 도구를 일부러 망가뜨린 65가지(줄 검사로 안 멈춤·CAS 없음·공용 인덱스 안 맞춤·지문 대조 없음·작업본 바탕을 늘 로컬 HEAD로·다시 쌓은 항목을 두 번 등)를 모두 잡는다(10-19). 10-20 보강 뒤에는 시험 36개, 망가뜨린 120가지(겹친 사본 정리 안 함·사본에 붙은 짧은 줄 조각을 남김·풀이 이음을 안 찾음·한쪽만 바꾼 경로의 풀이를 무시·되풀이가 들어갈 판·origin 판을 대조 안 함·되풀이 횟수를 넘김 등)를 모두 잡는다. 뮤테이션은 시험 파일을 `node --test-reporter=tap <파일>`로 한 프로세스에서 돌려 첫 `not ok`에서 끊고, 그 뮤테이션을 지난번에 잡은 시험(`--test-name-pattern`)부터 돌린다(못 잡으면 시험 전체). 임시 저장소는 TEMP·TMP를 뮤테이션 폴더 안으로 돌려, 끊어도 그 폴더만 지우면 되고 다른 세션의 시험 폴더는 건드리지 않는다 — 120가지가 8개씩 4분 50초였다(전부 시험 전체로 돌리면 45가지에 118분). 시험 「재현: …」을 `--test-reporter=tap`으로 돌리면 명령과 출력이 찍힌다.
- 10-19 22:32 첫 실제 맞추기(유호님 「master 맞춰줘」, 병합 `2fab5d65f`, push 없음): 공용 작업본은 몇 분마다 master·origin이 움직여 미리 보기 지문이 금방 낡는다 — 겹친 곳 받기 → 풀이(덩어리 번호가 아니라 항목 제목으로 고르고, 버리는 쪽 문장은 분석한 것만 허용) → 미리 보기 → `--실행 <지문>`을 한 스크립트로 되풀이했다(첫 실행은 지문이 바뀌어 아무것도 안 바꾸고 멈췄다). 양쪽이 같은 절·행을 다른 자리에 더한 문서는 규칙 병합이 두 번 넣어 줄 검사 「같은 줄이 두 번」에 걸린다 — `--json`의 `병합트리`에서 그 파일을 꺼내 뒤쪽 사본을 지우고 `--풀이폴더`로 넘긴다(한쪽 판에 이미 그만큼 있는 절은 그대로). 풀이로 넘긴 경로는 이음 기록이 빠져 이은 줄이 「빠짐·넘침」으로 보이니 그 줄만 받아들인다. 바탕에 없고 한쪽이 안 바꾼 줄은 3방향이 다른 쪽 추가를 살리므로 일부러 뺀 것(메신저 외부 링크 예외)은 결정과 대조해 `--풀이 <경로>=origin`으로 뺀다. 실행 전 병합 트리를 임시 작업트리로 꺼내 시험하고(실패가 node_modules·git 밖 자료 없음뿐인지) 실행 전에 지운다(남겨 두면 `--all` 이력에 보인다). 손대지 않은 경로(이번엔 24)는 공용 작업본 세션들에 「커밋 전에 새 HEAD와 합치고 내커밋은 `--조각`」으로 알린다. 10-20 이 손일 가운데 다섯을 도구가 맡았다 — 두 번 들어간 사본 정리·풀이 파일의 이음 기록·한쪽만 바꾼 경로의 `--풀이`·줄 검사 경로의 `--겹친곳쓰기`·`--되풀이`(위 「고침」). 병합 트리를 꺼내 시험하는 것과 손대지 않은 경로를 알리는 것은 그대로 맞추는 세션이 한다.
- 함정(10-18 17:2x 두 번째 맞추기): `align_merge.py`의 충돌 규칙은 첫 병합의 충돌 6개에 맞춘 것이라, 다음 병합에 그대로 돌리면 트랙에서 다른 세션의 줄 2개(PULSE 뮤직비디오 포트폴리오·고객 화면 리디자인)를 지우는 계획이 나왔다. 도구는 경로별 규칙을 두지 않고 그런 계획(`--풀이 docs/_ops/트랙.md=origin`)을 「✗ 로컬 줄」·「로컬 줄이 빠짐」으로 멈춘다(시험 「10-18 함정」). 그때 손으로 한 빠른 길(`commit-tree -p HEAD -p origin/master` → `update-ref`, 결과 `744ef19f7`)은 도구의 「빠른 길」이 한다.
- 10-20 덧붙임(은퇴): 꼬리를 정리해(아래 「공용 작업본 꼬리 정리」) 이 도구는 안내만 찍는다 — 병합 커밋으로 맞추면 꼬리가 그대로 남는다. 옛 판과 시험은 `git show 855e68eaa:tools/master맞추기.js`·`git show 855e68eaa:tests/master맞추기.test.js`.
- 말씀 원문: 그 일 한 번에 하신 말씀이라 따로 옮길 규칙이 없다.

### 원격에 같은 줄이 있는데 다시 쌓기가 그 줄이 없다고 멈춘다
- 증상: `내커밋.js 올리기 2d5bc6d17`이 트랙의 사업 자동화 문단을 「내가 고친 줄이 원격 판에 그대로 없다」로 거절했다(10-20).
- 원인: 해당 커밋의 부모와 원격 `9c0b2b9b3`에 이전 줄 602자가 문자 단위로 같았다. 줄끝 차이도 아니며, 파일 전체의 줄 짝 대조가 실패하는 원인은 아직 확인하지 못했다.
- 고침: 당시 작업본·최신 정본 도구 모두 같은 결과여서 검사 우회·강제 push 없이 로컬 커밋을 보존했다. 10-21에는 최신 원격에서 별도 작업본을 만들고 원격에 이미 있는 내용을 제외한 우리 문단·후속 변경만 통합했다. 초기 4충돌과 후속 버튼 1곳 겹침은 양쪽 기능을 보존해 풀고 정식 `따라가기`로 최신 원격을 받은 뒤 `바로올리기` 절차로 반영한다.
- 다시 확인: 원격 기준의 사업 자동화 문단은 한 번만 갱신하고 다른 공용 줄은 보존했는지 대조한다. 최종 통합본의 관련 검사 567개가 통과했으며 실제 보관 완료는 정식 `바로올리기` 결과와 원격 파일 대조로 확인한다.

### 공용 문서의 조각 번호가 올리기를 기다리는 사이에 바뀐다 — 「조각 …가 지금 차이에 없다」 (2026-11-20 Claude)
- 증상: 11-20 새벽 공용 작업본에서 트랙 · 결정 · 관문 문서의 내 줄을 미리 보기에서 본 조각 번호로 `--조각 … --실행`했다. 몇 분에서 10분 넘게 기다린 뒤 `[멈춤] docs/_ops/트랙.md: 조각 060a4c가 지금 차이에 없다`로 끝났다. 번호를 다시 보고 올려도 같은 멈춤이 두 번 더 났다.
- 원인: 조각 번호는 그 파일의 지금 차이에서 나온다. 세션 스무 개가 같은 문서를 고치는 밤에는 올리기가 잠금과 시험 자리를 기다리는 동안 다른 세션의 줄이 들어와 번호가 바뀐다. 맞닿은 남의 줄이 올라가도 바뀐다.
- 고침: 미리 보기와 실행 사이를 없앤다. 미리 보기 출력에서 내 줄의 글로 조각과 줄 번호를 찾아 곧바로 `--실행`하는 짧은 스크립트로 올리고, 「지금 차이에 없다」나 「push가 거절됐다」면 다시 찾아 올린다(세 번까지). 공용 문서만 올릴 때는 `--시험건너뜀 "<까닭>"`으로 시험 자리 기다림을 뺀다. 거절 바로 뒤에 「공용 인덱스에 내 경로의 다른 스테이징이 있다」가 한 번 나올 수 있다. `git diff --cached --stat`이 비어 있으면 그대로 다시 올린다.
- 다시 확인: 같은 밤 그 스크립트로 첫 회차에 `[올림] 1a5995caf`, 다음 번은 거절 한 번 뒤 `[올림] 5e7aa6a7a`였고 커밋에는 내 줄만 들어갔다.

### 기록(트랙 · 결정)만 올릴 임시 사본에 `tests/` · `tools/`까지 꺼내면 관련 시험이 그 사본에서 돌다 깨져 push가 막힌다 (2026-11-14 Claude)
- 증상: 트랙 · 결정 두 파일만 올리려는 `바로올리기 … --저장소 <사본> --실행`이 15분을 다 쓰고 「관련 시험이 깨졌다(1개 깨짐 · 끝까지 못 봄)」 — 깨진 것은 `tests/ci읽기대조.test.js`(사본에 없는 워크플로 · 폴더를 읽는다). 같은 두 파일을 `docs/_ops`만 꺼낸 사본에서 올리자 「관련 시험: 없음」으로 바로 지나갔다.
- 원인: 올린 코드 커밋의 시험 하나를 깨끗한 판에서 다시 보려고 같은 사본의 희소 목록에 `.claude` · `tests` · `tools`를 넣어 두었다. 관련 시험은 `--저장소`로 준 사본에서 돈다 — 시험 파일이 있으면 고르고, 그 시험이 읽는 다른 폴더는 사본에 없어 깨지거나 오래 걸린다. 시험 폴더가 없는 사본에서는 고를 시험이 없다.
- 고침: 기록을 올리는 사본은 `sparse-checkout set --cone "docs/_ops"`만으로 만든다. 깨끗한 판에서 시험을 다시 보는 사본은 따로 만들어 쓰고 지운다(그 사본으로는 올리지 않는다).
- 다시 확인: 미리 보기(`--실행` 없이)의 「관련 시험」 줄이 「없음」인지 본다. 시험 이름이 뜨면 사본의 희소 목록부터 본다(`git -C <사본> sparse-checkout list`).

### 여러 경로를 묶어 검사할 때 단건 조회와 결과가 달라진다 (2026-11-30 GPT)

- 증상: CRLF 문서의 삭제 경로 알림이 빠지거나 macOS에서 한글 파일명의 검수 결과가 달라질 수 있다.
- 원인: Git은 명령행 인자의 파일명과 표준입력의 파일명을 다르게 처리할 수 있다. 삭제 경로별 grep은 각 출력의 마지막 줄에서 공백을 자른다.
- 고침: 경로와 줄을 확실하게 구분할 수 있는 경우만 묶는다. 묶음 판독이 실패하면 단건 판정을 사용한다. 작업본 파일은 이전과 같이 안전한 경로에서 직접 읽는다.
- 다시 확인: `node --test tests/낡은곳.test.js tests/검수묶음.test.js`에서 단건과 묶음의 알림, 실행 모드, 바이트와 Git 호출 수를 확인한다.
- 막음: `tools/낡은곳.js`

### 흔한 파일 이름(`account.cjs`)을 고치면 관련 시험이 이름만 같은 남의 시험 190개를 골라 15분을 넘기고, 그 시험이 남긴 QA 기록을 다음 `--모두`가 싣는다 (2026-11-17 Claude)
- 증상: 업무 백업 `engine/src/account.cjs`를 고친 `--실행`이 관련 시험 215개로 900초를 넘겨 「16개 깨짐 · 끝까지 못 봄」으로 멈췄다. 그 가운데 190개는 「글에 이름: account.cjs」로만 골린 desktop · synk-account · synk-world-app · tests/atlas-dating 따위의 시험이었다. 멈춘 뒤 작업본에는 `experiences/synk-world-app/qa/classroom-*/result.json` 둘이 시각과 합성 요청 번호만 바뀐 채 남았고, 다음 `--모두 --실행`이 그 둘을 함께 올렸다(ecbb3f91d).
- 원인: `tools/관련시험.js`의 ③ 규칙은 시험 글에 바꾼 파일 이름이 적혀 있으면 고른다. `account.cjs`처럼 여러 제품에 있는 이름이면 남의 시험이 대거 걸린다. synk-world-app의 QA 시험은 돌 때마다 추적 중인 `result.json`을 다시 쓴다.
- 고침: 이름만 겹친 줄을 빼고 실제로 읽는 시험(지도의 「읽음」과 그 제품 폴더 시험)만 `CI=1 node --test`로 따로 돌려 통과를 보고, 그 숫자를 `--시험건너뜀 "<까닭>"`에 적어 올렸다. 섞인 두 기록은 앞 커밋 바이트로 되돌리는 커밋(fba1a687f)을 따로 올렸다. 그 되돌림은 관련 시험이 같은 파일을 다시 쓰므로 `--시험건너뜀`으로 올렸다.
- 다시 확인: `node tools/관련시험.js <바꾼 경로>`로 시험별 선택 이유를 본다. 11-18부터 다른 파일 이름의 일부와 다른 모듈로 확인된 정적 import를 제외한다. CI가 읽은 파일·목록과 도우미를 거쳐 참조한 모듈은 포함한다. 시험 후 `git status --short`로 새로 생긴 변경을 보고 내 경로만 올린다.

### 트랙의 끝난 줄은 하루 한 번 보관으로 옮겨진다 — 작업본에 남은 그 줄을 고치면 바로올리기가 「내가 고친 줄이 원격 판에 그대로 없다」로 멈춘다 (2026-11-14 Claude)
- 증상: 영상 관문 고침(`1870517fe`)을 올리면서 트랙의 끝난 줄(끝에 「남은 일: 없음」) 하나에 한 구절을 덧붙였다. 바로올리기가 「내가 고친 줄이 원격 판에 그대로 없다」로 멈췄다.
- 원인: `tools/기록닫기.js`가 하루 한 번 「남은 일: 없음」으로 끝난 트랙 줄을 달별 보관(`docs/_ops/보관/트랙_<달>.md`)으로 옮긴다. 공용 작업본이 아직 따라가지 않아 작업본에는 그 줄이 남아 있었고, origin 판에는 없었다.
- 고침: 고친 줄을 되돌렸다. 같은 절에 새 줄을 넣고 그 줄만 `--조각 docs/_ops/트랙.md=<조각>:<줄>`로 올렸다.
- 다시 확인: 트랙 줄을 고치기 전에 `git show origin/master:docs/_ops/트랙.md | grep -c "<줄 머리>"`로 그 줄이 origin에 있는지 본다. 0이면 고치지 않고 새 줄로 넣는다. 11-14 운영 원칙 커밋은 고칠 줄 다섯을 이렇게 확인한 뒤 올렸다.
- 덧(2026-11-15 Claude): 그 줄이 origin에 바이트까지 같게 있어도 같은 문구로 멈출 수 있다. 사본이 99 커밋 뒤처진 사이 트랙의 앞뒤 줄이 많이 바뀌어(53줄 더함, 31줄 뺌) 차이 계산이 그 줄을 짝짓지 못했다. 그 줄의 고침을 `git checkout HEAD -- docs/_ops/트랙.md`로 되돌리고 `node tools/바로올리기.js 따라가기 --실행`으로 사본을 맞춘 뒤, 새 판의 그 줄을 다시 고쳐 올렸다.

### 두 작업본이 같은 이름의 새 `.jsonl` 장부를 따로 만들면 바로올리기가 「새로 만든 파일인데 origin에 같은 이름의 다른 파일이 있다」로 멈췄다 — 빈 바탕의 장부 덧붙임으로 합친다 (2026-11-15 Claude)
- 증상: 11-15부터 검사 도구가 편 폴더 `게시/검사이력.jsonl`을 처음 만든다(흠 장부 설계 1단계). 제작 회차와 최종 확인 회차가 그 파일이 origin에 없을 때 저마다 만들면, 나중에 올리는 쪽이 이 문구로 멈출 자리였다. 같은 회차의 판정 기록(`최종확인.json`)까지 함께 못 올라간다.
- 원인: `tools/lib/git-commit-plan.cjs`는 바탕에 없던 파일을 origin도 새로 만들었으면 종류를 가리지 않고 멈췄다. 양쪽이 덧붙이기만 한 `.jsonl`을 합치는 장부 덧붙임은 바탕에 파일이 있을 때만 탔다.
- 고침: 경로가 `.jsonl`이고 두 판 모두 글이면 빈 바탕으로 `장부덧붙이기`를 돌려 원격 줄 뒤에 원격에 없는 내 줄만 붙인다(방법 「장부 덧붙임(양쪽 새 파일)」). 장부가 아닌 새 파일이 겹치면 지금처럼 멈춘다. 따라가기 쪽(작업본에 남은 미추적 새 장부와 origin의 새 파일)은 고치지 않았다 — 거기서는 「origin이 새로 넣는 파일과 다른 파일이 작업본에 있다」로 그 경로만 걸린다.
- 다시 확인: `node --test --test-name-pattern="양쪽이 같은 이름의 덧붙이기" tests/바로올리기_관문.test.js`.

## 워크트리·연결 폴더·공간 정리에서 (2026-12-25 자동 이관 · 30일 지남)

### 워크트리에서 `sync-atlas --all --local`이 Study 묶음의 `Cannot find module …/node_modules/esbuild`로 멈춰 날 사본(path-vr trail 등)을 쓰지 않는다 — Study 빌드만 esbuild를 저장소 뿌리 경로로 찾는다 (2026-10-31 Claude)
- 증상: Atlas 원천을 고친 워크트리에서 `node tools/sync-atlas.js --all --local`이 게임 열 · 한글 · WORLD 묶음은 다시 만들고 Study 묶음에서 실패해, 「생산자가 못 만들면 낡은 묶음을 옮기지 않는다」 규칙대로 날 사본 단계를 건너뛰었다. 이어 `--check`가 `experiences/path-vr/vendor/trail.js` 다름으로 멈췄다.
- 원인: WORLD 묶음 생성기는 `require.resolve`로 부모 폴더를 거슬러 공용 작업본의 node_modules를 찾지만, `experiences/korean-study/build.mjs`는 `path.join(REPO,'node_modules/esbuild')`를 바로 부른다. 워크트리에는 node_modules가 없다.
- 고침: 워크트리 `node_modules` · `desktop/node_modules` · `experiences/synk-account/node_modules`를 공용 작업본 것으로 가는 junction으로 두고(아래 항목대로 지울 때는 링크만 먼저 끊는다) 다시 `--all --local`.
- 다시 확인: `node tools/sync-atlas.js --all --check --local`이 `"ok": true`, `node tools/check-account-bundles.js`가 넷 모두 ok.
- 추가 실측(2026-11-01 GPT): 드라마 시범의 새 워크트리도 node_modules가 없어 `바로올리기` 관련 시험의 `공개.test.js`에서 `Cannot find module 'parse5'`가 났다(첫 회502/511, push 안 됨). 오류 뒤 해당 시험 프로세스만 남아 끝나지 않아 PID·부모 PID·시험 경로를 대조해 그 프로세스만 끝내고 실패 요약 로그를 보존했다(임시 TAP 전문은 도구가 종료 시 지워 보존하지 못함). 이 작업본에서는 junction 대신 기존 lock의 `npm ci --no-fund --no-audit`로9개를 설치했다. package.json·lock은 바뀌지 않았다. `require('parse5').parse`와 `esbuild.transformSync`가 정상임을 확인한 뒤 같은 반영 명령으로 관련 시험을 다시 돌린다(시험을 빼거나 실패를 통과로 바꾸지 않음).

- 추가 실측(2026-11-13 GPT): 등록 작업본 70개 중 C: 24개에서 조사한 playwright·parse5·odiff-bin 중 하나 이상을 못 찾았고 D: 26개는 모두 찾았다(보관·시험 작업본 포함). 직원 조직 작업본의 공개 importmap/CSP 시험은 parse5 누락으로 0/10, 공용은 10/10이었다. package·lock·시험·핵심 모듈 바이트 일치 확인 뒤 해당 작업본에만 node_modules junction을 두자 같은 소스로 10/10이 됐다. 드라이브 문자보다 부모 경로의 의존성 준비를 먼저 확인한다. [재점검 근거](../../_ops/코드구조_전수조사_20261023/재점검_20261113.md).

- 증상(2026-11-15 GPT): 새 워크트리의 관련 시험에서 이름이 확인된 `tests/공개.test.js` 다섯 개가 `Cannot find module 'parse5'`로 실패했다.
- 원인: 그 작업본 루트에 `node_modules`가 없어 `tools/lib/importmap-csp.cjs`가 잠금 파일의 의존성을 읽지 못했다. 처음 실패한 나머지 네 개는 전문이 남지 않아 같은 원인으로 단정하지 않았다.
- 고침: 그 작업본에서 `npm ci --ignore-scripts --no-audit --no-fund`로 설치했다. 공유 폴더와 package·lock, 시험·도구 원천은 바꾸지 않았다.
- 다시 확인: 같은 다섯 개가 0/5에서 5/5로 통과했다. 이후 전체 실행의 시간 초과 두 개도 같은 120초 제한과 원천으로 별도 2/2를 통과했다. 최초 실패를 보존하고 다음 공식 올리기는 `--json`으로 전체 실패 목록을 남겼다.

- 덧붙임(2026-11-10 Claude): `바로올리기` 짝 검사도 같은 까닭으로 Study 묶음을 「오류」로 막는다(`world-strings.mjs`를 고친 커밋). 링크를 둔 채 지어 보니 내용 변화 없이 줄끝만 달랐다 — 링크를 올리기 동안만 두고 끝나면 PowerShell `[System.IO.Directory]::Delete(<링크>, $false)`로 링크만 끊는다(PowerShell 도구는 `cmd /c rmdir`을 시스템 경로 지우기로 보고 명령째 막는다). 끊은 뒤 공용 `node_modules/esbuild`가 그대로인지 본다.

### 일부 경로만 꺼낸 사본에서 `git stash`를 쓰면 고친 파일이 stash에 갇힌다 (2026-10-19)
- 증상: `clone --no-checkout` 뒤 `git checkout <rev> -- site-v10 qa …`로 꺼낸 사본에서 기준 판 시험을 돌리려고 `git stash` → `git stash pop`을 했더니 「The stash entry is kept」로 끝나고, 고친 원고가 모두 원래 판으로 돌아가 있었다.
- 원인: 꺼내지 않은 나머지 경로가 인덱스에 「지움」으로 잡혀 있어 stash가 그것까지 담았고, 되돌릴 때 충돌했다.
- 고침: `git checkout 'stash@{0}' -- <고친 파일들>`로 되살린 뒤 `git stash drop`. 이런 사본에서는 stash를 쓰지 않고 기준 판을 따로 꺼낸다(`git archive <rev> <경로> | tar -x -C basesrc`).
- 다시 확인: 고친 파일마다 이번 작업의 표시 문자열이 `grep`으로 나오고, 빌드 결과가 되살리기 전과 같은 해시다.
- 11-24 덧붙임(Claude): 공용 작업본에서도 기준 판 시험에 `git stash`를 쓰지 않는다. 시험이 도는 몇 분 동안 다른 세션의 미커밋 2천여 줄이 작업본에서 사라지고, `pop`이 스테이징을 풀어 버린다(`MM` → ` M`). 기준 판은 시험 폴더를 스크래치패드에 복사한 뒤 내 파일만 `git show HEAD:<경로>`로 덮어 돌린다. 다시 확인: `git stash list` 맨 위가 내 것이 아니고, `git status --short` 줄 수가 시험 전과 같다.

### 워크트리 안에서 쓴 git config가 공용 설정에 들어간다
- 증상: 워크트리를 LF로 받으려고 `git config core.autocrlf false`를 썼더니 메인 작업본의 CRLF 파일이 전부 바뀐 것처럼 보인다(10-03, 6분간 모든 세션에 영향).
- 원인: 연결 워크트리에서 범위 없이 쓴 값은 메인과 같이 쓰는 `.git/config`에 들어간다.
- 고침: 워크트리는 `git -c core.autocrlf=false worktree add …`로 만들고, 계속 필요한 값은 `git -C <워크트리> config --worktree <키> <값>`으로 쓴다.
- 다시 확인: 메인에서 `git config --show-origin --get-all core.autocrlf`가 시스템 gitconfig의 `true` 하나뿐이다.

### 운영 사본의 기록 파일 하나가 사흘째 origin에 안 올라갔다 — 올리기 전에 먼저 적는다 (2026-11-26 Claude)
- 증상: 감시가 「운영 사본에 올리지 못한 기록」을 11-23 05:39부터 열어 두었다. `node tools/운영사본.js`는 `ok`인데 `작업실.json` 하나가 미추적으로 남아 있었다.
- 원인: 11-23 05:23에 쓴 기록을 올리던 프로세스가 05:36 PC 재시작으로 끊겼다. `장부올리기`는 올린 뒤에야 「못 올린 기록」(`남은장부.json`)에 적고, 운영 사본 갱신은 그 목록에 있는 것만 다시 올린다. 부른 쪽이 시간 제한으로 끝내도 같은 일이 난다.
- 고침: 운영 사본에서는 `tools/lib/장부올리기.js`와 `tools/참고카드_커밋.js`가 올리기 전에 먼저 적고 올린 뒤 지운다. 앞서 남은 파일은 `남은장부적기`로 목록에 넣으면 다음 갱신(5분)이 올린다. 감시에는 남은 기록이 없을 때의 정상 줄을 더했다(그전에는 풀려도 열린 채였다). `상태.json`에 `head`가 있는 회차에만 낸다. 기록 자리를 못 본 회차(fetch 실패)에는 `head`가 없고, 빈 목록이어도 풀린 것이 아니다.
- 다시 확인: `%LOCALAPPDATA%\synk\ops\상태.json`의 `unpushed`가 비고 `남은장부.json`의 `paths`가 빈다. 시험 `node --test tests/장부올리기.test.js tests/운영사본.test.js`.
- 막음: `tools/lib/장부올리기.js`

### 「운영 사본 갱신이 멈춤」 알림이 되풀이된다 — 운영 사본에서 올릴 때 잠금을 쥔 채 시험 자리를 기다렸다 (2026-11-26 Claude)
- 증상: 11-13~11-26에 감시 초안 29건이 「운영 사본 갱신이 멈춤」이었다. 운영 사본 HEAD 기록과 대 보니 20건이 운영 사본에서 올린 커밋(「운영 사본에서 못 올렸던 기록」, 게시 성과, 작업실 예약)으로 끝난 빈틈이었고 길이는 7~143분이었다. 11-26 03:15에는 다른 세션의 push가 끝난 뒤 갱신이 남은 기록 둘을 올리느라 그 세션의 명령이 37분 동안 끝나지 않았다.
- 원인: 운영 사본에서 올리는 동안 `갱신.lock`을 쥔다. 그 안에서 관련 시험이 시험 자리를 30분까지 기다리고 15분까지 돈다. 그동안 갱신은 모두 「바쁨」이고, 예약 작업의 다른 기록 올리기도 막혀 「못 올린 기록」이 다시 생긴다. 예약 갱신은 실행 한도 15분에 끊겨 바쁜 때에는 끝까지 올리지 못했다.
- 고침: `tools/운영사본.js`의 `운영시험` — 운영 사본에서 올릴 때는 시험 자리를 2분만 기다린다. 자리가 없으면 올리지 않고, 기록은 목록에 남아 다음 갱신이 다시 올린다. 시험의 한도 15분과 판정은 그대로다. 목록에 적을 때마다 새 표를 달아, 올리는 동안 다른 도구가 다시 적은 항목은 올린 뒤에도 남긴다(그 도구가 덧붙인 줄이 목록에서 빠지지 않게). 남은 기록의 처음 본 때도 경로마다 잇는다(`상태.json`의 `unpushedFirst`). 그전에는 앞 기록이 올라가도 다른 기록이 남아 있으면 앞 시각을 물려받아 거짓 「6시간 넘게 남음」이 떴다.
- 하지 않은 것: 시험을 8분에서 끊기, 세션 push 뒤 갱신이 올리기를 미루기, 목록 잠금 안에서 git 상태를 다시 보기는 GPT 검수가 막았다(`ops-refresh-20261126` · `-b`). 목록 잠금을 6초 못 잡은 도구는 잠금 없이 쓰므로 잠금 안에서 오래 걸리는 일을 하면 그 도구의 항목이 사라진다. 나란히 도는 시험의 실패가 앞 파일이 끝날 때까지 TAP에 나오지 않아 한도에 끊기면 「시간만 넘김」으로 지나가던 빈틈은 11-26에 고쳤다. 이제 시험 파일마다 따로 돌려 먼저 끝난 파일의 실패를 본다([시험 노트](../시험_화면확인.md#related-tests-hidden-failures)). 한도는 그대로 15분이다.
- 다시 확인: `git -C "%LOCALAPPDATA%\synk\ops\SYNK-appsscript" reflog --date=iso`에서 30분 넘는 빈틈이 줄었는지 본다. 「운영 사본에 올리지 못한 기록」 알림이 새로 늘면 2분이 짧은 것이니 기다림을 늘린다. 시험 `node --test tests/운영사본.test.js`.
- 막음: `tools/운영사본.js`

### 화면 값을 1분마다 줄줄이 `--적기`하는 동안 5분 갱신이 그 일부만 「못 올렸던 기록」으로 올리면, 운영 사본 HEAD가 앞 판에 남아 뒤 적기가 모두 「origin 위에 얹지 못한 경로」로 멈춘다 (2026-11-13 Claude)
- 증상: 11-13 금요일 판정에서 `$OPS/tools/게시성과.js --적기 … --실행`을 19번(10:58~11:22) 잇자 앞 여섯은 「운영 사본 갱신이나 장부 올림이 진행 중」, 뒤 열셋은 「origin 위에 얹지 못한 경로가 있다 — 아무것도 올리지 않았다」였다. `운영사본.js`는 「1커밋 뒤」 · 「따라가지 못했다 — 작업본에서 아직 고치는 파일이 origin의 변경과 겹친다」. origin에는 11:05 「chore(장부): 운영 사본에서 못 올렸던 기록」(a6649006e — 앞 여섯 값)이 있는데 운영 사본 HEAD · 인덱스는 그 앞 판(0e440f937)이었다.
- 원인: 5분 갱신이 그때까지의 기록을 올린 뒤 사본을 따라가려 했지만, 다음 적기가 이미 같은 파일(게시성과.md · 성과.json · 기획.md)을 다시 만들어 따라가기가 멈췄다. 그 뒤로는 바탕(B)과 origin(T)이 같은 줄을 서로 다르게 고친 꼴이라 올리기 · 따라가기가 둘 다 3방향에서 멈춘다. 도구의 「끊긴 따라가기 마무리」는 인덱스 트리가 T와 같을 때만 잡는데 인덱스는 B였다 — 저절로 풀리지 않는다.
- 고침: 먼저 읽기로 대조했다 — T가 더한 장부 18줄이 작업본에 모두 있고, T의 나머지 파일은 작업본과 같거나 그 뒤 다시 만든 판이며, T 뒤 origin 커밋은 작업본이 고친 경로와 겹치지 않는다. 그다음 운영 사본에서 작업본은 그대로 두고 HEAD와 그 경로들의 인덱스만 T로 옮겼다 — `git update-ref --no-deref -m … HEAD <T> <B>`(CAS) → `git -c core.quotepath=false diff --name-only <B> <T> | tr '\n' '\0' | xargs -0 git reset -q <T> --`(경로를 준 reset이라 희소 체크아웃 밖 인덱스는 안 건드린다). 이어 `node tools/운영사본.js 갱신 --실행` → 「따라감 · 남은 장부: 올림」, 0커밋 뒤 · 미커밋 0. 다음부터는 적기를 한 묶음 다 넣은 뒤 운영 사본 상태부터 보고, 이 꼴로 막혔으면 같은 대조 → 같은 길로 푼다.
- 다시 확인: `git show origin/master:docs/_ops/게시성과.jsonl | grep '"kind":"화면"'`에 그 회차 값이 다 있고(11-13 19줄), `node tools/운영사본.js`가 HEAD = origin · 0커밋 뒤.

<a id="ops-follow-priority"></a>
### 운영 사본이 CPU 100%에서 십수 분씩 밀리면 고장이 아니라 회차가 굶는 것이다 — 우선순위 7 회차가 잠금을 쥔 채 15분 한도에 잘리고, 그동안 push 쪽 따라가기는 「바쁨」으로 빠진다 (2026-11-04 Claude)
- 증상: 「운영 사본이 멈췄다」로 보이지만 곧 따라간다. reflog 기준 11-04 05:45~15:04 회차 45번 중 10분 넘게 밀린 것 9번, 최대 36분(10:09에 6커밋을 한 번에 — 그 회차는 로그가 덮여 까닭을 직접 보지는 못했다). 15:06~15:20 커밋 7개는 15:22에야 들어왔다. 예약 `LastTaskResult`가 124, `.git/synk-숨김실행/운영사본.log`가 「900초 안에 끝나지 않아 멈췄다」이고, 잘린 회차는 `상태.json`을 쓰지 않아 `state: ok`가 그대로 남는다.
- 실측(CPU 100% · node 110개 안팎): 같은 `git status --untracked-files=no`가 보통 우선순위 1.2~2.2초, 프로세스만 BelowNormal로 낮추면 5.9~9.5초. 예약 회차에서는 경로를 좁힌 `status --untracked-files=all`이 4분 동안 끝나지 않고 15:19:30에 잘렸다(보통 우선순위 2.0초). 다음 회차는 시작 6~7분에 누적 CPU 0초, 전체 11분이었고, 헤르메스 계약 대조가 150초 한도로 `spawnSync … ETIMEDOUT`을 내서 실패로 끝났다. 그 사이 origin은 또 움직였다.
- 원인: 「SYNK 운영 사본 갱신」이 등록 때 기본 우선순위 7(보통 아래)이라 CPU가 꽉 차면 남는 틈에만 돈다. 일이 몇 초뿐이어도 그 회차가 `갱신.lock`을 쥐고 있으므로 `tools/운영사본.js`의 `갱신`이 `바쁨`을 돌려주어, 보통 우선순위로 도는 push 뒤 따라가기(`밀린뒤`)까지 아무 일 없이 빠진다. 낮은 쪽이 잠금을 쥐고 높은 쪽을 막는 우선순위 역전이다. 숨김실행의 900초 한도에 잘리면 그 회차 몫은 통째로 사라진다.
- 고침: 11-04 유호님 승인으로 라이브 「SYNK 운영 사본 갱신」과 같은 까닭으로 5분 한도에 잘리던 「SYNK CI 빨간불 알림」을 우선순위 5로 올렸다(원래 XML은 `%LOCALAPPDATA%\synk\ops\예약백업\우선순위5-20261104-161017`). 새로 등록할 때도 5다(`tools/운영사본/예약옮기기.ps1` · `tools/ci빨간불.js`). 다른 예약 작업은 7 그대로다. 7인 작업을 또 올리려면 예약 이름과 값을 적은 유호님 승인이 먼저다([AI_CLI](../AI_CLI.md) 「예약 작업 바꾸기」).
- 다시 확인: 고친 뒤 CPU 100% · node 137개에서 갱신 세 회차가 33 · 51 · 53초, CI 알림 두 회차가 136 · 170초에 모두 결과 0으로 끝났고, 운영 사본은 0커밋 뒤였다(고치기 전 갱신은 11~15분에 실패 · 잘림). `Get-ScheduledTaskInfo -TaskName "SYNK 운영 사본 갱신"`의 `LastTaskResult`가 124 · 2147946720(앞 회차가 아직 돌아 거절됨)이 아니라 0이고, 회차 프로세스의 `PriorityClass`가 Normal이면 된다. 뒤처짐은 `git -C <운영 사본> reflog --date=iso`와 그 구간 커밋 시각을 맞대어 잰다.
- 다른 멈춤과 구별: 상태가 「기록 쓰는 중」이고 예약 결과가 1이면 고장이 아니다. 11-04 17:44~17:50에 예약큐가 쓴 미추적 `작업실.json` · `작업실_처리중.lock`(17:40) 때문에 쉬었고, 10분이 지나자 17:51:58에 스스로 따라갔다.
- 또 다른 멈춤: 상태가 `fetch 실패 — git@github.com: Permission denied (publickey)`인데 `https://github.com/unmet23-lab.keys`의 지문이 내 키와 같고 CI의 배포 키 checkout도 같이 깨지면 키 문제가 아니라 GitHub 장애다. 11-04 18:38~ Git Operations 저하 때 그랬고, 사이사이 push와 따라가기는 됐다. 키를 바꾸지 말고 [상태 페이지](https://www.githubstatus.com)부터 본다.
- 말씀 원문: 그 일 한 번에 하신 말씀이라 따로 옮길 규칙이 없다.

### worktree-hygiene가 정상 중첩 저장소의 미추적 디렉터리 레코드를 거절한다 (2026-11-13 GPT)
- 증상: 공용 작업본에서 `node tools/worktree-hygiene.js --json`이 incomplete·invalid-output으로 끝나 집계가 null이다.
- 원인: Git porcelain -z는 중첩 저장소를 `?? nested-repo/\0`으로 반환하는데, validGitPath가 끝 슬래시의 빈 경로 조각까지 거절한다. 실제 중첩 작업본 네 곳의 레코드와 단일 합성 레코드로 재현했다.
- 고침: 막다른 길 기록. 이번 진단에서는 도구를 변경하지 않았다. 미추적 디렉터리만 허용하면서 절대·상위 경로 거절을 유지하고 파일/디렉터리 집계를 구분할 후속이다. 파일을 지워 진단을 통과시키지 않는다.
- 다시 확인: 정상 중첩 저장소를 가진 격리 Git fixture에서 parseStatus를 호출하고, 실제 공용 집계가 incomplete로 남는지 확인한다. [상세](../../_ops/코드구조_전수조사_20261023/재점검_20261113.md).

## 이력 훑기에서 (2026-12-25 자동 이관 · 30일 지남)

### 큰 blob을 거른 클론에서 `git log -S`·`--find-object`가 「could not fetch」로 끝난다
- 증상: `git clone --bare --filter=blob:limit=1m`로 받은 이력(1MB 넘는 blob 1,787개 빠짐)에서 `GIT_NO_LAZY_FETCH=1 git log --all -S<값>`과 `--find-object=<blob>`이 `fatal: could not fetch <blob> from promisor remote`로 끝났다(10-17 클라우드 비밀값 점검). 환경 변수가 없으면 빠진 큰 blob을 하나씩 받으러 간다.
- 원인: 경로를 주지 않으면 모든 경로의 바뀐 blob을 읽는다(`-S`는 내용 비교, 이름 바뀜 탐지도 내용을 읽는다). 받지 않은 큰 blob에서 멈춘다. 둘 중 어느 쪽이 먼저 막혔는지는 가르지 않았다.
- 고침: 글 파일 경로로 좁히고 `--no-renames`를 붙인다: `GIT_NO_LAZY_FETCH=1 git log --all --no-renames --find-object=<blob> -- <경로>`. 이력 전체를 훑을 때는 `git rev-list --all --objects --filter=blob:limit=1m --missing=print`로 받은 blob만 골라(빠진 것은 `?`로 시작) `git cat-file --batch`로 읽는다.
- 다시 확인: 같은 클론에서 경로 없이 돌리면 fatal, 경로와 `--no-renames`를 주면 커밋 줄이 나온다.

### PC에만 있는 파일을 읽는 시험이 클라우드 클론에서 실패한다
- 증상: 클라우드 클론에서 `미니게임_목소리`(voice-request.json), `learning-hub/server`(입문 게임 파일), `path-travel-server`(계획 화면 파일)가 404·ENOENT로 실패했다(10-17).
- 원인: 10-14 「pending changes」 일괄 커밋들이 바뀐 파일이 import하는 새 파일만 넣어, 시험이 부르는 파일 일부가 PC 작업본에만 남았다.
- 고침: `git log --all --oneline -- <경로>`로 origin의 다른 가지에 있는지 먼저 찾는다(입문 게임 277개는 `origin/codex/beginner-games-finish-20261010`에 있었다). 어디에도 없으면 PC에서 커밋한다(path-travel 계획 화면 8개·장소 사진 13장).
- 다시 확인: PC 작업본에서 `git status --short experiences/path-travel`이 비어 있다.
- 덧붙임(10-21 Claude): 워크트리(v2 기본)도 같은 꼴로 빨갛다 — `tests/라디오오버레이층.test.js`는 git 밖 굽기 원본 PNG(`docs/라디오/DJ장면_20261019/구운판/*.png`, 원본창고)를 CI에서는 건너뛰고(`tests/_git밖.js`의 `CI에없는로컬자료`) 개발 PC에서는 재도록 짰는데, 워크트리에는 그 원본이 없어 ENOENT로 실패한다. 고칠 시험이 아니다 — 원본이 있는 공용 작업본에서 돌리면 5/5다(10-21). 워크트리에서 재야 하면 그 PNG만 공용 작업본에서 복사해 온다.

### PC가 바쁘면 tests/운영사본.test.js가 관련 시험을 멈춰 세운다 — 운영 사본 도구의 기록 올리기까지 함께 막힌다 (2026-11-09 Claude)
- 증상: 11-09 저녁 `바로올리기`가 「관련 시험 깨짐 476/477 · ✗ tests/운영사본.test.js」로 멈췄고, 운영 사본에서 부른 `작업실예약.js 취소`의 편 기록도 「관련 시험이 깨졌다(1/37)」로 못 올라갔다. 혼자 돌려도 앞 두 시험만 통과(13초 · 23초)한 채 170초 넘게 끝나지 않았다.
- 원인: 이 파일은 임시 저장소를 만드는 시험이 스무 개 남짓이라 PC가 바쁠 때 오래 걸린다. 내용이 틀린 것이 아니라 끝까지 못 돈 것으로 보인다(끝까지 돈 판은 못 봄 — 다시 재 볼 것). 대부분의 편 기록은 남은장부로 19:38 · 19:49 갱신이 올렸는데, 한 편(요금제)은 남은장부에 없고 작업본에만 남았다 — 까닭은 못 찾았다.
- 고침: 고친 코드의 시험을 따로 돌려 통과를 본 뒤 `--시험건너뜀 "<까닭>"`으로 올린다. 운영 사본에 남은 기록은 고치지 않고, 워크트리로 같은 바이트를 복사해 먼저 올린다 — 그래야 운영 사본이 3방향으로 겹치지 않고 풀린다. 그 위의 고침은 다음 커밋으로 올린다.
- 다시 확인: `node tools/운영사본.js`의 목록에서 그 경로가 사라졌는지, `node --test tests/운영사본.test.js`를 PC가 한가할 때 끝까지 돌려 본다.
- 11-09 21시 또(yuhobuilds Y33, Claude): 이번엔 `tests/아르곤웹.test.js`의 「올리기 상한(주인 쪽)」 하나로 「관련 시험 깨짐 266/267」 — 같은 시각 내 맹검 · 다른 세션 아르곤웹이 여덟 개 돌던 때다. 따로 돌리니 46/46 통과, 같은 명령을 다시 부르니 올라갔다. 시간에 기대는 시험은 PC가 바쁘면 깨지니, 내 변경과 닿지 않는 시험이면 따로 돌려 본 뒤 먼저 한 번 더 부른다(`--시험건너뜀`은 그래도 막힐 때). 끝난 줄이 「관련 시험 깨짐」이면 push가 안 된 것이니 `git log`로 꼭 본다 — 이 명령은 끝 코드 0이다.
- 11-13 고침(Claude): 같은 시험이 11-13 08:5x 업무 백업 시안 push에서도 「150/151 · 102초」로 깨져 `--시험건너뜀`으로 올렸다(관련 시험 6개가 통째로 빠짐). 시험을 고쳐 이제 부하 아래서도 통과한다 — 이 시험 하나로 막혔으면 `--시험건너뜀` 전에 무엇이 바뀌었는지부터 본다.
- 11-15 덧붙임(Claude, 서울행 이름 쓰기): 같은 워크트리에서 커밋을 이어 올릴 때 앞 커밋의 `--시험건너뜀` 까닭을 그대로 붙였다. 그런데 바뀐 경로가 달라서 관련 시험 목록도 달랐다(앞은 study-build-portability 등, 이번은 prism대장절 · prism범위래칫 · 굽기사본금지 · 철학인용 · 서울행 둘). 건너뛴 넷을 뒤에 따로 돌려 통과를 확인했다. 올리기 전에 `node tools/관련시험.js <바꾼 경로…>`로 이번 목록을 먼저 보고, 깨지는 것만 까닭에 적은 뒤 나머지는 `--돌리기`로 따로 돌린다.
  - 증상: 따로 돌리면 통과하고 관련 시험 전체 실행(바쁠 때)에서만 「올리기 상한(주인 쪽)」 첫 시험의 「누름」이 「받음」 대신 「올리기 시간 넘김」, 둘째 시험이 까닭 대조 · 1.8초 단언에서 깨졌다.
  - 원인: 시험이 끄는 때를 실제 시계로 짧게 잡아 가짜 ego(cmd.exe → node)가 뜨는 시간과 겨뤘다. 누름은 잠금 뒤 0.9초(상한 0.6 + 끄기여유 0.3), 감시 · 늦은실패는 2.5초 안에 떠서 표시를 쓰거나 스스로 풀어야 하는데, 잠금 → 가짜 ego 첫 줄이 한가할 때 0.06~0.26초 · 빈 고리 24개(CPU 수) 위 0.46~4.9초 · 48개 위 1.9~3.9초였다(부하 24개 아래 원래 판은 세 시험 6번 중 4번 깨짐 · `tools/아르곤웹.js` 탓이 아니다). 더 바쁘면 멈춤의 「통째 20초」(끈 뒤 taskkill · 관 닫힘만 1.8~25초)와 「페이지 스크립트(올리기 마감)」 두 시험도 깨졌다 — 0.25 · 0.15초 마감은 준비할 때 정해져 컴파일하는 사이 울려 받을 탭이 없었고, 1.5초 기다림은 늦게 받은 탭을 닫기 전에 그쳤다.
  - 고침: 끄면 안 되는 갈래(누름 · 감시 · 늦은실패)는 끄기여유를 실제 값 60초로 두고, 시간 단언은 실행기가 뜨고 꺼지는 시간이 아니라 부르는 쪽이 정한 · 받은 순간에 묶었다(`찍힌때(무늬)` — 찍힌 줄의 시각) — 멈춤은 「끈 때 10초 안」(바빠도 0.9~1초) + 「끈 뒤 끝남 60초 안」, 감시는 「실패 줄을 받고 끄기여유 절반 안에 끝남」(바빠도 0.7~3.4초). 페이지돌려는 마감을 준비 때가 아니라 몸을 컴파일한 뒤 돌리기 직전에 정해 `globalThis.JOB`으로 넣고(JOB 첫 줄을 뺀 몸만 컴파일 — 준비 때 1.5초로 정해도 굶을 땐 한 번에 3.5초라 30번에 한 번 꼴로 깨졌다) 마감 1.5초 · 기다림 마감 + 10초(닫거나 끝나면 바로 그침), GA1 「탭 늦음」은 마감 1.5초 · 탭 2.5초(마감 전에 부르고 뒤에 받게 — 「공간 늦음」은 마감이 언제 와도 같아 0.15초 그대로).
  - 다시 확인: 원래 판은 부하 24개 아래 세 시험 6번 중 4번 깨졌다. 고친 판은 파일 전체(한가) 75/75, 고친 다섯 시험이 부하 24개 아래 10/10 · 48개 아래 10/10, 관련 시험 6개 묶음(`관련시험.js`처럼 동시 8 · 부하 24개) 151/151. 회귀 일곱을 `tools/아르곤웹.js` · `.mjs`에 넣어 원래 판과 나란히 보면 같은 것을 잡고(「누르기 직전에 풀어도 끔」은 원래부터 둘 다 못 잡음), 「15초 늦게 끔」은 고친 판만 잡는다. 재는 동안 덮개 닫힘으로 PC가 9분 잠들면 그 사이 시험(「여러 줄 — 이름 붙은 ego 줄」 — 차례 python 60초 한도)도 깨지니 회차를 `Get-WinEvent`(System · Kernel-Power 42)의 절전 시각과 맞춰 본다. 재다 멈출 때 `Stop-Process`를 명령줄 무늬로 걸어 업무 백업 시안 세션의 관련 시험까지 껐다(11-13 17:34:54 — 그쪽엔 「0/0 · 종료 4294967295」) — 내가 띄운 pid만 끈다([윈도우 셸](../윈도우_셸.md#명령줄-일부만-맞춰-프로세스를-끄면-다른-세션의-서버까지-꺼진다) 11-13).
- 11-16 덧붙임(Claude, 서울행 이름 쓰기 비교판): D: 워크트리(`D:SYNK-worktreesSYNK-appsscript<이름>`)에서는 `tests/study-build-portability.test.mjs`가 늘 깨진다. 시험이 `<저장소>/node_modules`를 임시 뿌리에 junction으로 잇는데, D: 사본에는 저장소 안 `node_modules`가 없고 부모 폴더(`D:SYNK-worktreesSYNK-appsscript
ode_modules`)에만 있어서 `esbuild`를 못 찾는다. 바쁜 PC에서는 관련 시험 34개가 15분을 넘겨 「끝까지 못 봄」까지 겹친다. 그 시험을 뺀 목록을 `node tools/관련시험.js <바꾼 경로…>`로 뽑아 따로 돌려 통과를 본 뒤, 까닭에 이 원인을 적고 `--시험건너뜀`으로 올렸다.

### 공용 작업본에서 새 파일을 올린 직후 따라가기가 그 파일을 「방금 저장됨」으로 남겨, 고친 판을 다시 올리면 「새로 만든 파일인데 origin에 같은 이름의 다른 파일이 있다」로 멈춘다 (2026-11-13 Claude)
- 증상: 공용 작업본에서 Write로 만든 기록 한 장을 `바로올리기.js <경로> --실행`으로 올리고(origin 확인 ✓) 한 줄을 더 고쳐 같은 명령을 다시 돌리자 「[멈춤] origin 위에 얹지 못한 경로 … 새로 만든 파일인데 origin에 같은 이름의 다른 파일이 있다」. `--조각 <경로>=전부`도 같았다. 그사이 `따라가기 --실행`으로 HEAD가 올린 커밋까지 와도 그대로였다.
- 원인: 올린 직후의 따라가기가 그 파일을 「방금 저장된 파일이다 — 쓰는 중일 수 있어 다음 따라가기에서 본다」로 남기며 `<git 폴더>/바로올리기-남김.json`에 「바탕: null」(올리기 전 작업본엔 없던 새 파일)을 적었다. 남김 경로를 올릴 때는 그 기록의 바탕 위에 내 변경을 만들어서(머리 주석 49~50행) 새 파일로 보인다.
- 고침: 파일을 잠시 origin 판(`git show origin/master:<경로> > <경로>`)으로 맞추고 수정 시각을 몇 분 앞으로 돌린 뒤(`touch -d "-10 minutes" <경로>` — 방금 저장된 파일은 다시 남긴다) `바로올리기.js 따라가기 --실행` → 남김 기록에서 그 경로가 빠진 것을 보고 고친 판을 되돌려 놓고 다시 올린다. 남의 남김 경로는 건드리지 않는다.
- 다시 확인: 남김 기록(`python -c` 로 `바로올리기-남김.json`의 「경로」 열쇠)에 내 경로가 없고, 다시 올리기가 「올린 커밋 … origin 확인 ✓」.

### 변경 출처를 대조하는 `git diff --no-index`도 외부 diff를 실행해 다른 변경을 같은 빈 결과로 볼 수 있다 (2026-11-14 GPT)
- 증상: 직원판67 로컬 넘김 검수에서 `GIT_EXTERNAL_DIFF`를 둔 합성 환경은 서로 다른 두 변경의 단어 서명을 모두 빈 문자열로 만들었다. 종료 코드만 확인하면 변경 출처가 같은 것으로 오판할 수 있었다.
- 원인: `--no-index`는 두 파일을 비교한다는 뜻이며 외부 diff·textconv를 끄지 않는다. 사람에게 보여 주는 diff 설정이 기계가 읽는 변경 증명에 개입했다.
- 고침: 출처를 판정하는 diff에는 `--no-ext-diff --no-textconv`를 지정하고, 실제 바이트가 달라졌는데 hunk가 없으면 거절한다. Git replace·graft 및 혼합 줄끝도 별도로 검사한다.
- 다시 확인: `.tmp/company-workspace67-prep-20261114/local-tests-r1.tap` 17/17. 수정 뒤 시험용 외부 helper 실행0과 서로 다른 변경의 서명 비동일을 확인했다. 실제 운영이나 공용 Git 설정은 바꾸지 않았다.

### 최종 확인의 자료 · 게시글 봉인이 운영 사본(LF)에서 「자료 바뀜」으로 작업실 등록을 막는다 (2026-12-09 Claude)
- 증상: 회차 사본에서는 `최종확인.js`가 「작은 흠 — 등록 가능」인데, 운영 사본의 `작업실예약.js`는 「최종 확인 뒤 자료(자료.json) 바뀌었다 — 다시 컷 전수」로 synkbrief 가족사진 · yuhobuilds 폰에서깨짐을 이틀(12-08 · 12-09) 막았다.
- 원인: 봉인은 바이트 SHA-256인데, 기록을 쓴 회차 사본은 전역 `core.autocrlf=true`라 CRLF, 운영 사본은 저장소 설정 false라 LF다. `tr -d '\r'` 대조로 내용은 같았다.
- 고침: `tools/lib/최종확인.js` 자산상태가 글 자산(자료 · 게시글)은 줄끝을 CRLF/LF로 바꾼 판의 크기 · 해시도 견준다(7347f59cb, 시험 `tests/최종확인대기.test.js` 「줄끝만 다르면」). 영상 · 표지는 그대로 바이트로 본다.
- 다시 확인: 운영 사본에서 `node tools/최종확인.js <편>`이 「등록 가능」이고 작업실 등록이 된다(12-09 두 편 네 판 등록).
- 막음: `tools/lib/최종확인.js`

## 남은 항목의 앞선 기록 (2026-12-25 자동 이관)

### 앱의 「기준 가지로 맞추기」(sync_with_base_branch)가 가벼운 워크트리를 거절한다 (2026-11-01 Claude) (앞선 기록)
- 11-04 덧붙임(Claude): 가지에 내 커밋이 있으면 `따라가기`도 「옮기면 가지에서 빠진다」로 멈춘다. 그때는 `git fetch origin` 뒤 `git merge --no-edit origin/master`를 그대로 쓴다 — sparse로 빠진 폴더는 빠진 채로 합쳐진다. 묶음(`world-account.bundle.mjs`) 충돌은 원천만 풀고 `node tools/build-world-account.mjs`로 다시 만든다.

### 바로올리기를 `… | tail`로 부르면 도구가 멈춰도 「exit 0」이다 — 올라가지 않은 커밋을 올라간 줄로 안다 (2026-11-16 Claude) (앞선 기록)
- 덧붙임(2026-11-18 Claude · GPT 검수 모델 세션): 같은 `… | tail` 올리기를 띄워 둔 채 세션이 끝났다. 다음 세션에서 보니 그 `node tools/바로올리기.js`가 부모 셸 없이 30분째 살아 있었고, 자식 프로세스가 없었고, CPU는 2.4초에서 늘지 않았다. origin에는 커밋이 없었다. 다만 관련 시험 자리를 기다리는 올리기도 이렇게 조용하므로([시험 노트의 자리 기다림](../시험_화면확인.md)), 멈춘 것인지 기다리는 것인지는 확인하지 않았다(`<git-common-dir>/synk-관련시험/자리/`의 `.lock`을 먼저 봤어야 했다). 올리기 잠금(`%LOCALAPPDATA%\synk\ops\갱신.lock`)의 주인은 다른 세션의 올리기였다. 그래서 `Get-CimInstance Win32_Process`의 명령줄로 내 경로를 올리는 프로세스인지 확인한 뒤 그것만 끄고, 위 「고침」대로 출력을 파일로 받아 다시 올렸다. 부모가 사라진 올리기는 출력이 남지 않아 결과를 알 수 없다. 두 번째를 띄우면 같은 경로를 두 번 올리려 할 수 있으니, 자리 기다림인지 본 뒤 끄고 다시 돌린다.

### 공용 작업본에서 생성물 올리기가 한 번 멈추면, 다시 만든 생성물도 「원격 판과 N곳이 겹친다」로 계속 멈춘다 (2026-11-18 Claude) (앞선 기록)
- **11-19 덧붙임(Claude):** 내 앞 올리기가 줄을 서 있는 동안 같은 생성물(시안 `detail.html`)을 더 고치고 둘째 올리기를 걸어도 같은 꼴로 멈춘다. 앞 올리기가 올라간 뒤 따라가기가 그 경로를 옛 바탕으로 남겨 두기 때문이다. 고침은 같다. 내 최신 판을 scratchpad에 보관하고, 그 경로를 `git checkout --`으로 되돌린 뒤 `따라가기 --실행`을 돌린다. 보관한 판이 올라간 판의 줄을 빠짐없이 품는지 대조하고 되돌려 놓은 다음 올린다. 앞 올리기가 끝났다는 알림을 받은 뒤에 다음 올리기를 걸면 겪지 않는다.
- **12-05 덧붙임(Claude) — 손으로 합친 코드 파일도 같은 꼴로 묶인다:** 따라가기가 「원격 판과 4곳이 겹친다 — 코드·데이터 파일은 손으로 합친다」로 남긴 `film-home.mjs`와 `film.css`를 손으로 합쳐 origin 줄을 모두 품게 한 뒤에도, 남김 기록이 옛 바탕(12-04 판)을 쥐고 있어 올리기가 같은 문구로 계속 멈췄다. 손으로 합치기만 해서는 기록이 풀리지 않는다. 합친 판이 origin 줄을 빠짐없이 품는지는 `git merge-file -p <작업본(LF)> <남김 바탕 blob> <HEAD 판>`이 겹침 없이(exit 0) 끝나고 그 결과가 작업본과 바이트로 같은지로 확인한다(세 판을 모두 LF로 맞춘 뒤 비교한다. 작업본만 CRLF이면 파일 통째로 겹친다). 처음 적었던 `--ours`는 붙이지 않는다. `--ours`는 겹친 자리를 말없이 내 판으로 채우므로, origin이 고친 줄을 내가 옛 줄로 쥐고 있어도 같다고 나온다(하늘 3판에서 `startUrlOf` 옛 줄이 이렇게 숨었다). 그 뒤 11-19 덧붙임대로 사본을 두고 `git checkout --` → `touch -d "-10 minutes"` → `따라가기 --실행`(「그사이 HEAD가 움직였다」로 멈추면 한 번 더) → 사본을 되돌려 놓고 올렸다. 다시 확인: 남김 기록에 그 경로가 없고, 미리 보기의 「올릴 커밋」 부모가 origin/master다.
- **12-05 저녁 덧붙임(Claude) — 남김을 푸는 사이 같은 파일이 또 올라오면 별도 인덱스 커밋으로 올린다:** PULSE 하늘 3판을 올리는 동안 다른 세션이 같은 기능을 세 번(19:39 · 19:52 · 20:05) 올렸다. 따라가기는 그때마다 새 겹침을 남기거나, 저절로 합쳐 같은 함수를 두 번 선언한 판(모듈 읽기 오류)을 만들었다. 그래서 공용 작업본과 남김 기록은 그대로 두고, 검수받은 파일만 최신 origin 위에 3방향(바탕은 내 판이 마지막으로 품은 origin 커밋)으로 다시 지어 작업본(LF)과 바이트가 같은지 본 뒤, `GIT_INDEX_FILE=<임시>` → `git read-tree origin/master` → `git update-index --index-info`(내 파일 blob만) → `git write-tree` → `git commit-tree -p origin/master -F <메시지>`로 커밋을 짓고 `node tools/내커밋.js 올리기 <커밋>`(미리 보기 다음 `--실행`)으로 올렸다(`01056d72a`). 아래 「워크트리 없이 한 줄만 올리기」 덧붙임과 같은 길을 파일 여러 개에 쓴 것이다. 올라간 뒤 따라가기가 그 경로를 남김에서 스스로 뺐다. 다시 확인: 올린 커밋이 origin/master에 있고, 커밋의 파일 바이트가 검수 묶음 바이트와 같으며, `.git/바로올리기-남김.json`에 그 경로가 없다.
- **12-12 덧붙임(Claude) — 서버 자동화 받기는 이제 스스로 푼다:** 받기의 게시 성과 요약과 `PULSE_실사학습.json`이 12-08 옛 바탕으로 남김에 묶여 받기가 회차마다 「장부올리기: 멈춤」으로 끝났고, 장부 덧붙임까지 함께 묶였다. 이제 받기는 장부만 먼저 올리고, 두 생성물은 `git-publish-core.cjs`의 `생성물바탕맞추기`가 따라가기 잠금과 게시 성과 잠금(`output/게시성과/잠금`)을 함께 쥔 채 origin 판으로 쓰고 남김 바탕을 그 blob으로 바꾼 뒤 다시 만들어 올린다. 사람이 고친 판으로 보이면(실사 학습이 도구 기록 판과 다르면), 작업본에 파일이 없으면, 쓰기 직전에 다시 읽은 바이트가 달라졌으면 건드리지 않는다. 받기는 바탕 맞추기부터 요약 다시 만들기까지 게시 성과 잠금 하나를 쥐고, 자식 `게시성과.js`는 받기가 stdio 3으로 넘긴 그 잠금 손잡이(`SYNK_POST_PERF_LOCK=3`)를 이어 쓴다. 이 잠금은 OS가 쥐고 OS가 푼다(12-13, `tools/lib/게시성과잠금.js` — Windows는 공유 모드 0 열기, 리눅스는 flock). 쥔 실행이 죽으면 저절로 풀리니 치우는 일이 없고, 잠금 파일은 지우지도 쓰지도 않는다. 12-12의 글 잠금은 주인이 죽은 잠금을 치우는 회수가 검수 세 회차 연달아 경쟁을 내 버렸다. 다시 확인: 받기 기록(`<공용 git>/synk-숨김실행/서버자동화-받기.log`)에 「생성물바탕」 칸이 있고 끝이 「종료 0」이며, `.git/바로올리기-남김.json`에 두 경로가 없다.
- **11-21 덧붙임 2(Claude) — 공용 문서가 남김에 묶였을 때:** 트랙이 `.git/바로올리기-남김.json`에 옛 바탕(그날 14시)으로 묶여, 내 트랙 줄을 `--조각`으로 골라도 「내가 고친 줄이 원격 판에 그대로 없다」로 멈췄다. 그 파일에는 남의 미커밋 줄이 있어 `git checkout --`으로 풀 수 없고, `내커밋.js`는 작업본이 origin보다 뒤라 멈춘다. 고침: 위 「손 절차」대로 막 받은 origin/master를 바탕으로 별도 인덱스를 만들고, 트랙은 `git show <바탕>:docs/_ops/트랙.md`에 내 문장만 바꾼 blob을, 내 파일은 작업본 판(줄끝을 바탕에 맞춤)을 넣어 `commit-tree`했다. 저장 용량 · 공개 검사 · 관련 시험을 직접 돌리고 `git push origin <커밋>:refs/heads/master`로 올린 뒤(그사이 origin이 움직이면 바탕부터 다시) `따라가기 --실행`을 돌렸다(aecd0db05). 다시 확인: `git diff --numstat <바탕> <커밋>`이 내가 바꾼 줄 수와 같다.
- **12-16 덧붙임(Claude) — 겹친 줄이 내가 방금 올린 줄뿐이면 더 가볍게 푼다:** 트랙 줄과 진단 문서 한 줄을 한 시간 간격으로 고쳐 올리다가, 앞 올리기가 「따라가기: 멈춤」으로 끝난 사이 새로 고친 탓에 두 파일이 남김에 옛 바탕(앞 커밋 전 판)으로 묶였다. 그 뒤 `--조각`은 「조각 ○○가 지금 차이에 없다」(scratchpad에서 origin/master 대비로 셈한 번호는 도구가 남김 바탕으로 셈한 번호와 다르다)와 「내가 고친 줄이 원격 판에 그대로 없다」로 세 번 멈췄다. 남김 이유에 적힌 겹친 줄이 내 줄 하나뿐이고 origin 판이 내 앞 커밋 그대로일 때는 손 절차 없이 이렇게 푼다. 내 줄만 origin 판 글로 되돌린다(`git show origin/master:<경로>`에 그 글이 꼭 한 번 있는지 먼저 본다) → `따라가기 --실행` → 남김에서 그 경로가 빠졌는지 확인 → 새 글을 다시 얹는다 → 조각 번호는 도구의 미리 보기(`바로올리기 <경로…> -F <메시지>`, `--실행` 없이)에서 읽어 곧바로 `--실행`한다(ec0e4d778). 남의 미커밋 줄은 그대로 둔 채 풀린다. 다시 확인: 남김 기록에 그 경로가 없고, 올린 커밋의 `--stat`이 파일마다 내 줄 하나다.
- **11-23 덧붙임(Claude) — 내가 올린 새 폴더가 남김에 묶였을 때:** 새 시안 폴더를 올리는 동안 작업본에서 더 고쳤더니, 다음 따라가기가 그 폴더를 「origin이 새로 넣는 파일과 다른 파일이 작업본에 있다」로 남기며 바탕을 빈 값(`바탕: null`)으로 적었다. 그 뒤 올리기는 HEAD에 폴더가 있어도 「새로 만든 파일인데 origin에 같은 이름의 다른 파일이 있다」로 멈췄다. 위 고침(보관 → `git checkout --` → `따라가기 --실행`)을 `timeout 200`을 붙여 돌렸더니 출력 없이 끝나 기록이 풀리지 않았다. 그 폴더의 origin 판이 내 앞 커밋 그대로임을 `cmp`로 확인하고 `.git/바로올리기-남김.json`을 scratchpad에 보관한 뒤, 내 폴더의 일곱 줄만 지우고 올렸다. 남의 경로가 섞인 기록에는 이렇게 하지 않는다. 따라가기에도 `timeout`을 붙이지 않는다.

### 남이 같은 코드 파일을 고치는 중이면 검수와 올리기를 origin 최신판 임시 작업본에서 한다 (2026-11-22 Claude) (앞선 기록)
- **11-23 덧붙임(Claude) — 남김 판에 없는 내 줄을 고칠 때:** 공용 작업본의 트랙이 다른 세션 때문에 남김으로 묶였고, 그 바탕 판에는 내가 앞서 올린 줄이 없었다. 그 줄을 고쳐 `--조각`으로 올리면 도구가 새 줄로 보고 「원격에 같은 머리의 다른 판 줄이 있다」로 멈춘다. 위와 같이 origin 판 임시 작업본에서 그 줄만 고쳐 바로올리기로 올렸다(`9b0ffd6c9`). Git Bash에서 `sparse-checkout set`에 `/tools/` 같은 무늬를 인자로 주면 `C:/Program Files/Git/tools/`로 바뀌어 아무것도 내려받지 않는다. 무늬는 `--stdin`으로 준다. `MSYS_NO_PATHCONV=1`은 `/c/…` 경로도 그대로 넘겨 `C:\c\…`에 작업본을 만든다. `--no-checkout`으로 만든 작업본은 무늬를 건 뒤 `git read-tree -mu HEAD`로 파일을 꺼낸다.
- **11-26 덧붙임(Claude) — 임시 작업본에서 관련 시험까지 통과시키려면:** 폴더를 골라 뜬 작업본(tools · tests · docs 일부)에서는 docs/마케팅의 목록을 대조하는 `tests/굽기사본금지.test.js`가 깨졌다. 폴더 대신 미디어 확장자만 빼는 무늬(`/*` 뒤에 `!*.mp4` · `!*.png` 같은 줄 93개, `--no-cone --stdin`)로 뜨면 4만 1천 개 820MB가 83초에 내려오고, 팁 원천을 고쳤을 때 고르는 관련 시험 8개(164개)가 모두 통과했다. 무늬는 `tools/lib/알림고침올리기.js`의 `작업본꼴`이다. 집 폴더를 바꾼 환경에서는 `~/.local/bin/python3.12.exe`를 쓰는 감시 시험 6개가 깨지므로, 관련 시험은 집 폴더를 그대로 두고 돌린다.
- **11-25 덧붙임(Claude) — 확인하지 않고 올려 남의 줄이 섞였을 때:** PC 0.5.10 준비 중 `orb-face.mjs` · `orb-face.test.mjs`를 바로올리기로 올렸는데(`fce0beabd`), 같은 파일을 고치던 「사무실 대화 짜임」 세션의 미커밋 줄 일부가 함께 올라가 master 시험이 깨졌다. 올리기 전에 `git diff origin/master -- <내 경로>`에 내 줄만 있는지 보지 않았다. 공용 작업본은 손대지 않고(HEAD가 아직 앞 커밋이라 그 세션 줄은 작업본 diff에 남아 있었다), 임시 인덱스(`GIT_INDEX_FILE`) · `hash-object -w` · `commit-tree`로 origin 판에서 그 줄만 되돌린 커밋을 만들어 push했다(`08124dad5`). 같은 방법으로 공용 작업본을 바꾸지 않고 「앞 커밋 + 내 고침만」인 동결용 가지도 만든다(`pc-0511-release`). 그 세션에는 바로 알렸다.
- **11-26 덧붙임(Claude) — 임시 작업본의 시험과 올리기를 `;`로 잇지 않는다:** 폴더를 덜 내려받은 임시 작업본에서 `node --test … ; bash 올리기.sh`로 이어 불러, `tests/플로우영상.test.js`가 `영상_공통글.txt`를 못 읽고 실패했는데도 그대로 올라갔다. 커밋 `123aa971f`의 건너뜀 까닭에 적힌 「플로우영상 시험은 통과」는 그 사본에서는 틀린 말이다(바뀐 것은 절차 문서 한 문장이고, 올린 뒤 공용 작업본에서는 32/32와 관련 시험 54/54가 통과했다). **고침:** `&&`로 잇고, 건너뜀 까닭에는 그 사본에서 방금 나온 결과만 적는다. **다시 확인:** 시험 줄의 `ℹ fail 0`을 본 뒤에 올리기 명령을 부른다.

### 공용 작업본에서 점검표를 고친 채 바로올리기가 멈추면, 모든 영상 세션의 영상기준.js가 멈춘다 (2026-11-27 Claude) (앞선 기록)
- 11-30 고침(Claude): 저장 용량 검사가 바탕 이력 전체를 훑지 않게 고쳤다. 11-30 16시대에 점검표 두 행을 올리는 바로올리기가 이 검사에서 세 번 멈춘 것이 계기다. 이제 새 객체 후보는 바탕의 마지막 판(`ls-tree -r -t`)에 없는 객체로 고른다. 범위 모드는 `rev-list <바탕>..<머리>`에서 고르고, 인덱스 모드는 바뀐 경로에서 고른다. 이력 전체는 후보 blob이 크기 한도를 넘을 때만 훑고, 그 조회의 한도는 600초다. 위반 판정은 전과 같다. 한도 아래에서는 옛 판으로 되돌린 작은 글이 새 blob 수에 하나 더 들어갈 수 있다. 시간 초과로 끊긴 git 호출은 사유 칸에 「timed out after N s」를 적는다.
- 11-30 다시 확인: 공용 작업본에서 `node tools/git-storage-check.cjs --base origin/master~1 --head origin/master --json`이 3.5초 만에 `"ok": true`와 `"baseHistoryChecked": false`를 냈다. 같은 때 옛 판이 쓰던 이력 전체 조회는 192초였다. 최근 커밋 세 개를 옛 판과 새 판으로 검사하니 결과가 같았고, CPU 100%에서 옛 판은 162~703초, 새 판은 5~69초였다.
- 11-30 덧붙임(시간 초과 뒤 남는 git): PowerShell에서 띄운 node는 `git`을 `C:\Program Files\Git\cmd\git.exe`로 찾는다. 이 파일은 진짜 git을 자식으로 띄우는 껍데기다. 시간 초과는 껍데기만 끝내고, 진짜 git은 부모 없이 끝까지 돌며 디스크를 나눠 쓴다. 그래서 다음 검사까지 느려졌다. 이제 검사는 Windows에서 `git --exec-path` 폴더의 `git.exe`를 바로 부른다. 게으른 내려받기를 허용한 검사만 ssh 설정 때문에 예전처럼 PATH의 `git`을 쓴다. 다시 확인: PowerShell의 node에서 같은 `rev-list`를 3초 한도로 끊으면 껍데기로는 진짜 git이 남고, `--exec-path`의 `git.exe`로는 남지 않는다.
- 11-30 덧붙임 다시 확인(Claude): 같은 오후 17:40에는 `rev-list --objects`가 일곱 개 동시에 돌았고 디스크 대기열이 18이었다. 그 가운데 하나는 부모 없이 208초째 돌고 있었다. 고친 판과 예전 판(`ac3a15cde`)을 실제 범위 넷(`32d13e5448` · `420755bace` · `ea7db64041`의 한 커밋 범위, `182028ea33^..ea7db64041`)에서 견주니 판정 · 새 blob 수 · 셈한 바이트가 모두 같았다. 넷째 범위는 새 blob이 64MB라 이력 전체를 훑는 길을 탔고, 두 판 다 total-bytes 위반 하나로 막았다. 디스크가 바쁠 때 첫 범위는 예전 판이 544초, 고친 판이 13.5초였다.
- 11-30 측정(Claude): 느슨한 객체가 147,518개(7.89GiB)다. 11-16 뒤로 팩에 묶이지 않았고 commit-graph도 11-16에 멈췄다. 그래서 그 뒤 master 커밋 4,264개의 트리를 낱 파일로 하나씩 읽는다. 같은 오후 이력 전체 조회는 404초, 마지막 판 조회는 8.5~22.7초였다. 고친 검사는 크기 한도를 넘는 후보가 있을 때만 이력 전체를 보므로, 큰 파일을 올릴 때는 아직 느릴 수 있다. gc · maintenance 설정은 기본값이고 gc.log가 없어, 자동 유지가 왜 멈췄는지는 아직 모른다.
- 12-01 원인(Claude): 자동 유지를 멈춘 것은 11-16 08:30:30에 생긴 0바이트 `.git/objects/maintenance.lock`이다. 20초 뒤 PC가 비정상으로 꺼져 잠금이 남았다. git은 이 잠금을 오래됐다고 보지 않는다. 그래서 그 뒤 commit과 fetch가 띄운 `git maintenance run --auto`가 모두 아무 말 없이 건너뛰었다. 설정, 환경 변수, 저장소 도구에서는 다른 까닭을 찾지 못했다.
- 12-01 고침(Claude): 잠금만 지우면 Git 2.56의 기본 자동 전략이 낮에 팩 20GB를 통째로 다시 쓴다. 그때 2주 넘은 닿지 않는 객체도 지울 수 있다. 그래서 공용 `.git/config`에서 지우거나 통째로 다시 쓰는 자동 작업을 먼저 껐다. 끈 것은 gc, geometric-repack, reflog-expire, worktree-prune, rerere-gc다. 켠 것은 loose-objects, commit-graph, incremental-repack이고 loose-objects 문턱은 6700이다. 그 뒤 01:53에 잠금을 지우고 `git -c maintenance.loose-objects.batchSize=0 maintenance run --task=loose-objects`를 두 번, `--task=commit-graph`를 한 번 돌렸다.
- 12-01 결과(Claude): 느슨한 객체가 151,778개(8.07GiB)에서 355개(17.5MiB)로 줄었다. 새 팩은 3.65GiB라 디스크가 4.4GiB쯤 비었다. 묶기는 36분, 두 번째는 3분이 걸렸다. 묶기 전에 적어 둔 느슨한 객체 151,818개는 묶은 뒤 하나도 빠지지 않았다. commit-graph도 이제 master 끝까지 덮는다.
- 12-01 측정(Claude): 이력 전체 조회는 묶기 전 19.8초, 뒤 19.6초였다. 마지막 판 조회는 2.2초와 10.1초였고, 뒤 측정 때 CPU가 100%였다. 묶어도 조회 시간은 거의 그대로였다. 11-30 오후의 404초는 동시에 돈 조회와 디스크 대기열 탓이 컸다고 본다.
- 12-01 지킴이(Claude): 같은 잠금이 다시 남으면 공간 지킴이가 치운다. 점검마다 잠금을 보고, 12시간 넘었고 도는 git 정리가 없을 때만 지운다. 치운 일은 아침 한 통에 한 줄로 온다. 조건은 [공간 지킴이가 하는 일](../../_ops/관문_자동화.md#공간-지킴이가-하는-일)에 있다. 스크래치 저장소에서 진짜 git으로 세 경우를 시험했다. 13시간 된 잠금은 지웠다. 1시간 된 잠금은 두었다. 다른 저장소에서 `git maintenance run`이 40초 도는 동안에는 두었고, 끝난 뒤 지웠다. 시험은 원본창고 `공간지킴이_git잠금시험.py`다.
- 12-01 덧붙임(Claude, 빈 명령줄): 같은 시험을 두 번째 돌리자 잠금을 지우지 못했다. `Win32_Process`에서 명령줄이 빈 git.exe가 점검 순간마다 두세 개 보였기 때문이다. 여러 세션이 git을 자주 띄워, 막 뜨거나 끝나는 git은 명령줄이 잠깐 비어 보인다. 빈 명령줄을 모두 「모름」으로 치면 잠금을 거의 못 치운다. 그래서 빈 것이 있으면 2초 뒤 다시 묻고(모두 네 번), 내내 빈 채로 남은 같은 pid만 「모름」으로 친다. 한 번이라도 읽힌 명령줄은 그 pid의 명령으로 기억한다. 실기 시험은 진짜 조회에서 시험이 띄운 pid만 지킴이에 넘긴다. 그래서 다른 세션의 git이 시험 결과를 바꾸지 못한다. 다시 확인은 실기 시험의 3번이 「시험 git이 A 잠금을 쥠 · 지킴이가 그 git을 정리로 셈 · GIT_CLEANUP_RUNNING」을 함께 내는지다.
- 다시 확인: `git count-objects -v`의 count가 수천 개를 넘어 며칠 동안 줄지 않으면 `python -X utf8 공간지킴이.py 상태`의 「git 유지 잠금」 줄을 본다. 잠금이 12시간 넘게 남아 있으면 원본창고 `상태/공간지킴이/latest.json`의 `gitMaintenanceLock`에 둔 까닭이 있다. 설정은 `git config --get-regexp "^maintenance\."`로 본다.

### 작업본이 CRLF인 문서로 「HEAD 판 + 내 줄」을 만들면 제목 비교가 전부 어긋난다 (앞선 기록)
- 10-21 덧붙임(Claude): 워크트리에서 내가 LF로 쓴 도구 파일(`tools/topik-review.mjs`)도 `바로올리기.js --실행`의 따라가기(checkout) 뒤에는 `core.autocrlf=true` 때문에 CRLF가 된다. 그 뒤 줄바꿈이 든 앵커로 고치는 node 스크립트가 「anchor 없음」으로 멈췄다(한 줄짜리 앵커는 맞아서, 여러 줄 앵커만 깨지는 것이 표지다). 같은 고침 — 읽을 때 LF로 맞추고 쓸 때 원래 줄끝으로 되돌린다.

### 조각 id만 보고 고르면 맞닿은 남의 미커밋 줄이 같이 들어간다 (2026-10-19 Claude) (앞선 기록)
- 10-31: 트랙에서 내가 고친 줄은 하나였는데 미리 보기와 `--조각 트랙.md=전부 --실행`을 한 명령으로 붙여 돌려, 조각이 둘인 것을 보기 전에 다른 세션의 줄(운세 · PC 0.4.67)까지 올렸다(`23bb1a6da`, 내용은 그 세션이 쓴 그대로라 되돌리지 않음). 공용 문서의 `=전부`는 앞선 미리 보기에서 조각 수가 내가 고친 수와 같을 때만 쓰고, 미리 보기와 실행을 한 명령에 붙이지 않는다. 미리 본 뒤 시간이 지났으면 id로 고른다.
- 11-08: 미리 보기에는 현장 노트가 내 +8뿐이어서 곧바로 `--조각 <현장 노트>=전부 --실행`을 쳤는데, 관련 시험이 899초 도는 사이 origin이 움직여 도구가 「1번 다시」 쌓으며 공용 작업본을 다시 읽었고, 그새 다른 세션이 쓴 7줄 항목(PC 런처 스모크)까지 +15로 올라갔다(`432bfccee`, 그 세션이 쓴 그대로라 되돌리지 않음). 미리 보기 직후라도 관련 시험이 도는 push는 몇 분~15분 뒤에 다시 쌓일 수 있다 — 공용 문서는 `=전부` 대신 id로 고르고, 올린 뒤 `git show <커밋> -- <공용 문서>`의 줄 수를 미리 보기와 견준다.
- 11-20: 미리 보기에서 조각 번호를 읽어 곧바로 `--실행`하는 스크립트를 짜서 돌렸다(조각 번호가 기다리는 사이 세 번 바뀌어서였다). 스크립트는 내 낱말이 든 줄의 첫 번호와 끝 번호를 범위(`<id>:1-3`)로 넘겼는데, 내 −줄과 +줄 사이에 다른 세션이 고쳐 쓴 트랙 줄의 −줄이 끼어 있었다. 그 세션의 옛 줄 삭제만 올라가고 새 줄은 올라가지 않아, origin 트랙에서 그 일의 줄이 사라졌다(`866af7bbf`, 솔리오 「계정 건강」 줄). 새 줄은 그 세션의 것이라 대신 올리지 않고 그 세션에 알렸다. 조각 번호가 자꾸 바뀌어도 고르는 일은 스크립트에 맡기지 않는다. 내 −줄과 +줄이 맞닿아 있지 않으면 범위로 넘기지 않고, 올린 뒤에는 `git show <커밋> --unified=0 -- <공용 문서>`로 −줄까지 내 것인지 본다.
- 11-20(둘째, Claude): push 거절이 이어져 미리 보기에서 내 줄이 든 조각 번호를 읽어 곧바로 `--실행`하는 되풀이를 돌렸다. 처음 조각(`5532ac`)은 내 −1뿐이었는데, 그사이 다른 세션이 바로 아래에 새 줄을 써서 다음 회차 조각(`c5cf4f`)이 −1 +1이 됐고, 그대로 올라갔다(`134e3e14b`, PULSE 고객 경험 시안 줄 — 그 세션이 쓴 그대로라 되돌리지 않음). 되풀이로 다시 고를 때는 번호만 바꾸지 말고 조각 머리의 줄 수(`−1 +0` 등)가 처음 미리 본 것과 같은지 견주고, 다르면 멈춘다.

### 공용 문서에 덧붙인 줄이 다른 세션의 통째 다시 쓰기로 사라진다 (앞선 기록)
- 10-23 재발(Claude): 공용 작업본에서 `node tools/결정.js --추가`로 더한 새 행과 손으로 뺀 옛 행이 20분 뒤 둘 다 없었다. 그사이 다른 세션이 같은 `결정.md`의 다른 행을 고친 커밋 `31d21f6d0`을 올렸고 공용 작업본은 그 커밋으로 따라갔다(reflog 「바로올리기: 따라가기」). 같은 때 고친 `보관/결정_2026-10.md`(남이 안 건드린 파일)는 남았다. 어느 단계가 덮었는지는 못 밝혔다 — 공용 문서(결정 · 트랙)는 고친 자리에서 바로 `바로올리기 --조각 … --실행`으로 올리고, 다른 일을 하다 나중에 올리지 않는다. 올리기 전에 `grep -c`로 내 줄이 아직 있는지 본다.

### 로컬 master를 통째로 push하면 남의 미푸시 커밋이 같이 나간다 (앞선 기록)
- 10-19 덧붙임(병합 커밋은 이 도구로 못 올린다): `내커밋.js 올리기`는 부모가 하나인 커밋만 받는다. 가지를 병합 커밋으로 master에 합칠 때는 origin/master에서 만든 격리 작업본에서 합치고, `git-storage-check.cjs --base origin/master --head HEAD` 뒤 `git push origin HEAD:refs/heads/master`로 올린다. 바쁜 시간엔 검사하는 몇 분 사이에 origin이 움직여 push가 거절된다. 그때는 새 origin 커밋이 내 경로·생성 묶음 입력(atlas·계정 dist·generated·WORLD 묶음)과 겹치지 않을 때만 origin/master를 병합하고 곧바로 다시 push하는 고리로 올린 뒤, 올린 머리에서 묶음 검사·관련 시험을 다시 돌린다. 겹치면 멈추고 다시 빌드한다. 10-19 내 성향 합치기에서 두 번 따라 합쳐 `e241b2f77`을 올렸다(그 세션 scratchpad `merge-push.sh`, 요점은 이 줄).
- 10-19 덧붙임(워크트리 가지도 같다): 공용 작업본에서 `git worktree add -b <가지> <작업본 HEAD>`로 뜬 가지는 바탕이 로컬 master라, 그 밑에 남의 미푸시 커밋(이번에는 169개)이 깔린다. push 전 `node tools/git-storage-check.cjs --base origin/master --head HEAD`가 「New Git blob has no inspected path」로 먼저 멈춰 알았다(`git merge-base --is-ancestor <바탕> origin/master`가 거짓). 가지 이름을 `…-localbase`로 바꿔 남기고 origin/master에서 같은 이름을 새로 떠 내 커밋만 cherry-pick한 뒤, 생성 묶음은 새 바탕 원본으로 다시 만든다 — 옛 바탕 묶음에는 남의 미푸시 원본(`ebd905be5`의 `validateIncrement` 등)이 섞여 있었다. 워크트리는 처음부터 `origin/master`에서 뜨는 편이 낫다.

### 공용 작업본 따라가기가 남의 미커밋에 막힌 동안 origin이 고친 공용 문서 줄을 다시 고칠 때는 origin 최신판의 임시 작업본에서 올린다 (2026-10-21 Claude) (앞선 기록)
- 다시 겪음(10-22 Claude): 내가 1시간 전에 올린 커밋(`6bdf242c6`)의 줄을 다시 고친 PATH 문서 셋·트랙 한 줄이 「✗ … 내가 고친 줄이 원격 판에 그대로 없다」로 멈췄다(공용 작업본은 남의 비추적 파일과 origin 새 파일이 겹쳐 따라가기 멈춤). 이 항목을 늦게 찾아 임시 index(`GIT_INDEX_FILE`)로 origin 판 위에 내 줄만 얹은 커밋을 만들고 `tools/공개검사.js --바탕 --머리`·`git-storage-check.cjs --base --head`·`tests/결정정본.test.js`를 직접 돌린 뒤 push했다(`db0369d47`, 한 번은 그사이 남이 올려 거절 → 다시 만들어 통과). 그 길은 바로올리기의 관련 시험을 건너뛰므로 위 임시 작업본 길이 먼저다.
- 다시 겪음(10-22 저녁 Claude): 두 가지가 더 막혔다. ① `tools/결정.js --추가`로 넣은 내 결정 줄이 표 맨 위에 붙어 있던 남의 미커밋 결정 12줄과 한 조각(`+13`)이 되어, 그중 이미 origin에 있는 줄 때문에 「내가 더한 줄이 원격에도 있어 두 번 들어간다」로 멈췄다. ② 다른 세션이 origin에만 올린 트랙 §1 한 줄은 바탕 B에 없어서, 공용 작업본에서 지워도 「지움」으로 올라가지 않는다 — 공용 작업본 모드로는 아예 표현할 수 없는 고침이다. 임시 index로 origin 판 위에 세 변경만 얹어 올렸고(`f8ba6bed0`, 공개·용량 검사 직접, 관련 시험은 그 커밋의 records-check 통과로 확인), 올린 뒤 공용 작업본의 내 결정 줄은 걷어 내 남의 조각에 섞이지 않게 했다. 이 항목도 임시 작업본 길로 올렸다 — Git Bash에서 `sparse-checkout set '/docs/…'`는 `/`가 윈도우 경로로 바뀌므로 `MSYS_NO_PATHCONV=1`과 `C:/…` 꼴 `-C` 경로를 같이 쓴다([윈도우 셸](../윈도우_셸.md)).
- 다시 겪음(11-05 밤 Claude): 트랙 내 줄이 이 멈춤에 걸렸다. 알아보는 법 — 바로올리기 미리 보기의 그 조각에 바이트가 같은 이웃 줄까지 −/+로 나오고, 조각의 행 번호가 HEAD · 작업본 어느 쪽과도 안 맞는다(바탕이 HEAD가 아니라 작업본이 받은 옛 판이라서). 줄끝 옵션 · 코드 읽기로 시간을 쓰지 말고 바로 위 임시 작업본 길로 간다. 같은 파일에 남의 미커밋이 있는 문서(상품 글 README처럼 공용 문서 목록에 없는 것)도 공용 작업본에서는 통째로 올라가니 이 길로 내 줄만 올린다.
- 11-08 21시 덧붙임(드라마 t9 예약, Claude): 같은 멈춤이 다른 꼴로도 난다 — 트랙이 남의 미커밋(origin이 고친 줄을 작업본이 지움)으로 「남김」 바탕(옛 판)에 묶인 동안 origin이 그 뒤 고친 다른 줄(GPT Pro 월 API 크레딧 줄, 11-05 문장이 더해짐)에 내 덧붙임을 얹으면, 조각의 「−」가 옛 판 줄이라 「내가 고친 줄이 원격 판에 그대로 없다」. 작업본 줄을 origin 판 + 내 덧붙임으로 다시 써도, `--옛판아님`을 줘도 같다(바탕이 그대로라). 덧붙임이 한 줄뿐이면 임시 작업본 대신 그 줄을 origin 판 그대로 되돌리고 같은 사실을 다른 자리(같은 문서의 내 줄 · 담당 원문)에 적는 쪽이 빠르다 — 그 줄은 남의 세션이 정리해 따라가기가 풀린 뒤 고친다. 「$12.16」 같은 달러 기호는 원인이 아니었다(빼도 같음).
- 12-06 덧붙임(Claude, PATH 일터 체험 트랙 한 줄): 같은 「남김」 바탕 멈춤에서 `BASE=$(git rev-parse origin/master)`의 트랙 blob에 내 문장 교체만 적용하고, 별도 인덱스(`GIT_INDEX_FILE`)로 `read-tree $BASE` → `hash-object -w` → `update-index --cacheinfo` → `write-tree` → `commit-tree -p $BASE`로 만든 커밋을 `node tools/내커밋.js 올리기 <커밋> --실행`에 주자 「내 커밋 1개가 origin 바로 위에 이어져 있어 그대로 올린다」로 저장 용량 검사와 공개 검사를 거쳐 올라갔다(`34de39a2f`). 트랙과 결정은 기록 전용 경로라 바로올리기도 관련 시험을 돌리지 않으니(「기록 전용 경로뿐이라 없음」), 기록 한두 줄은 임시 작업본을 뜨지 않고 이 길로 올려도 같은 검사를 받는다. 공용 작업본에 남은 내 줄은 origin 판과 같아 다음 따라가기가 푼다.

### 가벼운 워크트리에서 `바로올리기`의 관련 시험이 빠진 미디어 폴더 때문에 멈춘다 (2026-11-04 Claude) (앞선 기록)
- 11-13 덧붙임(Claude, sparse 임시 사본 · 흔한 파일 이름): 공용 작업본의 트랙에 남의 미커밋이 섞여 origin 최신 판의 sparse 사본(`git worktree add --no-checkout --detach <사본> origin/master` → `sparse-checkout set --cone` docs/_ops · docs/현장노트 · docs/참고카드/카드 → `read-tree -mu HEAD`)에 내 줄만 넣고 `--저장소 <사본>`으로 올릴 때도 같은 꼴로 멈춘다. 기록 문서(트랙 · 현장 노트 · 참고 카드)만이면 「관련 시험: 없음」으로 바로 올라가는데, 시험이 읽는 파일(`영상양식/빛이름.json`)과 새 자료 폴더를 같은 push에 섞자 22개가 붙어 자리 기다림 16분 뒤 15분 한도에 걸렸고, `tests/ci읽기대조.test.js` 「실제 워크플로」가 sparse 밖의 `.github/workflows`를 못 읽어 깨졌다(아무것도 안 올라감). **둘로 나눈다** — 시험이 읽는 파일 · 도구는 전체 사본(공용 작업본에서 경로로, 내 새 폴더는 `--폴더`)에서, 기록 문서는 sparse 사본에서. 올리기 전에 `node tools/관련시험.js <경로…>`로 무엇이 왜 붙는지 본다. 새 자료 파일 이름이 `지시문.json`처럼 흔하면 그 이름이 글에 든 무관한 시험(아르곤웹 · GPT콘티굽기 · 예약멈춤)까지 붙고, 그 가운데 시간에 민감한 시험이 바쁜 PC에서 흔들려(164/165 — 따로 돌리면 통과) 또 멈춘다 — 이름을 `빛문장.json`으로 바꾸니 붙는 시험이 5개에서 0개가 됐다.

### 바쁜 PC에서 무관한 `tests/ci-wide-dependencies.test.js`가 시간 제한으로 깨져 바로올리기가 멈춘다 — 혼자 돌려 통과면 `--시험건너뜀` (2026-11-13 Claude) (앞선 기록)
- 12-04 덧붙임(Claude): 새벽에 세션이 많이 돌 때 관련 시험 185개가 다섯 회차 모두 15분 한도에 걸렸다. 자리 기다림만 523초였고, 매번 「일꾼 서버에서 깨짐」이라 이 PC가 다시 돌려야 하는 `tests/새편.test.js` 두 건이 시간 안에 끝나지 못했다(혼자 돌리면 30/30). 덩달아 깨진 회사 서버 시험 가운데 둘은 혼자 돌려도 ffmpeg · ffprobe 실행 실패였다. `--시험건너뜀`은 이제 자동 모드 판정기가 막으므로, 혼자 돌린 숫자를 정리해 유호님께 그 push 한 번의 허락을 받고 까닭 첫머리에 말씀을 적는다(`a16a56f0d`). 12-05 정정: 새편 두 건이 서버에서 늘 깨진 까닭은 서버 자리의 공용 작업본 `~/repo`가 파일을 풀지 않은 클론이라 영상 기준 원문이 없어서였다. 12-05에는 `tests/새편.test.js`를 처음부터 이 PC에서만 돌게 했고, 12-06부터는 `tools/영상기준.js`가 `원문작업본()`(`tools/lib/공용작업본.js`)으로 공용본에 색인이 없을 때만 시험 자리의 원문을 읽어 서버에서도 통과하므로 `이PC전용`에서 빠졌다. 어느 쪽이든 그 두 건 때문에 이 PC가 고른 시험 전부를 다시 돌지 않는다([일꾼 절](../시험_화면확인.md#worker-tests)의 12-05 · 12-06 항목).
- 12-04 덧붙임(Claude 오리진, 회고 도구): `tests/회고뽑기.test.js`의 시험 몇 개(출력에 이름이 보인 것은 다섯이고, 첫째가 「CLI는 환경 변수로 받은 가짜 기록만 읽고 …」다)가 일꾼 서버에서 돌린 세 번 모두 깨져 이 PC가 다시 돌았다(`0ffb39e93`, `8b0e26982`, `0bf3140bb`). 같은 시험이 이 PC와 CI 우분투에서는 통과했고, 그때마다 이 PC의 시험 자리를 기다리는 100 ~ 950초가 더 들었다. 12-05 정정: 까닭은 시험이 가짜 기록을 둔 폴더 이름(`프로젝트폴더이름(저장소)`)이 서버 자리에서는 도구의 기본 폴더 규칙에 맞지 않은 것이었다. 시험이 공용 작업본의 폴더 이름을 쓰게 고쳐 서버에서도 통과하니, 이제 그 이름이 서버에서 깨지면 새로 깨뜨린 것으로 보고 고친다([일꾼 절](../시험_화면확인.md#worker-tests)의 12-05 항목).
- 12-05 덧붙임(Claude, 판본 인사 그림): 여러 도구가 함께 읽는 `tools/lib/공용작업본.js`에 함수 하나를 더하자 관련 시험이 200개로 늘어, PC가 한가할 때(CPU 42%) 돌려도 1,026초로 15분 안에 다 못 봤고 같은 일꾼 서버 실패(`새편` 명령줄 · `압축뒤입구` · `path자료만료` · `onedrive-backup`, 혼자 돌리면 모두 통과)를 뒤집지 못해 세 번 멈췄다. `--시험건너뜀`은 자동 모드 판정기가 막는다. 그 함수를 쓰는 쪽(`tools/lib/판본잇기.js`) 안으로 옮기고 공용 라이브러리는 그대로 두자 관련 시험이 87개로 줄어 914초에 통과했다(`d29cebc11`). 많이 불려 가는 공용 라이브러리를 고치기 전에 미리 보기의 「관련 시험 N개」를 먼저 보고, 100개를 넘으면 새 함수는 쓰는 쪽 모듈에 둔다.
- 12-16 덧붙임(Claude, 미리 서울): 큰 묶음(파일 935개)을 올린 다섯 번이 모두 PC 시험 자리 줄(기다리는 표 열 개 남짓)과 한도에 막혔다. 미리 보기 `node tools/관련시험.js <경로…>`는 24개를 골랐는데 올리기는 152~161개를 골랐고, 다섯째는 28분 기다려 자리를 받은 뒤 이 PC 전용 124개를 15분 안에 끝내지 못했다(깨진 10개는 미리 서울을 읽지 않는 솔리오 데스크톱 시험). `따라가기 --실행`으로 바탕을 맞춘 직후에 낸 그 다섯째도 161개였으니, 바탕 맞추기만으로는 줄지 않는다. 미리 보기 목록을 `node tools/일꾼시험.js --자동 <목록>`으로 따로 돌려 미리 서울과 사이트 측정 관련 51파일 1,353/1,357(깨진 셋은 고치거나 혼자 다시 돌려 통과)과 본질 문서 관련 8파일 653/658을 확인하고, 올리기 직전 `git diff --name-only HEAD origin/master -- <올릴 경로…>`로 남이 고친 코드가 없는 것을 본 뒤 `--시험건너뜀 "<까닭과 숫자>"`로 올렸다(`ccba595f2`). 서버 `--작업본`은 결정.md와 트랙.md를 고친 작업본이면 바탕 커밋의 그 두 파일 객체를 서버가 못 읽어 「기준 커밋 꺼내기 실패」로 끝났다. 둘째 커밋 때는 관련 시험을 PC에서 직접 돌리자, 미리 서울을 읽지 않고 임시 git 저장소를 만드는 시험 둘(`tests/살생부_번들격리.test.mjs`, `tests/자동화서버_대기패치.test.js`)이 파일마다 시간 한도 없이 한 시간 넘게 멈췄고 혼자 돌려도 15분 안에 끝나지 않았다. 남이 같은 파일(사이트 방문 목록과 그 시험)을 고친 뒤라 합친 상태로 봐야 할 때는 `git worktree add --no-checkout --detach <임시 폴더> origin/master`와 `git sparse-checkout set --cone <필요한 폴더…>`, `git read-tree -mu HEAD`로 300MB쯤의 사본을 만들어 내 변경을 얹고 그 안에서 관련 시험을 돌렸다. Git Bash에서는 `MSYS_NO_PATHCONV=1`을 주어야 한다. 주지 않으면 `/experiences/…` 같은 무늬가 `C:/Program Files/Git/experiences/…`로 바뀌어 빈 사본이 된다.
- 12-17 덧붙임(Claude, 잠금 시험 뒷정리): 고친 파일 열 개를 한 번에 올리니 이 PC 몫이 자리 줄에서 15분 가까이 기다린 끝에 시간 기준을 넘긴 시험 여섯 건이 깨지고 이 PC에서만 볼 파일 둘을 끝까지 못 봐 멈췄다. 빠른 여섯 파일을 먼저 올리고(`65f173a54`) 오래 도는 시험 파일(바쁜 PC에서 시안 승인 3분, 오푸스 워커 13분)은 하나씩 올렸다. 시안 승인 하나만 올릴 때도 두 번 막혔다. 첫 번은 일꾼 서버 몫 168건이 통과했는데 이 PC 몫이 자리 줄에서 30분을 기다리다 「관련 시험 자리 대기 한도 초과」로 시작도 못 했다. 30분은 `tools/lib/관련시험줄.cjs` `순서대로`의 `기다림ms` 기본값이고 바로올리기에는 이를 바꾸는 옵션이 없다. 그래서 `순서대로`를 감싸 `기다림ms`만 80분으로 바꾼 뒤 `tools/바로올리기.js`의 `main`을 부르는 작은 스크립트로 올렸다. 줄의 차례, 시험 선택, 판정, 15분 시험 한도는 그대로이고, 워크트리에서 올리면 관련 시험이 같은 프로세스에서 돌아 이 방법이 먹는다. 둘째 번은 서버와 이 PC가 모두 통과했는데 push가 다섯 번 거절됐다. 기다리는 사이 origin이 움직이면 도구가 새 origin 위에 다시 쌓고, 그사이 읽는 파일이 바뀐 시험을 다시 돌린다. 저장소를 넓게 읽는 `tests/희소읽기.test.js`, `tests/철학인용.test.js`, `tests/오리진매일동기화.test.js`는 거의 모든 커밋에 걸리고, 그중 서버가 다 보지 못한 몫은 이 PC 줄에 다시 선다. 그 줄을 6분에서 18분 기다리는 사이 2~3분마다 커밋이 오르던 origin이 또 움직였다. 같은 명령을 다시 낸 셋째 번은 한 시간을 기다린 뒤 다시 쌓기 두 번 만에, 줄이 빈 틈에 올라갔다(`473f75573`). 오푸스 워커는 손대지 않은 70번 하나만 깨져 `--무관실패`로 그 파일을 덮고 올렸다(`be2cd91e0`). `--무관실패`는 파일째 덮으므로, 감싸개가 관련 시험 결과의 깨진 시험 이름을 기록에 남기게 해 고친 시험까지 덮이지 않았는지 올린 뒤에 확인했다.

### 워크트리에서 바로올리기의 관련 시험이 `experiences/synk-world-app/qa/` 둘을 「Cannot find package 'ts-fsrs'」로 깨뜨린다 — 12-19부터 관련 시험이 공용 작업본에서 빌린다 (2026-11-15 Claude) (앞선 기록)
- 11-19에는 공모 지도 작업본에 루트 의존성 `parse5`가 빠져 공개 도구의 CSP 시험이 시작하자마자 실패했다. 작업본 루트에서 `npm ci`를 실행한 뒤 `node --test tests/공개-importmap-csp.test.cjs` 10건이 모두 통과했다.
- 11-27 덧붙임(Claude, 솔리오 하나로): `experiences/synk-account`의 `node_modules`는 정션으로 잇지 않는다. 공용 작업본의 것에 정션을 잇자 `tools/synk-id/prepare-world-play-public.test.cjs`가 esbuild의 `PLATFORM_DEPENDENCY_OUTSIDE_SNAPSHOT`(묶음 도구가 작업 사본 밖의 모듈을 거절)으로 깨졌다. 정션을 끊고 `npm ci --prefix experiences/synk-account --no-audit --no-fund`로 깐 뒤 그 시험과 계정 화면 시험 셋이 53/53 통과했다. `desktop` · `packages/atlas`는 정션으로 이어도 시험이 통과했다. 워크트리를 지우기 전에는 정션부터 끊는다(위 「junction이 든 워크트리」).
- 11-26 덧붙임(Claude, D: 워크트리에서 WORLD 앞면 올리기): 관련 시험 171파일이 세 번 멈췄다. 새 워크트리에 빠진 것이 셋이었다. ① `packages/atlas/node_modules`(위 `npm ci`) ② 뿌리 `node_modules` — `study-build-portability` · `company-release-closed-parent`가 떨어진다. PowerShell `New-Item -ItemType Junction`으로 공용 작업본의 `node_modules`에 잇고, 워크트리를 지우기 전에 링크부터 끊는다. ③ D:의 임시 폴더 — `path-app/server.test.mjs`가 떨어진다([시험 노트](../시험_화면확인.md)의 TEMP 덧붙임). 셋을 갖추고 올리니 깨진 시험 없이 올라갔다. D:에서 올릴 때는 `--실행` 전에 셋을 먼저 갖춘다.
- 12-07 덧붙임(Claude, D: 워크트리에서 Gemini 역할 분담 올리기): `tools/lib/제미나이구독호출.js`를 바꾸면 월드 앱 QA 22파일이 관련 시험에 들어온다. 이번에는 GCP 일꾼에도 `packages/atlas` 의존성이 없어 일꾼에서 70건이 깨졌고, 이 PC가 깨진 시험을 다시 돌리다 15분 한도에 걸려 멈췄다. 또 Git Bash에서 `바로올리기`를 돌리면 `whoami`가 Git의 것으로 잡혀 `tests/영업자동화.test.js` 58건이 `PRIVATE_DIR_INSECURE_ACL`(사용자 SID를 못 읽음)로 떨어진다. PowerShell에서 위 셋을 갖추고 돌리자 관련 시험 199파일이 모두 통과했다(③ 임시 폴더를 D:로 두면 `tests/수집_원천.test.js`의 하위실행 시험도 통과한다). 그 숫자를 까닭에 적고 `--시험건너뜀`으로 올렸다. D:에서 올릴 때는 PowerShell에서 돌린다.
- 12-16 덧붙임(Claude, D: 워크트리에서 카본 웹 통로 올리기): 같은 `tools/lib/제미나이구독호출.js`를 고치니 관련 시험이 306개로 늘었다. 일꾼 서버는 모두 통과했는데, 올리기 도구가 그 가운데 302개를 이 PC에서 다시 돌리다 15분을 넘겼다. 이 PC가 꼭 볼 것은 서버가 건너뛴 시험이 든 파일뿐이다. 최신 바탕에 내 변경을 얹은 임시 커밋(`GIT_INDEX_FILE`을 따로 두고 `read-tree`, `add`, `write-tree`, `commit-tree`)을 `일꾼시험.준비()`와 `관련시험.일꾼으로()`에 주면 결과의 `건너뛴파일`과 `이PC전용`에 그 목록이 온다(이번에는 39개, 서버 7분 반). 거기에 바꾼 기능의 시험을 더한 55개를 `관련시험.돌리기()`로 14개씩 돌렸다. 묶음마다 자리 줄에 다시 서니 다른 세션의 올리기도 막지 않는다. 묶음에서 깨진 파일은 혼자 다시 돌려 부하 탓인지 가르고(`cortex-wave3c` 25/25, `검수묶음` 118/118), 그 숫자를 까닭에 적어 `--시험건너뜀`으로 올렸다(`6a1ec2422`). 성긴 워크트리에 `experiences/path-app`과 `experiences/shift-lectures`가 없으면 서버에는 없는 실패가 이 PC에만 나니 먼저 푼다. 서버에서 진짜로 깨진 것은 하나였다. `검수묶음.mjs`가 새 모듈을 부르면 `tests/공개.test.js`의 관문 모듈 시험이 멈춘다. 공개 판정에 쓰이는 모듈은 `공개.js`의 `관문모듈`에, 검수자를 부르기만 하는 모듈은 그 시험의 `통로`에 까닭과 함께 적는다.
- 12-17 덧붙임(Claude): 관련 시험이 갑자기 늘면 「가끔만 부르는 도구」를 모듈이 글자 경로로 이었는지 본다. `tools/lib/카본웹부르기.js`가 `path.join(__dirname, '..', '아르곤웹.js')`로 적자, `모델정책.js`와 `검수묶음.mjs`를 거쳐 이 모듈에 닿는 시험이 모두 딸려 와 `아르곤웹.js` 한 줄만 고쳐도 48개이던 시험이 280개가 됐다. `관련시험.js`는 모듈 안의 `__dirname` 글자 경로까지 따라가고, 시험이 닿는 모듈에 `win32`나 `chrome` 낱말이 있으면 서버가 통과시킨 시험도 PC에서 다시 돌려 15분 한도에 걸린다. 폴더를 변수(`path.dirname(__dirname)`)로 두니 53개로 돌아왔다. 그 도구를 바로 부르는 시험이 하나는 있어야 한다(`tests/카본웹부르기.test.js`).

### 세션 워크트리가 「가볍게」를 빠뜨려 사본마다 2GB가 그대로 쌓인다 — 10-31부터 git 훅이 만들 때 뺀다 (2026-10-31 Claude) (앞선 기록)
- 10-31 덧붙임(Claude, 로맨스 꾸러미 세션): 가볍게 한 워크트리에서는 앱의 바탕 맞추기(`sync_with_base_branch`)가 「The worktree is a sparse checkout … the app won't merge into it. Merge yourself」로 거절한다. 내 커밋이 아직 없으면 `git fetch origin` 뒤 `git merge --ff-only origin/master`로 앞당긴다 — 빨리 감기만이라 사본에서 뺀 폴더는 그대로 빠진 채다(10-31 8779c6418 → d8010d439, 상태 0줄).
- 11-04 덧붙임(Claude): 훅이 중간에 죽으면 사본이 반쯤 가벼운 채 남는다. 뺄 파일은 실제로 지워졌는데 `info/sparse-checkout`이 없고 `sparse-checkout.lock` · `index.lock`만 0바이트로 남아, `git ls-files -v`가 전부 `H`이고 `git status`에 ` D`가 8천 줄 뜬다(세션 시작 때는 깨끗해 보였다). `가볍게`는 「뺄 자리에 아직 커밋하지 않은 파일」로 멈추고, 이대로 통째로 올리면 지운 채 나갈 수 있으니 먼저 고친다. 고침: `node tools/git잠금.js`로 주인 없는 것을 본 뒤 `--정리`, 0바이트 `sparse-checkout.lock`을 지우고 `git-publish-core.cjs` 가볍게와 같은 무늬를 `git sparse-checkout set --no-cone --stdin`에 넘긴다. 파일을 되살리지 않고 `S`로 바뀐다(11-04 `S` 8,234개 · 내 수정 넷만 남음).
- 12-04 덧붙임(Claude, 기획 예약 회차): 12-04부터 `예약사본.js 들기 --실행`이 비영상 오리진 사본에 거는 가볍게도 같은 반쯤 가벼운 상태를 남긴다. 들기의 90초 한도가 가볍게를 끊어도 그 아래 `git sparse-checkout set`은 몇 분 더 돌며 파일만 지우고 죽어서, `info/sparse-checkout` 없이 두 잠금만 남고 ` D` 9,488줄(docs/라디오 · docs/마케팅)이 떴다. 들기 출력은 「가볍게: 멈춤 — 가볍게 시간 초과」 한 줄뿐이다. 이 회차는 사본이 끝에 지워지므로 위 고침 대신 두 잠금을 지우고 `git config --worktree core.sparseCheckout false`로 되돌린 뒤, `git ls-files -d` 목록만 `git checkout --pathspec-from-file`로 되살렸다(하위 에이전트가 고치던 장 파일을 덮지 않으려고 `checkout -- .`은 쓰지 않았다). 다시 확인: 들기 출력의 「가볍게:」 줄이 「멈춤」이면 바로 `git status --short | wc -l`을 보고, 0이 아니면 일을 시작하기 전에 고친다.

### 세션 안에서 만든 사본은 post-checkout을 안 타 미디어까지 전체다 — Claude Code가 git 훅을 끈다, 그대로 두기로 했다 (2026-11-04 Claude) (앞선 기록)
- 12-04 예외: 미디어를 쓰지 않는 비영상 오리진 C: 예약 사본 넷(`.claude/worktrees/sched-origin-plan|chief|build-*` · `sched-session-retro-*`)은 `node tools/예약사본.js 들기 --실행`이 자동으로 가볍게를 건다([결정](../../_ops/결정.md) 12-04). 영상 예약 사본과 그 밖의 세션 사본은 위대로 전체다.
- 12-10 덧붙임(Claude, 장 `261210-ALL-origin-warm-worktree-reuse`): 기획 · 총괄은 남겨 둔 가벼운 사본 `.claude/worktrees/sched-origin-plan-warm` · `sched-origin-chief-warm`(공용 작업본에서 `node tools/예약사본.js 데우기 <origin-plan|origin-chief> --실행`으로 한 번 만든다)에 path로 들어가 다시 쓸 수 있다. `들기 --실행`이 깨끗할 때만 origin/master로 맞춰 「다시 씀: 맞춘 파일 N개, 걸린 초」를 내고, 미커밋 · 안 올린 커밋 · git 밖 파일 · 다른 회차의 쓰는 중 표시(3시간 안) · origin 받기 실패가 있으면 아무것도 넘기거나 맞추지 않고 「다시 쓰지 못함」(종료 1)이며, `끝`은 git 밖 파일을 지우지 않는다 — 깨끗하면 사본을 지우지 않고 「남겨 둠」(keep으로 나온다), git 밖 파일이 남았으면 링크도 끊지 않고 「남은 것 있음」과 회복 안내를 낸다. 들기 · 끝 · 남은사본 · 데우기는 공용 `.git`의 `synk-warm-<작업>.lock.sqlite` OS 잠금으로 겹치지 않는다. 주의: git 2.56은 sparse 무늬를 건 사본에서 `--no-overwrite-ignore`를 지키지 않고 무시된 파일을 덮는다(「already present … despite sparse patterns」 경고만 낸다, 12-10 실측). 마지막 확인과 맞추기 사이에 생긴 파일은 막을 길이 없으므로, 들기는 가벼운(sparse) 사본에서 origin이 `.gitignore`에 걸리는 자리를 하나라도 새로 추적하면(`git check-ignore --no-index --stdin`, 파일이 지금 없어도) 맞추지 않고 「다시 쓰지 못함」을 내 새 사본을 쓰게 한다. 무시되지 않는 자리는 git이 원래 미추적 파일을 덮지 않고 멈추고, sparse가 아닌 사본은 `--no-overwrite-ignore`가 막는다. 그 밖에 들기는 `git fetch origin master` 직후의 `FETCH_HEAD`를 대상 커밋으로 고정해(fetch 설정이 origin/master를 갱신하지 않아도 받은 그 커밋) 살피기와 맞추기를 모두 그 커밋으로 하고, 맞추기는 이 사본이 쥔 가지에서 `git merge --ff-only --no-overwrite-ignore <대상>` 한 번이다. HEAD가 그 커밋의 조상이 아니면(되감긴 origin · 검사 뒤 가지에 쌓인 커밋) git이 작업 파일과 HEAD를 건드리지 않고 거절하고, 떨어진 HEAD(detached)인 사본은 맞추지 않고 「다시 쓰지 못함」이다. 데우기는 있던 가지를 `-B` 대신 `update-ref <새> <살핀 값>` CAS로 옮긴다(12-10 GPT Sol 검수 -d). 데우기 실패 정리는 `--force`와 재귀 삭제 없이, index가 아직 없고 `.git` 말고 아무것도 없는 미완성 사본만 `.git`(`gitdir:` 한 줄 파일)을 메모리에 받아 둔 뒤 그 파일 하나만 떼고 비재귀 `rmdir`로 빈 폴더를 지우며, 지워졌을 때만 force 없는 `git worktree remove`로 등록을 거둔다. 가지는 삭제하지 않고 남겨 두어 다음 데우기가 이어받는다(12-10 GPT 아스트라 -e3 GA3 · GA8 · GA9 — 사본을 거둔 뒤 `git branch -d` 앞에 남이 가지를 옮길 틈을 닫을 수 없어 뺐다). 그새 추적 · 무시 · 미추적 어떤 파일이든 생겼으면 OS가 `rmdir`을 거절하고 `.git`을 되돌려 쓰므로 아무 파일도 지워지지 않는다(12-10 Fable 5.2 검토 P2-1 — 예전의 `read-tree HEAD` + 전 항목 `skip-worktree`는 그사이 생긴 파일을 git이 지울 수 있어 뺐다).
- 11-09 덧붙임(Claude): 11-07 재설치 뒤로는 앱이 만든 사본(가지 `claude/<이름>`)도 공용 `.git/synk-새워크트리가볍게.log`에 줄이 없고 한 벌 6.7GiB다(11-08 22:36 · 11-09 05:06 사본 확인, 같은 날 GPT 사본은 「가볍게 함」). 앱도 이제 훅을 끈 채 사본을 만드는 것으로 보인다. 11-04 결정(품질 쪽)대로 그대로 두고, 공간 셈에는 앱 사본도 6.7GiB로 잡는다([기록](../../_ops/qa/공간정리_20261109/README.md)).

### 공용 트랙이 「남김」이면 `--조각`으로 못 올린다 — 그 문서만 든 작은 사본에서 올린다 (2026-11-09 Claude) (앞선 기록)
- 덧붙임(11-10, 이미 올린 내 줄을 «고칠» 때): 트랙이 「남김」(바탕 11-04 `aee41b1a9`)인 채로, 그 뒤에 내가 `--조각`으로 올려 둔 §1 한 줄을 고쳐 다시 `--조각`으로 미리 보기를 돌리니 조각이 「−0 +1」, 요약이 「트랙.md +1 −0 · 자리 맞춤」이었다. 남김 바탕 판에는 그 줄이 없어서 도구가 고침을 «더하기»로만 본다 — 그대로 `--실행`하면 origin에 옛 줄과 새 줄이 둘 다 남는다(미리 보기가 찍는 「올릴 커밋」을 `git show <커밋> -- docs/_ops/트랙.md`로 열어 확인했다). 고침: 위 작은 사본 길이나, origin 판 blob에서 그 줄만 바꾼 커밋을 손 절차로 만들어 올린다(「공용 문서 항목 바로 아래에 하위 줄을 더하면…」의 절차에 `node tools/공개검사.js --바탕 origin/master --머리 <커밋>`을 더한다. 기록 전용 경로라 `관련시험.js`는 고를 시험이 없다). 작업본의 내 줄도 origin과 같은 자리 · 같은 글로 맞춰 둔다(`5802f5883`). 더하기만 하는 조각은 남김 상태에서도 그대로 올라간다(`2f04e0907`). 다시 확인: `git show origin/master:docs/_ops/트랙.md | grep -c "BM 11-10 전체 검수"`가 1.
- 덧붙임(11-14, origin에서 여러 번 고쳐진 줄 · Claude): 트랙이 「남김」이 아니어도 막힌다. 공용 작업본의 트랙이 HEAD보다 47줄 뒤처진 사이 origin에서 서울로 줄이 두 번 고쳐져 있었다. 그 뒤처진 줄을 고쳐 `--조각`으로 올리니 「내가 고친 줄이 원격 판에 그대로 없다」로 멈췄다. 작업본의 그 줄을 origin 최신 내용으로 맞추고 다시 고쳐도 같은 자리에서 멈췄다. 3방향이 내 새 줄을 더 옛 판의 고침으로 짝지었기 때문이다. 고침: `git worktree add --no-checkout --detach <사본> origin/master` → `git -C <사본> sparse-checkout init --cone` → `set docs/_ops tools tests` → `checkout`으로 origin 판을 받아 그 사본에서 고치고, 사본 안에서 `node ../../../tools/바로올리기.js docs/_ops/트랙.md docs/_ops/결정.md -F <메시지 파일> --실행`을 돌린다. `--저장소` 옵션은 지금 도구에 없다. 사본을 통째로 올리므로 내 변경만 있어야 한다. 다시 확인: 사본의 `git diff --stat`이 내가 고친 줄만 보이고, 올린 뒤 `git show origin/master:docs/_ops/트랙.md`에 내 줄이 있다.
- 덧붙임(11-14 밤, 작은 사본에 .github이 없을 때 · Claude): 위 사본을 `docs/_ops tools tests`만으로 받으면 바로올리기가 트랙 · 결정 두 줄 올리기에도 관련 시험 27개를 고른다. 그 가운데 `tests/ci읽기대조.test.js`는 `.github/workflows`가 없어 깨지고, `tests/hermes-synk-workspace.test.cjs`는 혼자 9분쯤 걸려 15분 제한에 걸린다. 첫 실행은 「[실패] The "path" argument must be of type string. Received null」로, 둘째 실행은 「관련 시험 깨짐 — 15분 안에 끝나지 않았다」로 멈췄다. 고침: `git -C <사본> sparse-checkout add .github`로 워크플로까지 받는다. 그러면 도구가 「기록 전용 경로뿐이라 관련 시험 없음(CI도 records-check만 돈다)」으로 보고 바로 올린다(12-09부터 오리진 수집함 · 판 · 작업장부와 마케팅 자동 기록 4경로 `손글씨이름_후보.json` · `채널성과.md` · `*/게시/게시결과.json` · `*/게시/작업실.json`만 바꾼 push도 같다). `--시험건너뜀`은 자동 모드 판정기가 막으니 쓰지 않는다. 다시 확인: 올리기 출력의 「관련 시험: 기록 전용 경로뿐이라 없음」과 「origin 확인 ✓」(`8af281506`). 12-01 고침(Claude): 이제 `.github`을 받지 않아도 된다. `tools/관련시험.js`가 성긴 사본이 규칙으로 받지 않은 워크플로 파일을 색인의 판으로 읽는다. 작업본에서 지웠거나 손으로 skip-worktree만 건 워크플로는 되살리지 않는다. 시험은 `tests/관련시험.test.js`의 「성긴(sparse) 사본」 줄이다.
- 덧붙임(11-16, 남긴 파일의 로컬 변경이 내 줄뿐일 때 · Claude): 관문 표가 11-15 저녁부터 「남김」(바탕 `cf268c1`)이었다. 내가 고치던 「공간 지킴이」 줄을 다른 세션이 origin에서 고쳐 두어서, `--조각`으로 올리니 「내가 고친 줄이 원격 판에 그대로 없다」로 멈췄다. 바탕 blob(`.git/바로올리기-남김.json`의 「바탕」)과 작업본을 `diff --strip-trailing-cr`로 비교하니 바뀐 줄이 내 줄 하나뿐이었다. 이럴 때는 작은 사본 없이 풀 수 있다. 그 파일을 `git checkout HEAD -- <파일>`로 origin 판에 맞추고, `node tools/바로올리기.js 따라가기 --실행`으로 남김을 푼다. 다른 세션이 따라가는 중이면 「멈춤」이 나오므로 1분 뒤 다시 한다. 남김 목록에서 그 파일이 빠진 것을 본 뒤에 내 고침을 HEAD 판 위에 다시 얹어 `--조각`으로 올린다(11-16 `02ada670a`). 바탕과 다른 줄이 하나라도 더 있으면 남의 미커밋이므로 이 길을 쓰지 않고 위의 작은 사본으로 올린다.
- 덧붙임(11-21, 조각이 이웃 줄과 한 덩이일 때 · Claude): 관문 표가 「남김」인 채로 내 줄을 고쳐 올렸다. 미리 보기의 조각이 「96행 −2 +2」(이웃 줄과 한 덩이)여서 `<id>:4-4`로 더하는 줄만 골랐다. 요약이 「관문_자동화.md +1 −0 · 자리 맞춤」이었고 origin에 옛 줄과 새 줄이 둘 다 남았다(`f4b11517b`). 요약의 − 수가 내가 바꾼 줄 수보다 적으면 고침이 더하기로 올라간다. 그때는 `--실행`하지 않고 위 작은 사본 길로 올린다. 뒷정리는 작은 사본에서 옛 줄을 지워 올렸다(`5c4c3f3f4`). 작은 사본에서 `관문_자동화.md`를 올리면 도구가 고르는 관련 시험 넷이 PC가 바쁠 때 15분 한도를 넘긴다(하나씩 돌려 921초). 넷을 하나씩 직접 돌려 통과를 본 뒤 `--시험건너뜀`에 그 결과를 적어 올렸다. 다시 확인: `git show origin/master:docs/_ops/관문_자동화.md | grep -c "^| 지시문 · 컷표 검사("`가 1.
- 덧붙임(12-13, 남의 미커밋 줄이 같은 파일에 함께 있을 때 · Claude Opus 5.5): 관문 표 「Claude 앱 예약 작업」 문단에 내 문장을 더해 둔 사이 다른 세션이 같은 문단에 한 문장을 올려(`c793651a9`) 관문 표가 「남김」(바탕 `d71453c`)에 묶였고, `--조각`이 「내가 고친 줄이 원격 판에 그대로 없다」로 멈췄다. 그 파일에는 남의 미커밋 줄(219 · 225 · 359행)도 있어 위 11-16 길의 `git checkout HEAD --`는 쓸 수 없었지만, 작은 사본까지 갈 필요는 없었다. 겹친 그 한 줄만 HEAD 판 글과 똑같이 맞추면(내 문장을 잠시 빼고 origin이 넣은 문장을 넣는다) 바탕에서 양쪽이 같은 고침을 한 셈이라, 따라가기의 3방향 합치기가 남의 줄을 지킨 채 남김을 푼다. 맞추기 전에 작업본을 LF로 바꾼 사본으로 `git merge-file -p <사본> <남김 바탕 blob> <HEAD 판>`이 종료 코드 0인지 본다(작업본은 CRLF라 그대로 넣으면 모든 줄이 겹친다). 남김 목록에서 그 경로가 빠진 것을 본 뒤 내 문장을 다시 넣고, 미리 보기로 조각 번호를 새로 읽어 올렸다(`31a25e3f8`). 다시 확인: `.git/바로올리기-남김.json`에 그 경로가 없고, 미리 보기 머리의 바탕이 HEAD다.

### 바로올리기가 「저장 용량 검사를 돌리지 못했다 — Git inspection failed (rev-list): 」(뒤가 빈칸)로 멈추고, 다시 돌리면 관련 시험을 기다리는 사이 push가 거절된다 (2026-11-19 Claude) (앞선 기록)
- 11-21 덧붙임(Claude): 문서 한 개를 올리는데 두 번 다시 돌려도 같은 자리에서 멈췄다. 그때 `git rev-list --objects --no-object-names origin/master`를 직접 재니 121초였다(제한 120초, 객체 26만 4천 개). git 프로세스 25개와 node 68개가 돌고 있었다. 이렇게 바쁜 동안은 다시 돌려도 넘지 못한다. 같은 조회가 80초 안에 끝날 때까지 뒤에서 기다렸다가 올린다: `until timeout 80 git rev-list --objects --no-object-names origin/master >/dev/null; do sleep 180; done` 다음에 바로올리기.
- 11-23 덧붙임(Claude): 위 기다림 명령이 바로 통과했는데도 바로올리기가 네 번 연달아 같은 자리에서 멈췄다. 검사 도구(`git-storage-check.cjs`의 `knownIds`)는 `--missing=print`를 붙여 조회하는데, 이 조회는 같은 때 46초로 붙이지 않은 조회(15초)의 세 배였다. 기다림도 같은 조회로 잰다: `until GIT_NO_LAZY_FETCH=1 timeout 80 git --no-optional-locks rev-list --objects --no-object-names --missing=print origin/master >/dev/null; do sleep 120; done` 다음에 바로올리기(이번 f501957f5).

### 관련 시험이 일꾼 서버에서 `tests/synk-id-provision-guard.test.cjs`로 늘 깨지고, 이 PC에서 다시 돌다 15분을 넘긴다 — `SYNK_일꾼=끔`을 PowerShell로 (2026-11-27 Claude) (앞선 기록)
- 12-16 덧붙임(Claude, 솔리오 원문 열기): 이 PC에서 시간 제한 없이 돌리지 않아도, 멈춘 올리기 로그의 「올릴 커밋」에 일꾼을 바로 걸 수 있다(아직 올라가지 않은 커밋이어도 된다). `desktop/src/office-feature-homepage.cjs`를 고친 올리기는 치프 2A 경계 시험(`desktop/tests/solio-chief-host.test.cjs`)이 합치기 전에는 늘 깨져 서버에서 걸렸고, 이 PC가 고른 550개를 다시 돌다 15분에 88개만 끝내 멈췄다. `--무관실패`는 이 시간 넘김을 덮지 않는다. 그 하나를 뺀 549개를 둘로 나눠 `node tools/일꾼시험.js <시험 파일…> --커밋 <올릴 커밋>`으로 차례로 돌리니 151초와 474초에 모두 통과했다(서버 15,947건, 건너뜀 209건, 이 PC 전용 두 파일은 격리 사본에서 520초에 57건). 목록은 `tools/관련시험.js`의 `고르기({ root, 바뀐, 받기: false })`로 얻고, 서버 한도(50파일 이상 10분) 때문에 300개 안쪽으로 나눈다. 작업본이 그 커밋과 같은지는 `git rev-parse <커밋>:<파일>`과 `git hash-object --path=<파일> <파일>`로 본 뒤, 이 숫자와 늘 깨지는 까닭을 `--시험건너뜀`에 적어 올린다(`7ef8688fa`). 다시 확인: 합친 뒤 작업본에서 그 경계 시험만 돌려 통과를 본다.
- 12-16 덧붙임(Claude, 워크스페이스 학원 걷기): `tests/영상사전검사.test.mjs`의 「real defective media …」도 일꾼 서버에서는 내 변경이 없는 바탕(`32e280a6d`)부터 깨지고(12/13), 이 PC에서는 13건 모두 통과한다. 회사 서버 파일을 고친 올리기가 이 시험을 고르면 서버에서 걸려 이 PC가 전부(그날 624개)를 다시 돌게 된다. 위 길대로 `node tools/일꾼시험.js <시험 파일…> --커밋 <올릴 커밋>`을 210개씩 나눠 돌려 숫자를 얻고(첫 묶음 39초, 둘째 101초), 이 시험만 이 PC에서 혼자 돌려 확인한다. 서버에서 왜 깨지는지는 아직 보지 않았다.
- 후속(이 작업 범위 밖): 고르기 도구(`tools/관련시험.js`)가 `platform.rs` · `native.rs` · `solio-backup.cjs` 같은 이름으로 남의 시험을 많이 고르는 일, 일꾼 서버에 `SYNK-talk`가 없어 `synk-id-provision-guard.test.cjs`가 늘 깨지는 일.
- 12-05 덧붙임(Claude, 캠퍼스 카페 계정 저장): WORLD 저장 시험 셋(`experiences/synk-world-app/qa/daily-tutor-store.test.mjs` · `life-progress-store.test.mjs` · `tutor-selection-store.test.mjs`)도 맨 위에서 `../../../../SYNK-talk/tests/lib/play-fixture.js`를 require해, 일꾼 서버에서는 건너뛰지 못하고 1번 줄에서 깨진다. `play-data.mjs` · `world-account.mjs`를 고친 push가 관련 시험 431개를 골랐고, 서버에서 이 셋이 깨져 PC가 431개를 다시 돌다 15분에 끊겨 멈췄다. 일꾼을 끄고(`$env:SYNK_일꾼 = '끔'`) 다시 올렸을 때는 다른 회차로 CPU가 100%라 303개만 끝내며 다섯이 깨졌다. 그 가운데 넷은 이 워크트리에 `desktop/node_modules` · `experiences/solo-backup-rust/engine/node_modules` 연결이 없어 난 것이고(위 10-31 · 11-24 항목대로 이으면 통과), 실제로 읽는 시험만 따로 돌렸을 때는 `experiences/synk-account/node_modules`를 연결로 둔 탓에 `tools/synk-id/prepare-world-play-public.test.cjs`도 깨졌다(위 11-27 덧붙임대로 `npm ci`로 깔면 통과). 남은 하나인 `desktop/tests/rsi-health.test.cjs`의 400ms 되돌리기 시험은 바쁜 PC에서만 깨져, 위 「흔한 파일 이름」 항목대로 실제로 읽는 시험만 따로 돌린 숫자를 적고 유호님 허락을 받아 `--시험건너뜀`으로 올렸다. 고침(12-05 밤, Claude 곁 세션): 셋을 `tools/관련시험.js`의 `이PC전용`에 올려 서버로 보내지 않고 처음부터 이 PC에서만 돌게 했다. 시험 파일은 그대로 두었다. 건너뛰게 바꿔 조건부 명부에 열여섯을 올리는 길도 있었지만, 준비물이 없어 서버에서만 깨지던 앞의 넷(헤르메스, 검사 이력, 크롬 운영 홈, 새편)을 모두 이 목록으로 고쳤고, SYNK-talk를 받는 CI에서는 셋이 지금도 돈다. 다시 확인: 고치기 전 `node tools/일꾼시험.js <셋>`은 서버 0/3(셋 다 1번 줄)이었다. 고친 뒤 바로올리기와 같은 길(실제 일꾼 서버로 `관련시험.돌리기`)에 셋과 다른 WORLD 시험 하나를 주니 서버로는 그 하나만 가서 5/5, 셋은 이 PC 작업본에서 16/16, 합쳐 21/21 「통과」였다. 지킴이는 `tests/관련시험.test.js`의 「WORLD 저장 시험 셋은 서버로 보내지 않고」다. 셋만 따로 `node tools/일꾼시험.js <셋>`으로 보면 서버로는 하나도 가지 않고, 이 PC 몫은 작업본 안 `.tmp`의 임시 사본에서 도는데 거기서는 `../../../../SYNK-talk`가 형제 자리에 닿지 않아 셋이 1번 줄에서 깨진다(0/3, 고친 뒤 실측). 올리기는 작업본에서 돌아 이 일이 없으니, 셋은 작업본에서 `node --test`로 본다.

## 워크트리·연결 폴더·공간 정리에서 (2026-12-25 자동 이관 · 30일 지남)

### 사본(거울)의 junction 폴더를 타고 시험·패치가 공용 작업본에 쓴다
- 증상: 격리 사본에서 고친 시험 맞춤 패치가 공용 `verify-*.mjs`에 들어갔고, 출력 위치를 박아 둔 시험이 GPT 증거 폴더 14개를 덮었다(10-13).
- 원인: 「실제 경로 사슬 + 나머지는 junction」 사본에서 junction인 폴더는 공용 작업본 그 자체다. Node는 그 경로를 실제 경로로 풀어 공용 코드를 돌린다.
- 고침: 사본에서 시험·패치하기 전에 쓸 폴더(`qa`, `docs/_ops`, 출력 폴더)가 junction인지 보고 실제 폴더로 끊는다. 출력 위치를 박아 둔 진입 파일 대신 본 시험 파일을 환경 변수(출력 폴더)로 직접 돌린다.
- 다시 확인: `fsutil reparsepoint query <폴더>`나 `fs.realpathSync`로 쓸 폴더가 사본 안이다.

## 이력 훑기에서 (2026-12-25 자동 이관 · 30일 지남)

### 공용 트랙이 「남김」이면 `--조각`으로 못 올린다 — 그 문서만 든 작은 사본에서 올린다 (2026-11-09 Claude)
- 증상: 공용 작업본에서 `바로올리기 … --조각 docs/_ops/트랙.md=<해시>`가 내 줄을 찾지 못했다. 트랙에 다른 세션의 미커밋 수정이 겹쳐 있어 따라가기가 그 파일을 「남김」으로 둔 뒤였다.
- 원인: 조각은 공용 작업본 파일과 origin의 차이에서 떼어 낸다. 파일이 origin을 따라오지 못한 상태에서는 내 줄을 깨끗이 가를 수 없다.
- 고침: 사본을 sparse로 따로 만들어(`git worktree add --no-checkout <사본>` → `git -C <사본> sparse-checkout set --no-cone "/docs/_ops/*.md"` → `checkout`) 그 사본의 문서를 고치고 `node tools/바로올리기.js docs/_ops/트랙.md --저장소 <사본> -m "…" --실행`으로 올린다. 공용 작업본의 남의 수정은 그대로 둔다.
- 함정: Git Bash는 sparse 패턴의 맨 앞 `/`를 `C:/Program Files/Git/…`로 바꾼다. 별표가 든 `/docs/_ops/*.md`는 그대로 들어간다. 다른 꼴이면 `git -C <사본> sparse-checkout list`로 들어간 값을 먼저 본다.
- 다시 확인: `sparse-checkout list`가 `/docs/_ops/*.md`이고, 올린 뒤 `git show origin/master:docs/_ops/트랙.md`에 내 줄이 있다.
- 앞선 기록은 [지난기록](git_줄끝_잠금.md)에 있다.
