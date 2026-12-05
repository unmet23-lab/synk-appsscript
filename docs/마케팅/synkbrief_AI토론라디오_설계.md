# SYNK 브리핑(synkbrief) — AI 토론·정책 롱폼 라디오 설계 (v4 · 3차 교차 검수 반영)

> 확정일: 2026-12-04 (유호님 확정 · GPT 6.2 SOL max + Claude Fable 5.2 설계 교차 검수 1~3차 전량 반영)
> 적용 채널: YouTube 「SYNK 브리핑」(`synkbrief-youtube`) 메인 롱폼(35~60분) + 파생 쇼츠·릴스(`synkbrief-instagram` · `synkbrief-tiktok` · 유튜브 쇼츠 · 네이버 클립 `@synkbrief`(`blog.naver.com/synkshift` 직결))

## 1. 채널 정체성과 핵심 공식

- **왜 `synkbrief`인가:** `yuhobuilds`는 유호님 1인칭 실화와 몽글이 진행이 핵심인 반면, `synkbrief`는 AI 정보·비교·브리핑 채널이다. 고정 2인 호스트가 주고받는 AI 토론·정책 롱폼 라디오는 `synkbrief`의 메인 포맷으로 배치한다.
- **핵심 공식:** **`글로벌 AI 기술·오픈소스 충격(도화선)` × `한국 국가 정책·산업 변화 대응 & AI에 대한 고찰(본론 토론)`**
- **국제 비교 고정 축:** 한국 정책만 단독으로 다루지 않고 **미국(규제 철폐·자본전) · 중국(오픈웨이트·제조 총력전) · EU(AI Act 안전·규제 표준) · 일본(저작권 개방)** 과 나란히 놓고 한국이 취할 전략을 토론한다.
- **정치 진영 싸움 배제:** 특정 정당·정치인 비난을 걸러내고, 정책 수단(규제 vs 진흥, 전력·GPU 인프라, 예산 배분, 인재·고용 전환)의 실효성과 산업 충격에 집중한다.

## 2. 35~60분 롱폼 방송 구성 (가변 N코너 리듬 설계)

Gemini Notebook 한국어 오디오는 `짧게` / `기본값`만 지원하며 1회 생성당 약 10~15분(최대 20분 안쪽)이 생성 범위다. 따라서 한 회차를 **기본 4개 코너(35분 미만 시 예비 1코너 추가, 최대 5코너)** 로 나눠 생성한 뒤, 코너 사이에 고정 길이 전환 징글(`1.800초`, 정확히 86,400샘플@48kHz) **`corners.length - 1`개**를 끼워 **최종 목표·통과 범위 35~60분**의 풀 에피소드로 완성한다.

| 부 | 코너명 | Notebook 형식 | 길이 옵션 | 예상 분량 | 역할 |
|---|---|---|---:|---:|---|
| 1부 | 금주의 AI·오픈소스 브리핑 | `심층 분석` | `짧게` | 6~8분 | 글로벌 AI 뉴스 + GitHub·허깅페이스 실전 오픈소스 2~3개 핵심 정리(도화선) |
| 2부 | 산업 충격 빅매치 토론 | `토론` | `기본값` | 12~15분 | 새 기술·오픈소스가 한국 산업·일자리·비즈니스에 미치는 파장 찬반 격돌 |
| 3부 | 한국 AI 정책 & 글로벌 비교 토론 | `토론` | `기본값` | 12~15분 | 최신 정부 정책 리포트·법안을 미·중·EU·일과 비교하며 한국 대응 전략 격돌 |
| 4부 | AI 시대 고찰과 내일의 액션 | `심층 분석` | `짧게` | 5~10분 | 일·교육·창작에 대한 깊은 고찰 + 시청자가 이번 주 바로 써볼 도구·액션 정리(`비평` 형식은 원고 초안 첨삭 말투가 나와 금지, 2026-12-06 실측) |
| (예비 5부) | 보강 토론·브리핑(미달 시) | `토론` 또는 `심층 분석` | `기본값` | 10~15분 | 기본 4부 합산이 35분 미만일 때만 같은 회차 차순위 후보(`fit === "strong"` 등)에서 1코너 추가 |

- **분량 판정과 보정 단일 기준 (`35~60분` 단일 통일):**
  - 최종 목표 범위와 자동 통과 허용 범위를 모두 **35분 이상 ~ 60분 이하** 하나로 통일한다(기본 4부 예상 합 38~48분 + 징글 5.4초).
  - 개별 코너가 3분 미만이거나 생성 오류가 나면 해당 코너만 최대 1회 재생성한다.
  - 기본 4부 합본이 **35분 미만**이면 보류하거나 차순위 수집 후보에서 예비 안건 1코너를 `corners[4]`로 추가(징글 4개)해 35~60분으로 맞춘다. 5코너까지 합쳐도 **35분 미만**이거나 **60분을 초과**하면 자동 발행을 중단하고 사람 확인으로 보류한다.
