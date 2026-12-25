# SYNK

SYNK는 버추얼 아티스트와 브랜드 필름, 업무용 AI 앱 솔리오, 한국어 앱 SYNK LEVEL과 SYNK HANGUL 365를 만들고 AI 실무 교육 1기를 사전 모집합니다. 홈페이지는 https://synk.im 입니다.

## 이 저장소

Google Apps Script 코드와 회사 작업 저장소다. Apps Script에는 `Code.js`(웹 입구·메뉴·트리거)와 `엔진_synkbrief.js`(@synkbrief 자료 DM)만 올라간다. 몽골 오프라인 학원 운영 시스템은 2026-10-02에 지웠다([정리 목록](docs/_ops/옛시스템_정리목록_20261002.md)). Strata의 한국어 문법은 [문법 뱅크](strata/grammar-bank.json)에서 수정한다. 옛 `엔진_콘텐츠AI.js`는 회귀 시험이 사용한다. Atlas 엔진은 `atlas/`·`strata/`, 체험은 `experiences/`, 로컬 도구는 `tools/`에 있다.

- 작업 안내: [AGENTS](AGENTS.md)
- 역할과 작업 방식: [AI 운영 원칙](docs/AI_운영원칙.md)
- 자료: [문서 지도](docs/문서_지도.md)
- 자산: [DESIGN](DESIGN.md)
- 시험: `node --test tests/<파일>`
- 운영 화면: `SYNK 운영 홈.cmd`

반복 작업 도구(2026-10-17):

| 작업 | 사용 위치 |
| --- | --- |
| 작업 재개 | 운영 홈의 **작업 이어가기**에서 대상별 원문·미적용 참고카드·남은 일·Git 변경·최근 QA를 읽는다. 명령은 `npm run ops:resume -- "WORLD 앱"`. |
| 영상 사전검사 | `npm run media:inspect -- --video "완성본.mp4" --out ".tmp/이번편검사"`에 필요하면 `--subtitle`, `--script`, `--transcript`를 더한다. 경고 시각·검토 클립·프레임·HTML을 남긴다. |
| 확정본 인계 | [기존 완성본 등록](docs/마케팅/콘텐츠_제작방식_v2_20261002.md#final-content-handoff)에 `--inspection "검사.json 경로"`를 붙인다. 검사에 쓴 영상·자막·대본·받아쓰기 해시를 다시 대조하고 같은 전달은 재사용한다. 사용자가 확정한 결과만 기존 인박스로 넘긴다. |
| 백업 감시 | Windows **SYNK 백업 상태 확인**이 15분마다·로그온 때 로컬 실행 기록을 확인한다. 기존 **SYNK 매일 백업**은 그대로이며, 상태는 운영 홈과 원본창고의 `backup-monitor.json`에서 읽는다. |
| 만족 사례 보존 | 같은 확인 작업이 장부 변경 또는 24시간 경과 때 로컬 원본과 기존 보관 기록을 대조한다. 수동 실행은 `npm run check:preservation`, 결과는 `.tmp/preservation/latest.json`. OneDrive 지문 보류와 현재 원격 존재·실제 복원 미확인을 구분한다. |

보관 위치는 [운영 원칙](docs/AI_운영원칙.md#보관-위치)을 따른다. `node tools/이어하기꾸러미.js --재기 --원드라이브`로 문서와 시스템 소스의 복사 후보·제외 사유를 확인한다. `--재기`를 빼면 OneDrive에 사본을 갱신한다. 범위는 SYNK-appsscript·SYNK-talk·SYNK-website의 현재 소스와 원본창고 최상위 운영 스크립트이며, 미디어·비밀값·빌드·캐시·Git 이력은 제외한다. 실제 클라우드 동기화 완료는 별도로 확인한다.

Apps Script 수정과 배포는 [저장소 안내](AGENTS.md#이-일을-할-때-먼저-여는-것)를 따른다.
