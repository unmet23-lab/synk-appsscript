# 현장 카드 훅 Rust 판 (synk-field-cards-hook)

Claude Code가 Bash, Write, Edit, MultiEdit를 실행하기 직전에 지금 작업에 맞는 현장 지식 카드를 꽂아 주는 PreToolUse 훅(`node tools/현장주입.js 훅`)을 Rust로 옮긴 실행 파일입니다. 같은 입력을 받으면 Node 판과 똑같은 출력, 상태 파일, 발동 기록을 남기고, 훅 한 번에 드는 시간은 이 컴퓨터에서 프로세스를 띄우는 바닥값(약 30ms)에 거의 붙습니다.

정본은 여전히 `tools/현장주입.js`입니다. 규칙(`문맥규칙`)이나 점수 계산을 바꾸면 이 판도 같이 고치고 `parity.cjs`로 다시 맞춰 봐야 합니다. `parity.cjs`는 JS 원본의 규칙 원문을 글자 단위로 대조하므로, 한쪽만 고치면 바로 실패합니다.

## 쓰는 법

```bash
# 빌드와 시험
cargo test  --release --locked --manifest-path tools/field-cards-hook/Cargo.toml
cargo build --release --locked --manifest-path tools/field-cards-hook/Cargo.toml

# Node 판과 100% 일치 시험, 속도 비교
node tools/field-cards-hook/parity.cjs [--자세히]
node tools/field-cards-hook/bench.cjs [--횟수 20] [--json]

# %LOCALAPPDATA%\SYNK\field-cards-hook\synk-field-cards-hook.exe 에 설치(빌드 → SHA-256 대조 → 원자 교체)
node tools/field-cards-hook/install.cjs            # 또는 --from <exe>, --경로
```

## 등록

`~/.claude/settings.json`은 이 폴더의 도구가 건드리지 않습니다. 바꿀 때는 기존 `hooks.PreToolUse`의 현장주입 항목에서 `command`만 설치된 실행 파일로 바꾸면 됩니다(인자 없음, stdin으로 훅 JSON을 받음).

```json
{ "matcher": "Bash|Write|Edit", "hooks": [{ "type": "command", "command": "\"C:/Users/<사용자>/AppData/Local/SYNK/field-cards-hook/synk-field-cards-hook.exe\"", "timeout": 10 }] }
```

`tools/현장주입.js 훅설치`는 명령이나 인자에 `현장주입.js` 또는 `synk-field-cards-hook`이 있으면 이미 등록된 것으로 보고 아무것도 더하지 않습니다(상태 `이미설치됨`). 그래서 실행 파일로 바꾼 뒤에 `훅설치 --실행`을 다시 돌려도 Node 항목이 겹쳐 붙지 않습니다.

## 환경 변수

| 이름 | 뜻 |
| --- | --- |
| `SYNK_FIELD_CARDS=off` | 바로 끝냅니다(Node 판과 같음). |
| `SYNK_FIELD_CARDS_STATE` | 세션 상태와 `기록.jsonl` 폴더. 기본은 `%LOCALAPPDATA%\synk\현장주입`, 없으면 임시 폴더입니다. |
| `SYNK_FIELD_CARDS_ROOT` | 원장 뿌리를 강제로 정합니다. 주면 `cwd`로 저장소를 찾지 않습니다. |
| `SYNK_FIELD_CARDS_NOW_MS` | 시험용 현재 시각(epoch ms). |
| `SYNK_FIELD_CARDS_TODAY` | 시험용 기준일(`YYYY-MM-DD`). 없으면 현재 시각의 KST 날짜입니다. |

`SYNK_FIELD_CARDS_ROOT`는 Node 판의 훅 경로에서는 쓰이지 않습니다(Node는 `뽑기` CLI에서만 이 값을 봅니다). 운영 훅 설정에는 넣지 않으므로 실제 동작은 같습니다. Node 판에는 시계 주입이 없어서, `parity.cjs`는 `node-clock.cjs`를 `node -r`로 미리 읽혀 원본 코드는 그대로 둔 채 `Date`만 같은 시각으로 맞춥니다.

## 동작 순서

