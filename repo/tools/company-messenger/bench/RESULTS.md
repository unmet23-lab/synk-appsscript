# 회사 메신저 SQLite 성능 비교

메시지 첫 페이지는 후속 수정 후 동일한 구형 DB에서 최초판과 다시 비교했다. 응답 조립 비용, 서버 기동, 실행 순서를 바꾼 두 회차의 HTTP 지연과 피크 메모리는 [메시지 첫 페이지 최종 실측](MESSAGE-FIRST-RESULTS.md)에 있다. 아래 표는 직전 커밋 `082491e844`까지의 기록이다.

2026년 12월 2일, 같은 합성 데이터로 변경 전후의 메신저 API를 비교했다. 직원은 100명, 대화방은 200개, 메시지는 50,000건, 업무는 5,000건, 알림은 20,000건이다.

## 최종 검증

기준 커밋 `6f8e2306f7`과 비교한 53개 시나리오 모두에서 HTTP 상태와 JSON 응답이 일치했다. 정상 응답의 배열 순서, 권한 오류, 쓰기 재시도 후 저장된 행도 대조했다. 이 중 34개는 경로별로 100회씩 측정했다. 원래 기준판의 100회 실측을 보존해 사용했고, 최종 코드는 같은 DB와 Node·SQLite 버전에서 다시 실행했다. 메신저 시험 892개와 계측기 시험 2개가 모두 통과했고 실패, 건너뜀, 취소는 각각 0건이다.

후보 소스 SHA-256은 `c1ff87bbaa955f40f5279005d4bb13e916baaa9a9289149afd57f8542f0bb6e5`이다. JSON 묶음에는 기준·후보 파일 해시, 경로별 SQL/EXPLAIN, 실제 순회 스텝, 개별 시간 표본과 피크 RSS가 있다. [압축 측정 원본](measurements-20261202.json.gz) · [재현 방법](README.md)

## 직전 최적화판과 비교

아래 두 회차는 직전 로컬 커밋 `301a7d6d79`과 최종 코드를 같은 날 새로 측정한 결과다. 경로별로 100회씩 두 번 실행하고 두 번째 회차에는 기준과 후보의 실행 순서를 바꿨다. 아래쪽의 전체 경로 표는 처음 최적화를 시작하기 전의 커밋 `6f8e2306f7`을 기준으로 한다.

| 경로 | 차수 | SQL 전→후 | p50 ms | p95 ms | p99 ms | 피크 RSS MiB |
|---|---:|---:|---:|---:|---:|---:|
| bootstrap | 1 | 18 → 21 | 20.27 → 3.54 | 22.49 → 4.29 | 23.22 → 4.44 | 105.70 → 91.50 |
| bootstrap | 2 | 18 → 21 | 20.00 → 3.44 | 22.02 → 4.23 | 22.48 → 4.90 | 105.79 → 91.66 |
| channels | 1 | 9 → 9 | 17.55 → 2.38 | 19.39 → 2.93 | 20.51 → 3.29 | 105.55 → 88.50 |
| channels | 2 | 9 → 9 | 19.50 → 3.14 | 23.27 → 4.13 | 26.04 → 4.37 | 105.70 → 88.98 |
| messages | 1 | 19 → 18 | 1.41 → 1.27 | 1.88 → 1.92 | 2.52 → 2.40 | 87.27 → 89.17 |
| messages | 2 | 19 → 18 | 1.40 → 1.62 | 1.90 → 2.69 | 2.43 → 2.73 | 87.06 → 89.11 |
| messages-before | 1 | 19 → 18 | 1.26 → 1.26 | 1.67 → 1.75 | 2.02 → 2.49 | 86.76 → 89.06 |
| messages-before | 2 | 19 → 18 | 1.35 → 1.47 | 2.26 → 2.00 | 3.23 → 2.42 | 86.58 → 89.52 |
| notifications | 1 | 22 → 22 | 7.03 → 1.79 | 7.82 → 2.19 | 8.18 → 2.49 | 90.39 → 90.65 |
| notifications | 2 | 22 → 22 | 8.22 → 2.19 | 11.07 → 2.84 | 13.09 → 3.09 | 90.55 → 90.32 |
| notifications-next | 1 | 22 → 22 | 6.85 → 1.66 | 7.78 → 2.14 | 8.33 → 2.46 | 90.01 → 90.70 |
| notifications-next | 2 | 22 → 22 | 7.83 → 2.12 | 8.77 → 2.70 | 9.76 → 3.37 | 90.25 → 90.54 |
| read-notification | 1 | 20 → 22 | 4.80 → 3.01 | 5.35 → 3.44 | 5.52 → 3.56 | 89.89 → 89.55 |
| read-notification | 2 | 20 → 22 | 5.26 → 3.45 | 6.23 → 7.63 | 6.32 → 7.91 | 89.55 → 89.71 |

