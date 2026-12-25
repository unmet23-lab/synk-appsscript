# 기록찾기 Rust 고속 검색 엔진 (`synk-record-search`)

`tools/기록찾기.js`와 CLI·출력·종료 코드가 100% 바이트 단위로 호환되는 Rust 네이티브 검색 실행 파일이다.

- 지원 옵션: `<낱말...>`, `--또는`, `--곳 결정,트랙,관문,현장,메모`, `--줄 <파일>:<줄번호>...`, `--메모점검`, `--모두`, `--json`, `--현재`/`--원문`/`--함정`(Node 위임).
- 지원 환경 변수: `SYNK_기록뿌리`, `SYNK_MEMORY_DIR`, `SYNK_RECORD_SEARCH_ENGINE=node`(Node 강제 폴백), `SYNK_RECORD_SEARCH_BINARY`(바이너리 경로 재지정).
- `tools/lib/표.js`의 백틱 코드 범위 보호 `칸나누기`, `tools/lib/공용작업본.js`의 연결 워크트리 `.git` → `commondir` 해석, 현장노트 `##`/`###` 제목 묶기 및 `(N줄)` 표기, `줄폭 = 150`(유니코드 스칼라 기준 `…`), `출력한도 = 24,000`, `몫나누기`, `메모점검`(200줄 · 25,000자 한도, 목차/자료용/목록없음/파일없음/없는길)을 100% 동일하게 구현한다.
- 5개 검색 영역(`결정`, `트랙`, `관문`, `현장`, `메모`)을 스레드 병렬로 스캔하고, 한글·숫자 등 대소문자 변화가 없는 낱말은 소문자 변환 할당 없이 원문에서 직접 매칭한다.
- `tools/기록찾기.js`도 `--현재`/`--원문`/`--함정`이 아니고 `SYNK_RECORD_SEARCH_ENGINE !== 'node'`이며 `%LOCALAPPDATA%\SYNK\record-search\synk-record-search.exe`가 설치돼 있으면 이를 우선 실행하고, 실패·미설치 시 기존 JS로 안전 폴백한다.

## 빌드 · 시험 · 설치

```powershell
# Rust 단위 시험 (9건)
cargo test --release --locked --manifest-path tools/record-search/Cargo.toml

# 빌드 · 실제 저장소 6종 100% 바이트 패리티 검증 · %LOCALAPPDATA%\SYNK\record-search\synk-record-search.exe 설치
node tools/record-search/install.cjs

# 기존 + 신규 Node 패리티 통합 시험
node --test tests/기록찾기.test.js tests/record-search.test.cjs
```

## 2026년 12월 9일 실측

실제 SYNK 저장소(`솔리오`, 출력 35,768바이트 100% 바이트 일치) 기준 20회 교차 측정 결과다(단위: ms, 프로세스 기동부터 종료까지 벽시계 시간).

| 실행 방식 | p50 | p90 | min | 비고 |
|---|---:|---:|---:|---|
| 순수 Node (`SYNK_RECORD_SEARCH_ENGINE=node`) | 236.0 | 376.1 | 138.4 | 기존 JS 전체 스캔 |
| `node tools/기록찾기.js` (Rust 자동 위임) | 206.0 | 387.7 | 81.7 | Node 기동 + Rust 위임 (p50 12.7% 단축) |
| **`synk-record-search.exe` 직결** | **77.0** | **153.6** | **30.9** | **순수 Node 대비 p50 67.4% 단축 (3.1x), min 4.5x** |
