# `synk-media-gate` (`tools/media-gate-rs`)

SYNK 영상·오디오 0토큰 검사(`tools/모션색연속성.js`, `tools/미디어지문.js`, Wave 4부터 `tools/바탕잡음.py` · `tools/lib/바탕소리관문.js`, `tools/정지구간.js`, `tools/최종본검사.py` 화소, Wave 5부터 `tools/목소리엉킴.py` · `tools/올리기전검사.js` ⑭ 목소리 엉킴)의 핵심 연산을 단일 **Rust + x86_64 SIMD(AVX2/SSE2)** 바이너리로 통합한 실행기다.  
함께 진행한 라디오 렌더러(`tools/synkbrief-radio-render/src/yuv.rs`) BT.709 RGB24 → YUV420p AVX2/SSE2 SIMD 가속 실측 결과도 아래에 함께 기록한다.

## 올리기 전 검사와 받은 뒤 검사

저장소 루트에서 `node tools/media-gate-rs/install.cjs`로 설치한다. `SYNK_MEDIA_GATE_BIN`으로 실행 파일을 지정하거나 `SYNK_MEDIA_GATE_DIR`로 설치 폴더를 바꿀 수 있다. `SYNK_CORTEX_NATIVE`의 기본값 `auto`는 설치된 실행기를 먼저 시도한다. `off`는 기존 경로를 사용하며 `require`에서는 실행기가 필요하다.

- `prepublish-single-pass <영상>`은 같은 디코더에서 4fps 구성, 10fps 컷과 박자, 원래 시각과 정지, 첫 음성의 무음 구간과 음량을 잰다. 파일 SHA-256은 동시에 청크로 읽는다. 손상이나 시작 시각 오프셋이 있으면 사전검사가 원래 FFprobe 진단을 확인한다. 검토 자료 생성은 별도다.
- `--ocr-dir <빈 폴더>`를 주면 같은 패스에서 JPEG와 540×960 회색 프레임 파일을 쓴다. `plain-white <frames.gray>`는 표준 입력으로 `[{"frame":0,"x0":0,"y0":0,"x1":1080,"y1":1920}]` 형식의 JSON을 읽는다. 프레임은 0부터 세며 호출자가 임시 폴더를 정리한다.
- `composition`, `homage`, `audio-gap`은 파일 하나를 받는다. 무음 구간은 FFmpeg의 정수 문턱 절삭을 피하도록 양쪽에서 PCM을 배정밀도로 변환한 다음 잰다. 가장자리와 통과 기준은 기존 JS 판정 함수를 공유한다.
- `post-receive-check ghost`는 320×180 회색 원자료를 받는다. `perimeter <창 길이> <움직임 문턱> <굳은 비율>`은 각 프레임 쌍마다 높이(u32)와 가로 320인 움직임 및 기울기 평면 두 장(float32)을 작은 바이트 순서로 받는다. OpenCV의 광학 흐름과 자르기는 Python에서 구한다.
- `stream-sha256 <파일>`은 파일 대신 `-`를 주면 표준 입력을 읽는다. 새 명령 목록은 `--simd-info`의 `extensions`에 있다.

## 3줄 한계 잣대

1. **막을 위협:** GA8 불변 스냅샷 + 전후 SHA-256 대조 누락 방지, FFmpeg 타임아웃·stderr 드레인 데드락 방지, SIMD와 스칼라 구현 간 결과 불일치 방지, 기존 `모션색연속성.test.mjs` · `미디어지문.test.js` · `synkbrief-radio-render` 테스트 회귀 방지.
2. **제외 이론 경계:** 수동 `.asm`/`.s` 어셈블리 파일은 두지 않고 Rust `std::arch` 런타임 `is_x86_feature_detected!` + 포터블 스칼라 폴백만 사용한다. 외부 ML 모델(`earshot`, `노래검수.py` 보컬 분리)은 기존 호출 경로를 그대로 유지한다.
3. **실패 동작:** `synk-media-gate.exe`가 설치되어 있지 않거나 실행에 실패하거나 `SYNK_MOTION_ENGINE=python` / `SYNK_MOTION_FORCE_NUMPY=1` / `SYNK_MEDIA_FP_ENGINE=node`가 지정되면 기존 Python(`tools/lib/모션색연속성관문.py`) 및 Node(`tools/미디어지문.js` 4단계) 경로로 100% 자동 폴백한다.

