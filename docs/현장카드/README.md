# 현장 지식 카드

거대한 통짜 현장 노트(`docs/현장노트/*.md`)를 AI가 매번 찾아 읽다가 놓치는 문제를 구조적으로 풀기 위해 만든 실행 시점 자동 주입 원장이다(2026-12-01, 영상·브라우저·배포·운영 전 영역).

## 네 가지 운영 원칙

1. **마크다운은 임시 대기실이다.** 기계나 기본값으로 막을 수 있는 함정은 공용 도구와 검사 관문으로 옮기고, 옮긴 즉시 카드의 상태를 `코드승격`으로 내려 평상시 주입에서 뺀다.
2. **찾아 읽게 두지 않고 그 순간 5줄만 꽂아 준다.** `tools/현장주입.js`(Node 도구와 Claude Code `PreToolUse` 훅)와 `tools/lib/현장주입.py`(Python 영상 도구)가 지금 실행하는 단계나 도구에 맞는 `활성` 카드만 최대 5장(1,500자 안쪽) 자동으로 띄운다.
3. **스택이 바뀌면 옛 함정은 자동으로 격리된다.** 원장 머리의 `활성스택`과 `은퇴스택`을 [AI 계정과 크레딧](../AI_계정과_크레딧.md#current-ai-settings)과 맞춘다. 모델이나 도구가 바뀌어 `은퇴스택`으로 내려가면 그 스택에 묶인 카드는 주입에서 즉시 빠진다.
4. **유통기한과 실측으로 낡은 지식을 털어낸다.** 모든 `활성` 카드는 `확인일`과 `유통일`(영상 45일, 운영 영역 60일)을 갖는다. `node tools/현장주입.js 점검`으로 유통기한이 지난 카드, 스택과 어긋난 카드, 30일 이상 한 번도 발동되지 않은 카드, 그리고 비대해진 원본 현장 노트를 한 번에 확인한다.

## 원장 목록

| 영역 | 원장 | 활성 카드 | 연결된 실행 지점 |
|---|---|---|---|
| 영상 제작과 검수 | [영상.json](영상.json) | 26장 (+코드승격 3, 은퇴 1) | `tools/영상기준.js`, `tools/시드림그림.py`, `tools/꾸러미만들기.py`, `tools/플로우영상.js`, `tools/영상관문판.py` + `.claude/workflows/video-gate.js`, `PreToolUse` 훅 |
| 브라우저·SNS·메일·웹 AI | [브라우저.json](브라우저.json) | 16장 (+은퇴 1) | `tools/돌림표.js`, `tools/작업실예약.js` 직접 연결 + `PreToolUse` 훅(`ego-browser`, `aside`, `sns-발행.js`, `카본조사.js`, `dreamina-canvas` 등) |
| 배포·공개·서버·PC 앱 | [배포.json](배포.json) | 14장 (+은퇴 1) | `tools/공개.js`, `tools/deploy-security-check.js` 직접 연결 + `PreToolUse` 훅(`clasp`, `company-release`, `publish-platform-release.cjs` 등) |
| Git·AI CLI·셸·자동 시험 | [운영_도구.json](운영_도구.json) | 19장 (+은퇴 1) | `tools/바로올리기.js`, `tools/검수묶음.mjs` 직접 연결 + `PreToolUse` 훅(`codex`, `agy`, `그록호출.js`, `pwsh`, `node --test`, `playwright` 등; 보호 파일 직접 수정 차단 경고 포함) |

> **만료 자동 점검:** 매일 09:00 KST `tools/아침점검.js`가 `현장주입.점검`을 함께 돌려 오류·스택충돌·유통기한 만료가 1건 이상일 때만 무음 알림에 1줄을 싣는다.

## 쓰는 법

- 현재 단계의 살아있는 카드만 뽑기: `node tools/현장주입.js 뽑기 --단계 시댄스` 또는 `--명령 "node tools/공개.js 올리기"`
- 카드 최신화·스택 충돌·유통기한 점검: `node tools/현장주입.js 점검`
- Claude Code `PreToolUse` 훅 안전 등록(운영 사본 동기화 뒤 실행, 백업 후 `hooks.PreToolUse`만 멱등 추가하며 `autoMode` 불간섭):
  - 미리보기: `node tools/현장주입.js 훅설치`
  - 실제 등록: `node tools/현장주입.js 훅설치 --실행`
- 일시 끄기: 환경변수 `SYNK_FIELD_CARDS=off`. 시험: `node --test tests/현장주입.test.js`.