직전 판과의 두 회차에서 메시지 첫 페이지는 SQL이 19회에서 18회로 줄었지만 p95는 1.88ms에서 1.92ms, 1.90ms에서 2.69ms로 늘었다. 단건 알림 읽기도 회차별 차이가 있어 아래에 500회 결과를 별도로 실었다.

채널 39개의 목록 메서드만 별도로 500회씩 측정했다. 기존 코드의 평균 메인 스레드 CPU 시간은 28.22ms였다. 미확인 메시지 수를 방·메시지·작성자 인덱스에서 계산하자 3.16ms로 줄었고, 참여자 ID도 방별 배열로 가져오자 1.78ms였다. 메시지 50,000개에 추가한 인덱스는 1.58MiB를 차지했다.

알림 페이지에서 전체 읽음 이력을 방별로 그룹화하고 정렬하던 쿼리를 없앴다. 부분 인덱스 `notifications_unread_user_message`로 미확인 알림만 찾아 접근 가능한 방의 건수를 합하고, 다음 항목 한 개로 페이지의 끝을 판별한다. 메시지 첫 페이지는 해당 페이지의 인물과 상태를 모아 조회한다. 본문과 고정 상태는 같은 SQLite 스냅샷으로 읽고, 다른 연결에서 고정이 해제되면 다음 요청에 반영한다.

단건 알림 읽기는 회차별 p99 차이가 커서 아래에 최종 코드 500회 측정을 따로 적었다. 후속 수정 전의 후보에서도 500회 중 7건이 100ms를 넘어 p99가 134.922ms였다. 당시 코드로 기준판과 후보를 번갈아 4,000회 더 측정했고, 100ms를 넘긴 16건(기준판 12건, 후보 4건)은 모두 SQLite `COMMIT`에서 가장 오래 걸렸다. 후보에 미확인 알림 인덱스를 넣거나 빼도 각각 두 건이 관측됐다. SQLite는 WAL과 synchronous=FULL 설정을 유지했다. 이 측정만으로 커밋 내부에서 지연이 생긴 이유까지 특정할 수는 없다.

| 500회 재측정 | p50 ms | p95 ms | p99 ms | 최대 ms | 100ms 초과 요청 수 |
|---|---:|---:|---:|---:|---:|
| 직전 판 | 5.588 | 6.545 | 7.157 | 11.349 | 0 |
| 최종 판 | 3.261 | 4.052 | 4.746 | 85.172 | 0 |

별도 ‘모두 읽음’ 비교에서는 같은 요청의 SQL 실행이 709회에서 25회로 줄었다. 20,000개 알림의 최종 DB 상태가 일치했다. 요청자의 미확인 알림 178개 중 접근 가능한 177개가 읽음으로 바뀌었고, 비공개 방의 1개와 다른 직원의 행도 대조했다. 별도 WAL 시험에서 방 탈퇴와 알림 생성이 동시에 커밋된 경우까지 확인했다. 과거 데이터에 SQL NULL과 문자열 'null' 알림 ID가 함께 있는 경우도 검사했다.

## 병목과 변경

