# 솔리오 백업 · 비상 키트 통합 비밀 열쇠 금고와 토큰 제외 이어 하기 설계 (v2, 2026-12-04)

> 유호님 2026-12-04 확정: 「토큰은 빼고 나머지 것들은 그대로 이어 하기 할 수 있게 했으면 좋겠어」, 「종이나 실제 고객 USB 키 같은 곳에 저장하라고 해야겠네. 백업 복호화 열쇠랑 SSH 키를 같이 이 복구 코드 하나로 전부 복구할 수 있게 하면 되지 않을까?」, 「좋은 설계야. 이대로 진행해 줘」.
> 2026-12-04 Fable 5.2 설계 검토(P1 8건 · P2 11건 · P3 4건)를 전부 반영한 2판이다. 같은 날 GPT 3차 검수(GA1~GA14, GB1~GB10)와 그에 대한 Fable 5.2 구조 설계 검토를 반영한 내용은 [8장](#8-fable-52-구조-설계-검토-및-3차-검수-반영표-2026-12-04)에, GPT 4차 검수(r4: GA1~GA6, GB1~GB10, GC1~GC13, GD1~GD9와 시험 지적)를 반영한 내용은 [8.1절](#81-gpt-4차-검수-반영표-r4-2026-12-04)에, 남는 한계는 [9장](#9-명시적-설계-한계)에 있다. 2장과 3장의 옛 서술과 다른 곳은 8장, 8장과 다른 곳은 8.1절이 우선한다. 기존 1단계 설계([STAGE1_DESIGN.md](STAGE1_DESIGN.md) 4.6b · 4.8 · 5.4)와 솔리오 통합 설계([SOLIO_ONE_CLIENT.md](SOLIO_ONE_CLIENT.md)) 위에 얹는다.

## 1. 목적과 경계

노트북을 고장 · 교체하거나 분실했을 때, 새 PC에서 솔리오를 설치하고 로그인한 뒤 **로그인 토큰만 빼고** 업무 파일 · 프로그램 · AI 작업 지침/기억/최근 대화 세션 · Git 작업 상태 · (선택 시) SSH 개인키와 `.env`까지 한 흐름으로 이어서 일할 수 있게 한다.

### 절대 지키는 보안 경계

1. **구독 로그인 토큰을 알려진 자리에서는 어떤 백업에도 담지 않고, 비밀 열쇠 금고와 이어 하기에는 이름을 바꿔도 담지 않는다.** 보장 범위는 경로마다 다르다(r4 GA3).
   - **일반 백업:** 알려진 로그인 경로(`AI_LOGIN_FILES`: `.credentials.json`, `.codex/auth.json`, `.gemini/oauth_creds.json`)를 어디서든 이름으로 빼고, `CODEX_HOME`이 엔진에 전달되면 그 `auth.json`도 정확한 경로로 뺀다. 채움 백업은 이런 파일을 `--files-from-raw` 목록에 아예 넣지 않고(restic은 목록에 직접 적힌 파일에 제외 규칙을 적용하지 않는다), `CODEX_HOME/auth.json`의 섀도 경로도 뺀다(r4 GC1). 지금 Tauri 호스트(`src-tauri/src/worker.rs`)는 작업 프로세스에 `CODEX_HOME`을 넘기지 않으므로, 기본 자리가 아닌 Codex 프로필의 `auth.json`은 호스트 연동 후속 작업 전까지 일반 백업에서 이름으로만 빠진다.
   - **비밀 열쇠 금고와 이어 하기(`continuity.cjs`):** 경로 무늬(이름을 바꾼 `.claude*` · `.codex*` · `.gemini*` 프로필 폴더 포함)와 JSON 내용(`claudeAiOauth`, ChatGPT 로그인, Google OAuth 기록, 로그인 또는 로그아웃 상태의 Gemini 계정 캐시)을 2중으로 검사해 막는다. 수집을 거치지 않고 넘긴 금고 항목도 저장 직전에 같은 검사를 받는다(`AI_LOGIN_FORBIDDEN`, r4 GD3 · GD4).
   - **범위 밖:** 사용자가 로그인 파일을 임의 이름으로 복사해 일반 백업 폴더에 둔 사본은 이름 기반인 일반 백업 제외 범위 밖이다. 그런 사본은 일반 백업에 담길 수 있다(9장 한계 9).
   - `move-apps.cjs`의 비밀 문자열 검사(`looksSecret`)는 그대로 쓴다. 브라우저 · 메신저의 DPAPI 묶인 토큰도 옮기지 않는다.
2. **비밀 열쇠 금고(SSH 키 쌍 · `~/.ssh/config` · `.env` · 지정 API 키 파일)의 Zero-Knowledge 경계:**
   - 비밀 열쇠 금고를 켠 백업 프로필(`secretVaultEnabled: true`)의 일반 restic 백업은 **금고에 실제로 담겨 검증된 파일만 정확한 경로로** 뺀다(`secretVaultPaths`). r4부터는 그 경로를 명령줄 인자 대신 실행마다 만드는 임시 제외 파일(`--exclude-file`, 대소문자 구분)로 넘기고, 쓴 그대로의 경로, 디스크의 실제 이름(`canonicalPath`: 8.3 짧은 이름과 `subst` 드라이브를 풀고 실제 대소문자 유지), 그리고 백업 원본 폴더 아래 restic이 실제로 읽는 경로를 모두 적는다(`buildSecretExcludeLines`, r4 GC2 · GC3 · GC4). `.env`나 `.ssh/*` 같은 무늬로 통째 빼지 않으므로, 금고에 아직 넣지 않은 파일은 일반 백업에 그대로 남아 사본이 어디에도 없는 일이 생기지 않는다(r2 GA2 · GA5 · GA6). (`secretVaultEnabled`가 꺼진 기존 손님의 백업 범위는 말없이 바꾸지 않는다.)
   - `secretVaultPaths`는 호출자가 넘기는 목록이 아니라 `storeSecretVault`가 이번에 봉인한 금고를 같은 코드로 다시 열어 그 안의 `originalPath`에서만 적는다. 빈 금고는 `EMPTY_VAULT`로 거절하고, restic이 스냅샷 번호를 돌려주지 않으면 아무 표시도 남기지 않는다(`VAULT_NOT_STORED`). `lastSecretVault`에는 `{ id, at, deviceId, keyId, itemCount, sealedPaths }`를 남긴다. 이미 금고에 있던 경로가 이번 봉인에서 하나라도 빠지면(잠긴 파일이 수집에서 `rejected`로 빠진 경우도 같다) 호출자가 `allowRemoval: true`로 보호 해제를 명시하지 않는 한 `VAULT_REMOVAL_NOT_ALLOWED`로 거절하고, 업로드도 설정 변경도 하지 않는다(r5 GA1). 그래서 잠긴 파일이 제외 목록에서 말없이 빠져 다음 일반 백업에 담기는 일이 없다. 경로는 디스크가 실제로 부르는 이름(`canonicalPath`, 대소문자 유지)으로 비교한다(r5 GE5).
   - **첫 금고 전에는 일반 백업을 멈춘다(r2 GA1).** 금고를 켰는데 검증된 금고(`secretVaultSaved`/`lastSecretVault.id`와 비지 않은 `secretVaultPaths`)가 없으면 `backupNow` · `runOnce` · 채움 백업이 `SECRET_VAULT_NOT_SEALED`로 멈춘다. 그 사이의 일반 판에 `.env`와 SSH 열쇠가 새로 들어가 Google 계정 복구로 열리는 일을 막고, 사용자는 첫 금고를 먼저 저장해야 한다.
   - **새 경로를 더할 때(r4 GA1 · GC8):** 이미 금고가 있는 상태에서 처음 봉인하는 파일이 하나라도 늘면, 그 파일은 지금까지의 모든 일반 판에 들어 있다. 그래서 `storeSecretVault`는 `lastPlainBeforeVaultAt`을 마지막 백업 시각으로 옮기고 `secretVaultExcludedSince` · `secretVaultExcludedSnapshot` · `secretVaultPriorPlainGoneAt`을 지워, 다음 제외 백업부터 전환을 새로 센다. 이때 열쇠 교체 표시 `secretVaultKeysRotatedAt`과 제외 판 번호 `secretVaultExcludedIds`도 함께 지운다(r5 GA2 · GE3). 앞서 바꾼 열쇠는 새로 봉인한 파일을 덮지 않으므로, 새 범위에 대해 「키 교체 완료」를 다시 받아야 경고가 걷힌다. 설정 저장이 실패하면 이 값들까지 모두 이전 상태로 되돌린다. 같은 파일만 다시 봉인하면 아무것도 바꾸지 않는다.
   - **목록에서 빠짐과 실제 정리(r4 GA2 · GC9 · GC10 · GC11):** 이전 일반 판에는 `pending` 같은 미완료 판도 포함하고(금고 · 옮겨 오기 꾸러미 · 목록 판만 뺀다), 비밀 제외가 적용돼 확정된 백업 · 채움 판의 번호(`secretVaultExcludedIds`)에 없는 판을 이전 일반 판으로 가린다. PC 시계를 되돌려도 판정이 흔들리지 않게 하려는 것이고, 번호를 적기 전의 옛 설정만 `secretVaultExcludedSince` 시각과 비교한다(r5 GC4). 그중 가장 최근 시각이 `lastPlainBeforeVaultAt`보다 늦으면 그 시각으로 고친다. 정리(`retain`)는 이전 일반 판을 `forget`하기 전에 `secretVaultPrunePending: true`를 먼저 저장하고, `prune`이 성공한 직후에만 지운다. `prune`이 실패하면 다음 정리는 지울 판이 없어도 `prune`부터 다시 돌리고, 그 성공을 확인한 뒤에만 `secretVaultPriorPlainGoneAt`을 적는다. B2 되돌리기로 이전 판이 다시 목록에 나타나면 `secretVaultPriorPlainGoneAt`을 지워 경고를 되살린다. restic 기본 `prune`도 일부만 쓰이는 팩을 남길 수 있으므로, 로컬과 클라우드 모두 `packResiduePossible: true`로 알리고 「지워졌다」고 말하지 않는다. 경고는 목록에서 빠졌고 `keysRotated === true`일 때만 걷힌다(클라우드는 그 뒤 B2 숨김 수명 30일도 기다린다).
   - **전환 경고와 그 한계(r2 GA7):** 금고를 켜기 전에 만든 일반 판은 새 판의 제외로 지워지지 않는다. 그 판은 금고 저장 뒤 처음 비밀을 뺀 백업(`secretVaultExcludedSince`)에 밀려난 다음에도 정리 규칙의 24시간 보관과 B2 숨김 수명 30일 동안 클라우드에 남아, 그동안은 Google 봉투만으로 읽힌다. 엔진은 `secretVaultPriorPlainWarning(config, now)`을 상태에 실어 `lastPlainBackupAt`, `priorPlainExpiresAt`, `priorSnapshotsRemain`, `keysRotated`, `actionRequired`를 따로 알린다. 열쇠 교체 표시(`secretVaultKeysRotatedAt`, `markSecretVaultKeysRotated`)는 「키 교체 완료」만 바꾼다. **자동 정리와 만료는 다르다(r5 GA4).** 그 판은 엔진의 정리(`retain`)가 실제로 돌아 일반 정리 규칙대로 `forget`과 `prune`을 마쳤을 때만 목록에서 빠진 것으로 보고, 그때 `secretVaultPriorPlainGoneAt`을 적는다. PC가 꺼져 정리가 돌지 않으면 날짜 계산으로 31일이 지나도 그 판은 목록에 남아 있고 경고도 그대로다. `priorPlainExpiresAt`은 정리가 본 그 시각에서 나온다(로컬은 그 시각, 클라우드는 거기에 B2 숨김 수명 30일을 더한 시각, 아직 보지 못했으면 `null`). 엔진은 정리 규칙 밖에서 그 판을 따로 지우거나 이관하지 않으며 노출 범위를 따로 검증하지도 않는다. 예외적으로 옮겨 오기 고정(`movePin`) 같은 별도 보존이 그 판을 잡고 있으면 만료가 더 늦어질 수 있다는 점도 이 경고의 한계다.
   - 비밀 열쇠 금고를 여는 암호 키(`secretVaultKey`)는 **오직 고객의 종이/USB 마스터 복구 코드 1개**에서만 유도한다. 클라우드 쪽, 곧 Google 복구 봉투(`EnvelopeV3`), 솔리오 서버, B2에는 물론이고 `settings.json`, 로그, 오류 메시지에도 복구 코드 평문이나 `secretVaultKey`를 넣지 않는다.
   - **이 PC에만 두는 금고 열쇠 사본과 자동 재봉인(2026-12-05 유호님 승인).** 종이 코드로 금고를 저장하고 설정 저장까지 성공한 뒤에만, 엔진은 그 코드에서 유도한 `secretVaultKey` 하나를 이 PC의 DPAPI 보관소(엔진의 `secretStore`)로 암호화해 `%APPDATA%\SynkWorkBackup\secret-vault-key.bin`에 원자적으로(주인만 읽는 0o600) 둔다. 내용은 `{ version: 1, repositoryId, deviceId, keyId, keyToken, secretVaultKeyBase64 }`이고, `keyToken`은 사본을 새로 쓸 때마다 만들어 설정의 `secretVaultKeyToken`에도 함께 적는 난수다. 설정에서 이 번호가 지워지면 디스크에 남은 사본은 다시 읽히지 않는다. 복구 코드와 `backupWrapKey`는 절대 넣지 않는다. 이 폴더는 엔진 상태 폴더라 어떤 백업에도 담기지 않으며, 같은 PC에 평문 `.env`가 이미 있으므로 클라우드 쪽 위험은 늘지 않는다. 코드를 재발급하면 새 `keyId`의 열쇠로 바뀌고, 설정 저장이 실패하면 사본을 새로 쓰지 않으며, 사본 쓰기만 실패하면 금고는 저장된 채 옛 사본을 지워 어긋남을 남기지 않는다.
   - 봉인한 `.env` · SSH 키 · API 키 파일이 디스크에서 바뀌면 다음 백업이나 채움 직전(`checkSecretVaultStale({ autoReseal: true })`)에 이 사본으로 한 번 다시 봉인한다. 사본은 이 저장소 · 기기 · `lastSecretVault.keyId`와 열쇠 번호 식이 모두 맞을 때만 쓰고, `lastSecretVault.sealedFiles`에 적어 둔 자리(`kind` · `base` · `relPath` · `rootId`, 비밀 아님)로 모든 봉인 파일을 수집과 같은 규칙(링크 · 정션 · 대체 스트림 · 구독 로그인 파일의 경로와 내용 · 크기 · SSH 형식)으로 다시 읽는다. 하나라도 거절되면 전부 지우고 멈추므로 사라진 파일을 금고에서 몰래 빼지 않는다. 재봉인은 진행 중인 백업 · 채움 작업 안에서 돌고, 파일을 더하지 않으므로 전환 기록(`secretVaultExcludedSince` · `secretVaultExcludedIds` · `secretVaultKeysRotatedAt` · `secretVaultPriorPlainGoneAt`)을 건드리지 않는다.
   - **안전한 폴백:** 사본이 없거나 손상되었거나 다른 저장소 · 열쇠의 것일 때, 사용자가 자동 재봉인을 껐을 때(`setSecretVaultAutoReseal(false)`, 설정에서 사본 번호를 먼저 지워 저장한 뒤 사본 파일을 지우고, 잠겨서 지우지 못하면 오류로 알린다. 다시 켜도 종이 코드로 봉인하기 전에는 남은 옛 사본을 쓰지 않는다), 봉인 파일이 사라졌거나 링크 · 폴더로 바뀌었거나 잠겨 읽을 수 없을 때(이미 바뀌어 경고가 뜬 파일이 그 뒤 지워져도 경고는 남는다), 크기 초과나 구독 로그인 내용일 때, r1 ~ r3 구판 기록이라 자리를 모를 때, 업로드나 설정 저장이 실패할 때는 일반 백업을 멈추지 않는다. 비밀 파일은 계속 일반 백업에서 빠지고 기존 `secretVaultStale` 경고가 남으며, 시도했다가 막히거나 실패한 경우는 `lastSecretVaultError`(`auto: true`, 코드 `AUTO_RESEAL_HELD` · `AUTO_RESEAL_REFUSED` · `AUTO_RESEAL_FAILED` 또는 원래 오류 코드)에만 적고 `lastError`는 건드리지 않는다.
3. **금고 저장은 낱개 덮어쓰기가 아니라 restic 스냅샷으로 한다(Fable P1-3).**
   - PC의 쓰기 출입증을 쥔 랜섬웨어가 금고 파일 하나를 쓰레기로 덮어쓰는 공격을 막기 위해, `storeKit`과 동일하게 `restic backup --stdin --stdin-filename synk-secret-vault-<deviceId>.enc --tag secret-vault --tag device:<deviceId> --tag key:<keyId>`로 저장한다. `key:` 꼬리표 덕분에 같은 기기에서 코드를 재발급해도 파일을 열지 않고 목록만으로 주어진 코드의 금고를 고른다(GA20). 엔진 정리는 이 기기의 가장 새 금고 스냅샷과 설정이 가리키는 `lastSecretVault.id`의 금고를 함께 남기고(새 금고를 저장한 뒤 설정 저장이 실패해 둘이 달라져도 일반 백업의 제외와 손님의 코드가 기대는 금고가 지워지지 않게, r5 GA5), 그 밖의 옛 것은 다른 판처럼 정리한다. 기존 30일 B2 숨김 안전망과 스냅샷 이력을 그대로 물려받는다.
4. **기기가 여럿이거나 코드를 재발급해도 충돌하지 않는다(Fable P1-2).**
   - 금고 파일 이름(`synk-secret-vault-<deviceId>.enc`)은 기기만 가리킨다. 같은 기기에서 코드를 재발급해도 이름은 그대로이므로, 어느 코드의 금고인지는 스냅샷의 `key:<keyId>` 꼬리표로 고르고, 연 뒤에는 헤더의 `deviceId`와 `keyId`(2.2절의 `SHA-256("synk-rk1-keyid:" || secretVaultKey)` 앞 16자리 16진수)로 검증한다(r5 GA6). 복구 시 `keyId` 불일치(옛 코드 / 다른 기기 코드)와 GCM 인증 실패(변조)를 명확히 구분한다.
5. **분실 · 도난과 고장 · 교체를 복구 화면과 복원 호출에서 구분한다(Fable P2).**
   - `reason: 'lost_or_stolen'`이면 기본으로 비밀 파일 디스크 쓰기를 차단하고, 메모리에서만 복호화해 **폐기 · 재발급할 SSH 공개키 지문, `~/.ssh/config` 호스트 목록, `.env` 경로 목록**을 반환한다(폐기 체크리스트로 활용). 사용자가 위험을 확인하고 `allowOnLost: true`를 명시한 경우에만 디스크에 쓴다.
6. **기존 Fable D3 경계를 100% 유지한다(Fable P1-7).**
   - `move-apps.json`의 자동 적용(`filter: 'copy'`) 표에는 `\skills` 폴더나 실행 스크립트·훅이 들어갈 수 있는 항목을 추가하지 않는다. 기존 `move-plan.test.cjs`의 D3 보안 단언을 그대로 지킨다.
   - AI 기억, 스킬 참고 사본, 최근 AI 대화 세션, Git 이어 하기는 `movekit` 32MB JSON과 분리된 전용 모듈 `engine/src/continuity.cjs`가 담당하며, 스킬이나 훅이 든 파일은 자동 실행 자리에 쓰지 않고 `따로 둔 것/AI 스킬` 안내 경로로만 복원한다.

---

## 2. 데이터 · 암호화 규격

### 2.1 마스터 복구 코드 (`engine/src/recovery-code.cjs`)

- 원시 엔트로피: `32바이트` (256비트, `crypto.randomBytes(32)`).
- 인코딩: Crockford Base32 (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`).
  - 입력 정규화: 대문자화, 공백·하이픈 제거, `I`/`L` → `1`, `O` → `0` 치환, `U` 등 비허용 문자 거절(Fable P3).
- 구성: 접두사 `SYNK-RK1-` + 데이터 52글자(256비트 + 마지막 4비트 0 패딩) + 체크섬 4글자(20비트 = `SHA-256("SYNK-RK1:" || raw32)`의 앞 20비트). 4글자마다 하이픈 구분.
- 검증: 형식 · 패딩 0비트 · 체크섬을 `crypto.timingSafeEqual`로 상수시간 검증한다. 20비트 체크섬이 오타 대부분(1 - 2^-20)을 복호화 전에 걸러 내고, 드물게 체크섬이 우연히 겹치는 오타는 뒤따르는 `keyId`와 AES-256-GCM 인증 태그 검증이 거절한다(r4 GA6, 고정 충돌 사례는 `recovery-code` 시험에 있다).

### 2.2 키 유도 (HKDF-SHA256)

```text
repoSalt32     = SHA-256("synk-rk1-salt:" + repositoryId)
backupWrapKey  = HKDF-SHA256(ikm=masterKey32, salt=repoSalt32, info="synk-workbackup-v1-backup-envelope", len=32)
secretVaultKey = HKDF-SHA256(ikm=masterKey32, salt=repoSalt32, info="synk-workbackup-v1-secret-vault",    len=32)
keyId          = SHA-256("synk-rk1-keyid:" || secretVaultKey).slice(0, 16 hex)
```

### 2.3 USB 비상 키트와 종이 복구 코드 (`engine/src/recovery-code.cjs`, Fable P2 반영)

- **권장 기본 모드(`mode: 'split'`):**
  - 종이 인쇄물: `recoveryCode` (`SYNK-RK1-...`) + 짧은 저장소 표시(`repositoryId` 앞 8자리, `keyId`)만 인쇄.
  - USB 키트 파일(`synk-recovery-kit.json`): `{ format: 'synk-recovery-kit', version: 1, mode: 'split', createdAt, repositoryId, keyId, envelopeGeneration, wrappedEnvelope }` — **`recoveryCode` 평문을 넣지 않는다.** USB를 주워도 종이 코드 없이는 못 열고, 종이를 주워도 USB(또는 계정 로그인) 없이는 못 연다.
- **일체형 모드(`mode: 'all-in-one'`, 명시 선택 시만):**
  - USB 파일에 `recoveryCode`와 `wrappedEnvelope`를 함께 담되 `warning: 'USB_ALONE_UNLOCKS_ALL'`을 기록하고, 화면에서 「이 USB 파일 하나로 모든 백업과 비밀 열쇠를 열 수 있으므로 분실 시 즉시 분실 신고가 필요합니다」 확인을 받는다.
- **키트 낡음 판정:** 키트의 `envelopeGeneration`은 봉투 v3 최신 세대와, 키트의 `keyId`는 복구 대상으로 선택한 금고의 `keyId`(평상시는 설정의 활성 금고 `lastSecretVault.keyId`, 설정 저장 실패 등으로 최신 스냅샷과 다르면 복구할 금고의 `key:` 꼬리표, r6 GA8)와 각각 대조해 하나라도 다르면 `stale: true`로 안내한다(`isKitStale(kit, envelope, { keyId })`, r5 GA3). 같은 저장소에서 금고 코드만 재발급하면 세대는 그대로여도 `keyId`가 달라지므로, 그 키트로는 새 금고를 열 수 없어 낡은 키트로 본다.
- **`wrappedEnvelope` AAD:** `synk-wrapped-envelope-v1|1|<repositoryId>|<keyId>|<envelopeGeneration>|<createdAt>`.
- **Google 없이 여는 경로의 출처 확인:** `unwrapEnvelope`는 `repositoryId` 일치를 검증하고, 복원 화면은 「Google 계정 대조 없이 외부 키트로 엽니다 — 본인이 만든 키트인지 확인하세요」 확인을 거친다.

### 2.4 비밀 열쇠 금고 (`engine/src/secret-vault.cjs`)

- 암호문 봉투 (`format: 'synk-secret-vault-v1'`):
  - `{ format: 'synk-secret-vault-v1', version: 1, repositoryId, deviceId, keyId, createdAt, itemCount, totalBytes, nonce, tag, ciphertext }`
  - **전체 헤더 AAD 바인딩(Fable P2):** `synk-secret-vault-v1|1|<repositoryId>|<deviceId>|<keyId>|<createdAt>|<itemCount>|<totalBytes>`.
  - 평문 payload (gzip 후 AES-256-GCM 암호화):
    - `{ schema: 1, deviceId, createdAt, entries: [{ kind, pairId?, base, rootId?, relPath, originalPath, size, sha256, mtime, sshFingerprint?, sshHosts?, dataBase64 }] }`.
- **지원 종류(`kind`):** `ssh_private_key`, `ssh_public_key`, `ssh_config`, `ssh_known_hosts`, `env_file`, `api_key_file`.
- **SSH 키 쌍 원자성(Fable P2):** `id_ed25519`와 `id_ed25519.pub`처럼 같은 줄기의 쌍은 동일 `pairId`로 묶고, 복원 시 한쪽이라도 새 PC에 이미 존재하면 **쌍 전체를 건너뛰어** 공개키/개인키 어긋남을 방지한다. 다만 이미 있는 공개키가 링크가 아닌 일반 파일이고 바이트가 금고의 공개키와 똑같으면(앞선 부분 복원이나 따로 보관한 공개키), 공개키는 `skipped_exists`로 두고 비어 있는 개인키만 복원한다. 다른 이유로 한쪽을 보류할 때는 `skipped_pair`와 실제 사유(`reason`)를 함께 남긴다(r4 GD6).
- **`.env` 복원 자리와 동기화 폴더 금지(Fable P1-4):**
  - `base`가 `profile`/`roaming`/`local`/`documents` 밖인 프로젝트 `.env`(예: `D:\Projects\foo\.env`)는 `base: 'mapped'`와 `originalPath`를 함께 기록하고, 새 PC 복원 시 `mapPath`(4.6 경로 매핑 함수)를 거쳐 목적지를 정한다.
  - 목적지가 OneDrive · Google Drive 동기화 폴더 안이거나, 백업 대상에 포함돼 있거나, 상위 폴더가 아예 없으면 **동기화 폴더나 일반 「따로 둔 것」에 절대 쓰지 않고** `skipped_unsafe_target` / `skipped_missing_parent`로 안전하게 건너뛴다.
- **Windows SSH 개인키와 `~/.ssh/config` 소유자 전용 ACL(Fable P1-5, r2 GA4 · GA8 · GA9):**
  - 대상 폴더(연결점 · 심볼릭 링크 사슬 검사 통과) 안에 빈 격리 폴더 `~synk-sv-stage-<hex>`를 먼저 만든다. 비밀 파일(`ssh_private_key`, `ssh_config`, `api_key_file`, `env_file`)이면 **그 안에 파일을 하나도 만들기 전에** Windows에서는 `whoami.exe /user /fo csv /nh`로 얻은 SID로 `%SystemRoot%\System32\icacls.exe <stage> /inheritance:r /grant:r "*<SID>:(OI)(CI)(F)"`를 실행해 종료 코드 `0`을 확인한다(비-Windows는 `chmod 700`). 이 뒤에 `wx`로 만든 파일은 커널이 만드는 순간부터 주인 전용 권한을 물려받으므로, 다른 계정이 미리 읽기 핸들을 열어 둘 틈이 없다.
  - 그 파일에도 `icacls <file> /inheritance:r /grant:r "*<SID>:(R,W)"`(비-Windows는 600)를 걸어 대상 폴더의 권한이 나중에 바뀌어도 흘러들지 않게 한 뒤 내용을 쓰고 `fsync`해 닫는다.
  - 최종 자리에는 하드링크(`fs.link`)로 놓는다. 같은 파일이라 주인 전용 권한이 그대로 따라가고, 대상이 이미 있으면 `EEXIST`로 거절해 절대 덮지 않는다. 격리 폴더는 `finally`에서 통째로 지운다.
  - 하드링크를 못 쓰는 볼륨(`EXDEV` · `ENOSYS` · `EPERM` · `ENOTSUP`)에서는 `rename`도, 대상을 빈 채로 먼저 만드는 방식도 쓰지 않고 `UNSUPPORTED_VOLUME_NO_ACL`로 거절한다. r3부터는 공개키와 `known_hosts`도 예외 없이 이 길로 놓으며, 공개 파일을 대상에 직접 쓰던 분기는 없앴다(8장 GB5 · GB9).
  - **SSH 키 쌍 배치(r2 GA10):** 두 대상이 모두 비어 있는지 먼저 본 뒤 공개키를 먼저, 개인키를 나중에 놓는다. 공개키가 실패하면 개인키는 놓지 않는다. 공개키가 놓인 뒤 개인키가 실패해도 경로 이름으로 지우는 되돌리기는 하지 않는다(그 자리의 파일이 이미 다른 프로그램 것일 수 있다). 대신 `pairs`에 `{ status: 'partial_concurrent', code: 'PAIR_CONCURRENT_CONFLICT', placed, failed }`(그 밖의 실패는 `partial` · `PAIR_PARTIAL_PLACED`)를 그대로 돌려준다.
  - **동기화 폴더(r2 GA11, r3 GA11 · GB3):** 복원과 키트 자리 검사는 호출자가 `syncRoots`를 무엇으로 주든 이 PC가 알려 주는 동기화 폴더(`discoverSyncRoots`: OneDrive 세 환경 변수, `SyncRootManager` 등록, Dropbox `info.json`)를 늘 합쳐 막고, 대상과 뿌리를 모두 실제 이름(`canonicalPath`)으로 풀어 비교한다. 끄는 것은 시험용 `useDefaultSyncRoots: false`뿐이다.
- **분실 · 도난 시 메모리 전용 검사(`inspectSecretVault`):** 디스크에 1바이트도 쓰지 않고 복호화해 `{ sshPublicKeys: [{ relPath, fingerprint }], sshHosts: [...], envFiles: [...], otherFiles: [...] }` 폐기 체크리스트를 반환한다.

---

## 3. 토큰 제외 완전 이어 하기 (`move-apps.json` + `engine/src/continuity.cjs`)

### 3.1 `move-apps.json` 확장 (27개 → 29개, Fable D3 준수)

- `programs`에 아래 2개 추가(2026-12-04 `winget show --scope user` 실측 통과):
  - `Google.Antigravity` (`scope: "user"`)
  - `Google.AntigravityCLI` (`scope: "user"`)
- `reinstall.rs:531`의 프로그램 표 개수 단언(`27` → `29`, `machine` 12개는 불변)을 함께 갱신한다.
- `signIn`에 `Google.Antigravity` 다시 로그인 안내 줄 추가.
- `settings`에는 기존 Fable D3 규칙(`move-plan.test.cjs` 통과 유지)을 깨지 않도록 `\skills` 경로를 넣지 않는다.

### 3.2 전용 연속성 모듈 `engine/src/continuity.cjs`

1. **`.env` 키 이름 체크리스트 (`collectEnvChecklist`, Fable P1-8 반영):**
   - 작업 폴더에서 `.env`, `.env.local`, `.env.production` 등을 찾되(링크/정션/`node_modules`/`.git`/`.tmp` 제외, 최대 200개 파일, 파일당 1MiB 상한), **따옴표(`'` / `"`) 여러 줄 값 상태를 정확히 추적하는 파서**로 줄을 읽는다.
   - 따옴표 밖에서만 `^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]{0,127})\s*=`를 키 이름으로 수집하고, **등호 뒤의 값은 어떤 경우에도 저장하지 않는다(0바이트).**
2. **Claude 프로젝트 기억과 AI 스킬 참고 수집 (`collectAiKnowledge`, Fable P1-6 · P1-7 반영):**
   - **Claude 프로젝트 기억:** `.claude/projects/<encoded>/memory/*.md`를 최대 100개 프로젝트, 프로젝트당 100개 파일, 총 16MiB 상한으로 수집한다(`looksSecret` 검사 통과분만).
   - **프로젝트 폴더 이름 재대응(`remapClaudeProjectDir`):** 옛 PC의 `C--Users-olduser-Documents-app` 꼴 폴더 이름은 `\`와 폴더 이름 속 `-`를 구별하지 못하므로 이름만으로 추측하지 않는다. 수집 때 그 폴더 세션 `.jsonl` 앞줄의 `cwd`(그 폴더 이름으로 다시 인코딩될 때만)를 `originalProjectPath`로 남기고, 새 PC에서는 그 실제 경로를 세그먼트 단위로 `pathMap`이나 옛 홈 → 새 홈에 대응해 새 이름을 만든다. 실제 경로가 없으면 옛 홈 자체만 대응하고, 나머지는 `ambiguous_encoded_path`로 `따로 둔 것/AI 기억/<원래이름>`에 두고 사용자에게 알린다(r2 GA14).
   - **AI 스킬 참고 사본:** `.agents/skills`, `.codex/skills`, `.claude/skills`, `.gemini/antigravity/skills`의 `.md` 문서 중 `looksSecret`를 통과한 파일만 수집하되, Fable D3에 따라 **절대 라이브 실행 자리에 자동 복원하지 않고** `따로 둔 것/AI 스킬` 참고 경로에만 복원하며 `hooks:` 포함 여부는 표시해 준다.
3. **최근 AI 대화 세션 선별 (`planRecentAiSessions`):**
   - 대상: `.claude/projects`, `.codex/sessions`, `.gemini/antigravity/brain`, `.gemini/antigravity/conversations` (해당 폴더가 실제로 존재하는 경우만).
   - **강제 제외:** `AI_LOGIN_FILES`(`.credentials.json`, `auth.json`, `oauth_creds.json`), `.claude.json`, `google_accounts.json`, 캐시/임시/심볼릭 링크.
   - `recentDays`(기본 14일) 이내 수정 파일만 최신순으로 고르며 `maxBytes`(기본 2GiB) 상한에서 자른다.
4. **Git 저장소 가벼운 이어 하기 (`collectGitContinuity`, Fable P2 반영):**
   - 작업 폴더 아래 `.git`이 있는 저장소를 찾아(링크/정션/`node_modules`/`.tmp` 제외), `.git/HEAD`와 `.git/config`를 직접 읽고, git은 늘 `GIT_OPTIONAL_LOCKS=0`과 `-c core.fsmonitor=false -c core.hooksPath=`로 돌린다(사용자 작업의 `index.lock`과 충돌 및 외부 `fsmonitor` 실행 방지). 먼저 `git config --list --null`로 include까지 펼친 유효 설정을 읽어 clean/process 필터(LFS 포함)가 있으면 추적 파일 비교 없이 `ls-files --others`와 `diff-index --cached`만 쓰고 `trackedScanSkipped: 'filters_configured'`를 남긴다. 이런 저장소에서는 스테이지하지 않은 추적 파일 수정이 목록에 오르지 않는다는 한계가 있다(r2 GA3 · GA15).
   - 원격 URL에서 `user:pass@`와 쿼리 문자열 토큰(`?token=…`, `?access_token=…`, `?private_token=…`)을 제거한다.
   - `.tmp`, `node_modules`, `.env*`, 1MiB 초과 파일, 바이너리/비밀 모양 파일을 제외한 미커밋 변경 목록을 요약해, `.tmp` 때문에 통째 백업에서 뺀 저장소도 새 PC에서 `git clone` 뒤 빠르게 이어 갈 수 있게 한다.

---

## 4. 바꿀 파일과 시험 계획

- 신규 소스: `experiences/solo-backup-rust/engine/src/recovery-code.cjs`, `secret-vault.cjs`, `continuity.cjs`
- 수정 소스: `experiences/solo-backup-rust/engine/src/move-apps.json`, `experiences/solo-backup-rust/engine/src/engine.cjs`(금고에 담긴 경로만 빼는 `secretVaultExcludes`와 첫 금고 전 차단), `experiences/solo-backup-rust/src-tauri/src/reinstall.rs`(27 → 29), `experiences/solo-backup-rust/ROADMAP.md`
- 신규 시험: `experiences/solo-backup-rust/engine/tests/recovery-code.test.cjs`, `secret-vault.test.cjs`, `continuity.test.cjs`
- 회귀 시험: `experiences/solo-backup-rust/tests/move-plan.test.cjs`, `experiences/solo-backup-rust/engine/tests/*.test.cjs`, `cargo test --lib reinstall` (Rust 단위 시험)

---

## 5. Fable 5.2 설계 검토 반영표 (2026-12-04)

| 지적 | 등급 | 반영 |
|---|---|---|
| `.env`가 일반 백업에 남아 ZK 위반 | P1 | `secretVaultEnabled: true` 프로필은 일반 restic 백업에 `SECRET_VAULT_EXCLUDES`(`.env`, `.env.*`, `.ssh/*`) 적용 |
| 다중 기기 · 코드 재발급 충돌 | P1 | 금고 이름/헤더에 `deviceId` + `keyId` 포함, 옛 코드/변조/틀린 코드 구분 |
| 금고 낱개 파일 덮어쓰기 위험 | P1 | `restic backup --stdin --tag secret-vault --tag device:<id>` 스냅샷 저장으로 30일 안전망 계승 |
| `.env` 복원 자리 및 동기화 폴더 유출 | P1 | `base: 'mapped'` + `mapPath` 적용, 동기화 폴더 · 없는 상위 폴더에는 쓰지 않고 `skipped_unsafe_target` 반환 |
| `icacls` 사후 경로 TOCTOU · 한국어 Windows · `config` 누락 | P1 | 임시 파일 생성 → `%SystemRoot%\System32\whoami.exe` SID + `icacls.exe` 종료 코드 확인 → 실패 시 임시 파일 삭제 → 원자적 무덮어쓰기 이동; `~/.ssh/config`에도 동일 적용, 호스트 핸들 ACL 교체 가능 인터페이스 분리 |
| Claude 프로젝트 기억 `never` · 버전 정규식 · 경로명 불일치 | P1 | `move-apps.json` 대신 `continuity.cjs`로 분리, `remapClaudeProjectDir`로 사용자/경로 변경 대응 및 미대응 시 `따로 둔 것` 안내 |
| 스킬 복원이 Fable D3 및 `move-plan.test.cjs` 위반 | P1 | `move-apps.json`의 D3 경계 유지, 스킬 문서는 `continuity.cjs`에서 `따로 둔 것/AI 스킬` 참고 사본으로만 복원 |
| `.env` 여러 줄 값에서 키 이름 오탐/유출 | P1 | 따옴표 상태 추적 파서 + `^[A-Za-z_][A-Za-z0-9_]{0,127}$` 엄격 매칭 + 여러 줄 PEM/base64 시험 추가 |
| USB 키트 평문 코드 동봉 위험 · 세대 표시 · 외부 키트 출처 | P2 | 기본 `split` 모드(종이 코드 + USB 래핑봉투 분리), `all-in-one` 명시 경고, `envelopeGeneration` 낡음 판정 |
| AAD 헤더 누락 · `wrappedEnvelope` AAD | P2 | `format|version|repositoryId|deviceId|keyId|createdAt|itemCount|totalBytes` 전부 AAD 바인딩, `wrappedEnvelope` 별도 AAD |
| 분실 · 도난 시 폐기할 키 목록 제공 · SSH 쌍 원자성 | P2 | `inspectSecretVault` 메모리 복호화(공개키 지문 · 호스트 · `.env` 목록), `pairId` 쌍 단위 복원/건너뜀 |
| Git `fsmonitor`/`index.lock`/쿼리 토큰 · `reinstall.rs` 27→29 | P2 | `GIT_OPTIONAL_LOCKS=0` + `-c core.fsmonitor=false` + 쿼리 토큰 제거, `reinstall.rs:531` 29로 갱신 |
| Crockford `I/L/O` 정규화 · 접두사 체크섬 포함 | P3 | 정규화 및 `SYNK-RK1:` 포함 20비트 체크섬 적용 |

## 6. GPT 교차 검수 반영표 (`workbackup-vault-continuity-20261204`, 2026-12-04)

| 번호 | 반영 |
|---|---|
| GA1 | 일반 백업의 금고 제외는 `secretVaultEnabled === true`이고 금고가 실제로 저장됐을 때(`secretVaultSaved` 또는 `lastSecretVault.id`)만 건다. `storeSecretVault`가 저장 뒤 이 표시를 남긴다. |
| GA2 | 금고에 넣은 지정 비밀 파일 경로(`secretVaultPaths`)를 정규화해 `--iexclude`로 함께 뺀다. 빈 값, 상대 경로, 드라이브 뿌리, 무늬 문자는 버린다. |
| GA3 | `secretVaultPriorPlainWarning`이 금고 전 일반 스냅샷의 노출을 알리고 기존 비밀키 교체를 권한다(1장 2). |
| GA4 | 비밀 파일은 빈 임시 파일에 소유자 전용 ACL(또는 600)을 먼저 건 뒤에만 내용을 쓴다. 쓰기 전 `lstat`으로 링크가 아닌 빈 파일인지 다시 보고 `O_NOFOLLOW`로 연다. |
| GA5 | 하드링크를 못 쓰는 볼륨에서도 `rename`하지 않는다. 대상 자체를 `wx`로 만들고(있으면 `EXISTS`), 빈 채로 ACL을 건 뒤 쓴다. 실패하면 이번에 만든 대상만 지운다. |
| GA6 | 쌍 롤백은 배치 때 기록한 `(dev, ino, size)`와 내용 SHA-256이 그대로일 때만 지운다. 바뀌었거나 지우지 못하면 `rollbackFailed: true`, `PAIR_PARTIAL_ROLLBACK_FAILED`로 남긴다. |
| GA7 | `syncRoots`를 생략하면 `defaultSyncRoots(env)`가 `OneDrive`, `OneDriveCommercial`, `OneDriveConsumer`를 막는다. 명시한 `[]`는 빈 목록이다. |
| GA8 | `within`이 `..팀`처럼 두 점으로 시작하는 하위 폴더를 안쪽으로 본다. |
| GA9 | 프로필 아래에서 새 폴더를 만드는 것은 SSH 파일의 `~/.ssh`뿐이다. `.env`와 API 키 파일은 상위 폴더가 없으면 `skipped_missing_parent`. |
| GA10 | 키트 봉투는 `parseEnvelopeV3`와 같은 수준으로 검사해 자격 증명 없는 껍데기를 감싸지도 열지도 않는다. |
| GA11 | 최근 세션 선별은 비밀 이름 파일과, 내용이 비밀 모양인 기억 · 2MiB 이하 문서/JSON을 빼고 `excludedSecrets`로 센다. |
| GA12 | 기억 · 스킬 · 세션 · 작업 폴더 수집 모두 시작 폴더부터 대상까지 모든 단계가 링크나 정션이 아닐 때만 읽는다. |
| GA13 | `.env` 키 이름 해석이 세 따옴표 모두에서 백슬래시 이스케이프를 따른다. |
| GA14 | Git 설정 값은 따옴표 밖 주석을 떼고 따옴표와 이스케이프를 푼 뒤 URL 정리에 넘긴다. |
| GA15 | `pathMap`은 정확히 같은 폴더만, 옛 홈은 홈 자체나 알려진 하위 폴더가 뒤따를 때만 대응한다. 나머지는 `따로 둔 것`으로 간다. |
| GA16 | worktree의 `commondir`이 가리키는 공통 `config`에서도 원격을 읽는다. |
| GA17 | 저장소 안의 서브모듈과 중첩 저장소도 `maxRepos` 안에서 따로 찾는다. |
| GA18 | 상태 두 열 중 어느 쪽이든 `R`/`C`이면 원래 이름 토큰을 소비한다. |
| GA19 | `git status`는 fsmonitor, 훅, 외부 diff, 속성 파일, LFS와 저장소가 이름 붙인 모든 필터의 clean/smudge/process를 빈 값으로 덮어 외부 프로세스 없이 돈다. `-c` 키로 안전히 쓸 수 없는 필터 이름이면 git을 돌리지 않는다. |
| GA20 | 금고 스냅샷 꼬리표에 `key:<keyId>`를 더하고 엔진의 알려진 꼬리표가 이를 인식한다. |
| GA21 | 시험이 실제 `retain()`을 불러 이 기기의 가장 새 금고는 남고 옛 금고만 정리되는지 확인한다(보존 줄을 빼면 실패). |
| GA22 | 금고 수집에서 한 파일의 읽기 실패는 그 항목의 `rejected`(오류 코드 포함)로만 남고 나머지는 계속 읽는다. |

## 7. GPT 2차 재검수 반영표 (`workbackup-vault-continuity-20261204-r2`, 2026-12-04)

| 번호 | 반영 |
|---|---|
| GA1 | 금고를 켰는데 검증된 금고가 없으면 일반 백업이 `SECRET_VAULT_NOT_SEALED`로 멈춘다(`assertBackupReady` · `secretVaultArgs`). |
| GA2 · GA5 · GA6 | 제외 경로는 `storeSecretVault`가 봉인한 금고를 다시 열어 그 안의 `originalPath`에서만 적는다. 빈 금고는 `EMPTY_VAULT`. 일반 백업은 무늬 대신 그 정확한 경로만 뺀다. |
| GA3 · GA15 | 저장소마다 `git config --list --null`(fsmonitor · 훅 끔)로 include까지 펼친 설정을 읽는다. clean/process 필터가 하나라도 있으면(LFS 포함) 추적 파일 비교를 하지 않고 `ls-files --others`와 `diff-index --cached`만 쓰며 `trackedScanSkipped: 'filters_configured'`를 남긴다. 필터가 없을 때만 `git status`를 돈다. |
| GA4 · GA8 · GA9 | 주인 전용 상속 권한을 먼저 건 격리 폴더 안에서 파일을 만들고 하드링크로 놓는다. 하드링크가 안 되는 볼륨에서 비밀 파일은 `UNSUPPORTED_VOLUME_NO_ACL`, 비밀이 아닌 파일만 `wx` 직접 쓰기. 대상을 빈 채로 만들거나 이름으로 지우는 코드는 없다. |
| GA7 | 경고가 `keysRotated`와 `priorSnapshotsRemain` · `priorPlainExpiresAt`을 따로 돌려주고, 열쇠를 바꿔도 남은 판의 경고는 만료 전에 거두지 않는다(1장 2). |
| GA10 | 쌍은 공개키 먼저, 개인키 나중. 이름으로 지우는 되돌리기를 없애고 `partial_concurrent` · `PAIR_CONCURRENT_CONFLICT`로 정직하게 알린다. |
| GA11 | `syncRoots`를 넘겨도 `defaultSyncRoots(env)`를 늘 합친다(시험만 `useDefaultSyncRoots: false`). |
| GA12 | 최근 세션의 기억 · 문서 · JSON · JSONL · YAML · TOML 따위는 크기와 무관하게 64KiB 조각(앞 조각 끝 1KiB 겹침)으로 끝까지 읽어 비밀 모양이 있으면 뺀다. 크기 상한으로 잘릴 파일은 읽지 않는다. 이를 위해 `move-apps.cjs` `looksSecret`의 주소 속 비밀번호 무늬가 긴 글자 줄(대화 기록의 base64 그림)에서 제곱 시간으로 느려지던 것을 스킴 길이 상한(32자)으로 고쳐, 64KiB 조각 하나를 10ms 안에 본다. |
| GA13 | 원격 URL은 앞뒤 공백과 따옴표(`\"` 포함)를 먼저 벗기고, `URL()`이 못 읽는 문자열도 `user:pass@`와 토큰 쿼리를 무늬로 지운다. 그래도 비밀 모양이면 URL 없이 `redacted: true`로만 남긴다. |
| GA14 | Claude 프로젝트 폴더의 세션 `.jsonl` 앞줄 `cwd` 중 그 폴더 이름으로 다시 인코딩되는 것만 `originalProjectPath`로 기록하고, 그 실제 경로를 세그먼트 단위로 대응한다. 실제 경로가 없으면 옛 홈 자체만 대응하고 나머지는 `ambiguous_encoded_path`로 따로 둔다. |

## 8. Fable 5.2 구조 설계 검토 및 3차 검수 반영표 (2026-12-04)

GPT 3차 검수(`workbackup-vault-continuity-20261204-r3`, 묶음 A의 GA1~GA14와 잘린 묶음 B의 GB1~GB10)를 Fable 5.2가 네 축(금고 봉인 일치, 엔진 연동, 복원과 동기화 폴더, 이어 하기)으로 구조 검토했고, 그 확정안을 그대로 구현했다. 축마다 Fable이 「그대로 하면 r4에서 새 P1이 된다」고 짚은 네 곳은 제안안 대신 Fable 안을 따랐다.

- **축 1 (봉인 일치):** 바뀐 금고 파일 때문에 백업을 멈추지 않는다. 재봉인에는 종이 코드가 필요하므로, 멈추면 `.env` 한 줄 수정으로 업무 파일 자동 백업 전체가 서고, 1MiB를 넘긴 파일은 영구 정지가 된다.
- **축 2 (이전 일반 판 만료):** 「정리 후 30일」 같은 시계 계산을 하지 않는다. 클라우드 정리는 `prune --max-repack-size 0`이라 일부만 쓰이는 팩 속 조각이 기한 없이 남을 수 있다.
- **축 3 (동기화 폴더):** 글자 비교 대신 `fs.realpath.native`로 푼 실제 이름끼리 비교한다. `ONEDRI~1` 같은 8.3 짧은 이름은 `lstat`과 `fs.realpath`를 모두 지나간다(이 PC에서 `DOCUME~1 → Documents`, `subst` 드라이브 → 원래 폴더를 확인).
- **축 4 (`.env` 방언):** 파서 하나를 고르지 않고 Node 규칙과 이스케이프 규칙을 둘 다 돌려 교집합만 이름으로 낸다.

| 번호 | 지적 | 반영 | 회귀 시험 |
|---|---|---|---|
| GB1 | 수집 뒤 바뀐 키를 옛 바이트로 봉인하고 그 경로를 제외 | `storeSecretVault`가 복호화 재검증 뒤, 업로드 직전에 금고 속 모든 `originalPath`를 링크를 따르지 않고 다시 읽어 SHA-256을 대조한다. 사라짐, 링크나 폴더로 바뀜, 바이트 다름은 `VAULT_SOURCE_CHANGED`로 거절하고 업로드도 설정 기록도 하지 않는다. 성공하면 `lastSecretVault.sealedFiles`(경로, sha256, 크기)를 남기고 `secretVaultStale` · `secretVaultMissing`을 비운다. | `secret-vault` 「r3 GB1」 |
| GB2 | 호출자가 다른 저장소 번호를 주면 그 번호로 봉인 | 봉인 기준은 엔진의 `config.repositoryId`다. 다른 번호를 넘기면 암호화 전에 `REPO_MISMATCH`. 엔진에 `storeSecretVault()` 메서드를 두고 `operation('vault')` 안에서만 돌려 진행 중인 백업이나 설정 저장과 겹치지 않으며, 복구 전용 · 읽기 전용 연결은 `NOT_BACKUP`으로 거절한다. 금고 작업의 실패는 백업 실패(`lastError`)가 아니라 `lastSecretVaultError`로 따로 남는다. 작업이 없는 시험용 대역은 같은 본문(`storeSecretVaultBody`)을 직접 돈다. | 「r3 GB2 · Fable 축 1-5」 |
| GA2 | 봉인 뒤 바뀐 `.env`가 일반 판에서도 빠져 새 키가 어디에도 없음 | 백업과 채움 직전에 `checkSecretVaultStale()`이 `sealedFiles`를 디스크와 대조한다. 지워진 파일은 허용(금고에 있음), 링크 · 폴더로 바뀐 파일과 바이트가 다른 파일은 `paths`(변경), `EACCES` · `EBUSY` 같은 읽기 오류는 `unreadable`(확인 못 함)로 따로 둔다. `sealedFiles`가 없는 r1~r3 설정은 전부 변경으로 본다. 백업은 멈추지 않고 그 경로를 계속 빼며, `getState().secretVaultStale = { paths, unreadable, since }`와 백업 경고 「…다시 저장해 주세요」로 재봉인을 권한다. 재봉인 전의 새 내용이 어느 백업에도 없다는 점은 9장 한계 1이다. | 「r3 GA2 · Fable 축 1」 |
| GA1 | 채움 백업이 섀도 경로로 읽어 금고 제외와 어긋남 | 채움 대상에서 금고 파일과 같은 항목은 건너뛰고(`skippedVault`), restic에는 원래 경로 제외와 함께 `linked(roots, p)`로 섀도 경로로 옮긴 제외(`secretVaultArgsForRoots`)를 넘긴다. 읽지 못한 항목이 폴더여도 그 아래 `.env`가 들어가지 않는다. 남은 개수에서 건너뛴 수를 빼 「담지 못했습니다」가 남지 않게 했다. | 「r3 GA1」 |
| GA3 | 정리가 설정이 가리키는 금고를 지울 수 있음 | `retain()`은 가장 새 금고와 `lastSecretVault.id`가 가리키는 금고를 둘 다 지킨다. 가리키는 금고가 목록에 없으면 `secretVaultMissing = { id, detectedAt }`을 세우고 경고하며, 다시 보이면 지운다. 대량 변경 멈춤 중에도 목록을 읽어 이 표시를 갱신한다. | 「r3 GA3」 |
| GA4 · GB7 | 첫 제외 백업이 실패해도 전환 시각이 저장되고, 31일 뒤 「지워졌다」로 표시 | `secretVaultArgs()`는 설정을 고치지 않는 순수 함수다. 전환 시각은 제외가 적용된 스냅샷이 부분 판이든 완료판이든 태그와 목록으로 확인된 **뒤에** 그 스냅샷의 `{ id, time }`으로 적는다(`secretVaultExcludedSince` · `secretVaultExcludedSnapshot`). 실패한 실행은 아무것도 적지 않는다. 「이전 일반 판 없음」은 시계가 아니라 정리가 본 것으로만 적는다(`secretVaultPriorPlainGoneAt`): `retain()`이 목록을 읽은 직후(대량 멈춤과 빈 목록의 이른 반환보다 앞) 전환 스냅샷보다 이른 이 기기의 일반 판(금고 · 꾸러미 · 목록 판 제외)이 0개일 때, 또는 남은 그 판을 `forget`과 `prune`이 모두 마쳤을 때다. (r4에서 로컬도 사라졌다고 말하지 않게 바뀌었다. 8.1절 GC11 참고.) 클라우드는 「지워졌습니다」 대신 「목록에서 빠졌지만 클라우드 저장소 조각에는 더 남을 수 있습니다. 지금 쓰는 SSH 열쇠와 API 키를 새로 발급해 바꾸는 것이 확실한 조치입니다」라고 말한다. 클라우드 경고는 열쇠 교체 표시가 있고 목록에서 빠진 지 30일이 지나야 걷히며, 열쇠를 안 바꾸면 끝까지 남는다. | 「GA7」(갱신), 「r3 GA4 · Fable 축 2」, 「r3 GA4 · GB7」 두 건 |
| GA5 | 금고 준비 검사가 표본 복구 · 일시정지 · 재개까지 막음 | `assertBackupReady()`에서 빼고, 새 백업을 만드는 `protectNow` · `backupWithCheckpoint` · `backupBody` · `fillBody`에서만 부른다. | 「r3 GA5」 |
| GA12 | 새 USB 키트(`synk-recovery-kit`)를 기존 가져오기가 거절 | `importRecoveryKit`이 형식을 보고 키트를 받는다. 기존 설정 확인을 복호화보다 먼저 하고, 클라우드 프로필만 받으며, 코드가 없으면 `RECOVERY_CODE_REQUIRED`. 입력 코드 · 정규화 코드 · 한 장 키트 속 코드 · 봉투의 비밀번호와 읽기 키를 모두 `transientSecrets`에 넣어 어떤 메시지에도 남기지 않고, 설정 파일에는 코드를 쓰지 않는다. 호출자의 `credentials`와 `readOnly`는 무시하고 봉투의 읽기 키로 늘 복구 전용 연결을 만든다. 본문은 `importRepository`와 공유하는 `importCustomerRepositoryBody`로 빼서 작업이 겹치지 않는다. B2가 401 · 인증 실패를 내면 `STALE_RECOVERY_KIT`. | 「r3 GA12」 |
| GB4 | 구독 로그인 파일이 이름만 바꾸면 금고에 들어감 | 경로 무늬(`.codex*/auth.json`, `.claude*/.credentials.json`, `.credentials.json`, `.gemini*/oauth_creds.json` · `google_accounts.json`, `CODEX_HOME/auth.json`)와 JSON 내용(`claudeAiOauth`, `auth_mode: 'chatgpt'`나 `tokens`, Google OAuth 기록, `google_accounts.json` 구조)으로 이중 차단한다. 복원 때도 같은 검사로 옛 금고의 로그인 파일을 놓지 않는다. 일반 백업도 `CODEX_HOME`이 있으면 그 `auth.json`을 정확한 경로로 뺀다(`aiLoginExcludes`). | 「r3 GB4」 |
| GB5 · GB9 | 비밀을 공개 파일로 분류하면 주인 전용 권한 없이 복원 · 공개 파일 직접 쓰기의 잔해 | 금고의 모든 파일을 주인 전용으로 놓고 공개 파일 분기를 없앴다. 수집 때 공개키와 `known_hosts`는 빈 줄과 주석을 뺀 모든 줄이 키 종류와 블롭이 맞는 OpenSSH 형식이어야 하고, 키를 빼고 남은 글에 `-----BEGIN`이나 비밀 모양이 없어야 한다(`bad_public_key` · `bad_known_hosts`). | 「r3 GB5」, 「GA4 · GA9 · r3 GB5 · GB9」(갱신), 「restore」(공개 파일도 주인 전용) |
| GB8 | `fsync` 실패를 버리고 배치 | `EINVAL` · `ENOTSUP`(동기화 미지원)만 넘기고 `EIO` · `ENOSPC` 같은 오류는 배치 실패로 전한다. 대상에는 아무것도 남지 않는다. | 「r3 GB8」 |
| GB3 · GA11 | 상위 폴더 바꿔치기, 짧은 이름과 미러 폴더 | `canonicalPath`(존재하는 가장 긴 조상을 `fs.realpath.native`로 풀고 나머지를 이어 붙임)로 대상과 모든 뿌리를 풀어 쓴 이름과 실제 이름 양쪽으로 비교한다. 배치는 쓰기 전에 대상 폴더의 실제 이름이 뿌리 밖인지와 `(dev, ino)`를 보고, 격리 폴더를 만든 뒤 그 폴더와 대상 폴더의 `(dev, ino)`와 실제 경로를 다시 확인한다. 놓은 뒤에는 `realpath.native(target)`이 기대한 실제 경로이고 뿌리 밖인지 보고, 다르면 이름으로 지우지 않고 `PLACED_ELSEWHERE`로 알린다. 기본 동기화 뿌리에 `HKLM\…\Explorer\SyncRootManager`의 `UserSyncRoots`(5초 제한 `reg.exe`)와 Dropbox `info.json`을 더했고, 시험은 `regQuery` · `readFile` 주입으로 한다. | 「r3 GB3」(정션 · `DOCUME~1` · `subst` · `PLACED_ELSEWHERE`), `recovery-code` 「r3 GA11」 두 건, 「r3 GB3: canonicalPath」 |
| GA13 | 역슬래시로 끝나는 따옴표 경로 뒤의 키가 빠짐 | `parseEnvKeys`가 Node 규칙(이스케이프 없음, 그 줄에서 안 닫히면 뒤쪽 같은 따옴표까지)과 이스케이프 규칙으로 각각 읽어 둘 다 키인 이름만 `keys`로 낸다. 한쪽에서만 키인 이름은 내지 않고 `uncertainKeys` 개수와 `dialectConflict: true`로만 알린다. 파일 끝까지 안 닫힌 따옴표는 그 줄에서 닫아 뒤의 키를 삼키지 않는다. 체크리스트도 같은 표시를 담는다. | `continuity` 「r3 GA13」(Node `util.parseEnv`와 대조) |
| GA6 · GB6 | 저장소 안의 `git.exe`가 먼저 실행될 수 있음 · 시험 git이 상속한 `GIT_DIR`로 실제 저장소를 건드림 | `resolveGitBinary`가 PATH의 절대 경로 항목(빈 항목, `.`, 상대 경로 제외)과 Windows 표준 설치 자리에서 `git.exe`를 찾고, 없으면 실행하지 않고 `statusError: 'GIT_NOT_FOUND'`. 실행은 고정 작업 폴더(임시 폴더)에서 `-C <저장소>`로 하고, `cleanGitEnv`가 `GIT_*`를 모두 지운 뒤 `GIT_OPTIONAL_LOCKS=0`과 `GIT_TERMINAL_PROMPT=0`만 넣는다. 시험의 git과 제품 실행기(`makeRunGit`)가 같은 함수를 쓰고, 시험은 빈 전역 설정 두 값만 더한다. | 「r3 GA6」, 「r3 GB6 (real git)」 |
| GA7 | 서브모듈 안에만 있는 필터가 상위 `git status` 중에 실행 | `status`와 `diff-index` 모두 `--ignore-submodules=all`. 서브모듈은 따로 찾은 자기 항목에서 자기 설정으로 검사한다. | 「r3 GA7 (real git)」 |
| GA8 | 역슬래시로 이어진 원격 URL의 첫 줄만 정리 | 원격은 이미 읽는 `git config --list --null` 출력에서 `remote.*.url`을 꺼내 쓴다(`remotesFromConfigNull`). 파일로 읽는 `readGitMeta`도 `gitLine` 규칙으로 이어진 줄을 하나의 값으로 합치고, 닫지 못한 따옴표 같은 이해 못 한 값은 URL 없이 `redacted: true`로만 남긴다. | 「r3 GA8」 |
| GA9 · GA10 | 확장자 밖 파일(`.jsonc`) 미검사 · 64KiB 경계를 넘는 긴 JWT 누락 | 최근 세션의 모든 후보를 확장자와 무관하게 끝까지 읽는다. 조각은 128KiB, 겹침은 32KiB이고, 그보다 긴 단일 토큰은 9장 한계로 둔다. | 「r3 GA9 · GA10」(31KiB JWT가 128KiB 경계를 4KiB 앞에서 넘는 경우, r2 조각으로는 놓치는 것도 확인) |
| GA14 · GB10 | 미추적 15만 개 펼침의 `RangeError` · 필터 대조 시험의 공백 경로 | 펼침 대신 반복문으로 쌓는다. 필터 대조 시험은 저장소 기준 상대 경로(`../../mark.js`)로 스크립트를 부른다. | 「r3 GA14」, 「GA15 (real git)」(갱신) |

새 회귀 시험은 고치기 전 모듈로 돌리면 모두 실패하고 고친 모듈에서 통과하는 것을 확인했다(이어 하기와 복구 코드 모듈은 옛 파일로 바꿔 직접 돌려 봄).

**유호님 승인과 구현(2026-12-05):** Fable이 권한 안, 곧 금고 열쇠를 이 PC의 DPAPI 보관소(엔진의 기존 `secretStore`)에 두어 `.env`가 바뀌면 코드 없이 자동으로 다시 봉인하는 안을 유호님이 승인하셨다. 1장 경계 2의 「이 PC에만 두는 금고 열쇠 사본과 자동 재봉인」과 「안전한 폴백」대로 구현했다(`secret-vault.cjs`의 `resolveVaultKey` · `recollectSealedEntries` · `readVaultKeyFile` · `writeVaultKeyFile`, `engine.cjs`의 `checkSecretVaultStale({ autoReseal })` · `autoResealSecretVault` · `setSecretVaultAutoReseal`). 시험은 `engine/tests/secret-vault.test.cjs`의 「자동 재봉인」 묶음(성공, 코드 재발급과 설정 저장 실패, 폴백 1 ~ 7, 열쇠로 봉인 · 열기, 재수집)과, 자동 재봉인을 끈 상태로 바꾼 「r3 GA2」, 채움 직전 재봉인을 더한 「r3 GA1」(Windows)에 있다. 클라우드에는 여전히 복구 코드와 `secretVaultKey`가 없다.

### 8.1 GPT 4차 검수 반영표 (r4, 2026-12-04)

`workbackup-vault-continuity-20261204-r4`의 P1 33건과 핵심 P2를 모두 고쳤다. 아래 표의 시험 이름은 `engine/tests`의 회귀 시험이다.

| 번호 | 반영 | 회귀 시험 |
|---|---|---|
| GA1 · GC8 | 새 경로를 봉인하면 전환 시점을 다시 잡는다(1장 2) | `secret-vault` 「r4 GC8 · GA1」 |
| GA2 · GC11 | `secretVaultPrunePending`으로 `forget` 뒤 `prune` 실패를 기억하고, `prune` 성공 뒤에만 「목록에서 빠짐」을 적는다. 로컬도 `packResiduePossible: true` | 「r4 GC11 · GA2 · GG4」, 「GA7」 갱신 |
| GA3 · GC1 | 구독 로그인 보장 범위를 경로별로 정확히 적었다(1장 1). 채움은 로그인 파일을 목록에 넣지 않고 `CODEX_HOME/auth.json`의 섀도 경로도 뺀다 | 「r4 GC1」, 「r3 GA1」 갱신 |
| GA4 | Google 없이 복구하려면 기본 분리형은 종이 코드와 USB 키트가 모두 필요하고, USB만으로 되는 것은 일체형뿐이다(ROADMAP 8번) | 문서 |
| GA5 · GA6 | `keyId` 식을 2.2절로 통일하고, 체크섬의 오타 거절 범위를 정확히 적었다 | `recovery-code` 「a mistyped character…」 |
| GB1 | `.env` 키 이름은 Node, 이스케이프 규칙, npm `dotenv`의 실제 규칙 세 방언이 모두 키로 읽은 것만 낸다 | `continuity` 「r4 GB1」 |
| GB2 | 삭제 항목은 작업 트리 파일을 열지 않고, 그 밖의 항목은 상위 폴더 사슬에 링크가 없을 때만 읽는다 | 「r4 GB2」 |
| GB3 | `status`는 시스템 설정을 끄고 전역 설정을 빈 값(Windows `NUL`, 그 밖 `/dev/null`, 실제 Git 2.56에서 확인)으로 두며 LFS 필터를 비운 채 돈다. 전역 무시 파일만 먼저 읽은 설정에서 넘긴다 | 「r4 GB3 (real git)」 |
| GB4 · GB5 | 스테이징 목록은 `diff --cached --name-status -z`로 읽어 첫 커밋 전에도 되고, 필터 없는 경로에서도 `status` 결과에 합쳐 부모에 스테이징된 서브모듈 커밋(`submodule: true`)을 남긴다 | 「r4 GB4」, 「r4 GB5 (real git)」 |
| GB6 | 표본 세션에서 같은 이름으로 인코딩되는 서로 다른 `cwd`가 나오면 자동 대응하지 않는다 | 「r4 GB6」 |
| GB7 | SCP 주소의 `:` 뒤 `@`는 경로로 보존한다 | 「r4 GB7」 |
| GB8 · GB9 · GB10 | 세션 크기는 같은 핸들로 읽은 뒤의 크기로 세어 `maxBytes`를 넘지 않고, 프로젝트의 `memory` 폴더는 세션에서 빼며, 순회 한도에 걸리면 `truncated`를 알린다 | 「r4 GB8」, 「GA11」 갱신, 「r4 GB10」 |
| GC2 · GC3 · GC4 | 금고 제외를 임시 `--exclude-file`로 넘긴다. `subst` · 실제 대소문자 · 원본 폴더 기준 경로를 모두 적고, 대소문자 구분 폴더의 `.ENV`는 남기며, 200개 × 181자도 명령줄 한도와 무관하다 | 「r4 GC2」, 「r4 GC3」, 「r4 GC4」 |
| GC5 | 금고 저장도 일반 백업과 같은 쓰기 보류(`assertBackupReady`)를 거친다 | 「r4 GC5」 |
| GC6 · GC7 | `parseKit`이 솔리오 복구 키트를 알아보고, USB 키트는 금고 스냅샷만 있어도 복구 전용으로 연결한다. 복구 코드는 `credentials.recoveryCode`로도 받는다 | 「r4 GC6 · GC7」 |
| GC9 · GC10 | 미완료 이전 판으로도 마지막 일반 판 시각을 잡고, 다시 나타난 이전 판은 「빠짐」 기록을 지운다 | 「r4 GC9 · GC10」 |
| GC12 · GC13 | URL 자격 증명 검사를 스킴 길이 제한 없는 선형 함수(`hasUrlCredential`)로 바꾸고, Antigravity는 `google antigravity` 이름으로만 맞춘다 | `move-plan` 회귀, 직접 대조 |
| GD1 · GD2 | 동기화 폴더 레지스트리를 Windows PowerShell의 .NET API로 유니코드 그대로 읽고, REG_SZ의 `%`는 글자로 둔다 | `recovery-code` 「r4 GD1 · GD2」 |
| GD3 ~ GD9 | 금고 저장 직전 로그인 파일 재검사, 로그아웃 Gemini 캐시, `readOnly` 독립 검사, 공개키가 이미 있는 쌍의 재시도, `.SSH` 폴더, 들여쓴 `known_hosts`, 설정 저장 실패 시 메모리 되돌리기 | 「r4 GD3」 ~ 「r4 GD7」, 「r4 GD5 · GD9」 |

시험 지적(GE1~GE9, GF1 · GF3 · GF4 · GF7 · GF8, GG1~GG5)도 함께 정리했다. 시험의 git은 `resolveGitBinary`로 찾고, 복구 코드 시험은 무작위 대신 고정 입력과 고정 v1 벡터를 쓰며, `subst`는 한 번만 풀고, 가짜 restic은 태그를 바꾸면 새 ID를 준다.

## 9. 명시적 설계 한계

1. 금고에 든 파일이 바뀌면 다음 백업이나 채움 직전에 이 PC의 DPAPI 금고 열쇠 사본으로 자동 재봉인한다(2026-12-05 유호님 승인, 1장 경계 2). 다만 사본이 없을 때(이 기능 전에 저장한 금고, 다른 PC, 사본 쓰기 실패), 자동 재봉인을 껐을 때, 봉인 파일이 사라졌거나 링크 · 폴더로 바뀌었거나 잠겼을 때, 크기 초과일 때, 업로드가 실패할 때는 다시 봉인하기 전까지 새 내용이 어느 백업에도 없다. 그때는 종이 코드로 다시 봉인해야 하며, 상태(`secretVaultStale`, `lastSecretVaultError`)와 경고로 알린다. 한 번 종이 코드로 다시 봉인하면 사본이 생겨 그 뒤로는 자동으로 이어진다.
2. 대조와 restic 읽기 사이에 파일이 바뀌면 다음 백업 회차에 감지된다(한 회차 지연).
3. 정리 뒤에도 금고 이전 판의 조각이 일부만 쓰이는 팩 안에 남을 수 있다. 클라우드는 `prune --max-repack-size 0`이라 기한이 없고, 로컬도 restic 기본 `prune`의 미사용 허용치(5%) 안이면 남는다. 그래서 둘 다 `packResiduePossible: true`로 알리고 확실한 조치는 열쇠 교체뿐이라고 안내한다(r4 GC11). 같은 저장소의 다른 기기 판은 이 기기가 정리하지 않는다.
4. Node `fs`에는 핸들 기준 생성과 링크가 없어, 같은 사용자나 관리자 프로세스가 검사와 쓰기 사이에 상위 폴더를 바꿔치기하는 경합은 엔진 층에서 막지 않는다. 그런 프로세스는 복원된 파일을 어차피 직접 읽을 수 있어 위협 모델 밖이다. 엔진은 쓰기 전과 놓은 뒤 두 번 확인하고 어긋나면 `PLACED_ELSEWHERE`로 알리며, 원자적 배치는 Tauri Rust 호스트의 `placeOwnerOnlyFile` 훅 몫이다.
5. 동기화 폴더 감지는 OneDrive 환경 변수, `SyncRootManager`, Dropbox `info.json`, 프로필 안의 흔한 이름까지다. Google Drive 미러링을 포함해 그 밖의 도구가 쓰는 임의 폴더는 호스트가 `syncRoots`로 넘기는 계약이다.
6. 하드링크가 안 되는 드라이브(FAT, exFAT, 일부 네트워크 드라이브)에는 금고 파일을 공개키까지 포함해 놓지 않는다.
7. `.env` 방언(Node, dotenv, 셸, compose)이 갈리는 따옴표 구간의 키 이름은 내지 않고 개수만 알린다. 예를 들어 `DIR="C:\foo\"` 뒤쪽에 다른 큰따옴표가 있으면 그 사이의 이름은 「확인 못 한 이름」으로만 나온다. 셸 전용 문법(heredoc, `$'…'`)은 읽지 않는다.
8. 비밀 모양 검사는 UTF-8 글 기준이다. UTF-16, 압축, 인코딩된 내용, 32KiB를 넘는 단일 토큰(HTTP 머리말 한도를 넘어 실제 자격 증명으로 쓰이지 않는다), 알려진 모양이 아닌 자유 글 비밀은 잡지 못한다. 2GiB 상한까지 읽으면 수십 초가 걸릴 수 있다.
9. 일반 백업의 구독 로그인 제외는 이름 기준(`AI_LOGIN_FILES`)에 `CODEX_HOME/auth.json`의 정확한 경로를 더한 것이다. 내용으로 막는 것은 금고와 이어 하기뿐이라, 사용자가 이름과 자리를 바꿔 일반 백업 폴더에 복사해 둔 로그인 파일은 일반 백업에 들어갈 수 있다. 또 Tauri 호스트(`src-tauri/src/worker.rs`)가 작업 프로세스에 `CODEX_HOME`을 넘기는 일은 호스트 연동 후속 작업이라, 그 전까지 엔진은 기본 자리가 아닌 Codex 프로필을 모른다(r4 GA3 · GC1).
12. 금고 제외 파일은 restic의 `--exclude-file` 규칙을 따른다. 줄 앞뒤 공백을 지우고 `$` 변수를 펼치므로 `$`와 끝 공백은 글로브 묶음(`[$]`, `[ ]`)으로 적고, `#`나 `!`로 시작하게 되는 경로는 적지 않는다(드라이브 문자나 `/`로 시작하는 절대 경로라 실제로는 생기지 않는다).
13. `git status`는 전역 설정 없이 돌기 때문에 전역 설정의 `safe.directory`와 같은 다른 값은 쓰지 않는다. 소유자가 다른 저장소는 `statusError`로 알린다. 전역 무시 파일(`core.excludesFile`)만 먼저 읽은 설정에서 넘긴다.
14. 동기화 폴더 레지스트리는 Windows PowerShell(5초 제한)로 읽는다. PowerShell이 막힌 PC에서는 레지스트리 등록 동기화 폴더를 찾지 못하고, OneDrive 환경 변수와 Dropbox `info.json`만 남는다.
10. 채움 백업의 섀도 경로 제외는 호스트가 넘기는 드라이브 문자 형식의 링크 뿌리(`C:\…`)를 전제로 한다. `\\?\GLOBALROOT\…` 같은 장치 경로는 제외 무늬로 만들 수 없어 받지 않는다(지금도 `FILL_INPUT`으로 거절).
11. 추천 자료 백업(`recommended.cjs`)은 별도 로컬 저장소라 금고 제외를 적용하지 않는다.
