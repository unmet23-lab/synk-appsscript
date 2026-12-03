---
title: SYNK Media Studio (Private)
emoji: 🎨
colorFrom: gray
colorTo: indigo
sdk: gradio
python_version: 3.12.12
sdk_version: 5.35.0
app_file: app.py
pinned: false
preload_from_hub:
  - ZhengPeng7/BiRefNet_HR
  - caidas/swin2SR-realworld-sr-x4-64-bsrgan-psnr
---

# SYNK Media Studio (비공개)

상업용으로 쓸 수 있는 모델만 써서 누끼, 4배 초해상도, 스튜디오 컷 합성을 한 Space에서 한다.

| API | 입력 | 출력 |
| --- | --- | --- |
| `/remove_bg` | `image`, `resolution` (1024 또는 2048) | RGBA PNG 경로, 마스크 PNG 경로 |
| `/upscale` | `image`, `scale_mode` ("4x" 또는 "2x") | 확대 PNG 경로, 안내 글 |
| `/studio_cut` | `image`, `bg_preset`, `custom_hex`, `aspect`, `padding_pct` | 스튜디오 컷 PNG 경로, 안내 글 |

- 누끼: `ZhengPeng7/BiRefNet_HR` (MIT)
- 초해상도: `caidas/swin2SR-realworld-sr-x4-64-bsrgan-psnr` (Apache-2.0), 256px 타일과 32px 겹침, 선형 페더링 합성
- 입력 긴 변이 1024px를 넘으면 1024px로 줄여서 처리하므로 4배 결과는 최대 4096px이다.