- **브랜드 전용 인트로 나레이션 (2026-12-06 개정):** 7.2초 인트로의 기본 나레이션은 「AI 시대 트렌드 분석, 싱크 브리핑.」 한 줄뿐이다. 회차 주제를 덧붙이면 5.1초 회차 슬레이트보다 먼저 들려 장면과 어긋났기 때문이다. 3.8초 이하의 짧은 시그니처는 0.75초에 시작해, 1막 키커(0.3~2.04초) 위에 「AI 시대 트렌드 분석」이, 2.05초 로고 리빌에 「싱크 브리핑」이 닿는다. 사람이 `introNarration`이나 `--인트로나레이션`으로 적은 긴 문구만 예전처럼 0.40초(또는 6.50초에 끝나도록) 시작한다.
- **대중용 쉬운 제목과 화면 글 (2026-12-06 개정):** `발행정보 --자동번역`으로 새로 만들 때 허깅페이스 무료 몫으로 쉬운 유튜브 제목(56자, 끝에 ` | SYNK 브리핑 AI 라디오`), 썸네일 부제(30자), 회차 소개, 코너별 화면 글(`friendlyCorners`: 헤드라인 40자 · 한 문장 요약 75자 · 요점 셋 38자)을 짓는다. 원문에 없는 숫자, 가운뎃점과 줄표, 글자와 숫자가 붙은 모델 스펙 약어는 받지 않고, 실패하면 결정적 로컬 문구로 잇는다. 16:9 OLED 헤드라인과 요점, 9:16 쇼츠 요약(쇼츠 `summaryKo` 다음), 썸네일 부제가 이 글을 먼저 쓰고, 이 칸이 없는 옛 회차는 예전 그대로다.

## 3. 수집 범위와 서버·PC 계약 (`tools/수집서버/카드스키마.json` 정합)

- **역할 분담:** 회사 서버(`tools/수집서버`)는 24시간 광역 수집 → 토론 적합도 1차 선별 → `exports/` 내보내기까지만 맡는다. PC 브라우저 작업과 영상 제작 로직은 서버에 넣지 않는다.
- **수집 출처 3축:**
  1. **글로벌 기술·오픈소스·커뮤니티:** GitHub(트렌딩·README·실제 유용 기능), Hugging Face(트렌딩 모델·Spaces·Daily Papers), Reddit(`r/LocalLLaMA`, `r/ClaudeAI`, `r/OpenAI`, `r/MachineLearning` 인기 글·상위 댓글), X(Grok 줄), 글로벌 AI 공식 블로그·테크 뉴스
  2. **한국 국가 정책·산업 리포트 + 해외 정책 비교:** 과기정통부·국가AI전략위원회 보도자료, SPRi(소프트웨어정책연구소)·NIA(한국지능정보사회진흥원)·KISDI 정책 리포트, AI 기본법·저작권·규제·지원 동향, 미·중·EU·일 AI 정책 동향
  3. **AI 시대 고찰 칼럼·에세이:** 글로벌 AI 리더 장문 에세이, 해외 심층 테크 매체, 국내 전문가·창업가 오피니언, 청취자 베스트 댓글(2회차부터)
- **개인정보·식별자 경계:** 수집 스키마의 비저장 원칙(`report` 실명·연락처 금지, `organizer` 개인 `null`)을 유지한다. Reddit 상위 댓글과 청취자 베스트 댓글은 작성자 아이디·실명을 제거해 익명(`커뮤니티 의견` · `청취자 의견`)으로만 저장·인용한다. 2순위 외부 시연 클립 출처 표기(`출처: <sourceName>`)도 수집 서버의 `mediaRefs[].sourceName` 값만 사용하며, 공개 기관/공식 채널명 외 일반 개인 실명·연락처는 저장·노출하지 않는다.
- **수집 서버 출력 계약 및 구버전 카드 정규화 경계:**
  - 현재 `tools/수집서버/카드스키마.json`은 카드 직속 `mediaRefs`를 필수 배열(`required`, 빈 배열 `[]` 허용)로 선언하고, 항목 스키마를 닫힌 4칸 **`{ url: string, type: "video"|"gif"|"image", label: string, sourceName: string }`**(`additionalProperties: false`)으로 고정한다.
  - **버전 호환 경계:** 신규 수집 서버 출력은 항상 `카드스키마.json`(v2, `mediaRefs` 필수)으로 검증한다. 과거 보관된 구버전(v1, `mediaRefs` 미포함) 카드를 PC 제작기에서 읽을 때는 **스키마 검증 직전의 PC 입력 어댑터가 `mediaRefs: Array.isArray(card.mediaRefs) ? card.mediaRefs : []`로 v2 정규화한 뒤 동일 스키마 검증을 통과**시킨다.
  - 서버 스키마에 없는 저작권·큐시트 확장 필드(`tier`, `licenseType`, `licenseEvidenceUrl`, `resolvedMediaUrl`, `verifiedDate`, `factIndex`, `rightsVerified`)는 **수집 서버 카드에 넣지 않고 PC 제작 단계의 별도 파일 `assets_manifest.json`에서만 관리**한다.
- **브리프 생성기 입력 게이트 (형식 기준 적용 — 예비 5부 포함):**
  - `debate`가 없거나 `debate.motion`이 `null`·빈 문자열인 일반 카드는 라디오 토론 대상에서 자동 제외한다.
  - `debate.fit`은 현재 스키마가 자유 문자열(`["string", "null"]`)이므로 PC 브리프 생성기가 허용 집합 `["strong", "some", "weak"]`을 직접 검증한다.
  - **형식이 `토론`인 모든 코너(2부 · 3부 · 예비 5부가 토론일 때 포함)** 로 채택하려면 반드시 ① `debate.fit === "strong"`, ② 공식 `url`과 `date`(`YYYY-MM-DD`)가 모두 채워진 `keyFacts` 1건 이상, ③ `sideA`와 `sideB` 각각 1건 이상(URL 포함)을 만족해야 한다. 하나라도 비면 **보류(`held`)** 처리한다.
  - **`policy[]` 발표일 경계:** `카드스키마.json`의 `policy[]`에는 `date` 칸이 없다. 따라서 PC 브리프 생성기는 ① 원문 `url`이 없는 `policy` 항목을 제외하고, ② `keyFacts`에 공식 `url`과 `date`(`YYYY-MM-DD`)가 확인된 항목과 짝지어진 내용만 **공식 정책 팩트** 구역에 싣는다. 발표일이 확인되지 않은 나머지 `policy` 비교 항목은 공식 팩트가 아닌 **참고 배경(발표일 미확인 · 수집 기준일 명시)** 구역으로 분리하고, 공식 정책 팩트 1건 이상이 없는 3부 안건은 보류한다.
