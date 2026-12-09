# SYNK ENTERTAINMENT 아티스트 로고 정본 — NOCTIN & RIVET (2026-12-09 확정)

> **2026-12-09 유호님 최종 확정.** 기존 3D 베벨·구슬 워드마크(`NOCTIN.webp`, `RIVET.webp`)를 전면 폐기하고, SYNK 통합 브랜드 로고(블레이드 패싯)와 급을 맞춘 순수 흑백 벡터 아티스트 아이덴티티 정본(**NOCTIN = N7 Neo-Gothic Blade**, **RIVET = R5 Liquid Blade**)으로 통일한다.

## 1. 팀별 정본 조형

- **NOCTIN (녹틴 · 4인조 하이패션 보이그룹) — `N7 Neo-Gothic Blade`**
  - **심볼:** 수직 창날과 초승달 칼날이 얽힌 다크 하이패션 은장 펜던트형 `N` 모노그램.
  - **워드마크:** 굵기 대비와 치명적인 뾰족 꼬리 세리프가 살아 있는 커스텀 `NOCTIN` 레터링. 블루아워 블랙 수트 화보와 고단가 향수·시계·하이패션 캠페인에 맞춰 설계했다.
- **RIVET (리벳 · 4인조 서울 록 스트리트 걸크러시 걸그룹) — `R5 Liquid Blade`**
  - **심볼:** 채찍처럼 날렵하게 휘어 오르는 칼날형 `RV` 모노그램. 기존 쇠구슬·구멍 장식을 완전히 제거했다.
  - **워드마크:** 유려하게 날이 선 커스텀 `RIVET` 레터링(대문자 `I` 위 터키어 점 완전 제거). 서울 콘크리트 옥상과 블랙 레더·생지 데님 록 스트리트 무드에 맞춰 설계했다.

## 2. 정본 파일 목록

| 구분 | 파일 위치 | 용도 |
|---|---|---|
| 순수 벡터 SVG (16종) | `svg/{noctin,rivet}-{symbol,wordmark,lockup-h,lockup-v}-{dark,white}.svg` | 웹, 앱, 모션 그래픽, 인쇄 원본(단일 경로 `nonzero`) |
| Illustrator 벡터 원본 (8종) | `ai/{NOCTIN,RIVET}-{Symbol,Wordmark,Lockup,Emblem}.ai` | Adobe Illustrator 편집·패키지·굿즈·은장 주얼리·자수 제작 |
| 초고해상도 투명 PNG (16종) | `png/{noctin,rivet}-{symbol,wordmark,lockup-h,lockup-v}-{dark,white}.png` | 프레젠테이션, 보도자료, 영상 편집, 합성 원본 |
| 웹 최적화 투명 WebP (16종) | `webp/{noctin,rivet}-{symbol,wordmark,lockup-h,lockup-v}-{white,dark}.webp` | 캐스팅북(`그룹로고/*.webp`), `synk.im/studio/` 로스터 무대 |
| 공식 SNS 프로필·배너 (8종) | `social/profile-{noctin,rivet}-{dark,light}.png` (1080²), `social/banner-x-*.png` (1500×500), `social/banner-youtube-*.png` (2560×1440) | 인스타그램·유튜브·틱톡·X 공식 아티스트 채널 |
| 9:16 영상 엔딩카드 (4종) | `endcard/{noctin,rivet}_endcard.{svg,png}` (1080×1920) | After Effects 2027 32bpc 및 Remotion 데뷔 티저·숏폼·LAB 실사 공용 정본 |
| 3초 투명 알파 로고 모션 (재현 스크립트 + 10종 산출물) | `motion/render-motions.mjs` (재현 원본) · 로컬/보관함 `SYNK-보관함/디자인/아이돌로고_정본_20261209/motion/` (`{noctin,rivet}_{9x16,16x9}_3s_alpha.{webm,mov}`, `{noctin,rivet}_9x16_3s_preview.mp4`, 48fps · 3.00s) | 숏폼·데뷔 티저·MV·광고 끝단 칼날 등장 모션(N7 수직 슬릿 리빌 · R5 26° 채찍 슬래시 리빌, VP9 투명 WebM + 10비트 ProRes 4444 알파 MOV) |

## 3. 사용 기준

1. **단색 원칙:** 밝은 바탕에서는 `#0B0B0D`(옵시디언 블랙), 어두운 바탕과 화보·영상 위에서는 `#FFFFFF`(순백) 단색만 사용한다. 3D 베벨·그라데이션·네온 글로우·임의 테두리를 씌우지 않는다.
2. **비율과 여백:** 제공된 SVG·AI·PNG·WebP의 가로세로 비율을 늘리거나 압축하지 않는다. 심볼 높이의 최소 20% 이상을 사방 안전 여백으로 확보한다.
3. **화보 및 영상 배치:** 16:9 단체 화보 위에는 가로 락업(`lockup-h-white`)을, 9:16 세로 영상 상단 여백에는 `endcard/{noctin,rivet}_endcard.{svg,png}` 정본을 사용한다.
4. **원형 SNS 아바타:** `social/profile-{noctin,rivet}-{dark,light}.png` 또는 단독 심볼(`symbol`)만 사용한다.
