# 라디오제작 — SYNK 브리핑 롱폼 AI 토론 라디오 PC 제작기

설계 정본은 [synkbrief AI 토론 라디오 설계 v4](../../docs/마케팅/synkbrief_AI토론라디오_설계.md)입니다. 수집은 회사 서버(`tools/수집서버`), 영상 렌더는 Rust 렌더러(`tools/synkbrief-radio-render`)가 맡고, 이 폴더는 그 사이의 PC 단계(브리프 → Notebook 오디오 → 합본 → 받아쓰기·자막 → 화면 자료 → 큐시트 → 렌더 매니페스트 → 발행 묶음)를 잇습니다. Node 내장 모듈과 로컬 `ffmpeg`·`ffprobe`만 씁니다.

## 한 회차 흐름

회차마다 폴더 하나를 쓰고, 모든 단계가 그 폴더의 파일을 읽고 씁니다. 중간에 끊겨도 같은 명령을 다시 돌리면 끝난 단계는 건너뜁니다.

```bash
node tools/라디오제작/index.mjs 브리프 <수집 내보내기.json|.md …> --회차 <회차폴더> --수집일 2026-12-04 [--예비]
node tools/라디오제작/index.mjs 노트북 <회차폴더> [--재시도초기화]
node tools/라디오제작/index.mjs 합본 <회차폴더> [--예비추가]
node tools/라디오제작/index.mjs 자막 <회차폴더> [--번역파일 en.json] [--영어자동|--영어자동끄기] [--허깅페이스안씀] [--자동번역 [--번역모델 고품질|빠름]]
node tools/라디오제작/index.mjs 발행정보 <회차폴더> [--제목 <글>] [--소개 <글>] [--자동번역 [--번역모델 고품질|빠름]] [--덮어쓰기]
node tools/라디오제작/index.mjs 자료받기 <회차폴더>
node tools/라디오제작/index.mjs 큐시트 <회차폴더>
node tools/라디오제작/index.mjs 매니페스트 <회차폴더> [--클래식]
node tools/라디오제작/index.mjs 렌더 <회차폴더> [--인코더 auto|nvenc|x264] [--미리보기없음] [--쇼츠제외] [--덮어쓰기] [--바이너리 <경로>] [--시간제한분 <분>] [--인트로없음] [--장작소리없음] [--인트로나레이션없음 | --인트로나레이션 <문구>]
node tools/라디오제작/index.mjs 패키지 <회차폴더> [--초안] [--영상 render/episode_16x9.mp4] [--썸네일 thumb.png]

# 위 단계를 차례로 한 번에
node tools/라디오제작/index.mjs 전체실행 <회차폴더> --카드 <수집 내보내기 파일…> [--수집일 YYYY-MM-DD] [--자동번역] [--인코더 auto|nvenc|x264] [--초안] [--예비추가] [--렌더생략] [--덮어쓰기] [--클래식] [--인트로없음] [--장작소리없음] [--인트로나레이션없음 | --인트로나레이션 <문구>]
```

`전체실행`은 브리프, 노트북, 합본, 자막, 발행정보, 자료받기, 큐시트, 매니페스트, 렌더, 패키지 순서로 돌립니다. 한 단계라도 0이 아닌 코드를 내면 바로 멈추고, 보류(코드 2)면 다음에 할 일을 알려 줍니다. 브리프는 `brief.json`이 없거나 보류 중이거나 `--덮어쓰기`를 줬을 때만 다시 쓰고, 발행정보는 없을 때만 만듭니다. 35분에 못 미치면 `--예비추가`와 `--카드`를 주고 다시 돌리세요. 예비 5부가 더해지면 다음 실행이 5부 브리프까지 씁니다. 렌더 직전에는 패키지가 볼 것(영어 자막, 영어 발행 문구, 발행 차단 사유)을 먼저 확인해, 문제가 있으면 긴 렌더를 시작하지 않습니다. 영상 없이 묶음만 만들려면 `--렌더생략 --초안`을 씁니다. 이미 만든 영상이 있을 때만 `--초안` 없이 쓸 수 있습니다.

