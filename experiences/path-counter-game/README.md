# 프런트 데스크 (Godot 4 클라이언트)

호텔 프런트 카운터 뒤에 서서 사흘 동안 손님 아홉 명을 받는 세로형 모바일 게임입니다. 대사와 판정은 모두 `data/`의 JSON에서 읽고, 이 폴더의 Godot 4.7 프로젝트는 그 데이터를 1인칭 젤리 3D 로비와 카운터로 보여 줍니다.

## 실행

```bash
# 게임 창 (540x960 미리보기, 논리 해상도 1080x1920)
Godot_v4.7.2-stable_win64.exe --path experiences/path-counter-game

# 처음 한 번, 글꼴 가져오기
Godot_v4.7.2-stable_win64_console.exe --headless --path experiences/path-counter-game --import
```

PC에서는 숫자 1~5로 카운터 소품(여권, 모니터, 키 굽기, 단말기와 금고, 무전기)을 바로 열 수 있습니다. 화면의 버튼은 Tab으로 옮겨 가며 Enter나 Space로 누를 수 있고, 휴대폰에서는 도구 창 안의 타일 위를 밀어도 목록이 스크롤됩니다.

## 시험

| 명령 | 보는 것 |
| --- | --- |
| `--headless --script res://tests/run_tests.gd` | 로직 묶음 13개, 단언 197건: 사흘 정상 경로와 3층 승급, 잘못된 방 다섯 가지, 키를 건넨 방의 투숙 전환, 금고 현금 꼼수와 Day 2 현금 반환 전표, Day 3 시재 감사 시간 초과, 업그레이드, 인내심, 저장과 불러오기(리모델링 보너스 중복 없음), 노출 문구. 묶음이 중간에 멈추면 실패로 끝납니다 |
| `--script res://tests/playthrough_smoke.gd` | 실제 화면 흐름과 연출로 아홉 손님을 끝까지 플레이하고, 엠마 마무리 한마디 창을 닫았다 다시 열기, 이어하기 뒤 날짜와 RP와 승급 유지, 새로 시작 확인 창까지 확인 |
| `--script res://tests/capture_screens.gd` | 실제 3D 창을 띄워 `.tmp/path-godot-qa/`에 화면 18장(01부터 16까지와 07b, 07c) 저장. 소품 다섯 개 정밀 클릭, 인코더 카드 더미와 단말기 가장자리 클릭, 소품 영역 겹침 0을 못 맞추면 종료 코드 1 |

## 파일

| 파일 | 하는 일 |
| --- | --- |
| `scripts/game_state.gd` | 노드 없는 순수 로직. 방 판정, 선택 결과, 시재, 플래그, 업그레이드, 저장 |
| `scripts/main.gd` | HUD, 말풍선, 도구 창, 마감 영수증, 상점, 승급 화면과 손님 흐름 |
| `scripts/lobby_stage_3d.gd` | 로비, 자동문, 카운터, 클릭되는 소품 다섯 개, 조명 세 가지, 업그레이드 3D 배치 |
| `scripts/jelly_character_3d.gd` | `appearance`로 만드는 젤리 손님과 직원, 표정 다섯 가지, 걷기와 대기 동작 |
| `scripts/sfx_synth.gd` | 효과음 열두 가지를 코드로 합성 |
| `shaders/jelly_body.gdshader` | 랩 디퓨즈, 따뜻한 림, 숨쉬기 스쿼시 |
