# synk-radio-render

SYNK 브리핑 라디오 영상을 만드는 Rust 렌더러입니다. 녹음된 WAV 하나와 `render_manifest.json` 한 장을 받아, 화자 파형과 챕터 제목, B-roll, 출처 배지를 그린 1080p 30fps MP4를 FFmpeg 파이프로 바로 뽑습니다. 영상 길이는 WAV 샘플 수 하나로만 정해지므로 소리와 화면이 어긋나지 않습니다.

## WAV 처리

저장소 루트에서 `node tools/synkbrief-radio-render/install.cjs`로 설치합니다. `SYNK_RADIO_RENDER_DIR` 또는 `SYNK_RADIO_RENDER_BIN`으로 위치를 지정합니다. `SYNK_CORTEX_NATIVE`는 자동 선택(`auto`), JS 실행(`off`), Rust 필수(`require`)를 지원합니다.

`음향입체화.mjs`와 `지루함지도.mjs`는 기존 RIFF 파서가 확인한 PCM16 위치와 샘플 수를 표준 입력 JSON으로 넘깁니다. `wav-balance`는 20ms 단위로 화자별 에너지를 모으고, `wav-spatialize`는 48,000프레임씩 스테레오 출력을 씁니다. 미디어 실행기도 설치되어 있으면 같은 청크를 `stream-sha256 -`에 보내 출력 해시를 구합니다. `wav-boredom-map`은 샘플 수에 맞춘 0.1초 단위 전력을 반환하며 구간 판정은 JS와 공유합니다.

두 실행기를 설치한 뒤 `node --test tests/cortex-wave6-media-and-radio.test.mjs`로 비교합니다. FFmpeg, FFprobe, Python, NumPy, OpenCV가 필요합니다.

## 실행

```bash
cargo +1.99.1-x86_64-pc-windows-msvc build --release --locked --manifest-path tools/synkbrief-radio-render/Cargo.toml

tools/synkbrief-radio-render/target/release/synk-radio-render \
  --manifest 편/render_manifest.json \
  --out 편/out.mp4 \
  --encoder auto \
  --pipe-format yuv420p \
  --preview-frames 편/frames
```

- `--manifest` (필수): 렌더 명세. 명세 속 상대 경로는 이 파일이 있는 폴더를 기준으로 풉니다.
- `--out`: 결과 MP4. 없으면 명세의 `outputPath`를 씁니다.
- `--encoder auto|nvenc|x264`: `auto`는 짧은 시험 인코딩으로 NVENC가 되는지 보고, 안 되면 libx264로 내려갑니다.
- `--pipe-format yuv420p|rgb24`: 인코더로 흘리는 프레임 형식. 기본 `yuv420p`는 렌더러가 BT.709 limited 범위로 직접 바꿔 보내 FFmpeg 쪽 변환을 없앱니다. `rgb24`는 비교용입니다.
- `--preview-frames <폴더>`: 명세의 `previewAtSec` 시각마다 PNG를 남깁니다.
- `--skip-ffprobe`: 끝난 뒤 ffprobe 검증을 건너뜁니다(시험용).

끝나면 표준 출력에 프레임 수, fps, 인코더, 드리프트, 최대 RSS 같은 결과를 JSON으로 냅니다. 실패하면 0이 아닌 코드로 끝나고 FFmpeg stderr 꼬리를 함께 보여 줍니다.

## render_manifest.json 요약

키는 camelCase입니다.

| 키 | 뜻 |
|---|---|
| `mode` | `"16x9"`(1920x1080) 또는 `"9x16"`(1080x1920) |
| `audioWavPath` | PCM WAV. 로컬 파일만 받습니다 |
| `outputPath`, `title`, `brandLabel`, `fonts{bold,semibold,regular,mono}` | 출력과 표지 글자, 글꼴(없으면 SUIT) |
| `chapters[]` | `cornerIndex`, `title`, `subtitle`, `sideALabel`, `sideBLabel`, `audioStartSec`, `jingleStartSec`, `keyPoints[]`(스튜디오 OLED 요점, 최대 3줄), `sourceNote`(출처 한 줄) |
| `speakerSegments[]` | `startSec`, `endSec`, `speaker`(`host_left`·`host_right`·`host_shared`) |
| `cueSheet[]` | B-roll 큐. `id`, `startSec`, `durationSec`, `tier`(1·2), `layout`(`single_card`·`split_vs`), `sourceBadge`(필수), `caption`, `assets[]{path, kind(video·image), shortClipPolicy, label}` |
| `hardsubs[]` | `startSec`, `endSec`, `text`, `speaker`. 9:16, 그리고 `studio.hardsubs16x9: true`인 16:9에서만 그립니다 |
| `studio` | 실사 스튜디오 테마(없으면 평면 화면). 16:9 본편과 9:16 쇼츠를 함께 받고, 9:16은 1080×1920 기준 좌표(세로 플레이트 `plate_9x16_*`, `studio_layout_9x16.json`)를 씁니다. `theme: "studio3d"`, `plateLeft`·`plateRight`·`plateShared`, `oledRect[x,y,w,h]`, `ledLeft`+`ledLeftRect`, `ledRight`+`ledRightRect`, `dollyVideo`+`dollyRects`(첫 5초 돌리 → 고정. 돌리 중 OLED는 글자를 다시 그리지 않고 고정 판의 완성된 OLED 화면을 프레임별 소수 사각형에 리니어 라이트 Mitchell 바이큐빅으로 줄여 얹으며, 끝 10프레임에 고정 자리로 앉아 마지막 돌리 프레임과 첫 고정 프레임이 픽셀까지 같습니다), `hardsubs16x9`. 모든 경로는 로컬 파일만 받습니다 |
| `previewAtSec[]` | 미리보기 PNG를 남길 시각 |