- **90% 대중 공감 주제 우선 선별 (2026-12-06 개정):** 「병원이 규제 승인 전에 오픈 의료 모델을 온프레미스로 도입해야 하나」 같은 주제는 병원 관계자 말고는 아무도 듣지 않는다는 지적에 따라, 위 게이트는 그대로 두고 통과한 카드끼리의 순위에 `massAppealScore`를 더한다. 일·공부·통역·창작·저작권·AI 표시·초지능·요금 같은 생활 낱말과 OpenAI·구글·클로드·애플·메타·AI법 같은 친숙한 이름은 하나에 +4(최대 +24), 병원·임상·온프레미스·어셈블리·양자내성 암호·오케스트레이터 같은 특수 직군과 개발자 니치는 하나에 -8(최대 -32)이다. 회차 대표 제목이 되는 1부는 대중 공감 점수가 가장 높은 카드를 먼저 가져가되, 그 카드를 빼도 3부와 2부가 채워지는 수가 줄지 않을 때만 가져간다. 2026-12-04~05 수집분으로 돌리면 MedGemma 2, llm.asm, MiniMax M4 대신 클로드 이용자 웰빙 연구, EU AI법 생성물 표시, Gemini 4 Live 통역, AI와 일자리가 1~4부로 뽑힌다.

## 4. Gemini Notebook 가치관 충돌형 4종 소스 패키지

책처럼 일방적인 PDF 1개 대신, 코너마다 입장이 선명하게 갈린 **텍스트/마크다운(`.txt` UTF-8) 4종 소스**를 올려 마찰력을 극대화한다.

1. `01_global_tech_facts.txt` — 공식 발표·기능·실측 수치·발표일·공식 URL
2. `02_korea_policy_global_comparison.txt` — 공식 정책 팩트(발표일 확인분) + 참고 배경(미·중·EU·일 비교)
3. `03_side_a_speed_deregulation.txt` — 현장·시장·글로벌 경쟁 관점의 도입·규제 완화 논리와 사례
4. `04_side_b_safety_sovereignty.txt` — 국가 전략·고용·저작권·빅테크 종속 경계 관점의 반박 논리와 사례

- **고정 맞춤 지시문 규칙 (하드 500자 상한):**
  - 제출 전에 UTF-16 코드 단위 기준 **500자 초과 여부를 하드 검증**해 초과하면 제출을 중단한다.
  - **형식이 `토론`인 모든 코너(2·3부 및 예비 5부 토론 포함)** 에서는 두 호스트에게 `03_side_a`와 `04_side_b` 근거로 대립하게 지시하고, `심층 분석`·`비평` 형식 코너는 중립 진행으로 둔다.
  - "패러다임의 전환", "양날의 검" 같은 뻔한 추상어를 줄이고, 반드시 구체적 국가·법안·기업·오픈소스 이름과 원문 수치를 대며 반박하게 지시한다.
- **진행 안내 소스와 친절한 사람 대화 (2026-12-06 개정):** 1회차가 「온프레미스」, 「26B MoE」, 「가중치」 같은 말을 풀이 없이 쏟아 내고 자료를 기계처럼 읽었다는 지적에 따라, 코너마다 `00_listener_friendly_guide.txt`를 다섯 번째 소스로 함께 올린다. 이 안내에는 청취자 눈높이(개발자가 아닌 직장인·학생·창작자), 카드에 실제로 나온 용어만 골라 만든 쉬운 풀이표(`AI_JARGON_GLOSSARY` 50여 개 중 최대 10개, 풀이에는 숫자를 넣지 않음), 기승전결(일상 공감과 말장난으로 열기 → 무슨 발표였는지 쉽게 풀기 → 생활 예시로 부딪히는 공방 → 기억에 남는 한 줄과 이번 주 해 볼 일), 「더 디베이트」 같은 남의 방송 이름 금지가 담긴다. 이 파일은 사실이 아니라 진행 안내이므로 `glossary.json`의 사실 기준표는 01~04에서만 뽑는다. 맞춤 지시문(500자 상한 그대로)도 이 기승전결과 용어 풀이, 가벼운 말장난, SYNK 브리핑 진행을 지시한다. 안내가 없는 옛 브리프 폴더는 사실 소스 넷만 올린다.

## 5. 오디오 생성 · 합본 · 자막 · B-roll 자동 조립

### 5-1. `ego` Notebook 가변 N코너 생성·복구 및 샘플 정밀 합본
- **가변 N코너 상태 머신 (`episode_state.json`):** `corners: CornerState[]`(기본 4개, 35분 미만 시 5번째 예비 코너 추가) 배열의 각 원소를 `pending → submitted(notebookUrl, createdAt) → ready → downloaded(rawPath, sha256) → normalized(wavPath, wavSha256, samples) → failed(reason, retries)` 상태로 원자 저장한다.
  - **재개 규칙:**
    - `normalized`(실제 `wavPath` 존재 + `wavSha256`·샘플 수 일치)인 코너만 생성·다운로드·정규화를 모두 건너뛴다.
    - `downloaded`(원본만 저장되고 정규화 전)인 코너는 **Notebook 생성·다운로드만 건너뛰고 즉시 전처리(`ffmpeg` 48kHz WAV + loudnorm)로 진입**해 `normalized`로 승격한다.
    - `submitted`인 코너는 기존 `notebookUrl`을 먼저 열어 완료 여부를 확인한다(중복 생성 방지).
  - 생성 대기는 코너당 타임아웃 25분, 일일 한도 초과나 연속 오류 시 재시도 상한 2회 후 중단·알림.