| 경로 | 변경 |
|---|---|
| 방 목록, 부트스트랩, 직접 업무 등록 옵션 | 방마다 참여자, 관리자, 알림 설정을 반복 조회하던 부분을 묶었다. 미확인 메시지 수는 방·메시지·작성자 복합 인덱스에서 계산한다. 참여자는 방별로 ID 순서를 유지한 배열을 받아 합성 데이터의 반환 행이 3,352개에서 39개로 줄었다. 팀과 비공개 방의 현재 접근 범위를 적용하고 방과 구성원의 기존 표시 순서를 유지한다. |
| 내 업무, 오늘 할 일, 최근 변경 | 담당자, 검토자, 요청자와 보이는 방으로 후보를 좁힌다. 페이지가 있는 목록은 다음 항목 하나까지만 읽고, 여러 분류에 나오는 같은 업무와 원문은 한 번 구성한다. |
| 저장, 리마인더, 고정, 답글, 결정 | 목록을 먼저 정렬하고 필요한 원문, 파일, 사용자, 반응을 모아 읽는다. 시각이 같을 때의 순서와 결정 검색의 Unicode 대소문자 처리를 보존했다. |
| 회사 알림과 기기 푸시 | 알림 하나를 읽을 때 그 직원의 알림함 전체를 다시 구성하지 않도록 했다. 기기에 공급할 때는 삭제·음소거된 방을 모아 확인한다. 기존 알림 ID는 100건씩 대기열에 반영하고, 공급기 응답을 기다리는 중 구독이 삭제되거나 비활성화되면 전송을 중단한다. |
| 주간 업무 요약 | 기간과 이벤트 종류로 좁혀 읽고, 서버가 직접 기록하는 정규 단계 변경은 같은 JSON을 반복 해석하지 않는다. 다른 인코딩과 과거 기록은 기존 JSON 해석을 거친다. |
| 파일과 음성 | 게시된 파일의 정렬, 통화 감사 이력과 참가자 조회에 인덱스를 추가했다. 활성 통화 화면 공유 상태는 참가자별 왕복 없이 한 번에 읽는다. |
| 동시성 | 업무 목록과 원문, 통화와 참가자처럼 함께 표시되는 값을 같은 읽기 스냅샷에서 구성한다. 임시 WAL DB 두 연결을 사용해 첫 조회 도중 삭제·종료가 커밋돼도 한 응답 안에서 두 시점이 섞이지 않는 것을 시험했다. |

## 전체 순회가 사라진 조회

| 대상 SQL | 변경 전 EXPLAIN | 변경 후 EXPLAIN | 전체 순회 스텝 |
|---|---|---|---:|
| 내 업무 | `SCAN t` 및 임시 정렬 | `SEARCH t USING INDEX tasks_assignee_due (assignee_id=?)` | 4,999 → 0 |
| 저장 목록 | `SCAN s` 및 임시 정렬 | `SEARCH s USING COVERING INDEX saved_user_time (user_id=?)` | 846 → 0 |
| 채널 파일 | `SCAN f` 및 임시 정렬 | `SEARCH f USING INDEX files_room_time (channel_id=?)` | 1,350 → 0 |
| 주간 업무 이벤트 | `SCAN productivity_events` 및 임시 정렬 | `SEARCH productivity_events USING INDEX events_weekly_stages (created_at>? AND created_at<?)` | 4,999 → 0 |
| 음성 감사 이력 | `SCAN voice_audit` 및 임시 정렬 | `SEARCH voice_audit USING INDEX voice_audit_channel_order (channel_id=?)` | 4,999 → 0 |

## 측정 조건과 해석

- Windows x64, Intel Core Ultra 9 275HX, Node 26.13.0, SQLite 3.54.0에서 측정했다. 기준 커밋은 `6f8e2306f7df8638a1ecd8320369da9737bdbc5c`다. 후보 버전의 백엔드 파일별 해시와 합성 DB의 해시는 JSON 원본에 있다.
- 채널 65개에는 공개 방 33개, 비공개 프로젝트 방 24개, 팀 방 8개가 있다. 나머지는 1:1 방 35개와 개인 방 100개다. 참여 기록 3,858건, 첨부 메타데이터 1,351건, 결정 495건, 업무 이벤트 5,000건을 함께 만들었다. 한 방에 메시지 10,173건을 집중시켰다. `pins`는 그 방에 고정 항목 134건을 넣은 스트레스 사례로, 현재 작성 한도인 50건을 넘긴다. `pins-normal`은 고정 5건인 공개 방이다.
- 경로와 버전마다 DB 복사본과 별도 서버 프로세스를 사용했다. 한 번 예열하고 루프백 요청부터 JSON 수신까지 100회 순차 측정했다. p50, p95, p99는 100개 값을 정렬한 50번째, 95번째, 99번째 값이다. 백분위에는 SQL 계측과 EXPLAIN 실행 시간이 들어가지 않는다.
- 메모리는 기동, 스키마 초기화, 예열, 측정까지 서버 프로세스가 기록한 최대 RSS다. 요청별 할당량과 장기 누수는 따로 측정하지 않았다. 벤치 전용 HTTP 어댑터를 사용하는 푸시·음성 서비스 수치에는 이 어댑터도 포함된다. `push-discovery`는 대기열 상태를 확인하는 검증용 SQL 1회를 포함한다.
- 전체 테스트는 실제 서버 코드와 임시 DB를 사용했다. SSE 장기 동시 접속, 실제 Drive 전송, 실제 푸시·음성 공급자의 네트워크 지연은 측정 범위 밖이다. 부하 수치는 이 하드웨어와 합성 분포에서 얻은 결과다.