1. stdin JSON을 읽고, Bash면 `command`, Write·Edit·MultiEdit면 `file_path`(없으면 `path`)를 꺼냅니다. 다른 도구면 끝냅니다.
2. `문맥규칙` 43개로 단계와 도구를 추론합니다. 규칙마다 꼭 들어가야 하는 글자 조각(예: `ffmpeg`, `omni`, `.cjs`)을 식에서 뽑아 두고, 그 조각이 있는 규칙만 정규식을 컴파일합니다. 아무 규칙도 걸리지 않으면 저장소도 원장도 열지 않고 끝냅니다.
3. `cwd`에서 위로 올라가며 `docs/현장카드`를 찾습니다. `.git` 파일(워크트리)을 만나면 git을 띄우지 않고 `gitdir`과 `commondir`만 읽어 공용 저장소에서 한 번 더 찾습니다.
4. `후보.json`을 뺀 원장을 파일 이름순으로 읽고(BOM 제거), 활성·스택·유통기한을 거른 뒤 Node 판과 같은 점수(직접 언급 14, 추론 일치 10, 직접 언급만 8, 단계 5, 중요도 +2/+1)로 고릅니다. 정렬은 점수, 확인일, id 순이고, 최대 5장과 UTF-16 1,500자 상한을 지킵니다.
5. transcript 끝 2MiB에서 가장 늦은 `compact_boundary`를 찾아, 압축 뒤에는 같은 카드도 다시 꽂습니다. 그 밖에는 30분 안에 꽂은 카드를 건너뜁니다.
6. 상태 파일 읽기부터 압축 경계 처리, 30분 거르기, 저장까지는 세션별 잠금 파일(`<상태 파일>.lock`)에 건 운영체제 배타 잠금(Rust 표준 `File::try_lock`, Windows `LockFileEx`, Unix `flock`) 안에서 합니다. 같은 세션의 훅이 동시에 돌아도 서로의 기록을 덮지 않습니다. 잠금은 5~25ms 간격으로 약 400ms까지 다시 시도하고, 끝내 못 잡으면 아무것도 쓰거나 내지 않고 끝냅니다. 잠금은 열린 파일 핸들에 붙어 있어서 훅이 끝나거나 강제 종료되면 커널이 바로 풀어 줍니다. 그래서 묵은 잠금을 치우는 단계가 없고, 잠금 파일은 지우지 않고 다음 훅이 다시 씁니다(지우면 서로 다른 파일에 잠금이 걸리는 경합이 생깁니다).
7. 상태 파일이 없을 때만 빈 상태에서 시작합니다. 파일이 있는데 공유 위반이나 접근 거부로 읽히지 않으면 10~30ms 간격으로 4번 더 읽어 보고, 그래도 안 되면 기존 기록을 빈 상태로 덮지 않고 끝냅니다. 깨진 JSON은 Node 판처럼 빈 상태로 되살립니다.
8. 상태 파일은 같은 폴더의 임시 파일에 쓴 뒤 이름을 바꿉니다(공유 위반이면 최대 5번 다시 시도). 저장에 실패하면 카드도 `기록.jsonl`도 내지 않습니다. 저장했으면 `기록.jsonl`에 한 줄을 한 번에 덧붙이고 카드를 냅니다.

stdin은 4MiB까지만 읽습니다. 넘으면(긴 Write 본문 등) 메모리를 더 쓰지 않고 바로 끝냅니다. 잘못된 UTF-8 바이트는 Node의 `readFileSync(0, 'utf8')`처럼 U+FFFD로 바꿔 읽으므로, 나머지 JSON이 온전하고 명령이 규칙에 걸리면 카드를 냅니다(`parity.cjs`의 「잘못된 UTF-8 바이트」 시나리오가 두 판이 같음을 확인합니다).

어디서 실패하든(깨진 JSON, 없는 파일, 권한, 잠금 대기 초과, 4MiB 초과 입력, 예기치 못한 패닉) 끝 코드는 0이고 stdout은 비어 있습니다.

## JS 의미를 맞춘 곳

- 정규식은 JS 원문을 그대로 두고 실행할 때 옮깁니다. 대소문자 무시는 대상 글과 식을 ASCII만 소문자로 바꿔 맞춥니다(JS 비유니코드 `/i`는 `ſ`나 켈빈 기호 `K`를 접지 않습니다). `\b`는 `(?-u:\b)`, `\s`는 JS 공백 집합(U+0085 제외, U+FEFF 포함), `.`은 `\r`, U+2028, U+2029까지 뺍니다.
- `String()`, 참거짓(`||`), `Number()`, `trim()`, UTF-16 길이, 파일 이름 정렬, `toISOString()`, 세션 파일 이름의 UTF-16 단위 치환까지 JS와 같게 옮겼습니다.
- 원장이나 상태 파일이 JSON `null`이면 JS에서는 TypeError로 훅이 조용히 끝나는데, Rust 판도 같은 자리에서 아무것도 쓰지 않고 끝냅니다.