### Wave 4 한계 잣대(바탕잡음 · 정지구간 · 최종본검사)

1. **막을 위협:** Rust+AVX2 경로와 기존 Python/Node 경로의 수치 불일치 · 판정 이탈, FFmpeg stdout/stderr 데드락 · 타임아웃 · 비정상 입력 · `-`로 시작하는 경로 · 필터 주입 · 정수 넘침, 기존 시험 주입(`{ run }`)과 폴백 환경변수 손상.
2. **제외 경계:** OpenCV 컴퓨터 비전(`FlowCut`, ORB, `사람움직임.py`, silero VAD v6)은 보정된 문턱을 지키려고 기존 Python 경로에 둔다. 별도 `.asm`/`.s` 파일과 같은 사용자 파일을 동시에 바꾸는 TOCTOU는 다루지 않는다.
3. **실패 동작:** 미설치 · 손상 · 실행 실패 · 타임아웃 · 출력 형식 오류, 또는 `SYNK_BG_NOISE_ENGINE=python` / `SYNK_STILL_ENGINE=ffmpeg` / `SYNK_FINAL_CHECK_ENGINE=python`이면 예외 없이 기존 Python · FFmpeg · Node 경로로 넘어간다.

### Wave 5 한계 잣대(목소리엉킴 · 올리기전검사 ⑭)

1. **막을 위협:** Rust+AVX2 경로와 Python `목소리엉킴.py`의 엉킨비율 · 프레임 수 · 중앙 기본음 · 최고 음높이 불일치, FFmpeg 비정상 종료 · 부분 디코딩 · NaN/Inf 표본 · 빈/비정상/중복 키 JSON으로 인한 조용한 통과.
2. **제외 경계:** 실행 파일 자체를 변조해 모든 수치 제약을 통과하는 거짓 수치를 넣는 공격, 같은 사용자 파일을 동시에 바꾸는 TOCTOU, 별도 `.asm` 파일.
3. **실패 동작:** 미설치 · 손상 · 실행 실패 · 시간 초과 · 형식 오류, 또는 `SYNK_VOICE_ENGINE=python`(`목소리엉킴.py --python`)이면 예외 없이 기존 Python `analyse()` · `top_pitch()`로 넘어간다(출력 글자는 같다).

## 구성

- `src/simd.rs`: x86_64 AVX2 / SSE2 런타임 분기 + 포터블 스칼라 폴백 커널 4종
  - `sad_u8`: AVX2 `_mm256_sad_epu8`(32B/회) + SSE2 `_mm_sad_epu8`(16B/회) + 스칼라 꼬리
  - `sad_block_8x8`: 8×8 광학 흐름 블록 매칭용 하드웨어 `PSADBW` 커널
  - `rgb24_frame_stats`: RGB24 1패스로 0.299R+0.587G+0.114B 회색, BT.709 휘도, R-B 색온도, `(max-min)` 채도, `select_nth_unstable_by` O(N) 하위 5% 블랙 레벨 산출
  - `pcm_s16le_energy_peak`: 16kHz `s16le` PCM 제곱합(RMS용, `i16::MIN` 오버플로 방지 64비트 누적) 및 절댓값 최대(peak)
  - (Wave 4) `sum_sq_f32_to_f64`: AVX2 `_mm256_cvtps_pd` + `_mm256_mul_pd` + `_mm256_add_pd`(FMA 가정 없음). NumPy `pairwise_sum`의 8칸 누적 · 128개 덩이 재귀 순서를 그대로 따라 세 경로가 비트 단위로 같고 `np.mean(seg.astype(np.float64) ** 2)`와도 비트 단위로 같다
  - (Wave 4) `mse_diff_f32`: `mean((a − b)²)`를 f64로 같은 순서로 누적
  - (Wave 4) `gaussian_blur_f32_2d`: OpenCV `GaussianBlur(g, (0, 0), σ)`(CV_32F, `BORDER_REFLECT_101`) — 커널 크기 `round(σ·8 + 1) | 1`(σ1 → 9, σ3 → 25), 가중치는 `getGaussianKernelBitExact` 순서(OpenCV 커널과 비트 단위로 같음), 너비 · 높이 1이면 그 방향 1칸, 가로(RowFilter 순서) → 세로(대칭 SymmColumnFilter 순서, AVX2 8칸 / SSE2 4칸 `mul_ps` + `add_ps`)
  - (Wave 5) `sum_sq_diff_f64` · `dot_f64`: f64 두 슬라이스의 차 제곱합 · 내적. Wave 4와 같은 NumPy pairwise 순서(AVX2 `__m256d` 둘 · SSE2 `__m128d` 넷 · 스칼라 8칸)라 세 경로가 비트 단위로 같고, `np.sum((f − g) ** 2)`(YIN 차이 함수) · `(seg ** 2).mean()` 분자와도 비트 단위로 같다. FMA 없음, 길이가 다르면 `assert_eq!`