- **공유 다운로드 잠금 (`ego_받기.lock`):** 생성 대기 중에는 잠금을 잡지 않고, **오디오 다운로드 클릭 직전 ~ 파일 저장·검증 완료 순간만** 잠금을 점유한다. 다운로드 폴더에서 클릭 직전 시각 이후 생성된 오디오 파일 1건의 헤더·크기를 확인해 코너 전용 폴더로 이동한다.
- **정밀 전처리 및 오프셋 단일 기준:**
  - 각 코너 원본 오디오를 먼저 `ffmpeg`로 **48kHz 스테레오 16-bit PCM WAV + `loudnorm=I=-16:TP=-1.5:LRA=11`** 로 전처리한다(`corner_01.wav` ~ `corner_0N.wav`).
  - **받아쓰기(5-2)와 풀 에피소드 합본 모두 반드시 이 전처리 완료된 `corner_0N.wav`를 동일 입력으로 사용한다.**
  - 전환 징글도 정확히 **48kHz 스테레오 86,400샘플(`1.800초`) PCM WAV**로 사전 고정하고, 코너 `N`개 사이에 징글 `N - 1`개를 크로스페이드나 재압축 지연 없이 PCM 샘플 단위로 무손실 이어 붙인 뒤 최종 1회만 AAC(`episode_full.m4a`)로 인코딩한다.
  - **`chapters.json` 이중 타임스탬프:** 각 코너 `i`(1..N)마다 `jingleStartSample`/`jingleStartSec`(1부는 `null`)와 **`audioStartSample`/`audioStartSec`**(해당 코너 본문 첫 샘플의 정확한 누적 위치)를 분리 기록한다.
    - 유튜브 설명란 챕터는 1부는 `00:00`, 2~N부는 `audioStartSec` 기준(오름차순·3개 이상·각 구간 10초 이상)으로 출력한다.
    - Scribe 타임스탬프와 B-roll 큐시트 병합은 반드시 **`audioStartSec`(= `audioStartSample / 48000`)** 만 더해 누적 오차 0ms를 보장한다.

### 5-2. 코너별 화자 분리 받아쓰기 · 캐시 · 환각 검수 · `.srt` 생성
- **일레븐랩스 Scribe v2 코너별 받아쓰기 + 설정 포함 캐시 + 사전 예산 게이트:**
  - 키 파일 `~/SYNK_보안/elevenlabs.txt`로 `https://api.elevenlabs.io/v1/speech-to-text`에 `model_id=scribe_v2`, `language_code=kor`, `diarize=true`, `num_speakers=2`, `timestamps_granularity=word`를 호출한다(OpenAI API 키 경로 미사용 → `tests/오픈AI크레딧길.test.mjs` 정책 준수).
  - **사전 예산 게이트 및 첫 코너 실측 검증:** 첫 파일럿 코너 1회 실행 전후로 `GET https://api.elevenlabs.io/v1/user/subscription`의 `character_limit - character_count` 변화를 실측해 ① Scribe v2 차감이 `character_count`에 반영되는지와 ② 실제 분당 크레딧 단가(`creditsPerMin`)를 확정해 로컬 예산 설정(`radio_scribe_budget.json`)에 저장한다(실측 전 초기 보수치: 분당 500크레딧 × 1.2 여유, `character_count`에 미반영이면 로컬 월간 분량 상한 장부로 대체). 회차 시작 전 미캐시 코너 총 분량 × `creditsPerMin` × 1.2가 잔여 한도를 넘으면 전송 전에 중단·알림한다.
  - **설정 포함 캐시 키:** `sha256(wavSha256 + model_id + language_code + diarize + num_speakers + timestamps_granularity)`를 키로 `transcript_<코너>_<cacheKey>.json`을 저장해, 코너 재실행 시 중복 과금을 막으면서 모델·설정 변경 시에는 캐시를 자동 무효화한다.
- **코너 간 화자 좌우 파형 고정 (역할 분리로 뒤집힘 원천 차단):**
  - Notebook은 코너마다 두 목소리에 A/B 입장을 다르게 배정할 수 있으므로, **화면 좌/우 파형 패널은 찬반 입장이 아니라 목소리 자체(`진행자 1 · 저음` / `진행자 2 · 고음`)로 고정**한다(찬반 쟁점·입장 요약은 상/하단 공통 카드로 분리 표시).
  - 각 코너 `corner_0N.wav`에서 `speaker_0`·`speaker_1` 구간의 기본 주파수(F0 중앙값, Hz)를 계산해 **저음 화자 → 왼쪽(`host_left`) · 고음 화자 → 오른쪽(`host_right`)** 으로 전 코너를 통일 매핑한다. 두 화자 F0 차이가 15Hz 미만으로 모호하거나 1인 발화로 감지된 코너는 좌우 분리 대신 **중앙 통합 파형(`host_shared`)** 으로 안전 폴백한다.
- **발음 오타 교정 vs 사실·법안명 환각 분리 관문:**
  - **자동 치환 허용 범위는 `glossary.json`의 동음·외래어 발음 변형 사전(예: `오퍼스→오푸스`, `기트허브→GitHub`, `에이아이→AI`, `허깅 페이스→허깅페이스`)에만 엄격히 한정**한다. 여러 단어가 하나로 병합되거나 분리될 때는 치환 대상 단어 묶음의 **`[첫 단어 startMs, 마지막 단어 endMs]`** 를 그대로 보존한다.
  - **숫자·금액·날짜·퍼센트와 서로 다른 법안명·기관명은 절대 자동 치환하지 않는다.** 받아쓰기 텍스트에서 브리프 원문과 다른 수치·날짜·법안명이 감지되면 **`fact_mismatch` 경고 리포트**를 생성하고 발행을 보류(사람 청취 확인 또는 해당 코너 재생성)해, 오디오 환각이 자막 교정으로 가려지는 사고를 원천 차단한다.
