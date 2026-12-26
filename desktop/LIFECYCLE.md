# SYNK 플랫폼의 앱 설치·실행 관리

> 현재 릴리스·PC 반영 결과는 [플랫폼 계정·연결 원문](../docs/SYNK_플랫폼_계정과_연결_설계.md)과 [데스크톱 후속 기록](이력.md)을 따른다. 아래 10-14의 0.4.11 공개와 0.4.10 PC 중단은 당시 이력이며 후속 10-15 공개·설치·실계정 재실행으로 갱신됐다. 이 문서의 설치·복구 계약은 유지하되, 이력 안의 ‘현재 PC’를 새 노트북의 재검증 결과로 읽지 않는다.

<a id="platform-update-044"></a>
<a id="platform-update-045"></a>
<a id="platform-update-046"></a>
<a id="platform-update-047"></a>

## 2026-10-14 구현 기준 · Platform 자체 업데이트

**10-14 당시 공통 공개: 0.4.11 / build20261014.8.** Mac 아이콘·Applications 이동 확인과 Windows 세 설치기/자동 업데이트의 10분 NSIS 제한·종료 확인·복구를 적용했다. 계정·userData는 이동·초기화하지 않는다. 이번 작업은 현재 PC를 직접 교체하거나 조작하지 않았으며 [공개 증거와 남은 범위](../docs/_ops/qa/platform-auto-update-20261014/README.md#mac-install-0411)를 따른다.

**PC 후속 상태 · 18:50 KST:** 별도 담당 채팅에서 0.4.11 설치 재시도 전에 사용자의 Esc 중지를 확인했다. 현재 설치는 **0.4.10**이며 0.4.11 적용·실계정 자동 연결·재실행은 미완료다. 두 설치 시도는 모두 파일 교체 전에 중단됐고 기존 기록은 보존됐다. 정상 종료를 위해 바꾼 `closeToTray=false`를 원래 `true`로 복원하는 일도 남았다. 담당 자동화는 일시 중지됐으며, 직접 재개 요청 전에는 앱을 조작하지 않는다. [담당 기록](../docs/_ops/qa/platform-real-account-20261010/README.md).

**이전 수정: 0.4.10 공개·현재 PC 설치 완료.** 실제 0.4.7 시작 업데이트에서 설치 중 창의 `setClosable(false)`가 Windows의 `app.quit()`도 막는 것을 확인했다. 0.4.10은 `before-quit`에서 시작 창의 닫힘을 허용하고, 늦은 상태 알림이 다시 잠그지 않도록 유지한다. 일반적인 설치 중 수동 닫힘 방지·메인 초안 종료 보호·`will-quit` 뒤 인계 순서는 유지한다. 종료 취소·인계 실패·새 시작 창에서는 해당 잠금 정책을 복원한다. 실제 시작 창과 gate/updater, 원문 main 종료 핸들러를 연결한 격리 Electron53개 검사로 정상 시작·초안 취소·인계 실패 후 재시도를 확인했다. 사용자 요청으로 실제 앱 조작을 중단해 최종 실계정 자동 연결·재실행과 향후 실제 자동 업데이트는 미검증이다. ‘닫으면 트레이로’는 검증 중 꺼진 상태로 복원하지 않았다. 공개·설치·기록 보존 및 검증 범위는 [최신 QA](../docs/_ops/qa/platform-auto-update-20261014/README.md#startup-quit-0410)를 따른다. 아래 0.4.7은 당시 공개·설치 이력이다.

**0.4.7 / build 20261014.4의 공개 배포·현재 PC 설치·설치된 updater의 공개 feed 확인을 완료했다.** 동결 `sourceHash`는 `5d52702262a1f68f832b07d63d53cb20a7f3f05e1ebc9ac363038ba37e3971cc`이며, 선행 0.4.6의 자동 업데이트·저장 복구 통합에 사용자가 승인한 내 성향 관련 9개 파일을 추가했다. 최종 관련 시험 125개, Windows 네이티브 25개, Mac arm64/x64 설치 QA 34/37개 및 각 네이티브 흐름 18개가 통과했다. 공개 세 설치파일 전체 바이트·SHA와 현재 PC 75개 파일·ASAR를 대조했고, 설치된 updater가 `current / 0.4.7 / 20261014.4`를 반환했다. [최종 증거와 남은 확인](../docs/_ops/qa/platform-auto-update-20261014/README.md#publication-result)을 따른다. 실제 설치 앱의 기기 기록 저장·정상 종료·재실행 복원·앱 열기·할 일 완료도 담당 증거로 확인했다. 계정 라이브러리는 수동 연결했으며, 물리 Mac 교체·정식 서명·공증은 이 완료 범위에 포함하지 않는다.

**Preview 0.4.4 / build 20261014.1부터 Platform 자체 업데이트와 홈페이지 다운로드가 하나의 공통 릴리스를 따른다.** 고정 feed는 `https://synk.im/desktop/releases/preview.json`, 릴리스 ID는 `platform-preview-<version>`이다. Windows x64·Mac arm64·Mac x64 세 설치파일의 URL·바이트 크기·SHA-256·ASAR SHA-256과 공통 `version`·`buildId`·`sourceHash`를 함께 기록한다. OS별 설치파일이 같은 바이트라는 뜻은 아니다. 홈페이지의 Windows/Mac 선택과 다운로드 안내창의 다시 받기도 이 feed를 따른다. feed 오류 또는 오래된 버전이면 홈페이지에 이미 반영한 정상 링크를 유지한다.

이 절은 Platform 자체 갱신을 다룬다. WORLD·Workspace 등 자식 앱의 승인 목록·설치 API는 별도이며 아래 2026-10-02 이력과 구분한다. 0.4.4의 공개 배포·현재 PC 설치·설치된 updater의 공개 feed 확인을 완료했다. [최종 반영 기록](../docs/_ops/qa/platform-unified-20261014/README.md).

### 사용자가 거치는 단계

다음은 0.4.7에 도입한 시작 전·사용 중 자동 업데이트 흐름이며, 위 0.4.10 종료 수정을 함께 적용한다. 검증 방법과 실제 계정 UI의 확인 범위는 위 QA 기록에서 구분한다.

1. 패키징된 Platform을 실행하면 계정·메인 화면을 만들기 전에 전용 업데이트 창에서 공통 feed를 확인한다. 최신이면 메인을 열고, Windows의 새 버전이 이미 다 받아져 있으면 **파일 검증 → 설치 → 다시 실행**한다. 아직 받지 않았으면 지금 판을 바로 열고 뒤에서 받는다(2026-12-26 바뀜). 트레이에서 숨겨진 앱을 다시 열거나 단축키·두 번째 실행으로 다시 표시할 때도 이 확인을 거친다. 이미 보이는 앱을 다시 선택한 경우에는 현재 작업을 유지한다. **2026-11-17 바뀜(검정 구 1-가):** 시작 창은 앱 창이 기억한 자리와 크기로 테두리 없이 띄우고, 검정 구 하나만 보인다. 새 판을 받을 때는 구가 창보다 크게 다가와 새로 깎인다(웅장한 판). 확인 단계의 인터넷 실패(`UPDATE_NETWORK_FAILED`, `UPDATE_TIMEOUT`)는 실패 장면 없이 지금 버전을 열고, 확인이 4초 안에 답하지 않으면 지금 버전을 먼저 연 뒤 확인은 뒤에서 마저 한다. 그 밖의 실패는 실패 장면을 보인 뒤 8초가 지나면 지금 버전을 저절로 연다(단추에 손을 올리거나 자판을 누르면 멈춘다). 트레이에서 숨겨진 앱을 다시 열거나 단축키 · 두 번째 실행으로 다시 표시할 때는 시작 창을 띄우지 않고 앱 창을 바로 보인 뒤 뒤에서 확인한다. 로그인 때 숨은 채 시작하면 시작 창을 띄우지 않고 뒤에서 확인하며, 실패해도 지금 버전을 숨은 채 열고 그 실패 장면은 다음에 창을 열 때 보인다. 근거는 [1-가 구현 설계](../docs/디자인/플랫폼_클라이언트_검정구_20261116/1-가_구현설계.md) 2절과 5절이다.
2. 현재 OS·CPU의 설치파일을 앱 전용 캐시에 받고 실제 수신량으로 진행률을 표시한다. 0.4.87부터는 feed의 `signature`(Ed25519)를 앱에 박은 공개키(`platform-update.cjs`의 `UPDATE_SIGNING_KEYS`)로 먼저 검증하고, 검증된 feed의 고정 GitHub 릴리스 경로, 응답 크기, SHA-256만 믿는다. 서명이 없거나 맞지 않는 feed는 받지 않는다. 시작 전 feed 확인은 최대 15초이며 실패·오프라인·공간 부족이면 **다시 시도 / 현재 버전 열기**를 제공한다. 정상 업데이트를 건너뛰는 사용자 설정이나 렌더러의 임의 URL·명령 전달 기능은 없다.
3. Windows 자동 설치는 기존 작성 중 작업 보존·정상 종료 확인을 따른다. 사용자가 종료를 취소하면 현재 작업으로 돌아간다. 설치기는 요청한 부모 프로세스의 경로와 등록된 설치 버전을 검사한 뒤 일회성 인계 응답을 보내고, 앱이 정상 종료되기를 기다린다. 실행 중인 앱을 강제로 종료하지 않는다.
4. 설치 전 기존 앱 파일·현재 사용자 설치 등록·바로가기를 보존한다. 새 설치 바이트를 검증하면 자동으로 다시 실행한다. 설치가 실패하면 보존한 파일과 설치 정보를 복구하고 이전 앱을 다시 연다. 복구 시 앱은 인계 토큰·만료·실제 파일 해시를 확인하여 자동 재시도 반복을 막고 재시도 또는 기존 버전 열기를 제공한다. 계정 저장소·작성 기록은 설치 대상에 포함하지 않는다.
5. Mac Preview는 최신 확인·다운로드까지 자동이며, **설치 파일 열기**로 검증한 DMG를 연다. 사용자가 Platform을 종료한 뒤 DMG의 앱을 Applications로 옮겨 교체하고 다시 실행한다. Developer ID 서명·공증은 기존 결정대로 사업자 등록 후 재개한다. 서명 요구를 우회하는 별도 교체 도구는 추가하지 않는다.
6. 메인 사용 중에도 **5분마다** 최신 여부를 확인하고 새 설치파일을 자동 다운로드한다. Windows는 받아 둔 뒤 사람이 앱을 보고 있지 않을 때 같은 작업 보존·정상 종료 확인을 거쳐 설치하고 다시 연다(2026-12-25 바뀜, [받아 둔 새 판으로 바꾸는 때](#update-when-idle)). Mac은 다운로드 완료 후 DMG 수동 교체 안내를 제공한다. 시작 전 검사와 진행 중인 다운로드가 겹치면 하나의 작업을 이어받아 중복 설치하지 않는다. 시작 전 확인 창이 판단을 기다리는 동안에는 주기 확인이 끼어들지 않는다. 종료 취소·설치기 인계 실패·실패 뒤 복구한 릴리스는 해당 실행 중에 반복 자동 설치하지 않으며, 더 새 릴리스는 계속 확인한다. 네트워크·다운로드 실패는 다음 주기에 재시도한다. 명시적인 재시도·앱 재열기는 다시 설치할 수 있다. 설정의 수동 확인·다운로드·설치도 유지한다. **2026-11-17 바뀜(검정 구 1-가):** 「앱 재열기는 다시 설치할 수 있다」는 그대로 지킨다. 다시 열 때 미뤄 둔 판 목록을 비우고 곧바로 뒤에서 확인한다. 다만 숨은 채 시작한 길에서 아직 보이지 않은 실패 장면(되돌림, 넘김 실패)이 있는 첫 다시 열기는 그 장면을 먼저 보이고 그 판을 다시 걸지 않는다. 그 판은 실패 장면의 「다시 시도」로만 다시 건다.
7. 실행된 앱의 버전·build와 설치 바이트를 다시 확인한 결과를 실제 반영 기록으로 남긴다. 격리 시험이나 설치기 호출 성공으로 실제 사용자 설치를 대신 판정하지 않는다.

0.4.6의 저장·복구 통합은 `renderer/member-home.mjs`·`renderer/draft-recovery.mjs`에 한정한다. 읽지 못한 저장 문서는 수정 전 전체 검증을 통과해야 하며, 복구 상태를 읽기 전이나 사용자가 복구본을 선택하기 전에는 해당 복구본을 덮어쓰거나 지우지 않는다. 기존 동의·계정 결합·암호화 저장과 미저장 종료 보호를 사용한다. [승인 해시와 통합 검증](../docs/_ops/qa/platform-auto-update-20261014/README.md#storage-integration-046)을 확인하고, 별도 담당자가 완료한 실제 설치 앱 저장·재실행 검증은 위 QA의 최종 증거를 따른다.

2026-10-14 설계 근거: [VS Code 업데이트 정책](https://code.visualstudio.com/docs/enterprise/updates)의 시작 시 확인과 사용 중 작업 보존을 참고했다. [Electron 자동 업데이트 문서](https://www.electronjs.org/docs/latest/api/auto-updater/)의 Mac 서명 요구에 따라 현재 ad-hoc Preview의 자동 교체는 유보했다. 이는 공식 동작 자료를 확인한 기술 선택이며 사용자 만족도 조사를 수행한 것으로 취급하지 않는다. SYNK에서는 공통 릴리스·검증된 설치파일·기존 초안 종료 보호를 연결한다.

업데이트 API는 Platform의 허용된 창에서만 호출한다. 렌더러가 URL·파일 경로·셸 명령을 정하지 않는다. API가 없는 웹 미리보기에서는 업데이트 카드를 숨긴다. 같은 버전인데 `buildId`가 다르면 `UPDATE_BUILD_MISMATCH`로 거절하며 임의 덮어쓰기를 하지 않는다.

```js
await window.synkDesktop.updateStatus();
await window.synkDesktop.checkForUpdate();
await window.synkDesktop.downloadUpdate();
// 기존 confirmDraftExit로 작성 중 작업을 확인한 뒤에만 호출한다.
await window.synkDesktop.installUpdate();
const unsubscribe = window.synkDesktop.onUpdateChanged(snapshot => {});
```

snapshot은 `{ ok, state, currentVersion, currentBuildId, latestVersion, latestBuildId, progress, code, automatic, waiting, releaseId }`다. `state`는 `disabled`, `idle`, `checking`, `current`, `available`, `downloading`, `ready`, `opening`, `error` 중 하나다. 진행률은 0–100이며 Windows의 `automatic: true`는 시작할 때 받아서 설치하는 중이거나 설치로 넘기는 중이라는 뜻이다. 이때 수동 설치 버튼으로 중복 요청하지 않는다. 사용 중에 뒤에서 받을 때와 받아 둔 뒤에는 `automatic: false`이고, 이때 `installUpdate()`를 부르면 설치 창 없이 바꾸고 다시 여는 길로 간다. `waiting: true`는 Windows에서 새 판을 받아 두고 저절로 바꿀 때를 기다린다는 뜻이다. 화면은 이 값을 보고 업데이트를 재촉하는 대신 앱을 쓰지 않을 때나 끌 때 저절로 바뀐다고 말한다. Mac과, 종료를 취소했거나 설치에 실패해 미뤄 둔 판은 `false`다. 네트워크·무결성·저장 실패는 사용자에게 안전한 문구로 안내한다. Windows 종료 취소는 `UPDATE_EXIT_CANCELLED`와 `automatic: false`로 검증된 `ready` 상태를 유지한다. Mac DMG 열기는 `UPDATE_MANUAL_INSTALL`과 함께 `ready`로 돌아오며 자동 교체를 뜻하지 않는다.

설치기 인계는 일회성 nonce와 일치하는 `SYNK_UPDATE_READY` 응답을 받은 뒤 정상 종료한다. 인계가 거절되면 앱과 트레이를 다시 사용할 수 있다. 복구 인자는 고정 위치의 인계 기록·복구 증거와 현재 실행 파일/실제 ASAR 바이트 해시·10분 만료를 대조한 뒤 한 번만 소비한다. 최신 버전 확인이 성공하면 현재 이하 버전·동일 OS/CPU의 정확한 갱신기 파일명에 해당하는 일반 캐시 파일만 정리하고, 다른 파일·링크·디렉터리·잠긴 파일은 보존한다. 새 판을 다 받았을 때도 그보다 앞선 판의 파일을 같은 규칙으로 정리한다. [검증 증거와 한계](../docs/_ops/qa/platform-auto-update-20261014/README.md).

<a id="update-when-idle"></a>

### 받아 둔 새 판으로 바꾸는 때

2026-12-25에 바꿨다. 그 전에는 5분마다 하는 확인이 새 판을 찾으면 쓰는 중에도 묻지 않고 앱을 닫고 다시 깔았다. 이제 Windows 앱은 새 판을 뒤에서 받아만 두고, 사람이 앱 창을 보고 있는 동안에는 닫지 않는다.

| 바꾸는 때 | 쓰는 사람이 보는 것 |
|---|---|
| 앱 창을 모두 트레이로 숨기고 5분에서 10분이 지났을 때 | 아무것도 뜨지 않는다. 새 판이 숨은 채 켜져 있다 |
| 앱 창을 최소화하고 30분이 지났을 때 | 아무것도 뜨지 않는다. 새 판이 최소화한 채 켜져 있다 |
| 앱을 완전히 종료할 때 | 창과 트레이 그림은 바로 사라지고, 20초쯤 뒤 보이지 않게 바꾼다. 바꾼 앱은 켜 두지 않는다 |
| 다음에 켤 때 | 다 받아 둔 판이면 시작 창에서 바꾸고 연다(위 1번). 덜 받았으면 지금 판을 바로 열고 뒤에서 다시 받는다 |
| 설정에서 「앱 끄고 설치」를 눌렀을 때 | 쓰다 만 글이 있으면 먼저 묻고, 바로 바꾼 뒤 다시 연다 |
| 창을 늘 켜 둘 때 | 받아 둔 지 이틀이 넘으면 새벽 3시에서 6시 사이에, 나흘이 넘으면 아무 때나, 20분 넘게 입력이 없을 때 바꾸고 다시 연다 |

- 통화나 소리가 나는 중이거나 쓰다 만 글이 있으면 때가 되어도 기다린다. 창 상태를 읽지 못했을 때도 기다린다.
- 쓰다 만 글은 `renderer/typed-drafts.mjs`가 앱 창 전체의 입력과 누르기를 보고 알아본다. 친 글이 칸에 남아 있거나, 저장하지 않고 다른 데로 옮겨 방이 기억하고 있을 글이면 「있음」이다. 「추가」나 「더하기」로 목록에 올린 글도 방의 저장 단추가 그 목록을 따로 받으면 그 저장을 누를 때까지 「있음」이다. 저장하거나 보냈거나, 지웠거나, 치기 전 글로 되돌렸으면 「없음」이다. 친 지 하루가 지난 글은 잊는다. 그래야 새 판이 영영 미뤄지지 않는다. 찾기 칸과 비밀번호, 고르는 칸은 세지 않고, 글의 내용은 적어 두거나 밖으로 보내지 않는다. 이 답은 여기와 「앱 끄고 설치」에만 쓴다. 창을 닫거나 앱을 끄는 것은 막지 않는다.
- 직원에게 맡긴 일, 아이디어 회의, 치프에 맡긴 목표처럼 앱을 닫으면 거기서 멈추는 일이 도는 중에도 기다린다. 치프가 사람의 확인을 기다리는 때도 같다. 어떤 일을 보는지는 `src/main.cjs`의 `officeAtWork`에 있다. 3초 안에 답을 듣지 못하면 도는 중으로 본다. 다만 일마다 하루까지만 기다린다. 직원 일과 치프는 마지막으로 움직인 때부터, 나머지는 도는 것을 처음 본 때부터 센다.
- 따로 연 창이나 앱 안에 연 PULSE, Workspace가 남아 있으면 조용히 바꿀 수 없고 설치 창이 앞으로 나온다. 거기서 쓰던 글이 있는지 미리 물을 길도 없다. 그래서 창을 숨겼어도 표의 마지막 줄을 따른다.
- 안 보인 시간은 5분마다 하는 확인으로 잰다. PC가 절전에서 깨어나 확인이 10분 넘게 끊겼으면 처음부터 다시 잰다.
- 더 새 판이 나오면 그 판을 받고 앞 판의 파일을 지운다. 기다린 시간은 처음 미룬 때부터 이어서 센다. 받아 둔 파일이 상했으면 버리고 다음 확인에서 다시 받는다. 인터넷이 잠깐 끊겨도 받아 둔 판은 그대로 둔다.
- 종료할 때 20초를 두는 것은 앱을 끄자마자 PC도 끄는 일이 잦아서다. 그 사이에 앱을 다시 켜면 바꾸지 않고 새로 켜며, 켤 때 바꾼다. 백업 방을 여는 주소(`synk-solio:backup`)나 웹에서 넘긴 견적 주소(`synk-solio:quote`)로 불러도 같다. 꺼지는 앱은 창을 만들지 않고 그 주소를 새로 켜는 앱에 넘긴다. 설치기가 이미 떴으면 옛 앱 대신 설치 창을 앞으로 부르고, 다 바뀐 앱을 창과 함께 연다. 설치기는 다 바꾼 뒤 앱을 다시 켜므로 `PlatformUpdates/quit-after-install.json`에 표시를 남긴다. 켜진 앱은 표시를 한 번 읽고 지운 뒤 창 없이 끝난다. 한 시간이 지난 표시는 쓰지 않는다.
- 사람이 연 적이 없는 실행과, 종료를 취소했거나 설치에 실패한 판은 끌 때 바꾸지 않는다. 앱을 끄지 않고 PC를 바로 끄면 Windows가 앱에 끝낼 차례를 주지 않으므로 다음에 켤 때 바꾼다.

기다리는 시간은 `src/platform-update.cjs`의 `REST`에, 창 상태를 읽는 일은 `src/main.cjs`의 `updatePresence`에, 쓰다 만 글을 알아보는 일은 `renderer/typed-drafts.mjs`에 있다. 시험은 `tests/platform-update.test.cjs`와 `tests/typed-drafts.test.mjs`다. 이 동작은 이 코드를 담은 판이 깔린 뒤 그다음 판부터 보인다. 설치한 앱에서 실제로 바뀌는 것은 정기 판을 낼 때 확인한다.

<a id="windows-tray-first-open"></a>

### Windows 트레이에서 처음 열 때

Windows 로그인 때 「트레이로 시작」을 켰으면 계정 갱신, 알림, 업데이트와 단축키를 먼저 시작한다. 트레이 아이콘, 단축키 또는 앱 바로가기로 열면 그때 주 창을 하나 만든다. 열린 창을 닫아 트레이로 보내면 같은 창을 다시 쓴다.

첫 창을 열기 전 트레이 메뉴에는 「솔리오 열기」와 「완전히 종료」가 있다. Workspace 같은 즐겨찾기와 최근 앱 바로가기는 첫 창에서 계정과 설치 목록을 불러온 뒤 나타난다. 창 제목과 트레이 글은 2026-12-25부터 「솔리오」다. 소스에서 바로 켠 앱은 트레이 글 뒤에 「(소스 실행)」이 붙어 설치한 앱과 헷갈리지 않는다. 바로가기, 설치 폴더, `productName`, `appId`는 깔린 앱의 업데이트가 이어지도록 옛 이름을 그대로 쓴다.

2026-11-20 Windows 기본 설치판이 트레이에서 0.4.97에서 [공식 0.4.98](https://github.com/unmet23-lab/synk-policy/releases/tag/platform-preview-0.4.98)로 업데이트됐다. 같은 PC와 설치 경로에서 판마다 새 시험 프로필을 사용했고, 해당 판의 서명된 업데이트 응답을 확인한 뒤 시간을 쟀다. 8초 값은 세 번 실행한 중앙값이고 2분 값은 한 번 실행한 결과다. 각 실행에서 Windows가 집계한 앱과 자식 프로세스의 전용 메모리를 0.5초 간격으로 아홉 번 읽었다.

| 창을 열기 전 대기 시간 | 0.4.97 전용 상주 RAM | 0.4.98 전용 상주 RAM | 줄어든 RAM | 전용 커밋 0.4.97 → 0.4.98 |
|---|---:|---:|---:|---:|
| 8초 | 391.8 MiB | 55.1 MiB | 336.7 MiB (85.9%) | 477.6 → 126.6 MiB |
| 2분 | 318.3 MiB | 54.7 MiB | 263.6 MiB (82.8%) | 402.4 → 125.6 MiB |

평소 쓰는 프로필에서는 공개 직전까지 약 20시간 실행 중이던 구판이 전용 상주 RAM 91.3 MiB와 전용 커밋 439.4 MiB를 썼다. 새 판은 트레이로 돌아온 뒤 10분에 각각 79.9 MiB와 155.9 MiB를 썼다. 프로세스는 4개에서 3개로 줄었고, 새 판에서는 화면 렌더러가 없었다. Windows에서 업데이트 도중과 직후에 수집한 전면 창 표본 2,542개에서 SYNK 앱과 설치기가 전면에 나온 횟수는 0회였다.

업데이트된 기본 설치 파일을 별도 시험 프로필에서 열어 트레이를 연달아 눌러도 주 창이 하나만 생기는지 확인했다. 첫 화면이 로드됐고, 창을 닫아 트레이로 보냈다가 다시 열면 같은 창을 사용했다.

2026-11-19 같은 PC에서 업데이트 서버 연결이 끊긴 조건으로 세 설치판을 비교했다. 각 판을 새 시험 프로필로 세 번 실행했다. 트레이가 뜨고 업데이트 확인이 끝난 뒤 8초를 기다려 0.5초 간격으로 9번씩 Windows에서 앱과 자식 프로세스의 메모리를 읽었다. 표는 실행별 중앙값 세 개의 중앙값이다.

| 설치판 | 전용 상주 RAM | 전용 커밋 | 주 창 | 프로세스 |
|---|---:|---:|---:|---:|
| 기존 공개판 0.4.97 | 351.9 MiB | 437.8 MiB | 1 | 4 |
| 개선판과 같은 소스에서 창을 미리 만드는 대조판 | 379.3 MiB | 465.6 MiB | 1 | 4 |
| 처음 열 때 창을 만드는 개선판 | 53.3 MiB | 124.9 MiB | 0 | 3 |

대조판과 개선판은 별도 Windows 설치 항목에 등록한 뒤 각 설치 파일 75개의 바이트를 빌드 결과와 대조했다. 트레이에서 2분 대기한 별도 측정에서도 기존 공개판은 298.2 MiB, 개선판은 50.0 MiB를 썼다.

작업 화면과 분리한 Windows 데스크톱에서 주 창을 실제로 열고 닫았다. 개선판의 첫 화면은 세 번의 중앙값으로 0.92초에 표시됐다. 아이콘을 연달아 눌러도 한 창만 열렸다. 첫 화면이 뜬 뒤 1초 만에 닫고 8초 뒤 잰 전용 상주 RAM은 기존 공개판 362.5 MiB, 개선판 406.1 MiB였다. 30초 동안 열어 두었다 닫고 1분 뒤에는 기존 공개판 305.7 MiB, 개선판 296.4 MiB였다(각 1회). 한 번 열었던 창은 트레이에 보존된다.

<a id="windows-tray-after-close"></a>

### Windows 창을 다시 트레이로 닫았을 때

Windows x64에서 사용한 창을 트레이로 닫으면 같은 창과 작성 중인 입력을 보관한다. 창이 30초 동안 계속 숨어 있으면 Windows에 앱이 당장 사용하지 않는 페이지를 RAM에서 회수해 달라고 요청한다. 그 전에 다시 열면 예약을 취소한다. 다른 창이 보이거나 소리 재생, 화면 캡처, 업데이트 설치 또는 종료가 진행 중이면 회수를 건너뛴다.

0.4.99 기본 설치판에서는 별도 회수 프로그램이 네 번 중 세 번 제한 시간을 넘겼다. 0.4.100에서는 앱 안의 Rust 모듈이 자식 프로세스부터 하나씩 처리한다. 프로세스마다 창과 앱 상태를 다시 확인하며, 다시 열면 남은 회수를 취소한다. [Windows 모듈과 재빌드 방법](windows-tray-memory/README.md)

창을 한 번 연 뒤 트레이로 닫은 기본 설치판에서, 앱 전체가 쓰는 전용 물리 RAM을 비교했다. 같은 Windows PC에서 각 판마다 새 시험 프로필을 사용했다. 각 시점의 값은 0.5초 간격 표본 아홉 개의 중앙값을 구한 뒤 독립 실행 사이의 중앙값을 낸 결과다.

| 닫은 뒤 | 0.4.98 | 0.4.99 | 0.4.100 | 0.4.98 대비 감소 |
|---|---:|---:|---:|---:|
| 1분 | 297.4 MiB | 284.4 MiB | 14.1 MiB | 95.3% |
| 2분 | 293.0 MiB | 283.5 MiB | 21.3 MiB | 92.7% |
| 5분 | 293.3 MiB | 322.8 MiB | 38.6 MiB | 86.8% |

1분과 2분은 각 판에서 3회, 5분은 각 판에서 1회 측정했다. 0.4.100에서 완료한 3회 모두 같은 창과 입력이 복원됐다. 트레이에서 누른 뒤 다시 그린 시간의 중앙값은 90ms였다.

별도 시험 화면을 여는 단계에서 1회 측정을 시작하지 못했다. 이 시도에서는 창을 닫기 전이라 대기 RAM 표본이 없었다.

평소 쓰는 설치판은 0.4.99에서 0.4.100으로 자동 업데이트됐다. 설치된 파일 75개와 패키지에 든 원천 파일 239개가 공식 빌드와 일치했다. 업데이트 중 전면 창 표본 748개에서 앱이나 설치기가 앞에 나온 경우는 없었다. [공식 릴리스](https://github.com/unmet23-lab/synk-policy/releases/tag/platform-preview-0.4.100) · [공식 빌드와 시험](https://github.com/unmet23-lab/synk-policy/actions/runs/44620787892)

### 화면은 검정 구 얼굴 하나 · 0.5.0

0.5.0부터 Platform 창의 화면은 검정 구 얼굴과, 내 계정 방의 마을 기록 · 연습 기록 내려받기가 여는 옛 내 계정 하나다. 옛 런처의 보기 일곱(내 홈, 라이브러리, 솔리오, 회원 혜택, 맞춤 정보, 설치 · 업데이트, 설정)과 그 모듈 · 그림은 거뒀다. 웹 계정 화면이 가져다 쓰는 렌더러 파일은 남는다. 설계는 [PC 0.5.0 설계](../docs/디자인/플랫폼_클라이언트_검정구_20261116/PC0500_설계.md) 4절이다.

- 트레이 메뉴의 「SYNK Workspace」 줄은 본체가 로그인 값, 계정 권한, 설치 확인으로 만든다. 누르면 본체가 Platform 창 없이 Workspace를 띄우고, 띄울 수 없으면 Platform 창을 연다(설계 1절).
- 쓰던 글을 지키던 편집기가 없어졌으므로 본체는 켤 때마다 `DraftRecovery` 폴더를 지운다.
- Platform 안에서 Workspace를 설치하거나 업데이트하는 화면은 없다. Workspace는 synk.im에서 받는다.

### 계정 라이브러리 자동 연결 · 0.4.9

설치형 Platform은 기존 로그인의 검증이 끝나면 계정 라이브러리를 자동으로 시작한다. 앱을 닫고 다시 실행하거나 업데이트 후 재실행해도 같은 흐름을 사용한다. `launcher.setAuth`는 검증된 계정 주인이 있을 때 `mountPlatformLibrary.connect()`를 호출하며, 연결 중·연결 완료 상태의 중복 호출은 기존 연결을 유지한다. 이후 계정 변경·재검증은 이미 연결한 어댑터의 구독이 처리한다.

시작 시 동작은 기존 계정 기록을 읽는 것이다. 별도 OAuth, 저장 동의 변경, 기기 기록 가져오기, 복구본 자동 선택은 수행하지 않는다. 저장이 꺼진 계정은 기존의 **계정 저장 켜기** 선택을 유지한다. 계정 확인이 실패하면 기존 연결 재시도를 제공하고, 같은 계정의 재검증 과정에서 작성 중인 입력을 다시 불러온 원격 문서로 덮어쓰지 않는다. 웹의 연결 시작 방식은 유지한다.

라이브러리 조회 중의 즐겨찾기·정렬·성공한 앱 실행 기록은 `ready()`로 조회 완료를 기다린 뒤 입력 순서대로 적용한다. 앱 실행 자체는 기다리지 않는다. 각 동작은 요청 당시 계정 세대를 대조하며 로그아웃·계정 변경 뒤 다른 계정으로 넘기지 않는다. 이 동작이 끝나기 전에는 종료·업데이트·로그아웃을 안내와 함께 보류하며, 완료 후 다시 진행할 수 있다. 정상 조회에서 저장 동의가 꺼져 있으면 기기 기록만 변경하고, 첫 조회 실패에는 안내한다. 이미 불러온 문서는 기존 오프라인 임시 저장을 유지한다.

0.4.9는 0.4.7 동결 원문에서 `renderer/launcher.mjs`·`renderer/platform-continuity.mjs` 두 파일만 반영한다. 원문은 `experiences/synk-account/src/platform-library-view.mjs`이며 `tools/build-platform-continuity.cjs`로 생성물을 일치시킨다. 0.4.8은 지연 조회 중 사용자 동작 유실을 발견한 미공개 후보로 보존한다. 새 버전의 공개·설치·실제 계정 검증 여부는 [통합 QA 기록](../docs/_ops/qa/platform-auto-update-20261014/README.md)에서 따로 확인한다.

### 변경하지 않을 배포 기준

- **PC의 설치된 ASAR를 직접 패치하지 않는다.** 홈페이지와 같은 검증된 설치파일로 갱신한다. 기존 PC 패치 기록은 과거 이력이며 신규 배포 절차로 재사용하지 않는다.
- **공개 버전은 불변이다.** 같은 버전·파일명에 다른 바이트를 올리지 않는다. 원문·설치기 변경은 새 버전과 새 build ID로 동결한다. 실패한 게시를 재개할 때만 정확히 같은 manifest와 산출물을 재사용한다.
- **세 대상이 모두 준비되어야 feed를 전진시킨다.** 어느 한 빌드나 QA가 실패하면 기존 공개 feed와 홈페이지 링크를 유지한다. 서로 다른 동결 원문의 빌드 결과를 합치지 않는다.
- Windows 정식 코드 서명과 Mac Developer ID·공증은 사업자 등록 후 재개한다. 현재 Windows는 미서명, Mac은 ad-hoc 서명 Preview다. 해시 검증은 공급 파일 무결성 확인이며 게시자 서명이나 공증을 대신하지 않는다.
- **자동 업데이트 feed 서명(2026-11-11, 0.4.87부터):** 게시하는 PC가 `publish-platform-release.cjs`에서 운영 키로 feed에 서명하고, 앱에 박힌 키로 검증되지 않으면 게시를 멈춘다. 서명 키는 공개 저장소·Actions·동결 폴더에 넣지 않는다(키와 바꾸는 법은 게시 PC의 `~/SYNK_보안/pc-update-signing/README.md`, 도구 `desktop/tools/update-signing.cjs`). 0.4.86 이하 앱은 서명 칸을 모르는 채 0.4.87을 받고, 0.4.87부터는 서명된 feed만 받는다.

<a id="platform-release-reproduction"></a>

### 공통 릴리스 재현 · freeze → 세 빌드와 QA → assemble → publish

아래 명령은 담당 저장소 루트에서 실행하는 형태다. `<새 작업 폴더>`·`<공개 저장소 checkout>`은 실제 새 경로로 바꾼다. 기존 동결 폴더·빌드 출력·조립한 manifest는 덮어쓰지 않는다. 같은 소스로 다시 빌드해도 설치파일의 바이트까지 같다고 가정하지 않으며, 이미 공개한 파일은 재빌드본으로 바꾸지 않는다.

회원 혜택을 포함하는 다음 릴리스는 [10-18 원천·동결 포함 조건](../docs/SYNK_플랫폼_계정과_연결_설계.md#member-benefits-next-release-20261018)을 먼저 확인한다. 웹 공개 문구·포스터와 PC 혜택 세 커밋을 새 동결 원천 및 실제 ASAR에서 대조한다.

1. **정의와 동결.** 검토한 `release-definition.json`에 `schemaVersion: 1`, `product: platform`, `channel: preview`, 새 `version`, `releaseId`, `buildId`, 고정 `manifestUrl`, 세 대상의 기준 설치파일 URL·크기·해시를 적는다. Windows 기준 설치파일에는 내장 `backendSHA256`도 필요하다. 승인한 자식 앱 구버전 실행을 보존할 때만 검증된 `additionalLegacyPins`를 넣는다. 이번 원본은 [0.4.4 정의](../.tmp/platform-unified-20261014/release-definition.json)다. `freeze-platform-release.cjs`가 `src`·`renderer`·`assets`를 복사하고 파일 목록·해시·공통 `sourceHash`를 기록한다.

0.4.11처럼 하위 앱의 공통 변경도 반영할 때는 `refreshBundledClients: {version: <같은 새 버전>}`을 넣는다. `build-child-release.cjs`는 승인된 기존 WORLD·워크스페이스 ASAR에서 시작해 위치 확인 코드·Mac 아이콘·버전 메타데이터만 이식한다. 워크스페이스에는 「저장하지 않은 작업」 확인(`apply-child-exit-guard-overlay.cjs` — 진입 파일 두 줄과 `src/draft-exit.cjs`, 2026-10-31)도 얹는다. 그래서 `desktop/src`를 고쳐도 하위 앱 창에는 이 얹기에 든 것만 실린다. 다른 원문과 Windows ICO는 바이트 대조하고, Windows 하위 설치기에도 같은 Signal 엔진을 컴파일한다. 새 설치파일·실행 파일·ASAR pin을 부모에 넣되 이미 설치된 구버전의 승인 pin도 유지한다.

2026-12-18부터 플랫폼은 하위 앱 설치 파일을 싣지 않는다. Workspace(11-23)에 이어 WORLD도 거둬(결정 12-18) `build-platform-release.cjs`의 `BUNDLED_CHILDREN`이 비었고, 바탕 설치본의 두 앱 줄은 실행 정보의 판 목록에서 모두 빠진다. 그래서 정의에 `refreshBundledClients`를 넣지 않는다(넣어도 다시 지을 하위 앱이 없어 아무 일도 하지 않는다). 판 원천 가지(`pc-release`)로 짓는 판은 `unified/tools`의 `build-platform-release.cjs`와 `mac-icon-native-qa.cjs`가 이 판이어야 하고, 맥 실기 확인(가지의 `qa/run-macos-qa.cjs`, `qa/native-smoke.cjs`)도 플랫폼 꾸러미 하나만 보는 판(가지 `67dfa6d`, PC 0.6.8)이어야 맥 빌드가 통과한다.

```powershell
$releaseWork = '<새 작업 폴더>'
node desktop/tools/freeze-platform-release.cjs --source=desktop "--out=$releaseWork/frozen" "--definition=$releaseWork/release-definition.json"
node --test desktop/tests/platform-update.test.cjs desktop/tests/release-pipeline.test.cjs desktop/tests/assemble-platform-release.test.cjs desktop/tests/platform-publication.test.cjs
```

2. **세 대상 빌드와 별도 QA.** 하나의 동결 폴더와 그에 맞는 도구·자산을 각 대상 빌드 환경에 바이트 그대로 전달한다. Git을 거치면 동결 `source/**`의 줄바꿈 변환을 막는 `-text` 속성을 둔다. 빌더는 대상과 같은 OS·Node CPU 아키텍처를 요구하고, Electron 44.10.0·electron-builder 26.15.3을 사용한다. 기준 파일과 자식 설치파일의 승인 해시, 전달할 ASAR의 구성·내용·메타데이터를 검증한다. 서명 자격증명을 Preview 빌드에 넣지 않는다.

```powershell
# Windows x64: desktop의 고정 의존성 설치가 끝난 환경. pwsh는 PowerShell 7 실행 경로.
node desktop/tools/build-platform-release.cjs "--release=$releaseWork/frozen" "--out=$releaseWork/win32-x64" --builder=desktop --platform=win32 --arch=x64 --signal=desktop/installer --powershell=pwsh
```

Windows 빌드 후 `dist/win-unpacked/SYNKPlatformPreview.exe --synk-smoke`를 새 격리 `APPDATA`·`LOCALAPPDATA`·`TEMP`·`TMP` 환경에서 실행한다. `SYNK_SMOKE`의 packaged·버전·화면 준비·네트워크/콘솔 오류 0·DPAPI 저장/복원/제거를 확인한다. 빌드 성공만으로 이 smoke가 실행된 것으로 보지 않는다. 이번 실행 원형은 [Windows 격리 시험](../.tmp/platform-unified-20261014/verify-windows-native.cjs)이다.

Windows 릴리스 빌더는 Signal 하위 프로세스의 종료 코드뿐 아니라 `windows-signal-package.json`의 최종 성공을 확인한다. 릴리스 ID의 버전·설치파일명, 설치파일과 backend의 크기/SHA, 설치 명세, 고정 payload pin·개수·실제 파일 목록이 모두 일치해야 `build-report.json`을 생성한다. EXE만 남고 성공 보고서가 없거나 payload가 바뀐 빌드는 게시 입력으로 사용하지 않는다.

세 대상은 이 저장소의 `.github/workflows/desktop-platform-unified.yml`이 짓는다(2026-12-18부터. 그 전에는 홈페이지 저장소 `unmet23-lab/synk-policy`의 `.github/desktop-preview`와 같은 이름 흐름이 지었다). 앞 판의 동결 원문·빌드 도구·설치기·DMG 자산은 이 저장소의 `pc-release` 가지에 있고, 그 가지에는 작업 흐름 파일이 없어 올려도 CI가 뜨지 않는다. 새 동결 폴더의 `release-input.json`과 `source/`를 그 가지 사본의 `unified/`에 바꿔 넣어 커밋하고 push한 뒤, 그 커밋을 `source`로 흐름을 부른다. arm64는 `macos-15`, x64는 `macos-15-intel`에서 실행하며 Intel 그래픽 로더 준비를 유지한다. Windows는 `windows-latest`다. 메일 발송 OAuth 앱 설정(`SYNK_MAIL_SEND_*` 비밀값)이 없으면 시험 빌드(`test_only`)가 아닌 한 첫 단계에서 멈춘다. 저장소가 비공개면 저장소 변수 `SYNK_PC_BUILD=on`일 때만 돈다.

```sh
git clone --depth 1 --branch pc-release --single-branch https://github.com/unmet23-lab/synk-appsscript.git "$releaseWork/pc"
rm -rf "$releaseWork/pc/unified/source" && cp -r "$releaseWork/frozen/source" "$releaseWork/pc/unified/source" && cp "$releaseWork/frozen/release-input.json" "$releaseWork/pc/unified/"
git -C "$releaseWork/pc" add -A unified && git -C "$releaseWork/pc" commit -m "Platform <판> 동결 원천" && git -C "$releaseWork/pc" push origin HEAD:pc-release
gh workflow run desktop-platform-unified.yml -R unmet23-lab/synk-appsscript --ref master -f targets=all -f source=$(git -C "$releaseWork/pc" rev-parse HEAD)
# 끝나면 대상마다 설치 파일과 빌드 보고서를 받는다(대상: win32-x64, arm64, x64)
gh run download <실행 번호> -R unmet23-lab/synk-appsscript -n platform-unified-<대상> -D "$releaseWork/build/<대상>"
```

흐름의 각 runner는 `pc-release` 커밋의 뿌리에서 아래처럼 짓는다. `unified`는 동일 동결 원문·도구·DMG 자산이다.

```sh
# 각 runner에서 ARCH=arm64 또는 ARCH=x64. workflow가 고정 의존성과 Electron을 먼저 준비한다.
node unified/tools/build-platform-release.cjs --release=unified --out=unified-out/$ARCH --builder=. --platform=darwin --arch=$ARCH --background=unified/mac-dmg/background.png
node qa/run-macos-qa.cjs --arch=$ARCH --scope=platform --manifest=unified-out/$ARCH/mac-package-$ARCH.json
```

Mac은 ad-hoc 서명·CPU·읽기 전용 DMG의 ASAR·Applications 링크와 네이티브 QA를 확인한다. 각 빌드의 `build-report.json`, `artifact.json`, 설치파일 및 QA 결과를 보존한다. 흐름은 검사를 통과한 설치 파일과 보고서를 실행 artifact(`platform-unified-<대상>`, 14일)로만 남기고 릴리스에는 손대지 않는다. 공개 feed 전환은 아래 4단계의 게시 PC가 한다.

공통 workflow는 Windows도 `windows-latest`에서 같은 동결 입력으로 빌드한다. 설치 엔진의 별도 GUID 시험과 실제 packaged 시작 화면·updater 검사를 통과한 파일만 draft에 올린다. Mac은 기본 QA 뒤 `mac-application-location-native-qa.cjs`로 실제 이동·자동 재실행·교체 거절과 합성 기록 보존을 확인하고, `mac-icon-native-qa.cjs`로 Finder·Dock·세 DMG의 밝은/어두운 화면을 캡처한다. 이 CI 도구는 임시 runner에서만 쓰며 사용자 PC의 앱이나 계정으로 시험하지 않는다.

3. **manifest 조립.** 세 보고서와 sidecar의 버전·build·동결 원문 해시, 설치파일의 크기·해시를 다시 대조한다. 예시는 세 설치파일을 `$releaseWork/installers`에 모은 경우다. 빌드 흐름의 artifact를 위처럼 받았다면 보고서는 `$releaseWork/build/<대상>/build-report.json`이고 설치 파일은 그 옆 `dist/`(Mac)나 `signal/`(Windows)에 있어 `--artifact-root` 없이도 찾는다. 4단계의 `installers` 폴더에는 그 세 파일을 복사해 모은다. 로컬에 없는 파일은 `--remote-assets=<GitHub assets JSON>`으로 실제 업로드 크기·digest를 검증할 수 있다. 이 도구는 업로드·설치·공개 feed 교체를 수행하지 않는다.

```powershell
node desktop/tools/assemble-platform-release.cjs "--release=$releaseWork/frozen" "--report=$releaseWork/win32-x64/build-report.json" "--report=$releaseWork/darwin-arm64/build-report.json" "--report=$releaseWork/darwin-x64/build-report.json" "--artifact-root=$releaseWork/installers" "--out=$releaseWork/preview.json"
```

4. **공통 게시.** `publish-platform-release.cjs`만으로 release와 홈페이지·feed를 전진시킨다. 별도 깨끗한 공개 checkout이 `origin/main`과 일치해야 한다. `--apply`가 없으면 사전 검증만 한다. 검증된 설치파일을 draft에 이미 올렸고 로컬에 두지 않은 경우 `--remote-artifacts`를 함께 쓴다. 세 대상 모두 이 방식을 쓸 수 있으며 실제 공개 다운로드의 전체 바이트와 SHA도 확인한다. `--website`는 게시 후 홈페이지 원문 저장소의 `desktop/releases/preview.json`도 동기화한다. `site-v10` 빌드는 이 파일과 같은 `desktop-release.js`를 사용한다. 홈 소식 줄(#now)의 PC 앱 줄은 판 번호와 함께 날짜를 판을 낸 날(`publishedAt`의 서울 날짜)로 바꾸고 맨 앞(그날보다 늦은 소식이 있으면 그 뒤)으로 옮기며, 펼친 셋 · 「지난 소식 N」 모양은 그대로 둔다. 바닥 기준일(site-v10 15쪽)이 그날보다 앞서면 그날로 올린다. 원고도 같은 날을 따른다(`site-v10/platform-release.mjs`의 `platformReleaseDay` · `footerDate`, 2026-11-08). 이 쪽 고침은 release를 공개로 돌리기 전에 미리 만들어 보아, 쪽 모양이 안 맞으면 그 자리에서 멈춘다.

```powershell
$publicCheckout = '<공개 저장소 checkout>'
$websiteSource = '<SYNK-website 원문 경로>'
node desktop/tools/publish-platform-release.cjs "--manifest=$releaseWork/preview.json" "--artifacts=$releaseWork/installers" "--public=$publicCheckout" "--client=$websiteSource/site-v10/desktop-release.js" "--website=$websiteSource"
# 승인된 공개 범위에서 위와 같은 인자에 --apply를 추가해 게시한다.
```

게시 도구는 먼저 `--manifest`를 운영 키(기본 `~/SYNK_보안/pc-update-signing/operating-private.pem`, 다른 키는 `--signing-key=<pem>`)로 서명하고 앱에 박힌 키로 다시 검증한다. 공개 checkout은 사이트 경로만 꺼낸 희소 checkout으로 만들고, 게시 도구는 그 폴더에서 프로그램을 찾지 않으며(git은 `-C`, 하위 프로세스는 도구 폴더에서 · `NoDefaultCurrentDirectoryInExePath`) 그 안의 링크를 따라 읽거나 쓰지 않는다. 서명은 결정적이라 `--apply` 재개 때 같은 feed가 나온다. draft의 기존 자산을 덮어쓰지 않고 일치 여부를 확인한다. 세 공개 다운로드의 실제 바이트를 검증한 뒤 홈페이지 링크·버전 문구·질문 데이터의 캐시 해시·feed·클라이언트 스크립트를 함께 커밋하고 push한다. 업로드 실패 시 기존 feed를 유지한다. 커밋 뒤 push 실패 시에는 산출물 폴더의 `publication.json`과 동일한 manifest·checkout을 보존하고 같은 명령으로 재개한다. 다른 사람이 공개 원문을 바꿨으면 먼저 대조하며 그 변경을 덮어쓰지 않는다. push 성공 후에도 Pages 배포와 공개 homepage/feed/파일 대조를 별도로 확인하고, 현재 PC는 같은 설치파일로 갱신한 뒤 버전·설치 바이트를 확인한다.

판을 공개한 날에는 솔리오 소개 쪽(`https://synk.im/shift/solio/`)의 앱 사진 35장도 그 판으로 다시 찍어 바꾼다. 찍는 순서와 대본은 비공개 보관함의 「소개 앱 그림 대본」에 있다.

## 2026-10-02 이력 · 자식 앱의 로컬 설치파일 준비

아래 내용의 “현재”와 미연결 항목은 당시 자식 앱 설치 관리의 범위를 뜻한다. Platform 자체의 공통 공개 feed·업데이트·신규 릴리스 정책은 위 2026-10-14 절을 따른다.

2026-10-02. 플랫폼은 WORLD·사내 메신저를 별도 클라이언트로 관리한다. 현재 배포 원천은 **실제로 생성하고 SHA-256을 확인한 로컬 개발 설치 파일**이다. 공개 다운로드·자동 업데이트 서버는 연결하지 않았다.

## 실제 동작

1. 고정 OS 설치 경로에서 각 앱의 메타데이터, 실행 파일, ASAR를 찾는다. 앱 ID·제품·개발/정식 모드·운영체제·CPU·버전과 승인 해시가 모두 일치해야 실행할 수 있다.
2. 설치 파일 준비를 누르면 승인 목록의 로컬 설치 파일을 앱 전용 임시 디렉터리로 복사한다. 실제 읽고 쓴 바이트로 진행률을 표시하고 SHA-256을 확인한다. 이 단계는 네트워크 다운로드가 아니다.
3. 준비 중에는 취소할 수 있다. 취소·실패한 파일은 정리하고 설치 가능 상태로 표시하지 않는다.
4. 사용자가 별도의 **설치 프로그램 열기**를 눌렀을 때 다시 파일 크기·경로·해시를 확인한 다음 OS로 연다. 준비 직후 자동 실행하지 않는다. 설치 프로그램을 열었다는 사실을 설치 완료로 기록하지 않는다.
5. 설치 후 새로 확인하면 고정 설치 경로를 검사한다. 구버전도 승인 해시가 있으면 실행할 수 있고, 더 높은 승인 버전이 있을 때 업데이트 가능 상태를 표시한다. 업데이트 버튼도 같은 준비·명시적 실행 단계를 거친다.

WORLD·메신저는 플랫폼의 실행·설치 API를 사용할 수 없다. 실행과 설치에는 고정 앱 ID만 받으며, 렌더러가 경로·셸 명령·다운로드 URL을 지정할 수 없다.

## 브리지

```js
await window.synkDesktop.getClients();
await window.synkDesktop.launch('world');
await window.synkDesktop.prepareClient('world');
await window.synkDesktop.cancelPreparation('world');
await window.synkDesktop.openInstaller('world');
const unsubscribe = window.synkDesktop.onClientsChanged(clients => {});
```

`getClients()`의 항목은 기존 `id`, `name`, `status`, `canLaunch`, `reason`, `version`과 함께 `latestVersion`, `updateAvailable`, `installer`를 제공한다. `installer`는 다음 정보를 가진다.

| 필드 | 의미 |
| --- | --- |
| `status` | `unavailable`, `idle`, `preparing`, `ready`, `opening`, `installer-opened`, `cancelled`, `error` |
| `source` | 제공된 경우 `local-development`; 공개 서버 다운로드라는 뜻이 아니다 |
| `version` | 현재 제공하는 설치 파일 버전 |
| `progress` | 실제 복사 진행률 0–99, 해시 검사까지 성공하면 100 |
| `transferredBytes`, `totalBytes` | 실제 복사한 바이트와 승인한 파일 크기 |
| `canPrepare`, `canOpen` | 해당 시점에 허용하는 동작 |
| `error` | 파일 없음·변조·경로 이탈·OS 실행 오류 등 구체적인 상태 코드 |

`openInstaller` 성공 응답은 `{ ok: true, installationConfirmed: false }`다. 실제 설치 완료 여부는 운영체제 경로에서 별도로 확인한다.

## 승인 목록과 재현

`tools/build-client-catalog.cjs`는 `artifacts/package-verification.json`에 기록된 WORLD·메신저의 실제 설치 파일·실행 파일·ASAR 해시를 다시 대조해 `artifacts/client-releases.json`을 만든다. 이전에 검증한 버전의 실행 해시는 보존하므로 최신 빌드 때문에 구버전 실행이 막히지 않는다. 정식 다운로드 채널의 서명된 manifest를 구현한 것은 아니다.

```powershell
node tools/build-client-catalog.cjs
node --test tests/lifecycle.test.cjs
node tools/lifecycle-smoke.cjs
```

신규 11개 시험은 실제 임시 파일을 이용한 준비·진행률·취소·변조 거절·두 번 클릭 방지·OS 실패, 버전 비교, 승인된 구버전 실행, 카탈로그 이력 보존을 확인한다. 기존 셸 13개와 함께 24개를 확인했다. 전체 셸·인증·네이티브 화면 검증은 최종 README의 현재 결과를 따른다.

`artifacts/lifecycle-smoke.json`은 실제 개발 설치 파일을 복사·검증하고 다른 앱의 준비를 취소한 결과다. 설치·프로세스 실행 함수는 이 검사에서 호출되면 실패하도록 막았다. OS 설치 위치는 합성 미설치 디렉터리를 사용했다. 따라서 **설치 프로그램의 실제 실행, 설치·제거, 설치된 앱 간 실행, ARM64·Mac 실기기 검증은 이 결과로 주장하지 않는다.**

## 남은 운영 연결

현재 구현은 개발판 설치 파일 준비와 승인 해시 기반 앱 실행을 담당한다. 공개 다운로드 호스팅, 배포 manifest 서명과 교체 정책, 중단된 다운로드 이어받기, 백그라운드 업데이트·롤백, Windows 서명·Mac 공증과 실기기 설치 검증은 별도 단계다. 모바일 앱의 스토어 설치는 PC 런처가 대신하지 않으며 공통 SYNK ID와 각 제품의 모바일 입구를 사용한다.

## 맥 설치 파일만 다시 짓기

**하는 일**

- 작업 저장소의 `desktop-platform-unified.yml`에서 기본 장비 배정 실패로 취소된 경우만 `arm64-26`을 수동 선택한다.
- 같은 pc-release 커밋, 같은 검사로 애플 칩 설치 파일 하나를 새 실행의 artifact로 만든다(12-18부터, 그 전에는 홈페이지 저장소의 초안 릴리스에 올렸다).

**건너뛰기·끄기**

- 평소에는 `all`을 쓴다.
- 앞 실행 종료를 확인하고, 게시 PC는 애플 칩 파일만 새 실행에서 받아 나머지 둘과 합친다.
- [재시도와 합치기](../docs/SHIFT/솔리오_첫영업_20261214/공개판과메일.md#mac-설치-파일을-만들-장비가-없을-때)

## 설치본에서 확인하는 것

**하는 일**

- Windows·Mac 설치본 첫 화면(로그인·가입·초대코드)→솔리오 첫 화면·설정 진입과 Windows 1280·1024 폭·수동 업데이트를 확인한다.
- Mac DMG는 로컬 합성 명세·영수증 차액 500원을 대조하고, Windows는 열린 카드 파일 저장 위치·재읽기와 함께 `verify-windows-startup-native.cjs`에서 `afterPack` 동봉 공식 BtbN LGPL+OpenH264 FFmpeg(`shortform-ffmpeg-pins.cjs` · `runtime.json` 봉인)의 SHA-256·배달 정합을 검사한다(12-09).

## 설치 파일을 짓는 GitHub 흐름

**하는 일**

- 12-18부터 `desktop-platform-unified.yml`은 홈페이지 저장소(`synk-policy`)가 아니라 이 저장소에 있다.
- pc-release 가지의 동결 커밋(`source`)을 받아 세 설치 파일과 빌드 보고서를 실행 artifact(`platform-unified-<대상>`, 14일)로만 남기고, 릴리스와 업데이트 피드는 게시 PC의 `publish-platform-release.cjs`가 홈페이지 저장소에 낸다.
- 메일 발송 설정 비밀값이 없으면 시험 빌드(`test_only`, artifact 이름 `platform-unified-test-*`)가 아닌 한 처음에 멈추고, 저장소가 비공개면 저장소 변수 `SYNK_PC_BUILD=on`일 때만 돈다.
- `shortform-ffmpeg-macos.yml`이 공식 macOS `darwin-arm64`·`darwin-x64` 정적 LGPL FFmpeg 8.1.4를 빌드해 릴리스(`shortform-ffmpeg-macos-8.1.4`)와 SHA-256 핀(`desktop/src/shortform-ffmpeg-pins.cjs`)을 생성한다.
- `0.5.49`부터 `desktop-platform-unified.yml`은 `macos-15`(arm64)·`macos-15-intel`(x64) 실기에서 FFmpeg 8.1.4 동봉, `shortform-maclock.c` 컴파일(`clang`·`lipo`·`otool`·`codesign`), 실제 APFS `UF_IMMUTABLE` 스모크(`LOCK_BROKEN`·`ELOOP`·`ctime` 복구), DMG 마운트·`runtime.json`·서명 검증을 강제한다.
- PC 0.6.8(12-18)부터 플랫폼 설치본은 하위 앱 설치 파일을 싣지 않아, 맥 실기 확인(pc-release 가지의 `qa/`)은 플랫폼 꾸러미 하나만 마운트하고 거둔 하위 앱이 판 목록과 `clients` 폴더에 남지 않았는지 본다.