## 지키는 것(설계 v4 §5-4)

- 16:9는 소프트섭 전용입니다(`studio.hardsubs16x9: true`일 때만 42px 시네마 자막을 굽습니다). 그 밖에는 명세에 `hardsubs`가 있어도 화면에 굽지 않고 경고만 남깁니다(자막은 따로 만든 .srt로 붙이며, 이 렌더러는 .srt를 만들지 않습니다). 9:16 쇼츠만 한국어 자막을 하드섭으로 굽습니다.
- `studio3d` 시네마 자막은 SUIT SemiBold 42px로 최대 두 줄까지 씁니다. SRT의 줄바꿈이 고르면 그대로 두고, 한쪽이 짧거나 둘째 줄에 낱말 하나만 남으면 두 줄 폭이 가장 비슷한 곳(쉼표·마침표 뒤를 우대)에서 다시 나눕니다. 글자는 어두운 반투명 둥근 카드(약 85% 불투명, 1px 은은한 테두리, 화자 색 바) 위에 놓이며, 카드는 가장 긴 줄 폭에 맞춰 가운데 x 536..1384, 아래 끝 y 1038에 고정돼 좌우 물컵과 마이크 LED를 가리지 않습니다.
- 2순위 B-roll은 한 큐당 10초, 영상 전체 누적 10초까지만 씁니다. 같은 파일은 이름이 달라도(하드 링크 포함) OS 파일 정체성으로 묶어 누적합니다. 넘치는 부분은 잘라 내고 경고로 알립니다(1순위는 큐당 15초).
- 모든 FFmpeg 호출에 `-protocol_whitelist file,pipe`를 붙입니다. `--manifest`, `--out`, `outputPath`, 오디오, B-roll, 글꼴 경로는 원문뿐 아니라 해석한 절대 경로와 정규 경로까지 확인해 원격 URL, UNC 공유, 장치 경로를 받지 않습니다. UNC 공유에 놓인 명세의 상대 경로도 여기서 걸립니다.
- 출력 파일이 명세, WAV, B-roll, 글꼴 가운데 하나와 같은 파일이면 인코더를 띄우기 전에 멈춰 원본을 덮어쓰지 않습니다.
- 정지 이미지는 시작할 때 헤더만 확인하고, 해당 큐가 화면에 나올 때 박스 크기로 줄여 읽은 뒤 큐가 끝나면 버립니다(동시에 최대 4장). 이미지가 많은 45분 회차도 메모리가 이미지 수만큼 불어나지 않습니다.
- 손상된 B-roll 동영상은 대체 화면으로 넘어가지 않고, 디코더 오류 꼬리와 함께 렌더 전체를 실패시킵니다.
- FFmpeg stderr는 따로 끝까지 읽어 마지막 64KB만 링 버퍼에 남기고, 생성 → 변환 → stdin 쓰기 사이를 모두 유한 채널로 이어 메모리가 프레임 수에 따라 불어나지 않습니다. 인코더가 먼저 죽거나, 프레임 생성이 실패하거나, 변환 작업자가 패닉해도 멈춰 서지 않고 오류로 끝납니다. `SYNK_CONVERT_WORKERS`는 1~16으로 제한합니다.
- 렌더 뒤 ffprobe로 영상과 음성 스트림이 모두 있는지, 길이 차이가 ±34ms(한 프레임) 안인지, 프레임 수가 WAV 샘플 수에서 정수로 계산한 값과 같은지 확인합니다.

## 라디오제작 파이프라인과 함께 쓸 때

