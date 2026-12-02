# 정적 호스트의 지니 페이지

GitHub Pages 같은 정적 호스트에서는 지니를 `/genie/`에 두고, 같은 사이트의 기존 SYNK ID 페이지 `/id/`와 공개 설정 `/id/config.json`을 사용한다. 저장소 루트의 esbuild와 `experiences/synk-account`의 잠금 파일에 지정된 Supabase SDK가 설치돼 있어야 한다.

## 로컬에서 패키지 만들기

아래의 포트는 합성 인증 서버와 지니 Edge 대역이 함께 열리는 로컬 포트다. 출력 위치에는 아직 존재하지 않는 `genie` 폴더를 지정한다.

```powershell
node experiences/genie/public-host/build.mjs --out .tmp/genie-preview/genie --account-origin http://127.0.0.1:51427
node --test experiences/genie/test/public-host.test.mjs
```

결과에는 HTML, 앱과 계정 SDK, CSS, 글꼴 하나, 캐릭터 표정 27장과 지니 전용 몽글 장면 4장이 들어간다. 다른 호스트에서 쓸 때는 `--account-origin`에 그 호스트의 `/id/config.json`이 가리키는 HTTPS 인증 원점을 지정한다. 빌드는 로컬 파일만 읽으며 인증 키를 입력받지 않는다. `buildPublicGenie({ out, accountOrigin })`를 다른 로컬 빌드에서 호출할 수도 있다.

## 호스트 연결

| 경로 | 제공하는 파일 또는 API |
| --- | --- |
| `/genie/` | 생성한 `genie` 폴더. 브라우저가 디렉터리의 `index.html`을 열도록 한다. |
| `/id/` | 기존 SYNK ID 로그인 화면. 같은 출처의 탭에서 로그인하면 지니가 계정 변경을 감지한다. |
| `/id/config.json` | 기존 계정 포털의 공개 설정. 지니가 페이지를 열 때 캐시 없이 읽는다. |
| `<인증 원점>/functions/v1/synk-genie` | 지니 API. 다른 출처라면 Edge의 `GENIE_ALLOWED_ORIGINS`에 지니 페이지 원점을 등록한다. |

공개 계정 설정의 `version`은 1이며 `supabaseUrl`과 선택 필드 `accountApiUrl`은 빌드 때 지정한 원점과 같아야 한다. `portalUrl`이 있으면 현재 사이트의 `/id/`여야 한다. 기존 포털의 공개 키와 SDK 세션을 그대로 쓴다. 설정 조회, 키 검증 또는 계정 확인이 실패하면 화면에 다시 연결할 수 있는 버튼이 나타난다.

비회원은 기기에서 3라운드 A/B, 블라인드 비교, 한 줄 정정을 체험한다. 체험 시작표만 지니 API에서 받는다. 회원의 원장과 AI 생성 요청은 로그인한 사용자의 API로 보낸다. 개발용 단일 서버는 계속 `node experiences/genie/server.mjs`로 연다.

기존 공개 도구가 `genie/app.js`에서 찾는 Claude, ChatGPT, Gemini는 지침을 내보낼 수 있는 서비스 이름이다. 이 파일의 제품명을 확인한 뒤 공개 도구의 파일별 허용 옵션을 적용할 수 있다.

패키지의 첫 리소스 요청 전에 적용되는 HTML CSP는 스크립트와 글꼴을 같은 출처로 제한하며 API 연결은 지정한 원점과 같은 출처에만 허용한다. 문서의 referrer 정책은 `no-referrer`다. `frame-ancestors`, `X-Content-Type-Options` 같은 HTTP 응답 헤더는 정적 파일로 설정할 수 없다. 별도의 헤더 설정을 지원하는 호스트에서는 해당 호스트에서 관리한다.