- (Wave 5) `src/voice_check.rs`: `voice-check` 서브커맨드 — `목소리엉킴.py analyse()`(16kHz, `np.hanning(640)`, 160 hop 엄격한 `<`, RMS ≥ 최대×0.12, 자기상관 lag 26..177 첫 최댓값 · 0.3 미만 거름, 자체 4096점 기수 2 FFT, `rfftfreq` 그대로, 80 < f < 5000 · `round_ties_even` 배음 ±0.12, pairwise 합) · `top_pitch()`(48kHz YIN 1920창 · 480 hop · τ 56..400 · 0.1 문턱 · 포물선 보간 · 3프레임 2반음 고름). `--no-pitch`면 48kHz 디코딩을 통째로 건너뛰고 `"최고음높이": null`. 파일 넷까지 동시에, 출력 순서와 `"파일"` 원문 유지. 파일 없음 · FFmpeg 비0 종료(부분 PCM 포함) · 표본 경계 어긋남 · NaN/Inf · 비유한 결과는 실행 전체 종료 2
- (Wave 4) `src/bg_noise.rs`: `bg-noise` 서브커맨드 — `바탕잡음.py measure()`와 같은 셈(32kHz mono f32le 흘려 받기, 1초 칸 RMS · −60dB 거름, `np.hanning(2048)` 그대로, 자체 2048점 기수 2 FFT(f64), 1~12kHz 705칸 `hypot² + 1e-18` 평탄도, `np.median` · `np.std`(ddof 0) · Python `round`), 파일 넷까지 동시에, 출력 순서와 `"파일"` 원문 유지
- (Wave 4) `src/freeze_check.rs`: `freeze-check` 서브커맨드 — `scale=270:-1,format=yuv420p|yuvj420p|yuv422p|yuvj422p|yuv444p|yuvj444p,extractplanes=y,showinfo` rawvideo를 stdout · stderr 두 스레드로 동시에 비우며 `sad_u8`로 이웃 장 차이 평균을 내고 signalstats처럼 `%g`(유효 6자리)로 맞춘다. `-fps_mode passthrough`(VFR에서 장이 덧붙지 않게), 종료 0 · 장 수 = `pts_time` 수(빈 결과 거부) · `showinfo` `n:` 연속 증가(필터 재초기화 감지) · 8비트 YUV(또는 rgb24) 입력일 때만 성공
- (Wave 4) `src/final_check.rs`: `detail-ratio`(고른 장만 계산 스레드 넷으로 σ1 · σ3 흐림 → 가는 결 비) · `audio-rms`(0.25초 칸 RMS dB, `--dur` 채움) 서브커맨드
- `src/main.rs`의 `common`: 새 서브커맨드가 함께 쓰는 FFmpeg 실행기(stdout · stderr 동시 드레인, 제한 시간 감시, 처리기 중단 신호, `ffmpeg`가 없으면 종료 2), 절대 경로 변환, Python `round`
- `src/motion_color.rs`: `motion-color` 서브커맨드 (`synk-motion-color-gate/v1`, GA8 불변 스냅샷 + 전후 SHA-256 재대조 + `색경계_비교.jpg` · `결과.json` 원자 교체, 종료 코드 `0` 통과 / `1` 의심 / `2` 계측 실패)
- `src/media_fp.rs`: `media-fp` 서브커맨드 (SHA-256 · `ffprobe` · 10fps `54×96` gray rawvideo · 16kHz mono `s16le` · `ebur128` LUFS 5종 병렬 스레드 동시 수행)
- `install.cjs`: 릴리스 빌드 및 `%LOCALAPPDATA%\SYNK\media-gate-rs\synk-media-gate.exe` 원자 설치