| 단계 | 쓰는 파일 | 멈추는 조건 |
|---|---|---|
| 브리프 | `brief/corner_0N/`(4종 `.txt` · `focus_prompt.txt` · `corner.json`), `brief.json`, `glossary.json`, `episode_state.json` | 토론 게이트 미달 코너는 `held`(종료 코드 2), 맞춤 지시문 500자(UTF-16) 초과 |
| 노트북 | `raw/corner_0N_raw`, `corners/corner_0N.wav`, `episode_state.json` | 코너당 대기 25분, 소스·지시문 누락이나 보류 코너, 재시도 2회 초과(원인을 고친 뒤 `--재시도초기화`), 같은 회차를 다른 실행이 다루는 중(`episode.lock`) |
| 합본 | `jingle.wav`, `episode_full.wav`, `episode_full.m4a`, `chapters.json` | 35분 미만 `needs_reserve`, 5코너 뒤에도 미달이거나 60분 초과 `held_duration` |
| 자막 | `transcripts/transcript_0N_<캐시키>.json`, `speakers.json`, `sentences.json`, `speaker_segments.json`, `fact_mismatch.json`, `cues_ko.json`, `subtitles-ko.srt`, `subtitles-en.srt`, `subtitles-en.qa.json`(자동 번역일 때), `youtube_chapters.txt`, `highlights.json` | 일레븐랩스 잔여 크레딧 부족(전송 전, 안전망을 껐거나 안전망도 실패했을 때), 챕터 형식 오류 |
| 자료받기 | `assets/raw/`, `assets/norm/`, `assets_manifest.json` | 비HTTPS · 비전역 IP · 막힌 출처는 `blocked`, 형식 불일치는 `skipped_type_mismatch_or_no_media` |
| 큐시트 | `cue_sheet.json` | 미승인 2순위 자산이 있으면 `publishBlockedReason: unverified_tier2_assets` |
| 매니페스트 | `render_manifest.json`(16x9), `shorts/hl_N_render_manifest.json`(9x16), `shorts/hl_N.wav` | 렌더러 계약 위반 |
| 발행정보 | `발행정보.json` | 이미 있으면 그대로 둠(`--자동번역`이면 빠진 영어만 채움, `--덮어쓰기`로 새로), 영어 챕터 시각이 한국어와 다르면 저장하지 않음 |
| 렌더 | `render/episode_16x9.mp4`, `render/episode_16x9.meta.json`, `render/frames/`, `shorts/hl_N.mp4`, `shorts/render_results.json` | 소리와 명세가 같은 합본에서 나오지 않았거나 렌더러가 실패하면 멈춤 |
| 패키지 | `발행/01-synkbrief-youtube/`(`원고.json` · `subtitles-ko.srt` · `subtitles-en.srt` · `video.mp4`) | 소리·브리프·사실 판정·큐시트·영어 자막·렌더 매니페스트가 같은 합본에서 나오지 않았거나 35~60분 판정이 없으면 멈춤, `chapters.json`·`fact_mismatch.json`·`cue_sheet.json`이 없거나 하이라이트가 있는데 `shorts/shorts.json`이 없으면 멈춤, `fact_mismatch`, 미승인 2순위, 영어 자막 점검 필요(`en_subtitle_qa_review_needed`) 중 하나라도 있으면 `--초안`에서만 비공개 초안(공개·예약은 발행기가 막음) |

사람이 채우는 입력 파일은 셋입니다. `발행정보.json`(`{ title, intro, introNarration?, en: { title, intro, chapters } }`), 화면 자료 승인 기록 `자료승인.json`(`{ "<url>": { licenseType, licenseEvidenceUrl, rightsVerified, verifiedDate, approvedBy, sha256 } }`), 우리가 직접 녹화한 화면 목록 `직접녹화.json`(`[{ path, label, keywords }]`)입니다. 영어 자막은 기본으로 자동 번역됩니다(아래 「영어 자막 자동화」). 직접 옮기려면 `자막` 단계가 남긴 `번역할줄.json`을 채워 `--번역파일`로 다시 돌리면 같은 타이밍으로 만들어집니다. 다시 돌려도 이미 채운 번역은 남고 새 줄만 빈칸으로 더해지며, 빈 번역은 받지 않습니다. 브리프를 다시 쓰면 내용이 바뀐 코너만 처음 상태로 돌아갑니다. `--영상`을 생략하면 `render/episode_16x9.mp4`를 쓰고, 그 파일도 없으면 지난 묶음의 영상은 `이전_video.mp4`로 치웁니다.

## 실사 스튜디오 · 회차 인트로 · 장작불

본편의 기본 화면은 실사 3D 스튜디오(`studio3d`)입니다. `매니페스트`가 스튜디오 플레이트를 찾으면(`node tools/라디오제작/스튜디오/경로.mjs`로 확인, 찾는 순서는 `SYNK_RADIO_STUDIO_DIR` → `D:/SYNK_tools/synkbrief-studio` → 저장소 `스튜디오/plates`) `render_manifest.json`에 `studio` 칸과 16:9 시네마 자막(`cues_ko.json`에서), 코너마다 OLED 요점(공식 `keyFacts` 최대 3개)과 출처 한 줄을 싣습니다. 플레이트가 없거나 `--클래식`, `SYNK_RADIO_CLASSIC=1`이면 예전 평면 화면 명세 그대로입니다.