`tools/라디오제작` `매니페스트`가 기본으로 `studio3d` 명세를 만들고, `렌더`가 이 렌더러로 본편 몸통을 뽑은 뒤 7.2초 회차 인트로와 장작불 소리를 붙여 최종 `episode_16x9.mp4`를 만듭니다. 자세한 흐름과 `--클래식` · `--인트로없음` · `--장작소리없음`은 [라디오제작 README](../라디오제작/README.md#실사-스튜디오--회차-인트로--장작불)에 있습니다.

## 시험

```bash
cargo +1.99.1-x86_64-pc-windows-msvc test --release --locked --manifest-path tools/synkbrief-radio-render/Cargo.toml
node tools/synkbrief-radio-render/test_e2e.cjs      # 60초 16:9 + 15초 9:16 실제 렌더와 ffprobe 검증
node tools/synkbrief-radio-render/bench.cjs         # 60초·900초 속도 비교(FFmpeg 필터그래프 기준선 포함)
```

- 단위 시험은 명세 검증과 클램핑, UNC 해석 우회와 출력 충돌, 하드 링크 누적, WAV 해석, YUV 변환(비례 글꼴 타이머 포함), 글자 그리기, B-roll 정책과 손상 파일, 이미지 캐시 상한, 파이프의 데드락 방지(인코더 실패, 생성 실패, 변환 패닉, 순서 복원, 대량 stderr)를 봅니다. 데드락 시험은 20초 안에 끝나지 않으면 실패합니다.
- `test_e2e.cjs`는 대표 프레임 PNG를 `.tmp/검수/rust-go-migration-plan-20261204/radio_frames/`에 남기고, 9:16 자막 상자에 실제 글자 픽셀이 있는지, `split_vs`의 loop 클립이 되감긴 뒤(43초) 같은 프레임으로 돌아오는지, 손상된 B-roll과 입력을 덮어쓰는 `--out`이 실패하는지도 확인합니다.
- `bench.cjs`의 결과는 `.tmp/검수/rust-go-migration-plan-20261204/radio_bench.json`에 씁니다. `--only-60`, `--skip-baseline`으로 빠르게 다시 볼 수 있지만 이때도 같은 파일을 덮어쓰니, 비교표를 남길 때는 옵션 없이 돌립니다. 캐시된 WAV는 길이를 확인한 뒤 다시 쓰고, 기준선과 Rust 모두 프레임 수가 틀리거나 드리프트가 ±34ms를 넘으면 실패로 끝납니다.

## 실측

2026-12-04, Intel Core Ultra 9 275HX(24코어)에서 이번 수정본으로 `bench.cjs`를 옵션 없이 돌린 결과입니다. 측정 직전 CPU 점유가 이미 100%여서 절대 속도는 회차마다 크게 흔들립니다(같은 날 앞선 측정에서는 Rust 60초 NVENC가 321.9fps, 900초가 483.3fps였습니다).

| 엔진 | 길이 | 인코더 | 렌더 구간(초) | 준비 포함 전체(초) | fps | 45분 환산(초) | 프레임 | 드리프트(ms) | 최대 RSS(MB) |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| Rust 파이프 | 60초 | libx264 | 8.92 | 9.79 | 201.8 | 401.4 | 1800 | 0 | 269.7 |
| Rust 파이프 | 60초 | h264_nvenc | 6.89 | 7.45 | 261.4 | 309.9 | 1800 | 0 | 270.3 |
| Rust 파이프 | 60초 | h264_nvenc(rgb24) | 10.53 | 10.96 | 171.0 | 473.7 | 1800 | 0 | 240.2 |
| FFmpeg 필터그래프 | 60초 | x264 | 10.74 | 10.74 | 167.7 | 483.1 | 1800 | 0 | - |
| FFmpeg 필터그래프 | 60초 | nvenc | 9.84 | 9.84 | 182.9 | 442.8 | 1800 | 0 | - |
| Rust 파이프 | 900초 | h264_nvenc | 95.70 | 96.78 | 282.1 | 287.1 | 27000 | 0 | 270.9 |
| FFmpeg 필터그래프 | 900초 | nvenc | 72.23 | 72.23 | 373.8 | 216.7 | 27000 | 0 | - |

두 엔진의 숫자를 그대로 견주기는 어렵습니다. 기준선의 소요 시간은 FFmpeg 프로세스 전체이고, Rust의 fps와 45분 환산은 WAV 파형과 글꼴 준비를 뺀 렌더 구간으로 계산합니다(준비까지 넣은 시간은 「준비 포함 전체」 칸). 화면 구성도 달라서 Rust 쪽은 동영상 두 개를 나란히 띄우는 큐와 이미지 큐, 출처 배지를 더 그리고, 기준선은 B-roll 하나만 얹습니다. 이 점을 감안해도 모든 회차의 드리프트는 0ms였고 프레임 수도 정확히 맞았으며, 메모리는 15분짜리도 271MB 안에서 멈춰 길이에 따라 늘지 않았습니다. 60초는 CPU가 붐비는 상황에서 Rust가 더 빨랐고, 900초는 기준선보다 약 25% 느렸지만 45분 본편도 5분 안팎이면 끝나는 수준입니다.

## 알려진 한계

- 이 도구는 단일 사용자가 자기 Windows PC에서 실행하는 로컬 렌더러를 전제로 합니다. 시작 시 출력·미리보기 폴더를 실제 로컬 정규 경로로 고정하고 Windows에서는 `FILE_SHARE_DELETE`를 뺀 폴더 핸들로 이동·삭제를 막지만, 같은 사용자 권한의 다른 프로세스가 렌더 도중 빈 미리보기 폴더에 `FSCTL_SET_REPARSE_POINT`로 NTFS 연결점을 덧씌우거나 Unix에서 폴더를 심볼릭 링크로 바꿔 끼우는 OS 수준 동시 경합(TOCTOU)까지는 막지 못합니다.