## 빌드 · 설치 · 테스트

```powershell
$env:PATH = "C:\Users\q1212\Documents\SYNK-appsscript\.tmp\text-compare-rust-toolchain\cargo\bin;$env:PATH"
cargo test --release --locked --manifest-path tools/media-gate-rs/Cargo.toml
node tools/media-gate-rs/install.cjs
node --test tests/media-gate-rs.test.mjs tests/바탕소리관문.test.js tests/모션색연속성.test.mjs tests/미디어지문.test.js tests/올리기전검사.test.js tests/최종본관문.test.js
node --test tests/최종본검사.test.js
node --test tests/media-gate-rs.test.mjs tests/올리기전검사.test.js tests/기록찾기.test.js   # Wave 5
```

### 사용 예시

```powershell
# SIMD 활성 정보 확인
& "$env:LOCALAPPDATA\SYNK\media-gate-rs\synk-media-gate.exe" --simd-info

# 모션·색 연속성 검사 (tools/모션색연속성.js가 자동 우선 호출)
& "$env:LOCALAPPDATA\SYNK\media-gate-rs\synk-media-gate.exe" motion-color sample.mp4 --json

# 미디어 지문 시각·음향·probe·해시 병렬 추출 (tools/미디어지문.js가 자동 우선 호출)
& "$env:LOCALAPPDATA\SYNK\media-gate-rs\synk-media-gate.exe" media-fp sample.mp4 [--no-lufs]

# 바탕 잡음 (tools/lib/바탕소리관문.js runTool · tools/바탕잡음.py 직접 실행이 자동 우선 호출) → 바탕잡음.py와 같은 JSON 배열
& "$env:LOCALAPPDATA\SYNK\media-gate-rs\synk-media-gate.exe" bg-noise -- video.mp4 remotion/public/sfx/bed.wav

# 정지구간 프레임 차이 (tools/정지구간.js frameDiffs가 자동 우선 호출) → {"frames": [[pts_1, yavg_0], …]}
& "$env:LOCALAPPDATA\SYNK\media-gate-rs\synk-media-gate.exe" freeze-check -- video.mp4

# 최종본검사 화소는 tools/최종본검사.py가 자동 우선 호출, audio-rms는 파이썬이 아닌 호출기용 독립 명령
& "$env:LOCALAPPDATA\SYNK\media-gate-rs\synk-media-gate.exe" detail-ratio -- video.mp4 --size 1080x1920 --fps 24 --idxs 94,288,480 --detail-min 5.0
& "$env:LOCALAPPDATA\SYNK\media-gate-rs\synk-media-gate.exe" audio-rms -- video.mp4 --dur 30.016 --rate 16000

# 목소리 엉킴 (tools/목소리엉킴.py가 자동 우선 호출, tools/올리기전검사.js measureTangle은 --no-pitch로 호출)
& "$env:LOCALAPPDATA\SYNK\media-gate-rs\synk-media-gate.exe" voice-check --문턱 0.35 -- vo/a1.wav vo/b1.wav
& "$env:LOCALAPPDATA\SYNK\media-gate-rs\synk-media-gate.exe" voice-check --no-pitch -- vo/a1.wav
# → [{"파일":"vo/a1.wav","프레임":66,"엉킨비율":12.1,"최악3":0.41,"중앙":0.08,"중앙기본음":240.0,"최고음높이":525.3}, {"파일":…,"모음없음":true}]
```