`렌더`는 `studio3d` 명세를 받으면 본편 몸통을 렌더한 뒤 7.2초 회차 인트로(제목은 `발행정보.json`, 부제는 첫 토론 안건)를 굽고, 목소리 아래에 끊김 없는 장작 타는 소리를 깐 마스터를 만들어 6.75초에서 0.45초 디졸브로 잇습니다. 인코더는 몸통이 NVENC로 구워졌거나 `--인코더 nvenc`면 `h264_nvenc`, 아니면 `libx264`이고, 합친 영상은 ffprobe로 영상·음성 길이를 ±50ms 안에서 확인한 뒤에만 `render/episode_16x9.mp4`를 바꿉니다. `--인트로없음`은 인트로를, `--장작소리없음`은 장작불을 뺍니다. `episode_16x9.meta.json`의 `studioTheme`, `introOffsetSec`(6.75 또는 0), `hearthMixed`, `renderOptionsKey`가 렌더 선택을 기억해, 선택이 바뀌면 지난 영상을 건너뛰지 않습니다.

인트로 화면은 첫 2초 안에 이 방송이 무엇인지 보이도록 짰습니다. 두 빛줄기가 다가오는 동안 가운데에 「AI 시대 트렌드 분석」이 0.3초부터 떠오르고, 로고가 선 뒤에는 「AI 시대 트렌드 분석」(48px)과 「복잡한 쟁점을 두 시선으로 선명하게」(32px)가 두 줄로 크게 놓입니다. 회차 슬레이트도 라벨 26px, 제목 72px, 부제 36px로 키웠습니다. 세 문구는 `render_intro.mjs`의 `--kicker`, `--tag-main`, `--tag-sub`로 바꿀 수 있습니다.

인트로 소리에는 차분한 심야 라디오 남성 앵커 목소리(일레븐랩스 `eleven_v4`, 보이스 Jason `YBRudLRm83BV5Mazcr42`)로 회차 맞춤 한 문장이 0.35~0.40초부터 얹힙니다. 기본 문장은 「AI 시대 트렌드 분석, 싱크 브리핑. <회차 핵심 주제>, 지금 짚어봅니다.」이고, 핵심 주제는 제목에서 18자 안팎의 자연스러운 명사구로 뽑습니다(화면은 `SYNK 브리핑`, 말할 때만 「싱크」). 문장을 직접 정하려면 `발행정보.json`에 `introNarration`을 적거나 `--인트로나레이션 <문구>`를 주고, 빼려면 `--인트로나레이션없음`을 줍니다. 음성은 6.10초 안으로만 살짝 빠르게 맞추고(느리게 늘이지 않음) 아이덴트를 나레이션 동안만 부드럽게 눌러 정확히 7.200초(345,600샘플)로 합칩니다. 키는 `ELEVENLABS_API_KEY` 또는 `~/SYNK_보안/elevenlabs.txt`에서 읽고, 키가 없거나 생성이 실패하면 예전처럼 아이덴트만 씁니다. 그때 meta의 `introNarration.enabled`가 `false`로 남아 다음 렌더가 다시 얹어 봅니다. 받은 음성은 저장소 밖 스튜디오 폴더의 `intro-vo-cache/`에 요청 지문으로 캐시돼 같은 문장은 다시 돈을 쓰지 않습니다. 나레이션만 따로 들어 보려면 `node tools/라디오제작/스튜디오/intro_narration.mjs --title <제목> --out <vo.wav>`를 씁니다.

`패키지`는 meta의 `introOffsetSec`가 0보다 크면 발행 묶음에 넣는 한·영 자막과 설명 속 챕터, `durationSec`만 그만큼 밉니다. 회차 폴더의 원본 자막은 그대로 둡니다. 유튜브는 10초보다 짧은 챕터를 받지 않으므로, 밀린 첫 챕터가 10초 전에 시작하면 인트로 줄을 따로 두지 않고 `00:00 SYNK 브리핑 인트로 / 1부 …`처럼 첫 챕터에 합칩니다.

## 무인 자동 제작과 예약

`자동실행.mjs`는 수집 서버가 내려 준 라디오 소재 카드로 회차 하나를 사람 손 없이 끝까지 만들어 @synkbrief 유튜브에 비공개로 올리고, 결과를 무음 텔레그램으로 알립니다.

