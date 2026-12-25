# SYNK 데스크톱 클라이언트

Windows와 Mac에 까는 SYNK 플랫폼 앱의 Electron 코드다. 솔리오도 이 앱 안에 있다. 손님에게 나가는 설치본은 플랫폼 한 벌이고, 따로 깔던 하위 앱은 거뒀다(Workspace는 2026-11-23, WORLD는 2026-12-18).

| 알고 싶은 것 | 원문 |
|---|---|
| 앱과 계정이 이어지는 방식 | [플랫폼 계정·연결 설계](../docs/SYNK_플랫폼_계정과_연결_설계.md) |
| 지금 손님에게 나간 판 | `https://synk.im/desktop/releases/preview.json`의 `version` |
| 설치와 자동 업데이트, 같은 판을 다시 만드는 법 | [LIFECYCLE](LIFECYCLE.md#platform-release-reproduction) |
| 판을 내는 `pc-release` 가지와 빌드 흐름 | [현장 노트](../docs/현장노트/배포_공개.md#pc-release-branch-20261218) |
| 로그인과 인증 브리지 | [AUTH](AUTH.md) |
| 코드 서명과 Apple 공증을 사업자 등록 뒤로 미룬 까닭 | [이력](이력.md#2026-10-12-정식-서명공증--사업자-등록-후로-보류) |
| 날짜별 구현과 검증 기록 | [이력](이력.md) |

## 솔리오 화면에 새 기능을 넣을 때 (2026-12-15)

솔리오의 자리는 오늘, 사무실, 내 가게 셋뿐이다(`renderer/solio-places.mjs`). 새 기능은 새 자리나 머리 단추를 만들지 않고, 오늘 목록의 원천이 내는 한 줄로만 들어온다. 오늘 화면과 그 장면을 짓는 코드에는 기능 전용 단추, 칸, 문장을 더하지 않고, 기능의 설정과 큰 화면은 내 가게나 사무실 안의 한 줄에서 연다. `desktop/tests/solio-today-entry.test.mjs`가 이 규칙을 지킨다. 자세한 것은 [오늘 한 목록 구현 설계](../docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md) 6절에 있다. 원천은 `renderer/solio-today-list.mjs`, 오늘 화면은 `renderer/solio-today-list-view.mjs`와 `renderer/solio-today-list.css`다.

## 앱 이름과 저장 자리

앱의 정체(appId, 실행 이름)는 `src/catalog.cjs` 한 곳에 있다. 자료는 `appData/SYNK Desktop/<appId>`에 두고 앱끼리, 그리고 설치한 판과 소스 실행이 서로 나눠 쓴다. 소스 실행은 폴더 이름 끝에 `.source`가 붙고 창 제목과 트레이에 「(소스 실행)」이 보이므로, 늘 켜 두는 설치 앱을 끄지 않고 함께 띄워도 된다. Windows 설치 자리는 `%LOCALAPPDATA%/Programs/<실행 이름>/`이다.

## 실행과 시험

`desktop` 폴더에서 Node 24로 돌린다. 플랫폼은 서버 없이 열리고, 나머지 미리보기는 저장소 루트에서 그 앱의 서버를 먼저 켜야 한다.

```powershell
npm ci
npm test
npm run dev:platform
```

| 미리보기 | 먼저 켤 서버(저장소 루트에서) |
|---|---|
| `npm run dev:world`, `npm run dev:teacher -- --auth-config=<공개 로그인 설정>` | `node experiences/learning-hub/server.mjs`(4280) |
| `npm run dev:path` | `node experiences/path-vr/server.mjs --port 4292` |
| `npm run dev:care` | `node experiences/relationship-care/server.mjs`(4296) |
| `npm run dev:fortune` | `node experiences/daily-fortune/server.mjs`(4299) |
| `npm run dev:messenger` | 회사 작업실 서버(4191, [WORKSPACE](../docs/마케팅/온라인마케팅지도/engagement/company/WORKSPACE.md)) |

로그인 설정의 꼴은 [auth.example.json](auth.example.json)에 있다. 숨김 Electron 시험은 `npx electron`이 아니라 `node desktop/tools/<시험>.cjs`로 띄운다. master에 올린 고침이 이번 판에 실리는지는 동결 직후 `node desktop/tools/release-gap.cjs --release=<동결 폴더>`로 본다.