### 폴백 환경변수

- `SYNK_MOTION_ENGINE=python`: `tools/모션색연속성.js`에서 기존 Python 관문을 강제 사용한다.
- `SYNK_MOTION_FORCE_NUMPY=1`: 기존 Python NumPy 블록 매칭 경로를 강제 사용한다.
- `SYNK_MEDIA_FP_ENGINE=node`: `tools/미디어지문.js`에서 기존 Node 4단계 순차 경로를 강제 사용한다.
- `SYNK_MEDIA_GATE_BIN`: 설치 경로 대신 다른 바이너리 경로를 지정할 때 사용한다.
- `SYNK_BG_NOISE_ENGINE=python`: `tools/lib/바탕소리관문.js` · `tools/바탕잡음.py`에서 기존 Python `measure()`를 강제 사용한다(`바탕잡음.py --python`도 같다. 바탕소리관문이 파이썬으로 넘어갈 때는 `--python`을 붙여 Rust를 두 번 부르지 않는다).
- `SYNK_VOICE_ENGINE=python`: `tools/목소리엉킴.py` · `tools/올리기전검사.js` `measureTangle`에서 기존 Python `analyse()` · `top_pitch()`를 강제 사용한다(`목소리엉킴.py --python`도 같다. `measureTangle`이 파이썬으로 넘어갈 때는 `--python`을 붙여 Rust를 두 번 부르지 않는다). 두 호출부 모두 중복 키 · 파일 수/순서/원문 · `모음없음` 행과 수치 행의 상호 배타 · 정수 `프레임 ≥ 1` · `0 ≤ 엉킨비율 ≤ 100` · `0 ≤ 최악3, 중앙 ≤ 1` · `중앙기본음 > 0` · `최고음높이`(null 또는 유한 양수)를 검증하고, `measureTangle`은 파이썬 `f'{x:.1f}'` · `f'{x:.0f}'`과 같은 반올림(딱 반이면 짝수 쪽)으로 `parseTangle`과 같은 값을 만든다.
- `SYNK_STILL_ENGINE=ffmpeg`: `tools/정지구간.js`에서 기존 `tblend + signalstats` 경로를 강제 사용한다.
- `SYNK_FINAL_CHECK_ENGINE=python`: `tools/최종본검사.py`의 화소(`pick` + OpenCV `detail_ratio`)를 기존 경로로 강제한다.
- `audio-rms`는 파이썬이 아닌 호출기용 독립 명령이다. `tools/최종본검사.py`는 `detail-ratio`만 Rust로 부르고 소리 칸(`audio_rms`)은 늘 직접 FFmpeg+NumPy로 잰다(실측상 NumPy 계산이 1ms 미만이라 실행기를 한 번 더 띄우는 쪽이 느리다). 예전 `SYNK_FINAL_CHECK_AUDIO_ENGINE`은 Fable 5.2 검토로 없앴다.
- 폴백 알림: 실행기가 있고 환경변수로 끄지 않았는데 실행 · 검증에 실패해 기존 경로로 넘어갈 때만 stderr에 `[media-gate] <도구> 폴백: <사유>` 한 줄을 남긴다. 꺼 두었거나 실행기가 없는 PC는 조용히 넘어간다.
- 잘린 영상: 엔진과 상관없이 `tools/정지구간.js`는 장 수와 시간 폭이 헤더 길이에 못 미치면 오류로, `tools/바탕잡음.py` · `tools/lib/바탕소리관문.js`는 잰 길이가 오디오 스트림보다 1초 넘게 짧으면 「못잼」으로, `tools/최종본검사.py` `audio_rms`는 오디오 트랙이 있는데 표본을 못 읽으면 못잼으로 막는다.
- `SYNK_MEDIA_GATE_TIMEOUT_SEC`: Wave 4 서브커맨드의 FFmpeg 제한 시간(기본 bg-noise · audio-rms 120초, freeze-check · detail-ratio 180초)을 바꾼다. 시험에서 시간 초과 길을 확인할 때 쓴다.