```
node tools/라디오제작/자동실행.mjs --미리보기          # 읽을 카드, 회차 폴더, 이미 올렸는지만 보여 줍니다(아무것도 바꾸지 않음)
node tools/라디오제작/자동실행.mjs                     # 오늘(한국 시각) 회차를 만들고 비공개로 올립니다
node tools/라디오제작/자동실행.mjs --날짜 2026-12-07 --업로드생략 --알림생략   # 묶음까지만, 알림 없이
node tools/라디오제작/자동실행.mjs --다시              # 이미 올린 회차도 브리프부터 다시
```

카드는 `<공용 작업본>/.tmp/라디오소재/<YYYY-MM-DD>/`에서 오늘 이전의 카드 있는 최신 날짜 폴더부터 세 폴더까지 읽고(폴더마다 `.json`이 있으면 `.json`만, 없으면 `.md`), 14일보다 묵은 폴더는 쓰지 않습니다. 운영 사본에서 돌아도 `SYNK_COMMON_REPO` 또는 `~/Documents/SYNK-appsscript`의 공용 작업본을 읽습니다. 회차 폴더는 `D:/SYNK_tools/synkbrief-radio-episodes/<날짜>`(D: 도구 폴더가 없으면 `<공용 작업본>/.tmp/라디오회차/<날짜>`)이고, `SYNK_RADIO_ROOT` · `SYNK_RADIO_EPISODES_DIR` · `SYNK_RADIO_AUTO_STATE_DIR` 또는 `--소재폴더` · `--회차뿌리` · `--회차`로 바꿀 수 있습니다.

흐름은 브리프 → 노트북 → 합본 → 자막과 발행정보(`--자동번역`) → 자료받기 → 큐시트 → 매니페스트 → 렌더 → 썸네일 → 패키지 → 비공개 업로드입니다. 처음 브리프에 쓴 카드 목록은 회차의 `auto_cards.json`에 고정하고, 통과한 `brief.json`이 이미 있으면 브리프를 다시 쓰지 않습니다(다시 쓰면 합본 지문이 어긋납니다). 합본이 35분 미만(`needs_reserve`)이면 한 번만 `브리프 --예비` → `합본 --예비추가` → `노트북` → `합본`으로 예비 5부를 보강하고, 그래도 안 되면 `held_duration`으로 멈춥니다. 패키지가 자동 공개 차단 사유로 막히면 `--초안`을 붙여 비공개 초안 묶음으로 다시 만듭니다. 업로드는 `tools/sns-발행.js`의 `--준비` · `--승인` · `--발행`만 부르고 `--공개`는 부르지 않으므로 영상은 언제나 비공개로 남습니다(초기 5편 자동 더빙 수동 검토). 이미 올린 회차(`발행/publish-plan.결과.json`에 영상 ID가 있음, partial 포함)는 `--다시` 없이는 건너뜁니다.

결과는 회차의 `auto_result.json`과 `%LOCALAPPDATA%\synk\ops\logs\radio-auto-last.json`에 남고, 한 번에 하나만 돌도록 같은 폴더의 `radio-auto.lock`을 씁니다. 종료 코드는 완료 · 카드 없음 · 이미 올림 · 다른 실행 중이 0, 브리프나 분량 보류가 2, 오류가 1입니다. 텔레그램 보고(`tools/lib/텔레그램보내기.js --무음`)가 실패해도 종료 코드는 바뀌지 않으며, 로그와 보고에는 토큰 꼴 글자를 가려서 싣습니다.

썸네일은 `스튜디오/render_thumb.mjs`가 정본 로고, SUIT, 3D 스튜디오 `plate_shared.jpg`(없으면 어두운 호두나무 톤)로 1280×720 JPEG(품질 94, 2MB 이하)를 굽습니다. 헤드라인은 발행 제목에서 「| SYNK 브리핑 …」 꼬리를 떼고 72px에서 52px까지 줄여 두 줄 안에 넣고, 하단 오른쪽은 유튜브 재생 시간 자리로 비워 둡니다. 썸네일이 실패하면 썸네일 없이 묶습니다.

```
node tools/라디오제작/스튜디오/render_thumb.mjs --title <제목> [--subtitle <부제>] [--date YYYY-MM-DD] --out <thumb.jpg> [--studio-dir <dir>]
```

예약은 `자동예약.ps1`이 운영 사본의 `자동실행.mjs`를 `tools/숨김실행.py --한도 9600`으로 창 없이 월 · 수 · 금 17:30에 돌리게 등록합니다(라디오 소재 16:55 수신 직후, 최대 3시간, 놓친 회차는 PC가 켜지면 한 번). 마지막 출력은 `<공용 git 폴더>/synk-숨김실행/라디오제작-자동실행.log`에 남습니다.