## 경로별 100회 측정

각 셀의 왼쪽은 변경 전, 오른쪽은 변경 후다. 지연 시간의 단위는 ms다. RSS는 서버 프로세스의 피크 상주 메모리(MiB)다.

| 경로 | SQL 실행 횟수 | p50 | p95 | p99 | 피크 RSS | 실행 중 전체 순회 스텝 |
|---|---:|---:|---:|---:|---:|---:|
| `bootstrap` | 326 → 21 | 24.92 → 6.70 | 28.53 → 14.63 | 30.66 → 21.95 | 121.00 → 91.70 | 3,857 → 0 |
| `channels` | 261 → 9 | 17.67 → 5.42 | 23.29 → 19.11 | 25.70 → 40.85 | 96.20 → 88.80 | 3,857 → 0 |
| `channel-members` | 113 → 14 | 4.95 → 1.66 | 5.44 → 3.08 | 5.68 → 3.80 | 84.10 → 88.00 | 0 → 0 |
| `directory` | 6 → 6 | 0.66 → 1.42 | 0.94 → 3.95 | 1.39 → 9.97 | 79.90 → 86.40 | 0 → 0 |
| `messages` | 19 → 18 | 1.07 → 2.33 | 1.45 → 3.75 | 1.86 → 4.14 | 82.40 → 89.00 | 0 → 0 |
| `messages-before` | 19 → 18 | 1.10 → 2.46 | 1.54 → 3.37 | 2.08 → 3.93 | 82.30 → 88.90 | 0 → 0 |
| `message-detail` | 27 → 27 | 1.44 → 2.04 | 2.00 → 3.21 | 2.49 → 3.78 | 84.60 → 90.00 | 0 → 0 |
| `pins` | 1,717 → 18 | 23.13 → 5.72 | 28.63 → 9.74 | 31.06 → 40.49 | 165.40 → 92.10 | 0 → 0 |
| `replies` | 30 → 16 | 0.55 → 1.36 | 0.74 → 2.11 | 0.83 → 2.64 | 77.40 → 84.90 | 0 → 0 |
| `notifications` | 22 → 22 | 6.53 → 3.74 | 7.75 → 6.44 | 8.26 → 7.95 | 85.20 → 90.00 | 0 → 0 |
| `notifications-next` | 22 → 22 | 6.55 → 3.71 | 7.77 → 17.88 | 7.91 → 43.21 | 85.30 → 90.30 | 0 → 0 |
| `tasks-mine` | 10,702 → 19 | 719.31 → 4.70 | 1,117.48 → 17.70 | 1,177.56 → 41.00 | 234.90 → 91.20 | 4,999 → 0 |
| `tasks-all` | 10,762 → 19 | 748.71 → 8.78 | 912.97 → 16.55 | 961.58 → 25.17 | 220.60 → 91.60 | 4,999 → 0 |
| `tasks-channel` | 10,764 → 20 | 1,159.22 → 5.74 | 2,573.83 → 12.85 | 4,420.88 → 29.61 | 279.80 → 91.20 | 4,999 → 0 |
| `create-options` | 7,385 → 8 | 155.79 → 14.85 | 255.22 → 36.21 | 330.11 → 45.78 | 141.80 → 99.10 | 3,857 → 0 |
| `workday` | 14,020 → 21 | 1,368.71 → 10.08 | 2,827.49 → 25.37 | 15,579.85 → 30.67 | 264.40 → 100.40 | 4,999 → 0 |
| `catch-up` | 10,778 → 20 | 1,370.13 → 4.71 | 3,044.09 → 46.98 | 3,940.98 → 92.04 | 237.60 → 92.40 | 0 → 0 |
| `decisions` | 1,317 → 19 | 206.88 → 7.73 | 1,443.91 → 18.92 | 2,439.71 → 27.55 | 197.30 → 90.70 | 494 → 0 |
| `saved` | 1,361 → 18 | 173.32 → 1.89 | 462.30 → 3.98 | 565.44 → 5.18 | 241.30 → 89.50 | 846 → 0 |
| `reminders` | 1,037 → 19 | 205.01 → 1.76 | 1,369.89 → 6.25 | 4,041.76 → 13.33 | 227.60 → 90.80 | 363 → 0 |
| `search` | 235 → 16 | 7.16 → 7.17 | 15.58 → 12.21 | 24.00 → 16.85 | 90.90 → 89.20 | 1,599 → 0 |
| `files` | 5 → 5 | 2.17 → 0.91 | 3.90 → 1.75 | 10.44 → 2.59 | 80.90 → 85.30 | 1,350 → 0 |
| `voice` | 10 → 10 | 1.16 → 0.61 | 4.05 → 1.26 | 6.28 → 1.99 | 79.20 → 83.40 | 0 → 0 |
| `voice-preferences` | 3 → 3 | 0.51 → 0.43 | 2.13 → 0.90 | 2.83 → 1.14 | 78.40 → 82.90 | 0 → 0 |
| `read-notification` | 12,123 → 22 | 491.08 → 4.03 | 2,010.77 → 23.38 | 9,594.34 → 31.70 | 237.60 → 89.20 | 0 → 0 |
| `voice-audit` | 1 → 1 | 0.81 → 0.55 | 1.85 → 1.22 | 3.80 → 2.65 | 84.70 → 86.20 | 4,999 → 0 |
| `voice-state` | 10 → 7 | 0.62 → 0.46 | 0.91 → 1.06 | 1.24 → 21.04 | 91.50 → 84.90 | 5,005 → 0 |
| `push-discovery` | 1,008 → 19 | 11.71 → 2.79 | 23.15 → 45.54 | 26.89 → 55.84 | 118.00 → 86.80 | 999 → 999 |
| `send-message` | 866 → 73 | 32.41 → 17.44 | 36.22 → 62.06 | 37.47 → 102.53 | 139.70 → 90.80 | 0 → 0 |
| `create-task` | 1,401 → 309 | 63.86 → 22.59 | 76.32 → 64.77 | 226.99 → 79.21 | 196.90 → 128.30 | 0 → 0 |
| `push-producer` | 3,551 → 21 | 72.58 → 6.21 | 101.97 → 8.73 | 115.23 → 11.68 | 217.00 → 94.70 | 0 → 0 |
| `weekly-summary` | 134 → 8 | 12.82 → 1.61 | 17.45 → 2.40 | 19.15 → 2.74 | 132.60 → 89.80 | 9,998 → 0 |
| `pins-normal` | 64 → 18 | 0.97 → 0.81 | 1.25 → 1.29 | 1.51 → 1.92 | 81.90 → 85.00 | 0 → 0 |
| `channel-files` | 6 → 6 | 1.06 → 1.03 | 1.42 → 1.89 | 2.12 → 2.44 | 81.90 → 85.70 | 1,350 → 0 |

