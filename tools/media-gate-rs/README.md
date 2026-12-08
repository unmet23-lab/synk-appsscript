# `synk-media-gate` (`tools/media-gate-rs`)

SYNK 영상·오디오 0토큰 검사 두 경로(`tools/모션색연속성.js`, `tools/미디어지문.js`)의 핵심 연산을 단일 **Rust + x86_64 SIMD(AVX2/SSE2)** 바이너리로 통합한 실행기다.  
함께 진행한 라디오 렌더러(`tools/synkbrief-radio-render/src/yuv.rs`) BT.709 RGB24 → YUV420p AVX2/SSE2 SIMD 가속 실측 결과도 아래에 함께 기록한다.

## 3줄 한계 잣대

1. **막을 위협:** GA8 불변 스냅샷 + 전후 SHA-256 대조 누락 방지, FFmpeg 타임아웃·stderr 드레인 데드락 방지, SIMD와 스칼라 구현 간 결과 불일치 방지, 기존 `모션색연속성.test.mjs` · `미디어지문.test.js` · `synkbrief-radio-render` 테스트 회귀 방지.
2. **제외 이론 경계:** 수동 `.asm`/`.s` 어셈블리 파일은 두지 않고 Rust `std::arch` 런타임 `is_x86_feature_detected!` + 포터블 스칼라 폴백만 사용한다. 외부 ML 모델(`earshot`, `노래검수.py` 보컬 분리)은 기존 호출 경로를 그대로 유지한다.
3. **실패 동작:** `synk-media-gate.exe`가 설치되어 있지 않거나 실행에 실패하거나 `SYNK_MOTION_ENGINE=python` / `SYNK_MOTION_FORCE_NUMPY=1` / `SYNK_MEDIA_FP_ENGINE=node`가 지정되면 기존 Python(`tools/lib/모션색연속성관문.py`) 및 Node(`tools/미디어지문.js` 4단계) 경로로 100% 자동 폴백한다.

## 구성

- `src/simd.rs`: x86_64 AVX2 / SSE2 런타임 분기 + 포터블 스칼라 폴백 커널 4종
  - `sad_u8`: AVX2 `_mm256_sad_epu8`(32B/회) + SSE2 `_mm_sad_epu8`(16B/회) + 스칼라 꼬리
  - `sad_block_8x8`: 8×8 광학 흐름 블록 매칭용 하드웨어 `PSADBW` 커널
  - `rgb24_frame_stats`: RGB24 1패스로 0.299R+0.587G+0.114B 회색, BT.709 휘도, R-B 색온도, `(max-min)` 채도, `select_nth_unstable_by` O(N) 하위 5% 블랙 레벨 산출
  - `pcm_s16le_energy_peak`: 16kHz `s16le` PCM 제곱합(RMS용, `i16::MIN` 오버플로 방지 64비트 누적) 및 절댓값 최대(peak)
- `src/motion_color.rs`: `motion-color` 서브커맨드 (`synk-motion-color-gate/v1`, GA8 불변 스냅샷 + 전후 SHA-256 재대조 + `색경계_비교.jpg` · `결과.json` 원자 교체, 종료 코드 `0` 통과 / `1` 의심 / `2` 계측 실패)
- `src/media_fp.rs`: `media-fp` 서브커맨드 (SHA-256 · `ffprobe` · 10fps `54×96` gray rawvideo · 16kHz mono `s16le` · `ebur128` LUFS 5종 병렬 스레드 동시 수행)
- `install.cjs`: 릴리스 빌드 및 `%LOCALAPPDATA%\SYNK\media-gate-rs\synk-media-gate.exe` 원자 설치

## 빌드 · 설치 · 테스트

```powershell
$env:PATH = "C:\Users\q1212\Documents\SYNK-appsscript\.tmp\text-compare-rust-toolchain\cargo\bin;$env:PATH"
cargo test --release --manifest-path tools/media-gate-rs/Cargo.toml
node tools/media-gate-rs/install.cjs
node --test tests/모션색연속성.test.mjs tests/미디어지문.test.js tests/media-gate-rs.test.mjs
```

### 사용 예시

```powershell
# SIMD 활성 정보 확인
& "$env:LOCALAPPDATA\SYNK\media-gate-rs\synk-media-gate.exe" --simd-info

# 모션·색 연속성 검사 (tools/모션색연속성.js가 자동 우선 호출)
& "$env:LOCALAPPDATA\SYNK\media-gate-rs\synk-media-gate.exe" motion-color sample.mp4 --json

# 미디어 지문 시각·음향·probe·해시 병렬 추출 (tools/미디어지문.js가 자동 우선 호출)
& "$env:LOCALAPPDATA\SYNK\media-gate-rs\synk-media-gate.exe" media-fp sample.mp4 [--no-lufs]
```

### 폴백 환경변수

- `SYNK_MOTION_ENGINE=python`: `tools/모션색연속성.js`에서 기존 Python 관문을 강제 사용한다.
- `SYNK_MOTION_FORCE_NUMPY=1`: 기존 Python NumPy 블록 매칭 경로를 강제 사용한다.
- `SYNK_MEDIA_FP_ENGINE=node`: `tools/미디어지문.js`에서 기존 Node 4단계 순차 경로를 강제 사용한다.
- `SYNK_MEDIA_GATE_BIN`: 설치 경로 대신 다른 바이너리 경로를 지정할 때 사용한다.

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

> 참고: 1080p에서는 프레임당 계산 시간이 AVX2 기준 1.6ms로 줄어 Windows `std::thread::scope` 스레드 생성 비용이 계산보다 커지므로 1스레드(1.61ms/f)가 가장 빠르며, 4K(화소 4배)에서는 8스레드 + AVX2 조합이 3.75ms/f(266 fps)로 최고 처리량을 낸다.