## 실측 벤치마크 (2026-12-09, Windows x86_64 AVX2, FFmpeg 9.0.2)

### 1. `모션색연속성` — 10초 1080p 30fps 합성 MP4 (움직임 + 컷 + 방향 급반전 + 1프레임 플리커 + 색 튐 + AAC, 3회 중앙값)

| 모드 | 엔진 | 중앙값 (ms) | Rust 대비 배수 | 판정 결과 |
|---|---|---:|---:|---|
| 160w 기본 | Python `cv2-farneback` | 2,554.3 ms | **3.68×** | `pass=false` (움직임 0, 플리커 1, 색 튐 1) |
| 160w 기본 | Python `numpy-blockmatch` | 1,666.0 ms | **2.40×** | `pass=false` (움직임 1, 플리커 1, 색 튐 1) |
| 160w 기본 | **Rust+SIMD `rust-simd-blockmatch`** | **693.7 ms** | 1.00× | **`pass=false` (움직임 1, 플리커 1, 색 튐 1 — NumPy와 구간 100% 일치)** |
| 320w 고해상도 | Python `cv2-farneback` | 3,016.6 ms | **4.33×** | `pass=false` |
| 320w 고해상도 | Python `numpy-blockmatch` | 7,860.2 ms | **11.29×** | `pass=false` |
| 320w 고해상도 | **Rust+SIMD `rust-simd-blockmatch`** | **696.5 ms** | 1.00× | **`pass=false` (160w와 차이 2.8ms — 연산이 FFmpeg 디코딩 뒤로 완전히 숨음)** |

### 2. `미디어지문` — 동일 10초 1080p 30fps + AAC (`--earshot없음`, 3회 중앙값)

| 경로 | 중앙값 (ms) | 속도 배수 | 출력 비교 |
|---|---:|---:|---|
| Node 4단계 순차 (`SYNK_MEDIA_FP_ENGINE=node`) | 802.2 ms | 1.00× | 기준 (`cuts=[0,5]`, `LUFS=-21.7`, `무음비율=0.4`) |
| **Rust+SIMD 병렬 1회 호출 (`synk-media-gate media-fp`)** | **280.5 ms** | **2.86×** | **Node 출력과 `assert.deepEqual` 100% 일치** |

### 3. `tools/synkbrief-radio-render/src/yuv.rs` — BT.709 RGB24 → YUV420p 100프레임 (AVX2 vs 스칼라, 비트 오차 0)

| 해상도 / 스레드 | 스칼라 (100프레임) | AVX2 SIMD (100프레임) | 프레임당 (SIMD) | 배수 | 비트 오차 |
|---|---:|---:|---:|---:|---:|
| 1080p (`1920×1080`) / 1스레드 | 343.56 ms | **160.75 ms** | **1.608 ms/f** | **2.14×** | **0** |
| 1080p (`1920×1080`) / 4스레드 | 763.09 ms | **445.01 ms** | 4.450 ms/f | **1.71×** | **0** |
| 4K (`3840×2160`) / 1스레드 | 1,419.82 ms | **672.44 ms** | **6.724 ms/f** | **2.11×** | **0** |
| 4K (`3840×2160`) / 8스레드 | 659.85 ms | **375.01 ms** | **3.750 ms/f** | **1.76×** | **0** |

> 참고: 1080p에서는 프레임당 계산 시간이 AVX2 기준 1.6ms로 줄어 Windows `std::thread::scope` 스레드 생성 비용이 계산보다 커지므로 1스레드(1.61ms/f)가 가장 빠르며, 4K(화소 4배)에서는 8스레드 + AVX2 조합이 3.75ms/f(266 fps)로 최고 처리량을 낸다. 같은 날 Linux 일꾼 서버(`synk-worker-1`, AMD EPYC 7B13 32코어, `/opt/synk-worker/bin/synkbrief-radio-render`, SHA-256 `972ef10e…`)에도 AVX2 릴리즈를 배포·검증(80/80 통과)했고, 1080p 1스레드 `402.11 → 73.52 ms`(**5.47×**), 4스레드 `114.47 → 28.74 ms`(**3.98×**), 4K 1스레드 `1,610.84 → 295.47 ms`(**5.45×**), 8스레드 `224.54 → 55.16 ms`(**4.07×**)를 실측했다.