## 등록과 재시도

위 표의 send-message와 create-task는 최초 요청과 재시도를 합친 한 쌍이다. 같은 요청 ID로 재시도하면 HTTP 200과 처음 만든 레코드를 반환한다.

| 경로 | 요청 | SQL 실행 횟수 | p50 | p95 | p99 |
|---|---|---:|---:|---:|---:|
| `send-message` | 최초 등록 (201) | 842 → 49 | 31.05 → 13.91 | 34.73 → 45.69 | 35.58 → 99.22 |
| `send-message` | 재시도 (200) | 24 → 24 | 1.34 → 2.77 | 1.86 → 6.20 | 2.41 → 20.24 |
| `create-task` | 최초 등록 (201) | 1,361 → 269 | 60.83 → 19.38 | 73.51 → 60.15 | 224.25 → 76.23 |
| `create-task` | 재시도 (200) | 40 → 40 | 2.96 → 3.04 | 3.89 → 5.11 | 4.72 → 6.82 |

## SQLite 실행 계획

요청에서 실행한 SQL의 EXPLAIN QUERY PLAN에 나온 SCAN 대상을 모았다. 인덱스 순회도 표시했다. 실제 순회 길이는 위 표의 SQLite fullscanStep에서 확인할 수 있다. 바인딩한 ID 목록을 읽는 json_each와 상수 행 순회는 이 표에서 제외했다. JSON 원본에는 SQL별 SEARCH, SCAN, 정렬, 호출 횟수와 반환 행 수가 있다.