- **자막 파일명 및 공용 파서 하위 호환 확장:**
  - 출력 파일명은 BCP-47 언어 태그 규칙 **`subtitles-<언어>.srt`** (`subtitles-ko.srt`, `subtitles-en.srt`, `subtitles-ja.srt`, `subtitles-es-419.srt` 등)로 고정한다.
  - 기존 접두 자막 파일명(`episode-subtitles-en.srt` 등) 호환을 유지하기 위해 `tools/lib/sns-adapters/youtube.cjs:111` 공용 파서 정규식은 시작 앵커 `^` 없이 **`/subtitles-([a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)\.srt$/i`** 로 확장한다(숫자 지역 태그 수용 + 기존 접두 파일명 100% 호환).

### 5-3. 시각 참고자료(B-roll) 저작권·SSRF 안전선 · HTML 해석 · 큐시트
- **저작권 3등급 및 보수적 기본값 (`assets_manifest.json`):**
  - **새 `mediaRefs` 항목의 보수적 기본값:** 수집 서버에서 새로 들어온 모든 원격 항목은 도메인이나 `sourceName`으로 1순위를 추정하지 않고, PC `assets_manifest.json` 생성 시 무조건 **`licenseType: "unknown"`, `tier: 2`, `rightsVerified: false`** 로 초기화한다.
  - **1순위(`tier: 1`, 자동 삽입 허용, 단일 큐 최대 15초) 승격 조건:** 오직 ① **우리가 직접 녹화한 비교·실증 화면(`own_recording`)**, ② **사람(검수자)이 원문에서 공공누리 제1유형(`kogl_1`) 또는 상업·변형 허용 자유 라이선스(`open_license`, CC-BY·MIT·Apache 등)를 직접 확인해 근거 URL(`licenseEvidenceUrl`)과 함께 `assets_manifest.json`에 기록·승인한 자산**만 1순위로 승격한다.
    - **1순위 외부 출처(공공누리 제1유형·자유 라이선스)도 출처 배지(`출처: <sourceName> · 공공누리 제1유형` 등)를 화면에 필수 표기**한다(`own_recording`만 선택 표기 `SYNK 실측 화면`).
    - 공공누리 제2~4유형, 라이선스 미표기 SPRi·NIA·KISDI 보고서, 빅테크 공식 블로그 데모는 원문 파일을 자동 복제하지 않는다. 기본은 확인된 수치만 뽑아 **우리 자체 브랜드 차트 카드로 재작성**한다.
  - **2순위(`tier: 2`, 제한 인용 · 사전 사람 확인 `rightsVerified: true` 필수, 단일 및 전체 누적 최대 10초 강제 상한):** 원격 수집된 X·레딧 시연 클립(`social_clip`), 원문 공식 데모(`official_demo`), HTML 페이지에서 추출된 미디어는 **원본 음소거 + 명확한 출처 배지(`출처: <sourceName>`) + 호스트 비평 해설 구간**에만 배치하며, **단일 큐 최대 10초 AND 동일 원본 자산의 본편·쇼츠 각각 전체 누적 노출 합계도 최대 10초 이하**로 강제 클램핑한다. 2순위 자산이 포함된 회차는 **`rightsVerified: true` 확인 전까지 자동 공개를 차단**한다.
  - **제외(전면 차단):** 일반 유튜버 본편(`youtube.com`, `youtu.be`), 틱톡·인스타 재업로드 영상, 권리 미확인(`rightsVerified !== true`) 미승인 외부 영상은 공개에서 제외한다.
