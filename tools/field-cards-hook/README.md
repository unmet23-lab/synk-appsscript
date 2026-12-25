# 현장 카드 훅 Rust 판 (synk-field-cards-hook)

Claude Code가 부르는 현장 지식 훅입니다. 하는 일은 둘입니다.

- **실행 직전(`PreToolUse`)**: 실제로 도는 명령이나 고치는 파일에 맞는 [현장 카드](../../docs/현장카드/README.md)를 두 장까지, 합쳐 700자 안으로 넣습니다.
- **실패 직후(`PostToolUseFailure`)**: 오류 글이 현장 노트에 적힌 것과 확실히 맞으면 그 고침 하나를 `파일:줄`과 함께 400자 안으로 넣습니다. 확신이 없으면 아무것도 넣지 않습니다.

한 번 넣은 것은 그 세션이 압축되기 전까지 다시 넣지 않습니다. 하위 에이전트는 `agent_id`로 따로 셉니다.

정본은 `tools/현장주입.js`이고 이 폴더는 같은 일을 더 빨리 하는 실행 파일입니다. 규칙이나 점수, 찾는 법을 바꾸면 두 판을 함께 고치고 `parity.cjs`로 맞춰 봅니다. 한쪽만 고치면 그 시험이 바로 실패합니다.

| 하는 일 | Node | Rust |
| --- | --- | --- |
| 훅 한 번 | `현장주입.js`의 `훅처리` | `main.rs`의 `hook` |
| 셸 글에서 실제로 도는 명령만 추리기 | `lib/도는명령.js` | `command.rs` |
| 문맥 규칙과 카드 고르기 | `현장주입.js`의 `문맥규칙`, `맞는카드`, `뽑기` | `rules.rs`, `cards.rs` |
| 오류 글로 함정 찾기 | `lib/함정찾기.js` | `pitfalls.rs` |

`rules.rs`와 `cards.rs`는 워커 지시문에 카드를 넣는 `synk-cortex` 실행 파일에도 들어갑니다. 그래서 이 폴더의 Rust 소스를 고쳐 올릴 때는, 합칠 Windows 사본에서 `node tools/cortex-native/install.cjs --update-pins`를 돌려 새 지문 두 파일(`pins.json`, `solio-index.sha256`)도 함께 올립니다. 빠뜨리면 매일 새벽에 도는 솔리오 참조표 갱신이 `cannot reproduce current pinned executable`로 멈춥니다.

## 쓰는 법

```bash
# 빌드와 시험
cargo test  --release --locked --manifest-path tools/field-cards-hook/Cargo.toml
cargo build --release --locked --manifest-path tools/field-cards-hook/Cargo.toml

# Node 판과 같은지, 얼마나 빠른지
node tools/field-cards-hook/parity.cjs [--exe <경로>] [--자세히]
node tools/field-cards-hook/bench.cjs [--횟수 20] [--json]

# %LOCALAPPDATA%\SYNK\field-cards-hook\synk-field-cards-hook.exe 에 설치
node tools/field-cards-hook/install.cjs            # 또는 --from <exe>, --경로
```

`parity.cjs`와 `bench.cjs`는 `--exe`를 주지 않으면 `install.cjs`와 똑같이 Cargo가 알려 준 산출물을 쓰므로, 검사한 파일과 설치하는 파일이 같습니다. 설치기는 빈 파일과 카드를 내지 않는 실행 파일을 거절하고, 통과한 것만 바꿔 끼웁니다. 옛 훅이 끝나지 않고 멈춰 있으면 그 파일을 옆으로 치우고 새것을 놓으며, 치운 파일은 그 훅이 끝난 뒤의 설치가 지웁니다.

## 등록

이 폴더의 도구는 `~/.claude/settings.json`을 건드리지 않습니다. 새 실행 파일을 설치한 다음에 두 사건에 같은 실행 파일을 인자 없이 겁니다. 2026-12-25보다 앞선 판은 실패 사건을 몰라서 엉뚱한 카드를 냅니다.

```json
"PreToolUse": [{ "matcher": "Bash|PowerShell|Write|Edit", "hooks": [{ "type": "command", "command": "\"C:/Users/<사용자>/AppData/Local/SYNK/field-cards-hook/synk-field-cards-hook.exe\"", "timeout": 10 }] }],
"PostToolUseFailure": [{ "hooks": [{ "type": "command", "command": "\"C:/Users/<사용자>/AppData/Local/SYNK/field-cards-hook/synk-field-cards-hook.exe\"", "timeout": 10 }] }]
```