| 경로 | 변경 전 SCAN | 변경 후 SCAN | 실제 정렬 횟수 |
|---|---|---|---:|
| `bootstrap` | `SCAN m USING COVERING INDEX sqlite_autoindex_memberships_1`<br>`SCAN users USING COVERING INDEX sqlite_autoindex_users_1` | `SCAN ordered`<br>`SCAN users USING COVERING INDEX sqlite_autoindex_users_1` | 33 → 5 |
| `channels` | `SCAN m USING COVERING INDEX sqlite_autoindex_memberships_1` | `SCAN ordered` | 1 → 2 |
| `channel-members` | 없음 | 없음 | 1 → 1 |
| `directory` | 없음 | 없음 | 1 → 1 |
| `messages` | 없음 | 없음 | 4 → 2 |
| `messages-before` | 없음 | 없음 | 4 → 2 |
| `message-detail` | 없음 | 없음 | 9 → 9 |
| `pins` | 없음 | 없음 | 400 → 3 |
| `replies` | 없음 | 없음 | 5 → 2 |
| `notifications` | 없음 | 없음 | 5 → 3 |
| `notifications-next` | 없음 | 없음 | 5 → 3 |
| `tasks-mine` | `SCAN t` | 없음 | 5,309 → 3 |
| `tasks-all` | `SCAN t` | 없음 | 5,359 → 4 |
| `tasks-channel` | `SCAN t` | 없음 | 5,360 → 4 |
| `create-options` | `SCAN m USING COVERING INDEX sqlite_autoindex_memberships_1` | `SCAN ordered` | 39 → 2 |
| `workday` | `SCAN t` | 없음 | 7,217 → 4 |
| `catch-up` | 없음 | 없음 | 5,364 → 3 |
| `decisions` | `SCAN d` | 없음 | 601 → 4 |
| `saved` | `SCAN s` | 없음 | 619 → 3 |
| `reminders` | `SCAN r` | 없음 | 418 → 3 |
| `search` | `SCAN m` | 없음 | 58 → 3 |
| `files` | `SCAN f` | 없음 | 1 → 1 |
| `voice` | 없음 | 없음 | 0 → 0 |
| `voice-preferences` | 없음 | 없음 | 0 → 0 |
| `read-notification` | 없음 | 없음 | 3,358 → 4 |
| `voice-audit` | `SCAN voice_audit` | 없음 | 1 → 0 |
| `voice-state` | `SCAN voice_admissions` | 없음 | 1 → 0 |
| `push-discovery` | `SCAN web_push_queue USING COVERING INDEX web_push_due`<br>`SCAN web_push_subscriptions` | `SCAN 100-ROW VALUES CLAUSE`<br>`SCAN web_push_queue USING COVERING INDEX web_push_due`<br>`SCAN web_push_subscriptions` | 2 → 2 |
| `send-message` | 없음 | 없음 | 212 → 10 |
| `create-task` | 없음 | 없음 | 433 → 132 |
| `push-producer` | 없음 | 없음 | 773 → 5 |
| `weekly-summary` | `SCAN productivity_events`<br>`SCAN t` | 없음 | 68 → 2 |
| `pins-normal` | 없음 | 없음 | 12 → 3 |
| `channel-files` | `SCAN f` | 없음 | 1 → 0 |

## 응답 비교 범위

아래는 요청 상태 코드와 함께 전후 응답 전체가 일치한 사례다. 정렬된 배열은 원소 순서까지 대조했다.