- **SSRF·직접 바이너리·HTML 글 URL 2단계 해석·FFmpeg 입력 격리 보안 계약:**
  - **HTTPS 전용:** 원격 요청은 **`https://` 스킴만 허용**한다(`http://` 및 비HTTP 스킴 전면 차단).
  - **전역 유니캐스트 IP 화이트리스트 + DNS 리바인딩 차단:** 초기 URL과 리다이렉트(GitHub·Hugging Face CDN 302 포함, 최대 5홉) **매 홉마다** 도메인 DNS를 직접 해석해 결과 IP 전부가 IANA 전역 유니캐스트(Global Unicast) 대역인지 검사한다. 비전역 IPv4(`0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10` CGNAT/Tailscale, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32`)와 비전역 IPv6(`::/128`, `::1/128`, `::ffff:0:0/96`, `64:ff9b::/96` NAT64, `100::/64`, `2001:db8::/32`, `2002::/16` 6to4, `fc00::/7`, `fe80::/10`, `ff00::/8`) 및 비표준 8진·10진 IP 표기는 전면 차단한다. 검증 통과한 IP로 **직접 소켓을 연결하고 TLS SNI/Host 헤더만 원래 호스트명으로 보낸다.**
  - **직접 바이너리 vs HTML 글 URL 2단계 해석 + 선언 `type` 일치 강제:**
    - 응답 `Content-Type`이 `text/html`이 아닌 모든 바이너리 응답(`video/*`, `image/*`, `application/octet-stream` 등 포함)은 **실제 파일 매직바이트(MP4 · GIF · PNG · JPEG · WebP)** 로 파일 유형을 판정한다.
    - 응답 `Content-Type`이 `text/html`이면(최대 2MB) 동일 SSRF 방어 아래 선언된 `mediaRefs[].type`에 맞는 후보만 우선순위대로 추출한다(`video`→`twitter:player:stream`·`<video src>`·`og:video`, `gif`→`.gif` `<img src>`, `image`→본문 `<img>`·`og:image`). 추출 후보를 내려받아 매직바이트를 검사하며, **매직바이트가 HTML 임베드이거나 카드가 선언한 `mediaRefs[].type`과 불일치하면(예: `type: "video"`인데 `og:image` 사진만 잡힘) 즉시 탈락시키고 다음 후보를 시도**한다. 끝까지 일치하는 미디어가 없으면 `skipped_type_mismatch_or_no_media`로 기록하고 자체 브랜드 차트 카드로 폴백한다.
    - **HTML 추출 자산의 안전 강등:** HTML 페이지에서 추출된 미디어는 사이트 대표 썸네일·로고 오탐을 막기 위해 절대 1순위 자동 삽입하지 않고 **`tier: 2` + `rightsVerified: false`(사전 사람 육안 확인 필수)** 로 고정한다.
  - 최대 응답 크기 50MB(HTML 2MB), 연결·읽기 타임아웃 30초.
  - **FFmpeg 입력 격리:** 다운로드·매직바이트 검증이 끝난 로컬 파일만 FFmpeg에 넘기며, 모든 FFmpeg 디코딩 호출에 **`-protocol_whitelist file,pipe`** 를 강제해 HLS/M3U8 원격 참조에 의한 2차 SSRF를 차단한다.
- **큐시트(`cue_sheet.json`) 매칭과 `split_vs` 길이 불일치 계약:**
  - 모든 외부 B-roll(직접 녹화 + 원격 다운로드 MP4·GIF·이미지 전부)은 사전 정규화(CFR 30fps, 1280×720, `yuv420p`, 무음 `-an`)한다.
  - `cue_sheet.json` 항목마다 `assetId`, `tier`, `maxDurationSec`, `cumulativeLimitSec`, `layout`(`single_card` | `split_vs`), `shortClipPolicy`(`loop` | `hold_last_frame`)를 명시한다.
  - **`split_vs` 2순위 상한 & 길이 불일치 규칙:** 좌우 두 자산 중 하나라도 2순위이면 해당 `split_vs` 구간(및 동일 2순위 자산 누적 노출)을 **10초 이하로 강제 클램핑**한다. 두 자산 길이가 다를 때 짧은 쪽은 `shortClipPolicy`에 따라 GIF/짧은 모션은 루프(`loop`), 완료 시연 컷은 마지막 프레임 고정(`hold_last_frame`)으로 채워 한쪽 디코더 EOF가 파이프를 중단시키지 않게 한다.

### 5-4. `Rust + FFmpeg 파이프 렌더러` (16:9 롱폼 + 9:16 파생 쇼츠)
- **렌더 엔진 확정(2026-12-04):** 35~60분 롱폼(1920×1080 30fps 기준 약 63,000~108,000프레임)은 Remotion 대신 **Rust + FFmpeg 파이프 렌더러**로 설계·구현한다.
- **파이프 안정성·메모리·동기화 필수 계약:**
  - **데드락 및 OOM 방지:** FFmpeg 자식 프로세스의 `stderr`는 반드시 별도 스레드에서 끝까지 비동기 드레인(링 버퍼 64KB 보관)해 파이프 정체를 막는다. 프레임 생성 스레드와 `stdin` 쓰기 사이에는 **유한 채널(최대 4~8프레임, RGB24 1080p 기준 약 25~50MB 상한)** 으로 배압(backpressure)을 걸어 메모리 폭증을 막는다.
  - **조기 종료 감지:** `stdin` 쓰기 `BrokenPipe` 또는 FFmpeg 비정상 종료 코드 시 즉시 렌더를 중단하고 드레인된 `stderr` 꼬리를 오류로 보고한다.
  - **프레임 수 단일 기준 및 드리프트 검증:** 목표 총 프레임 수는 반드시 합본 PCM 총 샘플 수에서 `round(totalSamples / 48000.0 * 30.0)`로 고정 산출한다. 렌더 종료 뒤 `ffprobe`로 출력 MP4의 영상 길이와 오디오 길이 차이가 **±1프레임(±34ms) 이내**인지 자동 검증한다.
- **16:9 본편 화면(소프트섭 전용):** 어두운 스튜디오 톤(`#0E1117` 바탕, `#F5C445` 포인트, SUIT 폰트) + `host_left`/`host_right` 연동 파형 + 상단 챕터 배지 + 하단 핵심 안건·입장 요약 바 + `cue_sheet.json` 구간 단독/VS 자료 오버레이(출처 배지 필수). 해외 자동 더빙 시청자와 자막이 겹치지 않도록 **본편 영상에는 대사 자막을 굽지 않는다(`.srt` 소프트섭 사용)**.
- **9:16 파생 쇼츠 예외 규칙:** 인스타·틱톡은 `.srt` 별도 업로드를 지원하지 않고 무음 시청 비중이 높으므로, **9:16 파생 쇼츠(1080×1920)에는 한국어 하드섭 자막을 굽는 것을 명시 예외**로 둔다.
  - 45초 하이라이트 구간은 기계적 초 절단 대신 **문장·화자 발화 경계에 스냅(허용 범위 35~55초)** 하고, 구간에 2순위 인용 B-roll이 포함되면 누적 10초 상한 및 출처 배지를 동일 적용한다.
  - **네이버 클립(`@synkbrief`, `blog.naver.com/synkshift` 직결) 배포 기준(2026-12-04 확정):** 정적 파형 위주의 AI 오디오 영상이 네이버 클립 저품질로 분류되지 않도록, 클립용 9:16 하이라이트는 파형 영역 비중을 줄이고 `cue_sheet.json`의 실제 시연·기사·비교 자료 화면(B-roll) 노출 비중을 높게 유지한다. PC 클립 크리에이터 스튜디오 업로드 시 `AI 활용 설정`을 켜고 `synkshift` 블로그의 해당 회차 근거 원문·정리 글을 콘텐츠 링크로 직결한다.

## 6. 다국어 자동 발행 계약 (선택지 A · YouTube Data API v3 + 무료 자동 더빙)

### 6-1. `sns-publisher.js` · `youtube.cjs` · `유튜브이어올리기.cjs` 확장 계약
1. **항목 조립·검증·승인 해시 (`tools/lib/sns-publisher.js`) — 기존 항목 100% 불변 경계:**
   - `buildPlan`에서 `원고.json`의 선택 필드 `localizations`를 조립해 항목에 싣는다. **`localizations`가 없는 기존 항목(자막만 있는 기존 YouTube 항목 포함)은 항목 키, `publicationHash`, OAuth 스코프 검사, 업로드 API 호출 순서 및 공개 범위가 1바이트도 바뀌지 않는다.**
   - 아래 2~5번의 신규 다국어 보호 경로(스코프 선검사·비공개 선업로드·원격 병합·영상 및 자막 처리 완료 확인 후 공개 전환)는 **오직 `item.localizations`가 있는 신규 다국어 항목에만 적용**한다.
   - `validateItem(item)` (`item.localizations` 존재 시 전부 하드 오류로 차단):
     - ① `platform === 'youtube'` 필수, ② 기본 언어 `item.language` 필수, ③ 각 언어 코드 BCP-47 패턴(`/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/`) 검증, ④ 언어별 `title`(비어 있지 않은 문자열, 100자 이하) · `description`(문자열, 5000자 이하) 검증,
     - ⑤ **자막 파일명 및 필수 언어 집합 하드 검증:** `item.subtitles`의 모든 파일이 `subtitles-<BCP47>.srt` 패턴(공용 파서 추출 성공)과 일치해야 하고 중복 언어 코드가 없어야 하며, **`{ item.language, ...Object.keys(item.localizations) }` 합집합의 모든 언어가 `item.subtitles`에 반드시 포함**되어야 한다(예: `language: "ko"`, `localizations: { en, ja }`이면 `subtitles-ko.srt` · `subtitles-en.srt` · `subtitles-ja.srt` 셋 모두 필수).
   - `publicationHash(item, account)`: `item.localizations`가 있는 항목은 언어 코드를 정렬한 정규화 객체를 해시 입력에 조건부로 포함해, 승인 뒤 번역 제목·설명이 바뀌면 반드시 해시가 달라져 재승인을 거치게 한다.
2. **OAuth 스코프 사전 검증 (`youtube.cjs`, `item.localizations` 항목 대상):**
   - `videos.update`와 `captions.insert`에 필요한 `https://www.googleapis.com/auth/youtube.force-ssl` 스코프가 `token.scope`에 없으면 영상을 올리기 전에 즉시 실패시킨다.
3. **비공개 선업로드 → 영상·자막 처리 완료 검증 후 `status` 안전 병합 전환 (원자적 발행):**
   - `item.localizations`가 있는 항목은 최초 `videos.insert` 시 반드시 **`privacyStatus: 'private'`**(`publishAt` 미지정, `defaultLanguage`·`defaultAudioLanguage` 명시)로 먼저 업로드한다.
   - 영상 ID 확보·체크포인트 뒤 **① 썸네일 → ② `localizations` 병합 갱신 → ③ 다국어 `.srt` 자막 멱등 업로드 → ④ 재생목록**을 완료한다.
   - **과거 `publishAt` 즉시 공개 차단:** 예약 발행(`publishAt`) 항목의 최종 전환 직전(재개 포함)에 `publishAt <= now + 5분`이면 **절대 `videos.update?part=status`를 호출하지 않고 비공개(`private`)로 보류·실패 종료**해 새 예약 시각 재승인을 받는다.
   - **영상·자막 최종 완료 폴링 검증 후 `status` 보존 병합 전환:** 최종 전환 전 `GET /youtube/v3/videos?part=status,processingDetails&id=<videoId>`와 `GET /youtube/v3/captions?part=snippet&videoId=<videoId>`를 폴링해 ① **`status.uploadStatus === 'processed'` AND `processingDetails.processingStatus === 'succeeded'`**(처리 중이면 최대 30분 폴링 대기, `failed`/`rejected`/`terminated` 또는 타임아웃 시 비공개 유지 후 보류 종료) AND ② 필수 언어 자막 트랙 전부가 **`isDraft === false && status === 'serving'`** 인 것을 모두 확인한 뒤에만 전환한다. 전환 시에는 원격에서 읽은 `status`의 `selfDeclaredMadeForKids` · `containsSyntheticMedia` · `embeddable` · `license` · `publicStatsViewable`을 **모두 보존 병합**한 뒤 `privacyStatus`/`publishAt`만 변경해 `PUT /youtube/v3/videos?part=status`로 보낸다.
4. **`videos.update` 안전 병합 (`localizations`·기존 `snippet` 보호):**
   - `localizations` 갱신 전 반드시 `GET /youtube/v3/videos?part=snippet,localizations&id=<videoId>`로 현재 원격 값을 읽는다.
   - 기존 원격 `localizations` 맵에 새 언어들을 병합(기존 다른 언어 설명 보존)하고, `defaultLanguage`가 이미 설정되어 있으면 **`PUT /youtube/v3/videos?part=localizations`** 로 `snippet`을 건드리지 않고 갱신한다(`defaultLanguage` 설정이 꼭 필요한 경우에만 원격에서 읽은 전체 `snippet` — `title` · `description` · `tags` · `categoryId` · `defaultLanguage` · `defaultAudioLanguage` — 을 모두 보존해 함께 보낸다).
5. **자막 업로드 멱등성 (`409 captionExists` · `syncing` 대기 · 초안/실패 복구) 및 챕터 형식:**
   - `item.localizations` 항목의 자막 업로드(및 `유튜브이어올리기.cjs` 재개) 시 `captions.list(part=snippet, videoId)`로 기존 트랙을 조회한다.
     - 같은 `(language, name)` 비초안 트랙이 **`status === 'serving'`** 이면 완료로 간주해 건너뛴다.
     - 같은 `(language, name)` 비초안 트랙이 **`status === 'syncing'`**(처리 중)이면 **`captions.insert`를 다시 호출하지 않고(409 방지)** `serving`이 될 때까지 폴링 대기한다(타임아웃·`failed` 시에만 삭제 후 재업로드).
     - `isDraft === true`이거나 `status === 'failed'`이면 기존 트랙을 갱신(`captions.update`)하거나 삭제 후 재업로드한다.
   - 모든 언어(`ko` 본문 및 `localizations.<lang>.description`)의 챕터 목록은 반드시 **`00:00` 첫 항목 · 3개 이상 · 오름차순 · 각 구간 10초 이상** 규칙을 검증해 넣는다.

### 6-2. 유튜브 무료 자동 더빙(Auto-dubbing)의 실제 지원 범위와 초기 수동 게시 유지
- **언어 지원 팩트:** YouTube 자동 더빙 공식 지원표 기준 **한국어 원본의 자동 더빙 대상은 영어(및 인도네시아어)** 이며, 일본어 음성은 자동 더빙으로 생성되지 않는다. 따라서 일본어 등 기타 언어는 **제목·설명(`localizations`) + `.srt` 자막 번역**으로 제공하고, 자동 더빙은 **영어 음성 확보**를 주 목적으로 둔다.
- **초기 수동 게시(Publish Manually) 유지 원칙:** 자동 더빙은 채널 자격·음성 감지·저작권 상태에 따라 생성 여부가 달라지고 금액·법안명 오역 위험이 있다. 따라서 비공개 테스트 영상 1편에서 한국어→영어 자동 더빙 트랙 생성을 실측 확인한 뒤에도, **초기 운영 기간(최소 첫 5편)은 채널 설정을 반드시 "검토 후 수동 게시(Publish Manually)"로 유지**해 회차마다 영어 더빙의 핵심 수치·법안명을 청취 확인한 뒤 게시한다.
- **비용 판단:** 일레븐랩스 Creator(월 약 121,000 크레딧)는 Dubbing 시 분당 2,000~10,000 크레딧이 소모되어 45분 롱폼 본편 더빙은 월정액 1편 만에 소진되므로, 본편 더빙은 유튜브 무료 자동 더빙만 쓰고 일레븐랩스 크레딧은 Scribe v2 받아쓰기와 짧은 쇼츠에만 사용한다.

## 7. 단계별 실행 로드맵

1. **1단계 · 파일럿 1코너 청취 검증(완료 — 2026-12-04):** 2026년 12월 한국 AI 정책(AI 기본법 · 글로벌 AI 전략적 협력 TF) + 글로벌 오픈소스 이슈로 4종 브리프를 작성해 `ego` Gemini Notebook 한국어 `토론` 오디오 1편(14분 58초, 「AI 에이전트 속도전인가 빅테크 종속인가」) 생성 및 유호님 승인 완료.
2. **2단계 · 수집 서버 재료 연동(진행 중 — 별도 클로드 세션):** `tools/수집서버`의 `content` / `info` 칸에 한국 정책·국제 비교·AI 고찰 출처(`debate` 및 카드 직속 4칸 `mediaRefs` 스키마 반영 완료).
3. **3단계 · 설계 교차 검수 반영 완료 → PC 롱폼 자동 제작기 구현(별도 세션 · Rust + FFmpeg 파이프 렌더러):**
   - GPT 6.2 SOL max + Claude Fable 5.2 설계 교차 검수 1~3차 지적을 전량 반영한 본 v4 설계를 정본으로 삼아 구현에 착수한다.
   - 4종 브리프 생성기(입력 게이트·v1→v2 정규화 포함) → `ego` 가변 N코너 상태 머신 생성·PCM 정밀 합본기 → Scribe v2 잔액 게이트·설정 포함 캐시 받아쓰기·F0 화자 정렬·환각 경고·`.srt` 생성기 → HTTPS 전역 유니캐스트 SSRF 방어·HTML `type` 일치 해석·보수 기본값 저작권 3등급 `mediaRefs` 처리 + `cue_sheet.json` 매칭 + **Rust + FFmpeg 파이프 렌더러**(16:9 롱폼 & 9:16 쇼츠).
4. **4단계 · YouTube API 다국어 자동 발행 연동 및 자동 더빙 실측:** `sns-publisher.js` · `youtube.cjs` · `유튜브이어올리기.cjs`의 `localizations`·비공개 선업로드·스코프 검증·원격 `snippet`/`status` 보존 병합·영상/자막 완료 확인 전환 구현 후, `SYNK 브리핑` 비공개 테스트 영상 1편으로 한국어→영어 자동 더빙 생성(초기 수동 게시 유지) 및 Scribe v2 실제 크레딧 차감량을 실측한다.