Node 판을 거는 `tools/현장주입.js 훅설치`는 두 판 가운데 하나라도 걸려 있으면 겹쳐 붙이지 않습니다.

## 환경 변수

| 이름 | 뜻 |
| --- | --- |
| `SYNK_FIELD_CARDS=off` | 바로 끝냅니다. |
| `SYNK_FIELD_CARDS_STATE` | 세션 상태와 `기록.jsonl`을 두는 폴더. 기본은 `%LOCALAPPDATA%\synk\현장주입`입니다. |
| `SYNK_FIELD_CARDS_ROOT` | 원장을 읽을 저장소를 정합니다. 없으면 `cwd`에서 찾습니다. 설치 시험에만 씁니다. |
| `SYNK_FIELD_CARDS_NOW_MS`, `SYNK_FIELD_CARDS_TODAY` | 시험용 시계와 기준일. Node 판은 `node-clock.cjs`로 같은 시각을 맞춥니다. |

## 고르는 법

1. 셸 도구는 히어독 본문, 따옴표 속 글, 주석을 빼고 실제로 도는 명령만 봅니다. `grep`이나 `echo`의 인자도 보지 않습니다. Write와 Edit는 저장소에서 잰 파일 경로만 보고, 문서(`.md`)를 고칠 때는 아무것도 넣지 않습니다.
2. 문맥 규칙에 걸리지 않으면 저장소도 원장도 열지 않고 끝냅니다. 걸리면 `cwd`에서 위로 올라가며 `docs/현장카드`를 찾고, 가벼운 워크트리면 공용 작업본에서 한 번 더 찾습니다.
3. 도구가 맞는 카드만 고릅니다. 명령에 나온 도구가 있으면 그 도구만 세고, 단계 이름만 같은 다른 도구의 카드는 뺍니다. 아직 넣지 않은 것을 점수가 높은 차례로 두 장까지 넣고, 남은 카드는 그 도구를 다시 쓸 때 넣습니다. 훅을 거치지 않고 `뽑기`를 부르는 워커 지시문과 영상 기준은 단계만 맞는 카드도 받습니다.
4. 실패하면 오류 글의 끝 30줄을 봅니다. 「실패」 단계 카드의 제목에 인용한 오류 글이 먼저고, 그다음이 현장 노트 항목입니다. 두 항목 이하만 인용한 드문 오류 글이 충분히 길게 맞아야 넣습니다. 자리는 카드의 원문이 가리키는 항목의 줄까지 보입니다. 읽기만 하는 명령이 실패했으면 화면에 찍힌 남의 기록일 수 있어, 끝줄이 `bash: …`처럼 셸이 낸 말일 때만 봅니다. 권한이 막혀 시작하지 못한 부름에는 Claude Code가 이 사건을 내지 않습니다.

어디서 실패하든 끝 코드는 0이고 아무것도 내지 않습니다. 4MiB가 넘는 입력도 마찬가지입니다.

## 상태 파일을 지키는 법

- 압축은 대화 기록에 적힌 `compact_boundary` 줄로 압니다. 기록이 수백 MB까지 자라므로 앞서 읽은 자리(`읽은곳`)를 상태에 적어 두고, 그 뒤에 쌓인 줄만 읽습니다.
- 상태를 읽고 거르고 저장하는 동안 `<상태 파일>.lock`에 운영체제 잠금을 겁니다. 약 400ms 안에 못 잡으면 아무것도 쓰지 않고 끝냅니다. 훅이 죽으면 커널이 잠금을 풀어 주니 잠금 파일을 지우지 않습니다. 지우면 서로 다른 파일에 잠금이 걸립니다.
- 상태 파일이 있는데 읽히지 않으면 네 번 더 읽어 보고, 그래도 안 되면 빈 상태로 덮지 않고 끝냅니다. 깨진 JSON만 빈 상태로 되살립니다.
- 임시 파일에 쓴 뒤 이름을 바꿉니다. 저장하지 못했으면 카드도 `기록.jsonl`도 내지 않습니다.

## JS와 맞춘 곳과 남은 차이

- 정규식은 JS 원문을 그대로 두고 실행할 때 옮깁니다. 대소문자는 ASCII만 접고, `\b`는 ASCII 기준, `\s`는 JS의 공백 집합입니다. 글자 수는 UTF-16으로 셉니다.
- `localeCompare`는 ASCII 범위만 옮겼습니다. 한글 카드 id가 생기면 다시 봐야 합니다.
- JSON 안의 짝 없는 서로게이트는 거부하므로 그 입력은 아무것도 내지 않습니다.