### 4. Wave 4 — 실영상 `docs/마케팅/LAB_TOPIK관용구_20261013/게시/01-lab-youtube/video.mp4` (1080×1920 · 30fps · 30초 · yuvj420p · AAC)

측정 조건: 같은 PC의 다른 세션 작업으로 CPU가 측정 내내 100%였다. 그래서 전후 경로를 번갈아 3쌍(데우기 1쌍 뒤) 돌린 중앙값을 두 번 재어 함께 적는다. 절대 시간은 부하에 따라 두 배 가까이 흔들리고, 배수와 방향만 믿을 만하다.

| 항목 | 기존 경로 | Rust 경로 | 1차 중앙값 | 2차 중앙값 | 출력 비교 |
|---|---|---|---:|---:|---|
| 바탕잡음 `runTool`(최종본 1 + 바탕 후보 24, 올리기 전 검사 ㉔) | `바탕잡음.py` | `bg-noise` 4스레드 | 5,770 → **2,167 ms (2.66×)** | 6,024 → **2,004 ms (3.01×)** | 25개 JSON 완전 일치 |
| `바탕잡음.py` 직접 실행(최종본 1) | `--python` | 기본 | 562 → 434 ms (1.29×) | 866 → 830 ms (1.04×) | 출력 글 완전 일치(파이썬 · NumPy 시동이 대부분) |
| 정지구간 `analyze()` | `tblend + signalstats` | `freeze-check` | 1,994 → **1,723 ms (1.16×)** | 4,489 → **3,340 ms (1.34×)** | 899장 시각 · 값 완전 일치, `analyze` 결과 동일 |
| 최종본검사 화소(컷 가운데 4장, 1080×1920) | `pick` + OpenCV | `detail-ratio` | 1,691 → **1,086 ms (1.56×)** | 2,137 → **1,949 ms (1.10×)** | 4/4 가는 결 비 같음 |
| 최종본검사 화소(6장마다 122장) | `pick` + OpenCV | `detail-ratio` | 6,257 → **1,617 ms (3.87×)** | 10,106 → **2,772 ms (3.65×)** | 121/121 같음(소수 셋째 자리까지) |
| 최종본검사 소리 칸 `audio_rms`(120칸) | NumPy | `audio-rms` | 146 → 177 ms (0.82×) | 233 → 385 ms (0.61×) | 최대 차이 0.0000019 dB, 자료형 · 길이 같음 |
| 최종본검사 `--항목 화소,끝,조용` 명령 전체 | `SYNK_FINAL_CHECK_ENGINE=python` | 기본 | 3,698 → 3,743 ms (0.99×) | 6,495 → 4,217 ms (1.54×) | JSON 출력 완전 일치 |

- 소리 칸(`audio_rms`)은 NumPy 계산이 1ms 안팎이라 파이썬 안에서 Rust 실행기를 이중으로 띄우는 비용(0.03~0.15초)이 더 크므로, `tools/최종본검사.py`는 직접 FFmpeg+NumPy 경로만 쓰고 `audio-rms` 서브커맨드는 비-Python 호출기용으로 유지했다. 명령 전체는 `probe` · 192px 해석 디코딩이 대부분이라 차이가 부하 흔들림에 묻힌다.
- 넓은 표본 패리티(같은 날, 무작위 표본): LAB 최종본 14편 + `remotion/public` 소리 20개의 `bg-noise`가 `measure()`와 34/34 완전 일치(파이썬 3.3초 → Rust 0.9초), LAB 최종본 10편의 `freeze-check`가 `tblend` 경로와 10/10 완전 일치.
- 형식별 `freeze-check` 실측: yuvj420p · yuv420p · yuv422p · yuv444p · rgb24 · VFR(60 → 20fps)은 시각 · 값 완전 일치. yuv420p10le는 tblend가 10비트 눈금으로 재어 값이 달라 Rust가 거절하고(종료 2) JS가 tblend로 넘어간다. VFR은 `-fps_mode passthrough`가 없으면 rawvideo 쪽에 장이 덧붙어 장 수가 어긋난다.
- 시험: `cargo test --release --locked` 41개, `tests/media-gate-rs.test.mjs` 46개(Wave 4 신규 38, 검수·잘린 MP4·복수 오디오 트랙·지연 MKV·WebM Opus 회귀 포함), 지정 묶음 6개 파일 185개, `tests/최종본검사.test.js` 50개(총 235개) 모두 통과.