```
pwsh -NoProfile -File tools/라디오제작/자동예약.ps1           # 미리 보기
pwsh -NoProfile -File tools/라디오제작/자동예약.ps1 -Apply    # 등록(운영 사본에 자동실행.mjs가 올라간 뒤)
pwsh -NoProfile -File tools/라디오제작/자동예약.ps1 -Remove   # 이 스크립트가 등록한 작업만 지움
```

## 코랩 무료 T4로 받아쓰기

합본까지 마친 회차는 일레븐랩스 Scribe를 돌리기 전에 구글 코랩의 무료 T4로 받아쓰기, 자막, 사실 불일치, 파형을 미리 뽑아 `colab_post/`에서 검토하고 보관할 수 있습니다. 다만 지금의 `자막` 단계는 Scribe가 받아 둔 캐시만 자동으로 찾아 쓰므로, 코랩 결과를 들여도 Scribe 크레딧 차감을 자동으로 대신하지는 않습니다. 회차 폴더를 그대로 주면 코너 소리, 챕터, 브리프의 토론 사실 글(출처 주소가 있는 항목만)과 카드 사실 항목(값이 있으면 출처 주소와 상관없이), 발음 사전을 알아서 찾아 넘깁니다.

```bash
python -X utf8 tools/코랩.py 라디오준비 <회차폴더> --공개안전확인
# 코랩에서 01_synkbrief_radio_post.ipynb를 「모두 실행」한 뒤
python -X utf8 tools/코랩.py 라디오적용 <회차폴더> <작업번호> --실행
```

`라디오적용`은 코너별 받아쓰기를 `transcripts/transcript_0N_<캐시키>.json`에 Scribe v2와 같은 꼴로 씁니다. 캐시키 공식은 `lib/자막.mjs`와 같지만 모델 이름이 `colab_whisper_diarize`라서 Scribe 파일과 겹치지 않습니다. 코랩이 만든 자막, 사실 불일치, 쇼츠 후보, 파형은 `colab_post/`에 따로 두어 이 제작기가 만든 `subtitles-ko.srt`와 `fact_mismatch.json`을 덮지 않습니다. 지금의 `자막` 단계는 Scribe 설정의 캐시만 읽으므로, 코랩 받아쓰기는 옆에 함께 놓이고 자동으로 쓰이지는 않습니다. 회차 경로에 개인 자료 낱말이 있으면 코랩으로 보내지 않습니다. 자세한 쓰임은 [코랩 자동화 가이드](../../docs/코랩_자동화_가이드.md)의 5절에 있습니다.

## 지키는 계약

