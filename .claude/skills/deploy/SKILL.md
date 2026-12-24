---
name: deploy
description: SYNK Apps Script를 고친 작업의 마감으로 검증·커밋·push·clasp 배포·라이브 대조를 끝낸다. 2026-10-21부터 Apps Script를 고친 작업은 검증을 통과하면 묻지 않고 라이브까지 반영한다. 검토·조사만 맡은 작업에는 배포하지 않는다.
---

# SYNK Apps Script 배포

목표는 **이번 배포 대상만** 검증해 GitHub와 Apps Script 라이브를 같은 내용으로 만들고, 실제 반영을 다시 읽어 확인하는 것이다. 현행 공통 기준은 `docs/AI_운영원칙.md`와 루트 `AGENTS.md`다.

## 경계

- Apps Script를 고친 작업은 이 스킬로 라이브까지 마친다. 따로 묻지 않는다(2026-10-21 사용자 확정, [AI 운영 원칙 · 비용과 권한](../../../docs/AI_운영원칙.md#비용과-권한)). 검토·조사만 맡은 작업, 배포물에 남의 미커밋이 섞인 경우, 아래 검증이 실패한 경우에는 배포하지 않는다. 로컬 제작, 커밋·push, 라이브 배포는 서로 다른 상태다.
- `clasp pull`은 작업본을 덮어쓰므로 실행하지 않는다.
- 저장소의 `.claude/hooks/*`는 현재 자동 등록된 보호막이 아니다(옛 `tools/githooks/`는 09-21에 비웠고 10-21에 폴더도 걷었다). `PreToolUse`·Git hook이 명령을 막아 준다고 가정하거나 보고하지 않는다. 아래 실측과 각 명령의 종료코드가 배포 게이트다.
- 신규 결제·인증·서비스 보호 절차가 필요하면 그 행동만 사용자에게 요청한다. 다른 검증과 준비는 계속한다.

## 실행

1. **현재 대상 확정**
   - `git status`와 관련 diff를 읽어 이번 작업의 파일, 다른 작업의 미커밋·스테이징, merge/rebase 여부를 구분한다.
   - 현재 하네스의 네이티브 작업·에이전트 목록과 메시지 기능으로 겹치는 파일만 조율한다. 특정 하네스의 옛 도구 이름을 가정하지 않는다.
   - 라이브 배포는 메인 checkout에서 한다. worktree에서 만든 변경은 승인된 범위만 먼저 통합하고, 다른 worktree나 남의 변경은 건드리지 않는다.

2. **배포 대상 검증**
   - 버전 대상 파일에 `[vNEXT]`가 있으면 검사보다 먼저 `node tools/bump-version.js --desc "한 줄 요약" --종류 <수리|보강|신설>`로 채번한다. 채번이 `Code.js`를 고치므로 아래 검사는 그 뒤에 돌아야 마지막 고침 뒤의 검사가 된다.
   - 루트 Apps Script `.js`에 `node --check`를 실행하고 `appsscript.json`을 JSON으로 파싱한다.
   - `node tools/test-ci.js`와 `node tools/deploy-security-check.js`를 실행한다. 전체 저장소의 기존 실패와 이번 변경 때문에 생긴 실패를 나눠 보고, 이번 변경의 관련 실패나 비밀값 노출은 해결 전 배포하지 않는다.
   - **보안·배포 승인 관문 생략 기간(2026-12-02 최종 확정):** 코드·화면 퀄리티 교차 검수는 [운영 원칙 「검수 판정표」](../../../docs/AI_운영원칙.md#review-rules)대로 유지하되, 라이브 배포 자체를 가로막는 보안 검수·무거운 배포 승인 관문은 생략하고 위 시험과 `deploy-security-check.js` 기본 검사(비밀값·익명 doGet·전역 충돌)를 통과하면 바로 4단계 `--검수없이` 경로로 반영한다.

3. **이력과 GitHub**
   - 2단계에서 채번했으면 `node tools/bump-version.js --check`로 대조한다.
   - 자기 변경만 `node tools/바로올리기.js <경로…> -m "…"`로 origin/master에 올린다(공용 작업본에서는 공용 문서를 `--조각`으로, AGENTS.md 커밋 줄). 먼저 `--실행` 없이 돌려 올라갈 경로·줄을 보고, 그다음 `--실행`을 붙인다. `git push origin HEAD:master`는 남의 미푸시 커밋까지 올리므로 쓰지 않는다. 다른 작업의 stage나 파일을 쓸어 담지 않는다.
   - `node tools/원격ci.js <올린 머리>`로 대상 커밋의 원격 상태를 확인한다. 인자를 빼면 로컬 HEAD를 보므로, 올리기가 커밋을 다시 쌓았으면 출력의 새 커밋(원래 → 새)을 준다. 기존의 관련 없는 적색은 그대로 밝혀 구분하고, 이번 배포 대상의 관련 실패는 라이브 전에 막는다.

4. **라이브 반영과 대조**
   - 메인 checkout에서 배포 파일·설정이 origin/master와 같은지 확인한 뒤, 다음 명령 하나로 반영한다. **기존 고정 deployment ID**를 필수로 준다. ID는 `clasp deployments --json`이나 `node tools/배포판점검.js --라이브`로 확인한다.

     ```powershell
     Set-Location C:\Users\q1212\Documents\SYNK-appsscript
     # 보안·배포 관문 생략 기간(현재 기본):
     node tools/deploy-security-check.js --push --검수없이 "2026-12-02 보안·배포 관문 생략" --deployment "<기존ID>" --description "<설명>"
     # 배포 승인 관문 재개 후:
     # node tools/deploy-security-check.js --push --검수 "<이름·폴더>" --deployment "<기존ID>" --description "<설명>"
     ```

   - 명령은 검수 원문과 최종 소스·후보의 해시, `.claspignore` 명시 범위와 `.clasp.json`의 현재 폴더 rootDir, origin/master 일치, 배포 표면과 임시 runner 배포 잔존을 확인한다. 무관한 HEAD 이동은 허용하지만 검수한 파일·설정·모드가 바뀌면 멈춘다. 다른 작업의 미커밋이 배포 파일에 섞이면 먼저 해결한다.
   - 검증한 바이트를 독립 임시 snapshot에 쓰고 다시 해시를 맞춘 뒤 공식 clasp로 push한다. 이어 불변 버전 N을 만들고, 기존 `배포판점검.라이브대조`로 **그 N의 코드·manifest 전체**를 snapshot과 대조한다. 일치할 때만 기존 ID에 `--versionNumber N`을 지정해 반영하고, 사후 ID의 버전도 N인지 확인한다. 버전 번호 없는 수동 `clasp deploy`나 직접 `clasp push`로 이 경로를 우회하지 않는다.
   - 「되돌려 둔 상태라 반영하지 않았다」로 멈추면 누가 문제를 보고 앞 버전으로 되돌려 둔 것이다. 그 문제를 고친 코드가 origin/master에 들어 있는지 확인한 뒤에만 멈출 때 알려 준 `--되돌림풀기 <버전>`을 같은 명령에 붙인다([되돌리기](../../../docs/_ops/배포와_되돌리기.md#rollback)).
   - 원격 경합이나 대조 실패가 나면 이후 반영을 멈춘다. HEAD push·버전 생성·deployment 갱신 중 어디까지 되었는지 오류의 진행 상태로 보고한다. 필요하면 `node tools/배포판점검.js --라이브`로 실제 라이브 내용을 다시 확인한다. 작업본에 `clasp pull`을 하지 않는다.

## 완료 보고

커밋·push·로컬 검증·원격 CI·라이브 반영·라이브 대조를 각각 구분해 적는다. 이 세션이 할 수 있는데 확인하지 못한 층은 남은 일로 밝힌다. 첫 예약 트리거 실행 시점처럼 시간이 지나야 보이는 것은 「참고」로 적는다 — 참고는 세션 보관을 막지 않는다(AGENTS.md 배포·공개 줄). 자동 훅이 보호했다고 쓰지 않는다.