| 사례 | 요청 경로 | HTTP 상태 |
|---|---|---:|
| `bootstrap` | `GET /api/bootstrap` | 200 |
| `channels` | `GET /api/channels` | 200 |
| `channel-members` | `GET /api/channels/room-012/members` | 200 |
| `directory` | `GET /api/directory` | 200 |
| `messages` | `GET /api/channels/room-012/messages` | 200 |
| `messages-before` | `GET /api/channels/room-012/messages?before=49791` | 200 |
| `message-detail` | `GET /api/messages/50000` | 200 |
| `pins` | `GET /api/channels/room-012/pins` | 200 |
| `replies` | `GET /api/messages/49991/replies` | 200 |
| `notifications` | `GET /api/notifications?limit=30` | 200 |
| `notifications-next` | `GET /api/notifications?limit=30&offset=30` | 200 |
| `tasks-mine` | `GET /api/tasks?scope=mine&limit=20` | 200 |
| `tasks-all` | `GET /api/tasks?scope=all&limit=20&offset=20` | 200 |
| `tasks-channel` | `GET /api/tasks?scope=channel&channelId=room-012&limit=20` | 200 |
| `create-options` | `GET /api/tasks/create-options` | 200 |
| `workday` | `GET /api/workday` | 200 |
| `catch-up` | `GET /api/catch-up?since=0&limit=20` | 200 |
| `decisions` | `GET /api/decisions?limit=20` | 200 |
| `saved` | `GET /api/saved?limit=20` | 200 |
| `reminders` | `GET /api/reminders?limit=20` | 200 |
| `search` | `GET /api/search?limit=20&q=%EC%A3%BC%EA%B0%84%20%EA%B2%80%ED%86%A0` | 200 |
| `files` | `GET /api/files?limit=20` | 200 |
| `voice` | `GET /api/channels/room-012/voice` | 200 |
| `voice-preferences` | `GET /api/voice/preferences` | 200 |
| `search-filtered` | `GET /api/search?limit=3&offset=1&channelId=room-012&q=%EC%A3%BC%EA%B0%84%20%EA%B2%80%ED%86%A0` | 200 |
| `decisions-next` | `GET /api/decisions?limit=2&offset=2&current=0` | 200 |
| `unread-next` | `GET /api/notifications?limit=10&offset=10&unread=1` | 200 |
| `saved-next` | `GET /api/saved?limit=2&offset=2` | 200 |
| `tasks-next` | `GET /api/tasks?scope=mine&offset=3&limit=3` | 200 |
| `viewer-reads` | `GET /api/directory` | 200 |
| `save-message` | `POST /api/messages/50000/save` | 200 |
| `mark-read` | `POST /api/channels/room-012/read` | 200 |
| `read-notification` | `POST /api/notifications/note-19802/read` | 200 |
| `paused-digest` | `PATCH /api/workday/notifications` | 503 |
| `signed-out` | `GET /api/channels` | 401 |
| `hidden-messages` | `GET /api/channels/room-047/messages` | 404 |
| `hidden-task-list` | `GET /api/tasks?scope=channel&channelId=room-047` | 404 |
| `hidden-message` | `GET /api/messages/49795` | 404 |
| `invalid-limit` | `GET /api/channels/room-012/messages?limit=0` | 400 |
| `invalid-tasks` | `GET /api/tasks?status=other` | 400 |
| `invalid-decisions` | `GET /api/decisions?current=invalid` | 400 |
| `viewer-write` | `POST /api/channels/room-012/messages` | 403 |
| `invalid-csrf` | `POST /api/channels/room-012/messages` | 403 |
| `unknown-delivery` | `GET /api/channels/room-012/messages/requests/11111111-1111-4111-8111-111111111111` | 404 |
| `voice-audit` | `GET /bench/voice-audit` | 200 |
| `voice-state` | `GET /bench/voice-state` | 200 |
| `push-discovery` | `GET /bench/push-discovery` | 200 |
| `send-message` | `POST /api/channels/room-012/messages` | [201, 200] |
| `create-task` | `POST /api/tasks` | [201, 200] |
| `push-producer` | `GET /bench/push-producer` | 200 |
| `weekly-summary` | `GET /bench/weekly-summary` | 200 |
| `pins-normal` | `GET /api/channels/room-011/pins` | 200 |
| `channel-files` | `GET /api/files?channelId=room-012&limit=20&offset=1` | 200 |