- **카드 입력:** 수집 서버 카드스키마(`tools/수집서버/카드스키마.json`, 읽기만)로 검사합니다. 구버전 v1 카드는 검사 직전에 `mediaRefs: []`로 v2 정규화합니다. 보고서 md(`보고서md`)와 라디오 JSON(`synk-collect-radio/v1`)을 모두 읽습니다.
- **토론 게이트:** 형식이 `토론`인 모든 코너(2·3부, 예비 5부)는 `fit === 'strong'`, 공식 `url`과 `date`가 있는 `keyFacts` 1건 이상, URL이 있는 `sideA`·`sideB` 각 1건 이상이 필요합니다. 3부 정책 토론은 발표일이 확인된 공식 정책 팩트도 1건 이상 있어야 합니다.
- **policy 발표일 경계:** URL 없는 항목은 빼고, 발표일이 확인된 `keyFacts`와 같은 원문 주소로 짝지어진 것만 공식 정책 팩트로 싣습니다. 나머지는 수집 기준일을 적은 참고 배경으로 나눕니다.
- **개인정보:** 커뮤니티·청취자 의견은 아이디·실명·메일 꼴을 지우고 `[커뮤니티 의견]`·`[청취자 의견]`으로만 씁니다.
- **합본:** 받아쓰기와 합본 모두 같은 전처리 WAV(48kHz 스테레오 16-bit, `loudnorm=I=-16:TP=-1.5:LRA=11`)를 씁니다. 징글은 외부 파일 없이 정확히 86,400샘플로 합성하고, 코너 N개 사이에 N-1개를 PCM 그대로 이어 붙인 뒤 AAC는 마지막 한 번만 굽습니다. `chapters.json`에는 코너마다 `jingleStartSample`(1부는 `null`)과 `audioStartSample`을 따로 적고, 자막·큐시트는 `audioStartSec`만 더합니다.
- **받아쓰기:** 일레븐랩스 Scribe v2(`scribe_v2`, `kor`, 화자 2명, 낱말 단위)를 기본으로 씁니다. 키는 `~/SYNK_보안/elevenlabs.txt` 또는 `ELEVENLABS_KEY_FILE`에서만 읽고 OpenAI 키 경로는 쓰지 않습니다. 보내기 전에 구독 잔여를 조회해 `미캐시 분 × creditsPerMin × 1.2`가 넘치면 멈추고, 캐시 키에 모델·설정을 넣어 설정이 바뀌면 다시 받습니다. 코너를 보내기 직전에 그 분량을 장부에서 먼저 차감합니다. 장부는 모든 회차가 같이 쓰는 `~/SYNK_보안/radio_scribe_budget.json`(`SYNK_RADIO_BUDGET_FILE`로 바꿈)이고 첫 코너 실측도 `recordCalibration`으로 여기에 남깁니다.
- **크레딧 안전망:** 일레븐랩스 크레딧이나 월간 분량이 모자라거나, 키가 없거나, 402·429(또는 401 `quota_exceeded`)로 거절될 때만 우리 비공개 Space `q121235/synk-audio-diarize`(`tools/허깅페이스.py 화자분리`)로 남은 코너를 받습니다. 이미 받은 Scribe 코너는 그대로 두고 안전망 결과는 다른 캐시 키로 저장합니다. 화자를 나누지 못한 로컬 결과는 캐시하지 않아 다음 실행에서 Space에 다시 요청합니다. 어느 길로 받았는지는 `speakers.json`의 `transcriptionSource`(`scribe_v2`·`hf_fallback`·`mixed`)와 `fallbackReason`에 남습니다. 예산 값이 깨졌거나 입력이 잘못됐을 때는 넘기지 않고 멈춥니다. 일레븐랩스 크레딧이 회복되면 다음 실행에서 Scribe v2가 다시 우선 사용되며, `번역할줄.json`의 기존 번역 키는 보존됩니다.
- **영어 자막 자동화:** `--번역파일`이 없으면 `번역할줄.json`의 빈 줄만 월 무료 추론 몫(`tools/lib/허깅페이스추론.js`, `빠름` = `gemma-4-26b-a4b-it`)으로 옮겨 `subtitles-en.srt`까지 만듭니다. 한글 잔존, 빈 줄, 숫자 누락, 반복, 140자 초과를 검사해 `subtitles-en.qa.json`에 적고, `review_needed`면 경고를 냅니다. 연도나 퍼센트 값이 한 건이라도 빠지거나 바뀌면 `review_needed`입니다. 이때는 확인해서 유호님께 보고합니다. `패키지`는 `en_subtitle_qa_review_needed`로 자동 공개를 막고 `--초안`만 허용하며, `--번역파일`로 수동 교체하면 풀립니다. 한국어 자막이 바뀌면 자막 단계를 다시 해야 합니다. 번역이 중간에 실패해도 한국어 자막은 그대로이고, 다시 돌리면 남은 줄부터 잇습니다. 마음에 들지 않는 줄은 빈칸으로 바꾸면 다시 옮깁니다.
- **`--자동번역`:** 기본 자동 번역과 달리 한 줄이라도 못 옮기면 실패로 끝납니다. 15줄씩 번호를 붙여 묻습니다. 줄 수, 빈 줄, 남은 한글, 연도와 날짜, 퍼센트, 수량, 금액과 통화를 검사해 틀리면 한 번 다시 묻고, 또 틀리면 묶음을 반으로 나눠 묻습니다. 한 줄만 물어도 틀리면 그때 멈춥니다. 이미 채워진 줄도 한글이 남아 있으면 다시 옮깁니다. `--영어자동`과는 함께 쓸 수 없습니다. 옮긴 묶음은 `번역할줄.json`에 남아 다음 실행이 이어 씁니다. 모델 기본값은 실측 안정성·비용($0.0001/25줄)을 확인한 `빠름`(`google/gemma-4-26B-A4B-it`)이며, `--번역모델 고품질`을 지정했다가 빈 답이 나면 남은 묶음을 `빠름`으로 잇습니다. 월 한도를 넘거나 멈춤이 걸리면 바로 끝나고 유료 길로 넘어가지 않습니다.
- **렌더:** 실행 파일은 `--바이너리`, `SYNK_RADIO_RENDER_BIN`, `tools/synkbrief-radio-render/target/release/` 순서로 찾습니다. 렌더하는 동안 `assemble.lock`을 쥐고, 끝나면 소리·명세·영상의 지문을 `episode_16x9.meta.json`에 적습니다. 지문이 모두 같은 본편은 다시 렌더하지 않고, `--덮어쓰기`를 주면 새로 만듭니다. 영상은 임시 파일로 만들어 성공했을 때만 바꿔 넣습니다. `패키지`는 이 파일이 없거나 지문이 하나라도 다르면 멈춥니다. 매니페스트가 지금 `cue_sheet.json`으로 만든 것이 아니어도 멈춥니다. 한 편의 제한 시간은 60분이고 `--시간제한분`으로 바꿉니다.
- **끄고 켜기:** `--영어자동끄기`는 번역만, `--허깅페이스안씀`은 안전망과 번역을 모두 끕니다. `SYNK_HF_DISABLE=1`도 둘 다 끄며, 이때 `--영어자동`이나 `--자동번역`을 주면 오류를 냅니다. `--영어자동`은 `--번역파일`과도 함께 쓸 수 없습니다.
- **개인 자료와 수동 번역 보호:** 회차 폴더나 코너 WAV 경로(링크와 정션을 푼 실제 경로 포함)에 개인 자료 낱말(`학생`, `고객`, `녹음` 등)이 있으면 영어 자동 번역을 보내지 않고 `번역할줄.json`만 남깁니다. 발행 문구도 보내지 않습니다. 같은 한국어 자막에 `--번역파일`로 만든 영어 자막이 있으면 자동 번역이 덮지 않습니다. 자동으로 다시 만들려면 `subtitles-en.srt`를 먼저 치웁니다. 어느 쪽인지는 `subtitles-en.meta.json`의 `translationSource`(`manual`, `hf_auto`)에 남고, 자막 파일은 `subtitles.lock` 안에서 씁니다.
- **화자 좌우:** 코너마다 F0 중앙값(65~380Hz 자기상관)을 재서 저음을 `host_left`, 고음을 `host_right`로 맞춥니다. 차이가 15Hz 미만이거나 한 사람만 들리면 `host_shared`로 둡니다.
- **발음 교정과 사실 검사 분리:** `glossary.json`의 `pronunciationMap`만 자동 치환하고(합쳐질 때 첫 낱말 시작과 마지막 낱말 끝을 그대로 보존), 숫자·금액·날짜·퍼센트·법안명·공공기관명은 고치지 않고 `fact_mismatch.json`에 경고로만 남깁니다. 한 건이라도 있으면 발행 묶음을 막습니다.
- **화면 자료:** 수집 서버 `mediaRefs`는 언제나 `licenseType: unknown`, `tier: 2`, `rightsVerified: false`로 시작합니다. 1순위는 직접 녹화이거나 근거 URL과 함께 `kogl_1`·`open_license`로 사람이 승인한 자산뿐이고, HTML에서 뽑은 자산은 승인이 있어도 2순위이고, 승인 기록의 `sha256`이 받은 파일과 같을 때만 승인이 남습니다. 다시 받았을 때 파일 지문이 바뀌면 승인을 초기화하고, 승인 기록(`verifiedDate` 등)을 새로 고쳐야 다시 켜집니다.
- **SSRF 방어:** `https://`만, 443 포트만, 자격 증명이 든 URL은 거부합니다. 매 홉(최대 5번 리다이렉트)마다 DNS를 직접 풀어 모든 IP가 IANA 전역 유니캐스트인지 보고, 검증한 IP로 직접 연결하면서 SNI와 Host 헤더만 원래 이름으로 보냅니다. 8진·10진·줄인 IP 표기와 유튜브·틱톡·인스타 주소는 받기 전에 막습니다. 응답은 50MB(HTML 2MB), 유휴 시간과 전체 시간 모두 30초 상한입니다.
- **형식 판정:** `text/html`이 아니면 매직바이트(MP4·GIF·PNG·JPEG·WebP)로 판정해 선언 `type`과 맞아야 하고, HTML이면 선언 `type`에 맞는 후보만 같은 방어로 받아 검사합니다. 영상은 `ffprobe`로 실제 영상 트랙이 있는지까지 봅니다.
- **FFmpeg 입력 격리:** 모든 입력 앞에 `-protocol_whitelist file,pipe`를 붙이고(`runFfmpeg`·`runFfprobe`가 실행 직전에 `assertWhitelisted`로 검사, `-i` 없이 부르는 `ffprobe`의 파일 경로도 포함), 원격 주소는 FFmpeg에 넘기지 않습니다.
- **큐시트:** 모든 외부 자산에 출처 배지를 붙이고, 출처가 없거나 개인 실명인 자산은 쓰지 않습니다. 2순위는 해설 문장이 있는 자리에만 그 해설 길이만큼 놓습니다. 1순위 단일 큐는 15초, 2순위는 단일 10초이고 같은 자산의 누적 노출도 본편·쇼츠 각각 10초로 자릅니다. `split_vs`에 2순위가 끼면 10초 상한과 `shortClipPolicy`(GIF는 `loop`, 나머지는 `hold_last_frame`)를 붙입니다.
- **렌더 매니페스트:** `tools/synkbrief-radio-render/src/manifest.rs`의 칸 이름 그대로(`mode`, `audioWavPath`, `outputPath`, `chapters`, `speakerSegments`, `cueSheet`, `hardsubs`) 씁니다. 16x9 본편은 `hardsubs: []`(실사 스튜디오가 `studio.hardsubs16x9: true`를 밝혔을 때만 16:9 시네마 자막), 9x16 쇼츠는 35~55초 하이라이트 구간의 오디오를 PCM 그대로 잘라 한국어 하드섭과 0초 기준 큐를 싣습니다.
- **발행 묶음:** `원고.json`은 `brand: synkbrief`, `platform: YouTube`, `language`·`audioLanguage: ko`, `localizations.en`, `autoDubPolicy`(영어, 첫 5편 수동 검토)를 담고, `tools/sns-발행.js --준비`가 그대로 읽습니다. 다국어 항목은 발행기에서 비공개 선업로드와 처리 완료 확인 뒤에만 공개로 바뀝니다.

