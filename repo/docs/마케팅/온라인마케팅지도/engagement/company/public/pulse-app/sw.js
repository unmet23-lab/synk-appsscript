'use strict';
// Only this explicit public shell is cached. Never cache projects, invitations,
// API responses, uploaded media or navigation URLs carrying query parameters.
// v23(11-03): 모델 목소리 단계를 거뒀다 — 목소리 mp3는 처음부터 이 목록에 없었고, 바뀐 캐스팅 모듈을 새로 받게 판만 올린다.
// v24(11-03): 아이돌 두 팀 여덟 명(F08~F11 · M07~M10)을 모델 고르기에 더했다.
// v25(11-04): 첫 화면 소개글과 완성작 둘을 더했다 — 영상과 표지는 이 목록에 없고, 바뀐 화면 모듈을 새로 받게 판만 올린다.
// v26(11-04): 의뢰 흐름 — 첫 화면 · 의뢰서 · 고객 방 · 1차안 · 내부 확인 모듈과 슬레이트 판 스타일.
// v27(11-05): 시사실 판 — 첫 화면 · 의뢰서 · 고객 방 · 1차안 · 영상 확인 · 납품을 다시 그렸다. 첫 화면은 film.css만 싣고, 옛 CSS는 직원 화면과 프로젝트를 열 때 읽는다(목록에는 그대로 둔다). 쇼릴 영상은 이 목록에 없다.
// v28(11-05 밤): 다음 판 — 첫 화면 값 줄을 의뢰서로만, 의뢰서 이전 · 다음 차례, 받은 링크 폼 닫기, 쇼릴 이름을 프레임에 맞춤. 목록은 그대로이고 바뀐 화면 모듈을 새로 받게 판만 올린다.
// v30(11-06): 대표작 이름을 「霜の肌理」로 바꿨다 — 그림 · 영상은 같은 이름에 바이트만 바뀌고 목록은 그대로다. 바뀐 화면 모듈 · film.css를 새로 받게 판만 올린다.
// v31(11-09): 다국어 · 전용 인물 판 1 — 번역 틀 i18n.mjs · 영어 사전 i18n/en.mjs(영어를 처음 쓸 때 읽는다) · 모델 판단 casting-choice.mjs를 더했다. 한국어 화면은 그대로다.
// v32(11-09): 작품 최신화 — 완성 광고 목록 · 첫 화면 쇼릴 3판(포스터 둘은 같은 이름에 바이트만 바뀜) · 의뢰서 업종 그림. 목록은 그대로이고 바뀐 모듈 · 쇼릴 포스터를 새로 받게 판만 올린다.
// v33(11-09): 다국어 판 2 — 언어 메뉴 locale-menu.mjs를 더했다. 손님 화면 글이 번역 틀을 지나고, 한국어 화면은 그대로다.
// v34(11-09): 쇼릴 새 판 — 영상 둘과 포스터 둘이 같은 이름에 바이트만 바뀐다(자르지 않는 판, 1920×1200 · 1080×1920). 목록은 그대로이고 포스터를 새로 받게 판만 올린다.
// v35(11-10): 첫 화면 5쪽 그림 새 판(shard.webp 2520×2016)과 제목 새 문구 — 같은 회사 판 59로 나갔다.
// v36(11-10): 「만드는 사람」 이력 맨 앞에 서울로 당선 줄, 세로 창에서 그 글 묶음을 아래 그늘 위로. 목록은 그대로이고 바뀐 film-home.mjs · i18n/en.mjs · film.css를 새로 받게 판만 올린다.
// v37(11-10): 판매 전 고침 판 4 — 결제 차례 카드 · 메일 코드로 다시 열기 · 끝 상태 · 예시 프로젝트의 「방향 고르기」 · 「결제」 장면. 목록은 그대로이고 바뀐 화면 모듈 · film.css · app.css · slate-screens.css · i18n/en.mjs를 새로 받게 판만 올린다.
// v38(11-10): 큰 모니터(창 폭 약 2414 넘음)에서 첫 화면 3쪽 「이렇게 만들어요」 인물 그림 칸을 1400px로 묶었다(2560×1440 화면배율 1.55 → 1.46). 목록은 그대로이고 바뀐 film.css를 새로 받게 판만 올린다.
// v39(11-10): 고객 전용 인물 판 3 — 고객 방 인물 카드 모듈 persona-view.mjs를 더했다. 의뢰서 · 고객 방 · 내부 확인 모듈과 film.css · slate-screens.css · i18n/en.mjs도 바뀌었다. 스위치가 꺼져 있으면 화면은 그대로다.
// v40(11-10): PULSE 인물 판 4 — 손님 「내 모델」 화면 모듈 my-models.mjs를 더했다(스위치 myModels가 켜진 뒤 처음 열 때 읽는다). 고객 방 「내 모델로 모아 두기」 · 의뢰서 내 모델 고름 · 상태 줄 판 4 몫으로
// app.mjs · api.mjs · film-home.mjs · film-views.mjs · persona-view.mjs · request-*.mjs · room-view.mjs · views.mjs · film.css · slate-screens.css · i18n/en.mjs도 바뀌었다. 직원 「고객 브랜드」 화면 모듈은 직원 화면이라 목록에 넣지 않는다.
// v41(11-11): 첫 방문 무게 — 고객 앱 글꼴을 글자 조각으로 나눴다(저장소의 글꼴 조각 도구가 만든다 — SUIT → SYNK Sans 조각 넷 · 명조 조각 셋).
// 미리 받는 목록에는 첫 화면이 쓰는 조각(라틴 · 첫 글자 · 화면 글자, 명조 기호 · 화면 글자)만 두고, 통째 글꼴 둘(직원 화면 app.css의 SUIT ·
// 옛 명조)과 나머지 조각은 받을 때 담는 목록(RUNTIME)으로 옮겼다. 등록도 문서 load 뒤 쉴 때로 늦췄다(app.mjs) — 첫 방문의 셸 받기가
// 의뢰서 · 첫 화면과 대역을 나누지 않게. film.css · film-home.mjs · app.mjs · index.html도 바뀌었다.
// v42(11-11): PULSE 고객 인물 보관 규칙 — 보관 동의 칸(12개월 · 지우는 날 · 백업 13개월 · 오래 두는 별도 보관 사본 제외) · 다시 쓰기 꺼진 카드의 「지우는 날」 ·
// 의뢰서 맞춤 인물 안내로 my-models.mjs · request-flow.mjs · 직원 「고객 브랜드」 화면 모듈 · i18n/en.mjs가 바뀌었다(판 4 설계 11-4).
// v43(11-11): 접수 멈춤 안내 — 첫 화면 「광고 의뢰하기」 자리에 쉬는 안내를 그리는 film-home.mjs · app.mjs · views.mjs · api.mjs · request-backend.mjs · film.css · app.css · i18n/en.mjs가 바뀌었다.
// 목록은 그대로이고 바뀐 화면 모듈을 새로 받게 판만 올린다. 접수 상태(/pulse/api/availability)는 API라 담지 않는다.
// v44(11-11): 운영 조각 2 — 일지의 결제 요청 · 확인 · 취소 줄과 영상 단계의 「수정 n회 중 k회 남았어요」로 room-view.mjs · feedback-rounds-view.mjs · i18n/en.mjs가 바뀌었다.
// v45(11-12): PULSE 스위치를 켜기 전 후속(첫 방문 무게 v41 · 보관 규칙 v42 · 접수 멈춤 v43 · 결제 일지 v44 위) — 첫 기다림 글을 이 기기의 언어로 먼저 바꾸는 boot-locale.js(고전 스크립트, CSP script-src 'self')를 더했다.
// 영어 첫 화면 제목 · 글꼴 B(assets/NotoSerifDisplay-Light-latin.woff2), 끊긴 채 다시 열면 마지막으로 정한 언어로 · 「동작 시안」 용어 · 내 모델 로그아웃 403 · 닫힌 다시 쓰기 방의 「내 모델 열기」 · 실패한 파일 「다시 올리기」로 app.mjs · film-views.mjs · persona-view.mjs · my-models.mjs · request-flow.mjs · i18n/en.mjs · index.html도 바뀌었다.
// v46(11-12): 운영 조각 4 작업 소식 — 일지의 소식 줄(그림 · 「작업 중인 화면이에요」) · 「말만 보기」 거르개 · 저희 차례 큰 그림 칸의 소식 그림 · 직원 「작업 소식」 칸으로
// room-view.mjs · film-views.mjs · app.mjs · views.mjs · 내부 확인 모듈 · film.css · slate-screens.css · i18n/en.mjs가 바뀌었다. 목록은 그대로이고 판만 올린다.
// v47(11-12): 만료 · 삭제 운영 시험 P3(작업 소식 v46 위) — 내 모델 카드의 삭제 요청 상태 한 줄로 my-models.mjs · i18n/en.mjs가 바뀌었다(목록은 그대로).
// v48(11-12): 운영 조각 4 화면 최종 검수 반영 — 예시 일지의 「말만 보기」 · 인물 차례 방의 큰 그림 칸 · 거른 채 「봤다」 · 켜진 단추 높이 · 휴대폰 「소식 보기」 누를 높이로
// demo-film.mjs · film-views.mjs · room-view.mjs · app.mjs · 내부 확인 모듈 · film.css · slate-screens.css가 바뀌었다(v47 위). 목록은 그대로이고 판만 올린다.
// v49(11-12): 사진 상품의 옷 · 머리(작업 소식 화면 검수 반영 v48 위) — 모델 제안 카드의 옷 · 머리 두 줄 · 일지 · 내부 확인 화면의 한 줄 · 사진 상품 머리글로 film-views.mjs · room-view.mjs · app.mjs · views.mjs ·
// 내부 확인 모듈 · film.css · i18n/en.mjs가 바뀌었다. 목록은 그대로이고 판만 올린다.
// v50(11-12): 운영 조각 4 화면 후속 FA1 — 「말만 보기」를 켠 채 「봤다」가 숨은 소식 앞에서 멈추고 알림 짝짓기는 늘 돌게 room-view.mjs · app.mjs가 바뀌었다(v49 위). 목록은 그대로이고 판만 올린다.
// v51(11-12): 사진 상품의 말(v50 위) — 머리 단계 줄 「사진 · 납품」 · 첫 장이 도착한 방 · 첫 장 화면의 크레딧과 안내 · 담당자 방향 칸의 옷 · 머리 줄로 film-views.mjs · room-view.mjs · app.mjs · film.css · i18n/en.mjs가 바뀌었다.
// 목록은 그대로이고 판만 올린다.
// v52(11-12): 운영 조각 4 후속 FA1 — 「말만 보기」를 켠 채 「봤다」가 숨은 담당자 줄 앞에서 멈추고 · 알림 짝짓기는 늘 · 읽음 요청을 겹쳐 보내지 않게
// room-view.mjs · app.mjs가 바뀌었다(v51 위). 목록은 그대로이고 판만 올린다.
// v53(11-12): 맞춤 인물 90일 시계(판 4 설계 11-6) — 손님 차례 카드의 지우는 날 · 지운 뒤 한 줄 · 내 모델 보관 대기 카드의 날짜 · 두 의뢰서 공통 보관 문장으로 persona-view.mjs · film-views.mjs · room-view.mjs ·
// my-models.mjs · request-flow.mjs · views.mjs · 내부 확인 모듈 · i18n/en.mjs가 바뀌었다(v52 위). 목록은 그대로이고 판만 올린다.
// v54(11-12): 사진 상품의 확인 · 납품(v53 위) — 사진이 도착한 뒤의 화면(꼬리표 「사진 확인」 · 의견 칸에 시계 없음 · 방 큰 그림 칸에 도착한 사진 · 납품 · 끝맺음 글)으로
// views.mjs · film-views.mjs · room-view.mjs · feedback-rounds-view.mjs · app.mjs · film-legacy.css · i18n/en.mjs가 바뀌었다. 목록은 그대로이고 판만 올린다.
// v55(11-13): 사진 상품의 사진 판(v54 위) — 사진이 자기 비율로 서고 누르면 크게 보며, 완성 사진 다섯 장은 빈 칸 없이 놓이고, 영어 판의 「최종본」 줄과 설치 안내가 사진 말을 쓴다.
// views.mjs · film-views.mjs · film-review.mjs · feedback-rounds-view.mjs · install.mjs · app.mjs · film.css · film-legacy.css · i18n/en.mjs가 바뀌었다. 목록은 그대로이고 판만 올린다.
// v56(11-13): 사진 크게 보기 창에서 사진을 누르면 키워 밀어 보고, 사진을 못 불러왔을 때 단추의 이름 · 커서를 맞춘다(v55 위 — views.mjs · app.mjs · film-legacy.css · i18n/en.mjs). 목록은 그대로이고 판만 올린다.
// v57(11-13): 직원 작업실 다시 짓기(B안 「제작 보드」, v56 위) — 직원 머리 띠 · 첫 화면 보드 · 쉬기 칸으로 views.mjs · room-view.mjs · app.mjs가 바뀌고 직원 화면만 싣는 staff.css를 목록에 더했다.
// v58(11-13): 의뢰서 탭(v57 위) — 느낌 화면의 「웃음으로 퍼지게」 · 과감함, 전할 말 화면의 꼭 붙일 표시, 모델 화면의 목소리, 준비물의 소리 파일 칸으로
// request-data.mjs · request-flow.mjs · film.css · i18n/en.mjs가 바뀌었다. 목록은 그대로이고 판만 올린다(예시 영상 · 그림은 화면이 받을 때 받는다).
// v59(11-13): 받으실 날 고치기(운영 조각 6-A, v58 위) — 직원 결제 칸의 「받으실 날 고치기」 창, 손님 방의 받으실 날 줄 · 일지 줄로
// views.mjs · 직원 결제 칸 모듈(목록 밖) · room-view.mjs · app.mjs · i18n/en.mjs가 바뀌었다. 목록은 그대로이고 판만 올린다.
// v60(11-14): 의뢰서 탭 화면 검수 뒤 고침(v59 위) — 사진 상품에는 목소리 · 소리 파일 칸을 그리지 않고, 좁은 화면의 고지 문구 자리가 밑줄 글과 겹치지 않으며,
// 영어의 표시 · 심의 낱말을 맞췄다(request-data.mjs · request-flow.mjs · film.css · i18n/en.mjs). 목록은 그대로이고 판만 올린다.
// v61(11-14): 의뢰서 글 두 곳(v60 위) — 권리 동의 줄에 「음악」, 첫 화면 약속 줄에 「웃음으로 퍼지게」(request-flow.mjs · film-home.mjs · i18n/en.mjs). 목록은 그대로이고 판만 올린다.
// v62(11-14): 제작 자리 · 대기(운영 조각 6-B, v61 위) — 첫 화면의 「예약이 찼어요」, 의뢰서 첫 질문 · 결제 카드 · 방향 제안의 자리 한 줄, 직원 첫 화면의 자리 칸 · 결제 창 경고로
// app.mjs · views.mjs · film-home.mjs · request-flow.mjs · room-view.mjs · film-views.mjs · api.mjs · film.css · staff.css · i18n/en.mjs · 글꼴 조각(와 목록 밖의 직원 결제 칸 모듈)이 바뀌었다. 목록은 그대로이고 판만 올린다.
// v63(11-14): 알림 명단(운영 조각 6-C, v62 위) — 대기까지 찬 첫 화면 안내에 「열리면 메일로 알려 드릴까요?」 메일 한 칸 · 「알림을 걸어 두었어요」 한 줄로
// film-home.mjs · app.mjs · api.mjs · film.css · i18n/en.mjs가 바뀌었다(글꼴 조각은 새 글자가 없어 그대로). 목록은 그대로이고 판만 올린다.
// v64(11-14): 의뢰서 탭 후속(v63 위) — 고객 방 「보내 주신 의뢰서」 요약에서 「꼭 붙일 표시」 · 「얼마나 과감하게」 · 「목소리」 세 줄을 빼고, 직원의 방향 제안 창 · 1차안 보내기 창에
// 손님이 고른 과감함 · 꼭 붙일 표시를 알려 주는 문단을 넣었다(room-view.mjs · views.mjs · app.mjs). 목록은 그대로이고 판만 올린다.
// v65(11-14): 운영판(운영 조각 8-A, v64 위) — 직원 머리의 「운영판」 탭(여섯 달 매출 · 받을 돈 · 4주 일정 · 건별 표 · 월 CSV), 결제 확인 창의 받은 곳 · 금액 · 실수령 칸으로
// app.mjs · views.mjs · staff.css · 새 직원 모듈 ledger-view.mjs(목록 밖 — 직원만 늦게 불러온다) · 글꼴 조각이 바뀌었다. 목록은 그대로이고 판만 올린다.
// v66(11-15): 문의 사진(운영 조각 8-B, v65 위) — 고객 방 일지의 묻기 칸에 「사진 붙이기」(JPG · PNG 넷까지 · 미리 보기와 빼기), 보낸 문의 줄의 사진 띠, 직원 화면의 문의 사진으로
// app.mjs · film-views.mjs · room-view.mjs · views.mjs · film.css · staff.css · i18n/en.mjs가 바뀌었다(글꼴 조각은 새 글자가 없어 그대로). 목록은 그대로이고 판만 올린다.
// v67: 공통 진입의 메모리 수신기를 공개 셸에 포함한다. 초대와 API 응답은 캐시하지 않는다.
// v68(11-16): 고객 방 「마케팅 성과」 칸 — 방의 입구 줄 · 머리 칸 이름으로 views.mjs · film-views.mjs · room-view.mjs · app.mjs · api.mjs · film-legacy.css · i18n/en.mjs가 바뀌었다(v67 위).
// 칸 화면 모듈 marketing-view.mjs는 스위치(features.marketing)가 켜진 손님이 칸을 처음 열 때만 받으므로 미리 받지 않고 받을 때 담는 목록(RUNTIME)에 둔다. 리포트는 API라 담지 않는다.
// v69(11-17): 메인 네 편 — 완성 광고 목록 · 첫 화면 쇼릴 4판(영상 둘은 같은 이름에 바이트만 바뀜, 포스터는 그대로) · 「다리가 기억하는 것」(seoullo-bridge, 2000 × 550 — 자르지 않는 칸)으로
// films-view.mjs · film-home.mjs · views.mjs · film.css · app.css · slate-screens.css · i18n/en.mjs가 바뀌었다(v68 위). 목록은 그대로다.
// v70(11-18): 의뢰 기록 90일 시계(판 4 설계 11-7) — 직원 화면의 의뢰 기록 지우기 예고 줄로 직원 전용 모듈과 views.mjs가 바뀌었다(v69 위). 목록은 그대로이고 판만 올린다.
// v71(11-18): 「마케팅 성과」 다듬기 — 휴대폰 머리의 셋째 줄(완성 광고 · 마케팅 성과), 칸의 바로 가기 줄 · 칸 끝 · 이름이 나오지 않은 질문 접기로
// film.css · film-legacy.css · app.mjs · i18n/en.mjs와 받을 때 담는 marketing-view.mjs가 바뀌었다(v70 위). 목록은 그대로이고 판만 올린다.
// v72(11-20): 고객 방 낮 판 — 방(roomView)만 밝은 작업실로 그리고 담당자 한마디 · 받으실 날 · 제목의 강조 구절을 더했다. 목록은 그대로이고, 바뀐 화면 모듈 · 스타일 · 사전을 새로 받게 판만 올린다.
// v73(11-21): 담당자 화면 — 제작 보드의 답할 문의 · 소식 없이 지난 평일 꼬리표, 의뢰 확인의 「문의와 답」, 소식 쓰기 창의 미리 보기. 목록은 그대로이고 바뀐 화면 모듈 · 스타일을 새로 받게 판만 올린다.
// v74(11-21): 다듬기 — 손님 방의 나눈 말(담당자의 말은 옅은 판, 같은 소식은 한 번만), 재생 표의 먹색 판, 눕힌 휴대폰의 인화지 크기, 담당자 화면의 머리 숫자 이름 · 닫기 알림 글 · 번역 미리 보기. 목록은 그대로이고 판만 올린다.
// v75(11-21): 처음 보는 사람용 낱말 — 단계 이름(담당자 검토 · 영상 전 확인, 사진은 첫 장 확인), 「1차안」 문장, 머리의 「접수 번호」 이름표, 「대화만 보기」 · 「이전 기록」, 「SYNK 작품」 칸. 의뢰서 칸 정리 — 피할 말과 피할 느낌을 나눠 묻기, 「그 말을 믿게 할 사실」을 남길 말 아래로, 드문 파일 칸 둘(라벨 인쇄 파일 · 브랜드 음악)을 접힌 줄로, 음료 · 화장품의 내용물 사진 칸 이름. 목록은 그대로다.
// v76(11-22): 인플루언서 광고 창 조각 ① — 손님 칸(people-view.mjs, 받을 때 담음) · 머리 줄 끝과 방 입구 · 끝맺음 한 줄, 직원 「채널 명단」, 글꼴 조각. 미리 받는 목록은 그대로다.
// v77(11-23): 인플루언서 광고 창 조각 ② — 손님 칸의 「내 의뢰」 · 의뢰 시트, 일지 줄, 끝맺음 한 줄, 직원 의뢰 확인의 의뢰 칸 · 제작 보드 꼬리표. 미리 받는 목록은 그대로다.
// v78(11-24): 첫 화면 1쪽을 시안 A 「캐스팅 복도」로 — 왼쪽 문 판(다시 여는 양식 한 벌) · 오른쪽 모델 띠(hall.mjs, 목록에 더함), 들어가는 순간.
// film-home.mjs · app.mjs · film.css · i18n/en.mjs가 바뀌었다. 모델 그림 · 걷는 영상은 캐스팅북(synk.im) 주소라 미리 받지 않는다.
// v79(11-24): 2판 ① 방 틀과 머리 — 방을 시안 A의 검정 왼쪽 판 + 무대로(낮 판을 거둠), 머리 다섯 칸 막대 · 아이콘 셋(의뢰서 서랍 · 나눈 말 서랍 · 「더 보기」), 무대의 복도 · 한 명 띠(hall.mjs). 미리 받는 목록은 그대로다.
// v80(11-26): 남길 작품만(「다리가 기억하는 것」 · 오팔린 「시스루」 · 도담중공업) — 완성 광고 목록 · 쇼릴 시간표 · 의뢰서 업종 그림과 「무엇으로 남길지」 예시 · 3쪽 장면. 목록은 그대로다.
// v81(11-26): 예시 프로젝트와 옛 체험을 「첨벙댕」 한 편으로 바꾸고, 첫 화면 5쪽 · 7쪽 그림(shard.webp · end.webp)과 의뢰서의 예시 그림을 남긴 작품으로 바꿨다. 목록은 그대로이고 바뀐 화면 모듈을 새로 받게 판만 올린다.
// v83(12-07): PULSE 통합 개편 — 직원 3탭/CRM/운영설정/카톡 생성기와 고객 공유 화면(share-view.mjs, 받을 때 담음) · 납품 후 추가 서비스 · 판매 통계 10초 올리기 · 60초 진단 프리필 · 제작 오류 정정 수정 횟수 제외.
// v84(12-08): AI 모델 스물아홉 명 4팀 전면 개편(OPALIN v5 · RIVET · SWELL · NOCTIN) — 새 대표 사진 8장(f12~f15 · m11~m14) 셸 추가 · 6x5 격자 · 글꼴 · 문구 반영.
// v85(12-08): 3축 로스터 — 첫 화면 · 의뢰서에서 예전 일반 모델 열세 명을 빼고 버추얼 아이돌 4팀(대표 OPALIN · SWELL, 더보기 RIVET · NOCTIN) · 오리지널 캐릭터 5종 · 브랜드 맞춤 전속 제작을 세웠다. 캐릭터 스튜디오 그림 다섯 장을 셸에 더했다.
// v86(12-08): 3축 로스터 후속 마감 — 고객 방 멈춘 복도를 현행 출연진 21명(윤슬 F08 중심)으로 통일하고, 걷는 영상 주소를 실서버 -wall.mp4로 맞추며, 오리지널 캐릭터 5종 개별 세로 띠 초점과 의뢰서 칩 이어 쓰기 단계 유지를 보강했다.
// v87(12-08): 오리지널 캐릭터 3종(솔리오 11도트 LED · 유주 꿀빛 초승달 · 비토 아이스블루 LCD) 새 정본 화보 바이트 교체 — 목록은 그대로이고 셸 캐시를 새로 받게 판만 올린다.
// v88(12-08): 오리지널 캐릭터 IP03 상표 안전 명칭 확정(네로 → 노야 · NOYA) — 화보 파일명(noya-studio-169.webp)과 카탈로그 · 영문 사전 갱신.
// v90(12-09): 통합 마스터 브랜드 로고(블레이드 패싯 심볼 + 퓨어 컷 워드마크) 반영 — 로고 4종 · 앱 아이콘 3종(icon-192/512 · synk.svg) · index.html 파비콘 교체, 셸 목록은 그대로 두고 캐시 판만 올린다.
// v91(12-09): 버추얼 아이돌 메인 대표팀 승격(RIVET · NOCTIN 앞자리, OPALIN · SWELL 추가 팀) — 첫 화면 · 의뢰서 · 복도 · 추천 넷 · 서브셋 폰트 · 영문 사전 갱신.
// v92(12-09): 2팀 + 전속 솔로 3인 체제 — OPALIN · SWELL 해체, 윤슬 · 노아 · 시우는 전속 솔로 모델, 세린 · 미아 · 소이 · 재윤 · 유찬 퇴역. 첫 화면 · 의뢰서 · 업종 예시 · 추천 넷 · 영문 사전 갱신.
// v93(12-09): RIVET(R5 Liquid Blade) · NOCTIN(N7 Neo-Gothic Blade) 순수 벡터 팀 로고 2종(assets/casting/logo-{rivet,noctin}.svg) 첫 화면 · 의뢰서 반영 및 셸 목록 추가.
// v94(12-09): RIVET · NOCTIN 데뷔 티저 바로가기 링크(첫 화면 · 의뢰서 출연진 팀 헤더 · 한영 번역) 추가.
// v95(12-09): 카본 문구 교정(닫는 이유 · 이유 · 선택 · 이유: {why} 등) 반영, 셸 캐시 갱신.
// v96(12-09): 옛 스톡모델 열두 명 삭제(대표 결정) — 대표 사진 12장을 셸 목록에서 빼고(M03 유호는 그대로) 셸 캐시 갱신.
// v97(12-10): 옛 스톡모델 삭제 후속 — 예시 방향 · 완성 광고 출연 이름 · 권리 안내 · 지운 모델 제안 대체 카드를 고치고 셸 캐시 갱신.
// v98(12-10): 옛 스톡모델 삭제 3차 보완 — 의뢰서 모델 단계 유지 · 지운 제안 모델의 방향 고르기 대체 모델 · 광고 기획 서고 안내 문구를 고치고 셸 캐시 갱신.
// 퇴역한 다섯 명의 대표 사진은 예전 방이 읽으므로 셸 목록에 그대로 둔다.
// v100(12-14): 새 의뢰서(퀀텀점프 시안 B 룩북) — 주소 하나로 초안부터 보여 주는 request-draft.mjs · request-draft.css를 셸 목록에, 초안 장면 세 장은 받을 때 담는 목록에 둔다.
// 소리 두 곡(assets/request/draft-music-*.mp3)은 브라우저가 나눠 받기(206)로 받아 캐시에 넣을 수 없으므로 목록에 넣지 않는다. app.mjs · request-backend.mjs · i18n/en.mjs · 글꼴 조각도 바뀌었다.
// v101(12-15): 첫 화면을 흰 룩북으로 바꾸고(film-home.mjs · film.css · views.mjs), 완성 작품을 수상작과 우리 아이돌 최근 영상으로 바꿨다(films-view.mjs · i18n/en.mjs).
//   같은 판에 2028 로스터: RIVET에 윤슬(F08) 편입, 보니(F15) 퇴역, 전속 솔로 모델 2인(노아 · 시우), RIVET 로고와 두 팀 새 화보 · 한 줄 · 영문 사전.
// 첫 화면 머리의 먹색 로고(logo-ink)를 셸에 두고, 이제 첫 화면이 쓰지 않는 쇼릴 포스터 둘은 뺐다.
// v102(12-16): 제작 설계의 전신 사진을 칸 안에 통째로 담고(casting.css), 첫 화면의 의뢰 안내 두 줄과 퇴역한 보니의 장면 이름을 지금 의뢰서와 사진에 맞췄다(film-home.mjs · casting-catalog.mjs · i18n/en.mjs · 글꼴 조각).
//   같은 판에서 하늘 판 의뢰서의 「적은 내용」 판을 미리 보기 칸 밖 맨 위 층으로 옮겨 입력칸과 겹치지 않고 휴대폰에서도 열리게 했고(request-flow.mjs),
//   휴대폰 · 세로 창의 아래 단추 줄 띠를 꽉 찬 남색으로 바꿔 밑을 지나가는 글이 비치지 않게 했다(film.css).
// v103(12-16): 첫 화면을 맡길 수 있는 일 중심으로 다시 짜고(film-home.mjs · film.css), 제이든을 새 사진과 이름표로 바꾸고(casting-catalog.mjs · i18n/en.mjs), RIVET EP.01과 세로 「시스루」를 작품 칸에 실었다.
// v104(12-16): 납품과 추가 서비스 뒤따름. 패키지마다 필요한 납품 파일, 숫자 볼 날, 맞는 추가 서비스만 펼치고 나머지는 접기(film-views.mjs · views.mjs · room-view.mjs · app.mjs · 직원 화면 · slate-screens.css),
//   허리 위 룩과 장면 사진은 칸을 채우고 전신 사진만 통째로 담기(casting.css), 크게 보기 창이 떠 있으면 Esc가 뒤의 의뢰서 판을 닫지 않기(request-flow.mjs).
// v105(12-18): 짧은 초대코드 — 코드 읽기 규칙 entry-code.mjs를 더하고(이름에 invite를 넣지 않는다: 셸 목록은 초대 경로를 담지 않는다는 시험 규칙), 첫 화면 다시 열기 칸이 코드와 링크를 함께 받는다.
// v106(12-18): 1차안 룩 보드와 가편집 — 손님 1차안 판에 룩 보드 격자와 크게 보기, 소리와 함께 보기(film-views.mjs · room-view.mjs · film.css · app.mjs · i18n/en.mjs),
//   직원 장면 구성 칸의 1차안 꾸러미와 검수 창(preview-view.mjs · views.mjs · 직원 책상 · slate-screens.css). 목록은 그대로이고 판만 올린다.
// v107(12-18): 제작 과정 공유 — 제작 중인 방의 단계 띠, 칸마다 작업 자료 넘겨 보기와 크게 보기, 작업 소식 클립(film-views.mjs · room-view.mjs · 직원 책상 · views.mjs · app.mjs · demo-film.mjs ·
//   film.css · slate-screens.css · i18n/en.mjs). 목록은 그대로이고 판만 올린다.
// v108(12-18): 납품 보너스 꾸러미와 손님 전체 받기 — 상품별 꾸러미 칸 표 bonus-plan.mjs를 더하고, 납품 칸에 전체 받기 줄 · 꾸러미 칸 · 보관 기한 문장(views.mjs · film-views.mjs · room-view.mjs · film-review.mjs · app.mjs · film.css),
// 직원 데스크에 꾸러미 칸과 채우기 창(직원 데스크 모듈 · slate-screens.css · staff.css)을 둔다.
// v109(12-20): 오리지널 캐릭터가 여섯이 됐다 — 유주 · 비토 새 모습과 새 친구 모루(casting-catalog.mjs · request-data.mjs · request-draft.mjs · film-home.mjs · request-flow.mjs · film.css · i18n/en.mjs,
//   assets/casting/ip의 화보 셋). 같은 이름의 그림을 새로 받게 판을 올린다.
// v110(12-23): 올린 사진을 어느 화면에나 뜨는 형식으로 맞추는 photo-ready.mjs를 더하고(request-backend.mjs · app.mjs), 못 띄우는 파일은 이름으로 보인다(request-draft.mjs · request-draft.css).
//   같은 판에서 파일 받기가 첨부로 내려오고(api.mjs · views.mjs · share-view.mjs), 끝 쪽 제목과 창 제목, 앱 소개가 첫 화면 말과 같아졌다(film-home.mjs · film.css · boot-locale.js · manifest).
// v111(12-25): 손끝과 실시간 — 누르는 자리가 눌리고(touch.mjs), 화면을 열어 둔 채로도 새 소식이 저절로 오며(live.mjs · app.mjs), 결제 안내에서 금액과 계좌를 하나씩 복사하고 입금했다고 알린다(film-views.mjs · app.mjs).
//   의뢰서에 받는 날 셈과 메일 칸이 서고(request-draft.mjs · request-draft.css), 어느 광고로 오셨는지 이어 준다(came-from.mjs를 더했다).
// v112(12-25): 문 무대 — 방이 들판의 문 하나가 되고 그 안에서 광고가 자란다. 문과 컷 띠, 상영, 담기, 밀어서 확정하기 모듈 여섯을 더하고(room-door.mjs · cut-strip.mjs · door-stage.mjs · keep-file.mjs · premiere.mjs · slide-decide.mjs),
//   문 그림 일곱(assets/door)은 방을 처음 열 때 담는다. 납품 선물에 매장 화면용과 과정 영상, 댓글과 메시지 답변이 함께 든다.
//   같은 판에서 두 방향을 문 안에서 밀어 견주고(way-wipe.mjs), 화면을 눌러 고칠 곳을 남기고(point-note.mjs), 고친 곳의 전과 뒤(fixed-look.mjs)와 올라간 모습(post-look.mjs)을 보고 확정한다. 넓은 그림은 볼 곳이 문 안에 든다(picture-focus.mjs).
//   의뢰서를 한참 적다가 뒤로 가도 앱을 떠나지 않고 앞 물음으로 간다(back-steps.mjs).
// v113(12-25): 우리 가게 한 장으로 여는 의뢰서 — 주소에 한 장이 실려 오면(app.mjs · request-backend.mjs) 광고할 것만 골라 초안을 짜고, 보내기 전에 한 장을 함께 보낼지 고른다(request-draft.mjs · request-draft.css).
//   양식(shop-sheet.mjs)과 한 장에서 의뢰서 칸을 꺼내는 셈(sheet-in.mjs), 둘째 누름 거르기(press.mjs)를 더했다.
const CACHE = 'synk-pulse-shell-v113-sheet-20261225';
const BASE = '/pulse-app/';
const FILES = ['production.css','preview.css','production-ui.mjs','production-context.mjs','deliverables-view.mjs','feedback-rounds-view.mjs','preview-view.mjs','animatic-player.mjs','index.html','app.css','casting.css','casting-view.mjs','casting-catalog.mjs','films-view.mjs','assets/casting/m03.webp','app.mjs','entry-handoff.mjs','views.mjs','strategy-view.mjs','kickoff-view.mjs','changes-view.mjs','scene-requests-view.mjs','schedule-view.mjs','demo.mjs','api.mjs','live.mjs','push.mjs','install.mjs','manifest.webmanifest','assets/brand-pulse.webp','assets/InterTight.woff2','assets/SYNKLatin-Regular.woff2','assets/SYNKLatin-SemiBold.woff2','assets/SYNKLatin-Bold.woff2','assets/DMMono.ttf','assets/stage/hero-camera.webp','assets/stage/stage-strategy.webp','assets/stage/stage-direction.webp','assets/stage/stage-concepts.webp','assets/stage/stage-storyboard.webp','assets/stage/stage-review.webp','assets/stage/stage-history.webp','icons/icon-192.png','icons/icon-512.png'].map(name=>BASE+name);
// 11-03 아이돌 두 팀 여덟 명 · 12-08 아이돌 2호 두 팀 여덟 명도 셸에 둔다.
for(const id of ['f08','f09','f10','f11','f12','f13','f14','f15','m07','m08','m09','m10','m11','m12','m13','m14'])FILES.push(BASE+'assets/casting/'+id+'.webp');
// 12-08 오리지널 캐릭터(12-20부터 6종)의 스튜디오 정본 그림(첫 화면 1쪽 · 의뢰서 출연진 고르기).
for(const name of ['mongle','solio','noya','yuzu','bito','moru'])FILES.push(BASE+'assets/casting/ip/'+name+'-studio-169.webp');
// 12-09 버추얼 아이돌 대표 2팀 순수 벡터 로고(RIVET R5 · NOCTIN N7).
for(const team of ['rivet','noctin'])FILES.push(BASE+'assets/casting/logo-'+team+'.svg');
FILES.push(BASE+'motion.mjs',BASE+'touch.mjs',BASE+'request-data.mjs',BASE+'request-flow.mjs',BASE+'request-backend.mjs',BASE+'film-views.mjs',BASE+'room-view.mjs',BASE+'demo-film.mjs',BASE+'slate.css',BASE+'slate-screens.css',BASE+'slate-legacy.css',BASE+'staff.css',BASE+'assets/request/logo-paper.webp');
FILES.push(BASE+'film.css',BASE+'film-legacy.css',BASE+'film-home.mjs',BASE+'hall.mjs',BASE+'film-review.mjs',BASE+'assets/request/logo-ink.webp');
for(const name of ['SYNKSans-pulse-latin','SYNKSans-pulse-first','SYNKSans-pulse-ui','NotoSerifKR-300-sym','NotoSerifKR-300-ui'])FILES.push(BASE+'assets/'+name+'.woff2');
FILES.push(BASE+'i18n.mjs',BASE+'i18n/en.mjs',BASE+'casting-choice.mjs',BASE+'locale-menu.mjs');
FILES.push(BASE+'persona-view.mjs');
FILES.push(BASE+'my-models.mjs');
FILES.push(BASE+'boot-locale.js');
FILES.push(BASE+'entry-code.mjs');
FILES.push(BASE+'bonus-plan.mjs');
FILES.push(BASE+'photo-ready.mjs');
FILES.push(BASE+'came-from.mjs');
FILES.push(BASE+'shop-sheet.mjs',BASE+'sheet-in.mjs',BASE+'press.mjs');
for(const name of ['room-door.mjs','cut-strip.mjs','door-stage.mjs','keep-file.mjs','premiere.mjs','slide-decide.mjs'])FILES.push(BASE+name);
for(const name of ['way-wipe.mjs','point-note.mjs','fixed-look.mjs','post-look.mjs','picture-focus.mjs','back-steps.mjs'])FILES.push(BASE+name);
FILES.push(BASE+'request-draft.mjs',BASE+'request-draft.css');
// 미리 받지 않고, 화면이 받을 때 담아 두는 파일(그 뒤로는 끊겨도 그대로 쓴다). 영어 제목 글꼴 B(15KB, 11-11)는 아래 따로 더한다 — 영어 화면에서만 받는다.
const RUNTIME = ['assets/SUIT.woff2','assets/NotoSerifKR-300.woff2','assets/SYNKSans-pulse-rest.woff2','assets/NotoSerifKR-300-rest.woff2'].map(name=>BASE+name);
RUNTIME.push(BASE+'marketing-view.mjs');
// 인플루언서 광고 칸 모듈(11-22 조각 ①)도 스위치(features.people)가 켜진 손님이 칸을 처음 열 때만 받는다. 직원 「채널 명단」 화면 모듈은 담지 않는다.
RUNTIME.push(BASE+'people-view.mjs');
RUNTIME.push(BASE+'share-view.mjs');
for(const scene of ['gallery','linen','table','bar'])RUNTIME.push(BASE+'assets/request/draft-scene-'+scene+'.webp');
for(const name of ['sky-tall','sky-wide','grass-back','grass-front','grass-near','frame','leaf'])RUNTIME.push(BASE+'assets/door/'+name+'.webp');
RUNTIME.push(BASE+'assets/NotoSerifDisplay-Light-latin.woff2');
const ALLOWED = new Set([...FILES,...RUNTIME]);
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('synk-pulse-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin||url.search||(!ALLOWED.has(url.pathname)&&url.pathname!==BASE))return;
  if(url.pathname===BASE){event.respondWith(fetch(req).catch(()=>caches.match(BASE+'index.html')));return;}
  event.respondWith(fetch(req).then(response=>{if(response.ok&&response.type==='basic'){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(req,copy)));}return response;}).catch(()=>caches.match(req)));
});