### 5. Wave 5 — 실제 LAB `vo/*.wav` 12개 (2026-12-10, 3회 중앙값)

`docs/마케팅/LAB_*/remotion/public/vo/*.wav`에서 LAB 폴더를 고르게 12곳 골라 각 폴더 첫 줄(합 20.3초, `TOPIK4맛보기수업/a1` · `내립시다/a1` · `눈물/m1` · `또와라/h1` · `먹어요/b1` · `방빵팡/b1` · `사진부탁/b1` · `수고하세요/a1` · `약속네마디/g1` · `자음입모양/k1` · `처음쓰는ㄹ/a1` · `키읔/f1`). 다른 세션 작업으로 CPU 부하가 있어 두 번 재어 2차 값을 적는다(1차: 3.35 → 0.83초 · Rust 0.94초 · `--no-pitch` 0.37초).

| 경로 | 중앙값 | 배수 | 출력 비교 |
|---|---:|---:|---|
| `목소리엉킴.py --python`(기존 NumPy) | 2.93 s | 1.00× | 기준 |
| `목소리엉킴.py`(Rust `voice-check` 우선, 파이썬 시동 포함) | 0.90 s | **3.26×** | 출력 글자 12/12 줄 완전 일치 |
| `synk-media-gate voice-check`(최고 음높이 포함) | 0.62 s | **4.72×** | 수치 12/12 일치 — `프레임` · `엉킨비율` · `중앙기본음` · `최고음높이` 비트 동일, `최악3` · `중앙` 최대 차 2.2e-16 |
| `synk-media-gate voice-check --no-pitch` | 0.40 s | **7.25×** | `최고음높이`만 null |
| `올리기전검사.js measureTangle` — 기존(파이썬, 최고 음높이까지 잼) | 4.03 s | 1.00× | 기준 |
| `올리기전검사.js measureTangle` — Rust `--no-pitch` | 0.37 s | **11.0×** | `measured` 12/12 완전 일치(`deepEqual`) |

- 자기상관(`np.correlate`)과 FFT(pocketfft)는 NumPy와 더하는 순서가 달라 마지막 자리가 다를 수 있지만, 이 12개와 합성 시험 소리에서는 판정에 쓰는 값이 모두 같았다. YIN 차이 함수와 RMS는 NumPy pairwise 순서 그대로라 비트 단위로 같다.
- 시험: `cargo test --release --locked` 54개(Wave 5 신규 13 — SIMD 3경로 비트 일치 · 길이 불일치 패닉 · 창 · FFT · rfftfreq 경계 · 유성/무음/잡음 · YIN · PCM NaN/부분 표본 · 인자), `tests/media-gate-rs.test.mjs` 57개(Wave 5 신규 11 — 합성 유성 220Hz · 고음 700Hz · 잡음 엉킴 · 무음 패리티, CLI 글자 일치, 스텁 비정상 JSON · 중복 키 · 미설치 폴백, `measureTangle` 두 경로 `deepEqual`, 파이썬 반올림), `tests/올리기전검사.test.js` 60개, `tests/기록찾기.test.js` 19개(POSIX XDG · 0o755 신규 2) — 136개 모두 통과, 건너뜀 0.
