# ARTIST 자산과 약점

2026-12-07 개편 기준. SYNK 엔터테인먼트 아티스트 부서의 자산이다. 본질은 [사람들이 우리 인물을 진짜로 좋아하게 되어, 같은 인물을 다시 찾아오고 곁에 두고 싶어 하게 만드는 것](../본질.md)이다. Wave 2A(2026-12-07)에 옛 `PULSE.md`의 AI 모델 갈래를 이 시트로 옮겼다(옛 키 PULSE → ARTIST · CONTENTS · MARKETING).

## 가동 자산

- [AI 모델 캐스팅 목록](../../마케팅/PULSE_AI모델_캐스팅_20260930/README.md): 만들어 둔 PULSE AI 모델이다. SYNK 자체 채널과 엔터 IP 콘텐츠의 인물은 이 PULSE 모델(여섯 친구와 만든 AI 모델)만 쓴다.
- `synk.im/entertainment/artist/#follow-hub` · `synk.im/en/entertainment/artist/`: RIVET(4인조), NOCTIN(4인조), 전속 솔로 3인 및 오리지널 5캐릭터별로 멤버 구성·최근 공개 편·캐스팅북·공식 채널을 한곳에 묶은 한·영 아티스트 재방문 허브와 `ItemList`·`FAQPage` JSON-LD(영문 보이는 FAQ 3문항 포함)를 라이브 운영한다(2026-12-09 Wave 4B · 2026-12-10 Wave 4C 영문판·Wave 4D FAQ 및 허브 핵심행동 `artist_hub_outbound`·`artist_hub_en_outbound` 추가).
- [현역 실사 아티스트 11인 캐릭터 바이블](../../마케팅/PULSE_AI모델_캐스팅_20260930/아티스트11인_캐릭터바이블.md) ([기계 판독 정본 JSON](../../마케팅/PULSE_AI모델_캐스팅_20260930/아티스트11인_캐릭터시트_정본.json)): RIVET 4인, NOCTIN 4인, 전속 솔로 3인의 성격·겉과 속 반전·말투 문법·상황별 대사 은행·생활 설정·팀 관계도·적재적소 캐스팅 매트릭스·실사 자동 발성 디렉션 정본이다.
- 여섯 친구(몽글, 솔리오, 노야, 유주, 비토, 모루): 생김새 정본은 `tools/lib/마스코트자산.js`다. 정본은 생김새 참고로만 쓰고, 장면과 함께 새로 굽는다.
- 고객사 가게 · 브랜드 마스코트는 고객 귀속 자산이라 이 목록에 넣지 않는다.

## 재는 길

- `synk.im/entertainment/artist/`(`artist_hub_outbound`)와 `synk.im/en/entertainment/artist/`(`artist_hub_en_outbound`)에 공식 채널·캐스팅북 이탈 핵심행동 측정(`/assets/v13/hub-action.js`, 개인정보·목적지 URL 비전송)이 라이브 올라 있다(2026-12-10 Wave 4D). 인물 단위 재방문은 게시 장부 반응과 병행해 본다.

## 약점

- **① 인물을 좋아하게 된 사람이 다시 올 곳이 없다.** (1차 풀림 2026-12-09 Wave 4B) `synk.im/entertainment/artist/#follow-hub`에 RIVET·NOCTIN·전속 솔로 3인 및 오리지널 5캐릭터별 재방문 허브와 공식 채널 바로가기를 공개하고 `/entertainment/contents/`에서 연결했다. 개별 인물 아카이브 피드 자동 갱신과 인물별 재방문 계측은 후속 과제다.
- **② 버추얼 아이돌 · 이모티콘 · 굿즈처럼 곁에 두는 상품이 없다.** 인물을 산 · 받은 흔적이 남는 자리가 없어 팬덤이 숫자로 쌓이지 않는다.
- **③ 새 인물과 목소리의 권리 점검이 손으로만 된다.** (2차 풀림 2026-12-10 Wave 4D Track 1, 커밋 `5ee7f76d1`) `tools/올리기전검사.js`에 `㉛ 인물 권리 원장`(`tools/lib/권리관문연동.js`, 단일 8규칙 소유권 상태기계 · 전수 1,700조합 검증 · 고객 마스코트 혼입 차단)을 자동 연동하고, 현역 실사 12인의 기반 모델 라이선스(`Tongyi-MAI/Z-Image-Turbo` + `ostris/zimage_turbo_training_adapter` Apache-2.0)와 오리지널·마스코트 비적용을 `ip-rights-ledger.json`에 대조·반영했다. 실존 인물 생체 유사도 18인 실측과 다중 경로 음성 약관 대조(`pending`/`pending_verification`)는 후속 과제다.
