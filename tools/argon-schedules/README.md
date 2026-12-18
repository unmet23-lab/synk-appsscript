# 예비 서버 자동 조사 예약 운영 소스

> 2026-12-02 보이는 이름을 「예비 서버 자동 조사」로 통일했다(유호님 「헷갈리니까 이름 바꿔 웅웅」). 실제 실행 모델은 카본(`gemini-4-carbon-high`)이며, 폴더(`tools/argon-schedules`)와 서버 서비스(`synk-argon-ultra-*`)·백업·알림 이름만 호환성을 위해 옛 모델명(Argon)을 유지한다.
> 2026-12-05 옛 예비 서버(`synk-company-2`)를 정지하며 활성 `full` 타이머와 `scan-read.cjs --매일` 조회 대상을 자동화 노드 `synk-auto-1`로 이관했다(아래 기록의 `synk-argon-standby`·`standby`는 이관 전 호환 별칭이다).

2026-10-18 12:12 KST 운영 전환을 마쳤다. 기존 Gemini 예약 4개는 일시중지했고, 서버 타이머 4개는 enabled·active로 확인했다. 전환 뒤 첫 정규 회차인 10-18 14:00 YouTube·TikTok 조사가 실제 타이머로 시작해 Argon 실행과 기존 Google Docs의 새 저장까지 성공했다. 장애 알림 메일 실제 수신도 확인해 요청한 운영 검증 목표를 충족했다. [YouTube·TikTok 결과 문서](https://docs.google.com/document/d/1aYwO_1qBcUs5uzeeRoeePBRo_qkWSFBwjr4Xj-LUXmI/edit), 최신 운영 결과는 아래 「상태와 실패 확인」의 조회로 본다(트랙의 「Argon 운영」 항목은 남은 일이 끝나 10-25에 [보관](../../docs/_ops/보관/트랙_2026-10.md)으로 옮겼다). 지금 예약 표는 [관문·자동화](../../docs/_ops/관문_자동화.md) 「회사 서버 예약」에도 있다.

<a id="pause-synkbrief-20261202"></a>

## 2026-12-02 · 월수금 synkbrief 조사를 끔

- **왜.** `synkbrief` 전용 Google 문서는 회사 Workspace가 자동으로 가져가지 않으며, PC에서 매일 도는 초보 수집(08·14시)과 수요 스캔(19:30)이 공식 업데이트와 후보를 이미 수집하고 있다. 2026-12-02 유호님 승인(「나머지 이어서 둘 다 진행해」)으로 월수금 예약을 끄고 초보 수집·수요 스캔으로 일원화한다.
- **순서.** `configuration/paused.json`과 아래 예약 표를 먼저 올린 뒤, 예비 서버(standby)에서 `sudo systemctl disable --now synk-argon-ultra-synkbrief.timer`로 타이머만 끈다(unit·지시문·문서는 보존).

<a id="pause-yt-meta-20261201"></a>

## 2026-12-01 · 저녁 조사 둘(yt-tt · meta-brand)을 끔

- **왜.** 매일 05:00 `full` 회차가 회사 Workspace 하루 신규 가이드 상한 10개를 이미 채운다(위 「11월 14일」 · 「11월 15일」 실측). 20:00 `yt-tt`와 23:00 `meta-brand`는 회차마다 20~45분씩 제미나이 Ultra `agy` 몫을 쓰면서 새 후보를 찾아도 상한 초과로 보류·폐기되고 다음 날 이월되지 않는다. 2026-12-01 유호님 워크플로우 다이어트 승인으로 두 역할을 끈다.
- **순서.** 헤르메스 헛알림을 막으려고 `configuration/paused.json`과 아래 예약 표를 먼저 올린 뒤, 조사 서버(standby)에서 `sudo systemctl disable --now synk-argon-ultra-yt-tt.timer synk-argon-ultra-meta-brand.timer`로 타이머만 끈다(unit · 지시문 · 문서는 보존해 필요하면 다시 켠다).

<a id="run-failures-20261117"></a>

## 2026-11-17 · 45분 한도에 잘리던 회차와 표식 위치로 실패하던 회차

11월 2일부터 17일까지 회차 영수증(`run-status/history/*.json`)에 실패가 19건 있었다. 실패 회차의 시작 기준 해시를 같은 역할 다음 회차의 시작 기준 해시와 견주면 문서가 실제로 바뀌었는지 알 수 있다. 19건 가운데 14건은 문서가 바뀌어 있었고, 5건은 그대로였다.

문서가 그대로인 5건은 11월 6일 05시 full, 9일 20시 yt-tt, 10일 05시 full, 11일 20시 yt-tt, 17일 05시 full이다. 다섯 회차 모두 서비스가 시작 뒤 정확히 45분에 끝났다. 로그가 남은 11일 yt-tt와 17일 full의 stderr에는 `[agy] print timeout after 45m0s with turn in progress; returning partial output`이 있었다. 실행 명령의 `--print-timeout 45m`이 회차를 끊은 것이다. 17일 full은 245단계째 도구를 부르고 있었다. 성공한 16일 full은 121단계였으므로, 멈춘 회차가 아니라 일이 많아 한도에 닿은 회차다. 11월 14일부터 회차가 원문을 직접 읽으면서 성공 회차도 41~43분까지 걸렸다. 끊긴 회차는 CLI 상태에 따라 SUCCESS와 빈 응답이면 `MISSING_DELIVERY_MARKER`, ERROR와 빈 응답이면 `CLI_FAILED_OR_DENIED`로 기록됐다.

문서가 바뀐 14건은 저장을 끝내고도 실패로 잡힌 회차다. 로그가 남은 16일 23시 meta-brand를 보면 CLI 상태는 SUCCESS였다. 응답 첫 줄은 저장과 재읽기 검증을 실행했다는 설명 문장이었고, 완료 표식은 둘째 줄에 있었다. 그 표식의 해시는 지금 문서 해시 `4aff1b1c…`와 같다. 옛 판정은 SUCCESS이면 첫 줄만 표식으로 봤다. 나머지 열세 건은 모두 2일부터 6일 사이에 있다. 표식 실패가 10건, CLI 실패가 3건이다. 같은 원인으로 보이지만 로그가 7일치만 남아 그 회차들의 응답은 확인하지 못했다(확인 안 함).

고친 것은 셋이다.

1. `run-check.py`는 첫 줄이 아닌 자리의 표식도 받는다. 받는 조건은 이 역할의 표식과 정확히 같은 줄이 있고, 그 줄들의 해시가 하나뿐이며, `SYNK_RUN_FAILED`나 `SYNK_RUN_NO_CHANGE`로 시작하는 줄이 없는 것이다. 그리고 다시 읽은 문서 해시가 표식 해시와 같고 이번 회차 시작 기준과 달라야 한다. 창작 조사 셋은 원문 증거 검사도 그대로 통과해야 한다. 이렇게 받은 회차는 상태와 영수증의 `markerLine`에 표식 줄 번호가 남는다. 10월 20일에 넣은 「ERROR 회차는 처음 세 줄 안」 규칙도 이 규칙으로 합쳤다. 그래서 ERROR 회차도 문서가 시작 때와 달라야 받는다. 오프라인 시험은 21개에서 26개가 됐고, 새 시험 가운데 11개 항목은 고치기 전 판에서 실패한다.
2. 실행 한도를 늘렸다. drop-in `60-agy-account.conf`(실제 실행 명령)와 7개 unit의 `--print-timeout`을 45분에서 75분으로, unit의 `TimeoutStartSec`를 50분에서 85분으로 바꿨다. 예약은 05시 full, 월·수·금 09시 synkbrief, 20시 yt-tt, 23시 meta-brand라서 85분 안에 서로 겹치지 않는다. 겹치더라도 공용 잠금이 뒤 회차를 거절한다.
3. `scan-read.cjs --매일`은 실패 회차에도 `completedAt`이 찍혀 날짜만으로 지난 문서를 새것으로 쳤다. 이제 마지막 회차가 complete나 no-change일 때만 `fresh`로 본다. 다만 11월 17일 현재 이 모드를 부르는 예약 작업은 없다. 조사 문서를 실제로 읽는 곳은 회사 앱의 10분 자동 가져오기다. 그 가져오기는 회차 상태를 보지 않고 문서 끝 표식 `SYNK_CREATIVE_RESEARCH_COMPLETE`와 보고서 ID로 가져오며, 신선도는 보고서의 `researchCompletedAt`이 36시간 안인지로 본다(`creative-research-sync.mjs`). 그래서 저장을 끝낸 실패 회차의 문서는 그대로 가져가고, 끊긴 회차는 앞 문서가 남아 다음 회차까지 새 자료가 없다.

검수는 GPT(`gpt-6-astra-high`)가 두 번 끝까지 읽고 두 번 다 0건을 냈다. 추론량이 적어 같은 묶음을 카본에게도 보였다. 카본은 3건을 냈고 그 가운데 2건을 반영했다. 늦은 표식은 시작 기준 해시가 있을 때만 받도록 했다. 끝 처리(문서 읽기 100초와 증거 검사 100초)가 다 들어가도록 7개 unit의 `TimeoutStopSec`도 120초에서 240초로 늘렸다. 나머지 1건은 로그 회전이 한국 시각 자정에 돈다는 가정이었다. 서버의 회전은 UTC 00:00(한국 09:00)에 돌고, 85분 한도로도 그 시각을 넘는 회차가 없어 재현되지 않았다. 고친 판은 GPT가 다시 봐 0건이었다(공용 작업본 `.tmp/검수/argon-run-fail-20261117` → `-b`).

11월 17일 23:49 KST에 조사 서버에 반영했다. 바꾼 파일은 `run-check.py`, 7개 unit, 7개 drop-in으로 모두 15개다. 서버 파일은 모두 저장소 앞 판과 해시가 같아 새 판으로 통째로 바꿨고, 원래 주인과 권한을 유지했다. 회차가 돌지 않는 것을 확인하고 공용 잠금을 잡은 채 바꿨다. 후보 판과 설치된 판 모두 서버 python으로 시험 27개를 통과했다. `systemd-analyze verify`는 경고가 없었다. `daemon-reload`만 했고 timer는 건드리지 않아 다음 예약 시각이 그대로다. 적용된 값은 네 역할 모두 `TimeoutStartUSec=1h 25min`과 `--print-timeout 75m`이다. 백업은 `/var/backups/synk-argon-config/20261117T144935Z-run-marker-timeout/`에 있다. 되돌릴 때는 그 폴더의 파일(경로의 `/`를 `__`로 바꾼 이름)을 제자리에 돌려놓고 `daemon-reload`만 한다.

반영 직전에 끝난 23시 meta-brand도 옛 45분 한도에 잘렸다. 437단계째였고 응답은 비었으며, 문서는 16일 판 그대로였다. 그래서 23:51에 meta-brand를 한 번 손으로 시작했다(`systemctl start --no-block`, 실행 ID `44b77d4233464cb5b2422f8bfc5d82bc`). 이 회차는 18일 00:36에 `complete`로 끝났다. agy 실행은 44.2분이었고 603단계를 돌았다. 표식은 첫 줄에 있었고 거절된 도구는 없었다. 이번 회차의 공개 원문 7개를 확인했고 새 후보는 4개였다. 문서는 보고서 `synk-creative-meta-brand-2026-11-18-002745`로 바뀌었고, 다시 읽은 해시 `c51c6bec…`가 완료 기록과 같다. 옛 45분 한도에 거의 닿는 길이다. 회사 앱이 이 보고서를 가져갔는지는 확인하지 않았다(확인 안 함). 다음 정규 회차는 11월 18일 05시 full이다.

## 2026-11-14 · 새 원문 수집과 회차 증거 검사

11월 14일 17:31 KST에 회사 DB를 확인했다. 전체 자료는 92개였고 회사 제작 가이드는 89개였다. 마지막 신규 자료는 10월 21일에 생성됐다. 조사 실행은 계속 성공으로 기록됐지만, 이전 원문의 설명과 수치를 재사용하면서 기존 자료만 갱신했다.

공식 agy 1.4.0에는 실제로 호출할 수 있는 `read_url_content`가 없었다. 격리해서 시험한 공식 1.5.8에서도 같은 문제가 발생했다. 운영 바이너리를 바꾸는 대신 `docs-io.py source ROLE 'HTTPS 원문'`을 추가했다. 이 명령은 기존 조사에 필요한 공개 콘텐츠만 익명으로 읽는다. 구현 파일은 `source-evidence.py`다.

원문 읽기는 정해진 플랫폼의 개별 콘텐츠 주소와 공개 IP에 한정된다. 로그인 화면이나 다른 원문으로 이동하는 응답은 거절한다. 본문 크기는 5 MiB로 제한한다. Instagram 등의 페이지는 명시된 원문 주소를 모두 비교한다. YouTube는 응답의 `currentVideoEndpoint`에 있는 영상 ID를 요청한 ID와 비교한다. 제목과 작성자 정보는 실제 응답과 일치해야 한다. 수치는 확인된 값만 받는다. 영상이나 소리를 재생한 것은 아니므로 `page-read`로 기록한다. 자유 문장에 적힌 모든 해석의 정확성까지 자동 검사하는 것은 아니다.

수집을 시작할 때 현재 Google Docs 셋과 보존 백업의 원문 목록을 합친다. 모델은 작업 폴더에 있는 목록을 참고한다. 저장 검사는 모델의 쓰기 범위 밖에 있는 목록과 현재 회차의 원문 증거를 사용한다. 공유용 주소나 모바일 주소처럼 표기만 다른 같은 원문은 신규로 세지 않는다. 보고서 안에서 같은 원문을 반복한 경우도 거절한다. 아침 전체 조사에 새 원본 후보가 하나도 없으면 실패로 기록한다.

`newCandidateCount`는 조사 문서 이력에 없던 후보 수다. 실제 Workspace 신규 등록 수는 회사 앱의 `createdCount`와 `addedGuideCount`로 따로 확인한다. 기존 일일 신규 가이드 상한은 전체 Workspace 합계 10개다. 전체 보관 상한은 5,000개다. 수집 일정과 회사 앱의 중복 판정은 바꾸지 않는다. 장애 알림에서 새 오류가 일반 `RUN_CHECK_FAILED`로 표시되면 해당 회차의 `run-status`에서 자세한 이유를 확인한다.

복원할 때는 같은 커밋의 `source-evidence.py`와 `docs-io.py`를 함께 설치해야 한다. 두 파일은 root 소유로 두고 권한은 0755를 사용한다. 구판 서버 백업에는 새 모듈이 없으므로 저장소에서 함께 설치한 뒤 시작한다. 원문 증거는 복원 후 새 실행에서 다시 만든다. 두 agy 계정에는 역할별 source 명령 허용 세 줄만 추가한다. 일반 셸 명령이나 비밀값 읽기 권한은 추가하지 않는다.

반영한 코드는 Windows와 Linux에서 원문 검사 25개, Docs 검사 25개, 실행 상태 검사 21개를 통과했다. Node로 확인한 역할 및 앱 계약 검사 8개도 통과했다. Linux의 71개 검사는 운영 설치 뒤에도 통과했다.

GPT와 Claude가 전체 후보를 검수했다. 발견한 P1을 고친 뒤 최종 검수 `workspace-research-fresh-20261114-r3`를 통과했다. 끝 판은 GPT 0건(반영 0), Claude 1건(반영 0)이다. Claude의 지적은 YouTube의 비정상 응답에서 고정 오류 대신 traceback을 보이는 P2이며 후속으로 남겼다. 해당 응답은 저장되지 않는다. 느린 HTTP 헤더의 전체 대기시간 제한도 다음 원문 도구 개선에 포함한다. 이번 GPT 검수는 사용자가 허용한 Astra max로 진행했다. 같은 원인의 P1이 반복된 부분은 설계부터 다시 검토했다. Fable의 실제 사용량 한도로 승인된 독립 Opus 5.5 대체 검토를 받았다.

앞선 전체 검수의 역할별 호출 및 시작 실패 시험 보강(P2)도 후속이다. CLI의 셸 연산자 처리에 관한 P3 의심은 실제 우회가 재현되지 않았다. 일반 셸 명령을 허용하지 않는 현재 설정을 유지한다. 원문 제목이 기존 앱의 200자 상한을 넘는 경우에는 임의로 제목을 바꾸지 않고 다른 원문을 선택해야 한다.

17:52 KST에 조사 서버에 반영했다. 원본 코드와 계정 설정은 `kept-source-recovery-20261114T085225Z`에 보존했다. 공식 CLI 1.4.0과 기존 시간표는 유지했다. 18:15에 설치된 파일 12개와 계정 설정 두 개의 해시가 반영 기록과 일치함을 확인했다.

17:54에 실제 전체 조사 서비스를 시작했고 18:32에 성공으로 종료됐다. 실행 ID는 `777dbfa67c9c4110afc50a55ee63d661`이다. 실제 모델은 `gemini-4-carbon-high`다. 서버에 이번 실행의 공개 원문 증거가 45개 남았고, 최종 보고서에는 새 후보 10개가 선택됐다. YouTube 8개와 Instagram 2개이며 모두 `page-read`다. 일부는 오래된 참고 사례이고 원래 게시 날짜를 한계에 명시했다. TikTok Top Ads와 Meta 광고 라이브러리에서 읽지 못한 원문은 포함하지 않았다. CLI 마지막 글의 탐색 건수는 실제 증거 수와 달라 집계 근거로 사용하지 않는다.

실행 중 JSON 형식과 제목 길이 오류가 저장 전에 차단됐다. 제목을 임의로 줄인 항목도 원문 대조에서 차단됐다. 모델은 조건에 맞는 다른 원문으로 바꾸고 다시 검증해 통과했다. 사람이 보고서 파일이나 운영 DB를 고쳐서 통과시킨 것은 아니다. Google Docs 저장과 재읽기 검증이 끝난 보고서 ID는 `synk-creative-full-2026-11-14-182440`이다. 본문 SHA-256은 `bce64fa6239444ed198543351b9ae954f7105df63ddad522f9c335ba447c1f92`다.

기존 10분 자동 동기화가 18:31:44 KST에 이 보고서를 가져왔다. 18:34에 운영 DB를 읽어 다음 결과를 확인했다.

| 확인 항목 | 복구 전 | 복구 후 |
|---|---:|---:|
| 전체 자료 | 92개 | 102개 |
| 회사 제작 가이드 | 89개 | 99개 |
| 이번 보고서의 실제 신규 등록 | 해당 없음 | 10개 |
| 이번 보고서의 기존 자료 갱신 | 해당 없음 | 0개 |
| 오늘 추가된 가이드 | 0개 | 10개 |
| 이번 보고서의 상한 초과 보류 | 해당 없음 | 0개 |

기존 92개 자료의 ID와 소유자, 생성일, 공개 범위, 팀, 상태, 보관 여부, 메모, 가이드 추가일은 모두 그대로였다. 이 필드들의 전후 해시가 전부 같았다. 새 자료 10개는 회사 공개 범위이고 보관되지 않았다. 각각 제작 단계 5개와 준비물 목록을 갖추고 있다. 브랜드 적용 제안은 총 20개다. 운영 DB에서 읽은 자료를 기존 `researchProductionBrief`에 전달해 모든 제안의 원문 주소와 확인 한계, 제작 지침이 제작 준비문으로 이어지는 것도 확인했다. 실제 제작 건이나 게시물은 만들지 않았다.

매일 05:00 전체 조사, 20:00 YouTube·TikTok 조사, 23:00 Meta·브랜드 조사의 timer는 모두 enabled·active였다. 기존 날짜별 가이드 상한은 하루 전체 합계 10개다. 따라서 세 회차가 각각 10개씩 등록하는 구조가 아니다. 최초 복구 확인은 정규 예약이 부르는 동일한 전체 조사 서비스를 직접 시작해 진행했다. 이후 첫 정규 예약인 11월 14일 20시 회차도 자동 시작부터 문서 저장과 회사 앱 수신까지 확인했다. 자세한 결과는 아래 후속 확인에 있다.

Workspace 담당자는 기존 데이터 계약을 그대로 사용하면 된다. 자료는 `creativeResearchEntries`에 저장된다. 가져오기 결과는 `creativeResearchReports`에 남는다. 날짜별 신규 가이드 수는 `creativeResearchGuideDays`에서 확인한다. 원문 주소와 확인 시각을 유지하고 `research.productionGuide` 및 `research.applications`를 제작에 전달한다.

기존 `GET /api/research-production`은 보관되지 않은 회사 제작 가이드를 후보로 돌려준다. 선택한 `{entryId, applicationIndex}`와 revision은 기존 POST에 보낸다. `researchProductionLinks`가 시안과 제작 건을 연결한다. 원문과 제작 가이드는 `initialBrief`로 이어진다. 이번 복구에서는 별도 화면이나 게시 기능을 만들지 않는다.

### 20시 정규 실행과 CI 후속 확인

유호님의 추가 요청으로 11월 14일 20:00 YouTube·TikTok 정규 회차와 복구 커밋 `8aef2a47047051a73c830368766eb5a2cb29633a`의 CI를 확인했다. 이 확인에서는 수집 서비스를 수동으로 시작하거나 예약을 바꾸지 않았다.

정규 timer는 20:00:00 KST에 작동했다. 서비스는 20:00:01에 시작해 20:18:46에 정상 완료했다. 실제 모델은 `gemini-4-carbon-high`였다. 원문 확인에 성공한 자료는 21개이며, 최종 보고서는 이 가운데 9개를 담았다. 보고서의 7개는 기존 수집 이력에 없는 원문이고 2개는 기존 원문을 다시 확인한 것이다. 모든 항목은 YouTube 공개 페이지를 읽은 결과다. TikTok 개별 광고는 익명 접근에서 로그인 또는 공통 화면으로 이동해 제외됐다. 영상과 음성을 재생해 분석한 결과는 아니다.

보고서 ID는 `synk-creative-yt-tt-2026-11-14-201705`다. 저장 전 회사 앱 형식과 이번 회차의 원문 증거를 통과했다. [Google 문서](https://docs.google.com/document/d/1aYwO_1qBcUs5uzeeRoeePBRo_qkWSFBwjr4Xj-LUXmI/edit)에 저장한 뒤 다시 읽은 SHA-256도 `74322405a877d6c01bfef847ffd2148b16d02bca597fd0e71d942fc1df3cb68e`로 일치했다.

회사 앱은 20:18:14에 같은 보고서를 자동으로 가져왔다. 기존 자료 2개를 갱신했다. 오늘 신규 가이드 10개가 이미 등록돼 있어 새 후보 7개는 하루 상한으로 등록하지 않았다. 영수증은 `itemCount=9`, `createdCount=0`, `updatedCount=2`, `addedGuideCount=0`, `deferredGuideCount=7`이다. 하루 상한으로 건너뛴 후보는 보고서에 남지만 다음 날 자동으로 이월되는 대기열은 아니다. 전체 자료는 102개, 회사 가이드는 99개, 오늘 신규 가이드는 10개를 유지했다.

기존 102개 자료의 ID와 소유자, 생성일, 공개 범위, 팀, 상태, 보관 여부, 메모, 가이드 추가일은 전후 해시가 모두 같았다. 완료 뒤 timer는 enabled·active 상태로 다음 날인 11월 15일 20:00 KST를 기다렸다. 원래 예약에 따른 실행과 문서 저장, 회사 앱 자동 수신, 하루 상한 적용까지 확인했다.

해당 커밋의 CI는 전체 통과가 아니다. 원래 실패 기록을 보존하며 다음과 같이 확인했다.

| CI | 결과 | 확인한 원인 |
|---|---|---|
| [records-check](https://github.com/unmet23-lab/synk-appsscript/actions/runs/43581400871) | 통과 | 기록 검사 완료 |
| [syntax-check](https://github.com/unmet23-lab/synk-appsscript/actions/runs/43581400830) | 실패 | `tests/받은뒤검사.test.js:168`에서 드리미나 모듈을 가져올 때 CI에 없는 비공개 캔버스 설정 파일을 읽으려 했다. |
| [wide-tests](https://github.com/unmet23-lab/synk-appsscript/actions/runs/43581400808) | 실패 | 회사 시험 2개는 기존 예상 예약 목록에 5분 대기열 작업이 빠져 있었다. 로컬에서도 같은 차이를 재현했다. 루트와 desktop은 각각 조건부 제외 2개와 1개의 등록 누락으로 실패했다. tools와 experiences 작업은 통과했다. |
| [conditional-qa](https://github.com/unmet23-lab/synk-appsscript/actions/runs/43581400833) | 취소 | 완료된 통과로 세지 않는다. |
| [conditional-qa-local](https://github.com/unmet23-lab/synk-appsscript/actions/runs/43581738995) | 실패 | 11월 13일 커밋 `2018705c93625787a721e074646191e7a61d17c1`의 영수증을 가리킨다. 82개 중 81개가 통과했고 client 리허설 서버 준비가 시간 제한을 넘겼다. |

수집 복구 커밋은 위 실패를 낸 시험과 회사 서버 코드를 바꾸지 않았다. 이 결과는 수집 전용 검사 79개와 올리기 관련 검사 66개가 통과한 것과 구분한다. 별도 영역의 CI 실패를 이 복구에서 해결했다고 보고하지 않는다. 해당 후속 작업은 [Workspace 구조 재점검](../../docs/_ops/코드구조_전수조사_20261023/재점검_20261113.md)의 기존 CI 보완과 연결한다. 이번 추가 요청의 정규 실행 및 CI 결과 확인은 마쳤다.

<a id="collection-final-check-20261115"></a>

### 11월 15일 최종 확인: 예약부터 Workspace 표시까지

01:29~01:33 KST에 조사 서버와 Google Docs, 회사 DB, 로그인한 Workspace 화면을 읽기 전용으로 대조했다. 수집 서비스를 수동 실행하거나 예약과 일일 상한을 바꾸지 않았다.

- 세 조사 역할의 마지막 실행 상태는 모두 `complete`이고 서비스 종료 코드는 0이다. 05시·20시·23시 timer도 모두 활성 상태다. 설치된 코드와 프롬프트 12개, 계정 설정 두 개의 해시는 복구 당시 반영 기록과 일치했다.
- Google Docs 셋을 다시 읽은 본문 해시가 각 회차의 완료 기록과 모두 같았다. 전체 조사는 10개, 20시 조사는 9개, 23시 조사는 7개를 담았다. 각각 같은 보고서 ID의 회사 앱 수신 기록이 있다.
- 추가로 확인한 11월 14일 23시 정규 회차는 23:00:01에 시작해 23:42:57에 완료됐다. 회사 앱은 23:42:15에 보고서 `synk-creative-meta-brand-2026-11-14-233548`을 자동 반영했다. 기존 자료 1개를 갱신했고 신규 후보 6개는 이미 찬 하루 상한 때문에 등록하지 않았다.
- 회사 DB에는 전체 자료 102개와 회사 제작 가이드 99개가 있다. 11월 14일에 새로 추가된 10개는 회사 공개 상태이며 보관되지 않았다. 각 자료에는 제작 단계 5개와 적용 제안 2개가 있다. 실제 Workspace API와 「작업실 → 트렌드·레퍼런스」의 목록에서 같은 10개를 모두 확인했다. 처음 목록에 9개가 보였고 「더 보기」를 누르면 나머지 1개도 나타났다.
- 자동 반영은 켜져 있다. 01:30 이후의 실제 문서 읽기 시각을 확인했고 연결 문서 3개의 오류와 오래된 조사 경고는 모두 0개였다. 화면의 `오늘 들어온 양식 0/10개`는 날짜가 바뀐 뒤 아직 11월 15일 05시 조사 전인 상태다. 다음 05시 timer가 준비된 것까지 확인했으며, 아직 오지 않은 회차의 완료를 확인한 것으로 세지 않는다.

하루 신규 상한은 전체 합계 10개다. 11월 14일 저녁의 상한 초과 후보는 20시 7개와 23시 6개이며 다음 날 자동 이월되는 대기열은 아니다. 이 제한과 공개 페이지 접근 범위는 앞 절의 기준을 유지한다. CI의 후속 실패는 별도 수정 커밋 `ce6ff2e4c`에서 실제 통과까지 확인했다([완료 근거](../../docs/현장노트/시험_화면확인.md#pc-state-conditional-registration-20261114)). 이번 대조 자료와 화면 캡처는 공용 작업본의 `.tmp/workspace-collection-final-20261115/`에 있으며 `verification.json`이 전체 대조 결과다.

<a id="scheduled-full-20261115-05"></a>

### 11월 15일 05시 정규 수집과 신규 시안 10개 확인

유호님의 요청으로 실제 05시 예약을 기다려 완료까지 확인했다. 수집을 수동으로 시작하거나 자동 반영 버튼을 누르지 않았다. 04:55 KST에 운영 DB를 읽어 전체 자료 102개와 회사 제작 양식 99개를 실행 전 기준으로 저장했다. 이날 신규 양식은 0개였다.

정규 timer는 05:00:00에 작동했다. 회차는 05:00:01에 시작했고 05:28:45에 `complete`로 끝났다. 서비스 종료 코드는 0이다. 실행 ID는 `7113c5f8dc234991afd13f7de7f9ca36`이며 실제 모델은 `gemini-4-carbon-high`였다. 이번 실행에서 공개 원문 43개를 확인했고, 기존 수집 이력에 없는 후보 10개를 최종 보고서에 담았다. 선택된 원문은 모두 YouTube 공개 페이지를 읽은 `page-read` 근거다. 원문 영상과 음성을 재생해서 분석한 결과는 아니다.

보고서 ID는 `synk-creative-full-2026-11-15-052653`다. Google Docs를 다시 읽어 완료 표시와 본문 SHA-256 `27a5ede22eaa94ac8eb30796a75e0190b141c164111ca9cabc33c91debcd5146`이 회차의 완료 기록과 같음을 확인했다. 보고서 안의 조사 완료 시각은 05:26:53이고, 저장과 재읽기까지 마친 회차 완료 시각은 위의 05:28:45다.

회사 앱은 보고서 저장 뒤 05:28:23에 자동으로 가져왔다. 수신 기록에는 신규 등록 10개, 기존 자료 갱신 0개, 상한 초과 보류 0개가 남았다. 실행 전후의 자료 ID를 대조해 실제 증가도 10개임을 확인했다.

| 확인 항목 | 04:55 실행 전 | 05:29 자동 반영 후 |
|---|---:|---:|
| 전체 자료 | 102개 | 112개 |
| 회사 제작 양식 | 99개 | 109개 |
| 11월 15일 신규 양식 | 0개 | 10개 |

기존 102개 자료의 ID와 보호 대상 필드 해시는 모두 같았다. 새 양식 10개는 회사 공개 상태이며 보관되지 않았다. 각 양식에는 제작 단계 5개와 준비물 목록, 적용 제안 2개가 있다. Google Docs와 운영 DB, 실제 Workspace API의 원문 주소와 신규 자료 ID가 일치했다.

05:22부터 열어 둔 「작업실 → 트렌드·레퍼런스」 화면은 새로고침 없이 `오늘 들어온 양식 0/10개`에서 `10/10개`로 바뀌었다. 제작 양식 수는 99개에서 109개가 됐고, 목록에는 새 원문 10개가 모두 나타났다. 연결 문서 세 개의 동기화 오류와 오래된 조사 경고는 각각 0개였다. 완료 뒤 timer는 활성 상태로 다음 날인 11월 16일 05시를 기다린다.

하루 신규 상한은 세 회차 합계 10개로 유지한다. 따라서 오늘 뒤의 20시와 23시 조사에서 새 후보를 찾더라도 이 상한에 따라 신규 등록이 보류될 수 있다. 이번 확인은 오늘 05시 회차의 자동 시작부터 신규 시안의 실제 화면 표시까지 완료한 결과다. 실행 전후 자료와 대조 결과, 화면 캡처는 공용 작업본의 `.tmp/workspace-05-20261115/`에 보존했고 `verification.json`에 확인 결과를 모았다.

<a id="source-read-optimization-20261115"></a>

### 11월 15일 원문 읽기 최적화

05시 정규 회차를 확인한 뒤 유호님의 요청으로 원문 읽기의 지연과 오류 처리를 보완했다. 수집 모델과 프롬프트, 예약 시각, 하루 신규 상한 10개는 유지한다. 정상 조사의 소요 시간을 줄였다고 주장하는 변경은 아니다. 느린 응답 하나가 다음 후보 조사를 오래 붙잡는 경우를 제한한다.

기존 소켓 제한은 15초 동안 아무 바이트도 받지 못했을 때만 작동했다. HTTP 헤더가 조금씩 계속 오면 본문에 적용한 전체 45초 제한까지 도달하지 못했다. 운영 Linux에서는 요청을 시작할 때 45초 타이머를 걸어 헤더와 본문, 같은 콘텐츠의 리다이렉트를 하나의 예산으로 제한한다. 시간이 끝나면 연결을 닫고 `SOURCE_FETCH_TIMEOUT`으로 거절한다. 기존 타이머는 덮지 않는다. 정리 도중 시간 초과가 도착해도 이전 신호 처리기를 복원한다.

YouTube의 응답이 배열이나 null이거나 중간 메타데이터가 잘못된 모양이면 긴 내부 오류 대신 기존 원문 거절 코드를 돌려준다. 운영 Python 3.11.2에서 이전 코드의 `AttributeError`를 재현했다. 정상 텍스트는 그대로 보존하며, 실패한 원문은 증거로 저장하지 않는다. 공개 IP 고정과 원문 신원 확인, 5 MiB 상한, 회차별 증거와 신규 후보 검사는 유지한다.

끝 판 원문 시험은 Linux에서 35개가 모두 통과했다. 실제 HTTP 서버가 헤더를 30ms마다 한 바이트씩 보내는 시험, TCP 연결 중 시간 초과, 정리 중 신호 경합, 리다이렉트 누적 예산과 비정상 메타데이터를 확인했다. 기존 문서 입출력 25개와 회차 판정 21개, Node 역할 및 회사 계약 8개를 합하면 관련 검사는 89개다. 실제 YouTube 원문 한 건은 후보에서 0.860초에 읽었고, 오늘 오전 증거와 제목 및 설명이 같았다. 이 값은 한 건의 관측값이다.

검수와 운영 반영의 원본 자료는 공용 작업본의 `.tmp/workspace-opt-20261115/`에 보존한다. 운영 반영은 `source-evidence.py`와 그 시험 파일만 대상으로 하며, 활성 조사와 겹치지 않게 기존 회차 잠금을 잡고 이전 파일의 해시를 대조한다. 원본을 백업하고 교체한 뒤 검사에 실패하면 두 파일을 원래대로 복원한다.

첫 검수에서는 GPT의 주간 한도로 카본이 대신 봤다. 카본 3건은 모두 반영했다. Claude 4건 중 2건은 반영했고 2건은 재현되지 않았다. 끝 판 `workspace-source-opt-20261115-r2`는 GPT 0건(반영 0), 카본 1건(반영 0), Claude 1건(반영 0)이다. GPT 한도가 초기화된 뒤 실제 GPT 검수까지 받았다. 끝 판 카본과 Claude는 시간 초과 뒤 두 번째 DNS 주소에 재연결할 가능성을 지적했다. 현재 코드는 검증한 숫자 IP 하나만 소켓에 넘긴다. 운영 Linux에서 두 주소를 돌려주는 DNS와 느린 연결을 재현했을 때 연결은 한 번만 시도했고, 0.103초에 `SOURCE_FETCH_TIMEOUT`으로 종료하며 소켓을 닫았다. 두 지적은 이 근거로 재현 안 됨 처리했다. 공식 검수 증명의 판정은 통과다.

07:27 KST에 조사 서버의 두 파일을 반영했다. 백업은 `/opt/synk-argon-77yuhbs/kept-source-opt-20261114T222727Z`에 남겼다. 설치된 코드로 원문 35개와 문서 25개, 회차 판정 21개 시험을 다시 통과했다. 프롬프트와 예약, 완료 기록 등 기존 파일 25개의 해시는 모두 유지됐다.

07:33 KST에 설치된 파일의 해시를 후보와 대조했다. 실제 공개 원문을 다시 읽어 오전 증거의 제목과 설명이 같은지 확인했다. 잘못된 응답은 `SOURCE_PAGE_IDENTITY_UNPROVEN`으로 거절됐다. 회사 앱은 실행 중이며 전체 자료 112개의 ID와 보호 필드 해시가 반영 전과 같았다. 회사 제작 가이드는 109개이고 오늘 신규 가이드는 10개다. Google Docs의 본문 해시는 05시 완료 기록과 같았다. 예약 세 개는 모두 enabled·active이며 다음 전체 조사는 11월 16일 05시다. 대조 결과는 `verification.json`에 모았다. 앞선 검수의 역할별 호출 및 시작 실패 시험 확장은 별도 품질 후속으로 유지한다.

## 2026-11-11 · 실행 모델을 gemini-4-carbon-high로

- **왜.** 유호님 11-11 「제미나이 관련한 검수나 이미지 생성할 때나 딥리서치할 때 전부 카본(max)으로」([결정](../../docs/_ops/결정.md) · [운영 원칙](../../docs/AI_운영원칙.md#gemini-carbon)). 서버 agy 1.4.0의 두 계정 목록에 `gemini-4-carbon` low · medium · high가 있고 max는 없다(PC agy 1.5.5도 `--effort max`를 거절) — high가 가장 높다.
- **바꾼 것(03:32 KST, standby).** 역할 일곱의 service와 `60-agy-account.conf`(실제 실행 명령)의 `--model`, `agy-account.py` RUN_MODEL, `run-check.py`의 모델 대조 둘(받음 기록 · MODEL_MISMATCH), 역할 지시문 `prompts/*.input.jsonl`의 실행 모델 글, 두 서버 시험의 고정값. 25개 모두 `config-backups/20261110T183237Z-carbon`에 백업한 뒤 주인 · 권한 그대로 바꿨고, 저장소 옛 판과 해시가 같던 24개는 저장소 새 판을, 다르던 `agy-account-test.py`(서버 `0490367e…`, 저장소와 이미 달랐다) 하나는 그 안의 모델 이름만 바꿨다. timer는 건드리지 않고 `systemd-analyze verify` · `daemon-reload`만 했다.
- **확인.** full의 ExecStart가 `--model gemini-4-carbon-high` · 서버 시험 20/20 · 18/18 · `agy-account.py status --usage`의 두 계정 `runModelListed` true(주간 80% · 5시간 86% 남음) · 실행 사용자로 `agy -p … --model gemini-4-carbon-high` SUCCESS 6.7초. 해시 앞 16자리: `60-agy-account.conf` `c084807f1ccc7685` · `agy-account.py` `01af76a2b3b96b3f` · `run-check.py` `41c7fea5613202c1` · full.service `e8377843af8a42b0`. 헤르메스 상태판은 바꾸기 전 회차 기록(argon-high)도 모델 맞음으로 본다(`tools/hermes-synk/overview.cjs`).
- **되돌리기.** 위 백업 폴더의 파일(경로의 `/`를 `__`로 바꾼 이름)을 제자리에 되돌리고 `daemon-reload`.
- **참고.** 바꾼 뒤 첫 정규 회차는 11-11 05:00 KST full이다 — 그 회차 `run-status/full.json`의 model이 `gemini-4-carbon-high`이고 status가 complete인지 본다.

## 2026-10-25 · 월요일 스캔 셋(scan-lab·ai·platform)을 끔

- **왜.** 결과를 읽는 곳이 없다. 10-23부터 매일 19:30 「수요 스캔 + 기획 후보」(앱 예약 `synk-monday-trend-scan-2`)가 `tools/수요스캔/`으로 모으고, 그 지시문(10-25 확인)·[제작 방식 v2 §6](../../docs/마케팅/콘텐츠_제작방식_v2_20261002.md)·결정 10-23 「수요 스캔 매일」·「매일 게시 · 이해 관문」 행 어디에도 세 역할을 읽는 단계가 없다. `scan-read.cjs`를 부르는 예약·도구도 없었다(헤르메스 상태판은 이름표만, 07시 제작은 제작 절차만 따른다). 이어 읽게 하는 것도 득이 적다. 새 기준(v2 §1)의 근거는 「채널 평소보다 크게 튄 편」(정확한 조회수로 잰 평소 대비 배수)이고 질문·달력은 보조인데, 세 역할은 보이는 조회수로 고른 쇼츠·공식 발표·형식·달력을 모으는 10-19 판이라 그 근거가 못 된다. 주 한 번이라 매일 스캔에는 거의 늘 지난 자료이고, 잇자면 매일 예약 지시문에 단계를 더해야 한다(결정 10-23 「예약 작업 지시문 고침은 유호님 승인 뒤」·「지시문은 최소화」). 반면 회차마다 화면·백엔드 검수와 같은 Ultra 주간 몫을 쓴다 — 10-22에 yt-tt·meta-brand를 줄인 까닭과 같다.
- **바꾼 것(10-25 서버).** 세 timer만 `systemctl disable --now` 했다. 정규 회차는 한 번도 돌지 않았다(10-19 손 실행 셋뿐, 첫 회차가 10-26 01:00이었다). service·timer unit, 지시문, 결과 문서 셋과 `docs.json` 대응, 알림 정책, 서버 백업 대응은 그대로 두어 다시 켜기만 하면 된다. 끄기 전 상태와 timer unit 사본은 `config-backups/20261025T054605Z-monday-scan-off/`(끈 뒤 상태는 같은 폴더 `after.txt`).
- **헤르메스 상태판.** 꺼 둔 역할과 끈 날을 `configuration/paused.json`에 적는다(PC만 읽고 서버에 넣지 않는다). 상태판(`tools/hermes-synk/overview.cjs`)은 이 역할을 「꺼 둠」으로 보이고 timer 상태로는 알리지 않는다 — 실패는 그대로 알린다. 목록에 없는 역할의 timer가 꺼지면 전처럼 알린다. 목록을 먼저 올리고 timer를 꺼야 헛알림이 없다.
- **PC가 꺼져 있어도 서치가 돌게 하려던 10-19의 까닭.** 그때 수집을 서버로 옮긴 것은 느린 웹 서치를 PC와 Claude 세션 밖에서 돌리려던 것이고, 그 까닭은 그대로다. 다만 지금 느린 서치는 매일 스캔의 `tools/수요스캔/스캔.js`(yt-dlp)이고 PC에서 돈다. 세 역할이 돌아도 그 서치를 대신하지 못했다. 그 수집을 서버로 옮기는 일은 따로 본다(YouTube가 데이터센터 IP에 봇 확인을 더 자주 거는지부터). → 10-25 실측: 이 서버에서는 영상 재생 응답만 봇 확인에 걸려 길이가 비고 나머지는 읽혔다. 옮겨도 시간은 거의 그대로라, PC에서 유튜브 숫자를 Data API로 읽어 호출 수를 줄이게 바꿨다(네 브랜드 18.6분 → 7.6분, [수요 스캔 · 서버](../수요스캔/서버.md)).
- **다시 켜기.** 먼저 매일 수요 스캔이 결과를 읽도록 예약 지시문을 고친다(유호님 승인). 그다음 다른 역할이 돌지 않을 때 `sudo systemctl enable --now synk-argon-ultra-scan-<역할>.timer`를 하나씩 하고, `paused.json`과 아래 예약 표에서 그 역할을 고친다(`tests/argon-역할목록.test.js`가 둘을 맞춰 본다). timer를 시작한 그 자리에서 회차가 돌 수 있다([현장 노트](../../docs/현장노트/AI_CLI.md) 「timer 재시작」).

<a id="spare-1218"></a>
## 2026-12-18 예비 계정 변경

현재 `full` 회차는 77yuhbs로 시작하고 예비로 unmet29를 쓴다. 예비 계정에서 로그인, 권한 일치, 유료 전환 차단, 요청 모델과 주간 및 5시간 잔량을 확인한다. 자동 선택 기준은 종전과 같이 10%다. 과거 영수증에서 unmet25를 인식하되 새로 고르지는 않는다. 로그인할 때 이전 계정의 홈도 가린다. 아래 10월 기록은 당시 상황이다.

## 2026-10-22 · unmet25 예비 로그인과 회차별 계정 고르기

- **왜.** 유호님이 unmet25를 Google AI Ultra 가족 계정으로 더했다(Gemini 웹 몫은 계정마다 따로지만 공식 CLI 몫은 같은 몫이다 — 아래, [결정](../../docs/_ops/결정.md) 10-22). 77yuhbs의 Gemini 주간 남은 몫이 10% 아래이거나 막히면 unmet25로 바꿔 쓴다. 이 두 Ultra 계정 말고 다른 계정·모델·유료 API로는 넘기지 않는다.
- **로그인 자리.** 실행 사용자는 그대로(`synk-argon-ultra`)이고 agy HOME만 나눴다. unmet25는 `/var/lib/synk-argon-unmet25`(0700, 같은 사용자 소유)다. agy는 D-Bus 없는 Linux에서 자격을 `$HOME/.gemini/antigravity-cli/` 파일로 둔다.
  - 별도 OS 사용자로 가지 않은 까닭: Docs 쓰기(`docs-io.py` → gws, unmet23)가 agy의 자식으로 같은 사용자에서 돈다. 사용자를 나누면 gws 로그인을 새 사용자에서 다시 해야 하는데, 그러려면 OAuth 클라이언트 파일을 사용자끼리 복사하거나 새로 만들어야 한다. 지시문·로그·상태·잠금·알림(`RUN_UID`)·서버 백업도 두 벌이 된다.
  - 로그인은 77yuhbs HOME을 가린(`InaccessiblePaths`) `systemd-run --pty` 안에서 한다. 브라우저 승인과 코드 붙여넣기는 유호님이 한다(아래 「로그인」).
  - 두 settings.json의 `permissions`는 같다. deny에는 두 계정의 토큰·settings와 gws 폴더가 모두 들어 있다(`configuration/agy-settings.example.json`).
- **고르기.** 7역할 service의 drop-in `production-dropins/60-agy-account.conf`가 `ExecStart`의 agy 앞에 `agy-account.py launch`를 끼운다. 회차를 시작할 때 다음 순서로 계정을 고르고, 같은 agy 명령을 HOME만 바꿔 exec한다.
  1. 77yuhbs HOME에서 `agy -p /usage`(모델 토큰 0)로 몫을 본다. Gemini 주간 남은 몫(5시간 칸이 있으면 그것도)이 10% 이상이면 77yuhbs로 돈다.
  2. 아니거나 확인이 실패하면 unmet25를 본다. 권한이 같고, 유료 크레딧이 꺼져 있고, 실제 로그인이 unmet25이고, 몫이 10% 이상이고, **`agy models`에 회차 모델(`gemini-4-argon-high`)이 있을 때만** unmet25로 돈다.
  3. 그 밖의 경우와 예외는 모두 77yuhbs다.
- **unmet25에는 아직 Argon이 없다(10-22 확인).** 로그인 뒤 서버 agy에서 unmet25의 `agy models`는 gemini-3.8-flash(high·medium·low)·claude-sonnet-4-6·claude-opus-4-6-thinking·gpt-oss-120b뿐이었다. `/usage`도 주간 칸만 있었다(5시간 칸 없음). 같은 날 17시 Gemini 웹에서도 unmet25는 Ultra가 아니었다(요금제 배지 없음, 「업그레이드」 권유, 4 Argon·3.1 Pro 잠김, Deep Think 없음). 가족 계정에 AI 혜택이 아직 붙지 않은 것이었다. 그래서 위 2번의 모델 확인을 넣었다.
- **혜택이 붙은 뒤: Gemini 몫은 77yuhbs와 같은 몫이다(10-22 17:25 KST 무렵 실측).** 유호님이 가족 공유 설정을 확인한 뒤 unmet25 목록에 gemini-4-argon low·medium·high가 생겼다(`runModelListed` true). 그런데 두 계정의 `/usage`가 같았다. Gemini 주간 남은 몫은 둘 다 0.14341440796852112에 초기화 2026-10-24T03:06:00Z였고, 5시간도 0.7296489477157593에 08:41:00Z였다. 가족 계정은 공식 CLI에서 77yuhbs의 Ultra 몫을 함께 쓰므로, 77yuhbs가 다 돼 갈 때 unmet25로 바꿔도 몫이 늘지 않는다. 실행기는 그대로 둔다 — 둘 다 10% 아래면 `AUTO_UNMET25_ALSO_LOW`로 77yuhbs에 남으니 해가 없다. 77yuhbs 로그인이 끊기거나 확인이 실패한 회차를 unmet25가 이어받는 예비 로그인으로는 쓸모가 있다. 다른 몫을 가진 계정이 생기면 `ACCOUNTS`에 더하는 자리다. 17:31 KST에 다시 재도 두 계정이 같았다(주간 0.1314343959093094·5시간 0.7117289304733276, 초기화 시각도 같음). 그때 실행·기록 없이 `choose`만 불러 보니, `mode unmet25`면 `MODE_UNMET25`로 unmet25를 골랐고 auto는 `AUTO_77YUHBS_OK`였다. 그러니 auto에서 unmet25가 실제로 쓰이는 때는 77yuhbs 로그인이나 확인이 실패한 회차뿐이다. 같은 무렵(17:22~27) Gemini 웹에서도 unmet25가 Ultra로 바뀌었다(배지가 생기고 4 Argon이 열림). 웹 몫은 17:40 실측에서 계정마다 따로였다. 그러니 「같은 몫」은 agy 계기에만 해당한다([AI 계정과 크레딧](../../docs/AI_계정과_크레딧.md#아르곤-계정)). 이 결론은 같은 토큰을 두 번 읽은 결과가 아니다. 회차마다 두 HOME의 agy 계정 줄(`authenticated successfully as`)이 각각 77yuhbs·unmet25였다.

  결정은 `run-status/ROLE.agy-account.json`과 stderr 한 줄, run-check 상태·영수증의 `agyAccount`에 남는다.
- **바꾸는 명령(서버 root).** 모드는 다음 회차부터 적용되고 daemon-reload가 필요 없다.

  ```sh
  sudo python3 /opt/synk-argon-77yuhbs/agy-account.py status --usage   # 모드·두 로그인·몫·역할별 마지막 고르기
  sudo python3 /opt/synk-argon-77yuhbs/agy-account.py mode unmet29     # unmet29로 고정
  sudo python3 /opt/synk-argon-77yuhbs/agy-account.py mode auto        # 기본(위 규칙)
  sudo python3 /opt/synk-argon-77yuhbs/agy-account.py mode 77yuhbs     # 확인 없이 77yuhbs만(이전 동작)
  ```

  권한 줄을 바꾸면 `sync-settings`로 현재 예비 계정 settings에 같은 권한을 옮긴다(옮기기 전 사본은 같은 폴더의 `settings.json.bak-<UTC>`). 권한이 다르면 예비 계정을 고르지 않는다. `status`·`sync-settings`는 root로 불러도 실행 사용자로 다시 돌아, root가 실행 사용자 폴더의 링크를 따라가지 않는다. 완전히 되돌릴 때는 7역할 `service.d/60-agy-account.conf`를 지우고 `systemctl daemon-reload`만 한다(timer는 재시작하지 않는다).
- **로그인(다시 할 때도).** 10-22 16:55 KST 무렵 unmet25로 로그인했다(`lastSignedIn` unmet25@gmail.com, 토큰 0600, 77yuhbs HOME은 가린 채). 다시 할 때는 PC 터미널에서 `node tools/argon-schedules/agy-login.cjs unmet25`를 친다. 그러면 서버의 `agy-account.py login unmet25`가 그 계정 HOME에서만 도는 대화형 로그인 화면을 띄운다(77yuhbs HOME은 가림). 「1. Google OAuth」에서 Enter → 뜬 주소에서 unmet25로 허용 → 브라우저에 나온 코드를 붙여 넣고 Enter. 끝나면 Ctrl+D 두 번으로 나온다. `-p`로 띄우면 60초만 기다리므로 쓰지 않는다([현장 노트](../../docs/현장노트/AI_CLI.md)). 유호님이 원격이라 앱 터미널이 안 보였던 10-22에는 다른 방법을 썼다. 로그인 화면을 서버 안 임시 unit에서 띄우고, PC 바탕화면의 「unmet25 로그인 코드」 창이 받은 코드를 ssh로 그 화면에 넣었다(코드는 Claude를 거치지 않음, 현장 노트 같은 항목). 확인은 `status --usage`의 `lastSignedIn`·`usage`·`runModelListed`다.
- **설치·확인(10-22).**
  - 준비: 15:12 KST에 설정을 백업했다(`config-backups/20261022T061207Z-unmet25-login`). unmet25 HOME을 만들고 두 settings의 거절 목록을 맞췄으며, 이때 77yuhbs 토큰 파일은 그대로였다.
  - 설치: 15:53 KST에 실행기와 run-check를 넣었다. 16:01 KST에 3차 검수판, 17:03 KST에 모델 확인을 넣은 4차 판으로 바꿨다(백업 `config-backups/20261022T065308Z-…`·`070115Z-…`·`080249Z-agy-account-install`). 해시 앞 16자리는 agy-account.py `efaa3bafca4f7eea`·run-check.py `6c88b7fc8cc07b15`다. 모드는 auto이고, 7역할 drop-in을 넣었다. `systemd-analyze verify`는 경고 없이 통과했고 daemon-reload만 했다(timer NEXT 그대로). 서버 python 시험 20·18·24·9개가 통과했다.
  - 로그인 뒤 확인(17:0x KST): `status --usage`에서 77yuhbs는 주간 14.4%·5시간 73.0%·`runModelListed` true, unmet25는 주간 100%·5시간 칸 없음·`runModelListed` false였다. `mode unmet25`로 잠시 고정하고 실제 명령 꼴(`--model gemini-4-argon-high`)로 끝까지 돌리자 `MODE_UNMET25_NO_MODEL` → 77yuhbs였다(stdout 0바이트). 그 뒤 auto로 되돌렸다. `run-status/full·synkbrief.agy-account.json`의 지금 값은 이 시험 기록이고, 다음 정규 회차가 덮어쓴다.
  - 끝까지 돌려 보기: 역할 service와 같은 격리의 임시 unit에서 `launch synk-argon-ultra-full -- agy --help`를 돌렸다. 77yuhbs(주간 15.3%·5시간 76.7%, 실제 로그인 77yuhbs)를 골랐고 stdout은 0바이트였으며, 결정 기록은 0600으로 남았다. Docs·모델 토큰은 쓰지 않았다.
  - 검수: 아르곤·GPT 검수를 세 차례 거쳤다(`.tmp/검수/agy-unmet25-20261022*`). 1차는 아르곤 0건·GPT 3건(P0 1·P2 2, 반영 3)이었다. P0은 root로 돈 `sync-settings`가 실행 사용자 폴더의 링크를 따라 root 파일을 읽고 쓸 수 있던 것이다. 2차는 아르곤 0건·GPT 2건(P2, 반영 2), 3차(로그인 띄우기 추가)는 둘 다 0건이었다. 4차(모델 확인·5시간 칸 선택)는 아르곤 0건·GPT 1건(P2 — 보이는 5시간 칸 값이 틀리면 확인 실패로, 반영)이었다.

## 2026-10-22 · agy `date` 허용을 정확 일치로 좁혀 파일 읽기 변형을 막음

- **왜.** allow의 `command(/usr/bin/date -u +%Y-%m-%dT%H:%M:%SZ)`은 [공식 권한 문서](https://antigravity.google/docs/permissions?tab=cli)대로 **낱말 단위 앞부분 일치**다. 그래서 그 접두어로 시작하는 `… -f <파일>`·`… --file=<파일>`처럼 뒤에 인자를 덧붙인 꼴도 허용된다. GNU `date`의 `-f`/`--file`은 파일을 날짜 목록으로 읽어 줄마다 「invalid date ‘<줄>’」을 찍으므로, 실행 사용자가 읽는 파일 내용이 모델의 도구 출력으로 들어올 수 있다. `read_url(*)`가 열려 있어 조사 중 읽은 페이지의 프롬프트 주입과 합치면 밖으로 나갈 수 있는 길이다. deny의 `read_file(...)`은 `command`를 막지 못한다.
- **고침.** 그 한 줄을 끝을 고정한 정확 허용 `command(regex:^/usr/bin/date -u \+%Y-%m-%dT%H:%M:%SZ$)`으로 바꾼다(저장소 예시 `configuration/agy-settings.example.json`). `command(regex:...)`는 명령 **전체**에 적용된다 — 2026-10-22 서버 실측으로 확인했다(아래 「빈틈 확인·반영」). 그래서 정상 회차의 `/usr/bin/date -u +%Y-%m-%dT%H:%M:%SZ` 호출만 통과하고 뒤에 `-f <파일>`·`--file=<파일>`이 붙으면 일치하지 않아 headless에서 자동 거절된다. `+`는 RE2 메타문자라 `\+`로 escape한다(JSON에선 `\\+`). 변형 deny 열거는 `-f`/`-fFILE`/`--file=`/`--fi=`(약어) 등을 놓치기 쉽고 정상 호출을 잘못 막을 위험이 있어 택하지 않았고, date 허용 제거는 scan·synkbrief 회차의 UTC 조회가 깨지므로 피했다. 다른 `command(...)` 허용 줄은 `docs-io.py <동작> <역할>` 꼴로, docs-io가 인자 개수를 엄격히 검사해 덧붙임을 막으므로 같은 빈틈이 없다. 두 settings는 `agy-account.py sync-settings`로 같게 맞춘다(권한이 다르면 unmet25를 고르지 않는다).
- **빈틈 확인·반영(2026-10-22 서버 실측).** standby(`synk-company-2`)에서 실행 사용자(`synk-argon-ultra`) 실제 HOME에 agy 자체 인증으로, 가짜 날짜 파일(센티넬 줄)만 읽어 확인했다(토큰은 읽거나 복사하지 않고, Docs·예약 회차는 건드리지 않음). ① 반영 전: 라이브 설정이 `… -f <가짜파일>`을 **거절 0으로 실행**해 센티넬이 도구 출력에 샜다(빈틈 재현). ② 백업: 두 settings를 `config-backups/20261022T083407Z-agy-date-exact/`에, unmet25는 같은 폴더의 `settings.json.bak-…`에 남겼다. ③ 반영: 77yuhbs allow의 date 줄을 위 regex로 정확 문자열 교체(JSON 재직렬화 없이)하고 `sync-settings`로 unmet25에 같은 권한을 옮겼다(두 권한 해시 일치 `9f32636a…`, `spareSettingsOk=true`). ④ 반영 후(명령별 단일 실측, 거절이 어느 명령인지 분명하게): 정상 호출은 **거절 0**으로 `2026-10-22T08:34:24Z`를 냈고(통과), `-f`·`--file=` 변형은 각각 **거절 1**(차단, 센티넬 유출 없음). 이로써 agy regex가 명령 전체 일치임이 실측으로 확정됐다(GPT 검수 GA1의 낱말 단위 우려 해소). 참고: 다음 정규 회차(yt-tt 20:00·meta-brand 23:00 KST)가 거절 0으로 complete인지는 `scan-read.cjs`·run-status로 뒤에 확인한다.

## 2026-10-20 · 저장을 끝낸 뒤 연결이 끊긴 회차를 실패로 치던 것 고침

- **증상.** 10-19 고침 뒤에도 yt-tt 20:00·meta-brand 23:00·yt-tt 10-20 08:00(KST)이 `CLI_FAILED_OR_DENIED`로 실패 메일을 냈다. 거절된 도구는 0개였다.
- **원인.** 세 회차 모두 Argon이 조사·검증·Docs 저장을 끝내고 완료 표식까지 냈는데, 마지막에 모델 API 연결이 끊겨(「The stream was interrupted」·「stream idle timeout (5m0s)」) 공식 CLI가 결과 상태를 `ERROR`로 남겼다. 한 회차는 끊겼다 이어진 흐름의 조각(` Cui`)이 표식 앞줄에 붙었다. `run-check.py`는 상태가 `SUCCESS`가 아니면 문서를 보지 않고 실패로 쳤다. 표식의 문서 SHA가 다음 회차 시작 때(마지막 회차는 지금) 읽은 문서 SHA와 셋 다 같아, 문서는 실제로 갱신돼 있었다.
- **고침(10-20 13:32 KST 서버 반영).** 거절이 하나라도 있으면 여전히 실패다. 상태가 `ERROR`여도 완료 표식(이때만 처음 세 줄 안)이 있고 Docs를 다시 읽은 SHA가 표식과 같으면 `complete`로 치고, `cliStatus`·`cliError`를 상태 파일에, `cliStatus`만 회차 영수증에 남긴다. 「변경 없음」 표식이나 표식 없는 `ERROR`는 그대로 실패다. `SUCCESS` 회차의 「표식은 첫 줄」 규칙은 바꾸지 않았다. 서버 사본은 `/var/backups/synk-argon-config/run-check.py.20261020T043208Z`.
- **확인.** 오프라인 시험 17개(새 3개는 고치기 전 판에서 실패)가 이 PC와 서버 python 양쪽에서 통과했다. 서버 해시 run-check.py `226ef5ee72442f2b`(앞 16자리).

## 2026-10-19 · 권한 빈틈 고침과 월요일 스캔 수집

- **증상과 원인.** 10-18 전환 뒤 6회 가운데 4회(yt-tt 20:00·08:00, meta-brand 23:00, full 05:00 KST)가 `CLI_FAILED_OR_DENIED`였다. Argon이 회차마다 스스로 고른 도구 — 도우미 원문 보기(`view_file /opt/synk-argon-77yuhbs/docs-io.py`)나 임시 `python3 -c` 명령 — 가 허용 목록 밖이라 headless에서 자동 거절됐고, 그 뒤 빈 응답으로 끝났다. `run-check.py`는 거절이 하나라도 있으면 실패로 친다. 타이머·PC·사용량 한도 문제는 아니었다. 상세는 [현장 노트 AI_CLI](../../docs/현장노트/AI_CLI.md).
- **고침(10-19 10:48 KST 적용).** `settings.json` allow에 `read_file(/opt/synk-argon-77yuhbs)` 한 줄(도우미·검증기 원문, 비밀값 없음)만 더했다. 인증 폴더·토큰·설정 읽기 거절은 그대로다(거절이 허용보다 앞선다). 네 지시문 끝에 「도구 규칙」(적힌 docs-io·date 명령만, 페이지는 read_url·view_file로, 거절돼도 결과를 끝까지 저장)을 붙였다. 임시 명령 허용은 넓히지 않았다. 서버 백업 `config-backups/20261019T014821Z`.
- **월요일 스캔 수집 역할 셋.** `scan-lab`(LAB 한국어 학습 쇼츠·학습자 질문·달력 연계·우리 채널 공개 숫자), `scan-ai`(공식 AI 발표·국내 보도·한국어 AI 쇼츠·커뮤니티 질문·제작기 트렌드), `scan-platform`(플랫폼 변화·형식/소리 트렌드·2~6주 달력). 지시문은 `weekly-scan-prompts.py`가 `production-inputs/scan-*.{prompt.txt,input.jsonl}`로 만든다. 결과는 unmet23의 새 문서 셋(`configuration/docs.json`)에 JSON 한 개 + 마지막 줄 `SYNK_WEEKLY_SCAN_COMPLETE`로 저장한다. `docs-io.py validate_weekly`는 모양(역할·주간 날짜·항목의 제목/주소/출처 종류)만 검사하고 회사 앱 검증기는 쓰지 않는다. 내용 사실은 월요일 Claude 검수가 다시 확인한다.
- **읽는 통로.** PC의 `node tools/argon-schedules/scan-read.cjs`가 GCE API로 standby의 지금 주소를 읽고, `~/.ssh/known_hosts_synk_argon`(별칭 `synk-argon-standby`)에 고정한 호스트 키로 SSH에 붙어 `docs-io.py read`와 회차 상태만 가져온다. 결과는 `.tmp/weekly-scan/<날짜>/`. 크롬 확장이나 Google Drive 연결 없이 읽는다. SSH가 막히면(이 PC 공인 IP가 허용 목록 밖) 출력에 문서의 `/mobilebasic` 읽기 주소가 나온다. `--매일`을 붙이면 매일 도는 제작 인사이트 넷(full·yt-tt·meta-brand·synkbrief)의 문서 원문과 회차 상태를 `.tmp/daily-argon/<날짜>/`에 받는다(2026-10-20, 1일 1편 예약 작업용 — 형식이 역할마다 달라 해석하지 않고 원문만, 회차가 오늘·어제 끝났으면 fresh).
- **Claude 쪽.** 10-19에는 월요일 09:30 데스크톱 예약 `synk-monday-trend-scan-2`(부하 분산 지연으로 실제 09:44, 우회 권한 모드로 저장)가 위 도구로 원자료를 읽고 검수해 `docs/마케팅/트렌드스캔/<월요일>.md`를 썼다. 10-23부터 이 예약은 매일 19:30 「수요 스캔 + 기획 후보」로 바뀌어 `tools/수요스캔/`으로 모으고 `docs/마케팅/트렌드스캔/<오늘>.md`를 쓰며, 위 세 역할의 결과(`scan-read.cjs`)는 읽지 않는다(10-24 예약 지시문 확인, [제작 방식 v2 §6](../../docs/마케팅/콘텐츠_제작방식_v2_20261002.md)). 그래서 10-25에 세 timer를 껐다(위 「2026-10-25」). 데스크톱 예약은 PC가 깨어 있고 앱이 켜져 있어야 돌며, 놓치면 켜질 때 한 번 따라 돈다(공식 문서).
- **확인(10-19).** 고친 뒤 첫 회차 meta-brand 11:00 KST가 complete·거절 0이었다. yt-tt 14:00 정규 회차도 complete·거절 0(14:00~14:14, 문서 35,582자·완료 표식)이다. 배포 뒤 서버 시험 24/24·systemd verify·logrotate가 통과했고, 서버 해시는 docs-io.py `f8dc64a2469ab62c`·run-check.py `6760fa8e01b1c520`·alert-event.py `50f8400c270a5d3f`·docs.json `0d07ca0e5793c4a8`(앞 16자리)다. scan-lab을 손으로 한 번 돌렸다(`systemctl start --no-block`, 11:21~11:46 KST). 결과는 complete·`gemini-4-argon-high`·거절 0, 항목 43개(5구역), 문서 46,048자, 끝줄 완료 표식이었다. PC `scan-read.cjs`로도 이번 주(weekOf 2026-10-19) 자료로 읽혔다. 영상 항목 3개는 공개 oEmbed 제목과 맞았다. 같은 날 scan-ai(14:14~14:35, 항목 35, 문서 26,559자)와 scan-platform(14:36~14:54, 항목 21, 문서 16,632자)도 손으로 돌렸다. 정규 회차와 겹치지 않게 yt-tt가 끝난 뒤 하나씩 돌렸고, 둘 다 complete·거절 0·완료 표식이었다. 이어 `scan-read.cjs`로 세 역할 모두 이번 주 자료로 읽혔다(종료 코드 0).
- **실패 메일(10-19 14:07).** 전용 Cloud Monitoring 정책 `8330051917313971027`의 조건이 `full|yt-tt|meta-brand|synkbrief`만 걸러, 새 셋이 실패해도 기록만 남고 메일이 오지 않았다. 조건의 역할 목록에만 `scan-lab|scan-ai|scan-platform`을 더했다. 채널(unmet27 메일), 문서, 묶음 간격, 조건 이름은 그대로다. 바꾸기 전후 정책과 대조 결과는 `.tmp/argon-alerts-20261019/`에 있다. 10-18 03:00Z 뒤의 실패 기록은 넓히기 전과 같은 6건(합성 시험 2·실제 실패 4)이 잡혔다. 다시 읽을 때 `labelExtractors` 칸 순서가 바뀌어 돌아오니, 비교는 키를 정렬해서 한다.

## 계정 기준

2026-10-18 사용자 확정: 예약을 포함한 모든 아르곤 실행은 `77yuhbs@gmail.com` Ultra, 업무 문서 저장은 `unmet23@gmail.com`으로 통일한다. 상위 기준은 [AI 운영 원칙](../../docs/AI_운영원칙.md#역할)이다. PC의 웹·앱·CLI에서도 아르곤 작업을 시작할 때 실제 실행 계정을 확인한다. unmet23의 Argon 권한 해결·실행 계정 이전은 현재 후속 작업에서 종료했다.

2026-10-22 사용자 확정으로 당시 Ultra 가족 계정이 예비로 더해졌다. 12월 18일부터는 [현재 예비 계정 기준](#spare-1218)을 따른다. Docs 저장 계정은 어느 쪽이든 unmet23이다.

## 실행 구조

- Linux systemd가 **공식 Antigravity CLI `agy`를 실행**한다. 10-22부터는 `agy-account.py launch`가 계정(agy HOME)만 고르고 같은 명령을 exec한다. 고정 모델은 `gemini-4-argon-high`, 실행 구독은 `77yuhbs@gmail.com`의 Ultra 계정이고 규칙에 닿은 회차만 `unmet25@gmail.com` Ultra다. 다른 모델이나 유료 API로 자동 대체하지 않는다.
- `docs-io.py`는 Google Workspace CLI(`gws`)를 통한 지정 Google Docs의 읽기·백업·revision 충돌 방지·쓰기·본문 재읽기만 처리한다. `snapshot`은 본문을 비공개 작업 파일로 저장하고 짧은 메타데이터를 반환한다. 설치한 `gws` 0.22.5는 자체 버전 출력에 Google의 공식 지원 제품이 아니라고 명시한다. 공식 Antigravity CLI `agy`의 지원 상태와 혼동하지 않는다.
- 10-18 15:29 보완: 창작 조사 3종의 `validate`와 `write`는 실제 회사 앱에서 가져온 엄격한 `validateResearchReport`를 먼저 실행한다. `/opt/synk-argon-77yuhbs/report-contract/`의 두 회사 모듈·`validate-report.mjs`·SHA manifest가 한 세트다. 77yuhbs 모델 계정과 unmet23 Docs 계정은 그대로이며 새 모델·LLM 호출은 없다. 검사 실패는 기존 Doc에 쓰기 전에 멈추고, producer는 같은 조사 시각·근거를 유지한 로컬 형식 교정만 할 수 있다.
- `run-check.py`는 시작 시 Docs 기준 해시를 보존하고, 종료 시 실제 모델·대화 ID·도구 거절 여부·완료 표식·Docs 재읽기 해시를 대조한다. 두 Python 파일은 LLM을 실행하지 않는다.
- 종료 영수증은 `run-status/history/ROLE-INVOCATION_ID.json`에도 0600으로 보관한다. 다음 회차가 최신 상태를 바꿔도 실행 시각·실제 모델·문서 해시를 확인할 수 있고, 영수증에는 보고서 본문과 revision을 넣지 않는다.
- 원격 로그와 상태는 실행 사용자 전용이다. 공용 잠금으로 실행 중복을 거절하고, systemd는 자동 재시작하지 않는다. 실패한 쓰기를 결과 확인 없이 다시 실행하지 않는다.
- 인증 토큰·OAuth 비밀값·실제 계정 설정·백업 본문·실행 로그는 이 폴더에 포함하지 않는다. PC 앱 로그인과 예약 서버의 OS 사용자는 분리되어 있다.

## 보존 파일

| 파일 | 서버 배치 위치/용도 |
|---|---|
| `docs-io.py`, `run-check.py` | `/opt/synk-argon-77yuhbs/`, root 소유 0755 |
| `docs-io-test.py`, `run-check-test.py` | 가짜 Docs 응답과 임시 파일만 사용하는 오프라인 시험 |
| `validate-report.mjs`, `validate-report.test.mjs` | 저장 전 회사 v1 스키마와 담당 source 범위를 검사한다. 서버 entrypoint는 `report-contract/validate-report.mjs`; 실제 앱에서 추출한 `creative-research.mjs`·`organization.mjs`와 세 파일 SHA를 담은 `manifest.json`을 함께 배치한다. |
| `production-units/` | `/etc/systemd/system/`의 7개 service·7개 timer(10-19 월요일 스캔 셋 추가, 그 셋의 timer는 10-25부터 꺼 둠)·공용 slice, root 소유 0644 |
| `production-inputs/*.input.jsonl` | `/var/lib/synk-argon-77yuhbs/prompts/`, 실행 사용자 소유 0600; 공식 CLI의 user event 한 줄 |
| `production-inputs/*.prompt.txt` | 같은 지시문의 사람이 읽을 수 있는 원문 |
| `synk-argon-ultra.logrotate` | `/etc/logrotate.d/synk-argon-ultra`, root 소유 0644; 실행·후처리 중에는 회전하지 않음 |
| `alert-event.py`, `alert-event-test.py` | `/opt/synk-argon-77yuhbs/`, 오류 고정 코드 전송·비공개 outbox·전송 ack·오프라인 시험 |
| `alert-units/` | `/etc/systemd/system/`, OnFailure 처리·5분 재전송·수동 합성 시험 unit |
| `production-dropins/50-failure-alert.conf` | 7개 운영 `synk-argon-ultra-ROLE.service.d/`, 공통 OnFailure 연결 |
| `production-dropins/60-agy-account.conf` | 7개 운영 `synk-argon-ultra-ROLE.service.d/`, root 소유 0644(10-22). `ExecStart`를 `agy-account.py launch %N -- agy …`로 바꾸고 `ReadWritePaths=-/var/lib/synk-argon-unmet25`를 더한다 |
| `agy-account.py`, `agy-account-test.py` | `/opt/synk-argon-77yuhbs/agy-account.py`, root 소유 0755(10-22). 회차별 계정 고르기·`status`·`mode`·`sync-settings`. 모드 파일 `/etc/synk-argon-77yuhbs/agy-account.json`은 root 소유 0644(없으면 auto). 시험은 가짜 `/usage` 응답과 임시 폴더만 쓴다 |
| `alert-policy.json` | 전용 Cloud Monitoring 정책 원문. 같은 이름·ID의 기존 정책을 먼저 조회하고 중복 생성하지 않음 |
| `configuration/docs.json` | `/etc/synk-argon-77yuhbs/docs.json`, root 소유 0644; 승인된 7개 역할의 문서 ID(10-19 월요일 스캔 셋 추가). `docs-io.py`의 역할 목록, 예비 노드 서버 백업의 `tools/server-backup/argon-capture.py`(`EXPECTED_DOCS`)와 정확히 같아야 하므로 셋은 함께 바꾸고 서버에도 함께 넣는다. 서버 백업 쪽 어긋남은 `node --test tools/server-backup/backup.test.cjs`가 잡는다(10-20 이 셋째를 빠뜨려 07:11 서버 백업이 실패했다). PC 매일 백업의 `Argon백업.js`는 이 파일을 직접 읽는다 |
| `configuration/paused.json` | 꺼 둔 역할 → 끈 날(10-25 월요일 스캔 셋). 서버에 넣지 않는다 — 헤르메스 상태판이 이 역할의 꺼진 timer를 알리지 않게 PC에서만 읽는다. 끄거나 다시 켤 때 아래 예약 표와 함께 고친다 |
| `weekly-scan-prompts.py` | 월요일 스캔 세 역할의 지시문 생성기(저장소에서만 실행, LLM 호출 없음) |
| `scan-read.cjs` | PC에서 월요일 스캔 결과를 읽는 도구(읽기 전용, SSH). 셋을 끈 10-25부터는 10-19 마지막 결과만 읽힌다. 주소 읽기·호스트 키를 `agy-login.cjs`에 내보낸다 |
| `agy-login.cjs` | PC에서 서버 agy 로그인 화면을 이 터미널에 띄우는 도구(12-18, `node tools/argon-schedules/agy-login.cjs unmet29`). 비밀번호·토큰은 지나가지 않는다 |
| `configuration/agy-settings.example.json` | 아래 복원 설명에 따라 별도 HOME의 `settings.json`에 반영하는 비밀값 없는 설정 예시 |

예약 시각은 모두 `Asia/Seoul`이다. `Persistent=false`라 서버 중단 중 놓친 실행을 재부팅 때 몰아서 실행하지 않는다.

| 역할 | 예약 시각 |
|---|---|
| `full` | 매일 05:00 |
| `yt-tt` | 꺼 둠(12-01부터 · 그전 매일 20:00, 10-22까지 08:00·14:00·20:00) |
| `meta-brand` | 꺼 둠(12-01부터 · 그전 매일 23:00, 10-22까지 11:00·17:00·23:00) |
| `synkbrief` | 꺼 둠(12-02부터 · 그전 월·수·금 09:00) |
| `scan-lab` | 꺼 둠(10-25부터 · 그전 월 01:00, 월요일 스캔 수집 10-19 추가) |
| `scan-ai` | 꺼 둠(10-25부터 · 그전 월 02:00, 월요일 스캔 수집 10-19 추가) |
| `scan-platform` | 꺼 둠(10-25부터 · 그전 월 03:00, 월요일 스캔 수집 10-19 추가) |

2026-10-22 유호님 확정으로 yt-tt·meta-brand를 하루 세 번에서 한 번으로 줄였다. 회차 기록(10-18~22)에서 두 역할이 회차마다 입력 약 9만~13만·출력 약 3만7천~4만1천 토큰을 써서, 출력에 무게를 둔 추정으로 예약 전체 사용량의 약 3분의 2였다. 같은 Ultra 주간 몫을 화면·백엔드·문항 검수와 나눠 쓰는데 주간 몫이 이틀을 남기고 20%까지 내려가 있었다. 남긴 시각은 07시 1일 1편 제작(`scan-read.cjs --매일`, 오늘·어제 끝난 회차를 신선으로 친다) 바로 전의 저녁 회차다. 서버 적용 기록은 아래 「상태와 실패 확인」의 조회로 본다. 월요일 스캔 셋을 끈 까닭은 위 「2026-10-25」에 있다.

2026-10-28 다시 잰 회차 비용(읽기 전용): 회차 하나가 Ultra 주간 몫에서 yt-tt·meta-brand 약 0.7%(입력 약 13.6만~13.8만·출력 4만~4.3만·생각 0.7만·캐시 읽기 75만~86만 토큰), full 약 0.9%(14.2만·3.8만·1만·146만), synkbrief 약 0.4%(7.8만·2.3만·0.5만·38만)다. 환산은 같은 주 PC 아르곤 검수 537건의 앞뒤 몫과 토큰에서 얻은 「1% ≈ 입력 100만 토큰 상당」(출력·생각 ×8, 캐시 읽기 ×0.25로 셈)이고, 회차 시작 기록의 몫(10-28 full 05:00 54% → synkbrief 09:00 53%)과도 맞는다. 지금 예약으로는 한 주에 약 17%다. 10-24 12:06~10-28 21:06에 쓴 54%는 PC 아르곤 검수 343건 43.2%(건당 평균 0.12%)와 서버 15회 약 10.5%로 나뉜다 — 주간 몫을 바닥내는 쪽은 예약이 아니라 PC 검수다([AI 계정과 크레딧](../../docs/AI_계정과_크레딧.md#아르곤-계정)). 회차 토큰은 `logs/ROLE.stream.jsonl`의 result 사건을 영수증의 `conversationId`로 짝지어 읽는다 — 로그에는 최근 회차만 남아(10-28엔 다섯 회차) 영수증의 `offset`으로 찾으면 다른 회차 값을 읽는다.

## 상태와 실패 확인

서버에서 다음 조회 명령을 사용한다. 상태 파일의 `complete`는 Docs까지 대조한 결과이고 `no-change`는 시작·종료 본문 해시가 같은 결과다. CLI 종료 코드 0이나 `SUCCESS`만으로 완료를 판정하지 않는다.

```sh
systemctl list-timers --all 'synk-argon-ultra-*.timer'
systemctl show synk-argon-ultra-synkbrief.service -p ActiveState -p Result -p ExecMainStatus
sudo cat /var/lib/synk-argon-77yuhbs/run-status/synkbrief.json
journalctl -u synk-argon-ultra-synkbrief.service --since today
```

다른 역할은 명령의 `synkbrief`를 해당 역할로 바꾼다. 상세 원인은 비공개 `logs/ROLE.stream.jsonl`·`logs/ROLE.stderr.log`에서 확인하되 원문 전체나 인증 정보를 외부로 복사하지 않는다. 모델 불일치, 도구 거절, Docs 충돌, 결과 불명확 시 자동 대체·재시도 없이 원인을 확인한다.

2026-10-18 장애 알림을 별도 Cloud Monitoring 정책 `8330051917313971027`에 연결했다. 기존 운영 이메일 채널을 재사용하며, 기존 회사 서버의 경보 정책은 그대로다. 4개 운영 service의 OnFailure가 `synk_argon_ops` 로그에 역할·고정 오류 코드·실행 식별자만 전송한다. root 전용 `/var/lib/synk-argon-alerts/`의 outbox는 전송 실패를 보관하고 5분마다 재전송한다. 전송 ack와 고정 insertId로 중복 전송을 줄이며, 이 과정에서 AI나 Docs를 실행하지 않는다.

12:31·12:38 KST 합성 실패가 OnFailure → Cloud Logging 기록 → ack까지 성공했고, 12:38 Google Cloud Alerting 메일의 실제 수신을 기존 운영 Gmail에서 확인했다. 제목의 `alert-test`, 본문의 `SYNTHETIC_ALERT_TEST`·`SYNK_ARGON_ALERT_TEST_20261018`, 정책·서버 식별자가 일치했다(incident `0.odyhzmwcnmzg`). 수신 증거는 `.tmp/argon-alerts-20261018/email-receipt.json`·`email-receipt-ax.txt`·`email-receipt.png`에 보존한다. 시험 메일을 추가로 보내지 않는다.

13:16 KST 사용자 앱 재시작 뒤 Chrome 연결이 복구돼 메일을 읽었다. 앞선 차단의 정확한 원인은 미확정이다.

첫 운영 `yt-tt` 회차는 14:00:00 KST systemd 타이머가 실제 발화했고, 상태 기록은 14:00:01, 공식 `agy` 실행은 14:00:04–14:12:49, Docs 대조 후 완료는 14:12:51이었다. 14:35:05 읽기 전용 검증에서 `gemini-4-argon-high`·77yuhbs 인증 계정 일치·`SUCCESS`·도구 거절 없음·대화 ID `bde3fd47-cfd0-4683-9435-4f5ba1999c7b` 일치를 확인했다. Docs 저장 계정은 unmet23이다. [결과 문서](https://docs.google.com/document/d/1aYwO_1qBcUs5uzeeRoeePBRo_qkWSFBwjr4Xj-LUXmI/edit)의 실제 재읽기 본문 65,939바이트와 revision이 저장 기록에 일치했고, SHA-256은 `f66bc846c4beed0bde201c983f5e5f228a6355cfdaa23edaf7e4c06f3d48f23d`로 시작 기준 `7f4155ea351cf8f4531bd916d1044c6d9199a13d6f13e2bc9917a3a7c8275de4`에서 바뀌었다. 수동 시험이나 `NO_CHANGE`를 첫 예약의 새 저장으로 세지 않았다.

장애 알림 수신과 첫 실제 예약·새 Docs 저장 목표를 모두 충족했다. 확인용 Codex heartbeat `argon`은 완료 후 삭제했고, 서버 예약 4개와 장애 알림은 그대로 유지한다. 서버 예약·장애 알림은 PC와 독립적으로 실행된다.

## 비활성 상태로 복원

1. 기존 서버의 상태·파일 해시·실행 중 작업부터 확인하고 필요한 원본을 보존한다. 복원 대상의 7개 timer를 `systemctl disable --now`로 비활성화하고, 실행 중 service는 종료 상태를 확인한다. readiness 파일 `/etc/synk-argon-77yuhbs/production-ready`는 복원 대상에서 보존용 위치로 옮겨 실행 조건을 해제한다. 이 파일을 새로 만들지 않는다.
2. 기존 `synk-argon-ultra` OS 사용자·그룹, `/var/lib/synk-argon-77yuhbs` 0700 HOME과 `work`·`prompts`·`logs`·`run-status`를 확인한다. 빈 로그 14개(7역할의 stream·stderr)도 실행 사용자 소유 0600으로 먼저 준비한다. systemd가 먼저 만들면 root 소유가 되어 후처리 읽기가 실패할 수 있다.
3. 공식 Antigravity CLI·Google Workspace CLI 설치와 승인된 별도 계정 인증, Docs API 활성화를 확인한다. 문서 매핑은 `configuration/docs.json`, 비밀값 없는 실행 설정은 아래 예시를 사용한다. 자격증명을 이 저장소에 넣지 않는다. `useG1Credits=false`와 유료 API 공급자 설정 없음, 정확한 helper 명령·작업 경로 권한, 인증 파일 읽기 거절을 확인한다.
4. 위 표의 경로·소유권·권한으로 소스를 배치하고 SHA-256을 대조한다. 공식 실행 파일 경로는 unit과 일치해야 한다. 이 폴더에는 설치기나 별도 LLM 실행기가 없다.
   창작 조사용 `report-contract/`는 서버 암호화 복원 사본의 네 파일을 함께 복원한다. 디렉터리 root:root 0755, 파일 root:root 0644이며 manifest의 크기·SHA가 하나라도 다르면 검증기가 중단한다. 앱 스키마를 배포로 바꿨다면 활성 앱의 두 모듈과 source SHA를 다시 대조한 계약 묶음으로 갱신하고 단독 사본을 임의 편집하지 않는다. 검증용 Node는 `/opt/synk-argon-77yuhbs/bin/node`이다. 10-18에는 기존 HA 실행용 v24.21.0 바이너리(sha256 `7fde7b8afa198da66257f42ee2001d874c7355631e6d1579a5fb5ef1f246df4c`)를 그대로 복사해 root:root 0755로 설치했다. HA 보안 폴더의 권한을 완화하지 않는다. `runuser -u synk-argon-ultra -- …/bin/node --version`과 `docs-io.py validate ROLE CONTENT_FILE`을 비활성 복원 상태에서 확인한다.
5. `systemd-analyze verify /etc/systemd/system/synk-argon-ultra-*.service /etc/systemd/system/synk-argon-ultra-*.timer /etc/systemd/system/synk-argon-ultra.slice`와 `logrotate --debug /etc/logrotate.d/synk-argon-ultra`로 확인한 뒤 `systemctl daemon-reload`한다. 7개 timer가 계속 disabled이고 readiness 파일이 없는지 다시 확인한다.
6. 활성화는 별도 실제 실행 검증, Docs 재읽기·모델 확인, 기존 Gemini 예약 4개 일시중지 확인을 마친 후 운영 전환으로 수행한다. 비활성 복원 자체가 예약 활성화를 뜻하지 않는다. `configuration/paused.json`에 있는 역할(10-25부터 월요일 스캔 셋)의 timer는 켜지 않는다.

장애 알림을 복구할 때는 기존 전용 정책과 이메일 채널의 현재 상태를 읽는다. 서버 서비스 계정의 `roles/logging.logWriter`, root 소유 알림 소스·unit, 7개 service drop-in, root 0700 outbox·ack를 대조한 뒤 drain timer를 켠다. 정책 조건의 역할 목록(`alert-policy.json`)도 7역할 + `alert-test`인지 본다(10-19에 월요일 스캔 셋을 더함). 합성 시험은 수동으로 한 번만 시작하며 운영 조사나 문서를 바꾸지 않는다. Cloud Logging 기록과 실제 이메일 수신을 각각 확인한다. 계정 키 파일과 별도 Ops Agent는 필요하지 않다.

### 비밀값 없는 설정 복원

`configuration/agy-settings.example.json`은 10-18 설치·권한 보정 스크립트가 추가한 규칙과 비용 설정을 모은 복원 예시다. 서버의 현재 전체 `settings.json`을 내보낸 파일이 아니며, 현재 서버 파일과의 해시 일치를 주장하지 않는다. 실제 계정 설정·인증 토큰·실행 본문은 포함하지 않는다.

| 대상 | 경로·소유권·권한 |
|---|---|
| 별도 HOME과 작업 디렉터리 | `/var/lib/synk-argon-77yuhbs`와 `work`·`prompts`·`logs`·`run-status`·`.gemini`·`.gemini/antigravity-cli`·`.gemini/config`·`.config`·`.config/gws-docs`는 `synk-argon-ultra:synk-argon-ultra`, 0700 |
| agy 설정 | `/var/lib/synk-argon-77yuhbs/.gemini/antigravity-cli/settings.json`, `synk-argon-ultra:synk-argon-ultra`, 0600 |
| Docs 매핑 디렉터리·파일 | `/etc/synk-argon-77yuhbs`는 `root:root`, 0755; 그 안 `docs.json`은 `root:root`, 0644 |
| 생성되는 계정 인증 파일 | 위 별도 HOME의 승인된 인증 경로에만 보관하고 실행 사용자 소유 0600으로 확인한다. 저장소에 복사하지 않는다. |
| unmet25 예비 agy HOME(10-22) | `/var/lib/synk-argon-unmet25`와 `.gemini`·`.gemini/antigravity-cli`·`.gemini/config`는 `synk-argon-ultra:synk-argon-ultra` 0700, 그 안 `settings.json`은 0600이고 `permissions`가 77yuhbs와 같다. 서버 백업은 이 로그인을 담지 않으므로, 복원한 서버에서는 unmet25를 새로 로그인한다(그 전까지 `agy-account.py`는 77yuhbs로만 고른다) |

- 예시는 `useG1Credits: false`와 실제 추가된 `permissions.allow`·`permissions.deny`만 담는다. `modelProvider`는 넣지 않았다. agy는 settings.json을 다시 쓰며 기본값(false)인 `useG1Credits` 키를 지우므로(10-22 확인), 서버 파일에 이 키가 없으면 꺼진 것이다. 참(true)이면 꺼야 한다. 기존 설정이 있다면 먼저 보호된 위치에 보존하고 해당 항목을 대조해 반영한다. 계정 인증이나 다른 설정을 통째로 덮어쓰는 파일로 사용하지 않는다.
- allow에는 UTC 시각(`command(regex:^…date -u …SZ$)` 정확 일치 — 뒤 인자를 덧붙인 파일 읽기 변형을 막는다, 2026-10-22 위 참조), 지정 helper의 역할별 read/snapshot/write, 창작 3역할과 월요일 스캔 3역할의 고정 result 파일에 대한 validate, 작업 폴더 쓰기, 공개 URL 읽기, 도우미 폴더 원문 보기 `read_file(/opt/synk-argon-77yuhbs)`(10-19)와 `gws --version`만 둔다. `validate`는 네트워크와 Docs 쓰기 없이 입력 형식만 확인한다. `read_url(*)`는 당시 공개 원문 읽기 오류를 고친 규칙이다. 셸 명령 전체 허용이나 대화형 브라우저 권한을 뜻하지 않는다. deny에는 Docs 인증 폴더·agy 토큰·agy 설정 파일 읽기 거절을 유지한다.
- 전역 `/var/lib/synk-argon-77yuhbs/.gemini/config/user_config.json`의 `use_ai_credits`가 없거나 false인지도 별도로 확인한다. 기존 `modelProvider`가 있거나 전역 크레딧이 true이면 활성화하지 않고 승인된 구독 경로를 먼저 확인한다. 모델은 예시 설정의 추정값 대신 각 service의 `--model gemini-4-carbon-high`로 고정한다(11-11까지는 `gemini-4-argon-high` — 아래 11-11 절).
- 실행 계정은 77yuhbs, Docs 저장 계정은 unmet23이다. 인증은 별도 HOME에서 Antigravity 공식 CLI 로그인과 `gws auth login`의 기존 승인된 OAuth 흐름으로 각각 진행한다. PC 앱 로그인·브라우저 기본 계정은 바꾸지 않는다. 새 권한이 필요하면 기존 승인 범위를 확인하고, 예시 파일만 복사해 인증 완료로 보고하지 않는다.
- `configuration/docs.json`의 7개 ID는 최초 helper 설치의 승인 매핑(4개)과 10-19에 unmet23로 새로 만든 월요일 스캔 문서 3개이며, 각 역할 프롬프트에 맞춘 값이다. 복원 대상의 기존 매핑·문서 접근을 대조하고, 새 문서나 대체 writer를 만들지 않는다. 알림 helper의 `RUN_UID=994`도 기존 실행 사용자 UID와 일치해야 한다.

예시의 근거는 `.tmp/argon-isolated-20261017/`의 `allow-readiness-probe.cjs`, `install-production-prepared.cjs`, `allow-research-reading.cjs`, `finalize-delivery-contract.cjs`, `install-docs-io.cjs`다. 비용 설정의 마지막 로컬 증거 `no-paid-credits-final-20261018.json`은 `useG1Credits=false`, 전역 크레딧 비활성, API 공급자 없음으로 기록됐다. 이 설명과 예시 파일만으로 서버를 활성화하거나 새 실행을 시작하지 않는다.

오프라인 회귀 시험은 저장소 루트에서 실행한다. Windows에서는 `python -X utf8`, Linux에서는 `python3`를 쓴다. POSIX 파일 권한·소유자 검사는 Linux에서 확인한다.

```sh
python3 tools/argon-schedules/docs-io-test.py
python3 tools/argon-schedules/run-check-test.py
python3 tools/argon-schedules/alert-event-test.py
python3 tools/argon-schedules/agy-account-test.py
node --test tools/argon-schedules/validate-report.test.mjs
```

### 10-18 보고서 가져오기 형식 교정

14시 `yt-tt`는 공식 CLI와 Docs 저장에는 성공했지만, `platform/sourceKind`·최상위 `brandPlaybooks` 등 새 키를 만든 결과가 엄격한 회사 v1 형식에 맞지 않아 `SYNC_REPORT_INVALID`로 거절됐다. 기존 helper는 최소 헤더만 확인하던 탓에 이를 쓰기 전에 막지 못했다. 회사 validator는 완화하지 않았다.

15:31:31 같은 Doc에 교정본을 한 번 저장하고 revision과 재읽기 SHA를 확인했다. 원본 65,939바이트와 새 제작 가이드 초안은 서버의 비공개 `docs-backups/`에 보존했다. 실제 조사·확인 시각, 보고서 ID, 원문 주소와 관측 수치를 유지한 7개 페이지 관찰만 v1 형식으로 옮겼다. 개별 광고 정보 없이 공통 헤더만 읽힌 1개는 제외했고, 재생하지 않은 화면·타이밍 해석과 미확인 서비스 제안은 신규 가이드로 반영하지 않았다. **15:33:22.944 회사 자동 가져오기 성공: 관찰 7개 접수(신규2·갱신5), 보류0, 신규 가이드0. 기존 5개 가이드·직원 메모·ID·공유 범위의 보호 필드 SHA가 모두 같고 다음 읽기에서도 보고서는 1개만 존재했다. 세 source 모두 imported/error 없음이다.** 제외 목록·필드 대응·원문/교정본 해시는 `.tmp/backup-remaining-20261018/research/projection-prepared.json`, 실제 저장은 `projection-written.json`, 회사 자동 가져오기와 기존 가이드·메모 보존은 `import-final-proof.json`에서 구분해 확인한다. 새 예약 회차의 전체 조사 품질을 이번 형식 교정만으로 확인했다고 하지 않는다.

## 준비 원본·증거 위치

- 커밋에 보존한 [2026-10-18 검증 요약](verification/20261018.json)은 첫 운영 회차의 실제 모델·실행 시각·Docs SHA, 보관 영수증, 알림 메일 수신 메타데이터와 기존 Linux 시험 14개·9개의 소스 SHA를 담는다. 보고서 본문·인증 토큰·메일 화면 캡처는 포함하지 않는다.
- 복사 원본과 전환 중 증거: `.tmp/argon-isolated-20261017/`의 동일 파일, `production-inputs/`, `production-units/`, `systemd-ultra-prepared/synk-argon-ultra.logrotate`.
- 원본 예약의 CLI 적응 초안: 같은 폴더의 `production-prompts-prepared/`. 실행 지시문은 이 폴더의 `production-inputs/`에 보존한 최신 계약을 사용한다.
- 실제 시계 예약 시험·Docs 대조·검증 실행·최종 활성화 증거는 같은 `.tmp` 폴더의 해당 JSON 기록에 남긴다. 파일 존재와 성공 여부를 각각 확인한다.
- 기존 Docs 본문 백업은 서버의 비공개 `docs-backups/`에 있으며, 앞선 연결 확인 백업은 `docs-backup/`에 있다. 이 저장소에는 본문 백업을 복사하지 않는다.
- 장애 알림 구성·Linux 오프라인 시험(후처리 14개, 알림 9개)·합성 경보·첫 운영 회차 읽기 전용 감사: `.tmp/argon-alerts-20261018/`. 첫 운영 회차 성공 증거는 `first-production-verified.json`에 보존한다. `verify-first-production.cjs`는 예약을 시작하거나 Docs에 쓰지 않는다.

2026-10-18 최초 보존 시점의 복사 대상 22개 파일은 원본의 복사 전·후 SHA-256과 복사본 SHA-256 일치를 확인했다. 22개는 최초 복사 범위이며 이후 알림 소스·설정 예시·증거를 추가한 현재 전체 파일 수가 아니다. 이후 운영 소스를 바꾸면 이 보존본도 같은 변경에 맞춰 갱신한다.