## 처음 실제로 돌릴 때 확인할 것

- `노트북` 단계는 실물에서 확인한 `notebook.google.com` 화면에 맞췄습니다. ego의 `page`에는 `locator`, `getByRole`, `getByText`가 없어서, `page.evaluate`로 요소 위치를 찾고 CDP 마우스 신호로 누릅니다. 창이 숨어 있어도 진짜 클릭으로 처리됩니다.
- 제출은 「노트북 만들기」, 「파일 업로드」, 소스 이름이 모두 보일 때까지 대기, AI 오디오 오버뷰 맞춤설정(형식, 한국어, 길이, 지시문), 「지금 생성」 순서입니다. 「나중에 생성」은 누르지 않고, 고른 값이 확인되지 않으면 생성 전에 멈춥니다.
- 완료는 스튜디오 칸에 「재생」과 「더보기」가 함께 보일 때입니다. 실패 문구도 스튜디오 칸에서만 찾습니다.
- 받기는 코너마다 새로 만든 `raw/받기_…` 폴더로만 합니다. 새 오디오가 정확히 하나일 때만 옮기고, 오디오가 아니면 `_섞임_` 이름으로 남겨 둡니다.
- 전체 흐름(제출부터 받기까지)은 모의 화면에서만 확인했습니다. 첫 실제 회차에서는 맞춤설정 창의 언어와 길이 칸을 눈으로 확인해 주세요.
- 공유 받기 잠금 경로는 `SYNK_EGO_DOWNLOAD_LOCK`으로 바꿀 수 있고, 기본값은 공유 폴더가 있으면 `tools/플로우영상/lib.mjs`와 같은 파일, 없으면 시스템 임시 폴더입니다. 작업 공간이 이미 있을 때는 ego가 알려 주는 프로필을 확인하고, 프로필을 알 수 없으면 계정이 맞을 때만 씁니다. 실제 실행에서는 Profile 7의 계정을 SNS 계정 장부(`docs/마케팅/sns-계정.json`)의 `synkbrief-youtube` 로그인 별칭으로 확인하고, `SYNK_RADIO_NOTEBOOK_EMAIL`로 바꿀 수 있습니다.
- 제출이 중간에 실패하면 만든 Notebook 주소를 `episode_state.json`에 남깁니다. 「지금 생성」까지 눌렀으면 다음 시도는 그 Notebook을 먼저 확인하고(`notebookUrl`), 누르기 전이면 주소만 적어 두고 새로 만듭니다(`draftNotebookUrl`). 모든 ego 작업은 끝나면 탭을 닫고, 받기는 브라우저의 받기 폴더 설정도 되돌립니다.
- 일레븐랩스 Scribe v2 크레딧이 `character_count`에 실제로 반영되는지는 첫 파일럿 코너에서 `recordCalibration`으로 재야 합니다.

## 시험

```bash
node --test tests/라디오제작.test.js
node --test tests/sns-발행-다국어.test.js tests/sns-발행.test.js tests/sns-발행-동영상언어.test.js tests/유튜브이어올리기.test.js
```

`라디오제작` 시험은 실제 `ffmpeg`로 합성 WAV를 정규화·합본해 샘플 오프셋을 바이트 단위로 대조하고, 110Hz·220Hz 사인파로 화자 정렬을 확인합니다. 네트워크(일레븐랩스, 자료 받기, ego)는 모두 가짜로 주입합니다.
