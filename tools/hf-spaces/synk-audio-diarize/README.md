---
title: SYNK Audio Diarize & SRT
emoji: 🎙️
colorFrom: gray
colorTo: yellow
sdk: gradio
python_version: 3.12.12
sdk_version: 5.35.0
app_file: app.py
pinned: false
preload_from_hub:
  - openai/whisper-large-v3-turbo
  - anton-l/wav2vec2-base-superb-sv
---

# SYNK Audio Diarize & SRT (비공개)

synkbrief 롱폼 라디오 코너 음성을 받아 화자를 나누고 한국어 정밀 자막(`subtitles-<언어>.srt`)과
화자별 좌우 파형 배치(`host_left` / `host_right` / `host_shared`) JSON을 돌려준다.

- 받아쓰기: `openai/whisper-large-v3-turbo` (MIT), 단어 단위 타임스탬프
- 화자 임베딩: `anton-l/wav2vec2-base-superb-sv` (Apache-2.0) + 코사인 평균 연결 군집
- 좌우 고정: 화자별 F0 중앙값 차이가 15Hz 이상이면 저음 왼쪽, 고음 오른쪽. 아니면 가운데 통합 파형
- API: `/diarize` — `(audio_path, language, num_speakers, include_speaker_label)` → `(srt_file, result_json, preview_md)`
- 보컬 분리: `torchaudio` `HDEMUCS_HIGH_MUSDB_PLUS` (코드 BSD-2-Clause, 모델 MIT, 44.1kHz 스테레오, 최대 10분)
- API: `/separate_vocals` — `(audio_path)` → `(vocals_wav, accompaniment_wav, info_text)`

```python
from gradio_client import Client, handle_file
c = Client("<owner>/synk-audio-diarize", token=...)
srt, js, md = c.predict(handle_file("corner_01.wav"), "ko", 2, False, api_name="/diarize")
vocals, accompaniment, info = c.predict(handle_file("song.mp3"), api_name="/separate_vocals")
```