## 남은 차이(실제 운영 입력에서는 나오지 않음)

- `Date.parse`는 ISO 꼴(날짜만, 또는 날짜와 시각에 `Z`나 오프셋)만 읽습니다. 오프셋 없는 날짜·시각(V8은 지역 시각으로 읽음)이나 V8 옛 해석기만 받는 비표준 문자열은 「시각 없음」으로 봅니다. Claude Code transcript의 시각은 늘 `…Z` 꼴입니다.
- `localeCompare`는 ICU 뿌리 정렬을 ASCII 범위에서 옮긴 근사입니다. 지금 카드 id 103개(`[A-Z0-9-]`)의 모든 쌍과 무작위 ASCII 3천 쌍에서 Node와 같았고, 한글 id가 생기면 다시 봐야 합니다.
- JSON 안의 짝 없는 서로게이트(`"\ud800"`)는 serde_json이 거부하므로 그 입력은 출력 없이 끝납니다.
- 상태 파일의 키 순서는 `압축시각`, `주입됨`이 앞에 오고 나머지 키는 이름순입니다. 읽어서 나오는 값은 같습니다.

## 시험 범위(parity.cjs)

1부는 규칙 원문 43개 대조, 문맥추론 4천여 건(규칙별 탐침과 무작위 대소문자, 한글 인접, 구분자, 유니코드 공백), `Date.parse` 1,500여 건, `localeCompare` 1만 3천여 쌍, 세션 파일 이름, 한줄모양입니다. 2부는 무매칭, 지원 외 도구, 꺼짐, 깨진 입력, 실제 원장 탐침 62개, 시험 원장의 정렬·만료·은퇴·후보 제외·1,500자 절단, 워크트리, 30분 경계(1,799,999ms 억제, 1,800,000ms 재주입), 압축 경계, 깨진 상태 파일, 세션 이름 같은 시나리오를 두 엔진으로 따로 돌려 stdout, 끝 코드, 상태 파일, `기록.jsonl`(소요 ms 제외)을 비교합니다. 3부는 Node와 Rust가 서로의 상태 파일을 이어 쓰는 경우와, 같은 세션에서 서로 다른 카드를 꽂는 명령 4종류(`ffmpeg`, `git push`, `playwright`, `ego`)를 2개씩 8개 동시에 돌려 네 카드가 모두 상태에 남고, stdout에도 네 카드가 한 번씩 실제 카드로 나오며 나머지 네 호출은 빈 출력인지 보는 시험입니다.

`parity.cjs`와 `bench.cjs`는 `--exe`를 주지 않으면 `install.cjs`와 같은 규칙으로 실행 파일을 고릅니다. `CARGO_TARGET_DIR`이 있으면 그 폴더의 `release`, 없으면 이 폴더의 `target/release`입니다. 그래서 검사한 EXE와 설치하는 EXE가 같습니다.

`bench.cjs`는 속도와 함께 주입 횟수도 봅니다. stdout을 JSON으로 읽어 PreToolUse 현장 카드(`〔현장 지식 카드〕`)일 때만 주입으로 셉니다. 첫 매칭이 N회 모두 카드를 내지 않거나 30분 안 재호출에서 하나라도 내면, 속도가 빨라도 미달(끝 코드 1)입니다.

설치기는 `node --test tools/field-cards-hook/install.test.cjs`로 시험합니다. 훅은 Windows에만 설치하므로 EXE를 만들고 띄우는 시험은 Windows에서만 돌고, 리눅스 CI와 일꾼 서버에서는 건너뜁니다. 빈 파일, MZ 헤더 없는 파일, 출력 없이 0으로 끝나는 정상 EXE(`fn main() {}`)의 `--from` 거절, `CARGO_TARGET_DIR`을 임시 폴더로 바꿨을 때 그 폴더의 새 EXE를 설치하는지, `parity.cjs`와 `bench.cjs`가 같은 기본 경로를 쓰는지를 봅니다. 설치기는 cargo가 보고한 실제 산출물 경로를 쓰고, 두 번의 시험 실행을 통과한 파일만 바꿔 끼웁니다. 하나는 빈 stdin과 `SYNK_FIELD_CARDS=off`에서 끝 코드 0과 빈 출력, 다른 하나는 임시 원장(`SMOKE-1` 카드 한 장)과 빈 상태 폴더에 `ffmpeg` 명령을 넣었을 때 그 카드가 실제로 나오는지입니다.
