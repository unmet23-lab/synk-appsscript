# CONTENTS 자산과 약점

2026-12-07 개편 기준. SYNK 엔터테인먼트 콘텐츠 부서의 자산이다. 본질은 [보는 사람이 재미에 끌려 다음 회차와 라이브를 다시 찾아오게 하고, 그 재미가 실제 배움과 행동으로 이어지게 하는 것](../본질.md)이다. Wave 2A(2026-12-07)에 옛 `PULSE.md`의 영상 제작 갈래를 이 시트로 옮겼다.

## 가동 자산

- [영상 제작 절차](../../../.claude/skills/synk-video/SKILL.md)와 [만족 사례 장부](../../마케팅/제작양식/만족사례_장부.md)(S01~S77): 광고 · 공모전 · 포트폴리오 · 사람이 나오는 SNS 영상을 같은 절차로 만든다.
- [synkbrief AI 토론 라디오 설계](../../마케팅/synkbrief_AI토론라디오_설계.md)와 synkbrief 숏폼 게시 줄.
- [SNS 키트](../../디자인/SNS키트/README.md): 표지와 자막의 공용 틀이다.
- `synk.im/entertainment/contents/#series-hub` · `synk.im/en/entertainment/contents/`: 한국어 이야기 숏폼, 버추얼 아이돌 시리즈, SYNK WORLD 드라마 회화, AI 브리핑과 실무 라이브 4개 연재 시리즈의 공식 채널과 바로 해 보는 체험(`/korean/idioms/`, `/entertainment/artist/#follow-hub`, `/world/`, `/shift/ai-one-task/`)을 묶은 한·영 연재 허브와 `ItemList` JSON-LD를 라이브 운영한다(2026-12-09 Wave 4B · 2026-12-10 Wave 4C 영문판 공개).
- 서울 공개 미디어 저장소: 공개 영상과 그림을 빠르게 내보낸다([결정](../../_ops/결정.md) 12-04).

## 재는 길

- 다음 회차 시청과 재방문은 게시 장부의 편별 반응으로 본다. 아직 회차 사이 유지율을 세는 자리가 없다.

## 약점

- **① 다음 회차를 다시 찾아오게 하는 연재 장치가 없다.** (1차 풀림 2026-12-09 Wave 4B) `synk.im/entertainment/contents/#series-hub`에 4개 연재 시리즈별 다음 회차 채널과 직결 체험 허브를 공개했다. 회차별 자동 편성 아카이브와 회차 사이 유지율 계측은 후속 과제다.
- **② K팝 · K드라마 패러디 숏폼의 권리 5중 검토가 손으로만 된다.** (구현 완료·승인 대기 2026-12-10 Wave 4C Track 4) 워크트리(`D:\SYNK-worktrees\gemini\wave4c-20261209`)에 5층 패러디 권리 관문 CLI(`tools/패러디권리관문.mjs` · `tools/lib/패러디권리규칙.mjs` · 단위 시험 84/84)를 구축했고, 핵심 교차 검수 `core-r4` 둘째 멈춤에 따라 유호님 결정 뒤 master에 합친다.
- **③ 유튜브 라이브 · AI 브리핑 라디오의 구독 유지를 재는 길이 없다.**
