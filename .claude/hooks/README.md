# 도구가 함께 쓰는 공용 코드

이 폴더에는 훅이 없다. 옛 훅 셋(`clasp-guard.js`, `credential-guard.js`, `git-scope-guard.js`)은 2026-09-21부터 등록되지 않아 돌지 않았고 2026-12-25에 지웠다. 되찾을 일이 있으면 커밋 `09580c79bb`에서 꺼낸다.

`lib/`는 배포 대상, 형제 저장소, 작업본, 버전 번호, 옛 글자를 다루는 공용 모듈이다. `tools/bump-version.js`, `tools/배포판점검.js`, `tools/계약동기화.js`, `tools/이해대장.js`, `tools/lib/옛글자.js`가 부르므로 자리를 옮기지 않는다.
