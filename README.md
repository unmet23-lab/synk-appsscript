# PC 판 원천

솔리오 PC 앱(SYNK Platform Preview) 설치 파일을 짓는 동결 원천과 빌드 도구를 두는 가지다. 이 가지에는 작업 흐름 파일이 없어서, 여기에 올려도 시험이나 빌드가 저절로 뜨지 않는다.

- `unified/`: 지금 공개된 판의 동결 원천(`source/`), 판 명세(`release-input.json`), 빌드 도구(`tools/`), 윈도 설치기(`installer/`), 맥 DMG 그림(`mac-dmg/`)
- `qa/`: 맥 설치 파일 실기 확인 도구
- `package.json`, `package-lock.json`: 빌드에 쓰는 고정 의존성(Electron, electron-builder)
- `build-vulkan-loader.sh`: 인텔 맥 그래픽 로더 준비

새 판은 앞 판의 이 원천 위에 그 판을 내는 세션이 고른 파일만 얹어 다시 동결하고, 그 결과를 이 가지에 커밋한다. 설치 파일은 master의 `.github/workflows/desktop-platform-unified.yml`을 그 커밋으로 불러 짓는다. 자세한 절차는 master의 `desktop/LIFECYCLE.md` 「공통 릴리스 재현」과 `docs/현장노트/배포_공개.md`에 있다.

2026-12-18에 홈페이지 저장소(`unmet23-lab/synk-policy`)의 `.github/desktop-preview/`에서 옮겨 왔다. 옮긴 때의 판은 0.6.6(빌드 20261217.3)이고, 그쪽에서만 쓰던 옛 빌드 폴더(`frozen/`, `signal-installer/`, `mac-dmg-signal/`, `platform-performance/` 등)는 가져오지 않았다.
